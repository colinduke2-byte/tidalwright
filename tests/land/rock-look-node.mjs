// Rock on steep ground (rock-look.js, terrain.js, cliff-kit.js, shore.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/land/rock-look-node.mjs
//   1. ROCK_LOOK.v 1 builds exactly the text of before v 2 (its hash), on = false builds none, v 2 builds the new one;
//   2. v 2: every read of the texture is a textureGrad (no derivative inside a branch), at most 3 on a rock pixel, none but in a branch;
//   3. the ground, the cliff faces and the boulders share the one texture, and v 1 binds nothing.
import { createHash } from 'node:crypto';
import * as THREE from 'three';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const { ROCK_LOOK, createTerrainTiles } = await import('../../terrain.js'), R = await import('../../rock-look.js'), { groundTex } = await import('../../ground-tex.js');
const { makeToonMaterial } = await import('../../shared.js'), K = await import('../../cliff-kit.js'), S = await import('../../shore.js');
const compile = (m) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader }; m.onBeforeCompile(sh, null); return sh; };
const ground = () => { const m = makeToonMaterial({ vertexColors: true }); createTerrainTiles({ field: { meshHeight: () => -5, islandAt: () => null, shapes: [], paint() {}, mods: false }, material: m, parent: new THREE.Group() }); return compile(m); };
const count = (s, re) => (s.match(re) || []).length;
ok(ROCK_LOOK === R.ROCK_LOOK && ROCK_LOOK.on && ROCK_LOOK.v === 2, 'ROCK_LOOK is on, v 2, and terrain.js still hands it out');
{ // 1
  const v2 = ground().fragmentShader;
  ROCK_LOOK.v = 1; const g1 = ground(), v1 = g1.fragmentShader;
  const a = v1.indexOf('float twRockU('), b = v1.indexOf('return t;\n}', a) + 11, c = v1.indexOf('        if (vTwWorld.y > -0.5) {', b), d = v1.indexOf('float twWetK', c);
  const cut = v1.slice(c, v1.lastIndexOf('diffuseColor.rgb = mix(diffuseColor.rgb, twStone, twHi * twOut);', d)), h = createHash('sha1').update(v1.slice(a, b) + cut).digest('hex').slice(0, 12);
  ok(h === '382c3556008b', `v 1 is the old text, letter for letter (${h})`);
  ok(!g1.uniforms.uTwRockTex && !/uTwRockTex|twRockK/.test(v1), 'v 1 binds no texture and has nothing of v 2');
  ROCK_LOOK.on = false; const off = ground().fragmentShader; ROCK_LOOK.on = true; ROCK_LOOK.v = 2;
  ok(!/twRock|twStone|twRk\b/.test(off), 'on = false draws no rock detail');
  ok(/vec4 twStone\(/.test(v2) && /twRockK = /.test(v2) && !/twRockU/.test(v2), 'v 2 draws the new stone');
}
{ // 2
  const H = R.STONE_HEAD(), F = R.ROCK_FRAG2(), all = H + F;
  ok(!/\btexture\(|texture2D\(/.test(all) && count(all, /fwidth/g) === 0, 'v 2 reads the texture with textureGrad only');
  ok(count(H, /textureGrad\(/g) === 4 && count(F, /textureGrad\(/g) === 1, 'three reads on rock (mottle, blocks, facets), one more within reach, one more on weathered high ground');
  ok(count(R.FACE_FRAG2(['a', 'b', 'c', 'd'], 'e'), /textureGrad\(/g) === 0 && /float sWd = /.test(R.FACE_FRAG2(['a', 'b', 'c', 'd'], 'e')), 'the cliff faces carry the weed and barnacles of the rock beside them, with no read of their own');
  ok(count(H, /twStoneFine\(/g) === 2 && /if \(fw < 0\.\d+\) \{\s+float g = [^;]*v = twStoneFine\(/.test(H) && count(R.PROP_FRAG(), /if \(rF < 0\.\d+\) rV \*= 1\.0 \+ twStoneFine\(/g) === 1, 'the fine grain is read only where a pixel covers less than about 1 cm');
  { // the fine grain leaves the mean tone alone (the shader's formulas over the whole texture, patches full, half and none)
    const D = groundTex().value.image.data, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, cl = (x, a, b) => Math.min(b, Math.max(a, x)), k = { lava: 1, chalk: -1, stone: 0 }, body = H.slice(H.indexOf('float deep ='), H.indexOf('return v * g;')).replace(/\/\/.*/g, '').replace(/float /g, 'let ').replace(/smoothstep/g, 'ss').replace(/clamp/g, 'cl').replace(/max/g, 'Math.max');
    const f = new Function('t', 'a', 'kind', 'ss', 'cl', body + 'return v;');
    for (const n in k) { let s = 0, q = 0, c = 0; for (const a of [-0.17, 0, 0.17]) for (let i = 0; i < D.length; i += 4) { const v = f({ r: D[i] / 255 - 0.5, g: D[i + 1] / 255 - 0.5, b: D[i + 2] / 255 - 0.5, a: D[i + 3] / 255 - 0.5 }, a, k[n], ss, cl); s += v; q += v * v; c++; } const m = s / c, d = Math.sqrt(q / c - m * m); ok(Math.abs(m) < 0.01 && d < 0.14 && d > 0.015, `fine grain, ${n}: mean ${m.toFixed(4)}, spread ${d.toFixed(3)}`); }
  }
  const g = ground().fragmentShader; ok(!/dFd[xy]/.test(F) && g.indexOf('vec3 twDx = dFdx(vTwWorld)') > 0 && g.indexOf('vec3 twDx = dFdx(vTwWorld)') < g.indexOf('float twRockK = 0.0;'), 'the derivatives are taken once by terrain.js, before the first branch');
}
{ // 3
  const T = groundTex(), g = ground(), f = compile(K.chalkMaterial()), r = compile(S.mats().rock);
  ok(g.uniforms.uTwRockTex === T && f.uniforms.uTwRockTex === T && r.uniforms.uTwRockTex === T, 'ground, cliff faces and boulders share one texture');
  ok(/twStone\(vTwWorld/.test(f.fragmentShader) && K.chalkMaterial() === K.chalkMaterial(), 'the cliff faces draw the same stone, one material per set of colours');
  for (const [n, s] of [['ground', g], ['face', f], ['boulder', r]]) ok(count(s.fragmentShader, /uniform sampler2D uTwRockTex/g) === 1 && count(s.fragmentShader, /\{/g) === count(s.fragmentShader, /\}/g), `${n}: declared once, braces match`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
