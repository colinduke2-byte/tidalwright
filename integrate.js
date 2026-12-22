// Tidewright integration (Phase 6, agent integrate): the small hooks that join the first-wave Phase 6 modules, each of
// which was built against stubs of the others. Nothing here owns a feature; it passes things from one module to another.
//
// const integ = createIntegration({ state, world, boat, player, home, docking, outposts, cooking, wildlife, modes, log });
//   create it once every module named exists (index.html, after travel.js); people (villagers.js) loads later and is read
//   from window.__tw.people when needed.
//   integ.update(dt)        once per frame (cheap: the work runs on a slow tick or on events)
//   integ.boatGround(x, z)  the island jetties and the outposts' jetties are solid to the boat (chained into the boat's
//                           groundAt in index.html next to home.boatGround); null where there is none
//
// What it joins:
//   - Docking berths: the Driftwood Key jetty home.js builds (shore jetty, tide pier, outer landing) and the jetty of every
//     outpost that has one become docking.js docks (docking.addDock with docking.js's spec; homeJettySpecs, outpostJettySpec).
//   - Live fish: a fish let go from a net or the rod (catch.js addReleased) that the aquarium can keep goes into the tank
//     (wildlife.aquarium.addLive) and the log hears 'aquarium'.
//   - The garden: E at the garden gate picks the crops that are pantry ingredients into cooking's pantry (CROP_PANTRY).
//   - Story rewards (villagers.js 'people-reward'): each reward that has a module to act in is given there (REWARDS).
//     Applied once per crew member (state.g.integ.rw), also for a save whose stories were finished before this existed.
//
// Save: state.g.integ = { v: 1, rw: [crewId] } (the rewards already given). A save without it gives the finished stories'
// rewards when it loads.
import { cleanCook } from './cooking.js';
import { coopHub } from './coophome.js';
import { cleanSave as cleanDmg, KIT_CAP } from './damage-rules.js';
import { normalizeTackle, addItem as addTackle, gearOf } from './tackle.js';

// ───────────────────────── numbers (one table) ─────────────────────────
export const INTEG = {
  jetty: { post: 0.3, bollard: 0.5, edge: 0.05 },        // m above the deck: pile tops, bollards; faces this far outside the deck edge
  outpost: { hw: 0.95, deckY: 1.08, from: -3.0 },        // outposts.js: deck half width, deck top, where the deck starts (m along)
  solidPad: 0.1,                                         // m added round a jetty deck where the boat meets it
  near: 400,                                             // m: jetties further than this from the boat are not tested
  reward: { caskLitres: 10, kits: 1 },                   // Rosa's water cask; the kits a mended part gives
};
// Garden crops (home.js CROPS) that are cooking.js pantry ingredients.
export const CROP_PANTRY = { herbs: 'herbs', chives: 'herbs', mint: 'herbs', onion: 'onion', pepper: 'pepper', chilli: 'chilli', lime: 'lime', breadfruit: 'breadfruit', tomato: 'tomato', ginger: 'ginger', mango: 'mango' };
// Story rewards (people-data.js CREW[].story.reward) and what each gives. One entry per crew member; each is given once.
//   kit: a mending kit (damage-rules.js) | recipe: a cooking.js recipe id | cask: the water cask (modes.caskExtra)
//   mat: building materials into home.js's store (g.home.mat) | tackle: baits and lures into the tackle box { id: n }
//   gear: a net (tackle.js NETS) put in the tackle box, or, if already owned, the tackle in `else`
//   goods: cooking.js crafted goods { oil: n }
// Where the story promises a thing no module has (a lidded basket, a tide lesson, a lamp bracket, a boarding rail, a mesh
// lesson) the nearest small real thing is given instead; each is worth well under 300 coins and none touches the boat's tier.
export const REWARDS = {
  hedra: { kit: 'sail', text: 'The mended sail goes into the locker as a spare sail patch.' },
  cadan: { kit: 'patch', text: 'The ash rubbing strip goes into the locker with the hull patches.' },
  hester: { kit: 'rope', text: 'The hemp line goes into the locker as spare rope.' },
  tilda: { recipe: 'smokedmullet', text: 'Smoked mullet and breadfruit is in your cookbook.' },
  rosa: { cask: true, text: 'The new cask holds more water aboard.' },
  agnes: { mat: { thatch: 10 }, text: 'Agnes leaves the spare cane and fronds from the lidded basket: ten palm thatch go into the home store.' },
  bram: { mat: { rope: 4 }, text: 'Bram shows you to come in on the rising tide, so the stern swings to the berth by itself. He leaves four lengths of rope for your lines.' },
  maud: { recipe: 'tinbread', text: 'Maud\'s tin bread is in your cookbook.' },
  ansel: { tackle: { sandworm: 6, 'hermit-crab': 3 }, text: 'Ansel shows you how to work a line along the edge of a flat, and leaves bait for it: sandworms and hermit crabs in the tackle box.' },
  iwan: { gear: 'dip-net', else: { glow: 1 }, goods: { oil: 3 }, text: 'Iwan leaves a hooded lamp for the landing: the dip net and lamp are in the tackle box, with three flasks of fish oil.' },
  nell: { mat: { timber: 4, iron: 2 }, text: 'Nell cuts a boarding rail to fit the landing: four sawn timber and two nails and ironwork go into the home store.' },
  peter: { gear: 'cast-net', else: { sabiki: 1 }, text: 'Peter shows you to mend a torn mesh without tightening the rest, and gives you his spare cast net.' },
};

