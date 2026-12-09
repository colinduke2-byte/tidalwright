// node tests/birding/hide-list.mjs : the bird-photo HIDE list in birding.js names the spray and rain-ring objects spray.js really creates
// (a renamed or new effect object that the list misses would show up in the photo). Node only.
import { readFileSync } from 'node:fs';
const R = new URL('../../', import.meta.url).pathname;
const bird = readFileSync(R + 'birding.js', 'utf8'), spray = readFileSync(R + 'spray.js', 'utf8');
const hide = (bird.match(/const HIDE = \[([^\]]*)\]/) || [, ''])[1];
const made = [...spray.matchAll(/\.name = '(tw-[a-z-]+)'/g)].map((m) => m[1]);
let fails = 0;
const ok = (n, p, i = '') => { if (!p) fails++; console.log(`${p ? 'ok  ' : 'FAIL'} ${n}${i ? '  [' + i + ']' : ''}`); };
ok('birding.js has a HIDE list', hide.length > 0);
ok('spray.js names its effect objects', made.includes('tw-spray-fx') && made.includes('tw-rainrings-fx'), made.join(','));
for (const n of made) ok(`HIDE hides ${n}`, hide.includes(`'${n}'`));
process.exit(fails ? 1 : 0);
