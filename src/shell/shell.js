/* Rook shell UI: the header with your games, and the side panel (Stats, Look, Settings). chess.com itself is a separate WebContentsView that main.js lays over #stage. */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const SVG = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
const ACT = {
  open: SVG('<path d="M14 4h6v6M10.5 13.5 20 4M19 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5H10"/>'),
  review: SVG('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'),
  pgn: SVG('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V5.5A1.5 1.5 0 0 0 14 4H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/>'),
  chev: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  tick: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
};

const state = { nav: [], themes: [], settings: {}, panel: null, stats: null, statsFor: null, statsAt: 0, timeClass: null, looks: null };

// ------------------------------------------------------------ boot

(async function boot() {
  const init = await rook.init();
  Object.assign(state, { nav: init.nav, themes: init.themes, settings: init.settings, looks: init.looks });
  applyTheme(init.theme);
  applyIcons(init.icons);
  renderGames({ tabs: [], browsing: true });
  renderLook();
  renderSettings();
  $('#discord').hidden = $('#discord-note').hidden = !init.discord;

  rook.onNav(onNav);
  rook.onTheme(applyTheme);
  rook.onIcons((set) => { applyIcons(set); renderGames(state.games); });
  rook.onClosePage(() => closePage(false));
  rook.onGames(renderGames);
  rook.gamesReady();
  rook.onSettings((s) => { state.settings = keepEdits(s); syncSettingsForm(); syncLook(); });
  rook.onShortcut((name) => (name === 'insights' ? openInsights() : togglePanel(name)));
  rook.onOpenReview((url) => openReview(url, 'game'));
  rook.onLive((live) => { document.body.classList.toggle('live', live); if (live && state.panel) togglePanel(state.panel); });
  rook.onHint(showHint);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (state.page) closePage(); else if (state.panel) togglePanel(state.panel);
  });
  $('#all-stats').onclick = () => openInsights();

  $('#back').onclick = rook.back;
  $('#forward').onclick = rook.forward;
  $('#reload').onclick = rook.reload;
  $('#stats-refresh').onclick = () => loadStats(true);
  for (const b of document.querySelectorAll('#titlebar [data-panel]')) b.onclick = () => togglePanel(b.dataset.panel);
  wireAccount();
  renderUpdate(init.update);
  rook.onUpdate(renderUpdate);
  $('#update').onclick = rook.update;
  $('#ver-notes').onclick = rook.updateNotes;
})();

const icons = {}; // name -> svg, in the chosen set
function applyIcons(set) {
  Object.assign(icons, set);
  for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icons[el.dataset.icon] ?? '';
}

// ------------------------------------------------------------ Rook's own pages (over the stage)

/** Show a page in place of chess.com. `render(root)` fills it; it may return a clean-up function. */
let leavePage = null;
function openPage(name, render) {
  leavePage?.();
  const root = $('#page');
  root.className = name;
  root.replaceChildren();
  root.hidden = false;
  root.scrollTop = 0;
  state.page = name;
  rook.setPage(true);
  leavePage = render(root) ?? null;
}
function closePage(tell = true) {
  if (!state.page) return;
  leavePage?.();
  leavePage = null;
  state.page = null;
  $('#page').hidden = true;
  $('#page').replaceChildren();
  if (tell) rook.setPage(false);
}

function applyTheme(t) {
  for (const [k, v] of Object.entries(t.vars)) document.documentElement.style.setProperty(k, v);
  document.documentElement.dataset.theme = t.id;
  if (t.themes) { state.themes = t.themes; if (state.looks) renderThemes(); }
  if (state.looks) syncLook();
}

// ------------------------------------------------------------ your games

const isWhite = (p) => p !== '.' && p === p.toUpperCase();

/** The position at a glance, on whole pixels so it stays crisp. */
function thumb(position, whiteBelow) {
  const cells = whiteBelow ? [...position] : [...position].reverse();
  let w = '', b = '';
  cells.forEach((p, i) => {
    if (p === '.') return;
    const d = `M${1 + (i % 8) * 2} ${1 + Math.floor(i / 8) * 2}h2v2h-2z`;
    if (isWhite(p)) w += d; else b += d;
  });
  return `<svg class="thumb" viewBox="0 0 18 18" shape-rendering="crispEdges" aria-hidden="true"><path class="bg" d="M0 0h18v18H0z"/><path class="bp" d="${b}"/><path class="wp" d="${w}"/></svg>`;
}

