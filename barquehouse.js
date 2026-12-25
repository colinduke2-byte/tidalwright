// Tidewright: the four-masted barque's joinery: her chart house on the poop and the long midship house (built up from deckhouse.js's plain walls and
// roof), her hatches under their tarpaulins, the panelled breaks of her poop and fo'c'sle head, her ship's bell, the boats on their skids, and the
// companion stair down to her saloon (cabins.js).
//
// What is seen from far off (walls, roofs, the flat of a door or a window) goes into the hull's batch B; everything with an edge you can only see from her
// own deck goes into the details' batch D, which is not drawn beyond about 60 m. Panes and lamps go to the glass list, lit with the ship's other lights.
// No mesh and no draw call of its own. Boat frame: +z forward, +x to port, y up, m. The houses' boxes (G.houses) are what they were.
import * as THREE from 'three';

const WHITE = '#fef7eb', TEAK = '#8a5a2e', DARKTEAK = '#6c4f31', TARP = '#8f8a72', IRON = '#2d2b29', BUFF = '#eadcb8', BRONZE = '#b17b3d';   // (TEAK is not C.trim: the hatch colour the player buys goes on that, boatlooks.js)
const lerp = (a, b, t) => a + (b - a) * t;
const X = new THREE.Vector3(), Y = new THREE.Vector3(), N = new THREE.Vector3();

