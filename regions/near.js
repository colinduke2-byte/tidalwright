// Tidewright: the far shores of the one connected sea, by distance (oneworld.js). The land of all twelve islands is always there
// (world.js streams it); what lives on a far shore, its people, stalls, boats, ice and stones, is a region package's systems, and
// they come and go with the distance to its shores:
//
//   fetched    within FETCH_AT: import() of the package and its systems (no frame cost), then its warm() list goes to the warmer
//   installed  within INSTALL_AT: systems install(ctx), one shore a frame, booked on the frame-build ledger
//   hidden     past HIDE_AT: hide(true), and nothing of theirs is updated; shown again inside INSTALL_AT
//   freed      past FREE_AT: dispose() through the dispose queue; the package stays loaded (5200: a shore left behind lets its people go
//              before she is home, which is 6.6 km from the north, 7.2 from the coral; 2 km more than INSTALL_AT, so nothing flickers)
//
// It also says whose look and life tables rule where the boat (or the swimmer) is: region.js's current package changes over in
// mid-channel, where the climate's weight passes a half (ENTER, LEAVE). That is not a change of world: the islands, the floor, the
// tiles and the home modules stay (region.js onWorldChange).
//
//   const near = createNear({ world, warmer, ctx, shared });
//   near.update(dt, x, z)      once a frame inside the one sea; sea metres
//   near.fetch(id), near.put(id)   dev, tests and loads: fetch; make it installed and ruling now (the caller moves the boat there)
//   near.readyAt(x, z), near.fetchAt(x, z), near.placeAt(x, z)   a loaded save there: are the shores in reach fetched; fetch them; install
//                                                                 them and let the place's tables rule now, before the boat is placed
//   near.rest()                the boat has left the one sea: everything hidden, home's tables rule again
//   near.get(id)               { id, pkg, status, sys, shown, dist }
import { REGION, setRegion } from '../region.js';
import { NOW, setNow, partDistance } from '../oneworld.js';
import { frameBudget } from '../lod.js';
import HOME from './home/region.js';

export const FETCH_AT = 7000, INSTALL_AT = 3200, HIDE_AT = 4200, FREE_AT = 5200, RETRY_AFTER = 30, ENTER = 0.5, LEAVE = 0.4;
export const FAR = [
  { id: 'coral', load: () => import('./coral/region.js').then((m) => m.default) },
  { id: 'north', load: () => import('./north/region.js').then((m) => m.default) },
];

