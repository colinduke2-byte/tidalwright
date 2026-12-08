// The final safety projection in avoid.js, in node (no browser): synthetic scenes where steering alone used to draw an animal
// worse than its script (a boat sailing at animals, a whale swerving towards a rising floor, dolphins circling an anchored
// boat's chain, animals crossing each other near the surface). Every frame, every drawn animal is measured against its own
// script pose: it must never be deeper into the hull, the chain, the sea floor, the surface or another animal than the
// script put it (tolerance 2 cm), and an animal the boat sails at must end up beside her, not inside her.
//   node --import ./tests/avoid/register.mjs tests/avoid/safe.mjs
import * as THREE from 'three';
import { createAvoid } from '../../avoid.js';
import { TIERS } from '../../shipyard.js';
let seed = 777; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const hyp = Math.hypot, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function segDist(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z, rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz, c = d1x * rx + d1y * ry + d1z * rz;
  let s, t; if (a < 1e-9 && e < 1e-9) s = t = 0; else if (a < 1e-9) { s = 0; t = clamp(f / e, 0, 1); } else if (e < 1e-9) { t = 0; s = clamp(-c / a, 0, 1); }
  else { const b = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - b * b; s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0; t = (b * s + f) / e; if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); } else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); } }
  return hyp(rx + d1x * s - d2x * t, ry + d1y * s - d2y * t, rz + d1z * s - d2z * t);
}
function scene(name, { boat, world, ocean, kinds, script, frames = 900, camera = [0, -4, 0], diver = false, follow = false }) {
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(); cam.position.set(...camera);
  const player = { mode: diver ? 'dive' : 'helm', position: new THREE.Vector3(...camera) }, yard = { shown: { tier: 3 } };
  const meshes = [];
  for (const k of kinds) { const geo = new THREE.BoxGeometry(k.L * 0.2, k.L * 0.22, k.L); const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), k.A.length); m.name = k.name; m.frustumCulled = false; sc.add(m); meshes.push({ m, k, geo }); }
  const av = createAvoid({ scene: sc, camera: cam, world, ocean, boat, player, yard });
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
  const H = boat.hullShape, worst = { hull: 0, chain: 0, bed: 0, surf: 0, pair: 0 }, inside = { raw: 0, drawn: 0 };
  const capsOf = (m, k, e, o) => { const bb = k.geo ?? null; return null; };
  const dt = 1 / 60;
  let t = 0;
  for (let f = 0; f < frames; f++) {
    t += dt; script(t, dt, meshes); if (follow) cam.position.set(boat.position.x, 1, boat.position.z - 6);   // (the camera with the boat, as at the helm)
    for (const { m, k } of meshes) { for (let i = 0; i < k.A.length; i++) { const a = k.A[i]; _q.setFromEuler(_e.set(a.pitch || 0, a.yaw, 0, 'YXZ')); _m.compose(_p.set(a.x, a.y, a.z), _q, _s); m.setMatrixAt(i, _m); } m.instanceMatrix.needsUpdate = true; }
    const raws = meshes.map(({ m }) => Float32Array.from(m.instanceMatrix.array));
    av.update(dt, t);
    if (f < 30) continue;
    // measure drawn vs raw, as tests/avoid/scan.js does
    const fx = Math.sin(boat.heading), fz = Math.cos(boat.heading), bow = H.c + H.a, stern = H.a - H.c, dr = TIERS[3].draught, top = 1.0;
    const hullD = (x, y, z) => { const dx = x - boat.position.x, dz = z - boat.position.z, lz = dx * fx + dz * fz, lx = dx * fz - dz * fx, hl = (bow + stern) / 2, uu = Math.abs((lz - (bow - stern) / 2) / hl);
      const hb = uu >= 1 ? 0.15 : H.b * Math.sqrt(Math.max(1 - uu * uu, 0.02)), ex = Math.abs(lx) - hb, ez = Math.max(-stern - lz, lz - bow), ey = Math.max(-dr - y, y - top);
      const o = hyp(Math.max(ex, 0), Math.max(ey, 0), Math.max(ez, 0)); return o > 0 ? o : Math.max(ex, ey, ez); };
    const caps = (e, o, L) => { const sz = hyp(e[o + 8], e[o + 9], e[o + 10]), r = Math.max(0.11 * L * hyp(e[o + 4], e[o + 5], e[o + 6]), 0.3 * 0.1 * L * hyp(e[o], e[o + 1], e[o + 2])), half = Math.max(0.5 * L * sz - r, 0), ux = e[o + 8] / sz, uy = e[o + 9] / sz, uz = e[o + 10] / sz, cx = e[o + 12], cy = e[o + 13], cz = e[o + 14];
      return { r, ax: cx - ux * half, ay: cy - uy * half, az: cz - uz * half, bx: cx + ux * half, by: cy + uy * half, bz: cz + uz * half }; };
    const pens = (q) => {
      let hd = 1e9, bed = -1e9, surf = -1e9; for (let s = 0; s <= 8; s++) { const u = s / 8; hd = Math.min(hd, hullD(q.ax + (q.bx - q.ax) * u, q.ay + (q.by - q.ay) * u, q.az + (q.bz - q.az) * u)); }
      for (let s = 0; s <= 4; s++) { const u = s / 4, x = q.ax + (q.bx - q.ax) * u, y = q.ay + (q.by - q.ay) * u, z = q.az + (q.bz - q.az) * u; bed = Math.max(bed, world.groundAt(x, z) - (y - q.r)); const h = ocean.heightAt(x, z, t); if (y < h - 0.3 * q.r) surf = Math.max(surf, y + q.r - h); }
      let chain = -1e9; if (boat.anchored) { const a = boat.anchorPoint; chain = q.r + 0.06 - segDist(q.ax, q.ay, q.az, q.bx, q.by, q.bz, boat.position.x + fx * bow, 0, boat.position.z + fz * bow, a.x, -a.depth, a.z); }
      return { hull: q.r - hd, chain, bed, surf };
    };
    const all = [];
    meshes.forEach(({ m, k }, mi) => { for (let i = 0; i < k.A.length; i++) { const o = i * 16, R = caps(raws[mi], o, k.L), D = caps(m.instanceMatrix.array, o, k.L); all.push({ R, D }); const pr = pens(R), pd = pens(D);
      for (const key of ['hull', 'chain', 'bed', 'surf']) if (key !== 'surf' || pr.surf > -1e8) worst[key] = Math.max(worst[key], pd[key] - Math.max(pr[key], 0) - (key === 'surf' ? 0.35 * Math.min(1, Math.max(0, (pr.surf + 0.3) / 0.3)) : 0));   // (an animal its script has at or near the surface may poke up to 0.35 m further out, and one its script has wholly out of the water in a leap is not held to the surface: avoid.js surfTol)
      if (pr.hull > 0.05) inside.raw++; if (pd.hull > 0.05) { inside.drawn++; if (process.env.DBGH) console.log('H', f, k.name, i, pr.hull.toFixed(2), pd.hull.toFixed(2), JSON.stringify(av.stats), JSON.stringify(av.peek(/dolphin/).filter((q) => q.i === i).map((q) => q.off.map((v) => +v.toFixed(2)))), [D.ax, D.ay, D.az, D.bx, D.by, D.bz].map((v) => +(v).toFixed(2)).join(','), boat.position.z.toFixed(2)); } } });
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
      const A = all[a], B = all[b]; if (Math.abs(A.D.ax - B.D.ax) > 30 || Math.abs(A.D.az - B.D.az) > 30) continue;
      const pd = A.D.r + B.D.r - segDist(A.D.ax, A.D.ay, A.D.az, A.D.bx, A.D.by, A.D.bz, B.D.ax, B.D.ay, B.D.az, B.D.bx, B.D.by, B.D.bz);
      if (pd <= 0) continue;
      const pr = A.R.r + B.R.r - segDist(A.R.ax, A.R.ay, A.R.az, A.R.bx, A.R.by, A.R.bz, B.R.ax, B.R.ay, B.R.az, B.R.bx, B.R.by, B.R.bz);
      worst.pair = Math.max(worst.pair, pd - Math.max(pr, 0)); if (process.env.DBG && pd - Math.max(pr, 0) > 0.05) console.log(f, a, b, pd.toFixed(2), pr.toFixed(2), JSON.stringify(av.stats), JSON.stringify(av.peek(/./).map((q) => [q.name, q.off.map((v) => +v.toFixed(2)), +q.yaw.toFixed(2)])));
    }
  }
  const ok = Object.values(worst).every((v) => v <= 0.02);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(28)} drawn deeper than script (m): ` + Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(3)}`).join('  ') + `   frames with an animal inside the hull: script ${inside.raw}, drawn ${inside.drawn}   (${JSON.stringify({ fixed: av.stats.fixed, scaled: av.stats.scaled })})`);
  return { ok, inside };
}
const flat = { groundAt: () => -30 }, calm = { heightAt: () => 0, crestMax: () => 0 }, swell = { heightAt: (x, z, t) => 0.5 * Math.sin(x * 0.25 + t * 1.3) + 0.3 * Math.cos(z * 0.31 - t), crestMax: () => 0.8 };
let pass = true;
// 1. a boat at 5 m/s sails straight at a line of slow animals (dolphins, sea lions, a whale): each must pass beside her
{ const boat = { position: new THREE.Vector3(0, 0, -60), heading: 0, anchored: false, speed: 5, hullShape: { c: 1.3, a: 6.5, b: 2.2 } };
  const kinds = [{ name: 'sealife-dolphin', L: 2.4, A: [-0.4, 0.3, 1.1, -1.5].map((x, i) => ({ x, y: -0.9 - (i % 2) * 0.5, z: -20 + i * 9, yaw: 1.4, sp: 0.4 })) },
    { name: 'sealife-sealion', L: 2.0, A: [{ x: 0.2, y: -0.6, z: 18, yaw: -1.7, sp: 0.3 }] }, { name: 'sealife-humpback', L: 12.5, A: [{ x: 1.0, y: -4, z: 40, yaw: 1.57, sp: 0.6 }] }];
  const r = scene('boat sails at animals', { boat, world: flat, ocean: calm, kinds, frames: 1400, camera: [0, 1, 0], follow: true, script: (t, dt) => { boat.position.z += 5 * dt; for (const k of kinds) for (const a of k.A) { a.x += Math.sin(a.yaw) * a.sp * dt; a.z += Math.cos(a.yaw) * a.sp * dt; } } });
  pass &&= r.ok && r.inside.drawn <= r.inside.raw * 0.1; }
