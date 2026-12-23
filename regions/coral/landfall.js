// Tidewright: Ringwater as it is raised from the open sea. A low ring shows from three or four miles by what stands over it and round it long before its
// palms do: a cloud that stays while the others drift, green underneath from the light of the lagoon; the swell breaking white along the
// whole outer reef; terns over the pass; the village's canoes working outside it by day.
//   landfallSteps(ctx) -> a generator (systems.js), its value { update, hide, dispose, stats }
//   canoeAt(i, t) -> where one is (pure, from the game clock, as boats.js does it: the same for every player)
// Drawn from above the water only. The cloud is one of the sky's own (clouds.js's texture and colours), the breakers are surf.js's.
import * as THREE from 'three';
import { SHARED } from '../../shared.js';
import { SEA } from '../../sealevel.js';
import { mulberry, sm, TAU } from '../../islands/common.js';
import { createSurf } from '../../surf.js';
import { createRide } from '../../boatride.js';
import { sharedDay } from '../../net.js';
import { ISLANDS } from './layout.js';
import { ringPlan } from './islands/plan.js';
import { buildFarOutrigger, rounded, DAY } from './boats.js';

const RW = ISLANDS.find((I) => I.kind === 'ringatoll'), P = ringPlan(RW), G = P.gate;
export const LANDFALL = { cloudBase: 330, cloudTop: 640, cloudWide: 1500, behind: 1500, birds: 34, sectors: 10, step: 9, surfFar: 3200, seen: 9000 };

// ---- the reef's outer crest ---------------------------------------------------------------------------------------------------------
/** The crest all round, station by station (null where the pass is): the outermost place the reef comes within 1.7 m of the surface. Yields as it goes. */
export function* crestOf(ground, step = LANDFALL.step) {
  const n = Math.ceil(TAU * P.R0 / step), coarse = 5, R = [], out = [];
  for (let i = 0; i <= n; i += coarse) {
    const th = i / n * TAU, s = Math.sin(th), c = Math.cos(th), r0 = P.ringR(c, s) + P.flatW(c, s, th) + 60; let hit = NaN;
    for (let q = 0; q < 180; q += 6) if (ground(RW.x + s * (r0 - q), RW.z + c * (r0 - q)) > -1.7) { hit = r0 - q; break; }
    R.push(hit); if ((i / coarse) % 12 === 11) yield;
  }
  for (let i = 0; i < n; i++) {
    const a = R[Math.floor(i / coarse)], b = R[Math.min(R.length - 1, Math.floor(i / coarse) + 1)], th = i / n * TAU, s = Math.sin(th), c = Math.cos(th); if (!(Math.abs(a - b) < 60)) { out.push(null); continue; }
    const r = a + (b - a) * ((i % coarse) / coarse) + 1, gx = RW.x + s * r - G.x, gz = RW.z + c * r - G.z; if (Math.abs(gx * G.tx + gz * G.tz) < 80 && gx * G.nx + gz * G.nz > -300) { out.push(null); continue; }   // (the pass stays open)
    out.push({ x: RW.x + s * r, z: RW.z + c * r, nx: s, nz: c, y: -1.05 }); if (i % 200 === 199) yield;
  }
  return out;
}

// ---- the canoes: out through the pass in the morning, a day along the reef, home in the evening; the night inside --------------------------------------------
const pass = (out, along) => ({ x: G.x + G.nx * out + G.tx * along, z: G.z + G.nz * out + G.tz * along });
const CANOES = [
  { look: { hull: '#7a5434', stripe: '#d8c27e', canvas: '#e0a24a' }, path: rounded([pass(-210, 24), pass(130, 22), pass(240, 330), pass(330, 640), pass(420, 330), pass(330, -18), pass(130, -20), pass(-210, -22)], 60) },
  { look: { hull: '#34566a', stripe: '#e9dcb8', canvas: '#c5683f' }, path: rounded([pass(-300, 20), pass(110, 24), pass(300, -120), pass(260, -520), pass(400, -700), pass(480, -300), pass(300, -14), pass(110, -22), pass(-300, -26)], 60) },
];
const FROM = 5.6 * 50, TO = 18.6 * 50, _a = { x: 0, z: 0 }, _b = { x: 0, z: 0 };
export function canoeAt(i, t, out = {}) {
  const C = CANOES[i], tod = ((t % DAY) + DAY) % DAY, k = Math.min(1, Math.max(0, (tod - FROM - i * 40) / (TO - FROM - 60))), s = k * C.path.len; C.path.at(s, _a); C.path.at(s + 1.5, _b);
  out.x = _a.x; out.z = _a.z; out.yaw = Math.atan2(_b.x - _a.x, _b.z - _a.z); out.moving = k > 0 && k < 1; out.v = out.moving ? C.path.len / (TO - FROM - 60) : 0; return out;
}

