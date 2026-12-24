// Tidewright seasons (Phase 8, agent seasons): a year of seasons. docs/drafts/phase8-seasons.md is the source for every
// name, line and fact; the pure rules and every number are in seasons-rules.js.
//
//   const seasons = createSeasons({ scene, state, world, ocean, weather, encounters, journal, town, player, boat, yard, net,
//                                   day: () => coopDay ?? state.g.day })
//   seasons.update(dt, focus)      once per frame (index.html view(), after events.update)
//   seasons.snapshot() / apply(s)  co-op: the host publishes { o: its calendar offset } as presence w.sea; guests follow it
//   seasons.leaveCoop()            back to your own calendar
//   seasons.townLine(id, { night }) town.js: a festival's line (or the storm's) for Morwenna, Old Tam, Demelza and Kitto, or null
//   seasons.now()                  { day, hour, year, month, monthName, dom, season, seasonName, temp, runs, festival, storm }
//   seasons.goTo(month, dom)       tests and debugging: move the calendar so today is that date (moves the offset; saved)
//   seasons.status()               tests: the hooks, the visuals and the queue
//
// What the season changes (each through a small hook; without seasons.js loaded every one of them is exactly as before):
//   weather.js WEATHER_HOOKS.adjust    the fronts bite less in the dry months and more in the storm months; one or two storms
//                                      a year pass over in the storm months, with an eye, a wind shift and signs before them
//   events.js SEASON_HOOKS             tarpon and mahi-mahi come with the first rains, the dry months' full moons bring the
//                                      Nassau groupers to the reef drop beyond Palm Ring, and fish follow the season and the
//                                      water temperature (flyingfish, kelp fish in cool water, tuna and billfish in warm)
//   schools.js BALL_HOOKS.season       bait balls are commoner in the dry months and scarcer in the storm months
//   encounters.js (its kinds table)    humpbacks only in the dry months (most on the banks beyond Whalebone, a few early ones in
//                                      December), turtles nest from the first rains into the storm months
//   town.js talk                       on a festival day (and the day before) the four townsfolk of the draft say their line
//   town.addRumours                    the tavern talks about the next festival, the season's runs and a coming storm
// Drawn here, only near and only while on (each one draw call): bunting and lanterns on a festival day (the Gullhaven quay,
// the Driftwood Key landing), coral spawn rising at Palm Ring, black land crabs crossing to the sea at Emberpeak, turtle
// tracks on the beaches at Palm Ring and the Lantern Cays at dawn, and sargassum mats in a heavy sargassum year.
// The journal gets a page, "The year": the date, the water, the season's conditions and tips, the runs, the festivals and
// the storm season's signs and rules. Toasts (journal.toast) say when a season turns, a festival is on, a run is near and a
// storm comes. Saved in state.g.seasons ({ v, off, fest, seen }); old saves start on the first of January.
// No Math.random, no per-frame allocation; co-op guests see the host's year.
import { cutAir } from './hullcut.js';   // nothing of the sea inside a hull
import * as THREE from 'three';
import { SHARED, makeToonMaterial } from './shared.js';
import { WEATHER_HOOKS } from './weather.js';
import { SEASON_HOOKS, clearSchedule } from './events.js';
import { BALL_HOOKS } from './schools.js';
import * as R from './seasons-rules.js';
import { touch } from './watertouch.js';   // weed gives way to a hull

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ───────────────────────────── Numbers for the look (the rules' numbers are in seasons-rules.js) ─────────────────────────────
export const LOOK = {
  festR: 420,                                          // m: festival dressing is built within this of the place
  flagCols: ['#c8463c', '#e8b83a', '#2f6fb7', '#f2eee2', '#3a9a62'],
  coral: { n: 700, r: 150, rise: 0.06, cols: ['#ffe6d0', '#ffd2c4', '#fff3dc'], showR: 1100 },
  crabs: { n: 22, speed: 0.22, showR: 260, quest: 14, share: 0.02 },   // quest: how many cross where a side quest wants them; share: the least part of the picture's height one fills to count as in it
  tracks: { per: 5, showR: 520 },
  weed: { n: 40, cell: 55, r: 240 },
  toastSecs: 7,
};

/** Merge box parts into one non-indexed geometry with vertex colours. parts: [w, h, d, x, y, z, rotY, colour, rotZ?, light?]. */
function boxesGeometry(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), n3 = new THREE.Matrix3();
  for (const [w, h, d, x, y, z, ry, hex, rz = 0, light = 1] of parts) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(0, ry || 0, rz)), s); g.applyMatrix4(m); n3.getNormalMatrix(m);
    const P = g.getAttribute('position'), N = g.getAttribute('normal'); c.set(hex).multiplyScalar(light);
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(c.r, c.g, c.b); }
    g.dispose();
  }
  const G = new THREE.BufferGeometry();
  G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return G;
}

