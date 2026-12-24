// Tidewright: the drowned church and the drowned temple under water (opensea-places.js places them and draws what stands above it).
//   stoneMaterial()                      cut stone long under water: silt and turf on what lies flat, weed stains down the faces, crusts here and there
//   masonry(q, b, o), arch(q, b, o)      a wall in courses with openings and a broken top; a pointed arch of cut stones
//   dressing(env, items)                 corals and sponges on them, made the first time a diver is under the water there
//   weeds(list)                          strands of kelp that lean with the swell
//   church(k), temple(k)                 the two places' own stonework; k: what opensea-places.js hands over
// A wall lies along a line in a place's own frame: q(s, o, y) gives the world position s metres along it and o metres out of it.
import * as THREE from 'three';
import * as P from './poi-props.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { stoneLook } from './coral-look.js';
import { createCoralPatch } from './corals.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

let STONE = null;
export function stoneMaterial() {
  if (STONE) return STONE;
  STONE = makeToonMaterial({ vertexColors: true, key: 'sunk-stone', onShader: (sh) => stoneLook(sh) }); STONE.userData.shared = true;   // (shared: landmarks.js leaves it alone when it puts a place away)
  return STONE;
}
/** The stone takes its pattern from where it lies in its own mesh: that is counted from the place's middle, for thousands of metres from the world's the figures are too coarse and the pattern broke into little squares. */
export const stone = (mesh) => {
  const g = mesh.geometry; g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).round(); g.translate(-c.x, -c.y, -c.z); g.computeBoundingSphere(); mesh.position.add(c); mesh.updateMatrix(); mesh.material = stoneMaterial(); return mesh;
};

/** A wall. o: len; y0(s) its foot, top(s) its broken top; ry its heading; thick; h course height; holes [{ s, w, sill, spring, apex }]; cols(y, q) a colour; rough: block shapes for the crown. */
export function masonry(q, b, { len, y0, top, ry, thick = 0.8, h = 0.6, holes = [], cols, rng, rough }) {
  const lo = Math.min(y0(0), y0(len / 2), y0(len)) - 0.3; let hi = lo; for (let s = 0; s <= len; s += 0.5) hi = Math.max(hi, top(s));
  for (let c = 0; lo + c * h < hi; c++) {
    const y = lo + (c + 0.5) * h; let s = 0, first = c % 2 ? 0.55 : 1.1;
    while (s < len - 0.05) {
      let e = Math.min(len, s + (first || 0.95 + rng() * 0.45)); first = 0; if (len - e < 0.4) e = len;
      let a = s, z = e; s = e; const m = (a + z) / 2, T = top(m); if (y + h * 0.3 > T || y + h * 0.5 < y0(m) - 0.25) continue;
      for (const o of holes) { const w = halfAt(o, y); if (w > 0) { if (a > o.s - w && z < o.s + w) { z = a; break; } if (a < o.s - w && z > o.s - w) z = o.s - w; else if (a < o.s + w && z > o.s + w) a = o.s + w; } }
      if (z - a < 0.12) continue;
      const crown = y + h * 1.3 > T, o = (rng() - 0.5) * 0.07, p = q((a + z) / 2, o, y);
      b.add(crown && rough ? rough[(rng() * 2) | 0] : P.boxG(), p.x, y - (crown ? 0.03 : 0), p.z, { ry: ry + (crown ? (rng() - 0.5) * 0.16 : 0), rz: crown ? (rng() - 0.5) * 0.1 : 0, sx: z - a - 0.035, sy: h - 0.035, sz: thick + (crown ? 0.04 : 0), color: cols(y, rng), jitter: 0.05 });
    }
  }
}
const halfAt = (o, y) => (y < o.sill || y > o.apex ? 0 : y < o.spring ? o.w : o.w * (1 - Math.pow((y - o.spring) / (o.apex - o.spring), 1.7)));
/** The dressed stones round an opening (holes above), its sill, and bars of tracery in it. bars: 0 none, 1 whole, 2 broken. */
export function arch(q, b, o, { ry, thick = 1, col, bars = 0, rng, jambs = true, n = 5, size = 0.34 }) {
  const put = (s, y, tilt, sx, sy, sz = thick, c = col) => { const p = q(s, 0, y); b.add(P.boxG(), p.x, y, p.z, { ry, rz: tilt, order: 'YXZ', sx, sy, sz, color: c, jitter: 0.05 }); };
  if (jambs) for (let y = o.sill; y < o.spring - 0.1; y += 0.62) for (const e of [-1, 1]) { const hh = Math.min(0.62, o.spring - y); put(o.s + e * (o.w + size * 0.4), y + hh / 2, 0, size + ((y / 0.62 | 0) % 2 ? 0.16 : 0), hh - 0.03); }
  for (let k = 0; k < n; k++) for (const e of [-1, 1]) { const y0 = o.spring + (o.apex - o.spring) * k / n, y1 = o.spring + (o.apex - o.spring) * (k + 1) / n, w0 = halfAt(o, y0 + 1e-4), w1 = halfAt(o, y1 - 1e-4) * (k < n - 1 ? 1 : 0), a = Math.atan2(w0 - w1, y1 - y0); put(o.s + e * ((w0 + w1) / 2 + size * 0.42 * Math.cos(a)), (y0 + y1) / 2 + size * 0.42 * Math.sin(a), e * a, size, Math.hypot(w0 - w1, y1 - y0) + 0.05); }
  if (bars) { const t = 0.13, H = o.apex - o.spring; put(o.s, o.sill + 0.02, 0, o.w * 2 + 0.7, 0.24, thick + 0.24); put(o.s, (o.sill + o.spring) / 2 + 0.1, 0, t, o.spring - o.sill, 0.2); if (bars === 1 || rng() < 0.5) for (const e of [-1, 1]) { put(o.s + e * o.w * 0.3, o.spring + H * 0.26, -e * 0.75, t, H * 0.62, 0.18); if (bars === 1) put(o.s + e * o.w * 0.34, o.spring + H * 0.32, e * 0.55, t * 0.8, H * 0.5, 0.16); } }
}

