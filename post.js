// Tidewright: the filmic look. One scene pass into an off-screen buffer, a small bloom (bright pass and a two-pass blur
// at quarter size), then one full-screen pass that adds the bloom, rolls off the highlights and grades the colour.
//   const post = createPost(renderer);   post.use(sky);   each frame: post.render(scene, camera)   (instead of renderer.render)
// The grade comes from sky.palette (sky.js: gLift, gGain, gSat, gCon, gExp, gBloom, gVig, per time of day and weather).
// The scene buffer is marked as an "XR" target with an sRGB colour space: three then draws every material exactly as it
// draws to the canvas (the same sRGB encoding in each shader, custom shaders included), so nothing in the scene changes
// look by being drawn off screen. Half float keeps values above 1 (the sun's disc) for the bloom. The background and fog
// colours, which three converts differently for an off-screen target, are handed over pre-encoded for the pass.
// Cost: 4 extra draw calls (bright pass, blur x2, grade), 4 triangles; quarter-size bloom buffers. Nothing allocates per frame.
// If half float buffers are not available, or post.enabled is false, it draws straight to the canvas as before.
import * as THREE from 'three';
import { SHARED } from './shared.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const DECODE = /* glsl */`
  vec3 toLin(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
`;

// Bright pass: four bilinear taps cover a 4x4 block of the scene, so nothing small flickers in and out of the bloom.
const BRIGHT_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh; varying vec2 vUv;
  ${DECODE}
  vec3 tap(vec2 o) {
    vec3 c = toLin(texture2D(tSrc, vUv + o * uTexel).rgb);
    float l = max(max(c.r, c.g), c.b);
    float s = clamp(l - uThresh + 0.25, 0.0, 0.5); s = s * s * 2.0;          // soft knee
    return c * max(s, l - uThresh) / max(l, 1e-4);
  }
  void main() { gl_FragColor = vec4(0.25 * (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))), 1.0); }`;

// Separable Gaussian, 9 taps folded into 5 bilinear fetches.
const BLUR_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.2270270270;
    c += (texture2D(tSrc, vUv + uDir * 1.3846153846).rgb + texture2D(tSrc, vUv - uDir * 1.3846153846).rgb) * 0.3162162162;
    c += (texture2D(tSrc, vUv + uDir * 3.2307692308).rgb + texture2D(tSrc, vUv - uDir * 3.2307692308).rgb) * 0.0702702703;
    gl_FragColor = vec4(c, 1.0);
  }`;

// The grade, in this order: bloom (linear light), exposure, a highlight shoulder (below the knee the colours are untouched,
// so the toon bands keep their values), then in display space lift/gain tints, contrast round mid grey, saturation,
// a soft vignette, and a little dither against banding in the sky.
const GRADE_FRAG = /* glsl */`uniform sampler2D tScene, tBloom; uniform vec3 uLift, uGain; uniform float uSat, uCon, uExp, uBloom, uVig, uAspect;
  varying vec2 vUv;
  ${DECODE}
  vec3 shoulder(vec3 c) {
    const float k = 0.72;
    vec3 over = max(c - k, 0.0);
    return min(c, k) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
  }
  void main() {
    vec3 c = toLin(texture2D(tScene, vUv).rgb);
    c += texture2D(tBloom, vUv).rgb * uBloom;
    c = shoulder(c * uExp);
    c = toSrgb(c);
    c = uLift * (1.0 - c) + c * uGain;
    c = (c - 0.5) * uCon + 0.5;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, uSat);
    vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
    c *= 1.0 - uVig * smoothstep(0.35, 1.05, length(q));
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

