// Tidewright on Steam: achievements and stats (docs/STEAM-ACHIEVEMENTS.md, docs/PHASE10.md wave 1).
//
// The game's 61 achievements (achievements.js) get stable Steamworks API names here. They never change once Colin has entered
// them on the Steamworks site: the game's own id is the key, so a rename of an achievement's display text changes nothing.
// In the desktop app each unlock goes to Steam through window.tidewrightDesktop.steam (preload.js -> desktop/steam.js);
// on the web link there is no bridge and this does nothing. The game runs the same with or without Steam, and with the app ID
// still null (desktop/steam.js) the main process simply ignores the calls.
//
//   createSteamAchievements({ state, bridge })  -> { start(), unlock(id), syncStats(), onLoad(), active }
//     bridge: { status(), unlockAchievement(apiName), setStat(apiName, whole number) }   (the desktop bridge, or a mock in tests)
//   steamAchievementName(id) -> API name | null          steamStatValues(state) -> { API name: whole number }

export const STEAM_NAMES = {
  'wind-across-the-beam': 'TW_WIND_ACROSS_THE_BEAM',
  'across-the-wind': 'TW_ACROSS_THE_WIND',
  'holding-ground': 'TW_HOLDING_GROUND',
  'easy-alongside': 'TW_EASY_ALONGSIDE',
  'a-fitting-start': 'TW_A_FITTING_START',
  'a-varied-fleet': 'TW_A_VARIED_FLEET',
  'reef-before-rain': 'TW_REEF_BEFORE_RAIN',
  'time-on-paper': 'TW_TIME_ON_PAPER',
  'first-fish-aboard': 'TW_FIRST_FISH_ABOARD',
  'back-to-water': 'TW_BACK_TO_WATER',
  'clear-of-roots': 'TW_CLEAR_OF_ROOTS',
  'every-pot-home': 'TW_EVERY_POT_HOME',
  'a-clean-shot': 'TW_A_CLEAN_SHOT',
  'breadth-of-tackle': 'TW_BREADTH_OF_TACKLE',
  'measured-and-released': 'TW_MEASURED_AND_RELEASED',
  'one-last-run': 'TW_ONE_LAST_RUN',
  'below-the-steps': 'TW_BELOW_THE_STEPS',
  'back-with-breath': 'TW_BACK_WITH_BREATH',
  'a-wrecks-outline': 'TW_A_WRECKS_OUTLINE',
  'sand-underfoot': 'TW_SAND_UNDERFOOT',
  'clear-lift': 'TW_CLEAR_LIFT',
  'all-the-marks': 'TW_ALL_THE_MARKS',
  'the-quay-pelican': 'TW_THE_QUAY_PELICAN',
  'a-careful-visit': 'TW_A_CAREFUL_VISIT',
  'four-clear-views': 'TW_FOUR_CLEAR_VIEWS',
  'wings-over-water': 'TW_WINGS_OVER_WATER',
  'found-on-foot': 'TW_FOUND_ON_FOOT',
  'a-distant-blow': 'TW_A_DISTANT_BLOW',
  'the-whole-list': 'TW_THE_WHOLE_LIST',
  'a-roof-ashore': 'TW_A_ROOF_ASHORE',
  'picked-at-home': 'TW_PICKED_AT_HOME',
  'smoke-over-breakfast': 'TW_SMOKE_OVER_BREAKFAST',
  'room-to-settle': 'TW_ROOM_TO_SETTLE',
  'water-through-glass': 'TW_WATER_THROUGH_GLASS',
  'back-to-the-shore': 'TW_BACK_TO_THE_SHORE',
  'hot-off-the-grill': 'TW_HOT_OFF_THE_GRILL',
  'fresh-at-the-quay': 'TW_FRESH_AT_THE_QUAY',
  'paid-both-ways': 'TW_PAID_BOTH_WAYS',
  'goods-for-goods': 'TW_GOODS_FOR_GOODS',
  'the-table-is-laid': 'TW_THE_TABLE_IS_LAID',
  'everyone-ashore': 'TW_EVERYONE_ASHORE',
  'through-the-squall': 'TW_THROUGH_THE_SQUALL',
  'home-under-tow': 'TW_HOME_UNDER_TOW',
  'a-place-here': 'TW_A_PLACE_HERE',
  'one-at-the-helm': 'TW_ONE_AT_THE_HELM',
  'hands-on-deck': 'TW_HANDS_ON_DECK',
  'a-shared-supper': 'TW_A_SHARED_SUPPER',
  'marks-in-stone': 'TW_MARKS_IN_STONE',
  'where-water-stood': 'TW_WHERE_WATER_STOOD',
  'a-coast-remembered': 'TW_A_COAST_REMEMBERED',
  'a-far-shore': 'TW_A_FAR_SHORE',
  'the-cold-coast': 'TW_THE_COLD_COAST',
  'a-day-by-the-vane': 'TW_A_DAY_BY_THE_VANE',
  'stores-to-spare': 'TW_STORES_TO_SPARE',
  'every-sea-charted': 'TW_EVERY_SEA_CHARTED',
  'the-long-paddle': 'TW_THE_LONG_PADDLE',
  'oars-in-the-fjord': 'TW_OARS_IN_THE_FJORD',
  'warm-again': 'TW_WARM_AGAIN',
  'dry-for-a-morning': 'TW_DRY_FOR_A_MORNING',
  'a-ship-of-four-masts': 'TW_A_SHIP_OF_FOUR_MASTS',
  'down-from-the-davits': 'TW_DOWN_FROM_THE_DAVITS',
};

