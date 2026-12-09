// Towns and islands audit screenshots (Phase A). node --import ./tests/zone/on-index.mjs tests/towns/shots.mjs [place,...] [--hours=11,19.2,23] [--hud]
// Places: gull, home, cays, volcano, mangrove, atoll, kelprock, whalebone (default: all), and on request ember-trail, ember-scar, gull-coves, gull-shingle, gull-arches. For each place a few spots (helm approach,
// anchorage, walking on the quay or dock, a distance view); each spot is shot at every hour given. Writes p4shots/towns/<place>-<spot>-<hh>.png.
// Helm and walk spots use the game's own camera; the distance spots place the camera by hand (the focus stays at the boat).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2);
const OUT = ROOT + 'p4shots/towns/'; mkdirSync(OUT, { recursive: true });
const PLACES = (args.find((a) => !a.startsWith('--')) || 'gull,home,cays,volcano,mangrove,atoll,kelprock,whalebone').split(',');
const HOURS = (args.find((a) => a.startsWith('--hours=')) || '--hours=11,19.2,23').slice(8).split(',').map(Number);
const RAIN = args.includes('--rain');
const SPOTS = (args.find((a) => a.startsWith('--spots=')) || '').slice(8).split(',').filter(Boolean);   // only these spot names
const TAG = (args.find((a) => a.startsWith('--tag=')) || '').slice(6);   // a suffix for before/after sets
const PICK = (args.find((a) => a.startsWith('--pick=')) || '').slice(7).split(';').filter(Boolean).map((q) => q.split(',').map(Number));   // pixels to name the mesh under (x,y;x,y)
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
if (!args.includes('--hud')) await h.page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
await h.ev(() => { const T = window.__tw; T.freeze = true; localStorage.clear(); });

