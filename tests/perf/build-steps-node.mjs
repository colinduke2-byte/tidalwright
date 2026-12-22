// Performance package E: builds spread over frames give the same models. Node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/build-steps-node.mjs
// 1. character.js: buildCharacterSteps(look) then finish() gives the very rig buildCharacter(look) gives, every attribute array
//    of every model (full, far, crowd, and the suit's) byte for byte, for Brightwater's twelve people and a few looks, also with
//    another rig built between the two steps. The default rig is the same twice over (Geo.build is deterministic).
// 2. boatkit.js: start(id, look) then step() twice gives the boat build(id, look) gives (every mesh's attributes, materials'
//    colours, the triangle count); the player's bow roller is unchanged after each step; an unknown id gives null.
//    2b (Phase 13 task 3.6): ship.js buildBoatModelSteps gives buildBoatModel's model, and start(id, look, { fine: true }) the boat
//    build gives, the fjord boat and the outrigger, with other boats built (and the roller moved) between the steps.
//    2c (Phase 14): ship.js refitBoatModelSteps gives refitBoatModel's model (the fjord boat's fit-out in several parts, the others
//    in at least one), with another boat refitted between every two parts, and between the parts the module's state (the colours,
//    the bow roller) is the caller's; the last part leaves the roller where refitBoatModel leaves it. kitWarm fine: one boat drawn.
// 3. regions/coral/boats.js with a stand-in kit that has start(): one step of a full model a frame at most, the two steps of a
//    boat in frames next to each other, and never two boats finished in frames next to each other.
// 4. prewarm.js homeWarm(): the home warm list is objects only, made once and kept (the same array the second time).
import { createHash } from 'node:crypto';
const THREE = await import('three');
const CH = await import('../../character.js');
const { PEOPLE } = await import('../../regions/coral/people.js');
const LK = await import('../../looks-char.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const hashAttrs = (h, g) => { for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k].array; h.update(k + a.constructor.name + a.length); h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); } if (g.index) { const a = g.index.array; h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); } };

// ---- 1. character rigs
const rigHash = (rig) => {
  const h = createHash('sha256');
  for (const suit of [false, true]) { rig.setSuit(suit); for (const L of [0, 1, 2]) { rig.setLOD(L); hashAttrs(h, rig.mesh.geometry); } }
  rig.setSuit(false); rig.setLOD(0); h.update(JSON.stringify(rig.stats));
  return h.digest('hex');
};
const looks = PEOPLE.map((p) => [p.id, { ...p.look, age: p.age, kit: false }]);
looks.push(['default', {}], ['stout', { build: 'stout', hat: 'cap', hair: 'long' }], ['suit', LK.lookOpts({ ...LK.defaultLook(), dive: LK.WARDROBE.find((w) => w.look && w.look.suit).id })]);
let same = 0; const differ = [], slices = [];
for (const [name, o] of looks) {
  const a = rigHash(CH.buildCharacter(o));
  const job = CH.buildCharacterSteps(o);
  CH.buildCharacter({ palette: 'islander', hair: 'curls', build: 'sturdy' });   // another build between the two steps
  const b = rigHash(job.finish());
  const fine = CH.buildCharacterSteps(o); let n = 0; while (!fine.step(-1)) if (++n % 40 === 0) CH.buildCharacter({ palette: 'islander', hair: 'curls' });   // a slice at every place it may stop, with other rigs built in between
  const c = rigHash(fine.finish()); slices.push(n);
  if (a === b && a === c) same++; else differ.push(name);
}
ok(`two steps give the same rig as one call, byte for byte (${same} of ${looks.length} looks)`, same === looks.length, differ.join(', '));
ok(`and so do slices at every place a build may stop (${Math.min(...slices)} to ${Math.max(...slices)} a rig)`, Math.min(...slices) > 60);
ok('the default rig is the same built twice', rigHash(CH.buildCharacter()) === rigHash(CH.buildCharacter()));
{ const job = CH.buildCharacterSteps({}), r1 = job.finish(); ok('finish() twice returns the one rig', job.finish() === r1); }

// ---- 2. the boat kit
const { createOcean } = await import('../../ocean.js'), { createBoatKit } = await import('../../boatkit.js'), SHIP = await import('../../ship.js');
const kit = createBoatKit({ ocean: createOcean(new THREE.Scene()) });
const boatHash = (b) => {
  const h = createHash('sha256'); let tris = 0;
  b.root.updateMatrixWorld(true);
  b.root.traverse((o) => { h.update(o.name + o.type + o.visible + o.matrixWorld.elements.join(',')); if (!o.geometry) return; hashAttrs(h, o.geometry); tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) h.update(m.type + (m.color ? m.color.getHexString() : '')); });
  return { h: h.digest('hex'), tris };
};
const look = { hull: '#c84a2a', stripe: '#f2e6c8', canvas: '#e8dcc0', name: '' };
const r0 = { ...SHIP.ROLLER };
const one = boatHash(kit.build('outrigger', look));
const job = kit.start('outrigger', look);
const s1 = job.step(), rAfter1 = { ...SHIP.ROLLER }, boat = job.step(), two = boatHash(boat);
ok('start: the first step returns null (the hull model), the second the boat', s1 === null && !!boat && !!boat.root);
ok(`two steps give the same boat as build (${two.tris.toFixed(0)} triangles, b.triangles ${boat.triangles})`, one.h === two.h && one.tris === two.tris);
ok('the bow roller is put back after each step', JSON.stringify(rAfter1) === JSON.stringify(r0) && JSON.stringify({ ...SHIP.ROLLER }) === JSON.stringify(r0));
ok('start of an unknown boat is null', kit.start('no-such-boat') === null);

