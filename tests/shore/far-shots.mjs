// Far views of every island (Phase 8, shores): node --import ./tests/zone/on-index.mjs tests/shore/far-shots.mjs <label> [ids] [dists] [--hour=11] [--wx=clear]
// For each island, the boat is put 500 m, 2 km and 5 km off its shore (on the bearing towards the home island, or due south of
// home itself) with the helm camera looking at it; saves p8shots/shores/<label>-<id>-<dist>.png, and a zoomed copy
// (<label>-<id>-<dist>-zoom.png, a 20 degree lens) that shows the waterline the way a player staring at it sees it.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const pos = args.filter((a) => !a.startsWith('--'));
const label = pos[0] || 'now', ids = pos[1] && pos[1] !== 'all' ? pos[1].split(',') : null, dists = (pos[2] || '500,2000,5000').split(',').map(Number);
const OUT = `${ROOT}p8shots/shores/`; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', `play=1&hour=${flags.hour || 11}&wx=${flags.wx || 'clear'}`, { width: 1280, height: 720 });
await h.page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });   // the picture without the HUD
await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5); });
const list = await h.ev(async () => (await import('/atlas.js')).ISLANDS.map((I) => I.id));
for (const id of list) {
  if (ids && !ids.includes(id)) continue;
  for (const d of dists) {
    const info = await h.ev(async ([id, d]) => {
      const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player, { ISLANDS } = await import('/atlas.js');
      const I = ISLANDS.find((q) => q.id === id);
      // the bearing: towards the home island (due south from home itself), turned in steps of 20 degrees until the boat is in
      // open water inside the world at every range and no other island stands on the line of sight
      let dx = 0, dz = 1; { const a0 = I.x || I.z ? Math.atan2(-I.x, -I.z) : 0;
        const clear = (a) => [500, 2000, 5000].every((q) => { const x = I.x + Math.sin(a) * (I.r * 0.6 + q), z = I.z + Math.cos(a) * (I.r * 0.6 + q);
          return Math.abs(x) < 7600 && Math.abs(z) < 7600 && ISLANDS.every((J) => { if (J === I) return true;
            const t = Math.max(0, Math.min(1, ((J.x - I.x) * (x - I.x) + (J.z - I.z) * (z - I.z)) / ((x - I.x) ** 2 + (z - I.z) ** 2)));
            return Math.hypot(I.x + (x - I.x) * t - J.x, I.z + (z - I.z) * t - J.z) > J.r + 500; }); });
        for (let k = 0; k < 18; k++) { const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 20 * Math.PI / 180; if (clear(a)) { dx = Math.sin(a); dz = Math.cos(a); break; } } }
      let r = I.r * 1.6; while (r > 0 && W.field.meshHeight(I.x + dx * r, I.z + dz * r) < 0) r -= 2;   // the shore on this bearing
      const x = I.x + dx * (r + d), z = I.z + dz * (r + d);
      B.position.set(x, 0, z); B.heading = Math.atan2(-dx, -dz); B.speed = 0; P.setMode('helm');
      tw.advance(2); tw.cam.reset(B.heading); tw.cam.turn(0, -2); tw.cam.settle();   // the view levelled as far as the helm camera goes
      for (let k = 0, calm = 0; k < 80 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; tw.advance(0.5); }
      tw.advance(0.1);
      return { x: Math.round(x), z: Math.round(z), shoreR: Math.round(r) };
    }, [id, d]);
    const draw = (fov) => h.ev((fov) => { const tw = window.__tw, C = tw.camera, f0 = C.fov; if (fov) { C.fov = fov; C.updateProjectionMatrix(); }
      tw.fx.prepass(true); tw.post.render(tw.scene, C); if (fov) { C.fov = f0; C.updateProjectionMatrix(); } }, fov);
    await draw(0); await draw(0); await h.page.screenshot({ path: `${OUT}${label}-${id}-${d}.png` });
    if (d >= 1000) {   // the zoomed copy: lift the camera's aim to the island's foot
      await h.ev(([id]) => import('/atlas.js').then(({ ISLANDS }) => { const tw = window.__tw, I = ISLANDS.find((q) => q.id === id), C = tw.camera; C.userData.q0 = C.quaternion.clone(); C.lookAt(I.x, 12, I.z); C.updateMatrixWorld(); }), [id]);
      await draw(d >= 4000 ? 9 : 16); await h.page.screenshot({ path: `${OUT}${label}-${id}-${d}-zoom.png` });
      await h.ev(() => { const C = window.__tw.camera; C.quaternion.copy(C.userData.q0); C.updateMatrixWorld(); });
    }
    console.log(`${id} ${d} m: boat at ${info.x}, ${info.z} (shore ${info.shoreR} m from the centre)`);
  }
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
