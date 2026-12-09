// Tidewright seasons: the pure rules (Phase 8, agent seasons). No three.js, no DOM: node tests import this file directly.
// seasons.js is the runtime (hooks, visuals, festivals, messages) and reads everything from here.
//
// The calendar. A game year has twelve months of YEAR.daysPerMonth game days each (36 game days, about 12 hours of play),
// grouped into the four seasons of docs/drafts/phase8-seasons.md: the dry months (January to March), the first rains (April
// to July), the storm months (August to October) and the cooler weeks (November and December). A new game starts in early
// December, as the star sky does (stars.js: game day 1 is 4 December). The calendar day of game day d is
//   c = (d - 1) + off + START_C      month = floor(c / daysPerMonth) mod 12, year = floor(c / yearDays)
// where off is the save's own offset (state.g.seasons.off): 0 for a new game. A save from before the seasons gets the
// offset that makes its current day the first of January, the start of a fresh, fair-weather year (oldSaveOffset).
//
// Everything is a pure function of (day, hour, off), so the same save always has the same year and every co-op player
// sees the host's year (the host publishes its offset; guests already follow the host's day).
//
// Numbers live in the tables at the top (one place for the economy and the lead to tune them).

// ───────────────────────────── Numbers (one table each) ─────────────────────────────
export const YEAR = {
  daysPerMonth: 3,          // game days in a month (one game day is 20 minutes of play)
  firstMonth: 11,           // a new game starts in December (index 11), matching the star sky's calendar
  oldSaveMonth: 0,          // a save from before the seasons starts on the first day of this month (January)
};
export const DPM = YEAR.daysPerMonth, YEAR_DAYS = 12 * DPM, START_C = YEAR.firstMonth * DPM;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Water temperature at the middle of each month, °C (the draft: dry 26–27, first rains 27–29, storm months 28–30, cooler weeks 27–28).
export const WATER_C = [26.4, 26.2, 26.6, 27.2, 27.9, 28.4, 28.7, 29.1, 29.5, 29.0, 28.2, 27.4];
export const HOT_YEAR = { extra: 0.9, months: [7, 8, 9] };   // a hot year on the reef: this much warmer late in the storm months
export const YEAR_EVENT_P = { sargassum: 0.35, hotReef: 0.3 }; // chance of each year event, rolled once per game year

// The four seasons. weather: how hard the drifting fronts bite (times sigma in weather.js); balls: bait balls (schools.js).
export const SEASONS = [
  { id: 'dry', name: 'The dry months', span: 'January to March', months: [0, 1, 2], weather: 0.85, balls: 1.25,
    conditions: 'Brisk easterly trades, fewer showers and short seas on windward crossings. Northern swells sometimes reach exposed shores. Water about 26–27 °C.',
    tips: {
      sailor: ['Plan for spray on windward legs.', 'Reef early in the steadier trades.', 'Check north-facing landings for swell even when Gullhaven is calm.'],
      fisher: ['Watch for flyingfish offshore.', 'Follow feeding terns to schools of small fish.', 'Leave winter spawning gatherings of Nassau grouper undisturbed.'],
      diver: ['Look for clearer water after dry spells.', 'Choose the lee when the outer reef is rough.', 'Check surge before entering a wreck opening.'],
      birder: ['Count wintering shorebirds on the cays.', 'Watch frigatebird displays across the lagoon.', 'Look for boobies feeding along windward tide lines.'] } },
  { id: 'rains', name: 'The first rains', span: 'April to July', months: [3, 4, 5, 6], weather: 1.05, balls: 1.1,
    conditions: 'The trades continue between hot lulls and sudden showers. Nearshore chop rises with squalls. Water about 27–29 °C.',
    tips: {
      sailor: ['Cast off early for cooler deck work.', 'Shorten sail before a rain line reaches you.', 'Watch for branches flushed from the Tangle Isles.'],
      fisher: ['Look for tarpon rolling at channel mouths.', 'Work the clean edge of runoff for snook.', 'Check offshore weed lines for mahi-mahi.'],
      diver: ['Look for clearer water beyond river and mangrove outflows.', 'Check the surface before coming up under drifting weed.', 'Watch for turtle tracks on the walk back from a morning dive.'],
      birder: ['Watch terns carrying fish towards the Lantern Cays.', 'Look for hummingbirds at flowering forest edges.', 'Revisit feeding pools after rain raises the water.'] } },
  { id: 'storm', name: 'The storm months', span: 'August to October', months: [7, 8, 9], weather: 1.35, balls: 0.8,
    conditions: 'The trades can fall light between rain bands, then freshen or shift sharply. Heavy rain and long swell can arrive separately. Water about 28–30 °C.',
    tips: {
      sailor: ['Choose a sheltered berth before swell reaches the harbour mouth.', 'Allow extra time for crossings.', 'Sound familiar channels again after a storm shifts the sand.'],
      fisher: ['Fish sheltered water during settled spells.', 'Look for fish along the clearer edge of a runoff plume.', 'Expect weed to foul a trolled line more often in a heavy sargassum year.'],
      diver: ['Watch for coral spawning on settled nights.', 'Revisit shallow coral heads for signs of heat stress.', 'Expect poor visibility near channels after heavy rain.'],
      birder: ['Look for newly arrived turnstones and sandpipers.', 'Count birds on different bars after storms move the sand.', 'Watch from the harbour for seabirds driven close to shore.'] } },
  { id: 'cool', name: 'The cooler weeks', span: 'November to December', months: [10, 11], weather: 1.0, balls: 1.15,
    conditions: 'The trades freshen again. Showers still pass through, especially in November. Longer north swells return to exposed shores. Water cools towards 27–28 °C.',
    tips: {
      sailor: ['Allow for more chop across open channels.', 'Use the lee berth when north swell reaches the quay.', 'Keep a dry coat within reach on longer runs.'],
      fisher: ['Watch for the first flyingfish schools offshore.', 'Try a weighted jig when surface chop hides bait.', 'Fish the edges of wind-sheltered bays when the outer grounds are rough.'],
      diver: ['Give sheltered reefs time to clear after rain.', 'Check whether bleached corals regain colour as the water cools.', 'Use the lee when swell stirs sand off exposed beaches.'],
      birder: ['Look for winter shorebirds settling into regular roosts.', 'Watch ospreys fishing over sheltered water.', 'Listen for early frigatebird displays at Palm Ring.'] } },
];
export const SEASON_BY_ID = Object.fromEntries(SEASONS.map((S) => [S.id, S]));
const SEASON_OF_MONTH = []; for (const S of SEASONS) for (const m of S.months) SEASON_OF_MONTH[m] = S;
export const ROLE_NAMES = { sailor: 'Sailor', fisher: 'Fisher', diver: 'Diver', birder: 'Birder' };