// ── a wall as a face to work on: P(u, v, o) is the point u along it, v up (boat y), o out of it ──
function sideFace(h, sx, K) {
  const top = K.deckHeight((h.z0 + h.z1) / 2) + h.h, tw = top + 0.012, wt = h.w * 0.89, V = K.V;
  const xAt = (y, z) => { const yb = K.deckHeight(z) - 0.02; return lerp(h.w, wt, (y - yb) / (tw - yb)); };
  const lean = Math.atan((h.w - wt) / (tw - K.deckHeight((h.z0 + h.z1) / 2) + 0.02));
  return { side: sx, top, lean, P: (u, v, o) => V(sx * (xAt(v, u) + o), v, u), n: V(sx, 0.12, 0).normalize(),
    pane: (glass, u, v, w, hh, o = 0.012) => glass.push([sx * (xAt(v, u) + o), v, u, 6, sx * lean, w, hh]) };
}
function endFace(h, fore, K) {
  const V = K.V, top = K.deckHeight((h.z0 + h.z1) / 2) + h.h, tw = top + 0.012, z = fore ? h.z1 : h.z0, yb = K.deckHeight(z) - 0.02, rk = fore ? 0.12 / (tw - yb) : 0, d = fore ? 1 : -1;
  return { top, lean: Math.atan(rk), P: (u, v, o) => V(u, v, z - rk * (v - yb) + d * o), n: V(0, fore ? 0.07 : 0, d).normalize(),
    pane: (glass, u, v, w, hh, o = 0.012) => glass.push([u, v, z - rk * (v - yb) + d * o, 7, -Math.atan(rk), w, hh]) };
}
// A raised piece on a face: u0..u1 by v0..v1, its front o out of the wall, its edges bevelled in by e all round (0: square). 10 triangles; skip: the edges nobody sees (0 foot, 1 far, 2 head, 3 near).
function slab(B, F, u0, u1, v0, v1, o, col, e = 0.006, from = -0.012, skip = '') {
  if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return;
  const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const a = q.map(([u, v]) => F.P(u, v, from)), b = q.map(([u, v], i) => F.P(u + c[i][0] * e, v + c[i][1] * e, o)), n = F.n;
  B.quad(b[0], b[1], b[2], b[3], col, n, n, n, n);
  for (let i = 0; i < 4; i++) { if (skip.includes(i)) continue; const j = (i + 1) % 4; X.subVectors(a[j], a[i]); Y.subVectors(b[i], a[i]); N.crossVectors(X, Y).normalize();
    Y.addVectors(b[0], b[2]).multiplyScalar(-0.5).add(a[i]).add(X.multiplyScalar(0.5)); if (N.dot(Y) < 0) N.negate(); const m = N.clone(); B.quad(a[i], a[j], b[j], b[i], col, m, m, m, m); }
}
const flat = (B, F, u0, u1, v0, v1, o, col) => B.quad(F.P(u0, v0, o), F.P(u1, v0, o), F.P(u1, v1, o), F.P(u0, v1, o), col, F.n, F.n, F.n, F.n);
// A panel fielded into a frame: a bead round it, the ground sunk, the field raised with a wide bevel.
function panel(D, F, u0, u1, v0, v1, col, bead, o = 0.014) {
  if (bead) for (let q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], c = [[1, 1], [-1, 1], [-1, -1], [1, -1]], i = 0; i < 4; i++) {   // (the bead: mitred at the corners, its outer face square to the wall)
    const j = (i + 1) % 4, at = (k, t, d) => F.P(q[k][0] + c[k][0] * t, q[k][1] + c[k][1] * t, d), m = F.n.clone().addScaledVector(Y.subVectors(F.P(...q[(i + 2) % 4], 0), F.P(...q[j], 0)).normalize(), 0.9).normalize(), w = F.n.clone().addScaledVector(Y, -0.6).normalize();
    D.quad(at(i, 0, 0.001), at(j, 0, 0.001), at(j, 0.01, o), at(i, 0.01, o), bead, w, w, w, w); D.quad(at(i, 0.01, o), at(j, 0.01, o), at(j, 0.026, 0.001), at(i, 0.026, 0.001), bead, m, m, m, m); }
  const g = bead ? 0.045 : 0.03; slab(D, F, u0 + g, u1 - g, v0 + g, v1 - g, o * 0.9, col, Math.min(0.03, (u1 - u0) * 0.1), 0.001);
}
// A window: glass at the wall, set deep in a moulded casing, a sill with a drip, a head, the sash bars.
function sash(B, D, F, glass, u, v, w, h, K, bars = [1, 1]) {
  const f = 0.055, a = u - w / 2, b = u + w / 2, c = v - h / 2, d = v + h / 2;
  flat(B, F, a - f, b + f, c - f, d + f, 0.005, TEAK);
  F.pane(glass, u, v, w, h, 0.007);
  slab(D, F, a - f, a, c - 0.01, d + 0.01, 0.042, TEAK, 0.01, -0.012, '02'); slab(D, F, b, b + f, c - 0.01, d + 0.01, 0.042, TEAK, 0.01, -0.012, '02');
  slab(D, F, a - f - 0.02, b + f + 0.02, d, d + f + 0.012, 0.055, TEAK, 0.01);
  slab(D, F, a - f - 0.03, b + f + 0.03, c - 0.05, c, 0.075, TEAK, 0.012);
  for (let k = 1; k <= bars[0]; k++) { const x = lerp(a, b, k / (bars[0] + 1)); slab(D, F, x - 0.011, x + 0.011, c, d, 0.026, TEAK, 0.004, 0.01, '02'); }
  for (let k = 1; k <= bars[1]; k++) { const y = lerp(c, d, k / (bars[1] + 1)); slab(D, F, a, b, y - 0.011, y + 0.011, 0.024, TEAK, 0.004, 0.01, '13'); }
}
// A panelled door in its casing: two panels below, a light with a bar over them, brass knob, kicking plate and hinges, a sill in brass.
function door(B, D, F, glass, u, v0, w, h, K, light = true) {
  const { C } = K, a = u - w / 2, b = u + w / 2, v1 = v0 + h, f = 0.075;
  flat(B, F, a - f, b + f, v0 - 0.02, v1 + f, 0.005, TEAK); flat(B, F, a, b, v0, v1, 0.009, DARKTEAK);
  slab(D, F, a - f, a, v0 - 0.02, v1 + 0.01, 0.05, TEAK, 0.012, -0.012, '02'); slab(D, F, b, b + f, v0 - 0.02, v1 + 0.01, 0.05, TEAK, 0.012, -0.012, '02');
  slab(D, F, a - f, b + f, v1, v1 + f, 0.05, TEAK, 0.012);
  slab(D, F, a - f, b + f, v0 - 0.045, v0, 0.055, C.brass, 0.008);                                                          // the sill
  const s = 0.07, m = v0 + h * 0.5, o = 0.024;                                                                             // stiles and rails of the leaf
  for (const [p, q, r, t] of [[a, a + s, v0, v1], [b - s, b, v0, v1], [a + s, b - s, v0, v0 + 0.16], [a + s, b - s, m - 0.05, m + 0.05], [a + s, b - s, v1 - s, v1]]) slab(D, F, p, q, r, t, o, TEAK, 0.008, 0.005, q - p < t - r ? '02' : '13');
  for (const k of [0, 1]) { const p = lerp(a + s, b - s, k / 2) + (k ? 0.012 : 0), q = lerp(a + s, b - s, (k + 1) / 2) - (k ? 0 : 0.012); slab(D, F, p + 0.012, q - 0.012, v0 + 0.175, m - 0.065, 0.02, TEAK, 0.018, 0.008); }
  slab(D, F, u - 0.012, u + 0.012, v0 + 0.16, m - 0.05, o, TEAK, 0.004, 0.005, '02');
  if (light) { F.pane(glass, u, (m + 0.05 + v1 - s) / 2, w - 2 * s, v1 - s - m - 0.05, 0.007); slab(D, F, u - 0.01, u + 0.01, m + 0.05, v1 - s, 0.022, TEAK, 0.004, 0.01, '02'); }
  else slab(D, F, a + s + 0.012, b - s - 0.012, m + 0.062, v1 - s - 0.012, 0.02, TEAK, 0.02, 0.008);
  slab(D, F, a + 0.012, b - 0.012, v0 + 0.012, v0 + 0.13, 0.0265, C.brass, 0, 0.02, '0123');                                       // the kicking plate
  for (const y of [v0 + 0.25, v1 - 0.22]) slab(D, F, a - 0.02, a + 0.035, y - 0.045, y + 0.045, 0.032, C.brass, 0, 0.02, '0123');   // hinges
  const k = F.P(b - 0.036, m + 0.0, 0.05); D.geo(new THREE.SphereGeometry(0.028, 6, 4), C.brass, D.at(k.x, k.y, k.z));
}
// A brass lamp on a bracket, its glass on the ship's lights.
function lamp(D, F, glass, u, v, K, o = 0.1) {
  const { C } = K, w = F.P(u, v + 0.14, 0), p = F.P(u, v, o), t = K.V(p.x, v + 0.16, p.z);
  slab(D, F, u - 0.035, u + 0.035, v - 0.06, v + 0.19, 0.02, C.brass, 0.008);
  D.rod(w, t, 0.011, 0.011, C.brass, 5); glass.push([p.x, v, p.z, 10]);
  D.geo(new THREE.CylinderGeometry(0.012, 0.075, 0.075, 8, 1), C.brass, D.at(p.x, v + 0.11, p.z)); D.geo(new THREE.CylinderGeometry(0.056, 0.045, 0.035, 8), C.brass, D.at(p.x, v - 0.09, p.z));
  for (let k = 0; k < 4; k++) { const a = (k + 0.5) * Math.PI / 2; D.rod(K.V(p.x + 0.055 * Math.sin(a), v - 0.08, p.z + 0.055 * Math.cos(a)), K.V(p.x + 0.055 * Math.sin(a), v + 0.08, p.z + 0.055 * Math.cos(a)), 0.005, 0.005, C.brass, 3); }
}
// The cornice under the eaves: a frieze, a bead under it, a crown moulding out to the roof's edge, and (dentils: their pitch) a row of blocks.
function cornice(D, F, u0, u1, K, dentil = 0) {
  const t = F.top;
  slab(D, F, u0, u1, t - 0.17, t - 0.035, 0.012, WHITE, 0, -0.012, '0123'); slab(D, F, u0, u1, t - 0.19, t - 0.17, 0.024, TEAK, 0.008, -0.012, '13');
  const a = [[0.012, t - 0.08], [0.03, t - 0.066], [0.036, t - 0.045], [0.062, t - 0.024]];                                 // its profile, from the wall out
  for (let k = 0; k < 3; k++) { const [o0, y0] = a[k], [o1, y1] = a[k + 1], n = F.n.clone(); n.y = k === 1 ? 0 : -0.8; n.normalize(); D.quad(F.P(u0, y0, o0), F.P(u1, y0, o0), F.P(u1, y1, o1), F.P(u0, y1, o1), TEAK, n, n, n, n); }
  if (dentil) for (let n = Math.round((u1 - u0) / dentil), k = 0; k < n; k++) { const u = lerp(u0, u1, (k + 0.5) / n); slab(D, F, u - 0.026, u + 0.026, t - 0.125, t - 0.08, 0.034, WHITE, 0.003, 0.01, '2'); }
}
// Corner posts: a square post with stopped chamfers over the joint of two walls.
function corners(D, h, K) {
  const { V } = K, wt = h.w * 0.89, top = K.deckHeight((h.z0 + h.z1) / 2) + h.h;
  for (const sx of [1, -1]) for (const [z, r] of [[h.z0, 0], [h.z1, 0.12]]) {
    const yb = K.deckHeight(z), a = V(sx * (h.w - 0.012), yb - 0.02, z + (r ? -0.012 : 0.012)), b = V(sx * (wt - 0.012), top - 0.04, z - r + (r ? -0.012 : 0.012));
    D.rod(a, b, 0.062, 0.062, TEAK, 8); 
  }
}
// A mushroom ventilator, and a cowl ventilator with its trumpet turned to face f (rad from ahead).
function mushroom(D, x, y, z, K, k = 1) {
  const c = K.C; D.geo(new THREE.CylinderGeometry(0.085 * k, 0.1 * k, 0.03, 10), TEAK, D.at(x, y + 0.012, z)); D.geo(new THREE.CylinderGeometry(0.052 * k, 0.052 * k, 0.12 * k, 8, 1, true), c.brass, D.at(x, y + 0.08 * k, z));
  D.geo(new THREE.SphereGeometry(0.115 * k, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2), c.brass, D.at(x, y + 0.13 * k, z, 0, 0, 0, 1, 0.55, 1)); D.geo(new THREE.CylinderGeometry(0.115 * k, 0.06 * k, 0.02, 10, 1, true), c.brass, D.at(x, y + 0.127 * k, z));
}
function cowl(D, x, y, z, f, K, h = 0.62, r = 0.105) {
  const { V, C } = K, s = Math.sin(f), c = Math.cos(f), PAINT = WHITE; D.geo(new THREE.CylinderGeometry(r + 0.045, r + 0.06, 0.05, 10), TEAK, D.at(x, y + 0.02, z));
  D.geo(new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.035, 10), C.brass, D.at(x, y + 0.2, z));
  // the bend: rings swept from upright to facing out, widening into the bell
  const rows = [[0, 0, 0, r], [0, h * 0.62, 0, r], [0.02, h * 0.8, 0.35, r * 1.04], [0.075, h * 0.93, 0.85, r * 1.15], [0.14, h * 0.985, 1.3, r * 1.45], [0.21, h, 1.52, r * 1.85]], S = 8;
  const ring = ([o, up, a, q]) => { const out = []; for (let k = 0; k <= S; k++) { const t = k / S * Math.PI * 2, e = q * Math.cos(t), l = q * Math.sin(t), fo = o + e * Math.cos(a), yy = up - e * Math.sin(a); out.push(V(x + s * fo + c * l, y + yy, z + c * fo - s * l)); } return out; };
  const R = rows.map(ring); for (let i = 1; i < R.length; i++) for (let k = 0; k < S; k++) { const m = R[i][k].clone().add(R[i - 1][k + 1]).multiplyScalar(0.5), q = rows[i], w = V(x + s * (rows[i - 1][0] + q[0]) / 2, y + (rows[i - 1][1] + q[1]) / 2, z + c * (rows[i - 1][0] + q[0]) / 2), n = m.sub(w).normalize(); D.quad(R[i - 1][k], R[i - 1][k + 1], R[i][k + 1], R[i][k], PAINT, n, n, n, n); }
  const L = rows[5], P = V(x + s * (L[0] - 0.012), y + L[1], z + c * (L[0] - 0.012)), inn = ring([L[0] - 0.03, L[1], L[2], L[3] * 0.96]), n = V(s, 0.05, c).normalize(), lip = ring([L[0] + 0.006, L[1], L[2], L[3] * 1.05]);
  for (let k = 0; k < S; k++) { D.tri(P, inn[k], inn[k + 1], '#a3372a', n, n, n); D.quad(R[5][k], R[5][k + 1], lip[k + 1], lip[k], C.brass, n, n, n, n); D.quad(lip[k], lip[k + 1], inn[k + 1], inn[k], '#a3372a', n, n, n, n); }   // (red inside, a brass lip)
}
// A rail along a roof's edge on turned brass feet: pts [x, y, z] on the roof.
function roofRail(D, pts, K, hgt = 0.11, col = TEAK) {
  const { V, C } = K, last = pts.length - 1;
  for (const [x, y, z] of pts) D.rod(V(x, y - 0.01, z), V(x, y + hgt, z), 0.022, 0.012, C.brass, 5);
  for (let i = 0; i < last; i += 2) { const [a, b, c] = pts[i], [x, y, z] = pts[Math.min(last, i + 2)]; D.rod(V(a, b + hgt, c), V(x, y + hgt, z), 0.02, 0.02, col, 6, i === 0 || i + 2 >= last); }
}
// A gabled skylight over z: a teak coaming, two pitched frames each of two panes, brass bars over them, hinges and the ridge.
function skylight(B, D, glass, y, z, K, hw = 0.33, hl = 0.36) {
  const { V, C } = K, t = 0.42, w = (hw - 0.012) / Math.cos(t), rise = hw * Math.tan(t), y1 = y + 0.13;
  B.box(2 * hw, 0.16, 2 * hl, TEAK, 0, y + 0.05, z); D.box(2 * hw + 0.05, 0.028, 2 * hl + 0.05, TEAK, 0, y1, z); D.box(2 * hw + 0.05, 0.03, 2 * hl + 0.05, TEAK, 0, y - 0.0, z);
  for (const s of [1, -1]) { const n = V(0, 0, s); B.tri(V(-hw, y1, z + s * hl), V(hw, y1, z + s * hl), V(0, y1 + rise, z + s * hl), TEAK, n, n, n); }
  for (const sx of [1, -1]) { const at = (q, o) => [sx * (hw - q * Math.cos(t) + o * Math.sin(t)), y1 + q * Math.sin(t) + o * Math.cos(t)], tilt = -sx * t;
    { const [px, py] = at(w / 2, -0.012); B.box(w, 0.016, 2 * hl, DARKTEAK, px, py, z, 0, 0, tilt); }
    for (const dz of [-hl / 2, hl / 2]) { const [px, py] = at(w / 2, 0.006); glass.push([px, py, z + dz, 14, tilt, w - 0.07, hl - 0.05]); }
    for (const [q, dz, ww, d] of [[0.02, 0, 0.045, 2 * hl + 0.02], [w - 0.02, 0, 0.045, 2 * hl + 0.02], [w / 2, hl - 0.015, w, 0.045], [w / 2, -hl + 0.015, w, 0.045], [w / 2, 0, w, 0.04]]) { const [px, py] = at(q, 0.012); D.box(ww, 0.024, d, TEAK, px, py, z + dz, 0, 0, tilt); }
    for (let k = 0; k < 6; k++) { const dz = lerp(-hl + 0.09, hl - 0.09, k / 5), a = at(0.03, 0.04), b = at(w - 0.02, 0.04); D.rod(V(a[0], a[1], z + dz), V(b[0], b[1], z + dz), 0.006, 0.006, C.brass, 3); }
    { const a = at(w * 0.32, 0.043), b = at(w * 0.68, 0.043); for (const q of [a, b]) D.rod(V(q[0], q[1], z - hl + 0.05), V(q[0], q[1], z + hl - 0.05), 0.005, 0.005, C.brass, 3); }
  }
  D.rod(V(0, y1 + rise + 0.03, z - hl - 0.03), V(0, y1 + rise + 0.03, z + hl + 0.03), 0.022, 0.022, TEAK, 6, true);
}

