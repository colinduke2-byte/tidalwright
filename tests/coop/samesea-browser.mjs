// Two whole games linked in the one sea (one browser, two pages, the local transport; nothing is painted, so the pages open quickly):
//   node --import ./tests/zone/on-index.mjs tests/coop/samesea-browser.mjs [--part=a|b]   (a: 1 and 2; b: the towline and 3; both when left out)
// 1. The host's boat is 10 km off when a friend joins at the home island: the pause menu offers Join the fleet, the friend is told once where to
//    find it, and joining puts them aboard her; near her, and aboard her, it is not offered; from under water it works too; a full boat is refused
//    before the stores pay.
// 2. The host is ashore and the friend has the boat: a boat in trouble by her is there for the host's game too, solid, and the boat stops against
//    her on both screens (afloat and sinking).
// 3. A quest's boat pays the friend nothing, another rescue still pays.
import { createRequire } from 'module'; import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright'), ROOT = new URL('../../', import.meta.url).pathname, PART = (process.argv.find((a) => a.startsWith('--part=')) || '').slice(7), T0 = Date.now(), secs = () => ((Date.now() - T0) / 1000).toFixed(0) + ' s';
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}  ${(typeof i === 'string' ? i : JSON.stringify(i)).slice(0, 420)}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 320, height: 180 } }), errs = [];
await ctx.addInitScript(() => { for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements', 'clear']) WebGL2RenderingContext.prototype[k] = function () {}; });
await ctx.route('**/net-transport.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(ROOT + 'net-transport.js', 'utf8').replace('TIMEOUT = 4000', 'TIMEOUT = 60000') }));   // (a busy machine is not a lost friend)
const open = async (tag) => { const p = await ctx.newPage(); p.setDefaultTimeout(200000);
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + String(e.stack).slice(0, 400)));
  await p.goto('http://127.0.0.1:8740/index.html?net=local&play=1&mute=1&hour=11&lag=80&jit=20'); await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.coophome && window.__tw.people && window.__twVoyage);
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; window.said = []; const P = __tw.player, s = P.say.bind(P); P.say = (t, ...a) => { said.push(String(t)); return s(t, ...a); }; }); return p; };
const [A, B] = await Promise.all([open('host'), open('guest')]); console.log('pages open', secs());
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await Promise.all([A, B].map((p) => p.evaluate((x) => __tw.advance(x), step))); await A.waitForTimeout(10); } };
const at = (p) => p.evaluate(() => { const T = __tw, P = T.player.position, b = T.boat.position; return { mode: T.player.mode, off: Math.round(Math.hypot(P.x - b.x, P.z - b.z)), can: __twVoyage.joinable(), menu: T.menu.extras.some((e) => e.label === 'Join the fleet'), told: said.filter((s) => s === 'Join the fleet from the pause menu.').length, seat: T.crew.mySeat }; });
try {
  await A.evaluate(() => { const T = __tw; T.weather.force('calm', { instant: true }); T.boat.position.set(7000, 0, -7000); T.boat.speed = 0; T.boat.restoreRig({ reef: 0, anchor: 0 }); T.player.setMode('helm'); });
  await B.evaluate(() => { __tw.player.setMode('swim', { x: 60, z: 40 }); }); await adv(0.5);
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' })), j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code); ok('joined', h.ok && j.ok, j.reason || '');
  await adv(PART === 'b' ? 2 : 8); let g; if (PART !== 'b') {
  await B.waitForTimeout(700); g = await at(B);
  ok('10 km from the host in the same sea, the friend can join her and the menu says so', g.off > 9000 && g.can === 'home' && g.menu && g.told === 1, g);
  const full = await B.evaluate(async () => { const T = __tw, c0 = T.boat.carries; T.boat.carries = { n: 1, name: 'dinghy' }; const v = T.state.g.voyage = { from: 'home', to: null, seed: 7, day0: 1, stores: { water: 10, food: 10, full: { water: 10, food: 10 } }, legKm: 0 }; const r = await __twVoyage.join(); T.boat.carries = c0; return [r, v.stores.water, T.player.mode]; });
  ok('a full boat is refused before the stores pay', full[0].ok === false && !/no fleet/.test(full[0].text) && full[1] === 10 && full[2] === 'swim', full);
  await B.evaluate(() => { __tw.player.setMode('dive', { x: 60, z: 90, y: -3 }); }); await adv(0.3);
  const r = await B.evaluate(() => __twVoyage.join()); await adv(3); g = await at(B); const hs = await A.evaluate(() => ({ ...__tw.crew.seats }));
  ok('joining from under water: aboard, with a place on her', r.ok && g.mode === 'crew' && g.off < 8 && Object.values(hs).filter(Boolean).length === 2, { r, g, hs });
  await B.waitForTimeout(700); g = await at(B); ok('aboard, it is offered no more', g.can === null && !g.menu, g);
  await B.evaluate(() => { const b = __tw.boat.position; __tw.player.setMode('swim', { x: b.x + 60, z: b.z }); }); await adv(1); await B.waitForTimeout(700); g = await at(B); ok('in the water 60 m from her, it is not offered', g.can === null && !g.menu && g.mode === 'swim', g);
  console.log(secs());
  // ---- 2
  await B.evaluate(() => { __tw.crew.standAt(0, 0); }); await A.evaluate(() => { __tw.player.setMode('swim', { x: 60, z: 40 }); }); await adv(1);
  for (const ref of ['willowcup', 'cadan']) {
    const s = await A.evaluate((ref) => { const T = __tw, R = T.people.rescues, b = T.boat; if (!R.force(ref)) return null; const i = R.incident; i.seen = true; i.sink = 200; const h = i.h + Math.PI / 2; b.heading = h; b.position.set(i.x - Math.sin(h) * 16, 0, i.z - Math.cos(h) * 16); b.speed = 4; b.debug.st.yawRate = b.debug.st.lee = 0; b.restoreRig({ reef: 0, anchor: 0 }); return { type: i.type }; }, ref);
    if (!s) { ok(`${ref} was put out`, false); continue; }
    await adv(0.3); await A.evaluate(() => { __tw.boat.speed = 4; }); let deep = 0; const deepNow = () => A.evaluate(async () => { const H = await import('/hullcontact.js'), S = await import('/ship.js'), T = __tw, b = T.boat, B = T.people.rescues.built; if (!B) return -1; const d = new Float32Array(S.HULL_MASK_N * 4), z = S.hullMaskProfile(0, d), P = B.sea.profile;
      const t = H.touch({ x: b.position.x, z: b.position.z, h: b.heading, z0: z.z0, z1: z.z1, half: H.halfOf({ z0: z.z0, z1: z.z1, data: d }, S.HULL_MASK_N), cz: 0, ama: 0 }, { x: B.x, z: B.z, h: B.h, z0: P.z0, z1: P.z1, half: H.halfOf(P, S.HULL_MASK_N) }); return t ? t.pen : 0; });
    const built = await A.evaluate(() => { const q = __tw.people.rescues.built; return !!(q && q.sea && q.sea.on !== false && q.sea.solid); });
    for (let i = 0; i < 20; i++) { await adv(0.4); deep = Math.max(deep, await deepNow()); }
    await adv(0.6); const [ha, gb] = await Promise.all([A, B].map((p) => p.evaluate(() => { const T = __tw, b = T.boat.position, q = T.people.rescues.built; return { x: b.x, z: b.z, d: q ? Math.hypot(b.x - q.x, b.z - q.z) : -1, touch: T.damage.lastTouch && T.damage.lastTouch.id, v: T.boat.speed }; })));
    ok(`${ref} (${s.type}): solid in the host's game while the host is ashore; the boat stops at her side`, built && deep >= 0 && deep < 0.4 && !!ha.touch, { built, deep: +deep.toFixed(2), ha });
    ok(`${ref}: the friend sees the same`, gb.d > 0 && Math.abs(gb.d - ha.d) < 0.6 && Math.hypot(gb.x - ha.x, gb.z - ha.z) < 1, [+ha.d.toFixed(2), +gb.d.toFixed(2)]);
  }
  } if (PART !== 'a') {
  if (PART === 'b') { await B.evaluate(() => { __tw.crew.standAt(0, 0); }); await adv(1.5); }
  // ---- towing her with boats of other sizes: the line is made fast at the stern (3.3 m aft on every boat), she follows and the line holds
  const towed = []; for (const tier of [4, 10, 14, 15, 13]) {
    await A.evaluate((n) => { const T = __tw, Q = T.yard.record, R = T.people.rescues; if (!Q.owned.includes(n)) Q.owned.push(n); Q.fleet[n] = Q.fleet[n] || structuredClone(Q.fleet[0]); T.state.g.money = 999999; T.boat.speed = 0; T.yard.open({ x: 0, z: 0, r: 1e9, name: 'the yard' }); T.yard.close(); const got = T.yard.buyTier(n); if (!got.ok) throw new Error(got.reason); if (n === 4) { R.force('willowcup'); R.incident.seen = true; } T.boat.position.set(R.incident.x + 12, 0, R.incident.z); T.boat.restoreRig({ reef: 3, anchor: 0 }); }, tier); await adv(1);
    await A.evaluate(() => { const T = __tw, i = T.people.rescues.incident; i.sink = 300; i.towing = true; T.people.rescues.built.target = { x: 1e7, z: 0, r: 1 }; T.player.setMode('crew'); }); let parted = 0; for (let k = 0; k < 6; k++) { await A.evaluate(() => { __tw.boat.speed = 3; }); await adv(1); if (!(await A.evaluate(() => __tw.people.rescues.incident.towing))) parted++; }
    const [ha, gb] = await Promise.all([A, B].map((p) => p.evaluate(() => { const T = __tw, q = T.people.rescues.built, a = q.tow.geometry.attributes.position, b = T.boat.position; return { from: +Math.hypot(a.getX(0) - b.x, a.getZ(0) - b.z).toFixed(1), len: +Math.hypot(a.getX(0) - a.getX(1), a.getZ(0) - a.getZ(1)).toFixed(1), on: q.tow.visible, bow: +(T.boat.hullBow ?? 3.5).toFixed(1) }; }))); towed.push([tier, ha.bow, gb.bow, ha.from, gb.from, ha.len, gb.len, parted, ha.on && gb.on]); console.log(tier, secs()); }
  ok('the towline from the dinghy, yacht, outrigger, fjord boat and four-master: from the stern, unbroken, on both screens', towed.every((q) => Math.abs(q[3] - 3.6) < 0.4 && Math.abs(q[4] - 3.6) < 0.6 && q[5] < 45 && q[6] < 45 && !q[7] && q[8]), towed);
  console.log(secs(), JSON.stringify(towed));
  // ---- 3
  const pay = async (ref) => { const m0 = await B.evaluate(() => __tw.state.g.money); const i = await A.evaluate((ref) => { const T = __tw, R = T.people.rescues; if (!R.force(ref)) return null; const i = R.incident; i.seen = true; T.boat.position.set(i.x + 9, 0, i.z); T.boat.speed = 0; T.boat.restoreRig({ anchor: 1 }); return i.ref; }, ref); await adv(1.5);
    for (let k = 0; k < 8 && await A.evaluate(() => !!__tw.people.rescues.incident); k++) {
      await B.evaluate(async () => { const R = __tw.people.rescues, i = R.incident; if (!i) return; const P = await import('/rescues.js'), step = P.incidentInfo(i.kind, i.ref).help[i.step]; __tw.net.request('rsc', { a: step, r: i.ref }); }); await adv(step0); 
      await A.evaluate(async () => { const R = __tw.people.rescues, i = R.incident; if (!i) return; if (i.pump) i.pump = 99; if (i.towing) { const P = await import('/rescues.js'); R.built.target = { x: R.built.x, z: R.built.z, r: 500 }; } }); await adv(0.6); }
    return { i, over: await A.evaluate(() => !__tw.people.rescues.incident), got: (await B.evaluate(() => __tw.state.g.money)) - m0 }; }, step0 = 0.8;
  const Q = await A.evaluate(async () => { const m = await import('/quests-more.js'), P = await import('/rescues.js'); return Object.keys(m.QUEST_SITES).map((id) => [id, P.incidentInfo('ship', id).help.join()]); });
  await A.evaluate(() => { __tw.people.rescues.questBoat = () => {};   // (no quest is under way here to ask for her)
    window.ended = []; __tw.state.on('rescue', (e) => ended.push(e)); }); const q = Q.find((e) => e[1] && !/dive|crew/.test(e[1])) || Q.find((e) => e[1]), a = await pay(q[0]); a.done = await A.evaluate(() => ended.map((e) => [e.ref, e.quest])); const b = await pay('willowcup');
  ok('a quest\'s boat pays the friend no coins', a.i && a.over && a.got === 0 && a.done.some((e) => e[0] === a.i && e[1]), { q, a }); ok('another rescue still pays the friend', b.over && b.got > 0, b);
  }
} catch (e) { fails++; console.log('FAIL', e.stack); }
ok('no errors on either page', !errs.length, errs.slice(0, 4)); console.log(fails ? `${fails} FAILED` : 'ALL PASS', secs()); await browser.close(); process.exit(fails ? 1 : 0);
