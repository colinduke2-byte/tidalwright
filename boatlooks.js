// Deck looks and boat lights (docs/BOATS.md 1b and 1d, ROADMAP phase 6): the deck's wood, the rail, the deck fittings' metal, the
// hatches, an awning at anchor, covers on the furled sails, the stern lantern, a string of rail lamps and a warm glow from the
// cabin at night. Bought in the shipyard's Paint tab (shipyard.js lookPanels), paid per boat (price times the boat's factor,
// docs/PROGRESSION.md item 4), saved in state.g.deck and sent to the crew in co-op (sharedW.deck).
//
// How it draws: colours are changed in the vertex colours of the boat's own batched meshes (ship.js tags their parts); what is
// new is built into three meshes of its own in one group on the boat (a toon mesh, the lit glass on the stern lantern's own
// material, and the awning) and one Points mesh for the cabin's glow: four draw calls at most, whatever is chosen. No three.js
// lights: the lamps light their surroundings through the free lamp slot (SHARED.lampPos[5]), as the shipyard's lanterns do.
//
// Data-driven: a boat fits an option by her shape (RIG entry: small boats, houses, a boom); a new boat can say otherwise with
// RIG[tier].deckLooks = { awning: false, ... }.
import * as THREE from 'three';
import { RIG, makeBatch, TOPPED, BOOM_LEN } from './ship.js';
import { TIERS, lookPanels } from './shipyard.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { CABIN_HOOKS, hasCabinFor } from './cabins.js';
import { saveStore } from './save-store.js';   // Phase 9: files with Steam Cloud in the desktop app, localStorage on the web link

// ───────── the price list (coins for a boat of factor 1) and the options. Index 0 is always the boat as built (free). ─────────
// New keys go at the end: the co-op string lists them in this order.
export const DECK_LOOKS = {
  deck:     { name: 'Deck', price: 400, hint: 'The planking underfoot.', opts: [
    ['Scrubbed pine', null, '#d9ad7a'], ['Oiled teak', ['#a8784b', '#77502f'], '#a8784b'], ['Bare oak', ['#cbbd9c', '#a39374'], '#cbbd9c'],
    ['Sanded deck paint', ['#8f9c78', '#76836a'], '#8f9c78'], ['Whitened pine', ['#ecd8b0', '#cdae80'], '#ecd8b0']] },
  rail:     { name: 'Rail', price: 300, hint: 'The cap rail along her sides.', opts: [
    ['Varnished rail', null, '#9a6a43'], ['Rounded oak rail', 'oak', '#bf9764'], ['Painted rail', 'paint', '#f2ecdf'], ['Rope handrail', 'rope', '#c9b083']] },
  fittings: { name: 'Deck fittings', price: 250, hint: 'Cleats, blocks, stanchions, port rims and the lantern.', opts: [
    ['Brass and steel', null, '#d0a548'], ['Bronze', 'bronze', '#b5803f'], ['Galvanised', 'galv', '#a7afb2']] },
  hatch:    { name: 'Hatches', price: 150, hint: 'The hatch covers and the companionway slide.', opts: [
    ['Varnished', null, '#9a6a43'], ['Oiled teak', '#74502f', '#74502f'], ['Painted white', '#f1ebdd', '#f1ebdd'], ['Canvas hatch bonnets', 'canvas', '#d6c9a8']] },
  awning:   { name: 'Awning', price: 350, hint: 'Rigged over the boom when the sails are down.', opts: [
    ['None', null], ['Striped deck awning', ['#3f6e9e', '#f1e9d6'], '#3f6e9e'], ['Canvas awning', ['#e4dac2', '#d6caae'], '#e4dac2'], ['Tan rain awning', ['#8a5a3a', '#7b4f33'], '#8a5a3a']] },
  covers:   { name: 'Sail covers', price: 250, hint: 'Over each sail when it is furled.', opts: [
    ['None', null], ['Canvas covers', '#d8cdb0', '#d8cdb0'], ['Navy covers', '#2f4566', '#2f4566'], ['Tanbark covers', '#8a4f33', '#8a4f33'], ['Green covers', '#3f6b50', '#3f6b50']] },
  lantern:  { name: 'Stern lantern', price: 200, hint: 'An oil lantern. Lit at dusk.', opts: [
    ['Round glass lantern', 0], ['Horn-pane lantern', 1], ['Hooded stern lamp', 2], ['Brass ship\'s lantern', 3]] },
  string:   { name: 'Rail lamps', price: 400, hint: 'Small oil lamps hung along both rails. Lit at dusk.', opts: [['None', 0], ['Rail lamp string', 1]] },
  glow:     { name: 'Cabin lamps', price: 300, hint: 'Lamps lit below at night: a warm glow at the portholes and hatches.', opts: [['Unlit', 0], ['Warm cabin glow', 1]] },
  // below deck (boats with a cabin): each in its own place in the cabin
  bedding:  { name: 'Bedding', price: 150, below: true, hint: 'Cushion covers and the quilt on the bunk.', opts: [
    ['Blue cushions', null, '#2f5470'], ['Wool blankets', '#9b3a2e', '#9b3a2e'], ['Sailcloth covers', '#d9ccb0', '#d9ccb0'], ['Green check', '#3f6b50', '#3f6b50']] },
  rug:      { name: 'Rug', price: 120, below: true, hint: 'On the cabin sole.', opts: [['Bare sole', 0], ['Rag rug', 1, '#b4553f'], ['Coir mat', 2, '#b08850']] },
  pictures: { name: 'Pictures', price: 200, below: true, hint: 'Two framed pictures, aft in the cabin, facing forward.', opts: [['None', 0], ['Your best wildlife photos', 1], ['Sea prints', 2]] },
  cablamp:  { name: 'Bulkhead lamp', price: 180, below: true, hint: 'A brass oil lamp in gimbals beside the pictures. Lit at night.', opts: [['None', 0], ['Gimballed oil lamp', 1, '#d6a94c']] },
};
export const DECK_KEYS = Object.keys(DECK_LOOKS);
// More cards for the Paint tab's one "Deck and lights" group from other modules: (ctx, tier) -> html of cards (ownership.js's lights).
export const DECK_PANEL_MORE = [];
// Looks are paid per boat: price times her factor (docs/PROGRESSION.md, item 4). A boat not named goes by her length.
export const BOAT_FACTOR = { sloop: 1, dinghy: 1, skiff: 1, cutter: 1.5, smack: 1.5, schooner: 2, catamaran: 2, yacht: 2, classic: 3, trader: 3, junk: 3, ketch: 3, brig: 4, barque: 6 };
export function boatFactor(tier) {
  const T = TIERS[tier]; if (!T) return 1;
  if (BOAT_FACTOR[T.id] != null) return BOAT_FACTOR[T.id];
  const L = T.lengthM || 7; return L < 8 ? 1 : L < 11 ? 1.5 : L < 14 ? 2 : L < 20 ? 3 : L < 40 ? 4 : 6;
}
export const lookPrice = (k, tier) => Math.round(DECK_LOOKS[k].price * boatFactor(tier) / 5) * 5;

/** Which options a boat takes, from her shape (RIG[tier]); RIG[tier].deckLooks overrides any of them. */
export function traitsOf(tier) {
  const G = RIG[tier]; if (!G) return {};
  const small = !!G.small, houses = G.houses || [];
  const t = { deck: G.small !== 'dinghy', rail: !small, fittings: true, hatch: !small || G.small === 'skiff', awning: !small && !!(G.masts && G.masts.length),
    covers: true, lantern: true, string: !small && !!(G.deck && G.deck.rail && G.deck.rail.length > 3), glow: !small && houses.length > 0 };
  const cab = hasCabinFor(tier); t.bedding = t.rug = t.pictures = t.cablamp = cab;
  return Object.assign(t, G.deckLooks || {});
}
export const fits = (tier, k) => !!traitsOf(tier)[k];

