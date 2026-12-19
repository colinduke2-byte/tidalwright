// The far coral chain's island plans (Phase 12 task 1.2): where the generators put things, as pure functions of the island record
// (only islands/common.js; no three.js, no shore kit). ringatoll.js and highisle.js build from these, and layout.js reads them
// for its named SITES (the Gate, Manta Rock, Brightwater, the spring), so a site is always where the generator put it.
// Bearings as everywhere: x = sin(th), z = cos(th); `wind` is the FROM bearing (atlas CLIMATE.prevailingDir).
import { N, mix, clamp, sm } from '../../../islands/common.js';

export const WIND = 2.0;   // default FROM bearing (rad) when the record gives none
export const GATE = { halfWidth: 55, edge: 95, depth: 20.5 };   // the pass: flat floor half width, where its sides reach the flat (m), depth (m)

// The default motu: angle from the Gate (rad), half length along the ring (m), half width, height, radial offset (< 0: lagoon
// side). The first and largest is the village motu (Brightwater, task 2.3).
const MOTU = [
  { a: 0.42, len: 300, w: 58, hmax: 3.8, off: -12 },
  { a: 2.35, len: 190, w: 46, hmax: 3.2, off: 4 },
  { a: -2.1, len: 140, w: 40, hmax: 2.8, off: -2 },
];

/**
 * Ringwater's plan: ring radius and flat width by bearing, the motu, the Gate and Manta Rock. The record may give (layout.js):
 * rim (the flat's centre-line radius, default 0.8 r), gate (the pass's bearing, default the lee a little off the dead lee) and
 * motu [{ id, name, at (bearing), len (m along the rim, the whole length) }], the first the largest.
 */
export function ringPlan(I) {
  const R0 = I.rim ?? I.r * 0.8, sd = (I.seed || 1) * 0.37, W = I.wind ?? WIND;
  const thG = I.gate ?? W + Math.PI + 0.12;
  const spec = I.motu ? I.motu.map((m, i) => ({ id: m.id, name: m.name, a: m.at - thG, len: m.len / 2, w: clamp(m.len * 0.065, 38, 70), hmax: [3.8, 3.2, 2.8][i] ?? 2.8, off: [-12, 4, -2][i] ?? 0 })) : MOTU;
  // p14 (I-08): the ring is no drawn circle. Between the motu and the Gate it bows in and out (a broad lobe to windward-ish, a
  // narrow waist, about 15 to 20% of the radius), but over each motu and across the Gate the radius is the old one, so the motu,
  // Brightwater, the Gate and Manta Rock stand where they did.
  const pins = [{ a: thG, half: (GATE.edge + 380) / R0 }, ...spec.map((m) => ({ a: thG + m.a, half: m.len * 1.4 / R0 }))];
  const free = (th) => { let k = 1; for (const p of pins) { const d = Math.abs(Math.atan2(Math.sin(th - p.a), Math.cos(th - p.a))); k *= sm(p.half, p.half + 0.22, d); } return k; };
  // one bow per free stretch of rim between the pins: the longest bows out, the next pulls in to a waist, the rest alternate
  const TAU = Math.PI * 2, wrap = (a) => ((a % TAU) + TAU) % TAU, ps = pins.map((p) => ({ lo: wrap(p.a - p.half - 0.22), hi: wrap(p.a + p.half + 0.22), a: wrap(p.a) })).sort((p, q) => p.a - q.a);
  const gaps = ps.map((p, i) => { const q = ps[(i + 1) % ps.length], len = wrap(q.lo - p.hi); return { c: p.hi + len / 2, len }; }).filter((g) => g.len > 0.25).sort((g, h) => h.len - g.len);
  const AMP = [0.12, -0.17, 0.08, -0.1];
  const bows = gaps.map((g, i) => ({ c: g.c, w: g.len * 0.38, k: AMP[i] ?? 0 }));
  const lobe = (th) => { let v = 0; for (const b of bows) { const e = Math.atan2(Math.sin(th - b.c), Math.cos(th - b.c)) / b.w; v += b.k * Math.exp(-e * e); } return v; };
  const ringR = (c, s) => R0 * (1 + 0.035 * N(c * 1.3 + 2 + sd, s * 1.3 - 1.4) + 0.015 * N(c * 3.1 + 5, s * 3.1 - 3.5 - sd) + lobe(Math.atan2(s, c)) * free(Math.atan2(s, c)));
  const windward = (th) => 0.5 + 0.5 * Math.cos(th - W);
  const flatW = (c, s, th) => mix(70, 150, windward(th)) + 14 * N(c * 2.2 + 8 + sd, s * 2.2 - 5.6);   // half width of the reef flat
  const at = (th, off = 0) => { const sx = Math.sin(th), cx = Math.cos(th), R = ringR(cx, sx) + off; return { th, R, x: I.x + sx * R, z: I.z + cx * R, nx: sx, nz: cx, tx: cx, tz: -sx }; };
  const motu = spec.map((m, i) => ({ ...m, i, ...at(thG + m.a, m.off), wind: windward(thG + m.a) }));
  const gate = at(thG, 0);
  const side = Math.sign(Math.sin(motu[0].a)) || 1;   // Manta Rock: on the rim line, 50 m off the pass's axis toward the village motu
  const mr = at(thG + side * 50 / gate.R, 0);
  // p14 (I-08): the Gate's marks, so it reads from the sea: a palm islet on the reef flat off its far lip, and a reef spur running
  // out to sea along its Manta Rock lip, awash, where the swell breaks white
  const gi = at(thG - side * (GATE.edge + 85) / gate.R, -12), gs = at(thG + side * (GATE.edge + 28) / gate.R, 0);
  const gateIslet = { x: gi.x, z: gi.z, r: 24, h: 1.8 }, gateSpur = { side, lat: GATE.edge + 28, x: gs.x, z: gs.z, len: 150 };
  return { R0, W, thG, ringR, windward, flatW, motu, gate, gateIslet, gateSpur, mantaRock: { x: mr.x, z: mr.z, r: 20, top: -9 } };
}

/**
 * Shearwater Isle's plan: coast radius by bearing, the spring and the colony. The record may give (layout.js): top or peak (the
 * summit, default 0.26 r), spring (bearing to the spring, default the lee) and colony (bearing to the seabird cliffs, default
 * just off windward).
 */
export function highPlan(I) {
  const Rc0 = I.r * 0.58, W = I.wind ?? WIND, P = I.peak ?? I.top ?? I.r * 0.26, sd = (I.seed || 1) * 0.43;
  const coastR = (th) => { const c = Math.cos(th), s = Math.sin(th); return Rc0 * (1 + 0.14 * N(c * 1.4 + sd, s * 1.4 - 2) + 0.07 * N(c * 3.3 - 1, s * 3.3 + sd)); };
  const windward = (th) => 0.5 + 0.5 * Math.cos(th - W);
  const site = (th, t) => { const R = coastR(th) * (1 - t); return { th, x: I.x + Math.sin(th) * R, z: I.z + Math.cos(th) * R }; };
  return { Rc0, W, P, coastR, windward, sd, spring: site(I.spring ?? W + Math.PI + 0.5, 0.5), colony: site(I.colony ?? W + 0.25, 0.1) };
}
