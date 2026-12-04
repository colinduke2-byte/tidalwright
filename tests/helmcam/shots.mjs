// Helm camera shots and numbers (agent HC). Served from disk through Playwright routing (no web server).
// node tests/helmcam/shots.mjs <label>   -> p4shots/helmcam/<label>-*.png and the numbers on stdout
import { open } from '../zone/harness.mjs';
const label = process.argv[2] || 'now';
const OUT = new URL('../../p4shots/helmcam/', import.meta.url).pathname;
const sizes = [[1280, 720, '16x9'], [1000, 961, 'square']];
for (const [w, h, tag] of sizes) {
  const T = await open('index.html', 'play=1', { width: w, height: h });
  await T.ev(() => { localStorage.clear(); });
  // a beam reach toward the nearest island, at speed
  await T.ev(() => {
    const tw = window.__tw, b = tw.boat, isl = tw.world.islands;
    tw.freeze = true;
    // an island 700 to 1600 m off on a reach (true wind angle 1.1 to 2.3 rad), so she sails fast toward it
    const wd = tw.ocean.wind.dir, ok = (a) => { const t = Math.abs(Math.atan2(Math.sin(wd + Math.PI - a), Math.cos(wd + Math.PI - a))); return t > 1.1 && t < 2.3; };
    let best = null;
    for (const r of isl) for (let k = 0; k < 24; k++) {   // also try starting from a point around the island
      const a = k / 24 * Math.PI * 2, d = 1100, sx = r.x - Math.sin(a) * d, sz = r.z - Math.cos(a) * d;
      if (!ok(a) || tw.world.groundAt(sx, sz) > -8) continue;
      let clear = true; for (let u = 0.05; u < 0.75; u += 0.05) if (tw.world.groundAt(sx + Math.sin(a) * d * u, sz + Math.cos(a) * d * u) > -4) clear = false;
      if (clear) { best = { x: sx, z: sz, a }; break; }
      if (best) break;
    }
    const hd = best ? best.a : wd + Math.PI / 2;
    if (best) { b.position.x = best.x; b.position.z = best.z; }
    b.heading = hd; b.speed = 4.6; window.__hd = hd; tw.cam.reset(hd); tw.cam.settle();
  });
  await T.ev(() => window.__tw.advance(6));
  const measure = () => T.ev(() => {
    const tw = window.__tw, c = tw.camera, b = tw.boat, V = c.position.clone().constructor;
    c.updateMatrixWorld(); const row = (v) => { const p = v.clone().project(c); return +((1 - p.y) / 2 * 100).toFixed(1); };
    const f = new V(); c.getWorldDirection(f); f.y = 0; f.normalize();
    const hor = c.position.clone().addScaledVector(f, 1e5); hor.y = c.position.y;
    const top = new V(0, 11, -0.6).applyEuler(b.group.rotation).add(b.position);
    return { pitch: +tw.cam.pitch.toFixed(3), dist: +tw.cam.distance.toFixed(1), camY: +(c.position.y - b.position.y).toFixed(1),
      back: +Math.hypot(c.position.x - b.position.x, c.position.z - b.position.z).toFixed(1), speed: +b.speed.toFixed(2),
      horizonRow: row(hor), boatRow: row(b.position), mastTopRow: row(top), diveMix: +tw.cam.diveMix.toFixed(2) };
  });
  const shot = async (name) => { await T.ev(() => { window.__tw.freeze = false; }); await T.page.waitForTimeout(400); await T.ev(() => { window.__tw.freeze = true; });
    await T.page.screenshot({ path: OUT + `${label}-${tag}-${name}.png` }); };
  console.log(tag, 'sailing', JSON.stringify(await measure())); await shot('sail');
  await T.ev(() => { window.__tw.cam.diveView = true; window.__tw.advance(3); });
  console.log(tag, 'dive view', JSON.stringify(await measure())); await shot('dive');
  await T.ev(() => { window.__tw.cam.diveView = false; window.__tw.advance(3); });
  console.log(tag, 'back', JSON.stringify(await measure()));
  // mouse look: tilt and turn, then let go while sailing: the view eases back to ahead
  console.log(tag, 'mouse look', JSON.stringify(await T.ev(() => { const tw = window.__tw, c = tw.cam; c.turn(0.5, 0.45); tw.advance(0.2);
    const a = { pitch: +c.pitch.toFixed(3), orbit: +c.orbit.toFixed(3) }; tw.advance(10); const s = c.debug.state;
    return { after: a, '10 s later': { pitch: +c.pitch.toFixed(3), orbit: +c.orbit.toFixed(3), helmOff: +s.helmOff.toFixed(3) }, zoomRange: (() => { c.zoom = 0.45; tw.advance(2); const n = +c.distance.toFixed(1); c.zoom = 2.4; tw.advance(2); const f = +c.distance.toFixed(1); c.zoom = 1.5; return [n, f]; })() }; })));
  console.log(tag, 'errors', T.errors.length, T.errors.slice(0, 3));
  await T.close();
}
