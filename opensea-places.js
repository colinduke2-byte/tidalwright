// Tidewright: what stands in the open water between the islands (positions and rules: opensea-rules.js). landmarks.js streams these
// as it does its own places: `far` is everything above the water, one mesh, always the same one, so nothing changes shape as you
// come up to it; `build` adds what is under the water, the solid shapes, the foam and what can be found.
//   seaShapes(blob)         the banks they stand on, for terrain.addGroundMod
//   seaPlaces(env, kit)     [{ L, d }] records for landmarks.js; kit: its drawing helpers
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import * as THREE from 'three';
import * as P from './poi-props.js';
import { meshSDF, noise3, fbm3, sdBox, sdCapsule, sdCylY, sdEllipsoid, smin, ssub, rockMaterial } from './poi-sdf.js';
import { SHARED, makeToonMaterial } from './shared.js';
import { PLACES, PLACE } from './opensea-rules.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V3 = THREE.Vector3;

export function seaShapes(blob) {
  const out = PLACES.filter((p) => p.bank).map((p) => blob({ x: p.x, z: p.z, ns: 0.03, ...p.bank }));
  const W = PLACE['os-wreck'];   // the reef she struck: a crooked line of heads just awash off her bow
  for (const [ox, oz, r, t] of REEF) out.push(blob({ x: W.x + ox, z: W.z + oz, rx: r, top: t, inner: 0.3, rough: 0.7, ns: 0.16 }));
  return out;
}
const REEF = [[30, 27, 15, 0.5], [46, 14, 12, 0.1], [18, 42, 11, -0.2], [58, -6, 13, 0.4], [70, -26, 10, -0.4]];

// ---- lights that show across the water: soft points that never shrink under a couple of pixels, dark by day ----
const LV = `attribute vec3 aCol; attribute vec3 aL; uniform float uT, uNight, uPx; varying vec3 vC; varying float vA;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(1.0, -mv.z), f = aL.y > 0.0 ? smoothstep(0.0, 0.08, fract(uT / aL.y + aL.z)) * (1.0 - smoothstep(0.22, 0.34, fract(uT / aL.y + aL.z))) : 0.86 + 0.14 * sin(uT * 5.0 + aL.z * 9.0) * sin(uT * 3.1 + aL.z);
  gl_PointSize = clamp(aL.x * uPx / d, 5.0, 110.0); vC = aCol; vA = uNight * f * exp(-d / 2600.0); gl_Position = projectionMatrix * mv; }`;
const LF = `varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; float g = (1.0 - r); g = g * g; gl_FragColor = vec4((vC * g * 0.75 + vec3(1.0, 0.95, 0.85) * smoothstep(0.75, 0.95, g)) * vA, 1.0); }`;
/** list: [{ x, y, z, size, color, flash (seconds a turn, 0: a steady flame) }]. geometry.attributes.position may be moved. */
export function lampPoints(list) {
  const n = list.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), l = new Float32Array(n * 3);
  list.forEach((q, i) => { p.set([q.x, q.y, q.z], i * 3); const k = P.C(q.color || '#ffb45a'); c.set([k.r, k.g, k.b], i * 3); l.set([q.size || 1.6, q.flash || 0, (i * 0.618) % 1], i * 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(c, 3)); g.setAttribute('aL', new THREE.BufferAttribute(l, 3));
  const m = new THREE.ShaderMaterial({ vertexShader: LV, fragmentShader: LF, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uNight: { value: 0 }, uPx: { value: 900 } } });
  const o = new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 8; o.name = 'opensea-lamps';
  o.userData.tick = (t) => { const k = SHARED.night.value; m.uniforms.uT.value = t; m.uniforms.uNight.value = k; o.visible = k > 0.03; };
  return o;
}

let RAG = null;
/** Torn canvas that still moves in the wind. */
function ragMaterial() { return RAG || (RAG = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'os-rag', onShader(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += vec3(0.45, 0.12, 0.3) * aSway * sin(uTwT * 1.7 + position.y * 1.3 + position.x * 0.9);');
} }), RAG.userData.shared = true, RAG); }