// 2. a whale crossing close past an anchored boat over a floor that rises steeply on her far side
{ const boat = { position: new THREE.Vector3(0, 0, 0), heading: 0.3, anchored: true, anchorPoint: { x: 6, z: 22, depth: 9 }, speed: 0, hullShape: { c: 2.0, a: 7.5, b: 2.4 } };
  const world = { groundAt: (x, z) => -10 + Math.max(0, x - 4) * 0.9 };
  const kinds = [{ name: 'sealife-spermwhale', L: 13.5, A: [{ x: -2, y: -5.5, z: -50, yaw: 0.05, sp: 1.6 }] }, { name: 'sealife-graywhale', L: 12.5, A: [{ x: 7, y: -4.5, z: 60, yaw: Math.PI, sp: 1.4 }] }];
  const r = scene('whale by a rising floor', { boat, world, ocean: swell, kinds, frames: 4200, script: (t, dt) => { for (const k of kinds) for (const a of k.A) { a.x += Math.sin(a.yaw) * a.sp * dt; a.z += Math.cos(a.yaw) * a.sp * dt; } } });
  pass &&= r.ok; }
// 3. dolphins circling an anchored boat, through her chain, porpoising at the surface
{ const boat = { position: new THREE.Vector3(0, 0, 0), heading: 0, anchored: true, anchorPoint: { x: 0, z: 16, depth: 12 }, speed: 0, hullShape: { c: 1.3, a: 6.5, b: 2.2 } };
  const kinds = [{ name: 'encounter-dolphin', L: 2.3, A: Array.from({ length: 6 }, (_, i) => ({ ang: i * 1.05, R: 7 + (i % 3) * 1.5, y: -1.2, x: 0, z: 0, yaw: 0, ph: i })) }];
  const r = scene('dolphins round the chain', { boat, world: { groundAt: () => -12.5 }, ocean: swell, kinds, frames: 2400, script: (t, dt) => { for (const a of kinds[0].A) { a.ang += dt * 0.35; a.x = Math.sin(a.ang) * a.R; a.z = 6 + Math.cos(a.ang) * a.R; a.yaw = a.ang + Math.PI / 2; a.y = -1.6 + 1.3 * Math.max(0, Math.sin(t * 1.7 + a.ph)); } } });
  pass &&= r.ok; }
