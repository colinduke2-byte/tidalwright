// Agent T: walk the Emberpeak trail end to end (and back down) with the real player controller (W key, camera yaw
// toward a point a few metres along the trail). Reports progress, time, the steepest step and any "too steep" blocks.
import { open } from '../zone/harness.mjs';
const T = await open('index-isle4.html', 'play=1');
await T.page.waitForTimeout(1500);
const res = await T.ev(async () => {
  const tw = __tw, E = tw.isle.ember, P = E.plan.trail, pts = P.pts, ys = P.ys, n = pts.length;
  tw.freeze = true; tw.state.g.time = 0.45 * 1200;
  const run = async (dir) => {
    const i0 = dir > 0 ? 0 : n - 1, iEnd = dir > 0 ? n - 1 : 0;
    __twTeleport(pts[i0][0], pts[i0][1], 'walk', null, 0);
    tw.keys.clear(); tw.keys.add('KeyW');
    let best = i0, stuck = 0, steps = 0, maxOff = 0, blocks = 0, swim = 0, lastP = null, minY = 1e9, maxY = -1e9, bridge = 0;
    for (; steps < 3000; steps++) {
      const p = tw.player.position;
      // nearest sample near our progress
      let bi = best, bd = 1e9;
      for (let k = Math.max(0, best - 12); k <= Math.min(n - 1, best + 12); k++) { const d = Math.hypot(p.x - pts[k][0], p.z - pts[k][1]); if (d < bd) { bd = d; bi = k; } }
      if ((iEnd - bi) * dir < (iEnd - best) * dir) best = bi;
      maxOff = Math.max(maxOff, bd);
      if (Math.abs(best - iEnd) <= 1 && bd < 2.5) break;
      const look = Math.max(0, Math.min(n - 1, best + dir * 2)), tx = pts[look][0], tz = pts[look][1];
      tw.cam.reset(Math.atan2(tx - p.x, tz - p.z));
      const before = p.clone();
      tw.advance(0.2);
      if (tw.player.mode !== 'walk') { swim++; }
      if (tw.player.message && /steep/i.test(tw.player.message) && tw.clock.t - tw.player.messageAt < 0.25) blocks++;
      if (before.distanceTo(tw.player.position) < 0.05) stuck++; else stuck = 0;
      if (stuck > 25) break;
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      if (Math.abs(p.x - E.plan.bridge?.x) < 7 && Math.abs(p.z - E.plan.bridge?.z) < 7) bridge = Math.max(bridge, 1);
    }
    tw.keys.clear();
    const p = tw.player.position;
    return { dir, reached: Math.abs(best - iEnd) <= 1, best, n, simSeconds: +(steps * 0.2).toFixed(1), maxOff: +maxOff.toFixed(2), blocks, stuck, swim,
      end: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], minY: +minY.toFixed(1), maxY: +maxY.toFixed(1), bridge };
  };
  const up = await run(1);
  const lake = { found: tw.isle.ember.places[1].found, trail: tw.isle.ember.places[0].found };
  const down = await run(-1);
  return { up, down, lake, bridge: E.plan.bridge && { x: E.plan.bridge.x, z: E.plan.bridge.z, y: E.plan.bridge.y } };
});
console.log(JSON.stringify(res, null, 1));
console.log('errors', T.errors.length, T.errors.slice(0, 5));
// Every check prints PASS or FAIL, and any FAIL makes the test exit non-zero.
const checks = [];
for (const r of [res.up, res.down]) {
  const w = r.dir > 0 ? 'up' : 'down';
  checks.push([`${w}: walker reached the end of the trail (best ${r.best} of ${r.n - 1})`, r.reached]);
  checks.push([`${w}: no "too steep" blocks (${r.blocks})`, r.blocks === 0]);
  checks.push([`${w}: never left walk mode (${r.swim})`, r.swim === 0]);
  if (res.bridge) checks.push([`${w}: crossed the bridge`, r.bridge === 1]);
}
checks.push(['the walk up found the crater lake', res.lake.found === true]);
checks.push([`no console errors (${T.errors.length})`, T.errors.length === 0]);
let fails = 0;
for (const [name, ok] of checks) { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) fails++; }
console.log(fails ? `FAIL: ${fails} of ${checks.length} checks failed` : `PASS: all ${checks.length} checks`);
await T.close();
process.exit(fails ? 1 : 0);
