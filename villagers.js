// Tidewright villagers (Phase 6, agent people): the people you rescue, aboard and on Driftwood Key, their stories, and the
// Phase 6 talk of the Gullhaven townsfolk.
//
//   const people = createPeople({ scene, world, state, player, boat, ocean, weather, camera, net, journal, town, isle });
//   people.update(dt, t)          once per frame while the game runs (index.html, after town.update); runs rescues.js too
//   people.townLine(folkId, { night }) -> line or null   town.js asks this when you talk to a townsperson (null: its own lines)
//   people.rescues                the rescues.js api;  people.roster: roster.js (getRoster(state))
//   people.animalRescued()        agent life: an animal was rescued (each villager says their "Rescued animal" line once)
//   people.act(cmd)               what the People page's buttons do: 'station:<id>:<helm|sails|look|none>', 'move:<id>',
//                                 'aboard:<id>', 'job:<id>:<jobId>', 'talk:<id>' -> { ok, reason }
//   people.homes()                { beds, used, stub }: beds on Driftwood Key (see HOME below)
//
// The rescued crew (people-data.js CREW, from docs/drafts/rescued-crew.md). Aboard, a crew member can take a station
// (roster.js: 'helm', 'sails', 'look', the crew.js station ids) and is drawn there; they speak their "At work" line or their
// personality's station line now and then, and a big catch gets a line. A crew member at the lookout sees boats in trouble
// from further off (rescues.js). Weaknesses are colour only (rescued-crew.md says so).
// On Driftwood Key a crew member can move in when there is a free bed, takes a job (their own from
// phase6-townsfolk-crew.md C, or one of the eight in phase6-people.md C) and walks between home, work and the campfire
// through the day. They say the drafts' lines for morning, evening, rain, storm, homecoming, the campfire, a rescued animal,
// and the person they are closest to.
// Each crew member has a 3-step personal story (phase6-townsfolk-crew.md B, QUESTS below) with its reward. The Gullhaven
// townsfolk (phase6-townsfolk-crew.md A) greet you by time and weather, pass on gossip, react to milestones, grow from
// stranger to regular to friend, and ask a favour (FAVOURS below).
//
// HOME (agent home, home.js, read as window.__tw.home; without it the hut's lean-to is the only home). What is read:
//   home.homes() -> [{ building, beds }]   the spare beds of the built homes (the house: its beds less your own)
//   home.has(id) / home.level(id)          the buildings a job needs (JOB_NEED, from home.js JOBS and this module's own jobs)
//   home.jobs() -> [{ building, job, slots }]   places at work in the built buildings (the People page shows them)
//   home.spot(id, name) -> { x, y, z }     where a villager works (WORK_SPOT) and the door of the house they live in
//   home.on('built', fn)                   a building went up: villagers walk to the new workplace and door
// Beds: TUNE.hutBeds in the hut's lean-to, plus the beds home.homes() gives. A villager who moves in gets a bed in the
// house while it has a spare one (roster home 'house'), else in the lean-to ('hut').
//
// Co-op (agent coophome): the host publishes the rescued crew aboard and the villagers (sharedW.vil, coophome-rules.js
// encodeVillage); a guest draws the host's people (aboard the shared boat and on the host's Key) instead of its own, and can
// talk to them (the lines are the guest's own; nothing in the host's save changes). A guest's own crew wait in its own save.
// Saved in state.g.people.v: { v, q: { crewId: { s, p } }, fav: { folkId: { st, p } }, folk: { folkId: { n, d, f, said: {} } },
//   ms: { rescue, villager, bigFish, boat, light }, boats, away, hc: [ids], an: [ids], got: [crewId], talks: { crewId: n } }.
import { goRound, roomAt } from './folk-way.js';   // round you and round each other
import * as THREE from 'three';
import { CREW, JOBS, PERSONALITIES, TOWNSFOLK } from './people-data.js';
import { getRoster, ROSTER_STATIONS } from './roster.js';
import { createRescues, LOOKS, buildPersonSteps } from './rescues.js';
import { frameBudget } from './lod.js';
import { folkActs, lookOf as personaOf } from './folk-acts.js';   // Phase 9 (charfolk): work at the job, rain gear, lanterns, who they are
import { deckY, mateSpots } from './crew.js';
import { driveCrewman, boatRail } from './crew-stations.js';
import { JOBS as HOME_JOBS, BUILDINGS as HOME_BUILDINGS } from './home.js';
import { coopHub } from './coophome.js';
import { encodeVillage, decodeVillage } from './coophome-rules.js';

// ───────────────────────── numbers (one table, for the economy agent) ─────────────────────────
export const TUNE = {
  hutBeds: 2,                                        // beds in the hut's lean-to (the house's spare beds come from home.js)
  friend: { regular: 2, friend: 6 }, talkPoints: 1, favourPoints: 3,   // townsfolk friendship: points (one a day for talking)
  bigFishKg: 10, bigCatchKg: 8,                      // a "first big fish" for the townsfolk; a crew line for a big catch
  fetch: { flour: 6, socks: 4, hemp: 8, stave: 12, ash: 5, sack: 10, tally: 0, pieceOfAsh: 8 },   // Proposal: plain goods, no prices in the drafts
  smallMackerelKg: 0.6,
  crewLineEvery: [80, 150],                          // seconds between a crew member's lines at a station
  awayDist: 800, homeDist: 300, awayHours: 3,        // homecoming: away beyond, back within, gone this many game hours
  keyR: 300, villageBuild: 450, villageDrop: 650,    // near the Key; villagers drawn within, dropped beyond (m)
  walk: 1.2, rise: 6.3, workFrom: 7.2, lunch: [12.0, 12.8], fireFrom: 17.6, bed: 22.0,   // a villager's day (hours)
  clear: 0.5, stuckS: 3,                             // m a villager's goal keeps clear of a palm or post; s without progress before they are put there
};

// ───────────────────────── jobs ─────────────────────────
// The allowed jobs: the eight of phase6-people.md C (they have lines for anyone) and the crew's own jobs from
// phase6-townsfolk-crew.md C. A villager can take their own job or one of the eight. need: the home.js building it uses.
const JOB_EXTRA = [{ id: 'ferryhand', name: 'Ferry hand' }, { id: 'cook', name: 'Cook' }, { id: 'ropemaker', name: 'Ropemaker' }, { id: 'lookout', name: 'Lookout' }, { id: 'cooper', name: 'Cooper' }];
export const ALLOWED_JOBS = [...JOBS.map((j) => ({ id: j.id, name: j.name })), ...JOB_EXTRA];
const jobId0 = (name) => name.toLowerCase().replace(/[^a-z]+/g, '');
// The building each job works in: home.js JOBS (by name), and this module's extra jobs.
export const JOB_NEED = { cooper: 'workshop', ropemaker: 'workshop', ferryhand: 'docks', ...Object.fromEntries(HOME_JOBS.map((J) => [jobId0(J.job), J.building])) };
// Where at a building of home.js a villager works (home.spot(id, name)): by building.
export const WORK_SPOT = { smokehouse: 'racks', workshop: 'bench', boatshed: 'slip', docks: 'root', garden: 'gate', lookout: 'ladder', netloft: 'door',
  carepen: 'gate', icehouse: 'door', aquarium: 'view', trophy: 'door', house: 'door' };
const JOB_SPOT = { ferryhand: 'landing', landingkeeper: 'landing', netmender: 'beach', smokehousekeeper: 'rack', cook: 'fire', sailmaker: 'hutA', basketmaker: 'hutB',
  ropemaker: 'hutC', boatwright: 'beach2', gardener: 'garden', lookout: 'top', waterkeeper: 'hutD', cooper: 'hutE' };
const jobId = jobId0;
const JOB_SPOT_OPEN = { smokehouse: 'rack', boatshed: 'beach2', garden: 'garden', lookout: 'top', workshop: 'hutC', docks: 'landing', netloft: 'beach' };
export const ownJob = (c) => jobId(c.key.job);
export function jobsFor(c) { const own = ownJob(c), out = [ALLOWED_JOBS.find((j) => j.id === own)]; for (const j of JOBS) if (j.id !== own) out.push({ id: j.id, name: j.name }); return out.filter(Boolean); }
export const jobName = (id) => (ALLOWED_JOBS.find((j) => j.id === id) || { name: id }).name;

