// Per-module CPU time inside step() (agent P): node tests/perf/prof.mjs [view,...]
// Wraps the update() of every module reachable from window.__tw, advances 3 s at 30 Hz per view and prints ms per step.
import { open } from '../zone/harness.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null;
const h = await open('index.html', 'play=1&hour=11');
await h.ev(() => {
  const tw = window.__tw; tw.freeze = true; tw.advance(0.5);
  const acc = window.__prof = {};
  const wrap = (name, obj, fn = 'update') => {
    if (!obj || typeof obj[fn] !== 'function') return;
    const f = obj[fn].bind(obj);
    obj[fn] = function (...a) { const t0 = performance.now(); const r = f(...a); acc[name] = (acc[name] || 0) + performance.now() - t0; return r; };
  };
  for (const k of ['world', 'ocean', 'life', 'player', 'cam', 'sky', 'weather', 'market', 'remote', 'crew', 'zones', 'reefLife', 'encounters', 'discoveries', 'boat']) wrap(k, tw[k]);
  if (tw.fishing) wrap('fishing', tw.fishing);
  wrap('world.extendView', tw.world, 'extendView');
  wrap('world.tiles', tw.world._tiles); wrap('world.islands', tw.world._islands);
  if (tw.world.reefApi) wrap('world.reef', tw.world.reefApi);
});
const VIEWS = {
  'home-helm': (tw) => { tw.player.setMode('helm'); },
  'home-dock-walk': (tw) => { const D = tw.world.dock; tw.player.setMode('walk', { x: D.x, z: D.zroot - 8, facing: Math.PI }); },
  'home-reef-dive': (tw) => { const W = tw.world; tw.player.setMode('dive', { x: W.reef.x, z: W.reef.z, y: -5, facing: 0.8 }); },
  'kelp-dive': (tw) => { tw.boat.position.set(-3928, 0, -1640); tw.player.setMode('dive', { x: -3924, z: -1640, y: -6, facing: 0.4 }); },
  'flats-dive': (tw) => { tw.boat.position.set(1912, 0, 2200); tw.player.setMode('dive', { x: 1916, z: 2200, y: -1.2, facing: 0.5 }); },
  'wreck-dive': (tw) => { tw.boat.position.set(3220, 0, -3244); tw.player.setMode('dive', { x: 3224, z: -3244, y: -14, facing: 1.6 }); },
  'mid-sea': (tw) => { tw.boat.position.set(3000, 0, 1200); tw.player.setMode('helm'); },
};
for (const [name, f] of Object.entries(VIEWS)) {
  if (only && !only.includes(name)) continue;
  const r = await h.ev(([src]) => {
    const tw = window.__tw; (0, eval)(src)(tw);
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { tw.advance(0.5); calm = tw.world.stats.tiles.queued > 0 || tw.world.stats.tiles.buildMs > 0.05 || tw.world.stats.islands.loading ? 0 : calm + 1; }
    tw.advance(1);
    for (const k in window.__prof) window.__prof[k] = 0;
    const N = 90, t0 = performance.now(); tw.advance(N / 30); const tot = (performance.now() - t0) / N;
    const per = Object.entries(window.__prof).map(([k, v]) => [k, v / N]).filter((e) => e[1] > 0.02).sort((a, b) => b[1] - a[1]);
    return { tot, per: per.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ') };
  }, [f.toString()]);
  console.log(`${name.padEnd(15)} step ${r.tot.toFixed(2)} ms: ${r.per}`);
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
