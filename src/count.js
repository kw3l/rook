// Counts how many people use Rook, without knowing who. On a day you use it, Rook fetches one tiny file from its own
// GitHub page that has the day as its name, and once a month one named after the month. GitHub counts how often each
// file was fetched, and that number is all there is: no ID, no name, nothing about your games or your PC.
// The files are made and the numbers are read by scripts/users.js. Off in Settings, App.
const { net } = require('electron');

const PLACE = 'https://github.com/kw3l/rook/releases/download/counter/';
const FIRST = 30e3; // after launch, when everything else has had its turn
const EVERY = 30 * 60e3; // Rook may stay open past midnight

/** The names of the day and the month, by the clock on the wall. */
const names = (now = new Date()) => {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  return [day, day.slice(0, 7)];
};

/** `inUse()`: Rook is on the screen, not just waiting in the tray. `last` and `save` keep what was counted already. */
function createCount({ enabled, inUse, last, save, get = (url) => net.fetch(url, { credentials: 'omit', cache: 'no-store' }) }) {
  let running = false;
  async function count(now) {
    if (running || !enabled() || !inUse()) return;
    running = true;
    try {
      for (const name of names(now)) {
        if (last().includes(name)) continue;
        const res = await get(`${PLACE}${name}.txt`);
        await res.arrayBuffer();
        if (res.ok || res.status === 404) save([...last().filter((n) => names(now).includes(n)), name]); // 404: nobody made a file for this day, so don't keep asking
      }
    } catch { /* offline: the next round tries again */ } finally { running = false; }
  }
  return { count, start() { setTimeout(count, FIRST); setInterval(count, EVERY); } };
}

module.exports = { createCount, names };
