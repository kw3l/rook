// Everything besides colour that Rook changes on chess.com: clocks, boards, pieces, icons, sizing and the
// restyle (type, flat buttons). Colours are in themes.js, living boards in site/boards.js.
const fs = require('node:fs');
const path = require('node:path');
const themes = require('./themes');
const effects = require('./effects');
const parts = require('./parts');
const icons = require('./icons');

const font = (file) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, '..', 'assets', 'fonts', file)).toString('base64')}) format("woff2")`;
const FONTS = `@font-face { font-family: "Rook Grotesk"; src: ${font('hanken-grotesk-wght.woff2')}; font-weight: 100 900; }\n`;
const CLOCK_CSS = fs.readFileSync(path.join(__dirname, 'site', 'clock.css'), 'utf8');

const CLOCKS = [
  { id: 'key', name: 'Key' }, { id: 'line', name: 'Line' }, { id: 'dial', name: 'Dial' }, { id: 'glow', name: 'Glow' },
  { id: 'frame', name: 'Frame' }, { id: 'level', name: 'Level' }, { id: 'ticks', name: 'Seconds' }, { id: 'outline', name: 'Outline' },
  { id: 'duo', name: 'Duo' }, { id: 'tempo', name: 'Tempo' }, { id: 'site', name: 'Chess.com' },
];

const TICKS = ['roll', 'fade', 'still']; // how a clock's numbers change

// `c`: light and dark square. The dark ones stay in the middle, so black pieces show as well as white ones.
// `light`: the last move, in a hue neither square has.
// The living ones have a surface that moves (site/boards.js); the others are plain squares. Both have the effects.
const LIVING = [
  { id: 'tide', name: 'Tide', c: ['#dde8f1', '#5f8db3'], light: '#19c3ff' },
  { id: 'dusk', name: 'Dusk', c: ['#f0e6e4', '#b05a5e'], light: '#ff9a3d' },
  { id: 'graphite', name: 'Graphite', c: ['#ccd2da', '#707a88'], light: '#3fa9ff' },
  { id: 'facet', name: 'Facet', c: ['#e3eee7', '#43906f'], light: '#22e0a0' },
  { id: 'aurora', name: 'Aurora', c: ['#e2e9f1', '#5a86a8'], light: '#5cf0d0' },
  { id: 'bloom', name: 'Blossom', c: ['#f4e6ec', '#b8718f'], light: '#ff7fb6' },
  { id: 'ember', name: 'Ember', c: ['#f0e2dd', '#b9502f'], light: '#ff9a2e' },
  { id: 'glass', name: 'Glass', c: ['#eaf1f6', '#83a7bf'], light: '#22b8ff' },
  { id: 'velvet', name: 'Velvet', c: ['#e8e3f0', '#7559a8'], light: '#ffc23d' },
  { id: 'grid', name: 'Grid', c: ['#d9dbf2', '#6a5fc0'], light: '#ff4fd0' },
  { id: 'noir', name: 'Noir', c: ['#aca7ba', '#474653'], light: '#ff4f8b' },
];
const BOARDS = [
  { id: 'site', name: 'Chess.com' },
  { id: 'vinyl', name: 'Club', c: ['#e9efe2', '#5b9160'], light: '#7be04a' },
  { id: 'sea', name: 'Sea', c: ['#dcebea', '#4f9399'], light: '#2fe0e6' },
  { id: 'slate', name: 'Slate', c: ['#dce1e8', '#73849c'], light: '#4db4ff' },
  { id: 'mono', name: 'Mono', c: ['#e8eaed', '#8d939c'], light: '#5aa9ff' },
  { id: 'walnut', name: 'Walnut', c: ['#eedcc6', '#ab7750'], light: '#ff9f45' },
  { id: 'brick', name: 'Brick', c: ['#f1dfd8', '#ba6350'], light: '#ff9a4d' },
  { id: 'plum', name: 'Plum', c: ['#ebe4ef', '#8b6ca3'], light: '#ff86c8' },
  { id: 'garnet', name: 'Garnet', c: ['#f0e3e3', '#a34a55'], light: '#ff8a5c' },
];
// Themes, boards and clocks that are gone, and what comes closest.
const MOVED = { theme: { nord: 'midnight', graphite: 'carbon', ember: 'dusk', rose: 'dusk' }, board: { ripple: 'tide', hatch: 'graphite', ascii: 'graphite', glow: 'graphite', coal: 'mono', news: 'mono' }, clock: { hatch: 'dial', ascii: 'dial' } };

const PIECES = [
  { id: 'site', name: 'Chess.com' }, { id: 'neo', name: 'Neo' }, { id: 'classic', name: 'Classic' }, { id: 'alpha', name: 'Alpha' },
  { id: 'club', name: 'Club' }, { id: 'tournament', name: 'Tourney' }, { id: 'wood', name: 'Wood' }, { id: 'neo_wood', name: 'Neo wood' },
  { id: 'cases', name: 'Cases' }, { id: 'condal', name: 'Condal' }, { id: 'book', name: 'Book' }, { id: 'newspaper', name: 'Newspaper' },
  { id: 'modern', name: 'Modern' }, { id: 'icy_sea', name: 'Icy sea' }, { id: '8_bit', name: '8-bit' },
];
const pieceUrl = (set, p) => `https://images.chesscomfiles.com/chess-themes/pieces/${set}/150/${p}.png`;

