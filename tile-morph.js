// Tidewright: a new terrain tile eases from its parent's shape and colour.
// The ground is a quadtree of tiles (terrain.js createTerrainTiles). When a tile splits, its four children used to replace it in
// one frame, with finer heights, normals and colours: the land jumped. Now the children first take exactly the look of the
// parent they replace and ease to their own over TILE_MORPH.secs; when the parent comes back (you sail away) the same runs in
// reverse. It is exact, not close: every second child vertex is a parent vertex, the others lie halfway along an edge or along
// the diagonal of a parent cell, and the two index patterns agree (terrain.js tileIndex), so the parent's drawn surface at a
// child vertex is the plain mean of two parent vertices, and in between both meshes draw the same planes.
//
// What a tile needs meanwhile (four small vertex attributes, below) comes from a fixed pool, so memory does not grow with the
// number of tiles: an easing tile borrows a set, every other tile points at one shared set of zeros. Which progress a tile has is
// one of the numbers in uTmE, picked by a slot number that each pooled set carries: all tiles share one material, and
// three does not refresh a built-in material's uniforms per object.
//   aTmH  float            the parent's height minus the tile's own (m)
//   aTmN  4 x int16        the parent's normal; w = its surf (terrain.js aShore, 0..1)
//   aTmC  4 x uint8        square root of the parent's linear colour; w = the slot (0: the shared zeros, never eased)
//   aTmS  4 x uint8        square root of the parent's shore colour; w = its beach amount (0..1)
import * as THREE from 'three';

const SETS = 35;                                  // pooled sets, four to a split: eight tiles can split or merge at once, others wait
const E = new Float32Array((SETS + 1 + 3) & ~3);  // per slot: 1 = the parent's look .. 0 = the tile's own
const GROUPS = E.length / 4;

export const TILE_MORPH = {
  on: true,        // false (before the tiles are made): no hooks, no attributes, tiles swap in one frame as before
  secs: 0.9,       // how long a tile eases
  rush: 2.5,       // this much faster while the next finer level is already waiting for it
  uniforms: { uTmE: { value: E } },
  vertHead: () => !TILE_MORPH.on ? '' : `
attribute float aTmH; attribute vec4 aTmN; attribute vec4 aTmC; attribute vec4 aTmS; uniform vec4 uTmE[${GROUPS}]; float twTm = 0.0;`,
  // after beginnormal_vertex. With twTm = 0 nothing below touches a value: positions, normals and colours are the attributes' own bits
  vertNormal: () => !TILE_MORPH.on ? '' : `{ int twTs = int(aTmC.w * 255.0 + 0.5); if (twTs > 0 && twTs < ${GROUPS * 4}) twTm = uTmE[twTs >> 2][twTs & 3]; }
  if (twTm > 0.0) objectNormal += (aTmN.xyz - objectNormal) * twTm;`,
  // after begin_vertex and the far shore's varyings (color_vertex has run by then)
  vert: () => !TILE_MORPH.on ? '' : `
  if (twTm > 0.0) {
    transformed.y += aTmH * twTm;
    #ifdef USE_COLOR
      vColor.rgb += (aTmC.rgb * aTmC.rgb - vColor.rgb) * twTm;
    #endif
    vTwShore += (aTmS.rgb * aTmS.rgb - vTwShore) * twTm;
    vTwShoreK += (vec2(aTmS.a, aTmN.w) - vTwShoreK) * twTm;
  }`,
};

const NAMES = ['aTmH', 'aTmN', 'aTmC', 'aTmS'];
let ZERO = null;
const pool = [];      // sets not in use
let made = 0;
const newAttrs = (nv) => ({
  aTmH: new THREE.BufferAttribute(new Float32Array(nv), 1), aTmN: new THREE.BufferAttribute(new Int16Array(nv * 4), 4, true),
  aTmC: new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true), aTmS: new THREE.BufferAttribute(new Uint8Array(nv * 4), 4, true) });

export const SET_BYTES_PER_VERTEX = 20;
export const morphStats = { get made() { return made; }, get free() { return pool.length + SETS - made; }, sets: SETS };

