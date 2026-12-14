// Tidewright music cues (Phase 9, docs/drafts/phase9-music-sound.md section 1): which piece of the score plays now, from what the
// game already knows. Pure rules, no Web Audio, no allocation per call: soundwire.js fills one scene object a few times a second
// and music.js turns the cue into a mood of its generative engine.
//
//   import { CUES, CUE_RULES, cueFor, newScene, newCueMemo } from './cues.js';
//   const s = newScene(), memo = newCueMemo();
//   ... fill s (see newScene for every field) ...
//   const r = cueFor(s, memo, dt)   -> memo (the same object): { cue, thin, silent }
//     cue     a key of CUES, or 'day' | 'town' | 'night' | 'under' (the older moods, used where no cue of the draft applies)
//     thin    the cue plays thinned: the sail has lost way (guitar only), the big fish is tiring (clappers only), the diver is
//             leaving the reef
//     silent  true while the score holds its breath (reading a Tavari inscription)
//
// Every cue borrows instruments, metre and feel only (the lead's check in the draft); every melody is composed live by music.js.

// ── the cues of the draft, with the instruments music.js plays for each (its INSTR table) ─────────────────────────────────
export const CUES = {
  fair: { name: 'Fair wind', bpm: 96, metre: '4/4', lead: 'fiddle', comp: 'guitar', perc: 'calypso', draws: 'Trinidad calypso phrasing, early string bands' },
  squall: { name: 'Storm', bpm: 80, metre: '6/8', lead: 'fiddle', comp: null, perc: 'bele', draws: 'Martinican bèlè: drums and sticks answering' },
  nightsea: { name: 'Night at sea', bpm: 60, metre: '3/4', lead: 'fiddle', lead2: 'flute', comp: 'guitar', perc: null, draws: 'off-watch songs, one voice carrying the tune' },
  quay: { name: 'Gullhaven by day', bpm: 108, metre: '2/4', lead: 'clarinet', lead2: 'trombone', comp: 'banjo', perc: 'biguine', draws: 'Martinican biguine, clarinet and trombone trading' },
  tavern: { name: 'The Gull and Anchor at night', bpm: 112, metre: '4/4', lead: 'flute', comp: 'banjo', perc: 'quelbe', draws: 'Virgin Islands quelbe, flute over rasp and triangle' },
  reefdive: { name: 'Diving on the reef', bpm: 72, metre: '2/4', lead: 'flute', comp: 'guitar', perc: 'jingping', draws: "Dominica jing ping's flute and scraper" },
  ruins: { name: 'Tavari ruins', bpm: 54, metre: '4/4', lead: 'flute', lead2: 'fiddle', comp: null, perc: 'muted', draws: 'capstan-song call and answer' },
  bigfish: { name: 'A big fish on the line', bpm: 124, metre: '2/4', lead: 'fiddle', comp: null, perc: 'haul', draws: 'short marked pulls of hauling shanties' },
  home: { name: 'Home on Driftwood Key', bpm: 84, metre: '4/4', lead: 'banjo', comp: 'guitar', bass: 'rumba', perc: 'mento', draws: 'Jamaican mento, dry plucked bass, easy offbeat' },
  festival: { name: 'Festival on the quay', bpm: 116, metre: '4/4', lead: 'voice', lead2: 'chorus', comp: null, perc: 'gwoka', draws: 'Guadeloupean gwoka' },
};
export const CUE_IDS = Object.keys(CUES);
export const OLD_MOODS = ['day', 'night', 'storm', 'under', 'town'];

// ── every number the rules use ───────────────────────────────────────────────────────────────────────────────────────────
export const CUE_RULES = {
  sailOn: 1.6, sailOff: 0.9, steadyS: 6, slackS: 30,   // m/s: the sail draws steadily above sailOn for steadyS s; below sailOff she has lost way (thin) and the cue ends after slackS s
  dusk: 18.5, night: 20.5, dawn: 5.5, day: 6.5,   // hours: the tavern plays from dusk, the night cue after nightfall until dawn, the quay cue by day
  quayR: 380, quayOut: 430,                // m from Gullhaven's centre: the quay comes into view (in), past the headland (out)
  tavernR: 45, tavernOut: 60,              // m from the Gull and Anchor's door: heard through the open door, fallen away down the quay
  ruinsR: 110, ruinsOut: 140,              // m: the first worked stone comes into view (Tavari sites)
  reefSettle: 2.0, airLow: 0.25,           // s after the splash before the reef cue; air (0..1) below which the reef cue thins
  homeR: 140, homeMax: 95, homeRearm: 220, // m around the Key; s the home cue plays before it ends on its own; m away that re-arms it
  festFrom: 19, festTo: 23, festR: 160,    // the dancing on a festival night, and how near the quay
  stormIn: 0.42, stormOut: 0.3,            // weather storm level that brings the storm cue in and lets it go (as music.js moodFor)
  squallRain: 0.75, squallWind: 14,        // or a hard squall without a storm: rain and wind (m/s) above these (as music.js moodFor)
  fishPull: 0.7,                           // line tension (0..1) on a run that marks a big fish: the drag gives line (the cue starts then)
  dwell: 1.5, dwellUnder: 0.4,             // s a new cue must hold before it replaces the old (under water: sooner)
};

