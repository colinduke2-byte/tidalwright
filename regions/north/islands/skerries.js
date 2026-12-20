// The Skerries (the cold north, regions/north/; Phase 13 task 1.2): low bare rock islets round Kelp Sound, off Longfjord's mouth, on
// seabed.js's bank (6 to 20 m in the sound). The low skerries are whalebacks scoured by old ice: long and smooth on the side the ice
// came from (the wind's side here), broken and steeper in its lee, 1 to 9 m high, bare gneiss with a black lichen band above the tide,
// orange lichen on their backs and weed below. The largest is Puffin Stack (islands/plan.js skerryPlan: about 55 m high), a steep
// stack with a turf cap where the puffins burrow and white-streaked ledges for the guillemots (anchors.colony; task 2.3 brings the
// birds). Harbour seals haul out on flat ledges just above high water on the lee side of the lowest rocks (plan.js ledges;
// anchors.sealLedges).
//
// Who owns the ground (plan.js header): seabed.js owns the water. The shape returns null away from the rocks, so Kelp Sound and the
// channels between the rocks keep the seabed's depths; round each rock it is the higher of the rock and the seabed, eased back onto
// the seabed before it stops.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx), and warm() (the stack's cliff faces share
// Longfjord's gneiss strata material). Global kits only and the package's seabed: no home-bound module.
import * as THREE from 'three';
import { TAU, N, sm, mix, mulberry } from '../../../islands/common.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { cliffFaces, strataMaterial } from '../../../cliff-kit.js';
import { seabed } from '../seabed.js';
import { skerryPlan, GNEISS } from './plan.js';
import { splitShores } from './fjordland.js';
import { farMarks, markAir, warmMarks } from '../../../farmarks.js';   // Phase 14 (I-06): what shows of them from afar

/** The stack's cliff faces share Longfjord's gneiss strata material (one program for the region). */
export function warm() { return [strataMaterial(GNEISS.bands.map(S.C), S.C(GNEISS.foot)), ...warmMarks()]; }

const smax = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (a - b) / k)); return b + (a - b) * h + k * h * (1 - h); };
const REACH = 2.4;   // the shape stops this many radii from a rock's centre (it has eased onto the seabed from 2 radii)

/** The generator's view of the plan: skerryPlan plus the grain (the way the old ice ran) and each seal ledge. */
export function skerries(I) {
  const P = skerryPlan(I), W = I.wind ?? 0, gs = Math.sin(W), gc = Math.cos(W), lee = W + Math.PI;
  const islets = P.islets.map((q, i) => ({ ...q, i }));
  for (const q of islets) if (q.seals) q.ledge = { x: q.x + Math.sin(lee) * q.rad * 0.6, z: q.z + Math.cos(lee) * q.rad * 0.6, r: 13, y: 0.5, heading: lee };
  // p14 (I-09): each rock its own shape: the grain turned a little (the ice did not run dead straight), narrow or broad, the beds
  // dipping one way (a long gentle back, a broken scarp), and a second hump on some. The seal rocks keep the old whaleback.
  for (const q of islets) {
    if (q.stack) continue;
    const r = mulberry(((I.seed || 1) * 131 + q.i * 977) | 0);
    q.turn = q.seals ? 0 : (r() - 0.5) * 0.9; q.w = q.seals ? 0.7 : mix(0.42, 0.78, r()); q.dip = q.seals ? 0 : mix(0.15, 0.4, r()) * (r() < 0.5 ? -1 : 1);
    q.hump = q.seals || r() < 0.4 ? null : { a: mix(-0.6, 0.6, r()), t: mix(0.55, 0.85, r()) };
  }
  // Puffin Stack (I-09, I-12): its top tilts down away from the sea with a cleft across it, and a needle stands off its seaward foot
  const st = islets[0], out = Math.atan2(st.x - I.x, st.z - I.z);
  st.tilt = { x: Math.sin(out), z: Math.cos(out) };
  st.needle = { x: st.x + Math.sin(out + 0.9) * st.rad * 1.22, z: st.z + Math.cos(out + 0.9) * st.rad * 1.22, r: 5.5, top: 19 };
  const byId = Object.fromEntries(islets.map((q) => [q.id, q]));
  const reefs = (P.reefs || []).map((R) => ({ ...R, A: byId[R.a], B: byId[R.b] })).filter((R) => R.A && R.B);
  return { ...P, islets, reefs, stack: st, ledges: islets.filter((q) => q.ledge).map((q) => ({ ...q.ledge, islet: q.id })), W, gs, gc, lee, sd: (I.seed || 1) * 0.71 };
}

