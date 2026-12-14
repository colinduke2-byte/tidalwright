// Life at the sea surface with no page (Phase 9, wave 2 G): the rules in surfacelife-rules.js, pelagic.js run in node on a
// made-up sea (flying fish off a boat under way, turtles breathing, the shallows' rays, turtles and fry, tuna leaping out of
// a bait ball, the water rings), the budget, the birds' hooks and the cold-water birds kept to Stillwater Rock.
// Prints PASS or FAIL per check and exits 1 on a failure.
//   node tests/surface/rules.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
// one fixed seed for Math.random (the modules below take their behaviour randomness from it), so a check that counts rare
// events (a frigatebird's chase) gives the same answer every run; SURFACE_SEED=n tries another
{ let a = Number(process.env.SURFACE_SEED || 1) >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const THREE = await import('three');
const SL = await import('../../surfacelife-rules.js');
const { SURFACE } = SL;
const { createPelagic } = await import('../../pelagic.js');
const { createRipples } = await import('../../ripples.js');
const BD = await import('../../birding.js');
const { BIRD_BY_ID, workMixFor, createBirds } = await import('../../birds.js');
const { BIRD_NOTES } = await import('../../bird-notes.js');
const { ISLANDS } = await import('../../atlas.js');
const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const TAU = Math.PI * 2, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
SHARED.night.value = 0;

// ---------------------------------------------------------------- the pure rules
{
  let up = true, top = 0;
  for (let i = 0; i <= 100; i++) { const y = SL.glideY(i / 100, 1); top = Math.max(top, y); if (y < -1e-9) up = false; }
  ok('a flying fish glide leaves and enters the water at the sea and stays above it in between', SL.glideY(0, 1) === 0 && Math.abs(SL.glideY(1, 1)) < 1e-9 && up && top > 0.85 && top <= 1);
  ok('the glide climbs nose up at the start and drops nose down at the end', SL.glidePitch(0.05, 1, 40) < 0 && SL.glidePitch(0.92, 1, 40) > 0);
  ok('a leap is a parabola: top h half way, nose up going out and down coming in', Math.abs(SL.leapY(0.5, 1.2) - 1.2) < 1e-9 && SL.leapPitch(0.1, 1, 5, 1) < 0 && SL.leapPitch(0.9, 1, 5, 1) > 0);
  const kinds = new Set(); for (let i = 0; i < 2000; i++) { const k = SL.shallowKind(-1 - (i % 40) / 5, (i * 0.6180339) % 1); if (k) kinds.add(k); }
  ok('the shallows can hold turtles, stingrays, eagle rays and fry', ['turtle', 'stingray', 'eagleray', 'fry'].every((k) => kinds.has(k)), [...kinds].join());
  ok('nothing lives in the shallow layer on land or past 9 m (the open-water cells have that)', SL.shallowKind(0.5, 0.01) === null && SL.shallowKind(-12, 0.01) === null);
  let stingDeep = false; for (let i = 0; i < 1000; i++) { const gy = -0.95 - i * 0.008; if (SL.shallowKind(gy, 0.14) === 'stingray' && gy < SURFACE.shallow.stingDepth) stingDeep = true; }
  ok('stingrays only lie in water shallower than 5.5 m', !stingDeep);
  ok('an eagle ray cruises between 0.8 and 6 m down', SL.eagleDepth(-1) === -0.8 && SL.eagleDepth(-30) === -6 && SL.eagleDepth(-6) === -3);
  ok('a breathing turtle sits with its shell just awash', SL.breathY(0.4) < 0.4 && SL.breathY(0.4) > 0.2);
  const C = SURFACE.cold, kp = ISLANDS.find((I) => I.id === 'kelprock');
  ok('the cool water is the Stillwater Rock kelp forest', SL.isColdWater(kp.x, kp.z) && SL.isColdWater(C.x + C.r * 0.9, C.z) && !SL.isColdWater(0, 0));
}

// ---------------------------------------------------------------- the budget (docs/SHOWCASE-REVIEW.md: at most 15 k triangles and 4 draw calls)
const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000);
function sea(ground, landmarks = null, boat = null) {
  const scene = new THREE.Scene(), world = { groundAt: ground };
  const ocean = { heightAt: (x, z, t) => 0.25 * Math.sin(x * 0.05 + t * 0.9) };
  const p = createPelagic({ scene, world, ocean, camera, boat, landmarks, birds: false }); p.seed(11);
  return { p, scene, ocean };
}
{
  const { p, scene } = sea(() => -40), P = p.pools;
  const added = SL.worstCase([
    { cap: P.turtle.cap - 16, tris: P.turtle.tri, calls: 0 },   // 16 turtles before Phase 9
    { cap: P.stingray.cap, tris: P.stingray.tri }, { cap: P.eagleray.cap, tris: P.eagleray.tri }, { cap: P.tunny.cap, tris: P.tunny.tri },
    { cap: SURFACE.ripples.cap, tris: 2 },
  ]);
  ok(`worst case the surface life adds at most ${SURFACE.budget.tris} triangles and ${SURFACE.budget.calls} draw calls`, added.tris <= SURFACE.budget.tris && added.calls <= SURFACE.budget.calls, `${added.tris} triangles, ${added.calls} calls`);
  let meshes = 0; scene.traverse((o) => { if (o.isInstancedMesh && /pelagic-(stingray|eagleray|tunny)|surface-ripples/.test(o.name)) meshes++; });
  ok('the new animals and the rings are four instanced meshes', meshes === 4, String(meshes));
  ok('no new mesh casts a shadow', [P.stingray, P.eagleray, P.tunny].every((q) => !q.mesh.castShadow) && !p.ripples.mesh.castShadow);
}

