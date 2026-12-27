// The walking camera along the footpaths of every island: at places on each path, at 16 headings, is the player hidden, out of the picture, or the
// lens inside rock or ground, or under a roof he does not stand under? Counted on the game's own triangles (the whole page in node, no picture).
// Then a walk along one path of each island: the lens may not jump or pump.
//   node --max-old-space-size=3000 --expose-gc --import ./tests/zone/on-index.mjs tests/cam/paths-node.mjs [island,island] [--step 9] [--list] [--corners]
// --corners: plants open as they did before 24 December 2026 (worked out at the corners of the leaves), for a before count. --root <dir>: another copy of the game.
// A view counts as hidden when at least four of five points of him (head, chest, both shoulders, hips) are covered. A leaf that is part open lets part of
// the light by, as foliage.js openSight does; a leaf card covers 0.62 of itself (its cut-out).
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, has = (k) => process.argv.includes('--' + k);
const ROOT = arg('root', new URL('../../', import.meta.url).pathname), STEP = +arg('step', 9), LIST = has('list'), CORNERS = has('corners');
const { openPage } = await import(ROOT + 'tests/hitch/page.mjs');
const page = await openPage({ query: 'play=1&hour=14', draw: false }), { tw } = page, W = tw.world, MS = 1000 / 30;
const THREE = await import('three'), T = await import(ROOT + 'trails.js'), KP = await import(ROOT + 'keyplan.js'), { SHARED } = await import(ROOT + 'shared.js');
const run = async (n) => { for (let i = 0; i < n; i++) { page.frame(MS); if ((i & 3) === 3) await page.settle(); } };
await run(40);
const LIMIT = { hidden: 0.02, out: 0.005, rock: 0.005, roof: 0.03 };   // shares of an island's views (24 December 2026: 29, 0, 2 and 10 of 13 664 in all; 147, 121, 33 and 155 of 13 648 before)
const PATHS = new Map([['home', KP.PATHS], ...T.LAND_PATHS]);
{ // the two far towns' own paths
  try { const O = await import(ROOT + 'oneworld.js'), RA = await import(ROOT + 'regions/coral/islands/ringatoll.js'), VV = await import(ROOT + 'regions/coral/village.js'), I = O.FAR_ISLANDS.find((q) => q.kind === 'ringatoll'), p = VV.villagePlan(I, RA.shape(I).height); PATHS.set('brightwater', p.grounds.paths.map((q, i) => ({ id: q.id || 'path' + i, pts: q.pts.map((v) => [v.x, v.z]) }))); } catch (e) { console.log('no Brightwater:', e.message); }
  try { const p = (await import(ROOT + 'regions/north/town.js')).ravenhithe(); PATHS.set('ravenhithe', p.paths.map((q, i) => ({ id: q.id || 'path' + i, pts: q.pts.map((v) => [v.x, v.z]) }))); } catch (e) { console.log('no Ravenhithe:', e.message); }
}
/** Points about STEP metres apart along a path (a long path: no more than 14). */
function along(pts) { const out = []; let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); const st = Math.max(STEP, L / 14); let at = st / 2;
  for (let i = 1, s = 0; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], d = Math.hypot(bx - ax, bz - az); while (d > 0 && at <= s + d) { const k = (at - s) / d; out.push([ax + (bx - ax) * k, az + (bz - az) * k]); at += st; } s += d; } return out; }
