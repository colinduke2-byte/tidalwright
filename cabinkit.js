// Tidewright: what every cabin below decks is made of (cabins.js, cabinfit.js, galley.js build with it).
//   CABIN_SHADE   the shade of the cabin's one material: wood that shows its grain and its varnish, polished metal, cloth, and light that
//                 is held back by the corners, by the bulkheads (a lamp shines through a doorway, not through the boards) and by the lamp's own font
//   SWAY_VERT     things that hang: a vertex whose aDeck is 100 k + its code turns about pivot k (uHangP) by uHangR, so an oilskin, a towel, a
//                 lantern and the stove in its gimbals hang plumb while she heels, in the cabin's one draw call
//   kitBatch(b)   ship.js's batch with codes for sticks of wood and for metal, and b.sway(k)
//   and the shapes: rbox (a box with its edges taken off), loft, cushion (an upholstered pad with its piping), oilskin, mug
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const HANGS = 12;                      // things that may hang in one cabin (the stove is one)
export const WOODX = 12, WOODY = 13, WOODZ = 14;   // a stick of wood: its grain runs along it, no boards
export const BAG = 6.3;                       // a sleeping bag (read as the quilt's code by ownership.js, which paints the owner's own quilt over it)

// The vertex colours that are varnished wood and metal, as the cabin's builders name them.
const WOODS = ['#9a5a32', '#6e3d22', '#a8703f', '#8a5a30', '#c48a4c', '#a86a3c', '#8e5530', '#94562f', '#7a4426', '#5e3220', '#5a2c19', '#6a3420', '#6f5a3e', '#86552f', '#6e4326', '#a9834f', '#8a643a', '#b38a5c', '#a8814f', '#86663f', '#d8b98a', '#7a4a2e', '#c9a26c', '#7a5230'];
const METALS = ['#d6a94c', '#2e2b29', '#3a3532', '#aeb7bc', '#9aa3a8', '#c8693c', '#4d565c', '#59636a', '#c79a4a', '#d5d9dc', '#6a5f55', '#c4ccd0', '#8a9398', '#c58a3a'];
const hexes = (l) => new Set(l.map((c) => new THREE.Color(c).getHex()));
const WOOD = hexes(WOODS), METAL = hexes(METALS), _c = new THREE.Color();

/** b: a batch of ship.js makeBatch. A box, rod or piece given no code takes one from its colour (wood: its grain along its length;
 *  metal); a panelled stick (thinner than 13 cm both ways) is one piece of wood, not boards. */
export function kitBatch(b) {
  let sway = 0; const geo = b.geo, quad = b.quad, tri = b.tri;
  const along = (x, y, z) => { x = Math.abs(x); y = Math.abs(y); z = Math.abs(z); return x > y && x > z ? WOODX : y > z ? WOODY : WOODZ; };
  const code = (cd, color, x, y, z) => { if (cd !== 0) return cd; const h = _c.set(color).getHex(); return METAL.has(h) ? 8 : WOOD.has(h) ? along(x, y, z) : 0; };
  b.sway = (k = 0) => { sway = 100 * k; return b; };
  b.geo = (g, color, m, cd = 0) => { const k = g.type === 'CylinderGeometry' ? 4 : 8, M = m.elements; return geo(g, color, m, code(cd, color, M[k], M[k + 1], M[k + 2]) + sway); };
  b.box = (w, h, d, color, x, y, z, rx = 0, ry = 0, rz = 0, cd = 0) => {
    const m = b.at(x, y, z, rx, ry, rz), s = [w, h, d].sort((p, q) => q - p);
    if (cd === 0 || (cd === 2 && s[1] < 0.13)) { const M = m.elements, k = w > h && w > d ? 0 : h > d ? 4 : 8, W = cd === 2 || WOOD.has(_c.set(color).getHex()); cd = W ? along(M[k], M[k + 1], M[k + 2]) : code(cd, color, 1, 0, 0); }
    return geo(new THREE.BoxGeometry(w, h, d), color, m, cd + sway);
  };
  b.quad = (p, q, r, s, color, na = null, nb = null, nc = null, nd = null, cd = 0) => quad(p, q, r, s, color, na, nb, nc, nd, Array.isArray(cd) ? cd : cd + sway);
  b.tri = (p, q, r, color, na = null, nb = null, nc = null, cd = 0) => tri(p, q, r, color, na, nb, nc, cd + sway);
  return b;
}

