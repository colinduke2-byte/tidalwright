// Phase 14, structures group A (S-01, S-09, S-13, S-15): the lights of the towns, the Key and the Cays lighthouse, in node.
//   node --import ./tests/zone/on-index.mjs tests/p14/lights-node.mjs        prints PASS / FAIL lines, exits 1 on a failure
// Checks:
//  1. the bloom blur (post.js) steps one source texel at a time: one very bright texel blurs into ONE smooth hump that falls away
//     from its middle (the old 1.6-texel step left zeros between five peaks: the lattice of dots round far town lights), and
//     the chain of smaller levels spreads it wider without gaps; the bright pass is capped and the levels' weights sum to 1
//  2. the far town (town-kit buildFar) draws its lit windows, doorways and lamps as light points, not as outsized quads in the
//     additive glow layer; every house owns its own points; the lamps are owned by the dusk (-1); the layer is a Points object
//     with a colour attribute that the town's lighting code drives
//  3. the light points' material: additive, fogged by the haze in its shader, round (soft rim), never smaller than a floor
//  4. a steep street is a regular flight of steps: every tread level across the way, all risers the same, none over 0.18 m;
//     a gentle street has no flat-topped cells standing at different heights (the setts follow the ground)
//  5. the lit panes of a building's glass give one light point each, in front of the pane; a lantern's four panes give one
//  6. the Cays lighthouse windows: five, one per wall row they sit in, each in a real wall segment
import { readFileSync } from 'node:fs';
const Kit = await import('../../town-kit.js');
const POST = await import('../../post.js');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };

// ---- 1. the bloom blur, as the shader samples it (bilinear fetches at +-1.385 and +-3.231 steps, weights as in BLUR_FRAG)
const src = readFileSync(new URL('../../post.js', import.meta.url), 'utf8');
const W0 = 0.2270270270, W1 = 0.3162162162, W2 = 0.0702702703, O1 = 1.3846153846, O2 = 3.2307692308;
const fetch = (a, x) => { const i = Math.floor(x - 0.5), f = x - 0.5 - i, g = (k) => (k >= 0 && k < a.length ? a[k] : 0); return g(i) * (1 - f) + g(i + 1) * f; };   // texel centres at k + 0.5
const blur1 = (a, step, outN = a.length) => {   // one pass, a -> outN texels (outN = a.length / 2 halves), `step` source texels per tap
  const out = new Float64Array(outN), sc = a.length / outN;
  for (let k = 0; k < outN; k++) { const x = (k + 0.5) * sc; out[k] = fetch(a, x) * W0 + (fetch(a, x + O1 * step) + fetch(a, x - O1 * step)) * W1 + (fetch(a, x + O2 * step) + fetch(a, x - O2 * step)) * W2; }
  return out;
};
const hump = (a) => { let p = 0; for (let k = 1; k < a.length; k++) if (a[k] > a[p]) p = k; let mono = true; for (let k = p + 1; k < a.length; k++) if (a[k] > a[k - 1] + 1e-12) mono = false; for (let k = p - 1; k >= 0; k--) if (a[k] > a[k + 1] + 1e-12) mono = false; return { p, mono }; };
const one = new Float64Array(64); one[32] = 1;
const oldB = blur1(one, 1.6), newB = blur1(one, POST.BLOOM.step);
const gaps = (a) => { let g = 0; const nz = [...a].map((v, i) => [v, i]).filter(([v]) => v > 1e-6).map(([, i]) => i); for (let i = nz[0]; i <= nz[nz.length - 1]; i++) if (a[i] < 1e-6) g++; return g; };
ok(gaps(oldB) > 0 && !hump(oldB).mono, 'the old 1.6-texel step splits one bright texel into separate dots (the lattice)', [...oldB.slice(26, 39)].map((v) => +v.toFixed(3)));
ok(POST.BLOOM.step === 1 && gaps(newB) === 0 && hump(newB).mono, 'the blur steps one texel: one smooth hump, falling away from its middle', [...newB.slice(27, 38)].map((v) => +v.toFixed(3)));
const q8 = blur1(newB, 1, 32), q16 = blur1(blur1(q8, 1), 1, 16);
ok(hump(q8).mono && gaps(q8) === 0 && hump(q16).mono && gaps(q16) === 0, 'the eighth and sixteenth levels stay one smooth hump each');
const width = (a, sc) => { let s = 0, m = 0; for (let k = 0; k < a.length; k++) { s += a[k]; m += a[k] * ((k + 0.5) * sc - 32.5) ** 2; } return Math.sqrt(m / s); };
ok(width(q16, 4) > width(oldB, 1) * 2, 'the smaller levels spread the light wider than the old wide step did', { old: +width(oldB, 1).toFixed(2), sixteenth: +width(q16, 4).toFixed(2) });
ok(Math.abs(POST.BLOOM.w.reduce((a, b) => a + b, 0) - 1) < 1e-9 && POST.BLOOM.cap >= 6 && POST.BLOOM.cap <= 16, 'the bloom levels sum to 1 and the bright pass is capped (6 to 16)', POST.BLOOM);
ok(!/1\.6 \/ rt/.test(src) && /blur\(rtD, rtE, 1, 0\)/.test(src) && /min\(b, uCap\)/.test(src), 'post.js: no wide step left, the chain runs to the sixteenth level, the bright pass uses the cap');

