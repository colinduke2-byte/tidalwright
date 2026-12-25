// A small game for the side quests in node: the real state, trade goods and rescues, plain objects for the rest. rig({ mode, hour }) -> R;
// walk(R, Q, choice, { each }) plays one quest from its offer to its reward as a player would (each step's own event, through the game's events).
import * as THREE from 'three';
import { createGameState } from '../../state.js';
import { createEconomy } from '../../economy.js';
import { cleanSave } from '../../damage-rules.js';
import { createRescues, SITES } from '../../rescues.js';
import { createQuests, stepOf } from '../../quests.js';
import { spotXZ, routePts } from '../../quest-parts.js';
import { MORE, QUEST_SITES } from '../../quests-more.js';
import { ISLANDS } from '../../atlas.js';
import { emptyYard } from '../../shipyard.js';
const freshActivities = () => ({ v: 1, pots: [], potsOwned: 2, potSeq: 1, stats: {}, pocket: {} });

const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
export const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
export const ALL = MORE;

export function rig({ mode = 'solo', hour = 12, list = MORE, g = null, ready = true } = {}) {
  const state = createGameState(); state.newGame(); const G = state.g;
  G.yard = emptyYard(); G.dmg = cleanSave(null); G.home = { claimed: true, lv: {}, mat: {} }; G.cook = { pantry: {}, dishes: [], known: [], goods: {} }; G.activities = freshActivities(); G.people = {};
  G.upgrades = { ...(G.upgrades || {}), hold: 2 };
  if (ready) { G.day = 190; G.stats.earned = 200000; G.light = { lit: 5 }; Object.assign(G.home.lv, { house: 1, aquarium: 1, smokehouse: 1 }); }
  if (g) state.g = g;
  const R = { state, hour, said: [], toasts: [], guestSaves: 0 };
  state.g.time = hour / 24 * 1200; state.save = () => {};
  R.setHour = (h) => { state.g.time = h / 24 * 1200; };
  R.boat = { position: new THREE.Vector3(9000, 0, 9000), heading: 0, speed: 0, hullBow: 3.5 };
  R.player = { position: new THREE.Vector3(9000, 1, 9000), mode: 'helm', depth: 0, facing: 0, prompt: '', say: (t) => R.said.push(t) };
  R.rowing = { out: false }; R.camera = new THREE.PerspectiveCamera();
  R.net = { mode, onRequest() {} };
  R.world = { reef: { x: 60, z: -84, rx: 58, rz: 44 }, groundAt: () => -6, mapPlaces: [] };
  R.season = 'rains'; R.crab = false; R.smallFish = 0; R.whale = null; R.passed = [];
  R.economy = createEconomy({ state });
  const scene = new THREE.Scene();
  R.rescues = createRescues({ scene, world: R.world, state, player: R.player, boat: R.boat, net: R.net, journal: { toast: (h) => R.toasts.push(h) }, getTides: () => ({ phase: () => R.tide ?? 0.2 }) });
  R.tw = { boat: R.boat, camera: R.camera, rowing: R.rowing, net: R.net, world: R.world, economy: R.economy, people: { rescues: R.rescues }, isle: { tides: { height: () => 0.3 } },
    cooking: { addIngredient: (id, n) => { state.g.cook.pantry[id] = (state.g.cook.pantry[id] || 0) + n; return true; } },
    home: { addMaterial: (id, n) => { const m = state.g.home.mat; m[id] = Math.max(0, (m[id] | 0) + n); } },
    mangroves: { fishSeen: () => R.smallFish },
    seasons: { now: () => ({ season: R.season }), crabsSeen: () => (R.crab && state.questCrabs ? 1 : 0) },
    encounters: { get: (k) => (k === 'whale' ? R.whale : null), pass: (k, x, z, h) => { R.passed.push([k, x, z, h]); R.whale = { witnessed: false }; return true; } } };
  let gen = 0; const on0 = state.on.bind(state);   // the quests made before a reload hear nothing more
  R.make = () => { const my = ++gen; state.on = (type, fn) => on0(type, (...a) => { if (gen === my) fn(...a); }); R.quests = createQuests({ state, player: R.player, list: R.list, get: () => R.tw }); state.on = on0; };
  R.list = list; R.make(); R.t = 0;
  R.tick = (n = 1) => { for (let i = 0; i < n; i++) { R.t += 0.25; R.camera.updateMatrixWorld(true); R.quests.update(0.25); R.rescues.update(0.25, R.t); } };
  R.at = (x, z, on, speed = 0) => {
    R.rowing.out = on === 'row'; R.player.mode = on === 'land' ? 'walk' : on === 'under' ? 'dive' : 'helm'; R.player.depth = on === 'under' ? 4 : 0; R.player.position.set(x, on === 'under' ? -4 : 1, z);
    if (R.player.mode === 'helm') { R.boat.position.set(x, 0, z); R.boat.speed = speed; }
  };
  R.look = (x, z) => { const p = R.player.position; R.camera.position.set(p.x, 1, p.z); R.camera.lookAt(x + (x === p.x && z === p.z ? 1 : 0), 1, z); R.camera.updateMatrixWorld(true); };
  /** Press E as player.js does: the nearest interactable, or what rescues.js put on the prompt. */
  R.press = () => { const p = R.player.position, it = R.player.mode === 'walk' || R.player.mode === 'swim' ? state.nearestInteractable(p.x, p.z) : null; R.player.prompt = it ? it.label : ''; R.player.onNear && R.player.onNear();
    if (R.player.onInteract && R.player.onInteract(R.t)) return true; if (it) { it.use(); return true; } return false; };
  /** The save written out and read back, with new modules (as when the page is loaded again). */
  R.reload = () => { const old = R.quests; old.parts.clear(); state.g = JSON.parse(JSON.stringify(state.g)); state.g.savedAt = 0; R.make(); state.emit('load'); R.tick(); };
  return R;
}

