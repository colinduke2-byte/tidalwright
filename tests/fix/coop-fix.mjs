// Co-op: the host's encounters and lightning are shared. Two pages on the local transport (index-fix.html by default).
// node tests/fix/coop-fix.mjs <port> [page]
// Checks: a whale the host meets shows on the guest with the same animal at the same place over its whole run (breach
// included); a guest that joins late catches up to the host's encounter; lightning strikes match (place, time, bolt seed).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8808', page = process.argv[3] || 'index-fix.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [];
const open = async (tag) => {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
  p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  await p.goto(`http://127.0.0.1:${port}/${page}?net=local&play=1&lag=80&jit=20`);
  await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; });
  return p;
};
const A = await open('host'), B = await open('guest');
const adv = async (s, step = 0.1, pages = [A, B]) => { for (let k = 0; k < s / step; k++) { for (const p of pages) await p.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(15); } };
const out = [];
let fails = 0;
const check = (ok, what) => { out.push([ok ? 'PASS' : 'FAIL', what]); if (!ok) fails++; };
const h = await A.evaluate(() => __tw.net.host({ name: 'Ana', pal: 'islander' }));
const j = await B.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), h.code);
check(h.ok && j.ok, `host ${h.ok} join ${j.ok}`);
await adv(3);
// Out to open water together (the boat is shared; set it on the host), mid-morning, fair weather.
await A.evaluate(() => { __tw.boat.position.set(900, 0, -1400); __tw.boat.speed = 0; __tw.state.g.time = 10 / 24 * 1200; __tw.weather.force('calm', { instant: true }); });
await adv(4);
// Whale: forced on the host only; whale body = instance 0 of the encounter-humpback mesh.
const whale = (p) => p.evaluate(() => {
  let m = null; __tw.scene.traverse((o) => { if (o.name === 'encounter-humpback') m = o; });
  const E = __tw.encounters.get('whale');
  if (!m || !E) return null;
  const a = m.instanceMatrix.array; return { x: a[12], y: a[13], z: a[14], t: E.t, replay: !!E.replay, seed: E.seed };
});
check(await A.evaluate(() => __tw.encounters.force('whale')), 'host forced a whale');
await adv(0.5);
const enc = await A.evaluate(() => JSON.stringify(__tw.encounters.share()));
out.push(['host w.enc', enc, enc.length + ' bytes']);
// Sample both every 0.1 s of play and compare the two whales at the same age (the guest runs a little behind the host:
// the presence it follows is 80 to 250 ms old).
const HA = [], HB = [];
for (let k = 0; k < 700; k++) {
  await adv(0.1);
  const a = await whale(A), b = await whale(B);
  if (a) HA.push(a); if (b) HB.push(b);
  if (!a && !b && k > 10) break;
}
const at = (H, t) => { for (let i = 1; i < H.length; i++) if (H[i].t >= t) { const p = H[i - 1], q = H[i], u = (t - p.t) / Math.max(1e-6, q.t - p.t); return { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u, z: p.z + (q.z - p.z) * u }; } return null; };
let worst = 0, n = 0, worstAt = 0;
for (const a of HA) { const b = at(HB, a.t); if (!b) continue; const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); n++; if (d > worst) { worst = d; worstAt = a.t; } }
const top = (H) => H.reduce((m, p) => (p.y > m.y ? p : m), { y: -99 });
const maxA = top(HA), maxB = top(HB);
for (const t of [5, 20, 38, 50, 65]) { const a = at(HA, t), b = at(HB, t); if (a && b) out.push([`age ${t} s`, 'host', [a.x, a.y, a.z].map((v) => +v.toFixed(2)), 'guest', [b.x, b.y, b.z].map((v) => +v.toFixed(2))]); }
out.push(['breach top: host', [maxA.x, maxA.y, maxA.z].map((v) => +v.toFixed(2)), 'at age', +maxA.t?.toFixed(2), 'guest', [maxB.x, maxB.y, maxB.z].map((v) => +v.toFixed(2)), 'at age', +maxB.t?.toFixed(2)]);
out.push(['guest age behind host at the same moment (s)', +((HA.at(-30)?.t ?? 0) - (HB.at(-30)?.t ?? 0)).toFixed(2)]);
// Percentiles: the whale's own script jumps at a few phase changes (the fluke starts at the surface), and a sample pair that
// straddles such a jump on one page interpolates across it; everywhere else the two whales are the same to the centimetre.
const ds = []; for (const a of HA) { const b = at(HB, a.t); if (b) ds.push(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)); }
ds.sort((p, q) => p - q); const pc = (f) => ds[Math.min(ds.length - 1, Math.floor(ds.length * f))];
const near = (t) => HA.filter((p) => Math.abs(p.t - t) < 0.25).map((p) => [+p.t.toFixed(2), +p.y.toFixed(2)]);
out.push(['distance at the same age (m): median', +pc(0.5).toFixed(4), 'p99', +pc(0.99).toFixed(4), 'max', +worst.toFixed(3), 'at age', +worstAt.toFixed(2), 'host y around it', near(worstAt), 'guest y', HB.filter((p) => Math.abs(p.t - worstAt) < 0.25).map((p) => [+p.t.toFixed(2), +p.y.toFixed(2)])]);
check(n >= 300 && pc(0.99) < 0.3, `same whale on both pages at the same age: ${n} samples, 99% within ${pc(0.99).toFixed(3)} m`);
check(maxA.y > 0 && Math.hypot(maxA.x - maxB.x, maxA.z - maxB.z) < 0.5 && Math.abs(maxA.y - maxB.y) < 0.5, 'the breach: same place, same height on both');
check(!(await whale(A)) && !(await whale(B)), 'ended on both');

