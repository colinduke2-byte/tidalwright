// Tidewright: Wayfinder mode (Phase 7, agent modes). Chosen on the title screen (modes.js MODES.wayfinder). No compass strip, no
// position, boat or waypoint on the map, no compass course for the vane, no bearing in the telescope: you find your way by the sun,
// the stars, the swell, the birds and the islands you know.
//
//   const wf = createWayfinder({ state, modes, compass, map, boat, player, weather, journal, menu, uiOpen });   // after modes, compass, map
//   nothing else to call: a 0.5 s timer on its own (like starvoyage.js). wf.read() returns the signs now (U at sea shows them).
//   readSigns(ctx) (pure, node-tested) turns a place, a heading, an hour and the weather into plain sentences that never name a
//   compass point: every direction is said against the bow ("off your port beam"), as a navigator without a compass would say it.
//
// How it is wired (no edits to the instruments' own code beyond two small hooks):
//   compass.setBlind / map.setBlind are wrapped: the strip and your marker stay hidden while the mode is Wayfinder, whatever a night
//     voyage (starvoyage.js) asks when it ends. Everything that already reads compass.blind follows: the telescope gives no bearing
//     (town.js), the lookout says only where a thing lies from the bow (shipyard.js), and the course keeper will not hold a compass
//     course (shipyard.js, a one-line hook). map.setBlind(on, text) takes the line under the map (map.js, a small hook).
//   journal: a Wayfinding page that teaches the signs, worked out from the game's own sky and climate, and counts your landfalls.
//   pause menu: "Show the compass again" turns the game into a Normal one (modes.setMode), for good.
// Save: state.g.wayfind = { land: { islandId: day } } (landfalls made in Wayfinder mode), default {} for old saves.
//   Phase 9 star paths: paths { carvingId: day sailed }, voyage { id, name, from, to, t0, out, dark } (the path you are on, from
//   reading its stone), dark: day of the first path sailed through the night ("A line through dark"). Absent until used.
//   carvings.js says when a stone is read (state.emit('carving', { id, name, from, to, star })), a one-line hook.
import { ISLANDS, CLIMATE } from './atlas.js';
import { keyDirAt, nightAt, SUNRISE, SUNSET } from './sky.js';
import { LATITUDE_DEG } from './stars.js';
import { getStarVoyage } from './starvoyage.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

// ───────────────────────────── the numbers (one table, for tuning) ─────────────────────────────
export const WAYFINDER = {
  sight: { volcano: 9000, cliffs: 7000, whalebone: 5000, home: 4000, atoll: 3000, mangrove: 2600, cays: 2400, kelprock: 2400 },   // m from the shore a clear day shows the island
  fogSight: 0.85,        // thick fog (1) takes this share off every sight range
  nightSight: 0.3,       // at night an island shows at this share of its day range (a dark shape against the stars)
  birdRange: 3500,       // m from the nearest shore that land birds still fly
  dawn: [SUNRISE, 8.5],  // hours birds fly out to sea
  dusk: [17, SUNSET + 0.5],   // hours they fly home
  starCloud: 0.55,       // cloud over this hides the stars
  swellMin: 0.35,        // weather wave under this: the sea is too flat to read
  overhead: 62,          // degrees: a sun higher than this gives no direction
  low: 22,               // degrees: under this the sun is "low"
  maxIslands: 3,         // islands named in one reading
  readEvery: 2,          // s between two readings (U)
  landfallPad: 40,       // m outside an island's radius that counts as landfall
  // star paths (Phase 9): read a carved stone, sail its leg, make landfall at the island cut under the star
  pathDays: 2,           // game days a star path stays open after you read its stone
  pathClear: 300,        // m clear of the departure island's shore before the leg counts as sailed
};

