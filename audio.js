// Tidewright shared audio: ONE AudioContext and one master bus for every module that makes sound, a player volume and a mute,
// both saved in localStorage. The settings panel (settings.js) shows them.
//
//   import { audio } from './audio.js';
//   audio.onReady((ctx) => { ...build your nodes on ctx, connect the last one to audio.out... });   // runs once, after the first click or key
//   audio.ctx       the shared AudioContext (null until the first click or key: browsers only allow sound after one)
//   audio.out       the master GainNode: connect to this, never to ctx.destination
//   audio.muted     true when muted by the player or by ?mute=1 in the address (the address wins; the panel cannot undo it)
//   audio.volume    0..1 (the slider); the master gain is volume squared, so the slider feels even
//   audio.setVolume(v), audio.setMuted(b), audio.subscribe(fn)
//   audio.underwater   true while the camera is below the surface; the master glides into a lowpass and a slightly lower level, and back
//   audio.setUnderwater(b)   override (tests); with no override the camera height is read from window.__tw.camera (index.html exports it)
//   audio.outside     where the sounds of the open air go (wind, sea, rain, the boat's rigging): into the master, through the cabin's walls while
//   audio.setIndoors(b)   says you are below deck (cabins.js); music, menus and what you do in the cabin stay clear
//   audio.attachDive(dive.audio)   dive.js plays on this context through the master; its mute flag follows the master's mute
//
// Modules that still make their own context and so bypass the master are listed in docs/AUDIO.md.
const KEY = 'tidewright.audio.v1';
const DEFAULTS = { volume: 1, muted: false };
const forced = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('mute') === '1'; } catch (e) { return false; } })();

function load() {
  try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { volume: Math.min(1, Math.max(0, Number(o.volume ?? 1) || 0)), muted: !!o.muted }; } catch (e) { /* storage blocked */ }
  return { ...DEFAULTS };
}
const st = load();
let ctx = null, master = null, uw = null, uwGain = null, airLp = null, airGain = null, inside = false, failed = false, dive = null, under = false, override = null, poll = 0;
const ready = [], subs = new Set();

const level = () => (forced || st.muted ? 0 : st.volume * st.volume);
function apply() {
  if (master && ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.05);
  if (dive) dive.muted = forced || st.muted;   // dive.js plays through the master now, so the volume reaches it there; its own volume (0.5) is a trim
  for (const fn of subs) { try { fn(); } catch (e) { /* a listener must not break the others */ } }
}
const INSIDE = { freq: 750, gain: 0.72, tc: 0.12 };   // the open air heard through a cabin's walls
function setInside(b) {
  b = !!b; if (b === inside) return; inside = b; if (!airLp) return; const t = ctx.currentTime;
  airLp.frequency.setTargetAtTime(b ? INSIDE.freq : 18000, t, INSIDE.tc); airGain.gain.setTargetAtTime(b ? INSIDE.gain : 1, t, INSIDE.tc);
}
const UNDER = { freq: 1800, gain: 0.8, tc: 0.18 };
function setUnder(b) {
  if (b === under || !ctx) { under = b; return; }
  under = b; const t = ctx.currentTime;
  uw.frequency.setTargetAtTime(b ? UNDER.freq : 16000, t, UNDER.tc); uwGain.gain.setTargetAtTime(b ? UNDER.gain : 1, t, UNDER.tc);
}
function tick() {   // ten times a second: is the camera below the surface? (events only when it changes, so the timeline stays short)
  if (override !== null) return setUnder(override);
  const y = globalThis.__tw?.camera?.position?.y;
  if (typeof y === 'number' && Number.isFinite(y)) setUnder(under ? y < 0.1 : y < -0.1);   // a little hysteresis at the surface
}
function ensure() {
  if (ctx || failed) return ctx;
  try {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) { failed = true; return null; }
    ctx = new AC(); master = ctx.createGain(); master.gain.value = level();
    // everything passes the under-water stage on its way out: open (and unity) above the surface, a lowpass and a little quieter below
    uw = ctx.createBiquadFilter(); uw.type = 'lowpass'; uw.Q.value = 0.5; uw.frequency.value = 16000; uwGain = ctx.createGain();
    master.connect(uw); uw.connect(uwGain); uwGain.connect(ctx.destination);
    airLp = ctx.createBiquadFilter(); airLp.type = 'lowpass'; airLp.Q.value = 0.4; airLp.frequency.value = inside ? INSIDE.freq : 18000; airGain = ctx.createGain(); airGain.gain.value = inside ? INSIDE.gain : 1;
    airLp.connect(airGain); airGain.connect(master);
    under = false; if (!poll && typeof setInterval === 'function') poll = setInterval(tick, 100);
  } catch (e) { failed = true; ctx = null; master = null; return null; }
  for (const fn of ready.splice(0)) { try { fn(ctx); } catch (e) { /* sound is a nicety */ } }
  return ctx;
}
// (not only 'suspended': Safari also has 'interrupted', after a call or another app has taken the sound)
function wake() { if (ensure() && ctx.state !== 'running') ctx.resume().catch(() => {}); }
if (typeof window !== 'undefined') { window.addEventListener('pointerdown', wake, true); window.addEventListener('keydown', wake, true); window.addEventListener('click', wake, true); }

export const audio = {
  get ctx() { return ctx; },
  get out() { return master; },
  get outside() { return airLp || master; },
  get indoors() { return inside; },
  setIndoors: setInside,
  get forced() { return forced; },
  get volume() { return st.volume; },
  get muted() { return forced || st.muted; },
  get underwater() { return under; },
  setUnderwater(b) { override = b === null ? null : !!b; if (override !== null) setUnder(override); },
  ensure,
  onReady(fn) { if (ctx) { try { fn(ctx); } catch (e) { /* sound is a nicety */ } } else ready.push(fn); },
  setVolume(v) { st.volume = Math.min(1, Math.max(0, Number(v) || 0)); try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* blocked */ } apply(); },
  setMuted(m) { st.muted = !!m; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* blocked */ } apply(); },
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  attachDive(a) { if (a && typeof a === 'object') { dive = a; apply(); } },
};