// Personalities (phase6-people.md B) for the station lines of each crew member: this module's choice, from their drafts.
export const PERSONALITY = { hedra: 'proudhelmsman', agnes: 'warysailor', bram: 'proudhelmsman', maud: 'carefulcook', ansel: 'patientfisher', cadan: 'repairhand',
  hester: 'quiethand', iwan: 'quiethand', nell: 'proudhelmsman', tilda: 'carefulcook', peter: 'patientfisher', rosa: 'repairhand' };
const ROLE_STATION = { Sails: 'sails', Lookout: 'look', Helm: 'helm' };
export const roleStation = (c) => ROLE_STATION[c.role] || null;

// ───────────────────────── a villager's goal, clear of obstacles ─────────────────────────
/**
 * The nearest point to p that no obstacle circle (world.obstacles { x, z, r }) covers with TUNE.clear to spare. The old
 * rule pushed p out of each circle in turn three times; in a cluster (the fire ring and its logs, palms side by side) that
 * could leave the goal inside another circle. A villager can never stand there (the walk keeps r + 0.3 clear), so they
 * stopped short, were put on the goal after TUNE.stuckS, pushed straight back out, and never counted as arrived: indoors
 * only by a timer. Now the goal is always somewhere they can stand. Pure; changes p.
 */
export function freeSpot(p, obs, clear = TUNE.clear) {
  const blocked = (x, z) => { for (const o of obs) { const dx = x - o.x, dz = z - o.z, rr = o.r + clear; if (dx * dx + dz * dz < rr * rr - 1e-9) return o; } return null; };
  for (let k = 0; k < 12; k++) {
    const o = blocked(p.x, p.z); if (!o) return p;
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), rr = o.r + clear + 1e-3;
    if (d > 1e-4) { p.x = o.x + dx / d * rr; p.z = o.z + dz / d * rr; } else p.x = o.x + rr;
  }
  if (!blocked(p.x, p.z)) return p;
  const x0 = p.x, z0 = p.z;   // still in a cluster: the nearest clear place on rings round it
  for (let r = 0.5; r <= 8; r += 0.5) for (let a = 0; a < 16; a++) { const x = x0 + Math.sin(a * 0.3927) * r, z = z0 + Math.cos(a * 0.3927) * r; if (!blocked(x, z)) { p.x = x; p.z = z; return p; } }
  return p;
}

// ───────────────────────── places the stories use ─────────────────────────
export const PLACES = {
  key: { x: 0, z: 0, r: 220, name: 'Driftwood Key' }, keyShallows: { x: 0, z: 0, r: 420, name: 'the shallows of Driftwood Key' },
  keyDock: { dock: true, r: 26, name: 'the Driftwood Key landing' }, keyFire: { fire: true, r: 9, name: 'the campfire on Driftwood Key' },
  gull: { x: -1600, z: -3300, r: 700, town: 'centre', tr: 380, name: 'Gullhaven' }, gullQuay: { x: -1500, z: -3060, r: 260, town: 'quayEnd', tr: 45, name: 'the Gullhaven quay' },
  kestrel: { x: -150, z: 3300, r: 180, name: 'Kestrel Light' }, cays: { x: 4300, z: -300, r: 450, name: 'the Lantern Cays' },
  mangrove: { x: 2300, z: 2500, r: 520, name: 'the Tangle Isles canals' }, whalebone: { x: 700, z: 5700, r: 650, name: 'Whalebone' },
};
const ON_KEY = new Set(['key', 'keyShallows', 'keyDock', 'keyFire']);
const SPOT_NAMES = { quayRoot: 'the market cart at the Gullhaven quay', chandlery: 'the Gullhaven chandlery', slipShed: 'Piran\'s shed at the slip', office: 'the Gullhaven harbour office' };
const FOLK_NAMES = { morwenna: 'Morwenna', elowen: 'Elowen', piran: 'Piran', jory: 'Jory', demelza: 'Demelza', lamp: 'Kitto' };

// ───────────────────────── the personal stories (texts: CREW[i].story) ─────────────────────────
// Each step is a list of parts done in order. Parts:
//   { k: 'town', who }                 talk to a Gullhaven townsperson (town.js FOLK id)
//   { k: 'crew', who, key? }           talk to a crew member (key: on Driftwood Key, where they live)
//   { k: 'fetch', at, what, cost }     E at a Gullhaven spot (town.js layout.spots) to buy or collect it
//   { k: 'visit', at, foot?, helm?, with?, hours?, tide?, anchored?, maxDepth? }   be there (on foot, or at the helm), with a crew
//                                      member aboard (or living on the Key, for a place on the Key), at those hours, on the flood
//   { k: 'catch', sp, at?, with?, maxKg? }   land a fish whose id has sp in it ('mullet', 'snapper', 'mackerel')
//   { k: 'have', item }                a beach find of that name in your bag or hold (agent world's beachcombing); it is used up
const F = TUNE.fetch;
export const QUESTS = {
  hedra: [[{ k: 'town', who: 'jory' }], [{ k: 'crew', who: 'cadan', key: true }], [{ k: 'town', who: 'elowen' }, { k: 'crew', who: 'hedra', key: true }]],
  agnes: [[{ k: 'town', who: 'morwenna' }], [{ k: 'visit', at: 'mangrove', foot: true }, { k: 'crew', who: 'agnes' }],
    [{ k: 'fetch', at: 'quayRoot', what: 'clean wool socks', cost: F.socks }, { k: 'visit', at: 'keyDock', foot: true }]],
  bram: [[{ k: 'town', who: 'morwenna' }, { k: 'visit', at: 'gullQuay', with: 'bram' }],
    [{ k: 'fetch', at: 'quayRoot', what: 'flour sacks', cost: F.flour }, { k: 'visit', at: 'gullQuay', helm: true, with: 'bram', tide: 'flood' }],
    [{ k: 'visit', at: 'key', with: 'bram' }, { k: 'crew', who: 'maud', key: true }]],
  maud: [[{ k: 'visit', at: 'kestrel', with: 'maud' }], [{ k: 'town', who: 'piran' }, { k: 'crew', who: 'maud' }],
    [{ k: 'fetch', at: 'quayRoot', what: 'flour', cost: F.flour }, { k: 'crew', who: 'maud', key: true }]],
  ansel: [[{ k: 'catch', sp: 'mullet', at: 'mangrove', with: 'ansel' }], [{ k: 'visit', at: 'keyShallows', helm: true, with: 'ansel', anchored: true, maxDepth: 6 }],
    [{ k: 'catch', sp: 'snapper', at: 'keyShallows', with: 'ansel' }, { k: 'visit', at: 'keyDock', foot: true }]],
  cadan: [[{ k: 'town', who: 'jory' }], [{ k: 'fetch', at: 'slipShed', what: 'a straight ash offcut', cost: F.ash }, { k: 'crew', who: 'cadan' }], [{ k: 'crew', who: 'cadan', key: true }]],
  hester: [[{ k: 'town', who: 'elowen' }], [{ k: 'fetch', at: 'chandlery', what: 'hemp', cost: F.hemp }, { k: 'crew', who: 'hester', key: true }], [{ k: 'crew', who: 'hester', key: true }]],
  iwan: [[{ k: 'town', who: 'lamp' }], [{ k: 'visit', at: 'cays', with: 'iwan' }], [{ k: 'visit', at: 'cays', foot: true, with: 'iwan', hours: [18.5, 21.5] }]],
  nell: [[{ k: 'fetch', at: 'office', what: 'the worn ferry tally board', cost: F.tally }], [{ k: 'visit', at: 'keyDock', with: 'nell', tide: 'flood' }, { k: 'crew', who: 'nell', key: true }],
    [{ k: 'visit', at: 'gullQuay', helm: true }, { k: 'visit', at: 'keyDock', helm: true }, { k: 'crew', who: 'nell', key: true }]],
  tilda: [[{ k: 'visit', at: 'gull', foot: true }], [{ k: 'catch', sp: 'mullet' }, { k: 'crew', who: 'tilda', key: true }], [{ k: 'crew', who: 'tilda', key: true }, { k: 'visit', at: 'keyFire', foot: true }]],
  peter: [[{ k: 'catch', sp: 'snapper', at: 'gullQuay', with: 'peter' }], [{ k: 'fetch', at: 'chandlery', what: 'a dry sack and cork floats', cost: F.sack }, { k: 'crew', who: 'peter', key: true }],
    [{ k: 'crew', who: 'peter', key: true }]],
  rosa: [[{ k: 'town', who: 'elowen' }, { k: 'crew', who: 'rosa' }], [{ k: 'fetch', at: 'slipShed', what: 'a sound oak stave and an iron hoop', cost: F.stave }, { k: 'crew', who: 'rosa' }],
    [{ k: 'crew', who: 'rosa', key: true }]],
};
// The townsfolk's favours (texts: TOWNSFOLK[i].favour and .thanks).
export const FAVOURS = {
  morwenna: [{ k: 'visit', at: 'whalebone', foot: true }, { k: 'town', who: 'morwenna' }],
  elowen: [{ k: 'have', item: 'Glass stopper' }, { k: 'town', who: 'elowen' }],
  piran: [{ k: 'fetch', at: 'quayRoot', what: 'a straight piece of ash', cost: F.pieceOfAsh }, { k: 'town', who: 'piran' }],
  jory: [{ k: 'have', item: 'Cork net float' }, { k: 'town', who: 'jory' }],
  demelza: [{ k: 'catch', sp: 'mackerel', maxKg: TUNE.smallMackerelKg }, { k: 'town', who: 'demelza' }],   // any small mackerel: Spanish in the warm sea (Atlantic only in the cold kelp)
  lamp: [{ k: 'town', who: 'elowen' }, { k: 'town', who: 'lamp' }],
};

