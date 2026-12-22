// Perf review 2, package C (P2-03, P2-07): builders that yield on elapsed time give the same things, node only:
//   node --import ./tests/zone/on-index.mjs tests/perf/builders-node.mjs
// 2. outposts.js: outposts-sites.js holds what findSite finds; placeSite answers from it, bit for bit, and searches on other ground.
// 3. town.js and town-kit.js: Gullhaven's near and far towns and its fourteen townsfolk built with the clock running 0.7 ms a call
//    (a yield at every time check) are the very ones built at the game's pace (geometry, instance matrices, placed matrices); the
//    rigs come in 'folk' steps; every object the town froze (userData.staticMatrix) holds its composed matrix after an hour of
//    updates by day and night, a frame composes none of them, and the moored boats and buoys still move.
//   ... --write   rebuilds outposts-sites.js (the outpost site table) from findSite, then checks it
// 1. landproxy.js: every home island's proxy built in steps of 0.05 ms (hundreds of yields) is byte for byte the proxy built in one go
//    (position, normal, colour, index), its normals are three's computeVertexNormals bit for bit, and no step ran far past its deadline.
import '../cputime.mjs';   // step times are this thread's processor time, not the wall clock of a shared machine
import { createHash } from 'node:crypto';
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');
const { createLandProxies } = await import('../../landproxy.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
export const hashGeo = (g, h = createHash('sha256')) => {
  for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k].array; h.update(k + a.constructor.name + a.length); h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); }
  if (g.index) { const a = g.index.array; h.update(a.constructor.name); h.update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); }
  return h;
};

// ---- 1. land proxies
{
  const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight();
  const A = createLandProxies({ world: W, sun, hemi }), B = createLandProxies({ world: W, sun, hemi });
  const hashes = (P) => P.list.map((E) => (E.mesh ? E.I.id + ':' + hashGeo(E.mesh.geometry).digest('hex') : E.I.id + ':' + E.state));
  let steps = 0, worst = 0;
  for (const E of A.list) { const f = { x: E.I.x, z: E.I.z }; A.prime(f); }
  for (const E of B.list) {
    const f = { x: E.I.x, z: E.I.z };
    for (let k = 0; k < 200000; k++) { const t0 = performance.now(); B.update(f, 0.05); const d = performance.now() - t0; if (d > worst) worst = d; steps++; if (!B.stats.pending) break; }
  }
  const a = hashes(A), b = hashes(B), built = A.list.filter((E) => E.mesh).length;
  ok(`land proxies: ${built} of ${a.length} islands built, the same bytes in ${steps} steps of 0.05 ms as in one go`, built > 3 && a.join() === b.join(), a.filter((x, i) => x !== b[i]).join(' '));
  // the normals made in parts are three's computeVertexNormals to the bit
  let same = 0; for (const E of A.list) if (E.mesh) { const g = E.mesh.geometry, c = g.clone(); c.deleteAttribute('normal'); c.computeVertexNormals(); if (Buffer.compare(Buffer.from(c.attributes.normal.array.buffer), Buffer.from(g.attributes.normal.array.buffer)) === 0) same++; }
  ok(`land proxies: the normals in parts equal three's computeVertexNormals (${same} of ${built})`, same === built);
  ok(`land proxies: the longest step ${worst.toFixed(2)} ms (a row of cells past the deadline at most)`, worst < 15, worst.toFixed(2));
}