// ───────────────────────── pure parts (node tests) ─────────────────────────
const local = (J, lx, lz) => { const c = Math.cos(J.heading), s = Math.sin(J.heading); return [J.root.x + lx * c + lz * s, J.root.z - lx * s + lz * c]; };   // home-look.js toWorld
/**
 * docking.js dock specs for the Driftwood Key jetty home.js builds. J = home.jetty() { root, heading, len, hw, y }, lv its
 * level (1..3). The walkway runs from the root along the plot's local +z; at level 3 a 9 m wide landing stands across its end
 * (home-look.js docks()). docking.js's right is local -x, so a post at local x has c = -x.
 */
export function homeJettySpecs(J, lv) {
  if (!J || !(lv >= 1)) return [];
  const E = INTEG.jetty, top = J.y, dx = Math.sin(J.heading), dz = Math.cos(J.heading), len = J.len, hw = J.hw;
  const posts = [];
  for (let z = 0; z <= len + 1e-6; z += 3.2) for (const sd of [-1, 1]) posts.push({ a: z, c: -sd * (hw + 0.05), y: top + E.post });
  if (lv >= 2) for (const z of [len * 0.5, len - 1]) for (const sd of [-1, 1]) posts.push({ a: z, c: -sd * (hw - 0.25), y: top + E.bollard });
  posts.push({ a: len - 0.6, c: -0.6, y: top + 0.15 });   // the ring for a bow line
  const side = { c: hw + E.edge, from: 0, to: len };
  const out = [{ id: 'keyjetty', name: 'Driftwood Key jetty', x: J.root.x, z: J.root.z, dx, dz, len, y: top, left: side, right: side, posts }];
  if (lv >= 3) {   // the outer landing: its far face (local z = len + 4.5) is a berth, running along local +x
    const hx = 4.5, hd = 4.5, [rx, rz] = local(J, -hx, len + hd / 2), ax = Math.cos(J.heading), az = -Math.sin(J.heading);
    // along local +x, docking.js's right is (-az, ax) = local +z: out over the end of the landing
    const P = [];
    for (let x = -hx; x <= hx + 1e-6; x += 3) P.push({ a: x + hx, c: hd / 2, y: top + E.post });
    for (const x of [-hx + 0.4, hx - 0.4]) P.push({ a: x + hx, c: hd / 2 - 0.4, y: top + E.bollard });
    out.push({ id: 'keylanding', name: 'Driftwood Key outer landing', x: rx, z: rz, dx: ax, dz: az, len: 2 * hx, y: top, left: null, right: { c: hd / 2 + E.edge, from: 0, to: 2 * hx }, posts: P });
  }
  return out;
}
/** A docking.js dock spec for an outpost's jetty (outposts.js site s: root x, z, bearing a, len). */
export function outpostJettySpec(s) {
  const O = INTEG.outpost, posts = [];
  for (let a = -1.5; a <= s.len + 0.01; a += 3) for (const c of [-0.85, 0.85]) posts.push({ a, c, y: O.deckY + INTEG.jetty.post });
  const side = { c: O.hw + INTEG.jetty.edge, from: 0, to: s.len };
  return { id: 'op-' + s.id, name: `${s.name} jetty`, x: s.x, z: s.z, dx: Math.sin(s.a), dz: Math.cos(s.a), len: s.len, y: O.deckY, left: side, right: side, posts };
}
/** Solid rectangles for the boat: { x, z, dx, dz, u0, u1, hw } (a deck from u0 to u1 metres along, hw either side). */
export function rectHit(r, x, z) {
  const ox = x - r.x, oz = z - r.z, u = ox * r.dx + oz * r.dz, v = ox * -r.dz + oz * r.dx;
  return u > r.u0 && u < r.u1 && Math.abs(v) < r.hw;
}
/** The rectangles of a shore.js dock (its berth record b: x0, z0, dx, dz, len, w, head, headW). */
export function shoreDockRects(b) {
  const p = INTEG.solidPad, out = [{ x: b.x0, z: b.z0, dx: b.dx, dz: b.dz, u0: 0, u1: b.len - (b.head || 0) + p, hw: b.w / 2 + p }];
  if (b.head) out.push({ x: b.x0, z: b.z0, dx: b.dx, dz: b.dz, u0: b.len - b.head, u1: b.len + p, hw: (b.headW || b.w) / 2 + p });
  return out;
}
/** Where the cx, cz circle of each rectangle is (a quick no before rectHit). */
const roundOf = (out) => { for (const q of out) { q.cx = q.x + q.dx * (q.u0 + q.u1) / 2; q.cz = q.z + q.dz * (q.u0 + q.u1) / 2; q.rr = (q.u1 - q.u0) / 2 + q.hw + 1; } return out; };
const inRects = (rects, x, z) => { for (let i = 0; i < rects.length; i++) { const r = rects[i]; if (Math.abs(x - r.cx) < r.rr && Math.abs(z - r.cz) < r.rr && rectHit(r, x, z)) return true; } return false; };
/**
 * Away from home (createIntegration below is home-bound): the quays and jetties of the region's islands built so far, solid to the boat.
 * Returns (x, z) -> 1 inside one, else null. here(record): whether an island is this region's (regiongate.js).
 */
