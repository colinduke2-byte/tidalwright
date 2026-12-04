// node tests/fauna/views.mjs <island id> <hour> <shot spec ...>
// shot spec: kit[:species][@dist[,height]] e.g. bird:gull@3 crab:ghost@0.8 wide@60,25 (wide = whole island view)
// Puts the player on the island (or near it), waits for its life to build, aims the camera at one animal per spec,
// saves p3shots/fauna/<island>-<n>-<spec>.png and prints the stats.
import { open } from './lib.mjs';
const [island = 'home', hour = '11', ...specs] = process.argv.slice(2);
const { browser, page, logs } = await open('play=1&mode=walk&hour=' + hour);
const info = await page.evaluate(async ([id]) => {
  const tw = window.__tw, L = tw.islandLife, W = tw.world;
  const I = W.islands.find((r) => r.id === id);
  // a dry spot on the island: walk in from the edge toward the centre until the ground is 0.6..3 m up
  let best = null;
  if (id !== 'home') for (let k = 0; k < 64 && !best; k++) { const a = k * 2.399; for (let r = I.r * 1.2; r > 0; r -= 4) { const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, h = W.groundAt(x, z); if (h > 0.6 && h < 3) { best = { x, z }; break; } } }
  if (best) { tw.player.setMode('walk', { x: best.x, z: best.z }); }
  const t0 = performance.now();
  for (let i = 0; i < 400; i++) { tw.advance(0.25); const E = W._islands?.list.find((e) => e.I.id === id); if (L.stats.colonies.includes(id) && (!E || E.state !== 'loading')) break; }
  tw.advance(3);
  const C = L._colonies.get(id);
  return { at: best, ms: performance.now() - t0, survey: C?.survey, n: C?.agents.length, kinds: [...new Set(C?.agents.map((a) => a.kit.name + ':' + a.spId))], stats: JSON.parse(JSON.stringify(L.stats)) };
}, [island]);
console.log(JSON.stringify(info));
let n = 0;
for (const spec of specs) {
  if (spec.startsWith('away') || spec.startsWith('near') || spec.startsWith('wait')) {
    const r = await page.evaluate(([id, spec]) => {
      const tw = window.__tw, W = tw.world, I = W.islands.find((r) => r.id === id), [k, v] = spec.split('@');
      if (k === 'away') { const d = Number(v || 80); let x = I.x, z = I.z + I.r + d; for (let a = 0; a < 6.3; a += 0.3) { const px = I.x + Math.sin(a) * (I.r * 0.6 + d), pz = I.z + Math.cos(a) * (I.r * 0.6 + d); if (W.groundAt(px, pz) < -3) { x = px; z = pz; break; } } tw.player.setMode('swim', { x, z }); tw.advance(40); }
      if (k === 'wait') tw.advance(Number(v || 5));
      return tw.islandLife.stats.colonies;
    }, [island, spec]);
    console.log(spec, JSON.stringify(r)); continue;
  }
  const [what, dd] = spec.split('@'); const [dist, hgt] = (dd || '').split(',').map(Number);
  const r = await page.evaluate(([id, what, dist, hgt, n]) => {
    const tw = window.__tw, L = tw.islandLife, C = L._colonies.get(id), cam = tw.camera, P = tw.player.position;
    if (what === 'wide') { const I = tw.world.islands.find((r) => r.id === id); cam.position.set(I.x + I.r * 0.2, hgt || 40, I.z + (dist || I.r * 1.1)); cam.lookAt(I.x, 0, I.z); cam.updateMatrixWorld(); tw.islandLife.update(0, tw.clock.t, P, tw.player.mode); return 'wide'; }
    const [kit, sp] = what.split(':');
    const list = (C?.agents || []).filter((a) => a.kit.name === kit && (!sp || a.spId === sp) && a.vis);
    if (!list.length) return 'none: ' + what;
    const a = list[(n * 7) % list.length];
    const d = dist || 3;
    if (a.W) cam.position.set(a.x + a.W.nx * d + a.W.ux * d * 0.3, a.y + d * 0.2, a.z + a.W.nz * d + a.W.uz * d * 0.3);
    else {   // first unobstructed view around the animal
      const T = window.THREE_ || null, grp = tw.world._islands?.group, ty = a.y + 0.25 * a.s;
      let ok = false;
      for (let k = 0; k < 16 && !ok; k++) {
        const yaw = a.yaw + 0.9 + k * 0.8, h = (hgt ?? d * 0.45) + 0.1 + (k >> 2) * d * 0.3;
        cam.position.set(a.x + Math.sin(yaw) * d, a.y + h, a.z + Math.cos(yaw) * d);
        if (tw.world.groundAt(cam.position.x, cam.position.z) > cam.position.y - 0.2) continue;
        if (!tw.__rc) tw.__rc = new tw.camera.position.constructor();
        const rc = tw.__ray || (tw.__ray = new (tw.__Ray)());
        rc.set(cam.position, tw.__dir.set(a.x - cam.position.x, ty - cam.position.y, a.z - cam.position.z).normalize()); rc.far = Math.hypot(a.x - cam.position.x, ty - cam.position.y, a.z - cam.position.z) - 0.4 * a.s;
        ok = !grp || rc.intersectObject(grp, true).length === 0;
      }
    }
    cam.lookAt(a.x, a.y + 0.25 * a.s, a.z); cam.updateMatrixWorld();
    tw.islandLife.update(0, tw.clock.t, P, tw.player.mode);
    return { st: a.st, x: +a.x.toFixed(1), y: +a.y.toFixed(2), z: +a.z.toFixed(1), s: +a.s.toFixed(2), g: +tw.world.groundAt(a.x, a.z).toFixed(2), fold: +a.fold.toFixed(2), drawn: L.stats.drawn };
  }, [island, what, dist, hgt, n]);
  await page.waitForTimeout(1500);
  const f = `p3shots/fauna/${island}-${hour}-${n}-${what.replace(':', '-')}.png`;
  await page.screenshot({ path: f });
  console.log(f, JSON.stringify(r)); n++;
}
const tri = await page.evaluate(() => { const i = window.__tw.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; });
console.log('renderer', JSON.stringify(tri));
console.log(logs.join('\n') || 'no console errors');
await browser.close();
