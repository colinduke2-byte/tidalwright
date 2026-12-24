// mounted-fish.js: an animal of the game's own (fishrig.js geometry and colours, sealife.js species) as a thing in a room: still, varnished,
// its pattern worked out corner by corner, since the rooms' material knows nothing of fish.
//   mountFish(G, id, { x, y, z, len, high, plain, round, middle, tint, laid })   (laid: it lies on its side, its side fins folded down on it)
//        head to the left, its back up, flat to the wall behind (z); in the frame G.P is in. -> { w, h } (m)
import { buildSpeciesGeometry, bodyFrame } from './fishrig.js';
import { ALL_SPECIES } from './sealife.js';
import { K } from './room-kit.js';
import * as THREE from 'three';

const col = (h) => { const c = new THREE.Color(h ?? '#000000'); return [c.r, c.g, c.b]; }, mix = (a, b, t) => (t <= 0 ? a : t >= 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
const st = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6))); return t * t * (3 - 2 * t); }, fr = (v) => v - Math.floor(v), hs = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
/** fishrig.js slBody for one point: f = aSurf, s = along the spine. e: how wide an edge is. */
function skinOf(sp) {
  const C = sp.color, be = bodyFrame(sp).bodyEnd, L = sp.length, D = col(C.dorsal), F = col(C.flank), B = col(C.belly), ln = C.line, c1 = (q) => q && col(q.col), bands = C.bands, sk = C.skin, sp_ = C.spots, str = C.stripes, bar = C.bars, pat = C.patch, eye = C.eyespot, gr = C.grad;
  const Cb = c1(bands), Ce = bands && col(bands.edgeCol), Cs = c1(sp_), Cr = c1(str), Ca = c1(bar), Cp = c1(pat), Cy = c1(eye), Cx = eye && col(eye.ringCol ?? eye.col), Cg = c1(gr), Ck = c1(sk), aa = (e, x, w) => st(e - w, e + w, x);
  return (fx, fy, h, s) => {
    let c = mix(B, F, st(ln[0] - ln[2], ln[0] + ln[2], h)); c = mix(c, D, st(ln[1] - ln[2], ln[1] + ln[2], h)); if (sk && (s < sk.head * be || s > sk.tail * be)) c = mix(B, Ck, st(-0.6, 0, h));
    if (str && s < (str.until ?? 1) * be) for (const q of str.h) c = mix(c, Cr, 1 - aa(str.w, Math.abs(h - q), 0.05));
    if (bar) { const k = (s - bar.s[0] * be) / ((bar.s[1] - bar.s[0]) * be); if (k >= 0 && k <= 1) c = mix(c, Ca, (1 - aa(bar.w * 0.5, Math.abs(fr(k * bar.n) - 0.5), 0.07)) * aa(bar.h[0], h, 0.06) * (1 - aa(bar.h[1], h, 0.06))); }
    if (sp_ && !sp_.scutes) { const cell = sp_.cell * L; let px = fx / cell; const py = fy / cell; px += 0.5 * (((Math.floor(py) % 2) + 2) % 2); const ix = Math.floor(px), iy = Math.floor(py), qx = px - ix - 0.5 + (hs(ix, iy) - 0.5) * (sp_.jitter ?? 0), qy = py - iy - 0.5 + (hs(ix + 7.3, iy + 7.3) - 0.5) * (sp_.jitter ?? 0); if (s > sp_.s[0] * be && s < sp_.s[1] * be && h > sp_.h[0] && h < sp_.h[1]) c = mix(c, Cs, 1 - aa(sp_.r * (0.7 + 0.6 * hs(ix + 3.1, iy + 3.1)) * 0.5, Math.hypot(qx, qy), 0.12)); }
    if (gr) c = mix(c, Cg, (gr.k ?? 1) * st(gr.s[0] * be, gr.s[1] * be, s)); if (pat) c = mix(c, Cp, 1 - aa(1, Math.hypot((s - pat.at * be) / pat.rs, (fy - pat.around * L) / (pat.ra * L)), 0.15));
    if (eye) { const d = Math.hypot(fx - eye.at * be * L, fy - eye.around * L) / L; c = mix(c, Cx, 1 - aa(eye.r + (eye.ring ?? 0), d, 0.01)); c = mix(c, Cy, 1 - aa(eye.r, d, 0.01)); }
    if (bands) for (const q of bands.at) { const d = Math.abs(s - q * be - (bands.curve ?? 0) * h * h); c = mix(c, Ce, 1 - aa(bands.w + bands.edge, d, 0.008)); c = mix(c, Cb, 1 - aa(bands.w, d, 0.008)); }
    return c;
  };
}
const CUT = new Map();   // species -> its corners laid out for a wall: { p, n, c (3 each a corner), box }
/** Lays the animal out ahead of mountFish, a little at a time (10 to 20 ms in one go): for a room that is built over frames. */
export function* cutFish(id, plain = false) { yield* shapeSteps(id, !!plain); }
const shapeOf = (id, plain) => { const g = shapeSteps(id, plain); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
function* shapeSteps(id, plain) {
  const key = plain ? id + '|' : id; let r = CUT.get(key); if (r !== undefined) return r; const sp = ALL_SPECIES.find((s) => s.id === id); if (!sp) { CUT.set(key, null); return null; }
  yield; const g = buildSpeciesGeometry(sp); yield; const A = g.attributes, ix = g.index ? g.index.array : null, n = ix ? ix.length : A.position.count, skin = skinOf(sp), tip = sp.color.tip, Tc = tip && col(tip[0]), p = [], nn = [], cc = [], rr = [];
  g.computeBoundingBox(); const b = g.boundingBox, flat = b.max.x - b.min.x > (b.max.y - b.min.y) * 1.5 && b.max.x - b.min.x > sp.length * 0.4, up = b.max.z - b.min.z < (b.max.x - b.min.x) * 1.7;   // a ray, a turtle, a crab: its back to the room, not its side, and its head up unless it is a long one
  const get = (i) => { const q = ix ? ix[i] : i, v = (a, w) => Array.from({ length: w }, (_, k) => a.getComponent(q, k)); return { p: v(A.position, 3), n: v(A.normal, 3), c: v(A.color, 3), s: v(A.aSurf, 3), r: v(A.aRig, 2) }; }, half = (a, d) => { const o = {}; for (const k of ['p', 'n', 'c', 's', 'r']) o[k] = a[k].map((v, i) => (v + d[k][i]) / 2); return o; };
  const put = (v) => { const [x, y, z] = v.p, [a, e, f] = v.n, l = Math.hypot(a, e, f) || 1; if (flat && up) { p.push(-x, z, y); nn.push(-a / l, f / l, e / l); } else if (flat) { p.push(-z, -x, y); nn.push(-f / l, -a / l, e / l); } else { p.push(-z, y, x); nn.push(-f / l, e / l, a / l); } let c = v.c; if (v.r[1] < 0.5) c = skin(v.s[0], v.s[1], v.s[2], v.r[0]); else if (v.r[1] < 3.5 && tip) c = mix(c, Tc, st(tip[1] - 0.06, tip[1] + 0.06, v.s[0])); cc.push(...c); rr.push(v.r[1]); };
  const cut = (a, d, e, k) => { if (!k) { put(a); put(d); put(e); return; } const m = half(a, d), q = half(d, e), w = half(e, a); cut(a, m, w, k - 1); cut(m, d, q, k - 1); cut(w, q, e, k - 1); cut(m, q, w, k - 1); };
  for (let i = 0; i < n; i += 3) { const a = get(i), d = get(i + 1), e = get(i + 2), body = a.r[1] < 0.5 && d.r[1] < 0.5 && e.r[1] < 0.5; cut(a, d, e, body && !plain && n < 2400 ? 1 : 0); if (i % 180 === 0) yield; }
  yield;
  const x = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; x[k * 2] = Math.min(x[k * 2], p[i]); x[k * 2 + 1] = Math.max(x[k * 2 + 1], p[i]); } g.dispose();
  const body = [1e9, -1e9]; if (flat) body[0] = -(body[1] = 1e9); else for (let i = 0; i < rr.length; i++) if (rr[i] < 0.5) { body[0] = Math.min(body[0], p[i * 3 + 2]); body[1] = Math.max(body[1], p[i * 3 + 2]); }
  r = { p, n: nn, c: cc, box: x, size: sp.length, body }; CUT.set(key, r); if (CUT.size > 24) CUT.delete(CUT.keys().next().value); return r;
}
export function mountFish(G, id, o) {
  const P = G.P, S = shapeOf(id, !!o.plain); if (!S) return null; const b = S.box, w = b[1] - b[0], h = b[3] - b[2], k = Math.min(o.len / w, (o.high ?? 9) / h), cx = (b[0] + b[1]) / 2, cy = (b[2] + b[3]) / 2, d = (b[5] - b[4]) * k, thick = Math.min(1, 0.3 / d);   // (a big one is not a whole barrel out from the wall)
  const [z0, z1] = S.body, lie = (z) => (z > z1 ? z1 + (z - z1) * 0.06 : z < z0 ? z0 + (z - z0) * 0.06 : z);
  if (!P.dry) G.item('fish', () => { const kind = K.gloss, oz = o.z - (o.middle ? d * thick / 2 : 0); for (let i = 0; i < S.p.length; i += 3) { if (!o.round && i % 9 === 0 && S.n[i + 2] < -0.35 && S.n[i + 5] < -0.35 && S.n[i + 8] < -0.35) { i += 6; continue; } P._c([o.x + (S.p[i] - cx) * k, o.y + (S.p[i + 1] - cy) * k, oz + ((o.laid ? lie(S.p[i + 2]) : S.p[i + 2]) - b[4]) * k * thick], [S.n[i], S.n[i + 1], S.n[i + 2]], o.tint ? o.tint([S.c[i], S.c[i + 1], S.c[i + 2]]) : [S.c[i], S.c[i + 1], S.c[i + 2]], S.p[i] * k, S.p[i + 1] * k, 0, 0, kind); } }, true);
  return { w: w * k, h: h * k };
}
