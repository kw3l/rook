// A theme is a dark room with one light in it. chess.com derives its surfaces, text and borders from the
// --color-gray-* and --color-green-* ramps on :root, so a theme sets those two ramps, plus one soft light behind the
// page. Each theme also names the board, the clock and the set of effects that belong to it.
const effects = require('./effects');
const { deflateSync, deflateRawSync, inflateRawSync, crc32 } = require('node:zlib');

// Colours are OKLCH, [lightness, chroma, hue], so every theme is equally deep whatever its hue.
const GRAYS = { 75: .975, 100: .955, 200: .92, 300: .875, 400: .78, 500: .5, 600: .365, 700: .215, 800: .165, 900: .13 };
const TINT = { 75: .1, 100: .12, 200: .18, 300: .25, 400: .4, 500: .8, 600: 1, 700: 1, 800: .9, 900: .7 }; // share of the theme's chroma
const ACCENTS = { 25: .97, 50: .95, 75: .92, 100: .88, 200: .8, 300: .7, 400: .62, 500: .53, 600: .44, 700: .36, 800: .31, 900: .25 };

// `tint`: chroma and hue of the dark surfaces. `lit`: the one bright key. `light`: [width, height, x, y, colour,
// strength] of each pool of light, in % of the page. `cast`: what the board throws on the page around it.
// `power` and `glow` are how strong those two are. Everything here can be changed by hand: see `dress`.
const THEMES = [
  { id: 'carbon', name: 'Carbon', note: 'Black metal under a white lamp', board: 'graphite', clock: 'key', fx: 'drift', tint: [0, 0], lit: [.955, .003, 260],
    light: [[62, 58, 38, -14, [.84, .014, 250], .24], [70, 40, 70, 116, [.60, .02, 255], .10]], cast: [.66, .02, 255] },
  { id: 'midnight', name: 'Midnight', note: 'Deep water, moon from the left', board: 'tide', clock: 'line', fx: 'glide', tint: [.040, 260], lit: [.80, .095, 243],
    light: [[74, 82, 6, -18, [.64, .17, 248], .48], [64, 54, 98, 114, [.46, .16, 272], .36]], cast: [.60, .14, 245] },
  { id: 'aurora', name: 'Aurora', note: 'Polar night, green into violet', board: 'aurora', clock: 'frame', fx: 'halo', tint: [.030, 280], lit: [.87, .09, 178],
    light: [[62, 66, 14, -20, [.78, .16, 168], .42], [62, 76, 84, -22, [.56, .21, 298], .50]], cast: [.62, .13, 230] },
  { id: 'forest', name: 'Evergreen', note: 'Pine, light through the canopy', board: 'facet', clock: 'dial', fx: 'path', tint: [.024, 166], lit: [.83, .105, 160],
    light: [[66, 78, 90, -16, [.72, .15, 156], .38], [56, 50, -2, 110, [.46, .10, 185], .32]], cast: [.62, .12, 160] },
  { id: 'dusk', name: 'Dusk', note: 'Plum sky, copper on the horizon', board: 'dusk', clock: 'glow', fx: 'glide', tint: [.034, 325], lit: [.81, .10, 42],
    light: [[96, 46, 42, 116, [.72, .16, 42], .52], [110, 88, 60, 118, [.46, .17, 335], .48]], cast: [.62, .14, 20] },
  { id: 'sakura', name: 'Sakura', note: 'Blossom at night', board: 'bloom', clock: 'outline', fx: 'drift', tint: [.032, 345], lit: [.84, .09, 355],
    light: [[66, 72, 88, -16, [.74, .17, 355], .42], [60, 60, 2, 112, [.50, .17, 300], .38]], cast: [.68, .14, 352] },
  { id: 'ember', name: 'Ember', note: 'Coals in a dark room', board: 'ember', clock: 'level', fx: 'drift', tint: [.020, 32], lit: [.78, .15, 50],
    light: [[100, 52, 50, 120, [.66, .20, 38], .54], [44, 40, 92, -14, [.52, .14, 25], .18]], cast: [.62, .17, 38] },
  { id: 'glacier', name: 'Glacier', note: 'Cold light through ice', board: 'glass', clock: 'ticks', fx: 'path', tint: [.022, 225], lit: [.93, .035, 215],
    light: [[80, 66, 50, -22, [.88, .07, 218], .40], [54, 50, 104, 108, [.56, .12, 240], .28]], cast: [.78, .07, 222] },
  { id: 'royal', name: 'Royal', note: 'Violet velvet, gold thread', board: 'velvet', clock: 'duo', fx: 'halo', tint: [.040, 298], lit: [.85, .115, 86],
    light: [[74, 78, 10, -18, [.54, .20, 296], .48], [46, 44, 96, 112, [.74, .13, 80], .24]], cast: [.56, .16, 296] },
  { id: 'neon', name: 'Neon', note: 'A city after rain', board: 'grid', clock: 'frame', fx: 'path', tint: [.034, 285], lit: [.74, .20, 345],
    light: [[58, 72, -2, 26, [.74, .15, 210], .38], [58, 76, 102, 70, [.64, .26, 342], .42]], cast: [.62, .20, 320] },
  { id: 'garnet', name: 'Garnet', note: 'Wine red, plain and quiet', board: 'garnet', clock: 'key', fx: 'quiet', tint: [.030, 14], lit: [.93, .022, 20],
    light: [[72, 66, 24, -18, [.56, .19, 18], .46], [50, 44, 96, 114, [.44, .13, 5], .24]], cast: [.52, .16, 18] },
  { id: 'noir', name: 'Noir', note: 'A dark stage, every move lights it', board: 'noir', clock: 'glow', fx: 'cinema', tint: [.012, 300], lit: [.74, .19, 2],
    light: [[70, 60, 50, -18, [.62, .06, 300], .30], [64, 46, 50, 118, [.50, .19, 5], .26]], cast: [.52, .10, 345] },
  { id: 'oled', name: 'OLED', note: 'True black, only the board is lit', board: 'vinyl', clock: 'key', fx: 'quiet', tint: [0, 0], lit: [.80, .125, 140],
    light: [[62, 58, 38, -14, [.80, .012, 250], .34], [60, 50, 96, 112, [.60, .012, 250], .2]], power: 0, cast: null, glow: 0, lightness: { 700: .18, 800: 0, 900: 0 } },
  { id: 'classic', name: 'Classic', note: 'chess.com as shipped', board: 'site', clock: 'site', fx: 'quiet', tint: [.004, 75], lit: [.63, .14, 134], ink: '#fff',
    light: [], cast: null, site: false },
];

