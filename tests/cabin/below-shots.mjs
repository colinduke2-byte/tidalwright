// Below decks (Phase 8): a few pictures per boat of the cabin shell, the second compartment and the light, noon and night.
//   node --import ./tests/zone/on-index.mjs tests/cabin/below-shots.mjs [tiers, default 1,2,3,6,9,0,7,10]   -> p8shots/below/*.png
// Prints the cabin's draw calls and triangles and any console errors.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const tiers = (process.argv[2] || '1,2,3,6,9,0,7,10').split(',').map(Number);
const OUT = ROOT + 'p8shots/below/'; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1', { width: 960, height: 540 });
await h.ev(async () => {
  const tw = window.__tw; tw.freeze = true;
  const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s);
  window.__go = async (tier, hour) => {
    const Y = await import('./shipyard.js'); const up = {}; for (const k of Y.UP_KEYS) up[k] = Y.UPGRADES[k].levels.length;
    tw.yard.preview({ tier, owned: [0, 1, 2, 3], up, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force('calm', { instant: true }); tw.state.g.time = hour * 50; tw.player.setMode('helm');
    tw.boat.position.set(160, 0, -260); tw.boat.heading = 2.2; tw.boat.speed = 0; if (tw.boat.setAnchor) tw.boat.setAnchor(true); tw.advance(1);
    const { RIG } = await import('./ship.js'), G = RIG[tier], hz = G.houses[G.cabin || 0].z0;
    tw.crew.standAt(0, hz - 0.3); tw.advance(0.3); tw.cabins.goBelow(); tw.advance(3);
  };
  // a fixed camera in boat space (x, y, z) looking at (lx, ly, lz)
  window.__cam = (p, l, fov = 70) => { const C = tw.camera, B = tw.boat; const V = C.position.constructor;
    tw.cam.room = () => { B.group.updateMatrixWorld(); C.up.set(0, 1, 0); C.position.copy(new V(...p).applyMatrix4(B.group.matrixWorld)); C.lookAt(new V(...l).applyMatrix4(B.group.matrixWorld)); C.fov = fov; C.near = 0.02; C.updateProjectionMatrix(); return { dist: 0, fov, near: 0.02 }; };
    if (tw.player.model) tw.player.model.visible = false; tw.advance(0.05); };
  window.__cost = () => { let calls = 0, tris = 0; tw.cabins.group.traverse((o) => { if (o.isMesh && o.visible) { calls++; tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); return { calls, tris: tris | 0 }; };
});
const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png', timeout: 240000 }); console.log('shot', name); };
const HOURS = (process.env.BELOW_HOURS || '11,22').split(',').map(Number);
for (const tier of tiers) {
  for (const hour of HOURS) {
    await h.ev(([t, hr]) => window.__go(t, hr), [tier, hour]);
    const P = await h.ev(() => { const p = window.__tw.cabins.plan; return { sit: p.sit, sole: p.sole, za: p.za, zf: p.zf, zx: p.zx, yc: p.yc, walk: p.walk, seat: p.seat, where: p.where || p.room, cost: window.__cost() }; });
    if (hour === 11) console.log(`t${tier}`, JSON.stringify(P));
    const n = hour === 11 ? 'noon' : 'night';
    if (P.sit) {
      const e = [P.seat.x, P.seat.y + 0.74, P.seat.z];
      await h.ev(([e, P]) => window.__cam(e, [0, P.sole + 0.3, P.zx + 0.2]), [e, P]); await shot(`t${tier}-${n}-forward`);
      if (hour === 11) { await h.ev(([e, P]) => window.__cam(e, [-1, P.sole + 0.5, P.za + 0.2]), [e, P]); await shot(`t${tier}-${n}-aft`); }
    } else {
      const ez = P.walk.z0 + 0.1, ey = P.sole + 1.46;
      await h.ev(([ez, ey, P]) => window.__cam([0.05, ey, ez], [0, P.sole + 0.6, P.zf + 1]), [ez, ey, P]); await shot(`t${tier}-${n}-forward`);
      if (P.zx > P.zf + 0.1) { await h.ev(([P]) => window.__cam([0, P.sole + 1.2, P.walk.z1 + 0.05], [0, P.sole + 0.6, P.zx]), [P]); await shot(`t${tier}-${n}-through-door`); }
      if (hour === 11) { await h.ev(([P]) => window.__cam([-0.1, P.sole + 1.46, P.walk.z1], [0.3, P.sole + 0.5, P.za]), [P]); await shot(`t${tier}-${n}-aft`); }
    }
  }
}
console.log(h.errors.slice(0, 10).join('\n') || 'no console errors');
await h.close();
