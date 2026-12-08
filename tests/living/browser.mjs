// The Phase 7 living features in the real game (agent living): the whale fall off Whalebone (she floats with gulls and sharks,
// sinks into deep water, the lowered camera sees each stage, Dr Quayle's jobs, Old Tam's lines, save, co-op) and the settlers
// on Driftwood Key (the plots on the terrain, an arrival, building a home, moving in, work, talk, a request, leaving, save,
// co-op). Screenshots in p4shots/living/.
//   node --import ./tests/zone/on-index.mjs tests/living/browser.mjs [--no-shots]
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/living/'; mkdirSync(SHOTS, { recursive: true });
const noShots = process.argv.includes('--no-shots');
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' && !c ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11');
await h.page.waitForFunction(() => window.__tw && window.__tw.whalefall && window.__tw.settlers && window.__tw.people, null, { timeout: 600000 });
const frames = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const shot = async (name) => { if (noShots) return; await h.ev(() => { window.__tw.noRender = false; }); await frames(); await h.page.waitForTimeout(500); await h.page.screenshot({ path: SHOTS + name + '.png', timeout: 120000 }); await h.ev(() => { window.__tw.noRender = true; }); };
await h.ev(() => { const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear(); T.state.newGame(); T.advance(0.2); });

// ═════════════ 1. the whale fall ═════════════
const A = await h.ev(() => {
  const T = window.__tw, F = T.whalefall, s = F.site, out = {};
  out.depth = +T.world.groundAt(s.x, s.z).toFixed(1);
  let lo = 0, hi = -1e9; for (let a = 0; a < 8; a++) for (const r of [10, 25]) { const y = T.world.groundAt(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); }
  out.flat = +(hi - lo).toFixed(1);
  out.before = F.age();
  T.state.g.day = 1; T.boat.position.set(700, 0, 5000); T.boat.speed = 0; T.player.setMode('helm'); T.advance(0.3);
  out.day1 = F.age();
  T.state.g.day = 2; T.advance(0.3);
  out.day2 = F.age(); out.saved = T.state.g.whalefall.d0; out.stage = F.stage() && F.stage().id;
  out.map = (T.world.mapPlaces || []).filter((m) => m.id === 'wf-fall').map((m) => m.name);
  return out;
});
ok(A.depth < -200, 'the fall lies in deep water off Whalebone (hundreds of metres down)', A.depth);
ok(A.flat < 12, 'the bottom round her is not a cliff', A.flat);
ok(A.before === null && A.day1 === null, 'nothing happens on day 1 or before you come near Whalebone', A);
ok(A.day2 != null && A.day2 < 0.05 && A.saved === 2 && A.stage === 'drift', 'on day 2 near Whalebone she has died and floats (surface drift)', A);
ok(A.map.length === 1 && /dead whale/.test(A.map[0]), 'the map marks the gulls over her', A.map);

const B = await h.ev(() => {
  const T = window.__tw, F = T.whalefall, out = {};
  T.state.g.time += 1200 * 0.7; T.boat.position.set(F.site.x + 200, 0, F.site.z - 150); T.advance(0.5);   // most of a day on: everything has gathered
  const G = F.groups.surf; out.surf = G.visible; out.gulls = G.getObjectByName('whalefall-gulls').count; out.tigers = G.getObjectByName('whalefall-tigers').count;
  out.carcass = G.getObjectByName('whalefall-carcass').visible; out.slick = G.getObjectByName('whalefall-slick').visible; out.bottom = F.groups.bottom.visible;
  out.canLower = F.canLower(); T.player.onNear(); out.prompt = T.player.prompt;
  out.count = F.countable(); const m0 = T.state.g.money; T.player.onInteract(T.clock.t); out.paid = T.state.g.money - m0; out.job = T.state.g.whalefall.jobs.gulls;
  T.player.onNear(); out.prompt2 = T.player.prompt;
  return out;
});
ok(B.surf && B.carcass && B.gulls >= 20 && B.tigers === 3 && B.slick && !B.bottom, 'she floats with gulls downwind, tiger sharks round her and a slick', B);
ok(!B.canLower, 'no camera to lower while she floats');
ok(B.count && /count the gulls/.test(B.prompt) && B.paid === 60 && B.job === 2 && !/count/.test(B.prompt2), 'Dr Quayle\'s gull count from the boat, outside the slick, paid once', B);
await h.ev(() => { const T = window.__tw, F = T.whalefall; T.boat.position.set(F.site.x + 120, 0, F.site.z - 160); T.boat.heading = -0.9; T.cam.reset(T.boat.heading + 2.4, -0.05); T.cam.settle(); T.advance(0.3); });
await shot('1-floating');
// Old Tam's line about her at the tavern (villagers.js townLine is wrapped)
const Tm = await h.ev(() => { const P = window.__tw.people; return [P.townLine('tam', {}), P.townLine('tam', {}), P.townLine('jory', {})]; });
ok(/gulls/.test(Tm[0]) && /slick/.test(Tm[1]) && /downwind/.test(Tm[2]), 'Old Tam and Jory talk about her while she floats', Tm);

