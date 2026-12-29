const {
  app, BrowserWindow, View, WebContentsView, ipcMain, Tray, Menu, nativeImage,
  shell, session, Notification, clipboard, dialog, screen,
} = require('electron');
const path = require('node:path');
const os = require('node:os');

// Optional separate profile (settings + cookies), e.g. ROOK_PROFILE=test.
if (process.env.ROOK_PROFILE) app.setPath('userData', path.join(app.getPath('appData'), `Rook-${process.env.ROOK_PROFILE}`));

const store = require('./store');
const themes = require('./themes');
const looks = require('./looks');
const parts = require('./parts');
const icons = require('./icons');
const { createReviews } = require('./review');
const { dailyGames } = require('./daily');
const { AD_PATTERNS } = require('./blocklist');
const { createStats } = require('./stats');
const { createUpdates, REPO } = require('./updates');
const { createCount } = require('./count');
const { createDiscord, available: discordReady } = require('./discord');
const browserLogin = require('./browser-login');
const firefoxLogin = require('./firefox-login');

const SITE = 'https://www.chess.com';
// A header with your games, then chess.com as a module with the side panel as a second module beside it.
const TITLEBAR = 36;
const GUTTER = 6;
const PANEL = 348;
const RADIUS = 6;
const DESKTOP = 980; // chess.com turns into its phone layout below this many pixels
const COLUMN = 334; // a little under what its side column takes beside the board
const MAX_VIEWS = 5; // pages kept alive at once (least recently used are dropped)
const START_POSITION = 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR';

const NAV = [
  { id: 'play', label: 'Play', url: `${SITE}/play` },
  { id: 'puzzles', label: 'Puzzles', url: `${SITE}/puzzles` },
  { id: 'learn', label: 'Learn', url: `${SITE}/lessons` },
  { id: 'analysis', label: 'Analysis', url: `${SITE}/analysis` },
  { id: 'watch', label: 'Watch', url: `${SITE}/watch` },
  { id: 'social', label: 'Friends', url: `${SITE}/friends` },
];

// Third-party sign-in providers chess.com uses; allowed to load in-app.
const AUTH_HOSTS = ['accounts.google.com', 'appleid.apple.com', 'facebook.com', 'www.facebook.com', 'm.facebook.com'];

const hostOf = (u) => { try { return new URL(u).hostname; } catch { return ''; } };
const pathOf = (u) => { try { return new URL(u).pathname; } catch { return ''; } };
const isChess = (u) => { const h = hostOf(u); return h === 'chess.com' || h.endsWith('.chess.com'); };
const isAuth = (u) => AUTH_HOSTS.includes(hostOf(u));
const isAllowed = (u) => isChess(u) || isAuth(u);
const isGame = (u) => isChess(u) && /^\/([a-z]{2}\/)?(game\/|daily\/|play\/online|live)/.test(pathOf(u));

/** Hand a link to the default browser. Web links only: never any other kind of address a page comes up with. */
const openOutside = (u) => { if (/^https?:\/\//i.test(u)) shell.openExternal(u); };

let win = null;
let frame = null; // holds chess.com's pages and cuts off what the side panel covers
let tray = null;
let panelOpen = false;
let picking = false; // you're pointing at parts of the page to hide them
let page = false; // one of Rook's own pages (stats, a review) is up instead of chess.com
let quitting = false;

/** id -> { id, view, game, missing, lastUsed }; `game` is set while the view is a game's tab. */
const views = new Map();
let seq = 0;
let active = null;
let browseId = null;
let daily = []; // your daily games, from the public API
let gameTabs = []; // what the top bar shows
let siteLook = null; // what chess.com pages get, from looks.js
const cur = () => views.get(active)?.view.webContents;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', showWindow);
app.setAppUserModelId(app.isPackaged ? 'com.rook.desktop' : process.execPath);

// Smoother board animation and scrolling.
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');

const ICON = path.join(__dirname, '..', 'assets', 'icon.ico');
const TOAST_ICON = path.join(__dirname, '..', 'assets', 'icon.png');

// ---------------------------------------------------------------- window

/** Saved bounds, unless the display they were on is gone. */
function onScreen(b) {
  if (!b) return null;
  const a = screen.getDisplayMatching(b).workArea;
  const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x), h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
  return w > 120 && h > 80 ? b : { width: b.width, height: b.height };
}

function createWindow() {
  const bounds = onScreen(store.get('bounds')) ?? { width: 1400, height: 900 };
  const theme = themes.chrome(themes.current(store.all()));

  win = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'Rook',
    icon: ICON,
    backgroundColor: theme.overlay,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: theme.overlay, symbolColor: theme.symbol, height: TITLEBAR },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  if (store.get('maximized')) win.maximize();
  frame = new View();
  win.contentView.addChildView(frame);

  win.webContents.on('dom-ready', () => win.webContents.setZoomFactor(scale));
  win.loadFile(path.join(__dirname, 'shell', 'index.html'));
  win.once('ready-to-show', () => win.show());
  // `--panel=stats|themes|settings` opens a side panel on launch.
  const panelArg = process.argv.find((a) => a.startsWith('--panel='))?.split('=')[1];
  if (panelArg) win.webContents.once('did-finish-load', () => send('shortcut', panelArg));

  // Start chess.com loading straight away, in parallel with the shell, at the right size.
  layout();
  browse(store.get('startPage') || NAV[0].url);

  win.on('show', syncViews);
  for (const ev of ['restore', 'minimize', 'hide']) win.on(ev, syncViews);
  win.on('resize', () => { layout(); saveBounds(); });
  win.on('app-command', (_e, cmd) => { if (cmd === 'browser-backward') leave(-1); else if (cmd === 'browser-forward') leave(1); }); // a mouse's side buttons
  win.on('move', saveBounds);
  win.on('focus', () => { win.flashFrame(false); if (page) win.webContents.focus(); else cur()?.focus(); });
  win.on('close', (e) => {
    store.set({ maximized: win.isMaximized() });
    if (!quitting && store.get('minimizeToTray')) {
      e.preventDefault();
      win.hide();
    }
  });

  win.webContents.on('before-input-event', onKey);
}

// ---- one size for everything
// chess.com lets only the board grow with the window; its text, clocks and menus stay as they are in a small one.
// So on a big window Rook enlarges the whole page and its own interface together, by the same amount.

