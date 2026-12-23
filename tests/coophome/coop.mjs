// Co-op home (agent coophome): two pages over the local transport share Driftwood Key. The host builds and the guest sees
// it go up; the guest gives coins and materials and starts a build paid from the Key fund; the guest cooks in the host's
// kitchen (the dish is the guest's); the guest joins a rescue aboard the host's boat and is paid; the host moors and the
// guest sees it; the night passes only when both have turned in; the host leaves and an untaken gift comes back.
//   node --import ./tests/zone/on-index.mjs tests/coophome/coop.mjs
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
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.docking && window.__tw.people && window.__tw.coophome && window.__tw.home, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; localStorage.removeItem('tidewright.save.v1'); });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const toasts = (p) => p.evaluate(() => __tw.journal.pendingToasts().join(' | ') + ' | ' + (__tw.player.message || ''));

// the host owns the Key, with coins and what the shore hut needs
await A.evaluate(() => { const T = __tw; T.state.g.money = 5000; T.state.g.time = 10 / 24 * 1200; T.home.claim(); for (const [m, n] of Object.entries({ driftwood: 10, thatch: 12, rope: 4 })) T.home.addMaterial(m, n); });
await B.evaluate(() => { __tw.state.g.money = 3000; });
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, j.reason || '');
await adv(3);

// ── 1. the host builds; the guest sees the Key and the build going up
ok('guest: sees the host\'s Key claimed', await B.evaluate(() => __tw.home.claimed));
const hb = await A.evaluate(() => __tw.home.build('house'));
await adv(2.5);
const mid = await B.evaluate(() => __tw.home.building);
ok('host: the shore hut is paid from the purse', hb.ok && (await A.evaluate(() => __tw.state.g.money)) === 3800, JSON.stringify(hb));
ok('guest: sees the shore hut going up', !!mid && mid.id === 'house' && mid.t > 0.5, JSON.stringify(mid));
await adv(7);
let hs = await A.evaluate(() => ({ lv: __tw.home.level('house'), b: __tw.home.building })), gs = await B.evaluate(() => ({ lv: __tw.home.level('house'), b: __tw.home.building, own: (__tw.state.g.home || {}).lv }));
ok('both: the shore hut is built', hs.lv === 1 && gs.lv === 1 && !hs.b && !gs.b, JSON.stringify([hs, gs]));
ok('guest: its own save\'s Key is untouched', !gs.own || !gs.own.house, JSON.stringify(gs.own));

// ── 2. the guest gives coins and materials, then starts the garden from the Key fund
await B.evaluate(() => { __tw.home.addMaterial('driftwood', 9); __tw.home.addMaterial('stone', 4); });
const gm = await B.evaluate(() => __tw.home.giveMats({ driftwood: 6, stone: 4 }));
await adv(2);
const tooDear = await B.evaluate(() => __tw.home.build('garden'));
ok('guest: a build the Key fund cannot pay is refused, with the reason', !tooDear.ok && /Key fund holds 0/.test(tooDear.reason), tooDear.reason);
const gc = await B.evaluate(() => __tw.home.giveCoins(500));
await adv(2);
let a = await A.evaluate(() => ({ fund: __tw.home.fund, mat: __tw.home.materials(), money: __tw.state.g.money }));
let b = await B.evaluate(() => ({ fund: __tw.home.fund, key: __tw.home.keyMaterials(), own: __tw.home.materials(), money: __tw.state.g.money }));
ok('guest: 500 coins go into the Key fund', gc.ok && b.money === 2500 && a.fund === 500 && b.fund === 500, JSON.stringify({ gc, a: a.fund, b: b.fund, m: b.money }));
ok('guest: materials go from its own store to the Key', gm.ok && a.mat.driftwood === 6 && a.mat.stone === 4 && b.own.driftwood === 3 && !b.own.stone && b.key.driftwood === 6, JSON.stringify({ gm: gm.text, a: a.mat, own: b.own }));
const gb = await B.evaluate(() => __tw.home.build('garden'));
await adv(1.5);
const gMid = await B.evaluate(() => __tw.home.building), told = await toasts(A);
await adv(8);
a = await A.evaluate(() => ({ lv: __tw.home.level('garden'), fund: __tw.home.fund, money: __tw.state.g.money, mat: __tw.home.materials() }));
b = await B.evaluate(() => ({ lv: __tw.home.level('garden'), fund: __tw.home.fund }));
ok('guest: asks for the garden and the host builds it', gb.ok && gb.asked && !!gMid && a.lv === 1 && b.lv === 1, JSON.stringify({ gb, gMid }) + ' host: ' + (await toasts(A)).slice(-200) + ' guest: ' + (await toasts(B)).slice(-200));
ok('the Key fund paid it, the host\'s purse did not', a.fund === 250 && b.fund === 250 && a.money === 3800 && !a.mat.driftwood && !a.mat.stone, JSON.stringify(a));
ok('host: is told who started it', /Ben starts work on the kitchen beds/.test(told), told.slice(-160));

