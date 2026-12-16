// Cold water in the real page (Phase 13 task 1.6). One headless browser, a few minutes on software GL:
//   node --import ./tests/zone/on-index.mjs tests/cold/cold-swim.mjs
// index.html?region=test (the proving ground), its look given water at 4 degrees for this page only. A swimmer floats off the
// anchorage for 170 s, then goes down to 5 m: the meter fills on, and at about 180 s in the water the real player.js turns the
// diver for the surface with breath to spare, the plan's sentence is shown, the cold bar is on screen beside the breath bar, and
// breath and swim speed are lower. Aboard again it empties. Then the region's water is set back (no temp): a dive there moves
// nothing (player.chill stays null, the bar stays hidden). No console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const h = await open('index.html', 'region=test&hour=12&mute=1', { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'test', null, { timeout: 60000 }).catch(() => {});
await h.adv(1);

const A = await h.ev(async () => {
  const tw = window.__tw, Rg = await import('./region.js'), pkg = Rg.current();
  const plain = pkg.look;
  pkg.look = { ...plain, water: { ...(plain.water || {}), temp: 4 } };   // this page only
  window.__coldPlain = plain;
  const ap = pkg.approaches[0];
  window.__twTeleport(ap.x + 25, ap.z, 'swim'); tw.advance(0.5, 1 / 10);
  const m0 = tw.cold.meter;
  tw.advance(170, 1 / 10);
  const swim = { mode: tw.player.mode, meter: tw.cold.meter, chill: tw.player.chill && { ...tw.player.chill } };
  window.__twTeleport(ap.x + 25, ap.z, 'dive', -5); tw.advance(0.2, 1 / 10);
  const down = { mode: tw.player.mode, y: tw.player.position.y };
  let tUp = null, sec = 0;
  for (let i = 0; i < 300 && sec < 30; i++) { tw.advance(0.1, 1 / 10); sec += 0.1; if (tw.player.mode === 'swim' && tUp === null) { tUp = sec; break; } }
  const el = document.getElementById('cold'), br = document.getElementById('breath');
  const r = el && el.getBoundingClientRect(), rb = br && br.getBoundingClientRect();
  return { temp: tw.cold.temp, m0, swim, down, tUp, meter: tw.cold.meter, breath: tw.player.breath, msg: tw.player.message, chill: tw.player.chill && { ...tw.player.chill },
    bar: el ? { shown: getComputedStyle(el).display !== 'none', full: el.classList.contains('full'), x: r.left, y: r.top, w: r.width } : null,
    breathBar: rb ? { x: rb.left, y: rb.top, w: rb.width, shown: getComputedStyle(br).display !== 'none' } : null };
});
ok('the test region reads 4 degrees for this page', A.temp === 4 && A.m0 > 0 && A.m0 < 0.01, `${A.temp} ${A.m0}`);
ok('170 s swimming: the meter near 0.94, breath and swim speed lower', A.swim.mode === 'swim' && Math.abs(A.swim.meter - 170.5 / 180) < 0.02 && A.swim.chill && A.swim.chill.breath < 0.7 && A.swim.chill.swim < 0.8, JSON.stringify(A.swim));
ok('down to 5 m', A.down.mode === 'dive' && A.down.y < -4, JSON.stringify(A.down));
ok(`the diver is turned for the surface once full (up after ${A.tUp} s), with breath to spare`, A.tUp !== null && A.tUp < 20 && A.meter === 1 && A.breath > 0.2, `${A.tUp} ${A.meter} ${A.breath}`);
ok('the plan\'s sentence is shown', A.msg === 'You are too cold to stay in. Get out of the water and warm up.', A.msg);
ok('player.chill full, breath 0.6, swim 0.75', A.chill && A.chill.full && Math.abs(A.chill.breath - 0.6) < 1e-9 && Math.abs(A.chill.swim - 0.75) < 1e-9, JSON.stringify(A.chill));
ok('the cold bar is on screen, beside the breath bar, marked full', A.bar && A.bar.shown && A.bar.full && A.breathBar && Math.abs(A.bar.y - A.breathBar.y) < 12 && A.bar.x >= A.breathBar.x + A.breathBar.w && A.bar.x + A.bar.w <= 640, JSON.stringify([A.bar, A.breathBar]));

await h.page.setViewportSize({ width: 375, height: 667 });
const N = await h.ev(() => { const r = document.getElementById('cold').getBoundingClientRect(), rb = document.getElementById('breath').getBoundingClientRect(); return { x: r.left, w: r.width, bx: rb.left, bw: rb.width }; });
ok('at phone width (375 px) the bar still clears the breath bar and the screen edge', N.x >= N.bx + N.bw && N.x + N.w <= 375, JSON.stringify(N));
await h.page.setViewportSize({ width: 640, height: 360 });
const B = await h.ev(async () => {
  const tw = window.__tw, Rg = await import('./region.js');
  tw.player.setMode('helm'); tw.advance(60, 1 / 10);
  const aboard = tw.cold.meter;
  tw.advance(100, 1 / 10);
  const empty = { meter: tw.cold.meter, chill: tw.player.chill, shown: getComputedStyle(document.getElementById('cold')).display !== 'none' };
  Rg.current().look = window.__coldPlain;
  const ap = Rg.current().approaches[0];
  window.__twTeleport(ap.x + 25, ap.z, 'dive', -4); tw.advance(30, 1 / 10);
  window.__twTeleport(ap.x + 25, ap.z, 'swim'); tw.advance(60, 1 / 10);
  return { aboard, empty, plain: { temp: tw.cold.temp, meter: tw.cold.meter, chill: tw.player.chill, shown: getComputedStyle(document.getElementById('cold')).display !== 'none', save: 'cold' in tw.state.g ? tw.state.g.cold : null } };
});
ok('aboard a minute: down by 60 / 150', Math.abs(B.aboard - (1 - 60 / 150)) < 0.01, String(B.aboard));
ok('aboard long enough: empty, chill null, the bar hidden', B.empty.meter === 0 && B.empty.chill === null && !B.empty.shown, JSON.stringify(B.empty));
ok('water with no temp: a dive and a swim move nothing', B.plain.temp === null && B.plain.meter === 0 && B.plain.chill === null && !B.plain.shown, JSON.stringify(B.plain));

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 4).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
