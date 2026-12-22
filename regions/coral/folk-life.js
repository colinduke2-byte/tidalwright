// Tidewright: how the people of the far towns live their day (22 December 2026): Brightwater (village.js) and Ravenhithe (../north/town.js)
// both run on this. Pure but for createNotice's own small memory; no three.js, no home-bound import.
//
//   createDays({ plan, people, days, spot, route, shelters, seaside }) -> days
//     The day a person really lives, laid over people.js `day`: the same walks at the same hours as whereAt (which stays as it was),
//     but at each place they take a spot of their own (spot: a seat, a side of the counter, a place round the fire), and when a storm
//     comes they hurry to the nearest shelter by the same paths, wait it out and go back to what the hour has them doing.
//       days.sense(T, sigmaAt)   once a frame: T the weather clock (weather.time, s: the game clock, the host's for a guest),
//                                sigmaAt(T) how hard the weather is at the town then (weather.at, 0..1), asked once every GRID s
//       days.at(i, h, T, out)    person i at hour h: { x, z, yaw, moving, doing, inside, place, seat, pace, sheltering }
//       days.storms              the storms known now: [{ t0, t1 }] (t1 null: still blowing)
//   Every player sees the same: the storm is read on a fixed grid of the shared weather clock, with one level to start it and a lower
//   one to end it, looking back far enough that somebody who has just arrived works out the same storm, and so the same steps, as
//   somebody who was there from its start. Nothing is saved.
//
//   createNotice({ seed }) -> notice: who turns to look at you, and when (each player's own, as barks are)
//       notice.step(dt, now, people, who)   people: the V records of village.js and town.js; who: { px, pz, foot, bx, bz, boat, catchAt }
//       V.nt { k, want, mode, tx, tz }      k 0..1 how far they have turned; mode 'look' | 'wave' | 'boat'
export const LIFE = {
  secPerHour: 50, day: 1200, walk: 1.2, old: 0.8,   // state.js DAY_SECONDS; the towns' walking pace
  hurry: 2.0,            // m/s to shelter (an old person: 0.8 of it)
  grid: 10,              // s between two looks at the weather
  on: 0.32, off: 0.2,    // the severity (weather.js sigma) that starts a storm (a squall: the first heavy rain or snow, a gale) and the one that ends it
  quiet: 45, back: 240,  // looks: how long it has been quiet before older storms no longer matter; the furthest look back (two days)
  leaveSea: [0, 8], leave: [14, 40],   // s after it starts: people at the water go first, the others after them
  out: [40, 100],        // s after it has eased before they come out again
  stay: 20,              // s indoors at the least
  bench: 0.6, hall: 0.85, // a gathering place counts as this much nearer than it is: people would rather sit it out together
};
const F = (x) => x - Math.floor(x);
const rnd = (a, b, c = 0) => F(Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453);
const between = (r, k) => r[0] + (r[1] - r[0]) * k;
const same = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.z - b.z) < 0.01;
const segD = (p, a, b) => { const dx = b.x - a.x, dz = b.z - a.z, L = dx * dx + dz * dz, t = L > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / L)) : 0; return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t); };
const wrapH = (h) => ((h % 24) + 24) % 24;
export const lenOf = (pts) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); return L; };
function along(pts, d, out) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    if (d <= L || i === pts.length - 1) { const k = L > 1e-6 ? Math.min(1, d / L) : 1; out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k; if (L > 1e-6) out.yaw = Math.atan2(b.x - a.x, b.z - a.z); return i; }
    d -= L;
  }
  out.x = pts[0].x; out.z = pts[0].z; return 1;
}
/** Two ways joined end to start, without walking up a path only to come back down it. seg: the far end of the piece the walker stands on. */
function join(a, b, seg = null) {
  a = a.slice(); let j = 0;
  while (a.length > 1 && j < b.length - 1 && same(a[a.length - 1], b[j]) && same(a[a.length - 2], b[j + 1])) { a.pop(); j++; }
  if (a.length === 2 && j < b.length - 1 && same(a[1], b[j]) && (segD(a[0], b[j], b[j + 1]) < 0.6 || (seg && segD(b[j + 1], a[1], seg) < 0.6))) { a.pop(); j++; }   // already past that corner
  else if (same(a[a.length - 1], b[j])) j++;
  for (; j < b.length; j++) a.push(b[j]);
  return a;
}