// Fishing events of events.js, weighted by season (times the event pool weight; 1 = unchanged).
export const EVENT_SEASON = {
  tarpon:     { dry: 0.3, rains: 2.4, storm: 0.8, cool: 0.6 },
  mahilog:    { dry: 0.7, rains: 2.2, storm: 1.0, cool: 0.7 },
  tunarun:    { dry: 1.2, rains: 1.0, storm: 0.8, cool: 1.2 },
  sardinerun: { dry: 1.3, rains: 1.0, storm: 0.7, cool: 1.2 },
  redtide:    { dry: 0.6, rains: 1.2, storm: 1.6, cool: 0.8 },
  jellybloom: { dry: 0.8, rains: 1.3, storm: 1.1, cool: 0.9 },
};

// Fish that follow the season (spawn and bite weights; `in` inside the months, `out` outside). `near`: only within r m of (x, z).
export const FISH_SEASON = {
  flyingfish:    { months: [10, 11, 0, 1, 2, 3, 4, 5], in: 2.2, out: 0.25 },
  mahi:          { months: [3, 4, 5, 6], in: 2.0, out: 0.75 },
  tarpon:        { months: [3, 4, 5, 6], in: 1.8, out: 0.7 },
  snook:         { months: [3, 4, 5, 6], in: 1.6, out: 0.8 },
  nassaugrouper: { months: [0, 1, 2], in: 3.0, out: 1, near: { x: 2210, z: -1530, r: 700 } },
};
// Fish that follow the water temperature, by group: factor = 1 + k * (temp - pivot), clamped to [lo, hi].
// Cool-water kelp fish do better as the water cools; the big warm-water pelagics as it warms.
export const TEMP_FIT = [
  { re: /calicobass|sheephead|rockfish|lingcod|cabezon|greenling|europeanbass|pollack|atlanticcod|halibut|opaleye/, pivot: 27.6, k: -0.3, lo: 0.65, hi: 1.35 },
  { re: /tuna|yellowfin|skipjack|albacore|bigeye|blackfin|bonito|marlin|sailfish|swordfish|spearfish|wahoo/, pivot: 27.6, k: 0.18, lo: 0.75, hi: 1.3 },
];