// spots: [name, kind, args]; kind helm (boat at x,z heading toward look), walk (player at x,z facing look), cam (free camera; boat at bx,bz for the streaming focus)
const spotsFor = (place) => h.ev(async (place) => {
  const T = window.__tw, W = T.world, { ISLANDS } = await import('/atlas.js');
  const I = (id) => ISLANDS.find((q) => q.id === id);
  const out = [];
  const approach = (id, d, ang = 0, lift = 0) => {   // from the side facing home (or turned by ang), d metres off the island's radius
    const Q = I(id), a = Math.atan2(-Q.x, -Q.z) + ang, x = Q.x + Math.sin(a) * (Q.r + d), z = Q.z + Math.cos(a) * (Q.r + d);
    return { x, z, lx: Q.x, lz: Q.z, lift };
  };
  if (place === 'gull') {
    const L = T.town.layout || T.town.computeLayout(), S = L.spots, c = L.centre;
    const out1 = (u, v = 0) => L.W(u, v);
    const far = out1(320), mid = out1(170), anch = out1(95, 6), dist = out1(900);
    out.push(['helm-approach', 'helm', { x: far.x, z: far.z, lx: c.x, lz: c.z }]);
    out.push(['helm-inlet', 'helm', { x: mid.x, z: mid.z, lx: c.x, lz: c.z }]);
    out.push(['anchorage', 'helm', { x: anch.x, z: anch.z, lx: S.head.x, lz: S.head.z }]);
    out.push(['quay-walk', 'walk', { x: S.quayRoot.x, z: S.quayRoot.z, lx: S.tavern.x, lz: S.tavern.z }]);
    out.push(['street-walk', 'walk', { x: S.head.x, z: S.head.z, lx: c.x, lz: c.z }]);
    const t = S.tavern; out.push(['tavern-close', 'walk', { x: t.x + (S.head.x - t.x) * 0.0 + (L.ax) * 9, z: t.z + L.az * 9, lx: t.x, lz: t.z }]);
    out.push(['distance', 'cam', { bx: dist.x, bz: dist.z, cx: out1(700).x, cy: 60, cz: out1(700).z, tx: c.x, ty: 15, tz: c.z }]);
    out.push(['aerial', 'cam', { bx: anch.x, bz: anch.z, cx: out1(120, 60).x, cy: 70, cz: out1(120, 60).z, tx: out1(10).x, ty: 0, tz: out1(10).z }]);
  } else if (place === 'home') {
    const D = W.dock, sp = W.spawn;
    out.push(['helm-spawn', 'helm', { x: sp.x, z: sp.z, lx: 0, lz: 0 }]);
    out.push(['helm-approach', 'helm', { x: D.x - 10, z: D.zend - 160, lx: D.x, lz: D.zroot }]);
    out.push(['dock-walk', 'walk', { x: D.x, z: D.zroot - 8, lx: D.x, lz: D.zroot + 30 }]);
    out.push(['beach-walk', 'walk', { x: W.hut.x + 6, z: W.hut.z - 10, lx: W.hut.x, lz: W.hut.z }]);
    out.push(['camp-walk', 'walk', { x: W.fire.x + 4, z: W.fire.z + 4, lx: W.fire.x, lz: W.fire.z }]);   // the campfire and the drying rack
    if (W.hammock) { const M = W.hammock; out.push(['hammock-walk', 'walk', { x: M.x + M.uz * 6, z: M.z - M.ux * 6, lx: M.x, lz: M.z }]); }   // side on
    out.push(['dock-end', 'walk', { x: D.x + 0.4, z: D.zend + 7, lx: D.x + 0.4, lz: D.zend - 10 }]);   // the dock lanterns
    out.push(['distance', 'cam', { bx: 0, bz: -700, cx: 120, cy: 35, cz: -650, tx: 0, ty: 4, tz: 0 }]);
  } else if (place === 'cays') {
    const { lighthouseSite } = await import('/islands/cays.js'), Ls = lighthouseSite(I('cays'));
    const a = approach('cays', 220), b = { x: Ls.x - 140, z: Ls.z - 60 };
    out.push(['helm-approach', 'helm', { x: a.x, z: a.z, lx: Ls.x, lz: Ls.z }]);
    out.push(['helm-light', 'helm', { x: b.x, z: b.z, lx: Ls.x, lz: Ls.z }]);
    out.push(['cottage-walk', 'walk', { x: Ls.cottage.x - 10, z: Ls.cottage.z - 8, lx: Ls.cottage.x, lz: Ls.cottage.z }]);
    const C = Ls.cottage, B = { bx: Ls.x - 30, bz: Ls.z + 70 };   // the keeper's place: from the south-west, from above (into the cottage), up the path
    out.push(['keeper', 'cam', { ...B, cx: C.x - 24, cy: 9, cz: C.z + 20, tx: C.x - 3, ty: 2, tz: C.z - 1 }]);
    out.push(['keeper-top', 'cam', { ...B, cx: C.x + 2, cy: 16, cz: C.z + 9, tx: C.x, ty: 0, tz: C.z }]);
    out.push(['path-walk', 'walk', { x: Ls.x - 22, z: Ls.z + 12, lx: C.x, lz: C.z }]);
  } else if (place === 'gull-rocks') {   // the shore rocks and flint patches in Gullhaven's bay (G8): two clusters found by instance positions, each from the east and the west at 9 m
    const L = T.town.layout || T.town.computeLayout(), anch = L.W(95, 6), H = (x, z) => T.world.groundAt(x, z);
    for (const [nm, x, z] of [['a', -1529.5, -2995], ['b', -1394, -3052]]) for (const [dn, dx, dz] of [['e', 9, 0], ['w', -9, 0], ['n', 0, 9]])
      out.push([`rocks-${nm}${dn}`, 'cam', { bx: anch.x, bz: anch.z, cx: x + dx, cy: Math.max(H(x + dx, z + dz), 0) + 2.6, cz: z + dz, tx: x, ty: H(x, z) + 0.3, tz: z }]);
  } else if (place === 'cliff-volcano' || place === 'cliff-whalebone') {   // the island's cliff faces (shore.js cliffMesh): the three highest steep stretches, close (40 m out, 7 m up) and from 450 m
    const id = place.slice(6), { shape } = await import(`/islands/${id}.js`), Q = I(id), sh = shape(Q), H = (x, z) => sh.height(x, z), cand = [];
    for (let a = 0; a < 360; a += 2) {
      const th = a * Math.PI / 180, s = Math.sin(th), c = Math.cos(th); let R = Q.r * 1.3; while (R > 100 && H(Q.x + s * R, Q.z + c * R) < 0) R -= 1;
      const top = H(Q.x + s * (R - 12), Q.z + c * (R - 12)), foot = H(Q.x + s * (R - 2), Q.z + c * (R - 2));
      if (top - foot > 3) cand.push({ th, R, top });
    }
    cand.sort((p, q) => q.top - p.top); const pick = [];
    for (const L of cand) if (pick.length < 3 && pick.every((p) => Math.abs(Math.atan2(Math.sin(p.th - L.th), Math.cos(p.th - L.th))) > 0.7)) pick.push(L);
    pick.forEach((L, k) => { const s = Math.sin(L.th), c = Math.cos(L.th), x = Q.x + s * L.R, z = Q.z + c * L.R, sx = c * 25, sz = -s * 25;
      out.push([`cliff${k}-near`, 'cam', { bx: Q.x + s * (L.R + 200), bz: Q.z + c * (L.R + 200), cx: Q.x + s * (L.R + 40) + sx, cy: 7, cz: Q.z + c * (L.R + 40) + sz, tx: x - sx * 0.4, ty: L.top * 0.5, tz: z - sz * 0.4 }]);
      out.push([`cliff${k}-far`, 'cam', { bx: Q.x + s * (L.R + 500), bz: Q.z + c * (L.R + 500), cx: Q.x + s * (L.R + 450), cy: 20, cz: Q.z + c * (L.R + 450), tx: x, ty: L.top * 0.5, tz: z }]); });
  } else if (place === 'ember-trail') {   // walk the Emberpeak trail: five stops from the beach to the crater lake, facing uphill
    const { shape } = await import('/islands/volcano.js'), P = shape(I('volcano')).ember.trail.pts, n = P.length;
    for (const f of [0.05, 0.3, 0.55, 0.8, 0.97]) { const i = Math.min(n - 4, Math.floor(f * n)), p = P[i], q = P[i + 3]; out.push([`walk-${Math.round(f * 100)}`, 'walk', { x: p[0], z: p[1], lx: q[0], lz: q[1] }]); }
    for (const f of [0.3, 0.55, 0.8]) {   // the same stops from the downhill side, 22 m off the trail and 10 m above it (its banks and cut walls)
      const i = Math.floor(f * n), p = P[i], q = P[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]), sh = shape(I('volcano')), y = sh.height(p[0], p[1]);
      const sd = sh.height(p[0] - (q[1] - p[1]) / L * 22, p[1] + (q[0] - p[0]) / L * 22) < sh.height(p[0] + (q[1] - p[1]) / L * 22, p[1] - (q[0] - p[0]) / L * 22) ? 1 : -1, nx = -sd * (q[1] - p[1]) / L, nz = sd * (q[0] - p[0]) / L;   // from the downhill side
      out.push([`side-${Math.round(f * 100)}`, 'cam', { bx: p[0] + nx * 400, bz: p[1] + nz * 400, cx: p[0] + nx * 22, cy: Math.max(y + 10, sh.height(p[0] + nx * 22, p[1] + nz * 22) + 5), cz: p[1] + nz * 22, tx: p[0], ty: y, tz: p[1] }]);
    }
  } else if (place === 'ember-scar') {   // into Emberpeak's collapse scar from the sea: 700 m out at 25 m, and 350 m out at 60 m
    const { shape } = await import('/islands/volcano.js'), Q = I('volcano'), th = shape(Q).plan.collapse.th, s = Math.sin(th), c = Math.cos(th);
    for (const [nm, R, y] of [['far', 700, 25], ['near', 350, 60]])
      out.push([nm, 'cam', { bx: Q.x + s * (R + 100), bz: Q.z + c * (R + 100), cx: Q.x + s * R, cy: y, cz: Q.z + c * R, tx: Q.x, ty: 45, tz: Q.z }]);
  } else if (place === 'gull-coves') {   // the dry valleys where they meet the sea: the three lowest cliff tops, from 110 m out and 18 m up
    const { shape } = await import('/islands/cliffs.js'), Q = I('cliffs'), sh = shape(Q), H = (x, z) => sh.height(x, z), lows = [];
    for (let a = 0; a < 360; a += 2) {
      const th = a * Math.PI / 180, s = Math.sin(th), c = Math.cos(th); let R = 300; while (R < 760 && H(Q.x + s * R, Q.z + c * R) > 0) R += 2;
      if (sh.geo(Q.x + s * R, Q.z + c * R).bay > 0.2) continue;
      lows.push({ th, R, h: H(Q.x + s * (R - 25), Q.z + c * (R - 25)) });
    }
    lows.sort((p, q) => p.h - q.h); const pick = [];
    for (const L of lows) if (pick.length < 3 && pick.every((p) => Math.abs(Math.atan2(Math.sin(p.th - L.th), Math.cos(p.th - L.th))) > 0.5)) pick.push(L);
    pick.forEach((L, k) => { const s = Math.sin(L.th), c = Math.cos(L.th), x = Q.x + s * L.R, z = Q.z + c * L.R, ox = Q.x + s * (L.R + 110) + c * 30, oz = Q.z + c * (L.R + 110) - s * 30;
      out.push([`cove${k}`, 'cam', { bx: Q.x + s * (L.R + 200), bz: Q.z + c * (L.R + 200), cx: ox, cy: 18, cz: oz, tx: x, ty: L.h * 0.5, tz: z }]); });
  } else if (place === 'gull-arches') {   // Gullhaven's sea arches and cliffs: each arch from 300 m through it and from 300 m off its side; a cliff face at 1000 and 1400 m (near and far versions)
    const { shape } = await import('/islands/cliffs.js'), Q = I('cliffs'), sh = shape(Q);
    sh.gull.arches.forEach((A, k) => {
      for (const sg of [1, -1]) { const x = A.x + A.tx * 300 * sg, z = A.z + A.tz * 300 * sg; if (sh.height(x, z) < -3) { out.push([`arch${k}-300`, 'helm', { x, z, lx: A.x, lz: A.z }]); break; } }
      out.push([`arch${k}-side`, 'cam', { bx: A.x + A.rx * 320, bz: A.z + A.rz * 320, cx: A.x + A.rx * 300, cy: 12, cz: A.z + A.rz * 300, tx: A.x, ty: 14, tz: A.z }]);
    });
    const A = sh.gull.arches[0], th = Math.atan2(A.rx, A.rz) + 0.5, s = Math.sin(th), c = Math.cos(th);
    let R = 300; while (R < 760 && sh.height(Q.x + s * R, Q.z + c * R) > 0) R += 2;
    for (const d of [300, 1000, 1400]) out.push([`cliff-${d}`, 'cam', { bx: Q.x + s * (R + d), bz: Q.z + c * (R + d), cx: Q.x + s * (R + d), cy: 12, cz: Q.z + c * (R + d), tx: Q.x + s * R, ty: 15, tz: Q.z + c * R }]);
  } else if (place === 'gull-shingle') {   // Gullhaven's open shingle beaches (outside the bay): three gentle stretches, walking along the shore and from 7 m up
    const { shape } = await import('/islands/cliffs.js'), Q = I('cliffs'), sh = shape(Q), H = (x, z) => sh.height(x, z), cand = [];
    for (let a = 0; a < 360; a += 3) {
      const th = a * Math.PI / 180, s = Math.sin(th), c = Math.cos(th); let R = 300; while (R < 760 && H(Q.x + s * R, Q.z + c * R) > 0) R += 1;
      if (sh.geo(Q.x + s * R, Q.z + c * R).bay > 0.2) continue;
      let r = R; while (r > R - 40 && H(Q.x + s * r, Q.z + c * r) < 1.2) r -= 0.5;
      if (R - r < 6) continue;   // a steep shore: no beach
      cand.push({ th, R, r });
    }
    cand.sort((p, q) => (q.R - q.r) - (p.R - p.r)); const pick = [];
    for (const L of cand) if (pick.length < 3 && pick.every((p) => Math.abs(Math.atan2(Math.sin(p.th - L.th), Math.cos(p.th - L.th))) > 0.6)) pick.push(L);
    pick.forEach((L, k) => { const s = Math.sin(L.th), c = Math.cos(L.th), m = (L.R + L.r) / 2, x = Q.x + s * m, z = Q.z + c * m;
      out.push([`beach${k}`, 'walk', { x, z, lx: x + c * 20, lz: z - s * 20 }]);
      out.push([`beach${k}-top`, 'cam', { bx: Q.x + s * (L.R + 150), bz: Q.z + c * (L.R + 150), cx: Q.x + s * (L.R + 14) - c * 10, cy: 7, cz: Q.z + c * (L.R + 14) + s * 10, tx: x + c * 6, ty: 0.5, tz: z - s * 6 }]); });
  } else {
    const a = approach(place, 300), n = approach(place, 90, 0.5);
    out.push(['helm-300m', 'helm', { x: a.x, z: a.z, lx: a.lx, lz: a.lz }]);
    out.push(['helm-shore', 'helm', { x: n.x, z: n.z, lx: n.lx, lz: n.lz }]);
    const Q = I(place), d = approach(place, 1100, -0.3);
    out.push(['distance', 'cam', { bx: d.x, bz: d.z, cx: d.x, cy: 25, cz: d.z, tx: Q.x, ty: 20, tz: Q.z }]);
  }
  return out;
}, place);