// 4. a crowd: whales, sharks, dolphins and fish crossing at random near a diver, the boat and a slope
{ const boat = { position: new THREE.Vector3(10, 0, 5), heading: 1.1, anchored: true, anchorPoint: { x: 22, z: 2, depth: 14 }, speed: 0, hullShape: { c: 2.0, a: 7.5, b: 2.4 } };
  const world = { groundAt: (x, z) => -16 + 5 * Math.sin(x * 0.08) * Math.cos(z * 0.07) };
  const mk = (name, L, n, y, sp) => ({ name, L, A: Array.from({ length: n }, () => ({ x: (rnd() - 0.5) * 70, y: y + (rnd() - 0.5) * 3, z: (rnd() - 0.5) * 70, yaw: rnd() * 6.28, w: (rnd() - 0.5) * 0.3, sp: sp * (0.6 + 0.8 * rnd()) })) });
  const kinds = [mk('sealife-humpback', 12, 3, -6, 1.5), mk('shark-tiger', 3.4, 6, -5, 1.4), mk('sealife-dolphin', 2.5, 10, -1.2, 3), mk('sealife-tuna', 1.4, 20, -4, 2.5), mk('schools-sardine', 0.25, 80, -3, 1.2)];
  const r = scene('crowd near boat and slope', { boat, world, ocean: swell, kinds, frames: 2400, camera: [0, -5, 0], diver: true, script: (t, dt) => { for (const k of kinds) for (const a of k.A) { a.yaw += a.w * dt; a.x += Math.sin(a.yaw) * a.sp * dt; a.z += Math.cos(a.yaw) * a.sp * dt; if (Math.abs(a.x) > 40 || Math.abs(a.z) > 40) a.yaw += Math.PI; const g = world.groundAt(a.x, a.z) + 1 + k.L * 0.15; if (a.y < g) a.y = g; } } });
  pass &&= r.ok; }
