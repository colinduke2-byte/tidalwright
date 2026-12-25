// Tidewright: the boats you do not own, built as carefully as your own (23 December 2026). Gullhaven's crabber, netter, punts and gig, the
// regatta's committee launch, and the open boats drawn up on beaches and hards. Each is lofted from a few curves (sheer, breadth, keel,
// section, stem), planked, and given the gear of her trade. Everything goes through ship.js makeBatch, so she is one mesh in the ship
// builder's own hull material (plank lines, grain, rope lay, grime, weed and rust are its shaders): one draw call, and one more after dark
// for her lit windows and lamps.
//   craftGeo(kind, look, lod)        BufferGeometry; look { hull, trim, seed }; lod 0 near (4,000 to 9,000 triangles), 1 middle, 2 far
//   craftLit(kind, look)             the lit panes, lamp and side lights (night only), or null
//   craftMaterial(), litMaterial()   shared by every such boat; setLit(night 0..1)
//   craftSize(kind)                  { len, beam, half(z), z0, z1, lamp: [y, z], wheel }
//   stampPoly(P, geo) / stampBuilder(b, geo, matrix)   the same boat merged into a town's or an island's own mesh (one ashore)
// Boat frame as every boat here: +z bow, +x port, y up, the water at y 0, z 0 her middle.
import * as THREE from 'three';
import { makeBatch, smallHullMaterial, HULL_MASK_N } from './ship.js';
import { roundBox } from './boatgear.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hash = (a, b = 0, c = 0) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };
const UP = V(0, 1, 0);
// Colours named as surface.js knows them, so the shader gives wood its grain, rope its lay and brass its shine.
const W = { deck: '#c09a58', deckOld: '#a07d44', oak: '#8a5a2e', dark: '#4a2f1c', varnish: '#8f4a2b', pine: '#d6ad74', spar: '#c39455', grey: '#8d6a45', ash: '#dcae72' };
const ROPE = '#c9b083', ROPE2 = '#b49a6c', TARRED = '#4b3b2c', IRON = '#3d4347', STEEL = '#8d979c', BRASS = '#d0a548', TYRE = '#26282a', WHITE = '#f0ebdd', CREAM = '#e9dfc4', RED = '#c8402c', ORANGE = '#e8662e', YEL = '#edbd3e';

// ───────────────────────── hull forms ─────────────────────────
// half(u), sheer(u), keel(u), pow(u): half breadth at the rail, rail height, keel depth and section (the lower, the fuller), u 0 stern to 1 stem.
const plan = (B, tr, m, a, b) => (u) => (B / 2) * (u < m ? tr + (1 - tr) * Math.sin(Math.PI / 2 * u / m) : Math.pow(Math.max(0, 1 - Math.pow((u - m) / (1 - m), a)), b)) + 0.018;
export const FORMS = {
  // a decked harbour boat of 6.2 m: deep forefoot, bold sheer, firm bilge, a raked transom with a little tuck
  crabber: { len: 6.2, beam: 2.3, half: plan(2.3, 0.8, 0.42, 2.3, 0.78), sheer: (u) => 0.86 + 0.52 * u ** 2.6 + 0.12 * (1 - u) ** 2, keel: (u) => -0.52 + 0.2 * (1 - u) ** 3 + 0.12 * u ** 6, pow: (u) => 0.27 + 0.5 * clamp((u - 0.5) / 0.5, 0, 1) ** 1.5 + 0.13 * (1 - u) ** 2, rake: 0.62, curve: 1.7, rakeS: 0.16, strakes: 6, wl: 0.05, boot: 0.13, deck: 0.36 },
  launch: { len: 7, beam: 2.4, half: plan(2.4, 0.74, 0.44, 2.2, 0.82), sheer: (u) => 0.72 + 0.4 * u ** 2.2 + 0.06 * (1 - u) ** 2, keel: (u) => -0.42 + 0.2 * (1 - u) ** 3 + 0.1 * u ** 6, pow: (u) => 0.27 + 0.55 * clamp((u - 0.45) / 0.55, 0, 1) ** 1.4 + 0.1 * (1 - u) ** 2, rake: 0.4, curve: 2.2, rakeS: 0.22, strakes: 6, wl: 0.04, boot: 0.1, deck: 0.06 },
  punt: { len: 3.5, beam: 1.35, half: plan(1.35, 0.72, 0.42, 2.1, 0.74), sheer: (u) => 0.4 + 0.22 * u ** 2.4 + 0.07 * (1 - u) ** 2, keel: (u) => -0.17 + 0.1 * (1 - u) ** 3 + 0.05 * u ** 5, pow: (u) => 0.33 + 0.5 * clamp((u - 0.45) / 0.55, 0, 1) ** 1.4 + 0.1 * (1 - u) ** 2, rake: 0.2, curve: 2.2, rakeS: 0.1, strakes: 6, wl: 0.02, boot: 0.02, open: 0.07 },
  gig: { len: 5.2, beam: 1.3, half: plan(1.3, 0.5, 0.46, 1.9, 0.8), sheer: (u) => 0.38 + 0.26 * u ** 2.6 + 0.12 * (1 - u) ** 2.4, keel: (u) => -0.15 + 0.08 * (1 - u) ** 3 + 0.05 * u ** 5, pow: (u) => 0.36 + 0.45 * clamp((u - 0.4) / 0.6, 0, 1) ** 1.3 + 0.2 * (1 - u) ** 1.6, rake: 0.16, curve: 2, rakeS: 0.12, strakes: 6, wl: 0.02, boot: 0.02, open: 0.05 },
  // the north's own: sharp at both ends
  faering: { len: 4.6, beam: 1.36, half: (u) => 0.68 * Math.pow(Math.max(0, 1 - Math.abs(2 * u - 1) ** 2.1), 0.85) + 0.016, sheer: (u) => 0.38 + 0.5 * Math.abs(2 * u - 1) ** 2.8, keel: (u) => -0.16 + 0.1 * Math.abs(2 * u - 1) ** 3, pow: (u) => 0.44 + 0.36 * Math.abs(2 * u - 1) ** 1.6, rake: 0.36, curve: 1.8, rakeS: -0.36, strakes: 4, wl: 0.02, boot: 0.02, open: 0.05, sharp: true },
  // the coral coast's: a log hull with a sewn-on washstrake, sharp and swept up at both ends
  canoe: { len: 5.4, beam: 0.72, half: (u) => 0.36 * Math.pow(Math.max(0, 1 - Math.abs(2 * u - 1) ** 2.6), 0.8) + 0.02, sheer: (u) => 0.34 + 0.36 * Math.abs(2 * u - 1) ** 3.4, keel: (u) => -0.15 + 0.16 * Math.abs(2 * u - 1) ** 4, pow: (u) => 0.3 + 0.4 * Math.abs(2 * u - 1) ** 2, rake: 0.42, curve: 1.6, rakeS: -0.42, strakes: 3, wl: 0.02, boot: 0.02, open: 0.0, sharp: true, slim: true },
};
FORMS.netter = FORMS.crabber;
const zAt = (F, u, k) => lerp(-F.len / 2 + (F.sharp ? -F.rakeS * (1 - k) ** F.curve : F.rakeS * (1 - k)), F.len / 2 - F.rake * (1 - k) ** F.curve, u);
/** The hull's skin at u along, y up, side sx; off: out along the breadth. */
function skin(F, u, y, sx, off = 0) { const yk = F.keel(u), ys = F.sheer(u), k = clamp((y - yk) / (ys - yk), 0, 1); return V(sx * (F.half(u) * Math.pow(k, F.pow(u)) * (1 - 0.05 * k * k * (u < 0.5 ? 1 : 0)) + off), y, zAt(F, u, k)); }
function skinN(F, u, y, sx) {
  const e = 0.02, a = skin(F, Math.min(1, u + e), y, 1), b = skin(F, Math.max(0, u - e), y, 1), c = skin(F, u, Math.min(F.sheer(u), y + e), 1), d = skin(F, u, Math.max(F.keel(u), y - e), 1);
  const n = a.sub(b).cross(c.sub(d)); if (n.x < 0) n.negate(); if (n.lengthSq() < 1e-12) n.set(0, -1, 0); n.normalize(); n.x *= sx; return n;
}
/** The stations, closer together toward the stem where she turns quickest. */
const stations = (n, F) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return F.sharp ? t : t < 0.6 ? t : 0.6 + 0.4 * (1 - (1 - (t - 0.6) / 0.4) ** 1.35); });