// ---- 2. the far town's lights
const H = () => 0;
const spec = (key, x, z, o = {}) => ({ key, f: { x, y: 1, z, ry: 0, w: 7, d: 5, front: { x, z: z + 3 } }, s: { wall: Kit.PAL.stone, roof: Kit.ROOFC.slate, seed: 3, storeys: o.storeys ?? 1, doorX: 0 } });
const specs = [spec('tavern', 0, 0, { storeys: 2 }), spec('cottage0', 20, 0)];
const L = { quay: { x0: -5, x1: 5, z0: 20, z1: 30, y: 1.3 }, lamps: [{ x: 3, y: 1, z: 8 }, { x: 12, y: 1, z: 8 }] };
const K = Kit.makeKit(H), hs = Kit.buildFar(K, L, specs);
const kinds = K.spr.kind, n = kinds.length;
ok(hs.length === 2 && K.glow.pos.length === 0, 'the far town writes no quads into the additive glow layer (the outsized hard quads are gone)', { glowVerts: K.glow.pos.length / 3 });
ok(kinds.filter((k) => k === 0).length >= 6 && kinds.filter((k) => k === 1).length === 2 && kinds.filter((k) => k === 2).length === 2, 'windows and doorways, one point per lamp, one dim lift per house', { windows: kinds.filter((k) => k === 0).length, lamps: kinds.filter((k) => k === 1).length, lifts: kinds.filter((k) => k === 2).length });
const Ly = Kit.lightsLayer(K.spr, 'test'); Ly.owner = Kit.lightsOwner(Ly, K.owner.spr);
const ownOf = (kind) => [...Ly.owner].filter((_, i) => kinds[i] === kind);
ok(ownOf(1).every((o) => o === -1) && ownOf(0).every((o) => o === 0 || o === 1) && new Set(ownOf(0)).size === 2, 'each house owns its windows; the lamps go with the dusk', { lamps: ownOf(1), houses: [...new Set(ownOf(0))] });
ok(Ly.mesh.isPoints && Ly.mesh.geometry.attributes.color.count === n && Ly.mesh.geometry.attributes.aSize.count === n && Ly.lit.length === n * 3, 'the lights are one Points object with colour, size and fade per point');
const lampSize = Ly.mesh.geometry.attributes.aSize.array.filter((_, i) => kinds[i] === 1);
ok(lampSize.every((s) => s < 1.2), 'a far lamp is the size of the near one (it was a 5.5 m halo fan and 1.8 m quads)', [...lampSize]);
const wr = K.spr.pos.filter((_, i) => i % 3 === 2).filter((_, i) => kinds[i] === 0);
ok(wr.every((z) => z > 2.5 && z < 3.2), 'the window points sit just in front of the front wall, not floating out from it', wr.map((z) => +z.toFixed(2)));

