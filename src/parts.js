// The parts of chess.com's pages you can show or hide, and what you pointed at and hid yourself.
// Hiding is only CSS: the part stays in the page, so chess.com and Rook's own checks work as before.
const menu = (pin) => `#sidebar-main-menu [data-pin="${pin}"]`;
const inPanel = (glyph) => `.board-layout-sidebar :is(button, a):has([data-glyph="${glyph}"])`;

const GROUPS = [
  { name: 'Menu', parts: [
    { id: 'logo', name: 'Logo', css: '#sidebar-main-menu > a.sidebar-link' },
    { id: 'play', name: 'Play', css: menu('play') },
    { id: 'puzzles', name: 'Puzzles', css: menu('puzzles') },
    { id: 'learn', name: 'Learn', css: menu('learn') },
    { id: 'train', name: 'Train', css: menu('train') },
    { id: 'watch', name: 'Watch', css: menu('watch') },
    { id: 'community', name: 'Community', css: menu('community') },
    { id: 'other', name: 'Other', css: menu('other') },
    { id: 'search', name: 'Search', css: '#sidebar-main-menu [class*="search"]' },
    { id: 'counters', name: 'Counters', css: '#sidebar-main-menu [data-nav-badge]' },
    { id: 'signup', name: 'Sign up, log in', css: '#sidebar-main-menu .sidebar-auth' },
    { id: 'help', name: 'Help', css: '#sidebar-main-menu .help-support-link' },
    { id: 'language', name: 'Language', css: '#sidebar-main-menu .language-select' },
  ] },
  { name: 'Beside the board', parts: [
    { id: 'gear', name: 'Settings', css: '#board-controls-settings' },
    { id: 'flip', name: 'Flip board', css: '#board-controls-flip' },
    { id: 'focus', name: 'Focus mode', css: '#board-controls-focus' },
    { id: 'theatre', name: 'Theatre mode', css: '#board-controls-theatre' },
    { id: 'voice', name: 'Voice moves', css: '#board-controls-voice-move' },
    { id: 'emoji', name: 'Emoji', css: ':is(#board-controls-emoji-palette, #board-controls-images-palette)' },
    { id: 'resize', name: 'Resize corner', css: '.board-layout-controls :is(.board-layout-icon.resize, .board-layout-main-resize-icon)' },
  ] },
  { name: 'Players', parts: [
    { id: 'avatars', name: 'Pictures', css: ':is(#board-layout-player-top, #board-layout-player-bottom) :is(.player-avatar, .player-row-avatar)' },
    { id: 'ratings', name: 'Ratings', css: '[data-user-block-part="rating"]' },
    { id: 'flags', name: 'Flags', css: '[data-user-block-part="flag"]' },
    { id: 'badges', name: 'Badges', css: '.cc-user-badge-component' },
    { id: 'captured', name: 'Captured pieces', css: '.captured-pieces' },
  ] },
  { name: 'Panel beside the board', parts: [
    { id: 'resign', name: 'Resign', css: inPanel('game-flag-straight') },
    { id: 'undo', name: 'Undo', css: inPanel('arrow-triangle-swoosh-left') },
    { id: 'hint', name: 'Hint', css: inPanel('device-bulb-glow') },
    { id: 'review', name: 'Game Review', css: inPanel('move-circle-best') },
    { id: 'analysis', name: 'Self analysis', css: inPanel('tool-magnifier-checker-1') },
    { id: 'share', name: 'Share', css: inPanel('graph-nodes-share') },
    { id: 'download', name: 'Download', css: inPanel('arrow-triangle-tray-in-bottom') },
    { id: 'collect', name: 'Collections', css: inPanel('board-simple-stack-plus') },
    { id: 'classroom', name: 'Classroom', css: inPanel('board-classroom') },
    { id: 'panelgear', name: 'Settings', css: inPanel('utility-cogwheel') },
    { id: 'opening', name: 'Opening', css: ':is(.eco-opening-component, .eco-opening-name, .eco-opening-links)' },
    { id: 'speech', name: 'Bot’s speech', css: '.bot-speech-multiple-messages-component' },
    { id: 'titleicons', name: 'Title pictures', css: '[class*="cc-sidebar-header-feature-icon"]' },
  ] },
];
const PARTS = GROUPS.flatMap((g) => g.parts);

// chess.com shows most buttons beside the board only while the pointer is over that strip.
const IN_SIGHT = '.board-layout-controls :is(.board-layout-icon, .board-controls-hover, .board-layout-main-resize-icon) { display: flex !important; }\n';

/** What you hid by pointing at it: a selector written by src/site/pick.js, and a name for the list. */
const SAFE = /^[\w\s\-#.:[\]="()>/,|]+$/;
const tidyOwn = (list) => {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((x) => x && typeof x.css === 'string' && x.css.length <= 400 && SAFE.test(x.css) && !seen.has(x.css) && seen.add(x.css))
    .slice(-200).map((x) => ({ css: x.css, name: String(x.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Part of the page' }));
};
const tidyHide = (list) => (Array.isArray(list) ? PARTS.filter((p) => list.includes(p.id)).map((p) => p.id) : []);

const FIRST = ':not(#rk#rk#rk)'; // outweighs every other rule, Rook's own included
const siteCss = (s) => {
  const gone = [...PARTS.filter((p) => s.hide.includes(p.id)), ...s.hidden].map((p) => p.css);
  // A rule each, so one that a page can't read leaves the others alone.
  return (s.inSight ? IN_SIGHT : '') + gone.map((css) => `:is(${css})${FIRST} { display: none !important; }\n`).join('');
};

const summary = () => GROUPS.map((g) => ({ name: g.name, parts: g.parts.map(({ id, name }) => ({ id, name })) }));

module.exports = { siteCss, summary, tidyOwn, tidyHide };
