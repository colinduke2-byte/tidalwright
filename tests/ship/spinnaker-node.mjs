// The racing yacht's spinnaker (spinnaker.js): when it sets and comes down, gybes, what it does for her speed, and that it, its
// pole and its lines keep clear of her rig, her sails, her deck and each other. Node only:
//   node --import ./tests/zone/on-index.mjs tests/ship/spinnaker-node.mjs [--only=rules,speed,clear,cost] [--list]
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js'), { createOcean, createBoat, createMainClearance } = await import('../../ocean.js');
const { refitBoatModel, drawExtraRig } = await import('../../ship.js'), Y = await import('../../shipyard.js'), { SPIN } = await import('../../spinnaker.js');
const ONLY = ((process.argv.find((a) => a.startsWith('--only=')) || '').slice(7) || 'rules,speed,clear,cost').split(','), LIST = process.argv.includes('--list');
const YT = Y.tierOf('yacht'), h = 1 / 30, D = Math.PI / 180, wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
let GROUND = -60, fails = 0; const ok = (c, name, why = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${c || !why ? '' : ': ' + why}`); };

function make(wind, { draw = false, spin = true, tier = YT, wave = 0.3 } = {}) {
  const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather({ windSpeed: wind, wave });
  const boat = createBoat(scene, ocean, { groundAt: () => GROUND, spawn: { x: 0, z: 0, heading: 0 } }), model = boat.debug.model;
  if (draw) refitBoatModel(model, ocean.look, Y.specOf(Y.cleanYard({ tier, owned: [tier], up: {}, look: {} }), 0));
  Y.applyTune(boat, tier, {}); const plan = Y.createSailPlan(boat, tier); if (plan) plan.auto = true; if (!spin && plan) plan.spin = null; boat.autoTrim = true;
  const W = { boat, ocean, plan, model, t: 0, crewed: true, dt: h };
  W.step = (rudder) => { W.t += W.dt; SHARED.time.value = W.t; ocean.update(W.t, boat.position); if (plan) plan.dt = W.dt; boat.update(W.dt, W.t, { rudder, trim: 0, crewed: W.crewed });
    if (draw) drawExtraRig(model, boat.debug.st, boat.debug.mainClear, plan, W.dt, W.t, 0.62, createMainClearance); };
  W.head = (deg) => { boat.heading = ocean.windAt(W.t).dir + Math.PI - deg * D; };
  W.hold = (deg, secs, rec) => { for (let n = 0; n < secs / W.dt; n++) { const e = wrap(boat.twa - deg * D); W.step(Math.max(-1, Math.min(1, 3 * e - 1.5 * boat.yawRate))); if (rec) rec(); } };
  W.S = plan && plan.spin; return W;
}

// ── when it sets and when it comes down ──
if (ONLY.includes('rules')) {
  const flies = (deg, wind, secs = 60) => { const W = make(wind); W.head(deg); W.hold(deg, secs); return W.S.p === 1 && W.S.want; };
  for (const [deg, wind, want] of [[50, 7, false], [90, 7, false], [100, 7, false], [130, 7, true], [150, 4, true], [170, 7, true], [178, 9, true], [150, 10, true], [150, 15, false], [150, 1.2, false]])
    ok(flies(deg, wind) === want, `${deg} degrees off a wind of ${wind} m/s: ${want ? 'it is set' : 'it stays in its bag'}`);
  const handed = (name, act, most = 11) => { const W = make(7); W.head(150); W.hold(150, 60); const was = W.S.p === 1; act(W); let t = 0, last = W.S.p, jump = 0; const deg = W.to || 150;
    while (W.S.p > 0 && t < 40) { W.hold(deg, h); t += h; jump = Math.max(jump, last - W.S.p); last = W.S.p; }
    ok(was && W.S.p === 0 && t < most && jump < 0.02, `${name}: it comes down by itself, in ${t.toFixed(1)} s`, `flying ${was}, p ${W.S.p}, biggest step ${jump.toFixed(3)}`); };
  handed('she turns up to 60 degrees', (W) => { W.to = 60; }, 14);
  handed('a reef goes in', (W) => { W.boat.reef = 1; });
  handed('nobody at the helm (sails lowered)', (W) => { W.crewed = false; });
  handed('at anchor', (W) => { GROUND = -12; W.boat.speed = 1; W.boat.setAnchor(true); }); GROUND = -60;
  handed('made fast alongside', (W) => { W.boat.moor = { on: true, step() {}, place() {} }; });
  handed('oars out', (W) => { W.boat.oars = { out: true, step() {} }; });
  handed('the wind gets up to 16 m/s', (W) => { W.ocean.setWeather({ windSpeed: 16, wave: 0.3 }); }, 20);
  { const W = make(7); W.head(155); W.hold(155, 60); let least = 1, steps = 0, w0 = W.S.w; const side = W.S.side, v0 = W.boat.speed;
    W.hold(-155, 25, () => { least = Math.min(least, W.S.p); steps = Math.max(steps, Math.abs(W.S.w - w0)); w0 = W.S.w; });
    ok(W.S.side === -side && W.S.w === -side && least === 1 && steps < 0.05, `a gybe: the pole goes over to the other side in even steps and it stays up`, `side ${W.S.side}, w ${W.S.w}, least p ${least}, step ${steps.toFixed(3)}`);
    W.hold(-155, 20); ok(W.S.f > 0.8 && W.S.pull > 0.8, 'and it fills again after it', `f ${W.S.f.toFixed(2)}`); }
  { const W = make(7); W.head(150); W.hold(150, 60); const low = []; W.hold(92, 8, () => { if (W.S.want) low.push(W.S.f); }); ok(Math.min(...low) < 0.75, 'turned up too high with it still set, it lifts and collapses', `least ${Math.min(...low).toFixed(2)}`); }
  // a co-op guest: only what the host sends (heading, speed, hoist, reef, the apparent wind) and the same sail
  { const H = make(7), G = make(7); H.head(150); let worst = 0;
    H.hold(150, 60, () => { const b = H.boat; G.boat.puppet = { x: 0, z: 0, h: b.heading, spd: b.speed, sheet: b.sheet, hoist: b.hoist, yawRate: b.yawRate, reef: b.reef, awa: b.awa, aws: b.aws }; G.step(0); worst = Math.max(worst, Math.abs(H.S.p - G.S.p)); });
    ok(H.S.p === 1 && G.S.p === 1 && worst < 0.1, 'a friend aboard sees it set with nothing more sent', `host ${H.S.p}, guest ${G.S.p}, apart ${worst.toFixed(2)}`); }
  for (const id of ['sloop', 'cutter', 'catamaran']) ok(!make(7, { tier: Y.tierOf(id) }).S, `the ${id} has none`);
}

// ── her speed with it and without ──
if (ONLY.includes('speed')) {
  const run = (deg, wind, spin) => { const W = make(wind, { spin }); W.head(deg); W.hold(deg, 90); let v = 0, l = 0, n = 0; W.hold(deg, 40, () => { v += W.boat.speed; l += Math.abs(W.boat.heel); n++; }); return [v / n, l / n / D, spin && W.S.p === 1]; };
  let most = 0, least = 9, lean = 0; const at = {};
  console.log('      speed (m/s) without and with it, and the gain');
  for (const wind of [3, 6, 9, 12]) console.log(`      ${String(wind).padStart(2)} m/s: ` + [100, 120, 140, 160, 175].map((deg) => { const a = run(deg, wind, false), b = run(deg, wind, true), g = b[0] / a[0] - 1; at[`${wind},${deg}`] = b[2]; most = Math.max(most, g); least = Math.min(least, g); lean = Math.max(lean, Math.abs(b[1] - a[1])); return `${deg}: ${a[0].toFixed(2)} ${b[0].toFixed(2)} ${(g * 100).toFixed(1).padStart(4)}%`; }).join('   '));
  ok(most <= 0.08 && most > 0.03 && least > -0.003, `it gives at most 8 % more speed (${(most * 100).toFixed(1)} %) and never costs any (${(least * 100).toFixed(1)} %)`);
  ok(lean < 1, `she heels as she did (within ${lean.toFixed(2)} degrees)`);
}

// ── clear of everything ──
// The cloth and the lines against capsules (mast, spreaders, shrouds, forestay with the jib round it, backstay, pole) and against
// the other cloths; the pole against the stay, the mast, the boom and the sails. Distances in m.
const segSeg = (() => { const d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), r = new THREE.Vector3(); return (p1, q1, p2, q2) => {
  d1.subVectors(q1, p1); d2.subVectors(q2, p2); r.subVectors(p1, p2); const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2), den = a * e - b * b, cl = (x) => Math.max(0, Math.min(1, x));
  let s = den > 1e-9 ? cl((b * f - c * e) / den) : 0, t = e > 1e-9 ? (b * s + f) / e : 0; if (t < 0) { t = 0; s = a > 1e-9 ? cl(-c / a) : 0; } else if (t > 1) { t = 1; s = a > 1e-9 ? cl((b - c) / a) : 0; }
  return Math.hypot(r.x + d1.x * s - d2.x * t, r.y + d1.y * s - d2.y * t, r.z + d1.z * s - d2.z * t); }; })();
function triHit(P, I, n, a, b) {   // does a -> b pass through the mesh? (Moller-Trumbore)
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  for (let i = 0; i < n; i += 3) { const p = I ? I[i] * 3 : i * 3, q = I ? I[i + 1] * 3 : i * 3 + 3, r = I ? I[i + 2] * 3 : i * 3 + 6, ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2];
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz; if (Math.abs(det) < 1e-10) continue;
    const tx = a.x - P[p], ty = a.y - P[p + 1], tz = a.z - P[p + 2], u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, v = (dx * qx + dy * qy + dz * qz) / det; if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) / det; if (t >= 0 && t <= 1) return true; }
  return false;
}
if (ONLY.includes('clear')) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z), worst = {}, note = (k, d, W, tag) => { if (!worst[k] || d < worst[k][0]) worst[k] = [d, `${tag}, p ${W.S.p.toFixed(2)}, w ${W.S.w.toFixed(2)}, wind ${(W.S.awa / D).toFixed(0)}`]; };
  const hits = {}, hit = (k, W, tag) => { (hits[k] ||= []).push(`${tag} p ${W.S.p.toFixed(2)} w ${W.S.w.toFixed(2)}`); };
  const cloth = (W) => { const g = W.model.extra.spin.sail.geometry; return [g.attributes.position.array, g.index.array, g.index.count]; };
  const main = V(), hullMat = new THREE.Matrix4();
  function look(W, tag) {
    const tag0 = tag;
    const X = W.model.extra.spin, S = W.S; if (!(S.p > 0)) return;
    const G = W.model.geom, m = G.masts[0], { stay } = W.fit, mastTop = V(0, m.top, m.z), mastFoot = V(0, 1.2, m.z);
    const poleIn = X.end.clone().addScaledVector(X.end.clone().sub(X.ring).normalize(), -X.len), outP = Math.min(1, Math.max(0, (S.p - 0.16) / 0.26));
    if (outP >= 1) { note('pole and forestay', segSeg(X.ring, X.end, stay[0], stay[1]) - 0.034 - 0.1, W, tag); }
    // every rope the spinnaker added: read back from her ropes' mesh? They are straight pieces: the two lines are checked below from the corners
    const B = W.model.boomPivot; B.updateMatrixWorld(true); W.model.root.updateMatrixWorld(true);
    const inv = hullMat.copy(W.model.root.matrixWorld).invert(), toBoat = (v) => v.applyMatrix4(B.matrixWorld).applyMatrix4(inv), boomA = toBoat(V(0, 0, -0.1)), boomB = toBoat(V(0, 0, -3.5));
    const mg = W.model.main.geometry, src = mg.attributes.position, MP = new Float32Array(247 * 3); for (let i = 0; i < 247; i++) { toBoat(main.fromBufferAttribute(src, i)); MP[i * 3] = main.x; MP[i * 3 + 1] = main.y; MP[i * 3 + 2] = main.z; }
    const MI = mg.index.array, Mn = mg.userData.clothIdx, mainUp = W.model.main.visible && S.p > 0;
    if (outP >= 1 && mainUp && triHit(MP, MI, Mn, X.ring, X.end)) hit('pole through the mainsail', W, tag);
    if (!X.sail.visible) return;
    const [P, I, n] = cloth(W), row = 21, at = (i, j) => V(P[(i * row + j) * 3], P[(i * row + j) * 3 + 1], P[(i * row + j) * 3 + 2]);
    // cloth edges as segments: against the stay, the mast, the shrouds, the pole
    let bad = false; const near = (a, b) => { const tag = tag0 + ` at ${a.x.toFixed(2)},${a.y.toFixed(2)},${a.z.toFixed(2)}`; note('cloth and forestay', segSeg(a, b, stay[0], stay[1]) - 0.012, W, tag); note('cloth and rolled jib', segSeg(a, b, W.fit.jib[0], W.fit.jib[1]) - 0.09, W, tag); note('cloth and mast', segSeg(a, b, mastFoot, mastTop) - 0.13, W, tag);
      for (const q of W.fit.wires) note('cloth and shrouds', segSeg(a, b, q[0], q[1]) - 0.02, W, tag); if (mainUp && !bad && triHit(MP, MI, Mn, a, b)) { bad = true; hit('cloth through the mainsail', W, tag); } note('cloth and boom', segSeg(a, b, boomA, boomB) - 0.12, W, tag); };
    for (let i = 0; i <= 24; i++) for (let j = 0; j <= 20; j++) { const a = at(i, j); if (j < 20) near(a, at(i, j + 1)); if (i < 24) near(a, at(i + 1, j)); if (S.p > 0.9) note('foot over the deck', a.y - 1.45, W, tag); }
    if (outP >= 1 && S.p > 0.9) for (let i = 0; i <= 24; i += 1) for (let j = 1; j < 20; j++) if (Math.hypot(at(i, j).x - X.end.x, at(i, j).y - X.end.y, at(i, j).z - X.end.z) > 0.5) note('cloth and pole', segSeg(at(i, j), at(i, j + 1), X.ring, X.end) - 0.034, W, tag);
    if (triHit(P, I, n, stay[0], stay[1])) hit('forestay through the cloth', W, tag);
    if (S.p > 0.88) for (const s of [1, -1]) { const c = at(0, s > 0 ? 0 : 20), b = V(s * X.blocks[0].x, X.blocks[0].y, X.blocks[0].z);
      note('sheet and boom', segSeg(c, b, boomA, boomB) - 0.1, W, tag); note('sheet and shrouds', Math.min(...W.fit.wires.map((q) => segSeg(c, b, q[0], q[1]))) - 0.02, W, tag); note('sheet and mast', segSeg(c, b, mastFoot, mastTop) - 0.13, W, tag); if (mainUp && triHit(MP, MI, Mn, c, b)) hit('sheet through the mainsail', W, tag); }
  }
  const wires = (W) => {   // the shrouds, read from her rig's mesh: long thin rods away from the centre line
    const rig = W.model.rig, parts = rig.userData.parts, P = rig.geometry.attributes.position.array, out = [];
    for (let i = 0; i < parts.length; i++) if (/^shrouds/.test(parts[i][0])) { const a = parts[i][1], b = i + 1 < parts.length ? parts[i + 1][1] : P.length / 3;
      for (let v = a; v < b; v += 3) { let l = 0, r = null; for (const [p, q] of [[0, 1], [1, 2], [0, 2]]) { const A = V(P[(v + p) * 3], P[(v + p) * 3 + 1], P[(v + p) * 3 + 2]), B = V(P[(v + q) * 3], P[(v + q) * 3 + 1], P[(v + q) * 3 + 2]), d = A.distanceTo(B); if (d > l) { l = d; r = [A, B]; } } if (l > 0.35) out.push(r); } }
    return out.filter((q, i) => i % 3 === 0); };
  const start = (deg, wind, wave) => { const W = make(wind, { draw: true, wave }); const X = W.model.extra, st = X.heads[0]; W.fit = { stay: [st.foot, st.top], jib: [st.A, st.B], wires: wires(W) }; W.head(deg); return W; };
  let frames = 0;
  for (const [deg, wind] of [[120, 7], [140, 9], [-160, 6], [176, 4], [-130, 9.5]]) {
    const W = start(deg, wind); let n = 0, tag = `${deg} deg ${wind} m/s`; const rec = () => { if (n++ % 6 === 0) { frames++; look(W, tag); } };
    W.hold(deg, 40, rec); if (deg === 140 || deg === -160) { tag += ' gybing'; W.hold(-deg, 22, rec); } W.boat.reef = 1; tag += ' handing'; W.hold(deg === 140 || deg === -160 ? -deg : deg, 12, rec);
    ok(W.S.p === 0, `${tag}: up and down again`);
  }
  { const W = start(150, 7); W.hold(150, 32); let n = 0; W.hold(98, 8, () => { if (n++ % 4 === 0) { frames++; look(W, 'pointing up'); } }); }
  console.log(`      ${frames} moments looked at; the nearest they come:`);
  for (const k in worst) console.log(`      ${k.padEnd(24)} ${worst[k][0].toFixed(3)} m   (${worst[k][1]})`);
  const need = { 'pole and forestay': 0.1, 'cloth and forestay': 0.02, 'cloth and rolled jib': 0.01, 'cloth and mast': 0.05, 'cloth and shrouds': 0.05, 'cloth and boom': 0.1, 'foot over the deck': 0.3, 'cloth and pole': 0.02, 'sheet and boom': 0.03, 'sheet and shrouds': 0.03, 'sheet and mast': 0.1 };
  for (const k in need) ok(worst[k] && worst[k][0] >= need[k], `${k}: never nearer than ${need[k]} m`, worst[k] ? `${worst[k][0].toFixed(3)} at ${worst[k][1]}` : 'never measured');
  for (const k of ['pole through the mainsail', 'cloth through the mainsail', 'forestay through the cloth', 'sheet through the mainsail']) ok(!hits[k], `never the ${k}`, hits[k] ? `${hits[k].length} times: ${hits[k].slice(0, 4).join('; ')}` : '');
}

// ── what it costs, and what is left when it is stowed ──
if (ONLY.includes('cost')) {
  const W = make(7, { draw: true }), M = W.model, B = M.sailBatch, meshes = () => { let n = 0; M.root.traverse((o) => { if (o.isMesh) n++; }); return n; };
  const plain = make(7, { draw: false }), P = plain.model; refitBoatModel(P, plain.ocean.look, { tier: YT, up: {}, look: {} });
  let pn = 0; P.root.traverse((o) => { if (o.isMesh) pn++; });
  ok(meshes() === pn && !P.extra.spin && P.sailBatch.geometry.index.count < B.geometry.index.count, 'it adds no mesh of its own (flying, the rolled jib\'s bundle and ties are drawn: two draws); a yacht that is not the player\'s has nothing of it');
  const tris = () => Math.min(B.geometry.drawRange.count, B.geometry.index.count) / 3, X = M.extra.spin, hull = M.hull.geometry.attributes.position.array, was = hull.slice();
  W.head(150); W.step(0); const t0 = tris(); W.hold(150, 60); const t1 = tris(); ok(t1 - t0 === 960, `flying it draws ${t1 - t0} triangles more, stowed none`);
  ok(M.extra.heads[0].mesh.visible === false, 'the jib is rolled up while it flies');
  let moved = 0; for (let i = 0; i < hull.length; i++) if (Math.abs(hull[i] - was[i]) > 1e-4 && (i < X.pole.o || i >= X.pole.o + X.pole.p0.length) && (i < X.bag.o || i >= X.bag.o + X.bag.p0.length)) moved++;
  W.boat.reef = 1; W.hold(150, 14); let off = 0; for (let i = 0; i < X.pole.p0.length; i++) off = Math.max(off, Math.abs(hull[X.pole.o + i] - X.pole.p0[i])); for (let i = 0; i < X.bag.p0.length; i++) off = Math.max(off, Math.abs(hull[X.bag.o + i] - X.bag.p0[i]));
  ok(tris() === t0 && off === 0, 'handed, the pole lies in its chocks again and the bag is as it was, to the last digit'); ok(moved === 0 || M.extra.stow, 'nothing else on her hull moves with it');
  ok(M.extra.heads[0].mesh.visible, 'and the jib is out again');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
