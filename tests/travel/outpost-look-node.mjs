// The outposts after dark and from afar, node only:
//   node --import ./tests/zone/on-index.mjs tests/travel/outpost-look-node.mjs [--verbose]     prints PASS / FAIL, exits 1 on a failure
// 1. buildOutpostLights: every window, lantern and lamp a step brings is lit, the light on the ground lies on something, nothing is lit by day
// 2. buildOutpostFar: a few hundred triangles with the outline and the colours of the full mesh, at the distance where they swap
// 3. createOutposts: one draw a site by day, near or far; at most two more after dark (and the beacon's halo); the swap holds steady near
//    its distance, and a lens (birding.js) brings the full mesh back
import * as THREE from 'three';
import { render, groundTris } from '../home/render-lib.mjs';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const O = await import('../../outposts.js'), { SHARED } = await import('../../shared.js');
let bad = 0; const V = process.argv.includes('--verbose'), ok = (c, m, why = '') => { if (!c) bad++; if (!c || V) console.log(`${c ? 'PASS' : 'FAIL'}  ${m}${c || !why ? '' : '  ' + why}`); };
const G = (x, z) => W.groundAt(x, z), ALL = O.OUTPOST_STEPS.map((s) => s.id), tris = (T) => T.pos.length / 9;
const siteOf = (S) => ({ ...S, ...O.placeSite(G, ISLANDS.find((I) => I.id === S.island), S) });
const mids = (T) => { const out = []; for (let i = 0; i < T.pos.length; i += 9) out.push({ x: (T.pos[i] + T.pos[i + 3] + T.pos[i + 6]) / 3, y: (T.pos[i + 1] + T.pos[i + 4] + T.pos[i + 7]) / 3, z: (T.pos[i + 2] + T.pos[i + 5] + T.pos[i + 8]) / 3, i, b: Math.max(...T.lit.slice(i, i + 9)) }); return out; };
const near = (L, q, r) => L.filter((m) => Math.hypot(m.x - q.x, m.z - q.z) < r);
let most = 0, mostFar = 0, worst = 1, worstC = 0;
for (const S of O.SITES) {
  const P = siteOf(S);
  // ---- 1. the lights
  const L = O.buildOutpostLights(P, ALL, G), again = O.buildOutpostLights(P, ALL, G), glass = mids(L.glass), glow = mids(L.glow);
  ok(JSON.stringify(L) === JSON.stringify(again), `${S.id}: the lights are the same each time`);
  for (const k of ['glass', 'glow']) ok(L[k].pos.length > 0 && L[k].pos.length % 9 === 0 && L[k].col.length === L[k].pos.length && L[k].lit.length === L[k].pos.length && [...L[k].pos, ...L[k].col, ...L[k].lit].every(Number.isFinite), `${S.id}: ${k} is whole triangles with a day and a lit colour`);
  ok(L.glow.col.every((c) => c === 0), `${S.id}: no glow on the ground by day`);
  ok(glass.every((m) => { for (let c = 0; c < 9; c++) if (L.glass.lit[m.i + c] <= 0) return false; return m.b > 0.6; }), `${S.id}: every pane is lit`);
  const panes = O.outpostPanes(P, ALL, G), windows = panes.filter((q) => Math.min(q.w, q.d) < 0.08), lamps = panes.filter((q) => Math.min(q.w, q.d) >= 0.08);
  ok(windows.length >= 3 && windows.every((q) => glass.some((m) => Math.hypot(m.x - q.x, m.y - q.y, m.z - q.z) < 0.6)), `${S.id}: the hut's windows are lit (${windows.length})`);
  const head = { x: P.x + Math.sin(P.a) * P.len, z: P.z + Math.cos(P.a) * P.len };
  ok(near(lamps, P.stall, 2).length === 1 && near(glass, P.stall, 2).length > 0, `${S.id}: a lantern at the stall`);
  ok(near(lamps, head, 5.2).some((q) => q.w < 0.35) && near(glow, head, 5.2).length > 0, `${S.id}: a lantern at the jetty's head, and its light on the boards`);
  ok(near(glow, P.smoke, 1.2).length > 6, `${S.id}: the smokehouse's embers glow`);
  ok(near(glass, P.beacon, 0.5).some((m) => m.y > P.beacon.y + 5), `${S.id}: the beacon's lamp is lit`);
  const n = (b) => { const q = O.buildOutpostLights(P, b, G); return tris(q.glass) + tris(q.glow); }, by = ALL.map((_, i) => n(ALL.slice(0, i + 1)));
  ok(by.every((v, i) => v > 0 && (ALL[i] === 'store' ? v === by[i - 1] : i === 0 || v > by[i - 1])), `${S.id}: each step but the store adds its own light`, by.join(' '));
  most = Math.max(most, by[5]);
  // the light on the ground lies a little over the ground, the porch or the deck (the smokehouse's own glow is inside it)
  const deck = P.keeper ? 1.15 : O.OUTPOST.deckY + 0.05, pos = L.glow.pos; let hang = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], up = y - G(x, z), ox = x - P.x, oz = z - P.z, u = ox * Math.sin(P.a) + oz * Math.cos(P.a), v = Math.abs(ox * Math.cos(P.a) - oz * Math.sin(P.a));
    if (up > 0 && up < 0.12) continue; if (u > -2 && u < P.len + 0.2 && v < 2.5 && Math.abs(y - deck - 0.05) < 0.02) continue;
    if (Math.hypot(x - P.smoke.x, z - P.smoke.z) < 1.75 && y > P.smoke.y - 1) continue; if (Math.hypot(x - P.hut.x, z - P.hut.z) < 3.4 && up > 0) continue;
    hang++;
  }
  ok(!hang, `${S.id}: the light on the ground lies on something`, `${hang} corners do not`);
  // ---- 2. the far version
  const A = O.buildOutpostGeometry(P, ALL, G), F = O.buildOutpostFar(P, ALL, G), F2 = O.buildOutpostFar(P, ALL, G), nf = F.attributes.position.count / 3;
  mostFar = Math.max(mostFar, nf); ok(nf < 950, `${S.id}: the far version is ${nf} triangles (under 950; the full mesh ${A.attributes.position.count / 3})`);
  ok(F.attributes.position.array.every((v, i) => v === F2.attributes.position.array[i]) && F.attributes.color.array.every(Number.isFinite) && F.attributes.normal.array.every(Number.isFinite), `${S.id}: the far version is the same each time, and finite`);
  const T = (g) => [{ kind: 'solid', front: true, pos: g.attributes.position.array.map((v, i) => (i % 3 === 1 ? Math.max(v, -0.4) : v)),   // (nobody sees a pile's foot from up here)
     col: g.attributes.color.array }], land = groundTris(G, P.hut.x, P.hut.z, 42, 1.5), sea = { kind: 'solid', pos: [], col: [] };
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) { const x = P.hut.x + i * 30, z = P.hut.z + j * 30; sea.pos.push(x, 0, z, x + 30, 0, z + 30, x + 30, 0, z, x, 0, z, x, 0, z + 30, x + 30, 0, z + 30); for (let c = 0; c < 6; c++) sea.col.push(0.08, 0.3, 0.36); }
  land.push(sea);
  // seen from the swap distance through the game's lens at 1080 lines, from eight sides, from the water and from a little up
  let seen = 0; for (let k = 0; k < 8; k++) {
    const a = P.a + k / 8 * 2 * Math.PI, at = [(P.hut.x + P.x) / 2, P.hut.y + 1, (P.hut.z + P.z) / 2], d = O.OUTPOST.lodD, eye = [at[0] + Math.sin(a) * d, k & 1 ? at[1] + 60 : 6, at[2] + Math.cos(a) * d], w = 240, h = 120, fov = 2 * Math.atan(Math.tan(19 * Math.PI / 180) * h / 1080) * 180 / Math.PI;
    const view = (more) => render({ tris: [...land, ...more], w, h, eye, at, fov }).px, bare = view([]), p = view(T(A)), q = view(T(F)); let both = 0, any = 0, diff = 0; const sa = [0, 0, 0], sb = [0, 0, 0];
    for (let i = 0; i < p.length; i += 3) { const on = (m) => Math.abs(m[i] - bare[i]) + Math.abs(m[i + 1] - bare[i + 1]) + Math.abs(m[i + 2] - bare[i + 2]) > 24, x = on(p), y = on(q); if (x || y) any++; if (x && y) { both++; for (let c = 0; c < 3; c++) { sa[c] += p[i + c]; sb[c] += q[i + c]; } } }
    for (let c = 0; c < 3; c++) diff = Math.max(diff, Math.abs(sa[c] - sb[c]) / both);
    if (any < 300) continue;   // behind the hill from there
    seen++; worst = Math.min(worst, both / any); worstC = Math.max(worstC, diff);
    ok(both / any > 0.75, `${S.id}: from ${Math.round(k * 45)} degrees the far version has the full one's outline (${Math.round(both / any * 100)} %, over 75 wanted)`); ok(diff < 16, `${S.id}: from ${Math.round(k * 45)} degrees it has its colours (off by ${diff.toFixed(1)} of 255, under 16 wanted)`);
  }
  ok(seen >= 4, `${S.id}: seen from at least four sides (${seen})`);
  for (const g of [A, F, F2]) g.dispose();
}
console.log(`lights: at most ${most} triangles a site; far version: at most ${mostFar}; outline at least ${Math.round(worst * 100)} % the same, colour off by at most ${worstC.toFixed(1)} of 255`);