// ───────── the saved record: state.g.deck = { v: 1, boats: { tier: { look: { key: index }, paid: { key: [index] } } } } ─────────
const clampI = (v, n) => { v = v | 0; return v > 0 && v < n ? v : 0; };
export function cleanDeck(raw) {
  const out = { v: 1, boats: {} }, src = raw && typeof raw === 'object' && raw.boats && typeof raw.boats === 'object' ? raw.boats : {};
  for (const t of Object.keys(src)) {
    const tier = +t; if (!Number.isInteger(tier) || tier < 0 || tier > 63) continue;
    const b = src[t] || {}, look = {}, paid = {};
    for (const k of DECK_KEYS) {
      const n = DECK_LOOKS[k].opts.length;
      const have = Array.isArray(b.paid?.[k]) ? [...new Set(b.paid[k].map((v) => clampI(v, n)).filter((v) => v > 0))] : [];
      if (have.length) paid[k] = have;
      const v = clampI(b.look?.[k], n); if (v && have.includes(v)) look[k] = v;
    }
    if (Object.keys(look).length || Object.keys(paid).length) out.boats[tier] = { look, paid };
  }
  return out;
}
const CODE = '0123456789abcdefghijklmnopqrstuvwxyz';
export function encodeDeck(look) { let s = ''; for (const k of DECK_KEYS) s += CODE[clampI(look && look[k], DECK_LOOKS[k].opts.length)]; return s.replace(/0+$/, ''); }
export function decodeDeck(s) {
  const look = {}; if (typeof s !== 'string') return look;
  DECK_KEYS.forEach((k, i) => { const v = clampI(CODE.indexOf(s[i] || '0'), DECK_LOOKS[k].opts.length); if (v) look[k] = v; });
  return look;
}
/** The look as drawn on a boat: only what fits her. */
export function fittedLook(look, tier) { const out = {}; for (const k of DECK_KEYS) if (look[k] && fits(tier, k)) out[k] = look[k]; return out; }

// ───────── colours: matched in the boat's vertex colours (linear, as makeBatch stores them) ─────────
const lin = (hex) => new THREE.Color(hex);
const SRC = { plank: lin('#d9ad7a'), margin: lin('#b5855a'), trim: lin('#9a6a43'), cabin: lin('#fff9ee'), tarp: lin('#8f8a72'), metal: lin('#cfd6da'), brass: lin('#d0a548'),
  steel: lin('#e6ecef'), bronzeOld: lin('#b17b3d'), dark: lin('#3b3631'), white: lin('#ffffff') };
const METAL = { bronze: { metal: lin('#b5803f'), brass: lin('#b07a3c') }, galv: { metal: lin('#a7afb2'), brass: lin('#b3babd') } };
const RAIL = { oak: lin('#bf9764'), paint: lin('#f2ecdf'), rope: lin('#c9b083') };
const CANVAS = [lin('#d6c9a8'), lin('#cbbd99')];
// Parts that belong to an upgrade (their tiers are told apart by their metal, so they keep it) or are not fittings.
const NOT_FITTINGS = new Set(['vane', 'platform', 'ladder', 'rodholders', 'rods', 'sonar', 'crane', 'bunk', 'grill', 'smoker', 'winch', 'livewell', 'icebox',
  'lights', 'signal', 'nest', 'lifering', 'fenders', 'coils', 'chain', 'bucket', 'cooler', 'baitbox', 'figure', 'keel']);
const near = (a, i, c) => Math.abs(a[i] - c.r) < 0.004 && Math.abs(a[i + 1] - c.g) < 0.004 && Math.abs(a[i + 2] - c.b) < 0.004;
const put = (a, i, c) => { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; };
function eachPart(mesh, test, fn) {
  const ps = mesh && mesh.userData.parts; if (!ps) return;
  const n = mesh.geometry.attributes.position.count;
  for (let p = 0; p < ps.length; p++) if (test(ps[p][0])) fn(ps[p][1], p + 1 < ps.length ? ps[p + 1][1] : n, ps[p][0]);
}
// The colours and positions as ship.js built them, kept on the geometry (a refit makes a new geometry, and a new copy).
const origCol = (g) => g.userData.deckCol || (g.userData.deckCol = g.attributes.color.array.slice());
const origPos = (g) => g.userData.deckPos || (g.userData.deckPos = g.attributes.position.array.slice());