const place = (kind, a) => h.ev(([kind, a]) => {
  const T = window.__tw, B = T.boat, P = T.player, W = T.world;
  const yaw = Math.atan2(a.lx - a.x, a.lz - a.z);
  if (kind === 'helm') { B.position.set(a.x, 0, a.z); B.heading = yaw; B.speed = 0; P.setMode('helm'); T.advance(3); T.cam.reset(B.heading); T.cam.settle(); }
  else if (kind === 'walk') { B.position.set(a.x + 50, 0, a.z + 50); B.speed = 0; P.setMode('walk', { x: a.x, z: a.z, facing: yaw }); T.advance(3); T.cam.reset(yaw); T.cam.settle(); }
  else { B.position.set(a.bx, 0, a.bz); B.speed = 0; P.setMode('helm'); T.advance(3); }
  for (let k = 0, calm = 0; k < 80 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; T.advance(0.5); }
  if (T.town && !T.town.built) for (let k = 0; k < 40 && T.town.building; k++) T.advance(0.5);
}, [kind, a]);
const setHour = (hr, kind, a) => h.ev(([hr, kind, a]) => {
  const T = window.__tw; T.state.g.time = hr / 24 * 1200; T.advance(1.5);
  if (kind === 'walk') { const yaw = Math.atan2(a.lx - a.x, a.lz - a.z); T.cam.reset(yaw); T.cam.settle(); T.advance(0.1); }
  if (kind === 'helm') { T.cam.reset(T.boat.heading); T.cam.settle(); T.advance(0.1); }
  if (kind === 'cam') { const C = T.camera; C.position.set(a.cx, a.cy, a.cz); C.lookAt(a.tx, a.ty, a.tz); C.updateMatrixWorld(); }
}, [hr, kind, a]);
const stats = () => h.ev(() => { const R = window.__tw.renderer.info.render; return { calls: R.calls, tris: R.triangles }; });

