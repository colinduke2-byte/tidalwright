// Page side of tests/ref/shots.mjs: everything here runs inside the game's page (it is injected as text), through window.__tw.
export function installRef() {
  const tw = window.__tw;
  const wait = () => new Promise((r) => setTimeout(r, 0));
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const ISLE_R = {};
  let home = null;

  function closeAll() {
    for (const k of ['map', 'journal', 'market', 'yard', 'cooking', 'town', 'missions', 'inv']) { const q = tw[k]; if (q && q.isOpen && q.close) q.close(); }
    if (tw.menu.isOpen) tw.menu.skipTitle();
  }
  const held = () => { tw.encounters?.stop?.(); tw.events?.force?.(null); tw.events?.forceSky?.(null); };
  function environment(v) {
    tw.state.g.day = 2; tw.state.g.time = (v.hour ?? 11) * 50;
    tw.weather.force(v.wx || 'calm', { instant: true });
    held();
  }
  function fitBoat(tier, Y) {
    const up = {};
    for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.filter((L) => !L.rare).length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Run the game until the land round the focus is built. keep() puts things back each step. The builders are called
  // directly with a big allowance, so waiting costs little simulation.
  async function settle(keep) {
    const W = tw.world;
    for (let k = 0, calm = 0; k < 120 && calm < 3; k++) {
      for (let i = 0; i < 6; i++) { tw.frameBudget.begin(80); W.update(tw.clock.t, tw.player.mode === 'helm' ? tw.boat.position : tw.player.position); }
      tw.advance(1 / 15); keep?.();
      calm = W.stats.tiles.queued > 0 || W.stats.islands.loading ? 0 : calm + 1;
      await (calm ? wait() : sleep(5));
    }
  }
  const step = async (sec, keep, dt = 0.25) => { for (let t = 0; t < sec - 1e-6; t += dt) { tw.advance(dt); keep?.(); await wait(); } };
  const V3 = (x = 0, y = 0, z = 0) => new tw.camera.position.constructor(x, y, z);
  const local = (fw, sd, y) => { tw.boat.group.updateMatrixWorld(true); return tw.boat.group.localToWorld(V3(sd, y, fw)).toArray(); };
  function look(p, q, fov) {
    const C = tw.camera; C.fov = fov || 45; C.near = Math.min(C.near, 0.3); C.updateProjectionMatrix(); C.up.set(0, 1, 0); C.position.set(...p); C.lookAt(...q); C.updateMatrixWorld();
  }
  // the hull and rig, without anything that trails far from her (anchor line, sheets to the water)
  function boatBox(len) {
    const g = tw.boat.group; g.updateMatrixWorld(true);
    const inv = g.matrixWorld.clone().invert(); let box = null;
    g.traverseVisible((o) => {
      if (!o.isMesh || !o.geometry || o.material?.visible === false || o.isInstancedMesh) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      if (!Number.isFinite(b.max.x) || b.max.x - b.min.x > len || b.max.z - b.min.z > len * 1.6 || b.max.y > len * 2.2 || b.min.z < -len || b.max.z > len * 1.2) return;
      box ? box.union(b) : (box = b);
    });
    return box;
  }

  // ---- placing ----
  function helm(x, z, heading) {
    const B = tw.boat; tw.player.setMode('helm'); tw.cam.diveView = false;
    B.position.set(x, 0, z); if (B.anchorState !== 'up') B.setAnchor(false);
    if (heading != null) B.heading = heading; B.speed = 0;
  }
  const reach = (deg = 100) => (tw.ocean.wind.dir ?? 0) + Math.PI - deg * Math.PI / 180;   // heading with the wind this far off the bow
  const hoist = (up) => { const S = tw.boat.debug?.st; if (S) S.hoist = up ? 1 : 0; };
  async function atBoat(x, z, heading) { helm(x, z, heading); await settle(() => helm(x, z, heading)); }
  const gameCam = (yaw, pitch) => { tw.cam.reset(yaw, pitch); tw.cam.settle(); };
  async function islandPoint(id) {
    const { ISLANDS } = await import('/atlas.js');
    let I = ISLANDS.find((q) => q.id === id);
    if (!I && window.__region) I = window.__region.atlas.islands.find((q) => q.id === id);
    if (!I) throw new Error('no island ' + id);
    return I;
  }
  // The first ground above the sea marching in from outside toward the island's middle along bearing a.
  function coast(I, a) {
    const dx = Math.sin(a), dz = Math.cos(a);
    for (let d = I.r + 200; d > 0; d -= 4) if (tw.world.groundAt(I.x + dx * d, I.z + dz * d) > 0.3) return d;
    return null;
  }
  async function shoreOf(I) {
    const a0 = Math.atan2(-I.x, -I.z) || 0;
    // bearings tried: toward the middle of the map first, then round the island
    const tries = [0, 0.5, -0.5, 1.2, -1.2, 2, -2, Math.PI].map((d) => a0 + d);
    await atBoat(I.x + Math.sin(a0) * (I.r + 150), I.z + Math.cos(a0) * (I.r + 150));
    for (const a of tries) { const d = coast(I, a); if (d != null) return { a, d }; }
    return { a: a0, d: I.r * 0.5 };
  }

  const KINDS = {
    async isleSea(v) {
      const I = await islandPoint(v.island), s = await shoreOf(I), dx = Math.sin(s.a), dz = Math.cos(s.a);
      const x = I.x + dx * (s.d + 600), z = I.z + dz * (s.d + 600), yaw = Math.atan2(-dx, -dz);
      await atBoat(x, z, yaw); environment(v); await step(3, () => helm(x, z, yaw)); gameCam(yaw);
      return () => look([x - dx * 14, 9, z - dz * 14], [I.x, 40, I.z], 42);
    },
    async isleLand(v) {
      const I = await islandPoint(v.island), s = await shoreOf(I), W = tw.world;
      // open, level ground a little way in from the shore, so the camera behind the walker is not in a slope or a wall
      let px = null, pz = null;
      const level = (x, z, g, yaw, tol) => {
        const at = (d, side) => W.walkHeight(x + Math.sin(yaw) * d + Math.cos(yaw) * side, z + Math.cos(yaw) * d - Math.sin(yaw) * side);
        return [[6, 0], [-6, 0], [-12, 0], [0, 6], [0, -6], [14, 0]].every(([d, side]) => Math.abs(at(d, side) - g) < tol);
      };
      // steep islands: allow rougher ground only when nothing level is found
      for (const tol of [2.2, 4.5, 8]) for (let k = 0; k < 24 && px == null; k++) {
        const a = s.a + Math.ceil(k / 2) * 0.27 * (k % 2 ? 1 : -1), d0 = k ? coast(I, a) : s.d; if (d0 == null) continue;
        for (let d = d0 - 8; d > Math.max(0, d0 - 260); d -= 4) {
          const x = I.x + Math.sin(a) * d, z = I.z + Math.cos(a) * d, g = W.walkHeight(x, z);
          if (g > 1.2 && g < 45 && level(x, z, g, Math.atan2(I.x - x, I.z - z), tol)) { px = x; pz = z; break; }
        }
      }
      if (px == null) throw new Error('no level ground found on ' + v.island);
      const yaw = Math.atan2(I.x - px, I.z - pz), y = W.walkHeight(px, pz);
      const put = () => { tw.player.setMode('walk', { x: px, y, z: pz, facing: yaw }); };
      tw.boat.position.set(px - Math.sin(yaw) * 200, 0, pz - Math.cos(yaw) * 200); put(); await settle(put);
      environment(v); put(); await step(3);
      if (tw.player.mode !== 'walk') throw new Error('the walker ended up ' + tw.player.mode);
      gameCam(yaw, 0.22);
      return null;
    },
    async town(v) {
      let street, sea;
      if (v.town === 'gullhaven') {
        await atBoat(-1600, -2600); const L = tw.town.layout || tw.town.computeLayout();
        const q = L.spots.quayEnd, r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz);
        street = { x: r.x, z: r.z, yaw: Math.atan2(L.ax, L.az) + 2.4 };
        sea = { x: q.x + dx / l * 120, z: q.z + dz / l * 120, lx: L.centre.x, lz: L.centre.z };
      } else if (v.town === 'brightwater') {
        const P = window.__region, L = await import('/regions/coral/layout.js'); void L;
        const RA = await import('/regions/coral/islands/ringatoll.js'), VV = await import('/regions/coral/village.js');
        const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = VV.villagePlan(RW, RA.shape(RW).height);
        const g = plan.centre, M = plan.meeting, J = plan.jetty.end;
        street = { x: g.x, z: g.z, yaw: Math.atan2(M.x - g.x, M.z - g.z) };
        const dx = J.x - g.x, dz = J.z - g.z, l = Math.hypot(dx, dz);
        sea = { x: J.x + dx / l * 90, z: J.z + dz / l * 90, lx: g.x, lz: g.z };
      } else {
        const T = (await import('/regions/north/town.js')).ravenhithe(), { FJORD: F } = await import('/regions/north/layout.js');
        street = { x: T.centre.x, z: T.centre.z, yaw: Math.atan2(T.hall.x - T.centre.x, T.hall.z - T.centre.z) };
        sea = { x: F.harbour.x, z: F.harbour.z, lx: F.town.x, lz: F.town.z };
      }
      if (v.side === 'sea') {
        const yaw = Math.atan2(sea.lx - sea.x, sea.lz - sea.z);
        await atBoat(sea.x, sea.z, yaw); environment(v); await step(5, () => helm(sea.x, sea.z, yaw)); gameCam(yaw);
        const d = Math.hypot(sea.lx - sea.x, sea.lz - sea.z), ux = (sea.lx - sea.x) / d, uz = (sea.lz - sea.z) / d;
        return () => look([sea.x + ux * 12, 8, sea.z + uz * 12], [sea.lx, 8, sea.lz], 45);
      }
      const put = () => tw.player.setMode('walk', { x: street.x, z: street.z, facing: street.yaw });
      tw.boat.position.set(street.x + 90, 0, street.z + 90); put(); await settle(put);
      environment(v); put(); await step(6, put, 0.2); gameCam(street.yaw, 0.2);
      return null;
    },
    async boat(v) {
      const Y = await import('/shipyard.js'), [x, z] = [900, -900];
      const sail = v.view === 'helm';
      environment(v); fitBoat(v.tier, Y); helm(x, z); const h = reach(100); tw.boat.heading = h;
      const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = sail ? 4 : 0; hoist(true); };
      await settle(keep); environment(v); await step(4, keep); gameCam(h);
      if (v.view === 'helm') { tw.cam.zoom = 1; gameCam(h + 0.55); await step(1.5, keep, 0.1); return null; }
      const b = boatBox(Y.TIERS[v.tier].lengthM), len = b.max.z - b.min.z, hi = b.max.y - b.min.y, mz = (b.max.z + b.min.z) / 2, my = (b.max.y + Math.max(b.min.y, -0.5)) / 2, beam = b.max.x - b.min.x;
      return () => {
        const t = Math.tan(38 / 2 * Math.PI / 180), asp = 16 / 9;
        if (v.view === 'deck') { const d = Math.max(len / 2 / (t * asp), beam / 2 / t) * 1.18 + Math.min(hi, 6); look(local(mz - len * 0.18, beam * 0.55, d), local(mz, 0, 0.5), 38); return; }
        const d = Math.max(hi / 2 / t, len / 2 / (t * asp)) * 1.12 + beam / 2;
        if (v.view === 'night') { look(local(mz + d * 0.55, d * 0.75, my * 0.7 + 1), local(mz, 0, my * 0.6), 40); return; }
        look(local(mz, d, my), local(mz, 0, my), 38);
      };
    },
    async cabin(v) {
      const Y = await import('/shipyard.js'), x = 900, z = -900;
      environment(v); fitBoat(v.tier, Y); helm(x, z, reach(100));
      const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.speed = 0; };
      await settle(keep); environment(v); await step(1, keep);
      tw.player.setMode('crew'); tw.crew.standAt(0, -0.9); await step(0.5, keep, 0.1);
      if (!tw.cabins.below) { tw.cabins.goBelow(); await step(5, keep, 0.2); }
      if (!tw.cabins.below) throw new Error('did not get below');
      const q = v.look ? [0, 1.7] : [-0.25, 0.3];
      tw.cabins.standAt?.(...q); gameCam(tw.boat.heading + v.look + (v.look ? -0.35 : 0.5), v.pitch ?? 0.55); await step(1.6, keep, 0.1);
      return null;
    },
    async sail(v) {
      const Y = await import('/shipyard.js'), [x, z] = v.spot, sp = v.speed ?? (v.wx === 'calm' ? 1.2 : 4);
      environment(v); fitBoat(v.tier, Y); helm(x, z); tw.boat.autoTrim = true; const h = reach(100); tw.boat.heading = h;
      const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = sp; hoist(true); };
      await settle(keep); environment(v); await step(v.wx === 'storm' ? 8 : 4, keep);
      tw.cam.zoom = v.cam.zoom ?? 1.5; gameCam(h);
      // a wake needs the boat to really travel: hold her speed and let her run
      if (v.run) await step(v.run, () => { tw.boat.heading = h; tw.boat.speed = sp; hoist(true); }, 0.1);
      else await step(2, keep, 0.1);
      const c = v.cam;
      if (c.t === 'astern') return () => look(local(-c.back, c.side, c.up), local(c.aim, 0, 0), c.fov);
      if (c.t === 'boat') return () => look(local(...c.p), local(...c.q), c.fov);
      return null;
    },
    async spot(v) {
      environment(v); fitBoat(0, await import('/shipyard.js'));
      await atBoat(v.x, v.z, reach(100)); environment(v); await step(4, () => helm(v.x, v.z));
      if (v.diveView) tw.cam.diveView = true;
      gameCam(tw.boat.heading); await step(1, () => { tw.boat.position.set(v.x, 0, v.z); }, 0.1);
      return v.cam.t === 'world' ? () => look(v.cam.p, v.cam.q, v.cam.fov) : null;
    },
    async walk(v) {
      const put = () => tw.player.setMode('walk', { x: v.x, z: v.z, facing: v.yaw });
      tw.boat.position.set(v.x + 60, 0, v.z - 60); environment(v); put(); await settle(put); environment(v); await step(3); gameCam(v.yaw, 0.3);
      return null;
    },
    async shore(v) {
      const I = await islandPoint(v.island), s = await shoreOf(I), dx = Math.sin(s.a), dz = Math.cos(s.a);
      const cx = I.x + dx * s.d, cz = I.z + dz * s.d, tx = dz, tz = -dx;
      tw.boat.position.set(cx + dx * 90, 0, cz + dz * 90); environment(v); await step(6, () => helm(cx + dx * 90, cz + dz * 90));
      gameCam(Math.atan2(-dx, -dz));
      return () => look([cx + dx * 14 + tx * 22, 7, cz + dz * 14 + tz * 22], [cx - tx * 8, 0, cz - tz * 8], 52);
    },
    async dive(v) {
      let { x, z, y, yaw } = v;
      if (x === 'reef') { x = tw.world.reef.x; z = tw.world.reef.z; }
      if (x === 'wreck') { const w = tw.world.wreck; x = w.x - 16; z = w.z + 10; y = w.y + 5; yaw = Math.atan2(w.x - x, w.z - z); }
      if (x === 'manta') {
        const P = window.__region, RA = await import('/regions/coral/islands/ringatoll.js');
        const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), m = RA.plan(RW).mantaRock;
        x = m.x + 16; z = m.z + 6; y = m.top - 2; yaw = Math.atan2(-16, -6);
      }
      if (x === 'cave') {
        // the cave in the home reef's wall (reef.js anchors.caves; the others there are overhangs), seen from 7 m out
        const c = tw.world.reefAnchors.caves.find((q) => !q.overhang);
        if (!c) throw new Error('no reef cave');
        const ox = c.x - tw.world.reef.x, oz = c.z - tw.world.reef.z, l = Math.hypot(ox, oz), nx = ox / l, nz = oz / l;
        x = c.x + nx * 7; z = c.z + nz * 7; y = c.y + 0.8; yaw = Math.atan2(-nx, -nz);
      }
      tw.boat.position.set(x - 6, 0, z - 6); tw.boat.speed = 0;
      const put = () => tw.player.setMode('dive', { x, z, y: y ?? undefined, facing: yaw });
      environment(v); put(); await settle(put); environment(v); put(); await step(3, () => { const p = tw.player.position; p.x = x; p.z = z; if (y != null) p.y = y; }, 0.1);
      gameCam(yaw, v.pitch); await step(0.4, () => { const p = tw.player.position; p.x = x; p.z = z; if (y != null) p.y = y; }, 0.1);
      if (v.cam?.t === 'up') return () => look([x - 3, -6.5, z - 3], [x + 2, -1, z + 2], 70);
      return null;
    },
    async person(v) {
      const D = tw.world.dock, P = tw.player;
      let x = -6, z = -30, yaw = 2.6;   // open sand on the home island's south side
      if (v.act === 'fish') { x = D.x; z = D.zend + 1.2; yaw = Math.PI; }   // the end of the home jetty, facing out
      if (v.act === 'swim') { x = D.x + 9; z = D.zend - 4; yaw = 1.2; }
      if (v.act === 'spear') { x = tw.world.reef.x; z = tw.world.reef.z; yaw = 0.8; }
      const mode = v.act === 'swim' ? 'swim' : v.act === 'spear' ? 'dive' : 'walk';
      const put = () => P.setMode(mode, { x, z, y: v.act === 'spear' ? -4 : undefined, facing: yaw });
      tw.boat.position.set(x + 50, 0, z - 50); environment(v); put(); await settle(put); environment(v); put();
      P.tool = v.act === 'fish' ? 'rod' : v.act === 'spear' ? 'spear' : 'hand';
      gameCam(yaw); await step(2.4);
      if (v.act === 'walk') { tw.keys.add('KeyW'); await step(1.3, null, 1 / 30); }
      if (v.act === 'swim') { tw.keys.add('KeyW'); await step(1.6, null, 1 / 30); }
      if (v.act === 'fish') { for (let k = 0; k < 100 && !tw.fishing; k++) await sleep(20); tw.fishing.debug.force(v.state, undefined, { range: 9 }); await step(1.2, null, 1 / 30); }
      const q = P.position.clone(), f = P.facing ?? yaw, c = v.cam;
      tw.keys.clear();
      return () => {
        const fx = Math.sin(f), fz = Math.cos(f), base = v.act === 'spear' || v.act === 'swim' ? q.y : tw.world.walkHeight(q.x, q.z);
        const y0 = v.act === 'spear' || v.act === 'swim' ? q.y : Math.max(q.y, base);
        look([q.x + fx * c.front + fz * c.side, y0 + c.up, q.z + fz * c.front - fx * c.side], [q.x, y0 + c.aimUp, q.z], c.fov);
      };
    },
    async folk(v) {
      await atBoat(-1600, -2600); const L = tw.town.layout || tw.town.computeLayout();
      const r = L.spots.quayRoot, put = () => tw.player.setMode('walk', { x: r.x, z: r.z, facing: 0 });
      tw.boat.position.set(r.x + 90, 0, r.z + 90); put(); await settle(put); environment(v); put(); await step(8, null, 0.2);
      // find the townsfolk as drawn: skinned or grouped figures near the quay
      for (let k = 0; k < 40 && !tw.people; k++) await sleep(20);
      const all = [];
      tw.scene.traverseVisible((o) => { if (o.name === 'character' || o.userData?.character) { const p = o.getWorldPosition(V3()); if (Math.hypot(p.x - r.x, p.z - r.z) < 90 && Math.hypot(p.x - r.x, p.z - r.z) > 1.5) all.push({ o, p }); } });
      if (!all.length) throw new Error('no townsfolk found');
      all.sort((a, b) => a.p.distanceTo(tw.player.position) - b.p.distanceTo(tw.player.position));
      const c = all[Math.min(v.n, all.length - 1)], wq = c.o.getWorldDirection(V3());
      return () => { const p = c.p; look([p.x + wq.x * 3.2 + wq.z * 1.1, p.y + 1.7, p.z + wq.z * 3.2 - wq.x * 1.1], [p.x, p.y + 1.0, p.z], 42); };
    },
    async crew(v) {
      const Y = await import('/shipyard.js'), x = 900, z = -900;
      environment(v); fitBoat(v.tier, Y); helm(x, z); const h = reach(100); tw.boat.heading = h;
      const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.heading = h; tw.boat.speed = 3; hoist(true); };
      await settle(keep); environment(v);
      const R = tw.roster;
      for (const [id, st] of [['nell', 'helm'], ['cadan', 'sails'], ['peter', null], ['mabel', null]]) { R.add({ id, name: id, source: 'rescue', status: 'crew' }); if (st) R.assign(id, st); }
      await step(4, keep, 0.1); gameCam(h);
      return () => (v.view === 'near' ? look(local(-5.5, 2.6, 3.8), local(-2.2, 0, 1.3), 46) : look(local(-9, 8, 7.5), local(0.5, 0, 1.5), 46));
    },
    async pet(v) {
      const x = 900, z = -900;
      environment(v); fitBoat(v.tier, await import('/shipyard.js')); helm(x, z, reach(100));
      const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.speed = 0; };
      await settle(keep); environment(v);
      tw.state.g.money = 99999; const res = tw.pet.buy(v.pet, 'Pip', 0); if (!res.ok) throw new Error(res.reason);
      await step(2, keep, 0.1);
      const D = tw.pet.debug;
      // the cat sits on the foredeck, clear of the helmsman
      if (v.pet === 'cat') { D.place(0.35, 2.4); D.force('sit', 30); } await step(1.5, keep, 0.1);
      gameCam(tw.boat.heading);
      if (!D.rig) throw new Error('the pet was not built');
      return () => {
        // the pet is only placed while the camera is near the boat, so bring it close and run the pet once
        tw.boat.group.updateMatrixWorld(true); look(local(8, 3, 4), local(0, 0, 1), 40);
        if (v.pet === 'cat') D.force('sit', 30);
        for (let i = 0; i < 4; i++) tw.pet.update(0.1);
        tw.boat.group.updateMatrixWorld(true);
        const q = tw.boat.group.worldToLocal(D.rig.root.getWorldPosition(V3()));
        const side = q.x > 0 ? 1 : -1;
        // the parrot sits high, under the boom: look from just aft and level with it, or the sail fills the picture
        if (v.pet === 'parrot') look(local(q.z - 1.3, q.x + side * 0.7, q.y + 0.15), local(q.z, q.x, q.y + 0.15), 40);
        else look(local(q.z + 1.3, q.x + side, q.y + 1.0), local(q.z, q.x, q.y + 0.2), 40);
      };
    },
    async ui(v) {
      fitBoat(0, await import('/shipyard.js'));
      tw.state.g.money = 1250;
      const D = tw.world.dock, x = 900, z = -900;
      const ashore = ['ashore', 'shop', 'yard', 'cooking', 'journal', 'pause'].includes(v.open);
      if (ashore) {
        // the market closes itself when you are away from the stall
        const at = v.open === 'shop' ? tw.market.stall.front : { x: D.x, z: D.zroot - 8 };
        const put = () => tw.player.setMode('walk', { x: at.x, z: at.z, facing: Math.PI });
        tw.boat.position.set(D.x + 12, 0, D.zend); environment(v); put(); await settle(put); environment(v); await step(3); gameCam(Math.PI);
      } else {
        environment(v); helm(x, z, reach(100)); const keep = () => { tw.boat.position.set(x, 0, z); tw.boat.speed = 3; hoist(true); };
        await settle(keep); environment(v); await step(4, keep); gameCam(tw.boat.heading);
      }
      if (v.open === 'pause') tw.menu.open();
      if (v.open === 'title') tw.menu.showTitle();
      if (v.open === 'map') tw.map.open();
      if (v.open === 'journal') tw.journal.open();
      if (v.open === 'shop') tw.market.open();
      if (v.open === 'yard') tw.yard.open();
      if (v.open === 'cooking') tw.cooking.open('station', 'campfire', { fire: true });
      tw.advance(0.2);
      return null;
    },
  };

  window.__ref = async (v) => {
    window.__reseed(hash(v.name));
    closeAll(); tw.keys.clear(); tw.pressed.clear();
    if (tw.cabins.below) { tw.cabins.goUp(); for (let i = 0; i < 20 && tw.cabins.below; i++) tw.advance(0.25); }
    tw.cam.diveView = false; tw.clock.t = 1000;
    const place = await KINDS[v.kind](v);
    const at = (await import('/region.js')).REGION.id, want = (v.page || 'home').split(':')[0];
    if (at !== want) throw new Error(`this view belongs to the ${want} region but the game is in ${at}`);
    // LOD and other distance rules run off the camera while drawing, so the fixed camera is set last
    const C = tw.camera;
    if (place) place();
    const p0 = C.position.clone(), q0 = C.quaternion.clone();
    tw.fx.prepass(); C.position.copy(p0); C.quaternion.copy(q0); C.updateMatrixWorld();
    tw.post.render(tw.scene, C, true);
    if (v.kind === 'ui') return null;
    return tw.renderer.domElement.toDataURL('image/jpeg', 0.8);
  };
}
