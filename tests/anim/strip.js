// Swim strips and body-shape measurements (natural animal movement). One species per row, one frame per column, each
// frame the same animal at a different tail phase (and turn bend), drawn with the real species shader.
//   tests/anim/strip.html?ids=blacktip,dolphin&frames=6&range=6.283&bend=0&phase0=0&w=300&h=170&view=auto|top|side
// window.__anim.measure(id, phases[], { bend, amp }) -> per phase { px: silhouette pixels, dev: centreline offsets }
// Sets window.__stripDone when drawn.
import * as THREE from 'three';
import { speciesById } from '../../sealife.js';
const Q = new URLSearchParams(location.search);
const ids = (Q.get('ids') || 'sardine').split(','), FR = +(Q.get('frames') || 6), RANGE = +(Q.get('range') || 6.2832), PH0 = +(Q.get('phase0') || 0);
const BENDS = (Q.get('bends') || '').split(',').filter(Boolean).map(Number), BEND = +(Q.get('bend') || 0), AMP = +(Q.get('amp') || 1), W = +(Q.get('w') || 300), H = +(Q.get('h') || 170), VIEW = Q.get('view') || 'auto';
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(FR * W, ids.length * H); renderer.setScissorTest(true);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('wrap').appendChild(renderer.domElement);
const FRONT = (Q.get('front') || '').split(',').filter(Boolean);   // ids drawn from in front (wings and flippers beating)
const gl = renderer.getContext();
// metrics read the canvas, so they use the first viewport (bottom-left)
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x30506a, 1.6));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.0); sun.position.set(2, 6, 3); scene.add(sun);
const { buildSpeciesMesh } = await import('../../sealife.js');
const meshes = {};
function get(id) {
  if (meshes[id]) return meshes[id];
  const sp = speciesById(id); if (!sp) throw new Error('no species ' + id);
  const mesh = buildSpeciesMesh(sp, 1); mesh.frustumCulled = false;
  mesh.geometry.computeBoundingBox(); const bb = mesh.geometry.boundingBox;
  return meshes[id] = { sp, mesh, bb, sw: mesh.geometry.getAttribute('aSwim'), bd: mesh.geometry.getAttribute('aBend') };
}
// Vertical swimmers (cetaceans) are drawn from the side, everything else from above, nose to the right.
const sideView = (sp) => !(sp.family === 'ray' || sp.family === 'turtle' || sp.body?.plan === 'flatfish') && sp.swim.mode === 'vertical';
const wantTop = (id) => (VIEW === 'top' ? true : VIEW === 'side' ? false : !sideView(get(id).sp));
/** Camera that frames the body: z (nose to the right) fills the width; the lateral (top view: x, side view: y) extent plus the bend margin the height. */
function fit(id, top) {
  const { sp, bb } = get(id), asp = W / H, z0 = bb.min.z, z1 = bb.max.z, zc = (z0 + z1) / 2;
  const lat = (top ? bb.max.x - bb.min.x : bb.max.y - bb.min.y) + 0.3 * sp.length, latC = top ? 0 : (bb.max.y + bb.min.y) / 2;
  const hw = Math.max((z1 - z0) * 0.58, lat * 0.5 * asp), hh = hw / asp;
  return { z0, z1, zc, hw, hh, latC, pxPerM: W / (2 * hw) };
}
function frame(id, ph, bend, amp, x, y, w, h, clear, top) {
  const m = get(id), F = fit(id, top);
  if (FRONT.includes(id)) {   // from the front, nose toward the camera: +x to the right
    const sp = m.sp, asp = w / h, sx = m.bb.max.x - m.bb.min.x, sy = (m.bb.max.y - m.bb.min.y) + 1.1 * sp.length * amp;
    F.hw = Math.max(sx * 0.58, sy * 0.58 * asp); F.hh = F.hw / asp;
  }
  m.sw.setXY(0, ph, amp); m.sw.needsUpdate = true; m.bd.setX(0, bend); m.bd.needsUpdate = true;
  scene.add(m.mesh);
  const cam = new THREE.OrthographicCamera(-F.hw, F.hw, F.hh, -F.hh, 0.01, 100);
  if (FRONT.includes(id)) { cam.position.set(0, 0, 10); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
  else if (top) { cam.position.set(0, 10, F.zc); cam.up.set(1, 0, 0); cam.lookAt(0, 0, F.zc); }   // lateral +x is screen up
  else { cam.position.set(-10, F.latC, F.zc); cam.up.set(0, 1, 0); cam.lookAt(0, F.latC, F.zc); }
  cam.updateProjectionMatrix();
  renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setClearColor(clear);
  renderer.render(scene, cam);
  scene.remove(m.mesh);
}
const GREEN = 0x00ff00, BANDS = 24;
/** Silhouette centreline: for 24 bands along the body the mean lateral position of the silhouette (metres, up = +). */
function silhouette(id, ph, bend, amp) {
  const top = wantTop(id), F = fit(id, top);
  frame(id, ph, bend, amp, 0, 0, W, H, GREEN, top);
  const buf = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const sum = new Float64Array(BANDS), cnt = new Float64Array(BANDS);
  let px = 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4; if (buf[o] < 40 && buf[o + 1] > 215 && buf[o + 2] < 40) continue;
    px++;
    const k = Math.floor(((i - W / 2) / F.pxPerM + F.zc - F.z0) / (F.z1 - F.z0) * BANDS);
    if (k < 0 || k >= BANDS) continue;
    sum[k] += j; cnt[k]++;   // readPixels rows run bottom to top: j is already 'up'
  }
  const dev = [];
  for (let k = 0; k < BANDS; k++) dev.push(cnt[k] ? +(((sum[k] / cnt[k]) - H / 2) / F.pxPerM).toFixed(4) : null);   // metres from the image centre line
  return { px, dev };
}
window.__anim = {
  measure(id, phases, o = {}) { return phases.map((p) => silhouette(id, p, o.bend ?? 0, o.amp ?? 1)); },
  sp: (id) => ({ top: wantTop(id), length: get(id).sp.length, mode: get(id).sp.swim.mode, plan: get(id).sp.plan, family: get(id).sp.family }),
};
// the strips
const lab = (t, x, y) => { const d = document.createElement('div'); d.className = 'lab'; d.textContent = t; d.style.left = x + 'px'; d.style.top = y + 'px'; document.getElementById('wrap').appendChild(d); };
for (let r = 0; r < ids.length; r++) {
  const id = ids[r];
  for (let f = 0; f < FR; f++) {
    const ph = PH0 + RANGE * f / FR;
    frame(id, ph, BENDS.length ? BENDS[f % BENDS.length] : BEND, AMP, f * W, (ids.length - 1 - r) * H, W, H, ((r + f) % 2) ? 0x16506e : 0x1a5a7a, wantTop(id));
    lab(`${id}  ${f + 1}/${FR}  phase ${ph.toFixed(2)}${BENDS.length ? '  bend ' + BENDS[f % BENDS.length] : ''}`, f * W, r * H);
  }
}
window.__stripDone = ids.length;
