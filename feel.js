// Tidewright feel (Phase 14): small feedback for things that already happen, from what the game already knows. It only reads
// other modules and plays a short sound or nudges the view; it changes no rule, number or save.
//
//   const feel = createFeel({ state, cam, damage, player });   feel.update(dt) once a frame (also while paused: it is cheap)
//
//   the hull striking rock, reef, the bottom or a dock (damage.lastHit), while you are aboard   a jolt of the view (cam.nudge)
//
// feel.count holds how often each has fired (tests).

export const FEEL = {
  hitKnots: 12,      // knots of a hit that give the full jolt (damage.js: hits run from about 3 to 12 knots)
  hitMin: 0.25, stormJolt: 0.45,   // the smallest jolt; a storm's knock-down
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function createFeel({ state, cam = null, damage = null, player = null, doc = typeof document !== 'undefined' ? document : null } = {}) {
  const count = { nudge: 0 };
  let t = 0, seenHit = damage?.lastHit ?? null;

  return {
    count,
    update(dt) {
      t += Math.max(0, dt || 0);
      // the hull struck something (damage.js keeps the last hit): a jolt of the view, if you are aboard to feel it
      const h = damage?.lastHit ?? null;
      if (h && h !== seenHit) {
        const aboard = !player || player.mode === 'helm' || player.mode === 'crew';
        if (aboard && cam?.nudge) {
          const k = h.cause === 'storm' ? FEEL.stormJolt : clamp((Number(h.knots) || 0) / FEEL.hitKnots, FEEL.hitMin, 1);
          cam.nudge(k); count.nudge++;
        }
      }
      seenHit = h;
    },
  };
}
