// The shipwright's pictures: each boat under sail, drawn once from her own model (tests/review/boat-view.html) and kept in
// boat-pictures.js as small WebP data, so the shop shows them without building a boat. Run it again after a boat's shape changes:
//   node --import ./tests/zone/on-index.mjs tools/boat-pictures.mjs [--sheet=/folder/for/a/contact/sheet]
import { createRequire } from 'module'; import { readFileSync, existsSync, writeFileSync } from 'fs'; import { join, extname } from 'path';
const ROOT = new URL('../', import.meta.url).pathname, { chromium } = createRequire(import.meta.url)('playwright');
const sheet = (process.argv.find((a) => a.startsWith('--sheet=')) || '').slice(8), W = 480, H = 200, K = 2;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W * K, height: H * K } }); page.setDefaultTimeout(120000);
page.on('console', (m) => m.type() === 'log' && console.log(m.text())); page.on('pageerror', (e) => console.log('pageerror ' + e.message));
await page.route('http://tw.test/**', (r) => { const f = join(ROOT, decodeURIComponent(new URL(r.request().url()).pathname)); if (!existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) }); });
await page.goto('http://tw.test/tests/review/boat-view.html'); await page.waitForFunction(() => window.__tw && __tw.Y);
const out = await page.evaluate(async ([W, H, K]) => {
  const T = window.__tw, THREE = T.THREE, out = {}, small = document.createElement('canvas'); small.width = W; small.height = H; const g = small.getContext('2d');
  T.scene.background = new THREE.Color('#bfe2f2'); T.scene.fog = new THREE.Fog('#bfe2f2', 160, 700);
  for (let i = 0; i < T.Y.TIERS.length; i++) {
    T.fit(i, false); T.sail(6.5, 9);
    const b = T.boat, v = new THREE.Vector3(), _ = T.scene.updateMatrixWorld(true);
    // her own box, along her heading: how long and how tall the picture has to be
    const hd = b.heading, c = Math.cos(hd), s = Math.sin(hd), p = b.position; const far = T.Y.TIERS[i].lengthM * 0.95 + 1;   // parts parked away from her (a tender, an unused mast) are not in the picture
    let z0 = 1e9, z1 = -1e9, top = 0;
    T.scene.traverseVisible((o) => { if (!o.isMesh || o.isInstancedMesh || !o.geometry.attributes.position || o.isSkinnedMesh) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() > 60 || !(o.geometry.boundingSphere.radius > 0)) return;   // the sea; some boats have a model of their own beside the first one's, so the whole scene is searched
      const a = o.geometry.attributes.position, st = Math.max(1, Math.floor(a.count / 4000)); for (let q = 0; q < a.count; q += st) { v.fromBufferAttribute(a, q).applyMatrix4(o.matrixWorld); const dx = v.x - p.x, dz = v.z - p.z, z = dx * s + dz * c; if (v.y < -0.5 || Math.hypot(dx, dz) > far) continue; z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, v.y - p.y); } });
    if (!(z1 > z0)) { z0 = -far * 0.6; z1 = far * 0.6; top = far * 1.2; }
    console.log(T.Y.TIERS[i].id, z0.toFixed(1), z1.toFixed(1), top.toFixed(1), p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1)); const len = z1 - z0, mid = (z0 + z1) / 2, fov = 16, half = Math.tan(fov * Math.PI / 360), need = Math.max((top + len * 0.09) * 0.54, len * 0.56 / (W / H) * 1.0), d = need / half;
    const a = 0.42;   // a little forward of her beam
    T.look(-Math.cos(a) * d, d * 0.055 + top * 0.22, mid + Math.sin(a) * d, 0, top * 0.5 - len * 0.03, mid, fov);
    T.draw(); g.clearRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; g.drawImage(T.renderer.domElement, 0, 0, W, H);
    out[T.Y.TIERS[i].id] = small.toDataURL('image/webp', 0.8);
  }
  return out;
}, [W, H, K]);
const ids = Object.keys(out); let n = 0; for (const id of ids) n += out[id].length;
writeFileSync(join(ROOT, 'boat-pictures.js'), `// Made by tools/boat-pictures.mjs: each boat of the shipyard under sail, ${W} by ${H}. Do not edit by hand.\nexport const BOAT_PICTURES = {\n${ids.map((id) => `  ${id}: '${out[id]}',`).join('\n')}\n};\n`);
console.log(`${ids.length} boats, ${Math.round(n / 1024)} KB`);
if (sheet) { await page.setContent(`<body style="margin:0;background:#0b2536;display:grid;grid-template-columns:repeat(3,480px);gap:8px">${ids.map((id) => `<img src="${out[id]}">`).join('')}`); await page.setViewportSize({ width: 1460, height: Math.ceil(ids.length / 3) * 208 }); await page.screenshot({ path: sheet + '/boats.jpg', type: 'jpeg', quality: 80 }); }
await browser.close();
