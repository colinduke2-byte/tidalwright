// Towns and islands audit screenshots (Phase A). node --import ./tests/zone/on-index.mjs tests/towns/shots.mjs [place,...] [--hours=11,19.2,23] [--hud]
// Places: gull, home, cays, volcano, mangrove, atoll, kelprock, whalebone (default: all), and on request ember-trail, ember-scar, gull-coves. For each place a few spots (helm approach,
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
      }
    } catch (e) { console.log('FAIL', pl, name, e.message.split('\n')[0]); }
  }
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
