// Tidewright seal rig: the seals' and sea lions' own parts and how they carry themselves on land. fishrig.js builds the lofted body and
// the swim bend; this file adds the muzzle, jaw, ears and flippers, and the land pose, which is bent into the same mesh by the vertex shader:
//   a sea lion (eared) sits up on its long fore flippers, chest and head high, its hind feet turned forward under it, and walks on all four;
//   a true seal lies on its belly like a banana, head and hind end lifted, its short fore flippers at its sides, and heaves itself along.
// Per animal: aLand = (on land 0..1, head turned -1.6..1.6 rad, chest and head raised 0..1, + yawn / - scratch -1..1),
//             aGait = (step phase, step 0..1, head nod rad, spare). In the water both stay 0 and only the swim bend shows.
import * as THREE from 'three';

export const eared = (sp) => sp.id === 'sealion';
/** Metres from the model's origin down to the rock it lies or sits on. */
export function sealGround(sp, F) { const b = eared(sp) ? 0.72 : 0.55, S = F.sec(b); return S.db - S.cy; }

export const SEAL_DECL = /* glsl */`
attribute vec4 aLand; attribute vec4 aGait; uniform vec4 uSealA; uniform vec4 uSealB;   // A: ground, hind foot length, eared, ankle half breadth; B: jaw hinge y, z
void slArc(inout vec3 p, inout vec3 n, float s0, float y0, float len, float a, float dir) {   // bends all beyond spine point s0, over len body lengths, by a (up)
  float z0 = (0.42 - s0) * uLenG, l = len * uLenG, d = dir * (p.z - z0); if (d <= 0.0) return;
  float t = min(d, l), k = (abs(a) < 1e-3 ? 1e-3 : a) / l, f = k * t, r = d - t, h = p.y - y0, c = cos(f), s = sin(f), nz = n.z * dir;
  p.z = z0 + dir * (s / k + r * c - h * s); p.y = y0 + (1.0 - c) / k + r * s + h * c;
  n.z = dir * (nz * c - n.y * s); n.y = n.y * c + nz * s;
}
void slSpine(inout vec3 p, inout vec3 n) {   // the land pose of anything fixed to the spine
  float on = aLand.x, up = aLand.z, e = uSealA.z, g = -aGait.y * sin(aGait.x);
  float hip = mix(0.05 + 0.24 * up + 0.13 * g, 0.12 + 0.72 * up, e), neck = mix(0.04 + 0.42 * up, 0.12 + 0.36 * up, e), tot = hip + neck;
  float hz = (0.42 - 0.17) * uLenG, w = smoothstep(hz - 0.12 * uLenG, hz + 0.03 * uLenG, p.z), tw = aLand.y * on;   // the head turns: round the neck when that stands up, by a bend of it when it lies level
  slArc(p, n, 0.17, 0.0, 0.07, on * (aGait.z - 0.8 * tot + mix(0.12, 0.05, e)), 1.0);
  { float f = tw * w * sin(clamp(tot, 0.0, 1.5)), c = cos(f), s = sin(f); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); n.xy = vec2(c * n.x - s * n.y, s * n.x + c * n.y); }
  { // sideways bend of the neck
    float lv = tw * cos(clamp(tot, 0.0, 1.5)), z0 = (0.42 - 0.3) * uLenG, l = 0.15 * uLenG, d = p.z - z0;
    if (d > 0.0) { float t = min(d, l), k = (abs(lv) < 1e-3 ? 1e-3 : lv) / l, f = k * t, r = d - t, c = cos(f), s = sin(f), x = p.x, nx = n.x;
      p.z = z0 + s / k + r * c - x * s; p.x = (1.0 - c) / k + r * s + x * c; n.x = nx * c + n.z * s; n.z = n.z * c - nx * s; } }
  slArc(p, n, 0.32, -0.02 * uLenG, 0.13, on * neck, 1.0);
  slArc(p, n, mix(0.45, 0.64, e), -uSealA.x, mix(0.16, 0.24, e), on * hip, 1.0);
  slArc(p, n, mix(0.62, 0.8, e), -uSealA.x, 0.24, on * (1.0 - e) * (0.3 + 0.3 * up - 0.25 * g), -1.0);
  slArc(p, n, 0.72, 0.0, 0.1, -0.26 * on * e, -1.0);   // a sea lion's hips sit down on the rock
}
void slSealPose(inout vec3 p, inout vec3 n) {
  float on = aLand.x; float part = aRig.y;
  if (part > 4.5 && aLand.w > 0.0) {   // the lower jaw drops in a yawn or a bark
    float a = -0.5 * aLand.w, c = cos(a), s = sin(a); vec2 q = p.zy - uSealB.yx; p.zy = uSealB.yx + vec2(q.x * c - q.y * s, q.x * s + q.y * c); n.zy = vec2(n.z * c - n.y * s, n.z * s + n.y * c);
  }
  if (on < 0.002) return;
  float side = aRig.z >= 0.0 ? 1.0 : -1.0, L = uLenG, e = uSealA.z, u = aSurf.x, G = -uSealA.x;
  bool fore = part > 1.5 && part < 2.5, hind = part > 2.5 && part < 3.5;
  if (!fore && !(hind && e > 0.5)) {
    if (part < 0.5) p.x *= 1.0 + 0.05 * on * smoothstep(0.0, -0.8, aSurf.z);   // the belly spreads where it lies
    slSpine(p, n); return;
  }
  float th = (part - floor(part + 0.5)) * 5.0, chord = aSurf.z; vec3 q, m;
  if (fore) {   // from the shoulder down to the wrist on the rock, and the hand laid flat on it, turned out and back
    vec3 S = vec3(aRig.z, aRig.w, aSurf.y), sn = vec3(0.0, 1.0, 0.0); slSpine(S, sn);
    float ph = aGait.x + e * side * 1.57, scr = (1.0 - e) * max(0.0, -aLand.w) * step(0.0, side);
    vec3 F = vec3(S.x + side * mix(0.012, 0.045, e) * L, G + 0.008 * L, S.z + mix(-0.015, 0.035, e) * L + mix(0.05, 0.075, e) * L * aGait.y * cos(ph));
    F.y += mix(0.02, 0.045, e) * L * aGait.y * max(0.0, -sin(ph)) + scr * L * (0.05 + 0.012 * sin(aGait.x * 5.0)); F.z += scr * 0.05 * L * sin(aGait.x * 5.0);
    vec3 H = normalize(vec3(side * mix(0.45, 0.7, e), 0.0, -0.72)) * mix(0.05, 0.135, e) * L; float a = smoothstep(0.0, 1.0, clamp(u / 0.55, 0.0, 1.0)), hd = clamp((u - 0.5) / 0.5, 0.0, 1.0);
    q = mix(S, F, a) + H * hd; q.z -= 0.022 * L * sin(3.1416 * min(u / 0.55, 1.0)) * e;
    vec3 C = normalize(mix(vec3(side * 0.25, 0.1, 1.0), vec3(side * 0.66, 0.0, 0.75), hd)); q += C * chord * mix(0.85, 1.0, hd);
    vec3 N = normalize(mix(vec3(side, 0.1, -0.25 * side), vec3(0.0, 1.0, 0.0), smoothstep(0.35, 0.6, u))); q += N * th * L * mix(0.016, 0.005, smoothstep(0.2, 0.7, u)); m = N * (th < 0.0 ? -1.0 : 1.0) + C * chord / L * 6.0;
  } else {   // the hind feet turned forward beside the hips, flat on the rock
    float ph = aGait.x - side * 1.57, scr = max(0.0, -aLand.w) * step(0.0, side);
    vec3 A = vec3(side * uSealA.w, aRig.w, aSurf.y), an = vec3(0.0, 1.0, 0.0); slSpine(A, an); A.y = max(A.y, G + 0.03 * L); vec3 D = normalize(vec3(side * 0.62, 0.0, 0.8 - 0.25 * scr));
    q = A + D * u * uSealA.y; q.y = mix(A.y, G + 0.008 * L, smoothstep(0.0, 0.35, u)); q.z += 0.05 * L * aGait.y * cos(ph) * u; q.y += 0.03 * L * aGait.y * max(0.0, -sin(ph)) * u;
    q.y += scr * L * u * (0.2 + 0.03 * sin(aGait.x * 5.0)); q.z += scr * L * u * (0.08 + 0.035 * cos(aGait.x * 5.0));
    vec3 C = vec3(-D.z, 0.0, D.x) * side; q += C * chord; q.y += th * L * 0.006; m = normalize(vec3(0.0, th < 0.0 ? -1.0 : 1.0, 0.0) + C * chord / L * 6.0);
  }
  p = mix(p, q, on); n = normalize(mix(n, m, on) + vec3(0.0, 1e-4, 0.0));
}`;

