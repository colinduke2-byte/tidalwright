// Tidewright rarity (Phase 4, agent C): who is out, how often, and the legends.
//
//   spawnWeight(sp, ctx) -> 0..1   chance that a group of species sp shows up when sealife places it near the player.
//                                  ctx = { zone, depth, hour, weather, storm, moon, x, z, place, baitBall }
//   biteWeight(sp, ctx)  -> 0..    multiplier on the rod bite table (fishing.js) for the same rules.
//   tierOf(sp), timeFit(sp, hour), restsAtNight(sp), moonPhase(day, time01), placeAt(x, z)
//   LEGENDS, legendEntries(data)   the legendary fish as species data entries `like` a base species (sealife adds them).
//   createRarity({ state, weather, life, schools }) -> { update(dt), ctx(x, z, depth), status(), force(id | null),
//                                                       override(fields | null), legends }
//
// Tiers. A species' tier is sp.rarity (species data, agent A) or a fallback below. Common fish are always there;
// uncommon ones turn up often; rare ones about once every hour or two of play in their zone (the weight is shared by
// all rare species of a zone, so adding species does not make rare sightings more frequent); legendary fish only
// appear when their own conditions hold (a place, an hour, the weather, the moon) and are toasted once when first seen.
// Time of day: sp.time 'day' | 'night' | 'dusk' | 'any' (default 'any'). Day reef fish do not leave at night, they
// sleep on the reef (sealife slows them and keeps them near the bottom); deep fish rise toward the surface at night.
// Pure module: no three.js, safe to import from node (tests/school/rarity-sim.mjs).
import { zoneAt, isHome, home as homeRegion } from './region.js';   // Phase 11 (2.5): the current region's zones (the atlas itself at home)

export const TIER_NAMES = ['common', 'uncommon', 'rare', 'legendary'];
// Spawn chance per placement. RARE is per zone and split among that zone's rare species (see rareShare).
export const TIER_W = { common: 1, uncommon: 0.45, rare: 0.035, legendary: 0 };
// Bite multipliers (gentler than spawning: the rod tables were tuned before tiers existed).
export const BITE_W = { common: 1, uncommon: 0.6, rare: 0.18, legendary: 0 };
// Fallback tiers while species data has no `rarity` field.
const DEFAULT_TIER = { giantsquid: 'rare', whaleshark: 'rare', humpback: 'uncommon', marlin: 'uncommon', swordfish: 'uncommon',
  sailfish: 'uncommon', manta: 'uncommon', goliath: 'uncommon', permit: 'uncommon', seal: 'uncommon' };
export const MOON_DAYS = 8;   // a full lunar cycle in game days (one game day is 20 minutes of play)

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ramp = (a, b, x) => clamp((x - a) / (b - a), 0, 1);

// ---------------------------------------------------------------- places (for legend conditions)
// (the home sea's: these places answer only at home)
const WZ = homeRegion().atlas.zones.find((z) => z.kind === 'wreck') ?? { x: 3100, z: -3200 };
const WB = homeRegion().atlas.islands.find((i) => i.id === 'whalebone') ?? { x: 700, z: 5700 };
// Named places a legend can be tied to. The galleon matches zones.js WRECKS (sealife syncs it from SITES.wreck).
export const PLACES = [
  { id: 'galleon', x: WZ.x + 150, z: WZ.z - 40, r: 140 },
  { id: 'whalebone', x: WB.x, z: WB.z, r: 2600 },
];
export function placeAt(x, z) {
  if (!isHome()) return null;   // Phase 11 (2.5): the legends' places are the home sea's
  for (const P of PLACES) { const dx = x - P.x, dz = z - P.z; if (dx * dx + dz * dz < P.r * P.r) return P.id; }
  return null;
}
export function setPlace(id, x, z) { const P = PLACES.find((p) => p.id === id); if (P && Number.isFinite(x + z)) { P.x = x; P.z = z; } }

