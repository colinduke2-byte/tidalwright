import { RECIPE_BY, isFood } from './cooking.js';
import { ISLANDS, zoneAt } from './atlas.js';
import { FRAGMENTS, SITES } from './story.js';
import { regionState } from './worldchart-rules.js';
import { REGION } from './region.js';
import { turns } from './reward-turns.js';   // several rewards at once are shown one after another

const TUNING = {
  metresPerSecondToKnots: 1.944,
  reachKnots: 3,
  reachSeconds: 10,
  tackKnots: 2,
  closeHauledLimit: 1.1,
  closeHauledStart: 0.62,
  birdPoses: 4,
  toastMs: 4200,
  anchorSeconds: 20,          // #3 how long the anchor holds clear of reef and kelp
  anchorBadZones: ['reef', 'kelp'],
  fleetGroups: [              // #6 shipyard tier -> fleet type (open boats, keelboats, multihulls, big rigs)
    'keel', 'keel', 'big', 'big', 'open', 'open', 'keel', 'keel', 'multi', 'big', 'keel', 'big', 'big', 'big', 'multi', 'open'],   // (14 outrigger, 15 fjord boat)
  fleetTypes: 4,
  squallGust: 0.08,           // #7 the first gust of a squall: this much extra wind on her sails
  squallKinds: ['squall', 'storm'],
  sailingHoist: 0.5,          // #7 #45 she counts as sailing with this much sail up and this speed (m/s)
  sailingSpeed: 0.3,
  mangroveIsle: 'mangrove',   // #11 the cast net goes in the water around this island
  mangroveReach: 200,         // #11 m beyond its radius
  netPoints: 8,               // #11 points round the edge of the net checked for roots
  potSet: 3,                  // #12 pots set on one day
  methods: ['rod', 'net', 'trap', 'spear'],   // #14
  coralPad: 0.4,              // #13 #20 m: this near reef rock or a large coral counts as touching it
  quayDiveM: 40,              // #17 m from a Gullhaven berth
  breathBack: 0.5,            // #18
  wreckDark: 0.2,             // #19 darker than this is inside a hull
  wreckShots: 3,
  coralSeconds: 20,           // #20
  nestLeaveM: 10,             // #24 m beyond the nesting boundary
  seabirdGroup: 'sea',
  seabirds: 10,               // #26
  calmSeconds: 30,            // #27 a species startled this recently does not count
  landSpecies: 5,
  crops: 3,                   // #31
  sizes: ['small', 'medium', 'large'],        // #33
  mullet: 'stripedmullet',    // #37
  stair: ['ru:f10', 'ru:f11', 'ru:f12', 't7:c10'],   // #49
  siteIslands: { seren: 'atoll', watcher: 'whalebone', stair: 'mangrove', halls: 'cliffs', landing: 'cays' },   // #50
  trimSeats: ['sails', 'm1', 'm2', 'm3', 'head'],   // #45
  farHome: 'home',            // #51 a voyage that began in the home sea
  farCoral: 'coral',          // #51 #55 #56
  farNorth: 'north',          // #52 #55 #57 #58 #59
  longLegKm: 10,              // #53 #54 a voyage leg of this length (voyage.js legKm)
  storesOk: 0,                // #54 stores-rules.js storesLevel: 0 is not low, 1 low, 2 out
  paddleM: 3000,              // #56 m under sail in the reef outrigger in the coral chain
  fjordRowM: 2000,            // #57 m rowing the fjord boat in the north
  chillTo: 0.85,              // #58 the cold meter (coldwater.js) must reach this ...
  warmTo: 0.05,               // #58 ... and then fall to this
  suitSeconds: 600,           // #59 s in the north's water in the drysuit
  barque: 'barque',           // #60 #61
  outrigger: 'outrigger',     // #56
  fjordboat: 'fjordboat',     // #57
};

const reached = (name) => name === 'Beam reach' || name === 'Broad reach';
const on = (event, test) => ({ event, test });
const sample = (test) => on('sample', test);

