// Distance LOD for instanced scenery (performance pass, agent P).
// createChunkedInstances splits one big instanced set into square cells, one InstancedMesh per non-empty cell, so:
//  - frustum culling skips cells out of view (in the main pass and in the sun's shadow pass),
//  - each cell thins out with distance from the focus (instances are kept in their random scatter order, so drawing
//    only the first `count` of a cell is an even thinning, not a hole),
//  - beyond `lodD` a cell draws a cheaper geometry (same look from afar), beyond `farD` it is hidden.
// update(x, y, z) is cheap (a few float ops per cell, no allocation); call it every frame with the focus.
import * as THREE from 'three';
import { SKYLINE } from './skyline.js';
import { upTo } from './instup.js';
import { twinMaterial } from './shared.js';

// How far things keep their full shape, as a share of the usual distance: 1 on High and Ultra (nothing is changed by it then), less on Medium and Low
// (settings.js applyFx). Read by the scatter and chunks here, the fish (sealife.js) and the reef's schools (reef-life.js).
export const REACH_K = { k: 1 };


/**
 * @param {object} o
 *   geo, material: near geometry and material; lodGeo: cheaper geometry for far cells (optional, same attributes)
 *   matrices: Matrix4[] (one per instance), colors: Color[] | null
 *   cell: cell size in m (default 32); cast / receive: shadows; name: mesh name
 *   fullD: full density up to this distance; farD: hidden beyond; minK: density left at farD (0..1); lodD: switch to lodGeo
 *   yRange: [lo, hi] extra vertical extent added to each cell's box (instances are on the ground; their height)
 */
export function createChunkedInstances(o) {
  const cell = o.cell ?? 32, group = new THREE.Group(); group.name = o.name ?? 'chunked';
  const byKey = new Map();
  o.matrices.forEach((m, i) => {
    const e = m.elements, k = Math.floor(e[12] / cell) + ',' + Math.floor(e[14] / cell);
    let c = byKey.get(k); if (!c) byKey.set(k, c = []); c.push(i);
  });
  const chunks = [];
  for (const ids of byKey.values()) {
    const im = new THREE.InstancedMesh(o.geo, o.material, ids.length);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    ids.forEach((id, j) => {
      const m = o.matrices[id], e = m.elements; im.setMatrixAt(j, m);
      if (o.colors && o.colors[id]) im.setColorAt(j, o.colors[id]);
      x0 = Math.min(x0, e[12]); x1 = Math.max(x1, e[12]); y0 = Math.min(y0, e[13]); y1 = Math.max(y1, e[13]); z0 = Math.min(z0, e[14]); z1 = Math.max(z1, e[14]);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = !!o.cast; im.receiveShadow = o.receive ?? true; im.name = group.name;
    im.computeBoundingSphere();   // over all instances with the (larger) near geometry; kept when the geometry swaps
    const yr = o.yRange ?? [0, 2];
    chunks.push({ im, n: ids.length, x0, x1, y0: y0 + yr[0], y1: y1 + yr[1], z0, z1, count: ids.length, lod: false });
    group.add(im);
  }
  const fullD = o.fullD ?? 40, farD = o.farD ?? 150, minK = o.minK ?? 0.2, lodD = o.lodD ?? Infinity;
  const stats = { cells: chunks.length, shown: 0, instances: 0 };
  function update(x, y, z) {
    let shown = 0, inst = 0;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      const dx = x < c.x0 ? c.x0 - x : x > c.x1 ? x - c.x1 : 0;
      const dy = y < c.y0 ? c.y0 - y : y > c.y1 ? y - c.y1 : 0;
      const dz = z < c.z0 ? c.z0 - z : z > c.z1 ? z - c.z1 : 0;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) / REACH_K.k;
      if (d > farD) { c.im.visible = false; continue; }
      c.im.visible = true; shown++;
      const k = d <= fullD ? 1 : 1 - (1 - minK) * (d - fullD) / (farD - fullD);
      const count = Math.max(1, Math.round(c.n * k));
      if (count !== c.count) { c.count = count; c.im.count = count; }
      const lod = !!o.lodGeo && d > lodD;
      if (lod !== c.lod) { c.lod = lod; c.im.geometry = lod ? o.lodGeo : o.geo; }
      inst += count;
    }
    stats.shown = shown; stats.instances = inst;
  }
  function dispose() { for (const c of chunks) c.im.dispose(); }
  return { group, update, stats, chunks, dispose };
}

/** Matrices and colours out of an existing InstancedMesh (to re-split it with createChunkedInstances). */
export function instancesOf(im) {
  const matrices = [], colors = im.instanceColor ? [] : null;
  for (let i = 0; i < im.count; i++) {
    matrices.push(im.getMatrixAt(i, new THREE.Matrix4()));
    if (colors) colors.push(im.getColorAt(i, new THREE.Color()));
  }
  return { matrices, colors };
}