function tabHtml(t) {
  const time = t.over ? t.result : /\.\d$/.test(t.time) && !/^0:0/.test(t.time) ? t.time.slice(0, -2) : t.time;
  const status = t.over ? t.result : t.myTurn ? 'Your move' : 'Their move';
  return `<button class="tab" data-tab="${esc(t.id)}" ${t.active ? 'aria-current="page"' : ''} ${t.myTurn ? 'data-turn' : ''} ${t.over ? 'data-over' : ''}
      title="${esc(t.name)}${t.rating ? ` (${esc(t.rating)})` : ''} · ${status}">
      ${t.position ? thumb(t.position, t.bottomWhite) : ''}<span class="who-name">${esc(t.name)}</span><span class="left">${esc(time)}</span></button>
    ${t.over ? `<button class="shut" data-shut="${esc(t.id)}" title="Close" aria-label="Close ${esc(t.name)}">${icons.x}</button>` : ''}`;
}

function renderGames({ tabs, browsing, place = 'Browse' }) {
  state.games = { tabs, browsing, place };
  const box = $('#games');
  const make = (id, html, after) => {
    let el = box.querySelector(`[data-slot="${CSS.escape(id)}"]`);
    if (!el) { el = document.createElement('div'); el.className = 'slot'; el.dataset.slot = id; }
    if (el._html !== html) { el.innerHTML = html; el._html = html; }
    if (after ? after.nextSibling !== el : box.firstChild !== el) box.insertBefore(el, after ? after.nextSibling : box.firstChild);
    return el;
  };
  const keep = new Set(['new']);
  let last = make('browse', `<button class="tab place" data-tab="browse" ${browsing ? 'aria-current="page"' : ''} title="${tabs.length ? 'Back to browsing (Ctrl+1)' : esc(place)}">${icons['castle-turret']}${esc(place)}</button>`, null);
  keep.add('browse');
  for (const t of tabs) { last = make(t.id, tabHtml(t), last); keep.add(t.id); }
  make('new', `<button class="tab new" data-new title="New game (Ctrl+N)" aria-label="New game">${icons.plus}</button>`, last);
  for (const el of [...box.children]) if (!keep.has(el.dataset.slot)) el.remove();
  $('#signin').classList.toggle('lit', !tabs.some((t) => !t.over)); // during a game, the game is what's lit
}

// Respond on press, not release.
document.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  const el = e.target.closest('#games [data-tab], #games [data-shut], #games [data-new]');
  if (el) pressTab(el);
});
document.addEventListener('keydown', (e) => {
  const el = (e.key === 'Enter' || e.key === ' ') && e.target.closest?.('#games button');
  if (el) { e.preventDefault(); pressTab(el); }
});
function pressTab(el) {
  if (el.dataset.shut) return rook.closeGame(el.dataset.shut);
  if ('new' in el.dataset) { closePage(); return rook.newGame(); }
  closePage();
  for (const t of document.querySelectorAll('#games [aria-current]')) t.removeAttribute('aria-current');
  el.setAttribute('aria-current', 'page');
  rook.openGame(el.dataset.tab);
}

function onNav({ canBack, canForward, loading }) {
  $('#back').disabled = !canBack;
  $('#forward').disabled = !canForward;
  document.body.classList.toggle('loading', loading);
}

// ------------------------------------------------------------ panels

function togglePanel(name) {
  state.panel = state.panel === name ? null : name;
  const panel = $('#panel');
  panel.hidden = !state.panel;
  for (const s of panel.querySelectorAll('section')) s.classList.toggle('active', s.dataset.panel === state.panel);
  for (const b of document.querySelectorAll('#titlebar [data-panel]')) b.classList.toggle('on', b.dataset.panel === state.panel);
  rook.setPanel(Boolean(state.panel));
  if (state.panel === 'themes') drawBoards();
  syncDemo();
  if (state.panel === 'stats') loadStats(false);
}

/** A word in the top bar; chess.com's page would cover anything lower. */
function showHint({ text, ms }) {
  const el = $('#hint');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(el._h);
  el._h = setTimeout(() => { el.hidden = true; }, ms);
}

function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove('show'), 1600);
}

// ------------------------------------------------------------ account

async function wireAccount() {
  const acct = await rook.account();
  if (acct.browser) $('#acct-login').textContent = `Sign in with ${acct.browser}`;
  if (acct.everyday) $('#acct-hint').textContent = `Uses ${acct.browser}, your default browser. If you’re already signed in to chess.com there, Rook brings that over. It only reads chess.com’s cookies.`;
  renderAccount(acct.signedIn);
  rook.onAccount(({ signedIn }) => renderAccount(signedIn));
  rook.onLogin(renderLogin);
  $('#acct-login').onclick = () => rook.login();
  $('#signin').onclick = () => rook.login();
  $('#acct-logout').onclick = () => rook.logout();
  $('#acct-cancel').onclick = () => rook.cancelLogin();
}