// Progress that has to last between sessions lives in state.g.achProg (see prog below); the rest is in run, which
// starts again on every load. tw is window.__tw (index.html), or the fakes a node test passes in as get.
const prog = (state) => {
  const g = state.g;
  if (!g.achProg || typeof g.achProg !== 'object' || Array.isArray(g.achProg)) g.achProg = {};
  return g.achProg;
};
const listOf = (state, key) => {
  const P = prog(state);
  if (!Array.isArray(P[key])) P[key] = [];
  return P[key];
};
const addTo = (state, key, value) => {
  const L = listOf(state, key);
  if (value != null && !L.includes(value)) L.push(value);
  return L.length;
};
const near = (a, x, z, m) => !!a && Math.hypot(a.x - x, a.z - z) <= m;
const sailing = (boat) => !!boat && boat.hoist > TUNING.sailingHoist && !boat.anchored && Math.abs(boat.speed) > TUNING.sailingSpeed;
const diving = (tw) => tw.player?.mode === 'dive';
const gullBerths = (tw) => {
  try { return (tw.docking?.berths?.() ?? []).filter((b) => String(b.id).split(':')[0] === 'gull'); } catch { return []; }
};
const nearGull = (tw) => {
  const p = tw.player?.position;
  return !!p && gullBerths(tw).some((b) => Math.hypot(b.ox - p.x, b.oz - p.z) <= TUNING.quayDiveM);
};
const touchesCoral = (tw, x, y, z) => {
  try { return !!tw.corals?.solidAt?.(x, y, z, TUNING.coralPad); } catch { return false; }
};
const overCoralSite = (tw, x, z) => {
  try { return (tw.corals?.sites ?? []).some((c) => Math.hypot(c.x - x, c.z - z) <= c.r); } catch { return false; }
};
const startled = (a) => (a.A?.flee === 'run' && a.fast) || (a.A?.flee === 'hide' && a.hide > 0) || (a.A?.flee === 'freeze' && a.lift > 0.5);
const mineFish = (f) => !!f && !f.from && !f.loot && !!f.method;
const grown = (state, how) => listOf(state, how === 'shared' ? 'gotGrown' : 'grown');
const extrasOf = (extras) => Object.keys(extras ?? {});
const readSite = (state, site) => {
  const found = state.g.found ?? {};
  const frags = FRAGMENTS.filter((f) => f.site === site);
  return frags.length > 0 && frags.every((f) => found['ru:' + f.id]);
};
const isle = (id) => ISLANDS.find((i) => i.id === id);
// the part of the sea she is in now ('home', 'coral', 'north'...). In the one sea the loader never leaves the home package, and region.js knows the part (regions/near.js).
const regionOf = (tw) => { const id = tw.regionLoader?.current?.id ?? null; return id === 'home' ? REGION.id : id; };
const tierOfBoat = (tw, rec) => { try { return tw.tierId?.(rec) ?? null; } catch { return null; } };   // index.html: a yard record's boat id ('sloop'...)
const inWater = (tw) => tw.player?.mode === 'swim' || tw.player?.mode === 'dive';
// metres made good this step by the boat in `tw`'s region and tier: shared by #56 and #57, kept in the save (state.g.achProg[key])
const addMetres = (state, key, boat, dt) => {
  if (!(dt > 0) || dt > 1 || !boat) return 0;
  const P = prog(state);
  P[key] = (Number.isFinite(P[key]) ? P[key] : 0) + Math.abs(boat.speed) * dt;
  return P[key];
};