/** loftSteps(...) in one go. (A generator called without yield* does nothing, and says nothing: so the plain name is the plain call.) */
function loft(B, F, C, lod, o) { const g = loftSteps(B, F, C, lod, o); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
function* loftSteps(B, F, C, lod, o = {}) {
  const U = F.round ? [0, 0.012, 0.03, ...stations([18, 10, 6][lod], F).slice(1)] : stations([18, F.slim ? 8 : 10, 6][lod], F), ns = lod === 2 ? 2 : lod ? Math.min(4, F.strakes) : F.strakes, clink = !!F.open && lod < 2, lap = clink ? 0.012 + 0.004 * lod : 0;
  const nb = [3, 1, 1][lod], rows = [];   // each: y at u, its colour above, the strake number it carries
  for (let j = 0; j <= nb; j++) rows.push({ y: (u) => lerp(F.keel(u), F.wl, (j / nb) ** 0.8), c: j < nb ? C.bottom : F.boot > F.wl ? C.boot : C.hull, f: j < nb ? 0 : F.boot > F.wl ? 0 : 1 });
  if (F.boot > F.wl) rows.push({ y: () => F.boot, c: C.hull, f: 1 });
  const base = rows.length - 1;
  for (let j = 1; j <= ns; j++) rows.push({ y: (u) => lerp(F.boot, F.sheer(u), j / ns), c: j === ns - 1 && lod < 2 ? C.sheer || C.hull : C.hull, f: 1 });
  const flag = (j, up) => (rows[j].f ? -(1 + (j - base + up) * (F.strakes / ns)) : clink ? 0.1 : 0);
  for (let j = 0; j + 1 < rows.length; j++) {
    if (j && lod < 2 && j % 2 === 0) yield;
    const top = j >= base, k = top && clink ? lap : 0, col = top && C.strake ? C.strake(j - base) || (lod < 2 ? shade(rows[j].c, (j - base) % 2 ? 1 : 0.94) : rows[j].c) : rows[j].c;
    for (let i = 0; i + 1 < U.length; i++) for (const sx of [1, -1]) {
      const a = U[i], b = U[i + 1], ya = rows[j].y(a), yb = rows[j].y(b), Ya = rows[j + 1].y(a), Yb = rows[j + 1].y(b), s = (u) => Math.min(1, F.half(u) * 6);
      const p = skin(F, a, ya, sx, k * s(a)), q = skin(F, b, yb, sx, k * s(b)), r = skin(F, b, Yb, sx), t = skin(F, a, Ya, sx);
      const f0 = clink ? 0.1 : flag(j, 0), f1 = clink ? 0.1 : flag(j, 1);
      B.quad(p, q, r, t, col, skinN(F, a, ya, sx), skinN(F, b, yb, sx), skinN(F, b, Yb, sx), skinN(F, a, Ya, sx), [f0, f0, f1, f1]);
      if (k && j > base) { const h = 0.013 + 0.012 * lod, nn = skinN(F, (a + b) / 2, ya, sx); B.quad(p, q, skin(F, b, yb - h, sx, 0.002), skin(F, a, ya - h, sx, 0.002), C.seam || C.bottom, nn, nn, nn, nn, 0.1); }   // the plank's lower edge, and the shadow under it
    }
  }
  if (!F.sharp) for (let j = 0; j + 1 < rows.length; j++) {   // the transom
    const y = rows[j].y(0), Y = rows[j + 1].y(0), n = V(0, 0.12, -1).normalize(), col = j >= base && C.transom ? C.transom : rows[j].c, f0 = col === C.transom ? 0.02 : flag(j, 0), f1 = col === C.transom ? 0.02 : flag(j, 1);
    B.quad(skin(F, 0, y, 1), skin(F, 0, y, -1), skin(F, 0, Y, -1), skin(F, 0, Y, 1), col, n, n, n, n, [f0, f0, f1, f1]);
  }
  // stem and stern posts
  const post = (u) => { const N = [7, 4, 2][lod], out = u ? 1 : -1; for (let i = 0; i < N; i++) { const y = (k) => lerp(F.keel(u), F.sheer(u) + (o.stemUp ?? 0.07), k), a = skin(F, u, y(i / N), 1), b = skin(F, u, y((i + 1) / N), 1); a.y = y(i / N); b.y = y((i + 1) / N); const w = 0.032, d = 0.05, q = (p, x, z) => V(x, p.y, p.z + z * out);
    const col = b.y > F.boot + 0.05 ? C.rub : C.bottom; B.quad(q(a, w, -0.02), q(b, w, -0.02), q(b, w * 0.6, d), q(a, w * 0.6, d), col); B.quad(q(a, -w, -0.02), q(b, -w, -0.02), q(b, -w * 0.6, d), q(a, -w * 0.6, d), col); B.quad(q(a, w * 0.6, d), q(b, w * 0.6, d), q(b, -w * 0.6, d), q(a, -w * 0.6, d), col);
    if (i === N - 1) B.quad(q(b, w, -0.04), q(b, w * 0.6, d), q(b, -w * 0.6, d), q(b, -w, -0.04), col, UP, UP, UP, UP); } };
  post(1); if (F.sharp) post(0);
  // the keel and the skeg under her
  if (lod < 2) for (let i = 0; i + 1 < U.length; i += 1) { const e = F.sharp ? (u) => lerp(0.012, 0.988, u) : (u) => u * 0.988, a = e(U[i]), b = e(U[i + 1]), d = (u) => (F.open ? 0.045 : 0.1) * Math.min(1, 0.1 + 9 * (1 - u), F.sharp ? 0.1 + 9 * u : 1) + (F.sharp ? 0 : 0.35 * Math.max(0, F.keel(u) - F.keel(0.5))); for (const sx of [1, -1]) B.quad(V(sx * 0.03, F.keel(a) + 0.02, zAt(F, a, 0)), V(sx * 0.03, F.keel(b) + 0.02, zAt(F, b, 0)), V(sx * 0.03, F.keel(b) - d(b), zAt(F, b, 0)), V(sx * 0.03, F.keel(a) - d(a), zAt(F, a, 0)), C.bottom, V(sx, 0, 0), V(sx, 0, 0), V(sx, 0, 0), V(sx, 0, 0)); }
  return U;
}
/** A band that runs along her side: yOf(u) its middle, h tall, out proud of the planking (a rubbing strake, a rail's edge). */
function band(B, F, U, yOf, h, out, col, u0 = 0, u1 = 1) {
  for (let i = 0; i + 1 < U.length; i++) { const a = U[i], b = U[i + 1]; if (a < u0 - 1e-6 || b > u1 + 1e-6) continue; for (const sx of [1, -1]) {
    const P = (u, dy, o) => { const p = skin(F, u, yOf(u) + dy, sx, o * Math.min(1, F.half(u) * 8)); p.y = yOf(u) + dy; return p; }, n = skinN(F, (a + b) / 2, yOf(a), sx), nu = V(n.x * 0.5, 0.85, n.z * 0.5).normalize(), nd = V(n.x * 0.5, -0.85, n.z * 0.5).normalize();
    B.quad(P(a, h / 2, -0.004), P(b, h / 2, -0.004), P(b, h * 0.25, out), P(a, h * 0.25, out), col, nu, nu, nu, nu); B.quad(P(a, h * 0.25, out), P(b, h * 0.25, out), P(b, -h * 0.25, out), P(a, -h * 0.25, out), col, n, n, n, n); B.quad(P(a, -h * 0.25, out), P(b, -h * 0.25, out), P(b, -h / 2, -0.004), P(a, -h / 2, -0.004), col, nd, nd, nd, nd); } }
}
/** The rail along her sheer: w across, t thick; and across the transom. */
function capRail(B, F, U, w, t, col, up = 0) {
  const P = (u, sx, i, y) => { const p = skin(F, u, F.sheer(u), sx, 0.02 - i * w); if (p.x * sx < 0.004) p.x = sx * 0.004; p.y += y + up; return p; };
  for (let i = 0; i + 1 < U.length; i++) for (const sx of [1, -1]) { const a = U[i], b = U[i + 1], n = V(sx, 0, 0), m = V(-sx, 0, 0);
    B.quad(P(a, sx, 0, t), P(b, sx, 0, t), P(b, sx, 1, t), P(a, sx, 1, t), col, UP, UP, UP, UP); B.quad(P(a, sx, 0, 0), P(b, sx, 0, 0), P(b, sx, 0, t), P(a, sx, 0, t), col, n, n, n, n); if (!F.slim) B.quad(P(a, sx, 1, -0.01), P(b, sx, 1, -0.01), P(b, sx, 1, t), P(a, sx, 1, t), col, m, m, m, m); }
  if (!F.sharp) { const p = skin(F, 0, F.sheer(0), 1, 0.02); B.box(p.x * 2, t, w, col, 0, p.y + t / 2 + up, p.z + w / 2 - 0.02); }
}
const inX = (F, u, y, m = 0.05) => Math.max(0.01, Math.abs(skin(F, u, y, 1).x) - m), uOf = (F, z) => clamp((z + F.len / 2) / F.len, 0, 1);
/** A level surface inside her from u0 to u1: a deck, or bottom boards. */
function floorAt(B, F, U, u0, u1, yOf, col, scale, m = 0.05) {
  const L = [u0, ...U.filter((u) => u > u0 + 0.01 && u < u1 - 0.01), u1];
  for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1], ya = yOf(a), yb = yOf(b), pa = skin(F, a, ya, 1), pb = skin(F, b, yb, 1), xa = Math.max(0.005, pa.x - m), xb = Math.max(0.005, pb.x - m); B.quad(V(xa, ya, pa.z), V(xb, yb, pb.z), V(-xb, yb, pb.z), V(-xa, ya, pa.z), col, UP, UP, UP, UP, scale); }
}
/** Her inside above yOf up to the rail: painted boarding, with frames standing on it. */
function inside(B, F, U, yOf, col, frames, frameCol, lod, flag = 0.3, t = 0.045) {
  const nr = F.slim && lod ? 1 : F.open ? [3, 2, 1][lod] : 1;
  for (let i = 0; i + 1 < U.length; i++) for (let j = 0; j < nr; j++) for (const sx of [1, -1]) { const P = (u, k) => { const y = lerp(yOf(u), F.sheer(u), k), p = skin(F, u, y, sx, -t); if (p.x * sx < 0.004) p.x = sx * 0.004; return p; }, N = (u, k) => skinN(F, u, lerp(yOf(u), F.sheer(u), k), sx).negate(), a = U[i], b = U[i + 1], k = j / nr, K = (j + 1) / nr; B.quad(P(a, k), P(b, k), P(b, K), P(a, K), col, N(a, k), N(b, k), N(b, K), N(a, K), flag); }
  if (!F.sharp) { const y0 = yOf(0), y1 = F.sheer(0), a = skin(F, 0, y0, 1), b = skin(F, 0, y1, 1), n = V(0, 0, 1); B.quad(V(a.x - t, y0, a.z + t), V(-a.x + t, y0, a.z + t), V(-b.x + t, y1, b.z + t), V(b.x - t, y1, b.z + t), col, n, n, n, n, flag); }
  if (lod < 1) for (let q = 1; q < frames; q++) { const u = lerp(0.03, 0.93, q / frames); for (const sx of [1, -1]) { const nk = F.open ? 3 : 1; for (let j = 0; j < nk; j++) { const p = (k) => skin(F, u, lerp(yOf(u), F.sheer(u), k), sx, -t - 0.014); const a = p(j / nk), b = p((j + 1) / nk), n = skinN(F, u, a.y, sx).negate(), d = V(0, 0, 0.018); B.quad(a.clone().add(d), b.clone().add(d), b.clone().sub(d), a.clone().sub(d), frameCol, n, n, n, n); for (const e of [1, -1]) { const m = V(0, 0, e), o = n.clone().multiplyScalar(-0.016), A = a.clone().addScaledVector(d, e), Q = b.clone().addScaledVector(d, e); B.quad(A, Q, Q.clone().add(o), A.clone().add(o), frameCol, m, m, m, m); } } } }
}

