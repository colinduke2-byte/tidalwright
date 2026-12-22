// Tidewright: Gullhaven's worked land (plan data for farmland.js; the format is at the top of that file). World metres.
// NEAR: the hill round the town, the first thing seen from the harbour. DOWNS (land-gullhaven-downs.js): the upland farm and the ways round the cliffs.
import { DOWNS } from './land-gullhaven-downs.js';
const NEAR = { fields: [], buildings: [], props: [], paths: [], yards: [], joins: [] };
const both = (k) => [...(NEAR[k] || []), ...(DOWNS[k] || [])];
export const LAND = { stone: ['#efeadd', '#dcd6c6', '#f4f0e6', '#cfc8b6'], fields: both('fields'), buildings: both('buildings'), props: both('props'), paths: both('paths'), yards: both('yards'), joins: both('joins') };
