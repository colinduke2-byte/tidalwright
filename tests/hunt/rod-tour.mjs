// Rod tour (bug hunt): cast, line, bobber, bite, fight, landing, catch card from the home dock or the boat. -> p4shots/fish/
// node --import ./tests/zone/on-index.mjs tests/hunt/rod-tour.mjs [dock|boat] [hour]
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/fish/'; mkdirSync(OUT, { recursive: true });
const where = process.argv[2] || 'dock', hour = process.argv[3] || '11';
const h = await open('index-dive.html', `play=1&hour=${hour}&mute=1&tool=rod`, { width: 800, height: 450 });
h.page.setDefaultTimeout(240000);
const shot = async (n) => { console.log('info', JSON.stringify(await h.ev(() => { const i = __tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, heap: performance.memory && Math.round(performance.memory.usedJSHeapSize / 1e6) }; }))); await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + `${where}-${hour}-${n}.png` }); console.log('shot', n, JSON.stringify(await h.ev(() => { const d = __tw.fishing.debug; return { s: d.state, T: +d.tension.toFixed(2), dist: d.fishDist, fish: d.fish, bag: __tw.state.g.bag.length }; }))); };
await h.ev(([where]) => {
  const T = __tw, p = T.player, el = T.renderer.domElement; p.tool = 'rod'; T.cam.debug.forceFallback(); T.cam.debug.forceCapture(true); T.freeze = true;
  if (where === 'dock') p.setMode('walk', { x: T.world.dock.x, z: T.world.dock.zend + 2, facing: 3.14 });
  else { T.boat.position.set(40, 0, -175); T.boat.heading = T.ocean.wind.dir + Math.PI; T.boat.speed = 0; p.setMode('helm'); T.advance(6); }
  window._b = { down() { el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); }, up() { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); },
    aim(x, z) { T.camera.updateMatrixWorld(); const v = new T.camera.position.constructor(x, 0, z).project(T.camera); window.dispatchEvent(new PointerEvent('pointermove', { clientX: (v.x + 1) / 2 * innerWidth, clientY: (1 - v.y) / 2 * innerHeight })); }, steps(n) { T.advance(n / 30); } };
  window._tgt = where === 'dock' ? [T.world.dock.x - 5, T.world.dock.zend - 16] : [T.boat.position.x + Math.sin(T.boat.heading + Math.PI / 2) * 20, T.boat.position.z + Math.cos(T.boat.heading + Math.PI / 2) * 20];
}, [where]);
const D = () => h.ev(() => { const d = __tw.fishing.debug; return { s: d.state, T: d.tension, ev: d.events.slice(-4) }; });
await h.ev(() => { _b.aim(..._tgt); _b.steps(30); }); await shot('0-ready');
await h.ev(() => { _b.aim(..._tgt); _b.down(); _b.steps(20); }); if (process.env.CHARGE) await shot('1-charge');
await h.ev(() => { _b.aim(..._tgt); _b.steps(10); _b.up(); _b.steps(8); }); await shot('2-flight');
await h.ev(() => { _b.steps(40); }); await shot('3-bobber');
let st = await D(), n = 0;
while (st.s !== 'bite' && n++ < 120) { await h.ev(() => _b.steps(15)); st = await D(); if (n === 6) await shot('3b-waiting'); }
console.log('bite?', JSON.stringify(st), 'after', n * 0.5, 's');
if (st.s === 'bite') {
  await shot('4-bite');
  await h.ev(() => { _b.steps(8); _b.down(); _b.up(); _b.steps(2); }); await shot('5-hooked');
  let t = 0, snaps = 0;
  while (t < 240 && (await D()).s === 'fight') {
    const r = await h.ev(() => { const f = __tw.fishing.debug; let held = false; for (let i = 0; i < 20; i++) { const want = f.tension < 0.62 && !f.fishRun; if (want && !held) { _b.down(); held = true; } else if (!want && held) { _b.up(); held = false; } _b.steps(1); } if (held) _b.up(); return f.phase; }); t += 20 / 30;
    if (t > 3 && snaps === 0) { snaps = 1; await shot('6-fight'); } else if (r === 'run' && snaps === 1) { snaps = 2; await shot('7-run'); }
  }
  console.log('fight ended', t.toFixed(1), JSON.stringify(await D()));
  for (const s of ['8-landing-a', '8-landing-b', '9-card', '9b-card-later']) { await h.ev((s) => _b.steps(s === '9b-card-later' ? 60 : 12), s); await shot(s); }
  console.log('bag', JSON.stringify(await h.ev(() => __tw.state.g.bag.map((f) => `${f.name} ${Math.round(f.length * 100)}cm ${f.weight.toFixed(2)}kg`))));
}
await h.close();
