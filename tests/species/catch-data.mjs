// Species catch data: the fixes from the Phase 6 fishing-behaviour check notes, and the crater lake fish staying lake-only (data level).
//   node --import ./tests/zone/on-index.mjs tests/species/catch-data.mjs
// Pure data: no browser, no network.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const R = await import(pathToFileURL(ROOT + 'fishrig.js').href);
const { default: DATA } = await import(pathToFileURL(ROOT + 'species/index.js').href);
const ALL = R.resolveAll(DATA), by = (id) => ALL.find((s) => s.id === id);
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const KEYS = ['spear', 'rod', 'hand', 'trap', 'lures'];

// Almaco jack: a rod-and-line fish (fishing-behaviour-1 check notes).
const al = by('almaco');
ok('almaco takes rod and spear', al.catch.rod === true && al.catch.spear === true);
ok('almaco has rod lures', Object.keys(al.catch.lures).length > 0);
ok('almaco written in its own entry', !!DATA.find((e) => e.id === 'almaco').catch);
// Common cuttlefish gets rod, keeps spear and trap (fishing-behaviour-1 check notes).
const cu = by('cuttlefish');
ok('cuttlefish keeps spear and trap, gains rod', cu.catch.spear && cu.catch.trap && cu.catch.rod);
ok('cuttlefish rod lures are jigs', JSON.stringify(cu.catch.lures) === '["jig"]');
// No new gear types in any catch block.
ok('every catch block uses only the known keys', ALL.every((s) => !s.catch || Object.keys(s.catch).every((k) => KEYS.includes(k))));

// Crater lake fish: lake-only at the data level.
const LAKE = ['sulphurmolly', 'cratercichlid', 'arrowcichlid', 'embereel'];
for (const id of LAKE) {
  const s = by(id);
  ok(`${id} exists, marked lake: 'crater'`, !!s && s.lake === 'crater');
  ok(`${id} has no rod and no spear, hand only`, s.catch.rod === false && s.catch.spear === false && s.catch.hand === true && s.catch.trap === false);
  ok(`${id} is not a sealife species`, !R.SEALIFE_BEHAVIOURS.includes(s.behaviour));
}
const seaRod = ALL.filter((s) => R.SEALIFE_BEHAVIOURS.includes(s.behaviour));
ok('no crater fish in the sea rod or spear pools', !seaRod.some((s) => LAKE.includes(s.id)));
ok('crater ids are unique in the species list', LAKE.every((id) => ALL.filter((s) => s.id === id).length === 1));
const crater = (await import(pathToFileURL(ROOT + 'islands-extra/crater-species.js').href)).default;
ok('the lake hand line list is the same four ids', JSON.stringify(crater.map((e) => e.id).sort()) === JSON.stringify([...LAKE].sort()));
const { GEN_SPECIES } = await import(pathToFileURL(ROOT + 'critters.js').href);
ok('no crater fish in the sea-floor critter spawns', !GEN_SPECIES.some((s) => LAKE.includes(s.id)));
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
