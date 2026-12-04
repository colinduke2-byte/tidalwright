// Close-up screenshots for looks checks of the performance pass (agent P): node tests/perf/closeups.mjs <label>
// The market stall (merged meshes), diving in the densest home seagrass (near and far geometry, thinning) and the helm
// looking over that meadow. Saves p3shots/perf/<label>-<view>.png.
import { open, ROOT } from '../zone/harness.mjs';
const label = process.argv[2] || 'now';
const h = await open('index.html', 'play=1&hour=11');
await h.ev(() => { window.__tw.freeze = true; window.__tw.advance(0.5); });
const VIEWS = {
  stall: (tw) => { const S = tw.market.stall, f = S.front, a = Math.atan2(S.x - f.x, S.z - f.z);
    tw.player.setMode('walk', { x: f.x - Math.sin(a) * 3, z: f.z - Math.cos(a) * 3, facing: a }); tw.advance(0.5); tw.cam.reset(a); },
  'grass-dive': (tw) => { const x = 15, z = 145; tw.boat.position.set(x - 8, 0, z - 8);
    tw.player.setMode('dive', { x, z, y: tw.world.groundAt(x, z) + 1.8, facing: Math.PI }); tw.advance(0.2); tw.cam.reset(Math.PI); },
  'grass-helm': (tw) => { tw.boat.position.set(15, 0, 95); tw.boat.heading = 0; tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(1); tw.cam.reset(0); },
};
for (const [name, f] of Object.entries(VIEWS)) {
  await h.ev(([src]) => { const tw = window.__tw; (0, eval)(src)(tw); tw.cam.settle(); tw.advance(0.05); }, [f.toString()]);
  await h.page.screenshot({ path: `${ROOT}p3shots/perf/${label}-${name}.png` });
  console.log(name, await h.ev(() => { const p = window.__tw.player.position; return `${window.__tw.player.mode} ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`; }));
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