export function createQuayGround(world, here) {
  let rects = [], was = -1, first = null;
  return (x, z) => {
    let n = 0, f = null; const L = world.islands || [];
    for (let i = 0; i < L.length; i++) { const r = L[i]; if (r.loaded && r.docks && r.docks.length && here(r)) { n += r.docks.length * (i + 1); f = f || r; } }
    if (n !== was || f !== first) { was = n; first = f; const out = []; for (const r of L) if (r.loaded && here(r)) for (const d of r.docks || []) if (d.berth) out.push(...shoreDockRects(d.berth)); rects = roundOf(out); }
    return rects.length && inRects(rects, x, z) ? 1 : null;
  };
}
/** The rectangle of an outpost's jetty. */
export function outpostRect(s) { const p = INTEG.solidPad; return { x: s.x, z: s.z, dx: Math.sin(s.a), dz: Math.cos(s.a), u0: INTEG.outpost.from, u1: s.len + p, hw: INTEG.outpost.hw + p }; }
/** Pantry ingredients for the crops in store: { pantryId: n } and the crops they come from { cropId: n }. */
export function cropsToPantry(crops) {
  const add = {}, take = {};
  for (const [id, n] of Object.entries(crops || {})) { const p = CROP_PANTRY[id]; if (!p || !(n > 0)) continue; add[p] = (add[p] || 0) + n; take[id] = n; }
  return { add, take };
}
/** Gives one crew member's story reward to the save g (once). Returns the reward's text, or '' if it has no effect here. */
export function giveReward(g, id) {
  const R = REWARDS[id]; if (!R) return '';
  if (R.kit) { g.dmg = g.dmg && typeof g.dmg === 'object' ? g.dmg : cleanDmg(g.dmg); if (!g.dmg.kits) g.dmg.kits = cleanDmg(null).kits; g.dmg.kits[R.kit] = Math.min(KIT_CAP, (g.dmg.kits[R.kit] | 0) + INTEG.reward.kits); }
  if (R.recipe) { const c = g.cook = cleanCook(g.cook); if (!c.known.includes(R.recipe)) c.known.push(R.recipe); }
  if (R.mat) { const h = g.home && typeof g.home === 'object' ? g.home : (g.home = { v: 1 }); if (!h.mat || typeof h.mat !== 'object') h.mat = {}; for (const [m, n] of Object.entries(R.mat)) h.mat[m] = (h.mat[m] | 0) + n; }
  if (R.goods) { const c = g.cook = cleanCook(g.cook); for (const [k, n] of Object.entries(R.goods)) c.goods[k] = (c.goods[k] | 0) + n; }
  if (R.tackle || R.gear) {
    const t = g.tackle = normalizeTackle(g.tackle);
    for (const [id, n] of Object.entries(R.tackle || {})) addTackle(t, id, n);
    if (R.gear) { const gr = gearOf(t); if (!gr[R.gear]) gr[R.gear] = true; else for (const [id, n] of Object.entries(R.else || {})) addTackle(t, id, n); }
  }
  return R.text;
}
export const cleanInteg = (o) => ({ v: 1, rw: o && Array.isArray(o.rw) ? o.rw.filter((s) => typeof s === 'string').slice(0, 32) : [] });
const gotOf = (g) => (g && g.people && g.people.v && Array.isArray(g.people.v.got) ? g.people.v.got : []);

