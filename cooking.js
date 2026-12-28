// Tidewright cooking and trade (Phase 6, agent cook): recipes and buffs, keeping the catch fresh (ice, salt, smoke,
// drying), island markets with moving prices, orders from the Gullhaven posters, barter, reputation, the scientist's
// catch register, and the other uses of a catch (bait, oil, leather, shell craft, compost).
// Sources: docs/COOKING-TRADE.md, docs/PROGRESSION.md, docs/drafts/recipes.md, species-uses-1.md and -2.md,
// crater-species.md and phase6-home-market.md (section B, the order posters).
//
// Two layers:
//  - The pure rules (exported functions below the tables): no DOM, no three.js, safe for node tests.
//  - createCooking({ state, player, world, market, town, danger, home, yard }) wires them into the game: the cook panel
//    at the deck grill, the galley stove and the smoker (galley.js GALLEY_USE, answered by cabins.js), the campfire and
//    home kitchen on Driftwood Key, the quay market at Gullhaven (by the market cart at the root of the quay), two tabs on
//    the Driftwood Key market (island pantry, catch register), the buffs and the register records.
//  - installFreshness(state) replaces state.freshness with the curve here (by food group, ice packs, preserved goods).
//    It must run before shipyard.js wraps state.freshness, so the ice chest and the livewell still work on top of it.
//
// Save: state.g.cook (see emptyCook). Old saves load: a missing or broken record starts empty.
// The register also takes: fish let go without entering the bag (catch.js state.emit('released', entry), fishing.js,
// nets.js and the spear guard), and the naturalist's research pay from wildlife.js through cooking.payResearch({ speciesId,
// kind, coins, note }) -> coins paid at once (state.addMoney) and recorded in state.g.cook.reg (res, rn).
// Normal mode only for buffs: in survival mode (agent econ, modes.js: state.g.mode.id) a dish gives no buff; it fills the
// meters instead through state.emit('eat', mealOf(recipe, quality)), which modes.js listens for.
// Smokehouse, drying rack, kitchen and workshop come from agent home (home.has(id)). Until home.js exists, HOME_STUB
// below answers instead, so the features can be played: see homeHas().
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import SPECIES_DATA, { FAR_CORAL, NORTH } from './species/index.js';   // Phase 12 (2.5): the far coral fish name their dishes here (they stay out of the home list)
import { DISHES as CORAL_DISHES, RECIPES as CORAL_TEACH } from './regions/coral/recipes.js';   // Phase 12 (2.5): data only
import { DISHES as NORTH_DISHES, RECIPES as NORTH_TEACH } from './regions/north/recipes.js';   // Phase 13 (2.5): the cold north's dishes, data only
import { ZONE_PRICES, LOOT_PRICES } from './catch.js';
import { smokeK } from './home-perks.js';   // a better smokehouse on the Key: smoked fish worth a little more
import { isHome, REGION, WARM_AT } from './region.js';   // Phase 14: where a good was made, and whether the home latitude rule applies
import { FIND, findName } from './activities.js';   // the beach finds some posters ask for (Phase 14, A-04)
import { normalizeTackle, tackleOk, addItem as addTackle } from './tackle.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { sellRow, ensureShopCss, createPurse, redrawPanel, panelKeys, focusFirst, fmtCoins } from './shop-ui.js';   // Phase 14 (SH-02): the shared sell row
import { FX as SKILL_FX } from './skills.js';   // agent char: the cooking skill starts the bar's mark further along
import { pantryPic, fishPic } from './shop-pics.js';   // a small picture for each thing on sale

// ═════════════════════════════ THE TABLE (every number the economy agent may tune) ═════════════════════════════
export const COOK = {
  // Pantry ingredients, coins each. home: sold on Driftwood Key (island crops and gathered goods); gull: sold at the
  // Gullhaven quay market (town goods and what the traders bring). The recipes draft proposed these prices.
  pantry: {
    lime: 3, coconut: 4, breadfruit: 6, herbs: 2, seaweed: 1, salt: 2, pepper: 2,
    onion: 2, chilli: 3, biscuit: 3, ice: 4, tomato: 3, ginger: 3, mango: 5,
    taro: 4, pandanus: 3,   // Phase 12 (2.5): the far coral chain's village goods (sold at Brightwater)
    potato: 2, milk: 2, honey: 5, butter: 4, crowberry: 3,   // Phase 13 (2.5): the cold north's goods (sold at the Ravenhithe stall)
  },
  // Dishes: the Gull and Anchor (through the quay market) pays base by strength plus the fish's value times fishK, times
  // the cooking quality (0.5 to 1.15) and the market's supply factor.
  dish: { base: { small: 18, medium: 40, large: 70 }, fishK: 1.2, keepDays: 1.5 },
  // Cooking quality from the timing bar (0..1 across the bar): best inside [sweet0, sweet1], burnt beyond burn.
  timing: { sweet0: 0.62, sweet1: 0.8, best: 1.15, edge: 0.75, burn: 0.95, burnt: 0.5 },
  subQuality: 0.8,                   // a small dish made with another fish of the same food group
  // Buffs (normal mode). Minutes are real minutes (the recipes draft); a game day is 20 real minutes.
  // breath: extra seconds of breath; warmth: extra seconds of breath and swim speed, in cold water only; healing: health
  // per second (0..1 scale, the danger model regenerates 1/50 per second on land); luck: bite weight multiplier for
  // uncommon, rare and legendary fish.
  buff: {
    breath: { small: 8, medium: 13, large: 18 },
    warmth: { small: 10, medium: 15, large: 20 }, warmthSwim: { small: 0.04, medium: 0.07, large: 0.1 },
    healing: { small: 0.006, medium: 0.011, large: 0.018 },
    luck: { small: 1.15, medium: 1.3, large: 1.5 },
    side: 0.5,                       // a side buff works at this share of a small one
    sideMaxMin: 8,                   // and lasts at most this many minutes
    coldDepth: 25,                   // m: water below this is cold, anywhere
  },
  // Freshness of a fresh catch, by food group: full for `hold` days, then down by `rate` a day to `floor`. The floor and
  // the white-fish line are the old state.js rule (full for half a day, -0.3 a day, never under 0.4).
  spoil: {
    white: { hold: 0.5, rate: 0.3 }, reef: { hold: 0.5, rate: 0.3 }, oily: { hold: 0.4, rate: 0.36 },
    game: { hold: 0.75, rate: 0.22 }, ceph: { hold: 0.4, rate: 0.34 }, shell: { hold: 0.25, rate: 0.45 }, crust: { hold: 0.25, rate: 0.45 },
    floor: 0.4,
  },
  ice: { rate: 0.3, days: 1, kgPerIce: 5 },     // a fish packed in ice ages at 30% speed for a day; one ice per 5 kg
  // Preserving: value multiplier, how long it keeps (days) before it slowly goes off, how fast it then goes off, the salt
  // it takes (one per saltKg kg), and the least freshness worth preserving.
  preserve: {
    salt: { mult: 1.5, keep: 21, decay: 0.03, saltKg: 3 },
    smoke: { mult: 2.0, keep: 28, decay: 0.025, saltKg: 0 },
    dry: { mult: 1.6, keep: 42, decay: 0.02, saltKg: 6 },
    minFresh: 0.6,
    away: 2.0,                       // preserved goods sell for this much more at a market other than where they were made (econ: was 1.3)
  },
  // Moving prices (PROGRESSION.md: about 3% off per item sold, recovering over a few days). pressure decays by `recover`
  // of itself per day. The factor never leaves [min, max].
  supply: { perItem: 0.03, recover: 0.45, min: 0.55, max: 1.35 },
  swing: 0.15,                       // the quay market's daily swing per line (the Driftwood Key stall has its own, market.js)
  // What each market pays by food group (and for preserved goods, dishes and crafted goods). home: Driftwood Key stall.
  taste: {
    home: { white: 1, reef: 1, oily: 1, game: 1, ceph: 1, shell: 1, crust: 1, dish: 0.9, good: 0.9 },
    gull: { white: 1.1, reef: 1.15, oily: 1.0, game: 0.75, ceph: 1.05, shell: 1.15, crust: 1.1, dish: 1, good: 1 },
    // Phase 14 (SH-01): the fish buyers at the five island trade counters (trade-ui.js; economy.js market ids). Each pays less than the
    // Driftwood Key stall, and more for what that island eats or cures, so the Key and Gullhaven stay the place for a big catch.
    atoll: { white: 0.75, reef: 0.9, oily: 0.75, game: 0.75, ceph: 0.75, shell: 0.9, crust: 0.9, dish: 0.9, good: 0.9 },       // Palm Ring: reef fish and shellfish
    volcano: { white: 0.9, reef: 0.8, oily: 0.9, game: 0.7, ceph: 0.8, shell: 0.8, crust: 0.8, dish: 0.9, good: 0.9 },         // Emberpeak: short of fish to eat
    mangrove: { white: 0.9, reef: 0.75, oily: 0.9, game: 0.75, ceph: 0.75, shell: 0.95, crust: 0.95, dish: 0.9, good: 0.9 },   // Tangle Isles: crab and shellfish
    cays: { white: 0.95, reef: 0.65, oily: 0.95, game: 0.8, ceph: 0.65, shell: 0.65, crust: 0.65, dish: 0.9, good: 0.9 },      // Lantern Cays: fish to salt
    whalebone: { white: 0.8, reef: 0.8, oily: 0.8, game: 0.8, ceph: 0.8, shell: 0.8, crust: 0.8, dish: 0.8, good: 0.8 },       // the farthest island
  },
  // Phase 14 (SH-01 step 3): a trader ship buys fresh fish at sea at this share of the Driftwood Key price, up to kgDay a ship a day
  atSea: { k: 0.75, minFresh: 0.7, kgDay: 60 },
  // Crafted goods from trimmings and whole fish, coins each at the quay market. bait goes to the tackle box instead.
  goods: { oil: 26, leather: 70, shell: 9, compost: 3, bone: 8 },
  trim: { baitPerKg: 3, baitMax: 10, baitMin: 1, oilKg: 4, leatherKg: 6 },
  // Reputation per market: tiers at these points; each tier adds a price bonus and opens recipes at Gullhaven.
  rep: { at: [0, 15, 45, 100], bonus: [0, 0.03, 0.06, 0.1], perCoins: 60, order: 3 },
  // Orders from the posters: pay = value of what is asked x mult (at least min); barter pays goods worth barter x that.
  order: { mult: 1.6, min: 12, barter: 1.25, days: 2, offered: 3, maxActive: 3, fresh: 0.7 },
  barter: 1.2,                       // the quay market's barter: goods for fish at this times the fish's coin value
  // The catch register: a first record by rarity, later records at repeat x that (one a day per species), and a bonus
  // for a new longest fish.
  register: { common: 30, uncommon: 70, rare: 200, legendary: 400, repeat: 0.2, longer: 0.5 },
  // What a dish fills in survival mode (modes.js meters, 0..100), by strength, times the cooking quality. Broth also gives water.
  fill: { small: { food: 30 }, medium: { food: 45, water: 5 }, large: { food: 60, water: 5, rest: 5 }, broth: { food: 20, water: 10 } },
  // Recipes taught at Gullhaven: coins by strength.
  teach: { small: 30, medium: 90, large: 220 },
};

// Where the smokehouse, drying rack, kitchen and workshop come from until agent home's home.js lands.
// HOME_STUB: every building answers true, so smoking, drying, tanning and the home kitchen can be played now. When a
// real home module is passed in (or found at window.__tw.home), its has(id) answers instead.
export const HOME_STUB = { smokehouse: true, rack: true, kitchen: true, workshop: true };
const HOME_IDS = { smokehouse: ['smokehouse'], rack: ['rack', 'dryingrack', 'drying-rack', 'smokehouse'], kitchen: ['kitchen', 'house'], workshop: ['workshop'] };

// ═════════════════════════════ ingredients ═════════════════════════════
export const PANTRY = [
  // gathered and grown on the islands (sold at the Driftwood Key stall until gathering and gardens exist)
  { id: 'lime', name: 'Lime', at: 'home' }, { id: 'coconut', name: 'Coconut', at: 'home' }, { id: 'breadfruit', name: 'Breadfruit', at: 'home' },
  { id: 'herbs', name: 'Wild herbs', at: 'home' }, { id: 'seaweed', name: 'Seaweed', at: 'home' },
  { id: 'pepper', name: 'Pepper', at: 'home' },
  // the garden's other crops (home.js CROPS; integrate.js moves them into the pantry)
  { id: 'tomato', name: 'Tomato', at: 'home' }, { id: 'ginger', name: 'Ginger', at: 'home' }, { id: 'mango', name: 'Mango', at: 'home' },
  // bought in town or from the traders
  { id: 'salt', name: 'Sea salt', at: 'both' }, { id: 'onion', name: 'Onion', at: 'gull' }, { id: 'chilli', name: 'Chilli', at: 'gull' },
  { id: 'biscuit', name: 'Ship\'s biscuit', at: 'gull' }, { id: 'ice', name: 'Ice', at: 'gull' },
  // Phase 12 (2.5): village goods of the far coral chain. at 'coral': neither home market lists them; the Brightwater stall (2.4) sells them
  { id: 'taro', name: 'Taro', at: 'coral' }, { id: 'pandanus', name: 'Pandanus', at: 'coral' },
  // Phase 13 (2.5): village goods of the cold north. at 'north': neither home market lists them; the Ravenhithe stall (regions/north/trade.js) sells them
  { id: 'potato', name: 'Potato', at: 'north' }, { id: 'milk', name: 'Milk', at: 'north' }, { id: 'honey', name: 'Honey', at: 'north' },
  { id: 'butter', name: 'Butter', at: 'north' }, { id: 'crowberry', name: 'Crowberries', at: 'north' },
];
export const PANTRY_BY = Object.fromEntries(PANTRY.map((p) => [p.id, p]));
export const GOODS = [
  { id: 'oil', name: 'Fish oil', text: 'For lamps and lanterns.' },
  { id: 'leather', name: 'Fish leather', text: 'Tanned skin for straps and pouches.' },
  { id: 'shell', name: 'Shell craft', text: 'Clean shells for buttons, scrapers and decoration.' },
  { id: 'compost', name: 'Shell compost', text: 'Crushed shells for a garden bed.' },
  { id: 'bone', name: 'Cuttlebone', text: 'Bird keepers buy it for their cages.' },
];
export const GOODS_BY = Object.fromEntries(GOODS.map((g) => [g.id, g]));

