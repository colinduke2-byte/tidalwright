// The seal carer near Stillwater Rock (Phase 9, wip/p9-sealcarer), in node on the game's own ground (tests/layout/world-node.mjs).
//   node --import ./tests/zone/on-index.mjs tests/sealpen/sealpen-node.mjs [--verbose]
// 1. the seal pen's place (wildlife.sealPenSpot): on dry, flat ground on Stillwater Rock, in the cold kelp water, a short walk from
//    the Kelp steps landing and clear of the outpost's buildings and the seal ledges; the same before and after the island loads
// 2. which carer a rescue needs (stationOf): a young seal in the kelp water the seal pen's, a seal an older save left in warm
//    water and every other animal Driftwood Key's
// 3. old saves: a pen entry without a place stays at Driftwood Key, a stray place is dropped, a save mid-rescue keeps the carer
// 4. the model: one mesh, few triangles, all of it at the pen
// 5. the flow, on a stand-in game: a seal near Stillwater Rock, the carer fetched from the seal pen (not Driftwood Key), the seal
//    in the seal pen, cared for and released there; a seal from an older save near Driftwood Key still goes to Driftwood Key;
//    a save loaded mid-rescue with the carer already along; the co-op guest's view of the host's two pens
// Exits 1 on a failure.
import * as THREE from 'three';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const O = await import('../../outposts.js');
const WL = await import('../../wildlife.js');
const { zoneAt } = await import('../../atlas.js');
const verbose = process.argv.includes('--verbose');
let fails = 0, checks = 0;
const ok = (name, cond, detail = '') => { checks++; if (!cond) fails++; if (!cond || verbose) console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const G = (x, z) => W.groundAt(x, z), f1 = (v) => v.toFixed(1);
const I = ISLANDS.find((i) => i.id === 'kelprock'), HOME = ISLANDS.find((i) => i.id === 'home');

// ---- 1. the place ----
const before = WL.sealPenSpot(G);
const rec = W.islands.find((r) => r.id === 'kelprock');
for (let k = 0; k < 8000 && !rec.loaded; k++) W.update(k * 0.016, { x: I.x, y: 0, z: I.z });
const after = WL.sealPenSpot(G);
ok('place: the first search (ground only) is the same before and after Stillwater Rock loads', before && after && before.x === after.x && before.z === after.z, JSON.stringify(before));
// once loaded, the place the game builds on: the same search, clear of the island's own props (seals, boulders, pools)
const S = WL.sealPenSpot(G, undefined, WL.sealPenAvoid(W.obstaclesNear));
ok('place: found', !!S, JSON.stringify(S));
ok('place: found twice the same (host and guest)', S && JSON.stringify(S) === JSON.stringify(WL.sealPenSpot(G, undefined, WL.sealPenAvoid(W.obstaclesNear))));
if (S) {
  const d = Math.hypot(S.x - I.x, S.z - I.z);
  ok(`place: on Stillwater Rock (${f1(d)} m from its centre)`, d < I.r * 1.2);
  ok(`place: in the cold kelp water, where the young seal turns up`, zoneAt(S.x, S.z).kind === 'kelp');
  ok(`place: dry ground ${f1(S.y)} m up`, S.y >= WL.WILD.sealPen.ground[0] && S.y <= WL.WILD.sealPen.ground[1]);
  let lo = S.y, hi = S.y; for (let a = 0; a < 16; a++) for (const r of [1.5, 3.0]) { const y = G(S.x + Math.sin(a / 16 * Math.PI * 2) * r, S.z + Math.cos(a / 16 * Math.PI * 2) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  ok(`place: the ring stands on land (${f1(lo)} to ${f1(hi)} m across 3 m)`, lo > 0.2 && hi - lo < 2.0);
  let sea = Infinity; for (let a = 0; a < 48; a++) for (let r = 2; r < 40; r += 1) if (G(S.x + Math.sin(a / 48 * Math.PI * 2) * r, S.z + Math.cos(a / 48 * Math.PI * 2) * r) < 0) { sea = Math.min(sea, r); break; }
  ok(`place: by the water (${f1(sea)} m to the sea)`, sea < 25);
  const site = O.findSite(G, I, O.SITES.find((s) => s.id === 'kelp-steps'));
  ok('place: the Kelp steps landing is there', !!site);
  if (site) {
    const dj = Math.hypot(S.x - site.x, S.z - site.z);
    ok(`place: ${f1(dj)} m from the Kelp steps jetty root`, dj <= WL.WILD.sealPen.near);
    for (const [n, q] of [['jetty root', site], ['hut', site.hut], ['stall', site.stall], ['store', site.store], ['smokehouse', site.smoke], ['beacon', site.beacon]]) {
      const dq = Math.hypot(S.x - q.x, S.z - q.z); ok(`place: clear of the outpost ${n} (${f1(dq)} m)`, dq >= WL.WILD.sealPen.clear);
    }
  }
  // the island's own props (seals on their ledges, boulders, the cairn) are obstacles once it has loaded: none inside the pen
  const obs = WL.sealPenCircles(S.x, S.z, S.face).flatMap((q) => W.obstaclesNear(q.x, q.z, q.r + 5).filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < q.r + (o.r || 0)).map((o) => ({ ...o })));
  ok(`place: nothing of the island's (a seal, a boulder) inside the pen or its shed`, obs.length === 0, JSON.stringify(obs));
  let lift = 0, wet = 0; const n = 60; if (site) for (let i = 1; i < n; i++) { const t = i / n, h = G(site.hut.x + (S.x - site.hut.x) * t, site.hut.z + (S.z - site.hut.z) * t); lift = Math.max(lift, h); if (h < 0) wet++; }
  ok(`place: a walk on dry rock from the outpost hut (highest ${f1(lift)} m, ${wet} of ${n - 1} points wet)`, wet === 0 && lift < 12);
  // ---- 4. the model ----
  const geo = WL.sealPenGeo(S, G), tris = geo.index.count / 3; geo.computeBoundingBox();
  const bb = geo.boundingBox, far = Math.max(Math.abs(bb.min.x - S.x), Math.abs(bb.max.x - S.x), Math.abs(bb.min.z - S.z), Math.abs(bb.max.z - S.z));
  ok(`model: ${tris} triangles, one mesh`, tris > 100 && tris < 800);
  ok(`model: all within ${f1(far)} m of the pen`, far < 7.5);
  ok(`model: from ${f1(bb.min.y)} to ${f1(bb.max.y)} m`, bb.min.y > S.y - 2.5 && bb.max.y < S.y + 4.5);
}

// ---- 2. which carer ----
const SEAL = WL.RESCUE_BY_ID.seal, PEL = WL.RESCUE_BY_ID.pelican, DOL = WL.RESCUE_BY_ID.dolphin;
ok('carer: a young seal in the kelp water needs the seal pen\'s carer', WL.stationOf(SEAL, { x: I.x + 150, z: I.z }) === 'kelp');
ok('carer: a young seal an older save left at Driftwood Key keeps Driftwood Key\'s', WL.stationOf(SEAL, { x: HOME.x, z: HOME.z }) === 'home');
ok('carer: other animals keep Driftwood Key\'s, also near Stillwater Rock', WL.stationOf(PEL, { x: I.x + 150, z: I.z }) === 'home' && WL.stationOf(DOL, { x: I.x + 150, z: I.z }) === 'home');
ok('carer: the seal pen is named in the texts', /Stillwater Rock/.test(WL.STATIONS.kelp.where) && /Driftwood Key/.test(WL.STATIONS.home.where));

// ---- 3. old saves ----
{
  const g = { wild: { res: { active: { k: 'seal', x: I.x + 150, z: I.z, t: 3 }, carer: 1, carry: [{ k: 'pelican', d: 2, w: 'mars' }], pen: [{ k: 'seal', in: 2, days: 4, d: 2 }, { k: 'seal', in: 3, days: 4, d: 3, w: 'kelp' }, { k: 'gull', in: 3, w: 7 }] } } };
  const D = WL.wildData(g), R = D.res;
  ok('save: mid-rescue, the seal still waits and the carer is still along', R.active && R.active.k === 'seal' && R.carer === 1);
  ok('save: a pen entry without a place stays in the Driftwood Key pen', WL.penOf(R.pen[0]) === 'home' && !('w' in R.pen[0]));
  ok('save: a seal in the seal pen stays there', WL.penOf(R.pen[1]) === 'kelp');
  ok('save: a stray place is dropped (Driftwood Key)', !('w' in R.pen[2]) && !('w' in R.carry[0]));
  const g0 = {}; WL.wildData(g0); ok('save: a save with no wildlife at all', Array.isArray(g0.wild.res.pen) && g0.wild.res.carer === 0);
}

// ---- 5. the flow on a stand-in game ----
{
  const el = () => { const e = { style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, children: [], innerHTML: '', textContent: '',
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, append() {}, remove() {}, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [], focus() {}, closest: () => null };
    return e; };
  globalThis.document.body ??= el(); globalThis.document.body.append ??= () => {}; globalThis.document.body.appendChild ??= () => {};
  const origCE = globalThis.document.createElement; globalThis.document.createElement = (t) => { const e = origCE ? Object.assign(origCE(t), el()) : el(); return e; };
  const handlers = {}, msgs = [], uses = [];
  const state = { g: { day: 5, time: 600, money: 0, bag: [], hold: [] }, paused: false,
    on(ev, f) { (handlers[ev] ||= []).push(f); }, emit(ev, ...a) { if (ev === 'message') msgs.push(a[0]); for (const f of handlers[ev] || []) f(...a); },
    save() {}, addMoney(n) { this.g.money += n; }, addInteractable(it) { uses.push(it); }, removeFish: () => false };
  const player = { mode: 'walk', position: new THREE.Vector3(), prompt: '', indoors: false, say(s) { msgs.push(s); } };
  const camera = new THREE.PerspectiveCamera(), boat = { position: new THREE.Vector3(), speed: 0 };
  const scene = new THREE.Scene(), world = { groundAt: G, dock: { x: HOME.x, zroot: HOME.z - 10 }, islands: W.islands, obstaclesNear: W.obstaclesNear };
  let netMode = 'solo', reqH = null; const net = { get mode() { return netMode; }, onRequest(f) { reqH = f; } };
  const wl = WL.createWildlife({ scene, camera, state, player, boat, ocean: { heightAt: () => 0 }, world, net });
  const R = () => wl.data().res, last = () => msgs[msgs.length - 1] || '';
  const step = (n = 3) => { for (let i = 0; i < n; i++) wl.update(0.1, i * 0.1); };
  const at = (x, z) => { player.position.set(x, G(x, z), z); camera.position.set(x, 2, z); step(); };
  const use = (id) => uses.find((u) => u.id === 'wild-' + id);
  // a young seal on the shore of Stillwater Rock
  at(I.x + 120, I.z);
  wl.rescue.clear(); R().next = 1e9;
  const SP = wl.rescue.sealPen(); ok('flow: the stand-in game finds the same seal pen', SP && S && SP.x === S.x && SP.z === S.z);
  const shoreAt = (() => { for (let a = 0; a < 64; a++) for (let r = I.r * 1.4; r > 10; r -= 2) { const x = I.x + Math.sin(a / 64 * Math.PI * 2) * r, z = I.z + Math.cos(a / 64 * Math.PI * 2) * r, h = G(x, z); if (h > 0 && h < 0.7) return { x, z }; } return null; })();
  wl.rescue.spawn('seal', shoreAt.x, shoreAt.z, { quiet: true });
  ok('flow: the seal near Stillwater Rock needs the seal pen\'s carer', wl.rescue.station === 'kelp');
  at(shoreAt.x + 1, shoreAt.z); const r1 = wl.rescue.act();
  ok('flow: E beside it says the carer is at the seal pen on Stillwater Rock', r1 === 'need-carer' && /seal pen on Stillwater Rock/.test(last()), last());
  const up = use('sealpen'); ok('flow: the seal pen has its E spot, at the pen', up && Math.hypot(up.x - S.x, up.z - S.z) < 0.01);
  const home = use('carepen'); at(home.x, home.z);
  ok('flow: Driftwood Key\'s pen does not offer its carer for this seal', home.label === 'E look in the care pen', home.label);
  home.use(); wl.closePanel();
  ok('flow: Driftwood Key\'s carer stays home', !wl.rescue.carer);
  at(up.x, up.z);
  const mesh = scene.getObjectByName('wildlife-sealpen');
  ok('flow: the seal pen is built when you come near, where its E spot is', mesh && mesh.visible && Math.hypot(mesh.geometry.boundingSphere.center.x - up.x, mesh.geometry.boundingSphere.center.z - up.z) < 4);
  ok('flow: at the seal pen, E asks its carer to come', up.label === 'E ask the carer to come with you', up.label);
  ok('flow: the carer comes along', up.use() === 'carer' && wl.rescue.carer);
  at(shoreAt.x + 1, shoreAt.z); ok('flow: back at the seal the carer gets to work', wl.rescue.act() === 'work');
  for (let i = 0; i < 40; i++) wl.update(0.1, i * 0.1);
  const pen = R().pen; ok('flow: the seal goes to the seal pen, the carer goes back', pen.length === 1 && WL.penOf(pen[0]) === 'kelp' && !wl.rescue.carer && !wl.rescue.active, JSON.stringify(pen));
  ok('flow: the notebook says the seal went to the seal pen', R().log.some((e) => e.o === 'pen' && e.k === 'seal' && e.w === 'kelp'));
  ok('flow: the message names the seal pen', msgs.some((m) => /goes to the seal pen/.test(m)), msgs.slice(-3).join(' / '));
  ok('flow: Driftwood Key\'s pen does not show it', home.label === 'E look in the care pen');
  state.g.day += 5; state.g.time = 600;
  at(up.x, up.z); ok('flow: days later the seal pen says it is ready', /seal pen: one animal is ready to go/.test(up.label), up.label);
  const rel = wl.rescue.release(0); ok('flow: released from the seal pen', rel.ok && R().pen.length === 0 && R().log.some((e) => e.o === 'released'));
  // an older save: a seal left near Driftwood Key keeps Driftwood Key's carer and pen
  at(HOME.x, HOME.z); wl.rescue.clear(); wl.rescue.spawn('seal', home.x + 30, home.z + 30, { quiet: true });
  ok('flow: an older save\'s seal at Driftwood Key needs Driftwood Key\'s carer', wl.rescue.station === 'home');
  at(home.x, home.z); ok('flow: Driftwood Key\'s pen offers its carer', home.label === 'E ask the carer to come with you', home.label);
  home.use(); const A = wl.rescue.active; at(A.x + 1, A.z); wl.rescue.act(); for (let i = 0; i < 40; i++) wl.update(0.1, i * 0.1);
  ok('flow: that seal goes to Driftwood Key\'s pen', R().pen.length === 1 && WL.penOf(R().pen[0]) === 'home', JSON.stringify(R().pen));
  // a save loaded mid-rescue with the carer already along (fetched from Driftwood Key before this change)
  state.g.wild = { res: { active: { k: 'seal', x: shoreAt.x, z: shoreAt.z, t: WL.dayNow(state.g), yaw: 0 }, carer: 1, carry: [], pen: R().pen.slice(), log: [] } };
  state.emit('load');
  at(shoreAt.x + 1, shoreAt.z); ok('flow: mid-rescue save, the carer along gets to work', wl.rescue.act() === 'work');
  for (let i = 0; i < 40; i++) wl.update(0.1, i * 0.1);
  ok('flow: mid-rescue save, the seal goes to the seal pen', R().pen.some((a) => WL.penOf(a) === 'kelp') && R().pen.some((a) => WL.penOf(a) === 'home') && !wl.rescue.active);
  // co-op: the host publishes the place of each pen entry; a guest sees the host's two pens apart
  const { createCoopHome } = await import('../../coophome.js');
  const shared = {}, cnet = { mode: 'host', peers: () => [], hostPresence: () => ({ w: shared }), selfPeer: () => 'me', myName: () => 'Me',
    on() {}, onRequest() {}, request() {}, setPresence() {} };
  createCoopHome({ state, net: cnet, sharedW: shared, player, boat });
  netMode = 'host'; for (let i = 0; i < 15; i++) wl.update(0.1, i * 0.1);
  const w = shared.wild;
  ok('co-op: the host publishes the place of each pen entry', w && w.p.length === 2 && w.p.some((e) => e[4] === 1) && w.p.some((e) => e[4] === 0), JSON.stringify(w && w.p));
  cnet.mode = 'guest'; netMode = 'guest';
  at(up.x, up.z);
  ok('co-op: a guest at the seal pen is offered a look in it', up.label === 'E look in the seal pen', up.label);
  ok('co-op: a guest at Driftwood Key\'s pen is offered a look in it', home.label === 'E look in the care pen', home.label);
  wl.openPen('kelp'); wl.closePanel();
  // the host's side of a guest's requests: a seal handed in at the seal pen, an animal handed in by an older guest, releases
  cnet.mode = 'host'; netMode = 'host';
  const penBefore = R().pen.length;
  reqH('p2', { k: 'wild', a: 'pen', w: 'seal', d: 6, p: 'kelp' });
  reqH('p2', { k: 'wild', a: 'pen', w: 'pelican', d: 6, p: 'kelp' });   // not a cold rescue: Driftwood Key whatever the guest says
  reqH('p2', { k: 'wild', a: 'pen', w: 'seal', d: 6 });                 // an older guest: Driftwood Key
  const added = R().pen.slice(penBefore);
  ok('co-op host: a seal handed in at the seal pen goes in it, anything else and an older guest\'s to Driftwood Key',
    added.length === 3 && WL.penOf(added[0]) === 'kelp' && WL.penOf(added[1]) === 'home' && WL.penOf(added[2]) === 'home', JSON.stringify(added));
  const lastPenLog = R().log.filter((e) => e.o === 'pen').slice(-3);
  ok('co-op host: the notebook knows which pen', lastPenLog[0].w === 'kelp' && !lastPenLog[1].w && !lastPenLog[2].w, JSON.stringify(lastPenLog));
  state.g.day += 6;
  const kelpN = () => R().pen.filter((a) => WL.penOf(a) === 'kelp').length, homeN = () => R().pen.filter((a) => WL.penOf(a) === 'home').length;
  let k0 = kelpN(), h0 = homeN(); reqH('p2', { k: 'wild', a: 'rel', w: 'seal', i: 0, p: 'kelp' });
  ok('co-op host: a guest releasing at the seal pen lets a seal from the seal pen go', kelpN() === k0 - 1 && homeN() === h0);
  k0 = kelpN(); h0 = homeN(); reqH('p2', { k: 'wild', a: 'rel', w: 'seal', i: 0, p: 'home' });
  ok('co-op host: a guest releasing at Driftwood Key lets a seal from there go', kelpN() === k0 && homeN() === h0 - 1);
  k0 = kelpN(); h0 = homeN(); reqH('p2', { k: 'wild', a: 'rel', w: 'seal', i: 0 });
  ok('co-op host: an older guest\'s release (no pen named) still lets one go', kelpN() + homeN() === k0 + h0 - 1);
  cnet.mode = 'solo'; netMode = 'solo';
}

// ---- before Stillwater Rock has loaded: the seal is still the seal pen's, but nothing is built or offered yet ----
{
  const handlers = {}, uses = [], msgs = [];
  const state = { g: { day: 5, time: 600, money: 0, bag: [], hold: [] }, paused: false, on(ev, f) { (handlers[ev] ||= []).push(f); },
    emit(ev, ...a) { if (ev === 'message') msgs.push(a[0]); for (const f of handlers[ev] || []) f(...a); }, save() {}, addMoney() {}, addInteractable(it) { uses.push(it); }, removeFish: () => false };
  const player = { mode: 'walk', position: new THREE.Vector3(I.x + 120, 1, I.z), prompt: '', indoors: false, say(t) { msgs.push(t); } };
  const camera = new THREE.PerspectiveCamera(); camera.position.copy(player.position);
  const scene = new THREE.Scene(), recs = [{ id: 'kelprock', loaded: false }];
  const wl = WL.createWildlife({ scene, camera, state, player, boat: { position: new THREE.Vector3(), speed: 0 }, ocean: { heightAt: () => 0 },
    world: { groundAt: G, dock: { x: HOME.x, zroot: HOME.z - 10 }, islands: recs, obstaclesNear: W.obstaclesNear }, net: { mode: 'solo' } });
  for (let i = 0; i < 5; i++) wl.update(0.1, i * 0.1);
  wl.rescue.clear(); wl.rescue.spawn('seal', I.x + 120, I.z, { quiet: true });
  ok('not loaded: a seal near Stillwater Rock is already the seal pen\'s', wl.rescue.station === 'kelp');
  ok('not loaded: no seal pen built or offered yet', !scene.getObjectByName('wildlife-sealpen') && !uses.some((u) => u.id === 'wild-sealpen'));
  recs[0].loaded = true; for (let i = 0; i < 5; i++) wl.update(0.1, i * 0.1);
  const u = uses.find((x) => x.id === 'wild-sealpen');
  ok('loaded: the seal pen is offered at its place clear of the island\'s props', u && S && Math.hypot(u.x - S.x, u.z - S.z) < 0.01 && !!scene.getObjectByName('wildlife-sealpen'));
}

console.log(`${checks - fails} of ${checks} checks pass`);
if (fails) { console.log('FAIL'); process.exit(1); }
console.log('ALL PASS');
