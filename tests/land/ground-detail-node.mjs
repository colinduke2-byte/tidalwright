// The ground up close (ground-detail.js) and its one painted texture (ground-tex.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/land/ground-detail-node.mjs        prints ok / FAIL lines, exits 1 on a failure
//  1. the texture: 256 x 256, tiles without a seam, every channel's mean 0.5 with a good spread and level over each quarter, the same
//     every time, made once (one shared uniform), repeats and has mipmaps, quick to make;
//  2. the shader text: two reads close by (the mottling and the strokes) and one further out (the great patches), three in between and no more, each only where no layer before has made it, from this texture and the strokes laid over each other in one, every read a textureGrad, derivatives taken before the first branch, braces
//     balanced, no number without a point; it is in the ground's program after the rock and before the wet sand;
//  3. the switch off: no text and no uniforms, and the ground's shader is what it was;
//  4. GROUND_LOOK's numbers are sane: grass marks average to 1, the scales are whole 4096ths (they keep their place at a move of the origin).
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { bakeGroundTex, groundTex, groundTexStats, GROUND_TEX } from '../../ground-tex.js';
import { strokeTex, GROUND_DETAIL as G, GROUND_LOOK as L } from '../../ground-detail.js';
import { SHIFT_STEP } from '../../origin.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// 1. the texture
ok(groundTexStats.made === 0, 'nothing is made at import');
const U = groundTex(), t = U.value, S = GROUND_TEX.size, d = t.image.data, cold = groundTexStats.ms;
ok(groundTex() === U && G.uniforms.uTwGdTex === U && groundTexStats.made === 1, 'made once, one uniform object for everybody');
ok(t.isDataTexture && S === 256 && d.length === S * S * 4 && t.wrapS === THREE.RepeatWrapping && t.wrapT === THREE.RepeatWrapping && t.generateMipmaps && t.minFilter === THREE.LinearMipmapLinearFilter && t.colorSpace === THREE.NoColorSpace && t.anisotropy >= 4 && t.anisotropy <= 8, '256 x 256 RGBA8, repeats, mipmaps, anisotropy 4 to 8, no colour space');
let ms = Infinity, same = true; for (let k = 0; k < 5; k++) { const a = performance.now(), e = bakeGroundTex(); ms = Math.min(ms, performance.now() - a); if (k === 0) same = e.every((v, i) => v === d[i]); }
ok(same, 'the same every time'); ok(ms < 60, `made in ${ms.toFixed(1)} ms warm (${cold.toFixed(1)} ms the first time, code cold)`);
'grass,sand,stone,mottle'.split(',').forEach((name, c) => {
  const at = (x, y) => d[((y & (S - 1)) * S + (x & (S - 1))) * 4 + c] / 255; let m = 0, q = 0; const Q = [0, 0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = at(x, y); m += v; q += v * v; Q[(y >> 7) * 2 + (x >> 7)] += v; }
  m /= S * S; const sd = Math.sqrt(q / S / S - m * m); let inn = 0, seam = 0;
  for (let i = 0; i < S; i++) { seam += Math.abs(at(S - 1, i) - at(0, i)) + Math.abs(at(i, S - 1) - at(i, 0)); for (let k = 15; k < 240; k += 16) inn += (Math.abs(at(k, i) - at(k + 1, i)) + Math.abs(at(i, k) - at(i, k + 1))) / 15; }
  ok(Math.abs(m - 0.5) < 0.004 && sd > 0.12 && sd < 0.25, `${name}: mean ${m.toFixed(3)}, spread ${sd.toFixed(3)}`);
  ok(seam < inn * 1.35, `${name}: no seam (step over the edge ${(seam / S / 2).toFixed(3)}, inside ${(inn / S / 2).toFixed(3)})`);
  if (c < 3) ok(Math.max(...Q) - Math.min(...Q) < 0.07 * S * S / 4, `${name}: no quarter stands out, so the repeat does not show`);
});

