// node --import ./tests/zone/on-index.mjs tests/yard/shots-custom.mjs [filter, comma list ok] [--tiers=0,1,2,3]
// Screenshots of every part tier and every customising option on every boat, into p4shots/custom/ (git-ignored):
//   t<boat>-L<1|2|3>-deck | -stern | -aloft | -hull   every part at basic, good, best: on deck, from astern, at the masthead, and hauled out
//   t<boat>-finish<0..3>, -cloth<0..2>, -dye<cloth>, -rope<n>, -boot<n>   one look changed on the boat as built
//   t<boat>-night-L<n>   the lanterns after dark
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), filter = args.find((a) => !a.startsWith('--')) || '', want = (name) => !filter || filter.split(',').some((f) => name.includes(f));   // a comma list is allowed: t2-L3,t2-all
const tiers = ((args.find((a) => a.startsWith('--tiers=')) || '').slice(8) || '0,1,2,3').split(',').map(Number);
mkdirSync(ROOT + 'p4shots/custom', { recursive: true });
const h = await open('index.html', 'play=1&hour=11', { width: 960, height: 540 });
await h.page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyH', key: 'h', bubbles: true })));   // H hides the display for a clean view
const pre = `
const { boat, camera, advance, player, yard, state } = __tw;
const Y = await import('./shipyard.js'), S = await import('./ship.js');
const ups = (lv) => { const u = {}; for (const k of Y.UP_KEYS) u[k] = Math.min(lv, Y.UPGRADES[k].levels.length); return u; };
const fit = (tier, lv, look = {}, cloth = 0) => { yard.preview({ tier, owned: [0,1,2,3], up: ups(lv), look, paid: {}, name: 'Sea Otter', cloth }); };
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
const sail = (sec = 12, hour = 11) => { __tw.freeze = true; state.g.time = hour * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true; advance(sec); };
const mastOf = (t) => S.RIG[t].masts.reduce((a, m) => (m.y + 6 * m.sy > a.y + 6 * a.sy ? m : a));
const haul = (dy) => { boat.group.position.y += dy; boat.group.rotation.x = 0; boat.group.rotation.z = 0; boat.group.updateMatrixWorld(true); };   // lifted clear of the water, upright
`;
const mid = [0.5, 1.6, 3.4, 5.4], dist = [15, 19, 25, 31], mastH = [9.7, 12.0, 14.7, 16.6];
const scenes = [];
for (const t of tiers) {
  for (const lv of [1, 2, 3]) {
    scenes.push({ name: `t${t}-L${lv}-deck`, js: pre + `fit(${t}, ${lv}); sail(); look(-3.2 - ${t} * 0.6, 3.6 + ${t} * 0.5, -5.5, 0, 1.0, ${mid[t]} * 0.6, 50);` });
    scenes.push({ name: `t${t}-L${lv}-stern`, js: pre + `fit(${t}, ${lv}); sail(); look(-3.4, 2.3, -8.2, 0, 0.9, -2.4, 44);` });
    scenes.push({ name: `t${t}-L${lv}-aloft`, js: pre + `fit(${t}, ${lv}); sail(); const m = mastOf(${t}); look(-5.5, ${mastH[t]} - 1.6, m.z - 6.5, 0, ${mastH[t]} - 2.9, m.z, 34);` });
    scenes.push({ name: `t${t}-L${lv}-hull`, js: pre + `fit(${t}, ${lv}); sail(); haul(2.6); look(-${dist[t] * 0.62}, 1.2, -${dist[t] * 0.42}, 0, 1.9, ${mid[t]} * 0.8, 40);` });
  }
  for (let n = 0; n < 4; n++) scenes.push({ name: `t${t}-finish${n}`, js: pre + `fit(${t}, 0, { finish: ${n} }); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40);` });
  for (let n = 1; n < 4; n++) scenes.push({ name: `t${t}-finish${n}-close`, js: pre + `fit(${t}, 0, { finish: ${n} }); sail(); look(-5.5, 1.9, ${mid[t]} + 4.5, 0, 0.7, ${mid[t]}, 40);` });
  for (let n = 0; n < 3; n++) scenes.push({ name: `t${t}-cloth${n}`, js: pre + `fit(${t}, 0, { cloth: ${n} }); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40);` });
  for (let n = 1; n < 3; n++) scenes.push({ name: `t${t}-cloth${n}-close`, js: pre + `fit(${t}, 0, { cloth: ${n} }); sail(); const m = mastOf(${t}); look(-7, 3.4, m.z - 5, 0, 4.6, m.z - 1.6, 40);` });
  scenes.push({ name: `t${t}-dye1`, js: pre + `fit(${t}, 0, { cloth: 1, sail: 5, pattern: 2 }); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40);` });
  scenes.push({ name: `t${t}-dye2`, js: pre + `fit(${t}, 0, { cloth: 2, sail: 2, pattern: 3, stripe: 4 }); sail(); look(-${dist[t]}, 3.2, ${mid[t]} + 1, 0, 3.8 + ${t} * 0.5, ${mid[t]}, 40);` });
  for (const n of [0, 1, 2, 3, 4, 5]) scenes.push({ name: `t${t}-rope${n}`, js: pre + `fit(${t}, 1, { rope: ${n} }); sail(); look(-3.0 - ${t} * 0.5, 3.0 + ${t} * 0.4, -4.6, 0, 1.3, ${mid[t]} * 0.5, 50);` });
  for (const n of [0, 1, 2, 3, 4, 5]) scenes.push({ name: `t${t}-boot${n}`, js: pre + `fit(${t}, 0, { boot: ${n}, hull: ${[0, 1, 0, 3, 2, 5][n]} }); sail(); look(-${dist[t] * 0.7}, 1.6, ${mid[t]} + 3, 0, 1.2, ${mid[t]}, 40);` });
  scenes.push({ name: `t${t}-all`, js: pre + `fit(${t}, 3, { finish: 1, cloth: 1, rope: 2, boot: 3, stripe: 1, figure: 1, flag: 1 }, 3); sail(); look(${dist[t] * 0.55}, 4.5, -${dist[t] * 0.6}, 0, 2.6, ${mid[t]}, 42);` });
  for (const lv of [1, 2, 3]) scenes.push({ name: `t${t}-night-L${lv}`, js: pre + `fit(${t}, ${lv}); sail(12, 22.5); advance(3); look(-${dist[t] * 0.6}, 4, -${dist[t] * 0.4}, 0, 3, ${mid[t]}, 42);` });
}
let n = 0;
for (const sc of scenes) {
  if (!want(sc.name)) continue;
  await h.page.evaluate(`(async () => { ${sc.js} })()`);
  await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res)))));
  await h.page.screenshot({ path: ROOT + 'p4shots/custom/' + sc.name + '.png' }); n++;
  console.log(sc.name);
}
console.log(`${n} shots.`, h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
