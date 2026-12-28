// Makes git refuse commits and pushes in this folder unless they come from npm run release, or you ask for one with
// ROOK_RELEASE=yes. Only in this copy: hooks are not part of the repository.
const fs = require('fs');
const path = require('path');
const text = (what) => `#!/bin/sh
[ "$ROOK_RELEASE" = "yes" ] && exit 0
echo "Not ${what}: Rook goes to GitHub only when its owner says so. Use: npm run release" >&2
exit 1
`;
const dir = path.join(__dirname, '..', '.git', 'hooks');
for (const [name, what] of [['pre-commit', 'committed'], ['pre-push', 'pushed']]) {
  const file = path.join(dir, name);
  if (fs.existsSync(file) && !fs.readFileSync(file, 'utf8').includes('ROOK_RELEASE')) { console.log(`${name} exists already, left alone`); continue; }
  fs.writeFileSync(file, text(what), { mode: 0o755 });
}
console.log('Commits and pushes now need npm run release.');
