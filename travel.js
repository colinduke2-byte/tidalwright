// Tidewright travel tools (ROADMAP Phase 6, agent travel): sleeping aboard, the wind vane while you fish, a hired skipper
// on routes you have sailed, fast travel between your outposts, and hired hands who trim, keep lookout and take the helm.
//
// const travel = createTravel({ state, boat, player, yard, ocean, world, weather, menu, cam, net, town, outposts, tiers, schools });
//   create it after shipyard.js, cabins.js and outposts.js: it wraps boat.update (outermost) and fills two shipyard hooks.
//   travel.update(dt, t)      once per frame while playing (not while paused)
//   travel.open(tab?, site?)  the travel panel: 'here' (the outpost where you are), 'skipper', 'fast', 'hands', 'supplies'
//   travel.sleep(opts)        sleep until morning (the bunk, Z, or an outpost hut): only anchored, tied up or ashore, or (Phase 11) lying
//                             to a sea anchor (parts2.js VOYAGE_PARTS.seaanchor) on the open sea, more than TRAVEL.sleep.seaKm from land
//   travel.roster             the crew aboard, as this module works them (below); window.__tw.roster is roster.js itself
//   travel.routes()           the routes you have sailed: [{ a, b, km, sec, n }]
//   travel.crewCap()          places for crew at the stations besides you on the boat you sail (shipyard tiers: crew - 1)
//
// What V does today (shipyard.js): at the helm V sets the wind vane (hold the angle to the wind), with the course keeper a
// second V holds a compass course, the next V lets go; steering takes over. The vane keeps steering while you walk the
// deck or fish from it (crew.js passes the helm input on), so it is the autopilot. This module extends it, it does not
// add a second one: shipyard.js asks pilot.steer (set here, vaneRudder) for the tiller. The rule is the same as before
// (gain 2.6, damping 1.4) with one change: a wind vane needs wind, so in under TRAVEL.vane.slackAws of apparent wind
// it hangs slack and the tiller stays amidships (the course keeper still steers). Messages tell you, while you fish, when
// the wind shifts and the vane takes the bow with it, when it hangs slack, and when there is shallow water ahead.
// With the vane off nothing here touches the boat, and ocean.js is not changed: the sailing trace stays IDENTICAL.
//
// The crew. roster.js (agent people) is the one list of people aboard and on Driftwood Key; rescued crew (source 'rescue')
// and the hands hired here (source 'hired', id 'hand-<type>', data { type }) share its three stations: helm, sails, look.
// travel.roster is a thin view over it for this module and its panel:
//   roster.list()                 -> the members aboard: [{ id, name, kind: 'hired' | 'rescued', type?, job: null | 'helm' | 'sails' | 'look', lines? }]
//   roster.jobOf(job)             -> the member aboard at that station, or null
//   roster.assign(id, job, cap?)  -> { ok, text }: one member per station; job null stands them down; cap = places aboard
//   roster.onChange(fn)           called after any change to the roster
// A hand at a station works it whoever they are: the sails hand trims, the helm hand steers while you are on deck, the
// lookout warns of shallows from further off. Only hired hands have this module's lines; rescued crew speak through villagers.js.
// Hired hands take a share of the catch, not a wage: each morning they take TRAVEL.hands.share of the coins you earned
// selling the day before (docs/PROGRESSION.md section 3.3). Rescued crew are people's to pay or not.
//
// Save: state.g.travel = { v: 1, routes: { 'a~b': { km, sec, n } }, at, from, leg: { d, s } | null, hands: [], payDay, earnMark }.
// The hands themselves are on the roster (state.g.roster). An older save that kept them in state.g.travel.hands [{ id, type,
// job }] is moved onto the roster when it loads (migrateHands). A save without state.g.travel starts with no routes and no hands.
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { coopHub } from './coophome.js';   // coophome: co-op sleep and travel rules
import { OUTPOST_STEPS, MATERIALS, OUTPOST, stepsFor } from './outposts.js';
import { OUTPOST_TEXT } from './trade-words.js';   // Phase 14: the outpost stall's words
import { getRoster, MAST_STATIONS } from './roster.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { storesOf } from './ketch.js';   // the expedition ketch's big stores: a cheaper skipper, less weather delay, sleep through more
import { atHome } from './regiongate.js';   // Phase 11 (2.2): sleeping at a dock is a home place
import { onShift } from './origin.js';   // the moving origin (PHASE11.md)
import { islands as regionIslands, isHome, home as homeRegion } from './region.js';
import { ONE } from './places.js';   // Phase 11 (3.3): how far land is, for the sea anchor
// Phase 11 (2.5): the fast-travel places are the home sea's islands (routes, jetties and outposts are saved by their ids), read
// from the home package; away from home you are at none of them.
const ISLANDS = homeRegion().atlas.islands;

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const DAY_SECONDS = 20 * 60, HOUR_S = DAY_SECONDS / 24;   // state.js: one game day is 20 real minutes

// ───────────────────────── Data (the economy agent tunes these) ─────────────────────────
export const TRAVEL = {
  vane: { gain: 2.6, damp: 1.4, slackAws: 1.0, shift: 0.5 },          // shipyard.js's rule; slack below 1 m/s apparent wind; tell a shift of 0.5 rad
  helm: { gain: 2.2, damp: 1.5, shoalStop: 55 },                       // a hired helmsman holds the course; rounds up 55 m short of shoal water
  shoal: { look: 70, lookout: 160, step: 10, margin: 0.6, quiet: 25 },  // m ahead the vane's watch (and a lookout) checks, s between warnings
  route: { homeR: 300, pad: 150, leave: 260, minKm: 0.5, jump: 150 },   // arrive within r + pad of an island, leave beyond r + pad + leave
  skipper: { perKm: 20, minFee: 40, slow: 1.15, speed: 2.6, storm: 0.55, squall: 0.27, squallDelay: 0.25, stormDelay: 0.6 },
  fast: { base: 30, perKm: 25, speed: 3.3, beacon: 0.75, storm: 0.55, reach: 150 },
  hands: { hire: 150, share: 0.1 },
  sleep: { from: 18, until: 5, wake: 6, rest: 18, storm: 0.55, dockR: 12, dockSpeed: 0.5, seaKm: 3, seaStorm: [0, 0.55, 0.62, 0.7] },   // Phase 11 (3.3): the sea anchor needs seaKm of sea room (voyage-rules.js PASSAGE.landKm); seaStorm: the weather that wakes you lying to it, by its level
  supplies: { lot: 5 },
};
export const JOBS = ['helm', 'sails', 'look'];
export const JOB_NAMES = { helm: 'Helm', sails: 'Sails', look: 'Lookout' };
// Phase 7 gear: a hand at one mast's sheet (crew.js createMastHands). The stations this boat has, and a station's name ('Foresail').
export const mastJobsOf = (plan) => (plan && plan.groups ? plan.groups.filter((g) => MAST_STATIONS.includes(g.id)).map((g) => g.id) : []);
export const jobName = (j, plan) => JOB_NAMES[j] || (plan && plan.groups && (plan.groups.find((g) => g.id === j) || {}).name) || 'Mast';

// The hands you can hire (docs/drafts/phase6-people.md section B). They go by what they are like; no names are invented.
export const HAND_TYPES = [
  { id: 'quiet', name: 'The quiet hand', about: 'Takes a moment to look before doing anything.', helm: 'I\'ve got her. You can let go.',
    sails: 'A little more sheet will do.', look: 'Terns are dipping beyond the point.', lookKind: 'birds', catch: 'Lay it flat. I\'ll clear the bench.' },
  { id: 'proud', name: 'The proud helmsman', about: 'Likes a clean turn and checks who saw it.', helm: 'Watch the bow. I\'ll bring her round cleanly.',
    sails: 'Hold that sheet. I\'ve got the sail drawing.', look: 'Broken mast to starboard. I can bring us alongside.', lookKind: 'boat', catch: 'That\'s a fine fish. We\'ll give it room.' },
  { id: 'wary', name: 'The wary sailor', about: 'Keeps dry clothes handy and watches the clouds.', helm: 'Tell me before you move across the deck.',
    sails: 'Shall we shorten sail before that rain gets here?', look: 'The far island\'s gone grey. Rain\'s on its way.', lookKind: 'rain', catch: 'Mind the tail. I\'ve only just dried my socks.' },
  { id: 'patient', name: 'The patient fisher', about: 'Will wait out a slack tide without filling the silence.', helm: 'I\'ll hold us here until the tide turns.',
    sails: 'Leave it loose a moment. The wind\'s coming round.', look: 'Gulls are feeding just past the pale water.', lookKind: 'birds', catch: 'Keep the line steady. I\'ll get the net.' },
  { id: 'cook', name: 'The careful cook', about: 'Knows where every loose pot has rolled.', helm: 'I\'ve got the helm. Put a lid on that pot.',
    sails: 'Ease the sheet. The kettle\'s starting to slide.', look: 'Rain off the bow. I\'ll shut the galley hatch.', lookKind: 'rain', catch: 'Bring it here. I\'ll see which pan fits.' },
  { id: 'repair', name: 'The repair hand', about: 'Hears a loose fitting before anyone else looks up.', helm: 'The tiller\'s knocking. I\'ll look at it ashore.',
    sails: 'Trimmed. That block could use a drop of oil.', look: 'Boat by the reef. Someone\'s waving a shirt.', lookKind: 'boat', catch: 'Set it down gently. I\'ve just mended that board.' },
];
const typeOf = (id) => HAND_TYPES.find((h) => h.id === id) || HAND_TYPES[0];

