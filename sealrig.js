// Tidewright seal rig: the seals' and sea lions' own parts and how they carry themselves on land. fishrig.js builds the lofted body and
// the swim bend; this file adds the muzzle, jaw, ears and flippers, and the land pose, which is bent into the same mesh by the vertex shader:
//   a sea lion (eared) sits up on its long fore flippers, chest and head high, its hind feet turned forward under it, and walks on all four;
//   a true seal lies on its belly like a banana, head and hind end lifted, its short fore flippers at its sides, and heaves itself along.
// and the swimming pose, bent in before the swim wave: the neck turns, nods and stretches; a true seal holds its short fore flippers flat to its
// sides, puts the inner one out to steer, and sweeps two webbed hind flippers from side to side, palm to palm; a sea lion flies on its long fore
// flippers (up and out, down and back, then clapped to its sides for the glide) and trails its hind feet.
// Per animal: aLand = (on land 0..1, head turned -1.6..1.6 rad, on land: chest and head raised 0..1 / in the water: neck stretched 0..1,
//                      + jaw open / - scratch -1..1),
//             aGait = (step or stroke phase, step 0..1 / fore flippers: sea lion's stroke, seal's held out 0..1, head nod rad, eyes shut 0..1).
// The face (eyes' rims and lids, nose, nostrils, mouth line, ear holes, whisker spots) and the mottled coat are drawn on the skin by SEAL_FRAG, from the
// place on the resting body, so there is no seam and nothing is stuck on.
import * as THREE from 'three';

export const eared = (sp) => sp.id === 'sealion';
/** Metres from the model's origin down to the rock it lies or sits on. */
export function sealGround(sp, F) { const b = eared(sp) ? 0.72 : 0.55, S = F.sec(b); return S.db - S.cy; }