// ── 3. the guest cooks in the host's kitchen: the dish is the guest's
await B.evaluate(() => { const T = __tw; T.state.addCatch({ speciesId: 'bluestripedgrunt', name: 'Bluestriped grunt', length: 0.3, weight: 0.45, method: 'rod' }, { nearBoat: true }); T.cooking.addIngredient('lime', 1); });
const kit = await B.evaluate(() => __tw.cooking.homeHas('kitchen'));
const hostDishes = await A.evaluate(() => (__tw.state.g.cook ? __tw.state.g.cook.dishes.length : 0));
await B.evaluate(() => __tw.cooking.open('station', 'home'));
const took = await B.evaluate(() => new Promise((res) => {
  const btn = document.querySelector('[data-act=cook][data-id=bluestripelime]'); if (!btn || btn.disabled) return res('no cook button');
  btn.click(); const t0 = performance.now();
  const look = () => { const m = document.querySelector('.twc-mark'), x = m ? parseFloat(m.style.left) : NaN;
    if (!m) return res('gone');
    if (x >= 66) { document.querySelector('[data-act=take]').click(); return res(x); }
    if (performance.now() - t0 > 30000) return res('timeout');
    setTimeout(look, 15); };
  look();
}));
const bd = await B.evaluate(() => { __tw.cooking.close(); return __tw.state.g.cook.dishes.map((d) => d.r); });
ok('guest: the host\'s house is a kitchen to cook in', kit);
ok('guest: cooks a dish at the home kitchen, and it is the guest\'s', bd.includes('bluestripelime') && (await A.evaluate(() => (__tw.state.g.cook ? __tw.state.g.cook.dishes.length : 0))) === hostDishes, `took ${took}, ${bd.join(',')}`);

// ── 4. a rescue: the guest aboard the host's boat takes the crew aboard and is paid too
await B.evaluate(() => __tw.net.request('seat', { seat: 'deck' })); await adv(3);
ok('guest: aboard the host\'s boat', (await B.evaluate(() => __tw.player.mode)) === 'crew', await B.evaluate(() => __tw.player.mode + ' ' + __tw.crew.mySeat));
const inc = await A.evaluate(() => { const R = __tw.people.rescues; R.force('willowcup'); const i = R.incident; __tw.player.setMode('helm'); __tw.boat.position.set(i.x + 9, 0, i.z + 2); __tw.boat.speed = 0; __tw.boat.restoreRig({ reef: 0, anchor: 1 }); return { x: i.x, z: i.z, ref: i.ref }; });
await adv(3);
const gInc = await B.evaluate(() => { const i = __tw.people.rescues.incident; return i && { ref: i.ref, x: i.x, z: i.z, built: !!__tw.people.rescues.built }; });
ok('guest: sees the boat in trouble where the host has her', gInc && gInc.ref === 'willowcup' && Math.hypot(gInc.x - inc.x, gInc.z - inc.z) < 1 && gInc.built, JSON.stringify(gInc));
const money0 = [await A.evaluate(() => __tw.state.g.money), await B.evaluate(() => __tw.state.g.money)];
const gp = await B.evaluate(() => { __tw.advance(0.2); return __tw.player.prompt; });
await B.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(3);
const money1 = [await A.evaluate(() => __tw.state.g.money), await B.evaluate(() => __tw.state.g.money)];
ok('guest: E takes the crew aboard', gp === 'E take the crew aboard', `"${gp}"`);
ok('the rescue is over for both', !(await A.evaluate(() => __tw.people.rescues.incident)) && !(await B.evaluate(() => __tw.people.rescues.incident)));
ok('the skipper pays both players the full reward', money1[0] - money0[0] === 180 && money1[1] - money0[1] === 180, JSON.stringify([money0, money1]));

