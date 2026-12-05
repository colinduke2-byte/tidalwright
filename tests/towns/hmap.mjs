// Height-field probe for island shapes (node, no browser): node tests/towns/hmap.mjs <island id> [out.png] [half] [step]
// Writes a shaded relief PNG (via a tiny PNG encoder) and prints a few profiles. Used to design the terrain shapes.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.removeEventListener ??= () => {}; globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {} }), head: { appendChild() {} }, body: { appendChild() {} } };
const { ISLANDS } = await import('../../atlas.js');
const id = process.argv[2] || 'cliffs', I = ISLANDS.find((q) => q.id === id);
const mod = await import(process.env.SHAPE_FILE ? new URL(process.env.SHAPE_FILE, `file://${process.cwd()}/`).href : `../../islands/${I.kind}.js`);   // SHAPE_FILE: try a variant
const shp = mod.shape(I);
export { I, shp };
const out = process.argv[3];
if (out) {
  const half = +(process.argv[4] || I.r * 1.15), step = +(process.argv[5] || 2), n = Math.floor(half * 2 / step);
  const OX = +(process.argv[6] || 0), OZ = +(process.argv[7] || 0);   // centre offset from the island centre
  const H = (x, z) => shp.height(x, z) ?? -40;
  const px = new Uint8Array(n * n * 3); const col = { r: 0, g: 0, b: 0, lerp() {} };
  const fake = new (await import('three')).Color();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = I.x + OX - half + i * step, z = I.z + OZ - half + j * step, h = H(x, z);
    const dx = H(x + step, z) - h, dz = H(x, z + step) - h; const ny = 1 / Math.hypot(dx / step, 1, dz / step);
    const shade = Math.max(0.15, Math.min(1.2, 0.75 + (-dx - dz) / step * 0.9)) * (!process.env.NOCONT && h > 0 && Math.floor(h / 5) !== Math.floor((h + Math.abs(dx) + Math.abs(dz)) / 5) ? 0.55 : 1);
    if (shp.color) shp.color(x, z, h, ny, fake); else fake.setRGB(0.5, 0.5, 0.5);
    let r = fake.r, g = fake.g, b = fake.b; if (h < 0) { r *= 0.5; g *= 0.6; b = Math.min(1, b * 0.8 + 0.25); }
    const k = (j * n + i) * 3; px[k] = Math.min(255, r * shade * 330); px[k + 1] = Math.min(255, g * shade * 330); px[k + 2] = Math.min(255, b * shade * 330);
  }
  const { writeFileSync } = await import('node:fs'); const zlib = await import('node:zlib');
  const raw = Buffer.alloc((n * 3 + 1) * n); for (let j = 0; j < n; j++) { raw[j * (n * 3 + 1)] = 0; Buffer.from(px.buffer, j * n * 3, n * 3).copy(raw, j * (n * 3 + 1) + 1); }
  const crc = (b) => { let c, t = []; for (let k = 0; k < 256; k++) { c = k; for (let q = 0; q < 8; q++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[k] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(n, 0); ih.writeUInt32BE(n, 4); ih[8] = 8; ih[9] = 2;
  writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log('wrote', out, n + 'px', 'step', step);
}
