// How many people use Rook.
//   npm run users              downloads, and the people of today, this month and the last two weeks
//   npm run users -- --extend  makes the files for the days ahead (npm run release does this by itself)
// Rook fetches one small file for each day and month it's used (src/count.js), and GitHub counts how often.
// The files hang on a release of their own called Counter, marked as a pre-release so nobody is offered it as an update.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = 'kw3l/rook', DAYS = 120, MONTHS = 6, AT_ONCE = 30;
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e8 }).trim();
const list = (url) => JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/${url}`)).flat();
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (n, from = new Date()) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n);

/** Every day and month there should be a file for. A day early, for places where it's tomorrow already. */
function ahead(now = new Date()) {
  const days = Array.from({ length: DAYS + 2 }, (_, i) => dayOf(plus(i - 1, now)));
  const months = Array.from({ length: MONTHS }, (_, i) => dayOf(new Date(now.getFullYear(), now.getMonth() + i, 1)).slice(0, 7));
  return [...new Set([...months, ...days])];
}

function read() {
  const all = list('releases?per_page=100'), box = all.find((r) => r.tag_name === 'counter');
  const files = box ? list(`releases/${box.id}/assets?per_page=100`) : [];
  return { box, counts: new Map(files.map((f) => [f.name.replace('.txt', ''), f.download_count])),
    downloads: all.filter((r) => r !== box).map((r) => ({ version: r.tag_name.slice(1), n: r.assets.filter((a) => a.name.endsWith('.exe')).reduce((s, a) => s + a.download_count, 0) })) };
}

/** Makes the files that are missing, slowly enough for GitHub. */
async function extend(say = console.log) {
  const { box, counts } = read();
  if (!box) gh('release', 'create', 'counter', '-R', REPO, '--prerelease', '--latest=false', '--title', 'Counter', '--notes', 'Not a version of Rook. Rook fetches one of these empty files on a day it’s used, so GitHub’s download count shows how many people use it. No ID, no name. You can switch it off under Settings, App.');
  const missing = ahead().filter((n) => !counts.has(n));
  if (!missing.length) return 0;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rook-counter-'));
  try {
    const files = missing.map((n) => { const f = path.join(dir, `${n}.txt`); fs.writeFileSync(f, 'Rook\n'); return f; });
    for (let i = 0; i < files.length; i += AT_ONCE) {
      if (i) await new Promise((r) => setTimeout(r, 25e3));
      say(`  Counter: ${Math.min(i + AT_ONCE, files.length)} of ${files.length} days and months`);
      gh('release', 'upload', 'counter', '-R', REPO, '--clobber', ...files.slice(i, i + AT_ONCE));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  return missing.length;
}

/** The numbers as text. */
function report({ box, counts, downloads }, now = new Date()) {
  const out = [], total = downloads.reduce((s, d) => s + d.n, 0), row = (name, v) => out.push(`  ${name.padEnd(14)}${v}`);
  out.push('', `  Rook, ${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, '');
  row('Downloads', `${total} installers`);
  for (const d of downloads.filter((d) => d.n).slice(0, 6)) row('', `${String(d.n).padStart(5)}  ${d.version}`);
  out.push('');
  if (!box) return [...out, '  People who use it are counted from the next release on.', ''].join('\n');
  const of = (n) => counts.get(n) ?? 0, days = Array.from({ length: 14 }, (_, i) => dayOf(plus(i - 13, now))), most = Math.max(1, ...days.map(of));
  const month = dayOf(now).slice(0, 7), before = dayOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  row('Today', `${of(days[13])} people so far`);
  row('Yesterday', of(days[12]));
  row('This month', `${of(month)} people${counts.has(before) ? `, last month ${of(before)}` : ''}`);
  out.push('');
  for (const d of days) if (counts.has(d)) row(new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }), `${'█'.repeat(Math.round(of(d) / most * 40)) || '·'} ${of(d)}`);
  const end = [...counts.keys()].filter((n) => n.length === 10).sort().at(-1), left = Math.round((new Date(`${end}T12:00`) - now) / 864e5);
  if (left < 30) out.push('', `  The counter runs out in ${Math.max(0, left)} days. Release a new version, or run: npm run users -- --extend`);
  return [...out, ''].join('\n');
}

module.exports = { ahead, extend, report };
if (require.main === module) {
  (async () => {
    if (process.argv.includes('--extend')) console.log(`  ${await extend()} files added.`);
    console.log(report(read()));
  })().catch((err) => { console.log(`\n  Couldn’t read the numbers: ${(err.stderr || err.message).toString().split('\n')[0]}\n`); process.exitCode = 1; });
}
