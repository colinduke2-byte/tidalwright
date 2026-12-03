// Tidewright rod fishing end-to-end runs in index-opus-fish.html with real pointer events and a tension bot.
// node p1shots/opus-fish/e2e.mjs <scenario> [bot=good|hold|never] [species]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [scn = 'beach', botKind = 'good', force = ''] = process.argv.slice(2);
const OUT = 'p1shots/opus-fish/';
const S = {
  beach: { q: 'mode=walk&px=52.5&pz=1&face=1.57&cam=1.57&tool=rod', aim: [74, 4], power: 0.8 },
  rocks: { q: 'mode=walk&px=-12&pz=-16&face=2.88&cam=2.88&tool=rod', aim: [-7, -34], power: 0.15 },
  dock:  { q: 'mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod', aim: [2, -72], power: 0.8 },
  boat:  { q: 'x=40&z=-175&h=1.2&tool=rod', aim: null, power: 0.9 },
  inland:{ q: 'mode=walk&px=-12&pz=-16&face=0&cam=0&tool=rod', aim: [-12, 10], power: 0.6 },
}[scn];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall/.test(m.text()))) logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
await page.goto(`http://127.0.0.1:8762/index-opus-fish.html?${S.q}&t=5`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 90000 });
await page.waitForTimeout(1500);
await page.evaluate(([force]) => {
  const tw = window.__tw, el = tw.renderer.domElement;
  if (force) tw.fishing.debug.forceSpecies = force;
  tw.freeze = true;
  window.__bot = {
    down() { el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); },
    up() { window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); },
    move(x, y) { window.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true })); },
    aimAt(x, z) { const v = new tw.camera.position.constructor(x, 0, z).project(tw.camera); this.move((v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight); },
    steps(n) { tw.advance(n / 30); },
  };
  if (tw.player.mode === 'helm') { tw.boat.heading = tw.ocean.wind.dir + Math.PI; tw.advance(8); }   // head to wind: she stops, as a player would
}, [force]);
const D = () => page.evaluate(() => { const d = window.__tw.fishing.debug; return { s: d.state, zone: d.zone, surf: d.surf, T: +d.tension.toFixed(2), stam: d.stamina, d: d.fishDist, ph: d.phase, fish: d.fish, end: d.lastEnd, aim: { ...d.aim }, ev: d.events.slice(-6) }; });
const shot = (n) => page.screenshot({ path: OUT + `${scn}-${botKind}-${n}.png` });
const info = await page.evaluate(() => { const p = window.__tw.player; return { mode: p.mode, x: p.position.x.toFixed(1), y: p.position.y.toFixed(2), z: p.position.z.toFixed(1), speed: window.__tw.boat.speed }; });
console.log(scn, 'player', JSON.stringify(info));
// aim: scenario point, or 22 m off the boat's beam
const aim = S.aim ?? await page.evaluate(() => { const b = window.__tw.boat; return [b.position.x + Math.sin(b.heading + Math.PI / 2) * 22, b.position.z + Math.cos(b.heading + Math.PI / 2) * 22]; });
let landedCount = 0, result = null;
for (let attempt = 0; attempt < 6 && !result; attempt++) {
  await page.evaluate(([x, z]) => { window.__bot.aimAt(x, z); window.__bot.steps(2); window.__bot.down(); }, aim);
  await page.evaluate((p) => window.__bot.steps(Math.round(p * 1.1 * 30)), S.power);
  if (attempt === 0) { await page.waitForTimeout(100); await shot('1-charge'); }
  console.log('charge', JSON.stringify((await D()).aim));
  await page.evaluate(() => window.__bot.up());
  await page.evaluate(() => window.__bot.steps(12));
  if (attempt === 0) { await page.waitForTimeout(50); await shot('2-flight'); }
  let d = await D();
  if (d.s === 'idle') { console.log('cast refused', d.ev); await page.waitForTimeout(100); await shot('refused'); result = 'refused'; break; }
  // wait for the bite (bot reacts after 0.35 s)
  let waited = 0;
  while (d.s !== 'bite' && waited < 40 * 30) { await page.evaluate(() => window.__bot.steps(6)); waited += 6; d = await D(); if (attempt === 0 && waited === 60) await shot('3-wait'); if (d.s === 'wait' && attempt === 0 && waited % 30 === 0 && d.ev.includes('bite') === false) { const n = await page.evaluate(() => window.__tw.fishing.debug.events.slice(-1)[0]); } }
  console.log(`bite after ${(waited / 30).toFixed(1)} s`, d.zone, d.surf ? 'surf' : '', d.fish);
  if (attempt === 0) await shot('4-bite');
  await page.evaluate(() => { window.__bot.steps(10); window.__bot.down(); window.__bot.up(); window.__bot.steps(1); });
  d = await D(); console.log('after hook click', d.s, d.fish);
  if (d.s !== 'fight') { console.log('missed the hook', d.ev); continue; }
  // fight with a bot: holds when tension < 0.62 and no run arrow; 0.25 s reaction delay
  const out = await page.evaluate(async (kind) => {
    const f = window.__tw.fishing.debug, b = window.__bot, q = []; let held = false, t = 0, minT = 9, maxT = 0, snaps = [];
    while (f.state === 'fight' && t < 200) {
      const want = kind === 'hold' ? true : kind === 'never' ? false : (f.tension < 0.62 && !f.fishRun);
      q.push([t + 0.25, want]); while (q.length && q[0][0] <= t) { const w = q.shift()[1]; if (w && !held) { b.down(); held = true; } else if (!w && held) { b.up(); held = false; } }
      b.steps(1); t += 1 / 30; minT = Math.min(minT, f.tension); maxT = Math.max(maxT, f.tension);
      if (Math.abs(t - 3) < 0.017 || Math.abs(t - 9) < 0.017) snaps.push(t);
      if (snaps.length && snaps[snaps.length - 1] === t) return { pause: true, t, held };
    }
    if (held) b.up();
    return { t, minT, maxT, end: f.lastEnd, state: f.state };
  }, botKind);
  if (out.pause) {
    // screenshot mid fight, then continue
    await page.waitForTimeout(60); await shot('5-fight');
    const out2 = await page.evaluate(async ([kind, t0, held0]) => {
      const f = window.__tw.fishing.debug, b = window.__bot, q = []; let held = held0, t = t0, arrowShot = false;
      while (f.state === 'fight' && t < 200) {
        const want = kind === 'hold' ? true : kind === 'never' ? false : (f.tension < 0.62 && !f.fishRun);
        q.push([t + 0.25, want]); while (q.length && q[0][0] <= t) { const w = q.shift()[1]; if (w && !held) { b.down(); held = true; } else if (!w && held) { b.up(); held = false; } }
        b.steps(1); t += 1 / 30;
        if (!arrowShot && f.phase === 'run' && t > t0 + 1) return { pause: true, t, held };
      }
      if (held) b.up();
      return { t, end: f.lastEnd, state: f.state };
    }, [botKind, out.t, out.held]);
    if (out2.pause) {
      await page.waitForTimeout(60); await shot('6-run');
      const out3 = await page.evaluate(async ([kind, t0, held0]) => {
        const f = window.__tw.fishing.debug, b = window.__bot, q = []; let held = held0, t = t0;
        while (f.state === 'fight' && t < 200) {
          const want = kind === 'hold' ? true : kind === 'never' ? false : (f.tension < 0.62 && !f.fishRun);
          q.push([t + 0.25, want]); while (q.length && q[0][0] <= t) { const w = q.shift()[1]; if (w && !held) { b.down(); held = true; } else if (!w && held) { b.up(); held = false; } }
          b.steps(1); t += 1 / 30;
        }
        if (held) b.up();
        return { t, end: f.lastEnd, state: f.state };
      }, [botKind, out2.t, out2.held]);
      Object.assign(out, out3);
    } else Object.assign(out, out2);
  }
  console.log('fight', JSON.stringify(out));
  await page.evaluate(() => window.__bot.steps(18));
  await page.waitForTimeout(80); await shot('7-end');
  d = await D(); console.log('end', d.end, d.ev.join(' '));
  result = d.end;
}
const bag = await page.evaluate(() => window.__tw.state.g.bag.map((f) => `${f.name} ${Math.round(f.length * 100)}cm ${f.weight.toFixed(2)}kg`));
console.log('RESULT', scn, botKind, result, 'bag:', JSON.stringify(bag));
console.log(logs.join('\n') || 'no console errors');
await browser.close();
