// Node checks for the reef's named schools (Phase 9, workstream F: reef-life.js createSchools, REEF_FISH).
// Run from the repo root: node --import ./tests/reef/register.mjs tests/reeffish/schools-node.mjs
//   1. every kind in REEF_FISH is a field guide species, and the home reef has all seven
//   2. no clownfish on any reef profile (they are Indo-Pacific; the home sea is Caribbean)
//   3. the schools stay one draw call and a small triangle cost (the old swarm: one mesh, ~2,000 fish of 44 triangles)
//   4. by day the squirrelfish are hidden and the wrasse are out; at night the wrasse are under the sand, the squirrelfish
//      are out and the grunt schools have moved off their ledges toward the sand
//   5. no fish ever drawn at a bad position (NaN, above the sea, far below the ground)
//   6. a diver looking at the schools logs each species as seen (onReefSighting), at most once per 90 s per species
//   7. a fast diver through a wrasse cloud makes the fish move off (none left within 0.4 m of the mask)
//   8. the fish's tail fan is straight behind the body (no yaw), the dorsal fin on top
//   9. seen from the boat (far schools moved every other frame) the mesh never blinks out
//  10. an outer reef with big heads (r 8 m) stays within the fish budget
import * as THREE from 'three';
const { createWorld } = await import('../../world.js');
const { SHARED } = await import('../../shared.js');
const RL = await import('../../reef-life.js');
const { default: SPECIES } = await import('../../species/index.js');   // the home sea's field guide (far coral kept apart)
let bad = 0; const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const pass = (m) => console.log('ok  ', m);
const scene = new THREE.Scene(), w = createWorld(scene);
const cam = new THREE.PerspectiveCamera(60, 1.78, 0.1, 400);
const seen = [];
RL.onReefSighting((id) => seen.push([T, id]));
let T = 0;

// 1.
const K = RL.REEF_FISH.kinds;
for (const k of K) if (!SPECIES.find((s) => s.id === k.id)) fail(`REEF_FISH kind ${k.id} is not a field guide species`);
const life = RL.createReefLife({ scene, world: w, camera: cam });
const S = life.systems.swarms, tally = life.stats.counts.schools;
console.log('fish per species:', JSON.stringify(tally), 'total', S.count);
for (const k of K) if (!(tally[k.id] > 0)) fail(`no ${k.id} on the home reef`);
if (S.mesh.name !== 'reeflife-swarm') fail('mesh name changed: ' + S.mesh.name);
// 2.
if (life.systems.clown || life.stats.counts.clownfish) fail('clownfish still on the home reef');
let clownMesh = 0; scene.traverse((o) => { if (o.name === 'reeflife-clownfish') clownMesh++; });
if (clownMesh) fail('a clownfish mesh is in the scene');
// 3.
const tri = S.mesh.geometry.index.count / 3;
console.log('triangles per fish', tri, 'all fish', tri * S.count);
if (tri > 80) fail(`a school fish costs ${tri} triangles (budget 80)`);
if (tri * S.count > 160000) fail(`schools cost ${tri * S.count} triangles (budget 160k)`);
if (S.count > 2600 || S.count < 600) fail(`fish count ${S.count} out of range 600..2600`);
let meshes = 0; life.root.traverse((o) => { if (o.name === 'reeflife-swarm') meshes++; }); if (meshes !== 1) fail(`${meshes} school meshes (one draw call wanted)`);
pass('species, clownfish, budget');