/** Plain-words hint for a part (the People page). */
export function partHint(p) {
  const cn = (id) => (CREW.find((c) => c.id === id) || { name: id }).name, pl = (id) => PLACES[id].name;
  const withT = p.with ? ` with ${cn(p.with)}` : '';
  switch (p.k) {
    case 'town': return `Talk to ${FOLK_NAMES[p.who]} in Gullhaven.`;
    case 'crew': return `Talk to ${cn(p.who)}${p.key ? ' on Driftwood Key' : ''}.`;
    case 'fetch': return p.cost ? `Buy ${p.what} at ${SPOT_NAMES[p.at]} (${p.cost} coins).` : `Collect ${p.what} at ${SPOT_NAMES[p.at]}.`;
    case 'catch': return `Catch ${p.sp === 'mackerel' && p.maxKg ? 'a small mackerel' : 'a ' + p.sp}${p.at ? ' at ' + pl(p.at) : ''}${withT ? withT + ' aboard' : ''}.`;
    case 'have': return `Find a ${p.item.toLowerCase()} on a beach and have it with you.`;
    case 'visit': return `${p.helm ? 'Sail to' : p.foot ? 'Go ashore at' : 'Go to'} ${pl(p.at)}${withT}${p.anchored ? ', and anchor where the water is under ' + p.maxDepth + ' m' : ''}${p.tide ? ' on the flood' : ''}${p.hours ? ' at dusk' : ''}.`;
    default: return '';
  }
}

// ───────────────────────── the day of a villager ─────────────────────────
/** Where a villager is: 'inside' (at home, not drawn), 'home' (by the door), 'work', 'fire'. */
export function dayPlan(h, storm = false) {
  if (h < TUNE.rise || h >= TUNE.bed) return 'inside';
  if (storm) return 'home';
  if (h < TUNE.workFrom) return 'home';
  if (h >= TUNE.lunch[0] && h < TUNE.lunch[1]) return 'fire';
  if (h < TUNE.fireFrom) return 'work';
  return 'fire';
}
/**
 * What a villager says (pure). ctx: { hour, rain, storm, atFire, homecoming, animal, n (times talked), job, closestHere }.
 * Their own job: their lines from phase6-townsfolk-crew.md C; one of the eight jobs: that job's lines (phase6-people.md C).
 */
export function villagerLine(c, ctx) {
  const K = c.key, own = !ctx.job || ctx.job === ownJob(c), J = own ? null : JOBS.find((j) => j.id === ctx.job);
  const h = ctx.hour;
  if (ctx.homecoming) return K.homecoming;
  if (ctx.animal) return K.animal;
  if (ctx.storm) return K.storm;
  if (ctx.rain) return J ? J.rain : K.rain;
  if (ctx.atFire && h >= TUNE.fireFrom) return K.campfire;
  const greet = h < 12 ? (J ? J.morning : K.morning) : h >= 17 ? (J ? J.evening : K.evening) : null;
  switch ((ctx.n || 0) % 4) {
    case 0: return greet || c.onIsland;
    case 1: return own ? c.onIsland : greet || J.morning;
    case 2: return ctx.closestHere ? K.closest : greet || c.onIsland;
    default: return own ? (greet || K.campfire) : greet || J.evening;
  }
}
/** The station line of a crew member (pure): their own "At work" line at the station of their role, else their personality's. */
export function stationLine(c, station) {
  if (roleStation(c) === station) return c.atWork;
  const P = PERSONALITIES.find((p) => p.id === PERSONALITY[c.id]);
  return station === 'helm' ? P.helm : station === 'sails' ? P.sails : station === 'look' ? P.look : c.atWork;
}
export const bigCatchLine = (c) => PERSONALITIES.find((p) => p.id === PERSONALITY[c.id]).bigCatch;

// ───────────────────────── the townsfolk ─────────────────────────
export const MILESTONES = [['rescue', 'firstRescue'], ['villager', 'firstVillager'], ['bigFish', 'bigFish'], ['boat', 'newBoat'], ['light', 'lightRelit']];
export function friendLevel(points) { return points >= TUNE.friend.friend ? 'friend' : points >= TUNE.friend.regular ? 'regular' : 'stranger'; }
/**
 * What a townsperson says (pure). T: TOWNSFOLK entry; mem: { n, f, said, gi }; ctx: { hour, rain, storm, ms, favourDone,
 * favourState (0 none, 1 asked, 2 done) }. Returns { line, ask?, said? } (line null: town.js's own lines this time).
 */
export function townsfolkLine(T, mem, ctx) {
  if (ctx.favourDone) return { line: T.thanks };
  for (const [k, f] of MILESTONES) if (ctx.ms && ctx.ms[k] != null && !(mem.said && mem.said[k])) return { line: T[f], said: k };
  if (ctx.storm) return { line: T.storm };
  if (ctx.rain) return { line: T.rain };
  if (!mem.n) return { line: T.stranger };
  const lvl = friendLevel(mem.f || 0), h = ctx.hour;
  switch (mem.n % 5) {
    case 0: return { line: h < 12 ? T.morning : h >= 17 ? T.evening : T.gossip[(mem.gi || 0) % T.gossip.length], gossip: !(h < 12 || h >= 17) };
    case 1: return { line: T.gossip[(mem.gi || 0) % T.gossip.length], gossip: true };
    case 2: return { line: T[lvl] };
    case 3: if (lvl !== 'stranger' && !ctx.favourState) return { line: 'A favour: ' + T.favour, ask: true };
      return { line: T.gossip[(mem.gi || 0) % T.gossip.length], gossip: true };
    default: return { line: null };
  }
}

// ───────────────────────── the story engine (pure) ─────────────────────────
/**
 * Does event ev complete part p? ev: { k: 'town', who } | { k: 'crew', who, onKey } | { k: 'fetch', at, what } |
 * { k: 'catch', sp, kg, x, z } | { k: 'tick', x, z, mode, hour, tide, anchored, depth, bag: [names] }.
 * w(id) -> 'crew' | 'villager' | null: a crew member's status. inPlace(at, x, z) -> bool.
 */