const oklch = ([l, c, h], a = 1) => `oklch(${l} ${+c.toFixed(4)} ${h}${a < 1 ? ` / ${a}` : ''})`;

/** #rrggbb to [lightness, chroma, hue]. */
function lch(color) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4));
  const [l, m, s] = [.4122214708 * r + .5363325363 * g + .0514459929 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b].map(Math.cbrt);
  const a = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, z = .0259040371 * l + .7827717662 * m - .808675766 * s;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(a, z), (Math.atan2(z, a) * 180 / Math.PI + 360) % 360].map((x) => +x.toFixed(4));
}

function hex([L, C, H]) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map((x) => Math.min(1, Math.max(0, x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)))
    .map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

const gray = (t, step) => [t.lightness?.[step] ?? GRAYS[step], t.tint[0] * TINT[step], t.tint[1]];
const onSite = (t) => t.site !== false;

// Wide, dark gradients show steps on a screen with 256 levels. A little fixed grain hides them;
// more of it looks like film.
const grains = new Map();
function grain(k) {
  if (!k) return null;
  if (grains.has(k)) return grains.get(k);
  const N = 128, raw = Buffer.alloc(N * (N * 2 + 1));
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = y * (N * 2 + 1) + 1 + x * 2, v = random() - random(); raw[at] = v > 0 ? 255 : 0; raw[at + 1] = Math.min(255, Math.abs(v) * 9 * k); }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(N); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 4; // 8-bit grey with alpha
  const url = `url(data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')})`;
  grains.set(k, url);
  return url;
}

/** The theme's light as CSS background layers. Each pool falls off gently, with no visible edge. */
function light(t, k = 1) {
  const power = (t.power ?? 1) * k;
  if (!power) return [];
  return t.light.map(([w, h, x, y, c, a]) => {
    const at = (share) => oklch(c, +Math.min(.95, a * power * share).toFixed(3)), size = t.size ?? 1;
    return `radial-gradient(${+(w * size).toFixed(1)}% ${+(h * size).toFixed(1)}% at ${x}% ${y}%, ${at(1)}, ${at(.72)} 22%, ${at(.38)} 46%, ${at(.13)} 72%, ${oklch(c, 0)})`;
  });
}
/** Light and grain together, or nothing when both are off. */
const scene = (t, k) => { const pools = light(t, k), g = grain(t.grain ?? (pools.length ? 1 : 0)); return [g, ...pools].filter(Boolean).join(', ') || null; };

