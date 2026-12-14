// The storm dangers over co-op (browser, two pages on the local transport):
//   node --import ./tests/zone/on-index.mjs tests/wx/coop-storms.mjs
// The host's wall of water and the host's waterspout must be the guest's too: same place, same time, same warnings.
import assert from 'node:assert/strict';
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto('http://127.0.0.1:8799/index.html?net=local&play=1&lag=80&jit=20');
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 900000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
let n = 0; const ok = (name) => { n++; console.log('ok  ' + name); };
try {
  const A = await open('host'), B = await open('guest');
  let stall = 0;   // the longest one step kept a page busy (ms): the session drops if a page is silent for 5 s of real time
  const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { for (const p of [A, B]) { const t = Date.now(); await p.evaluate((x) => __tw.advance(x), step); stall = Math.max(stall, Date.now() - t); } await A.waitForTimeout(12); } };
  const linked = async (at) => { const m = [await A.evaluate(() => [__tw.net.mode, __tw.net.peers().length]), await B.evaluate(() => [__tw.net.mode, __tw.net.peers().length])]; console.log('    link ' + at, JSON.stringify(m), 'longest step', stall, 'ms'); return m[1][0] === 'guest'; };
  // presence travels in real time: give the guest up to 20 s of it to hear of something new
  // what each page has said, gathered while waiting too (a warning said early must not be missed)
  const heard = { a: new Set(), b: new Set() };
  const listen = async () => { const [ma, mb] = [await A.evaluate(() => __tw.player.message), await B.evaluate(() => __tw.player.message)]; if (ma) heard.a.add(ma); if (mb) heard.b.add(mb); };
  const reach = async (fn) => { for (let k = 0; k < 80; k++) { if (await B.evaluate(fn)) return true; await adv(0.2); await listen(); await A.waitForTimeout(250); } return false; };
  await adv(1); console.log('    warm-up: longest step', stall, 'ms'); stall = 0;   // the first steps are the slow ones: take them before there is a session to drop
  const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
  const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
  assert.ok(h.ok && j.ok); await adv(3); if (!(await linked('after joining'))) { console.log('    errors', JSON.stringify(errs).slice(0, 600)); assert.fail('the guest is not in the session (longest step ' + stall + ' ms; a page silent for 5000 ms drops out)'); }
  // open water, a storm, the storm's own waves off
  await A.evaluate(async () => { const tw = __tw, { islandNear } = await import('./atlas.js'); let spot = null;
    for (let a = 0; a < 6.28 && !spot; a += 0.3) for (const r of [1500, 2500, 3500]) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (islandNear(x, z).dist > 1000 && tw.world.groundAt(x, z) < -30) { spot = [x, z]; break; } }
    tw.boat.position.set(spot[0], 0, spot[1]); tw.weather.autoRogues = false; tw.weather.spouts.auto = false; tw.weather.force('storm', { instant: true }); });
  await B.evaluate(() => { __tw.weather.spouts.auto = false; });   // only the host's hand-made spout (auto is a test switch, not shared)
  await adv(3);
  assert.ok(await linked('in the storm'), 'the session dropped: a page was busy too long (longest step ' + stall + ' ms; over 5000 ms is the machine, not the game)');
  const modes = async () => [await A.evaluate(() => __tw.player.mode), await B.evaluate(() => __tw.player.mode)];
  console.log('    modes before', JSON.stringify(await modes()));

  // a wall of water, thrown by the host
  await A.evaluate(() => { __tw.weather.rogue({ kind: 'wall', offset: 0 }); }); await adv(1); await listen(); await adv(1); await listen();
  if (!(await reach(() => __tw.weather.rogueActive))) {
    const see = (p) => p.evaluate(() => { const tw = __tw, w = tw.weather, r = w.rogues; return JSON.stringify({ mode: tw.net.mode, wx: tw.net.hostPresence()?.w?.wx, time: +w.time.toFixed(1), forced: w.forced, on: r.active, kind: r.kind, clock: +tw.clock.t.toFixed(1), peers: tw.net.peers().length }); });
    console.log('    host ', await see(A)); console.log('    guest', await see(B));
    assert.fail('the wall did not reach the guest');
  }
  const R = (p) => p.evaluate(() => { const r = __tw.ocean.rogue, w = __tw.weather; return { on: w.rogueActive, kind: w.rogues.kind, x: Math.round(r.x), z: Math.round(r.z), width: r.width, trough: +r.trough.toFixed(2), amp: +r.amp.toFixed(1), age: +(__tw.clock.t - r.t0).toFixed(1) }; });
  const ra = await R(A), rb = await R(B);
  console.log('    wall host ', JSON.stringify(ra)); console.log('    wall guest', JSON.stringify(rb));
  assert.equal(rb.on, true); assert.equal(rb.kind, 'wall'); assert.equal(rb.width, ra.width); assert.equal(rb.trough, ra.trough); assert.equal(rb.amp, ra.amp);
  assert.ok(Math.abs(rb.x - ra.x) <= 1 && Math.abs(rb.z - ra.z) <= 1 && Math.abs(rb.age - ra.age) < 2.0, 'the same wave at the same place and time');
  const snap = await A.evaluate(() => JSON.stringify(__tw.weather.snapshot())); console.log('    snapshot', snap, snap.length, 'bytes'); assert.ok(snap.length < 200);
  ok('the host\'s wall of water is the guest\'s: same wave, same place, same age');
  for (let k = 0; k < 34; k++) { await adv(1); await listen(); }
  const crest = (s) => [...s].filter((m) => /crest/.test(m));
  console.log('    host heard ', JSON.stringify(crest(heard.a))); console.log('    guest heard', JSON.stringify(crest(heard.b)));
  assert.ok(crest(heard.a).some((m) => /^A steep crest is rising/.test(m)) && crest(heard.b).some((m) => /^A steep crest is rising/.test(m)), 'both are warned');
  const hits = [await A.evaluate(() => __tw.weather.rogues.lastHit), await B.evaluate(() => __tw.weather.rogues.lastHit)];
  console.log('    hits', JSON.stringify(hits), 'modes', JSON.stringify(await modes()));
  assert.ok(hits[0] && hits[1] && hits[0].how === hits[1].how, 'and it meets the boat the same way for both');
  ok('both crews get the warnings, and the wave meets the boat the same way for both');

  // a waterspout, made by the host
  await adv(4);
  await A.evaluate(() => { const b = __tw.boat; __tw.weather.spouts.spawn({ x: b.position.x + 500, z: b.position.z + 300, speed: 3, age: 55 }); }); await adv(2);
  assert.ok(await reach(() => __tw.weather.spouts.list.some((s) => s.id >= 9000000)), 'the spout reached the guest'); await adv(12);
  const S = (p) => p.evaluate(() => { const s = __tw.weather.spouts.nearest, u = __tw.ocean.uniforms; return s ? { id: s.id, x: +s.x.toFixed(1), z: +s.z.toFixed(1), age: +s.age.toFixed(1), grow: +s.grow.toFixed(2), ring: +s.ring.toFixed(2), marks: u.uSpout.value.w > 0, msg: __tw.player.message } : null; });
  const sa = await S(A), sb = await S(B);
  console.log('    spout host ', JSON.stringify(sa)); console.log('    spout guest', JSON.stringify(sb));
  assert.ok(sa && sb); assert.equal(sb.id, sa.id); assert.ok(Math.hypot(sb.x - sa.x, sb.z - sa.z) < 12 && Math.abs(sb.age - sa.age) < 2.0, 'the same spout, within a boat length or two');
  assert.ok(sa.marks && sb.marks);
  ok('the host\'s waterspout is the guest\'s: same spout, same place, same stage');
  // the weather's own spouts come from the shared clock: both games reckon the same ones for any time
  const own = (p) => p.evaluate(async () => { const { spoutOf, spoutParents } = await import('./waterspouts.js'), { WET_CELLS, cellAt, weatherSample } = await import('./weather.js');
    const P = { cells: WET_CELLS, cellAt, weatherAt: weatherSample, drift: 0 }, out = [], o = {};
    for (let T = 0; T < 12000 && out.length < 6; T += 20) for (let i = 0; i < spoutParents(WET_CELLS); i++) { const s = spoutOf(P, i, T, o); if (s) out.push([T, s.id, +s.x.toFixed(2), +s.z.toFixed(2), +s.grow.toFixed(3)]); }
    return out; });
  const oa = await own(A), ob = await own(B);
  assert.ok(oa.length >= 3); assert.deepEqual(ob, oa); ok('the weather\'s own spouts are reckoned the same in both games (' + oa.length + ' compared)');
  const clocks = [await A.evaluate(() => __tw.weather.time), await B.evaluate(() => __tw.weather.time)];
  assert.ok(Math.abs(clocks[0] - clocks[1]) < 2.0, 'weather clocks ' + clocks); ok('and the guest\'s weather clock is the host\'s (' + (clocks[1] - clocks[0]).toFixed(2) + ' s apart)');
  assert.deepEqual(errs, []); ok('no console errors');
  console.log(`${n} checks passed`);
} finally { await browser.close(); }
