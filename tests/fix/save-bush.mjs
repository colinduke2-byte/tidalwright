// Saves keep the anchor and reef; old saves still load; bushes are soft. One page (index-fix.html by default).
// node tests/fix/save-bush.mjs <port> [page]       screenshots in p4shots/fix/
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] || '8808', page = process.argv[3] || 'index-fix.html';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
const errs = [], out = [];
let fails = 0;
const check = (ok, what) => { out.push([ok ? 'PASS' : 'FAIL', what]); if (!ok) fails++; };
const p = await ctx.newPage();
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const load = async (q = '') => {
  await p.goto(`http://127.0.0.1:${port}/${page}?play=1${q}`);
  await p.waitForFunction(() => window.__tw && window.__tw.boat, null, { timeout: 120000 });
  await p.evaluate(() => { __tw.freeze = true; });
};
const rig = () => p.evaluate(() => ({ anchor: __tw.boat.anchorState, reef: __tw.boat.reef, status: __tw.boat.status, hoist: +__tw.boat.hoist.toFixed(2),
  boat: [+__tw.boat.position.x.toFixed(1), +__tw.boat.position.z.toFixed(1)], reefF: +__tw.boat.debug.st.reefF.toFixed(2) }));
const resume = () => p.evaluate(() => { const ok = __tw.state.load(); __tw.menu.onContinue(); return ok; });   // what the title's Continue does

// 1. Anchor down, two reefs in, save.
await load();
await p.evaluate(() => { localStorage.clear(); __tw.boat.speed = 0; });
const before = await rig();
const dropped = await p.evaluate(() => { __tw.boat.reef = 2; return __tw.boat.setAnchor(true); });
await p.evaluate(() => __tw.advance(8));
const saved = await rig();
await p.evaluate(() => __tw.state.save());
const raw = await p.evaluate(() => JSON.parse(localStorage.getItem('tidewright.save.v1')).world);
out.push(['start', before], ['anchor', dropped], ['saved', saved], ['save world block', raw]);
check(raw.boat.anchor === 1 && raw.boat.reef === 2, 'the save holds anchor 1 and reef 2');
// 2. Reload and continue: both come back, already done (anchor on the bottom, sails furled, reef tied in).
await load();
const fresh = await rig();
check(await resume(), 'the save loads');
const back = await rig();
await p.evaluate(() => __tw.advance(6));
const later = await rig();
out.push(['reloaded (before continue)', fresh], ['continued', back], ['6 s later', later]);
check(back.anchor === 'set' && back.reef === 2 && back.reefF === 0.3 && back.hoist === 0, 'anchor set and reef 2 restored at once');
check(later.anchor === 'set' && later.reef === 2 && Math.hypot(later.boat[0] - saved.boat[0], later.boat[1] - saved.boat[1]) < 8, 'still at anchor where she was saved');
await p.evaluate(() => { __tw.noRender = false; }); await p.waitForTimeout(1500);
await p.screenshot({ path: 'p4shots/fix/save-restored.png' });
// Weigh anchor and shake the reefs out, save, reload: up and full sail.
await p.evaluate(() => { __tw.boat.setAnchor(false); __tw.boat.reef = 0; __tw.advance(25); __tw.state.save(); });
await load(); await resume();
const up = await rig(); out.push(['anchor weighed, reefs out, reloaded', up]);
check(up.anchor === 'up' && up.reef === 0, 'anchor up and full sail restored');
// 3. An old save (Phase 3: no anchor or reef fields) still loads: anchor up, full sail, boat where it was.
await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); g.world.boat = { x: 31.5, z: -60.25, heading: 1.2 }; localStorage.setItem('tidewright.save.v1', JSON.stringify(g)); });
await load(); const okOld = await resume();
const old = await rig(); out.push(['old save', okOld, old]);
check(okOld && old.anchor === 'up' && old.reef === 0 && old.boat[0] === 31.5 && old.boat[1] === -60.3, 'an old save loads: anchor up, no reef');
// A save with nonsense in those fields is ignored safely.
await p.evaluate(() => { const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); g.world.boat.reef = 'x'; g.world.boat.anchor = { a: 1 }; localStorage.setItem('tidewright.save.v1', JSON.stringify(g)); });
await load(); const okBad = await resume(); const bad = await rig();
check(okBad && bad.anchor === 'up' && bad.reef === 0, 'bad anchor/reef values are ignored');
// New game after a save at anchor: anchor up, full sail.
await p.evaluate(() => { __tw.boat.speed = 0; __tw.boat.reef = 3; __tw.boat.setAnchor(true); __tw.advance(3); __tw.state.newGame(); __tw.menu.onNewGame(); document.querySelector('.twk [data-act="done"]')?.click(); });   // Set sail: the sailor maker (char-ui.js) opens on a new game
const ng = await rig(); check(ng.anchor === 'up' && ng.reef === 0, 'a new game starts with the anchor up and full sail');

