// Tidewright skills that grow with practice (Phase 6, agent char): sailing, fishing, diving, cooking and spotting.
//
// Each skill starts at 50% and reaches 100% after six hours of doing that thing (docs/PROGRESSION.md: "a new player's
// skill 50% at the start, full after 6 hours"). Time counts where the skill is used (under sail, under water); a few things
// count as a set amount of practice (a fish landed, a dish cooked, an animal seen). The effects are small and honest:
//   sailing   a finer trim hint: the hint notices a sail that is only a little off (the boat itself never changes:
//             speeds, forces and the helm are untouched, so the sailing trace stays identical)
//   fishing   a slightly wider strike window (fishing.js multiplies the bite's window by FX.strike)
//   diving    longer breath (state.stat('breathSeconds') times FX.breath)
//   cooking   faster cooking: the mark on the cooking bar starts further along (cooking.js starts it at FX.cookHead);
//             the gold band and the timing to hit it are the same
//   spotting  floating debris and fish frenzies are seen from further away (activities.js times its distances by FX.spot)
// Every number is in SKILL_TABLE. FX holds the effects in force now; its defaults are a new hand's, which change nothing,
// so code that reads FX behaves as before when this module is not running (node tests, the economy simulation).
//
// Pure part (node-safe): SKILL_TABLE, SKILLS, FX, emptySkills, cleanSkills, levelOf, progressOf, titleOf, practise, effectsOf.
// Game part: createSkills({ state, player, boat, menu, activities }) -> { update(dt), trimNote(), open(), close(), isOpen, data() }.
// Saved in state.g.skills (old saves have none: everyone starts at 50%).
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { UI_VARS, UI_BASE_CSS, UI_SCALE_CSS, scalePx } from './ui-style.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

// ═════════════════════════════ THE TABLE (every number the economy agent may tune) ═════════════════════════════
export const SKILL_TABLE = {
  start: 0.5,                   // a new hand's skill
  hours: 6,                     // hours of practice to reach full skill (the curve is a straight line in between)
  // practice in seconds that one thing counts for
  credit: { fish: 60, dish: 300, sighting: 90, debris: 120, frenzy: 120, swim: 0.25 },   // swim: share of surface swimming time that counts as diving
  sailMinSpeed: 0.8,            // m/s: the helm counts as sailing practice only under way
  // effects, from a new hand (p = 0) to full skill (p = 1)
  effect: {
    sailing: { trimQ: [0.85, 0.96], trimOff: [0.1, 0.035] },   // the finer hint shows below this trim quality and beyond this sheet error (rad)
    fishing: { strike: 0.15 },  // the strike window is up to 15% longer
    diving: { breath: 0.12 },   // up to 12% more breath
    cooking: { head: 0.18 },    // the cooking bar's mark starts up to 18% of the way along (the gold band starts at 62%)
    spotting: { range: 0.25 },  // debris and frenzies seen up to 25% further off
  },
};

