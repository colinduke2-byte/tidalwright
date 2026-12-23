// Tidewright: the star voyage. A night job from the mission boards: sail to a named island with no compass, no position on the
// map and no waypoint, steering by the real night sky.
//
//   const sv = createStarVoyage({ state, stars, weather, boat, player, compass, map, journal, missions, starnav });   // after createMissions
//   nothing else to call: it runs itself (a 0.5 s timer on the game clock). sv.update() can be called by hand (tests).
//   sv.conditions()            { ok, reason, hour, cloud, fog, ... }: may a voyage be offered now?
//   sv.clueAt(x, z, target)    the star clue for a boat at (x, z) bound for { x, z }: { text, lines, kind, bearing, ... } (see below)
//   sv.job() / sv.giveUp(force) / sv.status()      the active voyage (a mission job with k 'starvoyage'), giving up (N twice), a summary
//
// How it works. missions.js has a job source (addOfferSource): at each board (Gullhaven, the home dock) a voyage is offered when
//   - the night is dark and settled: between 21:00 and 03:00, stars out (nightAt = 1), and
//   - the sky is clear: cloud <= 0.25, fog <= 0.2, rain <= 0.1 now, and the weather forecast (weather.at) along the route
//     (here, halfway, the island) stays under sigma 0.3 and fog 0.3 until dawn. Otherwise the job is not on the board.
// The island is one of the three nearest that lie 900 to 4500 m beyond the board's mooring (a seeded pick, same for the day).
// Accepting it (the Pole Star chart is given if you have none):
//   - the compass strip is hidden (compass.setBlind) and the map shows no marker for you, your boat or the waypoint, no explored
//     trail, and takes no new waypoint (map.setBlind). Both come back when the voyage ends in any way, and after a load;
//   - a small panel at the top gives the course in star terms, worked out from the sky and the boat when it is given (never worded in
//     advance): once at the start (from the mooring), and again only when the player takes a fix (U or the button): 3 fixes a voyage,
//     60 s apart, only with stars or sun to read, each from the boat's place then. Between fixes the panel repeats the last instruction. It says:
//     the Pole Star at so many degrees off the bow if you head for the island,
//     and, when a bright star stands within 5 degrees of the island's bearing, that star ("Steer for Sirius, low in the east-south-east").
//     By day the same rule is given with the sun. Polaris and the star positions come from stars.altAz, which is the sky drawn.
//   - the time to sail is the distance beyond the island's shore at 2.6 m/s plus 2.5 minutes. While cloud (or twilight) leaves nothing
//     to steer by the clock waits. Arrive (the boat inside the island's radius) and the job pays, reputation goes up, a note goes in
//     the journal (Night voyages); run out of time or give up (the panel's button, N twice, or Give up under Your jobs): no penalty.
// The voyage is only the mission job, so it is saved with the game (state.g.town.m.act) and a load in the middle carries on; the
// log of finished voyages is state.g.starvoy = { log: [{ day, hour, from, to, minutes, brief }] }.
import * as THREE from 'three';
import { ISLANDS } from './atlas.js';
import { STARS, NAMED } from './stars-data.js';
import { nightAt, keyDirAt } from './sky.js';
import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys
import { atHome } from './regiongate.js';   // Phase 11 (2.2)

const DAY = 20 * 60, D2R = Math.PI / 180;
const MAX_FIXES = 3, FIX_COOLDOWN = 60;      // sextant fixes per voyage, and seconds between them
const SPEED = 2.6, MARGIN = 150;             // m/s and seconds that make the time allowed
const MIN_D = 900, MAX_D = 4500;             // metres from the board's mooring to the island's shore
const OPEN_FROM = 21, OPEN_TO = 3;           // hours the job may be offered
const CLEAR = { cloud: 0.25, fog: 0.2, rain: 0.1, sigma: 0.3, fogAhead: 0.3 };
const wrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;
const deg = (r) => ((r / D2R) % 360 + 360) % 360;
const bearingTo = (x0, z0, x1, z1) => deg(Math.atan2(x1 - x0, -(z1 - z0)));       // 0 north (-z), 90 east
const P16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east', 'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
const point = (az) => P16[Math.round(((az % 360) + 360) % 360 / 22.5) % 16];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const hhmm = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
const BELT = { Mintaka: 'Orion\'s belt', Alnilam: 'Orion\'s belt', Alnitak: 'Orion\'s belt' };
const BRIGHT = Object.keys(NAMED).filter((n) => STARS[NAMED[n] * 4 + 2] <= 2.3 && n !== 'Polaris');