// ───────────────────────────── The shade ─────────────────────────────
export const SWAY_VERT = `
      float hk = floor(aDeck / 100.0 + 0.001); vCode = aDeck - hk * 100.0; vec3 hn = normal;
      if (hk > 0.5) { int hi = int(hk - 0.5); vec3 q = transformed - uHangP[hi]; vec2 r = uHangR[hi]; vec2 cs = cos(r), sn = sin(r);
        q = vec3(q.x, q.y * cs.x - q.z * sn.x, q.y * sn.x + q.z * cs.x); q = vec3(q.x * cs.y - q.y * sn.y, q.x * sn.y + q.y * cs.y, q.z); transformed = q + uHangP[hi];
        hn = vec3(hn.x, hn.y * cs.x - hn.z * sn.x, hn.y * sn.x + hn.z * cs.x); hn = vec3(hn.x * cs.y - hn.y * sn.y, hn.x * sn.y + hn.y * cs.y, hn.z); }`;
/** The same turn, for tests and tools: p and n are changed in place; returns the code without its pivot. */
export function swayPoint(p, n, d, U) {
  const k = Math.floor(d / 100 + 0.001); if (!k) return d;
  const P = U.uHangP.value[k - 1], r = U.uHangR.value[k - 1], X = V(1, 0, 0), Z = V(0, 0, 1);
  p.sub(P).applyAxisAngle(X, r.x).applyAxisAngle(Z, r.y).add(P); if (n) n.applyAxisAngle(X, r.x).applyAxisAngle(Z, r.y);
  return d - 100 * k;
}