// ---------------------------------------------------------------- flying fish off a boat under way
{
  const boat = { position: new THREE.Vector3(0, 0, 0), heading: 0.6, speed: 6 };
  const { p } = sea(() => -40, null, boat);
  const seen = new Map(); let launchAhead = 0, launches = 0, maxRun = 0, inAir = 0, fanOk = 0;
  const dt = 1 / 30;
  for (let i = 0; i < 30 * 120; i++) {
    const t = i * dt; boat.position.x += Math.sin(boat.heading) * boat.speed * dt; boat.position.z += Math.cos(boat.heading) * boat.speed * dt;
    camera.position.set(boat.position.x, 4, boat.position.z);
    p.update(dt, t, boat.position, 'helm');
    const ff = p.flyingFish([]); inAir = Math.max(inAir, ff.length);
    for (const f of ff) {
      const key = `${Math.round(f.yaw * 1e4)}:${Math.round(f.v * 1e3)}`;
      let r = seen.get(key);
      if (!r) {
        r = { x0: f.x, z0: f.z, x: f.x, z: f.z, n: 0 }; seen.set(key, r); launches++;
        const dx = f.x - boat.position.x, dz = f.z - boat.position.z;
        if (dx * Math.sin(boat.heading) + dz * Math.cos(boat.heading) > 0) launchAhead++;
        const off = Math.abs(wrap(f.yaw - boat.heading)); if (off > 0.2 && off < 1.1) fanOk++;
      }
      r.x = f.x; r.z = f.z; r.n++; maxRun = Math.max(maxRun, Math.hypot(r.x - r.x0, r.z - r.z0));
    }
  }
  ok('flying fish come up in bursts while the boat is under way over deep water', launches >= 20 && inAir >= 4, `${launches} fish, up to ${inAir} in the air`);
  ok('they come up ahead of the bow', launchAhead / launches > 0.9, `${launchAhead}/${launches}`);
  ok('they fan out away from the boat\'s line', fanOk / launches > 0.8, `${fanOk}/${launches}`);
  ok('some flying fish touch down, beat the tail on the water and glide again', p.stats.flyTaxi >= 0.15 * launches / 2 && p.stats.flyTaxi < launches, `${p.stats.flyTaxi} of ${launches}`);
  ok('a glide carries a fish 20 m or more, and with a second glide after touching down no more than about 130 m', maxRun > 20 && maxRun < 130, maxRun.toFixed(1) + ' m');
  ok('fish leave rings on the water as they go in and out', p.ripples.stats.added > launches, `${p.ripples.stats.added} rings`);
  // a stopped boat scares none up
  const b2 = { position: new THREE.Vector3(0, 0, 0), heading: 0, speed: 0.5 }, s2 = sea(() => -40, null, b2);
  let any = 0; for (let i = 0; i < 600; i++) { s2.p.update(1 / 30, i / 30, b2.position, 'helm'); any += s2.p.flyingFish([]).length; }
  ok('a boat at rest scares up no flying fish', any === 0);
}