let fishId = 1e6;
export const fish = (sp, name = sp) => ({ id: ++fishId, speciesId: sp, name, length: 0.3, weight: 0.8, method: 'spear', caughtDay: 0, caughtTime: 0 });
const grant = (R, need) => { if (!need) return; const g = R.state.g;
  for (const [good, n] of need.cargo || []) if (R.economy.cargoCount(good) < n) R.economy.addCargo(good, n);
  for (const [id, n] of Object.entries(need.pantry || {})) g.cook.pantry[id] = Math.max(g.cook.pantry[id] || 0, n);
  for (const [id, n] of Object.entries(need.mat || {})) g.home.mat[id] = Math.max(g.home.mat[id] | 0, n);
  if (need.fish && !g.bag.some((f) => f.speciesId === need.fish && !f.pres)) g.bag.push({ ...fish(need.fish), caughtDay: g.day }); };

/** Do step S of quest Q as a player would. Returns false when the driver cannot. */
export function doStep(R, Q, S, rec, c) {
  const st = R.state, on = S.on || 'land', w = S.at && spotXZ(Q, S);
  if (S.night) R.setHour(22); else if (S.evening || S.k === 'crab') R.setHour(19); else R.setHour(12);
  if (S.k === 'choose') { R.tick(2); return R.quests.choose(Q.id, c); }
  if (S.k === 'go') { grant(R, S.has); if (S.take) grant(R, S.take); R.at(w.x, w.z, on === 'water' ? 'boat' : on); R.tick(2 + Math.ceil((S.secs || 0) * 4)); return true; }
  if (S.k === 'route') { for (const p of routePts(S, (id) => (R.quests.data().d[id] || {}).c)) { const v = spotXZ(Q, S, p); R.at(v.x, v.z, on, S.slow ? 0 : 3); R.tick(2 + Math.ceil((S.secs || 0) * 4)); } return true; }
  if (S.k === 'use') { if (S.take && S.take.cargo) { const b = R.boat.position; b.set(w.x + 40, 0, w.z); } grant(R, S.has); grant(R, S.take); if (S.days) st.g.day += S.days; R.at(w.x, w.z, 'land'); R.tick(2); return R.press(); }
  if (S.k === 'own') { grant(R, S.has); if (S.has.cargo) R.at(R.player.position.x, R.player.position.z, 'boat'); R.tick(2); return true; }
  if (S.k === 'shot') { if (on !== 'any') R.at(w.x, w.z, on === 'water' ? 'boat' : on); const l = spotXZ(Q, S, S.look); R.look(l.x, l.z); R.tick(1);
    if (S.fish) { const s0 = rec.s; st.emit('photo', { key: 'scene:sea', stars: 5 }); if (rec.s !== s0) return false; R.smallFish = 3; }   // no small fish in it: it does not count
    st.emit('photo', { key: 'scene:sea', stars: 2 }); R.smallFish = 0; return true; }
  if (S.k === 'photo') { for (let i = 0; i < (S.n || 1); i++) { R.player.position.x += 60; R.tick(1); st.emit('photo', { key: S.key, stars: S.stars || 2 }); } return true; }
  if (S.k === 'catch') { const f = { ...fish(S.sp), method: S.method || 'rod', caughtDay: st.g.day }; st.g.bag.push(f); st.emit('catch', f, 'bag'); return true; }
  if (S.k === 'cook') { grant(R, S.take); const r = { grill: 'muttonlime', campfire: 'campparrot', stove: 'fishbroth' }[S.where[0]]; st.emit('cooked-from', { r, q: 1 }, [fish(S.sp)], {}); return true; }
  if (S.k === 'pot') { st.emit('pot-hauled', { x: w.x + 10, z: w.z }, []); return true; }
  if (S.k === 'reach') { const q = SITES[S.boat].at; R.at(q.x + 9, q.z, 'boat'); R.tick(6); return true; }
  if (S.k === 'rescue') {
    R.tick(3); const inc = R.rescues.incident; if (!inc) return false;
    R.at(inc.x + 9, inc.z, 'boat'); R.tick(2); if (!R.press()) return false;
    if (inc.towing) { const to0 = QUEST_SITES[S.boat].to, to = to0.by ? to0[(R.quests.data().d[to0.by] || {}).c] || to0.b : to0, end = to.harbour ? { x: -1500, z: -3060 } : to; for (let i = 0; i < 4000 && R.rescues.incident; i++) { const dx = end.x - R.boat.position.x, dz = end.z - R.boat.position.z, d = Math.hypot(dx, dz) || 1; R.boat.heading = Math.atan2(dx, dz); const v = Math.min(0.7, d); R.boat.position.x += dx / d * v; R.boat.position.z += dz / d * v; R.player.position.copy(R.boat.position); R.tick(1); } }
    return true;
  }
  if (S.k === 'crab') { const s0 = rec.s; R.tick(2); st.emit('photo', { key: 'scene:isle-volcano@dusk', stars: 5 }); if (rec.s !== s0) return false;   // a picture beside them with no crab in it
    R.crab = true; R.tick(1); st.emit('photo', { key: 'scene:isle-volcano@dusk', stars: 2 }); R.crab = false; return true; }
  if (S.k === 'whale') { for (let i = 0; i < (S.n || 1); i++) { R.at(w.x, w.z, 'land'); R.tick(2 + 4 * 41 * (i ? 1 : 0)); if (!R.whale) return false; R.whale.witnessed = true; if (S.photo) st.emit('photo', { key: 'humpback', stars: 2 }); else R.tick(2); R.whale = null; if (i + 1 < (S.n || 1)) st.g.day++; } return true; }
  return false;
}

