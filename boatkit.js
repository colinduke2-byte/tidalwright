// Tidewright: the boat kit for region packages (Phase 12, task 2.7 follow-up: the village outriggers up close). A region package
// may not import ship.js and the yard (its files import no home-bound module, and the ship builder is the page's), so index.html
// hands this kit to every region system as ctx.boatKit (regions/loader.js header). It builds a boat of any yard tier as the
// player's is built (ship.js buildBoatModel + refitBoatModel, as traders.js does for its near ships) and sets her sail each frame.
//
//   const kit = createBoatKit({ ocean })        ocean: the page's (its look for the sails, its hulls for the wake); may be null
//   kit.tierOf(id)                             the yard tier of boat id ('outrigger'), or -1
//   const b = kit.build(id, look)              her full model, or null for an unknown id. look: { hull, stripe, canvas, name }
//     b.root                                   a THREE.Group in boat space (+z bow, +x port, y up, the waterline at y = 0):
//                                              put it in the scene, place and turn it (rotation 'YXZ', yaw = the bow's bearing)
//     b.set({ dt, t, awa, aws, hoist, d })     each frame she is shown. awa: the apparent wind's angle off the bow (rad, + from
//                                              port: the boom goes out to starboard), aws: its speed (m/s), hoist: 1 sail up,
//                                              0 down (eased), d: m from the camera (ropes are drawn inside ROPES_M)
//     b.show(on)                               shows or hides her (and her wake, ocean.hulls)
//     b.st                                     the sail's state (tests): boom (rad, + to starboard), hoist, side
//     b.triangles, b.tier, b.dispose()
//   const job = kit.start(id, look)            the same boat in two steps (null for an unknown id): job.step() builds the hull
//                                              model and returns null, the next job.step() fits her out and returns her (b)
//   kit.start(id, look, { fine: true })        the same boat in more, smaller steps (Phase 13 task 3.6): the hull model in the
//                                              steps of ship.js buildBoatModelSteps (each returns null), then the fit-out
//                                              in the parts of ship.js refitBoatModelSteps (Phase 14; the last returns her);
//                                              a caller steps until it gets the boat
// Building one costs about as much as a trader's near model (a few tens of ms): the caller builds through the frame ledger.
import * as THREE from 'three';
import * as SHIP from './ship.js';
import { tierOf as yardTier } from './shipyard.js';
import { SHARED } from './shared.js';
import { buildCharacterSteps } from './character.js';
import { WARM_AGAIN } from './prewarm.js';

