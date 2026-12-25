// Tidewright: the work going on in the two region towns' boat sheds, in the same parts as the home islands' boatyards (shoreyards-look.js):
// Brightwater's canoe shed (regions/coral/village.js) and Ravenhithe's boat shed (regions/north/town.js). A hull in frame, a bench with its tools
// on the wall, sawn boards, a steam box, saw horses, chips on the ground. The town keeps its own shed, people, prompt and lights; the pieces go
// into the town's own near mesh (a shore.js Builder), so they cost no draw call and nothing from afar.
//   shedWork(b, id, shed, H)   draw it: shed { x, z, ry, w, dp } as the town's plan has it, H the ground
//   shedSolid(id, shed)        what of it is solid: [{ x, z, hw, hd, rot }]
// The shed's frame: +z out of its mouth to the water, x across it.
import { makeKit } from './town-kit.js';
import { yardFrame, PARTS } from './shoreyards-look.js';

const { C, mul, hullSteps, blocks, shores, stack, logs, steamer, tarPot, horses, bench, chips, put, prop } = PARTS;
const WORK = {
  brightwater: {
    lamp: [1.35, 1.0, 1.95],   // x, z, m over the ground: hung from the roof between the two canoes
    * draw(Y) {
      const { P, gl } = Y;
      // a canoe being built where a finished one lay: her washstrake half on, the ribs standing out of it; the float ready beside her on two blocks
      const s = 1.2, hx = 2.4, hz = 0.1, gA = gl(hx, hz - 2.2), gB = gl(hx, hz + 2.2), pitch = Math.atan2(gA - gB, 4.4);
      yield; yield* hullSteps(Y, { form: 'canoe', s, x: hx, z: hz, y: (gA + gB) / 2 + 0.56, pitch, frames: 9, rows: 7, keel: 0.1, ribT: 0.055, seed: 6, stem: 0.2, inner: C.frame, ext: 0.1, plank: (j, n, u) => (j >= n - 1 ? (u < 0.5 ? C.fresh : null) : j < 3 ? mul(C.oak, 1.05) : mul(C.oak, 1.22)), battens: [] });
      yield; { const fx = 0.65, g = (gl(fx, hz - 1.3) + gl(fx, hz + 1.3)) / 2; P.push(fx, g + 0.42, hz, 0, Math.PI / 2 + pitch, 0); P.lathe(0, -1.75, 0, [[0, 0], [0.09, 0.22], [0.13, 1.0], [0.13, 2.5], [0.09, 3.3], [0, 3.5]], 7, C.shaving); P.pop(); for (const z of [hz - 1.0, hz + 1.0]) { const a = gl(fx, z) - 0.08; P.box(fx, (a + gl(fx, z) + 0.3) / 2, z, 0.42, gl(fx, z) + 0.3 - a, 0.22, C.oak); } }
      yield; bench(Y, 3.15, 5.05, -2.7, { seed: 2 }); stack(Y, 7.6, 1.5, 3.3, Math.PI / 2, { rows: 5, w: 0.9 }); steamer(Y, 7.4, -3.1, 2.4, Math.PI / 2, { col: C.palm, stone: C.lime }); horses(Y, 7.2, 4.25, 1.45); chips(Y, 1.5, 2.2, 1.3, 16, 3); chips(Y, 7.1, 4.0, 1.3, 14, 6);
      yield; put(Y, 5.7, -1.4, (p) => { prop.coil(p, 1); p.push(0.05, 0.15, 0.02); prop.coil(p, 4); p.pop(); });
    },
    solid: [[4.1, -2.1, 1.0, 0.4], [7.6, 1.5, 1.7, 0.55], [7.1, -3.1, 1.6, 0.45], [7.2, 4.25, 0.42, 1.0, 1.45]],
  },
  ravenhithe: {
    lamp: [2.1, 2.6, 2.5],
    * draw(Y, side) {
      const { gl } = Y;
      // a fjord boat on the stocks: clinker strakes on to the turn of the bilge, ribs and ribbands above them
      const s = 1.8, hz = 0, gA = gl(0, hz - 3.4), gB = gl(0, hz + 3.4), pitch = Math.atan2(gA - gB, 6.8);
      yield; const h = yield* hullSteps(Y, { form: 'faering', s, x: 0, z: hz, y: Math.max((gA + gB) / 2, gl(0, 0)) + 0.52, pitch, frames: 13, rows: 8, keel: 0.18, ribT: 0.08, seed: 9, stem: 0.32, plank: (j, n, u) => (j < 4 || (j === 4 && u < 0.52) ? (j % 2 ? C.fresh : mul(C.fresh, 0.88)) : null), battens: [0.78, 0.98] });
      yield; blocks(Y, h, [0.18, 0.34, 0.5, 0.66, 0.82], 0.9); shores(Y, h, [0.28, 0.5, 0.72], 0.7, 0.6);
      yield; side(3.88, 0, -Math.PI / 2, (Q) => bench(Q, -1.85, 1.85, 0, { seed: 4 })); stack(Y, -3.25, 1.2, 4.4, 0, { rows: 6, w: 0.78 }); chips(Y, 2.2, 0.6, 1.0, 14, 2); chips(Y, -0.6, 5.6, 1.5, 16, 7);
      yield; steamer(Y, -6.0, 1.2, 3.6, 0, {}); logs(Y, -6.1, -4.9, 4.0, 0, 0.19); horses(Y, -4.3, 9.4, 1.35); chips(Y, -4.2, 9.2, 1.4, 14, 5); tarPot(Y, -6.2, 5.6, 1.1);
      yield; put(Y, 3.42, 2.45, (p) => prop.barrel(p, 5, 0.85)); put(Y, 3.2, -3.9, (p) => { prop.coil(p, 2); p.push(0.05, 0.15, 0.02); prop.coil(p, 5); p.pop(); });
    },
    solid: [[0, 0, 1.25, 4.1], [3.45, 0.45, 0.4, 2.4], [-3.25, 1.2, 0.5, 2.2], [-6.0, 0.8, 0.45, 2.4], [-6.1, -4.9, 0.45, 2.0], [-4.3, 9.4, 0.42, 1.0, 1.35], [-6.2, 5.6, 0.45, 0.45]],
  },
};
export function shedWork(b, id, shed, H) { const g = shedWorkSteps(b, id, shed, H); let r = g.next(); while (!r.done) r = g.next(); return r.value; }
/** The same a piece at a time, for a town built over frames. */
export function* shedWorkSteps(b, id, shed, H) {
  const K = makeKit(H), S = yardFrame(shed, H), on = (F) => K.P.at(F.x, F.y, F.z, F.ry), mk = (F) => ({ K, P: K.P, S: F, gl: F.gl, lamps: [], fires: [], walls: [], hry: 0 }); K.P.tag = 0; on(S);
  /** Draw a piece in a frame of its own (along a side wall), then go on in the shed's. */
  const side = (lx, lz, turn, f) => { const [x, z] = S.at(lx, lz), F = yardFrame({ x, z, ry: shed.ry + turn }, H); on(F); f(mk(F)); on(S); };
  yield* WORK[id].draw(mk(S), side); yield;
  const L = K.solid; for (let i = 0; i < L.pos.length; i += 3) { b.pos.push(L.pos[i], L.pos[i + 1], L.pos[i + 2]); b.col.push(L.col[i], L.col[i + 1], L.col[i + 2]); b.sway.push(0); }
  return L.pos.length / 9;
}
export function shedSolid(id, shed) { const cs = Math.cos(shed.ry), sn = Math.sin(shed.ry); return WORK[id].solid.map(([lx, lz, hw, hd, turn = 0]) => ({ x: shed.x + lx * cs + lz * sn, z: shed.z - lx * sn + lz * cs, hw, hd, rot: shed.ry + turn })); }
/** Where its lamp hangs: { x, z, h } with h the metres over the ground there. */
export function shedLamp(id, shed) { const [lx, lz, h] = WORK[id].lamp, cs = Math.cos(shed.ry), sn = Math.sin(shed.ry); return { x: shed.x + lx * cs + lz * sn, z: shed.z - lx * sn + lz * cs, h }; }
