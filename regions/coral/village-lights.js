// Tidewright: Brightwater's lights at night (P14 S-02). Before this the village was black after dark and could not be seen from
// the lagoon. Everything here is drawn from village.js's plan (plan.lights, each house's glow panes, plan.H), so every player sees
// the same lights; the lanterns' bodies, the fire pit's stones and the shutters are in the island's merged props mesh (village.js).
//
// Four draws, made once when the system installs, nothing built per frame:
//   glow    one additive mesh: a soft bulb round each lantern (two crossed fans fading to nothing at the rim), its pool on the floor,
//           deck or ground under it, and a pane of warm light in every door and window. Fades in with dusk (SHARED.night, as
//           Gullhaven's lamps do). Each house's door, window and veranda lantern follow that house's evening (a family up until
//           bed, and again before dawn); the jetty, causeway, meeting house and stall lanterns burn from dusk to dawn.
//   flame   the fire pit's flame (crossed tongue cards, additive), lit of an evening, flickering; the oven's embers glow low.
//           (22 Dec: the path lanterns, kind 'lamp', the meeting house's back panels and the stilt houses' lagoon windows are in it too)
//   far     one point sprite per light (a soft round spot, its size kept at about three pixels however far), so the village
//           shows from the lagoon and from the sea; it fades out close by, where the glow mesh takes over, and in the far haze.
//   pools   the two lights nearest the camera light the ground, the water and the people round them through the shared lamp
//           slots 1 and 2 (shared.js SHARED.lampPos; sky.js keeps them for the home island's hut and dock and leaves them dark
//           away from home). Held (SHARED.lampHold) only while used, given back at once.
//
// installLights(ctx) -> { update(dt), hide(on), dispose(), stats } ; with no scene in ctx it draws nothing (a test, a bare page).
// Global kits only (three.js, shared.js): nothing home-bound.
import * as THREE from 'three';
import { SHARED } from '../../shared.js';
import { brightwater } from './village.js';

export const LIGHTS = {
  warm: '#ffb45e', fire: '#ff8a3a',
  halo: 0.55, haloK: 0.7,       // m, strength: a lantern's bulb of light
  spill: 4.6, spillK: 0.5,      // m, strength: its pool on the floor under it
  path: 5.6,                    // m: a path lantern's pool
  hall: 0.28,                   // the meeting house's panels, a share of a pane
  pane: 0.7,                    // a lit door or window pane's strength
  fireSpill: 9.5, fireK: 0.75,  // the fire pit's pool
  far: { near: 110, full: 220, fade0: 2600, fade1: 6500, px: 0.0065, min: 1.6 },   // far points: fade in from near to full m; out in the haze; size d * px, at least min m
  pool: { reach: 200, slots: [1, 2], lantern: 8.5, fire: 11, k: 1.5 },               // the shared lamp slots
  fireHours: [17.6, 23.4],      // the fire pit burns
};
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** A house is lit of an evening from a little after dusk until bed, and again before dawn (each house its own times). */
export function houseLit(i, h) {
  const on = 18.6 + (i % 4) * 0.3, off = 21.8 + (i % 3) * 0.65;
  return (h >= on && h < off) || (h >= 5.0 + (i % 2) * 0.35 && h < 6.4);
}
export const fireLit = (h) => h >= LIGHTS.fireHours[0] && h < LIGHTS.fireHours[1];

