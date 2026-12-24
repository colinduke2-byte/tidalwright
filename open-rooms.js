// open-rooms.js: places you walk into that are no closed room of a house (town-rooms.js openPlace): the lighthouse from its door up, and
// Brightwater's open meeting hall. Their walls, posts and roofs are the site's own meshes; this lines them, a centimetre or two proud, and
// furnishes them in the rooms' materials and light, only while somebody is near.
//   towerPlace(T, wins, lit)      T: lighthouse.js TOWER, wins: towerWindows(), lit(): are the lanterns up the stair lit too (the one by the door always is, by night)
//   towerRounds(T)                what stands on its floor, in the walker's way: [{ x, z, r }]
//   trophyPlace(t)                the mounts and what stands about them (home-look.js info.trophy)
//   poolPlace(a)                  the fish in the owner's pools and tanks (home-look.js info.pools)
//   hallPlace(M, shape)           M: the village plan's meeting, shape: village-green.js meetingShape(M)
import { K } from './room-kit.js';
import { lin, mul, mixc, rnd, C } from './room-goods.js';
import { openPlace, lampLit } from './town-rooms.js';
import { mountFish, cutFish } from './mounted-fish.js';

const TAU = Math.PI * 2;

// ── the lighthouse: whitewashed rubble over a painted foot, a stair of stone round its newel, the keeper's store under it ────────────────
const CASKS = [[2.92, 1.66, 0.8], [3.3, 1.7, 0.62]];   // where round the wall (from the door), how far out, how big
export const towerRounds = (T) => CASKS.map(([b, r, s]) => ({ x: T.X + Math.sin(T.DOOR_A + b) * r, z: T.Z + Math.cos(T.DOOR_A + b) * r, r: 0.3 * s }));
export function towerPlace(T, wins, lit) {
  const { RI, H, STEP, SEG, N_ST, DTH, RISE, NEWEL } = T, on = (b, r, y) => [Math.sin(b) * r, y, Math.cos(b) * r], inn = (b) => [-Math.sin(b), 0, -Math.cos(b)], th0 = T.TH0 - T.DOOR_A, IN = RI - 0.012;
  const W = wins.map((w) => ({ j: ((w.j - Math.round(T.DOOR_A / STEP)) % SEG + SEG) % SEG, b: w.a - T.DOOR_A, y0: w.y0 - T.FLOOR, y1: w.y1 - T.FLOOR })), light = W.map((w) => [...on(w.b, RI, (w.y0 + w.y1) / 2), ...inn(w.b).filter((_, i) => i !== 1), 0.9]);
  // the lanterns: one by the door's side, one to each turn of the stair, on brackets
  const LAMPS = [[-0.52, 1.92], [th0 + 21 * DTH, 21 * RISE + 1.95], [th0 + 40 * DTH, 40 * RISE + 1.95]].map(([b, y]) => ({ b, y, p: on(b, RI - 0.27, y) }));
  const lamps = () => LAMPS.slice(0, lit() ? 3 : 1).map((l) => [l.p[0], l.p[1] + 0.12, l.p[2], lit() ? 1.15 : 0.9]);
  function* lay(G, R) {
    const { P, as, box } = G, burning = lit(), wash = (y) => mixc(C.lime, lin('#a9ab98'), 0.35 * Math.max(0, 1 - y / 3.5)), foot = lin('#5e7f7a'), WALL = [0.07, 0.95, 1.0];
    // the wall: a panel to each face, cut round the windows and the door; a rail between the paint and the whitewash
    for (let j = 0; j < SEG; j++) {
      const b0 = j * STEP, b1 = b0 + STEP, holes = W.filter((w) => w.j === j).map((w) => [w.y0, w.y1]); if (j === 0 || j === SEG - 1) holes.push([0, 2.5]); const N = [inn(b1), inn(b0), inn(b0), inn(b1)];
      const cuts = [0, WALL[1], WALL[2], H - 0.26, ...holes.flat()].sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i++) { const y0 = cuts[i], y1 = cuts[i + 1], m = (y0 + y1) / 2; if (y1 - y0 < 0.01 || holes.some((h) => m > h[0] && m < h[1])) continue; const low = m < WALL[1], rail = !low && m < WALL[2], u0 = b0 * RI, u1 = b1 * RI, r = rail ? IN - 0.02 : IN;
        as(low ? K.paint : rail ? K.wood : K.plaster, () => P.quad(on(b1, r, y0), on(b0, r, y0), on(b0, r, y1), on(b1, r, y1), low ? foot : rail ? C.oak : (x, y) => mul(wash(y), 0.95 + 0.08 * rnd(Math.floor(y / 1.25), j)), { n: N, uv: [[u1, y0], [u0, y0], [u0, y1], [u1, y1]], cell: 0.56 }), 2); yield; }
      if (j % 6 === 5) yield;
    yield; }
    as(K.wood, () => { for (let j = 1; j < SEG - 1; j++) { const b0 = j * STEP, b1 = b0 + STEP, r = IN - 0.02; P.quad(on(b1, r, 1), on(b0, r, 1), on(b0, IN, 1), on(b1, IN, 1), mul(C.oak, 1.15), { cell: 9 }); P.quad(on(b1, r, 0), on(b0, r, 0), on(b0, r, 0.12), on(b1, r, 0.12), C.dark, { cell: 0.6 }); P.quad(on(b1, r, 0.12), on(b0, r, 0.12), on(b0, IN, 0.12), on(b1, IN, 0.12), C.dark, { cell: 9 }); } });
    yield;
    // the ways through the thick wall: the door's passage and the windows', plastered, a board on each sill
    const ways = [{ a: -STEP, c: STEP, y0: 0, y1: 2.5, ro: 2.95 }, ...W.map((w) => ({ a: w.b - STEP / 2, c: w.b + STEP / 2, y0: w.y0, y1: w.y1, ro: 2.52, sill: true }))];
    for (const w of ways) { const e = 0.012, k = e / RI, L = mul(C.lime, 0.9); as(K.plaster, () => { P.quad(on(w.a + k, RI - 0.01, w.y0), on(w.a + k, w.ro, w.y0), on(w.a + k, w.ro, w.y1), on(w.a + k, RI - 0.01, w.y1), L, { cell: 0.45 }); P.quad(on(w.c - k, w.ro, w.y0), on(w.c - k, RI - 0.01, w.y0), on(w.c - k, RI - 0.01, w.y1), on(w.c - k, w.ro, w.y1), L, { cell: 0.45 }); P.quad(on(w.a, RI - 0.01, w.y1 - e), on(w.a, w.ro, w.y1 - e), on(w.c, w.ro, w.y1 - e), on(w.c, RI - 0.01, w.y1 - e), mul(L, 0.85), { cell: 0.45 }); }); yield;
      const q = (r, y) => [on(w.a, r, y), on(w.c, r, y)]; if (w.sill) as(K.wood, () => { const [a, b] = q(IN - 0.05, w.y0 + 0.03), [d, c] = q(w.ro, w.y0 + 0.03), [a2, b2] = q(IN - 0.05, w.y0 - 0.01); P.quad(a, b, c, d, C.wood, { cell: 0.5 }); P.quad(b2, a2, a, b, C.wood, { edge: true, cell: 0.5 }); }); else as(K.stone, () => { const [a, b] = q(IN, 0.006), [d, c] = q(w.ro, 0.006); P.quad(a, d, c, b, C.stoneL, { cell: 0.5 }); }); yield; }
    yield;
    // the floor: flags laid in rings round the newel, their joints open a finger
    for (const [r0, r1, n, o] of [[0.3, 0.92, 7, 0], [0.92, 1.5, 11, 0.3], [1.5, IN, 15, 0.1]]) for (let i = 0; i < n; i++) { const g = 0.008, b0 = o + i / n * TAU + g / r1, b1 = o + (i + 1) / n * TAU - g / r1, m = 3, c = mul(mixc(C.stone, C.stoneL, rnd(i, n)), 0.86 + 0.2 * rnd(i, n, 3)); as(K.stone, () => { for (let k = 0; k < m; k++) { const p = b0 + (b1 - b0) * k / m, q = b0 + (b1 - b0) * (k + 1) / m; P.quad(on(p, r1 - g, 0.007), on(q, r1 - g, 0.007), on(q, r0 + g, 0.007), on(p, r0 + g, 0.007), c, { cell: 0.42 }); } }, i); } yield;
    P.boxes.push([-RI, RI, -1, 0.007, -RI, RI, 0]);
    yield;
    // the newel, course on course, and the stair: worn treads, dressed under
    { const pr = [[NEWEL + 0.008, 0]]; for (let y = 0.5; y < H; y += 0.5) { pr.push([NEWEL + 0.008, y - 0.012], [NEWEL + 0.001, y - 0.004], [NEWEL + 0.001, y + 0.004], [NEWEL + 0.008, y + 0.012]); } pr.push([NEWEL + 0.008, H - 0.26]); as(K.stone, () => P.lathe(0, 0, 0, pr, 24, C.stoneL, { exact: true, ru: 0.3, cols: pr.slice(1).map((_, i) => mul(C.stoneL, i % 4 ? 0.5 : 0.84 + 0.14 * rnd(i, 2))) }), 1); }
    yield;
    for (let i = 0; i < N_ST; i++) {
      const b0 = th0 + i * DTH - 0.024, b1 = th0 + (i + 1) * DTH - 0.004, y = (i + 1) * RISE + 0.008, y0 = Math.max(0, y - RISE - 0.18), y1 = Math.max(0, y - 0.18), r0 = NEWEL, r1 = IN + 0.004, c = mul(mixc(C.stone, C.stoneL, 0.4 + 0.5 * rnd(i, 9)), 0.9 + 0.12 * rnd(i, 4)), lip = 0.016;
      as(K.stone, () => { P.quad(on(b0 - lip / 1.2, r0, y), on(b0 - lip / 1.2, r1, y), on(b1, r1, y), on(b1, r0, y), c, { h: [0, 0], cell: 0.6 });   // the tread, its nosing out over the riser
        P.quad(on(b0 - lip / 1.2, r1, y), on(b0 - lip / 1.2, r0, y), on(b0 - lip / 1.2, r0, y - 0.045), on(b0 - lip / 1.2, r1, y - 0.045), mul(c, 1.08), { cell: 0.6 }); P.quad(on(b0, r1, y - 0.045), on(b0, r0, y - 0.045), on(b0, r0, y0), on(b0, r1, y0), mul(c, 0.9), { cell: 0.6 });
        if (y1 > 0.01) P.quad(on(b0, r1, y0), on(b0, r0, y0), on(b1, r0, y1), on(b1, r1, y1), mul(C.stoneL, 0.9), { cell: 0.6 }); }, i); yield;
      if (i % 16 === 15) yield;
    yield; }
    // the rope up the wall side, through its iron eyes
    { const pts = [], rr = RI - 0.1; for (let i = 1; i < N_ST - 5; i++) pts.push(on(th0 + (i + 0.5) * DTH, rr, (i + 1) * RISE + 0.92 - 0.014 * (i % 4 === 3 ? 1.6 : i % 2 ? 0 : 1))); as(K.rope, () => P.tube(pts, 0.017, 7, C.rope, { caps: C.tar })); as(K.metal, () => { for (let i = 1; i < N_ST - 5; i += 4) { const b = th0 + (i + 0.5) * DTH, y = (i + 1) * RISE + 0.92, q = []; if (W.some((w) => y > w.y0 - 0.1 && y < w.y1 + 0.1 && Math.cos(b - w.b) > Math.cos(STEP * 0.6))) continue; for (let k = 0; k < 9; k++) { const g = k / 9 * TAU; q.push([Math.sin(b) * (rr + Math.cos(g) * 0.026), y + Math.sin(g) * 0.026, Math.cos(b) * (rr + Math.cos(g) * 0.026)]); } P.tube(q, 0.005, 5, C.iron, { closed: true }); P.tube([on(b, rr + 0.026, y), on(b, RI, y)], 0.007, 5, C.iron); } }); }
    yield;
    // what the keeper keeps here. wall(b, fn): on the wall at b, x along it, z into the room
    const wall = (b, fn) => { P.push(...on(b, IN, 0), b + Math.PI); G.out = [0, 1]; fn(); P.pop(); };
    for (const [li, l] of LAMPS.entries()) wall(l.b, () => { as(K.metal, () => { P.tube([[0, l.y + 0.42, 0], [0, l.y + 0.42, 0.26], [0, l.y + 0.36, 0.26]], 0.008, 6, C.iron); P.tube([[0, l.y + 0.2, 0], [0, l.y + 0.41, 0.17]], 0.006, 5, C.iron); P.box(0, l.y + 0.31, 0.006, 0.05, 0.3, 0.012, C.iron); }); const n = R.lamps.length; G.lantern(0, l.y, 0.26, 1.05, C.brass, burning || !li ? 1 : 0, true);   /* (the one by the door burns all night) */ R.lamps.length = n; }); yield;
    // the store: a chest with iron straps, two shelves of oil jars, wicks and lamp glasses over it
    wall(th0 + 4.25, () => {
      const oak = C.oak; as(K.wood, () => { P.box(0, 0.235, 0.27, 1.06, 0.37, 0.36, oak); P.box(0, 0.445, 0.27, 1.12, 0.05, 0.41, C.wood); for (const s of [-1, 1]) P.box(s * 0.42, 0.025, 0.27, 0.1, 0.05, 0.38, C.dark); });
      as(K.metal, () => { for (const s of [-1, 1]) { P.box(s * 0.36, 0.25, 0.4535, 0.05, 0.4, 0.007, C.iron); P.box(s * 0.36, 0.473, 0.27, 0.05, 0.006, 0.415, C.iron); } P.box(0, 0.36, 0.454, 0.12, 0.13, 0.008, C.iron); P.lathe(0, 0.32, 0.468, [[0.026, 0], [0.026, 0.02], [0, 0.02]], 10, C.brass); });
      G.folded(0.3, 0.476, 0.28, 0.34, 0.26, 3, [C.blue, C.linen, C.slate]); G.coil(-0.2, 0.476, 0.27, 0.14, 4, C.rope);
      const shelf = (v, w) => { as(K.wood, () => P.box(0, v - 0.0175, 0.17, w, 0.035, 0.26, C.wood)); as(K.metal, () => { for (const s of [-1, 1]) { P.tube([[s * w * 0.36, v - 0.24, 0.03], [s * w * 0.36, v - 0.05, 0.25]], 0.007, 5, C.iron); P.box(s * w * 0.36, v - 0.14, 0.03, 0.03, 0.22, 0.01, C.iron); } }); };
      shelf(1.2, 1.12); shelf(1.6, 1.12);
      for (const [x, r, h, c] of [[-0.44, 0.072, 0.24, C.clay], [-0.27, 0.066, 0.2, C.clay], [-0.09, 0.078, 0.27, C.blue], [0.1, 0.062, 0.19, C.cream]]) G.jar(x, 1.2, 0.17, r, h, c); G.tin(0.26, 1.2, 0.17, 0.055, 0.17, C.green); G.tin(0.4, 1.2, 0.18, 0.06, 0.13, C.red);
      for (let i = 0; i < 4; i++) G.item('lamp glass', () => as(K.gloss, () => P.lathe(-0.45 + i * 0.125, 1.6, 0.17, [[0.034, 0], [0.034, 0.05], [0.047, 0.1], [0.026, 0.17], [0.026, 0.25], [0.023, 0.25]], 14, mixc(C.white, C.glass, 0.22)))); G.pack(0.12, 1.6, 0.17, 0.2, 0.08, 0.16, C.dark, 3); G.twine(0.32, 1.6, 0.17, 0.05, C.linen); G.lantern(0.46, 1.6, 0.18, 0.8, C.copper);
    });
    yield;
    // pegs: Ada's oilskin and hat, a hank of signal line, a second one of tarred line
    wall(th0 + 3.45, () => { as(K.wood, () => P.box(0, 1.76, 0.035, 0.98, 0.095, 0.03, C.oak)); for (const x of [-0.36, -0.12, 0.3]) G.peg(x, 1.76, 0.05, 0.08); G.oilskin(0.3, 1.76, 0.05, C.yellow, true, 0.95); G.hank(-0.36, 1.76, 0.055, 0.5, C.rope); G.hank(-0.12, 1.76, 0.055, 0.42, C.tar); });
    // oil in casks under the high turn of the stair, a tap in the one, a measure under it; a chart of the cays; a broom and a pail
    for (const [i, [b, r, s]] of CASKS.entries()) { const p = on(b, r, 0); G.barrel(p[0], p[2], s, i ? C.wood : C.oak); } yield;
    { const p = on(CASKS[0][0], CASKS[0][1] - 0.36, 0); as(K.metal, () => { const q = on(CASKS[0][0], CASKS[0][1] - 0.2, 0.2), e = on(CASKS[0][0], CASKS[0][1] - 0.33, 0.2); P.tube([q, e, [e[0], 0.15, e[2]]], 0.011, 7, C.brass); }); G.tin(p[0], 0, p[2], 0.05, 0.1, C.tin); }
    wall(5.26, () => { G.chart(0, 1.6, 0.03, 0.78, 0.56, 4); }); yield;
    wall(5.62, () => { G.bucket(0.02, 0, 0.24, 1, C.board); G.broom([0.3, 0, 0.26], [0.26, 1.35, 0.05]); });
    wall(4.0, () => G.boots(0.1, 0, 0.22, 0.25, C.dark));
    void box;
  }
  const p = openPlace({ f: { x: T.X, y: T.FLOOR, z: T.Z, ry: T.DOOR_A }, box: { X0: -RI, X1: RI, Z0: -RI, Z1: RI, fl: 0, h: H, open: true, moon: 0.05 }, key: lit, lamps, spots: LAMPS.map((l) => l.p), wins: [[0, 1.2, RI + 0.5, 0, -1, 1.7], ...light], lay, show: 24, inside: (x, y, z) => y > -0.3 && y < H - 0.5 && x * x + z * z < RI * RI }, 'lighthouse-room');
  return p;
}

