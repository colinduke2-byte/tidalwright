// Tidewright recorded sounds (Phase 9): the list of real recordings the game ships, their credits, and a loader that hands each
// one to the sound it replaces. Colin's rule: real animal sounds come from real recordings of the animals. Only recordings whose
// licence allows use in a commercial game are listed (CC0, public domain, or CC BY with the author credited); a recording whose
// licence could not be confirmed on its own page is left out, and its code-made sound stays.
//
//   RECORDINGS        one entry per shipped file (below); tests/audio/recordings-node.mjs checks every file in sounds/ has one
//   loadRecordings()  fetch and decode each file, one after another, once sound has started, and hand it to the module that makes the
//                     sound in code; a file that fails to load is skipped and the code-made sound keeps playing. By the entry's use:
//                       ambience:<bed>   ambience.js useRecording (the 'insects' and 'fire' beds have nothing to play without theirs)
//                       weather:<kind>   weather.js: 'rain', 'wind', 'sea', 'thunder-near', 'thunder-far'
//                       boat:<kind>      boatsound.js: 'rush', 'lap', 'flog', 'creak'
//                       step:<kind>      sfx.js: 'wood', 'sand', 'ground', 'snow'
//                       call:<kind>      an animal call, by island-life's own hook, islandLife.sound.define(kind, fn), which birds.js
//                                        uses for its calls too
//   creditsLines()    one line per recording for the credits: "<title>: <author>, <licence>, <source>" (the same line only once)
//   mountCredits(doc) adds a "Sound credits" fold under the Sound section of the settings panel (only reads the page)
//
// Each recording lives in its own folder: sounds/<id>/<file>. docs/SOUND-CREDITS.md lists the same entries.
import { audio } from './audio.js';
import { ambience } from './ambience.js';
import { boatsound } from './boatsound.js';
import { sfx } from './sfx.js';
import { playTake } from './noise.js';

export const LICENCES = { 'CC0-1.0': 'CC0 1.0', 'PD': 'Public domain', 'CC-BY-4.0': 'CC BY 4.0', 'CC-BY-3.0': 'CC BY 3.0' };
export const REC = {
  maxBytes: 400 * 1024, totalBytes: 3 * 1024 * 1024,   // a browser game: small files, small total
  decodedBytes: 40 * 1024 * 1024,                      // what they may take up in memory once decoded (secs x rate x 4 bytes, one channel)
  wait: 1.5, gap: 0.12,                                // s after sound starts before the first file, and between one file and the next
  callGain: 0.3,                                       // a recorded call (files are cut to one call, peak at -3 dBFS) against island-life's own call voices (0.05 to 0.4)
};