// Lines (docs/drafts/phase6-boat-home-skills.md F and phase6-people.md D).
export const LINES = {
  sleep: ['You fold your coat under your head and listen to water touch the hull.', 'The oil lamp goes out. The anchor line creaks once more.',
    'The blanket is still cold at the foot. You pull it up anyway.', 'Dawn comes through the hatch in a narrow strip.',
    'Someone has put the kettle on. You can hear the lid beginning to stir.', 'The boat lies still. A gull walks the roof above your bunk.'],
  sleepStorm: ['Rain strikes the hatch hard enough to wake you.', 'A pot slides against its rail. You sit up and listen for the anchor line.'],
  vaneSet: 'You set the vane to the wind and ease your hand off the tiller.',
  vaneShift: 'The wind shifts and the vane takes the bow with it.',
  vaneSlack: 'The wind drops behind the island. The vane hangs slack.',
  skipperGo: ['I know the landing. I\'ll take her in on the flood.', 'Put your bag under the bench. We can cast off.',
    'I\'ll keep outside the reef until we\'re past the point.', 'There\'s wind enough for that run.', 'I\'ll take the channel by the light.'],
  skipperIn: ['Hold the rail. We\'re coming level with the steps.', 'That\'s the quay. I\'ll put a line ashore.', 'The bow\'s tied. You can step across.',
    'We made the landing before the tide turned.', 'Your bag\'s still under the bench. I\'d leave it there myself.'],
  skipperSquall: 'That gust had weight in it. I\'m shortening sail.',
  skipperFog: 'I\'ve lost the point in the rain. We\'ll stand offshore.',
  skipperStorm: 'The swell\'s building. We\'ll wait in the lee.',
  between: {
    fromHome: 'You cast off from Driftwood Key with the beach still in shade.',
    kestrel: 'The light at Kestrel Light goes out of sight behind the point.',
    whalebone: 'A short swell follows you across to Whalebone.',
    mangrove: 'The mangrove roots close around the channel and the water goes quiet.',
    volcano: 'Emberpeak\'s dark slope comes into view as the cloud lifts.',
    cays: 'The cays pass low on either side, with pale sand showing through the water.',
    jetty: 'The new landing boards come into view. Someone has left a line ready.',
    ashore: 'You step ashore with the stores while the crew make the boat fast.',
  },
};
const KESTREL = { x: -150, z: 3300 };   // landmarks.js: Kestrel Light

// ───────────────────────── Steering (pure, tested in node against createBoat) ─────────────────────────
/** The wind vane's tiller, -1..1, for shipyard.js's pilot { on, twa, compass, hdg }. 0 when the vane hangs slack. */
export function vaneRudder(boat, pilot) {
  const V = TRAVEL.vane;
  if (!pilot.compass && !(boat.aws >= V.slackAws)) return 0;
  const err = pilot.compass ? wrapPi(pilot.hdg - boat.heading) : wrapPi(boat.twa - pilot.twa);
  return clamp(V.gain * err - V.damp * boat.yawRate, -1, 1);
}
/** A helmsman holding compass heading hdg. */
export function helmRudder(boat, hdg) {
  return clamp(TRAVEL.helm.gain * wrapPi(hdg - boat.heading) - TRAVEL.helm.damp * boat.yawRate, -1, 1);
}
/** Head to wind: a helmsman rounding up to stop her (in irons) short of danger. */
export function roundUpRudder(boat) {
  return clamp(TRAVEL.helm.gain * wrapPi(boat.twa) - TRAVEL.helm.damp * boat.yawRate, -1, 1);
}
/** Distance (m) to the first water shallower than need along the heading within range, or -1. */
export function shoalAhead(groundAt, x, z, heading, range, need, step = TRAVEL.shoal.step) {
  const dx = Math.sin(heading), dz = Math.cos(heading);
  for (let d = step; d <= range; d += step) if (-groundAt(x + dx * d, z + dz * d) < need) return d;
  return -1;
}
/** One step of a hired helmsman: H = { hdg, stopping }. Holds hdg; rounds up when shoal water is within shoalStop. */
export function handHelm(boat, H, groundAt, draught) {
  const d = shoalAhead(groundAt, boat.position.x, boat.position.z, boat.heading, TRAVEL.helm.shoalStop, draught + TRAVEL.shoal.margin);
  if (d > 0) H.stopping = true;
  return H.stopping ? roundUpRudder(boat) : helmRudder(boat, H.hdg);
}

// ───────────────────────── Places and routes (pure) ─────────────────────────
// r: inside it you are at the place. land: about where its landings are (the voyage is counted from and to there).
export const PLACES = ISLANDS.map((I) => ({ id: I.id, name: I.name, x: I.x, z: I.z, r: I.kind === 'home' ? TRAVEL.route.homeR : I.r + TRAVEL.route.pad, land: I.kind === 'home' ? 60 : I.r * 0.7 }));
export const placeById = (id) => PLACES.find((p) => p.id === id) || null;
export const routeKey = (a, b) => (a < b ? `${a}~${b}` : `${b}~${a}`);
/** The place you are at, with a margin to leave it (hysteresis): the one you were at counts until you are well clear. */
export function placeAt(x, z, current = null) {
  if (!isHome()) return null;
  if (current) { const p = placeById(current); if (p && Math.hypot(x - p.x, z - p.z) < p.r + TRAVEL.route.leave) return current; }
  for (const p of PLACES) if (Math.hypot(x - p.x, z - p.z) < p.r) return p.id;
  return null;
}
export function cleanTravel(t) {
  const out = { v: 1, routes: {}, at: null, from: null, leg: null, hands: [], payDay: 0, earnMark: 0 };
  if (!t || typeof t !== 'object') return out;
  if (t.routes && typeof t.routes === 'object') for (const [k, r] of Object.entries(t.routes)) {
    const [a, b] = k.split('~'); if (!placeById(a) || !placeById(b) || !r) continue;
    if (Number.isFinite(r.km) && r.km > 0 && Number.isFinite(r.sec) && r.sec > 0) out.routes[routeKey(a, b)] = { km: r.km, sec: r.sec, n: Math.max(1, r.n | 0) };
  }
  out.at = placeById(t.at) ? t.at : null; out.from = placeById(t.from) ? t.from : null;
  out.leg = t.leg && Number.isFinite(t.leg.d) && Number.isFinite(t.leg.s) ? { d: t.leg.d, s: t.leg.s, e: Number.isFinite(t.leg.e) ? t.leg.e : 0 } : null;
  if (Array.isArray(t.hands)) for (const h of t.hands) if (h && HAND_TYPES.some((x) => x.id === h.type) && !out.hands.some((x) => x.type === h.type))
    out.hands.push({ id: 'hand:' + h.type, type: h.type, job: JOBS.includes(h.job) ? h.job : null });
  out.payDay = Math.max(0, t.payDay | 0); out.earnMark = Math.max(0, +t.earnMark || 0);
  return out;
}
/**
 * Route recording. Call about once a second with the boat's place and whether you are sailing her yourself.
 * T = state.g.travel. Returns null, or { arrived: placeId, route?: { key, km, sec, n, first } } on arriving somewhere.
 * A route counts when you leave one place and sail into another one yourself; a jump (a skipper, fast travel, a load)
 * clears the leg, so only voyages you sailed are known to a skipper.
 */
export function stepRoute(T, x, z, sec, sailing, mem, jumpK = 1) {   // jumpK: a standing watch (voyage.js) moves her jumpK times faster
  const R = TRAVEL.route;
  let jumped = false;
  if (mem.x != null) { const j = Math.hypot(x - mem.x, z - mem.z); if (j > R.jump * jumpK) jumped = true; else if (T.leg && sailing) T.leg.d += j; }
  mem.x = x; mem.z = z;
  if (jumped) { T.leg = null; T.from = null; T.at = placeAt(x, z, null); return null; }
  const here = placeAt(x, z, T.at);
  if (T.at && !here) { const A = placeById(T.at); T.from = T.at; T.at = null; T.leg = { d: 0, s: 0, e: Math.max(0, Math.hypot(x - A.x, z - A.z) - A.land) }; return null; }
  if (!T.at && here) {
    T.at = here; let out = { arrived: here };
    if (T.from && T.from !== here && T.leg && T.leg.d >= R.minKm * 1000) {
      // the open-water leg you sailed, and the approaches at each end (from and to the landings) at the same pace
      const B = placeById(here), ends = (T.leg.e || 0) + Math.max(0, Math.hypot(x - B.x, z - B.z) - B.land);
      const key = routeKey(T.from, here), km = (T.leg.d + ends) / 1000, sec = Math.round(T.leg.s * (1 + ends / T.leg.d)), old = T.routes[key];
      const r = T.routes[key] = old ? { km: Math.min(old.km, km), sec: Math.min(old.sec, sec), n: old.n + 1 } : { km, sec, n: 1 };
      out.route = { key, ...r, first: !old };
    }
    T.leg = null; T.from = null;
    return out;
  }
  if (!T.at && T.leg) T.leg.s += sec;
  return null;
}