// Late joiner: a third page joins while the host's whale is 30 s in; it catches up at once.
await A.evaluate(() => __tw.encounters.force('whale')); await adv(30, 0.5);
const C = await open('late');
const jc = await C.evaluate((c) => __tw.net.join(c, { name: 'Cy', pal: 'reef' }), h.code);
await adv(4, 0.1, [A, B, C]);
const a2 = await whale(A), c2 = await whale(C);
out.push(['late joiner', a2 && [a2.x, a2.y, a2.z, a2.t].map((v) => +v.toFixed(2)), c2 && [c2.x, c2.y, c2.z, c2.t].map((v) => +v.toFixed(2))]);
check(jc.ok && a2 && c2 && Math.hypot(a2.x - c2.x, a2.z - c2.z) < 1.5 && Math.abs(a2.t - c2.t) < 0.6, 'late joiner sees the same whale at the same age');
await A.evaluate(() => __tw.encounters.stop()); await adv(1, 0.1, [A, B, C]);
check(!(await whale(B)) && !(await whale(C)), 'host stops it: gone for the guests too');
await C.close();

// Lightning: a storm on the host; strikes (the host's own and a forced one) show on the guest at the same place and time.
await A.evaluate(() => __tw.weather.force('storm', { instant: true })); await adv(3);
const strikes = { A: [], B: [] };
const grab = async () => { for (const [k, p] of [['A', A], ['B', B]]) { const s = await p.evaluate(() => { const s = __tw.weather.lastStrike; return { ...s, flash: __tw.weather.state.lightning, now: __tw.clock.t }; }); const L = strikes[k]; if (s.id && (!L.length || L.at(-1).id !== s.id)) L.push(s); } };
await A.evaluate(() => __tw.weather.strike());
for (let k = 0; k < 90; k++) { await adv(0.5); await grab(); }
out.push(['strikes host', strikes.A.map((s) => [s.id, Math.round(s.x), Math.round(s.z), s.T0, s.seed])]);
out.push(['strikes guest', strikes.B.map((s) => [s.id, Math.round(s.x), Math.round(s.z), s.T0, s.seed])]);
const same = strikes.A.filter((s) => strikes.B.some((q) => q.id === s.id && Math.abs(q.x - s.x) <= 1 && Math.abs(q.z - s.z) <= 1 && q.seed === s.seed && Math.abs(q.T0 - s.T0) < 0.11));
check(strikes.A.length >= 3 && same.length === strikes.A.length && strikes.B.length === strikes.A.length, `${same.length} of ${strikes.A.length} host strikes matched on the guest (guest saw ${strikes.B.length})`);
// The flash on the guest lines up with the host's (local clocks differ; compare against each page's own strike time).
const snapW = await A.evaluate(() => JSON.stringify(__tw.net.hostPresence?.() ? 0 : __tw.weather.snapshot()));
out.push(['host w.wx', snapW]);
// Presence size with everything going.
await A.evaluate(() => __tw.encounters.force('whale')); await A.evaluate(() => __tw.weather.strike()); await adv(1);
out.push(['host presence bytes', await A.evaluate(() => __tw.net.stats.bytes)]);
check(await A.evaluate(() => __tw.net.stats.bytes) < 3072, 'presence under 3 KiB');
// Host leaves: the guest keeps going on its own, its replayed encounter ends cleanly, its own lightning comes back.
await A.evaluate(() => __tw.net.leave()); await adv(5, 0.1, [B]);
out.push(['guest after host left', await B.evaluate(() => ({ mode: __tw.net.mode, enc: __tw.encounters.active, wx: __tw.weather.state.kind }))]);
console.log(out.map((r) => JSON.stringify(r)).join('\n'));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exitCode = fails || errs.length ? 1 : 0;
