// Tidewright: the angler's hand on the rod in a fight. Pure numbers, no three.js, so node tests can drive it.
// The mouse, a finger or the right stick push the rod over (camera.js rodIn: what the view was turned by; the view itself turns less
// during a fight, so the fish stays in the picture), and it eases back to the middle by itself. On foot and on deck the move keys and
// the left stick do the same: left and right lay it over, back lifts it, forward points it at the fish. At the helm those keys steer.
//   const rodHand = createRodHand();   rodHand.update(dt, on, input { rodIn, keys, camYaw }, bearing to the fish)  ->  .side, .lift (-1..1, fight.js env)
import { held } from './controls-settings.js';

export const HAND = {
  travel: 0.42,       // radians of view travel that lay the rod right over
  travelUp: 0.34,     // the same, up and down
  home: 3.2,          // seconds (time constant) in which a rod nobody moves comes back to the middle
  keyIn: 7, keyOut: 4.5,   // how fast it follows a key, and goes home from one (per second)
  dead: 0.12,         // the middle of its travel does nothing: a small stray movement is no side pressure
};
const clamp1 = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);
const soft = (v) => { const a = Math.abs(v); return a <= HAND.dead ? 0 : Math.sign(v) * (a - HAND.dead) / (1 - HAND.dead); };

export function createRodHand() {
  const h = {
    x: 0, y: 0, side: 0, lift: 0, keyed: false,
    reset() { h.x = h.y = h.side = h.lift = 0; h.keyed = false; },
    update(dt, on, input, bearing) {
      const rin = input?.rodIn, ix = rin ? rin.x : 0, iy = rin ? rin.y : 0;
      if (rin) rin.x = rin.y = 0;                        // taken: camera.js starts adding again
      if (!on) { if (h.x || h.y || h.side || h.lift) h.reset(); return h; }
      const flip = Math.cos((input?.camYaw ?? bearing) - bearing) < -0.15 ? -1 : 1;   // looking back at the angler: right on the screen is left of the line
      const K = input?.keys, kx = K ? (held(K, 'right') ? 1 : 0) - (held(K, 'left') ? 1 : 0) : 0, ky = K ? (held(K, 'back') ? 1 : 0) - (held(K, 'forward') ? 1 : 0) : 0;
      if (kx || ky) h.keyed = true;
      const out = Math.min(1, dt * (h.keyed && !ix && !iy ? HAND.keyOut : 1 / HAND.home));
      if (ix || iy) h.keyed = false;
      if (kx) h.x += (kx - h.x) * Math.min(1, dt * HAND.keyIn); else h.x += ix / HAND.travel - h.x * out;
      if (ky) h.y += (ky - h.y) * Math.min(1, dt * HAND.keyIn); else h.y += iy / HAND.travelUp - h.y * out;
      h.x = clamp1(h.x); h.y = clamp1(h.y);
      h.side = soft(h.x) * flip; h.lift = soft(h.y);
      return h;
    },
  };
  return h;
}
