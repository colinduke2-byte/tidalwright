// Tidewright: the first hour, an optional guided start (docs/drafts/phase9-first-hour.md, the lead's build notes first).
//
//   const firstHour = createFirstHour({ state, menu, boat, player, docking, journal, yard, get: () => window.__tw, busy, onTitle });
//     create it after char-ui.js (it wraps menu.onNewGame after char-ui does)
//   firstHour.update(dt)   once per frame, paused or not (the journal and the market pause the game; their steps must still count)
//
// How it plays. After New game a small card at the bottom offers "Show me the ropes" or "I know my way around". The guided
// route is a list of steps (STEPS). Each step shows one line near the bottom of the screen and waits; nothing here blocks
// input, pauses the game or moves the camera. Actions are recorded from the start of the game whatever the current step,
// so a step whose action the player already did completes as soon as it comes up (the anchor already down, for one).
// A step that waits long gets one extra line from the nearest character, once.
//
// Coins (the lead's decision): the tutorial asks for no purchases. Instead of the draft's purse, mullet and research
// money paying for the rod holder and the sheet block (25 + 20 + 20 - 35 - 30 = 0), the guided route GIVES the
// first rod holders (fitted) and the cheapest part that fits the boat (in storage), and pays or takes no coins.
// The rod holders come with the first sale, the part at the shipwright's in Gullhaven.
// Skipping, turning the guide off in Settings and finishing all grant the same two gifts exactly once, so every route ends
// with the same parts and the same coins.
//
// Keys come from the live Controls table (menu.js CONTROLS), never from the draft's letters.
// Save: state.g.firstHour (optional; see firstHourOf). A save without it is a game from before this, which is not offered
// the guide and gets no gifts. The pure parts (firstHourOf, sampleFlags, record, advance, grantGifts, skipFirstHour, keyOf, promptOf)
// run in node: tests/firsthour/rules.mjs.
import { ISLANDS } from './atlas.js';
import { setGuided } from './hour-flag.js';   // the shared flag the random world events consult
import { CONTROLS } from './menu.js';
import { DAY_SECONDS } from './state.js';
import { UPGRADES, partFits, KIND_OF, slotCap } from './shipyard.js';

export const TUNING = {
  stuckS: 6, stuckM: 4, stuckShowS: 14,   // held on the bottom this long, within this many metres of one spot: the line about the way off (stuckLine), shown so long, once in a game
  steerKnots: 1,          // the steer step: a reach counts once she moves this fast (a boat at rest reads as a beam reach)
  reachKnots: 3,          // the trim step: this fast on a reach...
  reachS: 4,              // ...for this many seconds
  knots: 1.943844,        // m/s to knots
  inIrons: 0.62,          // rad off the bow: closer than this is head to wind (ocean.js POINTS_OF_SAIL)
  upwind: 1.9,            // rad: a side counts for a tack while the wind is forward of this
  downwind: 2.3,          // rad: past this the boat is running, and the tack watch starts again (a gybe is not a tack)
  tackKnots: 1,           // she must still be moving after the turn
  gullR: 950,             // m from Gullhaven's centre: a waypoint this close marks it
  endHoldS: 12,           // s of play the random events still wait once the hour is done, so that its last line is not written over
  nudgeS: 150,            // s of play on one step before its one extra line (a long sail); a step with a nudgeS of its own says it sooner
  tackS: 75,              // s of trying to tack before the guide lets it go (she has steered and made her 3 knots already)
  anchorHintM: 14,        // m of water or less under her before the extra line about the pale sand is said
  offerS: 1.2,            // s of play after New game before the offer card shows (after the character maker closes)...
  offerMaxS: 9,           // ...and after the opening messages at the top have gone (the sailor's line, "Click to look around"), at most this long
  offerDrive: 0.12,       // while that card waits, her sails draw this share of what they could, so that she is not a kilometre out before it is read
  offerHoldS: 90,         // s of play the random events also wait while the offer card has not been answered
  hintBottomPx: 24,       // the hint sits this far above the bottom edge...
  stillPx: 36,            // ...and this much more over the breath bar: the spear's own line stands between them (spear.js .tw-spear)
  keysGapPx: 8,           // ...or this far above the key strip (index.html #hint, bottom left) where the two would overlap
  syncS: 0.5,             // s between Settings checkbox refreshes
  lineS: 4, lineWordS: 0.3, lineMaxS: 12,   // the character's line stays above the hint this long: 4 s + 0.3 s a word, at most 12 s
};

const GULL = ISLANDS.find((I) => I.id === 'cliffs');

/** The steps of the guided route, in order. flag: the recorded action that completes it. who/say: the character's line when
 *  the step comes up (the "why"); prompt: the one-line hint (the "what", under 12 words, keys as {action}); nudge: one extra line. */
