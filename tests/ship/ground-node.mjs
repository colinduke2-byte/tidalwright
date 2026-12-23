// Where each boat grounds, headless in node: node tests/ship/ground-node.mjs [--record]
// Every tier (0 to 6) is driven straight at 2 m/s (ocean.js physics, shipyard.js applyTune) toward three kinds of bottom:
//   beach   a sandy shore shoaling 1 m in 4 m
//   shelf   a steeper shore, 1 m in 2.5 m
//   roots   deep water up to a wall of mangrove roots (the ground mangroves.js boatGround reports there: -0.2), as at the
//           shut mouth of a canal that is too narrow for her
// and the frame where she first touches is noted, with her position then and 1.5 s later (the bounce).
// Checks:
//   - on the beach and the shelf every boat grounds where her hull does: the depth under her forefoot (her bow probe,
//     G.bow - 0.2 ahead of her origin; the sloop's 3.5) is her draught limit (tune.ground) to within one step. A bowsprit
//     overhangs the water, so the fishing smack must not stop short of that (she did, by 1.2 m, with her longer bow probe).
//   - at the root wall the smack's bowsprit still stops her before her stem reaches it (she stays out where she can turn,
//     tests/row/canals-node.mjs Grandmother spur).
//   - before and after: tiers 0 to 5 on every bottom, and the smack at the roots, ground at exactly the frame and position
//     recorded from the code before the smack fix (tests/ship/ground-old.json, written with --record), bit for bit. (Only where
//     and when since grounding.js: the throw back at 35 % of her speed that followed is gone on purpose.)
import { FORCE } from '../../seaforce.js';
import { WINDF } from '../../windfield.js';
import { register } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { GUST } = await import('../../gusts.js');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { RIG } = await import('../../ship.js');
const { TIERS, applyTune } = await import('../../shipyard.js');

const RECORD = process.argv.includes('--record'), OLD = new URL('./ground-old.json', import.meta.url);
const SPEED = 2, DT = 1 / 30;
const SHORES = {
  beach: (x, z) => Math.min(3, -6 + (z - 30) / 4),
  shelf: (x, z) => Math.min(3, -6 + (z - 30) / 2.5),
  roots: (x, z) => (z > 40 && z < 46 ? -0.2 : -6),
};
// The record was made in still water: no coastal stream or surf (seaforce.js, tests/water/wavefield-node.mjs checks those), which
// would carry her a hand's breadth sideways on the way in. Everything about how and where she grounds is checked as before.
// (the record was made with the helm of before 22 December 2026, heel.js HELM_TABLE: these are its numbers)
const OLD_HELM = { rateK: 1, lagK: 1, flowK: 1, turnDrag: 0.12, turnLean: -0.02 }, OLD_SKID = { cutter: 0.03, schooner: 0.05, classic: 0.07, dinghy: 0.02, skiff: 0.09, smack: 0.05 };
FORCE.stream = FORCE.rush = FORCE.back = FORCE.shoal = 0;
// And in the even wind and the cat's-paws of that day (windfield.js and gusts.js have their own checks, tests/wx/windfield-node.mjs).
WINDF.lee = 1; WINDF.funnel = WINDF.corner = WINDF.cushion = WINDF.ahead = WINDF.behind = 0;
Object.assign(GUST, { cell: 200, fill: 0.6, life: [24, 40], radius: [0.2, 0.3], fan: 0 });
function run(tier, shore) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 4, wave: 0.1 });
  const ground = SHORES[shore];
  // she starts with her origin at z 0, or further back when her forefoot would already be within 25 m of the shores (the barque's
  // is 51.5 m ahead of her origin, past them; every boat before her starts at 0, as in the record)
  const back = Math.max(0, (tier ? RIG[tier].bow - 0.2 : 3.5) - 25);
  const boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: 0, z: -back, heading: 0 } });
  applyTune(boat, tier, {}); Object.assign(boat.tune, OLD_HELM, { skid: OLD_SKID[TIERS[tier].id] || 0 });
  boat.position.set(0, 0, -back); boat.heading = 0;
  let t = 0, hitN = -1, at = null, after = null;
  for (let n = 0; n < 30 * 40; n++) {
    t += DT; SHARED.time.value = t; ocean.update(t, boat.position);
    const z0 = boat.position.z;
    if (hitN < 0) { boat.heading = 0; boat.speed = SPEED; }
    boat.update(DT, t, { rudder: 0, trim: 0, crewed: true });
    if (hitN < 0 && (boat.debug.st.aground > 0 || boat.position.z < z0 + 0.5 * SPEED * DT)) { hitN = n; at = [z0, boat.position.x, boat.position.z]; }
    if (hitN >= 0 && n === hitN + 45) { after = [boat.position.x, boat.position.z, boat.speed, boat.heading]; break; }
  }
  return { hitN, at, after, probe: boat.tune.probes[0], limit: boat.tune.ground };
}

