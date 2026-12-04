// Gullhaven places (Phase 4, agent T): two natural sea arches off the white cliffs, big enough to sail the largest boat
// through, and the tide-gate cave: a chalk buttress at the cliff foot whose low mouth is open only around low tide, with a
// dry grotto beach and a smuggler's chest inside. Hooks (islands/cliffs.js):
//   shape(I) returns gullShape(I, base)   arch pillars in the height field (the boat, swimmers and divers collide with
//                                         them through groundAt; the spans are meshes only, high over the masts) and the
//                                         grotto's beach inside the buttress
//   build(I, ctx): yield* gullBuild(K) before finishIsland     the arch meshes (near version)
//   buildFar: extra: [m, ...gullFar(I)]                         a cheap far version of the arches
// Runtime (islands-extra/places.js): createGullhaven(env) -> the buttress and grotto (rock SDF, streamed), the tide gate,
// the chest, collide / solidAt / airAt / boatGround.
import * as THREE from 'three';
import { TAU, N, sm, mix, clamp, mulberry, angDiff } from '../islands/common.js';
import { ISLANDS } from '../atlas.js';
import { meshSDF, pushOut, noise3, fbm3, sdCapsule, sdEllipsoid, smin, ssub, rockMaterial } from '../poi-sdf.js';
import * as PP from '../poi-props.js';
import { tideHeight, gameHours, hoursUntilBelow } from '../tides.js';
import { DAY_SECONDS } from '../state.js';

export const GULL = ISLANDS.find((I) => I.id === 'cliffs');
// Arches: a = angle from the harbour axis. W = half the clear width between the pillar faces, spring = height where the
// curve starts, rise = from there to the crown, pr = pillar radius. The clear opening is the half ellipse (W, rise) on top
// of the spring line. Sized for the three-masted schooner heeled 25 degrees (tests/isle4: every tier).
export const ARCH_DEFS = [
  { id: 'gannet', name: 'Gannet Arch', a: 1.85, W: 15, spring: 8, rise: 22, pr: 7, seed: 3 },
  { id: 'keyhole', name: 'The Keyhole', a: 4.62, W: 13, spring: 9, rise: 21, pr: 6, seed: 7 },
];
export const GATE_OPEN_BELOW = -0.3;   // the cave mouth is passable while the tide is below this (m)
const CAVE_A = 3.25;

const PLANS = new Map();
export function gullPlan(I, base) {
  let P = PLANS.get(I.id);
  if (!P) { P = makePlan(I, base); PLANS.set(I.id, P); }
  return P;
}
function makePlan(I, base) {
  const bp = base.plan, H0 = (x, z) => { const h = base.height(x, z); return h == null ? -40 : h; };
  const coastAt = (th) => bp.coast(Math.cos(th), Math.sin(th), angDiff(th, bp.thB));
  const arches = [];
  for (const D of ARCH_DEFS) {
    let best = null;
    for (const da of [0, 0.04, -0.04, 0.08, -0.08, 0.12, -0.12]) {
      const th = bp.thB + D.a + da, R0 = coastAt(th), rx = Math.sin(th), rz = Math.cos(th);
      for (let off = 55; off <= 170 && !best; off += 5) {
        const cx = I.x + rx * (R0 + off), cz = I.z + rz * (R0 + off);
        const d = D.W + D.pr;
        const p1 = { x: cx - rx * d, z: cz - rz * d }, p2 = { x: cx + rx * d, z: cz + rz * d };
        if (H0(cx, cz) > -7 || H0(p1.x, p1.z) > -2 || H0(p2.x, p2.z) > -2) continue;
        // the passage runs along the coast: the water ahead and astern must be deep too
        const tx = Math.cos(th), tz = -Math.sin(th);
        if (H0(cx + tx * 40, cz + tz * 40) > -5 || H0(cx - tx * 40, cz - tz * 40) > -5) continue;
        if (bp.stacks.some((k) => Math.hypot(k.x - cx, k.z - cz) < d + k.r + 30)) continue;
        best = { ...D, th, x: cx, z: cz, rx, rz, tx, tz, p1, p2, top: D.spring + D.rise + 4.5 };
      }
      if (best) break;
    }
    if (best) arches.push(best);
  }
  // the tide-gate buttress: at the cliff foot, mouth facing out to sea
  const th = bp.thB + CAVE_A, R0 = coastAt(th), rx = Math.sin(th), rz = Math.cos(th), tx = Math.cos(th), tz = -Math.sin(th);
  const at = (s, y = 0, u = 0) => ({ x: I.x + rx * (R0 + s) + tx * u, y, z: I.z + rz * (R0 + s) + tz * u });
  const cave = {
    th, rx, rz, tx, tz, R0,
    body: at(10, 3.5), chamber: at(7.5, 1.2), beach: at(4.6, 0.55), mouthIn: at(11.5, -0.35), mouthOut: at(27, -0.35), mouthR: 1.3,
    plug: [at(17.5, -0.35), at(21.5, -0.35)], chest: at(3.9, 0), wait: at(5.4, 0),
    gy: H0(at(16).x, at(16).z),
  };
  cave.x = cave.body.x; cave.z = cave.body.z;
  return { I, arches, cave };
}

