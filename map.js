// Tidewright map: a full-screen chart on the M key (and a small button for touch).
// createMap({ world, state, boat, player, market, net, camera, canOpen, onOpen, onClose, buttonParent })
//   -> { update(dt), open(), close(), isOpen, ... }
//
// Drawn once from the world's own data (terrain heights, depth shading from the seabed, shoreline, depth contours) into a cached
// canvas, built a little each frame so it never hitches. Bounds come from whatever the world reports: world.mapFeatures() if it
// exists, otherwise they are derived from world.islands / world.island, world.reefs / world.reef, dock, hut, fire, wreck and the
// market stall. When the feature list changes (a new island in Phase 3) the chart is rebuilt and the extent grows by itself.
//
// Fog of war: a fixed world-anchored grid (CELL m cells over +-HALF m) kept as a bitset string in state.g.explored.
// Waypoint: one flag, state.g.waypoint = { x, z } or null. Both survive save, load and bigger worlds.
//
// Orientation: up on the chart is -z, right is +x (a true top-down view, so left and right turns look right).
import { PALETTES } from './character.js';
import { createEdgeMarker } from './boat-marker.js';
import * as THREE from 'three';

const CELL = 20, HALF = 1600, NC = (HALF * 2) / CELL;     // 160 x 160 cells
const REVEAL = 60;                                         // metres revealed around you and your boat
const PAD = 170;                                           // sea shown around the outermost feature
const EXPLORE_HEAD = `e1:${CELL}:${HALF}:`;
const ACCENT = '#ffd27a', INK = '#eaf7ff', QUIET = '#a9cbe0', DARK = 'rgba(8,30,46,0.88)', WAYPOINT = '#ff8e72';
const FOG = [5, 19, 31];

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// ---------- explored grid (one byte per cell in memory, packed to bits in the save string) ----------
function createGrid() {
  const cells = new Uint8Array(NC * NC);
  const idx = (x) => Math.floor((x + HALF) / CELL);
  const api = {
    cells, count: 0, dirty: true,
    has(x, z) { const i = idx(x), j = idx(z); return i >= 0 && j >= 0 && i < NC && j < NC && cells[j * NC + i] === 1; },
    reveal(x, z, r) {
      const i0 = idx(x - r), i1 = idx(x + r), j0 = idx(z - r), j1 = idx(z + r); let n = 0;
      for (let j = Math.max(0, j0); j <= Math.min(NC - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(NC - 1, i1); i++) {
        const cx = -HALF + (i + 0.5) * CELL, cz = -HALF + (j + 0.5) * CELL;
        if (Math.hypot(cx - x, cz - z) <= r + CELL * 0.35 && !cells[j * NC + i]) { cells[j * NC + i] = 1; n++; }
      }
      if (n) { api.count += n; api.dirty = true; }
      return n;
    },
    clear() { cells.fill(0); api.count = 0; api.dirty = true; },
    encode() {
      const bytes = new Uint8Array(Math.ceil(NC * NC / 8));
      for (let k = 0; k < cells.length; k++) if (cells[k]) bytes[k >> 3] |= 1 << (k & 7);
      let s = ''; for (let k = 0; k < bytes.length; k += 4096) s += String.fromCharCode.apply(null, bytes.subarray(k, k + 4096));
      return EXPLORE_HEAD + btoa(s);
    },
    decode(str) {
      api.clear();
      if (typeof str !== 'string' || !str.startsWith('e1:')) return false;
      try {
        const [, cs, hs, b64] = str.split(':'); const cell = Number(cs), half = Number(hs);
        if (!(cell > 0) || !(half > 0) || !b64) return false;
        const raw = atob(b64), n = Math.round(half * 2 / cell);
        if (raw.length * 8 < n * n) return false;
        for (let k = 0; k < n * n; k++) {
          if (!((raw.charCodeAt(k >> 3) >> (k & 7)) & 1)) continue;
          const i = k % n, j = (k / n) | 0, x = -half + (i + 0.5) * cell, z = -half + (j + 0.5) * cell;
          if (cell === CELL && half === HALF) { if (!cells[k]) { cells[k] = 1; api.count++; } }
          else api.reveal(x, z, cell * 0.5);
        }
        api.dirty = true; return true;
      } catch (e) { return false; }
    },
  };
  return api;
}

// ---------- map features ----------
function deriveFeatures(world, market) {
  const f = typeof world.mapFeatures === 'function' ? world.mapFeatures() : {};
  const islands = (f.islands ?? world.islands ?? (world.island ? [world.island] : [])).map((i) => ({ x: i.x, z: i.z, radius: i.radius ?? 50, name: i.name }));
  const reefs = (f.reefs ?? world.reefs ?? (world.reef ? [world.reef] : [])).map((r) => ({ x: r.x, z: r.z, rx: r.rx, rz: r.rz, name: r.name }));
  let places = f.places;
  if (!places) {
    places = [];
    if (world.dock) places.push({ kind: 'dock', name: 'Dock', x: world.dock.x, z: world.dock.zroot, x2: world.dock.x, z2: world.dock.zend });
    if (world.hut) places.push({ kind: 'hut', name: 'Hut bed', x: world.hut.x, z: world.hut.z });
    if (world.fire) places.push({ kind: 'fire', name: 'Campfire', x: world.fire.x, z: world.fire.z });
    if (world.wreck) places.push({ kind: 'wreck', name: 'Wreck', x: world.wreck.x, z: world.wreck.z });
    if (market && market.stall) places.push({ kind: 'market', name: 'Market', x: market.stall.x, z: market.stall.z });
  }
  places = places.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.z));
  let b = f.bounds;
  if (!b) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const add = (x, z, rx, rz = rx) => { x0 = Math.min(x0, x - rx); x1 = Math.max(x1, x + rx); z0 = Math.min(z0, z - rz); z1 = Math.max(z1, z + rz); };
    for (const i of islands) add(i.x, i.z, i.radius * 1.2);
    for (const r of reefs) add(r.x, r.z, r.rx * 1.1, r.rz * 1.1);
    for (const p of places) { add(p.x, p.z, 10); if (p.x2 != null) add(p.x2, p.z2, 10); }
    if (world.spawn) add(world.spawn.x, world.spawn.z, 20);
    if (!isFinite(x0)) { x0 = z0 = -200; x1 = z1 = 200; }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = Math.max(250, (x1 - x0) / 2 + PAD), hz = Math.max(250, (z1 - z0) / 2 + PAD);
    b = { minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz };
  }
  const snap = (v, up) => (up ? Math.ceil(v / 50) : Math.floor(v / 50)) * 50, lim = HALF - CELL;
  b = { minX: clamp(snap(b.minX, false), -lim, lim - 100), maxX: clamp(snap(b.maxX, true), -lim + 100, lim), minZ: clamp(snap(b.minZ, false), -lim, lim - 100), maxZ: clamp(snap(b.maxZ, true), -lim + 100, lim) };
  return { islands, reefs, places, bounds: b };
}
const sigOf = (f) => JSON.stringify(f, (k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v));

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
.twmap { position: fixed; inset: 0; z-index: 45; display: none; background: #071a28; color: #eaf7ff; user-select: none; -webkit-user-select: none;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; touch-action: none; }
.twmap.on { display: block; }
.twmap canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; }
.twmap canvas.drag { cursor: grabbing; }
.twmap .twmap-p { position: absolute; background: rgba(8,30,46,0.72); border-radius: 10px; backdrop-filter: blur(4px); pointer-events: none; }
.twmap .twmap-title { left: max(16px, env(safe-area-inset-left)); top: max(16px, env(safe-area-inset-top)); padding: 10px 14px; max-width: min(360px, calc(100vw - 96px)); }
.twmap .twmap-title h2 { margin: 0 0 2px; font-size: 16px; font-weight: 600; }
.twmap .twmap-title p { margin: 0; font-size: 12.5px; color: #a9cbe0; }
.twmap kbd { background: rgba(255,255,255,0.12); color: #eaf7ff; border-radius: 4px; padding: 1px 5px; font: inherit; }
.twmap .twmap-btns { position: absolute; right: max(16px, env(safe-area-inset-right)); top: max(16px, env(safe-area-inset-top)); display: flex; flex-direction: column; gap: 6px; }
.twmap button, .twmap-open { width: 40px; height: 40px; border: 0; border-radius: 10px; background: rgba(8,30,46,0.72); color: #eaf7ff; cursor: pointer;
  display: grid; place-items: center; font: inherit; font-size: 20px; line-height: 1; padding: 0; backdrop-filter: blur(4px); }
.twmap button:hover, .twmap-open:hover { color: #ffd27a; }
.twmap button:focus-visible, .twmap-open:focus-visible { outline: 2px solid #ffd27a; outline-offset: 2px; }
.twmap button svg, .twmap-open svg { width: 20px; height: 20px; }
.twmap .twmap-scale { left: max(16px, env(safe-area-inset-left)); bottom: max(16px, env(safe-area-inset-bottom)); padding: 8px 12px 6px; font-size: 12px; color: #a9cbe0; }
.twmap .twmap-scale i { display: block; height: 6px; border: 2px solid #eaf7ff; border-top: 0; margin-bottom: 3px; box-sizing: content-box; }
.twmap .twmap-compass { right: max(16px, env(safe-area-inset-right)); top: calc(max(16px, env(safe-area-inset-top)) + 194px); width: 84px; height: 84px; border-radius: 50%; display: grid; place-items: center; }
.twmap .twmap-compass svg { width: 76px; height: 76px; }
.twmap .twmap-wait { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 8px 14px; background: rgba(8,30,46,0.72); border-radius: 10px; font-size: 13px; color: #a9cbe0; pointer-events: none; }
.twmap-open { position: fixed; left: max(16px, env(safe-area-inset-left)); top: calc(max(16px, env(safe-area-inset-top)) + 96px); z-index: 11; }
@media (pointer: coarse) { .twmap-open { width: 44px; height: 44px; } }
`;

export function createMap({ world, state, boat, player, market, net, camera, canOpen = () => true, onOpen, onClose, buttonParent } = {}) {
  const grid = createGrid();
  let feat = deriveFeatures(world, market), sig = sigOf(feat), lastSigCheck = 0;
  const places = () => feat.places;

  // ---------- DOM ----------
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.className = 'twmap'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Map');
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  root.innerHTML = `<canvas></canvas>
  <div class="twmap-p twmap-title"><h2>Map</h2><p>${coarse ? 'Drag to move, pinch to zoom, tap to place a waypoint.' : '<kbd>Drag</kbd> move · <kbd>Wheel</kbd> zoom · <kbd>Click</kbd> place a waypoint, click it again to remove · <kbd>M</kbd> or <kbd>Esc</kbd> close'}</p></div>
  <div class="twmap-btns">
    <button data-a="close" title="Close the map" aria-label="Close the map"><svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    <button data-a="in" title="Zoom in" aria-label="Zoom in">+</button>
    <button data-a="out" title="Zoom out" aria-label="Zoom out">&minus;</button>
    <button data-a="me" title="Centre on me" aria-label="Centre on me"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="4.5"/><path d="M10 1v4M10 15v4M1 10h4M15 10h4" stroke-linecap="round"/></svg></button>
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
  const waitEl = root.querySelector('.twmap-wait');
  document.body.appendChild(root);

  const openBtn = document.createElement('button'); openBtn.className = 'twmap-open'; openBtn.type = 'button'; openBtn.title = 'Map (M)'; openBtn.setAttribute('aria-label', 'Open the map');
  openBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M2.5 4.5l5-1.8 5 1.8 5-1.8v12.8l-5 1.8-5-1.8-5 1.8z"/><path d="M7.5 2.7v12.8M12.5 4.5v12.8"/></svg>';
  (buttonParent || document.body).appendChild(openBtn);
  for (const t of ['pointerdown', 'mousedown', 'dblclick']) openBtn.addEventListener(t, (e) => e.stopPropagation());
  openBtn.addEventListener('click', () => { api.open(); openBtn.blur(); });

  // ---------- cached chart ----------
  const base = { canvas: document.createElement('canvas'), ready: false, stage: 0, row: 0, W: 0, H: 0, mpp: 2, h: null, img: null, b: null };
  function startBuild() {
    const b = feat.bounds, span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
    base.mpp = Math.max(1.5, span / 1100);
    base.W = Math.ceil((b.maxX - b.minX) / base.mpp); base.H = Math.ceil((b.maxZ - b.minZ) / base.mpp);
    base.b = b; base.h = new Float32Array(base.W * base.H); base.row = 0; base.stage = 0; base.ready = false;
    base.canvas.width = base.W; base.canvas.height = base.H; base.img = null; fog.dirty = true;
  }
  const _c = [0, 0, 0];
  function buildSome(budgetMs) {
    if (base.ready) return;
    const t0 = performance.now(), { W, H, mpp, h, b } = base;
    if (base.stage === 0) {
      while (base.row < H) {
        const z = b.minZ + (base.row + 0.5) * mpp, o = base.row * W;
        for (let i = 0; i < W; i++) h[o + i] = world.groundAt(b.minX + (i + 0.5) * mpp, z);
        base.row++;
        if (performance.now() - t0 > budgetMs) return;
      }
      base.stage = 1; base.row = 0; base.img = base.canvas.getContext('2d').createImageData(W, H);
    }
    if (base.stage === 1) {
      const d = base.img.data;
      while (base.row < H) {
        const j = base.row, o = j * W;
        for (let i = 0; i < W; i++) {
          const hh = h[o + i], hl = h[o + Math.max(0, i - 1)], hr = h[o + Math.min(W - 1, i + 1)], hu = h[Math.max(0, j - 1) * W + i], hd = h[Math.min(H - 1, j + 1) * W + i];
          let sh = 1;
          if (hh >= 0) {
            landColor(hh, _c);
            const gx = (hr - hl) / (2 * mpp), gz = (hd - hu) / (2 * mpp);
            sh = clamp(1 + 1.5 * (0.7 * gx + 0.7 * gz), 0.68, 1.3);
            if (hl < 0 || hr < 0 || hu < 0 || hd < 0) { _c[0] = FOAM[0]; _c[1] = FOAM[1]; _c[2] = FOAM[2]; sh = 1; }
          } else {
            const dep = -hh; seaColor(dep, _c);
            const r = h[o + Math.min(W - 1, i + 1)], dn = h[Math.min(H - 1, j + 1) * W + i];
            if (r < 0 && dn < 0) {
              const k = Math.floor(dep / 5), kr = Math.floor(-r / 5), kd = Math.floor(-dn / 5);
              if ((kr !== k || kd !== k) && dep > 1.2) sh = 1.16;        // faint depth contour every 5 m
            }
          }
          const p = (o + i) * 4;
          d[p] = clamp(_c[0] * sh, 0, 255); d[p + 1] = clamp(_c[1] * sh, 0, 255); d[p + 2] = clamp(_c[2] * sh, 0, 255); d[p + 3] = 255;
        }
        base.row++;
        if (performance.now() - t0 > budgetMs) return;
      }
      base.canvas.getContext('2d').putImageData(base.img, 0, 0);
      base.img = null; base.h = null; base.ready = true;
    }
  }

  // ---------- fog canvas (soft edged), rebuilt only when cells change ----------
  const fog = { canvas: document.createElement('canvas'), dirty: true, i0: 0, j0: 0, w: 0, h: 0, U: 6 };
  function buildFog() {
    const b = feat.bounds, i0 = Math.max(0, Math.floor((b.minX + HALF) / CELL)), i1 = Math.min(NC - 1, Math.floor((b.maxX + HALF - 0.01) / CELL));
    const j0 = Math.max(0, Math.floor((b.minZ + HALF) / CELL)), j1 = Math.min(NC - 1, Math.floor((b.maxZ + HALF - 0.01) / CELL));
    const w = i1 - i0 + 1, h = j1 - j0 + 1, U = fog.U;
    let a = new Float32Array(w * h), c = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) a[j * w + i] = grid.cells[(j + j0) * NC + i + i0];
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        let s = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { s += a[clamp(j + dj, 0, h - 1) * w + clamp(i + di, 0, w - 1)]; n++; }
        c[j * w + i] = s / n;
      }
      [a, c] = [c, a];
    }
    fog.canvas.width = w * U; fog.canvas.height = h * U;
    const g = fog.canvas.getContext('2d'), img = g.createImageData(w * U, h * U), d = img.data;
    for (let y = 0; y < h * U; y++) {
      const fy = (y + 0.5) / U - 0.5, j = clamp(Math.floor(fy), 0, h - 1), j1b = Math.min(h - 1, j + 1), ty = clamp(fy - j, 0, 1);
      for (let x = 0; x < w * U; x++) {
        const fx = (x + 0.5) / U - 0.5, i = clamp(Math.floor(fx), 0, w - 1), i1b = Math.min(w - 1, i + 1), tx = clamp(fx - i, 0, 1);
        const v = (a[j * w + i] * (1 - tx) + a[j * w + i1b] * tx) * (1 - ty) + (a[j1b * w + i] * (1 - tx) + a[j1b * w + i1b] * tx) * ty;
        const al = (1 - sm(0.16, 0.7, v)) * 0.93, p = (y * w * U + x) * 4;
        d[p] = FOG[0]; d[p + 1] = FOG[1]; d[p + 2] = FOG[2]; d[p + 3] = al * 255;
      }
    }
    g.putImageData(img, 0, 0);
    fog.i0 = i0; fog.j0 = j0; fog.w = w; fog.h = h; fog.dirty = false;
  }

  // ---------- view ----------
  const view = { cx: 0, cz: 0, s: 1 };
  let W = 0, H = 0, dpr = 1, isOpen = false, time = 0;
  const fitScale = () => Math.min(W / (feat.bounds.maxX - feat.bounds.minX), H / (feat.bounds.maxZ - feat.bounds.minZ)) * 0.94;
  const minScale = () => fitScale() * 0.85, maxScale = () => Math.max(fitScale() * 14, 3.5);
  const toX = (x) => W / 2 + (x - view.cx) * view.s, toY = (z) => H / 2 + (z - view.cz) * view.s;
  const fromX = (px) => view.cx + (px - W / 2) / view.s, fromZ = (py) => view.cz + (py - H / 2) / view.s;
  function clampView() {
    const b = feat.bounds;
    view.s = clamp(view.s, minScale(), maxScale());
    view.cx = clamp(view.cx, b.minX, b.maxX); view.cz = clamp(view.cz, b.minZ, b.maxZ);
  }
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function zoomAt(f, px, py) {
    const wx = fromX(px), wz = fromZ(py), ns = clamp(view.s * f, minScale(), maxScale());
    view.s = ns; view.cx = wx - (px - W / 2) / ns; view.cz = wz - (py - H / 2) / ns; clampView();
  }
  const me = () => (player.mode === 'helm' || player.mode === 'crew' ? boat.position : player.position);
  function centreOnMe() { view.cx = me().x; view.cz = me().z; clampView(); }

  // ---------- waypoint ----------
  let waypoint = null;
  const readWaypoint = () => { const w = state.g && state.g.waypoint; waypoint = w && Number.isFinite(w.x) && Number.isFinite(w.z) ? { x: w.x, z: w.z } : null; };
  function setWaypoint(x, z) { waypoint = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; state.g.waypoint = { x: waypoint.x, z: waypoint.z }; }
  function clearWaypoint() { waypoint = null; state.g.waypoint = null; }

  // ---------- saved exploration ----------
  const mark = () => { const s = grid.encode(); if (state.g.explored !== s) state.g.explored = s; };
  function homeReveal() {
    for (const p of places()) {
      if (p.kind === 'wreck' || p.kind === 'fire') continue;
      grid.reveal(p.x, p.z, 48); if (p.x2 != null) { grid.reveal(p.x2, p.z2, 48); grid.reveal((p.x + p.x2) / 2, (p.z + p.z2) / 2, 48); }
    }
  }
  function loadFromState() { grid.decode(state.g && state.g.explored); homeReveal(); revealNow(); readWaypoint(); mark(); }
  function revealNow() { grid.reveal(player.position.x, player.position.z, REVEAL); grid.reveal(boat.position.x, boat.position.z, REVEAL * 0.8); }
  if (state.on) { state.on('load', () => loadFromState()); }
  loadFromState();

  // ---------- drawing ----------
  // Labels are queued and drawn by priority; one that would overlap an already placed label is skipped.
  const queue = [];
  function label(text, x, y, color = INK, align = 'center', dy = -13, prio = 5) { if (text) queue.push({ text, x, y: y + dy, color, align, prio }); }
  function flushLabels() {
    queue.sort((a, b) => a.prio - b.prio);
    ctx.font = '600 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'; ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.2;
    const placed = [];
    for (const l of queue) {
      const w = ctx.measureText(l.text).width, x0 = l.align === 'center' ? l.x - w / 2 : l.align === 'left' ? l.x : l.x - w, r = [x0 - 3, l.y - 12, x0 + w + 3, l.y + 4];
      if (placed.some((p) => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) continue;
      placed.push(r); ctx.textAlign = l.align; ctx.strokeStyle = DARK; ctx.strokeText(l.text, l.x, l.y); ctx.fillStyle = l.color; ctx.fillText(l.text, l.x, l.y);
    }
    queue.length = 0;
  }
  function poly(pts, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath();
    if (stroke) { ctx.lineWidth = 2.4; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke(); }
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function arrowAt(x, y, yaw, size, fill) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx;
    poly([x + dx * size, y + dz * size, x - dx * size * 0.7 + px * size * 0.72, y - dz * size * 0.7 + pz * size * 0.72, x - dx * size * 0.25, y - dz * size * 0.25,
      x - dx * size * 0.7 - px * size * 0.72, y - dz * size * 0.7 - pz * size * 0.72], fill, DARK);
  }
  function boatAt(x, y, yaw, fill) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), px = -dz, pz = dx, s = 11;
    poly([x + dx * s, y + dz * s, x + dx * s * 0.2 + px * s * 0.5, y + dz * s * 0.2 + pz * s * 0.5, x - dx * s * 0.8 + px * s * 0.42, y - dz * s * 0.8 + pz * s * 0.42,
      x - dx * s * 0.8 - px * s * 0.42, y - dz * s * 0.8 - pz * s * 0.42, x + dx * s * 0.2 - px * s * 0.5, y + dz * s * 0.2 - pz * s * 0.5], fill, DARK);
    ctx.beginPath(); ctx.moveTo(x - dx * s * 0.5, y - dz * s * 0.5); ctx.lineTo(x + dx * s * 0.6, y + dz * s * 0.6); ctx.lineWidth = 1.6; ctx.strokeStyle = DARK; ctx.stroke();
  }
  function icon(kind, x, y) {
    if (kind === 'market') { poly([x - 8, y - 2, x - 6, y - 8, x + 6, y - 8, x + 8, y - 2], '#ffb36b', DARK); poly([x - 6, y - 2, x + 6, y - 2, x + 6, y + 6, x - 6, y + 6], '#f6e7c8', DARK); }
    else if (kind === 'hut') { poly([x - 8, y - 1, x, y - 8, x + 8, y - 1], '#c98a58', DARK); poly([x - 6, y - 1, x + 6, y - 1, x + 6, y + 6, x - 6, y + 6], '#e8d4ae', DARK); }
    else if (kind === 'wreck') { ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.lineWidth = 5; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = 2.2; ctx.strokeStyle = '#e6eef2'; ctx.stroke(); }
    else if (kind === 'fire') { poly([x, y - 8, x + 5, y + 4, x - 5, y + 4], '#ff9a4a', DARK); }
    else { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fillStyle = '#e6eef2'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = DARK; ctx.stroke(); }
  }
  function flag(x, y) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 20); ctx.lineWidth = 3.4; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#fff'; ctx.stroke();
    poly([x, y - 20, x + 13, y - 15, x, y - 10], WAYPOINT, DARK);
    ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fillStyle = WAYPOINT; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = DARK; ctx.stroke();
  }
  const peerColour = (pal, name) => {
    const sw = PALETTES[pal] && PALETTES[pal].shirt; if (sw) return sw;
    let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h},70%,62%)`;
  };
  const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 5) * 5 || Math.round(m)} m`);

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#081d2e'; ctx.fillRect(0, 0, W, H);
    const b = feat.bounds;
    if (base.ready) {
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(base.canvas, toX(b.minX), toY(b.minZ), (b.maxX - b.minX) * view.s, (b.maxZ - b.minZ) * view.s);
    }
    // graticule every 100 m, very faint, only inside the chart
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(234,247,255,0.07)'; ctx.beginPath();
    for (let x = Math.ceil(b.minX / 100) * 100; x <= b.maxX; x += 100) { const px = Math.round(toX(x)) + 0.5; ctx.moveTo(px, toY(b.minZ)); ctx.lineTo(px, toY(b.maxZ)); }
    for (let z = Math.ceil(b.minZ / 100) * 100; z <= b.maxZ; z += 100) { const py = Math.round(toY(z)) + 0.5; ctx.moveTo(toX(b.minX), py); ctx.lineTo(toX(b.maxX), py); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(234,247,255,0.28)'; ctx.strokeRect(toX(b.minX), toY(b.minZ), (b.maxX - b.minX) * view.s, (b.maxZ - b.minZ) * view.s);

    // reef areas and the dock, under the fog
    for (const r of feat.reefs) {
      ctx.beginPath(); ctx.ellipse(toX(r.x), toY(r.z), r.rx * view.s, r.rz * view.s, 0, 0, 6.2832);
      ctx.setLineDash([7, 6]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,214,160,0.75)'; ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,196,140,0.10)'; ctx.fill();
    }
    for (const p of places()) if (p.kind === 'dock' && p.x2 != null) {
      ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(toX(p.x), toY(p.z)); ctx.lineTo(toX(p.x2), toY(p.z2));
      ctx.lineWidth = Math.max(3, 3 * view.s * 1.6) + 2; ctx.strokeStyle = DARK; ctx.stroke(); ctx.lineWidth = Math.max(3, 3 * view.s * 1.6); ctx.strokeStyle = '#c9a06a'; ctx.stroke();
    }

    // fog of war
    if (fog.dirty || grid.dirty) { buildFog(); grid.dirty = false; }
    ctx.drawImage(fog.canvas, toX(-HALF + fog.i0 * CELL), toY(-HALF + fog.j0 * CELL), fog.w * CELL * view.s, fog.h * CELL * view.s);

    // labels and places (a place shows once its spot has been explored)
    for (const r of feat.reefs) if (grid.has(r.x, r.z) || grid.has(r.x - r.rx * 0.5, r.z) || grid.has(r.x + r.rx * 0.5, r.z)) label(r.name || 'Reef', toX(r.x), toY(r.z), '#ffe2bd', 'center', 4, 6);
    for (const i of feat.islands) if (i.name && grid.has(i.x, i.z)) label(i.name, toX(i.x), toY(i.z), INK, 'center', 4, 3);
    for (const p of places()) {
      if (!grid.has(p.x, p.z)) continue;
      const x = toX(p.x), y = toY(p.z);
      if (p.kind === 'dock') { const mx = toX(p.x), my = toY((p.z + (p.z2 ?? p.z)) / 2); label(p.name || 'Dock', mx + 14, my + 4, '#f1dcb8', 'left', 0, 7); continue; }
      icon(p.kind, x, y); if (p.kind !== 'fire' || view.s > 2.5) label(p.name || '', x, y, INK, 'center', -13, { market: 4, hut: 5, wreck: 6, fire: 9 }[p.kind] ?? 8);
    }

    // other players
    const peers = net && net.peers ? net.peers() : null;
    if (peers) for (const pe of peers) {
      if (!pe || pe.isMe) continue;
      const pl = (pe.p && pe.p.pl) || (pe.presence && pe.presence.pl) || pe.pl; if (!pl) continue;
      const x = Number(pl.x), z = Number(pl.z); if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      const nm = String(pe.name ?? (pe.p && pe.p.name) ?? 'Player').slice(0, 16), sx = toX(x), sy = toY(z);
      ctx.beginPath(); ctx.arc(sx, sy, 6.5, 0, 7); ctx.fillStyle = peerColour(pe.pal ?? (pe.p && pe.p.pal), nm); ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = '#fff'; ctx.stroke();
      label(nm, sx, sy, INK, 'center', -12, 3);
    }

    // waypoint and a faint line from you to it
    const m = me(), mx = toX(m.x), my = toY(m.z);
    if (waypoint) {
      const wx = toX(waypoint.x), wy = toY(waypoint.z);
      ctx.setLineDash([3, 7]); ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,142,114,0.6)'; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(wx, wy); ctx.stroke(); ctx.setLineDash([]);
      flag(wx, wy); label(`Waypoint · ${fmtDist(Math.hypot(waypoint.x - m.x, waypoint.z - m.z))}`, wx + 17, wy - 11, '#ffd3c6', 'left', 0, 1);
    }
    // boat, then you
    const aboard = player.mode === 'helm' || player.mode === 'crew';
    if (!aboard) {
      const bx = toX(boat.position.x), by = toY(boat.position.z);
      boatAt(bx, by, boat.heading, '#fff2d0'); label('Your boat', bx, by, INK, 'center', -15, 2);
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 3);
    ctx.beginPath(); ctx.arc(mx, my, 13 + 4 * pulse, 0, 7); ctx.strokeStyle = `rgba(255,210,122,${(0.55 - 0.4 * pulse).toFixed(2)})`; ctx.lineWidth = 2; ctx.stroke();
    if (aboard) { boatAt(mx, my, boat.heading, ACCENT); label('You, aboard', mx, my, ACCENT, 'center', -17, 0); }
    else { arrowAt(mx, my, player.facing || 0, 10, ACCENT); label('You', mx, my, ACCENT, 'center', -15, 0); }
    flushLabels();

    // scale bar (DOM, only when the zoom changed)
    if (Math.abs(view.s - lastScale) > 1e-6) {
      lastScale = view.s;
      const steps = [5, 10, 20, 50, 100, 200, 500, 1000], target = 130 / view.s;
      let len = steps[0]; for (const s of steps) if (s <= target) len = s;
      scaleBar.style.width = `${Math.round(len * view.s)}px`; scaleTxt.textContent = len >= 1000 ? `${len / 1000} km` : `${len} m`;
    }
  }
  let lastScale = 0;

  // ---------- input ----------
  const pts = new Map(); let downAt = null, moved = 0, pinch = 0;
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
    if (pts.size === 1) { moved += Math.abs(dx) + Math.abs(dy); if (moved > 5) { view.cx -= dx / view.s; view.cz -= dy / view.s; clampView(); } }
    else if (pts.size === 2) {
      const [a, b2] = [...pts.values()], d = Math.hypot(a.x - b2.x, a.y - b2.y), r = rect();
      if (pinch) zoomAt(d / pinch, (a.x + b2.x) / 2 - r.left, (a.y + b2.y) / 2 - r.top); pinch = d;
    }
  });
  const up = (e) => {
    const had = pts.delete(e.pointerId); if (!had) return;
    if (!pts.size) cv.classList.remove('drag');
    if (pts.size < 2) pinch = 0;
    if (e.type === 'pointerup' && downAt && moved <= 5 && !pts.size) {
      const r = rect(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (waypoint && Math.hypot(toX(waypoint.x) - px, toY(waypoint.z) - 8 - py) < 20) clearWaypoint();
      else setWaypoint(fromX(px), fromZ(py));
    }
    if (!pts.size) downAt = null;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  root.querySelector('.twmap-btns').addEventListener('click', (e) => {
    const a = e.target.closest('[data-a]'); if (!a) return; a.blur();
    if (a.dataset.a === 'close') api.close();
    else if (a.dataset.a === 'in') zoomAt(1.5, W / 2, H / 2);
    else if (a.dataset.a === 'out') zoomAt(1 / 1.5, W / 2, H / 2);
    else if (a.dataset.a === 'me') centreOnMe();
  });
  const typing = (t) => t && (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) || t.isContentEditable);
  // Keys: M toggles; while open every game key is swallowed (keyup still passes so held keys release).
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') {
      if (typing(e.target)) return;
      if (isOpen) { if (!e.repeat) api.close(); e.preventDefault(); e.stopImmediatePropagation(); }
      else if (!e.repeat && canOpen() && !state.paused) { e.preventDefault(); e.stopImmediatePropagation(); api.open(); }
      return;
    }
    if (!isOpen || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape') { if (!e.repeat) api.close(); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') zoomAt(1.3, W / 2, H / 2);
    else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.3, W / 2, H / 2);
    else if (e.code.startsWith('Arrow')) { const k = 80 / view.s; if (e.code === 'ArrowLeft') view.cx -= k; else if (e.code === 'ArrowRight') view.cx += k; else if (e.code === 'ArrowUp') view.cz -= k; else view.cz += k; clampView(); }
    if (e.code !== 'Tab') e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('resize', () => { if (isOpen) resize(); });

  // ---------- public ----------
  let revealT = 0, hidden = false, wpRd = -1, wpLabel = '';
  const api = {
    get isOpen() { return isOpen; },
    open() {
      if (isOpen || state.paused || !canOpen()) return false;
      refreshFeatures(true); resize(); isOpen = true; root.classList.add('on'); openBtn.style.display = 'none'; hidden = true;
      if (view.s === 1) view.s = Math.max(minScale(), fitScale() * 1.5);
      lastScale = 0; centreOnMe(); revealNow(); mark();
      if (onOpen) onOpen(); draw(); return true;
    },
    close() {
      if (!isOpen) return; isOpen = false; root.classList.remove('on'); openBtn.style.display = ''; hidden = false; pts.clear(); cv.classList.remove('drag');
      if (onClose) onClose();
    },
    update(dt) {
      time += dt;
      if (!base.ready) { if (!base.b) startBuild(); buildSome(isOpen ? 22 : 3.5); }
      revealT -= dt;
      if (revealT <= 0 && !state.paused) { revealT = 0.4; if (grid.reveal(player.position.x, player.position.z, REVEAL) + grid.reveal(boat.position.x, boat.position.z, REVEAL * 0.8)) mark(); }
      if (!isOpen) lastSigCheck += dt;
      if (lastSigCheck > 5) { lastSigCheck = 0; refreshFeatures(false); }
      if (isOpen && state.paused) api.close();
      // hide the touch button on the title screen and in menus
      const wantHidden = isOpen || state.paused; if (wantHidden !== hidden) { hidden = wantHidden; openBtn.style.display = wantHidden ? 'none' : ''; }
      if (waypoint && camera && !isOpen) {
        const d = Math.hypot(waypoint.x - me().x, waypoint.z - me().z);
        _w.set(waypoint.x, 0, waypoint.z);
        const rd = Math.round(d); if (rd !== wpRd) { wpRd = rd; wpLabel = `Waypoint · ${fmtDist(d)}`; }
        wpEdge.update(_w, d > 14, dt, wpLabel);
      } else if (wpEdge) wpEdge.update(_w, false, dt, '');
      if (isOpen) {
        waitEl.style.display = base.ready ? 'none' : 'block';
        draw();
      }
    },
    // helpers for tests and other modules
    get ready() { return base.ready; },
    get waypoint() { return waypoint ? { ...waypoint } : null; },
    setWaypoint, clearWaypoint,
    get bounds() { return { ...feat.bounds }; },
    get features() { return feat; },
    exploredAt: (x, z) => grid.has(x, z),
    exploredCount: () => grid.count,
    worldToScreen: (x, z) => ({ x: toX(x), y: toY(z) }),
    screenToWorld: (px, py) => ({ x: fromX(px), z: fromZ(py) }),
    view,
    canvas: cv, root, button: openBtn,
  };
  const _w = new THREE.Vector3();
  const wpEdge = camera ? createEdgeMarker({ camera, color: WAYPOINT, name: 'Waypoint' }) : null;

  function refreshFeatures(force) {
    const f = deriveFeatures(world, market), s = sigOf(f);
    if (s === sig && !force) return;
    if (s !== sig) { feat = f; sig = s; startBuild(); homeReveal(); mark(); }
  }
  return api;
}
