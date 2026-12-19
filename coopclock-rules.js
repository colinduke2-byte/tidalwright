// Tidewright: how a co-op guest's calendar follows the host's (Phase 14). Pure rules, no DOM: tests/coop/clock-follow.mjs.
//
// A guest keeps its own save's day number (net.js sharedDay gives the host's where everyone must agree), but its clock runs
// on the host's: the same time of day, and a new day exactly when the host has one. The guest counts day and time as ONE
// number, (day * daySec + time), and compares that with the host's plus a whole number of days fixed when the two first
// meet. Comparing the time of day alone went wrong at midnight: 0.3 s ahead of the host the guest was pulled back across
// midnight again and again (ten days in one night), 0.3 s behind it never got its new day.
//
//   const link = { off: null };                     one per page; set link.off = null when the session ends
//   followHostClock(state.g, hostClock, link, DAY_SECONDS)   once per frame on a guest, after its own clock has advanced
//
// Inside the tolerance the guest's own clock is left alone (it runs smoothly and turns the day itself, once). Outside it
// (a join, a sleep, a long frame, a panel that stopped the guest's clock) day and time are set together. A guest's day
// number never goes down within a session.

export const CLOCK_TOLERANCE = 5;   // seconds of game time a guest may be off the host before it is set (as before)

/** g: { day, time } (changed in place); hc: the host's { day, time }; link: { off }; daySec: state.js DAY_SECONDS.
 *  Returns the seconds the guest's clock was moved (0: left alone). */
export function followHostClock(g, hc, link, daySec, tol = CLOCK_TOLERANCE) {
  if (!g || !hc || !link || !(daySec > 0) || !Number.isFinite(hc.time) || !Number.isFinite(g.time) || !Number.isFinite(g.day)) return 0;
  if (!Number.isInteger(hc.day)) {   // a host that sends no day: follow the time of day the short way round midnight
    let d = hc.time - g.time;
    if (d > daySec / 2) d -= daySec; else if (d < -daySec / 2) d += daySec;
    if (Math.abs(d) <= tol) return 0;
    set(g, g.day * daySec + g.time + d, daySec);
    return d;
  }
  const H = hc.day * daySec + hc.time, G = g.day * daySec + g.time;
  if (!Number.isInteger(link.off)) {
    // First meeting: keep our own day and take the host's time of day. Only when that would put us back most of a day (we
    // are just before midnight, the host just after) is it the host's next day: our day number never goes down.
    link.off = g.day - hc.day;
    if (H + link.off * daySec - G < -daySec / 2) link.off += 1;
  }
  const T = H + link.off * daySec, d = T - G;
  if (Math.abs(d) <= tol) return 0;
  if (d < 0 && d > -daySec / 2 && Math.floor(T / daySec) < g.day) {
    // We are ahead and already past a midnight the host has not reached. Going back would undo our new day and then give
    // it again (two "new day"s to everything that watches the day). Wait at the start of our day until the host arrives.
    const back = -g.time; g.time = 0;
    return back;
  }
  set(g, T, daySec);
  return d;
}
function set(g, abs, daySec) {
  const day = Math.floor(abs / daySec);
  g.day = day; g.time = abs - day * daySec;
}
