// Tidewright tide look (Phase 4): wet sand that dries upward as the tide falls, and rock pools that fill at low tide.
// The tide clock is tides.js (the sea does not move); this module only feeds it to two shaders every frame:
//   terrain.js WET   beach sand darkens and turns shiny where the tide has covered it in the last hours (see patchWetSand)
//   shore.js  POOL   the rock pool water: full and clear at low tide, drawn down to a small puddle at high water
// updateTidePools(tides) is called once a frame from index.html with isle.tides. It allocates nothing.
import { WET } from './terrain.js';
import { POOL } from './shore.js';
import { wetAt, poolFill } from './tide-wet.js';

export { wetAt, poolFill };

export function updateTidePools(tides) {
  if (!tides) return;
  const T = tides.now(), R = tides.range(T);
  WET.value.set(R, tides.phase(T), 1, 0);
  POOL.fill.value = poolFill(tides.height(T) / R);
}