/** Where a heavenly body at compass bearing `az` sits against the bow when you steer for bearing `b`: "about 60 degrees off your starboard bow". */
export function relPhrase(az, b) {
  let rel = wrap(az - b); const a = Math.abs(rel), n = Math.round(a / 5) * 5, side = rel >= 0 ? 'starboard' : 'port';
  if (a < 4) return 'right ahead of the bow';
  if (a > 176) return 'dead astern';
  const part = a < 67.5 ? 'bow' : a < 112.5 ? 'beam' : 'quarter';
  return a >= 87 && a <= 93 ? `square off your ${side} beam` : `about ${n} degrees off your ${side} ${part}`;
}

let current = null;
export const getStarVoyage = () => current;

export function createStarVoyage({ state, stars, weather = null, boat, player = null, compass = null, map = null, journal = null, missions, starnav = null, uiOpen = () => false } = {}) {
  const T = () => (state.g.day - 1) * DAY + state.g.time;
  const G = () => { let g = state.g.starvoy; if (!g || typeof g !== 'object') g = state.g.starvoy = {}; if (!Array.isArray(g.log)) g.log = []; return g; };
  const island = (id) => ISLANDS.find((I) => I.id === id);
  const sunV = new THREE.Vector3();
  const wx = () => {      // the worse of the weather module and the sky's own weather (either may be set alone)
    const w = weather && weather.state ? weather.state : {}, k = (typeof window !== 'undefined' && window.__tw && window.__tw.sky && window.__tw.sky.weather) || {};
    const m = (n) => Math.max(Number(w[n]) || 0, Number(k[n]) || 0);
    return { cloud: m('cloud'), fog: m('fog'), rain: m('rain') };
  };
  /** Hour of the next dawn (clock hours from now), for the forecast: when the stars go. */
  const toDawn = () => { const h = state.hour(); return (h < 5.5 ? 5.5 - h : 29.5 - h) * DAY / 24; };

  // ---- may a voyage be offered now, and from where
  function conditions() {
    const hour = state.hour(), w = wx(), o = { hour, night: nightAt(hour), ...w, ok: false, reason: '' };
    if (!(hour >= OPEN_FROM || hour < OPEN_TO) || o.night < 0.99) o.reason = 'It is not dark enough: the sea voyage is a job for the deep part of the night.';
    else if (w.cloud > CLEAR.cloud || w.fog > CLEAR.fog || w.rain > CLEAR.rain) o.reason = 'Cloud or fog hides the stars tonight, so there is nothing to steer by.';
    else o.ok = true;
    return o;
  }
  function forecastClear(from, to, secs) {
    if (!weather || typeof weather.at !== 'function') return true;
    const t0 = T(), span = Math.max(60, Math.min(secs, toDawn()));
    for (const f of [0, 0.5, 1]) {      // here now, halfway at half the time, the island when the time is up (or at dawn)
      const w = weather.at(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f, t0 + span * f);
      if (w && (w.sigma > CLEAR.sigma || w.fog > CLEAR.fogAhead)) return false;
    }
    return true;
  }
  const originOf = (boardId) => { const B = missions.boards[boardId]; return B && Number.isFinite(B.moorX) ? { x: B.moorX, z: B.moorZ } : { x: boat.position.x, z: boat.position.z }; };
  const budgetFor = (D) => Math.round(D / SPEED + MARGIN);
  function offer(boardId) {
    const C = conditions(); if (!C.ok) return [];
    const from = originOf(boardId), skip = boardId === 'home' ? 'home' : 'cliffs';
    const list = ISLANDS.filter((I) => I.id !== skip).map((I) => ({ I, D: Math.hypot(I.x - from.x, I.z - from.z) - I.r })).filter((q) => q.D >= MIN_D && q.D <= MAX_D).sort((p, q) => p.D - q.D);
    if (!list.length) return [];
    const { I, D } = list[hashStr(`sv|${state.g.day}|${boardId}`) % Math.min(3, list.length)];
    const budget = budgetFor(D);
    if (!forecastClear(from, I, budget)) return [];
    const tier = D < 3200 ? 1 : D < 4200 ? 2 : 3;     // the voyage is hard, but never closed to a newcomer for the nearer islands
    return [{ id: `sv${state.g.day}-${boardId}`, t: 'starvoyage', k: 'starvoyage', tier, b: boardId, day: state.g.day, due: state.g.day + Math.ceil((state.g.time + budget) / DAY),
      title: `Sail to ${I.name} by the stars`, client: boardId === 'home' ? 'the keepers of the lantern' : 'Old Tam at the Gull and Anchor',
      pay: Math.round((90 + D / 1000 * 80) / 5) * 5, rep: [0, 3, 5, 7][tier], to: I.id, x: I.x, z: I.z, r: I.r, budget,
      hint: 'A clear night only. No compass strip, no marker for you on the map, no waypoint. Polaris is the faint star about 20 degrees above due north; an Orion chart helps too.' }];
  }
  function check(j) {
    if (job()) return { ok: false, reason: 'You are already on a night voyage. Finish it or give it up first.' };
    const C = conditions(); if (!C.ok) return { ok: false, reason: C.reason };
    const I = island(j.to); if (!I) return { ok: false, reason: 'That island is not on the chart.' };
    if (Math.hypot(I.x - boat.position.x, I.z - boat.position.z) < I.r + 400) return { ok: false, reason: `Your boat is already at ${I.name}. Take the voyage from a harbour farther away.` };
    return { ok: true };
  }
  function accepted(a) {
    const I = island(a.to), D = Math.max(300, Math.hypot(I.x - boat.position.x, I.z - boat.position.z) - I.r);
    a.budget = budgetFor(D); a.dl = T() + a.budget; a.t0 = T(); a.due = Math.floor(a.dl / DAY) + 1; a.sx = Math.round(boat.position.x); a.sz = Math.round(boat.position.z); a.startHour = state.hour();
    const c = clueAt(boat.position.x, boat.position.z, I); a.brief = c.headline; a.fx = 0; a.fxAt = -1e9; a.cl = pack(c);
    if (starnav && starnav.unlock && !starnav.has('north')) starnav.unlock('north');
    if (journal && journal.toast) journal.toast(`<b>Night voyage to ${esc(I.name)}</b><br>${esc(c.text)}<br>The compass and your position are hidden. Time allowed: about ${Math.round(a.budget / 60)} minutes.`, 9);
    state.emit('change'); state.save && state.save();
    sync();
  }
  missions.addOfferSource({ id: 'starvoyage', offer, check, accepted });

  // ---- the clue: worked out from the sky as it is drawn and the boat as it is
  function skyState() {
    const hour = state.hour(), night = nightAt(hour), visible = stars.stats.visible > 0 && stars.stats.starK >= 0.2;
    keyDirAt(hour, sunV); const sunUp = night < 0.5 && sunV.y > 0.05;
    const sun = { alt: Math.asin(Math.max(-1, Math.min(1, sunV.y))) / D2R, az: deg(Math.atan2(sunV.x, -sunV.z)) };
    return { hour, night, visible, sunUp, sun };
  }
  function starAhead(b) {
    let best = null;
    for (const n of BRIGHT) {
      const a = stars.altAz(n); if (!a || a.alt < 7 || a.alt > 75) continue;
      const off = Math.abs(wrap(a.az - b)); if (off > 5) continue;
      const score = off + STARS[NAMED[n] * 4 + 2] * 1.5; if (!best || score < best.score) best = { name: n, alt: a.alt, az: a.az, off, score };
    }
    return best;
  }
  /** The clue for a boat at (x, z) bound for island/target { x, z, name? }: { kind: 'stars' | 'sun' | 'none', text, headline, lines[], bearing, polaris, star } */
  function clueAt(x, z, target) {
    const b = bearingTo(x, z, target.x, target.z), S = skyState(), name = target.name || (island(target.to) || {}).name || 'the island';
    const out = { kind: 'none', bearing: b, polaris: null, star: null, lines: [], short: [], text: '', headline: '' };
    if (S.visible) {
      out.kind = 'stars';
      const p = stars.altAz('Polaris');
      if (p && p.alt > 8) {
        out.polaris = { az: p.az, alt: p.alt, rel: wrap(p.az - b) };
        out.lines.push(`Polaris, the Pole Star, stands about ${Math.round(stars.latitude)} degrees up, due north. Keep it ${relPhrase(p.az, b)} and you are heading for ${name}.`);
        out.short.push(`Keep Polaris ${relPhrase(p.az, b)}.`);
      }
      const s = starAhead(b);
      if (s) {
        out.star = s; const where = BELT[s.name] ? `${BELT[s.name]} (${s.name})` : s.name;
        out.short.push(`Steer for ${where}, ${s.alt < 14 ? `low in the ${point(s.az)}` : `${Math.round(s.alt / 5) * 5} degrees up, ${point(s.az)}`}.`);
        out.lines.push(`Steer for ${where}: it is ${s.alt < 14 ? `low over the sea in the ${point(s.az)}, ${s.az < 180 ? 'just rising' : 'just setting'}` : `about ${Math.round(s.alt / 5) * 5} degrees up in the ${point(s.az)}`}.`);
      }
      if (!out.lines.length) { out.lines.push('No bright star stands over the island and Polaris is too low to read. Hold your last course.'); out.short.push('Hold your last course.'); }
    } else if (S.sunUp) {
      out.kind = 'sun';
      out.lines.push(`The stars have gone. The sun is ${Math.round(S.sun.alt)} degrees up in the ${point(S.sun.az)}. Keep it ${relPhrase(S.sun.az, b)} and you are heading for ${name}.`);
      out.short.push(`Keep the sun ${relPhrase(S.sun.az, b)}.`);
    } else { out.lines.push('Cloud or twilight hides the stars. Hold your last course; the clock waits.'); out.short.push('Stars hidden. Hold your course; the clock waits.'); }
    out.text = out.lines.join(' '); out.headline = out.lines[0];
    return out;
  }

  // ---- the active voyage. The course is given once (from the mooring) and again only when the player asks for a fix.
  const pack = (c) => ({ lines: c.lines, short: c.short, h: Math.round(state.hour() * 100) / 100, kind: c.kind });
  /** Take a sextant fix: a new instruction from where the boat is now. At most MAX_FIXES a voyage, FIX_COOLDOWN seconds apart, and only with stars (or sun) to read. */
  function takeFix() {
    const j = job(); if (!j) return { ok: false, text: 'You are not on a night voyage.' };
    const I = island(j.to), t = T();
    if ((j.fx | 0) >= MAX_FIXES) return { ok: false, text: `You have used all ${MAX_FIXES} fixes. Steer by the last one.` };
    if (t - j.fxAt < FIX_COOLDOWN) return { ok: false, text: `Wait ${Math.ceil(FIX_COOLDOWN - (t - j.fxAt))} more seconds before the next fix: the sextant needs a steady horizon.` };
    const c = clueAt(boat.position.x, boat.position.z, I);
    if (c.kind === 'none') return { ok: false, text: 'Cloud or twilight hides the stars, so there is nothing to take a fix on. The clock waits; try again when it clears.' };
    j.fx = (j.fx | 0) + 1; j.fxAt = t; j.cl = pack(c); j.brief = c.headline;
    if (journal && journal.toast) journal.toast(`<b>Fix ${j.fx} of ${MAX_FIXES}</b><br>${esc(c.text)}`, 8);
    state.emit('change'); state.save && state.save(); sig = '';
    return { ok: true, text: c.text, fix: j.fx, left: MAX_FIXES - j.fx, clue: c };
  }
  const job = () => missions.active().find((j) => j.k === 'starvoyage') || null;
  let blind = false, lastT = T(), ending = false;
  const compassBack = () => !(compass && compass.blind);   // Wayfinder mode keeps the compass hidden whatever a voyage asks
  const cb = (s) => (compassBack() ? s : '');
  function setBlind(on) {
    if (on === blind) return;
    blind = on; if (compass && compass.setBlind) compass.setBlind(on); if (map && map.setBlind) map.setBlind(on);
    if (!on && journal && journal.toast && !ending && compassBack()) journal.toast('The compass is back.', 3);
  }
  function sync() { setBlind(!!job()); }
  function finish(j) {
    ending = true;
    const mins = Math.max(1, Math.round((T() - (j.t0 ?? T())) / 60)), I = island(j.to), r = missions.complete(j.id);
    const g = G(); g.log.unshift({ day: state.g.day, hour: Math.round(state.hour() * 10) / 10, from: j.b, to: j.to, minutes: mins, brief: j.brief || '' }); if (g.log.length > 20) g.log.length = 20;
    setBlind(false);
    if (journal && journal.toast) journal.toast(`<b>Landfall: ${esc(I.name)}</b><br>You made it by the stars in ${mins} minutes. A note is in your journal (J), under Night voyages.${cb(' The compass is back.')}`, 8);
    state.emit('change'); state.save && state.save(); ending = false;
    return r;
  }
  /** Give up the voyage. The first call asks; the second (within 5 s, or force) does it. Returns { ok, done, text }. */
  let askUntil = 0;
  function giveUp(force = false) {
    const j = job(); if (!j) return { ok: false, done: false, text: 'You are not on a night voyage.' };
    const now = performance.now();
    if (!force && now > askUntil) { askUntil = now + 5000; return { ok: true, done: false, text: 'Give up the night voyage? Press N again (or the button) within five seconds.' + cb(' The compass comes back, and nobody minds.') + (compassBack() ? '' : ' Nobody minds.') }; }
    askUntil = 0; ending = true; missions.abandon(j.id); setBlind(false); ending = false;
    if (journal && journal.toast) journal.toast('You gave up the night voyage.' + cb(' The compass is back.') + ' You can take it again on a clear night.', 5);
    return { ok: true, done: true, text: 'Gave up.' };
  }
  function update() {
    const t = T(), dt = t - lastT; lastT = t;
    const j = job();
    if (!j) { sync(); renderPanel(null); return; }
    sync();
    const I = island(j.to);
    if (dt > 0 && dt < 600) { const S = skyState(); if (!S.visible && !S.sunUp) { j.dl += dt; j.due = Math.max(j.due | 0, Math.floor(j.dl / DAY) + 1); } }     // nothing to steer by: the clock waits
    if (I && Math.hypot(boat.position.x - I.x, boat.position.z - I.z) < I.r) { finish(j); renderPanel(null); return; }
    if (t > j.dl) { ending = true; missions.fail(j.id); setBlind(false); ending = false; if (journal && journal.toast) journal.toast('The time for the voyage is up.' + cb(' The compass is back.') + ' No penalty: try again on the next clear night.', 6); renderPanel(null); return; }
    renderPanel(j);
  }

  // ---- the panel and its key
  let el = null, sig = '';
  if (typeof document !== 'undefined') {
    const css = document.createElement('style');
    css.textContent = `.twsv { position: fixed; left: 50%; top: max(8px, env(safe-area-inset-top)); transform: translateX(-50%); z-index: 11; width: min(520px, calc(100vw - 32px)); box-sizing: border-box;
      padding: 9px 12px 10px; border-radius: 12px; background: rgba(8,30,46,0.72); backdrop-filter: blur(3px); color: #eaf7ff; font: 13px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; display: none; }
      @media (max-width: 640px) { .twsv { font-size: 12px; padding: 7px 10px 8px; } .twsv p { margin-top: 2px; } .twsv .twsv-t { margin-top: 3px; } }
      .twsv b { color: #ffd27a; font-weight: 600; } .twsv p { margin: 3px 0 0; } .twsv .twsv-t { color: #a9cbe0; font-size: 12px; margin-top: 5px; display: flex; gap: 10px; align-items: center; justify-content: space-between; }
      .twsv button { font: inherit; font-size: 12px; color: #eaf7ff; background: rgba(255,255,255,0.12); border: 0; border-radius: 7px; padding: 3px 9px; cursor: pointer; pointer-events: auto; }
      .twsv .twsv-b { display: flex; gap: 6px; } .twsv .twsv-q { color: #a9cbe0; font-size: 12px; } .twsv button:disabled { opacity: 0.45; cursor: default; }
      .twsv button:hover:not(:disabled), .twsv button:focus-visible { background: rgba(255,210,122,0.28); outline: none; } .twsv kbd { font: inherit; color: #ffd27a; }`;
    document.head.appendChild(css);
    el = document.createElement('div'); el.className = 'twsv'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'off'); document.body.appendChild(el);
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.fix) { const r = takeFix(); if (!r.ok && journal && journal.toast) journal.toast(r.text, 5); }
      else { const r = giveUp(); if (!r.done && journal && journal.toast) journal.toast(r.text, 5); }
      sig = ''; renderPanel(job());
    });
  }
  function renderPanel(j) {
    if (!el) return;
    const show = !!j && !state.paused && !(journal && journal.isOpen) && !(map && map.isOpen);
    const left = j ? Math.max(0, Math.round(j.dl - T())) : 0, I = j ? island(j.to) : null;
    const asking = performance.now() < askUntil, narrow = typeof window !== 'undefined' && window.innerWidth <= 640;
    const cl = j && j.cl ? j.cl : null, fl = j ? MAX_FIXES - (j.fx | 0) : 0, wait = j ? Math.max(0, Math.ceil(FIX_COOLDOWN - (T() - j.fxAt))) : 0;
    const s = !show ? 'h' : `${I.id}|${cl ? cl.lines.join() + cl.h : ''}|${Math.floor(left / 15)}|${asking}|${narrow}|${fl}|${Math.ceil(wait / 5)}`;
    if (s === sig) return; sig = s;
    if (!show) { el.style.display = 'none'; return; }
    const m = Math.floor(left / 60);
    el.innerHTML = `<div><b>Night voyage to ${esc(I.name)}</b></div>${(cl ? (narrow ? cl.short : cl.lines) : []).map((l) => `<p>${esc(l)}</p>`).join('')}<p class="twsv-q">${j && j.fx ? `Fix ${j.fx} at ${hhmm(cl.h)}.` : `Course from the mooring, at ${hhmm(cl ? cl.h : 0)}.`} ${fl ? `${fl} fix${fl === 1 ? '' : 'es'} left${wait ? `, next in ${wait} s` : ''}.` : 'No fixes left.'}</p>
      <div class="twsv-t"><span>${left < 60 ? 'Under a minute left' : `About ${m} minute${m === 1 ? '' : 's'} left`}.${narrow ? '' : ' The compass and your position are hidden.'}</span>
      <span class="twsv-b"><button type="button" data-fix="1"${fl && !wait ? '' : ' disabled'}>Take a fix ${kbd('U')}</button><button type="button" data-give="1">${asking ? 'Sure? Give up' : 'Give up'} ${kbd('N')}</button></span></div>`;
    el.style.display = 'block';
  }
  const onKey = (e) => {
    if (isAction(e, 'starFix') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !state.paused && !uiOpen() && job()) {
      const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const r = takeFix(); if (!r.ok && journal && journal.toast) journal.toast(r.text, 5); sig = ''; renderPanel(job()); return;
    }
    if (!isAction(e, 'giveUp') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || state.paused || uiOpen() || !job()) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const r = giveUp(); if (!r.done && journal && journal.toast) journal.toast(r.text, 5); sig = ''; renderPanel(job());
  };

  // ---- the journal page
  if (journal && journal.addPage) journal.addPage({ id: 'nightvoyages', label: 'Night voyages', count: () => [new Set(G().log.map((e) => e.to)).size, ISLANDS.length - 1],
    html: () => {
      const g = G(), j = job(), B = { home: 'Driftwood Key', gull: 'Gullhaven' };
      return `<div class="twj-page"><h3>Night voyages</h3><p>Islands reached by the stars: ${new Set(g.log.map((e) => e.to)).size} of ${ISLANDS.length - 1}. On a clear night the boards offer a voyage with no compass: you steer by the stars alone. Polaris stands due north all night and all year; a bright star over the island works as a mark while it lasts.</p>`
        + (j ? `<p><b>Under way:</b> ${esc(j.title)}. ${esc(j.brief || '')}</p>` : '')
        + (g.log.length ? `<ul>${g.log.map((e) => `<li><b>Day ${e.day}, ${hhmm(e.hour)}:</b> landfall at ${esc((island(e.to) || {}).name || e.to)}, ${e.minutes} minutes out of ${esc(B[e.from] || e.from)}, by the stars alone. ${esc(e.brief || '')}</li>`).join('')}</ul>` : '<p>No voyages made yet.</p>')
        + '</div>';
    } });

  state.on('load', () => { lastT = T(); sync(); });
  let timer = null;
  if (typeof window !== 'undefined') { window.addEventListener('keydown', onKey); timer = setInterval(() => { if (atHome()) update(); }, 500); }   // (a voyage between home islands: it waits while you are in another region, regiongate.js)
  sync();
  const api = { conditions, clueAt, offer, check, job, giveUp, update, relPhrase, get blind() { return blind; }, get clue() { const j = job(); return j ? j.cl : null; }, takeFix, get panel() { return el; },
    status: () => { const j = job(); return j ? { to: j.to, left: j.dl - T(), blind, clue: j.cl, fixes: j.fx, fixesLeft: MAX_FIXES - (j.fx | 0) } : null; },
    dispose() { if (timer) clearInterval(timer); if (el) el.remove(); window.removeEventListener('keydown', onKey); if (current === api) current = null; } };
  current = api;
  return api;
}
