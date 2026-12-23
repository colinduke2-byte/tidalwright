// Tidewright: the level of the sea. One number for the whole world, SEA.y (m above the mean, 0 with the tide switched off), worked out
// once a frame from the game clock (index.html calls SEA.update before anything moves), so a co-op guest, who follows the host's clock,
// has the host's sea. Everything asks it:
//   ocean.heightAt / feelAt            the sea as it is drawn and felt, level and waves;  ocean.waveAt / feelWave: the waves alone
//   ocean.force.depthAt                m of water now
//   the shaders                        uTwSea (SEA.u) and TW_SEA_GLSL: heights are measured from the sea that is there
//   world.groundAt                     stays the height above the MEAN sea: charts, sites and everything built go by that.
//                                      Under a keel or a wader's feet it is groundAt - SEA.y.
// No imports, so any module (and any node test) can read it. A program that never calls update has the old sea, exactly.
export const TIDE_SEA = {
  on: true,        // the switch: false and the sea stands at 0, as it always did
  share: 0.45,     // the sea's rise and fall as a share of the tide table's (tides.js: 1.15 m at springs, 0.6 m at neaps): 0.52 m and 0.27 m
                   // either side of the mean. The quays, decks and floors of the built world stand 1.05 m and more above the mean sea.
  sink: 0.12,      // m a keel settles into the ground before it bears her
};
export const SEA = {
  y: 0,
  u: { value: 0 },          // the shaders' uTwSea
  high: { value: TIDE_SEA.share },   // the shaders' uTwHigh: how high these days' high waters stand (m over the mean; tide-pools.js keeps it)
  v: 0,                     // m/s: how fast it rises (0 over a jump of the clock)
  live: false,              // true once a game's clock drives it (with the switch on): the ground takes a boat, and lets her go
  jump: 0,                  // m: how far it jumped this frame (a sleep, a load, a watch), 0 when it only crept
  /** height: the tide table's height now (m), tides.height(). dt: s since the last call. */
  update(height, dt = 0) {
    const y = TIDE_SEA.on && Number.isFinite(height) ? height * TIDE_SEA.share : 0, d = y - SEA.y;
    SEA.jump = Math.abs(d) > 0.02 ? d : 0; SEA.v = SEA.jump || !(dt > 0) ? 0 : d / dt;
    SEA.live = TIDE_SEA.on; SEA.set(y); return SEA.jump;
  },
  set(y) { SEA.y = y; SEA.u.value = y; },
  /** What the sea stands at for a height of the tide table (m). */
  of: (height) => (TIDE_SEA.on ? height * TIDE_SEA.share : 0),
};
export const TW_SEA_GLSL = '\n#ifndef TW_SEA\n#define TW_SEA\nuniform float uTwSea;\n#endif\n';
