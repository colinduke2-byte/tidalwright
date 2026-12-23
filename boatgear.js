// The gear fitted to every boat, drawn in one place: fishing rods in their holders, outriggers, the davit, the signal gun,
// rounded chests and tanks. ship.js says where each stands; the ends given here are kept, so what clears a boom still does.
// B: the batch always drawn, D: the batch drawn only up close.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const CORK = '#c99d66', GRIP = '#2f2b2a', BLANK = '#1f3a4d', WRAP = '#c8452f', GOLD = '#d9b04c', STEEL = '#dfe6e8', LINE = '#f2efe2', PAINT = '#f1ede2';
const UP = V(0, 1, 0);
const across = (d) => { const s = V(0, 0, 0).crossVectors(d, UP); return s.lengthSq() < 1e-6 ? V(1, 0, 0) : s.normalize(); };

/** A bar bent through the points p, its radius going from r0 to r1. */
export function bent(B, p, r0, r1, col, seg = 6, caps = true) {
  const n = p.length - 1;
  for (let i = 0; i < n; i++) B.rod(p[i], p[i + 1], r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, col, seg, caps && (i === 0 || i === n - 1));
}
// A disc or drum of radius r and width w with its axle along ax.
function drum(B, c, ax, r, w, col, seg = 10) { const h = ax.clone().multiplyScalar(w / 2); B.rod(c.clone().sub(h), c.clone().add(h), r, r, col, seg, true); }
function ring(B, c, ax, r, t, col, seg = 8) { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax); B.geo(new THREE.TorusGeometry(r, t, t < 0.005 ? 3 : 4, seg), col, new THREE.Matrix4().compose(c, q, V(1, 1, 1))); }

/**
 * A trolling rod standing in its holder: from a (just above the butt) toward tip, bending down at the end so it never rises over the
 * straight line between them. T(rods | rodholders) names the part being built.
 */
export function trollingRod(B, D, a, tip, T) {
  const d = tip.clone().sub(a), L = d.length(); d.normalize();
  const s = across(d); if (s.x * a.x < 0) s.negate();   // (the reel's handle outboard: the swim ladder is between the rods)
  const nd = UP.clone().addScaledVector(d, -d.y).normalize(), at = (m) => a.clone().addScaledVector(d, m);   // (nd: square to the rod, upward)
  const curve = (u) => at(L * u).add(V(0, -0.075 * L * Math.pow(Math.max(0, u - 0.3) / 0.7, 2), 0));
  T('rodholders');   // a flared steel tube, set to the rod's own angle
  B.rod(at(-0.08), at(0.13), 0.024, 0.024, STEEL, 6); B.rod(at(0.13), at(0.17), 0.024, 0.029, STEEL, 6);
  D.geo(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 6), GRIP, new THREE.Matrix4().compose(at(-0.08), new THREE.Quaternion().setFromUnitVectors(UP, d), V(1, 1, 1)));
  T('rods');
  B.rod(at(0.12), at(0.27), 0.018, 0.018, GRIP, 5); D.rod(at(0.27), at(0.33), 0.018, 0.018, STEEL, 5);   // the butt, the reel seat, the cork fore grip
  B.rod(at(0.33), at(0.52), 0.018, 0.0155, CORK, 5);
  const n = 4, u0 = 0.5 / L, p = []; for (let i = 0; i <= n; i++) p.push(curve(u0 + (1 - u0) * i / n));
  bent(B, p, 0.0135, 0.005, BLANK, 4, false);
  B.rod(curve(0.93), curve(1), 0.0085, 0.0065, WRAP, 4);   // a bright tip, so a bite shows
  { const c = at(0.3).addScaledVector(nd, 0.072);   // the reel over the rod: a drum of line between two bright plates, its star and its handle
    { const h = s.clone().multiplyScalar(0.022); B.rod(c.clone().sub(h), c.clone().add(h), 0.044, 0.044, LINE, 7); } for (const q of [-1, 1]) drum(B, c.clone().addScaledVector(s, q * 0.027), s, 0.056, 0.01, q > 0 ? GRIP : GOLD, 8);
    D.rod(at(0.3).addScaledVector(nd, 0.012), c.clone().addScaledVector(nd, -0.045), 0.014, 0.02, GRIP, 5);
    drum(D, c.clone().addScaledVector(s, 0.036), s, 0.026, 0.01, GOLD, 5);
    const h = c.clone().addScaledVector(s, 0.042), k = h.clone().addScaledVector(d, 0.05).addScaledVector(nd, 0.018);
    D.rod(h, k, 0.007, 0.007, STEEL, 4); D.rod(k, k.clone().addScaledVector(s, 0.028), 0.013, 0.011, GRIP, 6, true); }
  let q = at(0.36).addScaledVector(nd, 0.05);   // the guides, and the line through them to the tip
  for (const u of [0.42, 0.56, 0.7, 0.82, 0.92, 1]) { const g = curve(u), r = 0.017 - 0.008 * u, c = g.clone().addScaledVector(nd, r + 0.006);
    ring(D, c, d, r, 0.0035, GOLD, 7); if (u < 1) D.rod(curve(u - 0.012), curve(u + 0.012), 0.013 - 0.006 * u, 0.0125 - 0.006 * u, WRAP, 5);
    D.rod(q, c, 0.0022, 0.0022, LINE, 3); q = c; }
}