const findBoard = (id) => LIVING.find((x) => x.id === id) ?? BOARDS.find((x) => x.id === id);
// A picture of eight by eight squares. As a repeated gradient, squares could end a pixel apart from row to row.
const checks = ([light, dark]) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" preserveAspectRatio="none" shape-rendering="crispEdges"><path fill="${light}" d="M0 0h8v8H0z"/><path fill="${dark}" d="${
  Array.from({ length: 32 }, (_, i) => `M${(i % 4) * 2 + (i >> 2 & 1 ? 0 : 1)} ${i >> 2}h1v1h-1z`).join('')}"/></svg>`)}") 0 0 / 100% 100%`;

// chess.com's boards; its start page has a plain one of its own.
const ON_BOARD = ':is(wc-chess-board, chess-board, #board.board)';

// chess.com marks the last move, and squares you click, with one kind of highlight. Its red ones (premoves, squares you mark) keep
// their own colour, or a premove would look like a move that was played.
const NOT_RED = ['244, 42, 50', '235, 97, 80'].map((c) => `:not([style*="rgb(${c})"])`).join('');

/** The board in use, in the colours chosen for it. */
function boardOf(s, theme) {
  const b = findBoard(s.board), own = theme.edits.board;
  return own?.id === b.id && b.c ? { ...b, c: own.c, light: own.light, own: true } : b;
}

/** How a board is drawn (site/boards.js): its own surface, plain squares, or only effects over chess.com's picture. */
const shaderOf = (b) => (LIVING.some((l) => l.id === b.id) ? b.id : b.c ? 'flat' : 'clear');
const NO_FX = { move: 0, trail: 'off', land: 'off', capture: 'off', check: 'off', mate: 'off', turn: 'off', tone: 'one', reach: 'off' };
const OVER_SITE = { c: ['#eeeeee', '#888888'], light: null }; // the squares aren't drawn, and the page says what colour it marks moves in
// The last move's squares, and any you click. Red ones (premoves, squares you mark) are left alone.
const MARKED = `:is(wc-chess-board, chess-board) .highlight[style*="opacity: 0.5"]${NOT_RED}`;

function boardCss(b) {
  if (!b?.c) return '';
  const [light, dark] = b.c; // a living board's own squares show until its first frame, and stay if the PC can't draw it
  return `${ON_BOARD} { background: ${checks(b.c)} !important; }