// 2. the shader text
const head = G.fragHead(), frag = G.frag(), code = (head + frag).replace(/\/\/.*$/gm, ''), n = (r) => (code.match(r) || []).length;
ok(n(/uniform sampler2D/g) === 1 && n(/textureGrad\(uTwGsTex/g) === 2 && n(/textureGrad\(/g) === 2 && n(/twRockMottle\(vTwWorld, twDx, twDy\)/g) === 1 && n(/texture2?D?\(/g) === 0, 'three reads, with their own derivatives: the strokes, the great patches, and the rock\'s mottling');
ok(/if \(twGa0 < 1\.0\) \{\s*if \(twMo < 0\.0\)/.test(code) && /if \(twGa1 > 0\.0\) \{\s*vec4 twGp0 = textureGrad/.test(code) && L.mid[0] < L.near[1] && L.mid[1] >= L.near[1], 'the mottling is not read where the patches have taken over, nor the patches close by, and the strokes end inside that change (no ring)');
ok(/if \(twMo < 0\.0\) twMo = /.test(code) && /if \(twGh0 \|\| twBr\.a < 0\.0\) twG2 = textureGrad/.test(code), 'neither is made twice');
{ // the strokes, fine and broad laid over each other
  const ST = strokeTex(), s = ST.value, e = s.image.data, N = S * 4, K = [0, 0, 0, 0]; let seam = 0, inn = 0; for (let i = 0; i < e.length; i++) K[i & 3] += e[i];
  ok(ST === strokeTex() && G.uniforms.uTwGsTex === ST && s.image.width === N && e.length === N * N * 4 && s.wrapS === THREE.RepeatWrapping && s.generateMipmaps && s.colorSpace === THREE.NoColorSpace && s.anisotropy === GROUND_TEX.anisotropy, 'strokes: made once, 1024 x 1024 RGBA8, repeats, mipmaps');
  ok(K.every((k) => Math.abs(k / N / N / 255 - 0.5) < 0.004), `strokes: means ${K.map((k) => (k / N / N / 255).toFixed(3)).join(' ')}`);
  for (let i = 0; i < N; i++) { const p = (x, y) => e[(y * N + x) * 4]; seam += Math.abs(p(N - 1, i) - p(0, i)) + Math.abs(p(i, N - 1) - p(i, 0)); inn += Math.abs(p(500, i) - p(501, i)) + Math.abs(p(i, 500) - p(i, 501)); }
  ok(seam < inn * 1.35, `strokes: no seam (${(seam / inn).toFixed(2)} of a step inside)`);
}
ok(code.lastIndexOf('dFd') < code.indexOf('if (') && n(/fwidth/g) === 0, 'derivatives are taken before the first branch');
ok(n(/\{/g) === n(/\}/g) && n(/\(/g) === n(/\)/g) && !/undefined|NaN|\[object/.test(code), 'braces and numbers are whole');
ok(!/[^\w.-]\d+(?![\w.])(?!\s*\/)/.test(code.replace(/vec\d|mat\d/g, '')), 'every number is a float');
ok(/uTwUw\.x < 0\.5/.test(code) && /uTwRefl < 0\.5/.test(code) && /vTwWorld\.y > uTwSea - 0\.05/.test(code), 'nothing under water or in the mirror');
const src = readFileSync(new URL('../../terrain.js', import.meta.url), 'utf8'), a = src.indexOf('GROUND_DETAIL.frag()');
ok(a > src.indexOf('ROCK_FRAG()}') && a > 0 && a < src.indexOf('float twWetK = 0.0'), 'in the ground\'s program, after the paths and the rock, before the wet sand');

// 3. the switch
G.on = false; ok(G.fragHead() === '' && G.frag() === '' && Object.keys(G.uniforms).length === 0, 'off: no text, no uniforms'); G.on = true;
ok(G.frag() === frag && Object.keys(G.uniforms).length === 3, 'and on again');

// 4. the numbers
for (const k of ['strokes', 'great']) { const r = SHIFT_STEP / Math.hypot(...L[k]); ok(L[k].every(Number.isInteger) && r > 1 && r < 120, `${k}: repeats every ${r.toFixed(1)} m, in step with the origin`); }
const lum = (c) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15, avg = L.root.map((v, i) => (v + L.tip[i]) / 2);
ok(avg.every((v) => Math.abs(v * L.grassLift - 1) < 0.02), `grass marks average ${avg.map((v) => v.toFixed(2)).join(', ')}: the island keeps its colours`);
ok(lum(L.root) < 0.8 && L.tip[0] / L.tip[2] > 1 && L.root[0] / L.root[2] < 1, 'roots darker and cooler, tips yellower');
ok(Math.abs((lum(L.edgeGrass) + lum(L.edgeSand)) / 2 - 1) < 0.03, 'the two sides of the grass\'s edge even out');
ok(L.near[0] < L.near[1] && L.near[1] >= 45 && L.near[1] <= 100 && L.alone[0] < L.alone[1] && L.alone[1] <= L.near[0] && L.far[0] >= 300 && L.far[1] <= 500, `strokes to ${L.near[1]} m, great patches to ${L.far[1]} m`);
ok(L.snow < 0.06 && L.sand * L.sandDark < 1 && L.stone < 0.9 && L.strength > 0 && L.strength <= 1.5, 'the marks stay soft');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