export const ROPES_M = 70;   // m: sheets and halyards are drawn inside this (traders.js LOD.ropes)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function createBoatKit({ ocean = null } = {}) {
  const LOOK = ocean && ocean.look ? ocean.look : null;
  const GLASS_OFF = new THREE.Color(SHIP.C.glassOff), GLASS_ON = new THREE.Color(SHIP.C.glassOn);
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3();
  const tierOf = (id) => { const t = yardTier(id); return Number.isInteger(t) && t >= 0 && t < SHIP.RIG.length ? t : -1; };

  // In steps (performance package E): start(id, look) -> null for an unknown id, else a job whose step() builds the hull model
  // (ship.js buildBoatModel) the first time and returns null, then fits her out (refitBoatModel) and returns the boat. A caller
  // on the frame ledger runs one step a frame. build(id, look) runs both at once; the boat comes out the same either way.
  function start(id, look = {}, { fine = false } = {}) {
    const tier = tierOf(id); if (tier < 0) return null;
    // the builder's bow roller is the player's anchor's: put back after each step (traders.js buildNear), and each later step
    // sees the roller as the step before it left it, as when they all ran back to back
    const save = () => ({ x: SHIP.ROLLER.x, y: SHIP.ROLLER.y, z: SHIP.ROLLER.z });
    let model = null, wet = null, after = null, boat = null, hullJob = null, fitJob = null;
    return {
      /** One step; with ms, about that long (ship.js: her parts in slices), so a caller on the frame ledger passes its grant. */
      step(ms) {
        if (boat) return boat;
        const roller = save();
        if (after) Object.assign(SHIP.ROLLER, after);
        if (!model) {
          if (!hullJob) { wet = SHIP.makeHullWet(); hullJob = fine || ms != null ? SHIP.buildBoatModelSteps(LOOK, { wet }) : { step: () => SHIP.buildBoatModel(LOOK, { wet }) }; }
          try { model = hullJob.step(ms); after = save(); }
          finally { Object.assign(SHIP.ROLLER, roller); }
          return null;
        }
        if (!fitJob) { const spec = { tier, up: {}, look: { hull: look.hull, stripe: look.stripe, sail: look.canvas, jib: look.canvas, band: look.stripe, name: look.name || '' } };
          fitJob = fine || ms != null ? SHIP.refitBoatModelSteps(model, LOOK, spec) : { step: () => SHIP.refitBoatModel(model, LOOK, spec) }; }
        let fitted = null;
        try { fitted = fitJob.step(ms); }
        finally { Object.assign(SHIP.ROLLER, roller); }
        return fitted ? (boat = finish(id, tier, model, wet)) : null;
      },
    };
  }
  function build(id, look = {}) {
    const job = start(id, look); if (!job) return null;
    let b = null; while (!(b = job.step()));
    return b;
  }
  function finish(id, tier, model, wet) {
    model.root.name = `kit-${id}`;
    model.root.traverse((o) => { if (o.isMesh) o.castShadow = o === model.hull; });
    for (const k of ['burgee', 'tellMain', 'tellJibP', 'tellJibS']) if (model[k]) model[k].visible = false;
    const root = new THREE.Group(); root.name = `kit-boat-${id}`; root.add(model.root); root.rotation.order = 'YXZ';
    const hull = ocean && ocean.hulls ? ocean.hulls.add({ object: root, tier, wake: true, wet }) : null;
    if (hull) hull.on = false;
    const st = { hoist: 1, awa: 0, aws: 6, far: true, fine: false, ropeMin: 0, sheet: 0.5, luff: 0, quality: 1, reef: 0, reefF: 0, side: 0, boom: 0, fillM: 0, fillJ: 0, jib: 0 };
    let first = true, gone = false;
    const tris = model.triangles ? (Number.isFinite(model.triangles.near) ? model.triangles.near : model.triangles.far) || 0 : 0;

    function set({ dt = 0, t = 0, awa = 0, aws = 6, hoist = 1, d = 0 } = {}) {
      if (gone) return;
      const X = model.extra, A = Math.abs(awa), windward = awa >= 0 ? 1 : -1;
      dt = clamp(dt, 0, 0.05);
      if (first) { first = false; st.hoist = hoist; st.side = windward; st.boom = windward * clamp(A * 0.5, 0.13, 1.4) * hoist; }   // shown at once on her tack, not swinging across
      st.hoist += clamp(hoist - st.hoist, -dt * 0.3, dt * 0.3);
      const hs = st.hoist, h = hs * hs * (3 - 2 * hs), kf = Math.min(1, dt * 5), wxl = -Math.sin(awa), wzl = -Math.cos(awa);
      st.awa = awa; st.aws = aws; st.sheet = clamp(A * 0.5, 0.13, 1.4); st.far = d > ROPES_M;
      st.side += (windward - st.side) * Math.min(1, dt * 4);
      st.boom += (windward * Math.min(st.sheet, A) * h - st.boom) * kf;
      if (model.bundles) model.bundles.begin(false, false);
      if (X && !X.gaff) {   // a boomed sail on masts[0] (a lug or the outrigger's sprit sail: shapeSail draws model.main by its own four corners)
        const pv = model.boomPivot, ease = Math.abs(st.boom) / 1.5, camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * h;
        pv.rotation.y = st.boom; pv.rotation.x = SHIP.TOPPED * (1 - h);
        st.fillM += (clamp((wxl * Math.cos(st.boom) - wzl * Math.sin(st.boom)) * -6, -1, 1) - st.fillM) * kf;
        SHIP.shapeSail(model.main, tA.set(0, 0.12, -0.08), tB.set(0, lerp(0.32, SHIP.MAST_TOP - SHIP.BOOM_Y - 0.3, h), -0.05), tC.set(0, 0.1, -SHIP.BOOM_LEN + 0.1),
          st.fillM * camber, 0, t, 0.6, st.side * (0.07 + 0.16 * ease) * h, 0, 0.1 * h);
        SHIP.sailNormals(model.main);
        model.main.visible = SHIP.footBundle(model.bundles, model.main, model.root, 1 - h, h < 0.5, 0.4);
        if (model.jib && !X.tier) model.jib.visible = false;   // (the sloop's jib: no village boat is a sloop)
      }
      SHIP.drawExtraRig(model, st, null, null, dt, t, LOOK && LOOK.sailGlow ? LOOK.sailGlow.value : 0.62, null);
      const yaw = Math.atan2(wxl, wzl), k = clamp(aws / 7, 0.12, 1);
      if (model.pennant) { model.pennant.rotation.y = yaw; SHIP.shapeStreamer(model.pennant, t, k); }
      if (model.ensign) { model.ensign.rotation.y = yaw; SHIP.shapeStreamer(model.ensign, t + 1.3, k); }
      const night = SHARED.night ? SHARED.night.value : 0, lamp = clamp((night - 0.3) / 0.3, 0, 1);
      if (model.lanternMat) model.lanternMat.color.copy(GLASS_OFF).lerp(GLASS_ON, lamp);
      if (model.navMat) model.navMat.color.setScalar(0.22 + 0.78 * lamp);
    }
    function show(on) { root.visible = !!on; if (hull) hull.on = !!on; }
    function dispose() {
      if (gone) return; gone = true;
      if (hull && hull.remove) hull.remove();
      root.removeFromParent();
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.skeleton) o.skeleton.dispose(); });   // (the ties' places and the moving parts' bones on the card too)
    }
    return { root, model, tier, triangles: tris, st, set, show, dispose, get hull() { return hull; } };
  }
  return { tierOf, build, start };
}

