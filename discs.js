// Tidewright music discs: ten original pieces to find around the world and play from the journal (docs/ROADMAP.md, Phase 5 audio).
//
//   import { createDiscs } from './discs.js';
//   const discs = createDiscs({ scene, world, state, player, journal, wrecks, ruins, town, solidAt });
//   discs.update(dt)                 once per frame, also while paused (cheap: placement checks run twice a second)
//   discs.has(id) / discs.give(id)   is it in the collection / put it there (saves, shows the journal toast)
//   discs.play(id, { loop }) / discs.stop() / discs.setLoop(b) / discs.playing   the player (also what the Discs page calls)
//   discs.sites()                    where each disc lies right now (tests and screenshots)
//
// THE PIECES. A disc is not a recording. It is a recipe for the generative engine of music.js: a fixed seed (so the same notes
// every time), one of the engine's moods, a fixed tempo and a length in four-bar phrases. Nothing is sampled or borrowed.
// Playing one makes a fresh engine with that seed, so a disc always starts from its first bar; the place and weather music is
// held (music.hold) until the disc ends or is stopped, then comes back. With Loop on the disc starts again when it ends.
// Music on/off, the music volume and the master mute of the settings panel all apply: with music off nothing plays.
//
// IN THE WORLD. Eight discs lie about as a record on its sleeve, picked up with E: on a crate on the home dock, on a terrace
// table of the Gull and Anchor, in two wrecks, in two ruins and on the seabed in two places. Each is put down on a surface
// that is really there (a table top, a floor, the sand), never in mid-water: in the wrecks and ruins it is lowered onto
// the collider of the furniture next to a known pickup. Two more are given by the harbour office for jobs done.
// Found discs are kept in state.g.discs ({ id: day found }); a save without it loads as an empty collection.
// In co-op every player finds their own: nothing here is sent over the net.
import * as THREE from 'three';
import * as P from './poi-props.js';
import { groundFrame } from './town-kit.js';   // the terrace table stands on the slope as this puts it
import { audio } from './audio.js';
import { music, createMusicEngine } from './music.js';
import { ISLANDS } from './atlas.js';
import { REGION } from './region.js';   // Phase 12 (2.5): a region package's `discs` are placed while it is the current region
import { DISCS as CORAL_DISCS } from './regions/coral/discs.js';   // Phase 12 (2.5): data only
import { DISCS as NORTH_DISCS } from './regions/north/discs.js';   // Phase 13 (2.6): data only
import { homeLayer, atHome } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));

/**
 * The ten discs. mood: the engine mood it is played in; bpm: its tempo; phrases: its length in four-bar phrases;
 * col, ink: sleeve and label colours; where: where it was found (after "Found on day N, "); hint: shown before it is found.
 * site: where it lies. dock: the crate on the home dock. tavern: a terrace table. wreck / ruin: beside the pickup `pick`
 * (offset `off`, metres, in the wreck's own frame or the world's). seabed: near (x, z) at `depth` metres. jobs: given after that many jobs.
 */
export const DISCS = [
  { id: 'driftwood', name: 'Driftwood morning', mood: 'day', bpm: 80, seed: 4107, phrases: 12, col: '#e2a84e', ink: '#fff3d6',
    where: 'on a crate on the dock at Driftwood Key', hint: 'Someone left one on a crate on the dock at Driftwood Key.', site: { kind: 'dock' } },
  { id: 'harbour', name: 'Lantern harbour', mood: 'town', bpm: 100, seed: 2218, phrases: 15, col: '#c9583e', ink: '#ffe2b0',
    where: 'on a terrace table of the Gull and Anchor in Gullhaven', hint: 'The Gull and Anchor in Gullhaven has one lying on a table outside.', site: { kind: 'tavern' } },
  { id: 'patrol', name: 'Night patrol', mood: 'night', bpm: 54, seed: 7331, phrases: 8, col: '#3d5a7c', ink: '#dbe9f6',
    where: 'on the navigator\'s locker in the sunken seaplane', hint: 'The navigator of the seaplane that sank west of Driftwood Key kept one by his table.',
    site: { kind: 'wreck', type: 'plane', pick: 'pg-pln-2', off: [[-1.45, 0.5, 0.2], [-1.45, 0.5, 0.0], [-1.4, 0.5, 0.35]] } },
  { id: 'cabin', name: 'The master\'s cabin', mood: 'storm', bpm: 60, seed: 5096, phrases: 9, col: '#5b4a6e', ink: '#e7dcf2',
    where: 'on the desk in the galleon\'s great cabin', hint: 'The master of the galleon in the wreck field kept one on his desk.',
    site: { kind: 'wreck', type: 'galleon', pick: 'pg-gal-2', off: [[0.42, 0.4, 0.12], [0.36, 0.4, 0.3], [0.3, 0.4, -0.3], [0, 0.4, 0.42]] } },
  { id: 'seren', name: 'Bells of Seren', mood: 'under', bpm: 46, seed: 8642, phrases: 7, col: '#3f8f8a', ink: '#d9f5ee',
    where: 'on a house floor in Seren, the sunken town', hint: 'Somewhere in the houses of a drowned town, beside a clay lamp.',
    site: { kind: 'ruin', site: 'seren', pick: 'ru-l-lamp', ring: 0.55, up: 0.4, patch: true } },
  { id: 'starring', name: 'Star Ring nocturne', mood: 'night', bpm: 62, seed: 1953, phrases: 9, col: '#2f3f66', ink: '#f2e6b8',
    where: 'on the altar of the Star Ring', hint: 'On the altar stone inside a ring of standing stones on a drowned hill.',
    site: { kind: 'ruin', site: 'ring', pick: 'f13', ring: 0.6, up: 0.35 } },
  { id: 'stillwater', name: 'Stillwater green', mood: 'under', bpm: 52, seed: 6120, phrases: 8, col: '#5f8f3e', ink: '#eef6d2',
    where: 'on the seabed of the kelp forest off Stillwater Rock', hint: 'A rare find for divers: one lies on the sand in the kelp forest, east of Stillwater Rock.',
    site: { kind: 'seabed', island: 'kelprock', bearing: 1.45, dist: 330, depth: [-17, -9] } },
  { id: 'palmring', name: 'Palm Ring breeze', mood: 'day', bpm: 90, seed: 3384, phrases: 14, col: '#3fa7c4', ink: '#fdf6e0',
    where: 'on the sand of the outer reef north of Palm Ring', hint: 'A rare find for divers: one lies on the sand of the outer reef, north of Palm Ring.',
    site: { kind: 'seabed', island: 'atoll', bearing: Math.PI, dist: 470, depth: [-15, -7] } },
  { id: 'reel', name: 'Quayside reel', mood: 'town', bpm: 110, seed: 9475, phrases: 16, col: '#d98a2b', ink: '#fff0cc',
    where: 'from the harbour office, for your first job', hint: 'The harbour office gives one to anyone who finishes a job from the board.', site: { kind: 'jobs', jobs: 1 } },
  { id: 'glass', name: 'Glass falling', mood: 'storm', bpm: 68, seed: 2760, phrases: 10, col: '#6c7684', ink: '#e6edf4',
    where: 'from the harbour office, for five jobs done', hint: 'The harbour office keeps one back for a hand who has done five jobs.', site: { kind: 'jobs', jobs: 5 } },
];
/**
 * Phase 12 (2.5): the discs of the content regions, by package id (regions/<id>/discs.js, the package's `discs`). The ten above stay the home
 * sea's; a region's are placed only while that region is current (REGION.pkg.discs), but once found they are in the collection and play
 * anywhere. Each has the same fields as a home disc, and site: { kind: 'spot', at: 'village' | 'wreck' | 'wall', x, z, depth?, land? }
 * (region-local metres, which are world metres once the loader has shifted the origin to the package's `at`).
 */
