// Gullhaven at night (town-light.js): the windows by the hour, the same hours near and far, the lamplight on the town's own
// surfaces, and the borrowed lamp slots.
//   node --import ./tests/zone/on-index.mjs tests/town/night-node.mjs      Node only, about 30 s. Prints PASS / FAIL lines.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import * as THREE from 'three';
const { collect } = await import('../layout/collect-node.mjs');
const C = await collect(), W = C.W;
const { createTown } = await import('../../town.js');
const { frameBudget } = await import('../../lod.js');
const { SHARED } = await import('../../shared.js');
const { nightAt } = await import('../../sky.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
let hour = 22, wx = null;
const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, paused: false, hour: () => hour, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
const player = { mode: 'walk', position: new THREE.Vector3() };
const make = (camera) => createTown({ scene: new THREE.Scene(), world: W, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: (k) => (k === 'weather' ? wx : null) });
const at = (h) => { hour = h; SHARED.night.value = nightAt(h); };
const camera = new THREE.PerspectiveCamera(), least = {};
at(21.5);
const lay = make(camera).computeLayout(), q = lay.spots.quayRoot; player.position.set(q.x, 0, q.z); camera.position.set(q.x, 5, q.z);
let T = null;
for (let run = 0; run < 3; run++) {   // three builds: a step's cost is the least of its three times (as tests/region/town-steps.mjs)
  T = make(camera); let n = 0;
  while (!T.built && n < 6000) { frameBudget.begin(6); T.update(1 / 60); n++; }
  for (const [k, v] of Object.entries(T.stats.steps)) least[k] = Math.min(least[k] ?? Infinity, v);
}
ok(T.built, 'the town is built');
const top = Object.entries(least).sort((a, b) => b[1] - a[1]);
const mine = top.filter(([k]) => /^(lamplight|lights|proxy|layers|doors)/.test(k));   // (every step of the town: tests/region/town-steps.mjs)
ok(mine.length > 3 && mine[0][1] <= 30, 'no step of the night build over 30 ms (least of three runs)', mine.slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '));
const B = T.parts, TL = T.lights;
const settle = (h, s = 3) => { at(h); for (let i = 0; i < s * 20; i++) T.update(0.05); };

// ── the lamplight mesh
const M = B.lampMesh, mp = M.geometry.attributes.position.array, mc = M.geometry.attributes.color.array;
const glowTris = B.glowL.owner.length / 3;
ok(B.lampTris > 8000 && B.lampTris <= 40000, 'the lamplight mesh is inside its allowance', { tris: B.lampTris, glowTris, posts: B.posts.length, solid: B.solidTris });
{ let bad = 0, mx = 0; for (const c of mc) { if (!(c >= 0 && c < 2)) bad++; mx = Math.max(mx, c); } ok(!bad, 'its colours are finite and in range', mx.toFixed(2)); }
// by a lamp of the quay street: light on flat ground, and on an upright wall within 5 m
{
  let ground = 0, wall = 0, gl = 0, wl = 0, n = 0;
  const near = B.posts.map(() => [0, 0]);
  for (let t = 0; t < mp.length / 9; t++) {
    const o = t * 9, x = (mp[o] + mp[o + 3] + mp[o + 6]) / 3, y = (mp[o + 1] + mp[o + 4] + mp[o + 7]) / 3, z = (mp[o + 2] + mp[o + 5] + mp[o + 8]) / 3;
    const ax = mp[o + 3] - mp[o], ay = mp[o + 4] - mp[o + 1], az = mp[o + 5] - mp[o + 2], bx = mp[o + 6] - mp[o], by = mp[o + 7] - mp[o + 1], bz = mp[o + 8] - mp[o + 2];
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz) || 1, lum = (mc[o] + mc[o + 3] + mc[o + 6]) / 3;
    if (ny / l > 0.8) { ground++; gl = Math.max(gl, lum); } else if (Math.abs(ny / l) < 0.2) { wall++; wl = Math.max(wl, lum); }
    if (lum > 0.08) B.posts.forEach((p, i) => { if ((p.x - x) ** 2 + (p.z - z) ** 2 < 25 && Math.abs(p.y - y) < 4) near[i][ny / l > 0.8 ? 0 : 1]++; });
    n++;
  }
  ok(ground > 3000 && gl > 0.2, 'streets and ground near the lamps are lit', { ground, brightest: +gl.toFixed(2) });
  ok(wall > 3000 && wl > 0.2, 'walls near the lamps are lit', { wall, brightest: +wl.toFixed(2) });
  ok(near.every((a) => a[0] > 8), 'every lamp has a lit pool at its foot', near.map((a) => a[0]).join(' '));
}
// no light behind a house: for each house and lamp within 9 m of a wall it faces away from, that far wall takes none of this lamp
{
  const { bakeLamplight } = await import('../../town-light.js'), Kit = await import('../../town-kit.js');
  const K = Kit.makeKit(() => 0), P = K.P; P.at(0, 0, 0, 0.4); P.box(0, 2, 0, 6, 4, 5, [0.5, 0.5, 0.5]); P.at(0, 0, 0, 0); for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) P.quad([x, 0.06, z], [x, 0.06, z + 1], [x + 1, 0.06, z + 1], [x + 1, 0.06, z], [0.5, 0.5, 0.5]);
  const lx = 5 * Math.sin(0.4), lz = 5 * Math.cos(0.4), box = { x: 0, z: 0, hw: 3.25, hd: 2.75, rot: 0.4, top: 6 };
  const it = bakeLamplight(K, [{ x: lx, y: 0, z: lz }], [box]); let r; while (!(r = it.next()).done); const { pos, col } = r.value; let front = 0, back = 0;
  for (let i = 0; i < pos.length; i += 3) { const lzv = pos[i] * Math.sin(0.4) + pos[i + 2] * Math.cos(0.4); if (lzv > 2.4) front = Math.max(front, col[i]); if (lzv < -2.8 && Math.abs(pos[i] * Math.cos(0.4) - pos[i + 2] * Math.sin(0.4)) < 2) back = Math.max(back, col[i]); }
  ok(front > 0.15 && back < 0.005, 'the light stops at a house: lit before it, dark behind it', { front: +front.toFixed(2), back: +back.toFixed(3) });
}