// day 5: she has sunk; lower the camera
const C = await h.ev(() => {
  const T = window.__tw, F = T.whalefall, out = {};
  T.state.g.day = 6; T.advance(0.2);
  out.age = +F.age().toFixed(2); out.stage = F.stage().id; out.surf = F.groups.surf.visible;
  T.boat.position.set(F.site.x + 300, 0, F.site.z); T.advance(0.2); T.player.onNear(); out.farPrompt = T.player.prompt;
  T.boat.position.set(F.site.x + 20, 0, F.site.z - 10); T.advance(0.2); T.player.onNear(); out.prompt = T.player.prompt;
  T.player.onInteract(T.clock.t); out.lowered = F.lowered; out.paused = T.state.paused;
  return out;
});
ok(C.stage === 'mobile' && !C.surf, 'by day 6 she has sunk: mobile scavengers', C);
ok(!/camera/.test(C.farPrompt) && /lower the camera/.test(C.prompt) && C.lowered && C.paused, 'over the fall E lowers the camera (and only there)', C);
const seeStage = async (day, name) => h.ev(([day]) => {
  const T = window.__tw, F = T.whalefall; T.state.g.day = day; T.advance(0.05); window.__tw.cam.update(0.1); F.raise(); F.lower(); window.__tw.cam.update(0.1); window.__tw.cam.update(0.1);
  const B = F.groups.bottom, n = (k) => B.getObjectByName('whalefall-' + k).count, c = T.camera.position;
  return { stage: F.stage().id, vis: B.visible, body: B.getObjectByName('whalefall-body').visible, hag: n('hag'), sleeper: n('sleeper'), crab: n('crab'), speck: n('speck'), mat: n('mat'), osedax: n('osedax'), snail: n('snail'), fish: n('fish'), coral: n('coral'), conger: n('conger'), sponge: n('sponge'),
    camDepth: Math.round(c.y), lamp: window.__twShared ? 0 : 1, ui: document.querySelector('.twwf .t') && document.querySelector('.twwf .t').textContent };
}, [day]);
const S6 = await seeStage(6); await shot('2-mobile-scavengers');
ok(S6.vis && S6.body && S6.hag > 5 && S6.sleeper === 2 && S6.fish === 0 && S6.mat === 0 && S6.camDepth < -200 && /Mobile scavengers, day 5/.test(S6.ui), 'stage 2 seen through the camera: the body, hagfish, sleeper sharks', S6);
const S15 = await seeStage(16); await shot('3-enrichment');
ok(S15.stage === 'enrich' && !S15.body && S15.speck > 60 && S15.sleeper === 0 && S15.mat === 0, 'stage 3: the bones bare, worms and amphipods in the dark sand', S15);
// rib photographs: one now in the sulphide stage, one five days later
const R = await h.ev(async () => {
  const T = window.__tw, F = T.whalefall, out = {}, m0 = T.state.g.money;
  T.state.g.day = 22; T.advance(0.05); F.raise(); F.lower(); T.cam.update(0.1);
  out.first = F.photo(); T.state.g.day = 24; T.advance(0.05); F.raise(); F.lower(); T.cam.update(0.1); out.tooSoon = F.photo();
  T.state.g.day = 30; T.advance(0.05); F.raise(); F.lower(); T.cam.update(0.1); out.second = F.photo(); out.paid = T.state.g.money - m0;
  return out;
});
ok(/Come back/.test(R.first) && /too soon/.test(R.tooSoon) && /spread/.test(R.second) && R.paid === 140, 'Dr Quayle\'s rib: photographed twice, the mat has spread, paid', R);
const S28 = await seeStage(30); await shot('4-sulphide');
ok(S28.stage === 'sulphide' && S28.mat > 20 && S28.osedax > 80 && S28.snail > 30 && S28.fish === 0, 'stage 4: pale mats, Osedax worms and snails on the bones', S28);
const S50 = await seeStage(50);
ok(S50.stage === 'reef' && S50.fish > 20 && S50.conger === 3 && S50.sponge > 10 && S50.coral > 0 && S50.hag === 0, 'stage 5: the bone reef with fish in the lee, sponges, conger and young corals', S50);
await h.ev(() => { const T = window.__tw, F = T.whalefall; F._cam.yaw = 2.6; F._cam.r = 11; F._cam.h = 3; T.cam.update(0.1); });
await shot('5-bone-reef');
const Fi = await h.ev(() => { const T = window.__tw, F = T.whalefall, m0 = T.state.g.money; const t = F.photo(); return { t, paid: T.state.g.money - m0, note: !!F.notes(), ui: document.querySelector('.twwf .n').textContent.slice(0, 40) }; });
ok(/fish holding/.test(Fi.t) && Fi.paid === 90 && Fi.note && /whale fall off Whalebone/.test(Fi.ui), 'Dr Quayle\'s fish record pays, and the notebook page appears', Fi);
const K = await h.ev(() => { const T = window.__tw, F = T.whalefall; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyE' })); return { lowered: F.lowered, paused: T.state.paused, ui: !!document.querySelector('.twwf'), lamp: (window.__tw.sky && 1) }; });
ok(!K.lowered && !K.paused && !K.ui, 'E brings the camera up and the game goes on', K);
// save and an old save
const Sv = await h.ev(() => { const T = window.__tw; T.state.save(); const k = 'tidewright.save.v1', g = JSON.parse(localStorage.getItem(k)); const kept = g.whalefall; delete g.whalefall; localStorage.setItem(k, JSON.stringify(g)); T.state.load(); T.advance(0.1); const old = T.whalefall.age(); g.whalefall = kept; localStorage.setItem(k, JSON.stringify(g)); T.state.load(); T.advance(0.1); return { kept: kept && kept.d0, old, again: T.whalefall.age() != null, jobs: T.state.g.whalefall.jobs }; });
ok(Sv.kept === 2 && Sv.old != null && Sv.old < 0.01 && Sv.again && Sv.jobs.fish > 0, 'the fall and the jobs are saved; an old save without it has none of its own (a fresh one starts near Whalebone)', Sv);
// co-op: a guest sees the host's fall
const Co = await h.ev(() => {
  const T = window.__tw, F = T.whalefall, net = T.net, real = Object.getOwnPropertyDescriptor(net, 'mode'), realHP = net.hostPresence, out = {};
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'host' }); T.advance(1.1); out.pub = JSON.parse(JSON.stringify(T.home._sharedW.wf || null));
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'guest' }); net.hostPresence = () => ({ w: { wf: [3, 1200, 5, 1200] } });
  out.guestAge = F.age(); out.guestStage = F.stage().id;
  Object.defineProperty(net, 'mode', real); net.hostPresence = realHP; out.back = F.age() > 10;
  return out;
});
ok(Array.isArray(Co.pub) && Co.pub[0] === 2 && Co.guestAge === 2 && Co.guestStage === 'drift' && Co.back, 'co-op: the host publishes the fall and a guest reads its age from the host', Co);

