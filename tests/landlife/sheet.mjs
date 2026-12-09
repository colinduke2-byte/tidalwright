// Contact sheet of the sixteen models, each beside a 30 cm ruler (agent critters). node --import ./tests/zone/on-index.mjs tests/landlife/sheet.mjs [out.png]
import { open } from '../zone/harness.mjs';
const out = process.argv[2] || new URL('../../p8shots/landlife/sheet.png', import.meta.url).pathname;
const h = await open('index-landlife.html', 'play=1&hour=12', { width: 1400, height: 900 });
await h.ev(async () => {
  const tw = window.__tw, THREE = await import('three'), L = await import('/landlife.js'), { makeToonMaterial } = await import('/shared.js');
  tw.freeze = true; tw.noRender = true; const sc = new THREE.Scene(); sc.background = new THREE.Color('#9ab8a0'); sc.add(new THREE.HemisphereLight('#ffffff', '#445533', 1.6)); const dl = new THREE.DirectionalLight('#fff', 1.4); dl.position.set(2, 4, 3); sc.add(dl);
  const mat = makeToonMaterial({ vertexColors: true }), mat2 = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide });
  L.ANIMALS.forEach((A, i) => {
    const x = (i % 4) * 0.9 - 1.35, z = -Math.floor(i / 4) * 0.9, g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -0.6; sc.add(g);
    const M = L.buildModel(A.id), b = new THREE.Mesh(M.body, mat); b.scale.setScalar(A.len); b.position.y = A.wings ? 0.25 : 0; g.add(b);
    if (M.wing) for (const s of [1, -1]) { const w = new THREE.Mesh(M.wing, mat2); const span = ({ bat: 0.5, julia: 0.05, monarch: 0.055, bee: 0.025 })[A.id] / 0.5 * A.len * (A.id === 'bat' ? 1 : 1.9); w.scale.set(s * span * 0.35, span, span * 1.2); w.position.y = b.position.y; g.add(w); }
    const ruler = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.3, 0.01), new THREE.MeshBasicMaterial({ color: '#d03030' })); ruler.position.set(0.3, 0.15, 0.2); g.add(ruler);
  });
  const c = new THREE.PerspectiveCamera(30, 1400 / 900, 0.1, 50); c.position.set(0, 1.9, 2.8); c.lookAt(0, 0.1, -1.2); c.updateMatrixWorld();
  tw.renderer.render(sc, c);
});
await h.page.screenshot({ path: out }); console.log('shot', out); console.log('errors', h.errors.length); await h.close();