// ---- the birds: white terns wheeling over the pass and its islet, one mesh, their flight worked out on the card -----------------------------------------
function terns(n) {
  const r = mulberry(5150), pos = [], bird = [], fly = [], col = [], T = [];
  const wing = (s) => [[0, 0, 0.32], [s * 0.42, 0.02, 0.1], [0, 0, -0.16], [s * 0.42, 0.02, 0.1], [s * 1, 0, -0.22], [s * 0.36, 0.01, -0.14]];
  T.push(...wing(1), ...wing(-1), [0, 0, 0.42], [0.07, 0, 0], [-0.07, 0, 0], [0.07, 0, 0], [0, 0, -0.42], [-0.07, 0, 0]);
  for (let i = 0; i < n; i++) {
    const over = r() < 0.62 ? P.gateIslet : pass(60 + 120 * r(), (r() - 0.5) * 160), cx = over.x + (r() - 0.5) * 60, cz = over.z + (r() - 0.5) * 60, R = 14 + 40 * r() * r(), y = 9 + 26 * r(), a = r() * TAU, w = (r() < 0.5 ? -1 : 1) * (5 + 3 * r()) / R, s = 1.1 + 0.5 * r(), g = 0.86 + 0.14 * r();
    for (const v of T) { pos.push(v[0] * s, v[1] * s, v[2] * s); bird.push(cx - G.x, y, cz - G.z, R); fly.push(a, w, i * 1.7); const tip = Math.abs(v[0]) > 0.9 ? 0.55 : 1; col.push(g * tip, g * tip, g * tip); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aBird', new THREE.Float32BufferAttribute(bird, 4)); geo.setAttribute('aFly', new THREE.Float32BufferAttribute(fly, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 20, 0), 420);
  return geo;
}
const LIT = 'uniform vec3 uLit, uShade, uHaze; ';
function ternMaterial(U) {
  return new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, fog: false, vertexShader: /* glsl */`attribute vec4 aBird; attribute vec3 aFly; attribute vec3 color; uniform float uT; varying vec3 vC; varying float vUp, vD;
      void main() {
        float a = aFly.x + aFly.y * uT + 0.5 * sin(uT * 0.21 + aFly.z), beat = sin(uT * 15.0 + aFly.z * 5.0) * smoothstep(-0.2, 0.5, sin(uT * 0.7 + aFly.z * 3.0)), R = aBird.w * (1.0 + 0.2 * sin(uT * 0.33 + aFly.z));
        vec3 p = position; p.y += abs(p.x) * (0.28 + 0.6 * beat);
        float s = sign(aFly.y), bank = 0.5 * s; p.xy = vec2(p.x * cos(bank) - p.y * sin(bank), p.x * sin(bank) + p.y * cos(bank));
        vec2 f = vec2(cos(a), -sin(a)) * s, q = vec2(f.y, -f.x); vec3 w = vec3(aBird.x + sin(a) * R, aBird.y + 2.5 * sin(uT * 0.4 + aFly.z * 2.0), aBird.z + cos(a) * R); w.xz += p.x * q + p.z * f; w.y += p.y;
        vC = color; vUp = clamp(0.62 + 0.5 * p.y, 0.0, 1.0); vec4 m = modelViewMatrix * vec4(w, 1.0); vD = -m.z; gl_Position = projectionMatrix * m;
      }`, fragmentShader: /* glsl */`${LIT} varying vec3 vC; varying float vUp, vD; void main() { gl_FragColor = vec4(mix(vC * mix(uShade, uLit, vUp), uHaze, 1.0 - exp(-vD / 5200.0)), 1.0);
        #include <colorspace_fragment>
      }` });
}

