// Tidewright: boat work at the islands' trade counters (open list 6.01, 6.03). Every counter mends a boat and sells the simple fittings any
// landing would keep; each island also sells what its people are good at, up to the step given here. The finest work, and every boat, is
// still sold only at Driftwood Key and Gullhaven, except the one part an island is known for. Same prices everywhere (shipyard.js UPGRADES).
// Data and one helper; trade-ui.js shows the button and shipyard.js keeps to the list (openShipyard's `parts`).
const EVERYWHERE = { seaanchor: 1, logline: 1, casks: 1, lights: 1, winch: 1 };
export const ISLAND_YARDS = {
  atoll: { ...EVERYWHERE, seaanchor: 3, winch: 2, platform: 2, casks: 2, rods: 1 },          // Palm Ring: coir rope and life over the side
  volcano: { ...EVERYWHERE, storm: 2, bunk: 1, casks: 3, hold: 1, vane: 1 },                 // Emberpeak: gear for the long, hard windward legs
  mangrove: { ...EVERYWHERE, hauler: 3, livewell: 2, bait: 2, rods: 1 },                     // Tangle Isles: pots, traps and live fish
  cays: { ...EVERYWHERE, lights: 3, signal: 2, icebox: 2, rods: 2 },                         // Lantern Cays: lamps, and a trade in fish that must keep
  whalebone: { ...EVERYWHERE, keel: 2, copper: 3, rudder: 2, nest: 2, crane: 1, winch: 2 },  // Whalebone: hulls broken up and mended on the beach
};
/** openShipyard's `where` for a counter: the landing (seg [x, z, ...]), how near the boat must lie, the island's name. null: no boat work there. */
export const yardAt = (market, seg, r, name) => (ISLAND_YARDS[market] ? { x: seg[0], z: seg[1], r, name, yard: 'isle-' + market, parts: ISLAND_YARDS[market] } : null);