export const STEPS = [
  { id: 'steer', helm: 'sail', flag: 'reach', who: 'Demelza', say: 'Bring the wind round until it comes across your side.', nudgeS: 40,
    prompt: 'Steer with {steer} until the wind is on your side.', nudge: 'Turn the bow away from the wind a little more.' },
  { id: 'trim', helm: 'sail', flag: 'speed', who: 'Demelza', say: 'Ease the sheet until the sail draws without flapping.', nudgeS: 40,
    prompt: 'Trim with {trim} until she makes 3 knots.', nudge: 'Let the sail out until it stops shaking, then bring it in a touch.' },
  // (a turn that does not count must never hold a beginner up: after tackS of trying it is let go, 'tackLater')
  { id: 'tack', helm: 'sail', flag: 'tack', or: ['tackLater'], who: 'Demelza', say: 'Build a little speed, then turn through the wind until the sail fills on the other side.', nudgeS: 45,
    prompt: 'Steer with {steer} through the wind onto the other side.', nudge: 'Get some speed first, then turn steadily through the wind.' },
  { id: 'anchor', helm: 'boat', flag: 'anchored', who: 'Demelza', say: 'Drop it over the pale sand and give her time to settle.', nudgeS: 60,
    late: 'You can practise that later. Find some pale sand near the shore.',   // (said instead when the tack was let go)
    prompt: 'Press {anchor} to drop the anchor.', nudge: 'Put the anchor down over the pale sand near the beach.' },
  { id: 'rod', flag: 'rod', who: 'Demelza', say: 'Take the rod now the boat has stopped.', nudgeS: 12,
    prompt: 'Press {rod} to take the rod in hand.', nudge: 'The rod is your second tool.' },
  { id: 'cast', flag: 'cast', who: 'Demelza', say: 'A short cast will reach the fish from here.', nudgeS: 15,
    prompt: 'Hold {cast}, then let go to cast.', nudge: 'Try the little ripple beside the boat.' },
  { id: 'catch', flag: 'caught', who: 'Demelza', say: 'French grunts and yellowtail snappers feed over this sand. Wait for the float to go right under.', nudgeS: 60,
    prompt: 'Click {strike} as the float goes under. Hold to reel.', nudge: 'Let the float go right under before you strike.' },
  // (the first look under the boat, where she lies at anchor over the fish: raising the anchor instead passes it by)
  { id: 'dive', flag: 'dived', or: ['weighed'], who: 'Demelza', say: 'Swim beside your boat and see what is under her.', nudgeS: 25,
    prompt: 'Go over the side, then press {dive} to dive.', nudge: 'Walk to the rail and press {use}. Or raise the anchor if you would rather sail.',
    alt: { helm: 'Press {use} to stand up from the tiller.', deck: 'Press {jump} to jump over the side.', water: 'Press {dive} to dive.' } },
  { id: 'weigh', helm: 'boat', flag: 'weighed', who: 'Demelza', say: 'Anchor up before you fill the sail.', nudgeS: 25,
    prompt: 'Press {anchor} to raise the anchor.', nudge: 'The anchor has to come up before she will sail.' },
  // (the dock: under sail in the new game's wind, onshore at the jetty, she still runs at 4 to 7 knots with the sail let right
  // out and bumps; the oars take the sail off her and row at about 2 knots, and she stops soon after the rowing does)
  { id: 'dock', helm: 'boat', flag: 'moored', who: 'Demelza', say: 'Sail close, then take the sail off her and row in. She stops soon after you stop rowing.', nudgeS: 90,
    prompt: 'Row in with the oars ({oars}), then press {moor} to moor.', nudge: 'Slow down off the jetty, put the oars out and row in beside it.',
    alt: { rowing: 'Row slowly alongside the jetty, then press {moor} to moor.', anchored: 'Press {anchor} to raise the anchor.' } },
  { id: 'sell', flag: 'sold', who: 'Demelza', say: 'Step away from the tiller, then go ashore. The fish stall by the dock pays for anything fresh.', nudgeS: 30, gift: 'rods',
    prompt: 'Step ashore with {use}, then press {use} at the fish stall.', nudge: 'Walk forward from the tiller first. Beside it you take the helm again.',
    alt: { helm: 'Press {use} to stand up from the tiller.', deck: 'Walk away from the tiller, then press {use} to step ashore.', walk: 'Press {use} at the fish stall by the dock.' } },
  // (the first improvement for the boat, and the work on offer at home: the journal opens at its Quests page. Sailing off passes it by)
  { id: 'work', flag: 'quests', or: ['marked', 'mooredGull'], who: 'Demelza', say: '', nudgeS: 25,   // the line names the first gift (giftLine)
    prompt: 'Press {journal} to see the work on offer here.', nudge: 'I have work nearby. Look in the journal before you leave.' },
  { id: 'mark', flag: 'marked', who: 'Demelza', say: 'Mark Gullhaven before you take the boat out.', nudgeS: 40,
    prompt: 'Press {map}, then click Gullhaven to mark it.', nudge: 'Gullhaven is the big island to the north-west.' },
  { id: 'gull', helm: 'boat', flag: 'mooredGull', who: 'Morwenna', say: 'Ease the sail early on the way in. She will carry on a little.',
    prompt: 'Sail to Gullhaven and moor at the quay with {moor}.', nudge: 'Ease your sail before you reach the quay.', alt: { anchored: 'Press {anchor} to raise the anchor.' } },
  { id: 'yard', flag: 'yard', who: 'Piran', gift: 'store', say: '', nudgeS: 60,   // the line names the second gift (giftLine)
    prompt: 'Press {use} at the shipwright\'s slip to see your gifts.', nudge: 'The slip is across the harbour, where the boats are hauled out.' },
];
/** What a step that is done at the helm (helm: 'boat', or 'sail' when it needs the sail up) says while the player is somewhere else, or
 *  while the boat is held: its own prompt names a key that does nothing there. A step's own alt goes first. */
