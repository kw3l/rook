// Rook as it is in this folder, next to the installed one: with settings and a sign-in of its own, so nothing you try
// here can break your everyday Rook. The first time it takes over your settings and reviews.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

process.env.ROOK_PROFILE ||= 'try';
const from = path.join(app.getPath('appData'), 'Rook'), to = path.join(app.getPath('appData'), `Rook-${process.env.ROOK_PROFILE}`);
if (!fs.existsSync(path.join(to, 'settings.json'))) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of ['settings.json', 'reviews', 'history', 'stats-cache.json']) if (fs.existsSync(path.join(from, name))) fs.cpSync(path.join(from, name), path.join(to, name), { recursive: true });
}
require('../src/main.js');
