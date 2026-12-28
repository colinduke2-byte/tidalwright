// Game state hub for Phase 1. Owned by the lead. Every module reads and changes game data through this.
// createGameState() -> state (see PHASE1.md for the contract).

import { migrateSave, versionOf, SAVE_VERSION } from './save-migrate.js';   // the save format version and the steps between versions (Phase 10)
import { saveStore, FILE_KEYS } from './save-store.js';               // Phase 9: localStorage on the web link, files (Steam Cloud) in the desktop app

export const SAVE_KEY = 'tidewright.save.v1';
export { SAVE_VERSION };
// nearestInteractable's hold: another interactable must be this much nearer (m) to take E from the one shown, unless the point
// asked from jumped more than `jump` m since the last ask (player.js asks every 0.15 s: a run, 6 m/s, is 0.9 m in that time).
export const NEAR = { hyst: 0.6, jump: 1.5 };
export const DAY_SECONDS = 20 * 60;          // one in-game day = 20 real minutes

// Upgrade levels 0..3. Each stat is read with state.stat(name).
export const UPGRADES = {
  rod:   { name: 'Fishing rod', levels: ['Bamboo rod', 'Fibreglass rod', 'Carbon rod', 'Deep-sea rod'], price: [0, 120, 400, 1200] },
  spear: { name: 'Spear',       levels: ['Pole spear', 'Hawaiian sling', 'Band speargun', 'Pneumatic gun'],  price: [0, 100, 350, 1000] },
  fins:  { name: 'Fins and mask', levels: ['Bare feet', 'Short fins', 'Long fins', 'Freediving set'], price: [0, 80, 300, 900] },
  sails: { name: 'Sails',       levels: ['Patched canvas', 'New canvas', 'Racing cut', 'Laminate'],    price: [0, 150, 500, 1500] },
  hold:  { name: 'Fish hold',   levels: ['Crate', 'Ice box', 'Insulated hold', 'Large hold'],         price: [0, 90, 300, 900] },
  bag:   { name: 'Fish bag',    levels: ['Small bag', 'Shoulder bag', 'Dive bag', 'Large dive bag'],  price: [0, 60, 200, 600] },
};
const STATS = {
  castRange:    ['rod',   [28, 34, 40, 46]],          // max rod cast, m
  lineStrength: ['rod',   [1, 1.25, 1.55, 1.9]],      // multiplies snap threshold
  reelSpeed:    ['rod',   [1, 1.15, 1.3, 1.5]],
  spearRange:   ['spear', [8, 10, 12.5, 15]],         // underwater throw, m
  spearSpeed:   ['spear', [1, 1.15, 1.3, 1.5]],
  swimSpeed:    ['fins',  [1, 1.15, 1.3, 1.45]],
  breathSeconds:['fins',  [45, 60, 75, 95]],
  sailDrive:    ['sails', [1, 1.07, 1.14, 1.22]],     // multiplies sail force
  holdKg:       ['hold',  [120, 250, 500, 1000]],       // boat fish hold capacity, kg
  bagSlots:     ['bag',   [6, 9, 12, 16]],            // fish carried on foot/swimming
};

export function emptyGame() {
  return {
    version: SAVE_VERSION,
    money: 25,
    time: 7 / 24 * DAY_SECONDS,                // seconds into the current day (starts 07:00)
    day: 1,
    upgrades: { rod: 0, spear: 0, fins: 0, sails: 0, hold: 0, bag: 0 },
    bag: [],                                   // fish items carried by the player
    hold: [],                                  // fish items in the boat's hold
    stats: { caught: 0, sold: 0, earned: 0, best: {} },   // best: speciesId -> heaviest kg
    explored: '',                              // map fog of war (map.js format "e1:cell:half:base64")
    waypoint: null,                            // { x, z } placed on the map
    found: {},                                 // discoveries.js: id -> day found (places 'place:<id>', pickups, tablets, notes)
    world: null,                               // { boat:{x,z,heading,anchor?,reef?}, player:{mode,x,y,z,facing} } written by the lead on save
                                               // (anchor 1 = down, reef 0..3; saves from before Phase 4 have neither: anchor up, full sail)
                                               // v3 adds world.region ('home' = region 0) and world.origin { ix, iz }; positions are local to the region
    voyage: null,                              // v3: null, or { from, to, seed, day0, stores, legKm } while at sea between regions (Phase 11 wave 3)
    chart: { regions: {}, log: [] },           // v3: per-region fog (regions[id].explored) and the voyage log; g.explored stays region 0's
  };
}