// ── the two houses ──
/** Everything over the plain walls and roof deckhouse.js has built (h.ship). i 0: the chart house, else the midship house. */
export function* dressBigHouseSteps(B, D, h, i, glass, G, K, due) {   // (one wall at a time: it yields wherever due() says the time is up)
  const { V, C } = K, dy = K.deckHeight, top = dy((h.z0 + h.z1) / 2) + h.h, wt = h.w * 0.89, chart = !!h.dog;
  B.tag('house' + i); D.tag('house' + i);
  const S = [1, -1].map((sx) => sideFace(h, sx, K)), aft = endFace(h, false, K), fore = endFace(h, true, K);
  const zf = h.z1 - 0.12, midY = top - (chart ? 0.93 : 1.0);       // the mid rail's top
  const wood = chart ? TEAK : C.cabin;
  // the lower part of a wall between u0 and u1 (panels n across), the rail over it
  const dado = (F, u0, u1, n, yb) => {
    flat(B, F, u0, u1, yb(u0), midY - 0.05, 0.003, wood);
    for (let k = 0; k < n; k++) { const a = lerp(u0, u1, k / n), b = lerp(u0, u1, (k + 1) / n), y0 = yb((a + b) / 2) + 0.07; if (chart) { panel(D, F, a + 0.05, b - 0.05, y0, midY - 0.1, TEAK, DARKTEAK, 0.018); } else panel(D, F, a + 0.03, b - 0.03, y0, midY - 0.08, BUFF, null, 0.022); }
    slab(D, F, u0, u1, midY - 0.05, midY, 0.03, TEAK, 0.01); slab(D, F, u0, u1, midY, midY + 0.018, 0.042, TEAK, 0.008);
  };
  const above = (F, u0, u1, v0 = midY + 0.05) => panel(D, F, u0, u1, v0, top - 0.22, BUFF, WHITE, 0.016);
  const base = (z) => dy(z) + 0.1;
  corners(D, h, K);
  if (chart) {
    const winY = midY + 0.36, wh = 0.46;
    for (const F of S) { if (due()) yield;
      dado(F, h.z0 + 0.06, h.z1 - 0.1, 4, base); cornice(D, F, h.z0 + 0.03, zf - 0.02, K, 0.24);
      for (const z of [h.z0 + 0.5, (h.z0 + zf) / 2 - 0.08, zf - 0.66]) sash(B, D, F, glass, z, winY, 0.6, wh, K);
    }
    if (due()) yield;
    dado(fore, -h.w + 0.09, h.w - 0.09, 4, () => base(h.z1)); cornice(D, fore, -wt + 0.03, wt - 0.03, K, 0.24);
    for (const x of [-0.86, 0, 0.86]) sash(B, D, fore, glass, x, winY, 0.6, wh, K);
    if (due()) yield;
    // the after face: her door, a panel each side of it (the life ring, the barometer and the chronometer hang there), two lamps, a hood over the door on carved brackets
    const v0 = dy(h.z0) + 0.1, dh = 1.6, w = 0.5;
    for (const s of [1, -1]) { const a = s > 0 ? 0.34 : -h.w + 0.09, b = s > 0 ? h.w - 0.09 : -0.34; dado(aft, a, b, 2, () => base(h.z0)); above(aft, s > 0 ? 0.66 : -wt + 0.06, s > 0 ? wt - 0.06 : -0.66); }
    cornice(D, aft, -wt + 0.03, wt - 0.03, K, 0);
    door(B, D, aft, glass, 0, v0, w, dh, K);
    for (const s of [1, -1]) lamp(D, aft, glass, s * 0.49, dy(h.z0) + 1.5, K);
    hood(B, D, h, V, K, top);
    D.box(0.62, 0.012, 0.34, DARKTEAK, 0, dy(h.z0 - 0.3) + 0.006, h.z0 - 0.24); for (let k = 0; k < 6; k++) { const y = dy(h.z0 - 0.3) + 0.015, z = h.z0 - 0.38 + k * 0.056, u = V(0, 1, 0); D.quad(V(-0.3, y, z - 0.015), V(0.3, y, z - 0.015), V(0.3, y, z + 0.015), V(-0.3, y, z + 0.015), TEAK, u, u, u, u); };   // the grating on the deck before it
    if (due()) yield;
    // the roof: a rail down each side, the skylight, two ventilators
    const rw = wt + 0.07, ry = (x) => top + 0.02 + 0.065 * (1 - (x / rw) ** 2), xr = wt - 0.1, pts = (s) => { const o = []; for (let k = 0; k <= 5; k++) o.push([s * xr, ry(xr), lerp(h.z0 + 0.1, zf - 0.08, k / 5)]); return o; };
    for (const s of [1, -1]) { roofRail(D, pts(s), K); mushroom(D, s * 0.92, ry(0.92), h.z0 + 1.0, K); }
    skylight(B, D, glass, ry(0), h.sky, K);
    // the boards behind her side lights (ship.js puts the lights at h.nav): red to port, green to starboard
    for (const s of [1, -1]) { const x = h.w * 0.93 + h.nav, y = top - 0.08, z = h.z1 - 0.25, c = s > 0 ? '#8f2f2a' : '#2f6b48'; D.box(0.016, 0.15, 0.26, c, s * (x - 0.062), y, z - 0.03); D.box(0.12, 0.15, 0.014, c, s * (x - 0.01), y, z - 0.155); D.box(0.13, 0.014, 0.27, TEAK, s * (x - 0.008), y - 0.08, z - 0.03); D.box(0.13, 0.014, 0.27, TEAK, s * (x - 0.008), y + 0.08, z - 0.03); }
  } else {
    const winY = midY + 0.42, wh = 0.46, dz = [h.doors[0], h.doors[1]];
    for (const F of S) { if (due()) yield;
      const spans = [[h.z0 + 0.06, dz[0] - 0.44, 1], [dz[0] + 0.44, dz[1] - 0.44, 5], [dz[1] + 0.44, h.z1 - 0.1, 1]];
      for (const [a, b, n] of spans) if (b - a > 0.2) dado(F, a, b, n, base);
      cornice(D, F, h.z0 + 0.03, zf - 0.02, K);
      for (let k = 0; k < 5; k++) { const z = lerp(dz[0] + 0.44, dz[1] - 0.44, (k + 0.5) / 5); if (k % 2) sash(B, D, F, glass, z, winY, 0.6, wh, K); else port(B, D, F, glass, z, winY + 0.02, K); }
      for (const z of dz) { const v0 = dy(z + 0.35) + 0.1, v1 = Math.min(v0 + 1.8, top - 0.27); door(B, D, F, glass, z, v0, 0.7, v1 - v0, K, false); slab(D, F, z - 0.5, z + 0.5, top - 0.195, top - 0.165, 0.13, TEAK, 0.012, 0); for (const s of [-1, 1]) slab(D, F, z + s * 0.42 - 0.02, z + s * 0.42 + 0.02, top - 0.28, top - 0.195, 0.08, TEAK, 0.012, 0); }   // (a drip board over the door)
      lamp(D, F, glass, dz[0] + 0.56, dy(dz[0]) + 1.62, K);
    }
    for (const [F, z, xs] of [[aft, h.z0, [-1.45, 1.45]], [fore, h.z1, [-1.5, -0.5, 0.5, 1.5]]]) { if (due()) yield;
      if (F === aft) for (const s of [1, -1]) dado(F, s > 0 ? 0.44 : -h.w + 0.09, s > 0 ? h.w - 0.09 : -0.44, 3, () => base(z)); else dado(F, -h.w + 0.09, h.w - 0.09, 6, () => base(z));
      cornice(D, F, -wt + 0.03, wt - 0.03, K); for (const x of xs) sash(B, D, F, glass, x, winY, 0.6, wh, K);
    }
    if (due()) yield;
    { const v0 = dy(h.z0) + 0.1; door(B, D, aft, glass, 0, v0, 0.7, 1.8, K); slab(D, aft, -0.5, 0.5, top - 0.195, top - 0.165, 0.15, TEAK, 0.012, 0); lamp(D, aft, glass, 0.6, dy(h.z0) + 1.65, K); lamp(D, aft, glass, -0.6, dy(h.z0) + 1.65, K); }
    if (due()) yield;
    // the roof between and round the boats: ventilators down the middle, the galley's chimney forward, a rail along each edge
    const rw = wt + 0.07, ry = (x) => top + 0.02 + 0.065 * (1 - (x / rw) ** 2), xr = wt - 0.06;
    for (const s of [1, -1]) { const p = []; for (let k = 0; k <= 7; k++) p.push([s * xr, ry(xr), lerp(h.z0 + 0.14, zf - 0.12, k / 7)]); roofRail(D, p, K, 0.13); }
    cowl(D, 0, ry(0), 34.1, Math.PI, K); cowl(D, 0, ry(0), 36.4, 0, K);
    { const z = 38.38, y = ry(0); D.geo(new THREE.CylinderGeometry(0.13, 0.15, 0.05, 10), IRON, D.at(0, y + 0.02, z)); D.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.62, 10, 1, true), C.brass, D.at(0, y + 0.32, z)); for (const q of [0.14, 0.5]) D.geo(new THREE.CylinderGeometry(0.083, 0.083, 0.03, 10, 1, true), BRONZE, D.at(0, y + q, z)); D.geo(new THREE.CylinderGeometry(0.03, 0.13, 0.08, 10), IRON, D.at(0, y + 0.71, z)); for (let k = 0; k < 3; k++) { const a = k * 2.09; D.rod(V(0.07 * Math.sin(a), y + 0.6, z + 0.07 * Math.cos(a)), V(0.1 * Math.sin(a), y + 0.69, z + 0.1 * Math.cos(a)), 0.008, 0.008, IRON, 3); } }   // (the galley's brass chimney)
  }
}
// A round port in a heavy bronze ring with its bolts and a rain lip over it.
function port(B, D, F, glass, u, v, K) {
  const p = F.P(u, v, 0.012), sx = F.side, rot = Math.PI / 2 + sx * 0.12, C = K.C;
  B.geo(new THREE.CylinderGeometry(0.185, 0.185, 0.02, 12), BRONZE, B.at(p.x, p.y, p.z, 0, 0, rot)); glass.push([p.x + sx * 0.008, v, u, sx]);
  D.geo(new THREE.TorusGeometry(0.15, 0.034, 4, 10), C.brass, D.at(p.x + sx * 0.012, p.y, p.z, 0, Math.PI / 2, 0));
  for (let k = 0; k < 8; k++) { const a = (k + 0.5) * Math.PI / 4; const e = (du, dv) => F.P(u + 0.176 * Math.sin(a) + du, v + 0.176 * Math.cos(a) + dv, 0.034); D.quad(e(-0.013, -0.013), e(0.013, -0.013), e(0.013, 0.013), e(-0.013, 0.013), IRON, F.n, F.n, F.n, F.n); }
  let a = null; for (let k = 0; k <= 5; k++) { const t = lerp(-1.1, 1.1, k / 5), b = F.P(u + 0.215 * Math.sin(t), v + 0.215 * Math.cos(t), 0.035); if (a) D.rod(a, b, 0.014, 0.014, TEAK, 4); a = b; }
}
// The hood over the chart house door: a curved roof on two carved brackets, its underside boarded.
function hood(B, D, h, V, K, top) {
  const n = 6, hw = 0.46, z0 = h.z0 + 0.02, z1 = h.z0 - 0.3, y0 = top - 0.05, rise = 0.17, at = (t, d, z) => { const a = lerp(-1, 1, t); return V(a * (hw + d), y0 + d + rise * (1 - a * a), z); };
  for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, m = (a + b) * 0.5 * 2 - 1, up = V(m * 0.6, 1, 0).normalize(), dn = up.clone().negate(), f = V(0, 0, -1);
    B.quad(at(a, 0.04, z1), at(b, 0.04, z1), at(b, 0.04, z0), at(a, 0.04, z0), TEAK, up, up, up, up);
    D.quad(at(a, 0, z1), at(b, 0, z1), at(b, 0, z0), at(a, 0, z0), WHITE, dn, dn, dn, dn); D.quad(at(a, 0, z1), at(b, 0, z1), at(b, 0.04, z1), at(a, 0.04, z1), DARKTEAK, f, f, f, f);
    const lip = (t, d) => at(t, d, z1 - 0.014); D.quad(lip(a, 0.02), lip(b, 0.02), lip(b, 0.055), lip(a, 0.055), K.C.brass, f, f, f, f); D.quad(lip(a, 0.055), lip(b, 0.055), at(b, 0.055, z1 + 0.03), at(a, 0.055, z1 + 0.03), K.C.brass, up, up, up, up); }
  { const f = V(0, 0, -1), c = V(0, y0, h.z0 - 0.02); for (let k = 0; k < n; k++) D.tri(c, at(k / n, 0, h.z0 - 0.02), at((k + 1) / n, 0, h.z0 - 0.02), DARKTEAK, f, f, f);   // the tympanum, and a gilt star in it
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, r = k % 2 ? 0.045 : 0.075, p = V(0, y0 + 0.075, h.z0 - 0.03), q = (t, s) => V(s * Math.sin(t), p.y + s * Math.cos(t), p.z + 0.006); D.tri(p, q(a - 0.3, 0.018), q(a, r), K.C.brass, f, f, f); D.tri(p, q(a, r), q(a + 0.3, 0.018), K.C.brass, f, f, f); } }
  for (const s of [1, -1]) { let a = null; for (let k = 0; k <= 4; k++) { const t = k / 4 * Math.PI / 2, y = y0 + 0.012 - 0.24 * (1 - Math.sin(t)), z = h.z0 - 0.02 - 0.22 * (1 - Math.cos(t)); const b = V(s * 0.4, y, z); if (a) D.rod(a, b, 0.022, 0.022, TEAK, 4); a = b; } D.box(0.05, 0.26, 0.03, TEAK, s * 0.4, y0 - 0.12, h.z0 - 0.02); D.box(0.045, 0.04, 0.26, TEAK, s * 0.4, y0 - 0.004, h.z0 - 0.14); }
}