// Titles and the Gullhaven line are from docs/drafts/phase6-boat-home-skills.md (fishing uses "Playing a fish"; spotting is
// not in the draft, its titles and line are written for it here).
export const SKILLS = [
  { id: 'sailing', name: 'Sailing', titles: ['New hand', 'Sheet hand', 'Sail hand', 'Helm hand', 'Sure skipper'], line: 'I\'d leave the helm with you while I went below.',
    how: 'Sail under way at the helm.', what: (p, E) => `The trim hint speaks up when the trim is below ${pct(lerp(E.trimQ[0], E.trimQ[1], p))}.` },
  { id: 'fishing', name: 'Fishing', titles: ['Rod hand', 'Line watcher', 'Steady rod', 'Patient fisher', 'Sure angler'], line: 'You let that fish spend its strength without spending much of yours.',
    how: 'Land fish, or measure and release them.', what: (p, E) => `The time to strike after a bite is ${pct(1 + E.strike * p)} of a new hand's.` },
  { id: 'diving', name: 'Diving', titles: ['Shore swimmer', 'Reef swimmer', 'Shallow diver', 'Wreck diver', 'Seasoned diver'], line: 'You come up with breath to spare. That\'s good diving.',
    how: 'Spend time under water (swimming at the surface counts a little).', what: (p, E) => `Your breath lasts ${pct(1 + E.breath * p)} of a new hand's.` },
  { id: 'cooking', name: 'Cooking', titles: ['Galley helper', 'Pan hand', 'Watch cook', 'Galley cook', 'Ship\'s cook'], line: 'The stew was ready when we tied up. I\'ll remember that.',
    how: 'Cook dishes at a grill, a stove or a campfire.', what: (p, E) => (p > 0.005 ? `A dish reaches the gold band ${Math.round(E.head * p * 3.6 * 10) / 10} s sooner.` : 'A dish takes its full time to reach the gold band.') },
  { id: 'spotting', name: 'Spotting', titles: ['Deck watcher', 'Sharp eye', 'Lookout', 'Masthead hand', 'Keen eye'], line: 'You saw those birds working before I did.',
    how: 'See animals for your journal, floating debris and frenzies.', what: (p, E) => `You see floating debris and frenzies from ${pct(1 + E.range * p)} of a new hand's distance.` },
];
export const SKILL_BY = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

// The effects in force now (a new hand's until createSkills runs).
export const FX = { strike: 1, breath: 1, cookHead: 0, spot: 1, trimQ: 0.85, trimOff: 0.1 };

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const pct = (x) => `${Math.round(x * 100)}%`;
const FULL = () => SKILL_TABLE.hours * 3600;

export function emptySkills() { const p = {}; for (const s of SKILLS) p[s.id] = 0; return { v: 1, p }; }
export function cleanSkills(raw) {
  const r = emptySkills();
  if (raw && typeof raw === 'object' && raw.p && typeof raw.p === 'object') for (const s of SKILLS) { const v = +raw.p[s.id]; if (Number.isFinite(v)) r.p[s.id] = clamp(v, 0, FULL()); }
  return r;
}
/** 0..1: how far along the curve (0 a new hand, 1 full skill). */
export function progressOf(rec, id) { return clamp((rec && rec.p ? +rec.p[id] || 0 : 0) / FULL(), 0, 1); }
/** The skill, SKILL_TABLE.start .. 1. */
export function levelOf(rec, id) { const s0 = SKILL_TABLE.start; return s0 + (1 - s0) * progressOf(rec, id); }
/** Title index 0..4 and its name. */
export function titleOf(id, level) {
  const s0 = SKILL_TABLE.start, i = clamp(Math.floor((level - s0) / ((1 - s0) / 5) + 1e-9), 0, 4);
  return { i, name: SKILL_BY[id].titles[i] };
}
/** Add practice (seconds). Returns { level, title, up } with up = the new title's name when it changed, else ''. */
export function practise(rec, id, secs) {
  if (!SKILL_BY[id] || !(secs > 0) || !Number.isFinite(secs) || !rec || !rec.p) return { level: levelOf(rec, id), title: '', up: '' };
  const before = titleOf(id, levelOf(rec, id));
  rec.p[id] = clamp((+rec.p[id] || 0) + secs, 0, FULL());
  const lv = levelOf(rec, id), after = titleOf(id, lv);
  return { level: lv, title: after.name, up: after.i > before.i ? after.name : '' };
}
/** The effects for a record (the shape of FX). */
export function effectsOf(rec, out = {}) {
  const E = SKILL_TABLE.effect, p = (id) => progressOf(rec, id);
  out.strike = 1 + E.fishing.strike * p('fishing');
  out.breath = 1 + E.diving.breath * p('diving');
  out.cookHead = E.cooking.head * p('cooking');
  out.spot = 1 + E.spotting.range * p('spotting');
  out.trimQ = lerp(E.sailing.trimQ[0], E.sailing.trimQ[1], p('sailing'));
  out.trimOff = lerp(E.sailing.trimOff[0], E.sailing.trimOff[1], p('sailing'));
  return out;
}
/** The finer trim hint for a boat state, or '' (pure: quality 0..1, sheet and ideal in rad, the boat's own hint). */
export function trimNoteFor(fx, sailing, quality, sheet, ideal, ownHint) {
  if (!sailing || ownHint || !(quality < fx.trimQ)) return '';
  const off = sheet - ideal;
  if (Math.abs(off) < fx.trimOff) return '';
  return off > 0 ? 'Haul in a touch' : 'Ease out a touch';
}