// ───────────────────────── gear ─────────────────────────
const TORUS = (r, t, s = 5, n = 12, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, s, n, arc), CYL = (r0, r1, h, n = 8, open = false) => new THREE.CylinderGeometry(r1, r0, h, n, 1, open), BALL = (r, a = 8, b = 6) => new THREE.SphereGeometry(r, a, b);
/** A rope that hangs between a and b. */
function rope(B, a, b, sag, r = 0.012, col = ROPE, n = 6, seg = 4) { let p = a.clone(); for (let i = 1; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= sag * 4 * t * (1 - t); B.rod(p, q, r, r, col, seg); p = q; } }
const line = (B, pts, r, col, seg = 4) => { for (let i = 0; i + 1 < pts.length; i++) B.rod(pts[i], pts[i + 1], r, r, col, seg); };
/** A coil of rope lying on the deck, its fakes laid one inside the other. */
function coil(B, x, y, z, R = 0.16, col = ROPE, n = 3) { for (let i = 0; i < n; i++) B.geo(TORUS(R - i * 0.03, 0.018, 3, 9), col, B.at(x + 0.006 * (i & 1), y + 0.017 + i * 0.02, z, Math.PI / 2, 0, i)); }
function cleat(B, x, y, z, ry = 0, k = 1, rope_ = null) { const m = (a, b, c) => V(x + (c * Math.sin(ry) + a * Math.cos(ry)) * k, y + b * k, z + (c * Math.cos(ry) - a * Math.sin(ry)) * k); B.rod(m(0, 0, -0.03), m(0, 0.05, -0.03), 0.014 * k, 0.012 * k, IRON, 5); B.rod(m(0, 0, 0.03), m(0, 0.05, 0.03), 0.014 * k, 0.012 * k, IRON, 5); B.rod(m(0, 0.055, -0.11), m(0, 0.055, 0.11), 0.014 * k, 0.014 * k, IRON, 5, true); if (rope_) { for (const e of [-1, 1]) line(B, [m(0.03, 0.045, e * 0.06), m(-0.03, 0.06, -e * 0.05)], 0.012, rope_); coil(B, x + 0.12 * Math.sin(ry + 1.57), y, z + 0.12 * Math.cos(ry + 1.57), 0.09, rope_, 2); } }
/** A block with its two cheeks, sheave and strop. */
function block(B, p, k = 1, col = W.ash) { for (const s of [-1, 1]) B.geo(CYL(0.045 * k, 0.045 * k, 0.014 * k, 8), col, B.at(p.x + s * 0.016 * k, p.y, p.z, 0, 0, Math.PI / 2, 1.25, 1, 1)); B.geo(CYL(0.034 * k, 0.034 * k, 0.02 * k, 8), BRASS, B.at(p.x, p.y, p.z, 0, 0, Math.PI / 2)); B.rod(V(p.x, p.y + 0.05 * k, p.z), V(p.x, p.y + 0.1 * k, p.z), 0.008, 0.008, IRON, 4); }
/** A bow-topped creel: slatted base, hoops, tarred netting drawn over them, the rope handle and its funnel. ry turned; k scale. */
function creel(B, x, y, z, ry, seed, lod, hoops = false, net = '#4a5850') {
  const w = 0.5, h = 0.33, d = 0.36, M = (a, b, c) => V(x + a * Math.cos(ry) + c * Math.sin(ry), y + b, z - a * Math.sin(ry) + c * Math.cos(ry));
  if (lod) { const s = 4, r = (i) => { const t = Math.PI * i / s; return [Math.cos(t) * d / 2, 0.05 + Math.sin(t) * (h - 0.05)]; }; for (let i = 0; i < s; i++) { const [c0, b0] = r(i), [c1, b1] = r(i + 1); B.quad(M(-w / 2, b0, c0), M(w / 2, b0, c0), M(w / 2, b1, c1), M(-w / 2, b1, c1), i % 2 ? net : '#55605a'); if (hoops) for (const e of [-1, 0, 1]) { const k = 1.06, x = e * (w / 2 - 0.015); B.quad(M(x - 0.014, b0 * k, c0 * k), M(x + 0.014, b0 * k, c0 * k), M(x + 0.014, b1 * k, c1 * k), M(x - 0.014, b1 * k, c1 * k), W.ash); } } for (const e of [-1, 1]) for (let i = 1; i < s; i++) { const [c0, b0] = r(i), [c1, b1] = r(i + 1 > s ? s : i + 1); B.tri(M(e * w / 2, 0.02, 0), M(e * w / 2, b0, c0), M(e * w / 2, b1, c1), net); } B.quad(M(-w / 2, 0.04, d / 2), M(w / 2, 0.04, d / 2), M(w / 2, 0.02, -d / 2), M(-w / 2, 0.02, -d / 2), W.grey); return; }
  for (let i = 0; i < 4; i++) B.box(w, 0.022, 0.05, i % 2 ? W.grey : W.deckOld, ...M(0, 0.03, -d / 2 + 0.03 + i * (d - 0.06) / 3).toArray(), 0, ry, 0);
  for (const e of [-1, 0, 1]) { B.geo(TORUS(d / 2, 0.013, 3, 6, Math.PI), W.ash, B.at(...M(e * (w / 2 - 0.02), 0.05, 0).toArray(), 0, ry + Math.PI / 2, 0, 1, (h - 0.05) / (d / 2), 1)); B.box(0.035, 0.03, d, W.oak, ...M(e * (w / 2 - 0.02), 0.015, 0).toArray(), 0, ry, 0); }
  const s = 6, P = (i, a, o = 0) => { const t = Math.PI * i / s; return M(a, 0.05 + Math.sin(t) * (h - 0.058 + o), Math.cos(t) * (d / 2 - 0.008 + o)); };
  for (let i = 0; i < s; i++) for (const e of [-1, 1]) { const a = e < 0 ? -w / 2 + 0.02 : 0, b = e < 0 ? 0 : w / 2 - 0.02; if (i === 3 && e === 1) continue; const n = P(i + 0.5, 0, 1).sub(P(i + 0.5, 0, 0)).normalize(); B.quad(P(i, a), P(i, b), P(i + 1, b), P(i + 1, a), hash(i, e, seed) > 0.5 ? net : '#58665c', n, n, n, n); const x0 = (i + (e > 0 ? 1 : 0)) % 2; B.rod(P(i, x0 ? b : a, 0.004), P(i + 1, x0 ? a : b, 0.004), 0.005, 0.005, '#7c8a78', 3); }   // (one bay open: the funnel)
  B.geo(TORUS(0.07, 0.014, 3, 7), ROPE, B.at(...M(w / 4, h - 0.02, 0.05).toArray(), Math.PI / 2 - 0.5, ry, 0));
  for (const e of [-1, 1]) for (let i = 1; i < s; i++) B.tri(M(e * (w / 2 - 0.022), 0.05, 0), P(i, e * (w / 2 - 0.022)), P(i + 1 > s ? s : i + 1, e * (w / 2 - 0.022)), net);
  line(B, [M(-0.1, h, 0), M(-0.03, h + 0.07, 0.02), M(0.06, h + 0.065, 0.02), M(0.12, h, 0)], 0.011, hash(seed, 3) > 0.5 ? ROPE : '#5a8f9a');
}
/** A pot buoy: two colours of paint and its stick. */
function buoy(B, p, r, c1, c2 = WHITE, tilt = 0.4, turn = 0, lod = 0) { const m = B.at(p.x, p.y, p.z, tilt, turn, 0), n = lod ? 4 : 7; const g = (h, geo, c) => B.geo(geo, c, m.clone().multiply(B.at(0, h, 0))); g(0, CYL(r * 0.72, r, r * 0.9, n, true), c1); g(-r * 0.68, CYL(r * 0.16, r * 0.72, r * 0.5, n), c1); g(r * 0.62, CYL(r, r * 0.94, r * 0.35, n, true), c2); g(r * 1.0, CYL(r * 0.94, r * 0.3, r * 0.45, n), c2); if (!lod) g(0, CYL(0.012, 0.01, r * 4.2, 5), W.pine); }
/** A long fender in its net, on a lanyard from the rail at u. */
function fender(B, F, u, sx, col, lod, len = 0.36) { const ys = F.sheer(u), y = ys - (F.open ? 0.1 : 0.3) - len / 2, p = skin(F, u, y, sx, 0.075 + 0.03), top = skin(F, u, ys, sx, 0.025), n = lod ? 5 : 7; B.geo(CYL(0.075, 0.075, len - 0.09, n, true), col, B.at(p.x, p.y, p.z)); for (const e of [-1, 1]) { B.geo(CYL(e > 0 ? 0.075 : 0.03, e > 0 ? 0.03 : 0.075, 0.055, n), col, B.at(p.x, p.y + e * (len / 2 - 0.018), p.z)); } if (!lod) { B.geo(TORUS(0.03, 0.01, 3, 6), ROPE, B.at(p.x, p.y + len / 2 + 0.03, p.z)); for (const e of [-0.24, 0.24]) B.geo(TORUS(0.077, 0.007, 2, 7), '#e9dcc4', B.at(p.x, p.y + e * len, p.z, Math.PI / 2)); } B.rod(V(p.x, p.y + len / 2 + 0.04, p.z), V(top.x, ys + 0.03, top.z), 0.01, 0.01, ROPE, 4); }
function tyre(B, F, u, sx, lod) { const ys = F.sheer(u), y = ys - 0.42, p = skin(F, u, y, sx, 0.07), n = skinN(F, u, y, sx), top = skin(F, u, ys, sx, 0.02); B.geo(TORUS(0.17, 0.065, lod ? 3 : 5, lod ? 7 : 11), TYRE, B.at(p.x, p.y, p.z, 0, Math.atan2(n.x, n.z), 0)); if (!lod) B.geo(TORUS(0.14, 0.012, 2, 10), '#4a4e50', B.at(p.x + sx * 0.062, p.y, p.z, 0, Math.atan2(n.x, n.z), 0)); for (const e of [-0.1, 0.1]) B.rod(V(p.x + sx * 0.02, p.y + 0.17, p.z + e * 0.5), V(top.x, ys + 0.02, top.z + e), 0.01, 0.01, ROPE, 4); }
/** A dan: a cane with its float, weight and flag. */
function dan(B, x, y, z, h, col, lean = 0.1, turn = 0, lod = 0) { const a = V(x, y, z), b = V(x + Math.sin(turn) * lean * h, y + h, z + Math.cos(turn) * lean * h); B.rod(a, b, 0.014, 0.01, W.ash, lod ? 3 : 5); const m = a.clone().lerp(b, 0.3); if (!lod) B.geo(BALL(0.09, 8, 6), ORANGE, B.at(m.x, m.y, m.z, 0, 0, 0, 1, 1.35, 1)); const f = a.clone().lerp(b, 0.985), g = a.clone().lerp(b, 0.83), t = V(0.3, -0.07, 0.12), k = V(0.34, -0.13, 0.05); B.quad(f, f.clone().add(t), g.clone().add(k), g, col); B.quad(f, g, g.clone().add(k), f.clone().add(t), col); }
function fishBox(B, x, y, z, ry, col, lod, fish = 0) { const w = 0.52, h = 0.17, d = 0.34; if (lod) { B.box(w, h, d, col, x, y + h / 2, z, 0, ry, 0); return; } const M = (a, b, c) => [x + a * Math.cos(ry) + c * Math.sin(ry), y + b, z - a * Math.sin(ry) + c * Math.cos(ry)]; B.box(w - 0.02, 0.02, d - 0.02, W.grey, ...M(0, 0.012, 0), 0, ry, 0); for (const e of [-1, 1]) { for (const k of [0, 1]) B.box(w, 0.07, 0.016, col, ...M(0, 0.04 + k * 0.085, e * d / 2), 0, ry, 0); B.box(0.018, h, d, col, ...M(e * w / 2, h / 2, 0), 0, ry, 0); }
  for (let i = 0; i < fish; i++) { const q = B.at(...M((hash(i, x) - 0.5) * 0.24, 0.07 + 0.012 * i, -0.1 + 0.2 * (i / Math.max(1, fish - 1))), 0, ry + (hash(i, 7) - 0.5) * 0.5, 0, 0.15, 0.03, 0.045); B.geo(BALL(1, 7, 5), i % 3 ? '#9db4bd' : '#7e97a6', q); } }
/** An oar from the grip a to the blade's tip b. */
function oar(B, a, b, col = W.ash, bladeCol = null) { const d = b.clone().sub(a), L = d.length(); d.normalize(); const s = V(0, 0, 0).crossVectors(UP, d).normalize(), at = (t) => a.clone().addScaledVector(d, L * t); B.rod(a, at(0.07), 0.016, 0.016, col, 5, true); B.rod(at(0.07), at(0.75), 0.022, 0.018, col, 6); B.rod(at(0.3), at(0.36), 0.027, 0.027, '#4a2f1c', 6); const n = V(0, 0, 0).crossVectors(d, s).normalize(), P = (t, w, h) => at(t).addScaledVector(s, w).addScaledVector(n, h), c = bladeCol || col; for (const h of [1, -1]) { const m = n.clone().multiplyScalar(h); B.quad(P(0.75, 0.02, 0.012 * h), P(0.82, 0.055, 0.008 * h), P(0.82, -0.055, 0.008 * h), P(0.75, -0.02, 0.012 * h), c, m, m, m, m); B.quad(P(0.82, 0.055, 0.008 * h), P(1, 0.062, 0.005 * h), P(1, -0.062, 0.005 * h), P(0.82, -0.055, 0.008 * h), c, m, m, m, m); } }
function rowlock(B, x, y, z) { B.box(0.05, 0.03, 0.13, W.oak, x, y + 0.012, z); B.rod(V(x, y, z), V(x, y + 0.06, z), 0.011, 0.011, BRASS, 5); B.geo(TORUS(0.042, 0.009, 5, 9, Math.PI * 1.25), BRASS, B.at(x, y + 0.095, z, 0, Math.PI / 2, Math.PI * 0.875)); }
/** A small anchor lying down: shank along +z from p. */
function anchor(B, x, y, z, ry, k = 1) { const M = (a, b, c) => V(x + (a * Math.cos(ry) + c * Math.sin(ry)) * k, y + b * k, z + (-a * Math.sin(ry) + c * Math.cos(ry)) * k); B.rod(M(0, 0.03, 0), M(0, 0.05, 0.62), 0.02 * k, 0.016 * k, IRON, 6); B.rod(M(0, 0.2, 0.53), M(0, -0.02, 0.53), 0.013 * k, 0.013 * k, IRON, 5); B.geo(TORUS(0.03 * k, 0.009 * k, 4, 8), IRON, B.at(...M(0, 0.05, 0.65).toArray(), 0, ry, 0)); for (const e of [-1, 1]) { B.rod(M(0, 0.03, 0), M(e * 0.17, 0.035, 0.05), 0.02 * k, 0.017 * k, IRON, 5); B.rod(M(e * 0.17, 0.035, 0.05), M(e * 0.25, 0.05, 0.16), 0.017 * k, 0.012 * k, IRON, 5); B.tri(M(e * 0.26, 0.06, 0.2), M(e * 0.16, 0.05, 0.13), M(e * 0.27, 0.05, 0.1), IRON); B.tri(M(e * 0.26, 0.06, 0.2), M(e * 0.27, 0.05, 0.1), M(e * 0.16, 0.05, 0.13), IRON); } }
/** The mooring she swings to: a painted can buoy ahead of her, and her warp from it over the stem to the bitts at b. */
export const MOOR = { crabber: 1.5, netter: 1.5, launch: 1.6, punt: 1.0, gig: 1.1 };   // m from her stem to the buoy
function mooring(B, F, b, ahead, lod, col) { const z = F.len / 2 + ahead, n = lod ? 6 : 10, r = 0.2; B.geo(CYL(r, r, 0.3, n, true), col, B.at(0, 0.05, z)); B.geo(CYL(r, r * 0.55, 0.09, n), col, B.at(0, 0.245, z)); B.geo(CYL(r * 1.02, r * 1.02, 0.07, n, true), WHITE, B.at(0, 0.1, z)); if (!lod) { B.geo(CYL(r * 0.55, r, 0.12, n), '#5a5a3c', B.at(0, -0.15, z)); B.geo(TORUS(0.05, 0.012, 5, 9), IRON, B.at(0, 0.33, z)); } const st = V(0.05, F.sheer(1) + 0.03, F.len / 2 - 0.02), top = V(0.02, 0.36, z); rope(B, top, st, 0.16, 0.016, ROPE2, lod ? 3 : 7, lod ? 3 : 5); B.rod(st, b, 0.016, 0.016, ROPE2, lod ? 3 : 5); }

// ───────────────────────── the wheelhouse ─────────────────────────
/** A panelled house with real openings for its windows, so you look through it at what is inside. H { z0, z1, w0, w1 (half widths, foot and head), y0, y1, lean
 *  (the front leans out by this), side: panes a side, front: panes, sill, head }. L: the lit panes' batch. */