const tests = {
  1: sample(({ boat }, run, dt) => {
    const good = reached(boat?.pointOfSail) && boat.speed * TUNING.metresPerSecondToKnots >= TUNING.reachKnots;
    run.reach = good ? run.reach + dt : 0;
    return run.reach >= TUNING.reachSeconds;
  }),
  2: sample(({ boat }, run) => {
    if (!boat || boat.speed <= 0 || Math.abs(boat.twa) > TUNING.closeHauledLimit) {
      run.tack = 0;
      run.crossing = false;
      return false;
    }
    const side = Math.sign(boat.twa);
    if (Math.abs(boat.twa) < TUNING.closeHauledStart) { run.crossing = !!run.tack; return false; }
    if (!run.crossing) run.tack = side;
    return run.crossing && side === -run.tack && boat.speed * TUNING.metresPerSecondToKnots >= TUNING.tackKnots;
  }),
  3: sample(({ boat, tw }, run, dt) => {
    const a = boat?.anchorPoint;
    let good = boat?.anchorState === 'set' && !!a && Number.isFinite(a.x);
    if (good) {
      const kind = zoneAt(a.x, a.z)?.kind;
      good = !TUNING.anchorBadZones.includes(kind) && !overCoralSite(tw, a.x, a.z) && !touchesCoral(tw, a.x, -(a.depth || 0), a.z);
    }
    run.anchor = good ? run.anchor + dt : 0;
    return run.anchor >= TUNING.anchorSeconds;
  }),
  4: sample(({ docking }) => docking?.moored && docking.mooring?.berth.id.split(':')[0] === 'gull'),
  5: on('change', ({ state }) => {
    const yard = state.g.yard;
    return Object.values(yard?.fleet?.[yard.tier]?.up ?? {}).some((level) => level > 0);
  }),
  6: on('arrived', ({ state }, run, ev) => {
    if (!ev?.route) return false;
    const group = TUNING.fleetGroups[ev.tier | 0];
    return !!group && addTo(state, 'fleet', group) >= TUNING.fleetTypes;
  }),
  7: sample(({ boat, tw }, run) => {
    const kind = tw.weather?.state?.kind;
    const squall = TUNING.squallKinds.includes(kind);
    if (!squall) {
      const done = run.squall === 'ok';
      run.squall = null;
      return done;
    }
    if (run.squall === 'fail') return false;
    if (!sailing(boat)) { run.squall = run.squall === 'ok' ? 'fail' : null; return false; }
    if (!run.squall && kind === 'squall') run.squall = 'armed';
    if (run.squall === 'armed' && boat.gust > TUNING.squallGust) run.squall = boat.reef >= 1 ? 'ok' : 'fail';
    return false;
  }),
  8: on('regatta-finish', (_, run, ev) => {
    if (!ev?.won || ev.dq || ev.kind === 'row' || !Array.isArray(ev.rows)) return false;
    const mine = ev.rows.find((r) => r?.me)?.el ?? ev.el;
    return ev.rows.some((r) => r && !r.me && r.el < mine);
  }),
  9: on('catch', (_, run, item) => item?.method === 'rod'),
  10: on('released', (_, run, entry, destination) => entry?.how === 'hand' && !destination),
  11: on('net-haul', ({ tw }, run, ev) => {
    const I = isle(TUNING.mangroveIsle);
    if (ev?.how !== 'castnet' || !I || !Number.isFinite(ev.x) || Math.hypot(ev.x - I.x, ev.z - I.z) > I.r + TUNING.mangroveReach) return false;
    const solid = tw.mangroves?.solidAt;
    if (typeof solid !== 'function') return false;
    const r = ev.r || 0;
    for (let i = 0; i <= TUNING.netPoints; i++) {
      const a = (i / TUNING.netPoints) * Math.PI * 2, d = i === TUNING.netPoints ? 0 : r;
      if (solid(ev.x + Math.cos(a) * d, ev.z + Math.sin(a) * d, 0)) return false;
    }
    return true;
  }),
  12: on('pot-hauled', ({ state }, run, pot) => {
    if (!pot || !Number.isFinite(pot.setDay)) return false;
    const P = prog(state);
    if (!P.pots || typeof P.pots !== 'object' || Array.isArray(P.pots)) P.pots = {};
    for (const day of Object.keys(P.pots)) if (+day < pot.setDay - 30) delete P.pots[day];
    P.pots[pot.setDay] = (P.pots[pot.setDay] | 0) + 1;
    return P.pots[pot.setDay] >= TUNING.potSet;
  }),
  13: on('catch', ({ tw }, run, item) => {
    if (item?.method !== 'spear' || !isFood(item.speciesId)) return false;
    const hit = tw.player?.spearApi?.lastHit;
    if (!hit || hit.speciesId !== item.speciesId) return false;
    return zoneAt(hit.x, hit.z)?.kind !== 'reef' && !overCoralSite(tw, hit.x, hit.z) && !touchesCoral(tw, hit.x, hit.y, hit.z);
  }),
  14: on('catch', ({ state }, run, item) => TUNING.methods.includes(item?.method) && addTo(state, 'methods', item.method) >= TUNING.methods.length),
  15: on('quest', (_, run, id, choice) => id === 'q05' && choice === 'a'),
  16: on('catch', (_, run, item) => item?.method === 'rod' && run.lastRun === 'ran'),
  17: sample(({ tw }, run) => {
    if (diving(tw)) { if (nearGull(tw)) run.quayDive = true; return false; }
    const done = !!run.quayDive && nearGull(tw);
    run.quayDive = false;
    return done;
  }),
  18: sample(({ tw }, run) => {
    if (diving(tw)) { run.breath = tw.player.breath; return false; }
    const done = !!run.divePhoto && run.breath >= TUNING.breathBack;
    run.divePhoto = false;
    return done;
  }),
  19: on('photo', ({ state, tw }, run, photo) => {
    const key = typeof photo?.key === 'string' ? photo.key.split('@')[0] : '';   // one wreck at day and at dusk is one wreck
    if (!key.startsWith('scene:wreck-')) return false;
    if (!((tw.wrecks?.darkness ?? 0) < TUNING.wreckDark)) return false;
    return addTo(state, 'wrecks', key) >= TUNING.wreckShots;
  }),
  20: sample(({ tw }, run, dt) => {
    const p = tw.player?.position;
    if (!diving(tw) || !p) { run.coral = 0; run.coralBad = false; return false; }
    if (touchesCoral(tw, p.x, p.y, p.z)) run.coralBad = true;
    if (!run.coralBad && overCoralSite(tw, p.x, p.z)) run.coral += dt;
    return !run.coralBad && run.coral >= TUNING.coralSeconds;
  }),
  21: sample(({ state }) => Object.values(state.g.wrecks?.salvage ?? {}).some((rec) => rec?.s === 'tow')),
  22: on('cliffdive', ({ state }) => state.g.cliffdive?.all === true),
  23: on('photo', (_, run, photo) => photo?.key === 'bird:pelican' && photo.paid > 0),
  24: sample(({ tw }, run) => {
    const nests = tw.nests;
    const last = nests?.last;
    if (last && last !== run.nestJudge) {
      run.nestJudge = last;
      if (last.where === 'view' && last.atNest) run.nest = { site: last.site, disturbed: nests.data?.()?.disturbed ?? 0, from: null };
    }
    if (!run.nest) return false;
    if ((nests.data?.()?.disturbed ?? 0) !== run.nest.disturbed) { run.nest = null; return false; }
    const S = (nests.sites ?? []).find((n) => n.id === run.nest.site), p = tw.player?.position;
    if (!S || !p) return false;
    const d = Math.hypot(S.nest.x - p.x, S.nest.z - p.z);
    if (run.nest.from === null) run.nest.from = d;   // as far as the viewing place is
    const gone = d > Math.max(S.R, run.nest.from) + TUNING.nestLeaveM;
    if (gone) run.nest = null;
    return gone;
  }),
  25: on('photo', ({ state }, run, photo) => {
    if (!photo?.key?.startsWith('bird:')) return false;
    const poses = state.g.birding?.ph?.[photo.key.slice('bird:'.length)];
    return Array.isArray(poses) && poses.length === TUNING.birdPoses && poses.every((stars) => stars > 0);
  }),
  26: on('bino-id', ({ state }, run, id, group) => group === TUNING.seabirdGroup && addTo(state, 'seabirds', id) >= TUNING.seabirds),
  27: on('photo', ({ state, tw }, run, photo) => {
    const key = photo?.key;
    if (typeof key !== 'string' || !key.startsWith('land:')) return false;
    const id = key.slice('land:'.length);
    const when = run.startled[id];
    if (Number.isFinite(when) && run.t - when < TUNING.calmSeconds) return false;
    if ((tw.landlife?.animals ?? []).some((a) => a?.A?.id === id && startled(a))) return false;
    return addTo(state, 'land', id) >= TUNING.landSpecies;
  }),
  28: on('photo', (_, run, photo) => photo?.key === 'humpback'),   // every humpback travels with her calf (encounters.js)
  29: on('bino-id', ({ state }, run, id, group, total) => Number.isSafeInteger(total) && total > 0 && addTo(state, 'birds', id) >= total),
  30: on('home-built', (_, run, id) => id === 'house'),
  31: on('harvest', ({ state }, run, crop, n, pantry, how) => how === 'own' && n > 0 && addTo(state, 'crops', crop) >= TUNING.crops),
  32: on('smoked', (_, run, fish, station) => !!fish && station === 'home'),
  33: on('settler-home', (_, run, ev) => {
    const size = TUNING.sizes.indexOf(ev?.size), want = TUNING.sizes.indexOf(ev?.want);
    return size >= 0 && size >= want && !!ev.feature && !!ev.work;
  }),
  34: on('change', ({ state }) => !!state.g.wild?.aq?.fish?.length),
  35: on('change', ({ state }) => state.g.wild?.res?.log?.some((entry) => entry?.o === 'released')),
  36: on('cooked', (_, run, dish) => RECIPE_BY[dish?.r]?.fish.length > 0),
  37: on('quay-sold', (_, run, fish, coins, now) => fish?.speciesId === TUNING.mullet && Number.isFinite(fish.iceUntil) && fish.iceUntil > now),
  38: on('cargo-sold', ({ state }, run, ev) => {
    const from = ev?.from?.[0];
    if (!(ev?.profit > 0) || !from || !ev.market || from === ev.market) return false;
    addTo(state, 'legs', `${from}>${ev.market}`);
    return listOf(state, 'legs').includes(`${ev.market}>${from}`);
  }),
  39: on('bartered', (_, run, fish) => !!fish),
  40: on('cooked-from', ({ state }, run, dish, used, extras) => (used ?? []).some(mineFish)
    && extrasOf(extras).some((id) => grown(state, 'own').includes(id))),
  41: sample((_, run) => !!run.rescued?.landed),
  42: sample((_, run) => !!run.rescued?.landed && TUNING.squallKinds.includes(run.rescued.wx)),
  43: on('rescue', (_, run, ev) => ev?.kind === 'ship' && !!ev.tow && !!ev.ref && run.towRef === ev.ref && run.towClean),
  44: on('roster', (_, run, kind, member) => kind === 'home' && member?.source === 'rescue' && member.home === 'house'),
  45: on('arrived', (_, run, ev) => !!ev?.route && run.coSailed),
  46: on('rescue', (_, run, ev) => !!ev?.ref && run.coRescue === ev.ref),
  47: on('cooked-from', ({ state, tw }, run, dish, used, extras) => {
    const mode = tw.net?.mode;
    if (mode !== 'host' && mode !== 'guest') return false;
    const ex = extrasOf(extras), fish = used ?? [];
    return (fish.some((f) => f?.from) && ex.some((id) => grown(state, 'own').includes(id)))
      || (fish.some(mineFish) && ex.some((id) => grown(state, 'shared').includes(id)));
  }),
  48: on('change', ({ state }) => Object.values(state.g.carvings ?? {}).some(Boolean)),
  49: on('change', ({ state }) => TUNING.stair.every((key) => !!state.g.found?.[key])),
  50: on('change', ({ state }) => {
    const islands = new Set(Object.keys(TUNING.siteIslands).filter((site) => SITES[site] && readSite(state, site)).map((site) => TUNING.siteIslands[site]));
    return islands.size >= 2;
  }),
  51: on('landfall', (_, run, ev) => ev?.from === TUNING.farHome && ev.to === TUNING.farCoral),
  52: on('landfall', (_, run, ev) => ev?.to === TUNING.farNorth),
  53: on('landfall', (_, run, ev) => Number.isFinite(ev?.km) && ev.km >= TUNING.longLegKm),   // a watch is always held by the vane or the course keeper (voyage.js), and legKm counts only watches
  54: on('landfall', (_, run, ev) => Number.isFinite(ev?.km) && ev.km >= TUNING.longLegKm && ev.stores === TUNING.storesOk),
  55: sample(({ state }) => {
    const chart = state.g.chart;
    return !!chart && typeof chart === 'object' && !!chart.regions && [TUNING.farCoral, TUNING.farNorth].every((id) => regionState(chart, id) === 'charted');
  }),
  56: sample(({ state, boat, tw }, run, dt) => {
    if (regionOf(tw) !== TUNING.farCoral || tierOfBoat(tw, tw.yard?.shown) !== TUNING.outrigger || !sailing(boat)) return false;
    return addMetres(state, 'outriggerM', boat, dt) >= TUNING.paddleM;
  }),
  57: sample(({ state, boat, tw }, run, dt) => {
    if (regionOf(tw) !== TUNING.farNorth || tierOfBoat(tw, tw.yard?.shown) !== TUNING.fjordboat || !tw.rowing?.out || boat?.anchored) return false;
    return addMetres(state, 'fjordRowM', boat, dt) >= TUNING.fjordRowM;
  }),
  58: sample(({ tw }, run) => {
    const m = tw.cold?.meter;
    if (!Number.isFinite(m)) return false;
    if (m >= TUNING.chillTo) run.chilled = true;
    return !!run.chilled && m <= TUNING.warmTo;
  }),
  59: sample(({ state, tw }, run, dt) => {
    const c = tw.cold;
    if (!c?.drysuit || c.temp == null || !inWater(tw) || !(dt > 0) || dt > 1) return false;
    const P = prog(state);
    P.suitS = (Number.isFinite(P.suitS) ? P.suitS : 0) + dt;
    return P.suitS >= TUNING.suitSeconds;
  }),
  60: on('landfall', (_, run, ev) => ev?.tier === TUNING.barque),
  61: on('shipsboat', ({ tw }, run, lowered) => {
    if (lowered) { run.davit = tierOfBoat(tw, tw.yard?.record) === TUNING.barque; return false; }
    const done = !!run.davit;
    run.davit = false;
    return done;
  }),
};

