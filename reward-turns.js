// Tidewright: rewards take turns. A finished job, an achievement and a finished set often come out of one act (a delivery, a landfall), and
// their notices stand in different corners of the screen: shown together none is read, and two of one kind overwrote each other.
//   turns.take(show, ms, owner)   show() now when nothing is up, else when the ones before it have had their time
//   turns.hold(ms)                another notice of its own (the journal's queue) is up for ms: the next one waits, HOLD_MAX at most
//   turns.busy()                  one is up, or waiting
//   turns.drop(owner)             forget what this owner has waiting (a game is loaded)
// Nothing is lost and nothing is new: the same notices, one after another. Timed in real time, as the notices are.
export const GAP = 300, HOLD_MAX = 4000;
export function createTurns({ now = () => Date.now(), later = (fn, ms) => setTimeout(fn, ms), stop = (t) => clearTimeout(t) } = {}) {
  const q = []; let until = 0, timer = null;
  const wake = () => { if (timer != null) stop(timer); timer = q.length ? later(run, Math.max(0, until - now())) : null; };
  function run() {
    timer = null; if (now() < until) { wake(); return; }
    const n = q.shift(); if (!n) return;
    until = now() + n.ms + GAP; try { n.show(); } catch (e) { /* a notice never stops the game */ }
    wake();
  }
  return {
    take(show, ms, owner = '') { q.push({ show, ms, owner }); if (q.length === 1 && now() >= until) run(); else if (timer == null) wake(); },
    hold(ms) { until = Math.max(until, now() + Math.min(ms, HOLD_MAX)); if (q.length) wake(); },
    busy: () => q.length > 0 || now() < until,
    drop(owner) { for (let i = q.length - 1; i >= 0; i--) if (q[i].owner === owner) q.splice(i, 1); wake(); },
    get waiting() { return q.length; },
  };
}
export const turns = createTurns();
