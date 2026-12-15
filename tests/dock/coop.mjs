// Docking in co-op (two pages over the local transport): the host moors, the guest sees the same lines and fenders on
// the host's boat; the guest taps E to stand up, holds it to cast off, and asks to moor, and the host does it.
//   node --import ./tests/zone/on-index.mjs tests/dock/coop.mjs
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
  await p.waitForFunction(() => window.__tw && window.__tw.net && window.__tw.docking, null, { timeout: 180000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; localStorage.removeItem('tidewright.save.v1'); });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await B.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const snap = (p) => p.evaluate(() => { const T = __tw, I = T.docking.info(), b = T.boat.position; return { mode: T.net.mode, moored: T.docking.moored, berth: I.berth, lines: (I.lines || []).map((L) => +L.len.toFixed(2)), fenders: (I.fenders || []).length, x: b.x, z: b.z, h: T.boat.heading, clear: T.docking.clearance(), drawn: T.docking.debug.R.mesh.visible && T.docking.debug.fMesh.visible, dock: T.state.g.dock, w: T.net.hostPresence()?.w?.dock ?? null, hookOn: T.docking.debug.hook.on, prompt: T.player.prompt, pm: T.player.mode, hoist: T.boat.hoist }; });
const alongside = (p) => p.evaluate(async () => {
  const T = __tw, DK = await import('./docking.js'), B = T.docking.berths().find((b) => b.id === 'home:l'), H = DK.hullFor(0), st = T.boat.debug.st;
  const th = Math.atan2(B.ax, B.az) + 0.08, a = B.a1 - 6, d = H.bmax + 1.2, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
  T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.5; st.lee = 0; st.yawRate = 0;
});
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
ok('host and guest are in one game', h.ok && j.ok, j.reason || '');
await adv(3);
// the host brings her alongside the home jetty and presses E at the helm
await alongside(A); await A.evaluate(() => { __tw.player.setMode('helm'); __tw.advance(0.2); });
const pr = await A.evaluate(() => __tw.player.prompt);
await A.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(12);
let a = await snap(A), b = await snap(B);
ok('host: the prompt, then moored', pr === 'E throw the lines' && a.moored && a.berth === 'home:l', `"${pr}" ${JSON.stringify(a.w)}`);
ok('host publishes the mooring', Array.isArray(a.w) && a.w[0] === 'home:l');
ok('guest: sees her moored at the same berth, lines and fenders drawn', b.moored && b.berth === 'home:l' && b.drawn && b.lines.length === a.lines.length && b.fenders === a.fenders, `host lines ${a.lines.join(' ')} m, guest ${b.lines.join(' ')} m`);
ok('guest: the boat is where the host has her', Math.hypot(a.x - b.x, a.z - b.z) < 0.25 && Math.abs(a.h - b.h) < 0.05, `${Math.hypot(a.x - b.x, a.z - b.z).toFixed(3)} m apart`);
ok('guest: lines the same length as the host\'s', b.lines.every((l, i) => Math.abs(l - a.lines[i]) < 0.4), '');
ok('guest: does not move her itself and does not write its own save', !b.hookOn && b.dock == null);
let low = Infinity; for (let k = 0; k < 20; k++) { await adv(1); const s = await snap(B), s2 = await snap(A); low = Math.min(low, s.clear, s2.clear); }
ok('20 s on: clear of the jetty on both screens', low > 0, `least clearance ${low.toFixed(3)} m`);
// the guest takes the helm seat and casts off
await A.evaluate(() => { if (__tw.player.mode === 'helm') __tw.pressed.add('KeyE'); }); await adv(1);
await B.evaluate(() => __tw.net.request('seat', { seat: 'helm' })); await adv(2);
const bp = await B.evaluate(() => { __tw.advance(0.2); return { prompt: __tw.player.prompt, pm: __tw.player.mode, seat: __tw.crew.mySeat }; });
// a tap stands the guest up and she stays moored; sit again, then hold E to cast off
await B.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(3);
const tap = await B.evaluate(() => ({ pm: __tw.player.mode, seat: __tw.crew.mySeat })); a = await snap(A);
ok('guest at the helm: a tap of E stands up and she stays moored', tap.pm === 'crew' && a.moored, `${tap.pm} (${tap.seat}), host moored ${a.moored}`);
await B.evaluate(() => __tw.net.request('seat', { seat: 'helm' })); await adv(2);
await B.evaluate(() => { __tw.advance(0.2); __tw.pressed.add('KeyE'); __tw.keys.add('KeyE'); }); await adv(1); await B.evaluate(() => __tw.keys.delete('KeyE')); await adv(5);
a = await snap(A); b = await snap(B);
ok('guest at the helm: holding E casts off, the host does it', bp.prompt === 'E stand up · hold E cast off' && !a.moored && !b.moored && a.w == null && !b.drawn, `guest prompt "${bp.prompt}" (${bp.pm}, ${bp.seat})`);
// the guest asks for the lines again
await alongside(A); await adv(1.5);
const bp2 = await B.evaluate(() => { __tw.advance(0.2); return __tw.player.prompt; });
await B.evaluate(() => { __tw.pressed.add('KeyE'); }); await adv(10);
a = await snap(A); b = await snap(B);
ok('guest at the helm: E throws the lines, the host makes her fast', bp2 === 'E throw the lines' && a.moored && b.moored && b.drawn, `guest prompt "${bp2}"`);
ok('host saves the mooring, the guest does not', a.dock && a.dock.id === 'home:l' && b.dock == null);
// the host leaves: the guest is back on its own boat, which is not moored
await A.evaluate(() => __tw.net.leave()); await adv(4);
b = await snap(B);
ok('the host left: the guest\'s own boat is not moored and nothing is drawn', b.mode === 'solo' && !b.moored && !b.drawn && !b.hookOn, b.mode);
console.log(`errors: ${errs.length}`); for (const e of errs.slice(0, 10)) console.log('   ' + e.slice(0, 400));
if (errs.length) fails++;
console.log(`${checks - fails} of ${checks} checks passed.`);
await browser.close();
process.exit(fails ? 1 : 0);