// ---- the cloud that stands over the lagoon ----------------------------------------------------------------------------------------------
/** The tallest bank in the sky's own texture: its rank there and the box it fills, in texture coordinates. */
export function tallBank(img) {
  const { data, width: W, height: H } = img, top = new Map();
  for (let j = 2; j < H; j += 3) for (let i = 0; i < W; i += 3) { const o = (j * W + i) * 4; if (data[o] < 90) continue; const k = data[o + 3], b = top.get(k); if (!b) top.set(k, [i, i, j, j]); else { if (i < b[0]) b[0] = i; if (i > b[1]) b[1] = i; if (j < b[2]) b[2] = j; if (j > b[3]) b[3] = j; } }
  let best = null, sc = 0; for (const [k, [a, b, c, d]] of top) { const w = b - a, h = d - c; if (w > W * 0.45 || w < 60) continue; const s = h * Math.min(1, w / 160); if (s > sc) { sc = s; best = { rank: k / 255, u0: (a - 8) / W, u1: (b + 8) / W, v0: Math.max(0, (c - 4) / H), v1: Math.min(1, (d + 8) / H) }; } }
  return best;
}
function cloudMaterial(U) {
  return new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, vertexShader: /* glsl */`uniform vec4 uCam; uniform vec3 uAt; uniform vec2 uSize; varying vec2 vUv; varying vec3 vN;
      void main() { vUv = uv; vec3 r = normalize(vec3(uCam.y, 0.0, -uCam.x)); vN = r; vec3 w = uAt + r * (position.x * uSize.x) + vec3(0.0, position.y * uSize.y, 0.0); gl_Position = (projectionMatrix * viewMatrix * vec4(w, 1.0)).xyww; }`,
    fragmentShader: /* glsl */`uniform highp sampler2DArray uTex; uniform vec4 uBox; uniform float uRank, uDay, uK, uBaseAt; uniform vec3 uSun, uLagoon; ${LIT} varying vec2 vUv; varying vec3 vN;
      void main() {
        float y = (vUv.y - uBaseAt) / (1.0 - uBaseAt), x = vUv.x * 2.0 - 1.0; vec4 o = vec4(0.0);
        if (y > 0.0) {
          vec4 q = textureLod(uTex, vec3(mix(uBox.x, uBox.z, vUv.x), mix(uBox.y, uBox.w, y), 0.0), 0.6);
          float a = smoothstep(0.2, 0.42, q.r) * step(abs(q.a - uRank), 0.012); vec3 n = vec3(q.gb * 2.0 - 1.0, 0.0); n.z = sqrt(max(0.0, 1.0 - dot(n.xy, n.xy)));
          vec3 l = normalize(vec3(dot(uSun, vN), uSun.y + 0.4, 0.25)); float k = dot(n, l), t = (0.5 * smoothstep(-0.30, 0.18, k) + 0.5 * smoothstep(0.28, 0.62, k)) * (0.62 + 0.38 * smoothstep(-0.55, 0.15, n.y));
          float under = (1.0 - smoothstep(0.0, 0.42, y)) * (0.45 + 0.55 * smoothstep(0.35, -0.75, n.y)); vec3 c = mix(uShade, uLit, t);
          c = mix(c, uLagoon * dot(mix(uShade, uLit, 0.6), vec3(0.34)), 0.78 * under * uDay);                       // the lagoon shines up under it
          o = vec4(mix(c, uHaze, 0.16 + 0.2 * (1.0 - smoothstep(0.0, 0.5, y))), a);
        }
        float g = exp(-x * x * 5.0) * smoothstep(0.0, 0.10, vUv.y) * (1.0 - smoothstep(uBaseAt * 0.55, uBaseAt * 1.9, vUv.y)) * 0.34 * uDay;   // and in the haze between the sea and the cloud
        vec3 gc = uLagoon * dot(uHaze, vec3(0.42)); o.rgb = mix(gc, o.rgb, o.a / max(o.a + g * (1.0 - o.a), 1e-4)); o.a = o.a + g * (1.0 - o.a);
        if (o.a < 0.004) discard; gl_FragColor = vec4(o.rgb, o.a * uK);
        #include <colorspace_fragment>
      }` });
}

