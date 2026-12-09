// Pictures of the storm dangers: node --import ./tests/zone/on-index.mjs tests/wx/storm-shots.mjs [outDir] [wall|spout|all]
// A wall of water coming at the helm (met bow-on), and a waterspout through its stages. Prints what was said.
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = (process.argv[2] || new URL('../../p3shots/storms/', import.meta.url).pathname).replace(/\/?$/, '/'), which = process.argv[3] || 'all';
mkdirSync(OUT, { recursive: true });
const T = await open('index.html', 'play=1', { width: 960, height: 540 });
const shot = async (name) => {
  await T.ev(() => { __tw.noRender = false; });
  await T.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await T.page.screenshot({ path: OUT + name + '.png', timeout: 180000 });
  await T.ev(() => { __tw.noRender = true; });
};
try {
  await T.ev(() => { const tw = __tw; tw.freeze = true; tw.noRender = true; tw.advance(2); tw.boat.position.set(600, 0, -900); tw.weather.autoRogues = false; });
  if (which !== 'spout') {
    await T.ev(() => { const tw = __tw; tw.weather.force('storm', { instant: true }); tw.advance(8);
      window.__hold = tw.weather.state.wind.dir + Math.PI; tw.boat.heading = window.__hold; tw.weather.rogue({ kind: 'wall', offset: 0, angle: 0 }); });
    for (const at of [10, 16, 22, 26, 29, 31, 34]) {
      const s = await T.ev((at) => { const tw = __tw, t0 = tw.ocean.rogue.t0; while (tw.clock.t - t0 < at) { tw.boat.heading = window.__hold; tw.advance(0.1); }
        return { msg: tw.player.message, mode: tw.player.mode, heave: +tw.boat.position.y.toFixed(2), pitch: +tw.boat.group.rotation.x.toFixed(2), speed: +tw.boat.speed.toFixed(1), hit: tw.weather.rogues.lastHit }; }, at);
      console.log('wall +' + at + ' s', JSON.stringify(s));
      await shot('wall-' + at);
    }
    await T.ev(() => { __tw.advance(25); });
  }
  if (which !== 'wall') {
    // a squall with a spout 500 m ahead, drifting across the bow; then one close by
    await T.ev(() => { const tw = __tw; tw.weather.force('squall', { instant: true }); tw.advance(4); const b = tw.boat;
      tw.weather.spouts.spawn({ x: b.position.x + Math.sin(b.heading) * 420, z: b.position.z + Math.cos(b.heading) * 420, speed: 1.5 }); });
    for (const at of [12, 30, 48, 62, 80, 120, 160]) {
      const s = await T.ev((at) => { const tw = __tw, sp = tw.weather.spouts; while (!sp.nearest || sp.nearest.age < at) { tw.boat.speed = 0; tw.advance(0.1); }
        const n = sp.nearest; return { msg: tw.player.message, age: +n.age.toFixed(0), dist: +n.dist.toFixed(0), dark: +n.dark.toFixed(2), streaks: +n.streaks.toFixed(2), ring: +n.ring.toFixed(2), grow: +n.grow.toFixed(2), power: +n.power.toFixed(2) }; }, at);
      console.log('spout age ' + at, JSON.stringify(s));
      await shot('spout-' + at);
    }
    await T.ev(() => { const tw = __tw, b = tw.boat; tw.weather.spouts.clear(); tw.advance(1);
      tw.weather.spouts.spawn({ x: b.position.x + Math.sin(b.heading) * 70, z: b.position.z + Math.cos(b.heading) * 70, speed: 0.5, age: 80 }); tw.advance(1); });
    await shot('spout-close');
  }
  console.log('errors', JSON.stringify(T.errors));
} finally { await T.close(); }