// Migrations and runs (the draft, section 2). months: when; at: where (centre and radius, m); kind says who shows it.
//   encounter: an encounters.js kind is weighted (whale, nesting); spawn: a species is weighted (FISH_SEASON); visual: drawn
//   here (coral spawn, land crabs, sargassum mats, turtle tracks); event: an events.js fishing event is weighted; note: the
//   journal and the rumours only (birds and the hot reef, which other modules draw).
export const RUNS = [
  { id: 'humpbacks', name: 'Humpbacks on the winter banks', months: [0, 1, 2], at: [{ x: 700, z: 6700, r: 2600 }], kind: 'encounter', enc: 'whale', place: 'the offshore banks beyond Whalebone',
    seen: 'An adult surfaces at long intervals, a much smaller calf breathing close beside her.', fact: 'North Atlantic humpbacks migrate to warm Caribbean waters to breed and calve.' },
  { id: 'turtles', name: 'Turtle tracks', months: [3, 4, 5, 6, 7, 8, 9], at: [{ x: 1900, z: -1300, r: 520, isle: 'atoll' }, { x: 4300, z: -300, r: 460, isle: 'cays' }], kind: 'visual', enc: 'nesting', place: 'the quiet beaches at Palm Ring and the Lantern Cays',
    seen: 'Fresh tracks across the sand at dawn; hatchlings from earlier nests sometimes emerge after dark.', fact: 'Hawksbills return to sandy beaches to lay; hatchlings often emerge at night after several weeks.' },
  { id: 'grouper', name: 'Grouper at the winter moon', months: [0, 1, 2], at: [{ x: 2210, z: -1530, r: 700 }], kind: 'event', moon: true, place: 'the reef drop beyond Palm Ring',
    seen: 'Nassau groupers gather over the same drop where only a few usually hold.', fact: 'They gather to spawn at traditional reef sites around winter full moons.' },
  { id: 'tarpon', name: 'Tarpon at the channel mouth', months: [3, 4, 5, 6], at: [{ x: 2000, z: 2150, r: 900 }], kind: 'event', place: 'the outer channels of the Tangle Isles',
    seen: 'Silver backs roll in the current; small fish scatter along the clear edge of the outflow.', fact: 'Tarpon use coastal channels and estuaries and can gulp air at the surface.' },
  { id: 'mahi', name: 'Mahi-mahi under the weed', months: [3, 4, 5, 6], at: [{ x: 1400, z: 5200, r: 2200 }, { x: 3200, z: 1100, r: 600 }], kind: 'spawn', place: 'the weed lines beyond Whalebone',
    seen: 'Small fish hold in the weed\'s shade until a green-backed mahi-mahi rushes through.', fact: 'Mahi-mahi gather around floating weed and debris to hunt the fish sheltering there.' },
  { id: 'flyingfish', name: 'Flyingfish offshore', months: [10, 11, 0, 1, 2, 3, 4, 5], at: [{ x: 700, z: 5000, r: 3000 }, { x: 4300, z: -300, r: 2200 }], kind: 'spawn', place: 'the open water off Whalebone and the Lantern Cays',
    seen: 'A group breaks the surface ahead of the bow and glides over the next swell.', fact: 'The main season off Barbados runs from December into June.' },
  { id: 'coralspawn', name: 'Coral spawn after moonrise', months: [7, 8, 9], at: [{ x: 1900, z: -1300, r: 700 }], kind: 'visual', afterFull: true, place: 'Palm Ring, on a settled night after the full moon',
    seen: 'Pale bundles rise from several colonies and collect in thin streaks at the surface.', fact: 'Many Caribbean corals spawn on particular nights after a full moon; timing varies by species and reef.' },
  { id: 'landcrabs', name: 'Land crabs on the path', months: [3, 4, 5, 6], at: [{ x: -2700, z: 1500, r: 640, isle: 'volcano' }], kind: 'visual', damp: true, place: 'Emberpeak\'s lower shore, on damp evenings',
    seen: 'Crabs cross the path towards the sea; egg-carrying females gather above the wash.', fact: 'Female black land crabs carry eggs to the shore and release the larvae into seawater.' },
  { id: 'shorebirds', name: 'Shorebirds on the new bars', months: [7, 8, 9], at: [{ x: 4300, z: -300, r: 700 }, { x: 2300, z: 2500, r: 700 }], kind: 'note', place: 'the exposed flats in the Lantern Cays and the Tangle Isles',
    seen: 'Turnstones work the wrack; small groups of sanderlings follow the retreating waves.', fact: 'Southbound shorebirds reach Caribbean stopovers from late summer.' },
  { id: 'frigatebirds', name: 'Frigatebirds in the mangroves', months: [10, 11, 0, 1, 2], at: [{ x: 1900, z: -1300, r: 500 }], kind: 'note', place: 'the lagoon at Palm Ring',
    seen: 'Males sit above the branches with red pouches inflated.', fact: 'A male magnificent frigatebird inflates his red throat pouch in courtship.' },
  { id: 'sargassum', name: 'A heavy sargassum year', months: [3, 4, 5, 6, 7, 8, 9], at: [{ x: 1300, z: 5600, r: 1500 }, { x: 5000, z: -300, r: 1100 }], kind: 'visual', year: 'sargassum', place: 'windward Whalebone and the outer Lantern Cays',
    seen: 'Ribbons give way to broad mats; brown wrack piles on exposed beaches.', fact: 'Sargassum shelters life offshore; how much washes ashore varies with winds, currents and bloom size.' },
  { id: 'hotreef', name: 'A hot year on the reef', months: [8, 9], at: [{ x: 1900, z: -1300, r: 700 }, { x: 0, z: 0, r: 420 }], kind: 'note', year: 'hotReef', place: 'the shallow heads at Palm Ring and Driftwood Key',
    seen: 'Corals pale after weeks of warm water, neighbours changing at different rates.', fact: 'Prolonged heat makes corals lose their algae and bleach; they can recover if the heat eases.' },
];
export const RUN_BY_ID = Object.fromEntries(RUNS.map((R) => [R.id, R]));

