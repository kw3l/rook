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
  fx: { move: 1, trail: 1, burst: 1, check: 1, edge: 1, speed: 1 }, // living boards
  fitBoard: true,
  boardSize: 1, // the share of the room it has, set by dragging its corner
  motion: true,
  liveMotion: false, // boards hold still in live games against people
  restyle: true,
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