// ═════════════════════════════ every catchable species: from the uses drafts ═════════════════════════════
// id:kind:keeping:uses:buyer. kind f = eaten, n = not eaten (mercury, ciguatera, wax esters, managed for release),
// r = release-only (only research, aquarium and release in the drafts). keeping: i ice, s salt, k smoke, d dry, l live,
// p pickle. uses: bait, oil, leather, shell (shell craft), compost, bone (cuttlebone). Generated from
// docs/drafts/species-uses-1.md and -2.md, plus the four crater lake fish (crater-species.md).
const USES_SRC = `
albacore:f:is:bait:fish almaco:f:i:-:fish amberjack:f:i:-:fish americanlobster:f:il:compost:shell archerfish:r:-:-:- atlanticbluetang:r:-:-:-
atlanticcod:f:isd:oil:curer atlbigeye:f:i:-:cook atlbonito:f:is:bait:cook atlmackerel:f:ik:bait:smoke ballanwrasse:f:i:-:cook banggai:r:-:-:-
barracuda:n:-:-:sci barramundi:f:is:leather:cook batfish:r:-:-:- bayscallop:f:i:shell:shell bigeye:f:is:bait:fish blackdrum:f:i:-:fish
blackfin:f:i:bait:cook blackperch:f:i:-:fish blacksmith:r:-:-:- blacktip:r:-:-:- bluecrab:f:i:compost:shell bluefintrevally:n:-:-:sci
bluefish:f:ik:bait:smoke blueheadwrasse:r:-:-:- bluemussel:f:i:shell:shell bluerockfish:f:i:-:fish bluerunner:f:i:bait:fish
bluestripedgrunt:f:i:-:fish bluetang:r:-:-:- bonefish:f:i:-:fish cabezon:f:i:-:fish calicobass:f:i:-:fish californiahalibut:f:is:-:cook
caribreef:r:-:-:- cleanerwrasse:r:-:-:- clownfish:r:-:-:- cobia:f:i:-:cook commonsole:f:i:-:cook conger:f:is:bait:cook copperrockfish:f:i:-:fish
coraltrout:f:i:-:fish cornetfish:f:i:-:cook cownose:r:-:-:- cutlassfish:f:isd:bait:curer cuttlefish:f:is:bait+bone:cook deepredfish:f:is:-:fish
dungeness:f:i:compost:shell eagleray:r:-:-:- electricray:r:-:-:- escolar:n:-:-:sci europeanbass:f:i:-:cook
flashlightfish:r:-:-:- flyingfish:r:-:-:- flyinggurnard:f:i:-:cook foureyebutterfly:r:-:-:- foxface:f:i:-:fish frenchgrunt:f:i:-:fish
frogfish:r:-:-:- gardeneel:r:-:-:- garibaldi:r:-:-:- ghostpipefish:r:-:-:- giantkelpfish:r:-:-:- giantmoray:r:-:-:- giantseabass:r:-:-:-
gianttrevally:n:-:-:sci glassfish:r:-:-:- glassysweeper:r:-:-:- goliath:r:-:-:- greatwhite:r:-:-:- greenchromis:r:-:-:- greenmoray:r:-:-:-
grenadier:f:i:-:fish guineafowlpuffer:r:-:-:- guitarfish:r:-:-:- gulfpipefish:r:-:-:- halfmoon:f:i:-:fish herring:f:isk:bait:smoke hornshark:r:-:-:-
humboldt:f:is:bait:fish jackmackerel:f:is:bait:fish kelpgreenling:f:i:-:fish kingmackerel:n:-:-:sci lancetfish:n:-:-:sci lemonshark:r:-:-:-
leopardshark:r:-:-:- lingcod:f:i:-:fish lionfish:f:i:-:fish littletunny:f:is:bait+oil:cook lizardfish:f:i:bait:fish longhorncowfish:r:-:-:-
longnosehawk:r:-:-:- mahi:f:is:bait:fish mandarinfish:r:-:-:- marlin:n:-:-:sci midshipman:r:-:-:- milkfish:f:ik:bait:curer mojarra:f:i:bait:fish
mola:r:-:-:- moorishidol:r:-:-:- moray:r:-:-:- muttonsnapper:f:i:-:fish narrowbarred:f:i:bait:fish nassaugrouper:r:-:-:-
needlefish:f:i:bait:fish neongoby:r:-:-:- octopus:f:is:bait:cook opah:f:i:-:fish opaleye:f:i:-:fish pacificoyster:f:i:-:shell
paintedcrayfish:f:i:compost:shell peacockflounder:f:i:-:fish permit:f:i:-:fish pilotfish:r:-:-:- pineapplecucumber:n:-:-:sci
pinfish:f:i:bait:fish pollack:f:is:bait:cook porcupinefish:r:-:-:- powderbluetang:r:-:-:- purpleurchin:f:i:shell:shell queenangel:r:-:-:-
queentrigger:f:is:-:fish raccoonbutterfly:r:-:-:- rainbowrunner:f:is:bait:fish ratfish:n:-:-:sci redfish:f:i:-:fish redlipblenny:r:-:-:-
redurchin:f:i:shell:shell reef-boxfish:r:-:-:- reef-nurse:r:-:-:- reef-parrotfish:f:i:-:fish reef-puffer:r:-:-:- reef-stingray:r:-:-:-
reefsquid:f:i:bait:fish remora:r:-:-:- ribboneel:r:-:-:- ribbontail:r:-:-:- royalgramma:r:-:-:- sailfish:n:-:-:sci
sandtiger:r:-:-:- sardine:f:isp:bait:curer scorpionfish:r:-:-:- seacucumber:f:id:-:fish seahorse:r:-:-:- seamoth:r:-:-:- searobin:f:i:bait:cook
seatrout:f:i:-:fish senorita:r:-:-:- sergeantmajor:r:-:-:- sheephead:f:i:-:fish sheepshead:f:i:-:fish shrimpfish:r:-:-:- skipjack:f:id:bait:curer
slipperlobster:f:i:compost:shell snapper:f:i:-:fish snook:f:i:-:fish snowflakemoray:r:-:-:- soldierfish:f:i:-:fish southernflounder:f:i:-:fish
spadefish:f:i:-:fish spearfish:f:i:-:fish spidercrab:f:i:compost:shell spinylobster:f:i:compost:shell squirrelfish:f:i:-:fish stargazer:r:-:-:-
starryflounder:f:i:-:fish stingray:r:-:-:- stonecrab:f:i:-:shell stoplightparrot:f:i:-:fish stripedmarlin:n:-:-:sci stripedmullet:f:ik:bait:smoke
sweetlips:f:i:-:fish swordfish:n:-:-:sci tarpon:n:-:-:sci thornback:f:i:-:fish thresher:r:-:-:- tigerprawn:f:is:compost:shell tigershark:r:-:-:-
trumpetfish:r:-:-:- trunkfish:r:-:-:- tuna:f:is:bait:fish unicornfish:f:i:-:fish vermilionrockfish:f:i:-:fish wahoo:f:i:bait:fish whitetip:r:-:-:-
wobbegong:r:-:-:- yelloweye:r:-:-:- yellowfin:f:is:bait:fish yellowgoatfish:f:i:-:fish yellowtail:f:i:-:fish yellowtang:r:-:-:-
zebrashark:r:-:-:-cratercichlid:f:i:-:fish embereel:f:ik:bait:smoke sulphurmolly:r:-:-:sci arrowcichlid:r:-:-:sci
`;
// The two crater lake fish that are endangered in the wild: they are measured and let go, and only the register pays.
export const RELEASE_ONLY = new Set(['sulphurmolly', 'arrowcichlid']);

const ALL = SPECIES_DATA;   // (species/index.js includes the crater lake fish)
const BY_ID = new Map([...ALL, ...FAR_CORAL, ...NORTH].map((e) => [e.id, e]));   // (Phase 12: the far coral fish too, for the names and food groups of their dishes)
const planOf = (e) => { let b = e, k = 0; while (b && !(b.body && b.body.plan) && b.like && k++ < 6) b = BY_ID.get(b.like); return (b && b.body && b.body.plan) || 'fusiform'; };
const sizeOf = (e) => { let b = e, k = 0; while (b && !Array.isArray(b.size) && b.like && k++ < 6) b = BY_ID.get(b.like); return (b && b.size) || [0.3, 0.6]; };
const kOf = (e) => { let b = e, k = 0; while (b && !(b.weightK > 0) && b.like && k++ < 6) b = BY_ID.get(b.like); return (b && b.weightK) || 13; };
const OILY = /mackerel|herring|sardine|anchov|bonito|mullet|bluefish|milkfish|pilchard|runner|amberjack|jack|mahi|cobia|eel|wahoo|escolar|albacore|tuna|flying/i;

/** Uses data per species id: { kind: 'f'|'n'|'r', keep: 'isk...', uses: [..], buyer }. Unknown species: eaten, iced. */
export const USES = {};
for (const tok of USES_SRC.split(/\s+/)) {
  if (!tok) continue;
  const [id, kind, keep, uses, buyer] = tok.split(':');
  USES[id] = { kind, keep: keep === '-' ? '' : keep, uses: uses === '-' ? [] : uses.split('+'), buyer: buyer === '-' ? '' : buyer };
}
const usesOf = (id) => USES[id] || { kind: 'f', keep: 'i', uses: [], buyer: 'fish' };

const GROUP_CACHE = new Map();
/** The food group of a species: white, reef, oily, game (big fish), ceph, shell, crust. */
export function groupOf(id) {
  if (GROUP_CACHE.has(id)) return GROUP_CACHE.get(id);
  const e = BY_ID.get(id); let g = 'white';
  if (e) {
    const p = planOf(e), sz = sizeOf(e), L = (sz[0] + sz[1]) / 2, kg = kOf(e) * L * L * L;
    if (['lobster', 'crab', 'shrimp', 'hermit'].includes(p)) g = 'crust';
    else if (['conch', 'urchin', 'star', 'cucumber', 'shell'].includes(p)) g = 'shell';
    else if (['octopus', 'squid', 'cuttlefish'].includes(p)) g = 'ceph';
    else if (['billfish', 'shark'].includes(p) || kg > 15) g = 'game';
    else if (p === 'tuna' || p === 'eel' || OILY.test(e.name)) g = 'oily';
    else if ((e.zones || []).includes('reef')) g = 'reef';
  }
  GROUP_CACHE.set(id, g); return g;
}
export const isFood = (id) => usesOf(id).kind === 'f';
/** Species the scientist's catch register pays for: not eaten, release-only, and the two crater fish. */
export const onRegister = (id) => { const k = usesOf(id).kind; return k === 'n' || k === 'r' || RELEASE_ONLY.has(id); };
/** How a fish of this species can be kept: 'ice', 'salt', 'smoke', 'dry' (and 'live' from the livewell, shipyard.js). */
export function keepWays(id) {
  if (!isFood(id)) return [];
  const u = usesOf(id), g = groupOf(id), out = ['ice'];
  if (g === 'shell' || g === 'crust') return out;   // shellfish: ice (or a livewell), nothing longer
  // the drafts' rule: every "freeze for the passage" means salt or smoke for a long one
  out.push('salt');
  if (u.keep.includes('k') || g === 'oily') out.push('smoke');
  if (u.keep.includes('d') || g === 'white') out.push('dry');
  return out;
}
/** Other uses of a whole fish or its trimmings: bait, oil, leather, shell, compost, bone. */
export function usesFor(id) {
  const u = usesOf(id), g = groupOf(id), out = new Set(u.uses);
  if (u.kind === 'f' && (g === 'oily' || g === 'white' || g === 'reef' || g === 'ceph' || g === 'game')) out.add('bait');   // any fish trims to strip bait
  if (u.kind === 'f' && g === 'oily') out.add('oil');
  if (u.kind !== 'f') out.delete('bait');
  return [...out];
}

