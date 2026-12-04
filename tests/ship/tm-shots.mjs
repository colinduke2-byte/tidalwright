// Screenshots of the classic three-master (tier 3) into p4shots/threemaster/:
//   node --import ./tests/zone/on-index.mjs tests/ship/tm-shots.mjs <prefix> [filter]
import { open, ROOT } from '../zone/harness.mjs';
const prefix = process.argv[2] || 'after', filter = process.argv[3] || '';
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
const pre = `
const { boat, camera, advance, player, yard, state } = __tw;
const Y = await import('./shipyard.js'); const S = await import('./ship.js');
const G = S.RIG[3], bow = G.bow, mid = (bow - 3.3) / 2, L = bow + 3.3;
const allUp = {}; for (const k of Y.UP_KEYS) allUp[k] = Y.UPGRADES[k].levels.length;
const fit = (full, look = {}) => { yard.preview({ tier: 3, owned: [0,1,2,3], up: full ? allUp : {}, look, paid: {}, name: full ? 'Sea Otter' : '', cloth: full ? 3 : 0 }); };
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
// trim: the helm trims by hand (no winches fitted), as a sailor would: every half second the main to its best angle and the
// other sails (plan.auto) to theirs. twa: hold this true wind angle (rad, on starboard) instead of a heading.
const trim = (sec) => { for (let k = 0; k < sec * 2; k++) { if (yard.plan) yard.plan.auto = true; advance(0.5); boat.sheet = boat.idealSheet; } };
const sail = (sec = 24, hd = 2.2, twa = null) => { __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.reef = 0; yard.plan && yard.plan.followReef(0);
  boat.position.set(160, 0, -260); boat.heading = twa === null ? hd : __tw.ocean.wind.dir + Math.PI - twa; trim(sec); };
const top = Math.max(...G.masts.map((m) => m.top));
`;
h.page.setDefaultTimeout(600000); await h.page.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
const scenes = [
  ['side', `fit(false); sail(); look(-L * 1.75, 3.2, mid + 1, 0, top * 0.45, mid + 0.8, 40); return { kn: boat.speed * 1.944, tris: boat.triangles, L, top };`],
  ['side-lee', `fit(false); sail(); look(L * 1.75, 3.2, mid + 1, 0, top * 0.45, mid + 0.8, 40);`],
  ['quarter', `fit(false); sail(); look(L * 0.95, 4.5, -L * 1.05, 0, top * 0.4, mid, 42);`],
  ['bow-quarter', `fit(false); sail(); look(-L * 0.9, 3.0, bow + L * 0.9, 0, top * 0.4, mid, 42);`],
  ['full-quarter', `fit(true, { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2, figure: 1, flag: 1 }); sail(); look(L * 0.95, 4.5, -L * 1.05, 0, top * 0.4, mid, 42);`],
  ['deck', `fit(false); sail(); look(-4.5, 9.5, -7, 0, 1.0, mid * 0.7, 46);`],
  ['deck-fwd', `fit(false); sail(); look(-3.2, 5.0, mid - 1, 0.3, 1.6, bow - 1, 50);`],
  ['helm', `fit(false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.noRender = false; __tw.freeze = false; await new Promise((r) => setTimeout(r, 6000)); __tw.freeze = true;`],
  ['gaff', `fit(false); sail(); { const m = G.masts[1]; const hy = m.y + m.luff; look(-6.5, hy + 0.6, m.z - 6.5, 0, hy + 0.5, m.z - 1.3, 40); }`],
  ['helm-close', `fit(false); sail(); look(0.7, 2.75, -4.7, 0, 2.6, 6, 58);`],
  ['gaff-lee', `fit(false); sail(); { const m = G.masts[1]; look(8.5, m.top * 0.55, m.z - 7, 0, m.top * 0.7, m.z - 1.2, 42); }`],
  ['bowsprit', `fit(false); sail(); look(-5.5, 2.6, bow + G.sprit + 3.5, 0, 1.9, bow + G.sprit * 0.35, 40);`],
  ['bowsprit-side', `fit(false); sail(); look(-6.5, 1.6, bow + 1, 0, 1.5, bow + G.sprit * 0.4, 40);`],
  ['deckhouse', `fit(false); sail(); { const hs = G.houses[1]; look(-4.6, 3.3, hs.z0 - 2.6, 0, 1.75, (hs.z0 + hs.z1) / 2, 40); }`],
  ['doghouse', `fit(false); sail(); look(-3.6, 3.0, -3.6, 0, 1.5, 0.2, 44);`],
  ['close', `fit(false); sail(30, 0, 0.9); look(-L * 1.1, 5, -L * 0.9, 0, top * 0.42, mid, 42); return { kn: boat.speed * 1.944, twa: boat.twa * 57.3, q: boat.trimQuality };`],
  ['run', `fit(false); sail(30, 0, Math.PI - 0.2); look(-L * 1.1, 6, -L * 1.2, 0, top * 0.42, mid, 42); return { kn: boat.speed * 1.944, twa: boat.twa * 57.3, q: boat.trimQuality };`],
  ['reef2', `fit(false); sail(2); boat.reef = 2; yard.plan && yard.plan.followReef(2); trim(20); look(-L * 1.75, 3.2, mid + 1, 0, top * 0.45, mid + 0.8, 40);`],
  ['down', `fit(false); sail(3); player.setMode('swim', { x: boat.position.x + 40, z: boat.position.z + 40, facing: 0 }); advance(14); look(-L * 1.2, 3.4, -L * 0.5, 0, top * 0.36, mid, 42); return { hoist: boat.hoist, mode: player.mode };`],
  ['down-deck', `fit(false); sail(3); player.setMode('swim', { x: boat.position.x + 40, z: boat.position.z + 40, facing: 0 }); advance(14); look(-4.5, 7.5, -6, 0, 1.6, mid * 0.7, 46);`],
  ['far', `fit(false); sail(); look(-70, 6, mid + 45, 0, top * 0.4, mid, 30);`],
  ['far-zoom', `fit(false); sail(); look(-95, 8, mid + 40, 0, top * 0.42, mid, 13);`],
  ['night', `fit(true); sail(); state.g.time = 22.5 * 50; advance(3); look(-L, 4, -L * 0.6, 0, 3, mid, 42);`],
];
for (const [name, js] of scenes) {
  if (filter && !filter.split(',').some((f) => name.includes(f))) continue;
  const r = await h.page.evaluate(`(async () => { ${pre}${js} })()`);
  if (r !== undefined) console.log(name, JSON.stringify(r));
  await h.page.evaluate(() => { __tw.noRender = false; return new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))); });
  await h.page.screenshot({ path: ROOT + 'p4shots/threemaster/' + prefix + '-' + name + '.png', timeout: 300000 });
  console.log('  ' + name + ': far version ' + (await h.page.evaluate(() => __tw.boat.debug.st.far)));
  await h.page.evaluate(() => { __tw.noRender = true; });
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