// ───────── the module ─────────
export function createBoatLooks({ state, boat, yard, net = null, w = null }) {
  const model = boat.debug.model, st = boat.debug.st;
  let D = cleanDeck(state.g.deck); state.g.deck = D;
  state.on('load', () => { D = cleanDeck(state.g.deck); state.g.deck = D; });
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const boatRec = (tier) => D.boats[tier] || (D.boats[tier] = { look: {}, paid: {} });
  const myTier = () => yard.record.tier;

  // what is drawn
  const group = new THREE.Group(); group.name = 'deck-looks';
  const toonMat = makeToonMaterial({ vertexColors: true, key: 'deck-looks' });
  const awnMat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'deck-awning' });
  let solid = null, glass = null, awning = null, glow = null;
  const glowU = { uK: { value: 0 }, uH: { value: 600 } };
  const glowMat = new THREE.ShaderMaterial({ uniforms: glowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSize; uniform float uH; varying float vA;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uH / max(0.5, -mv.z), 1.0, 160.0); vA = 1.0; }`,
    fragmentShader: `uniform float uK; void main() { vec2 d = gl_PointCoord - 0.5; float r = length(d) * 2.0; float a = smoothstep(1.0, 0.0, r); a *= a;
      gl_FragColor = vec4(vec3(1.0, 0.62, 0.26) * a * uK, 1.0); }` });
  let stowedFor = 0, awningKey = '', shownKey = '', shownLook = {}, shownTier = -1, hostStr = null, hostLook = {}, lampMine = false;
  const lampPos = new THREE.Vector3();
  // ?deck=full draws every option on whatever boat is drawn, the awning rigged under sail too (tests, the frame budget: the worst case)
  const FULL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('deck') === 'full'
    ? { deck: 1, rail: 3, fittings: 1, hatch: 3, awning: 1, covers: 1, lantern: 3, string: 1, glow: 1, bedding: 1, rug: 1, pictures: 1, cablamp: 1 } : null;

  function clearGroup() {
    for (const m of [solid, glass, awning, glow]) if (m) { group.remove(m); m.geometry.dispose(); }
    solid = glass = awning = glow = null; awningKey = '';
  }
  const meshes = () => [model.hull, model.detail, model.rig, ...boomMeshes()];
  function boomMeshes() {
    const out = [];
    for (const p of [model.boomPivot, ...((model.extra && model.extra.booms) || []).map((b) => b.pivot)]) if (p) for (const c of p.children) if (c.isMesh && c.userData.parts) out.push(c);
    return out;
  }
  const glassMesh = () => model.root.children.find((c) => c.isMesh && c.material === model.lanternMat && c.geometry.attributes.position.count > 60) || null;
  const geomKey = () => meshes().map((m) => m.geometry.id).join(',') + ':' + (glassMesh()?.geometry.id ?? '');

  // Colours: back to as built, then each chosen look over it.
  function recolor(L, tier) {
    const G = RIG[tier], houses = G.houses || [];
    for (const m of meshes()) {
      const g = m.geometry, a = g.attributes.color.array, o = origCol(g);
      a.set(o);
      const deck = DECK_LOOKS.deck.opts[L.deck | 0][1], metal = METAL[DECK_LOOKS.fittings.opts[L.fittings | 0][1]], rail = DECK_LOOKS.rail.opts[L.rail | 0][1];
      const hv = DECK_LOOKS.hatch.opts[L.hatch | 0][1];
      if (deck) { const p = lin(deck[0]), q = lin(deck[1]); eachPart(m, (n) => n === 'deck', (s, e) => { for (let v = s * 3; v < e * 3; v += 3) { if (near(o, v, SRC.plank)) put(a, v, p); else if (near(o, v, SRC.margin)) put(a, v, q); } }); }
      if (metal) eachPart(m, (n) => !NOT_FITTINGS.has(n) && (n !== 'rails' || metal === METAL.galv),   // (bronze wire lifelines would look like brass rods)
        (s, e) => { for (let v = s * 3; v < e * 3; v += 3) { if (near(o, v, SRC.metal) || near(o, v, SRC.steel)) put(a, v, metal.metal); else if (near(o, v, SRC.brass)) put(a, v, metal.brass); } });
      if (rail) {
        eachPart(m, (n) => n === 'cap' || (n === 'rails' && rail !== 'rope'), (s, e) => { for (let v = s * 3; v < e * 3; v += 3) if (near(o, v, SRC.trim)) put(a, v, RAIL[rail]); });
        if (rail === 'rope' && lifelines(G)) eachPart(m, (n) => n === 'rails', (s, e) => { for (let v = s * 3; v < e * 3; v += 3) if (near(o, v, SRC.metal)) put(a, v, RAIL.rope); });
      }
      if (hv) {
        const low = (n) => n === 'hatch' || (m === model.detail && /^house\d+$/.test(n)) || (m === model.hull && /^house\d+$/.test(n) && houses[+n.slice(5)]?.low);
        const wood = hv === 'canvas' ? CANVAS[0] : lin(hv), top = hv === 'canvas' ? CANVAS[1] : null;
        eachPart(m, low, (s, e) => { for (let v = s * 3; v < e * 3; v += 3) { if (near(o, v, SRC.trim)) put(a, v, wood); else if (top && (near(o, v, SRC.cabin) || near(o, v, SRC.tarp))) put(a, v, top); } });
      }
      g.attributes.color.needsUpdate = true;
    }
  }
  const lifelines = (G) => { const r = G.deck && G.deck.rail; if (!r || !r.length) return false; return railIsWire(G); };

  // The stern lantern as built: hidden (its glass and its cap and base pressed to a point) when another style is chosen.
  function lanternShown(show) {
    const lp = model.lantern.position;
    const gm = glassMesh();
    if (gm) {
      const g = gm.geometry, a = g.attributes.position.array, o = origPos(g); let changed = false;
      for (let v = 0; v < a.length; v += 3) {
        if (Math.abs(o[v] - lp.x) < 0.16 && Math.abs(o[v + 2] - lp.z) < 0.16 && Math.abs(o[v + 1] - lp.y) < 0.2) {
          const x = show ? o[v] : lp.x, y = show ? o[v + 1] : lp.y, z = show ? o[v + 2] : lp.z;
          if (a[v] !== x || a[v + 1] !== y || a[v + 2] !== z) { a[v] = x; a[v + 1] = y; a[v + 2] = z; changed = true; }
        }
      }
      if (changed) g.attributes.position.needsUpdate = true;
    }
    const h = model.hull; if (!h) return;
    const g = h.geometry, a = g.attributes.position.array, o = origPos(g), c = origCol(g); let changed = false;
    eachPart(h, (n) => n === 'lanternpole', (s, e) => {
      for (let v = s * 3; v < e * 3; v += 3) if (near(c, v, SRC.dark) && Math.abs(o[v + 1] - lp.y) < 0.3) {
        const y = show ? o[v + 1] : lp.y - 0.15, x = show ? o[v] : lp.x, z = show ? o[v + 2] : lp.z;
        if (a[v] !== x || a[v + 1] !== y || a[v + 2] !== z) { a[v] = x; a[v + 1] = y; a[v + 2] = z; changed = true; }
      }
    });
    if (changed) g.attributes.position.needsUpdate = true;
  }

  // ───────── new geometry ─────────
  function build(L, tier) {
    clearGroup();
    const G = RIG[tier], S = makeBatch(), Gl = makeBatch(), glowPts = [];
    const obs = (L.rail || L.string) ? railObstacles(G) : null;
    const metalHex = ({ bronze: '#b5803f', galv: '#a7afb2' })[DECK_LOOKS.fittings.opts[L.fittings | 0][1]] || '#d0a548';
    if (L.rail) buildRail(S, G, DECK_LOOKS.rail.opts[L.rail][1], metalHex, obs);
    if (L.lantern) buildLantern(S, Gl, G, L.lantern, metalHex, model.lantern.position);
    if (L.string) buildString(S, Gl, G, metalHex, glowPts, obs, DECK_LOOKS.rail.opts[L.rail | 0][1] === 'rope');
    if (L.glow) glowSpots(G, glowPts);
    if (S.triangles) { solid = S.mesh(toonMat); solid.name = 'deck-solid'; solid.castShadow = true; group.add(solid); }
    if (Gl.triangles) { glass = Gl.mesh(model.lanternMat); glass.name = 'deck-glass'; glass.castShadow = glass.receiveShadow = false; group.add(glass); }
    if (glowPts.length) {
      const g = new THREE.BufferGeometry(), P = new Float32Array(glowPts.length * 3), Sz = new Float32Array(glowPts.length);
      glowPts.forEach(([x, y, z, s], i) => { P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; Sz[i] = s; });
      g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(Sz, 1));
      glow = new THREE.Points(g, glowMat); glow.name = 'deck-glow'; glow.frustumCulled = false; glow.renderOrder = 5; glow.visible = false; group.add(glow);
    }
  }
  // The awning is built the first time she lies with her sails down after a change, round the furled sail and spars as they lie
  // then (the aft boom, its gaff and the furled cloth, measured), so it clears them on every boat.
  function buildAwningNow(L, G) {
    if (awning) { group.remove(awning); awning.geometry.dispose(); awning = null; }
    const A = makeBatch();
    buildAwning(A, G, model, DECK_LOOKS.awning.opts[L.awning][1], railObstacles(G));
    if (A.triangles) { awning = A.mesh(awnMat); awning.name = 'deck-awning'; awning.receiveShadow = true; group.add(awning); }
  }
  // Where the boat already has something at her rail (shroud feet, a crane, lamps, the stern lantern): [z, side] to keep clear of.
  function railObstacles(G) {
    const out = []; if (!G.deck || !G.deck.rail) return out;
    const q = { x: 0, y: 0 }, BASE = /^(hull|deck|cap|bulwark|rails|keel|house\d+|cockpit|lifering|fenders|grabrails|channels)$/;
    model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
    const scan = (mesh, s, e) => {
      M.multiplyMatrices(inv, mesh.matrixWorld); const P = mesh.geometry.attributes.position;
      for (let i = s; i < e; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M); railAt(G, v.z, q);
        if (Math.abs(v.x) > q.x - 0.4 && v.y > q.y - 0.35 && v.y < q.y + 1.0) out.push([v.z, Math.sign(v.x)]);
      }
    };
    for (const m of [model.hull, model.detail, model.rig]) if (m) eachPart(m, (n) => !BASE.test(n), (s, e) => scan(m, s, e));
    for (const c of model.root.children) if (c.isMesh && (c.material === model.lanternMat || c.material === model.navMat)) scan(c, 0, c.geometry.attributes.position.count);
    return out;
  }
  function glowSpots(G, out) {
    // the cabin's lit glass: the clusters of the boat's own lit panes below the rig (portholes, windows, the skylight)
    const gm = glassMesh(), lp = model.lantern.position;
    if (gm) {
      const a = origPos(gm.geometry), cells = new Map();
      for (let v = 0; v < a.length; v += 3) {
        const x = a[v], y = a[v + 1], z = a[v + 2];
        if (y > 2.6 || (Math.abs(x - lp.x) < 0.3 && Math.abs(z - lp.z) < 0.3)) continue;
        const k = `${Math.round(x / 0.3)},${Math.round(y / 0.3)},${Math.round(z / 0.3)}`;
        const c = cells.get(k) || [0, 0, 0, 0]; c[0] += x; c[1] += y; c[2] += z; c[3]++; cells.set(k, c);
      }
      for (const c of cells.values()) out.push([c[0] / c[3], c[1] / c[3], c[2] / c[3], 0.75]);
    }
    // light up through the hatches and out of the companionway
    for (const h of G.houses || []) {
      const zc = (h.z0 + h.z1) / 2;
      if (h.low) out.push([0, deckY(G, zc) + h.h + 0.08, zc, 1.1]);
      else out.push([0, deckY(G, h.z0) + Math.min(0.5, h.h * 0.7), h.z0 - 0.04, 1.2]);
    }
  }

  // ───────── the panel in the shipyard's Paint tab ─────────
  lookPanels.push({
    render(ctx) {
      const tier = myTier(), B = boatRec(tier);
      let h = '';
      for (const [title, below] of [['Deck and lights', false], ['Below deck', true]]) {
      const keys = DECK_KEYS.filter((k) => fits(tier, k) && !!DECK_LOOKS[k].below === below);
      const more = below ? '' : DECK_PANEL_MORE.map((f) => f(ctx, tier)).join('');   // (ownership.js: its string lights and their colour, in this one group)
      if (!keys.length && !more) continue;
      h += `<h3 class="twy-group">${title}</h3>${below ? '' : `<p class="twy-lead">Bought for this boat: each boat has her own deck, rail, lamps and cabin things. Prices are for the ${ctx.esc(TIERS[tier].name.toLowerCase())}.</p>`}<div class="twy-cards">`;
      for (const k of keys) {
        const Lk = DECK_LOOKS[k], cur = B.look[k] | 0, price = lookPrice(k, tier);
        h += `<div class="twy-card"><div class="twy-cardhead"><div><b>${ctx.esc(Lk.name)}</b><small>${ctx.esc(Lk.hint)} ${price} coins for a new one.</small></div></div><div class="twy-swatches">`;
        Lk.opts.forEach(([name, , sw], i) => {
          const owned = i === 0 || (B.paid[k] || []).includes(i);
          h += `<button class="twy-sw${i === cur ? ' on' : ''}" data-act="deck" data-k="${k}" data-i="${i}" data-key="d${k}${i}" aria-pressed="${i === cur}">${sw ? `<i style="background:${sw}"></i>` : ''}${ctx.esc(name)}${owned ? '' : `<small>${price}</small>`}</button>`;
        });
        h += '</div></div>';
      }
      if (!below) h += more;
      h += '</div>';
      }
      return h;
    },
    act(a, d, ctx) { return a === 'deck' ? setLook(d.k, +d.i, ctx) : null; },
  });
  let lastCtx = null;
  function setLook(k, i, ctx = lastCtx) {
    lastCtx = ctx || lastCtx;
    const Lk = DECK_LOOKS[k], tier = myTier();
    if (!Lk || !(i >= 0 && i < Lk.opts.length)) return { ok: false, reason: 'There is no such option.' };
    if (!fits(tier, k)) return { ok: false, reason: `The ${TIERS[tier].name.toLowerCase()} has no place for ${Lk.name.toLowerCase()}.` };
    const B = boatRec(tier), owned = i === 0 || (B.paid[k] || []).includes(i), price = lookPrice(k, tier);
    const r = ctx ? ctx.pay(owned ? 0 : price, `${Lk.name.toLowerCase()} (${Lk.opts[i][0].toLowerCase()})`) : { ok: false, reason: 'Open the shipyard first.' };
    if (!r.ok) return r;
    if (!owned) (B.paid[k] || (B.paid[k] = [])).push(i);
    if (i) B.look[k] = i; else delete B.look[k];
    ctx.done();
    return { ok: true, text: `${Lk.name}: ${Lk.opts[i][0].toLowerCase()}.${k === 'awning' && i ? ' It is rigged when the sails are down.' : ''}` };
  }

  // ───────── each frame ─────────
  let viewH = 600;
  function update(dt = 0) {
    if (state.g.deck !== D) { D = cleanDeck(state.g.deck); state.g.deck = D; }
    if (group.parent !== model.root) model.root.add(group);
    const m = mode(), shown = yard.shown || yard.record, tier = shown.tier | 0;
    let look;
    if (m === 'guest') {
      const s = net.hostPresence()?.w?.deck;
      if (s !== hostStr) { hostStr = s; hostLook = decodeDeck(s); }
      look = hostLook;
    } else { hostStr = null; look = boatRec(tier).look; }   // (a preview of another of my boats shows hers)
    if (m === 'host' && w) w.deck = encodeDeck(fittedLook(boatRec(myTier()).look, myTier()));
    if (FULL) look = FULL;
    const L = fittedLook(look, tier), key = `${tier}|${encodeDeck(L)}|${geomKey()}`;
    if (key !== shownKey) {
      shownKey = key; shownLook = L; shownTier = tier;
      recolor(L, tier); lanternShown(!L.lantern); build(L, tier);
      model.bundles.cover = L.covers ? new THREE.Color(DECK_LOOKS.covers.opts[L.covers][1]) : null;
      belowLook = {}; for (const k of DECK_KEYS) if (DECK_LOOKS[k].below && L[k]) belowLook[k] = L[k];
      belowKey = Object.keys(belowLook).length ? `|${encodeDeck(belowLook)}` : '';
    }
    // the awning: rigged while the sails are down (the boom is then amidships)
    if (shownLook.awning) {
      const stowed = st.hoist < 0.03 || !!FULL;
      stowedFor = stowed ? stowedFor + dt : 0;   // rigged once the spars have come to rest on the boom
      if (stowedFor > 2.5 && awningKey !== shownKey) { awningKey = shownKey; buildAwningNow(shownLook, RIG[shownTier]); }
      if (awning) awning.visible = stowed;
    }
    // night: the glow and a pool of lamplight on the deck (the free lamp slot, unless the shipyard's lanterns hold it)
    const night = SHARED.lamp.value;
    if (glow) {
      glow.visible = night > 0.02; glowU.uK.value = night * 0.55;
      if (typeof window !== 'undefined' && window.innerHeight !== viewH) viewH = window.innerHeight;
      glowU.uH.value = viewH * 0.9;
    }
    const P = SHARED.lampPos.vec[5], Cc = SHARED.lampCol.vec[5];
    const xl = api.lampExtra ? api.lampExtra() : null;   // ownership.js: its string lights add to the pool, and the lantern colour tints it
    const k = (shownLook.string ? 0.7 : 0) + (shownLook.glow ? 0.45 : 0) + (xl ? xl.k : 0);
    const free = !(SHARED.lampHold && SHARED.lampHold[5]) && (lampMine || P.w === 0);   // (the shipyard's lanterns hold it while they burn)
    if (k > 0 && night > 0.02 && free) {
      const G = RIG[shownTier];
      lampPos.set(0, 2.6, G.cz || 0).applyEuler(boat.group.rotation).add(boat.position);
      P.set(lampPos.x, lampPos.y, lampPos.z, 6 + 0.55 * (G.L || 7)); (xl && xl.col ? Cc.set(xl.col.r, xl.col.g, xl.col.b) : Cc.set(1.0, 0.5, 0.16)).multiplyScalar(k * night); lampMine = true;
    } else if (lampMine && !free) lampMine = false;
    else if (lampMine && (k === 0 || night <= 0.02)) { P.w = 0; Cc.set(0, 0, 0); lampMine = false; }
  }

  // ───────── below deck: built into the cabin as cabins.js builds it (CABIN_HOOKS) ─────────
  let belowKey = '', belowLook = {};
  CABIN_HOOKS.key.push(() => belowKey);
  CABIN_HOOKS.build.push((ctx) => buildFurniture(ctx, belowLook, mode() === 'guest' ? null : photos));
  function photos() {   // the best wildlife photos as data URLs, best first (wildlife.js keeps them in this browser)
    try {
      const o = JSON.parse(saveStore.getItem('tidewright.photos.v1') || '{}'), ph = (state.g.wild && state.g.wild.ph) || {};
      return Object.keys(o).filter((k) => typeof o[k] === 'string' && o[k].startsWith('data:image/')).sort((a, b) => ((ph[b] && ph[b][0]) || 0) - ((ph[a] && ph[a][0]) || 0)).slice(0, 2).map((k) => o[k]);
    } catch (e) { return []; }
  }

  const api = {
    update, group, setLook, lampExtra: null,
    get record() { return D; },
    /** The look drawn now (fitted to the boat that is drawn). */
    get shown() { return shownLook; },
    look: (tier = myTier()) => ({ ...boatRec(tier).look }),
    triangles: () => [solid, glass, awning].reduce((n, m) => n + (m ? m.geometry.attributes.position.count / 3 : 0), 0),
    /** Tests and previews: choose and pay for everything at once on the boat being sailed (free; no panel needed). */
    giveAll(look) { const tier = (yard.shown || yard.record).tier | 0, B = boatRec(tier); for (const k of DECK_KEYS) { const i = clampI(look[k], DECK_LOOKS[k].opts.length); if (!i) { delete B.look[k]; continue; } (B.paid[k] || (B.paid[k] = [])).includes(i) || B.paid[k].push(i); B.look[k] = i; } },
  };
  const baseUpdate = yard.update; yard.update = (dt, t) => { baseUpdate(dt, t); update(dt); };   // after the shipyard has refitted the boat
  yard.looks = api;
  return api;
}

// ───────── the boat's shape (RIG[tier].deck: Z, Y deck heights; rail: [z, x, y] along the port rail, its top) ─────────
function interp(Z, Y, z) {
  if (z <= Z[0]) return Y[0];
  for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return Y[i - 1] + (Y[i] - Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]);
  return Y[Y.length - 1];
}
/** A lifeline boat: her rail (deck.rail) stands well above her deck. (The brigantine's high bulwark is still a bulwark.) */
function railIsWire(G) { const r = G.deck.rail, mid = r[r.length >> 1]; return !G.brig && !G.barque && mid[2] - deckY(G, mid[0]) > 0.5; }
export function deckY(G, z) { return G.deck ? interp(G.deck.Z, G.deck.Y, z) : 0.6; }
export function railAt(G, z, out = { x: 0, y: 0 }) {
  const r = G.deck.rail, Z = r.map((q) => q[0]);
  out.x = interp(Z, r.map((q) => q[1]), z); out.y = interp(Z, r.map((q) => q[2]), z); return out;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Places along the rail clear of the shrouds' feet (about each mast) and of the stern lantern.
const clearOf = (obs, z, side, r) => !obs || !obs.some((o) => o[1] === side && Math.abs(o[0] - z) < r);
function railSpots(G, step, obs = null, side = 1, clear = 0.22) {
  const r = G.deck.rail, z0 = r[0][0] + 0.25, z1 = r[r.length - 1][0] - 0.7, out = [];
  const n = Math.max(2, Math.round((z1 - z0) / step));
  for (let i = 0; i <= n; i++) {
    const z = z0 + (z1 - z0) * i / n;
    if ((G.masts || []).some((m) => z > m.z - 0.95 && z < m.z + 0.55)) continue;
    if (!clearOf(obs, z, side, clear)) continue;
    out.push(z);
  }
  return out;
}

// The rail: a rounded oak capping on a bulwark, or a rope handrail on short posts over it (on lifelines: the lifelines are rope).
function buildRail(S, G, kind, metalHex, obs) {
  if (!G.deck || !G.deck.rail || G.deck.rail.length < 3) return;
  const lifel = railIsWire(G);
  if (lifel) return;   // a lifeline boat: colours only
  const r = G.deck.rail, q = { x: 0, y: 0 }, q2 = { x: 0, y: 0 };
  if (kind === 'oak') {   // a half round moulding along the top of the cap, the length of the rail
    S.tag('railcap');
    const N = Math.max(8, Math.round((r[r.length - 1][0] - r[0][0]) / 0.5));
    for (const sx of [1, -1]) for (let i = 0; i < N; i++) {
      const za = r[0][0] + (r[r.length - 1][0] - r[0][0]) * i / N, zb = r[0][0] + (r[r.length - 1][0] - r[0][0]) * (i + 1) / N;
      railAt(G, za, q); railAt(G, zb, q2);
      S.rod(V(sx * (q.x - 0.03), q.y + 0.012, za), V(sx * (q2.x - 0.03), q2.y + 0.012, zb), 0.032, 0.032, '#c49a66', 6);
    }
  } else if (kind === 'rope') {   // posts on the cap, a rope sagging between them
    S.tag('ropehand');
    const H = 0.42;
    for (const sx of [1, -1]) {
      const zs = railSpots(G, 1.1, obs, sx, 0.2);
      let prev = null;
      for (const z of zs) {
        railAt(G, z, q); const x = sx * (q.x - 0.04), top = V(x, q.y + H, z);
        S.rod(V(x, q.y - 0.01, z), top, 0.024, 0.02, metalHex, 6);
        S.geo(new THREE.SphereGeometry(0.03, 6, 4), metalHex, S.at(x, q.y + H + 0.01, z));
        if (prev && z - prev.z < 1.8) {   // (no rope across the gap at a mast's shrouds)
          let a = prev; for (let k = 1; k <= 4; k++) { const u = k / 4, b = V(prev.x + (x - prev.x) * u, prev.y + (top.y - prev.y) * u - 0.06 * Math.sin(Math.PI * u), prev.z + (z - prev.z) * u); S.rod(a, b, 0.016, 0.016, '#c9b083', 4); a = b; }
        }
        prev = top;
      }
    }
  }
}

// The stern lantern's styles, at the lantern's place (small boats: two thirds the size).
function buildLantern(S, Gl, G, style, metalHex, lp) {
  const k = G.small ? 0.66 : 1, x = lp.x, y = lp.y, z = lp.z, dark = '#3b3631';
  S.tag('lantern');
  if (style === 1) {   // horn panes in a dark square frame, a pyramid roof and a ring
    Gl.box(0.17 * k, 0.24 * k, 0.17 * k, '#ffffff', x, y, z);
    for (const sx of [1, -1]) for (const sz of [1, -1]) S.box(0.025 * k, 0.26 * k, 0.025 * k, dark, x + sx * 0.088 * k, y, z + sz * 0.088 * k);
    S.box(0.22 * k, 0.03 * k, 0.22 * k, dark, x, y - 0.135 * k, z); S.box(0.21 * k, 0.025 * k, 0.21 * k, dark, x, y + 0.13 * k, z);
    S.geo(new THREE.ConeGeometry(0.16 * k, 0.11 * k, 4), dark, S.at(x, y + 0.195 * k, z, 0, Math.PI / 4, 0));
    S.geo(new THREE.TorusGeometry(0.035 * k, 0.008 * k, 4, 8), metalHex, S.at(x, y + 0.28 * k, z));
  } else if (style === 2) {   // a small glass under a wide hood, on a bracket
    Gl.geo(new THREE.CylinderGeometry(0.07 * k, 0.07 * k, 0.2 * k, 8), '#ffffff', Gl.at(x, y - 0.02 * k, z));
    S.geo(new THREE.CylinderGeometry(0.045 * k, 0.19 * k, 0.12 * k, 10, 1, true), dark, S.at(x, y + 0.14 * k, z));
    S.geo(new THREE.CylinderGeometry(0.05 * k, 0.05 * k, 0.06 * k, 8), dark, S.at(x, y + 0.22 * k, z));
    S.geo(new THREE.CylinderGeometry(0.09 * k, 0.1 * k, 0.04 * k, 8), metalHex, S.at(x, y - 0.14 * k, z));
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3; S.rod(V(x + Math.cos(a) * 0.08 * k, y - 0.13 * k, z + Math.sin(a) * 0.08 * k), V(x + Math.cos(a) * 0.172 * k, y + 0.092 * k, z + Math.sin(a) * 0.172 * k), 0.008 * k, 0.008 * k, metalHex, 3); }
  } else {   // a brass ship's lantern: a tall glass in guard bars, a dome and a chimney
    Gl.geo(new THREE.CylinderGeometry(0.08 * k, 0.08 * k, 0.24 * k, 8), '#ffffff', Gl.at(x, y, z));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; S.rod(V(x + Math.cos(a) * 0.092 * k, y - 0.13 * k, z + Math.sin(a) * 0.092 * k), V(x + Math.cos(a) * 0.092 * k, y + 0.13 * k, z + Math.sin(a) * 0.092 * k), 0.009 * k, 0.009 * k, metalHex, 4); }
    S.geo(new THREE.CylinderGeometry(0.105 * k, 0.11 * k, 0.04 * k, 10), metalHex, S.at(x, y - 0.14 * k, z));
    S.geo(new THREE.SphereGeometry(0.105 * k, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2), metalHex, S.at(x, y + 0.12 * k, z));
    S.geo(new THREE.CylinderGeometry(0.03 * k, 0.035 * k, 0.09 * k, 8), metalHex, S.at(x, y + 0.26 * k, z));
    S.geo(new THREE.TorusGeometry(0.04 * k, 0.008 * k, 4, 8), metalHex, S.at(x, y + 0.33 * k, z));
  }
}

// Rail lamps: small oil lamps along both rails. On lifelines they hang from the wire; on a bulwark from a line on short posts.
// With the rope handrail the lamps hang from its posts and rope (onRope), with no posts of their own.
function buildString(S, Gl, G, metalHex, glowPts, obs, onRope = false) {
  if (!G.deck || !G.deck.rail) return;
  const r = G.deck.rail, lifel = railIsWire(G), q = { x: 0, y: 0 }, dark = '#3b3631';
  S.tag('raillamps');
  const lamp = (x, y, z) => {   // a hook, a small cap and a glass jar
    S.rod(V(x, y, z), V(x, y - 0.06, z), 0.006, 0.006, dark, 3);
    S.geo(new THREE.ConeGeometry(0.04, 0.04, 6), dark, S.at(x, y - 0.075, z));
    Gl.geo(new THREE.CylinderGeometry(0.03, 0.026, 0.075, 6), '#ffffff', Gl.at(x, y - 0.13, z));
    S.geo(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 6), metalHex, S.at(x, y - 0.175, z));
    glowPts.push([x, y - 0.13, z, 0.22]);
  };
  for (const sx of [1, -1]) {
    const zs = onRope && !lifel ? railSpots(G, 1.1, obs, sx, 0.2) : railSpots(G, lifel ? 1.0 : 1.3, obs, sx, 0.25);
    const H = onRope ? 0.42 : 0.55, sag = onRope ? 0.06 : 0.09, gapMax = onRope ? 1.8 : 2.2;
    if (lifel) { for (const z of zs) { railAt(G, z, q); lamp(sx * (q.x - 0.01), q.y - 0.01, z); } continue; }
    // posts with a line between them sagging under the lamps
    let prev = null;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i]; railAt(G, z, q);
      const x = sx * (q.x - (onRope ? 0.04 : 0.05)), top = V(x, q.y + H, z);
      if (!onRope) S.rod(V(x, q.y - 0.01, z), top, 0.018, 0.015, metalHex, 5);
      const gap = prev && z - prev.z < gapMax && !(obs && obs.some((o) => o[1] === sx && o[0] > prev.z && o[0] < z));   // no line across a mast's shrouds, nor past gear at the rail between the posts (the ketch's crane)
      if (gap) {
        if (!onRope) { let a = prev; for (let k = 1; k <= 4; k++) { const u = k / 4, b = V(prev.x + (x - prev.x) * u, prev.y + (top.y - prev.y) * u - sag * Math.sin(Math.PI * u), prev.z + (z - prev.z) * u); S.rod(a, b, 0.007, 0.007, '#5d5348', 3); a = b; } }
        const mz = (prev.z + z) / 2; lamp((prev.x + x) / 2, (prev.y + top.y) / 2 - sag, mz);
      }
      // and one on a short arm inboard of each post
      const ax = x - sx * 0.11; S.rod(V(x, top.y - 0.03, z), V(ax, top.y - 0.03, z), 0.008, 0.008, metalHex, 3); lamp(ax, top.y - 0.03, z);
      prev = top;
    }
  }
}

// The awning: a ridge over the aftmost boom (above the furled sail), sloping down to an eave each side, with guy lines to the rail.
// colours: [main, second] (stripes alternate them; a plain awning uses the second for its seams).
function buildAwning(A, G, model, cols, obs) {
  if (!G.masts || !G.masts.length || !G.deck) return;
  let m = G.masts[0]; for (const q of G.masts) if (q.z < m.z) m = q;
  // the boom's axis at anchor (amidships), in the boat's frame: from (0, y0, z0) down its length
  let y0, z0, ang, len, bundle, pivot = null;
  if (G.gaff) {
    const bt = m.rake + 0.03, r = -m.rake;   // ship.js buildGaffBoom: along (0, l sin bt, -l cos bt) in a frame turned by -rake
    const dy = Math.sin(bt), dz = -Math.cos(bt), ry = dy * Math.cos(r) - dz * Math.sin(r), rz = dy * Math.sin(r) + dz * Math.cos(r);
    ang = Math.atan2(ry, -rz); y0 = m.y; z0 = m.z; len = m.boom;
    const b = model.extra && model.extra.booms ? model.extra.booms.find((q) => q.m === m) : null;
    bundle = (b && b.sail.userData.bundleR) || 0.15; bundle += 0.06;   // the gaff lies on it
    pivot = b ? b.pivot : null;
  } else {
    ang = TOPPED; y0 = m.y; z0 = m.z; len = BOOM_LEN * (m.s || 1); pivot = m === G.masts[0] ? model.boomPivot : null;
    bundle = model.main && model.main.userData.bundleR || 0.14 * Math.sqrt((m.s || 1) * (m.sy || 1));
  }
  const at = (l) => [y0 + l * Math.sin(ang), z0 - l * Math.cos(ang)];
  const l0 = 0.55 * (m.s || 1) + (G.gaff ? 0.25 : 0), l1 = len - 0.25;
  let up = 0.1 + 2.3 * bundle;   // clear of the furled sail (footBundle: fuller mid-boom, lifted onto the boom)
  {  // and of what lies along the boom now (its spars, the gaff lowered onto it, the furled cloth), measured
    model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), ca = Math.cos(ang), sa = Math.sin(ang);
    const scan = (mesh, n) => {
      M.multiplyMatrices(inv, mesh.matrixWorld); const P = mesh.geometry.attributes.position;
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(M); if (Math.abs(v.x) > 0.7) continue;
        const l = (z0 - v.z) / ca; if (l < l0 - 0.3 || l > l1 + 0.3) continue;
        up = Math.max(up, v.y - (y0 + l * sa) + 0.08);
      }
    };
    if (pivot) pivot.traverse((o) => { if (o.isMesh && o.visible) scan(o, o.geometry.attributes.position.count); });
    const Bn = model.bundles; if (Bn && Bn.mesh.visible) scan(Bn.mesh, Math.min(Bn.mesh.geometry.attributes.position.count, Bn.mesh.geometry.drawRange.count));
  }
  const q = { x: 0, y: 0 }, N = Math.max(4, Math.round((l1 - l0) / 0.32));
  // the standing rigging, as points every 8 cm along its edges, in the boat's frame
  const wires = [];
  { const P = new THREE.Vector3(), Q = new THREE.Vector3();
    for (const mesh of [model.rig, model.detail]) eachPart(mesh, (n) => /^(shrouds|backstay|stays)/.test(n), (s, e) => {
      const A0 = mesh.geometry.attributes.position;
      for (let t = s; t + 2 < e; t += 3) for (let k = 0; k < 3; k++) {
        P.fromBufferAttribute(A0, t + k); Q.fromBufferAttribute(A0, t + (k + 1) % 3);
        const n = Math.ceil(P.distanceTo(Q) / 0.08);
        if (n > 1) for (let j = 0; j <= n; j++) { const u = j / n; wires.push(P.x + (Q.x - P.x) * u, P.y + (Q.y - P.y) * u, P.z + (Q.z - P.z) * u); }
      }
    }); }
  const houseTop = (z) => { let t = 0; for (const h of G.houses || []) if (z > h.z0 - 0.1 && z < h.z1 + 0.1) t = Math.max(t, deckY(G, z) + h.h + 0.15); return t; };
  const eave = [];   // per station: [z, ridgeY, halfWidth, eaveY]
  for (let i = 0; i <= N; i++) {
    const l = l0 + (l1 - l0) * i / N, [by, bz] = at(l), ry = by + up;
    railAt(G, bz, q);
    const taper = Math.min(1, 0.6 + 0.4 * (l - l0) / Math.max(0.5, 0.35 * (l1 - l0)));
    let hw = Math.min(q.x - 0.15, G.L > 10 ? 1.35 : 1.0) * taper, ey = 0;
    // narrower where a shroud or stay comes down through it: the cloth ends short of the wire
    for (let it = 0; it < 3; it++) {
      ey = Math.max(deckY(G, bz) + 1.25, houseTop(bz), ry - hw * 0.62);
      for (let k = 0; k < wires.length; k += 3) {
        const x = Math.abs(wires[k]), y = wires[k + 1];
        if (Math.abs(wires[k + 2] - bz) > 0.2 || x < 0.1 || x > hw + 0.04 || y > ry + 0.05 || y < ey - 0.2) continue;
        const yp = ry - (ry - ey) * Math.min(1, x / hw);
        if (Math.abs(y - yp) < 0.14 || (x > hw - 0.06 && y < ey + 0.02)) hw = Math.max(0.25, x - 0.1);
      }
    }
    ey = Math.max(deckY(G, bz) + 1.25, houseTop(bz), ry - hw * 0.62);
    eave.push([bz, ry, hw, ey]);
  }
  A.tag('awning');
  const [c1, c2] = cols, striped = cols[0] !== '#e4dac2' && cols[0] !== '#8a5a3a';
  const VL = 0.11;   // the valance at the eave
  for (let i = 0; i < N; i++) {
    const a = eave[i], b = eave[i + 1], col = striped ? (i % 2 ? c2 : c1) : c1, seam = striped ? col : c2;
    for (const sx of [1, -1]) {
      const ra = V(0, a[1], a[0]), rb = V(0, b[1], b[0]), ea = V(sx * a[2], a[3], a[0]), eb = V(sx * b[2], b[3], b[0]);
      A.quad(ra, rb, eb, ea, col, V(sx * 0.3, 1, 0).normalize(), V(sx * 0.3, 1, 0).normalize(), V(sx * 0.3, 1, 0).normalize(), V(sx * 0.3, 1, 0).normalize());
      if (!striped) A.rod(ea, ra, 0.006, 0.006, seam, 3);
      const va = V(sx * (a[2] + 0.005), a[3] - VL, a[0]), vb = V(sx * (b[2] + 0.005), b[3] - VL, b[0]);
      A.quad(ea, eb, vb, va, striped ? (i % 2 ? c1 : c2) : c1, V(sx, 0, 0), V(sx, 0, 0), V(sx, 0, 0), V(sx, 0, 0));
    }
  }
  // a ridge rope, and guy lines from the eave's corners down to the rail
  A.rod(V(0, eave[0][1] + 0.01, eave[0][0]), V(0, eave[N][1] + 0.01, eave[N][0]), 0.012, 0.012, '#c9b083', 4);
  const lifel = railIsWire(G);
  for (const e of [eave[0], eave[N >> 1], eave[N]]) for (const sx of [1, -1]) {
    // to the rail (a lifeline boat: to the wire), at a place clear of what stands there
    const top = V(sx * e[2], e[3] - VL, e[0]);
    let foot = null;
    for (const dz of [0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75]) {
      if (!clearOf(obs, e[0] + dz, sx, 0.25)) continue;
      railAt(G, e[0] + dz, q);
      const f = lifel ? V(sx * q.x, q.y - 0.004, e[0] + dz) : V(sx * (q.x - 0.06), q.y + 0.01, e[0] + dz);
      let hit = false;   // and clear of the rigging all the way up
      for (let j = 1; j < 12 && !hit; j++) { const u = j / 12, x = top.x + (f.x - top.x) * u, y = top.y + (f.y - top.y) * u, z = top.z + (f.z - top.z) * u;
        for (let k = 0; k < wires.length; k += 3) if (Math.abs(wires[k] - x) < 0.07 && Math.abs(wires[k + 1] - y) < 0.07 && Math.abs(wires[k + 2] - z) < 0.07) { hit = true; break; } }
      if (!hit) { foot = f; break; }
    }
    if (foot) A.rod(top, foot, 0.006, 0.006, '#c9b083', 3);
  }
}

// ───────── the cabin's furniture (each piece in its fixed place, from the cabin's own measures) ─────────
const RAG = ['#b4553f', '#3f6e9e', '#e2c27a', '#5f8a5a', '#efe6d2', '#8a4f6b'];
function buildFurniture(c, L, photos) {
  const { S, group, body, lamps, LAMPS, xh, yd, yc, za, zf, sole, walkX, codes, COL } = c;
  const B = c.makeBatch(), V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  // bedding: the cushions' and the quilt's colours
  if (L.bedding) {
    const to = new THREE.Color(DECK_LOOKS.bedding.opts[L.bedding][1]), cu = [new THREE.Color(COL.cushion), new THREE.Color(COL.cushionB)], qu = new THREE.Color(COL.quilt), qt = to.clone().lerp(new THREE.Color('#ffffff'), 0.25);
    const a = body.geometry.attributes.color.array, d = body.geometry.attributes.aDeck.array;
    for (let i = 0, v = 0; v < a.length; i++, v += 3) {
      if (Math.round(d[i]) === codes.CLOTH && (near(a, v, cu[0]) || near(a, v, cu[1]))) put(a, v, to);
      else if (Math.round(d[i]) === codes.QUILT && near(a, v, qu)) put(a, v, qt);
    }
    body.geometry.attributes.color.needsUpdate = true;
  }
  // a rug down the middle of the sole, clear of the foot of the ladder
  if (L.rug) {
    B.tag('cabin-rug');
    const z0 = za + 0.5 + (S.ladder || 0) + 0.45, z1 = Math.max(z0 + 0.4, (S.walkZ1 ?? zf - 0.25) - 0.05), w = Math.min(0.62, 2 * walkX + 0.2), y = sole + 0.012;
    if (L.rug === 2) B.box(w, 0.012, z1 - z0, '#b08850', 0, y, (z0 + z1) / 2, 0, 0, 0, codes.RUG);
    else { const n = Math.max(4, Math.round((z1 - z0) / 0.09)); for (let i = 0; i < n; i++) B.box(w, 0.012, (z1 - z0) / n, RAG[i % RAG.length], 0, y, z0 + (i + 0.5) * (z1 - z0) / n, 0, 0, 0, codes.CLOTH); }
  }
  // the pictures and the lamp face forward, aft to port: in a standing cabin on the forward face of the hanging locker by the
  // ladder (cabins.js: x from the settee's front out to the hull, z = za + 0.5), in the sloop's cuddy on the after bulkhead
  const zb = S.sit ? za + 0.012 : za + 0.5 + 0.004, xIn = S.sit ? 0.3 : S.xs + 0.06;
  const yMid = S.sit ? Math.min(sole + 1.3, yc - 0.3) : Math.min(S.seat + 0.78, yd(za + 0.5) - 0.2);
  const xOut = Math.max(xIn + 0.3, (S.sit && S.galley && c.aftX ? c.aftX(yMid + 0.15) : xh(zb, yMid + 0.15)) - 0.1);   // (the lugger's and the catamaran's: inside the house walls)
  if (L.cablamp) {
    B.tag('cabin-lamp2');
    const x = Math.min(xOut, xIn + 0.62), y = yMid + 0.02;
    B.box(0.05, 0.12, 0.02, COL.brass, x, y, zb + 0.01, 0, 0, 0, codes.METAL);                                       // the bracket
    B.geo(new THREE.TorusGeometry(0.06, 0.006, 4, 16), COL.brass, B.at(x, y - 0.02, zb + 0.075, Math.PI / 2, 0, 0), codes.METAL);   // the gimbal ring
    B.box(0.012, 0.012, 0.06, COL.brass, x, y - 0.02, zb + 0.035, 0, 0, 0, codes.METAL);
    B.geo(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 10), COL.brass, B.at(x, y - 0.05, zb + 0.075), codes.METAL);  // the font
    B.geo(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 10, 1, true), COL.glowLamp, B.at(x, y + 0.01, zb + 0.075), codes.GLOW);   // the lit chimney
    if (lamps.length < LAMPS) lamps.push({ local: V3(x, y + 0.01, zb + 0.12), col: new THREE.Color('#ffc274'), power: S.sit ? 0.08 : 0.1, flicker: 0.5 });
  }
  if (L.pictures) {
    const n = 2, fw = Math.min(0.24, (Math.min(xOut, xIn + (L.cablamp ? 0.52 : 0.7)) - xIn) / n - 0.04), fh = fw * 0.78;
    B.tag('cabin-pictures');
    const centres = [];
    for (let i = 0; i < n; i++) {
      const x = xIn + (i + 0.5) * (fw + 0.04), y = yMid + (i % 2 ? -0.03 : 0.03);
      centres.push([x, y]);
      B.box(fw + 0.03, fh + 0.03, 0.015, COL.woodDark, x, y, zb + 0.0075, 0, 0, 0, codes.PANEL);   // the frame
    }
    // the pictures themselves: one canvas, both side by side, on the cabin's own light
    const P = c.makeBatch();
    for (const [x, y] of centres) {
      const z = zb + 0.0165, nz = V3(0, 0, 1);
      P.quad(V3(x - fw / 2, y - fh / 2, z), V3(x + fw / 2, y - fh / 2, z), V3(x + fw / 2, y + fh / 2, z), V3(x - fw / 2, y + fh / 2, z), '#ffffff', nz, nz, nz, nz);
    }
    const pg = P.mesh(null).geometry, uv = new Float32Array(pg.attributes.position.count * 2);
    // each quad's corners go a b c a c d (makeBatch.quad keeps this order when the normal agrees)
    for (let q = 0; q < n; q++) uv.set([q / n, 0, (q + 1) / n, 0, (q + 1) / n, 1, q / n, 0, (q + 1) / n, 1, q / n, 1], q * 12);
    pg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const tex = picturesTexture(L.pictures === 1 && photos ? photos() : []);
    const pm = new THREE.Mesh(pg, c.material({ map: tex })); if (!tex) pm.material.color.set('#e9dcc0');
    pm.name = 'cabin-pictures'; pm.frustumCulled = false; pm.castShadow = pm.receiveShadow = false; group.add(pm);
  }
  if (B.triangles) { const m = B.mesh(c.mats.body); m.name = 'cabin-furniture'; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; group.add(m); }
}
// Two pictures side by side on one canvas: the photos given (data URLs, drawn when they load), else painted sea prints.
function picturesTexture(urls) {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 200; const g = cv.getContext('2d'); if (!g) return null;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const prints = [(x) => {   // a schooner on a blue sea
    g.fillStyle = '#e9dfc8'; g.fillRect(x, 0, 256, 200); g.fillStyle = '#7fa6b8'; g.fillRect(x + 14, 120, 228, 66);
    g.fillStyle = '#5b3a24'; g.beginPath(); g.moveTo(x + 70, 120); g.lineTo(x + 190, 120); g.lineTo(x + 178, 138); g.lineTo(x + 82, 138); g.fill();
    g.fillStyle = '#f6f1e4'; g.beginPath(); g.moveTo(x + 110, 116); g.lineTo(x + 110, 40); g.lineTo(x + 160, 116); g.fill(); g.beginPath(); g.moveTo(x + 104, 116); g.lineTo(x + 104, 56); g.lineTo(x + 74, 116); g.fill();
  }, (x) => {   // a fish, as in an old natural history plate
    g.fillStyle = '#efe6cf'; g.fillRect(x, 0, 256, 200); g.fillStyle = '#c0663e'; g.beginPath(); g.ellipse(x + 120, 100, 70, 30, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(x + 185, 100); g.lineTo(x + 225, 70); g.lineTo(x + 225, 130); g.fill(); g.fillStyle = '#2b2a2e'; g.beginPath(); g.arc(x + 75, 92, 5, 0, Math.PI * 2); g.fill();
  }];
  prints.forEach((f, i) => f(i * 256));
  urls.slice(0, 2).forEach((u, i) => {
    const im = new Image();
    im.onload = () => { const s = Math.max(256 / im.width, 200 / im.height), w = im.width * s, h = im.height * s; g.drawImage(im, i * 256 + (256 - w) / 2, (200 - h) / 2, w, h); tex.needsUpdate = true; };
    im.src = u;
  });
  return tex;
}