// Watchers run on every event, before the tests and whether or not their achievement is already unlocked: they keep
// what one event has to tell a test that runs on another (the run of a fish before it is landed, who held the helm).
const selfId = (tw) => tw.net?.selfPeer || 'self';
const helmBy = (tw) => tw.crew?.seats?.helm || selfId(tw);
const watchers = [
  sample((_, run, dt) => { run.t += Number.isFinite(dt) ? dt : 0; }),
  sample(({ state, boat }, run, dt) => {   // the Steam stat "nautical miles sailed" (achievements-steam.js): metres made good under sail, kept in the save
    if (!sailing(boat) || !(dt > 0) || dt > 1) return;
    const P = prog(state);
    P.sailedM = (Number.isFinite(P.sailedM) ? P.sailedM : 0) + Math.abs(boat.speed) * dt;
  }),
  on('fishing-note', (_, run, note) => {   // #16
    const ev = String(note ?? '');
    if (ev.startsWith('hooked:')) run.lastRun = 'hooked';
    else if (ev === 'surge' && run.lastRun === 'hooked') run.lastRun = 'ran';
    else if (ev === 'snap' || ev === 'cut' || ev === 'thrown' || ev.startsWith('released:')) run.lastRun = null;
  }),
  on('photo', ({ tw }, run, photo) => {   // #18: an animal (its key has no kind: in front) photographed under water
    if (diving(tw) && typeof photo?.key === 'string' && !photo.key.includes(':')) run.divePhoto = true;
  }),
  sample(({ tw }, run) => {   // #27: when each land species last took fright
    for (const a of tw.landlife?.animals ?? []) if (a?.A?.id && startled(a)) run.startled[a.A.id] = run.t;
  }),
  on('harvest', ({ state }, run, crop, n, pantry, how) => {   // #40 #47: what you grew, and what a friend grew for you
    if (pantry && n > 0) addTo(state, how === 'shared' ? 'gotGrown' : 'grown', pantry);
  }),
  on('rescue', (_, run, ev) => {   // #41 #42: everyone taken off, then ashore
    if (ev && typeof ev === 'object' && (ev.people | 0) > 0 && (ev.taken | 0) >= (ev.people | 0)) run.rescued = { wx: ev.wx || null, landed: false };
  }),
  sample(({ docking }, run) => {
    if (!run.rescued) return;
    if (run.rescued.landed) run.rescued = null;
    else if (docking?.moored) run.rescued.landed = true;
  }),
  sample(({ tw }, run) => {   // #43: the tow, and whether anything was hit on the way
    const inc = tw.people?.rescues?.incident, hit = tw.damage?.lastHit ?? null;
    if (!inc?.towing || !inc.ref) return;
    if (run.towRef !== inc.ref) { run.towRef = inc.ref; run.towHit = hit; run.towClean = true; }
    else if (hit !== run.towHit) run.towClean = false;
  }),
  sample(({ boat, tw }, run) => {   // #45: one at the helm and another on a sheet, on the host's boat
    if (tw.net?.mode !== 'host' || !sailing(boat)) return;
    const seats = tw.crew?.seats ?? {};
    const steer = seats.helm || (tw.player?.mode === 'helm' ? selfId(tw) : null);
    if (steer && TUNING.trimSeats.some((seat) => seats[seat] && seats[seat] !== steer)) run.coSail = true;
  }),
  on('arrived', (_, run) => { run.coSailed = !!run.coSail; run.coSail = false; }),
  on('rescue-aboard', ({ tw }, run, ev) => {   // #46: someone other than the one holding her alongside takes the person in
    if (tw.net?.mode === 'host' && ev?.ref && ev.by && ev.by !== helmBy(tw)) run.coRescue = ev.ref;
  }),
];

