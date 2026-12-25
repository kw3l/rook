// Sign in through your everyday Firefox. Rook opens chess.com's login page there (or, if you're
// already signed in, skips that), then reads chess.com's cookies from Firefox's cookie store.
// Only runs when you say so. Firefox keeps every site's cookies in one file, so a copy of the whole file
// exists for a moment; only chess.com's rows are read from it, and it's deleted straight after.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const TMP = 'rook-cookies-';
const TIMEOUT_MS = 10 * 60 * 1000;
const FIREFOX_DIR = path.join(process.env.APPDATA || '', 'Mozilla', 'Firefox');
const SAME_SITE = { 0: 'no_restriction', 1: 'lax', 2: 'strict' };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The profile Firefox opens by default: [Install…] Default= in profiles.ini, else the one marked Default=1. */
function findProfile(root = FIREFOX_DIR) {
  let ini;
  try { ini = fs.readFileSync(path.join(root, 'profiles.ini'), 'utf8'); } catch { return null; }
  const sections = ini.split(/^(?=\[)/m).map((s) => ({
    name: s.match(/^\[(.*?)\]/)?.[1] ?? '',
    get: (k) => s.match(new RegExp(`^${k}=(.*?)\\r?$`, 'm'))?.[1],
  }));
  const install = sections.find((s) => s.name.startsWith('Install') && s.get('Default'))?.get('Default');
  const marked = sections.find((s) => s.name.startsWith('Profile') && s.get('Default') === '1')?.get('Path');
  const p = install ?? marked;
  if (!p) return null;
  const dir = path.isAbsolute(p) ? p : path.join(root, p);
  return fs.existsSync(dir) ? dir : null;
}

/** chess.com's cookies from a Firefox profile. Firefox locks the file while running, so read a short-lived copy. */
function readCookies(profile) {
  const src = path.join(profile, 'cookies.sqlite');
  if (!fs.existsSync(src)) return [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), TMP));
  let db;
  try {
    const copy = path.join(tmp, 'c.sqlite');
    fs.copyFileSync(src, copy);
    // The newest cookies are still in the write-ahead log.
    if (fs.existsSync(`${src}-wal`)) fs.copyFileSync(`${src}-wal`, `${copy}-wal`);
    db = new DatabaseSync(copy);
    const now = Date.now() / 1000;
    return db.prepare(`SELECT name, value, host, path, expiry, isSecure, isHttpOnly, sameSite FROM moz_cookies
      WHERE originAttributes = '' AND (host = 'chess.com' OR host LIKE '%.chess.com') ORDER BY host, path, name`).all()
      .map((c) => ({
        name: c.name,
        value: c.value,
        domain: c.host,
        path: c.path,
        secure: Boolean(c.isSecure),
        httpOnly: Boolean(c.isHttpOnly),
        sameSite: SAME_SITE[c.sameSite] ?? 'unspecified',
        expires: c.expiry > 1e11 ? c.expiry / 1000 : c.expiry, // newer Firefox stores milliseconds
      }))
      .filter((c) => c.expires > now);
  } finally {
    db?.close();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 60 });
  }
}

/** Remove any copy a crash or a virus scanner kept from being deleted. */
function tidy() {
  try {
    for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith(TMP)) fs.rmSync(path.join(os.tmpdir(), f), { recursive: true, force: true, maxRetries: 3, retryDelay: 60 });
  } catch { /* next start gets it */ }
}

/** Changes whenever Firefox writes a cookie. */
const stamp = (profile) => ['cookies.sqlite', 'cookies.sqlite-wal'].map((f) => { try { const s = fs.statSync(path.join(profile, f)); return `${s.mtimeMs}/${s.size}`; } catch { return ''; } }).join();

/**
 * Resolves with signed-in chess.com cookies. `verify(cookies)` asks chess.com whether they work;
 * `openLogin()` opens the login page in Firefox.
 */
async function getFirefoxCookies({ verify, openLogin, onStatus = () => {}, signal, profile = findProfile(), pollMs = 1500 }) {
  if (!profile) throw new Error('Couldn’t find your Firefox profile.');
  const started = Date.now();
  let last = null;
  let cookies = [];
  let seen = null;
  let opened = false;
  onStatus('Checking Firefox for your chess.com sign-in…');
  while (true) {
    if (signal?.aborted) throw new Error('Sign-in cancelled.');
    if (Date.now() - started > TIMEOUT_MS) throw new Error('Sign-in timed out.');
    const now = stamp(profile);
    if (now !== seen) try { cookies = readCookies(profile); seen = now; } catch { /* caught mid-write; next round gets it */ }
    const print = JSON.stringify(cookies.map((c) => [c.domain, c.path, c.name, c.value]));
    if (cookies.length && print !== last) {
      const ok = await verify(cookies).catch(() => null);
      if (signal?.aborted) throw new Error('Sign-in cancelled.');
      if (ok) return cookies;
      if (ok === false) last = print;
      else await sleep(pollMs * 3); // couldn't ask chess.com; ease off, then try again
    }
    if (!opened) {
      opened = true;
      await openLogin();
      onStatus('Sign in to chess.com in Firefox. Rook will pick it up.');
    }
    await sleep(pollMs);
  }
}

module.exports = { tidy, getFirefoxCookies, findProfile, readCookies };