/**
 * Warm items for a region package's warm() list: the programs the boat kit's boats and the character rigs draw with, which the
 * package's own materials do not cover (task 1.7; Phase 12's hitch-path --coral --check found two such programs compiled after
 * the warm). Returns functions for the warmer (prewarm.js createWarmer), which runs ONE a frame; each boat and each rig is built
 * in two items (the same two steps the frame ledger takes), so no frame builds more than one step.
 *   boats: yard ids ('outrigger', 'fjordboat'), each built as ctx.boatKit builds her
 *   rigs:  character.js looks (the same object a village person is built from), each built as a person is
 * fine: each boat in the kit's fine steps (start(id, look, { fine: true }): BOAT_MODEL_STEPS items for the hull model, then
 *       REFIT_STEPS_MAX for the fit-out in its parts, ship.js refitBoatModelSteps: the item whose part finishes her draws her, the
 *       items after it do nothing), so no warm frame builds more than one small step (task 3.6 and Phase 14, the north's fjord
 *       boats); without it, two items as before.
 * The built models are dropped after they are drawn once; their programs stay linked. If the page has no ocean (a test page), the boats
 * are skipped and only the rigs are warmed.
 */
const WARM_MS = 1;
export function kitWarm({ boats = [], rigs = [], look = {}, fine = false } = {}) {
  // ship.js shares the sea's look uniforms (sailGlow ...) with every boat it builds, so the kit is made when the first item runs (the page
  // is up by then) from the page's ocean look alone: no `hulls`, so a warm boat joins no wake and leaves nothing behind.
  // (each item builds for WARM_MS and asks the warmer to come back to it next frame, prewarm.js WARM_AGAIN, until its boat or rig is whole;
  // whoever runs the items once each, as the tests do, gets the same things from the last one)
  const items = []; let kit = null;
  const add = (whole, slow) => { whole.slow = () => slow(true); items.push(whole); };   // (slow: what the warmer calls)
  const kitOf = () => kit || (kit = (globalThis.__tw && globalThis.__tw.ocean && globalThis.__tw.ocean.look) ? createBoatKit({ ocean: { look: globalThis.__tw.ocean.look } }) : false);
  for (const id of boats) {
    let job = null, done = false;
    const go = (slow) => {
      if (done) return null;
      if (!job) { const k = kitOf(); job = k ? k.start(id, look, { fine }) : null; if (!job) { done = true; return null; } }
      const b = job.step(slow ? WARM_MS : undefined); if (!b) return slow ? WARM_AGAIN : null;
      done = true; job = null; return b.root;
    };
    const n = fine ? SHIP.BOAT_MODEL_STEPS + SHIP.REFIT_STEPS_MAX : 2;
    for (let i = 1; i < n; i++) add(() => go(false), go);   // the hull model (its first step, fine), the rest of it and the fit-out, a part an item, drawn once
    add(() => { let b = null; for (let i = 0; !done && !b && i < 16 + SHIP.REFIT_STEPS_MAX; i++) b = go(false); return b; }, go);   // what is left of the fit-out
  }
  for (const opts of rigs) {
    let job = null, done = false;
    const go = (slow) => {
      if (done) return null;
      if (!job) job = buildCharacterSteps(opts);
      if (slow && !job.step(WARM_MS)) return WARM_AGAIN;
      const rig = job.finish(); job = null; done = true; rig.root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; }); return rig.root;
    };
    add(() => { job = buildCharacterSteps(opts); return null; }, go);   // the full model
    add(() => go(false), go);
  }
  return items;
}
