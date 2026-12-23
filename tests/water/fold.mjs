// The picture under the water never folds back on itself (ocean.js bendS): node --import ./tests/zone/on-index.mjs tests/water/fold.mjs
// The sea's shader is made to write, for each pixel, the determinant of the look-up's change over one pixel. At 0 or below the picture turns over
// there: closed loops and thin contour lines. Before the fix 30 to 50% of the water within 60 m did so beside the jetty and over the reef.
// (A step beside a thing close under the surface is not a fold: it is left out, by measuring the shift before that rule.)
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mute=1&hour=12', { width: 960, height: 540 }); h.page.setDefaultTimeout(300000);
await h.ev(() => { window.__tw.freeze = true; });
let fails = 0;
for (const [name, x, z, y, wx, look] of [['reef, eye 1 m up', 62, -88, 1.0, 'calm', -0.12], ['reef, rain', 62, -88, 1.2, 'rain', -0.15], ['reef, storm, helm height', 90, -130, 6, 'storm', -0.35], ['jetty shallows', 40, -62, 1.6, 'calm', -0.2]]) {
  const r = await h.ev(({ x, z, y, wx, look }) => {
    const tw = window.__tw, C = tw.camera; tw.noRender = false; tw.weather.force(wx, { instant: true }); tw.player.setMode('helm'); tw.boat.position.set(x - 25, 0, z - 25); for (let i = 0; i < 40; i++) tw.advance(0.25);
    const O = tw.ocean, t = tw.clock.t; C.fov = 55; C.updateProjectionMatrix(); C.position.set(x, O.heightAt(x, z, O.uniforms.uT.value) + y, z); C.lookAt(x + 10, C.position.y + 10 * Math.tan(look), z + 10); C.updateMatrixWorld(); O.update(t, C.position);
    const mats = new Set(); tw.scene.traverse((o) => { if (o.material?.fragmentShader?.includes('float thick1 =')) mats.add(o.material); });
    for (const m of mats) { m.userData.f = m.fragmentShader; m.userData.b = m.blending;
      let f = m.fragmentShader.replace('float thick1 =', 'gJ = determinant(mat2(dFdx(ruv) / uGrabPx, dFdy(ruv) / uGrabPx)); gD = camDist;\n float thick1 =').replace('void main() {', 'float gJ = 1.0, gD = 0.0;\n void main() {'); const k = f.lastIndexOf('}');
      m.fragmentShader = f.slice(0, k) + ' gl_FragColor = vec4(2.0 + gD, gJ, 7.0, 1.0); }'; m.blending = 0; m.needsUpdate = true; }
    tw.post.render(tw.scene, C, true);
    const rt = tw.post.sceneTarget, w = rt.width, H = rt.height, b = new Uint16Array(w * H * 4); tw.renderer.readRenderTargetPixels(rt, 0, 0, w, H, b);
    const hf = (v) => { const g = v & 32768 ? -1 : 1, e = (v >> 10) & 31, m = v & 1023; return g * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24); };
    let n = 0, bad = 0; for (let i = 0; i < b.length; i += 4) { if (hf(b[i + 2]) !== 7) continue; const d = hf(b[i]) - 2; if (d < 0.5 || d > 200) continue; n++; if (hf(b[i + 1]) <= 0) bad++; }
    for (const m of mats) { m.fragmentShader = m.userData.f; m.blending = m.userData.b; m.needsUpdate = true; }
    return { n, bad, mats: mats.size };
  }, { x, z, y, wx, look });
  const share = r.bad / Math.max(r.n, 1), ok = r.mats > 0 && r.n > 5000 && share < 0.001; if (!ok) fails++;
  console.log(`${ok ? 'pass' : 'FAIL'} ${name}: ${(100 * share).toFixed(2)}% of ${r.n} water pixels fold (at most 0.1%)`);
}
console.log(fails ? `FAIL ${fails} view(s)` : 'PASS'); await h.close(); process.exit(fails ? 1 : 0);