// ───────────────────────── one frame's building time, shared: the build ledger (Phase 11, task 1.4) ─────────────────────────
// Many modules build in time slices (terrain tiles, islands, the town, the reefs, the kelp, the map...). Each used to keep
// its own few milliseconds a frame, so when several had work in the same frame the slices added up to a hitch. Now they all
// take their slice from this one ledger:
//   frameBudget.begin()                 top of the frame (index.html frame() and advance())
//   const ms = frameBudget.take(name, own)   ms of building this taker may START this frame (0: skip this frame)
//   ...build in steps while the elapsed time is under ms...
//   frameBudget.spend(name)             records what it really spent (measured since take, less any taker run inside it)
// or frameBudget.run(name, own, (ms) => ...), or frameBudget.lazy(name, own) for a taker that only learns part-way through
// its update whether it has work (it takes on the first .ms()).
// - Actual spend, not the grant: a generator step cannot be interrupted (world.js island steps, corals.js steps of up to
//   5 ms), so the ledger books what each taker really used, and the takers after it get that much less.
// - Priority by what the player will see: take(name, own, { d, seen }) says how far (m) from the focus the thing being
//   built is, and whether it is in view (a view halves the distance). A NEAR taker (within 400 m) is not refused (it
//   gets at least the 1 ms floor, as every slicer did before the ledger) until the frame is `capMs` (6) over budget: then
//   only the nearest near taker still starts, the others wait a frame. If it built last frame, its whole ask stays
//   reserved from the far takers until it has taken, wherever it runs in the frame. Far takers (the veil, distant reefs,
//   decoration, the map) share what is left, nearest first: one that built last frame keeps its floor reserved from the
//   further ones. A taker that gives no distance gets its usual one (REACH: terrain 0, decoration 1000 m, the map 5000 m).
// - Starvation: a taker refused for `starve` (30) frames in a row goes first: its floor is reserved from everyone else until it
//   has taken (its floor: a starved taker must not shut out the near ones in turn), and it gets at least the floor
//   even in a frame that is already over. While the busy run lasts it goes first
//   again every `refeed` + 1 (4) frames; any ordinary grant resets it.
// - world.js (terrain tiles, then the island being built) runs first and keeps its own rule (the tiles get 2 ms while an
//   island builds): it takes as a free taker, booked but not cut, so it builds exactly as fast as before and everyone after
//   it shares what it left, as with the old FRAME_WORK. A teleport or a loading screen takes free too.
// - Turns: a taker costs its grant and what its steps lately ran past it (extra). A near one whose steps run a millisecond or more past their grant
//   waits when that does not fit in what is left of the frame, or when another has waited longer; so two of them do not land in one frame, they go round
//   in turn, and none waits more than queueMax frames. One that keeps to its grant never waits. (The island being built takes part: { free, turns };
//   it waits one frame at most.)
// - Generators with their own clocks (shore.js makePace, island-life.js newPace, guides.js clockFor) also stop at their
//   next yield once frameBudget.over() says the running taker used its grant (never for a free taker: world.js island
//   builds keep their own 3 ms chunks, so an island loads exactly as on main).
// - A taker that takes twice with no begin() between (a test calling update() in a loop) starts a new frame itself.
/** Distance (m) a taker counts as when it gives none: what it builds is usually that far from the player. */
export const REACH = { terrain: 0, islands: 0, town: 0, refit: 0, 'island-life': 0, guides: 300, reef: 300, 'reef-life': 300, wrecks: 400, 'kelp-props': 400,
  corals: 300, 'coral-life': 300, zones: 1000, kelp: 1000, critters: 1000, 'guides-site': 1500, landproxy: 2000, veil: 3000, map: 5000 };
