// Sea colour, second pass (Phase 9 wave 2, A): what the sand, the grass and the open water look like through the water,
// worked out from the shader numbers themselves, so the look can be checked without a browser.
//   node tests/water/seacolour-look.mjs        (node only, no browser)
// It reads the numbers as text from sky.js (DAY uwShallow, uwDeep), shared.js (SEA_LOOK, uwAbs), ocean.js (sigma) and dive.js
// (the deep-water fog lift and falloff), runs the same maths the shaders do, and checks:
//  - a diver looking at pale sand sees it turn from pale near the surface to blue with depth: aqua-blue by 4 m, blue by 10 m,
//    never mint or sage (the first pass left it a grey-green from 2 to 6 m);
//  - seagrass stays darker than the sand at the same depth (dark reef and grass stay dark, the review's W4);
//  - the open water straight ahead stays a blue at every depth to 35 m, and at 25 m it is still a royal blue, not navy;
//  - from a boat, sand under 2 to 8 m of water reads turquoise to aqua (hue 165 to 200), not sage, and goes blue in deep water;
//  - seen from above, grass under shallow water stays darker than sand under the same water.
// Base colours are the game's own: shallow sand #f8e9bd (world.js / terrain.js), beach sand #f1d9a2 (shared.js), grass #4d9a58.
import { readFileSync } from 'node:fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, 'utf8');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'pass ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const num = (src, re, what) => { const m = src.match(re); if (!m) { ok('found ' + what, false); return null; } return m.slice(1).map(Number); };

// ---- the numbers, read from the source ----
const sky = read('sky.js'), shared = read('shared.js'), ocean = read('ocean.js'), dive = read('dive.js');
const day = sky.match(/^const DAY = \{[^}]*?uwShallow: '(#[0-9a-f]{6})', uwDeep: '(#[0-9a-f]{6})'/m);
ok('found sky.js DAY underwater colours', !!day);
const look = {};
const lookSrc = shared.match(/export const SEA_LOOK = \{([^}]*)\}/);
ok('found shared.js SEA_LOOK', !!lookSrc);
if (lookSrc) for (const [, k, v] of lookSrc[1].matchAll(/(\w+): ([\d.]+)/g)) look[k] = +v;
for (const k of ['washUw', 'washUwK', 'washUwDist', 'washTop', 'washTopK']) ok(`SEA_LOOK.${k} is a number`, Number.isFinite(look[k]), String(look[k]));
const abs = num(shared, /uwAbs: \{ value: new THREE\.Vector3\(([\d.]+), ([\d.]+), ([\d.]+)\)/, 'shared.js uwAbs');
const sigma = num(ocean, /vec3 sigma = vec3\(([\d.]+), ([\d.]+), ([\d.]+)\)/, 'ocean.js sigma');
const deep = num(dive, /_c\.copy\(dp\)\.multiplyScalar\(([\d.]+)\); _c\.g \+= ([\d.]+) \* day; _c\.b \+= ([\d.]+) \* day/, 'dive.js deep-water lift');
const up = num(dive, /fogUp\.r \+= ([\d.]+) \* day; fogUp\.g \+= ([\d.]+) \* day; fogUp\.b \+= ([\d.]+) \* day/, 'dive.js up lift');
const fk = num(dive, /const f1 = ([\d.]+), f0 = ([\d.]+), f2 = ([\d.]+)/, 'dive.js fog falloff');
// the generated shader must use the SEA_LOOK numbers (not a copy of them)
ok('shared.js underwater wash reads SEA_LOOK', /glf\(SEA_LOOK\.washUw\)/.test(shared) && /glf\(SEA_LOOK\.washUwK\)/.test(shared) && /glf\(SEA_LOOK\.washUwDist\)/.test(shared));
ok('ocean.js refraction wash reads SEA_LOOK', /SEA_LOOK\.washTop\.toFixed/.test(ocean) && /SEA_LOOK\.washTopK\.toFixed/.test(ocean));
if (fails) { console.log(`${fails} FAILED`); process.exit(1); }

// ---- colour helpers ----
const lin1 = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const srgb1 = (c) => { c = Math.max(c, 0); return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; };
const hex8 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const linHex = (h) => hex8(h).map(lin1);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hue = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 1e-6) return -1; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
const val = (c) => Math.max(...c);
const hex = (c) => '#' + c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const show = (c) => `${hex(c)} h${hue(c).toFixed(0)}`;

