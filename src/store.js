// Tiny JSON settings store in the user-data folder (no dependencies).
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  theme: 'carbon',
  clock: 'key',
  board: 'graphite',
  pieces: 'neo',
  icons: 'line',
  edits: {}, // changes made to a theme, by its id
  mine: [], // themes of your own
  effects: true, // on any board
  fx: { surface: 1, move: 1, trail: 1, width: 1, stay: 1, burst: 1, check: 1, edge: 1, speed: 1 }, // how strong each is
  fitBoard: true,
  boardSize: 1, // the share of the room it has, set by dragging its corner
  motion: true,
  liveMotion: false, // boards hold still in live games against people
  restyle: true,
  words: true, // the word on Resign, Undo and the like, which chess.com shows as bare icons
  inSight: true, // the buttons beside the board, which chess.com shows only under the pointer
  hide: [], // parts of chess.com's pages you don't want to see, by id (parts.js)
  hidden: [], // and the ones you pointed at: { css, name }
  username: '',
  minimizeToTray: true,
  notifications: true,
  flashOnTurn: true,
  blockAds: true,
  checkUpdates: true,
  startPage: 'https://www.chess.com/play',
  zoom: 1,
  customCss: '',
  bounds: null,
  maximized: false,
};

const file = path.join(app.getPath('userData'), 'settings.json');
let data = { ...DEFAULTS };
try { data = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* first run */ }

if (data.restyle === false && !fs.readFileSync(file, 'utf8').includes('"words"')) data.words = false; // it was part of the restyle before

let timer = null;
function flush() {
  clearTimeout(timer);
  timer = null;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
}

module.exports = {
  get: (key) => data[key],
  all: () => ({ ...data }),
  set(partial) {
    for (const [k, v] of Object.entries(partial)) if (k in DEFAULTS) data[k] = v;
    clearTimeout(timer);
    timer = setTimeout(flush, 300);
  },
  flush,
};
