// Tidewright game modes (Phase 6, agent econ): Normal and Survival, chosen at a new game. Phase 7 (agent modes) adds Wayfinder
// (wayfinder.js: no compass, no position on the map) and Creative (creative.js: the sandbox, saved under CREATIVE_SAVE_KEY).
//
//   const modes = createModes({ state, player, boat, world, market, danger, boatId });   // once, after those exist; boatId: () => id of the boat sailed (shipyard TIERS id)
//   modes.id / modes.isSurvival      the mode of the game in play (state.g.mode.id)
//   modes.meters()                   { food, water, rest } 0..100 (all 100 in Normal)
//   modes.eat({ food, water, rest, name })   what a meal restores. Agent "cook": call this, or state.emit('eat', entry). See COOK_STUB below.
//   modes.drink(points) / modes.rest(points) / modes.fillCask() / modes.setMode(id)
//   modes.caskExtra = () => litres   optional, set by integrate.js: more cask aboard (a story reward)
//   modes.penalty(kind)              1 when fed and rested; below 1 when low: kind 'swim' | 'breath' | 'walk'
//   menu.js                          shows MODES on the title screen and calls newGameMode(state, id) after state.newGame()
//   modes.isWayfinder / isCreative   Phase 7: wayfinder.js and creative.js read these (a getter each)
//
// NORMAL stays exactly as before: nothing below runs, nothing is drawn, no save field changes behaviour (state.g.mode = { id: 'normal' }).
// SURVIVAL: three gentle meters (food, water, rest) that fall with game time, are restored by food, water and sleep, and slow you a little
// when low. Nothing kills you: a meter held at empty for two game hours is a black-out, handled by danger.js like a shark bite (the bag's
// fish are lost, money, gear and the hold are safe), and you wake with the meters partly restored.
//
// Every number is in the two tables at the top so the economy can be tuned in one place. Pure data, safe to import from node.

// ───────────────────────────── the data ─────────────────────────────
export const MODES = {
  normal: {
    id: 'normal', name: 'Normal', sub: 'Fish, sail and dive. No need to eat or drink.',
    welcome: 'Start at Driftwood Key with a small boat and a place to come home to. Sail to Gullhaven when you need supplies or company. Fish the shallows, dive the reefs and lend a hand to boats in trouble. You can take the day as it comes.',
    tips: ['Ease the sheet before a gust takes the boat over.', 'A pale patch often means sand. Darker water may hide a deeper channel.', 'Drop anchor before fishing if the wind keeps carrying you past the reef.',
      'The market board gives you a reason to bring a particular catch home.', 'Leave room to turn when you come alongside a boat in trouble.', 'A covered landing is a good place to wait out a shower.'],
  },
  survival: {
    id: 'survival', name: 'Survival', sub: 'Eat, drink and rest as you go. Plan long voyages.',
    welcome: 'A voyage starts with water in the cask and food in the locker. Eat, drink and rest as you go. A good anchorage gives you time to cook or sleep when the next landing is far away. Before a long passage, put fresh fish on ice or buy provisions that have already been cured.',
    tips: ['Fill the water cask before leaving a settled island.', 'Use the fresh catch first. Leave the dried stores for later.', 'Salted fish keeps well, but it still takes water to soak it.',
      'Rest in shelter before taking a tired crew through a rough passage.', 'Keep biscuit dry and leave room in the stores for rain gear.', 'Check the cask and ice chest before deciding whether to make another crossing.'],
  },
  // Phase 7 (agent modes): the two below. Their own code is in wayfinder.js and creative.js; this file keeps the data and the save.
  wayfinder: {
    id: 'wayfinder', name: 'Wayfinder', sub: 'No compass, no position on the map, no waypoint. Steer by sun, stars, swell, birds and land.',
    welcome: 'There is no compass strip and the map does not show where you are. Read the sea instead: the sun by day, the stars by night, the long swell, the birds and the islands you know. Press U at sea to read the signs around you. The journal has a page on how.',
    tips: ['The sun comes up on one side of the sky and goes down on the other. Learn which.', 'The long swell keeps its direction for hours. Feel which way it lifts the boat.', 'Seabirds fly out to sea at dawn and home to land at dusk.',
      'A high island shows from far off. A low one shows only when you are close.', 'Polaris stands over the north all night. The Pole Star chart shows you how to find it.', 'Note how long you sailed and in what direction. That is dead reckoning.'],
  },
  creative: {
    id: 'creative', name: 'Creative', sub: 'Every boat and part unlocked, money no object. Set the time and the weather. Kept apart from your other saves.',
    welcome: 'This is the sandbox. Every boat is yours, every upgrade is fitted, and the shipyard storage holds every part. Money is no object. Open the pause menu and choose Sandbox to set the time and the weather. This game is saved apart from your normal game.',
    tips: ['Every boat is waiting at the shipwright\'s bench. Switch between them there.', 'The best of every part is in storage. Fit what you like.', 'Set a storm to see how each boat handles it.',
      'Stop the clock to keep a sunset for as long as you want.', 'Fog and a night sky make good practice for Wayfinder mode.', 'The sandbox save never touches your normal game.'],
  },
};
export const MODE_ORDER = ['normal', 'survival', 'wayfinder', 'creative'];
/** Each Creative game is saved under its own key, so a sandbox never replaces a normal game (state.saveKey, menu.js). */
export const CREATIVE_SAVE_KEY = 'tidewright.save.creative.v1';
export const MAIN_SAVE_KEY = 'tidewright.save.v1';   // state.js SAVE_KEY (not imported: this file imports nothing)
/** A known mode id (own keys only: 'toString' is not a mode). */
export const isMode = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(MODES, id);
export const saveKeyFor = (id) => (id === 'creative' ? CREATIVE_SAVE_KEY : MAIN_SAVE_KEY);
/** Creative numbers. money: what the purse is filled to; floor: below this it is filled again (money is no object). */
export const CREATIVE = { money: 1000000, floor: 500000, weather: ['natural', 'calm', 'breezy', 'squall', 'storm', 'fog'] };