export const HELM_ALT = {
  water: 'Swim back to the boat and press {use} to climb aboard.',
  walk: 'Go back to the boat and press {use} to climb aboard.',
  deck: 'Go to the tiller and press {use} to take the helm.',
  rowing: { sail: 'Press {oars} to put the oars away.' },
  anchored: { sail: 'Press {anchor} to raise the anchor.' },
  moored: 'Hold {use} at the tiller to cast off.',
};
/** Below deck, for every step but the two that are done in the journal and on the map. */
export const BELOW = 'Go to the door and press {use} to go up on deck.';
export const STEP_IDS = STEPS.map((s) => s.id);
const STEP_BY = Object.fromEntries(STEPS.map((s) => [s.id, s]));
export const FINISH_LINE = { who: 'Demelza', say: 'That is your first hour done. The journal has the rest.' };

// ---------- keys, from the live Controls table ----------
/** Where each prompt's key is found in menu.js CONTROLS: a test on the row's description. */
export const KEY_ROWS = {
  steer: /^Steer$/, trim: /^Trim the sails$/, anchor: /^Drop or raise the anchor$/, rod: /^Take the rod in hand$/,
  cast: /^Hold to cast/, oars: /^Oars out or in/, strike: /^Float bait: click when the float goes under/, moor: /throw the lines and moor/,
  use: /^Use what is nearby/, map: /^Map:/, dive: /^Dive, and keep going down$/, journal: /^Journal:/, jump: /^Jump$/,
};
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
/** The keys of one action as the Controls card lists them: ['A', 'D'], or null when the table has no such row. */
export function keyOf(action, controls = CONTROLS) {
  const re = KEY_ROWS[action]; if (!re) return null;
  for (const [, rows] of controls) for (const [k, text] of rows) {
    if (!re.test(text)) continue;
    const keys = [...String(k).matchAll(/<kbd>(.*?)<\/kbd>/g)].map((m) => unesc(m[1]));
    return keys.length ? keys : [String(k)];
  }
  return null;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** A step's prompt with its keys filled in: html (keys in <kbd>) or plain text. where: the player's place (whereOf), for a step that
 *  says something else there. */
export function promptOf(step, { html = false, controls = CONTROLS, where = '' } = {}) {
  const alt = step.alt || {}, away = step.helm && HELM_ALT[where], held = where === 'moored' || where === 'anchored';
  return (where === 'below' && step.id && step.id !== 'work' && step.id !== 'mark' ? BELOW : alt[where] || (away && typeof away === 'object' ? away[step.helm] : away) || (held && alt.helm) || step.prompt).split(/(\{[a-z]+\})/).map((part) => {
    const m = /^\{([a-z]+)\}$/.exec(part);
    if (!m) return html ? esc(part) : part;
    const keys = keyOf(m[1], controls) || ['?'];
    return html ? keys.map((k) => `<kbd>${esc(k)}</kbd>`).join(' ') : keys.join(' ');
  }).join('');
}

/** The way off the bottom, said once in a game. She backs off what her bow has met and sails off what her stern has (ocean.js st.metEnd: 1 her bow). */
export function stuckLine(end = 1, { html = false, controls = CONTROLS } = {}) {
  const K = (a) => (keyOf(a, controls) || []).map((k) => (html ? `<kbd>${esc(k)}</kbd>` : k)), [on, back] = K('trim'), turn = K('steer');
  if (!on || !back || turn.length < 2) return '';
  return end < 0 ? `Stuck on the bottom? Hold ${on} to drive her off.` : `Stuck on the bottom? Hold ${back} to back her off, then turn away with ${turn[0]} or ${turn[1]}.`;
}

/** Where the player is, for the steps whose instruction depends on it: 'moored', 'anchored', 'rowing' or 'helm' at the tiller, 'deck', 'below',
 *  'walk' (ashore) or 'water'. */
export function whereOf(player, rowing, boat = null, docking = null) {
  const m = player && player.mode;
  if (m === 'helm') return docking && docking.moored ? 'moored' : boat && (boat.anchorState ? boat.anchorState !== 'up' : boat.anchored) ? 'anchored' : rowing && rowing.out ? 'rowing' : 'helm';
  return m === 'crew' ? player.indoors ? 'below' : 'deck' : m === 'walk' ? 'walk' : m === 'swim' || m === 'dive' ? 'water' : '';
}

// ---------- the gifts ----------
/** The two gifts for a boat tier: the first rod holders, and the cheapest part on sale that fits her (not a rare one). */
export function giftsFor(tier = 0, ups = UPGRADES, fits = partFits) {
  let cheap = null, best = Infinity;
  for (const k of Object.keys(ups)) {
    if (k === 'rods' || !fits(tier, k)) continue;
    const lv = ups[k].levels[0]; if (!lv || lv.rare) continue;
    if (lv.price < best) { best = lv.price; cheap = k; }
  }
  return { fit: 'rods', store: cheap };
}
/** Gives the gifts, each once: 'rods', the rod holders, fitted to the boat being sailed when she has a free slot of their kind
 *  (storage otherwise); 'store', the cheap part, in storage; both without which. f.gifts is 1 when both are given, f.rods when the
 *  rod holders are ('fitted' or 'stored'). Returns true when it gave something now. Pays and takes no coins. */
export function grantGifts(g, cat = {}, which = 'all') {
  const fh = firstHourOf(g); if (fh.gifts || (which === 'rods' && fh.rods)) return false;
  const ups = cat.UPGRADES || UPGRADES, fits = cat.partFits || partFits, kindOf = cat.KIND_OF || KIND_OF, cap = cat.slotCap || slotCap;
  const y = g.yard; if (!y || typeof y !== 'object' || !y.fleet) return false;   // shipyard.js makes it on load; wait until it has
  if (!Array.isArray(y.store)) y.store = [];
  const tier = y.tier | 0, boat = y.fleet[tier]; if (!boat) return false;
  if (!boat.up || typeof boat.up !== 'object') boat.up = {};
  const { fit, store } = giftsFor(tier, ups, fits);
  if (!fh.rods) {
    const kind = kindOf[fit], used = Object.keys(boat.up).filter((k) => kindOf[k] === kind && (boat.up[k] | 0) > 0).length;
    if (fits(tier, fit) && !(boat.up[fit] | 0) && used < cap(tier, kind)) { boat.up[fit] = 1; fh.rods = 'fitted'; } else { y.store.push({ k: fit, lv: 1 }); fh.rods = 'stored'; }
  }
  if (which === 'rods') return true;
  if (store) y.store.push({ k: store, lv: 1 });
  fh.gifts = 1;
  return true;
}
/** The line for a gift, in a plain sentence that says where it really went: which 'rods', 'store', or both. stored: the rod holders
 *  had no free slot and went into storage. */
export function giftLine(tier = 0, which = 'all', stored = false, ups = UPGRADES, fits = partFits) {
  const { fit, store } = giftsFor(tier, ups, fits);
  const a = ups[fit].levels[0].name, b = store ? ups[store].levels[0].name.toLowerCase() : '';
  if (which === 'rods') return stored ? 'You have earned a pair of rod holders. They are waiting in storage, and you can fit them at the shipyard.' : 'You have earned a pair of rod holders. They will fish while you sail.';
  if (which === 'store') return `A ${b} waits in storage. It is a gift, to start you off.`;
  return `${a} are ${stored ? 'in storage' : 'fitted'}${b ? `, and a ${b} waits in storage${stored ? ' too' : ''}` : ''}. Both are gifts, to start you off.`;
}

// ---------- the save record ----------
export const freshFirstHour = () => ({ v: 1, choice: null, at: STEP_IDS[0], seen: {}, said: {}, nudged: {}, rods: 0, gifts: 0, off: false, done: false });
/** state.g.firstHour, created or repaired in place. A save without it is from before the guide: done, never offered. */
export function firstHourOf(g) {
  if (!g || typeof g !== 'object') return freshFirstHour();
  let f = g.firstHour;
  if (!f || typeof f !== 'object' || Array.isArray(f)) f = g.firstHour = { ...freshFirstHour(), choice: 'old', done: true };
  if (![null, 'guided', 'skipped', 'old', 'none'].includes(f.choice)) f.choice = null;
  if (f.at === 'journal') f.at = 'work';   // (its last step before v71)
  if (!STEP_BY[f.at]) f.at = STEP_IDS[0];
  for (const k of ['seen', 'said', 'nudged']) if (!f[k] || typeof f[k] !== 'object' || Array.isArray(f[k])) f[k] = {};
  f.gifts = f.gifts ? 1 : 0; f.rods = f.rods === 'fitted' || f.rods === 'stored' ? f.rods : 0; f.off = !!f.off; f.done = !!f.done; f.v = 1; if (f.stuck !== undefined) f.stuck = f.stuck ? 1 : 0;
  if (f.wind !== undefined && !(f.wind && Number.isFinite(f.wind.a))) delete f.wind;
  return f;
}
/** The fair wind of the first trip (windfield.js TRIP, blown by weather.js): from the step that sends her to Gullhaven until she is there, or the
 *  guide ends or is turned off. f.wind = { a: since, b: over since } in weather time (s). */
export function tripWind(g) {
  const f = firstHourOf(g), on = f.choice === 'guided' && !f.done && !f.off && f.at === 'gull', now = ((g.day || 1) - 1) * DAY_SECONDS + (g.time || 0);
  if (on && (!f.wind || Number.isFinite(f.wind.b))) f.wind = { a: now };
  else if (!on && f.wind && !Number.isFinite(f.wind.b)) f.wind.b = now;
  return f.wind || null;
}
/** "I know my way around", or the guide turned off before the end: the gifts, and the guide is over. */
export function skipFirstHour(g, cat) {
  const f = firstHourOf(g);
  if (f.choice === null) f.choice = 'skipped';
  grantGifts(g, cat); f.done = true;
  return f;
}
/** Moves past every step whose action is recorded. Returns the ids completed now. Gift steps give the gifts on the way. */
export function advance(g, cat) {
  const f = firstHourOf(g), out = [];
  if (f.done || f.choice !== 'guided') return out;
  let i = STEP_IDS.indexOf(f.at);
  while (i < STEPS.length) {
    const s = STEPS[i];
    if (s.gift === 'store') grantGifts(g, cat);
    if (!f.seen[s.flag] && !(s.or && s.or.some((k) => f.seen[k]))) break;
    if (s.gift === 'rods') grantGifts(g, cat, 'rods');   // (earned by the first sale: they fish on the way to Gullhaven)
    out.push(s.id); i++;
  }
  if (i >= STEPS.length) { f.done = true; grantGifts(g, cat); f.at = STEP_IDS[STEPS.length - 1]; } else f.at = STEP_IDS[i];
  return out;
}

/** The actions true right now, from the live game (pure: ctx = { boat, player, fishing, docking, journal, yard, g }; run
 *  carries the timers between frames). Returns flag names; the caller records them into firstHour.seen. */
export function sampleFlags(ctx, run, dt = 0) {
  const out = [], { boat, player, fishing, docking, journal, yard, g } = ctx;
  if (boat) {
    const reach = boat.pointOfSail === 'Beam reach' || boat.pointOfSail === 'Broad reach', kn = Math.abs(boat.speed || 0) * TUNING.knots;
    if (reach && kn >= TUNING.steerKnots) out.push('reach');
    run.reachT = reach && kn >= TUNING.reachKnots ? (run.reachT || 0) + dt : 0;
    if (run.reachT >= TUNING.reachS) out.push('speed');
    const a = Math.abs(boat.twa || 0), side = Math.sign(boat.twa || 0);
    if (a > TUNING.downwind) run.side = 0;
    else if (a >= TUNING.inIrons && a <= TUNING.upwind && side) {
      if (run.side && side !== run.side && kn >= TUNING.tackKnots) out.push('tack');
      run.side = side;
    }
    const anc = boat.anchorState || (boat.anchored ? 'set' : 'up');
    if (anc === 'set') { out.push('anchored'); run.down = true; }
    if (run.down && anc === 'up') out.push('weighed');
  }
  if (player) {
    if (player.tool === 'rod') out.push('rod');
    if (player.mode === 'dive') out.push('dived');
  }
  if (fishing && ['flight', 'wait', 'bite', 'fight', 'landed', 'gaff'].includes(fishing.state)) out.push('cast');
  if (docking && docking.moored) {
    out.push('moored');
    const id = docking.mooring && docking.mooring.berth && String(docking.mooring.berth.id);
    if (id && id.split(':')[0] === 'gull') out.push('mooredGull');
  }
  if (journal && journal.isOpen) { out.push('journal'); if (!journal.page || journal.page === 'quests') out.push('quests'); }
  if (yard && yard.isOpen) out.push('yard');
  if (g) {
    if (g.stats && (g.stats.sold | 0) > 0) out.push('sold');
    if ((g.stats && (g.stats.caught | 0) > 0)) out.push('caught');
    const w = g.waypoint;
    if (w && GULL && Number.isFinite(w.x) && Math.hypot(w.x - GULL.x, w.z - GULL.z) <= TUNING.gullR) out.push('marked');
  }
  return out;
}

/** Records sampled flags into the save. "Weighed" means raised since the anchor last went down, so it is cleared while
 *  the anchor is down (an earlier raise does not finish the weigh step while she lies at anchor for the fish). */
export function record(f, flags, sold = null) {
  if (flags.includes('anchored')) delete f.seen.weighed;
  if (sold === 0) delete f.seen.sold;   // (a sale taken back at the stall was no sale)
  for (const flag of flags) f.seen[flag] = 1;
  return f;
}

// ---------- the running game ----------
const CSS = `
.twfh-hint { position: fixed; left: 50%; bottom: calc(${TUNING.hintBottomPx}px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 31;
  max-width: min(560px, calc(100vw - 32px)); box-sizing: border-box; padding: 8px 14px; border-radius: 10px; background: rgba(8, 30, 46, 0.8); color: #eaf7ff;
  font: 13.5px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  pointer-events: none; opacity: 0; transition: opacity .3s; }
.twfh-hint.on { opacity: 1; }
.twfh-hint kbd { background: rgba(255,255,255,0.14); border-radius: 4px; border-bottom: 2px solid rgba(255,255,255,0.18); padding: 0 6px; font: inherit; color: #ffd27a; }
.twfh-hint small { color: #a9cbe0; margin-right: 8px; font-variant-numeric: tabular-nums; }
.twfh-hint .twfh-say { display: block; white-space: normal; text-wrap: balance; color: #cfe6f2; margin-bottom: 4px; }
.twfh-hint .twfh-say b { color: #ffd27a; font-weight: 600; margin-right: 2px; }
.twfh-offer { position: fixed; left: 50%; bottom: calc(${TUNING.hintBottomPx}px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 32;
  display: none; align-items: center; gap: 10px; padding: 6px 8px 6px 14px; border-radius: 10px; background: rgba(8, 30, 46, 0.86); color: #eaf7ff;
  font: 13.5px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; white-space: nowrap; box-shadow: 0 3px 14px rgba(0,0,0,0.25); }
.twfh-offer.on { display: flex; }
.twfh-offer button { appearance: none; border: 0; border-radius: 8px; padding: 6px 12px; font: inherit; cursor: pointer; background: rgba(255,255,255,0.1); color: #eaf7ff; }
.twfh-offer button:hover { background: rgba(255,255,255,0.2); }
.twfh-offer button.twfh-yes { background: #ffd27a; color: #10293a; font-weight: 600; }
.twfh-offer button.twfh-yes:hover { background: #ffdd96; }
@media (prefers-reduced-motion: reduce) { .twfh-hint { transition: none; } }
`;

export function createFirstHour({ state, menu = null, boat = null, player = null, docking = null, journal = null, yard = null, get = () => null,
  busy = () => false, onTitle = () => false }) {
  const doc = typeof document !== 'undefined' ? document : null;
  let hintEl = null, offerEl = null, setEl = null, noteEl = null, shown = '', offerOn = false, playT = 0, stepT = 0, syncT = 0, placeT = 0;
  let line = '', lineT = 0;   // the character's line for the step, shown above the hint while it is read (the message toast is gone in under 3 s)
  let workShut = true, endLine = false, endT = 0, jog = false;
  const run = {};
  const fh = () => firstHourOf(state.g);
  // Aground at the helm for some seconds and no nearer to getting off: one plain line where the guide's card is, until she is off or it
  // has been read, once in a game, guide or no guide (not in a game from before it).
  let help = '', helpT = 0, stuck = 0, stuckGone = 0, stuckX = 0, stuckZ = 0;
  function stuckTick(f, dt) {
    if (helpT > 0 && ((helpT -= dt) <= 0 || player.mode !== 'helm' || !(Math.abs(boat.speed) < 1))) helpT = 0;
    if (f.stuck || f.choice === 'old' || f.choice === null) return;   // (null: the first card is up)
    const st = boat && boat.debug && boat.debug.st, p = boat && boat.position;
    if (!st || !p || player.mode !== 'helm' || boat.puppet || boat.anchored || (boat.moor && boat.moor.on) || st.lies) { stuck = 0; return; }
    if (st.aground > 0) stuckGone = 0; else if ((stuckGone += dt) > 1.5) { stuck = 0; return; }   // (the swell lifts her off it for a moment)
    if (stuck === 0 || Math.hypot(p.x - stuckX, p.z - stuckZ) > TUNING.stuckM || Math.abs(boat.speed) > 0.5) { stuck = 0; stuckX = p.x; stuckZ = p.z; if (!(st.aground > 0)) return; }
    if ((stuck += dt) < TUNING.stuckS) return;
    help = stuckLine(st.metEnd, { html: true }); stuck = 0; if (help) { f.stuck = 1; helpT = TUNING.stuckShowS; }
  }
  const say = (who, line) => { if (line) state.emit('message', `${who}: "${line}"`); };

  if (doc) {
    const st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    hintEl = doc.createElement('div'); hintEl.className = 'twfh-hint'; hintEl.setAttribute('role', 'status'); hintEl.setAttribute('aria-live', 'polite');
    offerEl = doc.createElement('div'); offerEl.className = 'twfh-offer'; offerEl.setAttribute('role', 'group'); offerEl.setAttribute('aria-label', 'Guided first hour');
    offerEl.innerHTML = '<span>Would you like a guided first hour?</span><button type="button" class="twfh-yes" data-fh="guided">Show me the ropes</button><button type="button" data-fh="skip">I know my way around</button>';
    // the card's own clicks stay with it; everything around it reaches the game
    for (const t of ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) offerEl.addEventListener(t, (e) => e.stopPropagation());
    offerEl.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-fh]'); if (b) { choose(b.dataset.fh); b.blur(); } });
    doc.body.append(hintEl, offerEl);
    // Settings: one switch in the existing panel (settings.js has no hook for rows; its panel stops its own events)
    const panel = doc.getElementById('twgPanel');
    if (panel) {
      const box = doc.createElement('div');
      box.innerHTML = '<h3>Help</h3><div class="twg-row"><label for="twfhOn">Guided first hour</label><input id="twfhOn" type="checkbox"><div class="twg-note twg-full" id="twfhNote"></div></div>';
      panel.append(...box.childNodes);
      setEl = doc.getElementById('twfhOn'); noteEl = doc.getElementById('twfhNote');
      setEl.addEventListener('change', () => { setGuide(setEl.checked); setEl.blur(); });
    }
  }

  function enterStep(id) {
    const f = fh(), s = STEP_BY[id]; stepT = 0;
    if (!s || f.said[id]) return;
    f.said[id] = 1;
    const tier = state.g.yard ? state.g.yard.tier | 0 : 0;
    const text = s.gift === 'store' ? giftLine(tier, f.said.work ? 'store' : 'all', f.rods === 'stored') : id === 'work' ? (f.rods ? giftLine(tier, 'rods', f.rods === 'stored') : '') : s.late && f.seen.tackLater && !f.seen.tack ? s.late : s.say;
    if (!hintEl) say(s.who, text);   // (on the page the card alone says it: the passing notice at the top said the same words at the same time)
    if (text) { line = `<span class="twfh-say"><b>${esc(s.who)}</b> ${esc(text)}</span> `; lineT = Math.min(TUNING.lineMaxS, TUNING.lineS + TUNING.lineWordS * text.split(/\s+/).length); }
  }
  function choose(how) {
    const f = fh(); if (f.choice !== null) return;
    if (how === 'guided') {
      f.choice = 'guided';
      const was = f.at; advance(state.g); if (f.done) finish(); else { enterStep(f.at); if (was !== f.at) stepT = 0; }
    } else { skipFirstHour(state.g); say('Piran', `Fair winds, then. ${giftLine(state.g.yard ? state.g.yard.tier | 0 : 0, 'all', fh().rods === 'stored')}`); }
    state.emit('change'); raiseFlag(); sync(true);
  }
  /** Water she could lie in over sand near a beach: the anchor's extra line waits for it (it came 55 m deep, far out). */
  function inShallows(T) {
    const W = T.world, p = boat && boat.position; if (!W || !W.groundAt || !p) return true;
    const d = -W.groundAt(p.x, p.z); return d <= TUNING.anchorHintM;
  }
  function finish() { const f = fh(); grantGifts(state.g); if (!f.said.__end) { f.said.__end = 1; endLine = true; endT = TUNING.endHoldS; lastLine(); } }
  /** The last line waits until the shipyard's panel is shut: the panel covers the place where it is said. */
  function lastLine() { if (endLine && !busy()) { endLine = false; say(FINISH_LINE.who, FINISH_LINE.say); } }
  /** The pin the player put on Gullhaven leads to the place the step is about: the end of her quay, then the shipwright's slip. A click on the
   *  island's name marks the hill behind the town. A pin somewhere else, or none, is left alone. */
  function pinTo(id, T) {
    const w = state.g.waypoint, L = T.town && (T.town.layout || (T.town.computeLayout && T.town.computeLayout())); if (!w || !L || !T.map || !T.map.setWaypoint || !(Math.hypot(w.x - GULL.x, w.z - GULL.z) <= TUNING.gullR)) return;
    if (id === 'gull') T.map.setWaypoint(L.quay.end.x, L.quay.end.z); else if (id === 'yard') T.map.setWaypoint(L.spots.slip.x, L.spots.slip.z); else T.map.clearWaypoint();
  }
  /** The Settings switch: off gives the gifts (the same end as skipping or finishing); on picks the guide up where it was. */
  function setGuide(on) {
    const f = fh();
    if (f.done) { sync(true); return; }
    if (!on) { if (f.choice === null) { skipFirstHour(state.g); } else { f.off = true; grantGifts(state.g); } }
    else { f.off = false; if (f.choice === null) choose('guided'); else enterStep(f.at); }
    state.emit('change'); raiseFlag(); sync(true);
  }
  function sync(force = false) {
    if (!setEl) return;
    const f = fh(), on = !f.done && !f.off && f.choice !== 'skipped';
    if (force || setEl.checked !== on) setEl.checked = on;
    setEl.disabled = f.done;
    const note = f.done ? (f.choice === 'guided' ? 'You have finished the first hour.' : 'The guide is over for this game.')
      : f.off ? 'Off. Turn it on to pick up where you left off.' : 'One line at a time near the bottom of the screen.';
    if (noteEl.textContent !== note) noteEl.textContent = note;
  }

  // a new game: offered the guide (a Creative sandbox is not); a loaded save keeps its own record (or none: an older game)
  if (menu) {
    const prev = menu.onNewGame;
    menu.onNewGame = (...a) => {
      if (prev) prev(...a);
      const creative = state.g.mode && state.g.mode.id === 'creative';
      state.g.firstHour = creative ? { ...freshFirstHour(), choice: 'none', done: true } : freshFirstHour();
      playT = 0; stepT = 0; helpT = stuck = 0; jog = !creative; endT = 0; endLine = false; for (const k of Object.keys(run)) delete run[k]; sync(true);
    };
  }
  state.on('load', () => { playT = 0; stepT = 0; helpT = stuck = 0; jog = false; endT = 0; endLine = false; for (const k of Object.keys(run)) delete run[k]; firstHourOf(state.g); sync(true); });
  state.on('catch', () => { const f = fh(); if (!f.done) f.seen.caught = 1; });

  // The line and the card sit clear of what else lives at the bottom of the screen: the key strip at the bottom left
  // (index.html #hint, up to 100vw - 360px wide), the morning tip card (tips.js), or the breath bar, wherever they would cover them.
  let liftPx = -1;
  function place() {
    if (!hintEl || !doc.querySelectorAll) return;
    const vh = (typeof innerHeight === 'number' && innerHeight) || 0, mid = ((typeof innerWidth === 'number' && innerWidth) || 0) / 2;
    const half = Math.max(hintEl.offsetWidth, offerEl.offsetWidth, 280) / 2;
    let lift = 0;
    for (const el of [doc.getElementById('hint'), doc.querySelector('.tw-tip-card.show'), doc.getElementById('breath')]) {
      if (!el || !vh || !el.getClientRects().length || (typeof getComputedStyle === 'function' && getComputedStyle(el).opacity < 0.05)) continue;
      const r = el.getBoundingClientRect();
      if (r.height > 0 && r.right > mid - half && r.left < mid + half) lift = Math.max(lift, Math.round(vh - r.top + TUNING.keysGapPx + (el.id === 'breath' ? TUNING.stillPx : 0)));
    }
    if (lift === liftPx) return;
    liftPx = lift;
    const bottom = lift ? `${lift}px` : '';
    hintEl.style.bottom = bottom; offerEl.style.bottom = bottom;
  }
  /** No passing message at the top of the screen (index.html #msg, camera.js's "Click to look around"): the offer waits for them. */
  function quiet() {
    if (!doc || !doc.querySelector) return true;
    for (const el of doc.querySelectorAll('#msg.show, .twc-hint.show')) if (el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') return false;
    return true;
  }
  function show(html) {
    if (helpT > 0 && !busy()) html = help;
    if (!hintEl || html === shown) return;
    shown = html;
    if (html) { hintEl.innerHTML = html; hintEl.classList.add('on'); place(); } else hintEl.classList.remove('on');
  }
  function showOffer(on) { if (offerEl && on !== offerOn) { if (on) place(); offerOn = on; offerEl.classList.toggle('on', on); } }

  /** The shared flag (hour-flag.js): up while the guide is running (chosen, not done, not off), so random events wait. */
  function raiseFlag() {
    const f = state.g && fh(), on = !!(f && f.choice === 'guided' && !f.done && !f.off);
    setGuided(on || !!(f && f.choice === null && !f.done && !f.off && playT < TUNING.offerHoldS) || endT > 0, on ? f.at : '');   // (nothing calls a new player away while the first card is still being read)
  }
  function update(dt) {
    if (onTitle() || !state.g) { helpT = 0; setGuided(false); show(''); showOffer(false); return; }
    const f = fh(), map = (get() || {}).map;
    raiseFlag(); tripWind(state.g); if (!busy()) stuckTick(f, dt);
    if (map && map.point) map.point(f.choice === 'guided' && !f.done && !f.off && f.at === 'mark' && !map.blind ? GULL : null);   // the island the guide asks for is on the map by name
    if ((placeT -= dt) <= 0) { placeT = 0.25; if (offerOn || shown) place(); }   // at once when the key list comes back
    if ((syncT -= dt) <= 0) { syncT = TUNING.syncS; sync(); if (offerOn || shown) place(); }   // (the key strip changes with what you hold)
    if ((f.done || f.off) && !f.gifts && (f.choice === 'guided' || f.choice === 'skipped')) grantGifts(state.g);   // (owed when the yard record was not there yet)
    if (f.done) { show(''); showOffer(false); if (endT > 0) { lastLine(); if (!busy()) endT -= dt; } return; }
    // record what the player has done, on every step and before the choice (an action done early still counts)
    const T = get() || {};
    record(f, sampleFlags({ boat, player, fishing: T.fishing, docking, journal, yard, g: state.g }, run, state.paused ? 0 : dt), state.g.stats ? state.g.stats.sold | 0 : null);
    if (f.at === 'tack' && f.choice === 'guided' && stepT >= TUNING.tackS) f.seen.tackLater = 1;
    if (f.at === 'work' && journal && journal.isOpen && workShut && journal.show) journal.show('quests');   // it opens at the work on offer
    workShut = !(journal && journal.isOpen);
    const hold = busy();
    if (!hold) playT += dt;
    if (f.choice === null) { show(''); showOffer(!hold && !f.off && playT >= TUNING.offerS && (quiet() || playT >= TUNING.offerMaxS)); return; }
    showOffer(false);
    if (f.choice !== 'guided') return;
    if (f.at === 'yard' && yard && yard.isOpen && yard.show) yard.show('fitting');   // it opens where the gifts are
    const was = f.at, doneNow = advance(state.g);
    if (f.done || (was !== f.at && (was === 'gull' || f.at === 'gull'))) pinTo(f.done ? '' : f.at, T);
    if (f.done) { finish(); raiseFlag(); show(''); return; }
    raiseFlag();
    if (doneNow.length || was !== f.at) enterStep(f.at);
    if (f.off || hold) { show(''); return; }
    stepT += dt;
    const s = STEP_BY[f.at];
    if (stepT >= (s.nudgeS || TUNING.nudgeS) && !f.nudged[s.id] && (s.id !== 'anchor' || inShallows(T))) { f.nudged[s.id] = 1; say(s.who, promptOf({ prompt: s.nudge })); }
    if (lineT > 0 && (lineT -= dt) <= 0) line = '';
    if (T.fishing && T.fishing.state === 'fight') { show(''); return; }   // (the fight has its own words, and they change with the fish)
    show(`${line}<small>${STEP_IDS.indexOf(s.id) + 1} of ${STEPS.length}</small> ${promptOf(s, { html: true, where: whereOf(player, T.rowing, boat, docking) })}`);
  }

  return {
    update, choose, setGuide,
    get record() { return fh(); },
    get step() { const f = fh(); return f.done || f.choice !== 'guided' ? null : f.at; },
    get offering() { return offerOn; },
    /** The share of her sails' drive: under 1 only in a new game, until the card is answered or the player steers or trims (index.html). */
    drive(steered) { if (jog && (steered || fh().choice !== null || fh().off)) jog = false; return jog && !onTitle() ? TUNING.offerDrive : 1; },
    get help() { return helpT > 0 ? help.replace(/<[^>]*>/g, '') : ''; },   // the line about the way off the bottom, while it is shown
    get hint() { return hintEl && hintEl.classList.contains('on') ? hintEl.textContent : ''; },
  };
}
