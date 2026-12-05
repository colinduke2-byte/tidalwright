// Screenshots into p4shots/crew5/: a guest at each crew station of the cutter, the schooner and the three-master: the guest's own view, and a close view of
// the guest's avatar as the host sees it (camera at the avatar's side, level with the chest).
//   node --import ./tests/zone/on-index.mjs tests/crew/shots5.mjs
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const ROOT = new URL('../../', import.meta.url).pathname, OUT = ROOT + 'p4shots/crew5/';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
// A slow software-rendered frame (seconds) would make the two pages think the other has gone (net.js and net-transport.js time peers out
// on the wall clock), so both pages' clocks stand still while a picture is taken.
await ctx.addInitScript(() => { const pn = performance.now.bind(performance), dn = Date.now.bind(Date); let skew = 0, paused = null;
  performance.now = () => (paused === null ? pn() : paused) - skew; Date.now = () => Math.round(dn() - skew - (paused === null ? 0 : pn() - paused));
  window.__clock = (on) => { if (on) paused = pn(); else if (paused !== null) { skew += pn() - paused; paused = null; } }; });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(tag + ': ' + e.message));
  p.on('console', (m) => { if (m.text().startsWith('no rig')) console.log('  ' + tag + ' page: ' + m.text()); });
  await p.goto('http://127.0.0.1:8854/index.html?net=local&play=1&mute=1&hour=10', { timeout: 180000 });
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.yard, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest'), pages = [A, B];
const adv = async (s) => { for (let k = 0; k < Math.round(s * 30); k++) { for (const p of pages) await p.evaluate(() => __tw.advance(1 / 30)); await A.waitForTimeout(8); } };
const TIER = Number(process.env.TIER || 2);   // one tier per run: 1 cutter, 2 schooner, 3 three-master
await A.evaluate((t) => { __tw.state.g.money = 1e6; for (let i = 1; i <= t; i++) __tw.yard.buyTier(i); }, TIER);
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
const peerB = await B.evaluate(() => __tw.net.selfPeer);
const clock = (on) => Promise.all(pages.map((p) => p.evaluate((o) => window.__clock(o), on)));
const shot = async (p, name) => { await clock(true); await p.bringToFront(); await p.evaluate(() => new Promise((r) => { __tw.noRender = false; requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
  await p.screenshot({ path: OUT + name + '.png', timeout: 180000 }); await p.evaluate(() => { __tw.noRender = true; }); await clock(false); };
// the host's page, camera beside the guest's avatar: right/forward in boat space, chest height, looking at the avatar
const closeShot = async (name, side, view) => {
  await clock(true); await A.bringToFront();
  await A.evaluate(([peer, side, view]) => new Promise((r) => {
    const tw = __tw, b = tw.boat, h = b.heading, e = tw.crew.debug.rigs.get(peer); if (!e) { console.log('no rig for', peer, [...tw.crew.debug.rigs.keys()]); return r(); }
    const P = new b.position.constructor(); e.rig.root.getWorldPosition(P);
    const orig = tw.__origRender ??= tw.renderer.render.bind(tw.renderer); tw.noRender = false;
    tw.renderer.render = (sc, c) => { const rx = Math.cos(h), rz = -Math.sin(h), fx = Math.sin(h), fz = Math.cos(h);
      const k = view === 'a' ? [side * 3.2, -1.6, 2.2] : [-side * 1.6, 2.6, 1.7];   // a: from the outboard side and a little aft; b: from the inboard side, ahead
      c.position.set(P.x + rx * k[0] + fx * k[1], P.y + k[2], P.z + rz * k[0] + fz * k[1]); c.lookAt(P.x, P.y + 1.0, P.z); orig(sc, c); };
    requestAnimationFrame(() => requestAnimationFrame(() => r())); }), [peerB, side, view]);
  await A.screenshot({ path: OUT + name + '.png', timeout: 180000 });
  await A.evaluate(() => { __tw.noRender = true; if (__tw.__origRender) __tw.renderer.render = __tw.__origRender; });
  await clock(false);
};
for (const tier of [TIER]) {
  await A.evaluate(() => { const tw = __tw, w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; });
  await adv(4);
  for (let k = 0; k < 40 && !(await B.evaluate((t) => __tw.crew.debug.hostCv >= 2 && __tw.yard.shown.tier === t, tier)); k++) await adv(0.5);
  await adv(2);
  await A.evaluate(() => __tw.pressed.add('KeyE')); await adv(1.5);   // the host steps away from the helm so a guest can take it
  const st = await B.evaluate(() => __tw.crew.stations());
  console.log('tier', tier, 'stations', JSON.stringify(st));
  for (const id of st.filter((x) => !process.env.STN || process.env.STN.split(',').includes(x))) {
    await B.evaluate((id) => { const c = __tw.crew, s = c.debug.spotOf(id, { x: 0, z: 0, f: 0 }); c.debug.my.lx = s.x + 0.1; c.debug.my.lz = s.z; }, id);
    await adv(0.4); await B.evaluate(() => __tw.pressed.add('KeyE')); await adv(3);
    const s = await B.evaluate(() => ({ seat: __tw.crew.mySeat, mode: __tw.player.mode, lx: +__tw.crew.debug.my.lx.toFixed(2), lz: +__tw.crew.debug.my.lz.toFixed(2) }));
    console.log(' ', id, JSON.stringify(s));
    await shot(B, `t${tier}-${id}-own`);
    for (const v of ['a', 'b']) await closeShot(`t${tier}-${id}-seen-${v}`, s.lx >= 0 ? -1 : 1, v);
    await B.evaluate(() => __tw.pressed.add('KeyE')); await adv(1.5);
    console.log('   after leaving:', JSON.stringify(await B.evaluate(() => ({ mode: __tw.player.mode, seat: __tw.crew.mySeat, lx: +__tw.crew.debug.my.lx.toFixed(2), lz: +__tw.crew.debug.my.lz.toFixed(2), msg: __tw.player.message }))));
  }
}
console.log('page errors:', errs.length, errs.slice(0, 4));
await browser.close();