export function seaPlaces(env, kit) {
  const { rod, mulberry, perchedBird, BLOCKS, ICO, OCT, CONE5, CONE3, foamRibbon, shapesSolid, skin, tube, rubble, boulderCoral, branchCoral, plateCoral, tubeSponge, tuft } = kit;
  const HEX = new THREE.CylinderGeometry(0.5, 0.5, 1, 6).toNonIndexed(); HEX.computeVertexNormals(); { const n = 54, q = HEX.attributes; for (const k of ['position', 'normal']) HEX.setAttribute(k, new THREE.BufferAttribute(q[k].array.slice(0, n * 3), 3)); HEX.deleteAttribute('uv'); }   // sides and top: nothing sees the under side
  const M4 = new THREE.Matrix4(), NM = new THREE.Matrix3();
  /** Put batch q, built in its own frame, into b through matrix M. */
  function bake(b, q, M) {
    const o = b.pos.length / 3, v = new V3(); NM.getNormalMatrix(M);
    for (let i = 0; i < q.pos.length; i += 3) { v.set(q.pos[i], q.pos[i + 1], q.pos[i + 2]).applyMatrix4(M); b.pos.push(v.x, v.y, v.z); v.set(q.nor[i], q.nor[i + 1], q.nor[i + 2]).applyMatrix3(NM).normalize(); b.nor.push(v.x, v.y, v.z); }
    for (const c of q.col) b.col.push(c); for (const i of q.idx) b.idx.push(o + i);
  }
  const pose = (x, y, z, yaw, pitch = 0, roll = 0) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')), new V3(1, 1, 1));
  const via = (M) => (x, y, z) => new V3(x, y, z).applyMatrix4(M);
  /** foam where the swell washes round things that stand in it: [x, z, r (or [rx, rz, yaw])] */
  function washes(list, w = 0.7, op = 0.6) {
    const lines = list.map(([x, z, r], k) => { const [a, c, y] = Array.isArray(r) ? r : [r, r, 0], n = Math.max(12, Math.ceil((a + c) * 2)), cs = Math.cos(y), sn = Math.sin(y), pts = [];
      for (let i = 0; i < n; i++) { const q = i / n * TAU, j = 1 + 0.09 * Math.sin(q * 3 + k * 2) + 0.06 * Math.sin(q * 7 + k), u = Math.sin(q) * a * j, v = Math.cos(q) * c * j; pts.push([x + u * cs + v * sn, z - u * sn + v * cs]); } return { pts, closed: true }; });
    const m = foamRibbon(lines, w, 0.16, op); if (!m) return null; const [x0, z0] = list[0], t0 = m.userData.tick; m.userData.tick = (t) => { t0(t); if (env.ocean) m.position.y = SEA.y + (env.ocean.heightAt(x0, z0, t) - SEA.y) * 0.8; }; return m;
  }
  const group = (...m) => { const g = new THREE.Group(); for (const q of m) if (q) g.add(q); return g; };
  const chestAt = (id, x, z, amount, loot, ry = 0.6, up = 0) => { const y = env.G(x, z) + up - 0.05; return { id, x, y: y + 0.3, z, kind: 'chest', amount, loot, label: 'open the chest', draw: (q) => P.chest(q, x, y, z, ry, 1.1) }; };
  const coinsAt = (id, x, z, amount, up = 0) => { const y = env.G(x, z) + up; return { id, x, y, z, kind: 'money', amount, label: 'pick up the coins', draw: (q) => P.coins(q, x, y, z, 14, 0.45, mulberry(5)) }; };
  /** far (always there) + lamps, as landmarks.js wants it */
  const far = (b, farR, lamps = null) => { const g = group(b.mesh()); let L = null; if (lamps) { L = lampPoints(lamps); g.add(L); } g.userData.farR = farR; g.userData.always = true; if (L) g.userData.tick = (t) => L.userData.tick(t); return g; };
  const wetCol = (y, dry, rng) => (y < 0.5 ? (rng() < 0.5 ? '#46503c' : '#3b4438') : y < 1.5 ? '#6b6a52' : dry);   // weed at the tide, a stained band above it

  // ================================================================ the drowned church: its tower still stands
  function steeple(L) {
    const yaw = 0.5, cy = Math.cos(yaw), sy = Math.sin(yaw), T0 = -8, H = 14.4, hw = 3.3, lean = 0.035, W = (u, v, y = 0) => ({ x: L.x + u * cy + v * sy + lean * (y - T0), z: L.z - u * sy + v * cy });
    const d = { L, R: 60, yMin: -12, yMax: 26 };
    const STONE = ['#a9a493', '#9a9586', '#b5ae9b', '#8f8a7c', '#a39a86'], QUOIN = ['#c6bea8', '#bcb39c'];
    /** square wall in courses from y0 to y1; hole(side, u, y) leaves a gap; half width hwAt(y) */
    function* walls(b, rng, y0, y1, hole, clock, h = 0.8) {
      const n = Math.round((y1 - y0) / h);
      for (let c = 0; c < n; c++) { if (clock.over()) yield; const y = y0 + (c + 0.5) * h, w = hw - 0.12 * sstep(0, 14, y);
        for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a); let u = -w; const bel = y > 8.6 && y < 12.2 ? 1.05 : 0;
          while (u < w - 0.1) { let end = bel && u < -bel + 0.01 ? -bel : w; if (bel && u > -bel - 0.02 && u < bel) { u = bel; continue; } let len = Math.min(u === -w && (c + s) % 2 ? 0.7 : 1 + rng() * 0.7, end - u); if (end - u - len < 0.4) len = end - u; const m = u + len / 2, q = u <= -w + 0.4 || u + len > w - 0.4; u += len; if (hole(s, m, y)) continue;
            const out = w - 0.28 + (rng() - 0.5) * 0.09 + (q ? 0.07 : 0), p = W(m * ca + out * sa, -m * sa + out * ca, y), dry = q ? QUOIN[(rng() * 2) | 0] : STONE[(rng() * 5) | 0];
            b.add(P.boxG(), p.x, y, p.z, { ry: yaw + a, sx: len - 0.04, sy: h - 0.035, sz: 0.62, color: wetCol(y + rng() * 0.6, dry, rng), jitter: 0.09 }); } } }
    }
    const slit = (s, u, y) => Math.abs(u) < 0.3 && ((s === 0 && y > 3.6 && y < 5.4) || (s === 1 && y > 5 && y < 6.6));
    const course = (b, y, out, h, col) => { for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, p = W(Math.sin(a) * (hw + out - 0.4), Math.cos(a) * (hw + out - 0.4), y); b.add(P.boxG(), p.x, y, p.z, { ry: yaw + a, sx: (hw + out) * 2, sy: h, sz: 0.8, color: col, jitter: 0.08 }); } };
    d.far = function* (ctx) {
      const b = new P.Batch(), rng = mulberry(811);
      yield* walls(b, rng, -1.6, H, slit, ctx.clock);
      for (let s = 0; s < 4; s++) { const a = s * Math.PI / 2, put = (u, y, o, z) => { const q = W(u * Math.cos(a) + (hw - 0.3) * Math.sin(a), -u * Math.sin(a) + (hw - 0.3) * Math.cos(a), y); b.add(P.boxG(), q.x, y, q.z, { ry: yaw + a, sz: z, jitter: 0.07, ...o }); };
        for (const e of [-1, 1]) { put(e * 0.62, 11.75, { rz: e * 0.86, order: 'YXZ', sx: 0.42, sy: 1.75, color: QUOIN[0] }, 0.8); put(e * 0.98, 10, { sx: 0.24, sy: 3, color: QUOIN[1] }, 0.78); } put(0, 8.5, { sx: 2.5, sy: 0.26, color: QUOIN[0] }, 0.95); put(0, 10, { sx: 0.17, sy: 3.2, color: QUOIN[1] }, 0.3);   // a pointed head, dressed jambs, a sill and a mullion to each opening
        const q = W(Math.sin(a) * (hw - 0.75), Math.cos(a) * (hw - 0.75), 3); b.add(P.boxG(), q.x, 3, q.z, { ry: yaw + a, sx: 5, sy: 9.4, sz: 0.1, color: '#2c2f2b' }); }
      course(b, 2.2, 0.16, 0.3, '#8d8874'); course(b, 8.0, 0.2, 0.34, '#bdb49e'); course(b, H + 0.1, 0.3, 0.42, '#c6bea8');
      // floors inside, so that no daylight falls down the tower; louvres still in one opening
      for (const y of [7.6, H - 0.4]) { const p = W(0, 0, y); b.add(P.boxG(), p.x, y, p.z, { ry: yaw, sx: hw * 2 - 1, sy: 0.3, sz: hw * 2 - 1, color: '#5b4a38' }); }
      for (let k = 0; k < 5; k++) { const y = 9 + k * 0.62, p = W(hw - 0.75, 0, y); if (k !== 3) b.add(P.boxG(), p.x, y, p.z, { ry: yaw + Math.PI / 2, rx: 0.7, order: 'YXZ', sx: 2.2, sy: 0.08, sz: 0.55, color: '#6f6a5c' }); }
      if (ctx.clock.over()) yield;
      // the parapet: battlements, two of them down, and a pinnacle on each corner but one
      for (let s = 0; s < 4; s++) for (const u of [-2.1, -0.7, 0.7, 2.1]) { if (rng() < 0.2) continue; const a = s * Math.PI / 2, p = W(u * Math.cos(a) + hw * Math.sin(a), -u * Math.sin(a) + hw * Math.cos(a), H + 0.8); b.add(P.boxG(), p.x, H + 0.75, p.z, { ry: yaw + a, sx: 0.85, sy: 0.9, sz: 0.5, color: STONE[(rng() * 5) | 0], jitter: 0.1 }); }
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1]]) { const p = W(u * hw, v * hw, H + 1); b.add(P.boxG(), p.x, H + 0.9, p.z, { ry: yaw, sx: 0.75, sy: 1.5, sz: 0.75, color: QUOIN[0] }); b.add(CONE4, p.x, H + 2.35, p.z, { ry: yaw + Math.PI / 4, sx: 0.85, sy: 1.5, sz: 0.85, color: QUOIN[1] }); }
      // the spire: an eight-sided cone of slates with half its slates gone on one side, its top broken over
      { const rows = 9, SH = 9.2, at = (r, k) => { const t = r / rows, R = (1 - t) * 2.95 + 0.1, a = k / 8 * TAU + Math.PI / 8, y = H + 0.5 + t * SH, p = W(Math.sin(a) * R, Math.cos(a) * R, y); return new V3(p.x + t * t * 0.7, y, p.z + t * t * 0.4); };
        for (let r = 0; r < rows - 1; r++) for (let k = 0; k < 8; k++) { const bare = (k === 2 || k === 3) && r > 1 && r < 7 && (r + k) % 3 !== 0, A = at(r, k), B = at(r, k + 1), C = at(r + 1, k + 1), D = at(r + 1, k), base = b.pos.length / 3, n = new V3().subVectors(B, A).cross(new V3().subVectors(D, A)).normalize();
          if (bare) { rod(b, A.x, A.y, A.z, D.x, D.y, D.z, 0.1, '#5d4a37', P.boxG()); rod(b, A.x, A.y, A.z, B.x, B.y, B.z, 0.07, '#6b5641', P.boxG()); continue; }
          const c = P.C(['#4f5d60', '#465357', '#5a686a'][(r * 5 + k * 3) % 3]); for (const q of [A, B, C, D]) { b.pos.push(q.x, q.y, q.z); b.nor.push(n.x, n.y, n.z); b.col.push(c.r, c.g, c.b); } b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); b.idx.push(base, base + 2, base + 1, base, base + 3, base + 2); }
        const t = at(rows - 1, 0), y = H + SH - 0.4; rod(b, t.x, y - 0.6, t.z, t.x + 0.9, y + 2.3, t.z + 0.3, 0.05, '#3c3f3c');   // the vane's rod, bent, with its ship on it
        b.add(P.boxG(), t.x + 0.62, y + 1.7, t.z + 0.2, { ry: yaw, rz: -0.3, sx: 1.1, sy: 0.12, sz: 0.06, color: '#b98f3c' }); b.add(CONE3, t.x + 0.55, y + 2.15, t.z + 0.2, { ry: yaw, rz: -0.3, sx: 0.8, sy: 0.9, sz: 0.08, color: '#c9a04a' });
      }
      if (ctx.clock.over()) yield;
      // the gable end of the nave, all that is left of it above the water, with its round window
      for (let r = 0; r < 6; r++) { const y = -1.4 + r * 0.8, w = 5.4 * (1 - (r + 0.4) / 6.6); for (let u = -w; u < w - 0.2; u += 1.15) { if (Math.hypot(u + 0.55, y - 0.7) < 1.0 || rng() < 0.05) continue; const p = W(u + 0.57, 24, -8); b.add(P.boxG(), p.x, y, p.z, { ry: yaw, sx: 1.1, sy: 0.76, sz: 0.7, color: wetCol(y + 0.2, STONE[(rng() * 5) | 0], rng), jitter: 0.1 }); } }
      { const p = W(0, 24, -8); b.add(P.boxG(), p.x, 3.9, p.z, { ry: yaw, sx: 0.2, sy: 1.3, sz: 0.2, color: '#b5ae9b' }); b.add(P.boxG(), p.x, 4.1, p.z, { ry: yaw, sx: 0.75, sy: 0.2, sz: 0.2, color: '#b5ae9b' }); }
      for (const [u, v, y] of [[hw, 0.6, H + 1.2], [-2.1, hw, H + 1.2], [1.2, -hw, 8.2]]) { const p = W(u, v, y); perchedBird(b, p.x, y, p.z, rng() * 6, 1, '#8d9296'); }
      for (let k = 0; k < 14; k++) { const a = rng() * TAU, p = W(clamp(Math.sin(a) * 5, -hw - 0.05, hw + 0.05), clamp(Math.cos(a) * 5, -hw - 0.05, hw + 0.05), 8); b.add(P.boxG(), p.x, H - 0.6 - rng() * 0.5, p.z, { ry: yaw, sx: 0.3, sy: 0.7 + rng(), sz: 0.3, color: '#dcd8c8' }); }   // where the gulls sit
      const lp = W(0, 0, 10); return far(b, 3000, [{ x: lp.x, y: 10.2, z: lp.z, size: 5, color: '#ffa94a' }]);
    };
    d.build = function* (ctx) {
      const b = new P.Batch(), rng = mulberry(812), G = env.G;
      yield* walls(b, rng, T0 - 0.4, -1.6, (s, u, y) => s === 2 && Math.abs(u) < 0.9 && y < -5.4, ctx.clock); if (ctx.clock.over()) yield;
      // the bell on its beam
      { const p = W(0, 0, 10); b.add(P.boxG(), p.x, 11.9, p.z, { ry: yaw, sx: 5.4, sy: 0.35, sz: 0.35, color: '#5b4a38' }); b.add(P.coneG(), p.x, 10.95, p.z, { sx: 1.7, sy: 1.6, sz: 1.7, color: '#6f7a4c', jitter: 0.05 }); b.add(P.cylG(), p.x, 10.1, p.z, { sx: 1.9, sy: 0.18, sz: 1.9, color: '#7d8a58' }); b.add(P.sphG(), p.x, 9.95, p.z, { sx: 0.3, sy: 0.4, sz: 0.3, color: '#3c3a38' }); }
      // the nave: its walls to the height of the window sills, piers inside, the altar, the roof beams fallen in
      for (const s of [-1, 1]) for (let v = 4; v < 24; v += 1.35) for (let c = 0; c < 7; c++) { const y = T0 + 0.6 + c * 0.8; if (c > 5 - (rng() * 2.4 | 0) || ((v % 5) > 1.7 && (v % 5) < 3.4 && c > 2)) continue; const p = W(s * 5.4, v + 0.6, -8), gy = G(p.x, p.z); if (y < gy - 0.4) continue; b.add(P.boxG(), p.x, y, p.z, { ry: yaw + Math.PI / 2, sx: 1.3, sy: 0.77, sz: 0.7, color: rng() < 0.4 ? '#6d7561' : STONE[(rng() * 5) | 0], jitter: 0.12 }); }
      if (ctx.clock.over()) yield;
      for (let r = 0; r < 9; r++) { const y = T0 + 0.2 + r * 0.8; for (let u = -5.4; u < 5.3; u += 1.15) { if (Math.abs(u + 0.55) < 0.95 && y < -5) continue; const p = W(u + 0.57, 24, -8); if (y > -1.7) continue; b.add(P.boxG(), p.x, y, p.z, { ry: yaw, sx: 1.1, sy: 0.76, sz: 0.7, color: rng() < 0.45 ? '#67705c' : STONE[(rng() * 5) | 0], jitter: 0.12 }); } }
      for (const s of [-1, 1]) for (const v of [8, 13, 18]) { const p = W(s * 2.7, v, -8), g = G(p.x, p.z); P.column(b, p.x, g - 0.2, p.z, yaw, 0.42, 2 + rng() * 2.6, { broken: true, color: '#aaa48f' }); }
      for (let k = 0; k < 7; k++) { const p = W(-4.5 + rng() * 3, 6 + k * 2.4, -8), q = W(3 + rng() * 2, 6 + k * 2.4 + rng() * 2, -8), up = rng() < 0.4 ? 3.4 : 0.6; rod(b, p.x, G(p.x, p.z) + 0.2, p.z, q.x, G(q.x, q.z) + up, q.z, 0.16, '#4f4334', P.boxG()); }
      { const p = W(0, 21, -8), g = G(p.x, p.z); b.add(P.boxG(), p.x, g + 0.5, p.z, { ry: yaw, sx: 2.6, sy: 1.1, sz: 1.2, color: '#c6bea8' }); }
      // the churchyard: stones leaning in rows, one tall cross, a low wall
      for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) { if (rng() < 0.2) continue; const p = W(9.5 + r * 3 + rng() * 0.8, 2 + k * 3 + rng(), -8), g = G(p.x, p.z), h = 0.9 + rng() * 0.6; b.add(P.boxG(), p.x, g + h * 0.4, p.z, { ry: yaw + (rng() - 0.5) * 0.4, rx: (rng() - 0.5) * 0.5, rz: (rng() - 0.5) * 0.3, sx: 0.8, sy: h, sz: 0.2, color: rng() < 0.5 ? '#7f8672' : '#a19c8a', jitter: 0.12 }); }
      for (let k = 0; k < 26; k++) { const a = k / 26 * TAU, p = W(7 + Math.sin(a) * 19, 11 + Math.cos(a) * 20, -8), g = G(p.x, p.z); if (rng() < 0.25) continue; b.add(BLOCKS[k % 3], p.x, g + 0.3, p.z, { ry: yaw + a, sx: 3.6, sy: 1, sz: 0.8, color: '#7b7f6c', jitter: 0.12 }); }
      rubble(b, env, L.x, L.z, 12, 26, 1.1, rng, ['#8f8a7c', '#7b7f6c', '#a9a493'], 0.35);
      for (let k = 0; k < 60; k++) { const a = rng() * TAU, r = 6 + rng() * 34, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = G(x, z), h = 1.2 + rng() * 2.6; for (let q = 0; q < 3; q++) rod(b, x + q * 0.25, g - 0.1, z, x + q * 0.25 + (rng() - 0.5), g + h, z + (rng() - 0.5), 0.07, ['#5d5a2c', '#6d6832', '#4b5230'][q], CONE3); }
      if (ctx.clock.over()) yield;
      const c0 = W(0, 0, -8), c1 = W(0, 0, H), ring = washes([[W(0, 0, 0).x, W(0, 0, 0).z, [3.7, 3.7, yaw]], [W(0, 24, -8).x, W(0, 24, -8).z, [5.2, 0.8, yaw]]], 0.8);
      const g = group(b.mesh(), ring), boxes = [{ x: (c0.x + c1.x) / 2, y: 3.5, z: (c0.z + c1.z) / 2, hx: hw, hy: 11.8, hz: hw, ry: yaw }, { ...W(0, 24, -8), y: -4, hx: 5.4, hy: 5, hz: 0.35, ry: yaw }];
      const cp = W(1.4, 19.4, -8), k2 = W(-1.8, 8.5, -8); let tT = 3;
      const tick = (dt) => { if ((tT -= dt) <= 0) { tT = 7 + 6 * rng(); env.bell(L.x, L.z, 0.75); } };   // the swell under the tower stirs the bell
      return { group: g, solid: shapesSolid([], [], boxes), lightAt: null, tris: b.tris, pickups: [chestAt('os-steeple-chest', cp.x, cp.z, 140, 'goblet', yaw), coinsAt('os-steeple-coins', k2.x, k2.z, 45)], tick, ticks: [ring].filter(Boolean) };
    };
    d.boatGround = (x, z) => { const dx = x - L.x, dz = z - L.z, u = dx * cy - dz * sy, v = dx * sy + dz * cy; return (Math.abs(u) < 4.4 && Math.abs(v) < 4.4) || (Math.abs(u) < 5.8 && Math.abs(v - 24) < 1.4) ? 3 : null; };
    return d;
  }
  const CONE4 = new THREE.ConeGeometry(0.5, 1, 4);

  // ================================================================ the steamer: her bow stands up out of the sea
  function steamer(L) {
    const M = pose(L.x, -19, L.z, 0.9, -0.86, 0.2), at = via(M), LEN = 45, d = { L, R: 48, yMin: -26, yMax: 26 };   // local: +z to the stem, y up from the keel, x across; the break at z = 0 on the sea bed
    const w = (t) => 4.3 * Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.45) / 0.55), 2.1)), 0.75), top = (t) => 6.6 + 2.2 * sstep(0.62, 0.72, t) + 0.7 * Math.pow(t, 3);
    const LOW = 0.5;   // the part below this share of her length is under the water: built near only
    const sec = (t, g) => { const W = w(t), T = top(t), y = g * T, q = Math.pow(clamp(g / 0.32, 0, 1), 0.55), fl = 1 + 0.16 * sstep(0.6, 1, t) * (g - 0.6); const f = sstep(0.8, 1, t); return [Math.max(0.1, W * q * fl), y + f * f * 2.6 * (1 - g) ** 2, f * 3.4 * (g - 0.55)]; };   // (the forefoot curves up, the stem rakes forward)
    function shell(q, z0, z1, rng) {
      const N = 14, Mg = 11, col = (t, g, k) => { const n = noise3(t * 9 + k * 5.3, k * 3.7, 2.1); return g > 0.9 ? '#4a3a34' : g > 0.46 ? (n > 0.18 ? '#6a4535' : n < -0.2 ? '#46393a' : '#57403a') : g > 0.36 ? '#94806c' : (n > 0 ? '#8a4632' : '#7a3d2d'); };
      for (let i = 0; i < N; i++) for (let j = 0; j < Mg; j++) for (const s of [1, -1]) {
        const ta = mix(z0, z1, i / N), tb = mix(z0, z1, (i + 1) / N), ga = j / Mg, gb = (j + 1) / Mg;
        if (s > 0 && ta > 0.6 && ta < 0.72 && j > 3 && j < 7) continue;   // where she was holed: ribs show through
        if (z0 === 0 && i < 2 && (i * 7 + j * 5 + (s > 0 ? 3 : 0)) % 4 < 2 - i) continue;                      // torn plates at the break
        const A = sec(ta, ga), B = sec(tb, ga), C = sec(tb, gb), D = sec(ta, gb), v = [[A, ta], [B, tb], [C, tb], [D, ta]].map(([p, t]) => new V3(s * p[0], p[1], t * LEN + p[2])), n = new V3().subVectors(v[1], v[0]).cross(new V3().subVectors(v[3], v[0])).normalize(); if (n.x * s < 0) n.negate();
        const c = P.C(col(ta, ga, j)), base = q.pos.length / 3; for (const inn of [1, -1]) for (const p of v) { q.pos.push(p.x - (inn < 0 ? s * 0.05 : 0), p.y, p.z); q.nor.push(n.x * inn, n.y * inn, n.z * inn); const k = (inn > 0 ? 1 : 0.42) * (0.93 + 0.12 * rng()); q.col.push(c.r * k, c.g * k, c.b * k); }
        const f = (a, bb, cc) => { const e1 = new V3().subVectors(v[bb], v[a]), e2 = new V3().subVectors(v[cc], v[a]); return e1.cross(e2).dot(n) > 0; }, ok = f(0, 1, 2);
        if (ok) q.idx.push(base, base + 1, base + 2, base, base + 2, base + 3, base + 4, base + 6, base + 5, base + 4, base + 7, base + 6); else q.idx.push(base, base + 2, base + 1, base, base + 3, base + 2, base + 4, base + 5, base + 6, base + 4, base + 6, base + 7);
      }
      for (let t = z0; t < z1 - 0.02; t += 0.035) for (const s of [1, -1]) { let a = null; for (let j = 0; j <= 6; j++) { const p = sec(t, j / 6), c = [s * (p[0] - 0.14), p[1], t * LEN]; if (a && (s > 0 ? t > 0.55 && t < 0.76 : z0 === 0 && t < 0.12)) rod(q, ...a, ...c, 0.09, '#4a3129', P.boxG()); a = c; } }
    }
    d.far = function* (ctx) {
      const q = new P.Batch(), rng = mulberry(821), b = new P.Batch(); shell(q, LOW, 1, rng); if (ctx.clock.over()) yield;
      // the deck, the step up to her forecastle, coaming, windlass and bitts
      for (let i = 0; i < 16; i++) { const t = mix(LOW, 0.985, i / 16), W = w(t) - 0.1, z = t * LEN; q.add(P.boxG(), 0, top(t) - 0.75, z + 0.7, { sx: Math.max(0.3, W * 2), sy: 0.14, sz: 1.45, color: i % 3 ? '#6d5a44' : '#594a3a', jitter: 0.14 }); }
      q.add(P.boxG(), 0, 6.9, 0.655 * LEN, { sx: 7, sy: 2.4, sz: 0.2, color: '#8a5a40' }); q.add(P.boxG(), 1.6, 6.8, 0.65 * LEN, { sx: 0.95, sy: 1.8, sz: 0.2, color: '#2a2422' }); q.add(P.boxG(), -1.6, 7.1, 0.65 * LEN, { sx: 0.8, sy: 0.8, sz: 0.2, color: '#2a2422' });
      q.add(P.boxG(), 0, 6.5, 0.57 * LEN, { sx: 4.4, sy: 1, sz: 5, color: '#74452f' }); q.add(P.boxG(), 0, 7.02, 0.57 * LEN, { sx: 3.8, sy: 0.1, sz: 4.4, color: '#1f1b1a' });
      q.add(P.cylG(), 0, 9, 0.83 * LEN, { rz: Math.PI / 2, sx: 1.1, sy: 3, sz: 1.1, color: '#4d3a32' }); for (const s of [1, -1]) { q.add(P.boxG(), s * 1.6, 8.8, 0.83 * LEN, { sx: 0.3, sy: 1.3, sz: 1.2, color: '#5c3b30' }); for (const e of [0, 0.8]) q.add(P.cylG(), s * 1.9, 9, 0.89 * LEN + e, { sx: 0.36, sy: 1.1, sz: 0.36, color: '#5a4238' }); }
      if (ctx.clock.over()) yield;
      // bulwark rail, some of it hanging; the bow's jackstaff
      for (const s of [1, -1]) { let a = null; for (let i = 0; i < 13; i++) { const t = mix(0.68, 0.985, i / 12), p = [s * (sec(t, 1)[0] - 0.05), top(t) + 0.95, t * LEN + sec(t, 1)[2]], bent = (i === 4 || i === 5) && s > 0; if (bent) p[0] += 0.9; rod(q, p[0] - (bent ? 0.9 : 0), top(t) - 0.1, p[2], ...p, 0.045, '#6d4a3a', P.boxG()); if (a && !(i === 9 && s < 0)) rod(q, ...a, ...p, 0.04, '#8a5a40', P.boxG()); a = p; } }
      rod(q, 0, top(1), LEN + 0.7, 0.3, top(1) + 3.2, LEN + 1.8, 0.06, '#5a4238');
      if (ctx.clock.over()) yield;
      // the foremast, fallen aft against its last shrouds, with its derrick
      rod(q, 0, 6, 0.6 * LEN, 1.4, 21, 0.47 * LEN, 0.34, '#6f4a37'); rod(q, -1.9, 17.2, 0.505 * LEN, 4.2, 17.6, 0.495 * LEN, 0.12, '#5a4238'); rod(q, 0.2, 7.2, 0.6 * LEN, -4.6, 12.5, 0.44 * LEN, 0.16, '#7d5a42');
      for (const s of [1, -1]) for (const e of [0, 1.1, 2.2]) if (!(s > 0 && e > 1)) rod(q, s * 3.9, 7, 0.62 * LEN + e, 1.2, 18.5, 0.49 * LEN, 0.035, '#332c28', CONE3);
      // her anchor still hove up in the hawse on one side; on the other the chain runs down to the sea
      { const s = -1, t = 0.9, p = sec(t, 0.72); rod(q, s * (p[0] + 0.25), p[1] + 1, t * LEN, s * (p[0] + 0.3), p[1] - 1.7, t * LEN - 0.2, 0.17, '#3b332f'); rod(q, s * (p[0] + 0.3), p[1] - 1.7, t * LEN - 1.3, s * (p[0] + 0.3), p[1] - 1.7, t * LEN + 0.9, 0.17, '#3b332f'); }
      if (ctx.clock.over()) yield;
      bake(b, q, M);
      { const h = at(sec(0.9, 0.72)[0] + 0.1, sec(0.9, 0.72)[1], 0.9 * LEN), n = 16; for (let k = 0; k < n; k++) { const y0 = mix(h.y, -2, k / n), y1 = mix(h.y, -2, (k + 1) / n); b.add(P.boxG(), h.x + 0.3, (y0 + y1) / 2, h.z, { ry: (k % 2) * 1.57, sx: 0.26, sy: (h.y + 2) / n * 1.15, sz: 0.09, color: k % 3 ? '#5a4238' : '#7d4630' }); } }
      for (const [s, t, g] of [[1, 0.985, 1.13], [1, 0.8, 1.12], [-1, 0.86, 1.12], [-1, 0.74, 1.13], [1, 0.71, 1.12]]) { const p = at(s * (sec(t, 1)[0] - 0.05), top(t) + 0.98, t * LEN + sec(t, 1)[2]); perchedBird(b, p.x, p.y, p.z, rng() * 6, 1.15, s > 0 ? '#2c3230' : '#8d9296'); }
      return far(b, 2800);
    };
    d.build = function* (ctx) {
      const q = new P.Batch(), rng = mulberry(822), b = new P.Batch(), G = env.G; shell(q, 0, LOW, rng); if (ctx.clock.over()) yield;
      for (let i = 0; i < 12; i++) { const t = mix(0.04, LOW, i / 12); if (i % 5 === 3) continue; q.add(P.boxG(), 0, top(t) - 0.75, t * LEN + 0.9, { sx: w(t) * 2 - 0.2, sy: 0.14, sz: 1.8, color: i % 3 ? '#4f5140' : '#45453a', jitter: 0.16 }); }
      for (const y of [2.2, 4.4]) q.add(P.boxG(), 0, y, 6, { sx: 7.6, sy: 0.12, sz: 11, color: '#4a4034' });
      bake(b, q, M); if (ctx.clock.over()) yield;
      // what she spilled when she broke: boilers, plates, a winch, a length of shaft and a propeller blade, far down the slope
      const boiler = (x, z, a, tip) => { const g = G(x, z); b.add(P.cylG(), x, g + 1.5, z, { ry: a, rx: Math.PI / 2 + tip, order: 'YXZ', sx: 3.6, sy: 5, sz: 3.6, color: '#6d4a36', jitter: 0.14 }); for (const e of [-1.6, 0, 1.6]) b.add(P.cylG(), x + Math.sin(a) * e, g + 1.5, z + Math.cos(a) * e, { ry: a, rx: Math.PI / 2, order: 'YXZ', sx: 3.75, sy: 0.2, sz: 3.75, color: '#8a5a3c' }); };
      const back = via(pose(L.x, 0, L.z, 0.9)), B0 = back(-3, 0, -12), B1 = back(4, 0, -16); boiler(B0.x, B0.z, 0.4, 0.1); boiler(B1.x, B1.z, 1.5, -0.06);
      for (let k = 0; k < 26; k++) { const p = back((rng() - 0.5) * 26, 0, 6 - rng() * 34), g = G(p.x, p.z); b.add(P.boxG(), p.x, g + 0.2, p.z, { ry: rng() * 6, rx: (rng() - 0.5) * 0.7, rz: (rng() - 0.5) * 0.5, sx: 1 + rng() * 2.6, sy: 0.09, sz: 0.8 + rng() * 1.6, color: ['#7d4630', '#5c3b30', '#8e5a3c'][k % 3], jitter: 0.15 }); }
      for (let k = 0; k < 40; k++) { const p = back((rng() - 0.5) * 24, 0, 16 - rng() * 40), g = G(p.x, p.z), s = 0.35 + rng() * 0.5; b.add(P.coneG(), p.x, g + s * 0.5, p.z, { sx: s * 0.5, sy: s, sz: s * 0.5, color: '#b7a98c' }); b.add(ICO, p.x, g + s * 1.1, p.z, { sx: s * 1.1, sy: s * 0.7, sz: s * 1.1, color: ['#efe9dc', '#e59a5c', '#d8cfc0'][k % 3], jitter: 0.05 }); }   // plumose anemones, white and orange
      rubble(b, env, L.x, L.z, 20, 24, 1.3, rng, ['#5f655c', '#4e554f', '#6f7468'], 0.3);
      const p0 = at(0, 3.6, 2), p1 = at(0, 4.5, LEN * 0.94), m0 = at(0, 6, 0.6 * LEN), m1 = at(1.4, 21, 0.47 * LEN), sw = at(0, 4, LEN * 0.46);
      const ring = washes([[sw.x, sw.z, [4.6, 6.6, 0.9]]], 0.9), cp = back(-6.5, 0, -7);
      return { group: group(b.mesh(), ring), solid: shapesSolid([{ ax: p0.x, ay: p0.y, az: p0.z, bx: p1.x, by: p1.y, bz: p1.z, r: 3.7 }, { ax: m0.x, ay: m0.y, az: m0.z, bx: m1.x, by: m1.y, bz: m1.z, r: 0.4 }], [], []), lightAt: null, tris: b.tris, pickups: [chestAt('os-steamer-chest', cp.x, cp.z, 180, 'compass', 1.2)], ticks: [ring].filter(Boolean) };
    };
    const s0 = at(0, 4, LEN * 0.36), s1 = at(0, 4, LEN * 0.62), sx = s1.x - s0.x, sz = s1.z - s0.z, sl = sx * sx + sz * sz;
    d.boatGround = (x, z) => { const k = clamp(((x - s0.x) * sx + (z - s0.z) * sz) / sl, 0, 1); return Math.hypot(x - s0.x - sx * k, z - s0.z - sz * k) < 5 ? 3 : null; };
    return d;
  }

  // ================================================================ the organ: two stands of six-sided pillars with a gap between them
  function organ(L) {
    const d = { L, R: 40, yMin: -22, yMax: 24 }, COL = [], rng = mulberry(831), r = 0.92;
    const hgt = (x, z) => Math.max(15.5 * Math.exp(-((x + 9) ** 2 / 38 + (z - 1) ** 2 / 46)), 10.5 * Math.exp(-((x - 9.5) ** 2 / 26 + (z + 2.5) ** 2 / 34))) - 1.6;
    for (let i = -14; i <= 14; i++) for (let j = -12; j <= 12; j++) { const x = (i + (j & 1) * 0.5) * r * 1.74, z = j * r * 1.51; let h = hgt(x, z); if (h < -7 || Math.abs(x - 0.6 + z * 0.12) < 3.4) continue; if (h < -1.2 && rng() < 0.35) continue; h += (rng() - 0.5) * 2.2 + (rng() < 0.12 ? 1.8 : 0); COL.push({ x, z, h: Math.round(h / 0.55) * 0.55, lx: (x + (x < 0 ? 9 : -9.5)) * 0.035 + (x < 0 ? 0.05 : -0.04), lz: z * 0.02 }); }
    { const at = new Map(COL.map((c) => [Math.round(c.x * 4) + ',' + Math.round(c.z * 4), c])), w = r * 1.74, e = r * 1.51; for (const c of COL) { let m = 99; for (const [a, z] of [[w, 0], [-w, 0], [w / 2, e], [-w / 2, e], [w / 2, -e], [-w / 2, -e]]) { let n = null; for (const i of [0, -1, 1]) for (const j of [0, -1, 1]) n = n || at.get(Math.round((c.x + a) * 4) + i + ',' + (Math.round((c.z + z) * 4) + j)); m = Math.min(m, n ? n.h : -99); } c.low = m - 0.9; } }   // the lowest of its neighbours: below that nothing of it shows
    const pillar = (b, c, y0, y1, k) => { const m = (y0 + y1) / 2, h = y1 - y0, X = L.x + c.x - c.lx * (m + 4), Z = L.z + c.z - c.lz * (m + 4); b.add(HEX, X, m, Z, { rz: c.lx, rx: -c.lz, sx: r * 2, sy: h, sz: r * 2, color: k, jitter: 0.05 }); return [X, Z]; };
    d.far = function* (ctx) {
      const b = new P.Batch(), q = mulberry(832), GR = ['#5c6063', '#50555a', '#676a69', '#4a4e53'];
      for (let i = 0; i < COL.length; i++) { const c = COL[i]; if (i % 12 === 0 && ctx.clock.over()) yield; if (c.h < -0.6) continue; const g = GR[i % 4]; if (c.low < 0.7) pillar(b, c, -1.8, Math.min(c.h, 0.7), '#2f3a34');
        if (c.h > 0.7) { const cut = Math.min(c.h, 1.6); if (c.low < 1.6) pillar(b, c, 0.7, cut, '#6a7064'); if (c.h > 1.6) { let y = Math.max(1.6, c.low); while (y < c.h - 0.05) { const e = Math.min(c.h, y + 4 + q() * 4); pillar(b, c, y, e - 0.04, y > c.h - 1.2 ? '#7d8082' : g); y = e; } } }
        if (c.h > 3.6 && q() < 0.5) { const [X, Z] = pillar(b, c, c.h - 0.1, c.h + 0.1, '#d4d1c4'); if (q() < 0.5) b.add(P.boxG(), X + Math.sin(i) * r * 0.86, c.h - 0.7, Z + Math.cos(i) * r * 0.86, { ry: i, sx: 0.5, sy: 1.5 + q(), sz: 0.12, color: '#dcd8c8' }); if (q() < 0.5) perchedBird(b, X, c.h + 0.1, Z, q() * 6, 1.1, q() < 0.5 ? '#2c3230' : '#8d9296'); }
        else if (c.h > 3 && q() < 0.12) tuft(b, L.x + c.x - c.lx * (c.h + 4), c.h, L.z + c.z - c.lz * (c.h + 4), 1.3, q, '#8a9a58'); }
      return far(b, 2600);
    };
    d.build = function* (ctx) {
      const b = new P.Batch(), q = mulberry(833), G = env.G; let n = 0;
      for (const c of COL) { if (c.low > -1.7 && c.h > -1) continue; const g = G(L.x + c.x, L.z + c.z); pillar(b, c, g - 1, Math.min(c.h, -1.7), n % 3 ? '#3f4a4a' : '#4b5554'); if (++n % 60 === 0 && ctx.clock.over()) yield; }
      // broken pillars lying at the foot, sea fans of kelp and anemones in the gap
      for (let k = 0; k < 34; k++) { const a = q() * TAU, R = 15 + q() * 16, x = L.x + Math.sin(a) * R, z = L.z + Math.cos(a) * R, g = G(x, z), l = 2 + q() * 5; b.add(HEX, x, g + 0.6, z, { ry: q() * 6, rx: Math.PI / 2 + (q() - 0.5) * 0.3, order: 'YXZ', sx: 1.7, sy: l, sz: 1.7, color: k % 2 ? '#4b5554' : '#565f5d' }); }
      for (let k = 0; k < 70; k++) { const x = L.x + (q() - 0.5) * 7, z = L.z + (q() - 0.5) * 34, g = G(x, z), s = 0.3 + q() * 0.6; b.add(ICO, x, g + s * 0.5, z, { sx: s, sy: s * 0.8, sz: s, color: ['#d8685a', '#e8a24e', '#efe9dc', '#b06aa8'][k % 4], jitter: 0.08 }); }
      for (let k = 0; k < 40; k++) { const a = q() * TAU, R = 14 + q() * 20, x = L.x + Math.sin(a) * R, z = L.z + Math.cos(a) * R, g = G(x, z); for (let e = 0; e < 3; e++) rod(b, x + e * 0.3, g, z, x + e * 0.3 + (q() - 0.5) * 2, g + 3 + q() * 4, z + (q() - 0.5) * 2, 0.09, ['#5d5a2c', '#6d6832', '#4b5230'][e], CONE3); }
      const ring = washes([[L.x - 9, L.z + 1, [6.6, 8.4, 0]], [L.x + 9.5, L.z - 2.5, [5, 6.4, 0]]], 1.3, 0.7), cx = L.x + 0.8, cz = L.z - 1;
      const caps = [{ ax: L.x - 9, ay: -16, az: L.z + 1, bx: L.x - 9.4, by: 6, bz: L.z + 1, r: 5.6 }, { ax: L.x + 9.5, ay: -16, az: L.z - 2.5, bx: L.x + 9.8, by: 3, bz: L.z - 2.5, r: 4.4 }];
      return { group: group(b.mesh(), ring), solid: shapesSolid(caps, [], []), lightAt: null, tris: b.tris, pickups: [chestAt('os-organ-chest', cx, cz, 160, 'ambergris', 0.3)], ticks: [ring].filter(Boolean) };
    };
    d.boatGround = (x, z) => { const u = x - L.x, v = z - L.z; return ((u + 9) / 6.6) ** 2 + ((v - 1) / 8.4) ** 2 < 1 || ((u - 9.5) / 5.2) ** 2 + ((v + 2.5) / 6.4) ** 2 < 1 ? 3 : null; };
    return d;
  }

  // ---- a wooden ship's hull, planked: z along (bow +), y up from the keel, x across. O: { len, beam, deep, gone(t, g, s), cols, inner }
  function shipHull(q, O, rng) {
    const w = (t) => O.beam * Math.pow(Math.max(0, Math.sin(Math.PI * clamp(0.13 + 0.87 * t, 0, 1))), 0.55) * (t > 0.86 ? 1 - 0.35 * ((t - 0.86) / 0.14) : 1) + 0.05, top = (t) => O.deep * (0.94 + 0.42 * (t - 0.42) ** 2 * (t > 0.42 ? 1.7 : 2.4)), keel = (t) => 0.9 * sstep(0.86, 1, t);
    const pt = (t, g, s) => new V3(s * w(t) * Math.pow(Math.sin(Math.min(1, g * 1.25 + 0.03) * Math.PI / 2), 0.7) * (g > 0.8 ? 1 - 0.35 * (g - 0.8) : 1), mix(keel(t), top(t), g), (t - 0.5) * O.len + 1.6 * g * sstep(0.8, 1, t) - 0.9 * (1 - g) * sstep(0.2, 0, t) * -1);
    const N = O.n || 22, K = O.k || 10;
    for (let i = 0; i < N; i++) for (let j = 0; j < K; j++) for (const s of [1, -1]) {
      const ta = i / N, tb = (i + 1) / N; if (O.gone && O.gone(ta, (j + 0.5) / K, s)) continue; const v = [pt(ta, j / K, s), pt(tb, j / K, s), pt(tb, (j + 1) / K, s), pt(ta, (j + 1) / K, s)], n = new V3().subVectors(v[2], v[0]).cross(new V3().subVectors(v[3], v[1])).normalize(); if (n.x * s < 0) n.negate();
      const c = P.C(O.cols(ta, (j + 0.5) / K, rng)), base = q.pos.length / 3, ok = new V3().subVectors(v[1], v[0]).cross(new V3().subVectors(v[2], v[0])).dot(n) > 0;
      for (const f of [1, -1]) for (let e = 0; e < 4; e++) { const p = v[e], k = (f > 0 ? 1 : 0.5) * (e > 1 ? 1.05 : 0.9); q.pos.push(p.x - (f < 0 ? s * 0.12 : 0), p.y, p.z); q.nor.push(n.x * f, n.y * f, n.z * f); q.col.push(c.r * k, c.g * k, c.b * k); }
      const t = ok ? [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6] : [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]; for (const e of t) q.idx.push(base + e);
    }
    for (let i = 1; i < N; i++) for (const s of [1, -1]) { const t = i / N; let a = null, bare = false; for (let j = 0; j < K; j++) if (O.gone && (O.gone(t, (j + 0.5) / K, s) || O.gone(t - 1 / N, (j + 0.5) / K, s))) bare = true; if (!bare) continue; const up = O.rib ? O.rib(t, s) : 1; for (let j = 0; j <= 7; j++) { const g = j / 7; if (g > up) break; const p = pt(t, g, s); p.x -= s * 0.12; if (a) rod(q, a.x, a.y, a.z, p.x, p.y, p.z, 0.17, O.ribCol || '#6b5641', P.boxG()); a = p; } }
    { let a = null; for (let i = 0; i <= 8; i++) { const p = new V3(0, keel(i / 8) - 0.1, (i / 8 - 0.5) * O.len); if (a) rod(q, a.x, a.y, a.z, p.x, p.y, p.z, 0.26, '#3f3a2e', P.boxG()); a = p; } const s0 = pt(1, 0.02, 1), s1 = pt(1, 1, 1); rod(q, 0, s0.y, s0.z, 0, s1.y + 0.7, s1.z + 0.3, O.stem || 0.24, O.stemCol || '#5a4836', P.boxG()); }
    for (let j = 0; j < K; j++) { const g = (j + 0.5) / K, a = pt(0, j / K, 1), c = pt(0, (j + 1) / K, 1); if (O.gone && O.gone(0, g, 1) && O.gone(0, g, -1)) continue; q.add(P.boxG(), 0, (a.y + c.y) / 2, (a.z + c.z) / 2, { sx: a.x + c.x, sy: (c.y - a.y) * 1.02, sz: 0.14, color: O.cols(0, g, rng), jitter: 0.06 }); }   // her transom
    return { w, top, pt };
  }
  const spar = (q, a, b, r0, r1, c) => tube(q, [a, a.map((v, i) => mix(v, b[i], 0.5)), b], (t) => [mix(r0, r1, t), mix(r0, r1, t)], 7, c, [0, 0.2, 1]);
  /** a torn sail between points along a yard and the free edge below it: [[x, y, z] ...] top edge, drop at each */
  function rags(list, M) {
    const pos = [], col = [], sw = [], idx = [], nor = [], v = new V3(), f = via(M);
    for (const { a, b, drops, c } of list) { const n = drops.length, base = pos.length / 3; for (let i = 0; i < n; i++) for (const e of [0, 0.5, 1]) { const u = i / (n - 1); v.copy(f(mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u))); v.y -= drops[i] * e; v.x += Math.sin(i * 2.1) * 0.35 * e; v.z += Math.cos(i * 1.3) * 0.35 * e; pos.push(v.x, v.y, v.z); nor.push(0.6, 0.35, 0.7); const k = P.C(c || '#cfc4a8'), q = 1 - 0.16 * e - 0.07 * (i % 2); col.push(k.r * q, k.g * q, k.b * q); sw.push(e * Math.min(1, drops[i] * 0.4)); }
      for (let i = 0; i + 1 < n; i++) for (const e of [0, 1]) { const o = base + i * 3 + e; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('aSway', new THREE.Float32BufferAttribute(sw, 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, ragMaterial()); m.name = 'opensea-rags'; return m;
  }

  // ================================================================ three mast tops: a whole ship stands on her keel below
  function masts(L) {
    const yaw = -0.5, KEEL = -20.6, M = pose(L.x, KEEL, L.z, yaw, 0.03, 0.06), at = via(M), d = { L, R: 46, yMin: -24, yMax: 16 };
    const MA = [{ z: 11, h: 31.5 }, { z: -1, h: 34 }, { z: -12.5, h: 28 }], DECK = 7.2, WAT = -KEEL - 1.5;   // heights above her keel; the sea is at about 20.6
    const YARD = [[0, 24.6, 5.2, 0.1], [0, 29.4, 3.8, -0.12], [1, 26, 5.6, 0.05], [1, 31.2, 4, 0.16], [2, 24.2, 4.4, -0.2]];
    const dressed = (k) => { const y = YARD[k], m = MA[y[0]], c = Math.cos(y[3]), s = Math.sin(y[3]); return [[-y[2] * c, y[1] - y[2] * s * 0.6, m.z + 0.3], [y[2] * c, y[1] + y[2] * s * 0.6, m.z + 0.3]]; };
    d.far = function* (ctx) {
      const q = new P.Batch(), b = new P.Batch(), rng = mulberry(842);
      for (const m of MA) { spar(q, [0, WAT, m.z], [0, m.h, m.z - 0.5], 0.3, 0.12, '#8d7a5e'); q.add(P.cylG(), 0, 22.6 + (m.z === -1 ? 0.8 : 0), m.z - 0.1, { sx: 2.2, sy: 0.2, sz: 2.2, color: '#6b5641' }); for (let k = 0; k < 7; k++) { const a = k / 7 * TAU; rod(q, Math.sin(a) * 1, 22.6, m.z + Math.cos(a), Math.sin(a) * 1.15, 23.7, m.z + Math.cos(a) * 1.15, 0.05, '#7d684c', P.boxG()); } }
      if (ctx.clock.over()) yield;
      YARD.forEach((y, k) => { const [a, c] = dressed(k); spar(q, a, c, 0.14, 0.09, k % 2 ? '#9a8566' : '#85704f'); });
      for (const m of MA) for (const s of [1, -1]) for (const e of [-0.9, 0, 0.9]) rod(q, s * 2.6, WAT - 1, m.z + e, s * 0.12, m.h - 5, m.z - 0.3, 0.035, '#3c362c', CONE3);   // shrouds, with rungs between them
      for (const m of MA) for (const s of [1, -1]) for (let y = WAT + 1; y < 25; y += 1.1) { const u = (y - WAT + 1) / (m.h - 4 - WAT), x = mix(2.6, 0.12, u); rod(q, s * x, y, m.z - 0.9 * (1 - u), s * x, y, m.z + 0.9 * (1 - u), 0.028, '#4a4236', CONE3); }
      for (const [i, j] of [[0, 1], [1, 2]]) rod(q, 0, MA[i].h - 2, MA[i].z, 0, MA[j].h - 7, MA[j].z, 0.03, '#3c362c', CONE3);
      if (ctx.clock.over()) yield;
      bake(b, q, M);
      for (const [k, u] of [[0, 0.2], [1, 0.8], [2, 0.3], [2, 0.42], [3, 0.9], [4, 0.6]]) { const [a, c] = dressed(k), p = at(mix(a[0], c[0], u), mix(a[1], c[1], u) + 0.12, a[2]); perchedBird(b, p.x, p.y, p.z, rng() * 6, 1.05, '#4a4a4c'); }
      const g = far(b, 2400); const line = (k, u0, u1, dr) => { const [a, c] = dressed(k); return { a: a.map((v, i) => mix(v, c[i], u0)), b: a.map((v, i) => mix(v, c[i], u1)), drops: dr }; };
      g.add(rags([line(1, 0.05, 0.45, [2.2, 3.1, 1.2, 2.4, 0.4]), line(2, 0.5, 0.95, [0.5, 2.6, 3.4, 1.5, 2.9, 0.8]), line(3, 0.1, 0.5, [1.4, 2.6, 0.7, 1.9]), line(4, 0.55, 0.95, [0.6, 1.9, 2.4, 1.1])], M)); return g;
    };
    d.build = function* (ctx) {
      const q = new P.Batch(), b = new P.Batch(), rng = mulberry(843), G = env.G;
      const H = shipHull(q, { len: 38, beam: 4.7, deep: 7.6, n: 24, k: 10, cols: (t, g) => (g > 0.9 ? '#7d684c' : g > 0.72 && g < 0.82 ? '#b0a483' : ['#5f5a43', '#54533f', '#6a6148', '#4f523f'][(Math.floor(t * 4 + Math.floor(g * 10) * 0.37) + Math.floor(g * 10) * 3) % 4]) }, rng); if (ctx.clock.over()) yield; if (ctx.clock.over()) yield;
      for (let z = -17; z < 17.5; z += 0.62) { const t = z / 38 + 0.5; if ((z > 3.4 && z < 7.2) || (z > -8.4 && z < -5)) { for (const s of [1, -1]) q.add(P.boxG(), s * (H.w(t) + 1.5) / 2, DECK, z, { sx: H.w(t) - 1.7, sy: 0.12, sz: 0.58, color: '#7d7258', jitter: 0.12 }); continue; } if (rng() < 0.05) continue; q.add(P.boxG(), 0, DECK, z, { sx: H.w(t) * 2 - 0.3, sy: 0.12, sz: 0.58, color: rng() < 0.5 ? '#7d7258' : '#8a7f62', jitter: 0.12 }); }
      if (ctx.clock.over()) yield;
      for (const [z0, z1] of [[3.4, 7.2], [-8.4, -5]]) for (const s of [1, -1]) { q.add(P.boxG(), s * 1.55, DECK + 0.35, (z0 + z1) / 2, { sx: 0.16, sy: 0.7, sz: z1 - z0, color: '#6b5a40' }); q.add(P.boxG(), 0, DECK + 0.35, s > 0 ? z0 : z1, { sx: 3.2, sy: 0.7, sz: 0.16, color: '#6b5a40' }); }
      q.add(P.boxG(), 0, DECK + 1.1, -15, { sx: 5.2, sy: 2.1, sz: 4.4, color: '#8d8262', jitter: 0.1 }); q.add(P.boxG(), 0, DECK + 2.25, -15, { sx: 5.7, sy: 0.2, sz: 4.9, color: '#5f5a43' }); for (const x of [-1.6, 0, 1.6]) q.add(P.boxG(), x, DECK + 1.2, -12.76, { sx: 0.8, sy: x ? 0.7 : 1.7, sz: 0.1, color: '#1f2624' });
      { const c = []; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; rod(q, 0, DECK + 3.3, -16.6, Math.sin(a) * 0.95, DECK + 3.3 + Math.cos(a) * 0.95, -16.6, 0.05, '#8a7048', P.boxG()); const e = (k + 1) / 10 * TAU; rod(q, Math.sin(a) * 0.72, DECK + 3.3 + Math.cos(a) * 0.72, -16.6, Math.sin(e) * 0.72, DECK + 3.3 + Math.cos(e) * 0.72, -16.6, 0.07, '#8a7048', P.boxG()); } }   // her wheel
      q.add(P.boxG(), 0, DECK + 1, 11.8, { sx: 1.6, sy: 0.4, sz: 0.6, color: '#5a4836' }); q.add(P.cylG(), 0, DECK + 0.7, 14, { rz: Math.PI / 2, sx: 0.8, sy: 2.4, sz: 0.8, color: '#5a4836' });
      for (const m of MA) spar(q, [0, DECK, m.z], [0, WAT, m.z], 0.36, 0.3, '#6a6148'); spar(q, [0, DECK + 1.2, 17.4], [0, DECK + 4.4, 26.5], 0.32, 0.14, '#6a6148');
      for (let k = 0; k < 60; k++) { const s = rng() < 0.5 ? 1 : -1, p = H.pt(rng(), 0.25 + rng() * 0.75, s), z = 0.3 + rng() * 0.6; q.add(ICO, p.x + s * 0.1, p.y, p.z, { sx: z, sy: z * 0.7, sz: z, color: ['#c9707a', '#d99a58', '#8f72b4', '#6aa48e', '#d8c878'][k % 5], jitter: 0.12 }); }   // grown over
      bake(b, q, M); if (ctx.clock.over()) yield;
      for (let k = 0; k < 30; k++) { const a = rng() * TAU, r = 10 + rng() * 24, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r; boulderCoral(b, x, G(x, z), z, 0.4 + rng() * 0.8, rng, ['#b98a5e', '#8f72b4', '#c9b56a'][k % 3], '#4a4a3e'); }
      { const p = via(pose(L.x, 0, L.z, yaw))(8, 0, 15); P.anchor(b, p.x, G(p.x, p.z), p.z, 1.1, 1.5); }
      const boxes = [{ x: at(0, 3.6, 0).x, y: KEEL + 3.6, z: at(0, 3.6, 0).z, hx: 3.9, hy: 3.7, hz: 17, ry: yaw }, { ...at(0, DECK + 1.1, -15), hx: 2.6, hy: 1.2, hz: 2.2, ry: yaw }], caps = MA.map((m) => { const a = at(0, DECK, m.z), c = at(0, m.h, m.z - 0.5); return { ax: a.x, ay: a.y, az: a.z, bx: c.x, by: c.y, bz: c.z, r: 0.32 }; });
      const ring = washes(MA.map((m) => { const p = at(0, 20.6, m.z); return [p.x, p.z, 0.75]; }), 0.35, 0.5), c0 = at(1.6, DECK + 0.1, -10.6);
      const chest = { id: 'os-masts-chest', x: c0.x, y: c0.y + 0.4, z: c0.z, kind: 'chest', amount: 220, loot: 'compass', label: 'open the chest', draw: (e) => P.chest(e, c0.x, c0.y, c0.z, yaw, 1.1) };
      return { group: group(b.mesh(), ring), solid: shapesSolid(caps, [], boxes), lightAt: null, tris: b.tris, pickups: [chest], ticks: [ring].filter(Boolean) };
    };
    const ax = MA.map((m) => at(0, 20.6, m.z));
    d.boatGround = (x, z) => { for (const p of ax) if (Math.abs(x - p.x) < 1.3 && Math.abs(z - p.z) < 1.3) return 3; return null; };
    return d;
  }

  // ================================================================ the old light vessel, still at her mooring, her lamp still burning
  function lightship(L) {
    const d = { L, R: 60, yMin: -70, yMax: 18, moving: true }, S = { x: L.x, z: L.z, yaw: 0.6, y: 0, pit: 0, rol: 0 };
    d.solid = (x, y, z) => { const c = Math.cos(S.yaw), s = Math.sin(S.yaw), dx = x - S.x, dz = z - S.z, u = dx * c - dz * s, v = dx * s + dz * c; return Math.min(sdBox(u, y, v, 0, S.y + 0.3, 0, 2.5, 1.5, 10.2), sdBox(u, y, v, 0, S.y + 2.6, -3.5, 1.7, 1.2, 2.6)); };
    const move = (t) => { const o = env.ocean, h = (x, z) => (o ? o.heightAt(x, z, t) : 0); S.yaw = 0.6 + 0.3 * Math.sin(t * 0.013) + 0.05 * Math.sin(t * 0.11); S.x = L.x + 5 * Math.sin(t * 0.017); S.z = L.z + 4 * Math.cos(t * 0.021); const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), a = h(S.x + fx * 7, S.z + fz * 7), b = h(S.x - fx * 7, S.z - fz * 7), p = h(S.x + fz * 2.4, S.z - fx * 2.4), q = h(S.x - fz * 2.4, S.z + fx * 2.4); S.y = (a + b + p + q) / 4 * 0.85; S.pit = -Math.atan((a - b) / 14) * 0.8; S.rol = Math.atan((p - q) / 4.8) * 0.8 + 0.03 * Math.sin(t * 0.8); };
    d.far = function* (ctx) {
      const q = new P.Batch(), rng = mulberry(851), RED = ['#a8392c', '#9c3327', '#b0483a', '#8f3a2c'];
      const H = shipHull(q, { len: 21, beam: 2.7, deep: 4.2, n: 20, k: 9, stem: 0.15, stemCol: '#7a2f25', cols: (t, g) => (g < 0.36 ? '#3f4636' : g < 0.44 ? '#5a5040' : g > 0.93 ? '#e6dcc4' : g > 0.62 && g < 0.8 && ((t > 0.3 && t < 0.66)) ? '#e6dcc4' : RED[(Math.floor(t * 5 + g * 23) + Math.floor(g * 9) * 2) % 4]) }, rng), D = 3.35; if (ctx.clock.over()) yield;   // keel at 0; she floats at 1.7
      for (let z = -9.6; z < 9.8; z += 0.9) { const t = z / 21 + 0.5; q.add(P.boxG(), 0, D, z, { sx: Math.max(0.3, H.w(t) * 2 - 0.25), sy: 0.1, sz: 0.88, color: rng() < 0.5 ? '#94805c' : '#83714f', jitter: 0.1 }); }
      for (let k = 0; k < 40; k++) { const s = rng() < 0.5 ? 1 : -1, p = H.pt(rng() * 0.96, 0.45 + rng() * 0.4, s), h = 0.3 + rng() * 0.9; q.add(P.boxG(), p.x + s * 0.02, p.y - h / 2, p.z, { sx: 0.06, sy: h, sz: 0.1 + rng() * 0.2, color: '#8a5030', jitter: 0.15 }); }   // rust weeping down her sides
      // the deckhouse, its galley pipe, skylight, the windlass, rails with a lifebuoy
      q.add(P.boxG(), 0, D + 1.05, -4, { sx: 3.1, sy: 2, sz: 4.6, color: '#e6dcc4', jitter: 0.05 }); q.add(P.boxG(), 0, D + 2.12, -4, { sx: 3.5, sy: 0.16, sz: 5, color: '#8f3a2c' }); for (const s of [1, -1]) for (const z of [-5.4, -4, -2.6]) q.add(P.boxG(), s * 1.56, D + 1.3, z, { sx: 0.06, sy: 0.6, sz: 0.7, color: '#2b3a40' }); q.add(P.boxG(), 0.5, D + 0.95, -1.68, { sx: 0.8, sy: 1.7, sz: 0.08, color: '#5a3d27' });
      rod(q, -1, D + 2.1, -5.4, -1, D + 3.5, -5.4, 0.12, '#3a3f42'); q.add(P.coneG(), -1, D + 3.6, -5.4, { sx: 0.5, sy: 0.3, sz: 0.5, color: '#3a3f42' }); q.add(P.boxG(), 0, D + 0.35, 5, { sx: 1.4, sy: 0.7, sz: 1.6, color: '#7a5a3c' }); q.add(P.cylG(), 0, D + 0.55, 7.6, { rz: Math.PI / 2, sx: 0.7, sy: 1.8, sz: 0.7, color: '#4d3a32' });
      for (const s of [1, -1]) { let a = null; for (let i = 0; i <= 13; i++) { const t = 0.06 + i / 13 * 0.9, p = H.pt(t, 1, s), e = [p.x, H.top(t) + 0.75, p.z]; rod(q, p.x, H.top(t) - 0.05, p.z, ...e, 0.035, '#d8ceb4', P.boxG()); if (a) { rod(q, ...a, ...e, 0.035, '#e6dcc4', P.boxG()); } a = e; } }
      for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, e = (k + 1) / 10 * TAU; rod(q, 1.72, D + 1.1 + Math.sin(a) * 0.38, -3.3 + Math.cos(a) * 0.38, 1.72, D + 1.1 + Math.sin(e) * 0.38, -3.3 + Math.cos(e) * 0.38, 0.09, k % 5 < 2 ? '#a8392c' : '#efe8d6'); }
      if (ctx.clock.over()) yield;
      // the light tower amidships: a lattice of iron with a gallery and the lamp room on it
      { const TH = 8.8, leg = (k, u) => { const a = k * TAU / 4 + 0.785, r = mix(1.7, 0.72, u); return [Math.sin(a) * r, D + u * TH, 1.6 + Math.cos(a) * r]; };
        for (let k = 0; k < 4; k++) { rod(q, ...leg(k, 0), ...leg(k, 1), 0.09, '#8f3a2c'); for (let j = 0; j < 4; j++) { const u = j / 4, e = (j + 1) / 4; rod(q, ...leg(k, u), ...leg(k + 1, e), 0.045, '#7a3327', P.boxG()); rod(q, ...leg(k + 1, u), ...leg(k, e), 0.045, '#7a3327', P.boxG()); rod(q, ...leg(k, e), ...leg(k + 1, e), 0.055, '#8f3a2c', P.boxG()); } }
        const y = D + TH; q.add(P.cylG(), 0, y + 0.08, 1.6, { sx: 3, sy: 0.16, sz: 3, color: '#4a3c34' }); for (let k = 0; k < 10; k++) { const a = k / 10 * TAU, e = (k + 1) / 10 * TAU, p = (w, h) => [Math.sin(w) * 1.42, y + h, 1.6 + Math.cos(w) * 1.42]; rod(q, ...p(a, 0.1), ...p(a, 0.95), 0.035, '#8f3a2c', P.boxG()); rod(q, ...p(a, 0.95), ...p(e, 0.95), 0.035, '#a8392c', P.boxG()); }
        q.add(P.cylG(), 0, y + 0.45, 1.6, { sx: 1.7, sy: 0.7, sz: 1.7, color: '#e6dcc4' }); q.add(P.cylG(), 0, y + 1.35, 1.6, { sx: 1.3, sy: 1.1, sz: 1.3, color: '#ffe2a0', jitter: 0 }); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; rod(q, Math.sin(a) * 0.74, y + 0.8, 1.6 + Math.cos(a) * 0.74, Math.sin(a) * 0.74, y + 1.95, 1.6 + Math.cos(a) * 0.74, 0.045, '#4a3c34', P.boxG()); }
        q.add(P.coneG(), 0, y + 2.35, 1.6, { sx: 2.1, sy: 0.85, sz: 2.1, color: '#8f3a2c' }); q.add(P.sphG(), 0, y + 2.85, 1.6, { sx: 0.3, sy: 0.3, sz: 0.3, color: '#b98f3c' }); d.lampY = y + 1.35 - 1.7; }
      rod(q, 0, D, -8.2, 0, D + 6, -8.6, 0.1, '#8a6238'); rod(q, 0, D + 5.8, -8.6, 0, D + 8.9, 1.2, 0.02, '#332c28', CONE3);
      for (const [x, y, z] of [[0, D + 2.2, -5.2], [0.6, D + 2.2, -2.4], [0, D + 6, -8.6]]) perchedBird(q, x, y, z, rng() * 6, 1, '#8d9296');
      const g = new THREE.Group(), m = q.mesh(); m.position.y = -1.7; m.matrixAutoUpdate = true; g.add(m);
      const lamps = lampPoints([{ x: 0, y: d.lampY, z: 1.6, size: 13, color: '#ffc46a', flash: 6 }, { x: 0, y: d.lampY, z: 1.6, size: 3, color: '#ff9a3c' }]); g.add(lamps); g.rotation.order = 'YXZ';
      g.userData.farR = 3600; g.userData.always = true; g.userData.tick = (t) => { move(t); g.position.set(S.x, S.y, S.z); g.rotation.set(S.pit, S.yaw, S.rol); lamps.userData.tick(t); }; g.userData.tick(env.time()); return g;
    };
    d.build = function* (ctx) {
      const b = new P.Batch(), rng = mulberry(852), G = env.G, ax = L.x + 16, az = L.z + 30, gy = G(ax, az), bow = [L.x + 5, -1.5, L.z + 9];
      let p = bow; for (let k = 1; k <= 9; k++) { const t = k / 9, q = [mix(bow[0], ax, t), mix(bow[1], gy + 0.4, Math.pow(t, 0.72)), mix(bow[2], az, t)]; P.chain(b, ...p, ...q, 0.62, '#4a3c35'); p = q; if (k % 3 === 0 && ctx.clock.over()) yield; }
      b.add(P.cylG(), ax, gy + 0.3, az, { rx: 0.3, sx: 3.4, sy: 1, sz: 3.4, color: '#5a4a3e' }); rubble(b, env, ax, az, 7, 14, 1, rng, ['#6f7468', '#5f655c']);
      let bt = 4; const ring = foamRibbon([{ pts: Array.from({ length: 26 }, (_, i) => { const a = i / 26 * TAU; return [Math.sin(a) * 3, Math.cos(a) * 10.8]; }), closed: true }], 0.5, 0.1, 0.5);
      
      // everything here rides with her, so what is found aboard is drawn in her frame; the chain is held still inside it
      const g = new THREE.Group(), still = b.mesh(), lp = { x: 2.55, y: 1.86, z: 0.6 }; g.rotation.order = 'YXZ'; g.add(still); if (ring) g.add(ring);
      const pk = { id: 'os-lightship-compass', x: S.x, y: 1, z: S.z, reach: 3.6, kind: 'loot', loot: 'compass', label: 'take the brass compass', local: lp, draw: (q) => P.compassProp(q, lp.x, lp.y, lp.z, 0.5) };
      const tick = (dt) => { g.position.set(S.x, S.y, S.z); g.rotation.set(S.pit, S.yaw, S.rol); g.updateMatrix(); still.matrix.copy(g.matrix).invert(); still.matrixWorldNeedsUpdate = true; const c = Math.cos(S.yaw), s = Math.sin(S.yaw); pk.x = S.x + lp.x * c + lp.z * s; pk.z = S.z - lp.x * s + lp.z * c; pk.y = S.y + lp.y; if ((bt -= dt) <= 0) { bt = 11 + rng() * 9; env.bell(S.x, S.z, 0.5); } };
      tick(0); return { group: g, solid: d.solid, lightAt: null, tris: b.tris, pickups: [pk], tick, ticks: [ring].filter(Boolean) };
    };
    d.pose = () => S;   // (she swings on her chain: landmarks.js asks where she is, as it does for the raft)
    d.boatGround = (x, z) => { const dx = x - S.x, dz = z - S.z; if (Math.abs(dx) > 13 || Math.abs(dz) > 13) return null; const c = Math.cos(S.yaw), s = Math.sin(S.yaw), u = dx * c - dz * s, v = dx * s + dz * c; return Math.abs(u) < 3.2 * Math.sqrt(Math.max(0, 1 - (v / 11.8) ** 2)) + 0.3 && Math.abs(v) < 11.6 ? 3 : null; };
    return d;
  }

  // ================================================================ the drowned temple of the Tavari: a floor of pale stone just awash
  function temple(L) {
    const yaw = 0.35, cy = Math.cos(yaw), sy = Math.sin(yaw), W = (u, v) => ({ x: L.x + u * cy + v * sy, z: L.z - u * sy + v * cy }), d = { L, R: 48, yMin: -12, yMax: 14 }, FL = -0.42, HU = 14, HV = 10;
    const PALE = ['#e2d8bd', '#d6cbae', '#cabf9f', '#ddd0b0'], WET = ['#a9ab8a', '#9aa184', '#b4b092'];
    const COLS = []; { const rng = mulberry(861); for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { if (i > 0 && i < 5 && j > 0 && j < 3) continue; const u = -12.5 + i * 5, v = -8.5 + j * 5.67, whole = (j === 0 && i < 4) || (i === 0 && j < 3); COLS.push({ u, v, i, j, h: whole ? 7.2 : rng() < 0.3 ? 0.9 : 1.6 + rng() * 4, whole }); } }
    const shaft = (b, x, z, h, whole, rng) => { const r = 0.72, n = Math.max(1, Math.round(h / 1.45)); b.add(P.boxG(), x, FL + 0.25, z, { ry: yaw, sx: 2, sy: 0.5, sz: 2, color: PALE[1] }); for (let k = 0; k < n; k++) { const y = FL + 0.5 + (k + 0.5) * h / n, w = r * 2 * (1 - 0.035 * k), o = (rng() - 0.5) * 0.09; b.add(P.cylG(), x + o, y, z + o, { ry: rng() * 3, sx: w, sy: h / n - 0.035, sz: w, color: y < 0.7 ? WET[k % 3] : PALE[(rng() * 4) | 0], jitter: 0.09 }); }
      if (whole) { b.add(P.cylG(), x, FL + 0.7 + h, z, { sx: 1.9, sy: 0.4, sz: 1.9, color: PALE[0] }); b.add(P.boxG(), x, FL + 1.05 + h, z, { ry: yaw, sx: 2.1, sy: 0.34, sz: 2.1, color: PALE[3] }); } else b.add(BLOCKS[1], x, FL + 0.55 + h, z, { ry: rng() * 5, rx: 0.3, sx: 1.3, sy: 0.6, sz: 1.3, color: PALE[2] }); };
    d.far = function* (ctx) {
      const b = new P.Batch(), rng = mulberry(862); for (const c of COLS) { const p = W(c.u, c.v); shaft(b, p.x, p.z, c.h, c.whole, rng); if (ctx.clock.over()) yield; }
      const beam = (a, c, y, h = 0.95, w = 1.5, col = PALE[0]) => { const p = W(...a), q = W(...c), l = Math.hypot(q.x - p.x, q.z - p.z); b.add(P.boxG(), (p.x + q.x) / 2, y, (p.z + q.z) / 2, { ry: Math.atan2(q.x - p.x, q.z - p.z), sx: w, sy: h, sz: l - 0.06, color: col, jitter: 0.07 }); };
      const y = FL + 7.2 + 1.7; for (let i = 0; i < 3; i++) { const v = -8.5, u = -12.5 + i * 5; beam([u - (i ? 0 : 0.9), v], [u + 5, v], y); beam([u - (i ? 0 : 1.1), v], [u + 5, v], y + 0.68, 0.36, 1.9, PALE[3]); for (let k = 0; k < 3; k++) { const p = W(u + 0.9 + k * 1.6, v - 0.8); b.add(k % 2 ? P.cylG() : P.boxG(), p.x, y, p.z, k % 2 ? { ry: yaw, rx: Math.PI / 2, order: 'YXZ', sx: 0.7, sy: 0.16, sz: 0.7, color: '#b9ac8a' } : { ry: yaw, sx: 0.5, sy: 0.7, sz: 0.12, color: '#c2b594' }); } }   // the turning knot and the bar, carved along it
      beam([-12.5, -8.5], [-12.5, -2.8], y); beam([-12.5, -2.8], [-12.5, 2.9], y - 0.02); { const a = W(1.2, -8.5), g = W(3.4, -8.5); rod(b, a.x, y + 0.2, a.z, g.x, FL + 6.4, g.z, 0.5, PALE[2], P.boxG()); }
      // the doorway at the head of the steps, a sun cut in its lintel
      for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const p = W(s * 2, 10.4); b.add(P.boxG(), p.x, FL + 0.7 + k * 1.25, p.z, { ry: yaw + (rng() - 0.5) * 0.05, sx: 1.25 - k * 0.05, sy: 1.22, sz: 1.3, color: k ? PALE[k] : WET[1], jitter: 0.08 }); } { const p = W(0, 10.4); b.add(P.boxG(), p.x, FL + 5.55, p.z, { ry: yaw, sx: 6, sy: 1.1, sz: 1.5, color: PALE[0] }); for (const s of [-1, 1]) { const q = W(0, 10.4 + s * 0.78); b.add(P.cylG(), q.x, FL + 5.6, q.z, { ry: yaw, rx: Math.PI / 2, order: 'YXZ', sx: 0.95, sy: 0.12, sz: 0.95, color: '#c9983e' }); } }
      { const p = W(-12.5, -8.5); perchedBird(b, p.x, y + 0.9, p.z, 1, 1, '#4a4a4c'); const q = W(-3, -8.5); perchedBird(b, q.x, y + 0.86, q.z, 2.4, 1, '#4a4a4c'); }
      return far(b, 2000);
    };
    const glow = [];
    d.build = function* (ctx) {
      const b = new P.Batch(), g2 = new P.Batch(), rng = mulberry(863), G = env.G; glow.length = 0;
      // the floor, slab by slab, and three wide steps down to the sand all round it
      for (let u = -HU; u < HU; u += 2) for (let v = -HV; v < HV; v += 2) { const mid = Math.hypot(u + 1, v + 1) < 2.6; if (mid || rng() < 0.05) continue; const p = W(u + 1, v + 1); b.add(P.boxG(), p.x, FL - 0.3 + (rng() - 0.5) * 0.12, p.z, { ry: yaw + (rng() - 0.5) * 0.02, rx: (rng() - 0.5) * 0.03, sx: 1.96, sy: 0.6, sz: 1.96, color: rng() < 0.7 ? WET[(rng() * 3) | 0] : PALE[2], jitter: 0.08 }); }
      if (ctx.clock.over()) yield;
      for (let s = 0; s < 4; s++) { const o = s * 1.15, y = FL - 0.75 - s * 0.95, a = HU + 0.5 + o, c = HV + 0.5 + o; for (let u = -a; u < a; u += 2.3) for (const e of [-1, 1]) { const p = W(u + 1.15, e * c); if (G(p.x, p.z) < y + 0.7) b.add(P.boxG(), p.x, y, p.z, { ry: yaw, sx: 2.26, sy: 0.95, sz: 1.5, color: WET[(rng() * 3) | 0], jitter: 0.1 }); } for (let v = -c; v < c; v += 2.3) for (const e of [-1, 1]) { const p = W(e * a, v + 1.15); if (G(p.x, p.z) < y + 0.7) b.add(P.boxG(), p.x, y, p.z, { ry: yaw, sx: 1.5, sy: 0.95, sz: 2.26, color: WET[(rng() * 3) | 0], jitter: 0.1 }); } if (ctx.clock.over()) yield; }
      b.add(P.boxG(), L.x, FL - 2.6, L.z, { ry: yaw, sx: HU * 2, sy: 4, sz: HV * 2, color: '#8f9478' });
      // the round basin in the middle, and in it the stone that shines after dark
      for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, p = W(Math.sin(a) * 2.8, Math.cos(a) * 2.8); b.add(P.boxG(), p.x, FL + 0.18, p.z, { ry: yaw + a, sx: 1.3, sy: 0.75, sz: 0.7, color: PALE[k % 4], jitter: 0.07 }); } b.add(P.cylG(), L.x, FL - 0.2, L.z, { sx: 5, sy: 0.3, sz: 5, color: '#6d8f86' }); g2.add(P.cylG(), L.x, FL + 0.35, L.z, { sx: 1.5, sy: 1.5, sz: 1.5, color: '#7fb0a4' }); g2.add(kit.OCT, L.x, FL + 1.55, L.z, { sx: 1, sy: 1.7, sz: 1, color: '#a8d8ca' });
      // fallen drums down the steps and out over the sand; corals on everything that has lain still
      for (let k = 0; k < 6; k++) { const s = k % 2 ? 1 : -1, p = W(-8 + k * 4, s * (15 + rng() * 5)), a = yaw + rng() * 1.2; P.column(b, p.x, G(p.x, p.z) - 0.1, p.z, a, 0.7, 4 + rng() * 4, { fallen: true, color: WET[k % 3] }); }
      for (let k = 0; k < 90; k++) { const a = rng() * TAU, r = 19 + rng() * 26, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = G(x, z), s = 0.5 + rng() * 0.9, c = ['#e08268', '#a875d8', '#e8a24e', '#d878a8', '#7fc2a8', '#e8d468'][(rng() * 6) | 0]; if (g > -1.2) continue; const q = k % 4; if (q === 0) boulderCoral(b, x, g, z, s, rng, c, '#5a5a48'); else if (q === 1) branchCoral(b, x, g, z, s, rng, c, '#6a5a50', '#f4e4d0'); else if (q === 2) plateCoral(b, x, g, z, s, rng, c, '#5a5a48'); else tubeSponge(b, x, g, z, s, rng, c, '#5a4a58'); if ((k & 15) === 15 && ctx.clock.over()) yield; }
      for (let k = 0; k < 70; k++) { const e = rng() * TAU, r = 16 + rng() * 9, p = W(Math.sin(e) * r * 1.05, Math.cos(e) * r * 0.8); glow.push(p.x, Math.max(G(p.x, p.z), -3.4 - rng()) + 0.3, p.z); } for (let k = 0; k < 12; k++) { const a = k / 12 * TAU; glow.push(L.x + Math.sin(a) * 2, FL + 0.5, L.z + Math.cos(a) * 2); }
      const gl = P.glowPoints(glow, '#58f0d8', 0.55, 1), gm = g2.mesh(), t0 = gl.userData.tick; let last = -1;
      gl.userData.tick = (t) => { t0(t); const n = SHARED.night.value; gl.visible = n > 0.05; gl.material.uniforms.uSize.value = 0.55 * n; if (Math.abs(n - last) > 0.03) { last = n; kit.setGlow(gm, n * 1.1); } };
      const sw = washes([[L.x, L.z, [HU + 0.6, HV + 0.6, yaw]]], 1.1, 0.42), cp = W(-10.2, -5.6), cc = W(7, 16.5);
      const caps = COLS.map((c) => { const p = W(c.u, c.v); return { ax: p.x, ay: FL, az: p.z, bx: p.x, by: FL + c.h, bz: p.z, r: 0.78 }; });
      return { group: group(b.mesh(), gm, gl, sw), solid: shapesSolid(caps, [], [{ x: L.x, y: FL - 2.5, z: L.z, hx: HU, hy: 2.5, hz: HV, ry: yaw }]), lightAt: null, tris: b.tris, pickups: [{ id: 'os-temple-chest', x: cp.x, y: FL + 0.4, z: cp.z, kind: 'chest', amount: 150, loot: 'blackpearl', label: 'open the chest', draw: (q) => P.chest(q, cp.x, FL, cp.z, yaw + 0.5, 1.1) }, coinsAt('os-temple-coins', cc.x, cc.z, 60)], ticks: [gl, sw].filter(Boolean) };
    };
    d.boatGround = (x, z) => { const dx = x - L.x, dz = z - L.z, u = dx * cy - dz * sy, v = dx * sy + dz * cy; return Math.abs(u) < HU + 1 && Math.abs(v) < HV + 1.4 ? 0.2 : null; };
    return d;
  }

  // ================================================================ the wreck on the breaking reef
  function wreck(L) {
    const yaw = 0.85, M = pose(L.x, -4.1, L.z, yaw, -0.09, -0.42), at = via(M), d = { L, R: 85, yMin: -14, yMax: 26 }, LEN = 34;
    const gone = (t, g, s) => (s > 0 ? (t > 0.36 && t < 0.62 && g > 0.18 && g < 0.86) || (t > 0.3 && t < 0.36 && g > 0.5 && g < 0.8) || (t > 0.62 && t < 0.7 && g > 0.7) : (t > 0.5 && t < 0.64 && g > 0.66) || (t < 0.1 && g > 0.8));
    const D = 5.7;
    d.far = function* (ctx) {
      const q = new P.Batch(), b = new P.Batch(), rng = mulberry(872), WD = ['#8a7354', '#7b664a', '#97805e', '#6f5c44'];
      const H = shipHull(q, { len: LEN, beam: 4.4, deep: 6.6, n: 22, k: 11, gone, rib: (t, s) => (s > 0 ? 0.8 + 0.2 * Math.sin(t * 40) : 1), ribCol: '#a08a68', cols: (t, g) => (g < 0.3 ? (g < 0.2 ? '#4a4a38' : '#5f5a43') : g > 0.92 ? '#5a4836' : g > 0.74 && g < 0.83 ? '#cfc3a0' : WD[(Math.floor(t * 4 + Math.floor(g * 11) * 0.37) + Math.floor(g * 11) * 3) % 4]) }, rng); if (ctx.clock.over()) yield;
      for (let z = -15; z < 15.5; z += 0.7) { const t = z / LEN + 0.5; if ((z > -3 && z < 1.4) || rng() < 0.12) continue; q.add(P.boxG(), 0, D, z, { sx: H.w(t) * 2 - 0.3, sy: 0.12, sz: 0.62, color: rng() < 0.5 ? '#b0a07c' : '#9a8a68', jitter: 0.1 }); }
      for (let z = -3; z < 1.6; z += 1.1) q.add(P.boxG(), 0, D - 0.1, z, { sx: 8.2, sy: 0.24, sz: 0.24, color: '#6b5641' });
      q.add(P.boxG(), 0, D + 1.2, -12.6, { sx: 5.4, sy: 2.3, sz: 5, color: '#8d7a5a', jitter: 0.08 }); q.add(P.boxG(), 0, D + 2.42, -12.6, { sx: 5.9, sy: 0.16, sz: 5.4, color: '#b0a07c' }); for (const x of [-1.5, 1.5]) q.add(P.boxG(), x, D + 1.3, -10.06, { sx: 0.8, sy: 0.7, sz: 0.1, color: '#2a2622' }); q.add(P.boxG(), 0, D + 1, -10.06, { sx: 0.9, sy: 1.8, sz: 0.1, color: '#2a2622' });
      for (let k = 0; k < 4; k++) q.add(P.boxG(), -1.95 + k * 1.3, D + 0.9, -17.6, { sx: 0.8, sy: 0.8, sz: 0.3, color: '#38424a' });   // her stern windows
      if (ctx.clock.over()) yield;
      // the mainmast leans but holds; the fore is broken off and hangs in its own rigging; the mizzen is a stump
      spar(q, [0, D - 1, 0], [0.4, 24, -2.6], 0.4, 0.16, '#a08a68'); q.add(P.cylG(), 0.2, 15.6, -1.6, { sx: 2.3, sy: 0.22, sz: 2.3, color: '#7d684c' });
      if (ctx.clock.over()) yield;
      const Y1 = [[-6, 12.2, -0.9], [6, 14.4, -0.9]], Y2 = [[-4, 19.2, -2], [4.2, 18, -2]]; spar(q, ...Y1, 0.17, 0.1, '#8a7354'); spar(q, ...Y2, 0.13, 0.08, '#8a7354');
      spar(q, [0, D - 1, 10], [0.1, 12.6, 9.6], 0.38, 0.32, '#a08a68'); for (let k = 0; k < 4; k++) q.add(CONE3, 0.1 + Math.sin(k * 1.6) * 0.2, 13, 9.6 + Math.cos(k * 1.6) * 0.2, { sx: 0.24, sy: 1 + k * 0.2, sz: 0.24, color: '#d0b98c' }); spar(q, [0.3, 12.2, 9.4], [6.4, 1.4, 6], 0.3, 0.14, '#97805e');
      if (ctx.clock.over()) yield;
      spar(q, [0, D - 1, -9.4], [0, 9.6, -9.7], 0.32, 0.26, '#a08a68'); spar(q, [0, D + 1.4, 15.6], [0.3, D + 5.4, 25], 0.34, 0.13, '#97805e');
      for (const s of [1, -1]) for (const e of [-1.2, -0.3, 0.6]) if (!(s > 0 && e < -1)) rod(q, s * 4.1, D + 0.6, e, 0.3, 19, -2, 0.035, '#3c342b', CONE3); for (let y = D + 2; y < 15; y += 1.05) { const u = (y - D - 0.6) / (19 - D - 0.6), x = -mix(4.1, 0.3, u); rod(q, x, y, mix(-1.2, -2, u), x, y, mix(0.6, -2, u), 0.028, '#4a4236', CONE3); }
      if (ctx.clock.over()) yield;
      rod(q, 0.3, D + 5.2, 24.4, 0.4, 20, -2.2, 0.03, '#3c342b', CONE3); rod(q, 0, 9.4, -9.7, 0.4, 22, -2.4, 0.03, '#3c342b', CONE3);
      { let a = null; for (let i = 0; i <= 15; i++) { const t = 0.05 + i / 15 * 0.92; for (const s of [-1]) { const p = H.pt(t, 1, s), e = [p.x, H.top(t) + 0.8, p.z]; if (i % 6 !== 4) rod(q, p.x, H.top(t) - 0.1, p.z, ...e, 0.06, '#7d684c', P.boxG()); if (a && i % 6 !== 4 && i % 6 !== 5) rod(q, ...a, ...e, 0.06, '#8a7354', P.boxG()); a = e; } } }
      if (ctx.clock.over()) yield;
      bake(b, q, M);
      if (ctx.clock.over()) yield;
      for (const [p, y] of [[at(-5.2, 12.5, -0.9), 0], [at(-3, 12.9, -0.9), 1], [at(3.5, 18.3, -2), 2], [at(0.3, D + 5.5, 24.8), 3], [at(-2, D + 2.55, -13), 4]]) perchedBird(b, p.x, p.y, p.z, y * 1.9, 1.1, '#4a4a4c');
      const g = far(b, 3000), ln = (Y, u0, u1, drops) => ({ a: Y[0].map((v, i) => mix(v, Y[1][i], u0)), b: Y[0].map((v, i) => mix(v, Y[1][i], u1)), drops }); g.add(rags([ln(Y1, 0.04, 0.44, [2.4, 4.4, 1.8, 3.6, 0.9]), ln(Y1, 0.6, 0.97, [0.8, 2.6, 3.4, 1.2]), ln(Y2, 0.5, 0.96, [0.7, 2.8, 1.6, 3, 0.8])], M)); return g;
    };
    d.build = function* (ctx) {
      const b = new P.Batch(), rng = mulberry(873), G = env.G, F = via(pose(L.x, 0, L.z, yaw)), caps = [], lines = [];
      // the reef's heads, brown and pocked, some dry; surf round each
      for (const [ox, oz, r, top] of REEF) { const x = L.x + ox, z = L.z + oz; lines.push([x, z, r * 0.62]); for (let k = 0; k < 16; k++) { const a = rng() * TAU, q = r * 0.55 * Math.sqrt(rng()), px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q, g = G(px, pz), s = 1 + rng() * 2.2; b.add(ICO, px, g + s * 0.1, pz, { ry: rng() * 6, sx: s * 1.5, sy: s * 0.8, sz: s * 1.3, color: g > -0.6 ? (k % 3 ? '#8d8068' : '#a89a7e') : '#54553f', jitter: 0.2 }); if (k === 0) caps.push({ ax: x, ay: -5, az: z, bx: x, by: top - 0.5, bz: z, r: r * 0.3 }); } if (ctx.clock.over()) yield; }
      // cargo and ballast out of her side; planks, a boat's ribs, cannon; coral over the older pieces
      for (let k = 0; k < 40; k++) { const p = F(5 + rng() * 14, 0, (rng() - 0.5) * 22), g = G(p.x, p.z), q = k % 4; if (q === 0) b.add(P.cylG(), p.x, g + 0.4, p.z, { ry: rng() * 6, rx: Math.PI / 2, order: 'YXZ', sx: 0.85, sy: 1.2, sz: 0.85, color: '#8a6b48' }); else if (q === 1) b.add(P.boxG(), p.x, g + 0.4, p.z, { ry: rng() * 6, rx: 0.2, sx: 1, sy: 0.9, sz: 1, color: '#9a8058', jitter: 0.12 }); else b.add(P.boxG(), p.x, g + 0.12, p.z, { ry: rng() * 6, rx: (rng() - 0.5) * 0.3, sx: 0.4, sy: 0.12, sz: 2 + rng() * 3, color: '#7b664a', jitter: 0.12 }); }
      for (let k = 0; k < 5; k++) { const p = F(9 + rng() * 9, 0, -10 + k * 5), g = G(p.x, p.z), a = rng() * 6; rod(b, p.x, g + 0.35, p.z, p.x + Math.sin(a) * 2.4, g + 0.3, p.z + Math.cos(a) * 2.4, 0.26, '#3f3a34'); }
      for (let k = 0; k < 110; k++) { const a = rng() * TAU, r = 12 + rng() * 60, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = G(x, z), s = 0.5 + rng() * 1.1, c = ['#e08268', '#a875d8', '#e8a24e', '#d878a8', '#7fc2a8', '#e8d468'][(rng() * 6) | 0]; if (g > -1.4 || g < -14) continue; const q = k % 4; if (q === 0) boulderCoral(b, x, g, z, s, rng, c, '#5a5a48'); else if (q === 1) branchCoral(b, x, g, z, s, rng, c, '#6a5a50', '#f4e4d0'); else if (q === 2) plateCoral(b, x, g, z, s, rng, c, '#5a5a48'); else tubeSponge(b, x, g, z, s, rng, c, '#5a4a58'); if ((k & 15) === 15 && ctx.clock.over()) yield; }
      const a0 = at(0, 2.8, -14), a1 = at(0, 2.8, 14), m1 = at(0.4, 24, -2.6), m0 = at(0, D, 0); caps.push({ ax: a0.x, ay: a0.y, az: a0.z, bx: a1.x, by: a1.y, bz: a1.z, r: 3.1 }, { ax: m0.x, ay: m0.y, az: m0.z, bx: m1.x, by: m1.y, bz: m1.z, r: 0.4 });
      const wh = at(0, 3.6, 0), ring = washes([[wh.x, wh.z, [4.9, 17.6, yaw]], ...lines], 1.5, 0.62), em = []; for (const [x, z, r] of lines) for (let k = 0; k < 3; k++) em.push(x + Math.sin(k * 2.1) * r * 0.8, 0.2, z + Math.cos(k * 2.1) * r * 0.8);
      const spray = kit.particles(em, 3, { life: 3.4, rise: 2.8, size: [1.2, 5], spread: 2.6, alpha: 0.55, color: '#f4fbff', fade: [500, 1000], nightDim: 0.6, seed: 19 }), cp = F(8.5, 0, 0.5);
      return { group: group(b.mesh(), ring, spray), solid: shapesSolid(caps, [], []), lightAt: null, tris: b.tris, pickups: [chestAt('os-wreck-chest', cp.x, cp.z, 200, 'goblet', yaw + 0.9), coinsAt('os-wreck-coins', F(12, 0, -7).x, F(12, 0, -7).z, 70)], ticks: [ring, spray].filter(Boolean) };
    };
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    d.boatGround = (x, z) => { const dx = x - L.x, dz = z - L.z, u = dx * cy - dz * sy, v = dx * sy + dz * cy; return Math.abs(v) < 18 && Math.abs(u - 1) < 5.4 * Math.sqrt(Math.max(0.1, 1 - (v / 19) ** 2)) ? 3 : null; };
    return d;
  }

  // ================================================================ the Tavari giant: a stone arm lifting a bowl out of the sea, and beside it the head, sunk to the lips
  function watchman(L) {
    const d = { L, R: 36, yMin: -9, yMax: 24 }, Q = [0, 0, 0], A = { x: L.x - 4.6, z: L.z - 3 }, HD = { x: L.x + 5, z: L.z + 4, y: -2.7 }, ya = 0.5, yh = -2.3, ca = Math.cos(ya), sa = Math.sin(ya), ch = Math.cos(yh), sh = Math.sin(yh), TL = 0.1, RL = -0.2, HS = 0.86;
    const lean = (y) => 0.05 * (y + 6), AXY = (y) => ({ x: A.x + lean(y) * 1, z: A.z + lean(y) * 0.4 });
    const FING = [[-1.35, 0.95], [-0.46, 1.25], [0.46, 1.22], [1.32, 0.9]], BOWL = 15.1;
    const arm = (px, py, pz) => { const a = AXY(py), dx = px - a.x, dz = pz - a.z, X = dx * ca - dz * sa, Z = dx * sa + dz * ca, Y = py; let s;
      { const t = clamp((Y + 7) / 16.5, 0, 1), r = mix(2.35, 1.38, sstep(0.1, 1, t)); s = Math.max(Math.hypot(X / 1.12, Z) - r, Y - 10, -7.4 - Y); }
      for (const [y, r, h] of [[8.7, 1.98, 0.42], [7.5, 1.98, 0.3], [1.9, 2.55, 0.5]]) s = Math.min(s, Math.max(Math.hypot(X / 1.12, Z) - r, Math.abs(Y - y) - h));   // two bracelets and the cuff of her sleeve
      s = smin(s, sdBox(X, Y, Z, 0, 11.6, -0.25, 1.35, 1.7, 0.42) - 0.45, 0.6);   // the palm, behind the bowl
      for (const [u, l] of FING) { s = smin(s, sdCapsule(X, Y, Z, u, 13, -0.5, u * 1.35, 14.3 + l * 0.4, -1.35, 0.5), 0.18); s = smin(s, sdCapsule(X, Y, Z, u * 1.35, 14.3 + l * 0.4, -1.35, u * 1.4, 15.7 + l * 0.7, -2.15, 0.42), 0.12); }
      s = smin(s, sdCapsule(X, Y, Z, 1.3, 11.2, 0.3, 1.75, 12.9, 1.35, 0.56), 0.3); s = smin(s, sdCapsule(X, Y, Z, 1.75, 12.9, 1.35, 1.2, 14.3, 2.05, 0.46), 0.12);   // thumb
      { const r = Math.hypot(X, Z - 0.35), y = Y - 13.1; let b = Math.max(r - (0.75 + 1.75 * Math.sqrt(clamp(y / 2.2, 0, 1))), -0.2 - y, Y - 15.4) * 0.85; b = Math.min(b, Math.max(Math.abs(r - 2.42) - 0.24, Math.abs(Y - 15.25) - 0.28)); b = Math.max(b, -sdEllipsoid(X, Y, Z - 0.35, 0, 15.7, 0, 2.05, 1.25, 2.05)); s = Math.min(s, b); }
      return s; };
    const head = (px, py, pz) => { if (py < -7.6) return 9; const dx = (px - HD.x) / HS, dy = (py - HD.y) / HS, dz = (pz - HD.z) / HS; let X = dx * ch - dz * sh, Z = dx * sh + dz * ch, Y = dy; const y2 = Y * Math.cos(TL) - Z * Math.sin(TL), z2 = Y * Math.sin(TL) + Z * Math.cos(TL), x3 = X * Math.cos(RL) - y2 * Math.sin(RL), y3 = X * Math.sin(RL) + y2 * Math.cos(RL); X = x3 / 1.6; Y = y3 / 1.6; Z = z2 / 1.6; Q[0] = X; Q[1] = Y; Q[2] = Z; const ax = Math.abs(X);
      let h = smin(sdEllipsoid(X, Y, Z, 0, 4.6, -0.2, 2.5, 3.3, 2.8), sdEllipsoid(X, Y, Z, 0, 3.0, 0.6, 2.2, 2.6, 2.3), 0.8);
      h = smin(h, sdBox(X, Y, Z, 0, 4.55, 2.3, 2.0, 0.26, 0.45) - 0.1, 0.35); h = smin(h, sdCapsule(X, Y, Z, 0, 4.3, 2.6, 0, 3.05, 3.2, 0.4), 0.3); h = smin(h, sdEllipsoid(X, Y, Z, 0, 3.0, 3.0, 0.75, 0.38, 0.42), 0.25); h = smin(h, sdEllipsoid(X, Y, Z, 0, 2.15, 2.6, 0.95, 0.32, 0.42), 0.2); h = smin(h, sdEllipsoid(X, Y, Z, 0, 1.35, 2.2, 0.9, 0.55, 0.6), 0.4); h = smin(h, sdCylY(X, Y, Z, 0, -0.2, 1.8, -4, 1.6), 0.5);
      h = ssub(h, sdEllipsoid(ax, Y, Z, 0.85, 3.85, 2.55, 0.58, 0.32, 0.45), 0.15); h = Math.min(h, sdEllipsoid(ax, Y, Z, 0.85, 3.82, 2.36, 0.42, 0.22, 0.3)); h = smin(h, sdEllipsoid(ax, Y, Z, 2.25, 3.6, 0.3, 0.32, 1.05, 0.55), 0.2);
      h = smin(h, sdEllipsoid(X, Y, Z, 0, 6.6, -0.2, 2.62, 1.1, 2.92), 0.5); h = Math.min(h, sdEllipsoid(X, Y, Z, 0, 6.05, -0.2, 2.8, 0.34, 3.1));
      return h * 1.6 * HS; };
    const R0 = (x, z, a, r) => Math.hypot(x - a.x, z - a.z) - r;   // (each is asked only near itself: the sums are long)
    const sdf = (x, y, z) => { const a = R0(x, z, AXY(y), 3.9), h = R0(x, z, HD, 5.6); return Math.min(a > 1.2 ? a : arm(x, y, z), h > 1.2 ? h : y > 9.5 ? y - 8 : head(x, y, z)) + 0.05 * noise3(x * 0.8, y * 0.8, z * 0.8) + 0.025 * noise3(x * 2.9, y * 2.9, z * 2.9); };
    const color = (x, y, z, nx, ny, nz, light, out) => {
      const n = fbm3(x * 0.7, y * 0.35, z * 0.7), onArm = arm(x, y, z) < head(x, y, z), c = Math.floor((y + 20) / 1.9), a = AXY(y), sec = Math.floor((Math.atan2(x - a.x, z - a.z) + (c & 1) * 0.5) / 1.05), tone = onArm && y < 10.4 ? noise3(c * 3.7, sec * 5.1, 1.3) : 0, fy = ((y + 20) / 1.9) % 1;
      kit.setMix(out, '#b3a079', '#dccda6', 0.55 + n * 0.6 + tone * 0.7); let k = onArm && y < 10.4 && (fy < 0.1 || fy > 0.94) ? 0.72 : 1; if (noise3(x * 1.6, y * 0.18, z * 1.6) > 0.25 && y > 1) k *= 0.86;   // built of great blocks, course on course, and stained by the rain
      if (onArm) { if ((y > 8.25 && y < 9.15) || (y > 7.2 && y < 7.8)) kit.setMix(out, '#cfa24a', '#a87a32', 0.5 + n); if (y > 14.95 && y < 15.6 && Math.hypot(x - a.x, z - a.z) > 1.9) kit.setMix(out, '#5f9488', '#3f7068', 0.5 + n); if (y > 1.4 && y < 2.4) kit.setMix(out, '#5f9488', '#3f7068', 0.5 + n); }
      else { head(x, y, z); if (Math.abs(Q[1] - 6.05) < 0.4 || (Q[1] > 7.35 && Q[2] > -0.3)) kit.setMix(out, '#cfa24a', '#a87a32', 0.5 + n); }
      if (ny > 0.6 && y > 4) { const w = sstep(0.6, 0.95, ny) * sstep(-0.1, 0.35, n + 0.1) * 0.7; out[0] = mix(out[0], 0.8, w); out[1] = mix(out[1], 0.78, w); out[2] = mix(out[2], 0.68, w); }
      const wet = sstep(1.6, 0.5, y + n * 0.8); if (wet > 0) { const o = out.slice(); kit.setMix(out, '#4c5a3c', '#38432f', 0.5 + n); for (let i = 0; i < 3; i++) out[i] = mix(o[i], out[i], wet); }
      if (y < -1.5) { const o = out.slice(), q = noise3(x * 0.9 + 9, y * 0.9, z * 0.9); kit.setMix(out, q > 0.25 ? '#c98a6a' : q < -0.3 ? '#8a6aa0' : '#7a7a5c', '#6a6a50', 0.4 + n); for (let i = 0; i < 3; i++) out[i] = mix(o[i], out[i], 0.75); }
      for (let i = 0; i < 3; i++) out[i] *= k;
    };
    const B0 = AXY(BOWL), lamp = { x: B0.x + 0.35 * sa, y: BOWL + 0.9, z: B0.z + 0.35 * ca }, RES = { near: null }, BOX = { x0: L.x - 10.5, x1: L.x + 11.5, z0: L.z - 9, z1: L.z + 11 };
    d.far = function* (ctx) {
      const far = yield* meshSDF({ sdf, ...BOX, y0: -2, y1: 18.5, h: 0.75, color, clock: ctx.clock });
      const m = new THREE.Mesh(far.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix();
      const g = group(m), lp = lampPoints([{ x: lamp.x, y: lamp.y, z: lamp.z, size: 6.5, color: '#ffa040' }]); g.add(lp); g.userData.farR = 2800; g.userData.always = true; g.userData.tick = (t) => { lp.userData.tick(t); m.visible = !(RES.near && RES.near.parent && RES.near.parent.parent); }; return g;
    };
    d.build = function* (ctx) {
      const res = yield* meshSDF({ sdf, ...BOX, y0: -7.4, y1: 18.5, h: 0.36, color, clock: ctx.clock }), m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; RES.near = m;
      const b = new P.Batch(), rng = mulberry(882), G = env.G;
      for (let k = 0; k < 9; k++) { const a = k / 9 * TAU + 0.2, x = L.x + Math.sin(a) * 17, z = L.z + Math.cos(a) * 17, g = G(x, z); b.add(P.boxG(), x, g + 0.5, z, { ry: a, rx: (rng() - 0.5) * 0.15, rz: (rng() - 0.5) * 0.15, sx: 2, sy: 1.2, sz: 1.3, color: '#b3a886', jitter: 0.1 }); if (k % 2) P.amphora(b, x, g + 1.1, z, a, k % 4 === 1, 0.8); }   // a ring of low altars, some with offerings still on them
      for (let k = 0; k < 6; k++) { const x = L.x + 8 + k * 2.1, z = L.z - 9 - (k % 3) * 1.6, g = G(x, z); b.add(P.cylG(), x, g + 0.9, z, { ry: 0.9 + k * 0.12, rx: Math.PI / 2, order: 'YXZ', sx: 2.6 - k * 0.12, sy: 2, sz: 2.6 - k * 0.12, color: k % 2 ? '#a89a78' : '#9a9476', jitter: 0.1 }); }   // the other arm, lying in its drums
      for (let k = 0; k < 70; k++) { const a = rng() * TAU, r = 11 + rng() * 22, x = L.x + Math.sin(a) * r, z = L.z + Math.cos(a) * r, g = G(x, z), s = 0.5 + rng() * 0.8, c = ['#e08268', '#a875d8', '#e8a24e', '#d878a8', '#7fc2a8'][(rng() * 5) | 0]; (k % 3 ? (k % 3 > 1 ? branchCoral(b, x, g, z, s, rng, c, '#6a5a50', '#f4e4d0') : plateCoral(b, x, g, z, s, rng, c, '#5a5a48')) : boulderCoral(b, x, g, z, s, rng, c, '#5a5a48')); if ((k & 15) === 15 && ctx.clock.over()) yield; }
      perchedBird(b, lamp.x + 2.4, BOWL + 0.38, lamp.z, 1, 1.1, '#4a4a4c'); b.add(P.cylG(), lamp.x, BOWL - 0.35, lamp.z, { sx: 3.4, sy: 0.12, sz: 3.4, color: '#3a2c22' });
      const a0 = AXY(0), ring = washes([[a0.x, a0.z, 2.5], [HD.x, HD.z, [4.1, 4.7, yh]]], 0.8), c = { x: L.x + Math.sin(0.55) * 17.8, z: L.z + Math.cos(0.55) * 17.8 };
      return { group: group(m, b.mesh(), ring), solid: sdf, lightAt: res.lightAt, tris: res.tris + b.tris, pickups: [chestAt('os-watchman-chest', c.x, c.z, 130, 'obsidian', 0.4), coinsAt('os-watchman-coins', L.x - 12, L.z + 9, 55)], ticks: [ring].filter(Boolean) };
    };
    d.boatGround = (x, z) => { const p = AXY(0); return Math.hypot(x - p.x, z - p.z) < 3.8 || Math.hypot(x - HD.x, z - HD.z) < 6 ? 3 : null; };
    return d;
  }

  const MAKE = { steeple, steamer, organ, masts, lightship, temple, wreck, watchman };
  const run = (g) => { let s; do { s = g.next(); } while (!s.done); return s.value; };
  return PLACES.map((p) => ({ p, d: MAKE[p.kind]({ id: p.id, x: p.x, z: p.z }) })).map(({ p, d }) => ({ d: { ...d, farGen: d.far, far: (ctx) => run(d.far(ctx || { clock: { over: () => false } })) }, L: { id: p.id, name: p.name || '', line: p.line || '', kind: p.kind, note: '', surface: true, quiet: true, x: p.x, z: p.z, findR: p.findR, life: p.life } }));
}
