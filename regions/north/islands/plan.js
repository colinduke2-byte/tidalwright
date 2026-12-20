// The cold north's island plans (Phase 13 task 1.1, refined by task 1.2): where the fjord, the town's shelf, the Ice Wall and the
// skerries lie, as pure functions of the island record (only islands/common.js; no three.js, no shore kit). The generators
// (fjordland.js, skerries.js) build from these; layout.js reads them for its named SITES and seabed.js for the fjord's channel, so
// the Sill, the basin and every site stay where the generator put the walls.
// Bearings as everywhere: x = sin(th), z = cos(th); `wind` is the FROM bearing (atlas CLIMATE.prevailingDir).
//
// Who owns which ground (the rule both generators keep): seabed.js owns every water depth in the region, the fjord's channel
// included (the Sill, the basin, the harbour shelf off the town, Kelp Sound's bank). A generator draws its land over that floor
// and gives the floor back where it has no land: its shape returns null there (terrain.js createField then reads the seabed) or
// a height that meets seabed() at its foot. So the channel is water wherever |u| < halfW(s) and s < len, whatever the walls do.
import { mix, clamp, mulberry } from '../../../islands/common.js';

/** The gneiss of Longfjord's walls and the skerries (task 1.2): the cliff faces' bands, wet foot and mossy lip. Both generators share
 *  its one strata material (cliff-kit.js strataMaterial), which their warm() lists. */
export const GNEISS = { bands: ['#565c62', '#646a70', '#4a5056', '#6e7378'], foot: '#2c3134', lip: '#5b6158' };

/**
 * Longfjord's plan. The record (layout.js) gives: axis (bearing from the mouth up the fjord), half (the island's half length
 * along the axis, m) and wide (its half width across, m): the island is a capsule of that size round its centre, the mouth at
 * its seaward end; fjord { len (m from the mouth to the Ice Wall), width [at the mouth, at the head] (m), bend (m, the bow of
 * the centre-line toward +n), kink { from, to, off } (optional: a dog-leg, below) }, town { s (m up the fjord), side (+1: the +n shore, -1: the -n shore), back (m from the water to the town's
 * middle) }, ice { height (m, the front above the water) }.
 *
 * Returns the fjord's frame: d (unit, up the fjord), n (unit, across it: { x: d.z, z: -d.x }; with the layout's axis toward the north-west), M (the mouth on the
 * axis, s = 0), len, halfW(s), bend(s), frame(x, z) -> { s, u, t } (t = |u| / halfW: under 1 in the channel), at(s, u) -> { x, z },
 * coast(x, z) -> metres outside the island's capsule (negative inside), and the places: town (on its shelf), harbour (the
 * anchorage off the quay), sill (the crest on the axis), iceFront (the Ice Wall's foot on the axis) and head (s = len).
 */
export function fjordPlan(I) {
  const th = I.axis ?? 2.356, d = { x: Math.sin(th), z: Math.cos(th) }, n = { x: d.z, z: -d.x };
  const F = I.fjord || {}, len = F.len ?? 7000, w0 = (F.width?.[0] ?? 1200) / 2, w1 = (F.width?.[1] ?? 600) / 2, bow = F.bend ?? 300;
  const half = I.half ?? I.r * 0.93, wide = I.wide ?? I.r * 0.65, core = Math.max(0, half - wide);
  const M = { x: I.x - d.x * half, z: I.z - d.z * half };
  const halfW = (s) => mix(w0, w1, clamp(s / len, 0, 1));
  // Phase 14 (I-13): past the town the fjord swings off its axis: `kink` { from, to, off } moves the centre-line `off` m along n
  // between those s (a smooth step), so the inner fjord runs on at a slant to the outer reach; nothing below `from` moves.
  const K = F.kink, kq = (s) => { if (!K) return 0; const q = clamp((s - K.from) / (K.to - K.from), 0, 1); return K.off * q * q * (3 - 2 * q); };
  const bend = (s) => bow * Math.sin(Math.PI * clamp(s / len, 0, 1)) + kq(s);
  const frame = (x, z) => {
    const px = x - M.x, pz = z - M.z, s = px * d.x + pz * d.z, u = px * n.x + pz * n.z - bend(s);
    return { s, u, t: Math.abs(u) / halfW(s) };
  };
  const at = (s, u) => { const k = u + bend(s); return { s, u, x: M.x + d.x * s + n.x * k, z: M.z + d.z * s + n.z * k }; };
  const coast = (x, z) => {   // the capsule: a core line of length 2 * core along the axis, `wide` round it
    const px = x - I.x, pz = z - I.z, a = px * d.x + pz * d.z, b = px * n.x + pz * n.z;
    return Math.hypot(Math.max(0, Math.abs(a) - core), b) - wide;
  };
  const T = I.town || {}, ts = T.s ?? 900, side = T.side ?? 1, back = T.back ?? 150;
  const town = { ...at(ts, side * (halfW(ts) + back)), side, back };
  const harbour = { ...at(ts, side * (halfW(ts) - 140)) };
  const sill = { ...at(F.sill ?? 220, 0) };
  const iceFront = { ...at(len - 40, 0), height: I.ice?.height ?? 40, halfW: halfW(len) };
  const head = { ...at(len, 0) };
  return { d, n, M, len, half, wide, core, halfW, bend, frame, at, coast, town, harbour, sill, iceFront, head, wind: I.wind ?? 0 };
}

