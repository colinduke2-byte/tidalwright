// A WebGL2 context that answers like a browser's and draws nothing, so three's real WebGLRenderer runs in node and its
// program cache (renderer.info.programs) can be read. Used by tests/perf/species-warm-node.mjs.
globalThis.WebGL2RenderingContext ??= class WebGL2RenderingContext {};
export function mockGL(w = 4, h = 4) {
  const canvas = { width: w, height: h, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl };
  let id = 0; const obj = () => ({ id: ++id });
  const consts = new Proxy({}, { get: (t, k) => (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? (t[k] ??= 0x8000 + Object.keys(t).length) : undefined) });
  const base = {
    constructor: globalThis.WebGL2RenderingContext, canvas, drawingBufferWidth: w, drawingBufferHeight: h,
    getExtension: () => new Proxy({}, { get: () => () => undefined }), getSupportedExtensions: () => [],
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false }),
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    getParameter: (p) => {
      if (p === consts.VERSION) return 'WebGL 2.0';
      if (p === consts.SHADING_LANGUAGE_VERSION) return 'WebGL GLSL ES 3.00';
      if (p === consts.VIEWPORT || p === consts.SCISSOR_BOX) return new Int32Array([0, 0, w, h]);
      if (p === consts.MAX_TEXTURE_SIZE || p === consts.MAX_CUBE_MAP_TEXTURE_SIZE) return 4096;
      return 16;
    },
    createShader: obj, createProgram: obj, createBuffer: obj, createTexture: obj, createFramebuffer: obj, createRenderbuffer: obj, createVertexArray: obj,
    getShaderParameter: () => true, getProgramParameter: (p, k) => (k === consts.ACTIVE_UNIFORMS || k === consts.ACTIVE_ATTRIBUTES ? 0 : true),
    getShaderInfoLog: () => '', getProgramInfoLog: () => '', getShaderSource: () => '',
    getAttribLocation: () => -1, getUniformLocation: () => null, getError: () => 0,
    checkFramebufferStatus: () => consts.FRAMEBUFFER_COMPLETE, isContextLost: () => false,
  };
  const gl = new Proxy(base, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && /^[A-Z0-9_]+$/.test(k) ? consts[k] : () => undefined)) });
  return { gl, canvas };
}
