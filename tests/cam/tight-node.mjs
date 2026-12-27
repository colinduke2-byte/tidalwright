// The walking camera in tight places: against Stillwater's cliff, in front of every wall and door of Gullhaven, and in its rooms.
//   node --max-old-space-size=1800 --expose-gc --import ./tests/zone/on-index.mjs tests/cam/tight-node.mjs [--list] [--only cliff,walls,rooms] [--root <dir>]
// Node only (the whole page, no picture), about 2 minutes. At each place the view is settled at 12 headings and it is counted how much of the picture he fills (rays against
// a capsule his size), whether the middle of the picture is his back or his head, whether he is out of it, and whether the lens is in a wall. Then the view is
// turned round once at each place: it may not leap, and with the stick still it may not move by itself. Prints PASS / FAIL lines.
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, LIST = process.argv.includes('--list'), ONLY = arg('only', 'cliff,walls,rooms').split(',');
const ROOT = arg('root', new URL('../../', import.meta.url).pathname), { openPage } = await import(ROOT + 'tests/hitch/page.mjs');
const page = await openPage({ query: 'play=1&hour=14', draw: false }), { tw } = page, W = tw.world, MS = 1000 / 30, THREE = await import('three'), { COVERS, stoneAt } = await import(ROOT + 'boom-cover.js'), { LAND_PATHS } = await import(ROOT + 'trails.js'), SH = await import(ROOT + 'shared.js'), BN = SH.BODY_NEAR;
const run = async (n) => { for (let i = 0; i < n; i++) { page.frame(MS); if ((i & 3) === 3) await page.settle(); } }, busy = () => W.stats.tiles.queued > 0 || W.stats.islands.loading;
let bad = 0; const ok = (c, t) => { console.log((c ? 'PASS  ' : 'FAIL  ') + t); if (!c) bad++; };
await run(40);
const V = new THREE.Vector3(), O = new THREE.Vector3(), D = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3(), A = new THREE.Vector3();
/** The share of the picture he fills, and whether its middle is him. His outline: a capsule from the shins to the crown, 0.27 m round. */
function fills(p) {
  const c = tw.camera; c.updateMatrixWorld(); O.copy(c.position); let n = 0, all = 0, mid = 0, m = 0; const B = BN && SH.SHARED.bodyNear.value, k1 = BN ? B.x : 0;
  for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) { const x = (i + 0.5) / 12 - 1, y = (j + 0.5) / 7 - 1, mm = Math.abs(x) < 0.12 && Math.abs(y) < 0.2; D.set(x, y, 0.5).unproject(c).sub(O).normalize(); all++; if (mm) m++;
    let hit = 99; for (let k = 0; k < 9; k++) { A.set(p.x, p.y + 0.3 + k * 0.165, p.z).sub(O); const t = A.dot(D), r = A.addScaledVector(D, -t).length(); if (t > 0 && r < 0.27) hit = Math.min(hit, Math.max(0, t - Math.sqrt(0.0729 - r * r))); }
    if (hit < 99) { const q = BN ? Math.max(0, Math.min(1, (hit - B.y) / (B.z - B.y))) : 1, v = 1 - k1 * (1 - q * q * (3 - 2 * q)); n += v; if (mm) mid += v; } }   // (what is very near the lens thins out)
  return [n / all, mid / m]; }
/** Is the lens in a wall? (the walls' own boxes, the rooms' walls, stone, the ground) */
function inWall(L, room) { if (W.groundAt(L.x, L.z) > L.y - 0.1) return 'ground'; if (tw.cam.solidAt && tw.cam.solidAt(L.x, L.y, L.z)) return room ? 'room wall' : 'rock'; if (stoneAt(L.x, L.y, L.z)) return 'stone';
  for (const b of W.boxesNear(L.x, L.z, 2)) { if (room || !(b.top > L.y)) continue; const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = L.x - b.x, dz = L.z - b.z; if (Math.abs(dx * c - dz * s) < b.hw - 0.02 && Math.abs(dx * s + dz * c) < b.hd - 0.02) return 'wall'; } return ''; }