export const NEAR_M = 400;
export function createBuildLedger({ frameMs = 6, floorMs = 1, starve = 30, refeed = 3, nearM = NEAR_M, capMs = frameMs, overMs = 1, queueMax = 4, reach = REACH, now = () => performance.now() } = {}) {
  const takers = new Map(), stack = [];
  let frame = 1, spent = 0, budget = frameMs;
  const stats = { frame: 1, spent: 0, budget: frameMs, frames: 0, over: 0, worst: 0, takers: {} };
  function get(name) {
    let T = takers.get(name);
    if (!T) {
      const base = name.split(':')[0];
      T = { name, base: reach[base] ?? 1000, key: 0, near: false, free: false, frame: 0, own: 0, grant: 0, hungry: 0, spent: 0, total: 0, max: 0, granted: 0, refused: 0, firsts: 0, peak: 0, last: 0, extra: 0, waited: 0 };
      takers.set(name, T); stats.takers[name] = T;
    }
    return T;
  }
  // what others have reserved this frame, as seen by taker T: near takers still to come keep their whole ask from the far
  // ones (and from near ones further off); far ones keep their floor from those further off; a starved one keeps its floor
  function reserved(T) {
    let r = 0;
    for (const U of takers.values()) {
      if (U === T || U.frame === frame || U.frame !== frame - 1) continue;   // took already this frame, or had no work last frame
      if (U.near) { if (!T.near || U.key < T.key) r += U.own; }
      else if (T.near) continue;                                            // a near taker does not wait for far ones
      else if (U.hungry >= starve || U.key < T.key) r += Math.min(floorMs, U.own);
    }
    return r;
  }
  // the nearest near taker with work (this frame or last): the one the over-spend cap never stops
  function nearest(T) {
    for (const U of takers.values()) if (U !== T && U.near && !U.free && U.frame >= frame - 1 && U.key < T.key) return false;   // free ones are not capped
    return true;
  }
  // another taker that has waited longer than this one and has not taken yet in this frame: the frame is its, unless both fit
  function turnOf(T) { for (const U of takers.values()) if (U !== T && U.waited > T.waited && U.frame === frame - 1 && U.extra >= 1 && U.peak + T.peak > budget + overMs) return true; return false; }
  // the island being built leaves a frame only to a taker whose steps are long just now (last: a peak that is soon forgotten): every frame it gives away it is complete later
  function islandWaits(T) { if (T.last >= 2) for (const U of takers.values()) if (U !== T && U.waited > 0 && U.frame === frame - 1 && U.last >= 4 && U.last + T.last > budget + 2) return true; return false; }
  /** Must T leave this frame to others? What was built already and its next step do not fit in one, or somebody has waited longer. */
  const leaves = (T, g) => T.waited < queueMax && T.extra >= 1 && ((spent >= 1 && spent + g + T.extra > budget + overMs) || turnOf(T));
  const L = {
    stats, nearM,
    /** Start a frame: `ms` of building for every taker together. */
    begin(ms = frameMs) {
      if (spent > budget) stats.over++;
      if (spent > stats.worst) stats.worst = spent;
      stats.frames++;
      frame++; spent = 0; budget = ms; stack.length = 0;
      stats.frame = frame; stats.spent = 0; stats.budget = ms;
    },
    /** ms this taker may start building for now (0: none this frame). Pair with spend(name). opt: { d, seen, free } or
     *  true for free: a teleport or a loading screen (the caller's own big budget), booked but outside the rules. */
    take(name, own, opt = false) {
      const T = get(name), o = typeof opt === 'object' && opt ? opt : { free: !!opt };
      if (T.frame === frame) L.begin(budget);   // a second take in one frame: there was no begin(), so this is a new frame
      if (T.frame < frame - 1) { T.hungry = 0; T.waited = 0; }    // it had no work for a while: a fresh start
      T.frame = frame; T.own = own; T.free = !!o.free;
      T.key = (Number.isFinite(o.d) ? Math.max(0, o.d) : T.base) * (o.seen ? 0.5 : 1); T.near = T.key <= nearM;
      let g;
      if (o.free) {   // a free taker that asks for turns (the island being built) leaves this frame to a long-stepping near one that waited for it
        const waits = !!o.turns && !T.waited && islandWaits(T);
        g = waits ? 0 : own; T.waited = waits ? 1 : 0;
      }
      else {
        const least = Math.min(floorMs, own), first = T.hungry >= starve;
        // over-spend cap: once the frame is `capMs` past its budget, only the nearest near taker (and a starved one) still
        // starts; the other near takers wait for the next frame, so near work spreads over frames instead of piling up
        const capped = T.near && !first && spent - budget >= capMs && !nearest(T);
        // one long step a frame (Turns, above)
        g = Math.min(own, budget - spent - (first ? 0 : reserved(T)));
        const waits = !first && leaves(T, Math.max(least, g));
        if (capped || waits) g = 0;
        else if (T.near || first) g = Math.max(least, g);
        else if (g < least) g = 0;
        T.waited = g > 0 ? 0 : waits ? T.waited + 1 : T.waited;
        if (first) T.firsts++;
        // fed: hunger resets, except after going first, when it drops back only REFEED frames: a far taker shut out by a
        // long run of busy frames then builds every REFEED + 1 frames, not every 31
        if (first) T.hungry = Math.max(0, starve - refeed); else if (g > 0) T.hungry = 0; else { T.hungry++; T.refused++; }
      }
      T.grant = g; if (g > 0) T.granted++;
      stack.push({ T, t0: now(), g, inner: 0, free: !!o.free });
      return g;
    },
    /** Book what the taker really spent: `ms`, or the time since its take() less the takers that ran inside it. */
    spend(name, ms) {
      const T = get(name);
      let k = stack.length - 1; while (k >= 0 && stack[k].T !== T) k--;
      if (k >= 0) { const e = stack[k]; if (ms == null) ms = now() - e.t0 - e.inner; stack.splice(k, 1); }
      if (!(ms > 0)) ms = 0;
      for (const e of stack) e.inner += ms;   // takers this one ran inside do not count it twice
      spent += ms; stats.spent = spent;
      T.spent = ms; T.total += ms; if (ms > T.max) T.max = ms; if (T.grant > 0) { T.peak = Math.max(ms, T.peak * 0.97); T.last = Math.max(ms, T.last * 0.9); T.extra = Math.max(ms - T.grant, T.extra * 0.97); }
      return ms;
    },
    /** take, fn(ms) when there is a grant, spend. Returns the grant. */
    run(name, own, fn, opt = false) {
      const g = L.take(name, own, opt);
      try { if (g > 0) fn(g); } finally { L.spend(name); }
      return g;
    },
    /** A taker that takes on first use: ms() is the grant, left() what is left of it, done() books the spend (if it took). */
    lazy(name, own, opt = false) {
      let g = null, t0 = 0;
      return {
        ms() { if (g === null) { g = L.take(name, own, opt); t0 = now(); } return g; },
        left() { return Math.max(0, this.ms() - (now() - t0)); },
        get taken() { return g !== null; },
        done() { if (g !== null) L.spend(name); },
      };
    },
    /** true when the taker now running has used up its grant (for generators that pace themselves). */
    over() { const e = stack[stack.length - 1]; return !!e && !e.free && now() - e.t0 - e.inner > e.g; },   // a free taker keeps its own pace
    /** This frame's grant as a share of a 60 Hz one (1 at 60 Hz and slower, down to a third): the free takers with a budget of their own
     *  (world.js: the terrain, the island being built) scale it by this, so they too build about as many ms a second on a fast screen. */
    get share() { return Math.min(1, budget / frameMs); },
    /** ms left in this frame for everyone. */
    left() { return Math.max(0, budget - spent); },
    get frame() { return frame; },
    get spent() { return spent; },
  };
  return L;
}
/** The game's one ledger. */
export const frameBudget = createBuildLedger();

