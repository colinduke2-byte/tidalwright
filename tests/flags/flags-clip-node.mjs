// The clip test (tests/ship/clip.mjs, its own checks, run headless as tests/ship/clip-node.mjs does) with flags.js's things
// on: node tests/flags/flags-clip-node.mjs [tiers] [--full]   (default: all thirteen boats)
// Passes per boat: the transom carving with its rope moulding, the bow scrolls and the gilt cove line, with the burgee where
// flags.js flies it, checked at every point of sail; the same with ownership.js's bow boards and the carved tiller; and the
// signal flags (code flags, bunting, and code flags with the string lights) at anchor with the sails down (they are struck
// before the sails go up, so only the stowed case applies to them).
// (The header below is ownership's test, kept as it was.)
// Passes per boat: three sets of helm things (each tiller style, each bell, each pet's bed, the bow boards) checked at every
// point of sail; the string lights (both kinds) at anchor with the sails down (they are struck before the sails go up, so
// only the stowed case applies to them); and two cabin layouts below (everything; the table without the chart table), the
// cabin's furniture against the boat's own parts. The deck things are put on the boat's root for the test, so the clip test
// sees them as named parts. --full runs every point of sail (default: the quick set).
import { register } from 'node:module';
import fs from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
await import('./canvas-stub.mjs');   // (the name on the transom is built only with its texture: the carving goes round it)
const args = process.argv.slice(2);
const tiers = (args.find((a) => /^\d+(,\d+)*$/.test(a)) || '0,1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number), QUICK = !args.includes('--full');
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig } = await import('../../ship.js');
const DL = await import('../../boatlooks.js');
const OW = await import('../../ownership.js');
const src = fs.readFileSync(new URL('../ship/clip.mjs', import.meta.url), 'utf8');
const a = src.indexOf('const results = await page.evaluate(async ([tiers, QUICK, LV, LOOK]) => {'), b = src.indexOf('}, [tiers, QUICK, LV, LOOK]);');
let body0 = src.slice(src.indexOf('{', a) + 1, b).replace("const THREE = await import('three'); const Y = await import('./shipyard.js');", '');
// what each of this module's parts is fixed to
const OWN_MOUNTS = `MOUNTS.push(['flagscarve', 'catbeam'], ['flagsrope', 'catbeam'], ['flagscarve', 'catpod'], ['flagsrope', 'catpod'], ['flagscarve', 'hull'], ['flagscarve', 'bulwark'], ['flagscarve', 'cap'], ['flagsrope', 'hull'], ['flagsrope', 'bulwark'], ['flagsrope', 'flagscarve'],
  ['flagsbow', 'hull'], ['flagsbow', 'bulwark'], ['flagscove', 'hull'], ['flagsline', 'stays'], ['flagsline', 'sprit'], ['flagsline', 'mast*'], ['flagsline', 'backstay'], ['flagsline', 'staff'],
  ['flagsline', 'bobstay'], ['flagsline', 'cap'], ['flagsline', 'rails'], ['flagsline', 'bulwark'], ['flagsline', 'whiskers'], ['flagsline', 'roller'], ['flagsline', 'lanternpole'],
  ['ownlights', 'flagsline'], ['ownlamps', 'flagsline'], ['ownbell', 'house*'], ['ownbed', 'cockpit'], ['ownbed', 'floor'], ['ownbow', 'hull'], ['ownbow', 'bulwark'],
  ['ownlights', 'mast*'], ['ownlights', 'cap'], ['ownlights', 'rails'], ['ownlights', 'bulwark'], ['ownlamps', 'ownlights']);\n`;
body0 = body0.replace('  const match = (p, n) =>', OWN_MOUNTS + '  const match = (p, n) =>');
if (!body0.includes(OWN_MOUNTS)) throw new Error('clip.mjs changed: the mounts hook did not apply');
{ const k = "await import('./cabins.js').catch(() => null)"; if (!body0.includes(k)) throw new Error('clip.mjs changed: the cabin hook did not apply'); body0 = body0.replace(k, '__CAB'); }
const CABM = await import('../../cabins.js');
const stowedOnly = (s) => { const k = 'cases.push([0, 90, null, 0, 0]);'; if (!s.includes(k)) throw new Error('clip.mjs changed: the stowed case hook did not apply'); return s.replace(k, 'cases.length = 0; ' + k); };

