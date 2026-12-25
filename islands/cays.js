// Lantern Cays: five tiny sand cays strung along a long, bright sandbar (about 1 m of water over it, so a boat can
// cross), sharks patrolling the drop-off at its edge, and the ruin of an old lighthouse on the biggest cay, with the old
// keeper's cottage, her store and a small jetty below it (islands-extra/keeper.js).
import { TAU, N, fbm, sm, mix, profile, edgeBlend, mulberry } from './common.js';
import * as THREE from 'three';
import * as S from '../shore.js';
import { dropOverCuts } from './landform.js';   // Phase 9 (isles): no prop left in the air over a cut
import { makeGroundPainter } from '../ground-paint.js';
import { landPaint } from '../farmland.js';
import { addFarLand } from '../farmland-far.js';
import { LAND } from '../islands-extra/land-cays.js';
import { onMarkedWay } from '../trails.js';
import * as CS from './atoll.js';   // the coral shore kit: beachrock plates, rubble ramparts, storm blocks, bare palm roots
import { buildKeeper, farKeeper } from '../islands-extra/keeper.js';

const ROT = 0.3, CR = Math.cos(ROT), SR = Math.sin(ROT);
// lighthouse.js (agent X) sets hooks.tower = true when it is imported: it then draws the climbable tower itself, so the ruin
// here keeps only its rubble and the keeper's cottage (with a doorway), and the far version drops its tower silhouette.
export const hooks = { tower: false };
/** Where the lighthouse stands (world x, z and the ground height there): on the big middle cay, a little off its crown. */
export function lighthouseSite(I) { const shp = shape(I), [x, z] = shp.toWorld(CAYS[2].u + 12, CAYS[2].v - 6); return { x, z, y: shp.height(x, z), cottage: { x: x + 8.5, z: z + 2 } }; }
const ROCK_C = new THREE.Color('#9a9484');   // beachrock: cemented sand, grey-brown
const LIME_C = new THREE.Color('#eeece4');   // bird lime on the bird rock
const drop = profile([[0, -1.15], [10, -3], [40, -9.5], [120, -22], [260, -40]]);
const CAYS = [ // along the bar (m), across, half-length, half-width, height
  // Phase 14 (islandsC, I-18): the cays differ. The west cay and the lighthouse cay are as they were (Sand Notch and the keeper's
  // jetty stand by them) and so is the east cay (Stick lagoon is cut into it). The second is now a long low sand spit that tapers
  // west (taper), the fourth a high round cay under a palm grove; palms: how many palms each one carries
  // (tall: how much taller they stand, in one close grove on the crown: the round cay is the mark you pick up from the sea before the sand).
  { u: -250, v: 6, a: 30, b: 17, h: 1.3, dune: 1.2, spit: -1, rock: -1, palms: 5 },
  { u: -150, v: -2, a: 64, b: 15, h: 1.25, dune: 0.6, spit: 0, rock: 0, palms: 4, taper: 0.55 },
  { u: -2, v: 3, a: 62, b: 33, h: 2.4, dune: 2.6, spit: 0, rock: 1, palms: 7 },
  { u: 112, v: -8, a: 42, b: 28, h: 2.1, dune: 1.3, spit: 0, rock: -1, palms: 24, tall: 0.45, sp: { u: 118, v: -6, a: 38, b: 20, spit: 0.8 } },
  { u: 238, v: 2, a: 26, b: 15, h: 1.1, dune: 0.8, spit: 1, rock: 0, palms: 3 },
];
// The same numbers in rows, for height() (asked thousands of times a frame while the ground is built): the cays' records differ in
// shape and mix whole and broken numbers, and V8 threw the compiled height() away over it again and again.
const CN = 14, CROW = new Float64Array(CAYS.flatMap((c) => { const P = c.sp || c; return [c.u, c.v, c.a, c.b, c.h, c.dune, c.rock, c.taper || 0, P.u, P.v, P.a, P.b, P.spit, 0]; }));
// I-18: a tiny bird rock on the weather edge of the bar between the west cays (grey beachrock, white with lime), and a
// sandbar that joins the west cay to the long spit and dries at low water (its crest is above the lowest tides, under the mean).
export const BIRD_ROCK = { u: -196, v: 40, r: 8, h: 3.2 };
export const LOW_BAR = { u0: -232, u1: -196, v0: 2, v1: -6, w: 8, top: -0.5 };

