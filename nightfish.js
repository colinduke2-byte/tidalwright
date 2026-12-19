// Tidewright night fishing (Phase 7, agent nights): a lamp hung over the side after dark. The light draws squid and bait fish,
// and after them the fish that hunt them. It is the dip net's oil lamp (nets.js), not a second one: owning the dip net means
// owning the oil lamp, and a better lamp bought at Elowen's chandlery also lights the dip net's pool (nets.js LAMP).
//
//   const nf = createNightFish({ scene, state, player, boat, ocean, world, weather, beam })
//   nf.update(dt, t)            once per frame after player.update
//   nf.hung                      true while a lamp hangs over the water
//   nf.level                     { bait 0..1, pred 0..1, t (seconds of draw) } of the hung lamp
//   nf.lamp                      the best lamp you own ('oil' | 'storm' | 'reflector') or null
//   nf.hang() / nf.takeIn(why)  (E does both: aboard at anchor, or on foot at the edge of a dock or rock)
//   nf.shopHtml() / shopAct(a, d) / buy(id)   the lamps on Elowen's shelf (town.js hook)
//   nf.data()                    the saved record (state.g.nightfish)
// Wiring: fishing.js BITE_HOOKS (weight and speed, chained at the bottom like cooking.js), nets.js LAMP (the dip net's pool and
// gather time follow the lamp you own), player.onInteract / onNear (E), town.js (the chandlery shelf), index.html (create, update).
// How it plays:
//   1. At night, at anchor (or on a dock), E hangs the lamp over the side. Its pool of light shows on the water.
//   2. Bait gathers in the light over a minute or so (slower under a bright moon), then the predators come: swirls at the edge of the
//      light. Cast near the light: bites come sooner, and the fish that hunt squid and bait fish bite far more often.
//   3. The oil lamp blows out in a strong wind or rain; the storm lantern and the reflector lamp stay lit. A bigger lamp lights a wider
//      pool and draws faster, for the rod and for the dip net alike.
// Nothing allocates per frame: one instanced mesh for the bait, one for the swirls, reused vectors.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { moonAt } from './tides.js';
import { chandRow } from './chandlery-ui.js';   // the chandlery's one table row (Buy button, price, what is missing)

// =============================================================================================
// Every number in one table (the economy agent tunes these)
// =============================================================================================
export const NIGHT = {
  hours: [19.5, 5],           // game hours the lamp draws (the dip net's own night, tackle.js)
  lamps: {
    oil: { name: 'Oil lamp', price: 0, r: 3.2, draw: 1, wind: 9, rain: false,
      text: 'The dip net\'s oil lamp. It hangs over the side on a short arm and lights a small pool. A strong wind or rain puts it out.' },
    storm: { name: 'Storm lantern', price: 260, r: 4.3, draw: 1.35, wind: 17, rain: true,
      text: 'A glass chimney inside a wire guard. It stays lit in a blow and in the rain, and its pool is wider than the oil lamp\'s.' },
    reflector: { name: 'Reflector lamp', price: 650, r: 5.8, draw: 1.8, wind: 17, rain: true,
      text: 'A big lamp with a polished copper reflector that throws the light down into the water. The bait gathers fastest under it.' },
  },
  order: ['oil', 'storm', 'reflector'],
  gather: { bait: 50, pred: 60, full: 150 },   // seconds of draw: bait half in by bait/2 and all in by bait; predators from pred, at their best by full
  moonDim: 0.45,              // a full moon takes this share off the draw (the light shows less against a bright sea)
  reach: 2.6,                 // a cast within reach x the pool's radius of the lamp counts as fishing the light (falls off to the edge)
  wait: 0.5,                  // the mean wait for a bite at full draw, right under the light, is multiplied by this
  predK: 3,                   // a predator's bite weight at full draw is multiplied by 1 + predK
  baitK: 2,                   // a squid's bite weight with the bait all in is multiplied by 1 + baitK
  swirlEvery: 7,              // mean seconds between predator swirls at full draw
  maxBoat: 0.9,               // m/s: faster than this and you take the lamp in
  footReach: 40,              // m: walk further than this from a lamp you hung on a dock and you take it in
  arm: 0.75,                  // m: how far beyond the rail the lamp hangs
  baitN: 36,                  // bait fish and squid drawn in the light at most
  // the fish that come to a lamp after the squid and bait fish: night hunters of the open water, the reef edge and the wrecks
  predators: ['swordfish', 'escolar', 'cutlassfish', 'humboldt', 'snapper', 'yellowtail', 'muttonsnapper', 'amberjack', 'almaco', 'barracuda',
    'tarpon', 'blackfin', 'bigeye', 'mahi', 'atlbigeye'],
  bait: ['reefsquid'],        // on the rod: the squid themselves (a squid jig or bait)
};

