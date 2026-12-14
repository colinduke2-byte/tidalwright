// Tidewright recorded sounds (Phase 9): the list of real recordings the game ships, their credits, and a loader that hands each
// one to the sound it replaces. Colin's rule: real animal sounds come from real recordings of the animals. Only recordings whose
// licence allows use in a commercial game are listed (CC0, public domain, or CC BY with the author credited); a recording whose
// licence could not be confirmed on its own page is left out, and its code-made sound stays.
//
//   RECORDINGS        one entry per shipped file (below); tests/audio/recordings-node.mjs checks every file in sounds/ has one
//   loadRecordings()  fetch and decode each file once sound starts, and hand it on: an ambience bed (ambience.useRecording), or
//                     an animal call (island-life's own hook, islandLife.sound.define(kind, fn), which birds.js uses for its
//                     calls too); a file that fails to load is skipped and the code-made sound keeps playing
//   creditsLines()    one line per recording for the credits: "<title>: <author>, <licence>, <source>"
//   mountCredits(doc) adds a "Sound credits" fold under the Sound section of the settings panel (only reads the page)
//
// Each recording lives in its own folder: sounds/<id>/<file>. docs/SOUND-CREDITS.md lists the same entries.
import { audio } from './audio.js';
import { ambience } from './ambience.js';

export const LICENCES = { 'CC0-1.0': 'CC0 1.0', 'PD': 'Public domain', 'CC-BY-4.0': 'CC BY 4.0', 'CC-BY-3.0': 'CC BY 3.0' };
export const REC = {
  maxBytes: 400 * 1024, totalBytes: 3 * 1024 * 1024,   // a browser game: small files, small total
  callGain: 0.3,                                       // a recorded call (files are cut to one call, peak at -3 dBFS) against island-life's own call voices (0.05 to 0.4)
};

// { id, use: 'ambience:<bed>' | 'call:<kind>' (a call kind of island-life.js or birds.js), species (latin name of the animal
//   recorded; a call kind is only given a recording when every species that uses the kind is that animal), file: 'sounds/<id>/<name>.ogg', title, author, licence (a key of LICENCES),
//   source (https page where the licence was checked), bytes }
// Empty for now: the sound libraries (Wikimedia Commons, xeno-canto) are not reachable from the build machine, so no recording has
// been checked yet. Every sound stays code-made until entries are added here with their files.
export const RECORDINGS = [];

export function creditsLines(list = RECORDINGS) {
  return list.map((r) => `${r.title}: ${r.author}, ${LICENCES[r.licence] || r.licence}, ${r.source}`);
}

/** Problems with the list (tests): a missing field, a licence outside the allowed set, a file outside its own folder, a big file. */
export function checkRecordings(list = RECORDINGS) {
  const bad = [], ids = new Set(); let total = 0;
  for (const r of list) {
    const tag = r?.id || '(no id)';
    for (const k of ['id', 'use', 'file', 'title', 'author', 'licence', 'source']) if (!r?.[k] || typeof r[k] !== 'string') bad.push(`${tag}: no ${k}`);
    if (r?.licence && !LICENCES[r.licence]) bad.push(`${tag}: licence ${r.licence} is not one the game may ship`);
    if (r?.source && !/^https:\/\//.test(r.source)) bad.push(`${tag}: source is not an https page`);
    if (r?.file && r?.id && !r.file.startsWith(`sounds/${r.id}/`)) bad.push(`${tag}: file is not in its own folder sounds/${r.id}/`);
    if (r?.use && !/^(ambience|call):[a-z0-9-]+$/.test(r.use)) bad.push(`${tag}: use ${r.use} is not ambience:<bed> or call:<species>`);
    if (!(r?.bytes > 0) || r.bytes > REC.maxBytes) bad.push(`${tag}: bytes ${r?.bytes} not within 1..${REC.maxBytes}`);
    if (ids.has(r?.id)) bad.push(`${tag}: id used twice`); ids.add(r?.id);
    total += r?.bytes || 0;
  }
  if (total > REC.totalBytes) bad.push(`all recordings: ${total} bytes, over ${REC.totalBytes}`);
  return bad;
}

const got = new Map();   // use -> AudioBuffer
/** Recorded buffer for a use ('call:frog'), or null: a module that plays an animal call can ask before making it in code. */
export const recordingFor = (use) => got.get(use) || null;

/** Hand a recorded call to island-life's call table: it then plays from where the animal is, through the same positional gain. */
export function hookCall(sound, kind, buf, ctxOf = () => audio.ctx) {
  if (!sound || typeof sound.define !== 'function' || !buf) return false;
  sound.define(kind, (out, t) => {
    const ctx = ctxOf(); if (!ctx) return;
    const rate = sound.jit || 1, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate; g.gain.value = REC.callGain;
    src.connect(g); g.connect(out); src.start(t); src.stop(t + buf.duration / rate + 0.05);
  });
  return true;
}

export function loadRecordings(list = RECORDINGS, fetchFn = globalThis.fetch, getTw = () => globalThis.__tw) {
  if (!list.length || typeof fetchFn !== 'function') return;
  const calls = [];
  audio.onReady?.(async (ctx) => {
    for (const r of list) {
      try {
        const res = await fetchFn(r.file); if (!res.ok) continue;
        const buf = await ctx.decodeAudioData(await res.arrayBuffer());
        got.set(r.use, buf);
        if (r.use.startsWith('ambience:')) ambience.useRecording(r.use.slice(9), buf);
        else if (r.use.startsWith('call:')) calls.push([r.use.slice(5), buf]);
      } catch (e) { /* skipped: the code-made sound stays */ }
    }
    // birds.js defines its calls when it is made; ours come after (sound starts after the first click), so they win.
    // island-life may not be there yet in a slow start: try again for a few seconds.
    let tries = 0;
    const hook = () => { const S = getTw()?.islandLife?.sound; if (S?.define) { for (const [k, b] of calls) hookCall(S, k, b); } else if (tries++ < 20) setTimeout(hook, 500); };
    if (calls.length) hook();
  });
}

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