/** Survival numbers. One game day is 20 minutes of play (state.js DAY_SECONDS), so "per day" is per 20 minutes. */
export const SURVIVAL = {
  max: 100,
  start: { food: 80, water: 90, rest: 100 },
  // points lost per game day while sailing or standing (about: food lasts 3.3 days, water 2.2, rest 2.5 since the last sleep)
  drainPerDay: { food: 30, water: 45, rest: 40 },
  // multipliers by what the player is doing (player.mode); anything not listed counts as 1
  activity: { walk: { food: 1.1, water: 1.2, rest: 1.1 }, swim: { food: 1.4, water: 1.5, rest: 1.7 }, dive: { food: 1.5, water: 1.6, rest: 1.8 }, helm: { food: 0.8, water: 0.9, rest: 0.9 } },
  nightRest: 1.25,                       // staying up through the night tires you faster (20:00 to 05:30)
  sleepDrain: 0.35,                      // while asleep, food and water fall at this share of the day rate
  levels: { low: 30, veryLow: 12 },      // notice and the first penalty at low, the second at veryLow, the third at empty (0)
  // penalties by how many of the three meters are low [none, low, very low, empty]; the worst meter counts
  penalty: { swim: [1, 0.92, 0.82, 0.66], breath: [1, 0.9, 0.78, 0.6], walk: [1, 0.96, 0.9, 0.8] },
  blur: [0, 0.15, 0.35, 0.6],            // edge darkening of the view, 0..1
  blackoutHours: 2,                      // game hours at empty before a black-out
  wake: { food: 35, water: 45, rest: 60 },   // meters after a black-out
  restPerSleepHour: 14.5,                // rest gained for each game hour asleep (a full night from 22:00 to 06:00 fills it)
  skipNight: [18, 6],                    // a clock skip while the game is paused, starting in these hours (from, until), counts as sleep unless modes.sleeping(false) was called
  // water: free from the spring at the hut and the tap at the dock; a cask aboard (litres by boat id); 1 litre = 12 points
  pointsPerLitre: 12,
  caskLitres: { sloop: 20, dinghy: 4, skiff: 8, cutter: 40, smack: 60, lugger: 50, catamaran: 80, schooner: 80, classic: 100, junk: 140, ketch: 200, yacht: 30, brig: 300, barque: 800, outrigger: 12, fjordboat: 30 },
  autoSipBelow: 40,                      // aboard with the cask: sip from it when water falls under this
  // provisions bought on shore, until cooking has its own dishes: a meal at the market stall
  meal: { price: 8, food: 40, water: 8 },
  springPoints: 55,                      // one drink at the spring
};

/** What eating restores, as a documented stub until the cook agent's dishes exist. cook: pass your own numbers to modes.eat(), or emit 'eat'.
 *  food 0..100 is how much of the food meter a dish fills. These are the suggested values for COOKING-TRADE.md's dishes. */
