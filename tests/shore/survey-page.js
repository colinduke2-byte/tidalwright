// Shore survey (agent G), runs inside the page (window.__tw). For every island and every `step` degrees: find the outermost
// waterline on that bearing, put a swimmer 2 m deeper than wading depth offshore, hold W toward the shore and see whether the
// player walks out onto land. Returns one row per bearing. Arg: { ids, step, only }.
async (arg) => {
  const tw = window.__tw, { player, world, ocean, discoveries, cam } = tw, field = world.field;
  const { ATLAS } = arg; const ISL = ATLAS;
  tw.freeze = true; tw.noRender = true;
  const G = (x, z) => world.groundAt(x, z);
  const out = [];
  const dt = 1 / 30;
  let t = tw.clock.t;
  const keys = new Set(['KeyW']), NO = new Set();
  function warm(x, z) {   // stream the island in around (x, z)
    const f = { x, y: 0, z };
    for (let k = 0; k < 400; k++) {
      world.update(t, f); discoveries.update(dt, t, f);
      const rec = world.islands.find((r) => Math.hypot(r.x - x, r.z - z) < r.r * 2.2);
      if (!rec || rec.loaded) { if (k > 4) break; }
    }
  }
  for (const I of ISL) {
    if (arg.ids && !arg.ids.includes(I.id)) continue;
    const reach = I.kind === 'home' ? 420 : I.r * 1.55;
    let warmed = false;
    for (let deg = 0; deg < 360; deg += arg.step) {
      if (arg.only && !arg.only.includes(deg)) continue;
      const a = deg * Math.PI / 180, sx = Math.sin(a), sz = Math.cos(a);
      // outermost waterline crossing along the ray (land inside, water outside)
      let dW = -1;
      // (land at least 3 m deep along the ray, so a sea stack or a speck of sand awash is not taken for the shore)
      for (let d = reach; d > 0; d -= 0.5) { if (G(I.x + sx * d, I.z + sz * d) >= 0 && G(I.x + sx * (d - 1.5), I.z + sz * (d - 1.5)) >= 0 && G(I.x + sx * (d - 3), I.z + sz * (d - 3)) >= 0) { dW = d; break; } }
      if (dW < 0) { out.push({ id: I.id, deg, res: 'no-shore' }); continue; }
      // refine the waterline to 5 cm
      let lo = dW, hi = dW + 0.5; for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (G(I.x + sx * m, I.z + sz * m) >= 0) lo = m; else hi = m; }
      dW = lo;
      const Wx = I.x + sx * dW, Wz = I.z + sz * dW;
      let wide = 0; while (wide < 8 && G(I.x + sx * (dW - wide - 0.5), I.z + sz * (dW - wide - 0.5)) >= 0) wide += 0.5;   // dry land on this bearing
      const need = Math.min(3, Math.max(0.3, wide * 0.5));
      // start: first point seaward deeper than 1.6 m, then 4 m more (max 80 m out)
      let dS = dW + 2; while (dS < dW + 80 && G(I.x + sx * dS, I.z + sz * dS) > -1.6) dS += 1;
      dS += 4;
      const Sx = I.x + sx * dS, Sz = I.z + sz * dS, yaw = Math.atan2(-sx, -sz);
      if (!warmed) { warm(Sx, Sz); warmed = true; }
      tw.boat.position.set(I.x + sx * (dS + 60), 0, I.z + sz * (dS + 60)); tw.boat.speed = 0;
      const startG = G(Sx, Sz);
      player.setMode(startG < -1.15 ? 'swim' : 'walk', { x: Sx, z: Sz, facing: yaw }); player.velocity.set(0, 0, 0);
      cam.reset(yaw); 
      const prog = () => (dW - (sx * (player.position.x - I.x) + sz * (player.position.z - I.z)));   // metres inland of the waterline
      const T = (dS - dW + 12) / 1.2 + 8;
      let res = 'timeout', win = [], n = Math.round(T / dt), side = 0, sideT = 0, dodges = 0, said = '';
      player.message = '';
      for (let i = 0; i < n; i++) {
        t += dt; tw.clock.t = t;
        ocean.update(t, player.position);
        // a player steers round a rock in the way: when held up next to a prop, swerve 60 degrees for a second (up to 4 times)
        const camYaw = sideT > 0 ? yaw + side * 1.05 : yaw; sideT -= dt;
        player.update(dt, t, { keys, pressed: NO, camYaw, lookY: 0, locked: false, faceAim: false });
        if (player.message) said = player.message;
        if ((i % 15) === 0) { world.update(t, player.position); discoveries.update(dt * 15, t, player.position); }
        const p = prog();
        if (player.mode === 'walk' && p >= need && G(player.position.x, player.position.z) > 0.05) { res = dodges ? 'ok-round-rock' : 'ok'; break; }
        win.push(p); if (win.length > 90) win.shift();
        if (sideT <= 0 && win.length >= 45 && win[win.length - 1] - win[win.length - 45] < 0.12 && dodges < 6) {
          const px = player.position.x, pz = player.position.z;
          if (world.obstaclesNear(px, pz, 1.0).length + world.boxesNear(px, pz, 1.0).length > 0) { dodges++; side = dodges % 2 ? 1 : -1; sideT = 1.0 + 0.4 * dodges; win.length = 0; continue; }
        }
        if (win.length === 90 && win[89] - win[0] < 0.25) { res = 'stuck'; break; }
      }
      const px = player.position.x, pz = player.position.z;
      const row = { id: I.id, deg, res, mode: player.mode, x: +px.toFixed(1), z: +pz.toFixed(1), y: +player.position.y.toFixed(2), g: +G(px, pz).toFixed(2),
        prog: +prog().toFixed(2), W: [+Wx.toFixed(1), +Wz.toFixed(1)] };
      if (res !== 'ok') {
        // terrain profile along the bearing around the stuck point: metres inland -> height
        const p0 = prog(), prof = [];
        for (let q = -4; q <= 6; q += 0.5) { const d = dW - (p0 + q); prof.push(+G(I.x + sx * d, I.z + sz * d).toFixed(2)); }
        row.prof = prof;
        const sf = (q) => { const d = dW - (p0 + q); return G(I.x + sx * d, I.z + sz * d); };
        row.rise3 = +(Math.max(sf(1), sf(2), sf(3)) - sf(0)).toFixed(2);   // how much higher it is within 3 m ahead
        const ob = world.obstaclesNear ? world.obstaclesNear(px, pz, 0.8) : [];
        row.props = ob.length + (world.boxesNear ? world.boxesNear(px, pz, 0.8).length : 0);
        // what stopped us: a cliff (the ground ahead climbs > 2 m per metre over a rise of 1.5 m or more), a rock or other
        // prop, or neither (an invisible lip: the bug)
        let steep = 0; for (let q = 0; q < 3; q += 0.25) steep = Math.max(steep, (sf(q + 0.5) - sf(q)) / 0.5);
        row.steep = +steep.toFixed(2);
        row.why = (steep > 2 && row.rise3 > 1.5) || /steep/i.test(said) ? 'cliff' : row.props ? 'rock' : 'lip';
        row.said = said;
        row.walkH = world.walkHeight ? +world.walkHeight(px + sx * -0.5, pz + sz * -0.5).toFixed(2) : null;
      }
      out.push(row);
    }
  }
  return out;
}
