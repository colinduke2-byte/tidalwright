// Screenshots of the bigger boats rowing (agent U, Phase 5): node --import ./tests/zone/on-index.mjs tests/row/shots.mjs [names]
// Saves p4shots/row5/<name>.png: each tier rowing up Heron Run from behind and from the side (the oars), a sweep close up, and the helm's message
// when a canal is too narrow.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/row5/'; mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] || '').split(',').filter(Boolean);
const h = await open('index-mangrove.html', 'play=1&hour=10', { width: 1100, height: 620 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.boat.heading = Math.PI / 2; tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 16; k++) tw.advance(0.5);
  tw.state.g.money = 1e6; tw.yard.open({ x: 0, z: 0, r: 1e9, name: 'the test harbour' }); tw.yard.close();
  window.place = (tier, id, s, rowSec = 14) => {
    const F = tw.mangroves.forests.find((f) => f.canals.length), C = F.canals.find((c) => c.id === id), P = C.pts;
    if (tw.rowing.out) tw.rowing.toggle(0);
    tw.yard.buyTier(tier); tw.advance(0.6);
    let i = 0; while (i < P.length - 2 && C.cum[i + 1] < s) i++;
    const u = (s - C.cum[i]) / Math.max(1e-6, C.cum[i + 1] - C.cum[i]), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u;
    tw.boat.position.set(x, 0, z); tw.boat.heading = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); tw.boat.speed = 0; tw.boat.debug.st.yawRate = 0;
    tw.player.setMode('helm'); tw.advance(0.3); tw.rowing.toggle(tw.clock.t); tw.advance(1.4);
    tw.keys.clear(); tw.keys.add('KeyW');
    // row along the centre line for a while, steering to it
    const at = (q) => { q = Math.min(C.len, q); let j = 0; while (j < P.length - 2 && C.cum[j + 1] < q) j++; const v = (q - C.cum[j]) / Math.max(1e-6, C.cum[j + 1] - C.cum[j]); return [P[j][0] + (P[j + 1][0] - P[j][0]) * v, P[j][1] + (P[j + 1][1] - P[j][1]) * v]; };
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    for (let T = 0; T < rowSec; T += 0.1) {
      let bs = 0, bd = 1e9; for (let j = 0; j < P.length - 1; j++) { const d = Math.hypot(P[j][0] - tw.boat.position.x, P[j][1] - tw.boat.position.z); if (d < bd) { bd = d; bs = C.cum[j]; } }
      const [tx, tz] = at(bs + 8 + 2 * tier), err = wrap(Math.atan2(tx - tw.boat.position.x, tz - tw.boat.position.z) - tw.boat.heading);
      tw.keys.clear(); if (Math.abs(err) < 0.7) tw.keys.add('KeyW'); if (err > 0.06) tw.keys.add('KeyA'); else if (err < -0.06) tw.keys.add('KeyD');
      tw.advance(0.1);
    }
  };
});
const shots = [];
for (const tier of [0, 1, 2, 3]) {
  shots.push([`tier${tier}-behind`, () => h.ev((tier) => { window.place(tier, 'heron', 150, 16); const tw = window.__tw; tw.cam.zoom = 1.0 + tier * 0.25; tw.cam.reset(tw.boat.heading, 0.3); tw.cam.settle(); tw.advance(0.2); }, tier)]);
  shots.push([`tier${tier}-oars`, () => h.ev((tier) => {
    window.place(tier, 'heron', tier >= 1 && tier <= 2 ? 100 : 150, 16); const tw = window.__tw, B = tw.boat; tw.rowing.debug.S.ph = 0.25;
    const k = 1 + tier * 0.55;
    window.__camHook = () => { const fx = Math.sin(B.heading), fz = Math.cos(B.heading), mid = [1.2, 2.6, 4.6, 6.5][tier]; tw.camera.position.set(B.position.x + fx * mid + fz * 11 * k, B.position.y + 4.5 * k, B.position.z + fz * mid - fx * 11 * k); tw.camera.lookAt(B.position.x + fx * mid, B.position.y + 0.6, B.position.z + fz * mid); tw.camera.updateMatrixWorld(); };
  }, tier)]);
}
shots.push(['trader-sweeps-close', () => h.ev(() => {
  window.place(3, 'heron', 150, 16); const tw = window.__tw, B = tw.boat;
  window.__camHook = () => { const fx = Math.sin(B.heading), fz = Math.cos(B.heading); tw.camera.position.set(B.position.x + fx * 1 + fz * 9, B.position.y + 2.6, B.position.z + fz * 1 - fx * 9); tw.camera.lookAt(B.position.x + fx * 2 + fz * 3, B.position.y + 0.8, B.position.z + fz * 2 - fx * 3); tw.camera.updateMatrixWorld(); };
})]);
shots.push(['schooner-refused-eel', () => h.ev(async () => {
  const tw = window.__tw; window.place(2, 'eel', 0.5, 0); tw.keys.clear(); tw.keys.add('KeyW');
  for (let k = 0; k < 140; k++) tw.advance(0.1);
  tw.keys.clear(); tw.advance(0.2); const B = tw.boat; window.__camHook = () => { const fx = Math.sin(B.heading), fz = Math.cos(B.heading); tw.camera.position.set(B.position.x - fx * 20 + fz * 6, B.position.y + 9, B.position.z - fz * 20 - fx * 6); tw.camera.lookAt(B.position.x + fx * 3, B.position.y + 0.5, B.position.z + fz * 3); tw.camera.updateMatrixWorld(); };
})]);
shots.push(['trader-in-firefly', () => h.ev(async () => {
  const tw = window.__tw; window.place(3, 'lantern', 0.5, 0); tw.keys.clear(); tw.keys.add('KeyW');
  for (let k = 0; k < 140; k++) tw.advance(0.1);
  tw.keys.clear(); tw.advance(0.2); const B = tw.boat; window.__camHook = () => { const fx = Math.sin(B.heading), fz = Math.cos(B.heading); tw.camera.position.set(B.position.x - fx * 26 + fz * 8, B.position.y + 12, B.position.z - fz * 26 - fx * 8); tw.camera.lookAt(B.position.x + fx * 3, B.position.y + 0.5, B.position.z + fz * 3); tw.camera.updateMatrixWorld(); };
})]);
for (const [name, fn] of shots) {
  if (only.length && !only.includes(name)) continue;
  await fn();
  await h.ev(() => { if (window.__camHook) { window.__camHook(); window.__camHook = null; } window.__tw.mangroves.debug.CUT.b.value.copy(window.__tw.camera.position); window.__tw.renderer.render(window.__tw.scene, window.__tw.camera); });
  await h.page.screenshot({ path: OUT + name + '.png', timeout: 180000 });
  console.log('saved', name, await h.ev(() => window.__tw.player.message || ''));
}
console.log(h.errors.length ? 'errors: ' + h.errors.join(' | ') : 'no console errors');
await h.close();
