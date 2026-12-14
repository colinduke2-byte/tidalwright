// Copies the game's files (game-files.js) from the repository into desktop/build/game for electron-builder.
// Run by `npm run stage` and before every build. The copy is exact: no bundling, no edits, so the desktop build runs the
// same code as the web link.
'use strict';
const fs = require('fs');
const path = require('path');
const { listGameFiles } = require('./game-files.js');

const REPO = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'build', 'game');

function stage() {
  if (path.basename(path.dirname(OUT)) !== 'build' || !OUT.startsWith(__dirname + path.sep)) throw new Error('unexpected output folder ' + OUT);
  fs.rmSync(OUT, { recursive: true, force: true });
  const files = listGameFiles(REPO);
  let bytes = 0;
  for (const rel of files) {
    const from = path.join(REPO, rel), to = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    bytes += fs.statSync(from).size;
  }
  if (!files.includes('index.html')) throw new Error('index.html missing from the staged game');
  return { files: files.length, bytes, out: OUT };
}

if (require.main === module) {
  const r = stage();
  console.log(`staged ${r.files} files, ${(r.bytes / 1e6).toFixed(1)} MB, into ${path.relative(REPO, r.out)}`);
}
module.exports = { stage, OUT };
