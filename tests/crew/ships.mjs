// Co-op on the square-riggers (the brigantine and the four-masted barque): the guest sees every sail group's sheet and reef as the
// host has them, and is offered (and can work) a station at every mast, the barque's fore ('m3') included.
// Real net.js over the local fake room. One browser, two pages.
//   node --import ./tests/zone/on-index.mjs tests/crew/ships.mjs
// Prints PASS/FAIL lines; exits 1 on any FAIL.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const PORT = 8855;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = []; let fails = 0;
const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); if (!c) fails++; };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${PORT}/index.html?net=local&play=1&mute=1`, { timeout: 180000 });
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.yard, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; __tw.cam.debug.forceFallback?.(); });
  return p;
};
const H = 1 / 30;
const A = await open('host'), B = await open('guest'), pages = [A, B];
const adv = async (s) => { const n = Math.round(s / H); for (let k = 0; k < n; k++) { for (const p of pages) await p.evaluate((x) => __tw.advance(x), H); await A.waitForTimeout(8); } };
const ev = (p, fn, a) => p.evaluate(fn, a);
const press = (p, k) => p.evaluate((k) => __tw.pressed.add(k), k);
const hold = (p, k) => p.evaluate((k) => __tw.keys.add(k), k);
const lift = (p, k) => p.evaluate((k) => __tw.keys.delete(k), k);
const S = (p) => ev(p, () => ({ mode: __tw.player.mode, seat: __tw.crew.mySeat, prompt: __tw.player.prompt, msg: __tw.player.message, seats: Object.fromEntries(Object.entries(__tw.crew.seats).filter(([, v]) => v)), st: __tw.crew.stations() }));
const put = (p, id) => ev(p, (id) => { const c = __tw.crew, s = c.debug.spotOf(id, { x: 0, z: 0, f: 0 }); c.debug.my.lx = s.x + 0.1; c.debug.my.lz = s.z; }, id);
const groups = (p) => ev(p, () => __tw.boat.plan ? __tw.boat.plan.groups.map((g) => ({ id: g.id, off: +g.off.toFixed(3), reef: g.reef })) : null);

await ev(A, () => { __tw.state.g.money = 1e8; const p = __tw.boat.position; window.__dock = { x: p.x, z: p.z, h: __tw.boat.heading }; });   // (the shipwright works at the dock: boats change there)
const h = await ev(A, () => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await ev(B, (c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and join', h.ok && j.ok, j.reason || '');
await adv(3);
const peerB = await ev(B, () => __tw.net.selfPeer);

for (const [ship, want] of [['brig', ['helm', 'sails', 'm1', 'head', 'look', 'rod']], ['barque', ['helm', 'sails', 'm1', 'm2', 'm3', 'head', 'look', 'rod']]]) {
  // the host leaves any station first (a boat change with someone at a sheet), then buys and sails her
  for (const p of pages) { const s = await S(p); if (s.seat && !s.seat.startsWith('deck')) { await press(p, 'KeyE'); await adv(1.2); } }
  const tier = await ev(A, async (id) => { const Y = await import('/shipyard.js'); const t = Y.tierOf(id); const tw = __tw, D = window.__dock; tw.boat.position.set(D.x, 0, D.z); tw.boat.heading = D.h; tw.boat.speed = 0; const r = __tw.yard.buyTier(t); const w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; return r.ok ? t : -1 - (console.warn('buy ' + id + ': ' + r.reason) && 0); }, ship);
  ok(`${ship}: the host sails her`, tier >= 0, tier);
  for (let k = 0; k < 40 && !(await ev(B, (t) => __tw.yard.shown.tier === t && __tw.crew.debug.hostCv >= 2 && !!__tw.boat.plan, tier)); k++) await adv(0.5);
  await adv(1);
  let b = await S(B);
  ok(`${ship}: the guest sees her stations ${want.join(', ')}`, JSON.stringify(b.st) === JSON.stringify(want), b.st);
  // the host sets every group's sheet and reef apart (as a crew at each mast would); the guest draws them the same
  await ev(A, () => { const G = __tw.boat.plan.groups; G.forEach((g, i) => { g.reef = (i + 1) % 4; g.off = -0.25 + 0.15 * i; }); __tw.boat.plan.hands = G.map(() => true); });
  await adv(1.5);
  const gh = await groups(A), gg = await groups(B);
  ok(`${ship}: every sail group's sheet and reef on the guest as on the host (${gh.map((g) => g.id + ' reef ' + g.reef).join(', ')})`, gh.length === want.length - 4 && gg.length === gh.length && gh.every((g, i) => g.reef === gg[i].reef && Math.abs(g.off - gg[i].off) < 0.02 && g.id === gg[i].id), { host: gh, guest: gg });
  await ev(A, () => { __tw.boat.plan.hands = null; });
  // the station at the forward mast: taken, worked and reefed by the guest
  const fore = want.filter((s) => /^m\d$/.test(s)).pop(), gi = want.indexOf(fore) - 2;
  const name = await ev(A, (i) => __tw.boat.plan.groups[i].name.toLowerCase(), gi);
  await put(B, fore); await adv(0.4); b = await S(B);
  ok(`${ship}: the guest beside the ${name} mast is offered its sheet`, b.prompt === `E trim the ${name}`, b.prompt);
  await press(B, 'KeyE'); await adv(1.5);
  const a = await S(A); b = await S(B);
  ok(`${ship}: the guest takes the ${name} (${fore}): the host has them there`, a.seats[fore] === peerB && b.seat === fore && b.mode === 'helm', { a: a.seats, b: { seat: b.seat, mode: b.mode, msg: b.msg } });
  const spot = await ev(B, ([id, i]) => { const s = __tw.crew.debug.spotOf(id, { x: 0, z: 0, f: 0 }); return { z: s.z, x: s.x }; }, [fore, gi]);
  const off0 = await ev(A, (i) => __tw.boat.plan.groups[i].off, gi);
  await hold(B, 'KeyW'); await adv(1.5); await lift(B, 'KeyW'); await adv(1.5);
  const off1 = await ev(A, (i) => __tw.boat.plan.groups[i].off, gi), offB = await ev(B, (i) => __tw.boat.plan.groups[i].off, gi);
  ok(`${ship}: the guest's W hauls the host's ${name} sheet in, and the guest sees it`, off1 < off0 - 0.2 && Math.abs(offB - off1) < 0.02, { off0, off1, offB, spot });
  const r0 = await ev(A, (i) => __tw.boat.plan.groups[i].reef, gi);
  await press(B, 'KeyR'); await adv(1.5);
  const r1 = await ev(A, (i) => __tw.boat.plan.groups[i].reef, gi), rB = await ev(B, (i) => __tw.boat.plan.groups[i].reef, gi);
  ok(`${ship}: the guest's R reefs the ${name} on the host, and the guest sees it`, r1 === (r0 + 1) % 4 && rB === r1, { r0, r1, rB, msg: (await S(B)).msg });
}
const maxBytes = await ev(A, () => __tw.net.stats.maxBytes);
ok(`presence under 3 KiB (largest the host sent: ${maxBytes} bytes)`, maxBytes < 3072, maxBytes);
ok('no console errors', errs.length === 0, errs.slice(0, 4).join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close(); process.exit(fails ? 1 : 0);