/**
 * The Skerries' plan: Puffin Stack and the low rocks round Kelp Sound. The record (layout.js) gives: stack { at (bearing from the
 * centre), dist (m), rad (m), top (m) }, rocks (how many low rocks, default 8), ring [min, max] (m from the centre the rocks keep
 * to, so the sound in the middle stays open), seed.
 *
 * Returns { islets: [{ id, x, z, rad, top, stack?, seals? }] (the stack first), stack, sound: { x, z, r } (Kelp Sound: open water
 * at its centre, no islet within r), ledges: the low rocks the harbour seals haul out on (top 3 m or less) }.
 */
export function skerryPlan(I) {
  const rnd = mulberry((I.seed || 1) * 4099 + 7), S = I.stack || {}, ring = I.ring || [380, 760];
  const off = (a, r) => ({ x: I.x + Math.sin(a) * r, z: I.z + Math.cos(a) * r });
  const stack = { id: 'puffin-stack', name: 'Puffin Stack', ...off(S.at ?? (I.wind ?? 0), S.dist ?? 560), rad: S.rad ?? 85, top: S.top ?? 55, stack: true };
  const islets = [stack], k = I.rocks ?? 8;
  for (let i = 0; i < k; i++) {
    const a = (S.at ?? 0) + (i + 0.5) / k * Math.PI * 2 + (rnd() - 0.5) * 0.45, r = mix(ring[0], ring[1], rnd());
    const top = i % 3 === 0 ? mix(1.2, 3, rnd()) : mix(3, 9, rnd());
    const p = off(a, r);
    if (islets.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < q.rad + 120)) continue;   // keep a channel between rocks
    islets.push({ id: `rock-${i}`, ...p, rad: mix(28, 70, rnd()), top, seals: top <= 3 });
  }
  // p14 (I-09): the rocks drawn above sit evenly round the ring. The stack and the seal rocks stay where they are (their ledges and
  // the colony are the wildlife's places); every other rock is moved in beside the nearest of them, so the skerries lie in clusters
  // of different sizes with narrow guts between, and an awash reef ties a rock to its cluster where the gut is narrowest.
  const keep = islets.filter((q) => q.stack || q.seals), crng = mulberry((I.seed || 1) * 7919 + 31), reefs = [];
  for (const q of islets) {
    if (q.stack || q.seals) continue;
    const ang = (o) => Math.atan2(o.x - I.x, o.z - I.z), a0 = ang(q);
    const anchor = keep.reduce((b, o) => (Math.abs(angGap(ang(o), a0)) < Math.abs(angGap(ang(b), a0)) ? o : b));
    const gap = mix(22, 60, crng()), dist = anchor.rad * (anchor.stack ? 0.8 : 1) + q.rad + gap;
    for (let k = 0; k < 16; k++) {   // round the anchor, toward this rock's old side first, until it clears the sound and every other rock
      const b = Math.atan2(q.x - anchor.x, q.z - anchor.z) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35, x = anchor.x + Math.sin(b) * dist, z = anchor.z + Math.cos(b) * dist;
      const r0 = Math.hypot(x - I.x, z - I.z);
      if (r0 - q.rad < ring[0] - 20 || r0 + q.rad > ring[1] + 160) continue;
      if (islets.some((o) => o !== q && o.id !== q.id && (o.moved || o.stack || o.seals) && Math.hypot(o.x - x, o.z - z) < o.rad * (o.stack ? 0.8 : 1) + q.rad + 18)) continue;
      q.x = x; q.z = z; q.moved = true; q.cluster = anchor.id;
      if (gap < 45 && !anchor.stack) reefs.push({ a: anchor.id, b: q.id, w: mix(9, 14, crng()) });
      break;
    }
    q.moved = true;
  }
  for (const q of islets) delete q.moved;
  const sound = { x: I.x, z: I.z, r: ring[0] - 160 };
  return { islets, stack, sound, reefs, ledges: islets.filter((q) => q.seals) };
}
const angGap = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
