// Tidewright: the one shared "guided" flag. While the guided first hour (firsthour.js) is running, its one line at a time is the only
// thing asking for attention, so the random world events that would compete with it wait: a boat in trouble (rescues.js), an
// encounter (encounters.js), a fishing-spot, contest or sky announcement (events.js), a contest start (contests.js), a rogue wave
// (rogue.js) or a waterspout (waterspouts.js). Nothing is removed: each module only skips STARTING one while the flag is up, and
// they resume when the hour is finished, skipped or switched off. firsthour.js is the only writer.
//   import { guided, setGuided, oncePerStep } from './hour-flag.js';
//   if (guided()) return;                                   // in a module: hold the event
//   if (oncePerStep('shallow1')) say(...)                   // a warning that may be said once per guided step
// setGuided(on, step) is called every frame by firsthour.js. The holds counter says what was held (the play-through prints it).
let on = false, stepKey = '';
const said = new Set();
export const held = {};   // what was held, by kind, since the page loaded: { rescue: 3, encounter: 12, ... }

export const guided = () => on;
/** Raise or lower the flag. step: the current step's id, so a once-per-step warning is allowed again on the next step. */
export function setGuided(v, step = '') {
  v = !!v; step = v ? String(step || '') : '';
  if (v !== on || step !== stepKey) said.clear();
  on = v; stepKey = step;
}
/** Note that a module held an event of this kind (for the play-through's log). Returns true: `if (guided() && noteHeld('rescue')) return;`. */
export function noteHeld(kind) { held[kind] = (held[kind] | 0) + 1; return true; }
/** True the first time a warning of this key is asked for in the current guided step (always true when not guided). */
export function oncePerStep(key) {
  if (!on) return true;
  if (said.has(key)) return false;
  said.add(key); return true;
}
