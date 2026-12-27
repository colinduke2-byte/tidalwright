// The Skerries (the cold north, regions/north/; Phase 13 task 1.2, reworked 22 Dec 2026): low bare rock islets round Kelp Sound, off
// Longfjord's mouth, on seabed.js's bank (6 to 20 m in the sound). The low skerries are whalebacks scoured by old ice: smooth and easy to
// walk on the side the ice came from (the wind's side here), plucked into broken steps in its lee, cut by joints the sea has opened into
// gullies, 1 to 9 m high: bare gneiss with weed and barnacles at the tide, a patchy black lichen band above it, orange lichen and gulls'
// white on their backs, still pools in the hollows, and erratic boulders. Each of the two bigger rocks has a landing: a cobble gully on the
// side toward the sound that shelves out of the water and climbs to the rock's back (shape plan `landings`). The largest islet is
// Puffin Stack (islands/plan.js skerryPlan: about 55 m high), a steep buttressed stack, its top parted by a cleft, with a turf cap where
// the puffins burrow and white-streaked cliffs for the guillemots (anchors.colony; task 2.3 brings the birds). Harbour seals haul out on
// flat ledges just above high water on the lee side of the lowest rocks (plan.js ledges; anchors.sealLedges).
//
// Who owns the ground (plan.js header): seabed.js owns the water. The shape returns null away from the rocks, so Kelp Sound and the
// channels between the rocks keep the seabed's depths; round each rock it is the higher of the rock and the seabed, eased back onto
// the seabed before it stops.
//
// The islands/ contract: shape(I), build(I, ctx) (a generator), buildFar(I, ctx), and warm() (the stack's cliff faces share
// Longfjord's gneiss strata material). Global kits only and the package's seabed: no home-bound module.
import * as THREE from 'three';
import { TAU, N, sm, mix, mulberry } from '../../../islands/common.js';
import { SURF_RING } from '../../../foamtex.js';
import * as S from '../../../shore.js';
import { makeGroundPainter } from '../../../ground-paint.js';
import { cliffFaces, strataMaterial } from '../../../cliff-kit.js';
import { seabed } from '../seabed.js';
import { skerryPlan, GNEISS } from './plan.js';
import { splitShores } from './fjordland.js';
import { shiftOf } from '../../../places.js';

// The strewn rocks without their flat base: it is laid in the ground (Scatter.addOn) and never seen, and is a fifth of their triangles.
const BEDDED = ['rockA', 'rockB', 'rockC', 'slab'];
/** A copy of an unindexed geometry with only the triangles keep(y of the three corners) lets through. */
function trim(g, keep) {
  const p = g.attributes.position, on = []; for (let i = 0; i < p.count; i += 3) if (keep(p.getY(i), p.getY(i + 1), p.getY(i + 2))) on.push(i, i + 1, i + 2);
  const o = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) { const d = new a.array.constructor(on.length * a.itemSize); on.forEach((k, i) => { for (let c = 0; c < a.itemSize; c++) d[i * a.itemSize + c] = a.array[k * a.itemSize + c]; }); o.setAttribute(n, new THREE.BufferAttribute(d, a.itemSize, a.normalized)); }
  return o;
}
for (const k of BEDDED) S.addProp(k + 'Bed', () => { const g = S.libGeo(k).geo, p = g.attributes.position; let y0 = Infinity; for (let i = 0; i < p.count; i++) y0 = Math.min(y0, p.getY(i)); return trim(g, (a, b, c) => Math.max(a, b, c) > y0 + 0.03); }, 'rock', true, null, 'rock');
const { x: OX, z: OZ } = shiftOf('north-skerries');   // the ground's noise is read in the metres the island was made in

/** The stack's cliff faces share Longfjord's gneiss strata material (one program for the region). */
export function warm() { return [strataMaterial(GNEISS.bands.map(S.C), S.C(GNEISS.foot))]; }

const smax = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (a - b) / k)); return b + (a - b) * h + k * h * (1 - h); };
const TALUS = 3;   // the skirt of rock at Puffin Stack's foot stands this high against the wall, m (too steep to walk up: I-12)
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
    // the ice's work, rock by rock (22 Dec 2026): the beds' thickness where the lee was plucked, and the joints the sea has opened into
    // gullies (offsets and widths in m, along a line at angle a to the grain); on the higher rocks one gully is a landing: a cobble floor
    // that shelves out of the water on the side toward the sound, a boat's length wide, and climbs to the rock's back
    q.gs = Math.sin(W + q.turn); q.gc = Math.cos(W + q.turn); q.bed = Math.min(q.top * 0.36, mix(1.4, 2.2, r())); q.ox = r() * 50;
    q.joints = [];
    const n = q.seals ? 1 : 2;
    for (let k = 0; k < n; k++) { const a = Math.PI / 2 + mix(-0.45, 0.45, r()) + (k === 1 ? mix(0.7, 1.3, r()) : 0), c = q.seals ? -0.55 : k ? mix(-0.3, 0.3, r()) : mix(-0.7, 0.4, r()); q.joints.push({ s: Math.sin(a), c: Math.cos(a), off: c * q.rad, w: mix(1.3, 2.8, r()), y: mix(-1.2, 0.4, r()) }); }
    q.landing = null;
    if (q.top > 5 && q.rad > 40) {
      // seen from the rock's middle: across the grain, on the sound's side, a little to the smooth (weather) end where the back is easy to walk
      const side = Math.sign((I.x - q.x) * q.gc - (I.z - q.z) * q.gs) || 1, th = Math.atan2(q.gc * side + q.gs * 0.32, -q.gs * side + q.gc * 0.32);
      q.landing = { s: Math.sin(th), c: Math.cos(th), R: q.rad * q.w * 0.97, th, w: 3.4 };
    }
  }
  // Puffin Stack (I-09, I-12): its top tilts down away from the sea with a deep cleft parts it in two, and a needle stands off its seaward foot
  const st = islets[0], out = Math.atan2(st.x - I.x, st.z - I.z);
  st.tilt = { x: Math.sin(out), z: Math.cos(out) };
  st.needle = { x: st.x + Math.sin(out + 0.9) * st.rad * 1.22, z: st.z + Math.cos(out + 0.9) * st.rad * 1.22, r: 5.5, top: 19 };
  const byId = Object.fromEntries(islets.map((q) => [q.id, q]));
  const reefs = (P.reefs || []).map((R) => ({ ...R, A: byId[R.a], B: byId[R.b] })).filter((R) => R.A && R.B);
  return { ...P, islets, reefs, stack: st, landings: islets.filter((q) => q.landing), ledges: islets.filter((q) => q.ledge).map((q) => ({ ...q.ledge, islet: q.id })), W, gs, gc, lee, sd: (I.seed || 1) * 0.71 };
}

