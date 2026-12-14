// Every input site reads the player's chosen key (controls-settings.js isAction / held), never an action's default key.
// Scans the game's modules and index.html for a quoted default key in a line that reads a key (e.code, a Set of held keys,
// a list of keys). A key a panel keeps for itself (its own tab keys, Space on its buttons) is marked `key-ok` on its line.
// node tests/ui/keys-lint.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { ACTIONS } from '../../controls-settings.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const defs = ACTIONS.map((a) => a.def);
const quoted = new RegExp(`['"\`](${defs.join('|')})['"\`]`);
// a line that reads a key: an event's code, a held-key set, a list of keys checked with includes or has, a variable c/k
// compared with a key, a key table entry, a touch button's key
const reads = /\bcode\b|\.has\(|\.includes\(|\b[ck]\s*[!=]==|data-k=|\bkey:\s*['"]|KEYS\b/;
let fails = 0; const bad = [];
const files = readdirSync(root).filter((f) => f.endsWith('.js') && f !== 'controls-settings.js').concat(['index.html']);
for (const f of files) {
  readFileSync(join(root, f), 'utf8').split('\n').forEach((line, i) => {
    if (quoted.test(line) && reads.test(line) && !line.includes('key-ok')) bad.push(`${f}:${i + 1}: ${line.trim().slice(0, 160)}`);
  });
}
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '\n  ' + info : '')); if (!cond) fails++; };
ok(`no module reads an action's default key directly (${files.length} files)`, bad.length === 0, bad.join('\n  '));
// the scan itself: it finds a raw read and lets a marked one through
const probe = (l) => quoted.test(l) && reads.test(l) && !l.includes('key-ok');
ok('the scan catches e.code === \'KeyE\', keys.has(\'KeyW\') and [\'KeyW\'].includes(e.code)', probe("if (e.code === 'KeyE') x();") && probe("k.has('KeyW')") && probe("['KeyW', 'KeyA'].includes(e.code)"));
ok('the scan lets key-ok lines and hint labels through', !probe("if (e.code === 'Digit4') tab(); // key-ok") && !probe("`${K('Space')} jump`"));
// every module still parses as a module (a key-ok marker put in the middle of a line once turned the rest of it into a comment)
const broken = [];
for (const f of files.concat(['controls-settings.js'])) {
  const src = readFileSync(join(root, f), 'utf8');
  const parts = f.endsWith('.html') ? [...src.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]) : [src];
  for (const code of parts) { const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: code, encoding: 'utf8' }); if (r.status !== 0) broken.push(`${f}: ${(r.stderr || '').split('\n').slice(0, 4).join(' ').slice(0, 200)}`); }
}
ok(`every module parses (${files.length + 1} files)`, broken.length === 0, broken.join('\n  '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
