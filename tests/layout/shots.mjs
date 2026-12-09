// Layout review (Phase 8) screenshots in the game: approach, harbour, dock, streets and marks of each place, at 11:00.
//   node --import ./tests/zone/on-index.mjs tests/layout/shots.mjs [spot,...]   -> p8shots/layout/<spot>.png (1280 x 720, deviceScaleFactor 1)
// Spots are worked out from the game's own layout (town.layout, world.dock, the island modules) so they follow any reshaping.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p8shots/layout/'; mkdirSync(OUT, { recursive: true });
const ONLY = (process.argv[2] || '').split(',').filter(Boolean);
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
await h.ev(() => { window.__tw.freeze = true; });
const spots = await h.ev(async () => {
  const T = window.__tw, W = T.world, { ISLANDS } = await import('/atlas.js'), I = (id) => ISLANDS.find((q) => q.id === id), out = [];
  const L = T.town.layout || T.town.computeLayout(), S = L.spots, c = L.centre, U = (u, v = 0) => L.W(u, v);
  const off = (id, d, ang = 0) => { const Q = I(id), a = Math.atan2(-Q.x, -Q.z) + ang; return { x: Q.x + Math.sin(a) * (Q.r + d), z: Q.z + Math.cos(a) * (Q.r + d), lx: Q.x, lz: Q.z }; };
  out.push(['gull-approach', 'helm', { ...U(330), lx: c.x, lz: c.z }]);
  out.push(['gull-harbour', 'helm', { ...U(110, 4), lx: S.head.x, lz: S.head.z }]);
  out.push(['gull-quay', 'walk', { x: S.quayEnd.x, z: S.quayEnd.z, lx: S.tavern.x, lz: S.tavern.z }]);
  out.push(['gull-street', 'walk', { x: S.chandlery.x, z: S.chandlery.z, lx: S.head.x, lz: S.head.z }]);
  out.push(['gull-slip', 'walk', { x: S.head.x, z: S.head.z, lx: L.slip.x0, lz: L.slip.z0 }]);
  { const a = U(40, 0); out.push(['gull-aerial', 'cam', { bx: U(120).x, bz: U(120).z, cx: U(150, 30).x, cy: 95, cz: U(150, 30).z, tx: a.x, ty: 0, tz: a.z }]); }
  const D = W.dock;
  out.push(['home-approach', 'helm', { x: D.x - 20, z: D.zend - 150, lx: 0, lz: 0 }]);
  out.push(['home-aerial', 'cam', { bx: D.x, bz: D.zend - 40, cx: 70, cy: 75, cz: 95, tx: 0, ty: 2, tz: 5 }]);
  out.push(['home-pointers', 'walk', { x: -28, z: -22, lx: -34, lz: -16 }]);
  const { lighthouseSite } = await import('/islands/cays.js'), Ls = lighthouseSite(I('cays'));
  out.push(['cays-jetty', 'helm', { x: Ls.x - 45, z: Ls.z + 70, lx: Ls.x - 30, lz: Ls.z }]);
  out.push(['cays-aerial', 'cam', { bx: Ls.x - 30, bz: Ls.z + 80, cx: Ls.x - 60, cy: 55, cz: Ls.z + 70, tx: Ls.x - 22, ty: 0, tz: Ls.z + 5 }]);
  out.push(['atoll-dock', 'helm', { x: 1826, z: -1135, lx: 1826, lz: -1090 }]);
  out.push(['atoll-approach', 'helm', { ...off('atoll', 300, 0.2) }]);
  out.push(['whalebone-jetty', 'helm', { x: 560, z: 5330, lx: 600, lz: 5420 }]);
  out.push(['whalebone-approach', 'helm', { ...off('whalebone', 300) }]);
  out.push(['volcano-approach', 'helm', { ...off('volcano', 300) }]);
  out.push(['volcano-beach', 'helm', { x: -2440, z: 1420, lx: -2600, lz: 1460 }]);
  out.push(['mangrove-approach', 'helm', { ...off('mangrove', 260) }]);
  out.push(['mangrove-outpost', 'cam', { bx: 2120, bz: 2380, cx: 2120, cy: 40, cz: 2385, tx: 2165, ty: 0, tz: 2425 }]);
  out.push(['kelprock-approach', 'helm', { ...off('kelprock', 250) }]);
  return out;
});
const place = (kind, a) => h.ev(([kind, a]) => {
  const T = window.__tw, B = T.boat, P = T.player, W = T.world, yaw = Math.atan2(a.lx - a.x, a.lz - a.z);
  if (kind === 'helm') { B.position.set(a.x, 0, a.z); B.heading = yaw; B.speed = 0; P.setMode('helm'); T.advance(3); T.cam.reset(B.heading); T.cam.settle(); }
  else if (kind === 'walk') { B.position.set(a.x + 50, 0, a.z + 50); B.speed = 0; P.setMode('walk', { x: a.x, z: a.z, facing: yaw }); T.advance(3); T.cam.reset(yaw); T.cam.settle(); }
  else { B.position.set(a.bx, 0, a.bz); B.speed = 0; P.setMode('helm'); T.advance(3); }
  for (let k = 0, calm = 0; k < 80 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; T.advance(0.5); }
  if (T.town && !T.town.built) for (let k = 0; k < 40 && T.town.building; k++) T.advance(0.5);
  T.advance(1);
  if (kind === 'walk') { T.cam.reset(yaw); T.cam.settle(); T.advance(0.1); }
  if (kind === 'helm') { T.cam.reset(T.boat.heading); T.cam.settle(); T.advance(0.1); }
  if (kind === 'cam') { const C = T.camera; C.position.set(a.cx, a.cy, a.cz); C.lookAt(a.tx, a.ty, a.tz); C.updateMatrixWorld(); }
}, [kind, a]);
for (const [name, kind, a] of spots) {
  if (ONLY.length && !ONLY.includes(name)) continue;
  try {
    await place(kind, a);
    await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await h.page.screenshot({ path: OUT + name + '.png', timeout: 300000 });
    console.log('shot', name, new Date().toISOString().slice(11, 19));
  } catch (e) { process.exitCode = 1; console.log('FAIL', name, e.message.split('\n')[0]); }
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