// ═════════════════════════════ recipes ═════════════════════════════
// From docs/drafts/recipes.md (corrected) plus the dishes the other drafts name. where: grill (the deck grill, also a
// campfire or the home kitchen), stove (the galley stove, cutter and larger, or the home kitchen), campfire (a beach fire,
// the deck grill or the home kitchen). fish: the species the draft names; group: small dishes also take another fish of
// that food group (at COOK.subQuality). pres: the fish must be salted or smoked first. teach: who teaches it at Gullhaven
// and the reputation tier needed there. start: in the cookbook from the start.
// Changes from the draft (both forced by the uses drafts): recipe 6 used the peacock hind and recipe 14 the Nassau
// grouper, but the uses drafts make the hind not eaten (ciguatera) and the Nassau grouper release-only. Recipe 6 is now
// "Chilli snapper" with red snapper (the raw draft's own fish) and recipe 14 uses coral trout.
export const RECIPES = [
  { id: 'bluestripelime', name: 'Grilled bluestriped grunt with lime', fish: ['bluestripedgrunt'], group: 'reef', extras: { lime: 1 }, where: 'grill', buff: 'breath', str: 'small', min: 6, teach: ['a fish stall keeper', 0], start: true, desc: 'Squeeze the lime over the fish while the skin is still hot.' },
  { id: 'snapperbroth', name: 'Snapper and seaweed broth', fish: ['snapper'], group: 'reef', extras: { seaweed: 1, onion: 1 }, where: 'stove', buff: 'breath', str: 'small', min: 9, teach: ['the harbour cook', 0], desc: 'The seaweed goes in last. It only needs a minute in the pot.' },
  { id: 'squidbreadfruit', name: 'Squid with breadfruit', fish: ['reefsquid'], extras: { breadfruit: 1, herbs: 1 }, where: 'grill', buff: 'breath', str: 'medium', min: 14, teach: ['a night fisher', 1], desc: 'Cut the squid into wide strips. Turn them as soon as the edges curl.' },
  { id: 'saltmackerel', name: 'Salt mackerel with onion', fish: ['spanishmackerel', 'atlmackerel'], pres: 'salt', extras: { onion: 1, lime: 1 }, where: 'stove', buff: 'breath', str: 'medium', min: 18, teach: ['a fish curer', 1], desc: 'Soak the mackerel in fresh water until the thickest piece bends easily.' },
  { id: 'octopuscoconut', name: 'Octopus in coconut broth', fish: ['octopus'], extras: { coconut: 1, herbs: 1 }, where: 'stove', buff: 'breath', str: 'large', min: 28, teach: ['a pot fisher', 2], desc: 'Keep the pot at a low simmer until a fork slips through the thickest arm.' },
  { id: 'chillisnapper', name: 'Chilli snapper', fish: ['snapper'], group: 'reef', extras: { chilli: 1, salt: 1 }, where: 'campfire', buff: 'warmth', str: 'small', min: 7, teach: ['Jory, the net mender', 0], desc: 'Rub the chilli into the cuts. Set the fish over the embers.' },
  { id: 'parrotbroth', name: 'Parrotfish and onion broth', fish: ['stoplightparrot'], group: 'reef', extras: { onion: 1, herbs: 1 }, where: 'stove', buff: 'warmth', str: 'small', min: 10, teach: ['a ferry cook', 0], desc: 'Simmer the bones for the broth. Pick them out before adding the fish.' },
  { id: 'smokedmullet', name: 'Smoked mullet and breadfruit', fish: ['stripedmullet'], pres: 'smoke', extras: { breadfruit: 1, chilli: 1 }, where: 'campfire', buff: 'warmth', str: 'medium', min: 17, teach: ['Mrs Penhale at her smokery', 1], desc: 'Split the hot breadfruit. Tuck the flakes of mullet into the soft middle.' },
  { id: 'squidmussel', name: 'Squid and mussel stew', fish: ['reefsquid'], fish2: ['bluemussel'], extras: { onion: 1, chilli: 1 }, where: 'stove', buff: 'warmth', str: 'medium', min: 20, teach: ['a mussel gatherer', 1], desc: 'Let the mussels open in the pot. Their liquor will thin the stew.' },
  { id: 'wahoostew', name: 'Wahoo and coconut stew', fish: ['wahoo'], extras: { coconut: 1, chilli: 1 }, where: 'stove', buff: 'warmth', str: 'large', min: 30, teach: ['Old Tam, the retired whaler', 2], desc: 'Keep the pieces of wahoo thick. They hold together better in the pot.' },
  { id: 'mojarrabroth', name: 'Mojarra and biscuit broth', fish: ['mojarra'], group: 'white', extras: { biscuit: 1, onion: 1 }, where: 'stove', buff: 'healing', str: 'small', min: 6, teach: ['a packet cook', 0], desc: 'Break the biscuit into the bowl. Pour the broth over it while it is hot.' },
  { id: 'snapperherbs', name: 'Grilled snapper with herbs', fish: ['muttonsnapper'], group: 'reef', extras: { herbs: 1, lime: 1 }, where: 'grill', buff: 'healing', str: 'small', min: 9, teach: ['a herb seller', 0], desc: 'Put the herbs inside the fish. Leave them there until you serve it.' },
  { id: 'crabmash', name: 'Crab and breadfruit mash', fish: ['bluecrab'], extras: { breadfruit: 1, herbs: 1 }, where: 'stove', buff: 'healing', str: 'medium', min: 15, teach: ['a crab dresser', 1], desc: 'Mash the breadfruit first. Fold the picked crab through while it is still warm.' },
  { id: 'troutscallop', name: 'Coral trout and scallop broth', fish: ['coraltrout'], fish2: ['bayscallop'], extras: { seaweed: 1, onion: 1 }, where: 'stove', buff: 'healing', str: 'medium', min: 19, teach: ['the harbour cook', 1], desc: 'Let the scallops open first. Slide the fish in for the last few minutes.' },
  { id: 'lobstercoconut', name: 'Lobster in coconut broth', fish: ['spinylobster'], extras: { coconut: 1, lime: 1 }, where: 'stove', buff: 'healing', str: 'large', min: 27, teach: ['a lobster fisher', 2], desc: 'Warm the tail meat in the broth. A squeeze of lime will do.' },
  { id: 'goatfishsalt', name: 'Grilled goatfish with salt', fish: ['yellowgoatfish'], group: 'reef', extras: { salt: 1 }, where: 'grill', buff: 'luck', str: 'small', min: 5, teach: ['Demelza, a fisher', 0], start: true, desc: 'Salt the skin before it goes on. Leave it till it lifts cleanly.' },
  { id: 'campparrot', name: 'Campfire parrotfish', fish: ['stoplightparrot'], group: 'reef', extras: { lime: 1 }, where: 'campfire', buff: 'luck', str: 'small', min: 8, teach: ['a fish porter', 0], desc: 'Set the fish on a grate above the coals. Save the lime for serving.' },
  { id: 'smokedbonito', name: 'Smoked bonito and biscuit', fish: ['atlbonito'], pres: 'smoke', extras: { biscuit: 1, onion: 1 }, where: 'stove', buff: 'luck', str: 'medium', min: 16, teach: ['Elowen, the chandler', 1], desc: 'Soften the biscuit with a little hot water. Stir in the flaked bonito.' },
  { id: 'squidprawn', name: 'Squid and prawn skewers', fish: ['reefsquid'], fish2: ['tigerprawn'], extras: { lime: 1, herbs: 1 }, where: 'grill', buff: 'luck', str: 'medium', min: 20, teach: ['a prawn fisher', 1], desc: 'Put the prawns on their own skewers. They will be ready before the squid.' },
  { id: 'bigeyelime', name: 'Grilled bigeye with lime', fish: ['bigeye'], extras: { lime: 1, salt: 1 }, where: 'grill', buff: 'luck', str: 'large', min: 30, teach: ['a tuna boat cook', 2], desc: 'Cut the tuna across the grain. Take it off before the edges dry.' },
  // named in the other drafts
  { id: 'muttonlime', name: 'Grilled mutton snapper with lime', fish: ['muttonsnapper'], group: 'reef', extras: { lime: 1 }, where: 'grill', buff: 'healing', str: 'small', min: 7, teach: ['Ruth, who asked for it on the poster', 0], start: true, desc: 'Score the skin twice. Turn it once, then add the lime.' },
  { id: 'fishbroth', name: 'Fish broth', fish: [], any: true, extras: { salt: 1 }, where: 'stove', buff: 'all', str: 'small', min: 5, teach: ['every cook', 0], start: true, desc: 'Any scraps, a pinch of salt and water. Small or damaged fish are good for nothing better.' },
  { id: 'cratercichlid', name: 'Fried crater cichlid with lime', fish: ['cratercichlid'], extras: { lime: 1, pepper: 1 }, where: 'grill', buff: 'warmth', str: 'small', min: 8, teach: ['a fish stall keeper', 0], desc: 'Score the sides and fry it whole. It is best eaten on the crater rim after the climb.' },
  { id: 'smokedeel', name: 'Smoked ember eel with breadfruit', fish: ['embereel'], pres: 'smoke', extras: { breadfruit: 1 }, where: 'stove', buff: 'warmth', str: 'large', min: 26, teach: ['Mrs Penhale at her smokery', 2], desc: 'Warm the smoked eel through. Serve it on the split breadfruit.' },
  // garden crops: tomato, ginger and mango from the home garden
  { id: 'tomatosnapper', name: 'Snapper stewed with tomato', fish: ['snapper'], group: 'reef', extras: { tomato: 1, herbs: 1 }, where: 'stove', buff: 'healing', str: 'small', min: 9, teach: ['the harbour cook', 0], desc: 'Let the tomato break down in the pot before the snapper goes in. Add the herbs at the end.' },
  { id: 'gingersquid', name: 'Ginger squid', fish: ['reefsquid'], extras: { ginger: 1, chilli: 1 }, where: 'grill', buff: 'warmth', str: 'medium', min: 16, teach: ['a night fisher', 1], desc: 'Grate the ginger over the strips. Take the squid off as soon as the edges curl.' },
  { id: 'mangogoatfish', name: 'Goatfish with mango', fish: ['yellowgoatfish'], group: 'reef', extras: { mango: 1, lime: 1 }, where: 'grill', buff: 'luck', str: 'small', min: 7, teach: ['Demelza, a fisher', 0], desc: 'Cut the mango into thick slices. Lay them on the grill beside the fish and squeeze the lime over both.' },
  // a story reward (integrate.js): Maud's recipe from the old bread tins
  { id: 'tinbread', name: 'Maud\'s tin bread with white fish', fish: ['commonsole', 'mojarra'], group: 'white', extras: { breadfruit: 1, biscuit: 1 }, where: 'stove', buff: 'healing', str: 'small', min: 11, story: true, teach: ['Maud, on Driftwood Key', 0], desc: 'Press crumbled biscuit and mashed breadfruit into the warm tin and lay the fish on top. It is done when the bottom sounds hollow.' },
];
// Phase 12 (2.5): the far coral chain's dishes (regions/coral/recipes.js DISHES, each with region 'coral'). RECIPES stays the home sea's
// list exactly (the home tests and the Gullhaven teaching list read it); the region's dishes join it in RECIPES_ALL, which the cook
// lists, the experiment and the cookbook read, and in RECIPE_BY, so a dish learnt there is cooked, kept and sold anywhere.
// Phase 13 (2.5): the cold north's five join them (regions/north/recipes.js DISHES, each with region 'north').
export const REGION_RECIPES = [...CORAL_DISHES, ...NORTH_DISHES];
export const RECIPES_ALL = [...RECIPES, ...REGION_RECIPES];
/** Who teaches what in the region: [{ id: recipe id, teach: person id (the package's people.js) }]. */
export const REGION_TEACH = [...(CORAL_TEACH || []), ...(NORTH_TEACH || [])];
export const RECIPE_BY = Object.fromEntries(RECIPES_ALL.map((r) => [r.id, r]));
export const BUFF_NAME = { breath: 'Longer breath', warmth: 'Warmth in cold water', healing: 'Faster healing', luck: 'Luck with rare fish', all: 'A little of everything' };
// What each cooking place can make. 'home' is the home kitchen on Driftwood Key: every recipe.
export const STATIONS = {
  grill: { name: 'Deck grill', makes: ['grill', 'campfire'] },
  stove: { name: 'Galley stove', makes: ['stove'] },
  campfire: { name: 'Campfire', makes: ['campfire', 'grill'] },
  home: { name: 'Home kitchen', makes: ['grill', 'campfire', 'stove'] },
  hearth: { name: 'Hall hearth', makes: ['grill', 'campfire', 'stove'] },   // Phase 13 (2.5): the hall at Ravenhithe: a fire and a pot, so every kind of dish
};
/** The region's dishes a person teaches: [recipe]. */
export const taughtBy = (personId) => REGION_TEACH.filter((t) => t.teach === personId).map((t) => RECIPE_BY[t.id]).filter(Boolean);
/** Teach a person's dishes to a cookbook record (state.g.cook, in place). Returns the dishes that were new to it. */
export function learnFrom(c, personId) {
  const out = [];
  for (const r of taughtBy(personId)) if (!c.known.includes(r.id)) { c.known.push(r.id); out.push(r); }
  return out;
}
// The fire tab's words (cook panel at a fire).
export const FIRE_TEXT = { tab: 'By the fire', early: 'The fire crackles. It is too early to settle in: come back after dusk.', hint: 'Stay for a story, one a night, or sleep here till dawn.', story: 'Hear a story', sleep: 'Sleep till morning', cook: 'Cook a fish on a stick' };
export const canCookAt = (recipe, station) => !!STATIONS[station] && STATIONS[station].makes.includes(recipe.where);

// ═════════════════════════════ the order posters (phase6-home-market.md section B) ═════════════════════════════
// want: fish (fresh, n of a species), dish (a recipe), good (crafted), loot (a found item). An order whose item is not
// priced in catch.js LOOT_PRICES is not offered. Phase 14 (A-04): the driftwood, swivel, floats, slate and jar rim are the
// beachcombing finds (activities.js FINDS, priced as loot-find-<id>); the draft's slate is the cedar slat, the only flat
// find. A common find is in the pocket, not the bag, and an order takes it from there. Contractions in the draft's lines are written out, as
// the game's text has none (WRITING.md). barter: what the poster gives instead of coins, if the player prefers.
// Phase 9: the Gullhaven posters ask for warm-water catches (Colin: cold-water animals only in the cold kelp water round
// Stillwater Rock): Tamsin's broth takes queen conch, not blue mussels, and Dunstan's niece cleans a lane snapper, not an
// Atlantic mackerel. Saves keep only the poster id, so an order taken before reads the new want.
export const POSTERS = [
  { id: 'tamsin', who: 'Tamsin', want: { fish: 'queenconch', n: 2 }, say: 'I am making broth for the crew coming in on the evening tide.', thanks: 'These will do nicely. I will put the pot on.', barter: ['onion', 'biscuit'] },
  { id: 'perran', who: 'Perran', want: { loot: 'loot-find-forkeddriftwood' }, say: 'I need a short handle for the scraper in the boat shed.', thanks: 'That is straight enough to save me some time with the plane.', barter: ['onion'] },
  { id: 'ruth', who: 'Ruth', want: { dish: 'muttonlime' }, say: 'The oven is full of bread and I would like something for my own supper.', thanks: 'That smells good. Sit a moment while I fetch a plate.', barter: ['onion', 'biscuit'] },
  { id: 'bryok', who: 'Bryok', want: { loot: 'loot-find-brassswivel' }, say: 'The one on my handline has seized with salt.', thanks: 'It still turns. That is more than the old one will do.', barter: ['salt'] },
  { id: 'gwen', who: 'Gwen', want: { good: 'shell' }, say: 'I use the smooth edge of a scallop shell to press a crease into sailcloth.', thanks: 'That edge will do. I will not mind when I drop it.', barter: ['lime'] },
  { id: 'tegen', who: 'Tegen', want: { fish: 'stripedmullet', n: 2 }, say: 'I have got room on the smokehouse rack beside the herring.', thanks: 'Good firm fish. I will hang it while the fire is still low.', barter: ['salt'] },
  { id: 'kenan', who: 'Kenan', want: { loot: 'loot-seaglass' }, say: 'I am showing the keeper\'s children what the surf does to a sharp edge.', thanks: 'The edge is smooth all the way round. They can pass this one about.', barter: ['biscuit'] },
  { id: 'annis', who: 'Annis', want: { dish: 'snapperbroth' }, say: 'I have been on the landing since dawn and the wind is in my coat.', thanks: 'Leave it here by my hands. I will have it while it is hot.', barter: ['chilli', 'onion'] },
  { id: 'hedley', who: 'Hedley', want: { loot: 'loot-find-corknetfloat' }, say: 'One end of my net keeps sinking into the weed.', thanks: 'That will lift it. I will tie it on before the next tide.', barter: ['salt'] },
  { id: 'sowena', who: 'Sowena', want: { loot: 'loot-find-cedarslat' }, say: 'I need something level under the short leg of my barrel stand.', thanks: 'That has stopped the wobble. I can set a full barrel down now.', barter: ['salt'] },
  { id: 'pascoe', who: 'Pascoe', want: { fish: 'tigerprawn', n: 3 }, say: 'The snapper have been taking small bait all week.', thanks: 'These will fit the little hooks. I will keep them in the shade.', barter: ['ice'] },
  { id: 'ysella', who: 'Ysella', want: { loot: 'loot-find-glassnetfloat' }, say: 'I am replacing the one that broke when the old net came ashore.', thanks: 'The glass is sound. I will make a new net to hold it.', barter: ['herbs'] },
  { id: 'morwenna', who: 'Morwenna', want: { dish: 'squidbreadfruit' }, say: 'My sister\'s ferry gets in late and she will have missed supper.', thanks: 'I will cover it with a plate. She can eat as soon as she is in.', barter: ['chilli', 'lime'] },
  { id: 'clemo', who: 'Clemo', want: { loot: 'loot-find-tavarijarrim' }, say: 'I have got a broken handle from the same wreck and want to compare the clay.', thanks: 'There is the same grit in both. I will lay them together.', barter: ['biscuit'] },
  { id: 'dunstan', who: 'Dunstan', want: { fish: 'lanesnapper', n: 1 }, say: 'My niece wants to learn how to clean a fish for supper.', thanks: 'That is a good size for her board. I will sharpen the little knife.', barter: ['onion', 'lime'] },
];
export const POSTER_BY = Object.fromEntries(POSTERS.map((p) => [p.id, p]));

// ═════════════════════════════ pure rules ═════════════════════════════
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const DAY_S = 20 * 60;   // state.js DAY_SECONDS (one in-game day is 20 real minutes)
/** Game time as a day number with a fraction (state.g.day + state.g.time / DAY_SECONDS). */
export const nowOf = (g) => (g.day | 0) + (g.time || 0) / DAY_S;
const itemAt = (it) => (it.caughtDay | 0) + (it.caughtTime || 0) / DAY_S;
const minToDays = (m) => m * 60 / DAY_S;

/** A fresh save record for state.g.cook. */
/** Every market that buys fish and keeps its own moving prices and reputation (state.g.cook.mk, rep, sold): the Driftwood Key stall,
 *  the Gullhaven quay market, and (Phase 14, SH-01) the five island trade counters, under their economy.js ids. */
export const FISH_MARKETS = ['home', 'gull', 'atoll', 'volcano', 'mangrove', 'cays', 'whalebone'];
const perMarket = (v) => Object.fromEntries(FISH_MARKETS.map((m) => [m, typeof v === 'function' ? v() : v]));
export function emptyCook() {
  return { v: 1, pantry: {}, dishes: [], known: RECIPES.filter((r) => r.start).map((r) => r.id), goods: {},
    buff: { main: null, side: null }, mk: perMarket(() => ({})), rep: perMarket(0), sold: perMarket(0),
    orders: { act: [], done: [] }, reg: { n: {}, best: {}, day: {}, pend: [], paid: 0, res: 0, rn: 0 } };
}
/** Bring any save record to the current shape (in place where it can). */
export function cleanCook(c) {
  const e = emptyCook();
  if (!c || typeof c !== 'object' || c.v !== 1) return e;
  for (const k of Object.keys(e)) if (typeof c[k] !== typeof e[k] || (Array.isArray(e[k]) !== Array.isArray(c[k])) || c[k] === null && e[k] !== null) c[k] = e[k];
  if (!c.buff || typeof c.buff !== 'object') c.buff = e.buff;
  for (const m of FISH_MARKETS) { if (!c.mk[m] || typeof c.mk[m] !== 'object') c.mk[m] = {}; if (!Number.isFinite(c.rep[m])) c.rep[m] = 0; if (!Number.isFinite(c.sold[m])) c.sold[m] = 0; }
  for (const k of ['n', 'best', 'day']) if (!c.reg[k] || typeof c.reg[k] !== 'object') c.reg[k] = {};
  if (!Array.isArray(c.reg.pend)) c.reg.pend = [];
  for (const k of ['paid', 'res', 'rn']) if (!Number.isFinite(c.reg[k])) c.reg[k] = 0;
  if (!Array.isArray(c.orders.act)) c.orders.act = []; if (!Array.isArray(c.orders.done)) c.orders.done = [];
  c.known = c.known.filter((id) => RECIPE_BY[id]); for (const r of RECIPES) if (r.start && !c.known.includes(r.id)) c.known.push(r.id);
  c.dishes = c.dishes.filter((d) => d && RECIPE_BY[d.r]);
  return c;
}