// ---- 2b. the boat kit's fine steps (Phase 13 task 3.6): the hull model in ship.js buildBoatModelSteps' steps, then the fit-out
{
  const wetA = SHIP.makeHullWet(), wetB = SHIP.makeHullWet();
  const base = boatHash({ root: SHIP.buildBoatModel(null, { wet: wetA }).root });
  const job = SHIP.buildBoatModelSteps(null, { wet: wetB }); let m = null, n = 0;
  while (!(m = job.step())) { n++; kit.build('outrigger', look); }   // another boat built between every two steps
  ok(`buildBoatModelSteps: ${job.steps} steps (BOAT_MODEL_STEPS ${SHIP.BOAT_MODEL_STEPS}) give the model buildBoatModel gives, with other boats built between them`,
    job.steps === SHIP.BOAT_MODEL_STEPS && n + 1 === job.steps && boatHash({ root: m.root }).h === base.h && job.step() === m, `${n + 1} steps`);
  for (const [id, lk] of [['fjordboat', { hull: '#3f5a66', stripe: '#a8483a', canvas: '#e2d6b8', name: '' }], ['outrigger', look]]) {
    const whole = boatHash(kit.build(id, lk));
    const fj = kit.start(id, lk, { fine: true }); let b = null, k = 0, roller = true;
    while (!(b = fj.step())) { k++; roller = roller && JSON.stringify({ ...SHIP.ROLLER }) === JSON.stringify(r0); SHIP.ROLLER.x += 0.5; kit.build('outrigger', look); SHIP.ROLLER.x -= 0.5; }
    roller = roller && JSON.stringify({ ...SHIP.ROLLER }) === JSON.stringify(r0);
    const fine = boatHash(b);
    const parts = k + 1 - SHIP.BOAT_MODEL_STEPS;   // the fit-out's parts (Phase 14: the fjord boat's in several)
    ok(`fine steps: the ${id} in ${k + 1} steps (${parts} for the fit-out) is the boat build gives (${fine.tris.toFixed(0)} triangles), the bow roller put back after each`,
      parts >= (id === 'fjordboat' ? 4 : 1) && parts <= SHIP.REFIT_STEPS_MAX && fine.h === whole.h && fine.tris === whole.tris && roller, `${k + 1} steps`);
  }
  const { kitWarm } = await import('../../boatkit.js');
  ok(`kitWarm: two items a boat, ${SHIP.BOAT_MODEL_STEPS + SHIP.REFIT_STEPS_MAX} with fine`, kitWarm({ boats: ['outrigger'] }).length === 2 && kitWarm({ boats: ['fjordboat'], fine: true }).length === SHIP.BOAT_MODEL_STEPS + SHIP.REFIT_STEPS_MAX);
  // 2c. the fit-out in parts, on its own, with another boat refitted between the parts (Phase 14)
  for (const [tier, look2] of [[SHIP.RIG.findIndex((g) => g.small === 'fjordboat'), { hull: '#3f5a66', stripe: '#a8483a', sail: '#e2d6b8', name: 'Ternen' }], [SHIP.RIG.findIndex((g) => g.small === 'outrigger'), { hull: '#c84a2a' }], [0, {}], [3, { hull: '#20304a', name: 'Kestrel' }]]) {
    const spec = { tier, up: {}, look: look2 }, other = SHIP.buildBoatModel(null);
    const C0 = JSON.stringify(SHIP.C), R0 = JSON.stringify({ ...SHIP.ROLLER });
    const a = SHIP.refitBoatModel(SHIP.buildBoatModel(null), null, spec), Ra = JSON.stringify({ ...SHIP.ROLLER }), ha = boatHash({ root: a.root });
    Object.assign(SHIP.ROLLER, JSON.parse(R0));
    const job = SHIP.refitBoatModelSteps(SHIP.buildBoatModel(null), null, spec); let m = null, n = 0, between = true;
    while (!(m = job.step())) {
      n++; between = between && JSON.stringify(SHIP.C) === C0 && JSON.stringify({ ...SHIP.ROLLER }) === R0;
      SHIP.refitBoatModel(other, null, { tier: (tier + 5) % SHIP.RIG.length, up: {}, look: { hull: '#ff00ff' } }); Object.assign(SHIP.ROLLER, JSON.parse(R0));   // another boat between
    }
    const hb = boatHash({ root: m.root });
    ok(`refitBoatModelSteps: tier ${tier} (${SHIP.RIG[tier].small || 'keelboat'}) in ${n + 1} parts is refitBoatModel's boat, the caller's colours and roller between the parts, the roller as refitBoatModel leaves it after`,
      ha.h === hb.h && between && n + 1 <= SHIP.REFIT_STEPS_MAX && job.step() === m && JSON.stringify(SHIP.C) === C0 && JSON.stringify({ ...SHIP.ROLLER }) === Ra, `${n + 1} parts, between ${between}`);
    Object.assign(SHIP.ROLLER, JSON.parse(R0));
  }
  // 2d. step(ms): the same boats, stopped at every place a builder may stop (ms below nothing), another boat refitted now and then between
  { const UP = Object.fromEntries(Object.entries((await import('../../shipyard.js')).UPGRADES).map(([k, u]) => [k, (u.levels || u.costs || [1, 1, 1]).length || 3]));
    const bad = [], slices = []; const other = SHIP.buildBoatModel(null);
    for (let tier = 0; tier < SHIP.RIG.length; tier++) for (const up of [{}, UP]) {
      const spec = { tier, up, look: { hull: '#3f5a66', name: 'Slice' } }, R0 = { ...SHIP.ROLLER };
      const ha = boatHash({ root: SHIP.refitBoatModel(SHIP.buildBoatModel(null), null, spec).root }).h; Object.assign(SHIP.ROLLER, R0);
      const hull = SHIP.buildBoatModelSteps(null); let m = null, n = 0; while (!(m = hull.step(-1))) n++;
      const job = SHIP.refitBoatModelSteps(m, null, spec); let b = null;
      while (!(b = job.step(-1))) if (++n % 60 === 0) { SHIP.refitBoatModel(other, null, { tier: (tier + 5) % SHIP.RIG.length, up: {}, look: { hull: '#ff00ff' } }); Object.assign(SHIP.ROLLER, R0); }
      slices.push(n); if (boatHash({ root: b.root }).h !== ha) bad.push(tier + (up === UP ? '+' : '')); Object.assign(SHIP.ROLLER, R0);
    }
    ok(`step(ms): all ${SHIP.RIG.length} boats, bare and with every part, are the same built in slices (${Math.min(...slices)} to ${Math.max(...slices)} places to stop)${bad.length ? ': not ' + bad.join(' ') : ''}`, !bad.length); }
  { const items = kitWarm({ boats: ['outrigger'], rigs: [{}], fine: true }), roots = []; let n = 0; globalThis.__tw = { ocean: { look: {} } };
    for (const it of items) { let r; while (typeof (r = it.slow()) === 'symbol') n++; if (r) roots.push(r); }
    ok(`kitWarm by the warmer: a boat and a person, each drawn once, over ${n} slices`, roots.length === 2 && roots.every((r) => r.isObject3D) && n > 2); }
  { const items = kitWarm({ boats: ['fjordboat'], fine: true }), roots = [];
    globalThis.__tw = { ocean: { look: createOcean(new THREE.Scene()).look } };
    for (const it of items) { const r = it(); if (r) roots.push(r); }
    delete globalThis.__tw;
    ok(`kitWarm fine: the fjord boat drawn once, by the item that finishes her (${roots.length})`, roots.length === 1 && roots[0].isObject3D); }
}