// How the migrations weight the encounters of encounters.js (times its chance). out: outside the months.
export const ENCOUNTER_SEASON = {
  whale: { run: 'humpbacks', in: 2.5, inPlace: 5, out: 0, early: { months: [11], k: 0.6 } },   // early arrivals in December, none from April to November
  nesting: { run: 'turtles', in: 2.2, out: 0.25 },
};

// Festivals (the draft, section 3). month and dom (day of the month, 1..daysPerMonth): the festival day, 06:00 to 23:00.
// at: 'cliffs' (Gullhaven, at the quay) or 'home' (Driftwood Key, at the landing). reward: coins for the festival's contest.
export const FESTIVALS = [
  { id: 'crossing', name: 'First crossing', month: 0, dom: 2, at: 'cliffs', season: 'dry', reward: 60,
    about: 'Celebrates the first fair-weather crossing of the year by the harbour\'s fishing boats.',
    does: ['a short sail race inside the harbour', 'trade for repaired gear at the quay market', 'share fish stew above the steps'],
    contest: { name: 'the harbour race', done: 'You round the outer race mark and cross under the finish flag.' },
    lines: { morwenna: 'Register at the harbour office before you leave the berth.', tam: 'Watch the little flags at the harbour mouth before you choose how much sail to carry.',
      demelza: 'Keep enough room to turn when you round the outer race mark.', lamp: 'You\'ll see the finish flag best against the white wall above the steps.' } },
  { id: 'rainsupper', name: 'First rain supper', month: 4, dom: 2, at: 'home', season: 'rains', reward: 50,
    about: 'Celebrates rain in the garden barrels and the first baskets of ripe produce.',
    does: ['a lime-and-herb cooking contest', 'trade seedlings by the garden gate', 'eat breadfruit and fish under the eaves'],
    contest: { name: 'the lime-and-herb cooking contest', done: 'You squeeze the lime over your fish just before it goes to the judges.' },
    lines: { morwenna: 'Tie up at the inner steps if you\'re carrying baskets ashore.', tam: 'Wait until the gutter runs clear before you fill your drinking cask.',
      demelza: 'Squeeze the lime over your fish just before you serve it.', lamp: 'Bring your bowl before dusk if you want a seat beneath the lamp.' } },
  { id: 'mooring', name: 'Mooring day', month: 7, dom: 1, at: 'cliffs', season: 'storm', reward: 60,
    about: 'Celebrates the crews who get boats, sheds and stores ready before the roughest weather.',
    does: ['an eye-splicing contest', 'trade for chafe cloth and fenders', 'help move flour sacks to the upper store'],
    contest: { name: 'the eye-splicing contest', done: 'Your splice goes on the judging bench with a loose tie round it.' },
    lines: { morwenna: 'Keep the slip clear while you carry the sacks upstairs.', tam: 'Put your chafe cloth where the line bears against the rail.',
      demelza: 'Put a loose tie round your splice so you can find yours on the judging bench.', lamp: 'Use the upper path after dusk, where the lamps stand above the spray.' } },
  { id: 'lamps', name: 'Lamps on the landing', month: 11, dom: 3, at: 'home', season: 'cool', reward: 50,
    about: 'Celebrates the crews coming home in the early dark and the keepers who leave a light for them.',
    does: ['trim a wick for the lamp contest', 'barter for oil and winter stores', 'share smoked mullet and breadfruit at the landing supper'],
    contest: { name: 'the lamp contest', done: 'You trim the wick level before you light it, and the glass stays clear.' },
    lines: { morwenna: 'Use the lee berth when you bring the supper stores across.', tam: 'Keep your lamp low enough that you can still see the water beyond it.',
      demelza: 'Take the small pieces from the end of the rack first, as they\'ll cool quickest.', lamp: 'Trim the wick level before you light it, or one corner will smoke the glass.' } },
];
export const FEST_HOURS = [6, 23];
export const FEST_BY_ID = Object.fromEntries(FESTIVALS.map((F) => [F.id, F]));
export const FEST_PLACE_NAME = { cliffs: 'Gullhaven', home: 'Driftwood Key' };