function wheelhouse(B, L, H, C, lod) {
  const { z0, z1, w0, w1, y0, y1, lean = 0, sill, head } = H, P = (a, z, k) => { const y = lerp(y0, y1, k), w = lerp(w0, w1, k); return V(a * w, y, z === 1 ? z1 + lean * k : z0); };
  const g = 0.012, wall = (A, D, n, out) => {   // A, D: corners (k) => point; n panes between
    const at = (s, k, o = 0) => A(k).lerp(D(k), s).addScaledVector(out, o), q = (s0, s1, k0, k1, col, o = 0, fl = 0.08) => B.quad(at(s0, k0, o), at(s1, k0, o), at(s1, k1, o), at(s0, k1, o), col, out, out, out, out, fl), inn = out.clone().negate();
    if (!n) { q(0, 1, 0, 1, C.house); if (!lod) B.quad(at(0, 0, -0.03), at(1, 0, -0.03), at(1, 1, -0.03), at(0, 1, -0.03), C.lining, inn, inn, inn, inn, 0.08); return; }
    q(0, 1, 0, sill, C.house); q(0, 1, head, 1, C.house); const m = n === 1 ? 0.14 : 0.1, pw = (1 - m) / n;
    if (!lod) { B.quad(at(0, 0, -0.03), at(1, 0, -0.03), at(1, sill, -0.03), at(0, sill, -0.03), C.lining, inn, inn, inn, inn, 0.08); B.quad(at(0, head, -0.03), at(1, head, -0.03), at(1, 1, -0.03), at(0, 1, -0.03), C.lining, inn, inn, inn, inn, 0.08); }
    for (let i = 0; i <= n; i++) { const s = i * pw; q(s, s + m, sill, head, C.house); if (!lod) B.quad(at(s, sill, -0.03), at(s + m, sill, -0.03), at(s + m, head, -0.03), at(s, head, -0.03), C.lining, inn, inn, inn, inn); }
    for (let i = 0; i < n; i++) { const s0 = i * pw + m, s1 = (i + 1) * pw, W_ = at(0, 0).distanceTo(at(1, 0)), ht = at(0, 0).distanceTo(at(0, 1));
      if (lod) { B.quad(at(s0, sill, 0.004), at(s1, sill, 0.004), at(s1, head, 0.004), at(s0, head, 0.004), '#2c4654', out, out, out, out, 0.2); }
      else {   // the frame standing proud round the opening, its reveal, the glint on the glass
        const f = 0.026, fs = f / W_, fk = f / ht, bar = (a0, a1, k0, k1) => { q(a0, a1, k0, k1, C.trim, g, 0); }; bar(s0 - fs, s1 + fs, head, head + fk); bar(s0 - fs, s1 + fs, sill - fk * 1.3, sill); bar(s0 - fs, s0, sill, head); bar(s1, s1 + fs, sill, head);
        const rv = (a, b, c, d, no) => B.quad(a, b, c, d, C.trim, no, no, no, no, 0); const side = at(1, 0).sub(at(0, 0)).normalize(); rv(at(s0, sill, g), at(s0, head, g), at(s0, head, -0.03), at(s0, sill, -0.03), side); rv(at(s1, sill, g), at(s1, head, g), at(s1, head, -0.03), at(s1, sill, -0.03), side.clone().negate()); rv(at(s0, sill, g), at(s1, sill, g), at(s1, sill, -0.03), at(s0, sill, -0.03), UP);
        rv(at(s0 - fs, sill - fk * 1.3, g + 0.018), at(s1 + fs, sill - fk * 1.3, g + 0.018), at(s1 + fs, sill, g), at(s0 - fs, sill, g), V(out.x, 0.8, out.z).normalize());
        for (const [e, w] of [[0.18, 0.1], [0.36, 0.045]]) { const S = (t) => lerp(s0, s1, t), k = (t) => lerp(sill, head, t); B.quad(at(S(e), k(0.12), -0.008), at(S(e + w), k(0.12), -0.008), at(S(e + w + 0.3), k(0.94), -0.008), at(S(e + 0.3), k(0.94), -0.008), '#cfe4ea', out, out, out, out, 0.2); } }
      if (L) L.quad(at(s0, sill, -0.004), at(s1, sill, -0.004), at(s1, head, -0.004), at(s0, head, -0.004), '#ffc878', out, out, out, out); }
  };
  const X = V(1, 0, 0), Z = V(0, 0, 1); wall((k) => P(1, 1, k), (k) => P(1, 0, k), H.side, X); wall((k) => P(-1, 0, k), (k) => P(-1, 1, k), H.side, X.clone().negate()); wall((k) => P(-1, 1, k), (k) => P(1, 1, k), H.front, Z);
  // her after side: the doorway stands open to port of the middle, the door hooked back against the wall
  const back = Z.clone().negate(), dx0 = -0.1, dx1 = 0.52, q = (a, b, k0, k1, col, o = 0) => { const p = (s, k) => P(s, 0, k).addScaledVector(back, o); B.quad(p(a, k0), p(b, k0), p(b, k1), p(a, k1), col, back, back, back, back, 0.08); }, hd = 0.9;
  q(-1, dx0, 0, 1, C.house); q(dx1, 1, 0, 1, C.house); q(dx0, dx1, hd, 1, C.house);
  if (lod) { q(dx0, dx1, 0, hd, '#2b2a26'); return; }
  { const p = (s, k, o = 0) => P(s, 0, k).addScaledVector(back, o), t = 0.035; for (const s of [dx0, dx1]) B.rod(p(s, 0, 0.008), p(s, hd, 0.008), t * 0.7, t * 0.7, C.trim, 4); B.rod(p(dx0, hd, 0.008), p(dx1, hd, 0.008), t * 0.7, t * 0.7, C.trim, 4);
    const w = (dx1 - dx0) * w0, h = (y1 - y0) * hd - 0.05, c = V(dx1 * w0 + 0.03, y0 + h / 2 + 0.04, z0 - w / 2 - 0.02); B.box(0.035, h, w, C.door, c.x, c.y, c.z, 0, 0.12, 0); for (const e of [-0.22, 0.2]) B.box(0.05, h * 0.36, w * 0.7, C.trim, c.x, c.y + e * h * 1.05, c.z, 0, 0.12, 0); B.geo(BALL(0.02, 6, 5), BRASS, B.at(c.x + 0.05, c.y, c.z - w * 0.36)); }
  // inside: a floor, the wheel on its box under the front windows, a compass, a bench, a mug on its hook
  { const m = lerp(w0, w1, 0.3) - 0.04; B.quad(V(m, y0 + 0.03, z0), V(m, y0 + 0.03, z1 - 0.02), V(-m, y0 + 0.03, z1 - 0.02), V(-m, y0 + 0.03, z0), W.deckOld, UP, UP, UP, UP, 0.8); const ys = lerp(y0, y1, sill) - 0.02, wy = lerp(y0, y1, 0.5); B.box(m * 1.9, 0.03, 0.2, C.trim, 0, ys, z1 - 0.1 + lean * 0.4); B.box(0.24, wy - y0, 0.14, W.varnish, 0.12, (wy + y0) / 2, z1 - 0.16); const c = V(0.12, wy, z1 - 0.29); B.geo(TORUS(0.19, 0.016, 6, 16), W.varnish, B.at(c.x, c.y, c.z)); B.geo(CYL(0.035, 0.035, 0.07, 8), BRASS, B.at(c.x, c.y, c.z + 0.02, Math.PI / 2)); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, d = V(Math.cos(a), Math.sin(a), 0); B.rod(c.clone(), c.clone().addScaledVector(d, 0.255), 0.013, 0.011, W.varnish, 5); } B.geo(CYL(0.065, 0.055, 0.07, 9), BRASS, B.at(-0.16, ys + 0.05, z1 - 0.1)); B.box(m * 0.8, 0.32, 0.26, W.oak, -m * 0.55, y0 + 0.18, z0 + 0.2); }
}
/** A roof with a round to it: its edge, its canvas, a drip rail. */
function roofOn(B, z0, z1, w, y, h, C, lod) { const n = lod ? 2 : 6, X = (i) => -w + 2 * w * i / n, Y = (x) => y + 0.055 + h * (1 - (x / w) ** 2); for (let i = 0; i < n; i++) { const a = X(i), b = X(i + 1), na = V(2 * h * a / (w * w), 1, 0).normalize(), nb = V(2 * h * b / (w * w), 1, 0).normalize(); B.quad(V(a, Y(a), z0), V(b, Y(b), z0), V(b, Y(b), z1), V(a, Y(a), z1), C.roof, na, nb, nb, na, 0.04); for (const [z, e] of [[z0, -1], [z1, 1]]) { const m = V(0, 0, e); B.quad(V(a, y - 0.02, z), V(b, y - 0.02, z), V(b, Y(b), z), V(a, Y(a), z), C.trim, m, m, m, m); } } for (const s of [1, -1]) { const m = V(s, 0, 0); B.quad(V(s * w, y - 0.02, z0), V(s * w, y - 0.02, z1), V(s * w, Y(w), z1), V(s * w, Y(w), z0), C.trim, m, m, m, m); } const d = V(0, -1, 0); B.quad(V(w, y - 0.02, z0), V(w, y - 0.02, z1), V(-w, y - 0.02, z1), V(-w, y - 0.02, z0), C.lining, d, d, d, d); if (!lod) for (const s of [1, -1]) B.rod(V(s * (w - 0.1), y + 0.13 + h * 0.25, z0 + 0.1), V(s * (w - 0.1), y + 0.13 + h * 0.25, z1 - 0.12), 0.013, 0.013, W.varnish, 5); }

