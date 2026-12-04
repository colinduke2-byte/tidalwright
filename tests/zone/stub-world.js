// TEST ONLY (index-zone.html): a stand-in for agent A's world-wide groundAt and seabed tiles, so the zone dressing
// can be judged before the real 16 km world lands. Home (within ~600 m) keeps the real world.js terrain.
import * as THREE from 'three';
import { ZONES, ISLANDS } from '../../atlas.js';
import { makeToonMaterial } from '../../shared.js';
import { zoneDist } from '../../zones.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const N = (x, y) => Math.sin(x * 1.7 + Math.sin(y * 1.3)) * 0.5 + Math.sin(y * 1.9 + Math.sin(x * 1.1) * 1.4) * 0.5;

export function stubGround(g0) {
  return (x, z) => {
    const dh = Math.hypot(x, z);
    let h0 = null;
    if (dh < 700) { h0 = g0(x, z); if (dh < 560) return h0; }
    let h = -55 + 14 * N(x * 0.0012, z * 0.0012) + 3 * N(x * 0.01, z * 0.01);
    for (const Z of ZONES) {
      if (Z.id === 'reef-home') continue;
      const sd = zoneDist(Z, x, z);
      let tgt, e;
      if (Z.kind === 'kelp') { tgt = -15 + 7 * N(x * 0.008 + 3, z * 0.008); e = 160; }
      else if (Z.kind === 'wreck') { tgt = -21 + 3 * N(x * 0.006, z * 0.006 + 1) + 0.3 * N(x * 0.6, z * 0.2); e = 160; }
      else if (Z.kind === 'flats') { tgt = -2.3 + 1.2 * N(x * 0.02, z * 0.02); e = 110; }
      else if (Z.kind === 'reef') { tgt = -9 + 5 * N(x * 0.02, z * 0.02); e = 140; }
      else if (Z.kind === 'deep') { tgt = -260 + 25 * N(x * 0.002, z * 0.002); e = 35; }   // near-vertical drop at the edge
      else continue;
      if (sd > e) continue;
      h = mix(h, tgt, 1 - sm(-e, e, sd));
    }
    for (const I of ISLANDS) {
      if (I.id === 'home') continue;
      const d = Math.hypot(x - I.x, z - I.z); if (d > I.r * 1.6) continue;
      const hl = mix(12 + 6 * N(x * 0.01, z * 0.01), -14, sm(I.r * 0.4, I.r * 1.25, d));
      h = Math.max(h, hl);
    }
    return h0 == null ? h : mix(h0, h, sm(560, 700, dh));
  };
}
export function patchGround(world) { const g0 = world.groundAt; world.groundAt = stubGround(g0); return g0; }

// A streamed seabed patch (900 m square around the focus) drawn from the stub, hidden over the home terrain.
export function createStubSeabed(scene, world) {
  const SIZE = 900, SEG = 150, mat = makeToonMaterial({ vertexColors: true, key: 'stub-seabed' });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat); mesh.name = 'stub-seabed'; mesh.receiveShadow = true; mesh.frustumCulled = false;
  scene.add(mesh);
  let cx = 1e9, cz = 1e9;
  const sand = new THREE.Color('#e9d8a8'), deep = new THREE.Color('#8a8a80'), land = new THREE.Color('#9ab070'), tc = new THREE.Color();
  function build(fx, fz) {
    cx = Math.round(fx / 150) * 150; cz = Math.round(fz / 150) * 150;
    const pos = [], col = [], idx = [], n = SEG + 1, step = SIZE / SEG;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = cx - SIZE / 2 + i * step, z = cz - SIZE / 2 + j * step, h = world.groundAt(x, z);
      pos.push(x, h, z);
      tc.copy(h > 0.5 ? land : sand).lerp(deep, sm(-25, -120, h)); col.push(tc.r, tc.g, tc.b);
    }
    for (let j = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      const x = cx - SIZE / 2 + (i + 0.5) * step, z = cz - SIZE / 2 + (j + 0.5) * step;
      if (Math.abs(x) < 595 && Math.abs(z) < 595) continue;   // the real home terrain is there
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    mesh.geometry.dispose(); mesh.geometry = g;
  }
  return { mesh, update(f) { if (Math.abs(f.x - cx) > 150 || Math.abs(f.z - cz) > 150) build(f.x, f.z); } };
}