// ───────────────────────── shadows only near the focus (Phase 4 performance pass) ─────────────────────────
// One InstancedMesh for a whole island (all its gorse, all its rocks) is one draw call, but its bounding sphere covers the
// island, so the sun's shadow pass draws every instance although the shadow map only covers a box around the focus.
// shadowNear(im) stops `im` casting and returns a second InstancedMesh that holds only the instances inside the shadow box
// and is drawn in the shadow pass alone (its instance count is zero while the main pass runs, so it costs no draw call
// and no triangles there). The look does not change: the same instances cast the same shadows as before.
const _sx = new THREE.Vector3(), _sy = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
let _sun = null;
function shadowHalf(obj) {   // half width of the sun's shadow box (the directional light in the scene; 90 m if none is found)
  if (_sun && _sun.parent) return _sun.shadow.camera.right;
  let root = obj; while (root.parent) root = root.parent;
  _sun = null; root.traverse((o) => { if (!_sun && o.isDirectionalLight && o.castShadow) _sun = o; });
  return _sun ? _sun.shadow.camera.right : 90;
}
/** The sun's shadow box half width, for callers that cull their own casters (terrain.js). */
export const sunShadowHalf = shadowHalf;
// Shadow stand-ins are kept out of every pass but the sun's shadow pass (performance package A). They sit on their own layer,
// which no camera has; hookShadowPass(renderer) lets the shadow pass see that layer while it runs (three's shadow pass tests
// each caster against the viewing camera's layers). The main pass then never lists them: no empty draw, and no switch of the
// visible mesh's material to an instanced variant and back (three re-resolved its program every frame for that). The shadow
// pass draws them exactly as before: same objects, same order, same depth materials. Without the hook (a page that never
// calls it) they stay on layer 0 and hide themselves in the main pass with a count of zero, as before.
export const SHADOW_ONLY_LAYER = 30;
let _shadowHooked = false;
// Every caster without a depth material of its own shares the one inside three's shadow pass, and three chooses that one's program anew each time
// an instanced caster follows a plain one, or a skinned one either (6 to 10 times a frame, 45 kB of garbage). While the pass runs, such a mesh
// answers with a depth material for its own kind instead: the same settings, so the same programs and the same shadow. A cut-out leaf (alpha
// test), a cut or a displaced surface still gets the copy three makes for it.
let _depthOn = false; const _depths = [];
function depthOfKind(o) {
  const m = o.material; if (Array.isArray(m) ? m.some(ownDepth) : ownDepth(m)) return undefined;
  const g = o.geometry.morphAttributes, k = (o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0) + (o.isSkinnedMesh ? 4 : 0) + (g.position || g.normal || g.color ? 8 : 0);
  return _depths[k] ??= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
}
const ownDepth = (m) => !m || (m.alphaTest > 0 && !!(m.map || m.alphaMap)) || !!m.displacementMap || (m.clipShadows === true && m.clippingPlanes?.length > 0);
Object.defineProperty(THREE.Mesh.prototype, 'customDepthMaterial', { configurable: true, get() { return _depthOn ? depthOfKind(this) : undefined; },
  set(v) { Object.defineProperty(this, 'customDepthMaterial', { value: v, writable: true, enumerable: true, configurable: true }); } });
