// A small software renderer for node: draws merged vertex-coloured geometry (the Key's buildings, the outposts) on the game's own
// ground into a PNG, with no browser and no GPU. It is for looking at shapes, fit and collision while building; it has no toon ramp,
// no post pass and no shadows, so it never replaces a look at the real game.
//   sheet(cells, cols, w, h) -> PNG Buffer     cells: canvases from render()
//   render({ tris, w, h, eye, at, fov, night, sea }) -> canvas { w, h, px }
//   tris: [{ pos, col, kind: 'solid' | 'glass' | 'glow' | 'flat', lit?, tag? }]
import { deflateSync } from 'node:zlib';
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function render({ tris, w = 480, h = 340, eye, at, fov = 45, night = false, ss = 2 }) {
  const W = w * ss, HH = h * ss, z = new Float32Array(W * HH).fill(Infinity), px = new Float32Array(W * HH * 3);
  const F = norm(sub(at, eye)), R = norm(cross(F, [0, 1, 0])), U = cross(R, F), k = HH / 2 / Math.tan(fov * Math.PI / 360);
  const sun = norm([-0.45, 0.8, 0.5]), sky = night ? [0.02, 0.03, 0.06] : [0.55, 0.72, 0.86];
  for (let i = 0; i < W * HH; i++) { px[i * 3] = sky[0]; px[i * 3 + 1] = sky[1]; px[i * 3 + 2] = sky[2]; }
  const cam = (p) => { const d = sub(p, eye); return [dot(d, R), dot(d, U), dot(d, F)]; };
  const draw = (V, C, add) => {   // V: three camera-space points, C: their colours
    let poly = V.map((v, i) => ({ v, c: C[i] })); const out = [], n = 0.1;
    for (let i = 0; i < 3; i++) { const a = poly[i], b = poly[(i + 1) % 3]; if (a.v[2] >= n) out.push(a); if ((a.v[2] >= n) !== (b.v[2] >= n)) { const t = (n - a.v[2]) / (b.v[2] - a.v[2]); out.push({ v: a.v.map((x, j) => x + (b.v[j] - x) * t), c: a.c.map((x, j) => x + (b.c[j] - x) * t) }); } }
    for (let q = 1; q + 1 < out.length; q++) {
      const T = [out[0], out[q], out[q + 1]], S = T.map(({ v }) => [W / 2 + v[0] / v[2] * k, HH / 2 - v[1] / v[2] * k, 1 / v[2]]);
      const area = (S[1][0] - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (S[1][1] - S[0][1]); if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.floor(Math.min(S[0][0], S[1][0], S[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(S[0][0], S[1][0], S[2][0])));
      const y0 = Math.max(0, Math.floor(Math.min(S[0][1], S[1][1], S[2][1]))), y1 = Math.min(HH - 1, Math.ceil(Math.max(S[0][1], S[1][1], S[2][1])));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const X = x + 0.5, Y = y + 0.5, b1 = ((X - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (Y - S[0][1])) / area, b2 = ((S[1][0] - S[0][0]) * (Y - S[0][1]) - (X - S[0][0]) * (S[1][1] - S[0][1])) / area, b0 = 1 - b1 - b2;
        if (b0 < -1e-4 || b1 < -1e-4 || b2 < -1e-4) continue;
        const d = 1 / (b0 * S[0][2] + b1 * S[1][2] + b2 * S[2][2]), i = y * W + x; if (d >= z[i] + (add ? 0.03 : 0)) continue;
        for (let c = 0; c < 3; c++) { const v = b0 * T[0].c[c] + b1 * T[1].c[c] + b2 * T[2].c[c]; if (add) px[i * 3 + c] += v; else px[i * 3 + c] = v; }
        if (!add) z[i] = d;
      }
    }
  };
  for (const pass of [0, 1]) for (const M of tris) {
    const glow = M.kind === 'glow'; if (glow !== (pass === 1)) continue; if (glow && !night) continue;
    const { pos, col, lit } = M;
    for (let i = 0; i < pos.length; i += 9) {
      const P = [0, 3, 6].map((o) => [pos[i + o], pos[i + o + 1], pos[i + o + 2]]);
      if (Math.hypot((P[0][0] + P[1][0]) / 2 - at[0], P[0][2] - at[2]) > 140) continue;
      let C;
      if (M.kind === 'solid') {
        let N = norm(cross(sub(P[1], P[0]), sub(P[2], P[0]))); if (dot(N, sub(eye, P[0])) < 0) { if (M.front) continue; N = N.map((v) => -v); }   // both sides drawn unless front: true
        const s = Math.max(0, dot(N, sun)), l = night ? 0.1 + 0.05 * s : 0.42 + 0.14 * N[1] + 0.75 * s;
        C = [0, 3, 6].map((o) => [col[i + o] * l, col[i + o + 1] * l, col[i + o + 2] * l * (night ? 1.6 : 1)]);
      } else { const A = night && lit ? lit : col; C = [0, 3, 6].map((o) => [A[i + o], A[i + o + 1], A[i + o + 2]]); }
      draw(P.map(cam), C, glow);
    }
  }
  const o = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let a = 0; a < ss; a++) for (let b = 0; b < ss; b++) s += Math.min(1, px[((y * ss + a) * W + x * ss + b) * 3 + c]); o[(y * w + x) * 3 + c] = 255 * Math.pow(s / ss / ss, 1 / 2.2); }
  return { w, h, px: o };
}
export function sheet(cells, cols) {
  const w = cells[0].w, h = cells[0].h, rows = Math.ceil(cells.length / cols), g = 4, W = cols * w + (cols - 1) * g, H = rows * h + (rows - 1) * g, px = new Uint8Array(W * H * 3).fill(255);
  cells.forEach((c, i) => { const ox = (i % cols) * (w + g), oy = Math.floor(i / cols) * (h + g); for (let y = 0; y < h; y++) px.set(c.px.subarray(y * w * 3, (y + 1) * w * 3), ((oy + y) * W + ox) * 3); });
  return png(W, H, px);
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function png(w, h, rgb) {
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** The ground (and the sea at y 0) round a point as triangles, coloured by height. H(x, z) is the game's ground. */
export function groundTris(H, x0, z0, r, step = 0.5) {
  const pos = [], col = [], n = Math.ceil(2 * r / step), h = []; for (let i = 0; i <= n; i++) { h.push([]); for (let j = 0; j <= n; j++) h[i].push(H(x0 - r + i * step, z0 - r + j * step)); }
  const C = (y) => (y < 0.1 ? [0.45, 0.42, 0.3] : y < 1.6 ? [0.72, 0.62, 0.42] : [0.24, 0.36, 0.13]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const X = x0 - r + i * step, Z = z0 - r + j * step, a = [X, h[i][j], Z], b = [X + step, h[i + 1][j], Z], c = [X + step, h[i + 1][j + 1], Z + step], d = [X, h[i][j + 1], Z + step];
    for (const T of [[a, c, b], [a, d, c]]) for (const p of T) { pos.push(...p); col.push(...C(p[1])); }
  }
  const s = [x0 - r, z0 - r, x0 + r, z0 + r], sea = { kind: 'solid', pos: [s[0], 0, s[1], s[2], 0, s[3], s[2], 0, s[1], s[0], 0, s[1], s[0], 0, s[3], s[2], 0, s[3]], col: Array(6).fill([0.08, 0.3, 0.36]).flat() };
  return [{ kind: 'solid', pos, col }, sea];
}
/** Boxes ({ x, z, hw, hd, rot }) and posts ({ x, z, r }) as see-through-ish red outlines, to see the collision against the walls. */
export function colliderTris(H, boxes, obs, h = 1.7) {
  const pos = [], col = [], line = (a, b) => { const d = norm(sub(b, a)), s = norm(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [-d[2], 0, d[0]]).map((v) => v * 0.03), u = [0, 0.03, 0]; for (const o of [s, u]) { const q = [[a[0] - o[0], a[1] - o[1], a[2] - o[2]], [b[0] - o[0], b[1] - o[1], b[2] - o[2]], [b[0] + o[0], b[1] + o[1], b[2] + o[2]], [a[0] + o[0], a[1] + o[1], a[2] + o[2]]]; for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...q[i]); col.push(1, 0.05, 0.05); } } };
  const ring = (P) => { for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ya = H(a[0], a[1]), yb = H(b[0], b[1]); for (const k of [0.1, h]) line([a[0], ya + k, a[1]], [b[0], yb + k, b[1]]); line([a[0], ya, a[1]], [a[0], ya + h, a[1]]); } };
  for (const b of boxes) { const c = Math.cos(b.rot), s = Math.sin(b.rot); ring([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const lx = u * b.hw, lz = v * b.hd; return [b.x + lx * c + lz * s, b.z - lx * s + lz * c]; })); }
  for (const o of obs) ring([...Array(8)].map((_, i) => [o.x + Math.sin(i / 8 * 6.283) * o.r, o.z + Math.cos(i / 8 * 6.283) * o.r]));
  return { kind: 'flat', pos, col };
}
