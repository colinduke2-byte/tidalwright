// Close-up foliage shots (leaves): node --import ./tests/zone/on-index.mjs tests/leaves/shots.mjs <tag> [views,comma] [hours,comma]
// Saves p4shots/leaves/<tag>-<view>-<hour>.png and prints triangles and calls of each frame.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/leaves/'; mkdirSync(OUT, { recursive: true });
const tag = process.argv[2] || 'x';
const only = (process.argv[3] || '').split(',').filter(Boolean);
const hours = (process.argv[4] || '11,18.5,23').split(',').map(Number);
const h = await open('index-mangrove.html', 'play=1&hour=11', { width: 1280, height: 720 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove'); window.__I = I;
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.boat.heading = Math.PI / 2; tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 16; k++) tw.advance(0.5);
});
const VIEWS = {
  // helm camera, boat ~20 m off the fringe, looking at the canopy
  'fringe-helm': (hr) => h.ev(([hr]) => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length); tw.state.g.time = hr / 24 * 1200;
    if (tw.rowing.out) tw.rowing.toggle(0);
    const cand = F.stands.filter((s) => s.h < 0.6 && !s.big);
    let best = null;
    for (const s of cand) for (let a = 0; a < 6.28; a += 0.5) {
      const bx = s.x + Math.sin(a) * 20, bz = s.z + Math.cos(a) * 20;
      if (tw.world.groundAt(bx, bz) < -2.2) { const n = cand.filter((q) => Math.hypot(q.x - s.x, q.z - s.z) < 14).length; if (!best || n > best.n) best = { n, bx, bz, a, s }; }
    }
    tw.boat.position.set(best.bx, 0, best.bz); tw.boat.heading = Math.atan2(best.s.x - best.bx, best.s.z - best.bz); tw.boat.speed = 0; tw.player.setMode('helm');
    tw.advance(3); tw.cam.zoom = 0.45; tw.cam.reset(tw.boat.heading, 0.28); tw.cam.settle(); tw.advance(0.3);
    return [best.bx, best.bz];
  }, [hr]),
  'canal-helm': (hr) => h.ev(([hr]) => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length); tw.state.g.time = hr / 24 * 1200;
    const C = F.canals.find((c) => c.id === 'lantern'), s = C.len * 0.3, P = C.pts; let i = 0; while (i < P.length - 2 && C.cum[i + 1] < s) i++;
    const u = (s - C.cum[i]) / (C.cum[i + 1] - C.cum[i]);
    tw.boat.position.set(P[i][0] + (P[i + 1][0] - P[i][0]) * u, 0, P[i][1] + (P[i + 1][1] - P[i][1]) * u); tw.boat.heading = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); tw.boat.speed = 0;
    tw.player.setMode('helm'); tw.advance(2); tw.cam.zoom = 0.7; tw.cam.reset(tw.boat.heading, 0.35); tw.cam.settle(); tw.advance(0.3);
  }, [hr]),
  // on foot among the stands, looking up into a crown
  // rowing through a tunnel of Heron Run: boat at a fraction of the canal's length (env TUN, default 0.3), helm camera, camera behind and low
  'tunnel': (hr) => h.ev(([hr, f]) => {
    const tw = window.__tw, F = tw.mangroves.forests.find((q) => q.canals.length); tw.state.g.time = hr / 24 * 1200;
    const C = F.canals.find((c) => c.id === 'heron'), sd = C.len * f, P = C.pts; let i = 0; while (i < P.length - 2 && C.cum[i + 1] < sd) i++;
    const u = (sd - C.cum[i]) / (C.cum[i + 1] - C.cum[i]);
    tw.boat.position.set(P[i][0] + (P[i + 1][0] - P[i][0]) * u, 0, P[i][1] + (P[i + 1][1] - P[i][1]) * u); tw.boat.heading = Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); tw.boat.speed = 0;
    tw.player.setMode('helm'); if (!tw.rowing.out) tw.rowing.toggle(0); tw.advance(2); tw.cam.zoom = 0.6; tw.cam.reset(tw.boat.heading, 0.4); tw.cam.settle(); tw.advance(0.3);
  }, [hr, Number(process.env.TUN || 0.3)]),
  'foot': (hr) => h.ev(([hr]) => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length); tw.state.g.time = hr / 24 * 1200;
    const s = F.stands.filter((q) => q.h > 0.3 && q.h < 1.2 && !q.big && !q.lean)[40];
    const px = s.x + 7, pz = s.z + 7; tw.player.setMode('walk', { x: px, z: pz, facing: Math.atan2(-1, -1) }); tw.advance(2); tw.cam.reset(Math.atan2(-1, -1), 0.3); tw.cam.settle(); tw.advance(0.3);
    window.__camHook = () => { tw.camera.position.set(px, s.y + 1.8, pz); tw.camera.lookAt(s.x, s.y + 4.6, s.z); tw.camera.updateMatrixWorld(); };
  }, [hr]),
  // home island: a palm and a bush from where a walker stands
  'home-palm': (hr) => h.ev(([hr]) => {
    const tw = window.__tw; tw.state.g.time = hr / 24 * 1200;
    const o = tw.world.obstacles.filter((q) => q.r === 0.5 && !q.bush && Math.hypot(q.x, q.z) < 50)[3];
    tw.boat.position.set(o.x + 80, 0, o.z + 80); const px = o.x + 9, pz = o.z + 9;
    tw.player.setMode('walk', { x: px, z: pz, facing: Math.atan2(-1, -1) }); tw.advance(2); tw.cam.reset(Math.atan2(-1, -1), 0.3); tw.cam.settle(); tw.advance(0.3);
    const y = tw.world.groundAt(o.x, o.z); window.__camHook = () => { tw.camera.position.set(px, y + 1.7, pz); tw.camera.lookAt(o.x, y + 6.2, o.z); tw.camera.fov = 70; tw.camera.updateProjectionMatrix(); tw.camera.updateMatrixWorld(); };
  }, [hr]),
  'home-bush': (hr) => h.ev(([hr]) => {
    const tw = window.__tw; tw.state.g.time = hr / 24 * 1200;
    const ob = tw.world.obstacles, o = ob.filter((q) => q.bush && Math.hypot(q.x, q.z) < 40 && q.r > 0.9 && !ob.some((w) => w !== q && Math.hypot(w.x - q.x, w.z - q.z) < 6))[0] || ob.filter((q) => q.bush)[2];
    tw.boat.position.set(o.x + 80, 0, o.z + 80); const px = o.x + 3.4, pz = o.z + 3.4;
    tw.player.setMode('walk', { x: px, z: pz, facing: Math.atan2(-1, -1) }); tw.advance(2); tw.cam.reset(Math.atan2(-1, -1), 0.3); tw.cam.settle(); tw.advance(0.3);
    const y = tw.world.groundAt(o.x, o.z); window.__camHook = () => { tw.camera.position.set(px, y + 1.4, pz); tw.camera.lookAt(o.x, y + 0.8, o.z); tw.camera.updateMatrixWorld(); };
  }, [hr]),
};
for (const [name, fn] of Object.entries(VIEWS)) {
  if (only.length && !only.includes(name)) continue;
  for (const hr of hours) {
    await fn(hr);
    await h.ev(() => { window.__tw.advance(0.2); if (window.__camHook) { window.__camHook(); window.__camHook = null; } window.__tw.renderer.render(window.__tw.scene, window.__tw.camera); });
    await h.page.screenshot({ path: `${OUT}${tag}-${name}-${hr}.png`, timeout: 120000 });
    const st = await h.ev(() => { const R = window.__tw.renderer.info.render; return { tris: R.triangles, calls: R.calls }; });
    console.log(name, hr, JSON.stringify(st));
  }
}
console.log(h.errors.length ? 'errors: ' + h.errors.join(' | ') : 'no console errors');
await h.close();
