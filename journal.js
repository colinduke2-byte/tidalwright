// Tidewright journal: every creature, encounter and place you have found, with rewards for completing sets.
//   createJournal({ state, player, camera, life?, menu?, inv?, map?, canOpen? }) -> journal
//     journal.update(dt)  once per frame (also while paused: it closes itself when another menu takes over)
//     journal.open() / close() / toggle(), journal.isOpen (getter)
// Key J opens and closes it; Esc closes it; left and right arrows (or the tabs) turn the pages. While it is open the
// game is paused (state.paused) and the pause menu's keys are handed to it (menu.suspend), like the lobby does.
//
// What gets recorded (state.g.journal, a few hundred bytes):
//   s: species seen but not (yet) caught, as ids. Caught species come from state.g.stats.best, so they are not stored twice.
//      Seeing means: a diver with the animal within a few metres and in front of the camera, or a big animal (whale,
//      dolphin, turtle, ray, seal) close to the boat; and every animal in an encounter (state event 'sighting').
//   e: { encounterId: times seen } from encounters.js (state event 'encounter').
//   r: ids of completed sets whose reward has been paid.   h: the chosen hat colour id, or null for the straw hat.
// Places are read live: islands and sea areas from the map's save string (state.g.explored), underwater places from
// window.__tw.discoveries.places when that module is there.
import { SPECIES } from './sealife.js';
import { ISLANDS, ZONES } from './atlas.js';
import { ENCOUNTERS, EXTRA_SPECIES } from './encounters.js';
import * as THREE from 'three';

const ZONE_KINDS = [
  ['reef', 'Reef'], ['kelp', 'Kelp forest'], ['wreck', 'Wreck field'], ['flats', 'Seagrass flats'], ['open', 'Open ocean'], ['deep', 'Deep water'],
];
const ZONE_WHERE = { reef: 'around the reefs', kelp: 'in the kelp forest', wreck: 'among the wrecks', flats: 'on the seagrass flats', open: 'in open water', deep: 'over the deep' };
const ZONE_NAMES = { 'deep-north': 'The trench', 'deep-west': 'The western deep', kelp: 'Stillwater kelp forest', wrecks: 'The wreck field',
  'reef-home': 'Home reef', 'reef-atoll': 'Palm Ring reef', 'reef-cays': 'Lantern Cays sandbar', 'flats-mangrove': 'Tangle seagrass flats' };
const ZONE_NOTES = { 'deep-north': 'The seabed falls away past 200 m. Big fish pass through.', 'deep-west': 'Dark blue water far to the west.',
  kelp: 'Cold green water and tall kelp around a granite islet.', wrecks: 'Old ships asleep on a sandy plain.', 'reef-home': 'Coral heads and sand around Driftwood Key.',
  'reef-atoll': 'The rich outer reef of the atoll.', 'reef-cays': 'Bright, shallow reef along the sandbar.', 'flats-mangrove': 'Shallow seagrass among the mangroves.' };
const zoneName = (Z) => ZONE_NAMES[Z.id] ?? (Z.id.charAt(0).toUpperCase() + Z.id.slice(1).replace(/-/g, ' '));

/** Hat colours: the straw hat, plus one for each of the big sets. */
export const HATS = [
  { id: null, name: 'Straw', hat: null },
  { id: 'kelp', name: 'Kelp green', hat: '#5f8f3e', light: '#86b35e', edge: '#3b5d26' },
  { id: 'coral', name: 'Coral red', hat: '#d9583f', light: '#f07c5f', edge: '#8e3322' },
  { id: 'abyss', name: 'Abyss blue', hat: '#2f5f8c', light: '#5284b0', edge: '#1b3a58' },
  { id: 'pearl', name: 'Pearl', hat: '#e6e2ee', light: '#ffffff', edge: '#a39db5' },
  { id: 'gold', name: 'Sunken gold', hat: '#e2ad2a', light: '#ffd45c', edge: '#9c710f' },
];

const ALL_SPECIES = () => [...SPECIES, ...EXTRA_SPECIES];

