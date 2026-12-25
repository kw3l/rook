// "Sign in with browser": Google refuses sign-in inside embedded apps, so Rook opens a real
// Chromium-based browser (the default one if it's Edge, Chrome or Brave) in a dedicated profile,
// lets you sign in to chess.com there, then copies chess.com's cookies over the DevTools
// protocol and closes the window. The profile is kept, so the next sign-in is usually one click.
// Your everyday browser profile is never opened or read.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const LOGIN_URL = 'https://www.chess.com/login';
const TIMEOUT_MS = 10 * 60 * 1000;

const PF = process.env['ProgramFiles'] || 'C:\\Program Files';
const PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
const LAD = process.env.LOCALAPPDATA || '';
const BROWSERS = {
  edge: { name: 'Edge', paths: [`${PF86}\\Microsoft\\Edge\\Application\\msedge.exe`, `${PF}\\Microsoft\\Edge\\Application\\msedge.exe`] },
  chrome: { name: 'Chrome', paths: [`${PF}\\Google\\Chrome\\Application\\chrome.exe`, `${PF86}\\Google\\Chrome\\Application\\chrome.exe`, `${LAD}\\Google\\Chrome\\Application\\chrome.exe`] },
  brave: { name: 'Brave', paths: [`${PF}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`, `${LAD}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`] },
};

/** The browser to drive: the default one (`defaultExe`) if it's supported, else the first installed. */
function findBrowser(defaultExe = '') {
  const exeName = path.basename(defaultExe).toLowerCase();
  const isDefault = { 'msedge.exe': 'edge', 'chrome.exe': 'chrome', 'brave.exe': 'brave' }[exeName];
  if (isDefault && fs.existsSync(defaultExe)) return { key: isDefault, name: BROWSERS[isDefault].name, exe: defaultExe };
  for (const [key, { name, paths }] of Object.entries(BROWSERS)) {
    const exe = paths.find((p) => fs.existsSync(p));
    if (exe) return { key, name, exe };
  }
  return null;
}

const freePort = () => new Promise((resolve, reject) => {
  const srv = net.createServer();
  srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
  srv.on('error', reject);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(port, p) {
  const res = await fetch(`http://127.0.0.1:${port}${p}`);
  return res.json();
}

/** One-shot CDP call over a fresh websocket. */
function cdp(wsUrl, method, params = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => { ws.close(); reject(new Error(`${method} timed out`)); }, 8000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== 1) return;
      clearTimeout(timer);
      ws.close();
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('DevTools connection failed')); };
  });
}

const isChessHost = (h) => h === 'chess.com' || h.endsWith('.chess.com');

/** Is any chess.com tab in the login browser showing a signed-in page? */
async function signedInTab(port) {
  const pages = (await getJson(port, '/json/list')).filter((t) => t.type === 'page');
  for (const t of pages) {
    let host = '';
    try { host = new URL(t.url).hostname; } catch { continue; }
    if (!isChessHost(host) || !t.webSocketDebuggerUrl) continue;
    const r = await cdp(t.webSocketDebuggerUrl, 'Runtime.evaluate', {
      expression: "document.documentElement.classList.contains('user-logged-in')", returnByValue: true,
    }).catch(() => null);
    if (r?.result?.value === true) return true;
  }
  return false;
}

const SAME_SITE = { Strict: 'strict', Lax: 'lax', None: 'no_restriction' };

/**
 * Run the browser sign-in. `onStatus(text)` reports progress; resolves with the number of cookies
 * copied into `session`, or rejects with a readable error. `signal` (AbortSignal) cancels.
 */
async function signInWithBrowser({ session, profileDir, defaultExe, onStatus = () => {}, signal }) {
  const browser = findBrowser(defaultExe);
  if (!browser) throw new Error('Couldn’t find Edge, Chrome or Brave to sign in with.');
  fs.mkdirSync(profileDir, { recursive: true });
  const port = await freePort();

  onStatus(`Opening ${browser.name}…`);
  const child = spawn(browser.exe, [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', '--new-window',
    LOGIN_URL,
  ], { stdio: 'ignore' });
  let exited = false;
  child.on('exit', () => { exited = true; });
  child.on('error', () => { exited = true; }); // couldn't start at all

  let browserWs = null;
  const close = async () => {
    if (browserWs) await cdp(browserWs, 'Browser.close').catch(() => {});
    if (!exited) setTimeout(() => { if (!exited) child.kill(); }, 1500);
  };

  try {
    // Wait for DevTools to come up.
    for (let i = 0; i < 60 && !browserWs; i++) {
      if (exited) throw new Error(`${browser.name} closed before sign-in started.`);
      browserWs = await getJson(port, '/json/version').then((v) => v.webSocketDebuggerUrl).catch(() => null);
      if (!browserWs) await sleep(250);
    }
    if (!browserWs) throw new Error(`Couldn’t talk to ${browser.name}.`);

    onStatus(`Sign in to chess.com in the ${browser.name} window.`);
    const started = Date.now();
    while (true) {
      if (signal?.aborted) throw new Error('Sign-in cancelled.');
      if (exited) throw new Error(`The ${browser.name} window was closed before sign-in finished.`);
      if (Date.now() - started > TIMEOUT_MS) throw new Error('Sign-in timed out.');
      if (await signedInTab(port).catch(() => false)) break;
      await sleep(1200);
    }

    onStatus('Signed in. Bringing it over…');
    const copied = await copyCookies(browserWs, session);
    if (!copied) throw new Error('Signed in, but no chess.com cookies came across.');
    return copied;
  } finally {
    await close();
  }
}

/** Copy every chess.com cookie from the login browser into Rook's session. */
async function copyCookies(browserWs, session) {
  const { cookies } = await cdp(browserWs, 'Storage.getCookies');
  return putCookies(session, cookies.map((c) => ({ ...c, sameSite: SAME_SITE[c.sameSite] ?? 'unspecified' })));
}

/** Replace `session`'s chess.com cookies with these. Resolves with how many were set. */
async function putCookies(session, cookies) {
  // Cloudflare's bot cookies are tied to the other browser's fingerprint; Rook gets its own.
  const mine = cookies.filter((c) => isChessHost(c.domain.replace(/^\./, '')) && !/^(__cf_bm|cf_clearance|__cflb)$/.test(c.name));
  if (!mine.length) return 0;
  await signOut(session); // so a leftover signed-out cookie can't shadow a signed-in one
  let set = 0;
  for (const c of mine) {
    await session.cookies.set({
      url: `https://${c.domain.replace(/^\./, '')}${c.path || '/'}`,
      name: c.name,
      value: c.value,
      domain: c.domain.startsWith('.') ? c.domain : undefined,
      path: c.path,
      secure: c.secure,
      httpOnly: c.httpOnly,
      sameSite: c.sameSite === 'no_restriction' && !c.secure ? 'unspecified' : c.sameSite, // None requires Secure
      expirationDate: c.expires > 0 ? c.expires : undefined,
    }).then(() => { set++; }, () => {});
  }
  await session.cookies.flushStore();
  return set;
}

/** Remove chess.com cookies from Rook (signs out in Rook only). */
async function signOut(session) {
  const all = await session.cookies.get({});
  for (const c of all.filter((x) => isChessHost(x.domain.replace(/^\./, '')))) {
    const url = `https://${c.domain.replace(/^\./, '')}${c.path || '/'}`;
    await session.cookies.remove(url, c.name).catch(() => {});
  }
  await session.cookies.flushStore();
}

module.exports = { signInWithBrowser, signOut, findBrowser, putCookies, _test: { cdp, getJson, freePort, signedInTab, copyCookies } };
