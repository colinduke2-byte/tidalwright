// Tidewright: the filmic look. One scene pass into an off-screen buffer, a small bloom (a bright pass at quarter size, then
// a separable blur at quarter, eighth and sixteenth size), then one full-screen pass that adds the three bloom levels, rolls
// off the highlights and grades the colour.
//   const post = createPost(renderer);   post.use(sky);   each frame: post.render(scene, camera)   (instead of renderer.render)
//   post.render(scene, camera, true): the caller has already run scene.updateMatrixWorld() this frame (index.html's fx.prepass),
//   so the scene pass skips three's own walk of the graph; without it three updates the matrices as usual.
// The grade comes from sky.palette (sky.js: gLift, gGain, gSat, gCon, gExp, gBloom, gVig, per time of day and weather).
// The scene buffer is marked as an "XR" target with an sRGB colour space: three then draws every material exactly as it
// draws to the canvas (the same sRGB encoding in each shader, custom shaders included), so nothing in the scene changes
// look by being drawn off screen. Half float keeps values above 1 (the sun's disc) for the bloom. The background and fog
// colours, which three converts differently for an off-screen target, are handed over pre-encoded for the pass.
// Cost: 8 extra draw calls (bright pass, blur x6, grade), 8 triangles; the bloom buffers are a quarter size and smaller (the
// eighth and sixteenth passes together cost about a third of one quarter-size pass). Nothing allocates per frame.
// Bloom (Phase 14, S-01): the blur samples one texel apart (no gaps for bilinear filtering to miss), and the width comes from the
// smaller levels, not from a wider step. A wider step (it was 1.6 texels) split one tiny, very bright source, such as a town
// window seen from 2 km, into a lattice of separate dots. The bright pass is also capped (BLOOM.cap), so one hot pixel cannot
// outshine everything round it.
// Photo mode adds one pass and one depth blit while it is open (post.photo, below).
// If half float buffers are not available, or post.enabled is false, it draws straight to the canvas as before.
// The water's view down into the sea (refraction): just before the first piece of the sea is drawn, the scene so far (the
// seabed, the hulls under water, anything drawn before the water) is copied, colour and depth, into a buffer of the same
// size (one blit, which also resolves the multisampling; no draw call, no second scene pass). The water reads it back
// bent by its own slope and tinted by the real depth of water along the ray (SHARED.grab). Cost: one full-screen colour
// and depth copy per frame; nothing allocates per frame. post.refract = false (or post off): no copy, the old see-through water.
import * as THREE from 'three';
import { SHARED } from './shared.js';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const DECODE = /* glsl */`
  vec3 toLin(vec3 c) { c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
  vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
`;