/** One scene object, filled in place by soundwire.js. Every field has a safe default (nothing known: the day mood). */
export function newScene() {
  return {
    hour: 12, aboard: false, under: false, depth: 0, air: 1, onReef: false,
    stormWarn: false, storm: 0, rain: 0, wind: 4,
    sailing: false, speed: 0,                 // at the helm, anchor up, not moored; speed over water (m/s)
    quayDist: 1e9, tavernDist: 1e9, festival: false, festHome: false,   // festival: on at Gullhaven quay today; festHome: on at Driftwood Key
    ruinsDist: 1e9, reading: false,
    fishFight: false, fishPull: 0, fishRun: false, fishTired: false,   // fishPull: line tension during the run
    homeDist: 1e9, mooredHome: false, homePath: false,
    town: false,                              // near another town or outpost (the old 'town' mood)
  };
}
export function newCueMemo() {
  return { cue: 'day', thin: false, silent: false, steady: 0, slack: 0, underT: 0, homeT: 0, homeArmed: true, inQuay: false, inTavern: false, inRuins: false, storm: false, fish: false, cand: 'day', candT: 0 };
}

const R = CUE_RULES;
const isNight = (h) => h >= R.night || h < R.dawn;
const isEvening = (h) => h >= R.dusk || h < 2;

/** What the situation asks for, before the dwell (pure; updates the hysteresis flags in memo). */
export function rawCue(s, m, dt) {
  m.inQuay = s.quayDist < (m.inQuay ? R.quayOut : R.quayR);
  m.inTavern = s.tavernDist < (m.inTavern ? R.tavernOut : R.tavernR);
  m.inRuins = s.ruinsDist < (m.inRuins ? R.ruinsOut : R.ruinsR);
  m.storm = s.stormWarn || s.storm > (m.storm ? R.stormOut : R.stormIn) || (s.rain > R.squallRain && s.wind > R.squallWind);
  // the sail draws: steady counts up above sailOn; she keeps the cue (thinned) while she has lost way, until slackS have passed
  if (!s.sailing) { m.steady = 0; m.slack = 0; }
  else if (s.speed > R.sailOn) { m.steady = Math.min(60, m.steady + dt); m.slack = 0; }
  else if (s.speed < R.sailOff && m.steady > 0) { m.slack += dt; if (m.slack > R.slackS) { m.steady = 0; m.slack = 0; } }
  m.underT = s.under ? Math.min(60, m.underT + dt) : 0;
  // the big fish: starts when the drag first gives line on a run; ends when the fish is landed or lost (the fight is over)
  if (!s.fishFight) m.fish = false; else if (!m.fish && s.fishRun && s.fishPull >= R.fishPull) m.fish = true;
  // home: when the bow line is made fast at the Key or on the garden path; ends on its own; away from the Key it can come again
  const atHome = s.mooredHome || s.homePath;
  if (s.homeDist > R.homeRearm) { m.homeArmed = true; m.homeT = 0; }
  if (atHome && m.homeArmed && m.homeT === 0) m.homeT = 1e-6;
  if (m.homeT > 0) { m.homeT += dt; if (m.homeT > R.homeMax || s.homeDist > R.homeR) { m.homeT = 0; m.homeArmed = false; } }

  m.thin = false; m.silent = false;
  if (s.under) {
    if (m.inRuins) { m.silent = s.reading; return 'ruins'; }
    if (m.fish) { m.thin = s.fishTired; return 'bigfish'; }
    if (s.onReef && m.underT >= R.reefSettle) { m.thin = s.air < R.airLow; return 'reefdive'; }
    return 'under';
  }
  if (m.storm) return 'squall';
  if (m.fish) { m.thin = s.fishTired; return 'bigfish'; }
  if (m.inRuins) { m.silent = s.reading; return 'ruins'; }
  const festHour = s.hour >= R.festFrom && s.hour < R.festTo;
  if (festHour && ((s.festival && m.inQuay && s.quayDist < R.festR) || (s.festHome && s.homeDist < R.festR))) return 'festival';
  if (m.inTavern && isEvening(s.hour)) return 'tavern';
  if (m.inQuay && s.hour >= R.day && s.hour < R.dusk) return 'quay';
  if (m.homeT > 0) return 'home';
  if (m.steady >= R.steadyS) { m.thin = s.speed < R.sailOff; return isNight(s.hour) && !m.inQuay ? 'nightsea' : 'fair'; }
  if (isNight(s.hour)) return s.aboard && !m.inQuay && !s.town ? 'nightsea' : 'night';   // night at sea is a night aboard; ashore the old night mood
  return m.inQuay || s.town ? 'town' : 'day';
}

/** The cue that plays: rawCue held for a short dwell so a cue does not flicker on an edge. dt in seconds. */
export function cueFor(s, m, dt) {
  const c = rawCue(s, m, dt);
  if (c !== m.cand) { m.cand = c; m.candT = 0; } else m.candT = Math.min(60, m.candT + dt);
  const quick = c === 'under' || m.cue === 'under' || c === 'squall' || c === 'bigfish' || (m.cue === 'reefdive' && s.under !== true);
  if (c !== m.cue && m.candT >= (quick ? R.dwellUnder : R.dwell)) m.cue = c;
  if (c !== m.cue) { m.thin = false; m.silent = false; }   // the flags belong to the candidate until it takes over
  return m;
}
