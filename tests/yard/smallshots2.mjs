// node --import ./tests/zone/on-index.mjs tests/yard/smallshots2.mjs [filter] : the dinghy rowed up a mangrove canal, the skiff's
// poling platform with the player on it, both at night with their lamps, into p4shots/smallboats/. Prints what it measured.
import { open, ROOT } from '../zone/harness.mjs';
const filter = process.argv[2] || '';
const h = await open('index-mangrove.html', 'play=1&hour=10', { width: 1280, height: 720 });
const shot = async (name) => { await h.page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))))); await h.page.screenshot({ path: ROOT + 'p4shots/smallboats/' + name + '.png', timeout: 600000 }); };
const pre = `
const tw = window.__tw, { boat, camera, advance, player, yard, state, keys } = tw;
const Y = await import('./shipyard.js');
const allUp = (t) => { const o = {}; for (const k of Y.UP_KEYS) if (Y.partFits(t, k)) o[k] = Y.UPGRADES[k].levels.length; return o; };
const look = (dx, dy, dz, tx = 0, ty = 1, tz = 0, fov = 40) => {
  const hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
tw.freeze = true;
`;
if (!filter || 'platform'.includes(filter) || 'night'.includes(filter)) {
  const r = await h.page.evaluate(`(async () => { ${pre}
    yard.preview({ tier: 5, owned: [0, 5], up: allUp(5), look: {}, paid: {}, name: 'Sandpiper', cloth: 0 });
    state.g.time = 11 * 50; player.setMode('helm'); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.speed = 0; advance(1);
    const out = { helmQuiet: boat.biteQuiet(boat.position.x, boat.position.z) };
    tw.pressed.add('KeyE'); advance(0.1); tw.pressed.clear(); advance(1.5);
    out.mode = player.mode; const my = tw.crew.debug.my; my.lx = 0; my.lz = -2.92; advance(0.6);
    out.onPlatform = yard.onPlatform; out.playerUp = +(player.position.y - boat.position.y).toFixed(2);
    out.depthHere = -tw.world.groundAt(boat.position.x, boat.position.z); out.SHALLOW = Y.SKIFF_SHALLOW;
    look(4.6, 3.0, -7.4, 0, 1.5, -1.6, 42);
    return out; })()`);
  console.log('skiff platform', JSON.stringify(r));
  await shot('skiff-platform');
  const n = await h.page.evaluate(`(async () => { ${pre}
    state.g.time = 22.5 * 50; advance(3); look(-6.5, 2.4, -6, 0, 1.3, -0.6, 42); return { glass: boat.debug.model.lanternMat.color.r }; })()`);
  console.log('skiff night', JSON.stringify(n));
  await shot('skiff-night');
  const n2 = await h.page.evaluate(`(async () => { ${pre}
    yard.preview({ tier: 4, owned: [0, 4], up: allUp(4), look: {}, paid: {}, name: 'Minnow', cloth: 0 }); player.setMode('helm'); advance(3); look(-4.6, 1.9, -4.4, 0, 1.2, -1.6, 42); return {}; })()`);
  console.log('dinghy night', JSON.stringify(n2));
  await shot('dinghy-night');
}
if (!filter || 'canal'.includes(filter)) {
  const r = await h.page.evaluate(`(async () => { ${pre}
    tw.noRender = true; state.g.time = 10 * 50;
    const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
    yard.preview({ tier: 4, owned: [0, 4], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    boat.position.set(I.x - 300, 0, I.z - 104); boat.heading = Math.PI / 2; boat.speed = 0; player.setMode('helm');
    for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) advance(0.5);
    for (let k = 0; k < 20; k++) advance(0.5);
    const F = tw.mangroves.forests.find((f) => f.canals.length), Cn = F.canals[0], P = Cn.pts;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    const at = (s) => { s = Math.max(0, Math.min(Cn.len, s)); let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < s) i++; const u = (s - Cn.cum[i]) / Math.max(1e-6, Cn.cum[i + 1] - Cn.cum[i]); return [P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u]; };
    const along = (x, z) => { let best = 1e9, bs = 0; for (let i = 0; i < P.length - 1; i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, L2 = dx * dx + dz * dz, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)), d = Math.hypot(x - ax - dx * u, z - az - dz * u); if (d < best) { best = d; bs = Cn.cum[i] + Math.sqrt(L2) * u; } } return [bs, best]; };
    const [x0, z0] = at(3), [x1, z1] = at(8);
    boat.position.set(x0, 0, z0); boat.heading = Math.atan2(x1 - x0, z1 - z0); boat.speed = 0; player.setMode('helm'); advance(0.2);
    const t0 = tw.rowing.toggle(tw.clock.t); advance(1.2);
    let T = 0, s = 0; const goal = Math.min(Cn.len * 0.5, 40);
    while (T < 120) { const q = along(boat.position.x, boat.position.z); s = q[0]; if (s >= goal) break;
      const [tx, tz] = at(s + 8), err = wrap(Math.atan2(tx - boat.position.x, tz - boat.position.z) - boat.heading);
      keys.clear(); if (Math.abs(err) < 0.7) keys.add('KeyW'); if (err > 0.06) keys.add('KeyA'); else if (err < -0.06) keys.add('KeyD'); advance(1 / 15); T += 1 / 15; }
    const out = { canal: Cn.id, len: +Cn.len.toFixed(0), rowed: +s.toFixed(1), secs: +T.toFixed(0), kn: +(boat.speed * 1.944).toFixed(2), msg: t0.text, depth: +(-tw.world.groundAt(boat.position.x, boat.position.z)).toFixed(2) };
    keys.clear(); keys.add('KeyW'); tw.noRender = false; advance(0.4);
    look(1.2, 2.3, -6.2, 0, 0.9, 0.5, 48);
    return out; })()`);
  console.log('dinghy canal', JSON.stringify(r));
  await shot('dinghy-canal');
  await h.page.evaluate(`(async () => { ${pre} look(-3.4, 1.3, 3.6, 0, 0.8, -1.4, 46); })()`);
  await shot('dinghy-canal-bow');
}
console.log(h.errors.slice(0, 20).join('\n') || 'no console errors');
await h.close();