const categories = [
  'Sailing and boats', 'Fishing', 'Diving and the sea floor', 'Wildlife and birding',
  'Home and village', 'Trade and cooking', 'Rescues and people', 'Co-op', 'The Tavari story',
];

const definitions = [
  [1,"wind-across-the-beam","Wind across the beam","Hold at least 3 knots on a reach for 10 uninterrupted seconds.",0,false],
  [2,"across-the-wind","Across the wind","Tack through the wind and regain 2 knots on the new tack without stopping.",0,false],
  [3,"holding-ground","Holding ground","Drop anchor clear of the reef and kelp and hold there for 20 seconds.",0,false],
  [4,"easy-alongside","Easy alongside","Moor at Gullhaven when the dock is ready to take your lines.",0,false],
  [5,"a-fitting-start","A fitting start","Fit a part in a compatible boat slot.",0,false],
  [6,"a-varied-fleet","A varied fleet","Sail yourself between two islands in four kinds of boat: an open boat, a keelboat, a multihull and a big rig.",0,false],
  [7,"reef-before-rain","Reef before rain","Reef before the first gust of a squall and keep sailing until the squall passes.",0,true],
  [8,"time-on-paper","Time on paper","Win a sailing race on corrected time after another boat crosses the finish first.",0,false],
  [9,"first-fish-aboard","First fish aboard","Land your first fish on rod and line.",1,false],
  [10,"back-to-water","Back to water","Release a fish by hand and let it swim away.",1,false],
  [11,"clear-of-roots","Clear of roots","Throw a cast net in the Tangle Isles and haul it in clear of the mangrove roots.",1,false],
  [12,"every-pot-home","Every pot home","Haul in all three pots you set on one day.",1,false],
  [13,"a-clean-shot","A clean shot","Spear a food fish over open sand, away from the reef.",1,false],
  [14,"breadth-of-tackle","Breadth of tackle","Record a catch with each method: rod, net, pot and spear.",1,false],
  [15,"measured-and-released","Measured and released","Log a fish's length for Demelza at Gullhaven and let it go.",1,false],
  [16,"one-last-run","One last run","Land a fish on rod and line after it makes one last run at the boat, without breaking the line.",1,true],
  [17,"below-the-steps","Below the steps","Dive under Gullhaven's quay and come up beside it again.",2,false],
  [18,"back-with-breath","Back with breath","Photograph a sea animal under water and surface with at least half your breath left.",2,false],
  [19,"a-wrecks-outline","A wreck's outline","Photograph three different wrecks from outside their hulls.",2,false],
  [20,"sand-underfoot","Sand underfoot","Spend 20 seconds diving over a living reef without touching the coral.",2,false],
  [21,"clear-lift","Clear lift","Raise a salvage piece with a lift bag and take it in tow.",2,false],
  [22,"all-the-marks","All the marks","Complete a scored dive at every marked cliff-diving spot.",2,false],
  [23,"the-quay-pelican","The quay pelican","Take a photograph of a brown pelican that earns a research payment.",3,false],
  [24,"a-careful-visit","A careful visit","Photograph an occupied nest from its viewing place and leave without disturbing the bird.",3,false],
  [25,"four-clear-views","Four clear views","Record the perched, flight, feeding and nest poses for one bird that breeds in the islands.",3,false],
  [26,"wings-over-water","Wings over water","Identify ten different seabird species through binoculars or the spotting scope.",3,false],
  [27,"found-on-foot","Found on foot","Photograph five different land animal species while they are calm.",3,false],
  [28,"a-distant-blow","A distant blow","Photograph a humpback whale and the calf swimming beside her.",3,true],
  [29,"the-whole-list","The whole list","Identify all 64 bird species through binoculars or the spotting scope.",3,false],
  [30,"a-roof-ashore","A roof ashore","Finish building your first house on Driftwood Key.",4,false],
  [31,"picked-at-home","Picked at home","Harvest three different crops from your own garden.",4,false],
  [32,"smoke-over-breakfast","Smoke over breakfast","Smoke a fish in your own smokehouse on Driftwood Key.",4,false],
  [33,"room-to-settle","Room to settle","Welcome a settler who has a house in their preferred size, their requested feature and a place to work.",4,false],
  [34,"water-through-glass","Water through glass","Complete the Driftwood Key aquarium and add your first eligible aquarium fish.",4,false],
  [35,"back-to-the-shore","Back to the shore","Release an animal after it completes recovery in a care pen.",4,false],
  [36,"hot-off-the-grill","Hot off the grill","Cook a dish that uses fish and collect the finished meal.",5,false],
  [37,"fresh-at-the-quay","Fresh at the quay","Sell a striped mullet at Gullhaven's quay while it is still on ice.",5,false],
  [38,"paid-both-ways","Paid both ways","Make a profit on cargo both ways between the same two islands.",5,false],
  [39,"goods-for-goods","Goods for goods","Trade a fish for pantry goods at Gullhaven's quay.",5,false],
  [40,"the-table-is-laid","The table is laid","Cook a meal with a fish you caught and an ingredient you grew.",5,false],
  [41,"everyone-ashore","Everyone ashore","Take every person off a boat in distress and bring them into port.",6,false],
  [42,"through-the-squall","Through the squall","Finish a rescue that began in a squall or storm and bring everyone into port.",6,false],
  [43,"home-under-tow","Home under tow","Tow a disabled boat to port without hitting anything on the way.",6,false],
  [44,"a-place-here","A place here","Welcome a crew member you rescued into a finished home on Driftwood Key.",6,true],
  [45,"one-at-the-helm","One at the helm","Sail between two islands in co-op with one player steering and another trimming the sails.",7,false],
  [46,"hands-on-deck","Hands on deck","Finish a co-op rescue where one player holds the boat alongside and another takes the person aboard.",7,false],
  [47,"a-shared-supper","A shared supper","Cook a meal in co-op with a fish one player caught and produce another player grew.",7,true],
  [48,"marks-in-stone","Marks in stone","Record your first Tavari carving in the journal.",8,false],
  [49,"where-water-stood","Where water stood","Read the three stones of the Tide Stair and find its stone face cut with tide marks.",8,false],
  [50,"a-coast-remembered","A coast remembered","Read every stone at two Tavari sites on different islands.",8,false],
  [51,"a-far-shore","A far shore","Sail yourself from the home sea to the coral chain and make landfall.",0,false],
  [52,"the-cold-coast","The cold coast","Make landfall in the north after a voyage.",0,false],
  [53,"a-day-by-the-vane","A day by the vane","Sail a voyage leg of 10 km with the vane or course keeper steering.",0,false],
  [54,"stores-to-spare","Stores to spare","Make landfall after a long voyage with the water and food not yet low.",0,false],
  [55,"every-sea-charted","Every sea charted","Chart the coral chain and the north.",0,false],
  [56,"the-long-paddle","The long paddle","Sail the reef outrigger three kilometres in the coral chain.",0,false],
  [57,"oars-in-the-fjord","Oars in the fjord","Row the fjord boat two kilometres in the north.",0,false],
  [58,"warm-again","Warm again","Chill to nearly full in the north's water, then warm up at a stove or a fire without going under.",2,true],
  [59,"dry-for-a-morning","Dry for a morning","Spend ten minutes in the cold water of the north in a drysuit.",2,false],
  [60,"a-ship-of-four-masts","A ship of four masts","Make landfall at another region at the helm of the four-masted barque.",0,true],
  [61,"down-from-the-davits","Down from the davits","Lower the ship's boat from the barque's davits and hoist it aboard again.",0,false],
];