// ───────────────────────── Prices and rules (pure) ─────────────────────────
/** Sample the weather along a voyage: weatherAt(x, z, T) -> sigma (0 fair .. 1 storm). */
function worstAlong(weatherAt, a, b, T0, sec) {
  let worst = 0, mid = 0;
  for (const k of [0, 0.25, 0.5, 0.75, 1]) {
    const s = weatherAt(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, T0 + sec * k) || 0;
    if (k === 0) continue; worst = Math.max(worst, s); if (k === 0.5) mid = s;
  }
  return { worst, mid, start: weatherAt(a.x, a.z, T0) || 0 };
}
/** The skipper's rate as the menu says it (the ketch's big stores cut the fee, ketch.js skipperFee, so her text names her own rate). */
export function skipperRateText(stores = null) {
  const k = stores ? stores.skipperFee : 1, usual = TRAVEL.skipper.perKm;
  return k === 1 ? `${usual} coins a kilometre.` : `${Math.round(usual * k)} coins a kilometre, instead of the usual ${usual}, because your boat carries big stores.`;
}
/** A hired skipper on a route you sailed: { ok, reason?, fee, sec, delay, line, km }. */
export function skipperQuote({ routes, from, to, money = 0, weatherAt = () => 0, now = 0, solo = true, stores = null }) {   // stores: ketch.js storesOf (her fee and weather delay)
  const S = TRAVEL.skipper, A = placeById(from), B = placeById(to);
  if (!A || !B || from === to) return { ok: false, reason: 'Choose somewhere else to go.' };
  const r = routes[routeKey(from, to)];
  if (!r) return { ok: false, reason: `You have not sailed between ${A.name} and ${B.name} yourself yet. A skipper only takes a route you know.` };
  const fee = Math.max(S.minFee, Math.round(S.perKm * r.km * (stores ? stores.skipperFee : 1))), base = r.sec * S.slow, dk = stores ? stores.stormDelayK : 1;
  const w = worstAlong(weatherAt, A, B, now, base);
  let delay = 0, line = LINES.skipperGo[(r.n + Math.round(r.km * 10)) % LINES.skipperGo.length];
  if (w.worst > S.storm) { delay = base * S.stormDelay * dk; line = LINES.skipperStorm; }
  else if (w.worst > S.squall) { delay = base * S.squallDelay * dk; line = LINES.skipperSquall; }
  const out = { ok: true, fee, sec: base + delay, delay, line, km: r.km, from: A, to: B, risk: w.worst };
  if (!solo) return { ...out, ok: false, reason: 'A hired skipper is for solo games for now.' };
  if (w.start > S.storm) return { ...out, ok: false, reason: 'No skipper will cast off in a storm. Wait for it to pass.' };
  if (money < fee) return { ...out, ok: false, reason: `Not enough money: the skipper asks ${fee} coins and you have ${money}.` };
  return out;
}
/** Fast travel between two of your outposts (or home): { ok, reason?, price, sec, km }.
 *  from / to: { id, name, x, z, jetty (bool), beacon (bool), home? }. here: you and the boat are at `from`. */
export function fastQuote({ from, to, money = 0, here = true, weatherAt = () => 0, now = 0, solo = true }) {
  const F = TRAVEL.fast;
  if (!from || !to) return { ok: false, reason: 'Fast travel goes between your own outposts.' };
  if (from.id === to.id) return { ok: false, reason: `You are at ${to.name} already.` };
  const km = Math.hypot(to.x - from.x, to.z - from.z) / 1000;
  const price = Math.round((F.base + F.perKm * km) * (to.beacon ? F.beacon : 1)), sec = km * 1000 / F.speed;
  const out = { ok: false, price, sec, km };
  if (!solo) return { ...out, reason: 'Fast travel is for solo games for now.' };
  if (!from.jetty && !from.home) return { ...out, reason: `${from.name} has no jetty yet. Fast travel needs a jetty at both ends.` };
  if (!to.jetty && !to.home) return { ...out, reason: `${to.name} has no jetty yet. Fast travel needs a jetty at both ends.` };
  if (!here) return { ...out, reason: 'Bring the boat to one of your outposts or home first. Fast travel starts from there.' };
  if ((weatherAt(from.x, from.z, now) || 0) > F.storm || (weatherAt(to.x, to.z, now + sec) || 0) > F.storm) return { ...out, reason: 'There is a storm on the way. Wait for it to pass.' };
  if (money < price) return { ...out, reason: `Not enough money: it costs ${price} coins and you have ${money}.` };
  return { ...out, ok: true };
}
/** What the hired hands take in the morning: share of yesterday's earnings, per hand. */
export const shareDue = (earned, hands) => Math.max(0, Math.round(Math.max(0, earned) * TRAVEL.hands.share * Math.max(0, hands)));
/** Places aboard for hands: the boat's crew less you. */
export const handCap = (tier, tiers) => Math.max(0, ((tiers && tiers[tier] && tiers[tier].crew) || 2) - 1);
/** The lines of the voyage between two places (for the card). */
export function voyageLines(A, B, { outpost = false } = {}) {
  const L = LINES.between, out = [];
  if (A.id === 'home') out.push(L.fromHome);
  const segD = (P) => { const vx = B.x - A.x, vz = B.z - A.z, k = clamp(((P.x - A.x) * vx + (P.z - A.z) * vz) / (vx * vx + vz * vz || 1), 0, 1); return Math.hypot(A.x + vx * k - P.x, A.z + vz * k - P.z); };
  if (segD(KESTREL) < 1200) out.push(L.kestrel);
  for (const id of ['mangrove', 'cays']) if (A.id === id || B.id === id) out.push(L[id]);
  if (B.id === 'whalebone') out.push(L.whalebone);
  if (B.id === 'volcano') out.push(L.volcano);
  out.push(outpost ? L.jetty : L.ashore);
  return out;
}

// ───────────────────────── The crew (roster.js is the one list) ─────────────────────────
/** A hired hand's id on the roster. Old saves used 'hand:<type>' in state.g.travel.hands. */
export const handId = (type) => 'hand-' + type;
/** Moves the hired hands of an old save (state.g.travel.hands) onto the roster as source 'hired', keeping their jobs as
 *  stations where the station is free. Returns how many were added. */
export function migrateHands(state, R = getRoster(state)) {
  const t = state.g.travel; if (!t || !Array.isArray(t.hands) || !t.hands.length) return 0;
  let n = 0;
  for (const h of t.hands) {
    if (!h || !HAND_TYPES.some((x) => x.id === h.type)) continue;
    const id = handId(h.type);
    if (!R.has(id) && R.add({ id, name: typeOf(h.type).name, source: 'hired', status: 'crew', wage: { share: TRAVEL.hands.share }, data: { type: h.type } })) n++;
    if (JOBS.includes(h.job) && !R.at(h.job)) R.assign(id, h.job);
  }
  t.hands = [];
  return n;
}
/** The hired hands on the roster. */
export const hiredOf = (R) => R.list().filter((m) => m.source === 'hired');
/** travel.roster: this module's view of the members aboard (see the header). state: the game state (roster.js getRoster). */
export function createRoster(state, planOf = () => null) {
  const R = getRoster(state), cache = new Map();
  function view(m) {   // one object per member, reused (refreshHands reads these once a second)
    let v = cache.get(m.id);
    if (!v || v.m !== m) { const type = m.data && m.data.type; v = { m, id: m.id, name: m.name, kind: m.source === 'hired' ? 'hired' : 'rescued', type, job: null, lines: m.source === 'hired' ? typeOf(type) : null }; cache.set(m.id, v); }
    v.job = m.station; return v;
  }
  const list = () => R.aboard().map(view);
  function assign(id, job, cap = Infinity) {
    if (job != null && !JOBS.includes(job) && !mastJobsOf(planOf()).includes(job)) return { ok: false, text: 'There is no such job aboard.' };
    const m = R.get(id); if (!m) return { ok: false, text: 'Nobody by that name is on your crew.' };
    if (!job) { R.unassign(id); return { ok: true, text: `${m.name} stands down.` }; }
    if (m.status !== 'crew') return { ok: false, text: `${m.name} is not aboard. Bring them aboard first.` };
    const others = R.aboard().filter((x) => x.station && x.id !== id && x.station !== job).length;
    if (others + 1 > cap) return { ok: false, text: `This boat has room for ${cap} ${cap === 1 ? 'hand' : 'hands'} besides you. Stand someone down first.` };
    const r = R.assign(id, job); if (!r.ok) return { ok: false, text: r.reason };
    return { ok: true, text: `${m.name} takes the ${jobName(job, planOf()).toLowerCase()}.` };
  }
  return {
    list, assign,
    jobOf: (job) => { const m = R.at(job); return m && m.status === 'crew' ? view(m) : null; },
    onChange: (fn) => R.onChange(() => fn()),
    roster: R,
  };
}