export const COOK_STUB = {
  rawFish: { food: 8, name: 'raw fish' },          // eaten raw: poor, but better than nothing
  broth: { food: 20, water: 10, name: 'fish broth' },
  grilled: { food: 35, name: 'grilled fish' },
  curry: { food: 55, water: 5, rest: 5, name: 'coconut fish curry' },
  feast: { food: 70, water: 10, rest: 10, name: 'a full meal' },
  smoked: { food: 30, name: 'smoked fish' },       // keeps for weeks; fills less than fresh
  biscuit: { food: 15, name: 'ship\'s biscuit' },
  salad: { food: 18, water: 8, name: 'sea grape salad' },
};

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DAY = 20 * 60;   // state.js DAY_SECONDS: kept here so this file imports nothing

// ───────────────────────────── pure functions (node tests) ─────────────────────────────
export const emptyMode = (id = 'normal') => (id === 'survival'
  ? { id: 'survival', ...SURVIVAL.start, cask: 0, zero: 0, blackouts: 0 }
  : id === 'creative' ? { id: 'creative', wx: 'natural', freeze: 0, unlocked: 0 }
  : id === 'wayfinder' ? { id: 'wayfinder' }
  : { id: 'normal' });

/** Old saves have no mode: they are Normal. Unknown ids and damaged fields are repaired, never trusted. */
export function migrateMode(m) {
  if (!m || typeof m !== 'object' || !isMode(m.id)) return emptyMode('normal');
  if (m.id === 'normal' || m.id === 'wayfinder') return { id: m.id };
  if (m.id === 'creative') {
    const c = emptyMode('creative');
    c.wx = CREATIVE.weather.includes(m.wx) ? m.wx : 'natural'; c.freeze = m.freeze ? 1 : 0; c.unlocked = m.unlocked ? 1 : 0;
    return c;
  }
  const out = emptyMode('survival');
  for (const k of ['food', 'water', 'rest']) out[k] = Number.isFinite(m[k]) ? clamp(m[k], 0, SURVIVAL.max) : out[k];
  out.cask = Number.isFinite(m.cask) ? Math.max(0, m.cask) : 0;
  out.zero = Number.isFinite(m.zero) ? Math.max(0, m.zero) : 0;
  out.blackouts = Number.isFinite(m.blackouts) ? Math.max(0, m.blackouts | 0) : 0;
  return out;
}

/** Called by menu.js right after state.newGame(). Returns the mode record. */
export function newGameMode(state, id) {
  state.g.mode = emptyMode(isMode(id) ? id : 'normal');
  if ('saveKey' in state) state.saveKey = saveKeyFor(state.g.mode.id);   // a Creative game saves apart from the normal game
  if (state.g.mode.id === 'survival') state.g.mode.cask = SURVIVAL.caskLitres.sloop;   // the cask starts full
  if (state.emit) state.emit('mode', state.g.mode.id);
  return state.g.mode;
}

/** How far down each meter is: 0 fine, 1 low, 2 very low, 3 empty. */
export const levelOf = (v) => (v <= 0 ? 3 : v < SURVIVAL.levels.veryLow ? 2 : v < SURVIVAL.levels.low ? 1 : 0);
export const worstLevel = (m) => Math.max(levelOf(m.food), levelOf(m.water), levelOf(m.rest));

