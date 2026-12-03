export default async (h) => {
  await h.open('mode=swim&cam=0', 800);
  const w = await h.ev(() => ({ dock: __tw.world.dock, deck: __tw.world.dockDeck, reef: __tw.world.reef, boat: { x: __tw.boat.position.x, z: __tw.boat.position.z, h: __tw.boat.heading } }));
  const tp = (x, z, mode = 'walk', extra = {}) => h.ev(([x, z, mode, extra]) => { __tw.player.setMode(mode, { x, z, facing: 0, ...extra }); __tw.player.velocity.set(0, 0, 0); }, [x, z, mode, extra]);
  const trace = async (label, n, step, f) => { const a = []; for (let i = 0; i < n; i++) { await h.adv(step); a.push(f(await h.P())); } h.log(label, a.join(' ')); };
  const g = (x, z) => h.ev(([x, z]) => __tw.world.groundAt(x, z), [x, z]);
  // open water south of the dock
  const ox = w.dock.x - 12, oz = w.dock.zend - 14; h.log('ground', await g(ox, oz));
  await tp(ox, oz, 'swim'); await h.adv(1);
  await h.keys(['KeyW']); await trace('swim accel sp:', 12, 0.15, (p) => p.sp.toFixed(2));
  await h.keys(['KeyD'], ['KeyW']); await trace('swim 90 turn sp/f:', 10, 0.15, (p) => `${p.sp.toFixed(2)}/${p.f.toFixed(2)}`);
  await h.clear(); const a0 = await h.P(); await trace('glide sp:', 10, 0.2, (p) => p.sp.toFixed(2)); const a1 = await h.P(); h.log('glide dist', Math.hypot(a1.x - a0.x, a1.z - a0.z).toFixed(2));
  await h.keys(['KeyW', 'ShiftLeft']); await h.adv(2); h.log('fast swim', (await h.P()).sp); await h.clear(); await h.adv(1.5);
  // dive
  await h.keys(['KeyC']); await trace('dive y:', 12, 0.2, (p) => `${p.mode[0]}${(p.y).toFixed(2)}`); await h.clear();
  await trace('hover deep y:', 6, 0.5, (p) => p.y.toFixed(2));
  await h.keys(['Space']); await h.adv(0.9); await h.clear(); h.log('near surface', await h.P());
  await trace('buoyancy y-sea:', 14, 0.3, (p) => `${p.mode[0]}${(p.y - p.sea).toFixed(2)}`);
  // breath
  await h.keys(['KeyC']); await h.adv(2.5); await h.clear();
  const b0 = (await h.P()).breath; await h.adv(10); const b1 = (await h.P()).breath; h.log('breath drain per 10 s', (b0 - b1).toFixed(3), 'expected', (10 / 45).toFixed(3));
  await h.keys(['KeyC']); await h.adv(45); await h.clear(); h.log('after 45 s down', await h.P());
  await trace('refill:', 8, 0.5, (p) => `${p.mode[0]}${p.breath.toFixed(2)}`);
  // dive along the bottom toward the island (rising ground)
  await tp(w.dock.x + 14, w.dock.zend - 10, 'swim'); await h.adv(0.5);
  await h.keys(['KeyC', 'KeyW']); await h.adv(1.2);
  { const a = []; for (let i = 0; i < 30; i++) { await h.adv(0.4); const p = await h.P(); a.push(`${p.mode[0]} z${p.z.toFixed(1)} y${p.y.toFixed(2)} g${(await g(p.x, p.z)).toFixed(2)} v${p.sp.toFixed(1)}`); if (p.mode === 'walk' && p.y > 0.3) break; } h.log('dive to shore:\n ' + a.join('\n ')); }
  await h.clear();
  // dock climb
  await tp(w.deck.x0 - 1.0, w.dock.zend + 10, 'swim'); await h.adv(0.4); h.log('prompt by dock:', (await h.P()).prompt);
  await h.keys(['KeyE']); await trace('climb:', 9, 0.1, (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)})`);
  // boat boarding from the water
  await tp(w.boat.x + 2.5, w.boat.z, 'swim'); await h.adv(0.4); h.log('prompt by boat:', (await h.P()).prompt);
  await h.keys(['KeyE']); await trace('board:', 9, 0.12, (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  h.log('helm prompt', (await h.P()).prompt);
  await h.keys(['KeyE']); await trace('overboard:', 9, 0.12, (p) => `${p.mode[0]}(${p.y.toFixed(2)})`);
};
