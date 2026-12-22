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
// A little more ballast in every boat (21 December 2026): an eighth less lean, a fifth less of the waves' roll and a tenth less of
// their pitch than the numbers above say; in a storm sea she still goes most of the way with the water, so it stays off her deck.
export const HEEL_TABLE = {
  //            look   max   waveRoll  stormRoll  wavePitch  lift  liftV0  liftV1
  default: [0.57, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  sloop: [0.55, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  cutter: [0.56, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  schooner: [0.58, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  classic: [0.59, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  dinghy: [0.55, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  skiff: [0.57, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  smack: [0.6, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  lugger: [0.62, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  catamaran: [0.7, 2.2, 0.17, 0.6, 0.42, 1.2, 3, 8],
  ketch: [0.6, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  junk: [0.62, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  brig: [0.63, 90, 0.8, 0.92, 0.88, 0, 0, 1],
  barque: [0.66, 90, 0.7, 0.85, 0.7, 0, 0, 1],   // (a 55 m hull: less of the waves' roll and pitch)
  yacht: [0.55, 90, 0.8, 0.92, 0.88, 0.8, 1, 5],   // (she settles on her long run as she gathers way: her counter and rudder stay in the water)
  outrigger: [0.4, 14, 0.58, 0.8, 0.7, 0, 0, 1],   // (the float to port holds her up: less lean, a little less roll)
  fjordboat: [0.58, 90, 0.8, 0.92, 0.88, 0, 0, 1],   // (an open boat: as the monohulls)
};
// How each boat moves in the water, apart from how far she leans (the sailing pass, 22 December 2026). The sloop's row is all ones and
// noughts: with it ocean.js computes exactly what it did before. Speeds on flat water, turning times and the passage tables do not
// read any of it. In order:
//   fit      1: she rides the surface fitted under her whole waterline in every sea, not five points near her helm (a long hull)
//   heave, pitch, roll   how quickly she answers the water, times the sloop's: a heavy ship is slow, a light boat quick
//   calm     added to the damping of all three: a heavy hull stops moving sooner
//   lead     how much of the water's own movement she follows at once, times the sloop's
//   gripe    how far a gust turns her bow to the wind, rad at 100 % more wind (a 30 % paw: a third of it); it turns back as the paw goes
//   quarter  how far a sea twisting along her hull swings her, rad for a twist of 1
//   surf     how readily a following sea carries her, times the sloop's
//   broach   how hard a face that carries her too fast under too much sail swings her up toward the wind; the helm answers it
//   dig      how hard her bows dig into the back of the next sea when she runs fast (they stop her, and she bobs up again)
//   ama      m from her middle to a float to port (0: none): the float rides the water and steadies her
//   way      how fast she loses her way with her sails down, times the sloop's: a ship carries hers. With nobody aboard she runs on
//            for about her own length; with sails up and her bow in the wind a heavy hull carries on by her own weight (tune.acc) and none of this
//   plane    a light hull in a puff with the wind free lifts and goes: how far her hull speed rises in a strong paw, as a share (0: she does not)
const FEEL_COLS = ['fit', 'heaveK', 'pitchK', 'rollK', 'calmK', 'leadK', 'gripe', 'quarter', 'surfK', 'broachK', 'dig', 'ama', 'wayK', 'plane'];
export const FEEL_TABLE = {
  //          fit heave pitch  roll calm lead  gripe quarter surf broach dig ama way plane
  sloop:     [0, 1,    1,    1,    0,    1,    0,    0,    1,    0,   0,   0, 1, 0],
  cutter:    [0, 0.9,  0.88, 0.86, 0.1,  0.9, 0.08, 0.27, 0.9,  0,   0,   0, 0.7, 0],
  schooner:  [1, 0.75, 0.72, 0.68, 0.2,  0.7, 0.05, 0.22, 0.8,  0,   0,   0, 0.42, 0],
  classic:   [1, 0.7,  0.66, 0.62, 0.25, 0.65, 0.04, 0.22, 1,    0,   0,   0, 0.38, 0],
  dinghy:    [0, 1.25, 1.25, 0.9,  0.35, 0.92, 0.3,  0.45, 1.15, 0,   0,   0, 1.1, 0.3],
  skiff:     [0, 1.2,  1.2,  0.9,  0.35, 0.92, 0.15, 0.36, 1.3,  0,   0,   0, 1, 0.38],
  smack:     [1, 0.74, 0.7,  0.68, 0.2,  0.7, 0.03, 0.18, 0.5,  0,   0,   0, 0.42, 0],
  lugger:    [0, 0.9,  0.9,  0.95, 0.15, 0.9, 0.06, 0.22, 0.8,  0,   0,   0, 0.65, 0],
  catamaran: [0, 1,    1,    1,    0,    1,    0,    0,    1,    0,   0,   0, 1, 0],   // (as she was in version 69, on purpose: the player finds her right, tests/ship/cat-same-node.mjs)
  ketch:     [1, 0.68, 0.65, 0.62, 0.25, 0.6, 0.03, 0.18, 0.7,  0,   0,   0, 0.36, 0],
  junk:      [1, 0.66, 0.62, 0.66, 0.25, 0.6, 0.02, 0.14, 0.4,  0,   0,   0, 0.34, 0],
  brig:      [1, 0.5,  0.48, 0.45, 0.35, 0.4, 0,    0.09, 0.5,  0,   0,   0, 0.2, 0],
  barque:    [1, 0.36, 0.34, 0.3,  0.5,  0.2,  0,    0.04, 0.5,  0,   0,   0, 0.12, 0],
  yacht:     [0, 0.95, 0.88, 0.9,  0.05, 1,    0.3,  0.54, 1.3,  1,   0,   0, 0.42, 0.22],
  outrigger: [0, 1.15, 1.1,  1.2,  0.1,  1, 0.08, 0.45, 1.3,  0,   0.6, 2.45, 1.1, 0.26],
  fjordboat: [0, 0.96, 1,    1,    0.05, 1, 0.08, 0.36, 1.1,  0,   0,   0, 0.8, 0.1],
};
// How each boat turns (22 December 2026: they all came round like toys, a 7 m sloop at 38 degrees a second in little more than her own
// length). Her tune's turn, turnLag and flow (shipyard.js, and the rudders fitted) say how she stands to the others; these bring them all
// to what a hull of her length, weight and keel does. Measured by tests/ship/turn-bench.mjs. In order:
//   rateK    her rate of turn under full helm, times her tune's
//   lagK     how quickly that rate builds and dies away, times her tune's: long and heavy hulls start late and swing on after the helm is let go
//   flowK    the speed at which the rudder has its full bite, times her tune's: with little way on it does less
//   turnDrag what a turn costs her in speed (drag for each rad/s)
//   skid     how far she slides outward in it, m/s for each m/s of speed and rad/s of turn: a deep fin holds, a flat floor slides. Her stern
//            swings wide and she turns about a point this many metres for each m/s of speed ahead of her middle
//   turnLean how far it leans her outward, rad for each m/s and rad/s; below 0 she leans into it (the crew's weight in a light boat)
//   ownRoll, ownPitch, ownHeave   the most her own old wake may roll and pitch her (degrees) and lift her (m) where she crosses it
//   ownLoss  the most way one crossing takes from her, as a share
const HELM_COLS = ['rateK', 'lagK', 'flowK', 'turnDrag', 'skid', 'turnLean', 'ownRoll', 'ownPitch', 'ownHeave', 'ownLoss'];
export const HELM_TABLE = {
  //          rate  lag   flow  drag  skid  lean   | wake: roll pitch heave loss
  sloop:     [0.8,   0.52,  1.15,  0.22,  0.24,  0.022, 4.2,  2.8,  0.13, 0.035],
  cutter:    [0.74,  0.52,  1.15,  0.24,  0.28,  0.024, 3.5,  2.3,  0.12, 0.03],
  schooner:  [0.73,  0.5,   1.1,   0.27,  0.36,  0.028, 2.6,  1.8,  0.11, 0.024],
  classic:   [0.73,  0.52,  1.1,   0.3,   0.42,  0.028, 2.2,  1.5,  0.1,  0.02],
  dinghy:    [0.74,  0.5,   1.3,   0.17,  0.16,  -0.012, 6,    4,    0.16, 0.05],
  skiff:     [0.78,  0.52,  1.25,  0.19,  0.3,   -0.012, 5,    3.2,  0.14, 0.04],
  smack:     [0.73,  0.52,  1.1,   0.3,   0.36,  0.03, 2.2,  1.4,  0.1,  0.02],
  lugger:    [0.74,  0.5,   1.15,  0.25,  0.3,   0.022, 3.2,  2.1,  0.12, 0.028],
  catamaran: [1,     1,     1,     0.12,  0,     -0.02, 0.8,  0.6,  0.06, 0.005],   // (as she was in version 69, on purpose: the player finds her right, tests/ship/cat-same-node.mjs)
  ketch:     [0.72,  0.5,   1.1,   0.3,   0.38,  0.028, 2,    1.4,  0.09, 0.018],
  junk:      [0.73,  0.5,   1.05,  0.32,  0.44,  0.03, 1.8,  1.2,  0.09, 0.015],
  brig:      [0.74,  0.5,   1.05,  0.32,  0.5,   0.034, 1.4,  0.9,  0.07, 0.012],
  barque:    [0.94,  0.7,   1,     0.5,   0.6,   0.036, 0.7,  0.5,  0.05, 0.006],
  yacht:     [0.68,  0.5,   1.2,   0.15,  0.14,  0.022, 3.5,  2.3,  0.11, 0.025],
  outrigger: [0.76,  0.5,   1.25,  0.18,  0.28,  0.012, 4.5,  3,    0.13, 0.04],
  fjordboat: [0.76,  0.52,  1.15,  0.18,  0.3,   0.018, 3.8,  2.6,  0.12, 0.03],
};
export const STORM_SEA = [2.0, 3.0];   // ocean.weather.wave: where a boat's share of the waves' roll starts to go from waveRoll to stormRoll, and where it is there
const RAD = Math.PI / 180;
/** The drawing numbers for a boat (shipyard.js tier id) as tune fields, angles in radians: ocean.js reads them from boat.tune. */
export function heelTune(id) {
  const r = HEEL_TABLE[id] || HEEL_TABLE.default;
  return { look: r[0], lookMax: r[1] * RAD, waveRoll: r[2], stormRoll: r[3], wavePitch: r[4], lift: r[5] * RAD, liftV0: r[6], liftV1: r[7],
    ...Object.fromEntries(FEEL_COLS.map((k, i) => [k, (FEEL_TABLE[id] || FEEL_TABLE.sloop)[i]])),
    ...Object.fromEntries(HELM_COLS.map((k, i) => [k, (HELM_TABLE[id] || HELM_TABLE.sloop)[i]])) };
}
/** The lean the wind draws on her (rad, signed) from its pressure (rad, signed). */
export const drawnHeel = (press, T) => Math.max(-T.lookMax, Math.min(T.lookMax, press * T.look * (T.ama && press < 0 ? 0.5 : 1)));   // (a float to port: with the wind on the other side it is pressed into the water and holds her up)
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
