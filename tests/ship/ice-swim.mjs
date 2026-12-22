// The real page in the cold north: a swimmer against a berg, and a boat against Ravenhithe's quay sides. One browser start:
//   node --import ./tests/zone/on-index.mjs tests/ship/ice-swim.mjs
import { open } from '../dive/harness.mjs';
import { register } from 'node:module'; register('./hooks.mjs', import.meta.url);
const N = await import('../../regions/north/town.js'), Q = N.ravenhithe().quay;
let fails = 0; const ok = (name, c, info = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };
const h = await open('index.html', `region=north&hour=11&mute=1&x=${(Q.end.x + Q.dx * 12).toFixed(1)}&z=${(Q.end.z + Q.dz * 12).toFixed(1)}`, { width: 320, height: 180 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 150000 }).catch(() => {});
for (let k = 0; k < 60; k++) { await h.adv(0.5); if (await h.ev(() => { const r = __tw.world.islands.find((I) => I.id === 'north-longfjord'); return !!(r && r.loaded && r.docks && r.docks.length); })) break; }
await h.ev(async () => { const T = __tw, { SHARED } = await import('/shared.js'); let t = T.clock.t; window.__sail = (h) => { t += h; T.clock.t = t; SHARED.time.value = t; T.ocean.update(t, T.boat.position); T.pressed.clear(); T.crew.update(h, t, { keys: T.keys, pressed: T.pressed }); T.damage.update(h, t); }; });
const al = { x: Q.dz, z: -Q.dx }, len = Math.hypot(Q.end.x - Q.root.x, Q.end.z - Q.root.z);
for (const s of process.argv.includes('--noquay') ? [] : [1, -1]) { const r = await h.ev(([Q, al, s, len]) => {
  const T = __tw, b = T.boat, st = b.debug.st, a0 = len * 0.7, px = Q.root.x + Q.dx * a0 + al.x * s * (Q.w / 2 + 14), pz = Q.root.z + Q.dz * a0 + al.z * s * (Q.w / 2 + 14); T.player.setMode('helm'); if (b.anchorState !== 'up') b.restoreRig({ anchor: 0 });
  b.position.set(px, 0, pz); b.heading = Math.atan2(-al.x * s, -al.z * s); const a = b.heading; let least = 99, touch = 0;
  for (let k = 0; k < 160; k++) { if (!touch) { b.heading = a; b.speed = Math.max(b.speed, 2.5); } __sail(1 / 20); if (st.wallNear > 1.8) touch++; const u = (b.position.x - Q.root.x) * al.x + (b.position.z - Q.root.z) * al.z; least = Math.min(least, u * s - Q.w / 2); }
  return { touch, least: +least.toFixed(2), speed: +b.speed.toFixed(2) }; }, [{ root: { x: Q.root.x, z: Q.root.z }, dx: Q.dx, dz: Q.dz, w: Q.w }, al, s, len]);
  ok(`Ravenhithe's quay, side ${s}: her middle never comes over it`, r.touch > 0 && r.least > 1, JSON.stringify(r)); }
const res = await h.ev(async () => {
  const T = __tw, P = T.player, D = await import('/damage.js'), log = [];
  // the nearest berg from out at the ice: look along the fjord for one
  let best = null; const at = (x, z) => { T.boat.position.set(x, 0, z); T.advance(1 / 30); for (const s of D.OBSTACLE_SOURCES) for (const o of s() || []) if (/^berg/.test(o.id) && T.world.groundAt(o.x, o.z) < -6 && (!best || o.r > best.r)) best = { id: o.id, x: o.x, z: o.z, r: o.r, vx: o.vx || 0, vz: o.vz || 0 }; };
  const b0 = T.boat.position.clone(); for (let i = 1; i < 40 && !best; i++) for (const a of [0, 1.57, 3.14, 4.71]) if (!best) at(b0.x + Math.sin(a) * i * 180, b0.z + Math.cos(a) * i * 180);
  if (!best) return { none: true };
  const sp = Math.hypot(best.vx, best.vz), ux = sp > 0.05 ? best.vx / sp : 1, uz = sp > 0.05 ? best.vz / sp : 0, from = { x: best.x + ux * (best.r + 18), z: best.z + uz * (best.r + 18) };   // (ahead of its drift: some drift faster than she swims)
  T.boat.position.set(best.x + best.r + 30, 0, best.z + 20); T.boat.speed = 0; __twTeleport(from.x, from.z, 'swim', 0, -Math.PI / 2, 0.1); T.advance(0.3);
  let least = 99, near = 0, p = P.position, start = null;
  const now = () => { let n = null, m = 1e9; for (const s of D.OBSTACLE_SOURCES) for (const o of s() || []) if (o.id === best.id) { const q = Math.hypot(o.x - p.x, o.z - p.z) - o.r; if (q < m) { m = q; n = { x: o.x, z: o.z, r: o.r }; } } return n; };   // (the nearest of the berg's parts)
  for (let k = 0; k < 420; k++) {   // she swims straight at the nearest part of it
    const o = now(); if (!o) continue; start ??= Math.hypot(o.x - p.x, o.z - p.z) - o.r;
    const yaw = Math.atan2(o.x - p.x, o.z - p.z); if (k % 30 === 0) T.cam.reset(yaw, 0.1); T.keys.add('KeyW'); T.advance(1 / 30);
    const e = now(); if (!e) continue; const q = Math.hypot(e.x - p.x, e.z - p.z) - e.r; least = Math.min(least, q); if (q < 1) near++;
    if (k % 60 === 0) { let other = null, om = 9; for (const s of D.OBSTACLE_SOURCES) for (const f of s() || []) if (f.id !== best.id) { const u = Math.hypot(f.x - p.x, f.z - p.z) - f.r; if (u < om) { om = u; other = f.id; } }
      log.push([+q.toFixed(2), P.mode, +p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), +Math.hypot(P.velocity.x, P.velocity.z).toFixed(2), !!T.state.paused, other, +om.toFixed(1)].join(' ')); }
  }
  T.keys.clear(); return { best, mode: P.mode, least: +least.toFixed(2), start: +start.toFixed(1), near, drift: +sp.toFixed(2), log };
});
ok('a swimmer comes up to a berg and is kept out of it', !res.none && res.least > 0 && res.least < 1 && res.near > 30 && res.start > 3, JSON.stringify(res));
await h.page.screenshot({ path: process.argv[2] || 'p3shots/ice-swim.png' }).catch(() => {});
console.log('errors', h.errors.length, h.errors.slice(0, 6).join(' | ').slice(0, 900)); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await h.browser.close(); process.exit(fails ? 1 : 0);
