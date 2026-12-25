// town-fronts.js: what is seen of Gullhaven's places of work from the street. The open fish market has no walls: its counters and what lies on them
// are a scene of the rooms' own goods, material and light (town-rooms.js openPlace), there only from near by. The harbour office, the harbour museum
// and the shipwright's shed are rooms one walks into (town-rooms.js, work-goods.js): while such a room is drawn, the painted panes (town-kit.js) in
// its street windows are folded away, and one sees in, or out.
//   createFronts({ B, wins, glass, lit })   B: the plan's buildings; wins: the kit's list of windows (K.wins); glass: the town's glass geometry;
//                                          hall: the market for the walker (work-rooms.js createHall)
//                                          rooms: the town's rooms (createRooms)
//                                          lit(key): is there a lamp on in it  -> { group, places, shown, update(P, dark), dispose }
//   FRONTS                                 which building shows a scene, and by which openings
//   SEEN                                   which windows open on the room behind them (the kit's window ids)
import * as THREE from 'three';
import { K } from './room-kit.js';
import { lin, mul, rnd, C } from './room-goods.js';
import { openPlace } from './town-rooms.js';
import { mountFish, cutFish } from './mounted-fish.js';
import { MARKET } from './work-rooms.js';

const TAU = Math.PI * 2;

