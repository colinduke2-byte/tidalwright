// Scene builders for the WebGPU spike. Each builder takes a context { T, tsl, backend } where T is a three.js
// namespace (the vendored r160 for WebGL, the CDN build for WebGPU), and returns { scene, camera, update(t, dt),
// dispose() }. The same descriptions are built for both renderers so the two columns are comparable.

const FISH_SCHOOLS = 16;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function baseScene(T, { shadows }) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x9fd0e8);
  scene.fog = new T.Fog(0x9fd0e8, 80, 420);
  const hemi = new T.HemisphereLight(0xdff2ff, 0x3a5a48, 0.9);
  scene.add(hemi);
  const sun = new T.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(60, 90, 40);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const c = sun.shadow.camera; c.left = -90; c.right = 90; c.top = 90; c.bottom = -90; c.near = 10; c.far = 260;
    sun.shadow.bias = -0.0005;
  }
  scene.add(sun);
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.5, 900);
  return { scene, camera, sun };
}

function toonSet(T, n) {
  const out = [];
  const cols = [0xd95f4b, 0xf2b84b, 0x6fae6a, 0x4b8fd9, 0xb06fd0, 0xe8e0c8, 0x7a5a3a, 0x3f7f86];
  for (let i = 0; i < n; i++) out.push(new T.MeshToonMaterial({ color: cols[i % cols.length] }));
  return out;
}

function meshGroup(T, count, seed, spread) {
  const r = rng(seed);
  const geos = [new T.BoxGeometry(2, 2, 2), new T.ConeGeometry(1.2, 3, 12), new T.SphereGeometry(1.2, 16, 12), new T.CylinderGeometry(0.8, 1, 3, 12)];
  const mats = toonSet(T, 8);
  const g = new T.Group();
  const side = Math.ceil(Math.sqrt(count));
  for (let i = 0; i < count; i++) {
    const m = new T.Mesh(geos[i % geos.length], mats[(i * 7) % mats.length]);
    m.position.set(((i % side) / side - 0.5) * spread + (r() - 0.5) * 2, 1.5, (Math.floor(i / side) / side - 0.5) * spread + (r() - 0.5) * 2);
    m.rotation.y = r() * 6.28;
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
  }
  g.userData.dispose = () => { geos.forEach((x) => x.dispose()); mats.forEach((x) => x.dispose()); };
  return g;
}