if (RAIN) await h.ev(() => { window.__tw.weather.force('squall'); window.__tw.advance(20); });
for (const pl of PLACES) {
  const spots = await spotsFor(pl);
  for (const [name, kind, a] of spots) {
    if (SPOTS.length && !SPOTS.includes(name)) continue;
    try {
      await place(kind, a);
      for (const hr of HOURS) {
        await setHour(hr, kind, a);
        await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await h.page.waitForTimeout(400);
        const f = `${pl}-${name}-${String(hr).replace('.', '_')}${RAIN ? '-rain' : ''}${TAG ? '-' + TAG : ''}.png`;
        await h.page.screenshot({ path: OUT + f, timeout: 240000 });
        const s = await stats();
        console.log('shot', f, `main pass ${s.calls} calls ${Math.round(s.tris / 1000)}k tris`);
        if (PICK.length) console.log('  pick', JSON.stringify(await h.ev(async (P) => {
          const T = window.__tw, THREE = await import('three'), rc = new THREE.Raycaster(), out = [];
          for (const [px, py] of P) { rc.setFromCamera(new THREE.Vector2(px / 640 - 1, 1 - py / 360), T.camera); const hit = rc.intersectObjects(T.scene.children, true).find((q) => q.object.visible && q.object.isMesh);
            out.push([px, py, hit ? `${hit.object.name || hit.object.type} < ${hit.object.parent?.name || ''}` : null, hit && +hit.distance.toFixed(0)]); }
          return out; }, PICK)));
      }
    } catch (e) { process.exitCode = 1; console.log('FAIL', pl, name, e.message.split('\n')[0]); }
  }
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