// ---- changes made by hand

const HEX = /^#[0-9a-f]{6}$/;
const color = (v) => (typeof v === 'string' && HEX.test(v.toLowerCase()) ? v.toLowerCase() : undefined);
const within = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100 : undefined);
const some = (o) => { const kept = Object.entries(o).filter(([, v]) => v !== undefined); return kept.length ? Object.fromEntries(kept) : undefined; };

/** Changes to a theme, with everything that isn't a known colour or number left out: they may come from someone else's code. */
function clean(e) {
  if (!e || typeof e !== 'object') return {};
  const lights = Array.isArray(e.lights) ? e.lights.slice(0, 2).map((l) => some({ c: color(l?.c), x: within(l?.x, -20, 120), y: within(l?.y, -20, 120) }) ?? {}) : undefined;
  const b = e.board, squares = Array.isArray(b?.c) ? b.c.slice(0, 2).map(color) : [];
  const board = typeof b?.id === 'string' && /^[a-z]{1,16}$/.test(b.id) && squares.length === 2 && squares.every(Boolean) && color(b.light) ? { id: b.id, c: squares, light: color(b.light) } : undefined;
  return some({ room: color(e.room), key: color(e.key), lights: lights?.some((l) => some(l)) ? lights : undefined,
    power: within(e.power, 0, 2), size: within(e.size, .4, 2), glow: within(e.glow, 0, 2), grain: within(e.grain, 0, 6), board, fx: effects.clean(e.fx) }) ?? {};
}

/** A theme with changes made to it. The room may take any hue but stays dark, because chess.com's text is white. */
function dress(t, changes) {
  const e = clean(changes), out = { ...t, edits: e };
  if (e.room) {
    const [l, c, h] = lch(e.room), base = Math.min(.26, l);
    out.tint = [Math.min(.075, c / TINT[800]), h];
    out.lightness = { ...t.lightness, 600: .365 + (base - .165) * .6, 700: base + .05 + (base < .02 ? .13 : 0), 800: base, 900: Math.max(0, base - .035) };
  }
  if (e.key) { out.lit = lch(e.key); out.ink = out.lit[0] < .62 ? '#ffffff' : undefined; }
  if (e.lights) out.light = t.light.map((l, i) => { const n = e.lights[i] ?? {}; return [l[0], l[1], n.x ?? l[2], n.y ?? l[3], n.c ? lch(n.c) : l[4], l[5]]; });
  for (const k of ['power', 'size', 'glow', 'grain']) if (e[k] !== undefined) out[k] = e[k];
  if (e.board) out.board = e.board.id;
  return out;
}

/** Every theme there is for these settings: Rook's own, then yours, with the changes made to each. */
function all(s) {
  const yours = (s.mine ?? []).flatMap((m) => { const base = THEMES.find((t) => t.id === m.base); return base ? [{ ...base, id: m.id, name: m.name, board: m.board, clock: m.clock, own: true }] : []; });
  return [...THEMES, ...yours].map((t) => dress(t, s.edits?.[t.id]));
}
const current = (s) => { const list = all(s); return list.find((t) => t.id === s.theme) ?? list[0]; };

const MINE = /^my-[a-z0-9]{4,12}$/;
const named = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 24) : '') || 'My theme';
/** Your themes and the changes made to any theme, as they may be stored. `knows` says whether a board or clock exists. */
function tidy({ mine, edits }, knows) {
  const list = (Array.isArray(mine) ? mine : []).filter((m) => MINE.test(m?.id) && m.base !== 'classic' && THEMES.some((t) => t.id === m.base) && knows('board', m.board) && knows('clock', m.clock))
    .slice(0, 40).map((m) => ({ id: m.id, name: named(m.name), base: m.base, board: m.board, clock: m.clock }));
  const ids = [...THEMES, ...list].map((t) => t.id);
  return { mine: list, edits: Object.fromEntries(ids.flatMap((id) => { const e = clean(edits?.[id]); if (e.board && !knows('board', e.board.id)) delete e.board; return Object.keys(e).length ? [[id, e]] : []; })) };
}

