// The galley and the fish-keeping fittings: the grill and the smoker on deck, then the galley, the livewell tank and the
// ice room below, at noon and at night, for the boats that have them.
//   node --import ./tests/zone/on-index.mjs tests/cabin/galley-shots.mjs [tiers] [filter]   ->  p4shots/galley/*.png
// Also prints what the cabin reports and any console errors. The sloop has the grill only (its cuddy has no galley).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const tiers = (process.argv[2] || '1,2,3').split(',').map(Number), filter = process.argv[3] || '';
const OUT = ROOT + 'p4shots/galley/'; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  window.__fit = async (tier) => {
    const Y = await import('./shipyard.js'), up = { bunk: 1, livewell: 1, icebox: 1 };   // your own boat (the tank shows your hold), with the bunk and the fish-keeping parts
    tw.state.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3], up }, true);
    tw.yard.preview(null); tw.advance(0.1);
    if ((tw.yard.shown.tier | 0) !== tier || !tw.yard.shown.up.livewell) throw new Error('the yard did not take the test boat: ' + JSON.stringify(tw.yard.shown.up));
    // a few small live fish in the hold, and one big one
    tw.state.g.hold.length = 0;
    const F = [['calico-bass', 'Calico bass', 1.1], ['sheephead', 'Sheephead', 1.8], ['calico-bass', 'Calico bass', 0.9], ['flying-fish', 'Flying fish', 0.3], ['sheephead', 'Sheephead', 2.2], ['calico-bass', 'Calico bass', 1.4], ['yellowtail', 'Yellowtail', 7.5]];
    F.forEach(([sp, name, wt], i) => tw.state.g.hold.push({ id: 900 + i, speciesId: sp, name, length: 0.3, weight: wt, method: 'rod', caughtDay: tw.state.g.day, caughtTime: tw.state.g.time }));
  };
  window.__sea = (hour) => {
    const { boat, player, state, advance } = tw;
    tw.weather.force('calm', { instant: true }); state.g.time = hour * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0;
    if (boat.setAnchor) boat.setAnchor(true); advance(1);
  };
  window.__look = (dx, dy, dz, tx, ty, tz, fov = 40) => {
    const { boat, camera } = tw, hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
    const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
  };
});
const shot = async (name) => { if (filter && !name.includes(filter)) return; await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 }); console.log('shot', name); };
const report = (tag) => h.ev((tag) => { const tw = window.__tw, c = tw.cabins; return `${tag}: below=${c.below} spots=${c.plan ? c.plan.spots.map((s) => s.id).join(',') : '-'}`; }, tag).then(console.log);
for (const tier of tiers) {
  const T = `t${tier}`;
  await h.ev(async (tier) => { await window.__fit(tier); window.__sea(12); }, tier);
  // on deck: the stern, from astern and from above and the quarter
  await h.ev(() => window.__look(0.9, 2.6, -6.4, 0.1, 1.0, -3.3, 46)); await shot(`${T}-deck-stern`);
  await h.ev(() => window.__look(3.2, 2.4, -4.6, 0.4, 0.9, -3.2, 46)); await shot(`${T}-deck-quarter`);
  if (tier >= 2) { await h.ev(() => window.__look(3.6, 2.2, -0.6, 1.2, 0.8, -0.95, 42)); await shot(`${T}-deck-smoker`); }
  // the same at night (the deck lantern and the stars: the grill and the smoker as dark shapes)
  await h.ev(() => window.__sea(22));
  await h.ev(() => window.__look(0.9, 2.6, -6.4, 0.1, 1.0, -3.3, 46)); await shot(`${T}-deck-stern-night`);
  if (tier >= 2) { await h.ev(() => window.__look(3.6, 2.2, -0.6, 1.2, 0.8, -0.95, 42)); await shot(`${T}-deck-smoker-night`); }
  await h.ev(() => window.__sea(12));
  // below
  if (tier >= 1) {
    await h.ev(async (tier) => { const tw = window.__tw; window.__sea(12); const G = (await import('./ship.js')).RIG[tier], hs = G.houses[G.cabin || 0]; tw.crew.standAt(0, hs.z0 - 0.3); tw.advance(0.4); tw.cabins.goBelow(); tw.advance(3); }, tier);
    await report(`${T} below`);
    const lay = await h.ev(() => { const p = window.__tw.cabins.plan; return { za: p.za, spots: p.spots.filter((s) => ['stove', 'sink', 'tank', 'ice'].includes(s.id)).map((s) => ({ id: s.id, z: s.z })) }; });
    const at = (id) => (lay.spots.find((s) => s.id === id) || {}).z;
    const look = async (name, z, yaw, pitch, hour) => {
      await h.ev(([z, yaw, pitch, hour]) => { const tw = window.__tw; tw.state.g.time = hour * 50; tw.cabins.standAt(0, z); tw.cam.reset(tw.boat.heading + yaw, pitch); tw.advance(0.9); }, [z, yaw, pitch, hour]);
      await shot(name);
    };
    for (const [hour, nm] of [[12, 'noon'], [22, 'night']]) {
      await look(`${T}-galley-${nm}`, at('stove') - 0.3, -1.1, 0.85, hour);
      await look(`${T}-galley-sink-${nm}`, at('sink') + 0.35, -2.15, 0.8, hour);
      await look(`${T}-galley-aft-${nm}`, at('stove') + 0.5, Math.PI - 0.2, 0.35, hour);
      if (at('tank') != null) await look(`${T}-tank-${nm}`, at('tank'), -1.45, 0.5, hour);
      if (at('ice') != null) await look(`${T}-ice-${nm}`, at('ice') - 0.1, -1.3, tier < 3 ? 0.95 : 0.4, hour);
      if (at('ice') != null && tier < 3) await look(`${T}-icelamp-${nm}`, at('ice') - 0.2, -1.45, 0.55, hour);   // the cold lamp on its arm over the chest
    }
    await h.ev(() => { const tw = window.__tw; tw.state.g.time = 12 * 50; tw.cabins.goUp(); tw.advance(2.2); });
  }
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