// ───────────────────────── the module ─────────────────────────
export function createIntegration({ state, world, boat, player, home = null, docking = null, outposts = null, cooking = null, wildlife = null, modes = null, log = null }) {
  const say = (t) => { if (player && player.say) player.say(t); else state.emit('message', t); };
  const I = () => { if (!state.g.integ || state.g.integ.v !== 1) state.g.integ = cleanInteg(state.g.integ); return state.g.integ; };

  // ── docks for docking.js: the Key's jetty (by its level) and the outposts' jetties ──
  const added = new Map();   // dock id -> remove()
  let dockSig = '';
  function syncDocks() {
    if (!docking || typeof docking.addDock !== 'function') return;
    const specs = [];
    if (home && typeof home.jetty === 'function') { let J = null; try { J = home.jetty(); } catch (e) { J = null; } if (J) specs.push(...homeJettySpecs(J, home.level('docks'))); }
    if (outposts) for (const s of outposts.mine()) specs.push(outpostJettySpec(s));
    const sig = specs.map((s) => s.id + ':' + s.len.toFixed(1)).join(',');
    if (sig === dockSig) return; dockSig = sig;
    for (const rm of added.values()) rm(); added.clear();
    for (const s of specs) added.set(s.id, docking.addDock(s));
  }

  // ── solid jetties for the boat: loaded islands' docks and built outpost jetties ──
  let rects = [], rectSig = '';
  function syncRects() {
    let sig = ''; for (const r of world.islands || []) if (r.loaded) for (const d of r.docks || []) if (d.berth) sig += r.id + d.berth.len;
    const ops = outposts ? outposts.mine() : []; sig += ':' + ops.map((s) => s.id).join();
    if (sig === rectSig) return; rectSig = sig;
    const out = [];
    for (const r of world.islands || []) if (r.loaded && r.kind !== 'home') for (const d of r.docks || []) if (d.berth) out.push(...shoreDockRects(d.berth));
    for (const s of ops) out.push(outpostRect(s));
    rects = roundOf(out);
  }
  function boatGround(x, z) {
    return inRects(rects, x, z) ? 1 : null;
  }

  // ── live fish for the aquarium ──
  if (log && typeof log.onReleased === 'function' && wildlife && wildlife.aquarium && typeof wildlife.aquarium.addLive === 'function')
    log.onReleased((e) => (e && e.rule === 'aquarium' && wildlife.aquarium.addLive(e) ? 'aquarium' : null));

  // ── the garden gate: crops into the pantry ──
  const gate = { id: 'integ-garden', x: 1e9, z: 1e9, r: 2.2, label: 'E pick from the garden',
    enabled: () => !!(home && home.has('garden') && cooking && Object.keys(cropsToPantry(home.crops()).take).length), use: () => pick() };
  if (home && cooking && typeof state.addInteractable === 'function') state.addInteractable(gate);
  // co-op (coophome.js): a guest asks the host, who sends half of what is ripe; the host's own pick takes half too
  let picked = 0;
  coopHub.onGrant('crop', (n, id) => { if (CROP_PANTRY[id] && cooking && cooking.addIngredient(CROP_PANTRY[id], n)) { picked += n; state.emit('harvest', id, n, CROP_PANTRY[id], 'shared'); } });
  coopHub.onGrant('cropDone', () => { say(picked ? `You pick ${picked} from the garden for the pantry. The rest is left for your friend.` : 'There is nothing ripe to pick.'); if (picked) state.save && state.save(); picked = 0; });
  function pick() {
    if (home.coopPick && home.coopPick()) return 0;
    const { take } = cropsToPantry(home.crops()); let n = 0;
    for (const [id, k0] of Object.entries(take)) { const k = home.pickShare ? home.pickShare(k0) : k0, got = home.takeCrop(id, k); if (got && cooking.addIngredient(CROP_PANTRY[id], got)) { n += got; state.emit('harvest', id, got, CROP_PANTRY[id], 'own'); } }
    say(n ? `You pick ${n} from the garden for the pantry.` : 'There is nothing ripe to pick.');
    if (n) state.save && state.save();
    return n;
  }
  function placeGate() { const s = home && home.has('garden') ? home.spot('garden', 'gate') : null; gate.x = s ? s.x : 1e9; gate.z = s ? s.z : 1e9; }

  // ── story rewards ──
  function rewards(announce) {
    const got = gotOf(state.g), done = I().rw; let any = false;
    for (const id of got) { if (done.includes(id)) continue; done.push(id); const t = giveReward(state.g, id); if (t) { any = true; if (announce) say(t); } }
    if (any) { state.emit('change'); state.save && state.save(); }
  }
  state.on('people-reward', () => queueMicrotask(() => rewards(true)));   // after villagers.js has recorded it
  state.on('load', () => { state.g.integ = cleanInteg(state.g.integ); rewards(false); });
  if (modes) modes.caskExtra = () => (gotOf(state.g).includes('rosa') ? INTEG.reward.caskLitres : 0);
  if (home && typeof home.on === 'function') home.on('built', () => { syncDocks(); placeGate(); });

  let tick = 0;
  function update(dt) {
    if ((tick -= dt) > 0) return;
    tick = 0.5;
    syncDocks(); syncRects(); placeGate();
  }
  rewards(false); syncDocks(); syncRects(); placeGate();
  return { update, boatGround, pick, syncDocks, get rects() { return rects; }, get docks() { return [...added.keys()]; } };
}
