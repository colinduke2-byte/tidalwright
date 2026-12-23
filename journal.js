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
//   p: the encyclopedia's records, one short array per species: [caught, seen, first seen day, biggest g, its length cm, its day].
//      About 25 bytes per species once found, so a full 112-species book is a few kilobytes (journal.saveBytes()).
// The Creatures page is the fish encyclopedia: search, filters (zone, rarity, caught or seen), sorting, and a page per species
// with a portrait (the species' real 3D body drawn once to a small image in a separate offscreen renderer, cached, drawn lazily
// as cards scroll into view; the silhouette stands in until then, and for species you have not found).
// Places are read live: islands and sea areas from the map's save string (state.g.explored), underwater places from
// window.__tw.discoveries.places when that module is there.
import { turns } from './reward-turns.js';
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as SL from './sealife.js';
import { SPECIES, buildSpeciesMesh, weightOf } from './sealife.js';
import { PRICES } from './market.js';
import { SHARED } from './shared.js';
import { ISLANDS, ZONES } from './atlas.js';
import { setPortraits } from './shop-pics.js';   // the shops show a fish by her portrait
import { ENCOUNTERS, EXTRA_SPECIES, SEA_ENCOUNTERS } from './encounters.js';
import * as THREE from 'three';
import { UI, UI_VARS, keysKnown } from './ui-style.js';
import { ruleOf, rodCatchable, netCatchable, isEndangered } from './fight.js';
import { isAction, kbd } from './controls-settings.js';   // the player's chosen keys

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

const ALL_SPECIES = () => { const base = SL.ALL_SPECIES || SPECIES, ids = new Set(base.map((s) => s.id)); return [...base, ...EXTRA_SPECIES.filter((s) => !ids.has(s.id))]; };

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
  try { return silhouetteSVG0(sp, known, uid); } catch (e) { return `<svg viewBox="0 0 100 50" aria-hidden="true"><ellipse cx="50" cy="25" rx="30" ry="11" fill="${known ? '#6f93a8' : 'currentColor'}"/></svg>`; }
}
function silhouetteSVG0(sp, known, uid) {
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
// Species facts for the encyclopedia. Reads the data defensively: the species files add rarity, time, depth, size, facts, latin;
// a species without them still gets a sensible page.
// ---------------------------------------------------------------------------------------------
export const RARITIES = [['common', 'Common'], ['uncommon', 'Uncommon'], ['rare', 'Rare'], ['legendary', 'Legendary']];
const RARITY_RANK = { common: 0, uncommon: 1, rare: 2, legendary: 3 };
const TIME_TEXT = { day: 'Daytime', night: 'At night', dusk: 'Dawn and dusk', any: 'Day and night' };
const TIME_HINT = { day: 'in daylight', night: 'after dark', dusk: 'at dawn or dusk' };
const PROTECT_FAMILY = { cetacean: 'Whales and dolphins are protected. Watch them, do not hunt them.', turtle: 'Sea turtles are protected. Let it swim on.', ray: 'Rays are protected. Let it glide.' };
const infoCache = new Map();
export function speciesInfo(sp) {
  let I = infoCache.get(sp.id);
  if (I && I.src === sp) return I;
  const sd = sp.sizeVar ?? 0.13, len = sp.length ?? 1;
  let rarity = RARITY_RANK[sp.rarity] != null ? sp.rarity : null;
  if (!rarity) rarity = sp.encounter || len >= 6 ? 'rare' : (sp.zones || []).length === 1 && sp.zones[0] === 'deep' ? 'uncommon' : 'common';
  let depth = null;
  const dd = Array.isArray(sp.depthM) ? sp.depthM : sp.depth;
  if (Array.isArray(dd) && dd.length >= 2 && Number.isFinite(dd[0]) && Number.isFinite(dd[1])) {
    const a = Math.abs(dd[0]), b = Math.abs(dd[1]); depth = [Math.min(a, b), Math.max(a, b)];
  }
  const size = Array.isArray(sp.size) && sp.size.length >= 2 ? [sp.size[0], sp.size[1]] : [len * (1 - 2 * sd), len * (1 + 2 * sd)];
  const prot = typeof sp.protect === 'string' ? sp.protect : sp.protected ? (typeof sp.protected === 'string' ? sp.protected : 'Protected. Look, but do not hunt it.')
    : sp.id === 'whaleshark' ? 'Whale sharks are protected. Admire it, do not spear it.' : PROTECT_FAMILY[sp.family] ?? null;
  // A release-only or aquarium species that a method takes (the rod, a net, the hand, the spear) is catchable: it is landed, measured
  // and let go (or kept alive for the aquarium), so its page says so instead of "Cannot be caught" (garibaldi in the hand net).
  const rule = ruleOf(sp), takes = !!(sp.catch && (sp.catch.spear || sp.catch.rod || sp.catch.hand || sp.catch.trap)) || rodCatchable(sp) || netCatchable(sp, 'h') || netCatchable(sp, 'c') || netCatchable(sp, 'd');
  const letGo = rule !== 'keep' && takes && !sp.encounter;
  const catchable = letGo || (sp.catch ? !!(sp.catch.spear || sp.catch.rod || sp.catch.hand || sp.catch.trap) && !prot : sp.family ? (sp.family === 'bony' && !prot && !sp.encounter) : !prot && !sp.encounter);
  let typicalKg = null; try { typicalKg = weightOf(sp, len); } catch (e) { typicalKg = null; }
  const pr = PRICES[sp.id] ?? (sp.price && typeof sp.price === 'object' ? sp.price : null);
  const typicalPrice = catchable && rule === 'keep' && pr && typicalKg != null ? Math.max(1, Math.round(pr.base + pr.perKg * typicalKg)) : 0;
  I = { src: sp, rarity, rank: RARITY_RANK[rarity], time: TIME_TEXT[sp.time] ? sp.time : 'any', depth, size, latin: sp.latin || '', prot, catchable, rule: catchable ? rule : null, endangered: isEndangered(sp.id),
    facts: Array.isArray(sp.facts) ? sp.facts.filter((f) => typeof f === 'string' && f).slice(0, 3) : [], typicalKg, typicalPrice,
    typical: len };
  infoCache.set(sp.id, I);
  return I;
}
/** Phase 8 field journal entry (species/journal-notes.js): how to recognise it, what it does, Dr Quayle's note. */
const fieldNote = (sp) => { const f = sp.journal; return f ? `<p class="twj-field"><b>Recognise it:</b> ${esc(f.recognise)} ${esc(f.does)}<br><i>Dr Quayle: \u201c${esc(f.note)}\u201d</i></p>` : ''; };
const cmText = (m) => (m >= 1 ? `${(Math.round(m * 10) / 10).toString().replace(/\.0$/, '')} m` : `${Math.round(m * 100)} cm`);
const sizeText = (r) => (Math.abs(r[1] - r[0]) < 0.005 ? cmText(r[0]) : `${cmText(r[0])} to ${cmText(r[1])}`);
const depthText = (d) => (d[1] < 1 ? 'Right at the surface' : d[0] < 1 ? `Surface to ${Math.round(d[1])} m` : `${Math.round(d[0])} to ${Math.round(d[1])} m`);
const depthHint = (d) => (d[1] <= 4 ? 'in shallow water' : d[1] <= 20 ? 'in mid-depth water' : 'in deep water');

// ---------------------------------------------------------------------------------------------
// Portraits: the species' real geometry and toon material, drawn once on a small transparent canvas of its own (a second
// WebGL context, so the game's renderer and its shared state are untouched), side view (top view for rays and turtles),
// body straight. Cached as blob URLs; made one at a time, and only when a card scrolls into view.
// ---------------------------------------------------------------------------------------------
const PW = 512, PH = 256;
const portraitUrls = new Map();      // id -> object URL
const portraitFailed = new Set();
let PR = null;
function portraitRenderer() {
  if (PR) return PR.ok ? PR : null;
  PR = { ok: false };
  try {
    const canvas = document.createElement('canvas');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(PW, PH, false); renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight('#bfe6ff', '#2a6f86', 1.25));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.2); sun.position.set(2.5, 5, 2); scene.add(sun);
    const cam = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 400);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); PR = null; });
    Object.assign(PR, { ok: true, canvas, renderer, scene, cam, busy: false });
  } catch (e) { PR = { ok: false }; return null; }
  return PR;
}
const _box = new THREE.Box3(), _ctr = new THREE.Vector3(), _sz = new THREE.Vector3();
/** Draw one species; resolves to an object URL or null. */
function makePortrait(sp) {
  const R = portraitRenderer(); if (!R) return Promise.resolve(null);
  let mesh = null;
  const uw = SHARED.uw && SHARED.uw.value, uw0 = uw ? uw.x : 0;
  try {
    mesh = buildSpeciesMesh(sp, 1);
    mesh.setMatrixAt(0, new THREE.Matrix4()); mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false; mesh.castShadow = false;
    mesh.position.set(6000, 40, 6000);                    // far from lamps, above the water: no underwater tint
    const g = mesh.geometry; g.computeBoundingBox(); _box.copy(g.boundingBox);
    _box.getCenter(_ctr); _box.getSize(_sz);
    const top = sp.family === 'ray' || sp.family === 'turtle';
    const w = top ? _sz.x : _sz.z, h = top ? _sz.z : _sz.y;     // screen width and height: side view is nose left; top view is nose up
    const half = Math.max(w / 2 * 1.1, h / 2 * 1.1 * 2, 0.02), cam = R.cam;
    cam.left = -half; cam.right = half; cam.top = half / 2; cam.bottom = -half / 2; cam.updateProjectionMatrix();
    const c = _ctr.add(mesh.position);
    if (top) { cam.up.set(0, 0, 1); cam.position.set(c.x, c.y + 60, c.z); } else { cam.up.set(0, 1, 0); cam.position.set(c.x + 60, c.y, c.z); }
    cam.lookAt(c);
    R.scene.add(mesh);
    if (uw) uw.x = 0;
    R.renderer.render(R.scene, cam);
    R.scene.remove(mesh);   // (drawn: the next one, for the journal or for a shop, starts with an empty scene)
    if (uw) uw.x = uw0;
  } catch (e) {
    if (uw) uw.x = uw0;
    if (mesh) { R.scene.remove(mesh); try { mesh.geometry.dispose(); mesh.material.dispose(); mesh.customDepthMaterial && mesh.customDepthMaterial.dispose(); } catch (e2) { /* ignore */ } }
    return Promise.resolve(null);
  }
  const done = () => { R.scene.remove(mesh); try { mesh.geometry.dispose(); mesh.material.dispose(); mesh.customDepthMaterial && mesh.customDepthMaterial.dispose(); mesh.dispose && mesh.dispose(); } catch (e) { /* ignore */ } };
  return new Promise((resolve) => {
    try { R.canvas.toBlob((b) => { done(); resolve(b ? URL.createObjectURL(b) : null); }, 'image/webp', 0.92); } catch (e) { done(); resolve(null); }
  });
}