const kindOf = (o, m) => { const k = m.customProgramCacheKey ? String(m.customProgramCacheKey()) : ''; return /tw-leaf3-|mangrove|isle-sway/.test(k) ? (/tw-groundlife/.test(k) ? 0 : /tw-props/.test(k) ? 2 : 1) : 3; };   // 1: opens whole, 2: its leaves open, 3: solid, 0: grass (never counted)
const skip = /ocean|sky|veil|glow|light|shadow|smoke|puff|spray|foam|glass|rain|snow|cloud|bird|butterfl|fish|folk|wake|fire|flame|stars|swash|surf|water|cable|marker|fx|dust|leafl/i;
const M = new THREE.Matrix4(), MI = new THREE.Matrix4(), S3 = new THREE.Sphere(), P0 = new THREE.Vector3();
/** Every triangle of the drawn world within R of (x, z): Float32 rows of 9, its kind, its leaf flags and the name of its mesh. */
function gather(x, y, z, R) {
  const pos = [], kind = [], leaf = [], who = [];
  tw.scene.updateMatrixWorld();
  const walk = (o) => { if (!o.visible || o === tw.boat.group || o === tw.player.model || o === tw.camera || (o.name && skip.test(o.name))) return;
    if (o.isMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (m && m.visible !== false && !m.transparent && m.colorWrite !== false && m.type !== 'ShaderMaterial') { const k = kindOf(o, m); if (k) take(o, m, k); } }
    for (const c of o.children) walk(c); };
  const take = (o, m, k) => { const g = o.geometry, a = g.attributes.position, lf = g.attributes.aLf, ix = g.index, n0 = g.drawRange.start, n1 = Math.min(ix ? ix.count : a.count, n0 + g.drawRange.count); if (!g.boundingSphere) g.computeBoundingSphere();
    const nm = o.name || o.parent?.name || '?', nI = o.isInstancedMesh ? o.count : 1;
    for (let i = 0; i < nI; i++) { if (o.isInstancedMesh) { o.getMatrixAt(i, MI); M.multiplyMatrices(o.matrixWorld, MI); } else M.copy(o.matrixWorld);
      S3.copy(g.boundingSphere).applyMatrix4(M); if (Math.hypot(S3.center.x - x, S3.center.z - z) > S3.radius + R) continue; const e = M.elements;
      for (let q = n0; q + 2 < n1; q += 3) { const T3 = []; let near = false;
        for (let c = 0; c < 3; c++) { const v = ix ? ix.getX(q + c) : q + c, vx = a.getX(v), vy = a.getY(v), vz = a.getZ(v), px = e[0] * vx + e[4] * vy + e[8] * vz + e[12], pz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]; if (c === 0) { const d = Math.hypot(px - x, pz - z); if (d > R + 40) break; } if (Math.abs(px - x) < R && Math.abs(pz - z) < R) near = true; T3.push(px, e[1] * vx + e[5] * vy + e[9] * vz + e[13], pz); }
        if (!near || T3.length < 9) continue; if (o.name === 'tile') continue;   // (the ground is asked by its height)
        for (const v of T3) pos.push(v); kind.push(k); leaf.push(lf ? lf.getZ(ix ? ix.getX(q) : q) : 0); who.push(nm); } } };
  walk(tw.scene); return { pos: Float32Array.from(pos), kind, leaf, who, n: kind.length };
}
const HIT = { t: 0, i: -1, back: false };
function* hits(G, o, d, len) { const p = G.pos; for (let i = 0; i < G.n; i++) { const j = i * 9, ax = p[j], ay = p[j + 1], az = p[j + 2], e1x = p[j + 3] - ax, e1y = p[j + 4] - ay, e1z = p[j + 5] - az, e2x = p[j + 6] - ax, e2y = p[j + 7] - ay, e2z = p[j + 8] - az;
  const hx = d[1] * e2z - d[2] * e2y, hy = d[2] * e2x - d[0] * e2z, hz = d[0] * e2y - d[1] * e2x, a = e1x * hx + e1y * hy + e1z * hz; if (a > -1e-9 && a < 1e-9) continue; const f = 1 / a, sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) continue;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = f * (d[0] * qx + d[1] * qy + d[2] * qz); if (v < 0 || u + v > 1) continue; const t = f * (e2x * qx + e2y * qy + e2z * qz); if (t > 0.02 && t < len) { HIT.t = t; HIT.i = i; HIT.back = a < 0; HIT.u = u; HIT.v = v; yield HIT; } } }
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How much of a plant's surface at q is left (foliage.js openSight): 1 whole, 0 gone. */
function whole(q, L, C, leaf) { const s = [q[0] - L[0], q[1] - L[1], q[2] - L[2]], x = [C[0] - L[0], C[1] - L[1], C[2] - L[2]], sd = Math.hypot(...x), sl = Math.hypot(...s), su = (s[0] * x[0] + s[1] * x[1] + s[2] * x[2]) / sd, k = Math.max(0, Math.min(1, su / sd)), r = Math.sqrt(Math.max(0, sl * sl - su * su)), w = !CORNERS && leaf > 1.5 ? 0.7 : 0;
  const so = ss(0.5 + 0.65 * k + w, 1.2 + 0.75 * k + w, r); let v = Math.max(so, ss(sd - 0.9, sd - 0.1, su)); if (leaf > 0.5) v = Math.min(v, ss(1, 3, sl)); return v; }