function renderAccount(signedIn) {
  $('.account').classList.toggle('in', signedIn === true);
  $('#acct-text').textContent = signedIn === null ? 'Checking…' : signedIn ? 'Signed in to chess.com' : 'Not signed in';
  $('#acct-login').hidden = signedIn === true;
  $('#acct-logout').hidden = signedIn !== true;
  $('#signin').hidden = signedIn !== false;
}

function renderLogin({ state: phase, text }) {
  const st = $('#acct-status');
  st.hidden = false;
  st.className = `acct-status ${phase}`;
  st.textContent = text;
  const working = phase === 'working';
  $('#acct-cancel').hidden = !working;
  $('#acct-login').disabled = working;
  $('#signin').disabled = working;
  // Show progress in Settings, wherever the sign-in was started from.
  if (working && state.panel !== 'settings') togglePanel('settings');
  if (phase === 'done') { toast('Signed in to chess.com'); setTimeout(() => { st.hidden = true; }, 3000); }
  if (phase === 'error') toast(text);
}

// ------------------------------------------------------------ updates

function renderUpdate({ phase, current, next, percent, error }) {
  const word = { available: 'Update', downloading: `Updating ${percent}%`, ready: 'Restart to update' }[phase];
  const bar = $('#update');
  bar.hidden = !word;
  bar.textContent = word ?? '';
  bar.title = `Rook ${next} is out. You have ${current}.`;
  $('#ver-now').textContent = `Rook ${current}`;
  $('#ver-text').textContent = error ?? {
    idle: '', checking: 'Checking…', current: 'You have the latest version.', available: `Rook ${next} is out.`,
    downloading: `Downloading Rook ${next}…`, ready: `Rook ${next} is ready. It installs when you restart.`,
  }[phase];
  const go = $('#ver-go');
  go.textContent = word ?? 'Check for updates';
  go.classList.toggle('lit', Boolean(word));
  go.onclick = word ? rook.update : rook.checkUpdate;
  for (const b of [bar, go]) b.disabled = phase === 'checking' || phase === 'downloading';
}

// ------------------------------------------------------------ look

const samples = []; // the clock faces in the panel
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const motionOn = () => Boolean(state.settings.motion) && !calm.matches;