// ── 5. the host moors at the home jetty; the guest sees it
await A.evaluate(async () => {
  const T = __tw, DK = await import('./docking.js'), Bh = T.docking.berths().find((x) => x.id === 'home:l'), H = DK.hullFor(0), st = T.boat.debug.st;
  T.boat.restoreRig({ reef: 0, anchor: 0 });
  const th = Math.atan2(Bh.ax, Bh.az) + 0.08, al = Bh.a1 - 6, d = H.bmax + 1.2, cx = Bh.ox + Bh.ax * al + Bh.nx * d, cz = Bh.oz + Bh.az * al + Bh.nz * d;
  T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.5; st.lee = 0; st.yawRate = 0;
  T.player.setMode('helm'); T.advance(0.2); T.pressed.add('KeyE');
});
await adv(12);
a = await A.evaluate(() => ({ m: __tw.docking.moored, b: __tw.docking.info().berth }));
b = await B.evaluate(() => ({ m: __tw.docking.moored, b: __tw.docking.info().berth, own: __tw.state.g.dock }));
ok('host moors at the home jetty and the guest sees her moored there', a.m && b.m && a.b === 'home:l' && b.b === 'home:l' && b.own == null, JSON.stringify([a, b]));

// ── 6. the night passes only when both have turned in
await A.evaluate(() => { const T = __tw; T.state.g.time = 22 / 24 * 1200; T.pressed.add('KeyE'); T.advance(0.1); });   // the host steps off the helm
await adv(1);
await B.evaluate(() => { if (__tw.player.mode === 'crew') __tw.net.request('leaveSeat', {}); }); await adv(2);
const hut = await A.evaluate(() => { const i = __tw.state.interactables.find((o) => o.id === 'hut-bed'); return { x: i.x, z: i.z }; });
for (const p of [A, B]) await p.evaluate((q) => { __tw.player.setMode('walk', { x: q.x + 1, z: q.z + 1 }); __tw.advance(0.1); }, hut);
await adv(1);
const day0 = [await A.evaluate(() => __tw.state.g.day), await B.evaluate(() => __tw.state.g.day)];
const bed = (p) => p.evaluate(() => __tw.state.interactables.find((o) => o.id === 'hut-bed').use());
await bed(B); await adv(1);
const bWait = await B.evaluate(() => ({ w: __tw.coophome.isWaiting, card: document.querySelector('.twch-card')?.textContent || '' }));
ok('guest turns in first: it waits for the host, and says so', bWait.w && /The night passes when Ana turns in too/.test(bWait.card), bWait.card);
ok('host: is told the guest has turned in', /Ben has turned in for the night/.test(await toasts(A)));
await B.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }))); await adv(0.5);
ok('guest: Esc gets up again (and the pause menu stays shut)', !(await B.evaluate(() => __tw.coophome.isWaiting)) && !(await B.evaluate(() => __tw.menu.isOpen)), String(await B.evaluate(() => __tw.menu.isOpen)));
await bed(A); await adv(2);
const aWait = await A.evaluate(() => ({ w: __tw.coophome.isWaiting, day: __tw.state.g.day }));
ok('host turns in: the night does not pass while the guest is up', aWait.w && aWait.day === day0[0], JSON.stringify(aWait));
await bed(B); await adv(1); await A.waitForTimeout(1300); await adv(1);
const day1 = [await A.evaluate(() => __tw.state.g.day), await B.evaluate(() => __tw.state.g.day)];
const hr = [await A.evaluate(() => __tw.state.hour()), await B.evaluate(() => __tw.state.hour())];
ok('both turned in: the night passes for both', day1[0] === day0[0] + 1 && day1[1] === day0[1] + 1 && hr.every((x) => x >= 5.9 && x < 8), JSON.stringify({ day0, day1, hr }));
ok('nobody is left waiting', !(await A.evaluate(() => __tw.coophome.isWaiting)) && !(await B.evaluate(() => __tw.coophome.isWaiting)));
await A.waitForTimeout(2800); await adv(0.5);

// ── 6b. the new boats (pearl lugger, tier 7; catamaran, tier 8): moored at the jetty, seen moored by the guest, and the
// night aboard passes only when both are in the bunk
const JUNK_TIER = await A.evaluate(async () => (await import('./shipyard.js')).tierOf('junk'));   // the junk-rigged trader, by her id