// ── hatches: the coaming's irons, the tarpaulin's folds, battens in their cleats, iron bars across, ring bolts ──
export function dressHatch(D, h, i, K) {
  const { C, V } = K, dy = K.deckHeight, zm = (h.z0 + h.z1) / 2, top = dy(zm) + h.h, w = h.w * 0.97 + 0.07, z0 = h.z0 - 0.07, z1 = h.z1 + 0.08, y = (x) => top + 0.02 + 0.03 * (1 - (x / w) ** 2);
  D.tag('house' + i);
  for (const s of [1, -1]) {   // the skirt of the tarpaulin down the coaming, held by a batten in iron cleats
    const o = V(s, 0, 0), x = s * (w + 0.022), up = V(0, 1, 0), yb = top - 0.075;
    D.quad(V(x, yb, z0), V(x, yb, z1), V(s * w, top + 0.03, z1), V(s * w, top + 0.03, z0), TARP, o, o, o, o); D.box(0.02, 0.035, z1 - z0 - 0.08, C.trim, s * (w + 0.03), top - 0.035, zm);
    for (let n = Math.max(3, Math.round((z1 - z0) / 0.6)), k = 0; k < n; k++) { const z = lerp(z0, z1, (k + 0.5) / n); D.box(0.035, 0.09, 0.05, IRON, s * (w + 0.046), top - 0.045, z); }
    const f = V(0, 0, s), z = s > 0 ? z1 : z0; D.quad(V(-w, yb, z + s * 0.022), V(w, yb, z + s * 0.022), V(w, top + 0.03, z), V(-w, top + 0.03, z), TARP, f, f, f, f); D.box(2 * w - 0.08, 0.035, 0.02, C.trim, 0, top - 0.035, z + s * 0.03);
    for (let n = Math.max(3, Math.round(2 * w / 0.6)), k = 0; k < n; k++) { const x2 = lerp(-w, w, (k + 0.5) / n); D.box(0.05, 0.09, 0.035, IRON, x2, top - 0.045, z + s * 0.046); }
    for (const q of [1, -1]) { D.quad(V(q * w, top + 0.036, z), V(q * (w - 0.2), y(w - 0.2) + 0.005, z), V(q * (w - 0.2), y(w - 0.2) + 0.006, z - s * 0.012), V(q * w, top + 0.037, z - s * 0.2), TARP, f, f, up, up); }   // the folded corners
  }
  const L = z1 - z0; for (const t of L > 1.7 ? [0.2, 0.5, 0.8] : [0.28, 0.72]) {   // the bars across, bowed over the crown, hooked down at each side
    const z = lerp(z0, z1, t); let a = null; for (let k = 0; k <= 4; k++) { const x = lerp(-w - 0.07, w + 0.07, k / 4), b = V(x, y(Math.min(w, Math.abs(x))) + 0.02, z); if (a) { const m = a.clone().add(b).multiplyScalar(0.5); D.box(Math.hypot(b.x - a.x, b.y - a.y) + 0.004, 0.018, 0.055, IRON, m.x, m.y, m.z, 0, 0, Math.atan2(b.y - a.y, b.x - a.x)); } a = b; }
    for (const s of [1, -1]) { D.box(0.02, 0.17, 0.05, IRON, s * (w + 0.065), top - 0.05, z); D.box(0.03, 0.05, 0.06, C.brass, s * (w + 0.075), top - 0.09, z); }
  }
  for (const s of [1, -1]) for (const q of [s]) D.geo(new THREE.TorusGeometry(0.045, 0.01, 3, 6), IRON, D.at(q * (w + 0.12), dy(zm + s * L * 0.42) + 0.012, zm + s * L * 0.42, Math.PI / 2, 0, 0));   // ring bolts in the deck
}
export const HATCH = TARP;

