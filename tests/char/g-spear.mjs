// Under water: draw and throw the spear; then back to the boat, sail a little (core loop smoke test).
export default async (h) => {
  await h.open();
  await h.ev(() => { const d = __tw.world.dock, p = __tw.player; p.setMode('dive', { x: d.x + 8, z: d.zend - 10, y: -1.5, facing: 0 }); });
  await h.adv(0.5);
  await h.page.mouse.move(700, 300); await h.page.mouse.down(); await h.adv(0.6);
  const S = () => h.ev(() => { const p = __tw.player, s = p.debug.spear; return { mode: p.mode, clip: p.animState.clip, charge: +p.charge.toFixed(2), spear: s.state, d: +s.d.toFixed(1) }; });
  h.log('draw', JSON.stringify(await S())); await h.cell(3.0, 1.3, 0.2, 0.1);
  await h.page.mouse.up(); await h.adv(0.1); h.log('thrown', JSON.stringify(await S())); await h.cell(3.4, 1.3, 0.2, 0.1);
  await h.adv(0.4); h.log('flying', JSON.stringify(await S()));
  await h.adv(2.5); h.log('back', JSON.stringify(await S()));
  h.sheet('g-spear-dive', 2);
  await h.ev(() => __tw.player.setMode('helm')); await h.keys(['KeyW', 'KeyD']); await h.adv(4); await h.clear();
  h.log('sailing', JSON.stringify(await h.ev(() => ({ mode: __tw.player.mode, speed: +__tw.boat.speed.toFixed(2), helm: __tw.player.debug.helmAnim.state }))));
  await h.ev(() => { __tw.noRender = false; }); await h.page.waitForTimeout(1500);
  h.log(JSON.stringify(await h.info()));
};