/** From the offer to the reward. Returns { ok, why, steps }. */
export function walk(R, Q, c, { each = null } = {}) {
  const I = ISL[Q.island], D = () => R.quests.data();
  R.setHour(12); R.at(I.x, I.z, 'land'); R.tick(1);
  const t = R.quests.take(Q.id); if (!t.ok) return { ok: false, why: 'not taken: ' + t.reason };
  let n = 0;
  for (let guard = 0; guard < 14 && D().a[Q.id]; guard++) {
    const rec = D().a[Q.id], S = Q.steps[rec.s] && Q.steps[rec.s].k === 'choose' ? Q.steps[rec.s] : stepOf(Q, rec), was = rec.s;
    if (!S) { const E = ISL[Q.end || Q.island]; R.at(E.x, E.z, 'land'); R.tick(2); if (D().a[Q.id]) return { ok: false, why: 'the last step does not end it' }; break; }
    if (each) each(R, Q, S, D().a[Q.id]);
    if (!doStep(R, Q, S, D().a[Q.id], c)) return { ok: false, why: `step ${was} (${S.k}) could not be done; ${R.said.slice(-2).join(' / ')}` };
    R.tick(1); n++;
    const now = D().a[Q.id]; if (now && now.s === was) return { ok: false, why: `step ${was} (${S.k}) did not end; ${R.quests.lines.slice(-2).join(' / ')}` };
  }
  return { ok: !!D().d[Q.id] && D().d[Q.id].c === c, why: 'not finished', steps: n };
}
