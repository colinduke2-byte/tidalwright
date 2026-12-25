// Tidewright: the parts the side quests of quests-more.js share (quests.js runs them). The rules are pure, so node tests walk every quest.
//   go      { at, r, on, slow?, secs?, night?, evening?, has?, take?, give?, say? }   be at a spot (island metres), slowly, for secs seconds
//   route   { pts, r, on, slow?, secs? } or { by, pts: { a, b } }   the spots in order (by: the way chosen in an earlier quest)
//   use     { at, r, label, days?, has?, take?, give? }             press E at a spot (days: not before that many game days later)
//   shot    { at, r, on, look, stars?, fish? }   a photograph from a spot, facing the point `look` (fish: with the small fish of the roots in it)       own { has }   have these things
//   cook    { sp, where, take? }  a dish made with this fish at such a place              pot { at, r } haul a pot set near a spot
//   reach / rescue { boat }       a named boat (rescues.js quest sites)                   crab / whale  a black land crab in a picture, a whale from shore
//   photo   { key, stars, n, apart }   n pictures at places apart metres from each other  skip  nothing to do on this branch
// has / take: { cargo: [[good, n]], pantry: { id: n }, mat: { id: n }, fish: species, store? }; give: the same without fish, and { pots, kit, cured }.
import { SEA, TIDE_SEA } from './sealevel.js';   // the tide that moves the sea
import { ISLANDS } from './atlas.js';
import { WHEN, SAY, QUEST_SITES, MORE } from './quests-more.js';
import { preserveItem, nowOf } from './cooking.js';
import { kgOf, GOOD } from './economy.js';
import { potMaxOf } from './home-perks.js';

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I])), lcFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
export const PART = { slow: 1.2, evening: [17.5, 22.5], whaleHours: [7, 18], whaleGap: 40, whaleOff: 40, whaleFace: -0.4, whaleGuest: 150, boatKeep: 600, shotCos: 0.6, shotNear: 2.5, boatReach: 120 };

/** Hours of play, by the calendar: a game day is 20 minutes. (Until v75 it was read from the coins earned from fish and jobs, which left somebody
 *  who trades, explores or salvages waiting twice as long for the same work.) */
export function playHours(g) { return Math.max(0, ((+(g && g.day) || 1) - 1) / 3); }
/** May this quest be offered now? done: { id: record }; env: { season, guest, has(id): is that quest in the game }. Quests without a WHEN entry (the first ten) always may. */
export function canOffer(id, g, done, env = {}) {
  const W = WHEN[id]; if (!W) return true;
  if (W.after && !done[W.after] && !(env.has && !env.has(W.after))) return false;
  if (playHours(g) < W.from) return false;
  switch (W.need) {
    case undefined: return true;
    case 'rains': case 'dry': return env.season === W.need;
    case 'light': return !!(g.light && g.light.lit);
    case 'host': return !env.guest;
    default: return !!(g.home && g.home.lv && g.home.lv[W.need] > 0);   // a building of the Key
  }
}

/** World metres of a point [x, z] of a step (island metres). */
export function spotXZ(Q, S, p = S && S.at) { const I = ISL[(S && S.island) || Q.island]; return I && p ? { x: I.x + p[0], z: I.z + p[1] } : null; }
/** The points of a route, by the way chosen in the quest it follows. */
export const routePts = (S, choiceOf) => (Array.isArray(S.pts) ? S.pts : S.pts[choiceOf(S.by) || 'a']);
const modeOk = (on, c) => (on === 'land' ? c.mode === 'walk' : on === 'boat' ? c.mode === 'helm' || c.mode === 'crew' : on === 'row' ? !!c.rowing : on === 'under' ? c.mode === 'dive' || !!c.under : on === 'water' ? c.mode !== 'walk' : true);
/** Is the player at p (of step S) as the step asks? */
export function atSpot(Q, S, c, p = S.at) {
  const w = spotXZ(Q, S, p); if (!w || !c.pos || !modeOk(S.on, c)) return false;
  return Math.hypot(c.pos.x - w.x, c.pos.z - w.z) <= S.r;
}
const steady = (S, c, rec) => {   // slowly, and long enough
  if (S.slow && (c.speed || 0) > PART.slow) { rec.w = 0; if (c.hint) c.hint(SAY.slow); return false; }
  if (!S.secs) return true;
  rec.w = (rec.w || 0) + (c.dt || 0); return rec.w >= S.secs;
};
const inEvening = (h) => h >= PART.evening[0] && h < PART.evening[1];

