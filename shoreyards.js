// Tidewright: a small boatyard by the landing of each home island, with its shipwright at work. "E talk to the shipwright" opens the same
// panel, prices and list as the island's trade counter does (trade-ui.js openYard, island-yards.js yardAt). The drawing is shoreyards-look.js.
// Cost: one mesh and one shipwright each, drawn only within DRAW_R; the lamp and the fires are one more mesh from dusk to dawn.
// createShoreyards({ scene, world, state, player, camera, trade, outposts, stalls }) -> { update(dt, t, focus), yards, group }
// Pure parts for node tests: placeYard(site, g, busy), yardJob(id, hour, t, rain), nextSpot.
import * as THREE from 'three';
import { makeKit } from './town-kit.js';
import { COVERS, coverOf } from './boom-cover.js';   // the shed's roof and lamps, for the camera
import { makeToonMaterial, SHARED } from './shared.js';
import { frameBudget } from './lod.js';
import { folkActs } from './folk-acts.js';
import { YARD_SITES, yardFrame, drawYard, yardColliders, yardSpots } from './shoreyards-look.js';

export const YARDS_TUNE = { drawR: 300, shadowR: 70, manR: 90, poseR: 60, talkR: 2.9, walk: 1.05, slot: 1, lampR: 11, lampK: 1.5, lampFar: [110, 150], half: [6.6, 5.8] };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const pal = (skin, shade, hair, shirt, shorts, accent) => ({ skin, skinShade: shade, hair, shirt, stripe: '#f1e8d6', trim: '#f1e8d6', shorts, shortsTrim: shorts, belt: '#4a3628', accent, hat: '#e2c98a', hatLight: '#f0dda8', hatEdge: '#a8854a' });
export const WRIGHTS = {
  atoll: { palette: pal('#9c6645', '#7f5034', '#3a3532', '#e9dfc4', '#7a5a3a', '#e0704a'), hair: 'crop', hat: false, top: 'camp', sleeve: 'short', legs: 'slops', feet: 'bare', build: 'broad', height: 1.02, face: { beard: 'full' } },
  volcano: { palette: pal('#7d5238', '#64402a', '#1c1816', '#8a4a38', '#3f3a38', '#d9822b'), hair: 'bun', hat: false, top: 'smock', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 1.0 },
  mangrove: { palette: pal('#8a5a3e', '#6e4630', '#8d877c', '#5f7f5a', '#5a4a3a', '#e3cfa0'), hair: 'crop', hat: 'hat', top: 'camp', sleeve: 'elbow', legs: 'slops', feet: 'bare', build: 'slight', height: 0.97, face: { beard: 'full' } },
  cays: { palette: pal('#b57a52', '#96603e', '#2a1f1a', '#3f77a8', '#efe6cf', '#e0a13a'), hair: 'headscarf', hat: false, top: 'camp', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', build: 'average', height: 0.99 },
  whalebone: { palette: pal('#e2ab86', '#c38a66', '#a4532e', '#5a6a4a', '#4a4038', '#5f9a86'), hair: 'plait', hat: false, top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'sturdy', height: 1.01 },
};

/** The spots a yard's shipwright goes to and what is done there, by the hour: work through the day, a bowl at noon, the reckoning by the lamp after dark. */
const DAY = [['hull', 'hammer'], ['saw', 'saw'], ['hull', 'watch'], ['bench', 'tend'], ['hull', 'hammer'], ['saw', 'saw'], ['bench', 'write']];
export function yardJob(id, hour, t, rain = 0) {
  if (hour >= 12 && hour < 13) return ['sit', 'eat'];
  if (hour < 6 || hour >= 19) return hour >= 19 && hour < 21.5 && Math.floor(t / 40) % 2 ? ['rest', 'pipe'] : ['bench', Math.floor(t / 31) % 3 === 2 ? 'lean' : 'write'];
  if (rain > 0.35) return ['bench', Math.floor(t / 28) % 2 ? 'write' : 'tend'];
  if (hour >= 18) return ['rest', 'pipe'];
  return DAY[Math.floor(t / 34 + id.length * 0.7) % DAY.length];
}
/** Does the yard at (x, z, ry) stand on a homestead building saved there? busy: [{ x, z, r }]. */
export const yardClear = (s, busy, half = YARDS_TUNE.half) => { const cs = Math.cos(s.ry), sn = Math.sin(s.ry); return !busy.some((b) => { const dx = b.x - s.x, dz = b.z - s.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return Math.hypot(Math.max(0, Math.abs(lx) - half[0]), Math.max(0, Math.abs(lz) - half[1])) < b.r; }); };
/** The yard's own place; where an old save has a building there, the nearest place along the shore that is as level. null: no room (the counter still opens the panel). */
export function placeYard(site, g, busy = []) {
  if (yardClear(site, busy)) return site;
  const cs = Math.cos(site.ry), sn = Math.sin(site.ry), fall = (s) => { let lo = 9e9, hi = -9e9; const c = Math.cos(s.ry), n = Math.sin(s.ry); for (const lx of [-6, -3, 0, 3, 6]) for (const lz of [-5, -2, 1, 4]) { const y = g(s.x + lx * c + lz * n, s.z - lx * n + lz * c); lo = Math.min(lo, y); hi = Math.max(hi, y); } return [lo, hi]; }, [, h0] = fall(site), d0 = h0 - fall(site)[0];
  for (let k = 1; k <= 14; k++) for (const sd of [1, -1]) for (const b of [0, 2, -2, 4]) { const lx = sd * k * 1.5, s = { ...site, x: site.x + lx * cs - b * sn, z: site.z - lx * sn - b * cs, moved: true }; if (!yardClear(s, busy)) continue; const [lo, hi] = fall(s); if (lo > 0.35 && hi - lo < d0 + 0.7) return s; }
  return null;
}

export function createShoreyards({ scene, world, state, player = null, camera = null, trade, outposts = null, stalls = null }) {
  const group = new THREE.Group(); group.name = 'shoreyards'; scene.add(group);   // (regiongate.js hides it away from the home sea)
  const T = YARDS_TUNE, yards = [], g = (x, z) => world.groundAt(x, z);
  if (stalls) stalls.yards = yards;   // homestead.js keeps new plots off them
  const mat = makeToonMaterial({ vertexColors: true }); mat.shadowSide = THREE.DoubleSide;   // (the sun's shadow bias is 0.24 m deep: cast by the far sides alone, a barrel's shadow began a step away from it)
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  /** What an old save has built by this landing: circles over each building. */
  function built(id) {
    const s = outposts && outposts.sites ? outposts.sites.find((q) => q.island === id) : null, H = state && state.g && state.g.homestead, at = s && H && H.sites && H.sites[s.id] && H.sites[s.id].at; if (!at) return [];
    const R = { house: 4.4, garden: 5.6, workshop: 4.0 }; return Object.entries(at).filter(([, a]) => Array.isArray(a)).map(([b, a]) => ({ x: s.x + a[0], z: s.z + a[1], r: R[b] ?? 4.5 }));
  }
  function drop(q) { if (q.cover) { COVERS.delete(q.cover); q.cover = null; } for (const k of ['mesh', 'lamps']) if (q[k]) { group.remove(q[k]); q[k].geometry.dispose(); q[k] = null; } }
  function place(id) {
    const site = placeYard(YARD_SITES[id], g, built(id)); let q = yards.find((y) => y.id === id); if (!site) { if (q) { drop(q); q.S = null; q.boxes = []; q.off = true; } return; }
    const S = yardFrame(site, g); if (q && q.S && Math.hypot(q.S.x - S.x, q.S.z - S.z) < 0.01) return; if (q) drop(q);
    else { q = { id, n: yards.length, mesh: null, lamps: null, rig: null, job: null, anim: null, st: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 }, t: id.length * 9, greet: -1, away: true, d: 1e9 }; yards.push(q);
      q.it = { id: 'shipwright-' + id, x: 0, z: 0, r: T.talkR, label: 'E talk to the shipwright', enabled: () => !q.off && !!q.S, use: () => trade.openYard(id) }; state.addInteractable(q.it); }
    q.off = false; q.S = S; q.boxes = yardColliders(id, S); q.spots = yardSpots(id, S); const b = q.spots.bench; q.man = { x: b.x, z: b.z, ry: b.ry, at: 'bench', way: [] }; q.it.x = b.x; q.it.z = b.z;
  }
  const placeAll = () => { for (const id in YARD_SITES) if (!trade.counters || trade.counters.some((c) => c.market === id && c.it)) place(id); };
  placeAll(); if (state.on) state.on('load', placeAll);
  function build(q) {
    const K = makeKit(g), Y = drawYard(K, q.id, q.S); q.lamp = [0, 1, 2].map((i) => Y.lamps.reduce((s, l) => s + l[i], 0) / Y.lamps.length);
    q.cover = coverOf(K.solid.pos, q.S.y, K.lampAt); if (q.cover) COVERS.add(q.cover);
    const mk = (L, col, m, name) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals(); geo.computeBoundingSphere(); const me = new THREE.Mesh(geo, m); me.name = name; me.matrixAutoUpdate = false; me.updateMatrix(); group.add(me); return me; };
    q.mesh = mk(K.solid, K.solid.col, mat, 'tw-yard-' + q.id); q.mesh.castShadow = q.mesh.receiveShadow = true;
    q.lamps = mk(K.glow, K.glow.lit, lampMat, 'tw-yard-lamps-' + q.id); q.lamps.renderOrder = 2; q.lamps.visible = false;
  }
  let rigMod = null, rigAsk = false;
  function wright(q, ms = 1) {
    if (!rigMod) { if (!rigAsk) { rigAsk = true; import('./character.js').then((m) => { rigMod = m; }).catch(() => {}); } return; }
    const look = WRIGHTS[q.id]; if (!q.job) q.job = rigMod.buildCharacterSteps({ ...look, kit: false });
    if (!q.job.step(ms)) return;   // (in slices: update() comes back every frame while one is being made)
    const rig = q.job.finish(); q.job = null; rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; }); rig.root.name = 'shipwright-' + q.id;
    q.rig = rig; q.anim = rigMod.createAnimator(rig); group.add(rig.root); q.fa = folkActs(scene).add(rig, q.anim, { look, kind: 'keeper', id: 'shipwright-' + q.id, seed: q.n + 7, kit: false, S: q.st });
  }
  // solid like the stalls and the outposts' buildings
  const near = (q, x, z, r) => q.S && Math.abs(x - q.S.x) < 9 + r && Math.abs(z - q.S.z) < 9 + r;
  if (world.boxesNear) { const o = world.boxesNear.bind(world); world.boxesNear = (x, z, r) => { const out = o(x, z, r); for (const q of yards) if (near(q, x, z, r)) for (const b of q.boxes) if (Math.hypot(b.x - x, b.z - z) < r + Math.hypot(b.hw, b.hd)) out.push(b); return out; }; }
  const rain = () => { const w = globalThis.__tw?.weather?.state; return w ? +w.rain || 0 : 0; };
  /** The shipwright's round: from one job to the next by the middle of the yard, never away from somebody who has come to talk. */
  function step(q, dt, busy, near) {
    const m = q.man, [spot, act] = yardJob(q.id, state.hour(), q.t, rain());
    if (!m.way.length && spot !== m.at && !busy) { m.way = [q.spots.hub, q.spots[spot]]; m.at = spot; }
    let v = 0;
    if (m.way.length) {
      const w = m.way[0], dx = w.x - m.x, dz = w.z - m.z, L = Math.hypot(dx, dz); v = near && busy ? 0 : T.walk;
      if (L <= Math.max(0.02, v * dt)) { m.x = w.x; m.z = w.z; m.way.shift(); } else if (v) { m.x += dx / L * v * dt; m.z += dz / L * v * dt; m.ry += wrap(Math.atan2(dx, dz) - m.ry) * Math.min(1, dt * 7); }
    } else m.ry += wrap(q.spots[m.at].ry - m.ry) * Math.min(1, dt * 5);
    q.st.speed = v; q.it.x = m.x; q.it.z = m.z; m.y = g(m.x, m.z);
    return m.way.length ? null : act;
  }
  // The lamp on what stands round it (hull, ribs, posts, shipwright, whoever comes): shared lamp slot 1, the Key's hut lamp, dark away from the Key
  // (sky.js). One set of numbers, no draw; taken only while it is free and given back at once.
  const WARM = new THREE.Color('#ffa64a'); let lit = null;
  function shine(k, t) {
    let b = null; for (const q of yards) if (q.S && q.lamp && q.d < T.lampFar[1] && (!b || q.d < b.d)) b = q;
    const hold = SHARED.lampHold || (SHARED.lampHold = []), P = SHARED.lampPos.vec[T.slot], C = SHARED.lampCol.vec[T.slot], a = b && k > 0 && group.visible && !(hold[T.slot] && !lit) ? k * clamp((T.lampFar[1] - b.d) / (T.lampFar[1] - T.lampFar[0]), 0, 1) : 0;
    if (a <= 0.001) { if (lit) { lit = null; hold[T.slot] = false; P.w = 0; C.set(0, 0, 0); } return; }
    lit = b; hold[T.slot] = true; const f = T.lampK * a * (0.96 + 0.04 * Math.sin(t * 8.3)); P.set(b.lamp[0], b.lamp[1], b.lamp[2], T.lampR); C.set(WARM.r * f, WARM.g * f, WARM.b * f);
  }
  let tick = 0;
  function update(dt = 0, t = 0, focus = null) {
    const p = focus || (camera && camera.position) || (player && player.position); if (!p) return;
    const k = Math.round(clamp((SHARED.night.value - 0.15) / 0.5, 0, 1) * 20) / 20; if (lampMat.opacity !== k) lampMat.opacity = k;
    if ((tick -= dt) <= 0) { tick = 0.4;
      for (const q of yards) { if (!q.S) continue; q.d = Math.hypot(p.x - q.S.x, p.z - q.S.z); if (!q.mesh && q.d < T.drawR + 60) frameBudget.run('shoreyards', 3, () => build(q), { d: Math.max(0, q.d - 80) }); if (q.mesh) { q.mesh.visible = q.d < T.drawR; q.mesh.castShadow = q.d < T.shadowR; } if (!q.rig && !q.job && q.d < T.manR + 40) frameBudget.run('shoreyards', 1, () => wright(q), { d: q.d }); } }
    shine(k, t);
    for (const q of yards) {
      if (q.lamps) q.lamps.visible = !!q.S && k > 0 && q.d < T.drawR;
      if (q.job) frameBudget.run('shoreyards', 1, (ms) => wright(q, ms), { d: q.d });
      const on = !!q.S && q.d < T.manR; if (q.rig && q.rig.root.visible !== on) { q.rig.root.visible = on; if (!on) folkActs(scene).keeper(q.fa, null, 0, dt, t, 0, 0, false); } if (!on) continue;
      const m = q.man, pp = player && player.position, dx = pp ? pp.x - m.x : 0, dz = pp ? pp.z - m.z : 0, dd = pp ? Math.hypot(dx, dz) : 99;
      q.t += dt; let act = step(q, dt, dd < 4.2, true);
      if (q.greet >= 0) q.greet += dt; if (dd < 7.5 && q.away) { q.away = false; q.greet = 0; } else if (dd > 14) { q.away = true; q.greet = -1; }
      if (!q.rig) continue; if (q.greet >= 0 && q.greet < 1.6 && act !== 'eat') act = 'wave';
      q.rig.root.position.set(m.x, m.y, m.z); q.rig.root.rotation.y = m.ry; if (q.d < T.poseR || !q.posed) { q.anim.update(dt, t, q.st); q.posed = true; }
      let lk = 0; if (dd < 8) { lk = wrap(Math.atan2(dx, dz) - m.ry); lk = Math.abs(lk) > 1.9 || (dd > 5 && (q.t % 9) > 4) ? 0 : clamp(lk, -1, 1); }
      folkActs(scene).keeper(q.fa, act, lk, dt, t, q.d, m.y);
    }
  }
  return { update, yards, place, placeAll, group };
}
