// Tidewright: the marks feet leave. On sand a pressed print with a lit rim, that the wash takes near the water and the wind fills
// higher up; on a deck, a quay or a floor the dark wet print of someone who has just come out of the sea, drying from its edges in.
// It only darkens (and the rim is a share of the light that is there), so it never glows. One small instanced mesh on the ground and
// one that sails with the boat, each drawn only while it holds a mark; nothing runs between steps but a clock.
//   const m = createFootmarks({ scene, boat, ground })     ground(x, z): the land's height
//   m.step(x, y, z, yaw, side, kind, soak)       kind: 'sand' | 'snow' | 'deck' (aboard) | 'floor'; side: +1 left, -1 right; soak 0..1
//   m.update(t)
import * as THREE from 'three';
import { onShift } from './origin.js';
import { SHARED } from './shared.js';
import { snowUnder } from './cold-rock.js';

const N = 120;
export const MARKS = { sand: 100, snow: 150, wash: 14, wet: 30, n: N };   // s a print lasts: dry sand, sand the sea washes over, a wet print
function material() {
  return new THREE.ShaderMaterial({
    name: 'tw-footmarks', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    uniforms: { uT: { value: 0 }, uSun: SHARED.sunDir },
    vertexShader: /* glsl */`
      attribute vec4 aM; uniform float uT; uniform vec3 uSun; varying vec2 vP; varying vec3 vM; varying vec3 vL;   // born, life, kind (0 sand, 1 wet), strength
      void main() { vP = position.xz; vL = uSun * mat3(instanceMatrix);   /* the light in the print's own frame */ float u = clamp((uT - aM.x) / aM.y, 0.0, 1.0); vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vM = vec3(u, aM.z, aM.w * (1.0 - smoothstep(22.0, 38.0, -mv.z))); if (u >= 1.0 || vM.z <= 0.01) mv.xyz = vec3(0.0, 0.0, 9.0); else mv.xyz *= 1.0 - 0.07 / max(length(mv.xyz), 0.5);   // (a little nearer along the eye's own ray: the drawn sand stands a few centimetres off the height it is asked for)
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying vec3 vM; varying vec3 vL;
      // the sole of a sandal, in metres from its middle (toes at +z): broad at the ball, waisted, round at the heel; 1 on its outline
      float sole(vec2 p) {
        float k = clamp((p.y + 0.125) / 0.25, 0.0, 1.0), hw = 0.034 + 0.016 * smoothstep(0.35, 0.78, k) - 0.007 * exp(-pow(abs((k - 0.38) / 0.16), 2.0)), cx = 0.006 * sin(3.1416 * k);
        float over = max(abs(p.y) - 0.125 + hw * 0.9, 0.0); return length(vec2(p.x - cx, over)) / hw;
      }
      float tread(vec2 p, float f) { return smoothstep(0.25, 0.75, 0.5 + 0.5 * sin(p.y * 260.0 + 9.0 * p.x * p.x * 40.0)) * (1.0 - smoothstep(0.6, 0.85, f)); }   // the ribs under it
      void main() {
        vec2 p = vP; float f = sole(p), w = fwidth(f) + 0.12, u = vM.x, a; vec3 c;
        if (vM.y < 0.5 || vM.y > 1.5) {
          // pressed into soft sand: a floor a little darker, the wall on the light's side in shade and the far wall lit, a low bank pushed up round it
          vec2 sl = vL.xz; float ll = length(sl); sl = ll > 0.05 ? sl / ll : vec2(0.0); float low = 1.0 - smoothstep(0.35, 0.95, abs(vL.y));
          float q = sole(p + sl * 0.013), in1 = 1.0 - smoothstep(1.0 - w, 1.0 + w, f), bank = (1.0 - in1) * (1.0 - smoothstep(1.15, 1.7, f));
          float wall = clamp((q - f) * 1.6, -1.0, 1.0), soft = 1.0 - 0.75 * u;                       // (+: the light comes over this edge)
          float dark = (in1 * (0.3 + 0.05 * tread(p, f) * (1.0 - u) + 0.42 * max(wall, 0.0) * (0.5 + 0.5 * low)) + bank * 0.2 * max(-wall, 0.0)) * soft, lit = (in1 * 0.42 * max(-wall, 0.0) + bank * 0.36 * max(wall, 0.0)) * soft;
          a = max(dark, lit); c = mix(vec3(0.16, 0.11, 0.06), vec3(0.93, 0.83, 0.62) * clamp(0.25 + vL.y, 0.12, 0.9), lit / max(lit + dark, 1e-3)); a *= 1.0 - smoothstep(0.55, 1.0, u);
          if (vM.y > 1.5) { c = mix(vec3(0.34, 0.45, 0.62), vec3(0.93, 0.97, 1.0) * clamp(0.35 + vL.y, 0.12, 1.0), lit / max(lit + dark, 1e-3)); a *= 1.25; }   // in snow: a blue hollow with a bright bank
        }
        else { float e = 1.05 - 0.9 * u * u; a = (1.0 - smoothstep(e - w - 0.25 * u, e + w, f)) * (0.27 + 0.05 * tread(p, f) * (1.0 - u)) * (1.0 - smoothstep(0.7, 1.0, u)); c = vec3(0.05, 0.06, 0.08); }
        a *= vM.z; if (a < 0.01) discard; gl_FragColor = vec4(c, a);
      }`,
  });
}
export function createFootmarks({ scene, boat = null, ground, sea = null }) {   // sea(x, z, t): the water there (the wave that takes a print away)
  const geo0 = new THREE.PlaneGeometry(0.15, 0.34).rotateX(-Math.PI / 2), mat = material(); let T = 0;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), mir = new THREE.Vector3(-1, 1, 1);
  const pool = (parent, name) => {
    const g = geo0.clone(), a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aM', a);
    const m = new THREE.InstancedMesh(g, mat, N); m.name = name; m.count = 0; m.visible = false; m.frustumCulled = false; m.renderOrder = 1; m.castShadow = m.receiveShadow = false; parent.add(m);
    return { m, a, i: 0, till: 0 };
  };
  const land = pool(scene, 'tw-footmarks'), deck = boat && boat.group ? pool(boat.group, 'tw-footmarks-deck') : null; land.m.userData.twOrigin = true;
  function put(P, x, y, z, yaw, side, kind, life, k) {
    q2.setFromAxisAngle(up, yaw); q.setFromUnitVectors(up, nrm).multiply(q2); M.compose(pos.set(x, y, z), q, side > 0 ? mir : one);
    const i = P.i; P.i = (i + 1) % N; P.m.setMatrixAt(i, M); P.m.instanceMatrix.needsUpdate = true; P.a.setXYZW(i, T, life, kind, k); if (P === land) wash[i] = null; P.a.needsUpdate = true;
    P.m.count = Math.max(P.m.count, i + 1); P.m.visible = true; P.till = Math.max(P.till, T + life);
    return i;
  }
  const wash = new Array(N).fill(null); let turn = 0;
  const api = {
    land, deck, ground, stats: { steps: 0 },
    step(x, y, z, yaw, side, kind, soak = 0) {
      const ox = Math.cos(yaw) * side * 0.085, oz = -Math.sin(yaw) * side * 0.085; x += ox; z += oz;
      if (kind === 'sand' || kind === 'snow') {
        const e = 0.25, snow = kind === 'snow', h = ground(x, z), gx = (ground(x + e, z) - ground(x - e, z)) / (2 * e), gz = (ground(x, z + e) - ground(x, z - e)) / (2 * e); if (gx * gx + gz * gz > (snow ? 0.6 : 0.2) || h < -0.02) return false;   // (rock and steep ground keep no print; nor does the seabed)
        nrm.set(-gx, 1, -gz).normalize(); const i = put(land, x, h + 0.012, z, yaw, side, snow ? 2 : 0, snow ? MARKS.snow : h < 0.2 ? MARKS.wash : MARKS.sand, h < 0.6 ? 1 : 0.75), gl = Math.hypot(gx, gz) || 1;
        if (sea && !snow && h < 0.55) wash[i] = { x: x - gx / gl * 2.5, z: z - gz / gl * 2.5, h, t: T }; else wash[i] = null;   // (the sea a step or two down the beach)
      } else {
        if (!(soak > 0.12)) return false; nrm.copy(up);
        if (kind === 'deck' && deck) { boat.group.worldToLocal(pos.set(x, y, z)); put(deck, pos.x, pos.y + 0.012, pos.z, yaw - boat.heading, side, 1, MARKS.wet, Math.min(1, soak * 1.4)); }
        else put(land, x, y + 0.012, z, yaw, side, 1, MARKS.wet, Math.min(1, soak * 1.4));
      }
      api.stats.steps++; return true;
    },
    update(t) { if (t < T - 1) { for (const P of [land, deck]) if (P) { P.m.count = 0; P.i = 0; P.till = 0; P.m.visible = false; } } T = t; mat.uniforms.uT.value = t;
      // the next wave that runs up this far smooths the sand again: a sixth of the prints are asked each frame
      if (sea && land.m.visible) for (let i = turn = (turn + 1) % 6; i < land.m.count; i += 6) { const q = wash[i]; if (!q || t - q.t < 1.2) continue; if (sea(q.x, q.z, t) * 1.4 + 0.04 > q.h) { const A = land.a.array, u = Math.min(0.5, (t - A[i * 4]) / A[i * 4 + 1]), L = 1.1 / (1 - u); A[i * 4] = t - u * L; A[i * 4 + 1] = L; land.a.needsUpdate = true; wash[i] = null; } }
       for (const P of [land, deck]) if (P && P.m.visible && t > P.till) { P.m.visible = false; P.m.count = 0; P.i = 0; } },
    shift(dx, dz) { const A = land.m.instanceMatrix.array; for (let i = 0; i < land.m.count; i++) { A[i * 16 + 12] -= dx; A[i * 16 + 14] -= dz; } land.m.instanceMatrix.needsUpdate = true; for (const q of wash) if (q) { q.x -= dx; q.z -= dz; } },
    /** someone else's step (a co-op friend): on sand if that is what is there, else a wet print on what they walk on. */
    walk(x, y, z, yaw, side, soak) { const g = ground(x, z); return y - g < 0.15 && snowUnder(g) ? api.step(x, g, z, yaw, side, 'snow') : y - g < 0.15 && g < 1.6 ? api.step(x, g, z, yaw, side, 'sand') : api.step(x, y, z, yaw, side, 'floor', soak); },
  };
  api.offShift = onShift(api.shift, 'footmarks');
  return api;
}
