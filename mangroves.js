// Tidewright mangrove forests (Phase 4, agent U).
// Red mangroves standing on arching prop roots along every islet edge of the Tangle Isles, dense canopy, narrow winding
// canals with green tunnels you row through, juvenile fish sheltering among the roots (a nursery), fiddler crabs waving
// on the mudflats, black-mangrove snorkel roots, and two hidden pools: the Still Pool (something big feeds there) and the
// Grandmother Tree. Fireflies over the pools at night.
//
// Two halves:
//   dressForest(K, shp)            build-time generator used by islands/mangrove.js build (the island streams it in and
//                                  disposes it with the island). Instanced, chunked for culling, LOD for the roots.
//   createMangroves({ scene, world, boat, player, camera, state, rowing })   the runtime, once per page:
//     .update(dt, t, focus)        canopy cut-away toward the camera, the canal snag rule, pool discovery
//     .boatGround(x, z)            > -0.8 where prop roots stand (the boat's world chains it like discoveries.boatGround)
//     .collide(p, r)               pushes a diver out of the trunks (the lead chains it into world.reefCollide)
//     .canalAt(x, z)               null | { canal, along, off, tunnel } for a point on a canal
//     .tooWide(canal) / .narrowText(canal)   can the boat she is now (rowing.js tier) not enter it? / the sentence for the helm
//   Each canal has a half width (the stands' distance from the centre line, islands/mangrove.js CANALS) and, once the forest is built, a pinch: its
//   clear water at the tightest place (canalPinch). A boat that needs more room than that (BOATS[i].room) is stopped at the mouth (boatGround)
//   with the name of the canal and why; the others row it.
//     .stats                       counts and triangles of the loaded forest (tests)
import { frameBudget, shadowOnly, sunShadowHalf } from './lod.js';
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { Builder, tubeGeo, blobGeo, C, lerpC, mat as M4, coastPointsG } from './shore.js';
import { TAU, N, sm, clamp, mulberry } from './islands/common.js';
import { clumpField } from './veg-kit.js';
import { foliageMaterial, openSight, cluster, core } from './foliage.js';
import { ROW_TIERS } from './rowing.js';
import { JUNK_CANAL, onJunkTier } from './junk.js';
import { BRIG, onBrigTier } from './brig.js';   // the brigantine: wider than any canal
import { BARQUE, onBarqueTier } from './barque.js';   // the barque: wider still
import { KETCH } from './ketch.js';   // the expedition ketch's beam and canal room
import { OUTRIGGER, onOutriggerTier } from './outrigger.js';   // Phase 12 task 1.6: the reef outrigger, her float out to port
import { FJORDBOAT, onFjordTier } from './fjordboat.js';   // Phase 13 task 1.5: the fjord boat
import { touch } from './watertouch.js';   // splashes, rings, drips, sand: one look for all of them
// Upload only the used part of an instance buffer (three r160 update ranges); nothing when none is used.
const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

const V3 = THREE.Vector3;
// Live forests (one per loaded mangrove island): the runtime reads them for collisions, canals and pools.
export const REG = { forests: new Set() };
// The boats' beams in metres, as shipyard.js TIERS[i].beam (tests/row/canals.mjs checks they still agree).
// room: the clear water between the root zones (a canal's pinch, canalPinch) a boat needs to be rowed through without touching the roots: her beam, her
// oars or sweeps (swung fore and aft among the roots), and her length in the bends. Measured by tests/row/canals-node.mjs (the least pinch each boat
// rowed cleanly with a margin), so a boat is only let into a canal she has been seen to row.
export const BOATS = [{ name: 'sloop', beam: 2.47, room: 6.0 }, { name: 'cutter', beam: 3.01, room: 7.2 }, { name: 'schooner', beam: 3.51, room: 8.4 }, { name: 'classic three-master', beam: 3.84, room: 9.8 },
  // (the three-master's 9.0 m let her into Firefly Reach, 9.3 m, only by lifting every sweep clear of the roots: she could not row it)
  // the dinghy and the flats skiff row every canal cleanly (the narrowest is 6.5 m), so their rooms are their beam and oars, not a measured limit
  { name: 'dinghy', beam: 1.5, room: 4.4 }, { name: 'flats skiff', beam: 1.98, room: 5.2 }, { name: 'fishing smack', beam: 3.67, room: 9.6 },
  { name: 'pearl lugger', beam: 3.42, room: 9.4 },   // (she rowed Heron Run cleanly and stuck in a bend of Firefly Reach, 9.3 m)
  { name: 'catamaran', beam: 5.99, room: 12.5 }, KETCH.canal,   // (the catamaran is wider than any canal: she is stopped at every mouth)
  { name: 'racing yacht', beam: 2.69, room: 7.8 }];   // (her deep keel touched bottom 30 times in Eel Cut, under 7.8 m, so she is kept out of it; her room came down from 8.0 m with her beam, 2.88 to 2.69)
onJunkTier((t) => { BOATS[t] = JUNK_CANAL; });   // the junk-rigged trader: her room with her sweeps out is in junk.js
onBrigTier((t) => { BOATS[t] = BRIG.canal; });   // the brigantine (brig.js): stopped at every canal mouth
onBarqueTier((t) => { BOATS[t] = BARQUE.canal; });   // the four-masted barque (barque.js): stopped at every canal mouth
onOutriggerTier((t) => { BOATS[t] = OUTRIGGER.canal; });   // the reef outrigger (outrigger.js)
onFjordTier((t) => { BOATS[t] = FJORDBOAT.canal; });   // the fjord boat (fjordboat.js)

// ───────────────────────── materials ─────────────────────────
// Canopy: sways in the wind like shore.js's 'sway' material, and opens a dithered hole along the line from the boat (or
// the player) to the camera, so the forest never hides you. uMgA = focus point (w = 1 on), uMgB = camera.
const CUT = { a: { value: new THREE.Vector4(0, -999, 0, 0) }, b: { value: new THREE.Vector3() }, r: { value: 7.5 } };
const SWAY_VS = `#include <begin_vertex>
  #ifdef USE_INSTANCING
    float twPh = uTime * 1.3 + instanceMatrix[3].x * 0.35 + instanceMatrix[3].z * 0.3 + transformed.x * 0.2;
  #else
    float twPh = uTime * 1.3 + transformed.x * 0.35 + transformed.z * 0.3;
  #endif
  transformed.x += sin(twPh) * aSway * 0.8 + sin(twPh * 2.3) * aSway * 0.15;
  transformed.z += cos(twPh * 0.9) * aSway * 0.5;`;
