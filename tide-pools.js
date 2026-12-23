// Tidewright tide look (Phase 4): wet sand that dries upward as the tide falls, and rock pools that fill at low tide.
// The tide clock is tides.js, the sea's own level sealevel.js; this module only feeds it to two shaders every frame:
//   terrain.js WET   beach sand darkens and turns shiny where the tide has covered it in the last hours (see patchWetSand)
//   shore.js  POOL   the rock pool water: topped up by the flood, sinking a little until the next (with the moving sea off: full at low
//                    tide, drawn down to a small puddle at high water)
// updateTidePools(tides) is called once a frame from index.html with isle.tides. It allocates nothing.
import { WET } from './terrain.js';
import { POOL } from './shore.js';
import { wetAt, poolFill, poolTide, WET_LOOK } from './tide-wet.js';
import { SEA, TIDE_SEA } from './sealevel.js';

export { wetAt, poolFill, poolTide };

export function updateTidePools(tides) {
  if (!tides) return;
  const T = tides.now(), R = tides.range(T);
  WET.value.set(R, tides.phase(T), 1, 0);
  SEA.high.value = Math.max(R, 0.3) * WET_LOOK.reach;   // the wet and weedy band on quays, piles and rocks (tide-wet.js BAND)
  POOL.fill.value = TIDE_SEA.on ? poolTide(tides.phase(T)) : poolFill(tides.height(T) / R);
}