/** A theme as a short text to give to someone, and back again. */
const encode = (t, base) => `ROOK1.${deflateRawSync(JSON.stringify({ n: t.name, b: base, o: t.board, k: t.clock, e: t.edits })).toString('base64url')}`;
function decode(text, knows) {
  const body = /^\s*ROOK1\.([\w-]{8,3000})\s*$/.exec(text)?.[1];
  if (!body) return null;
  try {
    const v = JSON.parse(inflateRawSync(Buffer.from(body, 'base64url'), { maxOutputLength: 8000 }).toString('utf8'));
    const id = `my-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
    const { mine, edits } = tidy({ mine: [{ id, name: v.n, base: v.b, board: v.o, clock: v.k }], edits: { [id]: v.e } }, knows);
    return mine.length ? { theme: mine[0], edits: edits[id] ?? {} } : null;
  } catch { return null; }
}

/** CSS that puts chess.com in a theme's room. */
function siteCss(t, cast = t.cast) {
  if (!onSite(t)) return '';
  const glow = t.glow ?? 1;
  const steps = [...Object.keys(GRAYS).map((k) => `--color-gray-${k}: ${oklch(gray(t, k))} !important;`),
    ...Object.entries(ACCENTS).map(([k, l]) => `--color-green-${k}: ${oklch([l, t.lit[1] * (l > .9 ? .4 : 1), t.lit[2]])} !important;`)];
  // chess.com's own background pictures only fit its own colours, so they show in Classic and nowhere else.
  return `:root { ${steps.join(' ')} }
html { background: var(--color-gray-800) !important; }
body, body.theme-background { --theme-background-color: transparent !important; background: none !important; }
${scene(t) ? `body::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ${scene(t)}; }` : ''}
${cast && glow ? `:is(wc-chess-board, chess-board, #board.board) { box-shadow: 0 0 0 1px #00000059, 0 18px 110px -8px ${oklch(cast, +Math.min(.9, .34 * glow).toFixed(3))}; }` : ''}
* { scrollbar-color: ${oklch(gray(t, 600))} transparent; }\n`;
}

/** Colours the restyle and clocks use on chess.com. `page` also fills a view before its page arrives. */
function tokens(t) {
  return {
    site: onSite(t),
    page: onSite(t) ? hex(gray(t, 800)) : '#302e2b',
    face: oklch(gray(t, onSite(t) ? 700 : 900)),
    lit: hex(t.lit),
    litInk: t.ink ?? hex([.17, Math.min(.03, t.lit[1]), t.lit[2]]),
  };
}

/** Colours for Rook's own window. */
function chrome(t) {
  const tone = (l) => oklch([l, t.tint[0] * .85, t.tint[1]]);
  const { lit, litInk } = tokens(t);
  const deep = gray(t, 900), up = gray(t, 800)[0] - (t.lightness?.[800] === 0 ? .06 : .165); // Rook's own surfaces follow the room's depth
  return {
    id: t.id,
    overlay: hex(deep),
    symbol: '#f4f4f4',
    vars: {
      '--paper': hex(deep), '--card': tone(.158 + up), '--face': tone(.205 + Math.max(0, up)), '--face-up': tone(.235 + Math.max(0, up)), '--control': tone(.265 + Math.max(0, up)),
      '--line': tone(.258 + Math.max(0, up)), '--edge': tone(.295 + Math.max(0, up)), '--accent': t.lit[0] < .55 ? hex([.72, t.lit[1], t.lit[2]]) : lit, /* outlines have to show, also around a black button */ '--rk-lit': lit, '--rk-lit-ink': litInk,
      '--scene': scene(t, .6) ?? 'none',
    },
  };
}

/** What the Look panel needs to draw each theme as a small picture of itself, and to change it. */
const summary = (s) => all(s).map((t) => ({ id: t.id, name: t.name, note: t.note, board: t.board, clock: t.clock, own: Boolean(t.own), plain: !onSite(t), edited: Object.keys(t.edits).length > 0,
  scene: [...light(t), tokens(t).page].join(', '), face: tokens(t).face, page: tokens(t).page, lit: hex(t.lit), look: t.edits.board ?? null, fx: t.fx,
  lights: t.light.map((l) => ({ c: hex(l[4]), x: l[2], y: l[3] })), power: t.power ?? 1, size: t.size ?? 1, glow: t.glow ?? 1, grain: t.grain ?? ((t.power ?? 1) ? 1 : 0) }));

module.exports = { THEMES, all, current, lch, tidy, encode, decode, siteCss, tokens, chrome, summary };