const YACHT = await A.evaluate(async () => (await import('./shipyard.js')).tierOf('yacht'));   // (and the racing yacht)
for (const tier of [7, 8, JUNK_TIER, YACHT]) {
  await A.evaluate(() => { if (__tw.docking.moored) __tw.docking.castOff(); }); await adv(3);
  for (let i = 0; i < 15 && (await A.evaluate(() => !!__tw.docking.info().phase)); i++) await adv(1);   // (the old lines must be home: no new ones are thrown before that)
  await A.evaluate(async (tier) => {
    const T = __tw, DK = await import('./docking.js');
    T.yard.preview({ tier, owned: [0, tier], up: { bunk: 1 } }); T.boat.restoreRig({ reef: 0, anchor: 0 }); T.state.g.time = 14 / 24 * 1200;
    const Bh = T.docking.berths().find((x) => x.id === 'home:l'), H = DK.hullFor(tier), st = T.boat.debug.st;
    const th = Math.atan2(Bh.ax, Bh.az) + 0.08, al = Bh.a1 - 6, d = H.bmax + 1.2, cx = Bh.ox + Bh.ax * al + Bh.nx * d, cz = Bh.oz + Bh.az * al + Bh.nz * d;
    T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.5; st.lee = 0; st.yawRate = 0;
    T.player.setMode('helm'); T.advance(0.2); T.pressed.add('KeyE');
  }, tier);
  await adv(12);
  await B.evaluate(async (tier) => {   // swims up on the open-water side and climbs aboard (E)
    const T = __tw; if (T.player.mode === 'crew' || T.player.mode === 'helm') return;
    const DK = await import('./docking.js'), Bh = T.docking.berths().find((x) => x.id === 'home:l'), H = DK.hullFor(tier), r = H.bmax + 1.4;
    T.player.setMode('swim', { x: T.boat.position.x + Bh.nx * r, z: T.boat.position.z + Bh.nz * r }); T.advance(0.2); T.pressed.add('KeyE');
  }, tier);
  await adv(3); let climb = 3;   // (she may lie with her ladder at the far end: the swim to it and the climb take their time, but never longer than this)
  while (climb < 14 && (await B.evaluate(() => __tw.player.mode)) === 'swim') { await adv(1); climb++; }
  if (climb > 3) console.log(`     tier ${tier}: the guest was aboard after ${climb} s`);
  a = await A.evaluate(() => ({ m: __tw.docking.moored, b: __tw.docking.info().berth, day: __tw.state.g.day }));
  b = await B.evaluate(() => ({ m: __tw.docking.moored, b: __tw.docking.info().berth, tier: __tw.yard.shown.tier, pm: __tw.player.mode, day: __tw.state.g.day }));
  ok(`tier ${tier}: the host moors her and the guest aboard sees her moored at the same berth`, a.m && b.m && a.b === 'home:l' && b.b === 'home:l' && b.tier === tier && (b.pm === 'crew' || b.pm === 'helm'), JSON.stringify([a, b]));
  await A.evaluate(() => { __tw.state.g.time = 22.5 / 24 * 1200; }); await adv(6);   // the guest's clock follows
  const r1 = await A.evaluate(() => __tw.travel.sleep()); await adv(2);
  const aw = await A.evaluate(() => ({ w: __tw.coophome.isWaiting, day: __tw.state.g.day }));
  ok(`tier ${tier}: the host in the bunk waits for the guest`, r1.waiting && aw.w && aw.day === a.day, JSON.stringify([r1, aw]));
  const r2 = await B.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyZ' })); return { ok: true, key: 'Z', msg: __tw.player.message || '' }; }); await adv(1.5); await A.waitForTimeout(3600); await adv(1);   // the guest presses Z in the host's bunk (it used to say only the host can sleep)
  const d2 = [await A.evaluate(() => __tw.state.g.day), await B.evaluate(() => __tw.state.g.day)];
  ok(`tier ${tier}: both in the bunk (the guest on Z), the night passes for both`, r2.ok && !/Only the host/.test(r2.msg) && d2[0] === a.day + 1 && d2[1] === b.day + 1, JSON.stringify({ r2, d2, a: a.day, b: b.day }));
  await A.waitForTimeout(1500); await adv(0.5);
}
await A.evaluate(() => __tw.yard.preview(null));

// ── 7. the host leaves before taking a gift: it comes back to the guest
const m0 = await B.evaluate(() => __tw.state.g.money);
await Promise.all([B.evaluate(() => __tw.home.giveCoins(100)), A.evaluate(() => __tw.net.leave())]);
await adv(6);
b = await B.evaluate(() => ({ mode: __tw.net.mode, money: __tw.state.g.money, claimed: __tw.home.claimed, house: __tw.home.level('house') }));
ok('the host left: the guest is back on its own (unclaimed) Key', b.mode === 'solo' && !b.claimed && b.house === 0, JSON.stringify(b));
ok('the untaken gift came back', b.money === m0, `${m0} -> ${b.money}`);

console.log(`errors: ${errs.length}`); for (const e of errs.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (errs.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await browser.close();
process.exit(fails ? 1 : 0);
