// Layout review (Phase 8): top-down maps of the home sea, each island, the Gullhaven town and the Driftwood Key village,
// drawn from the game's own ground and paint (node), with every place, building, dock, line and mark from collect-node.mjs.
// The rasters are PNGs; the labels are drawn over them by tests/layout/sheet.mjs (Playwright, a static page).
//   node --import ./tests/reef/register.mjs tests/layout/maps-node.mjs [outdir]   (default p8shots/layout/maps)
import * as THREE from 'three';
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const { collect } = await import('./collect-node.mjs');
const C = await collect(); const W = C.W, F = W.field;
const OUT = (process.argv[2] || new URL('../../p8shots/layout/maps/', import.meta.url).pathname).replace(/\/?$/, '/'); mkdirSync(OUT, { recursive: true });
function png(file, n, m, px) {
  const raw = Buffer.alloc((n * 3 + 1) * m); for (let j = 0; j < m; j++) { raw[j * (n * 3 + 1)] = 0; Buffer.from(px.buffer, j * n * 3, n * 3).copy(raw, j * (n * 3 + 1) + 1); }
  const T = []; for (let k = 0; k < 256; k++) { let c = k; for (let q = 0; q < 8; q++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; T[k] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(m, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const col = new THREE.Color(), SEA = new THREE.Color('#1d6f8f'), DEEP = new THREE.Color('#0b2f4a'), SHAL = new THREE.Color('#5ec9c4');
/** x0, z0: top-left (north is -z, up); step m per pixel; n x m pixels. contour: metres between height lines on land. */
function raster(name, x0, z0, step, n, m, contour = 10) {
  const px = new Uint8Array(n * m * 3), H = new Float32Array((n + 1) * (m + 1));
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) H[j * (n + 1) + i] = W.groundAt(x0 + i * step, z0 + j * step);
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const h = H[j * (n + 1) + i], hx = H[j * (n + 1) + i + 1], hz = H[(j + 1) * (n + 1) + i], x = x0 + i * step, z = z0 + j * step;
    const gx = (hx - h) / step, gz = (hz - h) / step, ny = 1 / Math.hypot(gx, 1, gz);
    F.paint(x, z, h, ny, col);
    let r = col.r, g = col.g, b = col.b;
    if (h < 0) {   // water over the bed: shallow turquoise to deep blue by depth
      const d = -h, t = Math.min(1, d / 40), w = Math.min(0.92, 0.35 + d / 6);
      const wr = SHAL.r + (DEEP.r - SHAL.r) * t, wg = SHAL.g + (DEEP.g - SHAL.g) * t, wb = SHAL.b + (DEEP.b - SHAL.b) * t;
      r = r * (1 - w) + wr * w; g = g * (1 - w) + wg * w; b = b * (1 - w) + wb * w;
    }
    const shade = Math.max(0.45, Math.min(1.35, 1 + (-gx - gz) * 0.8));
    let k = shade; if (h > 0 && contour && Math.floor(h / contour) !== Math.floor(hx / contour) || h > 0 && contour && Math.floor(h / contour) !== Math.floor(hz / contour)) k *= 0.7;
    if ((h >= 0) !== (hx >= 0) || (h >= 0) !== (hz >= 0)) { r = 0.98; g = 0.96; b = 0.85; k = 1; }   // the waterline at mean sea level
    const o = (j * n + i) * 3, lin = (v) => Math.min(255, Math.round(255 * Math.pow(Math.max(0, v * k), 1 / 2.2)));
    px[o] = lin(r); px[o + 1] = lin(g); px[o + 2] = lin(b);
  }
  png(OUT + name + '.png', n, m, px);
  return { name, x0, z0, step, n, m };
}
const maps = [];
const t0 = Date.now();
maps.push(raster('sea', -8000, -8000, 16, 1000, 1000, 0));
for (const I of C.islands) {
  const half = I.id === 'home' ? 260 : I.r * 1.25, step = Math.max(1, Math.round(half * 2 / 900 * 2) / 2), n = Math.round(half * 2 / step);
  maps.push({ ...raster('isle-' + I.id, I.x - half, I.z - half, step, n, n, I.id === 'volcano' ? 20 : I.id === 'cliffs' ? 10 : 2), isle: I.id });
  console.log('map', I.id, n + 'px', step + ' m/px', Date.now() - t0, 'ms');
}
if (C.town) { const T = C.town, cx = (T.hx + T.centre.x) / 2, cz = (T.hz + T.centre.z) / 2; maps.push({ ...raster('town-gullhaven', cx - 110, cz - 110, 0.25, 880, 880, 1), town: 'gull' }); }
maps.push({ ...raster('town-driftwood', -80, -70, 0.2, 800, 650, 1), town: 'home' });
delete C.W;
writeFileSync(OUT + 'maps.json', JSON.stringify({ maps, ...C }, (k, v) => (typeof v === 'function' ? undefined : v && v.isObject3D ? undefined : v)));
console.log('wrote', maps.length, 'maps to', OUT, Date.now() - t0, 'ms');
