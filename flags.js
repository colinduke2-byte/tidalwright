// The fleet's finishing touches (docs/BOATS.md 1b and section 6, Phase 8; docs/PHASE8.md agent "fleet"): carving on the
// transom and the bows, gold leaf, an emblem and a number on the mainsail, signal flags dressed overall at anchor, and the
// burgee flown on the boats whose rig had no place for it.
//
// Bought in the shipyard's Paint tab (shipyard.js lookPanels), paid per boat: price times the boat's factor (boatlooks.js
// boatFactor, docs/PROGRESSION.md item 4). Saved in state.g.flags; sent to the crew in co-op as sharedW.flags.
// Created by ownership.js (createOwnership), which lends it its measuring tools (rays at the boat's own meshes, a cloud of
// her gear); tests reach it as yard.flags.
//
// How it draws: one group on the boat with at most two meshes (a toon mesh for the carving, the gilt cove line and the bow
// scrolls; a double-sided toon mesh for the signal flags, which sway in the vertex shader). The sail emblem is drawn by the
// mainsail's own shader (a hook on its material, a texture and five uniforms): no draw call of its own. The burgee is the
// boat's own streamer, moved to a masthead that has room for it.
//
// Data-driven: where each thing goes is measured on the boat as built (her rig's parts, rays at her hull, her gear), so a new
// boat takes them without code. RIG[tier].flags = { carving: false, ... } turns a thing off for a boat.
import * as THREE from 'three';
import { RIG, makeBatch, markSailBatchMain } from './ship.js';
import { TIERS, lookPanels } from './shipyard.js';
import { makeToonMaterial, SHARED } from './shared.js';
import { boatFactor, railAt, deckY } from './boatlooks.js';

// ───────── every number in one place ─────────
// The price list (coins for a boat of factor 1) and the options. Index 0 is always the boat as built (free). New keys go at
// the end: the co-op string lists them in this order.
export const FLAGS = {
  carving: { name: 'Transom carving', group: 'carve', price: 900, hint: 'Carved scrolls on the transom, either side of her name.', opts: [
    ['None', 0], ['Scrolls', 1, '#7e4a28'], ['Scrolls and a rope moulding', 2, '#8c5a32']] },
  scrolls: { name: 'Bow scrolls', group: 'carve', price: 700, hint: 'Carved scrollwork on both bows, just aft of the stem.', opts: [
    ['None', 0], ['Carved bow scrolls', 1, '#7e4a28']] },
  gilt:    { name: 'Gold leaf', group: 'carve', price: 1200, hint: 'A gilt cove line cut along her sheer, and gold leaf on the carving.', opts: [
    ['None', 0], ['Gilt cove line', 1, '#e2b84a'], ['Cove line and gilded carving', 2, '#f0c75e']] },
  emblem:  { name: 'Sail emblem', group: 'sail', price: 400, hint: 'High on the mainsail, seen from both sides.', opts: [
    ['None', 0], ['Star', 1], ['Anchor', 2], ['Scallop shell', 3], ['Gull', 4], ['Compass rose', 5], ['Turtle', 6]] },
  number:  { name: 'Sail number', group: 'sail', price: 250, hint: 'Her number in the Gullhaven register, on the mainsail.', opts: [
    ['None', 0], ['Her number', 1]] },
  embcol:  { name: 'Emblem colour', group: 'sail', price: 100, hint: 'The colour of the emblem and the number.', opts: [
    ['Navy', 0, '#22324d'], ['Red', 1, '#b5352b'], ['Black', 2, '#202024'], ['Gold', 3, '#c9962c'], ['Sea green', 4, '#22705e'], ['White', 5, '#f4f1ea']] },
  signal:  { name: 'Signal flags', group: 'flags', price: 500, hint: 'Dressed overall, from the bow over the mastheads to the stern. Hoisted when she lies at anchor with her sails down.', opts: [
    ['None', 0], ['Code flags', 1, '#c8352b'], ['Bunting', 2, '#25478f']] },
};
export const FLAG_KEYS = Object.keys(FLAGS);
export const flagPrice = (k, tier) => Math.round(FLAGS[k].price * boatFactor(tier) / 5) * 5;

// Her number in the Gullhaven register, by boat (shown on the mainsail with the "Sail number" option).
export const SAIL_NO = { dinghy: '3', sloop: '27', skiff: '14', cutter: '41', lugger: '58', smack: '62', schooner: '75', catamaran: '86', yacht: '9', classic: '103', junk: '118', ketch: '121', brig: '130', barque: '140', outrigger: '7', fjordboat: '152' };

export const N = {
  // carving (m on a 7 m boat; bigger boats scale by length / 7, up to 1.7)
  scrollR: 0.075, scrollRod: 0.011, scrollTurns: 1.6, carveGap: 0.025, carveProud: 0.012, ropeR: 0.009, ropeOut: 0.03,
  // the gilt cove line: this far under the top of the hull's own planking, this deep, this proud of the hull
  coveDown: 0.06, coveH: 0.016, coveProud: 0.004, coveStep: 0.22,
  // bow scrolls: from this far aft of the stem, this long, this far below the rail (the bow boards start 0.45 m aft of it)
  bowFrom: 0.08, bowTo: 0.43, bowDown: 0.07, bowH: 0.11, bowRod: 0.009,
  // the sail badge (emblem over number): height as a share of the luff, kept between these heights up the sail
  badgeLo: 0.52, badgeHi: 0.9, badgeK: 0.2, badgeMax: 1.6,
  // signal flags: size (hoist along the line, fly), gap, the line's sag, how far below a masthead the line passes, sway
  flagW: 0.3, flagH: 0.38, flagGap: 0.06, sag: 0.03, clear: 0.06, sway: 0.05, headRoom: 2.0, stowWait: 2.5, castSteps: 8,
  // where the line may pass a mast: this far below the masthead (from, to, step), on the mast or just before it
  passFrom: 0.9, passTo: 4.5, passStep: 0.15, passFwd: 0.14, passClear: 0.16, flagProbe: 4,
  // the burgee on the boats whose foremast carries the pennant: flown over another masthead (BURGEE_AT)
  burgeeUp: 0.14,
};
// Where the burgee flies on a boat whose rig puts the pennant where the burgee would go (RIG[tier].noBurgee): over the head
// of her aft mast (the ketch's mizzen, the lugger's mizzen) or her foremast (the junk). Boats not named keep ship.js's place.
// The smack is left out: one mast, the pennant at its truck, and her gaff and topsail sweep every other place up the mast.
export // the rigging the signal line may lie along (it is seized to the stays and passes the masts), and everything else it must clear
const SIGNAL_SKIP = /^(deck|hull|keel|cap|bulwark|stays|backstay|sprit|bobstay|whiskers|mast\d+|mastcleats|rails|plate)$/;
const SIGNAL_SOLID = /^(?!(?:deck|hull|keel|cap|bulwark|stays|backstay|sprit|bobstay|whiskers|mast\d+|mastcleats|rails|plate)$)/;
const BURGEE_AT = { ketch: 'aft', lugger: 'aft', junk: 'fore', brig: 'aft', barque: 'aft' };   // (the brig's and the barque's pennant flies from the tallest truck, her fore and her main: the burgee over the aftmost, the brig's main and the barque's jigger)