// ---------- what grows on them ----------
/**
 * items: [{ kind, x, y, z, up?, s?, c?, ry? }] for corals.js createCoralPatch. Nothing is made until a diver is under the water here; then a
 * kind a frame. standIn: a mesh drawn only from above the water, where these are not.
 */
export function dressing(env, items, standIn = null) {
  const g = new THREE.Group(), by = new Map(), live = []; g.name = 'sunk-growth'; for (const it of items) { if (!by.has(it.kind)) by.set(it.kind, []); by.get(it.kind).push(it); }
  const wait = [...by.values()]; let last = 0;
  g.userData.tick = (t) => {
    const under = SHARED.uw.value.x > 0.5 && !!env.camera, dt = clamp(t - last, 0, 0.1); last = t; if (under && wait.length) live.push(createCoralPatch({ items: wait.pop(), parent: g, lod: true, seed: 5 + live.length }));
    const done = under && !wait.length; g.visible = done; if (standIn) standIn.visible = !done;
    if (under) for (const p of live) p.update(env.camera, dt);
  };
  g.userData.drop = () => { for (const p of live) p.dispose(); live.length = 0; wait.length = 0; };
  g.userData.count = items.length; g.userData.grow = () => { while (wait.length) live.push(createCoralPatch({ items: wait.pop(), parent: g, lod: true })); return live; };   // (tests)
  return g;
}

