// Hauling a pot by hand: the line comes in heave by heave while you pull, the pot breaks off the bottom, rises, and is swung over the rail.
//   const h = newHaul(depth, reach)        the haul's own state (pure, no scene)
//   stepHaul(h, pulling, dt) -> event      '' | 'heave' | 'off' (it leaves the bottom) | 'surface' | 'in' (it stands on deck: open it)
//   potPlace(h, pot, rail, deck, out)      where the pot hangs now (any frame of reference, as long as all three share it)
// Used by activities.js (the player's own hauls) and drawn by activities-view.js. activities.haulPot stays a plain call for co-op and the tests.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (u) => u * u * (3 - 2 * u);
export const HAUL = {
  secs: [3, 8], base: 1.8, perM: 0.3,   // s of steady pulling: shortest, longest, and how it grows with the depth of the water
  hauler: 0.65,                         // how much a longer reach (a pot hauler, parts2.js) shortens it: the power of 7 / reach
  beat: 0.76,                           // heaves a second: the character's own hand over hand (character.js 'haul')
  tap: 0.75,                            // s of pulling one press gives, so a pot can be brought in by pressing as well as by holding
  slip: 0.02, slipMost: 0.05,           // the line slides back a little through the hands when you stop, then holds
  stuck: 0.06,                          // the first of the way: the pot sits in the sand and comes off hard
  air: 0.88,                            // from here it is out of the water and weighs twice as much
};
export function haulSecs(depth, reach = 7) { return clamp(HAUL.base + HAUL.perM * Math.max(0, depth), HAUL.secs[0], HAUL.secs[1]) * Math.pow(7 / Math.max(7, reach), HAUL.hauler); }
export function newHaul(depth, reach = 7) { return { u: 0, ph: 0, v: 0, slip: 0, secs: haulSecs(depth, reach), off: false, wet: false, done: false }; }
export function stepHaul(h, pulling, dt) {
  if (h.done || !(dt > 0)) return '';
  dt = Math.min(dt, 0.1); let ev = '';
  if (pulling) {
    const was = Math.floor(h.ph); h.ph += dt * HAUL.beat * 2; h.slip = 0;   // (two hands: two pulls to a beat)
    if (Math.floor(h.ph) !== was) ev = 'heave';
    const pull = Math.pow(Math.sin((h.ph % 1) * Math.PI), 2) * 2, load = h.u < HAUL.stuck ? 0.35 : h.u > HAUL.air ? 0.55 : 1.12;
    h.v += (pull * load / h.secs - h.v) * Math.min(1, dt * 14);
  } else {
    h.v += (0 - h.v) * Math.min(1, dt * 12);
    if (h.off && h.u < HAUL.air && h.slip < HAUL.slipMost) { const s = HAUL.slip * dt * 4; h.slip += s; h.u = Math.max(0, h.u - s); }
  }
  h.u = Math.min(1, h.u + h.v * dt);
  if (!h.off && h.u >= HAUL.stuck) { h.off = true; ev = 'off'; }
  if (!h.wet && h.u >= HAUL.air) { h.wet = true; ev = 'surface'; }
  if (h.u >= 1) { h.done = true; ev = 'in'; }
  return ev;
}
/** pot { x, y, z } where it stood on the bottom; rail { x, y, z } the top of the rail; out { x, z } a unit vector outboard; deck { x, y, z } where it is set down. */
export function potPlace(h, pot, rail, side, deck, sea, res) {
  const hang = 0.55, ox = rail.x + side.x * hang, oz = rail.z + side.z * hang, a = HAUL.air;   // it hangs a little off her side
  if (h.u <= a) {   // up through the water, drawn in under the rail as the line shortens
    const k = h.u / a, w = ss(clamp(k * 1.15, 0, 1));
    res.x = pot.x + (ox - pot.x) * w; res.z = pot.z + (oz - pot.z) * w; res.y = pot.y + (sea - 0.35 - pot.y) * k;
  } else {   // up the side, over the rail and down on the deck
    const k = (h.u - a) / (1 - a), up = ss(clamp(k / 0.5, 0, 1)), over = ss(clamp((k - 0.45) / 0.4, 0, 1)), down = ss(clamp((k - 0.7) / 0.3, 0, 1)), top = Math.max(rail.y + 0.12, sea + 0.5);
    res.x = ox + (deck.x - ox) * over; res.z = oz + (deck.z - oz) * over; res.y = sea - 0.35 + (top - (sea - 0.35)) * up; res.y += (deck.y - res.y) * down;
  }
  return res;
}
/** The rail of a deck at z, port side: rows [z, x, y] (boat.deck.rail). */
export function railAt(rows, z, out = {}) {
  const n = rows.length; let i = 1; while (i < n - 1 && rows[i][0] < z) i++;
  const a = rows[i - 1], b = rows[i], k = clamp((z - a[0]) / ((b[0] - a[0]) || 1), 0, 1);
  out.x = a[1] + (b[1] - a[1]) * k; out.y = a[2] + (b[2] - a[2]) * k; return out;
}
