// Seam shots: the shallow/deep colour border from the helm and from above, at noon and dusk.
//   node --import ./tests/zone/on-index.mjs tests/water/seam-shots.mjs <label> [--only=a,b] [--nowater] [--noveil]   (--only matches the start of a scene name; a$ matches it exactly)
// Saves p4shots/seam/<scene>-<label>.png. --nowater hides the sea surface so the seabed's own shading shows.
// --noveil switches the drop-off veil off (shared.js then shades the seabed exactly as before the fix): the 'before' shots.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'now';
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7), nowater = args.includes('--nowater'), noveil = args.includes('--noveil');
mkdirSync(`${ROOT}p4shots/seam`, { recursive: true });
// cam: 'helm' or [up, back, yaw offset, look ahead] like tests/water/shots.mjs
export const SCENES = [
  ['home-helm', { x: 14, z: -88, h: 2.3 }], ['home-helm-out', { x: 150, z: -150, h: 2.36 }], ['home-helm-n', { x: 0, z: -300, h: 3.14 }],
  ['home-helm-e', { x: 260, z: 40, h: 1.2 }], ['home-deck', { x: 14, z: -88, h: 2.3, cam: [4, 9, 0, 60] }],
  ['home-high', { x: 14, z: -88, h: 2.3, cam: [70, 90, 0, 90] }], ['home-top', { x: 60, z: -130, h: 2.3, cam: [170, 1, 0, 1] }],
  ['atoll-helm', { island: 'atoll', off: 120 }], ['atoll-helm-along', { island: 'atoll', off: 40, turn: 1.4 }], ['atoll-high', { island: 'atoll', off: 200, cam: [120, 140, 0, 200] }],
  ['atoll-top', { island: 'atoll', off: 30, cam: [200, 1, 0, 1] }],
  ['cays-helm', { island: 'cays', off: 150 }], ['cays-helm-along', { island: 'cays', off: 380, turn: 1.4 }], ['cays-high', { island: 'cays', off: 300, cam: [120, 140, 0, 200] }],
  ['flats-edge', { x: 1700, z: 2150, h: 0.8 }], ['flats-high', { x: 1700, z: 2150, h: 0.8, cam: [150, 200, 0, 250] }],
].filter((s) => !only || only.split(',').some((o) => (o.endsWith('$') ? s[0] === o.slice(0, -1) : s[0].startsWith(o))));
export async function place(h, a, hour, wx = 'calm') {
  await h.ev(async ([a, hour, wx]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player, W = tw.world;
    const { ISLANDS } = await import('/atlas.js');
    let x = a.x, z = a.z, hd = a.h;
    if (a.island) { const I = ISLANDS.find((q) => q.id === a.island), dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz), d = I.r + a.off; x = I.x + dx / l * d; z = I.z + dz / l * d; hd = Math.atan2(I.x - x, I.z - z) + (a.turn || 0); }
    tw.weather.force(wx, { instant: true });
    tw.state.g.time = hour / 24 * 1200;
    P.setMode('helm'); B.position.set(x, 0, z); B.heading = hd; B.speed = 0;
    tw.advance(0.2);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading || W.stats.tiles.veil?.busy ? 0 : calm + 1;
      tw.advance(0.5); B.position.x = x; B.position.z = z; B.heading = hd; B.speed = 0;
    }
    tw.state.g.time = hour / 24 * 1200; tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1); tw.state.g.time = hour / 24 * 1200; tw.advance(0.05);
    if (Array.isArray(a.cam)) {
      const [up, back, yo, ahead] = a.cam, C = tw.camera, y2 = hd + yo, bp = B.position;
      C.position.set(bp.x - Math.sin(y2) * back, up, bp.z - Math.cos(y2) * back);
      C.lookAt(bp.x + Math.sin(y2) * ahead, 0, bp.z + Math.cos(y2) * ahead); C.updateMatrixWorld();
    }
  }, [a, hour, wx]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
}
if (process.argv[1].endsWith('seam-shots.mjs')) {
  const h = await open('index.html', 'play=1&hour=12', { width: 1280, height: 720 });
  await h.ev((nowater) => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true;
    if (nowater) window.__tw.scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uDepthRect) o.visible = false; }); }, nowater);
  for (const [name, a] of SCENES) for (const [tn, hour] of [['noon', 12], ['dusk', 19.4]].filter((t) => !args.includes('--noon') || t[0] === 'noon')) {
    await place(h, a, hour);
    if (noveil) { await h.ev(async () => { (await import('/shared.js')).SHARED.veilRect.value.z = 0; }); await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); }
    await h.page.screenshot({ path: `${ROOT}p4shots/seam/${name}-${tn}${nowater ? '-nowater' : ''}-${label}.png` });
    console.log(name, tn);
  }
  console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
  await h.close();
}