export function createDays({ people, days, spot, route, shelters, seaside }) {
  const G = LIFE.grid, H = LIFE.secPerHour, D = LIFE.day;
  const paceOf = people.map((P) => (P.age === 'old' ? LIFE.old : 1));
  const spots = people.map(() => new Map());
  /** The spot person i takes at place `at` doing `doing`: { x, z, face, via, seat, place }, once per place and act. */
  const spotAt = (i, at, doing) => { const id = at === 'home' ? `home:${people[i].home}` : at, key = `${id}|${doing}`, m = spots[i]; let q = m.get(key); if (!q) { q = { via: [], place: id, ...spot(people[i], i, id, doing) }; q.doing = doing; q.inside = doing === 'inside'; m.set(key, q); } return q; };
  /** The way from one spot to another: out along its own steps, by the paths, in along the other's. */
  const way = (a, b) => { if (a === b || same(a, b)) return [a, b]; const out = [a, ...a.via.slice().reverse()], in_ = [...b.via, b]; return a.place === b.place ? [...out, ...in_] : [...out, ...route(a.place, b.place), ...in_]; };
  // each part of each day: where it starts from, the way there, how long it is
  const legs = days.map((day, i) => day.map((q, k) => { let L = null; return { get v() { if (!L) { const p = day[(k - 1 + day.length) % day.length], a = spotAt(i, p.at, p.doing), b = spotAt(i, q.at, q.doing), pts = way(a, b); L = { a, b, pts, L: lenOf(pts) }; } return L; } }; }));
  const partOf = (i, h) => { const d = days[i]; let k = d.length - 1; for (let j = 0; j < d.length; j++) if (d[j].from <= h) k = j; return k; };
  const rest = (q, out) => { out.x = q.x; out.z = q.z; out.yaw = q.face; out.moving = false; out.doing = q.doing; out.inside = q.inside; out.place = q.place; out.seat = q.seat || null; out.pace = 0; return out; };
  const walk = (pts, d, pace, out) => { along(pts, d, out); out.moving = true; out.doing = null; out.inside = false; out.place = null; out.seat = null; out.pace = pace; return out; };
  /** The day with no storm in it: where they are, and (d) how far along which way. */
  function fair(i, h, out, d = null) {
    h = wrapH(h);
    const k = partOf(i, h), V = legs[i][k].v, pace = LIFE.walk * paceOf[i], gone = wrapH(h - days[i][k].from) * H * pace;
    if (d) { d.pts = null; d.at = V.b; }
    if (gone < V.L) { if (d) { d.pts = V.pts; d.gone = gone; d.a = V.a; d.b = V.b; } return walk(V.pts, gone, pace, out); }
    return rest(V.b, out);
  }

  // ---- the storms: levels crossed on the grid
  let storms = [], lastN = null, on = false;
  const push = (n, s) => { if (!on && s >= LIFE.on) { on = true; storms.push({ t0: n * G, t1: null, it: [] }); if (storms.length > 5) storms.shift(); } else if (on && s < LIFE.off) { on = false; storms[storms.length - 1].t1 = n * G; } };
  function sense(T, sigmaAt) {
    const n = Math.floor(T / G); if (n === lastN) return;
    if (lastN !== null && n > lastN && n - lastN < 30) { for (let k = lastN + 1; k <= n; k++) push(k, sigmaAt(k * G)); lastN = n; return; }
    const S = []; let calm = 0;   // the first look, or the clock has jumped (a sleep, a load): back to a long quiet, then forward
    for (let k = n; k > n - LIFE.back && calm < LIFE.quiet; k--) { const s = sigmaAt(k * G); S.push(s); calm = s < LIFE.off ? calm + 1 : 0; }
    storms = []; on = false; for (let q = S.length - 1; q >= 0; q--) push(n - q, S[q]);
    lastN = n;
  }

  // ---- one person in one storm
  const hourAt = (T) => (((T % D) + D) % D) / H;
  const leaveAt = (i, e, d) => e.t0 + (d.sea ? between(LIFE.leaveSea, rnd(i + 1, e.t0 * 0.01)) : between(LIFE.leave, rnd(i + 1, e.t0 * 0.01)));
  const _d = {}, _o = {};
  /** Where person i stands at time T as a way half walked or a spot, with only the first n storms counted. */
  function stateAt(i, T, n) {
    const q = locate(i, T, n);
    if (q) return q.pts ? { pts: q.pts, gone: q.gone, a: q.a, b: q.b } : { at: q.at };
    const d = {}; fair(i, hourAt(T), _o, d); return d.pts ? { pts: d.pts, gone: d.gone, a: d.a, b: d.b } : { at: d.at };
  }
  const shelterSpots = people.map((P, i) => { let s = null; return () => s || (s = shelters(P, i).map(([at, doing, k]) => ({ q: spotAt(i, at, doing), k }))); });
  function plan(i, n) {
    const e = storms[n], hit = e.it[i]; if (hit) return hit;
    const pace = LIFE.hurry * paceOf[i];
    const s0 = stateAt(i, e.t0, n), at0 = s0.pts ? s0.b.place : s0.at.place, a = leaveAt(i, e, { sea: seaside.has(at0) });
    const s = stateAt(i, a, n); let best = null;
    const starts = [];
    if (s.pts) {
      const p = { x: 0, z: 0 }, k = along(s.pts, s.gone, p), A = s.pts[k - 1], B = s.pts[k];
      starts.push([[p, ...s.pts.slice(0, k).reverse()], s.a, B], [[p, ...s.pts.slice(k)], s.b, A]);
    }
    if (!s.pts && s.at.inside) best = { q: s.at, pts: [s.at, s.at], L: 0 };   // asleep, or already in out of it
    else for (const { q, k } of shelterSpots[i]()) {
      if (!s.pts) { const pts = way(s.at, q), L = lenOf(pts); if (!best || L * k < best.c) best = { q, pts, L, c: L * k }; }
      else for (const [pre, end, seg] of starts) { const pts = join(pre, way(end, q), seg), L = lenOf(pts); if (!best || L * k < best.c) best = { q, pts, L, c: L * k }; }
    }
    return (e.it[i] = { a, pace, q: best.q, pts: best.pts, L: best.L, from: s, in: a + best.L / pace, out: null });
  }
  /** The way back: to the first part of the day they can be in time for. */
  function planOut(i, n, it) {
    const e = storms[n], b = Math.max(e.t1 + between(LIFE.out, rnd(i + 1, e.t0 * 0.013, 5)), it.in + LIFE.stay), pace = LIFE.walk * paceOf[i], day = days[i], k0 = partOf(i, hourAt(b));
    let end = b - wrapH(hourAt(b) - day[k0].from) * H;   // when the part begins (absolute)
    for (let j = 0; j < day.length; j++) {
      const k = (k0 + j) % day.length, to = legs[i][k].v.b, start = end; end = start + (day.length < 2 ? 24 : wrapH(day[(k + 1) % day.length].from - day[k].from) || 24) * H;
      const pts = way(it.q, to), L = lenOf(pts), arr = b + L / pace;
      if (arr <= end || j === day.length - 1) return { b, pace, pts, L, arr, to, done: Math.min(end, Math.max(arr, start + legs[i][k].v.L / pace)) };
    }
  }
  /** Where the storms have person i at T: { pts, gone, a, b } on the way, { at } waiting, or null when they are at their ordinary day. */
  function locate(i, T, n = storms.length) {
    for (let k = n - 1; k >= 0; k--) {
      const e = storms[k]; if (T < e.t0) continue;
      const it = plan(i, k); if (T < it.a) { continue; }
      if (T < it.in) return { pts: it.pts, gone: (T - it.a) * it.pace, a: it.from.at || it.from.a, b: it.q, pace: it.pace, hurry: true };
      if (e.t1 === null) return { at: it.q, wait: true };
      const o = it.out || (it.out = planOut(i, k, it));
      if (T < o.b) return { at: it.q, wait: true };
      if (T < o.arr) return { pts: o.pts, gone: (T - o.b) * o.pace, a: it.q, b: o.to, pace: o.pace };
      if (T < o.done) return { at: o.to };
      return null;
    }
    return null;
  }
  function at(i, h, T, out = {}) {
    out.sheltering = false;
    if (storms.length && T !== null) {
      const q = locate(i, T);
      if (q) { out.sheltering = !!(q.wait || q.hurry); return q.pts ? walk(q.pts, q.gone, q.pace, out) : rest(q.at, out); }
    }
    return fair(i, h, out);
  }
  return { sense, at, fair, spotAt, way, legs, plan, get storms() { return storms; }, reset() { storms = []; lastN = null; on = false; } };
}

