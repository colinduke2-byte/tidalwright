// On-foot states in the real game: idle, walk, run, jump, land, wade.
export default async (h) => {
  await h.open();
  const spot = await h.ev(() => { const w = __tw.world, d = w.dock; let best = null;
    for (let r = 4; r < 120 && !best; r += 2) for (let i = 0; i < 24 && !best; i++) { const a = i / 24 * 6.283, x = d.x + Math.sin(a) * r, z = d.zroot + Math.cos(a) * r, g = w.groundAt(x, z); if (g > 0.5 && g < 3 && Math.abs(w.groundAt(x + 6, z) - g) < 0.6 && Math.abs(w.groundAt(x - 6, z) - g) < 0.6 && Math.abs(w.groundAt(x, z + 6) - g) < 0.6) best = { x, z }; }
    __tw.player.setMode('walk', { x: best.x, z: best.z, facing: 0 }); __tw.cam.yaw = 1.57; return best; });
  h.log('spot', JSON.stringify(spot));
  await h.adv(0.5); await h.cell();                                   // idle
  await h.adv(3.0); await h.cell(3.2, 0.3);                           // idle later (weight shift, look)
  await h.keys(['KeyW']); await h.adv(0.7); await h.cell(3.2, 1.2);   // walk
  await h.adv(0.2); await h.cell(3.2, 1.6);
  await h.keys(['ShiftLeft']); await h.adv(0.6); await h.cell(3.4, 1.4);   // run
  await h.adv(0.13); await h.cell(3.4, 1.4);
  await h.keys(['Space']); await h.adv(0.2); h.log(JSON.stringify(await h.P())); await h.cell(3.4, 1.4);   // jump up
  await h.adv(0.3); await h.cell(3.4, 1.4);                           // coming down
  await h.adv(0.27); h.log(JSON.stringify(await h.P())); await h.cell(3.4, 1.4);   // landing
  await h.clear(); await h.adv(0.6);
  await h.keys(['Space']); await h.adv(0.33); await h.cell(3.2, 0.5);      // standing jump apex
  await h.adv(0.45); await h.cell(3.2, 0.5);                          // land
  h.log(JSON.stringify(await h.P()));
  // wade: walk toward the sea
  await h.ev(() => { const w = __tw.world, p = __tw.player; let b = null; for (let r = 2; r < 60 && !b; r += 1) for (let i = 0; i < 24 && !b; i++) { const a = i / 24 * 6.283, x = p.position.x + Math.sin(a) * r, z = p.position.z + Math.cos(a) * r, g = w.groundAt(x, z); if (g < -0.55 && g > -0.8) b = { x, z, a }; } p.setMode('walk', { x: b.x, z: b.z, facing: b.a + 1.57 }); __tw.cam.yaw = b.a + 1.57; });
  await h.keys(['KeyW']); await h.adv(0.8); h.log(JSON.stringify(await h.P())); await h.cell(3.4, 1.2);
  await h.clear();
  h.sheet('g-foot', 4);
  h.log(JSON.stringify(await h.info()));
};