// 5. a whale swerving round an anchored boat with pilot fish riding close along its body (they keep their place on its script)
{ const boat = { position: new THREE.Vector3(0, 0, 0), heading: 1.57, anchored: false, speed: 0, hullShape: { c: 2.0, a: 7.5, b: 2.4 } };
  const W = { x: 0.5, y: -2.6, z: -70, yaw: 0, sp: 1.6 }, rel = Array.from({ length: 10 }, (_, i) => ({ s: (i % 2 ? 1 : -1), along: -4 + i * 0.9, up: (i % 3 - 1) * 0.6 }));
  const kinds = [{ name: 'sealife-humpback', L: 12.5, A: [W] }, { name: 'sealife-pilotfish', L: 0.5, A: rel.map(() => ({ x: 0, y: 0, z: 0, yaw: 0 })) }];
  const r = scene('pilot fish on a whale', { boat, world: flat, ocean: calm, kinds, frames: 4000, camera: [0, -2, 0], script: (t, dt) => { W.z += W.sp * dt; kinds[1].A.forEach((a, i) => { const q = rel[i]; a.x = W.x + q.s * (12.5 * 0.11 + 0.2); a.y = W.y + q.up; a.z = W.z + q.along; a.yaw = 0; }); } });
  pass &&= r.ok; }
// 6. a packed pod whose script has it riding inside the bow of the boat under way (the life system's bow riders)
{ const boat = { position: new THREE.Vector3(0, 0, 0), heading: 0, anchored: false, speed: 4.5, hullShape: { c: 2.0, a: 7.5, b: 2.4 } };
  const rel = [[0, 6.5], [-1.2, 7.5], [1.2, 7.5], [-0.6, 9.2], [0.7, 9.0], [0, 4.5]];
  const kinds = [{ name: 'sealife-dolphin', L: 2.4, A: rel.map(() => ({ x: 0, y: 0, z: 0, yaw: 0 })) }];
  const r = scene('pod riding in her bow', { boat, world: flat, ocean: swell, kinds, frames: 1500, camera: [0, 1, -6], follow: true, script: (t, dt) => { boat.position.z += 4.5 * dt; kinds[0].A.forEach((a, i) => { const q = rel[i]; a.x = q[0] + 0.5 * Math.sin(t * 0.7 + i); a.z = boat.position.z + q[1] + 0.8 * Math.sin(t * 0.5 + i * 2); a.y = -1.2 + 0.9 * Math.max(0, Math.sin(t * 1.5 + i * 1.3)); a.yaw = 0; }); } });
  pass &&= r.ok; console.log(`  (pod riding in her bow: ${r.inside.drawn} drawn animal-frames inside the hull, ${r.inside.raw} in the script)`); }
console.log(pass ? 'ALL PASS' : 'FAIL');
process.exitCode = pass ? 0 : 1;
