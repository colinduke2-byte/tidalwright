// Tidewright: friendly contests in co-op (Phase 8, agent contests). In a game with friends the host can call a contest: the
// biggest fish, the most kinds of fish, or a race to a named fishing spot. Everyone sees the same clock and the same board; a
// small prize is paid to each winner by their own game. There is also a standing catch board (best fish and fish caught in
// this game) that is always open in the panel.
//
//   const contests = createContests({ state, net, coop, boat, player, menu, modes });   // after coophome (index.html)
//   contests.update(dt)                     once per frame of play, next to coopTrade.update
//   contests.start(kind, opts)              host only: kind 'biggest' | 'species' | 'race'; opts { mark: spot id, minutes }
//   contests.stop()                         host only: ends the contest now with the board as it stands
//   contests.open() / close() / isOpen      the Contests panel (pause menu: Contests, in a game with friends)
//   contests.current() / board() / standing()   what is running, the live board, the standing catch board
//
// THE RULES (also in the report):
//  - The host runs the clock (seconds of the host's play, never wall time) and publishes the contest as sharedW.cn. Each player
//    counts their own catches while the contest runs and publishes the score in their own presence (field `cs`); the host reads
//    every score, ranks them and publishes the board, so everyone sees one board. A fish counts when you catch it with a rod,
//    net, spear or by hand; treasure found while diving is not a catch. A friend who joins late counts from the moment they
//    see the contest. A Creative sandbox never wins coins.
//  - Biggest fish: the heaviest single fish. Most species: the most different kinds (ties: the heavier best fish). Race: the
//    first to come within RACE.reach metres of the spot, by the boat when you are aboard, else on foot or swimming; each player's
//    time runs from the moment they saw it start. A race ends when everyone has finished, or RACE.grace seconds after the first
//    finisher, or when its time is up.
//  - A contest ends when its time is up, or the host stops it. The result is told to everyone once. Prizes, per rank, are in
//    PRIZE: a player is paid only for a score above zero, only by their own game, and only once per contest.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { SPOTS } from './events.js';
import { guided, noteHeld } from './hour-flag.js';   // the guided first hour holds random events (firsthour.js)

// ───────────────────────────── the numbers (one table, for tuning) ─────────────────────────────
export const CONTESTS = {
  biggest: { name: 'Biggest fish', minutes: 10, blurb: 'The heaviest single fish wins.' },
  species: { name: 'Most kinds of fish', minutes: 15, blurb: 'The most different kinds of fish wins. A tie goes to the heavier best fish.' },
  race: { name: 'Race to a spot', minutes: 20, blurb: 'The first to reach the spot wins.' },
};
export const PRIZE = [120, 50, 25];                     // coins for first, second, third; modest next to the Gullhaven contest (PROGRESSION.md)
export const RACE = {
  marks: ['sunrise-point', 'gannet-ledge', 'the-seam', 'palm-pass'],   // ids of existing fishing spots (events.js SPOTS)
  reach: 60,                                            // m from the spot's centre that counts as arriving
  grace: 45,                                            // s after the first finisher before the race ends
};
export const NET = {
  tick: 0.5,                                            // s between score publishes and board rebuilds
  maxPlayers: 4,                                        // net.js MAX_PLAYERS
  resultKeep: 20,                                       // s the host keeps a finished contest in the book before clearing it
};

const r1 = (v) => Math.round(v * 10) / 10;
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n) : '');
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

// ───────────────────────────── pure functions (node tests) ─────────────────────────────
/** A player's score for this contest, kept small and numeric. a: best fish in grams, b: kinds of fish, c: fish, t: race time in
 *  tenths of a second (0 = not finished). */
