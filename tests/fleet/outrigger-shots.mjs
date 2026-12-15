// The reef outrigger (outrigger.js, Phase 12 task 1.6) from every side, daylight and night:
//   node --import ./tests/zone/on-index.mjs tests/fleet/outrigger-shots.mjs <out dir> [views] [--bare]
// views (comma list, default all): helm (the game's helm camera), port (abeam from the float's side), starboard (abeam from the
// other side), astern, reach (a beam reach from her lee bow), close (close-hauled), night (23:00, her lamps lit), deck (close
// on her platform and hull from aft), bow, stern (the steering paddle), paddle (paddling, the sails down), far (300 m off).
// Every part that fits her is fitted unless --bare. She is found by tierOf('outrigger'), never by a number.
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), out = args[0] || 'p4shots/outrigger', BARE = args.includes('--bare');
const views = (args[1] && !args[1].startsWith('--') ? args[1] : 'helm,port,starboard,astern,reach,close,night,deck,bow,stern,paddle,far').split(',');
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
for (const view of views) {
  const info = await h.ev(async ([view, bare]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), tier = Y.tierOf('outrigger');
    const up = {}; if (!bare) for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [tier], up, look: {}, paid: {}, name: bare ? '' : 'Kittiwake', cloth: 0 });
    tw.weather.force(view === 'night' ? 'calm' : 'breezy', { instant: true });
    const hour = view === 'night' ? 23 : 11; tw.state.g.time = hour * 50;
    if (tw.rowing.out) tw.rowing.toggle(0);
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.autoTrim = true;
    // the wind blows toward 0.8 rad (ocean.js WIND_DIR), so it comes from 0.8 + PI: close-hauled 45 degrees off it, a beam reach 90
    const H = view === 'night' || view === 'paddle' ? 2.2 : view === 'close' ? 0.8 + Math.PI - Math.PI / 4 : 0.8 + Math.PI - Math.PI / 2;
    B.heading = H; B.speed = view === 'night' || view === 'paddle' ? 0 : 4;
    if (view === 'paddle') { tw.advance(0.5); tw.rowing.toggle(0); tw.keys.clear(); tw.keys.add('KeyW'); }
    for (let i = 0; i < 300; i++) { if (view !== 'paddle') B.heading = H; tw.advance(1 / 30); }
    tw.keys.clear(); tw.state.g.time = hour * 50;
    const c = Math.cos(B.heading), s = Math.sin(B.heading), p = B.position;
    const W = (x, y, z) => [p.x + x * c + z * s, y, p.z - x * s + z * c];
    const look = (from, to, fov = 40) => { tw.camera.position.set(...W(...from)); tw.camera.fov = fov; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(...W(...to)); tw.camera.updateMatrixWorld(); B.viewFade(tw.camera.position, null, false, 0.016); };
    if (view === 'helm') { tw.camera.fov = 45; tw.camera.updateProjectionMatrix(); tw.cam.zoom = 0.6; tw.cam.reset(B.heading);
      tw.cam.settle(); for (let i = 0; i < 90; i++) { B.heading = H; tw.advance(1 / 30); } tw.cam.settle(); tw.advance(1 / 30); }
    else if (view === 'port') look([15, 2.4, 0.5], [0.8, 1.9, 0.5], 42);
    else if (view === 'starboard') look([-14, 2.0, 0.5], [0.8, 1.9, 0.5], 42);
    else if (view === 'astern') look([1.0, 2.6, -14], [0.8, 1.8, 0.5], 42);
    else if (view === 'reach' || view === 'close') look([-8, 1.8, 9], [0.8, 1.6, 0], 45);
    else if (view === 'night') look([6, 3.0, -8], [0.8, 1.2, 0.5], 45);
    else if (view === 'deck') look([1.2, 3.2, -5.5], [0.6, 0.5, 0.6], 50);
    else if (view === 'bow') look([1.8, 1.6, 8.5], [0.6, 0.6, 2.5], 45);
    else if (view === 'stern') look([-2.4, 1.3, -6.0], [-0.2, 0.4, -2.8], 45);
    else if (view === 'paddle') look([-5.5, 2.6, -3.5], [0.4, 0.6, -1.0], 45);
    else if (view === 'far') { look([-300, 12, 0.5], [0.8, 2.0, 0.5], 3.0); B.heading = H; tw.advance(1 / 30); look([-300, 12, 0.5], [0.8, 2.0, 0.5], 3.0); }   // (a frame with the camera out there flips her to far; the game camera then moves, so look again)
    return { view, tier, name: Y.TIERS[tier].name, kn: +(B.speed * 1.944).toFixed(1), heelDeg: +((B.debug.st.heel || 0) * 57.3).toFixed(1), rowing: tw.rowing.out, tris: B.triangles };
  }, [view, BARE]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await h.page.screenshot({ path: `${out}/outrigger-${view}${BARE ? '-bare' : ''}.png`, timeout: 240000 });
  console.log(JSON.stringify(info));
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
