// Tidewright blue water (Phase 4, agent O): diving where the seabed is far below, in the open sea and the deep.
//
//   createBlueWater({ scene, camera, player, world, ocean?, state?, dive?, cam? }) -> bw
//     bw.update(dt, t)    every frame AFTER dive.update (and after kelp.update): it re-tints the water dive.js set for this
//                         frame, adds its own meshes and gives the camera a slight roll (camera.js sets the view afresh
//                         every frame, so nothing builds up).
//     bw.factor           0..1 how much of a blue-water dive this is right now (eased); bw.depth (lens), bw.seaDepth
//     bw.best             deepest dive in metres (saved in state.g.stats.deepest)
//     bw.gauge            { safe (spare seconds of air for the way up), lungs (round-trip depth on a full breath) }
//     bw.stats, bw.dispose()
//
// The look and feel, only while the lens is under water over deep water (seabed more than ~35 m down, full past 60 m):
//   the abyss      looking down the water goes from blue to black; a camera-centred veil a few metres over the seabed
//                  hides it, so there is no bottom in view, just depth
//   the ceiling    the surface brightens to a silver ceiling above (the up colour of the water)
//   sun rays       long shafts from the surface that run far down past you and converge in the deep below
//   marine snow    a second, larger field of specks that drift down past you (you feel yourself sink through them)
//   visitors       moon jellies drifting and pulsing in the blue, and in the deep zones now and then a whale passing
//                  far below (a long call first). Pelagic fish come from pelagic.js and schools.js where wired.
//   vertigo        a very slight slow roll of the view, and the edges close in a little when you look straight down
//   depth          a gauge on the right: your depth, your deepest dive, how deep your lungs take you on one breath, and
//                  spare air for the way up (turn back when it runs low). New deepest dives get a toast.
// Each mesh is one draw call; nothing is allocated per frame.
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
export const BW = { from: 34, full: 60, deep: [90, 200], vert: 2.1 };   // seabed depth where blue water starts / is full; player.js VERT

/** How much of a blue-water place a seabed depth (m, positive) is: 0 over the reef, 1 over open ocean floor and deeper. */
export function blueK(seaDepth) { return sm(BW.from, BW.full, seaDepth); }
/** Spare seconds of air after swimming straight up from `depth` (m) with `airS` seconds of breath left. */
export function spareAir(depth, airS, swimMult = 1) { return airS - Math.max(0, depth) / (BW.vert * Math.sqrt(swimMult)); }
/** How deep one full breath takes you and back up (m), with a small margin: the readout that grows with breath upgrades. */
export function lungsDepth(breathS, swimMult = 1) { return Math.floor(breathS * BW.vert * Math.sqrt(swimMult) * 0.5 * 0.85); }

const FOG = /* glsl */`uniform vec3 uFog[3];
  vec3 bwFog(float up) { return up > 0.0 ? mix(uFog[1], uFog[0], smoothstep(0.0, 1.0, up)) : mix(uFog[1], uFog[2], smoothstep(0.0, 1.0, -up)); }`;