// Bright pass: four bilinear taps cover a 4x4 block of the scene, so nothing small flickers in and out of the bloom.
const BRIGHT_FRAG = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThresh, uCap; varying vec2 vUv;
  ${DECODE}
  vec3 tap(vec2 o) {
    vec3 c = toLin(texture2D(tSrc, vUv + o * uTexel).rgb);
    float l = max(max(c.r, c.g), c.b);
    float s = clamp(l - uThresh + 0.25, 0.0, 0.5); s = s * s * 2.0;          // soft knee
    float b = max(s, l - uThresh);
    return c * min(b, uCap) / max(l, 1e-4);                                  // capped: the colour keeps its hue
  }
  // (kept inside what a half float holds: one runaway scene pixel that overflowed here was spread by the blur into a
  //  solid square, and stayed one with the bloom off, since infinity times zero is not zero)
  void main() { gl_FragColor = vec4(min(0.25 * (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))), 6.0e4), 1.0); }`;

// Separable Gaussian, 9 taps folded into 5 bilinear fetches. uDir is one SOURCE texel along the blur (never more: see the top).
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
const GRADE_FRAG = /* glsl */`uniform sampler2D tScene, tBloom, tBloom2, tBloom3; uniform vec3 uLift, uGain, uBw; uniform float uSat, uCon, uExp, uBloom, uVig, uAspect;
  varying vec2 vUv;
  ${DECODE}
  vec3 shoulder(vec3 c) {
    const float k = 0.72;
    vec3 over = max(c - k, 0.0);
    return min(c, k) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
  }
  void main() {
    vec3 c = toLin(texture2D(tScene, vUv).rgb);
    vec3 bl = texture2D(tBloom, vUv).rgb * uBw.x + texture2D(tBloom2, vUv).rgb * uBw.y + texture2D(tBloom3, vUv).rgb * uBw.z;
    c += bl * uBloom;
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

// The bloom's shape: how much of each level is added (they sum to 1, so the total light in the bloom is as before) and the
// cap on the bright pass (linear light above the threshold).
export const BLOOM = { w: [0.42, 0.34, 0.24], cap: 10, step: 1 };

export function createPost(renderer) {
  const gl = renderer.getContext();
  const ext = renderer.extensions;
  const ok = renderer.capabilities.isWebGL2 && (ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  let aa = false; try { aa = !!gl.getContextAttributes().antialias; } catch (e) { /* ignore */ }

  const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: aa ? 4 : 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rtScene.texture.colorSpace = THREE.SRGBColorSpace;
  rtScene.isXRRenderTarget = true;       // three draws into it exactly as to the canvas (see the note at the top)
  const rtA = new THREE.WebGLRenderTarget(4, 4, opt), rtB = new THREE.WebGLRenderTarget(4, 4, opt);     // quarter size
  const rtC = new THREE.WebGLRenderTarget(4, 4, opt), rtD = new THREE.WebGLRenderTarget(4, 4, opt);     // eighth
  const rtE = new THREE.WebGLRenderTarget(4, 4, opt), rtF = new THREE.WebGLRenderTarget(4, 4, opt);     // sixteenth
  // the copy of the scene under the water (colour and depth; the depth format matches the scene buffer's, so one blit copies both)
  const rtGrab = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
  rtGrab.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  rtGrab.depthTexture.minFilter = rtGrab.depthTexture.magFilter = THREE.NearestFilter;
  // (the blit copies the scene buffer's values unchanged: sRGB-encoded colour, as the scene shaders wrote it)
  const GR = SHARED.grab;
  GR.tex.value = rtGrab.texture; GR.depth.value = rtGrab.depthTexture;
  let grabFrame = -1, frame = 0, grabCam = null;

  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mk = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
  const mBright = mk(BRIGHT_FRAG, { tSrc: { value: rtScene.texture }, uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0.7 }, uCap: { value: BLOOM.cap } });
  const mBlur = mk(BLUR_FRAG, { tSrc: { value: rtA.texture }, uDir: { value: new THREE.Vector2() } });
  const G = {
    tScene: { value: rtScene.texture }, tBloom: { value: rtA.texture }, tBloom2: { value: rtD.texture }, tBloom3: { value: rtF.texture },
    uBw: { value: new THREE.Vector3(...BLOOM.w) }, uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) },
    uSat: { value: 1 }, uCon: { value: 1 }, uExp: { value: 1 }, uBloom: { value: 0.2 }, uVig: { value: 0.12 }, uAspect: { value: 1 },
  };
  const mGrade = mk(GRADE_FRAG, G);
  const quad = new THREE.Mesh(tri, mBright); quad.frustumCulled = false;
  const qScene = new THREE.Scene(); qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const size = new THREE.Vector2(), fogSave = new THREE.Color(), bgSave = new THREE.Color();
  let w = 0, h = 0, src = null, lit = false;
  // The browser took the graphics card away and gave it back (a driver reset, sleep): three makes its own things again, but the
  // copy the water reads is filled by a raw blit and needs its framebuffer made first, as at the first frame. w = 0 does that.
  renderer.domElement.addEventListener('webglcontextrestored', () => { w = 0; h = 0; grabFrame = -1; });
  // underwater: a touch more colour and a deeper vignette (the dive view is already tinted by dive.js)
  const UW = { sat: 1.0, con: 1.08, vig: 0.2, bloom: 0.5 };

  function pass(mat, target) { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, qCam); }
  // one blur pass from src into dst, along x (dx = 1) or y (dy = 1), one texel of src per step
  function blur(src, dst, dx, dy) {
    mBlur.uniforms.tSrc.value = src.texture; mBlur.uniforms.uDir.value.set(dx * BLOOM.step / src.width, dy * BLOOM.step / src.height); pass(mBlur, dst);
  }
  // SHARED.grab.fn: the water calls it before each of its pieces is drawn; the first call in a frame of the main scene pass
  // copies what is in the scene buffer now (raw blit; three's framebuffer bindings are put back exactly as they were).
  function grab() {
    if (grabFrame === frame || !post.refract || renderer.getRenderTarget() !== rtScene) return;
    grabFrame = frame;
    const dst = renderer.properties.get(rtGrab).__webglFramebuffer;
    if (!dst) { GR.info.value.x = 0; return; }
    const rd = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), dr = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, dr);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rd);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dr);
    GR.info.value.set(1, grabCam.near, grabCam.far, grabCam.projectionMatrix.elements[5]);
    post.grabs++;
  }

  // photo mode (photomode.js): the whole frame's depth, the water included, for its depth of field. One depth blit after the
  // scene pass, into the water's copy (the water has already read it this frame); the framebuffer bindings are put back.
  function keepDepth() {
    const src = renderer.properties.get(rtScene).__webglFramebuffer, dst = renderer.properties.get(rtGrab).__webglFramebuffer;
    if (!src || !dst || Array.isArray(src)) return false;
    const rd = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), dr = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rd);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dr);
    return true;
  }

  if (ok) GR.fn = grab;
  const post = {
    enabled: ok,     // quality hook (settings.js): false = draw straight to the canvas, the old look, no extra passes
    grabs: 0,        // how many copies were made (tests)
    depthResolve: false,   // true: resolve the scene buffer's depth every frame, as before P2-10 (tests compare the two)
    refract: true,   // quality hook: false = no copy of the scene for the water (it is drawn see-through, as before)
    bloom: true,     // quality hook: false skips the three bloom passes (the grade stays)
    light: false,    // Low and Medium (settings.js): two samples a pixel in the scene buffer, not four, which halves what every pixel drawn costs to store
    available: ok,
    // Photo mode's hook (photomode.js), null when it is closed: { on, depth, target, finish(renderer, depthOk) }. While on,
    // the grade draws into `target` (when set) and `finish` makes the last pass to the canvas (depth of field, filter) and
    // takes the picture; `depth` asks for keepDepth() above. Nothing changes when it is null or off.
    photo: null,
    /** The grade's source: sky.js (its palette carries the grade keys). */
    use(sky) { src = sky; if (sky) sky.post = post; },
    /** Grade values for this frame from the sky palette (also handy for tests). */
    grade: G,
    /** The bloom's buffers, largest first (tests read their sizes). */
    bloomTargets: [rtA, rtB, rtC, rtD, rtE, rtF],
    /** The scene buffer before the bloom and the grade (tests read it back: tests/coral/squares.mjs). */
    sceneTarget: rtScene,
    render(scene, camera, matricesFresh = false) {
      const mwa = scene.matrixWorldAutoUpdate;
      if (matricesFresh) scene.matrixWorldAutoUpdate = false;
      try { drawFrame(scene, camera); } finally { scene.matrixWorldAutoUpdate = mwa; }
    },
  };
  function drawFrame(scene, camera) {
    frame++; grabCam = camera; GR.info.value.x = 0;   // (the water reads the copy only once this frame's grab has been made)
    const PH = post.photo && post.photo.on ? post.photo : null;
    if (!post.enabled) { renderer.setRenderTarget(null); renderer.render(scene, camera); if (PH) PH.finish(renderer, false); return; }
    renderer.getDrawingBufferSize(size);
    if (size.x !== w || size.y !== h || post.light !== lit) {
      w = size.x; h = size.y; lit = post.light;
      const ns = aa ? (post.light || w * h > 3.7e6 ? 2 : 4) : 0; if (ns !== rtScene.samples) { if (rtScene.width === w && rtScene.height === h) rtScene.dispose(); rtScene.samples = ns; }   // half float costs twice the canvas per sample: fewer samples above 2560x1440
      rtScene.setSize(w, h);
      const bw = Math.max(1, Math.round(w / 4)), bh = Math.max(1, Math.round(h / 4));
      rtA.setSize(bw, bh); rtB.setSize(bw, bh);
      const ew = Math.max(1, Math.round(bw / 2)), eh = Math.max(1, Math.round(bh / 2)); rtC.setSize(ew, eh); rtD.setSize(ew, eh);
      const sw = Math.max(1, Math.round(ew / 2)), sh = Math.max(1, Math.round(eh / 2)); rtE.setSize(sw, sh); rtF.setSize(sw, sh);
      rtGrab.setSize(w, h); GR.px.value.set(1 / w, 1 / h);
      renderer.setRenderTarget(rtGrab); renderer.setRenderTarget(null);   // (makes its framebuffer now, not mid-pass)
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
    // perf review 2 (P2-10 a): three resolves the multisampled scene buffer's depth along with its colour after the pass;
    // only keepDepth() (photo mode's depth of field) reads that resolved depth, so it is resolved only while photo mode asks
    // (three r160's own switch, which WebXR uses; the water's copy is taken from the multisampled buffer mid-pass, not this)
    renderer.properties.get(rtScene).__ignoreDepthValues = !post.depthResolve && !(PH && PH.depth);
    renderer.setRenderTarget(rtScene);
    GR.on.value = post.refract && SHARED.uw.value.x < 0.5 ? 1 : 0;   // (the toon surfaces under the sea then leave the water's tint to the water)
    renderer.render(scene, camera);
    GR.info.value.x = 0; GR.on.value = 0;   // (any other pass that draws the water or the seabed this frame sees no copy)
    const depthOk = !!(PH && PH.depth && keepDepth());
    if (fog) fog.color.copy(fogSave);
    if (bg) bg.copy(bgSave);
    if (!post.bloom) G.uBloom.value = 0;
    const bloomOn = G.uBloom.value > 0.001;
    if (bloomOn) {
      pass(mBright, rtA);
      // each level: across from the level above (one of its texels per step; drawn at the smaller size it also halves), then down
      blur(rtA, rtB, 1, 0); blur(rtB, rtA, 0, 1);       // quarter
      blur(rtA, rtC, 1, 0); blur(rtC, rtD, 0, 1);       // eighth
      blur(rtD, rtE, 1, 0); blur(rtE, rtF, 0, 1);       // sixteenth
    }
    pass(mGrade, PH && PH.target ? PH.target : null);
    if (PH) PH.finish(renderer, depthOk);
  }
  return post;
}
