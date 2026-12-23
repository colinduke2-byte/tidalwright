// A bow rider lying athwart the player's stem ends clear of her when it is slid out (sealife.js slideOut), whatever its heading.
// Measured as tests/avoid/lifehull.mjs measures her: the animal's capsule (9 spheres) against her ellipse, keel to deck.
//   node --import ./tests/zone/on-index.mjs tests/avoid/bowslide-node.mjs
import * as THREE from 'three';
const R = process.env.TW_ROOT || new URL('../../', import.meta.url).pathname;
const { createWorld } = await import(R + 'world.js'), L = await import(R + 'sealife.js');
const scene = new THREE.Scene(), life = L.createSeaLife(scene, createWorld(scene), {});
let a = 11; const rnd = (lo, hi) => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return lo + (hi - lo) * (((t ^ t >>> 14) >>> 0) / 4294967296); };
let bad = 0;
for (const [name, bow, beam, dr] of [['tier 3', 11.6, 2.4, 1.95], ['tier 1', 6.6, 1.5, 1.1]]) {
  const hs = { c: (bow - 3.6) / 2, a: (bow + 3.6) / 2, b: beam }, boat = { position: new THREE.Vector3(3, 0, -7), heading: 0.6, speed: 4.5, hullShape: hs };
  life.setHull(boat, dr); const fx = Math.sin(0.6), fz = Math.cos(0.6), mid = hs.c, hl = hs.a;
  const pen = (x, y, z, r) => { const dx = x - 3, dz = z + 7, lx = dx * fz - dz * fx, lz = dx * fx + dz * fz, uu = Math.abs((lz - mid) / hl), hb = uu >= 1 ? 0.15 : hs.b * Math.sqrt(Math.max(1 - uu * uu, 0.02)), ex = Math.abs(lx) - hb, ez = Math.max(-3.6 - lz, lz - bow), ey = Math.max(-dr - y, y - 1), o = Math.hypot(Math.max(ex, 0), Math.max(ey, 0), Math.max(ez, 0)); return r - (o > 0 ? o : Math.max(ex, ey, ez)); };
  for (const id of ['spinner', 'dolphin', 'orca']) {
    const P = life.populations.find((p) => p.sp.id === id); if (!P) { console.log('--  ', id, 'is not in this sea'); continue; }
    P.build(); const i = P.groups[0].i0, k = i * 3, C = P.capsule(), sc = P.scale[i], M = P.hullBody;
    const run = (old) => { P.hullBody = old ? function (...q) { return M.apply(this, q.slice(0, 5)); } : M; a = 11; let n = 0, worst = 0, far = 0;
      for (let q = 0; q < 20000; q++) {
        const lat = rnd(-1.2, 1.2), al = bow + rnd(-1.5, 1), y = -rnd(0.6, dr + 0.3), h = C.h * sc; P.yaw[i] = rnd(-3.14, 3.14); P.pitch[i] = rnd(-0.4, 0.4);
        const x0 = 3 + lat * fz + al * fx, z0 = -7 - lat * fx + al * fz; P.p[k] = x0; P.p[k + 1] = y; P.p[k + 2] = z0; P.v[k] = P.v[k + 2] = 0; P.slideOut(i); far = Math.max(far, Math.hypot(P.p[k] - x0, P.p[k + 2] - z0));
        const cp = Math.cos(P.pitch[i]); let w = -1; for (let s = -4; s <= 4; s++) { const d = C.cz * sc + s / 4 * h; w = Math.max(w, pen(P.p[k] + Math.sin(P.yaw[i]) * cp * d, y + C.cy * sc + Math.sin(P.pitch[i]) * d, P.p[k + 2] + Math.cos(P.yaw[i]) * cp * d, C.r * sc)); }
        if (w > 0.02) n++; worst = Math.max(worst, w);
      } delete P.hullBody; return { n, worst, far }; };
    const o = run(true), g = run(false), s = (v) => `${v.n} of 20000 still inside (worst ${v.worst.toFixed(2)} m, longest slide ${v.far.toFixed(2)} m)`;
    if (g.n) { bad++; console.log('FAIL', name, id, s(g)); } else console.log('ok  ', name, id, s(g) + '; by the shorter way out alone: ' + s(o));
  }
}
console.log(bad ? 'FAIL' : 'ALL PASS'); process.exit(bad ? 1 : 0);
