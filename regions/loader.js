// Tidewright: the region loader (Phase 11, task 2.1; docs/PHASE11.md section 2). It decides which region the world is in, from
// where the boat (or the swimmer) is in the global sea, and runs the crossings:
//
//   const loader = createRegionLoader({ world, warmer, canCross, shared, ctx });
//                              canCross(kind, R) -> bool: kind 'leave' (asked only once the focus is past R's ring) or 'arrive'
//                              (inside it); R is the region's record ({ id, at, pkg, ring }). Co-op (task 4.1): index.html answers
//                              with the fleet rule (the host leads; a guest crosses only toward the host's region).
//                              shared() lists what the generic modules draw in every region (landproxy.js's program, 2.5):
//                              added to each region's warm list, so a region that first draws them links no program on arrival
//                              ctx: what a region package's systems get. installSystems calls install({ world, pkg, ...ctx }) on
//                              arrival; index.html passes regionCtx (Phase 12, task 1.3) with these keys:
//                                scene, renderer, camera (the THREE camera), cam (camera.js), state, player, boat, ocean,
//                                life (sealife.js), weather, sky, net, crew, menu, journal, map, inv (the bag), photo (photocam.js),
//                                dive (dive.js), sfx (sfx.js), clock ({ t }: the page's game clock, seconds),
//                                boatKit (boatkit.js, Phase 12 task 2.7 near: tierOf and build of a full boat model and her sail)
//                                cold (coldwater.js, Phase 13 task 1.6: the cold meter; addWarmth a region's fire, warm a hot drink)
//                                zones (zones.js: onWreck, for the growth on the Kenwyn)
//                              tests/region/systems-ctx.mjs checks that this list, index.html's regionCtx and what a system
//                              receives are the same keys.
//   loader.update(dt, focus)   once a frame, at the top of the step (before the moving origin's maybeShift); focus is local
//   loader.want(id)            a planned destination: fetched first when several are in reach
//   loader.state               'home', 'sea', 'fetching', 'warming', 'arriving', a region's id, or 'held' (region.js was switched
//                              by someone else, a test: the loader waits until it is back on the region it set)
//   loader.jump(id)            dev and tests: fetch, then cross at once (home -> open sea -> id); resolves to the package
//   loader.ready(id)           a loaded save (index.html applyWorld): true when enter(id) can run at once (the package is here, or
//                              none is needed: home, the open sea, a region this build does not know). A region whose fetch
//                              failed is not ready: the load fetches it again (prefetch) before it falls back to the open sea.
//   loader.prefetch(id)        fetch the package of region id (no crossing), again if it failed before; resolves when that is over
//
// A fetch that fails (a dropped connection, a missing file) is tried again (Phase 14): on the next approach (the focus has gone
// beyond FETCH_AT and comes back), after RETRY_AFTER seconds still in reach, or when a save in that region is loaded.
//                              (gx, gz: the boat's sea metres; in the one connected sea the far shores in reach of it count too)
//   loader.enter(id, ox, oz)   a loaded save: put the world in region id at once, before the boat is placed. ox, oz: the saved origin
//                              (global metres, whole 4096 m steps), used on the open sea; a content region stands on its own `at`.
//                              A region this build cannot load: the open sea at the saved origin. Returns null, or the sentence
//                              to show the player when the save could not be put where it was made.
//
// The crossings:
//   Leave   past a region's ring (its furthest island edge from its centre plus RING_MARGIN, 7500 m: clear of landproxy.js
//           REACH 6500 and world.js buildFar at 7000) plus LEAVE_HYST: world.setRegion(OPEN) (regions/open/), and the moving
//           origin follows the boat (origin.js AUTO_SHIFT on). What the region leaves behind goes to the world's dispose queue.
//   Fetch   (no frame cost) a known region whose centre is within FETCH_AT (40 km): import() of its package, its kinds and
//           its systems.
//   Warm    its warm() list goes to the warmer (prewarm.js createWarmer): one material a frame, still at sea.
//   Arrive  inside its ring: origin.shiftTo(pkg.at) (so its atlas metres are local metres), AUTO_SHIFT off, then
//           world.setRegion(pkg) (region.js switches with it: the gate rests the home sea, regions/home-hide.js hides it) and
//           its systems install. The usual streaming (tiles.update, islands.update) builds it in its slices.
// The loader's own work (one warm item, then the dispose queue) is one taker of the frame-build ledger (lod.js frameBudget,
// 1 ms) and waits while an island is being built. At home with nothing queued it only measures one distance.
import { REGION } from '../region.js';
import { ORIGIN, AUTO_SHIFT, shiftTo, setRegionFrame } from '../origin.js';
import { frameBudget } from '../lod.js';
import HOME from './home/region.js';
import OPEN from './open/region.js';
import { ONE } from '../oneworld.js';
import { createNear } from './near.js';
import { PART_AREA } from '../places.js';

