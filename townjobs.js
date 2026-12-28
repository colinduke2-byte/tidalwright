// Tidewright: the jobs of the towns and tides. Small jobs that come round again and again, each with a town because of what lies off that
// town, and each ruled by the tide, the hour or the wind. They hang on the job boards that are there (missions.js addOfferSource): the
// Gullhaven board, the notice board on the Key, and two people who have work to give when you speak to them (Old Sten at Ravenhithe,
// Sinaret at Brightwater). Seven kinds:
//   floats    five fishing floats adrift: sail to each, E takes it in. They lie down wind, and go to and fro with the stream
//   sound     the lead at four marks, within KIND.sound.low hours of low water: a chart is drawn for the least water
//   lamp      a buoy's lamp to light after dark
//   anchor    a lost anchor: dive, make a line fast near slack water, heave it up from the boat
//   packet    fresh fish before the packet sails, at high water
//   aground   a boat on the shore: a line across, wait until the tide floats her, tow her in
//   adrift    a boat adrift to tow home before dark
//
//   dayJobs(town, seed, day) -> [job]      what a town has that day (pure: the host's seed and day, so the same for everyone)
//   doBy(q, hour, T) -> hours from now by which it must be done (null: the end of tomorrow)
//   const J = createTownJobs({ scene, state, world, boat, player, net, ocean, weather, missions, get });   J.update(dt, t)
//
// How far a job has come is kept in the job itself, in missions.js's list (saved with it): got (a bit for each float or mark), px, pz, ph
// (where a towed boat lies), step (the anchor), s0 (sea hours when it was taken: the drift). A towline is not saved. In co-op everyone
// takes and does their own; a friend's floats, boat and lamp are drawn from what the friend sends (net.js presence tj: the job's name, the
// bits, and how far the boat is from where she lay; no world metres).
import * as THREE from 'three';
import { KINDS } from './missions.js';
import { tidePhase, tideTurn, tideHeight, nextTide, seaHours, gameHours, TIDE_PERIOD } from './tides.js';
import { SEA } from './sealevel.js';
import { STREAM } from './tidestream.js';
import { prevailingAt } from './oneworld.js';
import { Batch, lantern, anchor, cylG, boxG, sphG, coneG, glowPoints } from './poi-props.js';
import { craftGeo, craftMaterial, craftSize } from './npcboats.js';
import { floatOn } from './boatride.js';
import { isPlainPrompt } from './prompts.js';
import { homeLayer } from './regiongate.js';
import { TIERS } from './shipyard.js';

export const TJ = {
  from: 4,              // the first day there is such work (the first days are the board's own)
  reach: 9, slow: 2.2,  // m from her side, m/s: near and slow enough to take something from the water
  lampReach: 7, lampSlow: 1.6,
  leadReach: 14, leadSlow: 1.4, leadSecs: 4,
  low: 3,               // h either side of low water: soundings
  slack: 0.35,          // tides.js tideTurn above this: slack enough to work an anchor
  diveReach: 3.4, heaveSecs: 7,
  dark: 20, dawn: 5,    // h: a lamp burns between them; a boat adrift is home before the first
  packetRoom: 8, darkRoom: 9, nightRoom: 5,   // h left at least when a job is offered
  floatsAt: 0.16,       // m of water a small boat floats in
  line: 60, tow: 14, part: 110,   // m: the longest line to a boat aground, the towline, where it parts
  driftW: 90, driftS: 26, driftH: 6,   // m down wind in driftH hours, m to and fro with the stream
  home: 90,             // m: the roads of a town
  see: 1400,            // m: what lies out there is drawn inside this
};
const P = (x, z) => ({ x, z });
/** Every place of every kind. All in water of 7 m and more, but for the boat aground (tests/progress/townjobs-node.mjs). */
export const TOWNS = {
  home: { name: 'Driftwood Key', kinds: ['floats', 'lamp', 'anchor'],
    floats: { of: 'pot floats', for: 'the Gullhaven crabber', at: [P(430, 390), P(-440, 370), P(450, -340)] },
    lamp: { of: 'the lamp on Mareth Bank', for: 'the harbour office', buoy: 'bell', at: [P(900, 2050)] },
    anchor: { of: 'a cutter\'s anchor', for: 'the chandlery', at: [P(-165, -165), P(165, -90), P(165, 165), P(-165, 165)] } },
  gull: { name: 'Gullhaven', kinds: ['packet', 'sound', 'anchor', 'adrift'],
    packet: { of: 'the packet', for: 'the packet\'s cook' },
    sound: { of: 'the ledge west of the harbour', for: 'the harbour office chart room', at: [[P(-1500, -2855), P(-1560, -2825), P(-1625, -2795), P(-1700, -2790)], [P(-1290, -2962), P(-1350, -2952), P(-1412, -2945), P(-1472, -2925)]],
      ofs: ['the ledge west of the harbour', 'the shoal ground under the quay'] },
    anchor: { of: 'the netter\'s anchor', for: 'the netter\'s skipper', at: [P(-1350, -2895), P(-1465, -2875), P(-1270, -2900)] },
    adrift: { of: 'a punt', for: 'the harbour office', boat: 'punt', look: { hull: '#3f6a72', trim: '#d9cfb8', seed: 4 }, at: [P(-700, -2350), P(-620, -2850), P(-1900, -2350)], to: P(-1400, -2880) } },
  ravenhithe: { name: 'Ravenhithe', by: 'Old Sten, pilot', person: 'sten', region: 'north', kinds: ['packet', 'lamp', 'aground', 'floats'], moor: { x: -1246, z: -8968, r: 170 },
    packet: { of: 'the mail boat', for: 'the mail boat\'s cook' },
    lamp: { of: 'the lamp on the Sill buoy', for: 'the pilots', buoy: 'sill', at: [P(-1366, -8126)] },
    aground: { of: 'a faering', for: 'Old Sten', boat: 'faering', look: { hull: '#7a3b2c', trim: '#e2d6b8', seed: 6 }, at: [{ ...P(-1536, -8842), ux: 0.82, uz: 0.57 }, { ...P(-1494, -8890), ux: 0.77, uz: 0.64 }], to: P(-1246, -8968) },
    floats: { of: 'net floats', for: 'the net loft', at: [P(-1250, -8500), P(-1190, -8340)] } },
  brightwater: { name: 'Brightwater', by: 'Sinaret, lookout', person: 'sinaret', region: 'coral', kinds: ['sound', 'floats', 'anchor', 'adrift'], moor: { x: 9900, z: -500, r: 170 },
    sound: { of: 'the inner edge of the reef', for: 'the canoe captains', at: [[P(10090, -505), P(10010, -585), P(9925, -612), P(9840, -640)], [P(10190, -420), P(10240, -335), P(10300, -235), P(10325, -140)]], ofs: ['the inner edge of the reef', 'the reef edge below the village'] },
    floats: { of: 'fish trap floats', for: 'the fishers', at: [P(9500, -150), P(9000, 900)] },
    anchor: { of: 'a trader\'s anchor', for: 'Sinaret', at: [P(10105, -515), P(10215, -312), P(9925, -610)] },
    adrift: { of: 'a canoe', for: 'Sinaret', boat: 'canoe', look: { hull: '#8a5a34', trim: '#efe3c2', seed: 3 }, at: [P(8750, 250), P(9000, -300), P(9300, 650)], to: P(9850, -430) } },
};
const PAY = { floats: 130, sound: 140, lamp: 180, anchor: 150, aground: 170, adrift: 190 }, KG = [8, 14];