/** The seal's parts beside its body, into fishrig.js's Mesher m. H: { ellipsoid, eyeball }. */
export function addSealParts(m, sp, F, H) {
  const L = F.L, B = F.bodyEnd, E = eared(sp), C = sp.color, lo = !!sp._lo, z = (b) => F.zOf(b * B), col = (h) => new THREE.Color(h);
  const fin = col(C.fin), dark = col('#17130f'), pad = col(C.muzzle ?? C.belly), pink = col('#a8565c'), chin = col(C.chin ?? C.belly);
  // the blade of a flipper: K sections across it, each a flat lens of 4 points. at(u) -> { p: centre, c: chord direction, w: half chord, t: half thickness, n: face }
  const blade = (K, part, piv, s0, at) => {
    let prev = null;
    for (let k = 0; k <= K; k++) {
      const u = k / K, A = at(u), ring = [[1, 0], [0.12, 1], [-1, 0], [0.12, -1]].map(([v, t]) => m.v(
        A.p[0] + A.c[0] * A.w * v + A.n[0] * A.t * t, A.p[1] + A.c[1] * A.w * v + A.n[1] * A.t * t, A.p[2] + A.c[2] * A.w * v + A.n[2] * A.t * t,
        fin, s0 + (A.s ?? 0), part + 0.2 * t, piv[0], piv[1], u, piv[2], A.w * v));
      if (prev) for (let j = 0; j < 4; j++) m.quad(prev[j], ring[j], ring[(j + 1) % 4], prev[(j + 1) % 4]);
      prev = ring;
    }
  };
  const bump = (u, tip) => Math.sqrt(Math.max(0, 1 - Math.max(0, (u - tip) / (1 - tip)) ** 2));
  for (const side of [1, -1]) {
    { // fore flipper, as it is held in swimming: out, down and swept back
      const b = E ? 0.4 : 0.36, S = F.sec(b), an = (E ? -38 : -42) * Math.PI / 180, [rx, ry] = F.ring(S, side > 0 ? an : Math.PI - an), piv = [rx * 0.86, S.cy + (ry - S.cy) * 0.86, z(b)];
      const len = (E ? 0.27 : 0.135) * L, d = E ? [side * 0.72, -0.42, -0.55] : [side * 0.5, -0.45, -0.74], q = [side * 0.42, -0.34, -0.84], w0 = (E ? 0.056 : 0.036) * L, w1 = (E ? 0.052 : 0.036) * L;
      const n = [side * 0.45, 0.88, 0.1];
      blade(lo ? 3 : E ? 7 : 5, 2, piv, b * B, (u) => { const h = u * u * 0.5; return { p: [0, 1, 2].map((i) => piv[i] + len * (d[i] * (u - h) + q[i] * h)), c: [side * 0.45, -0.1, 0.88], w: Math.max(0.002 * L, (w0 + (w1 - w0) * u) * bump(u, 0.55)), t: (0.016 - 0.012 * u) * L, n }; });
    }
    { // hind flipper: a true seal's soles face each other, a sea lion's lie flat
      const S = F.sec(1), len = (1 - B) * L * 1.06, piv = [side * S.w * 0.55, S.cy, z(0.985)], n = E ? [0, 1, 0] : [side, 0, 0], w0 = 0.018 * L, w1 = (E ? 0.042 : 0.05) * L;
      blade(lo ? 2 : 5, 3, piv, B, (u) => ({ s: u * (1 - B), p: [piv[0] + side * len * u * (E ? 0.22 : 0.1), piv[1], piv[2] - len * u], c: E ? [side, 0, 0.1] : [0, 1, 0], w: Math.max(0.003 * L, (w0 + (w1 - w0) * u) * bump(u, 0.8)), t: (0.012 - 0.009 * u) * L, n }));
    }
  }
  const e = sp.eye, hb = E ? 0.075 : 0.05;   // muzzle
  const M = F.sec(hb), T = F.sec(0), zt = z(0), Rm = lo ? 2 : 4, Cm = lo ? 5 : 7;
  for (const side of [1, -1]) {
    H.ellipsoid(m, [side * M.w * 0.42, M.cy - M.db * 0.12, z(hb * 0.5)], M.w * 0.56, M.db * 0.62, 0.034 * L, pad, 0.01, 1, [0, 0, 0], Rm, Cm);   // whisker pads
    if (!lo) for (let k = 0; k < 3; k++) {   // whiskers
      const y = M.cy - M.db * (0.05 + 0.22 * k), x = side * M.w * 0.85, zz = z(hb * 0.45), t = 0.0012 * L, wh = col('#d9d2c2'), v = (a, bb, c) => m.v(a, bb, c, wh, 0.01, 1, 0, 0, 0, 0, 0);
      m.tri(v(x, y + t, zz), v(x, y - t, zz), v(x + side * 0.045 * L, y - (0.006 + 0.008 * k) * L, zz - 0.012 * L));
    }
    if (E) { const S = F.sec(0.165), ex = S.w * 0.93, ey = S.cy + S.dt * 0.3, ez = z(0.165);   // small rolled ears lying back
      H.ellipsoid(m, [side * (ex + 0.005 * L), ey, ez - 0.01 * L], 0.006 * L, 0.0065 * L, 0.017 * L, fin, 0.165 * B, 1, [0, 0, 0], 2, 5); }
  }
  H.ellipsoid(m, [0, T.cy + 0.3 * T.dt, zt + 0.012 * L], T.w * 0.62, T.dt * 0.55, 0.012 * L, dark, 0, 1, [0, 0, 0], lo ? 2 : 3, 6);   // nose
  const jz = z(hb * 0.75), jy = M.cy - M.db * 0.72;
  H.ellipsoid(m, [0, jy, jz - 0.006 * L], M.w * 0.66, M.db * 0.5, 0.056 * L, chin, 0.02, 5, [0, 0, 0], Rm, Cm);   // lower jaw
  if (!lo) for (const [dy, part] of [[M.db * 0.3, 5], [M.db * 0.24, 1]]) {   // the tongue on it, the palate above: shut away until it yawns
    const c = [0, 1, 2, 3].map((k) => m.v([1, -1, -1, 1][k] * M.w * 0.42, jy + dy, jz + [1, 1, -1, -1][k] * 0.032 * L, pink, 0.02, part, 0, 0, 0, 0, 0)); m.quad(...c);
  }
  { const S = F.sec(e.at), r = e.r * L, sc = col(e.col ?? '#15110e'), gl = col('#ffffff'), an = e.ang * Math.PI / 180;
    for (const side of [1, -1]) {
      const [x, y] = F.ring(S, side > 0 ? an : Math.PI - an), ax = [side * 0.8, 0.22, 0.56], c = [x - side * r * 0.35, y, z(e.at)];
      H.eyeball(m, c, r, ax, sc, sc, e.at * B, lo ? 6 : 9, 1, lo ? 1 : 2, 0.62, 0.55 * Math.PI);
      if (!lo) { const g = [side * 0.62, 0.6, 0.5]; H.eyeball(m, c.map((v, i) => v + g[i] * r * 0.97), r * 0.2, g, gl, gl, e.at * B, 5, 1, 0, 1.8, 1.8); }
    } }
}
/** Uniforms of the land pose for a resolved species. */
export function sealUniforms(sp, F) {
  const L = F.L, hb = eared(sp) ? 0.075 : 0.05, M = F.sec(hb), S = F.sec(1);
  return { uSealA: { value: new THREE.Vector4(sealGround(sp, F), (1 - F.bodyEnd) * L * 1.06, eared(sp) ? 1 : 0, S.w * 0.7) }, uSealB: { value: new THREE.Vector4(M.cy - M.db * 0.5, F.zOf((hb * 0.75) * F.bodyEnd) - 0.05 * L, 0, 0) } };
}
