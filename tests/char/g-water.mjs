// Water and scripted moves in the real game: tread, crawl, dive, climb onto the dock and the boat, overboard, knocked overboard.
export default async (h) => {
  await h.open();
  const L = async (tag) => h.log(tag, JSON.stringify(await h.P()));
  // deep water off the dock end
  await h.ev(() => { const w = __tw.world, d = w.dock, p = __tw.player; p.setMode('swim', { x: d.x + 6, z: d.zend - 6, facing: 0 }); __tw.cam.yaw = 0; });
  await h.adv(1.5); await L('tread'); await h.cell(3.2, 0.6, 1.0, 0.2);
  await h.keys(['KeyW']); await h.adv(1.3); await L('crawl'); await h.cell(3.2, 1.3, 1.0, 0.1);
  await h.adv(0.35); await h.cell(3.2, 1.3, 1.0, 0.1);
  await h.keys(['KeyC']); await h.adv(1.4); await L('dive'); await h.cell(3.2, 1.3, 0.3, 0.2);
  await h.keys([], ['KeyC', 'KeyW']); await h.adv(1.2); await L('hover'); await h.cell(3.2, 1.0, 0.3, 0.2);
  await h.keys(['Space']); await h.adv(3); await h.clear(); await h.adv(1.0);
  h.sheet('g-swim', 5);
  // dock climb
  await h.ev(() => { const w = __tw.world, d = w.dockDeck.segments[0], p = __tw.player; p.setMode('swim', { x: d.x1 + 1.3, z: (d.z0 + d.z1) / 2, facing: -1.57 }); });
  await h.adv(0.6); await h.keys(['KeyE']); await h.adv(0.034); await L('dock climb start');
  for (const u of [0.1, 0.22, 0.34, 0.46, 0.58, 0.7, 0.84, 1.02]) { const p = await h.P(); await h.adv(Math.max(0.034, (u - p.u) * 1.15)); await h.cell(3.0, 2.0, 1.4, 0.6); }
  await h.adv(0.4); await L('on dock'); await h.cell(3.0, 2.0, 1.4, 0.9);
  h.sheet('g-climb-dock', 5);
  // boat: climb from the water
  await h.ev(() => { const b = __tw.boat, p = __tw.player, hh = b.heading; b.setAnchor?.(true); p.setMode('swim', { x: b.position.x + Math.cos(hh) * 2.4, z: b.position.z - Math.sin(hh) * 2.4, facing: hh - 1.57 }); });
  await h.adv(0.5); await h.keys(['KeyE']); await h.adv(0.034); await L('boat climb start');
  for (let i = 0; i < 9; i++) { await h.adv(0.14); await h.cell(3.4, 1.9, 1.6, 0.5); }
  await L('aboard'); await h.adv(0.5); await h.cell(3.4, 1.9, 1.6, 0.5);
  h.sheet('g-climb-boat', 5);
  // jump overboard from the helm
  await h.keys(['KeyE']); await h.adv(0.034); await L('overboard start');
  for (let i = 0; i < 7; i++) { await h.adv(0.12); await h.cell(4.0, 0.0, 1.2, 0.2); }
  await h.adv(0.6); await L('in water'); await h.cell(4.0, 0.3, 1.2, 0.2);
  h.sheet('g-overboard', 4);
  // back aboard, then knocked overboard by a wave
  await h.ev(() => __tw.player.setMode('helm')); await h.adv(0.3);
  const land = await h.ev(() => { const p = __tw.player; p.setMode('walk', { x: __tw.world.dock.x, z: __tw.world.dock.zroot + 6 }); const r = p.knockOverboard(1, 0); p.setMode('helm'); return r; });
  const ok = await h.ev(() => __tw.player.knockOverboard(Math.cos(__tw.boat.heading), -Math.sin(__tw.boat.heading)));
  h.log('knock on land', land, 'knock at helm', ok); await L('knock start');
  for (let i = 0; i < 6; i++) { await h.adv(0.14); await h.cell(4.2, 0.3, 1.4, 0.4); }
  await h.adv(0.3); await L('spluttering'); await h.cell(3.4, 0.5, 1.0, 0.2);
  await h.adv(2.2); await L('after'); await h.cell(3.4, 0.5, 1.0, 0.2);
  h.sheet('g-knock', 4);
};