/** Is step S (one of the kinds above) done? undefined: not a kind of this file. ctx is quests.js' own, with has(), missing() and fits(). */
export function partDone(Q, S, c, ev, rec) {
  switch (S.k) {
    case 'skip': return true;
    case 'own': return !ev && c.has(S.has);
    case 'go': {
      if (ev) return false;
      if (!atSpot(Q, S, c)) { rec.w = 0; return false; }
      if ((S.evening && !inEvening(c.hour)) || !steady(S, c, rec)) return false;
      const why = c.missing(S.has) || c.missing(S.take) || c.fits(S.give); if (why) { if (c.hint) c.hint(why); return false; }
      return true;
    }
    case 'route': {
      if (ev) return false;
      const P = routePts(S, c.choiceOf), n = rec.n || 0; if (n >= P.length) return true;
      if (!atSpot(Q, S, c, P[n])) { rec.w = 0; return false; }
      if (!steady(S, c, rec)) return false;
      rec.n = n + 1; rec.w = 0; return rec.n >= P.length;
    }
    case 'use': return !!ev && ev.type === 'use' && ev.id === Q.id && useReady(S, c, rec) && !c.missing(S.has) && !c.missing(S.take) && !c.fits(S.give);
    case 'shot': {
      if (!ev || ev.type !== 'photo' || (ev.stars || 0) < (S.stars || 0) || !atSpot(Q, S, c)) return false;
      if (S.fish && c.fishShot && !(c.fishShot() > 0)) { if (c.hint) c.hint(S.text); return false; }   // (the small fish have to be in the picture)
      const w = spotXZ(Q, S, S.look), dx = w.x - c.pos.x, dz = w.z - c.pos.z, d = Math.hypot(dx, dz);
      return d < PART.shotNear || !c.look || (dx * c.look.x + dz * c.look.z) / d / (Math.hypot(c.look.x, c.look.z) || 1) > PART.shotCos;
    }
    case 'photo': {
      if (!S.apart) return undefined;
      if (!ev || ev.type !== 'photo' || ev.key !== S.key || (ev.stars || 0) < (S.stars || 1)) return false;
      const L = rec.pl || (rec.pl = []); if (L.some(([x, z]) => Math.hypot(x - c.pos.x, z - c.pos.z) < S.apart)) return false;
      L.push([Math.round(c.pos.x), Math.round(c.pos.z)]); rec.n = L.length; return rec.n >= S.n;
    }
    case 'cook': return !!ev && ev.type === 'cook' && (ev.used || []).includes(S.sp) && S.where.includes(ev.where) && !c.missing(S.take);
    case 'pot': { const w = spotXZ(Q, S); return !!ev && ev.type === 'pot' && Math.hypot(ev.x - w.x, ev.z - w.z) <= S.r; }
    case 'reach': return !ev && !!c.inc && c.inc.ref === S.boat && !!c.inc.near;
    case 'rescue': return !!ev && ev.type === 'rescue' && ev.ref === S.boat;
    case 'crab': if (!ev || ev.type !== 'photo') return false; if (c.crabShot && c.crabShot() > 0) return true; if (c.hint && atSpot(Q, S, c)) c.hint(S.text); return false;   // (a crab has to be in the picture)
    case 'whale': {
      if (!atSpot(Q, { ...S, on: 'land' }, c)) return false;
      if (S.photo) return !!ev && ev.type === 'photo' && ev.key === 'humpback';
      if (ev || !c.whale || rec.vd === c.day) return false;
      rec.vd = c.day; rec.n = (rec.n || 0) + 1; return rec.n >= (S.n || 1);
    }
    default: return undefined;
  }
}
export const useReady = (S, c, rec) => !S.days || c.day - (rec.sd ?? c.day) >= S.days;

