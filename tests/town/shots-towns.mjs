// Towns and islands audit screenshots (Phase A). node --import ./tests/zone/on-index.mjs tests/towns/shots.mjs [place,...] [--hours=11,19.2,23] [--hud]
// Places: gull, home, cays, volcano, mangrove, atoll, kelprock, whalebone (default: all). For each place a few spots (helm approach,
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
    { const f2 = out1(2600), c2 = L.centre; out.push(['far', 'cam', { bx: f2.x, bz: f2.z, cx: f2.x, cy: 50, cz: f2.z, tx: c2.x, ty: 20, tz: c2.z }]); }   // 2.6 km out: beyond the near town's build range
  } else if (place === 'home') {
    const D = W.dock, sp = W.spawn;
    out.push(['helm-spawn', 'helm', { x: sp.x, z: sp.z, lx: 0, lz: 0 }]);
    out.push(['helm-approach', 'helm', { x: D.x - 10, z: D.zend - 160, lx: D.x, lz: D.zroot }]);
    out.push(['dock-walk', 'walk', { x: D.x, z: D.zroot - 8, lx: D.x, lz: D.zroot + 30 }]);
    out.push(['beach-walk', 'walk', { x: W.hut.x + 6, z: W.hut.z - 10, lx: W.hut.x, lz: W.hut.z }]);
    out.push(['distance', 'cam', { bx: 0, bz: -700, cx: 120, cy: 35, cz: -650, tx: 0, ty: 4, tz: 0 }]);
  } else if (place === 'cays') {
    const { lighthouseSite } = await import('/islands/cays.js'), Ls = lighthouseSite(I('cays'));
    const a = approach('cays', 220), b = { x: Ls.x - 140, z: Ls.z - 60 };
    out.push(['helm-approach', 'helm', { x: a.x, z: a.z, lx: Ls.x, lz: Ls.z }]);
    out.push(['helm-light', 'helm', { x: b.x, z: b.z, lx: Ls.x, lz: Ls.z }]);
    out.push(['cottage-walk', 'walk', { x: Ls.cottage.x - 10, z: Ls.cottage.z - 8, lx: Ls.cottage.x, lz: Ls.cottage.z }]);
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
    } catch (e) { process.exitCode = 1; console.log('FAIL', pl, name, e.message.split('\n')[0]); }
  }
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
