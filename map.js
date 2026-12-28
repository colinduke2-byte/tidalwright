// Tidewright map: a full-screen chart of the whole 16 km world on the M key (and a small button for touch).
// createMap({ world, state, boat, player, market, net, camera, canOpen, onOpen, onClose, buttonParent })
//   -> { update(dt), open(), close(), isOpen, ... }
//
// What it draws (north is up: -z is up the page, +x is right, so left and right turns look right):
//  - the open sea as a flat colour, a faint graticule, the world edge;
//  - each island as a real outline. Once an island is discovered the map samples world.groundAt over a box around it
//    (a few rows per frame, never the whole world), paints land and shelf into a small cached canvas and traces the coast with
//    marching squares. Until world.groundAt returns land there (or if it never does) an atlas circle with a wobbly coast is
//    drawn instead, and the real sample is tried again every few seconds;
//  - sea zones (atlas ZONES) as soft tints with a label, once you have been in them;
//  - fog of war over everything unexplored, soft edged; you and your boat reveal a disc as you move;
//  - you and your boat with heading, friends in a co-op game, the waypoint with distance and bearing, a scale bar.
// Discovery: an island within about 2.5 km of you (or the boat) is found: toast "You found Palm Ring. <short note>", its name
// appears on the map and the fog is lifted over it. The first time you enter a zone: toast with the zone's name.
//
// Saving: state.g.explored = "e2:50:8000:<runs>;i=<found islands>;z=<seen zones>" where runs are run lengths (base 36) of the
// 50 m fog grid, so a long voyage is a few hundred bytes. The old "e1" format (3.2 km grid) still loads.
// Waypoint: state.g.waypoint = { x, z } or null at home; away it carries its region and an origin mark (worldchart-rules.js
// markWaypoint, Phase 12 3.1), so one set on the open sea marks the same water after the origin shifts. Charts bought at the market
// (charts.js, state.g.charts) are re-applied on load; a far region's chart when you first come into that region.
import { turns } from './reward-turns.js';
import { PALETTES } from './character.js';
import { createEdgeMarker } from './boat-marker.js';
import { islands as regionIslands, zones as regionZones, zoneAt, inShape, REGION, worldId, onWorldChange } from './region.js';   // Phase 11 (2.5): the current region's chart
import { worldOf } from './oneworld.js';
import { CHART } from './places.js';   // the map's square: its middle and half its side
import { CHARTS, chartById } from './charts.js';
import { FLY } from './fly-rules.js';   // the wading limit of the fly rod (the hint on the flats)
import * as THREE from 'three';
import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys
import { UI_SCALE_CSS, scalePx, keysKnown } from './ui-style.js';   // the panels' shared size rule
import { here, atHome } from './regiongate.js';   // Phase 11 (2.2): the home pins and places show only in the home sea
import { frameBudget } from './lod.js';   // the frame's one build ledger
import { ORIGIN } from './origin.js';   // Phase 12 (3.1): the waypoint's origin mark
import { markWaypoint, waypointHere } from './worldchart-rules.js';

// The fog grid is the same size in every region (the home sea's 16 km square; a package's `half` is 8000 too). Each region has a
// grid, found islands and seen zones of its own (2.5): the home sea's are saved in state.g.explored as before, another region's in
// state.g.chart.regions[id].explored (save v3), the open sea's nowhere (it has no chart).
const HALF = CHART.half, MX = CHART.x, MZ = CHART.z, CELL = 50, NC = (HALF * 2) / CELL;      // 320 x 320 fog cells
const REVEAL_SEA = 300, REVEAL_FOOT = 130;                       // metres revealed around the boat and around you on foot
const SIGHT = 2500;                                              // an island this close to its shore is found
const HEAD = MX || MZ ? `e3:${CELL}:${HALF}:${MX}:${MZ}:` : `e2:${CELL}:${HALF}:`;   // e3 (the one connected sea): with the middle of the square; an e2 string of the old home map is read into it
const ACCENT = '#ffd27a', INK = '#eaf7ff', QUIET = '#a9cbe0', DARK = 'rgba(8,30,46,0.88)', WAYPOINT = '#ff8e72';
const FOG = [17, 56, 82];              // sea nobody has charted yet: deep blue chart paper, not black
const PAPER = '#0c2c42';               // the table round the chart
const SEA_FLAT = '#15466f';
const CARD8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const ZONE_NAMES = { 'deep-north': 'The trench', 'deep-west': 'The western deep', kelp: 'Kelp forest', wrecks: 'Wreck field', 'reef-home': 'Home reef',
  'reef-atoll': 'Palm Ring reef', 'reef-cays': 'Lantern Cays reef', 'flats-mangrove': 'Seagrass flats' };
const KIND_NAMES = { reef: 'Reef', kelp: 'Kelp forest', wreck: 'Wreck field', deep: 'Deep water', flats: 'Seagrass flats' };
const zoneName = (Z) => ZONE_NAMES[Z.id] ?? KIND_NAMES[Z.kind] ?? 'Open sea';
// The kelp forest is the one cold-water zone (the home sea is Caribbean; seals, sea lions and kelp live only there): its chart
// label and the line on finding it say so.
const COLD_KINDS = new Set(['kelp']);
const zoneTitle = (Z) => (COLD_KINDS.has(Z.kind) ? `${zoneName(Z)}, cold water` : zoneName(Z));
const ZSTYLE = {
  reef:  { fill: 'rgba(255,196,140,0.13)', line: 'rgba(255,214,160,0.62)', text: '#ffe2bd' },
  kelp:  { fill: 'rgba(80,190,100,0.20)',  line: 'rgba(150,230,150,0.62)', text: '#c8f2c0' },
  wreck: { fill: 'rgba(200,180,230,0.16)', line: 'rgba(215,200,240,0.62)', text: '#e4d8f6' },
  deep:  { fill: 'rgba(0,6,20,0.36)',      line: 'rgba(120,150,210,0.5)',  text: '#b9cdf0' },
  flats: { fill: 'rgba(170,230,150,0.18)', line: 'rgba(200,240,170,0.62)', text: '#e0f4c6' },
};
// fallback island look by kind: [shelf, land, inner]
const KSTYLE = { home: ['#7fdcd6', '#efdca8', '#7cb96c'], atoll: ['#8be6d8', '#f0e0b0', '#7cb96c'], volcano: ['#4aa0c0', '#5a5450', '#8d7a6c'], mangrove: ['#5aa88c', '#7c8a5a', '#4f7a48'],
  cliffs: ['#6fcfd2', '#e9e6dc', '#7cb96c'], cays: ['#8be6d8', '#f1e2b4', '#f1e2b4'], kelprock: ['#4aa0b8', '#8f8a80', '#a8a298'], whalebone: ['#6fcfd2', '#e6d8b0', '#9aa86c'] };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const TAU = Math.PI * 2;
