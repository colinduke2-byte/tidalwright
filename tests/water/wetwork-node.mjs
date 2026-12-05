// Wetwork, the parts that need no browser: other boats in the water (ocean.hulls) and the spray's rules.
//   node --expose-gc tests/water/wetwork-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat, HULLX, HULLX_N } = await import('../../ocean.js');
const { HULL_MASK_N, hullMaskProfile, makeHullWet, HULL_WET_N } = await import('../../ship.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

// ───────── other boats ─────────
{
  const scene = new THREE.Scene(), ocean = createOcean(scene), focus = new THREE.Vector3(0, 0, 0);
  const tex0 = HULLX.uHullXTex.value.version;
  ocean.update(1, focus);
  ok('no hulls: nothing in use, the station texture is not touched', HULLX.uHullXN.value === 0 && HULLX.uHullXTex.value.version === tex0);
  const mk = (x, z, yaw = 0) => { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; scene.add(g); return g; };
  const far = ocean.hulls.add({ object: mk(400, 0), tier: 3 });
  const a = ocean.hulls.add({ object: mk(10, 0, 0.7), tier: 0 }), b = ocean.hulls.add({ object: mk(0, 30), tier: 1 }), c = ocean.hulls.add({ object: mk(-50, 0), tier: 2, wake: true });
  a.speed = 4; a.heel = 0.2; b.speed = 0; c.speed = 5;
  ocean.update(2, focus);
  const S = ocean.hulls.slots;
  ok(`the ${HULLX_N} nearest of 4 are drawn`, HULLX.uHullXN.value === HULLX_N && S.includes(a) && S.includes(b) && S.includes(c) && !S.includes(far));
  const k = S.indexOf(a), Z = HULLX.uHullXZ.value[k], M = HULLX.uHullXM.value[k], C = HULLX.uHullXC.value[k];
  const P = new Float32Array(HULL_MASK_N * 4), z = hullMaskProfile(0, P);
  ok('her stern, bow, speed and heel reach the shader', Math.abs(Z.x - z.z0) < 1e-6 && Math.abs(Z.y - z.z1) < 1e-6 && Z.z === 1 && Z.w === 4 && Math.abs(M.x - 0.2) < 1e-6 && Math.abs(M.z - Math.sqrt((z.z1 - z.z0) / 7)) < 1e-6);
  // the matrix takes a world point on her bow to (0, 0, bow z)
  const bowW = new THREE.Vector3(0, 0, z.z1).applyMatrix4(a.object.matrixWorld), back = bowW.clone().applyMatrix4(HULLX.uHullXInv.value[k]);
  ok('world to boat matrix', back.distanceTo(new THREE.Vector3(0, 0, z.z1)) < 1e-4);
  const mid = new THREE.Vector3(0, 0, (z.z0 + z.z1) / 2).applyMatrix4(a.object.matrixWorld);
  ok('reach circle is centred on her middle and covers her foam and waves', Math.hypot(C.x - mid.x, C.y - mid.z) < 1e-4 && Math.sqrt(C.z) > (z.z1 - z.z0) / 2 + 8 && Math.sqrt(C.z) < 30, `reach ${Math.sqrt(C.z).toFixed(1)} m`);
  const row = HULLX.uHullXTex.value.image.data, f = THREE.DataUtils.fromHalfFloat;
  let worst = 0; for (let i = 0; i < HULL_MASK_N * 4; i++) worst = Math.max(worst, Math.abs(f(row[k * HULL_MASK_N * 4 + i]) - P[i]));
  ok('her stations are in her row of the texture', worst < 2e-3, `max error ${worst.toExponential(1)} m`);
  ok('a hull that asked for a wake has one, the others none', !!c._wake && !a._wake && c._wake.mesh.geometry.drawRange.count >= 0);
  // she sails on: slots are stable, the uniforms follow
  const slotOf = S.indexOf(c), v0 = HULLX.uHullXTex.value.version;
  for (let i = 0; i < 40; i++) { c.object.position.x += 0.4; ocean.update(2 + i * 0.1, focus); }
  ok('a boat keeps her slot while she stays among the nearest (no texture rewrite)', S.indexOf(c) === slotOf && HULLX.uHullXTex.value.version === v0);
  ok('her wake grows as she moves', c._wake.mesh.geometry.drawRange.count > 60, `${c._wake.mesh.geometry.drawRange.count / 6} quads`);
  // the far one comes close: she takes the place of the farthest
  far.object.position.set(3, 0, 3); ocean.hulls.sync();
  ok('a nearer boat takes the farthest one\'s slot', S.includes(far) && S.includes(a) && !S.includes(c) && c._wake.mesh.geometry.drawRange.count === 0);
  far.tier = 1; ocean.hulls.sync();
  const k2 = S.indexOf(far), P1 = new Float32Array(HULL_MASK_N * 4), z1 = hullMaskProfile(1, P1);
  ok('a refit (another tier) rewrites her stations', Math.abs(HULLX.uHullXZ.value[k2].y - z1.z1) < 1e-6 && Math.abs(f(row[k2 * HULL_MASK_N * 4]) - P1[0]) < 2e-3);
  a.object.visible = false; ocean.hulls.sync();
  ok('a hidden boat leaves the water alone', !S.includes(a) && S.includes(c));
  for (const h of [a, b, c, far]) h.remove();
  ok('all removed: nothing in use', HULLX.uHullXN.value === 0 && ocean.hulls.list.length === 0 && HULLX.uHullXZ.value.every((v) => v.z === 0));
  // a custom profile (a box hull)
  const data = new Float32Array(HULL_MASK_N * 4); for (let i = 0; i < HULL_MASK_N; i++) data.set([1.3, 1.1, -0.1, 0.02], i * 4);
  const box = ocean.hulls.add({ object: mk(5, 5), profile: { z0: -4.5, z1: 4.5, data } }); ocean.hulls.sync();
  ok('a custom hull profile', HULLX.uHullXN.value === 1 && HULLX.uHullXZ.value[0].x === -4.5 && Math.abs(f(row[0]) - 1.3) < 2e-3);
  box.remove();
}


// ───────── the wet line of other boats (every hull class, small ones included) ─────────
{
  const scene = new THREE.Scene(), ocean = createOcean(scene), focus = new THREE.Vector3(0, 0, 0);
  const mk = (x, z, y = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); g.updateMatrixWorld(true); return g; };
  // (three slots: the hulls go in two rounds)
  for (const round of [0, 1]) {
  const hs = [];
  for (const [name, spec] of ([[['tier 0', { tier: 0 }], ['tier 1', { tier: 1 }], ['tier 2', { tier: 2 }]], [['tier 3', { tier: 3 }], ['a 3 m dinghy', { profile: ocean.hulls.box(0.7, 0.45, -0.1, -1.5, 1.5) }]]])[round]) {
    const wet = makeHullWet(), g = mk(hs.length * 30, 5, 0.3), h = ocean.hulls.add({ object: g, wet, ...spec });
    hs.push({ name, wet, g, h });
  }
  ocean.update(5 + round, focus); ocean.update(5.1 + round, focus);
  for (const { name, wet, g } of hs) {
    const W = wet.uWet.value, Z = wet.uWetZ.value;
    let worst = 0, n = 0;
    for (let i = 0; i < HULL_WET_N; i++) {
      const zb = Z.x + (Z.y - Z.x) * i / (HULL_WET_N - 1);
      // the water's height beside her in her own frame: sea height at the world point of her side, minus her y
      const m = g.matrixWorld.elements;
      for (const side of [0, 1]) {
        const got = side ? W[i].y : W[i].x, wx = m[8] * zb + m[12], wz = m[10] * zb + m[14];
        // (x offset is the hull's half beam: the sea is smooth enough over half a metre that a loose bound still catches a wrong frame)
        const want = ocean.heightAt(wx, wz, 5.1 + round) - g.position.y;
        worst = Math.max(worst, Math.abs(got - want)); n++;
      }
    }
    ok(`${name}: the wet line follows the water on both sides (${n} points)`, Z.z === 1 && worst < 0.2, `worst ${worst.toFixed(3)} m, band ${Z.w.toFixed(2)} m`);
  }
  hs[0].h.remove();
  ok('a boat that leaves the water has her wet line switched off', hs[0].wet.uWetZ.value.z === 0);
  for (const x of hs.slice(1)) x.h.remove();
  }
}

