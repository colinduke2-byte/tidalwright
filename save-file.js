// Moving a saved game: a save as a file to keep or take to another computer, and the full check of a file before it is loaded.
// menu.js has the screens (title, "Move a saved game"); save-store.js replaceSave() keeps the game it replaces as the newest backup.
//
//   saveFile(store, key) -> { filename, text } | null         the stored save under `key`, wrapped so a stranger's file is told from ours
//   giveFile({ filename, text }) -> { way: 'claude' | 'link' | 'declined' | 'busy' | 'none' }     see below
//   readSaveText(text) -> { ok: true, key, text, day, money, at, mode } | { ok: false, error }     nothing is stored here
//
// The page runs in a sandboxed frame inside claude.ai, where a plain download link can be blocked without a word, so the
// platform's `downloads` capability is asked first (it must be declared for the page when it is published), then a plain link;
// the menu always offers to copy the text as well.
//
// A file can come from anyone, so all of it is data: it is read as JSON only, every text in it loses the characters that
// could start markup (game text reaches many panels as HTML), a number no game writes is refused (a huge clock would loop
// for ever), and what is stored is the migrated and repaired save, never the file itself.
import { migrateSave, refusedVersion, versionOf, SAVE_VERSION } from './save-migrate.js';
import { emptyGame, DAY_SECONDS } from './state.js';
import { saveKeyFor, MODES } from './modes.js';

export const LIMIT = { bytes: 4 * 1024 * 1024, depth: 40, values: 400000, number: 1e13, far: 2e5, day: 1e6 };   // a long game is well under 1 MB
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const DAMAGED = 'the file is damaged';
const NOT_OURS = 'it is not a Tidewright saved game';

// The parts of a save that are always an object (or a list): anything else there would stop the module that reads it.
const OBJECTS = ('upgrades stats found world spearKit journal trails birding yard deck mode wrecks tavaren town home seasons wild own flags activities glow outposts tips travel '
  + 'roster economy integ rare used wayfind carvings ctrade contests skills char friends birds discs starnav light dmg nightfish nests quests caves landlife achievements achProg firstHour '
  + 'shipsBoat voyage chart regionTrade cook cold waypoint').split(' ');
const LISTS = ['bag', 'hold'];

// ---- to a file -------------------------------------------------------------------------------------------------------------
export function saveFile(store, key) {
  let g = null; try { g = JSON.parse(store.getItem(key)); } catch (e) { g = null; }
  if (!isObj(g)) return null;
  const creative = isObj(g.mode) && g.mode.id === 'creative';
  return { filename: `tidewright-${creative ? 'creative-' : ''}day-${Number.isFinite(g.day) ? Math.floor(g.day) : 1}.json`, text: JSON.stringify({ game: 'Tidewright', save: g }) };
}

let ask = null;   // the platform's downloads capability, asked for once (it can take a while to say no)
/** Ask for the capability early (the screen with the button opens), so the save itself happens within the player's click. */
export function warmDownloads(w = typeof window !== 'undefined' ? window : null) {
  if (!ask) ask = (async () => { try { return w && w.claude && typeof w.claude.use === 'function' ? await w.claude.use('downloads') : null; } catch (e) { return null; } })();
  return ask;
}
export function forgetDownloads() { ask = null; }   // tests

/** Hand the file over. 'claude': the platform saved it. 'link': the browser was asked to download it (it does not say whether it
 *  did). 'declined': the player said no. 'busy': the platform asks for a moment. 'none': neither way is there. */
export async function giveFile({ filename, text }, { w = window, waitMs = 4000 } = {}) {
  const d = await Promise.race([warmDownloads(w), new Promise((r) => setTimeout(() => r(null), waitMs))]);
  if (d && typeof d.save === 'function') {
    try { await d.save({ filename, data: text }); return { way: 'claude' }; } catch (e) {
      const c = e && e.code;
      if (c === 'declined') return { way: 'declined' };
      if (c === 'rate_limited') return { way: 'busy' };   // anything else: this view cannot save, so the plain link is tried
    }
  }
  try {
    const doc = w.document, a = doc.createElement('a'), url = w.URL.createObjectURL(new w.Blob([text], { type: 'application/json' }));
    a.href = url; a.download = filename; doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => w.URL.revokeObjectURL(url), 10000);
    return { way: 'link' };
  } catch (e) { return { way: 'none' }; }
}

