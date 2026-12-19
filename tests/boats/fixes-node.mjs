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
  let threw = false; try { Y.clearUsedFault({}, 5); Y.clearUsedFault(null, 5); } catch (e) { threw = true; }
  ok(!threw, 'clearUsedFault ignores a save with no used boats'); }
// B02: a watch ignores the player's own menu keys, read from the bindings
{ const V = await import('../../voyage.js'), C = await import('../../controls-settings.js');
  ok(V.isMenuKey('KeyM') && V.isMenuKey('Escape') && V.isMenuKey('Tab') && V.isMenuKey('ShiftLeft'), 'default Map, Esc, Tab and Shift do not end a watch');
  ok(!V.isMenuKey('KeyE') && !V.isMenuKey('KeyW'), 'a helm key still ends a watch');
  const r = C.bindings.set('map', 'KeyN');
  ok(V.isMenuKey('KeyN') && !V.isMenuKey('KeyM'), 'after the Map key moves to N, N is exempt and M is not', r);
  C.bindings.reset('map'); ok(V.isMenuKey('KeyM'), 'resetting the key brings M back'); }
// B08: every dive platform level changes the lugger's reach; the bare boats keep their numbers
{ const lug = Y.tierOf('lugger'), slp = Y.tierOf('sloop');
  const r = [0, 1, 2, 3].map((lv) => Y.boardReachFor(lug, lv));
  ok(r[0] === 7 && r[1] > r[0] && r[2] > r[1] && r[3] > r[2], 'lugger: each platform level reaches further than the last', r);
  ok(Y.boardReachFor(slp, 0) === undefined && [1, 2, 3].map((lv) => Y.boardReachFor(slp, lv)).join() === '5.5,7,8.5', 'sloop: 3.5 m bare, then 5.5, 7 and 8.5 m'); }
// B09: lookout range and crane lift follow the boat's length, not her place in the list
{ const t = (id) => Y.tierOf(id), L = Y.lookoutRange, C = Y.craneKgFor;
  ok(L(t('sloop')) === 300 && C(t('sloop')) === 400, 'the sloop keeps 300 m and 400 kg');
  ok(L(t('dinghy')) < L(t('sloop')) && L(t('skiff')) < L(t('sloop')), 'the dinghy and the skiff no longer see further than the sloop', [L(t('dinghy')), L(t('skiff'))]);
  ok(L(t('fjordboat')) < L(t('schooner')) && L(t('fjordboat'), 0) < 600, 'the fjord boat (tier 15) does not see 1,200 m', L(t('fjordboat')));
  ok(Y.TIERS.every((T, i) => i === 0 || (T.lengthM > Y.TIERS[0].lengthM ? L(i) >= L(0) : true)), 'no boat longer than the sloop sees less than she does');
  ok(Y.TIERS.every((T, i) => C(i) >= 400 * (1 + 0.5 * i)), 'no boat lifts less than she did before (Colin: no boat a player owns gets weaker)');
  ok(Y.TIERS.every((T, i) => C(i) >= Math.round(400 * (1 + 0.25 * (Math.min(24, T.lengthM) - 7)) / 10) * 10), 'every boat lifts at least what her length gives');
  ok(L(t('cutter'), 2) > L(t('cutter'), 1) && L(t('cutter'), 1) > L(t('cutter'), 0), 'a crow\'s nest sees further, and a better one further still'); }
// B10, B12, B13: every boat has a fleet group, a cask size and a heel row
{ const M = await import('../../modes.js'), H = await import('../../heel.js');
  const src = readFileSync(new URL('../../achievements.js', import.meta.url), 'utf8');
  const m = /fleetGroups: \[([^\]]*)\]/.exec(src), list = m ? m[1].replace(/\/\/.*$/gm, '').match(/'(\w+)'/g).map((q) => q.slice(1, -1)) : [];
  ok(list.length === Y.TIERS.length, 'achievement #6: a fleet group for every boat', [list.length, Y.TIERS.length]);
  ok(list[Y.tierOf('outrigger')] === 'multi' && list[Y.tierOf('fjordboat')] === 'open', 'the outrigger counts as a multihull and the fjord boat as an open boat');
  const none = Y.TIERS.filter((T) => M.SURVIVAL.caskLitres[T.id] === undefined).map((T) => T.id);
  ok(none.length === 0, 'survival: every boat has a cask size', none);
  ok(M.litresFor('outrigger') !== 20 && M.litresFor('fjordboat') !== 20, 'survival: the outrigger and the fjord boat have their own casks', [M.litresFor('outrigger'), M.litresFor('fjordboat')]);
  const noHeel = Y.TIERS.filter((T) => !H.HEEL_TABLE[T.id]).map((T) => T.id);
  ok(noHeel.length === 0, 'every boat has a heel row', noHeel);
  ok(H.HEEL_TABLE.outrigger[0] < H.HEEL_TABLE.default[0], 'the outrigger is drawn leaning less than a monohull'); }
const yardSrc = readFileSync(new URL('../../shipyard.js', import.meta.url), 'utf8');
ok(/delete Y\.fleet\[i\];[^\n]*clearUsedFault\(state\.g, i\)/.test(yardSrc), 'sellBoat calls clearUsedFault');
const rowSrc = readFileSync(new URL('../../rowing.js', import.meta.url), 'utf8');
ok(/hint\(K\) \{ if \(!S\.out && !ROW_TIERS\[rowTier\(boat\)\]\.pairs\) return ''/.test(rowSrc), 'B06: the O sweeps hint is empty on a boat with no sweeps');
const brigSrc = readFileSync(new URL('../../brig.js', import.meta.url), 'utf8');
ok(!/needs wind, or a tow/.test(brigSrc), 'B05: the brigantine does not promise a tow');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