// { id, use (above), species (latin name of the animal recorded; a call kind is only given a recording when every species that uses
//   the kind is that animal), file: 'sounds/<id>/<name>.mp3', bytes, title, author, licence (a key of LICENCES), edited (true where the
//   licence asks for changes to be named), source (https page where the licence was checked),
//   rate (Hz it is decoded at: dark sounds need less), secs (whole length),
//   loop (s: the file holds a tenth of a second more at each end, so it loops clean whatever a decoder does with the MP3's lead-in),
//   takes ([[start, length], ...]: several of a short sound in one file; first: when the first passes a tenth of the peak),
//   gain (measured, tests/audio/recordings.mjs: as loud as the code-made sound it stands in for), also ({ use: gain }: a second user) }
// MP3 is the one format that every browser's decodeAudioData takes (Ogg Vorbis and Opus fail in older Safari).
const PACK = { title: 'Oculus Audio Pack 01', author: 'Oculus VR, LLC', licence: 'CC-BY-4.0', edited: true, source: 'https://github.com/facebookincubator/Meta-open-sound/tree/main/corpora/oculus-audio-pack' };
const OMARCHY = 'https://github.com/funcoder/omarchy-ambient/blob/main/CREDITS.md';   // (its table names each CC0 recording and its recordist)
export const RECORDINGS = [   // in the order they are fetched: what is heard most comes first
  { id: 'shore', use: 'ambience:shore', file: 'sounds/shore/shore.mp3', bytes: 262845, rate: 32000, secs: 26.2, loop: 26, gain: 1.04,
    ...PACK },
  { id: 'sea', use: 'weather:sea', file: 'sounds/sea/sea.mp3', bytes: 100029, rate: 24000, secs: 14.2, loop: 14, gain: 1.25,
    ...PACK },
  { id: 'wind', use: 'weather:wind', file: 'sounds/wind/wind.mp3', bytes: 155973, rate: 24000, secs: 22.2, loop: 22, gain: 1.12,
    title: 'Storm Arwen 2022', author: 'Tsorthan Grove', licence: 'CC0-1.0', source: 'https://github.com/zuujis-cc0/opengameart-sound-effect-8/tree/main/storm-arwen-2022' },
  { id: 'rush', use: 'boat:rush', file: 'sounds/rush/rush.mp3', bytes: 90285, rate: 24000, secs: 11.2, loop: 11, gain: 2.24, gainHi: 2.24,
    ...PACK },
  { id: 'lap', use: 'boat:lap', file: 'sounds/lap/lap.mp3', bytes: 182925, rate: 32000, secs: 18.2, loop: 18, gain: 3.2,
    ...PACK },
  { id: 'flog', use: 'boat:flog', file: 'sounds/flog/flog.mp3', bytes: 100029, rate: 24000, secs: 14.2, loop: 14, gain: 1,
    ...PACK },
  { id: 'creak', use: 'boat:creak', file: 'sounds/creak/creak.mp3', bytes: 21933, rate: 32000, secs: 2.64, first: 0.1446, takes: [[0.1187, 0.88], [1.1187, 0.86], [2.0987, 0.42]], gain: 0.72,
    title: 'Tree Creaking', author: 'AntumDeluge', licence: 'CC0-1.0', source: 'https://github.com/zuujis-cc0/opengameart-sound-effect-9/tree/main/tree-creaking' },
  { id: 'surf', use: 'ambience:surf', file: 'sounds/surf/surf.mp3', bytes: 262845, rate: 32000, secs: 26.2, loop: 26, gain: 3.6,
    title: 'Crashing Waves - Pacific Ocean', author: 'SecureSubset', licence: 'CC0-1.0', source: OMARCHY },
  { id: 'step-wood', use: 'step:wood', file: 'sounds/step-wood/step-wood.mp3', bytes: 13293, rate: 32000, secs: 1.55, first: 0.1233, takes: [[0.12, 0.2402], [0.4802, 0.2352], [0.8355, 0.2447], [1.2002, 0.2285]], gain: 0.074,
    ...PACK },
  { id: 'step-sand', use: 'step:sand', file: 'sounds/step-sand/step-sand.mp3', bytes: 20781, rate: 32000, secs: 2.52, first: 0.1567, takes: [[0.1161, 0.48], [0.7161, 0.48], [1.3161, 0.48], [1.9161, 0.48]], gain: 0.03,
    title: 'Water Splash and sand footsteps', author: 'Peludo', licence: 'CC0-1.0', source: 'https://github.com/zuujis-cc0/opengameart-sound-effect-9/tree/main/water-splash-and-sand-footsteps' },
  { id: 'step-ground', use: 'step:ground', file: 'sounds/step-ground/step-ground.mp3', bytes: 19053, rate: 32000, secs: 2.28, first: 0.1436, takes: [[0.127, 0.4173], [0.6643, 0.4173], [1.2017, 0.4173], [1.739, 0.4173]], gain: 0.045,
    ...PACK },
  { id: 'step-snow', use: 'step:snow', file: 'sounds/step-snow/step-snow.mp3', bytes: 21357, rate: 32000, secs: 2.59, first: 0.1319, takes: [[0.12, 0.4973], [0.7373, 0.4973], [1.3547, 0.4973], [1.972, 0.4973]], gain: 0.037,
    ...PACK },
  { id: 'crickets', use: 'ambience:insects', file: 'sounds/crickets/crickets.mp3', bytes: 146349, rate: 32000, secs: 18.2, loop: 18, gain: 1,
    title: 'Crickets (close recording)', author: 'felix.blume', licence: 'CC0-1.0', source: OMARCHY },
  { id: 'fire', use: 'ambience:fire', file: 'sounds/fire/fire.mp3', bytes: 90765, rate: 32000, secs: 9.0, loop: 8.8, gain: 6,
    title: 'campfire_01.wav', author: 'matucha', licence: 'CC-BY-3.0', edited: true, source: 'https://github.com/karolpiczak/ESC-50/blob/master/LICENSE' },
  { id: 'rain', use: 'weather:rain', file: 'sounds/rain/rain.mp3', bytes: 142965, rate: 32000, secs: 14.2, loop: 14, gain: 2.68,
    title: 'Rain from Half Open Window 2', author: 'RutgerMuller', licence: 'CC0-1.0', source: OMARCHY },
  { id: 'leafrain', use: 'ambience:leafrain', file: 'sounds/leafrain/leafrain.mp3', bytes: 122805, rate: 32000, secs: 12.2, loop: 12, gain: 6.1,
    ...PACK },
  { id: 'roofrain', use: 'ambience:roofrain', file: 'sounds/roofrain/roofrain.mp3', bytes: 142965, rate: 32000, secs: 14.2, loop: 14, gain: 5.5,
    title: 'Soft rain on a tile roof', author: 'richwise', licence: 'CC0-1.0', source: OMARCHY },
  { id: 'thunder-near', use: 'weather:thunder-near', file: 'sounds/thunder-near/thunder-near.mp3', bytes: 86253, rate: 24000, secs: 12.22, first: 0.2167, takes: [[0.1014, 12.0]], gain: 1.29,
    title: 'Rain + Long Thunder', author: 'WuxiaScrub', licence: 'CC0-1.0', source: 'https://github.com/zuujis-cc0/opengameart-sound-effect-9/tree/main/rain-long-thunder' },
  { id: 'thunder-far', use: 'weather:thunder-far', file: 'sounds/thunder-far/thunder-far.mp3', bytes: 178149, rate: 24000, secs: 25.36, first: 0.5174, takes: [[0.12, 13.004], [13.244, 12.0]], gain: 0.77,
    title: 'Rain and Thunder Ambience Tübingen', author: 'Sheyvan', licence: 'CC0-1.0', source: OMARCHY },
  { id: 'falls', use: 'ambience:falls', file: 'sounds/falls/falls.mp3', bytes: 103005, rate: 32000, secs: 10.2, loop: 10, gain: 1.57,
    ...PACK },
];

