// Tidewright: the counted pause (Phase 14). The game is paused while anybody holds it; nobody saves and puts back a flag.
//
//   pauseHold(state, 'market-sleep', () => sleeping)   take a hold under your own name (taking it twice is one hold)
//   pauseRelease(state, 'market-sleep')                give it back (giving back a hold you do not have does nothing)
//   state.paused                                       true while at least one live hold is left (read it as before)
//
// Why: every panel used to write `wasPaused = state.paused; state.paused = true` and put `wasPaused` back on closing. Two
// of those that overlapped out of order left the game frozen with nothing open (Esc on the "slept until morning" card: the
// menu remembered "paused", the card let go under it, the menu put "paused" back for good). With holds the order cannot
// matter: each holder only ever gives back its own.
//
// The third argument is optional: a function that says whether the holder still stands (its panel is open, its card is up).
// A hold whose function says no is dropped the next time state.paused is read, so a holder that forgot to release, or was
// torn down by a load, cannot freeze the game either.
//
// Writing the flag still works, for tests and the console: `state.paused = true` takes a hold named '(set)', and
// `state.paused = false` drops every hold (run now, whatever is open). Game code does not write it (tests/pause/holds.mjs
// checks the source for that).
//
// state.js is not changed: the first hold on a state object turns its `paused` into this accessor. A plain object with a
// `paused` field (a test's stand-in) works the same way; one whose `paused` is already a getter and setter of its own keeps
// them, and the count is written through its setter after every hold and release.

const REG = new WeakMap();   // state -> Map(name -> alive function or null)
const MIRROR = new WeakSet();   // states whose `paused` is their own accessor: the count is written to it after each change

function holdsOf(state) {
  let h = REG.get(state);
  if (h) return h;
  h = new Map();
  REG.set(state, h);
  const d = Object.getOwnPropertyDescriptor(state, 'paused');
  if (d && (d.get || d.set)) { MIRROR.add(state); return h; }   // the object has its own accessor (a test's stand-in): write through it
  const was = !!state.paused;
  Object.defineProperty(state, 'paused', {
    configurable: true, enumerable: true,
    get() { return live(h) > 0; },
    set(v) { if (v) h.set('(set)', null); else h.clear(); },
  });
  if (was) h.set('(set)', null);   // paused by a plain write before the first hold: that stays, as a hold of its own
  return h;
}
const mirror = (state, h) => { if (MIRROR.has(state)) state.paused = live(h) > 0; };
function live(h) {
  for (const [who, alive] of h) {
    if (!alive) continue;
    let ok = true;
    try { ok = !!alive(); } catch (e) { ok = false; }
    if (!ok) h.delete(who);
  }
  return h.size;
}

/** Pause the game under the name `who` until pauseRelease(state, who). `alive` (optional): false once the holder is gone. */
export function pauseHold(state, who, alive = null) {
  if (!state || !who) return;
  const h = holdsOf(state);
  h.set(String(who), typeof alive === 'function' ? alive : null);
  mirror(state, h);
}
/** Give back the hold named `who`. The game runs again when no hold is left. */
export function pauseRelease(state, who) {
  if (!state || !who) return;
  const h = REG.get(state);
  if (h && h.delete(String(who))) mirror(state, h);
}
/** True while `who` holds the pause. */
export function pauseHeld(state, who) { const h = state && REG.get(state); return !!h && live(h) > 0 && h.has(String(who)); }
/** The names holding the pause now (for tests and bug reports). */
export function pauseHolders(state) { const h = state && REG.get(state); if (!h) return state && state.paused ? ['(set)'] : []; live(h); return [...h.keys()]; }
