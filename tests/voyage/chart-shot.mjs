// One screenshot of the world chart open (browser). node --import ./tests/zone/on-index.mjs tests/voyage/chart-shot.mjs [out-dir]
// Puts a heard-of region, a charted one and a finished leg on the chart, opens it from the map's World button and checks the page.
import { open } from '../dive/harness.mjs';
const out = process.argv[2] || '.';
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { page } = h;
try {
  await page.evaluate(() => { window.__tw.freeze = false; window.__tw.noRender = true; window.__tw.menu.act('new'); });
  await page.waitForFunction(() => !!window.__tw.charLooks?.isOpen, null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('.twk-panel [data-act="done"]')?.click());
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    const W = window.__twChart, g = window.__tw.state.g;
    W.noteRegion({ id: 'test', name: 'Test atoll sea', at: { x: 98304, z: -40960 }, half: 8000, approaches: [{ id: 'lagoon', x: 100, z: -200, name: 'The lagoon' }] }, 'heard');
    W.noteRegion({ id: 'reach', name: 'The Reach', at: { x: 40960, z: 40960 }, half: 8000 }, 'charted');
    W.beginLeg({ from: 'Driftwood Key', to: 'The Reach', day0: 3 });
    for (let i = 0; i < 90; i++) W.addPointAt(8000 + i * 480, 8000 + i * 330 - Math.sin(i / 9) * 600);
    W.endLeg({ day1: 4, hrs: 8.6, stores: { food: 1, water: 1 }, enc: ['whales'] });
  });
  ok('the World button is on the map panel', await page.evaluate(() => !!window.__tw.map.root.querySelector('.twwc-open')));
  await page.keyboard.press('KeyM'); await page.waitForTimeout(400);
  ok('the map opens', await page.evaluate(() => window.__tw.map.isOpen));
  await page.click('.twwc-open'); await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const W = window.__twChart; return { chart: W.isOpen, map: window.__tw.map.isOpen, opts: [...document.querySelectorAll('.twwc select option')].map((o) => o.textContent), plan: document.querySelector('.twwc-plan').innerText, log: document.querySelector('.twwc-log').innerText }; });
  ok('the chart is open over the map', r.chart && r.map);
  ok('the planner lists the home harbours and both far regions (home lists the islands found so far)', r.opts.length >= 3 && r.opts.some((o) => /lagoon/i.test(o)), r.opts.join(' | '));
  ok('the plan shows distance, time and stores', /Distance/.test(r.plan) && /Stores needed/.test(r.plan) && /not tracked yet/.test(r.plan), r.plan.replace(/\n/g, ' '));
  ok('the route log lists the leg', /Driftwood Key to The Reach/.test(r.log), r.log);
  await page.screenshot({ path: `${out}/world-chart.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok('Esc goes back to the map, and the pause menu stays shut', await page.evaluate(() => !window.__twChart.isOpen && window.__tw.map.isOpen && !window.__tw.menu.isOpen));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok('Esc again closes the map', await page.evaluate(() => !window.__tw.map.isOpen));
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} finally { await h.browser.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
