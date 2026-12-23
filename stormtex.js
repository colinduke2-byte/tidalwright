// Tidewright: the storm clouds' texture (made once, at load). Three thunderheads seen from the side, built of heaped round puffs
// like the fair-weather cumulus of clouds.js, but lit when they are made: each point knows how much light reaches it from the
// right, from the left and from above, with one tower's shadow lying across the next. stormsky.js mixes the three by where the sun stands.
//   stormTexture() -> THREE.DataArrayTexture   layers: 0 the lone anvil, 1 the squall line, 2 the broken shower, 3 small heaps all over, for the detail
//     on the others and for what is seen from below (it tiles, and its r is how far a heap stands out)
//     across: -1..1 of the cloud's half width (STORM.wide), up: BASE is its level base, above it the towers, below it hanging scud
//   r: how far inside the cloud (its edge is a level of it), g: light from the right, b: from the left, a: from above
//   bakeStorm(layer, W, H, out, at)   the same without a texture (tests)
import * as THREE from 'three';

export const STORM = { w: 1024, h: 512, layers: 4, base: 0.12 };   // base: the row its level base lies on, as a share of the height

export function bakeStorm(layer, W, H, out, at = 0) {
  const N = W * H, Z = new Float32Array(N).fill(-1e4), F = new Float32Array(N), S = W / 1024, k8 = 1 / 2147483648;
  let seed = 7100 + layer * 977;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed * 0.5 * k8; };
  const base = STORM.base * H, cut = new Float32Array(W);
  // the underside: long uneven lobes with ragged scraps hanging from them, drawn up toward the ends
  const G = 64, lat = Float32Array.from({ length: G * G }, rnd), sm = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(x - i), v = sm(y - j), a = (j & 63) * G, b = ((j + 1) & 63) * G, i0 = i & 63, i1 = (i + 1) & 63; const p = lat[a + i0] + (lat[a + i1] - lat[a + i0]) * u, q = lat[b + i0] + (lat[b + i1] - lat[b + i0]) * u; return p + (q - p) * v; };
  for (let i = 0; i < W; i++) { const x = i / W; cut[i] = base + S * (22 * (noise(x * 9, layer + 0.5) - 0.5) + 14 * (noise(x * 27, layer + 7.5) - 0.5) + 6 * (noise(x * 80, layer + 3.5) - 0.5)); }
  // one puff: x, y, r in texels of a 1024 x 512 picture, z how far it stands toward the eye, sy its flatness, soft: how wide its edge melts
  const tile = layer === 3, mx = W - 1, my = H - 1;   // (the detail runs on round all four edges)
  const puff = (x, y, r, z, sy = 1, soft = 12, floor = true) => {
    x *= S; y *= S; r *= S; z *= S; soft *= S;
    const ry = r * sy, x0 = Math.floor(x - r), x1 = Math.ceil(x + r), y0 = Math.floor(y - ry), y1 = Math.ceil(y + ry), ir = 1 / r, iy = 1 / ry, is = r * Math.min(1, sy) / soft, kk = 0.34 * r, i4 = 0.25 / kk;
    for (let j = tile ? y0 : Math.max(0, y0), je = tile ? y1 : Math.min(my, y1); j <= je; j++) {
      const dy = (j - y) * iy, dy2 = dy * dy; if (dy2 >= 1) continue; const row = (j & my) * W;
      for (let i = tile ? x0 : Math.max(0, x0), ie = tile ? x1 : Math.min(mx, x1); i <= ie; i++) {
        const dx = (i - x) * ir, d2 = dx * dx + dy2; if (d2 >= 1) continue;
        let c = 1; if (floor && !tile) { c = (j - cut[i]) / (9 * S); if (c <= 0) continue; if (c > 1) c = 1; }
        const o = row + (i & mx), q = 1 - d2, h = Math.sqrt(q) * r + z, f = Math.min(c, 0.55 * q * is);
        if (f > F[o]) F[o] = f;
        const e = Z[o] - h, g = e < 0 ? -e : e;   // they run into one another softly, as heaped cloud does: no seam between two balls
        Z[o] = g < kk ? (e > 0 ? Z[o] : h) + (kk - g) * (kk - g) * i4 : e > 0 ? Z[o] : h;
      }
    }
  };
  // a heap: a puff with smaller ones on its shoulders, and smaller ones on theirs
  const heap = (x, y, r, z, deep = 2, sy = 1) => {
    puff(x, y, r, z, sy, 9 + r * 0.16);
    const n = deep > 2 ? 11 : deep === 2 ? 9 : 6;
    for (let q = 0; q < n; q++) {
      const a = -0.6 + 4.3 * rnd(), s = r * (0.26 + 0.26 * rnd()), e = 0.62 + 0.36 * rnd(), X = x + Math.cos(a) * r * e, Y = y + Math.sin(a) * r * e * sy;
      if (deep > 1 && s > 5) heap(X, Y, s, z + r * (0.80 - 0.5 * e), deep - 1); else puff(X, Y, s, z + r * (0.80 - 0.5 * e), 1, 9);
    }
  };
  // a tower: heaps climbing from the base to its head, leaning a little, narrower at the waist
  const B0 = 512 * STORM.base;
  const tower = (x, top, w, z, lean = 0) => {
    const n = Math.max(4, Math.round((top - B0) / (w * 0.42)));
    for (let q = 0; q <= n; q++) {
      const u = q / n, y = B0 + 0.35 * w + (top - B0 - 0.95 * w) * u, ww = w * (1.08 - 0.34 * u + 0.26 * u * u);
      for (let s = 0; s < 2; s++) heap(x + lean * u * u + (rnd() - 0.5) * ww * 1.15, y + (rnd() - 0.4) * w * 0.3, ww * (0.42 + 0.18 * rnd()), z + 24 * rnd() - 22 * u, 3);
    }
    heap(x + lean, top - w * 0.52, w * 0.52, z + 6, 3); heap(x + lean + w * 0.42, top - w * 0.78, w * 0.36, z + 10, 3); heap(x + lean - w * 0.44, top - w * 0.86, w * 0.34, z + 4, 3);
  };
  const shelf = (x0, x1, h, z) => { for (let x = x0; x < x1; x += 15 + 12 * rnd()) { const e = 1 - Math.pow(Math.abs((x - (x0 + x1) / 2) / ((x1 - x0) / 2)), 3); heap(x, B0 + 6 + h * rnd() * e, (17 + 16 * rnd()) * (0.5 + 0.5 * e), z + 12 * rnd(), 1); } };
  // the anvil: the tower's head spread out flat under the roof of the sky, far wider than the tower; combed into streaks at its ends
  const anvil = (cx, y, half, up, down, z) => {
    const j0 = Math.floor((y - down * 1.6) * S);
    for (let i = 0; i < W; i++) { const u = (i / S - cx) / half, a = Math.abs(u); if (a >= 1) continue; const e = Math.pow(1 - a, 0.55), n3 = noise(i / S * 0.05 + 7, 31), l0 = y - down * Math.exp(-a * 3.6) - 9 * n3 + 24 * a * a; for (let j = j0; j < H; j++) {
      const Y = j / S; if (Y > y + up * e * 1.26 + 6 || Y < l0 - 11) continue; const n1 = noise(i / S * 0.011 + 3, Y * 0.02 + layer * 5), n2 = noise(i / S * 0.035, Y * 0.13 + 9);
      const top = y + up * e * (0.66 + 0.6 * n1) + 12 * (n3 - 0.5), low = l0 - 20 * (n1 - 0.45) * (1 - a), m = Math.min(top - Y, (Y - low) * 0.5); if (m <= 0) continue;
      const o = j * W + i, f = Math.min(1, m / (9 + 22 * a)) * (1 - sm(Math.max(0, (a - 0.35) / 0.65)) * (0.25 + 1.1 * (1 - n2))); if (f > F[o]) F[o] = f;
      const h = (z + 40 * Math.sqrt(Math.min(1, m / 46)) + 26 * n1 + 5 * n2 - 20 * a + 1.5 * Math.min(0, Y - y + 6)) * S; if (h > Z[o]) Z[o] = h;
    } }
  };
  if (layer === 0) {
    anvil(545, 412, 478, 70, 130, 66); tower(400, 330, 104, -40, 26); tower(610, 300, 96, -30, -20); tower(505, 470, 140, 0, 10);
    tower(690, 208, 74, 26); tower(330, 230, 78, 30); tower(250, 160, 60, 44); tower(765, 150, 56, 40); shelf(170, 850, 40, 74);
  } else if (layer === 1) {
    anvil(585, 388, 434, 64, 110, 40);
    for (const [x, top, w, z] of [[300, 350, 104, -40], [560, 430, 128, -34], [770, 330, 100, -40], [430, 300, 88, 0], [665, 320, 92, 4], [190, 250, 80, 14], [880, 236, 78, 14], [350, 200, 70, 40], [540, 232, 78, 36], [740, 196, 66, 44], [110, 160, 58, 40], [950, 150, 52, 40]]) tower(x, top, w, z, (rnd() - 0.3) * 24);
    shelf(50, 985, 46, 84);
  } else if (tile) {
    Z.fill(-20); for (let q = 0; q < 110; q++) heap(rnd() * 1024, rnd() * 512, 26 + 38 * rnd(), 30 * rnd(), 3, 0.8);
  } else {
    for (const [x, top, w, z] of [[470, 360, 108, 0], [610, 270, 92, 12], [360, 236, 84, 18], [720, 190, 66, 26], [265, 160, 56, 30]]) tower(x, top, w, z, 20 * rnd());
    shelf(220, 790, 30, 60);
  }
  // scud under the base: scraps, softer, nothing to hold them up
  if (!tile) for (let q = 0; q < 90; q++) { const u = rnd() * 2 - 1, r = 7 + 17 * rnd(); puff(512 + u * (layer === 2 ? 230 : 370), B0 + 6 - 26 * rnd() * rnd(), r * 1.7, 60 + 10 * rnd(), 0.3 + 0.2 * rnd(), 22, false); }
  // soften the heights a little, so a face is a face and not a stack of balls
  const T = new Float32Array(N), P = (o) => (Z[o] > -9e3);
  for (let pass = 0; pass < 2; pass++) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = j * W + i, z = Z[o]; if (z < -9e3) { T[o] = z; continue; } let s = z * 2, n = 2; if (i > 0 && P(o - 1)) { s += Z[o - 1]; n++; } if (i < W - 1 && P(o + 1)) { s += Z[o + 1]; n++; } if (j > 0 && P(o - W)) { s += Z[o - W]; n++; } if (j < H - 1 && P(o + W)) { s += Z[o + W]; n++; } T[o] = s / n; } Z.set(T); }
  // light: from one side, coming a little from the front, each face by the way it is turned and by what stands before it
  // (twice: the great masses by a smoothed copy of the heap, and the puffs on them)
  const lamp = (Z, ch, step, n, line, slope, soft, lift, gk, add) => {   // step: texels toward the light; n: along the sweep; line(m): the first texel of sweep m (nearest the light)
    const M = N / n, inv = 1 / (soft * S);
    for (let m = 0; m < M; m++) {
      let o = line(m), top = -1e4, last = 200, zp = -1e4;
      for (let q = tile ? -n : 0; q < n; q++, o -= step) {
        if (q === 0) o = line(m);
        const z = Z[o]; top -= slope;
        if (z > -9e3) {
          const g = zp > -9e3 ? (z - zp) : 0;   // rising away from the light: it faces it
          let l = 0.5 + 0.52 * g * gk / Math.sqrt(1 + g * g * gk * gk) + lift; const sh = (top - z) * inv; if (sh > 0) l *= 1 - 0.86 * Math.min(1, sh);
          if (z > top) top = z; last += ((l < 0 ? 0 : l > 1 ? 1 : l) * 255 - last) * 0.5; zp = z;
        } else { zp = -1e4; }
        if (q >= 0) out[at + o * 4 + ch] = add ? out[at + o * 4 + ch] + last * add : last * (1 - KF);
      }
    }
  };
  const KF = 0.42, C = blurred(Z, W, H, Math.round(7 * S), tile), right = (m) => m * W + W - 1, left = (m) => m * W, high = (m) => (H - 1) * W + m;
  lamp(C, 1, 1, W, right, 0.40, 40, 0.06, 1.5, 0); lamp(C, 2, -1, W, left, 0.40, 40, 0.06, 1.5, 0); lamp(C, 3, W, H, high, 0.30, 64, 0.04, 1.5, 0);
  lamp(Z, 1, 1, W, right, 0.5, 26, 0.08, 1, KF); lamp(Z, 2, -1, W, left, 0.5, 26, 0.08, 1, KF); lamp(Z, 3, W, H, high, 0.36, 40, 0.06, 1, KF);
  if (tile) for (let o = 0; o < N; o++) F[o] = Math.max(0, Math.min(1, 0.5 + (Z[o] - C[o]) / (44 * S)));   // (its r: how far this heap stands out from those about it)
  for (let o = 0; o < N; o++) out[at + o * 4] = Math.min(1, F[o]) * 255;
}