/** Once, with the game's renderer, before anything builds a stand-in (index.html). */
export function hookShadowPass(renderer) {
  const sm = renderer && renderer.shadowMap;
  if (!sm || sm.twShadowOnlyHook) { _shadowHooked = !!sm; return; }
  const render = sm.render;
  sm.render = function (lights, scene, camera) {
    if (!camera || !camera.layers) return render.call(this, lights, scene, camera);
    const mask = camera.layers.mask;
    camera.layers.enable(SHADOW_ONLY_LAYER); _depthOn = true;
    try { return render.call(this, lights, scene, camera); } finally { camera.layers.mask = mask; _depthOn = false; }
  };
  sm.twShadowOnlyHook = true; _shadowHooked = true;
}
function shadowPassOnly(m) { if (_shadowHooked) m.layers.set(SHADOW_ONLY_LAYER); }
/**
 * A mesh that is drawn in the sun's shadow pass only: a cheaper stand-in caster for something whose own mesh stops casting.
 * It is an InstancedMesh with one instance whose count is zero while the main pass runs (no draw call, no triangles there).
 */
export function shadowOnly(geometry, material) {
  const m = new THREE.InstancedMesh(geometry, material, 1);
  m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; m.matrixAutoUpdate = false;
  m.onBeforeRender = () => { m.count = 0; }; m.onAfterRender = () => { m.count = 1; };
  m.raycast = () => {};   // not a thing in the world: rays (aiming, picking) pass through
  shadowPassOnly(m);
  return m;
}
/**
 * @param {THREE.InstancedMesh} im  a static instanced set that casts shadows (its matrices are not changed)
 * @param {object} o  pad: extra margin in m (covers the focus moving between refreshes); move: refresh after the focus moved this far
 * @returns {{ mesh, update(focus, sunDir), stats }}  add `mesh` beside `im`; call update every frame (cheap unless it refreshes)
 */
export function shadowNear(im, o = {}) {
  // a copy of the matrices: lodSplit (below) re-packs im's own array into near and far instances
  const n = im.count, src = Float32Array.from(im.instanceMatrix.array.subarray(0, n * 16)), pad = o.pad ?? 10, move = o.move ?? 6;
  (im.userData.srcs ||= []).push(src);   // homestead.js clears a building's ground through these
  im.castShadow = false;
  if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere();
  const bs = im.geometry.boundingSphere, gr = bs.radius + bs.center.length();
  // per instance: position and reach (the geometry's radius times the largest scale)
  const reach = new Float32Array(n);
  for (let i = 0; i < n; i++) { const q = i * 16; reach[i] = gr * Math.sqrt(Math.max(src[q] ** 2 + src[q + 1] ** 2 + src[q + 2] ** 2, src[q + 4] ** 2 + src[q + 5] ** 2 + src[q + 6] ** 2, src[q + 8] ** 2 + src[q + 9] ** 2 + src[q + 10] ** 2)); }
  const mesh = new THREE.InstancedMesh(im.geometry, im.material, n);
  if (im.customDepthMaterial) mesh.customDepthMaterial = im.instanceColor ? twinMaterial(im.customDepthMaterial, 'inst') : im.customDepthMaterial;   // (these have no colours: a material they share with a set that has is chosen anew at every turn)
  mesh.name = 'shadow-' + im.name; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(im.matrix);
  let live = 0;
  mesh.onBeforeRender = () => { mesh.count = 0; };          // main pass: draw nothing
  mesh.onAfterRender = () => { mesh.count = live; };
  mesh.raycast = () => {};
  shadowPassOnly(mesh);
  const stats = { n, near: 0, refreshes: 0 };
  let lx = Infinity, lz = Infinity, sdx = 0, sdy = 0, sdz = 0;
  function update(focus, sunDir) {
    const dx = focus.x - lx, dz = focus.z - lz;
    if (dx * dx + dz * dz < move * move && sunDir.x * sdx + sunDir.y * sdy + sunDir.z * sdz > 0.9998) return;
    lx = focus.x; lz = focus.z; sdx = sunDir.x; sdy = sunDir.y; sdz = sunDir.z;
    const half = shadowHalf(im) + pad + move;
    // the shadow camera's axes, as three's lookAt builds them (it looks down the sun direction, up = +y)
    _sx.crossVectors(_up, sunDir); if (_sx.lengthSq() < 1e-8) _sx.set(1, 0, 0); _sx.normalize(); _sy.crossVectors(sunDir, _sx);
    const dst = mesh.instanceMatrix.array, ax = _sx.x, az = _sx.z, bx = _sy.x, by = _sy.y, bz = _sy.z;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const q = i * 16, rx = src[q + 12] - lx, ry = src[q + 13], rz = src[q + 14] - lz, r = half + reach[i];
      const u = rx * ax + rz * az; if (u > r || u < -r) continue;
      const v = rx * bx + ry * by + rz * bz; if (v > r || v < -r) continue;
      const d = k * 16; for (let j = 0; j < 16; j++) dst[d + j] = src[q + j];
      k++;
    }
    live = k; mesh.count = k; mesh.visible = k > 0; mesh.instanceMatrix.needsUpdate = true;
    stats.near = k; stats.refreshes++;
  }
  return { mesh, update, stats };
}

