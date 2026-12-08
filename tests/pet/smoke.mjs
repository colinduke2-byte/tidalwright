// Quick look: buy a cat, stand on deck, print what it does, write a screenshot. node --import ./tests/zone/on-index.mjs tests/pet/smoke.mjs [type] [hour]
import { open } from '../zone/harness.mjs';
const type = process.argv[2] || 'cat', hour = process.argv[3] || '12';
const h = await open('index.html', `play=1&hour=${hour}&mute=1`, { width: 1280, height: 720 });
await h.ev((type) => {
  const tw = window.__tw; tw.freeze = true; tw.state.g.money = 500; tw.weather.force('calm', { instant: true });
  console.log('buy', JSON.stringify(tw.pet.buy(type, 'Biscuit')));
  tw.player.setMode('helm'); tw.advance(0.5);
  tw.crew.standAt(0.0, 0.2); tw.advance(0.5);
}, type);
for (let k = 0; k < 6; k++) { console.log(JSON.stringify(await h.ev(() => { window.__tw.advance(2); const v = window.__tw.pet.view(); return { ...v, x: +v.x.toFixed(2), z: +v.z.toFixed(2), y: +v.y.toFixed(2) }; }))); }
await h.ev(() => { const tw = window.__tw; const v = tw.pet.view(); tw.cam.reset(tw.boat.heading + 0.9, 0.5); tw.cam.zoom = 0.5; tw.advance(0.2); });
await h.shot('pet-smoke-' + type);
console.log('errors', JSON.stringify(h.errors));
await h.close();
