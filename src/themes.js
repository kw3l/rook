// A theme is a dark room with one light in it. chess.com derives its surfaces, text and borders from the
// --color-gray-* and --color-green-* ramps on :root, so a theme sets those two ramps, plus one soft light behind the
// page. Each theme also names the board and clock that belong to it; those are drawn by looks.js.
const { deflateSync, crc32 } = require('node:zlib');

// Colours are OKLCH, [lightness, chroma, hue], so every theme is equally deep whatever its hue.
const GRAYS = { 75: .975, 100: .955, 200: .92, 300: .875, 400: .78, 500: .5, 600: .365, 700: .215, 800: .165, 900: .13 };
const TINT = { 75: .1, 100: .12, 200: .18, 300: .25, 400: .4, 500: .8, 600: 1, 700: 1, 800: .9, 900: .7 }; // share of the theme's chroma
const ACCENTS = { 25: .97, 50: .95, 75: .92, 100: .88, 200: .8, 300: .7, 400: .62, 500: .53, 600: .44, 700: .36, 800: .31, 900: .25 };

// `tint`: chroma and hue of the dark surfaces. `lit`: the one bright key. `light`: [width, height, x, y, colour,
// strength] of each pool of light, in % of the page. `cast`: what the board throws on the page around it.
const THEMES = [
  { id: 'carbon', name: 'Carbon', note: 'Black metal under a white lamp', board: 'graphite', clock: 'key', tint: [0, 0], lit: [.955, .003, 260],
    light: [[62, 58, 38, -14, [.80, .012, 250], .17]], cast: [.62, .02, 255] },
  { id: 'midnight', name: 'Midnight', note: 'Deep water, moon from the left', board: 'tide', clock: 'line', tint: [.034, 258], lit: [.80, .085, 245],
    light: [[74, 78, 8, -18, [.62, .15, 250], .42], [60, 50, 96, 112, [.45, .12, 268], .25]], cast: [.60, .12, 240] },
  { id: 'forest', name: 'Evergreen', note: 'Pine, light through the canopy', board: 'facet', clock: 'dial', tint: [.021, 168], lit: [.82, .085, 163],
    light: [[66, 74, 88, -16, [.68, .13, 160], .34], [50, 46, 0, 108, [.46, .08, 190], .24]], cast: [.62, .11, 162] },
  { id: 'dusk', name: 'Dusk', note: 'Plum sky, copper on the horizon', board: 'dusk', clock: 'glow', tint: [.028, 318], lit: [.81, .085, 48],
    light: [[92, 44, 42, 116, [.70, .14, 45], .46], [110, 84, 60, 116, [.46, .14, 325], .42]], cast: [.62, .12, 25] },
  { id: 'aurora', name: 'Aurora', note: 'Polar night, green into violet', board: 'aurora', clock: 'line', tint: [.027, 275], lit: [.85, .07, 185],
    light: [[58, 62, 20, -20, [.74, .13, 172], .36], [56, 70, 78, -22, [.56, .17, 292], .40]], cast: [.62, .11, 220] },
  { id: 'oled', name: 'OLED', note: 'True black, only the board is lit', board: 'vinyl', clock: 'key', tint: [0, 0], lit: [.80, .125, 140],
    light: [], cast: null, lightness: { 700: .18, 800: 0, 900: 0 } },
  { id: 'classic', name: 'Classic', note: 'chess.com as shipped', board: 'site', clock: 'site', tint: [.004, 75], lit: [.63, .14, 134], ink: '#fff',
    light: [], cast: null, site: false },
];

const oklch = ([l, c, h], a = 1) => `oklch(${l} ${+c.toFixed(4)} ${h}${a < 1 ? ` / ${a}` : ''})`;

function hex([L, C, H]) {
  const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180);
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map((x) => Math.min(1, Math.max(0, x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)))
    .map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

const gray = (t, step) => [t.lightness?.[step] ?? GRAYS[step], t.tint[0] * TINT[step], t.tint[1]];
const onSite = (t) => t.site !== false;

// Wide, dark gradients show steps on a screen with 256 levels. A little fixed grain hides them.
const GRAIN = (() => {
  const N = 128, raw = Buffer.alloc(N * (N * 2 + 1));
  let seed = 7;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = y * (N * 2 + 1) + 1 + x * 2, v = random() - random(); raw[at] = v > 0 ? 255 : 0; raw[at + 1] = Math.abs(v) * 9; }
  const chunk = (type, data) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(N); head.writeUInt32BE(N, 4); head[8] = 8; head[9] = 4; // 8-bit grey with alpha
  return `url(data:image/png;base64,${Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')})`;
})();

/** The theme's light as CSS background layers. Each pool falls off gently, with no visible edge. */
function light(t, k = 1) {
  return t.light.map(([w, h, x, y, c, a]) => {
    const at = (share) => oklch(c, +(a * k * share).toFixed(3));
    return `radial-gradient(${w}% ${h}% at ${x}% ${y}%, ${at(1)}, ${at(.72)} 22%, ${at(.38)} 46%, ${at(.13)} 72%, ${oklch(c, 0)})`;
  });
}

/** CSS that puts chess.com in a theme's room. */
function siteCss(t) {
  if (!onSite(t)) return '';
  const steps = [...Object.keys(GRAYS).map((k) => `--color-gray-${k}: ${oklch(gray(t, k))} !important;`),
    ...Object.entries(ACCENTS).map(([k, l]) => `--color-green-${k}: ${oklch([l, t.lit[1] * (l > .9 ? .4 : 1), t.lit[2]])} !important;`)];
  // chess.com's own background pictures only fit its own colours, so they show in Classic and nowhere else.
  return `:root { ${steps.join(' ')} }
html { background: var(--color-gray-800) !important; }
body, body.theme-background { --theme-background-color: transparent !important; background: none !important; }
${t.light.length ? `body::before { content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none; background: ${[GRAIN, ...light(t)].join(', ')}; }` : ''}
${t.cast ? `:is(wc-chess-board, chess-board, #board.board) { box-shadow: 0 0 0 1px #00000059, 0 18px 110px -8px ${oklch(t.cast, .34)}; }` : ''}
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
  const deep = [t.id === 'oled' ? 0 : GRAYS[900], t.tint[0] * TINT[900], t.tint[1]];
  return {
    id: t.id,
    overlay: hex(deep),
    symbol: '#f4f4f4',
    vars: {
      '--paper': hex(deep), '--card': tone(t.id === 'oled' ? .1 : .158), '--face': tone(.205), '--face-up': tone(.235), '--control': tone(.265),
      '--line': tone(.258), '--edge': tone(.295), '--accent': lit, '--rk-lit': lit, '--rk-lit-ink': litInk,
      '--scene': t.light.length ? [GRAIN, ...light(t, .6)].join(', ') : 'none',
    },
  };
}

/** What the Look panel needs to draw each theme as a small picture of itself. */
const summary = () => THEMES.map((t) => ({ id: t.id, name: t.name, note: t.note, board: t.board, clock: t.clock,
  scene: [...light(t), tokens(t).page].join(', '), face: tokens(t).face, lit: hex(t.lit) }));

const byId = (id) => THEMES.find((t) => t.id === id) ?? THEMES[0];

module.exports = { THEMES, byId, siteCss, tokens, chrome, summary };
