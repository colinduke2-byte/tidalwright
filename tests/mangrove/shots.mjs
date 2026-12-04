// Screenshots of the mangroves and rowing (agent U): node tests/mangrove/shots.mjs [only,names]
// Saves p4shots/mangrove/<name>.png.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/mangrove/'; mkdirSync(OUT, { recursive: true });
const only = (process.argv[2] || '').split(',').filter(Boolean);
const h = await open('index-mangrove.html', 'play=1&hour=10', { width: 1280, height: 720 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const { ISLANDS } = await import('/atlas.js'); const I = ISLANDS.find((i) => i.id === 'mangrove');
  window.__I = I;
  tw.boat.position.set(I.x - 300, 0, I.z - 104); tw.boat.heading = Math.PI / 2; tw.player.setMode('helm');
  for (let k = 0; k < 240 && !tw.mangroves.forests.some((f) => f.canals.length); k++) tw.advance(0.5);
  for (let k = 0; k < 16; k++) tw.advance(0.5);
});
const along = `(id, f) => { const F = window.__tw.mangroves.forests.find((f) => f.canals.length), C = F.canals.find((c) => c.id === id), s = C.len * f, P = C.pts; let i = 0; while (i < P.length - 2 && C.cum[i + 1] < s) i++; const u = (s - C.cum[i]) / (C.cum[i + 1] - C.cum[i]); return [P[i][0] + (P[i + 1][0] - P[i][0]) * u, P[i][1] + (P[i + 1][1] - P[i][1]) * u, Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1])]; }`;
const VIEWS = {
  // rowing up Heron Run under the canopy, camera behind
  'tunnel-row': async () => h.ev(([A]) => { const tw = window.__tw, at = eval(A), [x, z, hd] = at('heron', 0.3); tw.boat.position.set(x, 0, z); tw.boat.heading = hd; tw.player.setMode('helm'); if (!tw.rowing.out) tw.rowing.toggle(0); tw.keys.add('KeyW'); tw.advance(6); tw.cam.zoom = 0.6; tw.cam.reset(tw.boat.heading, 0.42); tw.advance(0.6); tw.cam.settle(); }, [along]),
  // the same, closer: the oars and the rower
  'oars-close': async () => h.ev(() => { const tw = window.__tw; tw.cam.zoom = 0.45; tw.cam.reset(tw.boat.heading + 2.4, 0.35); tw.advance(0.4); tw.cam.settle(); tw.keys.clear(); }),
  // Eel Cut from above at the default helm camera
  'canal-helm': async () => h.ev(([A]) => { const tw = window.__tw, at = eval(A), [x, z, hd] = at('eel', 0.45); tw.boat.position.set(x, 0, z); tw.boat.heading = hd; tw.advance(1); tw.cam.zoom = 1.5; tw.cam.reset(hd, null); tw.advance(0.5); tw.cam.settle(); }, [along]),
  // the island from 300 m
  'isles-300m': async () => h.ev(() => { const tw = window.__tw, I = window.__I; if (tw.rowing.out) tw.rowing.toggle(0); tw.boat.position.set(I.x - 520, 0, I.z - 420); tw.boat.heading = Math.atan2(I.x - tw.boat.position.x, I.z - tw.boat.position.z); tw.advance(3); tw.cam.zoom = 1.5; tw.cam.reset(tw.boat.heading, null); tw.cam.settle(); }),
  // the Grandmother Tree from her pool
  'grandmother': async () => h.ev(() => { const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), P = F.pools.find((p) => p.id === 'grandmother'); tw.boat.position.set(P.x, 0, P.z + 6); tw.boat.heading = Math.PI; tw.advance(2); tw.cam.zoom = 0.55; tw.cam.reset(Math.PI, 0.3); tw.advance(0.4); tw.cam.settle(); }),
  // walking on the mud among fiddler crabs and snorkel roots
  'mudflat-crabs': async () => h.ev(() => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), c = F.crabs.find((q) => q.y > 0.2 && q.y < 0.5) || F.crabs[0];
    tw.player.setMode('walk', { x: c.x + 3.6, z: c.z + 3.6, facing: Math.atan2(-1, -1) }); tw.advance(1.5); tw.cam.reset(Math.atan2(-1, -1), 0.6); tw.cam.settle(); tw.advance(0.3);
    window.__camHook = () => { tw.camera.position.set(c.x + 1.3, c.y + 1.1, c.z + 1.3); tw.camera.lookAt(c.x, c.y + 0.05, c.z); tw.camera.updateMatrixWorld(); };   // close on the crab
  }),
  // diving among the roots: the nursery
  'nursery-dive': async () => h.ev(() => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), s = F.shoals.find((q) => q.y < -0.6) || F.shoals[0];
    tw.player.setMode('dive', { x: s.x + 3.5, z: s.z + 1.5, y: s.y, facing: Math.atan2(-3.5, -1.5) }); tw.player.velocity.set(0, 0, 0); for (let k = 0; k < 8; k++) { tw.advance(0.5); tw.player.position.set(s.x + 3.5, s.y, s.z + 1.5); tw.player.velocity.set(0, 0, 0); }
    tw.player.position.set(s.x + 3.5, s.y, s.z + 1.5); tw.cam.reset(Math.atan2(-3.5, -1.5), 0.05); tw.cam.settle(); tw.advance(0.2); tw.player.position.set(s.x + 3.5, s.y, s.z + 1.5); tw.advance(0.05);
  }),
  // the Still Pool at night: fireflies and the rings of something feeding
  'still-night': async () => h.ev(() => {
    const tw = window.__tw, F = tw.mangroves.forests.find((f) => f.canals.length), P = F.pools.find((p) => p.id === 'still-pool');
    tw.player.setMode('helm'); tw.state.g.time = 22.5 / 24 * 1200; tw.boat.position.set(P.x + 4, 0, P.z + 7); tw.boat.heading = Math.PI * 0.8; tw.advance(4); tw.cam.zoom = 0.5; tw.cam.reset(Math.PI * 0.8, 0.3); tw.advance(0.3); tw.cam.settle();
  }),
  // the rower close up: the camera is put by hand beside the cockpit (the helm camera does not come this close)
  'rower': async () => h.ev(([A]) => {
    const tw = window.__tw, at = eval(A), [x, z, hd] = at('eel', 0.3); tw.player.setMode('helm'); tw.boat.position.set(x, 0, z); tw.boat.heading = hd;
    if (!tw.rowing.out) tw.rowing.toggle(0); tw.keys.add('KeyW'); tw.advance(4); tw.advance(0.45 * 2.3);
    tw.keys.clear(); tw.keys.add('KeyW');
    window.__camHook = () => { const B = tw.boat, fx = Math.sin(B.heading), fz = Math.cos(B.heading); tw.camera.position.set(B.position.x + fx * 3.2 + fz * 3.6, B.position.y + 3.0, B.position.z + fz * 3.2 - fx * 3.6); tw.camera.lookAt(B.position.x - fx * 1.6, B.position.y + 1.0, B.position.z - fz * 1.6); tw.camera.updateMatrixWorld(); };
  }, [along]),
  // the small stands elsewhere (mangroves.js EXTRA): fly the boat over and look at the nearest one
  'palmring-stand': async () => h.ev(async () => standView('palmring-lagoon')),
  'driftwood-stand': async () => h.ev(async () => standView('driftwood-lee')),
};
await h.ev(() => {
  window.standView = (id) => {
    const tw = window.__tw; tw.state.g.time = 10 / 24 * 1200; if (tw.rowing.out) tw.rowing.toggle(0);
    const A = { 'palmring-lagoon': [1900, -1300], 'driftwood-lee': [0, 0] }[id];
    tw.boat.position.set(A[0] + 150, 0, A[1] + 150); tw.player.setMode('helm'); tw.advance(2);
    const F = tw.mangroves.forests.find((f) => f.island === id);
    if (!F || !F.stands.length) { console.log('no stand ' + id); return; }
    const s = F.stands[Math.floor(F.stands.length / 2)];
    let bx = s.x + 22, bz = s.z + 22; for (let k = 0; k < 40 && tw.world.groundAt(bx, bz) > -1.5; k++) { bx += 4; bz += 4; }
    tw.boat.position.set(bx, 0, bz); tw.boat.heading = Math.atan2(s.x - bx, s.z - bz); tw.boat.speed = 0; tw.advance(1.5);
    tw.cam.zoom = 0.6; tw.cam.reset(tw.boat.heading, 0.4); tw.cam.settle(); window.__standInfo = { id, n: F.stands.length, x: s.x, z: s.z };
  };
});
for (const [name, fn] of Object.entries(VIEWS)) {
  if (only.length && !only.includes(name)) { if (name === 'tunnel-row') await fn(); continue; }
  await fn();
  await h.ev(() => { if (window.__camHook) { window.__camHook(); window.__camHook = null; } window.__tw.renderer.render(window.__tw.scene, window.__tw.camera); });
  await h.page.screenshot({ path: OUT + name + '.png' });
  const st = await h.ev(() => { const R = window.__tw.renderer.info.render; return { tris: R.triangles, calls: R.calls }; });
  console.log(name, JSON.stringify(st), name.endsWith('-stand') ? JSON.stringify(await h.ev(() => window.__standInfo)) : '');
}
console.log(h.errors.length ? 'errors: ' + h.errors.join(' | ') : 'no console errors');
await h.close();