// ---------------------------------------------------------------- time of day and moon
/** 1 in full day (07:30 to 17:00), 0 at night (21:00 to 04:00), ramps through dawn and dusk. */
export function dayness(h) { h = ((h % 24) + 24) % 24; return h < 12 ? ramp(4, 7.5, h) : 1 - ramp(17, 21, h); }
/** 1 at dawn (about 06:00) and dusk (about 19:00), fading over an hour and a half either side. */
export function duskness(h) { h = ((h % 24) + 24) % 24; return Math.max(0, 1 - Math.abs(h - 6) / 1.6, 1 - Math.abs(h - 19) / 1.8); }
export function timeOf(sp) { return sp.time ?? 'any'; }
/** Day reef fish sleep on the reef at night instead of leaving (parrotfish in their mucus bubble, wrasses in the sand). */
export function restsAtNight(sp) {
  if (timeOf(sp) !== 'day') return false;
  const B = sp.beh ?? {}, zs = sp.zones ?? [];
  return B.kind === 'reef' || (sp.length < 1.2 && zs.length > 0 && zs.every((z) => z === 'reef' || z === 'kelp' || z === 'wreck' || z === 'flats'));
}
/** Deep fish that come up toward the surface at night (swordfish, squid, lanternfish...). */
export function risesAtNight(sp) {
  if (sp.rise != null) return !!sp.rise;
  const zs = sp.zones ?? [];
  return zs.includes('deep') && (sp.depth?.[1] ?? 0) < -18 && sp.family !== 'cetacean';
}
/** How much this species is out at this hour, 0..1. */
export function timeFit(sp, hour) {
  const d = dayness(hour), n = 1 - d, k = duskness(hour);
  switch (timeOf(sp)) {
    case 'day': return restsAtNight(sp) ? 1 : 0.08 + 0.92 * d;
    case 'night': return 0.03 + 0.97 * n;
    case 'dusk': return Math.max(k, 0.5 * n, 0.2);
    default: return 1;
  }
}
/** Moon phase 0..1 (0 new, 0.5 full) from the game day and the fraction of the day (state.g.moon wins when set). */
export function moonPhase(day, time01 = 0) { const p = ((day - 1 + time01) / MOON_DAYS) % 1; return p < 0 ? p + 1 : p; }
export const isFullMoon = (moon) => Math.abs(moon - 0.5) < 0.07;
const isNight = (h) => dayness(h) < 0.25;

// ---------------------------------------------------------------- legends
// Each legend is a species data entry (species/README.md format) made `like` a base species: same body plan, swim and
// catch, with its own id, name, size, colours, behaviour and facts. base: first id found in the data wins.
// when(ctx) says when it can be out; chance is its spawn weight then.
export const LEGENDS = [
  { id: 'brassjaw', base: ['goliath'], name: 'Old Brassjaw', size: 2.9, chance: 0.7,
    where: 'In the galleon of the wreck field, after dark.',
    when: (c) => c.place === 'galleon' && (c.hour >= 18 || c.hour < 6),
    data: { beh: { groups: 1, count: 1, site: 'wreck', siteId: 'galleon', leash: 22, near: [16, 30] },
      body: { color: { dorsal: '#5e4a22', flank: '#9c8040', belly: '#d8c690', fin: '#6a5426' } } },
    facts: ['A goliath grouper older than the galleon\'s last captain would be. Divers swear it lives in the hold.',
      'It comes out of the wreck only after sunset, and its jaw shines like an old brass bell.'] },
  { id: 'palerider', base: ['marlin'], name: 'The Pale Rider', size: 3.9, chance: 0.6,
    where: 'Near Whalebone, in a storm.',
    when: (c) => c.place === 'whalebone' && (c.weather === 'storm' || c.storm > 0.55) && (c.zone === 'deep' || c.zone === 'open'),
    data: { beh: { groups: 1, count: 1 },
      body: { color: { dorsal: '#c9d3da', flank: '#e9eef1', belly: '#ffffff', fin: '#b9c6cf', bars: { s: [0.22, 0.82], n: 13, w: 0.22, h: [-0.25, 0.55], col: '#ffffff' } } } },
    facts: ['A ghost-white blue marlin that shows itself only when storms roll over Whalebone.',
      'Whalers called it the Pale Rider. They said it rides the biggest waves.'] },
  { id: 'moonfish', base: ['opah', 'moonfish-opah', 'permit'], name: 'The Moonfish', size: 1.7, chance: 0.6,
    where: 'In the trench, at night under a full moon.',
    when: (c) => c.zone === 'deep' && isFullMoon(c.moon) && isNight(c.hour),
    data: { zones: ['deep'], depth: [4, 20], school: null, behaviour: 'cruise', beh: { groups: 1, count: 1, minWater: 20 },
      body: { color: { dorsal: '#6e3a6e', flank: '#d07088', belly: '#ecc0c6', fin: '#d42c2c', line: [-0.35, 0.3, 0.15],
        spots: { cell: 0.05, r: 0.5, h: [-0.6, 1.0], s: [0.05, 0.95], col: '#f6f0e4', jitter: 0.35 } } } },
    facts: ['A round silver-pink fish as big as a cartwheel, with crimson fins.',
      'It rises from the trench only on full-moon nights, when its flanks glow like the moon itself.'] },
  { id: 'oldthunder', base: ['tuna'], name: 'Old Thunder', size: 3.7, chance: 0.8,
    where: 'Hunting a bait ball at dawn, in open water.',
    when: (c) => !!c.baitBall && c.hour >= 4.5 && c.hour < 8.5,
    data: { zones: ['open', 'deep'], school: null, behaviour: 'cruise',
      beh: { kind: 'cruise', groups: 1, count: 1, pull: 0.4, agility: 1.0, near: [18, 34], turn: 0.6, minWater: 8, site: 'baitball', leash: 30 },
      body: { color: { dorsal: '#071534', flank: '#5b6f8a', belly: '#e6ecf0' } } },
    facts: ['A giant bluefin tuna, older and heavier than any boat in Driftwood Key would like to tow.',
      'At dawn it charges through the bait balls of the open sea. Fishermen hear it before they see it.'] },
  { id: 'kelpking', base: ['sheephead'], name: 'The Kelp King', size: 1.5, chance: 0.6,
    where: 'In the kelp forest, on a foggy day.',
    when: (c) => c.zone === 'kelp' && (c.weather === 'fog' || c.fog > 0.45),
    data: { beh: { groups: 1, count: 1 }, body: { color: { dorsal: '#141418', flank: '#e04a1c', belly: '#f2e6d0', fin: '#16161a' } } },
    facts: ['The biggest sheephead anyone has seen, with a crown-shaped forehead.',
      'It patrols the kelp only when fog lies on the water and the forest goes quiet.'] },
];
export const LEGEND_BY_ID = Object.fromEntries(LEGENDS.map((L) => [L.id, L]));