// Phase 9 (isles): the bar's outline. It used to be a strip with no ends (|v| - width(u)), so the drop-off ran out in straight
// lines and square corners to the edge of the island's reach: a rectangular bench on the map. Now it is a rounded bar that
// tapers to blunt ends, steep on the weather side (+v) and shelving gently in the lee, with a sand tail that hooks off its
// east end (the current sweeps the sand round it) and a few lumps of beachrock on the lee apron.
export const BAR = { half: 300, wide: 58, tail: [[290, -8], [345, -30], [392, -72], [418, -122]], tailW: [30, 12], tailTop: [-1.25, -3.6] };
export function shape(I) {
  const R = I.r * 1.6;
  const local = (x, z, o) => { const dx = x - I.x, dz = z - I.z; o.u = dx * CR + dz * SR; o.v = -dx * SR + dz * CR - 22 * Math.sin(o.u / 190); return o; };
  const width = (u) => 58 * Math.sqrt(Math.max(0, 1 - (u / 345) ** 2)) + 6 * N(u * 0.02, 3.7);
  // signed distance (m) to the edge of the bar in the local frame: a capsule from -half to +half whose radius is width(u)
  const barE = (u, v) => { const uc = Math.max(-BAR.half, Math.min(BAR.half, u)); return Math.hypot(u - uc, v) - Math.max(18, width(uc)); };
  const tl = BAR.tail, TL = []; for (let i = 1; i < tl.length; i++) TL.push(Math.hypot(tl[i][0] - tl[i - 1][0], tl[i][1] - tl[i - 1][1]));
  const tailLen = TL.reduce((a, b) => a + b, 0);
  function tail(u, v) { // height of the sand tail at (u, v), or -Infinity off it
    if (u < 180 || u > 600 || v > 130 || v < -300) return -Infinity;
    let best = Infinity, at = 0, run = 0;
    for (let i = 1; i < tl.length; i++) {
      const ax = tl[i - 1][0], av = tl[i - 1][1], bx = tl[i][0], bv = tl[i][1], ex = bx - ax, ev = bv - av, L2 = ex * ex + ev * ev;
      const t = Math.max(0, Math.min(1, ((u - ax) * ex + (v - av) * ev) / L2)), d = Math.hypot(u - ax - ex * t, v - av - ev * t);
      if (d < best) { best = d; at = (run + t * TL[i - 1]) / tailLen; }
      run += TL[i - 1];
    }
    const w = mix(BAR.tailW[0], BAR.tailW[1], at), top = mix(BAR.tailTop[0], BAR.tailTop[1], at);
    return top - 7 * sm(w * 0.4, w * 1.9, best) - 0.25 * Math.max(0, best - w * 1.9);   // and on down the flanks (below the drop well inside the box)
  }
  const _l = {};
  function height(x, z) {
    const dx = x - I.x, dz = z - I.z, d2 = dx * dx + dz * dz; if (d2 > R * R) return null;
    const L = local(x, z, _l), w = width(L.u), e0 = barE(L.u, L.v);
    // the slope off the edge: steep on the weather side, long and gentle in the lee, wandering in and out along the bar
    const side = sm(-25, 25, L.v), slope = mix(0.72, 1.45, side) * (1 + 0.28 * N(L.u * 0.006 + 2, L.v * 0.004 - 3)), e = e0 > 0 ? e0 * slope : e0;
    let h = e < 0 ? -1.15 + 0.18 * N(x * 0.04, z * 0.04) + 0.06 * Math.sin(L.u * 1.1 + L.v * 0.3) : drop(e) + 0.6 * N(x * 0.03 + 4, z * 0.03) * sm(5, 30, e);
    if (e > 0) {
      const t = tail(L.u, L.v); if (t > h) h = mix(h, t, sm(0, 6, e));
      // beachrock lumps on the lee apron: low ledges in 3 to 6 m of water that the paint shows as dark patches
      if (L.v < -w && e < 70) { const k = sm(0.55, 0.8, N(x * 0.035 + 9, z * 0.035 - 2)) * sm(6, 18, e) * sm(70, 45, e); if (k > 0) h = mix(h, Math.max(h, -3.2 + 0.6 * N(x * 0.2, z * 0.2)), k); }
    }
    void w;
    if (Math.abs(L.v) < 60) for (let ci = 0; ci < CROW.length; ci += CN) {
      const cu = CROW[ci], cv = CROW[ci + 1], ca = CROW[ci + 2], cb = CROW[ci + 3], rock = CROW[ci + 6];
      const du = (L.u - cu) / ca; if (du * du > 6) continue;
      const dv = (L.v - cv) / (cb * (1 - CROW[ci + 7] * Math.max(-1, Math.min(1, -du)))), m = 1 - du * du - dv * dv + 0.1 * N(x * 0.05 + cu, z * 0.05);
      if (m > -0.3) {
        let land = -1.15 + (CROW[ci + 4] + 1.15) * Math.pow(sm(-0.1, 0.8, m), 0.8) + 0.25 * fbm(x * 0.08, z * 0.08, 2) * sm(0.3, 0.8, m);
        // dunes along the weather side (+v), hummocky along their length, and a blown-sand apron behind them
        const dn = Math.exp(-(((dv - 0.42) / 0.24) ** 2)) * sm(0.95, 0.6, Math.abs(du)) * sm(-0.15, 0.35, m);
        land += dn * CROW[ci + 5] * (0.65 + 0.35 * N(L.u * 0.06 + cu, 2.3)) + 0.4 * fbm(x * 0.03 + cu, z * 0.03, 2) * sm(0.2, 0.7, m);
        // a beachrock ledge at the weather end: a low step the paint turns to rock
        if (rock) { const r = sm(0.55, 0.85, rock * du) * sm(-0.25, 0.1, m); land = Math.max(land, mix(land, 0.4 + 0.5 * N(x * 0.2, z * 0.2), r)); }
        if (land > h) h = land;
      }
      // a sand spit trailing off the lee end
      const spit = CROW[ci + 12], su = (L.u - CROW[ci + 8]) * spit / CROW[ci + 10];   // (c.sp: the spit of the cay as it was, kept where Stick lagoon's cut meets it)
      if (spit && su > 0.6 && su < 2.0) { const sv = (L.v - CROW[ci + 9] - 5 * spit * (su - 0.6) ** 2) / (CROW[ci + 11] * 0.45 * (2.0 - su) / 1.4), q = sv * sv + 0.1 * N(x * 0.06, z * 0.06); if (q < 1) { const sp = -1.15 + 1.7 * sm(1, 0.15, q) * sm(2.0, 1.2, su); if (sp > h) h = sp; } }
    }
    // the low-water bar between the west cay and the spit: a sand ridge with a wandering crest
    if (L.u > LOW_BAR.u0 - 12 && L.u < LOW_BAR.u1 + 12 && Math.abs(L.v) < 40) {
      const f = Math.max(0, Math.min(1, (L.u - LOW_BAR.u0) / (LOW_BAR.u1 - LOW_BAR.u0))), vc = mix(LOW_BAR.v0, LOW_BAR.v1, f) + 4 * Math.sin(f * 3.1);
      const q = Math.abs(L.v - vc) / (LOW_BAR.w * (1 + 0.3 * N(L.u * 0.05, 1.7))), r = LOW_BAR.top + 0.12 * N(x * 0.07, z * 0.07) - 0.7 * q * q - 0.08 * Math.max(0, LOW_BAR.u0 - L.u, L.u - LOW_BAR.u1);
      if (r > h) h = r;
    }
    // the bird rock: a stump of beachrock with stepped ledges, the size of a boat
    { const ex = L.u - BIRD_ROCK.u, ev = L.v - BIRD_ROCK.v, dd = Math.hypot(ex * 0.8, ev) / BIRD_ROCK.r;
      if (dd < 2.2) { const k = sm(1.25, 0.55, dd + 0.15 * N(x * 0.3, z * 0.3)), st = Math.floor(k * 3.2) / 3.2;
        const rk = -1.2 + (BIRD_ROCK.h + 1.2) * mix(k, st, 0.55) + 0.25 * N(x * 0.4 + 2, z * 0.4); if (rk > h) h = rk; } }
    return edgeBlend(h, Math.sqrt(d2), I.r, -44);
  }
  const paint = makeGroundPainter({ sand: '#f7e6bd', sandHi: '#fff3d6', wet: '#d8bd8a', shallow: '#f6e8c4', reef: '#e8d4a6', deep: '#8f9a92', soil: '#cdb68c', beach: 30, beachMax: 3.4, grass: '#9cc46e', grassDark: '#6fa25a', grassLight: '#c4dc8a' }), land = landPaint(LAND);   // land: the keeper's garden, yards and paths (land-cays.js)
  // no lawn on a sand cay either: blown sand, a brown litter of leaves and nuts under the palms, thin dry turf in patches where the rain stays
  const DRY = S.C('#eedcb0'), LIT = S.C('#bda578'), LITD = S.C('#957c57'), TURF = S.C('#b3b773'), TURFD = S.C('#8ca35e'), DRIFT = S.C('#86735a'), tg = new THREE.Color(), tq = new THREE.Color(), grove = CAYS[3];
  function color(x, z, h, ny, out) {
    paint(x, z, h, ny, out);
    if (h > 0.7) {
      const k = sm(-0.1, 0.12, out.g - out.r), f = N(x * 0.5 + 2, z * 0.5), n = N(x * 0.11, z * 0.11 + 7);
      if (k > 0) {
        const L = local(x, z, _l), g = sm(1.0, 0.35, Math.hypot((L.u - grove.u) / grove.a, (L.v - grove.v) / grove.b)), turf = sm(-0.25, 0.4, 0.75 * n - 0.6 * g + 0.12 * (h - 2.2) + 0.3 * f);   // g: 1 under the round cay's grove
        tg.copy(DRY).lerp(tq.copy(LIT).lerp(LITD, 0.5 + 0.6 * f), sm(-0.1, 0.8, g - 0.4 * n + 0.35 * f + 0.15) * 0.85).lerp(tq.copy(TURF).lerp(TURFD, sm(-0.3, 0.5, n - 0.4 * f)), turf * 0.8);
        out.lerp(tg, k);
      }
      if (k < 0.6 && h > 1.25 && h < 1.75) { const w = Math.max(0, 1 - Math.abs(h - 1.5 - 0.15 * n) / 0.12) * sm(-0.1, 0.5, f + 0.5 * n) * 0.45; if (w > 0) out.lerp(DRIFT, w * (1 - k)); }   // the winter storms' line of drift
    }
    if (h > -0.8 && h < 1.6) { const L = local(x, z, _l); for (const c of CAYS) if (c.rock) {   // the beachrock ledge
      const du = (L.u - c.u) / c.a, dv = (L.v - c.v) / c.b; if (du * du > 2) continue;
      const r = sm(0.55, 0.85, c.rock * du) * sm(1.6, 0.9, du * du + dv * dv); if (r > 0) out.lerp(ROCK_C, r * sm(-0.35, 0.25, N(x * 0.25 + 4, z * 0.25)) * 0.9);
    } }
    if (h > -1 && h < BIRD_ROCK.h + 1) { const L = local(x, z, _l), dd = Math.hypot((L.u - BIRD_ROCK.u) * 0.8, L.v - BIRD_ROCK.v) / BIRD_ROCK.r;
      if (dd < 1.4) { const r = sm(1.35, 1.0, dd); out.lerp(ROCK_C, r * 0.9); out.lerp(LIME_C, r * sm(0.5, 2.4, h) * sm(-0.35, 0.4, N(x * 0.35 - 1, z * 0.35 + 3) + 0.4 * N(x * 1.1, z * 1.1)) * 0.9); } }
    if (h < -2 && h > -12) { const L = local(x, z, _l); if (barE(L.u, L.v) > 0) out.lerp(S.C('#7f8c84'), sm(2, 10, -h) * 0.4); }   // the edge drops to darker water
    return land(x, z, h, ny, out);
  }
  const toWorld = (u, v) => [I.x + u * CR - v * SR, I.z + u * SR + v * CR];
  // toBar: world x, z of a place given in the bar's own frame (u along it, v across it from its wandering axis), as height() reads them
  return { height, color, toWorld, toBar: (u, v) => toWorld(u, v + 22 * Math.sin(u / 190)), local: (x, z) => local(x, z, {}), barE };
}

