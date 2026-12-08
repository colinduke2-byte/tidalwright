// Walk-in cabins: going below, inside at noon and at night, the hatch from deck, for each boat with a cabin.
//   node --import ./tests/zone/on-index.mjs tests/cabin/shots.mjs [tier] [filter]   ->  p4shots/cabins/*.png
// (In the sloop's cuddy you sit on the starboard berth, so 'forward' and 'aft' look forward and aft across the cuddy.)
// Prints what the cabin module reports (below, where the player stands, the camera's distance) and any console errors.
import { open, ROOT } from '../zone/harness.mjs';
const tiers = (process.argv[2] || '1').split(',').map(Number), filter = process.argv[3] || '';
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
const OUT = ROOT + 'p4shots/cabins/';
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  window.__fit = async (tier, full) => {
    const Y = await import('./shipyard.js'); const up = {};
    if (full) for (const k of Y.UP_KEYS) up[k] = Y.UPGRADES[k].levels.length; else up.bunk = 1;
    tw.yard.preview({ tier, owned: [0, 1, 2, 3], up, look: {}, paid: {}, name: '', cloth: 0 });
  };
  window.__sea = (hour) => {
    const { boat, player, state, advance } = tw;
    tw.weather.force('calm', { instant: true }); state.g.time = hour * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0;
    if (boat.setAnchor) boat.setAnchor(true); advance(1);
  };
});
const shot = async (name) => { if (filter && !name.includes(filter)) return; await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await h.page.screenshot({ path: OUT + name + '.png', timeout: 240000 }); console.log('shot', name); };
const report = (tag) => h.ev((tag) => { const tw = window.__tw, c = tw.cabins; return `${tag}: below=${c.below} busy=${c.busy} mode=${tw.player.mode} indoors=${tw.player.indoors} local=${JSON.stringify(c.local, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)} camDist=${(+tw.cam.distance).toFixed(2)} prompt="${tw.player.prompt}" msg="${tw.player.message}"`; }, tag).then(console.log);
for (const tier of tiers) {
  const T = `t${tier}`;
  await h.ev(async (tier) => { await window.__fit(tier, true); window.__sea(12); const tw = window.__tw; const t = tw.yard.shown.tier | 0, { RIG } = await import('./ship.js'), G = RIG[t], hz = G.houses[G.cabin || 0].z0; tw.crew.standAt(0, t === 3 ? 2.0 : t >= 7 ? hz - 0.42 : -0.75); /* aft of her cabin house (the deckhouse on the three-master; the lugger's and the catamaran's own hatch) */ tw.cam.reset(tw.boat.heading + 0.5, 0.35); tw.cam.settle(); tw.advance(0.6); }, tier);
  await report(`${T} deck`); await shot(`${T}-hatch-from-deck`);
  await h.ev(() => { const tw = window.__tw; tw.pressed.add('KeyE'); tw.advance(0.12); });
  await report(`${T} after E`);
  await h.ev(() => window.__tw.advance(0.7)); await report(`${T} ladder`); await shot(`${T}-going-below`);
  await h.ev(() => window.__tw.advance(1.6)); await report(`${T} below`); await shot(`${T}-below-noon-aft-look`);
  await h.ev(() => { const tw = window.__tw; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.3); tw.cam.reset(tw.boat.heading + (tw.cabins.plan.sit ? 0.9 : 0), 0.4); tw.advance(0.8); });
  await report(`${T} forward look`); await shot(`${T}-below-noon-forward`);
  await h.ev(() => { const tw = window.__tw; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 1.2); tw.cam.reset(tw.boat.heading + Math.PI + (tw.cabins.plan.sit ? -0.9 : 0.4), 0.45); tw.advance(0.8); });
  await shot(`${T}-below-noon-aft`);
  await h.ev(() => { const tw = window.__tw; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.7); tw.cam.reset(tw.boat.heading + 1.4, 0.65); tw.advance(0.8); });
  await shot(`${T}-below-noon-port`);
  await h.ev(() => { const tw = window.__tw; tw.cam.reset(tw.boat.heading - 1.3, 0.65); tw.advance(0.8); });
  await shot(`${T}-below-noon-starboard`);
  // night
  await h.ev(() => { const tw = window.__tw; tw.state.g.time = 22 * 50; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.3); tw.cam.reset(tw.boat.heading + (tw.cabins.plan.sit ? 0.9 : 0.25), 0.4); tw.advance(3); });
  await report(`${T} night`); await shot(`${T}-below-night-forward`);
  await h.ev(() => { const tw = window.__tw; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 0.7); tw.cam.reset(tw.boat.heading + 1.4, 0.65); tw.advance(0.8); });
  await shot(`${T}-below-night-port`);
  await h.ev(() => { const tw = window.__tw; tw.cabins.standAt(0, tw.cabins.plan.za + 0.41 + 1.3); tw.cam.reset(tw.boat.heading + Math.PI + (tw.cabins.plan.sit ? -0.9 : -0.3), 0.4); tw.advance(0.8); });
  await shot(`${T}-below-night-aft`);
  // up again
  await h.ev(() => { const tw = window.__tw; tw.state.g.time = 12 * 50; tw.cabins.standAt(0, -9); tw.advance(0.3); });
  await report(`${T} at ladder`);
  await h.ev(() => { const tw = window.__tw; tw.pressed.add('KeyE'); tw.advance(0.12); tw.advance(1.6); });
  await report(`${T} up`); await shot(`${T}-back-on-deck`);
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
