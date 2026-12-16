// Species lineup (agent A): every species drawn in a grid, for looking at them side by side and for before/after shots.
// tests/species/lineup.html?src=new|old&ids=a,b&cols=6&w=260&h=190&phase=0.9&view=side|top|auto&group=reef
// src=old draws the pre-Phase-4 species (tests/species/baseline). Sets window.__lineupDone when drawn.
import * as THREE from 'three';
const Q = new URLSearchParams(location.search);
const src = Q.get('src') || 'new', COLS = +(Q.get('cols') || 6), W = +(Q.get('w') || 260), H = +(Q.get('h') || 190), PH = +(Q.get('phase') || 0.9);
const only = (Q.get('ids') || '').split(',').filter(Boolean), view = Q.get('view') || 'auto', group = Q.get('group') || '';
let list, build, groupOf = {};
if (src === 'old') {
  const m = await import('./baseline/sealife.js'), extra = (await import('./baseline/reef-extra.js')).default;
  list = [...m.SPECIES, ...extra]; build = m.buildSpeciesMesh;
} else {
  const m = await import('../../sealife.js'), d = await import('../../species/index.js');
  list = m.ALL_SPECIES; build = m.buildSpeciesMesh; groupOf = d.GROUP_OF;
  if (Q.get('far')) {   // Phase 12: far=1 adds the far coral species and the critters (not in the home list), for ids=... shots
    const R = await import('../../fishrig.js'), cr = (await import('../../critters-species.js')).default;
    list = [...list, ...R.resolveAll(d.FAR_CORAL), ...R.resolveAll([...d.default, ...d.NORTH]).slice(d.default.length), ...R.resolveAll(cr)];
  }
}
if (Q.get('plans')) { groupOf = {};   // every body plan with its defaults (silver palette, no pattern): a gallery of starting points
  const R = await import('../../fishrig.js');
  list = Object.keys(R.PLANS).map((plan) => R.resolveSpecies({ id: plan, name: plan, zones: ['reef'], depth: [1, 10], size: [0.4, 0.6], weightK: 13,
    catch: { spear: true, rod: false, hand: false, trap: false, lures: [] }, school: null, behaviour: 'cruise', facts: [], body: { plan } }));
}
if (only.length) list = only.map((id) => list.find((s) => s.id === id)).filter(Boolean);
if (group) list = list.filter((s) => groupOf[s.id] === group);
const n = list.length, rows = Math.ceil(n / COLS);
document.getElementById('title').textContent = `${src === 'old' ? 'Before' : 'After'}: ${n} species`;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(COLS * W, rows * H); renderer.setScissorTest(true);
renderer.outputColorSpace = THREE.SRGBColorSpace;
const wrap = document.getElementById('wrap'); wrap.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xd8f0ff, 0x30506a, 1.4));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
const cam = new THREE.PerspectiveCamera(28, W / H, 0.01, 200);
const top = (sp) => sp.family === 'ray' || sp.family === 'turtle' || sp.family === 'echinoderm' || sp.body?.plan === 'flatfish' || sp.family === 'crustacean' && sp.body?.axis;
for (let i = 0; i < n; i++) {
  const sp = list[i], mesh = build(sp, 1);
  mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 20, 0)); mesh.instanceMatrix.needsUpdate = true;
  const sw = mesh.geometry.getAttribute('aSwim'); sw.setXY(0, PH * 6.283, 1); sw.needsUpdate = true;
  mesh.geometry.computeBoundingBox(); const bb = mesh.geometry.boundingBox, c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
  c.y += 20;
  const t = view === 'top' || (view === 'auto' && top(sp)), dir = t ? new THREE.Vector3(0.55, 1.25, 0.35) : new THREE.Vector3(1.0, 0.32, 0.42);
  dir.normalize();
  const r = Math.max(sz.x, sz.y, sz.z) * 0.62, d = r / Math.sin(THREE.MathUtils.degToRad(14)) * 0.95;
  cam.position.copy(c).addScaledVector(dir, d); cam.near = d / 50; cam.far = d * 4; cam.lookAt(c); cam.updateProjectionMatrix();
  scene.add(mesh);
  const x = (i % COLS) * W, y = Math.floor(i / COLS) * H, yGL = (rows - 1 - Math.floor(i / COLS)) * H;
  renderer.setViewport(x, yGL, W, H); renderer.setScissor(x, yGL, W, H);
  renderer.setClearColor(((i + Math.floor(i / COLS)) % 2) ? 0x16506e : 0x1a5a7a);
  renderer.render(scene, cam);
  scene.remove(mesh);
  const lab = document.createElement('div'); lab.className = 'lab';
  lab.style.left = x + 'px'; lab.style.top = y + 'px'; lab.style.width = (W - 12) + 'px';
  lab.innerHTML = `${sp.name}<span>${sp.id}${sp.length ? ' · ' + (sp.length < 1 ? Math.round(sp.length * 100) + ' cm' : sp.length.toFixed(1) + ' m') : ''}${groupOf[sp.id] ? ' · ' + groupOf[sp.id] : ''}</span>`;
  wrap.appendChild(lab);
}
window.__lineupDone = n;