/** Species data entries for the legends (resolve them with fishrig resolveAll). Skips legends the data already has
 *  and legends whose base species is missing. */
export function legendEntries(data) {
  const out = [];
  for (const L of LEGENDS) {
    if (data.some((e) => e.id === L.id)) continue;
    const base = L.base.find((id) => data.some((e) => e.id === id));
    if (!base) continue;
    out.push({ id: L.id, like: base, name: L.name, rarity: 'legendary', time: 'any', size: [L.size * 0.98, L.size * 1.02],
      facts: L.facts, where: L.where, legend: true, ...L.data });
  }
  return out;
}

// ---------------------------------------------------------------- weights
let forced = null;                     // a species id (or tier name) forced to show up: tests and debugging
export function setForced(v) { forced = v || null; }
const rareCount = {};                  // zone kind -> number of rare species living there (indexSpecies)
export function indexSpecies(list) {
  for (const k in rareCount) delete rareCount[k];
  for (const sp of list) if (tierOf(sp) === 'rare') for (const z of sp.zones ?? []) rareCount[z] = (rareCount[z] ?? 0) + (sp.beh?.groups ?? 1);
}
export function tierOf(sp) {
  if (sp.rarity && TIER_W[sp.rarity] != null) return sp.rarity;
  if (sp.legend) return 'legendary';
  if (DEFAULT_TIER[sp.id]) return DEFAULT_TIER[sp.id];
  return sp.beh?.rare != null ? 'rare' : 'common';
}
/** Rare weight for one group of a rare species in this zone: the zone's rare budget split among its rare groups. */
export function rareShare(zone) { return TIER_W.rare / Math.max(1, rareCount[zone] ?? 1); }

export function spawnWeight(sp, ctx) {
  if (forced && (forced === sp.id || forced === tierOf(sp))) return 1;
  const tier = tierOf(sp);
  if (tier === 'legendary') {
    const L = LEGEND_BY_ID[sp.id];
    if (!L) return 0.002 * timeFit(sp, ctx.hour ?? 12);   // a legend from species data with no story attached
    return L.when(ctx) ? L.chance : 0;
  }
  const w = tier === 'rare' ? rareShare(ctx.zone) : TIER_W[tier];
  return w * timeFit(sp, ctx.hour ?? 12) * (SPAWN_HOOKS.mul ? SPAWN_HOOKS.mul(sp, ctx) : 1);
}
// events.js (agent W): fishing events scale spawn weights near the player (a tuna run, a red tide). mul(sp, ctx) -> factor.
export const SPAWN_HOOKS = { mul: null };
export function biteWeight(sp, ctx) {
  if (forced && (forced === sp.id || forced === tierOf(sp))) return 40;
  const tier = tierOf(sp);
  if (tier === 'legendary') { const L = LEGEND_BY_ID[sp.id]; return L && L.when(ctx) ? 0.5 : 0; }
  const f = timeFit(sp, ctx.hour ?? 12);
  let w = BITE_W[tier] * (restsAtNight(sp) && dayness(ctx.hour ?? 12) < 0.25 ? 0.4 : f);
  const B = ctx.baitBall;   // predators feeding on a bait ball take almost anything
  if (B && PREDATORS.has(sp.id) && Math.hypot(B.x - ctx.x, B.z - ctx.z) < 70) w *= 2.5;
  return w;
}
export const PREDATORS = new Set(['tuna', 'mahi', 'sailfish', 'marlin', 'amberjack', 'snapper', 'swordfish', 'oldthunder', 'bonito', 'kingfish', 'wahoo', 'barracuda']);