// ── the breaks of the poop and the fo'c'sle head: teak pilasters, panels between them, clear of the ladders ──
/** z: the bulkhead's foot; yl, yh: its foot and its head; half: its half width there; d: +1 it faces forward; gaps: [[x0, x1], ...] kept clear each side (the ladders). */
export function dressBreak(D, z, yl, yh, half, d, gaps, K) {
  const F = { P: (u, v, o) => K.V(u, v, z + d * o), n: K.V(0, 0, d) }, C = K.C, m = gaps[0], v0 = yl + 0.13, v1 = yh - 0.06; D.tag('barquebreak');
  const run = (a, b, n) => { for (let k = 0; k < n; k++) { const p = lerp(a, b, k / n), q = lerp(a, b, (k + 1) / n); panel(D, F, p + 0.07, q - 0.07, v0 + 0.03, v1 - 0.03, BUFF, null, 0.022); } for (let k = 0; k <= n; k++) { const u = lerp(a, b, k / n); slab(D, F, u - 0.045, u + 0.045, v0, v1, 0.026, TEAK, 0.008, -0.012, '02'); } };
  run(-m[0] + 0.05, m[0] - 0.05, Math.max(2, Math.round(2 * m[0] / 1.0))); for (const s of [1, -1]) { const a = m[1] + 0.05, b = half - 0.06; if (b - a > 0.35) run(Math.min(s * a, s * b), Math.max(s * a, s * b), Math.max(1, Math.round((b - a) / 1.0))); }
  slab(D, F, -half + 0.02, half - 0.02, v1, v1 + 0.03, 0.04, TEAK, 0.01);
}