// ───────── which boats take what (from her shape; RIG[tier].flags overrides) ─────────
// Measured, not guessed: the racing yacht's transom is the narrow end of her counter, 1.1 m across at her name, and her name
// fills it (a ray from aft 0.6 m out from the middle meets her hull a metre forward of the transom); over the name stands her
// grill. The junk's bow is a flat transom with her eyes on it. The brig's and the barque's bows carry the knee of the head and
// its trailboards (brig.js), which take the whole bow where the scrolls would run. tests/flags/flags-node.mjs checks every boat that offers a
// thing really builds it.
export const NO_ROOM = { yacht: ['carving'], junk: ['carving', 'scrolls'], brig: ['scrolls'], barque: ['scrolls'] };
export function traitsOf(tier) {
  const G = RIG[tier]; if (!G) return {};
  const small = !!G.small, id = TIERS[tier] && TIERS[tier].id, rig = !!(G.masts && G.masts.length);
  const t = { carving: !small, scrolls: !small, gilt: !small, emblem: rig, number: rig, embcol: rig, signal: !small && rig };
  for (const k of NO_ROOM[id] || []) t[k] = false;
  return Object.assign(t, G.flags || {});
}
export const fits = (tier, k) => !!traitsOf(tier)[k];
/** Does her burgee fly (ship.js's own place, or BURGEE_AT)? */
export const burgeeFlies = (tier) => { const G = RIG[tier]; return !!G && !G.small && (!G.noBurgee || !!BURGEE_AT[TIERS[tier] && TIERS[tier].id]); };

// ───────── the saved record: state.g.flags = { v: 1, boats: { tier: { look, paid } } } ─────────
const clampI = (v, n) => { v = v | 0; return v > 0 && v < n ? v : 0; };
export function cleanFlags(raw) {
  const out = { v: 1, boats: {} }, src = raw && typeof raw === 'object' && raw.boats && typeof raw.boats === 'object' ? raw.boats : {};
  for (const t of Object.keys(src)) {
    const tier = +t; if (!Number.isInteger(tier) || tier < 0 || tier > 63) continue;
    const b = src[t] || {}, look = {}, paid = {};
    for (const k of FLAG_KEYS) {
      const n = FLAGS[k].opts.length;
      const have = Array.isArray(b.paid?.[k]) ? [...new Set(b.paid[k].map((v) => clampI(v, n)).filter((v) => v > 0))] : [];
      if (have.length) paid[k] = have;
      const v = clampI(b.look?.[k], n); if (v && have.includes(v)) look[k] = v;
    }
    if (Object.keys(look).length || Object.keys(paid).length) out.boats[tier] = { look, paid };
  }
  return out;
}
const CODE = '0123456789abcdefghijklmnopqrstuvwxyz';
export function encodeFlags(look) { let s = ''; for (const k of FLAG_KEYS) s += CODE[clampI(look && look[k], FLAGS[k].opts.length)]; return s.replace(/0+$/, ''); }
export function decodeFlags(s) {
  const look = {}; if (typeof s !== 'string') return look;
  FLAG_KEYS.forEach((k, i) => { const v = clampI(CODE.indexOf(s[i] || '0'), FLAGS[k].opts.length); if (v) look[k] = v; });
  return look;
}
/** The look as drawn on a boat: only what fits her (the colour needs an emblem or a number to colour). */
export function fittedLook(look, tier) {
  const out = {}; for (const k of FLAG_KEYS) if (look[k] && fits(tier, k)) out[k] = look[k];
  if (!out.emblem && !out.number) delete out.embcol;
  return out;
}

// The code flags on a dressing line: a 3 by 3 grid each (rows along the hoist, then across the fly), in the order they are
// bent on. Plain, well-known patterns of the international code; bunting is plain swallow-less pennants in these colours.
const FC = { Y: '#f2c230', R: '#c8352b', B: '#25478f', W: '#f4f1ea', K: '#26262a' };
export const CODE_FLAGS = ['BBBWWWRRR', 'YYYBBBYYY', 'WRWRRRWRW', 'YBYYBYYBY', 'WWRWWRWWR', 'YYYYKYYYY', 'BBBWWWBBB', 'YYBYYBYYB',
  'BWBWBWBWB', 'WWWWBWWWW', 'RWBRWBRWB', 'WBWBBBWBW', 'RRRRRRRRR', 'RWRWRWRWR'];
const BUNTING = ['R', 'W', 'B', 'Y'];