export function* landfallSteps(ctx = {}) {
  const { scene = null, camera = null, world = null, ocean = null, state = null } = ctx, stats = { surf: 0, tris: 0, cloud: false, birds: 0 };
  if (!scene || !camera || !world || typeof world.groundAt !== 'function') return { update() {}, hide() {}, dispose() {}, stats };
  const root = new THREE.Group(); root.name = 'coral-landfall'; scene.add(root); let hidden = false; const surfs = [];
  // the breakers, a tenth of the ring to a mesh (one or two are in view at a time)
  if (ocean && ocean.uniforms) {
    const C = yield* crestOf((x, z) => world.groundAt(x, z)), n = Math.ceil(C.length / LANDFALL.sectors);
    for (let i = 0; i < LANDFALL.sectors; i++) { const l = C.slice(i * n, (i + 1) * n + 1), part = l.map((p) => p || { x: NaN }); if (!l.some(Boolean)) continue;
      const s = createSurf({ scene: root, ocean, world: { reefApi: { crestLine: () => part.map((p) => (Number.isFinite(p.x) ? p : { ...FAR })) }, groundAt: () => -1.05 }, corals: null }); if (!s.meshes.length) { s.dispose(); continue; }
      const m = s.meshes[0], U = s.material.userData.uniforms; m.name = 'coral-landfall-surf-' + i; U.uSurfA.value.set(0.05, 0.32, U.uSurfA.value.z, 0.8); U.uSurfB.value.y = 0.8; U.uSurfB.value.z = 0.45; s.U = U;   // (the open sea's swell stands higher on this reef than on a bay's, and wraps round to its lee)
      s.at = m.geometry.boundingSphere.center; s.r = m.geometry.boundingSphere.radius; surfs.push(s); stats.surf += s.stats.triangles; yield; }
  }
  const look = ocean && ocean.look, cl = look && look.cloud, one = (h) => ({ value: new THREE.Color(h) }), uLit = cl ? cl.uCloudLit : one('#ffffff'), uShade = cl ? cl.uCloudShade : one('#a9c4dc'), uHaze = look && look.fogCol ? look.fogCol : one('#8cc8dc'), uT = SHARED.time;
  const birds = new THREE.Mesh(terns(LANDFALL.birds), ternMaterial({ uT, uLit, uShade, uHaze })); birds.name = 'coral-landfall-terns'; birds.position.set(G.x, 0, G.z); birds.updateMatrix(); root.add(birds); stats.birds = LANDFALL.birds; yield;
  let cloud = null, CU = null; const bank = cl && cl.uCloudTex && cl.uCloudTex.value && cl.uCloudTex.value.image ? tallBank(cl.uCloudTex.value.image) : null; yield;
  if (bank) {
    CU = { uTex: cl.uCloudTex, uBox: { value: new THREE.Vector4(bank.u0, bank.v0, bank.u1, bank.v1) }, uRank: { value: bank.rank }, uDay: { value: 1 }, uK: { value: 1 }, uBaseAt: { value: LANDFALL.cloudBase / (LANDFALL.cloudBase + LANDFALL.cloudTop) }, uSun: SHARED.sunDir, uLagoon: { value: new THREE.Color('#5fe6d2').multiplyScalar(1.35) }, uLit, uShade, uHaze, uCam: { value: new THREE.Vector4(0, 1, 0, 0) }, uAt: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector2(LANDFALL.cloudWide * 2, LANDFALL.cloudBase + LANDFALL.cloudTop) } };
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, 0.5, 0); cloud = new THREE.Mesh(g, cloudMaterial(CU)); cloud.name = 'coral-landfall-cloud'; cloud.frustumCulled = false; cloud.renderOrder = -90; root.add(cloud); stats.cloud = true; yield;
  }
  const canoes = []; for (let i = 0; i < CANOES.length; i++) { const m = buildFarOutrigger(CANOES[i].look, true); m.name = 'coral-landfall-canoe-' + i; root.add(m); canoes.push({ m, ride: createRide('outrigger', 3.7, 1.2), w: {} }); yield; }
  root.traverse((o) => { o.castShadow = false; }); let T = 0;
  const clockT = () => (state && state.g && Number.isFinite(state.g.day) && Number.isFinite(state.g.time) ? (sharedDay(ctx.net, state.g.day, state.g.time, DAY) - 1) * DAY + state.g.time : T);
  return {
    stats, root, canoes,
    update(dt = 0) {
      T += dt; const p = camera.position, dx = p.x - RW.x, dz = p.z - RW.z, d = Math.hypot(dx, dz), on = !hidden && p.y > SEA.y - 0.3 && d < LANDFALL.seen; root.visible = on; if (!on) return;
      let hs = 0; if (surfs.length) { const A = ocean.uniforms.uWaveA.value, n = ocean.uniforms.uWaveN.value; for (let i = 0; i < n; i++) hs += A[i].w * A[i].w; hs = Math.max(0.12, 2.8 * Math.sqrt(hs)); }   // (surf.js's own swell height)
      const lip = Math.max(0.6, 1.7 / hs), spl = Math.max(0.4, 1.3 / hs);   // even on a calm day the ocean's long swell stands up a good metre here before it falls; in a gale no higher than elsewhere
      for (const s of surfs) { s.root.visible = Math.hypot(p.x - s.at.x, p.z - s.at.z) < LANDFALL.surfFar + s.r; const C = s.U.uSurfC.value; C.x = lip; C.y = spl; C.z = 0.3 * spl; }
      const sun = SHARED.sunDir.value.y, day = sm(0.02, 0.35, sun) * (1 - SHARED.night.value); birds.visible = day > 0.05 && Math.hypot(p.x - G.x, p.z - G.z) < 2600;
      if (cloud) {   // it stands beyond the far side of the lagoon from wherever she looks, so its foot lies on the lagoon's far rim; ashore and over the lagoon it is gone overhead
        const k = sm(P.R0 * 0.8, P.R0 * 1.12, d) * sm(LANDFALL.seen, LANDFALL.seen - 2500, d) * cl.uCloudK.value * (1 - sm(0.75, 1, cl.uCloudCov.value)); cloud.visible = k > 0.01;
        if (cloud.visible) { const ux = dx / d, uz = dz / d, c = CU.uCam.value; c.x = ux; c.y = uz; CU.uAt.value.set(RW.x - ux * LANDFALL.behind, 0, RW.z - uz * LANDFALL.behind); CU.uK.value = 0.96 * k; CU.uDay.value = day; }
      }
      const t = clockT(); for (let i = 0; i < canoes.length; i++) { const V = canoes[i], w = canoeAt(i, t, V.w), far = Math.hypot(p.x - w.x, p.z - w.z); V.m.visible = far < 6000 && w.moving; if (!V.m.visible) { V.ride.reset(); continue; }   // (by night they lie drawn up with the others)
        const q = V.ride.step(dt, ocean, ctx.clock && Number.isFinite(ctx.clock.t) ? ctx.clock.t : t, w.x, w.z, w.yaw, 0.06 * (i ? -1 : 1), null); V.m.position.set(w.x, q.y - 0.05, w.z); V.m.rotation.set(-q.pitch, w.yaw, q.roll, 'YXZ'); }
    },
    hide(v = true) { hidden = !!v; root.visible = !hidden && root.visible; },
    dispose() { for (const s of surfs) s.dispose(); birds.geometry.dispose(); birds.material.dispose(); if (cloud) { cloud.geometry.dispose(); cloud.material.dispose(); } for (const V of canoes) V.m.geometry.dispose(); scene.remove(root); },
  };
}
const FAR = { x: 0, z: 0, nx: 1, nz: 0, y: -99 };   // (a station surf.js leaves out)
