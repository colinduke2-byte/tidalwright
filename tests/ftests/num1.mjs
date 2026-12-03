export default async (h) => {
  const W = () => h.ev(() => ({ dock: __tw.world.dock, deck: __tw.world.dockDeck, boxes: __tw.world.boxes.slice(0, 6), obs: __tw.world.obstacles.slice(0, 4), hut: __tw.world.hut }));
  await h.open('mode=walk&cam=0', 800);
  const w = await W(); h.log(JSON.stringify(w));
  const tp = (x, z, mode = 'walk', extra = {}) => h.ev(([x, z, mode, extra]) => { __tw.player.setMode(mode, { x, z, facing: 0, ...extra }); __tw.player.velocity.set(0, 0, 0); }, [x, z, mode, extra]);
  const trace = async (label, n, step, f = (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`) => { const a = []; for (let i = 0; i < n; i++) { await h.adv(step); a.push(f(await h.P())); } h.log(label, a.join(' ')); };
  // 1. walk along the dock toward land through the crates and barrel (cam=0 => W = +z)
  const b = w.boxes.find((b) => !b.hut) ?? w.boxes[0];
  await tp(b.x - 0.1, b.z - 3); await h.adv(0.3);
  await h.keys(['KeyW']); await trace('into crate:', 10, 0.2); await h.clear();
  // 2. into the hut wall diagonally
  const hb = w.boxes.find((b) => b.hut);
  await tp(hb.x - 5, hb.z - 5); await h.adv(0.3);
  await h.keys(['KeyW', 'KeyA']); await trace('into hut diag:', 12, 0.25); await h.clear();
  // 3. fall off the dock side
  await tp(w.dock.x, w.dock.zend + 8); await h.adv(0.3);
  await h.keys(['KeyD']); await trace('off dock:', 14, 0.1, (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)},sea${p.sea})`); await h.clear();
  await trace('bob after splash:', 8, 0.15, (p) => (p.y - p.sea).toFixed(2));
  h.log('prompt in water by dock:', (await h.P()).prompt);
  await h.keys(['KeyE']); await trace('climb:', 8, 0.12, (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  // 4. beach: walk into the sea from the beach east of the dock, then back
  let bx = w.dock.x + 8, bz = w.dock.zroot; 
  const g = (x, z) => h.ev(([x, z]) => __tw.world.groundAt(x, z), [x, z]);
  while (await g(bx, bz) > 0.5) bz -= 1;
  await tp(bx, bz + 1); await h.adv(0.3); h.log('beach start', await h.P());
  await h.keys(['KeyS']);
  const pel = () => h.ev(() => { const p = __tw.player; return (p.position.y + p.model.children[0].position.y).toFixed(2); });
  { const a = []; for (let i = 0; i < 26; i++) { await h.adv(0.2); const p = await h.P(); a.push(`${p.mode[0]} y${p.y.toFixed(2)} sea${p.sea} pel${await pel()} v${p.sp.toFixed(1)}`); } h.log('wade out:\n ' + a.join('\n ')); }
  await h.keys(['KeyW'], ['KeyS']);
  { const a = []; for (let i = 0; i < 22; i++) { await h.adv(0.2); const p = await h.P(); a.push(`${p.mode[0]} y${p.y.toFixed(2)} sea${p.sea} pel${await pel()} v${p.sp.toFixed(1)}`); } h.log('wade in:\n ' + a.join('\n ')); }
  await h.clear();
};
