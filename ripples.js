// Tidewright water rings (Phase 9, wave 2 G): rings spreading on the sea where an animal breaks the surface (a turtle
// coming up to breathe, a flying fish leaving or touching the water, a ray or a tuna landing from a leap) and small rings
// round the legs of wading birds. One instanced quad per ring in one mesh (one draw call, 2 triangles a ring), drawn just
// after the sea. Each ring rides the waves (its height follows the sea under its centre) and fades as it spreads.
//
// API: const ripples = createRipples({ scene, ocean, camera })
//   ripples.add(x, z, size = 1, mode = 'ring')   mode: 'ring' | 'splash' | 'wade' (life and size from SURFACE.ripples)
//   ripples.soft(x, z, r, life = 1.4, k = 1)    small waves running out to r metres, k: how plain they are (0..1) (watertouch.js)
//                                               (y: the level of a pool or a lake that is not the sea)
//   ripples.update(dt, t)                        once a frame (t: the clock the sea's heightAt uses; without it, its own)
//   ripples.stats                                { live, added, dropped }
//   ripples.shift(dx, dz)                        the origin moved (origin.js; registered with onShift on creation)
import * as THREE from 'three';
import { SURFACE } from './surfacelife-rules.js';
import { onShift, shiftInstances } from './origin.js';   // Phase 11: the moving origin (places here are local metres)

const R = SURFACE.ripples;
const MODES = { ring: 0, splash: 1, wade: 2, soft: 3 };   // soft: the small waves round a person, an oar, a float: two or three low swells with a lit and a shaded side, never a white hoop

function ringMaterial() {
  return new THREE.ShaderMaterial({
    name: 'tw-ripples',
    transparent: true, depthWrite: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uCol: { value: new THREE.Color(0.93, 0.97, 1.0) } }]),
    vertexShader: /* glsl */`
      attribute vec4 aRing;   // born, life, size, mode
      uniform float uTime;
      varying vec2 vUv; varying float vU; varying float vMode; varying float vSeed;
      #include <fog_pars_vertex>
      void main() {
        float u = clamp((uTime - aRing.x) / aRing.y, 0.0, 1.0);
        float grow = aRing.w > 0.5 && aRing.w < 1.5 ? 0.35 + 1.1 * sqrt(u) : 0.25 + 1.6 * sqrt(u);
        vec3 p = vec3(position.x, 0.0, position.y) * aRing.z * grow;
        vUv = position.xy; vU = u; vMode = aRing.w; vSeed = fract(aRing.x * 7.31) * 6.283;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vUv; varying float vU; varying float vMode; varying float vSeed; uniform vec3 uCol;
      #include <fog_pars_fragment>
      void main() {
        float d = length(vUv);
        if (d > 1.0) discard;
        if (vMode > 2.5) {   // a short train of waves behind its front, each crest lit on one side of the circle and shaded on the other
          float w = max(fwidth(d), 0.001), keep = 1.0 - smoothstep(0.05, 0.2, w), an2 = atan(vUv.y, vUv.x), wob = 0.02 * sin(an2 * 3.0 + vSeed) + 0.012 * sin(an2 * 7.0 - vSeed * 1.7);
          float q = d + wob, env = (1.0 - smoothstep(0.9, 0.98, q)) * smoothstep(0.15 + 0.35 * vU, 0.75, q), s = sin((0.95 - q) * 27.0) * env * keep, face = 0.5 + 0.5 * sin(an2 + vSeed * 0.2 + 0.7);
          float lit = max(s, 0.0) * (0.35 + 0.65 * face), dim = max(-s, 0.0) * (1.0 - 0.6 * face), k = fract(vMode) * (1.0 - vU) * (1.0 - vU * vU), a = (lit * 0.55 + dim * 0.28) * k * 1.1;
          if (a < 0.008) discard;
          gl_FragColor = vec4(uCol * mix(vec3(0.10, 0.22, 0.30), vec3(0.95), lit * 0.55 / max(lit * 0.55 + dim * 0.28, 1e-3)), a);
          #include <fog_fragment>
          return;
        }
        // a ring: a bright band at the edge, a fainter second ring inside it; a splash also fills its middle with foam at first
        float band = smoothstep(0.80, 0.93, d) * (1.0 - smoothstep(0.93, 1.0, d));
        float inner = smoothstep(0.48, 0.56, d) * (1.0 - smoothstep(0.56, 0.64, d)) * 0.45;
        float foam = vMode > 0.5 && vMode < 1.5 ? (1.0 - smoothstep(0.0, 0.7, d)) * (1.0 - smoothstep(0.0, 0.45, vU)) * 0.8 : 0.0;
        // never a closed hoop: the crest catches the light in pieces, and the pieces part as it widens
        float an = atan(vUv.y, vUv.x), br = 0.5 + 0.5 * sin(an * 3.0 + vSeed) * sin(an * 5.0 - vSeed * 2.3 + 1.0); br = smoothstep(0.12 + 0.35 * vU, 0.6 + 0.3 * vU, br);
        band *= br; inner *= br;
        float a = (band + inner + foam) * pow(1.0 - vU, 1.6) * (vMode > 1.5 ? 0.55 : 0.7);
        if (a < 0.01) discard;
        gl_FragColor = vec4(uCol, a);
        #include <fog_fragment>
      }`,
  });
}

