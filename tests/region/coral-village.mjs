// Brightwater, the far coral chain's lagoon village (Phase 12 task 2.3; regions/coral/village.js and people.js). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-village.mjs
// 1. The people (people.js): 10 to 14, ids unique, the stall keeper (KEEPER) among them, each with a home, a day of known places
//    and acts, barks in bark-rules.js situations and talk; the text keeps docs/WRITING.md's rules (sentence case, a full stop, no
//    exclamation marks, no name that sounds like a Tavari one). village.js and people.js import no home-bound module.
// 2. The plan on the package's own Ringwater: the shore houses, the meeting house, the canoe shed and the stall stand on land; the
//    stilt houses over the shallow reef flat (0.2 to 2.5 m of water under them); each walkway starts within a step of the ground;
//    the jetty reaches water a boat lies in (3.1 m at the lowest spring tide beside its head); the stall's spot is clear; the canoe
//    shed's slip is on the beach by the water. STALL and CANOE_SHED (task 2.4) read the same plan.
// 3. The island builds headless with the village (ringatoll.js hooks): the near group under budget, the walkways, causeway and jetty
//    in its walk list, the jetty in its docks, the village in its anchors and landmarks, and a far model; a ringatoll record that is
//    not Brightwater's gets no village.
// 4. The days: every person, every game minute of the day, is on land or on a deck (never in the water), never jumps further than
//    their walking pace allows, reaches each place before the next part of their day starts, sleeps indoors at night, and is out
//    and about at mid morning; the keeper is at the stall then. The same hour gives the same place for any player (pure).
// 5. The system: installed through systems.js with an empty ctx (no throw) and with a scene: the people are built one at a time near
//    the camera, each with an "E talk to <name>" interactable; talking says their first line (and a teacher calls cooking.teach with
//    their id: task 2.5); a bark is one of their own lines;
//    hide and dispose take everything away.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { MODULES } from '../../regions/modules.js';
import { importsOf } from './graph.mjs';