export function createNear({ world, warmer = null, ctx = {}, shared = () => [], far = FAR } = {}) {
  const list = far.map((F) => ({ ...F, pkg: null, sysMod: null, sys: null, shown: false, status: 'far', failT: 0, dist: Infinity, wait: null })), by = new Map(list.map((R) => [R.id, R]));
  const stats = { fetches: 0, failed: 0, installs: 0, frees: 0, changes: 0 };
  let sharedDone = false;
  function fetch(R) {
    if (R.status === 'ready' || R.status === 'fetching') return R.wait;
    R.status = 'fetching'; stats.fetches++;
    R.wait = (async () => {
      const pkg = await R.load(), sysMod = pkg.systems ? await pkg.systems() : null;
      for (const f of Object.values(pkg.kinds || {})) await f();   // (already here with the land; this tells the package, for its warm list)
      if (pkg.atlas !== HOME.atlas) { pkg.own = pkg.atlas; pkg.atlas = HOME.atlas; pkg.at = HOME.at; pkg.half = HOME.half; }   // one sea, one layout; own: the package's own islands
      R.pkg = pkg; R.sysMod = sysMod; R.status = 'ready';
      if (warmer) { const L = [...(typeof pkg.warm === 'function' ? pkg.warm() : []), ...(sharedDone ? [] : shared())]; sharedDone = true; if (L.length) warmer.add(L); }
      return pkg;
    })().catch((e) => { R.status = 'failed'; R.failT = 0; stats.failed++; console.warn(`The people and the life of the ${R.id} shores could not be loaded (${e.message}). They are asked for again.`); return null; });
    return R.wait;
  }
  // The systems of a shore, one a frame as she sails in (a package's installSteps); a load or a teleport takes them all at once (show).
  function begin(R) {
    if (R.making === undefined || R.making === null) R.making = R.sysMod.installSteps({ world, pkg: R.pkg, ...ctx });
    frameBudget.take('region-cross', 0, true); let r = null;
    try { r = R.making.next(); } catch (e) { console.warn(`The ${R.id} region's systems failed to start (${e.message})`); R.sysMod = null; R.making = null; }
    frameBudget.spend('region-cross');
    if (r && r.done) { R.making = null; R.sys = r.value; stats.installs++; R.shown = !!R.sys; }
  }
  function show(R) {
    while (R.making) begin(R);
    if (R.shown) return;
    if (!R.sys) {
      if (!R.sysMod || typeof R.sysMod.install !== 'function') return;
      frameBudget.take('region-cross', 0, true);
      try { R.sys = R.sysMod.install({ world, pkg: R.pkg, ...ctx }); stats.installs++; } catch (e) { console.warn(`The ${R.id} region's systems failed to start (${e.message})`); R.sysMod = null; }
      frameBudget.spend('region-cross');
    } else if (!R.shown) R.sys.hide(false);
    R.shown = !!R.sys;
  }
  function hide(R) { if (R.sys && R.shown) { R.sys.hide(true); R.shown = false; } }
  function free(R) { if (!R.sys) return; const s = R.sys; hide(R); R.sys = null; stats.frees++; world.disposer.push(() => s.dispose(), `${R.id} systems`); }
  function rule() {   // whose tables rule here
    const cur = by.get(REGION.id), w = NOW.w;
    let pkg = cur && w[cur.id] > LEAVE ? cur.pkg : HOME;
    for (const R of list) if (R.pkg && w[R.id] > ENTER) pkg = R.pkg;
    if (pkg !== REGION.pkg) { stats.changes++; setRegion(pkg); }
  }
  return {
    list, stats, get: (id) => by.get(id) || null, has: (pkg) => list.some((R) => R.pkg && R.pkg === pkg), fetch: (id) => { const R = by.get(id); return R ? Promise.resolve(fetch(R)) : Promise.resolve(null); },
    async put(id) { const R = by.get(id), pkg = await fetch(R); if (!pkg) throw new Error(`The ${id} region could not be loaded.`); while (warmer && warmer.pending) warmer.step(); show(R); return pkg; },
    readyAt(x, z) { const d = partDistance(x, z); return list.every((R) => d[R.id] > INSTALL_AT || R.status === 'ready'); },
    fetchAt(x, z) { const d = partDistance(x, z); return Promise.all(list.filter((R) => d[R.id] <= INSTALL_AT).map((R) => { if (R.status === 'failed') R.status = 'far'; return fetch(R); })); },
    placeAt(x, z) {
      const d = partDistance(x, z); setNow(x, z);
      for (const R of list) { R.dist = d[R.id]; if (R.status === 'ready' && R.dist <= INSTALL_AT) { while (warmer && warmer.pending) warmer.step(); if (!R.shown) show(R); } else if (R.shown && R.dist > HIDE_AT) hide(R); }
      rule();
    },
    rest() { for (const R of list) { while (R.making) begin(R); hide(R); }   // (a shore half made is finished first: what stands of it has no other way to be put out of sight)
      if (REGION.pkg !== HOME && by.has(REGION.id)) setRegion(HOME); },
    update(dt, x, z) {
      setNow(x, z);
      const d = partDistance(x, z); let built = false;
      for (const R of list) {
        R.dist = d[R.id];
        if (R.status === 'failed') { R.failT += dt; if (R.failT >= RETRY_AFTER) R.status = 'far'; }
        if (R.status === 'far' && R.dist < FETCH_AT) fetch(R);
        if (R.making && !built) { built = true; begin(R); }   // (begun: finished, wherever she has gone meanwhile)
        else if (R.status === 'ready' && !R.shown && R.dist < INSTALL_AT && !built) { built = !R.sys; if (!R.sys && R.sysMod && R.sysMod.installSteps) begin(R); else show(R); }
        else if (R.shown && R.dist > HIDE_AT) hide(R);
        if (R.sys && R.dist > FREE_AT) free(R);
        if (R.sys && R.shown) R.sys.update(dt);
      }
      rule();
    },
  };
}
