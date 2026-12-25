// Stockfish, for reviewing finished games. Downloaded once from its official release (pinned and checked),
// kept outside the app, and run as its own low-priority process. main.js never lets it run during a game.
const { app, net } = require('electron');
const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RELEASE = {
  tag: 'sf_19',
  ...(process.arch === 'arm64'
    ? { file: 'stockfish-windows-arm64-universal.zip', sha256: '8372ad3f0d7276deb2c70f801f541ec7db463219fc6d9c7592864e542aa4f401' }
    : { file: 'stockfish-windows-x86-64-universal.zip', sha256: '3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7' }),
};
const DIR = path.join(app.getPath('appData'), 'Rook-engine', RELEASE.tag); // shared by every profile
const TAR = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');

function findExe(dir = DIR) {
  if (!fs.existsSync(path.join(DIR, 'ready'))) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const f = findExe(p); if (f) return f; } else if (/^stockfish.*\.exe$/i.test(e.name)) return p;
  }
  return null;
}

/** Fetch and unpack the engine. onProgress(0..1) */
async function install(onProgress, signal) {
  const res = await net.fetch(`https://github.com/official-stockfish/Stockfish/releases/download/${RELEASE.tag}/${RELEASE.file}`, { signal });
  if (!res.ok) throw new Error(`Couldn’t download Stockfish (${res.status}).`);
  const total = Number(res.headers.get('content-length')) || 81e6;
  const chunks = [];
  let got = 0;
  for await (const c of res.body) { chunks.push(c); got += c.length; onProgress(Math.min(1, got / total)); }
  const zip = Buffer.concat(chunks);
  if (crypto.createHash('sha256').update(zip).digest('hex') !== RELEASE.sha256) throw new Error('The Stockfish download was damaged. Try again.');
  await fs.promises.rm(DIR, { recursive: true, force: true });
  await fs.promises.mkdir(DIR, { recursive: true });
  const file = path.join(DIR, RELEASE.file);
  await fs.promises.writeFile(file, zip);
  await new Promise((ok, no) => execFile(TAR, ['-xf', file, '-C', DIR], { windowsHide: true }, (e) => (e ? no(new Error('Couldn’t unpack Stockfish.')) : ok())));
  await fs.promises.rm(file);
  await fs.promises.writeFile(path.join(DIR, 'ready'), RELEASE.tag);
}

/** Start the engine: { evaluate(fen) -> { cp, mate, best, pv }, quit }. Scores are from White's side. */
async function start(exe) {
  const proc = spawn(exe, [], { windowsHide: true, cwd: path.dirname(exe) });
  try { os.setPriority(proc.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* fine at normal */ }
  let buffer = '';
  let onLine = () => {};
  let fail = () => {};
  proc.stdout.on('data', (d) => {
    buffer += d;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const l of lines) onLine(l);
  });
  const gone = () => fail(new Error('Stockfish stopped.'));
  proc.on('error', gone);
  proc.on('exit', gone);
  proc.stdin.on('error', gone);
  const say = (s) => proc.stdin.write(`${s}\n`);
  const until = (test, seen) => new Promise((ok, no) => {
    fail = no;
    if (proc.exitCode !== null || proc.killed) return gone();
    onLine = (l) => { seen?.(l); if (test(l)) ok(l); };
  });
  let wait = until((l) => l === 'uciok');
  say('uci');
  await wait;
  say(`setoption name Threads value ${Math.max(1, Math.min(6, Math.floor(os.cpus().length / 3)))}`);
  say('setoption name Hash value 128');
  wait = until((l) => l === 'readyok');
  say('isready');
  await wait;

  return {
    async evaluate(fen, nodes = 500000) {
      const black = fen.split(' ')[1] === 'b';
      const out = { cp: 0, mate: null, best: null, pv: [] };
      const done = until((l) => l.startsWith('bestmove'), (l) => {
        const m = l.match(/ score (cp|mate) (-?\d+)\b(?! \w*bound).* pv (.+)$/);
        if (!m) return;
        const v = Number(m[2]) * (black ? -1 : 1);
        out.cp = m[1] === 'cp' ? v : null;
        out.mate = m[1] === 'mate' ? v : null;
        out.pv = m[3].split(' ');
      });
      say(`position fen ${fen}`);
      say(`go nodes ${nodes}`);
      out.best = (await done).split(' ')[1];
      return out;
    },
    /** Also ends whatever evaluation is under way. */
    quit() { const end = fail; fail = () => {}; proc.kill(); end(new Error('Stopped.')); },
  };
}

module.exports = { findExe, install, start };