let nextId = 1;
const SAVE_SLOTS = FILE_KEYS.filter((k) => k.startsWith('tidewright.save.'));   // the normal game and the Creative sandbox

export function createGameState() {
  const listeners = new Map();
  const seen = new Map();      // save key -> the text this page last loaded or wrote under it (null: none was there at New game)
  // A load holds the world until the lead has put the boat where the save says (worldApplied(), index.html applyWorld): a load
  // handler that saves (an achievement earned by the 'change' event) would otherwise write the new game's spawn over the loaded
  // place. A save asked for by the load's own events is owed and written once the world is applied; any other save meanwhile
  // (closing the window while a region loads) writes the loaded world as it is, never writeWorld().
  const loadHold = { on: false, inLoad: false, owed: false };
  // The text of a loaded save from an older version, until a copy of it is safely stored (save-store.js keepOriginal). True when nothing is
  // waiting. While the copy cannot be made, save() leaves the old save as it is and says that saving failed.
  let unkept = null;
  const keepUnkept = () => {
    if (!unkept) return true;
    let ok = false; try { ok = S.store.keepOriginal(unkept.key, unkept.raw) !== false; } catch (e) { ok = false; }
    if (ok || unkept.key !== S.saveKey || !SAVE_SLOTS.includes(unkept.key)) unkept = null;
    return !unkept;
  };
  const interactables = [];
  /** True when the stored save is one this page neither loaded nor wrote: another tab saved since. */
  const otherTabSaved = () => {
    if (!seen.has(S.saveKey)) return false;
    try { const cur = S.store.getItem(S.saveKey); return cur != null && cur !== seen.get(S.saveKey); } catch (e) { return false; }
  };
  const near = { it: null, x: NaN, z: NaN };   // nearestInteractable's last pick and where it was asked from (NEAR)
  const S = {
    g: emptyGame(),
    paused: false,                              // menus set this; the main loop stops simulating while true
    UPGRADES,

    // ---- events: 'change' (any data change), 'catch' (item), 'money', 'upgrade' (key, level), 'time' (hour int), 'load', 'message' (text)
    on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); return () => S.off(ev, fn); },
    off(ev, fn) { const a = listeners.get(ev); if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    emit(ev, ...args) { for (const fn of listeners.get(ev) ?? []) { try { fn(...args); } catch (e) { console.error(e); } } },

    // ---- stats from upgrades
    stat(name) { const [k, vals] = STATS[name]; return vals[Math.min(vals.length - 1, S.g.upgrades[k] ?? 0)]; },
    upgradeLevel(k) { return S.g.upgrades[k] ?? 0; },
    nextUpgrade(k) { const lv = S.upgradeLevel(k), U = UPGRADES[k]; return lv + 1 < U.levels.length ? { level: lv + 1, name: U.levels[lv + 1], price: U.price[lv + 1] } : null; },
    buyUpgrade(k) {
      const n = S.nextUpgrade(k); if (!n) return { ok: false, reason: 'Already at the best one.' };
      if (S.g.money < n.price) return { ok: false, reason: `Not enough money: it costs ${n.price} coins and you have ${S.g.money}.` };
      S.g.money -= n.price; S.g.upgrades[k] = n.level;
      S.emit('money', S.g.money); S.emit('upgrade', k, n.level); S.emit('change'); S.save();
      return { ok: true };
    },

    // ---- money
    addMoney(n) { S.g.money = Math.round(S.g.money + n); S.emit('money', S.g.money); S.emit('change'); },

    // ---- fish items. item = { id, speciesId, name, length, weight, method, caughtDay, caughtTime }
    holdKgUsed() { return S.g.hold.reduce((a, f) => a + f.weight, 0); },
    bagFull() { return S.g.bag.length >= S.stat('bagSlots'); },
    /** Add a catch. Goes to the bag; if the bag is full and nearBoat, to the hold if it fits. Returns 'bag' | 'hold' | null (no room).
     *  entry.prefer === 'hold' (a big fish landed at the boat): near the boat it goes to the hold only, never the bag. */
    addCatch(entry, { nearBoat = false, at = null } = {}) {
      const item = { id: nextId++, speciesId: entry.speciesId, name: entry.name, length: entry.length, weight: entry.weight,
        method: entry.method, caughtDay: S.g.day, caughtTime: S.g.time };
      let where = null;
      const fitsHold = nearBoat && S.holdKgUsed() + item.weight <= S.stat('holdKg'), holdOnly = entry.prefer === 'hold' && nearBoat;
      if (holdOnly) { if (fitsHold) { S.g.hold.push(item); where = 'hold'; } }
      else if (!S.bagFull()) { S.g.bag.push(item); where = 'bag'; }
      else if (fitsHold) { S.g.hold.push(item); where = 'hold'; }
      if (!where) { S.emit('message', holdOnly ? 'No room in the boat\'s hold for this fish. Sell fish or buy a bigger hold.' : 'Your fish bag is full. Put fish in the boat\'s hold or sell them.'); return null; }
      S.g.stats.caught++;
      const b = S.g.stats.best; b[item.speciesId] = Math.max(b[item.speciesId] ?? 0, item.weight);
      S.emit('catch', item, where, at); S.emit('change');   // (at: { x, z } when it was not caught where you are: a pot)
      return where;
    },
    /** Treasure found while diving (discoveries.js): goes in the bag like a fish, never spoils, is not a catch. Returns 'bag' or null. */
    addLoot(entry) {
      if (S.bagFull()) return null;
      const item = { id: nextId++, speciesId: entry.speciesId, name: entry.name, length: entry.length, weight: entry.weight, method: 'found', loot: entry.loot || true,
        caughtDay: S.g.day, caughtTime: S.g.time };
      S.g.bag.push(item); S.emit('change');
      return 'bag';
    },
    /** A fish or find from another player (cooptrade.js): it keeps its own catch day, so its freshness is right, and it is not
     *  counted as your catch. Goes to `to` ('bag' or 'hold') when there is room. Returns where it went, or null. */
    giveItem(entry, to = 'bag') {
      if (to === 'bag' ? S.bagFull() : S.holdKgUsed() + entry.weight > S.stat('holdKg')) return null;
      const item = { ...entry, id: nextId++ };
      S.g[to === 'bag' ? 'bag' : 'hold'].push(item); S.emit('change');
      return to === 'bag' ? 'bag' : 'hold';
    },
    /** Move items between 'bag' and 'hold'. Returns number moved (stops when the destination is full). */
    moveFish(ids, from, to) {
      let n = 0;
      for (const id of ids) {
        const src = S.g[from], i = src.findIndex((f) => f.id === id); if (i < 0) continue;
        const f = src[i];
        if (to === 'bag' && S.bagFull()) break;
        if (to === 'hold' && S.holdKgUsed() + f.weight > S.stat('holdKg')) break;
        src.splice(i, 1); S.g[to].push(f); n++;
      }
      if (n) S.emit('change');
      return n;
    },
    removeFish(ids) {
      const set = new Set(ids); let n = 0;
      for (const k of ['bag', 'hold']) { const before = S.g[k].length; S.g[k] = S.g[k].filter((f) => !set.has(f.id)); n += before - S.g[k].length; }
      if (n) S.emit('change');
      return n;
    },
    /** Freshness 1..0.4: fish lose value over in-game days. */
    freshness(item) { if (item.loot) return 1; const age = (S.g.day - item.caughtDay) + (S.g.time - item.caughtTime) / DAY_SECONDS; return Math.max(0.4, 1 - Math.max(0, age - 0.5) * 0.3); },

    // ---- time of day
    hour() { return S.g.time / DAY_SECONDS * 24; },
    clockText() { const h = S.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `Day ${S.g.day}, ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; },
    isNight() { const h = S.hour(); return h < 5.5 || h > 20; },
    advanceTime(dt) {
      const before = Math.floor(S.hour());
      S.g.time += dt;
      while (S.g.time >= DAY_SECONDS) { S.g.time -= DAY_SECONDS; S.g.day++; }
      const after = Math.floor(S.hour());
      if (after !== before) S.emit('time', after);
    },
    /** Sleep until 06:00 next morning (or today if before 6). Autosaves. */
    sleep() {
      const h = S.hour(); if (h >= 6) S.g.day++;
      S.g.time = 6 / 24 * DAY_SECONDS; S.emit('time', 6); S.emit('change'); S.save();
    },

    // ---- interactables: anything the player can use with E (market stall, hut bed, ...)
    // { id, x, z, r (reach, m), label (e.g. 'E open the market'), enabled?: () => bool, use: () => void, region?: id or '*' }
    // region (Phase 11): unset means the home sea; index.html passes regiongate.js here() as `keep`, so away from home they rest.
    interactables,
    addInteractable(it) { interactables.push(it); return () => { const i = interactables.indexOf(it); if (i >= 0) interactables.splice(i, 1); }; },
    // The pick holds (Phase 14 follow-up): when two are in reach at nearly the same distance (Gullhaven's tavern door and Treve
    // walking past it), the one shown last stays until another is NEAR.hyst m nearer or it goes out of reach, so the E prompt
    // does not swap back and forth. A jump of the asking point (a teleport, a new place) starts afresh.
    nearestInteractable(x, z, keep = null) {
      let best = null, bd = Infinity, lastD = Infinity;
      for (const it of interactables) {
        if (keep && !keep(it)) continue;
        if (it.enabled && !it.enabled()) continue;
        const d = Math.hypot(x - it.x, z - it.z); if (d > it.r) continue;
        if (it === near.it) lastD = d;
        if (d < bd) { bd = d; best = it; }
      }
      if (best !== near.it && lastD < Infinity && Math.hypot(x - near.x, z - near.z) < NEAR.jump && lastD - NEAR.hyst < bd) best = near.it;
      near.it = best; near.x = x; near.z = z;
      return best;
    },

    // ---- save / load (save-store.js: localStorage on the web link, files in the desktop app; wrapped: storage can be blocked)
    writeWorld: null,          // the lead sets this: () => ({ boat, player }) captured into g.world on save
    saveKey: SAVE_KEY,         // modes.js: a Creative game saves under its own key (menu.js picks the key before New game or Continue)
    store: saveStore,
    /** now: write to the disk before returning (manual save, Quit, closing the window), so a failure shows at once. */
    save({ now = false, over = false } = {}) {
      // over: the player pressed Save, so it may replace a save another tab made (that one goes to the backups first). Any other
      // save leaves it alone and says so ('savefail', 'tab'): two open tabs would otherwise undo each other's progress.
      if (loadHold.inLoad && !now) { loadHold.owed = true; return true; }
      if (!keepUnkept()) { S.emit('savefail', 'store'); return false; }   // (the save of before the update could not be copied: it is not written over)
      loadHold.owed = false;
      const tab = otherTabSaved();
      if (tab && !over) { S.emit('savefail', 'tab'); return false; }
      if (S.writeWorld && !loadHold.on) {   // a place that cannot be read keeps the last good one: the rest of the save still counts
        try { const w = S.writeWorld(); if (!w || !w.boat || (Number.isFinite(w.boat.x) && Number.isFinite(w.boat.z))) S.g.world = w; else console.error('The boat has no readable position, so the save keeps the last one.'); } catch (e) { console.error(e); }
      }
      try { S.g.savedAt = Date.now();   // (the wall-clock time of this save: Restore a backup shows it, backup-restore.js; no game rule reads it)
      const text = JSON.stringify(S.g); S.store.setItem(S.saveKey, text, { now, keep: tab }); seen.set(S.saveKey, text); S.emit('saved'); return true; }
      catch (e) { S.emit('savefail', 'store'); return false; }
    },
    /** Closing the tab or window mid-game (index.html): save, but only over this page's own save. If the stored save is not
     *  the one this page last loaded or wrote (another tab saved since, a test edited it, or this page never loaded or
     *  started a game under that key, as with ?play links), it is left alone. Returns true when it saved. */
    saveOnClose() {
      const k = S.saveKey;
      if (!seen.has(k)) return false;
      let cur = null; try { cur = S.store.getItem(k); } catch (e) { return false; }
      if (cur !== seen.get(k)) return false;
      return S.save({ now: true });
    },
    hasSave(key = S.saveKey) { try { return !!S.store.getItem(key); } catch (e) { return false; } },
    load() {
      try {
        const raw = S.store.getItem(S.saveKey); if (!raw) return false;
        const parsed = JSON.parse(raw), g = migrate(parsed); if (!g) return false;
        unkept = null; if (versionOf(parsed) < SAVE_VERSION && S.store.keepOriginal) { unkept = { key: S.saveKey, raw }; keepUnkept(); }   // an older save: keep its text as it was, once, before the first save over it
        const id = 1 + Math.max(0, ...g.bag.map((f) => f.id), ...g.hold.map((f) => f.id), ...otherHolds(g).map((f) => f.id));   // before S.g changes: a bad save fails without leaving half of itself loaded
        S.g = g; nextId = id; loadHold.on = !!S.writeWorld; loadHold.owed = false;
        for (const k of SAVE_SLOTS) { try { seen.set(k, S.store.getItem(k)); } catch (e) { /* storage blocked */ } }   // (creative.js may move a loaded game to its own slot)
        loadHold.inLoad = loadHold.on;
        try { S.emit('load', g); S.emit('money', g.money); S.emit('change'); } finally { loadHold.inLoad = false; }
        return true;
      } catch (e) { return false; }
    },
    /** The lead calls this once the loaded world is in place (index.html applyWorld): saves run again, and an owed one is written now. */
    worldApplied() { const owed = loadHold.on && loadHold.owed; loadHold.on = false; loadHold.owed = false; if (owed) S.save(); },
    /** True from a load until worldApplied(): a save keeps the loaded world. */
    get worldHeld() { return loadHold.on; },
    newGame() {
      loadHold.on = false; loadHold.owed = false;
      for (const k of SAVE_SLOTS) { try { seen.set(k, S.store.getItem(k)); } catch (e) { /* storage blocked */ } }   // New game was confirmed over these
      unkept = null; S.g = emptyGame(); nextId = 1; S.emit('load', S.g); S.emit('money', S.g.money); S.emit('change'); },
    deleteSave() { try { S.store.removeItem(S.saveKey); } catch (e) { /* storage blocked */ } },
  };
  return S;
}

/** Fish aboard the boats that are not being sailed (shipyard.js keeps them in g.yard.fleet[tier].hold): their ids count for nextId. */
function otherHolds(g) {
  const fl = g.yard && g.yard.fleet, op = g.outposts && g.outposts.sites;   // (and fish left in outpost storage, outposts.js)
  const stored = op && typeof op === 'object' ? Object.values(op).flatMap((s) => (s && Array.isArray(s.store) ? s.store.filter((f) => f && Number.isFinite(f.id)) : [])) : [];
  if (g.home && Array.isArray(g.home.ice)) stored.push(...g.home.ice.filter((f) => f && Number.isFinite(f.id)));   // (and on ice at the Key, home-perks.js)
  if (!fl || typeof fl !== 'object') return stored;
  return Object.values(fl).flatMap((b) => (b && Array.isArray(b.hold) ? b.hold.filter((f) => f && Number.isFinite(f.id)) : [])).concat(stored);
}

function migrate(g) { return migrateSave(g, emptyGame()); }
