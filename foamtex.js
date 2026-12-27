// Tidewright: what foam looks like. One small texture made in code at load (no file), read by everything white on the water:
// whitecaps, surf, the wash at a beach, the foam round a hull and the wakes, so they all break up the same way.
//   r   cover: evenly spread over 0..1, so "white where r > 1 - k" whitens the share k of the water. Much cover is a sheet with
//       round holes, half is ragged patches, a little is loose flecks
//   g   the same made of small bubbles (ragged edges, tone inside the patches)
//   b   broad patches (which stretch of crest breaks)
//   a   broad patches of another draw
// Tiles are whole powers of two metres, so a shift of the moving origin (4096 m, origin.js) lands on the same texels.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function foamFields(N = 256, seed = 7741) {
  const r = rng(seed), n2 = N * N, out = [0, 1, 2, 3].map(() => new Float32Array(n2));
  const lattice = (C) => ({ C, L: Float32Array.from({ length: C * C }, r) });
  const val = ({ C, L }, u, v) => {
    const x = u * C, y = v * C, xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi; fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const m = (k) => ((k % C) + C) % C, x0 = m(xi), x1 = m(xi + 1), y0 = m(yi) * C, y1 = m(yi + 1) * C;
    return (L[y0 + x0] * (1 - fx) + L[y0 + x1] * fx) * (1 - fy) + (L[y1 + x0] * (1 - fx) + L[y1 + x1] * fx) * fy;
  };
  const cells = (C) => ({ C, P: Float32Array.from({ length: C * C * 3 }, r) });
  const hole = ({ C, P }, u, v) => {   // round holes of many sizes: 0 in the middle of one, 1 between them
    const x = u * C, y = v * C, xi = Math.floor(x), yi = Math.floor(y); let h = 1;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const cx = xi + a, cy = yi + b, k = ((((cy % C) + C) % C) * C + (((cx % C) + C) % C)) * 3, R = 0.25 + 0.65 * P[k + 2] * P[k + 2];
      const d = Math.hypot(cx + P[k] - x, cy + P[k + 1] - y) / R; if (d < 1) h = Math.min(h, d * d * (2 - d * d));
    }
    return h;
  };
  const A = [3, 7, 15, 31].map(lattice), W = [5, 5].map(lattice), H1 = cells(11), H2 = cells(26), F = [23, 47, 90].map(lattice), H3 = cells(44), B1 = [3, 6, 12].map(lattice), B2 = [3, 6, 12].map(lattice);
  for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++, o++) {
    const u0 = (i + 0.5) / N, v0 = (j + 0.5) / N, u = u0 + (val(W[0], u0, v0) - 0.5) * 0.11, v = v0 + (val(W[1], u0, v0) - 0.5) * 0.11;
    out[0][o] = val(A[0], u, v) * 0.5 + val(A[1], u, v) * 0.34 + val(A[2], u, v) * 0.2 + val(A[3], u, v) * 0.1 + hole(H1, u, v) * 0.13 + hole(H2, u, v) * 0.10;
    out[1][o] = val(F[0], u, v) * 0.4 + val(F[1], u0, v0) * 0.3 + val(F[2], u0, v0) * 0.15 + hole(H3, u, v) * 0.35;
    out[2][o] = val(B1[0], u, v) * 0.5 + val(B1[1], u, v) * 0.33 + val(B1[2], u, v) * 0.17;
    out[3][o] = val(B2[0], u, v) * 0.5 + val(B2[1], u, v) * 0.33 + val(B2[2], u, v) * 0.17;
  }
  for (const f of out) {   // rank order: every value as common as every other
    const id = new Uint32Array(n2); for (let i = 0; i < n2; i++) id[i] = i; const s = Float64Array.from(f, (v, i) => v * 4096 + i * 1e-9).sort(), lo = s[0], hi = s[n2 - 1], K = 2048, cum = new Float64Array(K + 1); let q = 0;
    for (let k = 0; k <= K; k++) { const t = lo + (hi - lo) * k / K; while (q < n2 && s[q] <= t) q++; cum[k] = q / n2; }
    for (let i = 0; i < n2; i++) { const t = (f[i] * 4096 - lo) / (hi - lo) * K, k = Math.min(K - 1, Math.max(0, Math.floor(t))); f[i] = cum[k] + (cum[k + 1] - cum[k]) * Math.min(1, Math.max(0, t - k)); }
  }
  return { N, cover: out[0], bubbles: out[1], patchA: out[2], patchB: out[3] };
}
let made = null;
/** The one foam texture (RGBA8, repeats, mipmapped), made the first time it is asked for. */
export function foamTexture() {
  if (made) return made;
  const F = foamFields(), n2 = F.N * F.N, d = new Uint8Array(n2 * 4);
  for (let i = 0; i < n2; i++) { d[i * 4] = F.cover[i] * 255; d[i * 4 + 1] = F.bubbles[i] * 255; d[i * 4 + 2] = F.patchA[i] * 255; d[i * 4 + 3] = F.patchB[i] * 255; }
  const t = new THREE.DataTexture(d, F.N, F.N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.name = 'tw-foam'; t.needsUpdate = true;
  return (made = t);
}
export const FOAM_U = { get uFoamTex() { return { value: foamTexture() }; } };
// twFoamTex(p): the cover at a place (two layers of the texture, 8 m and 32 m tiles, turned a quarter so they never line up):
//   x cover 0..1 (evenly spread), y bubbles, z, w patches some 10 m across
// twFoam(cover, k, soft, fp): how white: the share k of the water, with an edge `soft` wide; fp the pixel's footprint (m): from
// where the pattern is finer than a pixel it is simply k (so far foam pales, it never shimmers or turns to blocks)
export const FOAM_GLSL = /* glsl */`
  uniform sampler2D uFoamTex;
  vec4 twFoamTex(vec2 p) {
    vec4 a = texture2D(uFoamTex, p * 0.125), b = texture2D(uFoamTex, vec2(p.y, -p.x) * 0.03125);
    float c = 0.5 + ((a.r - 0.5) * 0.62 + (b.r - 0.5) * 0.62) * (1.0 + 0.28 * abs(a.r - b.r));
    return vec4(clamp(c + (a.g - 0.5) * 0.22, 0.0, 1.0), a.g, b.b, b.a);
  }
  float twFoam(float c, float k, float soft, float fp) {
    float e = 1.0 - k, s = smoothstep(e - soft, e + soft, c) * smoothstep(0.0, 0.06, k);
    s *= mix(0.42, 1.0, smoothstep(-soft, 0.42, c - e));                               // thin and watery at its rim, thick in the middle: never one flat white
    return mix(s, clamp(k, 0.0, 1.0) * 0.9, smoothstep(0.35, 1.6, fp));
  }
`;

// Spray the wind tears off a crest: a low, thin, torn sheet that starts along the crest and streams downwind, breaking into
// threads and gone in about a second. (They were soft round points, and hung over the sea as pale balls, at night as glowing ones.)
// One draw call, two triangles a wisp, one texture read; light as the foam is by day, and by night hardly there at all.
//   const w = createWisps(140, { size: 1, name, night: SHARED.night });  the owner moves pos, vel, life (1 new .. 0 gone) and calls w.touch(alive)
export const WISP = { half: [0.55, 1.35], run: [0.35, 2.6], lift: [0.10, 0.34], alpha: 0.42, dark: 0.82 };   // m: half its length along the crest, how far downwind it reaches young and old, how high its lee edge stands; how white; how much the night takes
export function createWisps(N, { size = 1, name = '', night = { value: 0 } } = {}) {
  const pos = new Float32Array(N * 3).fill(-999), vel = new Float32Array(N * 3), life = new Float32Array(N), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) seed[i] = (i * 0.618034) % 1;
  const geo = new THREE.InstancedBufferGeometry(), f = (v) => v.toFixed(3);
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
  const at = (n, a, k) => { const b = new THREE.InstancedBufferAttribute(a, k); b.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, b); return b; };
  const aP = at('aP', pos, 3), aL = at('aLife', life, 1); at('aSeed', seed, 1);
  const uniforms = { uCol: { value: new THREE.Color('#f4fbff') }, uDir: { value: new THREE.Vector2(0, 1) }, uNight: night, uFoamTex: { value: foamTexture() } };
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */`attribute vec3 aP; attribute float aLife, aSeed; uniform vec2 uDir; varying vec4 vW; varying float vL;
      void main() { vL = aLife; float age = 1.0 - aLife, sr = sqrt(age), big = 0.7 + 0.6 * fract(aSeed * 7.7);
        vec2 q = vec2(position.x * mix(${f(WISP.half[0])}, ${f(WISP.half[1])}, fract(aSeed * 3.3)) * big * (1.0 + 0.4 * age), position.y * mix(${f(WISP.run[0])}, ${f(WISP.run[1])}, sr) * big) * ${f(size)};
        q.x = q.x * (1.0 - 0.45 * position.y) + q.y * (fract(aSeed * 5.1) - 0.5) * 0.6;   // (narrower to leeward, and each a little askew)
        vec3 p = aP + vec3(uDir.y * q.x + uDir.x * q.y, position.y * mix(${f(WISP.lift[0])}, ${f(WISP.lift[1])}, sr) * ${f(size)}, -uDir.x * q.x + uDir.y * q.y);
        vW = vec4(position.xy, q.x * 0.17 + aSeed * 31.0, q.y * 0.08 + aSeed * 17.0);   // (the pattern is drawn out along the wind; finer across it and it combs into teeth)
        gl_Position = aLife > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: /* glsl */`uniform vec3 uCol; uniform float uNight; uniform sampler2D uFoamTex; varying vec4 vW; varying float vL;
      void main() { vec4 n = texture2D(uFoamTex, vW.zw);
        float x = abs(vW.x), y = vW.y, body = (1.0 - x * x) * (1.0 - x * x) * smoothstep(0.0, 0.5, y * (0.5 + n.b)) * (1.0 - smoothstep(0.35, 1.0, y));   // thickest near the crest, thinning downwind, nothing at any border
        float c = n.r * 0.8 + n.g * 0.2, a = body * smoothstep(0.45 - 0.35 * vL * body, 1.05 - 0.20 * vL, c + 0.22 * body) * smoothstep(0.0, 0.45, vL) * smoothstep(1.0, 0.88, vL);
        a *= ${f(WISP.alpha)} * (1.0 - ${f(WISP.dark)} * uNight); if (a < 0.004) discard;
        gl_FragColor = vec4(uCol * (1.0 - 0.45 * uNight), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; mesh.name = name;
  return { mesh, pos, vel, life, uniforms, touch(alive) { if (alive > 0 || mesh.visible) aP.needsUpdate = aL.needsUpdate = true; mesh.visible = alive > 0; } };
}

/** The breakers round a lone rock: surf.js puts its surfRing here once the surf is made. (An island cannot import surf.js itself: surf.js and ocean.js load each other.) */
export const SURF_RING = { make: null };
