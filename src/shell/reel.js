// A game as a film, on the flat board itself: the lights go down, the room fills with smoke, and a camera leans over the board and follows the moves.
// The board, the pieces and everything that happens to them are the ones you play with (site/boards.js, light.js, motion.js); this adds only the
// camera, the smoke and the time, which runs slower when it matters. Loaded when a film starts (review.js).
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const softer = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const CLOSE = 1.6; // the board is laid out this much larger than it is shown from afar, so a close-up is still sharp
const RED = [1, .06, .13];

// ---------------------------------------------------------------- the smoke behind the board

const SMOKE = `#version 300 es
precision highp float; uniform vec2 uRes, uOff; uniform float uTime, uTurn, uNear; uniform vec3 uDark, uPale, uOf[3]; uniform vec4 uAt[3]; out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=.5; } return s; }
void main(){ vec2 q=(gl_FragCoord.xy-.5*uRes)/uRes.y; q.y=-q.y; float c=cos(uTurn), s=sin(uTurn); vec2 p=mat2(c,s,-s,c)*q/uNear+uOff; float t=uTime*.030;
  vec2 w=vec2(fbm(p*1.5+vec2(t,-t*1.6)),fbm(p*1.5+vec2(5.2-t,1.3+t)));
  float a=fbm(p*1.9+w*1.7+vec2(-t*1.3,t*.7)), b=fbm(p*4.1+w*2.3-t*1.9);
  float smoke=smoothstep(.34,.86,a*.78+b*.30); smoke*=.55+.75*smoothstep(.25,.75,w.x);
  vec3 col=uDark+uPale*smoke*(1.-.45*dot(q,q));
  for(int i=0;i<3;i++){ float d=length(q-uAt[i].xy)/uAt[i].z; col+=uOf[i]*uAt[i].w*(exp(-d*d*1.4)*.16+exp(-d*1.9)*(.05+.42*smoke)); } // what lights up on the board lights the smoke
  col+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)/160.; o=vec4(max(col,0.),1.); }`;

function smokeOn(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const p = gl.createProgram();
  for (const [kind, src] of [[gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.); }'], [gl.FRAGMENT_SHADER, SMOKE]]) { const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  gl.useProgram(p);
  const at = Object.fromEntries(['uRes', 'uOff', 'uTime', 'uTurn', 'uNear', 'uDark', 'uPale', 'uOf', 'uAt'].map((k) => [k, gl.getUniformLocation(p, k)]));
  return {
    draw({ time, off, turn, near, dark, pale, glows }) {
      const w = canvas.width, h = canvas.height;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(at.uRes, w, h); gl.uniform2f(at.uOff, ...off); gl.uniform1f(at.uTime, time); gl.uniform1f(at.uTurn, turn); gl.uniform1f(at.uNear, near);
      gl.uniform3f(at.uDark, ...dark); gl.uniform3f(at.uPale, ...pale);
      const g = [0, 1, 2].map((i) => glows[i] ?? { x: 0, y: 0, r: 1, power: 0, color: [0, 0, 0] });
      gl.uniform3fv(at.uOf, g.flatMap((x) => x.color)); gl.uniform4fv(at.uAt, g.flatMap((x) => [x.x, x.y, x.r, x.power]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  };
}

// ---------------------------------------------------------------- the plan
// A film knows all its moves before it starts. So nothing in it has to react: where the camera and the lamp are is worked out beforehand, as even
// curves through the whole game, and both are on their way to a piece before it moves.

const TICK = 1 / 30; // a curve has a point this often, in seconds
/** Every point becomes the soft average of what lies `wide` seconds around it, so nothing starts, stops or turns at once. */
function soften(a, wide) {
  const r = Math.ceil(wide * 2.8 / TICK), k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-((i * TICK / wide) ** 2) / 2)), all = 2 * k.reduce((p, q) => p + q) - k[0], last = a.length - 1;
  return Float64Array.from(a, (_, i) => { let sum = a[i] * k[0]; for (let j = 1; j <= r; j++) sum += (a[Math.max(0, i - j)] + a[Math.min(last, i + j)]) * k[j]; return sum / all; });
}
/** A curve at any moment, also between its points. */
function read(a, t) {
  const p = clamp(t / TICK, 0, a.length - 1), i = Math.floor(p), u = p - i, at = (j) => a[clamp(j, 0, a.length - 1)], [q, r, s, w] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return r + .5 * u * (s - q + u * (2 * q - 5 * r + 4 * s - w + u * (3 * (r - s) + w - q)));
}
/** Straight lines through [when, value, value, …], as one curve for each value. */
function lines(keys, count) {
  let k = 0;
  const out = keys[0].slice(1).map(() => new Float64Array(count));
  for (let i = 0; i < count; i++) { const t = i * TICK; while (k < keys.length - 2 && keys[k + 1][0] <= t) k++; const a = keys[k], b = keys[k + 1] ?? a, u = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0])) : 1; out.forEach((o, j) => { o[i] = lerp(a[j + 1], b[j + 1], u); }); }
  return out;
}
const ease = (u) => (1 - Math.cos(Math.PI * clamp(u))) / 2; // as a piece glides, in motion.js

