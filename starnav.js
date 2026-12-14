// Tidewright: star navigation. Star chart pages in the journal that teach the navigation stars, and the constellation
// overlay on the night sky (K).
//
//   const starnav = createStarNav({ state, stars, journal, camera });     // after createStars and createJournal; nothing else to call
//
// Charts are found, not given: the lighthouse keeper's chart (the Pole Star with its Pointers, and the Southern Cross)
// comes with the Lantern Cays lighthouse once its door is open; Old Tam's talk at the Gull and Anchor teaches Orion (first
// rumour) and Scorpius (second). The module only reads what those features already save (state.g.light, state.g.town)
// about once a second; it does not change them. Its own save is state.g.starnav = { c: { chartId: 1 }, on: 0 | 1 }.
// (cons: what the overlay draws; draw: what the chart drawing shows, where that is less.)
// The chart drawings are made from the real catalogue (stars-data.js), north up and east to the left, as the sky looks;
// every number in the text (heights, bearings) is worked out from the catalogue and the game's latitude.
// The overlay draws only the constellations of the charts you have found (stars.setConstellationFilter).
// Sextant reading: while the overlay is on, a small ring marks the middle of the view; bring a named star or a planet into
// it and its name, height above the horizon and bearing are shown (read five times a second from stars.altAz).
import { STARS, NAMED, LINES } from './stars-data.js';
import { LATITUDE_DEG } from './stars.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

const D2R = Math.PI / 180;
const eq = (i) => { const ra = STARS[i * 4] * D2R, de = STARS[i * 4 + 1] * D2R; return [Math.cos(de) * Math.cos(ra), Math.cos(de) * Math.sin(ra), Math.sin(de)]; };
const sep = (a, b) => { const p = eq(a), q = eq(b); return Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) / D2R; };
const dec = (name) => STARS[NAMED[name] * 4 + 1];
/** Bearing (degrees from north) where a star of this declination rises; it sets at 360 minus that. null if it never rises or never sets. */
export const riseBearing = (decDeg, lat = LATITUDE_DEG) => { const c = Math.sin(decDeg * D2R) / Math.cos(lat * D2R); return Math.abs(c) > 1 ? null : Math.acos(c) / D2R; };
/** Height (degrees) of a star as it crosses the meridian (its highest), seen from the game's latitude; negative means it stays below the horizon. */
export const topHeight = (decDeg, lat = LATITUDE_DEG) => 90 - Math.abs(lat - decDeg);
const CARD16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east', 'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
const card = (b) => CARD16[Math.round(b / 22.5) % 16];
const r0 = (v) => Math.round(v);

// The pointer facts, measured on the catalogue so the lessons are true of the sky that is drawn.
const POINTER = (() => {   // Merak -> Dubhe carried on about five times reaches Polaris
  const m = NAMED.Merak, d = NAMED.Dubhe, p = NAMED.Polaris;
  return { step: sep(m, d), reach: sep(d, p), times: sep(d, p) / sep(m, d), off: 180 - Math.acos((Math.cos(sep(m, p) * D2R) - Math.cos(sep(m, d) * D2R) * Math.cos(sep(d, p) * D2R)) / (Math.sin(sep(m, d) * D2R) * Math.sin(sep(d, p) * D2R))) / D2R };
})();
const CROSS = (() => {   // Gacrux -> Acrux carried on about four and a half times reaches the south pole of the sky
  const g = NAMED.Gacrux, a = NAMED.Acrux, len = sep(g, a), toPole = 90 + dec('Acrux');
  return { len, toPole, times: toPole / len };
})();

