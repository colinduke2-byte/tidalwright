// Tidewright: the four lamps (Phase 7, agent workshop). Draft: docs/drafts/phase7-crafting.md section 4.
// No electricity in this sea, so every lamp is a flame:
//   Hand lamps for diving: the wide-beam oil lamp, the long-throw carbide lamp and the blue-glass reef lamp. Each burner sits
//   in a sealed brass case behind thick glass and burns on the air in a leather bladder packed round it, enough for a dive; you
//   light it again at the surface. This is the same make as the dive light the market already sells (dive.js, key L), so they
//   take its place in the hand when you carry one.
//   The carbide head lamp stays above water, as the draft has it: a burner and reflector on a leather cap for the deck, the
//   beach and wading at night. It comes off before you go under.
// Cost: nothing new is drawn. The hand lamps reshape the dive light's cone (SHARED.spotPos / spotDir / spotCol, read by every
// toon material) and its scattered beam (one mesh in dive.js, re-scaled). The blue lamp adds SHARED.spotFl, which makes
// coloured surfaces in the beam fluoresce in the toon shader (shared.js) and the corals' glow brighten (corals.js). The head
// lamp is one of the shared lamp slots (SHARED.lampPos[4], the diver's slot, which sky.js only uses under water).
//
// The top of this file is pure (the table and the save), for node tests. createDiveLights({ state, dive, player, market, world,
// uiOpen }) -> lights (window.__tw.lamps) wraps dive.update, adds a Dive lamps tab to the market and owns the L key above water
// (the head lamp) and Shift and L (change the hand lamp).
// Save: state.g.lamps = { v, own: { wide: 1, ... }, cur: the hand lamp in use ('std': the market's dive light; null: none yet) }.
import { SEA } from './sealevel.js';   // the tide: SEA.y, the level of the sea now
import { SHARED } from './shared.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale

// ═════════════════════════════ numbers (one place, for the economy agent) ═════════════════════════════
// price: coins in the market's Dive lamps tab (the draft's prices). Beam shape for the hand lamps: reach (m the light carries on
// surfaces), cone (half angle of the lit pool, rad), col (linear colour), beam (m of visible beam), core (half angle of its bright
// core, rad), fl (fluorescence 0..1). The market's dive light, for comparison: reach 24, cone 0.62, beam 15, core 0.26.
export const LAMPS = [
  { id: 'wide', name: 'Wide-beam oil lamp', hand: true, price: 420, reach: 15, cone: 1.0, col: [1.3, 1.12, 0.82], beam: 9, core: 0.55, fl: 0,
    works: 'A broad polished reflector spreads the light of an oil wick through a flat glass window.',
    better: 'Lights a wide patch of reef around you, good for wrecks and cave mouths.', drawback: 'The spread light loses strength quickly with distance.' },
  { id: 'long', name: 'Long-throw carbide lamp', hand: true, price: 1480, reach: 42, cone: 0.3, col: [1.55, 1.42, 1.12], beam: 30, core: 0.1, fl: 0,
    works: 'A carbide burner sits at the focus of a deep reflector that throws a narrow beam.', better: 'Picks out a mooring, a wreck or a patch of bottom far off in clear water.',
    drawback: 'The narrow spot is hard to hold on anything that moves.' },
  { id: 'blue', name: 'Blue-glass reef lamp', hand: true, price: 2750, reach: 13, cone: 0.5, col: [0.16, 0.3, 1.15], beam: 9, core: 0.2, fl: 1,
    works: 'Blue glass filters a carbide flame, and an amber glass clipped over the mask cuts the reflected blue.',
    better: 'Corals and some fish glow green, orange and red in its beam at close range after dark.', drawback: 'The filter takes most of the light, so it is poor for finding your way.' },
  { id: 'head', name: 'Carbide head lamp', hand: false, price: 360,   // Phase 14 (D-02): was 960, for a lamp that reaches 8.5 m and works only above water at night; the 250-coin dive light reaches 24 m
    reach: 8.5, col: [1.0, 0.8, 0.52], strength: 1.5,
    works: 'A small carbide burner and metal reflector clip to a stiff leather cap.', better: 'Leaves both hands free on deck, on the beach and wading at night.',
    drawback: 'It stays above water: it comes off before you put your head under.' },
];
export const LAMP_BY = Object.fromEntries(LAMPS.map((l) => [l.id, l]));
export const HAND_IDS = LAMPS.filter((l) => l.hand).map((l) => l.id);
/** The market's dive light, as the hand lamps' shape is written (dive.js SPOT_REACH, SPOT_CONE, BEAM_LEN, BEAM_MAX, BEAM_CORE). */
export const STD = { reach: 24, cone: 0.62, beam: 15, max: 0.62, core: 0.26 };
/** The diver's lamp slot (sky.js SLOT.diver), which the head lamp borrows above water. */
export const HEAD_SLOT = 4;

