// Tidewright: how far each boat is drawn leaning and pitching (the heel pass, 9 December 2026).
// The sailing model in ocean.js works out the wind's pressure on the rig as an angle (boat.press: up to HEEL_FAIR times her
// heel tune, more in a gust or a gale). Her speed, leeway, broach rule and the "Overpowered" hint read that pressure and
// nothing here changes it. What this table sets is only what is drawn from it:
//   look       how much of the pressure she is drawn leaning (1 = all of it, as before the heel pass)
//   max        the most the wind alone may lean her, degrees (a knockdown's kick and the waves' roll come on top)
//   waveRoll   how much of the waves' roll she takes (1 = as before)
//   stormRoll  the same in a storm sea: between STORM_SEA[0] and STORM_SEA[1] (ocean.weather.wave) her share goes from waveRoll to this,
//              so that in big seas her sides follow the water and it stays off her deck
//   wavePitch  how much of the waves' pitch she takes (1 = as before)
//   lift       how far her bows lift at speed, degrees, coming in between liftV0 and liftV1 (m/s)
// The monohulls lean 30 to 38 % less (the stiff ones a little less of a cut, so that none of them looks upright) and keep
// their roll and pitch in a sea. The catamaran is her own case: two hulls 4.7 m apart do not heel, so the wind leans her
// 2.6 degrees at most, she takes under a quarter of the waves' roll (more in a storm sea, where she has to follow the water)
// and half of their pitch, and her bows lift as she gets going.
export const HEEL_TABLE = {
  //            look   max   waveRoll  stormRoll  wavePitch  lift  liftV0  liftV1
  default:   [0.65,  90,   1,        1,         1,         0,    0,      1],
  sloop:     [0.62,  90,   1,        1,         1,         0,    0,      1],
  cutter:    [0.64,  90,   1,        1,         1,         0,    0,      1],
  schooner:  [0.66,  90,   1,        1,         1,         0,    0,      1],
  classic:   [0.67,  90,   1,        1,         1,         0,    0,      1],
  dinghy:    [0.62,  90,   1,        1,         1,         0,    0,      1],
  skiff:     [0.65,  90,   1,        1,         1,         0,    0,      1],
  smack:     [0.68,  90,   1,        1,         1,         0,    0,      1],
  lugger:    [0.70,  90,   1,        1,         1,         0,    0,      1],
  catamaran: [0.80,  2.6,  0.22,     0.7,       0.5,       1.2,  3,      8],
  ketch:     [0.68,  90,   1,        1,         1,         0,    0,      1],
  junk:      [0.70,  90,   1,        1,         1,         0,    0,      1],
  brig:      [0.72,  90,   1,        1,         1,         0,    0,      1],
  barque:    [0.75,  90,   0.85,     0.9,       0.8,       0,    0,      1],   // (a 55 m hull: less of the waves' roll and pitch)
  yacht:     [0.62,  90,   1,        1,         1,         0,    0,      1],
  outrigger: [0.45,  14,   0.7,      0.85,      0.8,       0,    0,      1],   // (the float to port holds her up: less lean, a little less roll)
  fjordboat: [0.66,  90,   1,        1,         1,         0,    0,      1],   // (an open boat: as the monohulls)
};
export const STORM_SEA = [2.0, 3.0];   // ocean.weather.wave: where a boat's share of the waves' roll starts to go from waveRoll to stormRoll, and where it is there
const RAD = Math.PI / 180;
/** The drawing numbers for a boat (shipyard.js tier id) as tune fields, angles in radians: ocean.js reads them from boat.tune. */
export function heelTune(id) {
  const r = HEEL_TABLE[id] || HEEL_TABLE.default;
  return { look: r[0], lookMax: r[1] * RAD, waveRoll: r[2], stormRoll: r[3], wavePitch: r[4], lift: r[5] * RAD, liftV0: r[6], liftV1: r[7] };
}
/** The lean the wind draws on her (rad, signed) from its pressure (rad, signed). */
export const drawnHeel = (press, T) => Math.max(-T.lookMax, Math.min(T.lookMax, press * T.look));
/** How far her bows are drawn lifted (rad) at speed v (m/s). */
export function bowLift(v, T) {
  if (!T.lift) return 0;
  const k = Math.max(0, Math.min(1, (Math.abs(v) - T.liftV0) / (T.liftV1 - T.liftV0)));
  return T.lift * k * k * (3 - 2 * k);
}
/** Her share of the waves' roll in a sea of state `sea` (ocean.weather.wave, 1 = the fair-weather swell). */
export function waveRollOf(sea, T) {
  if (T.stormRoll === T.waveRoll) return T.waveRoll;
  const k = Math.max(0, Math.min(1, (sea - STORM_SEA[0]) / (STORM_SEA[1] - STORM_SEA[0])));
  return T.waveRoll + (T.stormRoll - T.waveRoll) * k * k * (3 - 2 * k);
}