/** A live weather reading for sense(): the severity at (x, z) at weather time T, or the forced kind's (weather.force, Creative and tests). */
const FORCED = { calm: 0, breezy: 0.18, squall: 0.42, storm: 0.85, fog: 0 };   // weather.js FORCE
export const severity = (weather, x, z) => (T) => (weather.forced ? FORCED[weather.forced] ?? 0 : weather.at(x, z, T).sigma);

/** A day (people.js) with a meal put into it: [from, to, place, doing] cuts into whatever part it falls in, which goes on after it. */
export function withMeal(day, meal) {
  if (!meal) return day;
  const [f, t, at, doing = null] = meal, out = [], cur = day.filter((q) => q.from <= f).pop() || day[day.length - 1];
  for (const q of day) if (q.from < f) out.push(q);
  out.push({ from: f, at, doing });
  const after = day.filter((q) => q.from > f && q.from <= t).pop() || cur; out.push({ ...after, from: t });
  for (const q of day) if (q.from > t) out.push(q);
  return out;
}
/** n places round (x, z), r out, from the side `face` looks to outward and back again (k 0 the middle, then either side), `step` rad apart. */
export const ringSpot = (c, r, face, k, step) => { const a = face + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r; return { x, z, face: Math.atan2(c.x - x, c.z - z) }; };
/** Whose turn it is to talk where people sit together: about one in four, the turn passing every few seconds of the shared clock. */
export const talksNow = (i, T) => rnd(i + 3, Math.floor(T / 6 + i * 0.37)) < 0.24;

