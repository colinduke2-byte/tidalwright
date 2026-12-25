// Tidewright: the land as one cheap shape per island, for the passes that only need the big picture.
// The streamed terrain (terrain.js) draws every island in fine tiles; the water's mirrored pass (reflect.js) and the far
// shadow layer (farshadow.js) would pay for all of those tiles again. Instead each island gets one coarse height-field
// mesh of its land above the water (a few thousand triangles, one draw call), coloured by the terrain's own paint and lit
// like the toon land. It is never drawn in the normal view: it lives on LAYER.reflect and LAYER.farShadow only.
//   const land = createLandProxies({ world, sun, hemi, look });   land.update(focus) once per frame; land.scene holds them
// They sit in a scene of their own (land.scene), so drawing them never walks the game's scene graph.
// Proxies are built a little at a time when an island comes within reach, and rebuilt when the ground under them changes
// by more than a few metres (an eruption's lava: terrain.js groundDirtySince; a dug hole is too small to show).
import * as THREE from 'three';
import { SHARED, LAYER } from './shared.js';
import { SEA } from './sealevel.js';
import { HAZE, MELT_GLSL } from './horizon.js';
import { islands as regionIslands, REGION, onWorldChange } from './region.js';   // Phase 11 (2.5): the current region's islands
import { worldOf } from './oneworld.js';
import { frameBudget } from './lod.js';
import { groundDirtySince } from './terrain.js';

const REACH = 6500;          // build an island's proxy when the focus is this near (m)
// A big land (I.proxyCell: Longfjord, 8 km of it) is drawn in blocks of BLOCK x BLOCK cells, each culled on its own and, from FAR_BLOCK[0] and [1] m
// off, over every second and every fourth point of the same grid. In one piece it stood in the mirror of every view at home from 7 to 15 km away, looking
// at it or not: 118,000 triangles. At 6 km a 50 m cell's bend is under a pixel of the mirror's half-size picture at 3840x2160.
const BLOCK = 128, FAR_BLOCK = [6000, 10000];
const FLOOR = -0.7, CUT = 0.05;   // vertices are held at FLOOR; cells wholly under CUT are dropped

