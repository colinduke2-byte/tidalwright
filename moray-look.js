// Tidewright moray look: one moray body for critters.js (morays in reef crevices and wreck holes) and reef-life.js
// (morays in the home reef's holes), and the colours of the Caribbean morays from the species data.
//
//   morayGeometry(length = 1) -> BufferGeometry   snout tip at the origin facing +z, the body runs back along -z to the
//                                                  tail tip at z = -length. Attributes: position, normal, color, aP.
//       aP = (jaw, t, part, up): jaw 1 on the lower jaw (0.5 on the mouth lining, which opens half as far), t = 0 at the
//       snout .. 1 at the tail tip, part 0 body / 1 fin / 2 mouth, gill and nostril (dark, keeps its vertex colour) /
//       3 eye / 4 teeth, up = -1 belly .. 1 back (the body and fins take the species colours by it).
//   MORAY_JAW_Z      where the jaw hinges, in body lengths behind the snout (rotate jaw vertices about x there)
//   MORAY_KINDS      [{ id, name, dorsal, flank, belly, spots, spotSize }] read from the species data: the green moray
//                    (critters-species.js) and the spotted moray (species id 'moray'). Colours are THREE.Color.
//   morayKind(id)    one of them, or the green moray
//   MORAY_GLSL       { vdecl, vert, fdecl, frag }: shader snippets that colour the body per instance. The geometry needs
//                    the instanced vec4 attributes aMD (dorsal rgb, spots 0..1), aMF (flank rgb, spot size in body
//                    lengths), aMB (belly rgb, unused); use addMorayColours(geometry, cap) to make them, setMorayColours
//                    to fill a slot.
//
// What makes it read as a moray: a long body flattened from side to side (deeper than wide), no pectoral or pelvic fins,
// one fin running along the back from just behind the head round the tail tip and forward under the rear half, small
// eyes high on a blunt head, tube nostrils, a dark gill hole, and a mouth that opens and closes slowly as it breathes.
import * as THREE from 'three';
import CRITTER_DATA from './critters-species.js';
import { ALL_SPECIES } from './sealife.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const MORAY_JAW_Z = 0.075;

// ---- shape: [t, depth, width] in body lengths (full depth, full width). From the spotted moray's body data, a little
// stockier in the head; the depth stays above the width all the way back (flattened from side to side).
const PROFILE = [[0, 0.012, 0.010], [0.02, 0.042, 0.034], [0.05, 0.066, 0.052], [0.1, 0.08, 0.062], [0.16, 0.086, 0.06],
  [0.35, 0.086, 0.055], [0.55, 0.08, 0.047], [0.75, 0.066, 0.036], [0.9, 0.045, 0.022], [1, 0.012, 0.006]];
function prof(t, k) {
  for (let i = 1; i < PROFILE.length; i++) if (t <= PROFILE[i][0]) {
    const a = PROFILE[i - 1], b = PROFILE[i], f = (t - a[0]) / (b[0] - a[0]), s = f * f * (3 - 2 * f);
    return a[k] + (b[k] - a[k]) * s;
  }
  return PROFILE[PROFILE.length - 1][k];
}
const finH = (t) => 0.024 * clamp((t - 0.11) / 0.08, 0, 1) * (1 - 0.35 * clamp((t - 0.8) / 0.2, 0, 1));   // the back fin
const analH = (t) => 0.018 * clamp((t - 0.5) / 0.1, 0, 1) * (1 - 0.3 * clamp((t - 0.85) / 0.15, 0, 1));    // under the tail half

