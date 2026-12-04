// Numeric checks on index-fish.html: bite tables per zone and lure, trolling tables, cast distance, cast flex,
// measured bite waits, small fish to the bag, big fish to the hold at the boat.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push('error ' + m.text()); });
await page.goto(`http://127.0.0.1:8787/index-fish.html?play=1&mode=walk&px=0.5&pz=-49.5&face=3.14&cam=3.14&tool=rod&t=5`);
await page.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
const out = await page.evaluate(async () => {
  const tw = __tw, f = tw.fishing, d = f.debug, el = tw.renderer.domElement, L = [];
  tw.freeze = true; tw.noRender = true;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  // 1. bite tables
  const depths = { reef: 8, kelp: 15, open: 50, deep: 300, wreck: 22, flats: 2.5 };
  for (const kind of Object.keys(depths)) for (const lure of ['bait', 'spoon', 'popper', 'jig', 'plug']) {
    const T = d.biteTable(kind, lure, depths[kind], {});
    const order = T.ids.map((id, i) => [id, T.w[i] / T.W]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, p]) => `${id} ${(p * 100).toFixed(0)}%`);
    L.push(`table ${kind.padEnd(5)} ${lure.padEnd(6)} mean ${Number.isFinite(T.mean) ? T.mean.toFixed(1).padStart(5) + ' s' : ' none  '}  ${order.join(', ')}`);
  }
  for (const kind of ['reef', 'open', 'deep']) for (const lure of ['plug', 'spoon', 'popper', 'bait']) for (const v of [1, 3, 6]) {
    const T = d.biteTable(kind, lure, depths[kind], { trolling: true, speed: v });
    const order = T.ids.map((id, i) => [id, T.w[i] / T.W]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, p]) => `${id} ${(p * 100).toFixed(0)}%`);
    L.push(`troll ${kind.padEnd(5)} ${lure.padEnd(6)} ${v} m/s mean ${Number.isFinite(T.mean) ? T.mean.toFixed(1).padStart(5) + ' s' : ' none  '}  ${order.join(', ')}`);
  }
  // 2. cast distance: crosshair ray math, then real casts by holding (mouse not captured)
  const o = tw.player.position.clone();
  for (const want of [3, 12, 20, 40]) {
    const dir = new o.constructor(0, -10, -want).normalize();
    const r = d.castDist({ origin: o, aimRay: { origin: new o.constructor(o.x, 10, o.z), direction: dir } });
    L.push(`castDist crosshair at ${want} m -> ${r.toFixed(1)} m (range ${d.castRange(0).toFixed(0)}..${d.castRange(1).toFixed(0)})`);
  }
  tw.cam.debug.forceFallback();
  tw.player.aim = null;
  for (const hold of [0.3, 0.6, 1.2]) {
    down(); let minB = 9, maxB = -9, maxPitchB = 0;
    for (let i = 0; i < Math.round(hold * 30); i++) { tw.advance(1 / 30); const b = d.bend; minB = Math.min(minB, b.y); maxB = Math.max(maxB, b.y); }
    const pw = d.power, aim = d.aim.d; up();
    let t = 0; while (d.state !== 'wait' && d.state !== 'idle' && t < 5) { tw.advance(1 / 30); t += 1 / 30; const b = d.bend; minB = Math.min(minB, b.y); maxB = Math.max(maxB, b.y); }
    const p = tw.player.position, b = d.bobber, landed = Math.hypot(b.x - p.x, b.z - p.z);
    L.push(`cast hold ${hold} s: power ${pw.toFixed(2)}, aimed ${aim.toFixed(1)} m, landed ${landed.toFixed(1)} m from the angler, flight ${t.toFixed(2)} s, blank flex y ${minB.toFixed(2)}..${maxB.toFixed(2)} (state ${d.state}, zone ${d.zone})`);
    tw.pressed.add('Escape'); tw.advance(1.5);
  }
  // 3. measured bite waits from the dock, per lure (bait waits for the float; lures are retrieved in pulses)
  tw.state.g.tackle = { own: ['bait', 'spoon', 'popper', 'jig', 'plug'], cur: 'bait' };
  for (const lure of ['bait', 'spoon', 'jig', 'popper']) {
    f.tackle.select(lure); tw.advance(0.2);
    const waits = [], caught = {};
    for (let n = 0; n < 6; n++) {
      down(); tw.advance(0.8); up(); let t = 0;
      while (d.rawState !== 'wait' && t < 4) { tw.advance(0.1); t += 0.1; }
      t = 0; let mode = 0;
      while (d.rawState === 'wait' && t < 60) {
        // retrieve lures slowly: hold 0.7 s, pause 0.5 s
        if (lure !== 'bait') { if (mode === 0) down(); tw.advance(0.7); up(); tw.advance(0.5); t += 1.2; mode = 0; }
        else { tw.advance(0.25); t += 0.25; }
      }
      const s = d.rawState;
      if (s === 'bite' || s === 'fight') { waits.push(t); caught[d.fish.id] = (caught[d.fish.id] || 0) + 1; }
      else waits.push(null);
      tw.pressed.add('Escape'); tw.advance(0.1); up(); tw.advance(1.5); if (d.rawState !== 'idle') { tw.pressed.add('Escape'); tw.advance(2); }
    }
    const ok = waits.filter((w) => w !== null);
    L.push(`dock ${lure.padEnd(6)} zone ${d.zone}: ${ok.length}/6 got a bite or strike, mean wait ${ok.length ? (ok.reduce((a, b) => a + b, 0) / ok.length).toFixed(1) : '-'} s, table mean ${d.table.mean.toFixed(1)} s, species ${JSON.stringify(caught)}`);
  }
  // 4. small fish to the bag (forced sardine, held in)
  f.tackle.select('bait'); tw.advance(0.2);
  d.forceSpecies = 'sardine'; d.force('fight'); let t = 0; down();
  while (d.rawState === 'fight' && t < 30) { tw.advance(1 / 30); t += 1 / 30; }
  up(); tw.advance(3);
  L.push(`sardine on the dock: ${d.lastEnd}, bag ${tw.state.g.bag.map((x) => x.name).join(', ')}, hold ${tw.state.g.hold.length}`);
  // 5. a big fish landed from the dock with the boat far away goes to the bag (no hold to put it in)
  d.forceSpecies = 'tuna'; d.forceLen = 0.8; d.force('fight'); d.fight.stam = 0.1; d.fight.x = tw.player.position.x; d.fight.z = tw.player.position.z - 2.5;
  down(); t = 0; while (d.rawState === 'fight' && t < 20) { tw.advance(1 / 30); t += 1 / 30; } up(); tw.advance(3);
  L.push(`tuna at the dock, boat ${Math.hypot(tw.boat.position.x - tw.player.position.x, tw.boat.position.z - tw.player.position.z).toFixed(0)} m away: ${d.lastEnd}, bag ${tw.state.g.bag.map((x) => x.name).join(', ')}`);
  d.forceSpecies = null; d.forceLen = undefined;
  return L;
});
for (const l of out) console.log(l);
console.log(errs.length ? errs.join('\n') : 'no console errors');
await browser.close();