// ---------------------------------------------------------------------------------------------
// Silhouettes: drawn from the sealife.js body tables (side view; top view for rays and turtles), as small SVGs.
// ---------------------------------------------------------------------------------------------
const TAIL_SHAPES = {
  forked: (Lt, H) => [[Lt * 0.55, H * 0.7], [Lt, H], [Lt * 0.6, H * 0.25], [Lt * 0.42, 0], [Lt * 0.6, -H * 0.25], [Lt, -H], [Lt * 0.55, -H * 0.7]],
  lunate: (Lt, H) => [[Lt * 0.35, H * 0.45], [Lt * 0.75, H * 0.88], [Lt, H], [Lt * 0.78, H * 0.55], [Lt * 0.55, H * 0.18], [Lt * 0.5, 0], [Lt * 0.55, -H * 0.18], [Lt * 0.78, -H * 0.55], [Lt, -H], [Lt * 0.75, -H * 0.88], [Lt * 0.35, -H * 0.45]],
  heterocercal: (Lt, H, T) => { const lo = T.lower ?? 0.55; return [[Lt * 0.45, H * 0.55], [Lt * 0.85, H * 1.05], [Lt, H * 1.1], [Lt * 0.9, H * 0.82], [Lt * 0.72, H * 0.4], [Lt * 0.62, H * 0.12], [Lt * 0.55 * (0.6 + 0.4 * lo), 0], [Lt * 0.6 * lo + Lt * 0.15, -H * 0.75 * lo], [Lt * 0.25, -H * 0.4 * lo]]; },
  rounded: (Lt, H) => [[Lt * 0.5, H * 0.85], [Lt * 0.85, H * 0.72], [Lt, H * 0.35], [Lt * 1.03, 0], [Lt, -H * 0.35], [Lt * 0.85, -H * 0.72], [Lt * 0.5, -H * 0.85]],
  emarginate: (Lt, H) => [[Lt * 0.6, H * 0.8], [Lt, H], [Lt * 0.9, H * 0.45], [Lt * 0.84, 0], [Lt * 0.9, -H * 0.45], [Lt, -H], [Lt * 0.6, -H * 0.8]],
};
function lin(at, v, b) {
  if (!v) return 0;
  let i = 0; while (i < at.length - 2 && at[i + 1] < b) i++;
  const u = Math.min(1, Math.max(0, (b - at[i]) / ((at[i + 1] - at[i]) || 1)));
  return v[i] + (v[i + 1] - v[i]) * u;
}
const svgCache = new Map();
export function silhouetteSVG(sp, known, uid) {
  const key = sp.id + (known ? 1 : 0);
  if (svgCache.has(key)) return svgCache.get(key).replace(/UID/g, uid);
  const B = sp.body, T = sp.tail ?? { kind: 'none' }, top = sp.family === 'ray' || sp.family === 'turtle';
  const bodyEnd = 1 - (T.kind === 'none' ? 0 : T.len), N = 22, up = [], dn = [], extra = [];
  for (let i = 0; i <= N; i++) {
    const b = (1 - Math.cos(Math.PI * i / N)) / 2, x = b * bodyEnd;
    if (top) { const w = lin(B.at, B.width, b) / 2; up.push([x, w]); dn.push([x, -w]); }
    else { const d = lin(B.at, B.depth, b), bel = B.belly ?? 0.5, cy = B.centre ? lin(B.at, B.centre, b) : 0; up.push([x, cy + d * (1 - bel)]); dn.push([x, cy - d * bel]); }
  }
  const end = up[N], endB = dn[N], cyE = (end[1] + endB[1]) / 2, out = [...up];
  if (T.kind && T.kind !== 'none') {
    const Lt = T.len, H = T.span / 2;
    if (T.kind === 'fluke') {
      if (top) out.push([bodyEnd + Lt * 0.25, H * 0.5], [bodyEnd + Lt * 0.95, H], [bodyEnd + Lt * 0.75, H * 0.3], [bodyEnd + Lt * 0.8, 0], [bodyEnd + Lt * 0.75, -H * 0.3], [bodyEnd + Lt * 0.95, -H], [bodyEnd + Lt * 0.25, -H * 0.5]);
      else out.push([bodyEnd + Lt * 0.6, cyE + 0.035], [bodyEnd + Lt, cyE + 0.01], [bodyEnd + Lt * 0.6, cyE - 0.02]);
    } else {
      const shape = (TAIL_SHAPES[T.kind] ?? TAIL_SHAPES.forked)(Lt, H, T);
      for (const [a, b2] of shape) out.push([bodyEnd + a, cyE + b2]);
    }
  }
  for (let i = N; i >= 0; i--) out.push(dn[i]);
  if (sp.bill) { const nb = (up[0][1] + dn[0][1]) / 2; extra.push([[0.02, nb + 0.012], [-sp.bill.len, nb], [0.02, nb - 0.012]]); }
  for (const f of sp.fins || []) {
    const b = Math.max(0, Math.min(1, f.at)), x = b * bodyEnd, i = Math.round((Math.acos(1 - 2 * Math.min(1, b)) / Math.PI) * N);
    const r = f.root ?? 0.05, h = f.h ?? 0.05, sw = f.sweep ?? 0.5;
    if (top) {
      if (sp.family === 'turtle' && (f.t === 'pectoral' || f.t === 'pelvic')) {
        const w = lin(B.at, B.width, b) / 2;
        for (const s of [1, -1]) extra.push([[x - r * 0.3, s * w * 0.8], [x + sw * h * 0.6, s * (w + h * 0.95)], [x + r * 1.2, s * w * 0.8]]);
      }
      continue;
    }
    if (f.t === 'dorsal') { const y = up[i][1]; extra.push([[x - r * 0.1, y - 0.005], [x + r * 0.2 + sw * h, y + h], [x + r, y - 0.005]]); }
    else if (f.t === 'anal' || f.t === 'pelvic') { const y = dn[i][1]; extra.push([[x - r * 0.1, y + 0.005], [x + r * 0.2 + sw * h * 0.8, y - h], [x + r, y + 0.005]]); }
    else if (f.t === 'pectoral') { const y = (up[i][1] + dn[i][1]) / 2 - 0.01, hh = Math.min(h, 0.14); extra.push([[x, y], [x + sw * hh * 0.8 + r, y - hh * 0.75], [x + r * 1.2, y]]); }
  }
  // Top views stand nose up; side views face left.
  if (top) for (const poly of [out, ...extra]) for (const p of poly) { const x = p[0]; p[0] = p[1]; p[1] = -x; }
  // Fit to the view box.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of [...out, ...extra.flat()]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const W = 100, Hh = 50, pad = 4, k = Math.min((W - pad * 2) / (x1 - x0), (Hh - pad * 2) / (y1 - y0));
  const ox = (W - (x1 - x0) * k) / 2, oy = (Hh - (y1 - y0) * k) / 2;
  const P = ([x, y]) => `${(ox + (x - x0) * k).toFixed(1)},${(Hh - oy - (y - y0) * k).toFixed(1)}`;
  const C = sp.color || {}, finCol = known ? (C.fin ?? C.dorsal) : 'currentColor';
  const fill = known ? (top ? C.dorsal : 'url(#gUID)') : 'currentColor';
  let s = `<svg viewBox="0 0 ${W} ${Hh}" aria-hidden="true">`;
  if (known && !top) s += `<defs><linearGradient id="gUID" x1="0" y1="0" x2="0" y2="1"><stop offset="0.1" stop-color="${C.dorsal}"/><stop offset="0.55" stop-color="${C.flank ?? C.dorsal}"/><stop offset="0.9" stop-color="${C.belly ?? C.flank}"/></linearGradient></defs>`;
  for (const poly of extra) s += `<polygon points="${poly.map(P).join(' ')}" fill="${finCol}"/>`;
  s += `<polygon points="${out.map(P).join(' ')}" fill="${fill}"/>`;
  if (known && sp.eye && !top) {
    const b = sp.eye.at, i = Math.round((Math.acos(1 - 2 * Math.min(1, b)) / Math.PI) * N), x = b * bodyEnd;
    const y = top ? 0 : (up[i][1] * 0.55 + dn[i][1] * 0.45 + (up[i][1] - dn[i][1]) * 0.12);
    if (!top) s += `<circle cx="${P([x, y]).split(',')[0]}" cy="${P([x, y]).split(',')[1]}" r="${Math.max(1.1, (sp.eye.r ?? 0.02) * k * 0.9).toFixed(1)}" fill="#11161c"/>`;
  }
  s += '</svg>';
  svgCache.set(key, s);
  return s.replace(/UID/g, uid);
}

