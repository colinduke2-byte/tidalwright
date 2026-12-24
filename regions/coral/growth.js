// Tidewright: the shapes and the surface of what garden.js plants close round a diver in the coral chain. One unit each, foot at the origin, y up.
// Few triangles, round normals, and the home reef's own surfaces (coral-look.js coralLook: brain grooves, star polyps, plate rims, branching tips,
// a fan's lace), so that a head here is as alive as one there. Each head takes its pattern from where it stands, has a side that died and grew
// over with turf, warm and cool parts, and dark hollows. Whips are thin round stems that always turn their width to the eye (two triangles a
// length), and bend with the surge like the fans and the grass, each a little behind its foot.
//   SHAPES { kind: () => geometry, kindFar: ... }   geometry: position, normal, color (light and shade), aK (coral-look.js: pattern, u, v)
//   materialOf(kind)   two programs in all: 'coral-garden' (fans, whips, grass: lace and surge) and 'coral-garden-still' (the rest)
import * as THREE from 'three';
import { makeToonMaterial, SHARED } from '../../shared.js';
import { coralLook, PAT } from '../../coral-look.js';
import { N, sm, TAU } from '../../islands/common.js';

const V = THREE.Vector3;
/** Triangles with a shade, a pattern and its two numbers at each corner; corners of one part at one place share a round normal. */
export class Form {
  constructor() { this.p = []; this.c = []; this.k = []; this.g = []; this.part = 0; this.pat = 0; }
  tri(a, b, c) { for (const q of [a, b, c]) { const s = q.s ?? 1; this.p.push(q[0], q[1], q[2]); this.c.push(s, s, s); this.k.push(q.pat ?? this.pat, q.u ?? 0, q.v ?? 0); } this.g.push(this.part); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Rings of points stitched one to the next (each as many points as the next, or twice as many), the last closed by a point. */
  rings(R, top) {
    for (let r = 0; r + 1 < R.length; r++) { const A = R[r], B = R[r + 1], n = A.length, m = B.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (n === m) this.quad(A[i], A[j], B[j], B[i]); else { const b = ((i + 1) >> 1) % m; this.tri(A[i], A[j], B[b]); if (i & 1) this.tri(A[i], B[b], B[i >> 1]); } } }
    const L = R[R.length - 1]; if (top) for (let i = 0; i < L.length; i++) this.tri(L[i], L[(i + 1) % L.length], top);
  }
  /** A round tapering stick; u0, u1: how far along the branch it is, foot 0 .. 1 the growing tip. */
  stick(a, b, r0, r1, s0, s1, u0, u1, n = 3) {
    const d = new V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), e = new V().crossVectors(d, Math.abs(d.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0)).normalize(), f = new V().crossVectors(d, e); this.part++;
    const at = (p, r, i, s, u) => { const t = (i % n) / n * TAU, c = Math.cos(t) * r, h = Math.sin(t) * r; return P([p[0] + e.x * c + f.x * h, p[1] + e.y * c + f.y * h, p[2] + e.z * c + f.z * h], s, u); }, tip = P([b[0] + d.x * r1 * 1.4, b[1] + d.y * r1 * 1.4, b[2] + d.z * r1 * 1.4], s1, u1);
    for (let i = 0; i < n; i++) { this.quad(at(a, r0, i, s0, u0), at(a, r0, i + 1, s0, u0), at(b, r1, i + 1, s1, u1), at(b, r1, i, s1, u1)); this.tri(at(b, r1, i, s1, u1), at(b, r1, i + 1, s1, u1), tip); }
  }
  /** up: how far every normal leans to the sky (thin leaves are lit from above whichever way they face). */
  done(up = 0) {
    const p = this.p, n = p.length / 3, nn = new Float32Array(n * 3), F = new Float32Array(n * 3), at = new Map(), id = new Int32Array(n); let c = 0;
    for (let i = 0; i < n; i++) { const key = `${this.g[(i / 3) | 0]}|${Math.round(p[i * 3] * 1000)}|${Math.round(p[i * 3 + 1] * 1000)}|${Math.round(p[i * 3 + 2] * 1000)}`; let q = at.get(key); if (q === undefined) at.set(key, q = c++); id[i] = q; }
    const S = new Float32Array(c * 3), a = new V(), b = new V(), v = new V();
    for (let i = 0; i < n; i += 3) { a.set(p[i * 3 + 3] - p[i * 3], p[i * 3 + 4] - p[i * 3 + 1], p[i * 3 + 5] - p[i * 3 + 2]); b.set(p[i * 3 + 6] - p[i * 3], p[i * 3 + 7] - p[i * 3 + 1], p[i * 3 + 8] - p[i * 3 + 2]); a.cross(b); for (let j = 0; j < 3; j++) { a.toArray(F, (i + j) * 3); const q = id[i + j] * 3; S[q] += a.x; S[q + 1] += a.y; S[q + 2] += a.z; } }
    for (let i = 0; i < n; i++) { v.fromArray(S, id[i] * 3); if (v.lengthSq() < 1e-16) v.fromArray(F, i * 3); if (v.lengthSq() < 1e-16) v.set(0, 1, 0); v.normalize(); if (up) { if (v.y < 0) v.negate(); v.y += up / (1 - up); v.normalize(); } v.toArray(nn, i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 3)); return g;
  }
}
/** A corner: its place, its shade, the pattern's two numbers. */
export const P = (q, s = 1, u = 0, v = 0, pat = undefined) => { q.s = s; q.u = u; q.v = v; q.pat = pat; return q; };

