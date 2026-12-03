export default async (h) => {
  await h.open('mode=walk&cam=0', 800);
  const w = await h.ev(() => ({ dock: __tw.world.dock, deck: __tw.world.dockDeck }));
  const tp = (x, z, mode = 'walk', extra = {}) => h.ev(([x, z, mode, extra]) => { __tw.player.setMode(mode, { x, z, facing: 0, ...extra }); __tw.player.velocity.set(0, 0, 0); }, [x, z, mode, extra]);
  const trace = async (label, n, step, f) => { const a = []; for (let i = 0; i < n; i++) { await h.adv(step); a.push(f(await h.P())); } h.log(label, a.join(' ')); };
  // interactable
  await h.ev(() => { window.__used = 0; const p = __tw.player.position; __tw.state.addInteractable({ id: 't', x: p.x + 1, z: p.z, r: 2.5, label: 'E open the market', use: () => { window.__used++; } }); });
  await h.adv(0.3); h.log('prompt', (await h.P()).prompt);
  await h.keys(['KeyE']); await h.adv(0.1); h.log('used', await h.ev(() => window.__used));
  // dock root: walk from the beach up onto the dock and back down (steps)
  await tp(w.dock.x, w.deck.z1 + 3); await h.adv(0.3);
  await h.keys(['KeyS']); await trace('beach -> dock y:', 12, 0.1, (p) => `${p.z.toFixed(1)}/${p.y.toFixed(2)}`);
  await h.keys(['KeyW'], ['KeyS']); await trace('dock -> beach y:', 12, 0.1, (p) => `${p.z.toFixed(1)}/${p.y.toFixed(2)}`); await h.clear();
  // run up the hill and down: speed
  await tp(-10, -10); await h.adv(0.3); await h.keys(['KeyW', 'ShiftLeft']); await trace('uphill run sp/y:', 8, 0.4, (p) => `${p.sp.toFixed(1)}/${p.y.toFixed(1)}`);
  await h.keys(['KeyS'], ['KeyW']); await trace('downhill run sp/y:', 6, 0.4, (p) => `${p.sp.toFixed(1)}/${p.y.toFixed(1)}`); await h.clear();
  // helm: sail the boat next to the dock head, step ashore
  await h.ev(([x, z]) => { __tw.boat.position.set(x, 0, z); __tw.boat.speed = 0; __tw.player.setMode('helm'); }, [w.deck.x1 + 2.2, w.deck.z0 + 2]);
  await h.adv(0.5); h.log('helm prompt', (await h.P()).prompt);
  await h.keys(['KeyE']); await trace('step ashore:', 8, 0.1, (p) => `${p.mode[0]}(${p.x.toFixed(2)},${p.y.toFixed(2)})`);
  h.log('on dock prompt', (await h.P()).prompt);
  await h.keys(['KeyE']); await h.adv(0.8); h.log('back', (await h.P()).mode);
  // swim throw at a fish below
  const f = await h.ev(() => { const p = __tw.player.position; const hs = __tw.life.fishNear(p.x, -2, p.z, 80).filter((f) => f.species.family === 'bony' && f.y < -1.2 && f.y > -3.5); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z, name: f.species.name } : null; });
  h.log('fish', f);
  if (f) {
    await tp(f.x + 3, f.z + 2, 'swim'); await h.adv(1.5);
    for (let k = 0; k < 3; k++) {
      const f2 = await h.ev(() => { const p = __tw.player.position; const hs = __tw.life.fishNear(p.x, -2, p.z, 9).filter((f) => f.species.family === 'bony' && f.y < -0.8); const f = hs[0]; return f ? { x: f.x, y: f.y, z: f.z, name: f.species.name, d: f.dist } : null; });
      if (!f2) { h.log('no fish near'); break; }
      const s = await h.proj(f2); await h.page.mouse.move(s.x, s.y); if (k === 0) await h.page.mouse.down(); await h.adv(0.2);
    }
    const S = () => h.ev(() => { const d = __tw.player.debug; return `${d.spear.state}${d.spear.hit ? '*' : ''} lock${d.aim.locked ? 1 : 0} reach${d.aim.inReach ? 1 : 0}`; });
    h.log('surface aim', await S()); await h.page.mouse.up();
    const tr = []; for (let i = 0; i < 45; i++) { await h.adv(1 / 30); tr.push(await S()); } h.log([...new Set(tr)].join(' | '), 'bag', await h.ev(() => __tw.state.g.bag.length));
  }
};