// ---- small sums
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const TAU = Math.PI * 2, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), wrapPi = (a) => a - TAU * Math.round(a / TAU), cap = (s) => s.charAt(0).toUpperCase() + s.slice(1), WORD = ['none', 'one', 'two', 'three', 'four', 'five'];
export const clock = (H) => { const m = Math.round((((H % 24) + 24) % 24) * 12) * 5 % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };   // to five minutes
const inHours = (h) => (h < 0.75 ? `${Math.max(5, Math.round(h * 12) * 5)} min` : `${Math.round(h * 2) / 2} h`);   // (as the tide line writes it)

// ---- the tide's windows, in sea hours T
export const isLow = (T) => { const p = tidePhase(T); return Math.min(p, 1 - p) * TIDE_PERIOD <= TJ.low; };
export const isSlack = (T) => tideTurn(T) > TJ.slack;
export const isDark = (hour) => hour >= TJ.dark || hour < TJ.dawn;
/** A boat on ground of g m (over the mean sea) floats: by the sea that is there. */
export const isAfloat = (T, g) => SEA_OF(T) - g >= TJ.floatsAt;
const SEA_OF = (T) => SEA.of(tideHeight(T));
/** Hours from T until f(T) holds (0: now), in steps of five minutes; over: how far to look. */
export function until(T, f, over = 26) { for (let h = 0; h <= over; h += 1 / 12) if (f(T + h)) return h; return Infinity; }
const nextHigh = (T, room) => { const n = nextTide(T); let h = n.kind === 'high' ? n.inHours : n.inHours + TIDE_PERIOD / 2; while (h < room) h += TIDE_PERIOD; return h; };
export function doBy(q, hour, T) {
  if (q === 'packet') return nextHigh(T, TJ.packetRoom);
  if (q === 'adrift') { const h = TJ.dark - hour; return h < TJ.darkRoom ? h + 24 : h; }
  if (q === 'lamp') { const h = (TJ.dawn - hour + 24) % 24; return h < TJ.nightRoom ? h + 24 : h; }
  return null;
}

