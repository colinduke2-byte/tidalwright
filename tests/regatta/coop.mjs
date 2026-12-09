// Regatta in co-op (agent regatta): node --import ./tests/zone/on-index.mjs tests/regatta/coop.mjs
// Two pages in one browser context (?net=local): a guest's pick at the board goes to the host; the host runs the race and the
// guest sees the same course, watch, flags and next mark; at the finish the guest gets the sheet and keeps the time in their
// own save; friends' best times show on the board. Prints ok / FAIL rows and ALL PASS.
import { createRequire } from 'module';
import { readFileSync, existsSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 800, height: 450 } });
await ctx.route('http://tw.test/**', (route) => {
  const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
  if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
  route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
});
const errs = [];
let fails = 0;
const ok = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://tw.test/index.html?net=local&play=1&lag=80&jit=20', { timeout: 900000 });
  try { await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.regatta, null, { timeout: 900000 }); }
  catch (e) { console.log(`FAIL the ${tag} page never got ready: ${await p.evaluate(() => window.__tw ? 'game up, net ' + !!window.__tw.net + ', regatta ' + !!window.__tw.regatta : 'no game').catch((x) => x.message)}`); console.log(errs.join('\n')); process.exit(1); }
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.25) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(10); } };
try {
  // the host's boat waits just behind the start line off the Gullhaven harbour mouth
  const pts = await A.evaluate(async () => {
    const RG = await import('./regatta.js'), G = RG.courseGeo(RG.COURSE_BY.triangle), P = [];
    P.push([G.start.mid[0] - G.start.n[0] * 40, G.start.mid[1] - G.start.n[1] * 40], [G.start.mid[0] + G.start.n[0] * 30, G.start.mid[1] + G.start.n[1] * 30]);
    for (const M of G.marks) { const sd = M.side === 'port' ? 1 : -1, ri = [-M.ui[1] * sd, M.ui[0] * sd], ro = [-M.uo[1] * sd, M.uo[0] * sd];
      P.push([M.x + ri[0] * 30 - M.ui[0] * 15, M.z + ri[1] * 30 - M.ui[1] * 15], [M.x + M.ray[0] * 30, M.z + M.ray[1] * 30], [M.x + ro[0] * 30 + M.uo[0] * 15, M.z + ro[1] * 30 + M.uo[1] * 15]); }
    P.push([G.finish.mid[0] - G.finish.n[0] * 40, G.finish.mid[1] - G.finish.n[1] * 40]);
    return P;
  });
  await A.evaluate((p) => { __twTeleport(p[0], p[1], 'helm', null, 0); __tw.boat.position.set(p[0], 0, p[1]); }, pts[0]);
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
  const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
  ok(h.ok && j.ok, 'host and guest in one session');
  await adv(4);
  // the guest picks the Quay triangle at the board: the request reaches the host
  const gr = await B.evaluate(() => __tw.regatta.enter('triangle', { practice: true }));
  let hs = null;
  for (let i = 0; i < 20 && !hs; i++) { await adv(1); hs = await A.evaluate(() => __tw.regatta.status()); }   // up to 20 s for the request to reach the host
  await adv(2);
  ok(gr.ok && hs && hs.course === 'triangle', `the guest's pick reaches the host: "${gr.text}", host racing ${hs ? hs.course : 'nothing'}`);
  const gs = await B.evaluate(() => __tw.regatta.status());
  ok(gs && gs.course === 'triangle' && hs && Math.abs(gs.clock - hs.clock) < 3, `the guest sees the host's race (watch ${gs ? gs.clock.toFixed(1) : '?'} against ${hs ? hs.clock.toFixed(1) : '?'})`);
  ok(await B.evaluate(() => __tw.regatta.group.visible && __tw.regatta.group.getObjectByName('regatta-buoys').count >= 3), 'the guest sees the marks and the committee boat');
  // to the gun, then the host sails the lap (the guest is aboard the shared boat)
  await A.evaluate(() => { __tw.regatta.race.tr.clock = -2; });
  for (let i = 0; i < 8; i++) { await A.evaluate((p) => { __tw.boat.position.set(p[0], 0, p[1]); __tw.boat.speed = 0; }, pts[0]); await adv(0.5); }
  const g2 = await B.evaluate(() => { const s = __tw.regatta.status(), f = __tw.regatta.group.getObjectByName('regatta-flags'), m = new (__tw.scene.matrix.constructor)(); f.getMatrixAt(1, m); return { s, cls: m.elements[0] > 0.1 }; });
  ok(g2.s.phase === 'racing' && !g2.cls, `after the gun the guest's committee boat has the class flag down (phase ${g2.s.phase})`);
  await A.evaluate((pts) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 15)), hd = Math.atan2(bx - ax, bz - az);
      for (let k = 1; k <= n; k++) { __tw.boat.position.set(ax + (bx - ax) * k / n, 0, az + (bz - az) * k / n); __tw.boat.heading = hd; __tw.boat.speed = 0; __tw.advance(1 / 30); }
    }
  }, pts);
  await adv(4);   // the finish reaches the guest through the local transport's lag
  const fin = await Promise.all([A, B].map((p) => p.evaluate(() => ({ s: __tw.regatta.status(), sheet: document.querySelector('.twr-sheet')?.innerText || '', best: __tw.regatta.data().best.triangle || null }))));
  ok(fin[0].s && fin[0].s.phase === 'done' && fin[0].best, `the host finishes and keeps the time (${fin[0].best ? fin[0].best.t : '?'} s)`);
  ok(/results/i.test(fin[1].sheet) && fin[1].best && Math.abs(fin[1].best.t - fin[0].best.t) < 1.5, `the guest gets the sheet and keeps the time as crew (${fin[1].best ? fin[1].best.t : '?'} s)`);
  // friends' bests on the board
  await adv(2);
  const brd = await B.evaluate(() => { __tw.regatta.open(); const t = document.querySelector('.twr-board')?.innerText || ''; __tw.regatta.close(); return t; });
  ok(/Friends: Ana/.test(brd), 'the guest\'s board shows the host\'s best time');
  const bytes = await A.evaluate(() => JSON.stringify(__tw.net.hostPresence?.()?.w?.rg ?? null).length);
  ok(bytes < 200, `the race goes to guests in ${bytes} bytes of the host's presence`);
} finally {
  ok(errs.length === 0, errs.length ? 'console errors:\n' + errs.join('\n') : 'no console errors');
  await browser.close();
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