// ───────────────────────── The module ─────────────────────────
export function createTravel({ state, boat, player, yard, ocean, world, weather, menu, cam, net, town, outposts, tiers, schools }) {
  const T = () => { if (!state.g.travel || state.g.travel.v !== 1) state.g.travel = cleanTravel(state.g.travel); return state.g.travel; };
  state.on('load', () => { state.g.travel = cleanTravel(state.g.travel); migrateHands(state); mem.x = null; });
  const roster = createRoster(state, () => yard && yard.plan), crew = roster.roster;
  T(); migrateHands(state);
  if (typeof window !== 'undefined') { window.__tw = window.__tw || {}; window.__tw.roster = crew; }
  const say = (text) => { if (player.say) player.say(text); else state.emit('message', text); };
  const solo = () => !net || !net.mode || net.mode === 'solo';
  // co-op (coophome.js): the host decides fast travel and the skipper, and only with everyone aboard; sleep waits for everyone
  const coopBlock = () => { if (solo()) return null; const C = coopHub.inst; return C ? C.travelGate() : 'Fast travel is for solo games for now.'; };
  const goOk = () => !coopBlock();
  const why = (q) => { if (q && yard && yard.tender) { q.ok = false; q.reason = 'Hoist the ship\'s boat aboard first: your ship is still at anchor where you left her.'; return q; }   // (shipsboat.js)
    const b = coopBlock(); if (b && q && !q.ok) { q.reason = b; } return q; };
  const pilot = yard && yard.pilot;
  const tier = () => (yard && yard.record ? yard.record.tier | 0 : 0);
  const draught = () => ((tiers && tiers[(yard && yard.shown ? yard.shown.tier : 0) | 0]) || { draught: 1.2 }).draught || 1.2;
  const mine = () => !yard || !yard.shown || yard.shown === yard.record;   // sailing my own boat (not a friend's)
  const myStores = () => storesOf(tiers && tiers[tier()]), shownStores = () => storesOf(tiers && tiers[(yard && yard.shown ? yard.shown.tier : 0) | 0]);   // the ketch's stores (ketch.js), or null
  const aboard = () => player.mode === 'helm' || player.mode === 'crew';
  const weatherAt = (x, z, Tw) => (weather && weather.at ? weather.at(x, z, Tw).sigma : 0);
  const nowW = () => ((state.g.day || 1) - 1) * DAY_SECONDS + state.g.time;

  // ── the wind vane: shipyard.js asks this for the tiller (vaneRudder) ──
  const vane = { was: false, h0: 0, slack: false, tell: 0 };
  if (pilot) pilot.steer = (b, p) => vaneRudder(b, p);

  // ── hands at work: wraps boat.update (outermost). With nobody at a job the call goes straight through. ──
  const helmHand = { hdg: 0, stopping: false, on: false };
  let sailsBase = null;
  const baseUpdate = boat.update;
  boat.update = (dt, t, input) => {
    if (!hands.any) return baseUpdate(dt, t, input);
    const plan = yard && yard.plan;
    // Sails: a hand trims every sail of a big rig, and the main sheet while W and S are at rest (as self-tailing winches do).
    if (hands.sails && plan) { if (!sailsBase || sailsBase.plan !== plan) sailsBase = { plan, auto: plan.auto, rate: plan.autoRate }; plan.auto = true; plan.autoRate = Math.max(plan.autoRate || 0, 0.4); }
    else if (sailsBase && sailsBase.plan === plan) { plan.auto = sailsBase.auto; plan.autoRate = sailsBase.rate; sailsBase = null; }
    const a0 = boat.autoTrim; if (hands.sails) boat.autoTrim = true;
    // Helm: a hand steers while you are on deck, if the vane is not steering.
    let r0 = null;
    if (hands.helm && input && player.mode === 'crew' && !boat.anchored && !(pilot && pilot.on) && solo() && !boat.puppet) {
      if (!helmHand.on) { helmHand.on = true; helmHand.hdg = boat.heading; helmHand.stopping = false; sayHand('helm', 'helm'); }
      r0 = input.rudder; input.rudder = handHelm(boat, helmHand, world.groundAt, draught());
      if (helmHand.stopping && !helmHand.told) { helmHand.told = true; say('Shallow water ahead. Your hand brings her head to wind and stops her.'); }
    } else if (helmHand.on) { helmHand.on = false; helmHand.told = false; }
    baseUpdate(dt, t, input);
    boat.autoTrim = a0;
    if (r0 !== null) input.rudder = r0;
  };
  const hands = { any: false, helm: null, sails: null, look: null };
  function refreshHands() {
    const on = mine() && aboard();
    hands.helm = on ? roster.jobOf('helm') : null; hands.sails = on ? roster.jobOf('sails') : null; hands.look = on ? roster.jobOf('look') : null;
    hands.any = !!(hands.helm || hands.sails || hands.look);
  }
  let handT = -99;
  function sayHand(job, kind) {
    const m = hands[job]; if (!m || clock - handT < 6) return; handT = clock;
    const L = m.lines || {}; const line = L[kind]; if (line) say(`${m.name}: "${line}"`);
  }

  // ── sleeping aboard (Z, the bunk) and in an outpost hut ──
  function docked() {
    if (boat.docked || (typeof window !== 'undefined' && window.__tw && window.__tw.docking && window.__tw.docking.moored)) return true;   // made fast with docking.js
    if (Math.abs(boat.speed) > TRAVEL.sleep.dockSpeed) return false;
    if (!atHome()) return false;   // the Key's dock, Gullhaven's quay and the outposts are home places (Phase 11, regiongate.js)
    const p = boat.position, R = TRAVEL.sleep.dockR, D = world.dock;
    if (D && Number.isFinite(D.zend)) { const z = clamp(p.z, Math.min(D.zend, D.zroot), Math.max(D.zend, D.zroot)); if (Math.hypot(p.x - D.x, p.z - z) < R) return true; }
    const q = town && town.layout && town.layout.quay;
    if (q) { const x = clamp(p.x, q.x0, q.x1), z = clamp(p.z, q.z0, q.z1); if (Math.hypot(p.x - x, p.z - z) < R) return true; }
    return !!(outposts && outposts.berthNear(p.x, p.z, R));
  }
  const night = () => { const h = state.hour(); return h >= TRAVEL.sleep.from || h < TRAVEL.sleep.until; };
  // the sea anchor (Phase 11 3.3): her own boat's level of it, and whether there is sea room for it
  const seaAnchor = () => (yard && yard.record && yard.shown === yard.record && yard.record.up ? yard.record.up.seaanchor | 0 : 0);
  const landKm = () => { let d = Infinity; const p = boat.position; for (const I of regionIslands()) d = Math.min(d, Math.hypot(p.x - I.x, p.z - I.z) - (I.r || 0)); return Math.max(0, d) / 1000; };
  // In the one connected sea the distance counts only on a star voyage (starvoyage.js, a job) and out past the last islands.
  const seaRoom = () => (ONE && atHome() && !((state.g.town && state.g.town.m && state.g.town.m.act) || []).some((j) => j && j.k === 'starvoyage')) || landKm() > TRAVEL.sleep.seaKm;
  function sleepRule({ ashore = false, rest = false } = {}) {   // rest: in the bunk by day, until the evening (TRAVEL.sleep.rest)
    if (!night() && !rest) return { ok: false, text: `Too early to sleep. ${ashore ? 'The hut' : 'The bunk'} is for after dark (from ${TRAVEL.sleep.from}:00).` };
    if (ashore) return { ok: true };
    if (boat.anchorState === 'set' || docked()) return { ok: true };
    if (seaAnchor() && !boat.anchored) {
      if (seaRoom()) return { ok: true, sea: true };
      return { ok: false, text: `The sea anchor needs open water, more than ${TRAVEL.sleep.seaKm} km from land. Here, drop the anchor (X) or tie up at a dock.` };
    }
    if (boat.anchored) return { ok: false, text: 'Let the anchor settle first.' };
    return { ok: false, text: 'Drop the anchor (X) or tie up at a dock before you turn in. A drifting boat is no place to sleep.' };
  }
  /** Moves the game clock on by sec in steps of an hour at most, so the weather, the tide and every hourly listener move on. */
  function skipClock(sec, onHour) {
    let left = Math.max(0, sec);
    while (left > 1e-6) {
      const toHour = HOUR_S - (state.g.time % HOUR_S), step = Math.min(left, toHour > 1e-6 ? toHour : HOUR_S);
      state.advanceTime(step); left -= step;
      if (onHour && onHour(left) === false) return false;
    }
    return true;
  }
  const settleWeather = () => { if (weather && weather.force) weather.force(weather.forced, { instant: true }); };
  function sleep(opts = {}) {
    const r = sleepRule(opts); if (!r.ok) { say(r.text); return r; }
    { const C = coopHub.inst; if (C && C.sleepGate(opts.ashore ? 'hut' : 'bunk', () => sleep(opts))) return { ok: true, waiting: true }; }
    const safe = opts.ashore || docked(), sea = !!r.sea;
    const stormAt = Math.max(shownStores() ? shownStores().sleepStorm : TRAVEL.sleep.storm, sea ? TRAVEL.sleep.seaStorm[seaAnchor()] || 0 : 0);   // (lying to a sea anchor: its own limit)
    if (sea) boat.speed = 0;   // the sails handed and the sea anchor streamed: she lies head to sea where she is
    const cur = state.g.time, dayRest = !night(), wake = (dayRest ? TRAVEL.sleep.rest : TRAVEL.sleep.wake) * HOUR_S, target = cur < wake ? wake - cur : DAY_SECONDS - cur + wake;
    let woke = false;
    card.show(() => {
      const modes = typeof window !== 'undefined' && window.__tw && window.__tw.modes;   // Survival: the meters rest while you sleep
      if (modes && modes.sleeping) modes.sleeping(true);
      skipClock(target, (left) => {
        if (safe || target - left < HOUR_S) return true;   // (the first hour you sleep through anything)
        if (weatherAt(boat.position.x, boat.position.z, nowW()) > stormAt) { woke = true; return false; }   // a blow at anchor wakes you (the ketch rides out more)
        return true;
      });
      if (modes && modes.sleeping) modes.sleeping(null);
      settleWeather(); state.emit('change'); state.save();
      const pool = woke ? LINES.sleepStorm : dayRest ? LINES.sleep.filter((l) => !/Dawn|oil lamp/.test(l)) : LINES.sleep, line = pool[(state.g.day * 7 + Math.floor(state.hour())) % pool.length];
      return { title: `Day ${state.g.day}`, lines: [line, ...(sea ? ['She lay head to sea on the sea anchor.'] : []), woke ? `You woke at ${state.clockText().split(', ')[1]}. Game saved.` : `You slept until ${state.clockText().split(', ')[1]}. Game saved.`] };
    });
    return { ok: true, woke, sea };
  }
  if (yard) yard.sleepHook = ({ rest = false } = {}) => sleep({ rest });
  if (outposts) outposts.onSleep = (o) => sleep(o);

  // ── the voyage card (sleep, skipper, fast travel, building): the game pauses behind it ──
  const card = (() => {
    let el = null, busy = false;
    function show(work, { hold = 2400 } = {}) {
      if (busy) return; busy = true;
      pauseHold(state, 'travel-card', () => busy);
      el = document.createElement('div'); el.className = 'twv-fade';
      el.innerHTML = '<div class="twv-card"></div>'; document.body.appendChild(el);
      void el.offsetWidth; el.style.opacity = '1';
      setTimeout(() => {
        let res = null; try { res = work(); } catch (e) { console.error(e); res = { title: 'Travel', lines: ['Something went wrong on the way.'] }; }
        const c = el.firstChild; c.innerHTML = `<b>${esc(res.title)}</b>${res.lines.map((l) => `<span>${esc(l)}</span>`).join('')}`;
        c.style.opacity = '1';
        setTimeout(() => {
          c.style.opacity = '0'; el.style.opacity = '0';
          setTimeout(() => { el.remove(); el = null; busy = false; pauseRelease(state, 'travel-card'); }, 700);
        }, hold + 500 * res.lines.length);
      }, 700);
    }
    return { show, get busy() { return busy; } };
  })();

  // ── where the boat goes on arrival ──
  function anchorageAt(placeId, fromX, fromZ) {
    const P = placeById(placeId);
    if (placeId === 'home') { const s = world.spawn || { x: 0, z: -80, heading: 1.15 }; return { x: s.x, z: s.z, heading: s.heading }; }
    const q = placeId === 'cliffs' && town && town.layout && town.layout.quay;
    if (q && q.moor) { const ax = q.dir ? 0 : Math.PI / 2; return { x: q.moor.x, z: q.moor.z, heading: q.dv && q.dv[0] ? Math.PI / 2 : ax }; }
    const site = outposts && outposts.sites.find((s) => s.island === placeId && outposts.has(s.id, 'jetty'));
    if (site) return { x: site.berth.x, z: site.berth.z, heading: site.berth.heading, site };
    // an anchorage: 4 to 14 m of water off the side you came from, clear of the shallows all round
    const I = ISLANDS.find((i) => i.id === placeId), g = world.groundAt, a0 = Math.atan2(fromX - I.x, fromZ - I.z);
    for (let k = 0; k <= 36; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 18);
      for (let r = I.r * 0.4; r < I.r * 2.2; r += 10) {
        const x = I.x + Math.sin(a) * r, z = I.z + Math.cos(a) * r, d = -g(x, z);
        if (d < 4) continue; if (d > 14) break;
        let clear = true; for (let q2 = 0; q2 < 8 && clear; q2++) if (-g(x + Math.sin(q2 * 0.785) * 22, z + Math.cos(q2 * 0.785) * 22) < 2.5) clear = false;
        if (clear) return { x, z, heading: a };
      }
    }
    return { x: P.x + Math.sin(a0) * (P.r + 200), z: P.z + Math.cos(a0) * (P.r + 200), heading: a0 };
  }
  function arriveAt(dest, placeId) {
    boat.restoreRig({ anchor: 0 });
    boat.position.set(dest.x, 0, dest.z); boat.heading = dest.heading; boat.speed = 0;
    boat.restoreRig({ anchor: 1 });
    if (pilot) pilot.on = false;
    if (player.mode !== 'helm') player.setMode('helm');
    if (cam && cam.reset) cam.reset(boat.heading);
    const tv = T(); tv.at = placeId; tv.from = null; tv.leg = null; mem.x = dest.x; mem.z = dest.z;
  }

  // ── skipper and fast travel ──
  function routes() { return Object.entries(T().routes).map(([k, r]) => { const [a, b] = k.split('~'); return { a, b, ...r }; }); }
  const herePlace = () => placeAt(boat.position.x, boat.position.z, null);
  const boatReady = () => aboard() || Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < 80;
  function skipperTo(to) {
    const from = herePlace();
    if (!from) return { ok: false, text: 'A skipper starts from a landing: bring the boat in to an island first.' };
    if (!boatReady()) return { ok: false, text: 'Go back aboard first. The skipper sails your own boat.' };
    const q = why(skipperQuote({ routes: T().routes, from, to, money: state.g.money, weatherAt, now: nowW(), solo: goOk(), stores: myStores() }));
    if (!q.ok) return { ok: false, text: q.reason };
    state.addMoney(-q.fee);
    const A = placeById(from), B = placeById(to);
    card.show(() => {
      skipClock(q.sec);
      const dest = anchorageAt(to, boat.position.x, boat.position.z); arriveAt(dest, to);
      settleWeather(); state.emit('change'); state.save();
      const hrs = q.sec / HOUR_S, inLine = LINES.skipperIn[(state.g.day + Math.round(hrs)) % LINES.skipperIn.length];
      return { title: `${A.name} to ${B.name}`, lines: [`The skipper: "${q.line}"`, ...voyageLines(A, B, { outpost: !!dest.site }).slice(0, 2),
        `${hrs < 1.5 ? 'About an hour' : `${Math.round(hrs)} hours`} later: "${inLine}"`, `${q.fee} coins to the skipper. Game saved.`] };
    }, { hold: 2600 });
    return { ok: true, text: '' };
  }
  function fastPoints() {
    const pts = [{ id: 'home', name: 'Driftwood Key', x: world.spawn ? world.spawn.x : 0, z: world.spawn ? world.spawn.z : -80, jetty: true, beacon: false, home: true, place: 'home' }];
    if (outposts) for (const s of outposts.sites) if (outposts.has(s.id, 'jetty')) pts.push({ id: s.id, name: s.name, x: s.berth.x, z: s.berth.z, jetty: true, beacon: outposts.has(s.id, 'beacon'), place: s.island, site: s });
    return pts;
  }
  function fastHere() {
    const b = boat.position, R = TRAVEL.fast.reach;
    return fastPoints().find((p) => Math.hypot(b.x - p.x, b.z - p.z) < (p.home ? 400 : R)) || null;
  }
  function fastQuoteTo(id) {
    const from = fastHere(), to = fastPoints().find((p) => p.id === id);
    return why(fastQuote({ from: from || { id: '-', name: 'here', x: boat.position.x, z: boat.position.z, home: true }, to, money: state.g.money,
      here: !!from && boatReady(), weatherAt, now: nowW(), solo: goOk() }));
  }
  function fastTo(id) {
    const q = fastQuoteTo(id); if (!q.ok) return { ok: false, text: q.reason };
    const from = fastHere(), to = fastPoints().find((p) => p.id === id);
    state.addMoney(-q.price);
    card.show(() => {
      skipClock(q.sec);
      const dest = to.home ? anchorageAt('home', 0, 0) : { x: to.site.berth.x, z: to.site.berth.z, heading: to.site.berth.heading, site: to.site };
      arriveAt(dest, to.place);
      settleWeather(); state.emit('change'); state.save();
      const A = placeById(from.place), B = placeById(to.place);
      return { title: `${from.name} to ${to.name}`, lines: [...voyageLines(A, B, { outpost: !to.home }).slice(-3),
        `${Math.max(1, Math.round(q.sec / HOUR_S))} ${Math.round(q.sec / HOUR_S) <= 1 ? 'hour' : 'hours'} on the way. ${q.price} coins paid. Game saved.`] };
    });
    return { ok: true, text: '' };
  }

  // ── hands: hiring, the morning share ──
  const inPort = () => { const p = herePlace(); if (p === 'home' || p === 'cliffs') return true; const s = outposts && outposts.siteNear(boat.position.x, boat.position.z, 200); return !!(s && outposts.has(s.id, 'hut')); };
  function hire(type) {
    const tv = T(); if (!HAND_TYPES.some((x) => x.id === type)) return { ok: false, text: 'There is no such hand for hire.' };
    if (crew.has(handId(type))) return { ok: false, text: 'That hand is on your crew already.' };
    if (!inPort()) return { ok: false, text: 'Hands are hired in port: at Driftwood Key, Gullhaven or an outpost with a hut.' };
    if (state.g.money < TRAVEL.hands.hire) return { ok: false, text: `Not enough money: hiring costs ${TRAVEL.hands.hire} coins and you have ${state.g.money}.` };
    state.addMoney(-TRAVEL.hands.hire); crew.add({ id: handId(type), name: typeOf(type).name, source: 'hired', status: 'crew', wage: { share: TRAVEL.hands.share }, data: { type } });
    if (!tv.payDay) { tv.payDay = state.g.day; tv.earnMark = state.g.stats.earned || 0; }
    state.save();
    return { ok: true, text: `${typeOf(type).name} joins your crew. Give them a job aboard.` };
  }
  function letGo(type) { if (!crew.remove(handId(type))) return { ok: false, text: '' }; state.save(); return { ok: true, text: `${typeOf(type).name} leaves your crew.` }; }
  function payShare() {
    const tv = T(), earned = state.g.stats.earned || 0;
    const nHands = hiredOf(crew).length;
    if (!nHands) { tv.payDay = state.g.day; tv.earnMark = earned; return; }
    if (state.g.day <= tv.payDay) return;
    const due = Math.min(state.g.money, shareDue(earned - tv.earnMark, nHands));
    tv.payDay = state.g.day; tv.earnMark = earned;
    if (due > 0) { state.addMoney(-due); say(`Your hired hands took their share of yesterday's sales: ${due} coins.`); }
  }
  state.on('time', () => payShare());
  state.on('catch', (item) => { if (item && item.weight >= 8 && hands.any) { const m = hands.helm || hands.sails || hands.look; const L = m && m.lines; if (L && L.catch && clock - handT > 6) { handT = clock; say(`${m.name}: "${L.catch}"`); } } });

  // ── per frame ──
  const mem = { x: null, z: null };
  // The origin moved (origin.js): the boat's last place moves with it, so the route log sees no jump.
  onShift((dx, dz) => { if (mem.x != null) { mem.x -= dx; mem.z -= dz; } }, 'travel');
  let clock = 0, slow = 0, shoalT = -99, lookT = -99, lastSigma = 0, pace = 1;   // pace: voyage.js sets the passage factor while a watch runs
  function update(dt, t) {
    clock += dt;
    // the vane while it steers: shifts, slack air
    if (pilot && pilot.on) {
      if (!vane.was) { vane.was = true; vane.h0 = boat.heading; vane.slack = false; }
      if (!pilot.compass) {
        const slackNow = !(boat.aws >= TRAVEL.vane.slackAws);
        if (slackNow && !vane.slack) say(LINES.vaneSlack);
        vane.slack = slackNow;
        if (!slackNow && Math.abs(wrapPi(boat.heading - vane.h0)) > TRAVEL.vane.shift && Math.abs(wrapPi(boat.twa - pilot.twa)) < 0.2) { vane.h0 = boat.heading; say(LINES.vaneShift); }
      }
    } else vane.was = false;
    if ((slow -= dt) > 0) return;
    slow = 1;
    refreshHands();
    // routes: only voyages you sail yourself, in your own boat, solo or as the host
    const sailing = aboard() && mine() && !boat.puppet && !card.busy;
    const ev = stepRoute(T(), boat.position.x, boat.position.z, pace, sailing, mem, pace);   // under a watch a second counts as pace game seconds
    if (ev && ev.arrived) state.emit('arrived', { to: ev.arrived, route: ev.route ? ev.route.key : null, tier: state.g.yard ? state.g.yard.tier | 0 : 0 });   // achievements.js
    if (ev && ev.route && ev.route.first) say(`Route sailed: ${placeById(ev.route.key.split('~')[0]).name} and ${placeById(ev.route.key.split('~')[1]).name}. A hired skipper can take you along it now.`);
    // shallow water ahead while the vane, a hand or a lookout has the watch
    const watching = (pilot && pilot.on) || helmHand.on || hands.look;
    if (watching && aboard() && Math.abs(boat.speed) > 0.8 && clock - shoalT > TRAVEL.shoal.quiet) {
      const range = hands.look ? TRAVEL.shoal.lookout : TRAVEL.shoal.look;
      const d = shoalAhead(world.groundAt, boat.position.x, boat.position.z, boat.heading, range, draught() + TRAVEL.shoal.margin);
      if (d > 0) { shoalT = clock; say(hands.look ? `${hands.look.name}: shallow water about ${Math.round(d / 10) * 10} m ahead.` : `Shallow water ${Math.round(d / 10) * 10} m ahead. Take the helm.`); }
    }
    // the lookout's calls: rain coming, birds working a bait ball
    if (hands.look && hands.look.lines && clock - lookT > 45) {   // rescued crew call what they see through villagers.js
      const L = hands.look.lines || {}, kind = L.lookKind || 'rain', h = boat.heading, ax = boat.position.x + Math.sin(h) * 900, az = boat.position.z + Math.cos(h) * 900;
      const s = weatherAt(ax, az, nowW() + 300);
      if (kind === 'rain' && s > 0.27 && lastSigma <= 0.27) { lookT = clock; say(`${hands.look.name}: "${L.look}"`); }
      else if (kind === 'birds' && schools && typeof schools.baitBallNear === 'function') { const n = schools.baitBallNear(boat.position.x, boat.position.z, 700); if (n) { lookT = clock; say(`${hands.look.name}: "${L.look}"`); } }
      else if (kind === 'boat' && typeof window !== 'undefined' && window.__tw && window.__tw.rescues && typeof window.__tw.rescues.nearest === 'function') { const n = window.__tw.rescues.nearest(boat.position.x, boat.position.z, 900); if (n) { lookT = clock; say(`${hands.look.name}: "${L.look}"`); } }
      lastSigma = s;
    }
  }

  // ───────────────────────── The panel ─────────────────────────
  injectCss();
  const root = document.createElement('div'); root.className = 'twv-root';
  root.innerHTML = '<div class="twv-panel" role="dialog" aria-label="Travel and crew"></div>';
  const panel = root.firstChild;
  let isOpen = false, tab = 'here', siteId = null, note = '', bad = false;
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (!b) return; act(b.dataset.act, b.dataset); });
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  function open(t0, site) {
    if (card.busy) return;
    siteId = site || (outposts && (outposts.siteNear(player.position.x, player.position.z) || outposts.siteNear(boat.position.x, boat.position.z) || {}).id) || null;
    tab = t0 || (siteId ? 'here' : 'skipper'); note = ''; bad = false;
    if (!isOpen) { isOpen = true; pauseHold(state, 'travel', () => isOpen); document.body.appendChild(root); }
    render();
  }
  function close() { if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'travel'); }
  if (outposts) outposts.onOpen = (id) => open('here', id);
  // the pause menu: "Travel and crew" (not on the title screen)
  const extra = { label: 'Travel and crew', sub: 'Skipper, fast travel, hired hands, outposts', run: () => { if (menu.close) menu.close(); setTimeout(() => open(), 0); } };
  function syncMenu() {
    if (!menu || !Array.isArray(menu.extras)) return;
    const i = menu.extras.indexOf(extra), want = !menu.onTitle;
    if (want && i < 0) { menu.extras.push(extra); if (menu.refresh) menu.refresh(); } else if (!want && i >= 0) { menu.extras.splice(i, 1); if (menu.refresh) menu.refresh(); }
  }
  if (menu) { const oq = menu.onQuit; menu.onQuit = (...a) => { const i = menu.extras.indexOf(extra); if (i >= 0) menu.extras.splice(i, 1); return oq ? oq(...a) : undefined; }; }
  setInterval(syncMenu, 500);
  syncMenu();

  const coins = (n) => `${Math.round(n).toLocaleString('en-GB')} ${Math.round(n) === 1 ? 'coin' : 'coins'}`;
  const hoursText = (sec) => { const h = sec / HOUR_S; return h < 1 ? 'under an hour' : `about ${Math.round(h)} ${Math.round(h) === 1 ? 'hour' : 'hours'}`; };
  const matsText = (m) => Object.entries(m).map(([k, n]) => `${n} ${({ wood: 'timber', stone: 'stone', rope: 'rope' })[k]}`).join(', ');
  const btn = (label, a, data = {}, off = false) => `<button type="button" class="twv-btn" data-act="${a}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(String(v))}"`).join('')}${off ? ' disabled' : ''}>${esc(label)}</button>`;

  function render() {
    if (!isOpen) return;
    const tabs = [['here', 'Outpost'], ['skipper', 'Skipper'], ['fast', 'Fast travel'], ['hands', 'Hands'], ['supplies', 'Supplies']];
    let h = `<div class="twv-head"><b>Travel and crew</b><span class="twv-money">${coins(state.g.money)}</span><button type="button" class="twv-x" data-act="close" aria-label="Close">Close</button></div>
      <div class="twv-tabs">${tabs.map(([id, l]) => `<button type="button" class="twv-tab${tab === id ? ' on' : ''}" data-act="tab" data-tab="${id}">${l}</button>`).join('')}</div><div class="twv-body">`;
    if (tab === 'here') h += renderHere();
    else if (tab === 'skipper') h += renderSkipper();
    else if (tab === 'fast') h += renderFast();
    else if (tab === 'hands') h += renderHands();
    else h += renderSupplies();
    h += `</div><div class="twv-note${bad ? ' bad' : ''}" role="status">${esc(note)}</div>`;
    panel.innerHTML = h;
  }
  function renderHere() {
    if (!outposts) return '<p>No outposts in this game.</p>';
    const s = siteId && outposts.byId[siteId];
    let h = '';
    if (!s) {
      h += '<p class="twv-q">You are not at an outpost. Outposts go on the islands without a town; each has one good landing, marked on the map.</p>';
      h += '<h3>Outpost sites</h3>' + outposts.sites.map((x) => `<div class="twv-row"><div><b>${esc(x.name)}</b>, ${esc(x.islandName)}<small>${esc(x.where)} ${outposts.built(x.id).length ? `Built: ${outposts.built(x.id).map((b) => b === 'store' ? 'storage' : b === 'smoke' ? 'smokehouse' : b).join(', ')}.` : 'Nothing built yet.'}</small></div></div>`).join('');
      return h;
    }
    const built = outposts.built(s.id);
    h += `<h3>${esc(s.name)}, ${esc(s.islandName)}</h3><p class="twv-q">${esc(s.where)}</p>`;
    h += '<h3>Build</h3>';
    for (const st of OUT_STEPS(s.id)) {
      const q = outposts.quote(s.id, st.id), done = built.includes(st.id);
      h += `<div class="twv-row"><div><b>${esc(st.name)}</b>${done ? ' <em>built</em>' : ''}<small>${esc(st.does)}${done ? '' : ` ${coins(st.coins)} and ${matsText(st.mats)}; ${st.hours} hours of work.`}</small>${!done && !q.ok ? `<small class="twv-why">${esc(q.reason)}</small>` : ''}</div>${done ? '' : btn('Build', 'build', { step: st.id }, !q.ok)}</div>`;
    }
    if (outposts.homePage && built.includes('hut')) h += `<div class="twv-row"><div><b>${esc(outposts.homePage.label)}</b></div>${btn('Open', 'homepage')}</div>`;   // homestead-ui.js, when it is on
    if (built.includes('hut')) h += `<h3>Hut</h3><div class="twv-row"><div><small>A dry bed. Sleep here after dark (E at the hut), or save the game now.</small></div>${btn('Save here', 'save')}</div>`;
    if (built.includes('stall')) h += renderStall(s);
    if (built.includes('store')) {
      const st = (outposts.save.sites[s.id] || {}).store || [];
      h += `<h3>Storage</h3><p class="twv-q">${Math.round(outposts.storeKg(s.id))} of ${outposts.storeMax ? outposts.storeMax(s.id) : OUT_STORE_KG()} kg used.${built.includes('smoke') ? ' Fish here hang in the smoke and keep their freshness.' : ''}</p>`;
      h += `<div class="twv-row"><div><small>Leave every fish from your bag${outposts.holdHere(s.id) ? ' and the hold' : ''} here.</small></div>${btn('Store', 'store', {}, !state.g.bag.length && !(outposts.holdHere(s.id) && state.g.hold.length))}</div>`;
      if (st.length) h += `<div class="twv-row"><div><small>${st.length} fish stored: ${esc([...new Set(st.map((f) => f.name))].slice(0, 4).join(', '))}.</small></div>${btn('Take all', 'unstore')}</div>`;
    }
    return h;
  }
  // Phase 14 (SH-02, SH-05): the outpost's trading stall sells as every buyer does: a row per kind (Sell one, the least fresh first, and
  // Sell all of a kind), every fish behind one confirm, and treasure and finds on their own rows so a bulk sale never takes them.
  function renderStall(s) {
    const G = outposts.stallGoods ? outposts.stallGoods(s.id) : { fish: [], finds: [] }, P = (f) => (window.__tw && window.__tw.market ? window.__tw.market.price(f) : 0);
    const kinds = (list) => { const m = new Map(); for (const f of list) { const k = f.speciesId + (f.pres ? ':' + f.pres : ''); let g = m.get(k); if (!g) m.set(k, (g = { name: f.name, items: [] })); g.items.push(f); } return [...m.values()]; };
    const sum = (list) => list.reduce((a, f) => a + P(f), 0), ids = (list) => list.map((f) => f.id).join(',');
    const rows = (gs) => gs.map((g) => { const n = g.items.length;
      return `<div class="twv-row"><div><b>${esc(g.name)}</b> <small>x${n}${g.items[0].loot ? '' : `, freshness ${Math.round((state.freshness ? state.freshness(g.items[0]) : 1) * 100)}% for the oldest`}</small></div>${btn(`Sell one for ${P(g.items[0])}`, 'sell', { ids: g.items[0].id })}${n > 1 ? btn(`Sell all ${n} for ${sum(g.items)}`, 'sell', { ids: ids(g.items) }) : ''}</div>`; }).join('');
    const rule = [OUTPOST_TEXT.rule, outposts.holdHere(s.id) ? '' : OUTPOST_TEXT.hold].filter(Boolean).join(' ');
    let h = `<h3>Trading stall</h3>${rule ? `<p class="twv-q">${esc(rule)}</p>` : ''}`;
    if (!G.fish.length && !G.finds.length) return h + (OUTPOST_TEXT.none ? `<p class="twv-q">${esc(OUTPOST_TEXT.none)}</p>` : '');
    h += rows(kinds(G.fish));
    if (G.fish.length) h += stallConfirm === s.id
      ? `<div class="twv-row"><div><b>Sell all ${G.fish.length} fish for ${coins(sum(G.fish))}?</b></div>${btn('Confirm', 'sell-ok')}${btn('Cancel', 'sell-no')}</div>`
      : `<div class="twv-row"><div><small>${G.fish.length} fish, ${coins(sum(G.fish))}</small></div>${btn('Sell all the fish', 'sell-all')}</div>`;
    if (G.finds.length) h += `<h3>${esc(OUTPOST_TEXT.finds)}</h3>${rows(kinds(G.finds))}`;
    return h;
  }
  let stallConfirm = '';
  function renderSkipper() {
    const from = herePlace(), rs = routes();
    let h = `<p class="twv-q">A skipper sails your own boat along a route you have sailed yourself, for ${skipperRateText(myStores())} The voyage takes a little longer than yours did, and weather on the way can hold you up. The clock moves on, and the fish in the hold age with it.</p>`;
    if (!rs.length) return h + '<p>No routes sailed yet. Sail from one island to another yourself, and the route is remembered.</p>';
    if (!from) h += '<p class="twv-why">Bring the boat in to an island first: a skipper starts from a landing.</p>';
    h += '<h3>Your routes</h3>';
    for (const r of rs) {
      const A = placeById(r.a), B = placeById(r.b), to = from === r.a ? r.b : from === r.b ? r.a : null;
      const q = to ? why(skipperQuote({ routes: T().routes, from, to, money: state.g.money, weatherAt, now: nowW(), solo: goOk(), stores: myStores() })) : null;
      h += `<div class="twv-row"><div><b>${esc(A.name)} and ${esc(B.name)}</b><small>${r.km.toFixed(1)} km, your best ${hoursText(r.sec)}; sailed ${r.n} ${r.n === 1 ? 'time' : 'times'}.${q ? ` To ${esc(placeById(to).name)}: ${coins(q.fee)}, ${hoursText(q.sec)}${q.delay ? ', with weather on the way' : ''}.` : ''}</small>${q && !q.ok ? `<small class="twv-why">${esc(q.reason)}</small>` : ''}</div>${to ? btn(`Sail to ${placeById(to).name}`, 'skipper', { to }, !q.ok) : ''}</div>`;
    }
    return h;
  }
  function renderFast() {
    const pts = fastPoints(), here = fastHere();
    let h = `<p class="twv-q">Between your outposts with a jetty, and home, for ${TRAVEL.fast.base} coins and ${TRAVEL.fast.perKm} a kilometre. Local boatmen who know the water bring you and your boat across, so no route needs sailing first. A beacon at the far end takes a quarter off.</p>`;
    if (pts.length < 2) return h + '<p>Build a jetty at an outpost first.</p>';
    h += here ? `<p>You are at ${esc(here.name)}.</p>` : '<p class="twv-why">Bring the boat to one of your outposts or home to set off.</p>';
    for (const p of pts) {
      if (here && p.id === here.id) continue;
      const q = fastQuoteTo(p.id);
      h += `<div class="twv-row"><div><b>${esc(p.name)}</b><small>${q.km.toFixed(1)} km: ${coins(q.price)}, ${hoursText(q.sec)} on the way.</small>${!q.ok ? `<small class="twv-why">${esc(q.reason)}</small>` : ''}</div>${btn('Go', 'fast', { to: p.id }, !q.ok)}</div>`;
    }
    return h;
  }
  function renderHands() {
    const cap = handCap(tier(), tiers), all = roster.list(), working = all.filter((m) => m.job).length;
    let h = `<p class="twv-q">Hands trim the sails, keep the lookout and take the helm while you fish. ${mastJobsOf(yard && yard.plan).length ? 'On this boat a hand can also work one mast\'s sheet, or the headsails, and keep that sail trimmed. ' : ''}Hiring costs ${TRAVEL.hands.hire} coins; after that each takes a tenth of what you earn selling, paid each morning, not a wage. Your boat has room for ${cap} ${cap === 1 ? 'hand' : 'hands'} besides you (${working} at work).</p>`;
    h += '<h3>Your crew</h3>';
    if (!all.length) h += '<p>Nobody yet.</p>';
    for (const m of all) {
      h += `<div class="twv-row"><div><b>${esc(m.name)}</b>${m.kind !== 'hired' ? ' <em>crew</em>' : ''}<small>${m.job ? `Works the ${jobName(m.job, yard && yard.plan).toLowerCase()}.` : 'On deck, at no station.'}${m.kind === 'hired' ? ` ${esc(typeOf(m.type).about)}` : ''}</small></div><div class="twv-jobs">`
        + [...JOBS, ...mastJobsOf(yard && yard.plan)].map((j) => `<button type="button" class="twv-btn sm${m.job === j ? ' on' : ''}" data-act="job" data-id="${esc(m.id)}" data-job="${j}">${esc(jobName(j, yard && yard.plan))}</button>`).join('')
        + `<button type="button" class="twv-btn sm${!m.job ? ' on' : ''}" data-act="job" data-id="${esc(m.id)}" data-job="">Stand down</button>${m.kind === 'hired' ? btn('Let go', 'letgo', { type: m.type }) : ''}</div></div>`;
    }
    const free = HAND_TYPES.filter((x) => !crew.has(handId(x.id)));
    if (free.length) {
      h += `<h3>Hands for hire</h3>${inPort() ? '' : '<p class="twv-why">Hands are hired in port: at Driftwood Key, Gullhaven or an outpost with a hut.</p>'}`;
      for (const x of free) h += `<div class="twv-row"><div><b>${esc(x.name)}</b><small>${esc(x.about)} "${esc(x.helm)}"</small></div>${btn(`Hire, ${TRAVEL.hands.hire}`, 'hire', { type: x.id }, !inPort() || state.g.money < TRAVEL.hands.hire)}</div>`;
    }
    h += `<p class="twv-q">The helm hand steers while you are on deck and the wind vane is off, holding the course you left her on, and stops her short of shallow water. The sails hand trims every sail. The lookout warns of shallows from further off and calls what they see.</p>`;
    return h;
  }
  function renderSupplies() {
    const m = outposts ? outposts.mats.get() : { wood: 0, stone: 0, rope: 0 }, p = herePlace(), can = p === 'home' || p === 'cliffs', lot = TRAVEL.supplies.lot;
    let h = `<p class="twv-q">Building materials for your outposts. You carry them in the boat. Timber, stone and rope are sold at Driftwood Key and Gullhaven.</p><h3>In the boat</h3>`;
    h += `<p>${m.wood} timber, ${m.stone} stone, ${m.rope} rope.</p>`;
    if (!can) h += '<p class="twv-why">Bring the boat to Driftwood Key or Gullhaven to buy more.</p>';
    for (const [k, M] of Object.entries(OUT_MATS())) h += `<div class="twv-row"><div><b>${esc(M.name)}</b><small>${M.price} coins each.</small></div>${btn(`Buy ${lot} for ${M.price * lot}`, 'buy', { mat: k }, !can || state.g.money < M.price * lot)}</div>`;
    return h;
  }
  const OUT_STEPS = (id) => (id ? stepsFor(id) : OUTPOST_STEPS),   // a site may word a step its own way (the Cays: repair the keeper's jetty)
   OUT_MATS = () => MATERIALS, OUT_STORE_KG = () => OUTPOST.storeKg;

  function act(a, d) {
    let r = null;
    if (a === 'close') return close();
    if (a === 'tab') { tab = d.tab; note = ''; bad = false; return render(); }
    if (a === 'build') {
      const q = outposts.quote(siteId, d.step);
      if (!q.ok) r = { ok: false, text: q.reason };
      else {
        const s = outposts.byId[siteId]; outposts.build(siteId, d.step); close();
        card.show(() => { skipClock(q.hours * HOUR_S); settleWeather(); state.emit('change'); state.save();
          return { title: `${q.step.name}, ${s.name}`, lines: [`${q.step.work}. It takes ${q.hours} hours.`, `${q.step.done || q.step.name + ' built'}. Game saved.`] }; });
        return;
      }
    } else if (a === 'homepage') { const id = siteId; close(); return outposts.homePage.open(id);
    } else if (a === 'save') { const ok = state.save(); r = { ok, text: ok ? 'Game saved.' : 'Saving is not available here.' }; }
    else if (a === 'sell') { stallConfirm = ''; r = outposts.sell(siteId, d.ids ? String(d.ids).split(',').map(Number) : d.where); }
    else if (a === 'sell-all') { stallConfirm = siteId; r = { ok: true, text: '' }; }
    else if (a === 'sell-no') { stallConfirm = ''; r = { ok: true, text: '' }; }
    else if (a === 'sell-ok') { stallConfirm = ''; const G = outposts.stallGoods(siteId); r = outposts.sell(siteId, G.fish.map((f) => f.id)); }
    else if (a === 'store') { const items = [...state.g.bag, ...(outposts.holdHere(siteId) ? state.g.hold : [])].filter((f) => !f.loot); r = outposts.store(siteId, items); }
    else if (a === 'unstore') { const st = (outposts.save.sites[siteId] || {}).store || []; r = outposts.unstore(siteId, st.map((f) => f.id)); }
    else if (a === 'skipper' || a === 'fast') {   // close first: the voyage card keeps its own pause and must not inherit the panel's
      const keep = { tab, siteId }; close(); r = a === 'skipper' ? skipperTo(d.to) : fastTo(d.to);
      if (r.ok) return;
      open(keep.tab, keep.siteId);
    }
    else if (a === 'hire') r = hire(d.type);
    else if (a === 'letgo') r = letGo(d.type);
    else if (a === 'job') { r = roster.assign(d.id, d.job || null, handCap(tier(), tiers)); state.save(); }
    else if (a === 'buy') {
      const M = OUT_MATS()[d.mat], n = TRAVEL.supplies.lot, p = herePlace();
      if (!M) r = { ok: false, text: '' };
      else if (p !== 'home' && p !== 'cliffs') r = { ok: false, text: 'Materials are sold at Driftwood Key and Gullhaven.' };
      else if (state.g.money < M.price * n) r = { ok: false, text: `Not enough money: ${n} ${M.name.toLowerCase()} cost ${M.price * n} coins and you have ${state.g.money}.` };
      else { state.addMoney(-M.price * n); outposts.mats.add({ [d.mat]: n }); state.save(); r = { ok: true, text: `Bought ${n} ${M.name.toLowerCase()}.` }; }
    }
    if (r) { note = r.text || ''; bad = !r.ok; }
    render();
  }

  return {
    update, open, close, sleep, sleepRule, roster, routes, crewCap: () => handCap(tier(), tiers), skipperTo, fastTo, fastQuoteTo, fastPoints, hire, letGo, docked, skipClock,
    get isOpen() { return isOpen; }, get busy() { return card.busy; }, get hands() { return hands; },
    get pace() { return pace; }, set pace(v) { pace = Number.isFinite(v) && v >= 1 ? v : 1; },
    debug: { vane, helmHand, mem, payShare, anchorageAt, herePlace },
  };
}

function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('twv-css')) return;
  const s = document.createElement('style'); s.id = 'twv-css';
  s.textContent = `