const STEP = 8; // sizes go by eighths, so 8px-based layouts stay on whole pixels
/** 1 at 1400x900 and below; grows slower than the window, so there is also more to see. */
function windowScale(width, height) {
  const room = Math.min(width / 1400, height / 900);
  return Math.max(1, Math.min(2, Math.round(room ** 0.6 * STEP) / STEP));
}
let scale = 1; // Rook's own interface
let zoomNow = 0; // chess.com's pages
const barHeight = () => Math.round(TITLEBAR * scale);

/** Where chess.com goes. The side panel sits beside the page; where that would leave too little for chess.com's
    desktop layout, the page keeps its size and the panel covers its right side (chess.com's own side column). */
function stage() {
  const { width, height } = win.getContentBounds();
  const [gutter, bar, panel] = [GUTTER, TITLEBAR, panelOpen ? PANEL + GUTTER : 0].map((n) => Math.round(n * scale));
  // 1px inside the stage module, so its ring stays visible around chess.com.
  const whole = Math.max(0, width - gutter * 2 - 2);
  const beside = Math.max(0, whole - panel);
  const want = wantedScale();
  const covered = Math.min(whole, beside + COLUMN * want, beside / (1 - COLUMN / DESKTOP)); // the board ends where the panel starts
  return {
    frame: { x: gutter + 1, y: bar + 1, width: beside, height: Math.max(0, height - bar - gutter - 2) },
    page: Math.floor(beside >= DESKTOP * Math.min(want, whole / DESKTOP) ? beside : covered),
  };
}
const viewBounds = () => { const { frame: f, page: w } = stage(); return { x: 0, y: 0, width: w, height: f.height }; };
/** The window's own scale times your zoom. */
const wantedScale = () => { const { width, height } = win.getContentBounds(); return windowScale(width, height) * store.get('zoom'); };

function layout() {
  if (!win) return;
  applyScale();
  frame.setBounds(stage().frame);
  const b = viewBounds();
  for (const { view } of views.values()) view.setBounds(b);
}

/** Set both sizes, brought down where the window is too narrow for them. */
function applyScale() {
  const want = wantedScale();
  const own = Math.round(Math.max(0.75, Math.min(want, Math.max(1, win.getContentBounds().width / 1100))) * 1000) / 1000;
  if (own !== scale) {
    scale = own;
    win.webContents.setZoomFactor(scale);
    win.setTitleBarOverlay({ height: barHeight() });
  }
  const z = Math.round(Math.max(0.5, Math.min(want, viewBounds().width / DESKTOP)) * 1000) / 1000;
  if (z === zoomNow) return;
  zoomNow = z;
  for (const { view } of views.values()) view.webContents.setZoomFactor(z);
}

let boundsTimer;
function saveBounds() {
  clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    if (win && !win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) store.set({ bounds: win.getBounds() });
  }, 400);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

// ---------------------------------------------------------------- views
// One view for browsing, plus one for each game being played. When a game starts in the browsing view,
// that view becomes the game's tab; clicking away to another page opens a fresh browsing view, so the
// game keeps running and is one click away in the top bar.

/** "l123" / "d123" for a live or daily game's URL, else null. */
function gameId(url) {
  if (!isChess(url)) return null;
  const m = pathOf(url).match(/^\/(?:[a-z]{2}\/)?(?:game|live|daily)\/(?:(live|daily|game)\/)?(\d+)/);
  return m && `${m[1] === 'daily' || /\/daily\//.test(m[0]) ? 'd' : 'l'}${m[2]}`;
}
const urlOf = (entry) => entry.view.webContents.getURL();
const isPlaying = (entry) => Boolean(entry.game && !entry.game.over);
const isDaily = (entry) => gameId(urlOf(entry))?.[0] === 'd';