// Steam stats (all whole numbers), read from the saved game. `goal` is the target of the achievement behind it, which Colin
// sets as the progress bar's maximum on the Steamworks site. `of` lists those achievements by game id. A stat with no
// achievement behind it still shows on the player's Steam profile.
const count = (state, key) => { const L = state?.g?.achProg?.[key]; return Array.isArray(L) ? L.length : 0; };
const whole = (v) => (Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), 2147483647) : 0);
export const STEAM_STATS = [
  { api: 'TW_STAT_FISH_CAUGHT', name: 'Fish caught', of: [], goal: 0, read: (s) => whole(s?.g?.stats?.caught) },
  { api: 'TW_STAT_FISH_SOLD', name: 'Fish sold', of: [], goal: 0, read: (s) => whole(s?.g?.stats?.sold) },
  { api: 'TW_STAT_COINS_EARNED', name: 'Coins earned from fish', of: [], goal: 0, read: (s) => whole(s?.g?.stats?.earned) },
  { api: 'TW_STAT_MILES_SAILED', name: 'Nautical miles sailed', of: [], goal: 0, read: (s) => whole((s?.g?.achProg?.sailedM ?? 0) / 1852) },
  { api: 'TW_STAT_BOAT_KINDS_SAILED', name: 'Kinds of boat sailed between islands', of: ['a-varied-fleet'], goal: 4, read: (s) => count(s, 'fleet') },
  { api: 'TW_STAT_FISHING_METHODS', name: 'Fishing methods used', of: ['breadth-of-tackle'], goal: 4, read: (s) => count(s, 'methods') },
  { api: 'TW_STAT_WRECKS_PHOTOGRAPHED', name: 'Wrecks photographed', of: ['a-wrecks-outline'], goal: 3, read: (s) => count(s, 'wrecks') },
  { api: 'TW_STAT_SEABIRDS_IDENTIFIED', name: 'Seabird species identified', of: ['wings-over-water'], goal: 10, read: (s) => count(s, 'seabirds') },
  { api: 'TW_STAT_LAND_ANIMALS_PHOTOGRAPHED', name: 'Land animal species photographed', of: ['found-on-foot'], goal: 5, read: (s) => count(s, 'land') },
  { api: 'TW_STAT_BIRDS_IDENTIFIED', name: 'Bird species identified', of: ['the-whole-list'], goal: 64, read: (s) => count(s, 'birds') },
  { api: 'TW_STAT_CROPS_HARVESTED', name: 'Kinds of crop harvested', of: ['picked-at-home'], goal: 3, read: (s) => count(s, 'crops') },
];

export const steamAchievementName = (id) => STEAM_NAMES[id] ?? null;
export function steamStatValues(state) {
  const out = {};
  for (const s of STEAM_STATS) { try { out[s.api] = s.read(state); } catch (e) { out[s.api] = 0; } }
  return out;
}

// The one line the game shows in the desktop app when Steam is not running (docs/DESKTOP.md). `status` is what
// window.tidewrightDesktop.steam.status() returns: { available, code?, reason? }. A build with no app ID yet (dev runs, the
// closed beta) is not an error, so it says nothing.
export const NO_STEAM_LINE = 'Steam is not running, so achievements and friend invites are off. Your game and saves are not affected. Start Steam and restart Tidewright to turn them on.';
export const noSteamLine = (status) => (status && status.available === false && status.code === 'not-running' ? NO_STEAM_LINE : '');