export function shape(I) {
  const P = skerries(I);
  /** One rock's height at (x, z): a whaleback, or the stack. */
  function islet(q, x, z) {
    const dx = x - q.x, dz = z - q.z;
    if (q.stack) {
      const th = Math.atan2(dx, dz), sn = Math.sin(th), cn = Math.cos(th), R = q.rad * 0.775 * (1 + 0.14 * N(sn * 2.2 + 4, cn * 2.2) + 0.06 * N(sn * 6, cn * 6 - 2) + 0.015 * N(sn * 15, cn * 15)), d = Math.hypot(dx, dz) / R;
      let h;
      if (d < 1) {
        // the wall rises from the waterline at once (I-12: no ground to walk up behind the cliff faces), rounding over at the top. The
        // birds' crowd (birds.js colonyCrowd) sets its limits: its shelves follow the wall in 2.6 m steps, so the outline may not fall back
        // by more than 3 m in one (the buttresses' depth); a bird on the lowest shelf stands over rock (the talus at the foot); and the
        // puffins on the rim show from a boat on their own side (the top's tilt)
        const f = Math.min(1, (1 - d) / 0.38), g = 1 - f, wall = 1 - Math.pow(g, 2.2);
        const along = (dx * q.tilt.x + dz * q.tilt.z) / R, lean = 4 * along - 1;   // the top: high over the sea, lower to landward
        h = TALUS * g * g + (q.top + lean) * wall + 1.5 * N((x - OX) * 0.15, (z - OZ) * 0.15) * sm(1, 0.7, d);
        if (d < 0.95) {
          // the crown (22 Dec 2026): two horns of rock and turf, one to seaward and one toward the sound, and a notch right across the top between them that
          // shows the sky from the sea. They stand just inland of the rim, and the notch stops above the highest shelves, so the birds keep their wall
          const u = (dx * q.tilt.z - dz * q.tilt.x) / R - 0.1 + 0.15 * along, cr = 0.9 * N((x - OX) * 0.12 + 9, (z - OZ) * 0.12) + 0.5 * N((x - OX) * 0.3, (z - OZ) * 0.3);
          const horn = (u0, a0, ru, ra, t) => t * Math.max(0, 1 - Math.sqrt(((u - u0) / ru) ** 2 + ((along - a0) / ra) ** 2) * (1 + 0.16 * cr));
          h += (Math.max(horn(0.4, 0.26, 0.34, 0.6, 9), horn(-0.42, -0.26, 0.36, 0.6, 11)) + 1.2 * cr * sm(0.6, 0.3, d)) * sm(0.85, 0.62, d);
          h = Math.min(h, q.top - 5.6 + 44 * Math.max(0, Math.abs(u + 0.02 * cr) - 0.05));
        }
      } else h = Math.max(TALUS - (d - 1) * R * 1.5, 0.45 - (d - 1) * R * 0.55) + (1.2 * N((x - OX) * 0.1, (z - OZ) * 0.1) - 0.4) * sm(1, 1.12, d);   // the skirt round its foot, then a low apron of boulders
      const nd = q.needle, e = Math.hypot(x - nd.x, z - nd.z) / nd.r;   // the needle: a sheer pillar off the seaward foot
      if (e < 1.6) h = Math.max(h, e < 1 ? nd.top * Math.sqrt(1 - e * e * e) + 0.8 * N((x - OX) * 0.4, (z - OZ) * 0.4) : -(e - 1) * nd.r * 2);
      return h;
    }
    const gs = q.gs, gc = q.gc;
    const al = -(dx * gs + dz * gc), ac = dx * gc - dz * gs;   // along the grain (> 0: the lee, down-ice) and across it
    const ra = q.rad * (al > 0 ? 0.78 : 1.22), n1 = N(dx / q.rad * 1.9 + q.ox, dz / q.rad * 1.9), d0 = Math.sqrt((al / ra) ** 2 + (ac / (q.rad * q.w)) ** 2);
    if (d0 > 1.5) return -(d0 - 1) * Math.min(ra, q.rad * q.w) * 0.5;
    const d = d0 * (1 + 0.19 * n1 + 0.08 * N(dx * 0.1 + q.ox, dz * 0.1));   // the outline: broad lobes and small bites, no drawn oval
    let h;
    if (d < 1) {
      h = q.top * Math.pow(1 - d * d, al > 0 ? 0.62 : 0.8);
      if (q.dip) {   // dipping beds: the scarp side lower, the back a long gentle slope
        const k = ac / (q.rad * q.w) * Math.sign(q.dip), a = Math.abs(q.dip);
        h *= k > 0 ? 1 - a * k : 1 + a * k * 0.15;
      }
      if (q.hump) { const hx = dx - Math.sin(P.W + q.turn + q.hump.a) * q.rad * 0.45, hz = dz - Math.cos(P.W + q.turn + q.hump.a) * q.rad * 0.45; h = Math.max(h, q.top * q.hump.t * Math.max(0, 1 - (hx * hx + hz * hz) / (q.rad * q.rad * 0.12)) * sm(1, 0.7, d)); }
      const lee = sm(0.12, 0.26, al / q.rad + 0.07 * n1);
      if (lee > 0 && !q.seals) {   // the plucked lee: blocks lifted out along the joints, so it goes down in broken steps
        const bi = Math.floor((al + 0.35 * ac) / 6.5), bj = Math.floor((ac - 0.2 * al) / 8), o = (((bi * 73856093) ^ (bj * 19349663)) >>> 0) % 89 / 89 * 0.8, v = h / q.bed + o, f = Math.floor(v);
        h = mix(h, Math.max(0.15, (f - o + sm(0.5, 1, v - f)) * q.bed), lee * 0.92);
      }
      h += (0.3 * n1 + 0.2 * N((x - OX) * 0.5, (z - OZ) * 0.5)) * (1 - 0.6 * lee);
    } else h = -(d - 1) * Math.min(ra, q.rad * q.w) * 0.5 + 0.3 * n1;
    for (let k = 0; k < q.joints.length; k++) {   // the joints: narrow gullies the sea runs up
      const J = q.joints[k], e = Math.abs(al * J.s + ac * J.c - J.off - 2.5 * n1), w = J.w; if (e > w * 2.2 || h < J.y) continue;
      h = mix(h, Math.max(J.y, h - 3.2), sm(w * 2.2, w * 0.7, e) * sm(0.4, 0.85, d));
    }
    if (q.landing) {
      const L = q.landing, a = dx * L.s + dz * L.c, b = dx * L.c - dz * L.s + 1.6 * Math.sin(a * 0.12);
      if (a > 2 && b < 9 && b > -9) { const fl = 0.17 * (L.R - a) - 0.25 + 0.12 * N((x - OX) * 0.4, (z - OZ) * 0.4), e = Math.abs(b); if (h > fl || a > L.R - 6) h = mix(h, Math.min(Math.max(h, fl - 0.2), fl), sm(L.w + 4.5, L.w, e) * sm(L.R + 22, L.R + 10, a) * sm(2, 12, a)); }
    }
    return h;
  }
  // how far out on a seal ledge (its outline wanders, a joint here and a corner there), and its beds: 0.3 m each, dipping a little to the water
  const ledgeE = (L, x, z) => Math.hypot(x - L.x, z - L.z) + 3.4 * N((x - OX) * 0.11 + 9, (z - OZ) * 0.11) + 1.3 * N((x - OX) * 0.33, (z - OZ) * 0.33 + 5);
  const bedOf = (L, x, z) => { const a = (x - L.x) * Math.sin(L.heading) + (z - L.z) * Math.cos(L.heading), b = (x - L.x) * Math.cos(L.heading) - (z - L.z) * Math.sin(L.heading); return (1.2 - 0.062 * a + 0.34 * N(a * 0.07 + (L.x - OX) * 0.01, b * 0.09) + 0.1 * N(a * 0.25, b * 0.12 + 3)) / 0.3; };
  const ledgeY = (L, x, z) => { const t = bedOf(L, x, z), k = Math.floor(t), f = t - k, y = 0.3 * (k + 0.22 * f + 0.78 * sm(0.66, 0.98, f)); return mix(0.68 + 0.12 * (y - 1.2), y, sm(9.5, 15, Math.hypot(x - L.x, z - L.z))) + 0.02 * N((x - OX) * 0.5, (z - OZ) * 0.5); };   // (the middle, where the seals lie, all but level)
  function height(x, z) {
    let h = null, sb = null, dnMin = 1e9;
    for (const q of P.islets) {
      const R = q.rad * REACH;
      const qx = x - q.x, qz = z - q.z; if (qx > R || qx < -R || qz > R || qz < -R) continue;
      const dn = Math.sqrt(qx * qx + qz * qz) / q.rad; if (dn > REACH) continue;
      if (sb === null) sb = seabed(x, z);
      let v = smax(sb, islet(q, x, z), 2);
      if (q.ledge) {   // the seal ledge: worn beds of the rock, all but level where the seals lie, with low steps up behind (dry at any tide) and down to the water
        const L = q.ledge, e = ledgeE(L, x, z);
        if (e < L.r + 9) {   // (to seaward it runs on under the water as a worn apron: a wall there cut the waterline into square steps, a ground cell each)
          const sea = sm(-0.4, 0.2, ((x - L.x) * Math.sin(L.heading) + (z - L.z) * Math.cos(L.heading)) / (Math.hypot(x - L.x, z - L.z) + 0.01));
          v = mix(v, ledgeY(L, x, z) - 0.17 * sea * Math.max(0, e - L.r + 2), sm(L.r + 9, L.r + 3 * sea, e));
        }
      }
      v = mix(v, sb, sm(2.0, REACH - 0.05, dn));
      h = h === null ? v : Math.max(h, v);
      if (dn < dnMin) dnMin = dn;
    }
    if (h !== null && P.reefs.length) {   // the awash reefs that tie a rock to its cluster (always under the water at mid tide)
      for (const R of P.reefs) {
        const ax = R.A.x, az = R.A.z, bx = R.B.x - ax, bz = R.B.z - az, l2 = bx * bx + bz * bz, t = ((x - ax) * bx + (z - az) * bz) / l2;
        if (t < 0 || t > 1) continue;
        const e = Math.abs((x - ax) * bz - (z - az) * bx) / Math.sqrt(l2), w = R.w * (1 + 0.35 * N((x - OX) * 0.04 + 2, (z - OZ) * 0.04));
        if (e > w) continue;
        const top = Math.min(-0.15, -0.5 + 0.35 * N((x - OX) * 0.09, (z - OZ) * 0.09) + 0.15 * N((x - OX) * 0.3, (z - OZ) * 0.3));
        h = Math.max(h, mix(h, top, sm(w, w * 0.45, e) * (1 - sm(2.0, REACH - 0.05, dnMin))));
      }
    }
    return h;
  }
  const base = makeGroundPainter({ at: { x: OX, z: OZ }, sand: '#88857d', sandHi: '#9b9890', wet: '#4a4a46', shallow: '#5f645b', reef: '#545a50', deep: '#3f403d',
    rock: '#857c75', rockDark: '#625b56', grass: '#5f7449', grassDark: '#4a5c3b', grassLight: '#7c8a5a', soil: '#6a665c', dry: '#857f6c', wrack: '#3c3a2c',
    beach: 3, beachMax: 1.2, rockSlope: 0.92 });
  const K = { lichenBlack: S.C('#2b2a29'), lichenOrange: S.C('#c48a3c'), barnacle: S.C('#a9a59a'), granite: S.C('#7c7f80'), granite2: S.C('#929594'), guano: S.C('#ecebe4'), turf: S.C('#5f8446'), weed: S.C('#2d3020'), weed2: S.C('#474a2c'), worn: S.C('#a3a6a6'), damp: S.C('#565b5e'), cobble: S.C('#6b6a68'), cobble2: S.C('#8d8b86') };
  const tc = new THREE.Color(), st = P.stack;
  function color(x, z, h, ny, out) {
    base(x, z, h, ny, out);
    const nw = N((x - OX) * 0.3, (z - OZ) * 0.3);
    if (h < 0.3 && h > -2.2) out.lerp(tc.copy(K.weed).lerp(K.weed2, 0.5 + 0.5 * nw), sm(-2.2, -1.1, h) * sm(0.3, -0.05, h) * (0.6 + 0.4 * nw));   // the weed below the barnacles
    if (h < -0.3) return out;
    const n1 = N((x - OX) * 0.09 + h * 0.2, (z - OZ) * 0.09 - h * 0.15), n2 = N((x - OX) * 0.35, (z - OZ) * 0.35 + h * 0.3), ds = Math.hypot(x - st.x, z - st.z);
    const bare = sm(0.97, 0.82, ny) + sm(5, 2.6, h) + sm(0.15, -0.35, N((x - OX) * 0.045 + 7, (z - OZ) * 0.045 - h * 0.1));   // bare rock but for caps of turf on the higher flat tops
    out.lerp(tc.copy(K.granite).lerp(K.granite2, 0.5 + 0.5 * n1), Math.min(1, bare) * 0.85);
    out.lerp(K.barnacle, (1 - sm(0.1, 0.6, Math.abs(h - 0.25))) * 0.5);                           // the barnacles at the tide
    out.lerp(K.lichenBlack, sm(0.35, 0.8, h) * sm(2.6 + 0.6 * n1, 1.6 + 0.4 * n1, h) * (0.5 + 0.35 * nw + 0.25 * n2));               // the black lichen band above it
    out.lerp(K.lichenOrange, sm(2.2, 3.5, h) * sm(0.35, 0.75, n2) * sm(0.35, 0.7, ny) * 0.55);                        // orange lichen on the backs
    for (const q of P.landings) {   // the landings' floors: grey cobbles
      const dx = x - q.x, dz = z - q.z, L = q.landing, a = dx * L.s + dz * L.c; if (a < L.R - 26 || a > L.R + 14) continue;
      const b = Math.abs(dx * L.c - dz * L.s + 1.6 * Math.sin(a * 0.12));
      if (b < 7) out.lerp(tc.copy(K.cobble).lerp(K.cobble2, 0.5 + 0.5 * nw), sm(6, 3.6, b + 0.5 * nw) * sm(L.R - 25, L.R - 18, a) * 0.85);
    }
    for (const L of P.ledges) {   // the seals' beds: rock worn pale and smooth where they lie, each bed its own grey, dark and damp in the joints and toward the water
      const e = ledgeE(L, x, z); if (e > L.r + 5 || h < 0.1) continue; const t = bedOf(L, x, z), f = t - Math.floor(t), own = 0.5 + 0.5 * Math.sin(Math.floor(t) * 2.7 + L.x - OX);
      out.lerp(tc.copy(K.granite).lerp(K.worn, 0.25 + 0.5 * own + 0.35 * n1), sm(L.r + 5, L.r - 1, e) * 0.94);
      out.lerp(K.damp, sm(L.r + 5, L.r, e) * Math.min(1, sm(0.6, 0.75, f) * 0.6 + sm(0.58, 0.3, h) * 0.5 + 0.35 * sm(0.3, 0.6, n2)));
      out.lerp(K.guano, 0.3 * sm(0.42, 0.7, N((x - OX) * 0.17 + 2, (z - OZ) * 0.17)) * sm(0.6, 0.75, h) * sm(L.r + 2, L.r - 3, e));
    }
    if (h > 2 && h < 9.5 && ds > st.rad * 1.2) out.lerp(K.guano, 0.55 * sm(0.45, 0.75, N((x - OX) * 0.13 + 4, (z - OZ) * 0.13)) * sm(2, 3.5, h));   // where the gulls stand
    if (ds < st.rad * 1.1) {   // Puffin Stack: white-streaked ledges, the turf cap
      out.lerp(K.guano, sm(8, 18, h) * sm(0.8, 0.45, ny) * sm(0.2, 0.7, N((x - OX) * 0.4, (z - OZ) * 0.4) + 0.15) * 0.6);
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
  // the landings: the cobble gullies (plan: skerries() landing); pad (a boulder's own radius and a walker's) keeps the ways clear, past both their ends too
  const onLanding = (x, z, pad = 0) => P.landings.some((q) => { const L = q.landing, a = (x - q.x) * L.s + (z - q.z) * L.c, b = Math.abs((x - q.x) * L.c - (z - q.z) * L.s + 1.6 * Math.sin(a * 0.12)); return a > -pad && a < L.R + 14 + pad && b < L.w + pad; });
  const sw = yield* S.swashMesh(lines, H, { pace, ds: 2.5, skip: (x, z) => P.ledges.some((L) => Math.hypot(x - L.x, z - L.z) < L.r + 8) }); if (sw) K.group.add(sw);   // (none on the seal ledges: on worn rock a ribbon of wash wandered over the dry steps)
  const near = (L, q) => { for (let i = 0; i < L.pts.length; i += 2) if (Math.hypot(L.pts[i] - q.x, L.pts[i + 1] - q.z) > (q.rad ?? q.r) * 1.6) return false; return L.closed; };
  const ring = SURF_RING.make?.(lines.filter((L) => near(L, P.stack) || near(L, P.stack.needle)), H); if (ring) K.group.add(ring);   // surge round Puffin Stack and its needle, which stand straight up out of the swell
  yield 'swash';
  // Puffin Stack's cliffs, in the gneiss beds
  // (from the top of the talus: traced lower, the gentle fallen rock would end the climb before the wall starts)
  // (in three pieces: cliffFaces merges and smooths its whole mesh in one step)
  const st = P.stack, { lines: stl } = yield* S.traceLines(H, st, st.rad * 1.3, 2, pace, TALUS + 0.4);
  for (const piece of splitShores(null, stl, 160)) {
    const faces = yield* cliffFaces([piece], H, { pace, bands: GNEISS.bands, foot: GNEISS.foot, lip: '#6a6f66', minTop: 6, steep: 0.6, maxRun: 30, maxTop: st.top + 6, ds: 2.6, rows: 10, jag: 1.1, ledge: 0.6, minRun: 4, gap: 2, taper: 3, seed: 41 });
    if (faces) {   // the birds' white: streaks down from the ledges, thick under the top, none near the water
      const p = faces.geometry.attributes.position.array, c = faces.geometry.attributes.color.array, W3 = S.C('#ecebe4');
      for (let i = 0; i < p.length; i += 3) {
        const a = Math.atan2(p[i] - st.x, p[i + 2] - st.z), y = p[i + 1], k = 0.85 * sm(7, 20, y) * sm(0.05, 0.4, N(Math.sin(a) * 9 + 3, Math.cos(a) * 9) + 0.35 * N(Math.sin(a) * 21, Math.cos(a) * 21 + y * 0.06));
        c[i] += (W3.r - c[i]) * k; c[i + 1] += (W3.g - c[i + 1]) * k; c[i + 2] += (W3.b - c[i + 2]) * k;
        if (!(i % 900) && pace.due()) { yield; pace.resume(); }
      }
      faces.name = 'north-stack-faces'; K.group.add(faces); }
    yield 'stack';
  }
  // bare rock shores: boulders and slabs and weed (no tide pools: the kit's pools hold warm-water anemones); nothing on the seal ledges
  yield* S.dressShore(sc, lines, { at: [OX, OZ], pace, rng, H, obstacles, anchors: K.anchors, rocks: 1, rockK: 0.32, rockBias: 0.4, rockSize: 1.1, rockKit: ['rockA', 'rockB', 'rockC', 'graniteA', 'rockB', 'rockC'],
    rockCols: ['#7c7f80', '#6f7273', '#8a8c8b', '#646768'], rockSink: 0.3, wrack: 0.5, pools: 0, seed: 43, skip: (x, z) => onLedge(x, z, 6) || onLanding(x, z, 2) });
  yield 'shore';
  // Small loose stone goes into the merged props mesh, not the 80-triangle rock keys: cobbles (20 triangles, worn round) and plucked
  // blocks (12, square to the joints, tipped where they fell)
  const cob = [0, 1, 2].map((k) => { const g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = 1 + 0.24 * Math.sin(x * 5.1 + k * 2 + z * 3.7) * Math.cos(y * 4.3 + k); p.setXYZ(i, x * d, y * d * 0.72, z * d); } return g; });
  // the same stones without the faces that lie in the ground
  const cobTop = cob.map((g) => trim(g, (a, b, c) => a + b + c > -0.6));
  const cobble = (x, z, s, c) => { const y = H(x, z); if (y != null) K.builder.add(cobTop[(rng() * 3) | 0], S.mat(x, y + s * 0.12, z, (rng() - 0.5) * 0.4, rng() * TAU, (rng() - 0.5) * 0.4, s, s, s * (0.75 + rng() * 0.3)), c, { jitter: 0.12 }); };
  const greys = ['#7c7f80', '#6f7273', '#8a8c8b', '#646768'].map(S.C), grey = () => greys[(rng() * 4) | 0].clone().multiplyScalar(0.9 + rng() * 0.2);
  for (const q of P.landings) {   // each landing: cobbles along its walls, an old mooring post and ring stone, flat stones up to the back
    const L = q.landing, at = (a, b) => { const k = b - 1.6 * Math.sin(a * 0.12); return [q.x + L.s * a + L.c * k, q.z + L.c * a - L.s * k]; };
    for (let i = 0; i < 26; i++) { const sd = rng() < 0.5 ? -1 : 1, [x, z] = at(L.R + 6 - rng() * 26, sd * (2.4 + rng() * 2.6)); if (H(x, z) < -0.9) continue; cobble(x, z, 0.18 + rng() * 0.3, grey()); if (i % 6 === 9) sc.add('pebbles', x, H(x, z), z, { ry: rng() * TAU, s: 1 + rng(), c: grey() }); }
    let last = -9;
    for (let a = L.R - 5; a > 4; a -= 0.8) { const [x, z] = at(a, 0), y = H(x, z); if (y < 0.7 || Math.abs(y - last) < 0.26) continue; last = y; S.box(K.builder, x, y - 0.03, z, 1.3 + rng() * 0.35, 0.16, 0.6, grey().multiplyScalar(1.15), L.th + (rng() - 0.5) * 0.3); }
    const [px, pz] = at(L.R - 9, 4.4), py = H(px, pz);
    S.cyl(K.builder, px, py - 0.4, pz, 0.13, 1.5, S.C('#5d5348'), 0.05, -0.07); S.cyl(K.builder, px, py + 0.72, pz, 0.17, 0.1, S.C('#3a3532'), 0.05, -0.07); obstacles.push({ x: px, z: pz, r: 0.2 });
    yield 'landing';
  }
  // the seal ledges' edges: slabs prised off along the beds, cobbles in the steps and blocks round the back; the middle and the way down to the water are left clear
  for (const L of P.ledges) {
    const q = P.islets.find((o) => o.id === L.islet);
    for (let i = 0; i < 150; i++) {
      const a = L.heading + Math.PI + (rng() - 0.5) * 4.4, d = L.r * (0.72 + rng() * 0.75), x = L.x + Math.sin(a) * d, z = L.z + Math.cos(a) * d, h = H(x, z); if (h == null || h < 0.2 || h > 3.2) continue;
      const out = d > L.r * 1.02, s = 0.16 + rng() * rng() * 0.5, turn = L.heading + (rng() - 0.5) * 0.5;
      if (!out || i % 3) { cobble(x, z, s * (out ? 1 : 0.6), grey()); continue; }
      const w = 0.5 + rng() * 0.8; S.box(K.builder, x, h + w * 0.1, z, w * 1.5, w * (0.28 + rng() * 0.3), w, grey(), turn, (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3, { jitter: 0.12 }); obstacles.push({ x, z, r: w * 0.75 });
    }
    for (let i = 0, n = 0; i < 40 && n < 6; i++) { const a = L.heading + Math.PI + (rng() - 0.5) * 3.6, d = L.r * (1.12 + rng() * 0.45), x = L.x + Math.sin(a) * d, z = L.z + Math.cos(a) * d, s = 0.9 + rng() * 1.3, h = H(x, z); if (h == null || h < 0.3 || Math.hypot(x - q.x, z - q.z) > q.rad * 1.15) continue; if (sc.addOn(H, rng() < 0.5 ? 'rockB' : 'graniteA', x, z, { ry: rng() * TAU, s, sy: 0.75, sink: 0.25, c: grey() }) == null) continue; obstacles.push({ x, z, r: s * 0.95 }); n++; }
    yield 'ledge';
  }
  // tide pools: still water in the hollows of the low rock, where a level place lies between the tides (looks only: the kit's own pools
  // hold warm-water anemones)
  for (const q of P.islets) if (!q.stack) for (let i = 0, n = 0; i < 260 && n < 4; i++) {
    const a = rng() * TAU, d = q.rad * (0.45 + rng() * 0.75), x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d, r = 0.8 + rng() * 1.1, y = H(x, z);
    if (!(y > 0.35 && y < 1.7) || onLedge(x, z, 5) || onLanding(x, z, 3)) continue;
    let lo = y, hi = y; for (let k = 0; k < 8; k++) { const h = H(x + Math.sin(k * 0.785) * r, z + Math.cos(k * 0.785) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); } if (hi - lo > 0.32) continue;
    sc.add('pool', x, (lo + hi) / 2 + 0.05, z, { s: r, sx: 1.25, sz: 0.85, ry: rng() * TAU }); n++;
    for (let k = 0; k < 6; k++) { const t = rng() * TAU; cobble(x + Math.sin(t) * r * 1.15, z + Math.cos(t) * r * 1.15, 0.24 + rng() * 0.32, grey()); }
    if (pace.due()) { yield; pace.resume(); }
  }
  // erratics: one or two big boulders the ice left on the backs, and the blocks it plucked, fallen at the lee's foot
  for (const q of P.islets) if (!q.stack && !q.seals) {
    for (let i = 0, n = 0; i < 40 && n < 2; i++) { const a = rng() * TAU, d = rng() * q.rad * 0.5, x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d, s = 1.3 + rng() * 1.5; if (H(x, z) < q.top * 0.55 || S.slopeAt(H, x, z) > 0.3 || onLanding(x, z, s + 1)) continue; if (sc.addOn(H, 'graniteA', x, z, { ry: rng() * TAU, s, sy: 0.8 + rng() * 0.25, sink: 0.14, c: S.C('#d6d2ca').multiplyScalar(0.85 + rng() * 0.15) }) == null) continue; obstacles.push({ x, z, r: s * 0.95 }); n++; }
    for (let i = 0; i < 16; i++) { const ac = (rng() - 0.5) * q.rad * q.w * 1.5, al = q.rad * (0.5 + rng() * 0.34), x = q.x - q.gs * al + q.gc * ac, z = q.z - q.gc * al - q.gs * ac, h = H(x, z), s = 0.5 + Math.pow(rng(), 1.6) * 1.7; if (h < -1.5 || h > 2.5 || onLanding(x, z, s + 1)) continue;
      if (s < 1.05) { S.box(K.builder, x, h + s * 0.22, z, s * (1.3 + rng() * 0.5), s * (0.7 + rng() * 0.4), s * (0.9 + rng() * 0.4), grey(), Math.atan2(q.gs, q.gc) + (rng() - 0.5) * 0.8, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.4, { jitter: 0.14 }); if (s > 0.65 && h > -1) obstacles.push({ x, z, r: s }); continue; }
      if (sc.addOn(H, rng() < 0.5 ? 'rockC' : 'slab', x, z, { ry: Math.atan2(q.gs, q.gc) + (rng() - 0.5) * 0.8, s, sx: 1.2, sy: 0.9, sink: 0.25, c: grey() }) != null && s > 0.65 && h > -1) obstacles.push({ x, z, r: s }); }
  }
  // Puffin Stack's foot: blocks fallen from the wall, thick under both ends of the notch, a few elsewhere
  const nz = Math.atan2(st.tilt.x, st.tilt.z);
  for (let i = 0; i < 54; i++) {
    const a = i < 34 ? nz + (i % 2 ? Math.PI : 0) + (rng() - 0.5) * (rng() - 0.5) * 1.8 : rng() * TAU, s = 0.7 + Math.pow(rng(), 1.8) * 2.3; let d = st.rad; while (d > 30 && H(st.x + Math.sin(a) * d, st.z + Math.cos(a) * d) < 1.4) d -= 0.5;
    const o = d + 0.5 + rng() * 5, x = st.x + Math.sin(a) * o, z = st.z + Math.cos(a) * o, h = H(x, z); if (h < -1.6 || h > 2.6) continue;
    S.box(K.builder, x, h + s * 0.25, z, s * (1.2 + rng() * 0.5), s * (0.8 + rng() * 0.4), s * (0.9 + rng() * 0.4), grey(), a + (rng() - 0.5), (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.6, { jitter: 0.14 }); if (h > 0.2) obstacles.push({ x, z, r: s * 0.7 });
  }
  yield 'rocks';
  // turf and thrift on the larger backs, the stack's cap of tussock (the burrows), white-stained stones on its ledges
  let cushion = 'thrift'; try { S.libGeo(cushion); } catch { cushion = 'heath'; }   // (flora-cold.js registers it; a page without the plants has only the shore's own)
  for (const q of P.islets) {
    const ext = q.rad * 1.1, box = { x0: q.x - ext, x1: q.x + ext, z0: q.z - ext, z1: q.z + ext };
    if (q.stack) {
      yield* S.scatterLand(sc, rng, box, 90, 1800, H, (x, z, h) => (h < q.top - 13 || S.slopeAt(H, x, z) > 0.7 ? null : { key: 'tussock', ry: rng() * TAU, s: 0.7 + rng() * 0.5 }), pace, { clump: 0.3 });
      yield* S.scatterLand(sc, rng, box, 50, 1800, H, (x, z, h) => (h < 12 || h > q.top - 12 ? null : { key: 'rockB', ry: rng() * TAU, s: 0.25 + rng() * 0.35, sy: 0.6, c: S.C(rng() < 0.6 ? '#ecebe4' : '#d6d3ca') }), pace);
    } else if (q.top > 3.5) {   // thrift cushions and a little grass on the turf caps, lichen-crusted boulders on the bare backs
      yield* S.scatterLand(sc, rng, box, Math.round(q.rad * 0.5), 800, H, (x, z, h) => (h < 3.6 || S.slopeAt(H, x, z) > 0.35 || onLedge(x, z) ? null : { key: rng() < 0.45 ? 'tussock' : cushion, ry: rng() * TAU, s: 0.6 + rng() * 0.5 }), pace, { clump: 0.4 });
      yield* S.scatterLand(sc, rng, box, Math.round(q.rad * 0.12), 600, H, (x, z, h) => (h < 1.6 || onLedge(x, z, 6) || onLanding(x, z, 1.5) ? null : { key: rng() < 0.8 ? 'rockB' : 'graniteA', ry: rng() * TAU, s: 0.35 + rng() * 0.5, sy: 0.7, c: S.C(rng() < 0.5 ? '#6f7273' : '#7c7466') }), pace);
    }
    yield 'backs';
  }
  // the backs underfoot: thin beds of the rock breaking out along the grain, each a flat plate with a sharp lee edge, split by frost, with chips
  // lying off it. They lie in the ground's own slope and stand at most a hand high, so nobody trips; in the merged props mesh
  { const r = mulberry(((I.seed || 1) * 389 + 7) | 0), r2 = mulberry(((I.seed || 1) * 397 + 11) | 0), tc = new THREE.Color(), tone = ['#7a7770', '#6c6d6b', '#837f76', '#666866'].map(S.C), lich = S.C('#b78a48'), crust = S.C('#a9ab98'), moss = S.C('#6c7a4c');
    const plate = (x, z, l, w, ry, up, c) => {
      const cs = Math.cos(ry), sn = Math.sin(ry), n = 6, top = [], foot = [], e = 0.7, gx = (H(x + e, z) - H(x - e, z)) / (2 * e), gz = (H(x, z + e) - H(x, z - e)) / (2 * e), y0 = H(x, z), p = [];
      for (let i = 0; i < n; i++) { const a = -(i + 0.5 + (r() - 0.5) * 0.7) / n * TAU, k = 0.85 + r() * 0.25, u = Math.cos(a) * l * k, v = Math.sin(a) * w * k, px = x + cs * u + sn * v, pz = z - sn * u + cs * v, y = y0 + gx * (px - x) + gz * (pz - z); top.push([px + (x - px) * 0.05, Math.min(y + up, H(px, pz) + 0.17), pz + (z - pz) * 0.05]); foot.push([px, Math.min(y, H(px, pz)) - 0.12, pz]); }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; p.push(...foot[i], ...foot[j], ...top[j], ...foot[i], ...top[j], ...top[i]); } // the top: a worn rim and a middle a little lower, so the light and the lichen break it up (it was one flat grey sheet)
      const mid = top.map((t) => { const k = 0.4 + r2() * 0.36; return [x + (t[0] - x) * k, 0, z + (t[2] - z) * k]; }); for (const m of mid) m[1] = y0 + gx * (m[0] - x) + gz * (m[2] - z) + up * (0.45 + r2() * 0.75);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; p.push(...top[i], ...top[j], ...mid[j], ...top[i], ...mid[j], ...mid[i]); } for (let i = 1; i < n - 1; i++) p.push(...mid[0], ...mid[i], ...mid[i + 1]);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const hi = c.clone().multiplyScalar(1.08), lo = c.clone().multiplyScalar(0.62), o = r() < 0.2 ? lich : r2() < 0.5 ? moss : crust, tn = Array.from({ length: n * 3 }, () => [0.82 + r2() * 0.34, r2() < 0.4 ? 0.25 + r2() * 0.35 : 0]); let q = 0;
      K.builder.add(g, null, () => { const k = q++ - n * 6; if (k < 0) return lo; const f = tn[k < n * 6 ? (k / 6) | 0 : n + ((k - n * 6) / 3 | 0)]; return tc.copy(hi).multiplyScalar(f[0]).lerp(o, f[1]); }, { jitter: 0.07 }); g.dispose();
    };
    for (const q of P.islets) if (!q.stack && !q.seals) {
      const ry = Math.atan2(q.gc, q.gs) - Math.PI / 2, want = Math.round(q.rad * 0.12);
      for (let i = 0, k = 0; i < 400 && k < want; i++) {
        const a = r() * TAU, d = Math.sqrt(r()) * q.rad * 0.95; let x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; if (!(H(x, z) > 1.1) || S.slopeAt(H, x, z) > 0.4 || N((x - OX) * 0.06 + 3, (z - OZ) * 0.06) < -0.1) continue;
        k++; const m = 3 + ((r() * 3) | 0), c = tone[(r() * 4) | 0]; let l = 1.1 + r() * 1.1;   // a run of plates end to end along the bed, each a little lower than wide
        for (let t = 0; t < m; t++) { const cx = q.gc, cz = -q.gs; if (!onLanding(x, z, l + 0.3) && !onLedge(x, z, 3 + l) && H(x, z) > 0.9 && S.slopeAt(H, x, z) < 0.5 && !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + l * 0.6)) plate(x, z, l, l * (0.4 + r() * 0.25), ry + (r() - 0.5) * 0.35, 0.11 + r() * 0.06, tc.copy(c).multiplyScalar(0.92 + r() * 0.16).clone()); const st = l * 1.7; l *= 0.7 + r() * 0.4; x += cx * st + q.gs * (r() - 0.5); z += cz * st + q.gc * (r() - 0.5); }
        for (let t = 0; t < 2; t++) { const px = x + (r() - 0.5) * 3, pz = z + (r() - 0.5) * 3, s = 0.1 + r() * 0.14, h = H(px, pz); if (h > 0.9 && !onLanding(px, pz, 0.4)) K.builder.add(cob[(r() * 3) | 0], S.mat(px, h + s * 0.1, pz, (r() - 0.5) * 0.6, r() * TAU, 0, s * 1.4, s, s), c, { jitter: 0.12 }); }
        if (pace.due()) { yield; pace.resume(); }
      }
      yield 'beds';
    } }
  K.floraClear = (x, z, r) => onLanding(x, z, r);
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
  for (const k of BEDDED) if (sc.items.has(k)) { sc.items.set(k + 'Bed', sc.items.get(k)); sc.items.delete(k); }   // the same stones, without the flat base they lie on
  return yield* S.finishIsland(K, null);
}