/**
 * Phase 9 (isles): the keeper's jetty. It runs south from the lighthouse cay, 30 m west of the tower, right across the bar to the
 * drop-off, so there is JETTY.lat m of water alongside its head at the lowest spring tide (LAT, 1.15 m under the mean level): room for
 * the sloop, the cutter, the schooner, the smack and the three-master. It is the Cay landing outpost (outposts.js): repairing it
 * makes it your landing. { x, rz (root on the shore), len, head {x, z}, dir: 's' }; the deck runs from rz - 2 to rz + len.
 */
export const JETTY = { lat: 2.25, max: 70 };
export function keeperJetty(I, shp = shape(I)) {
  const H = shp.height, [lx, lz] = shp.toWorld(CAYS[2].u + 12, CAYS[2].v - 6), cx = lx - 30;
  let rz = lz; while (H(cx, rz) > 0.5 && rz < lz + 80) rz += 0.5;
  // alongside the head: shore.js addDock's berth is the head's two sides (headW / 2 out), checked 2.2 m further out
  const deep = (L) => Math.max(H(cx - 4.7, rz + L - 1.5), H(cx + 4.7, rz + L - 1.5));
  let len = 8; while (len < JETTY.max && (H(cx, rz + len) > -1.4 || deep(len) > -1.15 - JETTY.lat)) len += 1;
  return { x: cx, rz, len, head: { x: cx, z: rz + len }, dir: 's', tower: { x: lx, z: lz } };
}