/** A massive coral: a round lobed dome that narrows at its foot; the hollows between the lobes and under its skirt are dark. */
function head(rows) {
  const s = new Form(); s.pat = PAT.brain;   // (which of the three head patterns it is drawn with, each head's place says: see STILL)
  const at = (a, e, y0) => { const c = Math.cos(e), lob = 0.5 + 0.5 * Math.sin(a * 4 + 0.8 * Math.sin(a * 2 + 1) + e * 2.2) * c, big = 0.5 + 0.5 * N(Math.sin(a) * 1.3 + 4, Math.cos(a) * 1.3 + e), k = 0.84 + 0.12 * lob + 0.13 * big, w = y0 === undefined ? 1 : 0.8; return P([Math.sin(a) * c * k * w, y0 ?? Math.sin(e) * k * 0.92, Math.cos(a) * c * k * w], (0.5 + 0.42 * sm(0.05, 0.6, lob) + 0.12 * Math.sin(e)) * (y0 === undefined ? 0.72 + 0.28 * sm(0, 0.45, e) : 0.42)); };
  s.rings(rows.map(([n, e, y0]) => Array.from({ length: n }, (_, i) => at((i + 0.5 * (n < 8)) / n * TAU, e, y0))), P([0, 0.93, 0], 1)); return s.done();
}
/** A table coral: a stout foot and two broad tiers, their rims lifted, wavy and pale, the undersides in shade. */
function table(tiers, foot, inner) {
  const s = new Form(); s.pat = PAT.crust; s.stick([0, -0.04, 0], [0.05, 0.42, 0], 0.2, 0.11, 0.42, 0.5, 0, 0, foot);
  for (const [cx, cz, y, R, n] of tiers) { s.pat = PAT.plate;
    const p = (i, k, h, sh) => { const a = (i % n) / n * TAU, r = R * (0.88 + 0.09 * Math.sin(a * 3 + R * 5) + 0.05 * Math.sin(a * 5 + 1)) * k, x = Math.sin(a) * r, z = Math.cos(a) * r; return P([cx + x, y + h + 0.03 * Math.sin(a * 4 + R) * k * k, cz + z], sh, x, z); };
    for (let i = 0; i < n; i++) { s.part++; const part = s.part = R * 100 | 0; if (inner) { s.quad(p(i, 0.66, 0.0, 0.88), p(i + 1, 0.66, 0.0, 0.88), p(i + 1, 1, 0.085, 1.14), p(i, 1, 0.085, 1.14)); s.tri(P([cx, y - 0.02, cz], 0.66), p(i, 0.66, 0, 0.88), p(i + 1, 0.66, 0, 0.88)); } else s.tri(P([cx, y - 0.02, cz], 0.68), p(i, 1, 0.08, 1.12), p(i + 1, 1, 0.08, 1.12)); s.part = part + 1; s.tri(P([cx, y - 0.17, cz], 0.3), p(i + 1, 1, 0.06, 0.44), p(i, 1, 0.06, 0.44)); } }
  return s.done();
}
/** A thicket of branching coral, every branch forked and leaning out; its foot is old and dark, its growing tips pale. */
function stag() {
  const s = new Form(); s.pat = PAT.branch;
  for (let i = 0; i < 11; i++) { const a = i * 2.39996, r = 0.34 * Math.sqrt((i + 0.5) / 11), lean = 0.25 + 0.8 * r, b = [Math.sin(a) * r, -0.04, Math.cos(a) * r], h = 0.7 + 0.3 * Math.abs(Math.sin(i * 5.1)), m = [b[0] + Math.sin(a) * lean * 0.42, h * 0.5, b[2] + Math.cos(a) * lean * 0.42], t = [m[0] + Math.sin(a + 0.6) * lean * 0.34, h, m[2] + Math.cos(a + 0.6) * lean * 0.34];
    s.stick(b, m, 0.072, 0.056, 0.4, 0.78, 0, 0.5); s.stick(m, t, 0.055, 0.026, 0.8, 1.05, 0.5, 1); s.stick(m, [m[0] + Math.sin(a - 0.9) * 0.27, h * 0.84, m[2] + Math.cos(a - 0.9) * 0.27], 0.046, 0.024, 0.8, 1.05, 0.5, 1); }
  return s.done();
}
function stagFar() {
  const s = new Form(); s.pat = PAT.branch; const spike = (a, b, w, k, u) => { s.part++; const p = (i) => { const t = (i % 3) / 3 * TAU + a[0]; return P([a[0] + Math.sin(t) * w, a[1], a[2] + Math.cos(t) * w], k, u); }; for (let i = 0; i < 3; i++) s.tri(p(i), p(i + 1), P(b.slice(), 1.05, 1)); };
  for (let i = 0; i < 9; i++) { const a = i * 2.39996, r = 0.34 * Math.sqrt((i + 0.5) / 9), lean = 0.3 + 0.8 * r, b = [Math.sin(a) * r, 0, Math.cos(a) * r], h = 0.7 + 0.3 * Math.abs(Math.sin(i * 5.1)), m = [b[0] + Math.sin(a) * lean * 0.4, h * 0.5, b[2] + Math.cos(a) * lean * 0.4]; spike(b, [m[0] + Math.sin(a + 0.5) * lean * 0.4, h, m[2] + Math.cos(a + 0.5) * lean * 0.34], 0.09, 0.5, 0.1); if (i % 2) spike(m, [m[0] + Math.sin(a - 0.9) * 0.27, h * 0.86, m[2] + Math.cos(a - 0.9) * 0.27], 0.062, 0.8, 0.5); }
  return s.done();
}
/** Lettuce coral: upright folded plates in a whorl, their lips frilled and pale. */
function leaf(m, n) {
  const s = new Form(); s.pat = PAT.sheet;
  for (let i = 0; i < m; i++) { s.part++; const inn = i >= m / 2, a = i * TAU / Math.ceil(m / 2) * (inn ? 1 : 1) + (inn ? 0.5 : 0), r = inn ? 0.2 : 0.46, h = inn ? 0.82 : 0.56, w = inn ? 0.34 : 0.44, p = (k, y) => { const t = k / n - 0.5, x = t * 2 * w * (y ? 1.08 : 0.72), o = r + 0.1 * Math.sin(k * 2.2 + i) * y + (y ? 0.17 : -0.05) - 0.5 * t * t * (y ? 0.7 : 1); return P([Math.sin(a) * o + Math.cos(a) * x, y ? h * (1 - 1.5 * t * t + 0.07 * Math.sin(k * 2.9 + i * 2)) : -0.03, Math.cos(a) * o - Math.sin(a) * x], y ? 1.12 : 0.38, x, y); };
    for (let k = 0; k < n; k++) s.quad(p(k, 0), p(k + 1, 0), p(k + 1, 1), p(k, 1)); }
  return s.done(0.3);
}
/** A sea fan: one wavy blade; its veins, its lace and its ragged rim are drawn by the shader (coral-look.js, the net). */
function fan() {
  const s = new Form(); s.pat = PAT.net; const n = 8, at = (i, r) => { const a = -1.36 + 2.72 * i / n, R = r * 1.12 * Math.pow(Math.cos(a), 0.55) * (1 + 0.06 * Math.sin(a * 5 + 1)); return P([Math.sin(a) * R, 0.08 + Math.cos(a) * R, 0.1 * Math.sin(a * 2.4 + r * 3) * r], 0.72 + 0.34 * r, Math.sin(a) * r, Math.cos(a) * r); };   // (round, drawn in to its stem)
  for (let i = 0; i < n; i++) { s.quad(at(i, 0.56), at(i + 1, 0.56), at(i + 1, 1.1), at(i, 1.1)); s.tri(P([0, 0.08, 0], 0.6), at(i, 0.56), at(i + 1, 0.56)); }
  s.part++; s.pat = PAT.soft; s.quad(P([-0.028, -0.06, 0], 0.5), P([0.028, -0.06, 0], 0.5), P([0.018, 0.16, 0], 0.62), P([-0.018, 0.16, 0], 0.62)); return s.done(0.25);
}
/** Sea whips: long thin stems from one foot, some forked, curving out and up. The strip's two sides lie at one place: the shader sets them apart, square to the eye. aK: pattern, 0 foot .. 1 tip, side; the normal is the way the stem runs. */
function whip() {
  const s = new Form(), dir = [], n = 5, stem = (f, u0) => { let A = f(u0), da = null; for (let k = 0; k < n; k++) { const u1 = u0 + (1 - u0) * (k + 1) / n, B = f(u1), ua = u0 + (1 - u0) * k / n, db = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], c = (q, u, side, d) => { dir.push(...d); return P(q.slice(), 0.6 + 0.45 * u, u, side); }; da ??= db; const a = [A, ua, -1, da], b = [A, ua, 1, da], g = [B, u1, 1, db], h = [B, u1, -1, db]; for (const t of [[a, b, g], [a, g, h]]) s.tri(...t.map((q) => c(...q))); A = B; da = db; } };
  s.pat = PAT.soft;
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + 0.3 * Math.sin(i * 3), r = 0.03 + 0.05 * (i % 3), h = 0.66 + 0.5 * Math.abs(Math.sin(i * 3.7)), o = 0.12 + 0.3 * Math.abs(Math.sin(i * 1.9 + 1)), w = 0.05 * Math.sin(i * 2.3), f = (t) => [Math.sin(a) * (r + o * Math.sin(t * 1.5)) + Math.cos(a) * w * Math.sin(t * 4 + i), h * t - 0.03, Math.cos(a) * (r + o * Math.sin(t * 1.5)) - Math.sin(a) * w * Math.sin(t * 4 + i)];
    stem(f, 0); if (i % 2) { const q = 0.38, F = f(q); stem((t) => { const G = f(t), e = (t - q) / (1 - q), y = Math.sin(e * 1.57) * 0.13; return [G[0] + Math.cos(a) * y, F[1] + (G[1] - F[1]) * 0.86, G[2] - Math.sin(a) * y]; }, q); } }
  const g = s.done(), q = g.attributes.normal; for (let i = 0; i < q.count; i++) { const v = new V().fromArray(dir, i * 3).normalize(); q.setXYZ(i, v.x, v.y, v.z); } return g;
}
function grass() { const s = new Form(); s.pat = PAT.blade; for (let i = 0; i < 13; i++) { s.part++; const a = i * 2.4, r = 0.5 * Math.sqrt((i + 0.4) / 13), h = 0.62 + 0.38 * Math.abs(Math.sin(i * 4.3)), f = i * 1.7, x = Math.sin(a) * r, z = Math.cos(a) * r, dx = Math.sin(f) * 0.24, dz = Math.cos(f) * 0.24, w = 0.026, ux = Math.cos(f) * w, uz = -Math.sin(f) * w, A = P([x - ux, 0, z - uz], 0.62, -1, 0), B = P([x + ux, 0, z + uz], 0.62, 1, 0), M = [x + dx * 0.35, h * 0.55, z + dz * 0.35], L = P([M[0] - ux, M[1], M[2] - uz], 0.92, -1, 0.55), R = P([M[0] + ux, M[1], M[2] + uz], 0.92, 1, 0.55); s.quad(A, B, R, L); s.tri(L, R, P([x + dx, h, z + dz], 1.15, 0, 0.9)); } return s.done(0.9); }

