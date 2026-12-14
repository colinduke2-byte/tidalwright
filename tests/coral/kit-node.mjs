// Coral kit checks (node, no browser): real sizes, honest heights, triangle budgets, habitat recipes, earth palette.
// Run from the repo root: node --import ./tests/reef/register.mjs tests/coral/kit-node.mjs
import * as THREE from 'three';
const C = await import('../../corals.js');
let bad = 0;
const fail = (m) => { bad++; process.exitCode = 1; console.log('FAIL', m); };
const K = C.CORAL_KINDS, B = C.kitBounds();
// per-kind triangle budgets (full detail, cheap version) per variant, as on main before the size work (14 Dec)
const TRIS = {
  brain: [[320, 80], [320, 80]], staghorn: [[518, 189], [429, 171]], elkhorn: [[324, 224], [363, 300]],
  plate: [[720, 288], [400, 160]], pillar: [[210, 105], [330, 165]], finger: [[225, 135]],
  lettuce: [[588, 84], [924, 132]], star: [[180, 20], [500, 100]], fire: [[144, 32], [144, 32]],
  fan: [[224, 66], [440, 126]], whip: [[162, 90], [162, 90]], anemone: [[572, 215]], carpet: [[348, 106]],
  zoanthid: [[458, 67], [458, 67]], barrel: [[256, 112], [256, 112]], tube: [[320, 150], [192, 90]], vase: [[224, 96]],
  rope: [[220, 75]], encrust: [[90, 27], [90, 27]], coralline: [[188, 68]], grass: [[216, 40]], pen: [[172, 89]],
  black: [[490, 140], [490, 140]], cup: [[264, 84]], bleached: [[751, 267], [294, 248], [320, 80]], dead: [[174, 174]],
  rubble: [[121, 85], [121, 85]],
};

// 1. every kind has a real size, and its shape at the most scale and stretch fits inside it
for (const key of Object.keys(K)) {
  const d = K[key], size = C.KIT_SIZE[key];
  if (!size) { fail(key + ' has no real size in KIT_SIZE'); continue; }
  const gh = Math.max(...B[key].map((v) => v.h)), gw = Math.max(...B[key].map((v) => v.w));
  const syMax = d.sy?.[1] ?? 1.1;
  // h and w are the tallest and widest at scale 1 with the most stretch (so the height caps in the placer are true)
  if (d.h + 1e-6 < gh * syMax - 0.01) fail(`${key} h ${d.h} is below its shape (${(gh * syMax).toFixed(2)} m)`);
  if (d.w + 1e-6 < gw * 1.1 - 0.01) fail(`${key} w ${d.w} is below its shape (${(gw * 1.1).toFixed(2)} m)`);
  if (d.h > gh * syMax * 1.15 + 0.02) fail(`${key} h ${d.h} is far above its shape (${(gh * syMax).toFixed(2)} m): the caps would be too tight`);
  const sTop = Math.min(d.s[1], d.sCap), tall = sTop * gh * syMax, wide = sTop * gw * 1.1;
  if (d.s[1] > d.sCap + 1e-6) fail(`${key} scale range ${d.s[1]} goes past its cap ${d.sCap.toFixed(2)} (hand-placed corals use the range uncapped; the placer's free: true uses the scale it is given)`);
  if (tall > size[0] + 0.01) fail(`${key} grows ${tall.toFixed(2)} m tall, real tallest ${size[0]} m`);
  if (wide > size[1] + 0.01) fail(`${key} grows ${wide.toFixed(2)} m wide, real widest ${size[1]} m`);
  const big = C.KIT_BIG[key];
  if (big && (d.bigCap * gh * syMax > big[0] + 0.01 || d.bigCap * gw * 1.1 > big[1] + 0.01)) fail(`${key} signature colony outgrows ${big}`);
  console.log(key.padEnd(10), 'tallest', tall.toFixed(2), 'of', size[0], '| widest', wide.toFixed(2), 'of', size[1], '| tris', B[key].map((v) => v.tris + '/' + v.loTris).join(' '));
}
// nothing in the open kit stands taller than a diver except what really does (pillar, rods and plumes, black coral, barrels)
const tallKinds = Object.keys(K).filter((k) => C.KIT_SIZE[k]?.[0] > 1.6);
for (const k of tallKinds) if (!['pillar', 'whip', 'black', 'barrel'].includes(k)) fail(k + ' is allowed taller than 1.6 m');

// 2. triangle budgets unchanged
for (const key of Object.keys(K)) if (!TRIS[key] || TRIS[key].length !== B[key].length) fail(key + ' has no triangle budget for each of its shapes');
for (const [key, list] of Object.entries(TRIS)) list.forEach(([hi, lo], v) => {
  const b = B[key][v]; if (!b) return fail(key + ' variant ' + v + ' missing');
  if (b.tris > hi) fail(`${key}[${v}] full detail ${b.tris} triangles, budget ${hi}`);
  if (b.loTris > lo) fail(`${key}[${v}] cheap version ${b.loTris} triangles, budget ${lo}`);
});