// ---- from a file -----------------------------------------------------------------------------------------------------------
const clean = (s) => s.replace(/</g, '\u2039').replace(/>/g, '\u203a').replace(/"/g, '\u201d').replace(/`/g, '\u2019').replace(/url\(/gi, 'url ').replace(/[\u0000-\u0008\u000b-\u001f]/g, '');
/** A copy of plain JSON data with safe texts and names, or a throw when it is deeper, larger or wilder than any save. */
function cleaned(v, depth, count) {
  if (++count.n > LIMIT.values || depth > LIMIT.depth) throw new Error('too much');
  if (typeof v === 'string') return clean(v);
  if (typeof v === 'number') { if (!Number.isFinite(v) || Math.abs(v) > LIMIT.number) throw new Error('number'); return v; }
  if (Array.isArray(v)) return v.map((x) => cleaned(x, depth + 1, count));
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; o[clean(k)] = cleaned(v[k], depth + 1, count); } return o; }
  return v;
}
const near = (p) => isObj(p) && Number.isFinite(p.x) && Number.isFinite(p.z) && Math.abs(p.x) < LIMIT.far && Math.abs(p.z) < LIMIT.far;

export function readSaveText(text) {
  if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'the file is empty' };
  if (text.length > LIMIT.bytes) return { ok: false, error: 'the file is far larger than any saved game' };
  let j; try { j = JSON.parse(text.replace(/^\ufeff/, '')); } catch (e) { return { ok: false, error: /tidewright/i.test(text.slice(0, 40)) || /^\s*\{/.test(text) ? DAMAGED : NOT_OURS }; }
  const raw = isObj(j) && j.game === 'Tidewright' ? j.save : j;   // (a bare save too: the desktop game's own save files)
  if (!isObj(raw)) return { ok: false, error: raw === j ? NOT_OURS : DAMAGED };
  if (!Number.isFinite(raw.day) || !Number.isFinite(raw.money) || !Number.isFinite(raw.time) || !Array.isArray(raw.bag)) return { ok: false, error: raw === j ? NOT_OURS : DAMAGED };
  if (refusedVersion(raw)) return { ok: false, error: Number.isInteger(raw.version) && raw.version > SAVE_VERSION ? 'it is from a newer version of the game. Reload this page to get the newest version' : DAMAGED };
  try {
    const g = cleaned(raw, 0, { n: 0 });
    for (const k of OBJECTS) { if (g[k] === null && k !== 'world' && k !== 'voyage' && k !== 'waypoint') delete g[k]; else if (g[k] != null && !isObj(g[k])) return { ok: false, error: DAMAGED }; }
    for (const k of LISTS) if (g[k] != null && !Array.isArray(g[k])) return { ok: false, error: DAMAGED };
    if (g.day < 1 || g.day > LIMIT.day || g.money < 0 || g.time < 0 || g.time > DAY_SECONDS) return { ok: false, error: DAMAGED };
    const w = g.world;
    if (w && ((w.boat != null && !near(w.boat)) || (w.player != null && !near(w.player)))) return { ok: false, error: DAMAGED };
    const out = migrateSave(g, emptyGame()); if (!out) return { ok: false, error: DAMAGED };
    if (out.waypoint && !near(out.waypoint)) out.waypoint = null;
    const id = isObj(out.mode) ? out.mode.id : '', known = typeof id === 'string' && Object.prototype.hasOwnProperty.call(MODES, id);
    if (id && !known) return { ok: false, error: DAMAGED };
    return { ok: true, key: saveKeyFor(id || 'normal'), text: JSON.stringify(out), day: Math.floor(out.day), money: out.money,
      at: Number.isFinite(raw.savedAt) && raw.savedAt > 0 ? raw.savedAt : null, mode: id && id !== 'normal' ? MODES[id].name : '', from: versionOf(raw) };
  } catch (e) { return { ok: false, error: DAMAGED }; }
}

/** The text of a File the player picked, size first, so a huge one is never read. */
export async function readSaveFile(file) {
  if (!file) return { ok: false, error: 'no file was picked' };
  if (file.size > LIMIT.bytes) return { ok: false, error: 'the file is far larger than any saved game' };
  let text; try { text = await file.text(); } catch (e) { return { ok: false, error: 'the browser could not read it' }; }
  return readSaveText(text);
}