// ---------------------------------------------------------------------------------------------------------------------
// Shape hook: pillars and the grotto floor
// ---------------------------------------------------------------------------------------------------------------------
function modHeight(P, x, z, h) {
  for (let i = 0; i < P.arches.length; i++) {
    const A = P.arches[i];
    for (const p of [A.p1, A.p2]) {
      const ex = x - p.x, ez = z - p.z, e2 = ex * ex + ez * ez; if (e2 > (A.pr + 14) ** 2) continue;
      const e = Math.sqrt(e2); h = Math.max(h, mix(-60, A.top, sm(A.pr + 1.5, A.pr - 1.5, e)), -1.8 - 0.7 * (e - A.pr));   // a short apron of fallen chalk
    }
  }
  const C = P.cave, ex = x - C.chamber.x, ez = z - C.chamber.z;
  if (ex * ex + ez * ez < 15 * 15) {   // the grotto: a pool inside, a little beach at the back (only seen from inside)
    const s = ex * C.rx + ez * C.rz, u = ex * C.tx + ez * C.tz;
    const k = sm(1.0, 0.75, Math.hypot(s / 6.2, u / 7.8));
    const fl = mix(0.55, -2.3, sm(-3.6, 0.8, s)) + 0.12 * N(x * 0.6, z * 0.6);
    h = mix(h, Math.min(fl, mix(fl, h, sm(4, 6, s))), k);
  }
  return h;
}
const CHALK_DARK = new THREE.Color('#bcb5a2'), SAND_G = new THREE.Color('#d9ccae');
export function gullShape(I, base) {
  let plan;
  try { plan = gullPlan(I, base); } catch (e) { console.warn(`Gullhaven arches: planning failed (${e.message})`); return base; }
  const height = (x, z) => { const h = base.height(x, z); return h == null || !Number.isFinite(h) ? h : modHeight(plan, x, z, h); };
  const color = (x, z, h, ny, out) => {
    base.color(x, z, h, ny, out);
    const C = plan.cave, e = Math.hypot(x - C.chamber.x, z - C.chamber.z);
    if (e < 9 && h > -0.4) out.lerp(SAND_G, 0.8);
    for (const A of plan.arches) for (const p of [A.p1, A.p2]) if (Math.abs(x - p.x) < A.pr + 3 && Math.abs(z - p.z) < A.pr + 3) out.lerp(CHALK_DARK, sm(A.pr + 3, A.pr, Math.hypot(x - p.x, z - p.z)) * 0.7);
    return out;
  };
  return Object.assign(Object.create(base), base, { height, color, gull: plan });
}

/** The clear height of arch A at lateral offset u from its centre line (m above the mean sea), or -Infinity outside. */
export function archClear(A, u) { const k = Math.abs(u) / A.W; return k >= 1 ? -Infinity : A.spring + A.rise * Math.sqrt(1 - k * k); }