let WEED = null;
export function weedMaterial() { return WEED || (WEED = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'sunk-weed', onShader(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += vec3(0.5, 0.0, 0.32) * aSway * sin(uTwT * 0.8 + position.x * 0.21 + position.z * 0.17 + aSway * 1.6);');
} }), WEED.userData.shared = true, WEED); }
/** Kelp and wrack: [x, y, z, height, width]. Each strand is one ribbon with a frilled edge, dark at its foot and golden toward its tip. */
export function weeds(list, rng) {
  const pos = [], nor = [], col = [], sway = [], idx = [], lo = new THREE.Color('#3d3a18'), hi = new THREE.Color('#a08a34'), c = new THREE.Color();
  for (const [x, y, z, H, W] of list) for (let q = 0, m = 2 + (rng() * 3 | 0); q < m; q++) {
    const a = rng() * TAU, n = Math.max(4, Math.round(H * 2)), h = H * (0.65 + rng() * 0.45), l = 0.25 + rng() * 0.5, tw = rng() * TAU, base = pos.length / 3, fx = x + Math.sin(a) * 0.16, fz = z + Math.cos(a) * 0.16;
    for (let i = 0; i <= n; i++) { const t = i / n, yaw = tw + t * 2.2, w = W * (i === n ? 0.15 : Math.sin(Math.PI * (0.16 + 0.74 * t))) * (i % 2 ? 1.12 : 0.86), px = fx + Math.sin(a) * l * t * t * h * 0.5 + 0.09 * Math.sin(t * 9 + tw), pz = fz + Math.cos(a) * l * t * t * h * 0.5 + 0.09 * Math.cos(t * 8 + tw); c.copy(lo).lerp(hi, 0.15 + 0.85 * t).multiplyScalar(0.85 + 0.3 * rng());
      for (const e of [-1, 0, 1]) { pos.push(px + Math.cos(yaw) * w * e, y - 0.1 + h * t, pz - Math.sin(yaw) * w * e); nor.push(Math.sin(yaw) * 0.8, 0.6, Math.cos(yaw) * 0.8); const k = e ? 1.12 : 0.74; col.push(c.r * k, c.g * k, c.b * k); sway.push(t * t * h * 0.32); } }
    for (let i = 0; i < n; i++) for (const e of [0, 1]) { const p = base + i * 3 + e; idx.push(p, p + 1, p + 4, p, p + 4, p + 3); }
  }
  const g = new THREE.BufferGeometry(); for (const [k, A, n] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['aSway', sway, 1]]) g.setAttribute(k, new THREE.Float32BufferAttribute(A, n)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 1.5;
  const m = new THREE.Mesh(g, weedMaterial()); m.receiveShadow = true; m.name = 'sunk-weeds'; return m;
}