/** What the quests ask of the rest of the game, and what they do to it. get(): window.__tw. */
export function createParts({ state, player = null, get, say, press, scene = null }) {
  const tw = () => get() || {};
  const bag = () => [...(state.g.bag || []), ...(state.g.hold || [])];
  const freshOne = (sp) => bag().find((f) => f.speciesId === sp && !f.pres && !f.loot);
  const mats = () => (state.g.home && state.g.home.mat) || {}, pantry = () => (state.g.cook && state.g.cook.pantry) || {};
  const near = () => { const b = tw().boat, p = player && player.position; return !b || !p || player.mode === 'helm' || player.mode === 'crew' || Math.hypot(b.position.x - p.x, b.position.z - p.z) < PART.boatReach; };
  /** What is missing of `need`, in words; '' when nothing is. */
  function missing(need) {
    if (!need) return '';
    for (const [g, n] of need.cargo || []) { const E = tw().economy, short = E ? n - E.cargoCount(g) : 0; if (!E || short > 0 || !near()) return g === 'sailcloth' ? SAY.cloth : short > 0 ? SAY.cargo(short, lcFirst(GOOD[g].name), ISL[GOOD[g].made].name) : ' '; }
    for (const [id, n] of Object.entries(need.pantry || {})) if ((pantry()[id] || 0) < n) return ' ';
    for (const [id, n] of Object.entries(need.mat || {})) if ((mats()[id] | 0) < n) return SAY[id](n);
    if (need.fish && !freshOne(need.fish)) return SAY.fish(FISH[need.fish] || need.fish);
    return '';
  }
  /** The quest's cargo you no longer have aboard (sold, or left with another boat), in words; '' while it is all there or not loaded yet. */
  function lost(Q, rec) {
    const at = (i) => { const S = Q.steps[i]; return S && S.k === 'branch' ? S[rec.c] : S; };
    for (let i = rec.s, given = null; i < Q.steps.length; i++) { const T = at(i); if (!T || !T.take || !T.take.cargo) continue;
      for (let k = 0; k < rec.s; k++) { const G = at(k); if (G && G.give && G.give.cargo) given = G; }
      return given ? missing({ cargo: T.take.cargo }).trim() : ''; }
    return '';
  }
  function fits(give) {
    if (!give) return '';
    if (give.cargo) { const E = tw().economy; if (!E) return ' '; const kg = give.cargo.reduce((a, [g, n]) => a + kgOf(g) * n, 0); if (E.freeKg() < kg) return SAY.room(Math.ceil(kg)); }
    if (give.cured && state.bagFull && state.bagFull()) return SAY.bag;
    return '';
  }
  function take(spec, rec) {
    if (!spec) return;
    for (const [g, n] of spec.cargo || []) tw().economy.takeCargo(g, n);
    for (const [id, n] of Object.entries(spec.pantry || {})) pantry()[id] = Math.max(0, (pantry()[id] || 0) - n);
    for (const [id, n] of Object.entries(spec.mat || {})) addMat(id, -n);
    if (spec.fish) { const f = freshOne(spec.fish); if (f) { if (spec.store) rec.it = { ...f }; state.removeFish([f.id]); } }
  }
  function addMat(id, n) { const H = tw().home; if (H && H.addMaterial) H.addMaterial(id, n); else { const m = mats(); m[id] = Math.max(0, (m[id] | 0) + n); } }
  function give(spec, rec = {}) {
    if (!spec) return;
    for (const [g, n] of spec.cargo || []) tw().economy.addCargo(g, n, { at: '', cost: 0 });
    for (const [id, n] of Object.entries(spec.pantry || {})) { const c = tw().cooking; if (c && c.addIngredient) c.addIngredient(id, n); else if (state.g.cook && state.g.cook.pantry) pantry()[id] = (pantry()[id] || 0) + n; }
    for (const [id, n] of Object.entries(spec.mat || {})) addMat(id, n);
    const A = state.g.activities, full = !!spec.pots && (!A || (A.potsOwned | 0) >= potMaxOf(state.g)), kit = spec.kit || (full ? 'rope' : null);   // (no room for one more pot: a coil of rope instead)
    if (spec.pots && !full) A.potsOwned = (A.potsOwned | 0) + spec.pots;
    if (kit) { const K = state.g.dmg && state.g.dmg.kits; if (K) K[kit] = (K[kit] | 0) + 1; }
    if (spec.cured && rec.it) { const it = { ...rec.it }; preserveItem(it, spec.cured, nowOf(state.g), 'home'); if (state.giveItem) state.giveItem(it); delete rec.it; }
  }
  const depth = () => { const W = tw().world, b = tw().boat; if (!W || !W.groundAt || !b) return null; const T = tw().isle && tw().isle.tides, h = TIDE_SEA.on ? SEA.y : T && typeof T.height === 'function' ? T.height() : 0; return Math.max(0, h - W.groundAt(b.position.x, b.position.z)); };
  /** What a finished step does. */
  function effects(Q, rec, S) {
    take(S.take, rec); give(S.give, rec);
    if (S.say === 'depth') { const d = depth(); if (d != null) say(Q.title, SAY.depth(d.toFixed(1)), 5); }
    else if (S.say && SAY[S.say]) say(Q.title, SAY[S.say], 4);
  }

  // ---- what stands in the world for a step: the E there, the boat in trouble, the whales and crabs, the props ----
  const its = new Map();   // quest id -> { key, off }
  function dropE(id) { const o = its.get(id); if (o) { o.off(); its.delete(id); } }
  function setE(Q, rec, S, ctx) {
    const key = Q.id + rec.s + rec.c, old = its.get(Q.id);
    if (!S || S.k !== 'use') { dropE(Q.id); return; }
    if (old && old.key === key) return; dropE(Q.id);
    if (!state.addInteractable) return;
    const w = spotXZ(Q, S);
    its.set(Q.id, { key, off: state.addInteractable({ id: 'quest-' + Q.id, x: w.x, z: w.z, r: S.r, label: S.label, enabled: () => useReady(S, ctx(), rec),
      use: () => { const why = missing(S.has) || missing(S.take) || fits(S.give); if (why) say(Q.title, why.trim() ? why : S.text, 5); else press(Q.id); } }) || (() => {}) });
  }
  /** The lines Q's crabs cross on, in world metres (seasons.js draws them there while the quest is under way). */
  const crabLines = (Q) => Q.crabs.map(([a, b, c, d]) => { const p = spotXZ(Q, null, [a, b]), q = spotXZ(Q, null, [c, d]); return [p.x, p.z, q.x, q.z]; });
  const isGuest = () => { const n = tw().net; return !!(n && n.mode === 'guest'); };
  const rescuesOf = () => { const p = tw().people; return (p && p.rescues) || null; };
  /** One boat is out at a time. With two such quests under way it is the one you are helping, else the one nearer to you. */
  function boats(list, pos = null) {   // list: [[Q, rec, S]]
    const R = rescuesOf(); if (!R || !R.questBoat || isGuest()) return;
    const W = []; for (const [Q, rec, S] of list) if (Q.boat && S) { if (S.k === 'rescue') W.push(S.boat); else if (S.k === 'reach' || (S.k === 'choose' && !rec.c)) W.push(Q.boat); }
    let want = W[0] || null;
    if (W.length > 1 && pos) {
      const I = R.incident, cur = I && W.find((ref) => ref.slice(0, 3) === String(I.ref).slice(0, 3)), far = (p) => Math.hypot(p.x - pos.x, p.z - pos.z);
      if (cur && (I.towing || I.step > 0 || I.taken > 0 || far(I) < PART.boatKeep)) want = cur;
      else want = W.reduce((a, b) => (far(QUEST_SITES[b].at) < far(QUEST_SITES[a].at) ? b : a));
    }
    R.questBoat(want);
  }
  let whaleT = 0, hears = null;
  const whaleTime = (h) => h >= PART.whaleHours[0] && h < PART.whaleHours[1];
  function passWhale(w) { const a = PART.whaleFace; whaleT = PART.whaleGap; tw().encounters.pass('whale', w.x + Math.sin(a) * PART.whaleOff, w.z + Math.cos(a) * PART.whaleOff, a + Math.PI / 2); }
  function whales(list, ctx, dt) {
    const E = tw().encounters; if (!E || !E.pass) return; whaleT -= dt; whaleHour = ctx.hour;
    const net = tw().net; if (net && net.onRequest && hears !== net) { hears = net; net.onRequest(guestWhale); }
    for (const [Q, , S] of list) if (S && S.k === 'whale' && atSpot(Q, { ...S, on: 'land' }, ctx) && whaleTime(ctx.hour) && whaleT <= 0) {
      // a guest near the host is shown the host's whales, so the host is asked for them; far from the host they are the guest's own
      if (isGuest() && !(E.mayStart && E.mayStart())) { whaleT = PART.whaleGap; if (net.request) net.request('qwh', {}); }
      else passWhale(spotXZ(Q, S));
    }
  }
  let whaleHour = 12;
  /** Host: a friend who stands at the whale quest's place asks for them. */
  function guestWhale(peer, req) {
    const n = tw().net, E = tw().encounters; if (!req || req.k !== 'qwh' || !n || n.mode !== 'host' || !E || !E.pass || whaleT > 0 || !whaleTime(whaleHour)) return;
    const Q = MORE.find((q) => q.whales), S = Q && Q.steps.map((s) => s.a || s).find((s) => s.k === 'whale'), w = S && spotXZ(Q, S), p = (n.peers ? n.peers() : []).find((o) => o.peer === peer), pl = p && p.p && p.p.pl;
    if (w && pl && Math.hypot(+pl.x - w.x, +pl.z - w.z) <= PART.whaleGuest) passWhale(w);
  }
  let props = null, propsAsked = false;
  function drawProps(all, dt) {
    if (!scene) return;
    if (!propsAsked) { if (!all.length) return; propsAsked = true; import('./quest-props.js').then((m) => { props = m.createQuestProps({ scene, get }); }).catch((e) => console.error('quest-props.js: ' + e.message)); }
    if (props) props.sync(all, dt);
  }
  /** The props of one quest that stand now: rec while it is under way, d once it is done. */
  const propsOf = (Q, rec, d) => (Q.props || []).filter((p) => { const c = rec ? rec.c : d.c; if (p.c && p.c !== c) return false; return rec ? rec.s >= p.from && (p.to == null || rec.s < p.to) : !!p.keep; })
    .map((p, i) => { const w = spotXZ(Q, p); return { key: `${Q.id}-${p.k}-${p.at[0]}`, k: p.k, x: w.x, z: w.z, ry: p.ry || 0, i }; });
  /** Where a step's mark stands on the chart: world metres, or null. */
  function markOf(Q, rec, S, choiceOf) {
    if (!S) return null;
    if (S.k === 'route') { const P = routePts(S, choiceOf); return spotXZ(Q, S, P[Math.min(rec.n || 0, P.length - 1)]); }
    if (S.k === 'reach' || S.k === 'rescue') { const at = QUEST_SITES[S.boat].at, R = rescuesOf(), inc = R && R.incident; return inc && inc.ref === S.boat ? { x: inc.x, z: inc.z } : { x: at.x, z: at.z }; }
    return S.at ? spotXZ(Q, S) : null;
  }
  return { missing, lost, fits, give, effects, setE, dropE, boats, whales, drawProps, propsOf, markOf, crabLines, isGuest, rescuesOf,
    clear() { for (const id of [...its.keys()]) dropE(id); }, get props() { return props; } };
}
const FISH = { stripedmullet: 'striped mullet', lionfish: 'red lionfish', whitegrunt: 'white grunt', peacockflounder: 'peacock flounder' };
