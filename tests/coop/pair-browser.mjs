// Two whole games linked (one browser, two pages, the local transport), a rich host's world:
//   node --import ./tests/zone/on-index.mjs tests/coop/pair-browser.mjs [--part=a|b]   (a: 1 and the deck; b: below, 3 and 4; both when left out)
// 1. a guest joins a host who sails the catamaran, has the Key built up and homesteads on every island: the guest sees the boat and the
//    homes, and its own save keeps its own; bytes of the host's and the guest's presence;
// 2. on the hull, lying down, cold, below in the cabin: the friend is drawn there; the bell of the night: both asleep, the night passes;
// 3. a damaged host: junk in every world block, junk in every part of the friend's presence: nothing throws on either side;
// 4. the host leaves: the guest sails its own boat in its own world again.
// Works on a tree from before the wire in parts too (the measures), so before and after can be compared.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const PART = (process.argv.find((a) => a.startsWith('--part=')) || '').slice(7), T0 = Date.now(), secs = () => ((Date.now() - T0) / 1000).toFixed(0) + ' s';
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)).slice(0, 500) : ''}`); };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), errs = [], junked = [];
// The game comes from this tree's own files (no web server to start, and no other tree's by mistake).
const { readFileSync, existsSync, statSync } = await import('node:fs'), { extname } = await import('node:path'), ROOT = new URL('../../', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };
await ctx.route('http://127.0.0.1:8740/**', (r) => { const f = ROOT + decodeURIComponent(new URL(r.request().url()).pathname).slice(1); return existsSync(f) && statSync(f).isFile() ? r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }) : r.fulfill({ status: 404, body: 'not found' }); });
const open = async (tag) => { const p = await ctx.newPage();
 
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + String(e.stack).slice(0, 400)));
  await p.goto('http://127.0.0.1:8740/index.html?net=local&play=1&lag=80&jit=20&mute=1&hour=14'); await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.cabins && window.__tw.coophome && window.__tw.home, null, { timeout: (+process.argv[2] || 220) * 1000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; }); return p; };
const [A, B] = await Promise.all([open('host'), open('guest')]); console.log('pages open', secs());
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(12); } };
try {
  // ---- 1
  const setup = await A.evaluate(async () => { const T = __tw, g = T.state.g, O = await import('/homestead.js'), Y = await import('/shipyard.js'); g.money = 9000; g.day = 12; T.home.claim(); for (const k of ['house', 'garden', 'workshop']) if (g.home && g.home.lv) g.home.lv[k] = 2;
    const n = Y.TIERS.findIndex((t) => t.id === 'catamaran'); g.money = 999999; let buy = T.yard.buyTier(n); if (!T.yard.own || T.state.g.yard.tier !== n) { const Q = T.yard.own; Q.owned.push(n); Q.fleet[n] = Q.fleet[n] || { up: {}, look: {}, hold: [] }; buy = [buy, T.yard.buyTier(n)]; } g.money = 9000; T.advance(0.5); T.advance(0.5);
    const h = O.homesteadOf(g), ids = (T.outposts?.sites || T.homestead?.sites || []).map((s) => s.id); for (const id of ids) { const s = O.siteOf(h, id); s.lv = { house: 3, garden: 2, workshop: 1 }; s.paint = [2, 1, 3]; s.at = { garden: [1.25, -2.5, 0.75] }; }
    return { tier: T.boat.deck && T.boat.deck.W ? Math.max(...T.boat.deck.W) : 0, sites: ids.length, tierNow: T.state.g.yard.tier, buy }; });
  console.log('host', JSON.stringify(setup).slice(0, 700));
  const own0 = await B.evaluate(() => { const g = __tw.state.g; g.money = 777; return JSON.stringify([g.home, g.homestead, g.yard, g.bag, g.hold, g.money]); });
  await adv(1);
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' })), j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
  ok('joined', h.ok && j.ok, j.reason || ''); await adv(3);
  const sea = async () => { const o = []; for (const p of [A, B]) o.push(await p.evaluate(async () => { const { SEA } = await import('/sealevel.js'), g = __tw.state.g; return { y: SEA.y, phase: __tw.isle.tides.phase(), range: __tw.isle.tides.range(), drawn: __tw.ocean.uniforms.uTwSea.value, day: g.day }; })); return o; };
  { const seas = []; for (const [day, hour] of [[12, 14], [15, 3.2], [15, 9.4], [19, 21]]) { await A.evaluate(([d, h]) => { __tw.state.g.day = d; __tw.state.g.time = h * 50; }, [day, hour]); await adv(1.5); seas.push(await sea()); }   // (days apart, springs and neaps, low and high water)
    ok("the guest has the host's sea, on its own calendar", seas.every(([a, b]) => Math.abs(a.y - b.y) < 0.04 && Math.abs(a.range - b.range) < 0.02 && a.drawn === a.y && b.drawn === b.y && a.day !== b.day), seas.map(([a, b]) => [a.y, b.y, a.day, b.day].map((v) => +v.toFixed(2)))); }
  const world = (p) => p.evaluate(() => { const w = __tw.net.hostPresence()?.w || {}; return { keys: Object.keys(w).sort(), hs: JSON.stringify(w.hs ?? null).length, size: JSON.stringify(w).length, home: !!__tw.home.claimed, refused: __tw.net.stats.refused, bytes: __tw.net.stats.bytes, max: __tw.net.stats.maxBytes }; });
  const wa = await world(A), wb = await world(B);
  const blocks = await A.evaluate(() => { const p = __tw.net.hostPresence(), o = {}; for (const k in p) if (k !== 'w') o[k] = JSON.stringify(p[k])?.length; for (const k in p.w) o['w.' + k] = JSON.stringify(p.w[k])?.length; return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 16); });
  console.log('biggest blocks', JSON.stringify(blocks));
  ok('the guest has every world block the host has', wa.keys.every((k) => wb.keys.includes(k)), { missing: wa.keys.filter((k) => !wb.keys.includes(k)), hs: [wa.hs, wb.hs], size: wa.size });
  ok('the guest sees the Key claimed', wb.home); ok('nothing refused by the room', !wa.refused && !wb.refused, [wa.max, wb.max]);
  if (PART !== 'b') { const rate = async () => { const m = []; for (let i = 0; i < 30; i++) { await adv(0.1); m.push([await A.evaluate(() => __tw.net.stats.bytes), await B.evaluate(() => __tw.net.stats.bytes)]); } const av = (k) => Math.round(m.reduce((s, x) => s + x[k], 0) / m.length); return [av(0), av(1)]; };
  console.log(`BYTES a message: host ${(await rate()).join(', guest ')}; at 18 a second that is the rate`, secs()); }
  // ---- 2
  await B.evaluate(() => __tw.net.request('seat', { seat: 'deck' })); await adv(3);
  ok('the guest is aboard', (await B.evaluate(() => __tw.player.mode)) === 'crew');
  let f; const friend = (p) => p.evaluate(() => { for (const [k, e] of __tw.crew.debug.rigs) if (k !== 'self' && k !== 'test') { const q = e.rig.root.position, S = e.drv.S; return { x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), vis: e.rig.root.visible, lie: S.lie ?? null, chill: S.chill ?? null }; } return null; });
  if (PART !== 'b') { await B.evaluate(() => __tw.crew.standAt(2.6, 1)); await adv(2.5);
  const at = await B.evaluate(() => { const c = __tw.boat.group.worldToLocal(__tw.player.position.clone()); return [c.x, c.z]; });
  f = await friend(A); ok('host: the friend stands out on the hull where she is', f && f.vis && Math.hypot(f.x - at[0], f.z - at[1]) < 0.15, { f, at });
  await B.evaluate(() => { __tw.player.lie = { h: 0.02, prop: 0.1 }; }); await adv(1.2); f = await friend(A); ok('host: lying down', f && f.lie === 0.02, { f, own: await B.evaluate(() => __tw.player.lie) });
  await B.evaluate(() => { __tw.player.lie = null; Object.defineProperty(__tw.player, 'chill', { configurable: true, get: () => ({ meter: 0.6, breath: 1, swim: 1, full: false }), set() {} }); }); await adv(1); f = await friend(A); ok('host: cold', f && f.chill === 0.6, f);
  }
  if (PART !== 'a') {
  await B.evaluate(() => { delete __tw.player.chill; __tw.player.chill = null; const P = __tw.cabins.plan; if (P) __tw.crew.standAt(P.deckSpot.x, P.deckSpot.z); else __tw.crew.standAt(0, 0); __tw.cabins.goBelow(); }); await adv(4);
  const inB = await B.evaluate(() => [__tw.cabins.below, __tw.player.indoors]); f = await friend(A); ok('host on deck: the friend below is not drawn standing at the hatch', inB[0] && f && !f.vis, { inB, f });
  await A.evaluate(() => { __tw.crew.standAt(0, 0); }); await adv(1.5); await A.evaluate(() => { const P = __tw.cabins.plan; if (P) __tw.crew.standAt(P.deckSpot.x, P.deckSpot.z); __tw.cabins.goBelow(); }); await adv(4);
  f = await friend(A); const fb = await friend(B); const both = await A.evaluate(() => __tw.cabins.below), me = await B.evaluate(() => { const c = __tw.boat.group.worldToLocal(__tw.player.position.clone()); return [c.x, c.y, c.z]; }), him = await A.evaluate(() => { const c = __tw.boat.group.worldToLocal(__tw.player.position.clone()); return [c.x, c.y, c.z]; });
  ok('both below: each sees the other in the cabin', both && f && fb && f.vis && fb.vis && Math.hypot(f.x - me[0], f.y - me[1], f.z - me[2]) < 0.2 && fb.chill === 0 && Math.hypot(fb.x - him[0], fb.y - him[1], fb.z - him[2]) < 0.2, { both, f, me, fb, him }); console.log(secs());
  // ---- 3
  const own1 = await B.evaluate(() => { const g = __tw.state.g; return JSON.stringify([g.home, g.homestead, g.yard, g.bag, g.hold, g.money]); }); ok("the guest's own save kept its own", own1 === own0, own1 === own0 ? '' : [own0.slice(0, 200), own1.slice(0, 200)]);
  const e0 = errs.length;
  const JUNK = `[null, 7, 'x', [], {}, [[null, 'a', {}]], [{}, [9, 9]], { v: 1, x: 'a', p: 3, e: [1, null], l: {}, s: 9 }, [['999', 5, 7], ['a']], true]`;
  for (let r = 0; r < 10; r++) {
    await A.evaluate(([J, r]) => { const L = eval(J), n = __tw.net, w = n.hostPresence().w, k = Object.keys(w); const o = {}; k.forEach((q, i) => { o[q] = L[(i + r) % L.length]; }); n.setPresence({ w: o, pl: L[r], cr: L[(r + 3) % 10], lk: L[(r + 1) % 10], cs: L[(r + 2) % 10], cta: L[(r + 5) % 10] }); }, [JUNK, r]);
    for (let k = 0; k < 6; k++) { await B.evaluate(() => __tw.advance(0.1)); await A.waitForTimeout(25); }
  }
  const byKey = [...new Set(errs.slice(e0))]; ok('a damaged host: nothing throws on the guest', byKey.length === 0, byKey.slice(0, 4)); for (const e of byKey) console.log('   ', e.replace(/\n/g, ' | '));
  const e1 = errs.length;
  for (let r = 0; r < 10; r++) {
    await B.evaluate(([J, r]) => { const L = eval(J), o = {}; ['pl', 'cr', 'in', 'lk', 'cs', 'cta', 'zz', 'tw', 'ac', 'bd', 'fl', 'rgb', 'ga'].forEach((q, i) => { o[q] = L[(i + r) % L.length]; }); __tw.net.setPresence(o); }, [JUNK, r]);
    for (let k = 0; k < 6; k++) { await A.evaluate(() => __tw.advance(0.1)); await A.waitForTimeout(25); }
  }
  const k2 = [...new Set(errs.slice(e1))]; junked.push(...byKey, ...k2); ok('a damaged friend: nothing throws on the host', k2.length === 0, k2.slice(0, 4)); for (const e of k2) console.log('   ', e.replace(/\n/g, ' | '));
  await B.evaluate(() => { for (const k of ['ac', 'bd', 'fl', 'tw', 'rgb', 'ga', 'zz', 'cta', 'cs']) __tw.net.setPresence({ [k]: null }); }); await adv(2);
  const own2 = await B.evaluate(() => { const g = __tw.state.g; return JSON.stringify([g.home, g.homestead, g.yard, g.bag, g.hold, g.money]); }); ok("and the guest's save is still its own", own2 === own0);
  // ---- 4
  await A.evaluate(() => __tw.net.leave()); await adv(2.5);
  const end = await B.evaluate(() => ({ mode: __tw.net.mode, claimed: __tw.home.claimed, deck: __tw.boat.deck ? Math.max(...__tw.boat.deck.W) : 0, pm: __tw.player.mode, in: __tw.player.indoors })); ok('the host left: the guest is in its own game with its own boat', end.mode === 'solo' && !end.claimed && end.deck < 2, end);
  }
  ok('no other errors', !errs.some((e) => !junked.includes(e)), errs.slice(0, 3));
} catch (e) { ok('ran to the end', false, String(e.stack)); }
console.log(errs.slice(0, 6)); console.log(fails ? `${fails} FAILED` : 'ALL PASS', secs()); await browser.close(); process.exit(fails ? 1 : 0);
