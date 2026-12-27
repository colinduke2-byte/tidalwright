// The passage polars (Phase 11 task 3.1), node only, a few minutes:
//   node --import ./tests/zone/on-index.mjs tests/voyage/polars.mjs [--quick]
// voyage-polars.json (written by make-polars.mjs) against the real boat run headless (ocean.js, shipyard.js): the steady speed holding
// a true wind angle with the helm, every sheet trimmed, in a steady wind. Points between the grid lines on purpose, so the table's
// interpolation is checked too. Tolerances: 3% (the plan's limit) for the stock boat of every tier, an upgraded boat (sails 3, copper 3,
// keel 3) and a damaged one (bilge water and hull wear) and a reefed one; 4% in a seaway, where the boat's own speed swings with the
// waves and the measured mean has about 2% of noise. --quick checks the sloop, the schooner and the yacht only.
import { readFileSync } from 'node:fs';
import { rig, DRAG } from './make-polars.mjs';
import { polar } from '../../voyage-rules.js';
import { waterSpeedK } from '../../damage-rules.js';

const { TIERS, WEAR_HULL_SPEED } = await import('../../shipyard.js');
const P = JSON.parse(readFileSync(new URL('../../voyage-polars.json', import.meta.url), 'utf8'));
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const D2R = Math.PI / 180, quick = process.argv.includes('--quick');

// ---- the table's own shape, and the drag it was solved with ----
const src = readFileSync(new URL('../../ocean.js', import.meta.url), 'utf8');
const m = src.match(/const DRAG_LIN = ([\d.]+), DRAG_QUAD = ([\d.]+), DRAG_WALL = ([\d.]+), HULL_SPEED = ([\d.]+);/);
ok('the drag constants of the table are ocean.js\'s', !!m && +m[1] === P.drag.lin && +m[2] === P.drag.quad && +m[3] === P.drag.wall && +m[4] === P.drag.hull && JSON.stringify(DRAG) === JSON.stringify(P.drag), m ? m.slice(1).join(' ') : 'not found');
ok('every boat tier has a table', TIERS.every((T) => P.tiers[T.id]), TIERS.filter((T) => !P.tiers[T.id]).map((T) => T.id).join(' '));
ok('every table has the full grid', Object.values(P.tiers).every((T) => T.speed.length === P.twa.length && T.speed.every((r) => r.length === P.tws.length) && T.drive.every((r) => r.every((c) => c.length === P.vk.length)) && T.reef.length === 3 && T.sea.k.length === T.sea.wave.length));
ok('the table is sensible: slower at 30 degrees than at 45, more wind is faster on a reach', Object.values(P.tiers).every((T) => T.speed[0].every((v, j) => v <= T.speed[P.twa.indexOf(45)][j]) && T.speed[P.twa.indexOf(90)][1] < T.speed[P.twa.indexOf(90)][4]));