export function shape(I) {
  const P = skerries(I);
  /** One rock's height at (x, z): a whaleback, or the stack. */
  function islet(q, x, z) {
    const dx = x - q.x, dz = z - q.z;
    if (q.stack) {
      const th = Math.atan2(dx, dz), R = q.rad * 0.8 * (1 + 0.11 * N(Math.sin(th) * 2.2 + 4, Math.cos(th) * 2.2) + 0.05 * N(Math.sin(th) * 7, Math.cos(th) * 7 - 2)), d = Math.hypot(dx, dz) / R;
      let h;
      if (d < 1) {
        // the wall rises from the waterline at once (I-12: no ground to walk up behind the cliff faces), rounding over at the top
        const f = Math.min(1, (1 - d) / 0.36), wall = 1 - (1 - f) * (1 - f);
        const along = (dx * q.tilt.x + dz * q.tilt.z) / R, lean = 3 * along - 1;   // the top: high over the sea, lower to landward
        const cu = (dx * q.tilt.z - dz * q.tilt.x) / R - 0.12 + 0.15 * along, cleft = 5.5 * Math.exp(-cu * cu / 0.012) * sm(0.3, 0.9, f);   // a cleft across it
        h = (q.top + lean) * wall + 4 * Math.max(0, 1 - (d / 0.64) ** 2) - cleft + 1.5 * N(x * 0.15, z * 0.15) * sm(1, 0.7, d);
      } else h = -(d - 1) * R * 0.55 + 1.2 * N(x * 0.1, z * 0.1);   // the boulder apron round its foot
      const nd = q.needle, e = Math.hypot(x - nd.x, z - nd.z) / nd.r;   // the needle: a sheer pillar off the seaward foot
      if (e < 1.6) h = Math.max(h, e < 1 ? nd.top * Math.sqrt(1 - e * e * e) + 0.8 * N(x * 0.4, z * 0.4) : -(e - 1) * nd.r * 2);
      return h;
    }
    const gs = Math.sin(P.W + q.turn), gc = Math.cos(P.W + q.turn);
    const al = -(dx * gs + dz * gc), ac = dx * gc - dz * gs;   // along the grain (> 0: the lee, down-ice) and across it
    const ra = q.rad * (al > 0 ? 0.75 : 1.3), d = Math.hypot(al / ra, ac / (q.rad * q.w)) * (1 + 0.08 * N(x * 0.02 + q.i, z * 0.02));
    if (d < 1) {
      let h = q.top * Math.pow(1 - d * d, al > 0 ? 0.45 : 0.75);
      if (q.dip) {   // dipping beds: the scarp side lower and stepped, the back a long gentle slope
        const k = ac / (q.rad * q.w) * Math.sign(q.dip), a = Math.abs(q.dip);
        h *= k > 0 ? 1 - a * k : 1 + a * k * 0.15;
        h += 0.45 * a * q.top * (0.5 - Math.abs(((h / 1.3) % 1) - 0.5)) * sm(0.2, 0.8, 1 - d);
      }
      if (q.hump) { const hx = dx - Math.sin(P.W + q.turn + q.hump.a) * q.rad * 0.45, hz = dz - Math.cos(P.W + q.turn + q.hump.a) * q.rad * 0.45; h = Math.max(h, q.top * q.hump.t * Math.max(0, 1 - (hx * hx + hz * hz) / (q.rad * q.rad * 0.12)) * sm(1, 0.7, d)); }
      return h + 0.35 * N(x * 0.12, z * 0.12) + 0.25 * N(x * 0.5, z * 0.5);
    }
    return -(d - 1) * Math.min(ra, q.rad * q.w) * 0.5 + 0.3 * N(x * 0.12, z * 0.12);
  }
  function height(x, z) {
    let h = null, sb = null, dnMin = 1e9;
    for (const q of P.islets) {
      const R = q.rad * REACH;
      if (Math.abs(x - q.x) > R || Math.abs(z - q.z) > R) continue;
      const dn = Math.hypot(x - q.x, z - q.z) / q.rad; if (dn > REACH) continue;
      if (sb === null) sb = seabed(x, z);
      let v = smax(sb, islet(q, x, z), 2);
      if (q.ledge) {   // the seal ledge: a flat shelf just above high water
        const L = q.ledge, e = Math.hypot(x - L.x, z - L.z);
        if (e < L.r + 9) v = mix(v, L.y + 0.08 * N(x * 0.3, z * 0.3), sm(L.r + 9, L.r, e));
      }
      v = mix(v, sb, sm(2.0, REACH - 0.05, dn));
      h = h === null ? v : Math.max(h, v);
      if (dn < dnMin) dnMin = dn;
    }
    if (h !== null && P.reefs.length) {   // the awash reefs that tie a rock to its cluster (always under the water at mid tide)
      for (const R of P.reefs) {
        const ax = R.A.x, az = R.A.z, bx = R.B.x - ax, bz = R.B.z - az, l2 = bx * bx + bz * bz, t = ((x - ax) * bx + (z - az) * bz) / l2;
        if (t < 0 || t > 1) continue;
        const e = Math.abs((x - ax) * bz - (z - az) * bx) / Math.sqrt(l2), w = R.w * (1 + 0.35 * N(x * 0.04 + 2, z * 0.04));
        if (e > w) continue;
        const top = Math.min(-0.15, -0.5 + 0.35 * N(x * 0.09, z * 0.09) + 0.15 * N(x * 0.3, z * 0.3));
        h = Math.max(h, mix(h, top, sm(w, w * 0.45, e) * (1 - sm(2.0, REACH - 0.05, dnMin))));
      }
    }
    return h;
  }
  const base = makeGroundPainter({ sand: '#8e877c', sandHi: '#a19a8e', wet: '#4f4c45', shallow: '#6c6a5c', reef: '#5d5c4f', deep: '#3f403d',
    rock: '#857c75', rockDark: '#625b56', grass: '#5f7449', grassDark: '#4a5c3b', grassLight: '#7c8a5a', soil: '#6a665c', dry: '#857f6c', wrack: '#3c3a2c',
    beach: 3, beachMax: 1.2, rockSlope: 0.92 });
  const K = { lichenBlack: S.C('#2b2a29'), lichenOrange: S.C('#c48a3c'), barnacle: S.C('#a9a59a'), granite: S.C('#7c7f80'), granite2: S.C('#929594'), guano: S.C('#ecebe4'), turf: S.C('#5f8446') };
  const tc = new THREE.Color(), st = P.stack;
  function color(x, z, h, ny, out) {
    base(x, z, h, ny, out);
    if (h < -0.3) return out;
    const n1 = N(x * 0.09 + h * 0.2, z * 0.09 - h * 0.15), n2 = N(x * 0.35, z * 0.35 + h * 0.3), ds = Math.hypot(x - st.x, z - st.z);
    const bare = sm(0.97, 0.82, ny) + sm(5, 2.6, h) + sm(0.15, -0.35, N(x * 0.045 + 7, z * 0.045 - h * 0.1));   // bare rock but for caps of turf on the higher flat tops
    out.lerp(tc.copy(K.granite).lerp(K.granite2, 0.5 + 0.5 * n1), Math.min(1, bare) * 0.85);
    out.lerp(K.barnacle, (1 - sm(0.1, 0.6, Math.abs(h - 0.25))) * 0.5);                           // the barnacles at the tide
    out.lerp(K.lichenBlack, sm(0.35, 0.8, h) * sm(2.6 + 0.6 * n1, 1.6, h) * 0.75);               // the black lichen band above it
    out.lerp(K.lichenOrange, sm(2.2, 3.5, h) * sm(0.35, 0.75, n2) * 0.55);                        // orange lichen on the backs
    if (ds < st.rad * 1.1) {   // Puffin Stack: white-streaked ledges, the turf cap
      out.lerp(K.guano, sm(8, 18, h) * sm(0.85, 0.4, ny) * sm(0.1, 0.6, N(x * 0.4, h * 0.15) + 0.3) * 0.85);
      out.lerp(K.turf, sm(st.top - 16, st.top - 11, h) * sm(0.6, 0.85, ny));   // the cap (its top tilts from about 57 m to 51 m)
    }
    return out;
  }
  return { height, color, plan: P, fur: null };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height, P = shp.plan;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 8, cell: 4 });   // the waterline is traced rock by rock below
  const { sc, rng, obstacles } = K, pace = K.pace, lines = [];
  for (const q of P.islets) { const r = yield* S.traceLines(H, q, q.rad * 1.4 + 25, 2.2, pace); lines.push(...r.lines); yield 'trace'; }
  K.lines = lines;
  const onLedge = (x, z, pad = 3) => P.ledges.some((L) => Math.hypot(x - L.x, z - L.z) < L.r + pad);
  const sw = yield* S.swashMesh(lines, H, { pace }); if (sw) K.group.add(sw);
  yield 'swash';
  // Puffin Stack's cliffs, in the gneiss beds
  // (in three pieces: cliffFaces merges and smooths its whole mesh in one step)
  const st = P.stack, { lines: stl } = yield* S.traceLines(H, st, st.rad * 1.3, 2, pace, 0.6);
  for (const piece of splitShores(null, stl, 160)) {
    const faces = yield* cliffFaces([piece], H, { pace, bands: GNEISS.bands, foot: GNEISS.foot, lip: '#5f8446', minTop: 6, steep: 0.6, maxRun: 30, maxTop: st.top + 6, ds: 2.6, rows: 10, jag: 1.1, ledge: 0.6, minRun: 4, gap: 2, taper: 3, seed: 41 });
    if (faces) { faces.name = 'north-stack-faces'; K.group.add(faces); }
    yield 'stack';
  }
  // bare rock shores: boulders and slabs and weed (no tide pools: the kit's pools hold warm-water anemones); nothing on the seal ledges
  yield* S.dressShore(sc, lines, { pace, rng, H, obstacles, anchors: K.anchors, rocks: 1, rockK: 0.32, rockBias: 0.4, rockSize: 1.1, rockKit: ['rockA', 'rockB', 'graniteA', 'rockC'],
    rockCols: ['#7c7f80', '#6f7273', '#8a8c8b', '#646768'], rockSink: 0.3, wrack: 0.5, pools: 0, seed: 43, skip: (x, z) => onLedge(x, z, 6) });
  yield 'shore';
  // turf and thrift on the larger backs, the stack's cap of tussock (the burrows), white-stained stones on its ledges
  for (const q of P.islets) {
    const ext = q.rad * 1.1, box = { x0: q.x - ext, x1: q.x + ext, z0: q.z - ext, z1: q.z + ext };
    if (q.stack) {
      yield* S.scatterLand(sc, rng, box, 90, 1800, H, (x, z, h) => (h < q.top - 13 || S.slopeAt(H, x, z) > 0.7 ? null : { key: 'tussock', ry: rng() * TAU, s: 0.7 + rng() * 0.5 }), pace, { clump: 0.3 });
      yield* S.scatterLand(sc, rng, box, 50, 1800, H, (x, z, h) => (h < 12 || h > q.top - 12 ? null : { key: 'rockB', ry: rng() * TAU, s: 0.25 + rng() * 0.35, sy: 0.6, c: S.C(rng() < 0.6 ? '#ecebe4' : '#d6d3ca') }), pace);
    } else if (q.top > 3.5) {   // thrift cushions and a little grass on the turf caps, lichen-crusted boulders on the bare backs
      yield* S.scatterLand(sc, rng, box, Math.round(q.rad * 0.5), 800, H, (x, z, h) => (h < 3.6 || S.slopeAt(H, x, z) > 0.35 || onLedge(x, z) ? null : { key: rng() < 0.45 ? 'grass' : 'flowers', ry: rng() * TAU, s: 0.6 + rng() * 0.5, c: S.C(rng() < 0.3 ? '#ffffff' : '#e3a6bd') }), pace, { clump: 0.4 });
      yield* S.scatterLand(sc, rng, box, Math.round(q.rad * 0.12), 600, H, (x, z, h) => (h < 1.6 || onLedge(x, z, 6) ? null : { key: rng() < 0.5 ? 'rockB' : 'graniteA', ry: rng() * TAU, s: 0.35 + rng() * 0.5, sy: 0.7, c: S.C(rng() < 0.5 ? '#6f7273' : '#7c7466') }), pace);
    }
    yield 'backs';
  }
  K.updaters.push(S.birds(K.group, 18, { x: st.x, z: st.z, y: st.top + 18, r: 55, spread: 26 }, rng));
  // anchors for the colony and the seals (2.3), Kelp Sound (2.1), the dressing of later tasks
  const ground = (x, z) => H(x, z) ?? seabed(x, z);
  K.anchors.stack = { x: st.x, y: ground(st.x, st.z), z: st.z, r: st.rad, top: st.top };
  K.anchors.colony = { x: st.x, y: ground(st.x, st.z), z: st.z, r: st.rad, cliffs: [12, st.top - 6] };
  K.anchors.sealLedges = P.ledges.map((L) => ({ x: L.x, y: ground(L.x, L.z), z: L.z, r: L.r, heading: L.heading, islet: L.islet }));
  K.anchors.kelpSound = { ...P.sound };
  K.anchors.islets = P.islets.map((q) => ({ id: q.id, x: q.x, z: q.z, r: q.rad, top: q.top, stack: !!q.stack }));
  K.landmarks.push({ name: 'Puffin Stack', x: st.x, y: st.top + 2, z: st.z }, { name: I.name || 'The Skerries', x: I.x, y: 0, z: I.z });
  yield 'anchors';
  return yield* S.finishIsland(K, null);
}