function lighthouse(b, rng, x, y, z) { // octagonal stone tower, top fallen in, rubble around, keeper's cottage walls
  const stone = S.C('#e9e2d2'), stoneD = S.C('#c9c0ae'), red = S.C('#b5523f'), dark = S.C('#5a5550'), tc = S.C('#ffffff');
  const H = 15, rows = hooks.tower ? 0 : 14;
  for (let r = 0; r < rows; r++) {
    const y0 = y - 0.5 + r * (H / rows), rad = 3.0 - r * 0.09, broken = r >= rows - 3;
    for (let k = 0; k < 8; k++) {
      if (broken && (k + r) % 3 === 0) continue;                               // gaps where the top has fallen in
      if (r === 3 && k === 2) continue;                                          // doorway
      if ((r === 7 || r === 10) && k === 5) continue;                            // windows
      const a = (k / 8) * TAU, c = r === 9 || r === 10 ? red : (r + k) % 4 === 0 ? stoneD : stone;
      S.box(b, x + Math.sin(a) * rad, y0 + H / rows / 2, z + Math.cos(a) * rad, rad * 0.8, H / rows * 0.98, 0.5, tc.copy(c).multiplyScalar(0.92 + rng() * 0.12).clone(), a, 0, 0, { jitter: 0.05 });
    }
  }
  if (!hooks.tower) S.cyl(b, x, y - 0.6, z, 3.6, 0.9, stoneD);                 // plinth
  for (let k = 0; k < (hooks.tower ? 0 : 8); k++) { const a = (k / 8) * TAU; S.box(b, x + Math.sin(a) * 2.6, y + H - 0.6, z + Math.cos(a) * 2.6, 0.12, 1.6, 0.12, dark, a, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.5); }   // bent railing posts
  // no fallen block lies through a wall or across a floor: x, z and half sizes of the cottage, her store (islands-extra/keeper.js) and the garden shed (land-cays.js); the tower's foot is clear already (d)
  const built = [[x + 8.5, z + 2, 3.25, 2.75], [x + 9.1, z - 2.75, 1.4, 1.1], ...LAND.buildings.filter((q) => q.kind === 'shed').map((q) => [q.x, q.z, 1.9, 1.5])];
  const inBuilt = (px, pz, r) => built.some(([bx, bz, hw, hd]) => Math.hypot(Math.max(0, Math.abs(px - bx) - hw), Math.max(0, Math.abs(pz - bz) - hd)) < r);
  for (let i = 0; i < 26; i++) { const a = rng() * TAU, d = (hooks.tower ? 5.3 : 3.8) + rng() * 6, s = 0.25 + rng() * 0.45, k = rng(); if (hooks.tower && i % 2) continue;   // fallen blocks, half sunk in the turf
    const col = tc.copy(k < 0.2 ? red : stoneD).multiplyScalar(0.8 + 0.2 * rng()).clone(), ry = rng() * 3, rx = rng() * 0.5, rz = rng() * 0.5, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
    if (inBuilt(px, pz, 0.6 + s * 0.95)) { for (let q = 0; q < 12; q++) b.rng(); continue; }   // (every draw is still made, so nothing after it changes)
    S.box(b, px, y + s * 0.12, pz, s * 1.6, s, s, col, ry, rx, rz, { jitter: 0.1 }); }
  // the keeper's cottage and store are islands-extra/keeper.js (built by build() once the jetty and path are known)
  return { tower: { x, z, r: 3.4 }, cottage: { x: x + 8.5, z: z + 2 } };
}

