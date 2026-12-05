// Dumps what the two new passes hold, for a look: the water's mirrored picture (reflect.js) and the far shadow map (farshadow.js).
//   node --import ./tests/zone/on-index.mjs tests/light/rt.mjs <label> [--hour=12] [--view=helm|isle]
// Saves p4shots/light/rt-mirror-<label>.png and rt-far-<label>.png, and prints the passes' numbers.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) || `--${k}=${d}`).slice(k.length + 3);
const hour = Number(opt('hour', '12')), view = opt('view', 'helm');
mkdirSync(`${ROOT}p4shots/light`, { recursive: true });
const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
const out = await h.ev(async ([hour, view]) => {
  const tw = window.__tw, B = tw.boat, P = tw.player, R = tw.renderer; tw.freeze = true;
  const { ISLANDS } = await import('/atlas.js');
  tw.state.g.time = hour / 24 * 1200;
  if (view === 'isle') { const I = ISLANDS.find((q) => q.id === 'volcano'), d = I.r + 350, l = Math.hypot(I.x, I.z); B.position.set(I.x - I.x / l * d, 0, I.z - I.z / l * d); B.heading = Math.atan2(I.x, I.z); }
  else { B.position.set(95, 0, -150); B.heading = Math.atan2(-95, 150); }
  B.speed = 0; P.setMode('helm'); tw.advance(3); tw.cam.reset(B.heading); tw.cam.settle();
  for (let k = 0; k < 40; k++) tw.advance(0.5);
  tw.state.g.time = hour / 24 * 1200; tw.advance(0.2);
  tw.fx.land.prime(B.position);
  R.render(tw.scene, tw.camera); tw.fx.prepass(true); R.render(tw.scene, tw.camera); tw.fx.prepass(true);
  const dump = (rt, flipAlpha) => {
    const w = rt.width, hh = rt.height, buf = new Uint8Array(w * hh * 4);
    R.readRenderTargetPixels(rt, 0, 0, w, hh, buf);
    const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'), im = g.createImageData(w, hh);
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const s = ((hh - 1 - y) * w + x) * 4, d = (y * w + x) * 4;
      if (flipAlpha) { const a = buf[s + 3] / 255; im.data[d] = buf[s] * a + 255 * (1 - a) * 0.2; im.data[d + 1] = buf[s + 1] * a; im.data[d + 2] = buf[s + 2] * a + 255 * (1 - a) * 0.3; }
      else { const v = buf[s + 3]; im.data[d] = im.data[d + 1] = im.data[d + 2] = v; }   // packed depth: the top byte
      im.data[d + 3] = 255; }
    g.putImageData(im, 0, 0);
    let c2 = c; if (w > 1024) { c2 = document.createElement('canvas'); c2.width = c2.height = 1024; c2.getContext('2d').drawImage(c, 0, 0, 1024, 1024); }
    return c2.toDataURL('image/png').split(',')[1];
  };
  return { mirror: dump(tw.fx.mirror.target, true), far: dump(tw.fx.farShadow.target, false),
    stats: { land: { ...tw.fx.land.stats }, proxies: tw.fx.land.list.filter((E) => E.mesh).map((E) => `${E.I.id}: ${E.mesh.userData.tris} tris, ${E.mesh.userData.cell.toFixed(1)} m cells`), mirror: tw.fx.mirror.stats, far: tw.fx.farShadow.stats } };
}, [hour, view]);
writeFileSync(`${ROOT}p4shots/light/rt-mirror-${label}.png`, Buffer.from(out.mirror, 'base64'));
writeFileSync(`${ROOT}p4shots/light/rt-far-${label}.png`, Buffer.from(out.far, 'base64'));
console.log(JSON.stringify(out.stats, null, 1));
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