// ── the fish market: this morning's catch on ice, along both counters (their slabs are the hall's own, town-kit.js marketHall) ────────────
const CATCH = [['snapper', 0.52, 3], ['atlmackerel', 0.34, 5], ['atlanticcod', 0.66, 3], ['yellowtail', 0.42, 3], ['coraltrout', 0.5, 3], ['commonsole', 0.36, 3], ['seatrout', 0.46, 3], ['herring', 0.27, 5], ['americanlobster', 0.42, 2], ['redfish', 0.6, 3]];
function* market(G, R) {
  const { P, as } = G, w = R.w, top = MARKET.top; G.out = [0, 1]; let next = 0;
  for (const [c, Q] of MARKET.counters.entries()) {   // three counters round the floor where the customers stand, each in its own frame (+z: to the customer)
    const n = Q.n, x0 = -Q.len / 2 + 0.06, x1 = -x0, z = 0, q = (x1 - x0) / n; P.push(Q.x, 0, Q.z, Q.ry); as(K.stone, () => P.box(0, top + 0.012, z, Q.len + 0.06, 0.03, MARKET.d + 0.05, lin('#5d6a70'), { cell: 0.35 }));
    for (let i = 0; i < n; i++) { const [id, len, many] = CATCH[next++], x = x0 + (i + 0.5) * q, y = top + 0.028; yield* cutFish(id, true);
      as(K.wood, () => { const W = q - 0.05, D = 0.76, h = 0.085; for (const s of [-1, 1]) { P.box(x + s * (W / 2 - 0.009), y + h / 2, z, 0.018, h, D, C.board, { cell: 0.4 }); P.box(x, y + h / 2, z + s * (D / 2 - 0.009), W, h, 0.018, mul(C.board, 1.08), { cell: 0.4 }); } }, i); yield;
      as(K.gloss, () => { const W = q - 0.09, D = 0.72, r = [], nu = 12, nv = 14; for (let a = 0; a <= nv; a++) { const l = []; for (let b = 0; b <= nu; b++) { const u = b / nu * 2 - 1, v = a / nv * 2 - 1, e = Math.min(1, 4 * (1 - Math.max(Math.abs(u), Math.abs(v)))); l.push([x + u * W / 2, y + 0.035 + 0.05 * e + 0.016 * rnd(a, b, i) * e, z + v * D / 2]); } r.push(l); } P.loft(r, lin('#dfeaee'), { close: false, flip: true, uv: (a, b) => [a * 0.06, b * 0.06] }); }); yield;
      const turn = id === 'americanlobster', W = (q - 0.14); for (let k = 0; k < many; k++) { const u = (many > 1 ? k / (many - 1) - 0.5 : 0) * (W - W / many), sl = 0.16 * (rnd(k, i, c) - 0.5); P.push(x + u, y + 0.088 + 0.006 * (k % 2), z + 0.03 * (rnd(k, i) - 0.5), Math.PI / 2 + sl); P.push(0, 0, 0, 0, -Math.PI / 2); yield; mountFish(G, id, { x: 0, y: 0, z: -0.014, len: len * (0.94 + 0.12 * rnd(k, 2, i)), high: turn ? 0.4 : W / many * 1.7, plain: true, laid: true }); yield; P.pop(); P.pop(); yield; }
      // a slate for the price, a sprig of weed
      as(K.label, () => { P.quad([x - 0.075, y + 0.1, z + 0.405], [x + 0.075, y + 0.1, z + 0.405], [x + 0.075, y + 0.2, z + 0.385], [x - 0.075, y + 0.2, z + 0.385], lin('#3d474c'), { cell: 9, edge: true }); }); yield; as(K.wood, () => P.box(x, y + 0.15, z + 0.387, 0.17, 0.12, 0.012, C.dark, { rx: -0.2 })); yield; } P.pop(); yield; }
  // over the back counter: a rail with the scale, hooks and two big ones by the tail; lanterns; behind: baskets, casks and the boxes the boats brought
  const ZR = MARKET.counters[0].z + 0.06, XS = MARKET.at[0] - 0.15; as(K.metal, () => { P.tube([[-2.45, 2.55, ZR], [1.15, 2.55, ZR]], 0.02, 8, C.iron, { caps: true }); for (const x of [-2.2, -0.65, 0.95]) P.tube([[x, 2.55, ZR], [x, 3.12, ZR]], 0.008, 6, C.iron); }); yield; for (const [i, x] of [-2.05, -1.5, 1.0].entries()) { as(K.metal, () => { P.tube([[x, 2.56, ZR], [x, 2.44, ZR], [x + 0.03, 2.4, ZR], [x + 0.05, 2.43, ZR]], 0.007, 6, C.iron); }); yield* cutFish(['bluefish', 'kingmackerel', 'almaco'][i], true); P.push(x, 2.42, ZR, 0.3 * (i - 1), 0, -Math.PI / 2); mountFish(G, ['bluefish', 'kingmackerel', 'almaco'][i], { x: 0.36 + 0.1 * (i === 1), y: 0, z: -0.06, len: i === 1 ? 0.95 : 0.74, high: 0.6, plain: true, round: true }); yield; P.pop(); yield; }
  yield; as(K.metal, () => { P.tube([[XS, 2.55, ZR], [XS, 2.3, ZR]], 0.006, 6, C.iron); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; P.tube([[XS, 2.05, ZR], [XS + Math.cos(a) * 0.19, 1.62, ZR + Math.sin(a) * 0.19]], 0.0035, 5, C.iron); } }); yield; as(K.gloss, () => { P.push(XS, 2.17, ZR, 0, Math.PI / 2); P.lathe(0, -0.03, 0, [[0, 0], [0.12, 0], [0.13, 0.012], [0.13, 0.05], [0.118, 0.06], [0.112, 0.05], [0, 0.05]], 24, C.brass, { cols: [C.brass, C.brass, C.brass, C.brass, C.brass, C.cream] }); P.pop(); P.lathe(XS, 1.58, ZR, [[0.1, 0], [0.18, 0.03], [0.2, 0.055], [0.19, 0.055], [0.09, 0.012], [0, 0.01]], 24, C.tin); }); yield;
  for (const x of [-1.45, 1.45]) { as(K.metal, () => P.tube([[x, 3.0, 0.62], [x, 2.62, 0.62]], 0.006, 6, C.iron)); G.lantern(x, 2.36, 0.62, 1.3, C.iron, 1, true); yield; } yield;
  const box2 = function* (x, y, z, c, a, n) { P.push(x, y, z, a); as(K.paint, () => { for (const s of [-1, 1]) { P.box(s * 0.31, 0.11, 0, 0.022, 0.22, 0.42, c); P.box(0, 0.05, s * 0.2, 0.62, 0.095, 0.02, c); P.box(0, 0.165, s * 0.2, 0.62, 0.095, 0.02, mul(c, 1.08)); } P.box(0, 0.012, 0, 0.62, 0.02, 0.4, mul(c, 0.8)); }); if (n) { yield; as(K.gloss, () => P.blob(0, 0.08, 0, 0.57, 0.1, 0.37, lin('#dfeaee'), 6, 14, 5)); for (let k = 0; k < n; k++) { yield; P.push(0.0, 0.18, -0.12 + 0.24 * k / Math.max(1, n - 1), 0.12 * (rnd(k, x) - 0.5) + (k % 2 ? Math.PI : 0)); P.push(0, 0, 0, 0, -Math.PI / 2); mountFish(G, k % 3 ? 'herring' : 'atlmackerel', { x: 0, y: 0, z: -0.012, len: 0.42, high: 0.13, plain: true }); P.pop(); P.pop(); } } P.pop(); }, BC = ['#3f7fa6', '#d8d2c0', '#c9762b', '#4f8a66'].map(lin); yield;
  yield* cutFish('herring', true); yield* cutFish('atlmackerel', true); const zb = -R.d / 2 + 0.78; for (const [x, y, n, k] of [[-2.0, 0.02, 0, 0], [-2.0, 0.25, 3, 1], [-1.36, 0.02, 3, 2], [1.35, 0.02, 0, 3], [1.35, 0.25, 3, 0]]) { yield* box2(x, y, zb, BC[k], 0.07 * (rnd(k, n) - 0.5), n); yield; } yield;
  G.barrel(2.25, zb, 0.85); yield; G.basket(-0.3, 0.02, zb, 0.2, 0.26); yield; G.basket(0.18, 0.02, zb + 0.05, 0.17, 0.22, C.board); yield; G.bucket(0.62, 0.02, zb + 0.04, 1, C.blue); yield; G.broom([w / 2 - 0.62, 0.03, -1.75], [w / 2 - 0.42, 1.5, -2.0]); G.float(-0.3, 1.32, -R.d / 2 + 0.3, 0.11, C.red); yield; G.float(-0.02, 1.3, -R.d / 2 + 0.3, 0.09, C.glass); yield; G.coil(0.5, 1.21, -R.d / 2 + 0.3, 0.13, 4); G.tin(-1.2, 1.21, -R.d / 2 + 0.3, 0.09, 0.2, C.blue);
}

