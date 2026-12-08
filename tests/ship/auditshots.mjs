// Boat audit screenshots, one tier at a time, into p4shots/boataudit/:
//   node --import ./tests/zone/on-index.mjs tests/ship/auditshots.mjs <tier> [scene,...] [--tag=label]
// Angles: helm camera, broadside, quarters, deck close-ups aft and forward, the waterline from outside, aloft,
// close-hauled, a run, at anchor, every upgrade fitted, and at night with the lights. Prints a few numbers per shot.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const tier = +(process.argv[2] || 0), filter = process.argv.slice(3).find((a) => !a.startsWith('--')) || '', tag = (process.argv.find((a) => a.startsWith('--tag=')) || '--tag=').slice(6);
mkdirSync(ROOT + 'p4shots/boataudit', { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.setDefaultTimeout(600000);
const pre = `
const { boat, camera, advance, player, yard, state } = __tw;
const Y = await import('./shipyard.js'); const S = await import('./ship.js');
const T = ${tier}, G = S.RIG[T], bow = G.bow, L = bow + 3.3, mid = (bow - 3.3) / 2, top = Math.max(...G.masts.map((m) => m.top));
const sm = !!G.small, k = Math.max(0.55, L / 14.6);   // camera distances scale with the boat
const allUp = {}; for (const u of Y.UP_KEYS) if (Y.partFits(T, u)) allUp[u] = Y.UPGRADES[u].levels.length;
const fit = (full, look = {}) => { yard.preview({ tier: T, owned: [0,1,2,3,4,5,6,7,8], up: full ? allUp : {}, look, paid: {}, name: full ? 'Sea Otter' : '', cloth: full ? 3 : 0 }); };
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const trim = (sec) => { for (let i = 0; i < sec * 2; i++) { if (yard.plan) yard.plan.auto = true; advance(0.5); boat.sheet = boat.idealSheet; } };
const sail = (sec = 20, hd = 2.2, twa = null, hour = 11) => { __tw.freeze = true; state.g.time = hour * 50; player.setMode('helm'); boat.reef = 0; yard.plan && yard.plan.followReef(0);
  boat.position.set(160, 0, -260); boat.heading = twa === null ? hd : __tw.ocean.wind.dir + Math.PI - twa; trim(sec); };
const info = () => ({ kn: +(boat.speed * 1.944).toFixed(1), twa: +(boat.twa * 57.3).toFixed(0), heel: +((boat.heel || 0) * 57.3).toFixed(1), far: boat.debug.st.far, mode: player.mode });
`;
const scenes = [
  ['helm', `fit(false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.cam.settle(); advance(3); __tw.cam.settle(); advance(1); return info();`],
  ['helm-near', `fit(false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); const z0 = __tw.cam.zoom; __tw.cam.zoom = 0.45; __tw.cam.reset(boat.heading); __tw.cam.settle(); advance(3); __tw.cam.settle(); advance(1); return { zoom0: z0, ...info() };`],
  ['side', `fit(false); sail(); look(-L * 1.75, 3.2 * k, mid + 1 * k, 0, top * 0.45, mid + 0.8 * k, 40); return info();`],
  ['side-lee', `fit(false); sail(); look(L * 1.75, 3.2 * k, mid + 1 * k, 0, top * 0.45, mid + 0.8 * k, 40); return info();`],
  ['quarter', `fit(false); sail(); look(L * 0.95, 4.5 * k, -L * 1.05, 0, top * 0.4, mid, 42);`],
  ['bow-quarter', `fit(false); sail(); look(-L * 0.9, 3.0 * k, bow + L * 0.9, 0, top * 0.4, mid, 42);`],
  ['deck-aft', `fit(false); sail(); look(-2.2 * k - 1, 2.2 + 2 * k, -3.3 - 2.5 * k, 0, 1.0, mid * 0.5, 50);`],
  ['cockpit', `fit(false); sail(); look(1.3 * k, 2.5 + k, -3.3 - 1.2 * k, 0, 1.2, -1.0, 55);`],
  ['deck-fwd', `fit(false); sail(); look(-1.6 - k, 2.5 + 2 * k, mid, 0.2, 1.4, bow - 0.8, 50);`],
  ['waterline-bow', `fit(false); sail(); look(-2.5 - 2.5 * k, 0.55, bow + 1.5 + 2 * k, 0, 0.6, bow - L * 0.35, 40);`],
  ['waterline-stern', `fit(false); sail(); look(2.5 + 2.5 * k, 0.5, -3.3 - 2 - 2 * k, 0, 0.6, -3.3 + L * 0.35, 40);`],
  ['aloft', `fit(false); sail(); look(-3 - 3 * k, top * 0.82, mid - 4 * k, 0, top * 0.75, mid + 1, 50);`],
  ['masthead', `fit(false); sail(); { const m = G.masts[G.masts.length - 1]; look(-2.5 * k - 1, m.top * 0.95, (m.topZ ?? m.z) - 3 * k, 0, m.top * 0.85, m.topZ ?? m.z, 45); }`],
  ['close', `fit(false); sail(30, 0, 0.8); look(-L * 1.1, 5 * k, -L * 0.9, 0, top * 0.42, mid, 42); return info();`],
  ['beam', `fit(false); sail(30, 0, 1.57); look(L * 1.1, 4 * k, -L * 0.6, 0, top * 0.42, mid, 42); return info();`],
  ['run', `fit(false); sail(30, 0, Math.PI - 0.2); look(-L * 1.1, 6 * k, -L * 1.2, 0, top * 0.42, mid, 42); return info();`],
  ['run-helm', `__tw.cam.zoom = 1.5; fit(false); sail(30, 0, Math.PI - 0.2); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.cam.settle(); advance(3); __tw.cam.settle(); advance(1); return info();`],
  ['reef', `fit(false); sail(2); boat.reef = 2; yard.plan && yard.plan.followReef(2); trim(20); look(-L * 1.4, 3.2 * k, mid + 1, 0, top * 0.45, mid + 0.8, 40); return info();`],
  ['anchor', `fit(false); __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(60, 0, -150); boat.speed = 1.5; advance(1); const r = boat.setAnchor(true); advance(45); look(-L * 0.9, 2.5 * k, bow + L * 0.5, 0, 1.2, bow - 1, 42); return { r, st: boat.anchorState, ...info() };`],
  ['anchor-bow', `look(1.2 + 1.2 * k, 1.2 + 0.8 * k, bow + 2 + 2 * k, 0.1, 0.8, bow - 0.6, 42);`],
  ['full', `boat.setAnchor && boat.setAnchor(false); fit(true, { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2, figure: 1, flag: 1 }); sail(); look(L * 0.95, 4.5 * k, -L * 1.05, 0, top * 0.4, mid, 42); return { tris: boat.triangles, ...info() };`],
  ['full-deck', `fit(true); sail(); look(-2.2 * k - 1.2, 2.4 + 2.2 * k, -3.3 - 2.5 * k, 0, 1.0, mid * 0.6, 52);`],
  ['night', `fit(true); sail(20, 2.2, null, 22.5); state.g.time = 22.5 * 50; advance(3); look(-L, 4 * k, -L * 0.6, 0, 2 * k, mid, 42);`],
  ['night-deck', `look(-1.8 * k - 1, 2.2 + 1.6 * k, -3.3 - 2.2 * k, 0, 1.0, mid * 0.5, 52);`],
  ['night-helm', `__tw.cam.zoom = 0.45; camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.cam.settle(); advance(2); __tw.cam.settle(); advance(1);`],
];
await h.page.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
for (const [name, js] of scenes) {
  if (filter && !filter.split(',').some((f) => name === f || name.startsWith(f))) continue;
  let r;
  try { r = await h.page.evaluate(`(async () => { ${pre}${js} })()`); } catch (e) { console.log(name, 'FAILED', e.message.slice(0, 200)); continue; }
  await h.page.evaluate(() => { __tw.noRender = false; return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))); });
  await h.page.screenshot({ path: ROOT + `p4shots/boataudit/${tag ? tag + '-' : ''}t${tier}-${name}.png`, timeout: 300000 });
  const ri = await h.page.evaluate(() => { const i = __tw.renderer.info.render; return { calls: i.calls, tris: i.triangles, boat: __tw.boat.triangles }; });
  console.log(name, r === undefined ? '' : JSON.stringify(r), 'main pass', JSON.stringify(ri));
  await h.page.evaluate(() => { __tw.noRender = true; });
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