// ================================================================ the church: nave, porch and churchyard of the drowned steeple
/** k: { b, env, rng, W(u, v), yaw, T0, hw, clock, BLOCKS, rod, rubble }. Returns { boxes, items, strands }. A generator. */
export function* church({ b, env, rng, W, yaw, T0, hw, clock, BLOCKS, rod, rubble }) {
  const G = env.G, g = (u, v) => { const p = W(u, v); return G(p.x, p.z); }, boxes = [], items = [], strands = [];
  const ASH = ['#99917c', '#a39a84', '#8d8672'], LOW = ['#6f7461', '#7a7c67'], CUT = '#b3a98f', cols = (y, q) => (y < T0 + 1.1 + q() * 0.7 ? LOW[(q() * 2) | 0] : ASH[(q() * 3) | 0]);
  const V0 = 3.4, V1 = 24, U = 5.4, SILL = -5.85, SPR = -4.55, APX = -3.4, WIN = [6.4, 11.4, 16.4, 21.2];
  // how much of each side still stands: whole by the tower or by the gable, breached between
  const step = (v, a, z) => clamp((v - a) / (z - a), 0, 1), top = { [-1]: (v) => -2.9 - 2.9 * Math.min(step(v, 8.6, 11), 1 - step(v, 13.6, 14.6)) - 0.3 * Math.sin(v * 1.7), [1]: (v) => -2.9 - 3.3 * Math.min(1, 1 - step(v, 7.8, 9.6)) * step(v, 3.2, 5) - 0.35 * Math.sin(v * 2.1 + 1) };
  for (const e of [-1, 1]) {
    const q = (s, o, y) => ({ ...W(e * (U + o), V0 + s), y }), T = (s) => top[e](V0 + s), ry = yaw + Math.PI / 2, F = (s) => g(e * U, V0 + s), holes = WIN.filter((v) => top[e](v) > -5.6).map((v) => ({ s: v - V0, w: 0.82, sill: SILL, spring: SPR, apex: APX }));
    masonry(q, b, { len: V1 - V0, y0: F, top: T, ry, thick: 0.78, h: 0.58, holes, cols, rng, rough: BLOCKS }); if (clock.over()) yield;
    for (const h of holes) if (T(h.s) > APX - 0.2) arch(q, b, h, { ry, thick: 0.95, col: CUT, bars: rng() < 0.6 ? 1 : 2, rng });
    // a plinth along its foot, and a buttress between the bays, in two stages with sloping heads
    for (let s = 0.5; s < V1 - V0; s += 1.9) { const p = q(s, 0.36, 0), y = F(s); if (T(s) > y + 0.5) b.add(P.boxG(), p.x, y + 0.28, p.z, { ry, sx: 1.86, sy: 0.7, sz: 0.42, color: LOW[(rng() * 2) | 0] }); }
    for (const v of [4.1, 8.9, 13.9, 18.9, 23.4]) { const H = top[e](v), y = g(e * (U + 1), v); if (H < -4.8) continue; const put = (o, y0, y1, sz) => { const p = q(v - V0, o, 0), n = Math.max(1, Math.round((y1 - y0) / 0.62)), h = (y1 - y0) / n; for (let c = 0; c < n; c++) b.add(P.boxG(), p.x, y0 + (c + 0.5) * h, p.z, { ry, sx: 0.82 - (c % 2) * 0.05, sy: h - 0.03, sz, color: c < 1 ? LOW[0] : cols(y0 + c * h, rng) }); const r = q(v - V0, o + 0.05, 0); b.add(P.boxG(), r.x, y1 + 0.08, r.z, { ry, rx: e * 0.6, order: 'YXZ', sx: 0.95, sy: 0.16, sz: sz * 1.2, color: CUT }); };
      put(0.85, y - 0.2, -5.0, 1.0); if (H > -4) put(0.62, -4.9, -3.9, 0.55); }
    if (clock.over()) yield;
    // solid where it stands: a low wall under the windows, a pier between them
    const cut = [V0, ...WIN, V1]; for (let k = 0; k < cut.length - 1; k++) { const a = cut[k] + (k ? 0.82 : 0), z = cut[k + 1] - (k < cut.length - 2 ? 0.82 : 0), m = (a + z) / 2, H = Math.min(top[e](a), top[e](z)), p = W(e * U, m); if (H > T0 + 0.6) boxes.push({ x: p.x, z: p.z, y: (T0 - 0.6 + H) / 2, hx: 0.42, hy: (H - T0 + 0.6) / 2, hz: (z - a) / 2, ry: yaw }); }
    for (const v of WIN) { const H = Math.min(SILL, top[e](v)), p = W(e * U, v); if (H > T0 + 0.4) boxes.push({ x: p.x, z: p.z, y: (T0 - 0.6 + H) / 2, hx: 0.42, hy: (H - T0 + 0.6) / 2, hz: 0.82, ry: yaw }); }
    for (let k = 0; k < 40; k++) { const v = V0 + 0.5 + rng() * (V1 - V0 - 1), H = top[e](v), p = q(v - V0, (rng() < 0.7 ? 1 : -1) * 0.42, 0), sd = rng() < 0.4, nx = W(e, 0).x - W(0, 0).x, nz = W(e, 0).z - W(0, 0).z;
      if (sd) { const r = q(v - V0, (rng() - 0.5) * 0.4, 0); items.push({ kind: rng() < 0.45 ? 'anemone' : rng() < 0.5 ? 'tube' : 'whip', x: r.x, y: H + 0.04, z: r.z, s: 0.34 + rng() * 0.3 }); }
      else { const y = T0 + 0.5 + rng() * Math.max(0.3, H - T0 - 0.8); if (WIN.some((w) => Math.abs(w - v) < 1.3) && y > SILL - 0.2) continue; const o = p.x === undefined ? 1 : Math.sign((p.x - W(e * U, v).x) * nx + (p.z - W(e * U, v).z) * nz); items.push({ kind: rng() < 0.6 ? 'cup' : 'encrust', x: p.x, y, z: p.z, up: { x: nx * o, y: 0.1, z: nz * o }, s: 0.55 + rng() * 0.6 }); } }
  }
  // the east gable under water: its great window's foot, a door each side of the altar gone, corner buttresses
  { const q = (s, o, y) => ({ ...W(-U + s, 24 + o), y }); masonry(q, b, { len: U * 2, y0: (s) => g(-U + s, 24), top: () => -1.25, ry: yaw, thick: 0.78, h: 0.58, holes: [{ s: U, w: 1.05, sill: -9, spring: -5.2, apex: -3.9 }], cols, rng }); arch(q, b, { s: U, w: 1.05, sill: T0, spring: -5.2, apex: -3.9 }, { ry: yaw, thick: 1.1, col: CUT, n: 6, size: 0.42, rng });
    for (const e of [-1, 1]) for (let c = 0; c < 9; c++) { const p = W(e * (U + 0.35), 24.35); b.add(P.boxG(), p.x, T0 + c * 0.54 + 0.2, p.z, { ry: yaw + e * Math.PI / 4, sx: 1.0, sy: 0.59, sz: 1.7 - c * 0.09, color: c < 2 ? LOW[c] : c % 2 ? CUT : ASH[c % 3] }); } }
  if (clock.over()) yield;
  // the west door in the tower's foot
  arch((s, o, y) => ({ ...W(s, -hw - 0.05 + o), y }), b, { s: 0, w: 0.95, sill: T0 - 0.1, spring: -5.45, apex: -4.3 }, { ry: yaw, thick: 0.7, col: CUT, n: 6, size: 0.44, rng });
  arch((s, o, y) => ({ ...W(s, -hw - 0.35 + o), y }), b, { s: 0, w: 1.4, sill: T0 - 0.1, spring: -5.45, apex: -3.8 }, { ry: yaw, thick: 0.4, col: ASH[1], n: 6, size: 0.36, rng });
  // the arcade: two rows of piers, and three of the arches between them still up
  const PV = [7.2, 12, 16.8, 21.6], CAP = -4.7; for (const e of [-1, 1]) PV.forEach((v, i) => { const p = W(e * 2.75, v), y = G(p.x, p.z), whole = e < 0 ? i > 0 : i < 2 || i === 3, H = whole ? CAP - y : 0.9 + rng() * 1.1; if (i === 0 && e < 0) return;
    b.add(P.boxG(), p.x, y + 0.1, p.z, { ry: yaw, sx: 1.35, sy: 0.5, sz: 1.35, color: LOW[0] }); const n = Math.max(1, Math.round(H / 0.8)); for (let c = 0; c < n; c++) b.add(P.cylG(), p.x, y + 0.3 + (c + 0.5) * (H - 0.3) / n, p.z, { ry: c, sx: 0.92, sy: (H - 0.3) / n - 0.03, sz: 0.92, color: c < 1 ? LOW[1] : ASH[c % 3] });
    if (whole) { b.add(P.cylG(), p.x, CAP + 0.1, p.z, { sx: 1.2, sy: 0.22, sz: 1.2, color: CUT }); b.add(P.boxG(), p.x, CAP + 0.3, p.z, { ry: yaw, sx: 1.25, sy: 0.24, sz: 1.25, color: CUT }); items.push({ kind: rng() < 0.6 ? 'cup' : 'encrust', x: p.x + 0.46 * Math.sin(i * 2), y: y + 1.6, z: p.z + 0.46 * Math.cos(i * 2), up: { x: Math.sin(i * 2), y: 0.1, z: Math.cos(i * 2) }, s: 0.7 }); } else { b.add(BLOCKS[0], p.x, y + H + 0.1, p.z, { ry: 1, sx: 1, sy: 0.4, sz: 1, color: ASH[1] }); items.push({ kind: 'anemone', x: p.x, y: y + H + 0.26, z: p.z, s: 0.5 }); } });
  for (const [e, i] of [[-1, 1], [-1, 2], [1, 0]]) { const a = PV[i], z = PV[i + 1], h = { s: (a + z) / 2, w: (z - a) / 2 - 0.5, sill: CAP + 0.4, spring: CAP + 0.42, apex: CAP + 1.75 }, q = (s, o, y) => ({ ...W(e * 2.75 + o, s), y }); arch(q, b, h, { ry: yaw + Math.PI / 2, thick: 0.72, col: CUT, n: 7, size: 0.46, jambs: false, rng }); for (let k = 0; k < 3; k++) { const p = q(h.s + (rng() - 0.5) * 1.6, 0, 0); items.push({ kind: rng() < 0.5 ? 'tube' : 'anemone', x: p.x, y: CAP + 2.05 - Math.abs(k - 1) * 0.1, z: p.z, s: 0.32 + rng() * 0.2 }); } }
  if (clock.over()) yield;
  // the roof came down in one piece here and there: pairs of rafters on their tie, the ridge fallen between them; and the altar where it was
  for (const [v, tip, y] of [[9.4, 0.5, 0.5], [14.6, -0.35, 0.2], [18.6, 0.2, 0.9]]) { const at = (u, dv, h) => { const p = W(u, v + dv + h * tip); return [p.x, G(p.x, p.z) + y + h * 0.75, p.z]; }; rod(b, ...at(-4.4, 0, 0), ...at(4.2, 0.4, 0), 0.15, '#5a4c39', P.boxG()); rod(b, ...at(-4.2, 0, 0), ...at(-0.2, 0.2, 3), 0.13, '#54472f', P.boxG()); if (tip > 0) rod(b, ...at(4, 0.4, 0), ...at(0.1, 0.2, 3), 0.13, '#5f503a', P.boxG()); rod(b, ...at(-2.2, 0.1, 0), ...at(-2, 0.1, 1.6), 0.1, '#54472f', P.boxG()); }
  { const p = W(0, 21.6), y = G(p.x, p.z); for (const [h, sx, sy, sz, c] of [[0.12, 4.4, 0.3, 2.6, LOW[1]], [0.75, 2.3, 1, 1, ASH[0]], [1.3, 2.7, 0.18, 1.3, CUT]]) b.add(P.boxG(), p.x, y + h, p.z, { ry: yaw, sx, sy, sz, color: c }); }
  // the churchyard: headstones in rows, crosses, two table tombs; the low wall round it, and its gate
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { if (rng() < 0.16) continue; const p = W(9.6 + r * 3 + rng() * 0.5, 2 + k * 3 + rng() * 0.6), y = G(p.x, p.z), h = 0.85 + rng() * 0.5, kind = rng(), ry = yaw + (rng() - 0.5) * 0.22, rx = (rng() - 0.4) * 0.26, c = ['#8a8a74', '#7c8069', '#97917b'][(rng() * 3) | 0], N = [Math.sin(ry), Math.cos(ry)], up = (d) => [p.x + N[0] * d * Math.sin(rx), y + d * Math.cos(rx) - 0.08, p.z + N[1] * d * Math.sin(rx)], put = (geo, d, o) => { const a = up(d); b.add(geo, a[0], a[1], a[2], { ry, rx, order: 'YXZ', color: c, ...o }); };
    if (kind < 0.16) { b.add(P.boxG(), p.x, y + 0.3, p.z, { ry, sx: 0.9, sy: 0.75, sz: 1.8, color: c }); b.add(P.boxG(), p.x, y + 0.75, p.z, { ry, sx: 1.12, sy: 0.16, sz: 2.05, color: CUT }); items.push({ kind: 'anemone', x: p.x, y: y + 0.84, z: p.z, s: 0.4 }); continue; }
    if (kind < 0.42) { put(P.boxG(), 0.14, { sx: 0.75, sy: 0.4, sz: 0.5 }); put(P.boxG(), h * 0.85, { sx: 0.2, sy: h * 1.6, sz: 0.17 }); put(P.boxG(), h * 1.15, { sx: 0.82, sy: 0.2, sz: 0.17 }); }
    else { put(P.boxG(), h * 0.42, { sx: 0.78, sy: h * 0.95, sz: 0.17 }); const a = up(h * 0.88); b.add(P.cylG(), a[0], a[1], a[2], { ry, rx: rx + Math.PI / 2, order: 'YXZ', sx: 0.78, sy: 0.17, sz: 0.78, color: c }); }
    const q = W(9.6 + r * 3, 3.1 + k * 3); if (rng() < 0.5) b.add(BLOCKS[0], p.x + N[0] * 0.95, y + 0.04, p.z + N[1] * 0.95, { ry, sx: 0.95, sy: 0.28, sz: 1.7, color: '#7d7b63' }); if (rng() < 0.4) strands.push([q.x + rng(), G(q.x, q.z), q.z, 0.7 + rng() * 0.9, 0.09]);
    if (rng() < 0.4) { const a = up(h * 0.5); items.push({ kind: 'encrust', x: a[0] + N[0] * 0.09, y: a[1], z: a[2] + N[1] * 0.09, up: { x: N[0], y: 0.1, z: N[1] }, s: 0.42 + rng() * 0.2 }); } }
  if (clock.over()) yield;
  for (let k = 0, n = 74; k < n; k++) { const a = k / n * TAU, w = [7 + Math.sin(a) * 19, 11 + Math.cos(a) * 20]; if (Math.abs(a - 4.4) < 0.09 || rng() < 0.05 || (a > 1.2 && a < 1.5)) continue; const p = W(...w), y = G(p.x, p.z), ry = yaw + a, hi = Math.sin(a * 5) + rng() < 1.2; for (let c = 0; c < (hi ? 3 : 2); c++) b.add(c ? BLOCKS[(k + c) % 2] : P.boxG(), p.x, y + 0.08 + c * 0.36, p.z, { ry: ry + (rng() - 0.5) * 0.06, sx: 1.68, sy: 0.4, sz: 0.62 - c * 0.05, color: c ? ASH[(k + c) % 3] : LOW[k % 2] }); if (rng() < 0.3) items.push({ kind: rng() < 0.5 ? 'cup' : 'tube', x: p.x, y: y + (hi ? 1.02 : 0.66), z: p.z, s: 0.4 + rng() * 0.3 }); if (rng() < 0.25) strands.push([p.x + 0.6, y, p.z + 0.5, 1.4 + rng() * 2, 0.13]); }
  for (const da of [-0.11, 0.11]) { const a = 4.4 + da, p = W(7 + Math.sin(a) * 19, 11 + Math.cos(a) * 20), y = G(p.x, p.z); for (let c = 0; c < 4; c++) b.add(P.boxG(), p.x, y + 0.2 + c * 0.5, p.z, { ry: yaw + a, sx: 0.85, sy: 0.48, sz: 0.85, color: ASH[c % 3] }); b.add(P.boxG(), p.x, y + 2.1, p.z, { ry: yaw + a, sx: 1.1, sy: 0.2, sz: 1.1, color: CUT }); b.add(P.sphG(), p.x, y + 2.5, p.z, { sx: 0.7, sy: 0.7, sz: 0.7, color: CUT }); }
  // what fell lies where it fell: under the two breaches, along the walls, at the gable
  const heap = (u, v, r, n, s) => { const p = W(u, v); rubble(b, env, p.x, p.z, r, n, s, rng, ['#8d8672', '#7a7c67', '#99917c'], 0); }; heap(-6.2, 11.2, 2.6, 16, 1.2); heap(6.4, 6.6, 2.6, 16, 1.2); heap(-4, 11.6, 2, 8, 0.9); heap(4, 6.4, 2, 8, 0.9); heap(3, 26, 3, 9, 1); heap(-5, -4, 3, 8, 0.9);
  // the tower's foot under water: a string course, growth in the lee of it, and kelp all about
  for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, sn = Math.sin(a), cs = Math.cos(a); for (const [y, o, h, c] of [[T0 + 0.25, 0.3, 0.8, LOW[0]], [-3.55, 0.12, 0.24, CUT]]) { const p = W(sn * (hw + o - 0.3), cs * (hw + o - 0.3)); if (s === 2 && y < -5) { for (const e of [-1, 1]) { const r = W(e * 2.6, -(hw + o - 0.3)); b.add(P.boxG(), r.x, y, r.z, { ry: yaw, sx: 2, sy: h, sz: 0.7, color: c }); } continue; } b.add(P.boxG(), p.x, y, p.z, { ry: yaw + a, sx: (hw + o) * 2, sy: h, sz: 0.7, color: c }); }
    for (let k = 0; k < 12; k++) { const u = (rng() - 0.5) * 6, y = T0 + 0.8 + rng() * 4, p = W(u * cs + sn * (hw + 0.02), -u * sn + cs * (hw + 0.02)), o = W(0, 0), n = W(sn, cs); if (s === 2 && Math.abs(u) < 2 && y < -4.4) continue; items.push({ kind: rng() < 0.5 ? 'cup' : rng() < 0.7 ? 'encrust' : 'anemone', x: p.x, y, z: p.z, up: { x: n.x - o.x, y: 0.15, z: n.z - o.z }, s: 0.5 + rng() * 0.5 }); } }
  for (let k = 0; k < 64; k++) { const a = rng() * TAU, r = 7 + rng() * 33, u = Math.sin(a) * r + 3, v = Math.cos(a) * r + 9, p = W(u, v), y = G(p.x, p.z); if (Math.abs(u) > 6.6 || v < -4.5 || v > 25.5) strands.push([p.x, y, p.z, 1.6 + rng() * 3.4, 0.13 + rng() * 0.07]); }
  return { boxes, items, strands };
}

