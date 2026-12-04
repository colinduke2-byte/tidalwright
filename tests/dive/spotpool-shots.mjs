// The dive lamp's pool of light on the seabed and on a wreck, at night: before/after shots for the cone falloff in shared.js (twSpot).
//   node --import ./tests/zone/on-index.mjs tests/dive/spotpool-shots.mjs <label> [--old] [--only=a,b]     (--old: the earlier smoothstep cone)
// Shots in p4shots/divelight/pool-<scene>-<label>.png. Also prints the biggest step between neighbouring smoothed pixels.
import { open, ROOT } from './harness.mjs';
import { mkdirSync, readFileSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'shot', OLD = args.includes('--old');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean).length ? args.find((a) => a.startsWith('--only=')).slice(7).split(',') : null;
const SHOTS = ROOT + 'p4shots/divelight/'; mkdirSync(SHOTS, { recursive: true });
let override = {};
if (OLD) {
  const src = readFileSync(ROOT + 'shared.js', 'utf8'), a = src.indexOf('          // A bell across the cone'), b = src.indexOf('          float fall = 1.0 - clamp(dist / uTwSpotPos.w', a), c = src.indexOf('\n', src.indexOf('return uTwSpotCol * cone', b));
  if (a < 0 || b < 0) throw new Error('twSpot block not found');
  override['shared.js'] = src.slice(0, a) + `          float cone = smoothstep(uTwSpotDir.w, uTwSpotDir.w + (1.0 - uTwSpotDir.w) * 0.3, c);
          float core = smoothstep(uTwSpotDir.w + (1.0 - uTwSpotDir.w) * 0.55, 1.0, c);
          float fall = 1.0 - clamp(dist / uTwSpotPos.w, 0.0, 1.0);
          return uTwSpotCol * (cone * (0.7 + 0.5 * core)) * fall * fall * (0.4 + 0.6 * max(dot(n, -d), 0.0));` + src.slice(c);
}
const h = await open('index.html', 'play=1&dl=1&mute=1', { override });
const NIGHT = 23 / 24 * 1200;
await h.ev(() => { __tw.cam.debug.forceCapture?.(true); __tw.state.g.upgrades.diveLight = 1; });
// a flat piece of seabed about 40 m down
const spot = await h.ev(() => { const W = __tw.world; let best = null; for (let r = 300; r < 5000 && !best; r += 60) for (let a = 0; a < 6.28; a += 0.2) { const x = Math.cos(a) * r, z = Math.sin(a) * r, g = W.groundAt(x, z); if (g < -39 && g > -42 && Math.abs(W.groundAt(x + 8, z) - g) < 0.6 && Math.abs(W.groundAt(x, z + 8) - g) < 0.6 && Math.abs(W.groundAt(x - 8, z) - g) < 0.6) { best = [x, g, z]; break; } } return best; });
if (!spot) { console.log('no flat seabed near 40 m found'); await h.browser.close(); process.exit(1); }
const scenes = [['seabed40', spot[0], spot[1] + 4.5, spot[2], 0.4, 0.75], ['seabed40-low', spot[0], spot[1] + 2.2, spot[2], 0.4, 0.35], ['wreck', 3224, -19.5, -3244, 0.6, 0.9, 1.6], ['wreck-b', 3232, -18, -3238, 3.6, 0.7, 1.6], ['bluehole', -1900, -50, -500, 0.1, 0.3, 1.2]].filter((q) => !only || only.includes(q[0]));
const frame = async () => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
for (const [name, x, y, z, yaw, pitch, camUp = 5.5] of scenes) {
  const at = await h.go(x, y, z, yaw, pitch, 1.5, 'dive');
  await h.ev((n) => { const T = __tw; T.state.g.time = n; T.advance(1.0); T.player.model.visible = false; const g = T.player.spearKit?.debug?.gun; if (g) g.visible = false; const s = T.scene.getObjectByName('spear'); if (s) s.visible = false; T.dive.debug.beam.glow.visible = false; T.dive.debug.beam.mesh.visible = false; }, NIGHT);
  // camera above and behind the lamp, looking at where the beam meets the bottom, the beam cone itself hidden: only the pool shows
  const info = await h.ev((camUp) => { const T = __tw, c = T.camera, L = T.dive.light, W = T.world, V = c.position.constructor; let t = 1; const p = new V(); for (; t < 24; t += 0.25) { p.copy(L.pos).addScaledVector(L.dir, t); if (p.y <= W.groundAt(p.x, p.z)) break; }
    c.position.copy(L.pos).addScaledVector(L.dir, camUp > 3 ? -3 : -1.5).add(new V(0, camUp, 0)); c.lookAt(p); c.updateMatrixWorld(); T.dive.debug.beam.glow.visible = false; T.dive.debug.beam.mesh.visible = false; T.noRender = false;
    return { on: L.on, k: +L.k.toFixed(2), hit: +t.toFixed(1), lamp: L.pos.toArray().map((v) => +v.toFixed(1)), ground: +W.groundAt(L.pos.x, L.pos.z).toFixed(1) }; }, camUp);
  await frame();
  const buf = await h.page.screenshot({ path: SHOTS + `pool-${name}-${label}.png` });
  const r = await h.ev(async (b64) => { const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode(); const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const g = cv.getContext('2d'); g.filter = 'blur(2px)'; g.drawImage(img, 0, 0, 320, 180); const d = g.getImageData(0, 0, 320, 180).data;
    const L = (i) => (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) / 255; const steps = []; let mean = 0, peak = 0;
    for (let y = 20; y < 160; y++) for (let x = 0; x < 319; x++) { const i = (y * 320 + x) * 4, l = L(i); mean += l; peak = Math.max(peak, l); steps.push(Math.abs(L(i + 4) - l), Math.abs(L(i + 1280) - l)); }
    steps.sort((a, b) => a - b); return { mean: +(mean / (140 * 319)).toFixed(4), peak: +peak.toFixed(3), step99: +steps[Math.floor(steps.length * 0.99)].toFixed(4), step999: +steps[Math.floor(steps.length * 0.999)].toFixed(4) }; }, buf.toString('base64'));
  console.log(name, label, JSON.stringify({ at: at.p, ...info, ...r }));
  await h.ev(() => { __tw.noRender = true; __tw.player.model.visible = true; });
}
console.log(h.errors.length ? 'console errors: ' + h.errors.slice(0, 3).join(' | ') : 'no console errors');
await h.browser.close();