export function* build(I, ctx) {
  const shp = shape(I), H = shp.height;
  const K = yield* S.beginIsland(I, shp, ctx, { extent: 360, cell: 2 });
  const { sc, rng, obstacles } = K;
  // lighthouse on the big middle cay, a little off its crown
  const [lx, lz] = shp.toWorld(CAYS[2].u + 12, CAYS[2].v - 6), ly = H(lx, lz);
  const lh = lighthouse(K.builder, rng, lx, ly, lz);
  if (!hooks.tower) obstacles.push({ x: lx, z: lz, r: 3.6 }); (K.stones ||= []).push([lx, ly + 7, lz, 0, 3.0, 9, 3.0, 3]);   // (the tower, for the camera)
  K.boxes.push({ x: lh.cottage.x, z: lh.cottage.z - 2.5, hw: 3, hd: 0.25, rot: 0 }, { x: lh.cottage.x, z: lh.cottage.z + 2.5, hw: 3, hd: 0.25, rot: 0 }, { x: lh.cottage.x + 3, z: lh.cottage.z, hw: 0.25, hd: 2.5, rot: 0 });
  K.boxes.push({ x: lh.cottage.x - 3, z: lh.cottage.z - 1.75, hw: 0.25, hd: 0.75, rot: 0 }, { x: lh.cottage.x - 3, z: lh.cottage.z + 1.75, hw: 0.25, hd: 0.75, rot: 0 });   // the doorway faces the tower
  // lamp glow at night: a dim ember in the broken lantern room
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), S.mats().glow); glow.position.set(lx, ly + 14, lz); glow.visible = false; if (!hooks.tower) K.group.add(glow);
  yield 'lighthouse';
  // the keeper's jetty on the lighthouse cay, pointing south, 30 m west of the tower, across the bar to the drop-off (keeperJetty);
  // a path of white stones up to the yard
  const J = keeperJetty(I, shp), cx = J.x, rz = J.rz, len = J.len;
  const dk = yield* S.addDockSteps(K.builder, rng, H, cx, rz - 2, 's', len + 2, { head: 4.6, headW: 5 });
  K.walk.push(...dk.walk); K.docks.push(dk.dock); obstacles.push(...dk.obstacles);
  const nearDock = (x, z) => Math.abs(x - cx) < 6 && z > rz - 6 && z < rz + len + 6;
  const site = { x: lx, z: lz, y: ly, cottage: lh.cottage }, yardAt = [lh.cottage.x - 4.4, lh.cottage.z + 1.9];   // just short of the gap between the tower door and the cottage doorway
  const path = [[cx, rz - 2.5], [cx + 2, rz - 9], [lx - 9, lz + 9], [lx - 1, lz + 7], yardAt];
  yield; const kp = yield* buildKeeper(K.builder, H, site, path, rng); K.boxes.push(...kp.boxes); obstacles.push(...kp.obstacles); yield;
  const segD = (x, z, a, b) => { const ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz, f = Math.max(0, Math.min(1, ((x - a[0]) * ux + (z - a[1]) * uz) / L2)); return Math.hypot(x - a[0] - ux * f, z - a[1] - uz * f); };
  const onPath = (x, z) => path.some((p, i) => i + 1 < path.length && segD(x, z, p, path[i + 1]) < 1.6);
  const nearLight = (x, z) => Math.hypot(x - lx, z - lz) < 7 || Math.hypot(x - lh.cottage.x, z - lh.cottage.z) < 5 || Math.hypot(x - lh.cottage.x - 1, z - lh.cottage.z + 3) < 6.5 || onPath(x, z);
  yield 'dock';

  const sw = yield* S.swashMesh(K.lines, H, { skip: nearDock, pace: K.pace }); if (sw) K.group.add(sw);
  yield 'swash';
  yield* S.dressShore(sc, K.lines, { rng, H, obstacles, anchors: K.anchors, skip: (x, z) => nearDock(x, z) || nearLight(x, z), rocks: 0.2, rockBias: -0.4, coconuts: true, wrack: 1.2,
    grass: 'dunegrass', grassH: 1.0, grassK: 0.45, rockCols: ['#d8cbb0', '#c9bca0', '#e0d6c0'], seed: 6 });
  yield 'shore';
  const palms = [];
  for (const [i, c] of CAYS.entries()) {
    const [x0, z0] = shp.toWorld(c.u, c.v), ext = c.a + 6, box = { x0: x0 - ext, x1: x0 + ext, z0: z0 - ext, z1: z0 + ext };
    const want = c.palms, crown = (x, z) => { const L = shp.local(x, z); return Math.hypot((L.u - c.u + 4) / c.a, (L.v - c.v + 3) / c.b); };   // 0 at the cay's crown, 1 at its shore
    yield* S.scatterLand(sc, rng, box, want, 600, H, (x, z, h) => {
      if (h < 0.75 || nearDock(x, z) || nearLight(x, z) || palms.some((p) => Math.hypot(p.x - x, p.z - z) < (c.tall ? 3.3 : 5))) return null;
      palms.push({ x, z, y: h, s: 1 }); obstacles.push({ x, z, r: 0.45 });
      return { key: 'palm' + ((rng() * 4) | 0), ry: rng() * TAU, s: 0.85 + rng() * 0.4 + (c.tall || 0) * sm(0.8, 0.2, crown(x, z)), dy: -0.1 };
    }, undefined, { bias: c.tall ? (x, z) => 0.04 + 0.96 * sm(0.75, 0.3, crown(x, z)) : (x, z) => 0.15 + 0.85 * sm(-0.1, 0.35, N(x * 0.05 + 3, z * 0.05)) });   // the others keep theirs in twos and threes
    yield* S.scatterLand(sc, rng, box, (c.a * c.b) / 90, 1500, H, (x, z, h) => (h < 0.9 || nearLight(x, z) ? null : { key: rng() < 0.5 ? 'saltbush' : 'dunegrass', ry: rng() * TAU, s: 0.7 + rng() * 0.6 }));
    yield* S.scatterLand(sc, rng, box, (c.a * c.b) / 160, 1500, H, (x, z, h) => (h < 1.2 || nearLight(x, z) ? null : { key: rng() < 0.7 ? 'shrubA' : 'flowers', ry: rng() * TAU, s: 0.6 + rng() * 0.5 }));
  }
  const upd = S.birds(K.group, 9, { x: lx, z: lz, y: ly + 22, r: 30, spread: 8 }, rng);
  const [bx, bz] = shp.toBar(BIRD_ROCK.u, BIRD_ROCK.v), upd2 = S.birds(K.group, 14, { x: bx, z: bz, y: 9, r: 12, spread: 5 }, rng);   // I-18: terns and noddies over the bird rock
  obstacles.push({ x: bx, z: bz, r: BIRD_ROCK.r * 0.7 });
  K.landmarks.push({ name: 'Bird rock', x: bx, y: BIRD_ROCK.h, z: bz });
  K.updaters.push((dt, t) => { upd(dt, t); upd2(dt, t); glow.visible = !hooks.tower && S.night() > 0.5; });
  K.anchors.lighthouse = { x: lx, y: ly, z: lz };
  K.anchors.bar = { x: I.x, z: I.z, rot: ROT, halfLength: 345, halfWidth: 58, note: 'sandbar axis is (cos rot, sin rot); the drop-off where sharks patrol is just outside halfWidth' };
  K.landmarks.push({ name: 'Old lighthouse', x: lx, y: ly + 15, z: lz }, { name: 'Lantern Cays jetty', x: dk.dock.x, y: dk.dock.y, z: dk.dock.z });
  yield 'veg';
  yield* dropOverCuts(K);          // islands/landform.js: nothing left standing in the air over a cliff-dive pool or a carve
  S.onFinishIsland(shoreWork);   // (added here, so it runs after the trails, the worked land and the plants)
  return yield* S.finishIsland(K, null);   // the far version comes from buildFar
}

