// Every boat's record survives the string a host sends to a guest (encodeYard / decodeYard), tier 10 and up included,
// and so does every part at every level, the rare parts (rareparts.js: one more level of a part, one CODE character) among them.
// Run: node --import ./tests/zone/on-index.mjs tests/yard/code-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Y = await import('../../shipyard.js');
const RP = await import('../../rareparts.js');
let bad = 0;
const fail = (...m) => { bad++; console.log('FAIL', ...m); };
for (let t = 0; t < Y.TIERS.length; t++) { const y = { tier: t, up: {}, look: {}, name: 'X' }; const b = Y.decodeYard(Y.encodeYard(y, 1)); if (!b || b.tier !== t) fail('tier', t, Y.encodeYard(y, 1)); }
console.log(bad ? `${bad} FAILED` : `every tier 0-${Y.TIERS.length - 1} round-trips`);
// every level of every part, on a boat it fits (a level of 36 or more would not fit one CODE character)
let n = 0;
for (const k of Y.UP_KEYS) {
  const L = Y.UPGRADES[k].levels.length;
  if (L > 35) fail(k, 'has', L, 'levels: more than one CODE character');
  for (let lv = 1; lv <= L; lv++) {
    const t = Y.TIERS.findIndex((T, i) => Y.partFits(i, k) && RP.rareFits(T.id, k, lv)); if (t < 0) { fail(k, lv, 'fits no boat'); continue; }
    const y = { tier: t, up: { [k]: lv }, look: {}, name: 'Rare one' }, s = Y.encodeYard(y, 2), b = Y.decodeYard(s);
    if (!b || b.tier !== t || (b.up[k] | 0) !== lv || b.name !== 'Rare one' || b.cloth !== 2) fail('part', k, 'level', lv, 'on', Y.TIERS[t].id, s, JSON.stringify(b && b.up));
    n++;
  }
}
// a boat with every rare part she can carry at once, and the string length cap
for (let t = 0; t < Y.TIERS.length; t++) {
  const up = {}; for (const R of RP.RARE) if (Y.partFits(t, R.key) && R.fits.includes(Y.TIERS[t].id)) up[R.key] = R.lv;
  for (const k of Y.UP_KEYS) if (!up[k] && Y.partFits(t, k)) up[k] = Y.UPGRADES[k].levels.filter((q) => !q.rare).length;
  const y = { tier: t, up, look: {}, name: 'Sixteen letters!'.slice(0, 16) }, s = Y.encodeYard(y, 3), b = Y.decodeYard(s);
  if (!b) { fail('full boat', Y.TIERS[t].id, 'does not decode', s.length, s); continue; }
  for (const k of Object.keys(up)) if ((b.up[k] | 0) !== up[k]) fail('full boat', Y.TIERS[t].id, k, up[k], '->', b.up[k]);
}
// the rare levels are where rareparts.js says, each after the levels for sale, never for sale, one per rare part
for (const R of RP.RARE) {
  const Lv = Y.UPGRADES[R.key].levels[R.lv - 1];
  if (!Lv || Lv.rid !== R.rid || !Lv.rare || !Lv.alt) fail('rare level', R.rid, R.lv);
  if (Y.UPGRADES[R.key].levels.slice(R.lv).some((q) => !q.rare)) fail('a level for sale after', R.rid);
}
console.log(bad ? `${bad} FAILED` : `${n} part levels and ${RP.RARE.length} rare parts round-trip; every boat with all she can carry decodes`);
if (bad) process.exit(1);