export const CABIN_SHADE = `
  uniform vec3 uDayCol; uniform vec4 uLampP[7]; uniform vec3 uLampC[7]; uniform vec3 uFill; uniform vec4 uWin; uniform vec2 uWinZ[3]; uniform vec2 uSole; uniform float uLampOn;
  uniform vec4 uOpA[4]; uniform vec4 uOpB[4]; uniform vec4 uSunB; uniform vec3 uSunCol; uniform vec3 uEye; uniform vec4 uRoom; uniform vec4 uDoor; uniform vec4 uDeck;
  float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float cN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y); }
  // wood grain: long streaks that wander, across at q (m), along at l (m); id: which board
  float grainOf(float q, float l, float id) {
    float w = q * 230.0 + 7.0 * cN(vec2(id * 3.1 + q * 9.0, l * 1.9)), a = clamp(1.0 - fwidth(w) * 0.32, 0.0, 1.0);
    return 1.0 - 0.09 * a * (0.5 + 0.5 * sin(w)) - 0.07 * cN(vec2(id * 5.0 + q * 34.0, l * 2.6));
  }
  vec3 cabinPattern(float c, float raw, vec3 p, vec3 n) {
    if (c < 0.5) return vec3(1.0 - 0.035 * cN(p.xz * 7.0 + p.y * 5.0));
    if (c < 1.5) {   // teak and holly: teak planks along the boat, a thin pale holly strip between them
      float u = p.x / 0.088, id = floor(u), f = fract(u);
      float holly = 1.0 - smoothstep(0.035, 0.05, f) * (1.0 - smoothstep(0.95, 0.965, f));
      float tone = 0.86 + 0.24 * cH(vec2(id, floor(p.z / 1.4 + cH(vec2(id, 2.0)) * 3.0)));
      float aa = clamp(1.0 - fwidth(u) * 3.0, 0.0, 1.0);
      return mix(vec3(tone * grainOf(p.x, p.z, id)), vec3(1.6, 1.48, 1.2), holly * aa * 0.9);
    }
    float a = abs(n.z) > 0.6 ? p.x : abs(n.y) > 0.6 ? p.x : abs(n.x) > 0.6 ? p.z : p.x + p.z;
    if (c < 2.5) {   // varnished tongue and groove: boards 9 cm wide with a dark V between them, grain up the board
      float u = a / 0.09, f = fract(u), id = floor(u), g = min(f, 1.0 - f);
      float aa = clamp(1.0 - fwidth(u) * 3.0, 0.0, 1.0);
      float groove = mix(1.0, mix(0.45, 1.0, smoothstep(0.0, 0.05, g)), aa);
      return vec3((0.88 + 0.2 * cH(vec2(id, 7.0))) * grainOf(a, abs(n.y) > 0.6 ? p.z : p.y, id) * groove);
    }
    if (c < 3.5) {   // woven cloth
      float u = p.z * 520.0, w = (p.y + p.x) * 520.0; return vec3(0.96 + 0.05 * sin(u) * sin(w) * clamp(1.0 - (fwidth(u) + fwidth(w)) * 0.25, 0.0, 1.0) - 0.06 * cN(p.zx * 14.0 + p.y * 9.0));
    }
    if (c < 4.5) {   // the hull's ceiling: painted battens along the boat with dark gaps
      float u = p.y / 0.078, f = fract(u), aa = clamp(1.0 - fwidth(u) * 3.0, 0.0, 1.0);
      return vec3(mix(1.0, 0.5, (1.0 - smoothstep(0.02, 0.1, f)) * aa) * (1.0 + 0.05 * aa * smoothstep(0.8, 1.0, f)) * (0.96 + 0.04 * cN(p.zy * vec2(5.0, 30.0))));
    }
    if (c < 5.5) {   // painted tongue and groove: boards 10 cm wide, a soft shadow in each V, no grain through the paint
      float u = a / 0.1, f = fract(u), g = min(f, 1.0 - f);
      float aa = clamp(1.0 - fwidth(u) * 3.0, 0.0, 1.0);
      return vec3(mix(1.0, mix(0.66, 1.0, smoothstep(0.0, 0.05, g)), aa) * (0.97 + 0.03 * cN(p.zy * 5.0 + p.x * 3.0)));
    }
    if (c < 6.5 && raw > 6.15) {   // a sleeping bag: channels across it, plump between the seams
      float u = p.z / 0.15, f = fract(u); return vec3((0.7 + 0.36 * sqrt(max(4.0 * f * (1.0 - f), 0.0))) * (0.97 + 0.03 * cN(p.xz * 40.0)));
    }
    if (c < 6.5) {   // patchwork quilt: squares of faded colour, stitched
      vec2 q = vec2(p.z, p.x + p.y) / 0.17; vec2 id = floor(q), f = fract(q);
      float k = cH(id + 3.0);
      vec3 col = k < 0.22 ? vec3(0.98, 0.92, 0.8) : k < 0.42 ? vec3(0.86, 0.38, 0.32) : k < 0.6 ? vec3(0.36, 0.64, 0.64) : k < 0.8 ? vec3(0.93, 0.72, 0.36) : vec3(0.36, 0.44, 0.62);
      float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
      float st = step(0.06, e) * (1.0 - 0.18 * step(e, 0.09) * step(0.5, fract((q.x + q.y) * 6.0)));
      return col * mix(0.78, 1.0, st) * (0.84 + 0.18 * smoothstep(0.0, 0.3, e)) * (0.96 + 0.04 * sin(p.z * 140.0) * sin(p.x * 140.0));
    }
    if (c < 7.5) {   // a striped rag rug
      float u = p.z / 0.07; float id = mod(floor(u), 5.0);
      vec3 col = id < 1.0 ? vec3(0.78, 0.3, 0.26) : id < 2.0 ? vec3(0.95, 0.88, 0.74) : id < 3.0 ? vec3(0.27, 0.45, 0.6) : id < 4.0 ? vec3(0.95, 0.88, 0.74) : vec3(0.85, 0.66, 0.3);
      return col * (0.9 + 0.1 * cN(p.xz * 60.0));
    }
    if (c > 13.5) return vec3(0.97 * grainOf(p.x + p.y, p.z, 1.0));   // sticks of wood, by the way their length runs
    if (c > 12.5) return vec3(0.97 * grainOf(p.x + p.z, p.y, 2.0));
    if (c > 11.5) return vec3(0.97 * grainOf(p.y + p.z, p.x, 3.0));
    return vec3(1.0);
  }
  // how much of the light at q reaches p past the bulkhead at uRoom.y: what comes through the doorway (uDoor), and a little off the paint
  float throughDoor(vec3 p, vec3 q) {
    if ((p.z - uRoom.y) * (q.z - uRoom.y) >= 0.0) return 1.0;
    float s = (uRoom.y - p.z) / (q.z - p.z); vec2 h = mix(p.xy, q.xy, s);
    return 0.12 + 0.88 * smoothstep(-0.04, 0.05, min(min(h.x - uDoor.x, uDoor.y - h.x), min(h.y - uDoor.z, uDoor.w - h.y)));
  }
  // The light at p: what reaches every corner, each opening and lamp, and (gl > 0) in sp the light thrown back by a polish that sharp.
  vec3 cabinLight(vec3 p, vec3 n, vec3 v, float gl, inout vec3 sp) {
    // corners: by the bulkheads, up under the deckhead, along the foot of the furniture, low down
    float bz = min(abs(p.z - uRoom.x), min(abs(p.z - uRoom.y), abs(p.z - uRoom.z)));
    float ao = mix(mix(0.66, 1.0, smoothstep(0.0, 0.26, bz)), 1.0, abs(n.z));
    float dk = uDeck.x + uDeck.y * (p.z - uRoom.x) - p.y;
    float ud = smoothstep(0.0, 0.3, max(abs(p.x) - uDeck.z, p.z - uDeck.w)) * smoothstep(-0.24, 0.0, dk);   // (comes in softly at its side and top: it stood on a pale bulkhead as a grey rectangle)
    ao *= 1.0 - 0.3 * ud * (1.0 - smoothstep(0.0, 0.26, dk)) * (1.0 - abs(n.y));
    if (n.y > 0.7 && p.y < uSole.x + 0.03 && p.z < uRoom.y) ao *= 0.62 + 0.38 * smoothstep(-0.02, 0.15, uRoom.w - abs(p.x));
    float low = mix(0.6, 1.0, smoothstep(uSole.x, uSole.x + 0.75, p.y));
    vec3 L = (uDayCol * (0.26 + 0.1 * n.y + 0.16 * smoothstep(uSole.x, uSole.y, p.y)) + uFill * (0.8 + 0.24 * n.y)) * ao;
    vec3 sun = vec3(0.0), m = dot(n, v) < 0.0 ? -n : n; float sn = max(dot(n, uSunB.xyz), 0.0);
    for (int i = 0; i < 4; i++) {
      vec4 A = uOpA[i], O = uOpB[i];
      if (O.w <= 0.0) continue;
      float room = step(O.y, p.z) * step(p.z, O.z);                         // only the room under it (a bulkhead stops it)
      vec3 c = vec3(A.x, O.x, 0.5 * (A.z + A.w)), d = c - p; float d2 = dot(d, d); vec3 dn = d * inversesqrt(d2 + 1e-4);
      L += uDayCol * O.w * room * max(0.2 + 0.8 * dot(n, dn), 0.0) / (1.0 + d2 * 1.15) * (0.5 + 0.5 * ao);
      if (gl > 0.0) sp += uDayCol * O.w * room * pow(max(dot(m, normalize(dn + v)), 0.0), gl) / (1.0 + d2 * 0.8);
      if (A.y > 0.0) {   // the sun through it: follow the ray from here toward the sun up to the opening's plane
        vec3 q = p + uSunB.xyz * ((O.x - p.y) / uSunB.y);
        vec2 e = vec2(A.y - abs(q.x - A.x), 0.5 * (A.w - A.z) - abs(q.z - c.z));
        sun += O.w * room * smoothstep(-0.015, 0.025, min(e.x, e.y)) * step(p.y, O.x);
      }
    }
    if (uWin.w > 0.0 && abs(uSunB.x) > 0.02) {   // the sun in at the windows on its side, on the berth, the table and the sole
      vec3 q = p + uSunB.xyz * ((sign(uSunB.x) * uWin.x - p.x) / uSunB.x);
      float e = uWin.z - abs(q.y - uWin.y), w = -1.0;
      for (int i = 0; i < 3; i++) w = max(w, min(q.z - uWinZ[i].x, uWinZ[i].y - q.z));
      sun += uWin.w * smoothstep(-0.012, 0.02, min(e, w)) * step(abs(p.x), uWin.x - 0.01);
    }
    L += uSunCol * uSunB.w * sun * sn * 2.4;
    for (int i = 0; i < 7; i++) {
      if (uLampC[i].x + uLampC[i].z <= 0.0) continue;
      vec3 d = uLampP[i].xyz - p; float d2 = dot(d, d); vec3 dn = d * inversesqrt(d2 + 1e-4);
      float k = throughDoor(p, uLampP[i].xyz);
      if (uLampP[i].w > 1.5) k *= (1.0 - 0.5 * smoothstep(0.8, 0.96, dn.y)) * (1.0 - 0.72 * smoothstep(0.2, 0.75, -dn.y));   // the hanging lamp: its font stands in its own light, and its shade holds it off the deckhead
      L += uLampC[i] * k * max(0.3 + 0.7 * dot(n, dn), 0.0) / (0.11 + d2 * 2.3) * (0.45 + 0.55 * ao);
      if (gl > 0.0) sp += uLampC[i] * k * pow(max(dot(m, normalize(dn + v)), 0.0), gl) / (0.12 + d2 * 0.9);
    }
    return L * low;
  }
  // The colour of a piece of the cabin. base: its paint; cd: its code; p, n: boat space.
  vec3 cabinOut(vec3 base, float cd, vec3 p, vec3 n) {
    float code = floor(cd + 0.5);
    if (code > 8.5 && code < 9.5) return base * mix(0.35, 3.0, uLampOn);
    if (code > 9.5 && code < 10.5) return base * (uDayCol * mix(0.9, 1.7, smoothstep(0.08, 0.4, uDayCol.g)) + 0.01);
    vec3 v = normalize(uEye - p), sp = vec3(0.0); float nv = abs(dot(n, v));
    if (code > 14.5) {   // a deck prism: the day comes down through it; at night it is dark glass with a little of the moon in its facets
      float dk = smoothstep(0.08, 0.45, uDayCol.g), f = 0.55 + 0.45 * cH(floor(n.xz * 3.1 + 7.0));
      return base * mix(vec3(0.028, 0.034, 0.036) * f + vec3(0.05, 0.055, 0.06) * pow(1.0 - nv, 3.0), uDayCol * 1.7 * (0.72 + 0.4 * f), dk);
    }
    float metal = step(7.5, code) * step(code, 8.5), wood = code > 11.5 ? 1.0 : code > 0.5 && code < 2.5 ? 1.0 : 0.0, cloth = code > 2.5 && code < 3.5 ? 1.0 : 0.0;
    vec3 L = cabinLight(p, n, v, metal > 0.5 ? 22.0 : wood > 0.5 ? 34.0 : 0.0, sp);
    if (code > 10.5 && code < 11.5) {   // paper and opal glass with a flame behind: its own colour, warm, deeper toward the edges, never white
      return mix(base * min(L, 0.95), base * vec3(0.98, 0.83, 0.62) * (0.62 + 0.38 * nv), uLampOn);
    }
    base *= cabinPattern(code, cd, p, n);
    if (metal > 0.5) {   // polish: the pale deckhead above and the dark sole below, in the curve of it
      vec3 r = reflect(-v, dot(n, v) < 0.0 ? -n : n);
      float e = 0.62 + 0.5 * smoothstep(-0.1, 0.35, r.y) - 0.28 * smoothstep(0.55, 0.9, r.y) * smoothstep(0.0, 0.5, abs(r.x + 0.3 * r.z));
      return base * L * e * 1.12 + sp * (base * 0.8 + 0.3) * 0.7;
    }
    float fr = 1.0 - nv; fr *= fr;
    if (wood > 0.5) return base * L * 1.02 + sp * 0.2 + L * fr * fr * 0.07;
    if (cloth > 0.5) return base * L * (0.96 + 0.3 * fr);
    return base * L;
  }`;

