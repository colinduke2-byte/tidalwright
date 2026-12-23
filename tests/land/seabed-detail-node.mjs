// The sea floor up close (seabed-detail.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/land/seabed-detail-node.mjs        prints ok / FAIL lines, exits 1 on a failure
//  1. the shader text: the ground's own texture and no other, two reads, both textureGrad and inside the range test; derivatives only outside
//     the branches; every name declared; braces balanced, numbers whole; only under the sea and never in the mirror; after the land's marks;
//  2. it stands alone: with GROUND_DETAIL off it declares the texture itself, with it on it does not declare it twice;
//  3. the switch off: no text, no uniforms;
//  4. the marks average 1 within 2 percent over the whole texture, on pale, tan and black sand, on rock and on the green floor;
//  5. the scales, the ripples and the slow waves are whole numbers of 1/4096: they keep their place at a move of the origin.
import { readFileSync } from 'node:fs';
import { bakeGroundTex, groundTex, groundTexStats, GROUND_TEX } from '../../ground-tex.js';
import { GROUND_DETAIL as G } from '../../ground-detail.js';
import { SEABED_DETAIL as D, SEABED_LOOK as L } from '../../seabed-detail.js';
import { SHIFT_STEP } from '../../origin.js';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };

// 1. the text
const frag = D.frag(), code = (D.fragHead() + frag).replace(/\/\/.*$/gm, ''), n = (r) => (code.match(r) || []).length, at = (s) => code.indexOf(s);
ok(n(/textureGrad\(uTwGdTex/g) === 2 && n(/textureGrad\(/g) === 2 && n(/texture(2D|Lod)?\(/g) === 0, 'two reads of the ground\'s texture, both with their own derivatives');
ok(at('textureGrad(') > at('if (sbK > 0.004'), 'and none outside the range');
ok(n(/dFd[xy]\(/g) === 0 && n(/fwidth/g) === 0 && n(/= twDx, sbY = twDy/g) === 1, 'no derivatives of its own: terrain.js takes them once, before any branch');
ok(n(/\{/g) === n(/\}/g) && n(/\(/g) === n(/\)/g) && !/undefined|NaN|\[object/.test(code), 'braces and numbers are whole');
ok(!/[^\w.-]\d+(?![\w.])(?!\s*\/)/.test(code.replace(/vec\d|mat\d/g, '')), 'every number is a float');
const used = new Set(code.match(/\bsb\w+/g)), made = new Set([...code.matchAll(/(?:float|vec[234]|bool) ([^;]*);/g)].flatMap((m) => m[1].match(/\bsb\w+(?= =)/g) || []));
ok([...used].every((v) => made.has(v)), `every name is declared (${used.size})${[...used].filter((v) => !made.has(v)).join(' ')}`);
ok(/uTwRefl < 0\.5/.test(code) && /sbH = uTwSea - vTwWorld\.y/.test(code) && L.top[0] >= 0.05 && L.top[1] > L.top[0], 'under the sea only, and not in its mirror');
ok(L.near[0] >= 10 && L.near[1] <= 32 && L.above[1] <= 6, `to ${L.near[1]} m under water; from above, to ${L.above[1]} m of depth`);
const src = readFileSync(new URL('../../terrain.js', import.meta.url), 'utf8');
ok(src.includes('${GROUND_DETAIL.frag()}${SEABED_DETAIL.frag()}') && src.includes('SEABED_DETAIL.uniforms') && src.includes('SEABED_DETAIL.fragHead()'), 'in the ground\'s program, right after the land\'s marks');

// 2. alone
ok(groundTexStats.made === 0, 'nothing is made at import');
ok(!/sampler2D/.test(D.fragHead()) && /sampler2D uTwGdTex/.test(G.fragHead()), 'the texture is declared once');
G.on = false; ok(/sampler2D uTwGdTex/.test(D.fragHead()) && D.uniforms.uTwGdTex === groundTex() && D.frag() === frag, 'and here when the land\'s marks are off'); G.on = true;
ok(groundTexStats.made === 1, 'one texture for both');

// 3. the switch
D.on = false; ok(D.fragHead() === '' && D.frag() === '' && Object.keys(D.uniforms).length === 0, 'off: no text, no uniforms'); D.on = true;

// 4. the mean (the shader's own sums, written out again; the two reads and the place are independent of each other)
const S = GROUND_TEX.size, d = bakeGroundTex(), sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
const lum = (c) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15, tx = (i) => { const o = (i % (S * S)) * 4; return [d[o] / 255 - 0.5, d[o + 1] / 255 - 0.5, d[o + 2] / 255 - 0.5, d[o + 3] / 255 - 0.5]; };
function marks(kind, sbL, steep = 0) {
  let m = 0, top = 0, k = 0;
  for (let i = 0; i < S * S; i += 1) {
    const a = tx(i), b = tx(i * 40503 + 977), w = Math.sin(i * 0.7331); let c;
    if (kind === 'sand') {
      const V = mix(L.dark, 1, sm(0.04, 0.3, sbL)) * mix(1, L.pale, sm(0.55, 1, sbL)), q = i * 2.399, Z = sm(-0.2, 0.25, b[3] + 0.16 * Math.sin(i * 1.93));
      const J = mix(-0.75 * Math.cos(2 * q), 1.5 * (0.6366 - Math.abs(Math.cos(q + Math.PI / 2))), Z) + 0.45 * Math.sin(2 * q), I = 0.3 + 0.7 * sm(-0.75, 0.35, w + 2.2 * b[3]);
      const U = sm(0.02, 0.2, b[3] - 0.07 * J * I), O = sm(0.27, 0.37, a[1]) * U, E = sm(0.2, 0.36, -a[1]) * U;
      const T = (a[1] * L.grain + (b[3] + b[1] * 0.5) * L.blotch + L.ripple * I * J) * V + O * L.shell * mix(1.6, 0.6, sm(0.1, 0.9, sbL)) - E * L.pebble;
      c = [1 + T - 0.03 * O, 1 + T, 1 + T + 0.08 * O];
    } else if (kind === 'green') { const t = Math.max(0, Math.min(1, a[0] * 0.85 + b[3] * 0.4 + 0.5)); c = L.fibre[0].map((v, j) => mix(v, L.fibre[1][j], t)); }
    else {
      const kn = (v) => Math.min(Math.abs(v - L.knobAt), L.knobTop) - L.knobMean, st = mix(1, L.stoneSteep, steep);
      let T = kn(b[3]) * L.knob[0] + kn(a[3]) * L.knob[1] + (Math.max(b[2], -0.22) * L.stone[0] + a[2] * L.stone[1]) * st + (b[3] + 0.06 * w) * L.stoneBlotch - L.pit * sm(0.1, 0.3, -a[1]) * sm(-0.1, 0.15, b[3]) + L.stoneLift;
      T *= mix(L.darkRock, 1, sm(0.04, 0.2, sbL)); const X = b[3] * 0.75 + a[3] * 0.45 + 0.05 * w, p = L.crustK * sm(0.05, 0.13, X), g = L.crustK * sm(0.05, 0.13, -X);
      c = [0, 1, 2].map((j) => (1 + T) * mix(mix(1, L.crust[0][j], p), L.crust[1][j], g));
    }
    const l = lum(c); m += l; top += l * sbL > 1.12 ? 1 : 0; k++;
  }
  return [m / k, top / k];
}
for (const [name, ...a] of [['tan sand', 'sand', 0.55], ['white sand', 'sand', 0.92], ['black sand', 'sand', 0.05], ['green floor', 'green', 0.45], ['rubble', 'rock', 0.3], ['black rock', 'rock', 0.05], ['a wall', 'rock', 0.2, 1]]) {
  const [m, top] = marks(...a); ok(Math.abs(m - 1) < 0.02, `${name}: the marks average ${m.toFixed(3)}`);
  if (a[1] > 0.5) ok(top < 0.06, `${name}: ${(top * 100).toFixed(1)} % brighter than white paper`);
}
ok(frag.includes('0.75 * cos(2.0 * sbQ)') && frag.includes('smoothstep(0.27, 0.37, sb1.g)') && frag.includes('smoothstep(0.2, 0.36, -sb1.g)') && frag.includes('sb1.r * 0.85 + sb2.a * 0.4'), '(the sums above are still the shader\'s)');

// 5. the origin
for (const k of ['fine', 'broad']) { const r = SHIFT_STEP / Math.hypot(...L[k]); ok(L[k].every(Number.isInteger) && r > 1 && r < 40, `${k}: repeats every ${r.toFixed(1)} m, in step with the origin`); }
ok([...L.rippleK, ...L.rippleWave].every(Number.isInteger), `ripples ${(SHIFT_STEP / Math.hypot(...L.rippleK)).toFixed(2)} m apart, in step with the origin`);
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
