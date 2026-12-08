// The racing yacht (yacht.js) from every side, daylight and night:
//   node --import ./tests/zone/on-index.mjs tests/fleet/yacht-shots.mjs <out dir> [views] [--bare]
// views (comma list, default all): helm (the game's helm camera), abeam, astern, close (close-hauled, from her lee bow),
// night (23:00, every lamp lit, from her quarter), deck (close on deck from aft), bow (her stem and forward deck), stern
// (her counter and transom), keel (from low on her beam with the water hidden: keel, bulb and rudder), far (300 m off, a long lens:
// her far version).
// Every part that fits her is fitted unless --bare. She sails close-hauled (45 degrees off the true wind) for the sailing views.
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), out = args[0] || 'p4shots/yacht', BARE = args.includes('--bare');
const views = (args[1] && !args[1].startsWith('--') ? args[1] : 'helm,abeam,astern,close,night,deck,bow,stern,keel,far').split(',');
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const view of views) {
  const info = await h.ev(async ([view, bare]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js'), tier = Y.tierOf('yacht');
    const up = {}; if (!bare) for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: bare ? '' : 'Kittiwake', cloth: 0 });
    tw.weather.force(view === 'night' ? 'calm' : 'breezy', { instant: true });
    const hour = view === 'night' ? 23 : 11; tw.state.g.time = hour * 50;
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.autoTrim = true;
    // close-hauled on the starboard tack: the wind blows toward 0.8 rad (ocean.js WIND_DIR), so it comes from 0.8 + PI
    const H = view === 'night' ? 2.2 : 0.8 + Math.PI - Math.PI / 4;
    B.heading = H; B.speed = view === 'night' ? 0 : 4;
    for (let i = 0; i < 300; i++) { B.heading = H; tw.advance(1 / 30); }
    tw.state.g.time = hour * 50;
    const G = RIG[tier], c = Math.cos(B.heading), s = Math.sin(B.heading), p = B.position;
    const W = (x, y, z) => [p.x + x * c + z * s, y, p.z - x * s + z * c];
    const look = (from, to, fov = 40) => { tw.camera.position.set(...W(...from)); tw.camera.fov = fov; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(...W(...to)); tw.camera.updateMatrixWorld(); B.viewFade(tw.camera.position, null, false, 0.016); };
    if (view === 'helm') { tw.camera.fov = 45; tw.camera.updateProjectionMatrix(); tw.cam.zoom = 0.6; tw.cam.reset(B.heading);   // (zoomed in with the wheel: the default 1.5 shows her small)
      tw.cam.settle(); for (let i = 0; i < 90; i++) { B.heading = H; tw.advance(1 / 30); } tw.cam.settle(); tw.advance(1 / 30); }
    else if (view === 'abeam') look([-26, 3.5, 2.7], [0, 6.5, 2.7], 42);
    else if (view === 'astern') look([1.5, 4.2, -24], [0, 5.5, 2.5], 42);
    else if (view === 'close') look([-14, 2.6, 15], [0, 5, 1.5], 45);   // from her lee bow (the wind on her starboard side, -x her lee... either way she shows her heel)
    else if (view === 'night') look([9, 4.2, -12], [0, 2.2, 2.5], 45);
    else if (view === 'deck') look([1.8, 3.0, -5.5], [0, 0.9, 2.5], 50);
    else if (view === 'bow') look([2.6, 2.4, 11.5], [0, 0.7, 6.5], 45);
    else if (view === 'stern') look([2.4, 1.6, -7.5], [0, 0.6, -2.5], 45);
    else if (view === 'far') { look([-300, 18, 2.7], [0, 5.5, 2.7], 4.2); B.heading = H; tw.advance(1 / 30); look([-300, 18, 2.7], [0, 5.5, 2.7], 4.2); }   // (a frame with the camera out there flips her to far; the game camera then moves, so look again)   // beyond the helm LOD (ocean.js): hull, rig and sails only
    else if (view === 'keel') { const S = tw.ocean && tw.ocean.mesh; if (S) S.visible = false; look([-11, -1.0, 2.7], [0, -0.8, 2.2], 45); }
    return { view, tier, name: Y.TIERS[tier].name, kn: +(B.speed * 1.944).toFixed(1), heelDeg: +((B.debug.st.heel || 0) * 57.3).toFixed(1) };
  }, [view, BARE]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${out}/yacht-${view}${BARE ? '-bare' : ''}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
  await h.ev(() => { const S = window.__tw.ocean && window.__tw.ocean.mesh; if (S) S.visible = true; });
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
