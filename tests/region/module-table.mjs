// Lint: regions/modules.js sorts every module the page loads into generic, home-bound or global (Phase 11, task 1.2).
//   node --import ./tests/zone/on-index.mjs tests/region/module-table.mjs      (node only)
// Fails when a runtime module is missing from the table, an entry names a file that does not exist, a class is unknown, or the
// list of modules that read the Key's anchors (world.dock, hut ...) is out of date.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES, KEY_ANCHOR_READERS, CLASSES } from '../../regions/modules.js';
import { ROOT, runtimeModules } from './graph.mjs';

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const lookup = (f) => MODULES[f] || (f.startsWith('species/') ? MODULES['species/*'] : undefined);

const { files } = runtimeModules();
const rt = [...files].filter((f) => f.endsWith('.js'));
const missing = rt.filter((f) => !lookup(f));
ok(`every runtime module is in the table (${rt.length} modules)`, !missing.length, `missing: ${missing.join(', ')}`);

const badClass = Object.entries(MODULES).filter(([, v]) => !CLASSES.includes(v[0])).map(([k]) => k);
ok('every entry has a known class', !badClass.length, badClass.join(', '));

const gone = Object.keys(MODULES).filter((f) => !f.endsWith('/*') && !existsSync(join(ROOT, f)));
ok('every entry is a file that exists', !gone.length, gone.join(', '));
ok('species/* covers a folder that exists', existsSync(join(ROOT, 'species')));

const counts = { generic: 0, 'home-bound': 0, global: 0 };
for (const f of rt) counts[lookup(f)[0]]++;
console.log(`counts over the ${rt.length} runtime modules: generic ${counts.generic}, home-bound ${counts['home-bound']}, global ${counts.global}`);

// Key anchors: a module that reads world.dock, dockDeck, hut, fire, palms, boxes or reef holds the Key's local coordinates.
const KEYRE = /\bworld\.(dock|dockDeck|hut|fire|palms|boxes|reef)\b/;
const readers = rt.filter((f) => KEYRE.test(readFileSync(join(ROOT, f), 'utf8'))).sort();
const listed = [...KEY_ANCHOR_READERS].sort();
ok('KEY_ANCHOR_READERS matches the modules that read the Key anchors (' + readers.length + ')', readers.join() === listed.join(),
  `found only: ${readers.filter((f) => !listed.includes(f)).join(', ')}; listed only: ${listed.filter((f) => !readers.includes(f)).join(', ')}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