// ---- the shader maths (dive.js fog; shared.js underwater branch; ocean.js refraction), daytime, clarity 1 ----
const SH = linHex(day[1]), DP = linHex(day[2]);
function fog(d) {   // dive.js update: the fog colours are linear numbers mixed straight into display values
  const c = [DP[0] * deep[0], DP[1] * deep[0] + deep[1], DP[2] * deep[0] + deep[2]];
  let mid = mix(SH, c, sstep(0, 1, d / 34 + 0.15));
  let u = mix(mid, SH, 0.6).map((v, i) => v + up[i]);
  let dn = mix(mid, c, 0.6).map((v) => v * 0.45);
  const k = (f) => abs.map((a) => Math.exp(-d * a * f));
  mid = mid.map((v, i) => v * k(fk[0])[i]); u = u.map((v, i) => v * k(fk[1])[i]); dn = dn.map((v, i) => v * k(fk[2])[i]);
  return { mid, up: u, dn, dens: (3 / 105) * (0.72 + 0.78 * sstep(3, 45, d)) };
}
function diver(base, depth, camDepth, dist, upDir) {   // a surface at `depth`, seen from `camDepth`, `dist` metres away
  const F = fog(camDepth);
  const w = look.washUw * (1 - Math.exp(-(depth + dist * look.washUwDist) * look.washUwK));
  const L = lum(base);
  const lit = mix(base, [L, L, L], w).map((v, i) => v * Math.exp(-depth * abs[i]));
  const f = upDir > 0 ? mix(F.mid, F.up, sstep(0, 1, upDir)) : mix(F.mid, F.dn, sstep(0, 1, -upDir));
  return lit.map((v, i) => v + (f[i] - v) * (1 - Math.exp(-dist * F.dens * [1.5, 1, 0.84][i])));
}
function fromAbove(base, th) {   // seabed under `th` metres of water, looking straight down
  const s = base.map(lin1);
  const T = sigma.map((g) => Math.exp(-g * (th + 1.1 * th)));
  const w = look.washTop * (1 - Math.exp(-th * look.washTopK)), L = lum(s);
  const sw = mix(s, [L, L, L], w);
  const body = mix(SH, DP, sstep(0, 1, th / 28)).map((v) => v * (0.55 + 0.45 * sstep(1, 8, th)));
  return sw.map((v, i) => srgb1(v * T[i] + body[i] * (1 - T[i])));
}

const sand = hex8('#f8e9bd'), beach = hex8('#f1d9a2'), grass = hex8('#4d9a58');
// ---- diver ----
for (const [d, lo, hi] of [[2, 150, 200], [4, 180, 205], [6, 185, 210], [10, 195, 220], [15, 200, 225], [25, 205, 230]]) {
  const c = diver(sand, d, d - 1.5, 3, -0.5);
  ok(`diver: sand at ${d} m reads hue ${lo} to ${hi} (pale to blue, not mint)`, hue(c) >= lo && hue(c) <= hi, show(c));
}
for (const d of [2, 4, 6, 10]) {
  const s = diver(sand, d, d - 1.5, 3, -0.5), g = diver(grass, d, d - 1.5, 3, -0.5);
  ok(`diver: grass at ${d} m is darker than sand`, val(g) < val(s) * 0.85, `grass ${show(g)} sand ${show(s)}`);
}
for (const d of [1, 3, 6, 10, 15, 25, 35]) {
  const m = fog(d).mid;
  ok(`diver: open water ahead at ${d} m is blue (hue 190 to 230, short of indigo)`, hue(m) >= 190 && hue(m) <= 230, show(m));
}
const m25 = fog(25).mid;
ok('diver: open water ahead at 25 m is not dark navy (brightest channel at least 0.36)', val(m25) >= 0.36, show(m25));
// ---- from above ----
for (const [d, lo, hi] of [[2, 165, 190], [4, 175, 195], [8, 180, 200], [15, 185, 205], [30, 195, 225]]) {
  const c = fromAbove(beach, d);
  ok(`from above: sand under ${d} m reads hue ${lo} to ${hi} (turquoise to blue, not sage)`, hue(c) >= lo && hue(c) <= hi, show(c));
}
for (const d of [1, 2, 4]) {
  const s = fromAbove(beach, d), g = fromAbove(grass, d);
  ok(`from above: grass under ${d} m is darker than sand`, val(g) < val(s) * 0.85, `grass ${show(g)} sand ${show(s)}`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