// ---------------------------------------------------------------------------------------------
// Hat colour: recolour the straw parts of a character's hat in place (vertex colours bound to the hat bone).
// ---------------------------------------------------------------------------------------------
export function tintHat(rig, hat) {
  if (!rig || !rig.mesh || !rig.mesh.geometry) return false;
  const g = rig.mesh.geometry, colA = g.getAttribute('color'), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight');
  if (!colA || !si) return false;
  let H = rig._twHat;
  if (!H) {
    const bones = rig.mesh.skeleton ? rig.mesh.skeleton.bones : [];
    const hb = new Set(); bones.forEach((b, i) => { if (b.name === 'hat-pivot' || b.name === 'hat') hb.add(i); });
    const pal = rig.palette || {}, ref = [pal.hat, pal.hatLight, pal.hatEdge].map((h) => (h ? new THREE.Color(h) : null));
    const idx = [], cls = [], orig = [];
    for (let i = 0; i < colA.count; i++) {
      if (!hb.has(si.getX(i)) || (sw && sw.getX(i) < 0.5)) continue;
      const r = colA.getX(i), gg = colA.getY(i), b = colA.getZ(i);
      let best = -1, bd = 0.004;
      ref.forEach((c, k) => { if (!c) return; const d = (c.r - r) ** 2 + (c.g - gg) ** 2 + (c.b - b) ** 2; if (d < bd) { bd = d; best = k; } });
      if (best < 0) continue;
      idx.push(i); cls.push(best); orig.push(r, gg, b);
    }
    H = rig._twHat = { idx, cls, orig, cur: null };
  }
  const key = hat && hat.id ? hat.id : null;
  if (H.cur === key) return true;
  const cols = key ? [new THREE.Color(hat.hat), new THREE.Color(hat.light), new THREE.Color(hat.edge)] : null;
  for (let j = 0; j < H.idx.length; j++) {
    const i = H.idx[j];
    if (cols) { const c = cols[H.cls[j]]; colA.setXYZ(i, c.r, c.g, c.b); } else colA.setXYZ(i, H.orig[j * 3], H.orig[j * 3 + 1], H.orig[j * 3 + 2]);
  }
  colA.needsUpdate = true; H.cur = key;
  return H.idx.length > 0;
}