export function createPost(renderer) {
  const gl = renderer.getContext();
  const ext = renderer.extensions;
  const ok = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  let aa = false; try { aa = !!gl.getContextAttributes().antialias; } catch (e) { /* ignore */ }

  const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: aa ? 4 : 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rtScene.texture.colorSpace = THREE.SRGBColorSpace;
  rtScene.isXRRenderTarget = true;       // three draws into it exactly as to the canvas (see the note at the top)
  const rtA = new THREE.WebGLRenderTarget(4, 4, opt), rtB = new THREE.WebGLRenderTarget(4, 4, opt);

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const mBright = mk(BRIGHT_FRAG, { tSrc: { value: rtScene.texture }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0.7 } });
  const mBlur = mk(BLUR_FRAG, { tSrc: { value: rtA.texture }, uDir: { value: new THREE.Vector2() } });
  const G = {
    tScene: { value: rtScene.texture }, tBloom: { value: rtA.texture }, uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) },
    uSat: { value: 1 }, uCon: { value: 1 }, uExp: { value: 1 }, uBloom: { value: 0.2 }, uVig: { value: 0.12 }, uAspect: { value: 1 },
  };
  const mGrade = mk(GRADE_FRAG, G);
  const quad = new THREE.Mesh(tri, mBright); quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const size = new THREE.Vector2(), fogSave = new THREE.Color(), bgSave = new THREE.Color();
  let w = 0, h = 0, src = null;
  // underwater: a touch more colour and a deeper vignette (the dive view is already tinted by dive.js)
  const UW = { sat: 1.06, con: 1.03, vig: 0.22, bloom: 0.5 };

  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, qCam); }

  const post = {
    enabled: ok,     // quality hook (settings.js): false = draw straight to the canvas, the old look, no extra passes
    bloom: true,     // quality hook: false skips the three bloom passes (the grade stays)
    available: ok,
    /** The grade's source: sky.js (its palette carries the grade keys). */
    use(sky) { src = sky; if (sky) sky.post = post; },
    /** Grade values for this frame from the sky palette (also handy for tests). */
    grade: G,
    render(scene, camera) {
      if (!post.enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size);
      if (size.x !== w || size.y !== h) {
        w = size.x; h = size.y;
        rtScene.samples = aa ? (w * h > 3.7e6 ? 2 : 4) : 0;   // half float costs twice the canvas per sample: fewer samples above 2560x1440
        rtScene.setSize(w, h);
        const bw = Math.max(1, Math.round(w / 4)), bh = Math.max(1, Math.round(h / 4));
        rtA.setSize(bw, bh); rtB.setSize(bw, bh);
        mBright.uniforms.uTexel.value.set(1 / w, 1 / h);
        G.uAspect.value = w / Math.max(1, h);
      }
      const P = src && src.palette;
      if (P && P.gLift) {
        const d = SHARED.diveMix.value;
        G.uLift.value.copy(P.gLift); G.uGain.value.copy(P.gGain);
        G.uSat.value = P.gSat + (UW.sat - P.gSat) * d; G.uCon.value = P.gCon + (UW.con - P.gCon) * d;
        G.uExp.value = P.gExp; G.uBloom.value = P.gBloom + (UW.bloom - P.gBloom) * d; G.uVig.value = P.gVig + (UW.vig - P.gVig) * d;
      }
      // three converts the background and fog colours to linear for any off-screen target; this one holds sRGB values
      const fog = scene.fog, bg = scene.background && scene.background.isColor ? scene.background : null;
      if (fog) { fogSave.copy(fog.color); fog.color.convertLinearToSRGB(); }
      if (bg) { bgSave.copy(bg); bg.convertLinearToSRGB(); }
      renderer.setRenderTarget(rtScene);
      renderer.render(scene, camera);
      if (fog) fog.color.copy(fogSave);
      if (bg) bg.copy(bgSave);
      if (!post.bloom) G.uBloom.value = 0;
      const bloomOn = G.uBloom.value > 0.001;
      if (bloomOn) {
        pass(mBright, rtA);
        mBlur.uniforms.tSrc.value = rtA.texture; mBlur.uniforms.uDir.value.set(1.6 / rtA.width, 0); pass(mBlur, rtB);
        mBlur.uniforms.tSrc.value = rtB.texture; mBlur.uniforms.uDir.value.set(0, 1.6 / rtA.height); pass(mBlur, rtA);
      }
      pass(mGrade, null);
    },
  };
  return post;
}