// ---- 3. the village boats' near builds, step by step
const B = await import('../../regions/coral/boats.js');
const sysMod = await import('../../regions/coral/systems.js');
{
  let frame = 0; const steps = [];
  const fake = { tierOf: () => 14, build() { throw new Error('build is not used when start is there'); },
    start(id) { let n = 0; const root = new THREE.Group();
      const b = { id, root, set() {}, show(on) { root.visible = !!on; }, dispose() { root.removeFromParent(); } };
      return { step() { n++; steps.push({ frame, done: n === 2 }); return n === 2 ? b : null; } }; } };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), state = { g: { day: 1, time: 10 * 50 } };
  const sys = sysMod.install({ scene, camera, state, clock: { t: 0 }, boatKit: fake }), bt = sys.parts.boats;
  const keep = { ...B.TUNE }; Object.assign(B.TUNE, { prebuild: 1e5, nearIn: 1e5, nearOut: 1e5 });
  const w = B.boatAt(2, 500, {}); camera.position.set(w.x + 50, 3, w.z);
  for (; frame < 40; frame++) sys.update(0.1);
  Object.assign(B.TUNE, keep);
  const perFrame = {}; for (const s of steps) perFrame[s.frame] = (perFrame[s.frame] || 0) + 1;
  const done = steps.filter((s) => s.done).map((s) => s.frame);
  ok(`four full models, two steps each (${steps.length} steps, finished in frames ${done.join(' ')})`, done.length === 4 && steps.length === 8 && bt.boats.every((b) => b.nearBuilt));
  ok('at most one step of a full model a frame', Object.values(perFrame).every((n) => n === 1));
  ok('a boat\'s two steps come in frames next to each other', steps.every((s, i) => !s.done || (i > 0 && steps[i - 1].frame === s.frame - 1 && !steps[i - 1].done)));
  ok('never two boats finished in frames next to each other', done.every((f, i) => i === 0 || f - done[i - 1] > 2));
  sys.dispose();
}

// ---- 4. the home warm list
{ const P = await import('../../prewarm.js'), a = await P.homeWarm(), b = await P.homeWarm();
  ok(`homeWarm: ${a.length} objects, made once and kept`, a.length >= 10 && a.every((o) => o && o.isObject3D) && a === b); }

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