// ───────────────────────────── Shapes ─────────────────────────────
/** A box with its edges taken off at r (m): 44 triangles, flat faces and flat chamfers. */
export function rbox(w, h, d, r = 0.006) {
  const H = [w / 2, h / 2, d / 2], pos = [], nor = []; r = Math.min(r, ...H.map((q) => q * 0.9));
  const pt = (sx, sy, sz, k) => { const s = [sx, sy, sz]; return s.map((q, i) => q * (i === k ? H[i] : H[i] - r)); };   // the corner s of face k
  const poly = (pts, n) => { const l = Math.hypot(...n), a = pts[0], u = pts[1].map((q, i) => q - a[i]), v = pts[2].map((q, i) => q - a[i]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0) pts = pts.slice().reverse(); for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1]]) { pos.push(...q); nor.push(n[0] / l, n[1] / l, n[2] / l); } };
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const i = (k + 1) % 3, j = (k + 2) % 3, c = (a, b) => { const q = [0, 0, 0]; q[k] = s; q[i] = a; q[j] = b; return pt(...q, k); }, n = [0, 0, 0]; n[k] = s; poly([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], n);
    for (const t of [-1, 1]) { const q = [0, 0, 0], e = (z, f) => { q[k] = s; q[i] = t; q[j] = z; return pt(...q, f); }, m = [0, 0, 0]; m[k] = s; m[i] = t; poly([e(-1, k), e(1, k), e(1, i), e(-1, i)], m); } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) poly([pt(x, y, z, 0), pt(x, y, z, 1), pt(x, y, z, 2)], [x, y, z]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}