// ---------------------------------------------------------------- the shallows: turtles, rays, fry
{
  const ground = (x, z) => -1.6 - 3.2 * (1 + Math.sin(x / 70) * Math.cos(z / 60));   // 1.6 to 8 m everywhere
  const { p, ocean } = sea(ground);
  const kinds = {}; let stingOff = 0, stingN = 0, eagleOff = 0, eagleN = 0, eagleLeapMax = -9, breathOk = 0, breathN = 0, turtleBelow = 0;
  let maxRate = 0, maxAcc = 0;
  const prevP = new Map();
  const dt = 1 / 30, focus = new THREE.Vector3();
  // the agents themselves: read the instance matrices of the new pools
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const sample = (pool, f) => { for (let k = 0; k < pool.mesh.count; k++) { pool.mesh.getMatrixAt(k, m); m.decompose(pos, q, sc); if (pos.y > -9000 && sc.x > 0) f(pos); } };
  for (let i = 0; i < 30 * 400; i++) {
    const t = i * dt; focus.set((i * dt) * 4, 0, 0); camera.position.set(focus.x, 3, focus.z + 10);
    p.update(dt, t, focus, 'swim');
    sample(p.pools.eagleray, (v) => { eagleLeapMax = Math.max(eagleLeapMax, v.y - ocean.heightAt(v.x, v.z, t)); });
    if (i % 15) continue;
    for (const g of p.groups()) kinds[g.kind] = (kinds[g.kind] || 0) + 1;
    sample(p.pools.stingray, (v) => { stingN++; if (Math.abs(v.y - ground(v.x, v.z)) > 0.5) stingOff++; });
    sample(p.pools.eagleray, (v) => { eagleN++; if (v.y < ground(v.x, v.z) + 0.3) eagleOff++; });
  }
  for (let i = 0; i < 30 * 200; i++) {
    const t = 400 + i * dt; focus.set(1600 + i * dt * 2, 0, 0); camera.position.set(focus.x, 3, focus.z + 10);
    p.update(dt, t, focus, 'swim');
    sample(p.pools.stingray, (v) => { stingN++; if (Math.abs(v.y - ground(v.x, v.z)) > 0.5) stingOff++; });
    sample(p.pools.eagleray, (v) => { eagleN++; const s = ocean.heightAt(v.x, v.z, t); if (v.y < ground(v.x, v.z) + 0.3) eagleOff++; eagleLeapMax = Math.max(eagleLeapMax, v.y - s); });
    sample(p.pools.turtle, (v) => { const s = ocean.heightAt(v.x, v.z, t); if (v.y > SL.breathY(s) - 0.12) { breathN++; if (v.y <= SL.breathY(s) + 0.06) breathOk++; } if (v.y < ground(v.x, v.z) + 0.3) turtleBelow++; });
    // pitch of each turtle: rate and acceleration (tests/anim/turtlebreath.mjs checks the same in the browser)
    for (let k = 0; k < p.pools.turtle.mesh.count; k++) {
      p.pools.turtle.mesh.getMatrixAt(k, m); m.decompose(pos, q, sc); if (pos.y < -9000 || !(sc.x > 0)) { prevP.delete(k); continue; }
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q), pitch = Math.asin(Math.max(-1, Math.min(1, fwd.y)));
      const pr = prevP.get(k);
      if (pr && Math.hypot(pos.x - pr.x, pos.z - pr.z) < 0.2) { const r = (pitch - pr.p) / dt; maxRate = Math.max(maxRate, Math.abs(r)); if (pr.r != null) maxAcc = Math.max(maxAcc, Math.abs(r - pr.r) / dt); prevP.set(k, { x: pos.x, z: pos.z, p: pitch, r }); }
      else prevP.set(k, { x: pos.x, z: pos.z, p: pitch, r: null });
    }
  }
  ok('the shallows fill with stingrays, eagle rays, turtles and fry as you swim along', ['stingray', 'eagleray', 'shallow-turtle', 'fry'].every((k) => kinds[k] > 0), JSON.stringify(kinds));
  ok('stingrays lie on or glide just over the sand', stingN > 50 && stingOff === 0, `${stingOff}/${stingN} off the bottom`);
  ok('eagle rays never touch the bottom', eagleN > 50 && eagleOff === 0, `${eagleOff}/${eagleN}`);
  ok('an eagle ray near the swimmer leaps clear of the water by day', eagleLeapMax > 0.5 && p.stats.eagleLeaps > 0, `${p.stats.eagleLeaps} leaps, up to ${eagleLeapMax.toFixed(2)} m`);
  ok('a breathing turtle keeps its shell awash (the head is out, the body is not lifted out)', breathN > 20 && breathOk === breathN, `${breathOk}/${breathN}`);
  ok('turtles in the shallows keep off the bottom', turtleBelow === 0, String(turtleBelow));
  ok('a turtle\'s pitch turns smoothly (under 1 rad/s, under 10 rad/s²)', maxRate < 1 && maxAcc < 10, `${maxRate.toFixed(2)} rad/s, ${maxAcc.toFixed(1)} rad/s²`);
  const balls = p.baitBalls([]);
  ok('fry patches near the beaches are offered to the birds as inshore bait', balls.some((b) => b.kind === 'fry' && b.inshore === true), JSON.stringify(balls.map((b) => b.kind)));
  ok('inshore fry are worked by pelicans and laughing gulls, the open sea by its own birds', workMixFor({ x: 0, z: 0, inshore: true }) === 'inshore' && workMixFor({ x: 0, z: 0 }) !== 'inshore');
}