export function createSeasons({ scene, state, world = null, ocean = null, weather = null, encounters = null, journal = null, town = null, player = null, boat = null,
  yard = null, net = null, day: dayFn = null } = {}) {
  const group = new THREE.Group(); group.name = 'tw-seasons'; scene.add(group);

  // ── the calendar: this save's offset, or the host's ──
  let hostOff = null;
  const rec = () => R.ensureSave(state.g);
  const off = () => (hostOff != null ? hostOff : rec()?.off ?? 0);
  const dayNow = () => { const d = dayFn ? dayFn() : state.g.day; return Number.isFinite(d) && d >= 1 ? d : 1; };
  const hourNow = () => (state.hour ? state.hour() : 12);
  let offSeen = null;
  function calendarChanged() { clearSchedule(); idMul.clear(); cur.key = ''; }

  // ── cached "now" (refreshed twice a second): the hooks read it ──
  const cur = { day: 1, hour: 12, month: 11, temp: 27, season: 'cool', year: 0, key: '', fx: 0, fz: 0, wet: 0, storm: 0 };
  const cal = {};
  const idMul = new Map();   // species id -> season and temperature factor (species without a place; cleared when the month or the water changes)
  function refreshNow() {
    const d = dayNow(), h = hourNow(), o = off();
    if (o !== offSeen) { offSeen = o; calendarChanged(); }
    R.calendar(d, o, h, cal);
    const temp = Math.round(R.waterTemp(d, o, h) * 20) / 20;
    const key = `${cal.month}:${temp}`;
    if (key !== cur.key) { cur.key = key; idMul.clear(); }
    cur.day = d; cur.hour = h; cur.month = cal.month; cur.temp = temp; cur.season = cal.season; cur.year = cal.year;
  }
  const fishFactor = (id, x, z) => {
    if (!id) return 1;
    if (R.FISH_SEASON[id] && R.FISH_SEASON[id].near) return R.fishMulAt(id, cur.month, cur.temp, x, z);
    let m = idMul.get(id); if (m === undefined) { m = R.fishMulAt(id, cur.month, cur.temp); idMul.set(id, m); }
    return m;
  };

  // ── the hooks ──
  const hooks = {
    weather: (x, z, T, o) => R.adjustWeather(T, off(), o),
    pool: (kind, d) => R.eventMul(kind, d, off()),
    spawning: (d) => R.spawningPick(d, off()),
    bite: (sp, x, z) => fishFactor(sp?.id, x, z),
    spawn: (sp, ctx) => fishFactor(sp?.id, ctx.x, ctx.z),
    balls: (gs) => { const d = Math.floor(gs / 1200) + 1; return R.seasonOf(d, off(), ((gs % 1200) + 1200) % 1200 / 50).balls; },
  };
  WEATHER_HOOKS.adjust = hooks.weather;
  SEASON_HOOKS.pool = hooks.pool; SEASON_HOOKS.spawning = hooks.spawning; SEASON_HOOKS.bite = hooks.bite; SEASON_HOOKS.spawn = hooks.spawn;
  BALL_HOOKS.season = hooks.balls;
  clearSchedule();
  // encounters.js: the humpbacks and the nesting turtles follow the season (their chance is read through a getter)
  const encBase = {};
  if (encounters && encounters.kinds) for (const k of Object.keys(R.ENCOUNTER_SEASON)) {
    const K = encounters.kinds[k]; if (!K || typeof K.chance !== 'number') continue;
    encBase[k] = K.chance;
    try { Object.defineProperty(K, 'chance', { configurable: true, enumerable: true, get: () => encBase[k] * R.encounterMul(k, cur.day, off(), cur.hour, cur.fx, cur.fz), set: (v) => { if (Number.isFinite(v)) encBase[k] = v; } }); }
    catch (e) { /* a frozen table: leave it */ }
  }

  // ── messages ──
  const queue = [];
  let toastT = 0;
  const toast = (title, sub = '') => { if (queue.length < 6 && !queue.some((q) => q[0] === title)) queue.push([title, sub]); };
  function stepToast(dt) {
    if ((toastT -= dt) > 0 || !queue.length || state.paused) return;
    const [t, s] = queue.shift();
    if (journal && journal.toast) journal.toast(`<b>${esc(t)}</b>${s ? `<span>${esc(s)}</span>` : ''}`, LOOK.toastSecs);
    else if (player && player.say) player.say(s ? `${t}. ${s}` : t);
    toastT = LOOK.toastSecs + 0.5;
  }
  const seen = () => rec()?.seen ?? {};

  // ── the barometer: a chart table part on your own boat, while aboard ──
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew';
  const hasGlass = () => !!(yard && yard.record && yard.shown === yard.record && ((yard.record.up && yard.record.up.chart) | 0) > 0);

  // ── storm season: signs, the warning, the eye and the storm moving away ──
  const storm = { id: null, dt: null, phase: null, E: 0, year: -1, ch: -1 };
  const _sn = { E: 0, dt: 0, year: 0, ch: 0 }, STORM_WIN = [R.SIGNS[0].at - 0.01, R.STORM.fall[1]];
  function updateStorm() {
    const S = R.stormNear(cur.day * 24 - 24 + cur.hour, off(), STORM_WIN, _sn);
    if (!S) { storm.id = null; storm.dt = null; storm.phase = null; storm.year = -1; return; }
    if (S.year !== storm.year || S.ch !== storm.ch) { storm.year = S.year; storm.ch = S.ch; storm.id = R.stormId(S.year, S.ch); }
    storm.dt = S.dt; storm.E = S.E; storm.phase = R.stormPhase(S.dt);
    S.id = storm.id;
    const sn = seen(); const mem = sn[S.id] && typeof sn[S.id] === 'object' ? sn[S.id] : (sn[S.id] = { s: [], m: [] });
    if (!Array.isArray(mem.s)) mem.s = []; if (!Array.isArray(mem.m)) mem.m = [];
    const glass = hasGlass() && aboard();
    for (const G of R.SIGNS) {
      if (S.dt < G.at || mem.s.includes(G.n) || (G.glass && !glass)) continue;
      mem.s.push(G.n);
      if (S.dt - G.at < 1.5) toast(G.title, G.text);   // a sign seen as it comes (one long past when the game loads is not news)
    }
    const msg = (k, cond, title) => { if (cond && !mem.m.includes(k)) { mem.m.push(k); toast(title, R.STORM_MSG[k]); } };
    msg('warning', R.warnDue(S.dt, glass) && S.dt < 0, 'Storm warning');
    msg('glass', glass && S.dt >= R.STORM.fastGlass && S.dt < 0, 'The barometer');
    msg('eye', storm.phase === 'eye', 'The eye');
    msg('away', S.dt >= R.STORM.awayAt, 'The storm is moving away');
  }

  // ── seasons, festivals and runs: toasts ──
  let introT = 20;   // a new session waits a little before its first season toast
  function announce(dt) {
    const sn = seen();
    if (introT > 0) { introT -= dt; return; }
    const sk = `${cur.year}:${cur.season}`;
    if (sn.season !== sk) {
      sn.season = sk; const S = R.SEASON_BY_ID[cur.season];
      toast(`${S.name}, ${S.span}`, S.conditions.split('. ')[0] + '. The journal\'s Year page has the rest.');
    }
    const F = R.festivalNow(cur.day, off(), cur.hour);
    if (F) {
      const k = `f${cur.year}:${F.id}`;
      if (!sn[k]) { sn[k] = 1; toast(`${F.name} at ${R.FEST_PLACE_NAME[F.at]} today`, `${F.about} Find the festival ${F.at === 'cliffs' ? 'at the quay' : 'on the landing'} until 23:00.`); }
    }
    for (const Rn of R.RUNS) {
      if (Rn.kind === 'note' && !Rn.year) continue;
      const k = `r${cur.year}:${Rn.id}`; if (sn[k]) continue;
      if (R.runPlaceK(Rn, cur.fx, cur.fz) < 0.2) continue;
      if (!R.runOn(Rn, cur.day, off(), cur.hour, { wet: cur.wet, storm: cur.storm })) continue;
      sn[k] = 1;
      toast(Rn.name, Rn.id === 'grouper' ? `${Rn.seen} Leave them be: a Nassau grouper you hook goes back.` : Rn.seen);
    }
  }

  // ── the tavern: what people say about the season ──
  const when = (n) => (n <= 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
  function rumours() {
    const out = [], o = off(), d = cur.day;
    const nx = R.nextFestival(d, o, cur.hour);
    if (nx && nx.inDays <= 6) out.push({ id: `fest-${nx.F.id}-${nx.day}`, name: nx.F.name, text: `${nx.F.name} is ${when(nx.inDays)} at ${R.FEST_PLACE_NAME[nx.F.at]}. ${nx.F.about}` });
    if (storm.id && storm.dt < 0) out.push({ id: storm.id, name: 'Storm talk', text: `Old hands are watching the sky for a storm. ${R.SIGNS_NOTE.split('. ')[0]}.` });
    const runs = R.runsOfSeason(d, o).map((id) => R.RUN_BY_ID[id]).filter((Rn) => Rn.kind !== 'event');
    if (runs.length) { const Rn = runs[d % runs.length]; out.push({ id: `run-${Rn.id}-${cur.year}`, name: Rn.name, where: { x: Rn.at[0].x, z: Rn.at[0].z }, text: `${Rn.name}: look at ${Rn.place}. ${Rn.seen}` }); }
    return out;
  }
  if (town && typeof town.addRumours === 'function') town.addRumours({ source: 'seasons', list: rumours });

  // ── the townsfolk's festival lines (town.js talk) ──
  function townLine(id, { night = false } = {}) {
    if (!R.FESTIVALS[0].lines[id]) return null;
    if (night && id !== 'lamp') return null;
    if (storm.id && storm.dt != null && storm.dt > -16 && storm.dt < R.STORM.awayAt) {
      if (id === 'morwenna') return R.SECURE_RULES[(cur.day + Math.floor(cur.hour / 2)) % R.SECURE_RULES.length];
      if (id === 'tam') return R.SIGNS_NOTE;
    }
    const today = R.festivalOn(cur.day, off()), tomorrow = R.festivalOn(cur.day + 1, off());
    const F = today && cur.hour < R.FEST_HOURS[1] ? today : tomorrow && cur.hour >= 12 ? tomorrow : null;
    return F ? F.lines[id] : null;
  }

  // ── the festival: the place, its E and its dressing ──
  const fest = { F: null, place: null, it: null, mesh: null, lampMat: null, builtFor: '' };
  function placeOf(at) {
    if (at === 'cliffs') {
      const L = town && town.layout, S = L && L.spots; if (!S || !S.quayRoot || !S.quayEnd) return null;
      return { x: S.quayRoot.x, z: S.quayRoot.z, y: S.quayRoot.y, a: S.quayRoot, b: S.quayEnd, c: S.office || S.head || null };
    }
    const D = world && world.dock; if (!D || !Number.isFinite(D.zroot)) return null;
    const y = Number.isFinite(D.y) ? D.y : 1.15;
    return { x: D.x, z: D.zroot - 4, y, a: { x: D.x, z: D.zroot - 1, y }, b: { x: D.x, z: D.zend + 2, y }, c: null };
  }
  function festUse() {
    const F = fest.F; if (!F) return;
    const sn = seen(), k = `c${cur.year}:${F.id}`;
    if (!sn[k]) {
      sn[k] = 1; state.addMoney?.(F.reward); state.emit?.('change');
      say(`${F.contest.done} The judges give you ${F.reward} coins for ${F.contest.name}.`);
      return;
    }
    say(`${F.name}: ${F.does.join('; ')}. ${F.about}`);
  }
  const say = (text) => { if (player && player.say) player.say(text); else state.emit?.('message', text); };
  function ensureInteractable() {
    if (fest.it || !state.addInteractable) return;
    fest.it = { id: 'seasons-festival', x: 0, z: 0, r: 2.6, label: 'E join the festival',
      enabled: () => !!fest.F && !!fest.place, use: festUse };
    state.addInteractable(fest.it);
  }
  function buildDressing(P) {
    // bunting on two strings (pole to pole, sagging), with a lantern every few metres
    const parts = [], tri = [], tcol = [], c = new THREE.Color();
    const strings = [[P.a, P.b]]; if (P.c) strings.push([P.a, P.c]);
    const poleH = 4.2;
    const lamps = [];
    for (const [A, B] of strings) {
      const ay = (A.y ?? 1) , by = (B.y ?? 1);
      parts.push([0.12, poleH, 0.12, A.x, ay + poleH / 2, A.z, 0, '#6b4a2e'], [0.12, poleH, 0.12, B.x, by + poleH / 2, B.z, 0, '#6b4a2e']);
      const len = Math.hypot(B.x - A.x, B.z - A.z), n = Math.max(4, Math.floor(len / 0.7));
      const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 0.8) / n, um = (u0 + u1) / 2;
        const sag = (u) => (ay + (by - ay) * u) + poleH - 0.15 - 1.1 * 4 * u * (1 - u);
        const x0 = A.x + (B.x - A.x) * u0, z0 = A.z + (B.z - A.z) * u0, x1 = A.x + (B.x - A.x) * u1, z1 = A.z + (B.z - A.z) * u1;
        const xm = A.x + (B.x - A.x) * um, zm = A.z + (B.z - A.z) * um;
        tri.push(x0, sag(u0), z0, xm + dz * 0.01, sag(um) - 0.45, zm - dx * 0.01, x1, sag(u1), z1);
        c.set(LOOK.flagCols[i % LOOK.flagCols.length]); for (let k = 0; k < 3; k++) tcol.push(c.r, c.g, c.b);
        if (i % 6 === 3) lamps.push([xm, sag(um) - 0.25, zm]);
      }
    }
    const G1 = boxesGeometry(parts);
    // flags as their own triangles (both sides drawn), appended to the poles' arrays
    const P0 = G1.getAttribute('position').array, N0 = G1.getAttribute('normal').array, C0 = G1.getAttribute('color').array;
    const pos = new Float32Array(P0.length + tri.length), nor = new Float32Array(N0.length + tri.length), col = new Float32Array(C0.length + tcol.length);
    pos.set(P0); nor.set(N0); col.set(C0); pos.set(tri, P0.length); col.set(tcol, C0.length);
    for (let i = N0.length; i < nor.length; i += 3) { nor[i] = 0; nor[i + 1] = 1; nor[i + 2] = 0; }
    G1.dispose();
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); G.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mesh = new THREE.Mesh(G, makeToonMaterial({ vertexColors: true, side: THREE.DoubleSide, key: 'tw-seasons-bunting' }));
    mesh.name = 'tw-seasons-bunting';
    // the lanterns: small warm boxes, lit at dusk
    const lg = boxesGeometry(lamps.map(([x, y, z]) => [0.22, 0.3, 0.22, x, y, z, 0, '#ffffff']));
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x7a5a30, vertexColors: true });
    const lm = new THREE.Mesh(lg, lampMat); lm.name = 'tw-seasons-lanterns';
    mesh.add(lm);
    return { mesh, lampMat };
  }
  function dropDressing() {
    if (!fest.mesh) return;
    fest.mesh.removeFromParent();
    fest.mesh.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    fest.mesh = null; fest.lampMat = null; fest.builtFor = '';
  }
  const _lampCol = new THREE.Color(), LAMP_OFF = new THREE.Color('#7a5a30'), LAMP_ON = new THREE.Color('#ffd48a');
  function updateFestival() {
    const F = R.festivalNow(cur.day, off(), cur.hour);
    fest.F = F; fest.place = F ? placeOf(F.at) : null;
    if (F && fest.place) { ensureInteractable(); fest.it.x = fest.place.x; fest.it.z = fest.place.z; fest.it.label = `E join ${F.name}`; }
    const near = F && fest.place && Math.hypot(cur.fx - fest.place.x, cur.fz - fest.place.z) < LOOK.festR;
    const key = near ? `${F.id}:${Math.round(fest.place.x)}:${Math.round(fest.place.z)}` : '';
    if (key !== fest.builtFor) {
      dropDressing();
      if (key) { const D = buildDressing(fest.place); fest.mesh = D.mesh; fest.lampMat = D.lampMat; fest.builtFor = key; group.add(fest.mesh); }
    }
  }
  function lampTick() { if (fest.lampMat) { _lampCol.copy(LAMP_OFF).lerp(LAMP_ON, clamp(SHARED.night.value * 1.4, 0, 1)); fest.lampMat.color.copy(_lampCol); } }

  // ── coral spawn at Palm Ring: pale bundles rising after moonrise ──
  const coral = (() => {
    const N = LOOK.coral.n, seedA = new Float32Array(N * 4), col = new Float32Array(N * 3), pos = new Float32Array(N * 3);
    const G = new THREE.BufferGeometry();
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('aSeed', new THREE.BufferAttribute(seedA, 4)); G.setAttribute('color', new THREE.BufferAttribute(col, 3));
    G.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uK: { value: 0 }, uScale: { value: 600 } },
      vertexShader: /* glsl */`attribute vec4 aSeed; attribute vec3 color; uniform float uT, uScale; varying vec3 vC; varying float vA;
        void main() {
          float ph = fract(uT * ${LOOK.coral.rise.toFixed(3)} * (0.7 + 0.6 * fract(aSeed.w * 7.13)) + aSeed.w);
          float y = mix(aSeed.z, -0.05, smoothstep(0.0, 0.75, ph));
          vec3 p = vec3(aSeed.x + sin(uT * 0.3 + aSeed.w * 40.0) * 0.4 + ph * 3.0, y, aSeed.y + cos(uT * 0.27 + aSeed.w * 31.0) * 0.4);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          vA = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.85, 1.0, ph)); vC = color;
          gl_PointSize = clamp(uScale * 0.09 / max(1.0, -mv.z), 1.0, 9.0); }`,
      fragmentShader: /* glsl */`uniform float uK; varying vec3 vC; varying float vA;
        void main() { vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.15, length(d)) * vA * uK; if (a < 0.01) discard; gl_FragColor = vec4(vC * a, a); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    cutAir(mat, '(modelMatrix * vec4(p, 1.0)).xyz');
    const pts = new THREE.Points(G, mat); pts.name = 'tw-seasons-coralspawn'; pts.visible = false; pts.frustumCulled = false; group.add(pts);
    let cx = NaN, cz = NaN, k = 0;
    const A = R.RUN_BY_ID.coralspawn.at[0];
    function place(fx, fz) {
      const r = mulberry(((Math.round(fx / 50) * 73856093) ^ (Math.round(fz / 50) * 19349663)) >>> 0), c = new THREE.Color();
      let n = 0;
      for (let tries = 0; n < N && tries < N * 6; tries++) {
        const a = r() * TAU, d = Math.sqrt(r()) * LOOK.coral.r, x = fx + Math.sin(a) * d, z = fz + Math.cos(a) * d;
        const g = world && world.groundAt ? world.groundAt(x, z) : -6;
        if (!(g < -1 && g > -16)) continue;
        seedA[n * 4] = x; seedA[n * 4 + 1] = z; seedA[n * 4 + 2] = g + 0.2; seedA[n * 4 + 3] = r();
        c.set(LOOK.coral.cols[n % 3]); col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b;
        pos[n * 3] = x; pos[n * 3 + 1] = g; pos[n * 3 + 2] = z; n++;
      }
      G.setDrawRange(0, n);
      G.getAttribute('aSeed').needsUpdate = true; G.getAttribute('color').needsUpdate = true; G.getAttribute('position').needsUpdate = true;
      cx = fx; cz = fz;
    }
    return {
      pts,
      update(dt, on) {
        const nearIt = Math.hypot(cur.fx - A.x, cur.fz - A.z) < LOOK.coral.showR;
        k += ((on && nearIt ? 1 : 0) - k) * (1 - Math.exp(-dt / 3));
        if (k < 0.01) { k = on && nearIt ? k : 0; pts.visible = false; return; }
        if (!(Math.hypot(cur.fx - cx, cur.fz - cz) < LOOK.coral.r * 0.5)) place(cur.fx, cur.fz);
        pts.visible = true; mat.uniforms.uT.value = SHARED.time.value; mat.uniforms.uK.value = k;
      },
      dispose() { pts.removeFromParent(); G.dispose(); mat.dispose(); },
    };
  })();

  // ── black land crabs at Emberpeak: crossing the path to the sea on damp evenings ──
  const crabs = (() => {
    const N = LOOK.crabs.n;
    // a dark shell with two pale marks, over orange-red legs and claws: these are what you see at dusk (light: more than the paint, for the low sun)
    const LEG = '#e8703a', CLAW = '#f08848', SHELL = '#3a2440', parts = [[0.2, 0.06, 0.15, 0, 0.11, 0, 0, SHELL], [0.15, 0.035, 0.11, 0, 0.15, -0.005, 0, '#4c3052'], [0.035, 0.012, 0.03, 0.05, 0.172, 0.02, 0.4, '#f2d08a', 0, 1.5], [0.035, 0.012, 0.03, -0.05, 0.172, 0.02, -0.4, '#f2d08a', 0, 1.5],
      [0.012, 0.05, 0.012, 0.035, 0.165, 0.075, 0, LEG], [0.012, 0.05, 0.012, -0.035, 0.165, 0.075, 0, LEG], [0.026, 0.026, 0.026, 0.035, 0.195, 0.075, 0, '#1a1216'], [0.026, 0.026, 0.026, -0.035, 0.195, 0.075, 0, '#1a1216']];
    for (const s of [-1, 1]) {
      parts.push([0.09, 0.03, 0.03, s * 0.12, 0.1, 0.1, -s * 0.9, LEG, 0, 1.4], [0.09, 0.055, 0.05, s * 0.11, 0.11, 0.155, s * 0.5, CLAW, 0, 1.6], [0.05, 0.02, 0.02, s * 0.06, 0.125, 0.175, s * 0.3, '#ffd9a8', 0, 1.4]);
      for (let i = 0; i < 4; i++) { const z = 0.045 - i * 0.034, a = s * (0.3 - i * 0.22);   // each leg up and out, then down
        parts.push([0.1, 0.022, 0.022, s * 0.135, 0.125, z, -a, LEG, s * 0.45, 1.4], [0.11, 0.018, 0.018, s * 0.205, 0.075, z - 0.012 * i + 0.012, -a, CLAW, -s * 1.05, 1.4]); }
    }
    const G = boxesGeometry(parts);
    const mesh = new THREE.InstancedMesh(G, makeToonMaterial({ vertexColors: true, key: 'tw-seasons-crab' }), N);
    mesh.name = 'tw-seasons-landcrabs'; mesh.visible = false; mesh.frustumCulled = false; group.add(mesh);
    const paths = [], quest = [], at = new Float32Array(N * 3); let asked = null;   // paths: { x0, z0, x1, z1, len } from above the path down to the wash; quest: the same, a side quest's; at: where each crab is
    let built = false, k = 0;
    const I = R.RUN_BY_ID.landcrabs.at[0];
    function findPaths() {
      built = true; if (!world || !world.groundAt) return;
      for (let i = 0; paths.length < 10 && i < 60; i++) {
        const a = (i * 0.618 % 1) * TAU, sx = Math.sin(a), sz = Math.cos(a);
        let rUp = -1, rWet = -1;
        for (let r = I.r * 1.25; r > I.r * 0.2; r -= 2) {
          const g = world.groundAt(I.x + sx * r, I.z + sz * r);
          if (rWet < 0 && g > 0.15) rWet = r + 2;
          if (g > 2.6) { rUp = r; break; }
        }
        if (rUp < 0 || rWet < 0 || rWet - rUp < 6 || rWet - rUp > 40) continue;
        paths.push({ x0: I.x + sx * rUp, z0: I.z + sz * rUp, x1: I.x + sx * rWet, z1: I.z + sz * rWet, len: rWet - rUp });
      }
    }
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
    return {
      mesh,
      /** How many of them the camera sees: in the frame, near enough to tell for a crab, and no ground in the way. */
      seen(cam) {
        if (!mesh.visible || !cam) return 0; cam.updateMatrixWorld(); const c = cam.position, tan = Math.tan((cam.fov * Math.PI) / 360); let n = 0;
        for (let i = 0; i < N; i++) {
          const x = at[i * 3], y = at[i * 3 + 1] + 0.12, z = at[i * 3 + 2], d = Math.hypot(x - c.x, y - c.y, z - c.z); if (d < 0.3 || 0.15 / d / tan < LOOK.crabs.share) continue;
          _p.set(x, y, z).project(cam); if (_p.z > 1 || _p.z < -1 || Math.abs(_p.x) > 0.95 || Math.abs(_p.y) > 0.95) continue;
          let clear = true; for (let u = 0.1; u < 0.95 && clear; u += 0.1) clear = world.groundAt(c.x + (x - c.x) * u, c.z + (z - c.z) * u) < c.y + (y - c.y) * u; if (clear) n++;
        }
        return n;
      },
      /** Metres from (x, z) to the nearest line they cross on; Infinity while none are out. */
      near(x, z) { if (!mesh.visible) return Infinity; let d = Infinity; for (const L of [quest, paths]) for (const P of L) { const vx = P.x1 - P.x0, vz = P.z1 - P.z0, u = clamp(((x - P.x0) * vx + (z - P.z0) * vz) / (vx * vx + vz * vz || 1), 0, 1); d = Math.min(d, Math.hypot(x - P.x0 - vx * u, z - P.z0 - vz * u)); } return d; },
      update(dt, on) {
        const nearIt = Math.hypot(cur.fx - I.x, cur.fz - I.z) < I.r + LOOK.crabs.showR;
        k += ((on && nearIt ? 1 : 0) - k) * (1 - Math.exp(-dt / 2));
        if (!(on && nearIt) && k < 0.02) { mesh.visible = false; return; }
        if (!built) findPaths();
        const Q = Array.isArray(state.questCrabs) ? state.questCrabs : null;
        if (Q !== asked) { asked = Q; quest.length = 0; if (Q) for (const [x0, z0, x1, z1] of Q) quest.push({ x0, z0, x1, z1, len: Math.hypot(x1 - x0, z1 - z0) }); }
        if (!paths.length && !quest.length) { mesh.visible = false; return; }
        mesh.visible = true;
        const t = SHARED.time.value, s = Math.max(0.05, k);
        for (let i = 0; i < N; i++) {
          const own = quest.length && (i < LOOK.crabs.quest || !paths.length), L = own ? quest : paths, P = L[i % L.length], off2 = (i / N) * 7.3, side = ((i * 0.37) % 1 - 0.5) * (own ? 3 : 5);
          const u = ((t * LOOK.crabs.speed / P.len + off2 + (i * 0.173 % 1)) % 1);
          const dx = (P.x1 - P.x0) / P.len, dz = (P.z1 - P.z0) / P.len;
          const x = P.x0 + (P.x1 - P.x0) * u - dz * side, z = P.z0 + (P.z1 - P.z0) * u + dx * side;
          const y = (world && world.groundAt ? world.groundAt(x, z) : 0) + 0.01;
          const yaw = Math.atan2(dx, dz) + Math.PI / 2 * (i % 2 ? 1 : -1) + Math.sin(t * 3 + i) * 0.15;   // crabs go sideways
          _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.setScalar(s * (0.9 + (i % 5) * 0.06)));
          mesh.setMatrixAt(i, _m); at[i * 3] = x; at[i * 3 + 1] = y; at[i * 3 + 2] = z;
        }
        mesh.instanceMatrix.needsUpdate = true;
      },
      dispose() { mesh.removeFromParent(); G.dispose(); mesh.material.dispose(); },
    };
  })();

  // ── turtle tracks on the beaches at Palm Ring and the Lantern Cays (dawn) ──
  const tracks = (() => {
    const mat = makeToonMaterial({ vertexColors: true, key: 'tw-seasons-tracks', side: THREE.DoubleSide });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    let mesh = null, builtFor = '';
    function build(I, seed) {
      if (!world || !world.groundAt) return null;
      const r = mulberry(seed), pos = [], col = [], c = new THREE.Color('#9c8a68'), c2 = new THREE.Color('#b6a47e');
      const quad = (x, z, ax, az, w, l, cc) => {   // a flat quad centred at (x, z), long axis (ax, az)
        const bx = -az, bz = ax, pts = [[-l, -w], [l, -w], [l, w], [-l, -w], [l, w], [-l, w]];
        for (const [u, v] of pts) { const px = x + ax * u + bx * v, pz = z + az * u + bz * v; pos.push(px, world.groundAt(px, pz) + 0.025, pz); col.push(cc.r, cc.g, cc.b); }
      };
      let made = 0;
      for (let i = 0; made < LOOK.tracks.per && i < 80; i++) {
        const a = r() * TAU, sx = Math.sin(a), sz = Math.cos(a);
        let rWet = -1, rUp = -1;
        for (let d = I.r * 1.5; d > I.r * 0.3; d -= 1.5) {
          const g = world.groundAt(I.x + sx * d, I.z + sz * d);
          if (rWet < 0 && g > 0.05) rWet = d;
          if (rWet > 0 && g > 1.4) { rUp = d; break; }
        }
        if (rWet < 0 || rUp < 0 || rWet - rUp < 7) continue;   // a gentle sandy slope only, never a cliff
        const x0 = I.x + sx * rWet, z0 = I.z + sz * rWet, len = Math.min(16, rWet - rUp + 3), bend = (r() - 0.5) * 0.5;
        for (let s = 0; s < len; s += 0.34) {
          const ang = a + Math.PI + bend * (s / len), ax = Math.sin(ang), az = Math.cos(ang);
          const x = x0 + ax * s, z = z0 + az * s, bx = -az, bz = ax, flip = (Math.floor(s / 0.34) % 2) ? 1 : -1;
          quad(x + bx * 0.42, z + bz * 0.42, ax * 0.8 + bx * 0.6 * flip, az * 0.8 + bz * 0.6 * flip, 0.05, 0.13, c);
          quad(x - bx * 0.42, z - bz * 0.42, ax * 0.8 - bx * 0.6 * flip, az * 0.8 - bz * 0.6 * flip, 0.05, 0.13, c);
          quad(x, z, ax, az, 0.1, 0.18, c2);
        }
        made++;
      }
      if (!pos.length) return null;
      const G = new THREE.BufferGeometry();
      G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); G.computeVertexNormals();
      const m = new THREE.Mesh(G, mat); m.name = 'tw-seasons-turtletracks'; return m;
    }
    return {
      get mesh() { return mesh; },
      update(dt, on) {
        let want = '';
        if (on) for (const I of R.RUN_BY_ID.turtles.at) if (Math.hypot(cur.fx - I.x, cur.fz - I.z) < I.r + LOOK.tracks.showR) { want = `${I.isle}:${cur.day}`; break; }
        if (want === builtFor) return;
        if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh = null; }
        builtFor = want;
        if (!want) return;
        const I = R.RUN_BY_ID.turtles.at.find((q) => want.startsWith(q.isle + ':'));
        mesh = build(I, (cur.day * 7919 + I.x) >>> 0);
        if (mesh) group.add(mesh);
      },
      dispose() { if (mesh) { mesh.removeFromParent(); mesh.geometry.dispose(); } mat.dispose(); },
    };
  })();

  // ── sargassum mats in a heavy sargassum year ──
  const weed = (() => {
    const N = LOOK.weed.n, g = new THREE.CircleGeometry(1, 10); g.rotateX(-Math.PI / 2);
    { const P = g.getAttribute('position'), col = new Float32Array(P.count * 3), c = new THREE.Color(), r = mulberry(99);
      for (let i = 0; i < P.count; i++) { if (i > 0) { const k = 0.65 + r() * 0.5; P.setX(i, P.getX(i) * k * 1.6); P.setZ(i, P.getZ(i) * k); } c.set(i === 0 ? '#a77a2a' : r() < 0.5 ? '#8a6420' : '#c09038'); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const mesh = new THREE.InstancedMesh(g, makeToonMaterial({ vertexColors: true, key: 'tw-seasons-weed', side: THREE.DoubleSide }), N);
    mesh.name = 'tw-seasons-sargassum'; mesh.visible = false; mesh.frustumCulled = false; group.add(mesh);
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
    const Rw = R.RUN_BY_ID.sargassum, _as = { x: 0, z: 0 };
    return {
      mesh,
      update(dt, on) {
        const inK = on ? R.runPlaceK(Rw, cur.fx, cur.fz) : 0;
        if (inK <= 0) { mesh.visible = false; return; }
        const C = LOOK.weed.cell, n0x = Math.floor(cur.fx / C), n0z = Math.floor(cur.fz / C), span = Math.ceil(LOOK.weed.r / C);
        const t = SHARED.time.value; let n = 0;
        for (let ix = -span; ix <= span && n < N; ix++) for (let iz = -span; iz <= span && n < N; iz++) {
          const cx = n0x + ix, cz = n0z + iz, h = R.hash(cx, cz, 61);
          if (h > 0.45 * inK) continue;
          const x = (cx + R.hash(cx, cz, 62)) * C, z = (cz + R.hash(cx, cz, 63)) * C;
          if (Math.hypot(x - cur.fx, z - cur.fz) > LOOK.weed.r) continue;
          if (world && world.groundAt && world.groundAt(x, z) > -0.5) continue;
          const y = (ocean && ocean.heightAt ? ocean.heightAt(x, z, t) : 0) + 0.04, sc = 1.5 + 4 * R.hash(cx, cz, 64);
          touch.aside(x, z, sc, _as); _m.compose(_p.set(x + _as.x, y, z + _as.z), _q.setFromEuler(_e.set(0, R.hash(cx, cz, 65) * TAU, 0)), _s.set(sc, 1, sc));
          mesh.setMatrixAt(n++, _m);
        }
        mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
      },
      dispose() { mesh.removeFromParent(); g.dispose(); mesh.material.dispose(); },
    };
  })();

  // ── the journal page ──
  function pageHtml() {
    refreshNow();
    const o = off(), d = cur.day, S = R.SEASON_BY_ID[cur.season], c = R.calendar(d, o, cur.hour, {}), y = R.yearEvents(c.year);
    let h = `<div class="ru-j"><p class="ru-j-intro">${esc(`${c.dom === 1 ? 'Early' : c.dom === R.DPM ? 'Late' : 'Mid'} ${c.monthName}, year ${c.year + 1}. ${S.name}, day ${c.seasonDay} of ${c.seasonDays}. The water is about ${cur.temp.toFixed(1)} °C.`)}</p>`;
    h += `<section class="ru-j-site"><h3>${esc(S.name)}<small>${esc(S.span)}</small></h3><p>${esc(S.conditions)}</p>`;
    for (const role of ['sailor', 'fisher', 'diver', 'birder']) h += `<p><b>${R.ROLE_NAMES[role]}.</b> ${esc(S.tips[role].join(' '))}</p>`;
    h += '</section>';
    if (y.sargassum || y.hotReef) h += `<section class="ru-j-site"><h3>This year</h3>${y.sargassum ? `<p>${esc('A heavy sargassum year: ' + R.RUN_BY_ID.sargassum.seen)}</p>` : ''}${y.hotReef ? `<p>${esc('A hot year on the reef: ' + R.RUN_BY_ID.hotreef.seen)}</p>` : ''}</section>`;
    const runs = R.runsOfSeason(d, o);
    h += '<section class="ru-j-site"><h3>Migrations and runs<small>this season</small></h3>';
    if (!runs.length) h += '<p>Nothing on the move this season.</p>';
    for (const id of runs) { const Rn = R.RUN_BY_ID[id]; h += `<p><b>${esc(Rn.name)}</b>, ${esc(Rn.place)}. ${esc(Rn.seen)} <i>${esc(Rn.fact)}</i></p>`; }
    h += '</section><section class="ru-j-site"><h3>Festivals</h3>';
    for (const F of R.FESTIVALS) {
      let nd = R.festDay(F, c.year, o); if (nd < d || (nd === d && cur.hour >= R.FEST_HOURS[1])) nd = R.festDay(F, c.year + 1, o);
      h += `<p><b>${esc(F.name)}</b>, ${esc(R.FEST_PLACE_NAME[F.at])}, ${esc(R.SEASON_BY_ID[F.season].name.toLowerCase())}: ${esc(nd === d ? 'today' : nd === d + 1 ? 'tomorrow' : `day ${nd}`)}. ${esc(F.about)} ${esc('Do: ' + F.does.join('; ') + '.')}</p>`;
    }
    h += '</section><section class="ru-j-site"><h3>The storm season<small>August to October</small></h3>';
    if (storm.id && storm.dt < R.STORM.fall[1]) h += `<p><b>${esc(storm.dt < 0 ? R.STORM_MSG.warning : storm.phase === 'eye' ? R.STORM_MSG.eye : R.STORM_MSG.away)}</b></p>`;
    h += `<p>${esc(R.SIGNS_NOTE)}</p><p><b>Eight signs to watch.</b> ${esc(R.SIGNS.slice().sort((a, b) => a.n - b.n).map((G) => `${G.n}. ${G.text}`).join(' '))}</p>`;
    h += `<p><b>Five rules for securing the boat.</b> ${esc(R.SECURE_RULES.map((t, i) => `${i + 1}. ${t}`).join(' '))}</p><p>The barometer needs an instrument aboard: a chart table and barometer from the shipyard.</p></section>`;
    return h + '</div>';
  }
  if (journal && journal.addPage) journal.addPage({ id: 'year', label: 'The year', html: pageHtml });

  // ── save and co-op ──
  // old marks (past years' festivals, runs and storms) are dropped so the save stays small
  function prune() {
    const sn = seen(), y = cur.year;
    for (const k of Object.keys(sn)) { const m = /^(?:[frc](\d+):|storm-(\d+)-)/.exec(k); const ky = m ? +(m[1] ?? m[2]) : NaN; if (Number.isFinite(ky) && ky < y - 1) delete sn[k]; }
  }
  state.on?.('load', () => { rec(); calendarChanged(); offSeen = null; introT = 20; queue.length = 0; refreshNow(); prune(); });
  const snap = { o: 0 };

  let refreshT = 0, tickAcc = 0;
  const api = {
    update(dt, focus) {
      if (focus) { cur.fx = focus.x; cur.fz = focus.z; }
      const W = weather && weather.state;
      cur.storm = W ? W.storm || 0 : 0;
      cur.wet = Math.max(W ? W.rain || 0 : 0, cur.wet * Math.exp(-dt / 600));
      tickAcc += dt;
      if ((refreshT -= dt) <= 0) {   // twice a second: the calendar, the storm, the toasts, the festival and the tracks
        refreshT = 0.5; refreshNow();
        if (!state.paused) { updateStorm(); announce(tickAcc); }
        updateFestival(); tracks.update(tickAcc, R.runOn('turtles', cur.day, off(), cur.hour, _opts) && cur.hour < 12);
        tickAcc = 0;
      }
      lampTick();
      const o = off(), opts = _opts; opts.wet = cur.wet; opts.storm = cur.storm;
      coral.update(dt, R.runOn('coralspawn', cur.day, o, cur.hour, opts));
      crabs.update(dt, R.runOn('landcrabs', cur.day, o, cur.hour, opts) || (!!state.questCrabs && cur.hour >= 17.5 && cur.hour < 22.5));   // (questCrabs: quests.js, while "The path after rain" is under way)
      weed.update(dt, R.runOn('sargassum', cur.day, o, cur.hour, opts));
      stepToast(dt);
    },
    snapshot() { snap.o = off(); return snap; },
    apply(s) { const o = s && Number.isInteger(s.o) && s.o >= 0 && s.o < R.YEAR_DAYS ? s.o : null; if (o !== hostOff) { hostOff = o; refreshNow(); } },
    leaveCoop() { if (hostOff != null) { hostOff = null; refreshNow(); } },
    townLine, pageHtml, crabsNear: (x, z) => crabs.near(x, z), crabsSeen: (cam) => crabs.seen(cam),
    now() {
      refreshNow();
      const c = R.calendar(cur.day, off(), cur.hour, {});
      return { day: cur.day, hour: +cur.hour.toFixed(2), year: c.year, month: c.month, monthName: c.monthName, dom: c.dom, season: c.season, seasonName: c.seasonName,
        temp: cur.temp, runs: R.runsNow(cur.day, off(), cur.hour, { wet: cur.wet, storm: cur.storm }), festival: R.festivalNow(cur.day, off(), cur.hour)?.id ?? null,
        storm: storm.id ? { id: storm.id, dt: +storm.dt.toFixed(2), phase: storm.phase } : null, off: off(), years: R.yearEvents(c.year) };
    },
    goTo(month, dom = 1) {
      const d = dayNow(), want = R.YEAR.daysPerMonth * clamp(month | 0, 0, 11) + clamp((dom | 0) - 1, 0, R.DPM - 1);
      const o = (((want - (d - 1) - R.START_C) % R.YEAR_DAYS) + R.YEAR_DAYS) % R.YEAR_DAYS;
      const r = rec(); if (r) r.off = o;
      refreshNow(); return api.now();
    },
    status() {
      return { hooks: { weather: WEATHER_HOOKS.adjust === hooks.weather, pool: SEASON_HOOKS.pool === hooks.pool, bite: SEASON_HOOKS.bite === hooks.bite, spawn: SEASON_HOOKS.spawn === hooks.spawn, balls: BALL_HOOKS.season === hooks.balls,
        encounters: Object.keys(encBase) }, fest: fest.F?.id ?? null, festPlace: fest.place ? { x: Math.round(fest.place.x), z: Math.round(fest.place.z) } : null, dressing: !!fest.mesh,
        coral: coral.pts.visible, crabs: crabs.mesh.visible, tracks: !!tracks.mesh, weed: weed.mesh.visible ? weed.mesh.count : 0, queue: queue.map((q) => q[0]), glass: hasGlass(),
        draws: [fest.mesh, fest.mesh && fest.mesh.children[0], coral.pts.visible && coral.pts, crabs.mesh.visible && crabs.mesh, tracks.mesh, weed.mesh.visible && weed.mesh].filter(Boolean).length };
    },
    dispose() {
      if (WEATHER_HOOKS.adjust === hooks.weather) WEATHER_HOOKS.adjust = null;
      for (const k of ['pool', 'spawning', 'bite', 'spawn']) if (SEASON_HOOKS[k] === hooks[k]) SEASON_HOOKS[k] = null;
      if (BALL_HOOKS.season === hooks.balls) BALL_HOOKS.season = null;
      for (const k in encBase) { const K = encounters.kinds[k]; Object.defineProperty(K, 'chance', { value: encBase[k], writable: true, configurable: true, enumerable: true }); }
      clearSchedule(); dropDressing(); coral.dispose(); crabs.dispose(); tracks.dispose(); weed.dispose(); group.removeFromParent();
    },
    debug: { cur, storm, fest },
  };
  const _opts = { wet: 0, storm: 0 };
  refreshNow();
  return api;
}