/**
 * An outrigger: a long tapered pole from the rail at a to tip, held straight by two wires over a cross of short spreaders, with a
 * line along it that carries a trolling line out wide. foot: where its guy comes back to the hull.
 */
export function outrigger(B, D, a, tip, foot, T, wood = false) {
  const d = tip.clone().sub(a), L = d.length(); d.normalize();
  const s = across(d), nd = V(0, 0, 0).crossVectors(s, d).normalize();
  const P = (u) => a.clone().addScaledVector(d, L * u).add(V(0, -0.05 * L * u * u, 0)), col = wood ? '#c39455' : PAINT;
  T('rodholders');   // a hinged foot: a cheek either side of the pole and the pin through them
  // (wood: the working boats hang their boarding ladder close by, so their pole is plain below head height at the rail)
  if (!wood) for (const q of [-1, 1]) { const c = a.clone().addScaledVector(d, 0.02).addScaledVector(s, q * 0.046); B.rod(c.clone().addScaledVector(d, -0.07), c.clone().addScaledVector(d, 0.09), 0.022, 0.018, STEEL, 4, true); }
  if (!wood) drum(D, a.clone().addScaledVector(d, 0.045), s, 0.016, 0.13, GOLD, 7);
  D.rod(P(0.55), foot, 0.006, 0.006, STEEL, 4);
  T('rods');
  const p = []; for (const u of wood ? [0, 0.3, 0.5, 0.75, 1] : [0, 0.2, 0.4, 0.6, 0.8, 1]) p.push(P(u));
  if (!wood) B.rod(P(0), P(0.1), 0.036, 0.034, '#8a5a34', 6, true);   // a varnished heel
  bent(B, p, wood ? 0.022 : 0.03, 0.009, col, 6, false);
  for (const [u0, u1] of [[0.62, 0.68], [0.76, 0.81], [0.88, 0.92]]) B.rod(P(u0), P(u1), 0.034 - 0.021 * u0, 0.034 - 0.021 * u1, WRAP, 6);   // red bands, seen from other boats
  B.geo(new THREE.SphereGeometry(0.02, 5, 4), GOLD, B.at(P(1).x, P(1).y, P(1).z));
  const sp = P(wood ? 0.45 : 0.36);   // the spreaders and the wires over them
  for (const [v, h] of [[nd, 0.17], [s, 0.14], [s, -0.14]]) { const e = sp.clone().addScaledVector(v, h); B.rod(sp, e, 0.011, 0.009, STEEL, 4);
    D.rod(P(wood ? 0.3 : 0.03), e, 0.0045, 0.0045, STEEL, 3); D.rod(e, P(0.84), 0.0045, 0.0045, STEEL, 3); }
  const eyes = wood ? [0.34, 0.6, 0.97] : [0.22, 0.5, 0.7, 0.97];
  for (const u of eyes) { const g = P(u); ring(D, g.clone().addScaledVector(nd, -0.045), d, 0.017, 0.0045, GOLD, 7); }   // the eyes its line runs through
  let q = P(wood ? 0.3 : 0.05).addScaledVector(nd, -0.04); for (const u of eyes) { const g = P(u).addScaledVector(nd, -0.045); D.rod(q, g, 0.0032, 0.0032, LINE, 3); q = g; }
  const e = V(q.x, q.y - 0.42, q.z - 0.1);   // the release clip, and a bright lure hanging from it
  D.box(0.02, 0.05, 0.024, GRIP, q.x, q.y - 0.035, q.z - 0.008); D.rod(V(q.x, q.y - 0.05, q.z - 0.01), e, 0.003, 0.003, LINE, 3);
  D.geo(new THREE.SphereGeometry(0.022, 7, 5), PAINT, D.at(e.x, e.y, e.z, 0, 0, 0, 0.8, 1.2, 0.8)); D.geo(new THREE.ConeGeometry(0.026, 0.11, 6, 1, true), WRAP, D.at(e.x, e.y - 0.07, e.z));
  return V(q.x, q.y - 0.06, q.z - 0.01);   // where the release clip holds the line (trollstrike.js)
}