export const REGION_DISCS = { coral: CORAL_DISCS || [], north: NORTH_DISCS || [] };
export const MOOD_TEXT = { day: 'A warm guitar piece', town: 'A lively ukulele piece', night: 'A slow, sparse night piece', storm: 'A low, brooding piece', under: 'A muted, airy piece' };
const stepOf = (d) => 30 / d.bpm;                        // seconds per eighth note
/** A disc's length in seconds (the notes; the last ones ring a few seconds longer). */
export const discSeconds = (d) => d.phrases * 32 * stepOf(d);
const mmss = (s) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/**
 * Start a disc on ctx (an AudioContext, or an OfflineAudioContext for the tests and the WAV renders), playing into `out`, from time `at`.
 * Returns { eng, t0, end, tick(now) }: call tick often; it schedules notes up to the disc's last bar and no further.
 * The level is the caller's (run.eng.setLevel), so the game and the offline renders use the very same notes.
 */
export function startDisc(ctx, out, d, at = 0, opts = {}) {
  const eng = createMusicEngine(ctx, out, { seed: d.seed, bpm: d.bpm, record: !!opts.record });
  eng.setMood(d.mood, at, true); eng.setActive(true, at);
  const t0 = at + 0.05, end = t0 + discSeconds(d), last = end - 0.6 - stepOf(d) / 2;   // the engine schedules 0.6 s ahead: stop it half a step short of the end
  return { eng, t0, end, tick(now) { eng.tick(Math.min(now, last)); } };
}

/**
 * The disc player: one disc at a time through the shared audio bus, at the music volume. No drawing, no game state.
 * opts: { discs, lead (s of quiet while the sea music fades), tail (s for the last notes to ring), onChange() }.
 */
export function createDiscPlayer({ discs = DISCS, lead = 0.6, tail = 3.5, onChange = null } = {}) {
  let cur = null, timer = 0, plays = 0;
  const level = () => (music.enabled && !audio.muted ? music.volume * music.volume : 0);
  const blocked = () => (!music.enabled ? 'Music is off. Turn it on in the settings (the gear button) to play a disc.'
    : audio.muted ? (audio.forced ? 'Sound is muted by mute=1 in the address, so discs cannot play.' : 'Sound is muted. Unmute it in the settings (the gear button) to play a disc.')
      : level() <= 0.0005 ? 'The music volume is at zero. Turn it up in the settings (the gear button) to play a disc.' : '');
  const changed = () => { if (onChange) { try { onChange(); } catch (e) { console.error(e); } } };
  function drop(c) {   // fade it out, then free its engine
    try { c.run.eng.setLevel(0, audio.ctx.currentTime); } catch (e) { /* context gone */ }
    setTimeout(() => { try { c.run.eng.dispose(); c.out.disconnect(); } catch (e) { /* already gone */ } }, 1500);
  }
  function begin(d, loop) {
    const ctx = audio.ctx, now = ctx.currentTime, out = ctx.createGain(); out.connect(audio.out);
    const run = startDisc(ctx, out, d, now + lead);
    run.eng.setLevel(level(), now, true);
    cur = { d, run, out, loop: !!loop }; plays++;
  }
  function halt() { if (timer) { clearInterval(timer); timer = 0; } }
  function stop() {
    if (!cur) return false;
    const c = cur; cur = null; halt(); drop(c); music.hold(false); changed();
    return true;
  }
  function tick() {
    if (!cur) return;
    if (level() <= 0.0005) { stop(); return; }
    const now = audio.ctx.currentTime;
    cur.run.tick(now);
    if (now < cur.run.end + tail) return;
    if (cur.loop) { const c = cur; drop(c); try { begin(c.d, true); } catch (e) { cur = null; halt(); music.hold(false); } changed(); }   // the same piece again, from its first bar
    else stop();
  }
  function onSettings() {
    if (!cur) return;
    if (level() <= 0.0005) stop(); else { try { cur.run.eng.setLevel(level(), audio.ctx.currentTime); } catch (e) { /* context gone */ } }
  }
  music.subscribe(onSettings); audio.subscribe(onSettings);
  return {
    discs, blocked, tick,
    /** Play a disc from its first bar. -> { ok: true } or { ok: false, reason } (music off, muted, volume zero, no sound in this browser). */
    play(id, { loop = false } = {}) {
      const d = discs.find((q) => q.id === id); if (!d) return { ok: false, reason: 'There is no such disc.' };
      const why = blocked(); if (why) return { ok: false, reason: why };
      const ctx = audio.ensure(); if (!ctx) return { ok: false, reason: 'This browser cannot play sound.' };
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (cur) { const c = cur; cur = null; drop(c); }
      try { begin(d, loop); } catch (e) { cur = null; halt(); music.hold(false); changed(); return { ok: false, reason: 'The disc could not be played: ' + e.message }; }
      music.hold(true);
      if (!timer) timer = setInterval(tick, 100);   // its own clock: the disc keeps playing while a menu has the game paused
      changed();
      return { ok: true };
    },
    stop,
    setLoop(b) { if (!cur || cur.loop === !!b) return; cur.loop = !!b; changed(); },
    /** null, or { id, loop, pos, len } (seconds). */
    get playing() { if (!cur) return null; const len = cur.run.end - cur.run.t0; return { id: cur.d.id, loop: cur.loop, pos: clamp(audio.ctx.currentTime - cur.run.t0, 0, len), len }; },
    get engine() { return cur ? cur.run.eng : null; },
    get plays() { return plays; },
  };
}

