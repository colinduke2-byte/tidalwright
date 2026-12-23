// Tidewright: the clouds. Painted cumulus: banks that stand on the horizon with flat bases and puffed tops, patches of the same
// cloud overhead, high thin streaks on some days, a closed grey deck in bad weather, and squalls seen from afar (a dark bank with
// rain falling from it, where the weather's own fronts are: weather.js). horizon.js draws them on the sky dome; ocean.js mirrors
// them in the water; sky.js sets the colours, the cover, the drift and the squalls.
//   cloudUniforms() -> the uniforms (one set, shared by the sky and the water)     cloudTexture() -> their one texture (made once)
//   CLOUD_GLSL      GLSL: vec4 twClouds(vec3 dir, float px) (dir: unit view direction, px: a pixel's angle) and vec4 twCloudRefl(vec3 dir)
//                   Needs uSkySun, uHzCol, uGlowCol and uGlowK from the includer (SKY_GLSL has them).
// The texture has four layers, all made of the same soft round puffs or noise, tiling: 0 the banks (across: half the way round the
// horizon, up: height in the sky), 1 the patches seen from below, 2 noise, 3 billows all over (squalls, the closed deck). r: how far inside the cloud (its edge is a level of it, so it
// stays crisp however large it is drawn), g b: which way its surface faces, a: how soon it appears as the cover grows.
// Cost: five texture reads a pixel of sky (as before), two in the water (four before); no draw call of its own beyond the one it had.
import * as THREE from 'three';

const W = 1024, H = 512;
export const CLOUDS = { cells: 3, w: W, h: H };