const left = (G, i, h, L, C) => { const j = i * 9, p = G.pos; if (!CORNERS) { const w = 1 - h.u - h.v; return whole([0, 1, 2].map((c) => p[j + c] * w + p[j + 3 + c] * h.u + p[j + 6 + c] * h.v), L, C, G.leaf[i]); }
  const a = [0, 1, 2].map((c) => whole([p[j + c * 3], p[j + c * 3 + 1], p[j + c * 3 + 2]], L, C, G.leaf[i])); return a[0] * (1 - h.u - h.v) + a[1] * h.u + a[2] * h.v; };
/** What stands between the lens and a point of him: the share that still shows, and the first thing that covers it. */
function shows(G, L, q, C) { const d = [q[0] - L[0], q[1] - L[1], q[2] - L[2]], len = Math.hypot(...d); for (let c = 0; c < 3; c++) d[c] /= len; let s = 1, by = '';
  for (let k = 1; k < 40; k++) { const t = len * k / 40, x = L[0] + d[0] * t, z = L[2] + d[2] * t; if (len - t > 0.5 && W.groundAt(x, z) > L[1] + d[1] * t + 0.05) return [0, 'ground']; }
  for (const h of hits(G, L, d, len - 0.35)) { const i = h.i, k = G.kind[i]; let c = 1; if (k === 1 || (k === 2 && G.leaf[i] > 0.5)) { c = Math.max(0, Math.min(1, left(G, i, h, L, C) * 1.25 - 0.2)); } if (G.leaf[i] > 0.5 && G.leaf[i] < 1.5) c *= 0.62; if (c > 0.3) by = by || G.who[i]; s *= 1 - c; if (s < 0.02) break; }
  return [s, by]; }