/** `reach`: half of what can be seen from afar, in squares, down and across. `toneOf` gives the light of a piece. */
function planOf(script, { calm, reach, toneOf }) {
  let t = calm ? .8 : 1.9;
  const mid = (p) => p.map((v) => v + .5), beats = script.map((m, i) => {
    const heavy = m.mate ? 3 : m.took && m.took.worth >= 5 ? 2 : m.took || m.check ? 1 : 0, from = mid(m.from), to = mid(m.to), far = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const takes = calm ? .30 : clamp(.56 + .045 * far, .60, .86) + [0, .04, .12, .16][heavy], go = t, land = go + takes, rest = m.mate ? 9 : m.check ? 1.30 : heavy > 1 ? 1.35 : m.took ? 1.0 : m.slip ? .72 : i < 3 ? .56 : .48;
    t = land + rest;
    return { m, i, heavy, from, to, takes, go, land, rest, king: m.check && mid(m.check) };
  });
  const over = t, count = Math.ceil((over + 14) / TICK), end = beats.at(-1), now = Array.from({ length: count }, (_, i) => i * TICK), toward = (p, q, k) => p.map((v, i) => lerp(v, q[i], k)), HEART = [4, 4];

  // the camera: x, y and how near (as a logarithm, so that near and far take the same time)
  const keys = [[0, 4, 4, 0]];
  for (const b of beats) {
    const next = beats[b.i + 1], near = lerp(1.16, 1.42, smooth(0, 1, b.i / Math.max(8, beats.length - 1))) + [0, .16, .62, .70][b.heavy], home = [.40, .30, .14, .12][b.heavy];
    keys.push([b.go, ...toward(toward(b.from, b.to, .40), HEART, home), Math.log(lerp(1.16, near, .7))]);
    const spot = toward(b.king ? toward(b.to, b.king, .45) : next ? toward(b.to, next.from, b.heavy > 1 ? 0 : .16) : b.to, HEART, home);
    keys.push([b.land, ...spot, Math.log(near)]);
    if (b.m.mate) { const last = toward(b.king, b.to, .28); keys.push([b.land + 2.2, ...last, Math.log(2.25)], [b.land + 9, ...toward(b.king, b.to, .10), Math.log(2.55)]); }
    else if (b.heavy) keys.push([b.land + b.rest * .55, ...spot, Math.log(near * 1.03)]);
  }
  if (!end?.m.mate) keys.push([over + 1.4, 4, 4, Math.log(1.04)], [over + 14, 4, 4, Math.log(1.0)]);
  let [x, y, zoom] = lines(keys, count);
  x = soften(x, .80); y = soften(y, .80); zoom = soften(zoom, 1.5);
  // never so near that the piece, where it goes, or a king in check is out of the picture
  const free = Float64Array.from(now, (s, i) => { let most = 9; const see = ([a, b]) => { most = Math.min(most, reach[0] / (Math.abs(b - y[i]) + .72), reach[1] / (Math.abs(a - x[i]) + .72)); }; for (const b of beats) { if (s > b.go - .3 && s < b.land + .4) { see(toward(b.from, b.to, ease((s - b.go) / b.takes))); see(b.to); } if (b.king && s > b.land - .4 && s < b.land + Math.min(b.rest, 6)) see(b.king); } return Math.log(Math.max(1, most)); });
  const w = Math.round(.9 / TICK), least = free.map((_, i) => { let v = 9; for (let j = Math.max(0, i - w); j <= Math.min(count - 1, i + w); j++) v = Math.min(v, free[j]); return v; });
  zoom = soften(zoom.map((v, i) => Math.min(v, least[i])), .75);

  // how dark it is: a little more so around what matters
  let k = 0;
  const room = soften(now.map((s) => { while (k < beats.length - 1 && s >= beats[k + 1].go - .3) k++; const b = beats[k]; return b.heavy > 1 && s > b.go - .3 && s < b.land + b.rest * .6 ? .74 : .96; }), .55);
  return { beats, over, x, y, zoom, room, slows: calm ? [] : beats.filter((b) => b.heavy > 1).map((b) => ({ from: b.land - .24, to: b.land + (b.m.mate ? .55 : .36), rate: b.m.mate ? .30 : .38 })) };
}