// ── Brightwater's meeting hall: coral flags, woven mats, carved posts under a great roof of leaf ───────────────────────────────────────────
export function hallPlace(M, shape) {
  const c = Math.cos(M.ry), s = Math.sin(M.ry), U = M.w / 2 + 0.55, V = M.dp / 2 + 0.55, loc = (p) => { const dx = p[0] - M.x, dz = p[2] - M.z; return [dx * c - dz * s, p[1] - M.floor, dx * s + dz * c]; }, at = (t, k, l) => { const a = shape.at(t, k, l); return (sd) => loc(a(sd)); };
  const posts = M.posts.map((p) => loc([p.x, M.floor, p.z])), STRAW = lin('#c2a266'), LEAF = lin('#94763f'), POST = lin('#7a5437'), RED = lin('#b14a36'), BLUE = lin('#2f7488'), DARK = lin('#4a3324'), PALE = lin('#e7d9b4');
  const LAMPS = [[0, 2.42, 0], [-0.28 * M.w, 2.3, M.dp / 2 - 0.3], [0.28 * M.w, 2.3, M.dp / 2 - 0.3]].map((p, i) => [...p, i ? 0.34 : 0.6]);   // (the village's own pools lie on the floor too: regions/coral/village-lights.js)
  function* lay(G) {
    const { P, as } = G;
    // coral flags, no two alike, their joints open a finger (the site's own lie a hand's breadth under none of them)
    { const nv = 11, g = 0.02; for (let j = 0; j < nv; j++) { const b0 = -V + 2 * V * j / nv, b1 = b0 + 2 * V / nv; let a = -U, i = 0; while (a < U - 0.05) { let e = Math.min(U, a + 0.62 + 0.62 * rnd(i, j, 4)); if (U - e < 0.4) e = U; const k = mul(mixc(lin('#cfc7b2'), lin('#c9a99a'), rnd(i, j, 7) < 0.3 ? 0.6 : 0.12 * rnd(i, j, 8)), 0.8 + 0.22 * rnd(i, j)), a0 = a + g / 2, a1 = e - g / 2, z0 = b0 + g / 2, z1 = b1 - g / 2; as(K.stone, () => P.quad([a0, 0.02, z1], [a1, 0.02, z1], [a1, 0.02, z0], [a0, 0.02, z0], k, { edge: true, cell: 0.62, uv: [[a0, z1], [a1, z1], [a1, z0], [a0, z0]].map(([u, v]) => [u - (a0 + a1) / 2, v - (z0 + z1) / 2]) }), i + j); a = e; i++; } yield; if (j % 3 === 2) yield; yield; } P.boxes.push([-U, U, -1, 0.02, -V, V, 0]); }
    yield;
    // the mats, plaited in two tones inside a border, a fringe at the ends
    const mat = (x, z, w, d, ry, cols, i) => { P.push(x, 0, z, ry); const y = 0.026 + i * 0.0015, e = 0.13, lay2 = (hw, hd, h, col, kind, sd) => as(kind, () => P.quad([-hw, h, hd], [hw, h, hd], [hw, h, -hd], [-hw, h, -hd], col, { cell: 0.5, uv: [[-hw, hd], [hw, hd], [hw, -hd], [-hw, -hd]] }), sd);
      lay2(w / 2, d / 2, y, cols[0], K.wicker, 0); lay2(w / 2 - e, d / 2 - e, y + 0.002, cols[1], K.wicker, 0); lay2(w / 2 - e - 0.05, d / 2 - e - 0.05, y + 0.004, STRAW, K.wicker, 4); const n = Math.round((d - 2 * e - 0.4) / 0.42);
      for (let k = 0; k < n; k++) { const v = (k - (n - 1) / 2) * 0.42, m = Math.round((w - 2 * e - 0.4) / 0.42); for (let q = 0; q < m; q++) { const u = (q - (m - 1) / 2) * 0.42, r = 0.13, col = (q + k) % 2 ? mul(STRAW, 0.62) : cols[2]; if ((q + k) % 2 && k % 2) continue; as(K.wicker, () => P.quad([u, y + 0.006, v + r], [u + r, y + 0.006, v], [u, y + 0.006, v - r], [u - r, y + 0.006, v], col, { uv: [[u, v + r], [u + r, v], [u, v - r], [u - r, v]] }), 0); } }
      as(K.rope, () => { for (const sg of [-1, 1]) for (let k = 0; k < d / 0.13; k++) { const z2 = -d / 2 + 0.065 + k * 0.13; P.tube([[sg * w / 2, y, z2], [sg * (w / 2 + 0.07), y - 0.003, z2 + 0.02 * (rnd(k, i) - 0.5)]], 0.006, 4, PALE); } }); P.pop(); }; yield;
    mat(0, 0.4, 3.4, 2.4, 0, [RED, PALE, BLUE], 0); mat(-3.9, -0.7, 2.6, 2.0, 0.08, [BLUE, PALE, RED], 1); mat(4.0, -0.5, 2.6, 2.0, -0.06, [DARK, PALE, RED], 2); mat(-2.0, 2.65, 2.4, 1.3, 0.03, [RED, PALE, DARK], 3); mat(2.4, 2.7, 2.4, 1.3, -0.04, [BLUE, PALE, DARK], 4);
    yield;
    // the posts: round, carved in bands, bound with sennit; the plates they carry
    for (const [i, p] of posts.entries()) { const b = 0.165, cut = (y) => [[b, y], [b - 0.014, y + 0.02], [b - 0.014, y + 0.05], [b, y + 0.07]], pr = [[b + 0.02, 0.02], [b + 0.02, 0.1], [b, 0.14], ...cut(0.62), ...cut(0.78), ...cut(1.3), ...cut(1.46), [b - 0.004, 2.66]]; as(K.wood, () => P.lathe(p[0], 0, p[2], pr, 20, POST, { exact: true, stave: true, cols: pr.slice(1).map((q, k) => (q[0] < b - 0.01 && pr[k][0] < b - 0.01 ? i % 2 ? RED : BLUE : mul(POST, 0.96 + 0.1 * rnd(i, k)))) }), i);
      as(K.rope, () => { for (let k = 0; k < 6; k++) { const y = 1.94 + k * 0.049, q = []; for (let a = 0; a < 12; a++) { const g = a / 12 * TAU; q.push([p[0] + Math.cos(g) * 0.178, y, p[2] + Math.sin(g) * 0.178]); } P.tube(q, 0.026, 5, k === 1 || k === 4 ? C.tar : C.rope, { closed: true }); } }); yield; if (i % 2) yield; yield; }
    for (const v of [-1, 1]) as(K.wood, () => P.box(0, 2.75, v * (M.dp / 2 - 0.3), M.w + 0.04, 0.23, 0.23, mul(POST, 0.86), { cell: 0.8 }));
    yield;
    // the roof from under: leaf in lapped courses on battens, round rafters bound to them, the ridge
    { const nt = 22, ks = [0.02, 0.1, 0.19, 0.28, 0.37, 0.46, 0.55, 0.64, 0.73, 0.82, 0.91, 0.985], d = (k) => -0.46 + (k < 0.45 ? 0.04 : 0);
      for (const sd of [-1, 1]) { for (let j = 0; j + 1 < ks.length; j++) { for (let i = 0; i < nt; i++) { const t0 = -0.97 + 1.94 * i / nt, t1 = -0.97 + 1.94 * (i + 1) / nt, a = at(t0, ks[j], d(ks[j]))(sd), b = at(t1, ks[j], d(ks[j]))(sd), e = at(t1, ks[j + 1] + 0.012, d(ks[j]) - 0.035)(sd), f = at(t0, ks[j + 1] + 0.012, d(ks[j]) - 0.035)(sd), k = mul(mixc(LEAF, STRAW, 0.2 + 0.7 * rnd(i, j, sd + 3)), 0.82 + 0.3 * rnd(i, j, sd)), L = Math.hypot(e[0] - b[0], e[1] - b[1], e[2] - b[2]), u = t0 * shape.half, w = t1 * shape.half; yield; as(K.wood, () => (sd > 0 ? P.quad(a, f, e, b, k, { uv: [[0, u], [L, u], [L, w], [0, w]], cell: 1.3 }) : P.quad(b, e, f, a, k, { uv: [[0, w], [L, w], [L, u], [0, u]], cell: 1.3 })), i + j); yield; }
          if (j % 3 === 2) yield; yield; }
        as(K.wood, () => { for (let i = 0; i <= 10; i++) { const t = -0.93 + 1.86 * i / 10, pts = [0.03, 0.2, 0.4, 0.6, 0.8, 0.98].map((k) => at(t, k, d(k) - 0.1)(sd)); P.tube(pts, 0.05, 9, mul(POST, 0.9)); } for (let j = 1; j + 1 < ks.length; j += 2) { const pts = []; for (let i = 0; i <= 12; i++) pts.push(at(-0.95 + 1.9 * i / 12, ks[j], d(ks[j]) - 0.055)(sd)); P.tube(pts, 0.02, 6, C.board); } });
        yield;
        as(K.rope, () => { for (let i = 0; i <= 10; i++) for (let j = 1; j + 1 < ks.length; j += 2) { const t = -0.93 + 1.86 * i / 10, p = at(t, ks[j], d(ks[j]) - 0.085)(sd); P.ball(p[0], p[1], p[2], 0.066, C.rope, { sy: 0.8, rows: 4 }); } }); yield; }
      const pts = []; for (let i = 0; i <= 10; i++) { const a = at(-0.97 + 1.94 * i / 10, 0.03, -0.42), p = a(1), q = a(-1); pts.push([(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2]); } as(K.wood, () => P.tube(pts, 0.085, 11, mul(POST, 0.8))); }
    yield;
    // the back's woven panels, each in its frame under a painted band
    for (const [i, u] of [-0.81, -0.41, 0.41, 0.81].entries()) { const x = u * (M.w / 2 - 0.3), z = -(M.dp / 2 - 0.3), w = M.w * 0.18, col = u > 0 ? STRAW : lin('#a5673f');
      for (const f of [1, -1]) { const zf = z + f * 0.045, q = (a, b, v0, v1, o, cc, o2) => P.quad(...(f > 0 ? [[a, v0, zf + o], [b, v0, zf + o], [b, v1, zf + o], [a, v1, zf + o]] : [[b, v0, zf - o], [a, v0, zf - o], [a, v1, zf - o], [b, v1, zf - o]]), cc, o2); as(K.wicker, () => q(x - w / 2, x + w / 2, 0.55, 1.86, 0, col, { cell: 0.5, uv: [[x - w / 2, 0.55], [x + w / 2, 0.55], [x + w / 2, 1.86], [x - w / 2, 1.86]] }), 4); as(K.paint, () => { q(x - w / 2, x + w / 2, 1.86, 2.36, 0.002, [RED, BLUE, DARK, RED][i], { cell: 0.6 }); for (let k = 0; k < 5; k++) { const cx = x + (k - 2) * w / 5, r = 0.17; const D = (rr, o, cc) => { const pt = [[cx, 2.11 - rr, zf + f * o], [cx + f * rr * 1.1, 2.11, zf + f * o], [cx, 2.11 + rr, zf + f * o], [cx - f * rr * 1.1, 2.11, zf + f * o]]; P.quad(...pt, cc, { cell: 9 }); }; D(r, 0.005, PALE); D(r * 0.52, 0.008, [DARK, RED, RED, BLUE][i]); } }); yield; }
      as(K.wood, () => { for (const v of [0.53, 1.86, 2.38]) P.box(x, v, z, w + 0.08, 0.05, 0.13, POST); for (const e of [-1, 1]) P.box(x + e * (w / 2 + 0.02), 1.45, z, 0.05, 1.88, 0.13, POST); }); yield; }
    yield;
    // log benches down the long sides, worn on top, on their chocks
    for (const v of [-1, 1]) for (const u of [-0.5, 0.5]) { const x = u * M.w * 0.62, z = v * (M.dp / 2 - 1.1), L = M.w * 0.34 + 0.04, prof = []; for (let k = 0; k < 14; k++) { const g = k / 14 * TAU, cx = Math.cos(g), sy = Math.sin(g), pw = (q) => Math.sign(q) * Math.abs(q) ** 0.72; prof.push([Math.min(0.115, pw(sy) * 0.135), pw(cx) * 0.2]); } const rings = [-1, -0.5, 0, 0.5, 1].map((t, ri) => prof.map(([y, zz]) => [x + t * L / 2, 0.235 + y, z + zz * (0.97 + 0.05 * rnd(ri, v, u))]));
      as(K.wood, () => { P.loft(rings, POST, { uv: (i, j) => [rings[i][0][0], j / 14 * 1.05], flip: true }); for (const e of [0, 4]) { const m = [rings[e][0][0], 0.235, z]; for (let k = 0; k < 14; k++) { const a = rings[e][k], b = rings[e][(k + 1) % 14]; e ? P.tri(m, b, a, C.board) : P.tri(m, a, b, C.board); } } for (const e of [-1, 1]) P.box(x + e * L * 0.36, 0.06, z, 0.2, 0.1, 0.46, C.dark); }); G.block(x, z, L / 2, 0.2, 0.36); }
    yield;
    // the slit drum on its stand, carved, two beaters laid across it
    { const x = -M.w / 2 + 1.6, z = 0.3, y = 0.46, Lz = 1.68, R0 = 0.37, prf = [[0, -Lz / 2 + 0.05], [R0 - 0.07, -Lz / 2 + 0.05], [R0 - 0.05, -Lz / 2], [R0 - 0.01, -Lz / 2], [R0 + 0.01, -Lz / 2 + 0.03]]; for (const v of [-0.62, -0.5, 0.5, 0.62]) prf.push([R0 + 0.01, v - 0.02], [R0 - 0.008, v - 0.012], [R0 - 0.008, v + 0.012], [R0 + 0.01, v + 0.02]); prf.push(...prf.slice(0, 5).reverse().map(([r, v]) => [r, -v]));
      const cols = prf.slice(1).map((q, i) => (i < 2 || i > prf.length - 4 ? DARK : q[0] < R0 && prf[i][0] < R0 ? RED : lin('#8a5a38'))); P.push(x, y, z, 0, Math.PI / 2); as(K.wood, () => P.lathe(0, 0, 0, prf, 26, POST, { exact: true, stave: true, cols }), 3); yield; P.pop();
      as(K.wood, () => { P.box(x, y + R0 + 0.004, z, 0.13, 0.03, 1.24, mul(C.dark, 0.35)); for (const e of [-1, 1]) P.box(x + e * 0.085, y + R0 + 0.004, z, 0.05, 0.045, 1.3, lin('#8a5a38')); for (const t of [-0.5, 0.5]) { P.box(x, 0.09, z + t * 1.2, 0.68, 0.16, 0.24, C.dark); for (const e of [-1, 1]) P.box(x + e * 0.3, 0.22, z + t * 1.2, 0.09, 0.2, 0.2, C.dark, { rz: e * 0.5 }); } for (const e of [-1, 1]) { P.tube([[x - 0.24, y + R0 + 0.036, z + e * 0.2], [x + 0.26, y + R0 + 0.036, z + e * 0.28]], 0.016, 8, C.board, { caps: true }); P.ball(x + 0.28, y + R0 + 0.05, z + e * 0.283, 0.036, C.linen); } }); }
    yield;
    // at the back, between the panels: the great bowl on its legs with coconut cups by it, baskets, rolled mats, a paddle on the wall side
    { const x = 0, z = -(M.dp / 2 - 1.05); as(K.wood, () => { P.lathe(x, 0, z, [[0, 0.1], [0.2, 0.11], [0.36, 0.2], [0.43, 0.32], [0.435, 0.345], [0.4, 0.345], [0.33, 0.22], [0, 0.17]], 28, lin('#8f5c37'), { cols: [POST, lin('#8f5c37'), lin('#8f5c37'), lin('#a56c43'), lin('#b9814f'), DARK, DARK] }); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + 0.6; P.lathe(x + Math.cos(a) * 0.24, 0.02, z + Math.sin(a) * 0.24, [[0.03, 0], [0.036, 0.05], [0.05, 0.13]], 10, DARK); } }); yield; as(K.gloss, () => P.lathe(x, 0.29, z, [[0.375, 0], [0, 0]], 24, lin('#cbb98f')));
      for (let i = 0; i < 4; i++) G.item('cup', () => as(K.gloss, () => P.lathe(x + 0.62 + 0.17 * (i % 2), 0.02, z - 0.1 + 0.17 * (i >> 1), [[0.02, 0], [0.05, 0.02], [0.062, 0.06], [0.056, 0.06], [0.04, 0.02], [0, 0.015]], 14, lin('#5a3d28')))); yield; P.push(0, 0.02, 0); G.basket(x - 0.85, 0, z - 0.02, 0.2, 0.26); G.basket(x - 1.28, 0, z - 0.1, 0.15, 0.2, STRAW); for (let i = 0; i < 3; i++) G.fruit(x - 0.85 + 0.09 * Math.cos(i * 2.1), 0.27, z - 0.02 + 0.09 * Math.sin(i * 2.1), 0.075, [lin('#6b4a2e'), lin('#7a8a45'), lin('#6b4a2e')][i]); P.pop(); }
    yield;
    { const x = M.w / 2 - 1.0, z = 0; for (const [i, a] of [[-0.12, 0], [0.13, 0], [0.005, 1]].entries()) { const y = 0.02 + 0.115 + a[1] * 0.2; as(K.wicker, () => P.tube([[x + a[0], y, z - 0.75], [x + a[0], y, z + 0.75]], 0.115, 14, i % 2 ? STRAW : PALE, { caps: mul(STRAW, 0.5) }), 0); as(K.rope, () => { for (const v of [-0.45, 0.45]) P.tube([[x + a[0], y, z + v - 0.012], [x + a[0], y, z + v + 0.012]], 0.121, 14, i % 2 ? RED : BLUE); }); yield; } }
  }
  const o = { f: { x: M.x, y: M.floor, z: M.z, ry: M.ry }, box: { X0: -60, X1: 60, Z0: -60, Z1: 60, fl: 0.02, h: 60, open: true, sky: 0.16, moon: 0.05 }, lamps: LAMPS, wins: [[-4.6, 1.5, 5.6, 0, -1, 2.8], [0, 1.5, 5.6, 0, -1, 2.8], [4.6, 1.5, 5.6, 0, -1, 2.8], [-8.3, 1.5, -2, 1, 0, 2.4], [-8.3, 1.5, 2, 1, 0, 2.4], [8.3, 1.5, -2, -1, 0, 2.4], [8.3, 1.5, 2, -1, 0, 2.4], [0, 1.5, -5.6, 0, 1, 2]], lay, show: 40, inside: (x, y, z) => y > -0.4 && y < 2.6 && Math.abs(x) < M.w / 2 && Math.abs(z) < M.dp / 2 };
  return openPlace(o, 'meeting-hall');
}

