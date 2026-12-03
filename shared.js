// Shared look for the Tidewright top-down 3D demo. Owned by the lead; modules import from here.
// Conventions: y is up, sea level is y = 0, 1 unit = 1 metre.
// Headings and directions use forward = (sin(a), 0, cos(a)).
import * as THREE from 'three';

export const PALETTE = {
  background: '#0d3550',
  shallow: '#38c9c0',
  mid: '#1b8fb2',
  deep: '#0d3550',
  foam: '#f4fbff',
  caustic: '#d8fff6',
  sand: '#f1d9a2',
  wetSand: '#cdb07a',
  grass: '#7cc06a',
  rock: '#8a8f99',
  wood: '#9a6a43',
  sail: '#fff4e0',
  sun: '#fff1d6',
  sky: '#bfe6ff',
};

// Live uniforms shared by every material. The lead updates them each frame.
export const SHARED = {
  time: { value: 0 },
  diveMix: { value: 0 },          // 0 = surface view, 1 = dive view (water surface nearly clear)
  sunDir: { value: new THREE.Vector3(0.45, 0.8, 0.35).normalize() },   // key light: the sun by day, the moon at night

  // Day and night. sky.js drives these every frame; the defaults are the daytime look.
  night: { value: 0 },                                      // 0 day .. 1 full night (for anything that wants to react)
  waterShallow: { value: new THREE.Color(PALETTE.shallow) }, // underwater tint, shallow end
  waterDeep: { value: new THREE.Color(PALETTE.deep) },       // underwater tint, deep end
  caustic: { value: new THREE.Color(PALETTE.caustic) },      // caustic colour times strength
  clarity: { value: 1 },                                    // underwater visibility scale (1 by day, less at night)
  // Cheap fake lamps (lanterns, campfire, the diver's lamp) shared by every toon material and the water.
  // lampPos[i] = (x, y, z, reach in m; 0 = off), lampCol[i] = linear colour times strength.
  lampPos: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, 0, 0)) },
  lampCol: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
};
export const LAMP_COUNT = 6;

let gradientMap = null;
function toonGradient() {
  if (gradientMap) return gradientMap;
  const data = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 235, 235, 235, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  return gradientMap;
}

/**
 * Toon material with the underwater look built in: below sea level, colour fades toward the
 * shallow/deep water colour by depth, and animated caustics play on surfaces facing up.
 * opts: { color, vertexColors, side, onShader(shader), key }
 *   key: a short unique string per distinct onShader, so three.js caches programs correctly.
 *   onShader runs first and may edit shader.vertexShader (for example, swimming in
 *   '#include <begin_vertex>' by changing `transformed`) and add uniforms.
 * Works with InstancedMesh.
 */
export function makeToonMaterial(opts = {}) {
  const mat = new THREE.MeshToonMaterial({
    color: opts.color ?? 0xffffff,
    vertexColors: !!opts.vertexColors,
    gradientMap: toonGradient(),
    side: opts.side ?? THREE.FrontSide,
  });
  applyWaterTint(mat, opts.onShader, opts.key);
  return mat;
}

export function applyWaterTint(mat, onShader, key = '') {
  mat.onBeforeCompile = (shader) => {
    if (onShader) onShader(shader);
    shader.uniforms.uTime = SHARED.time;
    shader.uniforms.uDive = SHARED.diveMix;
    shader.uniforms.uShallow = SHARED.waterShallow;
    shader.uniforms.uDeep = SHARED.waterDeep;
    shader.uniforms.uCaustic = SHARED.caustic;
    shader.uniforms.uTwClarity = SHARED.clarity;
    shader.uniforms.uTwLampPos = SHARED.lampPos;
    shader.uniforms.uTwLampCol = SHARED.lampCol;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTwWorld;\nvarying vec3 vTwNormal;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 twWp = vec4(transformed, 1.0);
        vec3 twN = objectNormal;
        #ifdef USE_INSTANCING
          twWp = instanceMatrix * twWp;
          twN = mat3(instanceMatrix) * twN;
        #endif
        twWp = modelMatrix * twWp;
        vTwWorld = twWp.xyz;
        vTwNormal = normalize(mat3(modelMatrix) * twN);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTwWorld;
        varying vec3 vTwNormal;
        uniform float uTime;
        uniform float uDive;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uCaustic;
        uniform float uTwClarity;
        uniform vec4 uTwLampPos[${LAMP_COUNT}];
        uniform vec3 uTwLampCol[${LAMP_COUNT}];
        vec3 twLamps(vec3 p, vec3 n) {
          vec3 acc = vec3(0.0);
          for (int i = 0; i < ${LAMP_COUNT}; i++) {
            vec4 L = uTwLampPos[i];
            if (L.w <= 0.0) continue;
            vec3 d = L.xyz - p; float dist = length(d);
            float fall = 1.0 - clamp(dist / L.w, 0.0, 1.0);
            acc += uTwLampCol[i] * fall * fall * (0.3 + 0.7 * max(dot(n, d / max(dist, 0.001)), 0.0));
          }
          return acc;
        }
        float twCaustic(vec2 p, float t) {
          vec2 q = p * 0.22;
          float c = 0.0;
          for (int i = 0; i < 3; i++) {
            q += vec2(sin(q.y * 1.7 + t * 0.55), cos(q.x * 1.3 - t * 0.45));
            c += 1.0 / (1.0 + 7.0 * abs(sin(q.x) + cos(q.y)));
          }
          c /= 3.0;
          return pow(c, 2.6) * 2.2;
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec3 twLamp = twLamps(vTwWorld, normalize(vTwNormal));
        float twLampK = clamp(dot(twLamp, vec3(0.4)), 0.0, 1.0);
        if (vTwWorld.y < 0.0) {
          float depth = -vTwWorld.y;
          float up = clamp(vTwNormal.y, 0.0, 1.0);
          float caus = twCaustic(vTwWorld.xz, uTime) * up * exp(-depth / 9.0);
          gl_FragColor.rgb += uCaustic * caus * 0.55;
          float d = 1.0 - exp(-depth / (11.0 * uTwClarity));
          vec3 waterCol = mix(uShallow, uDeep, smoothstep(0.0, 1.0, depth / (28.0 * uTwClarity)));
          float clarity = mix(1.0, 0.6, uDive) * (1.0 - 0.75 * twLampK);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, waterCol, clamp((0.1 + d * 0.8) * clarity, 0.0, 0.94));
          // Murky water (night) also dims what is down there, except inside a lamp's pool.
          gl_FragColor.rgb *= 1.0 - clamp((1.0 - uTwClarity) * 0.8, 0.0, 0.6) * (1.0 - twLampK) * smoothstep(0.0, 2.0, depth);
        }
        gl_FragColor.rgb += diffuseColor.rgb * twLamp;`);
  };
  mat.customProgramCacheKey = () => 'tw-' + key + '-' + mat.type;
}