const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st;
const state = { g: { deck: null, own: null, stats: { best: { snapper: 4.2, 'blue-marlin': 180, grouper: 22 } }, day: 9, town: { m: { rep: 90 } } }, on() {}, emit() {}, save() {}, addLoot() { return 'bag'; } };
let rec = Y.cleanYard({ tier: 0 }), plan = null, t = 0, ownLook = {};
const h = 1 / 30;
const fakeYard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
DL.createBoatLooks({ state, boat, yard: fakeYard });
const journal = { sets: () => [{ id: 'a', done: true, paid: true }, { id: 'b', done: true, paid: true }, { id: 'c', done: true, paid: true }] };
const own = OW.createOwnership({ state, boat, yard: fakeYard, journal });
for (const id of ['loot-bell', 'loot-goblet', 'loot-compass', 'loot-giantpearl', 'loot-spyglass', 'loot-fireopal', 'loot-amphora']) state.addLoot({ speciesId: id });
const onRoot = [];
function applyOwn(stow) {
  for (const m of onRoot) m.parent && m.parent.remove(m); onRoot.length = 0;
  own.giveAll(ownLook); own.flags.giveAll(flagLook); fakeYard.update(h);
  if (stow) { boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 120; i++) { stepOnce(); fakeYard.update(h); } boat.restoreRig({ anchor: 0 }); }
  model.root.updateWorldMatrix(true, true); if (process.env.OWN_DEBUG) console.log("lines", JSON.stringify(own.debug.lastLines), own.strung && own.strung.map((m) => m.name + " " + m.parent?.name + " " + JSON.stringify(m.position)));
  const ms = []; own.group.traverse((o) => { if (o.isMesh && o.userData.parts) ms.push(o); }); own.flags.group.traverse((o) => { if (o.isMesh && o.userData.parts) ms.push(o); });
  for (const m of ms) { const c = m.clone(); c.geometry = m.geometry; m.updateMatrixWorld(true); m.matrixWorld.decompose(c.position, c.quaternion, c.scale); model.root.attach(c); c.visible = true; c.name = m.name; onRoot.push(c); m.visible = false; }
}
let stowPass = false;
const yard = {
  get plan() { return plan; },
  preview(r) { if (!r) return; rec = Y.cleanYard({ ...r, owned: [r.tier] }); refitBoatModel(model, ocean.look, { tier: r.tier, up: { ...r.up, cloth: r.cloth | 0 }, look: r.look }); Y.applyTune(boat, r.tier, r.up); plan = Y.createSailPlan(boat, r.tier); if (plan) plan.followReef(0); applyOwn(stowPass); },
};
function stepOnce() { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.crewed = true; boat.update(h, t, { rudder: 0, trim: 0, crewed: true });
  drawExtraRig(model, st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); }
const advance = (sec) => { for (let i = 0, n = Math.round(sec / h); i < n; i++) stepOnce(); };
globalThis.window = { __tw: { boat, yard, player: { setMode() {} }, state: {}, ocean, advance } };
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const flagLook = {};
const passes = [
  ['transom scrolls with the rope moulding, bow scrolls, gilt cove line and carving, the burgee', {}, { carving: 2, scrolls: 1, gilt: 2 }, false],
  ['the same with the bow boards and the carved tiller', { bows: 1, board: 1, tiller: 3 }, { carving: 1, scrolls: 1, gilt: 1 }, false],
  ['code flags dressed overall at anchor', {}, { signal: 1 }, true],
  ['bunting at anchor', {}, { signal: 2 }, true],
  ['code flags and glass string lights at anchor', { string: 1 }, { signal: 1 }, true],
];
let bad = 0;
const OURS = /^flags|^burgee$/;
for (const [name, look, fl, stow] of passes) {
  ownLook = look; stowPass = stow; for (const k of Object.keys(flagLook)) delete flagLook[k]; Object.assign(flagLook, fl);
  const body = stow ? stowedOnly(body0) : body0;
  const results = await new AsyncFn('THREE', 'Y', 'tiers', 'QUICK', 'LV', 'LOOK', '__CAB', body)(THREE, Y, tiers, QUICK, 9, {}, CABM);
  const mine = results.filter((r) => `${r.a} ${r.b}`.split(/[ +]/).some((n) => OURS.test(n)));
  if (process.env.WHY) console.log('   why:', own.flags.debug.why.join('; '));
  if (process.env.LINE) console.log('   line:', JSON.stringify(own.flags.debug.lastLine.map((l) => l.map((p) => p.map((q) => +q.toFixed(2))))), (() => { const m = model.rig, ps = m.userData.parts || [], P = m.geometry.attributes.position; const out = {}; for (const mm of [model.hull, model.detail, model.rig]) { const ps = mm.userData.parts || [], P = mm.geometry.attributes.position; ps.forEach(([n, s], i) => { if (n !== 'nest') return; const e = i + 1 < ps.length ? ps[i + 1][1] : P.count; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let v = s; v < e; v++) { const a = [P.getX(v), P.getY(v), P.getZ(v)]; a.forEach((q, j) => { lo[j] = Math.min(lo[j], q); hi[j] = Math.max(hi[j], q); }); } out[mm.name] = [lo, hi, e - s].flat().map((q) => +q.toFixed(2)); }); } return JSON.stringify(out); })());
  console.log(`── ${name}: ${mine.length ? `${mine.length} clashes` : 'no clashes'} (${results.length - mine.length} not ours)`);
  if (process.env.SHOW_ALL) for (const r of results) if (!mine.includes(r)) console.log(`   (not ours) tier ${r.tier} ${r.kind} ${r.a} x ${r.b}: ${r.n} ${r.where || ''}`);
  for (const r of mine) { bad++; console.log(`   tier ${r.tier} ${r.kind} ${r.a} x ${r.b}: ${r.n}${r.cases ? ` in ${r.cases} cases` : ''} ${r.where || r.loc || r.at || ''}`); }
}
console.log(bad ? `${bad} clashes` : 'no clashes');
process.exit(bad ? 1 : 0);