const D2R = Math.PI / 180;
const deg360 = (d) => ((d % 360) + 360) % 360;
const wrap180 = (d) => ((d + 540) % 360) - 180;
/** Compass bearing (0 north = -z, 90 east = +x) of a direction vector on the water. */
export const bearingOf = (vx, vz) => deg360(Math.atan2(vx, -vz) / D2R);
/** The bearing the bow points at, for boat.heading (its forward vector is sin, cos of the heading, as ocean.js and shipyard.js use it). */
export const bowBearing = (heading) => bearingOf(Math.sin(heading), Math.cos(heading));
/** Where a bearing lies against the bow, in words: "right ahead", "off your port bow", "on your starboard beam", "astern". */
export function relWords(bearing, bow) {
  const rel = wrap180(bearing - bow), a = Math.abs(rel), side = rel >= 0 ? 'starboard' : 'port';
  if (a < 12) return 'right ahead';
  if (a > 168) return 'astern';
  if (a < 67.5) return `off your ${side} bow`;
  if (a < 112.5) return `on your ${side} beam`;
  return `off your ${side} quarter`;
}
/** How the swell meets the boat, from the bearing it comes from. */
export function swellWords(from, bow) {
  const rel = wrap180(from - bow), a = Math.abs(rel), side = rel >= 0 ? 'starboard' : 'port';
  if (a < 12) return 'comes from right ahead';
  if (a > 168) return 'comes from dead astern';
  if (a < 67.5) return `meets your ${side} bow`;
  if (a < 112.5) return `rolls in on your ${side} beam`;
  return `lifts your ${side} quarter`;
}
const kmWords = (m) => (m < 800 ? 'close by' : m < 1500 ? 'about a kilometre away' : `about ${Math.round(m / 1000)} km away`);
const CARD16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east',
  'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
export const pointOf = (b) => CARD16[Math.round(deg360(b) / 22.5) % 16];

/** The signs a navigator without a compass can read here and now. Pure (node-tested).
 *  ctx: { x, z, heading (rad), hour, windDir (rad, blowing toward, as ocean.wind.dir), wave (weather.state.wave, 1 = fair swell),
 *         cloud 0..1, fog 0..1, light: { x, y, z } toward the sun or moon (sky.js keyDirAt), known(id) -> bool, islands (atlas ISLANDS) }
 *  Returns [{ kind: 'sun' | 'moon' | 'stars' | 'swell' | 'birds' | 'land', text }]. No sentence names a compass point except the
 *  star line, which says where north is because Polaris shows it. */