export const emptyScore = () => ({ a: 0, b: 0, c: 0, t: 0 });
/** One fish into a score. `kinds` is the set of species this player has counted. */
export function addFish(score, kinds, fish) {
  if (!fish || fish.loot || !(fish.weight > 0) || typeof fish.speciesId !== 'string') return score;
  score.c++;
  score.a = Math.max(score.a, Math.round(fish.weight * 1000));
  kinds.add(fish.speciesId); score.b = kinds.size;
  return score;
}
/** The number a contest ranks by (bigger is better), or 0 for no result. Race: faster is better, so it is inverted. */
export function rankKey(kind, s) {
  if (!s) return 0;
  if (kind === 'biggest') return s.a;
  if (kind === 'species') return s.b > 0 ? s.b * 1e7 + s.a : 0;
  if (kind === 'race') return s.t > 0 ? 1e9 - s.t : 0;
  return 0;
}
/** Rows [{ id, name, score, key }] -> sorted, with ranks (equal keys share a rank; a key of 0 has none). */
export function rankRows(kind, rows) {
  const out = rows.map((r) => ({ ...r, key: rankKey(kind, r.score) })).sort((x, y) => y.key - x.key || String(x.name).localeCompare(String(y.name)));
  let rank = 0, prev = null;
  out.forEach((r, i) => { if (r.key <= 0) { r.rank = 0; return; } if (r.key !== prev) { rank = i + 1; prev = r.key; } r.rank = rank; });
  return out;
}
/** Coins for a rank in a contest with this many scoring players. Alone on the board there is nothing to win. */
export function prizeFor(rank, scoring) { return rank >= 1 && rank <= PRIZE.length && scoring >= 2 ? PRIZE[rank - 1] : 0; }
const kgText = (g) => (g >= 10000 ? `${Math.round(g / 1000)} kg` : `${(g / 1000).toFixed(1)} kg`);
const timeText = (ds) => { const s = ds / 10, m = Math.floor(s / 60); return m > 0 ? `${m} min ${Math.round(s - m * 60)} s` : `${s.toFixed(1)} s`; };
export const clockText = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** A score as one plain phrase for the board. */
export function scoreText(kind, s) {
  if (!s) return 'nothing yet';
  if (kind === 'biggest') return s.a ? `${kgText(s.a)}` : 'nothing yet';
  if (kind === 'species') return s.b ? `${s.b} kind${s.b === 1 ? '' : 's'}, best ${kgText(s.a)}` : 'nothing yet';
  if (kind === 'race') return s.t ? timeText(s.t) : 'still racing';
  return '';
}
export function raceMark(id) { const s = SPOTS.find((x) => x.id === id); return s ? { id: s.id, name: s.name, x: s.x, z: s.z } : null; }
/** Compass word from (x,z) to the mark: z grows south in this world (north is -z), x grows east. */
export function bearingWord(x, z, tx, tz) {
  const a = Math.atan2(tx - x, -(tz - z)), n = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][n];
}
/** The contest block the host publishes: { i: id, k: kind, d: seconds in all, l: seconds left, m: mark id, o: 1 when over,
 *  p: [peer], n: [name], r: [[peerIdx, a, b, c, t]] }. Read back by decodeContest. */
export function encodeContest(C, rows) {
  const p = [], n = [], at = (id, name) => { let i = p.indexOf(id); if (i < 0) { i = p.push(id) - 1; n[i] = str(name, 16); } return i; };
  const r = rows.map((x) => [at(x.id, x.name), x.score.a | 0, x.score.b | 0, x.score.c | 0, x.score.t | 0]);
  return { i: C.id, k: C.kind, d: Math.round(C.dur), l: Math.max(0, Math.round(C.left)), m: C.mark || '', o: C.over ? 1 : 0, p, n, r };
}
export function decodeContest(w) {
  if (!w || typeof w !== 'object' || typeof w.i !== 'string' || !CONTESTS[w.k]) return null;
  const P = Array.isArray(w.p) ? w.p : [], N = Array.isArray(w.n) ? w.n : [], rows = [];
  for (const x of Array.isArray(w.r) ? w.r : []) {
    if (!Array.isArray(x) || typeof P[x[0]] !== 'string') continue;
    rows.push({ id: P[x[0]], name: str(N[x[0]], 16) || 'A friend', score: { a: num(x[1], 0, 1e7) | 0, b: num(x[2], 0, 999) | 0, c: num(x[3], 0, 9999) | 0, t: num(x[4], 0, 1e6) | 0 } });
  }
  return { id: str(w.i, 24), kind: w.k, dur: num(w.d, 1, 7200), left: num(w.l, 0, 7200), mark: raceMark(w.m) ? w.m : '', over: !!w.o, rows };
}
/** A score from a peer's presence field cs = [contestId, a, b, c, t, bestA, fishC] (null when it is not for this contest). */
export function scoreFromPresence(cs, id) {
  if (!Array.isArray(cs) || cs[0] !== id) return emptyScore();
  return { a: num(cs[1], 0, 1e7) | 0, b: num(cs[2], 0, 999) | 0, c: num(cs[3], 0, 9999) | 0, t: num(cs[4], 0, 1e6) | 0 };
}
/** The standing catch board entry in a peer's presence: best fish grams and fish caught in this game. */
export function standingFromPresence(cs) { return Array.isArray(cs) ? { best: num(cs[5], 0, 1e7) | 0, bestName: str(cs[7], 24), n: num(cs[6], 0, 99999) | 0 } : { best: 0, bestName: '', n: 0 }; }
export const emptyContestSave = () => ({ paid: [], wins: 0, played: 0 });
export function migrateContestSave(c) {
  const o = emptyContestSave(); if (!c || typeof c !== 'object') return o;
  o.paid = Array.isArray(c.paid) ? c.paid.filter((x) => typeof x === 'string').slice(-20).map((x) => x.slice(0, 40)) : [];
  o.wins = Math.max(0, c.wins | 0); o.played = Math.max(0, c.played | 0);
  return o;
}