// ── her bell, in a belfry on the break of the fo'c'sle head ──
export function shipBell(D, z, y, K) {
  const { V, C } = K, H = 1.42; D.tag('barquebell');
  for (const s of [1, -1]) { D.rod(V(s * 0.24, y - 0.01, z), V(s * 0.24, y + H + 0.06, z), 0.038, 0.03, TEAK, 6); D.box(0.1, 0.12, 0.1, TEAK, s * 0.24, y + 0.05, z); D.geo(new THREE.SphereGeometry(0.042, 5, 3), C.brass, D.at(s * 0.24, y + H + 0.12, z)); }
  { let a = null; for (let k = 0; k <= 6; k++) { const t = lerp(-1, 1, k / 6), b = V(t * 0.32, y + H + 0.02 + 0.1 * (1 - t * t), z); if (a) D.rod(a, b, 0.032, 0.032, TEAK, 5, k === 1 || k === 6); a = b; } }
  const yb = y + H - 0.3, prof = [[0.17, 0], [0.158, 0.02], [0.128, 0.07], [0.105, 0.14], [0.092, 0.2], [0.05, 0.235], [0.0, 0.24]].map(([r, q]) => new THREE.Vector2(r, q));
  D.geo(new THREE.LatheGeometry(prof, 12), C.brass, D.at(0, yb, z)); D.geo(new THREE.CylinderGeometry(0.155, 0.02, 0.05, 8, 1, true), IRON, D.at(0, yb + 0.026, z)); D.rod(V(0, yb + 0.319, z), V(0, y + H + 0.125, z), 0.02, 0.02, BRONZE, 5);
  D.geo(new THREE.SphereGeometry(0.028, 6, 5), IRON, D.at(0, yb - 0.012, z)); D.rod(V(0, yb - 0.03, z), V(0, yb - 0.3, z), 0.012, 0.012, C.rope, 5); D.geo(new THREE.SphereGeometry(0.022, 6, 4), C.rope, D.at(0, yb - 0.31, z));
}