// ───────────────────────── a cheaper geometry far from the focus (Phase 6 performance pass) ─────────────────────────
// The island scatter (gorse, heath, tussock...) is one InstancedMesh per kind for the whole island, drawn with its full
// geometry however far away the instance is. From the Gullhaven harbour most of the cliffs' bushes are 250 m and more away,
// where a 400-triangle bush covers a few pixels. lodSplit(im, lodGeo) keeps in `im` only the instances within nearD of the
// focus and draws the others in a second InstancedMesh with lodGeo (same attributes and material, fewer leaf cards).
// It re-packs when the focus has moved `move` metres: a copy of at most a few thousand matrices, no allocation.
/**
 * @param {THREE.InstancedMesh} im  a static instanced set (its matrices are not changed elsewhere; shadowNear copies them first)
 * @param {THREE.BufferGeometry} lodGeo  the far geometry
 * @param {object} o  nearD: full geometry within this distance (m, on the ground plane); move: re-pack after the focus moved this far;
 *                   farD: past this distance the instance is not drawn at all (default: always drawn; small ground plants on the
 *                   big islands, which no screen resolves past a few hundred metres)
 * @returns {{ mesh, update(focus), hide(bool), stats }}  add `mesh` beside `im`; hide() replaces setting im.visible
 */
export function lodSplit(im, lodGeo, o = {}) {
  const n = im.count, nearD = o.nearD ?? 170, move = o.move ?? 12, D2 = nearD * nearD, F2 = (o.farD ?? Infinity) ** 2;
  const srcM = Float32Array.from(im.instanceMatrix.array.subarray(0, n * 16));
  (im.userData.srcs ||= []).push(srcM);
  const srcC = im.instanceColor ? Float32Array.from(im.instanceColor.array.subarray(0, n * 3)) : null;
  const mesh = new THREE.InstancedMesh(lodGeo, im.material, n);
  if (srcC) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
  if (im.customDepthMaterial) mesh.customDepthMaterial = im.customDepthMaterial;
  mesh.name = im.name + '-far'; mesh.castShadow = im.castShadow; mesh.receiveShadow = im.receiveShadow;
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(im.matrix);
  if (!im.boundingSphere) im.computeBoundingSphere();
  mesh.boundingSphere = im.boundingSphere.clone();   // over every instance: the sets only re-pack, so it still holds both
  mesh.count = 0; mesh.visible = false;
  const nm = im.instanceMatrix.array, nc = srcC ? im.instanceColor.array : null, fm = mesh.instanceMatrix.array, fc = srcC ? mesh.instanceColor.array : null;
  const stats = { n, near: n, far: 0, hid: 0, refreshes: 0 };
  let lx = Infinity, lz = Infinity, packedK = 1, hidden = false, nNear = n, nFar = 0, serial = -1;
  // what the land hides (skyline.js) goes behind the others in each array and is not drawn. Only a set that throws no shadow itself (shadowNear took
  // that over), or its shadow would go with it. reach: how far a plant or stone goes from its foot, blown by the wind too
  const land = !im.castShadow, reach = land ? new Float32Array(n) : null, where = new Uint8Array(n);
  if (land) { if (!im.geometry.boundingSphere) im.geometry.computeBoundingSphere(); const bs = im.geometry.boundingSphere, gr = (bs.radius + bs.center.length()) * 1.05; for (let i = 0; i < n; i++) { const q = i * 16; reach[i] = 0.4 + gr * Math.sqrt(Math.max(srcM[q] ** 2 + srcM[q + 1] ** 2 + srcM[q + 2] ** 2, srcM[q + 4] ** 2 + srcM[q + 5] ** 2 + srcM[q + 6] ** 2, srcM[q + 8] ** 2 + srcM[q + 9] ** 2 + srcM[q + 10] ** 2)); } }
  const show = () => { im.visible = !hidden && nNear > 0; mesh.visible = !hidden && nFar > 0; };
  function write(w, dm, dc, k) {   // those of kind w into the array from k on
    for (let i = 0; i < n; i++) {
      if (where[i] !== w) continue;
      const q = i * 16, d = k * 16; for (let j = 0; j < 16; j++) dm[d + j] = srcM[q + j];
      if (dc) { const e = k * 3, c = i * 3; dc[e] = srcC[c]; dc[e + 1] = srcC[c + 1]; dc[e + 2] = srcC[c + 2]; }
      k++;
    }
    return k;
  }
  function pack(focus) {
    lx = focus.x; lz = focus.z; serial = SKYLINE.serial; packedK = REACH_K.k; const kk = packedK * packedK, N2 = D2 * kk;
    const see = land && SKYLINE.ok; let hid = 0, same = im.userData.all !== undefined;
    for (let i = 0; i < n; i++) {
      const q = i * 16, rx = srcM[q + 12] - lx, rz = srcM[q + 14] - lz, d2 = rx * rx + rz * rz, near = d2 < N2;
      if (!near && d2 > F2) { if (where[i] !== 4) { where[i] = 4; same = false; } continue; }
      const h = see && SKYLINE.hides(srcM[q + 12], srcM[q + 14], reach[i], srcM[q + 13] + reach[i]); if (h) hid++;
      const w = (near ? 0 : 1) + (h ? 2 : 0); if (where[i] !== w) { where[i] = w; same = false; }
    }
    if (same) return;   // (the same ones in the same places: nothing to send)
    const a = write(0, nm, nc, 0), b = write(1, fm, fc, 0);
    im.userData.all = hid ? write(2, nm, nc, a) : a; mesh.userData.all = hid ? write(3, fm, fc, b) : b;   // (all: with the hidden ones, for who reads where things stand)
    nNear = a; nFar = b; im.count = a; mesh.count = b;
    upTo(im.instanceMatrix, a); upTo(mesh.instanceMatrix, b);
    if (srcC) { upTo(im.instanceColor, a); upTo(mesh.instanceColor, b); }
    stats.near = a; stats.far = b; stats.hid = hid; stats.refreshes++;
    show();
  }
  /** may: false when others packed in this frame already (it then waits, unless it was never packed or has waited for long). Returns whether it packed. */
  function update(focus, may = true) {
    const dx = focus.x - lx, dz = focus.z - lz, d2 = dx * dx + dz * dz;
    if (packedK !== REACH_K.k) { pack(focus); return true; }   // (another graphics setting: once)
    if (d2 < move * move && (!land || serial === SKYLINE.serial)) return false;
    if (!may && d2 < move * move * 2.25) return false;
    pack(focus); return true;
  }
  /** The skyline no longer holds: what it hid is drawn again, now. */
  function reveal(focus) { if (stats.hid && !SKYLINE.ok) pack(focus); }
  function hide(h) { hidden = !!h; show(); }
  return { mesh, update, reveal, hide, stats };
}

