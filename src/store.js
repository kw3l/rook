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
  fx: null, // and the ones used on every theme, when you want that (effects.js); a theme's own changes are in `edits`
  fxShared: false,
  lit: false, // saved effects have been given the lamp (looks.js)
  themed: false, // and every theme shows its own again
  fxLive: true, // also in live games against people
  film: 'board', // a review's film, on your own flat board (reel.js). 'rooms' is the 3D one of 0.9 (stage.js), no longer offered
  fitBoard: true,
  boardSize: 1, // the share of the room it has, set by dragging its corner
  motion: true,
  clockTick: 'roll', // how a clock's numbers change: roll, fade or still
  clockLow: true, // clocks turn red when time is short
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
  count: true, // one anonymous tick a day, so its maker sees how many people use Rook (count.js)
  counted: [], // the days and months this copy was counted already
  discord: false, // what you're doing, on your Discord profile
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