export function creditsLines(list = RECORDINGS) {
  return [...new Set(list.map((r) => `${r.title}: ${r.author}, ${LICENCES[r.licence] || r.licence}${r.edited ? ', edited' : ''}, ${r.source}`))];
}

/** Problems with the list (tests): a missing field, a licence outside the allowed set, a file outside its own folder, a big file. */
export function checkRecordings(list = RECORDINGS) {
  const bad = [], ids = new Set(); let total = 0, mem = 0;
  for (const r of list) {
    const tag = r?.id || '(no id)';
    for (const k of ['id', 'use', 'file', 'title', 'author', 'licence', 'source']) if (!r?.[k] || typeof r[k] !== 'string') bad.push(`${tag}: no ${k}`);
    if (r?.licence && !LICENCES[r.licence]) bad.push(`${tag}: licence ${r.licence} is not one the game may ship`);
    if (r?.source && !/^https:\/\//.test(r.source)) bad.push(`${tag}: source is not an https page`);
    if (r?.file && r?.id && !r.file.startsWith(`sounds/${r.id}/`)) bad.push(`${tag}: file is not in its own folder sounds/${r.id}/`);
    if (r?.use && !/^(ambience|weather|boat|step|call):[a-z0-9-]+$/.test(r.use)) bad.push(`${tag}: use ${r.use} is not one a module takes`);
    if (r?.licence?.startsWith('CC-BY') && r.file?.endsWith('.mp3') && !r.edited) bad.push(`${tag}: a cut CC BY recording must say it was edited`);
    if (!(r?.bytes > 0) || r.bytes > REC.maxBytes) bad.push(`${tag}: bytes ${r?.bytes} not within 1..${REC.maxBytes}`);
    if (ids.has(r?.id)) bad.push(`${tag}: id used twice`); ids.add(r?.id);
    total += r?.bytes || 0; mem += (r?.secs || 0) * (r?.rate || 48000) * 4;
  }
  if (total > REC.totalBytes) bad.push(`all recordings: ${total} bytes, over ${REC.totalBytes}`);
  if (mem > REC.decodedBytes) bad.push(`all recordings: ${mem} bytes decoded, over ${REC.decodedBytes}`);
  return bad;
}

const got = new Map();   // use -> { buffer, gain, loop, takes }
/** Recorded buffer for a use ('call:frog'), or null: a module that plays an animal call can ask before making it in code. */
export const recordingFor = (use) => got.get(use)?.buffer || null;

/** Hand a recorded call to island-life's call table: it then plays from where the animal is, through the same positional gain. */
export function hookCall(sound, kind, buf, ctxOf = () => audio.ctx, rec = { buffer: buf, gain: REC.callGain }) {
  if (!sound || typeof sound.define !== 'function' || !buf) return false;
  sound.define(kind, (out, t) => { const ctx = ctxOf(); if (ctx) playTake(ctx, rec, out, t, { rate: sound.jit || 1 }); });
  return true;
}

/** Decode at the entry's own rate where the browser can (half the rate, half the memory), else at the context's. One channel. */
async function decode(ctx, data, rate) {
  const Off = globalThis.OfflineAudioContext;
  if (Off && rate && rate < ctx.sampleRate) { try { return await new Off(1, 1, rate).decodeAudioData(data.slice(0)); } catch (e) { /* a browser that will not: below */ } }
  return ctx.decodeAudioData(data);
}

/** What a module plays, from an entry and its decoded buffer: where to loop, where each take starts. */
export function recOf(r, buffer) {
  const o = { buffer, gain: r.gain ?? (r.use.startsWith('call:') ? REC.callGain : 1), gainHi: r.gainHi };
  if (r.loop) { const at = Math.max(0, (buffer.duration - r.loop) / 2); o.loop = [at, at + r.loop]; }
  if (r.takes) {   // decoders differ on the MP3's silent lead-in by up to a twentieth of a second: find the first take, and move the marks by as much
    const d = buffer.getChannelData(0); let m = 0, i = 0; for (let k = 0; k < d.length; k++) { const a = Math.abs(d[k]); if (a > m) m = a; }
    while (i < d.length && Math.abs(d[i]) <= m * 0.1) i++;
    let by = i / buffer.sampleRate - r.first; if (!(Math.abs(by) < 0.1)) by = 0;
    o.takes = r.takes.map(([at, len]) => [Math.max(0, at + by), len]);
  }
  return o;
}

/** A published copy may hold every recording in one file (join-sounds.py fills this in): { file, at: { '<r.file>': [first byte, bytes] } }. */
export const JOINED = null;
/** fetch for a joined copy: the one file is loaded once, and each recording is its own bytes of it. */
export function joinedFetch(joined = JOINED, fetchFn = globalThis.fetch) {
  if (!joined) return fetchFn;
  let all = null;
  return async (file) => {
    const at = joined.at[file]; if (!at) return { ok: false };
    const buf = await (all ??= fetchFn(joined.file).then((r) => (r.ok ? r.arrayBuffer() : null))); if (!buf || buf.byteLength < at[0] + at[1]) return { ok: false };
    return { ok: true, arrayBuffer: async () => buf.slice(at[0], at[0] + at[1]) };
  };
}

export function loadRecordings(list = RECORDINGS, fetchFn = joinedFetch(), getTw = () => globalThis.__tw, { wait = REC.wait, gap = REC.gap } = {}) {
  if (!list.length || typeof fetchFn !== 'function') return;
  const rest = (s) => (s > 0 ? new Promise((ok) => setTimeout(ok, s * 1000)) : null);
  audio.onReady?.(async (ctx) => {
    // The weather, the animals and (in a slow start) the boat may not be there yet: whatever is not taken is offered again for a while.
    let left = [], tries = 0, timer = 0;
    const give = (use, rec) => {
      const i = use.indexOf(':'), to = use.slice(0, i), kind = use.slice(i + 1), tw = getTw();
      try {
        if (to === 'ambience') { if (kind === 'insects') left.push(['chorus:', rec]); return ambience.useRecording(kind, rec.buffer, rec); }
        if (to === 'weather') return !!tw?.weather?.audio?.useRecording?.(kind, rec);
        if (to === 'boat') return boatsound.useRecording(kind, rec);
        if (to === 'step') return sfx.useRecording(kind, rec);
        const S = tw?.islandLife?.sound; if (!S?.define) return false;
        if (to === 'chorus') { S.define('cricket', () => ambience.chorus()); return true; }   // each cricket of the night chorus keeps the recorded one singing
        return hookCall(S, kind, rec.buffer, () => audio.ctx, rec);   // birds.js defines its calls when it is made; ours come after (sound starts after the first click), so they win
      } catch (e) { return true; /* the code-made sound stays */ }
    };
    const again = () => { timer = 0; const l = left; left = []; for (const [u, r] of l) if (!give(u, r)) left.push([u, r]); if (left.length && tries++ < 60) timer = setTimeout(again, 500); };
    await rest(wait);
    for (const r of list) {
      try {
        const res = await fetchFn(r.file); if (!res.ok) continue;
        const rec = recOf(r, await decode(ctx, await res.arrayBuffer(), r.rate));
        got.set(r.use, rec); if (!give(r.use, rec)) left.push([r.use, rec]);
        for (const use in r.also || {}) { const o = { ...rec, gain: r.also[use] }; if (!give(use, o)) left.push([use, o]); }
        if (left.length && !timer) timer = setTimeout(again, 500);
      } catch (e) { /* skipped: the code-made sound stays */ }
      await rest(gap);
    }
    loaded.done = true;
  });
}
/** For tests: done once every file has been tried. */
export const loaded = { done: false, got };

export function mountCredits(doc = globalThis.document, list = RECORDINGS) {
  try {
    const note = doc?.getElementById?.('twgSoundNote'); if (!note || doc.getElementById('twgSoundCredits')) return false;
    const d = doc.createElement('details'); d.id = 'twgSoundCredits'; d.className = 'twg-note twg-full';
    const s = doc.createElement('summary'); s.textContent = 'Sound credits'; d.appendChild(s);
    const lines = creditsLines(list);
    for (const line of lines.length ? lines : ['Every sound is made in the game.']) { const p = doc.createElement('div'); p.textContent = line; d.appendChild(p); }
    note.parentNode.insertBefore(d, note.nextSibling); return true;
  } catch (e) { return false; }
}
