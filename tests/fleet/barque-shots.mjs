// Screenshots of the four-masted barque (barque.js): abeam, off her bow, her counter, from above, under sail on four points of
// sail (her yards braced round), at night at anchor, on her deck, at her helm at the zoom's default, nearest and farthest, her
// saloon below, and her ship's boat in the water alongside. Every part that fits is fitted.
//   node --import ./tests/zone/on-index.mjs tests/fleet/barque-shots.mjs <out dir> [views, default all] [label]
// views: abeam,bow,counter,aerial,close,beam,broad,run,night,deck,helm,helm-near,helm-far,cabin,boat
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const out = process.argv[2] || 'p9shots/barque', label = process.argv[4] || 'now';
const views = (process.argv[3] || 'abeam,bow,counter,aerial,close,beam,broad,run,night,deck,helm,helm-near,helm-far,cabin,boat').split(',');
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1&mute=1', { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const TWA = { close: 60, beam: 95, broad: 135, run: 172 }, ZOOM = { helm: 1.5, 'helm-near': 0.45, 'helm-far': 2.4 };
for (const view of views) {
  const info = await h.ev(async ([view, TWA, ZOOM]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js');
    const tier = Y.tierOf('barque'), G = RIG[tier];
    if (tw.shipsBoat.out) tw.shipsBoat.hoist(0);
    if (tw.cabins.below) tw.cabins.goUp ? tw.cabins.goUp() : null;
    const up = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: '', cloth: 0 });
    const night = view === 'night', sail = !!TWA[view] || !!ZOOM[view];
    if (night) tw.yard.looks.giveAll({ deck: 1, rail: 3, fittings: 1, hatch: 3, covers: 1, lantern: 3, string: 1, glow: 1 });
    tw.weather.force(sail ? 'breezy' : 'calm', { instant: true });
    const hour = night ? 22.5 : 11; tw.state.g.time = hour * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.debug.st.hoist = sail ? 1 : B.debug.st.hoist;
    if (B.anchorState !== 'up') B.setAnchor(false);
    const wd = tw.ocean.wind.dir ?? 0, side = view === 'broad' || view === 'beam' ? -1 : 1, twa = TWA[view] || (ZOOM[view] ? 120 : 0);
    B.heading = sail ? wd + Math.PI - side * twa * Math.PI / 180 : 2.2; B.speed = sail ? 6 : 0;
    B.autoTrim = true; tw.advance(sail ? 30 : 2); if (sail) B.heading = wd + Math.PI - side * twa * Math.PI / 180; tw.advance(sail ? 3 : 0); tw.state.g.time = hour * 50; tw.advance(0.5);
    if (night || view === 'boat') { B.speed = 0; B.setAnchor(true); tw.advance(40); }
    const f = { x: Math.sin(B.heading), z: Math.cos(B.heading) }, px = f.z, pz = -f.x, bx = B.position.x, bz = B.position.z, mid = G.cz;
    const at = (fw, sd, y) => [bx + f.x * fw + px * sd, y, bz + f.z * fw + pz * sd];
    const look = (p, q) => { tw.camera.position.set(...p); tw.camera.lookAt(...q); tw.camera.updateMatrixWorld(); };
    const lee = B.debug.st.awa >= 0 ? -1 : 1;
    let extra = {};
    if (ZOOM[view]) { tw.cam.zoom = ZOOM[view]; tw.cam.orbit = 0; tw.cam.reset && tw.cam.reset(B.heading); tw.cam.settle(); tw.advance(6); }
    else if (view === 'abeam') look(at(mid, 95, 9), at(mid + 1, 0, 17));
    else if (view === 'counter') look(at(-18, 16, 3.5), at(-2, 0, 3.2));
    else if (view === 'bow') look(at(G.bow + 40, -26, 8), at(G.bow - 14, 0, 14));
    else if (view === 'aerial') look(at(mid - 45, 60, 85), at(mid, 0, 6));
    else if (view === 'deck') { tw.player.setMode('crew'); tw.crew.standAt(1.2, 14); tw.advance(0.6); look(at(12.5, 2.2, 5.0), at(40, -1, 9)); }
    else if (view === 'night') look(at(-mid * 1.1 - 14, 48, 18), at(mid * 0.6, 0, 12));
    else if (view === 'cabin') { tw.player.setMode('crew'); tw.crew.standAt(0, -0.8); tw.advance(0.4); const r = tw.cabins.goBelow ? tw.cabins.goBelow() : null; tw.advance(2); extra = { below: !!tw.cabins.below, r }; }
    else if (view === 'boat') { tw.state.g.money = 1e6; tw.yard.open({ x: 0, z: 0, r: 1e9, name: 'the yard' }); tw.yard.close(); tw.yard.buyTier(tier); tw.yard.preview(null); tw.advance(0.8); tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 2.2; B.speed = 0; B.restoreRig({ anchor: 1 }); tw.advance(2); tw.player.setMode('crew'); const q = G.shipsBoat; tw.crew.standAt((q.stand ?? 0.5) * (q.side || 1), q.z); tw.advance(0.5); let r = tw.shipsBoat.lower(0); if (!r.ok) { B.restoreRig({ anchor: 1 }); tw.advance(2); tw.crew.standAt((q.stand ?? 0.5) * (q.side || 1), q.z); tw.advance(0.5); r = tw.shipsBoat.lower(0); } if (!r.ok) throw new Error('lowering: ' + r.text); tw.advance(3); extra = { lowered: r.ok, text: r.text };
      const sb = tw.shipsBoat.debug.ship, sr = sb.rec, sf = { x: Math.sin(sr.h), z: Math.cos(sr.h) }, spx = sf.z, spz = -sf.x;
      const sat = (fw, sd, y) => [sr.x + sf.x * fw + spx * sd, y, sr.z + sf.z * fw + spz * sd];
      look(sat(q.z + 16, 30, 8), sat(q.z - 4, 4, 2)); }
    else look(at(-mid - 30, lee * 80, 18), at(mid * 0.7, 0, 16));
    const sq = B.debug.model.extra.square;
    return { view, tier, name: Y.TIERS[tier].name, kn: +(B.speed * 1.943844).toFixed(2), awa: +(B.debug.st.awa * 180 / Math.PI).toFixed(1), brace: sq && sq.masts ? sq.masts.map((s) => +(s.brace * 180 / Math.PI).toFixed(1)) : null, ...extra };
  }, [view, TWA, ZOOM]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  if (ZOOM[info.view] || info.view === 'cabin') await h.page.evaluate(() => new Promise((r) => { let n = 0; const f = () => (++n > 150 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }));   // the camera eases in, frame by frame
  await h.page.screenshot({ path: `${out}/barque-${view}-${label}.png`, timeout: 600000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