// ── the catch board, the trophy wall and the catch gallery of the Key ───────────────────────────────────────────────────────────────────
/** t: home-look.js's info.trophy { lv, f, mounts: [{ x, y, z, len, id, n }] }. */
export function trophyPlace(t) {
  const { lv, f, mounts } = t, zb = -1.1, OAK = lin('#8a5c3a'), HIGH = [1.25, 0.84, 0.86][lv - 1];
  const LAMPS = lv === 1 ? [[1.55, 1.98, 0.23, 0.9]] : lv === 2 ? [[-1.35, 2.24, 1.08, 1], [1.35, 2.24, 1.08, 1]] : [[-1.75, 2.8, 0.1, 1.1], [0, 2.8, 0.1, 1.1], [1.75, 2.8, 0.1, 1.1]];
  function* lay(G) {
    const { P, as } = G;
    for (const m of mounts) {
      if (m.id) yield* cutFish(m.id);
      const high = lv === 2 && m.n > 2 ? 0.56 : m.len > 1.9 ? Math.min(0.98, HIGH) : HIGH, L = m.len, s = P.mark(), got = m.id && mountFish(G, m.id, { x: m.x, y: m.y, z: m.z + 0.075, len: L, high: high * 0.96 }), h = Math.min(high, Math.max(0.32, got ? got.h * 0.78 : L * 0.36)), w = Math.max(L * 0.72, got ? got.w * 0.86 : L * 1.02), c = mul(OAK, 0.86 + 0.24 * rnd(m.n, 5)); void s;
      P.push(m.x, m.y, m.z, 0, Math.PI / 2); as(K.wood, () => { const o = { sx: w / 2, sz: h / 2, cols: [mul(c, 0.7), mul(c, 0.8), mul(c, 1.15), c] }, r = 1; P.lathe(0, 0, 0, [[r, 0], [r, 0.045], [r - 0.045, 0.064], [r - 0.08, 0.064], [0, 0.064]], 28, c, { ...o, exact: true }); }, m.n); yield; P.pop();
      // its plate, on the wall under it, with two pins; an empty board has its hooks
      const y = m.y - h / 2 - 0.075, pw = Math.min(0.34, w * 0.4); as(K.gloss, () => { P.box(m.x, y, m.z + 0.012, pw, 0.07, 0.018, C.brass); }); as(K.label, () => P.quad([m.x - pw * 0.42, y - 0.024, m.z + 0.0225], [m.x + pw * 0.42, y - 0.024, m.z + 0.0225], [m.x + pw * 0.42, y + 0.024, m.z + 0.0225], [m.x - pw * 0.42, y + 0.024, m.z + 0.0225], mul(C.brass, 0.9), { edge: true, cell: 9 })); yield;
      if (!got) as(K.metal, () => { for (const e of [-1, 1]) P.tube([[m.x + e * w * 0.24, m.y + 0.03, m.z + 0.06], [m.x + e * w * 0.24, m.y + 0.0, m.z + 0.13], [m.x + e * w * 0.24, m.y + 0.045, m.z + 0.15]], 0.008, 7, C.iron, { caps: true }); });
      yield;
    }
    const cup = (x, y, z, s, c = C.brass) => G.item('cup', () => as(K.gloss, () => { P.lathe(x, y, z, [[0.05 * s, 0], [0.05 * s, 0.03 * s], [0.016 * s, 0.05 * s], [0.014 * s, 0.09 * s], [0.055 * s, 0.13 * s], [0.07 * s, 0.22 * s], [0.074 * s, 0.226 * s], [0.06 * s, 0.215 * s], [0, 0.13 * s]], 18, c); for (const e of [-1, 1]) { const q = []; for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI; q.push([x + e * (0.062 + 0.036 * Math.sin(a)) * s, y + (0.2 - 0.07 * i / 6) * s, z]); } P.tube(q, 0.006 * s, 6, c); } })); yield;
    const books = (x, y, z, n, i0) => { for (let i = 0; i < n; i++) G.book(x + i * 0.052, y, z, 0.21 + 0.03 * rnd(i, i0), [C.red, C.blue, C.green, C.brown, C.slate][(i + i0) % 5]); };
    const shell = (x, y, z, r) => G.item('shell', () => as(K.gloss, () => { P.push(x, y + r * 0.55, z, 0.7, 0, Math.PI / 2 - 0.25); P.lathe(0, 0, 0, [[0, -r * 0.7], [r * 0.45, -r * 0.45], [r * 0.62, 0], [r * 0.45, r * 0.35], [r * 0.4, r * 0.42], [r * 0.25, r * 0.75], [r * 0.2, r * 0.82], [0, r * 1.15]], 14, lin('#e9cdb2'), { cols: [lin('#f0dcc6'), lin('#e2b596'), lin('#e9cdb2'), lin('#c98f72'), lin('#e9cdb2'), lin('#c98f72'), lin('#e9cdb2')] }); P.pop(); })); yield;
    if (lv === 2) { G.out = [0, 1]; const y = 0.884, z = zb + 0.18;
      books(-2.28, y, z, 5, 1); cup(-1.86, y, z, 1); shell(-1.62, y, z + 0.02, 0.08); G.jar(-1.36, y, z, 0.066, 0.2, C.blue); G.lantern(-1.08, y, z, 0.9, C.copper); G.float(-0.8, y + 0.095, z, 0.095, C.glass); G.ledger(-0.42, y, z + 0.02, 0.05); yield; cup(-0.02, y, z, 1.2); G.reel(0.42, y + 0.1, z, 0.09, 0.2, C.linen); G.bell(0.72, y, z); G.jar(0.95, y, z, 0.07, 0.17, C.clay); shell(1.2, y, z + 0.02, 0.07); G.pack(1.46, y, z, 0.2, 0.12, 0.15, C.dark, 2); G.coil(1.78, y, z, 0.1, 3); cup(2.05, y, z, 0.85, C.tin); G.float(2.28, y + 0.085, z, 0.085, C.red);
      yield; const y2 = 1.424, z2 = zb + 0.17; books(1.42, y2, z2, 4, 3); G.tin(1.76, y2, z2, 0.055, 0.15, C.green); shell(1.96, y2, z2, 0.065); G.twine(2.14, y2, z2, 0.05); G.jar(2.3, y2, z2, 0.052, 0.16, C.cream); } yield;
    if (lv === 3) { G.out = [0, 1]; P.push(0, 0.12, 0); G.rug(0, 0.95, 1.5, 0.62, [C.blue, C.linen, C.red]); P.pop(); yield; const y = 0.12 + 0.492; G.item('book', () => { P.push(-0.7, y, -0.08, 0.3); as(K.cloth, () => P.box(0, 0.016, 0, 0.3, 0.032, 0.22, C.green)); as(K.plain, () => P.box(0.004, 0.017, 0.002, 0.292, 0.022, 0.222, C.cream)); P.pop(); }); G.basket(0.85, y, -0.1, 0.13, 0.14); for (let i = 0; i < 3; i++) shell(0.85 + 0.055 * Math.cos(i * 2.1), y + 0.07, -0.1 + 0.055 * Math.sin(i * 2.1), 0.05); P.push(0, 0.12, 0); G.plant(-3.05, 0, -1.4, 1.5); G.plant(3.05, 0, -1.4, 1.5, lin('#4f7f58')); P.pop();
 }
  }
  const at = lv === 1 ? { X0: -20, X1: 20, Z0: -20, Z1: 20, fl: 0, h: 9, open: true, sky: 0.3, moon: 0.06 } : lv === 2 ? { X0: -2.55, X1: 2.55, Z0: -1.08, Z1: 20, fl: 0.1, h: 2.75, open: true, sky: 0.16, moon: 0.05 } : { X0: -3.4, X1: 3.4, Z0: -1.8, Z1: 1.85, fl: 0.12, h: 3.05, open: true, sky: 0.08, moon: 0.03 };
  const wins = lv === 1 ? [[0, 1.7, 2.2, 0, -1, 5]] : lv === 2 ? [[-1.3, 1.6, 1.4, 0, -1, 2.6], [1.3, 1.6, 1.4, 0, -1, 2.6]] : [[0, 1.6, 1.9, 0, -1, 3.4], [-2.6, 1.7, 1.8, 0, -1, 1.3], [2.6, 1.7, 1.8, 0, -1, 1.3], [-3.4, 1.7, 0.45, 1, 0, 1.2], [3.4, 1.7, 0.45, -1, 0, 1.2]];
  const o = { f, box: at, lamps: LAMPS, wins, lay, show: 34, inside: lv === 1 ? null : (x, y, z) => y > -0.5 && y < 2.4 && Math.abs(x) < (lv === 2 ? 2.6 : 3.5) && z > -1.9 && z < (lv === 2 ? 3.0 : 3.2) };
  return lampLit(openPlace(o, 'trophy-room'));
}

