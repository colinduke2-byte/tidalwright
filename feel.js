// Tidewright feel (Phase 14): small feedback for things that already happen, from what the game already knows. It only reads
// other modules and plays a short sound or nudges the view; it changes no rule, number or save.
//
//   const feel = createFeel({ state, cam, damage, player });   feel.update(dt) once a frame (also while paused: it is cheap)
//
//   the hull striking rock, reef, the bottom or a dock (damage.lastHit), while you are aboard   a jolt of the view (cam.nudge)
//   money in (a sale, a reward, a find sold)   a few coin clinks (sfx.coins(true)); money out (a purchase, a fee): one softer clink
//   a skill's new title, a journal toast, an achievement toast   a short soft chime (sfx.chime; three notes for an achievement)
//   the anchor reaching the bottom and biting, while you are aboard   a line on screen (ANCHOR_HOLDS); ocean.js already clunks
//
// A loaded or new game sets the purse without a sound. feel.count holds how often each has fired (tests).
import { sfx } from './sfx.js';

export const ANCHOR_HOLDS = 'The anchor is holding.';

export const FEEL = {
  chimeGap: 0.6,     // s: two toasts at once chime once
  coinGap: 0.12,     // s: coin sounds closer together than this are one sound (a sale of many fish emits once anyway)
  hitKnots: 12,      // knots of a hit that give the full jolt (damage.js: hits run from about 3 to 12 knots)
  hitMin: 0.25, stormJolt: 0.45,   // the smallest jolt; a storm's knock-down
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function createFeel({ state, cam = null, damage = null, player = null, boat = null, doc = typeof document !== 'undefined' ? document : null } = {}) {
  const count = { coinsIn: 0, coinsOut: 0, chime: 0, nudge: 0, anchor: 0 };
  let anc = boat?.anchorState ?? 'up';
  let chimeAt = -9, jEl = null, aEl = null, jOn = false, aOn = false;
  function chime(k = 0.5) { if (t - chimeAt < FEEL.chimeGap) return; chimeAt = t; count.chime++; try { sfx.chime(k); } catch (e) { /* sound is a nicety */ } }
  let t = 0, seenHit = damage?.lastHit ?? null, money = Number.isFinite(state?.g?.money) ? state.g.money : null, syncing = false, coinAt = -9;

  if (state?.on) {
    state.on('load', () => { syncing = true; });   // the 'money' that follows a load or a new game is the purse being set, not a sale
    state.on('money', (m) => {
      const was = money; if (Number.isFinite(m)) money = m;
      if (syncing || was === null || !Number.isFinite(m)) { syncing = false; return; }
      const d = m - was; if (!d || t - coinAt < FEEL.coinGap) return;
      coinAt = t;
      if (d > 0) count.coinsIn++; else count.coinsOut++;
      try { sfx.coins(d > 0); } catch (e) { /* sound is a nicety */ }
    });
    state.on('skill', () => chime(0.55));   // skills.js: a new title (it also says so on screen)
  }

  return {
    count,
    update(dt) {
      t += Math.max(0, dt || 0);
      // toasts that already show: the journal's (journal.js) and an achievement's (achievements.js). Chime as one appears.
      if (doc) {
        if (!jEl) jEl = doc.querySelector('.twj-toast');
        if (!aEl) aEl = doc.querySelector('.twach-toast');
        const j = !!jEl && jEl.classList.contains('on'), a = !!aEl && !aEl.hidden;
        if (a && !aOn) chime(1); else if (j && !jOn) chime(0.4);
        jOn = j; aOn = a;
      }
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
      // the anchor on the bottom: 'dropping' becomes 'set' (a loaded game puts it straight to 'set', which says nothing)
      const as = boat?.anchorState ?? 'up';
      if (as === 'set' && anc === 'dropping' && (!player || player.mode === 'helm' || player.mode === 'crew')) { count.anchor++; player?.say?.(ANCHOR_HOLDS); }
      anc = as;
    },
  };
}
