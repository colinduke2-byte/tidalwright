// Screenshots of the fleet, slots and fitting panel into p4shots/yard5/: node --import ./tests/zone/on-index.mjs tests/yard/shots5.mjs
import { open, ROOT } from '../zone/harness.mjs';
for (const [label, width, height] of [['desktop', 1280, 800], ['phone', 390, 844]]) {
  const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width, height });
  h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 600)));
  await h.ev(() => {
    const tw = __tw, { yard, state, boat, world } = tw;
    tw.freeze = true; tw.noRender = true; state.g.money = 120000; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
    yard.buyTier(1); yard.buyUp('keel'); yard.buyUp('rudder'); yard.buyUp('lights'); yard.buyUp('rods'); yard.buyUp('sonar'); yard.rename('Gull');
    yard.buyTier(3); yard.buyUp('bunk'); yard.buyUp('crane'); yard.rename('Albatross');
    yard.buyTier(0); yard.buyUp('copper'); yard.buyUp('signal');
    yard.movePart('rudder', 1, 'store'); yard.movePart('keel', 1, 3);
    state.g.money = 63250; yard.buyTier(1); yard.addWear('hull', 42); yard.addWear('sail', 18); state.g.hold.push({ id: 90, speciesId: 'snapper', name: 'Snapper', length: 40, weight: 38, method: 'rod', caughtDay: 1, caughtTime: 0 }); yard.buyKit(); tw.advance(0.1); yard.open();
  });
  const shot = async (name, tab, keep = false) => {
    if (!keep) await h.ev((t) => { document.querySelector(`[data-key="tab-${t}"]`).click(); }, tab);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: ROOT + `p4shots/yard5/${label}-${name}.png` });
  };
  await shot('boats', 'boats'); await shot('upgrades', 'upgrades'); await shot('fitting', 'fitting');
  // a refusal note on the upgrades tab: the cutter's work slots are full of... fill one then ask for more
  await h.ev(() => { const { yard } = __tw; const r = yard.buyUp('rods'); yard.buyUp('nest'); yard.buyUp('platform'); document.querySelector('[data-key="tab-upgrades"]').click(); document.querySelector('[data-key="ucrane"]').click(); });
  await shot('upgrades-full', 'upgrades', true);
  await h.ev(() => { document.querySelector('.twy-body').scrollTop = 0; });
  await shot('paint', 'paint');
  await h.close();
}