const DIRS = []; for (let i = 0; i < 14; i++) { const y = 1 - 2 * (i + 0.5) / 14, r = Math.sqrt(1 - y * y); DIRS.push([Math.cos(i * 2.4) * r, y, Math.sin(i * 2.4) * r]); }
/** Inside a solid: most ways out of here meet the back of a surface first. */
function inRock(G, L) { if (W.groundAt(L[0], L[2]) > L[1]) return 'ground'; const n = {}; let b = 0; for (const d of DIRS) { let t = 6, bk = false, w = ''; for (const h of hits(G, L, d, 6)) if (G.kind[h.i] >= 2 && G.leaf[h.i] < 0.5 && h.t < t) { t = h.t; bk = h.back; w = G.who[h.i]; } if (bk) { b++; n[w] = (n[w] || 0) + 1; } } return b >= 9 ? Object.entries(n).sort((p, q) => q[1] - p[1])[0][0] : ''; }
const roofOver = (G, q, up) => { let t = 99, w = ''; for (const h of hits(G, q, [0, 1, 0], up)) if (G.kind[h.i] >= 2 && G.leaf[h.i] < 0.5 && h.t < t) { t = h.t; w = G.who[h.i]; } return w; };
// The views of the review of 24 December 2026 (heading 0 to 15): here no more than two of the five points of him may be covered.
const PINS = { home: [[-11.5, -2.7, 0], [-6.7, -6.9, 4]], atoll: [[1805.5, -1074.9, 2], [1805.5, -1074.9, 14], [1804.4, -1085.6, 8], [1796.6, -1075.3, 13], [1812.8, -1082.7, 4], [1808, -1071.1, 12]], whalebone: [[566.8, 5411, 8], [566.8, 5402, 8]], kelprock: [[-4333.9, -1905.5, 5], [-4340.6, -1910.2, 13], [-4345.8, -1916.1, 10], [-4342.4, -1924.2, 11]] };
const WALKS = { home: [[-50, -36, -32, -40, -1.5]] };   // [from, to, view turned by]
const V = new THREE.Vector3(), clock = Date.now(); let bad = 0; const total = { views: 0, hidden: 0, out: 0, rock: 0, roof: 0, flat: 0 };
const ok = (c, t) => { console.log((c ? 'PASS  ' : 'FAIL  ') + t); if (!c) bad++; };
const only = (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : [...PATHS.keys()]).filter((k) => PATHS.has(k));
const busy = () => W.stats.tiles.queued > 0 || W.stats.islands.loading;
const stand = (x, z) => tw.player.setMode('walk', { x, z, y: W.walkHeight(x, z), facing: 0 });
for (const id of only) {
  const list = PATHS.get(id).filter((p) => p.pts.length > 1).flatMap((p) => along(p.pts).map((q) => [q[0], q[1], p.id])); if (!list.length) continue;
  globalThis.__twTeleport(list[0][0], list[0][1], 'walk', W.walkHeight(list[0][0], list[0][1]), 0, 0.14); await run(60); for (let k = 0; k < 60 && busy(); k++) await run(10); for (let k = 0; k < 80 && id === 'cliffs' && !tw.town.stats.built; k++) await run(10);
  const c = { views: 0, hidden: 0, out: 0, rock: 0, roof: 0, flat: 0 }, by = {}, ex = [];
  for (const [x, z, pid] of list) {
    tw.boat.position.set(x + 60, 0, z + 60); stand(x, z); await run(4); for (let k = 0; k < 40 && busy(); k++) await run(4); stand(x, z); page.frame(MS); const p = tw.player.position; if (tw.player.mode !== 'walk' || Math.hypot(p.x - x, p.z - z) > 2) continue;
    const G = gather(p.x, p.y, p.z, 11.5), C = [p.x, p.y + 1, p.z], under = roofOver(G, [p.x, p.y + 1.2, p.z], 7);
    for (let k = 0; k < 16; k++) { const yaw = k * Math.PI / 8; tw.cam.reset(yaw, 0.14); tw.cam.settle(); for (let i = 0; i < 24; i++) tw.cam.update(1 / 20); SHARED.see.value.w = 1; tw.camera.updateMatrixWorld(); const L = tw.camera.position.toArray(), rx = Math.cos(yaw), rz = -Math.sin(yaw); c.views++;
      const note = (what, w) => { c[what]++; by[what + ' ' + w] = (by[what + ' ' + w] || 0) + 1; if (ex.length < 400) ex.push([what, w, pid, p.x.toFixed(1), p.z.toFixed(1), k, Math.hypot(L[0] - p.x, L[1] - p.y - 1, L[2] - p.z).toFixed(1)].join(' ')); };
      const rock = inRock(G, L); if (rock) { note('rock', rock); continue; }
      V.set(p.x, p.y + 1, p.z).project(tw.camera); if (Math.abs(V.x) > 0.92 || Math.abs(V.y) > 0.98 || V.z > 1) { if (SHARED.bodyNear.value.x > 0.9 && SHARED.bodyNear.value.y > 0.6 && Math.hypot(L[0] - p.x, L[2] - p.z) < 1) { c.flat++; continue; } note('out', '-'); continue; }   // (flat: his back right against a wall: he has thinned out on purpose, camera.js tight, and the view stays level)
      if (!under) { const w = roofOver(G, L, 3.5); if (w) { note('roof', w); continue; } }
      let gone = 0, w = ''; for (const [h, s] of [[1.5, 0], [1.1, 0], [1.25, 0.2], [1.25, -0.2], [0.75, 0]]) { const [v, b] = shows(G, L, [p.x + rx * s, p.y + h, p.z + rz * s], C); if (v < 0.35) { gone++; w = w || b; } } if (gone >= 4) note('hidden', w); }
  }
  console.log(`${id}: ${list.length} places, ${c.views} views, hidden ${c.hidden}, out of the picture ${c.out}, in rock ${c.rock}, under a roof ${c.roof}, thinned out against a wall ${c.flat}   ${JSON.stringify(by)}   (${((Date.now() - clock) / 1000).toFixed(0)} s)`); if (LIST) console.log(ex.map((e) => '    ' + e).join('\n'));
  for (const k in total) total[k] += c[k]; for (const k of ['hidden', 'out', 'rock', 'roof']) ok(c[k] <= LIMIT[k] * c.views, `${id}: ${k} ${c[k]} of ${c.views}`); ok(c.flat <= 0.03 * c.views, `${id}: thinned out against a wall in few views: ${c.flat} of ${c.views}`);
  for (const [x, z, k] of PINS[id] || []) {
    tw.boat.position.set(x + 60, 0, z + 60); stand(x, z); await run(4); for (let i = 0; i < 40 && busy(); i++) await run(4); stand(x, z); page.frame(MS); const p = tw.player.position, G = gather(p.x, p.y, p.z, 11.5), C = [p.x, p.y + 1, p.z], yaw = k * Math.PI / 8;
    for (const from of [0, -2, 2, 6]) {   // straight there, and turned to from other headings (what the camera keeps from the view before may not hide him)
    if (from) { tw.cam.reset(yaw + from * Math.PI / 8, 0.14); tw.cam.settle(); for (let i = 0; i < 60; i++) tw.cam.update(1 / 60); } tw.cam.reset(yaw, 0.14); if (!from) tw.cam.settle(); let lo = 99, hi = 0; for (let i = 0; i < 450; i++) { tw.cam.update(1 / 60); if (i >= 210) { const d = tw.camera.position.distanceTo(p); lo = Math.min(lo, d); hi = Math.max(hi, d); } } tw.camera.updateMatrixWorld(); const L = tw.camera.position.toArray(), rx = Math.cos(yaw), rz = -Math.sin(yaw), by = []; for (const [h, s] of [[1.5, 0], [1.1, 0], [1.25, 0.2], [1.25, -0.2], [0.75, 0]]) { const [v, b] = shows(G, L, [p.x + rx * s, p.y + h, p.z + rz * s], C); if (v < 0.35) by.push(b); }
    V.set(p.x, p.y + 1, p.z).project(tw.camera); const flat = SHARED.bodyNear.value.x > 0.9 && SHARED.bodyNear.value.y > 0.6 && Math.hypot(L[0] - p.x, L[2] - p.z) < 1; ok(by.length <= 2 && (flat || (Math.abs(V.x) < 0.92 && Math.abs(V.y) < 0.98)) && !inRock(G, L), `${id}: seen at (${x}, ${z}) heading ${k} from ${from}: ${by.length} of 5 points covered ${by.join(' ')}, lens ${Math.hypot(L[0] - p.x, L[1] - p.y - 1, L[2] - p.z).toFixed(1)} m off`); ok(hi - lo < 0.15, `${id}: the lens is still while he stands at (${x}, ${z}) heading ${k} from ${from}: ${(hi - lo).toFixed(2)} m`); } }
  for (const [x0, z0, X, Z, turn] of WALKS[id] || []) { const yaw = Math.atan2(X - x0, Z - z0), D = Math.hypot(X - x0, Z - z0), n = Math.round(D / 4 * 60); let off = 0; tw.boat.position.set(x0 + 60, 0, z0 + 60); stand(x0, z0); await run(30); stand(x0, z0); tw.cam.reset(yaw + turn, 0.14); tw.cam.settle(); for (let f = 0; f < 90; f++) tw.cam.update(1 / 60);
    for (let f = 0; f <= n; f++) { const x = x0 + (X - x0) * f / n, z = z0 + (Z - z0) * f / n, q = tw.player.position; q.set(x, q.y + (W.walkHeight(x, z) - q.y) * 0.3, z); tw.cam.update(1 / 60); tw.camera.updateMatrixWorld(); V.set(x, q.y + 1, z).project(tw.camera); if (Math.abs(V.x) > 0.85 || Math.abs(V.y) > 0.98 || V.z > 1) off++; } ok(off <= n * 0.02, `${id}: walking past the boulders he stays in the picture: out in ${off} of ${n} frames`); }
  // a walk: 12 s along the longest path, the view kept behind him, then across it
  const P = PATHS.get(id).slice().sort((a, b) => b.pts.length - a.pts.length)[0].pts; for (const turn of [0, 1.6]) { let i = 1, [x, z] = P[0], yaw = Math.atan2(P[1][0] - x, P[1][1] - z), v0 = null, prev = null, jump = 0, pump = 0, dir = 0, last = 0, n = 0; stand(x, z); tw.cam.reset(yaw + turn, 0.14); tw.cam.settle(); for (let f = 0; f < 90; f++) tw.cam.update(1 / 60);
    for (let f = 0; f < 720 && i < P.length; f++) { let s = 4 / 60; while (s > 0 && i < P.length) { const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (d <= s) { [x, z] = P[i++]; s -= d; } else { x += (P[i][0] - x) / d * s; z += (P[i][1] - z) / d * s; s = 0; } } const q = tw.player.position; q.set(x, q.y + (W.walkHeight(x, z) - q.y) * 0.3, z); tw.cam.update(1 / 60); const L = tw.camera.position, D = Math.hypot(L.x - x, L.y - q.y - 1, L.z - z);
      if (prev && f > 10) { jump = Math.max(jump, Math.abs(D - last)); const s2 = D - last > 0.012 ? 1 : D - last < -0.012 ? -1 : 0; if (s2 && dir && s2 !== dir) pump++; if (s2) dir = s2; } prev = 1; last = D; n++; }
    console.log(`  walk ${id} ${turn ? 'across' : 'behind'}: ${n} frames, greatest change of the lens's distance in a frame ${jump.toFixed(2)} m, turns between in and out ${pump}`); ok(jump < 0.75 && pump <= 10, `${id}: no jump or pumping ${turn ? 'across' : 'behind'}`); }
}
console.log(`ALL: ${JSON.stringify(total)}`); console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