// Where the shore work lies, by cay (CAYS): du along it (-1..1), side (1 the weather side, -1 the lee) and half its length (m). The Sand Notch, the
// terns' sand, the landing's hut and Stick lagoon keep their ground (SPOTS; atoll.js shoreRoom for all that is built, planted or trodden).
const SHORE = {
  beds: [{ c: 0, du: 0.45, side: -1, half: 9 }, { c: 1, du: 0.25, side: 1, half: 17 }, { c: 1, du: -0.35, side: -1, half: 12 }, { c: 2, du: 0.3, side: 1, half: 17 }, { c: 2, du: 0.25, side: -1, half: 14 }, { c: 3, du: 0.1, side: 1, half: 15 }, { c: 3, du: 0.35, side: -1, half: 11 }],
  rock: [{ c: 2, du: 0.82, side: 1, half: 15 }, { c: 2, du: 0.8, side: -1, half: 13 }, { c: 3, du: -0.8, side: 1, half: 11 }, { c: 3, du: -0.8, side: -1, half: 11 }],
  banks: [{ c: 1, du: -0.3, half: 19 }, { c: 2, du: 0.5, half: 15 }, { c: 3, du: 0.35, half: 16 }],
};
const SPOTS = [[4039, -387, 17], [4024, -360, 15], [4252, -324, 17], [4258.7, -298.9, 6], [4275.4, -290.4, 9], [4505, -215, 40], [4296.1, -268.5, 4.5]];   // (the last: the boatyard's slip, shoreyards-look.js)
function* shoreWork(K) {
  if (K.I.id !== 'cays') return;
  const { H, sc, builder: b, pace, shape: shp } = K, r = mulberry(90187), room = CS.shoreRoom(K, SPOTS), due = () => pace.due(), P2 = (q, d) => shp.toBar(CAYS[q.c].u + q.du * CAYS[q.c].a, CAYS[q.c].v + (q.side ?? 1) * d);
  yield 'shore'; pace.resume(); const pts = yield* S.coastPointsG(K.lines, H, 1.9, 20, K.pace); yield 'shore'; pace.resume();
  const edge = (q) => { let p = null; for (let d = 0; d < 60; d += 0.5) { p = P2(q, d); if (H(...p) < 0) break; } return p; };
  for (const rock of [false, true]) for (const q of rock ? SHORE.rock : SHORE.beds) {
    const pools = yield* CS.beachrock(b, H, r, CS.stretch(pts, ...edge(q), q.half), room, rock, pace);
    for (const [x, y, z, s] of pools) sc.add('pool', x, y, z, { s, ry: r() * TAU });
  }
  for (const q of SHORE.banks) {
    let run = []; const lay = () => { if (run.length > 5) CS.rampart(b, H, r, run, 1.4, 2.5, 7); run = []; };
    for (const [x, z, nx, nz] of CS.stretch(pts, ...edge(q), q.half)) { if (due()) { yield 'shore'; pace.resume(); } const o = 6 + 1.2 * N(x * 0.06, z * 0.06), p = [x - nx * o, z - nz * o, nx, nz], y = H(p[0], p[1]), l = run[run.length - 1]; if (y > -1.5 && y < 0 && room.free(p[0], p[1], 2.4) && (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) < 4)) run.push(p); else lay(); }
    lay(); if (due()) { yield 'shore'; pace.resume(); }
  }
  // storm blocks on the weather shallows close under each cay, never in the gaps a boat may cross
  for (let k = 0, n = 0; k < 260 && n < 15; k++) {
    const c = 1 + ((r() * 3) | 0), q = { c, du: (r() - 0.5) * 1.5, side: 1 }, e = edge(q), o = 4 + r() * 13, s = 0.5 + 1.2 * r() * r(), L = shp.local(...e), [x, z] = shp.toWorld(L.u, L.v + 22 * Math.sin(L.u / 190) + o), y = H(x, z); if (due()) { yield 'shore'; pace.resume(); }
    if (!(y > -1.6 && y < -0.5) || !room.free(x, z, s + 1.2) || Math.hypot(x - K.docks[0].x, z - K.docks[0].z) < 36) continue;
    const R = CS.block(b, H, r, x, z, s, s > 1 ? 0.6 : 0); if (s > 0.7) { K.obstacles.push({ x, z, r: R * 0.95 }); (K.stones ||= []).push([x, H(x, z) + s * 0.3, z, 0, R * 0.9, s * 0.75, R * 0.9]); }
    for (let i = 0; i < 4; i++) { const a = r() * TAU, d = s * (1.2 + r()), px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d; CS.stone(b, r, px, H(px, pz) + 0.06, pz, 0.16 + 0.2 * r()); } n++;
  }
  // the bird rock: ledges broken out of its stump and blocks at its foot, all white with lime on top where the terns and noddies sit
  { const at = (u, v) => shp.toBar(BIRD_ROCK.u + u, BIRD_ROCK.v + v);
    for (let k = 0; k < 11; k++) { const a = k / 11 * TAU + (r() - 0.5) * 0.3, d = BIRD_ROCK.r * (0.5 + 0.22 * (k % 3) + 0.1 * r()), [x, z] = at(Math.cos(a) * d, Math.sin(a) * d), n = [0, 0]; S.inland(H, x, z, n, 1.2); CS.plate(b, H, r, x, z, -n[0], -n[1], 2.1 + r() * 1.3, 1.7 + r() * 0.7, 0.12 + 0.1 * r(), 0.3 + 0.25 * r(), 1); }
    for (let k = 0; k < 7; k++) { const a = r() * TAU, d = BIRD_ROCK.r * (1.0 + 0.45 * r()), [x, z] = at(Math.cos(a) * d * 1.15, Math.sin(a) * d); CS.block(b, H, r, x, z, 0.75 + r() * 0.8, 1); } }
  if (due()) { yield 'shore'; pace.resume(); }
  // the drift along the storm line, and the palms whose roots the sea has bared
  let logs = 0, down = 0;
  for (let i = 0; i < pts.length; i += 4) {
    if (due()) { yield 'shore'; pace.resume(); }
    const x = pts[i], z = pts[i + 1], nx = pts[i + 2], nz = pts[i + 3], q = r(), q2 = r(); if (N(x * 0.05 + 9, z * 0.05) < 0 || q > (shp.local(x, z).v > 0 ? 0.6 : 0.25)) continue;
    let d = 0; for (let s = 1.5; s < 14; s += 0.5) if (H(x + nx * s, z + nz * s) > 1.35) { d = s; break; } if (!d) continue;
    const px = x + nx * d, pz = z + nz * d; if (!room.free(px, pz, 0.5)) continue;
    CS.sticks(b, H, r, px, pz, -nz, nx, 2 + ((r() * 3) | 0));
    if (q2 < 0.08 && logs < 5 && room.free(px, pz, 1.2)) { const lx = px - nx * 0.9, lz = pz - nz * 0.9; sc.addOn(H, 'driftwood', lx, lz, { dy: -0.05, ry: Math.atan2(nx, nz) + (r() - 0.5) * 0.4, s: 1.1 + r() * 0.6 }); logs++; }
  }
  for (const key of ['palm0', 'palm1', 'palm2', 'palm3']) { const l = sc.items.get(key) || []; for (let i = 0; i < l.length; i += 13) {
    if (due()) { yield 'shore'; pace.resume(); }
    const x = l[i], z = l[i + 2], y = H(x, z); if (y > 1.75) continue;
    const n = [0, 0]; S.inland(H, x, z, n, 1.6); if (H(x - n[0] * 9, z - n[1] * 9) > 0.5 || onMarkedWay(x, z, 1)) continue;
    CS.bareRoots(b, H, r, x, z, -n[0], -n[1], 0.85 + 0.3 * l[i + 4]);
    const fx = x - n[0] * 2 + n[1] * 5, fz = z - n[1] * 2 - n[0] * 5; if (down < 3 && r() < 0.45 && room.free(fx - n[0] * 2.5, fz - n[1] * 2.5, 2.6)) { CS.fallenPalm(b, H, r, fx, fz, -n[0], -n[1], 5 + r() * 2); down++; }
  } }
  yield* CS.deadFronds(K, r, 48, room);
}

