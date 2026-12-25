// Icon sets for chess.com and Rook's own bar, from Phosphor (MIT, assets/icons/LICENSE). One family in
// four weights, so every icon on screen matches whichever set is chosen.
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', 'assets', 'icons');

const SETS = [
  { id: 'line', name: 'Line', weight: 'regular' },
  { id: 'fine', name: 'Fine', weight: 'light' },
  { id: 'duo', name: 'Two-tone', weight: 'duotone' },
  { id: 'solid', name: 'Solid', weight: 'fill' },
  { id: 'site', name: 'Chess.com' },
];

// chess.com's colour pictures (img[src*="color-icons/<key>.svg"]) -> Phosphor
const PICTURES = {
  'play-white': 'horse', 'puzzle-piece': 'puzzle-piece', lessons: 'graduation-cap', training: 'barbell', binoculars: 'binoculars',
  friends: 'users-three', ellipsis: 'dots-three', 'board-archive': 'archive', 'board-settings': 'sliders-horizontal',
  'device-bot': 'robot', 'hand-shake': 'handshake', 'tournament-gold': 'trophy', 'time-blitz': 'lightning', variants: 'shuffle',
  leaderboard: 'ranking', 'magnifier-analysis': 'magnifying-glass', explorer: 'compass', clubs: 'shield-checkered',
  coaches: 'chalkboard-teacher', 'communication-bubbles': 'chats', globe: 'globe-hemisphere-west', masters: 'crown',
  'page-article': 'article', 'page-blog': 'pencil-simple-line', 'page-news': 'newspaper', 'rating-rankings': 'medal', today: 'calendar-dots',
  'board-find': 'binoculars', 'board-pen': 'pencil-ruler', 'board-reading': 'book-open', 'board-stack-green': 'stack',
  'tactics-basic': 'target', 'rating-trend': 'chart-line-up',
};

// chess.com's one-colour glyphs (svg[data-glyph="<key>"]) -> Phosphor; a leading * matches part of the name.
const GLYPHS = {
  'utility-cogwheel': 'gear-six', 'tool-magnifier-blank': 'magnifying-glass', 'tool-magnifier-checker-1': 'magnifying-glass', 'layout-text-languages': 'translate',
  'square-fill-question': 'question', 'game-flag-straight': 'flag', 'arrow-triangle-swoosh-left': 'arrow-u-up-left', 'device-bulb-glow': 'lightbulb',
  'arrow-triangle-tray-in-bottom': 'download-simple', 'document-book-pawn': 'book-open', 'local-explorer': 'compass', users: 'users',
  'square-fill-plus': 'plus-square', board: 'checkerboard', 'graph-nodes-share': 'share-network', 'arrow-spin-redo': 'arrow-clockwise',
  'arrow-triangle-flip-vertical': 'arrows-down-up', 'board-classroom': 'chalkboard-teacher', 'board-simple-stack-plus': 'stack-plus', 'game-time-rapid': 'timer', 'game-time-blitz': 'lightning',
  'game-time-daily': 'sun', 'game-type-puzzle': 'puzzle-piece', 'mark-cross': 'x', 'mark-plus': 'plus', 'media-audio-speaker-noise': 'speaker-high',
  'layout-list-bullet': 'list-bullets', 'graph-bars-check': 'chart-bar', 'game-lesson': 'graduation-cap', 'media-control-play': 'play',
  'arrow-chevron-bottom': 'caret-down', 'arrow-chevron-top': 'caret-up', 'arrow-chevron-left': 'caret-left', 'arrow-chevron-right': 'caret-right',
  'arrow-chevron-start': 'caret-line-left', 'arrow-chevron-end': 'caret-line-right',
  '*envelope': 'envelope-simple', '*bell': 'bell', '*friends': 'user-plus', '*trash': 'trash', '*pencil': 'pencil-simple',
};

const SHELL = ['caret-left', 'caret-right', 'arrow-clockwise', 'plus', 'x', 'chart-line-up', 'palette', 'gear-six', 'castle-turret',
  'magnifying-glass', 'copy', 'arrow-square-out', 'arrows-out', 'skip-back', 'skip-forward', 'arrows-down-up'];
const NAMES = [...new Set([...Object.values(PICTURES), ...Object.values(GLYPHS), ...SHELL])];

// Bare strokes have nothing to fill, so they stay strokes in every set.
const STROKES = /^(caret-|dots-|arrow-|arrows-|x$|plus$|magnifying-glass|download-simple|list-|shuffle|skip-)/;

const cache = new Map();
function svg(name, set) {
  const weight = set !== 'light' && STROKES.test(name) ? 'regular' : set;
  const file = `${name}${weight === 'regular' ? '' : `-${weight}`}.svg`;
  if (!cache.has(file)) cache.set(file, fs.readFileSync(path.join(DIR, weight, file), 'utf8').trim());
  return cache.get(file);
}
const weightOf = (id) => SETS.find((s) => s.id === id)?.weight;
const uri = (name, weight, colour = '#000') => `url("data:image/svg+xml,${encodeURIComponent(svg(name, weight).replaceAll('currentColor', colour))}")`;

/** CSS that swaps chess.com's icons for a set. */
function siteCss(id, ink = '#d9d7d0') {
  const w = weightOf(id);
  if (!w) return '';
  const pictures = Object.entries(PICTURES).map(([k, n]) => `img[src*="color-icons/${k}.svg"] { content: ${uri(n, w, ink)}; }`);
  const glyphs = Object.entries(GLYPHS).map(([k, n]) => {
    const sel = `svg[data-glyph${k[0] === '*' ? `*="${k.slice(1)}"` : `="${k}"`}]`;
    return `${sel} { background: currentColor !important; -webkit-mask: ${uri(n, w)} center / contain no-repeat; } ${sel} > * { display: none !important; }`;
  });
  return `${pictures.join('\n')}
img[src*="/coachdavid-icon"] { content: ${uri('chalkboard-teacher', w, ink)}; }
/* the big list on the Play page has room for air around each icon */
img[class*="cc-feature-button"][src*="color-icons/"], img[class*="cc-feature-button"][src*="/coachdavid-icon"] { padding: 7px; box-sizing: border-box; border-radius: 0 !important; }
${glyphs.join('\n')}\n`;
}

/** Icons for Rook's own window: { name: svg }. The original chess.com set has no counterparts, so it gets Line. */
const forShell = (id) => Object.fromEntries(SHELL.map((n) => [n, svg(n, weightOf(id) ?? 'regular')]));

const summary = () => SETS.map((s) => ({ id: s.id, name: s.name, samples: s.weight ? ['horse', 'puzzle-piece', 'trophy'].map((n) => svg(n, s.weight)) : null }));

module.exports = { siteCss, forShell, summary, NAMES, SETS };