// run helper: camera above a head looking down at it, diver at d
const hd = S.heads[0];
const arr = S.mesh.instanceMatrix.array;
const kindOf = (i) => K[S.mesh.geometry.getAttribute('aKind').array[i * 2]].id;
function run(secs, night, diver, mode = 'dive', look = hd) {
  SHARED.night.value = night;
  for (let f = 0; f < secs * 30; f++) {
    T += 1 / 30;
    const p = typeof diver === 'function' ? diver(T) : diver;
    cam.position.set(p.x, p.y + 0.3, p.z - 3); cam.lookAt(look.x, look.y + 1, look.z); cam.updateMatrixWorld();
    life.update(1 / 30, T, p, mode);
  }
}
function shown(id) { let n = 0; for (let i = 0; i < S.count; i++) if (kindOf(i) === id && arr[i * 16 + 13] > -9000 && arr[i * 16] !== 0) n++; return n; }
function badPos() {
  let b = 0;
  for (let i = 0; i < S.count; i++) { const o = i * 16; if (arr[o + 13] < -9000) continue; const x = arr[o + 12], y = arr[o + 13], z = arr[o + 14];
    if (!Number.isFinite(x + y + z) || y > -0.2 || y < w.groundAt(x, z) - 1.5) { b++; if (process.env.DIAG) console.log('  bad', kindOf(i), x.toFixed(1), y.toFixed(2), z.toFixed(1), 'ground', w.groundAt(x, z).toFixed(2)); } }
  return b;
}
const away = { x: hd.x, y: hd.y + 6, z: hd.z - 9 };
// 4. day
run(4, 0, away);
const day = Object.fromEntries(K.map((k) => [k.id, shown(k.id)]));
console.log('drawn by day', JSON.stringify(day));
if (day.squirrelfish) fail(`${day.squirrelfish} squirrelfish out by day`);
if (!day.blueheadwrasse) fail('no wrasse out by day');
if (badPos()) fail(`${badPos()} fish at bad positions by day`);
const grunt = S.groups.find((g) => g.mode === 'hang'), gDay = { x: grunt.cx, z: grunt.cz };
// night
run(20, 1, away);
const nightC = Object.fromEntries(K.map((k) => [k.id, shown(k.id)]));
console.log('drawn at night', JSON.stringify(nightC));
if (nightC.blueheadwrasse) fail(`${nightC.blueheadwrasse} wrasse out at night (they sleep under the sand)`);
if (!nightC.squirrelfish) fail('no squirrelfish out at night');
const moved = Math.hypot(grunt.cx - gDay.x, grunt.cz - gDay.z), want = Math.hypot(grunt.nx - grunt.hx, grunt.nz - grunt.hz);
console.log(`grunt school moved ${moved.toFixed(1)} m at night (night spot ${want.toFixed(1)} m off)`);
if (moved < want * 0.6) fail('grunts did not move toward the sand at night');
if (badPos()) fail(`${badPos()} fish at bad positions at night`);
pass('day and night');
// 6. sightings: dive close over the first heads for a while by day
run(8, 0, away);
seen.length = 0;
const near = { x: hd.x, y: hd.y + hd.r + 1.5, z: hd.z - 2 };
run(10, 0, near);
const ids = new Set(seen.map((s) => s[1]));
console.log('logged as seen:', [...ids].join(', '));
if (!ids.has('blueheadwrasse')) fail('wrasse not logged when the diver hangs over their head');
const counts = {}; for (const [, id] of seen) counts[id] = (counts[id] ?? 0) + 1;
for (const [id, c] of Object.entries(counts)) if (c > 1) fail(`${id} logged ${c} times in 10 s`);
run(95, 0, near);
const again = seen.filter((s) => s[1] === 'blueheadwrasse').length;
if (again < 2) fail('wrasse not logged again after 90 s');
pass('sightings');
// 7. a fast swim through a wrasse cloud
const cloud = S.groups.find((g) => g.mode === 'cloud' && g.h === 0);
let close = 0;
run(2, 0, (t) => ({ x: cloud.cx - 6 + ((t * 2.5) % 12), y: cloud.cy + 0.8, z: cloud.cz }));
SHARED.night.value = 0;
for (let f = 0; f < 60; f++) {
  T += 1 / 30; const p = { x: cloud.cx - 6 + ((T * 2.5) % 12), y: cloud.cy + 0.8, z: cloud.cz };
  cam.position.set(p.x - 3, p.y + 0.3, p.z); cam.lookAt(p.x, p.y, p.z); cam.updateMatrixWorld(); life.update(1 / 30, T, p, 'dive');
  for (let i = cloud.i0; i < cloud.i1; i++) { const o = i * 16; if (arr[o + 13] < -9000) continue; if (Math.hypot(arr[o + 12] - p.x, arr[o + 13] - p.y, arr[o + 14] - p.z) < 0.4) close++; }
}
console.log('fish-frames within 0.4 m of a fast diver:', close);
if (close > 6) fail('wrasse do not move off a fast diver');
pass('reactions');
// 8.
{ const pos = S.mesh.geometry.attributes.position, ap = S.mesh.geometry.getAttribute('aP'); let tx = 0, tz = 1, dy = 0;
  for (let i = 0; i < pos.count; i++) { const w4 = ap.getW(i); if (w4 > 0.5 && w4 < 1.5) { tx = Math.max(tx, Math.abs(pos.getX(i))); tz = Math.min(tz, pos.getZ(i)); } if (w4 > 1.5) dy = Math.max(dy, pos.getY(i)); }
  console.log(`tail: widest x ${tx.toFixed(3)}, back edge z ${tz.toFixed(3)}; dorsal top y ${dy.toFixed(3)}`);
  if (tx > 0.04) fail('the tail fan is turned sideways'); if (tz > -0.5 || tz < -0.56) fail('the tail fan is not at the back (z about -0.52)'); if (dy < 0.24) fail('dorsal fin too low for the squirrelfish tips'); }
// 9.
{ SHARED.night.value = 1; let blink = 0; const boat = { x: hd.x - 30, y: 1.5, z: hd.z - 30 };
  for (let f = 0; f < 60; f++) { T += 1 / 60; cam.position.set(boat.x, 4, boat.z); cam.lookAt(hd.x, hd.y, hd.z); cam.updateMatrixWorld(); life.update(1 / 60, T, boat, 'helm'); if (f > 2 && !S.mesh.visible) blink++; }
  console.log('frames the schools blinked out from the boat:', blink); if (blink) fail('the school mesh blinks out on skipped frames'); }
// 10.
{ const big = { heads: Array.from({ length: 30 }, (_, i) => ({ x: 2000 + (i % 6) * 20, y: -12, z: -1300 + ((i / 6) | 0) * 20, r: 8 })) };
  const site = RL.createReefLife({ scene: new THREE.Scene(), world: w, camera: cam, anchors: big, profile: 'wall', centre: { x: 2050, z: -1260 } });
  const n = site.systems.swarms.count; console.log('fish on an outer reef of 8 m heads:', n);
  if (n > 2600) fail(`outer reef school fish ${n} over 2600`); if (site.systems.clown) fail('clownfish on an outer reef'); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
