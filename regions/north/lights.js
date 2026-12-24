// Tidewright: Ravenhithe's lights and smoke (Phase 14, structures review S-03). The town's buildings are one merged solid mesh
// (town.js dressTown); what glows, burns or drifts is drawn here, by the town system (town.js installTown), from the plan alone:
//   glow    lit window panes, lantern bulbs and the pools of lantern light on the ground: one additive mesh. Each window belongs to a
//           house (or the hall), which is lit by its own evening hours; lanterns burn from dusk. The mesh fades into the fog (an
//           additive light that ignored the fog floated over a dark shore; structures review S-01).
//   points  one soft round sprite per lantern (its halo, round from every side and at any distance) and one per lit house and hall
//           window row, seen only from afar: a light of the town from out on the fjord, never smaller than a couple of pixels,
//           dimmer with distance and fog.
//   fire    the hall hearth: crossed flame cards that flicker, and the hearth's light through a shared lamp slot (SHARED.lampPos
//           slot 1, held while near), so the hall, its benches and whoever stands at the fire are lit by it. Slot 2 lights the
//           ground round the nearest lantern at night.
//   smoke   soft puffs from the chimneys, the hall's smoke hole and the smokehouse vent, drifting with the wind.
// All of it is a pure function of the plan, the game hour and the page's clock: a co-op guest sees the same lights as the host,
// and nothing is saved. Three draw calls (glow, points, smoke) and one more for the flame; built once, when the camera first
// comes within LIGHT.buildR of the town; hidden with the town.
import * as THREE from 'three';
import { SHARED } from '../../shared.js';

export const LIGHT = {
  buildR: 3000,     // m from the town: the lights are built once the camera is this close (the town is seen across the fjord)
  glowR: 1500,      // m: the window panes and lantern pools are drawn within this (beyond it the points carry the light)
  farFrom: 160,     // m: the houses' far points fade in from here ...
  farTo: 340,       // ... to full here (close by, the panes themselves are seen)
  minPx: 3.2,       // the least size of a far point on screen, in pixels
  smokeR: 900,      // m: the smoke is drawn and moved within this
  fireR: 160,       // m: the hearth's flame is drawn and moved within this
  hearthR: 70,      // m: the hearth holds lamp slot 1 while the camera is within this
  lampR: 180,       // m: the nearest lantern holds lamp slot 2 at night while the camera is within this
  slots: [1, 2],    // SHARED lamp slots used (the Key's hut and dock slots: dark away from home)
};
const WARM = new THREE.Color('#ffb25e'), FIRE = new THREE.Color('#ff8a3a');

/** Is a light of this kind lit at game hour h? seed 0..1 spreads the houses' bedtimes and rising. */
export function litAt(kind, h, seed = 0.5) {
  h = ((h % 24) + 24) % 24;
  if (kind === 'lamp') return true;                                   // lanterns: from dusk (scaled by SHARED.lamp)
  if (kind === 'hall') return h >= 15.5 || h < 0.6;                   // the hall from the afternoon until the gathering breaks up
  if (kind === 'shed') return (h >= 15.5 && h < 22.7) || (h >= 5.6 && h < 7.6);   // the boat shed's work goes on by lamplight
  return (h >= 15.5 + seed && h < 22 + seed * 2.4) || (h >= 5.4 + seed * 0.6 && h < 7.6);   // a house: the evening, and before dawn
}

