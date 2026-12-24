// Tidewright: a person at the waterline. Where a leg, a chest, an arm or a head comes through the sea the water lies against it: a dark
// meniscus, a thin broken line that laps up and down, a few small waves standing off it, and white water only when he moves through it.
// Skin and clothes are wet up to there and a little above, and stay so for a while when the water drops away.
//   import { bodyWater } from './bodywater.js'
//   bodyWater.init({ ocean, camera, ripples })        once (index.html); before that every call does nothing
//   bodyWater.step(o, rig, mode, dt, t, mat)          once a frame for each person in or near the water, after the pose. o: a small object the
//                                                     caller keeps; mat: the material that shows the wet band (none: the line only)
//   sections(rig, sea, out)                           pure: where the body cuts the plane sea = { x, z, y, sx, sz } -> n ellipses in out
// It draws nothing of its own: the lines are quads in ripples.js's one mesh (collar), the band is a few lines in the characters' shader (shared.js).
import * as THREE from 'three';
export const BODY = { far: 48, step: 0.45, up: 0.05, dry: 26, sink: 0.05, most: 10 };   // m to the eye; m between the sea's samples; m the wet edge stands above the sea; s it dries in; m/s it runs down; ellipses a person
/** World uniform of the player's own wet band: x, z, the height it reaches, how wet (0..1). A friend's material has its own in userData.body. */
export const BODY_WET = { value: new THREE.Vector4(0, 0, -99, 0), sea: { value: new THREE.Vector4(-99, 0, 0, 0) } };   // sea: the plane of the water about him: height at (x, z), slopes, 1 in it
/** The same for one more person: put it in his material's userData.body before the material is used. */
export const newBodyWet = () => ({ value: new THREE.Vector4(0, 0, -99, 0), sea: { value: new THREE.Vector4(-99, 0, 0, 0) } });
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// the body as round bars between bones: [from, to, radius]
const BARS = [['LL.hip', 'LL.knee', 0.088], ['RL.hip', 'RL.knee', 0.088], ['LL.knee', 'LL.foot', 0.058], ['RL.knee', 'RL.foot', 0.058], ['pelvis', 'neck', 0.165], ['neck', 'head', 0.15, 0.2], ['L.sh', 'L.el', 0.058], ['R.sh', 'R.el', 0.058], ['L.el', 'L.hand', 0.046], ['R.el', 'R.hand', 0.046]];
const at = (rig, k) => { const i = k.indexOf('.'); return i < 0 ? rig[k] : rig[k.slice(0, i)][k.slice(i + 1)]; };
export const newSections = () => Array.from({ length: BODY.most }, () => ({ x: 0, z: 0, yaw: 0, hl: 0, hw: 0, bar: 0 }));
/** Where the bars cut the sea. An upright bar gives a round, a lying one a long oval as far as it is awash. */
export function sections(rig, sea, out) {
  let n = 0;
  for (let b = 0; b < BARS.length && n < out.length; b++) {
    const [ka, kb, r, ext = 0] = BARS[b], A = at(rig, ka), B = at(rig, kb); if (!A || !B) continue; const a = A.matrixWorld.elements, c = B.matrixWorld.elements;
    let dx = c[12] - a[12], dy = c[13] - a[13], dz = c[14] - a[14]; if (ext) { const L = Math.hypot(dx, dy, dz) || 1, k = (L + ext) / L; dx *= k; dy *= k; dz *= k; }
    const h0 = a[13] - (sea.y + (a[12] - sea.x) * sea.sx + (a[14] - sea.z) * sea.sz), h1 = h0 + dy - dx * sea.sx - dz * sea.sz, dh = h1 - h0;
    if (Math.min(h0, h1) > r || Math.max(h0, h1) < -r) continue;
    const L = Math.hypot(dx, dy, dz) || 1, run = Math.hypot(dx, dz), up = Math.min(1, Math.abs(dh) / L), rr = r * Math.sqrt(Math.max(0, 1 - 0));   // up: 1 for a bar that stands
    // the stretch of its axis that is within r of the sea
    let t0 = 0, t1 = 1; if (Math.abs(dh) > 1e-5) { const p = (-r - h0) / dh, q = (r - h0) / dh; t0 = clamp(Math.min(p, q), 0, 1); t1 = clamp(Math.max(p, q), 0, 1); } if (t1 <= t0) continue;
    const tm = Math.abs(dh) > 1e-5 ? clamp(-h0 / dh, t0, t1) : (t0 + t1) / 2, d = Math.abs(h0 + dh * tm), w = Math.sqrt(Math.max(0, rr * rr - d * d)); if (w < 0.012) continue;
    const E = out[n++], mid = up > 0.6 ? tm : (t0 + t1) / 2; E.x = a[12] + dx * mid; E.z = a[14] + dz * mid; E.hw = w; E.bar = b;
    E.hl = up > 0.6 ? w / Math.max(0.6, up) : Math.max(w, run * (t1 - t0) / 2 * 0.86 + w * 0.35); E.yaw = run > 1e-4 ? Math.atan2(dx, dz) : 0;
  }
  return n;
}
let D = null; const out = newSections(), sea = { x: 0, z: 0, y: 0, sx: 0, sz: 0 };
export const bodyWater = {
  init(d) { D = d; return bodyWater; }, get last() { return out; }, stats: { n: 0 },
  step(o, rig, mode, dt, t, mat = null) {
    if (!D || !rig || !(dt > 0)) return 0; const U = mat ? (mat.userData.body || BODY_WET) : null, q = rig.pelvis.matrixWorld.elements, x = q[12], z = q[14];
    const c = D.camera.position, far = Math.max(Math.abs(x - c.x), Math.abs(z - c.z)) > BODY.far, foot = Math.min(rig.LL.foot.matrixWorld.elements[13], rig.RL.foot.matrixWorld.elements[13]);
    const v0 = o.on ? Math.hypot(x - o.x, z - o.z) / dt : 0, v = v0 > 20 ? o.v || 0 : Math.min(6, v0);   // (over 20 m/s: he was put somewhere else, or the origin moved)
    o.v = (o.v || 0) + (v - (o.v || 0)) * Math.min(1, dt * 5); o.x = x; o.z = z; o.on = true;
    const H = D.ocean.heightAt(x, z, t), wet = !far && mode !== 'helm' && foot < H + 0.12 && mode !== 'crew'; let n = 0;
    if (wet) {
      const e = BODY.step; sea.x = x; sea.z = z; sea.y = H; sea.sx = clamp((D.ocean.heightAt(x + e, z, t) - H) / e, -0.5, 0.5); sea.sz = clamp((D.ocean.heightAt(x, z + e, t) - H) / e, -0.5, 0.5);
      o.rise = (o.rise || 0) + ((o.h == null ? 0 : (H - o.h) / dt) - (o.rise || 0)) * Math.min(1, dt * 4); o.h = H;
      n = sections(rig, sea, out); const R = D.ripples && D.ripples(); const go = Math.max(clamp((o.v - 0.25) / 1.6, 0, 1), mode === 'swim' ? 0.45 : 0.12), lap = clamp(0.5 + o.rise * 1.4, 0.2, 1);
      if (R && R.collar) for (let i = 0; i < n; i++) { const E = out[i], y = H + (E.x - x) * sea.sx + (E.z - z) * sea.sz; R.collar(E.x, y, E.z, E.yaw, E.hl, E.hw, sea.sx, sea.sz, go, lap, E.bar); }
      // and small waves run out from him: with every step and stroke, slowly from the hands of one who treads water, none from one who stands
      if (R && R.soft && n) { o.run = (o.run || 0) + dt * (Math.min(o.v, 3) * 1.5 + (mode === 'swim' ? 0.75 : 0)); if (o.run > 1) { o.run = 0; o.sd = -(o.sd || 1); const y = rig.root.rotation.y, d = 0.16 * o.sd; R.soft(x + Math.cos(y) * d, z - Math.sin(y) * d, 0.8 + 0.7 * go, 1.5 + 0.4 * go, 0.55 + 0.4 * go); } }
    } else o.h = null;
    bodyWater.stats.n = n;
    // how high he is wet: at once up to the sea and a little over it, then it runs down and dries. The band goes with him, so it is kept from his feet up.
    const reach = wet && H > foot ? H - foot + BODY.up : -1;
    if (reach > 0) { o.top = Math.max(reach, (o.top ?? -1) - BODY.sink * dt); o.k = 1; } else if (o.k > 0) { o.top = Math.max(0.12, o.top - BODY.sink * 0.35 * dt); o.k = Math.max(0, o.k - dt / BODY.dry); }
    if (U && U.sea) U.sea.value.set(wet ? H : -99, sea.sx, sea.sz, wet ? 1 : 0);
    if (U) U.value.set(x, z, foot + (o.top ?? -99), mode === 'swim' || mode === 'dive' ? 0 : o.k || 0);   // (in the water he is wet all over already: character.js setWet)
    return n;
  },
};
