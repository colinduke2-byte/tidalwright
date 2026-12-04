// Events screenshots: p4shots/events/*.png. node tests/events/shots.mjs [names...]
import { open } from '../zone/harness.mjs';
const only = process.argv.slice(2);
const OUT = new URL('../../p4shots/events/', import.meta.url).pathname;
const T = await open('index-events.html', 'play=1', { width: 1100, height: 620 });
const shot = async (name) => { const t0 = Date.now(); await T.ev(() => { window.__tw.noRender = false; }); await T.ev(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await T.page.screenshot({ path: OUT + name + '.png', timeout: 120000 }); await T.ev(() => { window.__tw.noRender = true; }); console.log('shot', name, Date.now() - t0, 'ms'); };
// put the boat at (x, z) with heading h, the hour, the camera yaw and pitch
const setup = (o) => T.ev((o) => {
  const tw = window.__tw;
  tw.state.g.time = o.hour / 24 * 1200; if (o.day) tw.state.g.day = o.day;
  tw.player.setMode('helm'); tw.boat.position.set(o.x, 0, o.z); tw.boat.heading = o.h; tw.boat.speed = 0;
  tw.weather.force('calm', { instant: true });
  if (o.zoom) tw.cam.zoom = o.zoom;
  tw.cam.reset(o.yaw ?? o.h, o.pitch ?? null); tw.cam.settle();
  tw.advance(o.adv ?? 3);
  if (o.low) {   // a low look from beside the boat, as a sailor sees it: { y, dist, pitch (rad, up), yaw (look direction) }
    const L = o.low, c = tw.camera, yaw = L.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    c.position.set(o.x - fx * (L.dist ?? 10) + fz * (L.side ?? 0), L.y ?? 3.5, o.z - fz * (L.dist ?? 10) - fx * (L.side ?? 0));
    c.lookAt(c.position.x + fx * 100, c.position.y + Math.tan(L.pitch ?? 0) * 100, c.position.z + fz * 100); c.updateMatrixWorld();
    tw.events.update(0, tw.boat.position); tw.sky.update(0, tw.boat.position); tw.events.update(0, tw.boat.position);
  }
  const d = new (tw.camera.position.constructor)(); tw.camera.getWorldDirection(d);
  return { cam: [tw.camera.position.x | 0, tw.camera.position.y | 0, tw.camera.position.z | 0], dir: [+d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2)], ev: tw.events.status() };
}, o);
try {
  await T.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  const want = (n) => !only.length || only.includes(n);
  if (want('aurora')) {
    // open sea north of home, far from islands, looking north at night
    await T.ev(() => window.__tw.events.forceSky(null));
    let r = await setup({ x: -300, z: 2300, h: Math.PI, hour: 23.2, yaw: Math.PI, pitch: 0.05, adv: 1 });
    await T.ev(() => window.__tw.events.forceSky('aurora')); r = await setup({ x: -300, z: 2300, h: Math.PI * 0.8, hour: 23.2, low: { yaw: Math.PI, y: 4, dist: 14, side: 5, pitch: 0.28 } });
    console.log(JSON.stringify({ cam: r.cam, dir: r.dir, sky: r.ev.sky }));
    await shot('aurora-open-sea');
    r = await setup({ x: -300, z: 2300, h: Math.PI * 0.8, hour: 23.2, low: { yaw: Math.PI, y: 3, dist: 12, side: 4, pitch: 0.02 } });
    console.log(JSON.stringify({ dir: r.dir, sky: r.ev.sky })); await shot('aurora-reflected');
    r = await setup({ x: 60, z: -260, h: Math.PI, hour: 23.2, low: { yaw: Math.PI * 0.85, y: 4, dist: 14, pitch: 0.2 } });   // beside Driftwood Key: fainter
    console.log('near island', JSON.stringify(r.ev.sky)); await shot('aurora-near-island');
    await T.ev(() => window.__tw.events.forceSky(null));
  }
  // aim the camera from beside the boat along a world direction (dx, dy, dz)
  const aim = (d, y = 3.5, back = 12) => T.ev(([d, y, back]) => {
    const tw = window.__tw, c = tw.camera, b = tw.boat.position, L = Math.hypot(d[0], d[2]) || 1;
    c.position.set(b.x - d[0] / L * back, y, b.z - d[2] / L * back); c.lookAt(c.position.x + d[0] * 100, c.position.y + d[1] * 100, c.position.z + d[2] * 100); c.updateMatrixWorld();
    tw.sky.update(0, b); tw.events.update(0, b);
  }, [d, y, back]);
  if (want('meteors')) {
    await T.ev(() => window.__tw.events.forceSky(null));
    await setup({ x: -300, z: 2300, h: 2.4, hour: 23.9, adv: 1 });
    await T.ev(() => window.__tw.events.forceSky('meteors'));
    // the forced fireball is at 00:03 (next day): step to its middle and look at it
    const r = await T.ev(() => {
      const tw = window.__tw; tw.state.g.day += 1; tw.state.g.time = (0.05 / 24) * 1200 + 1.6; tw.advance(0.2);
      const dome = tw.scene.getObjectByName('tw-events-sky'), A = dome.material.uniforms.uFireA.value, B = dome.material.uniforms.uFireB.value;
      const m = A.clone().lerp(B, 0.45).normalize();
      return { fire: tw.events.debug.skyNow.fireAt, m: [m.x, m.y, m.z], sky: tw.events.status().sky };
    });
    console.log(JSON.stringify(r));
    await aim([r.m[0], r.m[1] * 0.8, r.m[2]], 3);
    await shot('meteor-fireball');
    // the peak of the shower at 02:00 looking toward the radiant (north-east)
    for (let k = 0; k < 6; k++) {
      await T.ev(() => { const tw = window.__tw; tw.state.g.time = 2 / 24 * 1200 + 0.9; tw.advance(0.05); });
      await aim([0.45, 0.45, -0.53], 3);
      // find a moment when a streak is up (the shader formula, checked here in js)
      const ok = await T.ev(() => { const dome = window.__tw.scene.getObjectByName('tw-events-sky'), U = dome.material.uniforms, T = U.uT.value, met = U.uMet.value;
        const h = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
        let n = 0; for (let i = 0; i < 4; i++) { const P = 6 + i * 1.9, tt = T + i * 13.1, c = Math.floor(tt / P), u = tt - c * P; if (h(c, i) <= met && u < 0.45 + 0.55 * h(c, i + 7) && u > 0.15) n++; } return n; });
      if (ok) break;
      await T.ev(() => window.__tw.advance(0.4));
    }
    await shot('meteor-night');
    await T.ev(() => window.__tw.events.forceSky(null));
  }
  if (want('eclipse')) {
    await T.ev(() => window.__tw.events.forceSky(null));
    await setup({ x: -300, z: 2300, h: 0, hour: 23.0, adv: 1 });
    await T.ev(() => window.__tw.events.forceSky('eclipse'));
    for (const [h, n] of [[23.0, 'eclipse-partial'], [24.3, 'eclipse-total']]) {
      const r = await T.ev((h) => {
        const tw = window.__tw; if (h >= 24) tw.state.g.day += 1; tw.state.g.time = (h % 24) / 24 * 1200; tw.advance(0.3);
        const m = tw.scene.getObjectByName('tw-events-sky').material.uniforms.uMoonDir.value;
        return { moon: [m.x, m.y, m.z], sky: tw.events.status().sky };
      }, h);
      await aim([r.moon[0], r.moon[1] * 0.75, r.moon[2]], 3, 10);
      console.log(n, JSON.stringify(r)); await shot(n);
    }
    await T.ev(() => window.__tw.events.forceSky(null));
  }
  if (want('tuna')) {
    await T.ev(() => { const tw = window.__tw; tw.events.forceSky(null); tw.events.force(null); tw.state.g.day = 2; });
    await setup({ x: 950, z: -700 + 110, h: Math.PI, hour: 8.2, adv: 1 });
    await T.ev(() => window.__tw.events.force('tunarun', { spot: 'the-seam', x: 950, z: -700 }));
    const r = await setup({ x: 950, z: -700 + 70, h: Math.PI, hour: 8.2, adv: 4 });
    await aim([0, 0.06, -1], 4, 8);
    console.log('tuna', JSON.stringify(r.ev.active), r.ev.draws); await shot('tuna-run');
  }
  if (want('squid')) {
    await T.ev(() => { window.__tw.events.forceSky(null); window.__tw.events.force(null); });
    await setup({ x: 1666, z: -1021, h: 0.6, hour: 22, adv: 1 });
    await T.ev(() => { window.__tw.events.force('squidnight', { spot: 'palm-pass' }); });
    let r = await setup({ x: 1666, z: -1021, h: 0.6, hour: 22, adv: 1 });
    r = await T.ev(() => { const tw = window.__tw; tw.player.setMode('swim', { x: 1666 + 3, z: -1021 + 2 }); tw.advance(8); return { ev: tw.events.status(), spd: tw.boat.speed }; });
    await T.ev(() => { const tw = window.__tw, c = tw.camera, b = tw.boat.position, h = tw.boat.heading;
      const sx = b.x - Math.sin(h) * 2.5, sz = b.z - Math.cos(h) * 2.5;
      c.position.set(sx - Math.sin(h) * 7 + Math.cos(h) * 4, 4.5, sz - Math.cos(h) * 7 - Math.sin(h) * 4); c.lookAt(sx, -1.5, sz); c.updateMatrixWorld(); tw.events.update(0, b); });
    console.log('squid', JSON.stringify(r.ev.active), r.ev.squidLight, r.ev.draws); await shot('squid-night');
  }
  if (want('log')) {
    await T.ev(() => { window.__tw.events.forceSky(null); window.__tw.events.force(null); });
    await T.ev(() => window.__tw.events.force('mahilog', { spot: 'golden-line', x: 3200, z: 1100 }));
    const r = await setup({ x: 3200 - 14, z: 1100 - 14, h: 0.8, hour: 10, yaw: 0.8 + Math.PI, pitch: 0.3, adv: 2 });
    console.log('log', JSON.stringify(r.ev.active)); await shot('mahi-log');
  }
  if (want('redtide')) {
    await T.ev(() => { window.__tw.events.forceSky(null); window.__tw.events.force(null); });
    await T.ev(() => window.__tw.events.force('redtide', { spot: 'vent-reef' }));
    const r = await setup({ x: -2460, z: 1700, h: 2, hour: 11, adv: 3 });
    console.log('redtide', JSON.stringify(r.ev.active)); await shot('red-tide');
    await T.ev(() => window.__tw.events.force(null));
  }
  console.log(T.errors.length ? 'ERRORS\n' + T.errors.join('\n') : 'no console errors');
} finally { await T.close(); }