// ── the fish in the owner's pools and tanks ──────────────────────────────────────────────────────────────────────────────────────────
/** a: home-look.js's info.pools { lv, f, fish: [{ x, y, z, ry, L, k, deep }] }: real animals of the game where the plain ones were. The water in front of
 *  them is the building's own; its colour is on them already. */
const POOLED = [['garibaldi', 'coraltrout'], ['queenangel', 'yellowtail'], ['bluetang', 'queentrigger'], ['sardine', 'sardine'], ['squirrelfish', 'snapper']], WATER = lin('#2a8f98');
export function poolPlace(a) {
  const { lv, f, fish } = a; function* lay(G) { const { P } = G; for (const [i, q] of fish.entries()) { const id = POOLED[q.k % 5][q.L > 0.38 ? 1 : i % 2]; yield* cutFish(id, q.L < 0.5); P.push(q.x, q.y, q.z, q.ry + Math.PI / 2); mountFish(G, id, { x: 0, y: 0, z: 0, len: q.L, high: q.L * 0.62, plain: q.L < 0.5, round: true, middle: true, tint: (c) => mixc(c, WATER, q.sunk ?? 0.22) }); P.pop(); if (i % 2 || q.L > 0.4) yield; yield; } }
  const tanks = lv === 3 ? [[-2.8, 2.1, -5.6, 1.1], [2.8, 2.1, -5.6, 1.1]] : [[0, 2.4, 0.5, 0.5]];
  return openPlace({ f, box: { X0: -30, X1: 30, Z0: -30, Z1: 30, fl: -3, h: 9, open: true, sky: 0.42, moon: 0.08 }, lamps: tanks, wins: tanks.map((t) => [t[0], t[1], t[2] + 1.4, 0, -1, 1.5]), lay, show: 30 }, 'aquarium-fish');
}