// ── a boat on her skids: clinker laid, a sheer strake and gunwale, chocks, her cover laced down over a ridge, gripes over all ──
export function skidBoat(D, xc, y, Bt, K) {
  const { V, C } = K, N = 10, L = Bt.z1 - Bt.z0, half = Bt.beam / 2, dep = Bt.depth, ROWS = [[0, 0], [0.42, 0.13], [0.72, 0.3], [0.9, 0.5], [0.985, 0.74], [1, 1]];
  const W = (u) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.55), up = (u) => Math.pow(2 * u - 1, 2);
  const pt = (sx, u, r, o = 0) => { const [a, b] = ROWS[r], w = W(u); return V(xc + sx * (half * a * (r < 3 ? Math.pow(w, 1.35) : w) + o), y + 0.02 + b * dep + (0.16 * b + (1 - b) * 0.1 * up(u)) * up(u), Bt.z0 + u * L); };
  const over = (sx, u) => { const p = pt(sx, u, 5, 0.012); p.y -= 0.075; return p; }, ridge = (u) => V(xc, y + 0.02 + dep + 0.16 * up(u) + 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.4), Bt.z0 + u * L);
  D.tag('barqueboats');
  for (let i = 0; i < N; i++) { const a = i / N, b = (i + 1) / N; for (const sx of [1, -1]) {
    for (let r = 0; r < 5; r++) { const o0 = r ? 0.014 : 0; D.quad(pt(sx, a, r, o0 * W(a)), pt(sx, b, r, o0 * W(b)), pt(sx, b, r + 1), pt(sx, a, r + 1), r === 4 ? '#2c3a44' : '#f3efe6', null, null, null, null); }   // (each strake stands proud of the next below)
    const n0 = V(sx * 0.35, 1, 0).normalize(); D.quad(pt(sx, a, 5, 0.012), pt(sx, b, 5, 0.012), ridge(b), ridge(a), '#d9cfb5', n0, n0, n0, n0); const o = V(sx, 0.1, 0).normalize(), m = over(sx, (a + b) / 2); m.y += 0.045;
    D.tri(pt(sx, a, 5, 0.014), over(sx, a), m, '#cdc2a4', o, o, o); D.tri(pt(sx, a, 5, 0.014), m, pt(sx, b, 5, 0.014), '#cdc2a4', o, o, o); D.tri(m, over(sx, b), pt(sx, b, 5, 0.014), '#cdc2a4', o, o, o);   // the cover's scalloped skirt, laced at each point
  } }
  for (const [u, s] of [[0.004, -1], [0.996, 1]]) { const k = pt(1, u, 0), t = pt(1, u, 5); D.rod(V(xc, k.y - 0.02, k.z), V(xc, t.y + 0.05, k.z + s * 0.05), 0.035, 0.03, C.trim, 5, true); }
  D.box(0.05, 0.09, L - 0.1, C.trim, xc, y + 0.0, Bt.z0 + L / 2);                                                                                                      // keel
  for (const u of [0.24, 0.76]) for (const sx of [1, -1]) { let a = null; const f = V(xc + sx * (half + 0.02), y - 0.06, Bt.z0 + u * L); for (const q of [ridge(u).add(V(0, 0.012, 0)), pt(sx, u, 5, 0.03), pt(sx, u, 4, 0.03), f]) { if (a) D.rod(a, q, 0.015, 0.015, C.rope, 4); a = q; } }   // the gripes
}

// ── the companion stair to the saloon ──
/**
 * From the sole up to the sill of the companionway, in the place of the ladder: two cut strings with a moulded edge, treads with round brass-bound nosings, a carpet
 * runner held by brass rods, turned newels with a rail and balusters down to them, the well's surround in panelled mahogany with a lamp each side.
 * B: the cabin's batch; p: { za, sole, sill, foot (z of the strings' feet), xo (half the opening), yc, well (top) }; K: { V, COL, PAINT, PANEL, WOODX, WOODY, CLOTH, METAL, GLOW, rbox }.
 */
