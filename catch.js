// Catch log shared by spear fishing and rod fishing.
// createCatchLog(state, { nearBoat }) -> { add(entry) -> 'bag' | 'hold' | null, entries, onChange(fn), busy }
//   entry: { speciesId, name, length (m), weight (kg), method: 'spear' | 'rod' }
// add() hands the fish to state.addCatch, shows a toast saying where it went, and returns where.
// `entries` keeps every catch landed this session (including ones later released or sold).
// The inventory panel lives in inventory-ui.js.
import SPECIES_DATA from './species/index.js';
import { FIND_PRICES } from './activities.js';   // world: beach finds, coconuts (prices live in the table at the top of activities.js)
import { ruleOf } from './fight.js';

const CSS = `
.tw-toast { position: fixed; left: 50%; top: calc(18px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -12px);
  background: rgba(8, 30, 46, 0.86); color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font-size: 14px;
  opacity: 0; transition: opacity .25s, transform .25s; pointer-events: none; text-align: center;
  max-width: calc(100vw - 64px); z-index: 20; }
.tw-toast.show { opacity: 1; transform: translate(-50%, 0); }
.tw-toast b { color: #ffd27a; }
.tw-toast span { display: block; color: #a9cbe0; font-size: 12px; }
.tw-toast.warn b { color: #ffb4a0; }
.tw-release { position: fixed; left: 50%; bottom: calc(150px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); padding: 6px 14px; border-radius: 9px;
  background: rgba(8, 30, 46, 0.82); color: #eaf7ff; font-size: 13px; pointer-events: none; opacity: 0; transition: opacity .25s; white-space: nowrap; z-index: 21;
  max-width: calc(100vw - 32px); overflow: hidden; text-overflow: ellipsis; }
.tw-release.show { opacity: 1; } .tw-release i { font-style: normal; color: #a9cbe0; font-size: 12px; margin-left: 6px; }
.tw-release kbd { display: inline-block; min-width: 1.4em; padding: 0 5px; margin-right: 6px; border-radius: 4px; background: #ffd27a; color: #1a2630; font: 600 12px/1.5 inherit; text-align: center; }
`;

const WHERE = { bag: 'in your bag', hold: 'in the boat\'s hold' };

// ---- fair size (agent spear5) --------------------------------------------------------------------------------------
// A fish shorter than the fair minimum for its species can be let go (Y, for a few seconds after it is landed). Keeping it
// is allowed, but the market pays UNDERSIZE_PRICE of the usual price. The minimum is the bottom quarter of the species'
// natural size range (species data `size: [min, max]`), so about one fish in five is undersize.
export const UNDERSIZE_PRICE = 0.65;
export const RELEASE_KEY = 'KeyY';
const SIZE_BY_ID = new Map(SPECIES_DATA.map((e) => [e.id, e.size]));
/** The fair minimum length of a species in whole centimetres, or 0 when it has no size data (loot, unknown species). */
export function legalCm(speciesId) {
  const sz = SIZE_BY_ID.get(speciesId);
  if (!Array.isArray(sz) || !(sz[1] > 0)) return 0;
  return Math.ceil((sz[0] + 0.25 * (sz[1] - sz[0])) * 100 - 1e-9);
}
/** True for a fish (any { speciesId, length (m) }) shorter than the fair minimum. Loot and unknown species never are. */
export function isUndersize(item) {
  if (!item || typeof item.speciesId !== 'string' || item.loot || item.method === 'found') return false;
  const m = legalCm(item.speciesId);
  return m > 0 && Math.round(item.length * 100) < m;
}

