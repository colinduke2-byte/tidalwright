// Does the sea ever show inside a hull? node tests/water/hullmask.mjs <label> [--tiers=0,1,2] [--heels=0,15,25,35] [--seas=breezy,storm] [--views=helm,above] [--hour=23]
// Every water pixel is drawn flat green (TW_DEBUG_FLAT in ocean.js) into an off-screen target, with the boat as it is. The hull's
// own skin gives the deck plan: per 0.25 m of length, the 75th-percentile half width of the hull mesh near the rail top, shrunk to 80 % (at 90 % a constant sliver of the rail's outer edge, about 1900 px, is counted at every heel and sea: it falls to 78 px at 85 %). A green
// pixel inside that plan, seen both at the rail height and 0.45 m below it, is sea drawn over the deck or the cockpit: a failure.
// Heel is forced with the boat's st.kick; the sea is the weather's. Prints per case: green pixels in the plan, of the plan's pixels.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync, writeFileSync } from 'fs';
const A = process.argv.slice(2), arg = (k, d) => (A.find((a) => a.startsWith('--' + k + '=')) || '=' + d).split('=')[1].split(',');
const label = A.find((a) => !a.startsWith('--')) || 'now', tiers = arg('tiers', '0,1,2,3,4,5').map(Number), heels = arg('heels', '0,15,25,35').map(Number);
const seas = arg('seas', 'breezy,storm'), views = arg('views', 'helm,above'), hour = +arg('hour', '23')[0], frames = +arg('frames', '4')[0];
mkdirSync(`${ROOT}p4shots/hullmask`, { recursive: true });
const h = await open('index.html', 'play=1&mute=1&hour=' + hour, { width: 960, height: 540 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
const rows = []; let worst = 0; const SHR = +arg('shrink', '0.8')[0];
for (const t of tiers) for (const sea of seas) for (const heel of heels) for (const view of views) {
  const r = await h.page.evaluate(async ([t, sea, heel, view, hour, frames, SHR, dumpOn, noOcean, noCap]) => {
    const tw = __tw, { boat, advance, yard, state, camera, player, ocean, renderer, scene } = tw, THREE = await import('three');
    yard.preview({ tier: t, owned: [0, 1, 2, 3, 4, 5], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force(sea, { instant: true }); player.setMode('helm');
    boat.position.set(-2142, 0, 1289); boat.heading = 1.658; boat.autoTrim = true; boat.speed = 2.5;
    // Islands build in slices cut by wall-clock time, so how much land is drawn depends on machine speed: let every build near the boat finish first.
    for (let i = 0, quiet = 0; i < 1500 && quiet < 30; i++) { advance(0.05); quiet = tw.world.stats.loading ? 0 : quiet + 1; }
    boat.position.set(-2142, 0, 1289); boat.heading = 1.658; boat.speed = 2.5;   // (she sailed on while we waited)
    state.g.time = hour / 24 * 1200;
    const st = boat.debug.st;
    for (let i = 0; i < 24; i++) { state.g.time = hour / 24 * 1200; st.kick = heel * Math.PI / 180; advance(0.25); }
    // the deck plan from the hull mesh
    const mesh = boat.debug.model.hull, pa = mesh.geometry.attributes.position, bins = new Map();
    for (let i = 0; i < pa.count; i++) { const z = Math.round(pa.getZ(i) / 0.25), b = bins.get(z) || { top: -1e9, v: [] }; b.v.push([pa.getX(i), pa.getY(i)]); b.top = Math.max(b.top, pa.getY(i)); bins.set(z, b); }
    const zs = [...bins.keys()].sort((a, b) => a - b), plan = [];
    for (const z of zs) { const b = bins.get(z); const xs = b.v.filter(([, y]) => y >= b.top - 0.3).map(([x]) => Math.abs(x)).sort((a, c) => a - c); const w = xs.length ? xs[Math.floor(xs.length * 0.75)] : 0;   // (the 75th percentile: fenders, stanchions and ladders hang outboard of the skin and must not widen the plan)
      if (b.v.length > 2 && w > 0.3) plan.push([z * 0.25, b.top, w * SHR]); }
    const rt = new THREE.WebGLRenderTarget(960, 540), buf = new Uint8Array(960 * 540 * 4), V = new THREE.Vector3();
    const mat = ocean.mesh.material; mat.defines = { ...(mat.defines || {}), TW_DEBUG_FLAT: 1 }; mat.needsUpdate = true; if (noOcean) ocean.mesh.visible = false; if (noCap) boat.group.traverse((o) => { if (o.isGroup && Math.abs(o.position.z + 2.15) < 1e-3 && Math.abs(o.position.y - 0.78) < 1e-3) o.visible = false; });
    let green = 0, total = 0, shot = null, anyGreen = 0, dump = null;
    for (let f = 0; f < frames; f++) {
      state.g.time = hour / 24 * 1200; st.kick = heel * Math.PI / 180; advance(0.2);
      const L = plan[0][0], Lb = plan[plan.length - 1][0], mid = (L + Lb) / 2, g = boat.group;
      if (view === 'above') {
        const p = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(g.matrixWorld);
        camera.position.copy(p(0.6, (Lb - L) * 0.5, L - (Lb - L) * 0.35)); camera.fov = 45; camera.updateProjectionMatrix(); camera.lookAt(p(0, 0, mid)); camera.updateMatrixWorld();
      }
      boat.viewFade(camera.position, null, false, 0.016);
      tw.fx.prepass(); renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.readRenderTargetPixels(rt, 0, 0, 960, 540, buf); renderer.setRenderTarget(null);
      // the plan on screen at the rail height and 0.45 m below it
      const polys = [0.15, 0.6].map((dy) => {
        const pts = []; for (const side of [1, -1]) { const zz = side > 0 ? plan : [...plan].reverse(); for (const [z, top, w] of zz) { V.set(side * w, top - dy, z).applyMatrix4(g.matrixWorld).project(camera); pts.push([(V.x + 1) * 480, (V.y + 1) * 270, V.z]); } }
        return pts;
      });
      if (polys.some((P) => P.some((q) => q[2] > 1 || q[2] < -1))) return { skip: 'plan behind the camera' };
      const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
      const xs = polys.flat().map((q) => q[0]), ys = polys.flat().map((q) => q[1]);
      const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(959, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(539, Math.ceil(Math.max(...ys)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (!inside(polys[0], x + 0.5, y + 0.5) || !inside(polys[1], x + 0.5, y + 0.5)) continue;
        total++; const o = (y * 960 + x) * 4;
        if (buf[o] < 40 && buf[o + 1] > 230 && buf[o + 2] < 40) { green++; buf[o] = 255; buf[o + 1] = 0; }
      }
      if (f === frames - 1 && dumpOn) {   // the target as a picture: red = sea inside the plan, green = the rest of the sea
        const c = document.createElement('canvas'); c.width = 960; c.height = 540; const g2 = c.getContext('2d'), im = g2.createImageData(960, 540);
        for (let y = 0; y < 540; y++) for (let x = 0; x < 960; x++) { const a = ((539 - y) * 960 + x) * 4, b = (y * 960 + x) * 4; im.data[b] = buf[a]; im.data[b + 1] = buf[a + 1]; im.data[b + 2] = buf[a + 2]; im.data[b + 3] = 255; }
        g2.putImageData(im, 0, 0); dump = c.toDataURL('image/png');
      }
      if (f === frames - 1) { for (let i = 0; i < buf.length; i += 4) if (buf[i] < 40 && buf[i + 1] > 230 && buf[i + 2] < 40) anyGreen++; }
    }
    delete mat.defines.TW_DEBUG_FLAT; mat.needsUpdate = true; rt.dispose();
    return { dump, green, total, anyGreen, heelNow: +(st.roll * 180 / Math.PI).toFixed(1), pitch: +(st.pitch * 180 / Math.PI).toFixed(1) };
  }, [t, sea, heel, view, hour, frames, SHR, A.includes('--dump'), A.includes('--noocean'), !A.includes('--captain')]);
  if (A.includes('--shots') && !r.skip) {
    await h.page.evaluate(() => { __tw.noRender = false; return new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(q)))); });
    await h.page.screenshot({ path: `${ROOT}p4shots/hullmask/${label}-t${t}-${sea}-k${heel}-${view}.png` });
    await h.ev(() => { __tw.noRender = true; });
  }
  if (r.dump) writeFileSync(`${ROOT}p4shots/hullmask/${label}-dump-t${t}-${sea}-k${heel}-${view}.png`, Buffer.from(r.dump.split(',')[1], 'base64'));
  if (r.skip) { console.log(`tier ${t} ${sea} heel ${heel} ${view}: skipped (${r.skip})`); continue; }
  rows.push({ t, sea, heel, view, ...r }); worst = Math.max(worst, r.green);
  console.log(`tier ${t} ${sea.padEnd(6)} kick ${String(heel).padStart(2)} (roll ${r.heelNow}, pitch ${r.pitch}) ${view.padEnd(5)}: ${r.green} green of ${r.total} plan pixels (sea in the frame: ${r.anyGreen})${r.green ? '  <<<' : ''}`);
}
console.log(`worst: ${worst} green plan pixels in a case; total ${rows.reduce((s, r) => s + r.green, 0)}`);
console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no console errors');
await h.close();