const stand = (q) => { tw.boat.position.set(q.x + 90, 0, q.z + 90); tw.player.setMode('walk', { x: q.x, z: q.z, y: q.y ?? W.walkHeight(q.x, q.z), facing: 0 }); };
const SETS = {};
if (ONLY.includes('cliff')) SETS.cliff = { at: [-4333.9, -1905.5], get: () => { const l = [[-4333.9, -1905.5], [-4340.6, -1910.2], [-4345.8, -1916.1]]; for (const P of LAND_PATHS.get('kelprock') || []) for (let i = 1; i < P.pts.length; i += 3) l.push(P.pts[i]); return l.slice(0, 26).map(([x, z]) => ({ x, z, id: 'kelprock' })); } };
if (ONLY.some((k) => k === 'walls' || k === 'rooms')) { const L = tw.town.computeLayout(), at = [L.spots.head.x, L.spots.head.z];
  if (ONLY.includes('walls')) SETS.walls = { at, get: () => { const c = L.centre, l = []; for (const b of W.boxesNear(c.x, c.z, 400)) { if (b.room || !(b.hw > 1.4 && b.hd > 1.4)) continue; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + b.rot, e = (k % 2 ? b.hw : b.hd) + 0.7, x = b.x + Math.sin(a) * e, z = b.z + Math.cos(a) * e; l.push({ x, z, id: `wall ${b.x.toFixed(0)},${b.z.toFixed(0)}/${k}` }); } } return l.filter((q, i) => i % 3 === 0); } };
  if (ONLY.includes('rooms')) SETS.rooms = { at, get: () => { const l = []; for (const r of tw.town.parts.rooms.rooms) { const q = r.room, w = (x, z) => ({ x: r.f.x + x * r.c + z * r.s, z: r.f.z - x * r.s + z * r.c, y: r.f.y + 0.1, id: r.key, room: 1 });
    for (const [u, v] of [[0.5, 0.5], [0.12, 0.5], [0.88, 0.5], [0.5, 0.15], [0.5, 0.85]]) { const x = q.x0 + (q.x1 - q.x0) * u, z = q.z0 + (q.z1 - q.z0) * v; if (r.walk.some((k) => x > k.x0 && x < k.x1 && z > k.z0 && z < k.z1)) l.push(w(x, z)); } l.push(w(r.door ?? 0, q.z1 - 0.15)); }
    return l.filter((q) => !W.boxesNear(q.x, q.z, 1.5).some((b) => { const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = q.x - b.x, dz = q.z - b.z; return b.top > q.y + 0.3 && Math.abs(dx * c - dz * s) < b.hw + 0.2 && Math.abs(dx * s + dz * c) < b.hd + 0.2; })); } };   /* (not where furniture stands) */ }
