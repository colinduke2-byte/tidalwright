// The footpaths the ground draws (ground-ways.js), node only:
//   node --import ./tests/zone/on-index.mjs tests/land/ways-node.mjs        prints ok / FAIL lines, exits 1 on a failure
//  1. the map holds the true distance to the path's edge (trails.js distToTrail, over every way) at random points, on Driftwood Key's own
//     footpaths and on a long trail; the rim reads as no way; the steps it is built in are short;
//  2. one island's map is up at a time, the nearest; it keeps its place in the sea when the origin moves; far off, unregistered or
//     released there is none and the uniform is back on its 1 x 1 stand-in; every map made is freed;
//  3. the shader text: it is in the ground's own program with its numbers, reads its map once, takes its derivatives under a uniform
//     test only, and is not there with the switch off; terrain.js calls the hooks;
//  4. every island's ways share one surface (one colour pair a map).
import { readFileSync } from 'node:fs';
import * as T from '../../trails.js';
import { PATHS } from '../../keyplan.js';
import { GROUND_WAYS as G, WAYS_LOOK as L, bakeWays, registerWays } from '../../ground-ways.js';
import { shift, shiftTo } from '../../origin.js';
import { mulberry } from '../../islands/common.js';
import * as THREE from 'three';
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const run = (g) => { let r = g.next(), n = 0, worst = 0, t = performance.now(), t0 = t; while (!r.done) { r = g.next(); n++; const u = performance.now(); worst = Math.max(worst, u - t); t = u; } return { M: r.value, n, worst, ms: t - t0 }; };
const inf = { x0: -Infinity, x1: Infinity, z0: -Infinity, z1: Infinity };
/** The map as the shader reads it: bilinear, clamped at the rim. */
export function readMap(M, x, z) {
  const u = Math.min(M.nx - 1, Math.max(0, (x - M.x0) / M.cell - 0.5)), v = Math.min(M.nz - 1, Math.max(0, (z - M.z0) / M.cell - 0.5)), i = Math.min(M.nx - 2, u | 0), j = Math.min(M.nz - 2, v | 0), a = u - i, b = v - j, k = j * M.nx + i, d = M.data;
  return L.lo + (L.hi - L.lo) / 255 * ((d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + M.nx] * (1 - a) + d[k + M.nx + 1] * a) * b);
}

// 1. the distances
const keyWays = PATHS.map((P) => ({ pts: T.smoothPath(P.pts, T.TRAIL.sample, 4), hw: T.TRAIL.hw }));
const rng = mulberry(77), long = [{ pts: T.smoothPath([[0, 0], [90, 40], [160, 30], [260, 120], [300, 260], [620, 300]], 1.5, 6), hw: T.TRAIL.hw }];
for (const [name, ways, tol] of [['Driftwood Key', keyWays, 0.12], ['a 700 m trail', long, 0.2]]) {
  for (let k = 0; k < 3; k++) run(bakeWays(ways));   // (warm)
  const { M, n, worst, ms } = run(bakeWays(ways));
  let far = 0, off = 0, joined = 0, seen = 0, wide = 0;
  for (let k = 0; k < 20000; k++) {
    const w = ways[(rng() * ways.length) | 0], p = w.pts[(rng() * w.pts.length) | 0], x = p[0] + (rng() - 0.5) * 9, z = p[1] + (rng() - 0.5) * 9;
    const ds = ways.map((q) => T.distToTrail({ ...inf, pts: q.pts }, x, z) - q.hw).sort((a, b) => a - b), e = Math.min(L.hi, Math.max(L.lo, ds[0])), got = readMap(M, x, z), d = got - e;
    if (Math.abs(e) > 1.5) continue;                       // (what shows: the path, its edge and the worn grass)
    const near = ds.length > 1 && ds[1] - ds[0] < L.join + 1;   // where two ways meet they run together a little: only ever wider
    if (near) { joined++; if (d > tol + 0.2 || d < -(L.join / 4 * 3 + tol)) wide++; continue; }
    seen++; if (Math.abs(d) > tol && ds[0] > -T.TRAIL.hw + M.cell) far++; off = Math.max(off, ds[0] > -T.TRAIL.hw + M.cell ? Math.abs(d) : 0);
  }
  ok(far <= seen * 0.005, `${name}: ${M.nx} x ${M.nz} cells of ${M.cell.toFixed(2)} m; at ${seen} points the edge is where the path has it (${far} off by more than ${tol} m, worst ${off.toFixed(2)})`);
  ok(wide === 0, `${name}: at ${joined} points by a fork the two ways only run together (${wide} out)`);
  let rim = 255; for (let i = 0; i < M.nx; i++) rim = Math.min(rim, M.data[i], M.data[(M.nz - 1) * M.nx + i]); for (let j = 0; j < M.nz; j++) rim = Math.min(rim, M.data[j * M.nx], M.data[j * M.nx + M.nx - 1]);
  ok(rim === 255 && M.nx <= L.maxN && M.nz <= L.maxN, `${name}: the rim reads as no way, at most ${L.maxN} cells a side`);
  { let miss = 0, on = 0; const n = L.grid, q = (L.fringe + 1.4 - L.lo) * 255 / (L.hi - L.lo), bit = (i, j) => (M.grid[(j * n + i) >> 5] >> ((j * n + i) & 31)) & 1;      // the shader's lookup, at every cell of the map and between the cells
    for (let z = 0; z < M.nz; z++) for (let x = 0; x < M.nx; x++) if (M.data[z * M.nx + x] < q) for (const d of [0.01, 0.5, 0.99]) for (const e of [0.01, 0.5, 0.99]) if (!bit(Math.floor((x + d) / M.nx * n), Math.floor((z + e) / M.nz * n))) miss++;
    for (let i = 0; i < n * n; i++) on += bit(i % n, i / n | 0);
    ok(miss === 0 && on < n * n * 0.7 && n * n <= 512, `${name}: every place by a way is in one of the ${n} x ${n} parts that read the map; they are ${(100 * on / n / n).toFixed(0)}% of it`); }
  ok(ms / n < 1, `${name}: ${ms.toFixed(1)} ms in ${n} steps, ${(ms / n).toFixed(2)} ms each (under 1), the longest ${worst.toFixed(2)} ms`);
}