// ───────── the module ─────────
export function createFlags({ state, boat, yard, net = null, w = null, tools }) {
  const model = boat.debug.model, st = boat.debug.st;
  let D = cleanFlags(state.g.flags); state.g.flags = D;
  state.on('load', () => { D = cleanFlags(state.g.flags); state.g.flags = D; });
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const boatRec = (tier) => D.boats[tier] || (D.boats[tier] = { look: {}, paid: {} });
  const myTier = () => yard.record.tier;
  const shownTier = () => ((yard.shown || yard.record).tier | 0);

  const group = new THREE.Group(); group.name = 'flags-looks';
  const toonMat = makeToonMaterial({ vertexColors: true, key: 'flags-looks' });
  const swayU = { uSway: { value: N.sway } };
  const flagMat = makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'flags-signal', onShader(sh) {   // aDeck: 0 at the line, 1 at the fly
    sh.uniforms.uSway = swayU.uSway; sh.uniforms.uFlagT = SHARED.time;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDeck;\nuniform float uSway, uFlagT;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += aDeck * uSway * sin(uFlagT * 2.3 + position.z * 1.7 + position.y * 0.9);');
  } });
  let solid = null, signal = null, shownKey = '', shownLook = {}, drawnTier = -1, hostStr = null, hostLook = {}, stowedFor = 0, signalKey = '';
  const why = [];
  // ?flags=full: every option on whatever boat is drawn (tests, the frame budget: the worst case)
  const FULL = typeof location !== 'undefined' && new URLSearchParams(location.search).get('flags') === 'full'
    ? { carving: 2, scrolls: 1, gilt: 2, emblem: 5, number: 1, embcol: 0, signal: 1 } : null;

  function clearGroup() {
    for (const m of [solid, signal]) if (m) { group.remove(m); m.geometry.dispose(); }
    solid = signal = null; signalKey = '';
  }
  const scaleOf = (G) => Math.min(1.7, Math.max(1, (G.L || 7) / 7));

  // ───────── the boat as built ─────────
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  /** Every vertex of the named parts (boat space), as [x, y, z] arrays; parts: a test on the name. */
  function partPts(test) {
    model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(), out = {};
    for (const m of [model.hull, model.detail, model.rig]) {
      if (!m || !m.userData.parts) continue;
      M.multiplyMatrices(inv, m.matrixWorld); const P = m.geometry.attributes.position, ps = m.userData.parts;
      ps.forEach(([n, s], i) => { if (!test(n)) return; const e = i + 1 < ps.length ? ps[i + 1][1] : P.count, a = out[n] || (out[n] = []); for (let k = s; k < e; k++) { v.fromBufferAttribute(P, k).applyMatrix4(M); a.push([v.x, v.y, v.z]); } });
    }
    return out;
  }
  /** Each mast's head (its highest point, the staff included), forward first. */
  function mastHeads() {
    const P = partPts((n) => /^mast\d+$/.test(n));
    return Object.keys(P).map((n) => P[n].reduce((b, p) => (p[1] > b[1] ? p : b))).sort((a, b) => b[2] - a[2]).map((p) => V(p[0], p[1], p[2]));
  }

  // ───────── carving and gold leaf ─────────
  function build(L, tier) {
    clearGroup(); why.length = 0;
    const G = RIG[tier], S = makeBatch();
    const carveCol = L.gilt === 2 ? '#e2b84a' : '#7e4a28', ropeCol = L.gilt === 2 ? '#f0c75e' : '#b48a5a';
    if (L.carving) buildCarving(S, G, L.carving, carveCol, ropeCol);
    if (L.scrolls) buildBowScrolls(S, G, carveCol);
    if (L.gilt) buildCove(S, G, !!L.scrolls);   // (it ends where the bow scrolls begin)
    if (S.triangles) { solid = S.mesh(toonMat); solid.name = 'flags-solid'; solid.castShadow = false; group.add(solid); }
  }
  // A carved C-scroll in a plane: centre c, the plane's right (u) and up (v) vectors, radius r, turning inward; mirrored by sx.
  function scroll(S, c, u, v, r, sx, col, rod, cast = null) {
    const n = 22, pts = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * 2 * N.scrollTurns * i / n, rr = r * (1 - 0.72 * i / n);
      const p = c.clone().addScaledVector(u, sx * Math.cos(a + Math.PI) * rr).addScaledVector(v, Math.sin(a + Math.PI) * rr);
      pts.push(cast ? cast(p) : p);
    }
    for (let i = 0; i < n; i++) if (pts[i] && pts[i + 1]) S.rod(pts[i], pts[i + 1], rod * (1 - 0.5 * i / n), rod * (1 - 0.5 * (i + 1) / n), col, 5);
    return pts;
  }
  // The transom: a scroll at each end of her name, carved on her own planking (cast onto it), clear of what is on the transom.
  function buildCarving(S, G, style, col, ropeCol) {
    const pm = tools.plateMesh(); if (!pm) { why.push('carving: no name on her transom'); return; }
    model.root.updateMatrixWorld(true); pm.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), M = new THREE.Matrix4().multiplyMatrices(inv, pm.matrixWorld);
    const gp = pm.geometry.parameters || { width: 0.88, height: 0.22 }, c = V(0, 0, 0).applyMatrix4(M);
    const ex = V(gp.width / 2, 0, 0).applyMatrix4(M).sub(c), ey = V(0, gp.height / 2, 0).applyMatrix4(M).sub(c);
    const hw = ex.length(), hh = ey.length(), u = V(1, 0, 0), up = ey.clone().normalize();
    const k = scaleOf(G), r = Math.min(N.scrollR * k, hh * 1.35), cloud = tools.gearCloud(/^(deck|hull|keel|cap|bulwark|plate|catbeam|catpod)$/, true);
    // (the catamaran's name is on the after face of her bridge deck, which fleet.js builds as part of her 'deck')
    const face = G.cat ? /^(hull|bulwark|cap|catbeam|catpod|deck)$/ : /^(hull|bulwark|cap|catbeam|catpod)$/;
    const onTransom = (p) => { const h = tools.cast(V(p.x, p.y, p.z - 1.2), V(0, 0, 1), face, 3); return h && Math.abs(h.p.z - p.z) < 0.6 ? h.p.addScaledVector(V(0, 0, -1), N.carveProud) : null; };
    S.tag('flagscarve');
    let made = 0;
    // a scroll each side of the name; where a side is taken (a vane, a ladder), a smaller one, then a pair of small scrolls back
    // to back over the name (a crest) in place of both
    const fits1 = (cc, rr) => {
      if (cloud.near(cc.x, cc.y, cc.z - 0.05, rr + 0.04)) { why.push(`carving: a scroll is taken by ${cloud.hit || 'gear'}`); return false; }
      const probe = []; for (let i = 0; i < 12; i++) { const a = Math.PI * 2 * i / 12; probe.push(onTransom(cc.clone().addScaledVector(u, Math.cos(a) * rr).addScaledVector(up, Math.sin(a) * rr))); }
      if (probe.filter(Boolean).length < 11) { why.push('carving: her transom does not reach under a scroll'); return false; }
      return true;
    };
    const draw1 = (cc, rr, sx) => scroll(S, cc, u, up, rr, sx, col, N.scrollRod * k * Math.sqrt(rr / r), onTransom);
    const leaves = (cc, rr, sx) => { for (const dy of [1, -1]) { const a = onTransom(cc.clone().addScaledVector(up, dy * rr * 0.95)), b = onTransom(c.clone().addScaledVector(u, sx * (hw + 0.004)).addScaledVector(up, dy * (hh + 0.012)));
      if (a && b) S.rod(a, b, N.scrollRod * k * 0.6, N.scrollRod * k * 0.3, col, 4); } };
    // both sides at one size, or else the crest
    let sides = null;
    for (const kr of [1, 0.7, 0.5]) {
      const rr = r * kr, cs = [1, -1].map((sx) => c.clone().addScaledVector(u, sx * (hw + N.carveGap + rr)));
      if (fits1(cs[0], rr) && fits1(cs[1], rr)) { sides = { rr, cs }; break; }
    }
    if (sides) { [1, -1].forEach((sx, i) => { draw1(sides.cs[i], sides.rr, sx); leaves(sides.cs[i], sides.rr, sx); }); made = 2; }
    else {   // the crest over the name: two small scrolls back to back
      const rr = Math.min(r * 0.6, hh * 0.9), cy = c.clone().addScaledVector(up, hh + N.carveGap + rr), cs = [1, -1].map((sx) => cy.clone().addScaledVector(u, sx * rr * 1.05));
      if (fits1(cs[0], rr) && fits1(cs[1], rr)) { [1, -1].forEach((sx, i) => draw1(cs[i], rr, -sx)); made = 2; } else why.push('carving: no room for a crest over her name');
    }
    if (style === 2 && made) {   // a rope moulding round the name: two strands twisted together, cast onto the transom
      S.tag('flagsrope');
      const o = N.ropeOut, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => c.clone().addScaledVector(u, a * (hw + o)).addScaledVector(up, b * (hh + o)));
      for (let e = 0; e < 4; e++) {
        const A = corners[e], B = corners[(e + 1) % 4], len = A.distanceTo(B), n = Math.max(4, Math.round(len / 0.035));
        for (const ph of [0, Math.PI]) {
          let prev = null;
          for (let i = 0; i <= n; i++) {
            const t = i / n, p = A.clone().lerp(B, t), q = onTransom(p); if (!q) { prev = null; continue; }
            const tw = Math.sin(i * 1.9 + ph) * N.ropeR * 0.7, d = B.clone().sub(A).normalize(), side = V(-d.y, d.x, 0);
            q.addScaledVector(side, tw).add(V(0, 0, -Math.cos(i * 1.9 + ph) * N.ropeR * 0.5));
            if (prev) S.rod(prev, q, N.ropeR, N.ropeR, ropeCol, 4);
            prev = q;
          }
        }
      }
    }
    if (!made) why.push('carving: no room for it');
    carveMade = made;
  }
  // Bow scrolls: a vine of carving along the top of each bow, forward of the bow boards, cast onto the planking.
  function buildBowScrolls(S, G, col) {
    if (!G.deck || !G.deck.rail) return;
    const k = scaleOf(G), q = { x: 0, y: 0 }, cloud = tools.gearCloud(/^(deck|hull|keel|cap|bulwark|plate)$/, false);
    const bowZ = G.bow ?? G.deck.rail[G.deck.rail.length - 1][0], mid = G.deck.rail[G.deck.rail.length >> 1], lifel = mid[2] - deckY(G, mid[0]) > 0.5;
    S.tag('flagsbow');
    let made = 0;
    const n = 16, H = N.bowH * k;
    const onBow = (sx, z, y) => { const h = tools.cast(V(sx * 8, y, z), V(-sx, 0, 0), /^(hull|bulwark)$/, 10); return h && h.n.x * sx > 0.1 ? h.p.addScaledVector(h.n, N.carveProud * 0.6) : null; };
    // one side laid out from a place: the vine, and curls off it alternately up and down (each a small scroll on the planking)
    const plan = (sx, from, dy) => {
      const pts = [], z0 = bowZ - from, z1 = bowZ - N.bowTo;
      for (let i = 0; i <= n; i++) {
        const t = i / n, z = z0 + (z1 - z0) * t; railAt(G, z, q);
        const top = lifel ? Math.min(q.y, deckY(G, z) + 0.08) : q.y;   // (on a boat with lifelines the rail is their top wire: her sheer is at the deck)
        const yMid = top - N.bowDown * k - H / 2 - dy, y = yMid + Math.sin(t * Math.PI * 3) * H * 0.35;
        pts.push(onBow(sx, z, y));
      }
      if (pts.filter(Boolean).length < n * 0.75) return { why: 'too fine for them' };
      const curls = [];
      for (let i = 2; i < n - 1; i += 4) {
        const p = pts[i]; if (!p) continue;
        const r = H * 0.33, up = ((i / 4) | 0) % 2 ? 1 : -1, cc = p.clone().add(V(0, up * r, 0)), cp = [];
        for (let j = 0; j <= 22; j++) { const a = Math.PI * 2 * N.scrollTurns * j / 22, rr = r * (1 - 0.72 * j / 22); cp.push(onBow(sx, cc.z - Math.cos(a + Math.PI) * rr, cc.y + up * Math.sin(a + Math.PI) * rr)); }
        curls.push(cp);
      }
      const every = pts.concat(...curls).filter(Boolean);
      if (every.some((p) => cloud.near(p.x, p.y, p.z, 0.035))) return { why: `taken by ${cloud.hit || 'gear'}` };
      return { pts, curls };
    };
    const places = []; for (const f of [N.bowFrom * k, N.bowFrom * k + 0.06, N.bowFrom * k + 0.12]) for (const dy of [0, 0.05 * k]) if (N.bowTo - f > 0.2) places.push([f, dy]);
    const draw = (P) => {
      for (let i = 0; i < n; i++) if (P.pts[i] && P.pts[i + 1]) S.rod(P.pts[i], P.pts[i + 1], N.bowRod * k, N.bowRod * k, col, 4);
      for (const cp of P.curls) for (let j = 0; j + 1 < cp.length; j++) if (cp[j] && cp[j + 1]) S.rod(cp[j], cp[j + 1], N.bowRod * k * 0.8 * (1 - 0.5 * j / 22), N.bowRod * k * 0.8 * (1 - 0.5 * (j + 1) / 22), col, 4);
    };
    let both = null, lastWhy = {};
    for (const [f, dy] of places) { const a = plan(1, f, dy), b = plan(-1, f, dy); if (a.pts && b.pts) { both = [a, b]; break; } lastWhy = { 1: a.why, '-1': b.why }; }
    if (both) { draw(both[0]); draw(both[1]); made = 2; }
    else for (const sx of [1, -1]) {   // the two bows differ (the anchor's chain on one): each its own place
      let P = null; for (const [f, dy] of places) { const a = plan(sx, f, dy); if (a.pts) { P = a; break; } }
      if (P) { draw(P); made++; } else why.push(`bow scrolls: the ${sx > 0 ? 'port' : 'starboard'} bow is ${lastWhy[sx] || 'taken'}`);
    }
    bowMade = made;
    if (!made) why.push('bow scrolls: no room for them');
  }
  // The gilt cove line: a thin gilt line just under the top of her own planking, from the quarter to the bow, each side.
  function buildCove(S, G, scrolls) {
    if (!G.deck || !G.deck.rail) return;
    const r = G.deck.rail, z0 = r[0][0] + 0.25, z1 = Math.min(r[r.length - 1][0] - 0.3, scrolls ? (G.bow ?? r[r.length - 1][0]) - N.bowTo - 0.06 : 1e9), k = scaleOf(G), q = { x: 0, y: 0 };
    S.tag('flagscove');
    const gear = tools.gearCloud(/^(deck|hull|keel|cap|bulwark|plate)$/, false);
    let made = 0;
    for (const sx of [1, -1]) {
      const line = [];
      for (let z = z0; z <= z1 + 1e-6; z += N.coveStep) {
        railAt(G, z, q);
        let top = null;   // the top of the hull's own planking under the cap and bulwark: step down until the ray meets 'hull'
        for (let y = q.y - 0.02; y > q.y - 0.9 && !top; y -= 0.02) { const h = tools.cast(V(sx * 8, y, z), V(-sx, 0, 0), /^(hull|bulwark|cap|rails)$/, 10); if (h && h.part === 'hull' && h.n.x * sx > 0.2) top = y; }
        if (top == null) { line.push(null); continue; }
        const y = top - N.coveDown * Math.sqrt(k), a = tools.cast(V(sx * 8, y, z), V(-sx, 0, 0), /^hull$/, 10), b = tools.cast(V(sx * 8, y - N.coveH * k, z), V(-sx, 0, 0), /^hull$/, 10);
        line.push(a && b && a.n.x * sx > 0.2 ? [a.p.addScaledVector(a.n, N.coveProud), b.p.addScaledVector(b.n, N.coveProud), a.n] : null);
      }
      for (let i = 0; i + 1 < line.length; i++) {
        const A = line[i], B = line[i + 1]; if (!A || !B) continue;
        if ([A[0], A[1], B[0], B[1], A[0].clone().lerp(B[0], 0.5)].some((p) => gear.near(p.x, p.y, p.z, 0.05))) continue;   // (a break where gear stands on her side: rod holders, chainplates)
        S.quad(A[0], B[0], B[1], A[1], '#e2b84a', A[2], B[2], B[2], A[2]); made++;
      }
    }
    if (!made) why.push('gilt cove line: no planking found under her rail');
  }

  // ───────── signal flags: dressed overall from the forestay's foot over the mastheads to the stern ─────────
  // The furled cloth as it lies now (model.bundles: indexed, drawn up to its draw range), as a test: any of it within r of p?
  function bundleCloud() {
    const Bn = model.bundles; if (!Bn || !Bn.mesh.visible) return () => false;
    model.root.updateMatrixWorld(true);
    const g = Bn.mesh.geometry, P = g.attributes.position, I = g.index, n = Math.min(I.count, g.drawRange.count), C = 0.25, grid = new Map(), pts = [];
    const M = new THREE.Matrix4().copy(model.root.matrixWorld).invert().multiply(Bn.mesh.matrixWorld), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const add = (x, y, z) => { const k = `${Math.floor(x / C)},${Math.floor(y / C)},${Math.floor(z / C)}`; let q = grid.get(k); if (!q) grid.set(k, q = []); q.push(pts.length); pts.push(x, y, z); };
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(P, I.getX(t)).applyMatrix4(M); b.fromBufferAttribute(P, I.getX(t + 1)).applyMatrix4(M); c.fromBufferAttribute(P, I.getX(t + 2)).applyMatrix4(M);
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { const m = Math.max(1, Math.ceil(p.distanceTo(q) / 0.08)); for (let j = 0; j < m; j++) { const u = j / m; add(p.x + (q.x - p.x) * u, p.y + (q.y - p.y) * u, p.z + (q.z - p.z) * u); } }
    }
    return (p, r) => { for (let ix = Math.floor((p.x - r) / C); ix <= Math.floor((p.x + r) / C); ix++) for (let iy = Math.floor((p.y - r) / C); iy <= Math.floor((p.y + r) / C); iy++) for (let iz = Math.floor((p.z - r) / C); iz <= Math.floor((p.z + r) / C); iz++) {
      const q = grid.get(`${ix},${iy},${iz}`); if (q) for (const i of q) if (Math.hypot(pts[i] - p.x, pts[i + 1] - p.y, pts[i + 2] - p.z) < r) return true; } return false; };
  }
  // The line is laid leg by leg, each leg the first of its candidates that is clear of her gear end to end: from the forestay's
  // foot or the stem head, past each masthead (below the pennant, the masthead light and the topmast's gear), down to the rail
  // on a quarter (clear of the ensign on its staff or backstay and of the helmsman). Flags go only where they hang clear of the
  // gear and over head height above the deck.
  function buildSignal(L, tier) {
    if (signal) { group.remove(signal); signal.geometry.dispose(); signal = null; }
    lastLine.length = 0;
    const G = RIG[tier], k = scaleOf(G), S = makeBatch(), heads = mastHeads();
    if (!heads.length || !G.deck || !G.deck.rail) return;
    const r = G.deck.rail, q = { x: 0, y: 0 };
    const bowZ = r[r.length - 1][0], sternZ = r[0][0];
    railAt(G, bowZ - 0.1, q); const stem = V(0, q.y + 0.005, bowZ - 0.1);   // (made fast at the stem head)
    const starts = [stem];   // the stem head, else the rail on a bow (a roller-furled jib stands on the stem head)
    for (const dz of [0.5, 0.8, 1.2, 1.6]) for (const sx of [1, -1]) { railAt(G, bowZ - dz * k, q); starts.push(V(sx * (q.x - 0.04), q.y + 0.005, bowZ - dz * k)); }
    const passes = heads.map((h) => { const out = []; for (let d = N.passFrom; d <= N.passTo + 1e-6; d += N.passStep) for (const dz of [0, N.passFwd]) out.push(Object.assign(V(0, h.y - d * k, h.z + dz * k), { onMast: !dz })); return out; });   // (high first; just before the mast when the mast is crowded)
    const ends = [];
    for (const dz of [1.2, 1.6, 2.0, 2.6, 3.2, 4.0]) for (const sx of [-1, 1]) { const z = sternZ + dz * k; railAt(G, z, q); ends.push(V(sx * (q.x - 0.04), q.y + 0.005, z)); }   // (made fast on the cap rail)
    // the gear the line and the flags keep clear of (what the line is made fast to is not in it)
    const cloud = tools.gearCloud(SIGNAL_SKIP, true);
    // the flags that fly (the ensign, the pennant, the burgee): each sweeps a disc round its hoist as the wind goes round
    const discs = [model.ensign, model.pennant, model.burgee].filter((m) => m && m.scale.x > 0.01).map((m) => ({ p: m.position.clone(), r: (m.userData.len || 1) * m.scale.x + 0.12, down: 0.4 * (m.userData.len || 1) * m.scale.x + 0.15 }));
    const rolls = bundleCloud();   // (the furled cloth: the tools' cloud leaves out indexed meshes)
    const blocked = (p, r) => cloud.near(p.x, p.y, p.z, r) || (rolls(p, r + 0.03) && (cloud.hit = 'the furled sail')) || (discs.some((d) => p.y < d.p.y + 0.25 + r && p.y > d.p.y - d.down - r && Math.hypot(p.x - d.p.x, p.z - d.p.z) < d.r + r) && (cloud.hit = 'a flag'));
    const sagOf = (a, b) => N.sag * a.distanceTo(b);
    const at = (a, b, t, out = new THREE.Vector3()) => out.copy(a).lerp(b, t).add(V(0, -4 * sagOf(a, b) * t * (1 - t), 0));
    const clearLeg = (a, b, skipA = 0, skipB = 0) => { const len = a.distanceTo(b), n = Math.ceil(len / 0.08), p = new THREE.Vector3();
      for (let i = 0; i <= n; i++) { at(a, b, i / n, p); if (p.distanceTo(a) < skipA || p.distanceTo(b) < skipB) continue; if (blocked(p, N.clear)) return false; }
      // (the cloud samples big faces thinly, so the line is also cast against the solid gear, a nest floor or a top)
      const tA = skipA / len, tB = 1 - skipB / len, q = new THREE.Vector3();
      for (let i = 0; i < N.castSteps; i++) {
        at(a, b, tA + (tB - tA) * i / N.castSteps, p); at(a, b, tA + (tB - tA) * (i + 1) / N.castSteps, q);
        if (rayHit(p, q)) return false;
      }
      return true; };
    const rayHit = (p, q) => { const d = _rd.subVectors(q, p), far = d.length(); if (far < 1e-6) return false; d.normalize(); const hit = tools.cast(p, d, SIGNAL_SOLID, far) || tools.cast(q, d.negate(), SIGNAL_SOLID, far); if (hit) cloud.hit = hit.part; return !!hit; };   // (both ways: a face seen from behind is not hit)
    const _rd = new THREE.Vector3();
    const pts = [];
    // forward leg to the first masthead, then masthead to masthead, then down to a quarter
    for (const ps of passes) for (let i = ps.length - 1; i >= 0; i--) if (blocked(ps[i], N.passClear)) ps.splice(i, 1);   // (not inside a top or a crow's nest)
    if (passes.some((ps) => !ps.length)) { why.push(`signal flags: no clear place to pass a masthead (${cloud.hit || 'gear'})`); return; }
    let leg0 = null; for (const s of starts) { for (const p of passes[0]) if (clearLeg(s, p, 0.04, 0)) { leg0 = [s, p]; break; } if (leg0) break; }
    if (leg0) pts.push(leg0[0], leg0[1]); else { why.push(`signal flags: no clear line from her bow to the masthead (${cloud.hit || 'gear'})`); pts.push(passes[0][0]); }
    for (let i = 1; i < passes.length; i++) {
      const prev = pts[pts.length - 1], nx = passes[i].find((p) => clearLeg(prev, p));
      if (!nx) { why.push(`signal flags: no clear line between the mastheads (${cloud.hit || 'gear'})`); break; }
      pts.push(nx);
    }
    { const prev = pts[pts.length - 1]; let e = ends.find((p) => clearLeg(prev, p, 0, 0.06));
      // (a line passed only before her masts would hang free: then the last masthead is passed on its mast, where both legs clear)
      if (pts.length > 1 && (leg0 || passes.length > 1) && !pts.some((p) => p.onMast)) {
        const before = pts[pts.length - 2], skip = pts.length === 2 && leg0 ? 0.04 : 0;
        for (const p of passes[passes.length - 1]) { if (!p.onMast || !clearLeg(before, p, skip, 0)) continue; const e2 = ends.find((q) => clearLeg(p, q, 0, 0.06)); if (e2) { pts[pts.length - 1] = p; e = e2; break; } }
      }
      if (e) pts.push(e); else why.push(`signal flags: no clear line down to the stern (${cloud.hit || 'gear'})`); }
    if (pts.length < 2) { why.push('signal flags: no clear line on her'); return; }
    if (!leg0) pts.shift();
    const fw = N.flagW * k, fh = N.flagH * k, step = fw + N.flagGap * k;
    S.tag('flagsline');
    let fi = 0, made = 0;
    for (let sI = 0; sI + 1 < pts.length; sI++) {
      const a = pts[sI], b = pts[sI + 1], len = a.distanceTo(b);
      lastLine.push([a.toArray(), b.toArray()]);
      const nseg = Math.max(4, Math.ceil(len / 0.6));
      for (let i = 0; i < nseg; i++) S.rod(at(a, b, i / nseg), at(a, b, (i + 1) / nseg), 0.004 * Math.sqrt(k), 0.004 * Math.sqrt(k), '#4b443b', 3);
      for (let d = step * 0.6; d + fw < len - step * 0.4; d += step) {
        const p0 = at(a, b, d / len), p1 = at(a, b, (d + fw) / len), dir = p1.clone().sub(p0).normalize();
        const fly = new THREE.Vector3().crossVectors(dir, V(1, 0, 0)).normalize(); if (fly.y > 0) fly.negate();
        if (fly.y < -0.999) fly.set(0, -1, 0);
        const flen = L.signal === 2 ? fh * 0.9 : fh;
        const test = [p0, p1, p0.clone().addScaledVector(fly, flen), p1.clone().addScaledVector(fly, flen)];
        for (let i = 0; i <= N.flagProbe; i++) for (let j = 0; j <= N.flagProbe; j++) if ((i % N.flagProbe) || (j % N.flagProbe)) test.push(p0.clone().lerp(p1, i / N.flagProbe).addScaledVector(fly, flen * j / N.flagProbe));   // (the whole cloth, not just its corners: a thin spar can pass through a flag)
        if (test.some((t) => t.y < deckY(G, t.z) + N.headRoom)) continue;   // over the heads of the crew
        if (test.some((t) => blocked(t, N.clear + N.sway)) || rayHit(test[0], test[2]) || rayHit(test[1], test[3]) || rayHit(test[2], test[3]) || rayHit(test[0], test[3])) { why.push(`signal flags: one left off by ${cloud.hit || 'gear'}`); continue; }
        if (L.signal === 2) {   // bunting: a pennant, its point at the fly
          const c = FC[BUNTING[fi % BUNTING.length]], tip = p0.clone().lerp(p1, 0.5).addScaledVector(fly, flen);
          S.quad(p0, p1, tip, tip, c, null, null, null, null, [0, 0, 1, 1]);   // (a quad with its last two corners at the tip: the tip sways, the hoist stays on the line)
        } else {
          const pat = CODE_FLAGS[fi % CODE_FLAGS.length], g = [];
          for (let i = 0; i <= 3; i++) { const row = []; for (let j = 0; j <= 3; j++) row.push(p0.clone().lerp(p1, i / 3).addScaledVector(fly, flen * j / 3)); g.push(row); }
          for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S.quad(g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1], FC[pat[i * 3 + j]], null, null, null, null, [j / 3, j / 3, (j + 1) / 3, (j + 1) / 3]);
        }
        fi++; made++;
      }
    }
    if (!made) why.push('signal flags: no room for a flag on her line');
    signal = S.mesh(flagMat); signal.name = 'flags-signal'; signal.castShadow = false; signal.receiveShadow = false; group.add(signal);
  }
  const lastLine = [];
  let carveMade = 0, bowMade = 0;

  // ───────── the sail emblem and number: the mainsail's own shader draws them ─────────
  const embU = { uEmbOn: { value: 0 }, uEmbTex: { value: null }, uEmbCol: { value: new THREE.Color('#22324d') }, uEmbDim: { value: new THREE.Vector3(1, 0, 1) }, uEmbBox: { value: new THREE.Vector4(0, 0, 1, 1) } };
  let embMesh = null, embKey = '', embTex = null, embMeasured = false, embMat = null;
  function mainSail(tier) {
    const G = RIG[tier]; if (!G || !G.masts || !G.masts.length) return null;
    // the tallest mast that sets a fore-and-aft sail on a boom (a square-rigged mast has none: the brig's and the barque's
    // badge goes on the tallest such sail, the brigantine's main or the barque's spanker)
    const X = model.extra || {}, order = G.masts.map((m, i) => i).sort((a, b) => (G.masts[b].top ?? 0) - (G.masts[a].top ?? 0) || a - b);
    for (const ti of order) {
      if (X.gaff) { const b = (X.booms || []).find((q) => q.i === ti || q.m === G.masts[ti]); if (b && b.sail) return b.sail; continue; }
      if (ti === 0) return model.main;
      const b = (X.booms || []).find((q) => q.i === ti); if (b && b.sail) return b.sail;
    }
    return null;
  }
  // The emblem is painted by the cloth's shader. A boat whose sails are drawn as one mesh (ship.js makeSailBatch: every boat
  // with more than one sail) draws it through the batch's material, on the vertices of this sail only (aSailMain); the
  // sail's own material is on no layer there and never drawn. A boat with one sail draws it with that sail's material.
  // Returns the material that draws it.
  function hookSail(mesh) {
    const B = model.sailBatch, batched = !!(B && B.userData.sailParts.some((p) => p.s === mesh));
    if (batched) markSailBatchMain(B, mesh);
    const mat = batched ? B.material : mesh.material; if (mat.userData.flagsEmb) return mat;
    const base = mat.onBeforeCompile, gate = batched ? 'uEmbOn > 0.5 && vSailMain > 0.5' : 'uEmbOn > 0.5';
    mat.onBeforeCompile = (sh, r) => {
      base.call(mat, sh, r);
      Object.assign(sh.uniforms, embU);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uEmbOn;\nuniform sampler2D uEmbTex;\nuniform vec3 uEmbCol;\nuniform vec3 uEmbDim;\nuniform vec4 uEmbBox;')
        .replace('diffuseColor.rgb = mix(diffuseColor.rgb, uBand, twBand);', `diffuseColor.rgb = mix(diffuseColor.rgb, uBand, twBand);
        if (${gate}) {   // flags.js: the badge, in metres on the cloth (up the luff, out from it), read right way round from both sides
          float eh = vSail.x * uEmbDim.z, ec = mix(uEmbDim.x, uEmbDim.y, vSail.x), ex = vSail.y * ec;
          vec2 euv = vec2((ex - uEmbBox.x) / uEmbBox.z + 0.5, (eh - uEmbBox.y) / uEmbBox.w + 0.5);
          if (gl_FrontFacing) euv.x = 1.0 - euv.x;
          if (euv.x > 0.0 && euv.x < 1.0 && euv.y > 0.0 && euv.y < 1.0) diffuseColor.rgb = mix(diffuseColor.rgb, uEmbCol, texture2D(uEmbTex, euv).a);
        }`);
    };
    // its own program: the key it had (damage.js may have added '|dmg') plus the emblem's
    const ck = mat.customProgramCacheKey; mat.customProgramCacheKey = function () { return (ck ? ck.call(this) : this.type) + (batched ? '|sails-emblem' : '|sail-emblem'); };
    mat.userData.flagsEmb = true; mat.needsUpdate = true;
    return mat;
  }
  /** Measures the main as shaped now (m): the foot, the head's chord, the luff; null while she is unshaped. */
  function measureSail(mesh) {   // (in the boat's frame: a sail's pivot may be scaled to her mast)
    model.root.updateMatrixWorld(true);
    const M = new THREE.Matrix4().copy(model.root.matrixWorld).invert().multiply(mesh.matrixWorld);
    const P = mesh.geometry.attributes.position, C = 13, R = 18, at = (i, j, o) => o.fromBufferAttribute(P, i * C + j).applyMatrix4(M);   // (SAIL_COLS + 1, SAIL_ROWS)
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const foot = at(0, 0, a).distanceTo(at(0, C - 1, b)), top = at(R, 0, a).distanceTo(at(R, C - 1, b));
    let luff = 0; for (let i = 0; i < R; i++) luff += at(i, 0, a).distanceTo(at(i + 1, 0, b));
    return foot > 0.2 && luff > 0.5 ? { foot, top, luff } : null;
  }
  /** Where the badge goes on a sail of these measures: { x, y, w, h } in metres (x out from the luff, y up it). Pure (tests). */
  function badgeBox(m, hasNum, hasEmb) {
    const aspect = hasEmb && hasNum ? 0.72 : hasEmb ? 1 : 1.6;   // width / height of the badge
    let best = null;
    for (let hc = N.badgeLo + 0.02; hc < N.badgeHi; hc += 0.01) {
      const h = Math.min(N.badgeMax, m.luff * N.badgeK), y0 = hc * m.luff - h / 2, y1 = y0 + h;
      if (y0 < N.badgeLo * m.luff || y1 > N.badgeHi * m.luff) continue;
      const chordTop = m.foot + (m.top - m.foot) * (y1 / m.luff), wNeed = h * aspect;
      const kk = Math.min(1, chordTop * 0.8 / wNeed), hh = h * kk;
      if (!best || hh > best.h) best = { x: chordTop * 0.45, y: (y0 + y1) / 2 - (h - hh) / 2, w: wNeed * kk, h: hh };
    }
    return best;
  }
  function badgeTexture(emblem, num, aspect) {
    if (typeof document === 'undefined') return null;
    const H = 256, W = Math.round(H * aspect), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.strokeStyle = '#ffffff';
    const eh = num && emblem ? H * 0.62 : H, cx = W / 2, cy = num && emblem ? eh / 2 : H / 2, R = Math.min(W, eh) * 0.44;
    if (emblem) drawEmblem(g, emblem, cx, cy, R);
    if (num) {
      const top = emblem ? eh : 0, nh = H - top;
      g.font = `bold ${Math.round(nh * 0.82)}px Georgia, 'Times New Roman', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = nh * 0.82; while (g.measureText(num).width > W * 0.92 && fs > 10) { fs -= 4; g.font = `bold ${Math.round(fs)}px Georgia, 'Times New Roman', serif`; }
      g.fillText(num, cx, top + nh / 2 + 4);
    }
    const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace;   // (flipY: the canvas's top row is the badge's top, v = 1)
    return t;
  }
  function applyEmblem(L, tier) {
    const mesh = mainSail(tier), on = !!(L.emblem || L.number);
    if (mesh !== embMesh) { embMesh = mesh; embMeasured = false; embKey = ''; }
    embU.uEmbOn.value = 0;
    if (!on || !mesh) return;
    embMat = hookSail(mesh);
    if (!embMeasured) {   // measured once she is under full sail, unreefed (a furled or reefed sail is not the whole cloth)
      if (!(st.hoist > 0.97 && !(st.reefF > 0.005))) return;
      const m = measureSail(mesh); if (!m) return;
      embMeasured = m; embKey = '';
    }
    const id = TIERS[tier] && TIERS[tier].id, num = L.number ? (SAIL_NO[id] || String(tier + 1)) : '', key = `${L.emblem | 0}|${num}|${embMeasured.luff.toFixed(1)}`;
    if (key !== embKey) {
      embKey = key;
      const box = badgeBox(embMeasured, !!num, !!L.emblem);
      if (embTex) { embTex.dispose(); embTex = null; }
      if (box) { embTex = badgeTexture(L.emblem | 0, num, box.w / box.h); embU.uEmbBox.value.set(box.x, box.y, box.w, box.h); }
      embU.uEmbDim.value.set(embMeasured.foot, embMeasured.top, embMeasured.luff);
      lastBadge = box;
    }
    embU.uEmbTex.value = embTex; embU.uEmbCol.value.set(FLAGS.embcol.opts[L.embcol | 0][2]);
    embU.uEmbOn.value = embTex && lastBadge ? 1 : 0;
  }
  let lastBadge = null;

  // ───────── the burgee on the boats whose rig had no place for it ─────────
  let burgeeFor = null;
  function placeBurgee(tier) {
    const G = RIG[tier], id = TIERS[tier] && TIERS[tier].id, where = BURGEE_AT[id];
    if (!G || !G.noBurgee || !where || G.small) return;
    const key = `${tier}|${model.rig.geometry.id}`; if (key === burgeeFor && model.burgee.scale.x > 0.5) return;
    burgeeFor = key;
    const heads = mastHeads(); if (!heads.length) return;
    const h = where === 'aft' ? heads[heads.length - 1] : heads[0];
    let top = h.y;   // over the masthead and over any light on it
    model.root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(model.root.matrixWorld).invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const c of model.root.children) if (c.isMesh && (c.material === model.lanternMat || c.material === model.navMat)) {
      M.multiplyMatrices(inv, c.matrixWorld); const P = c.geometry.attributes.position;
      for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M); if (Math.hypot(v.x - h.x, v.z - h.z) < 0.35 && Math.abs(v.y - h.y) < 0.8) top = Math.max(top, v.y); }
    }
    model.burgee.position.set(h.x, top + N.burgeeUp, h.z); model.burgee.scale.setScalar(1);
  }

  // ───────── the panel in the shipyard's Paint tab ─────────
  const GROUPS = [['carve', 'Carving and gold leaf'], ['sail', 'Sail emblem and number'], ['flags', 'Signal flags']];
  lookPanels.push({
    render(ctx) {
      const tier = myTier(), B = boatRec(tier);
      let h = '';
      for (const [gid, title] of GROUPS) {
        const keys = FLAG_KEYS.filter((k) => FLAGS[k].group === gid && fits(tier, k));
        if (!keys.length) continue;
        h += `<h3 class="twy-group">${title}</h3><div class="twy-cards">`;
        for (const k of keys) {
          const Lk = FLAGS[k], cur = B.look[k] | 0, price = flagPrice(k, tier);
          const note = k === 'embcol' && !(B.look.emblem | 0) && !(B.look.number | 0) ? ' It shows with an emblem or a number.' : k === 'number' ? ` Hers is ${SAIL_NO[TIERS[tier].id] || tier + 1}.` : '';
          h += `<div class="twy-card"><div class="twy-cardhead"><div><b>${ctx.esc(Lk.name)}</b><small>${ctx.esc(Lk.hint)}${ctx.esc(note)} ${price} coins for a new one.</small></div></div><div class="twy-swatches">`;
          Lk.opts.forEach(([oname, , sw], i) => {
            const owned = i === 0 || (B.paid[k] || []).includes(i);
            h += `<button class="twy-sw${i === cur ? ' on' : ''}" data-act="flags" data-k="${k}" data-i="${i}" data-key="f${k}${i}" aria-pressed="${i === cur}">${sw ? `<i style="background:${sw}"></i>` : ''}${ctx.esc(oname)}${owned ? '' : `<small>${price}</small>`}</button>`;
          });
          h += '</div></div>';
        }
        h += '</div>';
      }
      return h;
    },
    act(a, d, ctx) { return a === 'flags' ? setFlag(d.k, +d.i, ctx) : null; },
  });
  function setFlag(k, i, ctx) {
    const Lk = FLAGS[k], tier = myTier();
    if (!Lk || !(i >= 0 && i < Lk.opts.length)) return { ok: false, reason: 'There is no such option.' };
    if (!fits(tier, k)) return { ok: false, reason: `The ${TIERS[tier].name.toLowerCase()} has no place for ${Lk.name.toLowerCase()}.` };
    const B = boatRec(tier), owned = i === 0 || (B.paid[k] || []).includes(i), price = owned ? 0 : flagPrice(k, tier);
    const r = ctx ? ctx.pay(price, `${Lk.name.toLowerCase()} (${Lk.opts[i][0].toLowerCase()})`) : { ok: false, reason: 'Open the shipyard first.' };
    if (!r.ok) return r;
    if (!owned) (B.paid[k] || (B.paid[k] = [])).push(i);
    if (i) B.look[k] = i; else delete B.look[k];
    ctx.done();
    const extra = k === 'signal' && i ? ' They are hoisted when she lies at anchor with her sails down.' : k === 'embcol' && i && !(B.look.emblem | 0) && !(B.look.number | 0) ? ' Choose an emblem or her number to show it.' : '';
    return { ok: true, text: `${Lk.name}: ${Lk.opts[i][0].toLowerCase()}.${extra}` };
  }

  // ───────── each frame ─────────
  const geomKey = () => [model.hull, model.detail, model.rig].map((q) => q && q.geometry.id).join(',') + ':' + (model.plateTex ? model.plateTex.id : '');
  function update(dt = 0) {
    if (state.g.flags !== D) { D = cleanFlags(state.g.flags); state.g.flags = D; }
    if (group.parent !== model.root) model.root.add(group);
    const m = mode(), tier = shownTier();
    let look;
    if (m === 'guest') {
      const s = net.hostPresence()?.w?.flags;
      if (s !== hostStr) { hostStr = s; hostLook = decodeFlags(s); }
      look = hostLook;
    } else { hostStr = null; look = boatRec(tier).look; }
    if (m === 'host' && w) w.flags = encodeFlags(fittedLook(boatRec(myTier()).look, myTier()));
    if (FULL) look = FULL;
    const L = fittedLook(look, tier), key = `${tier}|${encodeFlags(L)}|${geomKey()}`;
    if (key !== shownKey) { shownKey = key; shownLook = L; drawnTier = tier; build(L, tier); stowedFor = 0; }
    placeBurgee(tier);
    applyEmblem(shownLook, drawnTier);
    if (shownLook.signal) {   // hoisted once the sails have been down a while; built then, round the furled sails as they lie
      const stowed = st.hoist < 0.03 || !!FULL;
      stowedFor = stowed ? stowedFor + dt : 0;
      if (stowedFor > N.stowWait && signalKey !== shownKey) { signalKey = shownKey; buildSignal(shownLook, drawnTier); }
      if (signal) signal.visible = stowed;
    }
  }

  const api = {
    update, group, setFlag,
    get record() { return D; },
    get shown() { return shownLook; },
    look: (tier = myTier()) => ({ ...boatRec(tier).look }),
    get signal() { return signal; }, get solid() { return solid; },
    triangles: () => [solid, signal].reduce((n, q) => n + (q ? q.geometry.attributes.position.count / 3 : 0), 0),
    /** Tests and previews: choose and pay for everything at once on the boat being shown (free; no panel needed). */
    giveAll(look) { const tier = shownTier(), B = boatRec(tier); for (const k of FLAG_KEYS) { const i = clampI(look[k], FLAGS[k].opts.length); if (!i) { delete B.look[k]; continue; } (B.paid[k] || (B.paid[k] = [])).includes(i) || B.paid[k].push(i); B.look[k] = i; } },
    debug: { why, lastLine, get carveMade() { return carveMade; }, get bowMade() { return bowMade; }, get badge() { return lastBadge; }, get emblemOn() { return embU.uEmbOn.value; }, get emblemMaterial() { return embMat; }, get measured() { return embMeasured; }, badgeBox, signalNow: () => buildSignal(shownLook, drawnTier), get stowedFor() { return stowedFor; }, mainSail: () => mainSail(drawnTier) },
  };
  const baseUpdate = yard.update; yard.update = (dt, t) => { baseUpdate(dt, t); update(dt); };   // after the shipyard, the deck looks and ownership
  yard.flags = api;
  return api;
}

// ───────── the emblems: white shapes on a canvas (the sail's shader colours them) ─────────
function drawEmblem(g, e, cx, cy, R) {
  g.save(); g.translate(cx, cy); g.lineJoin = 'round'; g.lineCap = 'round';
  const star = (n, r0, r1, rot = -Math.PI / 2) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = rot + Math.PI * i / n, r = i % 2 ? r1 : r0; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); };
  if (e === 1) star(5, R, R * 0.42);
  else if (e === 2) {   // anchor: ring, shank, stock, arms and flukes
    g.lineWidth = R * 0.14;
    g.beginPath(); g.arc(0, -R * 0.78, R * 0.15, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(0, -R * 0.62); g.lineTo(0, R * 0.85); g.stroke();
    g.beginPath(); g.moveTo(-R * 0.45, -R * 0.4); g.lineTo(R * 0.45, -R * 0.4); g.stroke();
    g.beginPath(); g.arc(0, R * 0.2, R * 0.68, Math.PI * 0.12, Math.PI * 0.88); g.stroke();
    for (const s of [1, -1]) { g.beginPath(); const x = s * R * 0.67, y = R * 0.42; g.moveTo(x, y - R * 0.05); g.lineTo(x + s * R * 0.14, y - R * 0.28); g.lineTo(x - s * R * 0.12, y - R * 0.1); g.closePath(); g.fill(); }
  } else if (e === 3) {   // scallop shell: a fan of ribs and two ears
    g.beginPath(); g.moveTo(0, R * 0.75); for (let i = 0; i <= 18; i++) { const a = Math.PI * (1.08 + 0.84 * i / 18), r = R * (0.95 + (i % 2 ? -0.07 : 0.0)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r + R * 0.2); } g.closePath(); g.fill();
    g.fillRect(-R * 0.3, R * 0.6, R * 0.6, R * 0.25);
    g.globalCompositeOperation = 'destination-out'; g.lineWidth = R * 0.05;
    for (let i = 1; i < 8; i++) { const a = Math.PI * (1.08 + 0.84 * i / 8); g.beginPath(); g.moveTo(0, R * 0.7); g.lineTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85 + R * 0.2); g.stroke(); }
    g.globalCompositeOperation = 'source-over';
  } else if (e === 4) {   // gull: two curved wings
    g.lineWidth = R * 0.16;
    g.beginPath(); g.moveTo(-R, -R * 0.05); g.quadraticCurveTo(-R * 0.5, -R * 0.6, 0, R * 0.12); g.quadraticCurveTo(R * 0.5, -R * 0.6, R, -R * 0.05); g.stroke();
  } else if (e === 5) {   // compass rose: two four-pointed stars and a ring
    star(4, R, R * 0.2); star(4, R * 0.6, R * 0.16, -Math.PI / 4);
    g.lineWidth = R * 0.06; g.beginPath(); g.arc(0, 0, R * 0.45, 0, Math.PI * 2); g.stroke();
  } else if (e === 6) {   // turtle: shell, head and four flippers, seen from above
    g.beginPath(); g.ellipse(0, R * 0.05, R * 0.48, R * 0.6, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(0, -R * 0.72, R * 0.16, R * 0.2, 0, 0, Math.PI * 2); g.fill();
    for (const s of [1, -1]) {
      g.beginPath(); g.ellipse(s * R * 0.6, -R * 0.3, R * 0.38, R * 0.13, s * -0.6, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(s * R * 0.42, R * 0.62, R * 0.22, R * 0.1, s * 0.7, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'destination-out'; g.lineWidth = R * 0.05;
    g.beginPath(); g.moveTo(0, -R * 0.45); g.lineTo(0, R * 0.55); g.moveTo(-R * 0.4, R * 0.05); g.lineTo(R * 0.4, R * 0.05); g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
}
