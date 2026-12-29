// What a board does when something happens on it. Each effect is a choice of styles with a strength of its own.
// A set is a choice for all of them at once: every theme brings one, and you change it from there. How they're drawn
// is in site/boards.js; the last move's squares are chess.com's own, shaped here with a mask.
const CHOICES = {
  light: { name: 'Light', note: 'One lamp goes where the game goes, and the pieces throw their shadows away from it.', of: { follow: 'Follows the move', off: 'Off' } },
  hold: { name: 'Light while you hold it', of: { gather: 'Lights down', glow: 'Glow', off: 'Off' } },
  carry: { name: 'Piece in your hand', note: 'It hangs from the pointer and swings along, exactly where the pointer is.', of: { tilt: '3D', off: 'Flat' } },
  trail: { name: 'Trail', of: { glide: 'Glide', thread: 'Thread', blur: 'Blur', path: 'Path', line: 'Arrow', ember: 'Afterglow', off: 'Off' } },
  land: { name: 'Landing', of: { glow: 'Glow', shadow: 'Shadow', square: 'Square', flare: 'Flare', off: 'Off' } },
  capture: { name: 'Capture', note: 'Each its own: a pawn pushes it over, a knight breaks it, a bishop cuts it, a rook drives it aside, a queen dissolves it.', of: { each: 'Each its own', cut: 'Cut', burst: 'Shatter', fall: 'Topple', melt: 'Dissolve', fade: 'Fade', off: 'Off' } },
  check: { name: 'Check', of: { glow: 'Glow', square: 'Square', frame: 'Edge', beam: 'Red light', off: 'Off' } },
  mate: { name: 'Checkmate', of: { fall: 'The king falls', blaze: 'Lights out', spotlight: 'Spotlight', dim: 'Dim', off: 'Off' } },
  fly: { name: 'Moving piece', note: 'Rook brings a piece to its square sooner than chess.com does. Off leaves it to chess.com.', of: { flip: '3D flip', lift: '3D lift', slide: 'Slide', off: 'Off' } },
  camera: { name: 'Camera', note: 'Goes to your move and back. It lets go the moment you press the mouse.', of: { push: 'Zoom in', lean: 'Tilt', off: 'Off' } },
  depth: { name: 'Pieces', of: { solid: 'In relief', off: 'Flat' } },
  tiles: { name: 'Squares in 3D', of: { tilt: 'Tilt', off: 'Off' } },
  turn: { name: 'Whose turn', of: { line: 'Line', glow: 'Glow', off: 'Off' } },
  squares: { name: 'Last move', of: { fill: 'Filled', soft: 'Soft', frame: 'Edge' } },
  tone: { name: 'Colour of the light', of: { one: 'One colour', piece: 'By piece' } },
  reach: { name: 'Squares it now reaches', note: 'In finished games and reviews only, never while you play.', of: { dots: 'Dots', off: 'Off' } },
};
// How far each number may go. 1 is as designed.
const RANGES = { lightAmt: [.2, 1.6], holdAmt: [.2, 2], trailAmt: [.2, 2], width: [.4, 2], stay: [0, 2], landAmt: [.2, 2], captureAmt: [.2, 2], checkAmt: [.2, 1.6], tilesAmt: [.2, 2], flyAmt: [.2, 2], carryAmt: [.2, 2], cameraAmt: [.2, 2], turnAmt: [.2, 2], squaresAmt: [.3, 1.6], speed: [.5, 2] };
// Styles that are gone, and what comes closest.
const WAS = { trail: { comet: 'glide', steps: 'path', dots: 'thread', echo: 'blur' }, land: { ring: 'glow', focus: 'square', pulse: 'square' }, capture: { shatter: 'burst', sparks: 'melt', wave: 'melt', dust: 'melt', glow: 'melt' }, check: { rings: 'glow' }, squares: { corners: 'frame' } };
const BASE = { light: 'off', hold: 'off', trail: 'glide', land: 'glow', capture: 'fade', check: 'glow', mate: 'spotlight', turn: 'line', squares: 'fill', tone: 'one', reach: 'off', tiles: 'off', fly: 'off', carry: 'off', camera: 'off', depth: 'off', color: null, ...Object.fromEntries(Object.keys(RANGES).map((k) => [k, 1])), stay: 0 };

