// Every boat tier from the same angles, in daylight: node tests/ship/boatshots.mjs <label> [filter]
// Writes p4shots/boats/<label>-t<tier>-<angle>.png (git-ignored). Angles:
//   side     broadside, the boat as built (no upgrades), sailing on a reach
//   quarter  the sailing camera (helm view from astern), as built
//   deck     close on deck from the port quarter, every upgrade fitted
//   full     three-quarter view with every upgrade, paint, figurehead and patterned sails
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const label = process.argv[2] || 'now', filter = process.argv[3] || '';
mkdirSync(ROOT + 'p4shots/boats', { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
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
const mid = [0.5, 1.6, 3.4, 5.4], dist = [15, 19, 25, 31];
const scenes = [];
for (let t = 0; t < 4; t++) {
  scenes.push({ name: `t${t}-side`, js: pre + `fit(${t}, false); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40);` });
  scenes.push({ name: `t${t}-quarter`, js: pre + `fit(${t}, false); sail(); camera.fov = 45; camera.updateProjectionMatrix(); __tw.cam.reset(boat.heading); __tw.cam.settle(); advance(3); __tw.cam.settle(); advance(1);` });
  scenes.push({ name: `t${t}-deck`, js: pre + `fit(${t}, true); sail(); look(-3.2 - ${t} * 0.6, 3.6 + ${t} * 0.5, -5.5, 0, 1.0, ${mid[t]} * 0.6, 50);` });
  scenes.push({ name: `t${t}-full`, js: pre + `fit(${t}, true, { hull: 2, stripe: 1, bottom: 1, sail: 2, pattern: 2, figure: 1, flag: 1 }); sail(); look(${dist[t] * 0.55}, 4.5, -${dist[t] * 0.6}, 0, 2.6, ${mid[t]}, 42);` });
}
for (const sc of scenes) {
  if (filter && !sc.name.includes(filter)) continue;
  await h.page.evaluate(`(async () => { ${sc.js} })()`);
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  await h.page.screenshot({ path: `${ROOT}p4shots/boats/${label}-${sc.name}.png` });
  console.log('shot', sc.name);
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
