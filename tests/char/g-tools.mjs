// Spear and rod in the real game: carry, charge, throw (land and under water); rod cast, wait, fight, landed. Plus a turntable.
export default async (h) => {
  await h.open();
  const mouse = async (held, pressed = false, released = false) => { if (pressed) { await h.page.mouse.move(640, 250); await h.page.mouse.down(); } if (released) await h.page.mouse.up(); };
  const L = async (tag) => h.log(tag, JSON.stringify(await h.P()));
  await h.ev(() => { const w = __tw.world, d = w.dockDeck.segments[1] ?? w.dockDeck.segments[0], p = __tw.player; p.setMode('walk', { x: (d.x0 + d.x1) / 2, z: d.z0 + 1.2, y: w.dockDeck.y, facing: Math.PI }); __tw.cam.yaw = Math.PI; });
  await h.adv(0.6);
  for (let i = 0; i < 8; i++) { await h.ev((i) => { __tw.player.model.rotation.y = 0; }, i); await h.shot(`_t${i}`, 4.6, i / 8 * 6.283, 1.3, 0.95, { x: 440, y: 110, width: 400, height: 500 }); h.cells.push(h.OUT + `_t${i}.png`); }
  h.sheet('g-turntable', 8);
  await h.shot('g-face', 1.5, 0.35, 1.55, 1.5);
  // spear: charge, hold, throw
  await mouse(true, true); await h.adv(0.25); await L('charge'); await h.cell(3.0, 1.2);
  await h.adv(0.5); await h.cell(3.0, 1.2); await h.shot('g-spear-charge', 2.2, 1.1, 1.5, 1.2);
  await mouse(false, false, true); await h.adv(0.07); await L('throw'); await h.cell(3.0, 1.2);
  await h.adv(0.1); await h.cell(3.0, 1.2);
  await h.adv(1.5);
  // rod
  await h.keys(['Digit2']); await h.adv(0.6); await L('rod idle'); await h.cell(3.0, 1.2);
  const F = (name, opts) => h.ev(([n, o]) => __tw.fishing.debug.force(n, undefined, o), [name, opts ?? {}]);
  await F('charge', { power: 0.9 }); await h.adv(0.4); await L('rod charge'); await h.cell(3.0, 1.2);
  await F('wait'); await h.adv(0.8); await L('rod wait'); await h.cell(3.0, 1.2);
  await F('fight'); await mouse(true, true); await h.adv(0.9); await L('rod fight'); await h.cell(3.0, 1.2); await h.shot('g-rod-fight', 2.4, 0.9, 1.5, 1.2);
  await h.adv(0.4); await h.cell(3.0, 2.0);
  await mouse(false, false, true);
  await F('landed'); await h.adv(0.4); await L('rod landed'); await h.cell(3.0, 1.2);
  h.sheet('g-tools', 5);
  h.log(JSON.stringify(await h.ev(() => { const r = __tw.player.model.userData.rig; return { tris: r.stats, lod: r.lod, wet: r.wet }; })));
};
