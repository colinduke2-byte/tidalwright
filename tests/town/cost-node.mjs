// What Gullhaven costs the frame and the memory: the build from nothing, a standing frame on the quay, and the town let go again.
//   node --import ./tests/zone/on-index.mjs tests/town/cost-node.mjs      Node only, about 20 s. Prints PASS / FAIL lines.
// Counts that do not depend on the machine are pinned tightly (ground samples of a build; what is left after five load / unload cycles).
// Times are the least of several runs, against limits that grow with how slow this machine is just now (a fixed sum, timed beside each run).
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
let hour = 12, added = 0, listeners = 0;
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, paused: false, hour: () => hour, on: () => { listeners++; }, addInteractable: (o) => { added++; return o; } }, { get: (t, k) => (k in t ? t[k] : stub()) });
const player = { mode: 'walk', position: new THREE.Vector3() };
const make = () => { const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(); return { scene, camera, T: createTown({ scene, world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: () => null }) }; };
const least = (n, f) => { let m = Infinity; for (let i = 0; i < n; i++) m = Math.min(m, f()); return m; };
// how slow is this machine now: sines and small arrays, about what a build does (REF: the same on a quiet 4-core cloud machine)
const REF = 30, ref = () => { const t = performance.now(); let a = [], s = 0; for (let i = 0; i < 300000; i++) { a.push(Math.sin(i * 127.1) * 43758.5); if (a.length > 5000) { s += a[17]; a = []; } } return performance.now() - t + (s === 7 ? 1 : 0); };
least(5, ref);
const slowness = () => Math.max(1, least(3, ref) / REF);

// 1. the build from nothing
const quay = make().T.computeLayout().spots.quayRoot, ground = W.groundAt;
let samples = 0; W.groundAt = (x, z) => { samples++; return ground(x, z); };
const near = (o) => { player.position.set(quay.x, quay.y, quay.z); o.camera.position.set(quay.x + 2, quay.y + 2, quay.z + 3); o.camera.lookAt(quay.x + 20, 2, quay.z); o.camera.updateMatrixWorld(true); };
const build = (o) => { let n = 0; near(o); while (!o.T.built && n < 4000) { frameBudget.begin(6); o.T.update(1 / 60); n++; } return n; };
let frames = Infinity, raw = [], asked = 0, first = null;
for (let i = 0; i < 4; i++) { const o = make(), k0 = slowness(); samples = 0; const n = build(o), k = Math.max(1, (k0 + slowness()) / 2); if (!first) first = o; asked = samples; raw.push(n); frames = Math.min(frames, n / k); }
W.groundAt = ground;
ok(asked < 66000, 'a build asks the island for its height at most 66 000 times (123 000 before the memo and the early give-up)', asked);
if (process.env.REF) console.log('ref', least(20, ref).toFixed(1));
ok(frames < 450, 'a build from nothing, the layout included, takes under 450 updates (about 7 s; it starts 1600 m out and is first shown at 750 m, over a minute of sailing; 300 before the rooms had keepers and guests) (this machine\'s speed taken out)', `${Math.round(frames)} (counted ${raw.join(', ')})`);

// 2. a frame of the standing town, everyone about
const o = first, T = o.T; near(o);
{ // each in their own clothes: the day plan once wrote the turn of the head over the look, and all fourteen were built as the default player
  const own = T.folk.filter((F) => F.rig && F.wear?.palette?.shirt === F.rig.palette.shirt && F.rig.palette.noKit), kinds = new Set(T.folk.map((F) => F.rig && [F.rig.palette.shirt, F.rig.palette.hair, F.rig.hatKind].join()));
  ok(T.folk.length === 14 && own.length === 14 && kinds.size === 14, 'the fourteen townsfolk wear their own clothes, no two alike', { own: own.length, kinds: kinds.size }); }
for (const [h, night] of [[12, 0], [20.4, 1]]) {
  hour = h; SHARED.night.value = night; for (let i = 0; i < 600; i++) T.update(1 / 60);
  const nodes = () => { let n = 0; o.scene.traverse(() => n++); return n; }, n0 = nodes(), k = slowness();
  const ms = least(4, () => { const a = []; for (let i = 0; i < 300; i++) { const t = performance.now(); T.update(1 / 60); a.push(performance.now() - t); } return a.sort((x, y) => x - y)[150]; });
  ok(ms < 0.8 * k, `the town's update on the quay at ${h}: median under 0.8 ms`, `${ms.toFixed(3)} ms, ${T.stats.folk} people out`);
  const n1 = nodes() - n0; ok(n1 <= 6, 'and the scene does not grow while it stands (a first use of a tool or a lantern adds its one shared mesh)', n1);
}

// 3. five times away and back: every geometry of the near and the far town is let go, and nothing piles up
const gone = new WeakSet(), drop = THREE.BufferGeometry.prototype.dispose; THREE.BufferGeometry.prototype.dispose = function () { gone.add(this); return drop.call(this); };
const shapes = () => { const s = new Set(); o.scene.traverse((m) => { if (m.geometry && !/^character/.test(m.name)) s.add(m.geometry); }); return s; };
const away = () => { player.position.set(quay.x + 30000, 0, quay.z); o.camera.position.copy(player.position); for (let i = 0; i < 40; i++) { frameBudget.begin(6); T.update(1 / 60); } };
let fresh = 0; const shared = new Set(), left = [], kept = [], refs = [], a0 = added, l0 = listeners;
for (let i = 0; i < 5; i++) {
  build(o); for (let k = 0; k < 40; k++) T.update(1 / 60);
  const was = shapes(), stay = []; refs.push(new WeakRef(T.parts.mesh)); away(); const now = shapes(); for (const g of was) if (!now.has(g) && !gone.has(g)) stay.push(g);
  kept.push(stay.length); if (i && stay.some((g) => !shared.has(g))) fresh++; for (const g of stay) shared.add(g); let c = 0; o.scene.traverse(() => c++); left.push(c);
}
ok(!T.built && !T.farBuilt, 'far away the town is unloaded');
ok(!fresh && kept[0] <= 4, 'each unload lets go of every geometry it takes out of the scene, but for the shared shapes (the same few each time)', kept);
ok(left.every((n) => n === left[0]), 'the scene is as it was after each', left);
ok(added === a0 && listeners === l0, 'no prompt and no listener is added twice', { prompts: added - a0, listeners: listeners - l0 });
if (globalThis.gc) { await new Promise((r) => setTimeout(r, 20)); gc(); await new Promise((r) => setTimeout(r, 20)); gc(); ok(refs.every((r) => !r.deref()), 'and the unloaded town is out of memory (--expose-gc)', refs.map((r) => !r.deref())); }
console.log(fails ? `FAIL (${fails})` : 'ALL PASS'); process.exit(fails ? 1 : 0);