// ---------------------------------------------------------------- runtime: context, sightings, toasts
/**
 * state: game state (hour, day, found, events); weather: weather.js (state.kind, storm, fog); life: sealife (fishNear);
 * schools: schools.js (baitBallNear). All optional. Call update(dt) every frame with the player (or boat) position.
 */
export function createRarity({ state = null, weather = null, life = null, schools = null, player = null } = {}) {
  const ctx = { zone: 'open', depth: 30, hour: 12, weather: 'calm', storm: 0, fog: 0, moon: 0, x: 0, z: 0, place: null, baitBall: null };
  let over = null;
  const stats = { attempts: { common: 0, uncommon: 0, rare: 0, legendary: 0 }, spawns: { common: 0, uncommon: 0, rare: 0, legendary: 0 }, seen: { common: 0, uncommon: 0, rare: 0, legendary: 0 },
    bySpecies: {}, firstSeen: [] };
  const seenNow = new Set();   // species ids sighted this session (stats only)
  const fill = (x, z, depth) => {
    ctx.x = x; ctx.z = z; ctx.zone = zoneAt(x, z).kind; ctx.depth = depth ?? ctx.depth;
    ctx.hour = state ? state.hour() : 12;
    const g = state?.g;
    ctx.moon = g && Number.isFinite(g.moon) ? g.moon : moonPhase(g?.day ?? 1, g ? g.time / 1200 : 0);
    const W = weather?.state; ctx.weather = W?.kind ?? 'calm'; ctx.storm = W?.storm ?? 0; ctx.fog = W?.fog ?? 0;
    ctx.place = placeAt(x, z);
    ctx.baitBall = schools && schools.baitBallNear ? schools.baitBallNear(x, z, 260) : null;
    if (over) Object.assign(ctx, over);
    return ctx;
  };
  const known = (id) => !!(state && state.g.found && state.g.found['legend:' + id]);
  let lookT = 0;
  const api = {
    ctx: fill, stats, legends: LEGENDS,
    /** Called by sealife when a group is placed (shown = it got into the water). */
    onPlace(sp, shown) {
      const t = tierOf(sp); stats.attempts[t]++;
      if (!shown) return;
      stats.spawns[t]++;
      stats.bySpecies[sp.id] = (stats.bySpecies[sp.id] ?? 0) + 1;
    },
    force(v) { setForced(v); },
    /** Override context fields for tests ({ hour, moon, weather, place, zone ... }); null clears. */
    override(o) { over = o ? { ...o } : null; },
    status() {
      const c = { ...ctx, baitBall: ctx.baitBall ? { x: Math.round(ctx.baitBall.x), z: Math.round(ctx.baitBall.z) } : null };
      return { ctx: c, forced, stats: JSON.parse(JSON.stringify(stats)),
        legends: LEGENDS.map((L) => ({ id: L.id, name: L.name, where: L.where, now: !!L.when(ctx), seen: known(L.id) })) };
    },
    /** Legend sightings: a diver within ~18 m with the fish in front, or the fish near the surface close to the boat. */
    update(dt, pos) {
      if (!pos) return;
      fill(pos.x, pos.z, ctx.depth);
      if ((lookT -= dt) > 0 || !life || !life.fishNear) return;
      lookT = 0.5;
      const under = pos.y < -0.8;
      const hits = life.fishNear(pos.x, under ? pos.y : -2, pos.z, under ? 20 : 26);
      for (let i = 0; i < hits.length && i < 30; i++) {
        const sp = hits[i].species;
        if (!seenNow.has(sp.id)) { seenNow.add(sp.id); stats.seen[tierOf(sp)]++; }
        if (tierOf(sp) !== 'legendary' || known(sp.id)) continue;
        if (!under && hits[i].y < -4) continue;
        if (state) {
          state.g.found = state.g.found || {}; state.g.found['legend:' + sp.id] = state.g.day;
          stats.firstSeen.push(sp.id);
          state.emit('sighting', sp.id);
          state.emit('message', `A legend: ${sp.name}. ${LEGEND_BY_ID[sp.id]?.facts?.[0] ?? ''}`.trim());
          state.emit('legend', sp.id);
          state.emit('change');
        }
      }
    },
  };
  return api;
}
