export default async (h) => {
  await h.open('mode=walk&cam=0', 800);
  const w = await h.ev(() => ({ dock: __tw.world.dock, deck: __tw.world.dockDeck }));
  const tp = (x, z, mode = 'walk', extra = {}) => h.ev(([x, z, mode, extra]) => { __tw.player.setMode(mode, { x, z, facing: 0, ...extra }); __tw.player.velocity.set(0, 0, 0); }, [x, z, mode, extra]);
  const g = (x, z) => h.ev(([x, z]) => __tw.world.groundAt(x, z), [x, z]);
  const S = () => h.ev(() => { const d = __tw.player.debug; return { s: d.spear.state, d: +d.spear.d.toFixed(2), hit: !!d.spear.hit, locked: d.aim.locked, reach: d.aim.inReach, charge: +__tw.player.charge.toFixed(2), full: d.aim.full }; });
  // beach wading sequence
  let bx = w.dock.x + 8, bz = w.dock.zroot; while (await g(bx, bz) > 0.2) bz -= 1;
  await tp(bx, bz + 3); await h.adv(1.5); await h.shot('v1-beach-idle');
  await h.keys(['KeyS']); await h.adv(1.6); await h.shot('v2-wade');
  await h.adv(0.9); await h.seq('seq-wade-to-swim', 8, 0.25, 240);
  await h.shot('v3-swim');
  await h.seq('seq-swim', 8, 0.12, 240);
  await h.clear(); await h.adv(2); await h.shot('v4-tread');
  // dock end ladder + throw from the dock at fish below
  await tp(w.dock.x + 0.8, w.deck.z0 + 1.0); await h.adv(1.5);
  const p = await h.P();
  const s = await h.proj({ x: p.x - 3, y: -1, z: p.z - 4 }); await h.page.mouse.move(s.x, s.y); await h.page.mouse.down(); await h.adv(0.6);
  h.log('dock aim', await S()); await h.shot('v5-dock-aim'); await h.page.mouse.up();
  const tr = []; for (let i = 0; i < 40; i++) { await h.adv(1 / 30); const q = await S(); tr.push(q.s + ':' + q.d); if (q.s === 'hand') break; } h.log('dock throw', tr.join(' '));
  // swim next to dock end: ladder and prompt
  await tp(w.dock.x + 0.8, w.deck.z0 - 1.6, 'swim'); await h.adv(1); h.log('ladder prompt:', (await h.P()).prompt); await h.shot('v6-dock-ladder');
  await h.keys(['KeyE']); await h.adv(0.35); await h.shot('v7-climbing'); await h.adv(1); h.log(await h.P());
  // boat: swim beside, board
  const b = await h.ev(() => ({ x: __tw.boat.position.x, z: __tw.boat.position.z, h: __tw.boat.heading }));
  await tp(b.x - Math.sin(b.h) * 4.6, b.z - Math.cos(b.h) * 4.6, 'swim'); await h.adv(1.2); h.log('boat prompt:', (await h.P()).prompt); await h.shot('v8-boat-ladder');
  await h.keys(['KeyE']); await h.adv(0.4); await h.shot('v9-boarding'); await h.adv(1); h.log(await h.P());
};
