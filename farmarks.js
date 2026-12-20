// Tidewright: the far landmarks of the low islands (Phase 14, I-06). A low island (Driftwood Key, Palm Ring, the Tangle Isles,
// Lantern Cays, Gullhaven, the Skerries, the Ringwater motus) is only a few metres high; from 2.5 km its land is all but gone in
// the haze and nothing told the eye where it lay. What a sailor really picks out first is what stands up from it or lies
// bright along it: the palm crowns above the horizon, the lighthouse, the white line of surf on the reef, the birds over a rock,
// a pale band of spray and glare along the waterline. Each island's buildFar (islands/*.js, the regions' islands) builds these
// from its own shape here, in its far version, so they swap out with it when the near island loads.
//
//   markAir(group, names)       the far meshes named (default the tree crowns, far-fur and far-props) take the landmark air below
//   farMarks(I, H, o) -> Mesh   one merged, soft mesh (one draw call) of the island's band, surf and birds; null when it has none
//      o.coast  closed sea-level lines (shore.js traceLines) the band runs round (their outer hull)
//      o.band   { h, color, alpha } the pale band (false: none)
//      o.reef   reef-crest lines; the surf breaks along the stretches with deep water outside
//      o.surf   { h, color, alpha, deep }
//      o.birds  [{ x, z, y, r, n, span, color }] a cloud of birds wheeling over a spot
//   farTower(x, y, z, o) -> Mesh   a lighthouse silhouette in the landmark air (Lantern Cays)
//   warmMarks() -> [Mesh]       stand-ins for the prewarm (both programs)
//   markHaze(dist, camY, y, near, far, P) the landmark air in JS (tests): the haze a landmark takes, 0..1
//
// The landmark air: everything far off takes the distance haze (at most uHazeP.z of it: 0.88 on a clear day) and, low over the
// sea, the melt into the sea mist at its foot (horizon.js twFarHaze), which past 2 km swallows anything a few metres high. A
// landmark keeps the distance haze but not that melt, out to about 4 km, and then takes it back by 7 km: so it shows at 2.5 km
// as the island's own ground shows at 1.2 km, and no clearer. Up to 1.1 km it is exactly the ground's haze, so nothing changes
// where the near island takes over. Fog and rain thicken it as they thicken everything (uHazeP.z up to 0.985), and the range
// it holds to shrinks with the air's density (uHazeP.x), so on a thick day nothing shows that the ground would not show.
// Nothing here is a marker: every piece is a thing that is really there in the near island (its palms, its tower, its reef,
// its colony), drawn a little clearer than the air would let it be.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

export const MARK = {
  ramp: [1100, 2000],      // m: from the ground's haze to the landmark air
  fade: [4000, 7000],      // m (at the air's usual density): back to the ground's haze
  near: [1000, 1700],      // m: the soft pieces (band, surf, birds) fade out closer in than this (the near island has its own)
};
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The haze line of shared.js's toon fog block that the landmark air replaces (tests/isle/farmarks-node.mjs checks it is there).
export const HAZE_LINE = 'twHk = max(twHk * uHazeP.z, twFh);';
const MARK_GLSL = (soft) => `${HAZE_LINE}
        {   // farmarks.js: the landmark air
          float twMf = smoothstep(${MARK.ramp[0].toFixed(1)}, ${MARK.ramp[1].toFixed(1)}, twHd) * (1.0 - smoothstep(${MARK.fade[0].toFixed(1)}, ${MARK.fade[1].toFixed(1)}, twHd * max(uHazeP.x, 0.5)));
          twHk = mix(twHk, min(twHk, uHazeP.z), twMf);
          ${soft ? `gl_FragColor.a *= smoothstep(${MARK.near[0].toFixed(1)}, ${MARK.near[1].toFixed(1)}, twHd);` : ''}
        }`;
/** The landmark air in JS (the same terms as MARK_GLSL), given the ground's haze hk at that point, its distance and the air
 *  (uHazeP: density, scale height, most hazed): for the tests. */
