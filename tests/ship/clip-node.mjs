// The clip test's own checks (tests/ship/clip.mjs), run headless in node on a boat built without the game around it:
//   node tests/ship/clip-node.mjs [tiers] [--quick] [--lv=N] [--look=k:v,...]
// Quick to run while building a boat; the browser test stays the reference (it also checks the name plate).
import { register } from 'node:module';
import fs from 'node:fs';
register('./hooks.mjs', import.meta.url);
const args = process.argv.slice(2);
const tiers = (args.find((a) => /^[0-8](,[0-8])*$/.test(a)) || '3').split(',').map(Number), QUICK = args.includes('--quick');
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig } = await import('../../ship.js');
const src = fs.readFileSync(new URL('./clip.mjs', import.meta.url), 'utf8');
const a = src.indexOf('const results = await page.evaluate(async ([tiers, QUICK, LV, LOOK]) => {'), b = src.indexOf('}, [tiers, QUICK, LV, LOOK]);');
let body = src.slice(src.indexOf('{', a) + 1, b).replace("const THREE = await import('three'); const Y = await import('./shipyard.js');", '');
const scene = new THREE.Scene(), ocean = createOcean(scene);
// 12 m of water: the last case of each tier lets the anchor go with the sails down (ocean.js restoreRig sets it only within
// ANCHOR_DEPTH, 40 m); in 60 m it never held, so every tier reported 'stowed sails x down' and the next tier began heeled.
const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st;
let plan = null, t = 0;
const yard = {
  get plan() { return plan; },
  preview(rec) { if (!rec) return; refitBoatModel(model, ocean.look, { tier: rec.tier, up: { ...rec.up, cloth: rec.cloth | 0 }, look: rec.look }); Y.applyTune(boat, rec.tier, rec.up); plan = Y.createSailPlan(boat, rec.tier); if (plan) plan.followReef(boat.reef); },
};
const h = 1 / 30;
const advance = (sec) => { for (let i = 0, n = Math.round(sec / h); i < n; i++) { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.crewed = true; boat.update(h, t, { rudder: 0, trim: 0, crewed: true });
  drawExtraRig(model, st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); } };
globalThis.window = { __tw: { boat, yard, player: { setMode() {} }, state: {}, ocean, advance } };
const fn = new (Object.getPrototypeOf(async function () {}).constructor)('THREE', 'Y', 'tiers', 'QUICK', 'LV', 'LOOK', body);
// --lv=N: no part above level N (as clip.mjs); --look=finish:1,cloth:2 extra looks
const LV = +((args.find((a) => a.startsWith('--lv=')) || '').slice(5)) || 9;
const LOOK = Object.fromEntries((args.find((a) => a.startsWith('--look=')) || '').slice(7).split(',').filter(Boolean).map((q) => q.split(':')).map(([k, v]) => [k, +v]));
const results = await fn(THREE, Y, tiers, QUICK, LV, LOOK);
let bad = 0;
for (const r of results) { bad++; console.log(r.kind === 'float' ? (r.b === 'rail' ? `tier ${r.tier} float   ${r.a}: ${r.n} cm off the deck or rail, ${r.where}` : `tier ${r.tier} float   ${r.a}: ${r.n} triangles hang free, ${r.where}`) : r.kind === 'hides' ? `tier ${r.tier} hides   ${r.a}: ${r.where}`
  : `tier ${r.tier} ${r.kind.padEnd(7)} ${r.a} x ${r.b}: ${r.n} triangles${r.cases ? ` in ${r.cases} cases, worst: ` : ', '}${r.where}`); }
console.log(bad ? `${bad} clashes` : 'no clashes');
process.exit(bad ? 1 : 0);
