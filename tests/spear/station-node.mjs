// Phase 14 (snapper): the red snapper waiting at a cleaner station are spear targets. Node only, a few seconds:
//   node --import ./tests/zone/on-index.mjs tests/spear/station-node.mjs
// The player could not aim at red snapper: the station's client fish (critters.js createCleaners, drawn as red snapper) were
// never in critters.spearNear or sealife.fishNear, so the aim never locked on them. This drives a station with a diver
// beside it and checks that:
//   1. every client fish that is out (arriving, waiting, being cleaned) is a spearNear hit: a red snapper, catch.spear, at
//      the place it is drawn, with a real length inside the species' size and a weight from sealife.weightOf;
//   2. a client fish that is away (not drawn) is not a hit;
//   3. take() removes it from the station: it is away, out of the queue, no longer cleaned, gone from spearNear; the rest of
//      the line swims off; the station gets its next customer later;
//   4. in a region the clients are the region's own snapper (bluestripe in the far coral chain, none in the north).
// On main before the fix (27f2f96) check 1 fails: spearNear gave no client fish at all.
import * as THREE from 'three';
const ROOT = new URL('../../', import.meta.url).href;
const imp = (p) => import(ROOT + p);
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ' :: ' + extra}`); if (!cond) fails++; };
let clockMs = 0;
performance.now = () => clockMs;
const { frameBudget } = await imp('lod.js');
const SL = await imp('sealife.js');
const CR = await imp('critters.js');

const groundAt = (x, z) => -(4 + 22 * (0.5 + 0.5 * Math.sin(x * 0.013) * Math.cos(z * 0.017)));
const world = { groundAt, spawn: { x: 0, z: 0, heading: 0 } };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 400);
const state = { g: { day: 1 }, hour: () => 11, emit() {}, save() {} };
const player = { say() {}, facing: 0, mode: 'dive', position: new THREE.Vector3() };
const c = CR.createCritters({ scene, world, camera, state, player, memory: { trust: () => 0, seen() {} } });
const SX = 0, SZ = 0;
c.spawner.add('cleaner', [{ x: SX, z: SZ, yaw: 0 }], 'snapper-test');
let t = 0;
const step = (secs, at) => {
  for (let s = 0; s < Math.round(secs / 0.1); s++) {
    t += 0.1;
    const S = c.systems.cleaners.slots.find((q) => q.on);
    const tx = S ? S.cx : SX, ty = S ? S.cy : groundAt(SX, SZ) + 1, tz = S ? S.cz : SZ;
    const [x, y, z] = at(tx, ty, tz);
    player.position.set(x, y, z); camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld();
    clockMs += 100; frameBudget.begin(); c.update(0.1, t, player.position, 'dive');
  }
};
// a diver 7 m off the station, looking at it (outside the 4 m a diver needs to queue, so the fish keep their turns)
const off = (tx, ty, tz) => [tx + 7, ty + 1, tz];
step(6, off);
const S = c.systems.cleaners.slots.find((q) => q.on);
ok('the cleaner station is out by the diver', !!S);
if (S) {
  const snap = SL.speciesById('snapper');
  const hits = c.spearNear(S.cx, S.cy, S.cz, 12);
  const out = S.clients.filter((q) => q.mode !== 'away');
  const cl = hits.filter((h) => h.client);
  ok('the station has client fish out', out.length >= 2, JSON.stringify(S.clients.map((q) => q.mode)));
  ok('every client fish that is out is a spear target (critters.spearNear)', cl.length === out.length && out.length > 0, `hits ${cl.length}, out ${out.length}`);
  ok('they are red snapper the spear may take', cl.every((h) => h.species.id === 'snapper' && h.species.catch.spear && !h.species.protect), JSON.stringify(cl.map((h) => h.species.id)));
  const near = (h) => out.some((q) => Math.hypot(q.x - h.x, q.y - h.y, q.z - h.z) < 0.5);
  ok('each hit is where its fish is', cl.every(near));
  ok('a real length inside the species\' size and its weight', cl.every((h) => h.length >= snap.size[0] * 0.9 && h.length <= snap.size[1] + 1e-6 && Math.abs(h.weight - SL.weightOf(snap, h.length)) < 0.01),
    JSON.stringify(cl.map((h) => [h.length, h.weight])));
  ok('the hit carries the drawn scale and a body radius', cl.every((h) => h.pop.scale[0] > 1 && h.radius >= 0.15 && h.pop.gone[0] === 0));
  // take the first one in line
  if (cl.length) {
  const h = cl[0], i = h.slot, wasCleaning = S.cleaning;
  h.take();
  ok('take(): it leaves the station (away, out of the queue)', S.clients[i].mode === 'away' && !S.queue.includes(i) && S.cleaning !== i, JSON.stringify({ mode: S.clients[i].mode, queue: S.queue, cleaning: S.cleaning, wasCleaning }));
  ok('take(): it is gone for the aim (pop.gone)', h.pop.gone[0] > 0);
  const after = c.spearNear(S.cx, S.cy, S.cz, 12).filter((q) => q.client);
  ok('take(): it is no longer a spear target', !after.some((q) => q.slot === i), JSON.stringify(after.map((q) => q.slot)));
  ok('take(): the rest of the line swims off', S.clients.every((q, j) => j === i || q.mode === 'away' || q.mode === 'leave'), JSON.stringify(S.clients.map((q) => q.mode)));
  ok('the station counts the catch', c.stats.clientsTaken === 1);
  // the station is visited again later (the taken fish stays away for minutes; others come back from the blue)
  step(240, off);
  ok('the station gets customers again later', S.clients.some((q) => q.mode !== 'away'), JSON.stringify(S.clients.map((q) => q.mode)));
  // a client fish that is away is never a hit
  const awayHit = c.spearNear(S.cx, S.cy, S.cz, 40).filter((q) => q.client).some((q) => S.clients[q.slot].mode === 'away');
  ok('a fish that is away from the station is not a target', !awayHit);
  }
}
// In a region the clients are a snapper the region lists (Phase 13 rule: no home species where a region does not list it):
// bluestripe snapper in the far coral chain, none in the north; home again: red snapper.
const R = await imp('region.js');
const CORAL = (await imp('regions/coral/region.js')).default, NORTH = (await imp('regions/north/region.js')).default;
const clientsIn = (pkg) => {
  R.setRegion(pkg); step(30, off);
  const cs = c.systems.cleaners.clientSp, St = c.systems.cleaners.slots.find((q) => q.on);
  if (!St) return { station: false, sp: cs ? cs.id : null, hits: [] };
  const hits = c.spearNear(St.cx, St.cy, St.cz, 40).filter((q) => q.client);
  return { station: true, sp: cs ? cs.id : null, hits: [...new Set(hits.map((q) => q.species.id))], listed: hits.every((q) => SL.livesHere(q.species)) };
};
const co = clientsIn(CORAL);
ok('far coral chain: the station clients are bluestripe snapper, listed there, and spear targets', co.sp === 'bluestripesnapper' && co.hits.length === 1 && co.hits[0] === 'bluestripesnapper' && co.listed, JSON.stringify(co));
const no = clientsIn(NORTH);
ok('the north: no client species and no client hits', no.sp === null && no.hits.length === 0, JSON.stringify(no));
const ho = clientsIn(R.home());
ok('home again: red snapper', ho.sp === 'snapper' && ho.hits.every((id) => id === 'snapper'), JSON.stringify(ho));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
