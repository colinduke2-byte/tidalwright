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
// B02: a watch ignores the player's own menu keys, read from the bindings
{ const V = await import('../../voyage.js'), C = await import('../../controls-settings.js');
  ok(V.isMenuKey('KeyM') && V.isMenuKey('Escape') && V.isMenuKey('Tab') && V.isMenuKey('ShiftLeft'), 'default Map, Esc, Tab and Shift do not end a watch');
  ok(!V.isMenuKey('KeyE') && !V.isMenuKey('KeyW'), 'a helm key still ends a watch');
  const r = C.bindings.set('map', 'KeyN');
  ok(V.isMenuKey('KeyN') && !V.isMenuKey('KeyM'), 'after the Map key moves to N, N is exempt and M is not', r);
  C.bindings.reset('map'); ok(V.isMenuKey('KeyM'), 'resetting the key brings M back'); }
const yardSrc = readFileSync(new URL('../../shipyard.js', import.meta.url), 'utf8');
ok(/delete Y\.fleet\[i\];[^\n]*clearUsedFault\(state\.g, i\)/.test(yardSrc), 'sellBoat calls clearUsedFault');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