// ================================================================ the temple: its steps down to the sand
/** k: { b, env, rng, W(u, v), yaw, FL, HU, HV, clock, WET, BLOCKS, rubble }. Each step is a run of blocks under a projecting tread, with the turning knot and the bar of the
 *  lintel cut along it. Returns { items }. A generator. */
export function* temple({ b, env, rng, W, yaw, FL, HU, HV, clock, WET, BLOCKS, rubble }) {
  const G = env.G, items = [], O = W(0, 0), dir = (u, v) => { const p = W(u, v); return { x: p.x - O.x, z: p.z - O.z }; };
  const CLUMP = ['star', 'brain', 'plate', 'fan', 'tube', 'staghorn', 'encrust'], big = { star: [0.35, 0.8], brain: [0.22, 0.55], plate: [0.32, 0.6], fan: [0.4, 0.75], tube: [0.5, 0.95], staghorn: [0.45, 0.75], encrust: [0.5, 1.2] };
  for (let s = 0; s < 4; s++) {
    const o = s * 1.15, y = FL - 0.75 - s * 0.95, a = HU + 0.5 + o, c = HV + 0.5 + o;
    for (const [L, D, dx, dz] of [[a + 0.75, c, 1, 0], [c - 0.75, a, 0, 1]]) for (const e of [-1, 1]) {
      const n = Math.round(2 * L / 2.3), w = 2 * L / n, f = dx ? (t, d) => W(t, e * (D + d)) : (t, d) => W(e * (D + d), t), ry = dx ? yaw : yaw + Math.PI / 2, N = dx ? dir(0, e) : dir(e, 0);
      for (let k = 0; k < n; k++) {
        const t = -L + (k + 0.5) * w, p = f(t, 0); if (G(p.x, p.z) >= y + 0.7) continue; const gone = rng() < 0.06 && s < 3, col = WET[(rng() * 3) | 0], sunk = rng() < 0.12 ? -0.05 - rng() * 0.06 : 0;
        { const r = f(t, -0.09); b.add(P.boxG(), r.x, y - 0.13 + sunk, r.z, { ry, sx: w - 0.05, sy: 0.7, sz: 1.32, color: col, jitter: 0.06 }); }
        if (gone) { const r = f(t + 0.3, 1.4 + rng() * 0.8); b.add(BLOCKS[0], r.x, Math.max(G(r.x, r.z), y - 1.2) + 0.12, r.z, { ry: ry + rng() - 0.5, rx: 0.2, sx: w * 0.8, sy: 0.3, sz: 1, color: col }); continue; }
        { const r = f(t, 0.02); b.add(P.boxG(), r.x, y + 0.345 + sunk, r.z, { ry: ry + (rng() - 0.5) * 0.012, sx: w - 0.04, sy: 0.26, sz: 1.6, color: '#c2bd9c', jitter: 0.05 }); }
        const r = f(t, 0.58), q = f(t, 0.62); if (s && (k + s) % 2 === 0) { b.add(P.cylG(), r.x, y - 0.13, r.z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.5, sy: 0.12, sz: 0.5, color: '#b9b594' }); b.add(P.cylG(), q.x, y - 0.13, q.z, { ry, rx: Math.PI / 2, order: 'YXZ', sx: 0.2, sy: 0.14, sz: 0.2, color: '#cfc9a8' }); } else if (s) for (const h of [-0.16, 0.12]) b.add(P.boxG(), r.x, y - 0.13 + h, r.z, { ry, sx: w * 0.62, sy: 0.1, sz: 0.1, color: '#b9b594' });
        // growth in clumps along the treads, thicker lower down, and crusts on the faces between
        const thick = 0.5 + 0.5 * Math.sin(t * 0.55 + s * 1.3 + e * 2 + dx); if (y < -1.4 && rng() < 0.75 * thick) for (let i = 0, m = 1 + (rng() * 3 | 0); i < m; i++) { const kind = CLUMP[(rng() * (s > 1 ? 7 : 3)) | 0], g = f(t + (rng() - 0.5) * w, 0.1 + rng() * 0.45), [lo, hi] = big[kind]; items.push({ kind, x: g.x, y: y + 0.47 + sunk, z: g.z, s: (lo + rng() * (hi - lo)) * (s ? 1 : 0.7) }); }
        if (rng() < 0.22) { const g = f(t + (rng() - 0.5) * w, 0.57); items.push({ kind: 'encrust', x: g.x, y: y - 0.1 + (rng() - 0.5) * 0.3, z: g.z, up: { x: N.x, y: 0.1, z: N.z }, s: 0.5 + rng() * 0.5 }); }
      }
      if (clock.over()) yield;
    }
  }
  for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const p = W(u * (HU + 6), v * (HV + 6)); rubble(b, env, p.x, p.z, 3.4, 7, 1.3, rng, WET, 0); }
  return { items };
}
/** One of the small corals strewn round a place (landmarks.js shapes: 0 boulder, 1 branch, 2 plate, 3 tube sponge) as the reef's own coral. */
export const asReef = (q, x, y, z, s, c, n) => ({ kind: [n % 3 ? 'star' : 'brain', 'staghorn', 'plate', 'tube'][q], x, y, z, s: s * [n % 3 ? 0.75 : 0.52, 0.66, 0.6, 0.95][q], c });
