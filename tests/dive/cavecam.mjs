// Cave camera test (bug hunter: "in the sea cave the dive camera sits inside the cave rock, the diver is hidden").
//   node --import ./tests/zone/on-index.mjs tests/dive/cavecam.mjs [--png=<label>]
// The diver is put in the home reef's cave (and under its arch), facing a spread of directions; after the camera settles,
// the line from the camera to the diver's shoulders must not pass through the drawn reef rock (a ray against the
// 'reef-rock' mesh), and the camera itself must not be inside it. The hunter's own view (yaw 0.5, pitch 0.1 at the cave's
// centre) is one of them. Also run on index.html (the game page) for the same cave.
import { open, ROOT } from './harness.mjs';
import { mkdirSync } from 'fs';
const keep = (process.argv.slice(2).find((a) => a.startsWith('--png=')) || '').slice(6);
if (keep) mkdirSync(ROOT + 'p4shots/cave/', { recursive: true });
let fails = 0, n = 0;
for (const page of ['index-dive.html', 'index.html']) {
  const h = await open(page, 'play=1&hour=11&mute=1');
  h.page.setDefaultTimeout(240000);
  const W = await h.ev(() => { const r = __tw.world.reefApi; return { cave: r?.cave ? { x: r.cave.x, y: r.cave.y, z: r.cave.z } : null, arch: r?.arch ? { x: r.arch.x, z: r.arch.z } : null }; });
  if (!W.cave) { console.log('FAIL', page, 'no reef cave'); fails++; await h.close(); continue; }
  const spots = [['cave', W.cave.x, W.cave.y, W.cave.z]];
  for (const [nm, x, y, z] of spots) for (const [yaw, pitch] of [[0.5, 0.1], [0, 0.2], [1.57, 0.1], [3.14, 0.1], [4.71, 0.1], [2.4, -0.3], [5.5, 0.4]]) {
    await h.go(x, y, z, yaw, pitch, 2);
    const r = await h.ev(async () => {
      const THREE = await import('three');
      const tw = window.__tw, cam = tw.camera.position.clone();
      let rock = null; tw.world.reefApi.group.traverse((o) => { if (o.name === 'reef-rock') rock = o; });
      const P = tw.player.position, eye = new THREE.Vector3(P.x, P.y + 0.3, P.z);
      const dir = eye.clone().sub(cam), len = dir.length(); dir.normalize();
      const side = rock.material.side; rock.material.side = THREE.DoubleSide;   // so a ray from inside the rock meets its inner face
      const hits = new THREE.Raycaster(cam, dir, 0, len).intersectObject(rock, false);
      // inside the rock: the first face straight up from the camera is seen from behind (its normal points along the ray)
      const U = new THREE.Vector3(0.3, 1, 0.2).normalize(), up = new THREE.Raycaster(cam, U, 0, 30).intersectObject(rock, false);
      rock.material.side = side;
      const nm = new THREE.Matrix3().getNormalMatrix(rock.matrixWorld);
      const inside = up.length > 0 && up[0].face.normal.clone().applyMatrix3(nm).dot(U) > 0;
      return { cam: [cam.x, cam.y, cam.z].map((v) => +v.toFixed(2)), boom: +len.toFixed(2), blocked: hits.length ? +hits[0].distance.toFixed(2) : 0, inside, debug: tw.cam.debug?.dive };
    });
    const ok = !r.blocked && !r.inside;
    if (!ok) fails++;
    if (keep) await h.page.screenshot({ path: `${ROOT}p4shots/cave/${page.replace('.html', '')}-${nm}-${yaw}-${pitch}-${keep}.png` });
    n++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${page} ${nm} yaw ${yaw} pitch ${pitch}  camera ${r.cam.join(',')}  boom ${r.boom} m  ${r.blocked ? 'rock between camera and diver at ' + r.blocked + ' m' : 'clear view'}${r.inside ? ', camera inside rock' : ''}`);
  }
  if (h.errors.length) { console.log('CONSOLE:\n' + h.errors.join('\n')); fails++; } else console.log(page, 'no console errors');
  await h.browser.close();
}
if (fails) { console.log(`cavecam: ${fails} failure(s) of ${n}`); process.exit(1); }
console.log(`cavecam: ALL PASS (${n} views)`);