export const RING_MARGIN = 7500, LEAVE_HYST = 500, FETCH_AT = 40000, SLICE_MS = 1, RETRY_AFTER = 30;

/** The regions a voyage can reach: id, centre (global m) and how to fetch the package. In the one connected sea the far coral chain and the
 *  north share the home sea's metres (at), and `mid` ({ x, z, r }) says where in it they lie. */
export const KNOWN = [
  { id: 'home', at: HOME.at, load: async () => HOME },
  { id: 'test', at: { x: 98304, z: -40960 }, dev: true, load: () => import('./test/region.js').then((m) => m.default) },
  { id: 'coral', at: ONE ? HOME.at : { x: -90112, z: 77824 }, mid: ONE ? PART_AREA.coral : null, load: () => import('./coral/region.js').then((m) => m.default) },   // Phase 12: the far coral chain
  { id: 'north', at: ONE ? HOME.at : { x: 16384, z: -131072 }, mid: ONE ? PART_AREA.north : null, load: () => import('./north/region.js').then((m) => m.default) },   // Phase 13: the cold north
];

/** A region's ring: its furthest island edge from its centre plus RING_MARGIN (home: Whalebone's edge, 6203 m, + 7500). */
export function ringOf(pkg) {
  let e = 0;
  for (const I of pkg.atlas.islands) e = Math.max(e, Math.hypot(I.x, I.z) + (I.r || 0));
  return e + RING_MARGIN;
}