// A fish's portrait for the shops' lists: the cached picture, or her outline now and the picture when it is drawn (one at a time, a
// breath apart, so a long list never holds a frame up for more than one of them).
const shopQ = []; let shopBusy = false, shopById = null;
function pumpShop() {
  if (shopBusy || !shopQ.length) return;
  const id = shopQ.shift(); shopBusy = true;
  const next = () => { shopBusy = false; if (shopQ.length) setTimeout(pumpShop, 60); };
  if (!document.querySelector(`[data-fishpic="${id}"]`)) { next(); return; }   // the list has gone: nothing to draw for
  (portraitUrls.has(id) ? Promise.resolve(portraitUrls.get(id)) : makePortrait(shopById.get(id))).then((url) => {
    if (url) { portraitUrls.set(id, url); for (const n of document.querySelectorAll(`[data-fishpic="${id}"]`)) n.innerHTML = `<img src="${url}" alt="">`; } else portraitFailed.add(id);
    next();
  }, () => { portraitFailed.add(id); next(); });
}
setPortraits((id) => {
  if (!shopById) shopById = new Map([...ALL_SPECIES(), ...(SL.FAR_SPECIES || [])].map((s) => [s.id, s]));
  const sp = shopById.get(id); if (!sp) return '';
  if (portraitUrls.has(id)) return `<img src="${portraitUrls.get(id)}" alt="">`;
  if (!portraitFailed.has(id) && !shopQ.includes(id)) { shopQ.push(id); setTimeout(pumpShop, 80); }
  return silhouetteSVG(sp, true, 's' + id);
});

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
.twj { ${UI_VARS} --u: clamp(14.5px, min(0.98vw, 1.74vh), 30px);   /* at least 14.5 px: the species cards stay readable at 1280x720 */ position: fixed; inset: 0; z-index: 65; display: none; color: var(--ui-ink);
  font: 400 var(--u)/${UI.lineHeight} ${UI.fontFamily}; }
.twj.on { display: block; animation: twjIn .2s ease-out; }
@keyframes twjIn { from { opacity: 0; } to { opacity: 1; } }
.twj-bg { position: absolute; inset: 0; background: rgba(4,16,26,0.8); backdrop-filter: blur(3px); }
.twj-scroll { position: absolute; inset: 0; overflow: auto; overscroll-behavior: contain; display: flex;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); }
.twj-col { margin: 0 auto; align-self: flex-start; width: min(64em, 100%); display: flex; flex-direction: column; gap: .62em; }
.twj-top { position: sticky; top: calc(-1 * max(16px, env(safe-area-inset-top))); z-index: 3; display: flex; flex-direction: column; gap: .62em;
  margin: calc(-1 * max(16px, env(safe-area-inset-top))) 0 -.62em; padding: max(16px, env(safe-area-inset-top)) 0 .62em;
  background: linear-gradient(rgba(4,16,26,0.92) calc(100% - .62em), rgba(4,16,26,0)); }
