// Tidewright: shadows that reach far. Two layers:
//   near  three's own shadow map of the key light (index.html: a 180 m box round the focus, everything that casts). It
//         is what keeps the boat's own shadow crisp on her deck. This module only places it: placeNear() snaps the box to
//         whole texels in the light's own axes, so the shadow does not crawl as the focus moves.
//   far   one depth map of the islands (landproxy.js: one coarse mesh per island) over a box 2.5 km wide, 1.25 m a texel.
//         Every toon surface and the water read it (shared.js FAR_SHADOW_GLSL) with a soft four-tap filter, so an island
//         at dusk lays a long soft shadow over the sea and over whatever sails into it. It is drawn again only when the
//         box moves (in steps of 80 m, on the texel grid), the key light has turned by a hair, or the land changed: a few
//         draw calls and a few tens of thousands of triangles on the frames it runs, nothing on the others.
// The land in the far map is sunk a little and drawn with a slope bias, so the coarse copy never shades the real ground it
// stands in for (no acne); contact shadows are the near map's job.
//   const far = createFarShadow({ renderer, sun, land, ocean });   each frame, after sky.update: far.update(focus)
//   far.enabled = false switches the far layer off (settings.js).
import * as THREE from 'three';
import { SHARED, LAYER, PASS } from './shared.js';

const SIZE = 2048, HALF = 1280, DIST = 2600, SNAP = 64;   // map size, half width of the box (m), light distance (m), box step in texels
const UP = new THREE.Vector3(0, 1, 0);
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _c = new THREE.Vector3(), _col = new THREE.Color();

/** The light's own axes for a direction towards the light, as three's lookAt builds them (x right, y up). */
function lightAxes(dir) { _x.crossVectors(UP, dir); if (_x.lengthSq() < 1e-8) _x.set(1, 0, 0); _x.normalize(); _y.crossVectors(dir, _x); }
/** `out` = the point nearest (fx, 0, fz) that sits on the light's grid (step m, in the light's axes); _su, _sv: its grid cell. */
let _su = 0, _sv = 0;
function snapPoint(out, fx, fz, dir, step) {
  lightAxes(dir);
  const u = fx * _x.x + fz * _x.z, v = fx * _y.x + fz * _y.z;
  _su = Math.round(u / step); _sv = Math.round(v / step);
  const du = _su * step - u, dv = _sv * step - v;
  return out.set(fx + _x.x * du + _y.x * dv, _y.y * dv, fz + _x.z * du + _y.z * dv);
}

export function createFarShadow({ renderer, sun, land, ocean = null }) {
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  rt.texture.name = 'tw-far-shadow';
  const cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 1, 2 * DIST);
  cam.layers.set(LAYER.farShadow);
  // depth only, packed as three packs its own shadow maps; the land is sunk and slope-biased (see the header)
  const depthMat = new THREE.ShaderMaterial({
    uniforms: { uSink: { value: 2.0 } }, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`uniform float uSink; void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position.x, position.y - uSink, position.z, 1.0); }`,
    fragmentShader: /* glsl */`#include <packing>
      void main() { gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }`,
  });
  depthMat.polygonOffset = true; depthMat.polygonOffsetFactor = 2.5; depthMat.polygonOffsetUnits = 4;
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const texel = 2 * HALF / SIZE, lastDir = new THREE.Vector3();
  let seen = -1, drawn = false, lastU = 0, lastV = 0;
  const stats = { renders: 0, texel, half: HALF };
  renderer.domElement.addEventListener('webglcontextrestored', () => { drawn = false; });   // (the map came back blank: draw it again at the next update)
  const info = SHARED.farInfo.value;
  info.x = 1 / SIZE; info.z = 1.0 / (2 * DIST - 1); info.w = 1.5;
  SHARED.farTex.value = rt.texture;
  if (ocean && ocean.uniforms.uShInfo) ocean.uniforms.uShInfo.value.set(1 / sun.shadow.mapSize.x, 0, 0);

  function render(c, dir) {
    cam.position.copy(c).addScaledVector(dir, DIST); cam.up.copy(UP); cam.lookAt(c); cam.updateMatrixWorld();
    SHARED.farMat.value.multiplyMatrices(bias, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    const scene = land.scene, prevRT = renderer.getRenderTarget(), prevAlpha = renderer.getClearAlpha(), prevAuto = renderer.shadowMap.autoUpdate, prevPass = PASS.name;
    renderer.getClearColor(_col);
    scene.overrideMaterial = depthMat; renderer.shadowMap.autoUpdate = false; PASS.name = 'far';
    renderer.setClearColor(0xffffff, 1); renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = prevAuto; PASS.name = prevPass;
    renderer.setRenderTarget(prevRT); renderer.setClearColor(_col, prevAlpha);
    stats.renders++; drawn = true;
  }

  const api = {
    enabled: true, stats, target: rt, camera: cam,
    /** The prewarm (performance package E): link the depth program this pass draws the land proxies with (into its own linear
     *  target, no lights), without drawing. land.scene is still empty behind the loading card, so the first far draw would. */
    warm() {
      const g = new THREE.BufferGeometry(), prev = renderer.getRenderTarget();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), 3));
      const m = new THREE.Mesh(g, depthMat); m.layers.set(LAYER.farShadow);
      renderer.setRenderTarget(rt);
      try { renderer.compile(m, cam, land.scene); } finally { renderer.setRenderTarget(prev); g.dispose(); }
    },
    /** Put the key light's own shadow box round the focus, on its texel grid. */
    placeNear(focus) {
      const dir = SHARED.sunDir.value, sc = sun.shadow.camera;
      snapPoint(_c, focus.x, focus.z, dir, (sc.right - sc.left) / sun.shadow.mapSize.x);
      sun.position.set(_c.x + dir.x * 120, _c.y + dir.y * 120, _c.z + dir.z * 120);
      sun.target.position.copy(_c);
    },
    /** Once per frame. force: draw the far map this frame whatever happened (tests count its cost with this). Returns true if it drew. */
    update(focus, force = false) {
      // the water reads the near map too (ocean.js): hand it this frame's map and how strong the key light is
      if (ocean && ocean.uniforms.uShTex) {
        const map = sun.castShadow && sun.shadow.map ? sun.shadow.map.texture : null, u = ocean.uniforms;
        u.uShTex.value = map; u.uShMat.value = sun.shadow.matrix;
        u.uShInfo.value.set(1 / sun.shadow.mapSize.x, map ? 1 : 0, sun.castShadow ? Math.min(1, sun.intensity / 1.2) : 0);
      }
      const dir = SHARED.sunDir.value, on = api.enabled && sun.castShadow && dir.y > 0.02;
      info.y = on && drawn ? Math.min(1, sun.intensity / 0.5) : 0;   // (fades with the key light where sun and moon swap)
      if (!on) { drawn = false; return false; }
      // the box keeps its direction until the light has turned about 0.05 degrees, and its place until the focus crosses a step
      const turned = !drawn || lastDir.dot(dir) < 1 - 4e-7;
      snapPoint(_c, focus.x, focus.z, turned ? dir : lastDir, SNAP * texel);
      const moved = _su !== lastU || _sv !== lastV;
      if (!force && !turned && !moved && seen === land.stats.version) return false;
      if (turned) lastDir.copy(dir);
      lastU = _su; lastV = _sv; seen = land.stats.version;
      render(_c, lastDir);
      info.y = Math.min(1, sun.intensity / 0.5);
      return true;
    },
    dispose() { rt.dispose(); depthMat.dispose(); SHARED.farTex.value = null; info.y = 0; },
  };
  return api;
}
