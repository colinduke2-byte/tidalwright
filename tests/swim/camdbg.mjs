// debug: where the swimmer is on screen through a duck-dive and an ascent. node tests/swim/camdbg.mjs
import { open, ROOT } from './harness.mjs';
import { readFileSync } from 'fs';
const override = {};
if (process.env.BEFORE_DIR) for (const f of ['player.js', 'character.js', 'camera.js', 'remote-players.js']) override[f] = readFileSync(process.env.BEFORE_DIR + '/' + f);
const h = await open('index.html', 'play=1&hour=11&mute=1', { override });
await h.page.addScriptTag({ path: ROOT + 'tests/swim/lib.js' });
await h.ev(() => { __tw.noRender = true; __tw.freeze = true; });
const out = await h.ev(() => {
  const { place, keys, step, deep } = SW, D = deep(12), T = __tw, P = T.player, res = {};
  const v = P.position.clone();
  const rec = (n) => { const a = []; for (let i = 0; i < n; i++) { T.advance(1 / 60, 1 / 60); if (i % 6 === 5) { v.copy(P.position); v.project(T.camera); const c = T.camera.position; a.push([+v.x.toFixed(2), +v.y.toFixed(2), +(P.position.y).toFixed(1), +(c.y - T.ocean.heightAt(c.x, c.z, T.clock.t)).toFixed(2), +T.cam.diveBlend.toFixed(2)].join('/')); } } return a.join('  '); };
  for (const pitch of [0.3, 0.1]) {
    place('swim', D.x, D.z, null, 0, pitch); keys(['KeyW']); step(180); keys(['KeyW', 'KeyC']); res['duck moving, pitch ' + pitch] = rec(150);
    place('swim', D.x, D.z, null, 0, pitch); step(120); keys(['KeyC']); res['duck rest, pitch ' + pitch] = rec(150); keys(['Space']); res['then Space, pitch ' + pitch] = rec(240);
  }
  keys(); return res;
});
for (const k in out) console.log(k + '\n  ' + out[k]);
await h.close();