export function morayGeometry(length = 1, { rings = 44, sides = 10 } = {}) {
  const pos = [], col = [], ap = [], idx = [];
  const push = (x, y, z, c, a) => { pos.push(x * length, y * length, z * length); col.push(c[0], c[1], c[2]); ap.push(a[0], a[1], a[2], a[3]); return pos.length / 3 - 1; };
  const W = [1, 1, 1];
  // body tube: rings from the snout (t = 0) to the tail tip; the lower jaw is the ring vertices below the mouth line
  // in front of the hinge, so the mouth opens along the side of the head
  const ts = [];
  for (let r = 0; r <= rings; r++) { const u = r / rings; ts.push(u < 0.25 ? u * u * 4 * 0.25 * 0.6 + u * 0.4 : u); }   // denser at the head
  const ringStart = [];
  for (let r = 0; r <= rings; r++) {
    const t = ts[r], H = prof(t, 1) / 2, Wd = prof(t, 2) / 2, z = -t;
    ringStart.push(pos.length / 3);
    const head = t < MORAY_JAW_Z + 0.01;
    const mouthY = -H * 0.18;   // the mouth line, a little below the middle of the head
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      let y = sa * H, x = ca * Wd;
      if (sa > 0) x *= 1 - 0.25 * sa * sa;   // a narrower back: the body is a tall oval with a keel into the fin
      const up = sa;
      const jaw = head && y < mouthY ? 1 : 0;
      // a darker band round the snout tip and a faint dark line along the mouth (the lips)
      const lip = head && Math.abs(y - mouthY) < H * 0.12 ? 0.55 : 1;
      push(x, y, z, [lip, lip, lip], [jaw, t, 0, up]);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < sides; s++) {
    const a = ringStart[r] + s, b = ringStart[r] + (s + 1) % sides, c = ringStart[r + 1] + (s + 1) % sides, d = ringStart[r + 1] + s;
    idx.push(a, d, c, a, c, b);
  }
  // snout cap and tail cap
  { const c0 = push(0, -prof(0, 1) * 0.05, 0.004, W, [0, 0, 0, 0]); for (let s = 0; s < sides; s++) idx.push(c0, ringStart[0] + s, ringStart[0] + (s + 1) % sides); }
  { const c1 = push(0, 0, -1.003, W, [0, 1, 0, 0]); for (let s = 0; s < sides; s++) idx.push(c1, ringStart[rings] + (s + 1) % sides, ringStart[rings] + s); }
  // the fin: one ribbon along the back (from just behind the head) and one under the tail half, meeting round the tail tip
  const ribbon = (from, to, hOf, sign) => {
    let prev = -1;
    for (let r = 0; r <= rings; r++) {
      const t = ts[r]; if (t < from || t > to) continue;
      const H = prof(t, 1) / 2, h = hOf(t);
      const b = push(0, sign * H * 0.92, -t, W, [0, t, 1, sign]);
      push(0, sign * (H + h + 0.004), -t, [1.15, 1.15, 1.15], [0, t, 1, sign]);
      if (prev >= 0) idx.push(prev, b, b + 1, prev, b + 1, prev + 1);
      prev = b;
    }
    return prev;
  };
  ribbon(0.11, 1, finH, 1);
  ribbon(0.5, 1, analH, -1);
  { // round the tail tip: a small fan joining the two fins
    const tip = push(0, 0, -1.03, [1.1, 1.1, 1.1], [0, 1, 1, 0]), up = push(0, 0.02, -0.99, W, [0, 1, 1, 1]), dn = push(0, -0.016, -0.99, W, [0, 1, 1, -1]);
    idx.push(up, tip, dn);
  }
  // mouth lining: a dark pinkish sheet along the mouth line (opens half as far as the jaw, so a gape shows it)
  const addGeo = (g, m, c, a) => {
    const P = g.attributes.position, base = pos.length / 3, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (m) v.applyMatrix4(m); push(v.x, v.y, v.z, c, typeof a === 'function' ? a(v) : a); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) idx.push(base + i);
    g.dispose();
  };
  const Mx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
  const hd = prof(0.05, 1) / 2, hw = prof(0.05, 2) / 2;
  addGeo(new THREE.PlaneGeometry(1, 1), Mx(0, -hd * 0.2, -MORAY_JAW_Z * 0.5, -Math.PI / 2, 0, 0, hw * 1.7, MORAY_JAW_Z * 0.98, 1), [0.36, 0.1, 0.1], [0.5, 0.03, 2, 0]);
  addGeo(new THREE.PlaneGeometry(1, 1), Mx(0, -hd * 0.2, -MORAY_JAW_Z * 0.5, Math.PI / 2, 0, 0, hw * 1.7, MORAY_JAW_Z * 0.98, 1), [0.3, 0.08, 0.08], [0.5, 0.03, 2, 0]);
  // teeth: a few small fangs along the upper jaw (seen when it gapes)
  for (const s of [1, -1]) for (let k = 0; k < 3; k++) {
    const z = -0.012 - k * 0.018, w = prof(-z, 2) / 2 * 0.72;
    addGeo(new THREE.ConeGeometry(0.0035, 0.011, 3), Mx(s * w, -hd * 0.2 - 0.004, z, Math.PI, 0, 0), [0.96, 0.94, 0.86], [0, -z, 4, 0]);
  }
  // small eyes high on the head, a pale ring round a dark pupil; tube nostrils at the snout; a dark gill hole
  for (const s of [1, -1]) {
    const t = 0.034, H = prof(t, 1) / 2, w = prof(t, 2) / 2;
    addGeo(new THREE.SphereGeometry(0.0085, 6, 4), Mx(s * w * 0.8, H * 0.5, -t), [1, 1, 1], [0, t, 3, 0.5]);
    addGeo(new THREE.SphereGeometry(0.0055, 5, 3), Mx(s * (w * 0.8 + 0.0045), H * 0.52, -t + 0.001), [0.03, 0.03, 0.03], [0, t, 2, 0.5]);
    addGeo(new THREE.CylinderGeometry(0.0022, 0.0028, 0.008, 4), Mx(s * 0.006, prof(0.008, 1) * 0.3, -0.006, 0.7, 0, 0), [0.25, 0.2, 0.16], [0, 0.006, 2, 0.3]);
    const tg = 0.13, Hg = prof(tg, 1) / 2, wg = prof(tg, 2) / 2;
    addGeo(new THREE.CircleGeometry(0.006, 6), Mx(s * wg * 1.01, -Hg * 0.05, -tg, 0, s * Math.PI / 2, 0, 1, 1.4, 1), [0.05, 0.04, 0.03], [0, tg, 2, 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(ap, 4));
  g.setIndex(idx); g.computeVertexNormals();
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -length * 0.5), length * 0.7);
  return g;
}