// ───────────────────────── the boats ─────────────────────────
const shade = (h, k) => { const c = new THREE.Color(h); return '#' + c.multiplyScalar(k).getHexString(); }, tint = (h, t, k) => '#' + new THREE.Color(h).lerp(new THREE.Color(t), k).getHexString();
/** The two decked harbour boats. A crabber works creels: hauler and davit at the rail, a stack of pots aft. A netter has a drum and a heap of net with its floats. */
function* harbourBoat(B, L, kind, look, lod) {
  const F = FORMS.crabber, sd = look.seed | 0, nets = kind === 'netter';
  const C = { hull: look.hull, sheer: look.trim || CREAM, bottom: '#7a2c24', boot: WHITE, rub: W.oak, house: WHITE, lining: '#cdbf9c', trim: W.varnish, door: nets ? '#2f6f78' : '#2f5d8a', roof: nets ? '#5f7f78' : '#b5563c' };
  const dk = (u) => F.sheer(u) - F.deck, U = yield* loftSteps(B, F, C, lod), Y = (z) => dk(uOf(F, z)), rail = (z, sx, o = 0) => { const u = uOf(F, z), p = skin(F, u, F.sheer(u), sx, o); p.y += 0.035; return p; }; yield;
  band(B, F, U, (u) => F.sheer(u) - (F.sheer(u) - F.boot) / F.strakes, 0.075, 0.04, W.oak);   // the rubbing strake under her painted sheer strake
  if (lod < 2) band(B, F, U, (u) => lerp(F.boot, F.sheer(u), 0.42), 0.045, 0.022, W.oak, 0, 0.62);
  capRail(B, F, U, 0.115, 0.035, lod === 2 ? W.oak : W.varnish); yield;
  floorAt(B, F, U, 0, 0.97, dk, lod === 2 ? W.deckOld : W.deck, 0.9); inside(B, F, U, dk, lod === 2 ? '#c9bd9c' : '#d8cba6', 15, W.oak, lod, 0.08); yield;
  // her wheelhouse, a little forward of the middle; the roof overhangs the windows
  const z0 = -0.05, z1 = 1.3, y0 = Y(0.6) + 0.005, y1 = y0 + 1.62, H = { z0, z1, w0: 0.68, w1: 0.62, y0, y1, lean: 0.1, side: 2, front: 3, sill: 0.56, head: 0.88 };
  if (lod < 2) { wheelhouse(B, L, H, C, lod); yield; roofOn(B, z0 - 0.16, z1 + 0.26, 0.77, y1, 0.07, C, lod); }
  else { B.box(1.3, 1.62, 1.4, C.house, 0, (y0 + y1) / 2, 0.65); B.box(1.32, 0.42, 1.44, '#2c4654', 0, y0 + 1.16, 0.65, 0, 0, 0); B.box(1.54, 0.1, 1.75, C.roof, 0, y1 + 0.05, 0.68); }
  yield;
  const mz = z0 - 0.02, my = y1 + 0.1, MT = V(0, y0 + 3.75, mz - 0.12), n6 = lod ? 4 : 7;
  // the mast stands against the after side of the house; its derrick over the working deck
  B.rod(V(-0.36, y0, mz - 0.08), V(-0.1, MT.y, MT.z), 0.055, 0.034, W.spar, n6); const mp = (k) => V(-0.36, y0, mz - 0.08).lerp(V(-0.1, MT.y, MT.z), k), dt = V(-0.55, y0 + 2.35, -2.0), df = mp(0.38);
  B.rod(df, dt, 0.038, 0.026, W.spar, n6); B.rod(mp(0.96), dt, 0.009, 0.009, TARRED, 3);
  for (const s of [1, -1]) { const r = rail(0.35, s); B.rod(mp(0.93), r, 0.008, 0.008, TARRED, 3); } B.rod(mp(0.95), rail(3.02, 1).setX(0), 0.009, 0.009, TARRED, 3);
  if (lod < 2) { B.geo(CYL(0.05, 0.05, 0.05, 7), '#e9dcc4', B.at(...mp(0.985).toArray())); const hk = V(dt.x, dt.y - 0.95, dt.z); for (const o of [-0.02, 0.02]) B.rod(V(dt.x + o, dt.y - 0.08, dt.z), V(dt.x + o, hk.y + 0.08, dt.z), 0.007, 0.007, ROPE, 3); if (!lod) { block(B, V(dt.x, dt.y - 0.1, dt.z), 1.1); block(B, hk, 1.1); } B.geo(TORUS(0.035, 0.01, 4, 8, 4.6), IRON, B.at(hk.x, hk.y - 0.1, hk.z, 0, 0.6, 0)); if (!lod) { block(B, mp(0.92).add(V(0, 0, -0.07)), 0.9); B.rod(mp(0.92).add(V(0, 0, -0.08)), mp(0.2).add(V(0.02, 0.05, -0.05)), 0.008, 0.008, ROPE, 3); cleat(B, mp(0.2).x + 0.01, mp(0.2).y - 0.02, mp(0.2).z - 0.06, 0, 0.8, ROPE); } } yield;
  // the riding lamp on its bracket, a horn, the exhaust, a grab rail, side lights in their boxes
  const lampAt = V(0, my + 0.28, z1 - 0.1); B.rod(V(0, my, lampAt.z), V(0, my + 0.2, lampAt.z), 0.018, 0.018, IRON, 4); B.geo(CYL(0.065, 0.055, 0.15, lod ? 5 : 8), '#e8d9a8', B.at(lampAt.x, lampAt.y, lampAt.z)); B.geo(CYL(0.08, 0.02, 0.06, lod ? 5 : 8), BRASS, B.at(lampAt.x, lampAt.y + 0.1, lampAt.z));
  if (L) { L.geo(CYL(0.068, 0.058, 0.13, 8), '#ffd890', L.at(lampAt.x, lampAt.y, lampAt.z)); for (const s of [1, -1]) L.geo(BALL(0.045, 6, 5), s > 0 ? '#ff5a3c' : '#4fe08a', L.at(s * 0.79, y1 + 0.02, z1 - 0.12)); }
  if (!lod) { for (const s of [1, -1]) { B.box(0.02, 0.15, 0.22, s > 0 ? RED : '#2f8f5a', s * 0.745, y1 + 0.02, z1 - 0.14); B.box(0.09, 0.02, 0.22, W.oak, s * 0.79, y1 - 0.045, z1 - 0.14); B.geo(BALL(0.036, 6, 5), s > 0 ? '#a83226' : '#2a7a4c', B.at(s * 0.785, y1 + 0.01, z1 - 0.12)); B.rod(V(s * 0.715, lerp(y0, y1, 0.47), z0 + 0.12), V(s * 0.71, lerp(y0, y1, 0.47), z1 - 0.15), 0.014, 0.014, BRASS, 5); }
    B.rod(V(0.42, my - 0.02, 0.5), V(0.42, my + 0.08, 0.5), 0.02, 0.02, BRASS, 5); B.geo(CYL(0.022, 0.065, 0.2, 8, true), BRASS, B.at(0.42, my + 0.1, 0.62, Math.PI / 2 - 0.1)); }
  if (lod < 2) { B.rod(V(0.5, y0 + 0.1, z0 - 0.02), V(0.5, my + 0.62, z0 + 0.12), 0.045, 0.045, IRON, 7); B.rod(V(0.5, my + 0.62, z0 + 0.12), V(0.5, my + 0.75, z0 - 0.02), 0.045, 0.042, IRON, 7); B.geo(TORUS(0.21, 0.052, lod ? 4 : 7, lod ? 9 : 16), nets ? WHITE : ORANGE, B.at(-0.7, lerp(y0, y1, 0.28), 0.62, 0, Math.PI / 2 - 0.04, 0)); if (!lod) for (let i = 0; i < 4; i++) B.geo(TORUS(0.054, 0.014, 4, 8), nets ? RED : WHITE, B.at(-0.7, lerp(y0, y1, 0.28) + 0.21 * Math.sin(i * 1.57 + 0.78), 0.62 + 0.21 * Math.cos(i * 1.57 + 0.78), i * -1.57 - 0.78 + 1.57, 0, 0)); } yield;
  // the foredeck: bitts, windlass drum, a hatch, the anchor on its chocks
  { const z = 2.15, y = Y(z); if (lod < 2) { for (const s of [1, -1]) B.box(0.075, 0.42, 0.075, W.oak, s * 0.12, y + 0.2, z); B.rod(V(-0.24, y + 0.28, z), V(0.24, y + 0.28, z), 0.03, 0.03, W.oak, 6, true); roundBox(B, 0.5, 0.09, 0.42, W.varnish, 0, Y(1.7) + 0.05, 1.68); }
    if (!lod) { for (const s of [1, -1]) B.geo(CYL(0.045, 0.045, 0.05, 7), BRASS, B.at(s * 0.12, y + 0.43, z)); anchor(B, 0.3, y + 0.05, 1.95, -0.25, 0.85); coil(B, -0.33, y, 2.0, 0.15); for (const s of [-1, 1]) cleat(B, s * 0.2, F.sheer(uOf(F, 2.55)) + 0.035, 2.52, s * -0.35, 0.9); for (const s of [1, -1]) B.geo(TORUS(0.05, 0.016, 5, 8, Math.PI), IRON, B.at(s * 0.08, F.sheer(0.99) + 0.035, 2.98, 0, 0, 0)); }
    if (lod < 2 && !look.ashore) mooring(B, F, V(0.08, y + 0.31, z), MOOR.crabber, lod, nets ? YEL : ORANGE); } yield;
  if (look.bare) return;
  // the working deck
  const ax = (z) => inX(F, uOf(F, z), Y(z), 0.1);
  if (!nets) {   // pots: stacked across the stern, three and two high, with their ropes and buoys; the hauler to starboard and its davit
    let k = 0; const T = [[-2.45, 0, 3], [-2.45, 1, 3], [-2.02, 0, 3], [-2.02, 1, 2, 1], [-2.24, 2, 2, 1], [-1.6, 0, 1, 1]];   // (the last: those you see, drawn in full)
    if (lod < 2) for (const [z, r, n, full] of T) { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.53 + (n === 1 ? 0.5 : 0) + 0.03 * (hash(k, 5) - 0.5); creel(B, x, Y(z) + 0.02 + r * 0.33, z, 0.12 * (hash(k, sd) - 0.5), k + sd, full ? lod : 1, !lod); k++; } yield; }
    else B.box(1.5, 0.75, 0.85, '#4a564f', 0, Y(-2.2) + 0.4, -2.22);
    if (lod < 2) { const hx = -ax(-0.75) - 0.02, y = Y(-0.75), hy = F.sheer(uOf(F, -0.75)) + 0.18; B.box(0.2, 0.5, 0.26, '#3f6c74', hx + 0.12, y + 0.25, -0.75); B.geo(CYL(0.17, 0.17, 0.05, lod ? 7 : 14), STEEL, B.at(hx + 0.0, hy + 0.14, -0.75, 0, 0, Math.PI / 2)); B.geo(CYL(0.17, 0.12, 0.05, lod ? 7 : 14), IRON, B.at(hx - 0.05, hy + 0.14, -0.75, 0, 0, Math.PI / 2)); B.geo(CYL(0.05, 0.05, 0.2, 7), BRASS, B.at(hx + 0.03, hy + 0.14, -0.75, 0, 0, Math.PI / 2)); B.rod(V(hx + 0.12, y + 0.5, -0.75), V(hx + 0.1, hy + 0.12, -0.75), 0.05, 0.045, '#3f6c74', 6);
      const d0 = rail(-1.15, -1, -0.06), d1 = d0.clone().add(V(-0.02, 0.85, 0)), d2 = d0.clone().add(V(-0.32, 0.98, 0.02)); B.rod(d0, d1, 0.03, 0.028, IRON, 6); B.rod(d1, d2, 0.028, 0.024, IRON, 6, true); block(B, d2.clone().add(V(0, -0.11, 0)), 1.2); line(B, [d2.clone().add(V(0.02, -0.14, 0)), V(hx - 0.02, hy + 0.3, -0.8)], 0.011, ROPE); if (!lod) line(B, [V(hx + 0.02, hy + 0.0, -0.7), V(hx + 0.3, y + 0.25, -0.62), V(hx + 0.36, y + 0.03, -0.75)], 0.011, ROPE); }
    if (!lod) { coil(B, 0.35, Y(-0.6), -0.55, 0.2, '#5a8f9a', 4); coil(B, -0.12, Y(-1.1), -1.08, 0.18, ROPE, 4); fishBox(B, 0.62, Y(-1.05), -1.06, 1.5, '#4d7ea8', 0, 4); fishBox(B, 0.62, Y(-1.05) + 0.18, -1.06, 1.45, '#d8b35a', 0, 3); }
    if (lod < 2) for (let i = 0; i < (lod ? 3 : 6); i++) buoy(B, V(0.72 - 0.02 * i, Y(-1.5) + 0.12 + 0.17 * (i % 2), -1.42 - 0.12 * i), 0.1, i % 3 ? ORANGE : YEL, i % 2 ? WHITE : '#2f5d8a', 1.2 + 0.4 * hash(i), i * 1.9, lod);
    if (lod < 2) for (const [x, h, c, t] of [[-0.62, 1.9, RED, 2.6], [-0.7, 1.65, YEL, 3.3], [-0.55, 1.75, '#23272b', 2.9]]) dan(B, x, Y(-2.7) + 0.05, -2.66, h, c, 0.12, t, lod);
  } else {   // nets: a drum on its stands with the net wound on it, a heap of net with corks, boxes of fish
    const z = -1.95, y = Y(z), r = 0.3, dy = y + 0.5; if (lod === 2) B.box(1.3, 0.65, 0.7, '#3f7f78', 0, dy, z); else { const n = lod ? 8 : 16; for (const s of [1, -1]) { B.geo(CYL(0.42, 0.42, 0.035, n), RED, B.at(s * 0.62, dy, z, 0, 0, Math.PI / 2)); B.geo(TORUS(0.42, 0.02, 4, n), IRON, B.at(s * 0.62, dy, z, 0, Math.PI / 2, 0)); for (const e of [-1, 1]) B.rod(V(s * 0.7, y, z + e * 0.3), V(s * 0.7, dy, z), 0.035, 0.03, IRON, 5); B.geo(CYL(0.06, 0.06, 0.12, 7), BRASS, B.at(s * 0.7, dy, z, 0, 0, Math.PI / 2)); if (!lod) for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; B.rod(V(s * 0.645, dy + 0.08 * Math.sin(a), z + 0.08 * Math.cos(a)), V(s * 0.645, dy + 0.4 * Math.sin(a), z + 0.4 * Math.cos(a)), 0.012, 0.012, IRON, 4); } }
      const bands = lod ? 4 : 9; for (let i = 0; i < bands; i++) { const rr = r * (0.92 + 0.14 * hash(i, sd, 5)), x = lerp(-0.6, 0.6, (i + 0.5) / bands); B.geo(CYL(rr, rr, 1.2 / bands, n), i % 2 ? '#3f8a80' : '#337569', B.at(x, dy, z, hash(i, 2), 0, Math.PI / 2)); }
      if (!lod) { for (let i = 0; i < 16; i++) { const a = -0.4 + i * 0.33, x = -0.52 + i * 0.066; B.geo(BALL(0.035, 6, 5), i % 4 ? '#e8b04a' : ORANGE, B.at(x, dy + Math.sin(a) * (r + 0.03), z + Math.cos(a) * (r + 0.03), 0, 0, 0, 1.4, 1, 1)); } } } yield;
    if (lod < 2) { const N = lod ? 5 : 9, hz = -0.75, hx = 0.3, hy = Y(hz), pt = (i, r2) => { const a = i / N * 6.283, R = r2 * (0.42 + 0.09 * hash(i % N, 3, sd)); return V(hx + Math.cos(a) * R * 1.1, hy + [0.36, 0.3, 0.16, 0][Math.round(r2 * 3)] * (0.85 + 0.3 * hash(i % N, r2 * 9)), hz + Math.sin(a) * R * 0.8); }; for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = pt(i, j / 3), b = pt(i + 1, j / 3), c = pt(i + 1, (j + 1) / 3), d = pt(i, (j + 1) / 3), n = V(a.x - hx, 0.5, a.z - hz).normalize(); B.quad(a, b, c, d, (i + j) % 2 ? '#3f8a80' : '#2f6e66', n, n, V(c.x - hx, 0.25, c.z - hz).normalize(), V(d.x - hx, 0.25, d.z - hz).normalize(), 0.05); }
      if (!lod) for (let i = 0; i < 14; i++) { const p = pt(i * 0.62, 0.36 + 0.3 * hash(i, 1)); B.geo(BALL(0.038, 6, 5), i % 3 ? '#e8b04a' : WHITE, B.at(p.x, p.y + 0.05, p.z, 0, i, 0, 1.4, 1, 1)); } }
    if (lod < 2) { fishBox(B, -0.55, Y(-0.7), -0.62, 0.1, '#d8b35a', lod, 5); fishBox(B, -0.55, Y(-0.7) + (lod ? 0.17 : 0.18), -0.62, 0.16, '#4d7ea8', lod, 4); fishBox(B, -0.56, Y(-1.2), -1.12, 0.05, '#c8513d', lod, 3); for (const [x, h, c, t] of [[0.62, 1.8, ORANGE, 2.9], [0.7, 1.55, '#23272b', 3.4]]) dan(B, x, Y(-2.7) + 0.05, -2.68, h, c, 0.1, t, lod); const g = rail(-2.98, 1).setX(0); B.rod(V(0.55, g.y + 0.1, g.z + 0.03), V(-0.55, g.y + 0.1, g.z + 0.03), 0.045, 0.045, STEEL, 7, true); for (const s of [1, -1]) B.rod(V(s * 0.57, g.y - 0.02, g.z + 0.03), V(s * 0.57, g.y + 0.14, g.z + 0.03), 0.03, 0.03, IRON, 5, true); }   // the roller her net comes in over
    if (!lod) coil(B, -0.1, Y(-1.3), -1.38, 0.17, ROPE, 3);
  } yield;
  // outside: fenders on lanyards, tyres, a boat hook along the house, the rudder's head and her stern rope
  if (lod < 2) { for (const [z, c] of nets ? [[1.4, WHITE], [-0.35, '#3a78a8'], [-1.9, WHITE]] : [[1.45, '#e8662e'], [0.1, WHITE], [-1.35, '#e8662e']]) for (const s of [1, -1]) fender(B, F, uOf(F, z + s * 0.12), s, c, lod); for (const s of [1, -1]) { tyre(B, F, uOf(F, nets ? 0.55 : 0.8), s, lod); tyre(B, F, uOf(F, nets ? -1.1 : -2.3), s, lod); } }
  if (!lod) { for (const s of [1, -1]) cleat(B, s * (rail(-2.7, 1).x - 0.05), F.sheer(uOf(F, -2.7)) + 0.035, -2.7, 0, 1, ROPE); B.rod(V(0.735, y1 - 0.1, z0 + 0.02), V(0.74, y1 - 0.06, 1.9), 0.014, 0.014, W.pine, 5); B.box(0.05, 0.62, 0.2, C.bottom, 0, -0.1, -3.0); B.rod(V(0, 0.18, -3.03), V(0, F.sheer(0) - 0.12, -3.13), 0.03, 0.03, IRON, 6); }
  // a small steadying mizzen, brailed up to its mast
  { const b = V(0.0, F.sheer(0) - 0.1, -2.86), t = V(0, F.sheer(0) + 2.35, -3.0), at = (k) => b.clone().lerp(t, k), tan = nets ? '#2f5d74' : '#a34e2c'; B.rod(b, t, 0.04, 0.024, W.spar, n6); B.rod(at(0.18), V(0, F.sheer(0) + 0.62, -3.75), 0.024, 0.02, W.spar, lod ? 3 : 5); B.rod(at(0.97), V(0, F.sheer(0) + 0.64, -3.72), 0.007, 0.007, TARRED, 3);
    const N = [7, 4, 2][lod], R = (k) => 0.045 + 0.075 * Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 + 0.25 * Math.sin(k * 17)); for (let i = 0; i < N; i++) { const a = 0.2 + 0.7 * i / N, c = 0.2 + 0.7 * (i + 1) / N; B.rod(at(a).add(V(0.02, 0, -0.07)), at(c).add(V(0.02, 0, -0.07)), R(i / N), R((i + 1) / N), i % 2 ? tan : shade(tan, 0.86), lod ? 5 : 8, i === 0 || i === N - 1); if (!lod && i) B.geo(TORUS(R(i / N) + 0.012, 0.009, 4, 9), ROPE, B.at(...at(a).add(V(0.02, 0, -0.07)).toArray(), Math.PI / 2)); } }
}
/** An open boat: clinker planks, ribs, thwarts and knees, bottom boards, her oars. bare: without oars and gear. */
function* openBoat(B, L, kind, look, lod) {
  const F = FORMS[kind], sd = look.seed | 0, N = kind === 'faering', bare = look.bare, C = { hull: look.hull, bottom: N ? '#2b2522' : '#4a4038', rub: N ? '#5b4531' : W.oak, seam: shade(look.hull, 0.5), transom: kind === 'faering' ? null : lod < 2 ? W.varnish : null, strake: (j) => (j === F.strakes - 1 && lod < 2 ? look.trim || CREAM : lod === 0 && kind === 'gig' && j === F.strakes - 2 ? shade(look.hull, 0.82) : null) };
  if (lod) { const ns = Math.min(4, F.strakes); C.strake = (j) => (j === ns - 1 && lod < 2 ? look.trim || CREAM : null); }
  const U = yield* loftSteps(B, F, C, lod, { stemUp: N ? 0.2 : 0.08 }), fl = () => F.open, X = (z, y, m = 0.03) => inX(F, uOf(F, z), y, m), wood = N ? '#8b5e3c' : W.pine, inn = look.inner || (N ? '#8b5e3c' : W.pine); yield;
  if (!N) band(B, F, U, (u) => F.sheer(u) - 0.03, 0.05, 0.03, W.varnish); capRail(B, F, U, 0.06, 0.02, N ? '#6c4f31' : W.oak);
  yield; inside(B, F, U, fl, inn, kind === 'gig' ? 17 : 12, W.oak, lod, 0.3, 0.04); yield; floorAt(B, F, U, 0, 1, fl, wood, 0.8, 0.04); yield;
  const seat = (z, k = 0.66, w = 0.2) => { const u = uOf(F, z), y = F.sheer(u) * k + 0.01, x = Math.min(X(z - w / 2, y - 0.014, 0.03), X(z + w / 2, y - 0.014, 0.03)); B.box(x * 2, 0.028, w, wood, 0, y, z); if (!lod) for (const s of [1, -1]) { const p = skin(F, u, F.sheer(u) - 0.02, s, -0.05); B.quad(V(s * (x - 0.13), y + 0.016, z + 0.014), V(s * (x - 0.13), y + 0.016, z - 0.014), V(p.x, p.y, z - 0.014), V(p.x, p.y, z + 0.014), W.oak); for (const e of [1, -1]) B.tri(V(s * (x - 0.13), y + 0.016, z + e * 0.014), V(s * x, y + 0.016, z + e * 0.014), V(p.x, p.y, z + e * 0.014), W.oak); } return y; };
  yield; const T = { punt: [-0.55, 0.45], gig: [-1.35, -0.45, 0.45, 1.3], faering: [-1.15, 0.05, 1.05] }[kind], sy = T.map((z) => seat(z));
  if (!N) { const z = -F.len / 2, y = F.sheer(0) * 0.66, u = 0.17; if (lod < 2) { floorAt(B, F, U, 0.02, u, () => y, wood, 0.7, 0.036); const e = zAt(F, u, 0.7), x = X(e - 0.01, y - 0.06, 0.036); B.box(x * 2, 0.07, 0.02, W.oak, 0, y - 0.03, e); } B.box(0.06, 0.09, 0.05, W.oak, 0, F.sheer(1) + 0.03, zAt(F, 0.985, 1)); void z; }
  if (!lod && !bare) for (const z of { punt: [-0.05], gig: [-0.9, 0, 0.88], faering: [-0.55, 0.65] }[kind]) for (const s of [1, -1]) { const u = uOf(F, z); if (N) { const x = skin(F, u, F.sheer(u), s, -0.02).x, y = F.sheer(u) + 0.02; B.box(0.05, 0.04, 0.24, '#6c4f31', x, y + 0.015, z); B.rod(V(x, y, z - 0.05), V(x + s * 0.01, y + 0.13, z - 0.08), 0.017, 0.012, '#6c4f31', 5); } else rowlock(B, skin(F, u, F.sheer(u), s, -0.012).x, F.sheer(u) + 0.02, z); }
  yield; if (bare) return;
  // her oars laid along the thwarts, and what she carries
  const oy = Math.max(...sy) + 0.035, ol = kind === 'punt' ? 2.1 : kind === 'gig' ? 3.1 : 2.6, no = kind === 'gig' ? 4 : 2; for (let i = 0; i < no; i++) { const s = i % 2 ? 1 : -1, x = (0.2 + 0.075 * (i >> 1)) * s, r = 0.02 * hash(i, sd), z = (kind === 'gig' ? -0.2 : 0) + 0.09 * i; if (lod < 2) oar(B, V(x, oy + (i >> 1) * 0.03, z + ol / 2 * (i % 2 ? 1 : 1)), V(x + 0.05 * s + r, oy + 0.01 + (i >> 1) * 0.03, z - ol / 2), W.ash, kind === 'gig' ? look.hull : i ? WHITE : look.trim || WHITE); }
  yield; const fy = F.open + 0.005; if (!lod) { if (kind === 'punt') { const b = V(0.3, fy, -0.98); B.geo(CYL(0.09, 0.115, 0.2, 10, true), '#4d7ea8', B.at(b.x, b.y + 0.1, b.z)); B.geo(CYL(0.09, 0.09, 0.02, 10), '#35607f', B.at(b.x, b.y + 0.02, b.z)); B.geo(TORUS(0.11, 0.007, 4, 9, Math.PI), IRON, B.at(b.x, b.y + 0.2, b.z, -0.5, 0.4, 0)); creel(B, -0.16, fy, 0.92, 0.3, sd, 0); buoy(B, V(0.2, fy + 0.1, 0.62), 0.08, ORANGE, WHITE, 1.3, 0.2); } else if (kind === 'gig') { B.rod(V(0, fy, 0.88), V(0, 2.85, 0.8), 0.036, 0.024, W.spar, 7); const at = (k) => V(0, 0, 0).lerpVectors(V(0.05, 0.75, 0.82), V(0.05, 2.7, 0.77), k); for (let i = 0; i < 6; i++) { const a = at(i / 6), b = at((i + 1) / 6), r = (k) => 0.035 + 0.055 * Math.sin(Math.PI * k ** 0.7); B.rod(a, b, r(i / 6), r((i + 1) / 6), i % 2 ? CREAM : '#d8cba6', 8, true); if (i) B.geo(TORUS(r(i / 6) + 0.01, 0.008, 4, 9), ROPE, B.at(a.x, a.y, a.z, Math.PI / 2)); } B.rod(V(0, 2.75, 0.8), V(0, F.sheer(1) + 0.03, F.len / 2 - 0.05), 0.006, 0.006, TARRED, 3); for (const s of [1, -1]) B.rod(V(0, 2.7, 0.8), skin(F, uOf(F, 0.55), F.sheer(uOf(F, 0.55)), s, 0), 0.006, 0.006, TARRED, 3); }
    coil(B, N ? 0.03 : -0.05, fy + 0.0, F.len * (kind === 'punt' ? 0.18 : 0.29), 0.1, ROPE, 3); if (N) { fishBox(B, 0, fy, -0.55, 1.57, '#8d6a45', 0, 4); B.geo(CYL(0.1, 0.12, 0.2, 9, true), '#8b5e3c', B.at(-0.2, fy + 0.1, 0.55)); }
    B.rod(V(0.02, F.sheer(1) + 0.02, F.len / 2 - 0.03), V(-0.03, fy + 0.03, F.len * 0.33), 0.011, 0.011, ROPE, 4); if (!N) { B.box(0.028, 0.42, 0.2, W.varnish, 0, 0.06, -F.len / 2 - 0.09 + F.rakeS * 0.4); B.rod(V(0, F.sheer(0) + 0.01, -F.len / 2 - 0.03), V(0, F.sheer(0) + 0.06, -F.len / 2 + 0.55), 0.016, 0.012, W.ash, 5); B.rod(V(0, 0.2, -F.len / 2 - 0.02), V(0, F.sheer(0) + 0.05, -F.len / 2 - 0.04), 0.018, 0.018, W.varnish, 5); }
    if (kind !== 'faering') for (const s of [1, -1]) fender(B, F, 0.42 + 0.06 * s, s, s > 0 ? WHITE : '#3a78a8', 0, 0.24); }
  if (lod === 1 && kind === 'gig') B.rod(V(0, fy, 0.88), V(0, 2.85, 0.8), 0.07, 0.04, CREAM, 5);
  if (!N && lod < 2 && !look.ashore) mooring(B, F, V(0.02, F.sheer(0.97) * 0.8, F.len / 2 - 0.3), MOOR[kind], lod, kind === 'gig' ? RED : YEL);
}
/** An outrigger canoe drawn up on the sand: her washstrake painted, thwarts, a paddle and bailer, the booms lashed across her and pegged to the float.
 *  look.side (1 or -1): where the float lies; look.float === false: the bare hull; look.old: grey, a boom adrift. */
