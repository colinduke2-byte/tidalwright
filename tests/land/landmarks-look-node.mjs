// See a sea landmark (landmarks.js) without a browser: its real build and its far version on the game's own sea floor, drawn by a small
// software renderer to a PNG with the toon ramp, the sun, the sky light and a see-through sea. No shadows, no particles, no post pass.
//   node --import ./tests/reef/register.mjs tests/land/landmarks-look-node.mjs <place id> <out.png> <view> [<view> ...]
//   view: near|far:bearing,distance[,height,aim height,fov]    from that bearing (degrees, 0 = from the north, 90 = from the east), looking at the place
//         near|far:@x,y,z,tx,ty,tz[,fov]                        a point at a point, metres from the place's centre
//   place 'stats': no picture, one line a place: triangles and draw calls near and far
//   place 'check': no picture; how far the drawn rock (vertices and face centres) lies from the collider, for every place whose rock is a solid
//   an eye under the sea sees what a diver sees by day: the game's own sums for light lost with depth, caustics and the water between (shared.js, dive.js),
//         and the sea floor in its own colours, 1 m cells. --torch: the dive light is on, pointing where the view looks. --plain: no water in the way (shape and true colours)
//   --back paints back faces of solid models magenta (a hole, or a face wound the wrong way)
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const el = () => ({ getContext: () => null, style: {}, innerHTML: '', appendChild() {}, setAttribute() {}, addEventListener() {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } });
globalThis.document = { createElement: el, head: el(), body: el() };
const { W: world } = await import('../layout/world-node.mjs');
const LM = await import('../../landmarks.js');
const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--'))), [id, outFile, ...views] = args.filter((a) => !a.startsWith('--'));
// A tool, not a pass or fail test: with nothing to do (as when a sweep runs every file) it says how to run it; a wrong call still fails.
if (!id) { console.log('usage: node --import ./tests/reef/register.mjs tests/land/landmarks-look-node.mjs <place id | stats | check> [<out.png> <view> ...]'); process.exit(0); }
const H = (x, z) => world.groundAt(x, z), scene = new THREE.Scene();
const api = LM.createLandmarks({ scene, world, state: { g: { found: {} } } });
const count = (o) => { let t = 0, c = 0; if (o) o.traverse((m) => { if ((m.isMesh || m.isPoints) && m.visible) { c++; const g = m.geometry; t += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : g.isInstancedBufferGeometry ? g.instanceCount : 1)); } }); return [t, c]; };
if (id === 'stats') {
  for (const r of api.recs) { api.buildNow(r.L.x, r.L.z, 5); const f = r.d.far && r.d.far({ clock: { over: () => false } }); console.log(`${r.L.id.padEnd(11)} near ${count(r.res.group).join(' tris, ')} calls   far ${count(f).join(' tris, ')} calls`); }
  process.exit(0);
}
if (id === 'check') {   // the rock mesh is the first mesh of the group; props with no collider (birds, plants, rails) are not looked at
  let bad = 0;
  for (const r of api.recs) {   // the places a diver visits: what is hard notes which triangles of the merged mesh it draws (landmarks.js Hard); above the sea bed they must lie on the skin of one of the hard things
    if (r.L.surface) continue; api.buildNow(r.x, r.z, 5); const S = r.res.solid, D = r.res.hard; if (!D) { console.log(`${S ? 'FAIL' : 'ok  '} ${r.L.id}: nothing hard is noted`); if (S) bad++; continue; }
    const g = r.res.group.children[0].geometry, p = g.attributes.position, ix = g.index, d = []; let box = 0;
    for (const [a, b] of D.drawn) for (let t = a; t < b; t += 3) { const v = [0, 1, 2].map((j) => ix.getX(t + j)), q = (f) => (f.call(p, v[0]) + f.call(p, v[1]) + f.call(p, v[2])) / 3, pts = [[p.getX(v[0]), p.getY(v[0]), p.getZ(v[0])], [q(p.getX), q(p.getY), q(p.getZ)]]; for (const [x, y, z] of pts) if (y > H(x, z) + 0.05) { d.push(Math.min(...D.list.map((e) => Math.abs(e.d(x, y, z))))); if (Math.abs(x - r.L.x) > r.d.R || Math.abs(z - r.L.z) > r.d.R || y < r.d.yMin || y > r.d.yMax) box++; } }
    d.sort((a, b) => a - b); const q = (f) => d[Math.floor(f * (d.length - 1))], close = r.res.pickups.filter((k) => S(k.x, k.y + 0.6, k.z) < 0.2).map((k) => k.id), ok = q(0.95) < 0.35 && q(1) < 0.8 && !box && !close.length; if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.L.id}: drawn to collider, median ${q(0.5).toFixed(3)} m, 95% ${q(0.95).toFixed(3)}, most ${q(1).toFixed(2)}; ${D.list.length} hard things; drawn outside the box the collider is asked in: ${box}; pickups shut in: ${close.join(' ') || 'none'}`);
  }
  for (const r of api.recs) {
    if (!r.L.surface || !r.d.solid) continue; api.buildNow(r.x, r.z, 5); if (r.d.pose) continue; const m = r.res.group.children[0], p = m.geometry.attributes.position, ix = m.geometry.index, N = ix ? ix.count : p.count, d = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let t = 0; t < N; t += 3) { for (let j = 0; j < 3; j++) { v[j].fromBufferAttribute(p, ix ? ix.getX(t + j) : t + j); d.push(Math.abs(r.d.solid(v[j].x, v[j].y, v[j].z))); } d.push(Math.abs(r.d.solid((v[0].x + v[1].x + v[2].x) / 3, (v[0].y + v[1].y + v[2].y) / 3, (v[0].z + v[1].z + v[2].z) / 3))); }
    d.sort((a, b) => a - b); const q = (f) => d[Math.floor(f * (d.length - 1))]; const ok = q(0.95) < 0.35 && q(1) < 1.2; if (!ok) bad++;
    let ring = 0; if (r.d.boatGround) for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > -1.2 && y < 1.5 && r.d.boatGround(p.getX(i), p.getZ(i)) == null) ring++; }
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.L.id}: drawn rock to collider, median ${q(0.5).toFixed(3)} m, 95% ${q(0.95).toFixed(3)}, most ${q(1).toFixed(2)}; drawn vertices at the waterline outside the boat's keep-off ring: ${ring}`); if (ring) bad++;
  }
  console.log(bad ? 'FAIL' : 'PASS'); process.exit(bad ? 1 : 0);
}
const rec = api.recs.find((r) => r.L.id === id), L = rec.L; if (rec.d.pose) { const p = rec.d.pose(); rec.x = p.x; rec.z = p.z; } const cx0 = rec.x, cz0 = rec.z;
api.buildNow(cx0, cz0, 5);
const near = rec.res.group; if (rec.res.tick) rec.res.tick(0, 0); const far = rec.d.far ? rec.d.far({ clock: { over: () => false } }) : null;
// a diver's water by day (dive.js update and shared.js under water, at home): the fog up, level and down at the eye's depth, how thick it is
const S1 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, SAND = new THREE.Color();
const enc = (c) => (c <= 0.0031308 ? 12.92 * Math.max(0, c) : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
function water(d) {
  const sh = new THREE.Color('#38c9c0'), c = new THREE.Color('#0d3550').multiplyScalar(2.3), ab = [0.14, 0.05, 0.016]; c.g += 0.12; c.b += 0.15;
  const mid = sh.clone().lerp(c, S1(0, 1, d / 34 + 0.15)), up = mid.clone().lerp(sh, 0.6), dn = mid.clone().lerp(c, 0.6).multiplyScalar(0.45); up.r += 0.03; up.g += 0.09; up.b += 0.13;
  const f = (k, q) => [k.r, k.g, k.b].map((v, i) => v * Math.exp(-d * ab[i] * q));
  return { ab, up: f(up, 0.18), mid: f(mid, 0.22), dn: f(dn, 0.5), dens: 3 / 105 * mix(0.72, 1.5, S1(3, 45, d)) };
}
const net = (x, y, t) => { x += 0.55 * Math.sin(y * 1.27 + t); y += 0.55 * Math.cos(x * 1.13 - t * 0.83); x += 0.3 * Math.sin(y * 2.31 - t * 1.31); y += 0.3 * Math.cos(x * 2.07 + t * 1.07); return 1 / (1 + 4.5 * Math.abs(Math.sin(x) + Math.cos(y))); };
function caustic(x, z, d, ny, px) { const sc = mix(3.4, 1.5, S1(2, 26, d)), qx = x * sc, qy = z * sc, a = net(qx, qy, 1.1), b = net((0.8 * qx + 0.6 * qy) * 1.31 + 17.3, (-0.6 * qx + 0.8 * qy) * 1.31 + 17.3, 3.4), c = a * b * 1.8 + (a + b) * 0.3; const fw = px * (sc + Math.hypot(x, z) * Math.abs(mix(3.4, 1.5, S1(2, 26, d + 0.5)) - mix(3.4, 1.5, S1(2, 26, d - 0.5))) * Math.sqrt(1 - ny * ny) / Math.max(0.05, Math.abs(ny)));   // (fw: how far the pattern moves in a pixel; it melts to an even glow there, as in the game)
  return mix(Math.min(c * c * 0.5, 2.2), 0.12, Math.max(S1(5, 36, d), S1(0.25, 1.1, fw))); }
const W = 960, HH = 600, sun = new THREE.Vector3(-0.5, 0.72, 0.48).normalize(), RAMP = [90, 170, 235, 255].map((v) => (v / 255) ** 1);
function render(view) {
  const [mode, spec] = view.split(':'), n = (spec[0] === '@' ? spec.slice(1) : spec).split(',').map(Number); let eye, at, fov;
  if (spec[0] === '@') { eye = [cx0 + n[0], n[1], cz0 + n[2]]; at = [cx0 + n[3], n[4], cz0 + n[5]]; fov = n[6] || 50; }
  else { const b = n[0] * Math.PI / 180; eye = [cx0 + Math.sin(b) * n[1], n[2] ?? 3, cz0 - Math.cos(b) * n[1]]; at = [cx0, n[3] ?? 10, cz0]; fov = n[4] || 50; }
  const F = new THREE.Vector3(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]).normalize(), R = F.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), U = R.clone().cross(F), k = HH / 2 / Math.tan(fov * Math.PI / 360);
  const zb = new Float32Array(W * HH).fill(Infinity), px = new Float32Array(W * HH * 3);
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const t = y / HH, i = (y * W + x) * 3; px[i] = 0.3 + 0.3 * t; px[i + 1] = 0.55 + 0.2 * t; px[i + 2] = 0.82; }
  const wet = eye[1] < 0 && !flags.has('--plain') ? water(-eye[1]) : null, torch = wet && flags.has('--torch');
  const fogAt = (u) => { const t = S1(0, 1, Math.abs(u)), e = u > 0 ? wet.up : wet.dn; return wet.mid.map((v, i) => mix(v, e[i], t)); };
  if (wet) for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const dx = (x + 0.5 - W / 2) / k, dy = (HH / 2 - y - 0.5) / k, vx = F.x + dx * R.x + dy * U.x, vy = F.y + dy * U.y, vz = F.z + dx * R.z + dy * U.z, c = fogAt(vy / Math.hypot(vx, vy, vz)), i = (y * W + x) * 3; for (let j = 0; j < 3; j++) px[i + j] = Math.pow(c[j], 2.2); }
  const diver = (r, g, b, X, Y, Z, ax, ay, az, dr, dg, db) => {   // the toon colour (linear) at a point with normal a and surface colour d, through the water: shared.js, in display values, returned linear
    const dep = Math.max(-Y, 0), ex = X - eye[0], ey = Y - eye[1], ez = Z - eye[2], dist = Math.hypot(ex, ey, ez), c = [enc(r), enc(g), enc(b)], hi = Math.max(...c), sat = (hi - Math.min(...c)) / Math.max(hi, 1e-3), L = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    const wash = 0.75 * (1 - 0.7 * sat) * (1 - Math.exp(-(dep + dist * 0.5) * 0.16)), low = [0.012, 0.03, 0.05], ca = caustic(X, Z, dep, ay, dist / k) * Math.max(0, ay * 0.7 + 0.3) * Math.exp(-dep / 11) * 1.15, att = wet.ab.map((v, i) => Math.max(Math.exp(-dep * v), low[i])), cc = [0.76, 0.97, 1], dc = [dr, dg, db]; let sp = 0;
    if (torch) { const dd = [ex / dist, ey / dist, ez / dist], co = dd[0] * F.x + dd[1] * F.y + dd[2] * F.z, u = Math.max(0, Math.min(1, (1 - co) / (1 - Math.cos(0.62)))), u2 = u * u, w = 1 - u2 * u2; sp = 1.2 * Math.exp(-1.6 * u2) * w * w * Math.max(0, 1 - dist / 24) ** 2 * (0.4 + 0.6 * Math.max(0, -(ax * dd[0] + ay * dd[1] + az * dd[2]))); }
    const fg = fogAt(ey / dist), fk = [1.5, 1, 0.84];
    return c.map((v, i) => { const l = mix(v, L, wash) * att[i] + cc[i] * ca * 0.6 * att[1] + dc[i] * sp * [1.25, 1.12, 0.9][i]; return Math.pow(Math.max(0, mix(l, fg[i], 1 - Math.exp(-dist * wet.dens * fk[i]))), 2.2); });
  };
  const q = new Float64Array(9);
  const tri = (P, N, C, o) => {   // P, N, C: three each of [x, y, z]; o: { dbl, flat (no light), alpha }
    let nx = (P[1][1] - P[0][1]) * (P[2][2] - P[0][2]) - (P[1][2] - P[0][2]) * (P[2][1] - P[0][1]), ny = (P[1][2] - P[0][2]) * (P[2][0] - P[0][0]) - (P[1][0] - P[0][0]) * (P[2][2] - P[0][2]), nz = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]);
    let mag = false; const back = nx * (eye[0] - P[0][0]) + ny * (eye[1] - P[0][1]) + nz * (eye[2] - P[0][2]) < 0; if (back && !o.dbl) { if (!flags.has('--back')) return; mag = true; }
    let w = 0; for (const p of P) { const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], d = dx * F.x + dy * F.y + dz * F.z; if (d < 0.2) return; q[w++] = W / 2 + (dx * R.x + dy * R.y + dz * R.z) / d * k; q[w++] = HH / 2 - (dx * U.x + dy * U.y + dz * U.z) / d * k; q[w++] = d; }
    const x0 = Math.max(0, Math.floor(Math.min(q[0], q[3], q[6]))), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0], q[3], q[6]))), y0 = Math.max(0, Math.floor(Math.min(q[1], q[4], q[7]))), y1 = Math.min(HH - 1, Math.ceil(Math.max(q[1], q[4], q[7])));
    const A = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]); if (x0 > x1 || y0 > y1 || Math.abs(A) < 1e-9) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5; let b1 = ((X - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (Y - q[1])) / A, b2 = ((q[3] - q[0]) * (Y - q[1]) - (X - q[0]) * (q[4] - q[1])) / A, b0 = 1 - b1 - b2; if (b0 < 0 || b1 < 0 || b2 < 0) continue;
      const d = 1 / (b0 / q[2] + b1 / q[5] + b2 / q[8]), i = y * W + x; if (d >= zb[i]) continue; b0 *= d / q[2]; b1 *= d / q[5]; b2 *= d / q[8];
      if (o.fan) { const fu = (o.fan[0][0] * b0 + o.fan[1][0] * b1 + o.fan[2][0] * b2), fv = (o.fan[0][1] * b0 + o.fan[1][1] * b1 + o.fan[2][1] * b2), fr = (t) => Math.abs(t - Math.floor(t) - 0.5), n = 5 * 2 ** Math.floor(fv * 3.2), u = fu + 0.012 * Math.sin(fv * 21) + 0.006 * Math.sin(fv * 47 + fu * 9); if ((fv > 0.07 && fr(u * n) < 0.3 - 0.07 * (1 - fv) && fr(fv * 15 + 0.35 * Math.sin(fu * 60)) < 0.33) || fv > 0.9 + 0.1 * Math.sin(fu * 39) * Math.sin(fu * 23 + 1)) continue; }   // the lace of a sea fan
      const cc = (j) => C[0][j] * b0 + C[1][j] * b1 + C[2][j] * b2; let r = cc(0), g = cc(1), b = cc(2);
      if (o.alpha) { const j = i * 3; px[j] = mix(px[j], r, o.alpha); px[j + 1] = mix(px[j + 1], g, o.alpha); px[j + 2] = mix(px[j + 2], b, o.alpha); continue; }
      const dr = r, dg = g, db = b; let NN = null;
      if (!o.flat) { let ax = N[0][0] * b0 + N[1][0] * b1 + N[2][0] * b2, ay = N[0][1] * b0 + N[1][1] * b1 + N[2][1] * b2, az = N[0][2] * b0 + N[1][2] * b1 + N[2][2] * b2; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l; if (back && o.dbl) { ax = -ax; ay = -ay; az = -az; } NN = [ax, ay, az];
        const s = RAMP[Math.min(3, Math.floor(((ax * sun.x + ay * sun.y + az * sun.z) * 0.5 + 0.5) * 4))] * 0.7, h = 0.5 + 0.5 * ay, wet = 1;
        r *= (s + 0.35 * mix(0.29, 0.81, h)) * wet; g *= (s * 0.95 + 0.35 * mix(0.35, 0.9, h)) * wet; b *= (s * 0.86 + 0.35 * mix(0.38, 0.96, h)) * wet; }
      if (mag) { r = 1; g = 0; b = 1; }
      if (wet && NN && !mag) { zb[i] = d; const at3 = (j) => P[0][j] * b0 + P[1][j] * b1 + P[2][j] * b2, gl = o.glow || 0, c = diver(r, g, b, at3(0), at3(1), at3(2), NN[0], NN[1], NN[2], dr, dg, db); for (let j = 0; j < 3; j++) px[i * 3 + j] = gl ? Math.pow(Math.pow(c[j], 1 / 2.2) + [0.08, 0.75, 0.6][j] * gl * 0.75, 2.2) : c[j]; continue; }
      const z = Math.min(0.75, 1 - Math.exp(-d / 1500)); zb[i] = d; px[i * 3] = mix(r, 0.6, z); px[i * 3 + 1] = mix(g, 0.75, z); px[i * 3 + 2] = mix(b, 0.86, z);
    }
  };
  // the sea floor near the place (and near the eye), sand coloured
  if (eye[1] < 0) { const s = 1, half = 62, g = [], n = 2 * half + 1, X0 = Math.round(cx0 - half), Z0 = Math.round(cz0 - half); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g.push(H(X0 + i, Z0 + j));
    const at3 = (i, j) => { const a = Math.max(1, Math.min(n - 2, i)), b = Math.max(1, Math.min(n - 2, j)), gx = (g[b * n + a + 1] - g[b * n + a - 1]) / 2, gz = (g[(b + 1) * n + a] - g[(b - 1) * n + a]) / 2, l = 1 / Math.hypot(gx, 1, gz); world.field.paint(X0 + i, Z0 + j, g[j * n + i], l, SAND); return [[X0 + i, g[j * n + i], Z0 + j], [-gx * l, l, -gz * l], [SAND.r, SAND.g, SAND.b]]; };
    let row = []; for (let i = 0; i < n; i++) row.push(at3(i, 0)); for (let j = 1; j < n; j++) { const nx = []; for (let i = 0; i < n; i++) nx.push(at3(i, j)); for (let i = 0; i + 1 < n; i++) for (const T of [[row[i], nx[i], row[i + 1]], [row[i + 1], nx[i], nx[i + 1]]]) tri(T.map((v) => v[0]), T.map((v) => v[1]), T.map((v) => v[2]), { dbl: true }); row = nx; } }
  else { const s = 2, half = 60, up = [0, 1, 0], h = new Map(), hh = (x, z) => { const key = x * 1e4 + z; let v = h.get(key); if (v === undefined) h.set(key, v = H(cx0 + x, cz0 + z)); return v; };
    for (let j = -half; j < half; j += s) for (let i = -half; i < half; i += s) { const p = [[i, j], [i, j + s], [i + s, j], [i + s, j + s]].map(([x, z]) => [cx0 + x, hh(x, z), cz0 + z]), c = [0.62, 0.56, 0.42]; tri([p[0], p[1], p[2]], [up, up, up], [c, c, c], {}); tri([p[2], p[1], p[3]], [up, up, up], [c, c, c], {}); } }
  const m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), root = mode === 'far' ? [far] : [near, far && far.userData.always ? far : null], later = [];
  for (const top of root) if (top) { top.updateMatrixWorld(true); top.traverse((o) => {
    if (!o.isMesh || (o.material.isShaderMaterial)) return; if (o.material.transparent) { later.push(o); return; } draw(o, {}); }); }
  function draw(o, opt) {
    const g = o.geometry, p = g.attributes.position, nn = g.attributes.normal, c = g.attributes.color, lt = g.attributes.aLight, fa = g.attributes.aFan, gw = g.attributes.aGlow, ix = g.index, base = o.material.color || new THREE.Color(1, 1, 1);
    for (let i2 = 0; i2 < (o.isInstancedMesh ? o.count : 1); i2++) {
      if (o.isInstancedMesh) { o.getMatrixAt(i2, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld); nm.getNormalMatrix(m);
      const N = ix ? ix.count : p.count; for (let t = 0; t < N; t += 3) { const P = [], Q = [], K = [], A = fa ? [] : null; let gl = 0; for (let j = 0; j < 3; j++) { const i = ix ? ix.getX(t + j) : t + j; v.fromBufferAttribute(p, i).applyMatrix4(m); P.push([v.x, v.y, v.z]); if (fa) A.push([fa.getX(i), fa.getY(i)]); if (gw) gl = gw.getX(i); if (nn) v.fromBufferAttribute(nn, i).applyMatrix3(nm).normalize(); else v.set(0, 1, 0); Q.push([v.x, v.y, v.z]); const l = lt ? lt.getX(i) : 1; K.push(c ? [c.getX(i) * l, c.getY(i) * l, c.getZ(i) * l] : [base.r, base.g, base.b]); } tri(P, Q, K, { dbl: o.material.side === THREE.DoubleSide, fan: A, glow: gl, ...opt }); }
    }
  }
  // the sea: tints what lies under it by how much water is in the way
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const i = y * W + x, dx = (x + 0.5 - W / 2) / k, dy = (HH / 2 - y - 0.5) / k, ry = F.y + dx * R.y + dy * U.y; let d = Infinity; if (eye[1] > 0) { if (ry < -1e-5) d = -eye[1] / ry; } else continue;
    if (d < zb[i]) { const thick = zb[i] === Infinity ? 99 : (zb[i] - d), a = 0.3 + 0.7 * (1 - Math.exp(-thick / 6)), fr = 0.5 * Math.pow(1 - Math.min(1, -ry), 5), z = Math.min(0.75, 1 - Math.exp(-d / 1500)); zb[i] = d; for (const [j, c, s, hz] of [[0, 0.03, 0.55, 0.6], [1, 0.3, 0.72, 0.75], [2, 0.38, 0.85, 0.86]]) px[i * 3 + j] = mix(mix(mix(px[i * 3 + j], c, a), s, fr), hz, z); } }
  for (const o of later) draw(o, { flat: true, alpha: (o.material.opacity ?? 0.5) * 0.8, dbl: true });
  const out = new Uint8Array(W * HH * 3); for (let i = 0; i < out.length; i++) out[i] = 255 * Math.pow(Math.max(0, Math.min(1, px[i])), 1 / 2.2); return out;
}
function mix(a, b, t) { return a + (b - a) * t; }
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return o; };
const cols = views.length > 1 ? 2 : 1, rows = Math.ceil(views.length / cols), SW = cols * W, SH = rows * HH, img = Buffer.alloc((SW * 3 + 1) * SH);
views.forEach((v, i) => { const o = render(v), ox = (i % cols) * W, oy = ((i / cols) | 0) * HH; for (let y = 0; y < HH; y++) img.set(o.subarray(y * W * 3, (y + 1) * W * 3), (oy + y) * (SW * 3 + 1) + 1 + ox * 3); });
const hd = Buffer.alloc(13); hd.writeUInt32BE(SW, 0); hd.writeUInt32BE(SH, 4); hd[8] = 8; hd[9] = 2;
writeFileSync(outFile, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${id}: ${outFile} ${SW} x ${SH}; ground at the centre ${H(L.x, L.z).toFixed(1)} m; near ${count(near).join(' tris, ')} calls, far ${count(far).join(' tris, ')} calls`);
process.exit(0);
