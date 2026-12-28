// Publishes Rook, and is the only thing that does: nothing is committed or released until you run this and type the word.
//   npm run release            shows what would go out, asks for the version, builds, commits, pushes and publishes
//   npm run release -- --dry   the same up to and including the build, and then puts everything back
// What people read about the release is in NEXT.md. Git hooks (npm run guard) refuse commits and pushes made any other way.
const { execFileSync, spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');

const ROOT = path.join(__dirname, '..'), dry = process.argv.includes('--dry');
process.chdir(ROOT);
const env = { ...process.env, ROOK_RELEASE: 'yes' };
const out = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', env }).trim();
const run = (cmd, ...args) => { const r = cmd === 'npm' ? spawnSync(['npm', ...args].join(' '), { stdio: 'inherit', env, shell: true }) : spawnSync(cmd, args, { stdio: 'inherit', env }); if (r.status !== 0) throw new Error(`${cmd} ${args[0]} did not finish`); };
const say = (s = '') => console.log(s);
const KEEP = ['package.json', 'package-lock.json', 'NEXT.md'];

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const before = Object.fromEntries(KEEP.map((f) => [f, fs.existsSync(f) ? fs.readFileSync(f) : null]));
  const putBack = () => { for (const [f, d] of Object.entries(before)) if (d) fs.writeFileSync(f, d); };
  let committed = false;
  // However it stops before the commit, also by closing the window at a question: the version goes back to what it was.
  process.on('exit', () => { if (!committed) putBack(); });
  for (const s of ['SIGINT', 'SIGHUP', 'SIGTERM']) process.on(s, () => process.exit(1));
  rl.on('SIGINT', () => process.exit(1));
  try {
    if (out('git', 'branch', '--show-current') !== 'main') throw new Error('This folder is not on the main branch');
    out('git', 'fetch', '--quiet', '--tags', 'origin');
    if (Number(out('git', 'rev-list', '--count', 'HEAD..origin/main'))) throw new Error('GitHub has changes this folder does not have yet. Pull them first');
    const now = JSON.parse(before['package.json']).version, [a, b, c] = now.split('.').map(Number);
    const notes = (before['NEXT.md']?.toString() ?? '').replace(/<!--[\s\S]*?-->/g, '').trim();
    say(`\n  Rook ${now} is out.\n`);
    say(out('git', 'status', '--short') || '  No changed files.');
    say(`\n${notes || '  NEXT.md is empty: write there what is new.'}\n`);
    if (!notes) return;

    const answer = (await rl.question(`  Version (Enter for ${a}.${b + 1}.0, or for example ${a}.${b}.${c + 1}): `)).trim() || `${a}.${b + 1}.0`;
    if (!/^\d+\.\d+\.\d+$/.test(answer)) throw new Error('That is not a version');
    const newer = answer.split('.').map(Number).reduce((r, v, i) => r || v - [a, b, c][i], 0) > 0;
    if (!newer || out('git', 'tag', '-l', `v${answer}`)) throw new Error(`${answer} is not newer than ${now}`);
    const title = notes.split('\n').find((l) => l.trim()).replace(/[*#]/g, '').trim().split(/(?<=[.!?])\s/)[0].replace(/[.:]$/, '');

    say('\n  Checking and building. This takes a minute.');
    for (const f of fs.readdirSync('src', { recursive: true }).map((f) => path.join('src', f)).filter((f) => f.endsWith('.js') && !f.includes('vendor') && !f.endsWith('stage.js'))) out(process.execPath, '--check', f);
    run('npm', 'version', answer, '--no-git-tag-version');
    run('npm', 'run', 'dist');
    const exe = `dist/Rook-Setup-${answer}.exe`, files = [exe, `${exe}.blockmap`, 'dist/latest.yml'];
    const hash = crypto.createHash('sha512').update(fs.readFileSync(exe)).digest('base64');
    if (!fs.readFileSync('dist/latest.yml', 'utf8').includes(hash)) throw new Error('The installer and latest.yml do not belong together');
    if (dry) { putBack(); say(`\n  Trial only: ${exe} is built, nothing was committed or published.`); return; }

    say(`\n  Ready: Rook ${answer}, "${title}"`);
    if ((await rl.question('  Type release to put it on GitHub, or press Enter to stop: ')).trim().toLowerCase() !== 'release') { putBack(); say('  Stopped. Nothing was committed or published.'); return; }

    fs.writeFileSync('NEXT.md', '<!-- What is new since the last release. npm run release publishes this text. -->\n');
    fs.writeFileSync('dist/notes.md', `${notes}\n`);
    out('git', 'add', '-A');
    out('git', 'commit', '-m', `Rook ${answer}: ${title}${process.env.ROOK_TRAILER ? `\n\n${process.env.ROOK_TRAILER}` : ''}`);
    committed = true;
    run('git', 'push', 'origin', 'main');
    run('gh', 'release', 'create', `v${answer}`, ...files, '--title', `Rook ${answer}`, '--notes-file', 'dist/notes.md');
    say('\n  Checking what people will download.');
    const got = Buffer.from(await (await fetch(`https://github.com/kw3l/rook/releases/download/v${answer}/Rook-Setup-${answer}.exe`)).arrayBuffer());
    if (crypto.createHash('sha512').update(got).digest('base64') !== hash) throw new Error('The public file differs from the one built here');
    await require('./users').extend().catch((err) => say(`\n  The counter could not be extended (${err.message.split('\n')[0]}). Try later: npm run users -- --extend`));
    say(`\n  Rook ${answer} is out: https://github.com/kw3l/rook/releases/tag/v${answer}`);
  } catch (err) {
    if (!committed) putBack();
    say(`\n  ${err.message}.${committed ? ' The commit is made; look at GitHub before trying again.' : ' Nothing was committed or published.'}`);
    process.exitCode = 1;
  } finally { rl.close(); }
}
main();