export function markHaze(hk, dist, P) {
  const mf = ss(MARK.ramp[0], MARK.ramp[1], dist) * (1 - ss(MARK.fade[0], MARK.fade[1], dist * Math.max(P[0], 0.5)));
  return hk + (Math.min(hk, P[2]) - hk) * mf;
}

function patch(mat, soft) {
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base.call(mat, sh, r);
    const f = sh.fragmentShader.replace(HAZE_LINE, MARK_GLSL(soft));
    if (f === sh.fragmentShader) console.warn('farmarks: the toon haze line was not found; the landmarks take the plain air');
    sh.fragmentShader = f;
  };
  return mat;
}
let SOLID = null, SOFT = null;
/** The opaque landmark material: shore.js mats().solid (vertex colours, toon light) in the landmark air. */
export function markMaterial() {
  return SOLID || (SOLID = patch(makeToonMaterial({ vertexColors: true, key: 'farmark' }), false));
}
/** The soft one: vertex alpha, no depth write, drawn after the sea (ocean.js water is renderOrder 1); birds wheel (aBird). */
export function markSoftMaterial() {
  if (SOFT) return SOFT;
  SOFT = patch(makeToonMaterial({ vertexColors: true, key: 'farmark-soft', onShader: (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBird;')
      // aBird: (radius of the circle, phase, angular speed, wing): the bird's point circles the colony's centre, its wings beat
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (aBird.x > 0.0) { float twBa = aBird.y + uTwT * aBird.z; transformed += vec3(sin(twBa) * aBird.x, sin(twBa * 2.3 + aBird.y) * 3.0 + aBird.w * sin(uTwT * 9.0 + aBird.y * 7.0), cos(twBa) * aBird.x); }`);
  } }), true);
  SOFT.transparent = true; SOFT.depthWrite = false;
  return SOFT;
}

/** Give the far meshes named (crowns and props) the landmark air. Returns how many it switched. */
export function markAir(group, names = ['far-fur', 'far-props']) {
  let n = 0; const m = markMaterial();
  group.traverse((o) => { if (o.isMesh && names.includes(o.name) && !Array.isArray(o.material)) { o.material = m; n++; } });
  return n;
}

// ───────────────────────── the soft mesh ─────────────────────────
class Soft {
  constructor() { this.pos = []; this.col = []; this.bird = []; this.reach = 0; }
  tri(a, b, c) { for (const v of [a, b, c]) { this.pos.push(v[0], v[1], v[2]); this.col.push(v[3], v[4], v[5], v[6]); this.bird.push(...(v[7] || [0, 0, 0, 0])); } }
  // a quad facing the side `out` points to (x, z), so the back half of a ring is culled and nothing doubles up
  quad(a, b, c, d, out) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
    if (nx * out[0] + nz * out[1] >= 0) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, c, b); this.tri(a, d, c); }
  }
  mesh(name) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));   // lit as the sea is: from above
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setAttribute('aBird', new THREE.Float32BufferAttribute(this.bird, 4));
    g.computeBoundingSphere(); g.boundingSphere.radius += this.reach + 6;   // the birds' circles
    const m = new THREE.Mesh(g, markSoftMaterial()); m.name = name; m.renderOrder = 1.2;   // after the water (1), under the wakes (1.5)
    m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.staticMatrix = true;
    return m;
  }
}
const colOf = (c) => (c && c.isColor ? c : new THREE.Color(c));

/** Convex hull (x, z) of a list of points [x, z, ...], counter-clockwise (Andrew's monotone chain). */
export function hull(flat) {
  const p = []; for (let i = 0; i + 1 < flat.length; i += 2) p.push([flat[i], flat[i + 1]]);
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}
// points every ds m round a closed polygon
function ringPts(poly, ds) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / ds));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  return out;
}

/** The pale band along the waterline: a soft ribbon round the outer hull of the island's shore, a little out to sea. */
function band(B, lines, o) {
  const all = []; for (const L of lines) for (let i = 0; i < L.pts.length; i++) all.push(L.pts[i]);
  const hp = hull(all); if (hp.length < 3) return 0;
  let cx = 0, cz = 0; for (const q of hp) { cx += q[0]; cz += q[1]; } cx /= hp.length; cz /= hp.length;
  const off = o.off ?? 6, h = o.h ?? 4, a0 = o.alpha ?? 0.55, c = colOf(o.color ?? '#f3efe4');
  const ring = ringPts(hp, o.ds ?? 24).map(([x, z]) => { const dx = x - cx, dz = z - cz, l = Math.hypot(dx, dz) || 1; return [x + dx / l * off, z + dz / l * off, dx / l, dz / l]; });
  const rows = [[-0.4, a0 * 0.7], [h * 0.3, a0], [h, 0]];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length], out = [p[2] + q[2], p[3] + q[3]];
    for (let r = 0; r + 1 < rows.length; r++) {
      const [y0, al0] = rows[r], [y1, al1] = rows[r + 1];
      B.quad([p[0], y0, p[1], c.r, c.g, c.b, al0], [q[0], y0, q[1], c.r, c.g, c.b, al0], [q[0], y1, q[1], c.r, c.g, c.b, al1], [p[0], y1, p[1], c.r, c.g, c.b, al1], out);
    }
  }
  return ring.length;
}

/** The surf on the reef: a low white comber standing along the crest where deep water lies outside it, its foam running back over the flat. */
function surf(B, H, lines, o) {
  const h = o.h ?? 1.1, a0 = o.alpha ?? 0.9, c = colOf(o.color ?? '#ffffff'), deep = o.deep ?? -3, ds = o.ds ?? 12, e = 3;
  let n = 0;
  for (const L of lines) {
    const P = L.pts, cnt = P.length / 2, pts = [];
    for (let i = 0; i < cnt; i++) {
      const x = P[i * 2], z = P[i * 2 + 1];
      if (pts.length && Math.hypot(x - pts[pts.length - 1][0], z - pts[pts.length - 1][1]) < ds && i < cnt - 1) continue;
      const h0 = H(x, z) ?? 0, gx = ((H(x + e, z) ?? h0) - (H(x - e, z) ?? h0)), gz = ((H(x, z + e) ?? h0) - (H(x, z - e) ?? h0)), gl = Math.hypot(gx, gz) || 1;
      const ox = -gx / gl, oz = -gz / gl;   // downhill: out to the deep water
      const ok = (H(x + ox * 40, z + oz * 40) ?? -99) < deep;
      pts.push([x, z, ox, oz, ok]);
    }
    if (L.closed && pts.length > 2) pts.push(pts[0]);
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1]; if (!p[4] || !q[4]) continue;
      const f = (s, d, y, al) => [s[0] + s[2] * d, y, s[1] + s[3] * d, c.r, c.g, c.b, al], out = [p[2] + q[2], p[3] + q[3]];
      B.quad(f(p, 2.5, 0.05, a0 * 0.8), f(q, 2.5, 0.05, a0 * 0.8), f(q, 0, h, a0), f(p, 0, h, a0), out);          // the face of the comber
      B.quad(f(p, 0, h, a0), f(q, 0, h, a0), f(q, -9, 0.12, 0), f(p, -9, 0.12, 0), [-out[0], -out[1]]);           // its foam over the flat
      n++;
    }
  }
  return n;
}

/** Birds over a colony: small dark Vs wheeling round its centre, wings beating. */
function birds(B, o, seed) {
  let s = (seed * 2654435761) >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const c = colOf(o.color ?? '#3a3f44'), n = o.n ?? 120, R = o.r ?? 60;
  for (let i = 0; i < n; i++) {
    const rr = R * (0.25 + 0.75 * Math.sqrt(rnd())), ph = rnd() * Math.PI * 2, w = (0.08 + rnd() * 0.1) * (rnd() < 0.5 ? 1 : -1), y = o.y + (rnd() - 0.3) * (o.dy ?? 30);
    const sp = (o.span ?? 1.8) * (0.8 + rnd() * 0.4), hw = sp / 2, a = rnd() * Math.PI * 2, ex = Math.cos(a) * hw, ez = Math.sin(a) * hw, wing = sp * 0.35;
    const cx = o.x, cz = o.z, col = (k) => [c.r * k, c.g * k, c.b * k, 1];
    const v = (dx, dy, dz, tip) => [cx + dx, y + dy, cz + dz, ...col(1), [rr, ph, w, tip ? wing : 0]];
    // two thin wings from the body, each a triangle standing a little up so it shows from the side and from below
    const w1 = [v(0, 0, 0), v(ex, 0.25, ez, true), v(ex * 0.5, -0.12, ez * 0.5)], w2 = [v(0, 0, 0), v(-ex * 0.5, -0.12, -ez * 0.5), v(-ex, 0.25, -ez, true)];
    for (const t of [w1, w2]) { B.tri(t[0], t[1], t[2]); B.tri(t[0], t[2], t[1]); }   // both faces (the soft material culls back faces)
    B.reach = Math.max(B.reach, rr + 4);
  }
  return n;
}

/** The island's soft landmarks as one mesh (or null). Its stats are on userData: band segments, surf segments, birds. */
export function farMarks(I, H, o = {}) {
  const B = new Soft(), st = { band: 0, surf: 0, birds: 0 };
  if (o.coast && o.band !== false) st.band = band(B, o.coast, o.band || {});
  if (o.reef && o.reef.length) st.surf = surf(B, H, o.reef, o.surf || {});
  if (o.birds) o.birds.forEach((b, k) => { st.birds += birds(B, b, (I.seed || 1) * 31 + k); });
  const m = B.mesh('farmarks-' + I.id); if (m) m.userData.marks = st;
  return m;
}

/** A lighthouse as it stands from afar (whitewashed, a red band, the dark lantern), in the landmark air. o.scale widens it a
 *  little so it covers a plain far copy standing in the same place (lighthouse.js lh-far: twelve sides, as here). */
export function farTower(x, y, z, o = {}) {
  const s = o.scale ?? 1, H = o.h ?? 15, r0 = (o.r0 ?? 3.25) * s, r1 = (o.r1 ?? 2.65) * s, lant = o.lant ?? 2.6, ri = (o.ri ?? 2.05) * s;
  const parts = [
    [new THREE.CylinderGeometry(r0 - (r0 - r1) * 0.6, r0, H * 0.6, 12, 1, true), y + H * 0.3, '#ece6d6'],
    [new THREE.CylinderGeometry(r0 - (r0 - r1) * 0.8, r0 - (r0 - r1) * 0.6, H * 0.2, 12, 1, true), y + H * 0.7, '#b5523f'],
    [new THREE.CylinderGeometry(r1, r0 - (r0 - r1) * 0.8, H * 0.2, 12, 1, true), y + H * 0.9, '#ece6d6'],
    [new THREE.CylinderGeometry(ri, ri, lant, 12, 1), y + H + lant / 2, '#5d6a68'],
    [new THREE.ConeGeometry(ri + 0.15 * s, 1.3, 12), y + H + lant + 0.65, '#2f3d3b'],
  ];
  const pos = [], col = [];
  for (const [g0, cy, hex] of parts) {
    const g = g0.toNonIndexed(), p = g.attributes.position, c = new THREE.Color(hex);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i) + x, p.getY(i) + cy, p.getZ(i) + z); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, markMaterial()); m.name = 'far-tower'; m.updateMatrix(); m.matrixAutoUpdate = false; m.userData.staticMatrix = true;
  return m;
}

/** Stand-ins for the prewarm: one mesh per program (the soft one with its vertex alpha and birds). */
export function warmMarks() {
  const B = new Soft(); B.tri([0, 0, 0, 1, 1, 1, 1], [1, 0, 0, 1, 1, 1, 1], [0, 0, 1, 1, 1, 1, 1]);
  const soft = B.mesh('prewarm-farmarks-soft');
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(9).fill(1), 3));
  const solid = new THREE.Mesh(g, markMaterial()); solid.name = 'prewarm-farmarks';
  return [solid, soft];
}