// ═════════════ 2. the settlers ═════════════
await h.ev(() => { const T = window.__tw; localStorage.clear(); T.state.newGame(); T.state.g.money = 1e6; T.boat.position.set(-4, 0, -96); T.boat.speed = 0; T.player.setMode('helm'); T.advance(0.2); });   // back home from Whalebone
const PL = await h.ev(async () => {
  const T = window.__tw, W = T.world, M = await import('./settlers.js'), out = [];
  for (const p of M.PLOTS) {
    const [w, d] = M.SIZE_DIM[p.max], c = Math.cos(p.ry), s = Math.sin(p.ry); let lo = 1e9, hi = -1e9;
    for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) { const x = p.x + a * w / 2 * c + b * d / 2 * s, z = p.z - a * w / 2 * s + b * d / 2 * c, y = W.groundAt(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const palm = (W.obstacles || []).filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + Math.min(w, d) / 2 - 0.3).length;
    out.push({ id: p.id, lo: +lo.toFixed(1), drop: +(hi - lo).toFixed(1), palm });
  }
  return out;
});
ok(PL.every((p) => p.lo > 1.0), 'every settler plot is on dry ground above the tide', PL.filter((p) => p.lo <= 1.0));
ok(PL.every((p) => p.drop < 3.2), 'no plot is steeper than its footings can take', PL.filter((p) => p.drop >= 3.2));
ok(PL.every((p) => p.palm === 0), 'no plot has a palm or boulder inside the house', PL.filter((p) => p.palm));
const S1 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, H = T.home, out = {};
  out.boardOff = !T.state.interactables.find((i) => i.id === 'settlers-board').enabled();
  H.claim(); H.build('house', { free: true, instant: true }); T.advance(0.2);
  out.boardOn = T.state.interactables.find((i) => i.id === 'settlers-board').enabled();
  out.d0 = St.list().length;
  T.state.g.day++; T.advance(0.2); out.d1 = St.list().length;   // the day the house went up: nobody yet
  T.state.g.day++; T.advance(0.2); out.list = St.list();
  return out;
});
ok(S1.boardOff && S1.boardOn, 'the settlers\' board stands once your house does', S1);
ok(S1.d0 === 0 && S1.d1 === 0 && S1.list.length === 1 && S1.list[0].id === 'endellion' && S1.list[0].status === 'waiting', 'a day later the first settler, Endellion, comes and waits for a home', S1);
// she is at the landing, you can talk to her; the board panel
const S2 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, W = St.walkers.get('endellion'), out = {};
  out.walker = !!W; if (!W) return out;
  const d = T.world.dock; out.atLanding = Math.hypot(W.tx - d.x, W.tz - d.zroot) < 12;
  __twTeleport(W.x + 1, W.z + 1, 'walk'); T.advance(0.3); out.prompt = T.player.prompt;
  T.state.interactables.find((i) => i.id === 'settler-endellion').use(); out.n = T.state.g.settlers.s.endellion.n;
  St.open(); out.panel = document.querySelector('.twst .pn').innerText; out.paused = T.state.paused;
  return out;
});
ok(S2.walker && S2.atLanding && /talk to Endellion/.test(S2.prompt) && S2.n === 1, 'she waits by the landing and you can talk to her', S2);
ok(S2.paused && /Endellion, 36, potter/.test(S2.panel) && /medium house/.test(S2.panel) && /Build/.test(S2.panel), 'the board shows who she is, what she wants and a house to build', S2.panel.slice(0, 300));
await shot('6-board');
const S3 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, H = T.home, out = {};
  out.noMats = St.act('build', { id: 'endellion', plot: 'p5', style: 'stone' }).reason;
  for (const m of ['driftwood', 'thatch', 'stone', 'timber', 'rope', 'iron']) H.addMaterial(m, 500);
  out.tooBig = St.act('build', { id: 'endellion', plot: 'p9', style: 'stone', size: 'medium' }).reason;
  const m0 = T.state.g.money, r = St.act('build', { id: 'endellion', plot: 'p5', style: 'palm' }); out.ok = r.ok; out.text = r.text; out.paid = m0 - T.state.g.money;
  T.advance(0.2); out.house = St.houses().p5; out.mesh = !!St.group.getObjectByName('settler-houses'); out.box = T.world.boxes.some((b) => b.settler === 'p5');
  out.status = St.list()[0].status;
  St.close(); out.closed = !document.querySelector('.twst') && !T.state.paused;
  return out;
});
ok(/Not enough materials/.test(S3.noMats), 'building without the materials says which are short', S3.noMats);
ok(/only takes a small house/.test(S3.tooBig), 'a plot too small for the house says so', S3.tooBig);
ok(S3.ok && S3.paid === 1400 + 250 && S3.house && S3.house.who === 'endellion' && S3.house.addon && S3.mesh && S3.box && S3.status === 'home' && S3.closed, 'the palm cottage with a drying yard goes up and she moves in (and you cannot walk through it)', S3);
// her day: work, pay, talk, the request, the gift
const S4 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, out = {}, m0 = T.state.g.money;
  T.state.g.day++; T.state.g.time = 1200 * 10 / 24; T.advance(0.3);
  out.paid = T.state.g.money - m0; out.mood = T.state.g.settlers.s.endellion.mood; out.next = St.list().map((s) => s.id + ':' + s.status).join(',');
  const W = St.walkers.get('endellion'); out.plan = W && W.plan;
  T.state.interactables.find((i) => i.id === 'settler-endellion').use(); out.req = T.state.g.settlers.s.endellion.req;
  // fetch the sand at Palm Ring
  let px = 0, pz = 0, g = -1e9;   // a dry spot on the ring
  for (let r = 200; r <= 500 && g < 1.5; r += 20) for (let k = 0; k < 24 && g < 1.5; k++) { px = 1900 + Math.sin(k / 24 * Math.PI * 2) * r; pz = -1300 + Math.cos(k / 24 * Math.PI * 2) * r; g = T.world.groundAt(px, pz); }
  __twTeleport(px, pz, 'walk'); T.advance(0.3); out.palmGround = +g.toFixed(1); out.mode = T.player.mode;
  T.player.near.use = null; T.player.onNear(); out.fetchPrompt = T.player.prompt; T.player.onInteract(T.clock.t); out.req2 = T.state.g.settlers.s.endellion.req;
  __twTeleport(-30, 18, 'walk'); T.advance(0.3);
  St.talk('endellion'); out.req3 = T.state.g.settlers.s.endellion.req; out.keep = T.state.g.settlers.keep;
  return out;
});
ok(S4.paid === 12 && S4.mood >= 45 && S4.plan === 'work', 'next morning she is happy, works and her jars earn coins', S4);
ok(S4.req === 1 && /collect a sack of clean sand/.test(S4.fetchPrompt) && S4.req2 === 2 && S4.req3 === 3 && S4.keep.length === 1, 'she asks for sand from Palm Ring; you collect it there and bring it back for her gift', S4);
// more arrive; one who needs work waits for the building; Sennen needs the boat shed
const S5 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, H = T.home, out = {};
  for (let i = 0; i < 3; i++) { T.state.g.day++; T.advance(0.2); }
  out.list = St.list().map((s) => s.id + ':' + s.status).join(',');
  return out;
});
ok(/wilmet:waiting/.test(S5.list) && !/sennen/.test(S5.list), 'the next settler is Wilmet; Sennen waits until the boat shed is built', S5.list);
// Wilmet: a house, her lesson, then she grows unhappy and leaves
const S6b = await h.ev(() => {
  const T = window.__tw, St = T.settlers, out = {};
  out.build = St.act('build', { id: 'wilmet', plot: 'p6', style: 'stone' }).ok;
  out.lesson = St.act('lesson', { id: 'wilmet' }); out.again = St.act('lesson', { id: 'wilmet' }).reason;
  // nobody talks to her and her house loses its front room (a test edit): she grows unhappy and leaves
  T.state.g.settlers.h.p6.addon = false; T.state.g.settlers.s.wilmet.talk = Math.max(1, T.state.g.day - 10);
  const toasts = []; const J = T.journal, t0 = J.toast; J.toast = (h) => { toasts.push(h); return t0.call(J, h); };
  for (let i = 0; i < 6 && T.state.g.settlers.s.wilmet.st === 'home'; i++) { T.state.g.day++; T.advance(0.2); }
  J.toast = t0;
  out.st = T.state.g.settlers.s.wilmet.st; out.house = T.state.g.settlers.h.p6; out.toasts = toasts.filter((x) => /Wilmet/.test(x)).map((x) => x.replace(/<[^>]+>/g, ' ').slice(0, 120));
  return out;
});
ok(S6b.build && S6b.lesson.ok && /tomorrow/.test(S6b.again), 'Wilmet\'s courtyard house; her chart lesson once a day', S6b);
ok(S6b.st === 'left' && S6b.house && S6b.house.who === null && S6b.toasts.some((t) => /unhappy/.test(t)) && S6b.toasts.some((t) => /has left/.test(t)), 'unhappy for days (no front room, nobody talks to her) she warns you and then leaves; the house stands empty', S6b);
// pictures of the village
await h.ev(() => { const T = window.__tw, St = T.settlers; const r = St.list().find((s) => s.status === 'waiting'); if (r) St.act('build', { id: r.id, plot: 'p10', style: 'shingle' }); T.state.g.time = 1200 * 15 / 24; T.advance(0.5); });
await h.ev(() => { const T = window.__tw, c = T.camera; __twTeleport(-20, 0, 'walk'); T.advance(0.2); c.position.set(-62, 26, 40); c.lookAt(-27, 3, 15); c.fov = 50; c.updateProjectionMatrix(); });
await shot('7-village-west');
// save and reload
const Sv2 = await h.ev(() => { const T = window.__tw; T.state.save(); const before = JSON.stringify(T.state.g.settlers); T.state.load(); T.advance(0.2); const after = JSON.stringify(T.state.g.settlers), diff = []; const walk = (a, b, k) => { if (a && b && typeof a === 'object' && typeof b === 'object') { for (const q of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[q], b[q], k + '.' + q); } else if (JSON.stringify(a) !== JSON.stringify(b)) diff.push(k + ': ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b)); }; walk(JSON.parse(before), JSON.parse(after), 'settlers');
  return { same: after === before, diff: diff.slice(0, 8), houses: Object.keys(T.settlers.houses()).length, mesh: !!T.settlers.group.getObjectByName('settler-houses') }; });
ok(Sv2.same && Sv2.houses >= 2 && Sv2.mesh, 'the settlers and their houses come back with the save', Sv2);
// co-op: the host publishes the village, a guest draws it and cannot build
const Co2 = await h.ev(() => {
  const T = window.__tw, St = T.settlers, net = T.net, real = Object.getOwnPropertyDescriptor(net, 'mode'), realHP = net.hostPresence, out = {};
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'host' }); T.advance(0.6); out.pub = JSON.parse(JSON.stringify(T.home._sharedW.stl || null));
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'guest' }); net.hostPresence = () => ({ w: { stl: { h: [[0, 2, 2, 1, 8]], s: [[8, 1, 70]] } } });
  T.advance(0.7); out.guestHouses = St.houses(); out.guestList = St.list(); out.build = St.act('build', { id: 'jonah', plot: 'p2' }).reason;
  Object.defineProperty(net, 'mode', real); net.hostPresence = realHP; T.advance(0.2); out.back = Object.keys(St.houses()).length;
  return out;
});
ok(Co2.pub && Co2.pub.h.length >= 2 && Co2.pub.s.length >= 1, 'co-op: the host publishes the houses and settlers', Co2.pub);
ok(Co2.guestHouses.p1 && Co2.guestHouses.p1.who === 'jonah' && Co2.guestList.length === 1 && Co2.guestList[0].id === 'jonah' && /host/.test(Co2.build) && Co2.back >= 2, 'a guest draws the host\'s village, cannot build, and gets its own back after', Co2);

console.log(h.errors.length ? 'console errors:\n' + h.errors.slice(0, 10).join('\n') : 'no console errors');
if (h.errors.length) fails++;
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
process.exit(fails ? 1 : 0);