// ---------------------------------------------------------------------------------------------------------------------
// Arch meshes
// ---------------------------------------------------------------------------------------------------------------------
function archMesh(S, b, A, detail = 1) {
  const rng = mulberry(A.seed * 97 + 1), bands = ['#ece7da', '#d9d2c2', '#f4f0e6', '#c8c0ad'].map((c) => S.C(c)), cap = S.C('#7da858'), streak = S.C('#f8f6ee'), tc = new THREE.Color();
  const R = (u, y) => ({ x: A.x + A.rx * u, z: A.z + A.rz * u, y });   // lateral u along the radial line through the pillars
  const layer = 2.6;
  for (const side of [-1, 1]) {   // pillars: chalk strata from the sea bed up to the spring and into the span
    const pu = side * (A.W + A.pr), layers = Math.ceil((A.spring + 7) / layer);
    for (let i = 0; i < layers; i++) {
      const y = -4 + i * layer, f = i / layers, r = A.pr * (1.04 - 0.12 * f + 0.08 * N(i * 0.7, A.seed + side));
      const geo = S.blobGeo(detail, 0.16, i * 3.7 + A.seed * 5 + side, -0.9), c = R(pu + (rng() - 0.5) * 0.6, 0);
      b.add(geo, S.mat(c.x, y + 1.3, c.z, 0, rng() * TAU, 0, r, 1.55, r * (0.88 + rng() * 0.16)),
        (v) => tc.copy(bands[i % 4]).multiplyScalar(0.9 + 0.12 * N(v.x * 0.4, v.y * 0.6)), { jitter: 0.06 });
      geo.dispose();
    }
  }
  // the span: blobs along a half ellipse just outside the clear opening, thickening toward the pillars
  const n = detail ? 26 : 12;
  for (let i = 0; i <= n; i++) {
    const phi = Math.PI * i / n, cu = Math.cos(phi), su = Math.sin(phi);
    const px = A.W * cu, py = A.spring + A.rise * su;
    let nx = cu / A.W, ny = su / A.rise; const nl = Math.hypot(nx, ny); nx /= nl; ny /= nl;
    const r = 3.2 + 2.4 * (1 - su) + 0.4 * rng(), off = r * 1.3;
    const c = R(px + nx * off, 0), y = py + ny * off;
    const geo = S.blobGeo(detail, 0.2, i * 2.3 + A.seed, undefined);
    const thick = A.pr * 0.95;
    b.add(geo, S.mat(c.x, y, c.z, 0, Math.atan2(A.tx, A.tz), 0, r, r, thick), (v) => (v.y > y + r * 0.62 ? cap : tc.copy(bands[i % 4]).lerp(streak, sm(0.6, 0.9, N(v.x * 0.5, v.z * 0.5 + v.y)) * 0.6)), { jitter: 0.05 });
    geo.dispose();
  }
}

/** cliffs.js build: `yield* gullBuild(K)` before finishIsland. */
export function* gullBuild(K) {
  const plan = K.shape.gull; if (!plan) return;
  const S = K.ctx.shore, rng = mulberry(K.I.seed * 71);
  for (const A of plan.arches) {
    const b = new S.Builder(A.seed * 13 + 3); archMesh(S, b, A, 1);
    const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.castShadow = m.receiveShadow = true; m.name = 'isx-arch-' + A.id; K.group.add(m);
    K.landmarks.push({ name: A.name, x: A.x, y: A.spring + A.rise, z: A.z });
    const g = S.birds(K.group, 7, { x: A.x, z: A.z, y: A.spring + A.rise + 10, r: 26, spread: 8 }, rng); K.updaters.push(g);
    yield 'arch';
  }
  const C = plan.cave; K.landmarks.push({ name: 'Tide-gate cave', x: C.mouthOut.x, y: 1, z: C.mouthOut.z });
  K.anchors.arches = plan.arches.map((A) => ({ id: A.id, x: A.x, z: A.z, W: A.W, spring: A.spring, rise: A.rise, tx: A.tx, tz: A.tz }));
  K.anchors.tideCave = { x: C.mouthOut.x, z: C.mouthOut.z };
}
/** cliffs.js buildFar: the arches as a few hundred triangles. */
export function gullFar(I, S, shp) {
  const plan = shp && shp.gull; if (!plan || !plan.arches.length) return [];
  const b = new S.Builder(5);
  for (const A of plan.arches) archMesh(S, b, A, 0);
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'far-arches';
  return [m];
}

