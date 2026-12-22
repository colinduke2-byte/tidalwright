// Tidewright: the words of the Phase 14 boat tips (tips.js MOMENTS). Plain sentences, sentence case; keys are written "press X" so keyText can show the player's own key.
/** Phase 14 (teach): one-time toasts for the boat things a player meets after the first hour. Each fires at the first real moment
 *  it applies (MOMENTS below) and is saved in state.g.tips.seen under its key. Keys in the lines go through keyText when shown. */
export const MOMENT_TOASTS = {
  shipwright: { title: 'The shipwright', line: 'Every boat has a few slots for parts, and a part needs a free slot of its own kind. A part that does not fit waits in storage and is never lost.' },
  oars: { title: 'Oars', line: 'Rowing is slow but needs no wind. Press O again to ship the oars. The biggest ships call the harbour tow with O instead.' },
  vane: { title: 'Wind vane', line: 'Press V and the vane holds your angle to the wind. With the course keeper, press V again to hold a compass course. Steer to take over.' },
  reef: { title: 'Reefing', line: 'Press R to take in a reef when the boat is overpowered. Each press takes in one more, up to three, and the next shakes them all out.' },
  anchorDepth: { title: 'Anchoring', line: 'The chain reaches 40 m. In deeper water, sail on to the shallows or tie up at a quay or a mooring.' },
  chart: { title: 'The world chart', line: 'Charted regions and your routes are here. Plan a voyage to a harbour, then stand a watch from the pause menu once a vane or course keeper steers.' },
  shipsBoat: { title: 'The ship\'s boat', line: 'At anchor, leave the helm and press E by the boat on deck to lower it. Press E alongside to hoist it aboard again.' },
  // (the guided first hour's own lines, for a player who sailed without it: firsthour.js STEPS tack and dock)
  tack: { title: 'Demelza', line: 'Build a little speed, then turn through the wind until the sail fills on the other side.' },
  dock: { title: 'Demelza', line: 'Sail close, then take the sail off her and row in. She stops soon after you stop rowing.' },
  cold: { title: 'Cold water', line: 'The cold bar fills while you swim here. Get out and warm up by a stove or a fire before it is full. A drysuit slows it.' },
};

