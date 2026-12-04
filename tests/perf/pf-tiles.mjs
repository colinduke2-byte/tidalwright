// Which terrain tiles a view draws (performance pass): node tests/perf/pf-tiles.mjs
// Per view: tiles in the camera frustum by size and kind (land / shallow / deep), and the ones the shadow pass draws.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11');
const VIEWS = [['home-helm', 'helm', null], ['gull-harbour', 'helm', [-1443, -3071, -1.57]], ['ember-summit', 'walk', [-2672.3, 1484.1, 2.4]], ['home-reef-dive', 'dive', [60, -84, 0.8]]];
for (const [name, kind, a] of VIEWS) {
  const r = await h.ev(async ([kind, a]) => {
    const THREE = await import('three');
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player; tw.freeze = true;
    if (kind === 'helm') { if (a) { B.position.set(a[0], 0, a[1]); B.heading = a[2]; } B.speed = 0; P.setMode('helm'); tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle(); }
    else if (kind === 'walk') { B.position.set(a[0] + 40, 0, a[1] + 40); P.setMode('walk', { x: a[0], z: a[1], facing: a[2] }); tw.advance(4); tw.cam.reset(a[2]); tw.cam.settle(); }
    else { B.position.set(a[0] - 4, 0, a[1]); P.setMode('dive', { x: a[0], z: a[1], y: -5, facing: a[2] }); tw.advance(1); tw.cam.reset(a[2]); tw.cam.settle(); }
    for (let k = 0, calm = 0; k < 60 && calm < 4; k++) { calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1; const p = P.position.clone(); tw.advance(0.5); if (kind === 'dive') P.position.copy(p); }
    tw.renderer.render(tw.scene, tw.camera);
    const C = tw.camera, fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse));
    const out = {};
    let drawn = 0, inView = 0;
    W._tiles.group.children.forEach((m) => {
      if (!m.visible || m.name !== 'tile') return; drawn++;
      if (!fr.intersectsObject(m)) return; inView++;
      const n = m.userData.node, cls = n.maxH > 0.3 ? 'land' : n.maxH > -3 ? 'shal' : n.maxH > -25 ? 'mid' : 'deep';
      const k = n.size + ' ' + cls; out[k] = (out[k] || 0) + 1;
    });
    return { drawn, inView, cam: C.position.toArray().map((v) => Math.round(v)), out };
  }, [kind, a]);
  console.log(name, JSON.stringify(r));
}
await h.close();