// ---------------------------------------------------------------------------------------------------------------------
// Runtime: the tide-gate buttress (rock SDF), streamed in near the player
// ---------------------------------------------------------------------------------------------------------------------
const setMix = (out, a, b, t) => { const A = PP.C(a), B = PP.C(b), k = clamp(t, 0, 1); out[0] = A.r + (B.r - A.r) * k; out[1] = A.g + (B.g - A.g) * k; out[2] = A.b + (B.b - A.b) * k; };

export function createGullhaven({ world, state, player = null, ui, root, onPlace }) {
  const sh = world.field && world.field.shapes ? world.field.shapes.find((s) => s.I.id === GULL.id) : null;
  const plan = sh && sh.shape && sh.shape.gull;
  if (!plan) { console.info('Gullhaven places: cliffs.js shape hook missing; the arches and the tide-gate cave are skipped.'); return null; }
  const C = plan.cave, found = (id) => !!(state.g.found && state.g.found[id]);
  const mark = (id) => { if (!state.g.found || typeof state.g.found !== 'object') state.g.found = {}; state.g.found[id] = state.g.day || 1; state.save(); };

  // --- the rock: a chalk buttress against the cliff, hollowed into a grotto, with a low mouth and a crack in the roof
  const B = C.body, ch = C.chamber, mi = C.mouthIn, mo = C.mouthOut;
  const crack0 = { x: ch.x - C.rx * 2 + C.tx * 2.5, y: 4.4, z: ch.z - C.rz * 2 + C.tz * 2.5 }, crack1 = { x: crack0.x - C.rx * 1.5, y: 17, z: crack0.z - C.rz * 1.5 };
  const face = { x: mi.x + C.rx * 10.6, z: mi.z + C.rz * 10.6 };   // where the mouth opens in the rock face
  const local = (x, z) => { const ex = x - B.x, ez = z - B.z; return [ex * C.rx + ez * C.rz, ex * C.tx + ez * C.tz]; };
  function solid(x, y, z) {
    const [s, u] = local(x, z);
    const n = 1.3 * fbm3(x * 0.11, y * 0.09, z * 0.11);
    let rock = Math.hypot(s / 13, (y - 2) / 15, u / 16) * 13 - 13 + n;                               // the buttress
    rock = Math.max(rock, -(s + 11));                                                                 // flat against the cliff behind
    let hollow = sdEllipsoid(x, y, z, ch.x, ch.y, ch.z, 5.5, 4.0, 7.2) + 0.5 * noise3(x * 0.35, y * 0.35, z * 0.35);
    hollow = smin(hollow, sdCapsule(x, y, z, mi.x, mi.y, mi.z, mo.x, mo.y, mo.z, C.mouthR + 0.15 * noise3(x * 0.5, y * 0.5, z * 0.5)), 1.4);
    hollow = smin(hollow, sdCapsule(x, y, z, crack0.x, crack0.y, crack0.z, crack1.x, crack1.y, crack1.z, 0.55), 0.8);
    return ssub(rock, hollow, 1.0);
  }
  const color = (x, y, z, nx, ny, nz, L, out) => {
    const n = noise3(x * 0.3, y * 0.3, z * 0.3);
    if (y > 13 && ny > 0.55) setMix(out, '#7cae5c', '#93b86a', n + 0.5);
    else if (y > 1.4) setMix(out, '#e8e3d4', '#cdc6b4', n + 0.5);
    else if (y > -0.4) setMix(out, '#5a6a4a', '#3f5a3c', n + 0.5);              // the tide line: weed and wet chalk
    else setMix(out, '#9a9b90', '#6f746f', n + 0.5);
    if (L < 0.6 && y > 1.4) setMix(out, '#b4ad99', '#8d8878', n + 0.5);
  };
  const box = { x0: B.x - 18, x1: B.x + 18, z0: B.z - 18, z1: B.z + 18, y0: -9, y1: 19 };
  const box2 = { x0: Math.min(box.x0, mo.x - 3), x1: Math.max(box.x1, mo.x + 3), z0: Math.min(box.z0, mo.z - 3), z1: Math.max(box.z1, mo.z + 3) };
  const inBox = (x, y, z, pad = 0) => x > box2.x0 - pad && x < box2.x1 + pad && z > box2.z0 - pad && z < box2.z1 + pad && y > box.y0 - pad && y < box.y1 + pad;

  // --- the tide gate
  const tideNow = () => tideHeight(gameHours(state));
  let force = null;   // tests: true open, false shut
  const isOpen = () => (force != null ? force : tideNow() < GATE_OPEN_BELOW);
  const A0 = C.plug[0], A1 = C.plug[1];
  const plugSdf = (x, y, z) => sdCapsule(x, y, z, A0.x, A0.y, A0.z, A1.x, A1.y, A1.z, C.mouthR + 0.9);
  const inChamber = (p) => sdEllipsoid(p.x, p.y, p.z, ch.x, ch.y, ch.z, 6.2, 4.6, 7.8) < 0;
  const alongMouth = (p) => (p.x - mi.x) * C.rx + (p.z - mi.z) * C.rz;   // 0 at the inner end, ~15.5 at the outer

  // --- streaming
  const st = { state: 'far', gen: null, res: null, group: null, water: null, spray: null, chestMesh: null, glints: null };
  const clock = { t0: 0, ms: 5, over() { return performance.now() - this.t0 > this.ms; } };
  const waterMat = new THREE.MeshBasicMaterial({ color: '#5fb8c0', transparent: true, opacity: 0.78, depthWrite: false, side: THREE.DoubleSide });
  function* build() {
    const res = yield* meshSDF({ sdf: solid, x0: box2.x0, y0: box.y0, z0: box2.z0, x1: box2.x1, y1: box.y1, z1: box2.z1, h: 0.85, color, clock, decay: 0.86 });
    const group = new THREE.Group(); group.name = 'isx-tidegate';
    const m = new THREE.Mesh(res.geometry, rockMaterial()); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = true; group.add(m);
    // glow-worms in the roof, a light shaft through the crack
    const rng = mulberry(919), pts = [];
    for (let k = 0; k < 60 && pts.length < 3 * 34; k++) {
      const a = rng() * TAU, r = rng() * 0.8, x = ch.x + Math.sin(a) * 5.5 * r * 0.8, z = ch.z + Math.cos(a) * 6.5 * r * 0.8;
      let y = ch.y + 1; for (let j = 0; j < 40 && solid(x, y, z) > 0.05; j++) y += 0.12;
      if (y < ch.y + 4.6) pts.push(x, y - 0.06, z);
    }
    if (pts.length) group.add(PP.glowPoints(pts, '#8ff0ff', 0.16, 1));
    group.add(PP.lightShaft(mix(crack0.x, crack1.x, 0.5), 8, mix(crack0.z, crack1.z, 0.5), 0.4, 0.45, 1.5, '#fff4d6', 0.3));
    // the gate water: a sheet in the mouth that rises toward the roof as the tide comes in
    const wg = new THREE.PlaneGeometry(2 * C.mouthR + 1.4, 10.5).rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(wg, waterMat); water.rotation.y = Math.atan2(C.rx, C.rz);
    water.position.set(mi.x + C.rx * 5.2, 0, mi.z + C.rz * 5.2); water.renderOrder = 3; water.name = 'isx-gate-water'; group.add(water);
    // seen from outside, the flooded mouth: a sheet of sea filling the hole in the rock face (fades in as the tide rises)
    const curtain = new THREE.Mesh(new THREE.CircleGeometry(C.mouthR + 0.7, 20), new THREE.MeshBasicMaterial({ color: '#4fa6b4', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    curtain.position.set(face.x + C.rx * 0.6, mo.y, face.z + C.rz * 0.6); curtain.rotation.y = Math.atan2(C.rx, C.rz); curtain.renderOrder = 3; curtain.name = 'isx-gate-curtain'; group.add(curtain);
    const sprayG = new THREE.BufferGeometry(), sp = new Float32Array(40 * 3); sprayG.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    const spray = new THREE.Points(sprayG, new THREE.PointsMaterial({ color: '#f4fbff', size: 0.35, transparent: true, opacity: 0.85, depthWrite: false }));
    spray.frustumCulled = false; group.add(spray);
    // the chest on the beach (until taken)
    const cy = world.groundAt(C.chest.x, C.chest.z), cb = new PP.Batch(); PP.chest(cb, C.chest.x, cy, C.chest.z, C.th + Math.PI, 0.85, false);
    const chestMesh = cb.mesh(res.lightAt); group.add(chestMesh);
    return { group, water, spray, chestMesh, curtain, tris: res.tris + cb.tris };
  }
  function dispose() {
    if (st.state === 'live') {
      root.remove(st.group);
      st.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== rockMaterial() && o.material !== waterMat) o.material.dispose(); });
    }
    st.state = 'far'; st.gen = null; st.res = null; st.group = null;
  }

  // --- interactables: the chest and waiting out the tide
  const chestId = 'isx:gull:chest';
  const nearBeach = () => player && player.mode === 'walk' && Math.hypot(player.position.x - C.beach.x, player.position.z - C.beach.z) < 6;
  state.addInteractable({ id: 'isx-gull-chest', x: C.chest.x, z: C.chest.z, r: 2.0, label: 'E open the sea chest',
    enabled: () => st.state === 'live' && !found(chestId) && nearBeach(),
    use() {
      if (state.bagFull && state.bagFull()) { ui.toast('Your bag is full', 'Sell or drop something to make room before you open the chest.', true); return; }
      const where = state.addLoot({ speciesId: 'loot-moonstone', name: 'Moonstone', length: 0.04, weight: 0.05, loot: 'moonstone' });
      if (!where) { ui.toast('Your bag is full', 'Sell or drop something to make room before you open the chest.', true); return; }
      state.addMoney(220); mark(chestId);
      if (st.chestMesh) st.chestMesh.visible = false;
      ui.toast('The chest held 220 coins and a moonstone', 'Someone who knew these tides kept it dry above the waterline.');
      state.emit('change'); state.save();
    } });
  state.addInteractable({ id: 'isx-gull-wait', x: C.wait.x, z: C.wait.z, r: 4.2, label: 'E wait for the tide to fall',
    enabled: () => st.state === 'live' && !isOpen() && nearBeach(),
    use() {
      const T = gameHours(state), h = hoursUntilBelow(T, GATE_OPEN_BELOW - 0.05);
      state.advanceTime(h / 24 * DAY_SECONDS);
      ui.toast('You wait in the dark while the sea falls', `${h < 1 ? 'Less than an hour' : `About ${Math.round(h)} hours`} later the mouth of the cave is clear again.`);
    } });

  let said = { shut: -1e9, trapped: false, open: false }, sprayT = 0;
  const api = {
    plan, C,
    get open() { return isOpen(); },
    /** Tests: force the gate open (true) or shut (false); null follows the tide again. */
    forceGate(v) { force = v; },
    isLive: () => st.state === 'live',
    buildNow() { if (st.state === 'live') return; const g = build(); clock.ms = 1e9; clock.t0 = performance.now(); let s; do { s = g.next(); } while (!s.done); clock.ms = 5; finish(s.value); },
    places: [{ id: 'gull-gates', name: 'The arches of Gullhaven', kind: 'arch', x: plan.arches[0]?.x ?? GULL.x, z: plan.arches[0]?.z ?? GULL.z, get found() { return found('place:gull-gates'); } },
      { id: 'tidegate', name: 'Tide-gate cave', kind: 'cave', x: mo.x, z: mo.z, get found() { return found('place:tidegate'); } }],
    collide(p, r) {
      if (st.state !== 'live' || !inBox(p.x, p.y, p.z, r + 1)) return false;
      let moved = pushOut(solid, p, r);
      if (!isOpen() && plugSdf(p.x, p.y, p.z) < r + 0.2) {   // the tide fills the mouth: push back the way you came
        const a = alongMouth(p), mid = ((A0.x - mi.x) * C.rx + (A0.z - mi.z) * C.rz + (A1.x - mi.x) * C.rx + (A1.z - mi.z) * C.rz) / 2;
        const toward = a < mid ? -1 : 1, edge = toward < 0 ? (A0.x - mi.x) * C.rx + (A0.z - mi.z) * C.rz - (r + C.mouthR * 0.2) : (A1.x - mi.x) * C.rx + (A1.z - mi.z) * C.rz + (r + C.mouthR * 0.2);
        const d = edge - a; p.x += C.rx * d; p.z += C.rz * d; moved = true;
        const t = performance.now() / 1000;
        if (t - said.shut > 9) { said.shut = t; const h = hoursUntilBelow(gameHours(state), GATE_OPEN_BELOW); ui.toast('The tide fills the cave mouth', `The sea surges through to the roof. It will be passable again in ${h < 1 ? 'under an hour' : `about ${Math.round(h)} hours`}, at low tide.`, true); }
      }
      return moved;
    },
    solidAt(x, y, z) { return st.state === 'live' && inBox(x, y, z, 0.5) && solid(x, y, z) < 0.3; },
    airAt(p) { return st.state === 'live' && inChamber(p) && p.y > -1.0; },
    boatGround(x, z) {   // the buttress stands in the water: the boat treats it as land
      const [s, u] = local(x, z); return Math.hypot(s / 13, u / 16) < 1.05 || Math.hypot(x - mo.x, z - mo.z) < 4 ? 2 : null;
    },
    update(dt, t, focus) {
      const d = Math.hypot(focus.x - B.x, focus.z - B.z);
      if (st.state === 'far' && d < 320) { st.state = 'building'; st.gen = build(); }
      else if (st.state !== 'far' && d > 460) dispose();
      if (st.state === 'building') {
        clock.t0 = performance.now(); let s;
        try { s = st.gen.next(); } catch (e) { console.error('Tide-gate cave: build failed:', e); st.state = 'failed'; return; }
        if (s.done) finish(s.value);
      }
      if (st.state !== 'live') return;
      // gate water: from the sea surface at low tide to the roof at high tide; spray bursts while it is shut
      const tide = force === true ? -1 : force === false ? 1 : tideNow();
      const k = sm(GATE_OPEN_BELOW - 0.15, 0.75, tide), wy = mix(-0.05, mo.y + C.mouthR - 0.18, k);
      st.water.position.y = wy; st.water.visible = k > 0.03;
      st.curtain.material.opacity = 0.88 * sm(0.35, 0.9, k); st.curtain.visible = k > 0.35;
      const sp = st.spray.geometry.attributes.position.array, shut = !isOpen();
      sprayT += dt;
      for (let i = 0; i < 40; i++) {
        const ph = (t * 0.7 + i * 0.137) % 1, a = i * 2.39;
        sp[i * 3] = face.x + C.tx * Math.sin(a) * 1.4 + C.rx * ph * 1.8;
        sp[i * 3 + 1] = shut ? wy + Math.sin(ph * Math.PI) * (0.6 + 0.5 * Math.sin(a * 3)) : -10;
        sp[i * 3 + 2] = face.z + C.tz * Math.sin(a) * 1.4 + C.rz * ph * 1.8;
      }
      st.spray.geometry.attributes.position.needsUpdate = true;
      // places and messages
      if (player) {
        const p = player.position;
        if (inChamber(p) || Math.hypot(p.x - C.beach.x, p.z - C.beach.z) < 5) {
          if (!found('place:tidegate')) { mark('place:tidegate'); ui.toast('You found the tide-gate cave', 'A dry grotto behind a mouth the sea closes twice a day.'); onPlace && onPlace(api.places[1]); }
          if (shut && !said.trapped) { said.trapped = true; const h = hoursUntilBelow(gameHours(state), GATE_OPEN_BELOW); ui.toast('The tide has shut the way out', `There is air up here. The sea will fall again in ${h < 1 ? 'under an hour' : `about ${Math.round(h)} hours`}.`, true); }
          if (!shut) said.trapped = false;
        }
      }
    },
  };
  function finish(res) {
    st.res = res; st.group = res.group; st.water = res.water; st.spray = res.spray; st.chestMesh = res.chestMesh; st.curtain = res.curtain; st.state = 'live'; st.gen = null;
    st.chestMesh.visible = !found(chestId);
    root.add(res.group);
  }
  // the arches are found by sailing near them
  api.checkArches = (focus) => {
    if (found('place:gull-gates')) return;
    for (const A of plan.arches) if (Math.hypot(focus.x - A.x, focus.z - A.z) < 70) { mark('place:gull-gates'); ui.toast(`You found ${A.name.replace(/^The /, 'the ')}`, 'A chalk arch tall enough to sail a schooner through.'); onPlace && onPlace(api.places[0]); return; }
  };
  if (state.on) state.on('load', () => { if (st.chestMesh) st.chestMesh.visible = !found(chestId); });
  return api;
}