// ───────────────────────── the frame's one matrix update (perf review 2, P2-01 a) ─────────────────────────
// updateShownMatrices(scene) is index.html's scene.updateMatrixWorld() (fx.prepass), with one difference: a hidden object's
// subtree is not walked. Nothing hidden is drawn (three's projectObject stops at the first hidden ancestor), so the picture
// is the same; the frame an object is shown again its whole subtree is composed (force), as three would have composed it.
// For every visible object the walk is three's Object3D.updateMatrixWorld step for step (same calls, same order).
// A hidden subtree with a bone in it is walked as before: a skeleton reads its bones whatever their .visible (character.js
// hides gear by hiding its bone) and a hidden rig's animator reads its head (both found by the dev pass below).
// What it costs: code that reads .matrix or .matrixWorld of a hidden object, without getWorldPosition or
// updateWorldMatrix, reads the values of the last frame it was shown. A dev pass finds such code:
// shownMatrices.check = createMatrixCheck() recomputes every skipped matrix the old way after each update and traps every
// stale one until the next frame, listing who read it (tests/perf/shown-matrix-node.mjs, $S probe). Objects some code
// does read while hidden are named in KEEP_HIDDEN and updated as before. shownMatrices.skip = false is the old update.
/** Names of hidden objects whose matrices some code reads (found by the dev pass); they are updated while hidden. */
export const KEEP_HIDDEN = new Set([]);
const BASE_UMW = THREE.Object3D.prototype.updateMatrixWorld;
export const shownMatrices = { skip: true, rigs: true, keep: KEEP_HIDDEN, check: null, stack: [], stats: { walked: 0, skipped: 0, reshown: 0, scanned: 0 } };
// a subtree with bones in it: a skeleton reads its bones' world matrices whatever their .visible (character.js hides a piece of
// gear by hiding its bone, which then scales it away), and a hidden rig's animator reads its head (character.js updateSecondary)
function holdsBones(o, S) {
  const st = S.stack; let n = 0; st[n++] = o;   // (a stack kept between frames and never shortened: no garbage)
  while (n > 0) {
    const q = st[--n]; st[n] = null; S.stats.scanned++;
    if (q.isBone) { while (n > 0) st[--n] = null; return true; }
    const ch = q.children; for (let i = 0; i < ch.length; i++) st[n++] = ch[i];
  }
  return false;
}
function walkShown(o, force, S) {
  if (o.visible === false && !S.keep.has(o.name) && !(S.rigs && holdsBones(o, S))) {
    o.__twMwStale = true; S.stats.skipped++;
    if (S.check) S.check.skipped(o);
    return;
  }
  if (o.__twMwStale === true) { o.__twMwStale = false; force = true; S.stats.reshown++; }   // shown again: compose it all
  if (o.updateMatrixWorld !== BASE_UMW) { o.updateMatrixWorld(force); return; }   // a camera, a bone set, a helper: three's own
  S.stats.walked++;
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.parent === null) o.matrixWorld.copy(o.matrix);
    else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
    o.matrixWorldNeedsUpdate = false;
    force = true;
  }
  const children = o.children;
  for (let i = 0, l = children.length; i < l; i++) {
    const child = children[i];
    if (child.matrixWorldAutoUpdate === true || force === true) walkShown(child, force, S);
  }
}
/** The frame's matrix update: scene.updateMatrixWorld() without the hidden subtrees (see above). */
export function updateShownMatrices(scene, S = shownMatrices) {
  if (!S.skip) { scene.updateMatrixWorld(); return; }
  S.stats.walked = S.stats.skipped = S.stats.reshown = S.stats.scanned = 0;
  if (S.check) S.check.begin();
  walkShown(scene, false, S);
  if (S.check) S.check.end();
}
/**
 * The dev pass for updateShownMatrices. After each update it works out every skipped matrix as scene.updateMatrixWorld()
 * would have left it; each one that differs is wrapped until the next update so that any read of it (its elements) is
 * recorded with the reader's place in the code. A read from three's updateMatrix / updateWorldMatrix (getWorldPosition and
 * the like) refreshes the matrix: the wrap comes off and nothing is recorded.
 * reads: Map 'object path .matrixWorld <- reader' => count. stale: how many matrices were stale at the last update.
 */
