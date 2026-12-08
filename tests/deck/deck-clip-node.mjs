// The clip test (tests/ship/clip.mjs, its own checks, run headless as tests/ship/clip-node.mjs does) with the deck looks on:
//   node tests/deck/deck-clip-node.mjs [tiers] [--full]
// Three passes per boat: the rounded oak rail with the brass ship's lantern and the rail lamps; the rope handrail with the horn-pane
// lantern and the rail lamps; and the awning with the hooded lamp, checked at anchor with the sails down (it is struck before the
// sails go up, so only the stowed case and the static parts apply to it). The deck parts are put on the boat's root for the test,
// so the clip test sees them as named parts. --full runs every point of sail (default: the quick set).
import { register } from 'node:module';
import fs from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const args = process.argv.slice(2);
const tiers = (args.find((a) => /^[0-6](,[0-6])*$/.test(a)) || '0,1,2,3,4,5,6').split(',').map(Number), QUICK = !args.includes('--full');
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const { refitBoatModel, drawExtraRig } = await import('../../ship.js');
const DL = await import('../../boatlooks.js');
const src = fs.readFileSync(new URL('../ship/clip.mjs', import.meta.url), 'utf8');
const a = src.indexOf('const results = await page.evaluate(async ([tiers, QUICK, LV, LOOK]) => {'), b = src.indexOf('}, [tiers, QUICK, LV, LOOK]);');
let body0 = src.slice(src.indexOf('{', a) + 1, b).replace("const THREE = await import('three'); const Y = await import('./shipyard.js');", '');
// The deck parts' own mounts: what each is fixed to.
const DECK_MOUNTS = `MOUNTS.push(['railcap', 'cap'], ['railcap', 'rails'], ['railcap', 'bulwark'], ['ropehand', 'cap'], ['ropehand', 'bulwark'], ['ropehand', 'rails'],
  ['raillamps', 'cap'], ['raillamps', 'rails'], ['raillamps', 'bulwark'], ['raillamps', 'ropehand'], ['raillamps', 'railcap'],
  ['lantern', 'lanternpole'], ['lantern', 'glass'], ['awning', 'cap'], ['awning', 'rails'], ['awning', 'bulwark'], ['awning', 'mast*']);\n`;
body0 = body0.replace('  const match = (p, n) =>', DECK_MOUNTS + "  for (const [p, q] of [...MOUNTS]) { if (p === 'cap') MOUNTS.push(['railcap', q]); if (q === 'cap') MOUNTS.push([p, 'railcap']); }   // the oak capping is part of the cap rail\n" + '  const match = (p, n) =>');
if (body0 === src) throw new Error('clip.mjs changed: the mounts hook did not apply');
// the cabin check: cabins.js as this test imported it (furniture comes in through its hooks)
{ const k = "await import('./cabins.js').catch(() => null)"; if (!body0.includes(k)) throw new Error('clip.mjs changed: the cabin hook did not apply'); body0 = body0.replace(k, '__CAB'); }
const CABM = await import('../../cabins.js');
const stowedOnly = (s) => { const k = 'cases.push([0, 90, null, 0, 0]);'; if (!s.includes(k)) throw new Error('clip.mjs changed: the stowed case hook did not apply'); return s.replace(k, 'cases.length = 0; ' + k); };

const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -12, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st;
const state = { g: { deck: null }, on() {}, emit() {}, save() {} };
let rec = Y.cleanYard({ tier: 0 }), plan = null, t = 0, deckLook = {};
const h = 1 / 30;
const fakeYard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
const looks = DL.createBoatLooks({ state, boat, yard: fakeYard });
const onRoot = [];
function applyDeck(stow) {
  for (const m of onRoot) { model.root.remove(m); looks.group.add(m); } onRoot.length = 0;
  looks.giveAll(deckLook); fakeYard.update();
  if (stow) {   // the awning is rigged (and measured round the furled sails) the first time she lies at anchor with the sails down
    boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 120; i++) { stepOnce(); fakeYard.update(h); }
    boat.restoreRig({ anchor: 0 });
  }
  for (const m of [...looks.group.children]) if (m.isMesh) { looks.group.remove(m); model.root.add(m); onRoot.push(m); if (m.name === 'deck-awning') m.visible = true; }
}
let awningPass = false;
const yard = {
  get plan() { return plan; },
  preview(r) { if (!r) return; rec = Y.cleanYard({ ...r, owned: [r.tier] }); refitBoatModel(model, ocean.look, { tier: r.tier, up: { ...r.up, cloth: r.cloth | 0 }, look: r.look }); Y.applyTune(boat, r.tier, r.up); plan = Y.createSailPlan(boat, r.tier); if (plan) plan.followReef(0); applyDeck(awningPass); },
};
function stepOnce() { t += h; SHARED.time.value = t; ocean.update(t, boat.position); if (plan) plan.dt = h; boat.crewed = true; boat.update(h, t, { rudder: 0, trim: 0, crewed: true });
  drawExtraRig(model, st, boat.debug.mainClear, plan, h, t, 0.62, createMainClearance); }
const advance = (sec) => { for (let i = 0, n = Math.round(sec / h); i < n; i++) stepOnce(); };
globalThis.window = { __tw: { boat, yard, player: { setMode() {} }, state: {}, ocean, advance } };
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
const passes = [
  ['oak rail, ship\'s lantern, rail lamps', { rail: 1, lantern: 3, string: 1 }, false],
  ['rope handrail, horn-pane lantern, rail lamps', { rail: 3, lantern: 1, string: 1 }, false],
  ['awning at anchor, hooded lamp', { awning: 1, lantern: 2 }, true],
  ['below: rug, pictures, bulkhead lamp, bedding', { bedding: 1, rug: 1, pictures: 2, cablamp: 1 }, false],
];
let bad = 0;
for (const [name, look, aw] of passes) {
  deckLook = look; awningPass = aw;
  const body = aw ? stowedOnly(body0) : body0;
  const results = await new AsyncFn('THREE', 'Y', 'tiers', 'QUICK', 'LV', 'LOOK', '__CAB', body)(THREE, Y, tiers, QUICK, 9, {}, CABM);
  // only what involves a deck part is this test's business (tests/ship/clip-node.mjs covers the rest)
  const mine = results.filter((r) => /railcap|ropehand|raillamps|lantern\b|awning|cabin-rug|cabin-lamp2|cabin-pictures|^cabin$/.test(`${r.a} ${r.b}`) && !(r.kind === 'float' && /^(glass|nav)/.test(r.a)));
  console.log(`── ${name}: ${mine.length ? `${mine.length} clashes` : 'no clashes'} (${results.length - mine.length} not deck parts)`);
  if (process.env.SHOW_ALL) for (const r of results) if (!mine.includes(r)) console.log(`   (not ours) tier ${r.tier} ${r.kind} ${r.a} x ${r.b}: ${r.n} ${r.where || ""}`);
  for (const r of mine) { bad++; console.log(`   tier ${r.tier} ${r.kind} ${r.a} x ${r.b}: ${r.n}${r.cases ? ` in ${r.cases} cases` : ''} ${r.where || r.loc || r.at || ''}`); }
}
console.log(bad ? `${bad} clashes` : 'no clashes');
process.exit(bad ? 1 : 0);