// 3. recipes follow the habitat, stay deterministic, and the eight sites stay distinct
const types = Object.keys(C.HABITAT_DOMINANT);
for (const t of Object.keys(C.REEF_TYPES)) if (!C.HABITAT_DOMINANT[t] || !C.HABITAT_SIGNATURE[t]) fail('reef type ' + t + ' has no habitat lists');
for (const t of types) for (let seed = 1; seed <= 60; seed++) {
  const R = C.reefRecipe(t, seed);
  if (R.dominant.length !== 3) fail(`${t} seed ${seed}: ${R.dominant.length} dominant kinds`);
  for (const k of R.dominant) if (!C.HABITAT_DOMINANT[t].includes(k)) fail(`${t} seed ${seed}: ${k} dominates, not a ${t} coral`);
  for (const k of R.missing) if (C.HABITAT_DOMINANT[t].includes(k)) fail(`${t} seed ${seed}: ${k} is missing, but it leads ${t} reefs`);
  if (!C.HABITAT_SIGNATURE[t].includes(R.signature)) fail(`${t} seed ${seed}: signature ${R.signature}`);
  if (JSON.stringify(R) !== JSON.stringify(C.reefRecipe(t, seed))) fail(t + ' recipe not deterministic');
}
const seen = new Set();
for (const s of C.REEF_SPOTS) seen.add(JSON.stringify([C.reefRecipe(s.type, s.seed).dominant, C.reefRecipe(s.type, s.seed).signature]));
if (seen.size < C.REEF_SPOTS.length) fail('two reef spots share dominant kinds and a signature');

// 4. palette: hard corals stay in earth tones (low to mid saturation, warm or olive hue); accents live on sponges, fans, cups
const src = (await import('node:fs')).readFileSync(new URL('../../corals.js', import.meta.url), 'utf8');
const pal = src.slice(src.indexOf('const PAL = {'), src.indexOf('};', src.indexOf('const PAL = {')));
const hard = ['brain', 'stag', 'elk', 'plate', 'pillar', 'finger', 'lettuce', 'star', 'fire'];
let earth = 0, all = 0; const hsl = {};
for (const name of hard) {
  const m = pal.match(new RegExp('\\n\\s*' + name + ": \\[([^\\]]*)\\]")); if (!m) { fail('no palette for ' + name); continue; }
  for (const hex of m[1].match(/#[0-9a-f]{6}/gi)) { new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace); all++; if (hsl.s < 0.5 && (hsl.h < 0.2 || hsl.h > 0.95)) earth++; }
}
console.log('hard coral colours in earth tones:', earth, 'of', all);
if (earth < all * 0.8) fail('fewer than 80% of hard coral colours are earth tones');
// sea grass reads olive, not lime
const g = src.match(/seaGrass\(seed\) \{[^\n]*\n[^\n]*dark = C\('(#[0-9a-f]{6})'\), light = C\('(#[0-9a-f]{6})'\)/i);
if (!g) fail('sea grass colours not found'); else { new THREE.Color(g[2]).getHSL(hsl, THREE.SRGBColorSpace); if (hsl.s > 0.45) fail('sea grass too bright ' + g[2]); }
const rsrc = (await import('node:fs')).readFileSync(new URL('../../reef.js', import.meta.url), 'utf8');
const rg = rsrc.match(/turtleGrass\(seed\) \{[^\n]*\n[^\n]*dark = C\('(#[0-9a-f]{6})'\), light = C\('(#[0-9a-f]{6})'\)/i);
if (!rg) fail('reef.js sea grass colours not found'); else { new THREE.Color(rg[2]).getHSL(hsl, THREE.SRGBColorSpace); if (hsl.s > 0.45) fail('reef.js sea grass too bright ' + rg[2]); }

// 5. the home reef's own kit (reef.js) keeps the same real sizes, and grows no Indo-Pacific shapes
const RB = (await import('../../reef.js')).reefKitBounds();
const SZ = { ...C.KIT_SIZE, boulder: C.KIT_SIZE.star, duster: [0.35, 0.3] };
for (const [key, k] of Object.entries(RB)) {
  if (k.swap !== undefined) { if (k.shapes.length) fail(`reef.js still builds ${key} (an Indo-Pacific kind)`); continue; }
  if (key === 'rock') continue;
  const size = SZ[key]; if (!size) { fail('reef.js kind ' + key + ' has no real size'); continue; }
  const gh = Math.max(...k.shapes.map((v) => v.h)), gw = Math.max(...k.shapes.map((v) => v.w));
  if (k.h + 0.01 < gh * k.sy[1]) fail(`reef.js ${key} h ${k.h} is below its shape (${(gh * k.sy[1]).toFixed(2)} m)`);
  const sTop = Math.min(k.s[1], k.hMax / k.h), tall = sTop * gh * k.sy[1], wide = sTop * gw * 1.1;
  if (tall > size[0] + 0.01) fail(`reef.js ${key} grows ${tall.toFixed(2)} m tall, real tallest ${size[0]} m`);
  if (wide > size[1] + 0.01) fail(`reef.js ${key} grows ${wide.toFixed(2)} m wide, real widest ${size[1]} m`);
  console.log('reef.js', key.padEnd(9), 'tallest', tall.toFixed(2), 'of', size[0], '| widest', wide.toFixed(2), 'of', size[1]);
}

console.log(bad ? bad + ' coral kit checks failed' : 'all coral kit checks passed');