.twv-root{position:fixed;inset:0;z-index:52;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.4);font:13px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#eaf7ff;padding:16px}
.twv-panel{box-sizing:border-box;width:min(640px,100%);max-height:min(720px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.94);border:1px solid rgba(255,255,255,.1);border-radius:10px;box-shadow:0 10px 40px rgba(0,0,0,.45)}
.twv-head{display:flex;align-items:center;gap:12px;padding:12px 14px;border-bottom:1px solid rgba(255,255,255,.08)}.twv-head b{font-size:16px;flex:1}.twv-money{color:#ffd27a;font-weight:600}
.twv-x,.twv-btn,.twv-tab{appearance:none;border:0;border-radius:7px;background:rgba(255,255,255,.08);color:#eaf7ff;font:inherit;padding:6px 12px;cursor:pointer}
.twv-x:hover,.twv-btn:hover,.twv-tab:hover{background:rgba(255,255,255,.16)}.twv-btn:disabled{opacity:.42;cursor:default}.twv-btn.on,.twv-tab.on{background:rgba(255,210,122,.24);box-shadow:inset 0 0 0 1px rgba(255,210,122,.5)}
.twv-btn.sm{padding:4px 8px;font-size:12px}.twv-tabs{display:flex;gap:6px;padding:8px 14px;flex-wrap:wrap;border-bottom:1px solid rgba(255,255,255,.06)}
.twv-body{padding:6px 14px 12px;overflow-y:auto;flex:1 1 auto;min-height:0}.twv-body h3{margin:12px 0 6px;font-size:14px;color:#ffd27a}.twv-body p{margin:6px 0}
.twv-q{color:#a9cbe0}.twv-row{display:flex;align-items:center;gap:10px;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06)}.twv-row>div:first-child{flex:1;min-width:0}
.twv-row small{display:block;color:#a9cbe0;font-size:12px}.twv-row em{color:#8fe3b0;font-style:normal;font-size:12px}.twv-why{color:#ffb4a0!important}.twv-jobs{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;max-width:52%}
.twv-note{min-height:1.4em;padding:8px 14px;border-top:1px solid rgba(255,255,255,.08);color:#8fe3b0}.twv-note.bad{color:#ffb4a0}
.twv-fade{position:fixed;inset:0;z-index:60;background:#04101a;opacity:0;transition:opacity .7s;display:flex;align-items:center;justify-content:center;pointer-events:auto}
.twv-card{max-width:min(560px,90vw);text-align:center;color:#eaf7ff;opacity:0;transition:opacity .6s;font:15px/1.6 system-ui,sans-serif;display:flex;flex-direction:column;gap:10px}
.twv-card b{font-size:22px;font-weight:400;color:#ffd27a}.twv-card span{color:#dbe9f2}`;
  document.head.appendChild(s);
}
