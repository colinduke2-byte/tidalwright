// node tests/kelp/numbers.mjs : numeric checks for kelpforest.js and bluewater.js (push field, swim and boat slow-down,
// hidden items found and saved, places listed, blue water factor, depth record, gauge, colliders). Exit code 1 on failure.
import { open } from '../dive/harness.mjs';
const h = await open('index-kelp.html', 'play=1&hour=11');
let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

// ---- push field
const push = await h.ev(() => {
  const tw = __tw, K = tw.kelp, c = K.clearings[0];
  // a dense spot near the cathedral
  let best = null; for (let a = 0; a < 6.28; a += 0.3) for (let d = 25; d < 70; d += 5) { const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d, k = K.density(x, z); if (!best || k > best.k) best = { x, z, k }; }
  __twTeleport(best.x, best.z, 'dive', -8, 0, 0); tw.advance(1);
  const p = tw.player.position, P0 = K.pushes[0];
  const o1 = K.offsetAt(p.x + 0.5, p.y, p.z, 0.5, 0, p.x + 0.5, p.z, 18, {}), sw = K.offsetAt(p.x + 0.5, p.y, p.z, 0.5, 0, p.x + 0.5, p.z, 18, {});
  // push alone = offset minus the sway part (same t): compare against a point far from any push
  const far = K.offsetAt(p.x + 4, p.y, p.z, 0.5, 0, p.x + 0.5, p.z, 18, {});
  const base = K.offsetAt(p.x + 0.5, p.y + 500, p.z, 0.5, 0, p.x + 0.5, p.z, 18, {});
  const atBase = K.offsetAt(p.x + 0.5, p.y, p.z, 0.0, 0, p.x + 0.5, p.z, 18, {});
  // the push acts at the swayed point, so it points from the diver to (0.5 + sway.x, sway.z)
  const ex = 0.5 + base.x, ez = base.z, el = Math.hypot(ex, ez), px = o1.x - base.x, pz = o1.z - base.z, pl = Math.hypot(px, pz);
  return { dens: best.k, P0: [P0.x - p.x, P0.y - p.y, P0.z - p.z, P0.w], pushX: px, pushZ: pz, push: pl, cos: pl > 0 ? (px * ex + pz * ez) / (pl * el) : 0, farX: far.x - base.x, holdX: atBase.x };
});
ok('push slot follows the diver', Math.abs(push.P0[0]) < 1e-3 && Math.abs(push.P0[1]) < 1e-3 && push.P0[3] === 1.5, JSON.stringify(push.P0));
ok('kelp 0.5 m beside the diver is pushed straight away from the diver by > 0.6 m', push.push > 0.6 && push.cos > 0.98, `push ${push.push.toFixed(2)} m (x ${push.pushX.toFixed(2)}, z ${push.pushZ.toFixed(2)}), direction cosine ${push.cos.toFixed(3)}`);
ok('kelp 4 m away is not pushed', Math.abs(push.farX) < 0.1, push.farX.toFixed(3));
ok('the holdfast stays put', Math.abs(push.holdX) < 1e-6, String(push.holdX));
const shader = await h.ev(() => { let src = ''; __tw.scene.traverse((o) => { if (o.name === 'kelp-near' && o.material) src = o.material.onBeforeCompile.toString(); }); return src.length; });
ok('kelp material has the push shader', shader > 0);

