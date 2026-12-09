// Tidewright: your camera, the model (Phase 8 fix, agent photo). An original compact camera in the old rangefinder style: a
// silver top plate over a black textured body, a shutter-speed dial and an exposure dial on top, a short fixed lens, and the
// viewfinder window at the top left of the front (seen from the front). No name, mark or lettering anywhere.
//   buildCameraModel() -> THREE.Mesh   one mesh, one material (vertex colours), about 13 x 7.5 x 5.5 cm; the lens looks along +z
// Used in the player's hand (photocam.js) and in a friend's hand or at their eye (remote-players.js). The geometry is shared.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const COL = { silver: '#c8ccd1', black: '#1c1c1e', grain: '#2b2b2e', glass: '#0d1c27', ring: '#9aa0a6', dark: '#111114' };
let GEO = null, MAT = null;

function part(list, geo, col, x, y, z, rx = 0) {
  if (rx) geo.rotateX(rx);
  geo.translate(x, y, z);
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.getAttribute('position').count, c = new THREE.Color(col), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  list.push(g);
}
function merge(list) {
  let n = 0; for (const g of list) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of list) { const k = g.getAttribute('position').count * 3; pos.set(g.getAttribute('position').array, o); nor.set(g.getAttribute('normal').array, o); col.set(g.getAttribute('color').array, o); o += k; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}
const HALF_PI = Math.PI / 2;

/** The camera's geometry (made once). Origin at the middle of the body; +z is the way the lens looks, +y up. */
export function cameraGeometry() {
  if (GEO) return GEO;
  const L = [], W = 0.128, D = 0.040;
  part(L, new THREE.BoxGeometry(W, 0.058, D), COL.black, 0, -0.006, 0);                          // the body, black
  for (let i = 0; i < 11; i++) part(L, new THREE.BoxGeometry(0.0045, 0.050, 0.0012), COL.grain, -0.058 + i * 0.0116, -0.008, D / 2 + 0.0005);   // the grain of the covering, front
  for (let i = 0; i < 11; i++) part(L, new THREE.BoxGeometry(0.0045, 0.050, 0.0012), COL.grain, -0.058 + i * 0.0116, -0.008, -D / 2 - 0.0005);  // and back
  part(L, new THREE.BoxGeometry(W + 0.001, 0.022, D + 0.001), COL.silver, 0, 0.034, 0);              // the silver top plate
  part(L, new THREE.BoxGeometry(W + 0.001, 0.004, D + 0.001), COL.silver, 0, -0.036, 0);             // and the base plate
  // the lens: a silver ring, a black barrel, the glass (a little right of the middle seen from the front)
  part(L, new THREE.CylinderGeometry(0.025, 0.025, 0.008, 20), COL.ring, -0.010, -0.004, D / 2 + 0.004, HALF_PI);
  part(L, new THREE.CylinderGeometry(0.0225, 0.0235, 0.016, 20), COL.dark, -0.010, -0.004, D / 2 + 0.016, HALF_PI);
  part(L, new THREE.CylinderGeometry(0.0235, 0.0235, 0.003, 20), COL.silver, -0.010, -0.004, D / 2 + 0.0245, HALF_PI);
  part(L, new THREE.CylinderGeometry(0.016, 0.016, 0.002, 20), COL.glass, -0.010, -0.004, D / 2 + 0.0255, HALF_PI);
  // the viewfinder window, top left of the front (seen from the front), in a silver frame; the eyepiece behind it
  part(L, new THREE.BoxGeometry(0.022, 0.015, 0.002), COL.ring, 0.045, 0.034, D / 2 + 0.001);
  part(L, new THREE.BoxGeometry(0.018, 0.011, 0.002), COL.glass, 0.045, 0.034, D / 2 + 0.002);
  part(L, new THREE.BoxGeometry(0.020, 0.016, 0.006), COL.dark, 0.045, 0.034, -D / 2 - 0.003);
  // the top: the shutter-speed dial with the release in it, the exposure dial at the end, the accessory shoe
  part(L, new THREE.CylinderGeometry(0.0115, 0.0115, 0.008, 18), COL.silver, -0.026, 0.049, -0.002);
  part(L, new THREE.CylinderGeometry(0.0040, 0.0040, 0.004, 10), COL.ring, -0.026, 0.055, -0.002);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; part(L, new THREE.BoxGeometry(0.0012, 0.0082, 0.0012), COL.ring, -0.026 + Math.cos(a) * 0.0118, 0.049, -0.002 + Math.sin(a) * 0.0118); }   // knurling
  part(L, new THREE.CylinderGeometry(0.0095, 0.0095, 0.007, 18), COL.silver, -0.051, 0.0485, -0.004);
  part(L, new THREE.BoxGeometry(0.020, 0.003, 0.018), COL.ring, 0.012, 0.0465, 0);
  // the strap lugs
  part(L, new THREE.CylinderGeometry(0.0025, 0.0025, 0.006, 8), COL.silver, W / 2 + 0.003, 0.028, 0);
  part(L, new THREE.CylinderGeometry(0.0025, 0.0025, 0.006, 8), COL.silver, -W / 2 - 0.003, 0.028, 0);
  GEO = merge(L);
  return GEO;
}

/** A camera to put in a scene (shares one geometry and one material). */
export function buildCameraModel() {
  if (!MAT) MAT = makeToonMaterial({ vertexColors: true });
  const m = new THREE.Mesh(cameraGeometry(), MAT);
  m.name = 'your-camera'; m.castShadow = true; m.frustumCulled = false;
  return m;
}