export function createRipples({ scene, ocean = null, camera = null } = {}) {
  const cap = R.cap;
  const geo = new THREE.PlaneGeometry(2, 2);   // in x, y; the shader lays it flat
  const ring = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); ring.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aRing', ring);
  const mat = ringMaterial();
  const lit = ocean && ocean.sprayFx && ocean.sprayFx.drops && ocean.sprayFx.drops.material.uniforms.uCol; if (lit) mat.uniforms.uCol.value = lit.value;   // white water takes the light of the hour (sky.js tints it)
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.name = 'surface-ripples'; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
  mesh.renderOrder = 2.1;   // (after the pools and lakes, which draw at 2 and hid the rings on them)
  mesh.count = 0; mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (scene) scene.add(mesh);
  const M = mesh.instanceMatrix.array, A = ring.array;
  for (let i = 0; i < cap; i++) { const o = i * 16; M[o] = M[o + 5] = M[o + 10] = M[o + 15] = 1; M[o + 13] = -9999; }
  // ring slots: x, z, end time (0 free)
  const Y = new Float32Array(cap).fill(NaN), X = new Float32Array(cap), Z = new Float32Array(cap), END = new Float64Array(cap);
  let clock = 0, live = 0, next = 0;
  const stats = { live: 0, added: 0, dropped: 0, tris: 2 };
  const H = (x, z) => (ocean && ocean.heightAt ? ocean.heightAt(x, z, clock) : 0);

  /** Small waves running out to r metres from (x, z) over `life` s. k: how plain (0..1). */
  function soft(x, z, r, life = 1.4, k = 1, y = NaN) { const ok = add(x, z, r / 1.85, 'soft', life, k); if (ok) Y[(next + cap - 1) % cap] = y; return ok; }
  function add(x, z, size = 1, mode = 'ring', lifeS = 0, k = 1) {
    if (camera) { const dx = x - camera.position.x, dz = z - camera.position.z; if (dx * dx + dz * dz > R.near * R.near) return false; }
    const m = MODES[mode] ?? 0, spec = R[mode] || R.ring;
    // the next free slot; when all are in use, the oldest ring makes way
    let i = -1;
    for (let k = 0; k < cap; k++) { const j = (next + k) % cap; if (END[j] <= clock) { i = j; break; } }
    if (i < 0) { let old = 0; for (let k = 1; k < cap; k++) if (END[k] < END[old]) old = k; i = old; stats.dropped++; }
    next = (i + 1) % cap;
    const life = lifeS > 0 ? lifeS : spec.life * (0.85 + 0.3 * ((i * 0.618) % 1));
    X[i] = x; Z[i] = z; Y[i] = NaN; END[i] = clock + life;
    A[i * 4] = clock; A[i * 4 + 1] = life; A[i * 4 + 2] = m === 3 ? size : spec.size * size; A[i * 4 + 3] = m === 3 ? 3 + 0.98 * Math.min(1, Math.max(0.02, k)) : m;
    const o = i * 16; M[o + 12] = x; M[o + 13] = H(x, z) + 0.04; M[o + 14] = z;
    ring.needsUpdate = true; stats.added++;
    return true;
  }

  function update(dt, t) {
    // the game's own clock when it is given (so each ring rides the same wave phase as the sea), else our own
    if (t != null && isFinite(t)) { if (t < clock - 1) END.fill(0); clock = t; } else clock += Math.min(Math.max(dt, 0), 0.1);
    mat.uniforms.uTime.value = clock;
    // under the water the rings are not drawn (they belong to the top of the sea)
    const under = camera && camera.position.y < H(camera.position.x, camera.position.z) - 0.05;
    live = 0; let hi = 0;
    for (let i = 0; i < cap; i++) {
      const o = i * 16;
      if (END[i] > clock) { live++; hi = i + 1; M[o + 13] = (Y[i] === Y[i] ? Y[i] : H(X[i], Z[i])) + 0.04; }
      else if (M[o + 13] > -9000) { M[o + 13] = -9999; END[i] = 0; }
    }
    mesh.count = hi; mesh.visible = live > 0 && !under;
    if (live) mesh.instanceMatrix.needsUpdate = true;
    stats.live = live;
  }

  // The origin moved (origin.js, Phase 11): every ring slot and where it is drawn (all slots: a free one is overwritten whole).
  function shift(dx, dz) {
    for (let i = 0; i < cap; i++) { X[i] -= dx; Z[i] -= dz; }
    shiftInstances(mesh, dx, dz, cap);
  }
  const offShift = onShift(shift, 'ripples');
  return { mesh, add, soft, update, stats, shift, offShift, get clock() { return clock; } };
}