const SETS = {
  quiet: { name: 'Quiet', trail: 'thread', trailAmt: .8, land: 'off', capture: 'fade', check: 'square', checkAmt: .8, mate: 'off', turn: 'line', turnAmt: .7, squares: 'fill', squaresAmt: .8, fly: 'slide' },
  glide: { name: 'Glide', light: 'follow', lightAmt: .5, trail: 'glide', trailAmt: .8, land: 'glow', landAmt: .8, capture: 'each', check: 'glow', mate: 'fall', turn: 'line', squares: 'fill', fly: 'lift', flyAmt: .8, carry: 'tilt' },
  drift: { name: 'Drift', light: 'follow', lightAmt: .4, hold: 'glow', trail: 'blur', land: 'shadow', capture: 'melt', check: 'glow', mate: 'fall', turn: 'glow', squares: 'fill', fly: 'lift', carry: 'tilt' },
  halo: { name: 'Halo', light: 'follow', lightAmt: .65, hold: 'gather', holdAmt: .6, trail: 'ember', land: 'glow', capture: 'each', check: 'beam', checkAmt: .8, mate: 'fall', turn: 'glow', squares: 'fill', fly: 'lift', carry: 'tilt' },
  path: { name: 'Path', trail: 'path', land: 'square', landAmt: .7, capture: 'fade', check: 'square', mate: 'dim', turn: 'line', squares: 'fill', fly: 'slide' },
  study: { name: 'Study', trail: 'line', stay: 1, land: 'off', capture: 'fade', check: 'frame', mate: 'dim', turn: 'line', squares: 'frame', fly: 'slide' },
  depth: { name: 'Depth', light: 'follow', lightAmt: .7, hold: 'glow', trail: 'ember', trailAmt: .6, land: 'shadow', capture: 'cut', check: 'beam', mate: 'fall', turn: 'line', squares: 'soft', fly: 'lift', flyAmt: 1.2, carry: 'tilt', camera: 'push', depth: 'solid' },
  cinema: { name: 'Cinema', light: 'follow', hold: 'gather', trail: 'ember', land: 'off', capture: 'each', check: 'beam', mate: 'blaze', turn: 'line', turnAmt: .6, squares: 'soft', squaresAmt: .45, tone: 'piece', fly: 'flip', carry: 'tilt', camera: 'push', depth: 'solid' },
};
/** A set in full. `tune` is what a theme does differently from it. */
const setOf = (id, tune) => { const { name: _name, ...set } = SETS[id] ?? SETS.glide; return { ...BASE, ...set, ...tune }; };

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
const current = (s, theme) => (s.fxShared && clean(s.fx)) || clean(theme.edits?.fx) || setOf(theme.fx, theme.tune);

/** A saved copy of Cinema or Depth as they once were, with sparks and a red beam. Now a lamp does all of that. */
function calmer(fx) {
  if (!fx || typeof fx !== 'object' || fx.light !== undefined) return fx;
  const cinema = fx.trail === 'ember' && fx.capture === 'burst', solid = cinema || fx.depth === 'solid';
  return { ...fx, ...(fx.tiles === 'tilt' && { tiles: 'off' }), ...(solid && { light: 'follow', lightAmt: cinema ? 1 : .7 }), ...(cinema && { land: 'off', reach: 'off', hold: fx.hold ?? 'gather', squaresAmt: Math.min(.45, fx.squaresAmt ?? 1) }) };
}

/** Up to 0.6 the effects were nine sliders for every theme. Kept if they were ever moved. */
function moved(fx) {
  if (typeof fx?.trail !== 'number') return null;
  if (Object.values(fx).every((v) => v === 1)) return { fx: null, fxShared: false };
  const or = (v, id) => (v ? id : 'off');
  return { fxShared: true, fx: clean({ ...BASE, trail: or(fx.trail, 'glide'), trailAmt: fx.trail, width: fx.width, stay: fx.stay, capture: or(fx.burst, 'dust'), captureAmt: fx.burst, check: or(fx.check, 'glow'), checkAmt: fx.check, turn: or(fx.edge, 'line'), turnAmt: fx.edge, speed: fx.speed }) };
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

module.exports = { SETS, current, clean, calmer, moved, setOf, squaresCss, summary };
