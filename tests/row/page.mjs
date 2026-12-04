// The bigger boats rowing in the real page (agent U, Phase 5): node --import ./tests/zone/on-index.mjs tests/row/page.mjs
// Integration check of what the node tests cannot see: the shipyard switching boats, the oars drawn on each hull, the helm's message on screen, the
// whole game loop. Each boat is bought at the shipyard, put in Heron Run and rowed 20 s; then the schooner is rowed at the mouth of Eel Cut (too
// narrow for her) and the three-masted schooner at Firefly Reach.
import { open } from '../zone/harness.mjs';
const h = await open('index-mangrove.html', 'play=1&hour=10');
let fails = 0;
const check = (ok, text) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`); if (!ok) fails++; };
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.boat.heading = Math.PI / 2; tw.boat.speed = 0; tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 20; k++) tw.advance(0.5);
  tw.state.g.money = 1e6; tw.yard.open({ x: 0, z: 0, r: 1e9, name: 'the test harbour' }); tw.yard.close();
});
const info = await h.ev(() => window.__tw.mangroves.forests.find((f) => f.canals.length).canals.map((c) => ({ id: c.id, name: c.name, pinch: c.pinch })));
check(info.every((c) => c.pinch > 3), `the page's forest has pinches: ${info.map((c) => `${c.name} ${c.pinch.toFixed(1)}`).join(', ')}`);
const put = (tier, id, s) => h.ev(({ tier, id, s }) => {
  const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals.find((c) => c.id === id), P = Cn.pts;
  if (tw.rowing.out) tw.rowing.toggle(0);
  const r = tw.yard.buyTier(tier); tw.advance(0.8);
  let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < s) i++;
  const u = (s - Cn.cum[i]) / (Cn.cum[i + 1] - Cn.cum[i]);
  tw.boat.position.set(P[i][0] + (P[i + 1][0] - P[i][0]) * u, 0, P[i][1] + (P[i + 1][1] - P[i][1]) * u); tw.boat.heading = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); tw.boat.speed = 0; tw.boat.debug.st.yawRate = 0;
  tw.player.setMode('helm'); tw.advance(0.3);
  const t = tw.rowing.toggle(tw.clock.t); tw.advance(1.5);
  return { bought: r.ok || r.reason, toggle: t.text, tier: tw.rowing.tier, hullShape: !!tw.boat.hullShape };
}, { tier, id, s });
for (const tier of [0, 1, 2, 3]) {
  const p = await put(tier, 'heron', 150);
  const r = await h.ev(() => {
    const tw = window.__tw, B = tw.boat, x0 = B.position.x, z0 = B.position.z; tw.keys.clear(); tw.keys.add('KeyW');
    const F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals.find((c) => c.id === 'heron'), P = Cn.pts, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    let vis = 0; for (let k = 0; k < 200; k++) {   // steer for a point 10 m ahead on the centre line
      let bi = 0, bd = 1e9; P.forEach((q, i) => { const d = Math.hypot(q[0] - B.position.x, q[1] - B.position.z); if (d < bd) { bd = d; bi = i; } });
      const q = P[Math.min(P.length - 1, bi + 3)], er = wrap(Math.atan2(q[0] - B.position.x, q[1] - B.position.z) - B.heading);
      tw.keys.clear(); if (Math.abs(er) < 0.7) tw.keys.add('KeyW'); if (er > 0.06) tw.keys.add('KeyA'); else if (er < -0.06) tw.keys.add('KeyD'); tw.advance(0.1);
    }
    vis = tw.rowing.debug.oars.filter((o) => o.visible).length; const sp = B.speed;
    tw.keys.clear(); tw.advance(0.2);
    return { moved: Math.hypot(B.position.x - x0, B.position.z - z0), vis, sp, tier: tw.rowing.tier, msg: tw.player.message };
  });
  check(p.tier === tier && r.vis === (tier + 1) * 2 && r.moved > 6 && r.sp > 0.3, `tier ${tier}: ${p.toggle} ${r.vis} oars out, rowed ${r.moved.toFixed(1)} m in 20 s (${r.sp.toFixed(2)} m/s)`);
}
for (const [tier, id, name] of [[2, 'eel', 'Eel Cut'], [3, 'lantern', 'Firefly Reach']]) {
  await put(tier, id, 0);
  const res = await h.ev(({ id, tier }) => {
    const tw = window.__tw, B = tw.boat, F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals.find((c) => c.id === id), P = Cn.pts;
    const dx = P[1][0] - P[0][0], dz = P[1][1] - P[0][1], dl = Math.hypot(dx, dz), back = [3.3 + 9.7, 3.3 + 13.7][tier === 2 ? 0 : 1] + 8;
    B.position.set(P[0][0] - dx / dl * back, 0, P[0][1] - dz / dl * back); B.heading = Math.atan2(dx, dz); B.speed = 0; B.debug.st.yawRate = 0; tw.advance(0.3);
    tw.keys.clear(); tw.keys.add('KeyW'); let msg = '';
    for (let k = 0; k < 400; k++) { tw.advance(0.1); const m = tw.player.message; if (m && /too narrow/.test(m)) msg = m; }
    tw.keys.clear(); tw.advance(0.2);
    let along = 1e9; for (const q of P) along = Math.min(along, Math.hypot(q[0] - B.position.x, q[1] - B.position.z));
    return { msg, d: Math.hypot(B.position.x - P[0][0], B.position.z - P[0][1]), pinch: Cn.pinch };
  }, { id, tier });
  check(/too narrow/.test(res.msg) && (res.msg.includes(name) || (id === 'lantern' && res.msg.includes('Eel Cut'))),   // (Firefly Reach's mouth is Eel Cut's far end: she may meet that first)
     `tier ${tier}: rowing at ${name} the helm reads "${res.msg}"`);
}
check(h.errors.length === 0, `console errors: ${h.errors.length ? h.errors.slice(0, 3).join(' | ') : 'none'}`);
await h.close();
console.log(fails ? `${fails} check(s) failed` : 'all page checks pass');
process.exitCode = fails ? 1 : 0;
