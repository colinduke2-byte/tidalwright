// Co-op: a guest sees the host's boat tier, upgrades and flare. node tests/yard/coop.mjs <port> [page]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8811', pageName = process.argv[3] || 'index-yard.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + String(e.stack).slice(0, 500)));
  await p.goto(`http://127.0.0.1:${port}/${pageName}?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.yard, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`);
await A.evaluate(() => { __tw.state.g.money = 1e5; __tw.yard.buyTier(1); __tw.yard.buyTier(2); __tw.yard.buyUp('signal'); __tw.yard.buyUp('lights'); __tw.yard.setLook('hull', 1); __tw.yard.rename('Kittiwake'); });
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and join', h.ok && j.ok, j.reason || '');
await adv(4);
const S = (p) => p.evaluate(() => ({ mode: __tw.net.mode, pm: __tw.player.mode, seat: __tw.crew.mySeat, shown: __tw.yard.shown.tier, mine: __tw.yard.record.tier, hull: __tw.boat.tune.hull, plan: !!__tw.yard.plan, up: __tw.yard.shown.up, look: __tw.yard.shown.look, name: __tw.yard.shown.name, hold: __tw.state.stat('holdKg'),
  tris: __tw.boat.triangles.near, pos: [+__tw.boat.position.x.toFixed(1), +__tw.boat.position.z.toFixed(1)], heading: +__tw.boat.heading.toFixed(2), wire: __tw.net.hostPresence()?.w?.yard }));
const a = await S(A), b = await S(B);
ok('host sails her schooner', a.shown === 2 && a.plan, a);
ok('guest sees the host\'s schooner, upgrades, paint and name', b.shown === 2 && b.up.signal === 1 && b.up.lights === 1 && b.look.hull === 1 && b.name === 'Kittiwake' && b.tris === a.tris, b);
ok('guest keeps their own boat and hold', b.mine === 0 && b.hold === 120, `mine ${b.mine}, hold ${b.hold}`);
ok('wire string is compact', typeof b.wire === 'string' && b.wire.length <= 64, `"${b.wire}" (${(b.wire || '').length} chars)`);
// sail for a while with the host steering: the guest's copy follows
await A.evaluate(() => __tw.keys.add('KeyA')); await adv(4); await A.evaluate(() => __tw.keys.delete('KeyA')); await adv(3);
const a2 = await S(A), b2 = await S(B);
ok('guest\'s copy of the boat follows the host', Math.hypot(a2.pos[0] - b2.pos[0], a2.pos[1] - b2.pos[1]) < 3 && Math.abs(a2.heading - b2.heading) < 0.15, { host: [a2.pos, a2.heading], guest: [b2.pos, b2.heading] });
// flare
await A.evaluate(() => __tw.yard.fireSignal()); await adv(1.5);
const fl = await B.evaluate(() => __tw.yard.debug.flares.filter((f) => f.t > 0).length);
ok('guest sees the host\'s flare', fl === 1, `flares in the guest's sky: ${fl}`);
// guest cannot buy for the host's boat
const gb = await B.evaluate(() => { __tw.state.g.money = 1e5; return __tw.yard.buyUp('keel'); });
ok('guest cannot refit while crewing', !gb.ok, gb.reason);
// host changes boat mid-session
const far = await A.evaluate(() => __tw.yard.buyTier(3));
ok('host cannot buy a boat away from the dock', !far.ok, far.reason);
await A.evaluate(() => { const d = __tw.world.dock; __tw.boat.position.set(d.x + 4, 0, d.zend - 2); __tw.boat.speed = 0; }); await adv(0.5);
const near = await A.evaluate(() => __tw.yard.buyTier(3)); ok('host buys the three-master at the dock', near.ok, near.text || near.reason); await adv(3);
const b3 = await S(B);
ok('guest sees the new boat when the host changes it', b3.shown === 3, `shown ${b3.shown}`);
// host leaves: guest is back on their own sloop
await A.evaluate(() => __tw.net.leave()); await adv(3);
const b4 = await S(B);
ok('after the host leaves the guest has their own sloop again', b4.shown === 0 && b4.hull === 1 && !b4.plan, b4);
for (const r of rows) console.log(r.slice(0, 520));
console.log(errs.length ? 'ERRORS\n' + errs.slice(0, 12).join('\n') : 'no console errors');
await browser.close();