const res = {};
for (let tier = 0; tier < TIERS.length; tier++) for (const shore of Object.keys(SHORES)) res[`${tier} ${shore}`] = run(tier, shore);
if (RECORD) { writeFileSync(OLD, JSON.stringify(res, null, 1) + '\n'); console.log(`recorded ${Object.keys(res).length} runs to tests/ship/ground-old.json`); process.exit(0); }
const old = JSON.parse(readFileSync(OLD, 'utf8'));
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
for (let tier = 0; tier < TIERS.length; tier++) {
  const G = RIG[tier], name = TIERS[tier].name, fore = tier ? G.bow - 0.2 : 3.5;   // her forefoot: the hull's bow probe
  for (const shore of Object.keys(SHORES)) {
    const r = res[`${tier} ${shore}`], o = old[`${tier} ${shore}`];
    if (r.hitN < 0) { check(false, `tier ${tier} (${name}) ${shore}: never grounds`); continue; }
    const z = r.at[0], stem = z + fore;
    if (shore !== 'roots') {
      // the step that grounded her: her forefoot was still in water deeper than her limit before it, and over the limit after it
      const g0 = SHORES[shore](0, stem), g1 = SHORES[shore](0, stem + SPEED * DT);
      check(g0 <= -r.limit && g1 > -r.limit - 1e-9,
        `tier ${tier} (${name}) ${shore}: grounds with ${(-g0).toFixed(2)} m of water under her forefoot (her limit ${r.limit} m), at z ${z.toFixed(2)}`);
    } else check(stem < 40 + 1e-9, `tier ${tier} (${name}) roots: stops with her stem ${(40 - stem).toFixed(2)} m short of the root wall`);
    if (!o) continue;   // (a boat newer than the record, the pearl lugger and the catamaran: only where she grounds is checked)
    const same = r.at[0] === o.at[0] && r.hitN === o.hitN;   // (where and when; what follows is no longer the old bounce: grounding-node.mjs)
    if (tier !== 6 || shore === 'roots') check(same, `tier ${tier} (${name}) ${shore}: grounds exactly as before (frame ${r.hitN}, z ${r.at[0]}; before: frame ${o.hitN}, z ${o.at[0]})`);
    else check(r.at[0] - o.at[0] > 1.1, `tier ${tier} (${name}) ${shore}: now grounds at z ${r.at[0].toFixed(2)}, ${(r.at[0] - o.at[0]).toFixed(2)} m further in than before (z ${o.at[0].toFixed(2)}; her old bow probe reached 1.2 m past her forefoot)`);
  }
}
// Backing off: her bow already in a root wall (the shut mouth of a canal she cannot enter) over a canal bottom with a ripple in
// it, she backs straight off with the oars astern. Before, any probe touching stopped every move, so only the shove toward
// deeper water moved her, and over a rippled bottom that pointed along the wall, not away from it (tests/row/canals-node.mjs,
// the lugger at Firefly Reach and the catamaran at Heron Run).
for (let tier = 0; tier < TIERS.length; tier++) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: 4, wave: 0.1 });
  const ground = (x, z) => (z > 40 ? -0.2 : -2.4 + 0.02 * Math.sin(x * 0.9));
  const boat = createBoat(scene, ocean, { groundAt: ground, spawn: { x: 0, z: 0, heading: 0 } });
  applyTune(boat, tier, {}); Object.assign(boat.tune, OLD_HELM, { skid: OLD_SKID[TIERS[tier].id] || 0 });
  boat.position.set(0, 0, 40.3 - boat.tune.probes[0]); boat.heading = 0;   // her forefoot 0.3 m into the wall
  let t = 0; const z0 = boat.position.z, x0 = boat.position.x;
  for (let n = 0; n < 90; n++) { t += DT; SHARED.time.value = t; ocean.update(t, boat.position); boat.heading = 0; boat.speed = -0.6; boat.update(DT, t, { rudder: 0, trim: 0, crewed: true }); }
  const back = z0 - boat.position.z, side = Math.abs(boat.position.x - x0);
  check(back > 1.2 && side < 0.5, `tier ${tier} (${TIERS[tier].name}): backs off a root wall her bow is in, ${back.toFixed(2)} m astern in 3 s (${side.toFixed(2)} m sideways)`);
}
console.log(fails ? `${fails} check(s) failed` : 'all grounding checks pass');
process.exit(fails ? 1 : 0);
