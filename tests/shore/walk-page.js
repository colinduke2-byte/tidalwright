// In-page (window.__tw): (1) for each island, the share of dry land steeper than the walking limit (gradient over +-0.6 m
// above 2: rock faces and cliffs); (2) on home, walk in straight lines between the dock root, the market stall, the hut,
// the camp fire and the rowboat and report whether each leg arrives. Arg: { ATLAS }.
async (arg) => {
  const tw = window.__tw, { player, world, ocean, discoveries, cam, market } = tw, G = (x, z) => world.groundAt(x, z);
  tw.freeze = true; tw.noRender = true;
  const steep = {};
  for (const I of arg.ATLAS) {
    const R = I.kind === 'home' ? 75 : I.r * 1.2, n = 120, B = 0.6; let land = 0, st = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = I.x - R + 2 * R * (i + 0.5) / n, z = I.z - R + 2 * R * (j + 0.5) / n, h = G(x, z); if (h < 0.3) continue;
      land++; const gx = (G(x + B, z) - G(x - B, z)) / (2 * B), gz = (G(x, z + B) - G(x, z - B)) / (2 * B); if (gx * gx + gz * gz > 4) st++;
    }
    steep[I.id] = { land, steepPct: +(100 * st / Math.max(1, land)).toFixed(1) };
  }
  const dock = world.dock, st = market.stall, P = { dock: { x: dock.x, z: dock.zroot + 1.5 }, stall: { x: st.x ?? st.position.x, z: (st.z ?? st.position.z) + 2.5 }, hut: { x: world.hut.x + 3.5, z: world.hut.z + 3.5 }, fire: { x: world.fire.x + 2, z: world.fire.z }, top: { x: -14, z: 12 } };
  const legs = [], keys = new Set(['KeyW']), NO = new Set(); let t = tw.clock.t;
  for (const a in P) for (const b in P) {
    if (a === b) continue;
    const A = P[a], Bp = P[b];
    player.setMode('walk', { x: A.x, z: A.z }); player.velocity.set(0, 0, 0);
    let ok = false, steps = 0;
    for (let i = 0; i < 30 * 40; i++) {
      t += 1 / 30; tw.clock.t = t; const dx = Bp.x - player.position.x, dz = Bp.z - player.position.z;
      if (Math.hypot(dx, dz) < 1.2) { ok = true; steps = i; break; }
      player.update(1 / 30, t, { keys, pressed: NO, camYaw: Math.atan2(dx, dz), lookY: 0, locked: false, faceAim: false });
    }
    legs.push([a, b, ok, +(steps / 30).toFixed(1), +Math.hypot(Bp.x - player.position.x, Bp.z - player.position.z).toFixed(1)]);
  }
  return { steep, legs };
}