export function createBlueWater({ scene, camera, player, world, ocean = null, state = null, dive = null, cam = null } = {}) {
  const root = new THREE.Group(); root.name = 'tw-bluewater'; scene.add(root);
  const G = (x, z) => { const g = world && world.groundAt ? world.groundAt(x, z) : -40; return Number.isFinite(g) ? g : -40; };
  const stats = { calls: 0, tris: 0, veilY: 0, k: 0, cpuMs: 0, milestones: 0, whale: 0 };
  const S = { k: 0, deepK: 0, depth: 0, seaDepth: 0, veilY: -60, first: true, saidBlue: false, lastBest: 0, whaleT: 50, roll: 0 };
  const U = { uFog: SHARED.uwFog, uTime: SHARED.time, uK: { value: 0 }, uUw: SHARED.uw };

  // ───────────── the abyss veil: hides the seabed far below with the water's own colour ─────────────
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uFog: U.uFog, uK: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    vertexShader: /* glsl */`varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`${FOG} uniform float uK; varying vec3 vW;
      void main() { vec3 d = normalize(vW - cameraPosition); gl_FragColor = vec4(bwFog(d.y), uK); }`,
  }));
  veil.scale.set(900, 1, 900); veil.frustumCulled = false; veil.visible = false; veil.renderOrder = -10; veil.name = 'bw-veil';
  root.add(veil);

  // ───────────── long sun rays converging below ─────────────
  const RAY_N = 26;
  const rays = (() => {
    const pos = [], ray = [], uv = [], idx = [];
    let s = 9137; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < RAY_N; k++) {
      const ox = (rnd() - 0.5) * 56, oz = (rnd() - 0.5) * 56, w = 0.5 + rnd() * 1.6, ph = rnd() * TAU, b = k * 4;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(0, 0, 0); ray.push(ox, oz, w, ph); uv.push(u, v); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aRay', new THREE.Float32BufferAttribute(ray, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uTime: U.uTime, uAxis: { value: new THREE.Vector3(0, -1, 0) }, uCenter: { value: new THREE.Vector3() }, uLen: { value: 110 }, uInt: { value: 0 }, uCol: { value: new THREE.Color('#cfeaff') } };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */`attribute vec4 aRay; uniform float uTime, uLen; uniform vec3 uAxis, uCenter; varying vec2 vUv; varying float vF; varying float vD;
        void main() {
          vec2 tile = vec2(56.0);
          vec2 o = aRay.xy + vec2(sin(uTime * 0.03 + aRay.w), cos(uTime * 0.025 + aRay.w)) * 3.0;
          vec2 rel = mod(o - uCenter.xz + tile * 0.5, tile) - tile * 0.5;
          vec3 top = vec3(uCenter.x + rel.x, 0.0, uCenter.z + rel.y);
          vec3 mid = top + uAxis * uLen * 0.5;
          vec3 side = normalize(cross(uAxis, cameraPosition - mid));
          vec3 p = top + uAxis * uv.y * uLen + side * (uv.x - 0.5) * aRay.z * (1.0 - uv.y * 0.35);
          float near = length(cross(cameraPosition - top, uAxis));
          float flick = 0.45 + 0.55 * sin(uTime * 0.4 + aRay.w * 3.0) * sin(uTime * 0.13 + aRay.w * 7.0);
          vF = (0.4 + 0.6 * flick) * smoothstep(27.0, 12.0, length(rel)) * smoothstep(1.0, 5.0, near);
          vD = -p.y; vUv = uv;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */`uniform float uInt; uniform vec3 uCol; varying vec2 vUv; varying float vF; varying float vD;
        void main() { float a = sin(3.14159 * vUv.x); a *= a; a *= exp(-vD / 38.0) * smoothstep(0.0, 0.03, vUv.y) * (1.0 - vUv.y);
          gl_FragColor = vec4(uCol * a * vF * uInt, 1.0); }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.visible = false; mesh.name = 'bw-rays';
    root.add(mesh);
    return { mesh, u };
  })();

  // ───────────── deep marine snow: a bigger, sparser field that sinks past you ─────────────
  const SNOW_N = 1400;
  const snow = (() => {
    const pos = new Float32Array(SNOW_N * 3), seed = new Float32Array(SNOW_N);
    let s = 4111; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < SNOW_N; i++) { pos[i * 3] = rnd() * 44; pos[i * 3 + 1] = rnd() * 50; pos[i * 3 + 2] = rnd() * 44; seed[i] = rnd(); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uTime: U.uTime, uFog: U.uFog, uCenter: { value: new THREE.Vector3() }, uK: { value: 0 }, uScale: { value: 600 }, uTop: { value: 0 } };
    const pts = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: /* glsl */`attribute float aSeed; uniform float uTime, uK, uScale, uTop; uniform vec3 uCenter; uniform vec3 uFog[3]; varying vec3 vC;
        void main() {
          vec3 box = vec3(44.0, 50.0, 44.0);
          vec3 p = position + vec3(sin(uTime * 0.07 + aSeed * 30.0) * 0.6, -uTime * (0.04 + aSeed * 0.05), cos(uTime * 0.06 + aSeed * 20.0) * 0.6);
          vec3 lo = uCenter - box * 0.5; p = lo + mod(p - lo, box);
          vec3 e = min(p - lo, lo + box - p) / box; float edge = smoothstep(0.0, 0.12, min(min(e.x, e.z), e.y));
          vec4 mv = viewMatrix * vec4(p, 1.0); float dz = -mv.z;
          float a = uK * edge * smoothstep(0.6, 2.5, dz) * smoothstep(28.0, 8.0, dz) * smoothstep(uTop, uTop - 2.0, p.y) * (0.35 + 0.65 * aSeed);
          vC = mix(uFog[0], vec3(0.9, 0.95, 1.0), 0.6) * 0.32 * a;
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp((0.035 + aSeed * 0.05) * uScale / max(dz, 0.3), 1.2, 7.0);
        }`,
      fragmentShader: /* glsl */`varying vec3 vC; void main() { vec2 c = gl_PointCoord * 2.0 - 1.0; float r = dot(c, c); if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r), 1.0); }`,
    }));
    pts.frustumCulled = false; pts.renderOrder = 3; pts.visible = false; pts.name = 'bw-snow';
    root.add(pts);
    return { pts, u };
  })();

  // ───────────── moon jellies: pale bells that pulse and drift (instanced, translucent by their rims) ─────────────
  const JELLY_N = 36;
  const jellies = (() => {
    const base = new THREE.BufferGeometry(), P = [], A = [];   // A: 0 bell, 1 arms
    const R = 1, NS = 10, NR = 4;
    const bell = (i, j) => { const a = i / NS * TAU, e = j / NR * Math.PI / 2; return [Math.cos(a) * Math.sin(e) * R, Math.cos(e) * R * 0.55, Math.sin(a) * Math.sin(e) * R]; };
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) {
      const a = bell(i, j), b = bell(i + 1, j), c = bell(i + 1, j + 1), d = bell(i, j + 1);
      P.push(...a, ...b, ...c, ...a, ...c, ...d); for (let k = 0; k < 6; k++) A.push(0);
    }
    for (let k = 0; k < 4; k++) {   // four frilly oral arms hanging under the bell
      const a = k / 4 * TAU + 0.4, cx = Math.cos(a) * 0.15, cz = Math.sin(a) * 0.15, sx = -Math.sin(a) * 0.12, sz = Math.cos(a) * 0.12;
      for (let j = 0; j < 3; j++) {
        const y0 = 0.1 - j * 0.45, y1 = y0 - 0.45, w0 = 1 - j * 0.25, w1 = w0 - 0.25;
        P.push(cx - sx * w0, y0, cz - sz * w0, cx + sx * w0, y0, cz + sz * w0, cx + sx * w1, y1, cz + sz * w1, cx - sx * w0, y0, cz - sz * w0, cx + sx * w1, y1, cz + sz * w1, cx - sx * w1, y1, cz - sz * w1);
        for (let q = 0; q < 6; q++) A.push(1);
      }
    }
    base.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); base.setAttribute('aPart', new THREE.Float32BufferAttribute(A, 1));
    base.computeVertexNormals();
    const geo = new THREE.InstancedBufferGeometry(); geo.copy(base); base.dispose();
    const J = new Float32Array(JELLY_N * 4);
    let s = 7717; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < JELLY_N; i++) { J[i * 4] = rnd() * 70; J[i * 4 + 1] = 4 + Math.pow(rnd(), 0.7) * 50; J[i * 4 + 2] = rnd() * 70; J[i * 4 + 3] = rnd(); }
    geo.setAttribute('aJ', new THREE.InstancedBufferAttribute(J, 4)); geo.instanceCount = JELLY_N; geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    const u = { uTime: U.uTime, uCenter: { value: new THREE.Vector3() }, uK: { value: 0 }, uUw: U.uUw, uFog: U.uFog };
    const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: /* glsl */`attribute vec4 aJ; attribute float aPart; uniform float uTime, uK; uniform vec3 uCenter; uniform vec4 uUw;
        varying float vA; varying vec3 vN; varying vec3 vV; varying float vPart;
        void main() {
          float sd = aJ.w, pulse = sin(uTime * (1.3 + sd * 0.6) + sd * 40.0);
          vec3 q = position;
          if (aPart < 0.5) { q.xz *= 1.0 + 0.14 * pulse; q.y *= 1.0 - 0.18 * pulse; }
          else { q.x += sin(uTime * 1.1 + q.y * 2.0 + sd * 9.0) * 0.12 * -q.y; q.z += cos(uTime * 0.9 + q.y * 2.3 + sd * 7.0) * 0.12 * -q.y; }
          float sc = 0.18 + sd * 0.32;
          vec2 tile = vec2(70.0);
          vec2 o = aJ.xz + vec2(sin(uTime * 0.02 + sd * 9.0), cos(uTime * 0.017 + sd * 5.0)) * 6.0;
          vec2 rel = mod(o - uCenter.xz + tile * 0.5, tile) - tile * 0.5;
          float y = -aJ.y + sin(uTime * 0.15 + sd * 11.0) * 1.5 + max(pulse, 0.0) * 0.1;
          vec3 w = vec3(uCenter.x + rel.x, min(y, -2.0), uCenter.z + rel.y) + q * sc;
          float dist = length(w - cameraPosition);
          vA = uK * smoothstep(35.0, 22.0, length(rel)) * exp(-dist * uUw.y * 0.9) * smoothstep(0.8, 2.5, dist);
          vN = normalize(normal); vV = normalize(cameraPosition - w); vPart = aPart;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */`${FOG} varying float vA; varying vec3 vN; varying vec3 vV; varying float vPart;
        void main() {
          if (vA < 0.004) discard;
          float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          vec3 col = vPart > 0.5 ? vec3(0.85, 0.72, 0.95) * 0.35 : mix(vec3(0.55, 0.7, 0.95), vec3(1.0, 0.92, 1.0), rim) * (0.12 + 0.88 * rim * rim);
          gl_FragColor = vec4(col * vA * 0.55 + uFog[0] * 0.04 * vA, 1.0);
        }`,
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; mesh.name = 'bw-jellies';
    root.add(mesh);
    return { mesh, u, tris: P.length / 9 };
  })();

  // ───────────── a whale far below (deep zones only, now and then) ─────────────
  const whale = (() => {
    const pos = [], col = [], c1 = new THREE.Color('#3a4652').multiplyScalar(1.2), c2 = new THREE.Color('#8a96a0').multiplyScalar(1.2);
    const tri = (a, b, c, cc) => { pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) col.push(cc.r, cc.g, cc.b); };
    const L = [[-7, 0.25], [-5.5, 0.6], [-3, 1.25], [0, 1.6], [3, 1.55], [5.5, 1.2], [7, 0.5]];   // z, radius (nose +z)
    const sides = 8;
    for (let i = 0; i < L.length - 1; i++) for (let k = 0; k < sides; k++) {
      const a0 = k / sides * TAU, a1 = (k + 1) / sides * TAU;
      const P = (j, a) => [Math.cos(a) * L[j][1], Math.sin(a) * L[j][1] * 0.85, L[j][0]];
      const cc = Math.sin((a0 + a1) / 2) < -0.2 ? c2 : c1;
      tri(P(i, a0), P(i + 1, a0), P(i + 1, a1), cc); tri(P(i, a0), P(i + 1, a1), P(i, a1), cc);
    }
    for (const sd of [-1, 1]) { tri([sd * 1.3, -0.4, 3], [sd * 5.2, -1.2, 0.6], [sd * 1.3, -0.5, 1.4], c2); tri([sd * 0.1, 0, -6.8], [sd * 2.6, 0.1, -8.6], [sd * 0.3, 0, -7.8], c1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.computeVertexNormals();
    const phase = { value: 0 };
    const m = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'bluewater-whale', onShader: (sh) => {
      sh.uniforms.uBwPh = phase;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBwPh;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uBwPh - position.z * 0.22) * 0.55 * smoothstep(2.0, -8.5, position.z);');
    } });
    const mesh = new THREE.Mesh(geo, m); mesh.visible = false; mesh.name = 'bw-whale'; mesh.frustumCulled = false;
    root.add(mesh);
    return { mesh, phase, on: false, t: 0, dur: 70, p: new THREE.Vector3(), d: new THREE.Vector3(), tris: pos.length / 9 };
  })();

  // ───────────── depth gauge and toasts (DOM) ─────────────
  const hud = (() => {
    if (typeof document === 'undefined') return null;
    if (!document.getElementById('bw-css')) {
      const st = document.createElement('style'); st.id = 'bw-css';
      st.textContent = `.bw-gauge { position: fixed; right: calc(14px + env(safe-area-inset-right, 0px)); top: 50%; transform: translateY(-50%); width: 150px; height: 46vh; max-height: 380px;
  pointer-events: none; z-index: 20; font: 12px/1.3 system-ui, sans-serif; color: #dff2ff; opacity: 0; transition: opacity 0.6s; }
.bw-gauge.show { opacity: 1; }
.bw-bar { position: absolute; right: 0; top: 0; bottom: 0; width: 10px; border-radius: 5px; background: linear-gradient(#7fd0ff, #1a5a9a 45%, #04122a); box-shadow: 0 0 0 1px rgba(255,255,255,0.25); }
.bw-tick { position: absolute; right: 0; width: 18px; height: 2px; margin-top: -1px; }
.bw-me { position: absolute; right: 14px; transform: translateY(-50%); text-align: right; white-space: nowrap; font-size: 14px; font-weight: 600; text-shadow: 0 1px 3px #000; }
.bw-me::after { content: ''; position: absolute; right: -14px; top: 50%; width: 12px; height: 2px; background: #fff; }
.bw-lab { position: absolute; right: 22px; transform: translateY(-50%); white-space: nowrap; font-size: 11px; color: #a9cbe0; text-shadow: 0 1px 2px #000; }
.bw-foot { position: absolute; right: 0; top: 100%; margin-top: 6px; text-align: right; white-space: nowrap; text-shadow: 0 1px 2px #000; }
.bw-foot.warn { color: #ffb4a0; font-weight: 600; }
.bw-toast { position: fixed; left: 50%; top: calc(108px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -8px); background: rgba(4, 18, 42, 0.86); color: #eaf7ff;
  padding: 8px 15px; border-radius: 10px; font: 14px/1.35 system-ui, sans-serif; opacity: 0; transition: opacity 0.4s, transform 0.4s; pointer-events: none; z-index: 30; max-width: min(520px, 86vw); text-align: center; }
.bw-toast.show { opacity: 1; transform: translate(-50%, 0); } .bw-toast b { color: #9fdcff; font-weight: 600; } .bw-toast span { display: block; color: #a9cbe0; font-size: 12.5px; margin-top: 2px; }`;
      document.head.appendChild(st);
    }
    const el = document.createElement('div'); el.className = 'bw-gauge'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<div class="bw-bar"></div><div class="bw-tick" data-k="lungs" style="background:#9fdcff"></div><div class="bw-lab" data-k="lungsL"></div>
      <div class="bw-tick" data-k="best" style="background:#ffd27a"></div><div class="bw-lab" data-k="bestL"></div><div class="bw-me"></div><div class="bw-foot"></div>`;
    document.body.appendChild(el);
    const q = (k) => el.querySelector(`[data-k="${k}"]`);
    const toast = document.createElement('div'); toast.className = 'bw-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
    let tt = 0;
    return {
      el, me: el.querySelector('.bw-me'), foot: el.querySelector('.bw-foot'), lungs: q('lungs'), lungsL: q('lungsL'), best: q('best'), bestL: q('bestL'), toastEl: toast, last: {},
      toast(title, sub = '') { toast.innerHTML = `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`; toast.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => toast.classList.remove('show'), 4000); },
    };
  })();
  const setText = (key, node, text) => { if (hud.last[key] !== text) { hud.last[key] = text; node.textContent = text; } };
  const setTop = (key, node, pct) => { const v = pct.toFixed(1) + '%'; if (hud.last[key] !== v) { hud.last[key] = v; node.style.top = v; } };
  const gauge = { safe: 0, lungs: 0, scale: 60, shown: false };
  const statsG = () => { if (!state) return null; if (!state.g.stats || typeof state.g.stats !== 'object') state.g.stats = {}; return state.g.stats; };
  const best = () => { const s = statsG(); return s && Number.isFinite(s.deepest) ? s.deepest : 0; };
  let hudT = 0;
  function updateHud(dt, diving) {
    if (!hud) return;
    const show = diving && (S.k > 0.3 || S.depth > 18);
    if (show !== gauge.shown) { gauge.shown = show; hud.el.classList.toggle('show', show); }
    hudT -= dt; if (!show || hudT > 0) return; hudT = 0.15;
    const B = player.breathSeconds ? player.breathSeconds() : state ? state.stat('breathSeconds') : 45, mult = state ? state.stat('swimSpeed') : 1;
    gauge.lungs = lungsDepth(B, mult); gauge.safe = spareAir(S.depth, player.breath * B, mult);
    const b = best(), scale = Math.max(40, Math.ceil((Math.max(gauge.lungs, b, S.depth) + 8) / 10) * 10); gauge.scale = scale;
    setTop('me', hud.me, clamp(S.depth / scale, 0, 1) * 100); setText('meT', hud.me, `${S.depth.toFixed(0)} m`);
    setTop('lu', hud.lungs, clamp(gauge.lungs / scale, 0, 1) * 100); setTop('luL', hud.lungsL, clamp(gauge.lungs / scale, 0, 1) * 100); setText('luT', hud.lungsL, `one breath: ${gauge.lungs} m`);
    hud.best.style.display = b > 0 ? 'block' : 'none';
    hud.bestL.style.display = b > 0 && Math.abs(b - S.depth) > scale * 0.06 ? 'block' : 'none';   // no label on top of your own depth
    setTop('be', hud.best, clamp(b / scale, 0, 1) * 100); setTop('beL', hud.bestL, clamp(b / scale, 0, 1) * 100); setText('beT', hud.bestL, `deepest: ${b} m`);
    const warn = gauge.safe < 6 && S.depth > 4;
    setText('ft', hud.foot, warn ? 'Turn back now: just enough air to reach the surface' : `Air for the way up: ${Math.max(0, Math.round(gauge.safe))} s spare`);
    if (hud.last.warn !== warn) { hud.last.warn = warn; hud.foot.classList.toggle('warn', warn); }
  }

  // ───────────── per frame ─────────────
  const fogUp = SHARED.uwFog.value[0], fogMid = SHARED.uwFog.value[1], fogDn = SHARED.uwFog.value[2];
  const silver = new THREE.Color(0.62, 0.8, 0.94), blue = new THREE.Color(0.03, 0.2, 0.46), abyss = new THREE.Color(0.002, 0.012, 0.05);
  const _c = new THREE.Color(), VS = [25, 0, -25, 0, 0, 25, 0, -25];
  const api = {
    root, stats, gauge, debug: { S, veil, rays, snow, jellies, whale, hud },
    get factor() { return S.k; }, get depth() { return S.depth; }, get seaDepth() { return S.seaDepth; }, get best() { return best(); },
    update(dt, t) {
      const t0 = performance.now();
      dt = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
      const cp = camera.position, pp = player.position;
      const under = !!(dive ? dive.under : SHARED.uw.value.x > 0.5), diving = player.mode === 'dive', paused = !!(state && state.paused);
      const surf = ocean && ocean.heightAt ? ocean.heightAt(cp.x, cp.z, t) : 0;
      S.depth = Math.max(0, (ocean && ocean.heightAt ? ocean.heightAt(pp.x, pp.z, t) : 0) - pp.y);
      S.seaDepth = -G(pp.x, pp.z);
      const want = under ? blueK(S.seaDepth) : 0;
      S.k += (want - S.k) * (S.first ? 1 : Math.min(1, dt * 0.9)); S.first = false;
      S.deepK += (sm(BW.deep[0], BW.deep[1], S.seaDepth) - S.deepK) * Math.min(1, dt * 0.5);
      stats.k = S.k;
      const k = S.k, lens = Math.max(0, surf - cp.y), day = clamp(1 - SHARED.night.value, 0, 1) * sm(0.03, 0.35, SHARED.sunDir.value.y);

      // deepest dive record (any dive), with a toast at each new ten metres past 20
      if (diving && !paused && S.depth > 3) {
        const s = statsG(), d = Math.floor(S.depth);
        if (s && d > (s.deepest || 0)) {
          const prev = s.deepest || 0; s.deepest = d;
          if (Math.floor(d / 10) > Math.floor(prev / 10) && d >= 20) { stats.milestones++; hud && hud.toast(`New deepest dive: ${Math.floor(d / 10) * 10} m`, k > 0.5 ? 'Nothing below you but blue.' : 'Your lungs are getting used to the deep.'); }
        }
      }
      if (!S.saidBlue && diving && k > 0.85 && S.depth > 5 && hud) { S.saidBlue = true; hud.toast('Blue water', 'No bottom in sight. The sea just goes down, blue and then black.'); }

      const on = under && k > 0.01;
      if (on) {
        // the abyss below, the silver ceiling above, a deeper blue around (on top of dive.js's colours for this frame)
        const lightK = Math.exp(-lens / 40);
        _c.copy(abyss).multiplyScalar(0.4 + 0.6 * lightK);
        fogDn.lerp(_c, k * (0.55 + 0.4 * S.deepK));
        _c.copy(blue).multiplyScalar(lightK * (0.35 + 0.65 * day));
        fogMid.lerp(_c, k * 0.45);
        _c.copy(silver).multiplyScalar(Math.exp(-lens / 55) * (0.25 + 0.75 * day));
        fogUp.lerp(_c, k * 0.5);
        SHARED.uw.value.y *= mix(1, 0.78, k);   // blue water is clear: you see further
        if (scene.background && scene.background.isColor) scene.background.copy(fogMid);
        // the veil over a seabed that is far but within sight (open ocean floor); not needed past fog range
        let hi = G(cp.x, cp.z); for (let q = 0; q < 4; q++) hi = Math.max(hi, G(cp.x + VS[q * 2], cp.z + VS[q * 2 + 1]));   // the highest seabed close by
        const vy = hi + 4;
        S.veilY += (vy - S.veilY) * Math.min(1, dt * 2 + (S.veilY < -900 ? 1 : 0));
        const gap = cp.y - S.veilY;
        veil.visible = gap > 10 && gap < 260;
        if (veil.visible) { veil.position.set(cp.x, S.veilY, cp.z); veil.material.uniforms.uK.value = k * sm(10, 18, gap); }
        stats.veilY = S.veilY;
        // converging sun rays
        const sd = SHARED.sunDir.value;
        rays.u.uAxis.value.set(-sd.x * 0.75, -Math.sqrt(Math.max(0.05, 1 - 0.5625 * (1 - sd.y * sd.y))), -sd.z * 0.75).normalize();
        rays.u.uCenter.value.copy(cp); rays.u.uInt.value = 0.22 * k * day * clamp(SHARED.caustic.value.g, 0.3, 1.2);
        rays.mesh.visible = rays.u.uInt.value > 0.004;
        // snow, jellies
        renderer_scale();
        snow.u.uCenter.value.copy(cp); snow.u.uTop.value = surf - 0.5; snow.u.uK.value = k * mix(0.6, 1, sm(5, 40, lens));
        snow.pts.visible = true;
        if (dive && dive.debug && dive.debug.snow) dive.debug.snow.u.uK.value *= 1 + 0.6 * k;
        jellies.u.uCenter.value.copy(cp); jellies.u.uK.value = k; jellies.mesh.visible = k > 0.05;
        // vertigo: a very slight slow roll, and the edges close in when looking straight down into the deep
        const look = cam && Number.isFinite(cam.lookY) ? cam.lookY : 0;
        const roll = k * sm(4, 25, lens) * (0.006 * Math.sin(t * 0.31) + 0.004 * Math.sin(t * 0.17 + 1.3));
        S.roll = roll; camera.rotateZ(roll);
        if (dive && dive.debug && dive.debug.lens) { const L = dive.debug.lens; L.u.uVig.value += 0.22 * k * sm(-0.35, -0.85, look); if (L.u.uVig.value > 0.005) L.mesh.visible = true; }
      } else {
        veil.visible = false; rays.mesh.visible = false; snow.pts.visible = false; jellies.mesh.visible = false; S.veilY = -1000; S.roll = 0;
      }
      // the whale: deep water only, now and then, passing 25 to 35 m below you (its call first)
      const W = whale;
      if (!W.on) {
        W.mesh.visible = false;
        if (on && diving && S.deepK > 0.6 && !paused) { S.whaleT -= dt; if (S.whaleT <= 0) {
          W.on = true; W.t = 0; W.dur = 75; const a = Math.random() * TAU; W.d.set(Math.sin(a), 0, Math.cos(a));
          W.p.set(pp.x - W.d.x * 90 + W.d.z * (Math.random() - 0.5) * 30, Math.min(pp.y - 25 - Math.random() * 10, -30), pp.z - W.d.z * 90 - W.d.x * (Math.random() - 0.5) * 30);
          if (dive && dive.audio && dive.audio.call) dive.audio.call();
          stats.whale++;
        } }
      } else {
        W.t += dt; W.p.addScaledVector(W.d, dt * 2.4);
        W.mesh.position.copy(W.p); W.mesh.rotation.set(0, Math.atan2(W.d.x, W.d.z), 0); W.phase.value = t * 0.8;
        W.mesh.visible = under;
        if (W.t > W.dur || !under) { W.on = false; W.mesh.visible = false; S.whaleT = 150 + Math.random() * 150; }
      }
      updateHud(dt, diving && under);
      // cost
      let calls = 0, tris = 0;
      if (veil.visible) { calls++; tris += 2; } if (rays.mesh.visible) { calls++; tris += RAY_N * 2; } if (snow.pts.visible) calls++;
      if (jellies.mesh.visible) { calls++; tris += jellies.tris * JELLY_N; } if (W.mesh.visible) { calls++; tris += W.tris; }
      stats.calls = calls; stats.tris = tris; stats.cpuMs = performance.now() - t0;
    },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      scene.remove(root);
      if (hud) { hud.el.remove(); hud.toastEl.remove(); }
    },
  };
  function renderer_scale() {   // the point scale tracks the canvas size: take dive.js's (it measures it every frame)
    if (dive && dive.debug && dive.debug.snow) snow.u.uScale.value = dive.debug.snow.u.uScale.value;
  }
  return api;
}