/** A davit: a post at (x, y, z) up to `top`, its arm swept over to (xe, ye); k: the boat's scale. */
export function davit(B, D, x, y, z, top, xe, ye, k) {
  const r = 0.046 * k, sx = Math.sign(xe - x), len = Math.abs(xe - x), RED = '#b8432f';
  B.geo(new THREE.CylinderGeometry(0.095 * k, 0.11 * k, 0.035 * k, 9), STEEL, B.at(x, y + 0.012 * k, z)); B.rod(V(x, y, z), V(x, y + 0.14 * k, z), r * 1.35, r * 1.2, STEEL, 8);
  const at = (u) => V(x + sx * len * u, 0, z), arm = (u) => top - 0.05 * k + (ye - top + 0.05 * k) * u, turn = 0.3;   // the arm's straight line; the corner is rounded off inside it
  const p = [V(x, y + 0.1 * k, z), V(x, top - 0.42 * k, z)];
  for (let i = 1; i <= 4; i++) { const u = i / 4, c = u * turn, y1 = arm(turn), y0 = top - 0.42 * k; p.push(V(x + sx * len * turn * u * u, (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * (arm(0) - 0.01) + u * u * y1, z)); if (c > 1) break; }
  p.push(V(xe, ye, z)); bent(B, p, r, r * 0.72, PAINT, 7);
  { const u = 0.8, q = at(u); q.y = arm(u); B.rod(V(q.x - sx * 0.05 * k, q.y - 0.006, z), V(q.x + sx * 0.05 * k, q.y + 0.006, z), r * 0.86, r * 0.84, RED, 7); }   // a red band near the end
  const xb = xe - sx * 0.05 * k, yb = ye - 0.075 * k, xax = V(0, 0, 1);   // the sheave under the arm's end, two falls and the hook block
  for (const q of [-1, 1]) B.box(0.07 * k, 0.13 * k, 0.01 * k, STEEL, xb, yb, z + q * 0.028 * k);
  drum(B, V(xb, yb - 0.02 * k, z), xax, 0.045 * k, 0.036 * k, GOLD, 7);
  const yh = Math.max(y + 0.12 * k, yb - 0.45 * k);   // hoisted close up under the arm, clear of anyone climbing aboard below
  for (const q of [-1, 1]) B.rod(V(xb + q * 0.036 * k, yb - 0.02 * k, z), V(xb + q * 0.03 * k, yh, z), 0.0065 * k, 0.0065 * k, LINE, 3);
  B.box(0.075 * k, 0.12 * k, 0.05 * k, RED, xb, yh - 0.03 * k, z); drum(D, V(xb, yh, z), xax, 0.032 * k, 0.062 * k, STEEL, 9);
  D.geo(new THREE.TorusGeometry(0.045 * k, 0.012 * k, 6, 12, Math.PI * 1.45), STEEL, D.at(xb, yh - 0.145 * k, z, 0, 0, Math.PI * 0.85));
  const wy = Math.min(y + 0.55 * k, top - 0.45 * k), wx = x - sx * 0.1 * k;   // the winch on the post's inboard side, its crank, and the fall up the post to the sheave
  B.box(0.05 * k, 0.17 * k, 0.12 * k, STEEL, x - sx * 0.05 * k, wy, z); drum(B, V(wx, wy, z), xax, 0.05 * k, 0.1 * k, LINE, 7);
  for (const q of [-1, 1]) drum(B, V(wx, wy, z + q * 0.056 * k), xax, 0.075 * k, 0.012 * k, RED, 9);
  D.rod(V(wx, wy, z + 0.06 * k), V(wx, wy, z + 0.1 * k), 0.01 * k, 0.01 * k, STEEL, 5); D.rod(V(wx, wy, z + 0.095 * k), V(wx - sx * 0.02 * k, wy + 0.13 * k, z + 0.095 * k), 0.009 * k, 0.009 * k, STEEL, 5);
  D.rod(V(wx - sx * 0.02 * k, wy + 0.125 * k, z + 0.09 * k), V(wx - sx * 0.02 * k, wy + 0.125 * k, z + 0.16 * k), 0.014 * k, 0.014 * k, '#8a5a34', 6, true);
  D.rod(V(wx, wy + 0.05 * k, z), V(x + sx * 0.02 * k, p[2].y - r - 0.004, z), 0.006 * k, 0.006 * k, LINE, 4);
}

/** A swivel gun's barrel turned in one piece from its breech at a to its muzzle at b, about r thick; trim: the colour of its rings. */
export function gunBarrel(B, D, a, b, r, col, trim) {
  const d = b.clone().sub(a), L = d.length(); d.normalize();
  const prof = [[0, -0.075], [0.34, -0.05], [0.26, -0.02], [1.02, 0], [1.12, 0.06], [1, 0.085], [0.96, 0.32], [0.84, 0.35], [0.72, 0.63], [0.62, 0.9], [0.86, 0.985], [0.86, 1], [0.42, 1.002], [0, 0.93]];
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d), m = new THREE.Matrix4().compose(a, q, V(1, 1, 1));
  B.geo(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x * r, y * L)), 9), col, m);
  for (const u of [0.05, 0.325, 0.625]) ring(D, a.clone().addScaledVector(d, L * u), d, r * (u < 0.1 ? 1.12 : u < 0.4 ? 1.03 : 0.81), r * 0.09, trim, 14);
  const s = across(d), c = a.clone().addScaledVector(d, L * 0.36);   // the trunnions, and the yoke that carries them
  B.rod(c.clone().addScaledVector(s, -r * 1.45), c.clone().addScaledVector(s, r * 1.45), r * 0.24, r * 0.24, trim, 7, true);
  const f = c.clone(); f.y -= r * 1.75; for (const k of [-1, 1]) { const e = c.clone().addScaledVector(s, k * r * 1.25); B.rod(f.clone().addScaledVector(s, k * r * 0.5), e, r * 0.24, r * 0.2, STEEL, 6, true); }
  B.rod(f.clone().addScaledVector(s, -r * 0.65), f.clone().addScaledVector(s, r * 0.65), r * 0.26, r * 0.26, STEEL, 6, true);
  return f;
}

