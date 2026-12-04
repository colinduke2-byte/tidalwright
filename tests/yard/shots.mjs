// node tests/yard/shots.mjs [filter] : screenshots of every tier into p4shots/yard/.
import { open, ROOT } from '../zone/harness.mjs';
const filter = process.argv[2] || '';
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', { width: 1280, height: 720 });
const pre = `
const { boat, camera, advance, player, yard, state } = __tw;
const Y = await import('./shipyard.js');
const allUp = {}; for (const k of Y.UP_KEYS) allUp[k] = Y.UPGRADES[k].levels.length;
const fit = (tier, full, look = {}) => { yard.preview({ tier, owned: [0,1,2,3], up: full ? allUp : {}, look, paid: {}, name: full ? 'Sea Otter' : '', cloth: full ? 3 : 0 }); };
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const sail = (sec = 14) => { __tw.freeze = true; state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true; advance(sec); };
`;
const scenes = [];
const mid = [0.5, 1.6, 3.4, 5.4], dist = [15, 19, 25, 31];
for (let t = 0; t < 4; t++) {
  scenes.push({ name: `t${t}-side`, js: pre + `fit(${t}, false); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40); return { kn: boat.speed * 1.944, tris: boat.triangles };` });
  scenes.push({ name: `t${t}-helm`, js: pre + `fit(${t}, false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.freeze = false; await new Promise((r) => setTimeout(r, 5000)); __tw.freeze = true;` });
  scenes.push({ name: `t${t}-full-quarter`, js: pre + `fit(${t}, true, { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2, figure: 1, flag: 1 }); sail(); look(${dist[t] * 0.55}, 4.5, -${dist[t] * 0.6}, 0, 2.6, ${mid[t]}, 42);` });
  scenes.push({ name: `t${t}-full-deck`, js: pre + `fit(${t}, true, { hull: 3, sail: 1, pattern: 1 }); sail(); look(-4.5, 6.5 + ${t}, -7, 0, 1.0, ${mid[t]} * 0.7, 46);` });
}
scenes.push({ name: 'up-cockpit', js: pre + `fit(0, true); sail(); look(2.2, 2.6, -5.4, -0.1, 0.9, -1.6, 46);` });
scenes.push({ name: 'up-night-lanterns', js: pre + `fit(2, true); sail(); state.g.time = 22.5 * 50; advance(3); look(-13, 4, -8, 0, 3, 3, 42);` });
scenes.push({ name: 'up-bow-figurehead', js: pre + `fit(3, true, { figure: 1, hull: 1 }); sail(); look(-6, 2.2, 19, 0, 1.6, 12.5, 40);` });
for (const sc of scenes) {
  if (filter && !sc.name.includes(filter)) continue;
  const r = await h.page.evaluate(`(async () => { ${sc.js} })()`);
  if (r !== undefined) console.log(sc.name, JSON.stringify(r));
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  await h.page.screenshot({ path: ROOT + 'p4shots/yard/' + sc.name + '.png' });
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