/** Rings one over another: rows [y, rx, rz, cx = 0, cz = 0], seg round; smooth. cap: closed at both ends. */
export function loft(rows, seg = 12, cap = false) {
  const pos = [], idx = [];
  for (const [y, rx, rz, cx = 0, cz = 0] of rows) for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; pos.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz); }
  const up = rows[rows.length - 1][0] > rows[0][0];
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; if (up) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
  if (cap) for (const [j, s] of [[0, up ? -1 : 1], [rows.length - 1, up ? 1 : -1]]) { const r = rows[j], q = pos.length / 3; pos.push(r[3] || 0, r[0], r[4] || 0); for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg; if (s > 0) idx.push(q, a, b); else idx.push(q, b, a); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** The piping round an upholstered pad (cabinfit.js softPad w x h x d, power p): a cord along the seam at `at` of its half height on its axis
 *  k (0 x, 1 y) toward sg. */
export function piping(w, h, d, p, k = 1, sg = 1, r = 0.0055, at = 0.8, n = 20) {
  const H = [w / 2, h / 2, d / 2], i = k ? 0 : 1, inn = (1 - at ** p) ** (1 / p), pts = [], pos = [], idx = [];
  for (let q = 0; q < n; q++) { const a = (q + 0.5) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), cc = Math.sign(c) * Math.abs(c) ** 0.55, ss = Math.sign(s) * Math.abs(s) ** 0.55, l = (Math.abs(cc) ** p + Math.abs(ss) ** p) ** (-1 / p) * inn, v = [0, 0, 0]; v[k] = sg * at * H[k]; v[i] = cc * l * H[i]; v[2] = ss * l * H[2]; pts.push(v); }
  for (let q = 0; q < n; q++) { const P = pts[q], o = [0, 0, 0]; o[i] = P[i] / H[i]; o[2] = P[2] / H[2]; const l = Math.hypot(...o) || 1; for (const b of [0, 1, 2]) { const u = b / 3 * Math.PI * 2, e = Math.cos(u) * r, f = Math.sin(u) * r, v = P.map((x, j) => x + o[j] / l * e); v[k] += f; pos.push(...v); } }
  for (let q = 0; q < n; q++) for (let b = 0; b < 3; b++) { const a = q * 3 + b, c = q * 3 + (b + 1) % 3, e = ((q + 1) % n) * 3 + b, f = ((q + 1) % n) * 3 + (b + 1) % 3; idx.push(a, e, c, c, e, f); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/** An oilskin coat (and its sou'wester, hat true) hung by its loop from a hook at (x, y, z) on a wall that faces f (yaw: 0 forward). */
export function oilskinCoat(B, x, y, z, f, col, { hat = true, cloth = 3, dark = '#3a352c', s = 1, hatSide = 1, hook = '#d6a94c' } = {}) {
  const M = B.at(x, y, z, 0, f, 0, s, s, s), at = (...a) => M.clone().multiply(B.at(...a)), dk = '#' + new THREE.Color(col).multiplyScalar(0.62).getHexString();
  B.geo(loft([[-0.01, 0.045, 0.03, 0, 0.07], [-0.05, 0.075, 0.045, 0, 0.075], [-0.085, 0.165, 0.055, 0, 0.075], [-0.16, 0.185, 0.062, 0, 0.078], [-0.4, 0.17, 0.06, 0, 0.072], [-0.62, 0.2, 0.075, 0.004, 0.08], [-0.7, 0.215, 0.08, 0.006, 0.084]], 14), col, at(0, 0, 0), cloth);
  for (const k of [-1, 1]) B.geo(loft([[-0.1, 0.05, 0.05, k * 0.165, 0.078], [-0.3, 0.052, 0.05, k * 0.215, 0.085], [-0.52, 0.056, 0.05, k * 0.222, 0.105], [-0.56, 0.06, 0.054, k * 0.222, 0.108]], 8), col, at(0, 0, 0), cloth);
  B.geo(new THREE.BoxGeometry(0.03, 0.56, 0.006), dk, at(0.012, -0.4, 0.143, -0.05, 0, 0), cloth);   // the storm flap and its toggles
  for (const q of [-0.2, -0.33, -0.46, -0.59]) B.geo(new THREE.BoxGeometry(0.045, 0.012, 0.012), dark, at(0.012, q, 0.146 + (q < -0.5 ? 0.014 : 0)), 0);
  B.geo(new THREE.BoxGeometry(0.1, 0.014, 0.01), dk, at(0.1, -0.46, 0.13, 0, 0.25, 0), cloth); B.geo(new THREE.BoxGeometry(0.1, 0.014, 0.01), dk, at(-0.1, -0.46, 0.13, 0, -0.25, 0), cloth);
  B.geo(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 5), hook, at(0, 0.0, 0.04, Math.PI / 2, 0, 0), 8);
  if (hat) B.geo(loft([[-0.075, 0.105, 0.13, 0, -0.05], [-0.03, 0.075, 0.08, 0, 0.0], [0.03, 0.066, 0.068, 0, 0.005], [0.065, 0.035, 0.036, 0, 0.004], [0.072, 0.002, 0.002, 0, 0.004]], 12), col, at(hatSide * 0.3, hatSide ? -0.1 : 0.02, hatSide ? 0.09 : 0.13, 1.35, Math.PI, 0), cloth);
}
/** A mug: standing at (x, y, z), its ear toward yaw a. */
export function mug(B, x, y, z, col, a = 0, k = 1) {
  B.geo(loft([[0, 0.028 * k, 0.028 * k], [0.006 * k, 0.034 * k, 0.034 * k], [0.078 * k, 0.036 * k, 0.036 * k], [0.078 * k, 0.031 * k, 0.031 * k], [0.02 * k, 0.029 * k, 0.029 * k]], 10), col, B.at(x, y, z), 0);
  B.geo(new THREE.TorusGeometry(0.02 * k, 0.0055 * k, 4, 8), col, B.at(x + Math.sin(a) * 0.043 * k, y + 0.042 * k, z + Math.cos(a) * 0.043 * k, 0, a - Math.PI / 2, 0), 0);
}
/** A hurricane lantern hung by its bail from (x, y, z); its flame is 0.17 m below. dim: a colour for its iron. */
export function lantern(B, x, y, z, { iron = '#59636a', glow = '#ffd486', code = { METAL: 8, GLOW: 9 } } = {}) {
  const at = (dy) => B.at(x, y + dy, z);
  B.rod(V(x, y, z), V(x, y - 0.03, z), 0.004, 0.004, '#d6a94c', 5);
  for (const k of [-1, 1]) { B.rod(V(x, y - 0.03, z), V(x + k * 0.045, y - 0.075, z), 0.0028, 0.0028, iron, 4); B.rod(V(x + k * 0.045, y - 0.075, z), V(x + k * 0.05, y - 0.215, z), 0.0045, 0.0045, iron, 5); }
  B.geo(loft([[-0.075, 0.012, 0.012], [-0.085, 0.024, 0.024], [-0.1, 0.03, 0.03], [-0.106, 0.044, 0.044], [-0.112, 0.03, 0.03]], 12), iron, at(0), code.METAL);
  B.geo(loft([[-0.205, 0.026, 0.026], [-0.212, 0.044, 0.044], [-0.225, 0.05, 0.05], [-0.25, 0.05, 0.05], [-0.256, 0.046, 0.046], [-0.257, 0.001, 0.001]], 14), iron, at(0), code.METAL);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.785, c = Math.cos(a), s = Math.sin(a); B.rod(V(x + c * 0.034, y - 0.112, z + s * 0.034), V(x + c * 0.04, y - 0.16, z + s * 0.04), 0.002, 0.002, iron, 3); B.rod(V(x + c * 0.04, y - 0.16, z + s * 0.04), V(x + c * 0.034, y - 0.206, z + s * 0.034), 0.002, 0.002, iron, 3); }   // the wires of its guard
  B.geo(new THREE.SphereGeometry(0.014, 7, 5), glow, B.at(x, y - 0.165, z, 0, 0, 0, 1, 1.8, 1), code.GLOW);
}