// ---- freshness ----
/** Freshness 1..floor of a bag or hold item at game time `now` (days): by food group, with ice packs and preserving. */
export function freshnessAt(item, now) {
  if (!item || item.loot) return 1;
  const floor = COOK.spoil.floor;
  if (item.pres && COOK.preserve[item.pres]) {
    const P = COOK.preserve[item.pres], age = Math.max(0, now - (item.presAt ?? now));
    const f0 = Number.isFinite(item.presF) ? item.presF : 1;
    return Math.max(floor, f0 - Math.max(0, age - P.keep) * P.decay);
  }
  const S = COOK.spoil[groupOf(item.speciesId)] || COOK.spoil.white;
  const t0 = itemAt(item); let age = Math.max(0, now - t0);
  if (Number.isFinite(item.iceAt) && Number.isFinite(item.iceUntil)) {
    const a = Math.max(t0, item.iceAt), b = Math.min(now, item.iceUntil);
    if (b > a) age -= (1 - COOK.ice.rate) * (b - a);
  }
  return Math.max(floor, 1 - Math.max(0, age - S.hold) * S.rate);
}
/** Ice needed to pack these items (one per COOK.ice.kgPerIce kg, at least one). */
export const iceFor = (items) => Math.max(1, Math.ceil(items.reduce((a, f) => a + (f.weight || 0), 0) / COOK.ice.kgPerIce));
/** Pack items in ice at `now`: they age slowly for COOK.ice.days. A fish already on ice gets a fresh pack. */
export function packIce(items, now) {
  for (const f of items) { if (f.loot || f.pres) continue; const from = Number.isFinite(f.iceUntil) && f.iceUntil > now ? f.iceAt : now; f.iceAt = from; f.iceUntil = now + COOK.ice.days; }
}
/** Can this item be preserved this way? Returns null when it can, else the reason in a plain sentence. */
export function preserveCheck(item, how, now) {
  if (!item || item.loot) return 'Only fish can be preserved.';
  if (item.pres) return `It is already ${PRES_WORD[item.pres]}.`;
  if (!keepWays(item.speciesId).includes(how)) return `${item.name} is not ${PRES_WORD[how]}: ${isFood(item.speciesId) ? 'it keeps on ice only' : 'it is not kept for food'}.`;
  const f = freshnessAt(item, now);
  if (f < COOK.preserve.minFresh) return `${item.name} is too far gone to keep: preserve fish while they are fresh.`;
  return null;
}
export const PRES_WORD = { salt: 'salted', smoke: 'smoked', dry: 'dried', ice: 'on ice' };
export const saltFor = (item, how) => { const k = COOK.preserve[how]?.saltKg || 0; return k ? Math.max(1, Math.ceil((item.weight || 0) / k)) : 0; };
/** Preserve an item in place (salt, smoke or dry) at `now`, made at market `where`. */
export function preserveItem(item, how, now, where = 'home') {
  item.presF = Math.max(COOK.preserve.minFresh, freshnessAt(item, now));
  item.pres = how; item.presAt = now; item.presWhere = where; delete item.iceAt; delete item.iceUntil;
  item.name = `${how === 'salt' ? 'Salted' : how === 'smoke' ? 'Smoked' : 'Dried'} ${lowerName(item.name)}`;
  return item;
}
const PROPER = /^(Atlantic|Pacific|California|Nassau|Napoleon|Spanish|Humboldt|European|Moorish|Dungeness|Banggai|Caribbean|American|Japanese|Mediterranean|Ember|Old|Pale|Kelp|Moonfish)\b/;
export const lowerName = (s) => (PROPER.test(s) || !/^[A-Z][a-z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
/** The value factor of a preserved item at market m: the preserving multiplier, and more away from where it was made. */
export function presMult(item, m) {
  if (!item || !item.pres) return 1;
  const P = COOK.preserve[item.pres]; if (!P) return 1;
  return P.mult * (Number.isFinite(item.presK) ? clamp(item.presK, 1, 1.12) : 1) * (item.presWhere && item.presWhere !== m ? COOK.preserve.away : 1);
}

// ---- moving prices ----
/** The supply factor of a line at market mk (its record { line: [pressure, day] }) at `now`, in [min, max]. */
export function supplyMult(mk, line, now) {
  const r = mk && mk[line]; if (!r) return 1;
  const p = r[0] * Math.exp(-COOK.supply.recover * Math.max(0, now - r[1]));
  return clamp(1 - COOK.supply.perItem * p, COOK.supply.min, COOK.supply.max);
}
/** n items of a line sold at `now`: the pressure grows (after decaying to now). */
export function addSupply(mk, line, n, now) {
  const r = mk[line], p = r ? r[0] * Math.exp(-COOK.supply.recover * Math.max(0, now - r[1])) : 0;
  const cap = (1 - COOK.supply.min) / COOK.supply.perItem + 10;   // beyond this the factor is at its floor anyway
  mk[line] = [Math.min(cap, p + n), now];
  for (const k in mk) if (mk[k][0] * Math.exp(-COOK.supply.recover * (now - mk[k][1])) < 0.05) delete mk[k];   // forget recovered lines
}
/** The quay market's daily swing for a line, 1 +/- COOK.swing (seeded by the day). */
export function daySwing(line, day) {
  let s = (Math.imul((day | 0) + 29, 374761393) + Math.imul(hashStr(line), 668265263)) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
  return 1 - COOK.swing + 2 * COOK.swing * (s / 4294967296);
}
export const repTier = (rep) => { let t = 0; for (let i = 0; i < COOK.rep.at.length; i++) if (rep >= COOK.rep.at[i]) t = i; return t; };
export const REP_NAMES = ['New face at the stalls', 'Regular seller', 'Trusted supplier', 'Favourite of the market'];
/** Base coin value of a fish item (no freshness or swing): base + perKg x weight from the price tables. */
export function fishBase(item) {
  const p = ZONE_PRICES[item.speciesId] || LOOT_PRICES[item.speciesId] || LEGACY[item.speciesId] || { base: 5, perKg: 1 };
  return p.base + p.perKg * (item.weight || 0);
}
const LEGACY = { sardine: { base: 2, perKg: 18 }, clownfish: { base: 7, perKg: 60 }, snapper: { base: 12, perKg: 6.5 }, tuna: { base: 35, perKg: 1.5 } };   // market.js PRICES (that module needs three.js)
/** The full factor a market m applies to an item over the Driftwood Key stall's own rule: taste, supply, reputation, preserving. */
export function marketFactor(c, item, m, now) {
  const tasteK = (COOK.taste[m] || COOK.taste.home)[groupOf(item.speciesId)] ?? 1;
  return (item.loot ? 1 : tasteK) * supplyMult(c.mk[m], item.speciesId, now) * (1 + COOK.rep.bonus[repTier(c.rep[m] || 0)]) * presMult(item, m);
}
/** Coins for a sale recorded at market m: supply pressure and reputation (one point per COOK.rep.perCoins coins). */
export function recordSale(c, m, lines, coins, now) {
  for (const [line, n] of lines) addSupply(c.mk[m], line, n, now);
  const before = c.sold[m] || 0; c.sold[m] = before + coins;
  c.rep[m] = (c.rep[m] || 0) + Math.floor(c.sold[m] / COOK.rep.perCoins) - Math.floor(before / COOK.rep.perCoins);
}

// ---- Phase 14 (SH-01, SH-02): one rule for every fish buyer but the Driftwood Key stall (market.js has its own) ----
/** The daily swing of a species at market m: the quay market's own (as before), and each island counter its own day. */
export const swingAt = (m, speciesId, day) => daySwing(m === 'gull' ? speciesId : speciesId + '@' + m, day);
/** Does market m (a FISH_MARKETS id other than 'home') buy this item? Fish, fresh or preserved, with a price; not finds, not a fish
 *  only the catch register pays for. */
export const buysFish = (item) => !!item && !item.loot && !RELEASE_ONLY.has(item.speciesId) && fishBase(item) > 0;
/**
 * What market m pays for these items, sold in this order, each one priced at the supply the ones before it left (so the quote on a
 * "Sell all" button is what you get). -> { units: [coins], total }. Reputation is read once: it moves after the sale.
 */
export function fishQuote(c, m, items, now, day, freshOf = (f) => freshnessAt(f, now)) {
  const T = COOK.taste[m] || COOK.taste.home, repK = 1 + COOK.rep.bonus[repTier((c && c.rep && c.rep[m]) || 0)], mk = (c && c.mk && c.mk[m]) || {};
  const extra = new Map(), units = [];
  for (const f of items) {
    const k = f.speciesId, done = extra.get(k) || 0, r = mk[k];
    const p = (r ? r[0] * Math.exp(-COOK.supply.recover * Math.max(0, now - r[1])) : 0) + done;
    const sm = clamp(1 - COOK.supply.perItem * p, COOK.supply.min, COOK.supply.max);
    units.push(Math.max(1, Math.round(fishBase(f) * freshOf(f) * swingAt(m, k, day) * (f.loot ? 1 : T[groupOf(k)] ?? 1) * sm * repK * presMult(f, m))));
    extra.set(k, done + 1);
  }
  return { units, total: units.reduce((a, b) => a + b, 0) };
}
/** Fish in the order a buyer takes them: the least fresh first (Sell one sells the fish that would lose its value soonest). */
export const leastFreshFirst = (items, freshOf) => items.slice().sort((a, b) => freshOf(a) - freshOf(b));
/**
 * Sell these items (from the bag or the hold) to market m at fishQuote's prices: they leave the bag and hold, the coins are paid, the
 * sale is counted, and state 'sold' (items, m, coins) moves that market's prices and reputation (createCooking listens). -> { ok, n, total, units, reason? }
 */
export function sellFishAt(state, m, items, freshOf = null) {
  if (!items.length) return { ok: false, n: 0, total: 0, units: [], reason: 'There is nothing to sell.' };
  const c = (state.g.cook = cleanCook(state.g.cook)), now = nowOf(state.g), fr = freshOf || ((f) => (state.freshness ? state.freshness(f) : freshnessAt(f, now)));
  const held = new Set([...(state.g.bag || []), ...(state.g.hold || [])].map((f) => f.id));
  if (!items.every((f) => held.has(f.id))) return { ok: false, n: 0, total: 0, units: [], reason: 'Those fish are no longer in your bag or hold.' };
  const q = fishQuote(c, m, items, now, state.g.day, fr);
  const n = state.removeFish(items.map((f) => f.id));
  state.addMoney(q.total);
  const st = state.g.stats; st.sold = (st.sold ?? 0) + n; st.earned = (st.earned ?? 0) + q.total;
  if (state.emit) state.emit('sold', items, m, q.total);
  if (state.save) state.save();
  return { ok: true, n, total: q.total, units: q.units };
}

// ---- cooking ----
/** Quality from where the cook took it off the heat (x: 0..1 along the bar). */
export function qualityFromTiming(x) {
  const T = COOK.timing;
  if (!(x >= 0)) return T.burnt;
  if (x >= T.burn) return T.burnt;
  if (x >= T.sweet0 && x <= T.sweet1) return T.best;
  if (x < T.sweet0) return clamp(T.edge * (x / T.sweet0) + 0.25 * (x / T.sweet0) ** 4, 0.5, T.edge + 0.25);   // underdone: up to 1 near the sweet spot
  return T.edge + (T.best - T.edge) * (1 - (x - T.sweet1) / (T.burn - T.sweet1)) * 0.5;   // a little over
}
/** Does a fish item suit a recipe's fish slot? Returns 0 (no), 1 (the named fish) or COOK.subQuality (same group, small dishes). */
export function fishFit(recipe, item, slot = 'fish') {
  if (!item || item.loot || !isFood(item.speciesId)) return 0;
  if (slot === 'fish' && recipe.pres && item.pres !== recipe.pres) return 0;
  if (slot === 'fish' && !recipe.pres && item.pres && item.pres !== 'salt') return 0;   // fresh dishes want fresh fish (salt fish soaks back)
  if (slot === 'fish' && recipe.any) return 1;
  const list = recipe[slot] || [];
  if (list.includes(item.speciesId)) return 1;
  if (slot === 'fish' && recipe.group && recipe.str === 'small' && groupOf(item.speciesId) === recipe.group && !item.pres) return COOK.subQuality;
  return 0;
}
/** What a recipe needs that is missing: { fish, fish2, extras: [[id, short]] } (empty when it can be cooked). */
export function missingFor(recipe, pantry, items) {
  const out = { fish: !recipe.drink && !items.some((f) => fishFit(recipe, f, 'fish') > 0), fish2: !!recipe.fish2 && !items.some((f) => fishFit(recipe, f, 'fish2') > 0), extras: [] };
  for (const [id, n] of Object.entries(recipe.extras)) if ((pantry[id] || 0) < n) out.extras.push([id, n - (pantry[id] || 0)]);
  return out;
}
export const canMake = (recipe, pantry, items) => { const m = missingFor(recipe, pantry, items); return !m.fish && !m.fish2 && !m.extras.length; };
/** Pick the fish for a recipe from items: one of the species `want` when it will do at all (a side quest's), else the best fit, then the freshest. Returns { a, b, fit } or null. */
export function pickFish(recipe, items, freshOf, want = '') {
  if (recipe.drink) return { a: null, b: null, fit: 1 };   // Phase 13 (2.5): a hot drink takes no fish
  const best = (slot, skip) => { let o = null, ok = 0, of = -1; for (const f of items) { if (f === skip) continue; const k = fishFit(recipe, f, slot), fr = freshOf(f); if (k > ok || (k === ok && k > 0 && fr > of)) { o = f; ok = k; of = fr; } } return o ? { f: o, k: ok } : null; };
  const w = want ? items.filter((f) => f.speciesId === want && fishFit(recipe, f) > 0).sort((p, q) => freshOf(q) - freshOf(p))[0] : null;
  const a = w ? { f: w, k: fishFit(recipe, w) } : best('fish'); if (!a) return null;
  const b = recipe.fish2 ? best('fish2', a.f) : null; if (recipe.fish2 && !b) return null;
  return { a: a.f, b: b ? b.f : null, fit: a.k };
}
/** How a dish of quality q came out, in words. */
export const cookedWord = (q) => (q >= 1.1 ? 'just right' : q >= 0.9 ? 'well' : q >= 0.7 ? 'not quite right' : 'burnt at the edges');
/** Value in coins of a dish of quality q made with fish worth fishValue coins. */
export const dishValue = (recipe, q, fishValue) => Math.max(1, Math.round((recipe.drink ? 4 : COOK.dish.base[recipe.str] + COOK.dish.fishK * fishValue) * q));   // (a hot drink is worth about its berries)
/** Experiment: the recipe this combination makes (fish species, sorted extras), or null. */
export function matchRecipe(speciesId, extras, pres = null, second = null) {
  const set = [...extras].sort().join(',');
  for (const r of RECIPES_ALL) {
    if (r.any || r.drink) continue;
    if (Object.keys(r.extras).sort().join(',') !== set) continue;
    const it = { speciesId, pres, weight: 1 };
    if (!r.fish.includes(speciesId) || fishFit(r, it) !== 1) continue;
    if (r.fish2 && !(second && r.fish2.includes(second))) continue;
    return r;
  }
  return null;
}

/** The meal entry for modes.eat(): { food, water, rest, name, recipe, quality, strength }. */
export function mealOf(recipe, q) {
  const F = recipe.any ? COOK.fill.broth : COOK.fill[recipe.str], k = clamp(q, 0.5, 1.15), out = { name: lowerName(recipe.name), recipe: recipe.id, quality: q, strength: recipe.str };
  for (const m of ['food', 'water', 'rest']) out[m] = Math.round((F[m] || 0) * k);
  return out;
}

// ---- buffs ----
/** Eat a dish: its buff becomes the main one; an active main of another kind stays on as the small side buff. */
export function eatDish(c, recipe, q, now) {
  const mins = recipe.min * clamp(q, 0.5, 1.2);
  const B = c.buff, old = B.main;
  if (recipe.buff === 'all') { B.side = { k: 'all', s: 'small', until: now + minToDays(Math.min(COOK.buff.sideMaxMin, mins)) }; return B; }
  if (old && old.until > now && old.k !== recipe.buff) B.side = { k: old.k, s: 'small', until: Math.min(old.until, now + minToDays(COOK.buff.sideMaxMin)) };
  else if (B.side && B.side.k === recipe.buff) B.side = null;
  B.main = { k: recipe.buff, s: recipe.str, until: Math.max(old && old.k === recipe.buff && old.s === recipe.str ? old.until : 0, now + minToDays(mins)) };
  return B;
}
/** The strength of a buff kind now, as its effect number (0 or 1 when off): main at full strength, side at COOK.buff.side. */
export function buffAmount(c, kind, now, table) {
  const B = c.buff, T = table || COOK.buff[kind], none = kind === 'luck' ? 1 : 0;
  if (!T) return none;
  let v = none;
  const add = (b, share) => { if (!b || b.until <= now || (b.k !== kind && b.k !== 'all')) return; const x = T[b.s] ?? 0; v = kind === 'luck' ? Math.max(v, 1 + (x - 1) * share) : v + x * share; };
  add(B.main, 1); add(B.side, B.side && B.side.k === 'all' ? COOK.buff.side * 0.5 : COOK.buff.side);
  return v;
}
/** Minutes of real time left on a buff (0 when off). */
export const buffMinutes = (b, now) => (b && b.until > now ? (b.until - now) * DAY_S / 60 : 0);

// ---- orders ----
/** Is a poster's want something the game has? (A loot item must be priced in catch.js.) */
export const posterLive = (P) => (P.want.loot ? !!LOOT_PRICES[P.want.loot] : P.want.dish ? !!RECIPE_BY[P.want.dish] : P.want.good ? !!GOODS_BY[P.want.good] : !!BY_ID.get(P.want.fish));
/** The posters offered at the quay on a day (seeded, so the same day gives the same posters). */
export function postersFor(day, skip = []) {
  const rng = mulberry(hashStr('posters') ^ Math.imul((day | 0) + 7, 2654435761));
  const pool = POSTERS.filter((P) => posterLive(P) && !skip.includes(P.id));
  const out = [];
  while (pool.length && out.length < COOK.order.offered) out.push(pool.splice(Math.floor(rng() * pool.length) % pool.length, 1)[0]);
  return out;
}
const typicalKg = (id) => { const e = BY_ID.get(id); if (!e) return 1; const s = sizeOf(e), L = (s[0] + s[1]) / 2; return kOf(e) * L * L * L; };
/** The coin value an order pays (before choosing barter). */
export function orderValue(P) {
  const W = P.want; let v = 0;
  if (W.fish) v = fishBase({ speciesId: W.fish, weight: typicalKg(W.fish) }) * (W.n || 1);
  else if (W.dish) { const r = RECIPE_BY[W.dish]; v = dishValue(r, 1, r.fish.length ? fishBase({ speciesId: r.fish[0], weight: typicalKg(r.fish[0]) }) : 5); }
  else if (W.good) v = COOK.goods[W.good] || 5;
  else if (W.loot) v = (LOOT_PRICES[W.loot] || { base: 10 }).base;
  return Math.max(COOK.order.min, Math.round(v * COOK.order.mult));
}
/** The barter goods for an order: pantry items worth COOK.order.barter x the coin pay, split over the poster's list. */
export function orderBarter(P) {
  const worth = orderValue(P) * COOK.order.barter, out = {};
  const ids = P.barter.filter((id) => COOK.pantry[id]);
  ids.forEach((id, i) => { const share = worth / ids.length; out[id] = Math.max(1, Math.round(share / COOK.pantry[id])); });
  return out;
}
/** Which bag, hold or kitchen things fill an order: { ok, take: { items: [], dishes: [], goods: n } , have, need }. */
export function orderFill(P, c, items, freshOf, pocket = null) {
  const W = P.want, need = W.n || 1;
  // a common beach find lives in the pocket (activities.js state.g.activities.pocket, by find id): the order takes it from there first
  const pk = W.loot && pocket && /^loot-find-/.test(W.loot) ? Math.max(0, pocket[W.loot.slice(10)] | 0) : 0;
  if (pk) { const ok = items.filter((f) => f.speciesId === W.loot), p = Math.min(pk, need); return { ok: pk + ok.length >= need, have: pk + ok.length, need, take: { pocket: p, items: ok.slice(0, need - p) } }; }
  if (W.fish) { const ok = items.filter((f) => f.speciesId === W.fish && !f.pres && !f.loot && freshOf(f) >= COOK.order.fresh); return { ok: ok.length >= need, have: ok.length, need, take: { items: ok.slice(0, need) } }; }
  if (W.loot) { const ok = items.filter((f) => f.speciesId === W.loot); return { ok: ok.length >= need, have: ok.length, need, take: { items: ok.slice(0, need) } }; }
  if (W.dish) { const ok = c.dishes.filter((d) => d.r === W.dish); return { ok: ok.length >= need, have: ok.length, need, take: { dishes: ok.slice(0, need) } }; }
  if (W.good) { const n = c.goods[W.good] || 0; return { ok: n >= need, have: n, need, take: { goods: need } }; }
  return { ok: false, have: 0, need, take: {} };
}

// ---- the catch register ----
/** A record for the register: returns the coins it will pay (0 if not a register species). Adds it to c.reg.pend. */
export function registerRecord(c, speciesId, cm, day) {
  if (!onRegister(speciesId)) return 0;
  const R = c.reg, e = BY_ID.get(speciesId), first = COOK.register[e?.rarity] ?? COOK.register.common;
  const n = R.n[speciesId] | 0;
  let pay;
  if (!n) pay = first;
  else if (R.day[speciesId] === day) pay = 0;                   // one paid record a day per species after the first
  else pay = Math.round(first * COOK.register.repeat);
  if (n && cm > (R.best[speciesId] || 0)) pay += Math.round(first * COOK.register.longer);
  R.n[speciesId] = n + 1; R.best[speciesId] = Math.max(R.best[speciesId] || 0, cm);
  if (pay > 0) { R.day[speciesId] = day; R.pend.push([speciesId, cm, day, pay]); }
  return pay;
}
/** Research pay from the naturalist (wildlife.js photographs and rescues): recorded in the register. Returns the coins. */
export function researchRecord(c, { coins } = {}) {
  const n = Math.max(0, Math.round(+coins || 0)); if (!n) return 0;
  c.reg.res += n; c.reg.rn += 1; c.reg.paid += n;
  return n;
}
/** Hand the pending records to the scientist: returns the coins and clears them. */
export function registerClaim(c) { let t = 0; for (const p of c.reg.pend) t += p[3]; c.reg.pend = []; c.reg.paid += t; return t; }

// ---- crafting: other uses ----
/** What trimming a whole fish gives: { bait (strips for the tackle box), oil, leather, shell, compost, bone }. */
export function trimYield(item) {
  const out = {}; if (!item || item.loot) return out;
  const u = usesFor(item.speciesId), kg = item.weight || 0, T = COOK.trim;
  if (u.includes('bait')) out.bait = clamp(Math.round(kg * T.baitPerKg), T.baitMin, T.baitMax);
  if (u.includes('oil')) out.oil = Math.max(1, Math.floor(kg / T.oilKg));
  if (u.includes('leather') && kg >= T.leatherKg * 0.5) out.leather = Math.max(1, Math.floor(kg / T.leatherKg));
  if (u.includes('shell')) out.shell = 1;
  if (u.includes('compost')) out.compost = 1;
  if (u.includes('bone')) out.bone = 1;
  return out;
}
/** Trimmings left over when a fish is cooked: a little bait from fish that make bait, the shells of shellfish. */
export function scrapYield(item) {
  const y = trimYield(item), out = {};
  if (y.bait) out.bait = Math.max(1, Math.floor(y.bait / 3));
  for (const k of ['shell', 'compost', 'bone']) if (y[k]) out[k] = y[k];
  return out;
}

// ═════════════════════════════ freshness in the game ═════════════════════════════
/** Replace state.freshness with freshnessAt (call before shipyard.js wraps it). Also state.valueMult and state.unsellable. */
export function installFreshness(state) {
  state.freshness = (item) => freshnessAt(item, nowOf(state.g));
  const cook = () => (state.g.cook = cleanCook(state.g.cook));
  // market.js asks these: the Driftwood Key stall's extra factor for an item, and fish it must not buy
  state.valueMult = (item, m = 'home') => marketFactor(cook(), item, m, nowOf(state.g));
  state.unsellable = (item) => !!item && RELEASE_ONLY.has(item.speciesId);
}

// ═════════════════════════════ the game: panels, stations, buffs ═════════════════════════════
export function createCooking({ state, player, world, market, town, danger, home, yard, camera, activities } = {}) {
  const C = () => { const c = cleanCook(state.g.cook); state.g.cook = c; return c; };
  const now = () => nowOf(state.g);
  const homeHas = (k) => { const H = home || window.__tw?.home; if (H && typeof H.has === 'function') return (HOME_IDS[k] || [k]).some((id) => { try { return !!H.has(id); } catch (e) { return false; } }); return !!HOME_STUB[k]; };
  const normalMode = () => { const m = state.g.mode; return !(m === 'survival' || (m && m.id === 'survival')); };   // modes.js: state.g.mode = { id }
  const fresh = (f) => state.freshness(f);
  const say = (text) => { if (player && player.say) player.say(text, player._t); };
  const price = (f) => (market && market.price ? market.price(f) : Math.round(fishBase(f) * fresh(f)));

  // ---- where the player is: which market counts as "here" for preserving ----
  const gullAt = () => { const L = town && town.layout; return L ? { x: L.quay.root.x, z: L.quay.root.z } : null; };
  function hereMarket() {
    const p = player && player.position; if (!p) return 'home';
    const g = gullAt(); if (g && Math.hypot(p.x - g.x, p.z - g.z) < 1500) return 'gull';
    const d = world && world.dock; if (d && Math.hypot(p.x - d.x, p.z - d.zroot) < 1500) return 'home';
    return 'sea';
  }

  /** Where a preserved good is made, for the away bonus (presMult): 'gull' at Gullhaven, the region's own id away from home (hereMarket reads
   *  home coordinates, so it is not asked there), else 'home'. Goods made in a region sell for more at Gullhaven or Driftwood Key. */
  const madeAt = () => (!isHome() ? REGION.id : hereMarket() === 'gull' ? 'gull' : 'home');

  // ---- buffs in the game ----
  const baseStat = state.stat;
  const inCold = () => { const p = player && player.position; if (!p) return false; { const w = window.__tw && window.__tw.cold; if (w && w.temp !== null && w.temp !== undefined && w.temp < WARM_AT) return true; }   // Phase 13: a region with cold water (coldwater.js temp) is cold anywhere in it
     return (isHome() && (p.z > 3600 || Math.hypot(p.x - 700, p.z - 5700) < 2400)) || p.y < -COOK.buff.coldDepth; };   // Phase 14: the home sea's cold north, by its coordinates; any other region says its own climate (cold.temp)
  state.stat = (name) => {
    const v = baseStat(name);
    if (!normalMode()) return v;
    if (name === 'breathSeconds') { const c = state.g.cook; if (!c || !c.buff) return v; const n = now(); return v + buffAmount(c, 'breath', n) + (inCold() ? buffAmount(c, 'warmth', n) : 0); }
    if (name === 'swimSpeed') { const c = state.g.cook; if (!c || !c.buff || !inCold()) return v; return v * (1 + buffAmount(c, 'warmth', now(), COOK.buff.warmthSwim)); }
    return v;
  };
  let biteHooks = null;
  const myWeight = (sp, x, z, water) => {
    let w = myWeight.inner ? myWeight.inner(sp, x, z, water) : 1;
    if (normalMode() && sp && sp.rarity && sp.rarity !== 'common') { const c = state.g.cook; if (c && c.buff) w *= buffAmount(c, 'luck', now()); }
    return w;
  };
  // Chain into fishing.js BITE_HOOKS.weight. Other modules (events.js) chain themselves on top and self-heal by stepping
  // back in front, so this one goes in at the bottom of the chain, just above the plain hook (rarity.js), and never in
  // front of a chained wrapper: that would make a loop.
  myWeight.inner = null;
  const inChain = (f) => { for (let k = 0; f && k < 32; k++, f = f.inner) if (f === myWeight) return true; return false; };
  const chainLuck = () => {
    if (!biteHooks || inChain(biteHooks.weight)) return;
    let prev = null, f = biteHooks.weight;
    for (let k = 0; f && 'inner' in f && k < 32; k++) { prev = f; f = f.inner; }
    myWeight.inner = f || null;
    if (prev) prev.inner = myWeight; else biteHooks.weight = myWeight;
  };
  import('./fishing.js').then((m) => { if (m.BITE_HOOKS) { biteHooks = m.BITE_HOOKS; chainLuck(); } }).catch(() => {});

  // ---- the register: records as the fish land ----
  state.on('catch', (item) => {
    if (!item || !onRegister(item.speciesId)) return;
    const cm = Math.round((item.length || 0) * 100), pay = registerRecord(C(), item.speciesId, cm, state.g.day);
    if (RELEASE_ONLY.has(item.speciesId)) {
      // measured, looked at and let go
      queueMicrotask(() => { if (state.removeFish([item.id])) { const st = state.g.stats; st.released = (st.released | 0) + 1; say(`You measure the ${lowerName(item.name)} (${cm} cm) and let it go.${pay ? ` The scientist's register will pay ${pay} coins for the record.` : ''}`); state.emit('change'); } });   // after catch.js's add() has shown where the fish went
    } else if (pay) setTimeout(() => say(`Recorded for the scientist's catch register: ${pay} coins at the quay market in Gullhaven.`), 3000);
  });

  // fish let go without entering the bag (catch.js addReleased): a measured release still makes its record
  state.on('released', (e) => {
    if (!e || !e.photo || !onRegister(e.speciesId)) return;
    const cm = Math.round((e.length || 0) * 100), pay = registerRecord(C(), e.speciesId, cm, state.g.day);
    if (pay) setTimeout(() => say(`Recorded for the scientist's catch register: ${pay} coins at the quay market in Gullhaven.`), 3000);
  });
  // the naturalist's research pay (wildlife.js): paid at once, recorded in the register
  function payResearch(o = {}) { const n = researchRecord(C(), o); if (n) { state.addMoney(n); state.emit('change'); } return n; }

  // ---- the panel ----
  injectCss(); ensureShopCss(typeof document !== 'undefined' ? document : null);
  const root = document.createElement('div'); root.className = 'twm-root twc-root';
  root.innerHTML = '<div class="twm-panel twc-panel" role="dialog" aria-label="Cooking and trade"></div>';
  const panel = root.firstChild;
  let isOpen = false, ctx = null, tab = '', note = '', noteBad = false, cookRun = null, sel = null, unsub = null, confirmAll = false;
  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
  root.addEventListener('keydown', (e) => e.stopPropagation());
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { act(b.dataset.act, b.dataset); return; } if (e.target === root) close(); });
  root.addEventListener('change', (e) => { const b = e.target.closest('[data-pick]'); if (b) { toggleExtra(b.dataset.pick, b.checked); } });
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Space' && cookRun) { if (!e.repeat) takeOff(); e.preventDefault(); e.stopImmediatePropagation(); return; }   // key-ok: the cooking panel's own key
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); } else panelKeys(e, panel);
    e.stopImmediatePropagation();
  }, true);

  /** Open the panel. kind: 'station' (with station: grill | stove | campfire | home | smoker) or 'quay' (Gullhaven).
   *  opts.only: one tab by itself, under its own name (the catch register, at Dr Quayle's table in the museum).
   *  opts.fire: opened at a fire (the Driftwood Key fire, a beach fire): the panel adds the fire tab, with the night's story and sleep. */
  function open(kind, station, opts = {}) {
    if (isOpen) close();
    // Phase 13 (2.5): 'racks' (Ravenhithe's drying racks) is a station that only dries, as 'smoker' (the smokehouse there too) only smokes
    ctx = { kind, station, at: station, only: (opts && opts.only) || null, fire: !!(opts && opts.fire), aboard: !!(opts && opts.aboard), smoker: station === 'smoker' || (station === 'home' && homeHas('smokehouse')), rack: station === 'racks' || (station === 'home' && homeHas('rack')) };
    if (station === 'smoker' || station === 'racks') ctx.station = null;
    if (station === 'racks') ctx.title = 'The drying racks';
    tab = ctx.only || (kind === 'quay' ? 'sell' : station === 'smoker' || station === 'racks' ? 'keep' : ctx.fire && fireHooks() && fireHooks().evening() ? 'fire' : 'cook'); note = ''; noteBad = false; sel = null;
    isOpen = true; pauseHold(state, 'cooking', () => isOpen);
    shown = ''; purse.set(state.g.money); document.body.appendChild(root); render(); focusFirst(panel, '[data-act="sell-all"]') || focusFirst(panel, '[role="tab"].on') || focusFirst(panel);
    unsub = state.on('change', () => { if (isOpen && !cookRun) render(); });
    return true;
  }
  function close() {
    if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'cooking'); if (cookRun) { cancelAnimationFrame(cookRun.raf); cookRun = null; }
    if (unsub) { unsub(); unsub = null; }
  }
  // the fire's own doings (activities.js api.fire): the night's story and sleep
  const fireHooks = () => { const A = activities || window.__tw?.activities; return A && A.fire ? A.fire : null; };
  const items = () => [...state.g.bag, ...(boatNear() ? state.g.hold : [])];
  // the hold is in reach aboard (the galley's grill, stove and smoker) or with the boat within 40 m of you; on land that includes
  // Ravenhithe's smokehouse and racks (A-07: they used to count as aboard, so the hold could be smoked or dried from the town)
  const boatNear = () => { if (!ctx) return false; if (ctx.aboard || (ctx.kind === 'station' && (ctx.at === 'grill' || ctx.at === 'stove'))) return true; const b = window.__tw?.boat, p = player && player.position; return !!(b && p && Math.hypot(b.position.x - p.x, b.position.z - p.z) < 40); };
  const setNote = (t, bad = false) => { note = t; noteBad = bad; };
  const fmt = (n) => `${fmtCoins(n)} coin${n === 1 ? '' : 's'}`;
  const pname = (id) => (PANTRY_BY[id] ? PANTRY_BY[id].name : id);
  const plist = (o) => Object.entries(o).map(([id, n]) => `${n > 1 ? n + ' x ' : ''}${lowerName(pname(id))}`).join(', ');

  function act(a, d) {
    const c = C(), n = now();
    if (a === 'close') return close();
    if (a === 'tab') { tab = d.tab; note = ''; sel = null; confirmAll = false; return render(); }
    if (a === 'cook') return startCook(d.id);
    if (a === 'take') return takeOff();
    if (a === 'eat') { const i = +d.i, D = c.dishes[i]; if (D) { c.dishes.splice(i, 1); eat(D); } return render(); }
    if (a === 'buy') { const id = d.id, k = +(d.n || 1), cost = COOK.pantry[id] * k; if (state.g.money < cost) setNote(`Not enough money: ${k} ${lowerName(pname(id))} costs ${fmt(cost)} and you have ${state.g.money}.`, true); else { state.addMoney(-cost); c.pantry[id] = (c.pantry[id] || 0) + k; setNote(`Bought ${k} x ${lowerName(pname(id))}.`); state.save(); } return render(); }
    if (a === 'ice') { const it = items().filter((f) => !f.loot && !f.pres && isFood(f.speciesId)); if (!it.length) setNote('Nothing fresh to pack in ice.', true); else { const need = iceFor(it); if ((c.pantry.ice || 0) < need) setNote(`Packing ${it.length} fish takes ${need} ice and you have ${c.pantry.ice || 0}. The quay market in Gullhaven sells ice.`, true); else { c.pantry.ice -= need; packIce(it, n); setNote(`Packed ${it.length} fish in ${need} ice. They keep much longer for a day.`); state.save(); } } return render(); }
    if (a === 'pres') return preserve(+d.id, d.how);
    if (a === 'trim') return trim(+d.id);
    if (a === 'sell') { const its = quayLine(d.line); return quaySell(its.slice(0, Math.max(1, +d.n || 1))); }   // one (Sell one sells the least fresh)
    if (a === 'sell-kind') return quaySell(quayLine(d.line));   // all of a kind
    if (a === 'sell-all') { confirmAll = true; return render(); }
    if (a === 'sell-cancel') { confirmAll = false; return render(); }
    if (a === 'sell-all-ok') return quaySell(quayAll());
    if (a === 'sell-good') return sellGood(d.id, d.n === 'all' ? Infinity : +d.n || 1);
    if (a === 'sell-dish') return sellDish(+d.i);
    if (a === 'accept') { if (c.orders.act.length >= COOK.order.maxActive) setNote(`You can take ${COOK.order.maxActive} orders at a time. Finish one first.`, true); else { const P = POSTER_BY[d.id]; c.orders.act.push({ id: P.id, due: state.g.day + COOK.order.days }); setNote(`You took ${P.who}'s order. Bring it here by the end of day ${state.g.day + COOK.order.days}.`); state.save(); } return render(); }
    if (a === 'deliver') return deliver(d.id, d.pay);
    if (a === 'drop') { c.orders.act = c.orders.act.filter((o) => o.id !== d.id); setNote('You took the order down.'); return render(); }
    if (a === 'barter') return barter(+d.id, d.give);
    if (a === 'claim') { const t = registerClaim(c); if (t) { state.addMoney(t); setNote(`The scientist pays ${fmt(t)} for your records.`); state.save(); } else setNote('There are no new records to hand in.', true); return render(); }
    if (a === 'learn') { const r = RECIPE_BY[d.id], cost = COOK.teach[r.str]; if (!r || r.story) return render(); if (state.g.money < cost) setNote(`Not enough money: learning it costs ${fmt(cost)}.`, true); else { state.addMoney(-cost); c.known.push(r.id); setNote(`${r.name} is in your cookbook now.`); state.save(); } return render(); }
    if (a === 'try') return tryNew();
    if (a === 'fire-cook') { const F = fireHooks(); if (!F || !F.cook) return render(); const r = F.cook(+d.id); setNote(r.text, !r.ok); return render(); }
    if (a === 'fire-story' || a === 'fire-sleep') { const F = fireHooks(); if (!F) return render(); close(); if (a === 'fire-story') F.story(); else say(F.sleep().text); return; }   // the story is told and the night passes out of the panel
  }

  // ---- cooking: pick a recipe, watch the bar, take it off ----
  function startCook(id) {
    const r = RECIPE_BY[id], c = C(); if (!r || cookRun) return;
    const st = ctx.station; if (!st || !canCookAt(r, st)) { setNote(`${r.name} is cooked on ${r.where === 'stove' ? 'a stove: the galley stove or the home kitchen' : r.where === 'grill' ? 'a grill or a campfire' : 'a campfire or a grill'}.`, true); return render(); }
    const want = state.questCook ? state.questCook(r.where) : '', pick = pickFish(r, items(), fresh, want); if (!pick || !canMake(r, c.pantry, items())) { setNote(`You are missing something for ${lowerName(r.name)}.`, true); return render(); }
    beginBar({ r, pick, learn: !c.known.includes(r.id) });
  }
  function beginBar(job) {
    const dur = 3.6;
    cookRun = { ...job, last: performance.now(), x: SKILL_FX.cookHead, raf: 0 };
    render();
    // the mark moves with real time, but never more than 0.1 s a frame: a stalled frame does not burn the dish
    const step = () => {
      if (!cookRun) return;
      const t = performance.now(); cookRun.x += Math.min(0.1, (t - cookRun.last) / 1000) / dur; cookRun.last = t;
      const m = panel.querySelector('.twc-mark'); if (m) m.style.left = `${Math.min(100, cookRun.x * 100)}%`;
      if (cookRun.x >= 1.05) { takeOff(); return; }
      cookRun.raf = requestAnimationFrame(step);
    };
    cookRun.raf = requestAnimationFrame(step);
  }
  /** Finish a cook at bar position x (tests pass x; the button and Space use the bar). */
  function takeOff(xOverride) {
    if (!cookRun) return null;
    const job = cookRun; cookRun = null; cancelAnimationFrame(job.raf);
    const x = Number.isFinite(xOverride) ? xOverride : job.x;
    const c = C(), r = job.r, q = Math.round(qualityFromTiming(x) * (job.pick.fit || 1) * 100) / 100;
    const used = [job.pick.a, job.pick.b].filter(Boolean);
    const fishV = used.reduce((s, f) => s + fishBase(f) * fresh(f), 0);
    for (const [id, k] of Object.entries(r.extras)) c.pantry[id] = (c.pantry[id] || 0) - k;
    state.removeFish(used.map((f) => f.id));
    const scraps = {}; for (const f of used) for (const [k, v] of Object.entries(scrapYield(f))) scraps[k] = (scraps[k] || 0) + v;
    giveYield(scraps);
    const dish = { r: r.id, q, v: dishValue(r, q, fishV), at: now() };
    c.dishes.push(dish); state.emit('cooked', dish);   // skills.js: cooking practice
    state.emit('cooked-from', dish, used, r.extras);   // achievements.js: what went into it
    if (job.learn && !c.known.includes(r.id)) c.known.push(r.id);
    const word = cookedWord(q);
    setNote(`${job.learn ? 'A new dish for your cookbook. ' : ''}${r.name}, cooked ${word}.${scraps.bait ? ` The trimmings make ${scraps.bait} bait strip${scraps.bait > 1 ? 's' : ''}.` : ''}`);
    tab = 'dishes'; state.save(); render();
    return dish;
  }
  function eat(D) {
    const r = RECIPE_BY[D.r], c = C();
    state.emit('eat', mealOf(r, D.q));   // modes.js fills the survival meters from this
    const verb = r.drink ? 'drink' : 'eat', cold = window.__tw && window.__tw.cold;
    if (r.warm && cold && typeof cold.warm === 'function') cold.warm(r.warm);   // Phase 13 (2.5): a hot drink empties the cold meter (coldwater.js), in any mode
    if (!normalMode()) { setNote(`You ${verb} the ${lowerName(r.name)}.${r.warm ? ' It warms you through.' : ''}`); return; }
    eatDish(c, r, D.q, now());
    setNote(`You ${verb} the ${lowerName(r.name)}.${r.warm ? ' It warms you through.' : ''} ${BUFF_NAME[r.buff]} for about ${Math.round(r.min * clamp(D.q, 0.5, 1.2))} minutes.`);
    say(`${BUFF_NAME[r.buff]}: ${lowerName(r.name)}.`); state.save(); chip();
  }
  // experiment: a fish and up to three extras
  function toggleExtra(id, on) { if (!sel) sel = { fish: null, extras: [] }; if (id.startsWith('f:')) sel.fish = on ? +id.slice(2) : null; else { const k = id.slice(2); sel.extras = sel.extras.filter((x) => x !== k); if (on && sel.extras.length < 3) sel.extras.push(k); } render(); }
  function tryNew() {
    const c = C(); if (!sel || sel.fish == null) { setNote('Pick a fish to try something new.', true); return render(); }
    const f = items().find((x) => x.id === sel.fish); if (!f) return render();
    for (const k of sel.extras) if (!(c.pantry[k] > 0)) { setNote(`You have no ${lowerName(pname(k))}.`, true); return render(); }
    const r = matchRecipe(f.speciesId, sel.extras, f.pres || null, items().find((x) => x !== f && x.speciesId && RECIPES_ALL.some((R) => R.fish2 && R.fish2.includes(x.speciesId)))?.speciesId);
    if (r && canCookAt(r, ctx.station)) { const pick = pickFish(r, [f, ...items().filter((x) => x !== f)], fresh); if (pick) { sel = null; beginBar({ r, pick, learn: !c.known.includes(r.id) }); return; } }
    if (r) { setNote(`That might work, but not here: it wants ${r.where === 'stove' ? 'a stove' : 'a fire'}.`, true); return render(); }
    setNote('That does not come together as a dish. Try other ingredients with it.', true); render();
  }

  // ---- preserving and trimming ----
  function preserve(id, how) {
    const c = C(), f = items().find((x) => x.id === id); if (!f) return render();
    const why = preserveCheck(f, how, now()); if (why) { setNote(why, true); return render(); }
    if (how === 'smoke' && !ctx.smoker) { setNote('Smoking needs a smoker: a schooner or larger carries one, and there are smokehouses on Driftwood Key and at Ravenhithe.', true); return render(); }
    if (how === 'dry' && !ctx.rack) { setNote('Drying needs racks: build them on Driftwood Key, or use the racks at Ravenhithe.', true); return render(); }
    // Phase 14 (A-05): Ravenhithe's racks dry stockfish in the cold wind with no salt (Eskil says so, and no northern stall sells it)
    const s = how === 'dry' && ctx.at === 'racks' ? 0 : saltFor(f, how); if ((c.pantry.salt || 0) < s) { setNote(`${how === 'dry' ? 'Drying' : 'Salting'} it takes ${s} sea salt and you have ${c.pantry.salt || 0}.`, true); return render(); }
    if (s) c.pantry.salt -= s;
    preserveItem(f, how, now(), madeAt());
    if (how === 'smoke' && ctx.station === 'home') { const k = smokeK(state.g); if (k > 1) f.presK = k; }
    if (how === 'smoke') state.emit('smoked', f, ctx.station, !!ctx.smoker);   // achievements.js
    setNote(`${f.name}: it will keep for weeks, and sells for more away from where it was made.`); state.emit('change'); state.save(); render();
  }
  function giveYield(y) {
    const c = C();
    if (y.bait) { const t = tackleOk(state.g.tackle) ? state.g.tackle : (state.g.tackle = normalizeTackle(state.g.tackle)); addTackle(t, 'chum-strip', y.bait); }
    for (const k of ['oil', 'leather', 'shell', 'compost', 'bone']) if (y[k]) c.goods[k] = (c.goods[k] || 0) + y[k];
  }
  function trim(id) {
    const f = items().find((x) => x.id === id); if (!f) return render();
    const y = trimYield(f);
    if (y.leather && !homeHas('workshop')) delete y.leather;
    if (!Object.keys(y).length) { setNote(`The ${lowerName(f.name)} has no other use. Sell it, cook it or let it go.`, true); return render(); }
    state.removeFish([f.id]); giveYield(y);
    setNote(`From the ${lowerName(f.name)}: ${Object.entries(y).map(([k, v]) => k === 'bait' ? `${v} bait strip${v > 1 ? 's' : ''} for the tackle box` : `${v} ${lowerName((GOODS_BY[k] || { name: k }).name)}`).join(', ')}.`);
    state.save(); render();
  }

  // ---- the quay market at Gullhaven ----
  const quayPrice = (f) => fishQuote(C(), 'gull', [f], now(), state.g.day, fresh).units[0];   // (Phase 14: the same rule as the island counters)
  const dishPrice = (D) => Math.max(1, Math.round(D.v * COOK.taste.gull.dish * supplyMult(C().mk.gull, 'dish:' + D.r, now()) * daySwing('dish:' + D.r, state.g.day)));
  const goodPrice = (id, mk = C().mk.gull) => Math.max(1, Math.round(COOK.goods[id] * COOK.taste.gull.good * supplyMult(mk, 'good:' + id, now()) * daySwing('good:' + id, state.g.day)));
  const sellable = (f) => !RELEASE_ONLY.has(f.speciesId) && (f.loot ? false : true);
  // Phase 14 (SH-02): sell one, all of a kind, or every fish, each at the price the ones before it left (the button quotes the same sum)
  const quayLine = (line) => leastFreshFirst(items().filter((f) => sellable(f) && lineOf(f) === line), fresh);
  const quayAll = () => leastFreshFirst(items().filter(sellable), fresh);
  function quaySell(list) {
    if (!list.length) { setNote('You have none of those fish here.', true); return render(); }
    const at = now(), r = sellFishAt(state, 'gull', list, fresh);
    if (!r.ok) { setNote(r.reason, true); return render(); }
    list.forEach((f, i) => state.emit('quay-sold', f, r.units[i], at));   // achievements.js
    setNote(r.n === 1 ? `Sold ${lowerName(list[0].name)} for ${fmt(r.total)}.` : `Sold ${r.n} fish for ${fmt(r.total)}.`); confirmAll = false; render();
  }
  function sellDish(i) {
    const c = C(), D = c.dishes[i]; if (!D) return render();
    const coins = dishPrice(D); c.dishes.splice(i, 1); state.addMoney(coins);
    recordSale(c, 'gull', [['dish:' + D.r, 1]], coins, now());
    const st = state.g.stats; st.earned = (st.earned ?? 0) + coins;
    setNote(`The Gull and Anchor buys the ${lowerName(RECIPE_BY[D.r].name)} for ${fmt(coins)}.`); state.save(); render();
  }
  /** n crafted goods at the quay, each at the price the last one left. */
  function goodQuote(id, n) {
    const c = C(), mk = { ...c.mk.gull }, units = [];
    for (let i = 0; i < n; i++) { units.push(goodPrice(id, mk)); addSupply(mk, 'good:' + id, 1, now()); }
    return { units, total: units.reduce((a, b) => a + b, 0) };
  }
  function sellGood(id, n = 1) {
    const c = C(), k = Math.min(c.goods[id] | 0, Math.max(1, n | 0)); if (!(k > 0)) return render();
    const q = goodQuote(id, k); c.goods[id] -= k; state.addMoney(q.total);
    recordSale(c, 'gull', [['good:' + id, k]], q.total, now());
    const st = state.g.stats; st.earned = (st.earned ?? 0) + q.total;
    setNote(`Sold ${k > 1 ? k + ' x ' : ''}${lowerName(GOODS_BY[id].name)} for ${fmt(q.total)}.`); state.save(); render();
  }
  function barter(id, give) {
    const c = C(), f = items().find((x) => x.id === id); if (!f || !COOK.pantry[give]) return render();
    const worth = quayPrice(f) * COOK.barter, k = Math.max(1, Math.floor(worth / COOK.pantry[give]));
    state.removeFish([f.id]); c.pantry[give] = (c.pantry[give] || 0) + k;
    state.emit('bartered', f, give, k);   // achievements.js
    recordSale(c, 'gull', [[f.speciesId, 1]], Math.round(worth), now());
    setNote(`You trade the ${lowerName(f.name)} for ${k} x ${lowerName(pname(give))}.`); state.save(); render();
  }
  function deliver(id, pay) {
    const c = C(), P = POSTER_BY[id], o = c.orders.act.find((x) => x.id === id); if (!P || !o) return render();
    const F = orderFill(P, c, items(), fresh, pocket()); if (!F.ok) { setNote(`${P.who} is still waiting: you have ${F.have} of ${F.need}.`, true); return render(); }
    if (F.take.items && F.take.items.length) state.removeFish(F.take.items.map((f) => f.id));
    if (F.take.pocket) { const pk = pocket(), k = P.want.loot.slice(10); pk[k] -= F.take.pocket; if (pk[k] <= 0) delete pk[k]; state.emit('change'); }
    if (F.take.dishes) for (const D of F.take.dishes) c.dishes.splice(c.dishes.indexOf(D), 1);
    if (F.take.goods) c.goods[P.want.good] -= F.take.goods;
    c.orders.act = c.orders.act.filter((x) => x.id !== id); c.orders.done.push([state.g.day, id]); if (c.orders.done.length > 40) c.orders.done.shift();
    c.rep.gull = (c.rep.gull || 0) + COOK.rep.order;
    if (pay === 'barter') { const B = orderBarter(P); for (const [k, v] of Object.entries(B)) c.pantry[k] = (c.pantry[k] || 0) + v; setNote(`${P.who}: "${P.thanks}" You get ${plist(B)}.`); }
    else { const v = orderValue(P); state.addMoney(v); const st = state.g.stats; st.earned = (st.earned ?? 0) + v; setNote(`${P.who}: "${P.thanks}" You get ${fmt(v)}.`); }
    state.save(); render();
  }
  const lineOf = (f) => f.speciesId + (f.pres ? ':' + f.pres : '');

  // ---- rendering ----
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  function render() {
    if (!isOpen) return;
    const c = C(), q = ctx.kind === 'quay';
    const tabs = (q ? [['sell', 'Sell'], ['buy', 'Buy'], ['orders', 'Orders'], ['barter', 'Barter'], ['register', 'Catch register'], ['recipes', 'Recipes'], ['dishes', 'Your dishes']]
      : [...(ctx.fire && fireHooks() ? [['fire', FIRE_TEXT.tab]] : []), ['cook', 'Cook'], ['dishes', 'Your dishes'], ['keep', 'Keep fresh'], ['trim', 'Other uses'], ['book', 'Cookbook']]).filter(([k]) => !ctx.only || k === ctx.only);
    if (!tabs.some(([k]) => k === tab)) tab = tabs[0][0];
    const title = ctx.only ? tabs[0][1] : q ? 'Quay market, Gullhaven' : ctx.station ? STATIONS[ctx.station].name : ctx.title || 'The smoker';
    let body = '';
    if (cookRun) body = renderBar();
    else if (tab === 'fire') body = renderFire(c);
    else if (tab === 'cook') body = renderCook(c); else if (tab === 'dishes') body = renderDishes(c, q); else if (tab === 'keep') body = renderKeep(c);
    else if (tab === 'trim') body = renderTrim(c); else if (tab === 'book') body = renderBook(c, false); else if (tab === 'recipes') body = renderBook(c, true);
    else if (tab === 'sell') body = renderSell(c); else if (tab === 'buy') body = renderBuy(c, 'gull'); else if (tab === 'orders') body = renderOrders(c);
    else if (tab === 'barter') body = renderBarter(c); else if (tab === 'register') body = renderRegister(c);
    const html = `<div class="twm-head"><div><b>${esc(title)}</b><span>${esc(state.clockText())}${q ? ` · ${esc(REP_NAMES[repTier(c.rep.gull)])}` : ''}</span></div>
      <div class="twm-money">${fmtCoins(state.g.money)} coins</div><button class="twm-x" data-act="close" aria-label="Close">Esc</button></div>
      ${cookRun || ctx.only ? '' : `<div class="twm-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}">${n}</button>`).join('')}</div>`}
      <div class="twm-body">${body}</div>${note ? `<div class="twm-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
    if (html !== shown) { const same = shown && tab === shownTab; shown = html; shownTab = tab; redrawPanel(panel, '.twm-body', () => { panel.innerHTML = html; }, { same }); purse.show(panel.querySelector('.twm-money'), state.g.money); }   // (SH-08: a redraw keeps the list where it was)   // the state says 'change' often: rebuild only when something shows differently
  }
  let shown = '', shownTab = ''; const purse = createPurse();
  const row = (name, sub, val, btns, pic = '') => `<div class="twm-row">${pic}<div class="twm-name"><b>${name}</b><span>${sub}</span></div>${val != null ? `<div class="twm-val">${val}</div>` : ''}${btns || ''}</div>`;
  const pantryLine = (c) => { const have = PANTRY.filter((p) => c.pantry[p.id] > 0); return `<p class="twm-hint top">${have.length ? 'In the pantry: ' + have.map((p) => `${lowerName(p.name)} ${c.pantry[p.id]}`).join(', ') + '.' : 'The pantry is empty. The markets sell limes, onions, salt and the rest.'}</p>`; };
  function renderBar() {
    const T = COOK.timing;
    return `<p class="twm-hint top">${esc(cookRun.r.desc)}</p><div class="twc-bar"><i class="twc-sweet" style="left:${T.sweet0 * 100}%;width:${(T.sweet1 - T.sweet0) * 100}%"></i><i class="twc-burn" style="left:${T.burn * 100}%"></i><i class="twc-mark"></i></div>
      <p class="twm-hint">Take it off the heat while the mark is in the gold band. Space or the button.</p><div class="twm-foot"><span>${esc(cookRun.r.name)}</span><button class="go" data-act="take">Take it off</button></div>`;
  }
  function renderCook(c) {
    const its = items(), st = ctx.station;
    let h = pantryLine(c) + '<div class="twm-rows">';
    const list = RECIPES_ALL.filter((r) => c.known.includes(r.id) && canCookAt(r, st));
    if (!list.length) h += '<p class="twm-empty">Nothing in your cookbook is cooked here.</p>';
    for (const r of list) {
      const m = missingFor(r, c.pantry, its), ok = !m.fish && !m.fish2 && !m.extras.length;
      const need = [m.fish ? (r.any ? 'any food fish' : (r.pres ? PRES_WORD[r.pres] + ' ' : '') + speciesWords(r.fish)) : '', m.fish2 ? speciesWords(r.fish2) : '', ...m.extras.map(([id, k]) => `${k > 1 ? k + ' ' : ''}${lowerName(pname(id))}`)].filter(Boolean);
      h += row(esc(r.name), `${esc(BUFF_NAME[r.buff])}, ${r.str}, about ${r.min} min. ${ok ? 'You have everything.' : 'Needs ' + esc(need.join(', ')) + '.'}`, null, `<button class="${ok ? 'go' : ''}" data-act="cook" data-id="${r.id}"${ok ? '' : ' disabled'}>Cook</button>`);
    }
    h += '</div>';
    // experiment
    const food = its.filter((f) => !f.loot && isFood(f.speciesId)).slice(0, 12);
    if (food.length) {
      h += `<h4 class="twc-h">Try something new</h4><p class="twm-hint">Pick a fish and up to three things from the pantry. A dish you find this way goes into your cookbook.</p><div class="twc-picks">`;
      for (const f of food) h += `<label><input type="radio" name="twc-fish" data-pick="f:${f.id}"${sel && sel.fish === f.id ? ' checked' : ''}> ${esc(f.name)}</label>`;
      h += '</div><div class="twc-picks">';
      for (const p of PANTRY) if (c.pantry[p.id] > 0 && p.id !== 'ice') h += `<label><input type="checkbox" data-pick="p:${p.id}"${sel && sel.extras.includes(p.id) ? ' checked' : ''}> ${esc(p.name)}</label>`;
      h += '</div><div class="twm-foot"><span></span><button data-act="try">Try it</button></div>';
    }
    return h;
  }
  // the fire tab (Phase 14, A-01): after dusk, a story once a night and sleep till morning
  function renderFire() {
    const F = fireHooks(); if (!F) return '';
    let h;
    if (!F.evening()) h = `<p class="twm-hint top">${esc(FIRE_TEXT.early)}</p>`;
    else {
      h = `${FIRE_TEXT.hint ? `<p class="twm-hint top">${esc(FIRE_TEXT.hint)}</p>` : ''}<div class="twm-foot">`;
      if (!F.heard()) h += `<button class="go" data-act="fire-story">${esc(FIRE_TEXT.story)}</button>`;
      h += `<button data-act="fire-sleep">${esc(FIRE_TEXT.sleep)}</button></div>`;
    }
    // a fish of your choice on a stick over the coals (A-02): from the bag, food fish only, never one on its own
    const fish = F.cook ? state.g.bag.filter((f) => !f.loot && isFood(f.speciesId) && !RELEASE_ONLY.has(f.speciesId)) : [];
    if (fish.length) {
      h += `<h4 class="twc-h">${esc(FIRE_TEXT.cook)}</h4><div class="twm-rows">`;
      for (const f of fish.slice(0, 14)) h += row(esc(f.name), `${(f.weight || 0).toFixed(1)} kg`, null, `<button data-act="fire-cook" data-id="${f.id}">Cook</button>`);
      h += '</div>';
    }
    return h;
  }
  const speciesWords = (ids) => lowerName((BY_ID.get(ids[0]) || { name: ids[0] }).name);
  function renderDishes(c, q) {
    if (!c.dishes.length) return `<p class="twm-empty">You have no dishes. Cook one at the deck grill, the galley stove or the campfire.</p>${buffText(c)}`;
    let h = buffText(c) + '<div class="twm-rows">';
    c.dishes.forEach((D, i) => { const r = RECIPE_BY[D.r]; h += row(esc(r.name), `${esc(BUFF_NAME[r.buff])}, ${r.str}. Cooked ${cookedWord(D.q)}.`, q ? `${dishPrice(D)}<small> coins</small>` : null, `<button class="go" data-act="eat" data-i="${i}">${r.drink ? 'Drink' : 'Eat'}</button>${q ? `<button data-act="sell-dish" data-i="${i}">Sell</button>` : ''}`); });
    return h + '</div>';
  }
  function buffText(c) {
    const n = now(), B = c.buff, parts = [];
    if (B.main && B.main.until > n) parts.push(`${BUFF_NAME[B.main.k]} (${B.main.s}) for ${Math.ceil(buffMinutes(B.main, n))} more minutes`);
    if (B.side && B.side.until > n) parts.push(`a little ${B.side.k === 'all' ? 'of everything' : BUFF_NAME[B.side.k].toLowerCase()} for ${Math.ceil(buffMinutes(B.side, n))} minutes`);
    return `<p class="twm-hint top">${parts.length ? 'Now: ' + esc(parts.join(', and ')) + '.' : 'No dish is working on you now.'}${normalMode() ? '' : ' In survival mode dishes fill you up instead of giving a boost.'}</p>`;
  }
  function renderKeep(c) {
    const its = items().filter((f) => !f.loot && isFood(f.speciesId));
    let h = `<p class="twm-hint top">There are no freezers. Ice keeps fish for a day or so; salt, smoke and drying keep them for weeks, and preserved fish sell for more away from where they were made. Sea salt ${c.pantry.salt || 0}, ice ${c.pantry.ice || 0}.</p>`;
    h += `<div class="twm-foot"><span>Pack everything fresh in ice (${its.filter((f) => !f.pres).length ? iceFor(its.filter((f) => !f.pres)) : 0} ice).</span><button data-act="ice">Pack in ice</button></div><div class="twm-rows">`;
    if (!its.length) h += '<p class="twm-empty">You have no fish for the kitchen.</p>';
    for (const f of its) {
      const ways = keepWays(f.speciesId).filter((w) => w !== 'ice'), n = now();
      const iced = Number.isFinite(f.iceUntil) && f.iceUntil > n;
      const btn = f.pres ? '' : ways.map((w) => `<button data-act="pres" data-id="${f.id}" data-how="${w}"${(w === 'smoke' && !ctx.smoker) || (w === 'dry' && !ctx.rack) ? ' disabled' : ''}>${w === 'salt' ? 'Salt' : w === 'smoke' ? 'Smoke' : 'Dry'}</button>`).join('');
      h += row(esc(f.name), `freshness ${Math.round(fresh(f) * 100)}%${iced ? ' · on ice' : ''}${f.pres ? '' : ways.length ? '' : ' · keeps on ice only'}`, null, btn);
    }
    return h + '</div>';
  }
  function renderTrim(c) {
    const its = items().filter((f) => !f.loot);
    let h = `<p class="twm-hint top">Cut fish into bait strips for the tackle box, render oily fish for oil, tan a skin into leather, clean shells for shell craft or the garden. Goods: ${GOODS.map((g) => `${lowerName(g.name)} ${c.goods[g.id] || 0}`).join(', ')}.</p><div class="twm-rows">`;
    for (const f of its) { const y = trimYield(f); if (!homeHas('workshop')) delete y.leather; const ks = Object.keys(y); if (!ks.length) continue;
      h += row(esc(f.name), `gives ${ks.map((k) => k === 'bait' ? `${y[k]} bait strips` : `${y[k]} ${lowerName(GOODS_BY[k].name)}`).join(', ')}`, null, `<button data-act="trim" data-id="${f.id}">Trim</button>`); }
    return h + '</div>';
  }
  function renderBook(c, learn) {
    const tier = repTier(c.rep.gull || 0);
    let h = `<p class="twm-hint top">${learn ? `Cooks and townsfolk teach their dishes to people the market knows. You are a ${esc(REP_NAMES[tier].toLowerCase())}.` : `${c.known.length} of ${RECIPES.length + REGION_RECIPES.filter((r) => c.known.includes(r.id)).length} dishes in your cookbook. Others are taught at the quay market in Gullhaven, or found by trying.`}</p><div class="twm-rows">`;
    for (const r of RECIPES_ALL) {
      if (r.region && (learn || !c.known.includes(r.id))) continue;   // a region's dishes are taught in the region, and show once learnt
      if (r.story && learn) continue;   // Phase 14 (A-10): a story reward (Maud's tin bread) is given, not sold at Gullhaven
      const k = c.known.includes(r.id), ingr = `${r.drink ? '' : (r.any ? 'any fish' : (r.pres ? PRES_WORD[r.pres] + ' ' : '') + speciesWords(r.fish)) + (r.fish2 ? ', ' + speciesWords(r.fish2) : '') + ', '}${plist(r.extras)}`;
      if (learn) { if (k) continue; const can = tier >= r.teach[1];
        h += row(esc(r.name), `${esc(ingr)}. ${esc(BUFF_NAME[r.buff])}, ${r.str}. Taught by ${esc(r.teach[0])}${can ? '' : `, once you are a ${esc(REP_NAMES[r.teach[1]].toLowerCase())}`}.`, `${COOK.teach[r.str]}<small> coins</small>`, `<button class="${can ? 'go' : ''}" data-act="learn" data-id="${r.id}"${can ? '' : ' disabled'}>Learn</button>`); }
      else h += row(esc(k ? r.name : 'Not in your cookbook yet'), k ? `${esc(ingr)}. ${esc(r.desc)} ${esc(BUFF_NAME[r.buff])}, ${r.str}.` : `Taught by ${esc(r.teach[0])}.`, null, '');
    }
    return h + '</div>';
  }
  function renderSell(c) {
    const m = new Map();
    for (const f of quayAll()) { const k = lineOf(f); let g = m.get(k); if (!g) m.set(k, (g = { k, name: f.name, items: [] })); g.items.push(f); }
    let h = `<p class="twm-hint top">Gullhaven pays well for reef fish and shellfish, less for big game fish. Prices fall as you sell more of one kind and come back over a few days.</p><div class="twm-rows">`;
    if (!m.size) h += '<p class="twm-empty">You have no fish to sell here.</p>';
    const q = (list) => fishQuote(c, 'gull', list, now(), state.g.day, fresh);
    for (const g of m.values()) {
      const f = g.items[0], n = g.items.length, one = q([f]).total, sm = supplyMult(c.mk.gull, f.speciesId, now());
      const all = q(g.items).total;
      h += sellRow({ pic: fishPic(f.speciesId), key: g.k, name: g.name, n, data: { line: g.k }, oneAct: 'sell', allAct: 'sell-kind', oneLabel: `Sell one for ${one}`, allLabel: `Sell all ${n} for ${all}`,
        sub: `${f.pres ? PRES_WORD[f.pres] : `freshness ${Math.round(fresh(f) * 100)}% for the oldest`}${sm < 0.99 ? ` · ${Math.round((1 - sm) * 100)}% off, the market has plenty` : ''}` });
    }
    for (const G of GOODS) if (c.goods[G.id] > 0) { const n = c.goods[G.id]; h += row(esc(G.name) + ` <small>x${n}</small>`, esc(G.text), null, `<button data-act="sell-good" data-id="${G.id}" data-n="1">Sell one for ${goodQuote(G.id, 1).total}</button>${n > 1 ? `<button data-act="sell-good" data-id="${G.id}" data-n="all">Sell all ${n} for ${goodQuote(G.id, n).total}</button>` : ''}`); }
    h += '</div>';
    if (m.size) {
      const all = quayAll(), tot = q(all).total;
      h += confirmAll ? `<div class="twm-confirm"><span>Sell all ${all.length} fish for <b>${fmt(tot)}</b>?</span><button class="go" data-act="sell-all-ok">Confirm</button><button data-act="sell-cancel">Cancel</button></div>`
        : `<div class="twm-foot"><span>${all.length} fish, ${fmt(tot)}</span><button class="go" data-act="sell-all">Sell all the fish</button></div>`;
    }
    if (c.dishes.length) h += `<p class="twm-hint">Dishes are sold to the Gull and Anchor from the Your dishes tab.</p>`;
    return h + (boatNear() ? '' : '<p class="twm-hint">Bring the boat alongside the quay to sell from the hold.</p>');
  }
  function renderBuy(c, at) {
    let h = pantryLine(c) + '<div class="twm-rows">';
    for (const p of PANTRY) if (p.at === at || p.at === 'both') h += row(esc(p.name), p.id === 'ice' ? 'From the ice house. Keeps fish fresh for about a day.' : p.at === 'home' ? 'Grown and gathered on the islands.' : 'From the town and the traders.', `${COOK.pantry[p.id]}<small> coins</small>`, `<button data-act="buy" data-id="${p.id}">Buy one</button><button data-act="buy" data-id="${p.id}" data-n="5">Buy five</button>`, pantryPic(p.id));
    return h + '</div>';
  }
  function renderOrders(c) {
    const its = items(), act = c.orders.act;
    for (const o of act.slice()) if (o.due < state.g.day) act.splice(act.indexOf(o), 1);   // past their day: taken down
    const doneToday = c.orders.done.filter(([d]) => d === state.g.day).map(([, id]) => id);
    let h = `<p class="twm-hint top">Posters on the quay. Take up to ${COOK.order.maxActive} at a time; each one counts towards your name at the market. Some people would rather pay in goods.</p><div class="twm-rows">`;
    for (const o of act) { const P = POSTER_BY[o.id], F = orderFill(P, c, its, fresh, pocket()), B = orderBarter(P);
      h += row(`${esc(P.who)} <small>by day ${o.due}</small>`, `${esc(wantText(P))}. ${F.have} of ${F.need}.`, `${orderValue(P)}<small> coins</small>`, `<button class="${F.ok ? 'go' : ''}" data-act="deliver" data-id="${P.id}" data-pay="coins"${F.ok ? '' : ' disabled'}>Hand over</button><button data-act="deliver" data-id="${P.id}" data-pay="barter"${F.ok ? '' : ' disabled'}>For ${esc(plist(B))}</button><button data-act="drop" data-id="${P.id}">Take down</button>`); }
    for (const P of postersFor(state.g.day, [...act.map((o) => o.id), ...doneToday])) h += row(esc(P.who), `"${esc(P.say)}" ${esc(wantText(P))}.`, `${orderValue(P)}<small> coins</small>`, `<button data-act="accept" data-id="${P.id}">Take it</button>`);
    return h + '</div>';
  }
  const wantText = (P) => { const W = P.want; if (W.fish) return `Wants ${W.n > 1 ? W.n + ' fresh' : 'a fresh'} ${lowerName((BY_ID.get(W.fish) || {}).name || W.fish)}`; if (W.dish) return `Wants ${lowerName(RECIPE_BY[W.dish].name)}`; if (W.good) return `Wants ${lowerName(GOODS_BY[W.good].name)}`; return `Wants ${lowerName(lootName(W.loot))}`; };
  const lootName = (id) => { const f = /^loot-find-/.test(id) && FIND[id.slice(10)]; return f ? findName(f, state.g) : id === 'loot-seaglass' ? 'Sea glass' : id.replace(/^loot-/, '').replace(/-/g, ' '); };
  const pocket = () => { const a = state.g.activities; return a && a.pocket && typeof a.pocket === 'object' ? a.pocket : null; };   // activities.js: the small finds
  function renderBarter(c) {
    const its = items().filter((f) => sellable(f) && !f.loot);
    let h = `<p class="twm-hint top">The stall keepers trade goods for fish, and give a little more than coins would buy.</p><div class="twm-rows">`;
    if (!its.length) h += '<p class="twm-empty">You have no fish to trade.</p>';
    for (const f of its.slice(0, 14)) { const worth = quayPrice(f) * COOK.barter;
      h += row(esc(f.name), `worth about ${Math.round(worth)} coins in goods`, null, ['salt', 'onion', 'lime', 'ice'].map((g) => `<button data-act="barter" data-id="${f.id}" data-give="${g}">${Math.max(1, Math.floor(worth / COOK.pantry[g]))} ${esc(lowerName(pname(g)))}</button>`).join('')); }
    return h + '</div>';
  }
  function renderRegister(c) {
    const R = c.reg, pend = R.pend.reduce((s, p) => s + p[3], 0);
    let h = `<p class="twm-hint top">Dr Quayle, the naturalist, keeps the catch register for fish that are released or not eaten: marlins, swordfish, the reef fish that can carry ciguatera, the endangered ones, and the sulphur molly and arrow cichlid of the crater lake. A first record of a kind pays best; a longer fish pays again.</p>`;
    h += `<div class="twm-foot"><span>${R.pend.length} new record${R.pend.length === 1 ? '' : 's'}, ${fmt(pend)}. Paid so far: ${fmt(R.paid)}${R.rn ? `, ${fmt(R.res)} of it for ${R.rn} research ${R.rn === 1 ? 'picture or rescue' : 'pictures and rescues'}` : ''}.</span><button class="${pend ? 'go' : ''}" data-act="claim">Hand in the records</button></div><div class="twm-rows">`;
    for (const [sp, n] of Object.entries(R.n)) h += row(esc((BY_ID.get(sp) || { name: sp }).name), `${n} recorded, longest ${R.best[sp] || 0} cm`, null, '');
    return h + '</div>';
  }

  // ---- buff chip (top left, below the compass), touched only when the text changes ----
  const chipEl = document.createElement('div'); chipEl.className = 'twc-chip'; chipEl.hidden = true; document.body.appendChild(chipEl);
  let chipText = '';
  function chip() {
    const c = state.g.cook, n = now(); let t = '';
    if (c && c.buff && normalMode()) { const B = c.buff; if (B.main && B.main.until > n) t = `${BUFF_NAME[B.main.k]} · ${Math.ceil(buffMinutes(B.main, n))} min`; else if (B.side && B.side.until > n) t = `${B.side.k === 'all' ? 'A good meal' : BUFF_NAME[B.side.k]} · ${Math.ceil(buffMinutes(B.side, n))} min`; }
    if (t !== chipText) { chipText = t; chipEl.textContent = t; chipEl.hidden = !t; }
  }

  // ---- places ----
  // Driftwood Key: the campfire (and the home kitchen while home.has('kitchen'))
  if (world && world.fire) state.addInteractable({ id: 'cook-fire', x: world.fire.x, z: world.fire.z, r: 2.6, label: homeHas('kitchen') ? 'E cook at home' : 'E cook at the campfire', use: () => open('station', homeHas('kitchen') ? 'home' : 'campfire', { fire: true }) });
  // Gullhaven: the quay market beside the market cart at the root of the quay (town.js draws the cart)
  let quayIt = null;
  function placeQuay() {
    const L = town && town.layout; if (!L || !L.quay || quayIt) return;
    const Q = L.quay, sa = [-Q.dv[1], Q.dv[0]], x = Q.root.x - Q.dv[0] * 3.5 + sa[0] * 1.2, z = Q.root.z - Q.dv[1] * 3.5 + sa[1] * 1.2;
    quayIt = { id: 'quay-market', x, z, r: 2.6, label: 'E open the quay market', enabled: () => !!(town && town.built), use: () => open('quay') };
    state.addInteractable(quayIt);
  }
  // the Driftwood Key market: island pantry and the register
  if (market && market.addTab) {
    market.addTab({ id: 'pantry', label: 'Pantry', render: () => renderBuy(C(), 'home'), act: (a, d) => { if (a !== 'buy') return; const c = C(), id = d.id, k = +(d.n || 1), cost = COOK.pantry[id] * k; if (state.g.money < cost) return { note: `Not enough money: it costs ${fmt(cost)}.`, bad: true }; state.addMoney(-cost); c.pantry[id] = (c.pantry[id] || 0) + k; state.save(); return { note: `Bought ${k} x ${lowerName(pname(id))}.` }; } });
    market.addTab({ id: 'register', label: 'Catch register', render: () => renderRegister(C()), act: (a) => { if (a !== 'claim') return; const t = registerClaim(C()); if (!t) return { note: 'There are no new records to hand in.', bad: true }; state.addMoney(t); state.save(); return { note: `The scientist's agent pays ${fmt(t)} for your records.` }; } });
  }
  // the market.js sale hook: supply and reputation at the Driftwood Key stall
  state.on('sold', (its, m = 'home', coins = 0) => { if (!Array.isArray(its)) return; const by = new Map(); for (const f of its) by.set(f.speciesId, (by.get(f.speciesId) || 0) + 1); recordSale(C(), m, [...by], coins, now()); });

  // galley.js: E at the deck grill, the galley stove and the smoker (cabins.js asks GALLEY_USE first)
  import('./galley.js').then((G) => { if (G.GALLEY_USE) G.GALLEY_USE.fn = (id) => (id === 'grill' || id === 'stove' || id === 'smoker' ? open('station', id, { aboard: true }) : false); }).catch(() => {});

  // ---- per frame (cheap) ----
  let tick = 0;
  function update(dt) {
    if (!quayIt) placeQuay();
    // healing: on top of the danger model's own regeneration, in or out of the water
    if (danger && !state.paused && normalMode() && danger.health < 1 && !danger.blackedOut) { const c = state.g.cook; if (c && c.buff) { const h = buffAmount(c, 'healing', now()); if (h > 0) danger.health = Math.min(1, danger.health + h * dt); } }
    if ((tick -= dt) <= 0) {
      tick = 1; chip(); chainLuck();
      const c = state.g.cook; if (c && c.dishes && c.dishes.length) { const n = now(); for (let i = c.dishes.length - 1; i >= 0; i--) if (n - c.dishes[i].at > COOK.dish.keepDays) c.dishes.splice(i, 1); }   // a kept dish goes off after a day and a half
    }
  }

  const api = { update, open, close, takeOff, get isOpen() { return isOpen; }, get cooking() { return !!cookRun; }, get quay() { return quayIt; },
    homeHas, normalMode, hereMarket, quayPrice, dishPrice, goodPrice, buff: (k) => buffAmount(C(), k, now()), payResearch,
    addIngredient(id, n = 1) { if (!PANTRY_BY[id]) return false; const c = C(); c.pantry[id] = (c.pantry[id] || 0) + n; state.emit('change'); return true; },   // for gathering and gardens (agents world, home)
    get goods() { return C().goods; }, get pantry() { return C().pantry; },
    /** Phase 12 (2.5): a villager teaches their dishes (regions/coral/recipes.js; the village's talk calls this with the person's id). Free: the
     *  village gives the dish to a guest. Returns the new dishes (empty if they were known or the person teaches none). */
    teach(personId) {
      const c = C(), got = learnFrom(c, personId); if (!got.length) return got;
      say(`${got.length > 1 ? 'New dishes' : 'A new dish'} in your cookbook: ${got.map((r) => lowerName(r.name)).join(', ')}.`);
      state.emit('change'); if (state.save) state.save(); return got;
    },
    taughtBy, knows: (id) => C().known.includes(id) };
  return api;
}