/** state.g.lamps in the current shape (in place on g). Returns it. */
export function normalizeLamps(g) {
  let L = g.lamps; if (!L || typeof L !== 'object') L = g.lamps = { v: 1, own: {}, cur: null };
  L.v = 1; if (!L.own || typeof L.own !== 'object' || Array.isArray(L.own)) L.own = {};
  for (const k of Object.keys(L.own)) if (!LAMP_BY[k] || !L.own[k]) delete L.own[k]; else L.own[k] = 1;
  if (L.cur !== 'std' && !(L.cur && LAMP_BY[L.cur]?.hand && L.own[L.cur])) L.cur = HAND_IDS.find((id) => L.own[id]) ?? null;
  return L;
}
/** The hand lamps you can carry, in order: 'std' for the market's dive light (when owned), then each lamp owned. */
export function handChoices(g, stdOwned) { const L = normalizeLamps(g), out = stdOwned ? ['std'] : []; for (const id of HAND_IDS) if (L.own[id]) out.push(id); return out; }
/** The next hand lamp after the one carried (Shift and L). */
export function nextHand(g, stdOwned) { const c = handChoices(g, stdOwned); if (!c.length) return null; const i = c.indexOf(normalizeLamps(g).cur); return c[(i + 1) % c.length]; }
/** The beam of a hand lamp: { reach, cos (of the cone), col, beam, max (the beam mesh's bounding half angle), core, fl }. */
export function beamOf(id) {
  const L = LAMP_BY[id]; if (!L || !L.hand) return null;
  return { reach: L.reach, cos: Math.cos(L.cone), col: L.col, beam: L.beam, max: Math.max(L.cone, L.core * 1.6), core: L.core, fl: L.fl };
}
/** Buy a lamp: { ok, text, coins }. */
export function buyLamp(g, id, money) {
  const L = LAMP_BY[id]; if (!L) return { ok: false, text: 'There is no such lamp.', coins: 0 };
  const S = normalizeLamps(g); if (S.own[id]) return { ok: false, text: `You already have the ${L.name.toLowerCase()}.`, coins: 0 };
  if (money < L.price) return { ok: false, text: `The ${L.name.toLowerCase()} costs ${L.price} coins and you have ${Math.floor(money)}.`, coins: 0 };
  S.own[id] = 1; if (L.hand) S.cur = id;
  return { ok: true, text: L.hand ? `Bought the ${L.name.toLowerCase()}. Press L under water to light it.` : `Bought the ${L.name.toLowerCase()}. Press L on deck or ashore at night to light it.`, coins: L.price };
}

// ═════════════════════════════ in the game ═════════════════════════════
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const nameOf = (id) => (id && LAMP_BY[id] ? LAMP_BY[id].name.toLowerCase() : 'dive light');

