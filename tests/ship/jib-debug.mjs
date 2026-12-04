// Debug: steady headings, prints the jib state and the closest jib vertex / main triangle pair.
import { register } from 'node:module';
register('./hooks.mjs', import.meta.url);
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createOcean, createBoat } = await import('../../ocean.js');
const { SAIL_ROWS, SAIL_COLS } = await import('../../ship.js');
const W = SAIL_COLS + 1, NV = (SAIL_ROWS + 1) * W, h = 1 / 30;
const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4();
function verts(mesh, root) { m4.copy(root.matrixWorld).invert().multiply(mesh.matrixWorld); const a = mesh.geometry.attributes.position.array, out = [];
  for (let k = 0; k < NV; k++) { v3.set(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]).applyMatrix4(m4); out.push(v3.clone()); } return out; }
const reef = +(process.argv[2] || 0), sheet = process.argv[3] || 'auto', ws = +(process.argv[4] || 7);
const scene = new THREE.Scene(), ocean = createOcean(scene); ocean.setWeather?.({ windDir: 0.8, windSpeed: ws, wave: 1, chop: 1 });
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
boat.reef = reef; boat.autoTrim = sheet === 'auto';
let t = 0;
const series = process.argv[5] ? +process.argv[5] : null;
for (let deg = -180; deg < 180; deg += 15) {
  if (series !== null && deg !== series) continue;
  let minD = 9, at = '', held = 0, flat = 0, js;
  for (let n = 0; n < 240; n++) {
    t += h; SHARED.time.value = t; boat.heading = 0.8 + Math.PI - deg * Math.PI / 180; if (sheet !== 'auto') boat.sheet = +sheet;
    ocean.update(t, boat.position); boat.update(h, t, { rudder: 0, trim: 0 });
    const model = boat.debug.model; boat.group.updateMatrixWorld(true); js = model.jib.userData.jibState;
    if (Math.abs(js.angle - js.want) > 0.02) held++; if (js.slack < 0.999) flat++;
    if (series !== null && n % 5 === 0) console.log(`  t ${(n * h).toFixed(2)} boom ${boat.boomAngle.toFixed(3)} luff ${boat.luffing.toFixed(2)} want ${js.want.toFixed(3)} angle ${js.angle.toFixed(3)} slack ${js.slack.toFixed(2)} n ${js.blocked}`);
    if (n % 6) continue;
    const J = verts(model.jib, model.root), M = verts(model.main, model.root);
    for (let a = 0; a < NV; a++) for (let b = 0; b < NV; b++) { const d = J[a].distanceTo(M[b]); if (d < minD) { minD = d; at = `jib r${(a / W) | 0} c${a % W} (${J[a].toArray().map((x) => x.toFixed(2))}) main r${(b / W) | 0} c${b % W} (${M[b].toArray().map((x) => x.toFixed(2))})`; } }
  }
  console.log(`twa ${String(deg).padStart(4)} boom ${boat.boomAngle.toFixed(2)} luff ${boat.luffing.toFixed(2)} want ${js.want.toFixed(2)} angle ${js.angle.toFixed(2)} slack ${js.slack.toFixed(2)} held ${held} flat ${flat} | vertex-vertex ${minD.toFixed(3)} ${at}`);
}
