// World API checks (run with tests/world/run.mjs index-world.html play=1 8000 tests/world/api.js).
// Needs tests/world/world-head.js = the pre-Phase-3 world.js with imports pointing two folders up (see report).
const tw = window.__tw; tw.freeze = true; const W = tw.world, THREE = await import('three');
const { ISLANDS, ZONES, zoneAt } = await import('/atlas.js');
const out = { fails: [] }, fail = (m) => out.fails.push(m);
// 1. home terrain unchanged inside 480 m
const old = (await import('/tests/world/world-head.js')).createWorld(new THREE.Scene());
let maxDiff = 0, n = 0;
for (let x = -470; x <= 470; x += 3.7) for (let z = -470; z <= 470; z += 3.7) { if (x * x + z * z > 478 * 478) continue; n++; maxDiff = Math.max(maxDiff, Math.abs(old.groundAt(x, z) - W.groundAt(x, z))); }
out.homeSamples = n; out.homeMaxDiff = maxDiff; if (maxDiff > 1e-9) fail('home terrain changed');
out.sameSpots = ['spawn', 'dock', 'wreck', 'hut', 'fire'].every((k) => JSON.stringify(old[k]) === JSON.stringify(W[k]));
if (!out.sameSpots) fail('spawn/dock/wreck/hut/fire moved');
// 2. depth by zone (points well inside each zone, away from islands)
const rng = ((a) => () => (a = (a * 16807) % 2147483647) / 2147483647)(7);
const range = {}; const nearIsland = (x, z) => ISLANDS.some((I) => Math.hypot(x - I.x, z - I.z) < I.r * 1.7) || Math.hypot(x, z) < 800;
for (let i = 0; i < 20000; i++) {
  const x = (rng() * 2 - 1) * 7800, z = (rng() * 2 - 1) * 7800; if (nearIsland(x, z)) continue;
  const zk = zoneAt(x, z).kind, h = W.groundAt(x, z);
  // stay clear of zone edges (blend bands): the zone must also hold 1.4x further in from the edge
  const Z = ZONES.filter((q) => q.kind === zk).find((q) => { const s = { ...q, r: q.r ? q.r * 0.6 : undefined, rx: q.rx ? q.rx * 0.6 : undefined, rz: q.rz ? q.rz * 0.6 : undefined }; return zk !== 'open' && (() => { const dx = x - s.x, dz = z - s.z; if (s.r != null) return dx * dx + dz * dz <= s.r * s.r; const c = Math.cos(s.rot || 0), sn = Math.sin(s.rot || 0), u = (dx * c + dz * sn) / s.rx, v = (-dx * sn + dz * c) / s.rz; return u * u + v * v <= 1; })(); });
  const k = zk === 'open' ? (ZONES.some((q) => { const dx = x - q.x, dz = z - q.z, R = (q.r ?? Math.max(q.rx, q.rz)) * 1.3; return dx * dx + dz * dz < R * R; }) ? null : 'open') : Z ? zk : null;
  if (!k) continue;
  const R = range[k] || (range[k] = { min: Infinity, max: -Infinity, n: 0 }); R.min = Math.min(R.min, h); R.max = Math.max(R.max, h); R.n++;
}
for (const k in range) { range[k].min = +range[k].min.toFixed(1); range[k].max = +range[k].max.toFixed(1); }
out.depth = range;
const want = { open: [-82, -38], deep: [-280, -200], kelp: [-25, -8], wreck: [-30, -12], flats: [-4, -1], reef: [-20, -6] };
for (const k in range) if (want[k] && (range[k].min < want[k][0] || range[k].max > want[k][1])) fail(`${k} depth ${range[k].min}..${range[k].max} outside ${want[k]}`);
// 2b. the zone floors themselves (without islands): flats and reef zones sit under island shelves, so check seabed()
const zf = {};
for (const q of ZONES) { const R = q.r ?? Math.min(q.rx, q.rz); let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 400; i++) { const a = rng() * 6.283, d = Math.sqrt(rng()) * R * 0.55, h = W.field.seabed(q.x + Math.sin(a) * d, q.z + Math.cos(a) * d); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  zf[q.id] = [+lo.toFixed(1), +hi.toFixed(1)]; }
out.zoneFloors = zf;
// 3. continuity: no steps anywhere (1 m apart, steepest rise) along 40 long transects through every island and zone
let worst = { d: 0 };
const lines = [...ISLANDS.map((I) => [I.x, I.z, I.r * 2.2]), ...ZONES.map((q) => [q.x, q.z, (q.r ?? Math.max(q.rx, q.rz)) * 1.2])];
for (const [cx, cz, R] of lines) for (const a of [0.3, 1.1, 2.0, 2.9, 4.4]) {
  const dx = Math.sin(a), dz = Math.cos(a); let prev = W.groundAt(cx - dx * R, cz - dz * R);
  for (let t = -R + 0.5; t <= R; t += 0.5) { const h = W.groundAt(cx + dx * t, cz + dz * t), d = Math.abs(h - prev); if (d > worst.d) worst = { d: +d.toFixed(2), x: +(cx + dx * t).toFixed(0), z: +(cz + dz * t).toFixed(0), h: +h.toFixed(1) }; prev = h; }
}
out.steepestHalfMetre = worst;   // cliffs may be steep, but a jump of many metres in 0.5 m means a seam
// 4. islands records and streaming
out.records = W.islands.map((r) => `${r.id}:${r.loaded ? 'L' : '-'}`).join(' ');
const ev = []; W.onIslandLoad((r) => ev.push('load ' + r.id)); W.onIslandUnload((r) => ev.push('unload ' + r.id));
const geoBefore = tw.renderer.info.memory.geometries;
const atoll = ISLANDS.find((I) => I.id === 'atoll');
tw.boat.position.set(atoll.x - 700, 0, atoll.z + 300); tw.advance(6);
const rec = W.islands.find((r) => r.id === 'atoll');
out.atollLoaded = rec.loaded; out.atollDocks = rec.docks; out.atollLandmarks = rec.landmarks.length;
if (rec.loaded) {
  const dk = rec.docks[0];
  out.walkOnDock = dk ? +W.walkHeight(dk.x, dk.z).toFixed(2) : null; out.groundAtDock = dk ? +W.groundAt(dk.x, dk.z).toFixed(2) : null;
  const E = W._islands.list.find((e) => e.I.id === 'atoll'), o = E.res.obstacles[5];
  out.atollObstacles = E.res.obstacles.length;
  const near = o ? W.obstaclesNear(o.x, o.z, 3) : [];
  out.obstaclesNearHit = near.includes(o); out.obstaclesNearCount = near.length;
  // brute force check against the full list
  let miss = 0; for (let i = 0; i < 300; i++) { const x = atoll.x + (rng() * 2 - 1) * 400, z = atoll.z + (rng() * 2 - 1) * 400, r = 1 + rng() * 6;
    const got = new Set(W.obstaclesNear(x, z, r)); for (const q of E.res.obstacles) if (Math.hypot(q.x - x, q.z - z) <= r + q.r && !got.has(q)) miss++; }
  out.obstaclesNearMisses = miss; if (miss) fail('obstaclesNear missed colliders');
  out.homeNear = W.obstaclesNear(W.fire.x, W.fire.z, 2).length;
  if (dk && Math.abs(out.walkOnDock - dk.y) > 0.01) fail('walkHeight ignores the atoll dock');
} else fail('atoll did not load');
tw.boat.position.set(-3000, 0, 3800); tw.advance(3);
out.events = ev.join(', '); out.atollAfter = rec.loaded;
if (rec.loaded) fail('atoll did not unload');
out.atollGroupInScene = !!tw.scene.getObjectByName('isle-atoll');
out.geometries = [geoBefore, tw.renderer.info.memory.geometries];
return out;
