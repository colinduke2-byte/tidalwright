// Driftwood Key, the home camp's small touches: the campfire's flame (crossed cards, one mesh), a hammock slung between two
// palms, lanterns on the dock (lit at night), and fish split and hung on the drying rack. world.js calls these from its
// buildProps and update; everything solid goes into the props Builder, so only the flame and the lantern glass are meshes.
import * as THREE from 'three';
import { Builder } from '../shore.js';

const C = (h) => new THREE.Color(h), TAU = Math.PI * 2;
const mat = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
const BOX = new THREE.BoxGeometry(1, 1, 1), CYL = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0.5, 0);

/** The flame: three crossed cards of a tongue shape (outer, orange to clear) and three smaller ones inside (yellow-white),
 *  vertex-coloured and additive, so it reads from every side without a cone's hard edges. One mesh, one call. */
export function flameMesh() {
  const pos = [], col = [];
  const card = (a, w, h, c0, c1, lift) => {   // a tongue: wide low, pinched high, in rows so the colour can fade up
    const rows = 5, dx = Math.cos(a), dz = -Math.sin(a), pts = [];
    for (let r = 0; r <= rows; r++) { const t = r / rows, hw = w * Math.sin(Math.PI * (0.18 + 0.82 * t)) * (1 - 0.85 * t); pts.push([t * h + lift, hw, t]); }
    for (let r = 0; r < rows; r++) {
      const [y0, w0, t0] = pts[r], [y1, w1, t1] = pts[r + 1], k0 = 1 - t0 * t0, k1 = 1 - t1 * t1, q0 = new THREE.Color().copy(c0).lerp(c1, t0).multiplyScalar(k0), q1 = new THREE.Color().copy(c0).lerp(c1, t1).multiplyScalar(k1);
      const A = [-dx * w0, y0, -dz * w0], B = [dx * w0, y0, dz * w0], Cc = [dx * w1, y1, dz * w1], D = [-dx * w1, y1, -dz * w1];
      for (const [p, q] of [[A, q0], [B, q0], [Cc, q1], [A, q0], [Cc, q1], [D, q1]]) { pos.push(...p); col.push(q.r, q.g, q.b); }
    }
  };
  for (let i = 0; i < 3; i++) card(i * Math.PI / 3, 0.36, 1.05, C('#ff8a2a'), C('#c2361a'), 0);
  for (let i = 0; i < 3; i++) card(i * Math.PI / 3 + 0.5, 0.2, 0.62, C('#fff3b0'), C('#ffb347'), 0.02);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  m.name = 'campfire-flame'; m.renderOrder = 2; return m;
}

/** Fish split and hung by the tail from the rack's bar (centre rx, rz; bar at gy + 1.8; the rack runs along x). */
export function rackFish(b, rx, gy, rz, rng) {
  const skins = [C('#8fa8b8'), C('#c9a16a'), C('#9fb5a0'), C('#b88a6a')], flesh = C('#e9b38c');
  const body = new THREE.SphereGeometry(1, 7, 5);
  for (let i = 0; i < 6; i++) {
    const x = rx - 1.05 + i * 0.42, len = 0.36 + rng() * 0.16, y = gy + 1.72 - len / 2 - 0.08, sway = (rng() - 0.5) * 0.12, skin = skins[(rng() * skins.length) | 0];
    b.add(CYL, mat(x, y + len / 2 + 0.02, rz, 0, 0, 0, 0.008, 0.1, 0.008), C('#cdb88a'));                                                // the string
    b.add(body, mat(x, y, rz, 0, 0, sway, len * 0.22, len * 0.5, 0.035), (v) => (Math.abs(v.z - rz) < 0.02 && i % 2 ? flesh : skin));   // split: flesh shows on some
    b.add(new THREE.ConeGeometry(1, 1, 3), mat(x, y + len * 0.52, rz, Math.PI, 0, sway, len * 0.16, len * 0.2, 0.02), skin);             // the tail, up
  }
}

/** A hammock between two palms (the palm nearest `near` and a driftwood post), and lanterns on the dock's end posts and
 *  on a post at its root. Returns { glass, boxes, hammock } (glass: the lanterns' panes, shown at night by the caller). */