/** Far version: surf round every rock and Puffin Stack as a cheap column (a coarse far tile would round it into a hill). */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan, lines = [];
  for (const q of P.islets) { const r = yield* S.traceLines(H, q, q.rad * 1.4 + 25, q.stack ? 6 : 8); lines.push(...r.lines); }
  const st = P.stack, b = new S.Builder(3), R = st.rad * 0.8;
  b.add(new THREE.CylinderGeometry(R * 0.62, R * 0.95, st.top + 2, 9, 3), S.mat(st.x, st.top / 2 - 1, st.z), (v) => (v.y > st.top - 3 ? S.C('#5f8446') : v.y > 14 ? S.C('#a8a39b') : S.C('#646768')));
  const nd = st.needle; b.add(new THREE.CylinderGeometry(nd.r * 0.55, nd.r, nd.top, 6, 1), S.mat(nd.x, nd.top / 2 - 0.5, nd.z), (v) => (v.y > 6 ? S.C('#8f8a84') : S.C('#55585a')));
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'far-stack'; m.updateMatrix(); m.matrixAutoUpdate = false;
  // I-06: the seabirds over the stack, the surf breaking white on the rocks and their spray, the stack in the landmark air (farmarks.js)
  const marks = farMarks(I, H, { coast: lines, band: { h: 4, color: '#e8ecee', alpha: 0.5 }, reef: lines, surf: { deep: -2.5, h: 1.5 },
    birds: [{ x: st.x, z: st.z, y: st.top + 24, r: 80, n: 180, dy: 45, color: '#454b52' }, { x: nd.x, z: nd.z, y: nd.top + 16, r: 40, n: 50, dy: 20, color: '#4d535a' }] });
  const g = yield* S.farIsland(I, shp, { lines, surfDs: 10, fur: false, extra: [m, ...(marks ? [marks] : [])] });
  markAir(g, ['far-stack']); return g;
}