// ---------------------------------------------------------------------------------------------------------------------------------
// geometry helpers (plain arrays; one BufferGeometry each at the end)
// ---------------------------------------------------------------------------------------------------------------------------------
function quad(G, a, b, c, d, ca, cb = ca, cc = cb, cd = cc, own = -1) {
  for (const [p, q] of [[a, ca], [b, cb], [c, cc], [a, ca], [c, cc], [d, cd]]) { G.pos.push(p[0], p[1], p[2]); G.col.push(q[0], q[1], q[2]); G.own.push(own); }
}
/** A window pane's glow: the whole pane, and a smaller brighter middle (two additive quads), facing yaw. */
function pane(G, W, own) {
  const fx = Math.sin(W.yaw), fz = Math.cos(W.yaw), rx = Math.cos(W.yaw), rz = -Math.sin(W.yaw);
  const P = (u, v) => [W.x + rx * u + fx * 0.002, W.y + v, W.z + rz * u + fz * 0.002];
  const hw = W.w / 2, hh = W.h / 2, lo = [0.62, 0.36, 0.13], hi = [0.5, 0.33, 0.14];
  quad(G, P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh), lo, lo, [0.42, 0.24, 0.09], [0.42, 0.24, 0.09], own);   // warmer low, where the lamp stands
  quad(G, P(-hw * 0.55, -hh * 0.6), P(hw * 0.55, -hh * 0.6), P(hw * 0.55, hh * 0.35), P(-hw * 0.55, hh * 0.35), hi, hi, hi, hi, own);
}
/** A pool of light on the ground round (x, z): a fan of rings, brightest in the middle, nothing at the rim. ground(x, z) the height. */
function spill(G, x, z, r, k, ground, own, clip = null, lift = 0.08) {
  // (1 - t2)^4: it dies away so gently that the eye, which sees the dark in steps of its own, finds no rim; over a wider ground than r so as much of it is lit
  const n = 24, M = 9, rings = [], ks = []; for (let i = 0; i <= M; i++) { const t = i / M, q = k * 0.8 * (1 - t * t) ** 4; rings.push(r * 1.6 * t); ks.push([0.9 * q, 0.54 * q, 0.2 * q]); }
  // clip { x, z, ry, hw, hd }: the pool is held inside that turned rectangle (a lantern on the quay lights the quay, not the air beside it)
  const inside = (px, pz) => {
    if (!clip) return [px, pz];
    const c = Math.cos(clip.ry), s = Math.sin(clip.ry), dx = px - clip.x, dz = pz - clip.z;
    const u = Math.max(-clip.hw, Math.min(clip.hw, dx * c - dz * s)), v = Math.max(-clip.hd, Math.min(clip.hd, dx * s + dz * c));
    return [clip.x + c * u + s * v, clip.z - s * u + c * v];
  };
  const PT = [], at = (ri, i) => PT[ri * n + i % n] || (PT[ri * n + i % n] = put(ri, i % n));   // (each point is a corner of up to six faces: the ground is asked for once)
  const put = (ri, i) => { const a = i / n * Math.PI * 2, [px, pz] = inside(x + Math.cos(a) * rings[ri], z + Math.sin(a) * rings[ri]); return [px, ground(px, pz) + lift, pz]; };
  const c = [x, ground(x, z) + lift, z];
  for (let i = 0; i < n; i++) {
    quad(G, c, at(1, i + 1), at(1, i), c, ks[0], ks[1], ks[1], ks[0], own);
    for (let ri = 1; ri < M; ri++) quad(G, at(ri, i), at(ri, i + 1), at(ri + 1, i + 1), at(ri + 1, i), ks[ri], ks[ri], ks[ri + 1], ks[ri + 1], own);
  }
}
/** Lamplight on an upright wall: from (x0, z0) to (x1, z1), y0 to y1, facing (nx, nz), out from the wall by `off`. Each lamp { x, y, z, k, reach } lights
 *  what faces it, dying away as the pools do; the tar's own colour is added to the dark wall, so the boards still show through. */
