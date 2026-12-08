// Screenshots of the expedition ketch (ketch.js): at the helm, abeam, astern, off her bow, her deck, below in her saloon at
// the lab bench, and at night with her lights. Every part that fits is fitted.
//   node --import ./tests/zone/on-index.mjs tests/fleet/ketch-shots.mjs <out dir> [views, default all] [label]
// (helm: the game's helm camera, wheeled in as close as it goes)
// views: helm,abeam,astern,counter,bow,deck,cabin,lab,night,sail (sail: under way in a breeze, from her quarter)
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p4shots/ketch', views = (process.argv[3] || 'helm,abeam,astern,counter,bow,deck,cabin,lab,night,sail').split(','), label = process.argv[4] || 'now';
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const view of views) {
  const info = await h.ev(async (view) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js');
    const tier = Y.tierOf('ketch'), G = RIG[tier];
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    if (tw.cabins.below) { tw.cabins.goUp(); tw.advance(2.5); }
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    const night = view === 'night', sail = view === 'sail';
    if (night) tw.yard.looks.giveAll({ deck: 1, rail: 3, fittings: 1, hatch: 3, covers: 1, lantern: 3, string: 1, glow: 1 });
    tw.weather.force(sail ? 'breezy' : 'calm', { instant: true });
    const hour = night ? 22.5 : 11; tw.state.g.time = hour * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 2.2; B.speed = sail ? 4 : 0; tw.advance(sail ? 6 : 2); tw.state.g.time = hour * 50; tw.advance(0.5);
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x, bx = B.position.x, bz = B.position.z, mid = G.cz;
    const at = (fw, side, y) => [bx + f.x * fw + px * side, y, bz + f.z * fw + pz * side];
    const look = (p, q) => { tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); };
    if (view === 'helm') { tw.cam.zoom = 0.45; tw.cam.reset(B.heading + 0.35); tw.cam.settle(); tw.advance(0.5); }
    else if (view === 'abeam') look(at(mid, 26, 3.2), at(mid, 0, 5.2));
    else if (view === 'astern') look(at(-19, 2, 4.2), at(3, 0, 4.0));
    else if (view === 'counter') look(at(-8, 8.5, 1.3), at(-1.5, 0, 0.6));   // low off her quarter: the counter stern, rudder and keel
    else if (view === 'bow') look(at(G.bow + 12, -7, 2.6), at(4, 0, 4.2));
    else if (view === 'deck') { tw.player.setMode('crew'); tw.crew.standAt(0.9, -1.2); tw.advance(0.4); look(at(-2.6, 1.3, 2.75), at(4.5, 0.4, 1.9)); }
    else if (view === 'night' || view === 'sail') look(at(-mid * 1.2 - 4, 15, 6.5), at(mid * 0.6, 0, 3));
    else if (view === 'cabin' || view === 'lab') {
      tw.player.setMode('crew'); const hs = G.houses[G.cabin || 0]; tw.crew.standAt(0, hs.z0 - 0.3); tw.advance(0.4); tw.cabins.goBelow(); tw.advance(3);
      const P = tw.cabins.plan;
      if (view === 'cabin') { tw.cabins.standAt(0, P.za + 0.41 + 0.3); tw.cam.reset(B.heading + 0.2, 0.42); }
      else { tw.cabins.standAt(0.1, P.walk.z1 - 0.55); tw.cam.reset(B.heading + 0.1, 0.62); }
      tw.advance(1);
      return { view, tier, spots: P.spots.map((s) => s.id), prompt: (tw.cabins.standAt(0.3, P.walk.z1), tw.advance(0.2), tw.player.prompt) };
    }
    return { view, tier, name: Y.TIERS[tier].name };
  }, view);
  if (view === 'lab' || view === 'cabin') await h.ev((view) => { const tw = window.__tw, P = tw.cabins.plan; if (view === 'lab') tw.cabins.standAt(0.1, P.walk.z1 - 0.55); else tw.cabins.standAt(0, P.za + 0.41 + 0.3); tw.advance(0.5); }, view);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  if (view === 'helm') await h.page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 150 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));   // the helm camera eases in, frame by frame
  await h.page.screenshot({ path: `${out}/ketch-${view}-${label}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