// 2. one map at a time
{
  let made = 0, freed = 0; const seen = new Set();
  const settle = (x, z) => { for (let i = 0; i < 400; i++) { G.pick(x, z); const l = G.live; if (l && !seen.has(l.tex)) { seen.add(l.tex); made++; l.tex.addEventListener('dispose', () => freed++); } } };
  const U = G.uniforms, none = U.uTwWayTex.value, off = () => G.live === null && U.uTwWayTex.value === none && U.uTwWayRect.value.z === 0;
  ok(none.image.width === 1 && off(), 'at first there is no map, only the 1 x 1 stand-in');
  const a = registerWays('a', { ways: keyWays, colours: ['#ffffff', '#808080'] }), far = keyWays.map((w) => ({ hw: w.hw, pts: w.pts.map(([x, z]) => [x + 900, z]) })), b = registerWays('b', { ways: far, colours: ['#ff0000', '#000000'] });
  G.pick(0, 0); ok(G.live === null, 'the first frame only begins the map');
  settle(0, 0); ok(G.live?.id === 'a' && U.uTwWayTex.value === G.live.tex, 'then the nearest island\'s map is up');
  const R = U.uTwWayRect.value.clone(), at = (x, z) => [(x - U.uTwWayRect.value.x) * U.uTwWayRect.value.z, (z - U.uTwWayRect.value.y) * U.uTwWayRect.value.w], uv0 = at(3, -11);
  settle(500, 0); ok(G.live?.id === 'b' && U.uTwWayMid.value.r === 1 && U.uTwWayMid.value.g === 0 && G.stats.textures === 1, 'sailing on to the next island swaps it, with that island\'s colours');
  settle(440, 0); ok(G.live?.id === 'b', 'half way between them it does not flicker back');
  settle(0, 0); ok(G.live?.id === 'a' && U.uTwWayRect.value.equals(R), 'and back');
  shift(4096, -8192); G.place(); const uv1 = at(3 - 4096, -11 + 8192);
  ok(Math.abs(uv0[0] - uv1[0]) + Math.abs(uv0[1] - uv1[1]) < 1e-9 && U.uTwWayRect.value.x === R.x - 4096, 'a move of the origin leaves the map where it is in the sea');
  settle(3 - 4096, -11 + 8192); ok(G.live?.id === 'a', 'and it is still the nearest there');
  settle(3, -11); ok(off(), 'another place at the same local metres has none of it (another region)');
  shiftTo(0, 0); settle(0, 0); ok(G.live?.id === 'a', 'home again: up again');
  settle(0, 5000); ok(off(), 'out at sea there is none');
  G.pick(0, 0, true); ok(G.live?.id === 'a', 'a teleport builds it at once'); settle(0, 0);
  const a2 = registerWays('a', { ways: keyWays, colours: ['#00ff00', '#808080'] }); ok(off(), 'an island built again drops its old map');
  settle(0, 0); a(); ok(G.live?.id === 'a' && G.registered === 2, 'the old island\'s disposer leaves the new one alone');
  a2(); ok(off() && G.registered === 1, 'an island unloaded takes its map with it');
  settle(500, 0); G.release(); ok(off(), 'the terrain gone: released'); b(); G.pick(500, 0); ok(off() && G.registered === 0, 'nothing registered, nothing up');
  ok(made >= 6 && freed === made && G.stats.textures === 0, `every map made was freed (${freed} of ${made})`);
  ok(registerWays('c', { ways: [], colours: ['#fff', '#fff'] })() === undefined && G.registered === 0, 'an island without ways registers nothing');
}