export const SEAL_DECL = /* glsl */`
attribute vec4 aLand; attribute vec4 aGait; uniform vec4 uSealA; uniform vec4 uSealB; uniform vec4 uSealC; varying vec3 vRest; varying vec2 vFace;   // A: ground, hind foot length, eared, ankle half breadth; B: jaw hinge y, z, mouth y, its length; C: fore flipper length, hind half breadth, neck y, spare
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
vec3 slKey(vec3 g, vec3 a, vec3 b, vec3 c, float p) {   // a sea lion's stroke: glide, up and out, half way down, back under the belly, glide
  return p < 0.24 ? mix(g, a, smoothstep(0.0, 0.24, p)) : p < 0.42 ? mix(a, b, smoothstep(0.24, 0.42, p)) : p < 0.6 ? mix(b, c, smoothstep(0.42, 0.6, p)) : mix(c, g, smoothstep(0.6, 0.86, p));
}
void slSealSwim(inout vec3 p, inout vec3 n, float bend, float ph, float amp) {   // the pose in the water, in the resting body's own space
  float w = 1.0 - aLand.x, L = uLenG, e = uSealA.z, part = aRig.y, side = aRig.z >= 0.0 ? 1.0 : -1.0, u = aSurf.x;
  vRest = p / L; vFace = vec2(max(aLand.w, 0.0), aGait.w);
  if (part < 0.5 || part > 4.5) {   // the lower jaw: everything under the mouth line
    float q = smoothstep(0.0, -0.004, p.y / L - uSealB.z) * smoothstep(uSealB.y - 0.01 * L, uSealB.y + 0.012 * L, p.z); if (part > 4.5) q = 1.0;
    float a = -0.5 * max(aLand.w, 0.0) * q, c = cos(a), s = sin(a); vec2 d = p.zy - uSealB.yx; p.zy = uSealB.yx + vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  }
  if (w < 0.002) return;
  if (part > 1.5 && part < 2.5) {   // fore flipper: from the shoulder, along D, its broad side to N
    float th = (part - 2.0) * 5.0, v = u * u * 0.55; vec3 S = vec3(aRig.z, aRig.w, aSurf.y), D, N;
    if (e > 0.5) {
      float k = fract(aGait.x / 6.2832 - 0.07 * u), t = smoothstep(0.1, 0.8, side * bend) * (1.0 - aGait.y);   // (the tip follows the root; the inner flipper is a rudder)
      vec3 g = vec3(0.4, -0.42, -0.82), gn = vec3(0.82, 0.55, 0.1);
      D = mix(g, slKey(g, vec3(0.9, 0.34, 0.12), vec3(0.84, -0.5, 0.0), vec3(0.3, -0.72, -0.6), k), aGait.y); N = mix(gn, slKey(gn, vec3(-0.3, 0.92, 0.28), vec3(0.5, 0.8, -0.35), vec3(0.9, 0.3, -0.4), k), aGait.y);
      D = mix(D, vec3(0.85, -0.45, -0.3), t); N = mix(N, vec3(0.35, 0.85, 0.35), t);
    } else {
      float o = clamp(max(aGait.y * (0.62 + 0.38 * sin(aGait.x + side * 0.9)), smoothstep(0.12, 0.8, side * bend)), 0.0, 1.0);
      D = mix(vec3(0.16, -0.24, -0.95), vec3(0.8, -0.38, -0.4), o); N = mix(vec3(0.96, 0.28, 0.05), vec3(0.3, 0.9, 0.3), o);
    }
    D = normalize(D); vec3 D2 = normalize(D + vec3(0.0, 0.05, -0.45)); D.x *= side; D2.x *= side; N.x *= side; N = normalize(N); vec3 C = normalize(cross(D, N)) * side; N = normalize(cross(C, D)) * side;
    p = S + (D * (u - v) + D2 * v) * uSealC.x + C * aSurf.z + N * th * L * mix(0.017, 0.004, smoothstep(0.0, 0.85, u)); n = normalize(N * (th < 0.0 ? -1.0 : 1.0) * step(0.01, abs(th)) + C * aSurf.z / L * 9.0);
    return;
  }
  if (part > 2.5 && part < 3.5) {   // hind flippers: the one that pushes is spread, the other folded; both lag the ankle
    float push = side * cos(ph - 0.6), sp = mix(1.0, 0.72 + 0.5 * smoothstep(-0.2, 0.9, push), clamp(amp, 0.0, 1.0) * smoothstep(0.1, 0.5, u) * (1.0 - e));
    if (e < 0.5) p.y = aRig.w + (p.y - aRig.w) * sp; float back = aSurf.y - p.z, lag = 0.42 * amp * cos(ph - 5.2) * (1.0 - 0.6 * e); p.x += back * lag * u; n = normalize(n + vec3(0.0, 0.0, lag * n.x));
    return;
  }
  // the neck: sideways, up and down, and out of the shoulders
  float yaw = aLand.y * w, st = aLand.z * w, s = 0.42 - p.z / L, z0 = 0.12 * L, l = 0.15 * L, d = p.z - z0;
  p.xy = vec2(p.x, p.y - uSealC.z) * (1.0 - 0.13 * st * smoothstep(0.4, 0.27, s) * smoothstep(0.1, 0.2, s)) + vec2(0.0, uSealC.z);
  if (d > 0.0) { float t = min(d, l), k = (abs(yaw) < 1e-3 ? 1e-3 : yaw) / l, f = k * t, r = d - t, c = cos(f), sn = sin(f), x = p.x, nx = n.x;
    p.z = z0 + sn / k + r * c - x * sn; p.x = (1.0 - c) / k + r * sn + x * c; n.x = nx * c + n.z * sn; n.z = n.z * c - nx * sn; }
  slArc(p, n, 0.29, uSealC.z, 0.13, aGait.z * w, 1.0);
  p.z += 0.055 * L * st * smoothstep(0.36, 0.16, s);
}
void slSealPose(inout vec3 p, inout vec3 n) {
  float on = aLand.x; float part = aRig.y;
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


/** The face and coat, drawn on the skin. vRest: the place on the resting body, in body lengths. */
export const SEAL_FRAG = /* glsl */`
varying vec3 vRest; varying vec2 vFace; uniform vec4 uFaceE; uniform vec4 uFaceN; uniform vec4 uFaceM; uniform vec4 uCoat; uniform vec3 uPadC; uniform vec4 uSealB; uniform vec4 uSealC;   // E: eye x y z r; N: nose y z, its size, ear hole z; M: pad x y z r; coat: blotches a body length, how many, how strong, eared
float slH3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float slN3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(slH3(i), slH3(i + vec3(1, 0, 0)), f.x), mix(slH3(i + vec3(0, 1, 0)), slH3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(slH3(i + vec3(0, 0, 1)), slH3(i + vec3(1, 0, 1)), f.x), mix(slH3(i + vec3(0, 1, 1)), slH3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float slSeg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
vec3 slSealSkin(float h) {
  vec3 p = vRest, a = vec3(abs(p.x), p.yz); float px = max(fwidth(p.x) + fwidth(p.y) + fwidth(p.z), 1e-5) * 0.6;
  float n1 = slN3(p * vec3(1.0, 1.0, 0.8) * uCoat.x), n2 = slN3(p * uCoat.x * 2.3 + 7.0), w = (slN3(p * 14.0 + 3.0) - 0.5) * 0.5;
  vec3 c = mix(uBelly, uFlank, smoothstep(uLine.x - 0.32, uLine.x + 0.3, h + w)); c = mix(c, uDorsal, smoothstep(uLine.y - 0.4, uLine.y + 0.45, h + w));
  float head = smoothstep(0.24, 0.33, p.z);
  if (uCoat.y > 0.0) {   // blotches with a pale edge, thick on the back, thin on the belly, small on the head; far off they melt into the coat
    float q = n1 * 0.68 + n2 * 0.32, e = 1.0 - uCoat.y * (0.42 + 0.2 * smoothstep(-0.7, 0.6, h)) * (1.0 - 0.35 * head), aa = 0.035 + px * uCoat.x * 0.8, f = 1.0 - smoothstep(0.25, 1.2, px * uCoat.x);
    c = mix(c, c * 1.22 + 0.02, smoothstep(e - 0.16, e - 0.05, q) * 0.5 * f); c = mix(c, uSpotC, smoothstep(e - aa, e + aa, q) * uCoat.z * (1.0 - 0.4 * head) * (0.35 + 0.65 * f));
  }
  c *= 0.93 + 0.14 * n2;
  if (p.z > 0.2) {
    float pad = 1.0 - smoothstep(0.55, 1.25, length((a - uFaceM.xyz) * vec3(1.0, 1.1, 0.85)) / uFaceM.w), chin = smoothstep(uSealB.z + 0.02, uSealB.z - 0.035, p.y) * smoothstep(0.25, 0.34, p.z);
    c = mix(c, uPadC, max(pad, chin) * 0.72);
    float de = length((a - uFaceE.xyz) * vec3(1.0, 1.12, 0.92)) / uFaceE.w;
    c = mix(c, c * 1.3 + 0.03, (1.0 - smoothstep(1.5, 2.6, de)) * 0.45 * (1.0 - uCoat.w)); c = mix(c, vec3(0.045, 0.035, 0.03), 1.0 - smoothstep(1.02, 1.34, de));   // the dark wet rim, a pale ring round it
    { vec2 r = fract(vec2(a.z + a.y * 0.4, a.y) / 0.0085) - 0.5; c *= 1.0 - 0.6 * pad * (1.0 - smoothstep(0.1, 0.22 + px * 60.0, length(r))) * (1.0 - smoothstep(0.0012, 0.004, px)); }   // whisker spots
    float back = uFaceN.y - p.z, my = uSealB.z + 0.004 * smoothstep(0.0, 0.02, a.x) * 0.0 + 0.012 * smoothstep(0.55, 1.0, back / uSealB.w), ml = abs(p.y - my), on = 1.0 - smoothstep(uSealB.w * 0.9, uSealB.w, back);   // the mouth, turned up at its corner
    if (vFace.x > 0.02) { float gap = 1.0 - smoothstep(0.004, 0.011, ml); c = mix(c, mix(vec3(0.42, 0.14, 0.15), vec3(0.08, 0.02, 0.03), smoothstep(0.0, 0.04, back)), gap * on * smoothstep(0.02, 0.2, vFace.x)); }
    c = mix(c, vec3(0.07, 0.05, 0.045), (1.0 - smoothstep(0.0011, 0.0011 + px * 1.6, ml)) * on * 0.85);
    c = mix(c, vec3(0.09, 0.065, 0.06), (1.0 - smoothstep(0.0008, 0.0008 + px * 1.6, a.x)) * step(my, p.y) * step(p.y, uFaceN.x) * step(back, 0.03) * 0.7);   // the cleft under the nose
    float dn = length(vec3(a.x * 0.8, (p.y - uFaceN.x) * 1.15, (p.z - uFaceN.y) * 0.75)); c = mix(c, vec3(0.055, 0.045, 0.045), 1.0 - smoothstep(uFaceN.z * 0.85, uFaceN.z * 1.1 + px, dn));
    c = mix(c, vec3(0.005), (1.0 - smoothstep(0.0016, 0.0016 + px * 1.4, slSeg(vec2(a.x, p.y - uFaceN.x), vec2(0.0025, -0.004), vec2(0.0085, 0.004)))) * step(back, 0.02));   // nostrils: two slits in a V
    c = mix(c, vec3(0.06, 0.045, 0.04), (1.0 - smoothstep(0.0026, 0.0034 + px, length(a - vec3(a.x, uFaceE.y - 0.004, uFaceN.w)))) * step(uFaceE.x * 0.9, a.x) * (1.0 - uCoat.w));   // ear hole
  }
  return c;
}
vec3 slSealEye(vec3 f, vec3 skin) {   // f: across and up the eye in its own radii, z: which side
  float r = length(f.xy), px = fwidth(f.x) + fwidth(f.y), lid = mix(0.86 - 0.3 * f.x * f.x, -0.5, vFace.y);
  vec3 c = mix(vec3(0.004, 0.003, 0.003), vec3(0.02, 0.011, 0.007), smoothstep(0.35, 0.95, r) * (1.0 - smoothstep(0.95, 1.05, r)) * (0.6 - 0.4 * f.y));
  float q = px * 0.45; c = mix(c, vec3(1.0), (1.0 - smoothstep(0.15 - q, 0.15 + q, length(f.xy - vec2(0.26, 0.4)))) * 0.9); c = mix(c, vec3(0.1, 0.13, 0.15), 0.35 * (1.0 - smoothstep(0.08, 0.12, length(f.xy - vec2(-0.32, -0.34)))) * step(px, 0.12));   // the catch light, and a little of the bottom's
  c = mix(c, vec3(0.04, 0.03, 0.026), smoothstep(lid - 0.12 - px, lid - 0.1, f.y)); return mix(c, skin, smoothstep(lid, lid + px, f.y) * vFace.y);
}
vec3 slSealFin(vec3 c, float part, vec3 f) {   // toes and web, and claws at the end of a true seal's
  float hw = part < 2.5 ? uSealC.w : uSealC.y, v = clamp(f.z / max(hw, 1e-4), -1.0, 1.0), k = abs(fract(v * 2.5) - 0.5) * 2.0, claw = part < 2.5 ? 1.0 - uCoat.w : 0.0;
  c *= (0.88 + 0.2 * slN3(vRest * 40.0)) * mix(1.0, 0.74 + 0.34 * k, smoothstep(0.35, 0.8, f.x) * (1.0 - 0.6 * uCoat.w * step(part, 2.5)));
  return mix(c, vec3(0.03, 0.026, 0.024), claw * smoothstep(0.82, 0.86, f.x) * smoothstep(0.62, 0.74, k));
}
`;

// The head is one skin with the body: the pads of the muzzle, the hollow the eye lies in, the brow and the cheek are pushed out of or into the loft.
const gauss = (x, y, z, c, r) => Math.exp(-((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) / (r * r));
/** Where the face's parts are on species sp (body lengths, left side): eye, nose, pads, mouth, ear hole. */
export function sealFace(sp, F) {
  const L = F.L, B = F.bodyEnd, E = eared(sp), z = (b) => F.zOf(b * B) / L, sec = (b) => { const S = F.sec(b); return { w: S.w / L, dt: S.dt / L, db: S.db / L, cy: S.cy / L }; };
  const e = sp.eye, Se = F.sec(e.at), an = e.ang * Math.PI / 180, [ex, ey] = F.ring(Se, an), hb = E ? 0.036 : 0.03, M = sec(hb), T = sec(0), J = sec(hb * 1.6);
  const [ex2, ey2] = F.ring(F.sec(e.at + 0.012), an), t = [(ex2 - ex) / L, (ey2 - ey) / L, -0.012 * B], c = [-Se.w * Math.sin(an), Se.dt * Math.cos(an), 0].map((v) => v / L);   // along the head, round it
  let n = [c[1] * t[2] - c[2] * t[1], c[2] * t[0] - c[0] * t[2], c[0] * t[1] - c[1] * t[0]]; const nl = Math.hypot(...n) * (n[0] * c[1] - n[1] * c[0] > 0 ? 1 : 1); n = n.map((v) => v / nl); if (n[0] < 0) n = n.map((v) => -v);
  return { eye: [ex / L, ey / L, z(e.at)], eyeN: n, eyeR: e.r, pad: [M.w * 0.62, M.cy - M.db * 0.05, z(hb)], padR: M.w * 0.95, nose: [T.cy + T.dt * 0.42, z(0) + 0.35 * Math.min(T.w, T.dt)], noseR: Math.min(0.014, T.w * 0.6),
    mouth: T.cy - T.db * 0.42, mouthL: (E ? 0.085 : 0.066) * B + 0.01, hinge: [J.cy - J.db * 0.1, z(E ? 0.105 : 0.085)], ear: z(e.at + (E ? 0.066 : 0.05)), ey, brow: ey / L + e.r * 1.35 };
}
/** The body and head in one loft (Mesher m), finer at the face. */
export function addSealBody(m, sp, F) {
  const L = F.L, lo = !!sp._lo, fc = sealFace(sp, F), M = lo ? 8 : 22, white = new THREE.Color(1, 1, 1), hx = eared(sp) ? 1.25 : 1;
  const bs = lo ? [0, 0.05, 0.12, 0.2, 0.32, 0.46, 0.62, 0.78, 0.92, 1] : [0, 0.011, 0.023, 0.036, 0.05, 0.064, 0.078, 0.093, 0.11, 0.13, 0.155, 0.185].map((b) => b * hx).concat([0.27, 0.32, 0.38, 0.45, 0.52, 0.59, 0.66, 0.73, 0.79, 0.85, 0.9, 0.94, 0.975, 1]);
  const push = (x, y, z) => {   // body lengths in and out
    const s = x < 0 ? -1 : 1, X = Math.abs(x); let k = 0;
    k += 0.0062 * gauss(X, y, z, fc.pad, fc.padR * 0.72); k -= 0.0055 * gauss(X, y, z, fc.eye, fc.eyeR * 1.5); k += 0.0034 * gauss(X, y, z, [fc.eye[0] * 0.8, fc.brow, fc.eye[2] + 0.003], fc.eyeR * 1.1);
    k += 0.003 * gauss(X, y, z, [fc.eye[0] * 1.1, fc.eye[1] - fc.eyeR * 2.2, fc.eye[2] - 0.012], 0.02); k -= 0.003 * gauss(X * 1.6, y, z, [0, fc.nose[0] - 0.004, fc.nose[1]], 0.007);
    const r = Math.hypot(X, y - fc.eye[1] * 0.3) || 1; return [x + s * k * X / r, y + k * (y - fc.eye[1] * 0.3) / r, z + k * 0.35 * (z > fc.eye[2] ? 1 : 0)];
  };
  const S0 = F.sec(0), z0 = F.zOf(0), r0 = 0.72 * Math.min(S0.w, (S0.dt + S0.db) / 2), rings = [];
  const ring = (S, z, s, k) => { const pts = []; for (let j = 0; j < M; j++) { const p = F.ring(S, Math.PI / 2 + 2 * Math.PI * j / M); pts.push([p[0] * k, S.cy + (p[1] - S.cy) * k, p[2]]); }
    let ar = 0; const around = new Array(M).fill(0); for (let j = 1; j <= M / 2; j++) { ar += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]); around[j] = around[M - j] = ar; }
    rings.push(pts.map((p, j) => { const q = z / L > 0.2 && !lo ? push(p[0] / L, p[1] / L, z / L) : [p[0] / L, p[1] / L, z / L]; return m.v(q[0] * L, q[1] * L, q[2] * L, white, s, 0, 0, 0, s * L, around[j], p[2]); })); };
  if (!lo) for (const a of [0.42, 0.85, 1.22]) ring(S0, z0 + r0 * Math.cos(a), 0, Math.sin(a) * 0.97);   // the tip of the snout is round
  for (const b of bs) ring(F.sec(b), F.zOf(b * F.bodyEnd), b * F.bodyEnd, 1);
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < M; j++) { const k = (j + 1) % M; m.quad(rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]); }
  const E1 = F.sec(1), z1 = F.zOf(F.bodyEnd), nose = m.v(0, S0.cy, z0 + r0, white, 0, 0, 0, 0, 0, 0, 0), tail = m.v(0, E1.cy, z1 - 0.012 * L, white, F.bodyEnd, 0, 0, 0, F.bodyEnd * L, 0, 0), l = rings.length - 1;
  for (let j = 0; j < M; j++) { const k = (j + 1) % M; m.tri(nose, rings[0][j], rings[0][k]); m.tri(tail, rings[l][k], rings[l][j]); }
}

/** The seal's parts beside its body, into fishrig.js's Mesher m. H: { ellipsoid, eyeball }. */
export function addSealParts(m, sp, F, H) {
  const L = F.L, B = F.bodyEnd, E = eared(sp), C = sp.color, lo = !!sp._lo, z = (b) => F.zOf(b * B), col = (h) => new THREE.Color(h);
  const fin = col(C.fin);
  // the blade of a flipper: K sections across it, each a flat lens of 4 points. at(u) -> { p: centre, c: chord direction, w: half chord, t: half thickness, n: face }
  const blade = (K, part, piv, s0, at) => {
    let prev = null;
    for (let k = 0; k <= K; k++) {
      const u = 1 - (1 - k / K) ** 1.5, A = at(u),   // (closer together at the tip: it is round)
        ring = [[1, 0], [0.12, 1], [-1, 0], [0.12, -1]].map(([v, t]) => m.v(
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
      blade(lo ? 3 : 9, 2, piv, b * B, (u) => { const h = u * u * 0.5; return { p: [0, 1, 2].map((i) => piv[i] + len * (d[i] * (u - h) + q[i] * h)), c: [side * 0.45, -0.1, 0.88], w: Math.max(0.0012 * L, E ? w0 * (1 - 0.42 * u) * bump(u, 0.62) : (w0 + (w1 - w0) * u) * bump(u, 0.3)), t: (0.016 - 0.012 * u) * L, n }; });
    }
    { // hind flipper: a true seal's soles face each other, a sea lion's lie flat
      const S = F.sec(1), len = (1 - B) * L * 1.06, piv = [side * S.w * 0.5, S.cy, z(0.985)], n = E ? [0, 1, 0] : [side, 0, 0], w0 = 0.018 * L, w1 = (E ? 0.042 : 0.056) * L;
      blade(lo ? 2 : 8, 3, piv, B, (u) => ({ s: u * (1 - B), p: [piv[0] + side * len * u * (E ? 0.22 : 0.1), piv[1], piv[2] - len * u], c: E ? [side, 0, 0.1] : [0, 1, 0], w: Math.max(0.003 * L, (w0 + (w1 - w0) * u) * bump(u, E ? 0.66 : 0.74)), t: (0.012 - 0.009 * u) * L, n }));
    }
  }
  const fc = sealFace(sp, F);
  for (const side of [1, -1]) {
    if (!lo) for (let k = 0; k < 6; k++) {   // whiskers: out of the pads, back and down in a curve
      const r = k % 3, q = k / 5, x = side * (fc.pad[0] * 1.16 + 0.002 * r) * L, y = (fc.pad[1] + fc.padR * (0.34 - 0.34 * r)) * L, zz = (fc.pad[2] + 0.004 - 0.011 * (k > 2 ? 1 : 0)) * L, len = (E ? 0.075 : 0.06) * (0.75 + 0.3 * q) * L, t = 0.0011 * L, wh = col('#cfc8b6'), v = (a, bb, c) => m.v(a, bb, c, wh, 0.02, 1, 0, 0, 0, 0, 0);
      const P = [0, 0.5, 1].map((u) => [x + side * len * (0.9 * u - 0.2 * u * u), y - len * (0.02 + 0.13 * r) * u - len * 0.22 * u * u, zz - len * (0.3 * u + 0.35 * u * u)]), a0 = v(P[0][0], P[0][1] + t, P[0][2]), a1 = v(P[0][0], P[0][1] - t, P[0][2]), b0 = v(P[1][0], P[1][1] + t * 0.7, P[1][2]), b1 = v(P[1][0], P[1][1] - t * 0.7, P[1][2]);
      m.quad(a0, a1, b1, b0); m.tri(b0, b1, v(...P[2]));
    }
    if (E) { const b = sp.eye.at + 0.066, S = F.sec(b), ex = S.w * 0.95, ey = S.cy + S.dt * 0.3, ez = z(b);   // small rolled ears lying back
      H.ellipsoid(m, [side * (ex + 0.005 * L), ey, ez - 0.01 * L], 0.0055 * L, 0.006 * L, 0.017 * L, fin, b * B, 1, [0, 0, 0], lo ? 2 : 4, lo ? 5 : 7); }
    { // the eye: a low dome let into its hollow. aSurf: across and up it in eye radii, for the lids and the catch light
      const n = [fc.eyeN[0] * side, fc.eyeN[1], fc.eyeN[2]], r = fc.eyeR * L, R = r / 0.72, c = fc.eye.map((v, i) => (i ? v : v * side) * L - n[i] * (R * 0.7 + 0.0035 * L)), C = lo ? 6 : 14, K = lo ? 1 : 4, th = 0.86;
      let up = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]]; const ul = Math.hypot(...up); up = up.map((v) => v / ul); const ac = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]].map((v) => v * -side), bl = col('#ffffff');   // (across: forward)
      const at = (t, f) => { const st = Math.sin(t), ct = Math.cos(t), p = [0, 1, 2].map((i) => c[i] + R * (n[i] * ct + st * (ac[i] * Math.cos(f) + up[i] * Math.sin(f)))); return m.v(...p, bl, sp.eye.at * B, 4, 0, 0, st * Math.cos(f) / 0.72, st * Math.sin(f) / 0.72, side); };
      const pole = at(0, 0); let prev = null; for (let k = 1; k <= K; k++) { const rg = []; for (let j = 0; j < C; j++) rg.push(at(th * k / K, 2 * Math.PI * j / C)); for (let j = 0; j < C; j++) { const q = (j + 1) % C; if (prev) m.quad(prev[j], rg[j], rg[q], prev[q]); else m.tri(pole, rg[j], rg[q]); } prev = rg; }
    }
  }
}
/** Uniforms of the land pose for a resolved species. */
export function sealUniforms(sp, F) {
  const L = F.L, S = F.sec(1), f = sealFace(sp, F), E = eared(sp), C = sp.color, v4 = (...a) => ({ value: new THREE.Vector4(...a) }), sp_ = C.spots;
  return { uSealA: v4(sealGround(sp, F), (1 - F.bodyEnd) * L * 1.06, E ? 1 : 0, S.w * 0.7), uSealB: v4(f.hinge[0] * L, f.hinge[1] * L, f.mouth, f.mouthL), uSealC: v4((E ? 0.27 : 0.135) * L, (E ? 0.042 : 0.056) * L, F.sec(0.3).cy, (E ? 0.056 : 0.036) * L),
    uFaceE: v4(...f.eye, f.eyeR), uFaceN: v4(f.nose[0], f.nose[1], f.noseR, f.ear), uFaceM: v4(...f.pad, f.padR), uCoat: v4(sp_ ? 2.6 / sp_.cell : 20, sp_ ? sp_.r * 2.2 : 0, sp_ ? 0.8 : 0, E ? 1 : 0), uPadC: { value: new THREE.Color(C.muzzle ?? C.belly) } };
}