export function campExtras(b, groundAt, palms, near, dock, rng, avoid = []) {
  const boxes = []; let hammock = null;
  // the hammock: from a palm near the hut to a driftwood post planted 5 m off, on the flattest dry ground round it
  // (the camp's palms stand at least 6.5 m apart, none in hammock reach of another near the hut)
  let best = null;
  for (const palm of palms.map(([x, z]) => ({ x, z, dn: Math.hypot(x - near.x, z - near.z) })).filter((p) => p.dn < 16)) for (let k = 0; k < 16; k++) {
    const a = k / 16 * TAU, bx = palm.x + Math.sin(a) * 5, bz = palm.z + Math.cos(a) * 5, hb = groundAt(bx, bz), ha = groundAt(palm.x, palm.z), mx = (palm.x + bx) / 2, mz = (palm.z + bz) / 2;
    if (hb < 0.75 || Math.abs(hb - ha) > 0.5 || Math.hypot(mx - near.x, mz - near.z) < 4.5 || avoid.some((o) => Math.hypot(mx - o.x, mz - o.z) < o.r + 2.5 || Math.hypot(bx - o.x, bz - o.z) < o.r + 1)) continue;
    const score = Math.abs(hb - ha) + Math.abs(groundAt(mx, mz) - (ha + hb) / 2) * 2 + palm.dn * 0.05;
    if (!best || score < best.score) best = { ax: palm.x, az: palm.z, bx, bz, d: 5, score };
  }
  if (best) {   // the post: a weathered driftwood pole, leaning a little away from the pull
    const { ax, az, bx, bz } = best, ux = (bx - ax) / 5, uz = (bz - az) / 5, g = groundAt(bx, bz) - 0.3;
    b.add(CYL, mat(bx, g, bz, uz * 0.08, 0, -ux * 0.08, 0.11, 2.15, 0.11), C('#b8a68e'));
    b.add(CYL, mat(bx + ux * 0.25, g, bz + uz * 0.25, uz * 0.6, 0, -ux * 0.6, 0.05, 1.3, 0.05), C('#a8957c'));   // a stay
    boxes.push({ x: bx, z: bz, hw: 0.18, hd: 0.18, rot: 0 });
  }
  if (best) {
    const { ax, az, bx, bz, d } = best, ux = (bx - ax) / d, uz = (bz - az) / d, ya = groundAt(ax, az) + 1.45, yb = groundAt(bx, bz) + 1.6;
    const cloth = [C('#c9573f'), C('#e8d6b0'), C('#3f6f8f')], rope = C('#cdb88a'), n = 12, hw = 0.5, pos = [], cols = [];
    const fa = 0.5 - 1.6 / d * 0.8, fb = 0.5 + 1.6 / d * 0.8, P = (f) => { const x = ax + (bx - ax) * f, z = az + (bz - az) * f, u = (f - fa) / (fb - fa), sag = f < fa || f > fb ? 0.55 * (f < fa ? f / fa : (1 - f) / (1 - fb)) : 0.55 + 0.35 * 4 * u * (1 - u); return [x, ya + (yb - ya) * f - sag, z]; };
    for (let k = 0; k < n; k++) {
      const f0 = fa + (fb - fa) * k / n, f1 = fa + (fb - fa) * (k + 1) / n, p0 = P(f0), p1 = P(f1), c = cloth[k % 3 === 1 ? 1 : (k >> 2) % 2 ? 2 : 0];
      const w0 = hw * Math.sin(Math.PI * (k / n * 0.8 + 0.1)), w1 = hw * Math.sin(Math.PI * ((k + 1) / n * 0.8 + 0.1)), cu = 0.24;   // wider in the middle, the edges curl up
      const q = [[p0[0] - uz * w0, p0[1] + cu, p0[2] + ux * w0], [p0[0] + uz * w0, p0[1] + cu, p0[2] - ux * w0], [p1[0] + uz * w1, p1[1] + cu, p1[2] - ux * w1], [p1[0] - uz * w1, p1[1] + cu, p1[2] + ux * w1]];
      const mid0 = [p0[0], p0[1], p0[2]], mid1 = [p1[0], p1[1], p1[2]];
      for (const tri of [[q[0], mid0, mid1], [q[0], mid1, q[3]], [mid0, q[1], q[2]], [mid0, q[2], mid1]]) for (const v of tri) { pos.push(...v); cols.push(c.r, c.g, c.b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.add(g, null, (v) => { let k = 0, bd = 1e9; for (let i = 0; i < pos.length; i += 3) { const dd = (pos[i] - v.x) ** 2 + (pos[i + 1] - v.y) ** 2 + (pos[i + 2] - v.z) ** 2; if (dd < bd) { bd = dd; k = i; } } return new THREE.Color(cols[k], cols[k + 1], cols[k + 2]); }, { double: true });
    for (const [f, end] of [[fa, [ax, ya, az]], [fb, [bx, yb, bz]]]) {   // ropes from the cloth's ends to the trunks, and a lashing round each trunk
      const p = P(f), L = Math.hypot(end[0] - p[0], end[1] - p[1], end[2] - p[2]);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(...p), new THREE.Vector3(...end), new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
      m.setPosition(p[0], p[1], p[2]); b.add(new THREE.CylinderGeometry(0.02, 0.02, L, 4).translate(0, L / 2, 0), m, rope);
      b.add(new THREE.TorusGeometry(0.2, 0.035, 4, 8).rotateX(Math.PI / 2), mat(end[0], end[1], end[2]), rope);
    }
    const mx = (ax + bx) / 2, mz = (az + bz) / 2; boxes.push({ x: mx, z: mz, hw: 0.45, hd: 1.7, rot: Math.atan2(ux, uz) }); hammock = { x: mx, z: mz, ux, uz };
  }
  // lanterns: an iron frame round glass panes, on a bracket from the post top
  const iron = C('#2f3236'), glassPos = [];
  const lantern = (x, y, z, ry) => {
    const hx = x + Math.sin(ry) * 0.32, hz = z + Math.cos(ry) * 0.32;
    b.add(BOX, mat((x + hx) / 2, y + 0.02, (z + hz) / 2, 0, ry, 0, 0.04, 0.04, 0.4), iron);                    // the bracket
    b.add(BOX, mat(hx, y - 0.18, hz, 0, ry, 0, 0.22, 0.03, 0.22), iron); b.add(BOX, mat(hx, y + 0.1, hz, 0, ry, 0, 0.24, 0.03, 0.24), iron);   // base and top plates
    b.add(new THREE.ConeGeometry(0.16, 0.14, 4).rotateY(Math.PI / 4), mat(hx, y + 0.18, hz, 0, ry), iron);
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.add(BOX, mat(hx + (Math.cos(ry) * sx + Math.sin(ry) * sz) * 0.1, y - 0.04, hz + (-Math.sin(ry) * sx + Math.cos(ry) * sz) * 0.1, 0, ry, 0, 0.025, 0.28, 0.025), iron);
    glassPos.push([hx, y - 0.04, hz, ry]);
  };
  const dy = dock.y + 0.84;
  lantern(dock.x1 - 0.4, dy + 0.02, dock.zend - 0.1, Math.PI / 2 + 0.2);
  lantern(dock.x0 + 0.05, dy + 0.02, dock.zend - 0.1, -Math.PI / 2 - 0.2);
  { const px = dock.x0 - 0.15, pz = dock.zroot - 0.6, g0 = Math.min(groundAt(px, pz), 0.6) - 0.2; b.add(CYL, mat(px, g0, pz, 0, 0, 0, 0.1, dock.y + 1.3 - g0, 0.1), C('#7d5236')); lantern(px, dock.y + 1.3, pz, -Math.PI / 2); }
  const gg = new THREE.BufferGeometry(), gp = [], gc = [], box = new THREE.BoxGeometry(0.17, 0.24, 0.17).toNonIndexed();
  for (const [x, y, z, ry] of glassPos) { const g = box.clone().applyMatrix4(mat(x, y, z, 0, ry)); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { gp.push(p.getX(i), p.getY(i), p.getZ(i)); const k = 0.75 + 0.25 * (p.getY(i) < y ? 1 : 0); gc.push(1.0 * k, 0.78 * k, 0.42 * k); } }
  gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  const glass = new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })); glass.name = 'dock-lantern-glass';
  return { glass, boxes, hammock, lanterns: glassPos.length };
}