// chain in front of whatever answers E and sets the prompt already (the same wrapping as critters.js hookInteract)
function hookInteract(player, { interact, near }) {
  for (const [key, mine] of [['onInteract', interact], ['onNear', near]]) {
    const prev = Object.getOwnPropertyDescriptor(player, key);
    let other = prev && !prev.get ? prev.value : null;
    const inner = () => (prev && prev.get ? prev.get() : other);
    const home = homeLayer(key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); }, inner);
    // Phase 12 (2.5): away from home the home layer steps aside as before, but a region disc in reach (only those have a mesh away) is still ours
    const fn = key === 'onInteract' ? (t) => (!atHome() && mine(t)) || home(t) : () => { home(); if (!atHome()) mine(); };
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }
}

let ROUND = null;
const roundG = () => (ROUND || (ROUND = new THREE.CylinderGeometry(0.5, 0.5, 1, 22)));
/** The model, about its resting point: a record lying half out of its square sleeve (0.3 m, the size of a real one). */
function discBatch(d) {
  const b = new P.Batch(), S = 0.3;
  b.add(P.boxG(), 0, 0.011, 0, { sx: S, sy: 0.022, sz: S, color: d.col, jitter: 0.05 });                           // the sleeve
  b.add(P.boxG(), -0.045, 0.0245, 0.085, { sx: S * 0.56, sy: 0.006, sz: 0.045, color: d.ink, jitter: 0 });          // the title band
  b.add(P.boxG(), -0.045, 0.0245, -0.03, { sx: S * 0.56, sy: 0.006, sz: 0.012, color: d.ink, jitter: 0 });          // a thin rule
  b.add(roundG(), 0.105, 0.03, 0, { sx: 0.275, sy: 0.012, sz: 0.275, color: '#18181e', jitter: 0.04 });             // the record
  b.add(roundG(), 0.105, 0.0375, 0, { sx: 0.1, sy: 0.006, sz: 0.1, color: d.ink, jitter: 0 });                      // its label
  b.add(roundG(), 0.105, 0.0415, 0, { sx: 0.016, sy: 0.003, sz: 0.016, color: '#18181e', jitter: 0 });              // the spindle hole
  return b;
}

const CSS = `.twd-intro{margin:0 0 .7em;color:var(--ui-quiet,#a9cbe0)}.twd-warn{margin:0 0 .7em;padding:.5em .7em;border-radius:var(--ui-radius-s,7px);background:rgba(255,180,160,.12);color:var(--ui-warn,#ffb4a0)}
.twd-list{list-style:none;margin:0;padding:0;display:grid;gap:.5em}
.twd-row{display:flex;flex-wrap:wrap;align-items:center;gap:.6em .8em;background:rgba(255,255,255,.05);border-radius:var(--ui-radius-s,7px);padding:.6em .7em;min-width:0}
.twd-row.on{box-shadow:inset 0 0 0 1px var(--ui-on-line,rgba(255,210,122,.5));background:var(--ui-on,rgba(255,210,122,.22))}
.twd-art{flex:none;position:relative;width:2.6em;height:2.6em;border-radius:3px;background:var(--c);box-shadow:inset 0 0 0 1px rgba(0,0,0,.25);margin-right:1.1em}
.twd-art::after{content:'';position:absolute;left:38%;top:4%;width:92%;height:92%;border-radius:50%;background:radial-gradient(circle,#18181e 0 6%,var(--k) 7% 26%,#18181e 27% 100%);z-index:-1}
.twd-row{isolation:isolate}
.twd-art::before{content:'';position:absolute;left:14%;right:30%;bottom:16%;height:14%;background:var(--k);opacity:.9}
.twd-row.unk .twd-art{background:rgba(255,255,255,.08);box-shadow:inset 0 0 0 1px rgba(169,203,224,.25)}.twd-row.unk .twd-art::after,.twd-row.unk .twd-art::before{display:none}
.twd-txt{flex:1 1 12em;min-width:0;display:flex;flex-direction:column;gap:.1em}.twd-txt b{font-weight:600;color:var(--ui-ink,#eaf7ff)}.twd-txt span{color:var(--ui-quiet,#a9cbe0);font-size:.9em}
.twd-row.unk .twd-txt b{color:var(--ui-quiet,#a9cbe0);font-weight:500}.twd-txt .twd-now{color:var(--ui-accent,#ffd27a);font-variant-numeric:tabular-nums}
.twd-btns{display:flex;gap:.4em;flex:none}
.twd-btns button{appearance:none;border:0;border-radius:var(--ui-radius-s,7px);padding:.45em 1em;min-height:2.4em;min-width:4.6em;background:var(--ui-fill,rgba(255,255,255,.07));color:var(--ui-ink,#eaf7ff);font:inherit;cursor:pointer}
.twd-btns button:hover{background:var(--ui-fill-hover,rgba(255,255,255,.15))}.twd-btns button[aria-pressed="true"]{background:var(--ui-on,rgba(255,210,122,.22));box-shadow:inset 0 0 0 1px var(--ui-on-line,rgba(255,210,122,.5))}
.twd-btns button.go{background:var(--ui-accent,#ffd27a);color:#2a1c00;font-weight:600}
@media (max-width:520px){.twd-btns{flex:1 1 100%}.twd-btns button{flex:1}}`;

