// Phase 9 music cues, mix rules, ambient beds and the sound wire, with no page (node only, a fake AudioContext from fakectx.mjs).
// Prints PASS or FAIL per check and exits 1 on a failure.
//   node tests/audio/cues-node.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { makeFakeCtx } from './fakectx.mjs';
const ROOT = new URL('../../', import.meta.url).pathname;
const C = await import('../../cues.js');
const X = await import('../../mix.js');
const M = await import('../../music.js');
const A = await import('../../ambience.js');
const W = await import('../../soundwire.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const R = C.CUE_RULES;

// 1. the ten cues of the draft, with their tempo and metre
const draft = readFileSync(ROOT + 'docs/drafts/phase9-music-sound.md', 'utf8');
const rows = [...draft.matchAll(/^\| ([^|]+) \| [^|]+ \| [^|]+ \| (\d+), (\d\/\d) \|/gm)].map((m) => [m[1].trim(), +m[2], m[3]]);
ok('the draft lists ten cues', rows.length === 10, rows.length);
ok('cues.js has ten cues, each a mood of music.js', C.CUE_IDS.length === 10 && C.CUE_IDS.every((c) => M.MOODS.includes(c)));
for (const [name, bpm, metre] of rows) {
  const id = C.CUE_IDS.find((c) => C.CUES[c].name.split(' ')[0] === name.split(' ')[0] || C.CUES[c].name === name);
  ok(`cue "${name}" at ${bpm} in ${metre}`, !!id && C.CUES[id].bpm === bpm && C.CUES[id].metre === metre, id || 'missing');
}
ok('the five first moods are still there, first', M.MOODS.slice(0, 5).join() === C.OLD_MOODS.join());

// 2. the five first moods play exactly as on main (log fingerprints taken from main's music.js on 14 December 2026)
const MAIN = { '1:day': '8c3f1aeea0bd', '1:night': '4ab1b1ec5f1e', '1:storm': '7a53c2b8276c', '1:under': 'ff4306f6ee99', '1:town': 'd5f070f53a11', '7:day': 'cce3b7d0a940', '7:night': 'b9097dacd848', '7:storm': 'ccbc8ee51b21', '7:under': 'e8b1a824c5ae', '7:town': 'd63105012699', '12345:day': '1200dcf36d3d', '12345:night': '5f4b14764e00', '12345:storm': '9c56dc70b506', '12345:under': '514b3f18b22c', '12345:town': 'cbbf1b91a686' };
function play(mood, seed, secs, thin = false) {
  const c = makeFakeCtx(), e = M.createMusicEngine(c, c.destination, { seed, record: true });
  e.setMood(mood, 0, true); e.setLevel(1, 0, true); e.setActive(true, 0); if (thin) e.setThin(true);
  for (let t = 0; t < secs; t += 0.05) { c.currentTime = t; e.tick(t); }
  return { c, e, log: e.log };
}
let same = 0;
for (const k in MAIN) { const [seed, mood] = k.split(':'); const h = createHash('sha1').update(JSON.stringify(play(mood, +seed, 40).log)).digest('hex').slice(0, 12); if (h === MAIN[k]) same++; else console.log('  changed', k, h); }
ok('day, night, storm, under and town compose note for note as on main (3 seeds)', same === 15, `${same}/15`);

// 3. every cue plays its own instruments, with no Web Audio misuse
const WANT = { fair: ['fiddle', 'drum'], squall: ['fiddle', 'sticks', 'drum'], nightsea: ['fiddle', 'flute'], quay: ['clarinet', 'trombone', 'drum'], tavern: ['flute', 'triangle', 'rasp'], reefdive: ['flute', 'rasp'], ruins: ['flute', 'fiddle'], bigfish: ['fiddle', 'clap'], home: ['rumba', 'string'], festival: ['voice', 'chorus', 'drum'] };
for (const id of C.CUE_IDS) {
  const { c, log } = play(id, 3, 60), v = {};
  for (const n of log) v[n.voice] = (v[n.voice] || 0) + 1;
  const nodes = Object.values(c.count).reduce((a, b) => a + b, 0);
  ok(`${id}: plays ${WANT[id].join(', ')}; no Web Audio errors; under 4000 nodes a minute`, WANT[id].every((k) => v[k] > 0) && c.errors.length === 0 && nodes < 4000, JSON.stringify(v) + ' nodes ' + nodes + (c.errors.length ? ' ' + c.errors[0] : ''));
}
ok('no cue plays an instrument that is not in its line of the draft (no guitar in the storm, no strings at the festival)', !play('squall', 3, 30).log.some((n) => n.voice === 'string') && !play('festival', 3, 30).log.some((n) => n.voice === 'string'));
{ const f = play('fair', 3, 40, true).log, keep = f.filter((n) => n.voice === 'string').length, lead = f.filter((n) => n.voice === 'fiddle' || n.voice === 'drum').length;
  ok('fair wind thinned (she loses way): guitar only, no fiddle or drum', keep > 0 && lead === 0, `string ${keep}, fiddle+drum ${lead}`); }
{ const f = play('bigfish', 3, 40, true).log, cl = f.filter((n) => n.voice === 'clap').length, fid = f.filter((n) => n.voice === 'fiddle').length;
  ok('big fish thinned (the fish tires): the clappers only', cl > 0 && fid === 0, `clap ${cl}, fiddle ${fid}`); }

// 4. the cue rules
function run(scene, secs, m = C.newCueMemo(), dt = 0.2) { for (let t = 0; t < secs; t += dt) C.cueFor(scene, m, dt); return m; }
const S = (o) => Object.assign(C.newScene(), o);
ok('nothing known: the day mood', run(S({}), 5).cue === 'day');
ok('night aboard with nothing else: night at sea', run(S({ hour: 23, aboard: true }), 5).cue === 'nightsea');
ok('night ashore: the old night mood, not night at sea', run(S({ hour: 23 }), 5).cue === 'night');
ok('a hard squall without a storm (rain and strong wind): the storm cue', run(S({ rain: 0.8, wind: 16 }), 2).cue === 'squall');
{ const m = run(S({ sailing: true, speed: 3 }), 4); ok('the sail draws: no cue in the first seconds', m.cue === 'day', m.cue);
  run(S({ sailing: true, speed: 3 }), 4, m); ok('fair wind once the sail has drawn steadily', m.cue === 'fair', m.cue);
  run(S({ sailing: true, speed: 0.5 }), 3, m); ok('she loses way: fair wind thins', m.cue === 'fair' && m.thin);
  run(S({ sailing: true, speed: 0.5 }), 30, m); ok('becalmed for long: the cue ends', m.cue === 'day', m.cue);
  run(S({ sailing: true, speed: 3, hour: 22 }), 10, m); ok('sailing at night: night at sea', m.cue === 'nightsea', m.cue); }
{ const m = run(S({ sailing: true, speed: 3 }), 10); run(S({ sailing: true, speed: 3, stormWarn: true }), 1, m); ok('the storm warning brings the storm cue quickly', m.cue === 'squall', m.cue);
  run(S({ storm: 0.35 }), 3, m); ok('storm hysteresis: still the storm at 0.35', m.cue === 'squall');
  run(S({ storm: 0.2 }), 3, m); ok('the storm lets go below 0.3', m.cue !== 'squall', m.cue); }
ok('the quay in view by day: Gullhaven by day', run(S({ quayDist: 300, hour: 11 }), 4).cue === 'quay');
ok('by the tavern door after dusk: the Gull and Anchor', run(S({ quayDist: 100, tavernDist: 30, hour: 21 }), 4).cue === 'tavern');
ok('a festival night on the quay: festival', run(S({ quayDist: 100, hour: 20, festival: true }), 4).cue === 'festival');
ok('a Driftwood Key festival plays at the Key, not at Gullhaven', run(S({ homeDist: 60, hour: 20, festHome: true }), 4).cue === 'festival' && run(S({ quayDist: 100, hour: 20, festHome: true }), 4).cue !== 'festival');
{ const m = run(S({ under: true }), 1); ok('the splash: under at once', m.cue === 'under', m.cue);
  run(S({ under: true, onReef: true }), 3, m); ok('settled on living reef: diving on the reef', m.cue === 'reefdive', m.cue);
  run(S({ under: true, onReef: true, air: 0.2 }), 1, m); ok('air running low: the reef cue thins', m.thin); }
{ const m = run(S({ ruinsDist: 100 }), 4); ok('the first worked stone in view: Tavari ruins', m.cue === 'ruins');
  run(S({ ruinsDist: 100, reading: true }), 1, m); ok('reading the inscription: the ruins cue goes silent', m.silent);
  run(S({ ruinsDist: 130 }), 1, m); ok('ruins hysteresis: still in at 130 m', m.cue === 'ruins'); }
{ const m = run(S({ fishFight: true, fishRun: false, fishPull: 0.3 }), 3); ok('a small fish: no big-fish cue', m.cue === 'day');
  run(S({ fishFight: true, fishRun: true, fishPull: 0.8 }), 1, m); ok('the drag gives line: big fish', m.cue === 'bigfish', m.cue);
  run(S({ fishFight: true, fishPull: 0.4, fishTired: true }), 1, m); ok('the fish tires: clappers only (thin)', m.cue === 'bigfish' && m.thin);
  run(S({}), 3, m); ok('landed or lost: the cue ends', m.cue === 'day', m.cue); }
{ const m = run(S({ mooredHome: true, homeDist: 20 }), 4); ok('bow line made fast at the Key: home', m.cue === 'home');
  run(S({ mooredHome: true, homeDist: 20 }), R.homeMax, m); ok('home ends on its own', m.cue !== 'home', m.cue);
  run(S({ homeDist: 300 }), 2, m); run(S({ mooredHome: true, homeDist: 20 }), 4, m); ok('away and back: home plays again', m.cue === 'home', m.cue); }
{ const m = C.newCueMemo(), s = S({ quayDist: 300, hour: 11 }); let flips = 0, last = m.cue;
  for (let i = 0; i < 200; i++) { s.quayDist = i % 2 ? 375 : 385; C.cueFor(s, m, 0.2); if (m.cue !== last) { flips++; last = m.cue; } }
  ok('no flicker on the quay edge', flips <= 1, flips); }

// 5. the mix rules
const mx = (o) => X.duckFor(Object.assign(X.newMixScene(), o));
ok('nothing happening: full level', mx({}) === 1);
ok('1. storm warning ducks the score', mx({ stormWarn: true }) === X.MIX.warn);
ok('2. a spoken line drops the score', mx({ speaking: true }) === X.MIX.speech);
ok('3. glasses up: the score fades for the bird', mx({ glasses: true }) === X.MIX.glasses);
ok('4. a running reel or strained line sits in front', mx({ reeling: true }) === X.MIX.reel && mx({ tension: 0.9 }) === X.MIX.reel && mx({ tension: 0.3 }) === 1);
ok('5. air running low: music falls away to nothing', mx({ under: true, air: 0.5 }) === 1 && mx({ under: true, air: 0.26 }) > 0 && mx({ under: true, air: 0.26 }) < 1 && mx({ under: true, air: 0.1 }) === 0);
ok('6. someone singing: the score goes', mx({ singing: true }) === 0);
ok('two rules at once: the lower wins (not their product)', mx({ speaking: true, glasses: true }) === Math.min(X.MIX.speech, X.MIX.glasses));
ok('ducking is quick, coming back is slow', X.glideFor(1, 0.3) < X.glideFor(0.3, 1));

// 6. ambient beds
{ const T = A.newAmbTargets(), tw = { player: { mode: 'helm', position: { x: 0, z: 0 } }, boat: { anchorState: 'up' }, zones: { weights: { reef: 0.6 } }, weather: { state: { wave: 1.5 } }, world: { groundAt: () => -5 } };
  A.ambTargets(S({ sailing: true, speed: 3, rain: 0.6 }), tw, T); ok('rain on the sailcloth while aboard under sail', T.sailcloth > 0.5 && T.quay === 0);
  ok('surf on the reef near a reef in a swell', T.surf > 0.3 && T.crash > 0);
  A.ambTargets(S({ under: true }), tw, T); ok('under water near living reef: shrimp snaps and grunts; no surf, no sailcloth', T.snap > 1 && T.grunt > 0 && T.surf === 0 && T.sailcloth === 0);
  tw.zones.weights.reef = 0.1; A.ambTargets(S({ under: true }), tw, T); ok('over sand: fewer snaps', T.snap < 1);
  const ashore = { player: { mode: 'walk', position: { x: 0, z: 0 } }, world: { groundAt: () => 3 } };
  A.ambTargets(S({ wind: 10, quayDist: 60, hour: 12 }), ashore, T); ok('ashore in a breeze: palms rustle and frond taps; the quay murmurs', T.palms > 0.5 && T.tap > 0 && T.quay > 0.9);
  A.ambTargets(S({ wind: 1 }), ashore, T); ok('no breeze: palms still', T.palms === 0);
  const c = makeFakeCtx(), e = A.createAmbience(c, c.destination, () => 0.5);
  const T2 = A.newAmbTargets(); Object.assign(T2, { sailcloth: 1, quay: 1, surf: 1, palms: 1, knock: 5, rope: 5, crash: 5, snap: 50, grunt: 5, tap: 5, flap: 5 });
  for (let t = 0; t < 10; t += 0.2) { c.currentTime = t; e.update(T2, 0.2); }
  const n = Object.values(c.count).reduce((a, b) => a + b, 0);
  const cap = A.AMB.HIT.max * 11;   // the hit cap a second over ten seconds (and the partial second at the edge)
  ok(`the ambience engine: no Web Audio errors, hits capped (${e.hits} hits in 10 s at full rates, at most ${cap})`, c.errors.length === 0 && e.hits > 50 && e.hits <= cap && n <= e.hits * 3 + 50, `nodes ${n}${c.errors.length ? ' ' + c.errors[0] : ''}`);
  ok('each ambient sound has its entry in the AMB table, and the four beds exist', A.AMB_IDS.every((k) => A.AMB[k]) && ['sailcloth', 'quay', 'surf', 'palms'].every((k) => e.beds[k]));
  const rb = c.createBuffer(1, 22050, 22050), before = c.errors.length;
  ok('a recording takes over a bed and keeps playing (no Web Audio errors); an id with no bed is refused', e.useRecording('surf', rb) && e.beds.surf.rec === rb && !e.useRecording('reef', rb) && c.errors.length === before); }

// 7. the sound wire reads the game and feeds the rules
{ let cueSeen = null, duckSeen = null; const realCue = M.music.cue, realDuck = M.music.setDuck;
  M.music.cue = (c) => { cueSeen = c; }; M.music.setDuck = (g) => { duckSeen = g; };
  const tw = { state: { hour: () => 11 }, player: { mode: 'helm', position: { x: 0, z: 0 }, breath: 1 }, boat: { anchorState: 'up', speed: 3 }, docking: { moored: false }, dive: { under: false },
    weather: { state: { storm: 0, rain: 0, wind: { speed: 6 }, wave: 1 } }, seasons: { now: () => ({ storm: null, festival: null }) }, town: { layout: { centre: { x: 1000, z: 0 }, spots: { tavern: { x: 1000, z: 10 } } } },
    ruins: { sites: [{ x: 5000, z: 0 }] }, barks: { shown: [] }, birding: { active: false }, home: { claimed: false }, zones: { weights: { reef: 0 } } };
  const wire = W.createSoundWire(() => tw);
  for (let i = 0; i < 120; i++) wire.update(0.1);
  ok('sailing in a fair breeze, read from the game: fair wind', cueSeen === 'fair' && wire.scene.sailing, cueSeen);
  ok('no rule active: the score at full level', duckSeen === 1);
  tw.birding.active = true; for (let i = 0; i < 3; i++) wire.update(0.1);
  ok('the glasses go up: the score ducks', duckSeen === X.MIX.glasses, duckSeen);
  tw.birding.active = false; tw.seasons.now = () => ({ storm: { id: 'a', dt: -17 }, festival: null }); for (let i = 0; i < 8; i++) wire.update(0.1);
  ok('the first storm sign alone (hours before the warning): no storm cue yet', cueSeen !== 'squall' && duckSeen === 1, cueSeen + ' ' + duckSeen);
  tw.seasons.now = () => ({ storm: { id: 'a', dt: -2 }, festival: null }); for (let i = 0; i < 8; i++) wire.update(0.1);
  ok('a storm warning: the storm cue and the duck under the warning', cueSeen === 'squall' && duckSeen === X.MIX.warn, cueSeen + ' ' + duckSeen);
  for (let i = 0; i < 80; i++) wire.update(0.1);
  ok('the warning duck holds for its few seconds and then lets go', duckSeen === 1, duckSeen);
  tw.seasons.now = () => ({ storm: null, festival: 'rainsupper' }); for (let i = 0; i < 3; i++) wire.update(0.1);
  ok('the wire reads which festival is where (a Driftwood Key festival is not a quay festival)', wire.scene.festHome && !wire.scene.festival);
  tw.story = { cardOpen: true }; for (let i = 0; i < 3; i++) wire.update(0.1);
  ok('the wire reads an inscription page as reading', wire.scene.reading === true);
  tw.dive.under = true; tw.zones.weights.reef = 0.35; for (let i = 0; i < 3; i++) wire.update(0.1);
  const on1 = wire.scene.onReef; tw.zones.weights.reef = 0.25; for (let i = 0; i < 3; i++) wire.update(0.1);
  const on2 = wire.scene.onReef; tw.zones.weights.reef = 0.15; for (let i = 0; i < 3; i++) wire.update(0.1);
  ok('on the reef with hysteresis: in above 0.3, still in at 0.25, out below 0.2', on1 && on2 && !wire.scene.onReef);
  const broken = W.createSoundWire(() => ({ state: null })); let threw = false; try { for (let i = 0; i < 5; i++) broken.update(0.1); } catch (e) { threw = true; }
  ok('a game with modules missing: no throw', !threw);
  M.music.cue = realCue; M.music.setDuck = realDuck; }

// 8. the hooks: index.html makes the wire and calls it after the old music update; the old update is untouched
{ const idx = readFileSync(ROOT + 'index.html', 'utf8');
  const a = idx.indexOf('music.update(dt, state.hour()'), b = idx.indexOf('soundWire.update(dt)');
  ok('index.html: the wire runs after music.update, which keeps its old arguments', a > 0 && b > a && /createSoundWire\(\(\) => window\.__tw\)/.test(idx) && /mountCredits\(\)/.test(idx));
  const ms = readFileSync(ROOT + 'music.js', 'utf8'); ok('music.js keeps moodFor for the old moods', /moodFor\(hour, storm, rain, wind, under, town\)/.test(ms)); }

if (fails) { console.log(`FAIL cues-node: ${fails} failed`); process.exitCode = 1; } else console.log('PASS cues-node: all checks');