export function createMatrixCheck() {
  const wrapped = [], roots = [], reads = new Map(), M = THREE.Matrix4;
  let inside = false;
  const pathOf = (o) => { const n = []; for (let q = o; q && n.length < 6; q = q.parent) n.push(q.name || q.type); return n.reverse().join('/'); };
  const same = (a, b) => { const x = a.elements, y = b.elements; for (let i = 0; i < 16; i++) if (!Object.is(x[i], y[i])) return false; return true; };
  function unwrap(o, key) { const k = wrapped.findIndex((w) => w[0] === o && w[1] === key); if (k >= 0) { o[key] = wrapped[k][2]; wrapped.splice(k, 1); } }
  function wrap(o, key, root) {
    const m = o[key];
    o[key] = new Proxy(m, { get(t, p) {
      if (p === 'elements' && !inside) {
        const st = String(new Error().stack).split('\n').slice(2);
        if (st.some((l) => /\.(updateMatrix|updateMatrixWorld|updateWorldMatrix) /.test(l))) unwrap(o, key);   // a refresh
        else {
          const at = st.find((l) => !/three\.module\.js|lod\.js|<anonymous>/.test(l)) || st[0] || '?';
          const k = `${pathOf(o)} .${key} (hidden: ${root.name || root.type}) <- ${at.trim()}`; reads.set(k, (reads.get(k) || 0) + 1);
        }
      }
      return t[p];
    } });
    wrapped.push([o, key, m]);
  }
  function truth(o, parentW, force, root) {
    const L = o.matrixAutoUpdate ? new M().compose(o.position, o.quaternion, o.scale) : o.matrix;
    let W = o.matrixWorld;
    if (o.matrixAutoUpdate || o.matrixWorldNeedsUpdate || force) { W = o.parent === null ? L.clone() : new M().multiplyMatrices(parentW, L); force = true; }
    if (!same(L, o.matrix)) { C.stale++; wrap(o, 'matrix', root); }
    if (!same(W, o.matrixWorld)) { C.stale++; wrap(o, 'matrixWorld', root); }
    for (const c of o.children) if (c.matrixWorldAutoUpdate === true || force === true) truth(c, W, force, root);
  }
  const C = {
    reads, stale: 0, checked: 0,
    skipped(o) { roots.push(o); },
    begin() { inside = true; while (wrapped.length) { const [o, k, m] = wrapped.pop(); o[k] = m; } roots.length = 0; },
    end() {
      C.stale = 0;
      for (const r of roots) { C.checked++; truth(r, r.parent ? r.parent.matrixWorld : null, false, r); }
      inside = false;
    },
    /** Take every wrap off (the end of a dev pass). */
    off() { inside = true; while (wrapped.length) { const [o, k, m] = wrapped.pop(); o[k] = m; } inside = false; },
  };
  return C;
}

// ───────────────────────── the build ledger's grant by frame time (perf review 2, P2-04) ─────────────────────────
// index.html gave the ledger 6 ms every frame. On a fast screen a frame that builds could then spend most of its own length
// building. The grant now follows the frame time, smoothed (a twentieth of each new frame), so that a fast screen builds
// about as many ms a second as a 60 Hz one: 6 ms while the smoothed frame is 14 ms or longer (60 Hz and slower: exactly 6, the
// old grant, jitter and dropped frames included), else 6 x frame / 16.67 ms, never under 2 (120 Hz: 3 ms, 144 Hz: 2.5 ms).
// What it changes: on a screen faster than about 71 Hz, things that are built over frames finish later in frames (about
// the same in seconds); what they look like when built is the same.
export const GRANT = { ms: 6, slowMs: 14, refMs: 1000 / 60, floorMs: 2, k: 0.05, maxMs: 50 };
export function createFrameGrant(G = GRANT) {
  let avg = G.refMs;
  const f = (frameMs) => {
    if (frameMs > 0) avg += (Math.min(frameMs, G.maxMs) - avg) * G.k;
    return avg >= G.slowMs ? G.ms : Math.max(G.floorMs, G.ms * avg / G.refMs);
  };
  f.avg = () => avg;
  return f;
}