/** Compass bearing in degrees (0 = north = -z, 90 = east = +x) from a to b. */
export const bearingDeg = (ax, az, bx, bz) => (Math.atan2(bx - ax, -(bz - az)) * 180 / Math.PI + 360) % 360;
export const bearingText = (b) => `${String(Math.round(b) % 360).padStart(3, '0')}° ${CARD8[Math.round(b / 45) % 8]}`;
export const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km` : `${Math.round(m / 5) * 5 || Math.round(m)} m`);

/** An island note cut to a short phrase for the discovery toast: the first clause, at most about 70 characters. */
export function shortNote(note) {
  let s = String(note || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').replace(/ ,/g, ',').split(/[;.]/)[0].trim();
  if (s.length > 70) {
    const c = s.lastIndexOf(',', 70);
    if (c > 25) s = s.slice(0, c);
    else { s = s.slice(0, 70); s = s.slice(0, s.lastIndexOf(' ')); while (/ (and|with|of|the|a|an|on|to|in|for|by|can)$/i.test(s)) s = s.replace(/ \w+$/, ''); }
  }
  return s;
}

// ---------- fog grid: one byte per 50 m cell in memory ----------
function createGrid() {
  const cells = new Uint8Array(NC * NC);
  const idx = (x) => Math.floor((x - MX + HALF) / CELL), idz = (z) => Math.floor((z - MZ + HALF) / CELL);
  const api = {
    cells, count: 0, dirty: true,
    has(x, z) { const i = idx(x), j = idz(z); return i >= 0 && j >= 0 && i < NC && j < NC && cells[j * NC + i] === 1; },
    set(x, z) { const i = idx(x), j = idz(z); if (i >= 0 && j >= 0 && i < NC && j < NC && !cells[j * NC + i]) { cells[j * NC + i] = 1; api.count++; api.dirty = true; } },
    reveal(x, z, r) {
      const i0 = idx(x - r), i1 = idx(x + r), j0 = idz(z - r), j1 = idz(z + r); let n = 0;
      for (let j = Math.max(0, j0); j <= Math.min(NC - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NC - 1, i1); i++) {
        const cx = MX - HALF + (i + 0.5) * CELL, cz = MZ - HALF + (j + 0.5) * CELL;
        if (Math.hypot(cx - x, cz - z) <= r + CELL * 0.35 && !cells[j * NC + i]) { cells[j * NC + i] = 1; n++; }
      }
      if (n) { api.count += n; api.dirty = true; }
      return n;
    },
    clear() { cells.fill(0); api.count = 0; api.dirty = true; },
    /** Run lengths (base 36), alternating clear and explored, starting with clear; a trailing clear run is dropped. */
    encodeRuns() {
      const out = []; let run = 0, cur = 0;
      for (let k = 0; k < cells.length; k++) { const v = cells[k]; if (v !== cur) { out.push(run.toString(36)); run = 0; cur = v; } run++; }
      if (cur === 1) out.push(run.toString(36));
      return out.join(',');
    },
    decodeRuns(str) {
      let k = 0, cur = 0;
      for (const tok of str.split(',')) {
        if (!tok) continue;
        const n = parseInt(tok, 36); if (!(n >= 0) || k + n > cells.length) return false;
        if (cur) { cells.fill(1, k, k + n); api.count += n; }
        k += n; cur ^= 1;
      }
      api.dirty = true; return true;
    },
  };
  return api;
}

// ---------- map places from the home island (dock, hut, market ...) ----------
function derivePlaces(world, market) {
  const places = [];
  if (!atHome()) {   // Phase 11 (2.2): away from home only the places marked for this region (regiongate.js here)
    for (const m of world.mapPlaces || []) if (here(m)) places.push({ kind: m.kind || 'landmark', name: m.name, x: m.x, z: m.z, always: !!m.always });
    return places.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
  }
  if (world.dock) places.push({ kind: 'dock', name: 'Dock', x: world.dock.x, z: world.dock.zroot, x2: world.dock.x, z2: world.dock.zend });
  if (world.hut) places.push({ kind: 'hut', name: 'Hut bed', x: world.hut.x, z: world.hut.z });
  if (world.fire) places.push({ kind: 'fire', name: 'Campfire', x: world.fire.x, z: world.fire.z });
  if (world.wreck) places.push({ kind: 'wreck', name: 'Wreck', x: world.wreck.x, z: world.wreck.z });
  if (market && market.stall) places.push({ kind: 'market', name: 'Market', x: market.stall.x, z: market.stall.z });
  for (const m of world.mapPlaces || []) if (here(m)) places.push({ kind: m.kind || 'landmark', name: m.name, x: m.x, z: m.z, always: !!m.always });   // places other modules mark (guides.js, ruins.js); always: shown in unexplored sea too (a rumour)
  return places.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
}
const sigOf = (f) => JSON.stringify(f, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v));

/** Bilinear height at sample coordinates (u, v), where sample i sits at i + 0.5 cells. */
function hAt(h, N, u, v) {
  u = u < 0 ? 0 : u > N - 1 ? N - 1 : u; v = v < 0 ? 0 : v > N - 1 ? N - 1 : v;
  const i = Math.min(N - 2, Math.floor(u)), j = Math.min(N - 2, Math.floor(v)), fx = u - i, fy = v - j, o = j * N + i;
  return (h[o] * (1 - fx) + h[o + 1] * fx) * (1 - fy) + (h[o + N] * (1 - fx) + h[o + N + 1] * fx) * fy;
}
const LEVELS = [0, -2.5, -7, -16];       // coast, then faint depth contours (m below the surface)

// ---------- colours ----------
const SEA = [[0, '#9be8dc'], [1.5, '#6fd3d6'], [4, '#43b3cf'], [9, '#2b84b0'], [17, '#1d5c8c'], [32, '#14395f'], [80, '#0c2340']].map(([d, c]) => [d, hex(c)]);
function seaColor(d, out) {
  let i = 0; while (i < SEA.length - 2 && d > SEA[i + 1][0]) i++;
  const [d0, c0] = SEA[i], [d1, c1] = SEA[i + 1], t = clamp((d - d0) / (d1 - d0), 0, 1);
  out[0] = c0[0] + (c1[0] - c0[0]) * t; out[1] = c0[1] + (c1[1] - c0[1]) * t; out[2] = c0[2] + (c1[2] - c0[2]) * t;
}
const SAND = hex('#efdca8'), WET = hex('#d9c590'), GRASS_L = hex('#a6d27c'), GRASS = hex('#5fa862'), GRASS_D = hex('#437f4f'), ROCK = hex('#9c9688'), FOAM = hex('#fffaf0');
function landColor(h, out) {
  const mix = (a, b, t) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; };
  if (h < 0.5) mix(WET, SAND, h / 0.5);
  else if (h < 1.7) mix(SAND, GRASS_L, sm(1.0, 1.7, h));
  else if (h < 5.5) mix(GRASS_L, GRASS, sm(1.7, 5.5, h));
  else if (h < 8.5) mix(GRASS, GRASS_D, sm(5.5, 8.5, h));
  else mix(GRASS_D, ROCK, sm(8.5, 11.5, h));
}

const CSS = `
.twmap { position: fixed; inset: 0; z-index: 45; display: none; background: #0c2c42; color: #eaf7ff; user-select: none; -webkit-user-select: none;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; touch-action: none; }
.twmap.on { display: block; }
.twmap canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; }
.twmap canvas.drag { cursor: grabbing; }
.twmap .twmap-p { position: absolute; background: rgba(8,30,46,0.72); border-radius: 10px; backdrop-filter: blur(4px); pointer-events: none; }
.twmap .twmap-title { left: max(16px, env(safe-area-inset-left)); top: max(16px, env(safe-area-inset-top)); padding: 10px 14px; max-width: min(380px, calc(100vw - 96px)); }
.twmap .twmap-title h2 { margin: 0 0 2px; font-size: 16px; font-weight: 600; }
.twmap .twmap-title p { margin: 0; font-size: 12.5px; color: #a9cbe0; }
.twmap .twmap-title p:not(.twmap-stat) { max-height: 6em; overflow: hidden; transition: max-height .35s, opacity .35s; }
.twmap.knows .twmap-title:not(:hover) p:not(.twmap-stat) { max-height: 0; opacity: 0; }   /* the key list shows the first times the map is open, then only under the pointer */
.twmap .twmap-title { pointer-events: auto; }
.twmap .twmap-title .twmap-stat { margin-top: 4px; color: #ffd27a; }
.twmap kbd { background: rgba(255,255,255,0.12); color: #eaf7ff; border-radius: 4px; padding: 1px 5px; font: inherit; }
.twmap .twmap-btns { position: absolute; right: max(16px, env(safe-area-inset-right)); top: max(16px, env(safe-area-inset-top)); display: flex; flex-direction: column; gap: 6px; }
.twmap.twmap .twmap-btns .twwc-open { font-size: 11px; }   /* (worldchart.js fixes it at 11 px; it grows with the button) */
.twmap button, .twmap-open { width: 40px; height: 40px; border: 0; border-radius: 10px; background: rgba(8,30,46,0.72); color: #eaf7ff; cursor: pointer;
  display: grid; place-items: center; font: inherit; font-size: 20px; line-height: 1; padding: 0; backdrop-filter: blur(4px); }
.twmap button:hover, .twmap-open:hover { color: #ffd27a; }
.twmap button:focus-visible, .twmap-open:focus-visible { outline: 2px solid #ffd27a; outline-offset: 2px; }
.twmap button svg, .twmap-open svg { width: 20px; height: 20px; }
.twmap .twmap-scale { left: max(16px, env(safe-area-inset-left)); bottom: max(16px, env(safe-area-inset-bottom)); padding: 8px 12px 6px; font-size: 12px; color: #a9cbe0; }
.twmap .twmap-scale i { display: block; height: 6px; border: 2px solid #eaf7ff; border-top: 0; margin-bottom: 3px; box-sizing: content-box; }
.twmap .twmap-compass { right: max(16px, env(safe-area-inset-right)); top: calc(max(16px, env(safe-area-inset-top)) + 288px); width: 84px; height: 84px; border-radius: 50%; display: grid; place-items: center; }
.twmap .twmap-compass svg { width: 76px; height: 76px; }
.twmap .twmap-wait { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 8px 14px; background: rgba(8,30,46,0.72); border-radius: 10px; font-size: 13px; color: #a9cbe0; pointer-events: none; }
.twmap-open { position: fixed; left: max(16px, env(safe-area-inset-left)); top: calc(max(16px, env(safe-area-inset-top)) + 96px); z-index: 11; }
.twmap-open { width: 40PX; height: 40PX; border-radius: 10PX; font-size: 20PX; } .twmap-open svg { width: 20PX; height: 20PX; }   /* the HUD's map button keeps the HUD's size (upper-case PX is not scaled) */
@media (pointer: coarse) { .twmap-open { width: 44px; height: 44px; } }
/* (the panels and buttons grow on a big screen with the shared size rule, scalePx in ui-style.js, in place of a zoom step) */
`;

export function createMap({ world, state, boat, player, market, net, camera, canOpen = () => true, onOpen, onClose, buttonParent } = {}) {
  let grid = createGrid();
  let found = new Set(['home']), seen = new Set(['reef-home']);
  // the chart of each region visited this session: id -> { grid, found, seen }; the current one is in grid, found and seen
  const charts = new Map([[worldId(), { grid, found, seen }]]);
  let chartRegion = worldId();
  const ISLANDS_ = () => regionIslands(), ZONES_ = () => regionZones();
  const openSea = () => !!(REGION.pkg && REGION.pkg.open);
  let placesList = derivePlaces(world, market), placesSig = sigOf(placesList), lastSigCheck = 0;
  const places = () => placesList;
  const listeners = [];

  // ---------- DOM ----------
  const style = document.createElement('style'); style.textContent = UI_SCALE_CSS + scalePx(CSS, /^\.twmap-open/); document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twmap'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Map');
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  root.innerHTML = `<canvas></canvas>
  <div class="twmap-p twmap-title"><h2>Map</h2><p>${coarse ? 'Drag to move, pinch to zoom, tap to place a waypoint.' : '<kbd>Drag</kbd> or arrow keys move · <kbd>Wheel</kbd> or <kbd>+</kbd> <kbd>&minus;</kbd> zoom · <kbd>0</kbd> whole world · <kbd>Click</kbd> place a waypoint, click it again to remove · ' + kbd('M') + ' or ' + kbd('Esc') + ' close'}</p><p class="twmap-stat"></p></div>
  <div class="twmap-btns">
    <button data-a="close" title="Close the map" aria-label="Close the map"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    <button data-a="in" title="Zoom in" aria-label="Zoom in">+</button>
    <button data-a="out" title="Zoom out" aria-label="Zoom out">&minus;</button>
    <button data-a="me" title="Centre on me" aria-label="Centre on me"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="4.5"/><path d="M10 1v4M10 15v4M1 10h4M15 10h4" stroke-linecap="round"/></svg></button>
    <button data-a="world" title="Show the whole world (0)" aria-label="Show the whole world"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4"/></svg></button>
  </div>
  <div class="twmap-p twmap-scale"><i></i><span></span></div>
  <div class="twmap-p twmap-compass"><svg viewBox="-38 -38 76 76" aria-label="Compass, north is up">
    <circle r="31" fill="none" stroke="#a9cbe0" stroke-opacity="0.45"/>
    <path d="M0 -26 L5 0 L-5 0 Z" fill="#ffd27a"/><path d="M0 26 L5 0 L-5 0 Z" fill="#a9cbe0" fill-opacity="0.55"/>
    <path d="M-26 0 L0 -4 L0 4 Z M26 0 L0 -4 L0 4 Z" fill="#a9cbe0" fill-opacity="0.3"/>
    <g font-family="system-ui,sans-serif" font-size="10" text-anchor="middle" dominant-baseline="central">
      <text x="0" y="-33.5" fill="#ffd27a" font-weight="700">N</text><text x="0" y="33.5" fill="#a9cbe0">S</text>
      <text x="33.5" y="0" fill="#a9cbe0">E</text><text x="-33.5" y="0" fill="#a9cbe0">W</text></g></svg></div>
  <div class="twmap-wait" style="display:none">Drawing the chart…</div>`;
  const cv = root.querySelector('canvas'), ctx = cv.getContext('2d');
  const scaleBox = root.querySelector('.twmap-scale'), scaleBar = scaleBox.querySelector('i'), scaleTxt = scaleBox.querySelector('span');
  const waitEl = root.querySelector('.twmap-wait'), statEl = root.querySelector('.twmap-stat');
  document.body.appendChild(root);

  const openBtn = document.createElement('button'); openBtn.className = 'twmap-open'; openBtn.type = 'button'; openBtn.title = 'Map (M)'; openBtn.setAttribute('aria-label', 'Open the map');
  openBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M2.5 4.5l5-1.8 5 1.8 5-1.8v12.8l-5 1.8-5-1.8-5 1.8z"/><path d="M7.5 2.7v12.8M12.5 4.5v12.8"/></svg>';
  (buttonParent || document.body).appendChild(openBtn);
  for (const t of ['pointerdown', 'mousedown', 'dblclick']) openBtn.addEventListener(t, (e) => e.stopPropagation());
  openBtn.addEventListener('click', () => { api.open(); openBtn.blur(); });

  // ---------- islands: lazily sampled outlines ----------
  const recs = new Map();           // island id -> record
  const queue = [];                 // records waiting for sampling
  const _c = [0, 0, 0];
  const SEA_DEEP = [15, 44, 76];
  function recFor(I) {
    let r = recs.get(I.id); if (r) return r;
    const half = I.id === 'home' ? 470 : Math.round(I.r * 1.7), N = clamp(Math.round(half * 2 / 8), 96, I.r > 2000 ? 420 : 200);
    r = { I, half, N, SS: N <= 130 ? 2 : 1, step: half * 2 / N, x0: I.x - half, z0: I.z - half, mode: 'new', row: 0, h: null, img: null, canvas: null, paths: null, nseg: 0, probeT: 0, fb: null };
    recs.set(I.id, r); return r;
  }
  function probeLand(r) {          // does the world have any land inside this island's box yet?
    const I = r.I, M = 15;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const h = world.groundAt(I.x + ((i + 0.5) / M * 2 - 1) * I.r * 1.2, I.z + ((j + 0.5) / M * 2 - 1) * I.r * 1.2);
      if (h > 0.15) return true;
    }
    return false;
  }
  function startRec(r) {
    if (r.mode === 'ready' || r.mode === 'sampling' || r.mode === 'paint' || r.mode === 'lines') return;
    if (probeLand(r)) { r.mode = 'sampling'; r.row = 0; r.h = new Float32Array(r.N * r.N); if (!queue.includes(r)) queue.push(r); }
    else { r.mode = 'fallback'; r.probeT = 5; }
  }
  /** Spend about `budget` ms sampling groundAt and painting the island canvases: a slice of the frame's build ledger
   *  (lod.js), or the whole `budget` when free (the map is open). */
  function buildSome(budget, dt, free = false) {
    for (const r of recs.values()) if (r.mode === 'fallback') { r.probeT -= dt; if (r.probeT <= 0) { r.mode = 'new'; startRec(r); } }
    if (!queue.length) return;
    budget = frameBudget.take('map', budget, free);
    try { buildIn(budget); } finally { frameBudget.spend('map'); }
  }
  function buildIn(budget) {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < budget) {
      const r = queue[0], { N, h } = r;
      if (r.mode === 'sampling') {
        while (r.row < N) {
          const z = r.z0 + (r.row + 0.5) * r.step, o = r.row * N;
          for (let i = 0; i < N; i++) { const g = world.groundAt(r.x0 + (i + 0.5) * r.step, z); h[o + i] = Number.isFinite(g) ? g : -60; }
          r.row++; if (performance.now() - t0 > budget) break;
        }
        if (r.row >= N) { const P = N * r.SS; r.mode = 'paint'; r.row = 0; r.canvas = document.createElement('canvas'); r.canvas.width = r.canvas.height = P; r.img = r.canvas.getContext('2d').createImageData(P, P); }
      }
      if (r.mode === 'paint') {
        const d = r.img.data, step = r.step, SS = r.SS, P = N * SS, hq = (u, v) => hAt(h, N, u, v);
        while (r.row < P) {
          const pj = r.row, o = pj * P, v = (pj + 0.5) / SS - 0.5, ej = Math.min(pj, P - 1 - pj) / (P * 0.16);
          for (let pi = 0; pi < P; pi++) {
            const u = (pi + 0.5) / SS - 0.5, hh = hq(u, v);
            let sh = 1, a = 1;
            if (hh >= 0) {
              landColor(hh, _c);
              const gx = (hq(u + 0.5, v) - hq(u - 0.5, v)) / step, gz = (hq(u, v + 0.5) - hq(u, v - 0.5)) / step;
              sh = clamp(1 + 1.5 * (0.7 * gx + 0.7 * gz), 0.68, 1.3);
            } else {
              const dep = -hh; seaColor(dep, _c);
              const edge = sm(0, 1, Math.min(ej, Math.min(pi, P - 1 - pi) / (P * 0.16)));
              a = edge * (1 - sm(26, 70, dep));                 // blend into the flat open sea at the box edge and in deep water
            }
            const p = (o + pi) * 4;
            d[p] = clamp(_c[0] * sh, 0, 255); d[p + 1] = clamp(_c[1] * sh, 0, 255); d[p + 2] = clamp(_c[2] * sh, 0, 255); d[p + 3] = a * 255;
          }
          r.row++; if (performance.now() - t0 > budget) break;
        }
        if (r.row >= P) {
          r.canvas.getContext('2d').putImageData(r.img, 0, 0); r.img = null; r.paths = []; r.mode = 'lines';
        }
      } else if (r.mode === 'lines') {   // a depth line or contour a step
        const lv = LEVELS[r.paths.length], sg = contour(h, N, r.x0, r.z0, r.step, lv); r.nseg += sg.length / 4; r.paths.push({ lv, path: toPath(sg) });
        if (r.paths.length === LEVELS.length) { r.h = null; r.mode = 'ready'; queue.shift(); }
      }
    }
  }
  /** Marching squares at a height: world-space segments [x1,z1,x2,z2,...] where the field crosses `level` (land is above it). */
  function contour(h, N, x0, z0, step, level) {
    const out = [];
    const L = (a, b) => (a === b ? 0.5 : clamp((a - level) / (a - b), 0, 1));
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i + 1], d = h[(j + 1) * N + i];
      const k = (a > level ? 1 : 0) | (b > level ? 2 : 0) | (c > level ? 4 : 0) | (d > level ? 8 : 0);
      if (k === 0 || k === 15) continue;
      const wx = x0 + (i + 0.5) * step, wz = z0 + (j + 0.5) * step;
      const T = [wx + L(a, b) * step, wz], R = [wx + step, wz + L(b, c) * step], B = [wx + L(d, c) * step, wz + step], Lf = [wx, wz + L(a, d) * step];
      const seg = (p, q) => out.push(p[0], p[1], q[0], q[1]);
      switch (k) {
        case 1: case 14: seg(Lf, T); break;
        case 2: case 13: seg(T, R); break;
        case 3: case 12: seg(Lf, R); break;
        case 4: case 11: seg(R, B); break;
        case 5: seg(Lf, T); seg(R, B); break;
        case 6: case 9: seg(T, B); break;
        case 7: case 8: seg(Lf, B); break;
        case 10: seg(T, R); seg(Lf, B); break;
      }
    }
    return out;
  }
  const toPath = (sg) => { const p = new Path2D(); for (let q = 0; q < sg.length; q += 4) { p.moveTo(sg[q], sg[q + 1]); p.lineTo(sg[q + 2], sg[q + 3]); } return p; };

  // ---------- fog canvas: one pixel per 50 m cell, blurred, scaled up smooth ----------
  const fog = { canvas: document.createElement('canvas'), at: 0 };
  fog.canvas.width = fog.canvas.height = NC;
  const fogA = new Float32Array(NC * NC), fogB = new Float32Array(NC * NC);
  let fogImg = null;
  function buildFog() {
    let a = fogA, c = fogB;
    for (let k = 0; k < a.length; k++) a[k] = grid.cells[k];
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < NC; j++) {
        const jm = j > 0 ? j - 1 : 0, jp = j < NC - 1 ? j + 1 : j;
        for (let i = 0; i < NC; i++) {
          const im = i > 0 ? i - 1 : 0, ip = i < NC - 1 ? i + 1 : i;
          c[j * NC + i] = (a[jm * NC + im] + a[jm * NC + i] + a[jm * NC + ip] + a[j * NC + im] + a[j * NC + i] + a[j * NC + ip] + a[jp * NC + im] + a[jp * NC + i] + a[jp * NC + ip]) / 9;
        }
      }
      const t = a; a = c; c = t;
    }
    if (!fogImg) fogImg = fog.canvas.getContext('2d').createImageData(NC, NC);
    const d = fogImg.data;
    for (let k = 0; k < a.length; k++) { const p = k * 4; d[p] = FOG[0]; d[p + 1] = FOG[1]; d[p + 2] = FOG[2]; d[p + 3] = (1 - sm(0.16, 0.7, a[k])) * 0.94 * 255; }
    fog.canvas.getContext('2d').putImageData(fogImg, 0, 0);
  }

  // ---------- view ----------
  const view = { cx: 0, cz: 0, s: 1 };
  let W = 0, H = 0, dpr = 1, k = 1, isOpen = false, time = 0, goal = null;
  const fitScale = () => Math.min(W, H) / (HALF * 2) * 0.94;
  const minScale = () => fitScale() * 0.9, maxScale = () => 3.2;
  const toX = (x) => W / 2 + (x - view.cx) * view.s, toY = (z) => H / 2 + (z - view.cz) * view.s;
  const fromX = (px) => view.cx + (px - W / 2) / view.s, fromZ = (py) => view.cz + (py - H / 2) / view.s;
  function clampView() { view.s = clamp(view.s, minScale(), maxScale()); view.cx = clamp(view.cx, MX - HALF, MX + HALF); view.cz = clamp(view.cz, MZ - HALF, MZ + HALF); }
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight; k = clamp(Math.min(W, H) / 1000, 1, 1.7);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  /** Ease the zoom toward factor f around a screen point. */
  function zoomAt(f, px, py) {
    const s0 = goal ? goal.s : view.s, ns = clamp(s0 * f, minScale(), maxScale());
    goal = { s: ns, px, py, wx: fromX(px), wz: fromZ(py) };
  }
  function stepGoal(dt) {
    if (!goal) return;
    const t = 1 - Math.exp(-dt * 14), ns = Math.abs(goal.s - view.s) < goal.s * 0.002 ? goal.s : view.s + (goal.s - view.s) * t;
    view.s = ns; view.cx = goal.wx - (goal.px - W / 2) / ns; view.cz = goal.wz - (goal.py - H / 2) / ns; clampView();
    if (ns === goal.s) goal = null;
  }
  const me = () => (player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position);
  let altIcon = null;  // controls-settings.js: colour-blind-safe markers, (ctx, kind) => true when it drew the marker
  let blind = false;   // star voyage (starvoyage.js): no marker for you, your boat or the waypoint, no trail, no centring on you
  let blindText = '';  // wayfinder.js: its own line under the map while blind (setBlind's second argument)
  function centreOnMe() { if (blind) return; goal = null; view.cx = me().x; view.cz = me().z; clampView(); }
  /** The place the guide asks for ({ id, name, x, z }, or null): named on the map before it is found, and in view with you when the map opens. */
  let asked = null;
  const point = (p) => { p = p || null; if (p !== asked) { asked = p; mark(); } };
  function viewAsked() { if (!asked || blind) return; const m = me(); setView((m.x + asked.x) / 2, (m.z + asked.z) / 2, Math.min(W / (Math.abs(m.x - asked.x) + 1400), H / (Math.abs(m.z - asked.z) + 1400), view.s)); }
  function setView(cx, cz, s) { goal = null; view.cx = cx; view.cz = cz; view.s = s; clampView(); }

  // ---------- waypoint ----------
  let waypoint = null, wpObj = null, wpSeq = -1;
  // Where the saved waypoint lies in this region's local metres (worldchart-rules.js waypointHere): read again when the save's
  // waypoint changes (the world chart sets one) or the origin shifts (update below).
  const readWaypoint = () => { const w = state.g && state.g.waypoint; wpObj = w; wpSeq = ORIGIN.seq; const p = waypointHere(w, worldId(), ORIGIN); waypoint = p ? { x: p.x, z: p.z } : null; };
  function setWaypoint(x, z) { if (blind) return; waypoint = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; wpObj = state.g.waypoint = markWaypoint(waypoint.x, waypoint.z, worldId(), ORIGIN); }   // (home: { x, z }; away: its region and origin mark, 2.5 and Phase 12 3.1)
  function clearWaypoint() { waypoint = null; wpObj = state.g.waypoint = null; }

  // ---------- discovery and saving ----------
  const toasts = []; let toastT = 0;
  const say = (text) => toasts.push(text);
  const emitFound = (kind, id, silent) => { for (const fn of listeners) { try { fn({ kind, id, silent }); } catch (e) { console.error(e); } } };
  function discoverIsland(I, silent) {
    if (found.has(I.id)) return;
    found.add(I.id); grid.reveal(I.x, I.z, I.r * 1.3); startRec(recFor(I)); dirtySave = true;
    if (!silent) { const n = shortNote(I.note); say(`You found ${I.name}.${n ? ' ' + n + '.' : ''}`); }
    emitFound('island', I.id, silent);
  }
  function discoverZone(Z, silent) {
    if (seen.has(Z.id)) return;
    seen.add(Z.id); dirtySave = true;
    if (!silent) say(zoneTitle(Z));
    emitFound('zone', Z.id, silent);
  }
  /** Reveal a chart's area, and name its islands and zones (no toasts). */
  function applyChart(c) {
    if (!c || worldOf(c.region || 'home') !== worldId()) return;   // a chart is of one region's waters: the home sea's, or a far region's (charts.js `region`)
    grid.reveal(c.area.x, c.area.z, c.area.r);
    if (c.region) for (const I of ISLANDS_()) if (Math.hypot(I.x - c.area.x, I.z - c.area.z) <= c.area.r) discoverIsland(I, true);   // a far chart names every island it covers
    for (const id of c.islands) { const I = ISLANDS_().find((i) => i.id === id); if (I) discoverIsland(I, true); }
    for (const id of c.zones) { const Z = ZONES_().find((z) => z.id === id); if (Z) discoverZone(Z, true); }
    dirtySave = true;
  }
  let dirtySave = false;
  const mark = () => {
    dirtySave = false;
    if (chartRegion !== worldId() || openSea()) return;   // (the open sea keeps no chart)
    const s = `${HEAD}${grid.encodeRuns()};i=${[...found].filter((x) => x !== 'home').join('.')};z=${[...seen].filter((x) => x !== 'reef-home').join('.')}`;
    if (atHome()) { if (state.g.explored !== s) state.g.explored = s; return; }
    const C = state.g.chart || (state.g.chart = { regions: {}, log: [] }), R = C.regions || (C.regions = {});
    const e = R[worldId()] || (R[worldId()] = {});
    if (e.explored !== s) e.explored = s;
  };
  /** The saved fog of the current region (home: state.g.explored; another: state.g.chart.regions[id].explored). */
  const savedFog = () => (atHome() ? state.g && state.g.explored : state.g && state.g.chart && state.g.chart.regions && state.g.chart.regions[worldId()] && state.g.chart.regions[worldId()].explored);
  function decode(str) {
    grid.clear(); found.clear(); seen.clear(); if (atHome()) { found.add('home'); seen.add('reef-home'); }
    if (typeof str !== 'string' || !str) return false;
    try {
      if (str.startsWith('e2:') || str.startsWith('e3:')) {
        const parts = str.split(';'), head = parts[0].split(':'), e3 = head[0] === 'e3', half = Number(head[2]), mx = e3 ? Number(head[3]) : 0, mz = e3 ? Number(head[4]) : 0, runs = head[e3 ? 5 : 3] ?? '';
        if (Number(head[1]) !== CELL || !(half > 0)) return false;
        if (half === HALF && mx === MX && mz === MZ) { if (!grid.decodeRuns(runs)) return false; }
        else {   // another square (the home map before the seas were joined): each explored cell at its own place
          const n = half * 2 / CELL; let q = 0, cur = 0;
          for (const tok of runs.split(',')) { if (!tok) continue; const m = parseInt(tok, 36); if (!(m >= 0) || q + m > n * n) return false;
            if (cur) for (let k = q; k < q + m; k++) grid.set(mx - half + ((k % n) + 0.5) * CELL, mz - half + (Math.floor(k / n) + 0.5) * CELL);
            q += m; cur ^= 1; }
        }
        for (const p of parts.slice(1)) {
          const [key, val] = p.split('=');
          if (key === 'i') for (const id of (val || '').split('.')) { if (ISLANDS_().some((i) => i.id === id)) found.add(id); }
          if (key === 'z') for (const id of (val || '').split('.')) { if (ZONES_().some((z) => z.id === id)) seen.add(id); }
        }
        return true;
      }
      if (str.startsWith('e1:')) {                       // old format: 20 m cells over +-1600 m, packed bits
        const [, cs, hs, b64] = str.split(':'), cell = Number(cs), half = Number(hs);
        if (!(cell > 0) || !(half > 0) || !b64) return false;
        const raw = atob(b64), n = Math.round(half * 2 / cell);
        if (raw.length * 8 < n * n) return false;
        for (let q = 0; q < n * n; q++) if ((raw.charCodeAt(q >> 3) >> (q & 7)) & 1) grid.set(-half + ((q % n) + 0.5) * cell, -half + (((q / n) | 0) + 0.5) * cell);
        return true;
      }
    } catch (e) { return false; }
    return false;
  }
  function homeReveal() {
    if (!atHome()) return;   // the fog grid is the home sea's (one per region is task 2.5)
    const H0 = ISLANDS_()[0]; grid.reveal(H0.x, H0.z, H0.r * 1.6);
    for (const p of places()) {
      if (p.kind === 'wreck' || p.kind === 'fire') continue;
      grid.reveal(p.x, p.z, 60); if (p.x2 != null) { grid.reveal(p.x2, p.z2, 60); grid.reveal((p.x + p.x2) / 2, (p.z + p.z2) / 2, 60); }
    }
  }
  function revealNow() {
    if (openSea()) return 0;
    let n = grid.reveal(boat.position.x, boat.position.z, REVEAL_SEA);
    if (player.mode !== 'helm' && player.mode !== 'crew') n += grid.reveal(player.position.x, player.position.z, REVEAL_FOOT);
    return n;
  }
  function loadFromState() {
    for (const k of [...charts.keys()]) if (k !== worldId()) charts.delete(k);   // (another save: the other regions' charts are read again when visited)
    decode(savedFog());
    homeReveal();
    for (const id of (state.g && state.g.charts) || []) applyChart(chartById(id));
    revealNow(); readWaypoint();
    for (const id of found) { const I = ISLANDS_().find((i) => i.id === id); if (I) startRec(recFor(I)); }
    mark();
  }
  if (state.on) { state.on('load', () => loadFromState()); state.on('chart', (id) => { applyChart(chartById(id)); mark(); }); }
  loadFromState();
  // Another region (2.5): this region's chart is saved and put aside, the new region's is taken up (read from the save the first
  // time); island outlines being sampled stop (the ground under them is another region's now) and start again when found there.
  const offRegion = onWorldChange((pkg) => {
    if (chartRegion === worldId()) return;
    const prev = charts.get(chartRegion); if (prev) { prev.grid = grid; prev.found = found; prev.seen = seen; }
    let C = charts.get(worldId());
    const fresh = !C;
    if (fresh) { C = { grid: createGrid(), found: new Set(), seen: new Set() }; charts.set(worldId(), C); }
    grid = C.grid; found = C.found; seen = C.seen; chartRegion = worldId();
    for (const r of queue) if (r.mode === 'sampling') { r.mode = 'new'; r.h = null; }
    queue.length = 0;
    if (fresh && !openSea()) { decode(savedFog()); homeReveal(); for (const id of (state.g && state.g.charts) || []) { const c = chartById(id); if (c && c.region && worldOf(c.region) === worldId()) applyChart(c); } }   // (a far region's chart, Phase 12 3.1)
    for (const id of found) { const I = ISLANDS_().find((i) => i.id === id); if (I) startRec(recFor(I)); }
    grid.dirty = true; fog.at = -1; readWaypoint();
    if (!openSea()) mark();
  });
  const sightDist = (I, x, z) => Math.hypot(x - I.x, z - I.z) - I.r;
  function scan() {
    if (openSea()) return;
    const bx = boat.position.x, bz = boat.position.z, px = player.position.x, pz = player.position.z;
    for (const I of ISLANDS_()) if (!found.has(I.id) && Math.min(sightDist(I, bx, bz), sightDist(I, px, pz)) <= SIGHT) discoverIsland(I, false);
    for (const [x, z] of [[bx, bz], [px, pz]]) { const zn = zoneAt(x, z); if (zn.id && !seen.has(zn.id)) discoverZone(ZONES_().find((q) => q.id === zn.id), false); }
  }

  // ---------- drawing ----------
  const labels = [];
  function label(text, x, y, color = INK, align = 'center', dy = -13, prio = 5, italic = false) { if (text) labels.push({ text, x, y: y + dy * k, color, align, prio, italic }); }
  function flushLabels() {
    labels.sort((a, b) => a.prio - b.prio);
    const fs = 12 * k; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.2 * k;
    const placed = [];
    for (const l of labels) {
      ctx.font = `${l.italic ? 'italic ' : ''}600 ${fs}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
      const w = ctx.measureText(l.text).width, x0 = l.align === 'center' ? l.x - w / 2 : l.align === 'left' ? l.x : l.x - w, r = [x0 - 3, l.y - fs, x0 + w + 3, l.y + 4];
      if (r[2] < 0 || r[0] > W || r[3] < 0 || r[1] > H) continue;
      if (placed.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
      placed.push(r); ctx.textAlign = l.align; ctx.strokeStyle = DARK; ctx.strokeText(l.text, l.x, l.y); ctx.fillStyle = l.color; ctx.fillText(l.text, l.x, l.y);
    }
    labels.length = 0;
  }
  function poly(pts, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath();
    if (stroke) { ctx.lineWidth = 2.4 * k; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke(); }
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function arrowAt(x, y, yaw, size, fill) {
    size *= k; const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx;
    poly([x + dx * size, y + dz * size, x - dx * size * 0.7 + px * size * 0.72, y - dz * size * 0.7 + pz * size * 0.72, x - dx * size * 0.25, y - dz * size * 0.25,
      x - dx * size * 0.7 - px * size * 0.72, y - dz * size * 0.7 - pz * size * 0.72], fill, DARK);
  }
  function boatAt(x, y, yaw, fill) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx, s = 11 * k;
    poly([x + dx * s, y + dz * s, x + dx * s * 0.2 + px * s * 0.5, y + dz * s * 0.2 + pz * s * 0.5, x - dx * s * 0.8 + px * s * 0.42, y - dz * s * 0.8 + pz * s * 0.42,
      x - dx * s * 0.8 - px * s * 0.42, y - dz * s * 0.8 - pz * s * 0.42, x + dx * s * 0.2 - px * s * 0.5, y + dz * s * 0.2 - pz * s * 0.5], fill, DARK);
    ctx.beginPath(); ctx.moveTo(x - dx * s * 0.5, y - dz * s * 0.5); ctx.lineTo(x + dx * s * 0.6, y + dz * s * 0.6); ctx.lineWidth = 1.6 * k; ctx.strokeStyle = DARK; ctx.stroke();
  }
  function icon(kind, x, y) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); x = 0; y = 0;
    if (altIcon && altIcon(ctx, kind, DARK)) { ctx.restore(); return; }
    if (kind === 'market') { poly([x - 8, y - 2, x - 6, y - 8, x + 6, y - 8, x + 8, y - 2], '#ffb36b', DARK); poly([x - 6, y - 2, x + 6, y - 2, x + 6, y + 6, x - 6, y + 6], '#f6e7c8', DARK); }
    else if (kind === 'hut') { poly([x - 8, y - 1, x, y - 8, x + 8, y - 1], '#c98a58', DARK); poly([x - 6, y - 1, x + 6, y - 1, x + 6, y + 6, x - 6, y + 6], '#e8d4ae', DARK); }
    else if (kind === 'wreck') { ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.lineWidth = 5; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = 2.2; ctx.strokeStyle = '#e6eef2'; ctx.stroke(); }
    else if (kind === 'fire') { poly([x, y - 8, x + 5, y + 4, x - 5, y + 4], '#ff9a4a', DARK); }
    else if (kind === 'landmark') { poly([x, y - 6, x + 5, y, x, y + 6, x - 5, y], '#f6e7c8', DARK); }
    else if (kind === 'ruin') { poly([x - 6, y + 6, x - 6, y - 3, x + 6, y - 3, x + 6, y + 6], '#d9cfb4', DARK); poly([x - 7, y - 3, x, y - 8, x + 7, y - 3], '#d9cfb4', DARK); }   // ruins.js: a found ruin
    else if (kind === 'landmark-rumour') { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#f6e7c8'; ctx.stroke(); ctx.setLineDash([]); poly([x, y - 3, x + 2.5, y, x, y + 3, x - 2.5, y], '#f6e7c8', DARK); }   // landmarks.js: a rumoured sea landmark, somewhere about here
    else if (kind === 'ruin-rumour') { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#d9cfb4'; ctx.stroke(); ctx.setLineDash([]); }   // ruins.js: a rumoured ruin, somewhere about here
    else if (kind === 'light' || kind === 'light-lit') { if (kind === 'light-lit') { ctx.beginPath(); for (let i = 0; i < 8; i++) { const q = i * 0.785; ctx.moveTo(x + Math.cos(q) * 8, y - 3 + Math.sin(q) * 8); ctx.lineTo(x + Math.cos(q) * 13, y - 3 + Math.sin(q) * 13); } ctx.lineWidth = 2; ctx.strokeStyle = '#ffe08a'; ctx.stroke(); } poly([x - 3, y + 7, x - 2, y - 5, x + 2, y - 5, x + 3, y + 7], '#f4efe2', DARK); poly([x - 3, y - 5, x, y - 9, x + 3, y - 5], kind === 'light-lit' ? '#ffd24a' : '#b5523f', DARK); }   // lighthouse.js: the Lantern Cays light (lit: rays)
    else if (kind === 'light-hint') { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#ffd27a'; ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fillStyle = '#ffd27a'; ctx.fill(); }   // lighthouse.js: a lighthouse part, somewhere about here
    else if (kind === 'bird' || kind === 'bird-rumour') { if (kind === 'bird-rumour') { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#ffe7a8'; ctx.stroke(); ctx.setLineDash([]); } ctx.beginPath(); ctx.moveTo(x - 7, y - 1); ctx.quadraticCurveTo(x - 3, y - 5, x, y + 1); ctx.quadraticCurveTo(x + 3, y - 5, x + 7, y - 1); ctx.lineWidth = 4; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffe7a8'; ctx.stroke(); }   // birding.js: a rare bird a friend saw (or, dashed, a rumoured one)
    else if (kind === 'fishspot' || kind === 'fishspot-rumour' || kind === 'fishevent') { const c = kind === 'fishevent' ? '#8fe3ff' : '#bfe8f4'; if (kind === 'fishspot-rumour') { ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 9, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke(); ctx.setLineDash([]); } else { poly([x - 7, y, x - 1, y - 4, x + 4, y - 1, x + 7, y - 4, x + 7, y + 4, x + 4, y + 1, x - 1, y + 4], c, DARK); if (kind === 'fishevent') { ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.stroke(); } } }   // events.js: a fishing spot (found, or heard of: dashed), or a live fishing event (ringed)
    // seafloor.js places (integration): the shape of the sea floor
    else if (kind === 'wall') { poly([x - 8, y - 6, x - 1, y - 6, x - 1, y, x + 3, y, x + 3, y + 6, x - 8, y + 6], '#9fb3bd', DARK); }                       // a step down
    else if (kind === 'canyon') { poly([x - 8, y - 5, x - 3, y - 5, x, y + 6, x + 3, y - 5, x + 8, y - 5, x + 8, y + 7, x - 8, y + 7], '#9fb3bd', DARK); }      // a cleft
    else if (kind === 'dunes') { poly([x - 9, y + 5, x - 4, y - 3, x, y + 2, x + 4, y - 5, x + 9, y + 5], '#ead9a8', DARK); }                                 // two dunes
    else if (kind === 'lava') { poly([x - 8, y + 6, x - 3, y - 4, x, y, x + 3, y - 7, x + 8, y + 6], '#4a4046', DARK); poly([x - 2, y + 6, x, y + 1, x + 2, y + 6], '#ff8a3c', null); }
    else if (kind === 'brine') { poly([x, y - 8, x + 5, y + 1, x + 4, y + 5, x, y + 7, x - 4, y + 5, x - 5, y + 1], '#7fd6c8', DARK); }                        // a heavy drop
    else if (kind === 'cave') { poly([x - 8, y + 6, x - 8, y - 1, x - 4, y - 7, x + 4, y - 7, x + 8, y - 1, x + 8, y + 6], '#9fb3bd', DARK); poly([x - 3, y + 6, x - 3, y + 1, x, y - 2, x + 3, y + 1, x + 3, y + 6], '#0d2634', null); }
    else if (kind === 'arch') { poly([x - 8, y + 6, x - 8, y - 3, x - 4, y - 7, x + 4, y - 7, x + 8, y - 3, x + 8, y + 6, x + 4, y + 6, x + 4, y - 1, x, y - 3, x - 4, y - 1, x - 4, y + 6], '#b9c7cc', DARK); }
    else if (kind === 'pinnacle') { poly([x - 5, y + 7, x - 1, y - 8, x + 2, y - 4, x + 5, y + 7], '#9fb3bd', DARK); }
    else { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = '#e6eef2'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = DARK; ctx.stroke(); }
    ctx.restore();
  }
  function flag(x, y) {
    const u = k; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 20 * u); ctx.lineWidth = 3.4 * u; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = 1.6 * u; ctx.strokeStyle = '#fff'; ctx.stroke();
    poly([x, y - 20 * u, x + 13 * u, y - 15 * u, x, y - 10 * u], WAYPOINT, DARK);
    ctx.beginPath(); ctx.arc(x, y, 3 * u, 0, 7); ctx.fillStyle = WAYPOINT; ctx.fill(); ctx.lineWidth = 1.5 * u; ctx.strokeStyle = DARK; ctx.stroke();
  }
  const peerColour = (pal, name) => {
    const sw = PALETTES[pal] && PALETTES[pal].shirt; if (sw) return sw;
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h},70%,62%)`;
  };

  // an atlas circle with a wobbly coast, drawn until the real outline is sampled
  function fallbackShape(r) {
    const I = r.I, n = 56, seed = I.seed * 1.7, kind = I.kind;
    const ring = (R, wob, ph) => { const p = new Float32Array(n * 2); for (let q = 0; q < n; q++) { const a = q / n * TAU, w = 1 + wob * (0.5 * Math.sin(3 * a + seed + ph) + 0.35 * Math.sin(5 * a + seed * 2 + ph) + 0.2 * Math.sin(9 * a + seed * 3)); p[q * 2] = I.x + Math.cos(a) * R * w; p[q * 2 + 1] = I.z + Math.sin(a) * R * w; } return p; };
    const fb = { shelf: ring(I.r * 0.95, 0.07, 0), land: [], inner: [], lagoon: null };
    if (kind === 'atoll') { fb.land = [ring(I.r * 0.82, 0.05, 1)]; fb.lagoon = ring(I.r * 0.5, 0.06, 2); }
    else if (kind === 'cays') {
      for (let q = 0; q < 5; q++) { const t = (q - 2) * I.r * 0.42, a = 0.3; const R = I.r * (0.12 + 0.05 * Math.sin(q * 2 + seed)); const p = new Float32Array(24); for (let m = 0; m < 12; m++) { const aa = m / 12 * TAU, w = 1 + 0.18 * Math.sin(3 * aa + q + seed); p[m * 2] = I.x + Math.cos(a) * t + Math.cos(aa) * R * w; p[m * 2 + 1] = I.z + Math.sin(a) * t + Math.sin(aa) * R * w * 0.8; } fb.land.push(p); }
    } else if (kind === 'mangrove') {
      for (let q = 0; q < 5; q++) { const a = q * 1.26 + seed, d = I.r * (q ? 0.42 : 0), R = I.r * (q ? 0.2 : 0.3); const p = new Float32Array(32); for (let m = 0; m < 16; m++) { const aa = m / 16 * TAU, w = 1 + 0.2 * Math.sin(3 * aa + q * 2 + seed); p[m * 2] = I.x + Math.cos(a) * d + Math.cos(aa) * R * w; p[m * 2 + 1] = I.z + Math.sin(a) * d + Math.sin(aa) * R * w; } fb.land.push(p); }
    } else { fb.land = [ring(I.r * (kind === 'kelprock' ? 0.5 : 0.58), kind === 'cliffs' ? 0.16 : 0.1, 1)]; fb.inner = [ring(I.r * (kind === 'volcano' ? 0.22 : 0.4), 0.1, 2)]; }
    return fb;
  }
  function pathWorld(p) { ctx.moveTo(toX(p[0]), toY(p[1])); for (let q = 2; q < p.length; q += 2) ctx.lineTo(toX(p[q]), toY(p[q + 1])); ctx.closePath(); }
  function drawFallback(r) {
    const fb = r.fb ?? (r.fb = fallbackShape(r)), st = KSTYLE[r.I.kind] ?? KSTYLE.home;
    ctx.beginPath(); pathWorld(fb.shelf); ctx.fillStyle = st[0]; ctx.globalAlpha = 0.42; ctx.fill(); ctx.globalAlpha = 1;
    ctx.beginPath(); for (const p of fb.land) pathWorld(p); if (fb.lagoon) pathWorld(fb.lagoon);
    ctx.fillStyle = st[1]; ctx.fill('evenodd'); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,250,240,0.9)'; ctx.stroke();
    if (fb.inner.length) { ctx.beginPath(); for (const p of fb.inner) pathWorld(p); ctx.fillStyle = st[2]; ctx.fill(); }
    if (fb.lagoon) { ctx.beginPath(); pathWorld(fb.lagoon); ctx.fillStyle = 'rgba(139,230,216,0.75)'; ctx.fill(); }
  }
  function drawIsland(r) {
    const sx = toX(r.x0), sy = toY(r.z0), size = 2 * r.half * view.s;
    if (sx > W || sy > H || sx + size < 0 || sy + size < 0) return;
    if (r.mode === 'ready') {
      ctx.drawImage(r.canvas, sx, sy, size, size);
      if (r.step * view.s > 1.1) {
        ctx.save(); ctx.translate(toX(0), toY(0)); ctx.scale(view.s, view.s); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let q = r.paths.length - 1; q >= 0; q--) {
          const P = r.paths[q];
          ctx.lineWidth = (P.lv === 0 ? 1.4 * Math.min(k, 1.4) : 1) / view.s; ctx.strokeStyle = P.lv === 0 ? 'rgba(255,250,240,0.9)' : 'rgba(255,255,255,0.16)'; ctx.stroke(P.path);
        }
        ctx.restore();
      }
    } else drawFallback(r);
  }
  function zonePath(Z) {
    ctx.beginPath();
    if (Z.r != null) ctx.arc(toX(Z.x), toY(Z.z), Z.r * view.s, 0, TAU); else ctx.ellipse(toX(Z.x), toY(Z.z), Z.rx * view.s, Z.rz * view.s, Z.rot || 0, 0, TAU);
  }
  // Where you can wade on a seagrass flat (fly.js: water no deeper than FLY.wade.maxCast at your waist): the shallows sampled once on a coarse
  // grid into a small canvas, drawn as soft pale patches inside the zone you have seen. A hint, not a survey: cells are about 20 m.
  const wade = new Map();
  function wadeLayer(Z) {
    const r = Z.r ?? Math.max(Z.rx, Z.rz), c = wade.get(Z.id);
    if (c && (c.n > 0 || time - c.at < 5)) return c.n > 0 ? c : null;
    const M = 64, cv = c ? c.cv : document.createElement('canvas'); cv.width = cv.height = M;
    const g = cv.getContext('2d'), img = g.createImageData(M, M); let n = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const x = Z.x + ((i + 0.5) / M * 2 - 1) * r, z = Z.z + ((j + 0.5) / M * 2 - 1) * r;
      if (!inShape(Z, x, z)) continue;
      const d = -world.groundAt(x, z); if (!(d > 0.05 && d <= FLY.wade.maxCast)) continue;
      const o = (j * M + i) * 4; img.data[o] = 255; img.data[o + 1] = 252; img.data[o + 2] = 224; img.data[o + 3] = 150; n++;
    }
    g.putImageData(img, 0, 0); const rec = { cv, n, at: time, r }; wade.set(Z.id, rec); return n > 0 ? rec : null;
  }
  // ---- the uncharted sea, drawn as a chart nobody has filled in yet: rhumb lines from a rose at its middle, small hand-drawn waves,
  // a double border, and the shore of the nearest islands you have not found as a dashed guess, a little out of place
  let guessKey = '', guesses = [];
  function nearestUnfound() {
    const key = REGION.id + ':' + found.size; if (key === guessKey) return guesses;
    guessKey = key; const L = ISLANDS_(), F = L.filter((I) => found.has(I.id));
    guesses = F.length ? L.filter((I) => !found.has(I.id)).map((I) => [I, Math.min(...F.map((f) => Math.hypot(f.x - I.x, f.z - I.z) - f.r - I.r))]).sort((a, b) => a[1] - b[1]).slice(0, 2).map(([I]) => {
      const q = (I.seed || 1) * 2.4, R = I.r * 1.15, x = I.x + Math.cos(q) * I.r * 0.35, z = I.z + Math.sin(q) * I.r * 0.35, p = [];
      for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, w = 1 + 0.1 * Math.sin(3 * a + q) + 0.06 * Math.sin(5 * a + q * 2); p.push(x + Math.cos(a) * R * w, z + Math.sin(a) * R * w); }
      return { x, z, R, p };
    }) : [];
    return guesses;
  }
  function drawPaper(wx0, wy0, ws, gs) {
    ctx.save(); ctx.beginPath(); ctx.rect(wx0, wy0, ws, ws); ctx.clip();
    // rhumb lines
    const cx = toX(0), cy = toY(0), far = Math.max(ws, W + H);
    ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(190,226,240,0.075)'; ctx.beginPath();
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, c = Math.cos(a), s = Math.sin(a), r0 = i % 2 ? 0.35 : 0.0; ctx.moveTo(cx + c * ws * r0 * 0.1, cy + s * ws * r0 * 0.1); ctx.lineTo(cx + c * far, cy + s * far); }
    ctx.stroke();
    // little waves, one in about every other square of a 104 px weave tied to the sea, only where nothing is charted
    const st = gs * Math.max(1, Math.round(104 * k / (gs * view.s))), px = st * view.s, u = 6.5 * k;
    const i0 = Math.floor(fromX(0) / st), i1 = Math.ceil(fromX(W) / st), j0 = Math.floor(fromZ(0) / st), j1 = Math.ceil(fromZ(H) / st);
    ctx.strokeStyle = 'rgba(190,226,240,0.2)'; ctx.lineWidth = 1.3 * k; ctx.beginPath();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1; if (h > 0.55) continue;
      const h2 = (h * 61.7) % 1, x = toX(i * st) + (0.2 + h2 * 0.6) * px, y = toY(j * st) + (0.2 + ((h * 173.3) % 1) * 0.6) * px;
      if (grid.has(fromX(x), fromZ(y)) || grid.has(fromX(x + 4 * u), fromZ(y))) continue;
      for (let q = 0; q < (h2 > 0.5 ? 2 : 1); q++) { const yy = y + q * u * 0.95, xx = x + q * u * 0.9; ctx.moveTo(xx, yy); ctx.quadraticCurveTo(xx + u * 0.5, yy - u * 0.62, xx + u, yy); ctx.quadraticCurveTo(xx + u * 1.5, yy - u * 0.62, xx + u * 2, yy); }
    }
    ctx.stroke();
    // the next shores, as a guess
    if (!blind) for (const g of nearestUnfound()) {
      const x = toX(g.x), y = toY(g.z), R = g.R * view.s; if (x + R < 0 || x - R > W || y + R < 0 || y - R > H) continue;
      ctx.beginPath(); pathWorld(g.p); ctx.fillStyle = 'rgba(246,231,200,0.085)'; ctx.fill();
      ctx.setLineDash([5 * k, 6 * k]); ctx.lineWidth = 1.7 * k; ctx.strokeStyle = 'rgba(246,231,200,0.5)'; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
    // the border of the chart
    ctx.lineWidth = 1.5 * k; ctx.strokeStyle = 'rgba(234,247,255,0.34)'; ctx.strokeRect(wx0, wy0, ws, ws);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(234,247,255,0.2)'; ctx.strokeRect(wx0 + 6 * k, wy0 + 6 * k, ws - 12 * k, ws - 12 * k);
    if (!shade || shade.w !== W || shade.h !== H) { const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56); g.addColorStop(0, 'rgba(4,20,32,0)'); g.addColorStop(1, 'rgba(4,20,32,0.42)'); shade = { w: W, h: H, g }; }
    ctx.fillStyle = shade.g; ctx.fillRect(0, 0, W, H);
  }
  let shade = null;
  const worldIsland = (id) => (world.islands || []).find((w) => w.id === id);

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    const wx0 = toX(MX - HALF), wy0 = toY(MZ - HALF), ws = HALF * 2 * view.s;
    ctx.fillStyle = SEA_FLAT; ctx.fillRect(wx0, wy0, ws, ws);

    // graticule: the smallest of 250 m .. 2 km that is at least 70 px apart
    let gs = 250; for (const c of [250, 500, 1000, 2000, 4000]) { gs = c; if (c * view.s >= 70) break; }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(234,247,255,0.06)'; ctx.beginPath();
    const gx0 = Math.max(MX - HALF, Math.floor(fromX(0) / gs) * gs), gx1 = Math.min(MX + HALF, fromX(W)), gz0 = Math.max(MZ - HALF, Math.floor(fromZ(0) / gs) * gs), gz1 = Math.min(MZ + HALF, fromZ(H));
    for (let x = Math.ceil(gx0 / gs) * gs; x <= gx1; x += gs) { const px = Math.round(toX(x)) + 0.5; ctx.moveTo(px, Math.max(0, wy0)); ctx.lineTo(px, Math.min(H, wy0 + ws)); }
    for (let z = Math.ceil(gz0 / gs) * gs; z <= gz1; z += gs) { const py = Math.round(toY(z)) + 0.5; ctx.moveTo(Math.max(0, wx0), py); ctx.lineTo(Math.min(W, wx0 + ws), py); }
    ctx.stroke();

    // sea zones you have been in (clipped to the world), then islands that are found
    ctx.save(); ctx.beginPath(); ctx.rect(wx0, wy0, ws, ws); ctx.clip();
    for (const Z of ZONES_()) {
      if (!seen.has(Z.id)) continue;
      const st = ZSTYLE[Z.kind] ?? ZSTYLE.reef; zonePath(Z); ctx.fillStyle = st.fill; ctx.fill();
      ctx.setLineDash([7, 6]); ctx.lineWidth = 1.5; ctx.strokeStyle = st.line; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    for (const I of ISLANDS_()) if (found.has(I.id)) { const r = recs.get(I.id); if (r) drawIsland(r); }
    // the shallows you can wade on a seagrass flat you have seen: over the islands' own shelf, under the fog
    for (const Z of ZONES_()) if (Z.kind === 'flats' && seen.has(Z.id)) { const L = wadeLayer(Z); if (L) { ctx.imageSmoothingEnabled = true; ctx.drawImage(L.cv, toX(Z.x - L.r), toY(Z.z - L.r), L.r * 2 * view.s, L.r * 2 * view.s); } }
    for (const p of places()) if (p.kind === 'dock' && p.x2 != null && view.s > 0.5) {
      ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(toX(p.x), toY(p.z)); ctx.lineTo(toX(p.x2), toY(p.z2));
      ctx.lineWidth = Math.max(3, 3 * view.s * 1.6) + 2; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = Math.max(3, 3 * view.s * 1.6); ctx.strokeStyle = '#c9a06a'; ctx.stroke();
    }

    // fog of war
    if (grid.dirty && time - fog.at > 0.2) { buildFog(); grid.dirty = false; fog.at = time; }
    ctx.drawImage(fog.canvas, wx0, wy0, ws, ws);
    drawPaper(wx0, wy0, ws, gs);

    // zone names, island names and pins (a name shows once found)
    for (const Z of ZONES_()) {
      if (!seen.has(Z.id)) continue;
      const rr = (Z.r ?? Math.min(Z.rx, Z.rz)) * view.s; if (rr < 26) continue;
      const zr = Z.r ?? Z.rz; let ly = toY(Z.z - zr * 0.78);
      if (inShape(Z, fromX(W / 2), fromZ(H / 2))) ly = clamp(ly, 96 * k, H - 70 * k);       // a big zone you are looking into keeps its name on screen
      label(Z.kind === 'flats' && wade.get(Z.id)?.n > 0 ? `${zoneName(Z)}, pale shallows to wade` : zoneTitle(Z), toX(Z.x), ly, (ZSTYLE[Z.kind] ?? ZSTYLE.reef).text, 'center', 0, 6, true);
    }
    for (const I of ISLANDS_()) {
      if (!found.has(I.id)) continue;
      const x = toX(I.x), y = toY(I.z), pr = I.r * 0.55 * view.s;
      if (pr < 7 * k) { ctx.beginPath(); ctx.arc(x, y, 6 * k, 0, TAU); ctx.fillStyle = (KSTYLE[I.kind] ?? KSTYLE.home)[1]; ctx.fill(); ctx.lineWidth = 2 * k; ctx.strokeStyle = DARK; ctx.stroke(); }
      label(I.name, x, y, INK, 'center', -Math.max(8, pr / k + 6), 3);
      const wi = worldIsland(I.id);
      if (wi && view.s > 0.3) {
        for (const d of wi.docks || []) if (I.id !== 'home' && Number.isFinite(d.x)) { icon('dock', toX(d.x), toY(d.z)); label('Dock', toX(d.x), toY(d.z), '#f1dcb8', 'center', -10, 8); }
        for (const l of I.id === 'home' ? [] : wi.landmarks || []) if (Number.isFinite(l.x) && l.name) { icon('landmark', toX(l.x), toY(l.z)); label(l.name, toX(l.x), toY(l.z), '#f6e7c8', 'center', -10, 8); }
      }
    }
    if (asked && !found.has(asked.id)) { icon('landmark-rumour', toX(asked.x), toY(asked.z)); label(asked.name, toX(asked.x), toY(asked.z), INK, 'center', -13, 3); }   // api.point
    if (view.s > 0.45) for (const p of places()) {
      if (!grid.has(p.x, p.z) && !p.always) continue;
      const x = toX(p.x), y = toY(p.z);
      if (p.kind === 'dock') { label(p.name || 'Dock', x + 14 * k, toY((p.z + (p.z2 ?? p.z)) / 2) + 4, '#f1dcb8', 'left', 0, 7); continue; }
      icon(p.kind, x, y); if (p.kind !== 'fire' || view.s > 2.5) label(p.name || '', x, y, INK, 'center', -13, { market: 4, hut: 5, wreck: 6, fire: 9 }[p.kind] ?? 8);
    }

    // friends in a co-op game
    const peers = net && net.peers ? net.peers() : null;
    if (peers && !blind) for (const pe of peers) {   // (not on a night voyage by the stars: a crew-mate aboard would mark your own position)
      if (!pe || pe.isMe) continue;
      const pl = (pe.p && pe.p.pl) || (pe.presence && pe.presence.pl) || pe.pl; if (!pl) continue;
      const x = Number(pl.x), z = Number(pl.z); if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const nm = String(pe.name ?? (pe.p && pe.p.name) ?? 'Player').slice(0, 16), sx = toX(x), sy = toY(z), col = peerColour(pe.pal ?? (pe.p && pe.p.pal), nm);
      if (Number.isFinite(Number(pl.f))) arrowAt(sx, sy, Number(pl.f), 9, col);
      else { ctx.beginPath(); ctx.arc(sx, sy, 6.5 * k, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 2.2 * k; ctx.strokeStyle = '#fff'; ctx.stroke(); }
      label(nm, sx, sy, INK, 'center', -13, 3);
    }

    // waypoint and a faint line from you to it
    const m = me(), mx = toX(m.x), my = toY(m.z);
    if (waypoint && !blind) {
      const wx = toX(waypoint.x), wy = toY(waypoint.z), dist = Math.hypot(waypoint.x - m.x, waypoint.z - m.z);
      ctx.setLineDash([3, 7]); ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,142,114,0.6)'; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(wx, wy); ctx.stroke(); ctx.setLineDash([]);
      flag(wx, wy); label(`Waypoint · ${fmtDist(dist)} · ${bearingText(bearingDeg(m.x, m.z, waypoint.x, waypoint.z))}`, wx + 17 * k, wy - 11 * k, '#ffd3c6', 'left', 0, 1);
    }
    // boat, then you
    const aboard = player.mode === 'helm' || player.mode === 'crew';
    if (!blind) {
    if (!aboard) {
      const bx = toX(boat.position.x), by = toY(boat.position.z);
      boatAt(bx, by, boat.heading, '#fff2d0'); label('Your boat', bx, by, INK, 'center', -15, 2);
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    ctx.beginPath(); ctx.arc(mx, my, (13 + 4 * pulse) * k, 0, TAU); ctx.strokeStyle = `rgba(255,210,122,${(0.55 - 0.4 * pulse).toFixed(2)})`; ctx.lineWidth = 2; ctx.stroke();
    if (aboard) { boatAt(mx, my, boat.heading, ACCENT); label('You, aboard', mx, my, ACCENT, 'center', -17, 0); }
    else { arrowAt(mx, my, player.facing || 0, 10, ACCENT); label('You', mx, my, ACCENT, 'center', -15, 0); }
    }
    flushLabels();

    // scale bar (DOM, only when the zoom changed)
    if (Math.abs(view.s - lastScale) > 1e-6) {
      lastScale = view.s;
      const steps = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000], target = 130 / view.s;
      let len = steps[0]; for (const s of steps) if (s <= target) len = s;
      scaleBar.style.width = `${Math.round(len * view.s)}px`; scaleTxt.textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`;
    }
  }
  let lastScale = 0;

  // ---------- input ----------
  const pts = new Map(); let downAt = null, moved = 0, pinch = 0;
  const held = new Set();
  const rect = () => cv.getBoundingClientRect();
  for (const t of ['pointerdown', 'mousedown', 'dblclick', 'contextmenu', 'touchstart']) root.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'contextmenu') e.preventDefault(); });
  root.addEventListener('wheel', (e) => { e.stopPropagation(); e.preventDefault(); const r = rect(); zoomAt(Math.pow(1.0017, -e.deltaY * (e.deltaMode === 1 ? 33 : 1)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  cv.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { downAt = { x: e.clientX, y: e.clientY }; moved = 0; } else { moved = 99; pinch = 0; }
    cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (pts.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 5) { goal = null; view.cx -= dx / view.s; view.cz -= dy / view.s; clampView(); } }
    else if (pts.size === 2) {
      const [a, b2] = [...pts.values()], d = Math.hypot(a.x - b2.x, a.y - b2.y), r = rect();
      if (pinch) { zoomAt(d / pinch, (a.x + b2.x) / 2 - r.left, (a.y + b2.y) / 2 - r.top); stepGoal(1); } pinch = d;
    }
  });
  const up = (e) => {
    const had = pts.delete(e.pointerId); if (!had) return;
    if (!pts.size) cv.classList.remove('drag');
    if (pts.size < 2) pinch = 0;
    if (e.type === 'pointerup' && downAt && moved <= 5 && !pts.size) {
      const r = rect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (waypoint && Math.hypot(toX(waypoint.x) - px, toY(waypoint.z) - 8 * k - py) < 20 * k) clearWaypoint();
      else setWaypoint(fromX(px), fromZ(py));
    }
    if (!pts.size) downAt = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const fitWorld = () => { goal = null; view.cx = MX; view.cz = MZ; view.s = fitScale(); clampView(); };
  root.querySelector('.twmap-btns').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return; a.blur();
    if (a.dataset.a === 'close') api.close();
    else if (a.dataset.a === 'in') zoomAt(1.6, W / 2, H / 2);
    else if (a.dataset.a === 'out') zoomAt(1 / 1.6, W / 2, H / 2);
    else if (a.dataset.a === 'me') centreOnMe();
    else if (a.dataset.a === 'world') fitWorld();
  });
  const typing = (t) => t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
  const PAN = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
  // Keys: M toggles; while open every game key is swallowed (keyup still passes so held keys release).
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isAction(e, 'map')) {
      if (typing(e.target)) return;
      if (isOpen) { if (!e.repeat) api.close(); e.preventDefault(); e.stopImmediatePropagation(); }
      else if (!e.repeat && canOpen() && !state.paused) { e.preventDefault(); e.stopImmediatePropagation(); api.open(); }
      return;
    }
    if (!isOpen || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape') { if (!e.repeat) api.close(); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') zoomAt(1.4, W / 2, H / 2);
    else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.4, W / 2, H / 2);
    else if (e.code === 'Digit0' || e.code === 'Numpad0') fitWorld();
    else if (e.code === 'Home') centreOnMe();
    else if (PAN[e.code]) held.add(e.code);
    if (e.code !== 'Tab') e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('keyup', (e) => { held.delete(e.code); });
  window.addEventListener('blur', () => held.clear());
  window.addEventListener('resize', () => { if (isOpen) resize(); });

  // ---------- public ----------
  let revealT = 0, hidden = false, wpRd = -1, wpLabel = '', statT = 0, scanT = 0;
  const pct = () => Math.max(grid.count ? 1 : 0, Math.round(grid.count / (NC * NC) * 100));
  function updateStat() { statEl.textContent = blind ? (blindText || 'Night voyage: your position is not shown. Steer by the stars.') : `${pct()}% explored · ${found.size} of ${ISLANDS_().length} islands found`; }
  const api = {
    get isOpen() { return isOpen; },
    open() {
      if (isOpen || state.paused || !canOpen()) return false;
      resize(); isOpen = true; root.classList.add('on'); openBtn.style.display = 'none'; hidden = true;
      if (view.s === 1) view.s = clamp(H / 4200, minScale(), maxScale());      // first time: about 4 km tall, centred on you
      lastScale = 0; if (blind) fitWorld(); else { centreOnMe(); revealNow(); viewAsked(); } mark(); updateStat(); grid.dirty = true; fog.at = -1;
      root.classList.toggle('knows', keysKnown('map'));
      if (onOpen) onOpen(); draw(); return true;
    },
    close() {
      if (!isOpen) return; isOpen = false; root.classList.remove('on'); openBtn.style.display = ''; hidden = false; pts.clear(); held.clear(); cv.classList.remove('drag');
      if (onClose) onClose();
    },
    update(dt) {
      time += dt;
      if ((state.g && state.g.waypoint) !== wpObj || ORIGIN.seq !== wpSeq) readWaypoint();   // a waypoint set elsewhere, or the origin moved under it
      if (!state.paused) {
        revealT -= dt; scanT -= dt;
        let changed = false;
        if (revealT <= 0) { revealT = 0.4; changed = blind ? false : revealNow() > 0; }
        if (scanT <= 0) { scanT = 0.5; if (time > 2) scan(); }
        if (changed || dirtySave) mark();
        toastT -= dt;
        if (toasts.length && toastT <= 0 && time > 2.5 && !turns.busy()) { state.emit('message', toasts.shift()); toastT = 3.4; }
      }
      buildSome(isOpen ? 20 : 3, dt, isOpen);
      lastSigCheck += dt;
      if (lastSigCheck > 5) { lastSigCheck = 0; const p = derivePlaces(world, market), s = sigOf(p); if (s !== placesSig) { placesList = p; placesSig = s; homeReveal(); mark(); } }
      if (isOpen && state.paused) api.close();
      // hide the touch button on the title screen and in menus
      const wantHidden = isOpen || state.paused; if (wantHidden !== hidden) { hidden = wantHidden; openBtn.style.display = wantHidden ? 'none' : ''; }
      if (waypoint && camera && !isOpen && !blind) {
        const d = Math.hypot(waypoint.x - me().x, waypoint.z - me().z);
        _w.set(waypoint.x, 0, waypoint.z);
        const rd = Math.round(d); if (rd !== wpRd) { wpRd = rd; wpLabel = `Waypoint · ${fmtDist(d)}`; }
        wpEdge.update(_w, d > 14, dt, wpLabel);
      } else if (wpEdge) wpEdge.update(_w, false, dt, '');
      if (isOpen) {
        if (held.size) {
          let dx = 0, dz = 0; for (const c of held) { dx += PAN[c][0]; dz += PAN[c][1]; }
          if (dx || dz) { goal = null; const sp = 620 / view.s * dt; view.cx += dx * sp; view.cz += dz * sp; clampView(); }
        }
        stepGoal(dt);
        statT -= dt; if (statT <= 0) { statT = 1; updateStat(); }
        waitEl.style.display = 'none';
        draw();
      }
    },
    // helpers for tests and other modules (compass.js reads these)
    get ready() { return queue.length === 0 && [...recs.values()].every((r) => r.mode === 'ready' || r.mode === 'fallback'); },
    get waypoint() { return waypoint ? { ...waypoint } : null; },
    setWaypoint, clearWaypoint, point, setView, centreOnMe,
    /** controls-settings.js: draw markers with fn(ctx, kind, dark) instead (it returns false for kinds it leaves alone); null for the standard look. */
    setAltIcon(fn) { altIcon = typeof fn === 'function' ? fn : null; },
    /** Star voyage hook (starvoyage.js): true hides you, your boat and the waypoint (and the edge marker), stops the explored trail and ignores new waypoints; false brings them back. The saved waypoint is kept. */
    setBlind(on, text = '') { blind = !!on; blindText = blind && typeof text === 'string' ? text : ''; if (isOpen) { if (blind) fitWorld(); updateStat(); } },
    get blind() { return blind; },
    get bounds() { return { minX: MX - HALF, maxX: MX + HALF, minZ: MZ - HALF, maxZ: MZ + HALF }; },
    get features() { return { islands: ISLANDS_(), places: placesList, bounds: api.bounds }; },
    exploredAt: (x, z) => grid.has(x, z),
    exploredCount: () => grid.count,
    isFound: (id) => found.has(id), isSeen: (id) => seen.has(id),
    get foundIslands() { return ISLANDS_().filter((i) => found.has(i.id)); },
    get seenZones() { return ZONES_().filter((z) => seen.has(z.id)); },
    islandMode: (id) => recs.get(id)?.mode ?? null,
    islandSegments: (id) => recs.get(id)?.nseg ?? 0,
    onDiscover(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    pendingToasts: () => toasts.slice(),
    scanNow: () => { scan(); },
    flushSave: () => mark(),
    worldToScreen: (x, z) => ({ x: toX(x), y: toY(z) }),
    screenToWorld: (px, py) => ({ x: fromX(px), z: fromZ(py) }),
    view,
    canvas: cv, root, button: openBtn,
  };
  const _w = new THREE.Vector3();
  const wpEdge = camera ? createEdgeMarker({ camera, color: WAYPOINT, name: 'Waypoint' }) : null;
  return api;
}
