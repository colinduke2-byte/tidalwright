// Tidewright Phase 7: the rules of the town barks, pure (no three.js, no page), so a node test can run them (tests/barks/node.mjs).
//   activeSituations(ctx)     which situations hold now: [{ id, w }]   ctx: { hour, kind, rain, storm, events: { newboat, bigcatch, rescue } }
//   createBarkBook({ rng })   .next(role, sit) the next line: random, no repeat until that role's lines for that situation run out
//   createBarker({ rng, ... }) .tryBark(who, role, now, ctx): { sit, line } | null     one line per person per COOLDOWN seconds
import { BARKS } from './barks-data.js';

// Every number the barks use, in one place.
export const TUNE = {
  range: 6.5,            // metres from the person: the player must come this close
  cooldown: 90,          // seconds before the same person may speak again
  gap: 2.5,              // seconds between any two barks (two people never speak at once)
  show: 6,               // seconds a line stays up
  events: { newboat: 240, bigcatch: 150, rescue: 420 },   // seconds an event stays worth a remark (game-play seconds)
  bigKg: 8,              // a catch this heavy (kg) is a big catch (villagers.js TUNE.bigCatchKg is the same number)
  rainAt: 0.15,          // weather.state.rain above this is rain
  stormAt: 0.25,         // weather.state.storm above this, or a squall or storm, is a storm warning
  // how likely each situation is to be the one a person remarks on, when several hold at once
  weight: { newboat: 5, bigcatch: 5, rescue: 5, storm: 4, rain: 3, breeze: 2, calm: 2, dawn: 2, midday: 2, dusk: 2, night: 2, any: 1 },
  // hour bands (game hours): [from, to), a band may wrap past midnight
  hours: { dawn: [5, 8], midday: [11, 14], dusk: [17.5, 20.5], night: [21, 5] },
};

const inBand = (h, [a, b]) => (a <= b ? h >= a && h < b : h >= a || h < b);

export function activeSituations(ctx, T = TUNE) {
  const out = [], on = (id) => out.push({ id, w: T.weight[id] });
  const ev = ctx.events || {};
  for (const id of ['newboat', 'bigcatch', 'rescue']) if (ev[id]) on(id);
  const stormy = ctx.kind === 'squall' || ctx.kind === 'storm' || ctx.storm > T.stormAt;
  if (stormy) on('storm');
  else if (ctx.rain > T.rainAt) on('rain');
  else if (ctx.kind === 'breezy') on('breeze');
  else if (ctx.kind === 'calm') on('calm');
  const h = ((ctx.hour % 24) + 24) % 24;
  for (const id of ['dawn', 'midday', 'dusk', 'night']) if (inBand(h, T.hours[id])) on(id);
  on('any');
  return out;
}

/** Lines a role has for a situation: [] for none. */
export const linesOf = (role, sit) => (BARKS[role] && BARKS[role][sit]) || [];

export function createBarkBook({ rng = Math.random, data = BARKS } = {}) {
  const bag = new Map(), last = new Map();
  return {
    /** The next line for this role in this situation: a shuffled bag, so none repeats until all have been said. */
    next(role, sit) {
      const lines = data[role] && data[role][sit]; if (!lines || !lines.length) return null;
      const key = role + '/' + sit;
      let b = bag.get(key);
      if (!b || !b.length) {
        b = lines.map((_, i) => i);
        for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
        // a fresh round must not open with the line that closed the last one
        if (b.length > 1 && b[b.length - 1] === last.get(key)) { const j = Math.floor(rng() * (b.length - 1)); [b[b.length - 1], b[j]] = [b[j], b[b.length - 1]]; }
        bag.set(key, b);
      }
      const i = b.pop(); last.set(key, i);
      return lines[i];
    },
    left(role, sit) { const b = bag.get(role + '/' + sit); const n = (data[role] && data[role][sit] || []).length; return b ? b.length : n; },
    reset() { bag.clear(); last.clear(); },
  };
}

export function createBarker({ rng = Math.random, tune = TUNE, data = BARKS } = {}) {
  const book = createBarkBook({ rng, data });
  const spoke = new Map();       // who -> time of their last line
  const heard = new Map();       // who -> { event id -> stamp of the event they last remarked on }
  let lastAny = -Infinity;
  const pickSit = (list) => {
    let sum = 0; for (const s of list) sum += s.w;
    let r = rng() * sum;
    for (const s of list) { r -= s.w; if (r < 0) return s.id; }
    return list[list.length - 1].id;
  };
  return {
    book,
    ready(who, now) { return now - (spoke.get(who) ?? -Infinity) >= tune.cooldown && now - lastAny >= tune.gap; },
    /** ctx.events[id] is the stamp of that event (a number) or falsy; each person remarks on each event once. */
    tryBark(who, role, now, ctx) {
      if (!this.ready(who, now)) return null;
      const seen = heard.get(who) || heard.set(who, {}).get(who);
      const ev = {}; for (const id of ['newboat', 'bigcatch', 'rescue']) ev[id] = !!(ctx.events && ctx.events[id]) && ctx.events[id] !== seen[id];
      const list = activeSituations({ ...ctx, events: ev }, tune).filter((s) => (data[role] && data[role][s.id] || []).length);
      if (!list.length) return null;
      const sit = pickSit(list), line = book.next(role, sit);
      if (!line) return null;
      if (ev[sit]) seen[sit] = ctx.events[sit];
      spoke.set(who, now); lastAny = now;
      return { sit, line };
    },
    reset() { book.reset(); spoke.clear(); heard.clear(); lastAny = -Infinity; },
  };
}
