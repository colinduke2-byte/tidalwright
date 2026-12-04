// Tidewright: the sky above the sea. One gradient shared by the sky dome and by the water's reflection, so the two
// meet at the horizon without a line.
//   SKY_GLSL        GLSL chunk: uniforms + `vec3 twSky(vec3 dir)` (dir = unit view direction, y up). Colour at the horizon is
//                   uHzCol, which is also the haze colour of the water and of scene.fog; overhead it is uZenCol; around the
//                   sun (or moon) the glow colour uGlowCol spreads, strongest low down at the sun's azimuth.
//   createSkyDome(scene, shared?) -> { mesh, uniforms }   (shared: { hz, zen, glow, glowK, disc, discK, sun } uniform objects)
// The dome is one small sphere that follows the camera's rotation only, drawn first, no depth: nothing allocates per frame.
import * as THREE from 'three';

export const SKY_GLSL = /* glsl */`
  uniform vec3 uHzCol, uZenCol, uGlowCol, uSkySun;
  uniform float uGlowK, uBandK;
  vec3 twSky(vec3 d) {
    float el = max(d.y, 0.0);
    float k = 1.0 - exp(-el * 3.8);                                     // fast rise out of the haze, slow towards the zenith
    vec3 c = mix(uHzCol, uZenCol, pow(k, 1.15));
    float sd = max(dot(d, uSkySun), 0.0);
    float az = max(dot(normalize(d.xz + 1e-5), normalize(uSkySun.xz + 1e-5)), 0.0);
    float low = exp(-el * 4.5);                                          // hugs the horizon
    float g = pow(sd, 4.0) * 0.30 + pow(sd, 20.0) * 0.42 + pow(sd, 160.0) * 0.5 + az * az * az * low * 0.50;
    c = mix(c, uGlowCol, clamp(g * uGlowK, 0.0, 0.92));
    // a lighter band of haze just above the horizon: the sea's haze reaches the horizon colour exactly, and the sky climbs
    // out of it through this soft glow, so the two part without a line (and still part at night)
    float band = exp(-el * 9.0);
    return c + uGlowCol * (band * uBandK * 0.35);
  }
  vec3 twHorizon(vec3 v) { return twSky(normalize(vec3(-v.x, 0.0, -v.z) + vec3(1e-4, 0.0, 0.0))); }   // the sky at the horizon, seen through the line of sight v (from the sea to the camera)
`;

export function createSkyDome(scene, shared = {}) {
  // `shared` may hold the water's own uniform objects (ocean.look): the dome and the sea then read the very same values.
  const u = {
    uHzCol: shared.hz || { value: new THREE.Color('#8cc8dc') }, uZenCol: shared.zen || { value: new THREE.Color('#4a9cc8') },
    uGlowCol: shared.glow || { value: new THREE.Color('#fff1d6') }, uSkySun: shared.sun || { value: new THREE.Vector3(0, 1, 0) },
    uGlowK: shared.glowK || { value: 0.2 }, uBandK: shared.bandK || { value: 0.2 }, uDiscCol: shared.disc || { value: new THREE.Color('#fff1d6') }, uDiscK: shared.discK || { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vDir;
      void main() { vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }`,
    fragmentShader: /* glsl */`${SKY_GLSL}
      uniform vec3 uDiscCol; uniform float uDiscK; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = twSky(d);
        float sd = dot(d, uSkySun);
        float disc = smoothstep(0.99935, 0.99965, sd) * uDiscK;       // a soft stylised disc, about 2 degrees across
        c = mix(c, uDiscCol, disc);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -101; mesh.name = 'tw-sky-dome'; scene.add(mesh);
  return { mesh, uniforms: u };
}