// ---- the day's work of a town
/** The kind a town gives on a day (its kinds in a shuffled order, over and over), and the second on about half the days. */
export function kindsOf(town, seed, day) {
  const K = TOWNS[town].kinds, n = K.length, order = (c) => { const r = rngOf(hash(`${seed}|tj|${town}|${c}`)), a = K.slice(); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const c = Math.floor(day / n), i = ((day % n) + n) % n, now = order(c); if (c > 0) { const b = order(c - 1); if (b[n - 1] === now[0]) [now[0], now[1]] = [now[1], now[0]]; }   // (never the same two days running)
  const out = [now[i]]; if (rngOf(hash(`${seed}|tj2|${town}|${day}`))() < 0.5) { const two = now[(i + 2) % n]; if (two !== out[0]) out.push(two); }
  return out;
}
export function dayJobs(town, seed, day) {
  const W = TOWNS[town]; if (!W || day < TJ.from) return [];
  return kindsOf(town, seed, day).map((q, i) => {
    const S = W[q], r = rngOf(hash(`${seed}|${day}|${town}|${q}`)), n = S.at ? Math.floor(r() * S.at.length) : 0, k = 0.92 + r() * 0.16, kg = q === 'packet' ? Math.round(KG[0] + r() * (KG[1] - KG[0])) : 0;
    const of = S.ofs ? S.ofs[n] : S.of, pay = Math.round((kg ? kg * 9 + 40 : PAY[q] * k) / 5) * 5;
    const title = { floats: `Bring in five ${of} adrift`, sound: `Sound ${of} at low water`, lamp: `Light ${of}`, anchor: `Raise ${of}`, packet: `${kg} kg of fresh fish for ${of}`, aground: `Float ${of} off the shore`, adrift: `Tow ${of} home before dark` }[q];
    const hint = { floats: 'They broke loose in the night and lie down wind. Come up slowly beside each one and take it in.', sound: 'Lie still by each small float while the lead goes down. A chart shows the least water, so only near low water.',
      lamp: 'It has gone out. Go out after dark, come alongside gently and light it.', anchor: 'A float marks the place. Dive near slack water and make a line fast to it, then heave it up from the boat.',
      packet: 'Any kind of fish, as long as it is fresh. She sails at high water and does not wait.', aground: 'Stand off in deep water and pass her a line. She floats near high water. Then tow her to the roads.',
      adrift: 'She is down wind of where she was seen. Come alongside slowly, take her in tow, and bring her to the roads.' }[q];
    return { id: `tj-${town}${day}-${i}`, t: 'town', k: q === 'packet' ? 'townfish' : 'town', q, v: n, tier: q === 'floats' || q === 'sound' || q === 'packet' ? 1 : 2, b: town, day, title, client: S.for, pay, rep: W.region ? 0 : 1, hint, ...(kg ? { kg } : null) };
  });
}
/** The five floats, before they drift: spread round the place. */
function floatsAt(j) { const c = TOWNS[j.b].floats.at[j.v], r = rngOf(hash(`${j.id}|f`)); return Array.from({ length: 5 }, (_, i) => { const a = (i + 0.7 * r()) / 5 * TAU, d = 35 + 50 * r(); return P(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d); }); }
/** How far a thing has gone by sea hours T that broke loose at s0, in a wind blowing toward dir. */
export function drift(dir, s0, T, out = { x: 0, z: 0 }) {
  const w = TJ.driftW * clamp((T - s0) / TJ.driftH, 0, 1), s = TJ.driftS * (Math.cos(tidePhase(s0) * TAU) - Math.cos(tidePhase(T) * TAU));   // (the flood sets one way for the whole sea, tidestream.js)
  out.x = Math.sin(dir) * w + Math.sin(STREAM.set) * s; out.z = Math.cos(dir) * w + Math.cos(STREAM.set) * s; return out;
}
/** The places of a job, as they lie: [{ x, z }]. o: { T, dir } for what drifts. */
export function placesOf(j, { T = 0, dir = 0 } = {}) {
  const S = TOWNS[j.b][j.q]; if (!S || !S.at) return [];
  if (j.q === 'sound') return S.at[j.v];
  if (j.q === 'floats') { const d = drift(dir, j.s0 ?? T, T); return floatsAt(j).map((p) => P(p.x + d.x, p.z + d.z)); }
  if (j.px != null) return [P(j.px, j.pz)];
  if (j.q === 'adrift') { const p = S.at[j.v], d = drift(dir, j.s0 ?? T, T); return [P(p.x + d.x, p.z + d.z)]; }
  return [S.at[j.v]];
}

export function createTownJobs({ scene, state, world, boat, player, net = null, ocean = null, weather = null, missions, get = () => (typeof window !== 'undefined' ? window.__tw : null) }) {
  const T0 = () => seaHours(state), H0 = () => gameHours(state), yard = () => { const g = get(); return g && g.yard; };
  const say = (t) => { if (player.say) player.say(t, player._t); };
  const mine = () => missions.active().filter((j) => j.t === 'town'), done = (j) => missions.complete(j.id);
  const bits = (n) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

  // ---- what the lists say of a job (missions.js reads these)
  function text(j) {
    const T = T0(), q = j.q, low = () => (isLow(T) ? 'the tide is low enough' : `low enough in ${inHours(until(T, isLow))}`);
    if (q === 'floats') return `${bits(j.got | 0)} of 5 aboard`;
    if (q === 'sound') return `${bits(j.got | 0)} of 4 sounded, ${low()}`;
    if (q === 'lamp') return isDark(state.hour()) ? 'go alongside and light it' : `after dark, from ${clock(TJ.dark)}`;
    if (q === 'anchor') return j.step ? 'the line is fast: heave it up from the boat' : isSlack(T) ? 'slack water: make a line fast to it' : `slack water in ${inHours(until(T, isSlack))}`;
    if (q === 'aground') return lines.get(j.id) ? (afloat(j, T) ? 'she is afloat: tow her to the roads' : `the line is across, she floats in ${inHours(until(T, (u) => isAfloat(u, j.g ?? 0)))}`) : j.px != null ? 'the line is off her: take her in tow again' : isAfloat(T, groundOf(j)) ? 'the tide is up: pass her a line' : `she floats in ${inHours(until(T, (u) => isAfloat(u, groundOf(j))))}`;
    if (q === 'adrift') return lines.get(j.id) ? 'in tow: bring her to the roads' : 'find her and take her in tow';
    return '';
  }
  const by = (j) => { const H = H0(), d = j.dl != null ? Math.floor(j.dl / 24) - Math.floor(H / 24) : 0; return j.dl == null ? null : `${d <= 0 ? 'today' : 'tomorrow'} before ${clock(j.dl)}`; };
  KINDS.town = { auto: true, noPenalty: true, open: true, make: () => null, unit: (v, j) => (v ? 'done' : text(j)), due: by };
  KINDS.townfish = { deliver: true, noPenalty: true, open: true, byKg: true, make: () => null, due: by,
    match: (j, it, M) => !it.loot && M.fresh(it), measure: (j, items) => items.reduce((a, f) => a + f.weight, 0), need: (j) => j.kg,
    unit: (v, j) => `${v >= 10 ? Math.round(v) : v.toFixed(1)} of ${j.kg} kg` };

  // ---- the offers
  for (const id in TOWNS) if (TOWNS[id].person) missions.addBoard(id, { name: `${TOWNS[id].by}, ${TOWNS[id].name}`, short: TOWNS[id].name, far: true, ...TOWNS[id].moor });
  missions.addOfferSource({ id: 'town', offer(town) {
    if (!TOWNS[town]) return []; const G = missions.genParams(), H = H0(), T = T0(), hour = state.hour();
    return dayJobs(town, G.seed, G.day).map((j) => { const h = doBy(j.q, hour, T), dl = h == null ? null : H + h; return { ...j, dl, due: dl == null ? state.g.day + 1 : Math.floor(dl / 24) + 1 }; });
  }, accepted(j) { j.s0 = Math.round(T0() * 100) / 100; if (j.q === 'aground') j.g = Math.round(groundOf(j) * 100) / 100; } });
  const offTalk = state.on('villagerTalk', (e) => { for (const id in TOWNS) if (e && e.who === TOWNS[id].person && e.region === TOWNS[id].region && (missions.offers(id).length || missions.active().some((j) => j.b === id))) missions.openBoard(id); });

  // ---- places
  const groundOf = (j) => { if (j.g != null) return j.g; const p = TOWNS[j.b].aground.at[j.v]; return world.groundAt(p.x, p.z); };
  const afloat = (j, T) => isAfloat(T, j.g ?? 0) || (j.px != null && !!j.off);
  const winds = new Map();   // the wind a thing drifts in: the weather's at its place when it broke loose (the clock's own, so a friend's is the same)
  function windTo(j) {
    let d = winds.get(j.id); if (d !== undefined && j.s0 != null) return d;
    const c = TOWNS[j.b][j.q].at[j.v], s = j.s0 ?? T0(); let o = null; try { o = weather && weather.at ? weather.at(c.x, c.z, s * 50) : null; } catch (e) { o = null; }
    d = o ? 0.8 + o.veer : prevailingAt(c.x, c.z) + Math.PI; if (winds.size > 24) winds.clear(); winds.set(j.id, d); return d;
  }
  const where = (j) => placesOf(j, { T: T0(), dir: j.q === 'floats' || j.q === 'adrift' ? windTo(j) : 0 });
  /** Metres from her side to a place (her stern lies 3.3 m aft of her middle on every boat, her bow hullBow ahead). */
  function off(p) {
    const h = boat.heading, dx = p.x - boat.position.x, dz = p.z - boat.position.z, l = dx * Math.sin(h) + dz * Math.cos(h), a = Math.abs(dx * Math.cos(h) - dz * Math.sin(h)), Y = yard(), t = TIERS[(Y && (Y.shown ?? Y.record)?.tier) | 0] || TIERS[0];
    const z = l - clamp(l, -3.3, boat.hullBow ?? 3.5); return Math.hypot(z, Math.max(0, a - (t.beam || 2.4) / 2));
  }
  const aboard = () => (player.mode === 'helm' || player.mode === 'crew') && !player.indoors;

  // ---- lamps lit: burning until dawn (saved: a reload in the night finds them lit)
  const LAMPS = ['bell', 'sill'], lit = () => { const w = state.g.town || (state.g.town = {}); return w.lamps && typeof w.lamps === 'object' ? w.lamps : (w.lamps = {}); };
  const burning = (b) => isDark(state.hour()) && (+lit()[b] || 0) > H0();

  // ---- what E does now
  const lines = new Map();   // job id -> true while a towline is across
  let act = null, heave = null, lead = null;
  function nowAct() {
    const L = mine(); if (!L.length) return null; const T = T0(), sp = Math.abs(boat.speed), on = aboard();
    if (player.mode === 'dive') { for (const j of L) if (j.q === 'anchor' && !j.step) { const p = where(j)[0], y = world.groundAt(p.x, p.z) + 0.5; if (Math.hypot(player.position.x - p.x, player.position.y - y, player.position.z - p.z) < TJ.diveReach) return { j, p: isSlack(T) ? 'E make the line fast' : 'E try the anchor', use: () => fast(j) }; } return null; }
    if (!on) return null;
    for (const j of L) {
      if (j.q === 'floats' && sp < TJ.slow) { const W = where(j); for (let i = 0; i < W.length; i++) if (!((j.got | 0) & (1 << i)) && off(W[i]) < TJ.reach) return { j, p: 'E take in the float', use: () => take(j, i) }; }
      if (j.q === 'lamp' && isDark(state.hour()) && sp < TJ.lampSlow && off(where(j)[0]) < TJ.lampReach) return { j, p: 'E light the lamp', use: () => light(j) };
      if (j.q === 'anchor' && j.step && !heave && sp < TJ.slow && off(where(j)[0]) < TJ.reach) return { j, p: 'E heave up the anchor', use: () => { heave = { j, u: 0 }; say('Heaving. Stay over it.'); } };
      if ((j.q === 'adrift' || j.q === 'aground') && !lines.get(j.id) && sp < TJ.slow && !L.some((o) => lines.get(o.id)) && off(where(j)[0]) < (j.q === 'aground' && !j.off ? TJ.line - 10 : TJ.reach + 2)) return { j, p: j.q === 'aground' && !j.off ? 'E pass a line across' : 'E take her in tow', use: () => tow(j) };
    }
    return null;
  }
  const save = () => { state.emit('change'); };
  function take(j, i) { j.got = (j.got | 0) | (1 << i); const n = 5 - bits(j.got); splash(); if (!n) done(j); else say(n === 1 ? 'Aboard. One more.' : `Aboard. ${cap(WORD[n])} more.`); save(); }
  function light(j) { lit()[TOWNS[j.b].lamp.buoy] = H0() + ((TJ.dawn - state.hour() + 24) % 24); say('The lamp is lit. It will burn until dawn.'); done(j); save(); }
  function fast(j) { if (!isSlack(T0())) { say(`The stream runs too hard to work down here. Slack water is in ${inHours(until(T0(), isSlack))}.`); return; } j.step = 1; say('The line is fast. Go back aboard and heave it up.'); save(); }
  function tow(j) {
    const W = where(j)[0]; lines.set(j.id, true); if (j.px == null) { j.px = W.x; j.pz = W.z; j.ph = headOf(j); }
    say(j.q === 'adrift' || j.off ? 'She is in tow. Go gently.' : isAfloat(T0(), j.g ?? 0) ? 'The line is across, and she is afloat. Draw her off.' : `The line is across. She floats in ${inHours(until(T0(), (u) => isAfloat(u, j.g ?? 0)))}. Stay off the shore.`); save();
  }
  const headOf = (j) => { const S = TOWNS[j.b][j.q].at[j.v]; return S.ux != null ? Math.atan2(S.ux, S.uz) + 0.7 : (hash(j.id) % 628) / 100; };
  const splash = () => { const f = player.fishing; try { if (f && f.sfx && f.sfx.plop) f.sfx.plop(0.6); } catch (e) { /* a nicety */ } };

  // E and the prompt, in front of what is there (as carvings.js, discs.js): only while there is something of ours to do
  for (const key of ['onInteract', 'onNear']) {
    const prev = Object.getOwnPropertyDescriptor(player, key); let other = prev && !prev.get ? prev.value : null; const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = homeLayer(key === 'onInteract' ? (t) => (act && player.prompt === act.p ? (act.use(), act = null, true) : inner() ? inner()(t) : false)
      : () => { const f = inner(); if (f) f(); act = nowAct(); if (act && isPlainPrompt(player.prompt, act.p)) player.prompt = act.p; else act = null; }, inner);
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }

  // ---- the hard work, once a frame while there is a job
  function work(dt) {
    const T = T0(), L = mine();
    if (heave) { const p = missions.active().includes(heave.j) ? where(heave.j)[0] : null; if (!p || !aboard() || off(p) > TJ.reach + 6) { if (p) say('The anchor went down again. Come back over it.'); heave = null; } else if ((heave.u += dt / TJ.heaveSecs) >= 1) { const j = heave.j; heave = null; done(j); } }
    let at = null;
    for (const j of L) {
      if (j.q === 'sound' && !at && aboard()) {   // the lead goes down by itself while she lies by a mark
        const W = where(j); for (let i = 0; i < 4 && !at; i++) if (!((j.got | 0) & (1 << i)) && off(W[i]) < TJ.leadReach) at = { j, i, p: W[i] };
        if (at && Math.abs(boat.speed) < TJ.leadSlow && isLow(T)) {
          if (!lead || lead.j !== j || lead.i !== at.i) lead = { j, i: at.i, t: 0 };
          if ((lead.t += dt) >= TJ.leadSecs) { j.got = (j.got | 0) | (1 << lead.i); const m = SEA.y - world.groundAt(at.p.x, at.p.z); lead = null; say(`By the lead: ${m.toFixed(1)} metres.`); if (bits(j.got) === 4) done(j); save(); }
        } else { if (at && !isLow(T) && !at.j.told) { at.j.told = 1; say(`The tide is too high to sound here. Low enough in ${inHours(until(T, isLow))}.`); } lead = null; }
      }
      if (lines.get(j.id)) haul(j, dt, T);
    }
    if (!at) lead = null;
  }
  function haul(j, dt, T) {
    const h = boat.heading, sx = boat.position.x - Math.sin(h) * 3.3, sz = boat.position.z - Math.cos(h) * 3.3, dx = sx - j.px, dz = sz - j.pz, d = Math.hypot(dx, dz) || 1, size = craftSize(TOWNS[j.b][j.q].boat).len / 2;
    if (d > TJ.part) { lines.delete(j.id); say('The towline parted. Come back alongside and take her in tow again.'); return; }
    const free = j.q === 'adrift' || j.off || isAfloat(T, j.g ?? 0); if (!free) return;
    const L = TJ.tow + size;
    if (d > L && Math.abs(boat.speed) > 0.15 || d > TJ.line) { const k = Math.min(1, dt * 0.8) * (d - L) / d; j.px += dx * k; j.pz += dz * k; j.ph += wrapPi(Math.atan2(dx, dz) - j.ph) * Math.min(1, dt * 0.9); }
    if (j.q === 'aground' && !j.off) { const p = TOWNS[j.b].aground.at[j.v]; if (Math.hypot(j.px - p.x, j.pz - p.z) > 12) { j.off = 1; say('She is off. Tow her to the roads.'); save(); } }
    const to = TOWNS[j.b][j.q].to; if ((j.q === 'adrift' || j.off) && Math.hypot(j.px - to.x, j.pz - to.z) < TJ.home) { lines.delete(j.id); done(j); }
  }

  // ---- what lies out there
  const root = new THREE.Group(); root.name = 'town-jobs'; scene.add(root);
  let geo = null, glow = null; const things = new Map();   // key -> mesh
  const flat = (b) => { const m = b.mesh(); m.matrixAutoUpdate = true; return m; };
  const MAKE = {
    float() { const b = new Batch(); b.add(sphG(), 0, 0.02, 0, { sx: 0.46, sy: 0.42, sz: 0.46, color: '#c8402c' }); b.add(sphG(), 0, 0.1, 0, { sx: 0.4, sy: 0.36, sz: 0.4, color: '#e9dfc4' }); b.add(cylG(), 0, 0.6, 0, { sx: 0.05, sy: 0.8, sz: 0.05, color: '#8a6a40' }); b.add(boxG(), 0.18, 0.88, 0, { sx: 0.34, sy: 0.2, sz: 0.02, color: '#e2b13c' }); return flat(b); },
    mark() { const b = new Batch(); b.add(cylG(), 0, 0.05, 0, { sx: 0.5, sy: 0.34, sz: 0.5, color: '#e9dfc4' }); b.add(cylG(), 0, 0.75, 0, { sx: 0.06, sy: 1.3, sz: 0.06, color: '#5a4632' }); b.add(boxG(), 0.22, 1.24, 0, { sx: 0.42, sy: 0.26, sz: 0.02, color: '#c8402c' }); return flat(b); },
    anchor() { const b = new Batch(); anchor(b, 0, 0, 0, 0.6, 1.15); return flat(b); },
    lantern() { const b = new Batch(); lantern(b, 0, 0, 0); return flat(b); },
    buoy() {   // the pilots' spar buoy on the Sill: a drum, four legs, a deck for the lamp
      const b = new Batch(), leg = (k, y) => { const a = k * TAU / 4 + 0.785, r = 0.8 + (0.22 - 0.8) * (y - 0.3) / 2.1; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
      b.add(cylG(), 0, -0.45, 0, { sx: 1.9, sy: 0.8, sz: 1.9, color: '#3f4636', jitter: 0.2 }); b.add(cylG(), 0, 0.12, 0, { sx: 1.9, sy: 0.4, sz: 1.9, color: '#27323a', jitter: 0.15 }); b.add(cylG(), 0, 0.35, 0, { sx: 2.02, sy: 0.1, sz: 2.02, color: '#6a5a44', jitter: 0.15 });
      for (let k = 0; k < 4; k++) { const p = leg(k, 0.35), q = leg(k, 2.4), x = q[0] - p[0], y = q[1] - p[1], z = q[2] - p[2], l = Math.hypot(x, y, z); b.add(cylG(), (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, { rx: Math.atan2(z, y), rz: -Math.atan2(x, Math.hypot(y, z)), sx: 0.09, sy: l, sz: 0.09, color: '#27323a' }); }
      b.add(cylG(), 0, 1.5, 0, { sx: 0.86, sy: 0.06, sz: 0.86, color: '#c9a23a' }); b.add(cylG(), 0, 2.42, 0, { sx: 0.62, sy: 0.06, sz: 0.62, color: '#6a5a44' }); b.add(coneG(), 0, 3.35, 0, { sx: 0.5, sy: 0.4, sz: 0.5, color: '#c9a23a' }); b.add(cylG(), 0, 2.95, 0, { sx: 0.05, sy: 0.9, sz: 0.05, color: '#27323a' }); return flat(b); },
  };
  const lineMat = () => (geo ||= new THREE.LineBasicMaterial({ color: 0xe2d2a6 }));
  function thing(key, make) { let m = things.get(key); if (!m) { m = make(); m.name = 'tj-' + key; things.set(key, m); root.add(m); } m.userData.seen = true; m.visible = true; return m; }
  const shared = {}; const like = (k) => () => { const a = shared[k] || (shared[k] = MAKE[k]()); return new THREE.Mesh(a.geometry, a.material); };
  const boatOf = (S) => () => { const m = new THREE.Mesh(shared[S.boat] || (shared[S.boat] = craftGeo(S.boat, S.look, 0).geo), craftMaterial()); m.castShadow = true; return m; };
  const FL = { half: 0.25, beam: 0.25, sink: 0, share: 0.9, lag: 0.05, wind: 0.16 }, BUOY = { half: 0.9, beam: 0.9, sink: 0, share: 0.5, lag: 0.3 };
  function rope(key, ax, ay, az, bx, by, bz) {   // a line that hangs a little
    const m = thing(key, () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(27), 3)); const l = new THREE.Line(g, lineMat()); l.frustumCulled = false; return l; }), p = m.geometry.attributes.position, d = Math.hypot(bx - ax, bz - az);
    for (let i = 0; i < 9; i++) { const u = i / 8; p.setXYZ(i, ax + (bx - ax) * u, ay + (by - ay) * u - Math.min(0.7, d * 0.03) * 4 * u * (1 - u), az + (bz - az) * u); } p.needsUpdate = true;
  }
  const _v = new THREE.Vector3();
  /** Draw a job (mine or a friend's): j with its state in it. */
  function show(j, t, fx, fz, k) {
    const W = where(j), q = j.q; if (!W.length || Math.hypot(W[0].x - fx, W[0].z - fz) > TJ.see) return;
    if (q === 'floats' || q === 'sound') { for (let i = 0; i < W.length; i++) { if ((j.got | 0) & (1 << i)) continue; const m = thing(`${k}f${i}`, like(q === 'sound' ? 'mark' : 'float')); m.position.set(W[i].x, 0, W[i].z); floatOn(m, ocean, t, W[i].x, W[i].z, i * 1.7, FL); } return; }
    if (q === 'anchor') {
      const g = world.groundAt(W[0].x, W[0].z), a = thing(k + 'a', like('anchor')), u = heave && heave.j === j ? heave.u : 0, f = thing(k + 'm', like('float')); a.position.set(W[0].x, g + (SEA.y - 0.6 - g) * u * u * (3 - 2 * u), W[0].z); a.visible = Math.hypot(W[0].x - fx, W[0].z - fz) < 160;
      f.position.set(W[0].x + 1.5, 0, W[0].z); floatOn(f, ocean, t, W[0].x + 1.5, W[0].z, 0.4, FL); if (j.step && a.visible) rope(k + 'l', W[0].x + 1.5, f.position.y, W[0].z, W[0].x, a.position.y + 0.3, W[0].z); return;
    }
    if (q === 'aground' || q === 'adrift') {
      const S = TOWNS[j.b][q], m = thing(k + 'b' + S.boat, boatOf(S)), p = W[0], h = j.ph ?? headOf(j), z = craftSize(S.boat), sits = q === 'aground' && !j.off && !isAfloat(T0(), j.g ?? groundOf(j));
      m.position.set(p.x, 0, p.z); if (sits) { m.position.y = (j.g ?? groundOf(j)) + 0.12; m.rotation.set(0, h, 0.2, 'YXZ'); } else floatOn(m, ocean, t, p.x, p.z, h, { half: z.len * 0.36, beam: z.beam * 0.4, sink: 0.02, share: 0.9, lag: 0.12 }, m);
      if (lines.get(j.id) && k.startsWith('me')) { const b = boat.heading; _v.set(p.x + Math.sin(h) * z.len * 0.47, m.position.y + 0.45, p.z + Math.cos(h) * z.len * 0.47); rope(k + 'l', boat.position.x - Math.sin(b) * 3.3, boat.position.y + 0.9, boat.position.z - Math.cos(b) * 3.3, _v.x, _v.y, _v.z); }
    }
  }
  /** The two buoys' lamps: a lantern while somebody has the job or it burns, and its light. The bell buoy is the landmark's own (landmarks.js), which goes round on its chain. */
  function lamps(t, fx, fz, wanted, friendLit) {
    let lights = 0;
    for (let i = 0; i < 2; i++) {
      const b = LAMPS[i], W = b === 'bell' ? TOWNS.home : TOWNS.ravenhithe, p = W.lamp.at[0], far = Math.hypot(p.x - fx, p.z - fz), on = burning(b) || friendLit.has(b), stands = b === 'sill';
      if (far > TJ.see * (on ? 2.5 : 1) || !(on || stands || wanted.has(b))) continue;
      let x = p.x, z = p.z, y;
      if (stands) { const m = thing('sill', like('buoy')); m.position.set(x, 0, z); floatOn(m, ocean, t, x, z, 0.3, BUOY); _v.set(0, 2.46, 0).applyQuaternion(m.quaternion).add(m.position); x = _v.x; y = _v.y; z = _v.z; }
      else { x += Math.sin(t * 0.05) * 1.2; z += Math.cos(t * 0.05) * 1.2; y = (ocean && ocean.heightAt ? ocean.heightAt(x, z, t) : 0) + 1.42; }
      const l = thing('lamp' + b, like('lantern')); l.position.set(x, y, z);
      if (on) { if (!glow) { glow = glowPoints(new Float32Array(6), '#ffc36a', 2.6, 0.12); glow.name = 'tj-glow'; root.add(glow); } glow.geometry.attributes.position.setXYZ(lights++, x, y + 0.22, z); }
    }
    if (glow) { glow.visible = lights > 0; if (lights) { glow.geometry.setDrawRange(0, lights); glow.geometry.attributes.position.needsUpdate = true; glow.userData.tick(t); } }
  }

  // ---- co-op: what a friend sees of mine, and I of theirs
  let sent = '', pubT = 0;
  function publish(dt) {
    if (!net || !net.setPresence || net.mode === 'solo') { sent = ''; return; } if ((pubT -= dt) > 0) return; pubT = 0.3;
    const L = mine().filter((j) => j.q !== 'packet').slice(0, 3).map((j) => { const p = j.px != null ? TOWNS[j.b][j.q].at[j.v] : null; return p ? [j.id, j.got | 0, j.s0 || 0, Math.round((j.px - p.x) * 10) / 10, Math.round((j.pz - p.z) * 10) / 10, Math.round(j.ph * 100) / 100, j.off ? 1 : 0] : [j.id, j.got | 0, j.s0 || 0]; });
    const l = LAMPS.map((b) => (burning(b) ? 1 : 0)), v = L.length || l[0] || l[1] ? { j: L, l } : null, s = JSON.stringify(v); if (s === sent) return; sent = s; net.setPresence({ tj: v });
  }
  function theirs() {
    const out = { jobs: [], lit: new Set() }; if (!net || net.mode === 'solo' || !net.peers) return out; const G = missions.genParams();
    for (const q of net.peers()) { const v = q.p && q.p.tj; if (!v || q.away) continue; if (Array.isArray(v.l)) LAMPS.forEach((b, i) => { if (v.l[i]) out.lit.add(b); });
      for (const a of Array.isArray(v.j) ? v.j.slice(0, 3) : []) { const m = Array.isArray(a) && /^tj-([a-z]+)(\d+)-(\d)$/.exec(a[0]); if (!m || !TOWNS[m[1]] || missions.active().some((j) => j.id === a[0])) continue; const j = dayJobs(m[1], G.seed, +m[2])[+m[3]]; if (!j) continue;
        j.got = a[1] | 0; j.s0 = +a[2] || 0; if (a.length > 5) { const p = TOWNS[j.b][j.q].at[j.v]; j.px = p.x + (+a[3] || 0); j.pz = p.z + (+a[4] || 0); j.ph = +a[5] || 0; j.off = a[6] ? 1 : 0; } out.jobs.push([j, q.peer || q.id || out.jobs.length]); } }
    return out;
  }

  // ---- the chart: where the work in hand is (the next float or mark, the boat, or the roads she is to be brought to)
  let marks = 0;
  function chart() {
    const L = world.mapPlaces || (world.mapPlaces = []); for (let i = L.length - 1; i >= 0; i--) if (L[i].townJob) L.splice(i, 1);
    for (const j of mine()) { const W = where(j); if (!W.length) continue; const towing = lines.get(j.id) && (j.q === 'adrift' || j.off), i = W.findIndex((_, k) => !((j.got | 0) & (1 << k))), p = towing ? TOWNS[j.b][j.q].to : W[Math.max(0, i)]; L.push({ id: 'town-job-' + j.id, kind: 'landmark', name: j.title, x: p.x, z: p.z, always: true, townJob: true }); }
  }
  const offLoad = state.on('load', () => { lines.clear(); heave = lead = act = null; winds.clear(); marks = 0; sent = ''; });
  state.on('mission', (what, j) => { if (j && j.t === 'town') { lines.delete(j.id); marks = 0; } });

  let peers = theirs(), peerT = 0;
  const api = { root, lines, where, text, burning, nowAct, off, get act() { return act; },
    update(dt, t) {
      const L = mine(), H = H0(); if (L.length) { work(dt); for (const j of missions.active().slice()) if (j.t === 'town' && j.dl != null && H > j.dl) missions.fail(j.id); }
      if ((marks -= dt) <= 0) { marks = 1; chart(); }
      publish(dt); if ((peerT -= dt) <= 0) { peerT = 0.3; peers = theirs(); }
      const f = aboard() ? boat.position : player.position; for (const m of things.values()) m.userData.seen = false;
      const now = mine(); for (const j of now) show(j, t, f.x, f.z, 'me' + j.id); for (const [j, id] of peers.jobs) show(j, t, f.x, f.z, 'p' + id + j.id);
      lamps(t, f.x, f.z, new Set([...now, ...peers.jobs.map((q) => q[0])].filter((j) => j.q === 'lamp').map((j) => TOWNS[j.b].lamp.buoy)), peers.lit);
      for (const [k, m] of things) if (!m.userData.seen) { m.visible = false; if (/^(me|p)/.test(k)) { root.remove(m); things.delete(k); if (m.isLine) m.geometry.dispose(); } }
    },
    dispose() { offTalk && offTalk(); offLoad && offLoad(); scene.remove(root); } };
  return api;
}
