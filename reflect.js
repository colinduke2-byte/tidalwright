// Tidewright: what the water mirrors besides the sky. A planar reflection at half resolution: the scene's big shapes
// (LAYER.reflect: each island as one coarse mesh from landproxy.js, hulls, rigs and sails; no fish, particles or small
// props) are drawn once more from the camera's mirror image under the sea into a small buffer, and the water shader
// (ocean.js) looks that buffer up through its own wave normals, so the picture breaks up on the waves, shows most at low
// angles and fades in rough water and rain. The sky and the clouds are not in the buffer: the water works those out itself
// along the reflected ray (horizon.js), which is exact for every ripple and costs no pass.
// The buffer's alpha is how much of the reflected sky the shape hides (far land fades with the haze). Like post.js's scene
// buffer it is marked as an "XR" target with an sRGB colour space, so three draws the boats into it with the very programs
// it uses for the normal view (no second shader variant per material); the water decodes it when it reads it.
// Nothing from under the sea is drawn (toon surfaces and the land proxies drop it themselves while SHARED.reflPass is 1).
// With the camera under water, or looking straight down in the dive view, the pass is skipped and the water shows none.
//   const mirror = createReflection({ renderer, scene, camera, ocean, land, sun, hemi });
//   each frame, before the scene is drawn: mirror.render()          mirror.enabled = false: off (settings.js)
//   mirror.render(true): the caller has just run scene.updateMatrixWorld(), so the pass draws without updating the scene's matrices
// Cost: the land proxies in view plus the tagged boat parts, typically 5 to 20 draw calls and under 60k triangles.
import * as THREE from 'three';
import { SHARED, LAYER, PASS } from './shared.js';
import { SEA } from './sealevel.js';   // the tide: the mirror lies where the sea does

const _f = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _size = new THREE.Vector2(), _col = new THREE.Color(), _fog = new THREE.Color(), _clear = new THREE.Color();

export function createReflection({ renderer, scene, camera, ocean, land, sun = null, hemi = null }) {
  const rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false });
  rt.texture.name = 'tw-reflection'; rt.texture.colorSpace = THREE.SRGBColorSpace; rt.isXRRenderTarget = true;
  const vcam = new THREE.PerspectiveCamera(); vcam.matrixAutoUpdate = true;
  vcam.layers.set(LAYER.reflect);
  // the lights the toon boats need are in the game's scene: let the mirrored camera see them
  if (sun) sun.layers.enable(LAYER.reflect);
  if (hemi) hemi.layers.enable(LAYER.reflect);
  const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const U = ocean.uniforms;
  U.uReflTex.value = rt.texture;
  const stats = { renders: 0, w: 0, h: 0 };
  let frames = 0;

  const api = {
    enabled: true, stats, target: rt, camera: vcam,
    /** Draw the mirrored pass for this frame's camera (or switch the water's reflection off when it cannot show). Returns true if it drew. */
    render(matricesFresh = false) {
      frames++;
      camera.updateMatrixWorld();
      const cy = camera.matrixWorld.elements[13];
      // above the water only; skipped for the first frames (until the scene has been drawn once and its shadow map exists)
      const k = api.enabled && frames > 2 ? THREE.MathUtils.clamp((cy - SEA.y - 0.25) / 0.5, 0, 1) * (1 - SHARED.diveMix.value) : 0;
      U.uReflK.value = k;
      if (k <= 0.01) return false;
      renderer.getDrawingBufferSize(_size);
      const w = Math.max(2, Math.round(_size.x / 2)), h = Math.max(2, Math.round(_size.y / 2));
      if (w !== stats.w || h !== stats.h) { rt.setSize(w, h); stats.w = w; stats.h = h; }
      // the camera's mirror image in the plane of the sea, y = SEA.y (a true camera: position, look point and up vector all mirrored)
      const e = camera.matrixWorld.elements;
      _f.set(-e[8], -e[9], -e[10]); _u.set(e[4], e[5], e[6]);
      vcam.position.set(e[12], 2 * SEA.y - e[13], e[14]);
      _t.set(e[12] + _f.x, 2 * SEA.y - (e[13] + _f.y), e[14] + _f.z);
      vcam.up.set(_u.x, -_u.y, _u.z);
      vcam.lookAt(_t);
      vcam.near = camera.near; vcam.far = camera.far;
      vcam.projectionMatrix.copy(camera.projectionMatrix); vcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      vcam.updateMatrixWorld();
      U.uReflMat.value.multiplyMatrices(bias, vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);

      const prevRT = renderer.getRenderTarget(), prevAlpha = renderer.getClearAlpha(), prevAuto = renderer.autoClear, prevShadow = renderer.shadowMap.autoUpdate;
      const prevBg = scene.background, prevPass = PASS.name, fog = scene.fog;
      renderer.getClearColor(_col);
      renderer.shadowMap.autoUpdate = false;        // the boats are lit with the shadow map of the frame before: no second shadow pass
      SHARED.reflPass.value = 1; PASS.name = 'reflect';
      // (three hands fog and clear colours to an off-screen target as linear values; this one holds sRGB values: see post.js)
      if (fog) { _fog.copy(fog.color); fog.color.convertLinearToSRGB(); _clear.copy(fog.color); } else _clear.set(0, 0, 0);
      renderer.setRenderTarget(rt); renderer.setClearColor(_clear, 0); renderer.autoClear = false;   // cleared to the haze colour, alpha 0: soft edges blend toward the haze, not toward black
      renderer.clear(true, true, true);
      renderer.render(land.scene, vcam);            // the islands
      scene.background = null;
      const prevMwa = scene.matrixWorldAutoUpdate;
      if (matricesFresh) scene.matrixWorldAutoUpdate = false;   // (updated by the caller this frame: no second walk of the graph)
      try { renderer.render(scene, vcam); }         // hulls, rigs and sails (LAYER.reflect)
      finally { scene.matrixWorldAutoUpdate = prevMwa; }
      scene.background = prevBg;
      if (fog) fog.color.copy(_fog);
      SHARED.reflPass.value = 0; PASS.name = prevPass;
      renderer.autoClear = prevAuto; renderer.shadowMap.autoUpdate = prevShadow;
      renderer.setRenderTarget(prevRT); renderer.setClearColor(_col, prevAlpha);
      stats.renders++;
      return true;
    },
    dispose() { rt.dispose(); U.uReflTex.value = null; U.uReflK.value = 0; },
  };
  return api;
}
