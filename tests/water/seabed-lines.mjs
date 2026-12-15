// Dark "arrows" and a dotted line on the sea off Gullhaven: the Anchor field (discoveries.js, 11 anchors and their chains on
// the seabed about 15 m down at the harbour mouth) showed through the water from far off as crisp dark shapes.
// node --import ./tests/zone/on-index.mjs tests/water/seabed-lines.mjs [--shots]
// For each view the frame is drawn twice, the same instant, with the anchor field shown and with it hidden; the summed
// difference (grey levels, mean of r, g, b, over every pixel) is how much of the field can be seen. From the helm on the
// approach (320 m out, the camera about 20 m above the sea, the field 60 to 150 m ahead) it must be faint; looking straight
// down on it from 25 m it must still show (the fix fades it with the water it is seen through, it does not hide it): at
// least 5 times what shows from the helm at the same hour, and more than the helm is ever allowed to show.
// Before the fix (main at 2b80688): helm dusk 15020, helm noon 25808, above noon 207240, above dusk 118904.
// After it (6fba58c): helm 5290 and 10691, above 88986 and 48997 (8.3 and 9.3 times the helm). The overhead limits were
// 60000 and 30000 then; the sea colour pass (8bedfe1, 9 December: red lost fast, the sunbeam's way down counted too) has
// the water take about half of the field everywhere (helm 3153 and 6654, above 47229 and 27768: 7.1 and 8.8 times),
// so the overhead check follows the water's own absorption instead of a fixed number.
// Prints one row per view and PASS / FAIL. --shots writes each pair to p4shots/seabed-lines/.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const SHOTS = process.argv.includes('--shots');
const OUT = ROOT + 'p4shots/seabed-lines/'; if (SHOTS) mkdirSync(OUT, { recursive: true });
// limits on the summed difference: at most (helm) / at least (overhead: times the helm view at that hour, and above that
// view's own limit), 1280 x 720
const CASES = [
  { name: 'helm-dusk', view: 'helm', hour: 19.2, max: 8000 },
  { name: 'helm-noon', view: 'helm', hour: 12, max: 14000 },
  { name: 'above-noon', view: 'above', hour: 12, times: 5, of: 'helm-noon' },
  { name: 'above-dusk', view: 'above', hour: 19.2, times: 5, of: 'helm-dusk' },
];
const SUMS = {};
const h = await open('index.html', 'play=1&mute=1&hour=11', { width: 1280, height: 720 });
await h.page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
await h.ev(() => { window.__tw.freeze = true; localStorage.clear(); });
// the helm on the approach to Gullhaven, as tests/town/shots-towns.mjs 'gull helm-approach'
const site = await h.ev(async () => {
  const T = window.__tw, B = T.boat, P = T.player, W = T.world;
  const L = T.town.layout || T.town.computeLayout(), c = L.centre, far = L.W(320, 0);
  B.position.set(far.x, 0, far.z); B.heading = Math.atan2(c.x - far.x, c.z - far.z); B.speed = 0; P.setMode('helm'); T.advance(3);
  for (let k = 0, calm = 0; k < 80 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; T.advance(0.5); }
  const A = T.discoveries.places.find((p) => p.id === 'anchors');
  // wait until the field is built (its group sits round the site)
  const find = () => T.scene.getObjectByName('discoveries').children.find((g) => g.children.some((m) => {
    if (!m.geometry || !m.geometry.attributes.position) return false;
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    const s = m.geometry.boundingSphere; return Math.hypot(s.center.x - A.x, s.center.z - A.z) < 12 && s.radius > 12;
  }));
  if (!find()) T.discoveries.buildNow(A.x, A.z, 5);
  const g = find(); if (!g) return { boat: [B.position.x, B.position.z], fail: T.scene.getObjectByName('discoveries').children.map((q) => q.children.map((m) => m.geometry && m.geometry.boundingSphere ? [Math.round(m.geometry.boundingSphere.center.x), Math.round(m.geometry.boundingSphere.center.z), Math.round(m.geometry.boundingSphere.radius)] : m.type)), A };
  g.name = g.name || 'test-anchor-field';
  return { x: A.x, z: A.z, gy: W.groundAt(A.x, A.z), name: g.name, kids: g.children.length };
});
if (!site || site.fail) { console.log('FAIL the anchor field was not built near the approach', JSON.stringify(site)); await h.close(); process.exit(1); }
console.log(`anchor field at ${site.x.toFixed(0)}, ${site.z.toFixed(0)}, seabed ${site.gy.toFixed(1)} m`);

const setup = (c) => h.ev(([c, site]) => {
  const T = window.__tw;
  T.noRender = true;
  T.state.g.time = c.hour / 24 * 1200; T.advance(1.5);
  if (c.view === 'helm') { T.cam.reset(T.boat.heading); T.cam.settle(); T.advance(0.1); }
  else { const C = T.camera; C.position.set(site.x + 0.5, 25, site.z + 0.5); C.lookAt(site.x, site.gy, site.z); C.updateMatrixWorld(); }
}, [c, site]);
// draw the same instant with the field shown or hidden (nothing advances in between)
const draw = (hide) => h.ev(([hide, site]) => {
  const T = window.__tw, g = T.scene.getObjectByName(site.name);
  const saved = []; if (hide) g.traverse((o) => { saved.push([o, o.layers.mask]); o.layers.disableAll(); });
  for (let i = 0; i < 2; i++) { T.fx.prepass(true); T.post.render(T.scene, T.camera); }
  for (const [o, m] of saved) o.layers.mask = m;
}, [hide, site]);
const grab = async () => (await h.page.screenshot({ timeout: 240000 })).toString('base64');
let fails = 0;
for (const c of CASES) {
  await setup(c);
  await draw(true); const b = await grab();
  await draw(false); const a = await grab();
  if (SHOTS) { writeFileSync(`${OUT}${c.name}-on.png`, Buffer.from(a, 'base64')); writeFileSync(`${OUT}${c.name}-off.png`, Buffer.from(b, 'base64')); }
  const n = await h.ev(async ([a, b]) => {
    const px = async (s) => { const img = new Image(); img.src = 'data:image/png;base64,' + s; await img.decode(); const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, cv.width, cv.height).data; };
    const A = await px(a), B = await px(b); let sum = 0, any = 0;
    for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] + A[i + 1] + A[i + 2] - B[i] - B[i + 1] - B[i + 2]) / 3; sum += d; if (d > 2) any++; }
    return { sum: Math.round(sum), any };
  }, [a, b]);
  SUMS[c.name] = n.sum;
  const ref = c.of && CASES.find((q) => q.name === c.of), min = c.of && Math.max(c.times * SUMS[c.of], ref.max);
  const ok = c.max != null ? n.sum <= c.max : n.sum >= min;
  if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${c.name.padEnd(11)} summed difference ${String(n.sum).padStart(7)} (${c.max != null ? 'at most ' + c.max : `at least ${min}: ${c.times} times ${c.of} ${SUMS[c.of]}, and over its limit ${ref.max}`}), pixels that differ ${n.any}`);
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
console.log(fails ? `FAIL ${fails} view(s)` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