// ---------------------------------------------------------------- tuna leaping out of a bait ball
{
  const landmarks = { lifeSpots: () => [{ id: 'test', x: 0, z: 0, r: 60, gy: -40, life: { bait: 1 } }] };
  const { p } = sea(() => -40, landmarks);
  let leaps = 0, top = -9, was = 0; const focus = new THREE.Vector3(10, 0, 10); camera.position.set(20, 4, 20);
  for (let i = 0; i < 30 * 60; i++) {
    p.update(1 / 30, i / 30, focus, 'helm');
    const n = p.stats.byKind.tunny || 0; if (n > was) leaps += n - was; was = n;
    const P = p.pools.tunny, m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (let k = 0; k < P.mesh.count; k++) { P.mesh.getMatrixAt(k, m); v.setFromMatrixPosition(m); if (v.y > -9000) top = Math.max(top, v.y); }
  }
  ok('little tunny leap out of a bait ball near you', leaps >= 10 && top > 0.3, `${leaps} leaps, top ${top.toFixed(2)} m`);
  camera.position.set(5000, 4, 5000);
  const before = p.ripples.stats.added; for (let i = 0; i < 30 * 30; i++) p.update(1 / 30, 60 + i / 30, focus, 'helm');
  ok('a ball far from the camera costs nothing: no leaps and no rings', (p.stats.byKind.tunny || 0) === 0 && p.ripples.stats.added === before);
}

