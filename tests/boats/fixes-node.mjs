// Phase 14 boat fixes (node). node --import ./tests/zone/on-index.mjs tests/boats/fixes-node.mjs
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };

// B01: selling a used boat forgets her fault
{ const g = { used: { v: 1, seed: 1, bought: { bracken: 3 }, fault: { 5: 'bracken', 6: 'x' } } };
  Y.clearUsedFault(g, 5);
  ok(g.used.fault[5] === undefined && g.used.fault[6] === 'x', 'clearUsedFault removes only the sold boat\'s fault', g.used.fault);
  Y.clearUsedFault({}, 5); Y.clearUsedFault(null, 5); ok(true, 'clearUsedFault ignores a save with no used boats'); }
const yardSrc = readFileSync(new URL('../../shipyard.js', import.meta.url), 'utf8');
ok(/delete Y\.fleet\[i\];[^\n]*clearUsedFault\(state\.g, i\)/.test(yardSrc), 'sellBoat calls clearUsedFault');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
