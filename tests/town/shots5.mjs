// Screenshots for the town's night life and the lookout trail (agent town5): node --import ./tests/zone/on-index.mjs tests/town/shots5.mjs [town|trail]
import { open } from '../zone/harness.mjs';
const OUT = '/home/user/tidalwright/p4shots/town5/', which = process.argv[2] ?? 'town';
const h = await open('index-town.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.computeLayout(); __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1); __twTeleport(L.spots.quayEnd.x, L.spots.quayEnd.z, 'walk'); T.advance(1);
});
const hourTo = (hr) => h.ev((hr) => { const T = window.__tw; T.state.g.time = hr / 24 * 1200; T.advance(0.3); }, hr);
const cam = (x, y, z, tx, ty, tz, fov = 55) => h.ev(([x, y, z, tx, ty, tz, fov]) => { const T = window.__tw; T.noRender = false; T.camera.fov = fov; T.camera.updateProjectionMatrix(); T.camera.position.set(x, y, z); T.camera.lookAt(tx, ty, tz); T.camera.updateMatrixWorld(); T.town.update(0.001); }, [x, y, z, tx, ty, tz, fov]);
const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.waitForTimeout(700); await h.page.screenshot({ path: OUT + name + ".png", timeout: 240000 }); await h.ev(() => { window.__tw.noRender = true; }); console.log('shot', name); };
if (which === 'town') {
  // a view over the tavern and the street from the water side
  const V = await h.ev(() => { const L = window.__tw.town.layout, t = L.spots.tavern, a = L.B.tavern; return { t, ry: a.ry, hx: L.hx, hz: L.hz, doors: Object.fromEntries(Object.entries(L.doors).map(([k, D]) => [k, { x: D.x, z: D.z, y: D.y, nx: D.nx, nz: D.nz }])) }; });
  const D = V.doors.tavern, ov = (k = 1) => [D.x + D.nx * 11 * k + D.nz * 6, D.y + 5, D.z + D.nz * 11 * k - D.nx * 6];
  // dusk: 19.2 (people heading home)
  await hourTo(19.0); await h.ev(() => window.__tw.advance(30));
  { const [x, y, z] = ov(); await cam(x, y, z, D.x, D.y + 1, D.z - 1); await shot('dusk-tavern'); }
  // find a moment when somebody is going in at the office door with the door open
  const door = await h.ev(async () => {
    const T = window.__tw, L = T.town.layout; let found = null;
    for (let s = 0; s < 400 && !found; s++) { T.advance(0.5); for (const F of T.town.folk) { const Dd = L.doors[F.d.home]; if (F.st === 'toDoor' && Dd.open > 0.95 && Math.hypot(F.x - Dd.x, F.z - Dd.z) < 1.4 && Math.hypot(F.x - Dd.x, F.z - Dd.z) > 0.5) { found = { id: F.d.id, key: F.d.home, x: Dd.x, y: Dd.y, z: Dd.z, nx: Dd.nx, nz: Dd.nz, hour: T.state.hour() }; } } }
    return found;
  });
  console.log('doorway moment', JSON.stringify(door));
  if (door) { await cam(door.x + door.nx * 3.4 + door.nz * 1.8, door.y + 1.5, door.z + door.nz * 3.4 - door.nx * 1.8, door.x, door.y + 1.0, door.z, 50); await shot('dusk-doorway'); }
  await hourTo(21.4); await h.ev(() => window.__tw.advance(40));
  { const [x, y, z] = ov(); await cam(x, y, z, D.x, D.y + 1, D.z - 1); await shot('night-tavern'); }
  { const Dc = V.doors.cottage2 ?? V.doors.cottage0; await cam(Dc.x + Dc.nx * 9 + Dc.nz * 4, Dc.y + 4, Dc.z + Dc.nz * 9 - Dc.nx * 4, Dc.x, Dc.y + 1.5, Dc.z); await shot('night-cottage'); }
  { const q = await h.ev(() => { const L = window.__tw.town.layout; return { x: L.spots.quayEnd.x, z: L.spots.quayEnd.z, c: L.centre }; }); await cam(q.x, 9, q.z, q.c.x, 3, q.c.z, 60); await shot('night-harbour'); }
  await hourTo(5.2); await h.ev(() => window.__tw.advance(5));
  // morning: wait for somebody coming out through an open door
  const m = await h.ev(async () => {
    const T = window.__tw, L = T.town.layout; let found = null;
    for (let s = 0; s < 500 && !found; s++) { T.advance(0.5); for (const F of T.town.folk) { const Dd = L.doors[F.d.home]; if (F.st === 'leaving' && !F.hold && Dd.open > 0.95 && Math.hypot(F.x - Dd.x, F.z - Dd.z) > 1.3 && Math.hypot(F.x - Dd.x, F.z - Dd.z) < 2.2) found = { id: F.d.id, key: F.d.home, x: Dd.x, y: Dd.y, z: Dd.z, nx: Dd.nx, nz: Dd.nz, hour: T.state.hour() }; } }
    return found;
  });
  console.log('morning doorway', JSON.stringify(m));
  if (m) { await cam(m.x + m.nx * 3.6 + m.nz * 1.6, m.y + 1.5, m.z + m.nz * 3.6 - m.nx * 1.6, m.x, m.y + 1.0, m.z, 50); await shot('morning-doorway'); }
  await hourTo(7.0); await h.ev(() => window.__tw.advance(20));
  { const [x, y, z] = ov(); await cam(x, y, z, D.x, D.y + 1, D.z - 1); await shot('morning-tavern'); }
} else {
  await hourTo(11); await h.ev(() => window.__tw.advance(1));
  const V = await h.ev(() => { const L = window.__tw.town.layout, T = L.trail, n = T.pts.length, W = window.__tw.world; return { pts: T.pts, ys: T.ys, look: L.look, g: (x, z) => 0 }; }).catch(() => null);
  const pts = V.pts, n = pts.length, at = async (f, back = 7, up = 2.2, ahead = 14) => { const i = Math.round((n - 1) * f), j = Math.max(0, i - Math.round(back / 2)), k = Math.min(n - 1, i + Math.round(ahead / 2)); const y = await h.ev(([x, z]) => window.__tw.world.groundAt(x, z), pts[i]); const yk = await h.ev(([x, z]) => window.__tw.world.groundAt(x, z), pts[k]); await cam(pts[j][0], (await h.ev(([x, z]) => window.__tw.world.groundAt(x, z), pts[j])) + up, pts[j][1], pts[k][0], yk + 1.2, pts[k][1], 60); };
  for (const [name, f] of [['trailhead', 0.0], ['lower', 0.2], ['middle', 0.45], ['upper', 0.7], ['top', 0.92]]) { await at(f); await shot('trail-' + name); }
  // an overview from the sea side
  { const m = pts[Math.round(n * 0.5)], my = await h.ev(([x, z]) => window.__tw.world.groundAt(x, z), m); await cam(m[0] - 60, my + 70, m[1] + 110, m[0], my, m[1], 50); await shot('trail-overview'); }
  { const L = await h.ev(() => window.__tw.town.layout); const o = L.look; await cam(o.x - 12, o.y + 3.5, o.z - 8, o.x + 3, o.y + 1.5, o.z, 60); await shot('trail-platform'); }
  // dusk and night on the trail
  await hourTo(20.4); await h.ev(() => window.__tw.advance(1));
  await at(0.3, 6, 2.0, 16); await shot('trail-dusk');
  await hourTo(23.0); await h.ev(() => window.__tw.advance(1));
  await at(0.3, 6, 2.0, 16); await shot('trail-night');
}
console.log('errors', h.errors);
await h.close();
