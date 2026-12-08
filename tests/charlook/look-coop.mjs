// Co-op: each player's own look shows on the other's screen; a player without one keeps the lobby colours; a change of
// clothes reaches the other player. node --import ./tests/zone/on-index.mjs tests/charlook/look-coop.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = []; let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8842/index.html?net=local&play=1&mute=1');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.charLooks, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(40); } };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
await adv(2);
const wear = (P, L) => P.evaluate((L) => { const T = __tw, c = T.state.g.char; for (const k of ['hat', 'top', 'legs', 'feet', 'neck', 'dive']) if (L[k] !== 'none' && !c.owned.includes(L[k])) c.owned.push(L[k]); c.look = { ...T.charLooks.debug.draft, ...L }; T.charLooks.apply(); return T.charLooks.code; }, L);
const seen = (P) => P.evaluate(() => { const id = __tw.net.peers().find((q) => !q.isMe)?.peer; const e = id ? __tw.remote.debug.get(id) : null; return e && e.rig ? { shirt: e.rig.palette.shirt, build: e.rig.build, hat: e.rig.hatKind, dot: e.tag && e.tag.firstChild ? e.tag.firstChild.style.background : '' } : null; });
const ITEM = await A.evaluate(async () => { const m = await import('/looks-char.js'), c = await import('/character.js'); return { drift: m.ITEM.driftshirt.look.c.shirt, oil: m.ITEM.oilskin.look.c.shirt, islander: c.PALETTES.islander.shirt, coral: c.PALETTES.coral.shirt }; });
// nobody has a look yet: lobby colours
let s = await seen(B); ok('no look: the guest sees the host in the lobby colours', s && s.shirt === ITEM.islander, JSON.stringify(s));
// the host wears a found shirt and a rain hat
const code = await wear(A, { build: 'sturdy', top: 'driftshirt', hat: 'rainhat' });
await adv(2);
s = await seen(B); ok('the guest sees the host\'s own look', s && /^c1/.test(code) && s.shirt === ITEM.drift && s.build === 'sturdy' && s.hat === 'souwester', JSON.stringify(s));
ok('the name tag takes the shirt colour', s && /rgb\(194, 104, 92\)|#c2685c/i.test(s.dot), s && s.dot);
// the guest keeps the lobby palette (coral) as seen by the host
s = await seen(A); ok('the host sees the guest in the guest\'s lobby colours (no look made)', s && s.shirt === ITEM.coral, JSON.stringify(s));
// the host changes clothes
await wear(A, { top: 'oilskin', hat: 'none', build: 'slight' }); await adv(2);
s = await seen(B); ok('a change of clothes reaches the guest', s && s.shirt === ITEM.oil && s.build === 'slight' && s.hat === 'none', JSON.stringify(s));
// the guest makes a look too
await wear(B, { top: 'driftshirt', build: 'sturdy' }); await adv(2);
s = await seen(A); ok('and the other way round', s && s.shirt === ITEM.drift && s.build === 'sturdy', JSON.stringify(s));
ok('no console errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close(); process.exit(fails ? 1 : 0);