export function createRegionLoader({ world, warmer = null, canCross = () => true, known = KNOWN, ctx = {}, shared = () => [] } = {}) {
  // The one connected sea (oneworld.js): the coral chain and the north lie in the home sea. No crossing leads to them; near.js brings
  // their people and life in by distance. The crossings below are for the sea outside it and the test region.
  const near = ONE && known === KNOWN ? createNear({ world, warmer, ctx, shared }) : null;
  if (near) known = known.filter((K) => !near.get(K.id));
  const regs = new Map(known.map((K) => [K.id, { ...K, pkg: K.id === 'home' ? HOME : null, kinds: null, sysMod: null, sys: null, status: K.id === 'home' ? 'ready' : 'far', ring: K.id === 'home' ? ringOf(HOME) : null, warmed: K.id === 'home' }]));
  let cur = REGION.pkg, state = cur === HOME ? 'home' : cur === OPEN ? 'sea' : cur.id, wanted = null;
  const stats = { leaves: 0, arrivals: 0, fetches: 0, failed: 0, events: [], sliceMs: 0, lastSlice: 0 };
  const note = (what, g) => { stats.events.push({ what, region: REGION.id, origin: [ORIGIN.x, ORIGIN.z], at: g ? [Math.round(g[0]), Math.round(g[1])] : null }); if (stats.events.length > 50) stats.events.shift(); };
  const disposer = world.disposer;

  function fetch(R) {
    if (R.status === 'failed') R.status = 'far';   // (tried again: the next approach, the retry delay or a load)
    if (R.status !== 'far') return R.wait;
    R.status = 'fetching'; stats.fetches++;
    R.wait = (async () => {
      const pkg = await R.load();
      const kinds = {};
      for (const [k, f] of Object.entries(pkg.kinds || {})) kinds[k] = await f();
      R.sysMod = pkg.systems ? await pkg.systems() : null;
      R.pkg = pkg; R.kinds = kinds; R.ring = ringOf(pkg); R.status = 'ready';
      const list = [...(typeof pkg.warm === 'function' ? pkg.warm() : []), ...shared()];
      if (warmer && list.length) warmer.add(list); else R.warmed = true;
      R.warmItems = list.length;
      return pkg;
    })().catch((e) => { R.status = 'failed'; R.failT = 0; stats.failed++; console.warn(`The ${R.id} region could not be loaded (${e.message}). The boat stays on the open sea.`); return null; });
    return R.wait;
  }

  function installSystems(R) {
    if (R.id === 'home' || !R.sysMod || typeof R.sysMod.install !== 'function') return;
    try { R.sys = R.sysMod.install({ world, pkg: R.pkg, ...ctx }); } catch (e) { console.warn(`The ${R.id} region's systems failed to start (${e.message})`); R.sys = null; }
  }
  function leave(R, g = null) {
    if (near && R && R.id === 'home') near.rest();
    if (R && R.sys) { const s = R.sys; R.sys = null; try { s.hide(true); } catch (e) { /* the dispose below still runs */ } disposer.push(() => s.dispose(), `${R.id} systems`); }
    world.setRegion(OPEN);
    cur = OPEN; AUTO_SHIFT.on = true; stats.leaves++; note('leave ' + (R ? R.id : '?'), g);
  }
  function arrive(R, g = null) {
    state = 'arriving';
    if (warmer && warmer.pending) stats.warmLate = (stats.warmLate || 0) + warmer.pending;   // it should have finished at sea
    AUTO_SHIFT.on = false;
    shiftTo(R.pkg.at.x, R.pkg.at.z);
    setRegionFrame(R.pkg.at.x, R.pkg.at.z);
    world.setRegion(R.pkg, { kinds: R.kinds || {} });
    cur = R.pkg; installSystems(R); stats.arrivals++; note('arrive ' + R.id, g);
    state = R.id;
  }

  // the loader's slice of the frame: one warm item, then the dispose queue
  function slice() {
    const busy = (warmer && warmer.pending) || disposer.pending;
    if (!busy) { stats.lastSlice = 0; return; }
    if (world._islands && world._islands.stats.loading) return;   // an island is building: wait
    const t0 = performance.now(), g = frameBudget.take('region', SLICE_MS);
    if (g > 0) {
      if (warmer && warmer.pending) warmer.step();
      const left = g - (performance.now() - t0);
      if (disposer.pending && (left > 0 || !(warmer && warmer.pending))) disposer.run(Math.max(0.05, left));
    }
    stats.lastSlice = frameBudget.spend('region'); stats.sliceMs += stats.lastSlice;
  }

  // A crossing (leave or arrive: world.setRegion and everything that follows a region change) is booked on the frame-build ledger
  // as a free taker, so the builders after it in the frame share what is left of the frame instead of adding theirs on top
  // (perf review 2, P2-03: 20 to 28 ms with nothing booked). It is never refused: the crossing itself happens when it did.
  function crossing(fn) { frameBudget.take('region-cross', 0, true); try { fn(); } finally { stats.lastCross = frameBudget.spend('region-cross'); } }
  const gdist = (R, gx, gz) => Math.hypot(gx - R.at.x, gz - R.at.z);
  function update(dt, focus) {
    const inside = near && cur === HOME;
    if (REGION.pkg !== cur && !(inside && near.has(REGION.pkg))) { state = 'held'; slice(); return; }   // switched by someone else (a test): wait until it is back
    const gx = focus.x + ORIGIN.x, gz = focus.z + ORIGIN.z;
    if (inside) near.update(dt, gx, gz);
    if (cur !== OPEN) {
      const R = regs.get(cur.id);
      if (R && R.sys) R.sys.update(dt);
      if (R && gdist(R, gx, gz) > R.ring + LEAVE_HYST && canCross('leave', R)) crossing(() => leave(R, [gx, gz]));
      state = cur === OPEN ? 'sea' : inside ? REGION.id : cur.id;
    } else {
      let near = null;
      const order = [...regs.values()].sort((a, b) => (b.id === wanted) - (a.id === wanted) || gdist(a, gx, gz) - gdist(b, gx, gz));
      for (const R of order) {
        const d = gdist(R, gx, gz);
        if (R.status === 'failed') { R.failT += dt; if (d >= FETCH_AT) R.status = 'far'; else if (R.failT >= RETRY_AFTER) fetch(R); }   // the next approach, or a while later
        if (d < FETCH_AT && R.status === 'far') fetch(R);
        if (R.status === 'ready' && R.ring != null && d < R.ring && !near) near = R;
      }
      if (near && canCross('arrive', near)) crossing(() => arrive(near, [gx, gz]));
      else state = [...regs.values()].some((R) => R.status === 'fetching') ? 'fetching' : warmer && warmer.pending ? 'warming' : 'sea';
    }
    slice();
  }

  return {
    update, stats, regions: near ? new Map([...regs, ...near.list.map((R) => [R.id, R])]) : regs, near,
    get state() { return state; },
    get current() { return cur; },
    /** The record of a region or of a far shore (its pkg, sys, status). */
    of: (id) => (near && near.get(id)) || regs.get(id) || null,
    want(id) { if (!regs.has(id)) return false; wanted = id; return true; },
    ready(id, gx = NaN, gz = NaN) { if (near && near.get(id)) id = 'home'; if (near && id === 'home' && Number.isFinite(gx + gz) && !near.readyAt(gx, gz)) return false; const R = regs.get(id); return !R || R.status === 'ready'; },
    prefetch(id, gx = NaN, gz = NaN) { if (near && near.get(id)) id = 'home'; if (near && id === 'home') return (Number.isFinite(gx + gz) ? near.fetchAt(gx, gz) : Promise.resolve()).then(() => true); const R = regs.get(id); return R ? Promise.resolve(fetch(R)).then(() => true) : Promise.resolve(true); },   // (fetch tries a failed one again)
    enter(id, ox = 0, oz = 0, gx = NaN, gz = NaN) {
      if (near && near.get(id)) id = 'home';   // (one sea: state.js has put the boat's place in its metres)
      const R = regs.get(id), text = R || id === OPEN.id || id === 'open-sea' ? null : `This save was made in ${id}, which this build cannot load. Your boat is on the open sea where it was saved.`;   // ('open-sea': the first v3 saves' name for it)
      if (R && R.status === 'ready' && R.pkg) {
        if (cur !== R.pkg) {
          if (cur !== OPEN) leave(regs.get(cur.id));
          if (warmer) while (warmer.pending) warmer.step();
          arrive(R); note('load ' + id);
        }
        if (near && id === 'home') near.placeAt(Number.isFinite(gx + gz) ? gx : 0, Number.isFinite(gx + gz) ? gz : 0);
        state = R.id; return null;   // (home's state is 'home', as its id)
      }
      if (cur !== OPEN) leave(regs.get(cur.id));
      shiftTo(ox, oz);   // (the weather keeps the frame it has, as on leaving a region)
      state = 'sea'; note('load ' + id, [ox, oz]);
      return R ? `The ${id} region could not be loaded. Your boat is on the open sea where it was saved.` : text;
    },
    /** Dev and tests: cross to region `id` at once (leaving the current one for the open sea first). Resolves to its package. */
    async jump(id) {
      if (near && near.get(id)) {   // a far shore of the one sea: the boat lies off its first approach
        const pkg = await near.put(id), a = pkg.approaches[0];
        if (cur !== HOME) { if (cur !== OPEN) leave(regs.get(cur.id)); arrive(regs.get('home')); }
        const b = ctx.boat, p = ctx.player; if (b) { b.position.set(a.x, 0, a.z); b.speed = 0; } if (p && b && p.mode !== 'helm') p.setMode?.('helm');
        near.update(0, a.x, a.z); note('jump ' + id, [a.x, a.z]); state = REGION.id; return pkg;
      }
      const R = regs.get(id); if (!R) throw new Error(`There is no region called ${id}.`);
      const pkg = await fetch(R); if (!pkg && R.status !== 'ready') throw new Error(`The ${id} region could not be loaded.`);
      if (cur === R.pkg) return R.pkg;
      if (cur !== OPEN) leave(regs.get(cur.id));
      while (warmer && warmer.pending) warmer.step();
      arrive(R);
      return R.pkg;
    },
  };
}