// =============================================================================================
// Pure rules (node-tested: tests/nights/rules.mjs)
// =============================================================================================
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
export const isNightHour = (h, [a, b] = NIGHT.hours) => (h == null ? false : a > b ? h >= a || h < b : h >= a && h < b);
/** The lit share of the moon (0 new .. 1 full) from tides.js's moon phase (0 new, 0.5 full). */
export const moonLit = (phase) => (1 - Math.cos(2 * Math.PI * phase)) / 2;
/** How fast a lamp draws (seconds of draw per second) under a moon this bright. */
export function drawRate(id, lit = 0) { const L = NIGHT.lamps[id]; return L ? L.draw * (1 - NIGHT.moonDim * clamp(lit, 0, 1)) : 0; }
/** How much bait is in the light after s seconds of draw (0..1). */
export const baitLevel = (s) => smooth(0, NIGHT.gather.bait, s);
/** How many predators are working the light after s seconds of draw (0..1): none before the bait is well in. */
export const predLevel = (s) => smooth(NIGHT.gather.pred, NIGHT.gather.full, s) * (baitLevel(s) > 0.5 ? 1 : 0);
/** Why a lamp will not stay lit in this weather ('' if it will). wind m/s, rain 0..1. */
export function lampOut(id, wind = 0, rain = 0) {
  const L = NIGHT.lamps[id]; if (!L) return 'You have no lamp.';
  if (wind > L.wind) return id === 'oil' ? 'The wind blew the oil lamp out' : 'Even this lamp will not stay lit in such a wind';
  if (!L.rain && rain > 0.5) return 'The rain put the oil lamp out';
  return '';
}
/** How strongly a point d metres from the lamp is in its light (1 under it, 0 at reach x the pool radius). */
export const lightAt = (d, r) => clamp(1 - d / (r * NIGHT.reach), 0, 1);
const PRED = new Set(NIGHT.predators), BAIT = new Set(NIGHT.bait);
/** The bite weight multiplier for a species at light share f with the lamp's bait and predator levels. */
export function biteMul(id, f, bait, pred) {
  if (!(f > 0)) return 1;
  if (PRED.has(id)) return 1 + NIGHT.predK * pred * f;
  if (BAIT.has(id)) return 1 + NIGHT.baitK * bait * f;
  return 1;
}
/** The mean-wait multiplier at light share f. */
export const waitMul = (f, bait, pred) => 1 - (1 - NIGHT.wait) * Math.max(pred, bait * 0.4) * clamp(f, 0, 1);
/** The best lamp in a list of owned ids, or null. */
export function bestLamp(owned) { let b = null; for (const id of NIGHT.order) if (owned.includes(id)) b = id; return b; }
/** A valid state.g.nightfish (an old save has none). Changes and returns g.nightfish. */
export function nightData(g) {
  let D = g.nightfish; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.nightfish = {};
  if (!Array.isArray(D.owned)) D.owned = [];
  D.owned = D.owned.filter((id) => NIGHT.lamps[id]);
  for (const k of ['nights', 'swirls', 'caught']) if (!Number.isFinite(D[k])) D[k] = 0;
  if (!Number.isFinite(D.lastNight)) D.lastNight = -1;
  return D;
}