export function partDone(p, ev, w, inPlace) {
  const withOk = !p.with || w(p.with) === 'crew' || (w(p.with) === 'villager' && ON_KEY.has(p.at));
  switch (p.k) {
    case 'town': return ev.k === 'town' && ev.who === p.who;
    case 'crew': return ev.k === 'crew' && ev.who === p.who && (!p.key || (ev.onKey && w(p.who) === 'villager'));
    case 'fetch': return ev.k === 'fetch' && ev.at === p.at && ev.what === p.what;
    case 'catch': return ev.k === 'catch' && String(ev.sp).includes(p.sp) && (!p.maxKg || ev.kg <= p.maxKg) && (!p.at || inPlace(p.at, ev.x, ev.z)) && withOk;
    case 'have': return ev.k === 'tick' && Array.isArray(ev.bag) && ev.bag.includes(p.item);
    case 'visit': {
      if (ev.k !== 'tick' || !inPlace(p.at, ev.x, ev.z) || !withOk) return false;
      if (p.foot && !(ev.mode === 'walk')) return false;
      if (p.helm && !(ev.mode === 'helm' || ev.mode === 'crew')) return false;
      if (p.hours && !(ev.hour >= p.hours[0] && ev.hour < p.hours[1])) return false;
      if (p.tide && ev.tide != null && !(p.tide === 'flood' ? ev.tide < 0.5 : ev.tide >= 0.5)) return false;
      if (p.anchored && !(ev.anchored && ev.depth <= p.maxDepth)) return false;
      return true;
    }
    default: return false;
  }
}
/** Advance a story or favour state q = { s, p } (s: step, p: part) by one event. steps: [[part]]. Returns the parts done. */
export function advance(q, steps, ev, w, inPlace) {
  const out = [];
  while (q.s < steps.length) {
    const step = steps[q.s], part = step[q.p];
    if (!part || !partDone(part, ev, w, inPlace)) break;
    out.push({ s: q.s, p: q.p, part });
    q.p++;
    if (q.p >= step.length) { q.s++; q.p = 0; out[out.length - 1].stepDone = true; }
    if (ev.k !== 'tick') break;   // one action does one part; a place can complete a following place part too
  }
  return out;
}

export function cleanVillageSave(v) {
  const o = v && typeof v === 'object' ? v : {}, ok = (x) => x && typeof x === 'object' && !Array.isArray(x);
  const q = {}; for (const c of CREW) { const e = ok(o.q) && o.q[c.id]; if (ok(e)) q[c.id] = { s: Math.max(0, Math.min(3, e.s | 0)), p: Math.max(0, e.p | 0) }; }
  const fav = {}; for (const t of TOWNSFOLK) { const e = ok(o.fav) && o.fav[t.id]; if (ok(e)) fav[t.id] = { st: Math.max(0, Math.min(2, e.st | 0)), p: Math.max(0, e.p | 0) }; }
  const folk = {}; for (const t of TOWNSFOLK) { const e = ok(o.folk) && o.folk[t.id]; if (ok(e)) folk[t.id] = { n: e.n | 0, d: e.d | 0, f: e.f | 0, gi: e.gi | 0, said: ok(e.said) ? { ...e.said } : {} }; }
  const ms = {}; for (const [k] of MILESTONES) if (ok(o.ms) && Number.isFinite(o.ms[k])) ms[k] = o.ms[k];
  const ids = (a) => (Array.isArray(a) ? a.filter((id) => CREW.some((c) => c.id === id)) : []);
  const talks = {}; if (ok(o.talks)) for (const c of CREW) if (Number.isFinite(o.talks[c.id])) talks[c.id] = o.talks[c.id];
  return { v: 1, q, fav, folk, ms, boats: Number.isFinite(o.boats) ? o.boats : -1, away: Number.isFinite(o.away) ? o.away : null, hc: ids(o.hc), an: ids(o.an), got: ids(o.got), talks };
}

// Beachcombing (agent world, activities.js): uncommon and rare finds go into the bag as loot under their name; common finds
// (the Cork net float among them) go into the pocket, state.g.activities.pocket { findId: n }, findId being the name in
// lower case without spaces ('Cork net float' -> 'corknetfloat'). A 'have' part looks in both.
const findId = (name) => String(name).toLowerCase().replace(/[^a-z]+/g, '');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const crewOf = (id) => CREW.find((c) => c.id === id);
const STATION_NAME = { helm: 'the helm', sails: 'the sails', look: 'the lookout' };

