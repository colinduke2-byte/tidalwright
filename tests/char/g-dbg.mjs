export default async (h) => {
  await h.open();
  await h.ev(() => { const w = __tw.world, d = w.dockDeck.segments[1] ?? w.dockDeck.segments[0], p = __tw.player; p.setMode('walk', { x: (d.x0 + d.x1) / 2, z: d.z0 + 1.2, y: w.dockDeck.y, facing: Math.PI }); });
  await h.adv(0.3);
  await h.page.mouse.move(640, 250); await h.page.mouse.down(); await h.adv(0.3);
  h.log(JSON.stringify(await h.ev(() => { const p = __tw.player, s = p.debug.st; return { held: p.mouse.held, charging: s.charging, charge: s.charge, want: s.wantCharge, tool: p.tool, spear: p.debug.spear.state, reload: s.reloadT, fa: !!(__tw.fishing && __tw.fishing.active), clip: p.debug.anim.state, el: document.elementFromPoint(640, 250)?.tagName + '.' + document.elementFromPoint(640, 250)?.className }; })));
};
