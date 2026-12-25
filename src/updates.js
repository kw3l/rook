// Tells you when a newer Rook is out, and installs it when you say so. Releases come from GitHub; the download is
// checked against the release's own SHA-512 before it runs. Nothing is downloaded or restarted unasked, and never
// during a live game.
const { app, net } = require('electron');
const current = require('../package.json').version;

const REPO = 'kw3l/rook';
const FIRST = 12e3; // after launch, once the first page has had its turn
const EVERY = 6 * 3600e3;
const RETRY = 10 * 60e3; // when a check was missed: offline, or a game was on

const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
};

/** phase: idle | checking | current | available | downloading | ready. `busy()` is true during a live game. */
function createUpdates({ onChange, busy, enabled, openRelease }) {
  let state = { phase: 'idle', current, next: null, percent: 0, error: null };
  const set = (partial) => { state = { ...state, ...partial }; onChange(state); };

  let lib = null;
  let cancel = null;
  let checkedAt = 0;
  /** Only an installed Rook can replace itself; one run from its source is only told. */
  function updater() {
    if (lib) return lib.autoUpdater;
    lib = require('electron-updater');
    const u = lib.autoUpdater;
    u.logger = null;
    u.autoDownload = false;
    u.autoInstallOnAppQuit = false; // quitting may be Windows shutting down, which would cut the install short
    u.requestHeaders = { 'x-user-staging-id': '0' }; // the library sends a random id for each PC; Rook doesn't
    u.on('download-progress', (p) => { const percent = Math.floor(p.percent); if (state.phase === 'downloading' && percent !== state.percent) set({ percent }); });
    u.on('error', () => {}); // each call below reports its own
    return u;
  }

  async function latest() {
    if (app.isPackaged) return (await updater().checkForUpdates())?.updateInfo.version;
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return (await res.json()).tag_name.replace(/^v/, '');
  }

  /** `asked`: you pressed the button, so a failure is worth telling. */
  async function check(asked = false) {
    if (['checking', 'downloading', 'ready'].includes(state.phase)) return;
    const before = state.phase;
    set({ phase: 'checking', error: null });
    try {
      const next = await latest();
      checkedAt = Date.now();
      set(next && newer(next, current) ? { phase: 'available', next } : { phase: 'current', next: null });
    } catch {
      set({ phase: before, error: asked ? 'Couldn’t reach GitHub. Check your connection and try again.' : null });
    }
  }

  async function download() {
    const u = updater();
    const token = cancel = new lib.CancellationToken();
    set({ phase: 'downloading', percent: 0, error: null });
    try {
      await u.downloadUpdate(token);
      set({ phase: 'ready' });
    } catch {
      set({ phase: 'available', error: token.cancelled ? null : 'The download failed. Try again.' });
    } finally { cancel = null; }
  }

  return {
    get: () => state,
    check,
    /** The button: download, then on the next press restart into the new version. */
    go() {
      if (busy()) return;
      if (state.phase === 'available') { if (app.isPackaged) download(); else openRelease(state.next); }
      else if (state.phase === 'ready') updater().quitAndInstall(false, true);
    },
    /** A live game has started: leave the connection to it. */
    pause: () => cancel?.cancel(),
    start() {
      const quietly = () => { if (enabled() && !busy() && Date.now() - checkedAt >= EVERY) check(); };
      setTimeout(quietly, FIRST);
      setInterval(quietly, RETRY);
    },
  };
}

module.exports = { createUpdates, newer, REPO };