export const SHAPES = {
  head: () => head([[18, 0.05, -0.12], [18, 0.12], [18, 0.5], [9, 0.9], [9, 1.25]]), headFar: () => head([[12, 0.05, -0.12], [12, 0.2], [6, 0.8]]),
  table: () => table([[0.04, 0, 0.5, 1, 16], [-0.42, 0.3, 0.28, 0.55, 10]], 5, true), tableFar: () => table([[0.04, 0, 0.5, 1, 15], [-0.42, 0.3, 0.28, 0.55, 8]], 3, false),
  stag, stagFar, leaf: () => leaf(9, 5), leafFar: () => leaf(6, 2), fan, whip, grass };

// ---- the surfaces ----
/** What the surge does to a point of a fan, a whip or a blade of grass: one push for all that grow together, in the world's own direction, the tips behind the foot. */
const SURGE = `#include <begin_vertex>
  #ifdef USE_INSTANCING
  { mat3 cgM = mat3(instanceMatrix); float cgS = length(cgM[0]), cgP = instanceMatrix[3].x * 0.11 + instanceMatrix[3].z * 0.08, cgH = clamp(position.y, 0.0, 1.3), cgW = aK.x > 9.5 && aK.x < 10.5 && aK.y > 0.0 ? 1.0 : 0.0;
    vec3 cgD = (vec3(0.8, 0.0, 0.6) * cgM) / (cgS * cgS), cgE = (vec3(-0.6, 0.0, 0.8) * cgM) / (cgS * cgS); float cgK = cgH * cgH * mix(1.0, 1.7, cgW), cgL = cgH * mix(0.5, 1.3, cgW);
    float cgA = 0.13 * sin(uCgT * 0.8 - cgP - cgL) + 0.035 * sin(uCgT * 2.1 - cgP * 3.0 - cgL * 2.0) + 0.07 * cgW, cgB = 0.07 * sin(uCgT * 0.61 - cgP * 1.7 - cgL);
    transformed += (cgD * cgA + cgE * cgB) * cgK * cgS; transformed.y -= (cgA * cgA + cgB * cgB) * cgK * cgH;
    if (cgW > 0.5) {   // the stem's width, square to the eye; never under about a pixel, so that it does not break up far off
      vec3 cgC = (cameraPosition - (instanceMatrix * vec4(transformed, 1.0)).xyz) * cgM; cgC = normalize(cgC); vec3 cgT2 = normalize(normal), cgX = normalize(cross(cgT2, cgC)); float far = length(cameraPosition - instanceMatrix[3].xyz);
      transformed += cgX * aK.z * max(0.0125 - 0.0075 * aK.y, far * 0.0007) / max(cgS, 0.2) ; }
  }
  #endif`;
