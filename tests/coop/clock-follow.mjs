// A co-op guest's calendar follows the host's (Phase 14, audit C10; coopclock-rules.js). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/coop/clock-follow.mjs
// The page's own loop is replayed: both clocks advance by a frame (state.js advanceTime), the host publishes its day and
// its ROUNDED time about 18 times a second, the guest reads the last one it got and calls followHostClock. The guest's clock
// is set a little ahead of or behind the host's (any offset under the 5 s tolerance is normal in play) and both are run
// through several midnights. Before the fix 0.3 s ahead gave the guest ten days in one midnight and 0.3 s behind gave none.
import { followHostClock, CLOCK_TOLERANCE } from '../../coopclock-rules.js';
import { DAY_SECONDS as DAY } from '../../state.js';

let fail = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond || !info ? '' : '  ' + (typeof info === 'string' ? info : JSON.stringify(info))}`); if (!cond) fail++; };
const advance = (g, dt) => { g.time += dt; while (g.time >= DAY) { g.time -= DAY; g.day++; } };   // state.js advanceTime
const abs = (g) => g.day * DAY + g.time;

// The old rule, as index.html had it, to show the test catches the fault it was written for.
const oldFollow = (g, hc) => { if (Math.abs(hc.time - g.time) > 5) g.time = hc.time; };

/** Run host and guest for `secs` game seconds. off: the guest's clock minus the host's at the start. Returns what happened. */
function run({ off, secs = DAY * 3, hostDay = 4, guestDay = 4, start = DAY - 30, dt = 1 / 60, lag = 0.12, follow = followHostClock, guestDt = dt }) {
  const host = { day: hostDay, time: start }, guest = { day: guestDay, time: start };
  advance(guest, off < 0 ? DAY + off : off); if (off < 0) guest.day--;
  const link = { off: null }, wire = [];   // wire: [arrives at, clock]
  let sent = -1, t = 0, got = null, worst = 0, back = 0, moved = 0, turns = 0, seen = false;
  const h0 = host.day, g0 = guest.day, D = g0 - h0;
  let lastDay = guest.day;
  for (; t < secs; t += dt) {
    advance(host, dt); advance(guest, guestDt);
    if (t - sent >= 0.055) { sent = t; wire.push([t + lag, { day: host.day, time: Math.round(host.time) }]); }
    while (wire.length && wire[0][0] <= t) got = wire.shift()[1];
    if (got) { const d = follow(guest, got, link, DAY); if (d) moved++; }
    const err = abs(guest) - D * DAY - abs(host);
    if (seen && Math.abs(err) > worst) worst = Math.abs(err);   // (from the first frame after the guest has heard the host)
    if (got) seen = true;
    if (guest.day < lastDay) back++;
    if (guest.day !== lastDay) turns++;
    lastDay = guest.day;
  }
  // turns: how many times the guest's day number changed (each is a "new day" to the game); back: how often it went down
  return { hostDays: host.day - h0, guestDays: guest.day - g0, turns, worst: +worst.toFixed(2), back, moved, timeGap: +(guest.time - host.time).toFixed(2) };
}

// ---- the audit's two cases, old rule and new ----
{
  const a = run({ off: 0.3, follow: (g, hc) => oldFollow(g, hc) }), b = run({ off: -0.3, follow: (g, hc) => oldFollow(g, hc) });
  ok('the old rule fails this test: 0.3 s ahead the guest gains days the host did not', a.guestDays > a.hostDays, a);
  ok('the old rule fails this test: 0.3 s behind the guest loses days', b.guestDays < b.hostDays, b);
}
for (const off of [0.3, -0.3, 0.02, -0.02, 1, -1, 2.5, -2.5, 4, -4]) {
  const r = run({ off });
  ok(`guest ${Math.abs(off)} s ${off > 0 ? 'ahead of' : 'behind'} the host over three midnights: the same three days, never set, never back`,
    r.hostDays === 3 && r.guestDays === 3 && r.turns === 3 && r.worst <= CLOCK_TOLERANCE + 0.01 && r.back === 0 && r.moved === 0, r);
}

// ---- outside the tolerance: set once, day and time together ----
for (const off of [4.9, -4.9, 8, -8, 29, -40]) {   // (4.9 s plus the wire's delay and the rounding is just over the tolerance)
  const r = run({ off });
  ok(`guest ${Math.abs(off)} s ${off > 0 ? 'ahead' : 'behind'}: set to the host once, then the same three days, each given once`,
    r.hostDays === 3 && r.guestDays === 3 && r.turns === 3 && r.back === 0 && r.moved === 1 && Math.abs(r.timeGap) < 1.5 && r.worst <= CLOCK_TOLERANCE + 0.01, r);
}
{
  // ahead by more than the tolerance and already over a midnight the host has not reached: the guest waits at 00:00
  const g = { day: 8, time: 2 }, link = { off: 3 };
  const d = followHostClock(g, { day: 4, time: DAY - 9 }, link, DAY);
  ok('ahead across midnight: the guest waits at the start of its new day, the day is not taken back', g.day === 8 && g.time === 0 && d === -2, { g, d });
  const r = run({ off: 40 });   // 40 s ahead from 30 s before midnight: over midnight at the start
  ok('40 s ahead and over midnight when they meet: the same days from there on, the day number never down', r.guestDays === r.hostDays - 0 && r.back === 0 && Math.abs(r.timeGap) < 1.5, r);
}

// ---- a guest whose own save is on another day keeps its own number and gains the same days ----
{
  const r = run({ off: 0.3, hostDay: 3, guestDay: 41 });
  ok('host on day 3, guest on day 41: both gain three days, the guest keeps its own count', r.hostDays === 3 && r.guestDays === 3 && r.moved === 0, r);
  const g = { day: 41, time: 300 }, link = { off: null };
  followHostClock(g, { day: 3, time: 900 }, link, DAY);
  ok('joining at another time of day: the host\'s time, our own day', g.day === 41 && g.time === 900 && link.off === 38, { g, link });
  const g2 = { day: 41, time: DAY - 10 }, l2 = { off: null };
  followHostClock(g2, { day: 3, time: 12 }, l2, DAY);
  ok('joining just before midnight, the host just after: our next day, not most of a day back', g2.day === 42 && g2.time === 12, { g2, l2 });
  const g3 = { day: 41, time: 10 }, l3 = { off: null };
  followHostClock(g3, { day: 3, time: DAY - 12 }, l3, DAY);
  ok('joining just after midnight, the host just before: the day number does not go down', g3.day === 41 && g3.time === DAY - 12, { g3, l3 });
}

// ---- the host sleeps (its clock jumps to the next morning): the guest gets that day too, once ----
{
  const host = { day: 5, time: 1100 }, guest = { day: 9, time: 1100.3 }, link = { off: null };
  followHostClock(guest, { day: host.day, time: Math.round(host.time) }, link, DAY);
  host.day++; host.time = DAY * 6 / 24;   // state.js sleep()
  const d = followHostClock(guest, { day: host.day, time: Math.round(host.time) }, link, DAY);
  ok('the host sleeps: the guest wakes on its own next day at the same time', guest.day === 10 && guest.time === 300 && d > 0, { guest, d });
  ok('and is then left alone', followHostClock(guest, { day: host.day, time: 300 }, link, DAY) === 0);
}

// ---- the rounded time: the host publishes 1200 just before midnight ----
{
  const g = { day: 8, time: 0.1 }, link = { off: 2 };
  ok('host at day 5, time 1200 (rounded up) and the guest 0.1 s into its next day: left alone', followHostClock(g, { day: 5, time: DAY }, link, DAY) === 0 && g.day === 8 && g.time === 0.1, g);
  const g2 = { day: 7, time: 600 }, l2 = { off: 2 };
  followHostClock(g2, { day: 5, time: DAY }, l2, DAY);
  ok('a set to a rounded 1200 lands on time 0 of the next day, never time 1200', g2.day === 8 && g2.time === 0, g2);
}

// ---- a slow guest frame, a guest whose clock stood still behind a panel ----
{
  const r = run({ off: 0.3, guestDt: 1 / 60 * 0.98 });   // the guest's clock runs 2% slow: it is set now and then, never loses a day
  ok('a guest clock 2% slow: set from time to time, the same three days', r.hostDays === 3 && r.guestDays === 3 && r.moved > 0 && r.worst <= CLOCK_TOLERANCE + 0.2, r);
  const g = { day: 12, time: DAY - 200 }, link = { off: 0 };
  followHostClock(g, { day: 13, time: 150 }, link, DAY);   // the guest stood 350 s behind a panel, across midnight
  ok('a guest that stood still across midnight is set to the host\'s day and time together', g.day === 13 && g.time === 150, g);
}

// ---- a host that sends no day, bad input ----
{
  const g = { day: 4, time: DAY - 1 }, link = { off: null };
  ok('no day on the wire, 2 s apart across midnight: left alone', followHostClock(g, { time: 1 }, link, DAY) === 0 && g.day === 4);
  followHostClock(g, { time: 20 }, link, DAY);
  ok('no day on the wire, 21 s apart across midnight: set the short way, into the next day', g.day === 5 && Math.abs(g.time - 20) < 1e-9, g);
  const g2 = { day: 4, time: 100 };
  ok('a clock that is not a number changes nothing', followHostClock(g2, { day: 4, time: NaN }, { off: null }, DAY) === 0 && followHostClock(g2, null, { off: null }, DAY) === 0 && g2.day === 4 && g2.time === 100);
}

console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