function injectCss() {
  if (document.getElementById('twc-css')) return;
  const s = document.createElement('style'); s.id = 'twc-css';
  s.textContent = `
.twc-bar{position:relative;height:22px;margin:14px 4px 8px;border-radius:6px;background:linear-gradient(90deg,#3a5566,#7a6a3a 55%,#8a3a2a);overflow:hidden}
.twc-sweet{position:absolute;top:0;bottom:0;background:rgba(255,210,122,.75)}
.twc-burn{position:absolute;top:0;bottom:0;right:0;background:rgba(40,10,6,.55)}
.twc-mark{position:absolute;top:-2px;bottom:-2px;width:4px;margin-left:-2px;left:0;background:#eaf7ff;box-shadow:0 0 4px #000}
.twc-h{margin:12px 0 2px;font-size:13px;color:#ffd27a;font-weight:600}
.twc-picks{display:flex;flex-wrap:wrap;gap:4px 12px;margin:6px 0;font-size:12.5px;color:#cfe3ef}
.twc-picks label{cursor:pointer;white-space:nowrap}
.twc-panel button[disabled]{opacity:.45;cursor:default}
.twc-chip{position:fixed;left:calc(16px + env(safe-area-inset-left,0px));bottom:calc(84px + env(safe-area-inset-bottom,0px));background:rgba(8,30,46,.72);color:#ffd27a;
  border-radius:9px;padding:5px 11px;font:12px/1.4 system-ui,sans-serif;pointer-events:none;z-index:5}
.twc-chip[hidden]{display:none}`;
  document.head.appendChild(s);
}