/** Advance the meters by dt game seconds. activity: a player.mode string. hour: 0..24. Returns the record (changed in place). */
export function stepMeters(m, dt, { activity = 'helm', hour = 12, sleeping = false } = {}) {
  if (m.id !== 'survival' || !(dt > 0)) return m;
  const a = SURVIVAL.activity[activity] || { food: 1, water: 1, rest: 1 };
  const night = hour < 5.5 || hour >= 20 ? SURVIVAL.nightRest : 1;
  const k = dt / DAY, S = SURVIVAL;
  if (sleeping) { m.food = clamp(m.food - S.drainPerDay.food * S.sleepDrain * k, 0, S.max); m.water = clamp(m.water - S.drainPerDay.water * S.sleepDrain * k, 0, S.max); return m; }
  m.food = clamp(m.food - S.drainPerDay.food * a.food * k, 0, S.max);
  m.water = clamp(m.water - S.drainPerDay.water * a.water * k, 0, S.max);
  m.rest = clamp(m.rest - S.drainPerDay.rest * a.rest * night * k, 0, S.max);
  // a meter held at empty counts toward the black-out; any food, water or rest above zero resets it
  if (m.food <= 0 || m.water <= 0 || m.rest <= 0) m.zero += dt; else m.zero = 0;
  return m;
}
export const penaltyOf = (m, kind) => (m.id === 'survival' ? SURVIVAL.penalty[kind][worstLevel(m)] : 1);
export const blackoutDue = (m) => m.id === 'survival' && m.zero >= SURVIVAL.blackoutHours / 24 * DAY;
/** Which meter is to blame for a black-out, for the sentence "Thirst took the fish in your bag." */
export function blackoutCause(m) {
  const worst = ['water', 'food', 'rest'].reduce((b, k) => (m[k] < m[b] ? k : b), 'water');
  return { water: 'Thirst took', food: 'Hunger took', rest: 'Exhaustion took' }[worst];
}
export function applyRestore(m, r) {
  if (m.id !== 'survival' || !r) return m;
  for (const k of ['food', 'water', 'rest']) if (Number.isFinite(r[k]) && r[k] > 0) m[k] = clamp(m[k] + r[k], 0, SURVIVAL.max);
  if (m.food > 0 && m.water > 0 && m.rest > 0) m.zero = 0;
  return m;
}
/** Asleep for dt game seconds (a clock skip at night, or modes.sleeping(true)): rest rises, food and water fall at the sleeping rate. */
export function stepSleep(m, dt) {
  if (m.id !== 'survival' || !(dt > 0)) return m;
  stepMeters(m, dt, { sleeping: true });
  m.rest = clamp(m.rest + SURVIVAL.restPerSleepHour * dt / (DAY / 24), 0, SURVIVAL.max); m.zero = 0;
  return m;
}
/** Sleeping from `hour` until 06:00: rest comes back to full, food and water fall at the sleeping rate for those hours. */
export function applySleep(m, hour) {
  if (m.id !== 'survival') return m;
  const hours = hour >= 6 ? 24 - hour + 6 : 6 - hour;
  stepMeters(m, hours / 24 * DAY, { sleeping: true });
  m.rest = SURVIVAL.max; m.zero = 0;
  return m;
}
export const litresFor = (boatId) => SURVIVAL.caskLitres[boatId] ?? 20;

// ───────────────────────────── the game side ─────────────────────────────
const CSS = `
.twmodes { position: fixed; left: max(14px, env(safe-area-inset-left)); bottom: calc(14px + env(safe-area-inset-bottom, 0px)); z-index: 30; display: none; width: 8.4em;
  font: 400 12px/1.3 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #eaf7ff; pointer-events: none; }
.twmodes.on { display: block; }
.twmodes div { background: rgba(8,30,46,0.62); border-radius: 7px; padding: 5px 8px 6px; display: grid; gap: 4px; }
.twmodes p { margin: 0; display: grid; grid-template-columns: 3.1em 1fr; gap: 6px; align-items: center; }
.twmodes i { display: block; height: 5px; border-radius: 3px; background: rgba(255,255,255,0.16); overflow: hidden; }
.twmodes b { display: block; height: 100%; width: 100%; background: #8fd6a8; transform-origin: left; }
.twmodes p.low b { background: #ffd27a; } .twmodes p.vlow b, .twmodes p.empty b { background: #ff9d86; }
.twmodes small { color: #a9cbe0; font-size: 11px; margin-top: 1px; }
.twmodes-blur { position: fixed; inset: 0; z-index: 29; pointer-events: none; opacity: 0; transition: opacity 1.2s;
  background: radial-gradient(ellipse at 50% 50%, rgba(10,16,24,0) 45%, rgba(10,16,24,0.85) 100%); }
`;