function createEntry(url, game = null, extra = {}) {
  const view = new WebContentsView({
    webPreferences: { preload: path.join(__dirname, 'site', 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  view.setBackgroundColor(themes.tokens(themes.current(store.all())).page);
  view.setBounds(viewBounds());
  view.setBorderRadius(RADIUS - 1);
  view.setVisible(false);
  frame.addChildView(view);
  const entry = { id: `v${++seq}`, view, game, missing: 0, lastUsed: Date.now(), ...extra };
  views.set(entry.id, entry);
  wireView(entry);
  view.webContents.loadURL(url);
  return entry;
}

function destroyEntry(entry) {
  if (!views.delete(entry.id)) return;
  if (browseId === entry.id) browseId = null;
  frame.removeChildView(entry.view);
  entry.view.webContents.close();
}

function show(entry) {
  entry.lastUsed = Date.now();
  active = entry.id;
  if (page) { page = false; send('page:close'); }
  syncViews();
  entry.view.webContents.focus();
  evict();
  sendNav(entry);
  pushGames();
  checkAccount(entry.view.webContents);
}

/** Drop the least recently used views beyond MAX_VIEWS; never the one on screen, the browsing one, or a live game. */
function evict() {
  const spare = [...views.values()]
    .filter((e) => e.id !== active && e.id !== browseId && (!isPlaying(e) || isDaily(e)))
    .sort((a, b) => a.lastUsed - b.lastUsed);
  while (views.size > MAX_VIEWS && spare.length) destroyEntry(spare.shift());
}

// ---------------------------------------------------------------- pages kept ready
// A page takes over a second to open, so the next one is opened before you ask: the new-game page, and the
// sidebar page under your pointer. Pages you just left stay open too, which makes going back immediate.
// None of this happens while you're playing someone.

const NEW_GAME = `${SITE}/play/online`;
const FRESH = 10 * 60e3;
const ready = { play: null, link: null }; // entries loading or loaded out of sight
const sameUrl = (a, b) => { const n = (u) => u.replace(/[?#].*$/, '').replace(/\/$/, ''); return n(a) === n(b); };
const canPrepare = () => !inGame() && os.freemem() > 2.5e9;

const UNSAVED = /^\/(analysis|puzzles\/(rush|battle))\b/; // what you did there is only on the page, and Back has to find it
/** A view you left earlier in which this page has been open before: its process still has the page's scripts, and opens it a third of a second sooner than a new one. */
function reuse(url, about) {
  const at = pathOf(url).replace(/\/$/, ''), entry = [...views.values()].find((e) => !e.game && !e.waiting && e.id !== active && e.id !== browseId && e.been?.has(at) && !UNSAVED.test(pathOf(urlOf(e)).replace(/^\/[a-z]{2}(?=\/)/, '')));
  if (!entry) return null;
  views.delete(entry.id); // under a new name, so that Back doesn't take it for the page it was
  Object.assign(entry, about, { id: `v${++seq}`, lastUsed: Date.now(), back: null, next: null });
  views.set(entry.id, entry);
  entry.view.webContents.once('did-navigate', () => entry.view.webContents.navigationHistory.clear());
  entry.view.webContents.loadURL(url).catch(() => {});
  return entry;
}

function prepare(slot, url) {
  if (!isChess(url) || isGame(url) !== (slot === 'play') || !canPrepare()) return;
  // A page you left earlier is for going back to; a link opens it anew, as it does in a browser.
  if ([...views.values()].some((e) => !e.game && (slot === 'play' || e.waiting) && sameUrl(e.wants ?? urlOf(e), url) && Date.now() - e.since < (slot === 'play' ? FRESH : 30e3))) return;
  if (ready[slot]) { const old = ready[slot]; ready[slot] = null; destroyEntry(old); }
  const about = { waiting: slot, wants: url, shown: false, since: Date.now() };
  const entry = (slot === 'link' && reuse(url, about)) || createEntry(url, null, about);
  entry.view.webContents.setAudioMuted(true);
  entry.view.webContents.once('did-fail-load', (_e, code, _d, _u, main) => { if (main && code !== -3 && entry.waiting) { ready[slot] = null; destroyEntry(entry); } });
  ready[slot] = entry;
  evict();
}

/** An open view that already shows `url`: one kept ready, or one you left a moment ago. */
function readyFor(url) {
  const fits = [...views.values()].filter((e) => !e.game && e.id !== browseId && e.since && sameUrl(e.wants ?? urlOf(e), url) && Date.now() - e.since < FRESH), entry = fits.find((e) => e.waiting) ?? fits[0];
  if (!entry) return null;
  if (entry.waiting) { ready[entry.waiting] = null; entry.waiting = null; entry.wants = null; entry.view.webContents.setAudioMuted(false); }
  return entry;
}

let soonTimer = null;
function prepareSoon(ms = 2500) {
  clearTimeout(soonTimer);
  soonTimer = setTimeout(() => prepare('play', NEW_GAME), ms);
}

/** Back and forward: within the page's own history first, then to the page you came from. */
const step = (dir) => {
  const e = views.get(active);
  if (!e) return;
  const h = e.view.webContents.navigationHistory;
  if (dir < 0 ? h.canGoBack() : h.canGoForward()) return dir < 0 ? h.goBack() : h.goForward();
  const to = dir < 0 ? e.back : e.next;
  if (!to || e.id !== browseId) return;
  const there = views.get(to.id);
  if (there && !there.game) { browseId = there.id; show(there); } else browse(to.url);
};

/** Back or forward, unless that would take you out of a live game. */
const leave = (dir) => { const e = views.get(active); if (page || !e || !isLive(e)) step(dir); };

/** Reload. In a live game it takes two presses, in case the first was a slip. */
let askedReload = 0;
function reload() {
  const e = views.get(active);
  if (e && isLive(e) && Date.now() - askedReload > 1500) { askedReload = Date.now(); hint('Press again to reload'); return; }
  askedReload = 0;
  cur()?.reload();
}
/** A word in the top bar, for a moment. */
const hint = (text, ms = 1500) => send('hint', { text, ms });

/** Go to a chess.com page in the browsing view (or just switch to that view). */
function browse(url) {
  const kept = url && readyFor(url);
  if (kept) {
    const old = views.get(browseId);
    if (old && !sameUrl(urlOf(old), url)) { kept.back = { id: old.id, url: urlOf(old) }; old.next = { id: kept.id, url }; kept.next = null; old.since = Date.now(); }
    browseId = kept.id;
    show(kept);
    prepareSoon();
    return;
  }
  let entry = views.get(browseId);
  if (!entry) {
    entry = createEntry(url ?? store.get('startPage'));
    browseId = entry.id;
  } else if (url) entry.view.webContents.loadURL(url);
  show(entry);
}

/** Open a game in its own view, or switch to it if it's already open. */
function openGame(url, game = null, background = false) {
  const id = gameId(url);
  const entry = [...views.values()].find((e) => id && gameId(urlOf(e)) === id) ?? createEntry(url, game);
  if (!background) show(entry);
  return entry;
}

function go(url) {
  if (!isChess(url)) return;
  const id = gameId(url);
  if (id && (daily.some((g) => gameId(g.url) === id) || [...views.values()].some((e) => isPlaying(e) && gameId(urlOf(e)) === id))) openGame(url);
  else browse(url);
}

/** A view whose game is gone goes back to being the browsing view. */
function demote(entry) {
  const game = entry.game;
  // Still on the game's own page: it's slow or not readable, not gone. Never close it; after half a minute let it be closed.
  if (!game.over && gameId(urlOf(entry)) && gameId(game.url ?? '') === gameId(urlOf(entry))) {
    if (entry.missing > 75) { entry.game = { ...game, over: true, myTurn: false, clocked: false, result: 'Ended' }; pushGames(); }
    return;
  }
  entry.game = null;
  entry.missing = 0;
  setImmediate(gameMode);
  // Still being played, but the page swapped itself for another: bring the game back beside it.
  if (!game.over && gameId(game.url ?? '') && gameId(game.url) !== gameId(urlOf(entry))) openGame(game.url, { ...game, pending: true }, true);
  if (entry.id !== browseId) {
    const old = views.get(browseId);
    if (old && old.id === active) { destroyEntry(entry); pushGames(); return; }
    browseId = entry.id;
    if (old) destroyEntry(old);
  }
  pushGames();
}

/** Re-assert bounds and visibility. A view toggled while the window is hidden can stay unpainted until the next show. */
function syncViews() {
  const b = viewBounds();
  const up = !page && win.isVisible() && !win.isMinimized();
  for (const e of views.values()) {
    const on = !page && e.id === active;
    e.view.setBounds(b);
    e.view.setVisible(on);
    if (e.shown !== (on && up)) { e.shown = on && up; e.view.webContents.send('site:visible', e.shown); }
  }
}

function sendNav(entry) {
  if (entry.id !== active) return;
  const wc = entry.view.webContents;
  if (wc.isDestroyed()) return;
  win.setTitle(wc.getTitle() ? `${wc.getTitle()} · Rook` : 'Rook');
  send('nav', {
    canBack: wc.navigationHistory.canGoBack() || Boolean(entry.id === browseId && entry.back),
    canForward: wc.navigationHistory.canGoForward() || Boolean(entry.id === browseId && entry.next),
    loading: wc.isLoading(),
  });
  pushGames();
}

const PLACES = { home: 'Home', play: 'Play', puzzles: 'Puzzles', lessons: 'Learn', learn: 'Learn', analysis: 'Analysis', watch: 'Watch', tv: 'Watch', events: 'Events', friends: 'Friends',
  community: 'Community', social: 'Community', member: 'Profile', settings: 'Settings', game: 'Game', games: 'Games', messages: 'Messages', leaderboard: 'Leaderboard', login: 'Log in', register: 'Sign up' };
/** A short name for the page you're browsing, for its tab. */
function placeName() {
  const wc = views.get(browseId)?.view.webContents;
  if (!wc) return 'Browse';
  const at = pathOf(wc.getURL());
  if (/\/play\/computer/.test(at)) return 'Play bots';
  return PLACES[at.replace(/^\/[a-z]{2}(?=\/)/, '').split('/')[1]] ?? (wc.getTitle().split(/ [-|·] /)[0].slice(0, 32) || 'Chess.com');
}

function wireView(entry) {
  const wc = entry.view.webContents;

  // Popups: real popups (OAuth sign-in) open as child windows; new tabs to
  // chess.com open in Rook; anything else goes to the default browser.
  wc.setWindowOpenHandler(({ url, disposition }) => {
    // Google refuses embedded sign-in; do it in a real browser instead.
    if (hostOf(url) === 'accounts.google.com') { offerLogin(); return { action: 'deny' }; }
    if (isAllowed(url) && disposition === 'new-window') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { parent: win, width: 520, height: 700, autoHideMenuBar: true, icon: ICON },
      };
    }
    if (isChess(url)) go(url);
    else openOutside(url);
    return { action: 'deny' };
  });

  const guard = (e, url) => {
    if (e.isMainFrame === false) return; // ads and embeds move around inside their own frames
    if (hostOf(url) === 'accounts.google.com') { e.preventDefault(); offerLogin(); return; }
    if (!isAllowed(url)) { e.preventDefault(); openOutside(url); }
  };
  wc.on('will-navigate', (e, url) => {
    guard(e, url);
    // Leaving a game you're playing opens the page beside it instead. chess.com's own hops between
    // game addresses (waiting room -> game) stay put.
    if (!e.defaultPrevented && isPlaying(entry) && isChess(url) && !isGame(url)) { e.preventDefault(); browse(url); }
    else if (!e.defaultPrevented && entry.id === browseId && !sameUrl(urlOf(entry), url) && [...views.values()].some((o) => o.waiting && sameUrl(o.wants, url))) { e.preventDefault(); browse(url); }
  });
  wc.on('will-redirect', guard);
  // A chess.com popup can redirect to Google too; hand that over and close the popup.
  wc.on('did-create-window', (popup) => {
    const popupGuard = (e, url) => {
      guard(e, url);
      if (e.isMainFrame !== false && hostOf(url) === 'accounts.google.com') setImmediate(() => { if (!popup.isDestroyed()) popup.close(); });
    };
    popup.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
    popup.webContents.on('will-navigate', popupGuard);
    popup.webContents.on('will-redirect', popupGuard);
  });

  wc.on('dom-ready', () => wc.setZoomFactor(zoomNow || 1));
  for (const ev of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading', 'page-title-updated']) wc.on(ev, () => sendNav(entry));
  wc.on('did-navigate', (_e, url) => { (entry.been ??= new Set()).add(pathOf(url).replace(/\/$/, '')); entry.since = Date.now(); if (!entry.waiting) entry.next = null; });
  wc.on('did-stop-loading', () => { if (entry.id === active) { checkAccount(wc); prepareSoon(); } });
  wc.on('before-input-event', onKey);
}

// ---------------------------------------------------------------- games in the top bar

/** A report as it should be, null when the page has no board, or undefined when it makes no sense. */
function cleanReport(r) {
  if (r === null) return null;
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const side = (s) => ({ name: str(s?.name, 60), rating: str(s?.rating, 6), time: str(s?.time, 24), turn: s?.turn === true });
  if (typeof r !== 'object' || !/^[KQRBNPkqrbnp.]{64}$/.test(r.position)) return undefined;
  return { top: side(r.top), bottom: side(r.bottom), white: r.white === true, resign: r.resign === true, over: r.over === true, result: str(r.result, 24), position: r.position };
}

/** A page's report on its board, about twice a second (see site/preload.js). */
function onGameReport(entry, r) {
  if (entry.waiting) return; // a page kept ready isn't open yet
  // A live game's page that Rook can't make sense of counts as a game for the engine, to be safe.
  const url = urlOf(entry);
  entry.unsure = gameId(url)?.[0] === 'l' && !r?.over && !stats.game(url) ? (entry.unsure ?? 0) + 1 : 0;
  if (entry.unsure === UNSURE) gameMode();
  const same = (n) => Boolean(me && n && n.toLowerCase() === me.toLowerCase());
  const mine = Boolean(r) && (r.resign || same(r.bottom.name) || same(r.top.name));
  const started = Boolean(r) && (r.top.turn || r.bottom.turn || (r.resign && r.position !== START_POSITION));

  if (r && !r.over && mine && started) {
    entry.missing = 0;
    const [us, them] = same(r.top.name) ? [r.top, r.bottom] : [r.bottom, r.top];
    const before = entry.game;
    entry.game = {
      name: them.name || 'Opponent', rating: them.rating, time: us.time, theirTime: them.time,
      myTurn: us.turn, clocked: us.turn || them.turn, white: (us === r.bottom) === r.white, bottomWhite: r.white, position: r.position, url: urlOf(entry), over: false, began: (before && !before.over && before.began) || Date.now(),
    };
    if (entry.id === browseId) browseId = null; // it's a game now; the next page gets its own view
    if (inGame()) gameMode();
    entry.view.webContents.setBackgroundThrottling(false); // keep its clock and alerts live in the background
    if (before && !before.over && !before.pending && !before.myTurn && us.turn) alertTurn(entry.game.name, () => show(entry), entry.id === active);
    return pushGames();
  }

  if (!entry.game) return;
  if (r?.over && !entry.game.over) {
    const won = /^1-0/.test(r.result) ? 'white' : /^0-1/.test(r.result) ? 'black' : r.result ? 'draw' : null;
    entry.game = { ...entry.game, over: true, myTurn: false, position: r.position,
      result: !won ? 'Finished' : won === 'draw' ? 'Draw' : (won === 'white') === entry.game.white ? 'Won' : 'Lost' };
    entry.view.webContents.setBackgroundThrottling(true);
    gameMode();
    refreshDaily();
    prepareSoon(300); // the next game, ready when you are
    if (entry.id === active && !isDaily(entry)) hint(isBot(entry) || !(me || store.get('username')) ? 'N  New game' : 'N  New game    R  Review', 8000);
    return pushGames();
  }
  // No game on the page any more (you moved on, or a new page is still loading).
  if (!r?.over && !entry.game.pending && !entry.view.webContents.isLoadingMainFrame() && ++entry.missing > 6) demote(entry);
}

// While you're playing someone: no engine, nothing loading, no analysis open, and no word about other games.
let playing = false;
const held = new Set(); // daily games where it became your move meanwhile
function gameMode() {
  const now = inGame();
  if (now) {
    stopReview();
    updates.pause();
    clearTimeout(soonTimer);
    for (const k of ['play', 'link']) if (ready[k]) { const w = ready[k]; ready[k] = null; destroyEntry(w); }
  }
  if (now === playing) return;
  playing = now;
  send('live', playing);
  if (playing && page) { page = false; send('page:close'); syncViews(); cur()?.focus(); }
  if (!playing && held.size) {
    const waiting = daily.filter((g) => held.has(g.url) && g.myTurn);
    held.clear();
    if (waiting.length) alertTurn(waiting.map((g) => g.name).join(', '), () => openDaily(waiting[0].url), false);
  }
}

function alertTurn(name, open, onScreen) {
  if (win.isFocused() && onScreen) return;
  if (store.get('flashOnTurn') && !win.isFocused()) win.flashFrame(true);
  if (store.get('notifications') && Notification.isSupported()) {
    const n = new Notification({ title: 'Your move', body: `Against ${name}`, icon: TOAST_ICON });
    n.on('click', () => { showWindow(); open(); });
    n.show();
  }
}

async function refreshDaily() {
  if (!me || !signedIn) { daily = []; return pushGames(); }
  const next = await dailyGames(me).catch(() => null);
  if (!next) return;
  const known = new Map(daily.map((g) => [g.url, g]));
  for (const g of next) {
    const open = [...views.values()].some((e) => e.game && !e.game.pending && gameId(urlOf(e)) === gameId(g.url));
    if (!open && known.has(g.url) && !known.get(g.url).myTurn && g.myTurn) { if (inGame()) held.add(g.url); else alertTurn(g.name, () => openDaily(g.url), false); }
  }
  daily = next;
  gameMode();
  pushGames();
}

function openDaily(url) {
  const g = daily.find((d) => d.url === url);
  openGame(url, g && { ...g, daily: true, pending: true, over: false, bottomWhite: g.white });
}

function until(unix) {
  const s = unix - Date.now() / 1000;
  if (!unix) return '';
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
}

let lastGames = '';
function pushGames(force = false) {
  const shown = new Set();
  const tabs = [...views.values()].filter((e) => e.game).map((e) => {
    const id = gameId(urlOf(e));
    if (id) shown.add(id);
    const d = daily.find((g) => id && gameId(g.url) === id);
    const g = e.game;
    return { id: e.id, name: g.name, rating: g.rating, time: d ? until(d.moveBy) : g.time, myTurn: g.myTurn, running: !d && Boolean(g.clocked),
      over: g.over, result: g.result, position: g.position, bottomWhite: g.bottomWhite, active: !page && e.id === active };
  });
  for (const g of [...daily].sort((a, b) => Number(b.myTurn) - Number(a.myTurn) || (a.moveBy ?? 0) - (b.moveBy ?? 0))) {
    if (shown.has(gameId(g.url))) continue;
    tabs.push({ id: g.url, name: g.name, time: until(g.moveBy), myTurn: g.myTurn, position: g.position, bottomWhite: g.white, active: false });
  }
  gameTabs = tabs;
  const payload = { tabs, browsing: !page && active === browseId, place: placeName() };
  const s = JSON.stringify(payload);
  if (!force && s === lastGames) return;
  lastGames = s;
  send('games', payload);
}

function openTab(id) {
  if (id === 'browse') return browse();
  const entry = views.get(id);
  if (entry) show(entry); else if (daily.some((g) => g.url === id)) openDaily(id);
}

function closeTab(id) {
  const entry = views.get(id);
  if (!entry || !entry.game?.over) return;
  const wasActive = entry.id === active;
  destroyEntry(entry);
  gameMode();
  if (wasActive) browse(); else pushGames();
}

function cycleTabs(step) {
  const ids = ['browse', ...gameTabs.map((t) => t.id)];
  const at = Math.max(0, gameTabs.findIndex((t) => t.active) + 1);
  openTab(ids[(at + step + ids.length) % ids.length]);
}

const newGame = () => browse(NEW_GAME);

// ---------------------------------------------------------------- look

function applyLook() {
  const theme = themes.current(store.all());
  const t = themes.chrome(theme);
  win.setBackgroundColor(t.overlay);
  win.setTitleBarOverlay({ color: t.overlay, symbolColor: t.symbol, height: barHeight() });
  send('theme', { ...t, themes: themes.summary(store.all()) });
  send('icons', icons.forShell(store.get('icons')));
  siteLook = looks.forSite(store.all());
  for (const { view } of views.values()) {
    view.setBackgroundColor(themes.tokens(theme).page);
    view.webContents.send('site:look', siteLook);
  }
}

/** Pointing at parts of chess.com's page to hide them (see site/pick.js), until you press Done or Esc. */
function setPicking(next) {
  if (picking === next) return;
  picking = next;
  for (const { view } of views.values()) view.webContents.send('site:pick', picking);
  send('picking', picking);
  if (picking) cur()?.focus();
}

// ---------------------------------------------------------------- shortcuts

function setZoom(z) {
  const zoom = Math.round(Math.min(2, Math.max(0.5, z)) * 10) / 10;
  store.set({ zoom });
  layout();
  send('settings', store.all());
}

function onKey(e, input) {
  if (input.type !== 'keyDown') return;
  if (picking && input.key === 'Escape') { e.preventDefault(); setPicking(false); return; }
  const ctrl = input.control || input.meta;
  const key = input.key.toLowerCase();
  const wc = cur();
  let action = null;

  if (ctrl && !input.shift && key === 'r') action = reload;
  else if (input.alt && key === 'arrowleft') action = () => leave(-1);
  else if (input.alt && key === 'arrowright') action = () => leave(1);
  else if (ctrl && key === 'w') action = () => closeTab(active);
  else if (ctrl && key === '`') action = () => { const t = gameTabs.find((g) => g.myTurn && !g.active); if (t) openTab(t.id); };
  else if (ctrl && key === '1') action = () => browse();
  else if (ctrl && /^[2-9]$/.test(key)) action = () => { const t = gameTabs[Number(key) - 2]; if (t) openTab(t.id); };
  else if (ctrl && key === 'tab') action = () => cycleTabs(input.shift ? -1 : 1);
  else if (ctrl && !input.shift && key === 'n') action = newGame;
  else if (ctrl && input.shift && key === 's') action = () => send('shortcut', 'stats');
  else if (ctrl && input.shift && key === 't') action = () => send('shortcut', 'themes');
  else if (ctrl && input.shift && key === 'a') action = () => send('shortcut', 'insights');
  else if (ctrl && key === ',') action = () => send('shortcut', 'settings');
  else if (ctrl && (key === '=' || key === '+')) action = () => setZoom(store.get('zoom') + 0.1);
  else if (ctrl && key === '-') action = () => setZoom(store.get('zoom') - 0.1);
  else if (ctrl && key === '0') action = () => setZoom(1);
  else if (key === 'f11') action = () => win.setFullScreen(!win.isFullScreen());
  else if (ctrl && input.shift && key === 'i') action = () => wc?.openDevTools({ mode: 'detach' });

  if (action) { e.preventDefault(); action(); }
}

// ---------------------------------------------------------------- tray

function createTray() {
  const img = nativeImage.createFromPath(ICON);
  tray = new Tray(img);
  tray.setToolTip('Rook');
  tray.on('click', showWindow);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Rook', click: showWindow },
    { type: 'separator' },
    ...NAV.slice(0, 3).map((n) => ({ label: n.label, click: () => { showWindow(); browse(n.url); } })),
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]));
}

// ---------------------------------------------------------------- stats

const stats = createStats(path.join(app.getPath('userData'), 'stats-cache.json'), path.join(app.getPath('userData'), 'history'));

const reviews = createReviews(path.join(app.getPath('userData'), 'reviews'));
let reviewing = null; // the running review's AbortController

const isBot = (entry) => /\/play\/computer/.test(pathOf(urlOf(entry)));
/** A game against a person is on, so the engine stays off. */
const UNSURE = 6; // reports, a little over two seconds
const isLive = (e) => (isPlaying(e) && !isBot(e) && !isDaily(e)) || e.unsure >= UNSURE;
const inGame = () => [...views.values()].some(isLive);
/** What Discord may show: the kind of thing you're doing, not who against, and nothing while Rook sits in the tray. */
const ACTIVITIES = [[/^\/(puzzles|puzzle)\b/, 'solving puzzles'], [/^\/analysis\b/, 'analysing a game'], [/^\/(lessons|learn|courses|openings|practice|endgames|vision|drills)\b/, 'learning'], [/^\/(tv|events|watch|streamers|videos)\b/, 'watching games']];
const discord = createDiscord({
  enabled: () => Boolean(store.get('discord')),
  doing() {
    const all = [...views.values()], shown = views.get(active), on = (e) => isPlaying(e) && !e.game.pending && !isDaily(e);
    const e = shown && on(shown) ? shown : all.find(on);
    if (e) return { what: `${isBot(e) ? 'playing the computer' : 'playing a live game'} as ${e.game.white ? 'White' : 'Black'}`, since: e.game.began };
    if (!win?.isVisible()) return null;
    if (page) return { what: 'looking back at games' };
    const path = shown ? pathOf(urlOf(shown)).replace(/^\/[a-z]{2}(?=\/)/, '') : '';
    return { what: shown && isPlaying(shown) ? 'playing a daily game' : ACTIVITIES.find(([re]) => re.test(path))?.[1] ?? 'between games' };
  },
});
/** Reviews, evaluations and your opening results stay shut while a live game is on. */
const noHelp = () => { if (inGame()) throw new Error('Stats and reviews are closed while a live game is on.'); };
const stopReview = () => reviewing?.abort();

async function startReview(urls) {
  if (inGame()) throw new Error('Reviews are off while a live game is open. Finish it first.');
  if (reviewing) throw new Error('A review is already running.');
  const games = urls.map((u) => stats.game(u)).filter(Boolean);
  if (!games.length) throw new Error('That game isn’t in your history.');
  reviewing = new AbortController();
  let sent = 0;
  try {
    await reviews.run(games, {
      signal: reviewing.signal,
      onProgress: (p) => { if (p.done < 1 && Date.now() - sent < 60) return; sent = Date.now(); send('review:progress', p); },
    });
  } catch (err) {
    if (reviewing.signal.aborted) return { stopped: true, playing: inGame() };
    throw err;
  } finally { reviewing = null; }
  return { stopped: false };
}

// ---------------------------------------------------------------- updates

const releasePage = (version) => openOutside(`https://github.com/${REPO}/releases/tag/v${version}`);
const updates = createUpdates({
  onChange: (s) => send('update', s),
  busy: () => inGame(),
  enabled: () => store.get('checkUpdates'),
  openRelease: releasePage,
});

const usage = createCount({
  enabled: () => store.get('count') && app.isPackaged && !process.env.ROOK_PROFILE, // not when it's run from its source or tested
  inUse: () => Boolean(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) && !inGame(),
  last: () => [store.get('counted') ?? []].flat(),
  save: (counted) => store.set({ counted }),
});

// ---------------------------------------------------------------- account (sign in with browser)

let signedIn = null;
let me = ''; // your chess.com name, once a page has told us
let loginAbort = null;

/** chess.com marks the page <html class="user-logged-in"> when you're signed in. */
async function checkAccount(wc) {
  if (!wc || wc.isDestroyed() || hostOf(wc.getURL()) !== 'www.chess.com') return;
  const v = await wc.executeJavaScript(`({
    signedIn: document.documentElement.classList.contains('user-logged-in'),
    real: Boolean(window.context), // not an error page
    name: window.context?.user?.username ?? document.querySelector('nav a[href*="/member/"]')?.href.split('/member/')[1]?.split(/[/?#]/)[0] ?? '',
  })`).catch(() => null);
  if (typeof v?.signedIn !== 'boolean' || (!v.signedIn && !v.real)) return;
  const name = v.signedIn ? v.name || me || store.get('username') : '';
  if (v.signedIn === signedIn && name === me) return;
  signedIn = v.signedIn;
  me = name;
  if (me && !store.get('username')) { store.set({ username: me }); send('settings', store.all()); }
  send('account', { signedIn });
  refreshDaily();
}

/** What Windows opens links with: { name, exe, firefox }. */
async function defaultBrowser() {
  const info = await app.getApplicationInfoForProtocol('https://').catch(() => null);
  const exe = info?.path ?? '';
  if (path.basename(exe).toLowerCase() === 'firefox.exe' && firefoxLogin.findProfile()) return { name: 'Firefox', exe, firefox: true };
  return { name: browserLogin.findBrowser(exe)?.name ?? null, exe, firefox: false };
}

/** Do these cookies sign you in? Asks chess.com from a throwaway in-memory session. */
async function cookiesWork(cookies) {
  const probe = session.fromPartition('login-check');
  await browserLogin.putCookies(probe, cookies);
  try {
    const res = await probe.fetch(`${SITE}/home`);
    if (!res.ok) return null;
    return /<html[^>]*\buser-logged-in\b/.test(await res.text());
  } finally {
    await probe.clearStorageData();
  }
}

/** A page wants Google's sign-in, which only works in a real browser. Reading a sign-in is yours to allow, so ask. */
let offering = false;
async function offerLogin() {
  if (offering || loginAbort) return;
  offering = true;
  try {
    const { name, firefox } = await defaultBrowser();
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: 'Rook', message: `Sign in with ${name ?? 'your browser'}?`,
      detail: firefox ? 'Google doesn’t allow signing in inside apps. Rook can bring over your chess.com sign-in from Firefox instead. It only reads chess.com’s cookies.'
        : 'Google doesn’t allow signing in inside apps. Rook can open a separate browser window for it, then bring the chess.com sign-in over.',
      buttons: ['Sign in', 'Not now'], defaultId: 0, cancelId: 1, noLink: true,
    });
    if (response === 0) startBrowserLogin();
  } finally { offering = false; }
}

async function startBrowserLogin() {
  if (loginAbort) return;
  loginAbort = new AbortController();
  const status = (text, state = 'working') => send('login', { state, text });
  try {
    const def = await defaultBrowser();
    const common = { onStatus: (t) => status(t), signal: loginAbort.signal };
    if (def.firefox) {
      const cookies = await firefoxLogin.getFirefoxCookies({
        ...common, verify: cookiesWork, openLogin: () => shell.openExternal(`${SITE}/login`),
      });
      await browserLogin.putCookies(session.defaultSession, cookies);
    } else {
      await browserLogin.signInWithBrowser({
        ...common,
        session: session.defaultSession,
        defaultExe: def.exe,
        profileDir: path.join(app.getPath('userData'), 'login-browser'),
      });
    }
    status('Signed in.', 'done');
    showWindow();
    for (const { view } of views.values()) view.webContents.reload();
  } catch (err) {
    status(err.message, 'error');
  } finally {
    loginAbort = null;
  }
}

async function signOutOfRook() {
  await browserLogin.signOut(session.defaultSession);
  signedIn = false;
  me = '';
  daily = [];
  send('account', { signedIn });
  for (const { view } of views.values()) view.webContents.reload();
}


// ---------------------------------------------------------------- IPC

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function wireIpc() {
  // Rook's own window is the only one that may use these.
  const ours = (e) => e.sender === win?.webContents && e.senderFrame === win.webContents.mainFrame;
  const on = (channel, fn) => ipcMain.on(channel, (e, ...a) => { if (ours(e)) fn(e, ...a); });
  const handle = (channel, fn) => ipcMain.handle(channel, (e, ...a) => { if (!ours(e)) throw new Error('Not allowed.'); return fn(e, ...a); });

  handle('init', () => ({
    nav: NAV.map(({ id, label, url }) => ({ id, label, url })),
    themes: themes.summary(store.all()),
    theme: themes.chrome(themes.current(store.all())),
    settings: store.all(),
    looks: looks.summary(),
    icons: icons.forShell(store.get('icons')),
    update: updates.get(),
    discord: discordReady,
  }));

  const entryOf = (wc) => [...views.values()].find((e) => e.view.webContents === wc);
  ipcMain.on('site:init', (e) => { siteLook ??= looks.forSite(store.all()); e.returnValue = { ...siteLook, visible: entryOf(e.sender)?.shown !== false, picking }; });
  ipcMain.on('site:game', (e, r) => { const entry = e.senderFrame === e.sender.mainFrame && entryOf(e.sender); const clean = cleanReport(r); if (entry && clean !== undefined) onGameReport(entry, clean); });
  ipcMain.on('site:size', (e, size) => { // the board's corner was dragged
    if (!entryOf(e.sender) || typeof size !== 'number') return;
    store.set({ boardSize: looks.sizeOf(size) });
    applyLook();
  });
  ipcMain.on('site:hide', (e, part) => { // you pointed at it
    if (!picking || !entryOf(e.sender)) return;
    store.set({ hidden: parts.tidyOwn([...store.get('hidden'), part]) });
    applyLook();
    send('settings', store.all());
  });
  ipcMain.on('site:pick:end', (e) => { if (entryOf(e.sender)) setPicking(false); });
  on('pick', (_e, next) => setPicking(Boolean(next)));
  ipcMain.on('site:heading', (e, url) => { const entry = entryOf(e.sender); if (entry && entry.id === active && typeof url === 'string') prepare('link', url); });
  ipcMain.on('site:after', (e, key) => { // N or R after a game
    const entry = entryOf(e.sender);
    if (!entry || entry.id !== active || e.senderFrame !== e.sender.mainFrame || !entry.game?.over || inGame()) return;
    if (key === 'n') return newGame();
    const id = gameId(urlOf(entry));
    if (key === 'r' && id && (me || store.get('username')) && !isBot(entry)) send('review:open', `${SITE}/game/${id[0] === 'd' ? 'daily' : 'live'}/${id.slice(1)}`);
  });
  on('games:ready', () => pushGames(true));
  on('games:open', (_e, id) => openTab(id));
  on('games:close', (_e, id) => closeTab(id));
  on('games:new', newGame);
  on('nav:go', (_e, url) => go(url));
  on('nav:back', () => leave(-1));
  on('nav:forward', () => leave(1));
  on('nav:reload', reload);

  on('page', (_e, open) => {
    page = Boolean(open);
    syncViews();
    pushGames();
    if (page) win.webContents.focus(); else cur()?.focus();
  });
  on('panel', (_e, open) => { panelOpen = Boolean(open); if (!open) setPicking(false); layout(); });

  on('settings:set', (_e, partial) => {
    const prev = store.all();
    store.set(partial);
    if ('hide' in partial || 'hidden' in partial) store.set({ hide: parts.tidyHide(store.get('hide')), hidden: parts.tidyOwn(store.get('hidden')) });
    if (['edits', 'mine', 'fx'].some((k) => k in partial)) store.set(looks.tidy(store.all()));
    if ('discord' in partial) discord.changed();
    if ('zoom' in partial) setZoom(Number(partial.zoom) || 1);
    if (looks.KEYS.some((k) => k in partial && partial[k] !== prev[k])) applyLook();
    send('settings', store.all());
  });

  on('theme:copy', () => clipboard.writeText(looks.share(store.all())));
  handle('theme:paste', async () => looks.unshare(await clipboard.readText())); // only when you press the button

  handle('stats', (_e, username) => stats.fetch(username));
  handle('stats:cached', (_e, username) => stats.cached(username));
  handle('insights', async (_e, username) => {
    noHelp();
    const games = await stats.history(username);
    return { games, reviews: reviews.totals(games.map((g) => g.url)) };
  });
  handle('review', (_e, url) => {
    noHelp();
    const g = stats.game(url);
    return { game: g ? { ...g, pgn: undefined } : null, review: reviews.get(url), busy: Boolean(reviewing) };
  });
  handle('review:totals', (_e, urls) => { noHelp(); return reviews.totals([].concat(urls).map(String)); });
  handle('review:find', async (_e, url) => { // a game that ended a moment ago: has chess.com published it yet?
    if (!stats.game(url) && (me || store.get('username'))) await stats.fetch(me || store.get('username')).catch(() => {});
    return Boolean(stats.game(url));
  });
  handle('review:pgn', (_e, url) => { noHelp(); const g = stats.game(url); if (g) clipboard.writeText(g.pgn); return Boolean(g); });
  handle('review:start', (_e, urls) => startReview([].concat(urls).map(String)));
  on('review:stop', stopReview);
  on('clipboard', (_e, text) => clipboard.writeText(String(text)));
  on('external', (_e, url) => openOutside(String(url)));
  on('update:check', () => updates.check(true));
  on('update:go', () => { if (inGame()) hint('Finish your game first'); else updates.go(); });
  on('update:notes', () => releasePage(updates.get().next ?? updates.get().current));
  on('login:start', () => startBrowserLogin());
  on('login:cancel', () => loginAbort?.abort());
  on('logout', () => signOutOfRook());
  handle('account', async () => {
    const { name, firefox } = await defaultBrowser();
    return { signedIn, browser: name, everyday: firefox };
  });
}

// ---------------------------------------------------------------- boot

app.whenReady().then(() => {
  Menu.setApplicationMenu(null); // Electron's own menu would hide the window on Ctrl+W
  // Present as plain Chrome so chess.com and sign-in providers treat us normally.
  const ua = session.defaultSession.getUserAgent().replace(/\s(Electron|rook)\/\S+/gi, '');
  session.defaultSession.setUserAgent(ua);
  app.userAgentFallback = ua;

  const allow = (wc, perm, asker) => {
    if (!wc || !isChess(wc.getURL()) || !isChess(asker)) return false;
    if (perm === 'notifications') return store.get('notifications');
    return ['clipboard-sanitized-write', 'fullscreen'].includes(perm);
  };
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(allow(wc, perm, d.requestingUrl)));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => allow(wc, perm, origin));

  // Ads and trackers are a large share of chess.com's page weight.
  session.defaultSession.webRequest.onBeforeRequest({ urls: AD_PATTERNS }, (_d, cb) => cb({ cancel: Boolean(store.get('blockAds')) }));

  // Clock faces and living boards, ready before each page's own preload runs.
  for (const f of ['clock.js', 'light.js', 'motion.js', 'boards.js', 'pick.js']) session.defaultSession.registerPreloadScript({ type: 'frame', filePath: path.join(__dirname, 'site', f) });

  firefoxLogin.tidy();
  store.set(looks.repair(store.all()));
  wireIpc();
  createWindow();
  createTray();

  setInterval(refreshDaily, 60e3);
  updates.start();
  usage.start();
  discord.start();

  // Warm the stats cache in the background so the panel opens instantly.
  const user = store.get('username');
  if (user) setTimeout(() => stats.fetch(user).catch(() => {}), 4000);
});

app.on('before-quit', () => { quitting = true; stopReview(); store.flush(); });
app.on('window-all-closed', () => app.quit());
