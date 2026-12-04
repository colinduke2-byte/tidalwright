// Catch log shared by spear fishing and rod fishing.
// createCatchLog(state, { nearBoat }) -> { add(entry) -> 'bag' | 'hold' | null, entries, onChange(fn), busy }
//   entry: { speciesId, name, length (m), weight (kg), method: 'spear' | 'rod' }
// add() hands the fish to state.addCatch, shows a toast saying where it went, and returns where.
// `entries` keeps every catch landed this session (including ones later released or sold).
// The inventory panel lives in inventory-ui.js.

const CSS = `
.tw-toast { position: fixed; left: 50%; top: calc(18px + env(safe-area-inset-top, 0px)); transform: translate(-50%, -12px);
  background: rgba(8, 30, 46, 0.86); color: #eaf7ff; padding: 10px 16px; border-radius: 10px; font-size: 14px;
  opacity: 0; transition: opacity .25s, transform .25s; pointer-events: none; text-align: center;
  max-width: calc(100vw - 64px); z-index: 20; }
.tw-toast.show { opacity: 1; transform: translate(-50%, 0); }
.tw-toast b { color: #ffd27a; }
.tw-toast span { display: block; color: #a9cbe0; font-size: 12px; }
.tw-toast.warn b { color: #ffb4a0; }
`;

const WHERE = { bag: 'in your bag', hold: 'in the boat\'s hold' };

export function createCatchLog(state, { nearBoat = () => false } = {}) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const toast = document.createElement('div'); toast.className = 'tw-toast'; toast.setAttribute('role', 'status'); document.body.appendChild(toast);
  const entries = [], listeners = [];
  let toastTimer = 0;

  function show(html, warn) {
    toast.innerHTML = html;
    toast.classList.toggle('warn', !!warn);
    toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
  }

  const log = {
    entries,
    busy: false,       // true while add() runs, so other toasts can skip the state's own 'message'
    onChange(fn) { listeners.push(fn); },
    add(entry) {
      log.busy = true;
      let where;
      try { where = state.addCatch(entry, { nearBoat: !!nearBoat() }); } finally { log.busy = false; }
      const cm = (entry.length * 100).toFixed(0);
      if (where) {
        entries.push(entry);
        const how = entry.method === 'spear' ? 'Speared' : 'Caught';
        show(`${how} a <b>${entry.name}</b><span>${cm} cm · ${fmtKg(entry.weight)} · ${WHERE[where]}</span>`);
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
};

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
  'loot-idol':       { base: 1500, perKg: 0 },
};
