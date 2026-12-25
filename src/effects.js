// What a board does when something happens on it. Each effect is a choice of styles with a strength of its own.
// A set is a choice for all of them at once: every theme brings one, and you change it from there. How they're drawn
// is in site/boards.js; the last move's squares are chess.com's own, shaped here with a mask.
const CHOICES = {
  trail: { name: 'Trail', of: { comet: 'Comet', line: 'Arrow', steps: 'Steps', dots: 'Dots', echo: 'Echo', off: 'Off' } },
  land: { name: 'Landing', of: { ring: 'Ring', focus: 'Focus', pulse: 'Pulse', off: 'Off' } },
  capture: { name: 'Capture', of: { shatter: 'Shatter', sparks: 'Sparks', wave: 'Wave', off: 'Off' } },
  check: { name: 'Check', of: { glow: 'Glow', rings: 'Rings', frame: 'Frame', off: 'Off' } },
  mate: { name: 'Checkmate', of: { spotlight: 'Spotlight', off: 'Off' } },
  turn: { name: 'Whose turn', of: { line: 'Line', glow: 'Glow', off: 'Off' } },
  squares: { name: 'Last move', of: { fill: 'Filled', soft: 'Soft', frame: 'Frame', corners: 'Corners' } },
};
// How far each number may go. 1 is as designed.
const RANGES = { trailAmt: [.2, 2], width: [.4, 2], stay: [0, 2], landAmt: [.2, 2], captureAmt: [.2, 2], checkAmt: [.2, 1.6], turnAmt: [.2, 2], squaresAmt: [.3, 1.6], speed: [.5, 2], surface: [0, 2], move: [0, 2] };
const BASE = { trail: 'comet', land: 'ring', capture: 'sparks', check: 'glow', mate: 'spotlight', turn: 'line', squares: 'fill', color: null, ...Object.fromEntries(Object.keys(RANGES).map((k) => [k, 1])) };

const SETS = {
  quiet: { name: 'Quiet', trail: 'line', trailAmt: .7, width: .8, stay: 0, land: 'off', capture: 'wave', captureAmt: .5, check: 'frame', checkAmt: .8, mate: 'off', turn: 'line', turnAmt: .7, squares: 'fill', squaresAmt: .8 },
  comet: { name: 'Comet', trail: 'comet', land: 'ring', capture: 'sparks', check: 'glow', turn: 'line', squares: 'fill' },
  impact: { name: 'Impact', trail: 'comet', trailAmt: .8, width: .8, stay: .5, land: 'pulse', capture: 'shatter', check: 'rings', turn: 'glow', squares: 'soft' },
  focus: { name: 'Focus', trail: 'line', stay: 1, land: 'focus', capture: 'wave', check: 'frame', turn: 'line', squares: 'corners' },
  echo: { name: 'Echo', trail: 'echo', land: 'off', capture: 'shatter', check: 'glow', turn: 'glow', squares: 'soft' },
  steps: { name: 'Steps', trail: 'steps', stay: .6, land: 'focus', capture: 'shatter', captureAmt: 1.2, check: 'frame', turn: 'line', squares: 'frame' },
};
const setOf = (id) => { const { name: _name, ...set } = SETS[id] ?? SETS.comet; return { ...BASE, ...set }; };

const HEX = /^#[0-9a-f]{6}$/;
/** Effects as they may be stored or shared, or undefined: only known choices, numbers in range and plain colours. */
function clean(fx) {
  if (!fx || typeof fx !== 'object') return undefined;
  const out = {};
  for (const [k, { of }] of Object.entries(CHOICES)) out[k] = typeof fx[k] === 'string' && Object.hasOwn(of, fx[k]) ? fx[k] : BASE[k];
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
  return { fxShared: true, fx: clean({ ...BASE, trail: or(fx.trail, 'comet'), trailAmt: fx.trail, width: fx.width, stay: fx.stay, capture: or(fx.burst, 'sparks'), captureAmt: fx.burst, check: or(fx.check, 'glow'), checkAmt: fx.check, turn: or(fx.edge, 'line'), turnAmt: fx.edge, speed: fx.speed, surface: fx.surface, move: fx.move }) };
}

// The last move's squares. chess.com keeps their colour and place; a mask gives them their shape.
const line = (at, size) => `linear-gradient(#000 0 0) ${at} / ${size} no-repeat`;
const MASKS = {
  soft: 'linear-gradient(90deg, #0003, #000 26% 74%, #0003), linear-gradient(#0003, #000 26% 74%, #0003); mask-composite: intersect',
  frame: [line('0 0', '100% 7%'), line('0 100%', '100% 7%'), line('0 0', '7% 100%'), line('100% 0', '7% 100%'), 'linear-gradient(#0003 0 0)'].join(', '),
  corners: ['0 0', '100% 0', '0 100%', '100% 100%'].flatMap((at) => [line(at, '30% 7%'), line(at, '7% 30%')]).concat('linear-gradient(#0000002e 0 0)').join(', '),
};
function squaresCss(fx, selector, color) {
  const strength = { fill: .5, soft: .6, frame: .95, corners: .95 }[fx.squares] * fx.squaresAmt;
  return `${selector} { ${color ? `background-color: ${color} !important; ` : ''}opacity: ${+Math.min(1, strength).toFixed(3)} !important;${MASKS[fx.squares] ? ` mask: ${MASKS[fx.squares]};` : ''} }\n`;
}

const summary = () => ({ choices: Object.entries(CHOICES).map(([id, c]) => ({ id, name: c.name, of: Object.entries(c.of) })), ranges: RANGES, sets: Object.entries(SETS).map(([id, s]) => ({ id, name: s.name, fx: setOf(id) })) });

module.exports = { SETS, current, clean, moved, setOf, squaresCss, summary };
