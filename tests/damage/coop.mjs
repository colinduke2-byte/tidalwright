// Co-op: the guest sees the host's boat damage and can pump and fit a kit to it.
//   node --import ./tests/zone/on-index.mjs tests/damage/coop.mjs [port]
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8812';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + String(e.stack).slice(0, 500)));
  await p.goto(`http://127.0.0.1:${port}/index-yard.html?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.damage, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(10); } };
const rows = []; const ok = (name, pass, info = '') => rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`);
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and join', h.ok && j.ok, j.reason || ''); await adv(4);
console.log('modes', await A.evaluate(() => __tw.net.mode), await B.evaluate(() => __tw.net.mode), JSON.stringify(j));
// the host hits the reef
await A.evaluate(() => { __twTeleport(1560, -1300, 'helm', null, 0); }); await adv(2);
await A.evaluate(() => { const tw = __tw; tw.boat.position.set(1573, 0, -1300); tw.boat.heading = Math.PI / 2; tw.boat.speed = 2.0; });
for (let i = 0; i < 80; i++) { await adv(0.05, 0.05); if (await A.evaluate(() => { const tw = __tw; if (!tw.damage.lastHit) tw.boat.speed = Math.min(tw.boat.speed, 2.1); return !!tw.damage.lastHit; })) break; }
await A.evaluate(() => { __tw.state.g.dmg.boats[0].water = 40; });
await adv(3);
const a = await A.evaluate(() => ({ v: __tw.damage.view(), dec: __tw.damage.debug.decals, hud: __tw.damage.debug.hud.hidden }));
const b = await B.evaluate(() => ({ v: __tw.damage.view(), dec: __tw.damage.debug.decals, hud: __tw.damage.debug.hud.hidden, wire: __tw.net.hostPresence()?.w?.dmg }));
ok('host is damaged', a.v.hull > 0 && a.v.holes >= 1 && a.dec >= 1, a);
ok('guest sees the host\'s damage and scuffs', b.v.host && Math.abs(b.v.hull - a.v.hull) < 1.01 && b.v.holes === a.v.holes && b.dec >= 1 && !b.hud, b);
ok('wire is small', Array.isArray(b.wire) && JSON.stringify(b.wire).length < 40, JSON.stringify(b.wire));
// the guest pumps (hold Q while aboard)
await B.evaluate(() => { const tw = __tw; tw.player.setMode?.('crew'); });
const gm = await B.evaluate(() => ({ mode: __tw.player.mode, net: __tw.net.mode }));
await B.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }))); await adv(4);
await B.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }))); await adv(2);
const a2 = await A.evaluate(() => __tw.damage.view());
ok('guest pumps the host\'s bilge', gm.net === 'guest' && a2.water < a.v.water - 8, { mode: gm, before: a.v.water, after: a2.water });
// the guest fits a hull patch kit
await B.evaluate(() => { __tw.state.g.money = 500; __tw.damage.buyKit('patch', 1); __tw.player.message = ''; __tw.damage.mend('patch'); }); await adv(4);
const a3 = await A.evaluate(() => ({ v: __tw.damage.view(), msg: __tw.player.message }));
const b3 = await B.evaluate(() => ({ kits: { ...__tw.damage.kits }, v: __tw.damage.view(), own: JSON.stringify(__tw.state.g.dmg.boats) }));
ok('guest fits a patch to the host boat; the guest\'s kit is used', a3.v.hull < a.v.hull && a3.v.holes === 0 && b3.kits.patch === 0, { host: a3.v, guestKits: b3.kits });
ok('guest\'s own boat record untouched, guest sees the repair', b3.v.holes === 0 && b3.v.hull === a3.v.hull, b3);
console.log(rows.join('\n')); console.log(errs.length ? errs.slice(0, 8).join('\n') : 'no console errors');
const failed = rows.filter((r) => r.startsWith('FAIL')).length; console.log(failed ? `${failed} FAILED` : 'all passed');
await browser.close(); process.exit(failed || errs.length ? 1 : 0);