/** The pool as a set of tiles uses it. TN: cells along a tile, edge(k): the edge vertex above skirt vertex k, SKIRT_N of them. */
export function createTileMorph({ TN, SKIRT_N, edge }) {
  const TV = TN + 1, NV = TV * TV + SKIRT_N;
  ZERO ??= newAttrs(NV);
  const edgeOf = Uint16Array.from({ length: SKIRT_N }, (_, k) => edge(k));
  function setEase(it, e) { it.e = e; E[it.slot] = e; }
  function take4() {   // four sets, or null: none to spare now
    if (morphStats.free < 4) return null;
    const out = [];
    for (let k = 0; k < 4; k++) {
      let it = pool.pop();
      if (!it) {
        it = { slot: ++made, attrs: newAttrs(NV), e: 0, lift: 0 };
        for (const n of NAMES) it.attrs[n].setUsage(THREE.DynamicDrawUsage);
        const c = it.attrs.aTmC.array; for (let v = 0; v < NV; v++) c[v * 4 + 3] = it.slot;
      }
      setEase(it, 0); out.push(it);
    }
    return out;
  }
  function give(it) { setEase(it, 0); pool.push(it); }
  /** Point a geometry at a set's attributes (null: the shared zeros). */
  function attach(g, it) { const A = it ? it.attrs : ZERO; for (const n of NAMES) g.setAttribute(n, A[n]); }
  /** Before a geometry is disposed: three would free the shared buffers with it. */
  function detach(g) { for (const n of NAMES) g.deleteAttribute(n); }
  /**
   * The parent's drawn surface at every vertex of one of its children, into the set `it`. P, C: the two geometries' attributes
   * (position, normal, color, aShore); qx, qz: which quarter (0 or 1). About 0.3 ms: array reads only, the field is not asked.
   */
  function bake(it, P, C, qx, qz) {
    const pp = P.position.array, pn = P.normal.array, pc = P.color.array, ps = P.aShore.array, cp = C.position.array;
    const H = it.attrs.aTmH.array, N = it.attrs.aTmN.array, K = it.attrs.aTmC.array, S = it.attrs.aTmS.array, half = TN / 2;
    let lift = 0;
    for (let j = 0; j < TV; j++) for (let i = 0; i < TV; i++) {
      // the one or two parent vertices this one lies on or halfway between (cell centres lie on the cell's diagonal)
      const I = qx * half + (i >> 1), J = qz * half + (j >> 1), oi = i & 1, oj = j & 1;
      let a = J * TV + I, b = a + oi + oj * TV;
      if (oi & oj & (I + J)) { a = J * TV + I + 1; b = J * TV + TV + I; }
      const v = j * TV + i, v4 = v * 4, a3 = a * 3, b3 = b * 3;
      const h = (pp[a3 + 1] + pp[b3 + 1]) * 0.5 - cp[v * 3 + 1]; H[v] = h; if (-h > lift && !(oi | oj)) lift = -h;
      N[v4] = Math.round((pn[a3] + pn[b3]) * 16383.5); N[v4 + 1] = Math.round((pn[a3 + 1] + pn[b3 + 1]) * 16383.5); N[v4 + 2] = Math.round((pn[a3 + 2] + pn[b3 + 2]) * 16383.5);
      for (let q = 0; q < 3; q++) { const c = (pc[a3 + q] + pc[b3 + q]) * 0.5; K[v4 + q] = c >= 1 ? 255 : c > 0 ? Math.sqrt(c) * 255 + 0.5 : 0; }
      const a4 = a * 4, b4 = b * 4, sa = ps[a4 + 3], sb = ps[b4 + 3];
      if (sa | sb) {   // (aShore: square roots of a linear colour, then beach in 64 steps * 4 + surf 0..3)
        for (let q = 0; q < 3; q++) { const x = ps[a4 + q], y = ps[b4 + q]; S[v4 + q] = x === y ? x : Math.sqrt((x * x + y * y) * 0.5) + 0.5; }
        S[v4 + 3] = ((sa >> 2) + (sb >> 2)) * 127.5 / 63 + 0.5; N[v4 + 3] = Math.round(((sa & 3) + (sb & 3)) * 32767 / 6);
      } else { S[v4] = S[v4 + 1] = S[v4 + 2] = S[v4 + 3] = 0; N[v4 + 3] = 0; }
    }
    for (let k = 0, s = TV * TV; k < SKIRT_N; k++, s++) {   // the skirt hangs from its edge, its colour a tenth darker
      const v = edgeOf[k];
      H[s] = H[v];
      for (let q = 0; q < 4; q++) { N[s * 4 + q] = N[v * 4 + q]; S[s * 4 + q] = S[v * 4 + q]; }
      for (let q = 0; q < 3; q++) K[s * 4 + q] = K[v * 4 + q] * 0.948683;
    }
    it.lift = lift;   // m: how far the tile's shadow stand-in (every second vertex: exactly the parent's surface) rises above it: 0, or the ground changed in between
    for (const n of NAMES) it.attrs[n].needsUpdate = true;
  }
  return { take4, give, attach, detach, bake, setEase };
}
