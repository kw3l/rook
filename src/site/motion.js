// What happens on a board when a move is played: how a piece travels, how a captured one breaks, and what the lamps do meanwhile.
// All of it is a function of the time since the move, so it plays the same however many frames there are, and all of it hangs on
// one idea: there is a lamp, it goes where the game goes, and the room is dark enough to see that. site/light.js draws it.
(() => {
  if (globalThis.RookMotion) return;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const softer = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const easy = (t, v) => 1 - Math.exp(-v * t);
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

  // ---------------------------------------------------------------- how a piece travels

  const AIR = { flip: { way: .34, lands: .42 }, lift: { way: .28, lands: .34 }, glide: { way: .70, lands: .70 } }; // seconds: across, and down. A glide is for a film, which says itself how long it takes
  const times = (fly) => (fly.lasts ? { way: fly.lasts, lands: fly.lasts } : AIR[fly.kind]);
  const ROCK = .30; // how long it takes to stand still
  const along = (x) => (1 - Math.cos(Math.PI * clamp(x) ** .75)) / 2; // how far it is, after this share of its time

  /** A turn around an axis, as three columns. */
  function around([x, y, z], a) {
    const l = Math.hypot(x, y, z) || 1, c = Math.cos(a), s = Math.sin(a), o = 1 - c;
    x /= l; y /= l; z /= l;
    return [o * x * x + c, o * x * y + z * s, o * x * z - y * s, o * x * y - z * s, o * y * y + c, o * y * z + x * s, o * x * z + y * s, o * y * z - x * s, o * z * z + c];
  }
  const after = (a, b) => [0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2])); // b first, then a
  const LEVEL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const scaleAt = (z) => 1 + .26 * z; // nearer to the eye

  /** Where a moving piece is, `t` seconds after it set off, or was let go: { at: [x, y, height], turn, scale }. */
  function flight({ from, x, y, kind, slid, k, seed, man, took, lasts }, t) {
    const down = slid ? times({ kind, lasts }).lands : 0, dx = from ? x - from[0] : 0, dy = from ? y - from[1] : 1, len = Math.hypot(dx, dy) || 1, axis = [-dy / len, dx / len, 0], side = Math.abs(dx) > .2 ? Math.sign(dx) : chance(seed, 3) < .5 ? 1 : -1;
    if (kind === 'glide') { // it is picked up, carried over and set down, without a hurry; on a piece it takes it comes down harder
      const u = clamp(t / (down || 1)), e = (1 - Math.cos(Math.PI * u)) / 2, top = took ? .60 : .50, v = u < top ? u / top : 1 - (u - top) / (1 - top), z = (took ? .52 : .36) * ({ n: 1.45, p: .8, k: .8 }[man?.[1]] ?? 1) * smooth(0, 1, v) * k;
      const swing = Math.sin(Math.PI * u) ** 2;
      return { at: [from[0] + dx * e, from[1] + dy * e, z], turn: after(around(axis, -.20 * Math.sin(2 * Math.PI * u) * Math.min(1, len / 2)), after(around([0, 0, 1], .13 * side * swing), around([0, 1, 0], .16 * side * swing))), scale: 1 + .42 * z };
    }
    if (t >= down) { // it comes to rest, around the way it came
      const q = t - down, a = (slid ? .13 : .10) * k * Math.exp(-13 * q) * Math.sin(q * 30) * (1 - smooth(ROCK * .6, ROCK, q));
      return { at: [x, y, Math.abs(a) * .16], turn: around(axis, a), scale: 1 };
    }
    const u = t / down, e = along(t / times({ kind, lasts }).way), up = { n: 1.25, p: .72, k: .72 }[man?.[1]] ?? 1, tall = (kind === 'flip' ? .80 : .50) * Math.min(1.4, .5 + .5 * k) * up;
    const z = tall * (u < .42 ? 1 - ((.42 - u) / .42) ** 2.4 : 1 - ((u - .42) / .58) ** 2.6); // up at once, a moment without weight, then down hard
    const swing = Math.sin(Math.PI * u) ** 1.3, lean = -.46 * Math.min(1.5, k) * swing * (1 - 1.1 * u);
    const spins = kind === 'flip' && len > 2.6 && !/[pk]$/.test(man ?? ''), spin = spins ? 2 * Math.PI * smooth(-.06, .96, u) * side : side * .55 * Math.min(1.3, k) * swing * (dx ? 1 : .6);
    return { at: [from[0] + dx * e, from[1] + dy * e, z], turn: after(around([0, 0, 1], .16 * side * k * swing), after(around(axis, lean), around([0, 1, 0], spin))), scale: scaleAt(z) };
  }

  // ---------------------------------------------------------------- how a captured piece breaks
  // The piece that takes it decides how: a pawn cracks it, a knight comes down on it, a bishop cuts it along its diagonal, a rook drives
  // it on along the line, a queen leaves only dust, a king pushes it over. The parts are solid, have weight and fall.

  let seed_ = 11;
  const random = () => { seed_ = (seed_ * 48271) % 2147483647; return seed_ / 2147483647; };
  /** What's left of a shape on the near side of a line. */
  const trim = (poly, side) => {
    const out = [];
    poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length], p = side(a), q = side(b); if (p <= 0) out.push(a); if ((p < 0) !== (q < 0)) { const t = p / (p - q); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
    return out;
  };
  const SQUARE = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
  /** A part: its middle, how far it reaches, and its sides as lines (outward, and how far out). */
  const partOf = (poly) => {
    const x = poly.reduce((n, p) => n + p[0], 0) / poly.length, y = poly.reduce((n, p) => n + p[1], 0) / poly.length, cut = [];
    poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-3) return; let nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, d = nx * a[0] + ny * a[1]; if (nx * x + ny * y > d) { nx = -nx; ny = -ny; d = -d; } cut.push([nx, ny, d]); });
    return { x, y, cut: cut.slice(0, 10), radius: Math.max(...poly.map((p) => Math.hypot(p[0] - x, p[1] - y))) + .02 };
  };
  const cutOf = (polys) => polys.filter((p) => p.length > 2).map(partOf);
  /** Cells around points as far apart as a few tries allow. With wx or wy under 1 they're long that way. */
  function cells(count, wx = 1, wy = 1) {
    const at = [];
    while (at.length < count) { let best = null, far = -1; for (let i = 0; i < 6; i++) { const p = [random() * .86 - .43, random() * .92 - .46], d = Math.min(9, ...at.map(([x, y]) => Math.hypot((x - p[0]) * wx, (y - p[1]) * wy))); if (d > far) { far = d; best = p; } } at.push(best); }
    return cutOf(at.map(([sx, sy]) => at.reduce((poly, [ox, oy]) => (ox === sx && oy === sy ? poly : trim(poly, ([x, y]) => (x - (sx + ox) / 2) * (ox - sx) * wx * wx + (y - (sy + oy) / 2) * (oy - sy) * wy * wy)), SQUARE)));
  }
  const halves = (way) => cutOf([1, -1].map((half) => trim(SQUARE, ([x, y]) => half * (x * way - (y - .03)))));
  const CUTS = { fine: cells(19), chunks: cells(9), across: cells(8, .5, 1), along: cells(8, 1, .5), falling: halves(1), rising: halves(-1) };
  // Chips: small splinters from the middle of the piece, where there's always something of it.
  const CHIPS = Array.from({ length: 18 }, () => { const x = (random() - .5) * .22, y = random() * .34 - .06, a = random() * 6.3, r = .022 + .030 * random(); return partOf([0, 2.0 + random() * .5, 4.1 + random() * .5].map((b) => [x + Math.cos(a + b) * r, y + Math.sin(a + b) * r])); });

  const falls = (t, v, g) => { const z = v * t - g * t * t / 2, end = 2 * v / g; return t < end ? Math.max(0, z) : Math.max(0, .22 * v * (t - end) - g * (t - end) ** 2 / 2); }; // and once more, lower
  // How each part goes. `g` is the part, `r` its luck this time, `dir` the way the other piece came, `k` how strong. It answers with where the part is from
  // the middle of the square, how high, how far it turned around which axis, and how much of its time is over.
  const BREAKS = {
    // it cracks, stands for a moment, and comes apart where it is
    p: { cut: () => 'chunks', go(g, r, t, { dir, k }) {
      const u = Math.max(0, t - .06 - .06 * r(1)), go = easy(u, 3.2) * k, open = 1 + .06 * easy(t, 45);
      return { x: g.x * (open + 1.0 * go) + dir[0] * (.10 + .30 * r(2)) * go, y: g.y * (open + 1.0 * go) + dir[1] * (.10 + .30 * r(2)) * go, z: falls(u, 1.5 + .8 * r(3), 7.5), turn: easy(u, 2.8) * (.7 + 1.5 * r(4)), axis: [-g.y + (r(5) - .5) * .3, g.x + (r(6) - .5) * .3, .10], q: t / (.86 + .30 * r(7)) };
    } },
    // hit from above: everything goes out low over the board, and stops
    n: { cut: () => 'fine', go(g, r, t, { k }) {
      const a = Math.atan2(g.y, g.x) + (r(1) - .5) * .8, far = (.12 + .95 * r(2) ** 1.6) * easy(t, 7.5) * k;
      return { x: g.x * (1 + .25 * easy(t, 14)) + Math.cos(a) * far, y: g.y * (1 + .25 * easy(t, 14)) + Math.sin(a) * far, z: falls(t, .9 + 1.3 * r(3), 8.5), turn: easy(t, 4.5) * (1.2 + 3.2 * r(4)) * (r(5) < .5 ? -1 : 1), axis: [r(6) - .5, r(7) - .5, .35], q: t / (.66 + .42 * r(8)) };
    } },
    // one clean cut along its way: the halves slip, part and tip over
    b: { cut: (dir) => (dir[0] * dir[1] > 0 ? 'falling' : 'rising'), go(g, r, t, { dir, k, luck }) {
      const side = Math.sign(g.x * -dir[1] + g.y * dir[0]), slip = (.09 * easy(t, 30) + .26 * easy(t, 3)) * (side > 0 === luck < .5 ? 1.25 : .45), u = Math.max(0, t - .07), part = .60 * easy(u, 3.8) * k;
      return { x: g.x + dir[0] * slip * k - dir[1] * side * part, y: g.y + dir[1] * slip * k + dir[0] * side * part, z: falls(u, 1.7, 7), turn: side * 1.25 * easy(u, 2.8), axis: [dir[0], dir[1], .22], q: t / .98 };
    } },
    // run through: long splinters fly on along the line, each rolling
    r: { cut: (dir) => (Math.abs(dir[0]) > Math.abs(dir[1]) ? 'across' : 'along'), go(g, r, t, { dir, k }) {
      const ahead = (.25 + 2.0 * r(1) ** 1.5) * easy(t, 3.6) * k, wide = 1 + (.35 + .8 * r(2)) * easy(t, 3) * k;
      return { x: g.x * (dir[0] ? 1 : wide) + dir[0] * ahead, y: g.y * (dir[1] ? 1 : wide) + dir[1] * ahead, z: falls(t, 1.1 + 1.8 * r(3), 8), turn: easy(t, 1.6) * (3 + 6 * r(4)) * (r(5) < .5 ? -1 : 1), axis: [-dir[1] + (r(6) - .5) * .5, dir[0] + (r(7) - .5) * .5, (r(8) - .5) * .3], q: t / (.72 + .42 * r(9)) };
    } },
  };
  // from the side she came it comes apart, and is carried off like ash: up, along her way, and thinner and thinner
  BREAKS.q = { cut: () => 'fine', go(g, r, t, { dir, k }) {
    const u = Math.max(0, t - .20 * (.5 + g.x * dir[0] + g.y * dir[1]) - .05 * r(1)), go = easy(u, 1.7) * k, turn = (r(2) - .5) * 1.1 * go;
    return { x: g.x * (1 + .5 * go) + (dir[0] * (.45 + 1.25 * r(3)) - dir[1] * turn) * go, y: g.y * (1 + .5 * go) + (dir[1] * (.45 + 1.25 * r(3)) + dir[0] * turn) * go, z: (.25 + .55 * r(4)) * easy(u, 2.2), turn: easy(u, 1.5) * (1.0 + 2.4 * r(5)) * (r(6) < .5 ? -1 : 1), axis: [r(7) - .5, r(8) - .5, .3], gone: .16 + .62 * smooth(0, .85, u / (.62 + .5 * r(9))), q: u / (.72 + .5 * r(9)) };
  } };
  // What goes with it: chips, dust, and how far the dust is carried along.
  const WITH = { p: { chips: 5, dust: .45, wide: .8 }, n: { chips: 13, dust: .95, wide: 1.25 }, b: { chips: 7, dust: .35, wide: .8, way: .5 }, r: { chips: 14, dust: .80, wide: 1.05, way: 1.1 }, q: { chips: 14, dust: 1.1, wide: 1.15, way: .9 }, k: { chips: 0, dust: .25, wide: .8, way: .4 } };
  const WORTH = { p: .84, n: .96, b: .96, r: 1.05, q: 1.18 }; // a queen goes with more than a pawn

  /** A piece that goes over sideways around its foot, once it has `took` seconds for it: where it is and how it lies. */
  function topples(x, y, side, t, took) {
    const u = clamp(t / took), over = Math.max(0, t - took), a = side * (1.48 * u ** 2.3 - (over > 0 ? .13 * Math.exp(-9 * over) * Math.abs(Math.sin(over * 16)) : 0));
    return { at: [x + .34 * Math.sin(a), y + .34 * (1 - Math.cos(a)), .14 * Math.sin(Math.PI * u) + .02], turn: after(around([0, 0, 1], a), around([0, 1, 0], -.7 * side * Math.sin(Math.PI * u * .5) * (1 - .55 * smooth(0, .2, over)))), scale: 1 };
  }
  const FALLS = 1.25; // seconds a king that's mated still stands, in a film

  const BROKEN = 1.35; // how long what's left of a captured piece can be seen
  const SHUT = .011; // how long the shutter is open, in seconds
  const moments = (n, t, pose, first = 0) => Array.from({ length: n }, (_, i) => pose(Math.max(first, t - SHUT * i / n)));

  /** The solids a captured piece has become, `t` seconds after it was hit. */
  function broken({ x, y, t, k, img, dir, seed, by, stays = 1 }) {
    const out = [], how = { dir, k, luck: chance(seed, 5) }, fine = WITH[by], put = (g, p, i, n, more) => out.push({ img, cut: g.cut, pivot: [g.x, g.y, 0], radius: g.radius, moments: moments(n, t, (t) => { const s = p(t); return { at: [x + s.x, y + s.y, s.z + .02], turn: around(s.axis, s.turn), scale: scaleAt(s.z) * (1 - .25 * smooth(.6, 1, s.q)) }; }), fade: (1 - smooth(.62, 1, p(t).q)) * stays, gone: p(t).gone, shadow: g.radius, z: p(t).z, ...more });
    if (by === 'k') { // it's pushed aside and falls over, like one that resigns
      if (t < 1.15) {
        const side = Math.abs(dir[0]) > .3 ? Math.sign(dir[0]) : how.luck < .5 ? -1 : 1;
        const pose = (t) => { const push = .70 * easy(t, 4.5) * (.8 + .2 * k); return topples(x + dir[0] * push, y + dir[1] * push, side, t, .36); };
        out.push({ img, moments: moments(5, t, pose), fade: (1 - smooth(.70, 1.12, t)) * stays, shadow: .42, z: .05 });
      }
    } else for (const [i, g] of CUTS[BREAKS[by].cut(dir)].entries()) { const p = (t) => BREAKS[by].go(g, (j) => chance(seed + i * 1.7, j), t, how); if (p(t).q < 1) put(g, p, i, 7); }
    for (let i = 0; i < fine.chips; i++) {
      const g = CHIPS[(i + Math.floor(how.luck * 18)) % 18], r = (j) => chance(seed + 40 + i * 2.3, j), late = (by === 'q' ? .30 : .03) * r(9), a = 6.283 * r(1), out_ = .35 + 1.1 * r(2);
      const p = (t) => { const u = Math.max(0, t - late), go = easy(u, 2.6) * k; return { x: g.x + (Math.cos(a) * out_ * (fine.way ? .5 : 1) + dir[0] * (fine.way ?? .2) * (.6 + r(3))) * go, y: g.y + (Math.sin(a) * out_ * (fine.way ? .5 : 1) + dir[1] * (fine.way ?? .2) * (.6 + r(3))) * go, z: falls(u, 1.6 + 2.2 * r(4), 9), turn: u * (6 + 9 * r(5)), axis: [r(6) - .5, r(7) - .5, r(8) - .5], q: t < late ? 1 : u / (.55 + .45 * r(10)) }; };
      if (p(t).q < 1) put(g, p, i, 7, { shadow: 0 });
    }
    return out.sort((a, b) => a.z - b.z);
  }

  // ---------------------------------------------------------------- the lamps

  const RED = [1, .035, .10], WHITE = [1, 1, 1];
  /** A colour as a lamp has it: its brightest part full, and never quite pure. */
  const glows = (hex, pure = .62) => { const c = rgb(hex), top = Math.max(...c, .01); return mix(WHITE, c.map((v) => v / top), pure); };
  /** How far the lights have gone down around a piece that's held, `t` seconds after it was picked up. A quick click shows nothing. */
  const gathered = (t) => .40 * smooth(.06, .55, t) + .60 * softer(.2, 2.6, t);

  /**
   * One frame. `moves`: up to two { x, y, from, seed, set: seconds since it set off, hit: seconds since it landed or below zero, stays, fly, img, man, color,
   * charge, took: { img, x, y, by, kind } }, the last one first. `kings`: { x, y, by, age, stays, mate }. `grip`: { x, y, age, stays, color }. `fx`: the effects.
   */
  function scene({ moves, kings, grip, fx, still }) {
    const on = (k) => fx?.[k] && fx[k] !== 'off', dims = fx?.light === 'follow', amt = fx?.lightAmt ?? 1, much = (k) => fx?.[k] ?? 1;
    const film = fx?.film?.(); // a film has lamps of its own
    const lamps = [film?.lamps[0] || null, film?.lamps[1] || null, null], solids = [], puffs = [], tiles = [];
    let room = film ? film.room : dims ? 1 - .16 * amt : 1, wake = null, shaft = null, lively = film?.lively ?? 0, flare = film?.flare ?? 0;
    const down = (k) => { room = Math.min(room, 1 - clamp(k, 0, .90)); };
    moves.forEach((m, i) => {
      const lands = m.fly ? (m.fly.slid ? times(m.fly).lands : 0) : .22, t = m.set, hit = m.hit, stays = m.stays, len = m.from ? Math.hypot(m.x - m.from[0], m.y - m.from[1]) : 0;
      if (still || t < 0) return;
      const env = smooth(0, .15, t) * (1 - softer(lands + .16, lands + 1.35, t)) * stays, blow = hit >= 0 ? smooth(0, .025, hit) * Math.exp(-5.2 * hit) * stays : 0;
      const took = m.took && fx?.capture === 'burst' ? smooth(-.06, .05, hit) : 0, color = mix(m.color, dims && !fx.color && fx.tone === 'piece' ? RED : m.color, took * .92);
      lively = Math.max(lively, env);
      const where = m.fly && m.fly.slid && hit < 0 ? flight(m, t) : null, [px, py, pz] = where?.at ?? [m.x, m.y, 0];
      if (film) { const u = m.fly?.slid ? t - lands : hit; if (u > -.18 && tiles.length < 1) tiles[0] = { at: [m.x, m.y], color, power: 1.9 * softer(-.18, .16, u) * (.45 + .55 * Math.exp(-2.4 * Math.max(0, u))) * stays }; } else if (dims && env > .002) {
        down((.76 + .06 * took) * amt * env);
        const z = 1.55 + pz * .7 - .55 * blow + .5 * softer(lands + .2, lands + 1.3, t), k = (1.0 * env + (took ? 2.6 : 2.1) * blow * m.charge) * Math.min(1.5, .35 + .65 * amt);
        const lamp = { at: [px - .34, py - .56, z], mid: [px, py - .06], pool: 1.45 + .35 * blow, color, power: k, size: .34, white: .62 - .30 * took, haze: .11 };
        flare = Math.max(flare, blow * (took ? 1.2 : 1) * m.charge * amt);
        if (hit >= 0 && tiles.length < 1) tiles[0] = { at: [m.x, m.y], color, power: 1.5 * smooth(0, .06, hit) * (.35 * (1 - softer(.5, 1.6, hit)) + .65 * Math.exp(-3.4 * hit)) * stays * amt };
        if (!lamps[i]) lamps[i] = lamp;
      } else if (!dims && ['flare', 'glow', 'square'].includes(fx?.land) && blow > .004) lamps[i] = { at: [m.x - .25, m.y - .45, 1.3], mid: [m.x, m.y], pool: 1.3, color: m.color, power: (fx.land === 'flare' ? .9 : .45) * blow * much('landAmt') * m.charge, size: .4, white: .5, haze: .04 };
      if (fx?.trail === 'ember' && len > .4 && env > .002 && i === 0) wake = { from: m.from, to: [m.x, m.y], age: t, fade: 2.7, way: m.fly?.slid ? times(m.fly).way : .24, own: m.fly?.slid ? (m.fly.kind === 'glide' ? 2 : 1) : 0, color, power: (film ? .34 : .62) * much('trailAmt') * stays };
      if (hit >= 0 && hit < 1.7) {
        const d = len ? [(m.x - m.from[0]) / len, (m.y - m.from[1]) / len] : [0, -1];
        if (m.took && fx?.capture === 'burst') { const w = WITH[m.took.by], worth = WORTH[m.took.kind] ?? 1; puffs.push({ x: m.took.x, y: m.took.y, age: hit, power: w.dust * worth * much('captureAmt') * stays, dir: d.map((v) => v * (w.way ?? 0)), wide: w.wide * worth, color: m.took.black ? [.115, .11, .125] : [.60, .58, .60], seed: m.seed }); }
        else if (dims && m.fly) puffs.push({ x: m.x, y: m.y + .18, age: hit, power: .20 * amt * stays, dir: d.map((v) => v * .12), wide: .82, color: [.34, .34, .36], seed: m.seed });
      }
      if (m.took?.img && fx?.capture === 'burst') {
        const d = len ? [(m.x - m.from[0]) / len, (m.y - m.from[1]) / len] : [0, -1];
        if (hit >= 0 && hit < BROKEN) solids.push(...broken({ x: m.took.x, y: m.took.y, t: hit, k: (.55 + .45 * much('captureAmt')) * (WORTH[m.took.kind] ?? 1) * Math.min(1.25, m.charge), img: m.took.img, dir: d, seed: m.seed + 91, by: m.took.by, stays }));
      }
      if (i === 0 && m.img && (m.fly ? t < lands + ROCK || (m.took && fx.capture === 'burst' && hit < BROKEN) : m.took && fx.capture === 'burst' && hit >= 0 && hit < BROKEN)) solids.push({ img: m.img, flies: true, moments: m.fly ? moments(8, t, (t) => flight(m, t)) : [{ at: [m.x, m.y, 0], turn: LEVEL, scale: 1 }], z: 9 });
    });
    if (grip) {
      const g = gathered(grip.age) * grip.stays, k = much('holdAmt'); lively = Math.max(lively, g);
      if (fx.hold === 'gather') down(.66 * k * g);
      const lamp = { at: [grip.x - .24, grip.y - .44, 1.75 - .35 * g], mid: [grip.x, grip.y], pool: 2.15 - .35 * g, color: grip.color, power: (fx.hold === 'gather' ? .95 : .42) * k * g, size: .32, white: .8, haze: .05 };
      lamps[1] ??= lamp;
    }
    for (const g of kings) {
      const t = still ? 9 : g.age, on_ = smooth(0, .30, t) * g.stays, mate = g.mate && fx.mate === 'blaze';
      if (t < 0 || (!mate && fx.check !== 'beam')) continue;
      if (tiles.length < 3) tiles.push({ at: [g.x, g.y], color: RED, power: 0 });
      const own = tiles.at(-1), by = g.by?.find((b) => !b.leap), any = g.by?.[0], d = any ? [any.x - g.x, any.y - g.y] : [-.5, -.8], l = Math.hypot(...d) || 1, k = much('checkAmt'), first = still ? 0 : Math.exp(-3.2 * t);
      lively = Math.max(lively, 1 - smooth(1.2, 1.7, t));
      if (mate) {
        const in_ = softer(0, 1.0, t) * g.stays, rest = softer(3.6, 5.4, t);
        down((.86 - .34 * rest) * in_ * Math.min(1.1, .4 + .6 * k));
        lamps[2] ??= { at: [g.x + d[0] / l * .45 + .16 * Math.sin(t * .8) * (1 - rest), g.y + d[1] / l * .45 - .35, 1.7], mid: [g.x, g.y], pool: 1.55, color: mix(RED, WHITE, .06), power: (2.3 + 1.2 * first) * in_ * (.6 + .4 * k), size: .30, white: .40, haze: .16 * (1 - .6 * rest) };
        own.power = (1.0 + .5 * first) * in_ * k;
        lively = Math.max(lively, 1 - smooth(4.8, 5.4, t));
        if (g.img) { const side = d[0] > .2 ? -1 : 1, p = (t) => topples(g.x, g.y, side, t, .74); solids.push({ img: g.img, moments: moments(5, t - FALLS, p), fade: 1, shadow: .64, z: .05 }); }
        if (!still && !film) for (let i = 0; i < 2 && puffs.length < 3; i++) puffs.push({ x: g.x + (i - .5) * .5, y: g.y + .35, age: .22 + .10 * i + t * .13, power: .34 * in_ * (1 - rest), dir: [(i - .5) * .8, -.9], wide: 1.9, color: [.40, .30, .31], seed: g.seed + i * 3 });
      } else {
        if (dims) down(.34 * amt * on_ * (.45 + .55 * first));
        own.power = (.95 + .9 * first) * on_ * k;
        lamps[2] ??= { at: [g.x + d[0] / l * 1.05, g.y + d[1] / l * 1.05 - .12, .95], mid: [g.x + d[0] / l * .12, g.y + d[1] / l * .12], pool: 1.05, color: RED, power: (1.15 + 1.1 * first) * k * on_, size: .32, white: .22, haze: .09 };
      }
      if (by && !shaft) shaft = { from: [by.x, by.y], to: [g.x, g.y], color: RED, power: (.42 + .5 * first) * k * smooth(0, .22, t) * g.stays * (mate ? 1 - .75 * smooth(.4, 1.4, t) : 1) };
    }
    const [first] = moves;
    if (film && first?.from && first.set > 0 && !still && tiles.length < 3) tiles.push({ at: first.from, color: first.color, power: .55 * smooth(0, .3, first.set) * Math.exp(-.7 * first.set) * first.stays }); // the square it left keeps a little of its light
    const solid = on('depth');
    return { room, spot: film?.spot, lamps, wake, shaft, tiles, puffs: puffs.slice(0, 3), solids, lively, relief: solid ? 1 : .8 * lively, drop: solid ? 1 : 0, bloom: (film ? .20 : .34) * Math.min(1, lively + (lamps[2] ? .5 : 0)) + .50 * flare, streak: .9 * flare, grain: .010 * lively };
  }

  globalThis.RookMotion = { AIR, times, ROCK, BROKEN, FALLS, along, gathered, scene, glows };
})();
