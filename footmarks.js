// Tidewright: the marks feet leave. On sand a pressed print with a lit rim, that the wash takes near the water and the wind fills
// higher up; on a deck, a quay or a floor the dark wet print of someone who has just come out of the sea, drying from its edges in.
// It only darkens (and the rim is a share of the light that is there), so it never glows. One small instanced mesh on the ground and
// one that sails with the boat, each drawn only while it holds a mark; nothing runs between steps but a clock.
//   const m = createFootmarks({ scene, boat, ground })     ground(x, z): the land's height
//   m.step(x, y, z, yaw, side, kind, soak)       kind: 'sand' | 'deck' (aboard) | 'floor'; side: +1 left, -1 right; soak 0..1
//   m.update(t)
import * as THREE from 'three';
import { onShift } from './origin.js';

const N = 120;
export const MARKS = { sand: 100, wash: 14, wet: 30, n: N };   // s a print lasts: dry sand, sand the sea washes over, a wet print
function material() {
  return new THREE.ShaderMaterial({
    name: 'tw-footmarks', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { uT: { value: 0 } },
    vertexShader: /* glsl */`
      attribute vec4 aM; uniform float uT; varying vec2 vP; varying vec3 vM;   // born, life, kind (0 sand, 1 wet), strength
      void main() { vP = position.xz; float u = clamp((uT - aM.x) / aM.y, 0.0, 1.0); vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vM = vec3(u, aM.z, aM.w * (1.0 - smoothstep(22.0, 38.0, -mv.z))); if (u >= 1.0 || vM.z <= 0.01) mv.xyz = vec3(0.0, 0.0, 9.0); else mv.xyz *= 1.0 - 0.07 / max(length(mv.xyz), 0.5);   // (a little nearer along the eye's own ray: the drawn sand stands a few centimetres off the height it is asked for)
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying vec3 vM;
      float el(vec2 p, vec2 c, vec2 r) { return length((p - c) / r); }
      void main() {
        // a bare sole: the ball, the waist, the heel and five toes, in metres from its middle (toes at +z)
        vec2 p = vP; float f = min(min(el(p, vec2(-0.004, 0.045), vec2(0.042, 0.055)), el(p, vec2(0.010, -0.015), vec2(0.026, 0.065))), el(p, vec2(0.0, -0.088), vec2(0.031, 0.037)));
        for (int i = 0; i < 5; i++) { float k = float(i); f = min(f, el(p, vec2(-0.034 + 0.0165 * k, 0.118 - 0.0042 * k * k * 0.75), vec2(0.0115 - 0.001 * k, 0.0135 - 0.0012 * k))); }
        float w = fwidth(f) + 0.12, u = vM.x, a; vec3 c;
        if (vM.y < 0.5) { float in1 = 1.0 - smoothstep(1.0 - w, 1.0 + w, f), rim = smoothstep(1.0, 1.15, f) * (1.0 - smoothstep(1.2, 1.6, f)) * step(0.0, p.y + p.x);
          a = max(in1 * 0.38, rim * 0.16); c = rim > in1 ? vec3(0.62, 0.55, 0.42) : vec3(0.16, 0.11, 0.06); a *= 1.0 - smoothstep(0.55, 1.0, u); }
        else { float e = 1.05 - 0.9 * u * u; a = (1.0 - smoothstep(e - w - 0.25 * u, e + w, f)) * 0.36 * (1.0 - smoothstep(0.7, 1.0, u)); c = vec3(0.05, 0.06, 0.08); }
        a *= vM.z; if (a < 0.01) discard; gl_FragColor = vec4(c, a);
      }`,
  });
}
export function createFootmarks({ scene, boat = null, ground }) {
  const geo0 = new THREE.PlaneGeometry(0.13, 0.32).rotateX(-Math.PI / 2), mat = material(); let T = 0;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), mir = new THREE.Vector3(-1, 1, 1);
  const pool = (parent, name) => {
    const g = geo0.clone(), a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aM', a);
    const m = new THREE.InstancedMesh(g, mat, N); m.name = name; m.count = 0; m.visible = false; m.frustumCulled = false; m.renderOrder = 1; m.castShadow = m.receiveShadow = false; parent.add(m);
    return { m, a, i: 0, till: 0 };
  };
  const land = pool(scene, 'tw-footmarks'), deck = boat && boat.group ? pool(boat.group, 'tw-footmarks-deck') : null; land.m.userData.twOrigin = true;
  function put(P, x, y, z, yaw, side, kind, life, k) {
    q2.setFromAxisAngle(up, yaw); q.setFromUnitVectors(up, nrm).multiply(q2); M.compose(pos.set(x, y, z), q, side > 0 ? mir : one);
    const i = P.i; P.i = (i + 1) % N; P.m.setMatrixAt(i, M); P.m.instanceMatrix.needsUpdate = true; P.a.setXYZW(i, T, life, kind, k); P.a.needsUpdate = true;
    P.m.count = Math.max(P.m.count, i + 1); P.m.visible = true; P.till = Math.max(P.till, T + life);
  }
  const api = {
    land, deck, stats: { steps: 0 },
    step(x, y, z, yaw, side, kind, soak = 0) {
      const ox = Math.cos(yaw) * side * 0.085, oz = -Math.sin(yaw) * side * 0.085; x += ox; z += oz;
      if (kind === 'sand') {
        const e = 0.25, h = ground(x, z), gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e); if (gx * gx + gz * gz > 0.2 || h < -0.02) return false;   // (rock and steep ground keep no print; nor does the seabed)
        nrm.set(-gx, 1, -gz).normalize(); put(land, x, h + 0.012, z, yaw, side, 0, h < 0.35 ? MARKS.wash : MARKS.sand, h < 0.6 ? 1 : 0.75);
      } else {
        if (!(soak > 0.12)) return false; nrm.copy(up);
        if (kind === 'deck' && deck) { boat.group.worldToLocal(pos.set(x, y, z)); put(deck, pos.x, pos.y + 0.012, pos.z, yaw - boat.heading, side, 1, MARKS.wet, Math.min(1, soak * 1.4)); }
        else put(land, x, y + 0.012, z, yaw, side, 1, MARKS.wet, Math.min(1, soak * 1.4));
      }
      api.stats.steps++; return true;
    },
    update(t) { if (t < T - 1) { for (const P of [land, deck]) if (P) { P.m.count = 0; P.i = 0; P.till = 0; P.m.visible = false; } } T = t; mat.uniforms.uT.value = t; for (const P of [land, deck]) if (P && P.m.visible && t > P.till) { P.m.visible = false; P.m.count = 0; P.i = 0; } },
    shift(dx, dz) { const A = land.m.instanceMatrix.array; for (let i = 0; i < land.m.count; i++) { A[i * 16 + 12] -= dx; A[i * 16 + 14] -= dz; } land.m.instanceMatrix.needsUpdate = true; },
  };
  api.offShift = onShift(api.shift, 'footmarks');
  return api;
}