function renderLook() {
  const { clocks, boards, pieces } = state.looks;
  const pick = (key, id, name, inner) => `<button class="pick" data-key="${key}" data-id="${id}" title="${esc(name)}">${inner}<span>${esc(name)}</span></button>`;
  const swatch = (b) => pick('board', b.id, b.name, `<i class="sw live"><canvas width="300" height="222" data-live="${b.id}"></canvas></i>`);
  $('#look-themed').innerHTML = boards.filter((b) => b.themed).map(swatch).join('');
  $('#look-board').innerHTML = boards.filter((b) => !b.themed).map(swatch).join('');
  $('#look-icons').innerHTML = state.looks.icons.map((s) => pick('icons', s.id, s.name, `<i class="sw ic ${s.samples ? '' : 'own'}">${s.samples?.join('') ?? ''}</i>`)).join('');
  $('#look-pieces').innerHTML = pieces.map((p) => pick('pieces', p.id, p.name, `<i class="sw sq pc ${p.img ? '' : 'own'}">${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy">` : ''}</i>`)).join('');
  $('#look-clock').innerHTML = clocks.map((c) => pick('clock', c.id, c.name, `<i class="face" data-face="${c.id}">${c.id === 'site' ? '<em>4:06</em>' : ''}</i>`)).join('');
  faces();
  for (const host of document.querySelectorAll('[data-face]')) if (host.dataset.face !== 'site') onShow(host.closest('.pick'), () => showClock(samples.find((f) => f.style === host.dataset.face)));
  drawBoards();
  $('.plain[data-theme-id]').onclick = () => useTheme('classic');
  renderThemes();
  wireStudio();
  wireParts();
  for (const c of document.querySelectorAll('.pick [data-live]')) onShow(c.closest('.pick'), () => showBoard(c));
  for (const b of document.querySelectorAll('.pick')) b.onclick = () => { state.settings[b.dataset.key] = b.dataset.id; const patch = { [b.dataset.key]: b.dataset.id, ...partOfMine(b.dataset.key, b.dataset.id) }; syncLook(); rook.setSettings(patch); };
  for (const i of document.querySelectorAll('[data-look]')) i.onchange = () => {
    const key = i.dataset.look, patch = { [key]: i.checked, ...(key === 'fxShared' && i.checked ? { fx: fxNow() } : {}) }; // what you have now is what every theme gets
    Object.assign(state.settings, patch);
    rook.setSettings(patch);
    if (key === 'clockLow') faces();
    samples.forEach(rest);
    if (['effects', 'motion', 'fxShared'].includes(key)) { drawBoards(); syncStudio(); playDemo(); }
  };
  for (const b of document.querySelectorAll('[data-tick]')) b.onclick = () => { state.settings.clockTick = b.dataset.tick; rook.setSettings({ clockTick: b.dataset.tick }); faces(); syncLook(); const on = samples.find((f) => f.style === state.settings.clock) ?? samples[0]; showClock(on); };
  for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => showLeaf(b.dataset.tab);
  $('.tabs').onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = [...document.querySelectorAll('[data-tab]')]; if (!d) return; const next = all[(all.indexOf(document.activeElement) + d + all.length) % all.length]; next.focus(); showLeaf(next.dataset.tab); };
  showLeaf('theme');
  syncLook();
}

/** The clock faces in the panel, made again when how they count changes. */
function faces() {
  for (const f of samples.splice(0)) { clearTimeout(f.timer); f.root.remove(); }
  for (const host of document.querySelectorAll('[data-face]')) {
    if (host.dataset.face === 'site') continue;
    const face = RookClock.create(host.dataset.face, { tick: state.settings.clockTick, low: state.settings.clockLow });
    face.style = host.dataset.face;
    host.append(face.root);
    samples.push(face);
    rest(face);
  }
}

/** One part of the look at a time. */
function showLeaf(id) {
  state.leaf = id;
  for (const b of document.querySelectorAll('[data-tab]')) { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
  for (const l of document.querySelectorAll('[data-leaf]')) l.hidden = l.dataset.leaf !== id;
  $('#panel').scrollTop = 0;
  syncDemo();
}

// ---- chess.com's buttons: a tick for each part, and the ones you pointed at

const TICK = '<span class="tick"><svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg></span>';
function wireParts() {
  const row = (attr, name) => `<label class="row-toggle"><input type="checkbox" ${attr}>${TICK}<span>${esc(name)}</span></label>`;
  $('#parts').innerHTML = `${row('data-look="words"', 'Words on game buttons')}${row('data-look="inSight"', 'Always show the buttons beside the board')}`
    + state.looks.parts.map((g) => `<p class="group">${esc(g.name)}</p><div class="ticks">${g.parts.map((p) => row(`data-part="${p.id}"`, p.name)).join('')}</div>`).join('');
  const set = (patch) => { Object.assign(state.settings, patch); syncParts(); rook.setSettings(patch); };
  for (const i of document.querySelectorAll('[data-part]')) i.onchange = () => set({ hide: i.checked ? state.settings.hide.filter((x) => x !== i.dataset.part) : [...state.settings.hide, i.dataset.part] });
  $('#show-all').onclick = () => set({ hide: [], hidden: [] });
  $('#hidden-own').onclick = (e) => { const b = e.target.closest('button'); if (b) set({ hidden: state.settings.hidden.filter((_x, i) => i !== Number(b.dataset.at)) }); };
  $('#pick').onclick = () => rook.pick($('#pick').getAttribute('aria-pressed') !== 'true');
  rook.onPicking((on) => {
    $('#pick').setAttribute('aria-pressed', String(on));
    $('#pick').textContent = on ? 'Done' : 'Point at something to hide';
    showHint({ text: on ? 'Click what you want to hide. ↑ takes more, ↓ less, Esc stops.' : '', ms: on ? 6e5 : 0 });
  });
}
function syncParts() {
  const { hide, hidden } = state.settings;
  for (const i of document.querySelectorAll('[data-part]')) i.checked = !hide.includes(i.dataset.part);
  $('#hidden-own').innerHTML = hidden.length ? `<p class="group">Hidden by you</p>${hidden.map((h, i) => `<div class="gone"><span title="${esc(h.name)}">${esc(h.name)}</span><button data-at="${i}" aria-label="Show ${esc(h.name)}">Show</button></div>`).join('')}` : '';
  const n = hide.length + hidden.length;
  $('#show-all').hidden = !n;
  $('[data-fold="parts"] em').textContent = n ? `${n} hidden` : '';
}

/** The chosen board's colours; chess.com's own when that's what you picked. */
const CHESSCOM = { c: ['#ebecd0', '#739552'], light: '#f0a800' };
const NO_FX = { trail: 'off', land: 'off', capture: 'off', check: 'off', mate: 'off', turn: 'off', tone: 'one', reach: 'off', tiles: 'off', fly: 'off', camera: 'off', depth: 'off' };
/** A board in the colours of a theme and with its effects; `own` are colours chosen for it. */
const boardLook = (id = state.settings.board, own = state.settings.edits?.[state.settings.theme]?.board, theme = state.settings.theme) => {
  const b = state.looks.boards.find((x) => x.id === id);
  return { ...(b?.c ? b : CHESSCOM), ...(own?.id === id && b?.c ? { c: own.c, light: own.light, own: true } : {}), fx: { ...fxNow(theme), ...(state.settings.effects ? {} : NO_FX) } };
};

/** Black pieces on this element in the ink that shows on the board in use, as looks.js does on chess.com. */
function inkOn(el) {
  const ink = RookBoards.inkOf(boardLook().c[1], pieceImg('bk'));
  el.classList.toggle('inked', Boolean(ink));
  el.style.setProperty('--rk-black', ink);
}

function syncLook() {
  for (const b of document.querySelectorAll('.pick')) b.setAttribute('aria-pressed', String(state.settings[b.dataset.key] === b.dataset.id));
  for (const i of document.querySelectorAll('[data-look]')) i.checked = Boolean(state.settings[i.dataset.look]);
  for (const b of document.querySelectorAll('[data-theme-id]')) b.setAttribute('aria-pressed', String(b.dataset.themeId === state.settings.theme));
  $('[data-fold="icons"] em').textContent = state.looks.icons.find((x) => x.id === state.settings.icons)?.name ?? '';
  for (const b of document.querySelectorAll('[data-tick]')) b.setAttribute('aria-pressed', String(b.dataset.tick === state.settings.clockTick));
  const { c } = boardLook();
  document.documentElement.style.setProperty('--square', RookBoards.night(c[1]) ? c[0] : c[1]); // black pieces have to show on the tabs' small boards
  document.documentElement.style.setProperty('--dark', c[1]);
  syncParts();
  syncStudio();
  state.dress?.(); // a review that's open
}

// The samples hold still. The one you point at, or reach with the keyboard, shows what it does.
function onShow(button, show) {
  button.addEventListener('pointerenter', show);
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); });
}
const rest = (face) => face.set({ text: '3:42', running: true, motion: false, total: 300 });
/** The turn goes away, comes back, the clock runs, and then time gets short. */
function showClock(face) {
  clearTimeout(face.timer);
  const steps = [[{ text: '3:42', running: false }, 450], [{ text: '3:42', running: true }, 900], [{ text: '3:41', running: true }, 1000], [{ text: '3:40', running: true }, 1000], [{ text: '3:39', running: true }, 900], [{ text: '0:14', running: true }, 1000], [{ text: '0:08', running: true }, 900]];
  const next = () => {
    const [s, ms] = steps.shift() ?? [];
    if (!s) return rest(face);
    face.set({ ...s, motion: motionOn(), total: 300 });
    face.timer = setTimeout(next, ms);
  };
  next();
}
/** A sample in the panel: a theme's card shows that theme's own board colours. */
const lookOf = (canvas) => { const t = state.themes.find((x) => x.id === canvas.dataset.of); return t ? boardLook(canvas.dataset.live, t.look, t.id) : boardLook(canvas.dataset.live); };
function drawBoards() {
  for (const c of document.querySelectorAll('[data-live]')) RookBoards.sample('flat', c, lookOf(c));
}
function showBoard(canvas) {
  if (!motionOn()) return;
  cancelAnimationFrame(canvas._frame);
  const t0 = performance.now(), ms = RookBoards.feltFor(lookOf(canvas).fx);
  const step = (now) => {
    const age = Math.max(0, now - t0) / 1000;
    RookBoards.sample('flat', canvas, lookOf(canvas), age * 1000 < ms ? age : null);
    if (age * 1000 < ms) canvas._frame = requestAnimationFrame(step);
  };
  canvas._frame = requestAnimationFrame(step);
}

// ------------------------------------------------------------ settings

function renderSettings() {
  const sel = $('#startPage');
  sel.innerHTML = state.nav.map((n) => `<option value="${esc(n.url)}">${esc(n.label)}</option>`).join('')
    + '<option value="https://www.chess.com/home">Home</option>';
  const form = $('#settings');
  syncSettingsForm();

  form.addEventListener('change', (e) => {
    const el = e.target;
    const value = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
    if (el.name === 'username') { state.stats = null; state.statsFor = null; state.settings.username = value; if (value) loadStats(true); }
    rook.setSettings({ [el.name]: value });
  });
  form.zoom.addEventListener('input', () => { $('#zoom-out').textContent = `${Math.round(form.zoom.value * 100)}%`; });
  form.addEventListener('submit', (e) => e.preventDefault());
}

function syncSettingsForm() {
  const form = $('#settings');
  for (const el of form.elements) {
    if (!el.name || !(el.name in state.settings) || el === document.activeElement) continue;
    if (el.type === 'checkbox') el.checked = Boolean(state.settings[el.name]);
    else el.value = state.settings[el.name] ?? '';
  }
  $('#zoom-out').textContent = `${Math.round((state.settings.zoom ?? 1) * 100)}%`;
}

// ------------------------------------------------------------ stats

const body = () => $('#stats-body');

async function loadStats(force) {
  const user = (state.settings.username || '').trim();
  if (!user) return renderAskUsername();
  if (state.statsFor !== user) {
    // Show the last saved stats instantly, then refresh in the background.
    const cached = await rook.statsCached(user);
    if (cached) Object.assign(state, { stats: cached.data, statsFor: user, statsAt: cached.at });
  }
  const have = state.stats && state.statsFor === user;
  if (have) renderStats();
  if (have && !force && Date.now() - state.statsAt < 5 * 60e3) return;
  if (!have) body().innerHTML = '<div class="skeleton" style="width:60%;height:22px"></div><div class="skeleton" style="width:40%;height:56px;margin-top:22px"></div><div class="skeleton" style="height:34px"></div><div class="skeleton" style="height:110px"></div><div class="skeleton"></div><div class="skeleton"></div>';
  $('#stats-refresh').classList.add('spinning');
  try {
    state.stats = await rook.stats(user);
    state.statsFor = user;
    state.statsAt = Date.now();
    renderStats();
  } catch (err) {
    const msg = String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    if (have) toast(msg); else body().innerHTML = `<p class="error">${esc(msg)}</p>`;
  } finally {
    $('#stats-refresh').classList.remove('spinning');
  }
}

function renderAskUsername() {
  $('#stats-kicker').textContent = 'Stats';
  body().innerHTML = `
    <p class="caption">Enter your chess.com username to see ratings, trends and recent games. It reads chess.com’s public data, so there’s nothing to sign in to.</p>
    <form class="ask" id="ask-user"><input name="u" placeholder="Username" spellcheck="false" autofocus><button class="key lit">Show<kbd>Enter</kbd></button></form>`;
  $('#ask-user').onsubmit = (e) => {
    e.preventDefault();
    const u = e.target.u.value.trim();
    if (!u) return;
    state.settings.username = u;
    rook.setSettings({ username: u });
    loadStats(true);
  };
}

const CLASSES = ['rapid', 'blitz', 'bullet', 'daily', 'puzzles'];

function renderStats() {
  const { profile, ratings, games } = state.stats;
  const byClass = (c) => games.filter((g) => g.timeClass === c);
  const played = CLASSES.filter((c) => c !== 'puzzles' && byClass(c).length);
  if (!state.timeClass || !played.includes(state.timeClass)) {
    state.timeClass = [...played].sort((a, b) => byClass(b).length - byClass(a).length)[0] ?? null;
  }
  const tc = state.timeClass;
  const subset = tc ? byClass(tc) : games;
  const count = (r) => subset.filter((g) => g.result === r).length;
  const [w, d, l] = [count('win'), count('draw'), count('loss')];
  const total = w + d + l || 1;
  const pct = (n) => Math.round((n / total) * 100);
  const series = subset.map((g) => g.rating).reverse();
  const delta = series.length > 1 ? series.at(-1) - series[0] : 0;
  const now = tc ? ratings[tc]?.now : null;

  $('#stats-kicker').textContent = 'Stats';

  body().innerHTML = `
    <div class="who">
      <img src="${esc(profile.avatar || '')}" alt="">
      <div>
        <b>${profile.title ? `<span class="titlechip">${esc(profile.title)}</span>` : ''}${esc(profile.username)}</b>
        <small>${esc(profile.name ? profile.name + ' · ' : '')}${(profile.followers ?? 0).toLocaleString()} followers</small>
      </div>
    </div>

    ${tc ? `
    <div class="hero">
      <span class="big">${now ?? '–'}</span>
      <span class="meta"><b>${tc[0].toUpperCase() + tc.slice(1)}</b><br>
        ${delta ? `<span class="chg ${delta > 0 ? 'up' : 'down'}">${delta > 0 ? '+' : '−'}${Math.abs(delta)}</span> over ${series.length} games` : `${series.length} games`}
        ${ratings[tc]?.best ? `<br>best ${ratings[tc].best}` : ''}</span>
    </div>
    ${played.length > 1 ? `<div class="seg">${played.map((c) => `<button data-tc="${c}" aria-pressed="${c === tc}">${c}</button>`).join('')}</div>` : ''}
    ${trace(subset)}
    <div class="record">
      <div><b>${w}</b><small>${pct(w)}%</small><span>Won</span></div>
      <div><b>${d}</b><small>${pct(d)}%</small><span>Drawn</span></div>
      <div><b>${l}</b><small>${pct(l)}%</small><span>Lost</span></div>
    </div>
    <div class="bar"><i style="flex:${w}"></i><i class="d" style="flex:${d}"></i><i class="l" style="flex:${l}"></i></div>` : ''}

    ${otherRatings(ratings, tc)}
    ${openings(subset)}

    <p class="group">Recent games</p>
    ${subset.length ? `<ul class="list">${subset.slice(0, 30).map(gameRow).join('')}</ul>` : '<p class="empty">No games in the last three months.</p>'}`;

  const avatar = body().querySelector('.who img');
  avatar.onerror = () => { avatar.style.visibility = 'hidden'; };

  const pick = (c) => { state.timeClass = c; renderStats(); };
  for (const b of body().querySelectorAll('[data-tc]')) b.onclick = () => pick(b.dataset.tc);
  wireTrace(subset, body().querySelector('.trace'));

  for (const li of body().querySelectorAll('.game')) {
    const g = subset[Number(li.dataset.i)];
    li.querySelector('[data-act=open]').onclick = () => { closePage(); rook.go(g.url); };
    li.querySelector('[data-act=review]').onclick = () => openReview(g.url);
    li.querySelector('[data-act=pgn]').onclick = () => { rook.copy(g.pgn); toast('PGN copied'); };
    li.ondblclick = () => openReview(g.url);
  }
}

function otherRatings(ratings, tc) {
  const rest = CLASSES.filter((c) => c !== tc && ratings[c]?.now);
  if (!rest.length) return '';
  return `<div class="others">${rest.map((c) => c === 'puzzles'
    ? `<div><span>${c}</span><b>${ratings[c].now}</b></div>`
    : `<button data-tc="${c}"><span>${c}</span><b>${ratings[c].now}</b></button>`).join('')}</div>`;
}

// The rating trace, hatched like the Journal's readings: a vertical stroke per column under a fine edge,
// a dot on the latest value, the scale on the right, and a crosshair readout on hover.
const PANEL_TRACE = { W: 324, H: 120, padR: 38, padT: 8, padB: 4, cols: 116 };

function tracePoints(games, TR = PANEL_TRACE) {
  const pts = games.slice().reverse().filter((g) => g.rating);
  if (pts.length < 2) return null;
  const vals = pts.map((g) => g.rating);
  let min = Math.min(...vals), max = Math.max(...vals);
  const pad = Math.max(4, Math.round((max - min) * 0.1));
  min -= pad; max += pad;
  const span = TR.W - TR.padR;
  const x = (i) => (i / (pts.length - 1)) * span;
  const y = (v) => TR.padT + (1 - (v - min) / (max - min)) * (TR.H - TR.padT - TR.padB);
  const at = (fx) => { // value at a fractional index, linearly interpolated
    const i = Math.min(pts.length - 2, Math.floor(fx));
    const t = fx - i;
    return pts[i].rating * (1 - t) + pts[i + 1].rating * t;
  };
  return { pts, min, max, x, y, at, span };
}

function trace(games, TR = PANEL_TRACE) {
  const c = tracePoints(games, TR);
  if (!c) return '';
  const { pts, min, max, x, y, at, span } = c;
  const bottom = TR.H - TR.padB;
  let hatch = '';
  for (let k = 0; k <= TR.cols; k++) {
    const fx = (k / TR.cols) * (pts.length - 1);
    const px = (k / TR.cols) * span;
    hatch += `M${px.toFixed(1)} ${bottom}V${y(at(fx)).toFixed(1)}`;
  }
  const edge = pts.map((g, i) => `${x(i).toFixed(1)},${y(g.rating).toFixed(1)}`).join(' ');
  const last = pts.at(-1).rating;
  const ticks = [max - (max - min) * 0.15, (max + min) / 2, min + (max - min) * 0.15].map(Math.round);
  return `<div class="trace">
    <svg viewBox="0 0 ${TR.W} ${TR.H}" preserveAspectRatio="none" style="height:${TR.H}px">
      <path class="hatch" d="${hatch}" vector-effect="non-scaling-stroke"/>
      <polyline class="edge" points="${edge}" vector-effect="non-scaling-stroke"/>
      <rect class="end" x="${span - 2.5}" y="${y(last) - 2.5}" width="5" height="5"/>
      ${ticks.map((t) => `<text class="ax" x="${TR.W}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
      <g class="tr-x" style="display:none"><line class="cross" y1="0" y2="${TR.H}"/><circle class="cdot" r="3.5"/></g>
    </svg>
    <div class="tip" style="display:none"></div>
  </div>
  <div class="trace-foot"><span>low <b>${Math.min(...pts.map((g) => g.rating))}</b></span><span>high <b>${Math.max(...pts.map((g) => g.rating))}</b></span></div>`;
}

function wireTrace(games, box, TR = PANEL_TRACE) {
  const c = tracePoints(games, TR);
  if (!c || !box) return;
  const svg = box.querySelector('svg');
  const cross = $('.tr-x', box);
  const tip = $('.tip', box);
  svg.onmousemove = (e) => {
    const r = svg.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * TR.W;
    const i = Math.max(0, Math.min(c.pts.length - 1, Math.round((sx / c.span) * (c.pts.length - 1))));
    const g = c.pts[i];
    const px = c.x(i), py = c.y(g.rating);
    cross.style.display = '';
    cross.querySelector('line').setAttribute('x1', px);
    cross.querySelector('line').setAttribute('x2', px);
    cross.querySelector('circle').setAttribute('cx', px);
    cross.querySelector('circle').setAttribute('cy', py);
    tip.style.display = '';
    tip.style.left = `${Math.max(50, Math.min(r.width - 50, (px / TR.W) * r.width))}px`;
    tip.style.top = `${(py / TR.H) * r.height - 10}px`;
    tip.innerHTML = `<span>${new Date(g.end * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
      <b>${g.rating}</b><small>${g.result === 'win' ? 'Won' : g.result === 'loss' ? 'Lost' : 'Drew'} vs ${esc(g.opp.name)}</small>`;
  };
  svg.onmouseleave = () => { cross.style.display = 'none'; tip.style.display = 'none'; };
}

function openings(games) {
  const by = new Map();
  for (const g of games) {
    if (!g.opening) continue;
    const name = g.opening.split(' ').slice(0, 3).join(' ');
    const o = by.get(name) ?? { n: 0, w: 0 };
    o.n++; if (g.result === 'win') o.w++;
    by.set(name, o);
  }
  const top = [...by.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  if (!top.length) return '';
  return `<p class="group">Openings</p>
    <ul class="list">${top.map(([name, o]) => `<li class="op-row"><span>${esc(name)}</span><em><b>${o.n}</b> games · ${Math.round((o.w / o.n) * 100)}% won</em></li>`).join('')}</ul>`;
}

function gameRow(g, i) {
  const mark = g.result === 'win' ? ACT.tick : g.result === 'draw' ? '½' : '';
  return `<li class="game ${g.result}" data-i="${i}" title="${esc(g.opening)}">
    <span class="tick">${mark}</span>
    <div>
      <span class="nm">${esc(g.opp.name)}<i>${g.opp.rating}</i></span>
      <span class="ds">${g.result === 'win' ? 'Won' : g.result === 'loss' ? 'Lost' : 'Drew'} · ${esc(g.reason)} · ${formatTc(g.timeControl)}${g.color === 'black' ? ' · black' : ''}</span>
    </div>
    <span class="at">${relTime(new Date(g.end * 1000))}</span>
    <div class="acts">
      <button class="op" data-act="open" title="Open game" aria-label="Open game">${ACT.open}</button>
      <button class="op" data-act="review" title="Review this game" aria-label="Review">${ACT.review}</button>
      <button class="op" data-act="pgn" title="Copy PGN" aria-label="Copy PGN">${ACT.pgn}</button>
    </div>
  </li>`;
}

function formatTc(tc) {
  if (!tc) return '';
  if (tc.includes('/')) return `${Math.round(Number(tc.split('/')[1]) / 86400)}d`;
  const [base, inc] = tc.split('+').map(Number);
  const m = base >= 60 ? `${base / 60}` : `${base}s`;
  return inc ? `${m}+${inc}` : `${m} min`;
}

function relTime(d) {
  const s = (Date.now() - d) / 1000;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