// ═════════════════════════════ the game part ═════════════════════════════
export function createSkills({ state, player, boat, menu = null, activities = null } = {}) {
  const S = () => { if (!state.g.skills || !state.g.skills.p) state.g.skills = emptySkills(); return state.g.skills; };
  const sync = () => effectsOf(S(), FX);
  state.on('load', () => { state.g.skills = cleanSkills(state.g.skills); sync(); });
  state.g.skills = cleanSkills(state.g.skills); sync();

  // breath: a wrapper on state.stat, as cooking.js and modes.js do
  const stat0 = state.stat;
  state.stat = (name) => { const v = stat0(name); return name === 'breathSeconds' ? v * FX.breath : v; };

  const say = (t) => { if (player && player.say) player.say(t, player._t ?? 0); else state.emit('message', t); };
  function add(id, secs) {
    const r = practise(S(), id, secs);
    if (r.up) { sync(); say(`${SKILL_BY[id].name}: you are now a ${r.up.toLowerCase()}.`); state.emit('skill', id, r.level); }
    return r;
  }
  const C = SKILL_TABLE.credit;
  state.on('catch', (item) => { if (item && (item.method === 'rod' || item.method === 'net')) add('fishing', C.fish); });
  state.on('released', (e) => { if (e && (e.method === 'rod' || e.method === 'net' || !e.method)) add('fishing', C.fish); });
  state.on('cooked', () => add('cooking', C.dish));
  state.on('sighting', () => add('spotting', C.sighting));
  let actT = 0, seenDebris = -1, seenFrenzy = -1;

  let syncT = 0;
  function update(dt) {
    if (state.paused || !(dt > 0)) return;
    dt = Math.min(dt, 0.25);
    const m = player.mode;
    if (m === 'helm' && boat && !boat.anchored && Math.abs(boat.speed) > SKILL_TABLE.sailMinSpeed) add('sailing', dt);
    else if (m === 'dive') add('diving', dt);
    else if (m === 'swim') add('diving', dt * C.swim);
    if ((actT -= dt) <= 0 && activities && activities.status) {   // debris and frenzies seen (activities.js counts them)
      actT = 5; const st = activities.status().stats;
      if (seenDebris >= 0 && st.debris > seenDebris) add('spotting', C.debris * (st.debris - seenDebris));
      if (seenFrenzy >= 0 && st.frenzies > seenFrenzy) add('spotting', C.frenzy * (st.frenzies - seenFrenzy));
      seenDebris = st.debris | 0; seenFrenzy = st.frenzies | 0;
    }
    if ((syncT -= dt) <= 0) { syncT = 1; sync(); }
  }
  state.on('load', () => { seenDebris = seenFrenzy = -1; });
  const trimNote = () => trimNoteFor(FX, player.mode === 'helm' && boat && !boat.anchored && boat.hoist > 0.5, boat.trimQuality, boat.sheet, boat.idealSheet, boat.sailHint);

  // ---- the skills page (pause menu: Skills) ----
  let root = null, isOpen = false, wasPaused = false;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function html() {
    const R = S(), E = SKILL_TABLE.effect;
    const rows = SKILLS.map((s) => {
      const p = progressOf(R, s.id), lv = levelOf(R, s.id), t = titleOf(s.id, lv), hrs = (R.p[s.id] || 0) / 3600;
      return `<div class="tws-row" data-skill="${s.id}"><div class="tws-top"><b>${esc(s.name)}</b><span>${esc(t.name)}</span><em>${Math.round(lv * 100)}%</em></div>
        <div class="tws-bar"><i style="width:${(lv * 100).toFixed(1)}%"></i></div>
        <p>${esc(s.what(p, E[s.id]))} ${esc(s.how)} ${p >= 1 ? `At Gullhaven they say: "${esc(s.line)}"` : `About ${hrs < 0.95 ? Math.round(hrs * 60) + ' minutes' : (Math.round(hrs * 10) / 10) + ' hours'} of practice so far; full skill after ${SKILL_TABLE.hours}.`}</p></div>`;
    }).join('');
    return `<div class="tws-panel" role="dialog" aria-label="Skills"><header><h2>Skills</h2><button class="ui-btn" data-act="close">Close</button></header>
      <p class="tws-q">Skills grow as you use them, from 50% for a new hand to 100% after about ${SKILL_TABLE.hours} hours of practice each. The boat sails the same for everyone; skill shows in the hints, the breath and the hands.</p>
      <div class="tws-list">${rows}</div><p class="tws-q">Clothes are kept in the sea chest by the hut on Driftwood Key, and sold at the Gullhaven clothes stalls.</p></div>`;
  }
  function open() {
    if (isOpen || typeof document === 'undefined') return false;
    css();
    root = document.createElement('div'); root.className = 'tws'; root.innerHTML = html();
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if ((b && b.dataset.act === 'close') || e.target === root) close(); });
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'keydown']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' ? true : undefined });
    isOpen = true; wasPaused = state.paused; pauseHold(state, 'skills', () => isOpen); document.body.appendChild(root);
    return true;
  }
  function close() { if (!isOpen) return; isOpen = false; if (root) root.remove(); root = null; pauseRelease(state, 'skills'); if (menu && menu.open && wasPaused && !menu.isOpen) menu.open(); }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (!isOpen) return; if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); } e.stopImmediatePropagation(); }, true);
  const entry = { label: 'Skills', get sub() { const R = S(); return SKILLS.map((s) => `${s.name} ${Math.round(levelOf(R, s.id) * 100)}%`).join(', '); }, show: (v) => v === 'pause',
    run: () => { if (menu.close) menu.close(); open(); } };
  if (menu && Array.isArray(menu.extras)) { menu.extras.push(entry); if (menu.refresh) menu.refresh(); }

  return { update, trimNote, open, close, get isOpen() { return isOpen; }, data: S, add, fx: FX, refresh: sync };
}