export function wash(G, W, lamps, own) {
  const L = Math.hypot(W.x1 - W.x0, W.z1 - W.z0), nu = Math.max(2, Math.round(L / 0.7)), nv = Math.max(2, Math.round((W.y1 - W.y0) / 0.6)), C = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = [W.x0 + (W.x1 - W.x0) * i / nu + W.nx * W.off, W.y0 + (W.y1 - W.y0) * j / nv, W.z0 + (W.z1 - W.z0) * i / nu + W.nz * W.off]; let k = 0;
    for (const l of lamps) { const dx = l.x - p[0], dy = l.y - p[1], dz = l.z - p[2], d = Math.hypot(dx, dy, dz) || 1, t = d / l.reach; if (t < 1) k += l.k * Math.max(0, (dx * W.nx + dz * W.nz) / d * 0.8 + 0.2) * (1 - t * t) ** 3; }
    k *= 1 - (j / nv) ** 4;   // (no edge under the eaves)
    C.push([p, [0.075 * k, 0.045 * k, 0.02 * k], k]);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = j * (nu + 1) + i, a = C[o], b = C[o + 1], c = C[o + nu + 2], d = C[o + nu + 1]; if (a[2] + b[2] + c[2] + d[2] > 0.02) quad(G, a[0], b[0], c[0], d[0], a[1], b[1], c[1], d[1], own); }
}
/** A lantern's flame seen through its glass: two small crossed quads. */
function bulb(G, x, y, z, s, own) {
  const c = [1.0, 0.72, 0.36];
  for (const a of [0, Math.PI / 2]) { const rx = Math.cos(a) * s, rz = -Math.sin(a) * s; quad(G, [x - rx, y - s, z - rz], [x + rx, y - s, z + rz], [x + rx, y + s, z + rz], [x - rx, y + s, z - rz], c, c, c, c, own); }
}
/** The hearth's flames: crossed tongue cards, wide low and pinched high, bright yellow in the middle. A unit fire (about 1 m tall). */
function flameGeometry() {
  const pos = [], col = [], C0 = new THREE.Color(), C1 = new THREE.Color();
  const card = (a, w, h, c0, c1, lift) => {
    const rows = 5, dx = Math.cos(a), dz = -Math.sin(a), pts = [];
    for (let r = 0; r <= rows; r++) { const t = r / rows; pts.push([t * h + lift, w * Math.sin(Math.PI * (0.18 + 0.82 * t)) * (1 - 0.85 * t), t]); }
    for (let r = 0; r < rows; r++) {
      const [y0, w0, t0] = pts[r], [y1, w1, t1] = pts[r + 1];
      const q0 = C0.set(c0).lerp(C1.set(c1), t0).multiplyScalar(1 - t0 * t0).toArray(), q1 = C0.set(c0).lerp(C1.set(c1), t1).multiplyScalar(1 - t1 * t1).toArray();
      const A = [-dx * w0, y0, -dz * w0], B = [dx * w0, y0, dz * w0], Cc = [dx * w1, y1, dz * w1], D = [-dx * w1, y1, -dz * w1];
      for (const [p, q] of [[A, q0], [B, q0], [Cc, q1], [A, q0], [Cc, q1], [D, q1]]) { pos.push(...p); col.push(...q); }
    }
  };
  for (let i = 0; i < 4; i++) card(i * Math.PI / 4, 0.42, 1.0, '#ff8a2a', '#b8321a', 0);
  for (let i = 0; i < 3; i++) card(i * Math.PI / 3 + 0.4, 0.24, 0.66, '#fff1a8', '#ffb347', 0.02);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// fog for the additive glow: the light fades out into the fog (it does not turn into the fog's colour, which would add a grey veil)
const FOG_FADE = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float twFog = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float twFog = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb *= 1.0 - twFog * 0.85;
#endif`;
function glowMaterial(key, o = {}) {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
    side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -4, ...o });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', FOG_FADE); };
  m.customProgramCacheKey = () => 'tw-north-glow-' + key;
  return m;
}