// A toon look without three's light system (so the mirrored pass needs no lights of its own): the hemisphere light and
// the key light in the same bands as shared.js toonGradient. Alpha falls with the haze, so a far
// island's reflection melts into the reflected sky as the island itself melts into the haze.
const VERT = /* glsl */`
  attribute vec3 color; varying vec3 vCol; varying vec3 vN; varying vec3 vW;
  void main() { vCol = color; vN = normal; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const FRAG = /* glsl */`
  uniform float uTwSea; uniform vec3 uSunDir, uSunCol, uHemiSky, uHemiGnd; uniform float uFogNear, uFogFar;
  ${MELT_GLSL}
  varying vec3 vCol; varying vec3 vN; varying vec3 vW;
  void main() {
    if (vW.y < uTwSea - 0.12) discard;
    vec3 n = normalize(vN);
    float g = dot(n, uSunDir) * 0.5 + 0.5;
    float band = g < 0.25 ? 0.353 : g < 0.5 ? 0.667 : g < 0.75 ? 0.922 : 1.0;
    vec3 irr = mix(uHemiGnd, uHemiSky, n.y * 0.5 + 0.5) + uSunCol * band;
    // the haze of the toon land itself (shared.js), so a far island and its reflection fade together: the same height-aware
    // distance haze with the same most, and the same melt at the foot (horizon.js). The camera is the mirror image, under the sea.
    float eye = abs(cameraPosition.y), d = distance(cameraPosition, vW);
    float a = 1.0 - max(twAirK(uFogNear, uFogFar, d * twHazeScale(eye, vW.y)) * uHazeP.z,
      twFootMelt(d, vW.y, eye, twAirK(uFogNear, uFogFar, d * twHazeScale(eye, 0.0))));
    gl_FragColor = vec4(vCol * irr * 0.31831, a);
    #include <colorspace_fragment>
  }`;

export function createLandProxies({ world, sun, hemi, look }) {
  // world.field is the current region's field (a getter since 2.1): read it each time, not once.
  const fieldOf = () => world && world.field;
  const scene = new THREE.Scene(); scene.name = 'tw-land-proxies'; scene.matrixWorldAutoUpdate = false;
  const group = scene;
  const uniforms = {
    uSunDir: SHARED.sunDir, uSunCol: { value: new THREE.Color() }, uHemiSky: { value: new THREE.Color() }, uHemiGnd: { value: new THREE.Color() },
    uTwSea: SEA.u, uFogNear: look ? look.fogNear : { value: 1e5 }, uFogFar: look ? look.fogFar : { value: 2e5 }, uHazeP: HAZE.p,
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, fog: false });
  material.name = 'tw-land-proxy';
  // One list per region (2.5): the home sea's is kept while the boat is away (its meshes hidden, built again for nothing), another
  // region's is freed when the boat leaves it.
  const listFor = (IL) => IL.map((I) => ({ I, mesh: null, gen: null, state: 'none' }));
  let list = listFor(regionIslands()), listRegion = worldOf(REGION.id);
  const homeList = listRegion === 'home' ? list : null;
  const stats = { built: 0, tris: 0, buildMs: 0, pending: 0 };
  const col = new THREE.Color();
  let building = null, groundSeen = groundDirtySince(Infinity).seq;

  // The build yields on elapsed time (perf review 2, P2-03): `over()` is true once the step has run past the deadline update() sets,
  // checked after every row of cells (a row is well under a millisecond), so one step never overruns its grant by more than a row.
  // The work and its order are the same as one call's, so the mesh is the same, byte for byte (tests/perf/builders-node.mjs).
  let until = Infinity;
  const over = () => performance.now() > until;
  function* build(E) {
    const I = E.I, field = fieldOf(), H = field.meshHeight;
    // 1. where is the land? a coarse scan of the island's reach
    const R = I.r * 1.1, c0 = Math.max(8, R / 40); let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let z = I.z - R; z <= I.z + R; z += c0) {
      for (let x = I.x - R; x <= I.x + R; x += c0) if (H(x, z) > CUT) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
      if (over()) yield;
    }
    if (!(x1 >= x0)) return null;
    x0 -= c0 * 1.5; x1 += c0 * 1.5; z0 -= c0 * 1.5; z1 += c0 * 1.5;
    // 2. a grid over it: fine for a small island, never more than about 100 cells a side up to 1.3 km across (14 m cells beyond).
    // An island may ask for coarser cells (I.proxyCell, m; Phase 13 task 3.6: Longfjord, 8 km of land, made 386,000 triangles at 14 m
    // and drew them twice in every view of the fjord, in the mirror and the far shadow). No home or coral chain island sets it.
    const cell = Math.max(I.proxyCell || 0, Math.min(14, Math.max(2.5, Math.max(x1 - x0, z1 - z0) / 96)));
    const nx = Math.ceil((x1 - x0) / cell) + 1, nz = Math.ceil((z1 - z0) / cell) + 1;
    const hs = new Float32Array(nx * nz), pos = new Float32Array(nx * nz * 3);
    for (let j = 0, p = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++, p++) { const x = x0 + i * cell, z = z0 + j * cell, h = H(x, z); hs[p] = h; pos[p * 3] = x; pos[p * 3 + 1] = Math.max(h, FLOOR); pos[p * 3 + 2] = z; }
      if (over()) yield;
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        if (Math.max(hs[a], hs[b], hs[c], hs[d]) < CUT) continue;
        if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
      }
      if (over()) yield;
    }
    if (!idx.length) return null;
    if (over()) yield;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
    yield* vertexNormals(g);   // (three's computeVertexNormals, in parts)
    const nor = g.attributes.normal.array, cols = new Float32Array(nx * nz * 3);
    for (let j = 0, v = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++, v++) {
        if ((i & 7) === 7 && over()) yield;
        if (hs[v] < -3) continue;                                    // far under water: never drawn
        field.paint(pos[v * 3], pos[v * 3 + 2], Math.max(hs[v], 0.3), nor[v * 3 + 1], col);   // (painted as dry land: the wet edge is under the reflection's own waterline)
        cols[v * 3] = col.r; cols[v * 3 + 1] = col.g; cols[v * 3 + 2] = col.b;
      }
      if (over()) yield;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (over()) yield;
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = I.proxyCell ? yield* inBlocks(g, hs, nx, nz) : new THREE.Mesh(g, material); m.name = 'land-proxy-' + I.id; m.matrixAutoUpdate = false;
    m.layers.set(LAYER.reflect); m.layers.enable(LAYER.farShadow);
    m.raycast = () => {};
    m.userData.tris = idx.length / 3; m.userData.cell = cell;
    return m;
  }
  /** The same grid as a group of blocks (BLOCK): one mesh each, its index by step over the shared points. `geometry` is the whole, never drawn (finish, tests). */
  function* inBlocks(g, hs, nx, nz) {
    const G = new THREE.Group(), P = g.attributes.position.array, blocks = [];
    const wet = (i, j, n) => { for (let b = 0; b <= n; b++) for (let a = 0; a <= n; a++) if (hs[(j + b) * nx + i + a] >= CUT) return false; return true; };
    for (let j0 = 0; j0 < nz - 1; j0 += BLOCK) for (let i0 = 0; i0 < nx - 1; i0 += BLOCK) {
      const i1 = Math.min(nx - 1, i0 + BLOCK), j1 = Math.min(nz - 1, j0 + BLOCK), lods = [], box = new THREE.Box3();
      for (const n of [1, 2, 4]) {
        const idx = [];
        for (let j = j0; j < j1; j += n) {
          for (let i = i0; i < i1; i += n) {
            const w = Math.min(n, i1 - i), h = Math.min(n, j1 - j); if (w === h ? wet(i, j, w) : wet(i, j, 1)) continue;
            const a = j * nx + i, b = a + w, c = a + h * nx, d = c + w;
            if ((i / n + j / n) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
          }
          if (over()) yield;
        }
        if (!idx.length && n === 1) break;
        const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(idx); lods.push(q);
        if (n === 1) { if (over()) yield; for (let q = 0; q < idx.length; q++) { box.expandByPoint(pA.fromArray(P, idx[q] * 3)); if ((q & 8191) === 8191 && over()) yield; } }
        q.boundingBox = box; q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        if (over()) yield;
      }
      if (!lods.length) continue;
      const b = new THREE.Mesh(lods[0], material); b.name = 'land-block'; b.matrixAutoUpdate = false; b.raycast = () => {}; b.layers.set(LAYER.reflect); b.layers.enable(LAYER.farShadow);
      blocks.push({ mesh: b, lods, box }); G.add(b);
    }
    G.userData.blocks = blocks; G.geometry = g; g.addEventListener('dispose', () => { for (const B of blocks) for (const q of B.lods) q.dispose(); });
    let fx = Infinity, fz = Infinity;
    G.userData.near = (f) => {   // each block's step, by its distance from the focus (looked at again every 100 m)
      if ((f.x - fx) ** 2 + (f.z - fz) ** 2 < 1e4) return; fx = f.x; fz = f.z;
      for (const B of blocks) { const d = Math.hypot(Math.max(B.box.min.x - fx, fx - B.box.max.x, 0), Math.max(B.box.min.z - fz, fz - B.box.max.z, 0)); B.mesh.geometry = B.lods[d > FAR_BLOCK[1] ? 2 : d > FAR_BLOCK[0] ? 1 : 0]; }
    };
    return G;
  }
  // three's BufferGeometry.computeVertexNormals for an indexed geometry, the same operations in the same order (so the same bits),
  // with a time check every 2048 triangles and every 4096 vertices
  const pA = new THREE.Vector3(), pB = new THREE.Vector3(), pC = new THREE.Vector3(), nA = new THREE.Vector3(), nB = new THREE.Vector3(), nC = new THREE.Vector3();
  const cb = new THREE.Vector3(), ab = new THREE.Vector3();
  function* vertexNormals(g) {
    const P = g.attributes.position, index = g.index, N = new THREE.BufferAttribute(new Float32Array(P.count * 3), 3);
    g.setAttribute('normal', N);
    for (let i = 0, il = index.count; i < il; i += 3) {
      const vA = index.getX(i), vB = index.getX(i + 1), vC = index.getX(i + 2);
      pA.fromBufferAttribute(P, vA); pB.fromBufferAttribute(P, vB); pC.fromBufferAttribute(P, vC);
      cb.subVectors(pC, pB); ab.subVectors(pA, pB); cb.cross(ab);
      nA.fromBufferAttribute(N, vA); nB.fromBufferAttribute(N, vB); nC.fromBufferAttribute(N, vC);
      nA.add(cb); nB.add(cb); nC.add(cb);
      N.setXYZ(vA, nA.x, nA.y, nA.z); N.setXYZ(vB, nB.x, nB.y, nB.z); N.setXYZ(vC, nC.x, nC.y, nC.z);
      if ((i % 6144) === 6141 && over()) yield;
    }
    for (let i = 0, il = N.count; i < il; i++) {
      pA.fromBufferAttribute(N, i); pA.normalize(); N.setXYZ(i, pA.x, pA.y, pA.z);
      if ((i & 4095) === 4095 && over()) yield;
    }
    N.needsUpdate = true;
  }

  function finish(E, mesh) {
    if (E.mesh) { group.remove(E.mesh); E.mesh.geometry.dispose(); stats.tris -= E.mesh.userData.tris; stats.built--; }
    E.mesh = mesh; E.state = 'built';
    if (mesh) { group.add(mesh); stats.tris += mesh.userData.tris; stats.built++; }
    stats.version++;
  }
  stats.version = 0;
  const offRegion = onWorldChange((pkg) => {
    if (building) { building.gen = null; if (building.state !== 'built') building.state = 'none'; building = null; }
    for (const E of list) if (E.mesh) {
      if (listRegion === 'home') E.mesh.visible = false;
      else { group.remove(E.mesh); E.mesh.geometry.dispose(); stats.tris -= E.mesh.userData.tris; stats.built--; E.mesh = null; E.state = 'none'; }
    }
    listRegion = worldOf(pkg.id);
    list = listRegion === 'home' && homeList ? homeList : listFor(regionIslands());
    for (const E of list) if (E.mesh) E.mesh.visible = true;
    stats.version++;
  });

  return {
    scene, material, stats, offRegion,
    get list() { return list; },
    /** Link the proxies' program as their passes draw it (in land.scene: no lights, no shadow), without drawing: the region
     *  loader warms it at sea (index.html's shared warm list, 2.5), as another region may be the first place one is drawn. */
    warm(renderer, camera) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9), 3));
      const m = new THREE.Mesh(g, material); m.layers.set(LAYER.reflect);
      try { renderer.compile(m, camera, scene); } finally { g.dispose(); }
    },
    /** Mark the proxies touching a box stale (the ground changed there): they rebuild in the background. */
    dirty(x0, z0, x1, z1) { for (const E of list) { const r = E.I.r * 1.1; if (E.state === 'built' && E.I.x + r > x0 && E.I.x - r < x1 && E.I.z + r > z0 && E.I.z - r < z1) E.state = 'stale'; } },
    /** Build everything within reach now (blocking): for tests and after a teleport. */
    prime(focus) { for (let k = 0; k < 4000; k++) { this.update(focus, 50); if (!stats.pending) break; } },
    update(focus, budgetMs) {
      if (!fieldOf()) return;
      const g = groundDirtySince(groundSeen);
      if (g.seq !== groundSeen) { groundSeen = g.seq; for (const D of g.boxes) if (D.x1 - D.x0 > 8 || D.z1 - D.z0 > 8) this.dirty(D.x0, D.z0, D.x1, D.z1); }
      // the lights, as the toon land takes them
      if (sun) uniforms.uSunCol.value.copy(sun.color).multiplyScalar(sun.intensity);
      if (hemi) { uniforms.uHemiSky.value.copy(hemi.color).multiplyScalar(hemi.intensity); uniforms.uHemiGnd.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity); }
      let pending = 0;
      for (const E of list) {
        if (E.mesh && E.mesh.userData.near) E.mesh.userData.near(focus);
        if (E.state === 'built' || E.state === 'empty') continue;
        if (Math.hypot(focus.x - E.I.x, focus.z - E.I.z) - E.I.r > REACH) continue;
        pending++;
        if (!building) { building = E; E.gen = build(E); }
      }
      stats.pending = pending; stats.buildMs = 0;
      if (!building) return;
      const t0 = performance.now(), ms = budgetMs ?? frameBudget.take('landproxy', 1.2, { d: Math.max(0, Math.hypot(focus.x - building.I.x, focus.z - building.I.z) - building.I.r) });   // lod.js: the frame's one build ledger
      if (budgetMs == null && !ms) { frameBudget.spend('landproxy', 0); return; }
      until = t0 + ms;
      try {
        for (;;) {
          const s = building.gen.next();
          if (s.done) { const E = building; building = null; E.gen = null; if (s.value) finish(E, s.value); else { E.state = 'empty'; stats.version++; } break; }
          if (performance.now() - t0 > ms) break;
        }
      } catch (e) { console.warn(`Land proxy ${building.I.id}: ${e.message}`); building.state = 'empty'; building.gen = null; building = null; }
      until = Infinity;
      stats.buildMs = budgetMs == null ? frameBudget.spend('landproxy') : performance.now() - t0;
    },
  };
}