export function readSigns(ctx) {
  const { x, z, heading, hour, windDir = 0, wave = 1, cloud = 0, fog = 0, light = null, known = () => false, islands = ISLANDS } = ctx;
  const W = WAYFINDER, bow = bowBearing(heading), out = [];
  const night = nightAt(hour) > 0.5, h = deg360(hour * 15) / 15;
  // the sun (or the moon) through the cloud
  if (light && cloud < 0.85) {
    const alt = Math.asin(Math.max(-1, Math.min(1, light.y))) / D2R, b = bearingOf(light.x, light.z), what = night ? 'moon' : 'sun';
    if (alt > W.overhead) out.push({ kind: what, text: `The ${what} is nearly overhead. It gives no direction until it drops.` });
    else if (alt > 0) out.push({ kind: what, text: `The ${what} is ${alt < W.low ? 'low ' : ''}${relWords(b, bow)}${!night && h < 12 ? ' and still climbing' : !night && h > 13 ? ' and going down' : ''}.` });
  } else if (!night) out.push({ kind: 'sun', text: 'The cloud hides the sun.' });
  // the stars: Polaris stands over the north all night
  if (night && cloud < W.starCloud && fog < 0.5) out.push({ kind: 'stars', text: `Polaris stands ${relWords(0, bow)}, about ${Math.round(LATITUDE_DEG)} degrees up. North is that way.` });
  else if (night) out.push({ kind: 'stars', text: 'Cloud hides the stars tonight.' });
  // the swell runs with the wind of the last hours: it comes from where the wind blows from
  if (wave >= W.swellMin) out.push({ kind: 'swell', text: `The long swell ${swellWords(bearingOf(-Math.sin(windDir), -Math.cos(windDir)), bow)}${wave > 1.6 ? ', big and steep' : ''}.` });
  else out.push({ kind: 'swell', text: 'The sea is too flat to read a swell.' });
  // birds: they fly out at dawn and home at dusk; by day they work the water near land
  let near = null, nd = Infinity;
  for (const I of islands) { const d = Math.hypot(I.x - x, I.z - z) - I.r; if (d < nd) { nd = d; near = I; } }
  if (!night && near && nd < W.birdRange) {
    const rel = relWords(bearingOf(near.x - x, near.z - z), bow);
    if (h >= W.dawn[0] && h < W.dawn[1]) out.push({ kind: 'birds', text: `Seabirds fly past you, out to sea. They come from ${rel.replace(/^on /, '')}, where land lies.` });
    else if (h >= W.dusk[0] && h < W.dusk[1]) out.push({ kind: 'birds', text: `A string of seabirds flies low ${rel}, going home to land.` });
    else out.push({ kind: 'birds', text: 'Terns and boobies are fishing around you. Land is within a few miles.' });
  } else if (!night) out.push({ kind: 'birds', text: 'No land birds about. You are well out to sea.' });
  // land you can see, nearest first; one you have not found is "an island you do not know"
  const vis = (1 - W.fogSight * Math.max(0, Math.min(1, fog))) * (night ? W.nightSight : 1);
  const seen = [];
  for (const I of islands) {
    const d = Math.hypot(I.x - x, I.z - z) - I.r, range = (W.sight[I.kind] ?? 2500) * vis;
    if (d < range) seen.push({ I, d: Math.max(0, d) });
  }
  seen.sort((a, b) => a.d - b.d);
  for (const { I, d } of seen.slice(0, W.maxIslands)) {
    const name = known(I.id) ? I.name : 'An island you do not know', rel = relWords(bearingOf(I.x - x, I.z - z), bow);
    out.push({ kind: 'land', text: d < 50 ? `${name} is right here.` : `${name} lies ${rel}, ${kmWords(d)}.` });
  }
  if (!seen.length) out.push({ kind: 'land', text: fog > 0.5 ? 'Fog hides any land.' : 'No land in sight.' });
  return out;
}

/** The journal page's facts, worked out from the game's own sky and climate so they are true of what is drawn. */
export function wayfindingFacts() {
  const v = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
  keyDirAt(SUNRISE + 0.25, v); const rise = bearingOf(v.x, v.z);
  keyDirAt(SUNSET - 0.25, v); const set = bearingOf(v.x, v.z);
  keyDirAt(13, v); const noon = bearingOf(v.x, v.z);
  const d = CLIMATE.prevailingDir + Math.PI;   // weather.js: the prevailing wind blows toward this (ocean.wind.dir convention)
  const swellFrom = bearingOf(-Math.sin(d), -Math.cos(d));
  return { rise: pointOf(rise), set: pointOf(set), noon: pointOf(noon), swell: pointOf(swellFrom), polaris: Math.round(LATITUDE_DEG) };
}
const ISLE = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
export const migrateWayfind = (w) => {
  const out = { land: {} };
  if (w && typeof w === 'object' && w.land && typeof w.land === 'object') for (const I of ISLANDS) if (Number.isFinite(w.land[I.id])) out.land[I.id] = w.land[I.id] | 0;
  if (w && typeof w === 'object') {
    if (w.paths && typeof w.paths === 'object') for (const [k, d] of Object.entries(w.paths)) if (/^[a-z]{2,16}$/.test(k) && Number.isFinite(d)) (out.paths || (out.paths = {}))[k] = d | 0;
    const v = w.voyage;
    if (v && typeof v === 'object' && /^[a-z]{2,16}$/.test(v.id) && ISLE[v.from] && ISLE[v.to] && Number.isFinite(v.t0))
      out.voyage = { id: v.id, name: String(v.name || '').slice(0, 60), from: v.from, to: v.to, t0: +v.t0, out: v.out ? 1 : 0, dark: v.dark ? 1 : 0 };
    if (Number.isFinite(w.dark)) out.dark = w.dark | 0;
  }
  return out;
};