.twj-bar { display: flex; align-items: center; gap: 1em; flex-wrap: nowrap; background: var(--ui-panel-menu); border-radius: var(--ui-radius); padding: ${UI.padY}px ${UI.padX}px; }
.twj-bar > div { min-width: 0; }
.twj-bar h1 { margin: 0; font-size: 1.4em; font-weight: 600; line-height: 1.25; }
.twj-bar p { margin: .1em 0 0; color: var(--ui-quiet); font-size: .9em; }
.twj-x { margin-left: auto; flex: none; appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em 1em; min-height: 2.3em; background: var(--ui-fill); color: var(--ui-ink); font: inherit; cursor: pointer; }
.twj-x:hover { background: var(--ui-fill-hover); }
.twj-tabs { display: flex; gap: 4px; flex-wrap: wrap; background: var(--ui-panel); backdrop-filter: blur(${UI.blur}px); border-radius: var(--ui-radius); padding: 4px; }
.twj-tab { appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em .9em; min-height: 2.3em; background: transparent; color: var(--ui-quiet); font: inherit; cursor: pointer; white-space: nowrap; }
.twj-tab small { margin-left: .5em; font-size: .8em; opacity: .85; font-variant-numeric: tabular-nums; }
.twj-tab:hover { background: var(--ui-fill); color: var(--ui-ink); }
.twj-tab.on { background: var(--ui-on); color: var(--ui-ink); font-weight: 600; box-shadow: inset 0 0 0 1px var(--ui-on-line); }
.twj :focus-visible { outline: 2px solid var(--ui-focus); outline-offset: 2px; }
.twj-page { background: var(--ui-panel-menu); border-radius: var(--ui-radius); padding: ${UI.padY + 2}px ${UI.padX + 2}px ${UI.padX + 2}px; min-width: 0; overflow-wrap: break-word; }
.twj-page h2 { margin: .9em 0 .45em; font-size: 1.1em; font-weight: 600; color: var(--ui-accent); }
.twj-page h2:first-child { margin-top: 0; }
.twj-page h2 span { color: var(--ui-quiet); font-weight: 400; font-size: .85em; margin-left: .5em; font-variant-numeric: tabular-nums; }
.twj-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 9.5em), 1fr)); gap: .55em; }
.twj-card { background: rgba(255,255,255,0.05); border-radius: var(--ui-radius-s); padding: .5em .6em .55em; min-width: 0; }
.twj-card.new { box-shadow: inset 0 0 0 2px rgba(255,210,122,0.6); }
.twj-card svg { display: block; width: 100%; height: 3.4em; color: #04131d; }
.twj-card.unk svg { color: #0c2738; filter: drop-shadow(0 0 1px rgba(169,203,224,0.35)); }
.twj-card b { display: block; font-weight: 600; font-size: .92em; margin-top: .25em; overflow-wrap: anywhere; }
.twj-card.unk b { color: var(--ui-quiet); font-weight: 500; }
.twj-card span { display: block; color: var(--ui-quiet); font-size: .78em; line-height: 1.35; margin-top: .1em; }
.twj-grid.big { grid-template-columns: repeat(auto-fill, minmax(min(100%, 15em), 1fr)); }
.twj-grid.big .twj-card svg { height: 4.6em; }
.twj-glyph { height: 3.4em; display: grid; place-items: center; }
.twj-glyph svg { width: 70%; height: 100%; }
.twj-sets { display: grid; gap: .45em; }
.twj-set { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .2em 1em; align-items: center; background: rgba(255,255,255,0.05); border-radius: var(--ui-radius-s); padding: .55em .8em; }
.twj-set b { font-weight: 600; }
.twj-set .d { color: var(--ui-quiet); font-size: .82em; }
.twj-set .rw { text-align: right; font-size: .85em; color: var(--ui-accent); white-space: nowrap; }
.twj-set.done .rw { color: #8fe3b0; }
.twj-bar2 { grid-column: 1 / -1; height: .4em; border-radius: .2em; background: rgba(255,255,255,0.12); overflow: hidden; }
.twj-bar2 i { display: block; height: 100%; background: var(--ui-accent); border-radius: .2em; }
.twj-set.done .twj-bar2 i { background: #8fe3b0; }
.twj-hats { display: flex; gap: .45em; flex-wrap: wrap; }
.twj-hat { appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em .8em .4em .5em; background: rgba(255,255,255,0.08); color: var(--ui-ink); font: inherit; font-size: .9em; cursor: pointer; display: flex; align-items: center; gap: .5em; }
.twj-hat i { width: 1.2em; height: 1.2em; border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(0,0,0,0.25); }
.twj-hat.on { box-shadow: inset 0 0 0 2px var(--ui-accent); }
.twj-hat[disabled] { opacity: .45; cursor: default; }
.twj-foot { margin: 0; text-align: center; color: var(--ui-ink); opacity: .8; font-size: .85em; }
.twj-foot.knows:not(:hover) { opacity: 0; }
.twj kbd { display: inline-block; background: rgba(255,255,255,0.13); border-radius: 4px; border-bottom: 2px solid rgba(255,255,255,0.18); padding: 0 .45em; font: inherit; font-size: .9em; }
.twj-toast { position: fixed; left: max(16px, env(safe-area-inset-left)); top: calc(max(16px, env(safe-area-inset-top)) + 150px); z-index: 30; max-width: min(24em, calc(100vw - 32px));
  padding: .5em .9em; border-radius: ${UI.radius}px; background: ${UI.panel}; color: ${UI.ink}; pointer-events: none; opacity: 0; transform: translateX(-6px);
  transition: opacity .25s, transform .25s; font: 400 ${UI.fontSize}px/${UI.lineHeight} ${UI.fontFamily}; }
.twj-toast.on { opacity: 1; transform: none; }
.twj-toast b { color: ${UI.accent}; font-weight: 600; }
.twj-toast b + span { display: block; }

.twj [hidden] { display: none !important; }
.twj-tools { display: grid; grid-template-columns: minmax(10em, 1.5fr) repeat(4, minmax(7em, 1fr)) auto; gap: .45em; margin-bottom: .6em; align-items: stretch; }
.twj-tools input, .twj-tools select, .twj-tools button { min-width: 0; min-height: 2.4em; appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em .7em; background: var(--ui-fill); color: var(--ui-ink); font: inherit; font-size: .92em; }
.twj-tools select { cursor: pointer; padding-right: 1.6em; background-image: linear-gradient(45deg, transparent 50%, #a9cbe0 50%), linear-gradient(135deg, #a9cbe0 50%, transparent 50%); background-position: calc(100% - 1em) 55%, calc(100% - .65em) 55%; background-size: .4em .4em, .4em .4em; background-repeat: no-repeat; }
.twj-tools select option { background: #0c2738; color: var(--ui-ink); }
.twj-tools input::placeholder { color: var(--ui-quiet); opacity: .8; }
.twj-tools button { cursor: pointer; }
.twj-tools button:hover, .twj-tools select:hover { background: rgba(255,255,255,0.16); }
.twj-count { grid-column: 1 / -1; color: var(--ui-quiet); font-size: .85em; font-variant-numeric: tabular-nums; }
.twj-count b { color: var(--ui-ink); font-weight: 600; }
.twj-sp { appearance: none; border: 0; display: block; width: 100%; text-align: left; font: inherit; color: inherit; cursor: pointer; position: relative; content-visibility: auto; contain-intrinsic-size: auto 9em; }
.twj-sp:hover { background: rgba(255,255,255,0.1); }
.twj-sp .pt { display: block; aspect-ratio: 2 / 1; width: 100%; position: relative; }
.twj-sp .pt svg, .twj-sp .pt img { display: block; width: 100%; height: 100%; object-fit: contain; }
.twj-sp.unk .pt svg { color: #0c2738; }
.twj-sp i.rar { position: absolute; top: .35em; right: .4em; }
.twj-grid.sp { grid-template-columns: repeat(auto-fill, minmax(min(100%, 11em), 1fr)); }
.twj-rar { display: inline-block; font-style: normal; font-size: .72em; line-height: 1.5; padding: 0 .55em; border-radius: 1em; background: rgba(8,30,46,0.7); border: 1px solid currentColor; white-space: nowrap; font-weight: 600; letter-spacing: .01em; }
.twj-rar.common { color: #b9d4e6; } .twj-rar.uncommon { color: #8fe3b0; } .twj-rar.rare { color: #8cc4ff; } .twj-rar.legendary { color: var(--ui-accent); background: rgba(60,40,6,0.75); }
.twj-rar.prot { color: #f0b8a8; } .twj-rar.got { color: #8fe3b0; border-color: transparent; background: rgba(143,227,176,0.14); } .twj-rar.saw { color: var(--ui-accent); border-color: transparent; background: rgba(255,210,122,0.14); } .twj-rar.nope { color: var(--ui-quiet); border-color: transparent; background: rgba(255,255,255,0.08); }
.twj-empty { text-align: center; color: var(--ui-quiet); padding: 2em 0; }
.twj-empty button { margin-left: .5em; appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em 1em; background: rgba(255,255,255,0.12); color: var(--ui-ink); font: inherit; cursor: pointer; }
.twj-nav { display: flex; align-items: center; gap: .45em; margin-bottom: .7em; flex-wrap: wrap; }
.twj-nav button { appearance: none; border: 0; border-radius: var(--ui-radius-s); padding: .4em .9em; min-height: 2.4em; background: rgba(255,255,255,0.1); color: var(--ui-ink); font: inherit; font-size: .92em; cursor: pointer; }
.twj-nav button:hover { background: rgba(255,255,255,0.2); }
.twj-nav button[disabled] { opacity: .4; cursor: default; }
.twj-nav span { margin-left: auto; color: var(--ui-quiet); font-size: .85em; font-variant-numeric: tabular-nums; }
.twj-det { display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr); gap: 1em 1.4em; align-items: start; }
.twj-det .pic { border-radius: var(--ui-radius); background: radial-gradient(ellipse at 50% 40%, rgba(60,140,170,0.35), rgba(6,24,38,0.55) 75%); padding: .8em; aspect-ratio: 2 / 1; display: block; }
.twj-det .pic svg, .twj-det .pic img { display: block; width: 100%; height: 100%; object-fit: contain; }
.twj-det.unk .pic svg { color: #0a2232; filter: drop-shadow(0 0 1px rgba(169,203,224,0.5)); }
.twj-det h2 { font-size: 1.55em; font-weight: 600; margin: 0 0 .25em; color: var(--ui-ink); }
.twj-det .lat { margin: .1em 0 .5em; font-style: italic; color: var(--ui-quiet); }
.twj-det .tags { display: flex; gap: .4em; flex-wrap: wrap; margin-bottom: .7em; }
.twj-facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .3em 1em; margin: 0; }
.twj-facts dt { color: var(--ui-quiet); font-size: .88em; }
.twj-facts dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.twj-det ul { margin: .8em 0 0; padding-left: 1.2em; } .twj-det li { margin: .25em 0; }
.twj-note { margin: .8em 0 0; padding: .5em .8em; border-radius: var(--ui-radius-s); background: rgba(240,184,168,0.12); color: #f6d3c8; font-size: .92em; }
.twj-field { margin: .8em 0 0; color: #cfe0e6; font-size: .92em; line-height: 1.45; }
.twj-hint { margin: .8em 0 0; color: var(--ui-quiet); }
.twj-det .wide { grid-column: 1 / -1; }
/* wide windows: the pages stand in one quiet list down the left side, in groups, with the counts lined up at its right edge; a page with
   nothing found yet is fainter. Narrow or low windows: one row that slides sideways, so the page itself starts near the top. */
.twj-tab.none { color: rgba(169,203,224,0.62); }
.twj-tab.on.none { color: var(--ui-ink); }
@media (min-width: 761px) and (min-height: 521px) {
  .twj-scroll { padding-top: 0; padding-bottom: 0; }
  .twj-col { display: grid; grid-template-columns: 13.6em minmax(0, 1fr); column-gap: .8em; row-gap: 0; align-items: start; width: min(68em, 100%); align-content: start; }
  .twj-top { grid-column: 1 / -1; top: 0; margin: 0; padding: 14px 0 .62em; background: linear-gradient(rgba(4,16,26,0.96) calc(100% - .62em), rgba(4,16,26,0)); }
  .twj-bar { padding-top: 6px; padding-bottom: 6px; }
  .twj-bar h1 { font-size: 1.3em; }
  .twj-bar p { display: none; }   /* the same three counts stand in the list */
  .twj-tabs { position: sticky; top: calc(14px + 2.3em + 12px + .62em); flex-direction: column; flex-wrap: nowrap; gap: 1px; padding: 6px; max-height: calc(100vh - 14px - 2.3em - 12px - .62em - 14px); overflow-y: auto; scrollbar-width: none; background: var(--ui-panel-menu); }
  .twj-tab { display: flex; align-items: baseline; justify-content: space-between; gap: .6em; flex: none; min-height: 1.86em; padding: .2em .7em; line-height: 1.35; text-align: left; font-size: .96em; }
  .twj-tab small { margin: 0; font-size: .78em; opacity: .75; }
  .twj-tab.grp { margin-top: 11px; }
  .twj-tab.grp::before { content: ""; position: absolute; left: .7em; right: .7em; top: -6px; height: 1px; background: var(--ui-line); }
  .twj-tab { position: relative; }
  .twj-page { margin-bottom: .6em; }
  .twj-foot { grid-column: 2; margin-bottom: 14px; }
}
@media (min-width: 761px) and (min-height: 521px) and (max-height: 780px) { .twj-tab { min-height: 1.7em; padding-block: .1em; } .twj-tab.grp { margin-top: 9px; } .twj-tab.grp::before { top: -5px; } }
@media (max-width: 760px), (max-height: 520px) {
  .twj-bar p { display: none; }
  .twj-tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; overscroll-behavior-x: contain; }
  .twj-tab { flex: none; }
  .twj-bar h1 { font-size: 1.2em; } .twj-bar p { font-size: .8em; }
}
.twj-tabs::-webkit-scrollbar { display: none; }
@media (max-width: 760px) { .twj-det { grid-template-columns: minmax(0, 1fr); } .twj-tools { grid-template-columns: 1fr 1fr; } .twj-tools input { grid-column: 1 / -1; }
  .twj-tabs { gap: 2px; padding: 3px; } .twj-tab { padding: .35em .6em; min-height: 2.6em; } .twj-tab small { display: block; margin: 0; }
  .twj-bar { padding: 8px 10px; } .twj-page { padding: 10px; } .twj-nav button, .twj-tools input, .twj-tools select, .twj-tools button { min-height: 2.7em; } }
@media (prefers-reduced-motion: reduce) { .twj.on { animation: none; } .twj-toast { transition: none; } }
`;

// While a journal is open its keys must come before every other window-level key handler (the inventory's I and Tab, for one,
// would otherwise fire while you type in the search box). Module code runs before the game creates those handlers, so this
// gate is first in line; it does nothing while the journal is closed.
const keyGates = new Set();
if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { for (const g of keyGates) if (g.isOpen()) g.onKey(e); }, true);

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
    if (!j.p || typeof j.p !== 'object' || Array.isArray(j.p)) j.p = {};
    if (j.h === undefined) j.h = null;
    return j;
  }
  const caught = () => (state.g.stats && state.g.stats.best) || {};
  const known = new Set();
  const fresh = new Set();   // entries found since the journal was last opened (highlighted)
  function rebuildKnown() { known.clear(); for (const id of J().s) known.add(id); for (const id of Object.keys(caught())) known.add(id); }
  const species = ALL_SPECIES();   // the home book: the sets and their rewards count these
  // Phase 12 (1.4): the far coral species (sealife.js FAR_SPECIES) have pages too. The encyclopedia lists one where the region lists
  // it (sealife.js listedHere) or once it is in this journal, so at home a new game's book is the home book as it always was.
  const FAR = (SL.FAR_SPECIES || []).filter((s) => !species.some((h) => h.id === s.id));
  const spById = new Map([...species, ...FAR].map((s) => [s.id, s]));
  const book = () => { const x = FAR.filter((s) => known.has(s.id) || (SL.listedHere && SL.listedHere(s))); return x.length ? [...species, ...x] : species; };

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

  function seaLandmarks() {   // landmarks.js: the sea landmarks between the islands
    const L = window.__tw && window.__tw.landmarks, pl = L && Array.isArray(L.places) ? L.places : [];
    return pl.map((p) => ({ name: p.name, note: p.note, surface: p.surface, found: !!p.found, rumoured: !!p.rumoured, hint: p.hint, paper: p.paper }));
  }

  // ---------- sets and rewards ----------
  const extraSets = [];   // other modules' sets: fn() -> [{ id, name, desc, have, need, money, hat? }] (paid like the built-in ones)
  function sets() {
    const out = [];
    const rewardFor = { reef: 500, kelp: 700, wreck: 700, flats: 500, open: 900, deep: 1200 };   // econ (docs/PROGRESSION.md 5.6): 20 to 40 minutes of income when the set is usually finished
    for (const [k, label] of ZONE_KINDS) {
      const list = species.filter((s) => (s.zones || []).includes(k));
      if (!list.length) continue;
      out.push({ id: 'z-' + k, name: `${label} life`, desc: `See every creature that lives ${ZONE_WHERE[k]}.`, have: list.filter((s) => known.has(s.id)).length, need: list.length, money: rewardFor[k] ?? 500 });
    }
    const isl = foundIslands(), zs = seenZones(), up = underwaterPlaces();
    out.push({ id: 'zones', name: 'Every sea', desc: 'Sail into every named sea area.', have: ZONES.filter((Z) => zs.has(Z.id)).length, need: ZONES.length, money: 800, hat: 'kelp' });
    out.push({ id: 'islands', name: 'Every island', desc: 'Find all eight islands.', have: ISLANDS.filter((I) => isl.has(I.id)).length, need: ISLANDS.length, money: 1000, hat: 'coral' });
    const e = J().e;
    out.push({ id: 'encounters', name: 'Rare moments', desc: 'Witness every encounter.', have: ENCOUNTERS.filter((E) => e[E.id]).length, need: ENCOUNTERS.length, money: 1500, hat: 'abyss' });
    if (up.length) out.push({ id: 'places', name: 'Hidden places', desc: 'Find every hidden place, under water and ashore.', have: up.filter((p) => p.found).length, need: up.length, money: 1200, hat: 'pearl' });
    out.push({ id: 'all', name: 'The whole sea', desc: 'See every creature in this journal.', have: species.filter((s) => known.has(s.id)).length, need: species.length, money: 5000, hat: 'gold' });
    const legends = species.filter((s) => s.rarity === 'legendary');   // econ: the first legend of each kind marked; the sale price stays so a legend cannot be farmed
    if (legends.length) out.push({ id: 'legends', name: 'Legends', desc: 'See every legendary fish.', have: legends.filter((s) => known.has(s.id)).length, need: legends.length, money: 3000 });
    for (const f of extraSets) { try { for (const x of f() || []) out.push(x); } catch (e) { console.warn(`A journal set failed (${e.message})`); } }   // birding.js: the bird sets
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
    { const a = rec(id); if (!a[2]) a[2] = state.g.day | 0; if (how !== 'caught' && !a[1]) a[1] = 1; seenAt.set(id, clockT); }
    toast(`New in your journal: <b>${esc(sp.name)}</b>.`);
    dirty = true; rewardCheckT = 0.3;
    return true;
  }
  // Records per species: [caught, seen, first seen day, biggest g, its length cm, its day]
  function rec(id) { const P = J().p; let a = P[id]; if (!Array.isArray(a)) a = P[id] = [0, 0, 0, 0, 0, 0]; else if (a.length > 6) a.length = 6; return a; }   // (an old save's seventh slot, a count of let-go undersize fish, is dropped)
  const recOf = (id) => { const a = J().p[id]; return Array.isArray(a) ? a : null; };
  let clockT = 0; const seenAt = new Map();
  function bumpSeen(id, cooldown = 90) {
    const last = seenAt.get(id); if (last != null && clockT - last < cooldown) return;
    seenAt.set(id, clockT);
    const a = rec(id); if (a[1] < 9999) a[1]++; if (!a[2]) a[2] = state.g.day | 0;
    dirty = true;
  }
  state.on('catch', (item) => {
    if (!item || !item.speciesId) return;
    noteSpecies(item.speciesId, 'caught');
    if (!spById.has(item.speciesId)) return;
    const a = rec(item.speciesId), day = item.caughtDay ?? state.g.day;
    if (a[0] < 9999) a[0]++; if (a[1] < 9999) a[1]++; if (!a[2]) a[2] = day | 0;
    const g = Math.round((item.weight || 0) * 1000);
    if (g > a[3]) { a[3] = g; a[4] = Math.round((item.length || 0) * 100); a[5] = day | 0; }
    dirty = true;
  });
  state.on('sighting', (id) => { if (!noteSpecies(id, 'seen')) bumpSeen(id); });
  state.on('encounter', (id) => {
    const e = J().e, first = !e[id]; e[id] = Math.min(999, (e[id] || 0) + 1);
    if (first) { const E = ENCOUNTERS.find((x) => x.id === id) || SEA_ENCOUNTERS.find((x) => x.id === id); fresh.add('e:' + id); if (E) toast(`New encounter in your journal: <b>${esc(E.name)}</b>.`, 5); }
    dirty = true; rewardCheckT = 0.3;
  });
  state.on('load', () => { for (const a of Object.values(J().p)) if (Array.isArray(a) && a.length > 6) a.length = 6; rebuildKnown(); fresh.clear(); applyHat(); dirty = true; toasts.length = 0; toastT = 0; toastEl.classList.remove('on'); });   // (notices of the game before are not this one's)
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
      const h = hits[i], id = h.species.id, kn = known.has(id);
      if (kn && (!spById.has(id) || (seenAt.has(id) && clockT - seenAt.get(id) < 90))) continue;
      const dx = h.x - cx, dy = h.y - cy, dz = h.z - cz, d = Math.hypot(dx, dy, dz) || 1;
      const reach = inWater && camUnder ? 5 + h.radius * 2.5 : 14 + h.radius * 2;
      if (d > reach) continue;
      if ((dx * _f.x + dy * _f.y + dz * _f.z) / d < 0.78) continue;   // within about 38 degrees of the view
      if (!(inWater && camUnder) && h.y < -3.5) continue;              // from above water only what is near the surface
      if (kn) bumpSeen(id); else noteSpecies(id, 'seen');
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
  const top = el('div', 'twj-top', col);   // the title bar and the tabs stay at the top while the page scrolls under them
  const bar = el('div', 'twj-bar', top);
  const head = el('div', '', bar); head.innerHTML = '<h1>Journal</h1><p></p>';
  const sumEl = head.querySelector('p');
  const xBtn = el('button', 'twj-x', bar); xBtn.type = 'button'; xBtn.textContent = 'Close';
  xBtn.addEventListener('click', () => api.close());
  const tabs = el('div', 'twj-tabs', col); tabs.setAttribute('role', 'tablist');
  /** The open page's tab stays in sight where the tabs are one sliding row (nothing to do while the journal is not on screen). */
  function showTab(b) { if (tabs.scrollWidth > tabs.clientWidth + 1) tabs.scrollLeft += (b.getBoundingClientRect().left - tabs.getBoundingClientRect().left) - (tabs.clientWidth - b.offsetWidth) / 2; }
  const mkTab = ([id, label]) => { const b = el('button', 'twj-tab', tabs); b.type = 'button'; b.dataset.page = id; b.setAttribute('role', 'tab'); b.innerHTML = `${label}<small></small>`; b.addEventListener('click', () => { page = id; render(); scroller.scrollTop = 0; }); return b; };
  // the order of the pages: what lives in the sea, where you have been, whom you met, finding the way, and what you keep. A page nobody listed goes last.
  const GROUPS = [['creatures', 'birds', 'landlife', 'encounters'], ['places', 'caves', 'glowbays', 'wrecks', 'lost'], ['quests', 'jobs', 'people', 'rescues'], ['voyages', 'nightvoyages', 'stars', 'wayfind', 'lighthouse', 'year'], ['rewards', 'achievements', 'photos', 'discs']];
  const rankOf = (id) => { const g = GROUPS.findIndex((G) => G.includes(id)); return g < 0 ? 99e2 : g * 100 + GROUPS[g].indexOf(id); };
  const tabBtns = PAGES.map(mkTab);
  function sortTabs() {
    PAGES.sort((a, b) => rankOf(a[0]) - rankOf(b[0]));   // (stable: unlisted pages keep the order they came in)
    tabBtns.sort((a, b) => rankOf(a.dataset.page) - rankOf(b.dataset.page));
    let g = 0; for (const b of tabBtns) { tabs.appendChild(b); const n = Math.floor(rankOf(b.dataset.page) / 100); b.classList.toggle('grp', n !== g); g = n; }
  }
  sortTabs();
  const extraPages = new Map();   // pages other modules add with api.addPage (ruins.js: Lost people)
  const pageEl = el('div', 'twj-page', col); pageEl.setAttribute('role', 'tabpanel');
  const foot = el('p', 'twj-foot', col); foot.innerHTML = '' + kbd('J') + ' or ' + kbd('Esc') + ' close · <kbd>←</kbd> <kbd>→</kbd> turn the page · <kbd>/</kbd> search creatures';
  for (const t of ['pointerdown', 'mousedown', 'wheel', 'contextmenu', 'touchstart']) root.addEventListener(t, (e) => e.stopPropagation(), { passive: t === 'wheel' || t === 'touchstart' });
  pageEl.addEventListener('click', (e) => {
    const b = e.target.closest('.twj-hat'); if (!b || b.disabled) return;
    setHat(b.dataset.hat === '' ? null : b.dataset.hat); render();
  });
  const toastEl = el('div', 'twj-toast', document.body); toastEl.setAttribute('role', 'status');
  const toasts = []; let toastT = 0;
  function toast(html, secs = 3.6) { toasts.push([html, secs]); if (toasts.length > 4) toasts.splice(Math.max(0, toasts.findIndex(([h]) => h.startsWith('New in your journal'))), 1); }   // (too many: a new species goes before a finished set)

  let page = 'creatures', isOpen = false, uid = 0;

  function counts() {
    const isl = foundIslands(), zs = seenZones(), up = underwaterPlaces(), e = J().e;
    return {
      creatures: (() => { const b = book(); return [b.filter((s) => known.has(s.id)).length, b.length]; })(),
      encounters: [ENCOUNTERS.filter((E) => e[E.id]).length, ENCOUNTERS.length],
      places: (() => { const sl = seaLandmarks(); return [ISLANDS.filter((I) => isl.has(I.id)).length + ZONES.filter((Z) => zs.has(Z.id)).length + up.filter((p) => p.found).length + sl.filter((p) => p.found).length, ISLANDS.length + ZONES.length + up.length + sl.length]; })(),
      rewards: (() => { const s = sets(); return [s.filter((x) => x.paid).length, s.length]; })(),
    };
  }
  function card(svg, name, sub, cls = '') { return `<div class="twj-card ${cls}">${svg}<b>${name}</b><span>${sub}</span></div>`; }
  // ---------- the encyclopedia (Creatures page) ----------
  const ui = { q: '', zone: '', rarity: '', status: '', sort: 'habitat', desc: false, sel: null };
  const SORTS = [['habitat', 'Habitat'], ['name', 'Name'], ['rarity', 'Rarity'], ['size', 'Size'], ['depth', 'Depth'], ['price', 'Price']];
  const GUIDE = new Map([...species, ...FAR].map((s, i) => [s.id, i]));
  const zoneLabel = (z) => (ZONE_KINDS.find(([k]) => k === z) || [z, z.charAt(0).toUpperCase() + z.slice(1)])[1];
  const zonesText = (sp) => (sp.zones || []).map(zoneLabel).join(', ');
  const statusOf = (sp) => { const a = recOf(sp.id); return caught()[sp.id] != null || (a && a[0] > 0) ? 'caught' : known.has(sp.id) ? 'seen' : 'unknown'; };
  const groupOf = (sp) => { const k = sp.encounter ? null : (sp.zones || [])[0]; return ZONE_KINDS.some(([z]) => z === k) ? k : null; };
  let shown = [];        // the filtered, sorted list on screen
  let cre = null, oth = null, listEl = null, detEl = null, countEl = null, qEl = null, selEls = {}, dirBtn = null;
  let listScroll = 0, rovingId = null, searchT = 0;

  function matches(sp) {
    const I = speciesInfo(sp), st = statusOf(sp), kn = st !== 'unknown';
    if (ui.zone === 'encounter' ? !sp.encounter : ui.zone && !(sp.zones || []).includes(ui.zone)) return false;
    if (ui.rarity && I.rarity !== ui.rarity) return false;
    if (ui.status === 'caught' ? st !== 'caught' : ui.status === 'seen' ? st !== 'seen' : ui.status === 'unknown' ? st !== 'unknown' : false) return false;
    const q = ui.q.trim().toLowerCase();
    if (q && !(kn && (sp.name.toLowerCase().includes(q) || I.latin.toLowerCase().includes(q)))) return false;   // unknown names are never searchable
    return true;
  }
  function computeShown() {
    const list = book().filter(matches), cmp = (x, y) => GUIDE.get(x.id) - GUIDE.get(y.id);
    const I = speciesInfo;
    const price = (s) => I(s).typicalPrice || Infinity;
    const keyed = {
      name: (x, y) => { const kx = known.has(x.id), ky = known.has(y.id); return kx !== ky ? (kx ? -1 : 1) : kx ? x.name.localeCompare(y.name) : cmp(x, y); },
      rarity: (x, y) => I(x).rank - I(y).rank || cmp(x, y),
      size: (x, y) => I(x).typical - I(y).typical || cmp(x, y),
      depth: (x, y) => (I(x).depth ? I(x).depth[0] : 0) - (I(y).depth ? I(y).depth[0] : 0) || cmp(x, y),
      price: (x, y) => (price(x) === price(y) ? 0 : price(x) < price(y) ? -1 : 1) || cmp(x, y),
    }[ui.sort];
    if (keyed) { list.sort(keyed); if (ui.desc) list.reverse(); }
    else list.sort(cmp);
    return list;
  }
  function hintFor(sp) {
    const I = speciesInfo(sp);
    if (sp.encounter) return 'Seen only in a rare encounter.';
    const z = (sp.zones || []).slice(0, 2).map((k) => ZONE_WHERE[k]).filter(Boolean).join(' and ');
    return `Lives ${z || 'somewhere out there'}${TIME_HINT[I.time] ? ', ' + TIME_HINT[I.time] : ''}.`;
  }
  function portraitHTML(sp, kn, cls = '') {
    const url = kn && portraitUrls.get(sp.id);
    return url ? `<img src="${url}" alt="" decoding="async">` : silhouetteSVG(sp, kn, 'j' + (uid++));
  }
  function cardHTML(sp, i) {
    const id = sp.id, st = statusOf(sp), kn = st !== 'unknown', I = speciesInfo(sp), a = recOf(id), bw = Math.max(caught()[id] ?? 0, a ? a[3] / 1000 : 0);
    const sub = st === 'caught' ? `Caught${bw > 0 ? ` · best ${fmtKg(bw)}` : ''}` : st === 'seen' ? 'Seen, not caught yet' : hintFor(sp);
    return `<button type="button" class="twj-card twj-sp ${kn ? '' : 'unk'} ${fresh.has('s:' + id) ? 'new' : ''}" data-id="${id}" tabindex="${id === rovingId ? 0 : -1}">`
      + `<span class="pt" data-pt="${kn ? id : ''}">${portraitHTML(sp, kn)}</span><i class="twj-rar rar ${I.rarity}">${RARITIES[I.rank][1]}</i>`
      + `<b>${kn ? esc(sp.name) : 'Unknown'}</b><span>${esc(sub)}</span></button>`;
  }
  function renderList() {
    shown = computeShown();
    if (!shown.some((s) => s.id === rovingId)) rovingId = shown.length ? shown[0].id : null;
    let h = '';
    if (!shown.length) {
      h = `<p class="twj-empty">No creatures match these filters.<button type="button" data-act="clear">Clear filters</button></p>`;
    } else if (ui.sort === 'habitat') {
      const groups = [...ZONE_KINDS.map(([k, label]) => [k, label]), [null, 'Rare and elsewhere']];
      for (const [k, label] of groups) {
        const L = shown.filter((s) => groupOf(s) === k); if (!L.length) continue;
        const all = book().filter((s) => groupOf(s) === k);
        h += `<h2>${esc(label)}<span>${all.filter((s) => known.has(s.id)).length} of ${all.length} found</span></h2><div class="twj-grid sp">${L.map(cardHTML).join('')}</div>`;
      }
    } else h = `<div class="twj-grid sp">${shown.map(cardHTML).join('')}</div>`;
    const fa = document.activeElement, fid = fa && listEl.contains(fa) && fa.closest ? (fa.closest('.twj-sp') || {}).dataset?.id : null;
    listEl.innerHTML = h;
    if (fid) { const c = [...listEl.querySelectorAll('.twj-sp')].find((n) => n.dataset.id === fid); if (c) c.focus({ preventScroll: true }); }   // a re-render keeps the focused card
    // portraits: lazily, as cards come into view
    if (io) { io.disconnect(); for (const n of listEl.querySelectorAll('.pt[data-pt]:not([data-pt=""])')) if (!portraitUrls.has(n.dataset.pt)) io.observe(n); }
    else for (const s of shown.slice(0, 60)) if (known.has(s.id)) wantPortrait(s.id);
  }
  function updateTools() {
    const b = book(), f = b.filter((s) => known.has(s.id)).length, c = b.filter((s) => statusOf(s) === 'caught').length;
    const filtered = ui.q || ui.zone || ui.rarity || ui.status;
    countEl.innerHTML = `<b>${f} of ${b.length} found</b> · ${c} caught${filtered ? ` · showing ${shown.length}` : ''}`;
    qEl.value = ui.q; for (const k of ['zone', 'rarity', 'status', 'sort']) selEls[k].value = ui[k];
    dirBtn.disabled = ui.sort === 'habitat'; dirBtn.textContent = ui.desc && ui.sort !== 'habitat' ? 'Reversed' : 'Reverse';
    dirBtn.setAttribute('aria-pressed', ui.desc && ui.sort !== 'habitat');
  }
  function buildCreatures() {
    cre = el('div', 'twj-cre', pageEl); oth = el('div', 'twj-oth', pageEl);
    const tools = el('div', 'twj-tools', cre); tools.setAttribute('role', 'search');
    qEl = el('input', '', tools); qEl.type = 'search'; qEl.placeholder = 'Search by name'; qEl.setAttribute('aria-label', 'Search creatures by name'); qEl.autocomplete = 'off'; qEl.spellcheck = false;
    const mk = (key, label, opts) => { const sel = el('select', '', tools); sel.setAttribute('aria-label', label); sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(''); selEls[key] = sel; sel.addEventListener('change', () => { ui[key] = sel.value; if (key === 'sort') ui.desc = false; refreshList(); }); };
    mk('zone', 'Filter by zone', [['', 'All zones'], ...ZONE_KINDS, ['encounter', 'Rare encounters']]);
    mk('rarity', 'Filter by rarity', [['', 'Any rarity'], ...RARITIES]);
    mk('status', 'Filter by progress', [['', 'Everything'], ['caught', 'Caught'], ['seen', 'Seen, not caught'], ['unknown', 'Not found yet']]);
    mk('sort', 'Sort by', SORTS.map(([v, t]) => [v, 'Sort: ' + t]));
    dirBtn = el('button', '', tools); dirBtn.type = 'button'; dirBtn.addEventListener('click', () => { ui.desc = !ui.desc; refreshList(); });
    countEl = el('div', 'twj-count', tools); countEl.setAttribute('aria-live', 'polite');
    qEl.addEventListener('input', () => { ui.q = qEl.value; clearTimeout(searchT); searchT = setTimeout(refreshList, 60); });
    listEl = el('div', 'twj-list', cre); detEl = el('div', 'twj-detwrap', cre); detEl.hidden = true;
    listEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="clear"]')) { Object.assign(ui, { q: '', zone: '', rarity: '', status: '' }); refreshList(); return; }
      const c = e.target.closest('.twj-sp'); if (c) selectSpecies(c.dataset.id);
    });
    listEl.addEventListener('focusin', (e) => {
      const c = e.target.closest && e.target.closest('.twj-sp'); if (!c) return;
      const old = listEl.querySelector('.twj-sp[tabindex="0"]'); if (old && old !== c) old.tabIndex = -1;
      c.tabIndex = 0; rovingId = c.dataset.id;
    });
    detEl.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      if (b.dataset.act === 'back') backToList(); else stepSpecies(b.dataset.act === 'prev' ? -1 : 1);
    });
  }
  function refreshList() { if (!cre) return; renderList(); updateTools(); }

  // portraits: one at a time, only for species you have found
  const portraitQ = []; let portraitBusy = false;
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) { const id = e.target.dataset.pt; io.unobserve(e.target); if (id) wantPortrait(id); }
  }, { root: scroller, rootMargin: '300px 0px' }) : null;
  function wantPortrait(id, first = false) {
    if (!known.has(id) || portraitFailed.has(id)) return;
    if (portraitUrls.has(id)) { applyPortrait(id); return; }
    const i = portraitQ.indexOf(id); if (i >= 0) { if (!first) return; portraitQ.splice(i, 1); }
    if (first) portraitQ.unshift(id); else portraitQ.push(id);
  }
  function applyPortrait(id) {
    const url = portraitUrls.get(id); if (!url || !cre) return;
    for (const n of cre.querySelectorAll('[data-pt]')) if (n.dataset.pt === id) n.innerHTML = `<img src="${url}" alt="" decoding="async">`;
  }
  function pumpPortraits() {
    if (portraitBusy || !portraitQ.length) return;
    const id = portraitQ.shift(), sp = spById.get(id);
    if (!sp || portraitUrls.has(id)) return;
    portraitBusy = true;
    makePortrait(sp).then((url) => { portraitBusy = false; if (url) { portraitUrls.set(id, url); applyPortrait(id); } else portraitFailed.add(id); }, () => { portraitBusy = false; portraitFailed.add(id); });
  }

  // one species
  function selectSpecies(id) {
    if (!spById.has(id)) return;
    if (!ui.sel) listScroll = scroller.scrollTop;
    ui.sel = id; rovingId = id; renderDetail(); scroller.scrollTop = 0;
    const b = detEl.querySelector('[data-act="back"]'); if (b) b.focus({ preventScroll: true });
  }
  function backToList() {
    const id = ui.sel; ui.sel = null; renderDetail(); scroller.scrollTop = listScroll;
    const c = id && [...listEl.querySelectorAll('.twj-sp')].find((n) => n.dataset.id === id);
    if (c) { c.tabIndex = 0; c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); }
  }
  function stepSpecies(d) {
    const i = shown.findIndex((s) => s.id === ui.sel); if (i < 0 || shown.length < 2) return;
    ui.sel = shown[(i + d + shown.length) % shown.length].id; rovingId = ui.sel; renderDetail(); scroller.scrollTop = 0;
    const b = detEl.querySelector(`[data-act="${d < 0 ? 'prev' : 'next'}"]`); if (b) b.focus({ preventScroll: true });
  }
  const dayText = (d) => `Day ${d}`;
  function renderDetail() {
    const sp = ui.sel && spById.get(ui.sel);
    listEl.hidden = !!sp; detEl.hidden = !sp;
    cre.querySelector('.twj-tools').hidden = !!sp;
    if (!sp) { detEl.innerHTML = ''; return; }
    const id = sp.id, st = statusOf(sp), kn = st !== 'unknown', I = speciesInfo(sp), a = recOf(id), best = caught();
    const bw = Math.max(best[id] ?? 0, a ? a[3] / 1000 : 0), nCaught = Math.max(a ? a[0] : 0, st === 'caught' ? 1 : 0), nSeen = Math.max(a ? a[1] : 0, kn ? 1 : 0);
    const idx = shown.findIndex((s) => s.id === id);
    let h = `<div class="twj-nav"><button type="button" class="twj-back" data-act="back">All creatures</button>`
      + `<button type="button" data-act="prev" ${shown.length < 2 || idx < 0 ? 'disabled' : ''}>Previous</button><button type="button" data-act="next" ${shown.length < 2 || idx < 0 ? 'disabled' : ''}>Next</button>`
      + `<span>${idx >= 0 ? `${idx + 1} of ${shown.length}` : ''}</span></div>`;
    const tags = `<span class="twj-rar ${I.rarity}">${RARITIES[I.rank][1]}</span>`
      + (kn && I.endangered ? '<span class="twj-rar prot">Endangered</span>' : kn && I.prot ? '<span class="twj-rar prot">Protected</span>' : '')
      + `<span class="twj-rar ${st === 'caught' ? 'got' : st === 'seen' ? 'saw' : 'nope'}">${st === 'caught' ? 'Caught' : st === 'seen' ? 'Seen' : 'Not found yet'}</span>`;
    h += `<div class="twj-det ${kn ? '' : 'unk'}"><div><span class="pic" data-pt="${kn ? id : ''}">${portraitHTML(sp, kn)}</span></div><div>`
      + `<h2>${kn ? esc(sp.name) : 'Unknown creature'}</h2>${kn && I.latin ? `<p class="lat">${esc(I.latin)}</p>` : ''}<div class="tags">${tags}</div>`;
    if (kn) {
      const rows = [['Where', sp.encounter ? 'Seen only in a rare encounter' : (zonesText(sp) || 'Unknown')], ['When', TIME_TEXT[I.time]]];
      if (I.depth) rows.push(['Depth', depthText(I.depth)]);
      rows.push(['Size', sizeText(I.size)]);
      rows.push(['Your biggest', bw > 0 ? `${fmtKg(bw)}${a && a[4] ? `, ${a[4]} cm` : ''}${a && a[5] ? `, day ${a[5]}` : ''}` : 'Not caught yet']);
      rows.push(['Times caught', String(nCaught)], ['Times seen', String(nSeen)], ['First seen', a && a[2] ? dayText(a[2]) : 'Before the journal kept dates']);
      rows.push(['Price', I.typicalPrice ? `About ${I.typicalPrice} coins for a typical fish of ${fmtKg(I.typicalKg)}`
        : I.rule === 'release' ? (I.endangered ? 'Not for sale: endangered, so catch and release only. The scientist\'s register in Gullhaven pays for the record.' : 'Not for sale: catch and release. Measured, photographed and let go.')
        : I.rule === 'aquarium' ? 'Not for sale: caught alive for an aquarium tank, or let go.'
        : I.prot ? 'Not for sale' : I.catchable ? 'Market price varies' : 'Cannot be caught']);
      h += `<dl class="twj-facts">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    } else {
      const parts = [hintFor(sp)];
      if (I.depth) parts.push(`Look ${depthHint(I.depth)}.`);
      h += `<p class="twj-hint" style="margin-top:.2em">${esc(parts.join(' '))}</p><p class="twj-hint">${I.catchable ? 'Find it or catch it' : 'Find it'} to fill in this page.</p>`;
    }
    h += '</div>';
    if (kn && I.facts.length) h += `<div class="wide"><ul>${I.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>${I.prot ? `<p class="twj-note">${esc(I.prot)}</p>` : ''}${fieldNote(sp)}</div>`;
    else if (kn && I.prot) h += `<div class="wide"><p class="twj-note">${esc(I.prot)}</p></div>`;
    h += '</div>';
    detEl.innerHTML = h;
    wantPortrait(id, true);
  }
  function renderCreatures() {
    if (!cre) buildCreatures();
    cre.hidden = false; oth.hidden = true;
    renderList(); updateTools(); renderDetail();
  }
  function renderEncounters() {
    const e = J().e;
    let h = `<h2>Encounters<span>${ENCOUNTERS.filter((E) => e[E.id]).length} of ${ENCOUNTERS.length}</span></h2><div class="twj-grid big">`;
    for (const E of ENCOUNTERS) {
      const n = e[E.id] || 0, sp = spById.get(E.species);
      const svg = sp ? silhouetteSVG(sp, n > 0, 'j' + (uid++)) : '<div class="twj-glyph"></div>';
      h += card(svg, n ? esc(E.name) : 'Not yet witnessed', esc(n ? (n === 1 ? 'Seen once.' : `Seen ${n} times.`) : E.hint), (n ? '' : 'unk') + (fresh.has('e:' + E.id) ? ' new' : ''));
    }
    h += '</div>';
    // the open-sea encounters (encounters.js SEA_ENCOUNTERS): shown after the home ones, with their own count, so the home totals and the Rare moments set stay as they were
    h += `<h2>On the open sea<span>${SEA_ENCOUNTERS.filter((E) => e[E.id]).length} of ${SEA_ENCOUNTERS.length}</span></h2><div class="twj-grid big">`;
    for (const E of SEA_ENCOUNTERS) {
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
    const sl = seaLandmarks();
    if (sl.length) {
      h += `<h2>Sea landmarks<span>${sl.filter((p) => p.found).length} of ${sl.length}</span></h2><div class="twj-grid">`;
      for (const p of sl) {
        const svg = p.surface ? SEA_SVG(p.found) : DEEP_SVG(p.found);
        if (p.found) h += card(svg, esc(p.name), esc(p.note) + (p.paper ? `<br><i>${esc(p.paper.title)}:</i> ${esc(p.paper.text)}` : ''));
        else if (p.rumoured) h += card(svg, esc(p.name) + '?', esc(`Rumour: ${p.hint}.`), 'unk');
        else h += card(svg, 'Not found yet', esc(p.surface ? 'Sailors talk of something out on the open sea.' : 'Something lies on the bottom between the islands.'), 'unk');
      }
      h += '</div>';
    }
    if (up.length) {
      h += `<h2>Hidden places<span>${up.filter((p) => p.found).length} of ${up.length}</span></h2><div class="twj-grid">`;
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
    tabBtns.forEach((b) => { const on = b.dataset.page === page; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); const n = c[b.dataset.page] || (extraPages.has(b.dataset.page) && typeof extraPages.get(b.dataset.page).count === 'function' ? extraPages.get(b.dataset.page).count() : null); b.classList.toggle('none', !!n && !n[0]); b.querySelector('small').textContent = n ? `${n[0]} of ${n[1]}` : ''; if (on) showTab(b); });
    sumEl.textContent = `${c.creatures[0]} of ${c.creatures[1]} creatures, ${c.encounters[0]} of ${c.encounters[1]} encounters, ${c.places[0]} of ${c.places[1]} places.`;
    if (page === 'creatures') renderCreatures();
    else { if (!cre) buildCreatures(); cre.hidden = true; oth.hidden = false; oth.innerHTML = extraPages.has(page) ? extraPages.get(page).html() : page === 'encounters' ? renderEncounters() : page === 'places' ? renderPlaces() : renderRewards(); }
    dirty = false;
  }

  function turn(d) { const i = PAGES.findIndex(([id]) => id === page); page = PAGES[(i + d + PAGES.length) % PAGES.length][0]; render(); const b = tabBtns.find((x) => x.dataset.page === page); if (b) b.focus({ preventScroll: true }); }
  const typing = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!isOpen) {
      if (isAction(e, 'journal') && !e.repeat && !typing(e.target)) { if (api.open()) { e.preventDefault(); e.stopImmediatePropagation(); } }
      return;
    }
    if (/^F\d+$/.test(e.code)) return;
    e.stopImmediatePropagation();
    const c = e.code, tgt = e.target;
    if (typing(tgt)) {   // the search box and the drop-downs keep their own keys
      if (c === 'Escape') { e.preventDefault(); if (tgt === qEl && qEl.value) { ui.q = ''; refreshList(); } else tgt.blur(); }
      else if ((c === 'Enter' || c === 'NumpadEnter' || c === 'ArrowDown') && tgt === qEl) { const f = listEl.querySelector('.twj-sp[tabindex="0"]') || listEl.querySelector('.twj-sp'); if (f) { e.preventDefault(); f.focus(); } }
      return;
    }
    const creatures = page === 'creatures' && cre, inTabs = !!(tgt && tgt.closest && tgt.closest('.twj-tabs'));
    if (isAction(e, 'journal')) { e.preventDefault(); if (!e.repeat) api.close(); return; }
    if (c === 'Escape') { e.preventDefault(); if (e.repeat) return; if (creatures && ui.sel) backToList(); else api.close(); return; }
    if (c === 'Backspace' && creatures && ui.sel) { e.preventDefault(); backToList(); return; }
    if (c === 'Slash' && creatures && !ui.sel) { e.preventDefault(); qEl.focus(); return; }
    if (c === 'PageUp' || c === 'PageDown') { e.preventDefault(); turn(c === 'PageUp' ? -1 : 1); return; }
    const onCard = creatures && !ui.sel && tgt && tgt.closest && tgt.closest('.twj-sp');
    if (onCard && (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'Home' || c === 'End')) { e.preventDefault(); moveCard(onCard, c); return; }
    if ((c === 'ArrowLeft' || c === 'ArrowRight') && creatures && ui.sel && !inTabs) { e.preventDefault(); stepSpecies(c === 'ArrowLeft' ? -1 : 1); return; }
    if (c === 'ArrowLeft' || c === 'ArrowRight') { e.preventDefault(); turn(c === 'ArrowLeft' ? -1 : 1); return; }
    if (c === 'ArrowUp' || c === 'ArrowDown') { e.preventDefault(); scroller.scrollBy({ top: c === 'ArrowUp' ? -80 : 80 }); return; }
    if (c === 'Tab' || c === 'Enter' || c === 'Space' || c === 'NumpadEnter') return;   // buttons work as buttons (key-ok: the panel's own keys)
    e.preventDefault();
  }
  // Closed: this listener (registered now, like it always was) catches J. Open: the early gate below has already handled the key.
  window.addEventListener('keydown', (e) => { if (!isOpen) onKey(e); }, true);
  keyGates.add({ isOpen: () => isOpen, onKey });
  // arrow keys move between cards by their place on screen
  function moveCard(cur, key) {
    const cards = [...listEl.querySelectorAll('.twj-sp')], i = cards.indexOf(cur); let t = null;
    if (key === 'Home') t = cards[0]; else if (key === 'End') t = cards[cards.length - 1];
    else if (key === 'ArrowRight') t = cards[i + 1]; else if (key === 'ArrowLeft') t = cards[i - 1];
    else {
      const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, dir = key === 'ArrowDown' ? 1 : -1; let bestRow = null, bd = Infinity;
      for (const n of cards) {
        const q = n.getBoundingClientRect(), dy = (q.top - r.top) * dir; if (dy < r.height * 0.5) continue;
        if (bestRow == null || dy < bestRow - 2) { bestRow = dy; bd = Infinity; t = null; }
        if (Math.abs(dy - bestRow) <= 2) { const dx = Math.abs(q.left + q.width / 2 - cx); if (dx < bd) { bd = dx; t = n; } }
      }
    }
    if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest' }); }
  }

  const api = {
    get isOpen() { return isOpen; },
    /** Turn the open journal to a page (firsthour.js: the work on offer). */
    show(p) { if (isOpen && p !== page && PAGES.some(([id]) => id === p)) { page = p; render(); scroller.scrollTop = 0; const b = tabBtns.find((x) => x.dataset.page === page); if (b) showTab(b); } },
    open(p) {
      if (isOpen) return true;
      if (state.paused || (menu && menu.isOpen) || (map && map.isOpen) || !canOpen()) return false;
      if (inv && inv.isOpen && inv.close) inv.close();
      if (p && PAGES.some(([id]) => id === p)) page = p;
      isOpen = true; pauseHold(state, 'journal', () => isOpen); if (menu) menu.suspend = true;
      foot.classList.toggle('knows', keysKnown('journal'));
      checkRewards(); render(); root.classList.add('on'); scroller.scrollTop = 0;
      const b = tabBtns.find((x) => x.dataset.page === page); if (b) { showTab(b); b.focus({ preventScroll: true }); }
      return true;
    },
    close() {
      if (!isOpen) return;
      isOpen = false; root.classList.remove('on'); pauseRelease(state, 'journal'); if (menu) menu.suspend = false;
      fresh.clear();
      if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    },
    toggle() { return isOpen ? (api.close(), false) : api.open(); },
    update(dt) {
      // another screen took over (the title, a menu, the map): close
      if (isOpen && ((menu && menu.isOpen) || (map && map.isOpen))) api.close();
      if (isOpen && inv && inv.isOpen && inv.close) inv.close();
      if (!state.paused && !isOpen) { clockT += dt; if ((lookT -= dt) <= 0) { lookT = 0.4; look(); } }
      if (rewardCheckT > 0 && (rewardCheckT -= dt) <= 0) checkRewards();
      if (isOpen && dirty) render();
      if (isOpen) pumpPortraits();
      // toasts (hidden while any menu is up)
      if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.classList.remove('on'); }
      else if (toasts.length && !state.paused && !turns.busy()) { const [h, s] = toasts.shift(); turns.hold(s * 1000); toastEl.innerHTML = h; toastEl.classList.add('on'); toastT = s; }
      if (state.paused && !isOpen && toastEl.classList.contains('on') && menu && menu.isOpen) { toastEl.classList.remove('on'); toastT = 0; }
    },
    // for other modules and tests
    selectSpecies: (id) => { page = 'creatures'; if (isOpen) { render(); selectSpecies(id); } else ui.sel = id; },
    openSpecies(id) { if (!spById.has(id)) return false; ui.sel = id; return api.open('creatures'); },
    ency: { ui, shown: () => shown.map((s) => s.id), portraits: () => portraitUrls.size, queued: () => portraitQ.length + (portraitBusy ? 1 : 0), failed: () => [...portraitFailed],
      filter(o) { Object.assign(ui, o); if (cre) refreshList(); return shown.map((s) => s.id); }, records: (id) => recOf(id), portraitUrl: (id) => portraitUrls.get(id) ?? null,
      wantPortrait, back: () => backToList(), step: stepSpecies },
    noteSpecies, setHat, applyHat, sets, counts, data: () => J(), get known() { return [...known]; },
    /** Another module's page: { id, label, count() -> [n, total], html() -> string }. Added as a tab after the built-in ones. */
    addPage(pg) { if (!pg || !pg.id || extraPages.has(pg.id)) return; extraPages.set(pg.id, pg); if (!PAGES.some(([id]) => id === pg.id)) PAGES.push([pg.id, pg.label]); tabBtns.push(mkTab([pg.id, pg.label])); sortTabs(); if (isOpen) render(); },
    /** Another module's sets (fn() -> [{ id, name, desc, have, need, money }]), shown on Rewards and paid like the built-in ones. */
    addSets(fn) { if (typeof fn === 'function') { extraSets.push(fn); rewardCheckT = 0.3; } },
    /** Check the sets soon (another module's progress changed). */
    recheck() { rewardCheckT = 0.3; dirty = true; },
    get page() { return page; }, set page(p) { if (PAGES.some(([id]) => id === p)) { page = p; if (isOpen) render(); } },
    saveBytes: () => JSON.stringify(J()).length,
    pendingToasts: () => toasts.map((t) => t[0]),
    /** Queue a toast from another module's page (html, seconds on screen), shown like the journal's own. */
    toast: (html, secs = 6) => toast(String(html), secs),
    root,
  };
  // Pay out sets that are already complete in a loaded save, quietly.
  checkRewards(true);
  state.on('load', () => checkRewards(true));
  return api;
}