// 3. the shader text
{
  const { createTerrainTiles } = await import('../../terrain.js');
  const { makeToonMaterial } = await import('../../shared.js');
  const field = { meshHeight: () => -50, paint: (x, z, h, ny, o) => o.set(1, 1, 1), shapes: [], islandAt: () => null, mods: false };
  const text = () => { const m = makeToonMaterial({ vertexColors: true, key: 'tw-terrain' }), t = createTerrainTiles({ field, material: m, parent: new THREE.Group() }), s = { uniforms: {}, vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader }; m.onBeforeCompile(s); t.dispose(); return s; };
  const s = text(), F = s.fragmentShader, i = F.indexOf('if (uTwWayRect.z > 0.0)'), body = G.frag();
  ok(i > 0 && i > F.indexOf('#include <color_fragment>') && F.indexOf('uniform sampler2D uTwWayTex') < F.indexOf('void main') && F.indexOf('uTwGsTex') < F.indexOf('void main') && F.indexOf('vec4(-1.0), twBr') < i, 'the ways are in the ground\'s fragment shader, after its colour, with the texture they use and the shared read before them');
  ok(['uTwWayTex', 'uTwWayRect', 'uTwWayMid', 'uTwWaySide', 'uTwWayGrid'].every((k) => s.uniforms[k] === G.uniforms[k] && F.includes(k)), 'its uniforms are the live ones');
  ok((body.match(/texture\w*\(/g) || []).length === 2 && (body.match(/textureLod\(uTwWayTex/g) || []).length === 1 && (body.match(/twBr = textureGrad\(uTwGsTex/g) || []).length === 1 && !/twFsNoise/.test(body), 'one read of the map a pixel, and by a way the strokes, left for ground-detail.js; no noise');
  const inner = body.slice(body.indexOf('if (twYe')); ok(!/dFd|fwidth/.test(inner) && /dFdx/.test(body) && body.split('{').length === body.split('}').length, 'the derivatives are all taken under the uniform\'s test only');
  ok(!/undefined|NaN|\[object/.test(body) && !/[^\w.]\d+(?![\w.])(?!\.)/.test(body.replace(/\/\/.*$/gm, '').replace(/^.*(ivec2 twYi|uTwWayGrid\[).*$/gm, '')), 'its numbers are all floats (but for the grid\'s bits)');
  ok(/vTwWorld\.y > uTwSea - 0\.05/.test(body), 'never on ground below the water');
  ok([...body.matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)].every((m) => +m[1] < +m[2]), 'every smoothstep runs upward (the other way round is undefined in GLSL)');
  G.on = false; const o = text().fragmentShader; G.on = true; ok(!o.includes('uTwWay'), 'switched off there is none of it');
  const src = readFileSync(new URL('../../terrain.js', import.meta.url), 'utf8');
  ok(/GROUND_WAYS\.pick\(fx, fz, free\)/.test(src) && /GROUND_WAYS\.place\(\)/.test(src) && /GROUND_WAYS\.release\(\)/.test(src), 'terrain.js picks, places and releases the map');
}

// 4. one surface an island
{
  const by = new Map(); for (const d of T.TRAILS) if (d.surface !== 'boards' && d.ends !== 'gull') by.set(d.island, new Set([...(by.get(d.island) || (d.island === 'home' ? ['sand'] : [])), d.surface]));
  ok([...by.values()].every((s) => s.size === 1 && T.SURF[[...s][0]]), `each island's ways are of one surface (${[...by].map(([k, s]) => `${k} ${[...s].join('+')}`).join(', ')})`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