// ---- 3. the module: what is in the scene, by day and night, near and far
{
  const doc = globalThis.document; globalThis.document = { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) };   // the halo's texture is a canvas
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000), at = { x: 0, y: 0, z: 0 };
  const state = { g: { outposts: O.cleanOutposts({ sites: Object.fromEntries(O.SITES.map((s) => [s.id, { built: ALL }])) }), money: 0 }, on() {}, emit() {}, addInteractable() {}, hour: () => 12 };
  const ops = O.createOutposts({ scene, world: { groundAt: G }, state, player: { position: at }, boat: { position: at }, market: null, camera }), S = ops.byId['lee-berth'];
  const go = (d) => ops.update(1, 0, { x: S.x + d, y: 0, z: S.z }), drawn = () => { const out = []; scene.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isSprite) out.push(o.name || o.type); }); return out; };
  const full = () => S.mesh.geometry.attributes.position.count / 3 > 3000;
  SHARED.night.value = 0; go(1500); ok(drawn().length === 1 && !full(), 'by day from 1,500 m: one draw, the far version', drawn().join()); ok(!S.near, 'the full mesh is not built until you come near');
  go(O.OUTPOST.lodD + 20); ok(!full(), 'the far version until the swap'); go(O.OUTPOST.lodD - 5); ok(full() && drawn().length === 1, 'the full mesh inside it, still one draw', drawn().join());
  go(O.OUTPOST.lodD + 20); ok(full(), 'going out it holds past the swap (no flicker at the edge)'); go(O.OUTPOST.lodBack + 20); ok(!full(), 'and swaps back further out');
  camera.fov = 38 / 6; go(900); ok(full(), 'through a lens of six times the full mesh shows at 900 m'); camera.fov = 38; go(900); ok(!full(), 'and not once the lens is down');
  ok(O.OUTPOST.lodD > 300, 'the swap is well past the sun\'s near shadow box (90 m)');
  SHARED.night.value = 1; go(30); let D = drawn(); ok(D.length <= 3 + (D.includes('Sprite') ? 1 : 0) && D.some((q) => q.startsWith('tw-outpost-lights')), 'after dark near by: at most two draws more, and the beacon\'s halo', D.join());
  go(1500); D = drawn(); ok(D.length <= 4 && D.some((q) => q.startsWith('tw-outpost-lamps')), 'after dark from 1,500 m: the lamps show as points', D.join()); ok(!full(), 'and the far version is drawn');
  SHARED.night.value = 0; go(30); ok(drawn().length === 1, 'by day nothing of it is drawn', drawn().join());
  go(O.OUTPOST.drawFar + 100); ok(!S.mesh && !S.lights && !S.points && !scene.children.some((o) => /lee-berth/.test(o.name)), 'far off, all of it is let go');
  globalThis.document = doc;
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
