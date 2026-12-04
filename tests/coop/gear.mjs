// Co-op: a friend's gear is what they really hold (pole spear, sling, band gun, pneumatic gun) and their head lamp shows
// when it is on; presence from an old client (no gear fields) still works.
// node --import ./tests/zone/on-index.mjs tests/coop/gear.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = 8841;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = []; let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&mute=1`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(40); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
await adv(2);
// the host dives with a gun; the guest looks at what it sees
const guestSees = () => B.evaluate(() => { const id = __tw.net.peers().find((q) => !q.isMe)?.peer; const e = id ? __tw.remote.debug.get(id) : null; return e ? { gear: e.gear, hl: e.hl, gun: !!(e.gun && e.gun.visible), lamp: !!(e.lamp && e.lamp.visible), glow: !!(e.lampGlow && e.lampGlow.visible), spear: !!(e.spearMesh && e.spearMesh.visible), mode: e.mode } : null; });
const setHost = (up, on) => A.evaluate(([up, on]) => { const T = __tw; T.state.g.upgrades.spear = up; T.state.g.upgrades.diveLight = 1; T.player.tool = 'spear'; __twTeleport(-200, -300, 'dive', -4, 0, 0.3); if (T.dive.light.on !== on) T.dive.light.toggle(); }, [up, on]);
for (const [name, up, gi, gun] of [['pole spear', 0, 0, false], ['sling', 1, 1, false], ['band gun', 2, 2, true], ['pneumatic gun', 3, 3, true]]) {
  await setHost(up, false); await adv(4);
  const s = await guestSees(); if (process.env.DBG) console.log(JSON.stringify(await B.evaluate(() => __tw.net.peers().map((q) => ({ isMe: q.isMe, m: q.p?.pl?.m, a: q.p?.pl?.a, ps: q.p?.sent, qs: q.sent, now: Math.round(performance.timeOrigin + performance.now()), d: (() => { const e = __tw.remote.debug.get(q.peer); return e && { n: e.samples, delay: e.delay, off: e.off, rt: e.rt, alpha: e.alpha, hidden: e.hidden, mode: e.mode, y: e.y }; })() })))), JSON.stringify(await A.evaluate(() => ({ m: __tw.player.mode, paused: __tw.state.paused }))));
  ok(`${name}: the guest sees gear ${gi}, ${gun ? 'a gun in the hand' : 'the shaft only'}`, s && s.gear === gi && s.gun === gun && s.spear, JSON.stringify(s));
}
await setHost(2, false); await adv(4);
let s = await guestSees(); ok('lamp owned but off: the guest sees the lamp, not lit', s.hl === 1 && s.lamp && !s.glow, JSON.stringify(s));
await setHost(2, true); await adv(4);
s = await guestSees(); ok('lamp on: the guest sees it lit', s.hl === 2 && s.lamp && s.glow, JSON.stringify(s));
// wire: compact, only non-default fields
const wire = await A.evaluate(async () => { const m = await import('/remote-players.js'); const o = m.localAvatarState(__tw.player, __tw.fishing, null); return JSON.stringify(o.a); });
ok('presence carries g and hl, small', /"g":2/.test(wire) && /"hl":2/.test(wire) && wire.length < 120, wire);
// an old client: presence without the new fields: shows a pole spear and no lamp, no errors
await setHost(0, false); await A.evaluate(() => { __tw.state.g.upgrades.diveLight = 0; }); await adv(4);
s = await guestSees(); ok('no gear fields (old client or pole spear, no lamp): pole spear, no lamp', s.gear === 0 && !s.gun && s.hl === 0 && !s.lamp, JSON.stringify(s));
await setHost(2, true); await adv(4);
await B.evaluate(() => { const T = __tw, id = T.net.peers().find((q) => !q.isMe).peer, e = T.remote.debug.get(id), c = T.camera, V = c.position.constructor; const h = e.rig.head.getWorldPosition(new V()); const a = e.f + 0.9; c.position.set(h.x + Math.sin(a) * 2.2, h.y + 0.4, h.z + Math.cos(a) * 2.2); c.lookAt(h.x, h.y - 0.3, h.z); c.updateMatrixWorld(); T.noRender = false; });
await B.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await B.screenshot({ path: new URL('../../p4shots/divelight/coop-gun-lamp.png', import.meta.url).pathname }); await B.evaluate(() => { __tw.noRender = true; });
ok('no console errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close(); process.exit(fails ? 1 : 0);