const POINT_VS = `attribute vec3 aCol; attribute float aSize; attribute float aNear;
uniform float uK; uniform float uHalfH; uniform float uMinPx; uniform vec2 uFar; uniform vec2 uFog;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.1);
  float px = aSize * projectionMatrix[1][1] * uHalfH / d;
  float k = uK * mix(smoothstep(uFar.x, uFar.y, d), 1.0, aNear) * (1.0 - 0.65 * smoothstep(uFog.x, uFog.y, d));   // lit windows carry through the fog further than the land
  k *= 1.0 + 0.9 * smoothstep(uFar.y, uFar.y * 4.0, d) * (1.0 - aNear);   // a lit front across the fjord reads brighter than its size
  k *= clamp(px / uMinPx, 0.6, 1.0);                        // a light smaller than the floor is drawn at the floor, but dimmer
  vCol = aCol * k;
  gl_PointSize = k > 0.002 ? clamp(px, uMinPx, 180.0) : 0.0;
  gl_Position = projectionMatrix * mv;
}`;
const POINT_FS = `varying vec3 vCol;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = 1.0 - smoothstep(0.0, 1.0, r); a *= a;          // a soft round falloff: no edge, no facets
  gl_FragColor = vec4(vCol * a, 1.0);
}`;
const SMOKE_VS = `attribute float aSize; attribute float aA;
uniform float uHalfH; uniform vec2 uFog;
varying float vA; varying float vFog;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.1);
  vA = aA; vFog = smoothstep(uFog.x, uFog.y, d);
  gl_PointSize = aA > 0.002 ? clamp(aSize * projectionMatrix[1][1] * uHalfH / d, 1.0, 220.0) : 0.0;
  gl_Position = projectionMatrix * mv;
}`;
const SMOKE_FS = `uniform vec3 uCol; uniform vec3 uFogCol;
varying float vA; varying float vFog;
void main() {
  vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0;
  float a = (1.0 - smoothstep(0.35, 1.0, r)) * vA * (1.0 - vFog);
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(uCol, uFogCol, vFog), a);
}`;

/**
 * Build the lights. spec (town.js lightSpec): {
 *   owners:  [{ kind: 'house' | 'hall' | 'lamp', seed }]
 *   windows: [{ x, y, z, yaw, w, h, owner }]                 the pane's middle and the way it faces
 *   lamps:   [{ x, y, z, ground, owner }]                     a lantern's flame and the ground under it
 *   far:     [{ x, y, z, size, owner, near }]                 extra points (a house's lit front from afar)
 *   hearth:  { x, y, z }                                       the hall fire's base
 *   smoke:   [{ x, y, z, k }]                                  chimney tops, k 0..1 how much smoke
 *   ground(x, z)                                               ground height for the pools of light
 * }
 * -> { group, update(dt, t, { cam, hour, wind }), hide(on), dispose(), stats }
 */