export function cloudTexture() {
  const data = new Uint8Array(W * H * 4 * 4);
  let seed = 90210;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const Z = new Float32Array(W * H), F = new Float32Array(W * H), R = new Float32Array(W * H);
  // One cloud: its puffs into Z (how far it stands toward the eye), F (how far inside) and R (its rank). wrapY: tiles upward too.
  const under = new Float32Array(W);   // how far a bank's underside hangs below its level, by column (texels): uneven, and drawn up at its ends
  const puff = (x, y, r, z, rank, base, wrapY) => {
    const x0 = Math.floor(x - r), x1 = Math.ceil(x + r), y0 = Math.floor(y - r), y1 = Math.ceil(y + r), ir = 1 / r;
    for (let j = y0; j <= y1; j++) {
      if (!wrapY && (j < 0 || j >= H)) continue;
      const row = (wrapY ? j & (H - 1) : j) * W; if (base >= 0 && j <= base - 10) continue;
      const dy = (j - y) * ir, dy2 = dy * dy; if (dy2 >= 1) continue;
      for (let i = x0; i <= x1; i++) {
        const dx = (i - x) * ir, d2 = dx * dx + dy2; if (d2 >= 1) continue;
        const o = row + (i & (W - 1)), cut = base < 0 ? 1 : Math.min(1, (j - base + under[i & (W - 1)]) / 9); if (cut <= 0) continue;
        const h = Math.sqrt(1 - d2) * r + z;
        if (F[o] < cut) { const f = Math.min(cut, (1 - Math.sqrt(d2)) * r / 16); if (f > F[o]) F[o] = f; }
        if (h > Z[o]) { Z[o] = h; R[o] = rank; }
      }
    }
  };
  const bake = (layer, k) => {   // Z -> slopes, softened a little
    const S = new Float32Array(W * H), at = (i, j) => (j & (H - 1)) * W + (i & (W - 1));   // (both powers of two)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) S[j * W + i] = (Z[j * W + i] * 4 + Z[at(i - 1, j)] * 2 + Z[at(i + 1, j)] * 2 + Z[at(i, j - 1)] * 2 + Z[at(i, j + 1)] * 2 + Z[at(i - 2, j)] + Z[at(i + 2, j)] + Z[at(i, j - 2)] + Z[at(i, j + 2)]) / 16;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = j * W + i, q = (layer * W * H + o) * 4;
      const c = S[o], v = (e) => (Z[e] > 0 ? S[e] : c);   // (past its edge a cloud keeps its own height: no dark line round it)
      let nx = -(v(at(i + 2, j)) - v(at(i - 2, j))) * k, ny = -(v(at(i, j + 2)) - v(at(i, j - 2))) * k; const l = Math.sqrt(1 + nx * nx + ny * ny); nx /= l; ny /= l;
      data[q] = F[o] * 255; data[q + 1] = 127.5 + 127.5 * nx; data[q + 2] = 127.5 + 127.5 * ny; data[q + 3] = R[o] * 255;
    }
    Z.fill(0); F.fill(0); R.fill(0);
  };
  // 0: the banks, small and far ones first, then the big ones in front of them
  const banks = [];
  for (let i = 0; i < 9; i++) banks.push([(i + 0.7 * rnd()) / 9 * W, 40 + 30 * rnd(), 26 + 34 * rnd(), 24 + 26 * rnd()]);
  for (let i = 0; i < 5; i++) banks.push([(i + 0.15 + 0.6 * rnd()) / 5 * W, 58 + 42 * rnd(), 70 + 60 * rnd(), 60 + 70 * rnd() + (i === 1 || i === 3 ? 120 * rnd() + 40 : 0)]);
  banks.forEach(([cx, base, w, h], n) => {
    const rank = 0.12 + 0.86 * ((n * 0.618034 + 0.2) % 1), z0 = 30 * n, tops = 2 + Math.floor(rnd() * 3), T = [];
    for (let t = 0; t < tops; t++) T.push([(rnd() * 1.3 - 0.65) * w, h * (0.55 + 0.45 * rnd()), w * (0.3 + 0.3 * rnd())]);
    const high = (x) => { let e = h * 0.3 * Math.sqrt(Math.max(0, 1 - (x / w) * (x / w))); for (const [tx, th, tw] of T) e = Math.max(e, th * Math.exp(-((x - tx) / tw) * ((x - tx) / tw))); return e * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x) / w, 4))); };
    const lump = Math.min(3, 1.4 + h * 0.03), lift = Math.min(9, 3 + h * 0.1);   // (soft round lobes, never teeth)
    for (let x = -Math.ceil(w * 1.6); x <= w * 1.6; x++) { const e = Math.abs(x) / w; under[Math.floor(cx + x) & (W - 1)] = lump * (1.6 * Math.abs(Math.sin(x * 0.072 + n * 2.1)) + 0.8 * Math.abs(Math.sin(x * 0.171 + n * 4.7)) - 0.8) - lift * e * e * e; }
    const N = 26 + Math.floor(w / 4 + h / 5);
    for (let k = 0; k < N; k++) {
      const x = (rnd() * 2 - 1) * w * 0.94, top = high(x), r = Math.max(7, (0.10 + 0.13 * rnd()) * Math.min(w, h + 30) + 4), y = base + Math.max(1, (top - r * 0.7) * Math.pow(rnd(), 0.55)), z = z0 + 8 * rnd() + 0.05 * (h - y + base);
      puff(cx + x, y, r, z, rank, base, false);
      for (let q = 0; q < 5; q++) { const a = rnd() * 6.283, s = r * (0.28 + 0.24 * rnd()); puff(cx + x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82, s, z + r * 0.35, rank, base, false); }
    }
  });
  bake(0, 0.32);
  // 1: the patches overhead
  for (let n = 0; n < 40; n++) {
    const cx = rnd() * W, cy = rnd() * H, w = 24 + 62 * rnd() * rnd() + 12 * rnd(), rank = 0.05 + 0.95 * ((n * 0.618034) % 1), a = rnd() * 6.283, N = 10 + Math.floor(w / 3);
    for (let k = 0; k < N; k++) {
      const t = rnd() * 6.283, q = Math.sqrt(rnd()) * w, ex = Math.cos(t) * q, ey = Math.sin(t) * q * 0.55, x = cx + ex * Math.cos(a) - ey * Math.sin(a), y = cy + ex * Math.sin(a) + ey * Math.cos(a), r = (0.16 + 0.24 * rnd()) * w * (1.15 - 0.6 * q / w) + 3;
      puff(x, y, r, 4 * rnd(), rank, -1, true);
      for (let s = 0; s < 4; s++) { const b = rnd() * 6.283; puff(x + Math.cos(b) * r * 0.85, y + Math.sin(b) * r * 0.85, r * (0.25 + 0.25 * rnd()), r * 0.3, rank, -1, true); }
    }
  }
  bake(1, 0.3);
  // 3: billows all over, big ones with small ones on them, for the squalls and the closed deck. r: how far a billow stands out
  for (let n = 0; n < 150; n++) {
    const x = rnd() * W, y = rnd() * H, r = 34 + 40 * rnd(), z = 26 * rnd(); puff(x, y, r, z, 1, -1, true);
    for (let q = 0; q < 9; q++) { const a = rnd() * 6.283, s = r * (0.22 + 0.22 * rnd()), e = 0.55 + 0.35 * rnd(); puff(x + Math.cos(a) * r * e, y + Math.sin(a) * r * e, s, z + r * (0.95 - 0.55 * e), 1, -1, true); }
  }
  for (let o = 0; o < W * H; o++) F[o] = Math.min(1, Z[o] / 96);
  bake(3, 0.2);
  // 2: smooth noise, two fields (a 256 tile, laid 4 by 2)
  const N = 256, sm = (t) => t * t * (3 - 2 * t), oct = [8, 16, 32, 64, 128].map((g, i) => [g, [0.46, 0.27, 0.15, 0.08, 0.04][i], Float32Array.from({ length: g * g * 2 }, rnd)]), T2 = new Uint8Array(N * N * 2);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0; c < 2; c++) {
    let v = 0;
    for (const [g, w, a] of oct) { const fx = x / N * g, fy = y / N * g, i0 = fx | 0, j0 = fy | 0, tx = sm(fx - i0), ty = sm(fy - j0), i1 = (i0 + 1) % g, j1 = (j0 + 1) % g, q = c * g * g, A = a[q + j0 * g + i0], B = a[q + j0 * g + i1], C = a[q + j1 * g + i0], D = a[q + j1 * g + i1]; const p = A + (B - A) * tx; v += w * (p + (C + (D - C) * tx - p) * ty); }
    T2[(y * N + x) * 2 + c] = Math.min(255, v * 255);
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = (2 * W * H + y * W + x) * 4, s = ((y % N) * N + (x % N)) * 2; data[q] = T2[s]; data[q + 1] = T2[s + 1]; data[q + 2] = 0; data[q + 3] = 255; }
  const t = new THREE.DataArrayTexture(data, W, H, 4);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** The clouds' uniforms (sky.js drives them). ocean.js keeps one set in LOOK.cloud so the water and the sky share it. */