// ───────────────────────────── the game side ─────────────────────────────
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
.twcn { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(4,14,22,0.4); font: 400 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #eaf7ff; }
.twcn-p { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 40px); overflow: auto; background: rgba(8,30,46,0.95); border: 1px solid rgba(190,230,255,0.22); border-radius: 12px; padding: 14px 18px 16px; }
.twcn-p header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.twcn-p h2 { margin: 0; font-size: 18px; font-weight: 600; }
.twcn-p h3 { margin: 12px 0 4px; font-size: 14px; font-weight: 600; color: #ffd27a; }
.twcn button { font: inherit; color: #eaf7ff; background: rgba(255,255,255,0.08); border: 1px solid rgba(190,230,255,0.25); border-radius: 7px; padding: 4px 10px; cursor: pointer; margin: 2px 4px 2px 0; }
.twcn button:hover, .twcn button:focus-visible { background: rgba(255,255,255,0.16); outline: none; }
.twcn button:disabled { opacity: 0.45; cursor: default; }
.twcn table { width: 100%; border-collapse: collapse; }
.twcn th, .twcn td { text-align: left; padding: 3px 6px; border-top: 1px solid rgba(190,230,255,0.1); }
.twcn tr.me td { color: #ffd27a; }
.twcn p { margin: 6px 0; color: #cfe6f3; }
.twcn-note { font-size: 12px; color: #a9cbe0; }
.twcn-msg { min-height: 1.4em; color: #ffd27a; }
.twcn-strip { position: fixed; top: 10px; left: 50%; transform: translateX(-50%); z-index: 20; max-width: min(640px, calc(100vw - 32px)); padding: 5px 14px; border-radius: 999px; background: rgba(8,30,46,0.82); border: 1px solid rgba(190,230,255,0.22); color: #eaf7ff; font: 400 13px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; pointer-events: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
`;

export function createContests({ state, net = null, coop = null, boat = null, player = null, menu = null, modes = null } = {}) {
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const self = () => (net && net.selfPeer) || 'self';
  const creative = () => !!(modes && modes.isCreative);
  const say = (t) => { if (player && player.say) player.say(t, player._t); else state.emit('message', t); };
  const S = () => (state.g.contests = state.g.contests && Array.isArray(state.g.contests.paid) ? state.g.contests : migrateContestSave(state.g.contests));
  const myName = () => (net && net.myName) || 'A friend';
  const others = () => (net && mode() !== 'solo' ? net.peers().filter((i) => !i.isMe && i.peer !== self()) : []);

  // what I have caught: the whole game (the standing board) and in the contest I can see
  const stand = { best: 0, bestName: '', n: 0 };
  let mine = emptyScore(), kinds = new Set(), seenId = null, raceT = 0, raceDone = false, over = false, prizeDone = null;
  let cur = null;               // the contest as this player sees it: decoded block (host: built from C)
  let clock = 0, tickT = 0, strip = null, stripText = '', sig = '';
  // the host's contest
  let C = null, run = 0, seq = 0, overAt = 0, firstDone = 0;

  state.on('catch', (item) => {
    if (!item || item.loot || !(item.weight > 0)) return;
    stand.n++;
    if (item.weight * 1000 > stand.best) { stand.best = Math.round(item.weight * 1000); stand.bestName = str(item.name || item.speciesId, 24); }
    if (cur && !cur.over && cur.kind !== 'race' && seenId === cur.id) addFish(mine, kinds, item);
    publishScore();
  });
  function publishScore() {
    if (!net || !net.setPresence) return;
    net.setPresence({ cs: [seenId || '', mine.a, mine.b, mine.c, mine.t, stand.best, stand.n, stand.bestName] });
  }

  // ───── the host: start, stop, the clock, the board ─────
  function start(kind, opts = {}) {
    if (mode() !== 'host') return { ok: false, reason: mode() === 'guest' ? 'Only the host can start a contest.' : 'Contests need a game with friends. Host or join one from the pause menu.' };
    if (!CONTESTS[kind]) return { ok: false, reason: 'That contest is not one this game knows.' };
    if (C && !C.over) return { ok: false, reason: 'A contest is already running. Wait for it to end, or stop it first.' };
    let mark = '';
    if (kind === 'race') { mark = RACE.marks.includes(opts.mark) ? opts.mark : RACE.marks[0]; if (!raceMark(mark)) return { ok: false, reason: 'That spot is not on the chart.' }; }
    const dur = Math.max(30, Math.min(7200, Math.round((+opts.minutes || CONTESTS[kind].minutes) * 60)));
    C = { id: `${run.toString(36)}${(++seq).toString(36)}`, kind, dur, left: dur, t0: clock, mark, over: false, rows: [] };
    firstDone = 0; overAt = 0; publishHost(); observe(); showStrip();
    return { ok: true, id: C.id, text: `${CONTESTS[kind].name} starts now${mark ? ` at ${raceMark(mark).name}` : ''}. ${clockText(dur)} on the clock.` };
  }
  function stop() {
    if (mode() !== 'host') return { ok: false, reason: 'Only the host can stop a contest.' };
    if (!C || C.over) return { ok: false, reason: 'No contest is running.' };
    finish(); return { ok: true, text: 'You ended the contest.' };
  }
  function rowsNow() {
    const rows = [{ id: self(), name: myName(), score: { ...mine } }];
    for (const i of others()) rows.push({ id: i.peer, name: i.name || 'A friend', score: scoreFromPresence(i.p && i.p.cs, C.id) });
    return rows.slice(0, NET.maxPlayers);
  }
  function finish() { if (!C || C.over) return; C.rows = rowsNow(); C.over = true; C.left = 0; overAt = clock; publishHost(); }
  function publishHost() {
    if (mode() !== 'host') return;
    if (!C) { if (coop) coop.publish('cn', null); cur = null; return; }
    if (!C.over) C.rows = rowsNow();
    if (coop) coop.publish('cn', encodeContest(C, C.rows));
    cur = decodeContest(encodeContest(C, C.rows));
    if (net.setPresence) net.setPresence({});
  }
  function hostTick() {
    if (!C) return;
    if (C.over) { if (clock - overAt > NET.resultKeep) { C = null; publishHost(); } return; }
    C.left = C.dur - (clock - C.t0);
    if (C.left <= 0) { finish(); return; }
    if (C.kind === 'race') {
      const rows = rowsNow(), done = rows.filter((r) => r.score.t > 0).length;
      if (done && !firstDone) firstDone = clock;
      if (done && (done === rows.length || clock - firstDone >= RACE.grace)) { finish(); return; }
    }
    publishHost();
  }
  if (net && net.on) {
    net.on('mode', (m) => { if (m === 'host') { run = (run + 1) % 1296; C = null; } if (m === 'solo') { C = null; cur = null; resetLocal(); } if (m === 'solo') { if (net.setPresence) net.setPresence({ cs: null }); } else publishScore(); render(); });
    net.on('peerLeave', () => { if (mode() === 'host' && C && !C.over) publishHost(); });
  }
  state.on('load', () => { state.g.contests = migrateContestSave(state.g.contests); });

  // ───── every player: see the contest, count, race, take the prize ─────
  function resetLocal() { mine = emptyScore(); kinds = new Set(); seenId = null; raceT = 0; raceDone = false; over = false; prizeDone = null; publishScore(); }
  function observe() {
    if (guided() && noteHeld('contest')) return;   // no contest starts during the guided first hour (hour-flag.js); it shows after
    if (mode() === 'guest') cur = decodeContest(coop && coop.hostW ? coop.hostW('cn') : null);
    if (!cur) { if (seenId) { seenId = null; mine = emptyScore(); kinds = new Set(); raceT = 0; raceDone = false; publishScore(); } return; }
    if (cur.id !== seenId) {   // a new contest: start counting from now
      seenId = cur.id; mine = emptyScore(); kinds = new Set(); raceT = 0; raceDone = false; over = false; publishScore();
      const m = cur.mark && raceMark(cur.mark);
      say(`${CONTESTS[cur.kind].name} has started. ${m ? `Be first to ${m.name}. ` : ''}${clockText(cur.left)} on the clock.`);
    }
    if (cur.over && !over) { over = true; settle(); }
  }
  function myPos() {
    if (boat && player && (player.mode === 'helm' || player.mode === 'crew')) return boat.position;
    return player && player.position ? player.position : null;
  }
  function raceStep(dt) {
    if (!cur || cur.over || cur.kind !== 'race' || raceDone) return;
    raceT += dt;
    const m = raceMark(cur.mark), p = myPos(); if (!m || !p) return;
    if (Math.hypot(p.x - m.x, p.z - m.z) <= RACE.reach) {
      raceDone = true; mine.t = Math.max(1, Math.round(raceT * 10)); publishScore();
      say(`You reached ${m.name} in ${timeText(mine.t)}.`);
    }
  }
  /** The contest is over: tell the result once, pay my prize once. */
  function settle() {
    const rows = rankRows(cur.kind, cur.rows), me = rows.find((r) => r.id === self()), scoring = rows.filter((r) => r.rank > 0).length;
    const winner = rows[0] && rows[0].rank === 1 ? rows[0] : null, sv = S();
    sv.played++;
    if (!winner) { say(`${CONTESTS[cur.kind].name} is over. Nobody scored.`); return; }
    const key = `${net && net.code ? net.code : 'x'}:${cur.id}`;
    const prize = me && !creative() && !sv.paid.includes(key) ? prizeFor(me.rank, scoring) : 0;
    sv.paid.push(key); while (sv.paid.length > 20) sv.paid.shift();
    if (me && me.rank === 1) sv.wins++;
    const who = winner.id === self() ? 'You win' : `${winner.name} wins`;
    say(`${CONTESTS[cur.kind].name} is over. ${who} with ${scoreText(cur.kind, winner.score)}.${prize ? ` You are paid ${prize} coins.` : ''}`);
    if (prize) state.addMoney(prize);
    state.emit('change'); if (state.save) state.save();
  }
  function board() {
    if (!cur) return [];
    return rankRows(cur.kind, cur.over ? cur.rows : cur.rows.map((r) => (r.id === self() ? { ...r, score: { ...mine } } : r)));
  }
  /** The standing catch board: everyone's best fish and fish caught in this game (mine from here, theirs from presence). */
  function standing() {
    const rows = [{ id: self(), name: myName(), me: true, ...stand }];
    for (const i of others()) rows.push({ id: i.peer, name: i.name || 'A friend', me: false, ...standingFromPresence(i.p && i.p.cs) });
    return rows.sort((x, y) => y.best - x.best || y.n - x.n);
  }

  // ───── the strip and the panel ─────
  function ensureStrip() {
    if (typeof document === 'undefined') return null;
    if (!document.getElementById('twcn-css')) { const st = document.createElement('style'); st.id = 'twcn-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (!strip) { strip = document.createElement('div'); strip.className = 'twcn-strip'; strip.setAttribute('role', 'status'); strip.hidden = true; document.body.appendChild(strip); }
    return strip;
  }
  function stripLine() {
    if (!cur || cur.over || mode() === 'solo') return '';
    const rows = board(), me = rows.find((r) => r.id === self()), m = cur.mark && raceMark(cur.mark), p = myPos();
    let t = `${CONTESTS[cur.kind].name}: ${clockText(cur.left)}`;
    if (m && p) t += `, ${m.name} is ${Math.max(0, Math.round((Math.hypot(p.x - m.x, p.z - m.z) - RACE.reach) / 10) * 10)} m ${bearingWord(p.x, p.z, m.x, m.z)}`;
    t += me && me.rank ? `, you are ${me.rank === 1 ? 'first' : `number ${me.rank}`}` : cur.kind === 'race' ? ', you have not arrived' : ', you have not scored';
    return t;
  }
  function showStrip() {
    const s = ensureStrip(); if (!s) return;
    const t = stripLine(); if (t === stripText) return;
    stripText = t; s.textContent = t; s.hidden = !t;
  }
  let root = null, isOpen = false, wasPaused = false, status = '';
  function html() {
    const host = mode() === 'host', fr = others().length;
    let body = '';
    if (cur) {
      const rows = board(), m = cur.mark && raceMark(cur.mark);
      body += `<h3>${esc(CONTESTS[cur.kind].name)}${cur.over ? ' (over)' : ''}</h3><p>${esc(CONTESTS[cur.kind].blurb)}${m ? ` Spot: ${esc(m.name)}.` : ''} ${cur.over ? '' : `${clockText(cur.left)} left.`}</p>
        <table><tr><th>#</th><th>Who</th><th>${cur.kind === 'race' ? 'Time' : 'Result'}</th></tr>${rows.map((r) => `<tr class="${r.id === self() ? 'me' : ''}"><td>${r.rank || ''}</td><td>${esc(r.name)}</td><td>${esc(scoreText(cur.kind, r.score))}</td></tr>`).join('')}</table>
        ${host && !cur.over ? '<p><button data-act="stop">End it now</button></p>' : ''}`;
    } else body += '<p>No contest is running.</p>';
    if (host && (!cur || cur.over)) {
      body += `<h3>Call a contest</h3>${fr ? '' : '<p class="twcn-note">Nobody else is in this game yet. A prize is paid only when two or more players score.</p>'}
        <p>${['biggest', 'species'].map((k) => `<button data-act="start" data-k="${k}">${esc(CONTESTS[k].name)} (${CONTESTS[k].minutes} min)</button>`).join('')}</p>
        <p>Race to: ${RACE.marks.map((id) => `<button data-act="start" data-k="race" data-m="${id}">${esc(raceMark(id).name)}</button>`).join('')}</p>`;
    } else if (!host && !cur) body += '<p class="twcn-note">The host calls contests from this panel.</p>';
    const st = standing();
    body += `<h3>The catch board</h3><table><tr><th>Who</th><th>Best fish</th><th>Fish caught</th></tr>${st.map((r) => `<tr class="${r.me ? 'me' : ''}"><td>${esc(r.name)}</td><td>${r.best ? `${esc(r.bestName || 'A fish')}, ${esc(kgText(r.best))}` : 'nothing yet'}</td><td>${r.n}</td></tr>`).join('')}</table>
      <p class="twcn-note">Prizes: ${PRIZE.map((c, i) => `${['first', 'second', 'third'][i]} ${c} coins`).join(', ')}, paid when two or more players score.</p>`;
    return `<div class="twcn-p" role="dialog" aria-label="Contests"><header><h2>Contests</h2><button data-act="close">Close</button></header><p class="twcn-msg" role="status">${esc(status)}</p>${body}</div>`;
  }
  function render() { if (!root) return; sig = signature(); root.innerHTML = html(); }
  const signature = () => [cur ? cur.id + cur.over + Math.floor(cur.left / 5) : '', board().map((r) => r.id + r.rank + scoreText(cur.kind, r.score)).join(), standing().map((r) => r.best + ':' + r.n).join(), mode()].join('|');
  function act(btn) {
    const a = btn.dataset.act;
    if (a === 'close') { close(); return; }
    let r = null;
    if (a === 'start') r = start(btn.dataset.k, { mark: btn.dataset.m });
    else if (a === 'stop') r = stop();
    if (r) { status = r.ok ? r.text : r.reason; tick(); render(); }
  }
  function open() {
    if (isOpen || typeof document === 'undefined') return false;
    ensureStrip();
    root = document.createElement('div'); root.className = 'twcn'; status = '';
    root.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) act(b); else if (e.target === root) close(); });
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'keydown', 'keyup']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' ? true : undefined });
    isOpen = true; wasPaused = state.paused; if (mode() === 'solo') pauseHold(state, 'contests', () => isOpen);
    document.body.appendChild(root); render();
    const f = root.querySelector('button'); if (f) f.focus();
    return true;
  }
  function close() { if (!isOpen) return; isOpen = false; if (root) root.remove(); root = null; pauseRelease(state, 'contests'); if (menu && menu.open && wasPaused && !menu.isOpen) menu.open(); }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.code === 'Escape') { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({ label: 'Contests', get sub() { return cur && !cur.over ? `${CONTESTS[cur.kind].name} is on: ${clockText(cur.left)} left.` : 'Catch board, biggest fish, most kinds, and races.'; },
      show: (v) => v === 'pause' && mode() !== 'solo', run: () => { if (menu.close) menu.close(); open(); } });
  }

  // ───── the clock ─────
  function tick() {
    if (mode() === 'host') hostTick();
    observe(); showStrip();
    if (isOpen && signature() !== sig) render();
  }
  function update(dt) {
    if (!(dt > 0)) return;
    clock += dt;
    if (mode() !== 'solo') raceStep(dt);
    if ((tickT -= dt) > 0) return; tickT = NET.tick;
    tick();
  }
  state.g.contests = migrateContestSave(state.g.contests);
  return { update, start, stop, open, close, get isOpen() { return isOpen; }, current: () => cur, board, standing, mine: () => ({ ...mine }), saved: () => S(), stripText: () => stripText,
    debug: { get C() { return C; }, tick } };
}