// ---------------------------------------------------------------- the rings themselves
{
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); cam.position.set(0, 5, 0);
  const r = createRipples({ scene, ocean: { heightAt: () => 0.3 }, camera: cam });
  r.add(2, 3, 1, 'ring'); r.add(-4, 1, 1, 'splash'); r.add(1, 1, 1, 'wade'); r.update(0.016);
  ok('rings ride the sea and are drawn after it', r.stats.live === 3 && r.mesh.visible && r.mesh.renderOrder >= 2 && Math.abs(r.mesh.instanceMatrix.array[13] - 0.34) < 1e-6);
  ok('a ring far from the camera is not made', r.add(900, 0, 1) === false);
  for (let i = 0; i < 300; i++) r.update(0.02);
  ok('rings fade and free their place', r.stats.live === 0 && !r.mesh.visible);
  for (let i = 0; i < SURFACE.ripples.cap + 20; i++) r.add(i % 10, 0, 1);
  r.update(0.01);
  ok('more rings than places: the oldest make way, never more than the cap', r.stats.live === SURFACE.ripples.cap && r.mesh.count <= SURFACE.ripples.cap, `${r.stats.live} live, ${r.stats.dropped} dropped`);
  const r2 = createRipples({ scene, ocean: { heightAt: (x, z, t) => Math.sin(t) }, camera: cam });
  r2.update(0.016, 100); r2.add(0, 0, 1); r2.update(0.016, 100.5);
  ok('rings ride the same wave phase as the sea (the game clock)', Math.abs(r2.mesh.instanceMatrix.array[13] - (Math.sin(100.5) + 0.04)) < 1e-6 && r2.stats.live >= 1);
  cam.position.y = -2; r.update(0.01);
  ok('under water the rings are not drawn', !r.mesh.visible);
}

