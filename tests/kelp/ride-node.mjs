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
for (const line of ['float kUp = smoothstep(0.86, 0.935, kH) * uKRide;', 'kSink -= kUp * ((1.0 - kH) * kHt * 0.93 + 0.02 + 0.26 *', 'uTwSea * mix(kH, 1.0, kUp) - kSink', 'float kRide = uKRide * smoothstep(0.5, 0.8, kH);', 'exp(-a.z * dp)', 'kWo += kRide * vec3('])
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

// ---- the ride
const U = ocean.uniforms, W = U.uWaveA.value, WB = U.uWaveB.value, PH = U.uWavePh.value, fr = (x) => x - Math.floor(x);
function place(ix, iz, y0, kHt, px, kH, pz, t, out) {   // KELP_VERT without the sway (it moves things sideways only)
  const sea = SEA.y, r = kH < 0 ? 0 : Math.min(1, kH), kUp = sm(0.86, 0.935, r), x = ix + px, z = iz + pz;
  let y = y0 + kH * kHt + sea * (r + (1 - r) * kUp) + kUp * ((1 - r) * kHt * 0.93 + 0.02 + 0.26 * fr(Math.sin(ix * 0.129 + iz * 0.782) * 437.58));
  const ride = sm(0.5, 0.8, r), dp = Math.max(sea - y, 0); let dx = 0, dy = 0, dz = 0;
  for (let i = 0; i < U.uWaveN.value; i++) { const a = W[i], f = a.z * (a.x * x + a.y * z) - WB[i].x * t + PH[i], k = Math.exp(-a.z * dp); dx += a.x * WB[i].y * Math.cos(f) * k; dz += a.y * WB[i].y * Math.cos(f) * k; dy += a.w * Math.sin(f) * k; }
  out.x = x + ride * dx; out.y = y + ride * dy; out.z = z + ride * dz; return out;
}
const p = { x: 0, y: 0, z: 0 }; let rnd = 1; const r = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
for (const [name, wave] of [['a calm', 0.4], ['a fresh breeze', 1.3], ['a storm', 3.4]]) for (const tide of [-0.52, 0, 0.52]) {
  ocean.setWeather({ wave, chop: Math.min(wave, 2) }); ocean.update?.(1 / 30, 1, { x: 0, z: 0 }); SEA.set(tide);
  let stemHi = -9, topHi = -9, topLo = 9, hs = 0;
  for (const lod of ['near', 'mid', 'far']) { const P = G[lod].position.array, L = G[lod].aLeaf.array;
    for (let q = 0; q < 14; q++) {
      const g = -8 - r() * 14, ix = (r() - 0.5) * 300, iz = (r() - 0.5) * 300, top = -0.15 - r() * 0.3, t = r() * 400;
      for (let i = 0; i < P.length / 3; i += 1 + ((r() * 5) | 0)) {
        if (P[i * 3 + 1] < 0.55) continue; place(ix, iz, g, top - g, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], t, p);
        const s = ocean.heightAt(p.x, p.z, t), over = p.y - s; hs = Math.max(hs, Math.abs(s - tide));
        if (P[i * 3 + 1] < 0.93) stemHi = Math.max(stemHi, over); else { topHi = Math.max(topHi, over); topLo = Math.min(topLo, over); }
      }
    } }
  ok(`${name}, tide ${tide} m (waves to ${hs.toFixed(1)} m): stems and tops give way`, stemHi < 0.2 && topHi < 0.3 && topLo > -0.9, `stem at most ${stemHi.toFixed(2)} m over the water, the floating top ${topLo.toFixed(2)} to ${topHi.toFixed(2)} m`);
}
SEA.set(0); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
