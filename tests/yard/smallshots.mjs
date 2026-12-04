// node --import ./tests/zone/on-index.mjs tests/yard/smallshots.mjs [filter] : the dinghy (tier 4) and the flats skiff (tier 5) into p4shots/smallboats/.
import { open, ROOT } from '../zone/harness.mjs';
const filter = process.argv[2] || '';
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
const pre = `
const { boat, camera, advance, player, yard, state } = __tw;
const Y = await import('./shipyard.js');
const allUp = (t) => { const o = {}; for (const k of Y.UP_KEYS) if (Y.partFits(t, k)) o[k] = Y.UPGRADES[k].levels.length; return o; };
const fit = (tier, full, look = {}) => { yard.preview({ tier, owned: [0, tier], up: full ? allUp(tier) : {}, look, paid: {}, name: full ? 'Sea Otter' : '', cloth: full ? 3 : 0 }); };
const look = (dx, dy, dz, tx = 0, ty = 1, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const sail = (sec = 14, hd = 2.2) => { __tw.freeze = true; __tw.keys.clear(); if (__tw.rowing.out) __tw.rowing.toggle(0); state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = hd; boat.autoTrim = true; advance(sec); };
const row = (sec = 8) => { __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0; advance(0.5); if (!__tw.rowing.out) __tw.rowing.toggle(0); __tw.keys.clear(); __tw.keys.add('KeyW'); advance(sec); __tw.keys.clear(); };
`;
const scenes = [];
const mid = { 4: -1.55, 5: -0.3 }, dist = { 4: 7.5, 5: 11 }, top = { 4: 1.9, 5: 2.6 };
for (const t of [4, 5]) {
  const n = t === 4 ? 'dinghy' : 'skiff', m = mid[t], d = dist[t];
  scenes.push({ name: `${n}-side`, js: pre + `fit(${t}, false); sail(); look(-${d * 1.25}, 1.6, ${m} + 0.5, 0, ${top[t] * 1.15}, ${m}, 40); return { kn: boat.speed * 1.944, tris: boat.triangles, rowing: __tw.rowing.out };` });
  scenes.push({ name: `${n}-quarter`, js: pre + `fit(${t}, true, { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2 }); sail(); look(${d * 0.55}, 2.6, ${m} - ${d * 0.65}, 0, ${top[t] * 0.7}, ${m}, 42);` });
  scenes.push({ name: `${n}-deck`, js: pre + `fit(${t}, true); sail(3); look(-1.6, 3.4, ${m} - 3.4, 0, 0.3, ${m} + 0.3, 50);` });
  scenes.push({ name: `${n}-helm`, js: pre + `fit(${t}, false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.freeze = false; await new Promise((r) => setTimeout(r, 5000)); __tw.freeze = true; return { camScale: __tw.cam.boatScale, dist: +camera.position.distanceTo(boat.position).toFixed(1) };` });
  scenes.push({ name: `${n}-sailing`, js: pre + `fit(${t}, false); sail(20, 0.6); look(${d * 0.8}, 1.8, ${m} + ${d * 0.6}, 0, ${top[t] * 0.8}, ${m}, 40); return { kn: boat.speed * 1.944, heel: boat.debug.st.heel * 57.3 };` });
  scenes.push({ name: `${n}-rowing`, js: pre + `fit(${t}, false); row(); look(-${d * 0.7}, 2.2, ${m} - ${d * 0.45}, 0, 0.6, ${m}, 40); const r = { kn: boat.speed * 1.944, out: __tw.rowing.out }; return r;` });
  scenes.push({ name: `${n}-far`, js: pre + `fit(${t}, true); sail(); look(-60, 9, 30, 0, 1.5, ${m}, 30); return { far: boat.debug.st.far };` });
  scenes.push({ name: `${n}-stern`, js: pre + `fit(${t}, true); sail(3); look(0.9, 1.5, -6.6, 0, 0.6, -2.4, 40);` });
  scenes.push({ name: `${n}-bow`, js: pre + `fit(${t}, false); sail(3); look(-2.2, 1.4, ${t === 4 ? 2.8 : 6.2}, 0, 0.6, ${t === 4 ? -0.6 : 1.2}, 40);` });
}
for (const sc of scenes) {
  if (filter && !sc.name.includes(filter)) continue;
  const r = await h.page.evaluate(`(async () => { ${sc.js} })()`);
  if (r !== undefined) console.log(sc.name, JSON.stringify(r));
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  await h.page.screenshot({ path: ROOT + 'p4shots/smallboats/' + sc.name + '.png', timeout: 600000 });
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