// ---- swim slow-down: the same swim (W held, level) in thick kelp and in a clearing
const swim = await h.ev(() => {
  const tw = __tw, K = tw.kelp, c = K.clearings[0];
  function run(x, z, yaw) {
    __twTeleport(x, z, 'dive', c.g + 5, yaw, 0.0); tw.player.velocity.set(0, 0, 0); tw.advance(0.3);
    tw.keys.add('KeyW'); tw.advance(2.5);
    const a = tw.player.position.clone(); tw.advance(2); const b = tw.player.position.clone(); tw.keys.delete('KeyW');
    let dsum = 0; for (let k = 0; k <= 10; k++) dsum += K.density(a.x + (b.x - a.x) * k / 10, a.z + (b.z - a.z) * k / 10);
    return { v: Math.hypot(b.x - a.x, b.z - a.z) / 2, dens: dsum / 11 };
  }
  // thick kelp: search a straight 14 m line that stays dense
  let best = null;
  for (let a = 0; a < 6.28; a += 0.4) for (let d = 30; d < 90; d += 6) for (let yaw = 0; yaw < 6.28; yaw += 0.8) {
    const x = c.x + Math.sin(a) * d, z = c.z + Math.cos(a) * d; let m = 1;
    for (let k = 0; k <= 7; k++) m = Math.min(m, K.density(x + Math.sin(yaw) * k * 2, z + Math.cos(yaw) * k * 2));
    if (!best || m > best.m) best = { x, z, yaw, m };
  }
  const dense = run(best.x, best.z, best.yaw);
  const clear = run(c.x - Math.sin(best.yaw) * 7, c.z - Math.cos(best.yaw) * 7, best.yaw);
  return { dense, clear, line: best.m };
});
ok('swimming through thick kelp is slower', swim.dense.v < swim.clear.v * 0.93 && swim.dense.v > swim.clear.v * 0.7,
  `kelp ${swim.dense.v.toFixed(2)} m/s (density ${swim.dense.dens.toFixed(2)}) vs clearing ${swim.clear.v.toFixed(2)} m/s (density ${swim.clear.dens.toFixed(2)}): ${Math.round((1 - swim.dense.v / swim.clear.v) * 100)}% slower`);

// ---- the boat slows in the canopy
const boat = await h.ev(() => {
  const tw = __tw, K = tw.kelp, c = K.clearings[0], B = tw.boat;
  function run(x, z) { B.position.set(x, 0, z); B.heading = 1.0; tw.player.setMode('helm'); B.speed = 4; tw.advance(3); return { v: B.speed, d: K.density(x, z) }; }
  let dense = null; for (let a = 0; a < 6.28; a += 0.2) { const x = c.x + Math.sin(a) * 45, z = c.z + Math.cos(a) * 45, k = K.density(x, z); if (!dense || k > dense.k) dense = { x, z, k }; }
  const a = run(dense.x, dense.z), b = run(-5800, -1900);
  return { kelp: a, open: b };
});
ok('the boat slows in the canopy mats', boat.kelp.v < boat.open.v - 0.15, `after 3 s from 4 m/s: kelp ${boat.kelp.v.toFixed(2)} m/s (density ${boat.kelp.d.toFixed(2)}), open water ${boat.open.v.toFixed(2)} m/s`);

// ---- hidden items: found, taken, saved
const items = await h.ev(() => {
  const tw = __tw, K = tw.kelp, S = tw.state, out = [];
  S.g.bag.length = 0; S.g.upgrades.bag = 3;
  for (const it of K.items) {
    __twTeleport(it.x - 1.2, it.z, 'dive', it.y + 0.6, Math.PI / 2, 0.3); tw.advance(0.2); K.buildNow(it.x, it.z); tw.player.position.set(it.x - 1.2, it.y + 0.6, it.z); tw.advance(0.3);
    const near = K.near && K.near.id;
    const money0 = S.g.money;
    tw.pressed.add('KeyE'); tw.advance(0.1);
    out.push({ id: it.id, near, found: !!S.g.found[it.id], inBag: S.g.bag.some((b) => b.speciesId === 'loot-' + it.loot), money: S.g.money - money0, mesh: !!it.mesh });
  }
  S.save();
  const saved = JSON.parse(localStorage.getItem('tidewright.save.v1') || '{}');
  return { out, savedIds: Object.keys(saved.found || {}).filter((k) => k.startsWith('kelp-')), bag: S.g.bag.map((b) => b.name) };
});
for (const r of items.out) ok(`take ${r.id}`, r.near === r.id && r.found && r.inBag && !r.mesh, JSON.stringify(r));
ok('pickups saved in state.g.found', items.out.every((r) => items.savedIds.includes(r.id)), items.savedIds.join(' '));
console.log('  bag:', items.bag.join(', '));
// prices: the market buys them
const prices = await h.ev(async () => { const m = await import('/market.js'); return ['lobster', 'diveknife', 'abalone', 'spyglass'].map((k) => (m.PRICES['loot-' + k] || {}).base); });
ok('the market has prices for the kelp finds', prices.every((p) => p > 0), prices.join(' '));