function* outriggerCanoe(B, L, kind, look, lod) {
  const F = FORMS.canoe, old = look.old, wood = old ? '#8f8674' : '#9a6b3f', C = { hull: look.hull, bottom: shade(look.hull, 0.8), rub: old ? '#7c7464' : '#5e3d24', seam: shade(look.hull, 0.45), strake: (j) => (j === F.strakes - 1 ? look.trim || CREAM : null) };
  const U = yield* loftSteps(B, F, C, lod, { stemUp: 0.17 }), fl = () => F.open; capRail(B, F, U, 0.045, lod ? 0.003 : 0.02, C.rub); yield; inside(B, F, U, fl, wood, 0, C.rub, lod, 0.3, 0.03); yield; floorAt(B, F, U, 0, 1, fl, shade(wood, 0.9), 0.02, 0.03); yield;
  if (look.keelUp) return; const at = (z) => F.sheer(uOf(F, z));
  for (const z of old ? [-1.2, 0.2] : [-1.45, -0.15, 1.25]) { const y = at(z) * 0.68, x = inX(F, uOf(F, z), y, 0.03); B.box(x * 2, 0.026, 0.17, old ? '#a39a86' : W.pine, 0, y, z); }
  if (look.float === false) return; const s = look.side || -1, fx = s * 1.75, fy = 0.0, R = lod ? 4 : 8;
  { const P = [[-1.95, 0.05, 0.05], [-1.55, 0, 0.12], [1.05, 0, 0.12], [1.6, 0.05, 0.085], [1.95, 0.17, 0.03]]; for (let i = 0; i + 1 < P.length; i++) B.rod(V(fx, fy + P[i][1], P[i][0]), V(fx, fy + P[i + 1][1], P[i + 1][0]), P[i][2], P[i + 1][2], old ? '#a09682' : i % 2 ? '#c9a262' : '#bf9656', R, i === 0 || i === P.length - 2); }
  for (const [i, z] of [-0.95, 0.85].entries()) { const y = at(z) + 0.05, a = V(-s * 0.52, y, z), m = V(s * 0.95, y + 0.06, z + (old && i ? 0.18 : 0)), e = V(fx + s * 0.16, old && i ? 0.1 : y - 0.05, z + (old && i ? 0.5 : 0)); B.rod(a, m, 0.043, 0.04, old ? '#9b917d' : W.pine, R, true); B.rod(m, e, 0.04, 0.033, old ? '#9b917d' : W.pine, R, true);
    for (const q of [1, -1]) { const x = q * F.half(uOf(F, z)); if (!lod) for (const o of [-0.03, 0.03]) B.geo(TORUS(0.055, 0.013, 4, 8), ROPE, B.at(x, y, z + o * 0.2, 0, Math.PI / 2 + o * 6, 0)); else B.box(0.09, 0.11, 0.1, ROPE, x, y - 0.01, z); }
    if (!(old && i)) for (const o of [-0.13, 0.13]) { B.rod(V(fx + o * 0.4, fy + 0.08, z + o), V(fx - o * 0.2, y + 0.02, z - o * 0.4), 0.014, 0.014, old ? '#8a806c' : W.oak, lod ? 3 : 4); } if (!lod) { B.geo(TORUS(0.055, 0.013, 4, 8), ROPE, B.at(fx, y - 0.03, z, 0, Math.PI / 2, 0)); } }
  if (!old) { const y = at(0) * 0.68 + 0.03, a = V(0.06, y, 1.05), b = V(-0.05, y + 0.01, -0.75); B.rod(a, b, 0.016, 0.016, W.ash, lod ? 3 : 5); for (const h of [0.012, -0.012]) B.quad(V(b.x - 0.02, y + 0.01 + h, b.z), V(b.x + 0.03, y + 0.01 + h, b.z), V(b.x + 0.09, y + h, b.z - 0.42), V(b.x - 0.09, y + h, b.z - 0.42), W.ash, V(0, h, 0), V(0, h, 0), V(0, h, 0), V(0, h, 0)); if (!lod) B.geo(CYL(0.05, 0.09, 0.1, 8, true), '#b98d52', B.at(0.08, 0.06, 0.6)); }
}
/** The regatta's committee launch: a white hull with a varnished sheer strake, a cuddy forward, benches round an open cockpit under a striped awning, a flagstaff amidships. */
function* committeeLaunch(B, L, kind, look, lod) {
  const F = FORMS.launch, C = { hull: '#f3efe4', sheer: W.varnish, bottom: '#2f5d74', boot: '#c8402c', rub: W.oak, transom: lod < 2 ? W.varnish : null }, U = yield* loftSteps(B, F, C, lod), dk = (u) => F.sheer(u) - F.deck, Y = (z) => F.sheer(uOf(F, z)); yield;
  band(B, F, U, (u) => F.sheer(u) - (F.sheer(u) - F.boot) / F.strakes, 0.05, 0.03, BRASS); capRail(B, F, U, 0.08, 0.03, W.varnish);
  const cz0 = -2.95, cz1 = 0.35, fl = 0.14, cx = (z, y = fl) => inX(F, uOf(F, z), y, 0.24); yield;
  floorAt(B, F, U, 0.5 + cz1 / 7, 0.98, dk, W.deck, 0.8, 0.03); floorAt(B, F, U, 0, 0.5 + cz0 / 7, dk, W.deck, 0.8, 0.03);
  const zs = lod === 2 ? [cz0, cz1] : [cz0, -2.3, -1.6, -0.9, -0.2, cz1]; for (let i = 0; i + 1 < zs.length; i++) for (const s of [1, -1]) { const a = zs[i], b = zs[i + 1], e = (z) => skin(F, uOf(F, z), dk(uOf(F, z)), 1).x - 0.03, c = (z) => cx(z, 0.6); const n = V(-s, 0, 0);
    B.quad(V(s * e(a), dk(uOf(F, a)), a), V(s * e(b), dk(uOf(F, b)), b), V(s * c(b), dk(uOf(F, b)), b), V(s * c(a), dk(uOf(F, a)), a), W.deck, UP, UP, UP, UP, 0.8); B.quad(V(s * c(a), fl, a), V(s * c(b), fl, b), V(s * c(b), Y(b) + 0.1, b), V(s * c(a), Y(a) + 0.1, a), W.varnish, n, n, n, n); B.quad(V(s * (c(a) + 0.03), Y(a) - 0.06, a), V(s * (c(b) + 0.03), Y(b) - 0.06, b), V(s * (c(b) + 0.03), Y(b) + 0.1, b), V(s * (c(a) + 0.03), Y(a) + 0.1, a), W.varnish, V(s, 0, 0), V(s, 0, 0), V(s, 0, 0), V(s, 0, 0)); B.quad(V(s * c(a), Y(a) + 0.1, a), V(s * c(b), Y(b) + 0.1, b), V(s * (c(b) + 0.03), Y(b) + 0.1, b), V(s * (c(a) + 0.03), Y(a) + 0.1, a), W.varnish, UP, UP, UP, UP);
    B.quad(V(s * c(a), fl + 0.36, a), V(s * c(b), fl + 0.36, b), V(s * (c(b) - 0.34), fl + 0.36, b), V(s * (c(a) - 0.34), fl + 0.36, a), '#2f5d8a', UP, UP, UP, UP, 0.04); B.quad(V(s * (c(a) - 0.34), fl, a), V(s * (c(b) - 0.34), fl, b), V(s * (c(b) - 0.34), fl + 0.36, b), V(s * (c(a) - 0.34), fl + 0.36, a), CREAM, n, n, n, n, 0.08); B.quad(V(c(a), fl, a), V(c(b), fl, b), V(0, fl, b), V(0, fl, a), W.deck, UP, UP, UP, UP, 0.8); B.quad(V(-c(a), fl, a), V(-c(b), fl, b), V(0, fl, b), V(0, fl, a), W.deck, UP, UP, UP, UP, 0.8); } 
  for (const [z, n] of [[cz0, V(0, 0, 1)], [cz1, V(0, 0, -1)]]) B.quad(V(cx(z, 0.6), fl, z), V(-cx(z, 0.6), fl, z), V(-cx(z, 0.6), Y(z) + 0.1, z), V(cx(z, 0.6), Y(z) + 0.1, z), W.varnish, n, n, n, n); yield;
  // the cuddy: a low house with three lights a side; its companion doors, a compass box and the wheel on its after side
  const y0 = Y(1.2) - 0.06, H = { z0: cz1, z1: 1.95, w0: 0.72, w1: 0.62, y0, y1: y0 + 0.62 }; if (lod < 2) { const q = (z, s, k) => V(s * lerp(H.w0, H.w1, k), lerp(H.y0, H.y1, k), z === 1 ? H.z1 - 0.18 * k : H.z0); for (const s of [1, -1]) { const n = V(s, 0.16, 0).normalize(); B.quad(q(0, s, 0), q(1, s, 0), q(1, s, 1), q(0, s, 1), WHITE, n, n, n, n, 0.08); for (let i = 0; i < 3; i++) { const a = 0.14 + i * 0.27, P = (t, k, o) => q(0, s, k).lerp(q(1, s, k), t).addScaledVector(n, o); B.quad(P(a, 0.36, 0.004), P(a + 0.19, 0.36, 0.004), P(a + 0.19, 0.76, 0.004), P(a, 0.76, 0.004), '#2c4654', n, n, n, n, 0.2); if (L) L.quad(P(a, 0.36, 0.012), P(a + 0.19, 0.36, 0.012), P(a + 0.19, 0.76, 0.012), P(a, 0.76, 0.012), '#ffc878', n, n, n, n); if (!lod) { for (const [a0, a1, k0, k1] of [[a - 0.015, a + 0.205, 0.76, 0.81], [a - 0.015, a + 0.205, 0.31, 0.36], [a - 0.015, a, 0.36, 0.76], [a + 0.19, a + 0.205, 0.36, 0.76]]) B.quad(P(a0, k0, 0.014), P(a1, k0, 0.014), P(a1, k1, 0.014), P(a0, k1, 0.014), BRASS, n, n, n, n); B.quad(P(a + 0.04, 0.4, 0.007), P(a + 0.06, 0.4, 0.007), P(a + 0.1, 0.73, 0.007), P(a + 0.08, 0.73, 0.007), '#cfe4ea', n, n, n, n, 0.2); } } }
      const f = V(0, 0.28, 1).normalize(), b = V(0, 0, -1); B.quad(q(1, 1, 0), q(1, -1, 0), q(1, -1, 1), q(1, 1, 1), WHITE, f, f, f, f, 0.08); B.quad(V(H.w0, fl, H.z0 - 0.004), V(-H.w0, fl, H.z0 - 0.004), V(-H.w1, H.y1, H.z0 - 0.004), V(H.w1, H.y1, H.z0 - 0.004), W.varnish, b, b, b, b, 0.02); roofOn(B, H.z0 - 0.08, H.z1 - 0.1, H.w1 + 0.06, H.y1 - 0.03, 0.09, { roof: '#d9cba4', trim: W.varnish, lining: CREAM }, lod);
      if (!lod) { B.box(0.44, 0.7, 0.03, W.oak, -0.2, fl + 0.4, H.z0 - 0.03); B.box(0.18, 0.5, 0.02, W.varnish, -0.31, fl + 0.4, H.z0 - 0.05); B.box(0.18, 0.5, 0.02, W.varnish, -0.09, fl + 0.4, H.z0 - 0.05); const c = V(0.34, fl + 0.72, H.z0 - 0.16); B.rod(V(0.34, c.y, H.z0), c.clone(), 0.02, 0.02, BRASS, 6); B.geo(TORUS(0.18, 0.015, 6, 16), W.varnish, B.at(c.x, c.y, c.z)); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; B.rod(c.clone(), c.clone().add(V(Math.cos(a) * 0.235, Math.sin(a) * 0.235, 0)), 0.012, 0.01, W.varnish, 5); } B.geo(CYL(0.06, 0.05, 0.08, 9), BRASS, B.at(0.34, H.y1 + 0.13, H.z0 + 0.12)); } } else B.box(1.4, 0.6, 1.6, WHITE, 0, y0 + 0.3, 1.1); yield;
  // the awning on its brass stanchions, striped, its valance scalloped
  { const y = Y(-1.3) + 1.45, a0 = -2.8, a1 = 0.1, w = 0.98, n = lod === 2 ? 1 : 8, blue = '#2f5d8a', m = lod ? 2 : 5, X = (j) => -w + 2 * w * j / m, h = (x) => y + 0.16 * (1 - (x / w) ** 2), nn = (x) => V(0.32 * x / (w * w), 1, 0).normalize();
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const A = lerp(a0, a1, i / n), D = lerp(a0, a1, (i + 1) / n), p = X(j), q = X(j + 1), c = i % 2 ? WHITE : blue; B.quad(V(p, h(p), A), V(p, h(p), D), V(q, h(q), D), V(q, h(q), A), c, nn(p), nn(p), nn(q), nn(q), 0.2); const d = (v) => v.negate(); if (!lod) B.quad(V(p, h(p) - 0.01, A), V(q, h(q) - 0.01, A), V(q, h(q) - 0.01, D), V(p, h(p) - 0.01, D), i % 2 ? '#d9d4c6' : '#2a4f74', d(nn(p)), d(nn(q)), d(nn(q)), d(nn(p)), 0.2); }
    if (lod < 2) for (const s of [1, -1]) for (let i = 0; i < n * 2; i++) { const A = lerp(a0, a1, i / n / 2), D = lerp(a0, a1, (i + 1) / n / 2), c = (i >> 1) % 2 ? WHITE : blue, M = (A + D) / 2, o = V(s, 0, 0); B.quad(V(s * w, y, A), V(s * w, y, D), V(s * w * 1.005, y - 0.11, D), V(s * w * 1.005, y - 0.11, A), c, o, o, o, o, 0.2); B.tri(V(s * w * 1.005, y - 0.11, A), V(s * w * 1.005, y - 0.11, D), V(s * w * 1.006, y - 0.17, M), c, o, o, o, 0.2); }
    for (const z of [a0 + 0.05, (a0 + a1) / 2, a1 - 0.05]) for (const s of [1, -1]) B.rod(V(s * (cx(z, 0.6) + 0.02), Y(z) + 0.08, z), V(s * (w - 0.03), y, z), 0.018, 0.018, BRASS, lod ? 3 : 6); } yield;
  // the flagstaff (the flags are regatta.js's own, at z 0.8), with its crosstree and halyards; the starting gun and the shapes' locker
  { const z = 0.8, b = V(0, H.y1, z), t = V(0, 7.25, z); B.rod(b, t, 0.075, 0.036, W.spar, lod ? 4 : 8); B.rod(V(-0.55, 5.0, z - 0.03), V(0.55, 5.0, z - 0.03), 0.024, 0.024, W.spar, lod ? 3 : 5); B.geo(BALL(0.07, 7, 5), BRASS, B.at(0, 7.3, z)); for (const s of [1, -1]) { B.rod(V(0, 6.6, z), V(s * 0.52, 5.0, z - 0.03), 0.007, 0.007, TARRED, 3); B.rod(V(s * 0.52, 5.0, z - 0.03), skin(F, uOf(F, 0.55), Y(0.55), s, 0), 0.007, 0.007, TARRED, 3); if (!lod) B.rod(V(s * 0.06, 7.05, z), V(s * 0.12, H.y1 + 0.3, z), 0.005, 0.005, ROPE, 3); } B.rod(V(0, 6.8, z), V(0, Y(3.35) + 0.04, 3.36), 0.007, 0.007, TARRED, 3); B.rod(V(0, 6.8, z), V(0, Y(-3.3) + 0.04, -3.4), 0.007, 0.007, TARRED, 3); if (!lod) { block(B, V(0.07, 7.02, z), 0.7); cleat(B, 0.08, H.y1 + 0.32, z, 0, 0.7, null); } }
  if (lod < 2) { const z = 2.5, y = Y(z); B.box(0.1, 0.24, 0.1, W.oak, 0, y + 0.1, z); B.rod(V(-0.16, y + 0.17, z), V(0.16, y + 0.17, z), 0.022, 0.022, W.oak, 6, true); mooring(B, F, V(0.03, y + 0.2, z), MOOR.launch, lod, ORANGE); for (const [z2, c] of [[1.5, WHITE], [-0.4, '#3a78a8'], [-2.0, WHITE]]) for (const s of [1, -1]) fender(B, F, uOf(F, z2), s, c, lod, 0.3); }
  if (!lod) { const g = V(0.38, Y(2.0) + 0.14, 2.1); B.rod(g, g.clone().add(V(0.28, 0.07, 0.3)), 0.055, 0.042, BRASS, 9, true); for (const e of [-1, 1]) B.geo(CYL(0.06, 0.06, 0.03, 9), W.oak, B.at(g.x + 0.07 * e, g.y - 0.07, g.z + 0.04, 0, 0.75, Math.PI / 2)); coil(B, -0.36, Y(2.3) - 0.03, 2.3, 0.14); for (const s of [1, -1]) { cleat(B, s * 0.62, Y(-3.2) + 0.03, -3.2, 0, 0.9, ROPE); cleat(B, s * 0.5, Y(2.8) + 0.03, 2.75, s * -0.4, 0.9); } B.rod(V(0, Y(-3.4), -3.42), V(0, Y(-3.4) + 1.15, -3.72), 0.02, 0.014, W.spar, 6); B.geo(BALL(0.028, 6, 5), BRASS, B.at(0, Y(-3.4) + 1.17, -3.725)); { const p = V(0, Y(-3.4) + 1.1, -3.71), q = V(0, Y(-3.4) + 0.68, -3.61); B.quad(p, V(0.1, p.y - 0.12, p.z - 0.5), V(0.08, q.y - 0.16, q.z - 0.5), q, '#2a8fa8', null, null, null, null, 0.2); } B.box(0.5, 0.3, 0.3, W.varnish, 0, fl + 0.15, -0.7); coil(B, 0, fl, -1.7, 0.16); B.geo(TORUS(0.2, 0.05, 7, 16), WHITE, B.at(0.0, Y(-2.9) + 0.18, -2.88, 0.25, 0, 0)); }
  if (L) { L.geo(BALL(0.06, 7, 5), '#ffd890', L.at(0, 7.42, 0.8)); for (const s of [1, -1]) L.geo(BALL(0.04, 6, 5), s > 0 ? '#ff5a3c' : '#4fe08a', L.at(s * 0.64, H.y1 + 0.08, 1.7)); }
}
export const MAKE = { crabber: harbourBoat, netter: harbourBoat, punt: openBoat, gig: openBoat, faering: openBoat, canoe: outriggerCanoe, launch: committeeLaunch };