// ---------------------------------------------------------------- the film

/**
 * `home` is the board on the page, where the film begins and ends. `men` is a Map of "x,y" to 'wn'; `board` { id, look }; `face` gives a piece's picture and
 * `tones` the light of each kind of piece. The answer is what playFilm in review.js steers.
 */
export async function openReel(host, { home, men, board, face, tones, calm, ink, mood, script, before, onclick }) {
  const box = document.createElement('div');
  box.className = 'reel';
  box.style.visibility = 'hidden'; // until everything is in its place
  box.innerHTML = '<div class="reel-room"><canvas></canvas></div><div class="reel-set"><div class="bd"><div class="men"></div><i class="reel-rim"></i></div></div><div class="reel-lens"></div>';
  box.onclick = onclick;
  host.append(box);
  const [room, set, lens] = box.children, air = room.firstChild, bd = set.firstChild, [field, rim] = bd.children, smoke = smokeOn(air);
  let W = 1, H = 1, S = 1, L = 1; // the screen, the board as seen from afar, and as it is laid out
  const measure = () => {
    W = box.clientWidth || 1; H = box.clientHeight || 1; S = Math.min(H * .86, W * .62); L = Math.round(S * CLOSE * (openReel.sharp ?? 1) / 8) * 8;
    set.style.width = set.style.height = `${L}px`; bd.style.setProperty('--s', `${L}px`);
    const k = Math.min(1, 1100 / W) * .75; air.width = Math.round(W * k); air.height = Math.round(H * k);
  };
  measure();
  const size = new ResizeObserver(measure);
  size.observe(box);

  // ---- time
  let real = 0, film = 0, was = performance.now(), raf = 0, dead = false, paused = false, waits = [], started = Infinity;
  const rate = () => plan.slows.reduce((k, s) => Math.min(k, lerp(1, s.rate, softer(s.from - .20, s.from + .06, film - started) * (1 - softer(s.to, s.to + .40, film - started)))), 1);
  const clock = () => 1000 + film * 1000;
  const later = (s, fn) => { waits.push({ at: film + s, fn }); };

  // ---- the board
  if (ink) { bd.classList.add('inked'); bd.style.setProperty('--rk-black', ink); }
  const figures = new Map(), stand = (el, x, y) => { el.style.transform = `translate(${x * 100}%, ${y * 100}%)`; };
  for (const [key, man] of men) { const [x, y] = key.split(',').map(Number), el = new Image(); el.alt = ''; el.src = face(man); stand(el, x, y); field.append(el); figures.set(key, { el, man, x, y }); }
  await Promise.all([...figures.values()].map((f) => f.el.decode().catch(() => {})));
  let open = 0, closing = null; // how far the board has come from its page into the dark | when it started to go back, and from how far
  const { fx } = board.look;
  const living = RookBoards.mount(bd, board.id, { motion: !calm, look: board.look, clock, sharp: openReel.sharp ?? 1.25 });
  if (!living) { box.remove(); throw new Error('no board'); }
  const tell = () => living.men([...figures.values()].map((f) => ({ man: f.man, src: face(f.man), x: f.x + .5, y: f.y + .5 })));
  tell();
  if (before) living.land(...before.to.map((v) => v + .5), { still: true, from: before.from.map((v) => v + .5), man: before.man }); // as it is on the page
  for (let i = 0; i < 40 && !living.lit() && !calm; i++) await new Promise((r) => setTimeout(r, 60)); // the light is made and warmed up before it starts
  let slides = [];
  /** A piece goes to its new square. Mostly Rook draws it in the air meanwhile and this can't be seen. */
  const slide = (f, x, y, over) => { slides.push({ el: f.el, from: [f.x, f.y], to: [x, y], at: film, over: calm ? .001 : over }); f.x = x; f.y = y; };

  // ---- the plan, and what it comes to at this moment
  const toneOf = (man) => { const c = rgb((fx.tone === 'piece' && tones[man?.[1]]) || fx.color || board.look.light || '#ffffff'), top = Math.max(...c, .01); return c.map((v) => (v / top) ** 1.25); };
  const reach = [H / S * 4, W / S * 4], plan = planOf(script, { calm, reach, toneOf });
  const rect = home?.width ? { zoom: home.width / S, ox: home.left + home.width / 2 - W / 2, oy: home.top + home.height / 2 - H / 2 } : { zoom: .9, ox: 0, oy: 0 };
  /** How much a landing still shows, `t` seconds after it: it swells and goes, and never flashes. */
  const swell = (t) => (t > -.10 ? softer(-.10, .10, t) * Math.exp(-1.9 * Math.max(0, t)) : 0);
  /** Every move has a lamp of its own. It comes on over the piece before that goes, goes with it, and fades while the next one comes on: two at most. */
  function light() {
    const t = started < Infinity ? film - started : 0, lamps = [null, null];
    let hit = 0;
    for (const b of plan.beats) {
      const out = b.land + (b.m.mate ? .35 : b.rest * .35);
      if (t < b.go - .52 || t > out + (b.m.mate ? 1.7 : .80)) continue;
      const here = softer(b.go - .52, b.go + .06, t) * (1 - softer(out, out + (b.m.mate ? 1.7 : .80), t)) * open, u = ease((t - b.go) / b.takes), blow = swell(t - b.land) * [.75, 1, 1.35, 1.5][b.heavy], red = b.m.took ? softer(b.land - .08, b.land + .12, t) : 0;
      hit = Math.max(hit, blow * here);
      lamps[b.i % 2] = { x: lerp(b.from[0], b.to[0], u), y: lerp(b.from[1], b.to[1], u), hit: blow, power: here * (1.05 + 1.0 * blow), color: toneOf(b.m.man).map((v, i) => lerp(v, RED[i], red * .94)) };
    }
    return { lamps, hit, room: lerp(.84, read(plan.room, t), open) };
  }
  /** Where the camera is, in squares, and how near. */
  const view = () => {
    const t = started < Infinity ? film - started : 0, sway = (a, b, c) => Math.sin(2 * Math.PI * t / a + b) * c;
    return calm ? { t, x: 4, y: 4, near: 1 } : { t, x: read(plan.x, t) + sway(9.7, 0, .05), y: read(plan.y, t) + sway(7.9, 2, .04), near: Math.exp(read(plan.zoom, t)) };
  };
  fx.film = () => {
    const l = light(), v = view(), half = reach[0] / v.near; // half of what can be seen, down
    return {
      room: l.room, lively: open, flare: .30 * l.hit * open, spot: { at: [v.x, v.y], inner: half * .22, outer: Math.max(3.6, half * 1.5), low: calm ? .45 : .10, on: open },
      lamps: l.lamps.map((l) => l && l.power > .003 && { at: [l.x - .55, l.y - .85, 1.55], mid: [l.x, l.y - .04], pool: 1.34 + .16 * l.hit, color: l.color, power: l.power, size: .36, white: .45, haze: .07 }),
    };
  };

  function strike(b) {
    const { m, heavy, takes, to: at } = b, key = String(m.from), f = figures.get(key), victim = m.took && figures.get(String(m.took.at));
    if (!f || closing) return;
    if (victim) figures.delete(String(m.took.at));
    figures.delete(key); figures.set(String(m.to), f);
    const src = face(f.man);
    slide(f, ...m.to, takes);
    const rook = m.also && figures.get(String(m.also.from));
    if (rook) { figures.delete(String(m.also.from)); figures.set(String(m.also.to), rook); later(.16, () => { slide(rook, ...m.also.to, .24); tell(); }); }
    tell();
    living.land(...at, { from: b.from, took: victim ? { src: face(victim.man), at: String(m.took.at) === String(m.to) ? null : m.took.at.map((v) => v + .5) } : null, src, becomes: m.becomes !== f.man ? face(m.becomes) : null, sliding: true, man: f.man, el: f.el, lasts: takes });
    victim?.el.remove();
    living.hit();
    living.check(b.king, m.mate, false, m.check ? m.by : null, { falls: m.mate ? figures.get(String(m.check))?.el : null, stands: RookMotion.FALLS });
    openReel.on?.('goes', m, heavy);
    if (m.mate) later(takes + RookMotion.FALLS + .70, () => openReel.on?.('falls', m, heavy));
    later(takes, () => {
      openReel.on?.('lands', m, heavy);
      if (m.becomes !== f.man) { f.man = m.becomes; f.el.src = face(f.man); tell(); }
    });
  }

  function draw() {
    const v = view(), { t } = v;
    open = closing ? closing.open * (1 - softer(0, 1.6, real - closing.at)) : started < Infinity ? softer(0, calm ? .8 : 1.9, t) : 0;
    const go = calm ? 0 : open, sway = (a, b, c) => Math.sin(2 * Math.PI * t / a + b) * c, hit = plan.beats.reduce((n, b) => { const u = t - b.land; return b.heavy && u > 0 && u < 2 ? n + [0, .008, .020, .026][b.heavy] * (1 - Math.exp(-11 * u)) * Math.exp(-3 * u) : n; }, 0);
    const x = lerp(4, v.x, go), y = lerp(4, v.y, go), zoom = Math.exp(lerp(Math.log(rect.zoom), Math.log(v.near), open)) * (1 + hit * go);
    const roll = go * (sway(23, .5, 5.2) + sway(11, 2.2, 1.6)), tx = go * (6.0 + sway(17, 1, 2.0)), ty = go * sway(19, 2.6, 4.2), k = zoom * S / L;
    set.style.transform = `translate(${(W / 2 + rect.ox * (1 - open)).toFixed(3)}px,${(H / 2 + rect.oy * (1 - open)).toFixed(3)}px) perspective(${(H * 2.1).toFixed(0)}px) rotateX(${tx.toFixed(4)}deg) rotateY(${ty.toFixed(4)}deg) rotateZ(${roll.toFixed(4)}deg) scale(${k.toFixed(6)}) translate(${(-x * L / 8).toFixed(3)}px,${(-y * L / 8).toFixed(3)}px)`;
    room.style.opacity = lens.style.opacity = rim.style.opacity = smooth(0, .85, open).toFixed(4);
    if (smoke && open > .003) {
      const a = roll * Math.PI / 180, unit = zoom * S / 8 / H, l = light(), end = plan.beats.at(-1), put = (at, color, power, r) => { const dx = (at[0] - x) * unit, dy = (at[1] - y) * unit; return { x: dx * Math.cos(a) - dy * Math.sin(a), y: dx * Math.sin(a) + dy * Math.cos(a), r: r * zoom ** .7, color, power }; };
      const glows = l.lamps.filter(Boolean).map((l) => put([l.x, l.y], l.color, l.power * .22, .60)), king = plan.beats.findLast((b) => b.king && t > b.land);
      if (king) glows.push(put(king.king, RED, (king.m.mate ? .60 : .30) * softer(0, .5, t - king.land) * (king === end && king.m.mate ? 1 - .45 * smooth(3, 8, t - king.land) : 1 - smooth(king.rest * .8, king.rest * 1.9, t - king.land)) * open, .72));
      smoke.draw({ time: 40 + t, off: [x * .055, y * .055], turn: -a * .55, near: 1 + (zoom - 1) * .30, dark: mood.dark, pale: mood.pale, glows });
    }
  }

  function tick() {
    raf = requestAnimationFrame(tick);
    const now = performance.now(), dt = Math.min(.05, (now - was) / 1000);
    was = now;
    if (paused || dt <= 0) return;
    real += dt; film += dt * rate();
    for (;;) { const i = waits.reduce((best, w, i) => (w.at <= film && (best < 0 || w.at < waits[best].at) ? i : best), -1); if (i < 0) break; const [w] = waits.splice(i, 1); w.fn(); if (dead) return; }
    slides = slides.filter((s) => { const e = ease((film - s.at) / s.over); stand(s.el, lerp(s.from[0], s.to[0], e), lerp(s.from[1], s.to[1], e)); return film - s.at < s.over; });
    draw();
    living.wake(100);
  }
  draw();
  living.now();
  box.style.visibility = ''; // it lies exactly over the board on the page now
  raf = requestAnimationFrame(tick);

  return {
    later, living, box, plan,
    get time() { return film; },
    pause(on) { paused = on; },
    /** From the page into the dark, and then the whole game. `onmove` hears of every move as it starts, `done` when it is over. */
    run({ onmove, done }) {
      started = film;
      for (const b of plan.beats) later(b.go, () => { if (closing) return; strike(b); onmove?.(b.m); });
      const end = plan.beats.at(-1);
      later(end?.m.mate ? end.land + (calm ? 1.6 : 6.4) : plan.over + (calm ? .4 : 1.8), () => { if (!openReel.stay) done?.(); });
    },
    /** Back to the page, where the board was. */
    close() { closing = { at: real, open }; },
    destroy() { dead = true; cancelAnimationFrame(raf); size.disconnect(); living.destroy(); smoke?.destroy(); box.remove(); },
  };
}