/** The glow geometry and the owner of each vertex (-1: dusk to dawn; -2: the fire; i >= 0: house i). Pure. */
export function lightGeometry(plan) { const it = lightSteps(plan); for (;;) { const s = it.next(); if (s.done) return s.value; } }
/** The same in slices: a generator that yields after each light (and at each step of the grounds, whose lanterns it needs). */
export function* lightSteps(plan) {
  while (!plan.stepGrounds()) yield;
  const pos = [], lit = [], own = [], H = plan.H, warm = new THREE.Color(LIGHTS.warm), fire = new THREE.Color(LIGHTS.fire);
  const houseIx = new Map(plan.houses.map((h, i) => [h.id, i]));
  const tri = (a, b, c, ca, cb, cc, o) => { pos.push(...a, ...b, ...c); lit.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b); own.push(o, o, o); };
  const col = (c, k) => new THREE.Color(c.r * k, c.g * k, c.b * k), black = new THREE.Color(0, 0, 0);
  // a round fan in a vertical plane turned by ry (a bulb of light: bright in the middle, nothing at the rim)
  const halo = (x, y, z, r, c, o) => {
    const rings = [0, r * 0.45, r], cs = [col(c, 1), col(c, 0.32), black], n = 10;
    for (const ry of [0, Math.PI / 2]) {
      const ux = Math.cos(ry), uz = -Math.sin(ry), P = (ri, k) => { const a = k / n * Math.PI * 2, R = rings[ri]; return [x + ux * Math.cos(a) * R, y + Math.sin(a) * R, z + uz * Math.cos(a) * R]; };
      for (let k = 0; k < n; k++) {
        tri([x, y, z], P(1, k), P(1, k + 1), cs[0], cs[1], cs[1], o);
        tri(P(1, k), P(2, k), P(2, k + 1), cs[1], cs[2], cs[2], o); tri(P(1, k), P(2, k + 1), P(1, k + 1), cs[1], cs[2], cs[1], o);
      }
    }
  };
  // what a point stands on: a deck or veranda (a walk rectangle: its height), the meeting house's raised floor, or the ground
  const rects = [...plan.walk, ...(plan.jettyWalk || [])], Mh = plan.meeting, mc = Math.cos(Mh.ry), ms = Math.sin(Mh.ry), top = plan.grounds ? plan.grounds.ground : H;
  let by = rects;   // those a light can reach (spill sets it: there are some hundreds)
  const surf = (x, z) => {
    for (const r of by) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return { y: r.y, deck: true };
    const dx = x - Mh.x, dz = z - Mh.z, u = dx * mc - dz * ms, v = dx * ms + dz * mc;
    if (Math.abs(u) < Mh.w / 2 + 0.6 && Math.abs(v) < Mh.dp / 2 + 0.6) return { y: Mh.floor, deck: true };
    return { y: top(x, z) + 0.02, deck: false };   // the ground as it is drawn, over the path laid on it (22 Dec)
  };
  // a pool on the floor, deck or ground under a light, in fine rings: where the surface changes (a deck's edge, a step) it goes dark
  // there and stays at the light's floor, so no sheet of light hangs off an edge
  const spill = (x, fy, z, r, c, o, R = 6, n = 16) => {
    by = rects.filter((q) => x + r >= q.x0 && x - r <= q.x1 && z + r >= q.z0 && z - r <= q.z1);
    const s0 = surf(x, z), cs = [];
    for (let ri = 0; ri <= R; ri++) { const t = ri / R; cs.push(col(c, 0.9 * (1 - t * t) ** 4)); }   // (dies away so gently that no rim shows in the dark)
    const P = (ri, k) => {
      const a = k / n * Math.PI * 2, px = x + Math.cos(a) * r * ri / R, pz = z + Math.sin(a) * r * ri / R, q = surf(px, pz);
      const same = q.deck === s0.deck && (!q.deck || Math.abs(q.y - s0.y) < 0.05);
      return { p: [px, (same ? q.y : s0.deck ? s0.y : q.y) + 0.06, pz], c: same ? cs[ri] : black };
    };
    const C0 = P(0, 0);
    for (let k = 0; k < n; k++) {
      const a1 = P(1, k), b1 = P(1, k + 1); tri(C0.p, b1.p, a1.p, C0.c, b1.c, a1.c, o);
      for (let ri = 1; ri < R; ri++) { const a = P(ri, k), b = P(ri, k + 1), c2 = P(ri + 1, k + 1), d = P(ri + 1, k); tri(a.p, b.p, c2.p, a.c, b.c, c2.c, o); tri(a.p, c2.p, d.p, a.c, c2.c, d.c, o); }
    }
  };
  // a pane of light just inside a door or window: brightest low in the middle, facing out along ry
  const pane = (g, c, o, k = 1) => {
    const ux = Math.cos(g.ry), uz = -Math.sin(g.ry), hw = g.w / 2, at = (u, y) => [g.x + ux * u, y, g.z + uz * u];
    const lo = col(c, LIGHTS.pane * k), hi = col(c, LIGHTS.pane * 0.7 * k);
    tri(at(-hw, g.y), at(hw, g.y), at(hw, g.y + g.h), lo, lo, hi, o); tri(at(-hw, g.y), at(hw, g.y + g.h), at(-hw, g.y + g.h), lo, hi, hi, o);
  };
  for (const L of plan.lights) {
    const o = L.owner ? houseIx.get(L.owner) ?? -1 : L.kind === 'fire' ? -2 : -1;
    if (L.kind === 'lantern') { halo(L.x, L.y, L.z, LIGHTS.halo, col(warm, LIGHTS.haloK), o); spill(L.x, L.fy, L.z, LIGHTS.spill, col(warm, LIGHTS.spillK), o); }
    else if (L.kind === 'lamp') { halo(L.x, L.y, L.z, LIGHTS.halo * 0.9, col(warm, LIGHTS.haloK), o); spill(L.x, L.fy, L.z, LIGHTS.path, col(warm, LIGHTS.spillK * (L.k ?? 1)), o, 5, 12); }   // a path lantern: the same light, its pool in fewer pieces
    else if (L.kind === 'fire') spill(L.x, L.fy, L.z, LIGHTS.fireSpill, col(fire, LIGHTS.fireK), o);
    else spill(L.x, L.fy, L.z, 1.6, col(fire, 0.35), o);
    yield;
  }
  plan.houses.forEach((h, i) => { for (const g of [...(h.glow || []), ...(h.glowSea || [])]) pane(g, warm, i); });
  for (const g of plan.meeting.glow || []) pane(g, warm, -2, LIGHTS.hall);   // the meeting house's back panels, warm with the evening's light while the fire burns: the hall shows from the lagoon
  return { pos: new Float32Array(pos), lit: new Float32Array(lit), own: new Int16Array(own) };
}

