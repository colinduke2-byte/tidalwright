// Pictures of the storm dangers: node --import ./tests/zone/on-index.mjs tests/wx/storm-shots.mjs [outDir] [wall|spout|all|<one spout shot's name>]
// A wall of water coming at the helm (met bow-on), and a waterspout through its stages. Prints what was said.
// The HUD is hidden so that nothing covers the horizon (HUD=1 keeps it).
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = (process.argv[2] || new URL('../../p3shots/storms/', import.meta.url).pathname).replace(/\/?$/, '/'), which = process.argv[3] || 'all';
mkdirSync(OUT, { recursive: true });
const T = await open('index.html', 'play=1', { width: 960, height: 540 });
if (!process.env.HUD) await T.page.addStyleTag({ content: 'body > div, body > section, body > aside { visibility: hidden !important; }' });   // HUD=1 keeps the HUD in the pictures
const shot = async (name) => {
  await T.ev(() => { __tw.noRender = false; });
  await T.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  await T.page.screenshot({ path: OUT + name + '.png', timeout: 180000 });
  await T.ev(() => { __tw.noRender = true; });
};
try {
  await T.ev(() => { const tw = __tw; tw.freeze = true; tw.noRender = true; tw.advance(2); });
  await T.ev(async () => { const tw = __tw, { islandNear } = await import('./atlas.js'); let spot = null;
    for (let a = 0; a < 6.28 && !spot; a += 0.3) for (const r of [1500, 2500, 3500]) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (islandNear(x, z).dist > 1000 && tw.world.groundAt(x, z) < -30) { spot = [x, z]; break; } }
    window.__spot = spot; return spot; });
  await T.ev(() => { const tw = __tw; tw.boat.position.set(window.__spot[0], 0, window.__spot[1]); tw.weather.autoRogues = false; });
  if (which === 'all' || which === 'wall') {
    await T.ev(() => { const tw = __tw; tw.weather.force('storm', { instant: true }); tw.advance(6);
      window.__hold = tw.weather.state.wind.dir + Math.PI; for (let i = 0; i < 60; i++) { tw.boat.heading = window.__hold; tw.boat.speed = 3; tw.advance(0.1); }
      tw.weather.rogue({ kind: 'wall', offset: 0, angle: 0 }); });
    for (const at of [14, 20, 24, 27, 29, 30.5, 33]) {
      const s = await T.ev((at) => { const tw = __tw, t0 = tw.ocean.rogue.t0; while (tw.clock.t - t0 < at) { tw.boat.heading = window.__hold; tw.boat.speed = 3; tw.advance(0.1); }
        return { msg: tw.player.message, mode: tw.player.mode, heave: +tw.boat.position.y.toFixed(2), pitch: +tw.boat.group.rotation.x.toFixed(2), speed: +tw.boat.speed.toFixed(1), hit: tw.weather.rogues.lastHit }; }, at);
      console.log('wall +' + at + ' s', JSON.stringify(s));
      await shot('wall-' + at);
    }
    await T.ev(() => { __tw.advance(25); });
  }
  if (which !== 'wall') {
    // a squall, and a spout ahead of the boat at each stage: [name, age s, metres ahead]
    await T.ev(() => { const tw = __tw; tw.weather.force('squall', { instant: true }); tw.advance(4); });
    for (const [name, age, ahead] of [['spot-streaks', 30, 140], ['ring', 48, 220], ['funnel-coming-down', 62, 320], ['far', 100, 800], ['near', 100, 110]]) {
      if (which !== 'all' && which !== 'spout' && which !== name) continue;
      const s = await T.ev(([age, ahead]) => { const tw = __tw, b = tw.boat, sp = tw.weather.spouts; sp.clear(); tw.advance(0.2); b.speed = 0;
        sp.spawn({ x: b.position.x + Math.sin(b.heading) * ahead, z: b.position.z + Math.cos(b.heading) * ahead, speed: 0, age }); tw.advance(1.5);
        const n = sp.nearest; return { msg: tw.player.message, age: +n.age.toFixed(0), dist: +n.dist.toFixed(0), dark: +n.dark.toFixed(2), streaks: +n.streaks.toFixed(2), ring: +n.ring.toFixed(2), grow: +n.grow.toFixed(2), power: +n.power.toFixed(2) }; }, [age, ahead]);
      console.log('spout ' + name, JSON.stringify(s));
      await shot('spout-' + name);
    }
  }
  console.log('errors', JSON.stringify(T.errors));
} finally { await T.close(); }