// The storm season (the draft, section 4). One storm each year in the storm months, a second in some years. Hours are game
// hours relative to the eye passing over (E). peak: the storm's severity (weather.js sigma, 0.55+ reads as a storm).
export const STORM = {
  firstC: 23, lastC: 29,      // the eye passes between these calendar days of the year (August 3 to October 3, after Mooring day)
  secondP: 0.35,              // chance of a second storm that year, at least 4 days after the first
  peak: 0.86, eyeSigma: 0.06, // severity in the storm's arms and in the eye
  rise: [-8, -2.5],           // the wind and sea build between these hours
  eye: [0.3, 0.75],           // |G - E| below the first is the calm of the eye; it closes by the second
  fall: [2.5, 9],             // the storm eases between these hours after the eye; the swell runs on (message 4 at fall[0] + 1.5)
  veer: 0.55,                 // rad: the wind shifts away from its usual direction ahead of it and stays there
  veerRise: [-14, -6],
  warnAt: -14,                // the harbour master calls boats in once enough signs have shown (see SIGNS)
  fastGlass: -6,              // "The glass is falling fast." (with a barometer aboard)
  awayAt: 4,                  // "The storm is moving away, but the swell is still running."
};
// The eight signs (the draft, 4.1), with the hour each shows. glass: only with a barometer aboard. strong: a sign that, with
// others, is reason to act (a falling barometer, a building swell or repeated squalls).
export const SIGNS = [
  { n: 1, at: -18, title: 'A long swell from another quarter', text: 'Long swell arrives from a different direction from the local wind.' },
  { n: 4, at: -16, title: 'High, thin cloud', text: 'High, thin cloud spreads across the sky and thickens.' },
  { n: 5, at: -15, title: 'A halo', text: 'A halo forms around the sun or moon as a veil of ice cloud spreads.' },
  { n: 2, at: -14, strong: true, title: 'The swell is building', text: 'The swell builds through successive watches, even while the harbour wind stays light.' },
  { n: 3, at: -12, strong: true, glass: true, title: 'The barometer keeps falling', text: 'The barometer keeps falling between checks and begins to fall faster.' },
  { n: 6, at: -10, title: 'The wind has shifted', text: 'The wind shifts away from its usual direction and stays there.' },
  { n: 8, at: -8, title: 'Seabirds in the lee', text: 'Seabirds gather in the lee or come close to shore while the outer water grows rough.' },
  { n: 7, at: -5, strong: true, title: 'Rain bands and gusts', text: 'Bands of rain and stronger gusts arrive with shorter gaps between them.' },
];
export const SIGNS_NOTE = 'A single sign can have several causes. A falling barometer with a building swell or repeated squalls is more reason to act than a halo or a change in bird behaviour alone.';
export const SECURE_RULES = [
  'Move to the storm berth or haul out while the harbour entrance is still passable.',
  'At a berth, use extra lines on sound fittings and leave room for the water to rise and fall.',
  'At a storm anchorage, check the holding ground and leave swinging room for the wind to reverse.',
  'Pad lines where they rub, stow loose canvas and set fenders before the first hard gusts.',
  'Go ashore to shelter before conditions close the landing, and stay there through any lull.',
];
export const STORM_MSG = {
  warning: 'A storm is approaching, and the harbour master is calling boats in.',
  glass: 'The glass is falling fast.',
  eye: 'The eye is passing over, and hard wind will return.',
  away: 'The storm is moving away, but the swell is still running.',
};