// ── the windows by the hour
const count = {}, seq = [];
for (const h of [20.3, 21, 22, 23, 24.5, 27, 30.0, 36]) { settle(h % 24); count[h % 24] = TL.stats.lit; }
console.log('lit windows by hour', JSON.stringify(count), 'of', TL.wins.filter((w) => w.ri >= 0).length);
const all = TL.wins.filter((w) => w.ri >= 0).length;
ok(count[21] > all * 0.4 && count[20.3] > all * 0.35, 'most of the evening windows are lit at dusk and at nine', { dusk: count[20.3], nine: count[21], all });
ok(count[23] > 8 && count[23] < count[21] * 0.75, 'at eleven people are going to bed', count[23]);
ok(count[3] >= 1 && count[3] <= 3, 'at three only one or two windows', count[3]);
ok(count[6] > 4 && count[6] < count[21], 'at six the early risers', count[6]);
{ settle(12); const g = B.glassL, a = g.attr.array; let lit = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - g.base[i]) > 0.01) lit++; ok(lit === 0 && !M.visible && B.lampParts.every((m) => !m.visible) && !B.glowL.mesh.visible && !B.sprL.mesh.visible, 'at noon nothing is lit and no light mesh is drawn', { lit, windows: count[12] }); }
// one at a time: the greatest number of windows that change in one tenth of an hour (five seconds) of the evening
{
  let was = null, most = 0, changes = 0; for (let h = 20.5; h < 25; h += 0.1) { const s = TL.wins.map((w) => TL.winLit(w, h % 24)); if (was) { let c = 0; s.forEach((v, i) => { if (v !== was[i]) c++; }); most = Math.max(most, c); changes += c; } was = s; }
  ok(most < 16 && changes > 60, 'windows go on and off one by one', { most, changes });
}
// the lamps are lit one after another, the quay first and the school last, and put out the other way about; the borrowed slots with them
{
  const val = (p) => {   // (the lantern's own panes, on its post)
    const c = B.glassL.ch, P0 = B.glassL.geo.attributes.position.array; for (let i = 0; i < c.length; i++) if (Math.hypot(P0[i * 3] - p.x, P0[i * 3 + 2] - p.z) < 0.25 && P0[i * 3 + 1] > p.y + 2.8) return TL.valueOf(c[i]); return -1; };
  const row = [...B.posts].sort((a, b) => a.ph - b.ph), on = new Map(); let odd = 0, half = 0;
  settle(18.9); const day = row.every((p) => val(p) === 0);
  for (let h = 19; h < 21.05; h += 0.02) { settle(h, 0.2); const v = row.map(val); v.forEach((x, i) => { if (x > 0.5 && !on.has(i)) on.set(i, h); if (i && x > v[i - 1] + 0.01) odd++; }); if (v[0] > 0.9 && v[v.length - 1] < 0.1) half++; }
  const hs = [...on.values()]; if (!hs.length) hs.push(0);
  ok(day && on.size === row.length && odd === 0 && half > 2 && hs[hs.length - 1] - hs[0] > 0.2, 'the lamps come on one after another in the dusk', { first: +hs[0].toFixed(2), last: +hs[hs.length - 1].toFixed(2), odd });
  const U = M.material.userData.wave, u = (p) => p.x * U.ax.value.x + p.z * U.ax.value.y + U.ax.value.z; ok(row.every((p) => Math.abs(Math.min(1, Math.max(0, (82 - u(p)) / 180)) - p.ph) < 1e-3), 'the lamplight on the walls follows the same front');
  settle(22); ok(row.every((p) => val(p) === 1), 'by night every lamp is lit');
}
// no stretch of the town's streets without a lamp in reach
{
  let far = 0, at_ = ''; for (const [k, S1] of Object.entries(T.layout.streets)) for (let i = 0; i + 1 < S1.pts.length; i++) for (let t = 0; t < 1; t += 0.1) { const a = S1.pts[i], b = S1.pts[i + 1], x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, d = Math.min(...B.posts.map((p) => Math.hypot(p.x - x, p.z - z))); if (d > far) { far = d; at_ = k + ' ' + i; } }
  ok(far < 14, 'every step of the streets has a lamp within 14 m', { far: +far.toFixed(1), at: at_ });
}
// a storm at noon
{ settle(12); wx = { state: { storm: 0.85, rain: 0.8, cloud: 1, kind: 'storm' } }; settle(12, 6); const lit = TL.stats.lit, v = M.visible, k = M.material.color.r; wx = null; settle(12, 6);
  ok(v && lit > 5 && lit < all * 0.6 && k > 0.2 && k < 0.65 && !M.visible, 'a storm by day brings out the lamps and some windows, dimmer, and then they go', { lit, k: +k.toFixed(2) }); }

