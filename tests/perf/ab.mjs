// Looks check for the Phase 4 performance pass: node tests/perf/ab.mjs [view,...]
// For each view it renders the frame as the game draws it now, then puts the old drawing back for one frame in the same
// page at the same instant (full-resolution terrain everywhere, terrain and island props casting with their own meshes,
// ground cover drawn under water, fish never culled) and compares the two frames pixel by pixel.
// Saves p4shots/perf/ab-<view>-new.png and -old.png and prints how many pixels differ by more than 8/255 in any channel.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const only = (process.argv[2] || '').split(',').filter(Boolean);
mkdirSync(`${ROOT}p4shots/perf`, { recursive: true });
const h = await open('index.html', 'play=1&hour=11');
await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5); });
const VIEWS = [
  ['home-helm', 'helm', 14, -88, 1.15], ['home-dock-walk', 'walk', 1, -32, Math.PI], ['home-reef-dive', 'dive', 60, -84, 0.8, -5],
  ['home-reef-from-boat', 'helm', 60, -60, 3.0],
  ['atoll-lagoon-helm', 'helm', 1900, -1300, 0.6], ['atoll-lagoon-dive', 'dive', 1906, -1294, 2.4, -3],
  ['gullhaven-quay-walk', 'walk', -1531.8, -3071.6, 2.6], ['gullhaven-harbour-helm', 'helm', -1443, -3071, -1.57],
  ['emberpeak-summit-walk', 'walk', -2672.3, 1484.1, 2.4], ['emberpeak-shore-helm', 'helm', -2330, 1150, -0.8],
  ['cays-helm', 'helm', 4300, -150, 3.3], ['cays-bommie-dive', 'dive', 4338, -182, 0.7, -6],
].filter((v) => !only.length || only.includes(v[0]));
for (const [name, kind, x, z, yaw, y] of VIEWS) {
  await h.ev(([kind, x, z, yaw, y]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player;
    if (kind === 'helm') { B.position.set(x, 0, z); B.heading = yaw; B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(yaw); tw.cam.settle(); }
    else if (kind === 'walk') { B.position.set(x + 40, 0, z + 40); B.speed = 0; P.setMode('walk', { x, z, facing: yaw }); tw.advance(4); tw.cam.reset(yaw); tw.cam.settle(); }
    else { B.position.set(x - 4, 0, z); B.speed = 0; P.setMode('dive', { x, z, y, facing: yaw }); tw.advance(1); tw.cam.reset(yaw); tw.cam.settle(); }
    for (let k = 0, calm = 0; k < 80 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading || (tw.town && Math.hypot(x + 1600, z + 3300) < 1500 && !tw.town.built) ? 0 : calm + 1;
      const p = P.position.clone(); tw.advance(0.5); if (kind === 'dive' && P.mode === 'dive') P.position.copy(p);
    }
    tw.advance(0.1);
  }, [kind, x, z, yaw, y ?? 0]);
  const grab = () => h.ev(() => {
    const tw = window.__tw, R = tw.renderer, gl = R.getContext(), w = gl.drawingBufferWidth, hh = gl.drawingBufferHeight;
    R.render(tw.scene, tw.camera); R.render(tw.scene, tw.camera);
    const px = new Uint8Array(w * hh * 4); gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const info = { tris: R.info.render.triangles, calls: R.info.render.calls };
    if (!window.__abA) { window.__abA = px; return info; }
    const a = window.__abA; window.__abA = null; let n = 0, sum = 0, big = 0;
    for (let i = 0; i < px.length; i += 4) { const d = Math.max(Math.abs(px[i] - a[i]), Math.abs(px[i + 1] - a[i + 1]), Math.abs(px[i + 2] - a[i + 2])); sum += d; if (d > 8) n++; if (d > 40) big++; }
    return { ...info, differ: n / (w * hh), strongly: big / (w * hh), mean: sum / (w * hh) };
  });
  const A = await grab();
  await h.page.screenshot({ path: `${ROOT}p4shots/perf/ab-${name}-new.png` });
  await h.ev(() => {   // the old drawing, for one frame
    const tw = window.__tw;
    tw.scene.traverse((o) => {
      if (o.name === 'tile') { const n = o.userData.node; if (n.full) o.geometry = n.full; n.isLow = false; o.castShadow = !!n.cast; }
      else if (o.name === 'tile-shadow') o.visible = false;
      else if (o.isInstancedMesh && o.name.startsWith('shadow-')) { o.visible = false; for (const s of o.parent.children) if (s.isInstancedMesh && s.name === o.name.slice(7)) s.castShadow = true; }
      else if (o.isInstancedMesh && o.name.startsWith('isle-') && o.parent && o.parent.name.startsWith('isle-')) o.visible = true;
      else if (o.isInstancedMesh && o.name.startsWith('sealife-')) o.frustumCulled = false;
    });
  });
  const Bf = await grab();
  await h.page.screenshot({ path: `${ROOT}p4shots/perf/ab-${name}-old.png` });
  console.log(`${name.padEnd(24)} main pass now ${Math.round(A.tris / 1000)}k / ${A.calls} calls, old drawing ${Math.round(Bf.tris / 1000)}k / ${Bf.calls} calls;  pixels that differ: ${(Bf.differ * 100).toFixed(2)} %  (strongly: ${(Bf.strongly * 100).toFixed(3)} %, mean ${Bf.mean.toFixed(3)} / 255)`);
  await h.ev(() => { window.__tw.advance(0.2); });   // one step puts the current drawing back
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