// ───────────────────────────── star paths (Phase 9: the Wayfinder milestones of the carved stones) ─────────────────────────────
// The old fisher at Gullhaven (an existing townsperson, docs/drafts/phase7-wayfinder.md section 2) has a word for each path sailed.
export const PATH_LINES = {
  pointers: 'Keep the stack in the notch when you come in. If it slides out, you have moved off the line.',
  scorpion: 'You held her on the rising star and the cays came up where the stone said. That is the whole of it.',
  twins: 'The twins come up together, and the ring comes up after them. You waited for the right one.',
  cross: 'The Cross stands up only a little while. You took your line from it and kept it after it went.',
  sickle: 'You let the lion\'s heart go down ahead of you and found the mountain behind it. Good.',
  crane: 'The crane rises over the broken cliff. Not many sail that leg without a compass.',
};
// The stones' own names (carvings.js CARVINGS), kept here so the journal can name a path without importing the stones' meshes.
export const PATH_NAMES = { pointers: 'The Pointers stone', scorpion: 'The Scorpion stone', twins: 'The Twins stone', cross: 'The Cross stone', sickle: 'The Sickle stone', crane: 'The Crane stone' };
export const DARK_LINE = 'You went out after dark and came to the right shore. Now you know the stars will take you.';
/** One step of the star path you are on (pure; wayfinder.update calls it every half second in Wayfinder mode).
 *  g: state.g.wayfind. at: { x, z, hour, now } with now in game days. Returns null, { kind: 'lapsed', id } when the path ran out
 *  of days, or { kind: 'sailed', id, name, to, dark, firstDark, all } when you made landfall at the island cut on the stone. */
export function pathStep(g, { x, z, hour, now }, islands = ISLE, total = 6) {
  const v = g && g.voyage; if (!v) return null;
  if (!(now - v.t0 <= WAYFINDER.pathDays)) { g.voyage = null; return { kind: 'lapsed', id: v.id }; }
  const F = islands[v.from], T = islands[v.to]; if (!F || !T) { g.voyage = null; return null; }
  if (Math.hypot(F.x - x, F.z - z) - F.r > WAYFINDER.landfallPad + WAYFINDER.pathClear) { v.out = 1; if (nightAt(hour) > 0.5) v.dark = 1; }
  if (!v.out || Math.hypot(T.x - x, T.z - z) - T.r > WAYFINDER.landfallPad) return null;
  const day = Math.floor(now);
  const paths = g.paths || (g.paths = {}), again = paths[v.id] != null;
  if (!again) paths[v.id] = day;
  const firstDark = !!v.dark && !Number.isFinite(g.dark);
  if (firstDark) g.dark = day;
  g.voyage = null;
  return { kind: 'sailed', id: v.id, name: v.name, to: v.to, dark: !!v.dark, firstDark, again, all: !again && Object.keys(paths).length >= total };
}
/** Start the path of a stone you have just read (Wayfinder mode only; reading it again starts it again from now). */
export function beginPath(g, c, now) {
  if (!g || !c || !ISLE[c.from] || !ISLE[c.to]) return null;
  g.voyage = { id: c.id, name: String(c.name || ''), from: c.from, to: c.to, t0: now, out: 0, dark: 0 };
  return g.voyage;
}

// ───────────────────────────── the game side ─────────────────────────────
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MAP_LINE = 'Wayfinder: your position is not shown. Read the sun, the stars, the swell and the land.';