export function createLights(spec) { const g = lightSteps(spec); for (;;) { const r = g.next(); if (r.done) return r.value; } }
/** The same in short steps, for a town that comes into reach while she sails (town.js ensureLights). */
export function* lightSteps(spec) {
  const group = new THREE.Group(); group.name = 'north-town-lights';
  const owners = spec.owners.map((o) => ({ ...o, k: 0 }));
  const lampOwner = owners.findIndex((o) => o.kind === 'lamp');

  // ---- glow: panes, bulbs and pools
  const G = { pos: [], col: [], own: [] };
  for (const W of spec.windows) pane(G, W, W.owner);
  for (const W of spec.panes ?? []) pane(G, W, W.owner);
  for (const W of spec.walls ?? []) wash(G, W, W.lamps, lampOwner);
  yield;
  for (const L of spec.lamps) { bulb(G, L.x, L.y, L.z, 0.11, L.owner ?? lampOwner); spill(G, L.x, L.z, L.r ?? 4.2, L.k ?? 0.8, (x, z) => (L.flat != null ? L.flat : spec.ground(x, z)), L.owner ?? lampOwner, L.clip ?? L.within, L.flat != null ? 0.08 : 0.2); yield; }   // (over the street and the flagstones, which lie up to 0.12 m over the ground)
  if (spec.hearth) spill(G, spec.hearth.x, spec.hearth.z, 3.4, 0.16, () => spec.hearth.y, -2);   // the hearth's glow on the floor (flickers)
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute(G.pos, 3));
  const gCol = new THREE.Float32BufferAttribute(new Float32Array(G.col.length), 3); gCol.setUsage(THREE.DynamicDrawUsage); gGeo.setAttribute('color', gCol);
  gGeo.computeBoundingSphere();
  const gBase = Float32Array.from(G.col), gOwn = Int16Array.from(G.own);
  // perf review 2 (P2-05): the hearth's flicker changes only the hearth's own vertices (owner -2), so a frame where nothing else
  // changed recomputes and sends just their span (hA..hB), never the whole 40 KB; a full update waits for its upload (gFull, cleared
  // when three has sent it) before any span is sent on its own. The values are the same numbers the full loop writes.
  let hA = -1, hB = -1; for (let v = 0; v < gOwn.length; v++) if (gOwn[v] === -2) { if (hA < 0) hA = v; hB = v; }
  let gFull = true; gCol.onUpload(() => { gFull = false; });
  const glow = new THREE.Mesh(gGeo, glowMaterial('panes')); glow.name = 'ravenhithe-glow'; glow.renderOrder = 2; glow.frustumCulled = false; group.add(glow);

  yield;
  // ---- points: lantern halos (near and far) and the houses' lit fronts (far only)
  const PT = [];
  for (const L of spec.lamps) PT.push({ x: L.x, y: L.y, z: L.z, size: 1.5, owner: L.owner ?? lampOwner, near: 1, col: [0.95, 0.6, 0.26] });
  for (const F of spec.far || []) PT.push({ ...F, col: F.col || [0.9, 0.56, 0.24] });
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.Float32BufferAttribute(PT.flatMap((p) => [p.x, p.y, p.z]), 3));
  const pCol = new THREE.Float32BufferAttribute(new Float32Array(PT.length * 3), 3); pCol.setUsage(THREE.DynamicDrawUsage); pGeo.setAttribute('aCol', pCol);
  pGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(PT.map((p) => p.size), 1));
  pGeo.setAttribute('aNear', new THREE.Float32BufferAttribute(PT.map((p) => p.near ? 1 : 0), 1));
  pGeo.computeBoundingSphere();
  const pU = { uK: { value: 0 }, uHalfH: { value: 400 }, uMinPx: { value: LIGHT.minPx }, uFar: { value: new THREE.Vector2(LIGHT.farFrom, LIGHT.farTo) }, uFog: { value: new THREE.Vector2(1e5, 2e5) } };
  const points = new THREE.Points(pGeo, new THREE.ShaderMaterial({ uniforms: pU, vertexShader: POINT_VS, fragmentShader: POINT_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  points.name = 'ravenhithe-lights-far'; points.renderOrder = 3; points.frustumCulled = false; group.add(points);

  // ---- the hearth fire
  let flame = null, flameMat = null;
  if (spec.hearth) {
    flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: true });
    flameMat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', FOG_FADE); };
    flameMat.customProgramCacheKey = () => 'tw-north-flame';
    flame = new THREE.Mesh(flameGeometry(), flameMat); flame.name = 'ravenhithe-hearth-flame'; flame.renderOrder = 2;
    flame.position.set(spec.hearth.x, spec.hearth.y, spec.hearth.z); flame.scale.setScalar(0.78); group.add(flame);
  }

  // ---- smoke: N puffs per source, placed each frame from the clock alone (no state)
  const SRC = spec.smoke || [], N = 7, nS = SRC.length * N;
  const sPos = new Float32Array(nS * 3), sSize = new Float32Array(nS), sA = new Float32Array(nS);
  const sGeo = new THREE.BufferGeometry();
  const sPosA = new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage), sSizeA = new THREE.BufferAttribute(sSize, 1).setUsage(THREE.DynamicDrawUsage), sAA = new THREE.BufferAttribute(sA, 1).setUsage(THREE.DynamicDrawUsage);
  sGeo.setAttribute('position', sPosA); sGeo.setAttribute('aSize', sSizeA); sGeo.setAttribute('aA', sAA);
  const sU = { uHalfH: pU.uHalfH, uFog: pU.uFog, uCol: { value: new THREE.Color('#b9b8b2') }, uFogCol: { value: new THREE.Color('#888') } };
  const smoke = new THREE.Points(sGeo, new THREE.ShaderMaterial({ uniforms: sU, vertexShader: SMOKE_VS, fragmentShader: SMOKE_FS, transparent: true, depthWrite: false }));
  smoke.name = 'ravenhithe-smoke'; smoke.renderOrder = 3; smoke.frustumCulled = false; smoke.visible = nS > 0; group.add(smoke);
  const DAY_SMOKE = new THREE.Color('#bdbbb4'), NIGHT_SMOKE = new THREE.Color('#2c2e33');

  const stats = { panes: spec.windows.length, lamps: spec.lamps.length, points: PT.length, smoke: SRC.length, slots: [false, false], lit: 0, glowK: 0 };
  let hidden = false, lastQ = -1, held = [false, false];
  const hold = (i, on) => {
    const s = LIGHT.slots[i], H = SHARED.lampHold || (SHARED.lampHold = []);
    if (on === held[i]) return; held[i] = on; stats.slots[i] = on; H[s] = on;
    if (!on) { SHARED.lampPos.vec[s].w = 0; SHARED.lampCol.vec[s].set(0, 0, 0); }
  };
  const setSlot = (i, x, y, z, reach, col, k) => { const s = LIGHT.slots[i]; SHARED.lampPos.vec[s].set(x, y, z, reach); SHARED.lampCol.vec[s].set(col.r * k, col.g * k, col.b * k); };
  const lamps = spec.lamps;

  function update(dt, t, o = {}) {
    if (hidden) return;
    const cam = o.cam, hour = o.hour ?? 12, lampK = SHARED.lamp ? SHARED.lamp.value : 0;
    const d = cam ? Math.hypot(cam.x - spec.centre.x, cam.z - spec.centre.z) : 0;
    // what is lit: each owner eases toward its target (a window lights or goes dark over a few seconds)
    const e = Math.min(1, dt * 0.8) || 1; let changed = false, lit = 0;
    for (const O of owners) {
      const want = O.kind === 'lamp' ? lampK : lampK * (litAt(O.kind, hour, O.seed) ? 1 : 0);
      if (Math.abs(want - O.k) > 0.003) { O.k += (want - O.k) * e; if (Math.abs(want - O.k) < 0.01) O.k = want; changed = true; }
      if (O.k > 0.02) lit++;
    }
    stats.lit = lit;
    const fl = 0.86 + 0.09 * Math.sin(t * 11.3) + 0.05 * Math.sin(t * 23.1 + 1.7);   // the hearth's flicker
    const q = Math.round(fl * 20) + (changed ? 1000 : 0);
    if (changed || q !== lastQ) {
      lastQ = q;
      const c = gCol.array, span = !changed && !gFull;
      if (!span || hA >= 0) {
        const v0 = span ? hA : 0, v1 = span ? hB + 1 : gOwn.length;
        for (let v = v0; v < v1; v++) { const ow = gOwn[v], k = ow === -2 ? fl : ow >= 0 ? owners[ow].k : 0; c[v * 3] = gBase[v * 3] * k; c[v * 3 + 1] = gBase[v * 3 + 1] * k; c[v * 3 + 2] = gBase[v * 3 + 2] * k; }
        if (span) { if (!gCol.updateRanges.length) gCol.addUpdateRange(hA * 3, (hB - hA + 1) * 3); }
        else { gCol.clearUpdateRanges(); gFull = true; }
        gCol.needsUpdate = true;
      }
      if (changed) { const pc = pCol.array; PT.forEach((p, i) => { const k = owners[p.owner] ? owners[p.owner].k : 0; pc[i * 3] = p.col[0] * k; pc[i * 3 + 1] = p.col[1] * k; pc[i * 3 + 2] = p.col[2] * k; }); pCol.needsUpdate = true; }
    }
    stats.glowK = lampK;
    glow.visible = d < LIGHT.glowR && lit > 0;
    points.visible = lit > 0;
    pU.uK.value = 1;
    pU.uHalfH.value = ((globalThis.innerHeight || 720) * (globalThis.devicePixelRatio || 1)) / 2;
    const fog = o.fog; if (fog && Number.isFinite(fog.far)) { pU.uFog.value.set(fog.near, fog.far); if (fog.color) sU.uFogCol.value.copy(fog.color); }
    // the hearth: its flame, and its light on the hall through slot 1
    if (flame) {
      flame.visible = d < LIGHT.fireR;
      if (flame.visible) { const f = 1 + 0.18 * Math.sin(t * 13) + 0.1 * Math.sin(t * 7.3 + 0.6); flame.scale.set(0.78 * (1 - (f - 1) * 0.45), 0.78 * f, 0.78 * (1 - (f - 1) * 0.45)); flame.rotation.y = t * 1.7; }
      const near = !!cam && Math.hypot(cam.x - spec.hearth.x, cam.z - spec.hearth.z) < LIGHT.hearthR;
      hold(0, near);
      if (near) setSlot(0, spec.hearth.x, spec.hearth.y + 1.1, spec.hearth.z, 13, FIRE, (0.9 + 0.8 * lampK) * fl);
    }
    // the nearest lantern lights the ground round it at night (slot 2)
    {
      let best = null, bd = LIGHT.lampR * LIGHT.lampR;
      if (cam && lampK > 0.05) for (const L of lamps) { const dd = ((L.x - cam.x) ** 2 + (L.z - cam.z) ** 2) * (L.pull ?? 1); if (dd < bd) { bd = dd; best = L; } }
      hold(1, !!best);
      if (best) setSlot(1, best.x, best.y + 0.3, best.z, best.reach ?? 8, WARM, 1.5 * lampK * (0.95 + 0.05 * Math.sin(t * 9.1)));
    }
    // smoke
    smoke.visible = nS > 0 && d < LIGHT.smokeR;
    if (smoke.visible) {
      const w = o.wind || { dir: 0.6, speed: 3 }, sp = Math.min(9, Math.max(0.6, w.speed ?? 3)), wx = Math.sin(w.dir ?? 0) * sp * 0.35, wz = Math.cos(w.dir ?? 0) * sp * 0.35;
      const night = SHARED.night ? SHARED.night.value : 0; sU.uCol.value.copy(DAY_SMOKE).lerp(NIGHT_SMOKE, night);
      const rise = 7.5, speed = 0.11;
      for (let s = 0; s < SRC.length; s++) {
        const S = SRC[s];
        for (let i = 0; i < N; i++) {
          const j = s * N + i, ph = ((t * speed * (0.8 + 0.4 * ((s * 0.37) % 1)) + i / N) % 1 + 1) % 1, h = ph * rise;
          sPos[j * 3] = S.x + wx * ph * 2.2 + Math.sin(t * 0.7 + i * 1.9 + s) * 0.25 * ph; sPos[j * 3 + 1] = S.y + h; sPos[j * 3 + 2] = S.z + wz * ph * 2.2 + Math.cos(t * 0.6 + i * 2.3 + s) * 0.25 * ph;
          sSize[j] = (0.45 + ph * 2.4) * (S.size ?? 1);
          sA[j] = Math.min(1, ph / 0.1) * (1 - ph) * 0.42 * (S.k ?? 1);
        }
      }
      sPosA.needsUpdate = true; sSizeA.needsUpdate = true; sAA.needsUpdate = true;
    }
  }
  function hide(on = true) {
    hidden = !!on; group.visible = !hidden;
    if (hidden) { hold(0, false); hold(1, false); }
  }
  function dispose() {
    hold(0, false); hold(1, false);
    group.removeFromParent();
    for (const m of [glow, points, smoke, flame].filter(Boolean)) { m.geometry.dispose(); m.material.dispose(); }
  }
  return { group, update, hide, dispose, stats, owners, glow, points, smoke, flame };
}