/** Sends unlocks and stats to Steam through `bridge`. Safe with no bridge, a bridge that throws, or Steam not running.
 *  eligible(): false while the game is one whose progress does not count on Steam (the Creative sandbox, or any mode but normal):
 *  the game still records the achievement, Steam is just not told. A call counts as sent only when the bridge answers true, so a
 *  refused or failed one is tried again at the next unlock, save or load. */
export function createSteamAchievements({ state, bridge, eligible = () => true }) {
  const has = !!bridge && typeof bridge.unlockAchievement === 'function';
  let active = false, started = false;
  const sent = new Set();            // API names Steam took this run
  const flying = new Set();          // API names (achievements and stats) with a call not yet answered
  const queued = new Set();          // ids unlocked before the first answer from status()
  const lastStat = new Map();        // stat API name -> the last value Steam took
  const can = () => { try { return !!eligible(); } catch (e) { return false; } };

  // Runs a bridge call; `done` hears true only when the bridge answered true.
  function call(key, fn, done) {
    if (flying.has(key)) return;
    flying.add(key);
    let r;
    try { r = fn(); } catch (e) { flying.delete(key); return; }
    Promise.resolve(r).then((v) => { if (v === true) done(); }, () => {}).finally(() => flying.delete(key));
  }
  function send(id) {
    const api = STEAM_NAMES[id];
    if (!api || sent.has(api) || !can()) return;
    call(api, () => bridge.unlockAchievement(api), () => sent.add(api));
  }
  function syncStats() {
    if (!active || typeof bridge.setStat !== 'function' || !can()) return;
    for (const [api, v] of Object.entries(steamStatValues(state))) {
      if (lastStat.get(api) === v) continue;
      call(`${api}=${v}`, () => bridge.setStat(api, v), () => lastStat.set(api, v));
    }
  }
  const earned = () => Object.keys(STEAM_NAMES).filter((id) => Number.isSafeInteger(state?.g?.achievements?.[id]) && state.g.achievements[id] > 0);
  // A loaded game tells Steam everything it has already earned (Steam ignores repeats): this covers achievements earned on
  // the web link or before the Steam app existed.
  function pushAll() { if (!active) return; for (const id of earned()) send(id); syncStats(); }

  return {
    get active() { return active; },
    /** Asks the bridge once whether Steam is running for this build; until it answers, unlocks wait in a queue. */
    async start() {
      if (!has) return false;
      let st = null;
      try { st = await bridge.status(); } catch (e) { st = null; }
      started = true; active = !!(st && st.available);
      if (active) { for (const id of queued) send(id); pushAll(); }
      queued.clear();
      return active;
    },
    unlock(id) {
      if (!has || !STEAM_NAMES[id]) return;
      if (!started) { queued.add(id); return; }
      if (active) { send(id); syncStats(); }
    },
    syncStats,
    onLoad() { pushAll(); },   // (an achievement belongs to the Steam account, so one Steam took is never sent again this run)
  };
}

/** The desktop app, Steam not running: one plain line at the top of the page, once per start, which a click (or 15 seconds)
 *  hides. Returns the text shown, or '' when nothing is shown. Solo play, saves and everything else carry on. */
export async function showNoSteamNotice({ bridge, doc = typeof document !== 'undefined' ? document : null, setTimer = setTimeout } = {}) {
  if (!bridge || typeof bridge.status !== 'function' || !doc || !doc.body) return '';
  let status = null;
  try { status = await bridge.status(); } catch (e) { return ''; }
  const text = noSteamLine(status);
  if (!text) return '';
  const d = doc.createElement('div');
  d.id = 'twNoSteamNote';
  d.setAttribute('role', 'status');
  d.style.cssText = 'position:fixed;left:50%;top:52px;transform:translateX(-50%);z-index:100;max-width:min(720px,90vw);' +
    'padding:8px 14px;border-radius:10px;background:rgba(17,37,45,0.92);color:#fff;font:14px/1.4 system-ui,"Segoe UI",sans-serif;cursor:pointer';
  d.textContent = text;
  const hide = () => { try { d.remove(); } catch (e) { /* gone */ } };
  d.addEventListener('click', hide);
  setTimer(hide, 15000);
  doc.body.appendChild(d);
  return text;
}