/** What tradeboats.js builds the ketch and the tug from. */
export const KIT = { V, lerp, clamp, plan, uOf, skin, loft, loftSteps, band, capRail, floorAt, inside, inX, wheelhouse, roofOn, rope, line, coil, cleat, block, anchor, fender, shade, TORUS, CYL, BALL, W, ROPE, ROPE2, TARRED, IRON, STEEL, BRASS, TYRE, WHITE, CREAM, RED, ORANGE, UP };

// ───────────────────────── out ─────────────────────────
let MAT = null, LIT = null;
/** The ship builder's hull material for every such boat, worn as a working boat is. */
export function craftMaterial() { if (!MAT) { MAT = smallHullMaterial(); MAT.name = 'npc-boat'; const p = MAT.userData.patina; p.value.x = 0.3; p.value.y = 0.5; for (const f of MAT.userData.foot) f.w = 0; } return MAT; }
/** Lit panes and lamps: drawn only after dark. */
export function litMaterial() { if (!LIT) { LIT = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }); LIT.name = 'npc-boat-lit'; } return LIT; }
export function setLit(night) { const m = litMaterial(); m.opacity = 0.94 * clamp(night * 1.4, 0, 1); m.color.setScalar(0.5 + 0.75 * night); return night > 0.02; }
/** The boat a part at a time: { geo, lit }. lod 0 near, 1 middle, 2 far. */
export function* craftSteps(kind, look, lod = 0) {
  const B = makeBatch(), L = lod === 0 && /^(crabber|netter|launch|tug)$/.test(kind) ? makeBatch() : null; yield* MAKE[kind](B, L, kind, look, lod);
  const m = B.mesh(null), geo = m.geometry; let lit = null; if (L) { lit = L.mesh(null).geometry; lit.deleteAttribute('aDeck'); } geo.computeBoundingSphere(); return { geo, lit, tris: B.triangles };
}
export function craftGeo(kind, look, lod = 0) { const g = craftSteps(kind, look, lod); let r; do r = g.next(); while (!r.done); return r.value; }
/** What stands in the water of her: for hullcontact.js, and the place of her lamp. */
export function craftSize(kind) { const F = FORMS[kind]; return { len: F.len, beam: F.beam, z0: -F.len / 2, z1: F.len / 2, half: (z) => F.half(uOf(F, z)), lamp: kind === 'launch' ? [7.42, 0.8] : [F.sheer(0.6) - F.deck + 2.0, 1.2], moor: F.len / 2 + (MOOR[kind] || 1) }; }
/** Her stations for the sea (ocean.hulls.add({ profile })): no water inside her, foam along her sides, and she is solid. */
export function craftProfile(kind) { const F = FORMS[kind], n = HULL_MASK_N, data = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const u = i / (n - 1); data[i * 4] = F.half(u); data[i * 4 + 1] = F.sheer(u); data[i * 4 + 2] = F.keel(u); data[i * 4 + 3] = F.pow(u); } return { z0: -F.len / 2, z1: F.len / 2, data }; }
/** Its corners put so that each triangle faces the way its normals do (a mesh of one's own brings them; a town's works them out from the corners). */
function faces(geo, each) { const p = geo.attributes.position.array, n = geo.attributes.normal.array, a = V(0, 0, 0), b = V(0, 0, 0); for (let i = 0; i < p.length; i += 9) { a.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]); b.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]); a.cross(b); const f = a.x * (n[i] + n[i + 3] + n[i + 6]) + a.y * (n[i + 1] + n[i + 4] + n[i + 7]) + a.z * (n[i + 2] + n[i + 5] + n[i + 8]) < 0; each(i, f ? i + 6 : i + 3, f ? i + 3 : i + 6); } }
/** She is drawn in a town's own mesh: her triangles in the frame of the Poly P (town-kit.js). */
export function stampPoly(P, geo) { const p = geo.attributes.position.array, c = geo.attributes.color.array, j = P.jit, q = (i) => [p[i], p[i + 1], p[i + 2]]; P.jit = 0; faces(geo, (i, k, l) => P.tri(q(i), q(k), q(l), [c[i], c[i + 1], c[i + 2]])); P.jit = j; }
/** The same into a shore.js Builder through the matrix m (not a mirroring one). */
export function stampBuilder(b, geo, m) { const p = geo.attributes.position.array, c = geo.attributes.color.array, v = V(0, 0, 0); faces(geo, (...T) => { for (const i of T) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); b.pos.push(v.x, v.y, v.z); b.col.push(c[T[0]], c[T[0] + 1], c[T[0] + 2]); b.sway.push(0); } }); }
/** The same into a poi-props.js Batch (position, normal, colour and index lists), k times her size. */
export function stampBatch(b, geo, y = 0, k = 1) { const p = geo.attributes.position.array, n = geo.attributes.normal.array, c = geo.attributes.color.array; faces(geo, (...T) => { for (const i of T) { b.idx.push(b.pos.length / 3); b.pos.push(p[i] * k, p[i + 1] * k + y, p[i + 2] * k); b.nor.push(n[i], n[i + 1], n[i + 2]); b.col.push(c[T[0]], c[T[0] + 1], c[T[0] + 2]); } }); }
/** A boat in a Builder at (x, y, z) heading ry, pitched and rolled: craftIn(b, kind, look, lod, x, y, z, ry, pitch, roll, sx, sy, sz). */
export function craftIn(...o) { const g = craftInSteps(...o); while (!g.next().done); }
export function* craftInSteps(b, kind, look, lod, x, y, z, ry, pitch = 0, roll = 0, sx = 1, sy = 1, sz = 1) { const made = yield* craftSteps(kind, { ashore: true, ...look }, lod); yield; stampBuilder(b, made.geo, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, ry, roll, 'YXZ')), V(sx, sy, sz))); }
// ───────────────────────── drawn up ashore ─────────────────────────
/** A boat ashore at the Poly P's frame. Where the kit keeps a list for them (P.craft) she is noted there and drawn with the others in the hull's own material
 *  (ashoreSteps); elsewhere she goes into the kit's one colour mesh. hull: '#rrggbb', or the kit's own linear colour. */