// ── the far town: built by the same hours
settle(21.7);
{
  player.position.set(q.x + 2300, 0, q.z); camera.position.set(q.x + 2300, 8, q.z);
  for (let i = 0; i < 4000 && !T.farBuilt; i++) { frameBudget.begin(6); T.update(1 / 60); }
  ok(T.farBuilt, 'the far town is built');
  if (T.farBuilt) {
    let miss = 0, diff = 0, n = 0; const far = T.farParts;
    for (const h of [20.5, 21.9, 23.1, 2.2, 5.6]) {
      settle(h); const L = far.glowL, a = L.attr.array;
      for (let i = 0; i < L.ch.length; i++) { const w = TL.wins.find((x) => x.ch === L.ch[i]); if (!w) continue; n++; if (!w.nearSeen && !B.sprL.ch.includes(w.ch)) { miss++; if (h === 20.5) console.log('  far only', w.H.key, w.id); } const want = TL.valueOf(w.ch); if (Math.abs(a[i * 3] - L.lit[i * 3] * want) > 1e-3) diff++; }
    }
    ok(n > 200 && miss === 0 && diff === 0, 'each far window is a near window and burns by the same hours', { n, miss, diff });
  }
}

// ── the slots, as the camera walks the quay street
at(22); player.position.set(q.x, 0, q.z);
if (!T.built) for (let i = 0; i < 6000 && !T.built; i++) { frameBudget.begin(6); T.update(1 / 60); }
{
  const st = T.layout.streets.quay.pts, P = SHARED.lampPos.vec, Cc = SHARED.lampCol.vec, sum = (x, y, z) => { let s = 0; for (let i = 1; i < 4; i++) { const w = P[i].w; if (w <= 0) continue; const d = Math.hypot(P[i].x - x, P[i].y - y, P[i].z - z), f = Math.max(0, 1 - d / w); s += Cc[i].x * f * f; } return s; };
  let jump = 0, best = 0, dark = 0, steps = 0, wet = 0; const prev = [];
  for (let i = 0; i + 1 < st.length; i++) {
    const a = st[i], b = st[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s < len; s += 0.05) {   // 3 m/s at 60 frames a second
      const x = a.x + (b.x - a.x) * s / len, z = a.z + (b.z - a.z) * s / len; camera.position.set(x, a.y + 3, z); camera.rotation.set(0, Math.atan2(-(b.x - a.x), -(b.z - a.z)) + 0.8 * Math.sin(steps / 200), 0); camera.updateMatrixWorld();
      if (prev.length === 3) { for (let k = 0; k < 3; k++) prev[k].v = sum(prev[k].x, prev[k].y, prev[k].z); }
      TL.slots({ dt: 1 / 60, glow: 1, camera, lamps: B.posts });
      if (prev.length === 3) for (const p of prev) jump = Math.max(jump, Math.abs(sum(p.x, p.y, p.z) - p.v));   // the same place, before and after this frame
      prev.length = 0; for (const [ox, oz] of [[0, 0], [3, 1], [-2, 4]]) prev.push({ x: x + ox, y: a.y + 1, z: z + oz, v: 0 });
      const v = sum(x, a.y + 1, z); best = Math.max(best, v); steps++; if (TL.slot.some((s) => s.l && s.l.wet && s.k > 0.5 && s.w > 0.5)) wet++;
          }
  }
  ok(jump < 0.06, 'no lamp pops as the camera walks the quay street (greatest change of the light at a point in one frame)', jump.toFixed(3));
  ok(best > 0.3 && wet > steps * 0.5, 'the slots light the walker, and one keeps to a lamp by the water', { best: +best.toFixed(2), wet: +(wet / steps).toFixed(2) });
  SHARED.lampHold[3] = true; P[3].set(1, 2, 3, 4); for (let i = 0; i < 60; i++) TL.slots({ dt: 1 / 60, glow: 1, camera, lamps: B.posts }); ok(P[3].x === 1 && P[3].w === 4, 'a held slot is left alone'); SHARED.lampHold[3] = false;
}
// ── a door's lantern lights whoever stands at the door (slot 4), and gives way to a head lamp
{
  const D = B.doorLamps, d = D.find((l) => l.key === 'tavern'), P = SHARED.lampPos.vec[4], C = SHARED.lampCol.vec[4], run = (p, n = 60, doors = D) => { let j = 0; for (let i = 0; i < n; i++) { const c = C.x; TL.doorSlot(1 / 60, doors, p); j = Math.max(j, Math.abs(C.x - c)); } return j; };
  TL.update({ dt: 1, h: 22, glow: 1, storm: 0, doors: T.layout.doors }); const j = run({ x: d.x, z: d.z }); ok(Math.hypot(P.x - d.x, P.z - d.z) < 0.01 && C.x > 0.6 && SHARED.lampHold[4] && j < 0.06, 'the tavern lantern lights whoever stands at its door, eased', { k: +C.x.toFixed(2), j: +j.toFixed(3) });
  C.set(0.5, 0.4, 0.3); P.set(1, 2, 3, 4); run({ x: d.x, z: d.z }); ok(P.x === 1 && C.x === 0.5, 'a head lamp lit there keeps the slot'); SHARED.lampHold[4] = false; P.w = 0; C.set(0, 0, 0);
  run({ x: d.x, z: d.z }); run(null, 1, null); ok(P.w === 0 && !SHARED.lampHold[4], 'and it is let go when nobody walks there');
}
// ── the cost of an evening: updateLights over 20 s of easing windows
{ if (!T.parts) for (let i = 0; i < 6000 && !T.built; i++) { frameBudget.begin(6); T.update(1 / 60); }
  const o = { dt: 1 / 60, h: 20.5, glow: 1, storm: 0, doors: T.layout.doors }, t0 = performance.now(); let worst = 0; for (let i = 0; i < 1200; i++) { o.h = 20.5 + i / 1200 * 0.6; const t = performance.now(); TL.update(o); worst = Math.max(worst, performance.now() - t); }
  ok((performance.now() - t0) / 1200 < 0.15, 'the windows cost little a frame', { meanMs: +((performance.now() - t0) / 1200).toFixed(3), worst: +worst.toFixed(1) }); }
console.log(fails ? `FAIL (${fails})` : 'ALL PASS');
process.exit(fails ? 1 : 0);
