// Who imports atlas.js (Phase 11, task 1.2): lists every runtime module that imports it, by class, and fails when one is
// neither generic, home-bound nor a named global exception. Task 2.5 moves the generic ones to region.js; when it has, the
// generic list below should shrink to what still needs it and this test is the proof.
//   node --import ./tests/zone/on-index.mjs tests/region/atlas-imports.mjs     (node only)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT, runtimeModules } from './graph.mjs';

// Globals that read atlas.js on purpose: ids and names for tallies and choices, saved by id (see the table notes). The region
// files themselves joined the page with the region gate (task 2.2): region.js (inShape for zoneAt) and the home package, which
// wraps the atlas arrays by design.
const GLOBAL_EXCEPTIONS = new Set(['journal.js', 'achievements.js', 'ownership.js', 'region.js', 'regions/home/region.js']);
const ATLAS = /import\s*\{[^}]*\}\s*from\s*['"](?:\.\/|(?:\.\.\/)+)atlas\.js['"]|import\s[^;]*['"](?:\.\/|(?:\.\.\/)+)atlas\.js['"]/;

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };

const { files, deps } = runtimeModules();
const importers = [...files].filter((f) => deps.get(f).includes('atlas.js') && ATLAS.test(readFileSync(join(ROOT, f), 'utf8'))).sort();
const by = { generic: [], 'home-bound': [], global: [] };
for (const f of importers) by[MODULES[f]?.[0] ?? 'global'].push(f);
console.log(`${importers.length} runtime modules import atlas.js`);
for (const c of Object.keys(by)) console.log(`  ${c} (${by[c].length}): ${by[c].join(' ')}`);

ok('the graph and the text scan agree on the importers', importers.length === [...files].filter((f) => deps.get(f).includes('atlas.js')).length);
ok('atlas.js itself is a runtime module and is in the table', files.has('atlas.js') && !!MODULES['atlas.js']);
const unsorted = importers.filter((f) => !MODULES[f]);
ok('every importer is in the table', !unsorted.length, unsorted.join(', '));
const stray = by.global.filter((f) => !GLOBAL_EXCEPTIONS.has(f));
ok('a global module imports atlas.js only as a named exception', !stray.length, stray.join(', '));
const idle = [...GLOBAL_EXCEPTIONS].filter((f) => !importers.includes(f));
ok('every named exception still imports atlas.js', !idle.length, idle.join(', '));
ok('the importer count is the audited one (58: 56 in task 1.2, plus region.js and regions/home/region.js in 2.2)', importers.length === 58, `now ${importers.length}: audit the new importer and update regions/modules.js and this number`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