function farLighthouse(x, y, z) {
  const b = new S.Builder(3);
  b.add(new THREE.CylinderGeometry(2.5, 3.2, 14, 8, 1, true).translate(0, 7, 0), S.mat(x, y, z), S.C('#e9e2d2'));
  b.add(new THREE.CylinderGeometry(2.6, 2.7, 1.6, 8, 1, true), S.mat(x, y + 9.8, z), S.C('#b5523f'));
  const m = new THREE.Mesh(b.geometry(), S.mats().solid2); m.name = 'far-lighthouse'; return m;
}

/** Far version only (A builds it once when the island comes into view): surf, palms and the lighthouse silhouette. */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I);
  const { lines } = yield* S.traceLines(shp.height, I, 360, 10);
  const [lx, lz] = shp.toWorld(CAYS[2].u + 12, CAYS[2].v - 6);
  // I-11/I-18: as many far palms as each cay carries near, in a clump on its crown (and no default far fur, whose 36 palms stood
  // round the rims where the near cays have none)
  const palms = CAYS.flatMap((c) => { const n = c.palms; return Array.from({ length: n }, (_, k) => {
    const a = k * 2.4, r = n > 1 ? 0.5 * Math.sqrt((k + 0.5) / n) : 0, [x, z] = shp.toBar(c.u + Math.cos(a) * r * c.a, c.v + Math.sin(a) * r * c.b);
    return { x, z, y: shp.height(x, z), s: 1.6 + 0.5 * ((k * 0.618) % 1) + (c.tall || 0) * (1 - r) }; }); });   // s: the near palms stand 8 to 16 m (farProps draws 6.5 m at 1)
  const site = { x: lx, z: lz, y: shp.height(lx, lz), cottage: { x: lx + 8.5, z: lz + 2 } }, fb = new S.Builder(4);
  for (const [g, col] of farKeeper(site)) fb.add(g, null, col);
  const cot = new THREE.Mesh(fb.geometry(), S.twinMaterial(S.mats().solid2, 'plain')); cot.name = 'far-keeper';
  const fp = S.farProps(palms, 'palm'); fp.userData.trees = palms.length;
  return addFarLand(yield* S.farIsland(I, shp, { lines, fur: false, extra: [fp, cot, ...(hooks.tower ? [] : [farLighthouse(lx, site.y, lz)])] }), I, shp.height, LAND);
}