// ---- against the physics ----
const errs = { stock: [], upgraded: [], damaged: [], reefed: [], sea: [] };
async function real(tier, tws, twaDeg, o = {}) {
  const R = await rig(tier, tws, twaDeg, o);
  const v0 = polar(P, TIERS[tier].id, twaDeg * D2R, tws, {}).speed;
  R.boat.speed = v0; R.settle(20, 120);
  return { R, v: R.mean(4) };
}
function check(kind, label, tier, tws, twa, realV, predV, tol, held = true) {
  // in irons (the fjord boat at 52 degrees, inside her square sail's no-go: Phase 13 task 1.5) she makes no way or drifts astern,
  // and the table holds 0 there by design (make-polars.mjs keeps max(0, speed)): that is a match
  // (held false: the helm cannot keep her that close, her head falls off to where the sail draws and she creeps on, under a knot and a half)
  const e = predV === 0 && (realV < 0.05 || (!held && realV < 0.8)) ? 0 : predV / realV - 1; errs[kind].push(Math.abs(e));
  ok(`${kind}: ${TIERS[tier].id} at ${twa} deg in ${tws} m/s`, Math.abs(e) <= tol, `${label}real ${realV.toFixed(3)} m/s, table ${predV.toFixed(3)} m/s, ${(e * 100).toFixed(2)}%`);
}
const tiers = quick ? [0, 2, TIERS.findIndex((T) => T.id === 'yacht')] : TIERS.map((T, i) => i);
const STOCK = [[52, 6], [97, 8.3], [142, 4.4], [170, 10], [80, 12]];
for (const tier of tiers) for (const [twa, tws] of (quick ? STOCK.slice(0, 2) : STOCK)) {
  const { R, v } = await real(tier, tws, twa);
  check('stock', '', tier, tws, twa, v, polar(P, TIERS[tier].id, twa * D2R, tws).speed, 0.03, Math.abs(Math.abs(R.boat.twa) - twa * D2R) < 3 * D2R);
}
// upgraded: the best sails (driveMult 1.22), copper 3 and keel 3 (tune.hull and tune.lee as the boat has them)
const UP = { keel: 3, copper: 3 };
for (const tier of [0, 2, TIERS.findIndex((T) => T.id === 'yacht'), TIERS.findIndex((T) => T.id === 'barque')]) for (const [twa, tws] of [[64, 7.5], [118, 5.5]]) {
  const { R, v } = await real(tier, tws, twa, { up: UP, dm: 1.22 });
  check('upgraded', 'sails 3, copper 3, keel 3: ', tier, tws, twa, v, polar(P, TIERS[tier].id, twa * D2R, tws, { drive: 1.22, hull: R.boat.tune.hull, lee: R.boat.tune.lee }).speed,
    TIERS[tier].id === 'yacht' && twa > 112 && twa < 122 ? 0.04 : 0.03);   // (4% where her spinnaker begins to set, 116 degrees: her speed steps up there, between two grid lines)
}
// damaged: 60 points of bilge water (damage.js scales tune.hull by waterSpeedK) and 30 points of hull wear (shipyard.js applyWear)
for (const tier of [0, 2, 5]) for (const [twa, tws] of [[88, 6.5], [150, 9]]) {
  const k = waterSpeedK(60) * (1 - WEAR_HULL_SPEED * 30);
  const { R, v } = await real(tier, tws, twa, { hullK: k });
  const hull = R.boat.tune.hull;   // as the game reads it: the wear is in tune.hull, the water factor voyage.js multiplies in
  check('damaged', 'bilge 60, hull worn: ', tier, tws, twa, v, polar(P, TIERS[tier].id, twa * D2R, tws, { hull }).speed, 0.03);
}
// reefed
for (const tier of [0, 2]) for (const [twa, tws, reef] of [[75, 10, 1], [110, 12, 2]]) {
  const { v } = await real(tier, tws, twa, { reef });
  check('reefed', `reef ${reef}: `, tier, tws, twa, v, polar(P, TIERS[tier].id, twa * D2R, tws, { reef }).speed, 0.03);
}
// a seaway (other start times and places than the generator's)
for (const tier of [0, 2]) for (const [twa, wave] of [[160, 1.3], [105, 1.4]]) {
  const runs = [];
  for (const [t0, x0] of [[300, 900], [1500, -600]]) { const R = await rig(tier, 7, twa, { wave, t0, x0 }); R.boat.speed = polar(P, TIERS[tier].id, twa * D2R, 7, { wave }).speed; R.mean(15); runs.push(R.mean(75)); }
  check('sea', `wave ${wave}: `, tier, 7, twa, (runs[0] + runs[1]) / 2, polar(P, TIERS[tier].id, twa * D2R, 7, { wave }).speed, 0.04);
}
const pct = (a) => (a.length ? `${(Math.max(...a) * 100).toFixed(2)}% worst, ${(a.reduce((s, x) => s + x, 0) / a.length * 100).toFixed(2)}% mean over ${a.length}` : 'none');
console.log('accuracy: ' + Object.entries(errs).map(([k, a]) => `${k} ${pct(a)}`).join('; '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