const LOD_A = 80, LOD_B = 115;   // metres: the crowns' hand-over from many leaf cards (near) to few (far), a dithered cross-fade
const SKIRT = [36, 66];   // metres from the camera: the far roots' dark skirt opens between these (the near roots go at 46 m from the player, some 10 to 15 m ahead of the camera)
let MATS = null;
function mats() {
  if (MATS) return MATS;
  // Both canopy materials share the cut-away toward the camera and the dithered hand-over between the near crowns and the far ones (LOD_A to LOD_B metres)
  const cut = (sh, far) => {
    sh.uniforms.uMgA = CUT.a; sh.uniforms.uMgB = CUT.b; sh.uniforms.uMgR = CUT.r;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uMgA; uniform vec3 uMgB; uniform float uMgR;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        { float lodD = length(vTwWorld - cameraPosition), lodF = smoothstep(${LOD_A.toFixed(1)}, ${LOD_B.toFixed(1)}, lodD);
          float lodZ = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (${far ? 'lodZ >= lodF' : 'lodZ < lodF'}) discard; }
        if (uMgA.w > 0.5 && vTwWorld.y > uMgA.y + 1.6) {
          vec3 ab = uMgB - uMgA.xyz; float L = max(dot(ab, ab), 1e-4);
          float u = clamp(dot(vTwWorld - uMgA.xyz, ab) / L, 0.0, 1.0);
          float d = length(vTwWorld - (uMgA.xyz + ab * u));
          float keep = smoothstep(uMgR * 0.55, uMgR, d) + smoothstep(0.55, 0.9, u);
          float dz = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453);
          if (dz > keep * 1.05 + 0.08) discard;
        }`);
    // the solid heart of a leaf mass is what you see from under it: it carries the leaves' own drawing, and where it turns away from the eye it is
    // cut out along the leaves, so its edge is foliage and not a slab. From afar it is only dark.
    // Wood in the leaf material (limbs, leaning trunks) keeps the colour of bark: the instance tint is a green
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        ${far ? 'diffuseColor.rgb *= vLf.z > 1.5 ? 0.76 : 1.14;' : `if (vLf.z > 1.5) { float gz = abs(dot(normalize(vTwNormal), normalize(vTwWorld - cameraPosition)));
          vec2 q = (abs(vTwNormal.y) > 0.6 ? vTwWorld.xz : abs(vTwNormal.x) > abs(vTwNormal.z) ? vTwWorld.zy : vTwWorld.xy) * 0.62, f = fract(q);
          vec4 lt = textureGrad(uLeafTex, vec2(0.5 + 0.5 * f.x, 0.25 + 0.25 * f.y), dFdx(q) * vec2(0.5, 0.25), dFdy(q) * vec2(0.5, 0.25));
          if (lt.a < 0.45 && gz < 0.6) discard;
          diffuseColor.rgb *= mix(vec3(0.42), lt.rgb * 1.15, smoothstep(0.2, 0.6, lt.a)); }
        else if (vLf.z < 0.5) diffuseColor.rgb = dot(diffuseColor.rgb, vec3(0.4, 0.45, 0.15)) * vec3(1.32, 1.08, 0.8);`}`);
    // by day the leaves let light through: the underside of the wood glows a dull green instead of going black
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(0.62, 0.74, 0.30) * (1.0 - uNight) * (1.0 - clamp(vTwNormal.y * 0.5 + 0.5, 0.0, 1.0)) * (vLf.z > 0.5 ? ${far ? '0.3' : '0.8'} : 0.25);
        #include <opaque_fragment>`);
  };
  // near: leaf cards (foliage.js). Used by the lean trees, roofs and the Grandmother Tree, and by the crowns within LOD_B metres.
  const canopyF = foliageMaterial('mangrove-canopy', (sh) => cut(sh, false), [1.5, 6.5]), canopy = canopyF.mat;
  canopy.userData.depth = canopyF.depth;
  // far: the same leaf material on fewer, larger cards round three dark hearts (60 triangles a crown): the outline stays leaves, with sky between the
  // tiers, and nothing changes its shape in the hand-over (they were smooth blobs, and read as balls from a boat)
  const canopyFarF = foliageMaterial('mangrove-canopy-far', (sh) => cut(sh, true), [0, 0.01]), canopyFar = canopyFarF.mat;
  canopyFar.userData.depth = canopyFarF.depth;
  // bark: streaked and ringed, with pale lichen above the tide, and a little light off the mud and the water so the shaded side is not black
  const barkOf = (far) => { const m = makeToonMaterial({ vertexColors: true, key: far ? 'mangrove-bark-far' : 'mangrove-bark', ...(far ? { side: THREE.DoubleSide } : {}), onShader: (sh) => {
    // the far roots' skirt (aSway 1, see `lo`) stands folded round the trunk close to the eye and opens as the near roots leave off (NEAR_R): nothing pops
    if (far) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec4 mgO = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            mgO = instanceMatrix * mgO;
          #endif
          transformed.xz *= mix(1.0, mix(0.05, 1.0, smoothstep(${SKIRT[0].toFixed(1)}, ${SKIRT[1].toFixed(1)}, length((modelMatrix * mgO).xyz - cameraPosition))), aSway); }`);
    openSight(sh, [0.7, 2.0, 1]);   // the arching roots too
    sh.uniforms.uNight = SHARED.night;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 w = vTwWorld; float near = 1.0 - smoothstep(18.0, 60.0, length(w - cameraPosition));
          float st = sin(w.x * 27.0 + w.z * 23.0 + 1.7 * sin(w.y * 2.3 + w.x * 3.0)), rg = sin(w.y * 17.0 + 2.0 * sin(w.x * 5.0 - w.z * 4.0));
          float li = smoothstep(0.35, 0.85, sin(w.x * 2.9 + w.y * 1.3) * sin(w.z * 3.3 - w.y * 1.7) + 0.25 * st) * smoothstep(0.7, 1.8, w.y);
          diffuseColor.rgb *= 1.0 + near * (0.15 * st + 0.07 * rg);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.40, 0.29), li * 0.55); }`)
      .replace('#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * vec3(0.30, 0.29, 0.21) * (1.0 - uNight);
        #include <opaque_fragment>`);
  } }); m.customProgramCacheKey = () => (far ? 'mangrove-bark-far-1' : 'mangrove-bark-3'); return m; };
  const bark = barkOf(false), barkFar = barkOf(true);
  const crab = makeToonMaterial({ vertexColors: true, key: 'mangrove-crab' });
  const fish = makeToonMaterial({ vertexColors: true, key: 'mangrove-fish' });
  const fly = new THREE.ShaderMaterial({
    uniforms: { uTime: SHARED.time, uNight: SHARED.night, uSize: { value: 420 } },
    vertexShader: `attribute float aPh; uniform float uTime; uniform float uNight; uniform float uSize; varying float vA;
      void main() {
        vec3 p = position; float t = uTime * 0.35 + aPh * 6.283;
        p += vec3(sin(t * 1.3 + aPh * 9.0), sin(t * 0.9 + aPh * 3.0) * 0.5, cos(t * 1.1 + aPh * 5.0)) * 0.9;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float blink = smoothstep(0.6, 1.0, sin(uTime * (1.6 + aPh) + aPh * 40.0));
        vA = blink * smoothstep(0.25, 0.7, uNight);
        gl_PointSize = min(22.0, uSize * (0.6 + 0.4 * blink) / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying float vA; void main() { vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard;
        gl_FragColor = vec4(vec3(0.85, 1.0, 0.45), vA * (1.0 - d * 2.0)); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  MATS = { canopy, canopyFar, bark, barkFar, crab, fish, fly };
  return MATS;
}

// ───────────────────────── geometry (built once, shared) ─────────────────────────
const BARK = C('#5f5040'), BARK_L = C('#8c7a60'), MUD = C('#3b3529'), BARN = C('#a8a28c');
const LEAF0 = C('#2b5a33'), LEAF1 = C('#4f8a43'), LEAF2 = C('#79ad57');
const LEAF3 = C('#a9c85e'), LEAFD = C('#24491f');
const tc = new THREE.Color(), LEAFY = ['bushy', 'twig', 'bushy'];   // small leaves, many to a card: the broad rosettes read as single leaves a metre wide
/** Leaf colour for a card: dark below, lighter above, every card its own tone, a few sun-yellow ones (foliage.js cluster col). */
function leafCol(y0, h, hi = LEAF1) {
  return (p, t) => { lerpC(LEAF0, hi, (p.y - y0) / h * 0.85 + t * 0.4 - 0.15, tc); if (t > 0.9) tc.lerp(LEAF3, 0.35); return tc; };
}
/** One leaf mass: a dark solid core and leaf cards over it (foliage.js). rx, ry, rz in metres, centre cx, cy, cz; y0, h: the height band the colour runs over. */
function leafMass(bld, cx, cy, cz, rx, ry, rz, n, y0, h, swayY, swayK, hi, size = [1.1, 1.9], solid = true) {   // solid false: cards only, for what a camera sits under (tunnel roofs, leaning crowns)
  const sw = (v) => Math.max(0, v.y - swayY) * swayK;
  if (solid) core(bld, blobGeo(0, 0.25, bld.rng() * 40), M4(cx, cy + ry * 0.05, cz, 0, bld.rng() * 6, 0, rx * 0.8, ry * 0.8, rz * 0.8), (v) => lerpC(LEAF0, hi, (v.y - cy + ry * 0.6) / (1.5 * ry), tc), { jitter: 0.12, sway: sw });
  cluster(bld, { c: new V3(cx, cy, cz), rx, ry, rz, n, size, cells: LEAFY, col: leafCol(y0, h, hi), sway: sw, belly: 0.25, reach: solid ? 0.84 : 1 });   // (at full reach the outer cards, stretched tall with the crown, hung in the air beside it)
}
function barkCol(v) { // muddy below the waterline, a pale band of barnacles and oysters at it, bark above
  if (v.y < -0.25) return lerpC(MUD, BARK, (v.y + 1.4) / 1.2, tc);
  if (v.y < 0.3) return lerpC(BARN, BARK, Math.abs(v.y - 0.02) * 3.2, tc);
  return lerpC(BARK, BARK_L, (v.y - 0.3) / 4, tc);
}
// one prop root: from the trunk at height y0 out to radius R, arching up first, into the mud at y = -1.35
function rootCurve(a, R, y0, n = 5) {
  const pts = [], dx = Math.sin(a), dz = Math.cos(a);
  for (let j = 0; j <= n - 1; j++) {
    const s = j / (n - 1), r = R * Math.pow(s, 0.75) + 0.08;
    pts.push(new V3(dx * r, y0 + 0.55 * Math.sin(s * Math.PI * 0.85) * (1 - s * 0.4) - (y0 + 1.35) * s * s, dz * r));
  }
  return pts;
}
const ROOTS = (() => { // the same root plan for the near and the far roots (the far ones sit inside the near ones)
  const rng = mulberry(7101), out = [];
  for (let k = 0; k < 9; k++) out.push({ a: (k / 9) * TAU + (rng() - 0.5) * 0.5, R: 1.3 + rng() * 1.0, y0: 0.9 + rng() * 1.1 });
  return out;
})();
/** Round what is round: trunks, roots and the hearts of the leaf masses share their normals at a corner, so a six-sided trunk is lit as a cylinder. Leaf cards keep theirs. */
function rounded(g) {
  const p = g.attributes.position, n = g.attributes.normal, lf = g.attributes.aLf, at = new Map(), key = (i) => Math.round(p.getX(i) * 500) + ',' + Math.round(p.getY(i) * 500) + ',' + Math.round(p.getZ(i) * 500) + (lf ? ',' + lf.getZ(i) : '');
  for (let i = 0; i < p.count; i++) { if (lf && lf.getZ(i) === 1) continue; const k = key(i); let v = at.get(k); if (!v) at.set(k, v = new V3()); v.x += n.getX(i); v.y += n.getY(i); v.z += n.getZ(i); }
  for (let i = 0; i < p.count; i++) { if (lf && lf.getZ(i) === 1) continue; const v = at.get(key(i)); const l = v.length(); if (l > 1e-4) n.setXYZ(i, v.x / l, v.y / l, v.z / l); }
  return g;
}
/** The tiers of a crown: middle x, y, z; half sizes; leaf cards near and far; the light green of its top; has it a limb and a solid heart. Metres on a tree 4.7 m to the fork. */
const TIERS = [
  [0.95, 4.75, 0.45, 2.15, 0.85, 1.75, 19, 6, LEAF1, true], [-1.35, 5.35, -0.35, 1.7, 0.8, 1.5, 15, 4, LEAF2, true], [0.2, 6.55, -0.35, 1.4, 0.8, 1.3, 13, 4, LEAF2, true],
  [-0.35, 4.15, 1.95, 1.15, 0.55, 1.05, 7, 2, LEAF1, false], [1.55, 5.9, -1.35, 1.05, 0.55, 1.0, 7, 2, LEAF1, false],
];
const HEART = new THREE.OctahedronGeometry(1, 0);
let GEO = null;
function* geosG() {   // built once per session, a piece per step
  if (GEO) return GEO;
  // near: trunk and nine prop roots, aerial roots dropping from the low branches
  const hi = new Builder(5101);
  hi.add(tubeGeo([new V3(0.02, 0.74, 0), new V3(0.01, 0.84, 0), new V3(0, 1.3, 0.02), new V3(-0.06, 3.0, 0.06), new V3(0.02, 4.7, 0)], [0.05, 0.19, 0.22, 0.16, 0.1], 6, false), null, barkCol);
  for (const r of ROOTS) hi.add(tubeGeo(rootCurve(r.a, r.R, r.y0, 8), [0.1, 0.088, 0.078, 0.07, 0.063, 0.057, 0.053, 0.05], 5, false), null, barkCol);   // (seven pieces: five showed their knees)
  for (let k = 0; k < 4; k++) hi.add(tubeGeo(rootCurve(0.5 + k * 1.62, 1.75 + (k % 2) * 0.55, 2.15 + (k * 0.37) % 0.7, 8), [0.07, 0.064, 0.058, 0.053, 0.049, 0.046, 0.044, 0.042], 4, false), null, barkCol);   // stilt roots from higher up the trunk, thinner and wider than the first ring
  // far: what the water's edge shows from the sea is not single roots but a skirt of them, arch beside arch, with the dark under the tree behind.
  // Nine flat roots on the near ones' own lines, one wide stilt root, a ring of dark arches just inside them and a dark heart round the foot.
  // Skirt, heart and stilt root are marked (aSway 1): close to, the shader folds them away behind the near roots, and lets them out as those go.
  const lo = new Builder(5102), DARK = C('#0d0c08'), DARK_L = C('#2a2417'), out = { sway: () => 1 };
  lo.add(tubeGeo([new V3(0.02, 0.45, 0), new V3(0, 1.2, 0.02), new V3(0, 4.6, 0)], [0.03, 0.19, 0.1], 3, false), null, barkCol);
  const flat = (pts, w) => {   // a root as a strip that is as wide from the side as from the front
    const P = [], I = [], T = new V3(), N = new V3(); pts.forEach((p, i) => { T.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(); const h = Math.hypot(p.x, p.z) || 1, sx = p.z / h, sz = -p.x / h; N.set(sx, 0, sz).cross(T).normalize(); if (N.y < 0) N.negate(); const k = w[i] * 0.72; for (const q of [-1, 1]) P.push(p.x + q * k * (sx + N.x), p.y + q * k * N.y, p.z + q * k * (sz + N.z)); if (i) I.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
  };
  for (const r of ROOTS) lo.add(flat(rootCurve(r.a, r.R * 1.12, r.y0, 4), [0.085, 0.085, 0.08, 0.07]), null, barkCol);
  lo.add(flat(rootCurve(1.1, 2.3, 2.3, 4), [0.08, 0.07, 0.065, 0.06]), null, barkCol, out);
  { const n = ROOTS.length, P = [], I = [];
    ROOTS.forEach((r, i) => {   // from foot to foot: three triangles, the arch left open under them
      const q = ROOTS[(i + 1) % n], m = (r.a + q.a + (i === n - 1 ? TAU : 0)) / 2, R = (r.R + q.R) * 0.3, t = i * 3, u = ((i + 1) % n) * 3;
      P.push(Math.sin(r.a) * 0.34, 1.6, Math.cos(r.a) * 0.34, Math.sin(r.a) * r.R * 0.9, -1, Math.cos(r.a) * r.R * 0.9, Math.sin(m) * R, 0.86 + 0.13 * (i % 3), Math.cos(m) * R);
      I.push(t, t + 1, t + 2, t, t + 2, u, t + 2, u + 1, u);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); lo.add(g, null, (v) => lerpC(DARK, DARK_L, (v.y + 0.4) / 2, tc), out); }
  lo.add(new THREE.CylinderGeometry(0.3, 0.8, 2.2, 3, 1, true), M4(0, 0.1, 0), DARK, out);
  yield;
  yield;
  // the trunk of a tall tree above the common 4.7 m: one unit-high tube, stretched per tree to reach up to its crown
  const tx = new Builder(5111);
  tx.add(tubeGeo([new V3(0, 0, 0), new V3(0.04, 0.5, 0.03), new V3(0, 1.0, 0)], [0.15, 0.12, 0.1], 4, false), null, (v) => lerpC(BARK, BARK_L, 0.2 + v.y * 0.5, tc));
  // canopy: tiers (the instance colour shifts the green). A mangrove's crown is not a ball: flat leaf masses of different sizes stand at different
  // heights on spreading limbs, with sky between them, each light on top and dark below
  const crown = new Builder(5103), crownFar = new Builder(5110);   // near, and the same tiers with fewer and larger cards, for the far crowns
  for (const [x, y, z, rx, ry, rz, n, m, hi, heart] of TIERS) {
    if (heart) crown.add(tubeGeo([new V3(0, Math.min(3.5, y - 1.2), 0), new V3(x * 0.95, y - ry * 0.3, z * 0.95)], [0.12, 0.06], 3, false), null, BARK);   // a limb into each large mass
    const sway = (v) => Math.max(0, v.y - 4.3) * 0.03, tone = (p, t, o) => { const u = (p.y - y) / ry * 0.5 + 0.5; lerpC(LEAF0, hi, u * 0.85 + (y - 4) * 0.1 + t * 0.4 - 0.1, tc); if (t > 0.9) tc.lerp(LEAF3, 0.35); return tc.multiplyScalar(0.66 + 0.5 * sm(0.05, 0.75, u)); };
    if (heart) for (const [b, k, d] of [[crown, 0.74, 0], [crownFar, 0.7, 1]]) core(b, d ? HEART : blobGeo(0, 0.25, b.rng() * 40), M4(x, y - ry * 0.05, z, 0, b.rng() * 6, 0, rx * k, ry * k, rz * k), (v) => lerpC(LEAF0, hi, (v.y - y) / ry * 0.6 + 0.4, tc), { jitter: 0.12, sway });
    cluster(crown, { c: new V3(x, y, z), rx, ry, rz, n, size: [1.0, 1.75], cells: ['bushy'], col: tone, sway, belly: 0.3, reach: 0.9 });
    cluster(crownFar, { c: new V3(x, y, z), rx, ry, rz, n: m, size: [1.7, 2.6], cells: LEAFY, col: tone, sway, belly: 0.4, hole: 0.12, reach: 0.82, tilt: 1.1 });
  }
  // a tree leaning out over a canal: +z toward the far bank, its crown over the middle of the water about 11 m up
  const lean = new Builder(5104), lr = lean.rng;
  lean.add(tubeGeo([new V3(0, 0.4, 0), new V3(0, 3.2, 0.5), new V3(0, 6.6, 2.2), new V3(0, 9.4, 4.4), new V3(0, 10.6, 5.6)], [0.22, 0.19, 0.15, 0.11, 0.08], 5, false), null, barkCol);
  for (let k = 0; k < 9; k += 2) { const r = ROOTS[k]; lean.add(tubeGeo(rootCurve(r.a, r.R * 0.9, r.y0), [0.08, 0.07, 0.06, 0.05, 0.045], 3, false), null, barkCol); }
  lean.add(tubeGeo([new V3(0, 7.5, 2.8), new V3(0.3, 7.7, 3.3), new V3(0.32, 4.0, 3.4), new V3(0.34, -1.2, 3.5)], [0.05, 0.045, 0.035, 0.035], 3, false), null, barkCol);   // one drop root into the canal edge
  for (let i = 0; i < 4; i++) {
    const r = 1.8 + lr() * 0.6;
    leafMass(lean, (lr() - 0.5) * 2.4, 11.8 + lr() * 0.9, 5.0 + (lr() - 0.3) * 2.2, r * 1.3, r * 0.7, r * 1.2, 34, 10.8, 2.4, 11, 0.03, LEAF1, [1.1, 1.9], false);
  }
  yield;
  // roof puff: two flat leaf masses that close a tunnel over the middle of a canal
  const puff = new Builder(5105), pr = puff.rng;
  for (let i = 0; i < 2; i++) { const r = 2.1 + pr() * 0.5; leafMass(puff, (i - 0.5) * 2.2, pr() * 0.5, (pr() - 0.5) * 1.5, r * 1.3, r * 0.65, r * 1.2, 40, -1, 2.2, -1, 0.02, LEAF1, [1.1, 1.9], false); }
  // black-mangrove snorkel roots (pneumatophores) poking out of the mud
  const pneu = new Builder(5106), qr = pneu.rng, cone = new THREE.ConeGeometry(1, 1, 3, 1, true).translate(0, 0.5, 0);
  for (let i = 0; i < 10; i++) { const a = qr() * TAU, d = 0.2 + qr() * 1.3, h = 0.14 + qr() * 0.26; pneu.add(cone, M4(Math.sin(a) * d, -0.05, Math.cos(a) * d, (qr() - 0.5) * 0.3, 0, (qr() - 0.5) * 0.3, 0.022, h, 0.022), (v) => lerpC(C('#3c3328'), C('#77705c'), v.y * 3, tc)); }
  yield;
  // a young mangrove, knee to chest high: a stem with a few pairs of stiff leaves. And what the big ones drop: a scatter of yellow and brown leaves on the mud
  const sap = new Builder(5112), sr = sap.rng, leafG = (() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.16, 0.05, 0.5, 0, 0.02, 1, 0, 0, 0, 0, 0.02, 1, -0.16, 0.05, 0.5], 3)); return g; })();
  sap.add(tubeGeo([new V3(0, -0.1, 0), new V3(0.03, 0.62, 0.02)], [0.022, 0.012], 3, false), null, C('#6d5a3c'));
  for (let i = 0; i < 11; i++) { const y = 0.24 + i * 0.038, a = i * 2.4 + sr() * 0.5, l = 0.3 - i * 0.008; sap.add(leafG, M4(0, y, 0, -0.35 - i * 0.07, a, 0, l, l, l), lerpC(C('#4d8a3c'), C('#a6cb58'), i / 11 + sr() * 0.2, new THREE.Color()), { sway: (v) => v.y * 0.03 }); }
  const lit = new Builder(5113), tr = lit.rng, FALL = ['#c79a3a', '#8f5d2c', '#a87a34', '#6f4a28', '#d3b352'].map((c) => C(c));
  for (let i = 0; i < 9; i++) { const a = tr() * TAU, d = Math.sqrt(tr()) * 1.5, l = 0.15 + tr() * 0.1; lit.add(leafG, M4(Math.sin(a) * d, 0.015 + tr() * 0.015, Math.cos(a) * d, (tr() - 0.5) * 0.2, tr() * TAU, (tr() - 0.5) * 0.3, l * 1.5, l, l), FALL[(tr() * 5) | 0]); }
  yield;
  // fiddler crab (about 1.6 times life size so you can see them): carapace, legs and eye stalks; the big claw is its own mesh
  const crab = new Builder(5107), shell = C('#3f5f94'), shellHi = C('#7fa3c8'), leg = C('#c98a4a');
  crab.add(blobGeo(0, 0.08, 3), M4(0, 0.03, 0, 0, 0, 0, 0.05, 0.02, 0.036), (v) => lerpC(shell, shellHi, (v.y - 0.02) * 40, tc));
  for (let i = 0; i < 6; i++) { const sd = i < 3 ? 1 : -1, k = i % 3; crab.add(new THREE.BoxGeometry(1, 1, 1), M4(sd * 0.055, 0.016, (k - 1) * 0.022, 0, 0, sd * -0.5, 0.045, 0.006, 0.008), leg); }
  for (const sd of [-1, 1]) crab.add(new THREE.BoxGeometry(1, 1, 1), M4(sd * 0.014, 0.05, 0.03, 0, 0, 0, 0.006, 0.03, 0.006), C('#e8e0c0'));
  const claw = new Builder(5108);
  claw.add(new THREE.BoxGeometry(1, 1, 1), M4(0.035, 0, 0, 0, 0, 0, 0.07, 0.026, 0.024), (v) => lerpC(C('#f0b040'), C('#fff2d0'), (v.x) * 14, tc));
  claw.add(new THREE.BoxGeometry(1, 1, 1), M4(0.06, -0.016, 0, 0, 0, 0.25, 0.04, 0.008, 0.016), C('#fff2d0'));
  // juvenile fish (8 to 12 cm): a slim diamond body and a tail fin, nose along +z
  const fish = new Builder(5109);
  fish.add(new THREE.OctahedronGeometry(1, 0), M4(0, 0, 0.01, 0, 0, 0, 0.014, 0.022, 0.05), (v) => (v.y > 0.005 ? C('#8a9a8c') : C('#e4ece6')));
  fish.add(new THREE.ConeGeometry(1, 1, 3), M4(0, 0, -0.05, -Math.PI / 2, 0, 0, 0.004, 0.035, 0.022), C('#b8c4b8'));
  // the big shadow in the Still Pool: the same fish shape, 1.2 m long
  const hiG = rounded(hi.geometry()); yield; const loG = rounded(lo.geometry(true)), farG = rounded(crownFar.geometry(true)); yield; const crownG = rounded(crown.geometry(true)); yield; const leanG = rounded(lean.geometry(true)); yield;
  GEO = {
    hi: hiG, lo: loG, trunkX: rounded(tx.geometry()), crown: crownG, crownFar: farG, lean: leanG, sap: sap.geometry(true), lit: lit.geometry(), puff: puff.geometry(true),
    pneu: pneu.geometry(), crab: crab.geometry(), claw: claw.geometry(), fish: fish.geometry(),
  };
  for (const k in GEO) { const g = GEO[k]; g.userData.tris = (g.index ? g.index.count : g.attributes.position.count) / 3; }
  return GEO;
}

// The Grandmother Tree: one huge old mangrove, its roots a vaulted hall at the edge of her pool.
function grandmotherGeo(seed) {
  const b = new Builder(seed), rng = b.rng, crown = new Builder(seed + 1);
  b.add(tubeGeo([new V3(0, 1.0, 0), new V3(0.2, 4, 0.1), new V3(-0.2, 8, 0.2), new V3(0.1, 11.5, 0)], [1.0, 0.85, 0.65, 0.4], 9, false), null, barkCol);
  for (let k = 0; k < 22; k++) {
    const a = (k / 22) * TAU + (rng() - 0.5) * 0.2, R = 5 + rng() * 3.2, y0 = 3 + rng() * 3.5, pts = [], dx = Math.sin(a), dz = Math.cos(a);
    for (let j = 0; j <= 6; j++) { const s = j / 6, r = R * Math.pow(s, 0.7) + 0.5; pts.push(new V3(dx * r, y0 + 1.4 * Math.sin(s * Math.PI * 0.8) * (1 - s * 0.4) - (y0 + 2.0) * s * s, dz * r)); }
    b.add(tubeGeo(pts, [0.32, 0.28, 0.24, 0.2, 0.17, 0.15, 0.14], 5, false), null, barkCol);
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.3 + rng(), L = 5 + rng() * 2, y = 8 + rng() * 2.5, ex = Math.sin(a) * L, ez = Math.cos(a) * L;
    b.add(tubeGeo([new V3(0, y, 0), new V3(ex * 0.5, y + 1.5, ez * 0.5), new V3(ex, y + 2.2, ez)], [0.35, 0.25, 0.14], 5, false), null, barkCol);
    for (let d = 0; d < 3; d++) { const f = 0.45 + d * 0.22, x = ex * f + (rng() - 0.5), z = ez * f + (rng() - 0.5); b.add(tubeGeo([new V3(x, y + 1.0 + f, z), new V3(x, 3, z), new V3(x * 1.03, -1.8, z * 1.03)], [0.08, 0.07, 0.07], 3, false), null, barkCol); }
    for (let i = 0; i < 3; i++) { const r = 3 + rng() * 1.4; leafMass(crown, ex * (0.7 + rng() * 0.4), y + 2.5 + rng() * 2, ez * (0.7 + rng() * 0.4), r * 1.2, r * 0.7, r * 1.2, 34, y - 1, 5, y + 1.5, 0.02, LEAF2, [1.8, 3.0]); }
  }
  for (let i = 0; i < 4; i++) { const r = 3.4 + rng(); leafMass(crown, (rng() - 0.5) * 3, 13 + rng() * 2, (rng() - 0.5) * 3, r * 1.2, r * 0.75, r * 1.2, 40, 11, 6, 12, 0.02, LEAF2, [1.8, 3.0]); }
  return { wood: rounded(b.geometry()), crown: rounded(crown.geometry(true)) };
}

// ───────────────────────── instanced, chunked ─────────────────────────
const CHUNK = 96;   // metres: chunks let the camera and the sun's shadow map skip what they do not see
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new V3(), _s = new V3(), _c = new THREE.Color();
function matOf(it, out) { _e.set(it.tilt || 0, it.ry, it.tz || 0, 'YXZ'); _q.setFromEuler(_e); return out.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s * (it.sx || 1), it.s * (it.sy || 1), it.s * (it.sz || 1))); }
function chunked(group, geo, material, items, name, cast, chunk = CHUNK) {
  const cells = new Map();
  for (const it of items) { const k = Math.floor(it.x / chunk) * 4096 + Math.floor(it.z / chunk); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(it); }
  let tris = 0; const meshes = [];
  for (const l of cells.values()) {
    const im = new THREE.InstancedMesh(geo, material, l.length);
    for (let i = 0; i < l.length; i++) { im.setMatrixAt(i, matOf(l[i], _m)); im.setColorAt(i, l[i].c || _c.setRGB(1, 1, 1)); }
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); im.name = name;
    if (material.userData.depth) im.customDepthMaterial = material.userData.depth;   // leafy shadows (foliage.js)
    group.add(im); meshes.push(im); tris += geo.userData.tris * l.length;
  }
  return { meshes, tris };
}

/**
 * Crowns with a level of detail: many leaf cards (near, G.crown) and few large ones (far, G.crownFar), one pair of instanced meshes per chunk. The hand-over is
 * dithered per pixel in the shaders (LOD_A to LOD_B metres from the camera, no popping); lodUpdate() switches each mesh off when its whole chunk is
 * on the other side, so the cards cost nothing far away and the far crowns nothing near.
 */
function chunkedLod(group, G, MT, items, name, cast, sets) {
  const near = chunked(group, G.crown, MT.canopy, items, name, cast), far = chunked(group, G.crownFar, MT.canopyFar, items, name + '-far', cast);
  const tris = far.tris;   // what is drawn from afar; the near meshes cost more, but only within LOD_B of the camera
  for (let i = 0; i < near.meshes.length; i++) sets.push({ near: near.meshes[i], far: far.meshes[i], c: near.meshes[i].boundingSphere.center, r: near.meshes[i].boundingSphere.radius, n: near.meshes[i].count, M: near.meshes[i].instanceMatrix.array.slice(), C: near.meshes[i].instanceColor.array.slice(), x: 1e9, y: 0, z: 0, full: true });
  return { tris };
}
const _lp = new V3();
function lodUpdate(sets, cam) {
  for (const e of sets) {
    const d = _lp.copy(e.c).sub(cam).length();
    e.near.visible = d - e.r < LOD_B; e.far.visible = d + e.r > LOD_A;
    // a chunk that lies across the hand-over draws only the crowns that show in each: the shader would throw every other one away pixel by pixel
    if (!e.near.visible || !e.far.visible) { if (!e.full && (e.near.visible || e.far.visible)) repack(e, cam, true); continue; }
    if ((e.x - cam.x) ** 2 + (e.y - cam.y) ** 2 + (e.z - cam.z) ** 2 > PACK * PACK) repack(e, cam, false);
  }
}
const PACK = 5, CROWN_R = 7;   // m: the camera moves this far between two packings; the furthest a crown reaches from its foot, sideways
function repack(e, cam, all) {
  const A = LOD_A - PACK - CROWN_R, B = LOD_B + PACK + CROWN_R; let a = 0, b = 0;
  for (let i = 0; i < e.n; i++) {
    const q = i * 16, d = Math.hypot(e.M[q + 12] - cam.x, e.M[q + 13] + 6 - cam.y, e.M[q + 14] - cam.z);
    if (all || d < B) put(e.near, a++, e, i); if (all || d > A) put(e.far, b++, e, i);
  }
  for (const [m, n] of [[e.near, a], [e.far, b]]) { m.count = n; upTo(m.instanceMatrix, n); upTo(m.instanceColor, n); if (!n) m.visible = false; }
  e.x = cam.x; e.y = cam.y; e.z = cam.z; e.full = all;
}
function put(m, k, e, i) { const M = m.instanceMatrix.array, C = m.instanceColor.array, q = i * 16, d = k * 16; for (let j = 0; j < 16; j++) M[d + j] = e.M[q + j]; C[k * 3] = e.C[i * 3]; C[k * 3 + 1] = e.C[i * 3 + 1]; C[k * 3 + 2] = e.C[i * 3 + 2]; }

/** Small things in one instanced mesh that holds only those within R metres of the focus: update(f) refills it when the focus has moved. */
function nearSet(group, geo, mat, items, name, R) {
  const n = Math.max(1, items.length), im = new THREE.InstancedMesh(geo, mat, n), M = new Float32Array(n * 16); im.name = name; im.count = 0; im.visible = false; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; group.add(im);
  items.forEach((it, i) => matOf(it, _m).toArray(M, i * 16)); let lx = 1e9, lz = 1e9;
  return { im, n: items.length, update(f) {
    if ((f.x - lx) ** 2 + (f.z - lz) ** 2 < 64) return; lx = f.x; lz = f.z; let k = 0; const A = im.instanceMatrix.array;
    for (let i = 0; i < items.length; i++) { const q = i * 16; if ((M[q + 12] - lx) ** 2 + (M[q + 14] - lz) ** 2 < R * R) { for (let j = 0, d = k * 16; j < 16; j++) A[d + j] = M[q + j]; k++; } }
    im.count = k; im.visible = k > 0; upTo(im.instanceMatrix, k);
  } };
}
/**
 * The crowns' shadows: two sets drawn in the sun's shadow pass alone (lod.js shadowOnly), leaf cards within SHADE_NEAR of the focus, where the
 * dappling shows, and the far crowns for the rest of the shadow map. Whole chunks of leaf cards cast before: up to 280 k triangles for the same shade.
 */
const SHADE_NEAR = 34, _u = new V3(), _w = new V3(), UP = new V3(0, 1, 0);
function shadeOf(group, G, MT, items) {
  const n = Math.max(1, items.length), M = new Float32Array(n * 16), sets = [[G.crown, MT.canopy, 'near'], [G.crownFar, MT.canopyFar, 'far']].map(([geo, mat, k]) => {
    const m = shadowOnly(geo, mat); m.name = 'shadow-mangrove-crown-' + k; m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16); m.count = 0; m.visible = false; m.live = 0;
    m.onAfterRender = () => { m.count = m.live; }; if (mat.userData.depth) m.customDepthMaterial = mat.userData.depth; group.add(m); return m; });
  items.forEach((it, i) => matOf(it, _m).toArray(M, i * 16));
  let lx = 1e9, lz = 1e9, sx = 0, sy = 0, sz = 0;
  return { sets, update(f) {
    const D = SHARED.sunDir.value; if ((f.x - lx) ** 2 + (f.z - lz) ** 2 < 36 && D.x * sx + D.y * sy + D.z * sz > 0.9998) return;
    lx = f.x; lz = f.z; sx = D.x; sy = D.y; sz = D.z; const half = sunShadowHalf(group) + 16 + 8;
    _u.crossVectors(UP, D); if (_u.lengthSq() < 1e-8) _u.set(1, 0, 0); _u.normalize(); _w.crossVectors(D, _u);
    let a = 0, b = 0; const A = sets[0].instanceMatrix.array, B = sets[1].instanceMatrix.array;
    for (let i = 0; i < items.length; i++) {
      const q = i * 16, rx = M[q + 12] - lx, rz = M[q + 14] - lz, u = rx * _u.x + rz * _u.z; if (u > half || u < -half) continue;
      const v = rx * _w.x + (M[q + 13] + 5) * _w.y + rz * _w.z; if (v > half || v < -half) continue;
      if (rx * rx + rz * rz < SHADE_NEAR * SHADE_NEAR) { for (let j = 0, d = a++ * 16; j < 16; j++) A[d + j] = M[q + j]; } else for (let j = 0, d = b++ * 16; j < 16; j++) B[d + j] = M[q + j];
    }
    sets.forEach((m, k) => { m.live = m.count = k ? b : a; m.visible = m.live > 0; upTo(m.instanceMatrix, m.live); });
  } };
}

// ───────────────────────── how wide is a canal ─────────────────────────
/**
 * The clear water of a canal at its tightest, in metres: every metre along the centre line, the distance to the nearest root zone (0.8 of a
 * stand's prop-root reach, the circle boatGround uses) on each side, added up; the least of them. grid and cell: the stands by 8 m cell.
 */
export function canalPinch(Cn, grid, cell) {
  const P = Cn.pts; let minW = 1e9;
  for (let q = 4; q < Cn.len - 4; q += 1) {
    let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < q) i++;
    const u = (q - Cn.cum[i]) / Math.max(1e-6, Cn.cum[i + 1] - Cn.cum[i]), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u;
    let tx = P[i + 1][0] - P[i][0], tz = P[i + 1][1] - P[i][1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    let gl = 1e9, gr = 1e9;
    const i0 = Math.floor((x - 20) / cell), i1 = Math.floor((x + 20) / cell), j0 = Math.floor((z - 20) / cell), j1 = Math.floor((z + 20) / cell);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      const l = grid.get(a * 65536 + b); if (!l) continue;
      for (const st of l) {
        const dx = st.x - x, dz = st.z - z, al = dx * tx + dz * tz, lat = dx * tz - dz * tx; if (Math.abs(al) > 5) continue;
        const g = Math.hypot(al, lat) - 0.8 * st.root; if (lat >= 0) gl = Math.min(gl, g); else gr = Math.min(gr, g);
      }
    }
    if (gl + gr < minW) minW = gl + gr;
  }
  return minW;
}

// ───────────────────────── build: the forest of one island ─────────────────────────
/**
 * Dress a mangrove island: K from shore.beginIsland, shp from islands/mangrove.js shape() (canals, pools, chanDist).
 * Places the stands, builds the instanced meshes into K.group, registers the forest for collisions and pushes the
 * animation updater (crabs, fish, the Still Pool) into K.updaters. A generator: it yields between chunks of work.
 */
export function* dressForest(K, shp) {
  const G = yield* geosG(), MT = mats(), H = K.H, rng = mulberry(K.I.seed * 4243 + 11), pace = K.pace, group = K.group;
  const stands = [], leans = [], puffs = [], pneus = [], crabs = [], shoals = [];
  const grid = new Map(), GC = 4;
  const gk = (x, z) => Math.floor(x / GC) * 65536 + Math.floor(z / GC);
  function free(x, z, d) {
    const i0 = Math.floor((x - d) / GC), i1 = Math.floor((x + d) / GC), j0 = Math.floor((z - d) / GC), j1 = Math.floor((z + d) / GC);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = grid.get(i * 65536 + j); if (l) for (const s of l) if ((s.x - x) ** 2 + (s.z - z) ** 2 < d * d) return false; }
    return true;
  }
  function addStand(x, z, h, o = {}) {
    const s = o.s ?? 0.8 + rng() * 0.45, st = { x, z, y: Math.max(0.05, h + 0.35), h, s, ry: rng() * TAU, root: 2.1 * s, lean: !!o.lean, inner: !!o.inner, c: _c.setHSL(0.27 + rng() * 0.07, 0.35 + rng() * 0.2, 0.42 + rng() * 0.16).clone() };
    stands.push(st); const k = gk(x, z); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(st);
    if (h > -0.6) K.obstacles.push({ x, z, r: 0.45 * s, root: 1.7 * s });   // root: how far its roots stand out (homestead.js builds clear of them)
    return st;
  }
  const wet = (h) => h > -0.75 && h < 1.5;
  const inPool = (x, z) => shp.poolDist(x, z) < 2.5;

  // 1. canal banks: a wall of roots on both sides, trees leaning in over the tunnels, a roof of leaves along the middle
  for (let ci = 0; ci < shp.canals.length; ci++) {
    const Cn = shp.canals[ci], P = Cn.pts;
    for (let s = 2; s < Cn.len - 2; s += 3.3) {
      if (pace.due()) { yield; pace.resume(); }
      let i = 0; while (i < P.length - 2 && Cn.cum[i + 1] < s) i++;
      const u = (s - Cn.cum[i]) / Math.max(1e-6, Cn.cum[i + 1] - Cn.cum[i]), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, z = P[i][1] + (P[i + 1][1] - P[i][1]) * u;
      let tx = P[i + 1][0] - P[i][0], tz = P[i + 1][1] - P[i][1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const f = s / Cn.len, tun = Cn.tun.some(([a, b]) => f >= a && f <= b);
      for (const side of [-1, 1]) {
        const off = Cn.half + rng() * 1.5, px = x - tz * side * off, pz = z + tx * side * off, h = H(px, pz);
        if (h == null || !wet(h) || inPool(px, pz) || shp.canalGap(px, pz) < -0.6 || shp.chanDist(px, pz) < 9 || !free(px, pz, 2.9)) continue;
        if (tun && rng() < 0.55) {
          const st = addStand(px, pz, h, { lean: true, s: 0.9 + rng() * 0.2 });
          leans.push({ x: px, y: st.y - 0.2, z: pz, ry: Math.atan2(tz * side, -tx * side), s: 1, sx: st.s, sy: 0.95 + rng() * 0.12, sz: off / 5.6, c: st.c });
        } else addStand(px, pz, h);
      }
      if (tun && (Math.round(s / 3.3) & 1) === 0) {
        const j = (rng() - 0.5) * 2.4;
        puffs.push({ x: x - tz * j, y: 12.4 + rng() * 1.2, z: z + tx * j, ry: rng() * TAU, s: 0.85 + rng() * 0.35, c: _c.setHSL(0.27 + rng() * 0.06, 0.4, 0.45 + rng() * 0.1).clone() });
      }
    }
  }
  yield 'canals';
  // 2. pool rims: a closed ring of old trees, the sky open over the water
  for (const Pl of shp.pools) {
    for (let a = 0; a < TAU; a += 3.4 / (Pl.r + 5)) {
      const off = Pl.r + 4 + rng() * 2.5, px = Pl.x + Math.sin(a) * off, pz = Pl.z + Math.cos(a) * off, h = H(px, pz);
      if (h == null || !wet(h) || shp.canalGap(px, pz) < -0.4 || !free(px, pz, 2.8)) continue;
      addStand(px, pz, h, { s: 1.05 + rng() * 0.3 });
    }
  }
  // 3. the fringe along every islet edge (the open channels keep their width), one or two rows deep
  const pts = yield* coastPointsG(K.lines, H, 3.4, 4, pace);
  for (let i = 0; i < pts.length; i += 4) {
    if (pace.due()) { yield; pace.resume(); }
    const x = pts[i], z = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3];
    for (let k = 0; k < 3; k++) {
      if (k === 2 && rng() < 0.5) continue;
      const off = -1.2 + k * 3.2 + rng() * 1.6, px = x + nx * off + (rng() - 0.5) * 1.6 * nz, pz = z + nz * off - (rng() - 0.5) * 1.6 * nx, h = H(px, pz);
      if (h == null || !wet(h) || shp.chanDist(px, pz) < 11 || shp.canalGap(px, pz) < -0.6 || inPool(px, pz) || !free(px, pz, 3.0)) continue;
      addStand(px, pz, h);
    }
  }
  yield 'fringe';
  // 4. the islet interiors: a closed canopy, more open in the middle
  const I = K.I;
  for (let n = 0, tries = 0; n < 700 && tries < 16000; tries++) {
    if ((tries & 31) === 0 && pace.due()) { yield; pace.resume(); }
    const x = I.x + (rng() - 0.5) * 680, z = I.z + (rng() - 0.5) * 680, h = H(x, z);
    if (h == null || h < 0.3 || shp.canalGap(x, z) < 0.6 || shp.chanDist(x, z) < 11 || inPool(x, z) || !free(x, z, 5.2)) continue;
    addStand(x, z, h, { s: 0.95 + rng() * 0.5, inner: true }); n++;
  }
  yield 'interior';
  // 5. snorkel roots on the mud, fiddler crabs where the mud is just above the water, juvenile fish among roots in water
  for (const st of stands) {
    if (st.h > -0.5 && st.h < 0.9 && rng() < 0.2) pneus.push({ x: st.x + (rng() - 0.5) * 3, y: st.h, z: st.z + (rng() - 0.5) * 3, ry: rng() * TAU, s: 0.8 + rng() * 0.6 });
    if (st.h < -0.25 && !st.lean && rng() < 0.3) shoals.push({ x: st.x, z: st.z, y: Math.min(-0.35, st.h + 0.55), r: 1.2 + rng() * 0.8, n: 8 + ((rng() * 8) | 0), kind: (rng() * 3) | 0, fx: 0, fz: 0 });
  }
  for (let i = 0; i < pts.length; i += 4) {
    if (rng() < 0.45) continue;
    const x = pts[i], z = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3];
    for (let k = 0; k < 2; k++) {
      const off = 1 + rng() * 6, px = x + nx * off + (rng() - 0.5) * 2 * nz, pz = z + nz * off - (rng() - 0.5) * 2 * nx, h = H(px, pz);
      if (h == null || h < 0.3 || h > 0.95 || shp.chanDist(px, pz) < 8) continue;
      crabs.push({ x: px, y: h, z: pz, ry: rng() * TAU, ph: rng() * 10, k: rng() });
    }
  }
  for (const Pl of shp.pools) for (let k = 0; k < 5; k++) { const a = rng() * TAU, d = rng() * Pl.r * 0.7; shoals.push({ x: Pl.x + Math.sin(a) * d, z: Pl.z + Math.cos(a) * d, y: -0.9, r: 1.8, n: 14, kind: k % 3, fx: 0, fz: 0 }); }
  yield 'life';
  // clearings other modules keep open in the forest (CLEARINGS: cliffdive.js's Root Bridge); taken out after the placing, so the rest stands as before
  const cleared = (q) => CLEARINGS.some((c) => { const ax = c.bx - c.ax, az = c.bz - c.az, t = Math.max(0, Math.min(1, ((q.x - c.ax) * ax + (q.z - c.az) * az) / (ax * ax + az * az || 1))); return (q.x - c.ax - ax * t) ** 2 + (q.z - c.az - az * t) ** 2 < c.r * c.r; });
  if (CLEARINGS.length) for (const L of [stands, leans, puffs, pneus, crabs, shoals]) for (let i = L.length - 1; i >= 0; i--) if (cleared(L[i])) L.splice(i, 1);

  // ── meshes ──
  // Canopy variety (stands, roots and collisions are not touched: only what is drawn on top). Inland, the crowns stand taller in patches (a noise
  // field, so the forest rolls), a few trees stand out above it (emergents, with their own longer trunk) and a few are gaps with a sapling crown;
  // along the water the crowns are lower. Each has its own width, squash and shade, some pale new growth.
  const ck = mulberry(K.I.seed * 77 + 5), trunkx = [];
  const deep = (st) => { let n = 0; for (let i = 0; i < 8; i++) { const a = i * 0.785, h = H(st.x + Math.sin(a) * 13, st.z + Math.cos(a) * 13); if (h != null && h > 0.1) n++; } return n / 8 - 0.45; };   // how far inside the land a tree stands
  const lowNear = (st) => Math.min(1, ...CLEARINGS.map((c) => sm(12, 34, Math.hypot(st.x - (c.ax + c.bx) / 2, st.z - (c.az + c.bz) / 2))));   // (the hides, the nest and the dive keep the trees they were set among)
  const crowns = stands.filter((s) => !s.lean && !s.big).map((st) => {
    const r = ck(), cf = clumpField(st.x, st.z, 3, 70), q = ck(), q2 = ck(), q3 = ck();
    let ky, em = false;
    if (st.inner) { ky = 0.92 + 0.7 * cf + 0.3 * sm(0.3, 1.3, st.h) + 0.24 * (q - 0.5); if (r < 0.07) { ky = 1.75 + q2 * 0.6; em = true; } else if (r > 0.94) ky = 0.55; }
    else { ky = 0.62 + 0.36 * q + 0.22 * cf; if (r < 0.04) { ky = 1.45 + 0.4 * q2; em = true; } }
    // the wood climbs from the water's edge to the middle of an islet, more in some places than in others: from a boat it has hills and a skyline
    if (!em && ky > 0.6) ky += (0.25 + 0.95 * cf) * sm(0.15, 1.0, st.h) * sm(0.05, 0.45, deep(st)) * lowNear(st);
    const wide = (em ? 1.0 : (0.85 + 0.5 * q2) * (1 + 0.22 * Math.max(0, ky - 1))) * (ky < 0.7 ? 1.15 : 1), sx = wide * (0.9 + 0.2 * q3), sz = wide * (1.1 - 0.2 * q3);
    const young = q3 > 0.86, c = _c.setHSL(young ? 0.19 + 0.03 * q : 0.25 + 0.1 * (q2 - 0.3) + 0.02 * q, young ? 0.5 : 0.35 + 0.25 * q3, young ? 0.62 : 0.42 + 0.2 * q).clone();
    // a tall tree is a crown carried high, not a tall crown (stretched from the foot, the high ones were balls): half of its height goes into the lift.
    // It leans a little, each its own way, about the fork of its trunk (3.8 m on the common tree)
    const sy = 0.5 + 0.5 * ky, lean = 0.05 + 0.15 * q2, up = (ky - sy) * 5.1 * st.s, a = (st.x * 0.73 + st.z * 0.41) % TAU, reach = 3.8 * sy * st.s * Math.sin(lean) - (em ? 0.05 * up : 0);
    if (ky > 1.12) trunkx.push({ x: st.x, y: st.y + 4.5 * st.s, z: st.z, ry: a, tilt: em ? 0.05 : 0, s: st.s, sy: 5.1 * ky - 4.4 });
    return { x: st.x - Math.sin(a) * reach, y: st.y + up, z: st.z - Math.cos(a) * reach, ry: a, tilt: lean, s: st.s, sx, sy, sz, c, inner: st.inner };
  });
  const rootsAll = stands.filter((s) => !s.lean).map((s) => ({ x: s.x, y: s.y, z: s.z, ry: s.ry, s: s.s, h: s.h }));
  const rootsShore = rootsAll.filter((r) => r.h < 0.6);   // far roots only where the water shows them; inland ones only near
  let tris = 0;
  // (their shadows are cast by stand-ins, shadeOf: leaf cards close by, far crowns further off, only what the sun's shadow map holds)
  // crowns at the water's edge cast shadows on it; inland ones would only shade other leaves, so they do not
  const lodSets = [];
  tris += chunkedLod(group, G, MT, crowns.filter((c) => !c.inner), 'mangrove-crown', false, lodSets).tris;
  tris += chunkedLod(group, G, MT, crowns.filter((c) => c.inner), 'mangrove-crown-inland', false, lodSets).tris;
  const shade = shadeOf(group, G, MT, crowns.filter((c) => !c.inner));
  if (pace.due()) { yield; pace.resume(); }
  tris += chunked(group, G.lo, MT.barkFar, rootsShore, 'mangrove-roots-far', false).tris;
  if (trunkx.length) tris += chunked(group, G.trunkX, MT.bark, trunkx, 'mangrove-trunkx', false, 220).tris;
  if (pace.due()) { yield; pace.resume(); }
  if (leans.length) tris += chunked(group, G.lean, MT.canopy, leans, 'mangrove-lean', true).tris;
  if (puffs.length) tris += chunked(group, G.puff, MT.canopy, puffs, 'mangrove-roof', true).tris;
  // the floor of the wood: snorkel roots in beds, seedlings, fallen leaves. All of it is small, so it is only drawn round the focus (nearSet), one mesh a kind
  const fk = mulberry(K.I.seed * 911 + 7), saps = [], litter = [];
  for (const st of stands) {
    if (st.big) continue; const around = (r) => { const a = fk() * TAU, d = r * Math.sqrt(fk()), x = st.x + Math.sin(a) * d, z = st.z + Math.cos(a) * d; return [x, z, H(x, z) ?? -9]; };
    if (st.h > -0.3 && st.h < 1.1) for (let k = 0; k < 3; k++) if (fk() < 0.45) { const [x, z, h] = around(4); if (h > -0.35 && h < 1) pneus.push({ x, y: h, z, ry: fk() * TAU, s: 0.8 + fk() * 0.7 }); }
    if (st.h > 0.15) for (let k = 0; k < 2; k++) { const [x, z, h] = around(2.8); if (h > 0.35) litter.push({ x, y: h + 0.02, z, ry: fk() * TAU, s: 0.8 + fk() * 0.5 }); }
    if (fk() < 0.42) { const [x, z, h] = around(4.5); if (h > 0.1 && shp.canalGap(x, z) > 0.5 && !(shp.canalDist(x, z) < 4)) saps.push({ x, y: h, z, ry: fk() * TAU, s: 0.7 + fk() * fk() * 1.6 }); }
  }
  yield; const floor = [nearSet(group, G.pneu, MT.bark, pneus, 'mangrove-snorkels', 62), nearSet(group, G.sap, MT.canopy, saps, 'mangrove-seedlings', 58), nearSet(group, G.lit, MT.bark, litter, 'mangrove-litter', 40)];
  if (pace.due()) { yield; pace.resume(); }
  // near roots: one instanced mesh holding the stands within NEAR_R of the focus, refilled as the focus moves
  // past that the far roots take over; inland, where none stand, a second set of the same cheap ones carries on to MID_R
  const NEAR_R = 46, MID_R = 90, midM = new THREE.InstancedMesh(G.lo, MT.barkFar, Math.max(1, rootsAll.length)), hiM = new THREE.InstancedMesh(G.hi, MT.bark, Math.max(1, rootsAll.length));
  hiM.name = 'mangrove-roots-near'; hiM.castShadow = false; hiM.receiveShadow = true; hiM.count = 0; hiM.visible = false; hiM.frustumCulled = false; group.add(hiM);
  midM.name = 'mangrove-roots-mid'; midM.castShadow = false; midM.receiveShadow = true; midM.count = 0; midM.visible = false; midM.frustumCulled = false; group.add(midM);
  const hiMats = new Float32Array(rootsAll.length * 16);
  rootsAll.forEach((r, i) => matOf(r, _m).toArray(hiMats, i * 16));
  const hiState = { x: 1e9, z: 1e9 };
  // the Grandmother Tree and her pool's guardian, the Still Pool's big fish
  const pools = shp.pools.map((p) => ({ ...p }));
  const gm = pools.find((p) => p.id === 'grandmother');
  if (gm) {
    yield;
    const gg = grandmotherGeo(K.I.seed * 13 + 5);
    yield;
    const ax = gm.x, az = gm.z - gm.r + 1.5, gy = Math.max(0.05, (H(ax, az) ?? 0) + 0.5);
    const w = new THREE.Mesh(gg.wood, MT.bark), c = new THREE.Mesh(gg.crown, MT.canopy); c.customDepthMaterial = MT.canopy.userData.depth;
    for (const m of [w, c]) { m.position.set(ax, gy, az); m.castShadow = true; m.receiveShadow = true; group.add(m); }
    w.name = 'mangrove-grandmother'; c.name = 'mangrove-grandmother-crown';
    tris += gg.wood.index ? gg.wood.index.count / 3 : gg.wood.attributes.position.count / 3;
    tris += gg.crown.attributes.position.count / 3;
    const st = { x: ax, z: az, y: gy, h: 0, s: 1, ry: 0, root: 7.5, trunk: 1.1, big: true };
    stands.push(st); K.obstacles.push({ x: ax, z: az, r: 1.2 });
    gm.tree = { x: ax, z: az };
    K.landmarks.push({ name: 'The Grandmother Tree', x: ax, y: 12, z: az });
  }
  const still = pools.find((p) => p.id === 'still-pool');
  let big = null;
  if (still) {
    big = new THREE.Mesh(G.fish, makeToonMaterial({ vertexColors: true, color: '#3c3a2e', key: 'mangrove-still-fish' })); big.scale.setScalar(13); big.name = 'mangrove-still-fish'; group.add(big);
    K.landmarks.push({ name: 'The Still Pool', x: still.x, y: 0, z: still.z });
  }
  // fireflies over the pools (at night)
  const flyPos = [], flyPh = [];
  for (const Pl of pools) for (let i = 0; i < 70; i++) { const a = rng() * TAU, d = Math.sqrt(rng()) * (Pl.r + 5); flyPos.push(Pl.x + Math.sin(a) * d, 0.6 + rng() * 4, Pl.z + Math.cos(a) * d); flyPh.push(rng()); }
  for (const Cn of shp.canals) if (Cn.id === 'lantern') for (let s = 4; s < Cn.len - 4; s += 1.1) {   // and all along Firefly Reach, in the roots of both banks
    let i = 0; while (i < Cn.pts.length - 2 && Cn.cum[i + 1] < s) i++; const P = Cn.pts[i], Q = Cn.pts[i + 1], l = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1, o = (ck() < 0.5 ? -1 : 1) * Cn.half * (0.35 + 0.85 * ck());
    flyPos.push(P[0] - (Q[1] - P[1]) / l * o, 0.5 + 4.5 * ck() * ck(), P[1] + (Q[0] - P[0]) / l * o); flyPh.push(ck());
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(flyPos, 3)); fg.setAttribute('aPh', new THREE.Float32BufferAttribute(flyPh, 1));
  const flies = new THREE.Points(fg, MT.fly); flies.name = 'mangrove-fireflies'; flies.frustumCulled = false; flies.visible = false; group.add(flies);
  K.disposers.push(() => fg.dispose());
  // crabs and fish: pools of instances handed to whatever is near the focus
  const CRAB_MAX = 160, FISH_MAX = 360;
  const crabM = new THREE.InstancedMesh(G.crab, MT.crab, CRAB_MAX), clawM = new THREE.InstancedMesh(G.claw, MT.crab, CRAB_MAX), fishM = new THREE.InstancedMesh(G.fish, MT.fish, FISH_MAX);
  for (const m of [crabM, clawM, fishM]) { m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; group.add(m); }
  crabM.name = 'mangrove-crabs'; clawM.name = 'mangrove-claws'; fishM.name = 'mangrove-nursery';
  const FISH_COL = [C('#d8e2e4'), C('#e2cf7a'), C('#8fa28a')];
  for (let i = 0; i < FISH_MAX; i++) fishM.setColorAt(i, FISH_COL[i % 3]);
  // geometry and the materials are shared for the session; only the per-island instanced buffers go with the island
  K.disposers.push(() => { for (const m of [crabM, clawM, fishM, hiM, midM, ...shade.sets, ...floor.map((s) => s.im)]) m.dispose?.(); });

  // ── registry entry for the runtime (collisions, canals, pools) ──
  const sGrid = new Map(), SC = 8;
  for (const s of stands) { const k = Math.floor(s.x / SC) * 65536 + Math.floor(s.z / SC); let l = sGrid.get(k); if (!l) sGrid.set(k, l = []); l.push(s); }
  for (const Cn of shp.canals) Cn.pinch = canalPinch(Cn, sGrid, SC);   // the tightest clear water of each canal (the narrow-canal rule below)
  const forest = {
    lodSets, free, island: K.I.id, x: K.I.x, z: K.I.z, R: K.I.r * 1.25, shp, stands, grid: sGrid, cell: SC, pools, canals: shp.canals, crabs, shoals,
    stats: { stands: stands.length, leans: leans.length, puffs: puffs.length, crabs: crabs.length, shoals: shoals.length, pneus: pneus.length, tris, nearRoots: 0, activeCrabs: 0, activeFish: 0 },
  };
  REG.forests.add(forest);
  K.disposers.push(() => REG.forests.delete(forest));

  // ── animation (runs while the island is loaded) ──
  const actCrabs = new Array(CRAB_MAX), actShoals = new Array(40);
  let nCrab = 0, nShoal = 0, pickT = 0;
  const px = { x: 1e9, z: 1e9 }, m2 = new THREE.Matrix4(), m3 = new THREE.Matrix4(), q2 = new THREE.Quaternion(), e2 = new THREE.Euler(), p2 = new V3(), s2 = new V3(1, 1, 1);
  const off = new V3(0.045, 0.028, 0.012), dir = new V3();
  let ringT = 4, ringX = 0, ringZ = 0;
  function pick(f) {
    nCrab = 0; nShoal = 0;
    for (let i = 0; i < crabs.length && nCrab < CRAB_MAX; i++) { const c = crabs[i]; if ((c.x - f.x) ** 2 + (c.z - f.z) ** 2 < 42 * 42) actCrabs[nCrab++] = c; }
    for (let i = 0; i < shoals.length && nShoal < actShoals.length; i++) { const s = shoals[i]; if ((s.x - f.x) ** 2 + (s.z - f.z) ** 2 < 65 * 65) actShoals[nShoal++] = s; }
    px.x = f.x; px.z = f.z;
  }
  K.updaters.push((dt, t, f) => {
    if (!f) return;
    shade.update(f); for (const s of floor) s.update(f);
    // near roots: refill when the focus has moved
    if ((f.x - hiState.x) ** 2 + (f.z - hiState.z) ** 2 > 10 * 10) {
      hiState.x = f.x; hiState.z = f.z; let n = 0, m = 0; const arr = hiM.instanceMatrix.array, mid = midM.instanceMatrix.array;
      for (let i = 0; i < rootsAll.length; i++) { const r = rootsAll[i], d = (r.x - f.x) ** 2 + (r.z - f.z) ** 2; if (d < NEAR_R * NEAR_R) { for (let k = 0; k < 16; k++) arr[n * 16 + k] = hiMats[i * 16 + k]; n++; } else if (r.h >= 0.6 && d < MID_R * MID_R) { for (let k = 0; k < 16; k++) mid[m * 16 + k] = hiMats[i * 16 + k]; m++; } }
      midM.count = m; midM.visible = m > 0; upTo(midM.instanceMatrix, m);
      hiM.count = n; hiM.visible = n > 0; upTo(hiM.instanceMatrix, n); forest.stats.nearRoots = n;
    }
    pickT -= dt;
    if (pickT <= 0 || (f.x - px.x) ** 2 + (f.z - px.z) ** 2 > 8 * 8) { pickT = 0.7; pick(f); }
    // fiddler crabs: wave the big claw; scuttle down their burrows when something big comes close, out again later
    const onLand = f.y > -0.6;
    for (let i = 0; i < nCrab; i++) {
      const c = actCrabs[i], d2 = (c.x - f.x) ** 2 + (c.z - f.z) ** 2;
      if (d2 < (onLand ? 3.6 * 3.6 : 2.5 * 2.5)) c.hide = 3 + c.k * 4; else if (c.hide > 0) c.hide -= dt;
      c.vis = clamp((c.vis ?? 1) + (c.hide > 0 ? -dt * 5 : dt * 0.8), 0, 1);
      const sc = c.vis, wave = Math.max(0, Math.sin(t * 2.2 + c.ph)) ** 3, shuffle = Math.sin(t * 0.6 + c.ph * 3) * 0.12 * c.vis;
      e2.set(0, c.ry, 0); q2.setFromEuler(e2);
      p2.set(c.x + Math.cos(c.ry) * shuffle, c.y - 0.06 * (1 - sc), c.z - Math.sin(c.ry) * shuffle);
      m2.compose(p2, q2, s2.setScalar(sc > 0.02 ? 1.7 : 0)); crabM.setMatrixAt(i, m2);
      e2.set(0, 0, 0.2 + wave * 1.1); q2.setFromEuler(e2); m3.compose(off, q2, s2.setScalar(1)); m2.multiply(m3); clawM.setMatrixAt(i, m2);
    }
    crabM.count = clawM.count = nCrab; crabM.visible = clawM.visible = nCrab > 0; upTo(crabM.instanceMatrix, nCrab); upTo(clawM.instanceMatrix, nCrab); forest.stats.activeCrabs = nCrab;
    // nursery shoals: hang in the roots, circle slowly, dart away from the boat or a swimmer and drift back
    let nf = 0;
    for (let si = 0; si < nShoal; si++) {
      const s = actShoals[si], dx = s.x - f.x, dz = s.z - f.z, d = Math.hypot(dx, dz), threat = f.y < 1.5 && d < 6 ? (6 - d) / 6 : 0;
      const tx = threat > 0 ? dx / (d || 1) * 3 * threat : 0, tz = threat > 0 ? dz / (d || 1) * 3 * threat : 0;
      s.fx += (tx - s.fx) * Math.min(1, dt * (threat > 0 ? 5 : 0.6)); s.fz += (tz - s.fz) * Math.min(1, dt * (threat > 0 ? 5 : 0.6));
      const spin = 0.35 + 1.6 * threat;
      for (let k = 0; k < s.n && nf < FISH_MAX; k++, nf++) {
        const ph = k * 2.399 + si * 1.7, a = t * spin * (k & 1 ? 1 : -1) * (0.7 + 0.3 * Math.sin(ph)) + ph, rr = s.r * (0.45 + 0.55 * ((k * 0.618) % 1));
        const x = s.x + s.fx + Math.cos(a) * rr, z = s.z + s.fz + Math.sin(a) * rr * 0.7, y = s.y + Math.sin(t * 0.9 + ph) * 0.12 + (k % 3 - 1) * 0.12;
        const vx = -Math.sin(a) * (k & 1 ? 1 : -1), vz = Math.cos(a) * 0.7 * (k & 1 ? 1 : -1);
        e2.set(0, Math.atan2(vx, vz), Math.sin(t * 9 + ph) * 0.15); q2.setFromEuler(e2);
        m2.compose(p2.set(x, y, z), q2, s2.setScalar(1.5 + ((k * 0.37) % 0.8))); fishM.setMatrixAt(nf, m2);
      }
    }
    fishM.count = nf; fishM.visible = nf > 0; forest.fishM = fishM; upTo(fishM.instanceMatrix, nf); forest.stats.activeFish = nf;
    // the Still Pool: a big shadow circles under the surface; now and then a boil of rings where it takes something
    if (still && big) {
      const near = (still.x - f.x) ** 2 + (still.z - f.z) ** 2 < 160 * 160;
      big.visible = near;
      if (near) {
        const a = t * 0.16, r = still.r * 0.5 + Math.sin(t * 0.05) * 2;
        big.position.set(still.x + Math.cos(a) * r, -1.1 + Math.sin(t * 0.3) * 0.15, still.z + Math.sin(a) * r);
        dir.set(-Math.sin(a), 0, Math.cos(a)); big.rotation.set(0, Math.atan2(dir.x, dir.z), 0);
        ringT -= dt;
        if (ringT <= 0) { ringT = 7 + 6 * Math.abs(Math.sin(t * 1.3)); ringX = big.position.x + dir.x * 0.8; ringZ = big.position.z + dir.z * 0.8; touch.boil(ringX, ringZ, 1.3, 1); }
      }
    }
    let fl = false; if (SHARED.night.value > 0.2) for (let i = 0; i < pools.length; i++) if ((pools[i].x - f.x) ** 2 + (pools[i].z - f.z) ** 2 < 260 * 260) fl = true;
    flies.visible = fl;
  });
  forest.stats.tris = tris;
  return forest;
}

// ───────────────────────── small stands elsewhere ─────────────────────────
// Optional mangrove stands away from the Tangle Isles (none at present): built by the runtime when the
// focus comes within LOAD m (from world.groundAt, so they follow whatever the island generators made), dropped past DROP.
// The player asked for mangroves only in the mangrove forests (the Tangle Isles), so there are none elsewhere for now.
// The code stays so a stand can be added back later where it belongs (a real mangrove shore, not a palm beach).
const SEEN_P = new THREE.Vector3(), SEEN_R = 16;   // m: farther off a small fish is a speck
export const EXTRA = [];
/** Ground kept clear of trees, { ax, az, bx, bz, r }: within r m of the segment a-b no stand grows (cliffdive.js pushes Root Bridge's at import). */
export const CLEARINGS = [];
const NO_CANALS = { canalDist: () => 1e9, canalGap: () => 1e9, canalNear: { d: 1e9, c: -1, s: 0 }, poolDist: () => 1e9 };
// (a generator: streamExtras gives it a slice of the frame's build ledger at a time; it was 70 to 100 ms in one frame)
function* buildStand(A, groundAt, avoid = null) {
  const G = yield* geosG(), MT = mats();
  const rng = mulberry(A.x * 7 + A.z * 13 + 5), stands = [], group = new THREE.Group(); group.name = 'mangrove-stand-' + A.id;
  for (let k = 0; k < 4000 && stands.length < A.n; k++) {
    if ((k & 63) === 63) yield;
    const a = rng() * TAU, d = Math.sqrt(rng()) * A.r, x = A.x + Math.sin(a) * d, z = A.z + Math.cos(a) * d, h = groundAt(x, z);
    if (!(h > -0.7 && h < 0.35) || (avoid && avoid(x, z))) continue;
    // a low, sheltered shore: land close by, and no steep drop
    const sl = Math.abs(groundAt(x + 2, z) - groundAt(x - 2, z)) + Math.abs(groundAt(x, z + 2) - groundAt(x, z - 2));
    if (sl > 1.6) continue;
    if (stands.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 3.4 * 3.4)) continue;
    // stands grow in clumps: after the first few, only next to another one
    if (stands.length > 4 && !stands.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 9 * 9)) continue;
    const sc = 0.75 + rng() * 0.4;
    stands.push({ x, z, h, y: Math.max(0.05, h + 0.35), s: sc, ry: rng() * TAU, root: 2.1 * sc, c: new THREE.Color().setHSL(0.27 + rng() * 0.07, 0.35 + rng() * 0.2, 0.42 + rng() * 0.16) });
  }
  let tris = 0; const lodSets = []; yield;
  if (stands.length) {
    tris += chunkedLod(group, G, MT, stands, 'mangrove-crown', true, lodSets).tris; yield;
    tris += chunked(group, G.hi, MT.bark, stands, 'mangrove-roots-near', false).tris;
  }
  const grid = new Map(), SC = 8;
  for (const st of stands) { const k = Math.floor(st.x / SC) * 65536 + Math.floor(st.z / SC); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(st); }
  return { lodSets, island: A.id, x: A.x, z: A.z, R: A.r + 20, shp: NO_CANALS, stands, grid, cell: SC, pools: [], canals: [], crabs: [], shoals: [], group,
    stats: { stands: stands.length, tris, extra: true } };
}

// ───────────────────────── runtime ─────────────────────────
/**
 * createMangroves({ scene, world, boat, player, camera, state, rowing }) -> { update, boatGround, collide, canalAt, stats }
 * The forests themselves stream with the island; this is the part that needs the boat, the player and the camera.
 */
export function createMangroves({ scene = null, world = null, boat = null, player = null, camera = null, state = null, rowing = null } = {}) {
  const hit = { canal: null, along: 0, off: 0, tunnel: false };
  /** On a canal? { canal, along (m), off (m from the centre line), tunnel } or null. */
  function canalAt(x, z) {
    for (const F of REG.forests) {
      const d = F.shp.canalDist(x, z), nr = F.shp.canalNear; if (nr.c < 0) continue;
      const Cn = F.canals[nr.c]; if (d > Cn.half + 2.6) continue;   // (the stands stand Cn.half from the centre line)
      hit.canal = Cn; hit.along = nr.s; hit.off = d; const f = nr.s / Cn.len; hit.tunnel = false;
      for (let i = 0; i < Cn.tun.length; i++) if (f >= Cn.tun[i][0] && f <= Cn.tun[i][1]) hit.tunnel = true;
      return hit;
    }
    return null;
  }
  // Roots stop the hull: a stand's prop roots reach about 2 m out; the hull is about a metre either side of the probes.
  function solidAt(x, z, pad) {
    for (const F of REG.forests) {
      const SC = F.cell, i0 = Math.floor((x - 9) / SC), i1 = Math.floor((x + 9) / SC), j0 = Math.floor((z - 9) / SC), j1 = Math.floor((z + 9) / SC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = F.grid.get(i * 65536 + j); if (!l) continue;
        for (let k = 0; k < l.length; k++) { const s = l[k], r = s.root * 0.8 + pad; if ((s.x - x) ** 2 + (s.z - z) ** 2 < r * r) return true; }
      }
    }
    return false;
  }
  // The boats' beams (shipyard.js TIERS[i].beam, tests/row checks they agree), and which hull she is now.
  const tierNow = () => { if (rowing && rowing.tier != null) return Math.min(rowing.tier, BOATS.length - 1); const h = (boat && boat.tune && boat.tune.hull) || 1; return h < 1.08 ? 0 : h < 1.26 ? 1 : h < 1.45 ? 2 : 3; };   // (without rowing.js: tiers 4 and 5 are only named by boat.tune.tier)
  const tooWide = (Cn) => Cn.pinch < BOATS[tierNow()].room;
  /** The plain sentence for a canal she cannot enter. */
  function narrowText(Cn) { const B = BOATS[tierNow()]; return `${Cn.name} is too narrow for the ${B.name}: with her ${ROW_TIERS[tierNow()] ? ROW_TIERS[tierNow()].name : 'oars'} out and her length in the bends she needs ${B.room.toFixed(1)} m of clear water between the roots, and here it is ${Cn.pinch.toFixed(1)} m at the tightest.`; }
  // A canal that is too narrow for her is shut at its mouth (a wall of roots across the water, 3.5 m in, or Cn.mouth for a spur): ocean.js bounces her off.
  function shut(x, z) {
    for (const F of REG.forests) {
      if (!F.canals.length) continue;
      const d = F.shp.canalDist(x, z), nr = F.shp.canalNear; if (nr.c < 0) continue;
      const Cn = F.canals[nr.c];
      if (d < Cn.half + 1 && nr.s > (Cn.mouth ?? 3.5) && nr.s < Cn.len - 3.5 && tooWide(Cn)) return true;
    }
    return false;
  }
  function boatGround(x, z) {
    if (!REG.forests.size) return null;
    const pad = boat && boat.hullShape ? boat.hullShape.b * 0.8 : 0.85;
    return solidAt(x, z, pad) || shut(x, z) ? -0.2 : null;
  }
  if (boat) boat.rootNear = (x, z, pad = 0.4) => REG.forests.size > 0 && solidAt(x, z, pad);   // rowing.js: oar blades keep out of the roots
  function collide(p, r = 0.45) {   // trunks only: a diver slips between the prop roots
    let moved = false;
    for (const F of REG.forests) {
      const SC = F.cell, i0 = Math.floor((p.x - 3) / SC), i1 = Math.floor((p.x + 3) / SC), j0 = Math.floor((p.z - 3) / SC), j1 = Math.floor((p.z + 3) / SC);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const l = F.grid.get(i * 65536 + j); if (!l) continue;
        for (const s of l) {
          if (p.y > s.y + 12) continue;
          const tr = (s.trunk ?? 0.22 * s.s) + r, dx = p.x - s.x, dz = p.z - s.z, d2 = dx * dx + dz * dz;
          if (d2 < tr * tr) { const d = Math.sqrt(d2) || 1e-3; p.x = s.x + dx / d * tr; p.z = s.z + dz / d * tr; moved = true; }
        }
      }
    }
    return moved;
  }
  const S = { inCanal: false, told: 0, toldNarrow: -99, snag: 0, found: new Set(), cut: 0 };
  const say = (text, t) => { if (player && player.say) player.say(text, t); };
  const extras = EXTRA.map((A) => ({ A, F: null }));
  function streamExtras(f) {
    if (!world || !world.groundAt || !scene) return;
    for (const E of extras) {
      const d = Math.hypot(f.x - E.A.x, f.z - E.A.z) - E.A.r;
      if (!E.F && !E.gen && d < 700) {
        // keep clear of docks and the home harbour approach (the boat must still reach the dock)
        const avoid = E.A.id === 'driftwood-lee' ? (x, z) => z < -10 || Math.abs(x) < 25 : null;
        E.gen = buildStand(E.A, world.groundAt, avoid);
      } else if (E.gen && d > 1000) E.gen = null;
      else if (E.F && d > 1000) {
        REG.forests.delete(E.F); E.F.group.removeFromParent();
        E.F.group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });   // geometries and materials are shared
        E.F = null;
      }
    }
  }
  const growExtra = (E, ms) => {
    const t0 = performance.now(); let r; do r = E.gen.next(); while (!r.done && performance.now() - t0 < ms);
    if (r.done) { E.gen = null; E.F = r.value; scene.add(E.F.group); REG.forests.add(E.F); }
  };
  let extraT = 0;
  /** The crowns for where the camera is now. Called by itself while the game is paused: photo mode flies the camera far from the walker. */
  function view() { if (camera) for (const F of REG.forests) if (F.lodSets) lodUpdate(F.lodSets, camera.position); }
  function update(dt, t, focus) {
    if ((extraT -= dt) <= 0 && focus) { extraT = 1; streamExtras(focus); }
    for (const E of extras) if (E.gen) { frameBudget.run('mangroves', 2, (ms) => growExtra(E, ms), { d: Math.max(0, Math.hypot(focus.x - E.A.x, focus.z - E.A.z) - E.A.r - 300) }); break; }
    view();
    if (!REG.forests.size) { CUT.a.value.w = 0; return; }
    // canopy cut-away along the line from the boat or the player to the camera
    const atHelm = player ? player.mode === 'helm' : true;
    const fp = atHelm && boat ? boat.position : (player ? player.position : focus);
    let inForest = false;
    for (const F of REG.forests) if ((fp.x - F.x) ** 2 + (fp.z - F.z) ** 2 < F.R * F.R) inForest = true;
    CUT.a.value.set(fp.x, fp.y + (atHelm ? 0.5 : 0.9), fp.z, inForest ? 1 : 0);
    if (camera) CUT.b.value.copy(camera.position);
    CUT.r.value = atHelm ? 8 : 5;
    if (camera && camera.position.distanceToSquared(fp) > 900) CUT.a.value.w = 0;   // (a camera away on its own, photo mode or a scene: there is no walker to uncover, and it took the crowns off every tree on the line between)
    // the canals are too tight to sail: the branches snag the sails; row them
    if (boat && !boat.puppet) {
      const c = canalAt(boat.position.x, boat.position.z), inCanal = !!c && c.off < c.canal.half + 0.6;
      const rowingOut = rowing ? rowing.out : !!(boat.oars && boat.oars.out);
      // a canal too narrow for her beam: named as soon as her bow is near the mouth, and again when the roots stop her
      let narrow = null;
      if (inCanal && c.along > (c.canal.mouth ?? 3.5) - 3 && tooWide(c.canal)) narrow = c.canal;
      else {
        const f = boat.speed < -0.05 ? -1 : 1, reach = f * ((boat.hullBow ?? 3.7) + 4 + 2 * Math.abs(boat.speed));
        const a = canalAt(boat.position.x + Math.sin(boat.heading) * reach, boat.position.z + Math.cos(boat.heading) * reach);
        if (a && a.off < a.canal.half + 1 && a.along > (a.canal.mouth ?? 3.5) - 3 && tooWide(a.canal)) narrow = a.canal;
        else if (boat.hullBow > 12) {   // a ship long enough to lie across a mouth that is short of her bow: a look under one more frame of her each time round
          const n = Math.ceil(boat.hullBow / 5), o = (S.look = ((S.look | 0) + 1) % n) * 5, b = canalAt(boat.position.x + Math.sin(boat.heading) * o, boat.position.z + Math.cos(boat.heading) * o);
          if (b && b.off < b.canal.half + 1 && b.along > (b.canal.mouth ?? 3.5) - 3 && tooWide(b.canal)) narrow = b.canal;
        }
      }
      if (narrow) { if (atHelm && t - S.toldNarrow > 8) { S.toldNarrow = t; say(narrowText(narrow), t); } }
      else if (inCanal && !rowingOut && boat.hoist > 0.3 && Math.abs(boat.speed) > 0.6) {
        boat.speed *= Math.exp(-dt * 2.5);
        S.snag += dt;
        if (atHelm && t - S.told > 12) { S.told = t; say('Branches snag the sails. The canals are too tight to sail: press O to row.', t); }
      }
      if (inCanal && !narrow && !S.inCanal && atHelm && t - S.told > 12 && c.canal.name && !/spur/.test(c.canal.name)) { S.told = t; say(`${c.canal.name}${c.tunnel ? ', under the canopy' : ''}.`, t); }
      S.inCanal = inCanal;
    }
    // hidden pools: found the first time the boat or the player gets into one
    for (const F of REG.forests) for (const P of F.pools) {
      if (S.found.has(P.id)) continue;
      const q = (fp.x - P.x) ** 2 + (fp.z - P.z) ** 2;
      if (q < (P.r + 1) * (P.r + 1)) {
        S.found.add(P.id);
        const map = state && state.g ? (state.g.found || (state.g.found = {})) : null, key = 'place:mangrove-' + P.id;
        const first = map ? !map[key] : true;
        if (map && first) map[key] = state.g.day || 1;
        if (first) say(`You found ${P.name}. ${P.text}`, t);
      }
    }
  }
  return {
    /** How many of the small fish in the roots the camera sees: in the frame and near enough to tell for fish (a side quest's photograph). */
    fishSeen(cam) {
      if (!cam) return 0; cam.updateMatrixWorld(); const c = cam.position; let n = 0;
      for (const F of REG.forests) { const M = F.fishM, A = M && M.visible && M.instanceMatrix.array; if (A) for (let i = 0; i < M.count; i++) {
        SEEN_P.set(A[i * 16 + 12], A[i * 16 + 13], A[i * 16 + 14]); if (SEEN_P.distanceTo(c) > SEEN_R) continue;
        SEEN_P.project(cam); if (SEEN_P.z <= 1 && SEEN_P.z >= -1 && Math.abs(SEEN_P.x) < 0.95 && Math.abs(SEEN_P.y) < 0.95) n++;
      } }
      return n;
    },
    update, view, boatGround, collide, canalAt, solidAt, tooWide, narrowText,
    get forests() { return [...REG.forests]; },
    get stats() { const out = []; for (const F of REG.forests) out.push(F.stats); return out; },
    debug: { CUT, S },
  };
}