// ---------------------------------------------------------------- the birds' side: piracy, bow boobies on flying fish, pelicans on fry, wading rings
{
  const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 3000); cam.position.set(0, 4, 0);
  const boat = { position: new THREE.Vector3(0, 0, 2000), heading: 0, speed: 6 };   // well out from any island, so the bow boobies come
  let rings = 0, inshore = false, fishOn = false;
  const fish = [{ x: 0, y: 0.8, z: 40, yaw: 0.4, v: 14 }];
  const pel = { setBirds() {}, groups: () => [], ripples: { add() { rings++; } },
    baitBalls: (o) => { o.length = 0; o.push({ x: 300, z: 0, y: -1, inshore }); return o; },
    flyingFish: (o) => { o.length = 0; if (fishOn) { fish[0].x = boat.position.x; fish[0].z = boat.position.z + 40; o.push(fish[0]); } return o; } };
  const b = createBirds({ scene: new THREE.Scene(), world: { groundAt: () => -40 }, ocean: { heightAt: () => 0 }, camera: cam, boat, pelagic: pel });
  const focus = new THREE.Vector3();
  const run = (s, t0) => { for (let i = 0; i < 30 * s; i++) { boat.position.z += boat.speed / 30; focus.copy(boat.position); cam.position.set(boat.position.x, 4, boat.position.z); b.update(1 / 30, t0 + i / 30, focus, 'helm'); } };
  fishOn = false; run(60, 0); const before = b.stats.fishDives || 0;
  fishOn = true; run(60, 60);
  ok('boobies at the bow dive where real flying fish are', (b.stats.fishDives || 0) - before >= 3, `${(b.stats.fishDives || 0) - before} dives on flying fish in a minute`);
  // a working flock over an open-sea ball, the boat lying still beside it
  boat.speed = 0; boat.position.set(290, 0, 0);
  run(600, 120);   // ten minutes: about six chases on average, so none at all would mean it is broken, not unlucky
  ok('the frigatebird over a working flock robs the boobies now and then', (b.stats.piracy || 0) >= 1, `${b.stats.piracy || 0} chases in ten minutes`);
  const work = b._test.groups.filter((G) => G.kind === 'work');
  ok('an open-sea ball is worked by boobies and terns, no pelicans', work.length >= 1 && !work.some((G) => G.members.some((a) => a.B.id === 'pelican')));
  inshore = true; b._test.groups.length = 0; run(5, 720);
  const shore = b._test.groups.filter((G) => G.kind === 'work' && G.inshore);
  ok('inshore fry are worked by brown pelicans and laughing gulls', shore.length === 1 && shore[0].members.filter((a) => a.B.id === 'pelican').length >= 2 && shore[0].members.some((a) => a.B.id === 'laughing'));
  // a flamingo standing in 30 cm of water, then walking
  const E = b._test.E, fl = { B: BIRD_BY_ID.flamingo, st: 'freeze', vis: true, x: 10, y: -0.3, z: 10, s: 1 };
  const E2 = Object.assign(Object.create(E), { g: () => -0.3, sea: () => 0 });
  const r0 = rings; for (let i = 0; i < 30 * 20; i++) b._test.wadeRings(fl, 1 / 30, E2);
  const still = rings - r0; for (let i = 0; i < 30 * 20; i++) { fl.x += 0.4 / 30; b._test.wadeRings(fl, 1 / 30, E2); }
  const walking = rings - r0 - still;
  ok('a wading bird leaves rings round its legs, more often while it walks', still >= 3 && walking > still, `${still} standing, ${walking} walking in 20 s`);
  const dry = { B: BIRD_BY_ID.flamingo, st: 'freeze', vis: true, x: 0, y: 1, z: 0, s: 1 }, E3 = Object.assign(Object.create(E), { g: () => 1, sea: () => 0 }), r1 = rings;
  for (let i = 0; i < 300; i++) b._test.wadeRings(dry, 1 / 30, E3);
  ok('no rings on dry land', rings === r1);
}

// ---------------------------------------------------------------- the cold-water birds keep to Stillwater Rock
{
  const kp = ISLANDS.find((I) => I.id === 'kelprock');
  const moved = SURFACE.coldBirds.every((id) => BD.VAGRANTS[id] && BD.VAGRANTS[id].isle === 'kelprock');
  ok('every cold-water bird visits only Stillwater Rock', moved, SURFACE.coldBirds.filter((id) => BD.VAGRANTS[id].isle !== 'kelprock').join());
  let outside = 0, cold = 0;
  for (let d = 1; d <= 20000; d++) { const v = BD.vagrantFor(d, true); if (v && SURFACE.coldBirds.includes(v.id)) { cold++; if (!SL.isColdWater(v.x, v.z)) outside++; } }
  ok('every cold-water visitor lands inside the cool water of the kelp forest', cold > 50 && outside === 0, `${outside}/${cold} outside`);
  ok('their field notes and rumours send you to Stillwater Rock, not the warm islands', SURFACE.coldBirds.every((id) => /Stillwater Rock/.test(BIRD_NOTES[id].where) && /Stillwater Rock/.test(BD.VAGRANTS[id].rumour) && !/Gullhaven|Whalebone|Lantern/.test(BIRD_NOTES[id].where + BIRD_NOTES[id].survey + BD.VAGRANTS[id].rumour)));
  ok('the bird book says the same', SURFACE.coldBirds.every((id) => /Stillwater Rock/.test(BIRD_BY_ID[id].where)));
  ok('Stillwater Rock is inside the cool water', SL.isColdWater(kp.x, kp.z));
}

console.log(fails ? `${fails} surface life check(s) failed` : 'all surface life checks pass');
process.exit(fails ? 1 : 0);