/** A box with rounded upright corners and an eased top edge, its middle at (x, y, z). */
export function roundBox(B, w, h, dp, col, x, y, z, r = 0.04, ease = 0.012) {
  r = Math.min(r, w * 0.45, dp * 0.45); ease = Math.min(ease, h * 0.4);
  const pts = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i < 2; i++) { const t = (a0 + 0.12 + i * 0.76) * Math.PI / 2; pts.push([sx * (w / 2 - r), sz * (dp / 2 - r), Math.cos(t), Math.sin(t)]); }
  const at = (i, yy, e) => { const p = pts[i % 8]; return V(x + p[0] + p[2] * (r - e), yy, z + p[1] + p[3] * (r - e)); }, nn = (i, u) => { const p = pts[i % 8]; return V(p[2], u, p[3]).normalize(); };
  const y0 = y - h / 2, y1 = y + h / 2 - ease, y2 = y + h / 2, up = V(0, 1, 0);
  for (let i = 0; i < 8; i++) {
    B.quad(at(i, y0, 0), at(i + 1, y0, 0), at(i + 1, y1, 0), at(i, y1, 0), col, nn(i, 0), nn(i + 1, 0), nn(i + 1, 0), nn(i, 0));
    B.quad(at(i, y1, 0), at(i + 1, y1, 0), at(i + 1, y2, ease), at(i, y2, ease), col, nn(i, 0.3), nn(i + 1, 0.3), nn(i + 1, 1), nn(i, 1));
  }
  const dn = V(0, -1, 0);   // (a lid has an underside)
  for (let i = 0; i < 3; i++) { B.quad(at(i, y2, ease), at(i + 1, y2, ease), at(6 - i, y2, ease), at(7 - i, y2, ease), col, up, up, up, up);
    if (h < 0.12) B.quad(at(i, y0, 0), at(7 - i, y0, 0), at(6 - i, y0, 0), at(i + 1, y0, 0), col, dn, dn, dn, dn); }
  return B;
}