// ---------------------------------------------------------------------------------------------------------------------------------
// noticing you
// ---------------------------------------------------------------------------------------------------------------------------------
export const NOTICE = {
  r: 5.5,                   // m: you on foot
  boatR: 16, boatOff: 45,   // m from them: a boat coming alongside; she must have been this far off before they look up for her again
  boatV: 3.5,               // m/s: she is coming in, not sailing by
  catchR: 11, catchKg: 8,   // m, kg: a big catch landed near them (bark-rules.js bigKg)
  most: 2, gap: 0.7,        // how many look at once (a boat or a catch: two more), s between two of them starting
  wait: [0.15, 1.4], hold: [2.2, 4.4], rest: [16, 40],   // s: before they look up, how long they look, before the same person does again
  keen: 0.72, wave: 0.3,    // the share of people who look at all, and of those looks with a lifted hand
  inK: 3.2, outK: 2.6,      // 1/s: turning and turning back
};
export const newNotice = (i) => ({ k: 0, on: false, mode: 'look', wave: false, until: 0, next: 0, at: 0, tx: 0, tz: 0, i });
export function createNotice({ seed = 1 } = {}) {
  let last = -1e9, n = 0, wasFar = true, lastCatch = 0, tick = 0, live = 0;
  const r = () => rnd(seed, ++n, 11);
  function start(N, now, mode, tx, tz) {
    const T = NOTICE; N.on = true; N.mode = mode; N.tx = tx; N.tz = tz; N.at = now; N.wave = mode === 'boat' ? r() < 0.6 : mode === 'catch' ? r() < 0.5 : r() < T.wave;
    N.until = now + between(T.hold, r()); N.next = N.until + between(T.rest, r()); last = now; live++;
  }
  return {
    get live() { return live; },
    step(dt, now, people, who) {
      const T = NOTICE; let boatIn = false, caught = false;
      tick -= dt;
      const look = tick <= 0; if (look) tick = 0.2;
      live = 0;
      for (const V of people) {
        const N = V.nt, ok = V.visible && !V.inside && !V.moving && !(V.talkT > 0);
        if (N.on && (!ok || now > N.until)) { N.on = false; if (!ok) N.next = Math.max(N.next, now + 4); }   // (never over a talk)
        if (N.on) { live++; if (N.mode === 'boat') { if (who.boat) { N.tx = who.bx; N.tz = who.bz; } } else { N.tx = who.px; N.tz = who.pz; } }
        const g = N.on ? 1 : 0; if (N.k !== g) { N.k += Math.sign(g - N.k) * Math.min(Math.abs(g - N.k), dt * (g ? T.inK : T.outK)); }
      }
      if (!look) return;
      // a boat: near somebody by the water, slow, and not one that has lain there all the while
      if (who.boat) {
        let d = 1e9; for (const V of people) if (V.quay) d = Math.min(d, Math.hypot(V.x - who.bx, V.z - who.bz));
        if (d > T.boatOff) wasFar = true; else if (wasFar && d < T.boatR && who.bv < T.boatV) boatIn = true;
      }
      if (who.catchAt > lastCatch) { caught = now - who.catchAt < 4; if (!caught) lastCatch = who.catchAt; }
      const cap = T.most + (boatIn || caught ? 2 : 0);
      if (live >= cap || now - last < T.gap) return;
      let seen = 0;
      for (const V of people) {
        const N = V.nt; if (N.on || !V.visible || V.inside || V.moving || V.talkT > 0) continue;
        if (boatIn && V.quay && Math.hypot(V.x - who.bx, V.z - who.bz) < T.boatR + 6) { if (N.boat === undefined || now - N.boat > 60) { seen++; N.boat = now; if (rnd(seed, N.i, 2) < 0.85) { start(N, now, 'boat', who.bx, who.bz); return; } } continue; }
        if (!who.foot) { N.near = 0; continue; }
        const d = Math.hypot(V.x - who.px, V.z - who.pz);
        if (caught && d < T.catchR && !(N.caught >= who.catchAt)) { N.caught = who.catchAt; start(N, now, 'catch', who.px, who.pz); return; }
        if (d > T.r) { N.near = 0; continue; }
        if (!N.near) { N.near = now + between(T.wait, r()); N.keen = rnd(seed, N.i, 3) < T.keen || r() < 0.25; continue; }   // you have just come up: a moment first
        if (N.keen && now > N.near && now > N.next) { start(N, now, 'look', who.px, who.pz); return; }
      }
      if (boatIn && !seen) wasFar = false;   // everybody by the water has had their look
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// drawing them: the same for both towns (village.js and town.js call live() and then pose() for each person, each frame)
// ---------------------------------------------------------------------------------------------------------------------------------
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const sstep = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const newLife = (i, P) => ({ nt: newNotice(i), sit: 0, ox: 0, oz: 0, bx: 0, bz: 0, seen: false, turn: 0, head: 0, wave: 0, quay: false, stiff: (P.look?.pieces || []).some((q) => q === 'specs' || q === 'pipe'), cane: (P.look?.pieces || []).includes('cane') });
/** Where person V is drawn this frame, from where their day has them (w, days.at): onto and off a seat, no jump when a talk held them up or the clock was set, and turned a little to whoever they have noticed. */
export function live(V, w, dt, player) {
  const s = w.seat, on = s && !w.moving && V.talkT <= 0;
  if (V.talkT > 0) {
    V.talkT -= dt; V.x = V.hold.x; V.z = V.hold.z; V.moving = false; V.seen = false;
    if (player && V.sit < 0.5) V.yaw += wrapPi(Math.atan2(player.position.x - V.x, player.position.z - V.z) - V.yaw) * Math.min(1, dt * 4);
    V.held = true;
  } else {
    const yaw = on ? s.yaw : w.yaw; V.yaw += wrapPi(yaw - V.yaw) * Math.min(1, dt * (w.moving ? 8 : 3));
    if (on) { if (!V.seen || Math.abs(wrapPi(yaw - V.yaw)) < 0.7) V.sit = V.seen ? Math.min(1, V.sit + dt * 1.7) : 1; } else V.sit = 0;
    const k = s ? sstep(V.sit) : 0, bx = s ? w.x + (s.x - w.x) * k : w.x, bz = s ? w.z + (s.z - w.z) * k : w.z;
    if (V.held) { V.ox = V.x - bx; V.oz = V.z - bz; V.held = false; }
    else if (V.seen) { const jx = V.bx - bx, jz = V.bz - bz; if (Math.hypot(jx, jz) > 0.05 + 3 * dt * (w.pace || 0.6)) { V.ox += jx; V.oz += jz; } }
    if (Math.hypot(V.ox, V.oz) > 9) { V.ox = V.oz = 0; } else if (V.ox || V.oz) { const f = Math.max(0, 1 - dt * 1.8); V.ox *= f; V.oz *= f; if (Math.abs(V.ox) + Math.abs(V.oz) < 0.004) V.ox = V.oz = 0; }
    V.bx = bx; V.bz = bz; V.seen = true; V.x = bx + V.ox; V.z = bz + V.oz; V.moving = w.moving;
  }
  V.inside = w.inside && V.talkT <= 0; V.doing = w.doing;
}
/** What they do with their hands now: their work, a turn at talking where people sit or stand together, or a pause to look at you. ground(act): it stands at something (a stool, a trestle), which must not vanish. */
export function actOf(V, w, i, T, ground) {
  const N = V.nt; let act = w.moving ? null : w.doing, talk = false;
  if (act === 'inside') act = null;
  if (act === 'listen') { talk = !N.on && T !== null && talksNow(i, T); if (w.seat && !talk) act = null; }
  if (N.k > 0.05 && !(act && ground(act)) && !w.moving) { if (N.mode === 'boat' && !N.wave) act = 'watch'; else if (N.wave || N.mode !== 'look') { act = null; talk = false; } }
  V.act = act; V.chat = talk; return act;
}
export const WAVE = [-1.1, -0.9, -0.35, -2.0];   // rad: the shoulder's x, y, z and the elbow of a lifted hand
/** After folk-acts.js has posed them: the head and shoulders toward you, a lifted hand. */
export function pose(V, dt, t, yaw0, ground) {
  const N = V.nt, k = sstep(N.k), work = V.act && ground(V.act), rig = V.rig;
  if (V.fa && V.fa.act === 'watch' && V.nt.on && N.mode === 'boat' && !N.up) { V.fa.u = ((Math.PI / 2 - V.fa.seed) / 0.3 % 20.94 + 20.94) % 20.94; N.up = true; } else if (!N.on) N.up = false;   // the hand goes up to shade the eyes at once
  let head = 0;
  if (k > 0) { const rel = wrapPi(Math.atan2(N.tx - V.x, N.tz - V.z) - yaw0), body = work || V.sit > 0.3 || V.moving ? 0 : clamp(rel, -2.4, 2.4) * (V.stiff ? 0.85 : 0.6); V.turn = body * k; head = V.stiff ? 0 : clamp(rel - body, -1.1, 1.1) * k; if (V.anim.st && 'lookTY' in V.anim.st) { V.anim.st.lookTY = 0; V.anim.st.lookAt = 0.6; } } else V.turn = 0;
  if (head) { rig.neck.rotation.y += 0.4 * head; rig.head.rotation.y += 0.55 * head; if (!work && V.act !== 'knead') rig.chest.rotation.y += 0.12 * head; }
  const up = k > 0 && N.wave && !work && !V.cane && !V.moving ? 1 : 0; V.wave += (up - V.wave) * Math.min(1, dt * 5);
  if (V.wave > 0.01) { const q = sstep(V.wave), A = rig.R, sw = Math.sin(t * 7); A.sh.rotation.x += (WAVE[0] - A.sh.rotation.x) * q; A.sh.rotation.y += (WAVE[1] + 0.22 * sw - A.sh.rotation.y) * q; A.sh.rotation.z += (WAVE[2] - A.sh.rotation.z) * q; A.el.rotation.x += (WAVE[3] - A.el.rotation.x) * q; }   // the hand up beside the head, the elbow low and bent, going to and fro
}
/** Who and what the townsfolk may notice: the player on foot, their boat, a big catch just landed. */
export function watchFor(ctx) {
  const { player = null, boat = null, state = null } = ctx, who = { px: 0, pz: 0, foot: false, boat: false, bx: 0, bz: 0, bv: 0, catchAt: -1e9 };
  let now = 0; const off = state && state.on ? state.on('catch', (item) => { if (item && +(item.weight ?? item.kg) >= NOTICE.catchKg) who.catchAt = now; }) : null;
  return { who, dispose: () => { if (typeof off === 'function') off(); },
    read(t) { now = t; if (player) { who.px = player.position.x; who.pz = player.position.z; who.foot = !player.mode || player.mode === 'walk'; } const b = boat && boat.position; who.boat = !!b; if (b) { who.bx = b.x; who.bz = b.z; who.bv = Math.abs(+boat.speed || 0); } return who; } };
}