// ---- places: found on visiting, listed for the journal
const places = await h.ev(() => {
  const tw = __tw, K = tw.kelp, c = K.clearings[0];
  __twTeleport(c.x, c.z, 'dive', c.g + 4, 0, 0.2); tw.advance(1);
  const listed = tw.discoveries.places.filter((p) => p.id.startsWith('kelp-')).map((p) => [p.id, p.found]);
  return { cathedral: !!tw.state.g.found['place:kelp-cathedral'], listed };
});
ok('the kelp cathedral is found on entering it', places.cathedral);
ok('kelp places listed in discoveries.places (journal)', places.listed.length === 3, JSON.stringify(places.listed));

// ---- reload: nothing respawns
await h.page.reload();
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
const reload = await h.ev(() => {
  const tw = __tw; tw.freeze = true; const okLoad = tw.state.load();
  const K = tw.kelp; for (const it of K.items) K.buildNow(it.x, it.z);
  return { okLoad, meshes: K.items.filter((i) => i.mesh).map((i) => i.id), found: K.items.map((i) => K.isFound(i.id)), cath: K.isFound('kelp-cathedral') };
});
ok('after reload the taken items stay taken', reload.okLoad && reload.meshes.length === 0 && reload.found.every(Boolean) && reload.cath, JSON.stringify(reload));

// ---- colliders
const col = await h.ev(() => { const K = __tw.kelp, it = K.items.find((i) => i.id === 'kelp-tinbox'); if (!it) return null; K.buildNow(it.x, it.z);
  const p = new (__tw.camera.position.constructor)(it.x, it.y + 0.3, it.z); const moved = K.collide(p, 0.45); return { moved, d: Math.hypot(p.x - it.x, p.z - it.z), solid: K.solidAt(it.x, it.y + 0.3, it.z) }; });
ok('the rowboat is solid for the diver and the camera', col && col.moved && col.solid, JSON.stringify(col));

// ---- blue water
const bw = await h.ev(() => {
  const tw = __tw, B = tw.bluewater, S = tw.state;
  __twTeleport(-5600, -1900, 'dive', -14, 0.4, 0.2); tw.advance(6);
  const f1 = B.factor, sea = B.seaDepth, veil = B.debug.veil.visible, vy = B.stats.veilY, fogDn = tw.dive.debug.backdrop.material.uniforms.uFog.value[2].toArray();
  __twTeleport(c0().x, c0().z, 'dive', -8, 0, 0.2); tw.advance(6);
  const f2 = B.factor;
  function c0() { return tw.kelp.clearings[0]; }
  // depth record and the gauge
  S.g.stats.deepest = 0;
  __twTeleport(-5600, -1900, 'dive', -23, 0.4, 0.2); tw.advance(0.5);
  const best = B.best, g0 = { ...B.gauge };
  S.g.upgrades.fins = 3; tw.advance(0.4); const g1 = { ...B.gauge };
  S.g.upgrades.fins = 0;
  return { f1, f2, sea, veil, vy, fogDn, best, lungs0: g0.lungs, lungs3: g1.lungs, safe: g0.safe, ms: B.stats.milestones };
});
ok('blue water over the open sea (seabed ~60 m)', bw.f1 > 0.9 && bw.veil && bw.vy < -40, `factor ${bw.f1.toFixed(2)}, seabed ${bw.sea.toFixed(0)} m, veil at ${bw.vy.toFixed(0)} m`);
ok('looking down is dark (the abyss)', bw.fogDn[0] + bw.fogDn[1] + bw.fogDn[2] < 0.25, bw.fogDn.map((v) => v.toFixed(3)).join(' '));
ok('no blue water in the kelp forest', bw.f2 < 0.05, bw.f2.toFixed(3));
ok('deepest dive recorded', bw.best >= 22, `${bw.best} m, toasts ${bw.ms}`);
ok('lungs depth grows with fins', bw.lungs3 > bw.lungs0, `${bw.lungs0} m -> ${bw.lungs3} m; spare air ${bw.safe.toFixed(1)} s`);
await h.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
