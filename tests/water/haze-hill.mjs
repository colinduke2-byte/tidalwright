// Gullhaven hillside at night in a storm, the three-master anchored in the harbour, helm camera pitched down.
//   node --import ./tests/zone/on-index.mjs tests/water/haze-hill.mjs <label> [--tier=3] [--pitch=0.3] [--noshadow] [--nofar] [--nomoon] [--norain] [--nohaze] [--hour=1.4]
// Saved to p4shots/haze/hill-<label>.png
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const A = process.argv.slice(2), label = A.find((a) => !a.startsWith('--')) || 'now';
const opt = (k, d) => { const a = A.find((x) => x.startsWith('--' + k + '=')); return a ? +a.split('=')[1] : d; }, flag = (k) => A.includes('--' + k);
const o = { tier: opt('tier', 3), pitch: opt("pitch", 0.3), dist: opt("dist", 30), hour: opt('hour', 1.4), noshadow: flag('noshadow'), nofar: flag('nofar'), nomoon: flag('nomoon'), norain: flag('norain'), nohaze: flag('nohaze') };
mkdirSync(`${ROOT}p4shots/haze`, { recursive: true });
const h = await open('index.html', 'play=1&hour=12', { width: opt('w', 1280), height: opt('h', 720) });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
const info = await h.ev(async (o) => {
  const tw = window.__tw, B = tw.boat, P = tw.player;
  tw.state.g.money = 1e7; if (o.tier) console.log('tier', JSON.stringify(tw.yard.buyTier(o.tier)));
  tw.weather.force('storm', { instant: true }); tw.state.g.time = o.hour / 24 * 1200;
  const L = tw.town.layout || tw.town.computeLayout(), q = L.spots.quayEnd, r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1;
  B.position.set(q.x + dx / l * o.dist, 0, q.z + dz / l * o.dist); B.heading = Math.atan2(-dx, -dz); B.speed = 0;
  P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.turn?.(0, o.pitch); tw.cam.settle(); tw.state.g.time = o.hour / 24 * 1200; tw.advance(4);
  if (o.noshadow) { tw.sun.castShadow = false; tw.renderer.shadowMap.enabled = false; tw.scene.traverse((m) => { if (m.material) m.material.needsUpdate = true; }); }
  if (o.nofar) { tw.fx.farShadow.enabled = false; }
  if (o.nomoon) { tw.sun.visible = false; tw.sun.intensity = 0; }
  if (o.norain) { const rm = tw.scene.getObjectByName('tw-rain'); if (rm) rm.visible = false; }
  const C = tw.camera, d = C.getWorldDirection(C.position.clone());
  return { pitchDeg: +(Math.asin(d.y) * -180 / Math.PI).toFixed(1), tier: tw.yard.tier, sunI: tw.sun.intensity, sunDir: tw.sun.position.toArray().map((v) => +v.toFixed(2)) };
}, o);
console.log(JSON.stringify(info));
await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
await h.page.screenshot({ path: `${ROOT}p4shots/haze/hill-${label}.png`, timeout: 180000 });
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
await h.close();