/** Which windows open on the scene (the kit's window ids), how deep it is, where its lamps hang. */
export const FRONTS = {
  market: { of: null, lay: market, box: (f) => ({ X0: -f.w / 2, X1: f.w / 2, Z0: -f.d / 2, Z1: f.d / 2, fl: 0, h: 3.0, w: f.w, d: f.d, open: true, sky: 0.22, moon: 0.06 }), lamps: () => [[-1.45, 2.42, 0.62, 1.2], [1.45, 2.42, 0.62, 1.2]], wins: (f, b) => [[-1.6, 1.8, b.Z1, 0, -1, 3], [1.6, 1.8, b.Z1, 0, -1, 3], [b.X0, 1.8, 0, 1, 0, 2.4], [b.X1, 1.8, 0, -1, 0, 2.4], [0, 2.0, b.Z0, 0, 1, 1.6]], show: 34 },
};
/** The street windows of the houses one does walk into (town-rooms.js, work-goods.js): open on their rooms while those are drawn. */
export const SEEN = { slipShed: /^big$/, office: /^f0\./, museum: /^f0\./ };
export function createFronts({ B, wins = [], glass = null, lit = () => true, hall = null, rooms = null }) {
  const group = new THREE.Group(), places = [], shown = [], glassOf = (key, of) => wins.filter((w) => w.key === key && of.test(w.id) && w.glass[1] > w.glass[0]).map((w) => w.glass); group.name = 'town-fronts';
  for (const r of rooms ? rooms.rooms : []) if (SEEN[r.key]) shown.push({ key: r.key, room: r, panes: glassOf(r.key, SEEN[r.key]), open: false, was: null });
  for (const key in FRONTS) {
    const f = B[key], F = FRONTS[key]; if (!f) continue; const box = F.box(f), on = F.lamps(f), none = [], is = () => key === 'market' || lit(key);
    const api = openPlace({ f, box, inside: key === 'market' && hall ? (x, y, z) => hall.inside(f.x + x * Math.cos(f.ry) + z * Math.sin(f.ry), f.y + y, f.z - x * Math.sin(f.ry) + z * Math.cos(f.ry)) : undefined, wins: F.wins(f, box), lamps: () => (is() ? on : none), key: () => (is() ? key : ''), lay: F.lay, show: F.show, at: [0, f.d / 2] }, 'front-' + key), panes = F.of ? glassOf(key, F.of) : [];
    group.add(api.group); places.push({ key, api, panes, open: false, was: null });
  }
  /** The painted panes of a front away (open) or back. */
  function pane(p, open) {
    p.open = open; if (!glass || !p.panes.length) return; const A = glass.attributes.position; p.was ??= p.panes.map(([a, b]) => A.array.slice(a * 3, b * 3));
    p.panes.forEach(([a, b], i) => { if (open) for (let v = a; v < b; v++) { A.array[v * 3] = p.was[i][0]; A.array[v * 3 + 1] = p.was[i][1]; A.array[v * 3 + 2] = p.was[i][2]; } else A.array.set(p.was[i], a * 3); A.addUpdateRange(a * 3, (b - a) * 3); }); A.needsUpdate = true;
  }
  return { group, places, shown, hall, inside: null,
    /** Returns the open hall while the player is in it. */
    update(P, dark) { this.inside = null; for (const p of places) { const r = p.api.update(P, dark); if (r) this.inside = r; const on = p.api.rooms[0].mesh.visible; if (on !== p.open) pane(p, on); }
      for (const p of shown) { const on = p.room.mesh.visible && (dark < 0.3 || rooms.inside === p.room || lit(p.key)); if (on !== p.open) pane(p, on); } return this.inside; },   // (after hours the panes stay dark, unless somebody is in)
    dispose() { for (const p of places) p.api.dispose(); } };
}