/** A fire for any beach (activities.js, campfire nights): a ring of stones, four crossed logs, a bed of ash and glowing embers, as one
 *  vertex-coloured geometry (the flame is flameMesh(), added by the caller). About 330 triangles, centred on the fire, base at y = 0. */
export function beachFireGeometry() {
  const b = new Builder(41), stone = [C('#8d8f8c'), C('#a39f96'), C('#7b7e80')], log = [C('#5b4330'), C('#6d5238')];
  b.add(new THREE.CylinderGeometry(0.62, 0.7, 0.03, 10), mat(0, 0.015, 0), C('#4a4642'));                                              // the ash bed
  b.add(new THREE.CylinderGeometry(0.34, 0.4, 0.04, 8), mat(0, 0.04, 0), C('#c2501f'));                                                 // the embers
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2, r = 0.82 + (i % 2) * 0.05; b.add(new THREE.DodecahedronGeometry(0.2, 0), mat(Math.cos(a) * r, 0.1, Math.sin(a) * r, i, i * 1.7, 0, 1.1, 0.8, 0.9), stone[i % 3], { jitter: 0.12 }); }
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI + 0.4; b.add(CYL_GEO, mat(0, 0.1 + (i % 2) * 0.1, 0, Math.PI / 2 - 0.15, a, 0, 0.09, 0.95, 0.09), log[i % 2], { jitter: 0.1 }); }
  return b.geometry();
}
const CYL_GEO = new THREE.CylinderGeometry(1, 1, 1, 6).translate(0, 0, 0);