// ---- 2. outposts.js: the site table (outposts-sites.js) is what findSite finds now, to the bit; placeSite answers from it in the home
//    world and searches when the ground differs
{
  const { writeFileSync } = await import('fs');
  const O = await import('../../outposts.js'), { ISLANDS } = await import('../../atlas.js');
  const g = (x, z) => W.groundAt(x, z), isle = (S) => ISLANDS.find((i) => i.id === S.island);
  const fresh = {}; for (const S of O.SITES) if (isle(S)) fresh[S.id] = O.siteEntry(g, isle(S), S);
  if (process.argv.includes('--write')) {
    const body = Object.entries(fresh).map(([id, e]) => `  ${JSON.stringify(id)}: ${JSON.stringify(e)},`).join('\n');
    writeFileSync(new URL('../../outposts-sites.js', import.meta.url), `// Tidewright: the outpost sites as data (perf review 2, P2-07). Written by \`node --import ./tests/zone/on-index.mjs tests/perf/builders-node.mjs --write\`
// from outposts.js findSite over the home world; outposts.js placeSite uses an entry only when its key and probe heights match the ground.
export const SITE_TABLE = {
${body}
};
`);
    console.log('wrote outposts-sites.js; run again without --write to check it'); process.exit(0);
  }
  const { SITE_TABLE } = await import('../../outposts-sites.js');
  const same = (a, b) => { if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return Object.is(a, b); const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every((k) => same(a[k], b[k])); };
  const stale = O.SITES.filter((S) => isle(S) && !(SITE_TABLE[S.id] && SITE_TABLE[S.id].key === fresh[S.id].key && same(SITE_TABLE[S.id].site, fresh[S.id].site) && same(SITE_TABLE[S.id].probe, fresh[S.id].probe))).map((S) => S.id);
  ok(`outposts: the table holds every site (${Object.keys(fresh).length}) as findSite finds it now (else run with --write)`, !stale.length, stale.join(', '));
  const s0 = { ...O.SITE_STATS }, t0 = performance.now();
  const placed = O.SITES.filter(isle).map((S) => O.placeSite(g, isle(S), S)), tTab = performance.now() - t0, t1 = performance.now();
  const found = O.SITES.filter(isle).map((S) => O.findSite(g, isle(S), S)), tFind = performance.now() - t1;
  ok(`outposts: placeSite gives findSite's sites bit for bit, from the table (${(O.SITE_STATS.table - s0.table)} of ${placed.length}; ${tTab.toFixed(1)} ms against ${tFind.toFixed(0)} ms)`, same(placed, found) && O.SITE_STATS.table - s0.table === placed.length && O.SITE_STATS.search === s0.search);
  // control: ground 1 mm higher everywhere (or a changed island) is not the table's: placeSite searches
  const g2 = (x, z) => W.groundAt(x, z) + 0.001, S0 = O.SITES.find((S) => S.id === 'kelp-steps'), n0 = O.SITE_STATS.search;
  const p2 = O.placeSite(g2, isle(S0), S0);
  ok('outposts control: other ground is searched, not read from the table', O.SITE_STATS.search === n0 + 1 && same(p2, O.findSite(g2, isle(S0), S0)));
  const moved = { ...isle(S0), x: isle(S0).x + 0 }; moved.r += 1e-9; const n1 = O.SITE_STATS.search; O.placeSite(g, moved, S0);
  ok('outposts control: a changed island is searched', O.SITE_STATS.search === n1 + 1);
}

