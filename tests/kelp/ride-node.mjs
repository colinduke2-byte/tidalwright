// Kelp rides the sea (kelpforest.js KELP_VERT), no browser:  node --import ./tests/zone/on-index.mjs tests/kelp/ride-node.mjs
// The plants' own triangles are carried through the shader's sums (written out again below; the test first checks that the shader still
// says the same) and laid against ocean.heightAt: in a calm, a fresh breeze and a storm, at low, mean and high water, near and far plants,
// nothing of a stem stands out of the water, and the floating tops stay with the surface. Also: a stem turns into the canopy in small steps,
// and its blades go all the way up. Exit code 1 on a failure.
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const KF = await import('../../kelpforest.js'), { createWorld } = await import('../../world.js'), { createOcean } = await import('../../ocean.js'), { SEA } = await import('../../sealevel.js');
let fails = 0; const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${info ? `  [${info}]` : ''}`); };
const src = readFileSync(new URL('../../kelpforest.js', import.meta.url), 'utf8');
for (const line of ['float kUp = smoothstep(0.86, 0.935, kH) * uKRide;', 'kSink -= kUp * ((1.0 - kH) * kHt * 0.93 + 0.02 + 0.26 *', 'uTwSea * mix(kH, 1.0, kUp) - kSink', 'float kRide = uKRide * smoothstep(0.5, 0.8, kH);', 'exp(-a.z * dp)', 'kWo += kRide * vec3(', 'vec3 d = kAx - P.xyz; d.y *= 0.6;', 'd.xz / sqrt(dot(d.xz, d.xz) + 0.09 * P.w * P.w)', 'mat3(instanceMatrix) * aAxis'])
  ok('the shader still says: ' + line, src.includes(line));

const kinds = {}; for (const k of ['home', 'kelprock']) kinds[k] = await import(`../../islands/${k}.js`);
const world = createWorld(new THREE.Scene(), { kinds, shore: await import('../../shore.js') }), scene = new THREE.Scene(); scene.background = new THREE.Color();
const ocean = createOcean(scene);
KF.createKelpForest({ scene, world, ocean, dive: { under: true, update() {} }, zones: { weights: { kelp: 1 } } });
const G = {}; scene.traverse((o) => { const m = /^kelp-(near|mid|far)$/.exec(o.name); if (m) G[m[1]] = o.geometry.attributes; });

// ---- the shape (H 18 m, where the shader puts it at still water)
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const H = 18, up = (h) => (h + sm(0.86, 0.935, h) * (1 - h) * 0.93) * H;
{
  const P = G.near.position.array, L = G.near.aLeaf.array, F = G.near.aFlex.array, leafY = [];
  let stem = 0, worst = 1, n = 0; const A = new THREE.Vector3(), B = new THREE.Vector3(), segs = [];
  for (let i = 0; i < P.length / 3; i += 3) {
    if (L[i * 2 + 1] > -0.5) { if (L[i * 2 + 1] < 0.01 && F[i] < 0.15) leafY.push(P[i * 3 + 1] * H); continue; }
    if (L[i * 2 + 1] > -6 || F[i] || F[i + 1] || F[i + 2]) continue;
    // (a stem's side: a, b on the lower ring, c on the upper, over b)
    A.set(P[i * 3 + 3], up(P[i * 3 + 4]), P[i * 3 + 5]); B.set(P[i * 3 + 6], up(P[i * 3 + 7]), P[i * 3 + 8]); const d = B.clone().sub(A); if (d.length() > 0.12) segs.push([A.clone(), B.clone(), d.normalize()]);
  }
  for (const s of segs) for (const q of segs) if (q[0].distanceTo(s[1]) < 1e-4) { n++; const c = s[2].dot(q[2]); worst = Math.min(worst, c); }
  ok('a stem never turns more than 35 degrees at one joint', n > 20 && worst > Math.cos(35 * Math.PI / 180), `${n} joints, the sharpest ${(Math.acos(worst) * 180 / Math.PI).toFixed(0)} degrees`);
  const lo = leafY.filter((y) => y > 2 && y < 8).length, hi = leafY.filter((y) => y > 9 && y < 15).length; let gap = 0; leafY.sort((a, b) => a - b); for (let i = 1; i < leafY.length; i++) gap = Math.max(gap, leafY[i] - leafY[i - 1]);
  ok('blades all the way up, more of them toward the top', hi > lo * 1.1 && gap < 1.2, `${lo} between 2 and 8 m, ${hi} between 9 and 15 m, no gap over ${gap.toFixed(2)} m`);
}

// ---- a diver among the stems: they bow aside whole, none is torn wide or broken at a corner
{
  const P = G.near.position.array, L = G.near.aLeaf.array, X = G.near.aAxis.array, F = G.near.aFlex.array, o = { x: 0, z: 0 }, rng = [];
  let wide = 0, leaf = 0, turn = 1, moved = 0; const at = (i, D) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; KF.kelpPush(x + X[i * 3], (y + X[i * 3 + 1]) * H, z + X[i * 3 + 2], y, D, o); moved = Math.max(moved, Math.hypot(o.x, o.z)); return new THREE.Vector3(x + o.x, y * H, z + o.z); };
  const was = (i) => new THREE.Vector3(P[i * 3], P[i * 3 + 1] * H, P[i * 3 + 2]);
  for (let i = 0; i < P.length / 3; i += 3) if (L[i * 2 + 1] < -6 && !F[i] && !F[i + 2] && P[i * 3 + 1] > 0.25 && P[i * 3 + 1] < 0.7 && rng.length < 24 && i % 7 < 3) rng.push(i);
  for (const s of rng) for (const off of [0, 0.02, 0.2, 0.6]) {
    const D = [new THREE.Vector4(P[s * 3] + X[s * 3] + off, P[s * 3 + 1] * H, P[s * 3 + 2] + X[s * 3 + 2] - off * 0.6, 1.5)], segs = [];
    for (let i = 0; i < P.length / 3; i += 3) {
      if (Math.abs(P[i * 3 + 1] * H - D[0].y) > 4 || L[i * 2 + 1] < -0.5 && L[i * 2 + 1] > -6) continue;
      const a = at(i, D), b = at(i + 1, D), c = at(i + 2, D), k = a.distanceTo(b) / was(i).distanceTo(was(i + 1));
      if (L[i * 2 + 1] > -0.5) { if (L[i * 2 + 1] < 0.01 && L[i * 2 + 3] < 0.01) leaf = Math.max(leaf, k); } else if (!F[i] && !F[i + 2] && Math.abs(P[i * 3 + 4] - P[i * 3 + 1]) * H < 0.06) { wide = Math.max(wide, k); const d = c.clone().sub(b); if (d.length() > 0.2) segs.push([b, c, d.normalize()]); }
    }
    for (const u of segs) for (const v of segs) if (v[0].distanceTo(u[1]) < 1e-4) turn = Math.min(turn, u[2].dot(v[2]));
  }
  ok('beside a diver a stem and a blade keep their width', rng.length > 10 && moved > 0.3 && wide < 1.3 && leaf < 1.3, `a stem at most ${wide.toFixed(2)} times as wide, a blade ${leaf.toFixed(2)}; pushed up to ${moved.toFixed(2)} m`);
  ok('and the stem bows, it does not break', turn > Math.cos(40 * Math.PI / 180), `sharpest joint ${(Math.acos(turn) * 180 / Math.PI).toFixed(0)} degrees`);
}

// ---- the ride
// (the sea over a plant is the sea of its own depth, as the shader's twAm and heightAt both have it: a full storm's long hills are not in the shallows)
const { hills, broke, FIELD_WAVES } = await import('../../wavefield.js'); let bedY = -60; const F1 = new Float64Array(13).fill(0); F1[3] = F1[7] = F1[8] = 1;
ocean.field.near = () => true; ocean.field.at = () => { F1[9] = -bedY; return F1; };
const share = (i) => broke(-bedY, ocean.uniforms.uFldS.value) * (i < FIELD_WAVES ? 1 : hills(-bedY, 1));
const U = ocean.uniforms, W = U.uWaveA.value, WB = U.uWaveB.value, PH = U.uWavePh.value, fr = (x) => x - Math.floor(x);
function place(ix, iz, y0, kHt, px, kH, pz, t, out) {   // KELP_VERT without the sway (it moves things sideways only)
  const sea = SEA.y, r = kH < 0 ? 0 : Math.min(1, kH), kUp = sm(0.86, 0.935, r), x = ix + px, z = iz + pz;
  let y = y0 + kH * kHt + sea * (r + (1 - r) * kUp) + kUp * ((1 - r) * kHt * 0.93 + 0.02 + 0.26 * fr(Math.sin(ix * 0.129 + iz * 0.782) * 437.58));
  const ride = sm(0.5, 0.8, r), dp = Math.max(sea - y, 0); let dx = 0, dy = 0, dz = 0;
  for (let i = 0; i < U.uWaveN.value; i++) { const a = W[i], f = a.z * (a.x * x + a.y * z) - WB[i].x * t + PH[i], k = share(i) * Math.exp(-a.z * dp); dx += a.x * WB[i].y * Math.cos(f) * k; dz += a.y * WB[i].y * Math.cos(f) * k; dy += a.w * Math.sin(f) * k; }
  out.x = x + ride * dx; out.y = y + ride * dy; out.z = z + ride * dz; return out;
}
const p = { x: 0, y: 0, z: 0 }; let rnd = 1; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
for (const [name, wave] of [['a calm', 0.4], ['a fresh breeze', 1.3], ['a storm', 3.4]]) for (const tide of [-0.52, 0, 0.52]) {
  ocean.setWeather({ wave, chop: Math.min(wave, 2) }); ocean.update?.(1 / 30, 1, { x: 0, z: 0 }); SEA.set(tide);
  let stemHi = -9, topHi = -9, topLo = 9, hs = 0;
  for (const lod of ['near', 'mid', 'far']) { const P = G[lod].position.array, L = G[lod].aLeaf.array;
    for (let q = 0; q < 14; q++) {
      const g = bedY = -8 - r() * 14, ix = (r() - 0.5) * 300, iz = (r() - 0.5) * 300, top = -0.15 - r() * 0.3, t = r() * 400;
      for (let i = 0; i < P.length / 3; i += 1 + ((r() * 5) | 0)) {
        if (P[i * 3 + 1] < 0.55) continue; place(ix, iz, g, top - g, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], t, p);
        const s = ocean.heightAt(p.x, p.z, t), over = p.y - s; hs = Math.max(hs, Math.abs(s - tide));
        if (P[i * 3 + 1] < 0.93) stemHi = Math.max(stemHi, over); else { topHi = Math.max(topHi, over); topLo = Math.min(topLo, over); }
      }
    } }
  ok(`${name}, tide ${tide} m (waves to ${hs.toFixed(1)} m): stems and tops give way`, stemHi < 0.2 && topHi < 0.3 && topLo > -0.9, `stem at most ${stemHi.toFixed(2)} m over the water, the floating top ${topLo.toFixed(2)} to ${topHi.toFixed(2)} m`);
}
SEA.set(0); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