// The heights, smoothed over r texels (a box twice), empty air left out.
function blurred(Z, W, H, r, wrap = false) {
  let A = Z, B = new Float32Array(Z.length);
  for (let pass = 0; pass < 4; pass++) {
    const across = pass % 2 === 0, n = across ? W : H, M = across ? H : W, st = across ? 1 : W;
    for (let m = 0; m < M; m++) {
      const o0 = across ? m * W : m; let s = 0, c = 0;
      for (let q = wrap ? -2 * r - 1 : -r; q < n; q++) { const i = q + r, k = q - r - 1; if (i < n || wrap) { const z = A[o0 + (i < n ? i < 0 ? i + n : i : i - n) * st]; if (z > -9e3) { s += z; c++; } } if (k >= 0 || (wrap && q >= 0)) { const z = A[o0 + (k < 0 ? k + n : k) * st]; if (z > -9e3) { s -= z; c--; } } if (q >= 0) { const o = o0 + q * st; B[o] = A[o] > -9e3 ? s / c : -1e4; } }
    }
    const t = A === Z ? new Float32Array(Z.length) : A; A = B; B = t;
  }
  return A;
}

export function stormTexture() {
  const { w, h, layers } = STORM, data = new Uint8Array(w * h * 4 * layers);
  for (let i = 0; i < layers; i++) bakeStorm(i, w, h, data, i * w * h * 4);
  const t = new THREE.DataArrayTexture(data, w, h, layers);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