export const ACHIEVEMENTS = definitions.map(([number, id, name, description, category, hidden]) => ({
  number, id, name, description, category: categories[category], hidden,
  ...tests[number],
}));

function createToast() {
  if (typeof document === 'undefined') return { show() {}, clear() {} };
  const style = document.createElement('style');
  style.textContent = `
    .twach-toast{position:fixed;top:5rem;right:1rem;max-width:22rem;z-index:50;
      pointer-events:none;padding:.75rem 1rem;border-radius:.5rem;background:#11252d;color:#fff}
    .twach-toast b,.twach-toast span,.twach-item b{display:block}
    .twach-item{margin:.5rem 0}
    .twach-locked{color:#66717a}
  `;
  document.head.append(style);
  const toast = document.createElement('div');
  toast.className = 'twach-toast';
  toast.setAttribute('role', 'status');
  toast.hidden = true;
  document.body.append(toast);
  let timer;
  const clear = () => {
    clearTimeout(timer);
    toast.hidden = true;
    toast.replaceChildren();
  };
  return {
    show: (entry) => turns.take(() => put(entry), TUNING.toastMs, 'achievements'),
    clear() { turns.drop('achievements'); clear(); },
  };
  function put(entry) {
      clear();
      const name = document.createElement('b');
      const description = document.createElement('span');
      name.textContent = `Achievement: ${entry.name}`;   // (without the word the line under it reads as an order: "Fit a part in a compatible boat slot.")
      description.textContent = entry.description;
      toast.append(name, description);
      toast.hidden = false;
      timer = setTimeout(clear, TUNING.toastMs);
  }
}