// ───────── spray ─────────
{
  const run = (windSpeed, wave, seconds, hulls = 0) => {
    const scene = new THREE.Scene(), ocean = createOcean(scene);
    const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 2.2 } });
    boat.autoTrim = true; boat.crewed = true;
    ocean.setWeather({ windSpeed, wave });
    const hs = [];
    for (let i = 0; i < hulls; i++) { const g = new THREE.Group(); g.position.set(12 + 9 * i, 0, 5); scene.add(g); const h = ocean.hulls.add({ object: g, tier: i % 4, wake: true }); h.speed = 4; hs.push(h); }
    const h = 1 / 30, inp = { rudder: 0, trim: 0, crewed: true }, sp = boat.debug.spray, G = sp.mesh.geometry;
    let t = 0, maxLive = 0, mist = 0, bad = 0, windy = 0, heap0 = 0;
    const step = () => {
      t += h; SHARED.time.value = t; ocean.update(t, boat.position);
      for (const x of hs) { x.object.position.x += 4 * h; }
      boat.update(h, t, inp); ocean.hulls.sync();
    };
    const N = Math.round(seconds / h), warm = Math.round(N * 0.4);
    for (let n = 0; n < N; n++) {
      if (n === warm && globalThis.gc) { globalThis.gc(); heap0 = process.memoryUsage().heapUsed; }
      step();
      const live = G.instanceCount; maxLive = Math.max(maxLive, live); windy = Math.max(windy, sp.windy);
      if (n % 10 === 0) for (let i = 0; i < live; i++) {
        if (G.attributes.aC.array[i * 2 + 1] > 0.5) mist++;
        for (let j = 0; j < 4; j++) if (!Number.isFinite(G.attributes.aA.array[i * 4 + j]) || !Number.isFinite(G.attributes.aB.array[i * 4 + j])) bad++;
      }
    }
    let grown = null;
    if (globalThis.gc) { globalThis.gc(); grown = process.memoryUsage().heapUsed - heap0; }
    return { maxLive, mist, bad, windy, speed: boat.speed, grown, frames: N - warm, max: G.attributes.aA.count };
  };
  const fair = run(7, 1, 60);
  ok('fair breeze: bow spray flies, the wind tears nothing off (windy 0)', fair.maxLive > 10 && fair.windy === 0 && fair.bad === 0, `speed ${fair.speed.toFixed(2)} m/s, up to ${fair.maxLive} of ${fair.max} particles`);
  const gale = run(15, 1.8, 60, 4);
  ok('gale: spume is torn off the bow wave and the wake', gale.windy > 0.9 && gale.maxLive > fair.maxLive && gale.mist > fair.mist && gale.bad === 0, `speed ${gale.speed.toFixed(2)} m/s, up to ${gale.maxLive} of ${gale.max} particles`);
  ok('never more particles than the buffer holds', gale.maxLive <= gale.max);
  if (gale.grown === null) console.log('SKIP heap check (run with --expose-gc)');
  else {
    const per = gale.grown / gale.frames;
    // (a coarse leak check: the garbage collector's own noise is about a hundred bytes a frame either way)
    ok('a gale with four other boats and their wakes: the heap does not grow frame by frame', per < 300, `${(gale.grown / 1024).toFixed(1)} kB over ${gale.frames} frames (${per.toFixed(1)} bytes a frame)`);
  }
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