export const CHARTS = [
  { id: 'north', title: 'The Pole Star and the Pointers', from: 'keeper', cons: ['UMa', 'UMi'], label: ['Polaris', 'Dubhe', 'Merak', 'Kochab'], pointer: ['Merak', 'Dubhe', 'Polaris'],
    text: () => `Find the Big Dipper: seven stars shaped like a ladle. The two at the front of the bowl, Merak and Dubhe, are the Pointers. Carry the line from Merak through Dubhe on about ${POINTER.times.toFixed(0)} times its own length and you land on Polaris, the Pole Star. It stays put all night while the sky turns round it, and it stands due north. Its height above the horizon is your latitude: here about ${LATITUDE_DEG} degrees, two fists at arm's length. Sail north and it climbs, sail south and it sinks.` },
  { id: 'cross', title: 'The Southern Cross', from: 'keeper', cons: ['Cru', 'Cen'], draw: ['Cru'], label: ['Acrux', 'Gacrux', 'Mimosa', 'Hadar', 'Rigil Kentaurus'], pointer: ['Gacrux', 'Acrux'],
    text: () => `Four bright stars in a small kite, low over the southern horizon, with the two bright stars of the Centaur, Hadar and Rigil Kentaurus, following to its east. From these waters the Cross never climbs far: its foot, Acrux, tops out only ${r0(topHeight(dec('Acrux')))} degrees up, so you need a clear horizon. When the Cross stands upright it is due south of you. Its long bar, from Gacrux at the top to Acrux at the foot, points on to the south pole of the sky, ${r0(CROSS.toPole)} degrees beyond and below the horizon here.` },
  { id: 'orion', title: 'Orion and his belt', from: 'tavern', cons: ['Ori'], label: ['Betelgeuse', 'Rigel', 'Mintaka', 'Alnilam', 'Alnitak', 'Bellatrix', 'Saiph'], pointer: null,
    text: () => `The hunter: red Betelgeuse at one shoulder, blue-white Rigel at the opposite foot, and three stars in a short straight row for his belt. The belt is a compass. Mintaka, the first belt star to rise, sits on the equator of the sky, so it comes up due east and goes down due west, from anywhere on the sea. Meet the belt as it rises and you know east. Carry the line of the belt on from Mintaka past the other two and it leads to Sirius, the brightest star of all, which rises at ${r0(riseBearing(dec('Sirius')))} degrees, ${card(riseBearing(dec('Sirius')))}.` },
  { id: 'scorpius', title: 'The Scorpion', from: 'tavern', cons: ['Sco'], label: ['Antares', 'Shaula'], pointer: null,
    text: () => `A long hook of stars with red Antares for its heart and a curled tail ending in the sting, Shaula. The Scorpion keeps the opposite side of the sky to Orion: as it rises in the south-east, Orion is going down in the west. Antares rises at ${r0(riseBearing(dec('Antares')))} degrees, ${card(riseBearing(dec('Antares')))}, and sets at ${r0(360 - riseBearing(dec('Antares')))}, ${card(360 - riseBearing(dec('Antares')))}, every night it is up. A star rises and sets at the same points all year: keep one on your bow as it rises and you hold a course without a compass.` },
];
const SOURCE = {
  keeper: { how: 'From the keeper\'s chart in the Lantern Cays lighthouse.', hint: 'Not found yet. The keeper of the Lantern Cays light kept a star chart in the tower. Get the door open.' },
  tavern: { how: 'From Old Tam at the Gull and Anchor.', hint: 'Not found yet. Old Tam at the Gull and Anchor in Gullhaven talks about the stars when someone buys him a drink.' },
};