.coordinate-light { fill: ${dark} !important; } .coordinate-dark { fill: ${light} !important; }\n`;
}

// Rook's own layers on a board. Two are under the pieces; sparks float over them, and may leave the board.
const LAYERS = `.rk-board, .rk-over { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: inherit; pointer-events: none; }
.rk-sky { position: absolute; pointer-events: none; z-index: 5; }\n`;

function pieceCss(id) {
  if (id === 'site' || !PIECES.some((p) => p.id === id)) return '';
  return ['w', 'b'].flatMap((c) => [...'kqrbnp'].map((p) =>
    `${ON_BOARD} .piece.${c}${p}, .promotion-piece.${c}${p} { background-image: url(${pieceUrl(id, c + p)}) !important; }`)).join('\n') + '\n';
}

// Nothing here touches the board: chess.com positions a dragged piece itself, and any transform or
// animation of ours on it moves the piece away from the pointer.
const MOTION = `@media (prefers-reduced-motion: no-preference) {
@keyframes rk-in { from { opacity: 0; translate: 0 6px; } }
.board-modal-component, [class*="game-over-modal-shell-content"] { animation: rk-in .22s cubic-bezier(.2,.8,.2,1); }
[class*="cc-button-component"]:active { translate: 0 1px; }
}
`;

// chess.com shows some of its game buttons (Resign, Undo, Hint...) as a bare icon and keeps the word for screen
// readers. This writes that word on the button, in whatever language the page is in. Move arrows stay arrows.
const BARE = '.board-layout-sidebar [class*="cc-button-component"][aria-label]:not(:has(> span:not([class*="cc-button-icon"]))):not(.game-buttons-container-component > *, .bottom-nav-buttons > *):not(:has(svg[data-glyph^="arrow-chevron"]))';
const SMALL = '.game-controls-controller-component [class*="cc-icon-button-component"][aria-label]';
const GAME_BUTTONS = `
.game-controls-controller-component { container-type: inline-size; }
${BARE} { display: flex !important; align-items: center; justify-content: center; gap: 8px; }
${BARE}::after { content: attr(aria-label) !important; position: static !important; display: block !important; width: auto !important; height: auto !important; background: none !important; box-shadow: none !important; opacity: 1 !important;
  font: 560 15px/1.2 "Rook Grotesk", "Segoe UI", sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* four or more in a row leave no room beside the icon, so the word goes under it and may use the button's padding */
:has(> :nth-child(4)) > ${BARE} { flex-direction: column; gap: 2px; }
:has(> :nth-child(4)) > ${BARE}::after { font-size: 11px; letter-spacing: -.02em; margin-inline: -14px; max-width: none; overflow: visible; }
${SMALL} { width: auto !important; padding: 0 8px !important; gap: 6px; display: inline-flex !important; align-items: center; }
${SMALL}::after { content: attr(aria-label) !important; position: static !important; font: 500 13px/1 "Rook Grotesk", "Segoe UI", sans-serif; white-space: nowrap; }
@container (max-width: 420px) {
  ${BARE} { flex-direction: column; gap: 2px; } ${BARE}::after { font-size: 11px; max-width: 100%; }
  ${SMALL} { padding: 0 5px !important; } ${SMALL}::after { font-size: 12px; }
}
.board-layout-sidebar [class*="cc-icon-button-component"], .board-layout-sidebar .eco-opening-component a { color: #ffffffc7 !important; }
.board-layout-sidebar [class*="cc-icon-button-component"]:hover { color: #fff !important; background: #ffffff1a !important; border-radius: 4px; }
`;

function restyleCss(t) {
  return `
body, button, input, select, textarea, h1, h2, h3, h4, h5, [class*="cc-text"], [class*="cc-heading"], [class*="cc-button"], [class*="cc-sidebar-header-title"], [class*="game-over-modal"] {
  font-family: "Rook Grotesk", "Segoe UI", sans-serif !important; }
h1, h2, h3, [class*="cc-heading"], [class*="cc-sidebar-header-title"] { font-weight: 640 !important; letter-spacing: -.02em !important; text-shadow: none !important; }

/* flat, square buttons: one lit, the rest quiet */
[class*="cc-button-component"], [class*="cc-feature-button-component"], .cc-dropdown-button-component { border-radius: 4px !important; }
[class*="cc-button-component"] { text-shadow: none !important; letter-spacing: -.01em; }
[class*="cc-button-component"], [class*="cc-button-component"] > span { font-weight: 620 !important; }
[class*="cc-button-primary"] { background: var(--rk-lit) !important; box-shadow: none !important; }
[class*="cc-button-primary"]:hover { background: color-mix(in srgb, var(--rk-lit) 88%, #fff) !important; }
[class*="cc-button-primary"], [class*="cc-button-primary"] :is(span, svg, div) { color: var(--rk-lit-ink) !important; fill: var(--rk-lit-ink); text-shadow: none !important; }
[class*="cc-button-secondary"] { background: #ffffff1f !important; box-shadow: inset 0 0 0 1px #ffffff24 !important; color: #f3f4f6 !important; }
[class*="cc-button-secondary"]:hover { background: #ffffff2e !important; }

/* sidebar */
.sidebar-link { border-radius: 4px !important; }
.sidebar-link-text { font-weight: 520 !important; font-size: 15px !important; }
.sidebar-container { box-shadow: 1px 0 0 #ffffff0d !important; ${t.site ? 'background: #00000038 !important; ' : ''}}

/* side panel and dialogs */
.board-layout-sidebar > *, [class*="game-over-modal-shell-content"], .board-modal-component { border-radius: 4px !important; }
/* the panel beside the board is a surface of its own, so it doesn't fade into the page */
.board-layout-sidebar > :is(.sidebar-component, div):first-child { background-color: color-mix(in srgb, var(--rk-face) ${t.site ? 62 : 72}%, transparent) !important; box-shadow: inset 0 0 0 1px #ffffff14, inset 0 1px 0 #ffffff12; }
.cc-confirmation-popover-popover, [class*="cc-popover-wrapper-motion"] { background-image: none !important; }
/* pieces you've taken: larger, and black ones get a light edge so they show on a dark page */
.captured-pieces { zoom: 1.2; }
.captured-pieces [class*="captured-pieces-b-"] { filter: drop-shadow(0 0 .6px #fff) drop-shadow(0 0 .6px #ffffffb0); }
.captured-pieces-score { color: #ffffffc7 !important; font-weight: 600; }
.bot-speech-content-botMessage { background: var(--rk-face) !important; color: var(--rk-ink) !important; border-radius: 4px !important; box-shadow: inset 0 0 0 1px #ffffff14; }
.bot-speech-content-botMessage * { color: inherit !important; } .bot-speech-content-tip-path { fill: var(--rk-face) !important; }`;
}

// The space ads leave behind once their hosts are blocked.
const NO_ADS = `.board-layout-ad, .leaderboard-ad-component, :is([id^="leaderboard-"], [id^="medium-rectangle-"])[id$="-ad"], .medium-rectangle-ad-component, [class*="game-over-ad"] { display: none !important; }
body { --adWidth: 0rem !important; }\n`;

// chess.com remembers a board size in pixels, from whatever window it was last set in. Rook keeps a share of
// the room there is instead, so the board fills the window, or the same part of any window you put it in.
const ROOM = 'min(var(--boardMaxWidthWithPieces), var(--boardMaxHeight))';
const sizeOf = (v) => (v >= .2 && v < 1 ? Math.round(v * 1e4) / 1e4 : 1);
const fit = (size) => `body { --modifiedBoardWidth: ${size < 1 ? `calc(${size} * ${ROOM})` : '9999px'} !important; }\n`;

const HOST = ':is(.clock-component, .move-time-time)[data-rk]';
const CLOCK_HOSTS = `${HOST} { position: relative !important; background: none !important; box-shadow: none !important; opacity: 1 !important; min-width: 140px; height: 40px; }
${HOST} > :not(.rk-clock) { opacity: 0 !important; }
.rk-watch { position: absolute; right: 0; top: 0; width: 140px; height: 40px; }\n`;

/** What a chess.com page needs from Rook: { css, tint, own, clock, motion, fxLive, living, board }. */
function forSite(s) {
  const theme = themes.current(s);
  const t = themes.tokens(theme);
  const board = boardOf(s, theme);
  const fx = effects.current(s, theme);
  const color = fx.color || board.light;
  const shader = shaderOf(board);
  const drawn = s.effects || LIVING.some((b) => b.id === board.id);
  // On its own theme a board casts that theme's colour; any other board casts the colour of its dark squares.
  const dark = board.c && themes.lch(board.c[1]);
  const cast = (theme.cast && board.id === themes.THEMES.find((x) => x.cast === theme.cast)?.board && !theme.edits.board) || !dark ? theme.cast : [.62, Math.min(.14, dark[1] * 1.4), dark[2]];
  const size = sizeOf(s.boardSize);
  // Colours (and the board's size) are apart from the rest, so that picking one replaces a few lines and not the fonts and pictures.
  const tint = [themes.siteCss(theme, cast), `:root { --rk-face: ${t.face}; --rk-ink: #f3f4f6; --rk-lit: ${t.lit}; --rk-lit-ink: ${t.litInk}; }\n`, boardCss(board), s.effects || board.c ? effects.squaresCss(s.effects ? fx : { squares: 'fill', squaresAmt: 1 }, MARKED, s.effects ? color : board.light) : '', s.fitBoard ? fit(size) : '', parts.siteCss(s)].join('');
  const clock = CLOCKS.some((c) => c.id === s.clock) ? s.clock : CLOCKS[0].id;
  const css = [
    FONTS,
    // chess.com fades its background in on every page load.
    'html, body { transition: none !important; }\n',
    s.restyle ? restyleCss(t) : '',
    s.words ? GAME_BUTTONS : '',
    icons.siteCss(s.icons),
    pieceCss(s.pieces),
    LAYERS,
    clock === 'site' ? '' : `${CLOCK_CSS}\n${CLOCK_HOSTS}`,
    s.motion ? MOTION : '',
    s.blockAds ? NO_ADS : '',
  ].join('');
  return { css, tint, own: s.customCss || '', size: s.fitBoard ? size : null, room: ROOM, clock, clockTick: s.clockTick, clockLow: s.clockLow, motion: s.motion, fxLive: s.fxLive, living: drawn ? shader : null, board: drawn ? { ...(shader === 'clear' ? OVER_SITE : {}), ...board, fx: { ...fx, ...(s.effects ? {} : NO_FX) } } : null };
}

const summary = () => ({ effects: effects.summary(), parts: parts.summary(), clocks: CLOCKS, living: LIVING, boards: BOARDS, icons: icons.summary(), pieces: PIECES.map((p) => ({ ...p, img: p.id === 'site' ? null : pieceUrl(p.id, 'wn') })) });

const knows = (kind, id) => (kind === 'clock' ? CLOCKS.some((c) => c.id === id) : Boolean(findBoard(id)));
/** Themes, changes and effects as they may be stored. */
const tidy = ({ mine, edits, fx }) => ({ ...themes.tidy({ mine, edits }, knows), fx: effects.clean(fx) ?? null });
/** The theme in use as a text to share, and a theme from such a text (or null). */
const share = (s) => themes.encode(themes.current(s), s.mine.find((m) => m.id === s.theme)?.base ?? s.theme);
const unshare = (text) => themes.decode(String(text), knows);

/** Swap a clock, board or theme that no longer exists for the one that comes closest. */
function repair(s) {
  const out = {};
  for (const [key, moved] of Object.entries(MOVED)) if (moved[s[key]]) out[key] = moved[s[key]];
  const older = effects.moved(s.fx);
  if (older) out.fxShared = older.fxShared;
  Object.assign(out, tidy({ mine: s.mine, edits: s.edits, fx: older ? older.fx : s.fx }));
  if (!TICKS.includes(s.clockTick)) out.clockTick = TICKS[0];
  if (![...themes.THEMES, ...out.mine].some((t) => t.id === (out.theme ?? s.theme))) out.theme = themes.THEMES[0].id;
  if (!CLOCKS.some((c) => c.id === (out.clock ?? s.clock))) out.clock = CLOCKS[0].id;
  out.hide = parts.tidyHide(s.hide);
  out.hidden = parts.tidyOwn(s.hidden);
  if (!findBoard(out.board ?? s.board)) out.board = LIVING[0].id;
  return out;
}

module.exports = { sizeOf, repair, tidy, share, unshare, forSite, summary, KEYS: ['theme', 'edits', 'mine', 'fx', 'clock', 'board', 'pieces', 'icons', 'fxShared', 'fxLive', 'clockTick', 'clockLow', 'effects', 'motion', 'restyle', 'fitBoard', 'boardSize', 'words', 'inSight', 'hide', 'hidden', 'blockAds', 'customCss'] };