const WHIPN = `#include <beginnormal_vertex>
  #ifdef USE_INSTANCING
  if (aK.x > 9.5 && aK.x < 10.5 && aK.y > 0.0) { mat3 cgM0 = mat3(instanceMatrix); vec3 cgC0 = normalize((cameraPosition - instanceMatrix[3].xyz) * cgM0), cgX0 = normalize(cross(normal, cgC0)); objectNormal = normalize(cross(cgX0, normal) * sign(dot(cross(cgX0, normal), cgC0)) * 0.7 + cgX0 * aK.z * 0.75); }
  #endif`;
let SWAY = null, STILL = null;
/** Fans, whips and grass. */
function sway() {
  return (SWAY ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'coral-garden', onShader: (sh) => { sh.uniforms.uCgT = SHARED.time;
    // the colour runs from the foot out and from one part to the next: no fan is one even red
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vCoK.x < 10.5) { float cgR = vCoK.x > 9.5 ? vCoK.y : length(vCoK.yz), cgV = sin(vCoS * 40.0 + vCoO.x * 2.1 + vCoO.y * 1.3); diffuseColor.rgb *= mix(vec3(0.78, 0.70, 0.86), vec3(1.10, 1.06, 0.96), smoothstep(0.05, 0.85, cgR + 0.16 * cgV)) * (1.0 + 0.10 * cgV * vec3(1.0, 0.2, -0.8)); }`);
    coralLook(sh, true);
    // their rims: shallow, uneven, no two alike (so many stand together that one outline would show)
    sh.fragmentShader = sh.fragmentShader.replace('float rim = 1.0 - 0.32 * smoothstep(0.2, 0.9, abs(sin(a * 4.3 + vCoS * 9.0))) * 0.55 -', 'float rim = 1.0 - 0.10 * (1.0 + sin(a * (2.1 + 2.3 * fract(vCoS * 5.3)) + vCoS * 31.0)) - 0.07 * smoothstep(0.5, 1.0, abs(sin(a * 8.3 + vCoS * 57.0 + 1.4 * sin(a * 3.1 + vCoS * 17.0)))) -');
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', WHIPN).replace('#include <common>', '#include <common>\nuniform float uCgT;').replace('#include <begin_vertex>', SURGE); } }));
}
/** Heads, tables, thickets and lettuce coral. */
function still() {
  return (STILL ??= makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'coral-garden-still', onShader: (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float cgD = length(vTwWorld - cameraPosition);
      if (cgD < 48.0 && vCoK.x > 0.5) {   // what is broad: the parts that lean to another colour, and the side that died and went to turf, its edge pale
        vec3 cgN = normalize(vCoN), cgO = vCoO + vCoS * 6.3; vec4 b = coTri(cgO, coW(cgN), dFdx(vCoO), dFdy(vCoO), 0.31); float id = vCoK.x, lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)), k = 1.0 - smoothstep(34.0, 48.0, cgD), a = vCoS * 25.13;
        float q = smoothstep(0.34, 0.66, b.a + 0.22 * sin(dot(cgO, vec3(2.1, 1.1, 1.7))));
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.80, 0.98, 1.16), vec3(1.16, 1.02, 0.80), q), k);
        float m = (b.a - 0.5) * 0.85 + (b.b - 0.5) * 0.35;
        m += id > 11.5 ? -1.0 : id < 2.5 || id > 6.5 ? 0.34 * dot(cgN.xz, vec2(sin(a), cos(a))) - 0.30 * cgN.y - 0.02 : id < 3.5 ? 0.30 - vCoK.y * 1.1 : id < 4.5 ? 0.12 - 0.55 * length(vCoK.yz) : 0.16 - 0.7 * vCoK.z;
        float d = smoothstep(0.0, 0.06, m) * k, e = smoothstep(-0.07, -0.01, m) * (1.0 - smoothstep(0.0, 0.05, m)) * k;
        diffuseColor.rgb = mix(diffuseColor.rgb, (lum * 0.62 + 0.03) * mix(vec3(0.86, 1.02, 0.52), vec3(1.16, 0.88, 0.70), smoothstep(0.35, 0.6, b.r)) * (0.72 + 0.56 * b.b), d * 0.86); diffuseColor.rgb = mix(diffuseColor.rgb, lum * vec3(1.42, 1.18, 1.22), e * 0.5);
        cgDead = d;
        if (id > 11.5) { diffuseColor.rgb *= 0.16 + 0.84 * smoothstep(0.03, 0.42, dot(vColor, vec3(0.33))); float up = smoothstep(0.3, 0.8, cgN.y) * (vCoK.z > 0.5 ? 0.55 : 1.0); diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.45 * smoothstep(0.1, -0.5, cgN.y)), vColor * vec3(1.02, 1.0, 0.86) * (0.42 + 0.7 * b.a * b.a + 0.2 * b.b), up * (0.3 + 0.4 * b.a)); }   // (a ledge: its hollows are black whatever grows there, and the light from above lies on its top)
      }`);
    coralLook(sh);
    sh.vertexShader = sh.vertexShader.replace('vCoS = fract(', 'vCoS = fract(instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.53 + ').replace('vCoO *= vec3(length(', 'vCoN /= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));   // (a slab is stretched: its pattern is laid on by how it leans once it is)\n    if (vCoK.x > 3.5 && vCoK.x < 5.5) vCoK.yz *= vec2(length(instanceMatrix[0].xyz), vCoK.x < 4.5 ? length(instanceMatrix[0].xyz) : 1.0);\n    vCoO *= vec3(length(')
      .replace(/(vCoS = fract\([^;]*;)/, `$1\n    if (vCoK.x == 1.0) { float cgQ = fract(vCoS * 7.31); vCoK.x = cgQ < 0.42 ? 1.0 : cgQ < 0.8 ? 2.0 : 7.0; vCoO *= 0.8; }   // a head is a brain, a star or a knobbed coral, by where it stands`);
    // where it died there are no polyps: the pattern is worn down to a trace
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat cgDead = 0.0;').replace('coC = mix(vec3(1.0), coC, coN1); coH *= coN1;', 'coC = mix(vec3(1.0), coC, coN1 * (1.0 - 0.6 * cgDead)); coH *= coN1 * (1.0 - 0.5 * cgDead); coTip *= 1.0 - cgDead;'); } }));
}
const SOFT = { fan: 1, whip: 1, grass: 1 };
export const materialOf = (k) => (SOFT[k] ? sway() : still());