/** The chart drawing: the constellations' real stars and lines, centred, north up, east to the left. */
export function chartSVG(chart, known = true) {
  const ids = new Set(); for (const c of chart.draw || chart.cons) for (const i of LINES[c] || []) ids.add(i);
  for (const n of [...chart.label, ...(chart.pointer || [])]) if (NAMED[n] !== undefined) ids.add(NAMED[n]);
  let cx = 0, cy = 0, cz = 0; for (const i of ids) { const v = eq(i); cx += v[0]; cy += v[1]; cz += v[2]; }
  const cl = Math.hypot(cx, cy, cz); cx /= cl; cy /= cl; cz /= cl;
  // tangent plane at the centre: east = pole x centre, north = centre x east (stereographic, so shapes are kept)
  let ex = -cy, ey = cx, ez = 0; const el = Math.hypot(ex, ey) || 1; ex /= el; ey /= el;
  const nx = cy * ez - cz * ey, ny = cz * ex - cx * ez, nz = cx * ey - cy * ex;
  const pr = (i) => { const v = eq(i), k = 2 / (1 + v[0] * cx + v[1] * cy + v[2] * cz); return [-(v[0] * ex + v[1] * ey + v[2] * ez) * k, -(v[0] * nx + v[1] * ny + v[2] * nz) * k]; };   // east left, north up (y grows downward)
  const P = new Map(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const i of ids) { const p = pr(i); P.set(i, p); x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const W = 320, H = 200, pad = 26, sc = Math.min((W - 2 * pad) / Math.max(1e-6, x1 - x0), (H - 2 * pad) / Math.max(1e-6, y1 - y0));
  const X = (p) => (W / 2 + (p[0] - (x0 + x1) / 2) * sc).toFixed(1), Y = (p) => (H / 2 + (p[1] - (y0 + y1) / 2) * sc).toFixed(1);
  let out = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${known ? 'Star chart: ' + chart.title : 'A star chart you have not found'}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${H}" rx="8" fill="#06131f"/>`;
  if (!known) return out + `<text x="${W / 2}" y="${H / 2 + 6}" text-anchor="middle" fill="#5d7f96" font-size="18">?</text></svg>`;
  for (const c of chart.draw || chart.cons) { const L = LINES[c] || []; for (let q = 0; q < L.length; q += 2) { const a = P.get(L[q]), b = P.get(L[q + 1]); out += `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="#4f7fa8" stroke-width="1.2" stroke-linecap="round"/>`; } }
  if (chart.pointer) for (let q = 0; q + 1 < chart.pointer.length; q++) { const a = P.get(NAMED[chart.pointer[q]]), b = P.get(NAMED[chart.pointer[q + 1]]); out += `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="#ffd27a" stroke-width="1.4" stroke-dasharray="5 4" stroke-linecap="round"/>`; }
  for (const i of ids) { const p = P.get(i), mag = STARS[i * 4 + 2], bv = STARS[i * 4 + 3]; out += `<circle cx="${X(p)}" cy="${Y(p)}" r="${Math.max(1.2, 4.4 - 0.95 * mag).toFixed(1)}" fill="${bv > 1.2 ? '#ffb38a' : bv > 0.6 ? '#ffe9c4' : bv < 0 ? '#cfe2ff' : '#ffffff'}"/>`; }
  for (const n of chart.label) { const i = NAMED[n]; if (i === undefined) continue; const p = P.get(i), right = +X(p) < W - 70; out += `<text x="${(+X(p) + (right ? 8 : -8)).toFixed(1)}" y="${(+Y(p) + 4).toFixed(1)}" text-anchor="${right ? 'start' : 'end'}" fill="#eaf7ff" font-size="11">${n}</text>`; }
  return out + `<text x="${W - 8}" y="14" text-anchor="end" fill="#7fa3bd" font-size="10">north up, east left</text></svg>`;
}

const CSS = `
.twsn-intro { margin: 0 0 .7em; color: #a9cbe0; font-size: .92em; line-height: 1.45; }
.twsn-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22em), 1fr)); gap: .7em; }
.twsn-chart { background: rgba(255,255,255,0.05); border-radius: 8px; padding: .6em .7em .7em; min-width: 0; }
.twsn-chart svg { display: block; width: 100%; height: auto; border-radius: 8px; }
.twsn-chart h3 { margin: .5em 0 .2em; font-size: 1em; font-weight: 600; color: #eaf7ff; }
.twsn-chart p { margin: 0; color: #cfe3f0; font-size: .88em; line-height: 1.5; }
.twsn-chart small { display: block; margin-top: .45em; color: #a9cbe0; font-size: .8em; }
.twsn-chart.unk h3 { color: #a9cbe0; font-weight: 500; }
.twsn-chart.unk p { color: #a9cbe0; }
.twsn-ring { position: fixed; left: 50%; top: 50%; width: 34px; height: 34px; margin: -17px 0 0 -17px; border: 1.5px solid rgba(234,247,255,0.55); border-radius: 50%; z-index: 5; pointer-events: none; display: none; }
.twsn-read { position: fixed; left: 50%; top: calc(50% + 30px); transform: translateX(-50%); z-index: 5; pointer-events: none; display: none; max-width: calc(100vw - 32px); padding: .35em .7em; border-radius: 8px;
  background: rgba(6,19,31,0.78); color: #eaf7ff; font: 500 14px/1.35 system-ui, sans-serif; text-align: center; }
.twsn-read b { color: #ffd27a; font-weight: 600; }
`;
let current = null;
/** The star navigation module made by createStarNav (for tests and other modules), or null. */
export const getStarNav = () => current;

export function createStarNav({ state, stars, journal = null, camera = null, uiOpen = () => false }) {
  if (typeof document !== 'undefined' && !document.getElementById('twsn-css')) { const st = document.createElement('style'); st.id = 'twsn-css'; st.textContent = CSS; document.head.appendChild(st); }
  const G = () => { let g = state.g.starnav; if (!g || typeof g !== 'object') g = state.g.starnav = {}; if (!g.c || typeof g.c !== 'object') g.c = {}; return g; };
  const has = (id) => !!G().c[id];
  const known = () => CHARTS.filter((c) => has(c.id));
  const knownCons = () => known().flatMap((c) => c.cons);
  // With no chart the overlay is off and the stars' own lines stay whole (stars.setConstellations still draws them all).
  function applyOverlay() { const on = !!G().on && known().length > 0; stars.setConstellationFilter(known().length ? knownCons() : null); stars.setConstellations(on); return on; }
  /** Give the player a chart (id from CHARTS). Returns true if it is new. */
  function unlock(id, quiet = false) {
    const c = CHARTS.find((q) => q.id === id); if (!c || has(id)) return false;
    G().c[id] = 1;
    if (!quiet && journal && journal.toast) journal.toast(`<b>Star chart: ${c.title}</b><br>It is in your journal (J), under Star charts. Press K under a night sky to draw it on the stars.`, 7);
    applyOverlay();
    return true;
  }
  let lastSig = '';
  /** Reads what the lighthouse and the tavern have saved and hands out the charts they carry. */
  function poll() {
    const L = state.g.light, T = state.g.town, heard = T && T.r && Array.isArray(T.r.heard) ? T.r.heard.length : 0;
    if (L && typeof L === 'object' && (L.door || L.lit)) { unlock('north'); unlock('cross'); }
    if (heard >= 1) unlock('orion');
    if (heard >= 2) unlock('scorpius');
    const sig = known().map((c) => c.id).join() + (G().on ? '+' : '-'); if (sig !== lastSig) { lastSig = sig; applyOverlay(); }   // a save loaded later, or a chart given by another module
  }
  /** Constellation overlay on or off (K). Returns { ok, on, text }. */
  function toggle(force) {
    if (!known().length) return { ok: false, on: false, text: 'You have no star charts yet. The lighthouse keeper kept one, and Old Tam in Gullhaven knows the stars.' };
    G().on = (force === undefined ? !G().on : !!force) ? 1 : 0;
    const on = applyOverlay();
    return { ok: true, on, text: on ? 'Constellations on: the ones on your star charts are drawn on the night sky.' : 'Constellations off.' };
  }
  const page = { id: 'stars', label: 'Star charts', count: () => [known().length, CHARTS.length],
    html: () => `<div class="twj-page"><p class="twsn-intro">The night sky here is the real one. Polaris stands due north, every star rises and sets at the same points all year, and the planets wander among them. Charts you find teach you the stars to steer by. Press K under a night sky to draw the constellations you have learned${G().on && known().length ? ' (on now)' : ''}. While they are drawn, bring a named star or a planet into the ring in the middle of the view to read its height above the horizon and its bearing, as a sextant would.</p><div class="twsn-list">${CHARTS.map((c) => {
      const k = has(c.id), S = SOURCE[c.from];
      return `<div class="twsn-chart${k ? '' : ' unk'}" data-chart="${c.id}">${chartSVG(c, k)}<h3>${k ? c.title : 'A star chart'}</h3><p>${k ? c.text() : S.hint}</p>${k ? `<small>${S.how}</small>` : ''}</div>`;
    }).join('')}</div></div>` };
  if (journal && journal.addPage) journal.addPage(page);

  const onKey = (e) => {
    if (!isAction(e, 'stars') || e.repeat || e.ctrlKey || e.metaKey || e.altKey || state.paused || uiOpen()) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    api.press();
  };
  // sextant reading
  const SIGHT_DEG = 2.5, SIGHT_MAG = 3.2;   // how near the middle of the view, and how faint a named star may be
  const sightStars = Object.keys(NAMED).filter((n) => STARS[NAMED[n] * 4 + 2] <= SIGHT_MAG);
  let ring = null, readEl = null, sightV = null, lastRead = '';
  if (typeof document !== 'undefined') {
    ring = document.createElement('div'); ring.className = 'twsn-ring'; ring.setAttribute('aria-hidden', 'true'); document.body.appendChild(ring);
    readEl = document.createElement('div'); readEl.className = 'twsn-read'; document.body.appendChild(readEl);
  }
  /** What is in the middle of the view: { name, alt, az, text } for the nearest named star or planet within the ring, or null. dir = unit view direction (x east, y up, -z north). */
  function sight(dir) {
    if (!(stars.stats.visible > 0) || stars.stats.starK < 0.2) return null;
    const lim = Math.cos(SIGHT_DEG * D2R); let best = null, bd = lim;
    for (const p of stars.planets) { const d = p.dir.x * dir.x + p.dir.y * dir.y + p.dir.z * dir.z; if (d > bd && p.alt > 0) { bd = d; best = { name: p.name, alt: p.alt, az: p.az, planet: true }; } }
    for (const n of sightStars) {
      const v = sightV = stars.dirOf(n, sightV || undefined), d = v.x * dir.x + v.y * dir.y + v.z * dir.z;
      if (d > bd && v.y > 0) { bd = d; const a = stars.altAz(n); best = { name: n, alt: a.alt, az: a.az, planet: false }; }
    }
    if (best) best.text = `<b>${best.name}</b>${best.planet ? ' (planet)' : ''}: ${best.alt.toFixed(1)} degrees above the horizon, bearing ${String(r0(best.az) % 360).padStart(3, '0')} (${card(best.az)})`;
    return best;
  }
  function sextant() {
    if (!ring) return;
    const show = !!G().on && known().length > 0 && stars.stats.visible > 0 && stars.stats.starK >= 0.2 && !state.paused && !(journal && journal.isOpen);
    ring.style.display = show ? 'block' : 'none';
    let r = null;
    if (show && camera) { const e = camera.matrixWorld.elements, l = Math.hypot(e[8], e[9], e[10]) || 1; r = sight({ x: -e[8] / l, y: -e[9] / l, z: -e[10] / l }); }
    const t = r ? r.text : '';
    if (t !== lastRead) { lastRead = t; readEl.innerHTML = t; readEl.style.display = t ? 'block' : 'none'; }
  }
  let timer = null, timer2 = null;
  if (typeof window !== 'undefined') { window.addEventListener('keydown', onKey); timer = setInterval(poll, 1000); timer2 = setInterval(sextant, 200); }
  poll(); applyOverlay();
  const api = { charts: CHARTS, has, known: () => known().map((c) => c.id), unlock, poll, toggle, page, sight, sextant, get reading() { return lastRead; },
    /** What the K key does: toggle the overlay and say so (hud.js: the touch button). */
    press() { const r = toggle(); if (journal && journal.toast) journal.toast(r.text, 3.5); return r; },
    /** True while stars can be seen (night, clear enough, not under water). */
    get night() { return stars.stats.visible > 0 && stars.stats.starK >= 0.2; }, get on() { return !!G().on && known().length > 0; },
    dispose() { if (timer) clearInterval(timer); if (timer2) clearInterval(timer2); if (ring) ring.remove(); if (readEl) readEl.remove(); if (typeof window !== 'undefined') window.removeEventListener('keydown', onKey); if (current === api) current = null; } };
  current = api;
  return api;
}