// ---- the species: colours straight from the data (green moray: critters-species.js; spotted moray: species id 'moray')
function kindFrom(d, fallback) {
  const b = d && d.body ? d.body : {}, c = b.colors || b.color || (d && (d.color || d.colors)) || {};   // data form or the resolved form (sealife.js moves body.color up)
  const spots = c.spots ? 1 : (b.pattern || []).some((p) => p.type === 'spots') ? 0.35 : 0;
  const cell = c.spots ? c.spots.cell : ((b.pattern || []).find((p) => p.type === 'spots') || {}).size || 0.02;
  return { id: d ? d.id : fallback.id, name: d ? d.name : fallback.name, latin: d ? d.latin : '',
    dorsal: new THREE.Color(c.dorsal || fallback.dorsal), flank: new THREE.Color(c.flank || fallback.flank), belly: new THREE.Color(c.belly || fallback.belly),
    spotCol: new THREE.Color((c.spots && c.spots.col) || ((b.pattern || []).find((p) => p.type === 'spots') || {}).colour || '#2a2214'),
    spots, spotSize: clamp(cell, 0.008, 0.04) };
}
export const MORAY_KINDS = [
  kindFrom(CRITTER_DATA.find((e) => e.id === 'greenmoray'), { id: 'greenmoray', name: 'Green moray', dorsal: '#3e5a2a', flank: '#5a7a34', belly: '#7a9440' }),
  kindFrom(ALL_SPECIES.find((e) => e.id === 'moray'), { id: 'moray', name: 'Spotted moray', dorsal: '#4a3c20', flank: '#c4b07a', belly: '#dccca0' }),
];
export const morayKind = (id) => MORAY_KINDS.find((k) => k.id === id) ?? MORAY_KINDS[0];

export function addMorayColours(geo, cap) {
  for (const n of ['aMD', 'aMF', 'aMB']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(n, a); }
  return geo;
}
/** Colours of one instance from a kind (MORAY_KINDS entry); shade 0.85..1.15 varies one animal from the next. */
export function setMorayColours(geo, i, kind, shade = 1) {
  const D = geo.getAttribute('aMD').array, Fl = geo.getAttribute('aMF').array, B = geo.getAttribute('aMB').array, o = i * 4;
  D[o] = kind.dorsal.r * shade; D[o + 1] = kind.dorsal.g * shade; D[o + 2] = kind.dorsal.b * shade; D[o + 3] = kind.spots;
  Fl[o] = kind.flank.r * shade; Fl[o + 1] = kind.flank.g * shade; Fl[o + 2] = kind.flank.b * shade; Fl[o + 3] = kind.spotSize;
  B[o] = kind.belly.r; B[o + 1] = kind.belly.g; B[o + 2] = kind.belly.b; B[o + 3] = 0;
  for (const n of ['aMD', 'aMF', 'aMB']) geo.getAttribute(n).needsUpdate = true;
}

export const MORAY_GLSL = {
  vdecl: 'attribute vec4 aMD; attribute vec4 aMF; attribute vec4 aMB; varying vec4 vMD; varying vec4 vMF; varying vec3 vMB; varying vec4 vMP;',
  vert: 'vMD = aMD; vMF = aMF; vMB = aMB.rgb; vMP = vec4(position.x, position.y, aP.y, aP.w + 10.0 * aP.z);',
  fdecl: `varying vec4 vMD; varying vec4 vMF; varying vec3 vMB; varying vec4 vMP;
float mrHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
  // vMP.w = up + 10 * part: body (part 0) and fins (part 1) take the species colours; the rest keep their vertex colour
  frag: `{ float part = floor((vMP.w + 1.5) / 10.0 + 0.0001), up = vMP.w - 10.0 * part;
    if (part < 1.5) {
      vec3 mc = mix(vMB, vMF.rgb, smoothstep(-0.75, -0.1, up));
      mc = mix(mc, vMD.rgb, smoothstep(0.15, 0.95, up) * 0.85);
      if (part > 0.5) mc = mix(vMD.rgb, vMF.rgb, 0.35);
      if (vMD.w > 0.01) {   // dark spots, finer toward the head
        float cs = vMF.w * (0.75 + 0.5 * vMP.z);
        vec2 q = vec2(vMP.z / cs, (vMP.y + vMP.x * 0.6) / (cs * 0.8 * max(0.2, 1.0 - vMP.z * 0.5)));
        vec2 c = floor(q); vec2 f = fract(q) - 0.5 - (vec2(mrHash(c), mrHash(c + 7.3)) - 0.5) * 0.5;
        float sp = smoothstep(0.32, 0.2, length(f)) * step(0.25, mrHash(c + 3.1));
        mc = mix(mc, mc * 0.28, sp * vMD.w * smoothstep(0.02, 0.08, vMP.z));
      }
      diffuseColor.rgb = mc * diffuseColor.rgb;
    } }`,
};
