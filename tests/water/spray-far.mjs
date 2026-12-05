// Bow spray seen from far away: node --import ./tests/zone/on-index.mjs tests/water/spray-far.mjs <label>
// Puts the boat under way (4 m/s), looks at the bow from the side at 25, 60, 120 and 250 m, takes the frame with and without the
// ocean's bow spray (the mesh named tw-spray, or an older instanced mesh with an aAge attribute) and saves both: p4shots/spray/<label>-<d>m.png (with spray) and -nospray.png.
// Count the differing pixels with: python3 tests/water/spray-diff.py <label>. Also prints the spray mesh capacity (the particle budget must not grow).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const label = process.argv[2] || 'now', OUT = `${ROOT}p4shots/spray/`; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&hour=12&yard=0', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); __tw.freeze = true; });
const rows = [];
for (const d of [25, 60, 120, 250]) {
  await h.page.evaluate(async (d) => {
    const tw = __tw, B = tw.boat, C = tw.camera;
    tw.weather.force('calm', { instant: true });
    B.position.set(-2142, 0, 1289); B.heading = 1.658; B.speed = 4; B.autoTrim = true; tw.player.setMode('helm');
    for (let i = 0; i < 16; i++) { tw.state.g.time = 12 / 24 * 1200; tw.advance(0.5); }
    const hh = B.heading, c = Math.cos(hh), s = Math.sin(hh), p = B.position;
    const Wp = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
    C.position.set(...Wp(-d, 3 + d * 0.03, 1.5)); C.fov = 45; C.updateProjectionMatrix(); C.lookAt(...Wp(0, 0.3, 1.5)); B.viewFade(C.position, null, false, 0.016);
    window.__spr = []; tw.scene.traverse((o) => { if (o.name === 'tw-spray' || (o.isInstancedMesh && o.geometry.attributes.aAge)) window.__spr.push(o); });
  }, d);
  const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return h.page.screenshot({ timeout: 180000, path: name }); };
  const a = await shot(`${OUT}${label}-${d}m.png`);
  const cap = await h.page.evaluate(() => { __spr.forEach((o) => { o.visible = false; }); return __spr.map((o) => (o.name === 'tw-spray' ? { live: o.geometry.instanceCount, max: o.geometry.attributes.aA.count } : o.count)); });
  const b = await shot(`${OUT}${label}-${d}m-nospray.png`);
  await h.page.evaluate(() => __spr.forEach((o) => { o.visible = true; }));
  rows.push({ d, meshes: cap });
}
console.log(JSON.stringify(rows));
await h.close();