export function createDiveLights({ state, dive, player, market = null, world = null, uiOpen = () => false, get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) }) {
  const G = () => normalizeLamps(state.g);
  const light = dive.light, beam = dive.debug?.beam;
  // the market's dive light still counts; a hand lamp also lets L light up under water
  const stdOwnedGet = Object.getOwnPropertyDescriptor(light, 'owned')?.get;
  const stdOwned = () => (stdOwnedGet ? !!stdOwnedGet.call(light) : false);
  const handOwned = () => { const L = G(); return HAND_IDS.some((id) => L.own[id]); };
  Object.defineProperty(light, 'owned', { configurable: true, get: () => stdOwned() || handOwned() });
  const now = () => get('clock')?.t ?? 0;
  const say = (t) => { if (player && player.say) player.say(t, now()); };
  const under = () => player.mode === 'dive' || !!dive.under;

  // the beam's own numbers, to put back when the market's dive light is carried again
  const base = beam ? { len: beam.u.uLen.value, cos2: beam.u.uCos2.value, invX: beam.u.uInvX.value } : null;
  const S = { shaped: false, hit: 15, headOn: false, headK: 0, held: false };
  const _p = { x: 0, y: 0, z: 0 };

  function shapeHand(t) {
    const L = G(), B = L.cur ? beamOf(L.cur) : null, k = light.k;
    if (!B || k <= 0.01 || SHARED.spotPos.value.w <= 0) {
      SHARED.spotFl.value = 0;
      if (S.shaped && beam && base) { beam.u.uLen.value = base.len; beam.u.uCos2.value = base.cos2; beam.u.uInvX.value = base.invX; S.shaped = false; }
      return;
    }
    // the lit pool on every toon surface
    const flick = 1 + 0.025 * Math.sin(t * 23.0) + 0.012 * Math.sin(t * 57.0);
    SHARED.spotPos.value.w = B.reach;
    SHARED.spotDir.value.w = B.cos;
    SHARED.spotCol.value.set(B.col[0], B.col[1], B.col[2]).multiplyScalar(k * flick);
    SHARED.spotFl.value = B.fl * k;
    // the visible beam: its length, width and core, and where it is soaked up
    if (beam) {
      const u = beam.u; S.shaped = true;
      u.uLen.value = B.beam; u.uCos2.value = Math.cos(B.max) ** 2; u.uInvX.value = 1 / (1 - Math.cos(B.core));
      const p = light.pos, d = light.dir; let hit = B.beam;
      if (dive.under) {
        if (d.y > 0.02 && p.y < SEA.y) hit = Math.min(hit, (SEA.y - p.y) / d.y);
        if (world && world.groundAt) for (let s = 1.5; s <= B.beam; s += 1.5) { if (p.y + d.y * s < world.groundAt(p.x + d.x * s, p.z + d.z * s)) { hit = Math.min(hit, s - 0.75); break; } }
      }
      S.hit += (hit - S.hit) * 0.25; u.uHit.value = S.hit;
      const w = Math.tan(B.max) * B.beam; beam.mesh.scale.set(w, w, B.beam);
    }
  }
  function headLamp(dt) {
    const L = G(), own = !!L.own.head, night = clamp(SHARED.night.value, 0, 1);
    const want = own && S.headOn && !under() ? 1 : 0;
    S.headK += (want - S.headK) * Math.min(1, dt * 8);
    const hold = SHARED.lampHold || (SHARED.lampHold = []), P = SHARED.lampPos.vec[HEAD_SLOT], C = SHARED.lampCol.vec[HEAD_SLOT];
    if (S.headK > 0.01 && night > 0.02) {
      const H = LAMP_BY.head, f = player.facing || 0, pp = player.position;
      _p.x = pp.x + Math.sin(f) * 1.1; _p.y = pp.y + 1.7; _p.z = pp.z + Math.cos(f) * 1.1;
      hold[HEAD_SLOT] = true; S.held = true;
      P.set(_p.x, _p.y, _p.z, H.reach);
      const k = H.strength * S.headK * night * (1 + 0.03 * Math.sin(now() * 21));
      C.set(H.col[0] * k, H.col[1] * k, H.col[2] * k);
    } else if (S.held) { hold[HEAD_SLOT] = false; S.held = false; P.w = 0; C.set(0, 0, 0); }
  }
  // dive.js draws the market's dive light; the lamps reshape it right after, each frame
  const diveUpdate = dive.update;
  dive.update = (dt) => { diveUpdate(dt); shapeHand(now()); headLamp(dt); };

  // keys: L above water lights the head lamp; Shift and L changes the hand lamp (dive.js keeps L under water)
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isAction(e, 'light') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName; if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (state.paused || uiOpen()) return;
    if (e.shiftKey) { e.stopImmediatePropagation(); cycle(); return; }
    if (!under() && G().own.head) { e.stopImmediatePropagation(); toggleHead(); }
  }, true);
  function toggleHead() { if (!G().own.head) return false; S.headOn = !S.headOn; say(S.headOn ? 'Head lamp lit.' : 'Head lamp out.'); return S.headOn; }
  function cycle() {
    const c = handChoices(state.g, stdOwned());
    if (!c.length) { say('You have no dive lamp to change to.'); return null; }
    const id = nextHand(state.g, stdOwned()); G().cur = id;
    say(c.length < 2 ? `You only have the ${nameOf(id)}.` : `You carry the ${nameOf(id)}.`);
    if (state.emit) state.emit('change');
    return id;
  }

  // ---- the market's Dive lamps tab
  function renderTab() {
    const g = state.g, L = G(); let h = '<p class="twm-hint top">Sealed lamps for night dives, wrecks and caves: each burner sits in a brass case behind thick glass and burns on the air in a leather bladder packed round it, enough for one dive. Press L under water to light the one you carry, Shift and L to change it. The head lamp is for the deck, the beach and wading. The fitting workshop on Driftwood Key can make them too.</p><div class="twm-rows">';
    for (const l of LAMPS) {
      const own = !!L.own[l.id], on = l.hand && L.cur === l.id, can = g.money >= l.price;
      h += `<div class="twm-row">${toolPic('lamp')}<div class="twm-name"><b>${esc(l.name)}</b><span>${esc(l.works)} ${esc(l.better)} ${esc(l.drawback)}</span></div>`
        + (own ? (l.hand ? (on ? '<div class="twm-val dim">Carried</div>' : `<div class="twm-val dim">Owned</div><button class="go" data-act="lamp-carry" data-id="${l.id}" data-key="dl-${l.id}">Carry</button>`) : '<div class="twm-val dim">Owned</div>')
          : `<div class="twm-val${can ? '' : ' dim'}">${l.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="lamp-buy" data-id="${l.id}" data-key="dl-${l.id}">Buy</button>`) + '</div>';
    }
    if (stdOwned() && handOwned()) h += `<div class="twm-row">${toolPic('divelight')}<div class="twm-name"><b>Dive light</b><span>The plain dive light you already have.</span></div>${L.cur !== 'std' ? '<div class="twm-val dim">Owned</div><button class="go" data-act="lamp-carry" data-id="std" data-key="dl-std">Carry</button>' : '<div class="twm-val dim">Carried</div>'}</div>`;
    return h + '</div>';
  }
  function actTab(a, d) {
    if (a === 'lamp-buy') { const r = buyLamp(state.g, d.id, state.g.money); if (r.ok) { state.addMoney ? state.addMoney(-r.coins) : (state.g.money -= r.coins); if (state.emit) state.emit('change'); if (state.save) state.save(); } return { note: r.text, bad: !r.ok }; }
    if (a === 'lamp-carry') { const id = d.id === 'std' ? 'std' : d.id; if (id === 'std' ? !stdOwned() : !(LAMP_BY[id]?.hand && G().own[id])) return { note: 'You do not have that lamp.', bad: true }; G().cur = id; if (state.emit) state.emit('change'); return { note: `You carry the ${nameOf(id)}.` }; }
    return undefined;
  }
  if (market && market.addTab) market.addTab({ id: 'lamps', label: 'Dive lamps', render: renderTab, act: actTab });
  if (state.on) state.on('load', () => { normalizeLamps(state.g); S.headOn = false; });
  normalizeLamps(state.g);

  return {
    cycle, toggleHead, buy: (id) => actTab('lamp-buy', { id }), carry: (id) => actTab('lamp-carry', { id: id || 'std' }),
    get cur() { return G().cur; }, get headOn() { return S.headOn; }, get headK() { return S.headK; }, get state() { return S; },
    LAMPS, STD,
  };
}
