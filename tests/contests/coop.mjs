// Co-op contests (agent contests, Phase 8): two pages over the local transport. The host calls a biggest-fish contest; the guest
// sees it and both catch; the board is the same on both pages and the result and prize come once; a guest cannot start one;
// a most-kinds contest; a race to a spot (the guest gets there first); the host stops a contest; the host leaves mid-contest.
//   node --import ./tests/zone/on-index.mjs tests/contests/coop.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8740/index.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.coophome && window.__tw.contests && window.__tw.state, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; localStorage.removeItem('tidewright.save.v1'); });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const fish = (sp, name, kg) => ({ speciesId: sp, name, length: 0.3, weight: kg, method: 'rod' });
const catchOn = (p, f) => p.evaluate((f) => __tw.state.addCatch(f, { nearBoat: true }), f);
const cur = (p) => p.evaluate(() => { const c = __tw.contests.current(); return c && { id: c.id, kind: c.kind, over: c.over, left: c.left, board: __tw.contests.board().map((r) => `${r.name}:${r.rank}:${r.score.a}:${r.score.b}:${r.score.t}`) }; });
const money = (p) => p.evaluate(() => __tw.state.g.money);
const toasts = (p) => p.evaluate(() => __tw.journal.pendingToasts().join(' | ') + ' | ' + (__tw.player.message || ''));

await A.evaluate(() => { __tw.state.g.money = 1000; __tw.state.g.time = 10 / 24 * 1200; });
await B.evaluate(() => { __tw.state.g.money = 1000; });
// solo: the panel and the rules refuse politely
const solo = await A.evaluate(() => __tw.contests.start('biggest'));
ok('alone, a contest cannot start and the reason is plain', !solo.ok && /game with friends/.test(solo.reason), solo.reason);
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, j.reason || '');
await adv(3);
for (let k = 0; k < 40 && !(await B.evaluate(() => __tw.net.mode === 'guest' && __tw.contests.standing().length === 2)); k++) await adv(0.5);

// ── 1. the catch board shows both players' best fish before any contest
await catchOn(A, fish('sardine', 'Sardine', 0.1)); await catchOn(B, fish('bluestripesnapper', 'Bluestripe snapper', 1.2));
await adv(2);
const sa = await A.evaluate(() => __tw.contests.standing().map((r) => `${r.name}:${r.best}:${r.n}`).join()), sb = await B.evaluate(() => __tw.contests.standing().map((r) => `${r.name}:${r.best}:${r.n}`).join());
ok('both pages show the same standing catch board, biggest fish first', sa === 'Ben:1200:1,Ana:100:1' && sb === sa, sa + ' / ' + sb);

// ── 2. a guest cannot call a contest; the host calls the biggest fish
const gs = await B.evaluate(() => __tw.contests.start('biggest'));
ok('guest: cannot start a contest, and is told why', !gs.ok && /Only the host/.test(gs.reason), gs.reason);
const hs = await A.evaluate(() => __tw.contests.start('biggest', { minutes: 1 }));
await adv(2);
let ca = await cur(A), cb = await cur(B);
ok('host: the contest started with a clock', hs.ok && ca && ca.kind === 'biggest' && !ca.over && ca.left > 50 && ca.left <= 60, JSON.stringify(hs));
ok('guest: sees the same contest on the same clock', cb && cb.id === ca.id && Math.abs(cb.left - ca.left) <= 3, JSON.stringify([ca && ca.left, cb && cb.left]));
ok('guest: is told it started', /Biggest fish has started/.test(await toasts(B)), (await toasts(B)).slice(-120));
const again = await A.evaluate(() => __tw.contests.start('species'));
ok('host: a second contest cannot start while one runs', !again.ok && /already running/.test(again.reason), again.reason);
ok('the strip names the contest and the clock', /Biggest fish: 0:\d\d/.test(await A.evaluate(() => __tw.contests.stripText())), await A.evaluate(() => __tw.contests.stripText()));

// ── 3. both catch: the earlier sardine and snapper do not count; only fish caught during the contest
await catchOn(A, fish('mahi', 'Mahi-mahi', 4.2)); await catchOn(B, fish('tuna', 'Yellowfin tuna', 3.1)); await catchOn(B, fish('sardine', 'Sardine', 0.1));
await B.evaluate(() => __tw.state.addLoot({ speciesId: 'idol', name: 'Old idol', length: 0.1, weight: 9, loot: true }));
await adv(3);
ca = await cur(A); cb = await cur(B);
ok('host: Ana leads with 4.2 kg, Ben second with 3.1 kg', ca && ca.board[0] === 'Ana:1:4200:1:0' && ca.board[1].startsWith('Ben:2:3100'), JSON.stringify(ca && ca.board));
ok('both pages show the same board', cb && cb.board.join() === ca.board.join(), JSON.stringify([ca.board, cb.board]));
const m0 = [await money(A), await money(B)];
await adv(62);
ca = await cur(A); cb = await cur(B);
ok('time is up: it is over on both pages', ca && ca.over && cb && cb.over, JSON.stringify([ca && ca.over, cb && cb.over]));
const m1 = [await money(A), await money(B)];
ok('first place is paid 120 coins and second 50, each by their own game', m1[0] - m0[0] === 120 && m1[1] - m0[1] === 50, JSON.stringify([m0, m1]));
ok('the result is told: the winner by name', /Biggest fish is over\. You win with 4\.2 kg/.test(await toasts(A)) && /Biggest fish is over\. Ana wins with 4\.2 kg/.test(await toasts(B)), (await toasts(B)).slice(-150));
await adv(5);
const m2 = [await money(A), await money(B)];
ok('nobody is paid twice', m2[0] === m1[0] && m2[1] === m1[1]);
ok('the win is on the winner\'s record', (await A.evaluate(() => __tw.contests.saved().wins)) === 1 && (await B.evaluate(() => __tw.contests.saved().wins)) === 0);
await adv(22);
ok('the result is cleared from the book after a while', (await cur(A)) === null && (await cur(B)) === null);

