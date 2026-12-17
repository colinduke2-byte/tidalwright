// Phase 7 spray: when and how much. Pure functions, no three.js, so a node test can check every rule (tests/spray/rules.mjs).
// Look only: nothing here reads or changes how a boat sails. Every number is in the SPRAY table; spray.js reads the same table.
//
// Boat size is her hull length in metres (ocean.js has it from the hull stations; shipyard.js TIERS[tierOf(id)].lengthM is the same
// number for a boat that is only a name). The sloop (7 m) is size 1, the dinghy (3.5 m) is about half, the three-master about two.

export const SPRAY = {
  size: { ref: 7, min: 0.45, max: 2.4, floorL: 24 },                       // size k = clamp(length / ref); floorL: the floors below stop rising at this length (m)
  // The bow throws drops off the shoulders of her bow wave. Per second: (speed over `from`) x perMS + slam x perSlam, times the
  // sea (1 + roughK x rough, rough = sea state above the fair swell), times size^sizePow. `from` = fromK x sqrt(length): a hull starts
  // throwing water as she nears her hull speed (about 1.16 x sqrt(length) m/s), so a dinghy throws at 1.7 m/s and a three-master not until 3.4.
  // Nothing below it unless she slams. A ship longer than size.floorL (the barque) throws from the brigantine's floor: her bluff bow
  // and her weight push a bow wave up long before her hull speed (8.6 knots at the bow, 12.4 at the wake, not 13 and 18.7).
  bow: { fromK: 0.9, perMS: 7, perSlam: 60, slamMin: 0.25, roughK: 0.8, sizePow: 1.1, max: 110, throw: 1.5, up: 1.5 },
  // The wake: drops lifted off the two stern quarters and the churn behind her, only when she is going fast.
  wake: { fromK: 1.3, perMS: 6, roughK: 0.5, sizePow: 1.1, max: 70, up: 1.3, sternBack: 0.4 },
  // A hull slamming into a wave (slam 0..1, or a pitch rate for the player) throws one sheet at once.
  sheet: { slamMin: 0.55, perSlam: 26, sizePow: 1.2, max: 70, cooldown: 0.7 },
  // Rain rings: small rings and a tiny splash where rain falls, only within `radius` of the camera.
  rain: { min: 0.06, perSec: 110, pow: 1.5, radiusLo: 7, radiusHi: 15, jumpOdds: 0.55, ringMax: 0.28, ringMin: 0.07, life: 0.65,
    viewShare: 0.6, viewArc: 1.6 },   // viewShare: the share of rings that fall in front of the camera, within viewArc rad of where it looks (so a light rain still shows rings in the frame)
  // Falling spray makes a ring where it lands (a share of the drops, and never more than this a second).
  land: { odds: 0.12, perSec: 40 },
  // Pools (fixed at build): drops and rings.
  pool: { drops: 280, rings: 110 },
  maxSpawnPerFrame: 24,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sizeK = (lengthM) => (Number.isFinite(lengthM) ? clamp(lengthM / SPRAY.size.ref, SPRAY.size.min, SPRAY.size.max) : 1);
/** Sea state above the fair swell (weather wave 1 = fair): 0 in fair weather, up to about 2.5 in a storm. */
/** The speed (m/s) above which this boat's bow (k = 'bow') or wake (k = 'wake') throws water. */
export const floorOf = (k, lengthM) => SPRAY[k].fromK * Math.sqrt(Number.isFinite(lengthM) ? Math.min(Math.max(lengthM, 1), SPRAY.size.floorL) : 7);
export const roughOf = (wave) => (Number.isFinite(wave) ? clamp(wave - 1, 0, 2.5) : 0);

/** Drops per second off the bow. speed m/s (signed), slam 0..1, rough 0.., length m. */
export function bowRate(speed, slam, rough, lengthM) {
  const B = SPRAY.bow, s = Math.abs(Number.isFinite(speed) ? speed : 0), sl = clamp(Number.isFinite(slam) ? slam : 0, 0, 1.5);
  const drive = Math.max(0, s - floorOf('bow', lengthM)) * B.perMS, hit = sl > B.slamMin ? (sl - B.slamMin) * B.perSlam : 0;
  const r = (drive + hit) * (1 + B.roughK * Math.max(0, rough || 0)) * Math.pow(sizeK(lengthM), B.sizePow);
  return Math.min(B.max, r);
}
/** Drops per second off the stern quarters and the wake. Only above wake.from. */
export function wakeRate(speed, rough, lengthM) {
  const W = SPRAY.wake, s = Math.abs(Number.isFinite(speed) ? speed : 0);
  const f = floorOf('wake', lengthM);
  if (s <= f) return 0;
  return Math.min(W.max, (s - f) * W.perMS * (1 + W.roughK * Math.max(0, rough || 0)) * Math.pow(sizeK(lengthM), W.sizePow));
}
/** How many drops one slam throws at once (0 under the threshold). Slam 0..1. */
export function sheetCount(slam, rough, lengthM) {
  const S = SPRAY.sheet;
  if (!(slam > S.slamMin)) return 0;
  return Math.min(S.max, Math.round((Math.min(slam, 1) - S.slamMin) / (1 - S.slamMin) * S.perSlam * (1 + 0.5 * Math.max(0, rough || 0)) * Math.pow(sizeK(lengthM), S.sizePow) + 4));
}
/** How fast out and up a drop is thrown, m/s, for a boat of this size at this speed (bigger boats throw it harder). */
export function throwOut(speed, lengthM) { return SPRAY.bow.throw * Math.sqrt(sizeK(lengthM)) * (0.8 + 0.05 * Math.min(Math.abs(Number.isFinite(speed) ? speed : 0), 14)); }
export function throwUp(speed, lengthM) { return SPRAY.bow.up * Math.sqrt(sizeK(lengthM)) * (0.8 + 0.06 * Math.min(Math.abs(Number.isFinite(speed) ? speed : 0), 14)); }
/** Rain rings: how many a second inside the rain disc, and the disc's radius round the camera (m). rain 0..1. */
export function rainRate(rain) {
  const R = SPRAY.rain;
  if (!(rain > R.min)) return 0;
  return R.perSec * Math.pow(clamp(rain, 0, 1), R.pow);
}
export const rainRadius = (rain) => SPRAY.rain.radiusLo + (SPRAY.rain.radiusHi - SPRAY.rain.radiusLo) * clamp(rain, 0, 1);
/** The bearing (rad) a rain ring falls at round the camera: u1, u2 in 0..1 (random numbers), look: the bearing the camera faces.
 *  viewShare of the rings fall within viewArc of it, the rest all round; the rain is the same, the frame just sees more of it. */
export function rainAngle(u1, u2, look) {
  const R = SPRAY.rain;
  return u1 < R.viewShare ? look + (u2 - 0.5) * R.viewArc : u2 * Math.PI * 2;
}
/** Rain only falls where there is open sky over water: not below the surface, not in a cabin. */
export const rainOpen = (diveMix, indoors, camY) => !(diveMix > 0.5 || indoors > 0.5 || camY < 0.1);