// ---------------------------------------------------------------------------------------------
const CSS = `
.twj, .twj * { box-sizing: border-box; }
.twj { --u: clamp(14px, calc(0.35vw + 0.35vh + 9px), 36px); position: fixed; inset: 0; z-index: 45; display: none; color: #eaf7ff;
  font: 400 var(--u)/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.twj.on { display: block; animation: twjIn .2s ease-out; }
@keyframes twjIn { from { opacity: 0; } to { opacity: 1; } }
.twj-bg { position: absolute; inset: 0; background: rgba(4,16,26,0.8); backdrop-filter: blur(3px); }
.twj-scroll { position: absolute; inset: 0; overflow: auto; overscroll-behavior: contain; display: flex;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.twj-col { margin: 0 auto; width: min(60em, 100%); display: flex; flex-direction: column; gap: .7em; }
.twj-bar { display: flex; align-items: center; gap: 1em; flex-wrap: wrap; background: rgba(8,30,46,0.86); border-radius: 10px; padding: .6em .7em .6em 1em; }
.twj-bar h1 { margin: 0; font-size: 1.5em; font-weight: 500; letter-spacing: .02em; }
.twj-bar p { margin: .1em 0 0; color: #a9cbe0; font-size: .88em; }
.twj-x { margin-left: auto; appearance: none; border: 0; border-radius: 8px; padding: .45em 1em; background: rgba(255,255,255,0.1); color: #eaf7ff; font: inherit; cursor: pointer; }
.twj-x:hover { background: rgba(255,255,255,0.2); }
.twj-tabs { display: flex; gap: .35em; flex-wrap: wrap; }
.twj-tab { appearance: none; border: 0; border-radius: 8px; padding: .45em 1em; background: rgba(8,30,46,0.82); color: #a9cbe0; font: inherit; cursor: pointer; }
.twj-tab small { margin-left: .5em; font-size: .8em; opacity: .85; font-variant-numeric: tabular-nums; }
.twj-tab:hover { background: rgba(20,52,74,0.9); color: #eaf7ff; }
.twj-tab.on { background: #ffd27a; color: #10293a; font-weight: 600; }
.twj-tab:focus-visible, .twj-x:focus-visible, .twj-hat:focus-visible { outline: 3px solid #ffd27a; outline-offset: 2px; }
.twj-tab.on:focus-visible { outline-color: #fff; }
.twj-page { background: rgba(8,30,46,0.86); border-radius: 10px; padding: .8em 1em 1em; }
.twj-page h2 { margin: .7em 0 .45em; font-size: 1em; font-weight: 600; color: #ffd27a; }
.twj-page h2:first-child { margin-top: 0; }
.twj-page h2 span { color: #a9cbe0; font-weight: 400; font-size: .85em; margin-left: .5em; font-variant-numeric: tabular-nums; }
.twj-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5em), 1fr)); gap: .55em; }
.twj-card { background: rgba(255,255,255,0.05); border-radius: 8px; padding: .5em .6em .55em; min-width: 0; }
.twj-card.new { box-shadow: inset 0 0 0 2px rgba(255,210,122,0.6); }
.twj-card svg { display: block; width: 100%; height: 3.4em; color: #04131d; }
.twj-card.unk svg { color: #0c2738; filter: drop-shadow(0 0 1px rgba(169,203,224,0.35)); }
.twj-card b { display: block; font-weight: 600; font-size: .92em; margin-top: .25em; overflow-wrap: anywhere; }
.twj-card.unk b { color: #a9cbe0; font-weight: 500; }
.twj-card span { display: block; color: #a9cbe0; font-size: .78em; line-height: 1.35; margin-top: .1em; }
.twj-grid.big { grid-template-columns: repeat(auto-fill, minmax(min(100%, 15em), 1fr)); }
.twj-grid.big .twj-card svg { height: 4.6em; }
.twj-glyph { height: 3.4em; display: grid; place-items: center; }
.twj-glyph svg { width: 70%; height: 100%; }
.twj-sets { display: grid; gap: .45em; }
.twj-set { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .2em 1em; align-items: center; background: rgba(255,255,255,0.05); border-radius: 8px; padding: .55em .8em; }
.twj-set b { font-weight: 600; }
.twj-set .d { color: #a9cbe0; font-size: .82em; }
.twj-set .rw { text-align: right; font-size: .85em; color: #ffd27a; white-space: nowrap; }
.twj-set.done .rw { color: #8fe3b0; }
.twj-bar2 { grid-column: 1 / -1; height: .4em; border-radius: .2em; background: rgba(255,255,255,0.12); overflow: hidden; }
.twj-bar2 i { display: block; height: 100%; background: #ffd27a; border-radius: .2em; }
.twj-set.done .twj-bar2 i { background: #8fe3b0; }
.twj-hats { display: flex; gap: .45em; flex-wrap: wrap; }
.twj-hat { appearance: none; border: 0; border-radius: 8px; padding: .4em .8em .4em .5em; background: rgba(255,255,255,0.08); color: #eaf7ff; font: inherit; font-size: .9em; cursor: pointer; display: flex; align-items: center; gap: .5em; }
.twj-hat i { width: 1.2em; height: 1.2em; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(0,0,0,0.25); }
.twj-hat.on { box-shadow: inset 0 0 0 2px #ffd27a; }
.twj-hat[disabled] { opacity: .45; cursor: default; }
.twj-foot { margin: 0; text-align: center; color: #eaf7ff; opacity: .8; font-size: .85em; }
.twj kbd { display: inline-block; background: rgba(255,255,255,0.13); border-radius: 4px; border-bottom: 2px solid rgba(255,255,255,0.18); padding: 0 .45em; font: inherit; font-size: .9em; }
.twj-toast { position: fixed; left: max(16px, env(safe-area-inset-left)); top: calc(max(16px, env(safe-area-inset-top)) + 150px); z-index: 30; max-width: min(24em, calc(100vw - 32px));
  padding: .5em .9em; border-radius: 10px; background: rgba(8,30,46,0.84); color: #eaf7ff; pointer-events: none; opacity: 0; transform: translateX(-6px);
  transition: opacity .25s, transform .25s; font: 400 clamp(13px, calc(0.2vw + 0.2vh + 10.5px), 22px)/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
.twj-toast.on { opacity: 1; transform: none; }
.twj-toast b { color: #ffd27a; font-weight: 600; }
@media (prefers-reduced-motion: reduce) { .twj.on { animation: none; } .twj-toast { transition: none; } }
`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtKg = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 1 : 0)} kg`);
const CARD8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const bearingWord = (dx, dz) => CARD8[Math.round(((Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360) / 45) % 8];
const distWord = (m) => (m >= 1000 ? `about ${(Math.round(m / 500) / 2).toFixed(1).replace(/\.0$/, '')} km` : `about ${Math.round(m / 50) * 50} m`);
const PAGES = [['creatures', 'Creatures'], ['encounters', 'Encounters'], ['places', 'Places'], ['rewards', 'Rewards']];

export function createJournal({ state, player, camera, life = null, menu = null, inv = null, map = null, canOpen = () => true }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const el = (tag, cls, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (parent) parent.appendChild(e); return e; };

  // ---------- data ----------
  function J() {
    const g = state.g; let j = g.journal;
    if (!j || typeof j !== 'object') j = g.journal = {};
    if (!Array.isArray(j.s)) j.s = [];
    if (!j.e || typeof j.e !== 'object' || Array.isArray(j.e)) j.e = {};
    if (!Array.isArray(j.r)) j.r = [];
    if (j.h === undefined) j.h = null;
    return j;
  }
  const caught = () => (state.g.stats && state.g.stats.best) || {};
  const known = new Set();
  const fresh = new Set();   // entries found since the journal was last opened (highlighted)
  function rebuildKnown() { known.clear(); for (const id of J().s) known.add(id); for (const id of Object.keys(caught())) known.add(id); }
  const species = ALL_SPECIES();
  const spById = new Map(species.map((s) => [s.id, s]));

  function foundIslands() {
    const out = new Set(['home']), m = String(state.g.explored || '').match(/;i=([^;]*)/);
    if (m) for (const id of m[1].split('.')) if (id) out.add(id);
    if (map && map.isFound) for (const I of ISLANDS) if (map.isFound(I.id)) out.add(I.id);
    return out;
  }
  function seenZones() {
    const out = new Set(['reef-home']), m = String(state.g.explored || '').match(/;z=([^;]*)/);
    if (m) for (const id of m[1].split('.')) if (id) out.add(id);
    if (map && map.isSeen) for (const Z of ZONES) if (map.isSeen(Z.id)) out.add(Z.id);
    return out;
  }
  function underwaterPlaces() {
    const D = window.__tw && window.__tw.discoveries, pl = D && Array.isArray(D.places) ? D.places : [];
    return pl.filter((p) => p && p.id != null).map((p) => ({ id: String(p.id), name: p.name || 'A hidden place', note: p.note || p.hint || '', x: p.x, z: p.z,
      found: !!(p.found || (D.isFound && D.isFound(p.id))) }));
  }

  // ---------- sets and rewards ----------
  function sets() {
    const out = [];
    const rewardFor = { reef: 150, kelp: 200, wreck: 200, flats: 150, open: 250, deep: 300 };
    for (const [k, label] of ZONE_KINDS) {
      const list = species.filter((s) => (s.zones || []).includes(k));
      if (!list.length) continue;
      out.push({ id: 'z-' + k, name: `${label} life`, desc: `See every creature that lives ${ZONE_WHERE[k]}.`, have: list.filter((s) => known.has(s.id)).length, need: list.length, money: rewardFor[k] ?? 150 });
    }
    const isl = foundIslands(), zs = seenZones(), up = underwaterPlaces();
    out.push({ id: 'zones', name: 'Every sea', desc: 'Sail into every named sea area.', have: ZONES.filter((Z) => zs.has(Z.id)).length, need: ZONES.length, money: 200, hat: 'kelp' });
    out.push({ id: 'islands', name: 'Every island', desc: 'Find all eight islands.', have: ISLANDS.filter((I) => isl.has(I.id)).length, need: ISLANDS.length, money: 400, hat: 'coral' });
    const e = J().e;
    out.push({ id: 'encounters', name: 'Rare moments', desc: 'Witness every encounter.', have: ENCOUNTERS.filter((E) => e[E.id]).length, need: ENCOUNTERS.length, money: 500, hat: 'abyss' });
    if (up.length) out.push({ id: 'places', name: 'Hidden places', desc: 'Find every underwater place.', have: up.filter((p) => p.found).length, need: up.length, money: 300, hat: 'pearl' });
    out.push({ id: 'all', name: 'The whole sea', desc: 'See every creature in this journal.', have: species.filter((s) => known.has(s.id)).length, need: species.length, money: 1000, hat: 'gold' });
    for (const s of out) { s.done = s.have >= s.need; s.paid = J().r.includes(s.id); }
    return out;
  }
  const hatById = (id) => HATS.find((h) => h.id === id) ?? HATS[0];
  const hatText = (id) => { const n = hatById(id).name.toLowerCase(); return `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n} hat`; };
  function unlockedHats() { const r = J().r, out = new Set([null]); for (const s of sets()) if (s.hat && r.includes(s.id)) out.add(s.hat); return out; }
  let rewardCheckT = 0;
  function checkRewards(silent = false) {
    const r = J().r;
    for (const s of sets()) {
      if (!s.done || r.includes(s.id)) continue;
      r.push(s.id);
      if (s.money) state.addMoney(s.money);
      const extra = s.hat ? ` and ${hatText(s.hat)}` : '';
      if (!silent) toast(`Set complete: <b>${esc(s.name)}</b>. Reward: ${s.money} coins${extra}.`, 6);
      dirty = true;
    }
  }

  // ---------- recording ----------
  let dirty = true;
  function noteSpecies(id, how = 'seen') {
    const sp = spById.get(id); if (!sp) return false;
    if (known.has(id)) return false;
    known.add(id); fresh.add('s:' + id);
    if (how !== 'caught' && !J().s.includes(id)) J().s.push(id);
    toast(`New in your journal: <b>${esc(sp.name)}</b>.`);
    dirty = true; rewardCheckT = 0.3;
    return true;
  }
  state.on('catch', (item) => { if (item && item.speciesId) noteSpecies(item.speciesId, 'caught'); });
  state.on('sighting', (id) => noteSpecies(id, 'seen'));
  state.on('encounter', (id) => {
    const e = J().e, first = !e[id]; e[id] = Math.min(999, (e[id] || 0) + 1);
    if (first) { const E = ENCOUNTERS.find((x) => x.id === id); fresh.add('e:' + id); if (E) toast(`New encounter in your journal: <b>${esc(E.name)}</b>.`, 5); }
    dirty = true; rewardCheckT = 0.3;
  });
  state.on('load', () => { rebuildKnown(); fresh.clear(); applyHat(); dirty = true; });
  rebuildKnown();

  // Seeing animals: a diver close to an animal that is in front of the camera; from the surface, big animals near the boat.
  const _f = new THREE.Vector3();
  const SURFACE_FAMILIES = ['cetacean', 'seal', 'turtle', 'ray', 'shark'];
  let lookT = 0;
  function look() {
    if (!life || !life.fishNear || !player) return;
    const m = player.mode, inWater = m === 'swim' || m === 'dive', camUnder = camera.position.y < -0.15;
    camera.getWorldDirection(_f);
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    let hits;
    if (inWater && camUnder) hits = life.fishNear(player.position.x, player.position.y, player.position.z, 16);
    else hits = life.fishNear(cx, -2, cz, 30, { families: SURFACE_FAMILIES });
    for (let i = 0; i < hits.length && i < 24; i++) {
      const h = hits[i], id = h.species.id; if (known.has(id)) continue;
      const dx = h.x - cx, dy = h.y - cy, dz = h.z - cz, d = Math.hypot(dx, dy, dz) || 1;
      const reach = inWater && camUnder ? 5 + h.radius * 2.5 : 14 + h.radius * 2;
      if (d > reach) continue;
      if ((dx * _f.x + dy * _f.y + dz * _f.z) / d < 0.78) continue;   // within about 38 degrees of the view
      if (!(inWater && camUnder) && h.y < -3.5) continue;              // from above water only what is near the surface
      noteSpecies(id, 'seen');
    }
  }

  // ---------- hat ----------
  function rigs() {
    const out = [];
    const r1 = player && player.model && player.model.userData && player.model.userData.rig; if (r1) out.push(r1);
    const cap = player && player.captain; if (cap) cap.traverse((o) => { if (o.userData && o.userData.rig && !out.includes(o.userData.rig)) out.push(o.userData.rig); });
    return out;
  }
  function applyHat() { const h = hatById(J().h); let any = false; for (const r of rigs()) any = tintHat(r, h) || any; return any; }
  function setHat(id) {
    if (!unlockedHats().has(id ?? null)) return false;
    J().h = id ?? null; applyHat(); dirty = true; return true;
  }
  applyHat();

  // ---------- UI ----------
  const root = el('div', 'twj', document.body); root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Journal');
  el('div', 'twj-bg', root);
  const scroller = el('div', 'twj-scroll', root), col = el('div', 'twj-col', scroller);
  const bar = el('div', 'twj-bar', col);
  const head = el('div', '', bar); head.innerHTML = '<h1>Journal</h1><p></p>';
  const sumEl = head.querySelector('p');
  const xBtn = el('button', 'twj-x', bar); xBtn.type = 'button'; xBtn.textContent = 'Close';
  xBtn.addEventListener('click', () => api.close());
  const tabs = el('div', 'twj-tabs', col); tabs.setAttribute('role', 'tablist');
  const tabBtns = PAGES.map(([id, label]) => { const b = el('button', 'twj-tab', tabs); b.type = 'button'; b.dataset.page = id; b.setAttribute('role', 'tab'); b.innerHTML = `${label}<small></small>`; b.addEventListener('click', () => { page = id; render(); }); return b; });
  const pageEl = el('div', 'twj-page', col); pageEl.setAttribute('role', 'tabpanel');
  const foot = el('p', 'twj-foot', col); foot.innerHTML = '<kbd>J</kbd> or <kbd>Esc</kbd> close · <kbd>←</kbd> <kbd>→</kbd> turn the page';
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'contextmenu', 'touchstart']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: t === 'wheel' || t === 'touchstart' });
  pageEl.addEventListener('click', (e) => {
    const b = e.target.closest('.twj-hat'); if (!b || b.disabled) return;
    setHat(b.dataset.hat === '' ? null : b.dataset.hat); render();
  });
  const toastEl = el('div', 'twj-toast', document.body); toastEl.setAttribute('role', 'status');
  const toasts = []; let toastT = 0;
  function toast(html, secs = 3.6) { toasts.push([html, secs]); if (toasts.length > 4) toasts.shift(); }

  let page = 'creatures', isOpen = false, resumePaused = false, uid = 0;

  function counts() {
    const isl = foundIslands(), zs = seenZones(), up = underwaterPlaces(), e = J().e;
    return {
      creatures: [species.filter((s) => known.has(s.id)).length, species.length],
      encounters: [ENCOUNTERS.filter((E) => e[E.id]).length, ENCOUNTERS.length],
      places: [ISLANDS.filter((I) => isl.has(I.id)).length + ZONES.filter((Z) => zs.has(Z.id)).length + up.filter((p) => p.found).length, ISLANDS.length + ZONES.length + up.length],
      rewards: (() => { const s = sets(); return [s.filter((x) => x.paid).length, s.length]; })(),
    };
  }
  function card(svg, name, sub, cls = '') { return `<div class="twj-card ${cls}">${svg}<b>${name}</b><span>${sub}</span></div>`; }
  function renderCreatures() {
    const best = caught();
    let h = '';
    const placed = new Set();
    const groups = ZONE_KINDS.map(([k, label]) => [label, species.filter((s) => !s.encounter && (s.zones || [])[0] === k)]);
    groups.push(['Rare and elsewhere', species.filter((s) => s.encounter || !ZONE_KINDS.some(([k]) => (s.zones || [])[0] === k))]);
    for (const [label, list] of groups) {
      const L = list.filter((s) => !placed.has(s.id)); if (!L.length) continue;
      for (const s of L) placed.add(s.id);
      h += `<h2>${esc(label)}<span>${L.filter((s) => known.has(s.id)).length} of ${L.length}</span></h2><div class="twj-grid">`;
      for (const s of L) {
        const k = known.has(s.id);
        const where = s.encounter ? 'Seen only in a rare encounter.' : `Lives ${(s.zones || []).map((z) => ZONE_WHERE[z]).filter(Boolean).slice(0, 2).join(' and ') || 'somewhere out there'}.`;
        const sub = !k ? `Not seen yet. ${where}` : best[s.id] != null ? `Caught. Best ${fmtKg(best[s.id])}.` : 'Seen up close.';
        h += card(silhouetteSVG(s, k, 'j' + (uid++)), k ? esc(s.name) : 'Unknown', esc(sub), (k ? '' : 'unk') + (fresh.has('s:' + s.id) ? ' new' : ''));
      }
      h += '</div>';
    }
    return h;
  }
  function renderEncounters() {
    const e = J().e;
    let h = `<h2>Encounters<span>${ENCOUNTERS.filter((E) => e[E.id]).length} of ${ENCOUNTERS.length}</span></h2><div class="twj-grid big">`;
    for (const E of ENCOUNTERS) {
      const n = e[E.id] || 0, sp = spById.get(E.species);
      const svg = sp ? silhouetteSVG(sp, n > 0, 'j' + (uid++)) : '<div class="twj-glyph"></div>';
      h += card(svg, n ? esc(E.name) : 'Not yet witnessed', esc(n ? (n === 1 ? 'Seen once.' : `Seen ${n} times.`) : E.hint), (n ? '' : 'unk') + (fresh.has('e:' + E.id) ? ' new' : ''));
    }
    return h + '</div>';
  }
  const ISLE_SVG = (k) => `<div class="twj-glyph"><svg viewBox="0 0 60 30" aria-hidden="true"><path d="M4 24 Q14 8 26 12 Q34 4 44 11 Q54 14 56 24 Z" fill="${k ? '#c9b27a' : '#0c2738'}"/>${k ? '<path d="M14 22 Q24 14 34 17 Q42 13 48 22 Z" fill="#6fae5e"/>' : ''}<path d="M0 25 H60" stroke="${k ? '#5fc6d6' : '#1b4258'}" stroke-width="2"/></svg></div>`;
  const SEA_SVG = (k) => `<div class="twj-glyph"><svg viewBox="0 0 60 30" aria-hidden="true"><path d="M2 12 q7 -6 14 0 t14 0 t14 0 t14 0 M2 21 q7 -6 14 0 t14 0 t14 0 t14 0" fill="none" stroke="${k ? '#5fc6d6' : '#1b4258'}" stroke-width="3" stroke-linecap="round"/></svg></div>`;
  const DEEP_SVG = (k) => `<div class="twj-glyph"><svg viewBox="0 0 60 30" aria-hidden="true"><path d="M30 3 L40 14 L30 27 L20 14 Z" fill="${k ? '#9fe7f0' : '#0c2738'}"/><path d="M30 3 L30 27 M20 14 L40 14" stroke="${k ? '#5fc6d6' : '#1b4258'}" stroke-width="1.5"/></svg></div>`;
  function renderPlaces() {
    const isl = foundIslands(), zs = seenZones(), up = underwaterPlaces(), home = ISLANDS[0];
    const near = (x, z) => `${distWord(Math.hypot(x - home.x, z - home.z))} ${bearingWord(x - home.x, z - home.z)} of ${home.name}`;
    let h = `<h2>Islands<span>${ISLANDS.filter((I) => isl.has(I.id)).length} of ${ISLANDS.length}</span></h2><div class="twj-grid">`;
    for (const I of ISLANDS) {
      const k = isl.has(I.id), note = (I.note || '').split(/[.:;]/)[0];
      h += card(ISLE_SVG(k), k ? esc(I.name) : 'Unknown island', esc(k ? note + '.' : I.id === 'home' ? '' : `Somewhere ${near(I.x, I.z)}.`), k ? '' : 'unk');
    }
    h += `</div><h2>Sea areas<span>${ZONES.filter((Z) => zs.has(Z.id)).length} of ${ZONES.length}</span></h2><div class="twj-grid">`;
    for (const Z of ZONES) {
      const k = zs.has(Z.id), note = ZONE_NOTES[Z.id] ?? ((Z.note || '').split(/[.:;(]/)[0].trim() + '.');
      h += card(SEA_SVG(k), k ? esc(zoneName(Z)) : 'Uncharted water', esc(k ? note : `Somewhere ${near(Z.x, Z.z)}.`), k ? '' : 'unk');
    }
    h += '</div>';
    if (up.length) {
      h += `<h2>Underwater places<span>${up.filter((p) => p.found).length} of ${up.length}</span></h2><div class="twj-grid">`;
      for (const p of up) h += card(DEEP_SVG(p.found), p.found ? esc(p.name) : 'Undiscovered', esc(p.found ? (p.note || 'Found.') : 'Divers say there is more down there than sand.'), p.found ? '' : 'unk');
      h += '</div>';
    }
    return h;
  }
  function renderRewards() {
    let h = '<h2>Sets</h2><div class="twj-sets">';
    for (const s of sets()) {
      const pct = Math.round(100 * Math.min(1, s.have / Math.max(1, s.need)));
      const reward = `${s.money} coins${s.hat ? ` and ${hatText(s.hat)}` : ''}`;
      h += `<div class="twj-set ${s.paid ? 'done' : ''}"><div><b>${esc(s.name)}</b> <span class="d">${s.have} of ${s.need}</span><div class="d">${esc(s.desc)}</div></div>`
        + `<div class="rw">${s.paid ? 'Received: ' : ''}${esc(reward)}</div><div class="twj-bar2"><i style="width:${pct}%"></i></div></div>`;
    }
    h += '</div><h2>Hat colour</h2><div class="twj-hats">';
    const un = unlockedHats(), cur = J().h ?? null, need = {};
    for (const s of sets()) if (s.hat) need[s.hat] = s.name;
    need.pearl = need.pearl || 'hidden places';
    for (const H of HATS) {
      const ok = un.has(H.id), sw = H.hat ?? '#e8c46a';
      h += `<button type="button" class="twj-hat ${cur === H.id ? 'on' : ''}" data-hat="${H.id ?? ''}" ${ok ? '' : 'disabled'} title="${esc(ok ? H.name : 'Complete ' + (need[H.id] || 'a set'))}"><i style="background:${sw}"></i>${esc(H.name)}${ok ? '' : ' · ' + esc('complete ' + (need[H.id] || 'a set').toLowerCase())}</button>`;
    }
    return h + '</div>';
  }
  function render() {
    uid = 0;
    const c = counts();
    tabBtns.forEach((b) => { const on = b.dataset.page === page; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); const n = c[b.dataset.page]; b.querySelector('small').textContent = `${n[0]} of ${n[1]}`; });
    sumEl.textContent = `${c.creatures[0]} of ${c.creatures[1]} creatures, ${c.encounters[0]} of ${c.encounters[1]} encounters, ${c.places[0]} of ${c.places[1]} places.`;
    pageEl.innerHTML = page === 'creatures' ? renderCreatures() : page === 'encounters' ? renderEncounters() : page === 'places' ? renderPlaces() : renderRewards();
    dirty = false;
  }

  function turn(d) { const i = PAGES.findIndex(([id]) => id === page); page = PAGES[(i + d + PAGES.length) % PAGES.length][0]; render(); const b = tabBtns.find((x) => x.dataset.page === page); if (b) b.focus({ preventScroll: true }); }
  const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isOpen) {
      if (e.code === 'KeyJ' && !e.repeat && !typing(e.target)) { if (api.open()) { e.preventDefault(); e.stopImmediatePropagation(); } }
      return;
    }
    if (/^F\d+$/.test(e.code)) return;
    e.stopImmediatePropagation();
    const c = e.code;
    if (c === 'Escape' || c === 'KeyJ') { e.preventDefault(); if (!e.repeat) api.close(); return; }
    if (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'PageUp' || c === 'PageDown') { e.preventDefault(); turn(c === 'ArrowLeft' || c === 'PageUp' ? -1 : 1); return; }
    if (c === 'ArrowUp' || c === 'ArrowDown') { e.preventDefault(); scroller.scrollBy({ top: c === 'ArrowUp' ? -80 : 80 }); return; }
    if (c === 'Tab' || c === 'Enter' || c === 'Space' || c === 'NumpadEnter') return;   // buttons work as buttons
    e.preventDefault();
  }, true);

  const api = {
    get isOpen() { return isOpen; },
    open(p) {
      if (isOpen) return true;
      if (state.paused || (menu && menu.isOpen) || (map && map.isOpen) || !canOpen()) return false;
      if (inv && inv.isOpen && inv.close) inv.close();
      if (p && PAGES.some(([id]) => id === p)) page = p;
      isOpen = true; resumePaused = state.paused; state.paused = true; if (menu) menu.suspend = true;
      checkRewards(); render(); root.classList.add('on'); scroller.scrollTop = 0;
      const b = tabBtns.find((x) => x.dataset.page === page); if (b) b.focus({ preventScroll: true });
      return true;
    },
    close() {
      if (!isOpen) return;
      isOpen = false; root.classList.remove('on'); state.paused = resumePaused; if (menu) menu.suspend = false;
      fresh.clear();
      if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    },
    toggle() { return isOpen ? (api.close(), false) : api.open(); },
    update(dt) {
      // another screen took over (the title, a menu, the map): close
      if (isOpen && ((menu && menu.isOpen) || (map && map.isOpen))) api.close();
      if (isOpen && inv && inv.isOpen && inv.close) inv.close();
      if (!state.paused && !isOpen) { if ((lookT -= dt) <= 0) { lookT = 0.4; look(); } }
      if (rewardCheckT > 0 && (rewardCheckT -= dt) <= 0) checkRewards();
      if (isOpen && dirty) render();
      // toasts (hidden while any menu is up)
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }
      else if (toasts.length && !state.paused) { const [h, s] = toasts.shift(); toastEl.innerHTML = h; toastEl.classList.add('on'); toastT = s; }
      if (state.paused && !isOpen && toastEl.classList.contains('on') && menu && menu.isOpen) { toastEl.classList.remove('on'); toastT = 0; }
    },
    // for other modules and tests
    noteSpecies, setHat, applyHat, sets, counts, data: () => J(), get known() { return [...known]; },
    get page() { return page; }, set page(p) { if (PAGES.some(([id]) => id === p)) { page = p; if (isOpen) render(); } },
    saveBytes: () => JSON.stringify(J()).length,
    pendingToasts: () => toasts.map((t) => t[0]),
    root,
  };
  // Pay out sets that are already complete in a loaded save, quietly.
  checkRewards(true);
  state.on('load', () => checkRewards(true));
  return api;
}