// 1. N separate toon meshes with shadows on.
export function meshes({ T }, count) {
  const { scene, camera } = baseScene(T, { shadows: true });
  const ground = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshToonMaterial({ color: 0x8fbf7a }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const g = meshGroup(T, count, 7, 150);
  scene.add(g);
  camera.position.set(0, 70, 120); camera.lookAt(0, 0, 0);
  return {
    scene, camera,
    update(t) { camera.position.x = Math.sin(t * 0.2) * 40; camera.lookAt(0, 0, 0); for (let i = 0; i < g.children.length; i += 2) g.children[i].rotation.y += 0.01; },
    dispose() { g.userData.dispose(); ground.geometry.dispose(); ground.material.dispose(); },
  };
}

const WAVES = [[1, 0, 0.22, 48, 0.9], [0.6, 0.8, 0.16, 27, 0.8], [-0.4, 0.9, 0.10, 14, 0.7], [0.9, -0.4, 0.06, 7, 0.6]]; // dirX, dirZ, steepness, length, speed

function seaMaterialGL(T) {
  const waves = WAVES.map(([dx, dz, q, L, s]) => `wave(p, t, vec2(${dx.toFixed(3)},${dz.toFixed(3)}), ${q.toFixed(3)}, ${L.toFixed(1)}, ${s.toFixed(2)})`).join(' + ');
  return new T.ShaderMaterial({
    uniforms: { t: { value: 0 } },
    vertexShader: `uniform float t; varying float vH; varying float vFog;
      vec3 wave(vec2 p, float t, vec2 d, float q, float L, float s) { d = normalize(d); float k = 6.2831853 / L; float a = q / k;
        float ph = k * dot(d, p) - s * sqrt(9.81 * k) * t; return vec3(d.x * a * cos(ph), a * sin(ph), d.y * a * cos(ph)); }
      void main() { vec2 p = position.xz; vec3 o = ${waves}; vec3 pos = position + o; vH = o.y;
        vec4 mv = modelViewMatrix * vec4(pos, 1.0); vFog = clamp(-mv.z / 600.0, 0.0, 1.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vH; varying float vFog; void main() {
      vec3 c = mix(vec3(0.05, 0.28, 0.40), vec3(0.25, 0.65, 0.72), clamp(vH * 0.5 + 0.5, 0.0, 1.0)); gl_FragColor = vec4(mix(c, vec3(0.62, 0.82, 0.91), vFog), 1.0); }`,
  });
}

function seaMaterialTSL({ T, tsl }) {
  const { Fn, float, vec2, vec3, positionLocal, sin, cos, normalize, dot, sqrt, uniform, mix, clamp, varying } = tsl;
  const time = uniform(0);
  const wave = (p, d, q, L, s) => {
    const dir = normalize(vec2(d[0], d[1]));
    const k = 6.2831853 / L, a = q / k;
    const ph = dot(dir, p).mul(k).sub(time.mul(s * Math.sqrt(9.81 * k)));
    return vec3(dir.x.mul(a).mul(cos(ph)), sin(ph).mul(a), dir.y.mul(a).mul(cos(ph)));
  };
  const offset = Fn(() => {
    const p = vec2(positionLocal.x, positionLocal.z);
    let o = vec3(0, 0, 0);
    for (const [dx, dz, q, L, s] of WAVES) o = o.add(wave(p, [dx, dz], q, L, s));
    return o;
  });
  const mat = new tsl.MeshBasicNodeMaterial();
  const off = offset();
  mat.positionNode = positionLocal.add(off);
  mat.colorNode = mix(vec3(0.05, 0.28, 0.40), vec3(0.25, 0.65, 0.72), clamp(off.y.mul(0.5).add(0.5), 0, 1));
  mat.userData.time = time;
  return mat;
}

function fishGeometry(T) { const g = new T.ConeGeometry(0.15, 0.7, 5); g.rotateX(Math.PI / 2); return g; }

function fishInit(count) {
  const r = rng(11), pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { pos[i * 3] = (r() - 0.5) * 120; pos[i * 3 + 1] = -3 - r() * 6; pos[i * 3 + 2] = (r() - 0.5) * 120; }
  return pos;
}

// The steering rule, written once for the CPU and once in TSL. Each fish is pulled toward a wandering point near its
// school's moving centre, damped. There is no neighbour search; the point is the per-fish cost, not the flocking.
function fishCPU(T, count) {
  const geo = fishGeometry(T), mat = new T.MeshStandardMaterial({ color: 0xf2b84b, roughness: 0.6 });
  const mesh = new T.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.frustumCulled = false;
  const pos = fishInit(count), vel = new Float32Array(count * 3), arr = mesh.instanceMatrix.array;
  return {
    mesh,
    step(t, dt) {
      for (let i = 0; i < count; i++) {
        const s = i % FISH_SCHOOLS, i3 = i * 3;
        const tx = Math.sin(t * 0.1 + s * 1.7) * 60 + Math.sin(t * 0.5 + i * 0.37) * 8;
        const ty = -4 - (s % 4) * 2 + Math.cos(t * 0.7 + i * 0.11) * 2;
        const tz = Math.cos(t * 0.13 + s * 2.3) * 60 + Math.cos(t * 0.5 + i * 0.37) * 8;
        let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
        vx += (tx - pos[i3]) * 1.5 * dt; vy += (ty - pos[i3 + 1]) * 1.5 * dt; vz += (tz - pos[i3 + 2]) * 1.5 * dt;
        const damp = 1 - 0.8 * dt; vx *= damp; vy *= damp; vz *= damp;
        vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
        pos[i3] += vx * dt; pos[i3 + 1] += vy * dt; pos[i3 + 2] += vz * dt;
        const yaw = Math.atan2(vx, vz), c = Math.cos(yaw), sn = Math.sin(yaw), o = i * 16;
        arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -sn; arr[o + 3] = 0;
        arr[o + 4] = 0; arr[o + 5] = 1; arr[o + 6] = 0; arr[o + 7] = 0;
        arr[o + 8] = sn; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0;
        arr[o + 12] = pos[i3]; arr[o + 13] = pos[i3 + 1]; arr[o + 14] = pos[i3 + 2]; arr[o + 15] = 1;
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

function fishCompute({ T, tsl, renderer }, count) {
  const { Fn, float, vec3, sin, cos, atan2, instanceIndex, instancedArray, uniform, positionLocal, MeshStandardNodeMaterial } = tsl;
  const posBuf = instancedArray(count, 'vec3'), velBuf = instancedArray(count, 'vec3');
  posBuf.value.array.set(fishInit(count)); // instancedArray takes a count; the initial positions are written into its buffer
  const t = uniform(0), dt = uniform(0.016);
  const stepNode = Fn(() => {
    const p = posBuf.element(instanceIndex), v = velBuf.element(instanceIndex);
    const i = float(instanceIndex), s = i.mod(FISH_SCHOOLS);
    const tx = sin(t.mul(0.1).add(s.mul(1.7))).mul(60).add(sin(t.mul(0.5).add(i.mul(0.37))).mul(8));
    const ty = float(-4).sub(s.mod(4).mul(2)).add(cos(t.mul(0.7).add(i.mul(0.11))).mul(2));
    const tz = cos(t.mul(0.13).add(s.mul(2.3))).mul(60).add(cos(t.mul(0.5).add(i.mul(0.37))).mul(8));
    const target = vec3(tx, ty, tz);
    const nv = v.add(target.sub(p).mul(1.5).mul(dt)).mul(float(1).sub(dt.mul(0.8)));
    v.assign(nv);
    p.assign(p.add(nv.mul(dt)));
  })().compute(count);
  const geo = fishGeometry(T), mat = new MeshStandardNodeMaterial({ color: 0xf2b84b, roughness: 0.6 });
  const v = velBuf.element(instanceIndex), yaw = atan2(v.x, v.z), c = cos(yaw), sn = sin(yaw), l = positionLocal;
  mat.positionNode = vec3(l.x.mul(c).add(l.z.mul(sn)), l.y, l.x.mul(sn).negate().add(l.z.mul(c))).add(posBuf.element(instanceIndex));
  const mesh = new T.InstancedMesh(geo, mat, count); mesh.frustumCulled = false;
  return {
    mesh,
    step(time, d) { t.value = time; dt.value = d; renderer.compute(stepNode); },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

// 2. The open sea (Gerstner), one island and N fish, steered on the CPU or (WebGPU only) in a compute shader.
export function seaFish(ctx, count, steering) {
  const { T, tsl } = ctx;
  const { scene, camera } = baseScene(T, { shadows: false });
  const seaGeo = new T.PlaneGeometry(600, 600, 220, 220); seaGeo.rotateX(-Math.PI / 2);
  const seaMat = tsl ? seaMaterialTSL(ctx) : seaMaterialGL(T);
  const sea = new T.Mesh(seaGeo, seaMat); sea.frustumCulled = false; scene.add(sea);
  const island = meshGroup(T, 60, 3, 36);
  const hill = new T.Mesh(new T.ConeGeometry(22, 14, 24), new T.MeshToonMaterial({ color: 0x6fae6a }));
  hill.position.set(0, 3, 0); scene.add(hill); scene.add(island);
  const fish = steering === 'compute' ? fishCompute(ctx, count) : fishCPU(T, count);
  scene.add(fish.mesh);
  camera.position.set(0, 14, 60); camera.lookAt(0, -2, 0);
  return {
    scene, camera,
    update(t, dt) {
      if (tsl) seaMat.userData.time.value = t; else seaMat.uniforms.t.value = t;
      fish.step(t, Math.min(dt, 0.05));
      camera.position.x = Math.sin(t * 0.15) * 30; camera.lookAt(0, -2, 0);
    },
    dispose() { fish.dispose(); seaGeo.dispose(); seaMat.dispose(); hill.geometry.dispose(); hill.material.dispose(); island.userData.dispose(); },
  };
}

// 3. Region crossing: a 300-mesh island group. The harness adds and removes it; this builds one group and its shell.
export function regionShell({ T }) {
  const { scene, camera } = baseScene(T, { shadows: true });
  const ground = new T.Mesh(new T.PlaneGeometry(400, 400), new T.MeshToonMaterial({ color: 0x8fbf7a }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  camera.position.set(0, 60, 100); camera.lookAt(0, 0, 0);
  return {
    scene, camera, update() {},
    makeGroup(seed) { const g = meshGroup(T, 300, seed, 90); return g; },
    dispose() { ground.geometry.dispose(); ground.material.dispose(); },
  };
}