export function saloonStair(B, p, K) {
  const { V, COL, PANEL, WOODX, WOODY, CLOTH, METAL, GLOW, rbox } = K, { za, sole, sill, foot, xo, yc } = p, MAH = '#6e3520', DK = '#4a2115', GOLD = '#c79a4a', RUN = '#8f2f2a', EDGE = '#e2c98f';
  const H = sill - sole, n = Math.max(6, Math.round(H / 0.235)), zt = za + 0.05, run = (foot - zt) / n, hx = 0.265, fz = (y) => lerp(foot, zt, (y - sole) / H);
  B.tag('cabin-ladder');
  // the strings: a deep board each side, a moulding along its upper edge, a gilt line on its face
  const tilt = Math.atan2(zt - foot, H), len = Math.hypot(H, foot - zt), cy = (sole + sill) / 2, cz = (foot + zt) / 2, up = V(0, Math.cos(tilt), Math.sin(tilt)), out = V(0, -Math.sin(tilt), Math.cos(tilt));
  const along = (x, o, u) => V(x, cy + up.y * u + out.y * o, cz + up.z * u + out.z * o), slat = (w, d, x, o, col, code, l = len, u = 0) => { const q = along(x, o, u); B.box(w, l, d, col, q.x, q.y, q.z, tilt, 0, 0, code); };
  for (const s of [1, -1]) { slat(0.034, 0.23, s * (hx + 0.017), -0.03, MAH, WOODY); slat(0.052, 0.022, s * (hx + 0.017), 0.092, DK, WOODY); slat(0.004, 0.012, s * (hx + 0.036), 0.05, GOLD, METAL, len - 0.16); slat(0.004, 0.012, s * (hx + 0.036), -0.1, GOLD, METAL, len - 0.16); }
  // treads, risers, the runner over both, its rods
  for (let i = 0; i < n; i++) {
    const y = sole + H * (i + 1) / n, z1 = fz(sole + H * i / n) + 0.045, z0 = z1 - run - 0.09, last = i === n - 1; if (last) break;
    B.geo(rbox(2 * hx, 0.032, z1 - z0, 0.01), '#8a4a2c', B.at(0, y - 0.016, (z0 + z1) / 2), WOODX);
    B.box(2 * hx, H / n - 0.03, 0.014, MAH, 0, y - H / n / 2 - 0.016, z1 - 0.05, 0, 0, 0, WOODX);
    B.rod(V(-hx + 0.004, y - 0.012, z1 - 0.002), V(hx - 0.004, y - 0.012, z1 - 0.002), 0.012, 0.012, COL.brass, 6);                     // the nosing
    B.box(0.32, 0.005, z1 - z0 - 0.004, RUN, 0, y + 0.0025, (z0 + z1) / 2 + 0.006, 0, 0, 0, CLOTH); B.box(0.32, H / n - 0.02, 0.005, RUN, 0, y - H / n / 2 - 0.006, z1 - 0.04, 0, 0, 0, CLOTH); B.box(0.32, 0.03, 0.005, RUN, 0, y - 0.011, z1 + 0.0115, 0, 0, 0, CLOTH);
    for (const s of [1, -1]) { B.box(0.02, 0.006, z1 - z0 - 0.004, EDGE, s * 0.143, y + 0.003, (z0 + z1) / 2 + 0.007, 0, 0, 0, CLOTH); B.box(0.02, H / n - 0.02, 0.006, EDGE, s * 0.143, y - H / n / 2 - 0.006, z1 - 0.0395, 0, 0, 0, CLOTH); B.box(0.02, 0.03, 0.006, EDGE, s * 0.143, y - 0.011, z1 + 0.012, 0, 0, 0, CLOTH); }
    B.rod(V(-0.185, y - H / n + 0.012, z1 - 0.032), V(0.185, y - H / n + 0.012, z1 - 0.032), 0.007, 0.007, COL.brass, 5, true); for (const s of [1, -1]) B.geo(new THREE.SphereGeometry(0.012, 6, 4), COL.brass, B.at(s * 0.187, y - H / n + 0.012, z1 - 0.032), METAL);
  }
  // newels at the foot: a square base with a panel, a turned shaft, a cap and a gilt ball; the rail up from them on turned balusters to a post at the head
  const rx = hx + 0.03, rowsOf = [[0, 0.03], [0.05, 0.04], [0.09, 0.026], [0.2, 0.036], [0.34, 0.03], [0.4, 0.024], [0.44, 0.04], [0.47, 0.04]].map(([y, r]) => new THREE.Vector2(r, y));
  const railO = 0.44, zn = foot + 0.03, yn = sole + 0.95;
  for (const s of [1, -1]) {
    const x = s * rx; B.geo(rbox(0.092, 0.42, 0.092, 0.008), MAH, B.at(x, sole + 0.21, zn), WOODY); B.geo(rbox(0.112, 0.07, 0.112, 0.01), DK, B.at(x, sole + 0.035, zn), PANEL); B.geo(rbox(0.05, 0.24, 0.004, 0.0018), '#8a4a2c', B.at(x, sole + 0.24, zn + 0.047), WOODY);
    B.geo(new THREE.LatheGeometry(rowsOf, 12), MAH, B.at(x, sole + 0.42, zn), WOODY); B.geo(rbox(0.09, 0.09, 0.09, 0.01), MAH, B.at(x, yn - 0.02, zn), WOODY); B.geo(rbox(0.11, 0.022, 0.11, 0.008), DK, B.at(x, yn + 0.035, zn), PANEL);
    B.geo(new THREE.CylinderGeometry(0.02, 0.032, 0.03, 10), COL.brass, B.at(x, yn + 0.06, zn), METAL); B.geo(new THREE.SphereGeometry(0.038, 12, 8), COL.brass, B.at(x, yn + 0.105, zn), METAL);
    const a = V(x, yn - 0.02, zn), e = V(x, Math.min(sill + 0.52, yc + 0.02), 0); e.z = lerp(zn, zt + 0.07, Math.min(1, (e.y - a.y) / (sill + 0.52 - a.y)));
    B.rod(a, e, 0.021, 0.021, DK, 8, true); B.rod(V(a.x, a.y + 0.021, a.z), V(e.x, e.y + 0.021, e.z), 0.008, 0.008, COL.brass, 5, true);                                             // a mahogany rail, brass let into its top
    for (let k = 1; k <= 3; k++) { const t = k / 4, q = a.clone().lerp(e, t), b = V(x, 0, q.z); b.y = sole + H * (foot - q.z) / (foot - zt) + 0.06; if (b.y > q.y - 0.12 || b.y > sill) continue; const l = q.y - b.y; B.geo(new THREE.LatheGeometry([[0.011, 0], [0.017, 0.06], [0.01, 0.16], [0.018, 0.4], [0.01, 0.75], [0.013, 1]].map(([r, y]) => new THREE.Vector2(r, y * l)), 8), k % 2 ? GOLD : MAH, B.at(b.x, b.y, b.z), k % 2 ? METAL : WOODY); }
    B.geo(new THREE.SphereGeometry(0.03, 8, 6), COL.brass, B.at(e.x, e.y, e.z), METAL);
  }
  // the panelled mahogany behind her and up either side of the opening, a gilt bead on its edge, a carved head over it
  B.tag('cabin-companion');
  const w0 = 0.42, z = za + 0.012, d = V(0, 0, 1), dadoY = sole + 0.9;
  B.quad(V(-0.32, sole, z), V(0.32, sole, z), V(0.32, dadoY, z), V(-0.32, dadoY, z), '#6e3520', d, d, d, d, PANEL);
  B.box(2 * w0, sill - dadoY - 0.02, 0.016, MAH, 0, (dadoY + sill) / 2 - 0.01, z, 0, 0, 0, WOODY);
  for (const s of [1, -1]) {
    const x = s * (xo + 0.085), h2 = yc - dadoY; B.box(0.13, h2, 0.03, MAH, x, dadoY + h2 / 2, z + 0.004, 0, 0, 0, WOODY); B.geo(rbox(0.062, h2 - 0.34, 0.012, 0.005), '#8a4a2c', B.at(x, dadoY + h2 / 2, z + 0.022), WOODY);
    B.box(0.008, h2 - 0.01, 0.01, GOLD, s * (xo + 0.024), dadoY + h2 / 2, z + 0.022, 0, 0, 0, METAL); B.geo(rbox(0.16, 0.05, 0.056, 0.008), DK, B.at(x, yc - 0.03, z + 0.012), PANEL); B.geo(rbox(0.15, 0.06, 0.044, 0.008), DK, B.at(x, dadoY + 0.05, z + 0.01), PANEL);
    B.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12).rotateX(Math.PI / 2), COL.brass, B.at(x, yc - 0.13, z + 0.026), METAL);
  }
  // a lamp each side on a brass arm
  const lamps = [];
  for (const s of [1, -1]) { const x = s * (xo + 0.235), y = Math.min(sill - 0.12, yc - 0.5), zz = za + 0.13; B.geo(rbox(0.06, 0.15, 0.014, 0.005), COL.brass, B.at(x, y - 0.03, za + 0.012), METAL); B.rod(V(x, y - 0.07, za + 0.01), V(x, y - 0.07, zz), 0.009, 0.009, COL.brass, 6); B.geo(new THREE.CylinderGeometry(0.036, 0.022, 0.05, 10), COL.brass, B.at(x, y - 0.05, zz), METAL); B.geo(new THREE.LatheGeometry([[0.024, 0], [0.042, 0.035], [0.028, 0.085], [0.022, 0.13]].map(([r, q]) => new THREE.Vector2(r, q)), 10), COL.glowLamp || '#ffe2a6', B.at(x, y - 0.025, zz), GLOW); B.geo(new THREE.CylinderGeometry(0.02, 0.045, 0.02, 10), COL.brass, B.at(x, y + 0.125, zz), METAL); lamps.push(V(x, y + 0.03, zz)); }
  return lamps;
}
