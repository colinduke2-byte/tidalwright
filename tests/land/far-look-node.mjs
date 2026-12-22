// The near and the far version of an island side by side, as the game swaps them (world.js: the near group comes in at 1200 m from the island's
// edge, goes at 1300 m), without a browser. The ground is drawn in the cells the terrain's quadtree uses at that range (16 m at the swap, 32 m
// past 2 km), and every instanced set in the look-alike and count its lodSplit gives there. The renderer is look-node.mjs's (flat light).
//   node --import ./tests/reef/register.mjs tests/land/far-look-node.mjs <island id> <out.png> <bearing,dist[,zoom[,dx[,h]]]> ...
//   bearing: degrees the island is seen from (0 = from the south, 90 = from the east); dist: m from its edge; zoom: 1 fits the island in the
//   picture; dx: m to look to the right of its middle; h: eye height (default 4). Each view is two strips: the near version above, the far below.
import * as THREE from 'three';
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import * as S from '../../shore.js';
import '../../flora.js';
import { ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { mulberry } from '../../islands/common.js';
const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--'))), [id, outFile, ...views] = args.filter((a) => !a.startsWith('--'));
// A tool, not a pass or fail test: with nothing to do (as when a sweep runs every file) it says how to run it; a wrong call still fails.
if (!id || !outFile) { console.log('usage: node --import ./tests/reef/register.mjs tests/land/far-look-node.mjs <island id> <out.png> <bearing,dist[,zoom[,dx[,h]]]> ...'); process.exit(id ? 1 : 0); }
const isle = async () => {
  const I = ISLANDS.find((i) => i.id === id), mod = await import(`../../islands/${I.kind}.js`), base = mod.shape(I);
  const ctx = { makeToonMaterial, THREE, groundAt: null, rng: mulberry(I.seed * 7919 + 13), shore: S, budget: { ms: 6 } }; return { I, base, mod, ctx, res: S.runToEnd(mod.build(I, ctx)), at: {} };
};
const { I, base, res, mod, ctx } = await isle();
const H = (x, z) => base.height(x, z) ?? -40;
const W = 1500, HH = 260, FAR = (() => { const f = mod.buildFar(I, ctx); return f.group || f; })();
function render(v, isFar) {
  const top = false, half = 0, [deg, dist, zoom = 1, dx = 0, eh = 4] = v.split(',').map(Number), a = deg * Math.PI / 180, D = I.r + dist, rx = Math.cos(a), rz = -Math.sin(a);
  const eye = [I.x + Math.sin(a) * D + rx * dx, eh, I.z + Math.cos(a) * D + rz * dx], at = [I.x + rx * dx, eh + 0.06 * I.r / zoom, I.z + rz * dx];
  const F = new THREE.Vector3(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]).normalize(), R = top ? new THREE.Vector3(1, 0, 0) : F.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), U = top ? new THREE.Vector3(0, 0, -1) : R.clone().cross(F);
  const k = W / 2 / (I.r * 1.08 / D) * zoom, zb = new Float32Array(W * HH).fill(Infinity), px = new Float32Array(W * HH * 3), sun = new THREE.Vector3(-0.45, 0.8, 0.5).normalize();
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const t = y / HH, i = (y * W + x) * 3; px[i] = 0.35 + 0.3 * t; px[i + 1] = 0.6 + 0.2 * t; px[i + 2] = 0.85; }
  const q = new Float64Array(9); let seed = 1;
  const tri = (a, b, c, col, thin) => {   // world points, one colour per triangle
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    if (nx * (eye[0] - a[0]) + ny * (eye[1] - a[1]) + nz * (eye[2] - a[2]) < 0) { if (thin === 0) { if (!flags.has('--back')) return; col = [1, 0, 1]; } nx = -nx; ny = -ny; nz = -nz; }   // solid: back faces are not drawn, as in the game
    const lit = thin > 0.5 ? 0.85 : 0.5 + 0.12 * ny + 0.6 * Math.max(0, nx * sun.x + ny * sun.y + nz * sun.z);
    let o = 0; for (const p of [a, b, c]) { const dx = p[0] - eye[0], dy = p[1] - eye[1], dz = p[2] - eye[2], d = dx * F.x + dy * F.y + dz * F.z; if (d < 0.3) return; const w = top ? 1 : d; q[o++] = W / 2 + (dx * R.x + dy * R.y + dz * R.z) / w * k; q[o++] = HH / 2 - (dx * U.x + dy * U.y + dz * U.z) / w * k; q[o++] = d; }
    const x0 = Math.max(0, Math.floor(Math.min(q[0], q[3], q[6]))), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0], q[3], q[6]))), y0 = Math.max(0, Math.floor(Math.min(q[1], q[4], q[7]))), y1 = Math.min(HH - 1, Math.ceil(Math.max(q[1], q[4], q[7])));
    if (x0 > x1 || y0 > y1) return; const A = (q[3] - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (q[4] - q[1]); if (Math.abs(A) < 1e-9) return;
    const haze = top ? 0 : Math.min(0.5, q[2] / 6000);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5, b1 = ((X - q[0]) * (q[7] - q[1]) - (q[6] - q[0]) * (Y - q[1])) / A, b2 = ((q[3] - q[0]) * (Y - q[1]) - (X - q[0]) * (q[4] - q[1])) / A, b0 = 1 - b1 - b2; if (b0 < 0 || b1 < 0 || b2 < 0) continue;
      const d = 1 / (b0 / q[2] + b1 / q[5] + b2 / q[8]), i = y * W + x; if (d >= zb[i]) continue; if (thin > 0.5) { seed = (seed * 16807) % 2147483647; if ((seed & 1023) < 420) continue; }
      zb[i] = d; const m = 1 - haze; px[i * 3] = col[0] * lit * m + 0.62 * haze; px[i * 3 + 1] = col[1] * lit * m + 0.76 * haze; px[i * 3 + 2] = col[2] * lit * m + 0.88 * haze;
    }
  };
  // the ground: finer near the eye
  const cx = top ? at[0] : eye[0], cz = top ? at[2] : eye[2], tc = new THREE.Color(), ground = (x0, z0, x1, z1, s, hole) => {
    const nx = Math.ceil((x1 - x0) / s), nz = Math.ceil((z1 - z0) / s), h = new Float32Array((nx + 1) * (nz + 1)); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) h[j * (nx + 1) + i] = H(x0 + i * s, z0 + j * s);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * s, z = z0 + j * s; if (hole && x >= hole[0] && x + s <= hole[2] && z >= hole[1] && z + s <= hole[3]) continue; const a = h[j * (nx + 1) + i], b = h[j * (nx + 1) + i + 1], c = h[(j + 1) * (nx + 1) + i], d = h[(j + 1) * (nx + 1) + i + 1]; if (Math.max(a, b, c, d) < -6) continue; const gx = (b - a) / s, gz = (c - a) / s; base.color(x + s / 2, z + s / 2, (a + b + c + d) / 4, 1 / Math.hypot(gx, 1, gz), tc); const cl = [tc.r, tc.g, tc.b]; tri([x, a, z], [x, c, z + s], [x + s, b, z], cl, 0); tri([x + s, b, z], [x, c, z + s], [x + s, d, z + s], cl, 0); }
  };
  { const e = I.r * 1.2, T = 512; for (let x = Math.floor((I.x - e) / T) * T; x < I.x + e; x += T) for (let z = Math.floor((I.z - e) / T) * T; z < I.z + e; z += T) { const g = (s) => { const X = Math.floor(x / s) * s, Z = Math.floor(z / s) * s; return Math.hypot(Math.max(0, X - eye[0], eye[0] - X - s), Math.max(0, Z - eye[2], eye[2] - Z - s)); }; let s = 4096; while (s > 512 && g(s) < s) s /= 2; ground(x, z, x + T, z + T, s / 64, null); } }
  // everything the island built
  const m = new THREE.Matrix4(), v3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], ic = new THREE.Color();
  const root = isFar ? FAR : res.group; root.updateMatrixWorld(true); root.traverse((o) => o.userData.lodSplit?.update({ x: eye[0], z: eye[2] }));
  root.traverse((o) => {
    if (!o.isMesh || /shadow|swash|sn-|surf/.test(o.name) || !o.visible || o.material.colorWrite === false || (o.userData.shadowOnly)) return;
    const plant = o.isInstancedMesh && !/field-|crop-|woodpile|trough|skep|barrow|creels|scarecrow/.test(o.name); if (flags.has('--plain') && plant) return;
    const sets = [o.geometry, o.userData.lodSplit?.mesh.geometry || o.geometry].map((g) => ({ p: g.attributes.position, c: g.attributes.color, ix: g.index, lf: g.attributes.aLf })), dbl = o.material.side === THREE.DoubleSide ? 0.4 : 0, count = o.isInstancedMesh ? o.count : 1;
    for (let q2 = 0; q2 < count; q2++) {
      let { p, c, ix, lf } = sets[0];
      if (o.isInstancedMesh) { o.getMatrixAt(q2, m); const e = m.elements; if (o.instanceColor) o.getColorAt(q2, ic); else ic.set(1, 1, 1); } else { m.copy(o.matrixWorld); ic.set(1, 1, 1); }
      const N = ix ? ix.count : p.count; for (let t = 0; t < N; t += 3) { const P = [0, 1, 2].map((j) => { const i = ix ? ix.getX(t + j) : t + j; v3[j].fromBufferAttribute(p, i).applyMatrix4(m); return [v3[j].x, v3[j].y, v3[j].z]; }), i0 = ix ? ix.getX(t) : t, i1 = ix ? ix.getX(t + 1) : t + 1, i2 = ix ? ix.getX(t + 2) : t + 2, cl = c ? [(c.getX(i0) + c.getX(i1) + c.getX(i2)) / 3 * ic.r, (c.getY(i0) + c.getY(i1) + c.getY(i2)) / 3 * ic.g, (c.getZ(i0) + c.getZ(i1) + c.getZ(i2)) / 3 * ic.b] : [0.6, 0.6, 0.6]; tri(P[0], P[1], P[2], cl, lf && lf.getZ(i0) > 0 ? 1 : dbl); }
    }
  });
  // the sea
  for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let d; if (top) { d = eye[1]; } else { const dx = (x + 0.5 - W / 2) / k, dy = (HH / 2 - y - 0.5) / k, ry = F.y + dx * R.y + dy * U.y; if (ry >= -1e-5) continue; d = -eye[1] / ry; } if (d < zb[i]) { const deep = zb[i] === Infinity ? 1 : Math.min(1, (zb[i] - d) * (top ? 1 : 0.25) / 5); const m0 = 0.35 + 0.6 * deep; px[i * 3] = px[i * 3] * (1 - m0) + 0.06 * m0; px[i * 3 + 1] = px[i * 3 + 1] * (1 - m0) + 0.33 * m0; px[i * 3 + 2] = px[i * 3 + 2] * (1 - m0) + 0.42 * m0; } }
  const o = new Uint8Array(W * HH * 3); for (let i = 0; i < o.length; i++) o[i] = 255 * Math.pow(Math.max(0, Math.min(1, px[i])), 1 / 2.2); return o;
}
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, b.length + 4); return o; };
const shots = views.flatMap((v) => [[v, 0], [v, 1]]), cols = 1, rows = shots.length, SW = cols * W, SH = rows * HH, img = Buffer.alloc((SW * 3 + 1) * SH);
shots.forEach(([v, f], i) => { const o = render(v, f), ox = (i % cols) * W, oy = ((i / cols) | 0) * HH; for (let y = 0; y < HH; y++) img.set(o.subarray(y * W * 3, (y + 1) * W * 3), (oy + y) * (SW * 3 + 1) + 1 + ox * 3); });
const hd = Buffer.alloc(13); hd.writeUInt32BE(SW, 0); hd.writeUInt32BE(SH, 4); hd[8] = 8; hd[9] = 2;
writeFileSync(outFile, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
console.log(`${id}: ${outFile} ${SW} x ${SH}; near ${JSON.stringify(res.stats.near)}`);
process.exit(0);
