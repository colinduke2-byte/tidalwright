// P2-02 (perf review 2): ocean.js's depth maps reuse the cells a new map shares with the published one. This pins that the
// textures (near map, far map and the far map's soft copy) and their rectangles are byte-equal, frame by frame, to the old
// baker (copied below verbatim as REF) along a sail with rebakes, a ground mod (before and during a bake), an origin
// shift and a region change; and it counts the groundAt calls both make.
//   node --import ./tests/zone/on-index.mjs tests/water/depthmap-reuse-node.mjs
import * as THREE from 'three';
const { W } = await import('../layout/world-node.mjs');
const { createDepthMap } = await import('../../ocean.js');
const { groundModsChanged } = await import('../../terrain.js');
const { REGION } = await import('../../region.js');
let fails = 0;
const ok = (name, c, info = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); if (!c) fails++; };
const { clamp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---- REF: the baker as it was before P2-02 (ocean.js at 5c9553a), unchanged but for the name ----
const DEPTH_RANGE = 82;   // depth map covers -2 .. 80 m; the shader decodes with depthDecode
const DEPTH_N0 = 192, DEPTH_CELL0 = 3, DEPTH_REBAKE0 = 60, DEPTH_ROWS0 = 12;
// Far depth map (Phase 3 world): 24 m cells over 4.6 km so distant islands get their shallows and surf too.
const FAR_N = 192, FAR_CELL = 24, FAR_REBAKE = 600, FAR_ROWS = 6;
function REF(uniforms, DEPTH_N = DEPTH_N0, DEPTH_CELL = DEPTH_CELL0, DEPTH_REBAKE = DEPTH_REBAKE0, DEPTH_ROWS = DEPTH_ROWS0, key = '', softKey = '') {
  const DEPTH_SIZE = DEPTH_N * DEPTH_CELL;
  // Optional soft copy (softKey): the same map at a quarter of the resolution and blurred, about 150 m wide (r), and
  // how much of the seabed around is cliff (g: the share of cells steeper than about 1 in 2, blurred the same way). The
  // shader colours the water by the soft depth, so a shelf that ends in a cliff still fades into deep water over a wide
  // band, and thickens the water over the cliff itself.
  const SN = DEPTH_N / 4, softA = softKey ? new Float32Array(SN * SN) : null, softD = softKey ? new Float32Array(SN * SN) : null;
  const metres = softKey ? new Float32Array(256) : null;
  if (softKey) for (let v = 0; v < 256; v++) metres[v] = (v / 255) * (v / 255) * DEPTH_RANGE - 2;
  const blur3 = (A, i, j) => {   // 3 x 3 binomial
    const i0 = Math.max(0, i - 1), i1 = Math.min(SN - 1, i + 1), j0 = Math.max(0, j - 1) * SN, j1 = Math.min(SN - 1, j + 1) * SN, jc = j * SN;
    return (A[j0 + i0] + A[j0 + i1] + A[j1 + i0] + A[j1 + i1] + 2 * (A[j0 + i] + A[j1 + i] + A[jc + i0] + A[jc + i1]) + 4 * A[jc + i]) / 16;
  };
  const softB = softKey ? new Uint8Array(SN * SN * 4).fill(255) : null;
  let softTex = null;
  if (softKey) {
    softB.fill(0); for (let i = 0; i < SN * SN; i++) softB[i * 4] = 255;
    softTex = new THREE.DataTexture(softB, SN, SN, THREE.RGBAFormat);
    softTex.minFilter = softTex.magFilter = THREE.LinearFilter; softTex.needsUpdate = true;
    uniforms[softKey].value = softTex;
  }
  const bakeSoft = (src) => {
    const N = DEPTH_N;
    for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {   // 4 x 4 box: mean depth (as encoded), share of cliff cells
      let a = 0, c = 0;
      for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
        const x = i * 4 + u, y = j * 4 + v, x0 = Math.max(0, x - 1), x1 = Math.min(N - 1, x + 1), y0 = Math.max(0, y - 1), y1 = Math.min(N - 1, y + 1);
        a += src[y * N + x];
        const gx = (metres[src[y * N + x1]] - metres[src[y * N + x0]]) / ((x1 - x0) * DEPTH_CELL), gz = (metres[src[y1 * N + x]] - metres[src[y0 * N + x]]) / ((y1 - y0) * DEPTH_CELL);
        c += sstep(0.25, 0.7, Math.hypot(gx, gz));
      }
      softA[j * SN + i] = a / 16; softD[j * SN + i] = c / 16;
    }
    for (let j = 0, o = 0; j < SN; j++) for (let i = 0; i < SN; i++, o += 4) { softB[o] = blur3(softA, i, j); softB[o + 1] = clamp(blur3(softD, i, j), 0, 1) * 255; }
    softTex.needsUpdate = true;
  };
  const tex = new THREE.DataTexture(new Uint8Array(DEPTH_N * DEPTH_N).fill(255), DEPTH_N, DEPTH_N, THREE.RedFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  uniforms['uDepthTex' + key].value = tex;
  const back = new Uint8Array(DEPTH_N * DEPTH_N);
  let world = null, cx = 0, cz = 0, nx = 0, nz = 0, row = -1, baked = false;
  const bakeRows = (count) => {
    for (let end = Math.min(DEPTH_N, row + count); row < end; row++) {
      const z = nz + (row + 0.5 - DEPTH_N / 2) * DEPTH_CELL;
      for (let i = 0; i < DEPTH_N; i++) {
        const d = -world.groundAt(nx + (i + 0.5 - DEPTH_N / 2) * DEPTH_CELL, z);
        back[row * DEPTH_N + i] = Math.sqrt(clamp((d + 2) / DEPTH_RANGE, 0, 1)) * 255;   // sqrt: fine near the shore, reaches 80 m
      }
    }
    if (row >= DEPTH_N) {   // finished: publish
      tex.image.data.set(back); tex.needsUpdate = true;
      if (softTex) bakeSoft(back);
      cx = nx; cz = nz; row = -1; baked = true;
      uniforms['uDepthRect' + key].value.set(cx, cz, DEPTH_SIZE);
    }
  };
  return {
    attach(w) { world = w; },
    // The origin moved (origin.js): the baked map stays where it was in the world, so only its rectangle moves.
    shift(dx, dz) {
      cx -= dx; cz -= dz; nx -= dx; nz -= dz;
      if (baked) uniforms['uDepthRect' + key].value.set(cx, cz, DEPTH_SIZE);
    },
    update(focus) {
      if (!world || typeof world.groundAt !== 'function') return;
      if (row >= 0) { bakeRows(DEPTH_ROWS); return; }
      if (!baked || Math.abs(focus.x - cx) > DEPTH_REBAKE || Math.abs(focus.z - cz) > DEPTH_REBAKE) {
        nx = Math.round(focus.x / DEPTH_CELL) * DEPTH_CELL; nz = Math.round(focus.z / DEPTH_CELL) * DEPTH_CELL; row = 0;
        bakeRows(baked ? DEPTH_ROWS : DEPTH_N);   // first bake is done in one go
      }
    },
  };
}

// ---- the world both read: home ground, moved by the origin, a bump the test can raise (a ground mod), an away floor ----
const G = { ox: 0, oz: 0, bump: 0, away: false, calls: 0 };
const BOX = [180, -260, 260, -180];   // the bump's box (global metres), on the course
const world = { groundAt(x, z) {
  G.calls++;
  const gx = x + G.ox, gz = z + G.oz;
  if (G.away) return -40 + 6 * Math.sin(gx * 0.01) * Math.cos(gz * 0.013);
  let h = W.groundAt(gx, gz);
  if (G.bump && gx >= BOX[0] && gx <= BOX[2] && gz >= BOX[1] && gz <= BOX[3]) h += G.bump * Math.cos((gx - 220) * 0.03) ** 2;
  return h;
} };
const mkU = () => ({ uDepthTex: { value: null }, uDepthRect: { value: new THREE.Vector4() }, uDepthTex2: { value: null }, uDepthRect2: { value: new THREE.Vector4() }, uDepthSoft: { value: null } });
const UN = mkU(), UR = mkU();
const mk = (f, U) => [f(U), f(U, 192, 24, 600, 6, '2', 'uDepthSoft')];
const NEW = mk(createDepthMap, UN), OLD = mk(REF, UR);
for (const m of [...NEW, ...OLD]) m.attach(world);
let callsNew = 0, callsOld = 0, frames = 0, publishes = 0, firstBad = '';
const step = (fx, fz) => {
  const f = { x: fx, z: fz };
  let c = G.calls; for (const m of NEW) m.update(f); callsNew += G.calls - c;
  c = G.calls; for (const m of OLD) m.update(f); callsOld += G.calls - c;
  frames++;
  for (const [k, key] of [['uDepthTex', 'near'], ['uDepthTex2', 'far'], ['uDepthSoft', 'soft']]) {
    const a = UN[k].value, b = UR[k].value;
    if (a.version !== b.version || Buffer.compare(Buffer.from(a.image.data.buffer), Buffer.from(b.image.data.buffer)) !== 0) { if (!firstBad) firstBad = `${key} at frame ${frames}`; }
  }
  for (const k of ['uDepthRect', 'uDepthRect2']) if (!UN[k].value.equals(UR[k].value) && !firstBad) firstBad = `${k} at frame ${frames}`;
};
publishes = () => UN.uDepthTex.value.version + UN.uDepthTex2.value.version;
const sail = (x0, z0, x1, z1, v = 5, dt = 1 / 60) => {   // a straight leg at v m/s, one update a frame
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / (v * dt));
  for (let i = 1; i <= n; i++) step(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n);
};
let fx = 52, fz = -70;
const leg = (x, z, v) => { sail(fx, fz, x, z, v); fx = x; fz = z; };
step(fx, fz);
leg(300, -300, 8);            // the harbour out to the reef passage
G.bump = 4; groundModsChanged(...BOX);   // a ground mod where both maps already have the bump's cells
leg(150, -150, 8);            // back over it
leg(330, -330, 12);
// creep until a near bake is under way, then change the ground mid-bake (rows already baked hold the old bump)
let midBake = false;
for (let i = 0; i < 3000 && !midBake; i++) { step(fx += 0.2, fz -= 0.2); if (NEW[0].busy() && OLD.length) { G.bump = -3; groundModsChanged(...BOX); midBake = true; } }
ok('a ground mod landed while the near map was being baked', midBake);
for (let i = 0; i < 400; i++) step(fx += 0.2, fz -= 0.2);
leg(220, -220, 12);
leg(900, 600, 25);
// an origin shift of one step (4096 m) on x, as origin.js does it: every map moves by -dx, the ground's frame by +dx
{ const dx = 4096, dz = 0; G.ox += dx; G.oz += dz; for (const m of [...NEW, ...OLD]) m.shift(dx, dz); fx -= dx; fz -= dz; }
leg(fx + 400, fz + 300, 25);
// a region change: the floor is another function from the next frame on
{ const prev = REGION.pkg; REGION.pkg = { id: 'test-away' }; G.away = true; leg(fx + 300, fz - 200, 25); REGION.pkg = prev; G.away = false; leg(fx - 250, fz + 100, 25); }
leg(fx + 700, fz + 50, 40);   // long run: far map rebakes too
const nearV = UN.uDepthTex.value.version, farV = UN.uDepthTex2.value.version;
ok('textures and rectangles byte-equal to the old baker every frame', !firstBad, firstBad ? 'first difference: ' + firstBad : `${frames} frames, near map published ${nearV - 1} times, far ${farV - 1}`);
ok('the course rebaked both maps several times', nearV > 20 && farV > 4, `near ${nearV}, far ${farV}`);
const st = NEW.map((m) => m.stats);
ok('the reuse cut groundAt calls by more than 70%', callsNew < callsOld * 0.3,
  `groundAt calls: old ${callsOld}, new ${callsNew} (${(100 - callsNew / callsOld * 100).toFixed(1)}% fewer); cells copied: near ${st[0].reused}, far ${st[1].reused}`);
// a 60 m move in the open: count one near rebake
{ const A = createDepthMap(mkU()); A.attach(world); A.update({ x: 3000, z: 1200 }); const c0 = A.stats.groundAt; A.update({ x: 3061, z: 1200 }); for (let i = 0; i < 20; i++) A.update({ x: 3061, z: 1200 });
  ok('one 61 m rebake samples only the 20 new columns', A.stats.groundAt - c0 === 20 * 192, `${A.stats.groundAt - c0} groundAt calls (a full bake is ${192 * 192})`); }
process.exit(fails ? 1 : 0);