// 4. Bushes: walk straight through one; the leaves part; she is slowed a little, not stopped.
await load('&mode=walk');
const bushes = await p.evaluate(() => __tw.world.obstacles.filter((o) => o.bush).map((o) => ({ x: o.x, z: o.z, r: o.r, g: __tw.world.groundAt(o.x, o.z) })));
out.push(['bushes', bushes.length]);
// Pick a bush on open level ground with no other obstacle within 4 m of the walk line.
const pick = await p.evaluate((B) => {
  const all = __tw.world.obstacles.concat(), boxes = __tw.world.boxes;
  for (const b of B) for (const a of [0, 1.57, 3.14, 4.71, 0.8, 2.4]) {
    const dx = Math.sin(a), dz = Math.cos(a), sx = b.x - dx * 6, sz = b.z - dz * 6;
    let ok = true;
    for (let u = 0; u <= 12 && ok; u += 0.5) {
      const x = sx + dx * u, z = sz + dz * u, g = __tw.world.walkHeight(x, z);
      if (g < 0.3 || Math.abs(g - b.g) > 1.2) ok = false;
      for (const o of all) if (o !== b && !(o.bush && Math.hypot(o.x - b.x, o.z - b.z) < 0.01) && Math.hypot(o.x - x, o.z - z) < o.r + 1.2) ok = false;
      for (const q of boxes) if (Math.hypot(q.x - x, q.z - z) < Math.max(q.hw, q.hd) + 1.5) ok = false;
    }
    if (ok) return { ...b, a, sx, sz, dx, dz };
  }
  return null;
}, bushes);
out.push(['bush picked', pick]);
check(!!pick, 'found a bush with a clear walk line');
if (pick) {
  const walk = (x, z, a) => p.evaluate(({ x, z, a }) => {
    __twTeleport(x, z, 'walk', null, a); __tw.cam.yaw = a;
    const P = __tw.player, rec = [];
    __tw.keys.add('KeyW');
    for (let i = 0; i < 90; i++) {
      __tw.advance(1 / 30);
      rec.push([P.position.x, P.position.z]);
    }
    __tw.keys.delete('KeyW');
    return { rec, mode: P.mode };
  }, { x, z, a });
  const thru = await walk(pick.sx, pick.sz, pick.a);
  // Same walk on the same line shifted 5 m sideways (no bush) for the speed without one.
  const free = await walk(pick.sx + pick.dz * 5, pick.sz - pick.dx * 5, pick.a);
  const along = (rec, x0, z0) => rec.map(([x, z]) => (x - x0) * pick.dx + (z - z0) * pick.dz);
  const sa = along(thru.rec, pick.sx, pick.sz), sf = along(free.rec, pick.sx + pick.dz * 5, pick.sz - pick.dx * 5);
  const minD = Math.min(...thru.rec.map(([x, z]) => Math.hypot(x - pick.x, z - pick.z)));
  // speed while inside the bush vs at the same stretch in the open
  const inside = []; for (let i = 1; i < thru.rec.length; i++) if (Math.hypot(thru.rec[i][0] - pick.x, thru.rec[i][1] - pick.z) < pick.r + 0.35) inside.push(i);
  const vIn = inside.length ? (sa[inside.at(-1)] - sa[inside[0] - 1]) / (inside.length / 30) : 0;
  const vFree = inside.length ? (sf[inside.at(-1)] - sf[inside[0] - 1]) / (inside.length / 30) : 0;
  out.push(['through the bush: travelled m', +sa.at(-1).toFixed(2), 'open ground m', +sf.at(-1).toFixed(2), 'closest to bush centre m', +minD.toFixed(2), 'speed inside', +vIn.toFixed(2), 'same stretch in the open', +vFree.toFixed(2)]);
  check(minD < 0.3 && sa.at(-1) > 6 + pick.r + 0.35, 'walked right through the bush and out the other side');
  check(vIn > 0.55 * vFree && vIn < 0.92 * vFree, `slowed a little inside (${(100 * (1 - vIn / vFree)).toFixed(0)}% slower), not stopped`);
  // The leaves part: the push uniform rises while in it and springs back after.
  const sway = await p.evaluate(({ x, z, a, b }) => {
    __twTeleport(x, z, 'walk', null, a); __tw.cam.yaw = a; const U = [];
    __tw.keys.add('KeyW');
    for (let i = 0; i < 170; i++) { if (i === 110) __tw.keys.delete('KeyW'); __tw.advance(1 / 30); U.push(+__tw.world.bushPush.z.toFixed(3)); }
    return U;
  }, { x: pick.sx, z: pick.sz, a: pick.a, b: pick });
  out.push(['leaf push (m) every 1/30 s', sway.filter((v, i) => i % 6 === 0)]);
  check(Math.max(...sway) > 0.2 && Math.min(...sway) < -0.01 && Math.abs(sway.at(-1)) < 0.02, 'the bush parts, wobbles back past upright and settles once she is out');
  // Screenshot standing in the bush.
  await p.evaluate(({ x, z, a }) => { __twTeleport(x, z, 'walk', null, a + Math.PI); __tw.cam.yaw = a; __tw.keys.add('KeyW'); __tw.advance(0.4); __tw.keys.delete('KeyW'); __tw.noRender = false; }, { x: pick.x - pick.dx * 0.9, z: pick.z - pick.dz * 0.9, a: pick.a });
  await p.waitForTimeout(1200); await p.screenshot({ path: 'p4shots/fix/bush-walk.png' });
  // The market and placement code still see the bush as an obstacle.
  check(await p.evaluate((b) => __tw.world.obstaclesNear(b.x, b.z, 0.5).some((o) => o.bush), pick), 'obstaclesNear still lists the bush');
}
console.log(out.map((r) => JSON.stringify(r)).join('\n'));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exitCode = fails || errs.length ? 1 : 0;
