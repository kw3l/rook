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

  // It's over its square before chess.com's own slide would be (that one takes .17 s and starts slowly), and comes down there. Seconds from being over it to being down.
  const AIR = { flip: { drop: .17 }, lift: { drop: .09 }, slide: { drop: 0 }, glide: { drop: 0 } };
  /** How long a move `len` squares far takes: across, and until it's down. A glide is for a film, which says itself how long it takes. */
  const times = ({ kind, lasts, len = 0 }) => { const way = kind === 'glide' ? lasts || .70 : .11 + .008 * Math.min(8, len); return { way, lands: way + AIR[kind].drop }; };
  const ROCK = .30; // how long it takes to stand still
  const DOWN = .03, SETTLE = .46; // from when the flat piece is there again under the solid one, and until when that one goes over into it
  const along = (x) => 1 - (1 - clamp(x)) ** 3; // how far it is, after this share of its time: off at once, and gently there

  /** A turn around an axis, as three columns. */
  function around([x, y, z], a) {
    const l = Math.hypot(x, y, z) || 1, c = Math.cos(a), s = Math.sin(a), o = 1 - c;
    x /= l; y /= l; z /= l;
    return [o * x * x + c, o * x * y + z * s, o * x * z - y * s, o * x * y - z * s, o * y * y + c, o * y * z + x * s, o * x * z + y * s, o * y * z - x * s, o * z * z + c];
  }
  const after = (a, b) => [0, 1, 2].flatMap((c) => [0, 1, 2].map((r) => a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2])); // b first, then a
  const LEVEL = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const scaleAt = (z) => 1 + .26 * z; // nearer to the eye

  const PUT = .13; // how long a piece out of your hand takes to be flat on its square
  /** How a piece hangs from the pointer: `lean` is where it's going, across and down, and it stays behind a little. */
  const hung = ([a, b], k = 1) => { const l = Math.hypot(a, b); return l < 1e-4 ? LEVEL : after(around([0, 0, 1], -.55 * a * k), around([-b, a, 0], -l * k)); };
  const OVER = .30; // a pawn that has reached the other side turns over, and is the new piece from halfway on
  /** From when it turns, and how far it has. */
  const overAt = (m) => (m.fly?.slid ? times({ ...m.fly }).lands - .10 : .02);
  const over = (m, t) => softer(0, OVER, t - overAt(m));

  /** Where a moving piece is, `t` seconds after it set off, or was let go: { at: [x, y, height], turn, scale }. */
  function flight({ from, x, y, kind, slid, k, seed, man, took, lasts, held }, t) {
    const dx = from ? x - from[0] : 0, dy = from ? y - from[1] : 1, len = Math.hypot(dx, dy) || 1, pace = times({ kind, lasts, len }), down = slid ? pace.lands : 0, axis = [-dy / len, dx / len, 0], side = Math.abs(dx) > .2 ? Math.sign(dx) : chance(seed, 3) < .5 ? 1 : -1;
    if (kind === 'slide') { const e = along(t / pace.way); return { at: from ? [from[0] + dx * e, from[1] + dy * e, 0] : [x, y, 0], turn: LEVEL, scale: 1 }; } // flat, only sooner there
    if (kind === 'glide') { // it is picked up, carried over and set down, without a hurry; on a piece it takes it comes down harder
      const u = clamp(t / (down || 1)), e = (1 - Math.cos(Math.PI * u)) / 2, top = took ? .60 : .50, v = u < top ? u / top : 1 - (u - top) / (1 - top), z = (took ? .52 : .36) * ({ n: 1.45, p: .8, k: .8 }[man?.[1]] ?? 1) * smooth(0, 1, v) * k;
      const swing = Math.sin(Math.PI * u) ** 2;
      return { at: [from[0] + dx * e, from[1] + dy * e, z], turn: after(around(axis, -.20 * Math.sin(2 * Math.PI * u) * Math.min(1, len / 2)), after(around([0, 0, 1], .13 * side * swing), around([0, 1, 0], .16 * side * swing))), scale: 1 + .42 * z };
    }
    if (t >= down) { // it comes to rest, around the way it came
      const q = held ? Math.max(0, t - PUT * .7) : t - down, a = (slid ? .13 : held ? .07 : .10) * k * Math.exp(-13 * q) * Math.sin(q * 30) * (1 - smooth(ROCK * .6, ROCK, q)), e = held ? 1 - smooth(0, PUT, t) : 0, z = Math.abs(a) * .16 + (held ? held.z * e : 0);
      return { at: [x + (held ? held.off[0] * e : 0), y + (held ? held.off[1] * e : 0), z], turn: held ? after(hung(held.lean, e), around(axis, a)) : around(axis, a), scale: held ? scaleAt(held.z * e) : 1 };
    }
    const u = t / down, e = along(t / pace.way), up = { n: 1.25, p: .72, k: .72 }[man?.[1]] ?? 1, tall = (kind === 'flip' ? .80 : .50) * Math.min(1.4, .5 + .5 * k) * up;
    const z = tall * (u < .42 ? 1 - ((.42 - u) / .42) ** 2.4 : 1 - ((u - .42) / .58) ** 2.6); // up at once, a moment without weight, then down hard
    const swing = Math.sin(Math.PI * u) ** 1.3, lean = -.46 * Math.min(1.5, k) * swing * (1 - 1.1 * u);
    const spins = kind === 'flip' && len > 2.6 && !/[pk]$/.test(man ?? ''), spin = spins ? 2 * Math.PI * smooth(-.06, .96, u) * side : side * .55 * Math.min(1.3, k) * swing * (dx ? 1 : .6);
    return { at: [from[0] + dx * e, from[1] + dy * e, z], turn: after(around([0, 0, 1], .16 * side * k * swing), after(around(axis, lean), around([0, 1, 0], spin))), scale: scaleAt(z) };
  }

  // ---------------------------------------------------------------- how a captured piece goes
  // Whole, or in a few large parts that are still that piece: no rubble, no smoke, no sparks. It is struck, which is quick; it hangs there
  // for a moment, turning; and it's gone. The piece that takes it decides where the cuts are and which way everything goes.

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
  // Parts that were worked out before, by what cut them.
  const cuts = new Map();
  const kept = (key, make) => { if (!cuts.has(key)) { if (cuts.size > 60) cuts.clear(); cuts.set(key, make()); } return cuts.get(key); };
  /** Straight cuts through a piece: each an angle, and how far from its middle. */
  const sliced = (lines) => kept(String(lines), () => cutOf(lines.reduce((polys, [a, off = 0]) => { const nx = -Math.sin(a), ny = Math.cos(a); return polys.flatMap((p) => [1, -1].map((s) => trim(p, ([x, y]) => s * (nx * x + ny * (y - .05) - off)))); }, [SQUARE])));
  const CELLS = { p: cells(2), n: cells(4), b: cells(3), r: cells(3), q: cells(4) }; // few and large: each is still part of that piece

  /** How far something is that was struck `t` seconds ago: nearly all the way at once, and then it only drifts. */
  const flung = (t) => .76 * easy(t, 9) + .24 * easy(t, 1.8);
  const hangs = (t) => easy(t, 8) * (1 - .30 * smooth(.30, .80, t)); // and how high
  const GOES = [.40, .82]; // seconds: it starts to fade, and is gone
  // A blade: along the way the other piece came. A queen cuts twice, a knight takes off both sides.
  const BLADES = { p: (a) => [[a]], b: (a) => [[a]], r: (a) => [[a]], q: (a) => [[a + .30], [a - 1.05]], n: () => [[1.32, .13], [1.82, -.13]] };
  const HOW = {
    cut: {
      parts: (by, a) => sliced(BLADES[by](a)),
      go(g, r, t, { dir, k }) {
        const l = Math.hypot(g.x, g.y - .05) || 1, o = [g.x / l, (g.y - .05) / l], f = flung(t) * k, mid = l < .09 ? 0 : 1; // the slice between two cuts stays, and only rises
        return { x: g.x + (o[0] * .47 * mid + dir[0] * (.10 + .16 * r(1))) * f, y: g.y + (o[1] * .47 * mid + dir[1] * (.10 + .16 * r(1))) * f, z: (.26 + .10 * r(2)) * hangs(t), turn: (.52 + .20 * r(3)) * f, axis: mid ? [-o[1], o[0], .30 * (r(4) - .5)] : [1, 0, 0] }; // so that you look at the cut
      },
    },
    burst: {
      parts: (by) => CELLS[by],
      go(g, r, t, { dir, k, by }) {
        const hit = by === 'n' ? [0, 0] : [-dir[0] * .26, -dir[1] * .26], dx = g.x - hit[0], dy = g.y - hit[1], l = Math.hypot(dx, dy) || 1, f = flung(t) * k, far = .34 + .30 * r(1), on = by === 'n' ? 0 : by === 'r' ? .58 : .30;
        return { x: g.x + (dx / l * far + dir[0] * on * (.5 + r(2))) * f, y: g.y + (dy / l * far + dir[1] * on * (.5 + r(2))) * f, z: (.22 + .34 * r(3)) * hangs(t), turn: (.40 + .55 * r(4)) * f, axis: [-dy / l + (r(5) - .5) * .8, dx / l + (r(6) - .5) * .8, (r(7) - .5) * .8] };
      },
    },
  };
  const WORTH = { p: .92, n: 1, b: 1, r: 1.04, q: 1.12 }; // a queen goes with a little more than a pawn

  /** A piece that goes over sideways around its foot, once it has `took` seconds for it: where it is and how it lies. */
  function topples(x, y, side, t, took) {
    const u = clamp(t / took), over = Math.max(0, t - took), a = side * (1.48 * u ** 2.3 - (over > 0 ? .13 * Math.exp(-9 * over) * Math.abs(Math.sin(over * 16)) : 0));
    return { at: [x + .34 * Math.sin(a), y + .34 * (1 - Math.cos(a)), .14 * Math.sin(Math.PI * u) + .02], turn: after(around([0, 0, 1], a), around([0, 1, 0], -.7 * side * Math.sin(Math.PI * u * .5) * (1 - .55 * smooth(0, .2, over)))), scale: 1 };
  }
  const FALLS = 1.25, STANDS = .45; // seconds a king that's mated still stands: in a film, and in a game

  const BROKEN = .95; // how long anything of a captured piece can be seen
  const SHUT = .011; // how long the shutter is open, in seconds
  const moments = (n, t, pose, first = 0) => Array.from({ length: n }, (_, i) => pose(Math.max(first, t - SHUT * i / n)));

  // Each piece its own way: a pawn and a king push it over, a knight comes down on it, a bishop cuts along its diagonal, a rook drives it far aside, and a queen leaves only light.
  const EACH = { p: 'fall', n: 'burst', b: 'cut', r: 'fall', q: 'melt', k: 'fall' };
  /** What a captured piece has become, `t` seconds after it was struck. `color`: the light in its cuts. */
  function broken({ how: asked, x, y, t, k, img, dir, seed, by, color, stays = 1 }) {
    const how = asked === 'each' ? EACH[by] : asked, luck = chance(seed, 5), fade = (1 - smooth(...GOES, t)) * stays, at = (s, more) => ({ at: [x + s.x, y + s.y, s.z + .02], turn: around(s.axis, s.turn), scale: scaleAt(s.z) * (1 - .10 * smooth(...GOES, t)), ...more });
    if (how === 'melt') { // light eats it away from the side it was struck, while it's carried on a little
      const way = by === 'n' ? [0, 1] : dir, pose = (t) => at({ x: dir[0] * .56 * flung(t) * k, y: dir[1] * .56 * flung(t) * k, z: .22 * hangs(t), turn: .30 * flung(t) * k, axis: [-dir[1], dir[0], .2] });
      return [{ img, moments: moments(5, t, pose), fade: stays, gone: .18 + .72 * clamp(t / .74) ** 1.15, way, glow: [...color, 1.15 * smooth(.02, .16, t)], shadow: .44 * (1 - smooth(.1, .6, t)), z: .1 }];
    }
    if (how === 'fall' || by === 'k') { // it's pushed aside and goes over, whole
      const side = Math.abs(dir[0]) > .3 ? Math.sign(dir[0]) : luck < .5 ? -1 : 1, far = { p: .52, n: .56, b: .64, r: .82, q: .86, k: .56 }[by];
      const pose = (t) => { const push = far * flung(t) * (.7 + .3 * k); return topples(x + dir[0] * push + (dir[0] ? 0 : side * .16 * flung(t)), y + dir[1] * push, side, t, .34); };
      return [{ img, moments: moments(5, t, pose), fade: (1 - smooth(.52, .92, t)) * stays, shadow: .42, z: .05 }];
    }
    const { parts, go } = HOW[how], hot = how === 'cut' ? 1.7 * Math.exp(-5.5 * t) : .75 * Math.exp(-7 * t), angle = Math.atan2(dir[1], dir[0]);
    return parts(by, angle).map((g, i) => {
      const r = (j) => chance(seed + i * 1.7, j), p = (t) => go(g, r, t, { dir, k, by });
      return { img, cut: g.cut, pivot: [g.x, g.y, 0], radius: g.radius, moments: moments(7, t, (t) => at(p(t))), fade, glow: [...color, hot], shadow: Math.min(.36, g.radius * .8), z: p(t).z };
    }).sort((a, b) => a.z - b.z);
  }

  // ---------------------------------------------------------------- the lamps

  const RED = [1, .035, .10], WHITE = [1, 1, 1];
  /** A colour as a lamp has it: its brightest part full, and never quite pure. */
  const glows = (hex, pure = .62) => { const c = rgb(hex), top = Math.max(...c, .01); return mix(WHITE, c.map((v) => v / top), pure); };
  /** How far the lights have gone down around a piece that's held, `t` seconds after it was picked up. A quick click shows nothing. */
  const gathered = (t) => .40 * smooth(.06, .55, t) + .60 * softer(.2, 2.6, t);

  const SOLID = ['each', 'cut', 'burst', 'fall', 'melt']; // captures that are made of the piece itself, and need the light to be drawn
  /**
   * One frame. `moves`: up to two { x, y, from, seed, set: seconds since it set off, hit: seconds since it landed or below zero, stays, fly, img, man, color,
   * charge, took: { img, x, y, by, kind } }, the last one first. `kings`: { x, y, by, age, stays, mate }. `grip`: { x, y, age, stays, color }. `fx`: the effects.
   */
  function scene({ moves, kings, grip, fx, still }) {
    const on = (k) => fx?.[k] && fx[k] !== 'off', dims = fx?.light === 'follow', amt = fx?.lightAmt ?? 1, much = (k) => fx?.[k] ?? 1;
    const film = fx?.film?.(); // a film has lamps of its own
    const lamps = [film?.lamps[0] || null, film?.lamps[1] || null, null], solids = [], tiles = [], goes = SOLID.includes(fx?.capture);
    let room = film ? film.room : dims ? 1 - .16 * amt * amt : 1, wake = null, shaft = null, lively = film?.lively ?? 0, flare = film?.flare ?? 0;
    const down = (k) => { room = Math.min(room, 1 - clamp(k, 0, .90)); };
    moves.forEach((m, i) => {
      const lands = m.fly ? (m.fly.slid ? times(m.fly).lands : 0) : .22, t = m.set, hit = m.hit, stays = m.stays, len = m.from ? Math.hypot(m.x - m.from[0], m.y - m.from[1]) : 0;
      if (still || t < 0) return;
      const env = smooth(0, .15, t) * (1 - softer(lands + .16, lands + 1.35, t)) * stays, blow = hit >= 0 ? smooth(0, .07, hit) * Math.exp(-5.2 * hit) * stays : 0;
      const took = m.took && goes ? smooth(-.06, .05, hit) : 0, { color } = m;
      lively = Math.max(lively, env);
      const where = m.fly && m.fly.slid && hit < 0 ? flight(m, t) : null, [px, py, pz] = where?.at ?? [m.x, m.y, 0];
      if (film) { const u = m.fly?.slid ? t - lands : hit; if (u > -.18 && tiles.length < 1) tiles[0] = { at: [m.x, m.y], color, power: 1.9 * softer(-.18, .16, u) * (.45 + .55 * Math.exp(-2.4 * Math.max(0, u))) * stays }; } else if (dims && (env > 0 || (hit >= 0 && hit < 1.6))) {
        down((.76 * amt ** 1.6 + .06 * took) * amt * env); // half the light is much less than half as dark: the board stays a board
        const z = 1.55 + pz * .7 - .55 * blow + .5 * softer(lands + .2, lands + 1.3, t), k = (1.0 * env + (took ? 2.6 : 2.1) * blow * m.charge) * Math.min(1.5, .35 + .65 * amt);
        const lamp = { at: [px - .34, py - .56, z], mid: [px, py - .06], pool: 1.45 + .35 * blow, color, power: k, size: .34, white: .62 - .30 * took, haze: .11 };
        flare = Math.max(flare, blow * (took ? 1.2 : 1) * m.charge * amt);
        if (hit >= 0 && tiles.length < 1) tiles[0] = { at: [m.x, m.y], color, power: 1.5 * smooth(0, .10, hit) * (.35 * (1 - softer(.5, 1.6, hit)) + .65 * Math.exp(-3.4 * hit)) * stays * amt };
        if (!lamps[i]) lamps[i] = lamp;
      } else if (!dims && ['flare', 'glow', 'square'].includes(fx?.land) && blow > .004) lamps[i] = { at: [m.x - .25, m.y - .45, 1.3], mid: [m.x, m.y], pool: 1.3, color: m.color, power: (fx.land === 'flare' ? .9 : .45) * blow * much('landAmt') * m.charge, size: .4, white: .5, haze: .04 };
      if (fx?.trail === 'ember' && len > .4 && t < lands + 1.9 && i === 0) wake = { from: m.from, to: [m.x, m.y], age: t, fade: 2.7, way: m.fly?.slid ? times(m.fly).way : .18, own: m.fly?.slid && m.fly.kind !== 'glide' ? 1 : 0, color, power: (film ? .34 : .62) * much('trailAmt') * (1 - smooth(lands + .9, lands + 1.9, t)) * stays };
      const breaks = m.took?.img && goes && hit >= 0 && hit < BROKEN;
      if (breaks) solids.push(...broken({ how: fx.capture, x: m.took.x, y: m.took.y, t: hit, k: (.55 + .45 * much('captureAmt')) * (WORTH[m.took.kind] ?? 1) * Math.min(1.2, m.charge), img: m.took.img, dir: len ? [(m.x - m.from[0]) / len, (m.y - m.from[1]) / len] : [0, -1], seed: m.seed + 91, by: m.took.by, color, stays }));
      const turns = m.fly && m.img2 ? overAt(m) + OVER - lands : 0, put = m.held ? PUT : 0, since = hit - Math.max(0, turns, put);
      if (i === 0 && m.img && (breaks || (m.fly && since < SETTLE))) { // `hit` is when it's down and chess.com's own piece is there as well, which can be later than Rook's
        const slides = m.fly?.kind === 'slide' && !m.held && !turns, flat = !m.fly ? 1 : slides ? smooth(DOWN, .10, hit) : softer(.04, SETTLE, since), o = turns ? over(m, t) : 1;
        const pose = (t) => { const f = flight(m, t), a = turns ? Math.PI * over(m, t) : 0; return a && a < Math.PI ? { at: [f.at[0], f.at[1], f.at[2] + .30 * Math.sin(a)], turn: after(f.turn, around([0, 1, 0], a - (o > .5 ? Math.PI : 0))), scale: f.scale * scaleAt(.30 * Math.sin(a)) } : f; };
        const own = { flies: true, fade: (1 - flat) * (m.fly?.slid || m.held || turns ? 1 : smooth(0, .08, t)), round: slides ? 0 : (m.held ? 1 : smooth(0, .12, t)) * (1 - softer(0, SETTLE * .8, since)) };
        if (m.also?.img && m.fly?.slid) solids.push({ ...own, img: m.also.img, moments: moments(8, t, (t) => flight({ ...m, ...m.also, seed: m.seed + 3, held: null }, t)), shadow: .40, z: 8 }); // the rook, when it's castling
        solids.push({ ...own, img: turns && o > .5 ? m.img2 : m.img, moments: m.fly && flat < 1 ? moments(8, t, pose) : [{ at: [m.x, m.y, 0], turn: LEVEL, scale: 1 }], z: 9 });
      }
    });
    if (grip) {
      const g = on('hold') ? gathered(grip.age) * grip.stays : 0, k = much('holdAmt'); lively = Math.max(lively, g);
      if (fx.hold === 'gather') down(.66 * k * g);
      const lamp = { at: [grip.x - .24, grip.y - .44, 1.75 - .35 * g], mid: [grip.x, grip.y], pool: 2.15 - .35 * g, color: grip.color, power: (fx.hold === 'gather' ? .95 : fx.hold === 'glow' ? .42 : 0) * k * g, size: .32, white: .8, haze: .05 };
      lamps[1] ??= lamp;
    }
    for (const g of kings) {
      const t = still ? 9 : g.age, on_ = smooth(0, .30, t) * g.stays, mate = g.mate && ['blaze', 'fall'].includes(fx.mate), dimly = fx.mate === 'fall' ? .42 : 1;
      if (t < 0 || (!mate && fx.check !== 'beam')) continue;
      if (tiles.length < 3) tiles.push({ at: [g.x, g.y], color: RED, power: 0 });
      const own = tiles.at(-1), by = g.by?.find((b) => !b.leap), any = g.by?.[0], d = any ? [any.x - g.x, any.y - g.y] : [-.5, -.8], l = Math.hypot(...d) || 1, k = much('checkAmt'), first = still ? 0 : Math.exp(-3.2 * t);
      lively = Math.max(lively, 1 - smooth(1.2, 1.7, t));
      if (mate) {
        const in_ = softer(0, 1.0, t) * g.stays, rest = softer(3.6, 5.4, t);
        down((.86 - .34 * rest) * in_ * Math.min(1.1, .4 + .6 * k) * dimly);
        lamps[2] ??= { at: [g.x + d[0] / l * .45 + .16 * Math.sin(t * .8) * (1 - rest), g.y + d[1] / l * .45 - .35, 1.7], mid: [g.x, g.y], pool: 1.55, color: mix(RED, WHITE, .06), power: (2.3 + 1.2 * first) * in_ * (.6 + .4 * k) * dimly, size: .30, white: .40, haze: .16 * (1 - .6 * rest) * dimly };
        own.power = (1.0 + .5 * first) * in_ * k * dimly;
        lively = Math.max(lively, 1 - smooth(4.8, 5.4, t));
        if (g.img) { const side = d[0] > .2 ? -1 : 1, p = (t) => topples(g.x, g.y, side, t, .74); solids.push({ img: g.img, moments: moments(5, t - g.stands, p), fade: 1, shadow: .50, z: .05 }); }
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
    return { room, spot: film?.spot, lamps, wake, shaft, tiles, solids, lively, relief: solid ? 1 : fx?.fly === 'slide' && !dims && !film ? 0 : .8 * lively, drop: solid ? 1 : 0, bloom: (film ? .20 : .34) * Math.min(1, lively + (lamps[2] ? .5 : 0)) + .50 * flare, streak: .9 * flare, grain: .010 * lively };
  }

  globalThis.RookMotion = { SOLID, AIR, times, DOWN, PUT, hung, scaleAt, overLasts: (m) => overAt(m) + OVER, STANDS, BROKEN, FALLS, along, gathered, scene, glows };
})();