// ---- 3. Gullhaven
{
  const { collect } = await import('../layout/collect-node.mjs');
  const { createTown } = await import('../../town.js');
  const { frameBudget } = await import('../../lod.js');
  const CW = (await collect()).W;
  const STATIC = new Set(['town-near', 'town-buildings', 'town-shadow', 'town-glass', 'town-glow', 'town-lights', 'town-lights-reflect', 'town-doors', 'town-signs', 'town-far', 'town-far-shell', 'town-far-glow', 'town-far-reflect']);
  const hashObj = (root) => { const h = createHash('sha256'); root.traverse((o) => { h.update(o.name + o.type); if (STATIC.has(o.name)) h.update(Buffer.from(Float64Array.from(o.position.toArray().concat(o.quaternion.toArray(), o.scale.toArray())).buffer)); if (o.geometry) hashGeo(o.geometry, h); if (o.isInstancedMesh) h.update(Buffer.from(o.instanceMatrix.array.buffer)); }); return h.digest('hex'); };
  const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : stub()), apply: () => stub() });
  let hour = 11;
  const build = (slow) => {
    const state = new Proxy({ g: { found: {}, time: 400, day: 1 }, hour: () => hour, addInteractable: (o) => o }, { get: (t, k) => (k in t ? t[k] : stub()) });
    const player = { mode: 'walk', position: new THREE.Vector3() }, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const T = createTown({ scene, world: CW, state, player, boat: { position: new THREE.Vector3(), heading: 0 }, camera, cam: null, net: null, get: () => null });
    const at = {}, tg = scene.getObjectByName('town'), add0 = tg.add.bind(tg);
    tg.add = (...o) => { for (const x of o) if ((x.name === 'town-near' || x.name === 'town-far') && !at[x.name]) at[x.name] = hashObj(x); return add0(...o); };
    const real = performance.now.bind(performance); let fake = 0;
    const L = T.computeLayout(), q = L.spots.quayRoot;
    try {
      if (slow) performance.now = () => (fake += 0.7);
      player.position.set(L.centre.x + 3000, 0, L.centre.z);
      for (let k = 0; k < 20000 && !at['town-far']; k++) { frameBudget.begin(6); T.update(1 / 60); }
      player.position.set(q.x, 0, q.z); camera.position.set(q.x, 2, q.z);
      for (let k = 0; k < 100000 && !T.built; k++) { frameBudget.begin(6); T.update(1 / 60); }
    } finally { performance.now = real; }
    const rigs = createHash('sha256'); for (const F of T.folk) rigs.update(F.rig ? hashObj(F.rig.root) : 'none');
    return { T, scene, near: at['town-near'], far: at['town-far'], rigs: rigs.digest('hex') };
  };
  const A = build(false), B = build(true);
  ok(`Gullhaven: the near town, the far town and the townsfolk built a time check at a time are the ones built at the game's pace`, !!A.near && !!A.far && A.near === B.near && A.far === B.far && A.rigs === B.rigs, JSON.stringify({ A: [A.near, A.far, A.rigs].map((x) => x && x.slice(0, 8)), B: [B.near, B.far, B.rigs].map((x) => x && x.slice(0, 8)) }));
  ok('Gullhaven: the townsfolk rigs were made in the near build\'s folk steps', A.T.folk.every((F) => F.rig && F.anim && F.fa) && 'folk' in A.T.stats.steps);
  // the frozen objects: an hour of updates, by day and at night (lights, doors, boats, buoys, folk)
  const { scene, T } = A, _m = new THREE.Matrix4(), frozen = []; scene.traverse((o) => { if (o.userData.staticMatrix) frozen.push(o); });
  const moving = []; scene.traverse((o) => { if (o.name === 'town-boat') moving.push([o, o.quaternion.clone()]); });
  for (let k = 0; k < 600; k++) { hour = k < 300 ? 11 : 21; frameBudget.begin(6); T.update(0.1, k * 0.1); scene.updateMatrixWorld(); }
  const bad = frozen.filter((o) => { _m.compose(o.position, o.quaternion, o.scale); return o.matrixAutoUpdate || !_m.elements.every((v, i) => Object.is(v, o.matrix.elements[i])); });
  const names = [...new Set(frozen.map((o) => o.name))].sort();
  ok(`Gullhaven: ${frozen.length} frozen objects (${names.join(', ')}) hold their composed matrices after 600 updates by day and night`, frozen.length >= 12 && !bad.length, bad.map((o) => o.name).join(', '));
  ok('Gullhaven: the moored boats still ride the swell (not frozen)', moving.length > 0 && moving.every(([o, q0]) => o.matrixAutoUpdate && !o.quaternion.equals(q0)));
  const P = THREE.Object3D.prototype, f = P.updateMatrix, own = new Set(frozen); let n = 0;
  P.updateMatrix = function () { if (own.has(this)) n++; return f.call(this); };
  try { scene.updateMatrixWorld(); } finally { P.updateMatrix = f; }
  ok(`Gullhaven: a frame composes none of the ${frozen.length} frozen matrices`, n === 0, `${n} composed`);
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
