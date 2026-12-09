// Screenshots of the brigantine (brig.js): at the helm, abeam, astern, off her bow, from above, on her deck, and under sail on
// four points of sail (her yards braced round). Every part that fits is fitted.
//   node --import ./tests/zone/on-index.mjs tests/fleet/brig-shots.mjs <out dir> [views, default all] [label]
// views: helm,abeam,astern,counter,bow,aerial,deck,close,beam,broad,run,night (close..run: under way in a breeze, from off her lee quarter)
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p9shots/brig', views = (process.argv[3] || 'helm,abeam,astern,counter,bow,aerial,deck,close,beam,broad,run,night').split(','), label = process.argv[4] || 'now';
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const TWA = { close: 60, beam: 95, broad: 135, run: 172 };
for (const view of views) {
  const info = await h.ev(async ([view, TWA]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js');
    const tier = Y.tierOf('brig'), G = RIG[tier];
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    const night = view === 'night', sail = !!TWA[view];
    if (night) tw.yard.looks.giveAll({ deck: 1, rail: 3, fittings: 1, hatch: 3, covers: 1, lantern: 3, string: 1, glow: 1 });
    tw.weather.force(sail ? 'breezy' : 'calm', { instant: true });
    const hour = night ? 22.5 : 11; tw.state.g.time = hour * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260);
    const wd = tw.ocean.wind.dir ?? 0, side = view === 'broad' || view === 'beam' ? -1 : 1;
    B.heading = sail ? wd + Math.PI - side * TWA[view] * Math.PI / 180 : 2.2; B.speed = sail ? 4 : 0;
    B.autoTrim = true; tw.advance(sail ? 14 : 2); if (sail) B.heading = wd + Math.PI - side * TWA[view] * Math.PI / 180; tw.advance(sail ? 3 : 0); tw.state.g.time = hour * 50; tw.advance(0.5);
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x, bx = B.position.x, bz = B.position.z, mid = G.cz;
    const at = (fw, sd, y) => [bx + f.x * fw + px * sd, y, bz + f.z * fw + pz * sd];
    const look = (p, q) => { tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); };
    const lee = B.debug.st.awa >= 0 ? -1 : 1;
    if (view === 'helm') { tw.cam.zoom = 0.45; tw.cam.reset(B.heading + 0.35); tw.cam.settle(); tw.advance(0.5); }
    else if (view === 'abeam') look(at(mid, 42, 5), at(mid + 1, 0, 9));
    else if (view === 'astern') look(at(-24, 3, 6), at(4, 0, 6.5));
    else if (view === 'counter') look(at(-10, 11, 1.8), at(-1.5, 0, 1.2));
    else if (view === 'bow') look(at(G.bow + 22, -12, 4), at(8, 0, 7));
    else if (view === 'aerial') look(at(mid - 18, 26, 40), at(mid, 0, 2));
    else if (view === 'deck') { tw.player.setMode('crew'); tw.crew.standAt(0.9, 4.5); tw.advance(0.4); look(at(-1.2, 1.6, 3.4), at(12, 0, 5.5)); }
    else if (view === 'night') look(at(-mid * 1.2 - 6, 22, 9), at(mid * 0.6, 0, 6));
    else look(at(-mid - 14, lee * 34, 10), at(mid * 0.7, 0, 8));
    const sq = B.debug.model.extra.square, g = tw.yard.plan && tw.yard.plan.groups.find((q) => q.square);
    return { view, tier, name: Y.TIERS[tier].name, kn: +(B.speed * 1.943844).toFixed(2), awa: +(B.debug.st.awa * 180 / Math.PI).toFixed(1), brace: sq ? +(sq.brace * 180 / Math.PI).toFixed(1) : null, sheet: g ? +g.sheet.toFixed(2) : null };
  }, [view, TWA]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  if (view === 'helm') await h.page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 150 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));   // the helm camera eases in, frame by frame
  await h.page.screenshot({ path: `${out}/brig-${view}-${label}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