// ───────────────────────────── Helpers ─────────────────────────────
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
/** A hash of up to three integers to [0, 1). */
export function hash(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul((c | 0) ^ 0x5ea5, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Moon phase 0..1 (0 new, 0.5 full) for game day and day fraction: the same formula as rarity.js moonPhase (8-day moon). */
export const MOON_DAYS = 8;
export function moonPhase(day, f = 0) { return mod((day - 1 + f) / MOON_DAYS, 1); }
/** Days since the last full moon at the start of `day` (the moon is fullest at the turn of day 5, 13, 21 ...). */
export function daysSinceFull(day, f = 0) { return mod(moonPhase(day, f) - 0.5, 1) * MOON_DAYS; }

// ───────────────────────────── The calendar ─────────────────────────────
/** A clean offset (an integer 0..YEAR_DAYS-1) or 0. */
export const cleanOff = (o) => (Number.isInteger(o) && o >= 0 && o < YEAR_DAYS ? o : 0);
/** The offset that puts game day `day` on the first day of YEAR.oldSaveMonth (a save from before the seasons). */
export function oldSaveOffset(day) {
  const d = Number.isFinite(day) && day >= 1 ? Math.floor(day) : 1;
  return mod(YEAR.oldSaveMonth * DPM - (d - 1) - START_C, YEAR_DAYS);
}
/** The calendar day number (fractional with `hour`) of game day `day`. */
export function calDay(day, off = 0, hour = 0) { return (day - 1) + off + START_C + hour / 24; }
/** Where game day `day` (and hour) falls in the year. */
export function calendar(day, off = 0, hour = 12, out = {}) {
  const c = calDay(day, off, hour), ci = Math.floor(c);
  const month = mod(Math.floor(ci / DPM), 12), S = SEASON_OF_MONTH[month];
  out.c = c; out.year = Math.floor(ci / YEAR_DAYS); out.month = month; out.monthName = MONTHS[month]; out.dom = mod(ci, DPM) + 1;
  out.season = S.id; out.seasonName = S.name;
  out.monthF = mod(c / DPM, 12);   // fractional month 0..12 (0 = the start of January)
  // the day of the season (1-based) and its length in days
  const first = S.months[0], since = mod(month - first, 12) * DPM + (out.dom - 1);
  out.seasonDay = since + 1; out.seasonDays = S.months.length * DPM;
  return out;
}
export const seasonOf = (day, off = 0, hour = 12) => SEASON_OF_MONTH[mod(Math.floor(calDay(day, off, hour) / DPM), 12)];
/** Game day on which the calendar day c (an integer) falls. */
export const dayOfCal = (c, off = 0) => c - off - START_C + 1;

/** The year events of game year `year`: { sargassum, hotReef }. Pure. */
export function yearEvents(year) {
  return { sargassum: hash(year, 911) < YEAR_EVENT_P.sargassum, hotReef: hash(year, 377) < YEAR_EVENT_P.hotReef };
}

/** Water temperature (°C) on game day `day` at `hour`: a smooth curve through the monthly values, warmer in a hot year. */
export function waterTemp(day, off = 0, hour = 12) {
  const c = calDay(day, off, hour), m = mod(c / DPM - 0.5, 12), i = Math.floor(m), f = m - i;
  const a = WATER_C[i], b = WATER_C[(i + 1) % 12], k = (1 - Math.cos(Math.PI * f)) / 2;
  let t = a + (b - a) * k;
  const year = Math.floor(Math.floor(c) / YEAR_DAYS);
  if (yearEvents(year).hotReef) {
    const mf = mod(c / DPM, 12), M = HOT_YEAR.months;
    t += HOT_YEAR.extra * sstep(M[0] - 0.5, M[0] + 0.5, mf) * (1 - sstep(M[M.length - 1] + 0.5, M[M.length - 1] + 1.5, mf));
  }
  return t;
}

// ───────────────────────────── Runs and migrations ─────────────────────────────
const inMonths = (months, m) => months.includes(m);
/** Is a run on, on game day `day` at `hour`? opts: { wet (0..1 rain now or lately), storm (0..1) }. Pure. */
export function runOn(R, day, off = 0, hour = 12, opts = {}) {
  if (typeof R === 'string') R = RUN_BY_ID[R];
  if (!R) return false;
  const cal = calendar(day, off, hour, _cal);
  if (!inMonths(R.months, cal.month)) return false;
  if (R.year && !yearEvents(cal.year)[R.year]) return false;
  if (R.moon) { const p = moonPhase(day, hour / 24); if (Math.abs(p - 0.5) > 1.6 / MOON_DAYS) return false; }   // the nights around a full moon
  if (R.afterFull) { const n = daysSinceFull(day, hour / 24); if (n < 0.6 || n > 3.2 || !(hour >= 20.5 || hour < 2)) return false; if ((opts.storm ?? 0) > 0.25) return false; }   // a settled night soon after the full moon, after moonrise
  if (R.damp) { if (!(hour >= 17.5 && hour < 22.5)) return false; if ((opts.wet ?? 0) < 0.15 && hash(day, 41) > 0.45) return false; }   // damp evenings: after rain, or on most evenings of the rains anyway
  if (R.id === 'turtles' && !(hour >= 4.8 && hour < 9.5) && !(hour >= 20 || hour < 2)) return false;   // tracks at dawn, hatchlings after dark
  return true;
}
const _cal = {};
/** The runs on now (ids), for the journal and the rumours. */
export function runsNow(day, off = 0, hour = 12, opts = {}) { return RUNS.filter((R) => runOn(R, day, off, hour, opts)).map((R) => R.id); }
/** The runs of the season of game day `day` (whatever the hour, moon or rain), ids. */
export function runsOfSeason(day, off = 0) {
  const cal = calendar(day, off, 12, {}), y = yearEvents(cal.year);
  return RUNS.filter((R) => inMonths(R.months, cal.month) && (!R.year || y[R.year])).map((R) => R.id);
}
/** Is (x, z) inside one of a run's places? Returns the strength 0..1 (1 well inside, fading over the outer 30%). */
export function runPlaceK(R, x, z) {
  let k = 0;
  for (const P of R.at) { const d = Math.hypot(x - P.x, z - P.z); if (d < P.r) k = Math.max(k, 1 - sstep(P.r * 0.7, P.r, d)); }
  return k;
}

// ───────────────────────────── Fish and events ─────────────────────────────
/** Season and water temperature factor for a species id at (x, z) on game day `day`. Pure. */
export function fishMul(id, day, off = 0, hour = 12, x = NaN, z = NaN, temp = null) {
  if (!id) return 1;
  return fishMulAt(id, calendar(day, off, hour, _cal).month, temp ?? waterTemp(day, off, hour), x, z);
}
/** The same from a month (0..11) and a water temperature already worked out (the runtime caches both). */
export function fishMulAt(id, month, temp, x = NaN, z = NaN) {
  if (!id) return 1;
  let m = 1;
  const F = FISH_SEASON[id];
  if (F) {
    const on = inMonths(F.months, month);
    if (F.near) { if (on && Number.isFinite(x) && Math.hypot(x - F.near.x, z - F.near.z) < F.near.r) m *= F.in; }
    else m *= on ? F.in : F.out;
  }
  for (const T of TEMP_FIT) if (T.re.test(id)) { m *= clamp(1 + T.k * (temp - T.pivot), T.lo, T.hi); break; }
  return m;
}
/** Weight of a fishing event kind (events.js) in the week starting on game day `day`. */
export function eventMul(kind, day, off = 0) {
  const E = EVENT_SEASON[kind]; if (!E) return 1;
  return E[seasonOf(day, off).id] ?? 1;
}
/** The spawning aggregation of the full moon on `day` in the dry months: the Nassau groupers at the reef drop beyond Palm
 *  Ring (events.js spot 'coral-heads'). Other seasons: null (events.js keeps its own choice). */
export function spawningPick(day, off = 0) {
  return seasonOf(day, off).id === 'dry' ? { species: 'grouper', spot: 'coral-heads' } : null;
}
/** Encounter chance factor (encounters.js kind) at (x, z) on day/hour. */
export function encounterMul(kind, day, off = 0, hour = 12, x = NaN, z = NaN) {
  const E = ENCOUNTER_SEASON[kind]; if (!E) return 1;
  const R = RUN_BY_ID[E.run], month = calendar(day, off, hour, _cal).month;
  if (inMonths(R.months, month)) {
    const inPlace = Number.isFinite(x) ? runPlaceK(R, x, z) : 0;
    return E.inPlace ? E.in + (E.inPlace - E.in) * inPlace : E.in;
  }
  if (E.early && inMonths(E.early.months, month)) return E.early.k;
  return E.out;
}
/** How hard the drifting fronts bite in the season of game second T (weather time: (day - 1) * 1200 + seconds). */
export function weatherMul(T, off = 0) {
  const day = Math.floor(T / 1200) + 1, hour = (T - (day - 1) * 1200) / 50;
  // ease across the turn of a season over a game day so the weather never jumps
  const c = calDay(day, off, hour), mf = mod(c / DPM, 12), m0 = Math.floor(mf), f = mf - m0;
  const a = SEASON_OF_MONTH[m0].weather, b = SEASON_OF_MONTH[(m0 + 1) % 12].weather;
  return a === b ? a : a + (b - a) * sstep(1 - 1 / DPM, 1, f);
}

// ───────────────────────────── Festivals ─────────────────────────────
/** Game day of festival F in game year `year`. */
export const festDay = (F, year, off = 0) => dayOfCal(year * YEAR_DAYS + F.month * DPM + (F.dom - 1), off);
/** The festival on game day `day` (any hour), or null. */
export function festivalOn(day, off = 0) {
  const cal = calendar(day, off, 12, _cal);
  for (const F of FESTIVALS) if (F.month === cal.month && F.dom === cal.dom) return F;
  return null;
}
/** Is festival time now (the festival day, FEST_HOURS)? Returns the festival or null. */
export function festivalNow(day, off = 0, hour = 12) {
  if (hour < FEST_HOURS[0] || hour >= FEST_HOURS[1]) return null;
  return festivalOn(day, off);
}
/** The next festival from game day `day` (today's counts while it is not over): { F, day, inDays }. */
export function nextFestival(day, off = 0, hour = 0) {
  let best = null;
  const y = calendar(day, off, 12, {}).year;
  for (let yy = y; yy <= y + 1; yy++) for (const F of FESTIVALS) {
    const d = festDay(F, yy, off);
    if (d < day || (d === day && hour >= FEST_HOURS[1])) continue;
    if (!best || d < best.day) best = { F, day: d, inDays: d - day };
  }
  return best;
}

// ───────────────────────────── The storm season ─────────────────────────────
const _storms = new Map();
/** The storms of game year `year`, as calendar hours of the eye (calendar day * 24 + hour). Pure and cached. */
export function stormsOfYear(year) {
  if (_storms.has(year)) return _storms.get(year);
  const out = [], span = STORM.lastC - STORM.firstC;
  const c1 = STORM.firstC + Math.floor(hash(year, 501) * (span - 3)), h1 = 3 + hash(year, 502) * 17;
  out.push((year * YEAR_DAYS + c1) * 24 + h1);
  if (hash(year, 503) < STORM.secondP && c1 + 4 <= STORM.lastC) {
    const c2 = c1 + 4 + Math.floor(hash(year, 504) * (STORM.lastC - c1 - 3)), h2 = 3 + hash(year, 505) * 17;
    if (c2 <= STORM.lastC) out.push((year * YEAR_DAYS + c2) * 24 + h2);
  }
  _storms.set(year, out); if (_storms.size > 32) _storms.delete(_storms.keys().next().value);
  return out;
}
/** Game hour (absolute: (day - 1) * 24 + hour) of a calendar hour, for a save offset. */
export const gameHourOfCal = (ch, off = 0) => ch - (off + START_C) * 24;
/** The storm nearest game hour G (absolute), if G is within its window: { E (game hour of the eye), dt = G - E, year, ch (its
 *  calendar hour), id } or null. Pass `out` to reuse an object (no allocation; its id is then left to the caller: stormId). */
export function stormNear(G, off = 0, window = [-24, 14], out = null) {
  const ch = G + (off + START_C) * 24, y = Math.floor(ch / 24 / YEAR_DAYS);
  for (let yy = y - 1; yy <= y; yy++) {
    if (yy < 0) continue;
    const L = stormsOfYear(yy);
    for (let i = 0; i < L.length; i++) {
      const s = L[i], E = gameHourOfCal(s, off), dt = G - E;
      if (dt >= window[0] && dt <= window[1]) {
        if (out) { out.E = E; out.dt = dt; out.year = yy; out.ch = s; return out; }
        return { E, dt, year: yy, ch: s, id: stormId(yy, s) };
      }
    }
  }
  return null;
}
export const stormId = (year, ch) => `storm-${year}-${Math.round(ch)}`;
/** The storm's own severity at dt game hours from the eye (0 outside it). */
export function stormSigma(dt) {
  if (dt < STORM.rise[0] || dt > STORM.fall[1]) return 0;
  const a = Math.abs(dt);
  const arm = dt < 0 ? STORM.peak * sstep(STORM.rise[0], STORM.rise[1], dt) : STORM.peak * (1 - sstep(STORM.fall[0], STORM.fall[1], dt));
  const eyeK = sstep(STORM.eye[0], STORM.eye[1], a);   // 0 in the eye
  return Math.max(a < STORM.eye[1] ? STORM.eyeSigma : 0, arm * eyeK);
}
/** The storm's wind shift (rad, added to weather.js veer) at dt hours from the eye. In the eye and behind it the wind comes round. */
export function stormVeer(dt) {
  if (dt < STORM.veerRise[0] || dt > STORM.fall[1]) return 0;
  const ahead = STORM.veer * sstep(STORM.veerRise[0], STORM.veerRise[1], dt);
  const behind = sstep(-STORM.eye[1], STORM.eye[1], dt);   // the wind reverses across the eye
  return (ahead * (1 - 2 * behind)) * (1 - sstep(STORM.fall[0], STORM.fall[1], dt));
}
/** Phase of the storm at dt: 'signs' | 'approach' | 'eye' | 'storm' | 'away' | null. */
export function stormPhase(dt) {
  if (dt == null || dt < SIGNS[0].at || dt > STORM.fall[1]) return null;
  if (dt < STORM.rise[0]) return 'signs';
  if (Math.abs(dt) < STORM.eye[0] + 0.15) return 'eye';
  if (dt < 0) return 'approach';
  if (dt < STORM.awayAt) return 'storm';
  return 'away';
}
/** The signs shown by dt hours from the eye. glass: a barometer is aboard (else the barometer sign is not seen). */
export function signsBy(dt, glass = false) { return SIGNS.filter((S) => dt >= S.at && (glass || !S.glass)); }
/** The harbour master calls boats in once at least three signs have shown, one of them a strong one (never one sign alone). */
export function warnDue(dt, glass = false) {
  const s = signsBy(dt, glass);
  return s.length >= 3 && s.some((S) => S.strong) && dt < STORM.awayAt;
}
const ADJ_WIN = [STORM.veerRise[0], STORM.fall[1]], _adjS = { E: 0, dt: 0, year: 0, ch: 0 };
/** The weather.js hook: change the sample at (x, z, T) for the season and any storm. o: { sigma, fog, veer } (changed in place). */
export function adjustWeather(T, off, o) {
  const m = weatherMul(T, off);
  if (m !== 1 && o.sigma > 0) o.sigma = Math.min(1, o.sigma * m);
  const G = T / 50, S = stormNear(G, off, ADJ_WIN, _adjS);
  if (S) {
    const s = stormSigma(S.dt), v = stormVeer(S.dt);
    if (s > o.sigma) o.sigma = Math.min(1, s);
    if (Math.abs(S.dt) < STORM.eye[1]) o.sigma = Math.min(o.sigma, Math.max(STORM.eyeSigma, stormSigma(S.dt)));   // the eye is calm whatever the fronts do
    o.veer += v;
    if (s > 0.2) o.fog *= 0.5;
  }
  return o;
}

// ───────────────────────────── The save ─────────────────────────────
/** The season record of a save, made when missing. A save from before the seasons (day > 1) gets the January offset. */
export function ensureSave(g) {
  if (!g || typeof g !== 'object') return null;
  let s = g.seasons;
  if (!s || typeof s !== 'object') {
    const day = Number.isFinite(g.day) ? g.day : 1;
    s = g.seasons = { v: 1, off: day > 1 ? oldSaveOffset(day) : 0, fest: {}, seen: {} };
  }
  s.off = cleanOff(s.off);
  if (!s.fest || typeof s.fest !== 'object') s.fest = {};
  if (!s.seen || typeof s.seen !== 'object') s.seen = {};
  return s;
}
