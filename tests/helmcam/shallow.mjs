// Dive view (Space at the helm) over the home reef and over deep water, the wheel zoom in it, and the view on deck (agent HC).
// node tests/helmcam/shallow.mjs <label>   -> p4shots/helmcam/<label>-*.png
import { open } from '../zone/harness.mjs';
const label = process.argv[2] || 'now';
const OUT = new URL('../../p4shots/helmcam/', import.meta.url).pathname;
const T = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
await T.ev(() => { localStorage.clear(); window.__tw.freeze = true; });
const shot = async (name) => { await T.ev(() => { window.__tw.freeze = false; }); await T.page.waitForTimeout(500); await T.ev(() => { window.__tw.freeze = true; });
  await T.page.screenshot({ path: OUT + `${label}-${name}.png` }); };
const info = () => T.ev(() => { const tw = window.__tw, c = tw.camera, b = tw.boat;
  return { camUp: +(c.position.y - b.position.y).toFixed(1), off: +Math.hypot(c.position.x - b.position.x, c.position.z - b.position.z).toFixed(2), pitch: +tw.cam.pitch.toFixed(3),
    seabed: +tw.world.groundAt(b.position.x, b.position.z).toFixed(1), rigFade: +(b.rigFade ?? 1).toFixed(2), under: tw.cam.under }; });
// over the reef
await T.ev(() => { const tw = window.__tw, b = tw.boat, r = tw.world.reef; b.position.x = r.x; b.position.z = r.z - 4; b.speed = 0.5; b.heading = 0.3; tw.cam.reset(0.3); tw.cam.diveView = true; tw.cam.settle(); tw.advance(2); });
console.log('reef dive view', JSON.stringify(await info())); await shot('dive-reef');
await T.ev(() => { window.__tw.cam.zoom = 0.45; window.__tw.advance(2); });
console.log('reef dive view, zoomed in all the way', JSON.stringify(await info())); await shot('dive-reef-zoomin');
await T.ev(() => { window.__tw.cam.zoom = 2.4; window.__tw.advance(2); });
console.log('reef dive view, zoomed out all the way', JSON.stringify(await info())); await shot('dive-reef-zoomout');
await T.ev(() => { window.__tw.cam.zoom = 1.5; window.__tw.cam.diveView = false; window.__tw.advance(0.5); });
console.log('blending back (0.5 s)', JSON.stringify(await info())); await shot('dive-blend');
await T.ev(() => { window.__tw.advance(3); });
console.log('reef sailing view', JSON.stringify(await info())); await shot('sail-reef');
// on deck
await T.ev(() => { const tw = window.__tw; tw.pressed.add('KeyE'); tw.advance(0.3); tw.keys.add('KeyW'); tw.advance(1); tw.keys.delete('KeyW'); tw.advance(2); });
console.log('on deck', JSON.stringify(await T.ev(() => ({ mode: window.__tw.player.mode, hint: document.getElementById('hint')?.textContent }))));
await shot('deck');
console.log('errors', T.errors.length, T.errors.slice(0, 3));
await T.close();