/** Wires survival into the running game. In Normal mode it does nothing at all: no wrapped call changes a result, nothing is drawn. */
export function createModes({ state, player = null, boat = null, world = null, market = null, danger = null, boatId = () => 'sloop', say = null } = {}) {
  const doc = typeof document !== 'undefined' ? document : null;
  const tell = (t) => { if (say) say(t); else state.emit('message', t); };
  let panel = null, blur = null, rows = null, caskEl = null, shown = '', lastBlur = -1;
  const mode = () => (state.g.mode && state.g.mode.id ? state.g.mode : (state.g.mode = emptyMode('normal')));
  const survival = () => mode().id === 'survival';

  if (doc) {
    const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    panel = doc.createElement('div'); panel.className = 'twmodes'; panel.setAttribute('role', 'status'); panel.setAttribute('aria-label', 'Food, water and rest');
    panel.innerHTML = '<div>' + [['food', 'Food'], ['water', 'Water'], ['rest', 'Rest']].map(([k, n]) => `<p data-k="${k}"><span>${n}</span><i><b></b></i></p>`).join('') + '<small class="cask"></small></div>';
    blur = doc.createElement('div'); blur.className = 'twmodes-blur';
    doc.body.append(panel, blur);
    rows = Object.fromEntries([...panel.querySelectorAll('p')].map((p) => [p.dataset.k, p])); caskEl = panel.querySelector('.cask');
  }

  const capacity = () => litresFor(boatId()) + (typeof api.caskExtra === 'function' ? Math.max(0, api.caskExtra() | 0) : 0);   // caskExtra: integrate.js (a crew member's cask)
  const aboard = () => !!(boat && player && (player.mode === 'helm' || player.mode === 'crew' || (player.position && Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < 6)));
  const notice = (k, before, after) => {
    const lv0 = levelOf(before), lv1 = levelOf(after); if (lv1 <= lv0 || lv1 === 0) return;
    const w = { food: ['You are getting hungry.', 'You are very hungry. Eat soon.', 'You are starving. Eat now.'], water: ['You are getting thirsty.', 'You are very thirsty. Drink soon.', 'You are parched. Drink now.'],
      rest: ['You are getting tired.', 'You are very tired. Find a bed or an anchorage.', 'You are exhausted. Sleep now.'] };
    tell(w[k][lv1 - 1]);
  };

  function paint() {
    const m = mode(), on = m.id === 'survival';
    if (panel) panel.classList.toggle('on', on);
    if (!on) { if (blur && lastBlur !== 0) { blur.style.opacity = 0; lastBlur = 0; } return; }
    const key = [m.food | 0, m.water | 0, m.rest | 0, m.cask | 0].join();
    if (key !== shown && rows) {
      shown = key;
      for (const k of ['food', 'water', 'rest']) { const p = rows[k], lv = levelOf(m[k]); p.className = lv === 0 ? '' : lv === 1 ? 'low' : lv === 2 ? 'vlow' : 'empty'; p.querySelector('b').style.transform = `scaleX(${m[k] / SURVIVAL.max})`; }
      const cap = capacity(); if (caskEl) caskEl.textContent = `Water cask ${Math.round(m.cask)} of ${cap} litres`;
    }
    const b = SURVIVAL.blur[worstLevel(m)];
    if (blur && b !== lastBlur) { lastBlur = b; blur.style.opacity = b; }
  }

  // ---- time: wrap state.advanceTime and state.sleep (index.html needs no edit). Both do nothing in Normal mode.
  // A clock skip (travel.js: sleep aboard, the hired skipper, fast travel) calls advanceTime while the game is paused behind its card. At night that
  // is sleep; the owner of the skip can say so exactly with modes.sleeping(true/false) (false: it is a voyage, not sleep). An ordinary frame is never paused.
  let forcedSleep = null;
  const nightSkip = (h) => h >= SURVIVAL.skipNight[0] || h < SURVIVAL.skipNight[1];
  const advance0 = state.advanceTime.bind(state);
  state.advanceTime = (dt) => {
    const hour0 = state.hour();
    advance0(dt);
    if (!survival() || !(dt > 0)) return;
    const m = mode(), before = { food: m.food, water: m.water, rest: m.rest };
    const asleep = forcedSleep != null ? forcedSleep : (state.paused && nightSkip(hour0));
    if (asleep) stepSleep(m, dt); else stepMeters(m, dt, { activity: state.paused ? 'helm' : (player ? player.mode : 'helm'), hour: state.hour() });
    for (const k of ['food', 'water', 'rest']) notice(k, before[k], m[k]);
    // aboard with water in the cask: take a sip when thirsty
    if (m.water < SURVIVAL.autoSipBelow && m.cask > 0 && aboard()) {
      const need = Math.min(m.cask, (SURVIVAL.autoSipBelow + 20 - m.water) / SURVIVAL.pointsPerLitre);
      m.cask -= need; m.water += need * SURVIVAL.pointsPerLitre; tell(`You drank ${need.toFixed(1)} litres from the cask. ${Math.round(m.cask)} left.`);
    }
    if (blackoutDue(m) && danger && !danger.blackedOut) {
      m.blackouts++; m.zero = 0; danger.hurt(1, { text: blackoutCause(m) });
    }
    paint();
  };
  const sleep0 = state.sleep.bind(state);
  state.sleep = () => { if (survival()) applySleep(mode(), state.hour()); sleep0(); paint(); };
  if (danger && danger.onWake) danger.onWake(() => { if (survival()) { const m = mode(); applyRestore(m, { food: Math.max(0, SURVIVAL.wake.food - m.food), water: Math.max(0, SURVIVAL.wake.water - m.water), rest: Math.max(0, SURVIVAL.wake.rest - m.rest) }); m.zero = 0; paint(); } });

  // ---- penalties through the existing stat channel: swim speed and breath. Walking is read with modes.penalty('walk').
  const stat0 = state.stat.bind(state);
  state.stat = (name) => { const v = stat0(name); return !survival() ? v : name === 'swimSpeed' ? v * penaltyOf(mode(), 'swim') : name === 'breathSeconds' ? v * penaltyOf(mode(), 'breath') : v; };

  // ---- sources: the spring at the hut, the tap at the dock, a meal at the market stall (all only in Survival)
  const api = {
    get id() { return mode().id; }, get isSurvival() { return survival(); },
    get isWayfinder() { return mode().id === 'wayfinder'; }, get isCreative() { return mode().id === 'creative'; },
    meters() { const m = mode(); return m.id === 'survival' ? { food: m.food, water: m.water, rest: m.rest } : { food: 100, water: 100, rest: 100 }; },
    get cask() { return mode().cask || 0; }, get capacity() { return capacity(); },
    penalty(kind) { return penaltyOf(mode(), kind); },
    eat(entry) { if (!survival() || !entry) return false; applyRestore(mode(), entry); tell(`You ate ${entry.name || 'a meal'}.`); paint(); state.emit('change'); return true; },
    drink(points) { if (!survival()) return false; applyRestore(mode(), { water: points }); paint(); state.emit('change'); return true; },
    rest(points) { if (!survival()) return false; applyRestore(mode(), { rest: points }); paint(); state.emit('change'); return true; },
    fillCask() { if (!survival()) return false; const m = mode(); m.cask = capacity(); tell(`You filled the water cask: ${m.cask} litres.`); paint(); state.emit('change'); return true; },
    /** Switch the running game. Survival or Wayfinder to Normal is allowed (the meters are dropped, the compass comes back); anything else is
     *  refused: those modes start at a new game, and a Creative game never becomes a normal one (its save is kept apart). */
    setMode(id) {
      const m = mode();
      if (id === 'normal' && (m.id === 'survival' || m.id === 'wayfinder')) { state.g.mode = { id: 'normal' }; paint(); state.emit('mode', 'normal'); state.emit('change'); state.save(); return true; }
      return id === m.id;
    },
    /** The owner of a clock skip says whether it is sleep (true), a voyage (false), or lets modes.js guess (null). Always set it back to null. */
    sleeping(v) { forcedSleep = v == null ? null : !!v; },
    paint, COOK_STUB, SURVIVAL, MODES,
  };
  state.on('eat', (e) => api.eat(e));
  state.on('mode', () => { shown = ''; paint(); });
  state.on('load', () => { state.g.mode = migrateMode(state.g.mode); shown = ''; paint(); });
  state.g.mode = migrateMode(state.g.mode);

  if (world && typeof state.addInteractable === 'function') {
    const hut = world.hut, dock = world.dock, st = market && market.stall;
    if (hut) state.addInteractable({ id: 'spring', x: hut.x + 3, z: hut.z + 3, r: 3, label: 'E drink from the spring', enabled: survival, use: () => { api.drink(SURVIVAL.springPoints); tell('The spring water is cold and sweet.'); } });
    if (dock) state.addInteractable({ id: 'water-tap', x: dock.x, z: dock.zroot, r: 3.2, label: 'E fill the water cask', enabled: survival, use: () => { api.fillCask(); api.drink(SURVIVAL.springPoints); } });
    // the meal is a step to the side of the stall's front, so the stall (E open the market) still wins where it did
    if (st) state.addInteractable({ id: 'meal', x: (st.front ? st.front.x : st.x) + Math.cos(st.ry || 0) * 2.6, z: (st.front ? st.front.z : st.z) - Math.sin(st.ry || 0) * 2.6, r: 1.6, label: `E buy a meal, ${SURVIVAL.meal.price} coins`, enabled: survival,
      use: () => {
        if (state.g.money < SURVIVAL.meal.price) { tell(`A meal costs ${SURVIVAL.meal.price} coins and you have ${state.g.money}.`); return; }
        state.addMoney(-SURVIVAL.meal.price); api.eat({ food: SURVIVAL.meal.food, water: SURVIVAL.meal.water, name: 'bread and fish stew' });
      } });
  }
  paint();
  return api;
}