export function cloudUniforms() {
  return { uCloudTex: { value: null }, uCloudOff: { value: new THREE.Vector4() },   // the patches' drift (x, y), the banks' turn, the streaks' drift
    uCloudCov: { value: 0.4 }, uCloudK: { value: 1 }, uCloudHigh: { value: 0.3 },     // cover, strength (0 in thick fog), high streaks 0..1
    uCloudLit: { value: new THREE.Color('#ffffff') }, uCloudShade: { value: new THREE.Color('#a9c4dc') },
    uCloudCell: { value: Array.from({ length: CLOUDS.cells }, () => new THREE.Vector4(0, 1, 0, 0)) },   // squalls: direction (x, z), half its width (rad), strength 0..1
    uCloudCellY: { value: new THREE.Vector3(0.3, 0.3, 0.3) }, uCloudCellF: { value: new THREE.Vector3() } };   // how high each stands (sin of the angle), and the lightning in it (squalls.js)
}

export const CLOUD_GLSL = /* glsl */`
  uniform highp sampler2DArray uCloudTex; uniform vec4 uCloudOff, uCloudCell[${CLOUDS.cells}]; uniform vec3 uCloudLit, uCloudShade, uCloudCellY, uCloudCellF; uniform float uCloudCov, uCloudK, uCloudHigh;
  // Light on a face of cloud: three soft steps, as a brush would lay them.
  float twCloudTone(vec3 n, vec3 l) { float k = dot(n, l); return 0.5 * smoothstep(-0.30, 0.18, k) + 0.5 * smoothstep(0.28, 0.62, k); }
  // The banks that stand on the horizon, seen from the side. sc: 1 the near ones, more for smaller ones farther off.
  vec4 twCloudBank(vec3 d, float sc, float turn, float lod, float rag, float thr) {
    vec2 uv = vec2(atan(d.x, d.z) * 0.31830989 * sc + turn, d.y * 1.45 * sc);
    if (uv.y > 0.97) return vec4(0.0);
    vec4 q = textureLod(uCloudTex, vec3(uv, 0.0), lod);
    float w = 0.10 + 0.10 * lod, a = smoothstep(0.30 - w, 0.30 + w, q.r + rag) * smoothstep(thr - 0.02, thr + 0.02, q.a);
    if (a < 0.004) return vec4(0.0);
    vec2 h = normalize(d.xz + 1e-5); vec3 n = vec3(q.gb * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
    // (the sun in the bank's own frame: along the horizon to the right, up, toward the eye)
    vec3 l = vec3(dot(uSkySun.xz, vec2(h.y, -h.x)), uSkySun.y, -0.7 * dot(uSkySun.xz, h));
    float t = twCloudTone(n, normalize(l + vec3(0.0, 0.40, 0.10))) * (0.62 + 0.38 * smoothstep(-0.55, 0.15, n.y));
    return vec4(t, q.r, n.y, a);
  }
  vec3 twCloudPaint(float t, vec3 d, float edge) {
    vec3 c = mix(uCloudShade, uCloudLit, t);
    float sd = max(dot(d, uSkySun), 0.0);
    return c + uGlowCol * (pow(sd, 6.0) * (1.0 - edge * 0.65) * uGlowK * 0.9);   // a silver lining round the sun, strongest on the thin edges
  }
  // Squalls on the horizon: a dark bank with a ragged top, and rain falling from it down to the sea.
  void twSqualls(vec3 d, inout vec4 o, float lod) {
    vec2 h = normalize(d.xz + 1e-5);
    for (int i = 0; i < ${CLOUDS.cells}; i++) {
      vec4 C = uCloudCell[i]; if (C.w < 0.01) continue;
      float c = dot(h, C.xy); if (c < 0.0) continue;
      float x = asin(clamp(h.x * C.y - h.y * C.x, -1.0, 1.0)) / C.z, top = i == 0 ? uCloudCellY.x : i == 1 ? uCloudCellY.y : uCloudCellY.z;
      if (abs(x) > 1.6) continue;
      float y = d.y / top; if (y > 1.5) continue;
      float s = float(i) * 0.37, ang = x * C.z;
      vec4 q = textureLod(uCloudTex, vec3(ang * 0.55 + s + uCloudOff.w, d.y * 1.10, 3.0), lod);                // its billows
      vec2 nz = textureLod(uCloudTex, vec3(ang * 0.20 + s - uCloudOff.w, d.y * 0.30, 2.0), lod).rg;           // its own shape
      float ns = textureLod(uCloudTex, vec3(ang * 1.6 - d.y * 0.55 + s + uCloudOff.w * 6.0, d.y * 0.10, 2.0), lod).r;   // the shafts of the rain, leaning with the wind
      float ax = abs(x + (nz.g - 0.5) * 0.45 + (q.r - 0.5) * 0.10);
      float crest = 1.06 - 0.60 * ax * ax + (nz.r - 0.5) * 0.9 + (q.r - 0.60) * 0.40;                         // how high it stands here
      float body = smoothstep(crest, crest - 0.035, y) * smoothstep(0.25, 0.31, y + (q.r - 0.5) * 0.10 + (nz.g - 0.5) * 0.12) * (1.0 - smoothstep(0.98, 1.06, ax));
      float rain = (1.0 - smoothstep(0.40, 0.95, ax + (ns - 0.5) * 0.5)) * (1.0 - smoothstep(0.27, 0.38, y)) * (0.66 + 0.55 * (ns - 0.5)) * smoothstep(0.35, 0.75, C.w);
      vec3 n = vec3(q.gb * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
      float t = twCloudTone(n, normalize(vec3(dot(uSkySun.xz, vec2(h.y, -h.x)), uSkySun.y + 0.35, 0.15 - dot(uSkySun.xz, h)))), up = smoothstep(0.30, 1.0, y / max(crest, 0.35));
      vec3 ink = uCloudShade * vec3(0.23, 0.28, 0.36), dark = mix(ink, uCloudShade * vec3(0.62, 0.68, 0.76), up * 0.65 + 0.35 * t * (0.35 + 0.65 * up));
      dark = mix(dark, uCloudLit, 0.55 * t * up * up);                                                        // the light catches only its heads
      vec3 veil = mix(ink * 1.5, uHzCol, 0.20);
      float fl = i == 0 ? uCloudCellF.x : i == 1 ? uCloudCellF.y : uCloudCellF.z;
      if (fl > 0.003) { float g = fl * exp(-3.0 * (x * x + (y - 0.5) * (y - 0.5) * 2.0)); dark += vec3(0.50, 0.55, 0.72) * g * (0.35 + 1.0 * q.r); veil += vec3(0.30, 0.34, 0.46) * g; }
      dark = mix(dark, uHzCol, 0.30 * exp(-d.y * 7.0));
      veil = mix(veil, uHzCol, 0.92 * exp(-d.y * 38.0));                                                      // at its foot the rain goes into the haze over the sea's far edge
      float a = body * min(1.0, C.w * 1.6) * 0.97, r = clamp(rain, 0.0, 0.88) * C.w;
      o.rgb = mix(o.rgb, dark, a / max(a + o.a * (1.0 - a), 1e-4)); o.a = a + o.a * (1.0 - a);
      o.rgb = mix(o.rgb, veil, r / max(r + o.a * (1.0 - r), 1e-4)); o.a = r + o.a * (1.0 - r);
    }
  }
  vec4 twClouds(vec3 d, float px) {
    if (uCloudK < 0.004 || d.y < 0.0) return vec4(0.0);
    vec4 o = vec4(0.0);
    vec2 p = d.xz / (d.y + 0.16);                                     // a curved deck: it crowds and flattens toward the horizon
    float lod0 = max(log2(px * ${(W / Math.PI).toFixed(1)}), 0.0), lodP = max(log2(px * ${(W / 9).toFixed(1)} / (d.y + 0.16) / (d.y + 0.16)), 0.0);
    float over = smoothstep(0.62, 1.02, uCloudCov);                   // 0: separate clouds, 1: one closed deck
    vec4 nz = textureLod(uCloudTex, vec3(p * 0.21 + uCloudOff.xy * 1.6, 2.0), max(lodP, 0.0));
    float rag = (textureLod(uCloudTex, vec3(d.xz * 2.1 + d.y * 1.7, 2.0), lod0 + 1.0).r - 0.5) * 0.34;
    // high thin streaks, behind everything
    if (uCloudHigh > 0.01) {
      vec2 s = vec2(p.x * 0.83 + p.y * 0.55, p.y * 0.83 - p.x * 0.55);
      float c = textureLod(uCloudTex, vec3(s * vec2(0.05, 0.30) + vec2(uCloudOff.w * 0.5, (nz.g - 0.5) * 0.18), 2.0), 0.0).g;
      float a = smoothstep(0.50, 0.80, c + (nz.r - 0.5) * 0.30) * uCloudHigh * smoothstep(0.10, 0.34, d.y) * (1.0 - over);
      o = vec4(twCloudPaint(0.85, d, 0.3), a * 0.62);
    }
    // the patches overhead (and, in bad weather, the closed deck they grow into)
    float dk = smoothstep(0.17, 0.36, d.y);
    if (dk > 0.0) {
      vec4 q = textureLod(uCloudTex, vec3(p * vec2(0.111, 0.222) + uCloudOff.xy, 1.0), lodP);
      float w = 0.09 + 0.08 * lodP, thr = 1.0 - uCloudCov * 0.92, a = smoothstep(0.28 - w, 0.28 + w, q.r + rag) * smoothstep(thr - 0.02, thr + 0.02, q.a) * dk;
      if (a > 0.004) {
        vec3 n = vec3(q.g * 2.0 - 1.0, 0.0, q.b * 2.0 - 1.0); float t = clamp(0.50 + 0.75 * dot(n.xz, normalize(uSkySun.xz + 1e-4)) + (0.42 - q.r) * 0.55 + 0.25 * uSkySun.y, 0.0, 1.0);   // from below: light at the thin edges and the side to the sun
        t = mix(t, 0.5 * smoothstep(0.22, 0.42, t) + 0.5 * smoothstep(0.58, 0.80, t), 0.75);
        vec3 c = twCloudPaint(t, d, q.r); o.rgb = mix(o.rgb, c, a / max(a + o.a * (1.0 - a), 1e-4)); o.a = a + o.a * (1.0 - a);
      }
    }
    // the banks on the horizon, far ones first
    float thr = 0.98 - uCloudCov * 0.95, haze = exp(-d.y * 11.0);
    vec4 b = twCloudBank(d, 2.0, uCloudOff.z * 0.5 + 0.31, lod0 + 1.0, rag * 0.7, thr * 0.85);
    if (b.w > 0.0) { vec3 c = mix(twCloudPaint(b.x, d, b.y), uHzCol, 0.30 + 0.45 * haze); o.rgb = mix(o.rgb, c, b.w / max(b.w + o.a * (1.0 - b.w), 1e-4)); o.a = b.w + o.a * (1.0 - b.w); }
    b = twCloudBank(d, 1.0, uCloudOff.z, lod0, rag, thr);
    if (b.w > 0.0) { vec3 c = mix(twCloudPaint(b.x, d, b.y), uHzCol, 0.06 + 0.55 * haze); o.rgb = mix(o.rgb, c, b.w / max(b.w + o.a * (1.0 - b.w), 1e-4)); o.a = b.w + o.a * (1.0 - b.w); }
    if (over > 0.0) {   // the closed deck: long soft rolls of grey, darker below, that run together with whatever stood there before
      vec4 q = textureLod(uCloudTex, vec3(p * vec2(0.085, 0.17) + uCloudOff.xy, 3.0), lodP);
      vec2 l = normalize(uSkySun.xz + 1e-4); float r = (q.r - 0.55) * 0.9 + (nz.r - 0.5) * 1.3 + dot(q.gb * 2.0 - 1.0, l) * 0.35, t = 0.5 * smoothstep(-0.16, 0.10, r) + 0.5 * smoothstep(0.12, 0.34, r);
      vec3 c = mix(uCloudShade * 0.84, mix(uCloudShade, uCloudLit, 0.62), t); c = mix(c, uHzCol, 0.10 + 0.75 * exp(-d.y * 6.5));
      float a = over * smoothstep(0.0, 0.08, d.y);
      o.rgb = mix(o.rgb, c, a * 0.88); o.a = max(o.a, a);
    }
    o.a *= smoothstep(0.0, 0.035, d.y);
    twSqualls(d, o, lod0);
    o.a *= uCloudK;
    return o;
  }
  // The clouds as the water mirrors them: the big shapes only, soft-edged (the ripples break the picture up anyway).
  vec4 twCloudRefl(vec3 d) {
    if (d.y < 0.03 || uCloudK < 0.004) return vec4(0.0);
    vec2 p = d.xz / (d.y + 0.16); float over = smoothstep(0.62, 1.02, uCloudCov);
    vec4 q = textureLod(uCloudTex, vec3(p * vec2(0.111, 0.222) + uCloudOff.xy, 1.0), 2.5);
    float thr = 1.0 - uCloudCov * 0.92, a = smoothstep(0.10, 0.45, q.r) * smoothstep(thr - 0.05, thr + 0.05, q.a) * smoothstep(0.17, 0.36, d.y) * 0.9;
    vec3 c = twCloudPaint(0.72, d, q.r);
    vec4 b = twCloudBank(d, 1.0, uCloudOff.z, 2.5, 0.0, 0.98 - uCloudCov * 0.95);
    c = mix(c, mix(twCloudPaint(b.x, d, b.y), uHzCol, 0.06 + 0.55 * exp(-d.y * 11.0)), b.w); a = max(a, b.w);
    c = mix(c, mix(uCloudShade, uCloudLit, 0.35), over); a = max(a, over * 0.9);
    for (int i = 0; i < ${CLOUDS.cells}; i++) { vec4 C = uCloudCell[i]; if (C.w < 0.01) continue; vec2 h = normalize(d.xz + 1e-5); float x = abs(asin(clamp(h.x * C.y - h.y * C.x, -1.0, 1.0))) / C.z, s = step(0.0, dot(h, C.xy)) * (1.0 - smoothstep(0.6, 1.1, x)) * (1.0 - smoothstep(0.7, 1.2, d.y / (i == 0 ? uCloudCellY.x : i == 1 ? uCloudCellY.y : uCloudCellY.z))) * C.w * 0.85; c = mix(c, uCloudShade * vec3(0.32, 0.37, 0.45), s); a = max(a, s); }
    return vec4(c, a * uCloudK);
  }
`;