const esc = (value) => String(value).replace(/[&<>]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));
const newRun = () => ({ t: 0, reach: 0, tack: 0, crossing: false, anchor: 0, coral: 0, startled: {} });

// get: where the other modules are (window.__tw in the game; a node test passes its own).
export function createAchievements({ state, journal, boat, docking, toast = createToast(), get = () => globalThis.__tw ?? {}, onUnlock = null }) {
  const context = { state, boat, docking, get tw() { try { return get() ?? {}; } catch { return {}; } } };
  const byEvent = new Map(), watchByEvent = new Map();
  const add = (map, key, item) => { if (!map.has(key)) map.set(key, []); map.get(key).push(item); };
  for (const entry of ACHIEVEMENTS) if (entry.event) add(byEvent, entry.event, entry);
  for (const w of watchers) add(watchByEvent, w.event, w.test);
  let run = newRun();
  const progress = () => state.g.achievements;
  const dayOf = (id) => {
    const day = progress()?.[id];
    return Number.isSafeInteger(day) && day > 0 ? day : null;
  };
  function check(event, ...args) {
    for (const watch of watchByEvent.get(event) ?? []) {
      try { watch(context, run, ...args); } catch (e) { /* a watcher never stops the game */ }
    }
    let changed = false;
    for (const entry of byEvent.get(event) ?? []) {
      let got = false;
      if (!dayOf(entry.id)) { try { got = !!entry.test(context, run, ...args); } catch (e) { got = false; } }
      if (!got) continue;
      const record = progress();
      if (!record || typeof record !== 'object' || Array.isArray(record)) state.g.achievements = {};
      state.g.achievements[entry.id] = state.g.day;
      toast.show(entry);
      if (onUnlock) { try { onUnlock(entry); } catch (e) { /* the Steam link never stops the game */ } }
      changed = true;
    }
    if (changed) state.save();
  }
  for (const event of new Set([...byEvent.keys(), ...watchByEvent.keys()])) {
    if (event !== 'sample') state.on(event, (...args) => check(event, ...args));
  }
  state.on('load', () => {
    run = newRun();
    if (state.g && (!state.g.achProg || typeof state.g.achProg !== 'object' || Array.isArray(state.g.achProg))) state.g.achProg = {};
    toast.clear();
  });

  journal?.addPage({
    id: 'achievements',
    label: 'Achievements',
    count: () => [ACHIEVEMENTS.filter((entry) => dayOf(entry.id)).length, ACHIEVEMENTS.length],
    html: () => categories.map((category) => {
      const items = ACHIEVEMENTS.filter((entry) => entry.category === category).map((entry) => {
        const day = dayOf(entry.id);
        const locked = !day && entry.hidden;
        const title = locked ? 'Hidden achievement' : entry.name;
        const body = locked ? '' : esc(entry.description);
        return `<li class="twach-item${day ? '' : ' twach-locked'}"><b>${esc(title)}</b>${body}${day ? ` <span>Unlocked on day ${day}.</span>` : ''}</li>`;
      });
      return `<section><h3>${esc(category)}</h3><ul>${items.join('')}</ul></section>`;
    }).join(''),
  });

  return { update: (dt) => { if (!state.paused) check('sample', dt); }, dayOf };
}