export function craftAt(...a) { const g = craftAtSteps(...a); while (!g.next().done); }
/** The same a part at a time. */
export function* craftAtSteps(P, kind, hull, seed, o = {}) {
  const look = { hull: Array.isArray(hull) ? '#' + new THREE.Color().setRGB(...hull).getHexString() : hull, trim: o.trim, seed, bare: !!o.bare, ashore: true };
  if (P.craft) P.craft.push({ kind, look, m: P.m.clone() }); else { const made = yield* craftSteps(kind, look, 1); yield; stampPoly(P, made.geo); }
}
let HOME = null;
/** The hull material for many boats in one mesh: each corner brings its place in its own boat (aHome), which the planking and the wear go by. */
function ashoreMaterial() {
  if (HOME) return HOME; const m = smallHullMaterial(), f = m.onBeforeCompile; m.name = 'npc-boats-ashore'; m.userData.patina.value.x = 0.6; m.userData.patina.value.y = 0.6; for (const v of m.userData.foot) v.w = 0;
  m.onBeforeCompile = function (sh, r) { f.call(this, sh, r); sh.vertexShader = sh.vertexShader.replace('attribute float aDeck;', 'attribute float aDeck;\nattribute vec3 aHome;').replace('vDeck = vec4(position, aDeck);', 'vDeck = vec4(aHome, aDeck);'); };
  m.customProgramCacheKey = () => 'ship-hull-ashore'; return (HOME = m);
}
/** All the boats of `list` ({ kind, look, m }) in one mesh about the point at, one draw: each drawn in full within `near` m of the eye and more plainly beyond (update). */
export function* ashoreSteps(list, at, near = 20) {
  const parts = []; let n = 0; const q = V(0, 0, 0), N3 = new THREE.Matrix3();
  for (const s of list) { const c = q.setFromMatrixPosition(s.m).clone(), e = { x: c.x, y: c.y, z: c.z, m: s.m, lod: 1, from: [0, 0], count: [0, 0], geo: [] }; for (const l of [1, 0]) { const g = (yield* craftSteps(s.kind, s.look, l)).geo; e.geo[l] = g; e.count[l] = g.attributes.position.count; yield; } for (const l of [0, 1]) { e.from[l] = n; n += e.count[l]; } parts.push(e); }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), home = new Float32Array(n * 3), dk = new Float32Array(n), idx = new Uint32Array(parts.reduce((a, e) => a + e.count[0], 0));
  const lay = (A, m, o, a, b) => { for (let i = a; i < b; i++) { q.fromBufferAttribute(A.position, i).applyMatrix4(m); pos[(o + i) * 3] = q.x - at.x; pos[(o + i) * 3 + 1] = q.y - at.y; pos[(o + i) * 3 + 2] = q.z - at.z; q.fromBufferAttribute(A.normal, i).applyMatrix3(N3).normalize(); q.toArray(nor, (o + i) * 3); } };
  for (const e of parts) { N3.getNormalMatrix(e.m); for (const l of [0, 1]) { const A = e.geo[l].attributes, o = e.from[l]; for (let i = 0; i < e.count[l]; i += 1500) { lay(A, e.m, o, i, Math.min(e.count[l], i + 1500)); if (i) yield; } yield; home.set(A.position.array, o * 3); col.set(A.color.array, o * 3); dk.set(A.aDeck.array, o); e.geo[l].dispose(); yield; } e.geo = null; }
  const g = new THREE.BufferGeometry(), B = (a, k) => new THREE.BufferAttribute(a, k); g.setAttribute('position', B(pos, 3)); g.setAttribute('normal', B(nor, 3)); g.setAttribute('color', B(col, 3)); g.setAttribute('aHome', B(home, 3)); g.setAttribute('aDeck', B(dk, 1)); g.setIndex(B(idx, 1)); yield; g.computeBoundingSphere(); yield;
  const mesh = new THREE.Mesh(g, ashoreMaterial()); mesh.name = 'boats-ashore'; mesh.position.set(at.x, at.y, at.z); mesh.receiveShadow = true; mesh.castShadow = false;
  const write = () => { let k = 0; for (const e of parts) { const o = e.from[e.lod]; for (let i = 0; i < e.count[e.lod]; i++) idx[k++] = o + i; } g.setDrawRange(0, k); g.index.clearUpdateRanges(); g.index.addUpdateRange(0, k); g.index.needsUpdate = true; }; write();
  return { mesh, parts, update(eye) { let ch = false; for (const e of parts) { const d = Math.hypot(eye.x - e.x, eye.y - e.y, eye.z - e.z), l = d < near * (e.lod ? 1 : 1.1) ? 0 : 1; if (l !== e.lod) { e.lod = l; ch = true; } } if (ch) write(); return ch; }, dispose() { g.dispose(); } };
}