/** The fire's flame: three crossed tongue cards, orange to clear, and three smaller yellow-white ones inside. */
function flameGeometry(scale = 1) {
  const pos = [], col = [], C = (h) => new THREE.Color(h);
  const card = (a, w, h, c0, c1) => {
    const rows = 5, dx = Math.cos(a), dz = -Math.sin(a), pts = [];
    for (let r = 0; r <= rows; r++) { const t = r / rows; pts.push([t * h, w * Math.sin(Math.PI * (0.18 + 0.82 * t)) * (1 - 0.85 * t), t]); }
    for (let r = 0; r < rows; r++) {
      const [y0, w0, t0] = pts[r], [y1, w1, t1] = pts[r + 1], q0 = c0.clone().lerp(c1, t0).multiplyScalar(1 - t0 * t0), q1 = c0.clone().lerp(c1, t1).multiplyScalar(1 - t1 * t1);
      const A = [-dx * w0, y0, -dz * w0], B = [dx * w0, y0, dz * w0], Cc = [dx * w1, y1, dz * w1], D = [-dx * w1, y1, -dz * w1];
      for (const [p, q] of [[A, q0], [B, q0], [Cc, q1], [A, q0], [Cc, q1], [D, q1]]) { pos.push(p[0] * scale, p[1] * scale, p[2] * scale); col.push(q.r, q.g, q.b); }
    }
  };
  for (let i = 0; i < 3; i++) card(i * Math.PI / 3, 0.42, 1.2, C('#ff8a2a'), C('#c2361a'));
  for (let i = 0; i < 3; i++) card(i * Math.PI / 3 + 0.5, 0.24, 0.72, C('#fff3b0'), C('#ffb347'));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
/** A soft round spot (a 32 x 32 alpha falloff) for the far points: no canvas, so it is made the same in a test. */
function spotTexture() {
  const N = 32, a = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const d = Math.hypot(i + 0.5 - N / 2, j + 0.5 - N / 2) / (N / 2), k = Math.max(0, 1 - d), v = Math.round(255 * k * k * (0.6 + 0.4 * k));
    const o = (j * N + i) * 4; a[o] = a[o + 1] = a[o + 2] = 255; a[o + 3] = v;
  }
  const t = new THREE.DataTexture(a, N, N, THREE.RGBAFormat); t.needsUpdate = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; return t;
}