/** Far version: surf round every rock and Puffin Stack as a cheap column (a coarse far tile would round it into a hill). */
export function buildFar(I, ctx) { return S.runToEnd(farOnly(I)); }
function* farOnly(I) {
  const shp = shape(I), H = shp.height, P = shp.plan, lines = [];
  for (const q of P.islets) { const r = yield* S.traceLines(H, q, q.rad * 1.4 + 25, q.stack ? 6 : 8); lines.push(...r.lines); }
  // the stack: the walls up to the notch, and the two horns that stand over them (shape(): the same places, heights and widths)
  const st = P.stack, b = new S.Builder(3), R = st.rad * 0.79, walls = st.top - 5, tint = (v) => (v.y > st.top - 7 ? S.C('#5f8446') : v.y > 14 ? S.C('#8f8b85') : S.C('#55585a'));
  b.add(new THREE.CylinderGeometry(R * 0.8, R * 1.05, walls + 2, 11, 4), S.mat(st.x, walls / 2 - 1, st.z), tint);
  for (const [u0, a, top] of [[0.4, 0.26, st.top + 8], [-0.42, -0.26, st.top + 9]]) {
    const l = u0 * 0.8 + 0.1 - 0.15 * a, x = st.x + (st.tilt.x * a + st.tilt.z * l) * R * 0.85, z = st.z + (st.tilt.z * a - st.tilt.x * l) * R * 0.85, h = top - walls + 1;
    b.add(new THREE.CylinderGeometry(R * 0.13, R * 0.4, h, 7, 1), S.mat(x, top - h / 2, z), (v) => (v.y > st.top + 3 ? S.C('#5f8446') : S.C('#8f8b85')));
  }
  const nd = st.needle; b.add(new THREE.CylinderGeometry(nd.r * 0.55, nd.r, nd.top, 6, 1), S.mat(nd.x, nd.top / 2 - 0.5, nd.z), (v) => (v.y > 6 ? S.C('#8f8a84') : S.C('#55585a')));
  const m = new THREE.Mesh(b.geometry(), S.mats().solid); m.name = 'far-stack'; m.updateMatrix(); m.matrixAutoUpdate = false;
  return yield* S.farIsland(I, shp, { lines, surfDs: 10, fur: false, extra: [m] });
}
