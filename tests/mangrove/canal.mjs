// Canal navigability (agent U): node tests/mangrove/canal.mjs [page]
// Loads index-mangrove.html, waits for the Tangle Isles to stream in, then for every canal ships the oars at its mouth and
// rows it start to end with a simple autopilot (W, and A/D toward a point 8 m ahead on the centre line). Counts groundings
// (the hull touching mud or prop roots), time and mean speed, and the closest the hull centre came to a trunk. Then: rows
// straight at a bank (the roots must stop her short of the trunks), and sails into a canal (the branches must snag her).
import { open } from '../zone/harness.mjs';
const PAGE = process.argv[2] || 'index-mangrove.html';
const h = await open(PAGE, 'play=1&hour=10');
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.boat.heading = Math.PI / 2; tw.boat.speed = 0; tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 20; k++) tw.advance(0.5);   // tiles settle
});
const info = await h.ev(() => { const F = window.__tw.mangroves.forests.find((f) => f.canals.length); return F ? { stands: F.stats.stands, canals: F.canals.map((c) => ({ id: c.id, name: c.name, len: c.len })) } : null; });
check(!!info, `forest loaded: ${info ? info.stands + ' stands, canals ' + info.canals.map((c) => `${c.id} ${c.len.toFixed(0)} m`).join(', ') : 'no forest'}`);
if (info) {
  for (const C of info.canals) {
    const r = await h.ev(({ id }) => {
      const tw = window.__tw, B = tw.boat, F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals.find((c) => c.id === id), P = Cn.pts, keys = tw.keys;
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const at = (s) => { s = Math.max(0, Math.min(Cn.len, s)); let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < s) i++; const u = (s - Cn.cum[i]) / Math.max(1e-6, Cn.cum[i + 1] - Cn.cum[i]); return [P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u]; };
      const along = (x, z) => { let best = 1e9, bs = 0; for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = (ax + dx * u - x) ** 2 + (az + dz * u - z) ** 2; if (d < best) { best = d; bs = Cn.cum[i] + u * Math.sqrt(L2); } } return [bs, Math.sqrt(best)]; };
      // start: on the centre line 3 m in, heading along it, oars out
      const [x0, z0] = at(3), [x1, z1] = at(8);
      if (tw.rowing.out) tw.rowing.toggle(0);
      B.position.set(x0, 0, z0); B.heading = Math.atan2(x1 - x0, z1 - z0); B.speed = 0; B.debug.st.yawRate = 0; B.debug.st.lee = 0;
      tw.player.setMode('helm'); tw.advance(0.2);
      tw.rowing.toggle(tw.clock.t); tw.advance(1.2);
      let hits = 0, lastBump = 0, T = 0, minTrunk = 1e9, maxOff = 0, done = false; const tMax = Cn.len / 0.7 + 40;
      while (T < tMax) {
        const [s, off] = along(B.position.x, B.position.z); maxOff = Math.max(maxOff, off);
        if (s >= Cn.len - 2.5) { done = true; break; }
        const [tx, tz] = at(s + 8), err = wrap(Math.atan2(tx - B.position.x, tz - B.position.z) - B.heading);
        keys.clear(); if (Math.abs(err) < 0.7) keys.add('KeyW'); if (err > 0.06) keys.add('KeyA'); else if (err < -0.06) keys.add('KeyD');
        tw.advance(1 / 15); T += 1 / 15;
        const bump = B.debug.st.bump; if (bump > lastBump + 0.3) hits++; lastBump = bump;
        for (const st of F.stands) { const d = Math.hypot(st.x - B.position.x, st.z - B.position.z) - (st.trunk ?? 0.22 * st.s); if (d < minTrunk) minTrunk = d; }
      }
      keys.clear(); tw.advance(0.5);
      return { done, T, hits, minTrunk, maxOff, speed: Cn.len / T };
    }, C);
    check(r.done && r.hits <= 2 && r.minTrunk > 0.9, `${C.name}: rowed ${C.len.toFixed(0)} m start to end in ${r.T.toFixed(0)} s (${r.speed.toFixed(2)} m/s), ${r.hits} groundings, closest trunk ${r.minTrunk.toFixed(2)} m from the hull centre, widest ${r.maxOff.toFixed(1)} m off the centre line${r.done ? '' : ' (DID NOT FINISH)'}`);
  }
  // rows straight at a bank: the roots stop her
  const bank = await h.ev(() => {
    const tw = window.__tw, B = tw.boat, F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals[0], P = Cn.pts, keys = tw.keys;
    const i = Math.floor(P.length * 0.35), tx = P[i + 1][0] - P[i][0], tz = P[i + 1][1] - P[i][1], L = Math.hypot(tx, tz);
    B.position.set(P[i][0], 0, P[i][1]); B.heading = Math.atan2(-tz / L, tx / L); B.speed = 0;   // across the canal
    if (!tw.rowing.out) tw.rowing.toggle(0);
    let minTrunk = 1e9, hit = false; keys.clear(); keys.add('KeyW');
    for (let k = 0; k < 20 * 15; k++) {
      tw.advance(1 / 15); if (B.debug.st.bump > 0.3) hit = true;
      const fx = Math.sin(B.heading), fz = Math.cos(B.heading);
      for (const st of F.stands) for (const o of [3.3, 0, -3.1]) { const d = Math.hypot(st.x - B.position.x - fx * o, st.z - B.position.z - fz * o); if (d < minTrunk) minTrunk = d; }
    }
    keys.clear(); return { hit, minTrunk };
  });
  check(bank.hit && bank.minTrunk > 0.8, `rowing into the bank: stopped by the roots (${bank.hit ? 'hit' : 'no hit'}), hull centre line stays ${bank.minTrunk.toFixed(2)} m from the nearest trunk`);
  // sails up into a canal: the branches snag
  const snag = await h.ev(() => {
    const tw = window.__tw, B = tw.boat, F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals[2], P = Cn.pts;
    // the canal rows above take about 15 game hours, so the hour (and with it the tide and the wind) at this point depended on how long they took:
    // pin the clock to 10:00 (where the test starts, tide read from it too) and the weather to calm, so the check is repeatable
    tw.state.g.time = 10 * 50; tw.weather.force('calm', { instant: true }); tw.advance(1);
    if (tw.rowing.out) tw.rowing.toggle(0);
    const i = 4; B.position.set(P[i][0], 0, P[i][1]); B.heading = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
    tw.advance(2); B.speed = 2.6; const v0 = B.speed; tw.advance(2);
    return { v0, v1: B.speed, msg: tw.player.message };
  });
  check(snag.v1 < 1.2, `sailing into a canal: ${snag.v0.toFixed(1)} -> ${snag.v1.toFixed(2)} m/s in 2 s, message "${snag.msg}"`);
}
check(h.errors.length === 0, `console errors: ${h.errors.length ? h.errors.join(' | ') : 'none'}`);
await h.close();
console.log(fails ? `${fails} check(s) failed` : 'all canal checks pass');
process.exitCode = fails ? 1 : 0;
