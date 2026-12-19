// Phase 14 (B2-08): the yard shows only the slots parts can fill. No browser.
//   node --import ./tests/zone/on-index.mjs tests/yard/slotshown-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) fails++; };
const fit = (t, kd) => Y.UP_KEYS.filter((k) => Y.KIND_OF[k] === kd && Y.partFits(t, k)).length;
const bad = [];
for (let t = 0; t < Y.TIERS.length; t++) for (const kd of Y.SLOT_KINDS) {
  const s = Y.slotShown(t, kd), want = Math.min(Y.slotCap(t, kd), fit(t, kd));
  if (s !== want || s > Y.slotCap(t, kd)) bad.push(`${Y.TIERS[t].id} ${kd} ${s} want ${want}`);
}
ok('each kind shows min(her slots, the parts of that kind made for her)', !bad.length, bad.join('; '));
const bq = Y.tierOf('barque'), tot = (f) => Y.SLOT_KINDS.reduce((a, kd) => a + f(bq, kd), 0);
ok('the barque shows fewer slots than she has, and every shown slot can be filled', tot(Y.slotShown) < tot(Y.slotCap) && tot(Y.slotShown) === Y.SLOT_KINDS.reduce((a, kd) => a + Math.min(Y.slotCap(bq, kd), fit(bq, kd)), 0), `${tot(Y.slotShown)} of ${tot(Y.slotCap)}`);
// fitting every part that fits her fills every shown slot exactly, and nothing about fitting changed (slotUse keeps cap and free)
{
  const rec = Y.cleanYard ? Y.cleanYard({ tier: bq, owned: [0, bq] }) : null;
  if (rec) {
    const b = rec.fleet[bq], taken = {};
    for (const k of Y.UP_KEYS) if (Y.partFits(bq, k) && (taken[Y.KIND_OF[k]] | 0) < Y.slotCap(bq, Y.KIND_OF[k])) { b.up[k] = 1; taken[Y.KIND_OF[k]] = (taken[Y.KIND_OF[k]] | 0) + 1; }
    const u = Y.slotUse(rec, bq);
    ok('with every part that fits fitted, each shown kind is full', Y.SLOT_KINDS.every((kd) => u[kd].used === u[kd].shown), Y.SLOT_KINDS.map((kd) => `${kd} ${u[kd].used}/${u[kd].shown}`).join(', '));
    ok('the real slots and free count are unchanged (fitting reads slotCap)', Y.SLOT_KINDS.every((kd) => u[kd].cap === Y.slotCap(bq, kd) && u[kd].free === Math.max(0, u[kd].cap - u[kd].used)));
  } else ok('cleanYard is exported', false);
}
// a new part of a kind appears at once (the cap is read from the parts list)
{
  const kd = 'cabin', before = Y.slotShown(bq, kd);
  if (before < Y.slotCap(bq, kd)) {
    const k = Y.UP_KEYS.find((x) => Y.KIND_OF[x] === kd && Y.partFits(bq, x));
    Y.UP_KEYS.push('zz-test'); Y.KIND_OF['zz-test'] = kd; Y.UPGRADES['zz-test'] = Y.UPGRADES[k];
    const P = Y.RIG && Y.RIG[bq] && Y.RIG[bq].parts; const had = Array.isArray(P); if (had) P.push('zz-test');
    const after = Y.slotShown(bq, kd);
    Y.UP_KEYS.pop(); delete Y.KIND_OF['zz-test']; delete Y.UPGRADES['zz-test']; if (had) P.pop();
    ok('a new cabin part made for the barque adds a shown cabin slot', after === before + 1, `${before} -> ${after}`);
  }
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