// ---- 3. the material
const M = Kit.lightsMaterial(), MR = Kit.lightsMaterial(true);
ok(M.blending === 2 && !M.depthWrite && M.depthTest && M.vertexColors && M === Kit.lightsMaterial(), 'additive, depth tested, shared');
ok(/twHazeScale/.test(M.vertexShader) && /uHazeP/.test(M.vertexShader) && /pow\(1\.0 - hk, uAir\)/.test(M.vertexShader), 'the haze dims the lights (they no longer ignore the air)');
ok(/max\(rw, uMinPx\)/.test(M.vertexShader) && /exp\(-r2/.test(M.fragmentShader) && /\(1\.0 - r2\)/.test(M.fragmentShader), 'round, soft to the rim, never smaller than the floor, dimmer as it shrinks below it');
ok(MR !== M && MR.uniforms.uRefl.value === 1, 'the reflections on the water have their own material');
ok(Kit.LIGHTS.minPx >= 1 && Kit.LIGHTS.minPx <= 3 && Kit.LIGHTS.fade[0] < Kit.LIGHTS.fade[1] && Kit.LIGHTS.fade[1] < 750, 'the floor is 1 to 3 px; the near town\'s window points are in before the far town takes over (750 m)', Kit.LIGHTS);

// ---- 4. steps and setts
{
  // (read from the mesh: the treads were boxes, and are now quads let into the ground at both sides; the level faces are the treads)
  const Ks = Kit.makeKit((x, z) => 0.3 * z);
  Kit.buildStreet(Ks, [{ x: 0, z: 0 }, { x: 0, z: 6 }], { hw: 1.2, steps: true });
  const p = Ks.solid.pos, tops = new Map();   // height -> how far across the way its level faces reach
  for (let i = 0; i < p.length; i += 9) if (Math.abs(p[i + 1] - p[i + 4]) < 1e-6 && Math.abs(p[i + 1] - p[i + 7]) < 1e-6) { const y = Math.round(p[i + 1] * 1000) / 1000, xs = [p[i], p[i + 3], p[i + 6]], r = tops.get(y) ?? [9, -9]; tops.set(y, [Math.min(r[0], ...xs), Math.max(r[1], ...xs)]); }
  const treads = [...tops].filter(([, r]) => r[1] - r[0] > 2 * 1.2 - 0.01).map(([y]) => y).sort((a, b) => a - b);
  const rises = treads.slice(1).map((y, i) => y - treads[i]);
  ok(treads.length >= 10 && rises.every((r) => r > 0.1 && r <= 0.181) && Math.max(...rises) - Math.min(...rises) < 0.02, 'a steep street: one full-width tread per step, risers equal and at most 0.18 m', { treads: treads.length, rises: [Math.min(...rises).toFixed(3), Math.max(...rises).toFixed(3)] });
}
{
  const Ks = Kit.makeKit((x, z) => 0.06 * z + 0.04 * x);
  Kit.buildStreet(Ks, [{ x: 0, z: 0 }, { x: 0, z: 6 }], { hw: 1.2, steps: true });
  const p = Ks.solid.pos; let worst = 0;
  for (let i = 0; i < p.length; i += 3) { const g = 0.06 * p[i + 2] + 0.04 * p[i]; if (Math.abs(p[i]) < 1.1) worst = Math.max(worst, Math.abs(p[i + 1] - g)); }
  ok(worst < 0.09, 'a gentle street: the setts follow the ground (no cell stands proud of its neighbours)', { worstAboveGround: +worst.toFixed(3) });
}

// ---- 5. glass to light points
{
  const Kg = Kit.makeKit(H), G = Kg.G, on = [1, 0.8, 0.5], off = [0.1, 0.1, 0.1];
  G.at(0, 0, 0, 0); G.tag = 1; G.gquad([-0.5, 1, 0], [0.5, 1, 0], [0.5, 2, 0], [-0.5, 2, 0], off, off, off, off, on, on, on, on);   // a window facing +z
  for (const [sx, sz, ry] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI / 2], [-1, 0, -Math.PI / 2]]) { G.push(10 + sx * 0.115, 3, sz * 0.115, ry); G.gquad([-0.1, -0.17, 0], [0.1, -0.17, 0], [0.1, 0.17, 0], [-0.1, 0.17, 0], off, off, off, off, on, on, on, on); G.pop(); }
  G.gquad([3, 1, 0], [4, 1, 0], [4, 2, 0], [3, 2, 0], off, off, off, off, off, off, off, off);   // never lit: no point
  const pts = Kit.glassLights({ pos: Kg.glass.pos, lit: Kg.glass.lit, tag: Kg.glass.sway });
  const p0 = pts.pos.slice(0, 3);
  ok(pts.size.length === 2, 'one point per lit window, the lantern\'s four panes as one, an unlit pane none', pts.size.length);
  ok(Math.abs(p0[0]) < 1e-6 && Math.abs(p0[1] - 1.5) < 1e-6 && p0[2] > 0.2 && p0[2] < 0.5, 'the point is in front of the middle of its pane', p0.map((v) => +v.toFixed(2)));
}

// ---- 6. the lighthouse windows
{
  const LH = await import('../../lighthouse.js');
  const ws = LH.towerWindows();
  ok(ws.length === 5 && new Set(ws.map((w) => w.j + w.r * 100)).size === 5 && ws.every((w) => w.y1 > w.y0 && w.y0 >= LH.TOWER.FLOOR && w.y1 <= LH.TOWER.TOP), 'five stair windows, each in its own wall segment', ws.map((w) => [w.j, w.r]));
  const ls = readFileSync(new URL('../../lighthouse.js', import.meta.url), 'utf8');
  ok(/'lh-lights'/.test(ls) && /lampPts\.lit\[i\] \* k/.test(ls), 'the lamp and the stair windows are light points, lit with the lamp');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