const THREE = await import('three');
const shore = await import('../../shore.js');
const { makeToonMaterial } = await import('../../shared.js');
const { mulberry } = await import('../../islands/common.js');
const { createField } = await import('../../terrain.js');
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const PD = await import('../../regions/coral/people.js');
const { BARKS } = await import('../../barks-data.js');
const { ACTS } = await import('../../folk-acts.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const f1 = (v) => v.toFixed(1);

// ---- 1. the people -------------------------------------------------------------------------------------------------------------
const { PEOPLE, KEEPER } = PD;
ok(`10 to 14 people (${PEOPLE.length})`, PEOPLE.length >= 10 && PEOPLE.length <= 14);
ok('their ids are unique', new Set(PEOPLE.map((q) => q.id)).size === PEOPLE.length);
ok(`the stall keeper is one of them (${KEEPER})`, typeof KEEPER === 'string' && PEOPLE.some((q) => q.id === KEEPER));
ok('the package carries the people (region.js people)', P.people === PEOPLE);
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll');
const H = RA.shape(RW).height;
const plan = V.villagePlan(RW, H);
ok('the plan answers for Ringwater, whose first motu is Brightwater', !!plan && RW.motu[0].id === 'brightwater');
const homes = new Set(plan.houses.map((h) => h.id));
const SITS = ['newboat', 'bigcatch', 'rescue', 'storm', 'rain', 'breeze', 'calm', 'dawn', 'midday', 'dusk', 'night', 'any'];
const DOING = new Set([null, 'inside', 'listen', 'mend', 'coil', 'saw', 'hoe', 'haul', 'gut', 'knead', 'watch', 'carry', 'hammer']);
for (const Q of PEOPLE) {
  const day = Q.day, places = day.map((d) => d.at);
  ok(`${Q.id}: a name, a role, a home house in the plan, an age`, !!Q.name && !!Q.role && homes.has(Q.home) && ['young', 'adult', 'old'].includes(Q.age), `${Q.home}`);
  ok(`${Q.id}: the day is sorted, within 0 to 24 h, at known places, with known acts`, day.length >= 4 && day.every((d, i) => d.from >= 0 && d.from < 24 && (i === 0 || d.from > day[i - 1].from)) &&
    places.every((a) => a === 'home' || plan.places[a]) && day.every((d) => DOING.has(d.doing)), places.filter((a) => a !== 'home' && !plan.places[a]).join(' '));
  ok(`${Q.id}: every act is one folk-acts.js poses`, day.every((d) => d.doing === null || d.doing === 'inside' || d.doing === 'listen' || ACTS[d.doing]));
  ok(`${Q.id}: sleeps at home (an 'inside' part)`, day.some((d) => d.at === 'home' && d.doing === 'inside'));
  ok(`${Q.id}: barks in bark-rules.js situations, at least four lines, one for any time`, Object.keys(Q.barks).every((k) => SITS.includes(k)) &&
    Object.values(Q.barks).flat().length >= 4 && (Q.barks.any || []).length >= 1);
  ok(`${Q.id}: three things to say when you talk to them`, Array.isArray(Q.talk) && Q.talk.length >= 3);
}
const lines = PEOPLE.flatMap((Q) => [...Object.values(Q.barks).flat(), ...Q.talk, Q.role]);
const badText = lines.filter((l) => typeof l !== 'string' || /!/.test(l) || !/^[A-Z"“]/.test(l) || (l.length > 30 && !/[.?”]$/.test(l)));
ok(`the text: sentence case, ending in a full stop, no exclamation marks (${lines.length} lines)`, !badText.length, badText.slice(0, 3).join(' | '));
ok('no line is over 140 characters (a bark or a toast line, WRITING.md section 1.9)', lines.every((l) => l.length <= 140), lines.filter((l) => l.length > 140).join(' | '));
const allBarks = new Set(Object.values(BARKS).flatMap((r) => Object.values(r).flat()));
ok('the barks are their own (none copied from the Gullhaven barks)', PEOPLE.every((Q) => Object.values(Q.barks).flat().every((l) => !allBarks.has(l))));
const TAVARI = ['ama', 'nimi', 'teru', 'seren', 'tavaren'];
ok('no villager is named like the Tavari (WRITING.md 3.2)', PEOPLE.every((Q) => !TAVARI.includes(Q.name.replace(/^Old /, '').toLowerCase())));
// task 2.5's teachers: each person with a `teach` gives a dish of regions/coral/recipes.js, and that file names the same person
const RC = await import('../../regions/coral/recipes.js');
const teachers = PEOPLE.filter((Q) => Q.teach);
ok(`five people teach a dish, each a dish of recipes.js taught by them (${teachers.map((Q) => Q.id + ':' + Q.teach).join(' ')})`, teachers.length === 5 &&
  teachers.every((Q) => RC.DISHES.some((d) => d.id === Q.teach) && RC.RECIPES.some((t) => t.id === Q.teach && t.teach === Q.id)));
ok('every dish recipes.js lists is taught by one of these people', RC.RECIPES.every((t) => PEOPLE.some((Q) => Q.id === t.teach && Q.teach === t.id)));
for (const f of ['regions/coral/village.js', 'regions/coral/people.js']) {
  const bad = importsOf(f).filter((t) => !t.startsWith('regions/coral/') && MODULES[t]?.[0] === 'home-bound');
  ok(`${f} imports no home-bound module`, !bad.length, bad.join(', '));
  ok(`${f} and every module it imports are in the module table`, !!MODULES[f] && importsOf(f).every((t) => MODULES[t]), importsOf(f).filter((t) => !MODULES[t]).join(', '));
}

// ---- 2. the plan ---------------------------------------------------------------------------------------------------------------
const corners = (x, z, ry, w, d) => { const out = [[x, z]]; for (const u of [-1, 1]) for (const v of [-1, 1]) { const a = u * w / 2, b = v * d / 2; out.push([x + Math.cos(ry) * a + Math.sin(ry) * b, z - Math.sin(ry) * a + Math.cos(ry) * b]); } return out; };
const minG = (pts) => Math.min(...pts.map(([x, z]) => H(x, z))), maxG = (pts) => Math.max(...pts.map(([x, z]) => H(x, z)));
const motu = plan.motu;
const onMotu = (x, z) => Math.hypot(x - motu.x, z - motu.z) < motu.len + 60;
for (const h of plan.houses) {
  const c = corners(h.x, h.z, h.ry, h.w, h.dp), lo = minG(c), hi = maxG(c);
  if (h.kind === 'shore') ok(`house ${h.id} (shore): on land under every corner (${f1(lo)} to ${f1(hi)} m), on Brightwater's motu, its floor above the ground`, lo > 0.4 && onMotu(h.x, h.z) && h.floor > hi + 0.3);
  else ok(`house ${h.id} (stilts): over shallow lagoon water (${f1(-hi)} to ${f1(-lo)} m deep under it), its floor above high water`, hi < -0.2 && lo > -2.5 && h.floor > 1.15 + 0.2);
  if (h.kind === 'stilt') ok(`house ${h.id}: its walkway starts within a step of the ground (${f1(H(h.root.x, h.root.z))} m under a ${V.TUNE.deckY} m deck)`, H(h.root.x, h.root.z) >= V.TUNE.deckY - 0.45);
}
ok('the houses keep apart (no two within 3 m of each other)', plan.houses.every((a, i) => plan.houses.every((b, j) => i === j || Math.hypot(a.x - b.x, a.z - b.z) > (Math.max(a.w, a.dp) + Math.max(b.w, b.dp)) / 2 + 3)));
const M = plan.meeting;
ok(`the meeting house stands on land (${f1(minG(corners(M.x, M.z, M.ry, M.w, M.dp)))} m at its lowest corner) behind the green`, minG(corners(M.x, M.z, M.ry, M.w, M.dp)) > 0.4 && onMotu(M.x, M.z));
const D = plan.shed;
ok(`the canoe shed stands on the beach (${f1(minG(corners(D.x, D.z, D.ry, D.w, D.dp)))} m), its slip by the water`, minG(corners(D.x, D.z, D.ry, D.w, D.dp)) > 0.2 &&
  H(D.slip.x, D.slip.z) > 0 && H(D.slip.x, D.slip.z) < 2 && H(D.slip.x + Math.sin(D.ry) * 12, D.slip.z + Math.cos(D.ry) * 12) < 0);
const J = plan.jetty, A = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[J.dir];
const headW = [-1, 1].map((s) => H(J.end.x - A[1] * s * 4.3, J.end.z + A[0] * s * 4.3));
ok(`the jetty reaches depth: ${f1(-Math.max(...headW))} m alongside its head, 3.1 m or more at the lowest spring tide (1.15 m under the mean)`, Math.max(...headW) <= -1.15 - 3.1);
ok(`the jetty starts on land (${f1(H(J.root.x, J.root.z))} m) and runs out across the reef flat (causeway ${J.cause} m, timber ${J.len} m)`, H(J.root.x, J.root.z) > 0.5 && J.cause > 10 && J.len >= 16);
const T = V.STALL;
ok(`STALL: a clear spot on land by the green (${f1(T.x)}, ${f1(T.z)}, r ${T.r})`, Number.isFinite(T.x) && Number.isFinite(T.ry) && H(T.x, T.z) > 0.4 && T.r >= 3 &&
  plan.boxes.every((b) => Math.hypot(b.x - T.x, b.z - T.z) > T.r + Math.max(b.hw, b.hd)) && plan.obstacles.every((o) => Math.hypot(o.x - T.x, o.z - T.z) > T.r + o.r) &&
  Math.hypot(T.x - plan.centre.x, T.z - plan.centre.z) < 40);
const CS = V.CANOE_SHED;
ok('CANOE_SHED: the shed\'s place, size, door and slip (the plan\'s own)', CS.x === D.x && CS.z === D.z && CS.w === D.w && CS.d === D.dp && CS.door.x === D.door.x && CS.slip.z === D.slip.z && Number.isFinite(CS.ry));
ok('the spread of STALL and CANOE_SHED gives plain objects (task 2.4 can copy them)', Object.keys({ ...T }).join() === 'x,z,ry,r' && 'slip' in { ...CS });

// ---- 3. the island builds headless with the village -----------------------------------------------------------------------------
const ctx = { makeToonMaterial, THREE, rng: mulberry((RW.seed || 1) * 7919 + 13), shore, budget: { ms: 6, farTris: 4000, nearTris: 250000 }, obstacles: null };
const it = RA.build(RW, ctx); let res = null, steps = 0;
for (;;) { const s = it.next(); steps++; if (s.done) { res = s.value; break; } if (steps > 60000) break; }
ok(`Ringwater builds with the village (${steps} steps)`, !!res);
let tris = 0;
res.group.traverse((o) => { if (o.isMesh && !/^(brightwater-skin|town-room)/.test(o.name)) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
ok(`the near group stays under the near budget (${Math.round(tris)} of ${ctx.budget.nearTris} triangles)`, tris < ctx.budget.nearTris);
const walk = res.walk;
const has = (r) => walk.some((w) => Math.abs(w.x0 - r.x0) < 1e-6 && Math.abs(w.z1 - r.z1) < 1e-6 && w.y === r.y);
ok('the walkways, the verandas and the causeway are in the island\'s walk list', plan.walk.every(has));
ok('the jetty\'s walk is exactly as the plan says (shore.js addDock)', plan.jettyWalk.every(has));
ok('the jetty is one of the island\'s docks, its head at the plan\'s end', res.docks.some((d) => Math.hypot(d.x - J.end.x, d.z - J.end.z) < 2.5));
ok('the anchors and landmarks name Brightwater', !!res.anchors.brightwater && res.landmarks.some((l) => l.name === 'Brightwater'));
const same = (a, b) => Object.keys(a).every((k) => Math.abs(a[k] - b[k]) < 1e-9);
ok('the house walls are in the island\'s boxes, the posts in its obstacles', plan.boxes.every((b) => res.boxes.some((q) => same(b, q))) && plan.obstacles.every((o) => res.obstacles.some((q) => same(o, q))));
ok('no palm of the motu stands inside a house or on the stall', res.obstacles.filter((o) => o.r === 0.45).every((o) => plan.houses.every((h) => Math.hypot(o.x - h.x, o.z - h.z) > Math.max(h.w, h.dp) / 2) && Math.hypot(o.x - T.x, o.z - T.z) > T.r));
const fg = RA.buildFar(RW, ctx), far = fg && (fg.group || fg);
let farV = null; if (far) far.traverse((o) => { if (o.name === 'far-brightwater') farV = o; });
const farTris = farV ? farV.geometry.attributes.position.count / 3 : 0;
ok(`the far model has the village (${farTris} triangles, one mesh in the shore kit's solid material, its far twin)`, !!farV && farTris > 50 && farTris < 2000 && farV.material === shore.twinMaterial(shore.mats().solid, 'far'));
const other = { ...RW, id: 'other-atoll', motu: RW.motu.map((m) => ({ ...m, id: m.id + '-x' })) };
ok('a ringatoll record that is not Brightwater\'s gets no village', V.villagePlan(other, RA.shape(other).height) === null && V.villageFar(other, H) === null);
res.dispose();

// ---- 4. the days ---------------------------------------------------------------------------------------------------------------
const F = createField({ kinds: { ringatoll: RA, highisle: await P.kinds.highisle() }, islands: P.atlas.islands, seabed: P.seabed, zones: P.atlas.zones, mods: false });
const decks = [...walk];
const standAt = (x, z) => { for (const r of decks) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.y; return F.groundAt(x, z); };
const pace = (Q) => V.TUNE.walk * (Q.age === 'old' ? 0.8 : 1) * V.TUNE.secPerHour / 60;   // m a game minute
for (let i = 0; i < PEOPLE.length; i++) {
  const Q = PEOPLE[i]; let wet = [], jump = 0, jumpAt = '', prev = null, late = [];
  for (let m = 0; m <= 24 * 60; m++) {
    const h = m / 60, w = V.whereAt(Q, h, plan, i);
    if (!w.inside && standAt(w.x, w.z) < 0.15) wet.push(`${f1(h)} h ${f1(standAt(w.x, w.z))} m`);
    if (prev) { const d = Math.hypot(w.x - prev.x, w.z - prev.z); if (d > jump) { jump = d; jumpAt = f1(h); } }
    prev = { x: w.x, z: w.z };
  }
  for (let k = 0; k < Q.day.length; k++) {   // arrived before the next part starts
    const nx = Q.day[(k + 1) % Q.day.length], end = nx.from > Q.day[k].from ? nx.from : nx.from + 24;
    const w = V.whereAt(Q, end - 0.02, plan, i); if (w.moving) late.push(`${Q.day[k].at} at ${Q.day[k].from}`);
  }
  ok(`${Q.id}: on land or a deck all day, never in the water`, !wet.length, wet.slice(0, 4).join(', '));
  ok(`${Q.id}: never moves further in a game minute than their pace (${f1(jump)} m at ${jumpAt} h, pace ${f1(pace(Q))} m)`, jump <= pace(Q) + 0.05);
  ok(`${Q.id}: reaches each place before the next part of the day`, !late.length, late.join(', '));
  ok(`${Q.id}: indoors at 2 in the morning, out at 10`, V.whereAt(Q, 2, plan, i).inside && !V.whereAt(Q, 10, plan, i).inside);
}
const kIdx = PEOPLE.findIndex((q) => q.id === KEEPER);
ok('the keeper is at the stall at 10, and back there at 15', V.whereAt(PEOPLE[kIdx], 10, plan, kIdx).place === 'stall' && V.whereAt(PEOPLE[kIdx], 15, plan, kIdx).place === 'stall');
ok('in the evening most of the village gathers at the green or the meeting house (19:30)', PEOPLE.filter((Q, i) => ['green', 'meeting'].includes(V.whereAt(Q, 19.5, plan, i).place)).length >= PEOPLE.length * 0.75);
ok('pure: the same hour gives the same place, whatever was asked before', PEOPLE.every((Q, i) => { const a = V.whereAt(Q, 13.37, plan, i, {}); V.whereAt(Q, 3, plan, i); const b = V.whereAt(Q, 13.37, plan, i, {}); return a.x === b.x && a.z === b.z; }));

// ---- 5. the system ---------------------------------------------------------------------------------------------------------------
const sysMod = await P.systems();
const bare = sysMod.install({});
ok('systems.js installs with an empty ctx (the village answers, nothing is drawn)', !!bare.parts.village && (() => { bare.update(0.1); bare.hide(true); bare.dispose(); return bare.stats.disposed; })());
const scene = new THREE.Scene(), its = [], toasts = [];
let hourNow = 10;
const state = { g: { day: 1 }, hour: () => hourNow, addInteractable(o) { its.push(o); return () => { const k = its.indexOf(o); if (k >= 0) its.splice(k, 1); }; }, emit() {}, paused: false };
const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 5000); camera.position.set(plan.centre.x + 4, 6, plan.centre.z + 4);
const player = { position: new THREE.Vector3(plan.centre.x, 2, plan.centre.z) };
const world = { groundAt: (x, z) => F.groundAt(x, z), walkHeight: (x, z) => standAt(x, z) };
const taught = [];
const cooking = { teach: (id) => { taught.push(id); return []; } };
const sys = sysMod.install({ scene, state, player, camera, world, cooking, journal: { toast: (h) => toasts.push(h) }, weather: { state: { kind: 'calm', rain: 0, storm: 0 } }, clock: { t: 0 } });
const vil = sys.parts.village;
const t0 = performance.now(); let frames = 0;
while (vil.people.some((q) => !q.built) && frames < 400) { sys.update(0.1); frames++; }
console.log(`the people built in ${frames} frames, ${(performance.now() - t0).toFixed(0)} ms`);
ok('the people are built one at a time (no more than one a frame) once the camera is near', vil.people.every((q) => q.built) && frames >= PEOPLE.length);
for (let k = 0; k < 5; k++) sys.update(0.1);
const near = vil.people.filter((q) => q.visible);
ok(`at 10 the people near the camera are drawn and standing on the ground (${near.length} drawn)`, near.length >= PEOPLE.length / 2 && scene.children.filter((o) => o.name.startsWith('brightwater-') && o.visible).length === near.length);
ok('each person has an "E talk to <name>" interactable', PEOPLE.every((Q) => its.some((o) => o.label === `E talk to ${Q.name}` && o.id === 'brightwater-' + Q.id)));
const keeperIt = its.find((o) => o.id === 'brightwater-' + KEEPER);
keeperIt.use();
ok('talking to the keeper says her first line (what she buys and sells)', toasts.length === 1 && toasts[0].includes(PEOPLE[kIdx].talk[0].slice(0, 30)) && toasts[0].includes(PEOPLE[kIdx].name));
ok('the keeper teaches no dish, so talking to her calls no teach', taught.length === 0);
const teacher = PEOPLE.find((Q) => Q.teach);
its.find((o) => o.id === 'brightwater-' + teacher.id).use();
ok(`talking to a teacher (${teacher.id}) calls cooking.teach with their id`, taught.length === 1 && taught[0] === teacher.id && toasts.length === 2);
const r = vil.bark(PEOPLE[0].id);
ok('a bark is one of the person\'s own lines', !!r && Object.values(PEOPLE[0].barks).flat().includes(r.line));
hourNow = 2; for (let k = 0; k < 50; k++) sys.update(0.1);   // (the keeper stops to talk for a few seconds first)
ok('at 2 in the morning nobody is drawn (indoors)', vil.people.every((q) => !q.visible && q.inside));
sys.hide(true); hourNow = 10; sys.update(0.1);
ok('hide: nobody drawn and no interactable usable', vil.people.every((q) => !q.visible) && its.every((o) => !o.enabled()));
sys.dispose();
ok('dispose: the people leave the scene and their interactables go', !scene.children.some((o) => o.name.startsWith('brightwater-')) && its.length === 0);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