export function createDiscs({ scene, world, state, player = null, journal = null, wrecks = null, ruins = null, town = null, solidAt = null, discs = DISCS } = {}) {
  const root = new THREE.Group(); root.name = 'discs'; scene.add(root);
  // Phase 12 (2.5): the region discs. They hang in their own group (root is hidden away from home with the rest of this module).
  const aroot = new THREE.Group(); aroot.name = 'discs-region';
  aroot.userData.twAddedBy = 'discs.js (region)';   // Phase 13 (2.6): not a home-bound file, so home-hide.js leaves it drawn away from home
  scene.add(aroot);
  const extra = discs === DISCS ? Object.values(REGION_DISCS).flat() : [];
  const every = [...discs, ...extra];
  const inRegion = (d) => !!(REGION.pkg && Array.isArray(REGION.pkg.discs) && REGION.pkg.discs.some((q) => q.id === d.id));
  const G = (x, z) => { const g = world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
  const fmap = () => { const g = state.g; if (!g.discs || typeof g.discs !== 'object' || Array.isArray(g.discs)) g.discs = {}; return g.discs; };
  const has = (id) => !!fmap()[id];
  const findFns = [];
  let note = '', pageDirty = false;
  const deck = createDiscPlayer({ discs: every, onChange: () => { pageDirty = true; } });
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const focus = () => (player ? player.position : _p.set(0, 0, 0));
  const within = (x, z, r) => { const f = focus(); return Math.abs(f.x - x) < r && Math.abs(f.z - z) < r; };

  // ---------- where each disc lies ----------
  // A resolver returns null (nothing to stand it on right now: the wreck is not built, the town is far) or a placement
  // { key, frame: Matrix4|null, x, y, z (in that frame), ry, tilt, quat?, light 0..1, how }.
  /** Lower a point onto what is below it. sdf(x, y, z): distance to the solids; floor: a height it cannot pass (or -Infinity). -> y, or null when nothing is within `drop` m. */
  function settle(sdf, x, y0, z, drop, floor = -Infinity) {
    if (sdf && sdf(x, y0, z) < 0.05) return null;                      // the start is inside something
    for (let y = y0; y >= y0 - drop; y -= 0.01) { if (y <= floor) return floor; if (sdf && sdf(x, y, z) < 0.012) return y - 0.012 + 0.002; }
    return null;
  }
  const seabedCache = new Map(), ruinCache = new Map(); let lastRuinMs = 0;
  const _rc = new THREE.Raycaster(), _ro = new THREE.Vector3(), DOWN = new THREE.Vector3(0, -1, 0), PATCH_MAT = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  /** The highest drawn surface of `grp` under (x, z), looking from half a metre above y down to half a metre below it (-Infinity: none). */
  /** One throwaway mesh of the drawn triangles of grp (less `skip`) that reach within r of (x, z), in world space, for drawnTop. */
  function nearPatch(grp, skip, x, z, r) {
    grp.updateWorldMatrix(true, true);
    const out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    grp.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || (skip && skip.has(o)) || !o.geometry || !o.geometry.attributes.position) return;
      const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count, M = o.matrixWorld;
      for (let i = 0; i < n; i += 3) {
        const i0 = I ? I.getX(i) : i, i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2;
        a.fromBufferAttribute(P, i0).applyMatrix4(M); b.fromBufferAttribute(P, i1).applyMatrix4(M); c.fromBufferAttribute(P, i2).applyMatrix4(M);
        if (Math.max(a.x, b.x, c.x) < x - r || Math.min(a.x, b.x, c.x) > x + r || Math.max(a.z, b.z, c.z) < z - r || Math.min(a.z, b.z, c.z) > z + r) continue;
        out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    return new THREE.Mesh(g, PATCH_MAT);
  }
  function drawnTop(grp, x, y, z, skip = null) {
    _rc.set(_ro.set(x, y + 0.5, z), DOWN); _rc.near = 0; _rc.far = 1;
    for (const h of _rc.intersectObject(grp, true)) if (h.object.isMesh && !(skip && skip.has(h.object))) return h.point.y;
    return -Infinity;
  }
  const resolvers = {
    dock() {   // world.js addDock: the larger crate, 0.7 x 0.5 x 0.6 m, centred 0.3 m above the 1.15 m deck line and turned 0.08 rad
      const D = world.dock; if (!D || !Number.isFinite(D.x) || !Number.isFinite(D.zroot)) return null;
      const x = D.x - 0.72, z = D.zroot - 3; if (!within(x, z, 220)) return null;
      return { key: 'dock', frame: null, x, y: 1.15 + 0.3 + 0.25, z, ry: 0.08 + 0.35, tilt: 0, light: 1, how: 'the top of the dock crate' };
    },
    tavern() {   // town.js: the first terrace table (1.3 x 0.9 m, its top 0.795 m above its frame), beside the candle jar
      const L = town && town.built ? town.layout : null, f = L && L.B && L.B.tavern; if (!f || !f.front) return null;
      if (!L.tavernTables || !L.tavernTables.length) return null; const { x: tx, z: tz } = L.tavernTables[0];   // (where town.js has set it: the terrace has been moved about, and once the record stayed behind in the air)
      // the table stands as Kit.onGround(Kt, tx, tz, f.ry, 0.9, 0.7) puts it: sunk and tilted to the slope. Put the disc in that frame.
      const g = groundFrame(G, tx, tz, 0.9), n = g.n.clone().lerp(UP, 0.3).normalize();
      const qn = new THREE.Quaternion().setFromUnitVectors(UP, n), qy = new THREE.Quaternion().setFromAxisAngle(UP, f.ry);
      const p = new THREE.Vector3(0.36, 0.795 + 0.012, 0).applyQuaternion(qy).applyQuaternion(qn).add(new THREE.Vector3(tx, g.y, tz));
      return { key: 'tavern', frame: null, x: p.x, y: p.y, z: p.z, ry: f.ry + 0.4, tilt: 0, normal: n, light: 1, how: 'the terrace table top' };
    },
    wreck(S) {   // on the furniture beside a pickup of that wreck, in the wreck's own (tilted) frame
      const s = wrecks && wrecks.sections ? wrecks.sections.find((q) => q.type === S.type && q.state === 'live') : null; if (!s || !s.sdf || !s.pickups) return null;
      const p = s.pickups.find((q) => q.id === S.pick); if (!p) return null;
      for (const [ox, oy, oz] of S.off) {
        const x = p.x + ox, z = p.z + oz, y = settle(s.sdf, x, p.y + oy, z, 0.7);
        if (y == null) continue;
        // all four corners of the sleeve need the same surface under them
        let flat = true; for (const [cx, cz] of [[0.13, 0.13], [-0.13, 0.13], [0.13, -0.13], [-0.13, -0.13]]) { const yy = settle(s.sdf, x + cx, y + 0.2, z + cz, 0.3); if (yy == null || Math.abs(yy - y) > 0.03) flat = false; }
        if (!flat) continue;
        const L = s.lightAt ? s.lightAt(x, y + 0.3, z) : 1;
        return { key: `wreck:${s.id}:${ox},${oz}`, frame: s.M, x, y, z, ry: 0.5, tilt: 0, light: Math.max(0.5, L), how: 'furniture collider beside ' + S.pick };
      }
      return null;
    },
    ruin(S) {   // on the stone or floor beside a pickup of that ruin (world frame)
      const r = ruins && ruins.defs ? ruins.defs.find((q) => q.d.id === S.site && q.state === 'live') : null; if (!r || !r.res || !r.res.pickups) return null;
      // A ruin is built from a fixed seed, so where its disc lies is worked out once a session (it casts rays) and kept.
      if (ruinCache.has(S.site)) return ruinCache.get(S.site);
      const p = r.res.pickups.find((q) => q.id === S.pick); if (!p) return null;
      const sdf = r.res.solids && r.res.solids.sdf ? r.res.solids.sdf : null, others = r.res.pickups, grp = r.res.group;
      const skip = new Set(r.pickMeshes ? r.pickMeshes.values() : []);   // the finds come and go; the disc rests on what stays
      // The colliders leave out the low things a diver swims over (sand drifts, rubble): the sleeve rests on the highest drawn
      // surface under its corners. A flat spot is taken first; else a gentle slope (a sand drift), the disc tilted to lie along it.
      const t0 = performance.now();
      // the first two spots are tried against the ruin itself; past those (or at once with site.patch: a find in a sand drift), against only
      // the triangles round the find (a whole ruin is tens of thousands)
      let near = null, tries = 0;
      if (grp) grp.updateWorldMatrix(true, true);
      const top = (x, y, z) => Math.max(G(x, z), !grp ? -Infinity : near ? drawnTop(near, x, y, z) : drawnTop(grp, x, y, z, skip));
      const H = 0.13, cands = [];
      for (const ring of [S.ring, S.ring + 0.35, S.ring + 0.8]) for (let k = 0; k < 12 && !(cands.length && cands[cands.length - 1].flat < 0.035); k++) {
        const a = 0.6 + k * (Math.PI * 2 / 12) * 5, x = p.x + Math.sin(a) * ring, z = p.z + Math.cos(a) * ring;   // walks round each ring in big steps
        if (others.some((o) => o !== p && Math.hypot(o.x - x, o.z - z) < 0.42 && Math.abs(o.y - p.y) < 0.8)) continue;   // not on or by another find
        const y0 = settle(sdf, x, p.y + S.up, z, S.up + 0.35, G(x, z));
        if (y0 == null) continue;
        if (grp && !near && (S.patch || ++tries > 2)) near = nearPatch(grp, skip, p.x, p.z, S.ring + 1.3);
        // the corners on the world axes (for the slope), then the record's far edge turned with the disc
        const c = [top(x + H, y0, z + H), top(x - H, y0, z + H), top(x + H, y0, z - H), top(x - H, y0, z - H)], y = top(x, y0, z);
        if (y > y0 + 0.3) continue;   // something drawn just over the spot
        const gx = (c[0] + c[2] - c[1] - c[3]) / (4 * H), gz = (c[0] + c[1] - c[2] - c[3]) / (4 * H), m = (c[0] + c[1] + c[2] + c[3]) / 4;
        const ex = x + 0.24 * Math.cos(a), ez = z - 0.24 * Math.sin(a), e = top(ex, y0, ez);
        const pts = [[H, H, c[0]], [-H, H, c[1]], [H, -H, c[2]], [-H, -H, c[3]], [0, 0, y], [ex - x, ez - z, e]];
        const flat = Math.max(...pts.map((q) => q[2])) - Math.min(...pts.map((q) => q[2]));
        const up = Math.max(...pts.map(([dx, dz, t]) => t - (m + gx * dx + gz * dz)));   // lift the plane so no point is above it
        const fit = Math.max(...pts.map(([dx, dz, t]) => m + up + gx * dx + gz * dz - t));   // the largest gap left under it
        cands.push({ k, ring, a, x, z, y, flat, gx, gz, m: m + up, fit, slope: Math.hypot(gx, gz) });
      }
      const flat = cands.find((q) => q.flat < 0.035);
      const tilted = flat ? null : cands.filter((q) => q.fit < 0.03 && q.slope < 0.3).sort((u, v) => u.fit + u.slope * 0.1 - v.fit - v.slope * 0.1)[0];
      const q = flat || tilted;
      let pl = null;
      if (q) {
        const L = r.res.lightAt ? r.res.lightAt(q.x, q.y + 0.3, q.z) : 1;
        pl = flat ? { key: `ruin:${S.site}:${q.ring}:${q.k}`, frame: null, x: q.x, y: q.y + 0.002, z: q.z, ry: q.a, tilt: 0, light: Math.max(0.5, L), how: 'flat stone or floor beside ' + S.pick }
          : { key: `ruin:${S.site}:${q.ring}:${q.k}`, frame: null, x: q.x, y: q.m + 0.002, z: q.z, ry: q.a, tilt: 0, normal: new THREE.Vector3(-q.gx, 1, -q.gz).normalize(), light: Math.max(0.5, L), how: 'a sand drift beside ' + S.pick + ' (tilted to it)' };
      }
      if (near) near.geometry.dispose();
      ruinCache.set(S.site, pl); lastRuinMs = performance.now() - t0;
      return pl;
    },
    seabed(S, d) {   // on the sand: a flat spot at a diver's depth near the named place, clear of coral and rock; it leans a little, one edge in the sand
      const I = S.at ? null : ISL[S.island]; if (!I && !S.at) return null;
      const cx = S.at ? S.at.x : I.x + Math.sin(S.bearing) * S.dist, cz = S.at ? S.at.z : I.z + Math.cos(S.bearing) * S.dist;   // S.at: a region's place, in world metres
      if (!within(cx, cz, 420)) return null;
      let C = seabedCache.get(d.id);
      if (!C) {   // candidate spots, best first (the ground is a pure function, so this is the same list every time)
        const list = [];
        for (let ring = 0; ring <= 8; ring++) for (let k = 0; k < (ring ? 10 : 1); k++) {
          const a = k / 10 * Math.PI * 2 + ring * 0.37, x = cx + Math.sin(a) * ring * (S.step || 14), z = cz + Math.cos(a) * ring * (S.step || 14), g = G(x, z);
          const slope = Math.hypot(G(x + 0.6, z) - G(x - 0.6, z), G(x, z + 0.6) - G(x, z - 0.6)) / 1.2;
          const off = g < S.depth[0] ? S.depth[0] - g : g > S.depth[1] ? g - S.depth[1] : 0;
          list.push({ x, z, g, score: off * 3 + slope * 20 + ring * (S.pull || 0.6) });
        }
        list.sort((a, b) => a.score - b.score);
        C = { list: list.slice(0, 10), pick: -1 }; seabedCache.set(d.id, C);
      }
      const f = focus();
      if (C.pick < 0 || (C.fixed !== true && solidAt)) {   // choose once the place has streamed in; fixed when the diver is close, so it never moves in view
        let pick = C.pick < 0 ? 0 : C.pick;
        if (solidAt) { pick = 0; while (pick < C.list.length - 1 && (solidAt(C.list[pick].x, C.list[pick].g + 0.12, C.list[pick].z) || solidAt(C.list[pick].x, C.list[pick].g + 0.45, C.list[pick].z))) pick++; }
        C.pick = pick;
        if (Math.hypot(f.x - C.list[pick].x, f.z - C.list[pick].z) < 45) C.fixed = true;
      }
      const c = C.list[C.pick], gx = (G(c.x + 0.4, c.z) - G(c.x - 0.4, c.z)) / 0.8, gz = (G(c.x, c.z + 0.4) - G(c.x, c.z - 0.4)) / 0.8;
      _n.set(-gx, 1, -gz).normalize();
      return { key: `seabed:${C.pick}`, frame: null, x: c.x, y: c.g + 0.012, z: c.z, ry: 0.9, tilt: 0.14, normal: _n.clone(), light: 1, how: 'the seabed (world.groundAt)' };
    },
    // Phase 12 (2.5): a region disc on the ground at a fixed place: the seabed resolver for a spot under water (S.depth), else on land
    // (a spot on the sand or the ground a few metres from the village), lying flat on what groundAt answers.
    spot(S, d) {   // S.pull: how strongly the seabed search keeps to the named place (a spot is a place, not an area)
      if (!inRegion(d)) return null;
      if (S.depth) return resolvers.seabed({ ...S, at: { x: S.x, z: S.z }, step: S.step || 4 }, d);
      if (!within(S.x, S.z, 420)) return null;
      const y = G(S.x, S.z); if (!(y > 0.05)) return null;   // not under water: the ground is not ready or the place is not land
      const gx = (G(S.x + 0.4, S.z) - G(S.x - 0.4, S.z)) / 0.8, gz = (G(S.x, S.z + 0.4) - G(S.x, S.z - 0.4)) / 0.8;
      // Phase 13 (2.6): S.lift (m) lays it flat on a paving that stands that far above the ground (the region draws the paving)
      if (S.lift) return { key: 'spot:' + d.id, frame: null, x: S.x, y: y + S.lift + 0.012, z: S.z, ry: S.ry || 0.6, tilt: 0, normal: _n.set(0, 1, 0).clone(), light: 1, how: 'the paving at ' + S.at };
      return { key: 'spot:' + d.id, frame: null, x: S.x, y: y + 0.012, z: S.z, ry: S.ry || 0.6, tilt: 0, normal: _n.set(-gx, 1, -gz).normalize().clone(), light: 1, how: 'the ground at ' + S.at };
    },
  };

  // ---------- the meshes ----------
  const recs = every.filter((d) => d.site && resolvers[d.site.kind]).map((d) => ({ d, region: extra.includes(d), key: '', mesh: null, glint: null, pos: new THREE.Vector3(), how: '' }));
  function clear(r) {
    const home = r.region ? aroot : root;
    if (r.mesh) { home.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh = null; }
    if (r.glint) { home.remove(r.glint); r.glint.geometry.dispose(); r.glint.material.dispose(); r.glint = null; }
    r.key = '';
  }
  function show(r, pl) {
    clear(r);
    const b = discBatch(r.d), L = new Float32Array(b.pos.length / 3).fill(0.12 + 0.88 * clamp(pl.light, 0, 1));
    const m = b.mesh(null, L); m.name = 'disc-' + r.d.id;
    _q.setFromEuler(_e.set(pl.tilt, pl.ry, 0, 'YXZ'));
    if (pl.normal) { _q2.setFromUnitVectors(UP, pl.normal); _q.premultiply(_q2); }
    m.matrix.compose(_p.set(pl.x, pl.y, pl.z), _q, _s); if (pl.frame) m.matrix.premultiply(pl.frame);
    m.matrixWorldNeedsUpdate = true; (r.region ? aroot : root).add(m);
    r.pos.set(0, 0.02, 0).applyMatrix4(m.matrix);
    const gl = P.glowPoints([r.pos.x, r.pos.y + 0.28, r.pos.z], '#ffe9a8', 0.26, 1); gl.name = 'disc-glint-' + r.d.id; (r.region ? aroot : root).add(gl);
    r.mesh = m; r.glint = gl; r.key = pl.key; r.how = pl.how;
  }
  function place() {
    for (const r of recs) {
      // a region's discs only in that region, and the home sea's only at home (Phase 12, 3.6: away from home this runs ungated, and a
      // home seabed disc's resolver would otherwise put it down, hidden but in reach of E, on another region's floor at its coordinates)
      if (has(r.d.id) || (r.region ? !inRegion(r.d) : !atHome())) { if (r.mesh) clear(r); continue; }
      let pl = null; try { pl = resolvers[r.d.site.kind](r.d.site, r.d); } catch (e) { pl = null; }
      if (!pl) { if (r.mesh) clear(r); continue; }
      if (pl.key !== r.key) show(r, pl);
    }
  }

  // ---------- finding ----------
  function give(id, how = 'found') {
    const d = every.find((q) => q.id === id); if (!d || has(id)) return false;
    fmap()[id] = state.g.day || 1;
    const r = recs.find((q) => q.d.id === id); if (r) clear(r);
    const lead = how === 'job' ? 'The harbour office gives you a music disc' : 'Music disc found';
    if (journal && journal.toast) journal.toast(`${lead}: <b>${esc(d.name)}</b>. Play it from the Discs page of your journal (J).`, 7);
    if (how !== 'job' && player && player.say) player.say(`You picked up a music disc: ${d.name}. It is in your journal (J), under Discs.`);
    for (const fn of findFns) { try { fn(d); } catch (e) { console.error(e); } }
    pageDirty = true;
    if (state.emit) state.emit('change'); if (state.save) state.save();
    return true;
  }
  const REACH = 2.1;
  function nearest() {
    if (!player) return null; const m = player.mode; if (m === 'helm' || m === 'crew') return null;
    const p = player.position, lift = m === 'walk' ? 0.9 : 0; let best = null, bd = REACH;
    for (const r of recs) { if (!r.mesh || has(r.d.id)) continue; const d = Math.hypot(p.x - r.pos.x, (p.y + lift - r.pos.y) * 0.8, p.z - r.pos.z); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  if (player) hookInteract(player, {
    interact: () => { const r = nearest(); if (!r) return false; give(r.d.id); return true; },
    near: () => { if (nearest()) player.prompt = 'E pick up the music disc'; },
  });
  // the harbour office's two: checked whenever a job is done (so a save with jobs already done gets them at the next one)
  function jobDiscs() { const n = (state.g.town && state.g.town.m && state.g.town.m.done) | 0; for (const d of discs) if (d.site && d.site.kind === 'jobs' && n >= d.site.jobs) give(d.id, 'job'); }
  if (state.on) {
    state.on('mission', (ev) => { if (ev === 'done') jobDiscs(); });
    state.on('load', () => { deck.stop(); for (const r of recs) clear(r); seabedCache.forEach((C) => { C.fixed = false; }); note = ''; pageDirty = true; placeT = 0; });
  }

  // ---------- the Discs page of the journal ----------
  function rowHTML(d, now) {
    if (!has(d.id)) return `<li class="twd-row unk"><span class="twd-art"></span><div class="twd-txt"><b>Not found yet</b><span>${esc(d.hint)}</span></div></li>`;
    const on = now && now.id === d.id, len = mmss(discSeconds(d)), day = fmap()[d.id];
    const what = `${MOOD_TEXT[d.mood]} · ${d.bpm} beats a minute · ${len}`;
    const line2 = on ? `<span class="twd-now">${now.loop ? 'Playing on a loop' : 'Playing'} · <span data-disc-time>${mmss(now.pos)}</span> of ${len}</span>` : `<span>Found on day ${day | 0}, ${esc(d.where)}.</span>`;
    const btns = on
      ? `<button type="button" class="go" data-disc="${d.id}" data-act="stop">Stop</button><button type="button" data-disc="${d.id}" data-act="loop" aria-pressed="${now.loop}">Loop</button>`
      : `<button type="button" data-disc="${d.id}" data-act="play">Play</button><button type="button" data-disc="${d.id}" data-act="loop" aria-pressed="false">Loop</button>`;
    return `<li class="twd-row${on ? ' on' : ''}"><span class="twd-art" style="--c:${d.col};--k:${d.ink}"></span><div class="twd-txt"><b>${esc(d.name)}</b><span>${esc(what)}</span>${line2}</div><div class="twd-btns">${btns}</div></li>`;
  }
  // the Discs page lists the home ten, and a region's discs once found or while that region is current (at home: just the ten)
  const listed = () => [...discs, ...extra.filter((d) => has(d.id) || inRegion(d))];
  const count = () => { const L = listed(); return [L.filter((d) => has(d.id)).length, L.length]; };
  // which far seas the page names: the coral line as before, the cold north added (Phase 13, 2.6)
  const seen = (k) => (REGION_DISCS[k] || []).some((d) => has(d.id) || inRegion(d));
  const far = () => { const c = seen('coral'), n = seen('north'); return c && n ? ' A few lie far away, among the coral islands and in the cold north.' : c ? ' A few lie far away, among the coral islands.' : n ? ' A few lie far away, in the cold north.' : ''; };
  function pageHTML() {
    const [n, all] = count(), now = deck.playing, why = n ? deck.blocked() : '';
    const msg = note || why;
    return `<style>${CSS}</style><div class="twd"><p class="twd-intro">${n} of ${all} music discs found. They lie about the world: in wrecks and ruins, at the tavern, on the seabed, and the harbour office gives some for jobs.${far()} `
      + `Play one and it takes the place of the sea's own music until it ends or you stop it. Loop plays it again each time it ends.</p>`
      + (msg ? `<p class="twd-warn" role="status">${esc(msg)}</p>` : '')
      + `<ul class="twd-list">${listed().map((d) => rowHTML(d, now)).join('')}</ul></div>`;
  }
  function refreshPage(focusSel = null) {
    pageDirty = false;
    if (!journal || !journal.isOpen || journal.page !== 'discs') return;
    journal.page = 'discs';   // the setter draws the page again
    if (focusSel && journal.root) { const b = journal.root.querySelector(focusSel); if (b) b.focus({ preventScroll: true }); }
  }
  /** What the page's buttons do. act: 'play' | 'loop' | 'stop'. -> { ok, reason? } */
  function act(a, id) {
    note = '';
    let r = { ok: true };
    if (a === 'stop') deck.stop();
    else if (!has(id)) r = { ok: false, reason: 'You have not found that disc yet.' };
    else if (a === 'play') r = deck.play(id, { loop: false });
    else if (a === 'loop') { const now = deck.playing; if (now && now.id === id) deck.setLoop(!now.loop); else r = deck.play(id, { loop: true }); }
    if (!r.ok) note = r.reason;
    return r;
  }
  if (journal) {
    if (journal.addPage) journal.addPage({ id: 'discs', label: 'Discs', count, html: pageHTML });
    if (journal.root) journal.root.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-disc][data-act]') : null; if (!b) return;
      const id = b.dataset.disc, a = b.dataset.act; act(a, id);
      refreshPage(`[data-disc="${id}"][data-act="${a === 'loop' ? 'loop' : deck.playing && deck.playing.id === id ? 'stop' : 'play'}"]`);
    });
  }

  let placeT = 0, timeT = 0, clockT = 0;
  const api = {
    DISCS: discs, REGION_DISCS: extra, deck, root, regionRoot: aroot,
    has, give, count,
    get found() { return every.filter((d) => has(d.id)).map((d) => d.id); },
    play: (id, o) => (has(id) ? deck.play(id, o) : { ok: false, reason: 'You have not found that disc yet.' }),
    stop: () => deck.stop(), setLoop: (b) => deck.setLoop(b),
    get playing() { return deck.playing; },
    act, pageHTML, onFind(fn) { findFns.push(fn); },
    /** Where each world disc is right now: [{ id, shown, x, y, z, how }]. */
    sites: () => recs.map((r) => ({ id: r.d.id, kind: r.d.site.kind, shown: !!r.mesh, found: has(r.d.id), x: r.pos.x, y: r.pos.y, z: r.pos.z, how: r.how })),
    get placeMs() { return lastRuinMs; },   // how long the last ruin placement took (it casts rays once a session)
    place,
    update(dt) {
      if (typeof window !== 'undefined' && window.__tw && !window.__tw.discs) window.__tw.discs = api;
      clockT += dt;
      if ((placeT -= dt) <= 0) { placeT = 0.5; place(); }
      for (const r of recs) if (r.glint) r.glint.userData.tick(clockT);
      if (pageDirty) refreshPage();
      if (deck.playing && (timeT -= dt) <= 0) {   // the running time on the open page
        timeT = 0.5;
        const el = journal && journal.isOpen && journal.root ? journal.root.querySelector('[data-disc-time]') : null; if (el) el.textContent = mmss(deck.playing.pos);
      }
    },
    dispose() { deck.stop(); for (const r of recs) clear(r); scene.remove(root); scene.remove(aroot); },
  };
  // Phase 12 (2.5): index.html gates `update` as a home-bound module's (regiongate.homeBound), which assigns its wrapper back here. Keep it, and
  // away from home run the ungated update after it, so the region's discs are placed and glint (at home nothing changes: the update is the gated one).
  const homeStep = api.update; let gated = null;
  Object.defineProperty(api, 'update', { configurable: true, enumerable: true,
    get: () => (gated ? (dt) => { gated(dt); if (!atHome()) homeStep(dt); } : homeStep), set: (f) => { gated = f; } });
  return api;
}