export function createPeople({ scene, world, state, player, boat, ocean = null, weather = null, camera = null, net = null, journal = null, town = null, isle = null } = {}) {
  const roster = getRoster(state);
  let HAVE = null; const haveItems = () => HAVE || (HAVE = [...new Set([...Object.values(FAVOURS), ...Object.values(QUESTS).flat(2)].filter((p) => p && p.k === 'have').map((p) => p.item))]);
  const pocket = () => { const A = state.g.activities; return A && A.pocket && typeof A.pocket === 'object' ? A.pocket : null; };
  const getHome = () => (window.__tw && window.__tw.home) || null;
  const getTides = () => (isle && isle.tides) || (window.__tw && window.__tw.isle && window.__tw.isle.tides) || null;
  const rescues = createRescues({ scene, world, state, player, boat, ocean, weather, camera, net, journal, getTides, getTown: () => town });
  let V = null, g0 = null;
  const save = () => {
    if (!state.g.people || typeof state.g.people !== 'object') state.g.people = {};
    if (state.g !== g0 || !V || state.g.people.v !== V) { g0 = state.g; V = state.g.people.v = cleanVillageSave(state.g.people.v); }
    return V;
  };
  // (a toast's title is a <b> and its text a <span> after it: a line break between them, as other toasts have; spoken plain, a full stop)
  const say = (html, secs = 6) => { html = String(html).replace(/(<\/b>[^<]*)<span>/, '$1<br><span>'); if (journal && journal.toast) journal.toast(html, secs); else if (player.say) player.say(html.replace(/<br>/g, '. ').replace(/<[^>]+>/g, ''), player._t); };
  const hourAbs = () => (state.g.day - 1) * 24 + state.hour();
  const focus = () => (player.mode === 'helm' ? boat.position : player.position);
  const WX = { storm: false, rain: false };
  const wx = () => { const s = weather && weather.state; WX.storm = !!s && (s.kind === 'storm' || s.storm > 0.55); WX.rain = !!s && s.rain > 0.3; return WX; };
  const isGuest = () => !!(net && net.mode === 'guest');
  let gList = [], gSig = '', coopT = 0, wasGuest = false;   // co-op: the host's people (a guest), and their signature
  const memberOf = (id) => (isGuest() ? gList.find((m) => m.id === id) || null : roster.get(id));
  function coopPeople(dt) {
    const C = coopHub.inst; if (!C) return;
    if (isGuest() !== wasGuest) { wasGuest = isGuest(); gSig = ''; gList = []; listDirty = true; }
    if ((coopT -= dt) > 0) return; coopT = 0.5;
    if (C.mode === 'host') C.publish('vil', encodeVillage(roster.list()));
    else if (C.mode === 'guest') { const w = C.hostW('vil'), sg = JSON.stringify(w); if (sg !== gSig) { gSig = sg; gList = decodeVillage(w, (id) => (crewOf(id) ? crewOf(id).name : id)); listDirty = true; } }
  }
  const statusOf = (id) => { const m = memberOf(id); return m ? m.status : null; };
  function placeOf(at) {
    const P = PLACES[at];
    if (P.dock) { const d = world.dock; return d ? { x: d.x, z: (d.zroot + d.zend) / 2, r: P.r + Math.abs(d.zroot - d.zend) / 2 } : { x: 0, z: 60, r: 40 }; }
    if (P.fire) { const f = world.fire; return f ? { x: f.x, z: f.z, r: P.r } : { x: 0, z: 0, r: 30 }; }
    if (P.town && town && town.layout) { const q = P.town === 'centre' ? town.layout.centre : town.layout.spots && town.layout.spots[P.town]; if (q) return { x: q.x, z: q.z, r: P.tr }; }
    return P;
  }
  const inPlace = (at, x, z) => { const p = placeOf(at); return Math.hypot(x - p.x, z - p.z) <= p.r; };
  const nearKey = (r = TUNE.keyR) => { const f = focus(); return Math.hypot(f.x, f.z) < r; };

  // ───────── homes (agent home, or the stub) ─────────
  function homes() {
    const H = getHome(), real = !!(H && typeof H.homes === 'function');
    let house = 0; if (real) { try { for (const h of H.homes() || []) house += Math.max(0, h.beds | 0); } catch (e) { house = 0; } }
    const vs = roster.villagers().filter((m) => m.source === 'rescue');
    return { beds: TUNE.hutBeds + house, used: vs.length, house, inHouse: vs.filter((m) => m.home === 'house').length, stub: !real };
  }
  const hasBuilding = (kind) => { const H = getHome(); try { return !!(H && H.has && H.has(kind)); } catch (e) { return false; } };
  /** home.jobs()'s places for a job at its built building, and how many villagers hold it: { slots, used } or null. */
  function slotsOf(job) {
    const H = getHome(); if (!H || typeof H.jobs !== 'function') return null;
    let J = null; try { J = (H.jobs() || []).find((x) => jobId(x.job) === job); } catch (e) { J = null; }
    return J ? { slots: J.slots, used: roster.villagers().filter((m) => m.job === job).length } : null;
  }

  // ───────── stories and favours ─────────
  function storyToast(c, done) {
    const st = c.story;
    for (const d of done) {
      if (!d.stepDone) continue;
      const step = st.steps[d.s];
      say(`<b>${esc(c.name)}: ${esc(st.title)}</b><span>“${esc(step.line)}”</span>`, 8);
      if (d.s === 2) {
        const v = save(); if (!v.got.includes(c.id)) v.got.push(c.id);
        say(`<b>${esc(st.title)}: done</b><span>${esc(st.reward)} “${esc(st.closing)}”</span>`, 10);
        state.emit('people-reward', { id: c.id, reward: st.reward });
      }
    }
  }
  function feed(ev) {
    const v = save(); let any = false;
    for (const c of CREW) {
      if (!roster.has(c.id)) continue;
      const q = v.q[c.id] || (v.q[c.id] = { s: 0, p: 0 });
      if (q.s >= 3) continue;
      const done = advance(q, QUESTS[c.id], ev, statusOf, inPlace);
      if (done.length) { any = true; for (const d of done) if (!d.stepDone) say(`<b>${esc(c.story.title)}</b><span>Done: ${esc(partHint(d.part))}</span>`, 4); storyToast(c, done); }
    }
    let favDone = null;
    for (const T of TOWNSFOLK) {
      const f = v.fav[T.id]; if (!f || f.st !== 1) continue;
      const q = { s: 0, p: f.p }, done = advance(q, [FAVOURS[T.id]], ev, statusOf, inPlace);
      if (!done.length) continue;
      any = true; f.p = q.p;
      for (const d of done) if (d.part.k === 'have') useItem(d.part.item);
      if (q.s >= 1) { f.st = 2; const m = folkMem(T.id); m.f += TUNE.favourPoints; favDone = T.id; }
      else for (const d of done) say(`<b>A favour for ${esc(T.name)}</b><span>Done: ${esc(partHint(d.part))}</span>`, 4);
    }
    if (any) state.emit('change');
    return favDone;
  }
  function useItem(name) {
    for (const k of ['bag', 'hold']) { const i = state.g[k].findIndex((f) => f.name === name); if (i >= 0) { state.removeFish([state.g[k][i].id]); return true; } }
    const P = pocket(), id = findId(name); if (P && P[id] > 0) { P[id]--; if (!P[id]) delete P[id]; return true; }   // a common find in the pocket
    return false;
  }
  const folkMem = (id) => { const v = save(); return v.folk[id] || (v.folk[id] = { n: 0, d: 0, f: 0, gi: 0, said: {} }); };

  // town.js: a townsperson is talked to
  function townLine(folkId, { night = false } = {}) {
    const T = TOWNSFOLK.find((t) => t.id === folkId); if (!T) return null;
    if (night && folkId !== 'lamp') return null;
    const v = save(), mem = folkMem(folkId);
    const favDone = feed({ k: 'town', who: folkId }) === folkId;
    const w = wx(), f = v.fav[folkId];
    const r = townsfolkLine(T, mem, { hour: state.hour(), rain: w.rain, storm: w.storm, ms: v.ms, favourDone: favDone, favourState: f ? f.st : 0 });
    if (mem.d !== state.g.day) { mem.d = state.g.day; mem.f += TUNE.talkPoints; }
    mem.n++;
    if (r.said) mem.said[r.said] = 1;
    if (r.gossip) mem.gi++;
    if (r.ask) v.fav[folkId] = { st: 1, p: 0 };
    return r.line;
  }

  // ───────── milestones ─────────
  function milestone(k) { const v = save(); if (v.ms[k] == null) v.ms[k] = state.g.day; }
  state.on('catch', (item) => {
    if (!item) return;
    if (item.weight >= TUNE.bigFishKg) milestone('bigFish');
    const f = focus();
    feed({ k: 'catch', sp: item.speciesId, kg: item.weight, x: f.x, z: f.z });
    if (item.weight >= TUNE.bigCatchKg) { const a = roster.aboard().filter((m) => m.source === 'rescue'); if (a.length) { const c = crewOf(a[(item.id | 0) % a.length].id); say(`<b>${esc(c.name)}</b><span>“${esc(bigCatchLine(c))}”</span>`, 5); } }
  });
  state.on('rescue', () => milestone('rescue'));
  state.on('animal-rescued', () => api.animalRescued());

  // ───────── fetch spots in Gullhaven (only while a story or favour wants one) ─────────
  const fetchIts = new Map();   // 'at|what' -> remove()
  function wantedFetches() {
    const v = save(), out = [];
    for (const c of CREW) { if (!roster.has(c.id)) continue; const q = v.q[c.id] || { s: 0, p: 0 }; const p = q.s < 3 && QUESTS[c.id][q.s][q.p]; if (p && p.k === 'fetch') out.push(p); }
    for (const T of TOWNSFOLK) { const f = v.fav[T.id]; const p = f && f.st === 1 && FAVOURS[T.id][f.p]; if (p && p.k === 'fetch') out.push(p); }
    return out;
  }
  function refreshFetch() {
    const spots = town && town.layout && town.layout.spots, want = new Map();
    if (spots) for (const p of wantedFetches()) { const s = spots[p.at]; if (s) want.set(p.at + '|' + p.what, { p, s }); }
    for (const [k, rm] of fetchIts) if (!want.has(k)) { rm(); fetchIts.delete(k); }
    for (const [k, { p, s }] of want) {
      if (fetchIts.has(k)) continue;
      fetchIts.set(k, state.addInteractable({ id: 'people-fetch-' + k, x: s.x, z: s.z, r: 3.2, label: p.cost ? `E buy ${p.what} (${p.cost} coins)` : `E collect ${p.what}`,
        use: () => {
          if (p.cost && state.g.money < p.cost) { say(`<b>${esc(p.what)}</b><span>Not enough money: it costs ${p.cost} coins and you have ${state.g.money}.</span>`); return; }
          if (p.cost) state.addMoney(-p.cost);
          say(`<b>${esc(p.what.charAt(0).toUpperCase() + p.what.slice(1))}</b><span>${p.cost ? `Bought for ${p.cost} coins.` : 'You have it with you.'}</span>`, 4);
          feed({ k: 'fetch', at: p.at, what: p.what }); refreshFetch();
        } }));
    }
  }

  // ───────── the crew aboard: drawn at their stations ─────────
  const aboardRigs = new Map();   // id -> person
  // A person's rig in slices of the frame-build ledger's grant (character.js buildCharacterSteps, the same rig; perf review 2, P2-03: the
  // village's people were built one whole rig after another in one frame, 20 to 50 ms each), one slice a frame for everyone together.
  // personSteps returns the person once they are whole, else null (they come some frames later).
  const rigJobs = new Map(); let frameNo = 0, rigFrame = -1;
  function personSteps(id, look, d) {
    if (rigFrame === frameNo) return null;
    let out = null;
    for (const k of rigJobs.keys()) if (k !== id && frameNo - rigJobs.get(k).at < 60) return null;   // one at a time: whoever was begun first, unless nobody asks for them any more
    frameBudget.run('people', 2, (ms) => {
      rigFrame = frameNo;
      let J = rigJobs.get(id); if (!J) rigJobs.set(id, J = buildPersonSteps(look)); J.at = frameNo;
      if (J.step(ms)) { rigJobs.delete(id); out = J.finish(); }
    }, { d });
    return out;
  }
  let aboardList = [], villList = [], listDirty = true;   // rebuilt when the roster changes, not every frame
  function relist() {
    const g = isGuest();
    aboardList = (g ? gList.filter((m) => m.status === 'crew') : roster.aboard()).filter((m) => m.source === 'rescue' && LOOKS[m.id]).slice(0, 4);
    villList = (g ? gList.filter((m) => m.status === 'villager') : roster.villagers()).filter((m) => m.source === 'rescue' && LOOKS[m.id]);
    for (const [id, pr] of aboardRigs) if (!aboardList.some((m) => m.id === id)) { if (pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root); dispose(pr); aboardRigs.delete(id); }
    for (const [id, V1] of vill) if (!villList.some((m) => m.id === id)) removeVillager(id, V1);
    listDirty = false;
  }
  roster.onChange(() => { listDirty = true; });
  const stationSpot = (stn, i, out) => { const M = mateSpots(), p = M[stn] || M[i % 4]; out.x = p.x; out.z = p.z; return out; };   // crew.js: clear places on this hull's own deck
  const _sp = { x: 0, z: 0 }, _rail = { x: 0, y: 0, z: 0 };
  let lineT = 60;
  function updateAboard(dt, t) {
    if (listDirty) relist();
    const list = aboardList;
    const far = camera && Math.hypot(camera.position.x - boat.position.x, camera.position.z - boat.position.z) > 260;
    let deckI = 0, nAt = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i]; if (m.station) nAt++;
      let pr = aboardRigs.get(m.id);
      if (!pr) { const look = personaOf(m.id, LOOKS[m.id]); pr = far ? null : personSteps(m.id, look, 0); if (!pr) { if (!m.station) deckI++; continue; } pr.fa = folkActs(scene).add(pr.rig, pr.anim, { look, kind: 'aboard', id: m.id, seed: i }); aboardRigs.set(m.id, pr); (boat.group || scene).add(pr.rig.root); }
      pr.rig.root.visible = !far && !player.indoors;
      if (far) continue;
      stationSpot(m.station, m.station ? 0 : deckI++, _sp);
      let y = 0.7; try { y = deckY(_sp.z, _sp.x); } catch (e) { /* the sloop's deck */ }
      pr.rig.root.position.set(_sp.x, y, _sp.z);
      pr.rig.root.rotation.y = m.station === 'look' ? 0 : m.station === 'helm' ? 0 : _sp.x > 0 ? -Math.PI / 2 : Math.PI / 2;
      driveCrewman(pr, dt, t, m.station, { rail: boatRail(boat, _sp.z, _sp.x >= 0 ? 1 : -1, _rail) });   // the animator at their station: the stance, the heel in the body, a hand on the stay, the sheet or the rail (crew-stations.js)
      folkActs(scene).aboard(pr.fa, dt, t, pr.rig.root.visible);   // folk-acts.js: oilskins in a storm
    }
    // now and then, one of them speaks at their station
    if ((lineT -= dt) <= 0) {
      lineT = TUNE.crewLineEvery[0] + Math.random() * (TUNE.crewLineEvery[1] - TUNE.crewLineEvery[0]);
      if (nAt && (player.mode === 'helm' || player.mode === 'crew')) {
        const at = list.filter((o) => o.station), m = at[Math.floor(Math.random() * at.length)], c = crewOf(m.id);
        say(`<b>${esc(c.name)}</b>, at ${STATION_NAME[m.station]}<span>“${esc(stationLine(c, m.station))}”</span>`, 5);
      }
    }
  }
  function dispose(pr) { if (pr.fa) folkActs(scene).remove(pr.fa); pr.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); }

  // ───────── villagers on Driftwood Key ─────────
  const vill = new Map();   // id -> { pr, x, z, yaw, tx, tz, plan, it, talkT, seed }
  let villageOn = false;
  function spotFor(kind, i) {
    const hut = world.hut || { x: -8, z: -6 }, fire = world.fire || { x: 6, z: 8 }, d = world.dock || { x: 0, zroot: 40, zend: 70 };
    const inl = Math.sign(d.zroot - d.zend) || -1;   // from the dock's end towards the shore
    const H = getHome();
    if (kind.startsWith('b:') && H && typeof H.spot === 'function') {   // a building of home.js: 'b:<id>' (its work place) or 'b:house' (the door)
      const id = kind.slice(2); let s = null; try { s = H.has(id) ? H.spot(id, WORK_SPOT[id] || 'door') || H.spot(id, 'door') : null; } catch (e) { s = null; }
      if (s && Number.isFinite(s.x)) return { x: s.x + (i % 3 - 1) * 1.2, z: s.z + ((i / 3) | 0) * 1.2 };
      kind = id === 'house' ? 'door' : JOB_SPOT_OPEN[id] || 'hutA';
    }
    const a = i * 2.4;
    switch (kind) {
      case 'landing': return { x: d.x + 2.4, z: d.zroot + inl * 3 };
      case 'beach': return { x: d.x - 6, z: d.zroot + inl * 2 };
      case 'beach2': return { x: d.x + 8, z: d.zroot + inl * 2.5 };
      case 'rack': return { x: fire.x + 4.4, z: fire.z + 2.6 };
      case 'fire': return { x: fire.x + Math.sin(a) * 2.6, z: fire.z + Math.cos(a) * 2.6 };
      case 'garden': return { x: (hut.x + fire.x) / 2 + 3, z: (hut.z + fire.z) / 2 - 3 };
      case 'top': return { x: (world.island ? world.island.x : 0) + 2, z: (world.island ? world.island.z : 0) - 2 };
      case 'door': return { x: hut.x + (fire.x - hut.x) * 0.25 + (i % 4 - 1.5) * 1.1, z: hut.z + (fire.z - hut.z) * 0.25 + ((i >> 2) - 1) * 1.1 };
      default: { const k = 'ABCDE'.indexOf(kind.slice(3)), b = k * 1.25 + 0.5; return { x: hut.x + Math.sin(b) * 6, z: hut.z + Math.cos(b) * 6 }; }
    }
  }
  function targetOf(m, i, plan) {
    const need = JOB_NEED[m.job], H = getHome();
    const work = need && hasBuilding(need) ? 'b:' + need : (JOB_SPOT[m.job] || 'hutA');   // the real building once it stands
    const door = m.home === 'house' && H && hasBuilding('house') ? 'b:house' : 'door';
    const p = plan === 'fire' ? spotFor('fire', i) : plan === 'work' ? spotFor(work, i) : spotFor(door, i);
    return freeSpot(p, world.obstacles || []);   // nobody stands inside a palm, a rack post or the fire ring
  }
  // home.js: a new building is a new workplace or door, and a house with spare beds takes in villagers from the lean-to
  let homeHooked = null;
  function hookHome() {
    const H = getHome(); if (!H || H === homeHooked || typeof H.on !== 'function') return;
    homeHooked = H; H.on('built', () => { rehouse(); for (const V1 of vill.values()) V1.plan = null; });
    rehouse();
  }
  function rehouse() {
    if (isGuest()) return;   // the host's Key: the host's villagers
    const h = homes(); let free = h.house - h.inHouse;
    for (const m of roster.villagers()) { if (free <= 0) break; if (m.source === 'rescue' && m.home !== 'house') { roster.setHome(m.id, 'house'); free--; } }
  }
  function buildVillage() {
    villageOn = true;
  }
  function dropVillage() {
    villageOn = false;
    for (const [id, V1] of vill) removeVillager(id, V1);
  }
  function removeVillager(id, V1) { if (V1.pr.rig.root.parent) V1.pr.rig.root.parent.remove(V1.pr.rig.root); if (V1.rm) V1.rm(); dispose(V1.pr); vill.delete(id); }
  const ground = (x, z) => (world.walkHeight ? world.walkHeight(x, z) : world.groundAt(x, z));
  const focusD = (p) => { const f = focus(); return Math.hypot(p.x - f.x, p.z - f.z); };
  const crowd = [], room = roomAt(world);
  function updateVillage(dt, t) {
    if (listDirty) relist();
    const list = villList, h = state.hour(), w = wx(), plan = dayPlan(h, w.storm), obs = world.obstacles || []; crowd.length = 0; for (const q of vill.values()) crowd.push(q);
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      let V1 = vill.get(m.id);
      if (!V1 || V1.plan !== plan || V1.job !== m.job || V1.home !== m.home || V1.i !== i) {   // where to go: worked out when the plan changes, not every frame
        const tgt = targetOf(m, i, plan === 'inside' ? 'door' : plan);
        if (!V1) {
          const look = personaOf(m.id, LOOKS[m.id]), pr = personSteps(m.id, look, focusD(tgt)); if (!pr) continue;   // (built over two frames: the next frames place them)
          scene.add(pr.rig.root); pr.fa = folkActs(scene).add(pr.rig, pr.anim, { look, kind: 'village', id: m.id, seed: i, kit: false, S: pr.S });
          V1 = { pr, x: tgt.x, z: tgt.z, yaw: 0, tx: 0, tz: 0, plan, job: null, i, it: null, rm: null, talkT: 0, best: 1e9, stuck: 0, planT: 0 };
          const it = { id: 'villager-' + m.id, x: V1.x, z: V1.z, r: 2.2, label: `E talk to ${m.name}`, enabled: () => V1.pr.rig.root.visible, use: () => talkVillager(m.id) };
          V1.it = it; V1.rm = state.addInteractable(it);
          vill.set(m.id, V1);
        }
        V1.tx = tgt.x; V1.tz = tgt.z; V1.plan = plan; V1.job = m.job; V1.home = m.home; V1.i = i; V1.best = 1e9; V1.stuck = 0; V1.planT = 0;
      }
      const dx = V1.tx - V1.x, dz = V1.tz - V1.z, d = Math.hypot(dx, dz);
      V1.planT += dt;
      let sp = 0, jumped = false;
      if (d > 60 || V1.stuck > TUNE.stuckS) { V1.x = V1.tx; V1.z = V1.tz; V1.stuck = 0; V1.best = 0; jumped = true; }   // a jump in time, or caught on a palm: they are already there (the goal is clear of obstacles: freeSpot)
      else if (d < 0.4 || V1.talkT > 0 || (V1.place0 && d < 1) || d < V1.best - 0.3) { V1.best = d; V1.stuck = 0; } else V1.stuck += dt;
      if (jumped) { /* put on the goal this frame: arrived (it is clear of obstacles, so nothing pushes them off it) */ }
      else if (V1.talkT > 0) { V1.talkT -= dt; V1.yaw += wrap(Math.atan2(player.position.x - V1.x, player.position.z - V1.z) - V1.yaw) * Math.min(1, dt * 4); }
      else if (d > 0.4 && !(V1.place0 && d < 1)) {
        sp = TUNE.walk; const st = Math.min(d, sp * dt); V1.x += dx / d * st; V1.z += dz / d * st;
        V1.yaw += wrap(Math.atan2(dx, dz) - V1.yaw) * Math.min(1, dt * 5);
        for (let k = 0; k < obs.length; k++) { const o = obs[k], ox = V1.x - o.x, oz = V1.z - o.z, rr = o.r + 0.3, q = ox * ox + oz * oz; if (q < rr * rr && q > 1e-8) { const s = Math.sqrt(q); V1.x = o.x + ox / s * rr; V1.z = o.z + oz / s * rr; } }
      } else if (plan === 'fire' && world.fire) V1.yaw += wrap(Math.atan2(world.fire.x - V1.x, world.fire.z - V1.z) - V1.yaw) * Math.min(1, dt * 3);
      const inside = plan === 'inside' && (jumped || d < 2);   // at the door (or put there when caught on the way)
      V1.pr.rig.root.visible = !inside; V1.on = !inside;
      if (inside) continue;
      if (!(V1.talkT > 0)) goRound(V1, sp ? Math.atan2(dx, dz) : V1.yaw, sp > 0, crowd, player && player.mode === 'walk' ? player.position : null, dt, room);
      V1.pr.rig.root.position.set(V1.x, ground(V1.x, V1.z), V1.z); V1.pr.rig.root.rotation.y = V1.yaw;
      V1.pr.S.speed += (sp - V1.pr.S.speed) * Math.min(1, dt * 6);
      V1.it.x = V1.x; V1.it.z = V1.z;
      const cd = camera ? Math.hypot(camera.position.x - V1.x, camera.position.z - V1.z) : 0;
      if (cd < 90) V1.pr.anim.update(dt, t, V1.pr.S);
      folkActs(scene).villager(V1, m.job, dt, t, plan, sp > 0, V1.talkT > 0, V1.pr.rig.root.position.y, cd);   // folk-acts.js
    }
  }
  const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
  function talkVillager(id) {
    const v = save(), c = crewOf(id), m = memberOf(id), V1 = vill.get(id); if (!c || !m) return;
    if (V1) V1.talkT = 4;
    if (!isGuest()) feed({ k: 'crew', who: id, onKey: Math.hypot(player.position.x, player.position.z) < TUNE.keyR });
    const w = wx(), fire = world.fire, atFire = !!(V1 && fire && Math.hypot(V1.x - fire.x, V1.z - fire.z) < 5);
    const hc = v.hc.includes(id), an = v.an.includes(id);
    const closest = c.key.closestTo, closestHere = statusOf(closest) === 'villager';
    const line = villagerLine(c, { hour: state.hour(), rain: w.rain, storm: w.storm, atFire, homecoming: hc, animal: an, n: v.talks[id] || 0, job: m.job || ownJob(c), closestHere });
    if (hc) v.hc = v.hc.filter((x) => x !== id); else if (an) v.an = v.an.filter((x) => x !== id); else v.talks[id] = (v.talks[id] || 0) + 1;
    say(`<b>${esc(c.name)}</b>, ${esc(jobName(m.job || ownJob(c)).toLowerCase())}<span>“${esc(line)}”</span>`, 6);
  }

  // ───────── homecoming ─────────
  function watchAway() {
    const v = save(), f = focus(), d = Math.hypot(f.x, f.z);
    if (d > TUNE.awayDist) { if (v.away == null) v.away = hourAbs(); }
    else if (d < TUNE.homeDist && v.away != null) {
      if (hourAbs() - v.away >= TUNE.awayHours) v.hc = roster.villagers().filter((m) => m.source === 'rescue').map((m) => m.id);
      v.away = null;
    }
  }

  // ───────── the People page (journal, J) ─────────
  function act(cmd) {
    const [k, id, arg] = String(cmd).split(':'), c = crewOf(id), m = roster.get(id);
    if (!m) return { ok: false, reason: 'Nobody by that name is on your roster.' };
    if (k === 'station') {
      if (arg === 'none') { roster.unassign(id); return { ok: true }; }
      const T = window.__tw && window.__tw.travel;   // travel.js: the same stations, with the places the boat has for crew
      if (T && T.roster && typeof T.roster.assign === 'function') { const r = T.roster.assign(id, arg, typeof T.crewCap === 'function' ? T.crewCap() : Infinity); return r.ok ? { ok: true } : { ok: false, reason: r.text }; }
      return roster.assign(id, arg);
    }
    if (k === 'move') {
      if (isGuest()) return { ok: false, reason: `You are in a friend's game. ${m.name} can move in on your own Key when you sail alone.` };
      if (m.status !== 'crew') return { ok: false, reason: `${m.name} is not aboard.` };
      if (!nearKey()) return { ok: false, reason: `Bring ${m.name} to Driftwood Key first.` };
      const H = homes(); if (H.used >= H.beds) return { ok: false, reason: `There is no free bed on Driftwood Key: ${H.used} of ${H.beds} are taken. Build another home first.` };
      roster.setStatus(id, 'villager'); if (c && !m.job) roster.setJob(id, ownJob(c)); roster.setHome(id, H.inHouse < H.house ? 'house' : 'hut');
      const first = save().ms.villager == null; milestone('villager');
      say(`<b>${esc(m.name)} lives on Driftwood Key now</b><span>${c ? `Working as the ${esc(jobName(m.job).toLowerCase())}. “${esc(c.onIsland)}”` : ''}</span>`, 8);
      if (first) state.emit('people-first-villager', id);
      return { ok: true };
    }
    if (k === 'aboard') {
      if (m.status === 'crew') return { ok: true };
      if (!nearKey()) return { ok: false, reason: `${m.name} is on Driftwood Key. Go there to take them aboard.` };
      roster.setStatus(id, 'crew'); roster.setHome(id, null); return { ok: true };
    }
    if (k === 'job') {
      if (!c || !jobsFor(c).some((j) => j.id === arg)) return { ok: false, reason: 'That job is not one they can take.' };
      const sl = m.job !== arg && slotsOf(arg);
      if (sl && sl.used >= sl.slots) return { ok: false, reason: `Every place for a ${jobName(arg).toLowerCase()} is taken: the ${HOME_BUILDINGS[JOB_NEED[arg]].name.toLowerCase()} has room for ${sl.slots}. Build its next step for more.` };
      roster.setJob(id, arg); return { ok: true };
    }
    if (k === 'talk') {
      if (!c) return { ok: false, reason: 'They have nothing to say yet.' };
      if (m.status === 'villager') { if (!vill.has(id) || Math.hypot(player.position.x - vill.get(id).x, player.position.z - vill.get(id).z) > 30) return { ok: false, reason: `${m.name} is on Driftwood Key. Go and find them there.` }; talkVillager(id); return { ok: true }; }
      if (Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) > 30) return { ok: false, reason: `${m.name} is aboard your boat. Go back to her first.` };
      feed({ k: 'crew', who: id, onKey: false });
      say(`<b>${esc(c.name)}</b><span>“${esc(m.station ? stationLine(c, m.station) : c.atWork)}”</span>`, 5);
      return { ok: true };
    }
    return { ok: false, reason: 'Unknown action.' };
  }
  function page() {
    const v = save(), H = homes(), list = roster.list(), rescuedN = CREW.filter((c) => roster.has(c.id)).length;
    let h = `<div class="ru-j twp"><p class="ru-j-intro">People you have rescued. They can sail with you, take a station, or move to Driftwood Key and work there. ${rescuedN} of ${CREW.length} rescued.</p>`;
    h += `<p class="twp-beds">Beds on Driftwood Key: ${H.used} of ${H.beds} taken.${H.stub ? ' For now the hut\'s lean-to is the only home: building on the Key adds more.' : ''}</p>`;
    const btn = (cmd, label, on = false, dis = '') => `<button type="button" class="twp-b${on ? ' on' : ''}" data-twp="${esc(cmd)}"${dis ? ` title="${esc(dis)}"` : ''}>${esc(label)}</button>`;
    for (const m of list) {
      const c = crewOf(m.id);
      h += `<section class="ru-j-site"><h3>${esc(m.name)}${c ? `, ${c.age}` : ''}<small>${m.status === 'crew' ? (m.station ? 'aboard, at ' + STATION_NAME[m.station] : 'aboard') : m.status === 'villager' ? 'lives on Driftwood Key' : 'ashore'}</small></h3>`;
      if (c) h += `<p class="ru-j-where">${esc(c.role)}. ${esc(c.aboard)}</p><p>${esc(c.backstory)}</p>`;
      else if (m.source === 'hired') h += '<p class="ru-j-where">A hired hand. They take a share of what you sell, paid each morning.</p>';
      h += '<div class="twp-row">';
      if (m.status === 'crew') {
        for (const s of ROSTER_STATIONS) h += btn(`station:${m.id}:${s}`, s === 'look' ? 'Lookout' : s === 'helm' ? 'Helm' : 'Sails', m.station === s);
        if (m.station) h += btn(`station:${m.id}:none`, 'Stand down');
        if (c) h += btn(`move:${m.id}`, 'Move to Driftwood Key');
      } else if (m.status === 'villager') {
        h += btn(`aboard:${m.id}`, 'Come aboard');
        if (c) for (const j of jobsFor(c)) h += btn(`job:${m.id}:${j.id}`, j.name, (m.job || ownJob(c)) === j.id);
        const need = JOB_NEED[m.job]; if (need && !hasBuilding(need)) h += `<p class="twp-note">No ${esc((HOME_BUILDINGS[need] ? HOME_BUILDINGS[need].name : need).toLowerCase())} on the Key yet: ${esc(m.name)} works in the open until one is built.</p>`;
        else if (need) { const s = slotsOf(m.job); if (s) h += `<p class="twp-note">${esc(jobName(m.job))}: ${s.used} of ${s.slots} ${s.slots === 1 ? 'place' : 'places'} at the ${esc(HOME_BUILDINGS[need].name.toLowerCase())} taken.</p>`; }
      }
      if (c) h += btn(`talk:${m.id}`, 'Talk');
      h += '</div>';
      if (c) {
        const q = v.q[c.id] || { s: 0, p: 0 }, st = c.story;
        if (q.s >= 3) h += `<p class="twp-q"><b>${esc(st.title)}</b>: done. ${esc(st.reward)}</p>`;
        else { const part = QUESTS[c.id][q.s][q.p]; h += `<p class="twp-q"><b>${esc(st.title)}</b>, step ${q.s + 1} of 3: ${esc(st.steps[q.s].text)}<br><small>Next: ${esc(partHint(part))}</small></p>`; }
      }
      h += '</section>';
    }
    const favs = TOWNSFOLK.filter((T) => v.fav[T.id]);
    h += '<section class="ru-j-site"><h3>Gullhaven<small>friends and favours</small></h3>';
    for (const T of TOWNSFOLK) {
      const mem = v.folk[T.id], f = v.fav[T.id];
      h += `<p><b>${esc(T.name)}</b>: ${mem && mem.n ? friendLevel(mem.f) : 'not met yet'}.${f ? f.st === 2 ? ' Favour done.' : ` Favour: ${esc(T.favour)} <small>Next: ${esc(partHint(FAVOURS[T.id][f.p]))}</small>` : ''}</p>`;
    }
    void favs;
    return h + '</section></div>';
  }
  if (journal && journal.addPage) {
    journal.addPage({ id: 'people', label: 'People', count: () => [CREW.filter((c) => roster.has(c.id)).length, CREW.length], html: page });
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('[data-twp]'); if (!b) return;
      const r = act(b.dataset.twp);
      if (!r.ok) say(`<b>Not now</b><span>${esc(r.reason)}</span>`, 5);
      journal.page = 'people';
    });
    const css = document.createElement('style');
    css.textContent = '.twp .twp-row{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}.twp .twp-b{font:inherit;font-size:13px;padding:4px 10px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.08);color:inherit;cursor:pointer}'
      + '.twp .twp-b.on{background:#ffd27a;color:#1b2a33;border-color:#ffd27a}.twp .twp-q{margin:6px 0 2px}.twp .twp-note,.twp .twp-beds{opacity:.85;font-size:13px}';
    document.head.appendChild(css);
  }

  // ───────── per frame ─────────
  let pollT = 0;
  const tick = { k: 'tick', x: 0, z: 0, mode: '', hour: 0, tide: null, anchored: false, depth: 0, bag: null };
  const api = {
    rescues, roster, townLine, act, homes, village: vill,
    animalRescued() { const v = save(); v.an = roster.villagers().filter((m) => m.source === 'rescue').map((m) => m.id); },
    update(dt, t) {
      frameNo++;
      save();
      if (homeHooked !== getHome()) hookHome();
      coopPeople(dt);
      rescues.update(dt, t);
      updateAboard(dt, t);
      const near = nearKey(villageOn ? TUNE.villageDrop : TUNE.villageBuild);
      if (near && !villageOn) buildVillage(); else if (!near && villageOn) dropVillage();
      if (villageOn) updateVillage(dt, t);
      if ((pollT -= dt) <= 0) {
        pollT = 0.5;
        const v = save(), f = focus();
        tick.x = f.x; tick.z = f.z; tick.mode = player.mode; tick.hour = state.hour();
        try { const T = getTides(); tick.tide = T ? T.phase() : null; } catch (e) { tick.tide = null; }
        tick.anchored = !!boat.anchored; tick.depth = Math.max(0, -world.groundAt(boat.position.x, boat.position.z));
        tick.bag = state.g.bag.map((b) => b.name).concat(state.g.hold.map((b) => b.name));
        const P = pocket(); if (P) for (const c of haveItems()) if (P[findId(c)] > 0) tick.bag.push(c);
        feed(tick);
        refreshFetch(); watchAway();
        const owned = state.g.yard && Array.isArray(state.g.yard.owned) ? state.g.yard.owned.length : 1;
        if (v.boats < 0) v.boats = owned; else if (owned > v.boats) { v.boats = owned; milestone('boat'); }
        if (state.g.light && state.g.light.lit) milestone('light');
      }
    },
    save,
  };
  state.on('load', () => { save(); dropVillage(); rigJobs.clear(); for (const [id, pr] of aboardRigs) { if (pr.rig.root.parent) pr.rig.root.parent.remove(pr.rig.root); dispose(pr); aboardRigs.delete(id); } });
  return api;
}
