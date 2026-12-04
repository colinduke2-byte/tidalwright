// Where do mangrove trees stand? Teleports to every island and lists mangrove instances by nearest island.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 640, height: 400 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://127.0.0.1:9/index.html?play=1');
await page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 180000 });
const res = await page.evaluate(async () => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const THREE = await import('three'); const shore = await import('./shore.js'); const atlas = await import('./atlas.js');
  const mg = shore.libGeo('mangrove').geo;
  const out = {};
  const scan = () => {
    const m = new THREE.Matrix4(), p = new THREE.Vector3();
    tw.scene.traverse((o) => {
      const named = /mangrove/i.test(o.name || '') || (o.material && /mangrove/i.test(o.material.userData?.key || o.material.name || ''));
      if (!(o.geometry === mg || named) || !o.isMesh) return;
      const n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < n; i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld);
        p.setFromMatrixPosition(m);
        let best = null, bd = 1e9; for (const I of atlas.ISLANDS) { const d = Math.hypot(p.x - I.x, p.z - I.z) / I.r; if (d < bd) { bd = d; best = I.id; } }
        const k = (o.geometry === mg ? 'shoreLib:' : 'named:' + o.name + ':') + best;
        out[k] = (out[k] || 0) + 1;
      }
    });
  };
  for (const I of atlas.ISLANDS) {
    window.__twTeleport(I.x + I.r * 0.9, I.z, 'helm');
    for (let k = 0; k < 30; k++) tw.advance(1);
    scan();
  }
  return out;
});
console.log(JSON.stringify(res, null, 1), 'errors', errs.length, errs.slice(0, 3));
await b.close();