// =============================================================================================
// The game side
// =============================================================================================
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function createNightFish({ scene, state, player, boat = null, ocean = null, world = null, weather = null, beam = () => 2.4 } = {}) {
  let Dc = null;
  const D = () => { if (!Dc || state.g.nightfish !== Dc) Dc = nightData(state.g); return Dc; };
  const hour = () => (state.hour ? state.hour() : 12);
  const dbg = { night: false, moon: null, wind: null, rain: null };
  const night = () => dbg.night || isNightHour(hour());
  const ownsDip = () => { const t = state.g.tackle; return !!(t && t.gear && t.gear['dip-net']); };
  const owned = () => { const o = D().owned.slice(); if (ownsDip() && !o.includes('oil')) o.unshift('oil'); return o; };
  const lampId = () => bestLamp(owned());
  const say = (s, sub) => { const txt = sub ? `${s}. ${sub}` : s; if (player && player.say) player.say(txt, player._t); else state.emit('message', txt); };

  // ---- meshes: the lantern on its arm, the pool of light, the bait in it and the predators' swirls
  const root = new THREE.Group(); root.name = 'nightfish'; root.visible = false; scene.add(root);
  const metal = makeToonMaterial({ color: '#3a3f44', key: 'nf-metal' }), brass = makeToonMaterial({ color: '#b08a3e', key: 'nf-brass' });
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  const lantern = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 8), glow);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.1, 8).translate(0, 0.15, 0), metal);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 8).translate(0, -0.12, 0), brass);
  const refl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.12, 0.14, 12, 1, true).translate(0, 0.19, 0), brass);   // the reflector lamp's dish
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 5).rotateZ(Math.PI / 2), makeToonMaterial({ color: '#7a5a3a', key: 'nf-wood' }));
  lantern.add(glass, cap, base, refl); root.add(lantern, arm);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }));
  root.add(pool);
  const baitGeo = new THREE.ConeGeometry(0.025, 0.14, 4).rotateX(Math.PI / 2);
  const baitMesh = new THREE.InstancedMesh(baitGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false }), NIGHT.baitN);
  baitMesh.frustumCulled = false; baitMesh.count = 0; root.add(baitMesh);
  { const c = new THREE.Color(); for (let i = 0; i < NIGHT.baitN; i++) baitMesh.setColorAt(i, c.set(i % 4 === 0 ? '#e8bfa4' : '#cfe3ea')); }   // one in four a squid
  const SW_N = 3, swGeo = new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2);
  const swMesh = new THREE.InstancedMesh(swGeo, new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.55, depthWrite: false }), SW_N);
  swMesh.frustumCulled = false; swMesh.count = SW_N; root.add(swMesh);
  const sw = Array.from({ length: SW_N }, () => ({ x: 0, z: 0, t: 9, s: 1 }));
  const bait = Array.from({ length: NIGHT.baitN }, (_, i) => ({ a: Math.random() * 6.283, r: 0.3 + Math.random(), w: 0.6 + Math.random() * 0.9, y: 0.1 + Math.random() * 0.5, ph: i * 1.7, scat: 0 }));
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

  // ---- the hung lamp
  const L = { on: false, boat: false, id: 'oil', x: 0, z: 0, px: 0, pz: 0, ax: 0, az: 0, s: 0, bait: 0, pred: 0, swT: 0, told: 0, side: 1 };
  const NETS = { hook: null };   // nets.js LAMP: the dip net's pool follows the lamp you own
  import('./nets.js').then((m) => { if (m.LAMP) { NETS.hook = m.LAMP; syncNets(); } }).catch(() => {});
  function syncNets() { const H = NETS.hook, id = lampId(); if (!H) return; const T = id ? NIGHT.lamps[id] : NIGHT.lamps.oil; H.r = T.r; H.draw = T.draw; }
  const weatherNow = () => {
    const S = weather && weather.state;
    return { wind: dbg.wind ?? (S && S.wind ? S.wind.speed : 0), rain: dbg.rain ?? (S ? S.rain || 0 : 0) };
  };
  const moonNow = () => { if (dbg.moon != null) return dbg.moon; const T = (state.g.day - 1) * 24 + hour(); try { return moonLit(moonAt(T)); } catch (e) { return 0.5; } };
  function placeOnBoat() {
    const h = boat.heading, px = Math.cos(h) * L.side, pz = -Math.sin(h) * L.side, off = beam() / 2 + NIGHT.arm;
    L.ax = boat.position.x + px * (off - NIGHT.arm - 0.1); L.az = boat.position.z + pz * (off - NIGHT.arm - 0.1);   // the arm's foot on the rail
    L.x = boat.position.x + px * off; L.z = boat.position.z + pz * off;
    L.px = L.x + px * 0.6; L.pz = L.z + pz * 0.6;
  }
  function hang() {
    const id = lampId(); if (!id) { say('You have no lamp', 'The dip net from the market comes with an oil lamp. Elowen at Gullhaven sells better ones.'); return false; }
    if (!night()) { say('The lamp draws nothing by day', 'Hang it over the side after dark.'); return false; }
    const W = weatherNow(), why = lampOut(id, W.wind, W.rain); if (why) { say(why, 'Wait for the weather to ease.'); return false; }
    L.id = id; L.s = 0; L.bait = 0; L.pred = 0; L.swT = 2; L.told = 0;
    const m = player.mode;
    if (m === 'helm' || m === 'crew') { L.boat = true; L.side = 1; placeOnBoat(); }
    else {
      L.boat = false; const a = player.facing, p = player.position;
      L.ax = p.x + Math.sin(a) * 0.6; L.az = p.z + Math.cos(a) * 0.6; L.x = p.x + Math.sin(a) * 1.4; L.z = p.z + Math.cos(a) * 1.4; L.px = p.x + Math.sin(a) * 2; L.pz = p.z + Math.cos(a) * 2;
    }
    L.on = true; root.visible = true; syncNets();
    const d = D(), day = state.g.day | 0; if (d.lastNight !== day) { d.lastNight = day; d.nights++; }
    say(`${NIGHT.lamps[id].name} hung over the ${L.boat ? 'side' : 'water'}`, 'Give the light a minute or two. Squid and bait fish come first, then the fish that hunt them.');
    return true;
  }
  function takeIn(why = '', sub = '') {
    if (!L.on) return;
    L.on = false; root.visible = false; baitMesh.count = 0;
    if (why) say(why, sub);
  }
  // E: hang the lamp, or take it in
  function canHang() {
    if (L.on || !lampId() || player.indoors) return false;
    const m = player.mode;
    if (m === 'helm' || m === 'crew') return !!boat && night() && (boat.anchorState === 'set' || (player.tool === 'rod' && Math.abs(boat.speed || 0) < 0.3));
    if (m !== 'walk' || !night() || !world) return false;
    const p = player.position, a = player.facing;
    if (!(p.y > 0.2)) return false;   // on a dock or a rock, not wading
    const x = p.x + Math.sin(a) * 2, z = p.z + Math.cos(a) * 2;
    return world.groundAt(x, z) < -1.4;   // deep water just ahead: the edge of a dock or a rock
  }
  const nearLamp = () => L.on && Math.hypot(player.position.x - L.x, player.position.z - L.z) < (L.boat ? 6 : 4);
  let claimed = '';
  function near() {
    claimed = '';
    const P = player.prompt;
    if (nearLamp() && (player.mode === 'helm' || player.mode === 'crew' || player.mode === 'walk') && (!P || /jump overboard|step ashore/.test(P))) { player.prompt = 'E take the lamp in'; claimed = 'in'; }
    else if ((!P || /jump overboard/.test(P) || (P === 'E set a pot over the side' && player.tool === 'rod')) && canHang()) { player.prompt = player.mode === 'walk' ? 'E hang the lamp over the water' : 'E hang the lamp over the side'; claimed = 'hang'; }   // rod in hand: the lamp before a pot
  }
  function interact() {
    if (claimed === 'in') { takeIn('Lamp taken in', ''); claimed = ''; return true; }
    if (claimed === 'hang') { claimed = ''; return hang() || true; }
    return false;
  }
  if (player) hookInteract(player, { interact, near });

  // ---- fishing.js bite hooks: at the bottom of the chain, like cooking.js (other modules chain on top and self-heal)
  let biteHooks = null;
  const lightHere = (x, z) => (L.on ? lightAt(Math.hypot(x - L.px, z - L.pz), NIGHT.lamps[L.id].r) : 0);
  const myWeight = (sp, x, z, water) => { const w = myWeight.inner ? myWeight.inner(sp, x, z, water) : 1; const f = lightHere(x, z); return f > 0 ? w * biteMul(sp.id, f, L.bait, L.pred) : w; };
  const mySpeed = (x, z) => { const s = mySpeed.inner ? mySpeed.inner(x, z) : 1; const f = lightHere(x, z); return f > 0 ? s * waitMul(f, L.bait, L.pred) : s; };
  myWeight.inner = null; mySpeed.inner = null;
  const inChain = (f, me) => { for (let k = 0; f && k < 32; k++, f = f.inner) if (f === me) return true; return false; };
  function chainAt(slot, me) {
    if (!biteHooks || inChain(biteHooks[slot], me)) return;
    let prev = null, f = biteHooks[slot];
    for (let k = 0; f && 'inner' in f && k < 32; k++) { prev = f; f = f.inner; }
    me.inner = f || null;
    if (prev) prev.inner = me; else biteHooks[slot] = me;
  }
  const chain = () => { chainAt('weight', myWeight); chainAt('speed', mySpeed); };
  import('./fishing.js').then((m) => { if (m.BITE_HOOKS) { biteHooks = m.BITE_HOOKS; chain(); } }).catch(() => {});
  // a predator caught while the light is working counts as a lamp catch
  state.on('catch', (item) => { if (L.on && L.pred > 0.2 && item && PRED.has(item.speciesId)) D().caught++; });

  // ---- per frame
  let slowT = 0;
  function update(dt, t) {
    if ((slowT -= dt) <= 0) { slowT = 1; syncNets(); if (L.on) { chain(); checkLamp(); } }
    if (!L.on) return;
    if (L.boat) placeOnBoat();
    const T = NIGHT.lamps[L.id];
    L.s += dt * (night() ? drawRate(L.id, moonNow()) : -3);   // after dawn the bait drifts off
    if (L.s < 0) L.s = 0;
    L.bait = baitLevel(L.s); L.pred = predLevel(L.s);
    if (L.told === 0 && L.bait > 0.5) { L.told = 1; say('Bait in the light', 'Squid and small fish are circling under the lamp. Cast near it.'); }
    if (L.told === 1 && L.pred > 0.15) { L.told = 2; say('Something big swirled at the edge of the light', 'The predators have found the bait. Cast at the edge of the pool.'); }
    // the lamp and its pool
    const sy = ocean ? ocean.heightAt(L.px, L.pz, t) : 0, ly = (ocean ? ocean.heightAt(L.x, L.z, t) : 0) + (L.boat ? (boat.position.y - sy) + 1.25 : 1.3);
    lantern.position.set(L.x, ly, L.z); refl.visible = L.id === 'reflector'; cap.visible = L.id !== 'reflector';
    _p.set(L.x - L.ax, 0, L.z - L.az); const al = _p.length() || 1;
    arm.position.set((L.x + L.ax) / 2, ly + 0.25, (L.z + L.az) / 2); arm.scale.set(al, 1, 1); arm.rotation.set(0, Math.atan2(-_p.z, _p.x), 0);
    const flick = 1 + 0.04 * Math.sin(t * 9) + 0.02 * Math.sin(t * 23);
    pool.position.set(L.px, sy + 0.05, L.pz); pool.scale.setScalar(T.r * flick); pool.material.opacity = 0.17 + 0.05 * L.bait + 0.02 * Math.sin(t * 13);
    // bait: a ring of slivers circling under the light, tighter and thicker as it fills; a swirl scatters them
    const n = Math.round(NIGHT.baitN * L.bait); baitMesh.count = n;
    for (let i = 0; i < n; i++) {
      const b = bait[i]; b.a += dt * b.w * (1 + b.scat * 3); b.scat = Math.max(0, b.scat - dt * 0.8);
      const r = T.r * (0.25 + 0.55 * b.r * (1 + b.scat)), x = L.px + Math.sin(b.a) * r, z = L.pz + Math.cos(b.a) * r;
      _p.set(x, sy - b.y - 0.15 * Math.sin(t * 2 + b.ph), z); _e.set(0, b.a + Math.PI / 2, 0.3 * Math.sin(t * 7 + b.ph)); _q.setFromEuler(_e);
      _m.compose(_p, _q, _s.setScalar(i % 4 === 0 ? 1.3 : 1)); baitMesh.setMatrixAt(i, _m);
    }
    baitMesh.instanceMatrix.needsUpdate = true;
    // predators: a swirl now and then at the edge of the light
    L.swT -= dt;
    if (L.pred > 0.05 && L.swT <= 0) {
      L.swT = NIGHT.swirlEvery * (0.5 + Math.random()) / Math.max(0.2, L.pred);
      const S = sw.find((q) => q.t > 1.2) || sw[0], a = Math.random() * 6.283, r = T.r * (0.7 + Math.random() * 0.5);
      S.x = L.px + Math.sin(a) * r; S.z = L.pz + Math.cos(a) * r; S.t = 0; S.s = 0.6 + Math.random() * 0.8;
      for (const b of bait) b.scat = 1;
      D().swirls++;
    }
    for (let i = 0; i < SW_N; i++) {
      const S = sw[i]; S.t += dt; const u = Math.min(1, S.t / 1.2);
      _p.set(S.x, sy + 0.06, S.z); _m.compose(_p, _q.identity(), _s.setScalar(u >= 1 ? 0.0001 : S.s * (0.3 + 1.7 * u))); swMesh.setMatrixAt(i, _m);
    }
    swMesh.instanceMatrix.needsUpdate = true; swMesh.material.opacity = 0.55;
  }
  function checkLamp() {
    if (L.boat) {
      if (!boat) return takeIn();
      // at anchor she swings to the wind and the log reads up to a knot or two: that is not getting under way
      if (boat.anchorState !== 'set' && Math.abs(boat.speed || 0) > NIGHT.maxBoat) return takeIn('Lamp taken in', 'You took the lamp in to get under way.');
      if (player.mode !== 'helm' && player.mode !== 'crew') {
        if (Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) > NIGHT.footReach) return takeIn('Lamp taken in', 'You left the boat, so the lamp was put out.');
      }
    } else if (Math.hypot(player.position.x - L.x, player.position.z - L.z) > NIGHT.footReach) return takeIn('Lamp taken in', 'You walked away from it, so it was put out.');
    const W = weatherNow(), why = lampOut(L.id, W.wind, W.rain);
    if (why) takeIn(why, L.id === 'oil' ? 'A storm lantern stays lit in a blow and in the rain. Elowen sells them at Gullhaven.' : 'Wait for the weather to ease.');
  }

  // ---- Elowen's shelf (town.js)
  function buy(id) {
    const T = NIGHT.lamps[id], d = D();
    if (!T || id === 'oil') return { ok: false, reason: 'Elowen has no such lamp.' };
    if (owned().includes(id)) return { ok: false, reason: `You have a ${T.name.toLowerCase()} already.` };
    if (state.g.money < T.price) return { ok: false, reason: `Not enough money: the ${T.name.toLowerCase()} costs ${T.price} coins and you have ${state.g.money}.` };
    state.addMoney(-T.price); d.owned.push(id); syncNets(); state.emit('change'); if (state.save) state.save();
    return { ok: true };
  }
  function shopHtml(ui) {
    const own = owned();
    let h = '<section><h3>Lamps for night fishing</h3><p class="q">Hang a lamp over the side at anchor after dark. Squid and bait fish gather in the light, and the fish that hunt them follow. The dip net from the market comes with an oil lamp.</p><table>';
    for (const id of ['storm', 'reflector']) { const T = NIGHT.lamps[id], has = own.includes(id);
      h += chandRow({ name: T.name, text: T.text, owned: has, ownedWord: 'You have one', price: T.price, money: state.g.money, key: `nl-${id}`, data: { act: 'lamp-buy', kind: id } }, ui); }
    return h + '</table></section>';
  }
  function shopAct(a, d) {
    if (a !== 'lamp-buy') return undefined;
    const k = (d && (d.kind || (d.dataset && d.dataset.kind))) || 'storm', r = buy(k);
    return r.ok ? { note: `The ${NIGHT.lamps[k].name.toLowerCase()} is yours. It hangs over the side in place of the oil lamp, and lights the dip net's pool too.` } : { note: r.reason, bad: true };
  }

  return {
    update, hang, takeIn, buy, shopHtml, shopAct, data: D,
    get hung() { return L.on; }, get lamp() { return lampId(); }, get level() { return { bait: L.bait, pred: L.pred, t: L.s }; },
    hint: (K) => (L.on ? `${NIGHT.lamps[L.id].name} over the ${L.boat ? 'side' : 'water'}: cast near the light` : ''),
    debug: { L, dbg, lightHere, chain, myWeight, mySpeed, owned, root, baitMesh, swMesh, sync: syncNets },
  };
}

// chain in front of whatever answers E and sets the prompt already (the same wrapping as discs.js and critters.js)
export function hookInteract(player, { interact, near }) {
  for (const [key, mine] of [['onInteract', interact], ['onNear', near]]) {
    const prev = Object.getOwnPropertyDescriptor(player, key);
    let other = prev && !prev.get ? prev.value : null;
    const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); };
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }
}
