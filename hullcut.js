// Tidewright: what lies on the sea or flies over it is cut out of a hull the way the sea itself is (ocean.js HULL, HULLX): your own boat's, below, in
// a cockpit or in an open boat, and those of the other boats near by, a friend's among them. The sea, its foam and the wakes do it themselves; everything
// else that is drawn at the waterline goes through here: rings, rain rings, foam patches, puddles of an oar, surf, slicks, lamp light on the water.
//   cutFlat(mat, at, when)   a ShaderMaterial lying on the water. at: GLSL, the point in the world, from what is in scope at the end of its vertex main();
//                            when: GLSL, true where the quad lies on the sea (left out: always). Cut pixel by pixel, up to 4 m over her sheer, as the sea is.
//   cutAir(mat, at, when)    drops, mist and sparks. at: the middle of one. Gone when that is inside her and below her sheer; over her deck it flies on.
//   cutMesh(mat)             a built-in material (MeshBasicMaterial and the like) lying on the water. After its own onBeforeCompile and cache key are set.
// No draw call and no texture of its own; the uniforms are the sea's, by reference. Your own hull is skipped while she is off (uHullZ.z 0), another
// boat's after one distance test. Used inside functions only: ocean.js imports spray.js, which imports this.
import { HULL, HULLX, HULL_GLSL } from './ocean.js';

const GLSL = () => /* glsl */`
  ${HULL_GLSL}
  bool twCut(vec3 w, float top) {
    if (uHullZ.z > 0.5) { vec3 b = twHullLocal(w); vec2 g = twHullGap(b); if (g.x < -0.015 && b.y < g.y + top) return true; }
    for (int k = 0; k < NHX; k++) {
      if (k >= uHullXN) break;
      vec4 C = uHullXC[k], Z = uHullXZ[k]; vec2 d = w.xz - C.xy; if (Z.z < 0.5 || dot(d, d) > C.z) continue;
      vec3 b = (uHullXInv[k] * vec4(w, 1.0)).xyz; vec2 g = twGapOf(b, twHullXSt(k, b.z), Z); if (g.x < -0.015 && b.y < g.y + top) return true;
    }
    return false;
  }
`;
const must = (ok, what) => { if (!ok) throw new Error('hullcut: ' + what); };
const head = (src, add) => { const i = src.search(/void\s+main\s*\(/); must(i >= 0, 'no main()'); return src.slice(0, i) + add + '\n' + src.slice(i); };
const first = (src, add) => { let n = 0; const o = src.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => { n++; return m + '\n' + add; }); must(n, 'no main()'); return o; };
const last = (src, add) => { const i = src.lastIndexOf('}'); must(i >= 0, 'no main()'); return src.slice(0, i) + add + '\n' + src.slice(i); };
const FLAT = 'if (vTwCut.w > 0.5 && twCut(vTwCut.xyz, HULL_TOP)) discard;';

export function cutFlat(mat, at, when = null) {
  Object.assign(mat.uniforms, HULL, HULLX);
  mat.vertexShader = last(head(mat.vertexShader, 'varying vec4 vTwCut;'), `vTwCut = vec4(${at}, ${when ? `(${when}) ? 1.0 : 0.0` : '1.0'});`);
  mat.fragmentShader = first(head(mat.fragmentShader, `varying vec4 vTwCut;\n${GLSL()}`), FLAT);
  mat.userData.hullCut = true; return mat;
}
export function cutAir(mat, at, when = null) {
  Object.assign(mat.uniforms, HULL, HULLX);
  mat.vertexShader = last(head(mat.vertexShader, GLSL()), `if (${when ? `(${when}) && ` : ''}twCut(${at}, 0.0)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; }`);
  mat.userData.hullCut = true; return mat;
}
export function cutMesh(mat) {
  const f = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function (sh, r) {
    f.call(this, sh, r); Object.assign(sh.uniforms, HULL, HULLX);
    sh.vertexShader = last(head(sh.vertexShader, 'varying vec4 vTwCut;'), `{ vec4 q = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q;
      #endif
      vTwCut = vec4((modelMatrix * q).xyz, 1.0); }`);
    sh.fragmentShader = first(head(sh.fragmentShader, `varying vec4 vTwCut;\n${GLSL()}`), FLAT);
  };
  mat.customProgramCacheKey = () => key + '|hullcut';
  mat.userData.hullCut = true; return mat;
}