// The materials, made once and shared (region.js warm() lists them so their programs link before the chain is first drawn).
let MATS = null;
export function lightMaterials() {
  if (MATS) return MATS;
  const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false };
  MATS = {
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...add }),
    flame: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, ...add }),
    far: new THREE.PointsMaterial({ vertexColors: true, map: spotTexture(), size: 3, sizeAttenuation: true, ...add }),
  };
  MATS.glow.name = 'brightwater-glow'; MATS.flame.name = 'brightwater-flame'; MATS.far.name = 'brightwater-far';
  return MATS;
}
/** What region.js warm() compiles: a mesh and a points object of each material (the programs the lights draw with). */
export function lightsWarm() {
  const M = lightMaterials(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0.1, 0, 0.1, 0, 0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
  // the far points go as a maker: the region's warm list holds materials, meshes or makers (prewarm.js calls a maker)
  const far = () => new THREE.Points(g, M.far); far.material = M.far;
  return [new THREE.Mesh(g, M.glow), new THREE.Mesh(g, M.flame), far];
}

/**
 * The lights system. The geometry (and the grounds its lanterns stand in) is prepared in slices of SLICE ms from update(), so arriving in the
 * region pays for none of it: stats.ready turns true a second or so later, still far out at sea.
 */
const SLICE = 1.5;
export function installLights(ctx = {}) {
  const plan = brightwater(), stats = { ready: false, glowK: 0, fire: false, lit: [], slots: 0, farVisible: false, tris: 0 };
  if (!ctx.scene || !plan) { stats.ready = true; return { update() {}, hide() {}, dispose() {}, stats, group: null }; }
  let job = lightSteps(plan), real = null, hidden = false, gone = false;
  return {
    stats, get group() { return real ? real.group : null; },
    update(dt = 0) {
      if (gone) return; if (real) return real.update(dt);
      const t0 = performance.now();
      do { const s = job.next(); if (s.done) { job = null; real = makeLights(ctx, plan, s.value, stats); stats.ready = true; if (hidden) real.hide(true); return; } } while (performance.now() - t0 < SLICE);
    },
    hide(on = true) { hidden = !!on; if (real) real.hide(on); },
    dispose() { gone = true; job = null; if (real) real.dispose(); },
  };
}
function makeLights(ctx, plan, G, stats) {
  const { scene = null, state = null, camera = null } = ctx;
  const hour = () => (state && typeof state.hour === 'function' ? state.hour() : 12);
  const M = lightMaterials();
  const group = new THREE.Group(); group.name = 'village-lights-brightwater';   // (not 'brightwater-...': the village test counts those as its people)
  // the glow mesh: its colour is the lit colour times its owner's amount, rewritten only when an amount changes
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(G.pos, 3));
  const colA = new THREE.BufferAttribute(new Float32Array(G.lit.length), 3); colA.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('color', colA);
  geo.computeBoundingSphere();
  const glow = new THREE.Mesh(geo, M.glow); glow.name = 'brightwater-glow'; glow.renderOrder = 2; glow.frustumCulled = true; glow.castShadow = glow.receiveShadow = false;
  stats.tris = G.pos.length / 9;
  // the fire's flame and the oven's embers
  const fireL = plan.lights.find((l) => l.kind === 'fire'), emberL = plan.lights.find((l) => l.kind === 'ember');
  const flame = new THREE.Mesh(flameGeometry(1.0), M.flame); flame.name = 'brightwater-fire'; flame.renderOrder = 2; flame.position.set(fireL.x, fireL.fy + 0.12, fireL.z); flame.visible = false;
  const ember = new THREE.Mesh(flame.geometry, M.flame); ember.name = 'brightwater-embers'; ember.renderOrder = 2; ember.position.set(emberL.x, emberL.fy + 0.05, emberL.z); ember.scale.set(1.1, 0.22, 1.1); ember.visible = false;
  // far points: one per lantern and fire, one per house (at its door)
  const fp = [], fo = [], fc = [], warm = new THREE.Color(LIGHTS.warm), fireC = new THREE.Color(LIGHTS.fire);
  const houseIx = new Map(plan.houses.map((h, i) => [h.id, i]));
  for (const L of plan.lights) if (L.kind !== 'ember') { fp.push(L.x, L.y + (L.kind === 'fire' ? 0.8 : 0), L.z); fo.push(L.owner ? houseIx.get(L.owner) : L.kind === 'fire' ? -2 : -1); fc.push(L.kind === 'fire' ? fireC : warm); }
  plan.houses.forEach((h, i) => { const g = h.glow && h.glow[0]; if (g) { fp.push(g.x, g.y + 1, g.z); fo.push(i); fc.push(warm); }
    for (const q of h.glowSea || []) { fp.push(q.x + Math.sin(q.ry) * 0.25, q.y + 0.3, q.z + Math.cos(q.ry) * 0.25); fo.push(i); fc.push(warm); } });   // a stilt house's lagoon window (its door faces the shore)
  const fgeo = new THREE.BufferGeometry(); fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  const fcol = new THREE.Float32BufferAttribute(new Float32Array(fp.length), 3); fcol.setUsage(THREE.DynamicDrawUsage); fgeo.setAttribute('color', fcol);
  const far = new THREE.Points(fgeo, M.far.clone()); far.name = 'brightwater-far-lights'; far.renderOrder = 3; far.frustumCulled = false; far.visible = false;
  group.add(glow, flame, ember, far); scene.add(group);

  const nHouse = plan.houses.length, k = new Float32Array(nHouse + 2), kWant = new Float32Array(nHouse + 2);   // k[i]: house i; k[nHouse]: dusk-to-dawn; k[nHouse + 1]: the fire
  const kOf = (o) => (o >= 0 ? k[o] : o === -2 ? k[nHouse + 1] : k[nHouse]);
  let hidden = false, disposed = false, t = 0, dirty = true;
  const hold = () => SHARED.lampHold || (SHARED.lampHold = []);
  const mine = new Set();
  function release() { const h = hold(); for (const s of mine) { h[s] = false; SHARED.lampPos.vec[s].w = 0; SHARED.lampCol.vec[s].set(0, 0, 0); } mine.clear(); stats.slots = 0; }
  const order = plan.lights.filter((l) => l.kind !== 'ember'), _d = new Float32Array(order.length), _ix = order.map((_, i) => i);

  function update(dt = 0) {
    if (disposed) return;
    t += dt;
    const n = SHARED.night.value, gk = Math.round(clamp((n - 0.15) / 0.5, 0, 1) * 20) / 20, h = hour();
    stats.glowK = gk;
    // the amounts: each house by its evening, the lanterns by the dusk, the fire by its hours; eased so nothing snaps on
    const ease = Math.min(1, dt * 1.6) || 1;
    for (let i = 0; i < nHouse; i++) kWant[i] = gk * (houseLit(i, h) ? 1 : 0);
    kWant[nHouse] = gk; kWant[nHouse + 1] = gk > 0 ? Math.max(0.35, gk) * (fireLit(h) ? 1 : 0) : 0;
    for (let i = 0; i < k.length; i++) if (Math.abs(kWant[i] - k[i]) > 0.004) { k[i] += (kWant[i] - k[i]) * ease; if (Math.abs(kWant[i] - k[i]) < 0.01) k[i] = kWant[i]; dirty = true; }
    if (dirty) {
      const a = colA.array, L = G.lit, O = G.own;
      for (let v = 0, i = 0; v < O.length; v++, i += 3) { const q = kOf(O[v]); a[i] = L[i] * q; a[i + 1] = L[i + 1] * q; a[i + 2] = L[i + 2] * q; }
      colA.needsUpdate = true;
      const b = fcol.array; for (let j = 0; j < fo.length; j++) { const q = kOf(fo[j]), c = fc[j]; b[j * 3] = c.r * q; b[j * 3 + 1] = c.g * q; b[j * 3 + 2] = c.b * q; } fcol.needsUpdate = true;
      stats.lit = plan.houses.map((_, i) => k[i] > 0.5);
      dirty = false;
    }
    const any = gk > 0;
    glow.visible = !hidden && any;
    const fk = k[nHouse + 1]; stats.fire = fk > 0.05;
    flame.visible = !hidden && stats.fire; ember.visible = !hidden && any;
    if (flame.visible) { const f = 0.85 + 0.1 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23 + 1); flame.scale.set((0.9 + 0.1 * Math.sin(t * 11)) * fk, (0.85 + 0.2 * Math.sin(t * 13 + 1) * Math.sin(t * 5)) * fk * f, (0.9 + 0.1 * Math.sin(t * 7)) * fk); }
    // the far points: about three pixels wide however far, fading in beyond the near lights and out in the haze
    const cam = camera ? camera.position : null;
    const dV = cam ? Math.hypot(cam.x - plan.centre.x, cam.z - plan.centre.z) : 0, F = LIGHTS.far;
    const farK = any ? sstep(F.near, F.full, dV) * (1 - sstep(F.fade0, F.fade1, dV)) : 0;
    far.visible = !hidden && farK > 0.01; stats.farVisible = far.visible;
    if (far.visible) { far.material.opacity = farK; far.material.size = Math.max(F.min, dV * F.px); }
    // the pools of light: the two lights nearest the camera, in shared lamp slots 1 and 2 while they are free
    if (hidden || !any || !cam || dV > LIGHTS.pool.reach + 200) { if (mine.size) release(); return; }
    for (let i = 0; i < order.length; i++) { const L = order[i]; _d[i] = ((L.x - cam.x) ** 2 + (L.z - cam.z) ** 2) * (L.pull ?? 1); }   // (pull: the canoe shed's lamp counts as nearer than it is, so the hull under it is lit)
    _ix.sort((p, q) => _d[p] - _d[q]);
    const H0 = hold(), P = LIGHTS.pool; let used = 0;
    for (let s = 0; s < P.slots.length; s++) {
      const slot = P.slots[s]; if (H0[slot] && !mine.has(slot)) continue;   // someone else's now
      const L = order[_ix[s]], q = L ? kOf(L.owner ? houseIx.get(L.owner) : L.kind === 'fire' ? -2 : -1) : 0;
      if (!L || _d[_ix[s]] > P.reach * P.reach || q <= 0.01) { if (mine.has(slot)) { H0[slot] = false; mine.delete(slot); SHARED.lampPos.vec[slot].w = 0; SHARED.lampCol.vec[slot].set(0, 0, 0); } continue; }
      const c = L.kind === 'fire' ? fireC : warm, fl = L.kind === 'fire' ? 0.85 + 0.1 * Math.sin(t * 13) + 0.05 * Math.sin(t * 7.3) : 0.95 + 0.05 * Math.sin(t * 9.1 + s);
      H0[slot] = true; mine.add(slot); used++;
      SHARED.lampPos.vec[slot].set(L.x, L.y + (L.kind === 'fire' ? 0.9 : 0), L.z, L.kind === 'fire' ? P.fire : L.reach ?? P.lantern);
      const w = SHARED.roomLamp.value;   // in the meeting hall: the paler lamp of the rooms, warm on skin and wood and not red
      SHARED.lampCol.vec[slot].set(c.r * P.k * q * fl, (c.g + (c.r * 0.77 - c.g) * w) * P.k * q * fl, (c.b + (c.r * 0.52 - c.b) * w) * P.k * q * fl);
    }
    stats.slots = used;
  }
  function hide(on = true) { hidden = !!on; if (hidden) { group.visible = false; release(); } else group.visible = true; }
  function dispose() {
    if (disposed) return; disposed = true; release();
    group.removeFromParent(); geo.dispose(); fgeo.dispose(); flame.geometry.dispose(); far.material.dispose();
  }
  return { update, hide, dispose, stats, group };
}