export function createCatchLog(state, { nearBoat = () => false, uiOpen = () => false } = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const toast = document.createElement('div'); toast.className = 'tw-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const entries = [], listeners = [], relListeners = [];
  let toastTimer = 0;
  // The release prompt: the fish just landed, if it is undersize and still in the bag or hold.
  const prompt = document.createElement('div'); prompt.className = 'tw-release'; prompt.setAttribute('role', 'status'); document.body.appendChild(prompt);
  let pend = null, pendTimer = 0;
  function clearPrompt() { pend = null; clearTimeout(pendTimer); prompt.classList.remove('show'); }

  function show(html, warn) {
    toast.innerHTML = html;
    toast.classList.toggle('warn', !!warn);
    toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  window.addEventListener('keydown', (e) => {
    if (e.code !== RELEASE_KEY || e.repeat || !pend || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target; if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return;
    if (state.paused || uiOpen()) return;   // not while a panel is open
    log.release();
  });
  const photoListeners = [];
  const log = {
    entries,
    busy: false,       // true while add() runs, so other toasts can skip the state's own 'message'
    onChange(fn) { listeners.push(fn); },
    /** fn(item, where) after an undersize fish is let go (the item is already out of the bag). */
    onRelease(fn) { relListeners.push(fn); },
    /** The undersize fish that can be released right now: { item, where } or null. */
    get pending() { return pend; },
    /** Let the pending undersize fish go. Returns true when one was released. */
    release() {
      if (!pend) return false;
      const { item, where } = pend; clearPrompt();
      if (!state.removeFish([item.id])) return false;   // already sold or moved on
      const st = state.g.stats; st.released = (st.released | 0) + 1;
      const n = st.released, cm = (item.length * 100).toFixed(0);
      const praise = n === 5 ? 'The dock has noticed you throw the small ones back.' : n === 20 ? 'Fishers here say you leave the reef a future.' : 'It will grow into a keeper.';
      show(`Released a <b>${item.name}</b><span>${cm} cm, under the fair size of ${legalCm(item.speciesId)} cm. ${praise}</span>`);
      state.emit('release', item, where);
      for (const fn of relListeners) fn(item, where);
      return true;
    },
    /** Fish measured, photographed and let go without entering the bag (release-only and aquarium species; fishing.js and nets.js). */
    released: [],
    /** fn(entry) when such a fish is let go. A listener that takes the fish alive (an aquarium tank) returns 'aquarium'. */
    onReleased(fn) { photoListeners.push(fn); },
    /** entry: { speciesId, name, length, weight, method, rule: 'release' | 'aquarium' | 'keep', how, photo }. Never touches the bag. Returns 'aquarium' or null. */
    addReleased(entry) {
      const st = state.g.stats; st.released = (st.released | 0) + 1;
      log.released.push(entry); if (log.released.length > 60) log.released.shift();
      let where = null;
      for (const fn of photoListeners) { try { if (fn(entry) === 'aquarium') where = 'aquarium'; } catch (e) { console.error(e); } }
      state.emit('released', entry, where);
      return where;
    },
    add(entry) {
      // Release-only and aquarium species never go into the bag, however they were caught (the spear too): measured,
      // photographed and let go, as the rod does it (fishing.js handRelease). A tank may still take one alive.
      if (entry && !entry.loot && entry.method !== 'found' && ruleOf(entry.speciesId) !== 'keep') {
        const rule = ruleOf(entry.speciesId), r = log.addReleased({ speciesId: entry.speciesId, name: entry.name, length: entry.length, weight: entry.weight, method: entry.method || 'rod', rule, how: entry.method === 'spear' ? 'spear' : 'hand', photo: true });
        show(`${entry.method === 'spear' ? 'Speared' : 'Caught'} a <b>${entry.name}</b><span>${(entry.length * 100).toFixed(0)} cm · ${fmtKg(entry.weight)}</span><span>${r === 'aquarium' ? 'Kept alive for the aquarium.' : 'Not one to keep. Measured, photographed and let go.'}</span>`);
        return null;
      }
      log.busy = true;
      let where;
      try { where = state.addCatch(entry, { nearBoat: !!nearBoat() }); } finally { log.busy = false; }
      const cm = (entry.length * 100).toFixed(0);
      if (where) {
        entries.push(entry);
        const how = entry.method === 'spear' ? 'Speared' : 'Caught';
        const bag = state.g[where], item = bag[bag.length - 1];
        const spot = where === 'hold' && item && state.isLive && state.isLive(item) ? 'alive in the livewell' : WHERE[where];
        if (isUndersize(entry) && item && item.speciesId === entry.speciesId) {
          const m = legalCm(entry.speciesId);
          show(`${how} a <b>${entry.name}</b><span>${cm} cm · ${fmtKg(entry.weight)} · ${spot}</span><span>Under the fair size of ${m} cm, so the market pays less for it.</span>`);
          pend = { item, where }; clearTimeout(pendTimer); pendTimer = setTimeout(clearPrompt, 11000);
          prompt.innerHTML = `<kbd>Y</kbd> Release the ${entry.name.toLowerCase()} <i>${cm} cm, keepers start at ${m} cm</i>`; prompt.classList.add('show');
        } else {
          clearPrompt();
          show(`${how} a <b>${entry.name}</b><span>${cm} cm · ${fmtKg(entry.weight)} · ${spot}</span>`);
        }
        for (const fn of listeners) fn(entry, entries);
      } else {
        if (entry.prefer === 'hold' && nearBoat()) show(`Released: no room in the hold<span>${entry.name}, ${cm} cm · ${fmtKg(entry.weight)}. Sell fish or buy a bigger hold.</span>`, true);
        else show(`Released: your bag is full<span>${entry.name}, ${cm} cm · ${fmtKg(entry.weight)}. Sell fish or move them to the boat's hold.</span>`, true);
      }
      return where;
    },
  };
  return log;
}

export function fmtKg(kg) { return kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`; }

// Prices for the Phase 3 zone species (coins: base + perKg * weight, before freshness and the daily swing).
// market.js merges these into its PRICES table. Typical fresh fish: calico bass ~21, sheephead ~33, flying fish ~8,
// bonefish ~27, moray ~26, permit ~49, amberjack ~65, mahi-mahi ~74, sailfish ~120, goliath grouper ~170,
// swordfish ~185, blue marlin ~230 (deep water is where the money is). Protected species have no price.
export const ZONE_PRICES = {
  ...dataPrices(),   // every species priced in species/*.js (agent A); the entries below match the data
  calicobass: { base: 8,  perKg: 9 },
  sheephead:  { base: 10, perKg: 4 },
  flyingfish: { base: 3,  perKg: 20 },
  bonefish:   { base: 10, perKg: 6 },
  permit:     { base: 14, perKg: 3.5 },
  moray:      { base: 6,  perKg: 2 },
  amberjack:  { base: 15, perKg: 2 },
  mahi:       { base: 14, perKg: 4 },
  sailfish:   { base: 25, perKg: 2 },
  goliath:    { base: 20, perKg: 0.5 },
  swordfish:  { base: 30, perKg: 1.1 },
  marlin:     { base: 40, perKg: 1.0 },
  // Phase 4 legends (rarity.js): one-of-a-kind fish, priced like a trophy
  brassjaw:   { base: 200, perKg: 0.4 },
  palerider:  { base: 300, perKg: 1.5 },
  moonfish:   { base: 400, perKg: 3 },
  oldthunder: { base: 300, perKg: 1.0 },
  kelpking:   { base: 250, perKg: 4 },
  // the Emberpeak crater lake (islands-extra/crater-species.js; agent T), caught on the lake's hand line (the
  // sulphur molly and the arrow cichlid are released: see below)
  cratercichlid: { base: 10, perKg: 22 },
  embereel:      { base: 30, perKg: 40 },
};
// The sulphur molly and the arrow cichlid are endangered in the wild (docs/drafts/crater-species.md): the market does not buy
// them. They are measured and let go, and the scientist's catch register pays instead (cooking.js). Their species data keeps
// a price only because species/validate.mjs asks every catchable species for one.
for (const id of ['sulphurmolly', 'arrowcichlid']) delete ZONE_PRICES[id];

// Treasure found while diving (discoveries.js; bag items with speciesId 'loot-<kind>'). Sold on the market's Sell tab like
// fish, but it never spoils (state.freshness is 1 for loot) and has no weight price. Rough guide: a pearl is worth a good
// snapper, the giant pearl a big tuna, the temple's idol a whole day of fishing.
export const LOOT_PRICES = {
  'loot-pearl':      { base: 45, perKg: 0 },
  'loot-blackpearl': { base: 140, perKg: 0 },
  'loot-giantpearl': { base: 420, perKg: 0 },
  'loot-amphora':    { base: 70, perKg: 0 },
  'loot-goblet':     { base: 160, perKg: 0 },
  'loot-ring':       { base: 120, perKg: 0 },
  'loot-compass':    { base: 110, perKg: 0 },
  'loot-lantern':    { base: 60, perKg: 0 },
  'loot-obsidian':   { base: 90, perKg: 0 },
  'loot-idol':       { base: 1000, perKg: 0 },   // econ: was 1500, three hours of early fishing in one find
  // found on the sea floor (seafloor.js): minerals from the lava field and the brine lake, whalers' relics
  'loot-sulphur':    { base: 40, perKg: 0 },
  // Emberpeak and Gullhaven on land (islands-extra/emberpeak.js, gullhaven.js; agent T): fresh ember glass after an eruption is loot-obsidian above
  'loot-sulphurcrystal': { base: 55, perKg: 0 },
  'loot-snowobsidian':   { base: 110, perKg: 0 },
  'loot-moonstone':      { base: 240, perKg: 0 },
  'loot-fireopal':   { base: 480, perKg: 0 },
  'loot-whaletooth': { base: 75, perKg: 0 },
  'loot-scrimshaw':  { base: 260, perKg: 0 },
  'loot-brinesalt':  { base: 65, perKg: 0 },
  // the Tavari ruins (ruins.js, agent M): pottery and bronze from the sunken town and its sites, gold from the Last Landing
  'loot-ru-jar':      { base: 80, perKg: 0 },
  'loot-ru-lamp':     { base: 55, perKg: 0 },
  'loot-ru-earrings': { base: 380, perKg: 0 },
  'loot-ru-hooks':    { base: 130, perKg: 0 },
  'loot-ru-mirror':   { base: 220, perKg: 0 },
  'loot-ru-astro':    { base: 300, perKg: 0 },
  'loot-ru-armband':  { base: 650, perKg: 0 },
  'loot-ru-pendant':  { base: 900, perKg: 0 },
  // found in the kelp forest (kelpforest.js)
  'loot-lobster':    { base: 55, perKg: 0 },
  'loot-diveknife':  { base: 85, perKg: 0 },
  'loot-abalone':    { base: 70, perKg: 0 },
  'loot-spyglass':   { base: 150, perKg: 0 },
  'loot-ventore':    { base: 130, perKg: 0 },   // landmarks.js: chimney ore from the vents
  'loot-ambergris':  { base: 380, perKg: 0 },   // landmarks.js: found at the whale fall
  'loot-seaglass':   { base: 35, perKg: 0 },    // landmarks.js: worn glass from the drowned lighthouse
  // wrecks.js: from the wreck interiors (amphora, goblet and spyglass above are shared)
  'loot-oillamp': { base: 45, perKg: 0 },
  'loot-mirror': { base: 180, perKg: 0 },
  'loot-silver': { base: 320, perKg: 0 },
  'loot-astrolabe': { base: 260, perKg: 0 },
  'loot-bell': { base: 380, perKg: 0 },
  'loot-porcelain': { base: 200, perKg: 0 },
  'loot-rum': { base: 120, perKg: 0 },
  'loot-tobacco': { base: 60, perKg: 0 },
  'loot-pistol': { base: 150, perKg: 0 },
  'loot-telegraph': { base: 220, perKg: 0 },
  'loot-gauge': { base: 90, perKg: 0 },
  'loot-sewing': { base: 110, perKg: 0 },
  'loot-watch': { base: 140, perKg: 0 },
  'loot-sextant': { base: 240, perKg: 0 },
  'loot-flaregun': { base: 90, perKg: 0 },
  'loot-avwatch': { base: 130, perKg: 0 },
  'loot-depthgauge': { base: 160, perKg: 0 },
  'loot-chrono': { base: 300, perKg: 0 },
  'loot-binoculars': { base: 120, perKg: 0 },
  ...FIND_PRICES,   // activities.js: beachcombing finds and coconuts
};

// Prices from the species data (species/README.md: price { base, perKg }, or a number = perKg). A `like` variant without
// a price of its own sells like its base species; protected species have none.
function dataPrices() {
  const out = {}, byId = new Map(SPECIES_DATA.map((e) => [e.id, e]));
  for (const e of SPECIES_DATA) {
    let p = e.price, b = e;
    while (p === undefined && b.like && byId.has(b.like)) { b = byId.get(b.like); p = b.price; }
    if (p == null || e.protected) continue;
    out[e.id] = typeof p === 'number' ? { base: 0, perKg: p } : { base: p.base ?? 0, perKg: p.perKg ?? 0 };
  }
  return out;
}