const LIMIT = { full: 0.06, back: 0.05, out: 0.01, wall: 0.01 };
for (const [name, S] of Object.entries(SETS)) {
  globalThis.__twTeleport(S.at[0], S.at[1], 'walk', W.walkHeight(S.at[0], S.at[1]), 0, 0.14); await run(60); for (let k = 0; k < 400 && (busy() || (name !== 'cliff' && !tw.town.built)); k++) await run(10); await run(10);
  const c = { views: 0, full: 0, back: 0, out: 0, wall: 0, near: 0 }, ex = [], per = {}; let leap = 0, leapAt = '', drift = 0, driftAt = '', share = 0; const list = S.get();
  for (const q of list) { stand(q); await run(3); for (let k = 0; k < 30 && busy(); k++) await run(4); stand(q); page.frame(MS); const p = tw.player.position; p.x = q.x; p.z = q.z; const n = per[q.id] ||= { views: 0, full: 0, back: 0 };
    for (let k = 0; k < 12; k++) { const yaw = k * Math.PI / 6; tw.cam.reset(yaw, 0.2); tw.cam.settle(); for (let i = 0; i < 40; i++) tw.cam.update(1 / 20); const L = tw.camera.position, d = Math.hypot(L.x - p.x, L.y - p.y - 1.5, L.z - p.z), [f, mid] = fills(p); c.views++; n.views++; share += f;
      const note = (w) => { c[w]++; if (n[w] !== undefined) n[w]++; if (ex.length < 200 && w !== 'near') ex.push([w, q.id, q.x.toFixed(1), q.z.toFixed(1), 'heading', k, 'lens', d.toFixed(2), 'fills', f.toFixed(2), mid.toFixed(2)].join(' ')); };
      if (d < 1.6) note('near'); if (f > 0.3) note('full'); if (mid > 0.5 && d < 2.6) note('back'); V.set(p.x, p.y + 1.35, p.z).project(tw.camera); if (d > 1.3 && (Math.abs(V.x) > 1 || V.z > 1)) note('out'); A.set(p.x, p.y + 1.5, p.z).sub(L).setLength(0.06).add(L); const w = inWall(A, !!q.room); if (w) note('wall'); }
    // round once at a quarter turn a second, then still: the lens, seen from him with the turn taken out, may not leap
    tw.cam.reset(0, 0.2); tw.cam.settle(); for (let i = 0; i < 60; i++) tw.cam.update(1 / 60); let was = null; const rel = (yaw) => { const L = tw.camera.position, x = L.x - p.x, z = L.z - p.z, s = Math.sin(yaw), k = Math.cos(yaw); return [x * k - z * s, L.y - p.y, x * s + z * k]; };
    for (let i = 0; i < 240; i++) { tw.cam.turn(-Math.PI / 120, 0); tw.cam.update(1 / 60); const r = rel(tw.cam.yaw); if (was) { const m = Math.hypot(r[0] - was[0], r[1] - was[1], r[2] - was[2]); if (m > leap) { leap = m; leapAt = `${q.id} ${q.x.toFixed(1)} ${q.z.toFixed(1)} step ${i}`; } } was = r; }
    for (let i = 0; i < 120; i++) tw.cam.update(1 / 60); const y0 = tw.cam.yaw, r0 = rel(y0); let m = 0; for (let i = 0; i < 180; i++) { tw.cam.update(1 / 60); const r = rel(tw.cam.yaw); m = Math.max(m, Math.hypot(r[0] - r0[0], r[1] - r0[1], r[2] - r0[2])); } if (tw.cam.yaw !== y0) m = 9; if (m > drift) { drift = m; driftAt = `${q.id} ${q.x.toFixed(1)} ${q.z.toFixed(1)}`; } }
  console.log(`${name}: ${list.length} places, ${JSON.stringify(c)}, he fills ${(100 * share / c.views).toFixed(1)}% on average`); if (name === 'rooms') console.log('  ' + JSON.stringify(per)); if (LIST) console.log(ex.map((e) => '    ' + e).join('\n'));
  if (name === 'rooms') { let most = 0, at = '', far = 0;   // in and out through each door at a walk, the view ahead, behind and across: no leap
    for (const r of tw.town.parts.rooms.rooms) for (const turn of [0, Math.PI, 1.3]) { const u = r.door ?? 0, z1 = r.room.z1, W2 = (z) => [r.f.x + u * r.c + z * r.s, r.f.z - u * r.s + z * r.c]; stand({ x: W2(z1 - 1.2)[0], z: W2(z1 - 1.2)[1], y: r.f.y + 0.1 }); page.frame(MS); tw.cam.reset(r.f.ry + turn, 0.2); tw.cam.settle(); let was = null;
      for (let i = 0; i < 240; i++) { const [x, z] = W2(z1 - 1.2 + 4.2 * (i < 120 ? i : 240 - i) / 120), p = tw.player.position; p.x = x; p.z = z; p.y += (W.walkHeight(x, z) - p.y) * 0.3; if (i % 6 === 0) page.frame(0); p.x = x; p.z = z; tw.cam.update(1 / 60); const L = tw.camera.position, v = [L.x - x, L.y - p.y, L.z - z]; if (was) { const m = Math.hypot(v[0] - was[0], v[1] - was[1], v[2] - was[2]); if (m > most) { most = m; at = `${r.key} ${turn.toFixed(1)} step ${i}`; } } was = v; far = Math.max(far, Math.hypot(...v)); } }
    ok(most < 0.7 && far > 5, `rooms: in and out through the doors the lens never leaps (most ${most.toFixed(2)} m in a frame, ${at}; ${far.toFixed(1)} m off outside)`); }
  for (const k in LIMIT) ok(c[k] <= Math.ceil(LIMIT[k] * c.views), `${name}: ${{ full: 'he fills over 30% of the picture', back: 'the middle of the picture is his back', out: 'he is out of the picture', wall: 'the lens is in a wall' }[k]} in ${c[k]} of ${c.views}`);
  ok(leap < 0.7, `${name}: turned round, the lens never leaps (most ${leap.toFixed(2)} m in a frame, ${leapAt})`); ok(drift < 0.12, `${name}: with the view still the lens stays (most ${drift.toFixed(2)} m, ${driftAt})`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
