// Which files of the repository make up the game that the desktop app ships (docs/DESKTOP.md).
// The web game has no build step, so the desktop build copies these files as they are; nothing is bundled or changed.
// Used by stage.js (copies them into desktop/build/game) and by tests/desktop/check.mjs (checks that every import and
// fetch in the shipped files finds a shipped file). Anything not listed here (tests/, docs/, p8shots/, the Python
// publish script, the desktop folder itself) stays out of the Steam build.
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT_FILES = ['index.html', 'voyage-polars.json', 'regions/loader.js', 'regions/dispose.js', 'regions/home-hide.js', 'regions/near.js'];   // plus the region loader's own modules   // the page, and the passage table voyage.js imports
const ROOT_EXT = ['.js'];                                   // every game module at the top level
const DIRS = ['islands', 'islands-extra', 'species', 'vendor', 'sounds', 'regions/home', 'regions/test', 'regions/open', 'regions/coral', 'regions/north'];   // copied whole, minus the skipped files below
// (regions/: the region packages region.js imports; regions/modules.js is the tests' module table, data only, and stays out)
const SKIP = (name) => name.endsWith('.md') || name.startsWith('.');        // folder READMEs and dot files stay out

// Returns the shipped files as paths relative to the repository root, with forward slashes, sorted.
function listGameFiles(repoRoot) {
  const out = [];
  for (const f of ROOT_FILES) if (fs.existsSync(path.join(repoRoot, f))) out.push(f);
  for (const ent of fs.readdirSync(repoRoot, { withFileTypes: true })) {
    if (ent.isFile() && ROOT_EXT.includes(path.extname(ent.name)) && !SKIP(ent.name)) out.push(ent.name);
  }
  const walk = (rel) => {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) return;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (SKIP(ent.name)) continue;
      const r = rel + '/' + ent.name;
      if (ent.isDirectory()) walk(r);
      else if (ent.isFile()) out.push(r);
    }
  };
  for (const d of DIRS) walk(d);
  return [...new Set(out)].sort();
}

module.exports = { listGameFiles, ROOT_FILES, DIRS };