function css() {
  if (document.getElementById('tws-css')) return;
  const s = document.createElement('style'); s.id = 'tws-css';
  s.textContent = UI_SCALE_CSS + scalePx(`
.tws { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(4,16,26,0.55); ${UI_VARS}
  font: 400 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--ui-ink); }
.tws-panel { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 32px); display: flex; flex-direction: column; background: var(--ui-panel-menu);
  border-radius: var(--ui-radius); padding: 14px 16px; box-shadow: 0 10px 40px rgba(0,0,0,0.4); }
.tws-panel header { display: flex; align-items: center; justify-content: space-between; }
.tws-panel h2 { margin: 0; font-size: 18px; font-weight: 600; }
.tws-q { color: var(--ui-quiet); margin: 6px 0 10px; }
.tws-list { overflow: auto; flex: 1; min-height: 0; display: grid; gap: 8px; }
.tws-row { background: var(--ui-fill); border-radius: var(--ui-radius-s); padding: 8px 10px; }
.tws-top { display: flex; gap: 10px; align-items: baseline; }
.tws-top span { color: var(--ui-accent); flex: 1; }
.tws-top em { font-style: normal; color: var(--ui-quiet); }
.tws-bar { height: 6px; border-radius: 3px; background: rgba(255,255,255,0.1); margin: 5px 0 4px; overflow: hidden; }
.tws-bar i { display: block; height: 100%; background: var(--ui-accent); }
.tws-row p { margin: 0; color: var(--ui-quiet); font-size: 12.5px; }
`) + UI_BASE_CSS('.tws');
  document.head.appendChild(s);
}
