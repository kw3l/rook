// What a board does when something happens on it. Each effect is a choice of styles with a strength of its own.
// A set is a choice for all of them at once: every theme brings one, and you change it from there. How they're drawn
// is in site/boards.js; the last move's squares are chess.com's own, shaped here with a mask.
const CHOICES = {
  trail: { name: 'Trail', of: { glide: 'Glide', thread: 'Thread', blur: 'Blur', path: 'Path', line: 'Arrow', ember: 'Embers', off: 'Off' } },
  land: { name: 'Landing', of: { glow: 'Glow', shadow: 'Shadow', square: 'Square', flare: 'Flare', off: 'Off' } },
  capture: { name: 'Capture', of: { fade: 'Fade', dust: 'Dust', glow: 'Glow', burst: 'Burst', off: 'Off' } },
  check: { name: 'Check', of: { glow: 'Glow', square: 'Square', frame: 'Edge', beam: 'Beam', off: 'Off' } },
  mate: { name: 'Checkmate', of: { spotlight: 'Spotlight', dim: 'Dim', blaze: 'Blaze', off: 'Off' } },
  turn: { name: 'Whose turn', of: { line: 'Line', glow: 'Glow', off: 'Off' } },
  squares: { name: 'Last move', of: { fill: 'Filled', soft: 'Soft', frame: 'Edge' } },
  tone: { name: 'Colour of the light', of: { one: 'One colour', piece: 'By piece' } },
  reach: { name: 'Squares it now reaches', note: 'In finished games and reviews only, never while you play.', of: { dots: 'Dots', off: 'Off' } },
};
// How far each number may go. 1 is as designed.
const RANGES = { trailAmt: [.2, 2], width: [.4, 2], stay: [0, 2], landAmt: [.2, 2], captureAmt: [.2, 2], checkAmt: [.2, 1.6], turnAmt: [.2, 2], squaresAmt: [.3, 1.6], speed: [.5, 2], surface: [0, 2], move: [0, 2] };
// Styles that are gone, and what comes closest.
const WAS = { trail: { comet: 'glide', steps: 'path', dots: 'thread', echo: 'blur' }, land: { ring: 'glow', focus: 'square', pulse: 'square' }, capture: { shatter: 'dust', sparks: 'dust', wave: 'glow' }, check: { rings: 'glow' }, squares: { corners: 'frame' } };
const BASE = { trail: 'glide', land: 'glow', capture: 'fade', check: 'glow', mate: 'spotlight', turn: 'line', squares: 'fill', tone: 'one', reach: 'off', color: null, ...Object.fromEntries(Object.keys(RANGES).map((k) => [k, 1])), stay: 0 };

const SETS = {
  quiet: { name: 'Quiet', trail: 'thread', trailAmt: .8, land: 'off', capture: 'fade', check: 'square', checkAmt: .8, mate: 'off', turn: 'line', turnAmt: .7, squares: 'fill', squaresAmt: .8 },
  glide: { name: 'Glide', trail: 'glide', land: 'glow', landAmt: .8, capture: 'fade', check: 'glow', mate: 'spotlight', turn: 'line', squares: 'fill' },
  drift: { name: 'Drift', trail: 'blur', land: 'shadow', capture: 'dust', check: 'glow', mate: 'spotlight', turn: 'glow', squares: 'soft' },
  halo: { name: 'Halo', trail: 'glide', trailAmt: .8, width: 1.5, land: 'glow', capture: 'glow', check: 'glow', mate: 'spotlight', turn: 'glow', squares: 'soft' },
  path: { name: 'Path', trail: 'path', land: 'square', landAmt: .7, capture: 'fade', check: 'square', mate: 'dim', turn: 'line', squares: 'fill' },
  study: { name: 'Study', trail: 'line', stay: 1, land: 'off', capture: 'fade', check: 'frame', mate: 'dim', turn: 'line', squares: 'frame' },
  cinema: { name: 'Cinema', trail: 'ember', land: 'flare', capture: 'burst', check: 'beam', mate: 'blaze', turn: 'line', turnAmt: .7, squares: 'soft', tone: 'piece', reach: 'dots' },
};
const setOf = (id) => { const { name: _name, ...set } = SETS[id] ?? SETS.glide; return { ...BASE, ...set }; };

const HEX = /^#[0-9a-f]{6}$/;
/** Effects as they may be stored or shared, or undefined: only known choices, numbers in range and plain colours. */
function clean(fx) {
  if (!fx || typeof fx !== 'object') return undefined;
  const out = {};
  for (const [k, { of }] of Object.entries(CHOICES)) {
    const v = typeof fx[k] === 'string' && Object.hasOwn(WAS[k] ?? {}, fx[k]) ? WAS[k][fx[k]] : fx[k];
    out[k] = typeof v === 'string' && Object.hasOwn(of, v) ? v : BASE[k];
  }
  for (const [k, [lo, hi]] of Object.entries(RANGES)) out[k] = typeof fx[k] === 'number' && Number.isFinite(fx[k]) ? Math.round(Math.min(hi, Math.max(lo, fx[k])) * 100) / 100 : BASE[k];
  out.color = typeof fx.color === 'string' && HEX.test(fx.color.toLowerCase()) ? fx.color.toLowerCase() : null;
  return out;
}

/** The effects in use: the theme's own with your changes, or one set for every theme when you asked for that. */
const current = (s, theme) => (s.fxShared && clean(s.fx)) || clean(theme.edits?.fx) || setOf(theme.fx);

/** Up to 0.6 the effects were nine sliders for every theme. Kept if they were ever moved. */
function moved(fx) {
  if (typeof fx?.trail !== 'number') return null;
  if (Object.values(fx).every((v) => v === 1)) return { fx: null, fxShared: false };
  const or = (v, id) => (v ? id : 'off');
  return { fxShared: true, fx: clean({ ...BASE, trail: or(fx.trail, 'glide'), trailAmt: fx.trail, width: fx.width, stay: fx.stay, capture: or(fx.burst, 'dust'), captureAmt: fx.burst, check: or(fx.check, 'glow'), checkAmt: fx.check, turn: or(fx.edge, 'line'), turnAmt: fx.edge, speed: fx.speed, surface: fx.surface, move: fx.move }) };
}

// The last move's squares. chess.com keeps their colour and place; a mask gives them their shape.
const MASKS = { // the preview in shell.css has the same two
  soft: 'linear-gradient(90deg, #0007, #000 18% 82%, #0007), linear-gradient(#0007, #000 18% 82%, #0007); mask-composite: intersect',
  frame: 'linear-gradient(90deg, #000, #0000 20% 80%, #000), linear-gradient(#000, #0000 20% 80%, #000), linear-gradient(#0004 0 0)',
};
function squaresCss(fx, selector, color) {
  const strength = { fill: .5, soft: .55, frame: .85 }[fx.squares] * fx.squaresAmt;
  if (fx.tone === 'piece') color = `var(--rk-tone, ${color || '#f5f682'})`; // set on the board with each move, in site/boards.js
  return `${selector} { ${color ? `background-color: ${color} !important; ` : ''}opacity: ${+Math.min(1, strength).toFixed(3)} !important;${MASKS[fx.squares] ? ` mask: ${MASKS[fx.squares]};` : ''} }\n`;
}

const summary = () => ({ choices: Object.entries(CHOICES).map(([id, c]) => ({ id, name: c.name, note: c.note, of: Object.entries(c.of) })), ranges: RANGES, sets: Object.entries(SETS).map(([id, s]) => ({ id, name: s.name, fx: setOf(id) })) });

module.exports = { SETS, current, clean, moved, setOf, squaresCss, summary };