export function createWayfinder({ state, modes, compass = null, map = null, boat = null, player = null, weather = null, journal = null, menu = null, uiOpen = () => false } = {}) {
  const on = () => !!(modes && modes.isWayfinder);
  const W = () => (state.g.wayfind = state.g.wayfind && state.g.wayfind.land ? state.g.wayfind : migrateWayfind(state.g.wayfind));
  // ---- the instruments: wrapped so a night voyage that ends does not bring them back in this mode
  let wantC = false, wantM = false, wantMText = '';
  const cSet = compass && compass.setBlind ? compass.setBlind.bind(compass) : null;
  const mSet = map && map.setBlind ? map.setBlind.bind(map) : null;
  if (cSet) compass.setBlind = (v) => { wantC = !!v; cSet(wantC || on()); };
  if (mSet) map.setBlind = (v, text = '') => { wantM = !!v; wantMText = wantM ? text : ''; mSet(wantM || on(), wantM ? wantMText : on() ? MAP_LINE : ''); };
  function apply() {
    if (cSet) cSet(wantC || on());
    if (mSet) mSet(wantM || on(), wantM ? wantMText : on() ? MAP_LINE : '');
    if (on() && state.g.waypoint) state.g.waypoint = null;   // a waypoint from before is no use without the strip
  }
  state.on('mode', apply); state.on('load', apply); apply();

  // ---- reading the signs (U at sea, not on a night voyage: that U takes a star fix)
  const v = { x: 0, y: 0, z: 0, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } };
  const known = (id) => id === 'home' || !!(map && map.isFound && map.isFound(id));
  // the signs are read against the boat's bow, so only aboard (at the helm, at a station or standing on deck)
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew' || (player.mode === 'walk' && player.position && Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < 6);
  function read() {
    const p = boat.position, ws = weather && weather.state ? weather.state : {};
    const hour = state.hour();
    keyDirAt(hour, v);
    return readSigns({ x: p.x, z: p.z, heading: boat.heading, hour, windDir: ws.wind ? ws.wind.dir : 0, wave: Number.isFinite(ws.wave) ? ws.wave : 1, cloud: ws.cloud || 0, fog: ws.fog || 0, light: v, known });
  }
  let lastRead = -1e9;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  function show() {
    if (now() - lastRead < WAYFINDER.readEvery) return null;
    lastRead = now();
    if (!aboard()) { if (journal && journal.toast) journal.toast('Read the signs from the boat: they are told against her bow.', 4); return null; }
    const lines = read();
    if (journal && journal.toast) journal.toast(`<b>The signs</b><br>${lines.map((l) => esc(l.text)).join('<br>')}`, 9);
    return lines;
  }
  const onKey = (e) => {
    if (!isAction(e, 'starFix') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !on() || state.paused || uiOpen()) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    const sv = getStarVoyage();
    if (sv && sv.job && sv.job()) return;   // the night voyage's U (a star fix) wins
    show();
  };

  // ---- landfalls made without a compass
  const nowDays = () => (state.g.day | 0) + ((((state.hour() % 24) + 24) % 24) / 24);
  state.on('carving', (c) => { if (on() && c && c.id) beginPath(W(), c, nowDays()); });
  function sailed(r) {
    if (!journal || !journal.toast) return;
    const to = ISLE[r.to] ? ISLE[r.to].name : '';
    if (r.again) { journal.toast(`<b>Star path sailed again</b><br>${esc(r.name)}, to ${esc(to)}.`, 5); return; }
    let h = `<b>Star path sailed: ${esc(r.name)}</b><br>To ${esc(to)} by the stars. Old fisher, Gullhaven: \u201c${esc(PATH_LINES[r.id] || 'You read the stone and sailed it.')}\u201d`;
    if (r.firstDark) h += `<br><b>A line through dark.</b> \u201c${esc(DARK_LINE)}\u201d`;
    if (r.all) h += '<br>All six star paths are sailed.';
    journal.toast(h, 12);
  }
  function update() {
    if (!on() || !boat || state.paused) return;
    const p = player && player.mode !== 'helm' && player.mode !== 'crew' ? player.position : boat.position, g = W();
    const r = pathStep(g, { x: p.x, z: p.z, hour: state.hour(), now: nowDays() });
    if (r && r.kind === 'sailed') { sailed(r); state.emit('change'); }
    else if (r && r.kind === 'lapsed') { if (journal && journal.toast) journal.toast(`<b>Star path run out</b><br>${esc(PATH_NAMES[r.id] || 'The star path')} is no longer on: read the stone again to sail it.`, 6); state.emit('change'); }
    for (const I of ISLANDS) {
      if (I.id === 'home' || g.land[I.id]) continue;
      if (Math.hypot(I.x - p.x, I.z - p.z) < I.r + WAYFINDER.landfallPad) {
        g.land[I.id] = state.g.day | 0;
        if (journal && journal.toast) journal.toast(`<b>Landfall: ${esc(I.name)}</b><br>Found without a compass. It is in your journal, under Wayfinding.`, 6);
        state.emit('change');
      }
    }
  }
  state.on('load', () => { state.g.wayfind = migrateWayfind(state.g.wayfind); });

  // ---- the journal page
  const F = wayfindingFacts();
  const page = { id: 'wayfind', label: 'Wayfinding', count: () => [Object.keys(W().land).length, ISLANDS.length - 1],
    html: () => {
      const g = W(), got = ISLANDS.filter((I) => I.id !== 'home' && g.land[I.id]);
      return `<div class="twj-page"><h3>Wayfinding</h3>
        <p>Here the sun comes up in the ${F.rise} and goes down in the ${F.set}. Around midday it stands in the ${F.noon}. A high sun gives no direction.</p>
        <p>At night Polaris stands due north, about ${F.polaris} degrees above the horizon, all night and all year. The Pole Star chart shows how to find it.</p>
        <p>The long swell runs with the wind. Most days the trade wind and its swell come from the ${F.swell}. A swell holds its direction for hours, so keep it at the same place on the hull.</p>
        <p>Seabirds fly out to sea at dawn and home to land at dusk, and fish near land by day. A high island shows from far off; a low cay only when you are close.</p>
        <p>${on() ? 'Press U at sea to read the signs around you.' : 'In Wayfinder mode, press U at sea to read the signs around you.'}</p>
        <p>Tavari star-path stones read: ${Object.keys((state.g.carvings && typeof state.g.carvings === 'object') ? state.g.carvings : {}).length} of 6. Each stands on the shore you leave from and shows the star to steer by.</p>
        <p>Star paths sailed: ${Object.keys(g.paths || {}).length} of 6${g.paths && Object.keys(g.paths).length ? ` (${Object.entries(g.paths).map(([k, d]) => `${esc(PATH_NAMES[k] || k)}, day ${d}`).join('; ')})` : ''}. Read a stone in Wayfinder mode, then sail its leg within ${WAYFINDER.pathDays} days and make landfall at the island cut on it.${Number.isFinite(g.dark) ? ` A line through dark: sailed by night on day ${g.dark}.` : ''}${g.voyage ? ` On the way now: ${esc(g.voyage.name)}.` : ''}</p>
        <p>Landfalls made without a compass: ${got.length ? got.map((I) => `${esc(I.name)} (day ${g.land[I.id]})`).join(', ') : 'none yet'}.</p></div>`;
    } };
  if (journal && journal.addPage) journal.addPage(page);
  if (menu && Array.isArray(menu.extras)) menu.extras.push({ label: 'Show the compass again', sub: 'Turns this Wayfinder game into a Normal one, for good.', show: (vw) => vw === 'pause' && on(),
    run: () => { if (modes.setMode('normal')) apply(); if (menu.refresh) menu.refresh(); } });

  let timer = null;
  if (typeof window !== 'undefined') { window.addEventListener('keydown', onKey); timer = setInterval(update, 500); }
  return { read, show, update, apply, get on() { return on(); }, page, facts: F,
    dispose() { if (timer) clearInterval(timer); if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey); } };
}