// ── 4. most kinds of fish: the guest wins with more kinds even with the smaller fish
await A.evaluate(() => __tw.contests.start('species', { minutes: 1 })); await adv(2);
await catchOn(A, fish('mahi', 'Mahi-mahi', 6)); await catchOn(A, fish('mahi', 'Mahi-mahi', 5));
for (const sp of ['sardine', 'tuna', 'bluestripesnapper']) await catchOn(B, fish(sp, sp, 0.2));
await adv(3);
ca = await cur(A);
ok('most kinds: Ben has three kinds, Ana one, and Ben leads', ca && ca.board[0].startsWith('Ben:1:200:3') && ca.board[1].startsWith('Ana:2:6000:1'), JSON.stringify(ca && ca.board));
const stopped = await B.evaluate(() => __tw.contests.stop());
ok('guest: cannot stop the contest', !stopped.ok);
const hstop = await A.evaluate(() => __tw.contests.stop()); await adv(3);
cb = await cur(B);
ok('host: stops it early and the guest sees it over', hstop.ok && cb && cb.over && cb.board[0].startsWith('Ben:1'), JSON.stringify(cb));
await adv(22);

// ── 5. a race to a spot: the guest sails there first
const spot = await A.evaluate(async () => { const E = await import('./events.js'); const s = E.SPOTS.find((x) => x.id === 'gannet-ledge'); return { x: s.x, z: s.z }; });
for (const p of [A, B]) await p.evaluate((s) => { __tw.player.setMode('walk', { x: s.x - 400, z: s.z }); __tw.advance(0.1); }, spot);
await A.evaluate(() => __tw.contests.start('race', { mark: 'gannet-ledge' })); await adv(2);
ok('race: both are told the spot and see the distance on the strip', /Gannet Ledge is \d+ m (east|north-east|south-east)/.test(await B.evaluate(() => __tw.contests.stripText())), await B.evaluate(() => __tw.contests.stripText()));
await B.evaluate((s) => { __tw.player.setMode('walk', { x: s.x + 20, z: s.z }); }, spot); await adv(2);
const racing = await cur(A);
ok('race: the guest has arrived and has a time; the host is still racing', racing && /^Ben:1:\d+:\d+:[1-9]/.test(racing.board[0]) && /^Ana:0/.test(racing.board[1]), JSON.stringify(racing && racing.board));
const r0 = [await money(A), await money(B)];
await A.evaluate((s) => { __tw.player.setMode('walk', { x: s.x - 10, z: s.z }); }, spot); await adv(2);
await adv(4);
ca = await cur(A); cb = await cur(B);
ok('race: the host arrives second and the race ends when everyone has finished', ca && ca.over && cb && cb.over && ca.board[0].startsWith('Ben:1') && ca.board[1].startsWith('Ana:2'), JSON.stringify(ca && ca.board));
const r1 = [await money(A), await money(B)];
ok('race: 120 coins to the winner and 50 to second', r1[1] - r0[1] === 120 && r1[0] - r0[0] === 50, JSON.stringify([r0, r1]));
await adv(22);

// ── 6. the panel: opens from the host, shows the board and the buttons, a button starts a contest
const panel = await A.evaluate(() => { __tw.contests.open(); const t = document.querySelector('.twcn')?.textContent || ''; return t; });
ok('host: the panel shows the catch board and the ways to start', /The catch board/.test(panel) && /Biggest fish \(10 min\)/.test(panel) && /Race to:/.test(panel) && /Ben/.test(panel), panel.slice(0, 160));
await A.evaluate(() => document.querySelector('.twcn button[data-act=start][data-k=biggest]').click()); await adv(2);
ok('host: a panel button starts the contest', (await cur(A))?.kind === 'biggest' && /Biggest fish/.test(await A.evaluate(() => document.querySelector('.twcn')?.textContent || '')));
await A.evaluate(() => __tw.contests.close());
const gpanel = await B.evaluate(() => { __tw.contests.open(); const t = document.querySelector('.twcn')?.textContent || ''; const has = !!document.querySelector('.twcn button[data-act=stop]') || !!document.querySelector('.twcn button[data-act=start]'); __tw.contests.close(); return { t, has }; });
ok('guest: the panel shows the running contest but no controls', /Biggest fish/.test(gpanel.t) && !gpanel.has, gpanel.t.slice(0, 120));

// ── 7. the host leaves mid-contest: the guest is back to solo with no contest and no strip
await A.evaluate(() => __tw.net.leave()); await adv(6);
const left = await B.evaluate(() => ({ mode: __tw.net.mode, cur: __tw.contests.current(), strip: __tw.contests.stripText() }));
ok('the host left: the guest has no contest and no strip', left.mode === 'solo' && left.cur === null && left.strip === '', JSON.stringify(left));

console.log(`errors: ${errs.length}`); for (const e of errs.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (errs.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await browser.close();
process.exit(fails ? 1 : 0);
