// Gullhaven town + mission board: numeric checks and screenshots. node tests/town/town-test.mjs
// Checks: the town builds near Gullhaven (quay walkable and solid for the boat, folk out), the job boards (3 to 6 jobs,
// solvable, accept / deliver / abandon / save and reload), rumours resolve to real places, the telescope spots and marks.
import { open } from '../zone/harness.mjs';
const SHOTS = 'p4shots/town/';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index-town.html', 'play=1&hour=11');
const shot = async (n) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.waitForTimeout(1500); await h.page.screenshot({ timeout: 240000, path: SHOTS + n + '.png' }); };

// ---- 1. the town
const A = await h.ev(async () => {
  const T = window.__tw; T.freeze = true; localStorage.clear();
  const L = T.town.computeLayout();
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  let secs = 0; for (; secs < 40 && !T.town.built; secs += 0.5) T.advance(0.5);
  T.advance(1);
  const Q = L.quay, mx = (Q.x0 + Q.x1) / 2, mz = (Q.z0 + Q.z1) / 2;
  const bgOn = T.boat.position && T.town.boatGround(mx, mz), bgOff = T.town.boatGround(mx, mz + 30);
  const blds = Object.values(L.B).filter(Boolean);
  return { secs, built: T.town.built, stats: T.town.stats, walkQuay: T.world.walkHeight(mx, mz), groundQuay: T.world.groundAt(mx, mz), bgOn, bgOff,
    nB: blds.length, minLo: Math.min(...blds.map((b) => b.lo)), cott: L.cottages.length, look: !!L.look, lamps: L.lamps.length,
    obs: T.world.obstaclesNear(L.spots.tavern.x, L.spots.tavern.z, 30).length, boxes: T.world.boxesNear(L.B.tavern.x, L.B.tavern.z, 4).length };
});
ok(A.built, 'town built near Gullhaven', `${A.secs}s, ${A.stats.tris} triangles`);
ok(A.stats.folk >= 5, 'townsfolk out by day', A.stats.folk);
ok(Math.abs(A.walkQuay - 1.36) < 0.05 && A.groundQuay < 0, 'quay is walkable over water', { walk: A.walkQuay, ground: A.groundQuay.toFixed(1) });
ok(A.bgOn === 2 && A.bgOff == null, 'quay is solid for the boat, open water is not', [A.bgOn, A.bgOff]);
ok(A.nB === 12 && A.cott >= 10 && A.look && A.lamps >= 16, 'office, tavern, chandlery, two lofts, slip shed, fish market, cannery, ice house, school, museum, aquarium, cottages, lookout, lamps', A);
ok(A.minLo >= 0.7, 'no building stands in the water', A.minLo);
ok(A.boxes >= 1 && A.obs >= 3, 'buildings and props block walkers', { boxes: A.boxes, obstacles: A.obs });
await h.ev(() => { const T = window.__tw, L = T.town.layout; T.freeze = false; __twTeleport(L.spots.quayRoot.x - 4, L.spots.quayRoot.z - 10, 'walk', null, Math.atan2(L.ax, L.az) + 2.4); });
await shot('day-quay');

// ---- 2. the boards
const B = await h.ev(async () => {
  const T = window.__tw, M = T.missions; T.freeze = true;
  for (let i = 0; i < 20 && !(M.has('wrecks') && M.has('landmarks')); i++) await new Promise((r) => setTimeout(r, 100));
  const t0 = T.state.g.time; T.state.g.time = 1200 * 6 / 24;   // solvability of storm jobs depends on the hour: check at dawn
  const days = [];
  for (let d = 1; d <= 12; d++) { const g = M._generate('gull', d), hm = M._generate('home', d); days.push([g.length, hm.length, g.filter((j) => M._solvable(j)).length, [...new Set(g.map((j) => j.k))].join(','), g.filter((j) => !M._solvable(j)).map((j) => j.title + ' ' + j.k + ' ' + j.due).join('; '), g.filter((j) => j.tier === 1).length, hm.filter((j) => j.tier === 1).length]); }
  T.state.g.time = t0;
  const kinds = new Set(); for (let d = 1; d <= 40; d++) for (const j of M._generate('gull', d)) kinds.add(j.t);
  const offers = M.offers('gull'), home = M.offers('home');
  // a fish job: accept it, land the fish, deliver at the board
  // (agent Z) only a job the six-slot bag can carry: this test lands 2.05 kg fish on foot, so a 20 kg job can never fill
  const fishJob = () => M.offers('gull').find((x) => (x.k === 'kg' || x.k === 'count' || x.k === 'size') && x.tier <= M.repTier + 1 && (x.k === 'kg' ? Math.ceil(x.kg / 2) : x.n) <= T.state.stat('bagSlots'));
  let j = fishJob(); const day0 = T.state.g.day;
  while (!j && T.state.g.day < day0 + 20) { T.state.g.day++; j = fishJob(); }   // a later day's board if today has none
  const r1 = M.accept(j.id, 'gull');
  if (!r1.ok) return { err: r1.reason, j };
  const money0 = T.state.g.money, rep0 = M.rep;
  const before = M.progress(M.active()[0], 'gull').have;
  const need = j.k === 'kg' ? Math.ceil(j.kg / 2) : j.n;
  for (let i = 0; i < need; i++) T.state.addCatch({ speciesId: j.sp, name: j.sp, length: 0.5, weight: j.k === 'kg' ? 2.05 : (j.min ?? 1) + 0.5, method: 'rod' });
  const mid = M.progress(M.active()[0], 'gull');
  const r2 = M.deliver(j.id, 'gull');
  const paid = T.state.g.money - money0;
  // a second job: accept and drop it
  const anyJob = () => M.offers('gull').find((x) => x.tier <= M.repTier + 1 && !x.coop && x.due > T.state.g.day + 1);
  let j2 = anyJob(); for (let k = 0; !j2 && k < 10; k++) { T.state.g.day++; j2 = anyJob(); }
  const a2 = M.accept(j2.id, 'gull'), rep1 = M.rep, d2 = M.abandon(j2.id);
  // a third job stays active for the save check
  let j3 = anyJob(); for (let k = 0; !j3 && k < 10; k++) { T.state.g.day++; j3 = anyJob(); }
  const a3 = j3 ? M.accept(j3.id, 'gull') : { ok: false };
  T.state.save();
  return { days, kinds: [...kinds], nOff: offers.length, nHome: home.length, job: { t: j.title, k: j.k, pay: j.pay }, r1: r1.ok, before, mid: { have: mid.have, need: mid.need, ready: mid.ready }, r2,
    paid, rep0, rep: M.rep, rep1, a2: a2.ok, d2: d2.ok, repAfterDrop: M.rep, a3: a3.ok, active: M.active().map((x) => x.id), saved: JSON.stringify(T.state.g.town.m).length, board: offers.map((x) => `[T${x.tier}] ${x.title} — ${x.pay}`) };
});
if (B.err) { console.log('accept failed', B); process.exit(1); }
console.log('  gull board today:\n   ' + B.board.join('\n   '));
console.log('  per day (gull, home, solvable, kinds):', JSON.stringify(B.days));
ok(B.days.every(([g, hm]) => g >= 3 && g <= 6 && hm >= 1 && hm < 6 && hm <= g + 1), 'every day: 3 to 6 jobs at Gullhaven, a smaller board at home', B.days.map((d) => d.slice(0, 2).join('/')).join(' '));
ok(B.days.every(([g, , s]) => s === g), 'every generated job passes the solvability check');
ok(B.days.every((d) => d[5] >= 2 && d[6] >= 1), 'every board has jobs a newcomer can take (tier 1)', B.days.map((d) => d[5] + '/' + d[6]).join(' '));
ok(B.kinds.length >= 9, 'job types seen over 40 days', B.kinds.join(', '));
ok(B.r1 && B.mid.ready && B.before === 0, 'accepted a fish job; progress counts the catch', { job: B.job, before: B.before, mid: B.mid });
ok(B.r2.ok && B.paid === B.job.pay && B.rep > B.rep0, 'delivered: paid in full, reputation up', { paid: B.paid, rep: [B.rep0, B.rep] });
ok(B.a2 && B.d2 && B.repAfterDrop === B.rep1 - 1, 'abandon drops the job for reputation -1', [B.rep1, B.repAfterDrop]);
ok(B.saved < 1500, 'saved compactly', B.saved + ' bytes');
await h.page.reload();
await h.page.waitForFunction(() => window.__tw && window.__tw.missions, null, { timeout: 120000 });
const R = await h.ev(() => { const M = window.__tw.missions; window.__tw.state.load(); return { active: M.active().map((x) => x.id), rep: M.rep, done: M.data().done }; });
ok(B.a3 && JSON.stringify(R.active) === JSON.stringify(B.active) && R.rep === B.repAfterDrop && R.done === 1, 'jobs, reputation and history survive a reload', R);

// salvage, survey and hand jobs appear once their modules are in the game (wrecks.js, landmarks.js, critters.js): stand-ins here
const S2 = await h.ev(async () => {
  const T = window.__tw, M = T.missions, stub = {};
  for (const k of ['wrecks', 'landmarks', 'critters']) if (!T[k]) { T[k] = { stub: true }; stub[k] = 1; }
  for (let i = 0; i < 80 && !(M.has('wrecks') && M.has('landmarks')); i++) await new Promise((r) => setTimeout(r, 100));
  const kinds = new Set(); for (let d = 1; d <= 40; d++) for (const j of M._generate('gull', d)) kinds.add(j.t);
  const rep0 = M.rep, act0 = M.active().map((j) => j.id); M.rep = 40;
  for (const id of act0) M.abandon(id);
  let j = null; const day0 = T.state.g.day;
  for (let k = 0; k < 30 && !j; k++) { j = M.offers('gull').find((x) => x.k === 'survey'); if (!j) T.state.g.day++; }
  const a = j ? M.accept(j.id, 'gull') : { ok: false }, done0 = M.data().done;
  if (j) { T.state.g.found = T.state.g.found || {}; T.state.g.found[j.key] = T.state.g.day; M.update(1); M.update(1); }
  const res = { kinds: [...kinds], survey: j && { title: j.title, key: j.key }, accepted: a.ok, completed: M.data().done === done0 + 1 && !M.active().some((x) => x.id === (j && j.id)) };
  if (j) delete T.state.g.found[j.key];
  for (const k in stub) delete T[k];
  M.rep = rep0; T.state.g.day = day0;
  return res;
});
ok(['salvage', 'survey', 'gather'].every((k) => S2.kinds.includes(k)), 'with wrecks, landmarks and critters in the game: salvage, survey and hand jobs appear', S2.kinds.join(', '));
ok(S2.accepted && S2.completed, 'a survey job completes when its landmark is logged', S2.survey);
// events.js (agent W): a live fishing event puts an event job on the board; the contest shows as a notice
const EV = await h.ev(async () => {
  const T = window.__tw, M = T.missions, E = T.events; if (!E) return { none: true };
  for (let i = 0; i < 40 && !M.has('events'); i++) await new Promise((r) => setTimeout(r, 100));
  E.force('tunarun'); T.advance(0.2);
  const jobs = []; for (let k = 0; k < 6; k++) for (const j of M._generate('gull', T.state.g.day)) if (j.t === 'event') jobs.push(j.title);
  E.force(null); E.force('contest'); T.advance(0.2);
  M.openBoard('gull'); const txt = document.querySelector('.twb-panel').innerText; M.closeBoard(); E.force(null);
  return { jobs: [...new Set(jobs)], contest: /fishing contest is on/i.test(txt), active: E.active().map((e) => e.kind) };
});
ok(EV.jobs && EV.jobs.length >= 1, 'a live tuna run puts an event job on the board', EV.jobs);
ok(EV.contest, 'the Gullhaven fishing contest (run by events.js) shows on the board');
// hooks for lighthouse.js (agent X): town.addRumours and missions.addChain, here with a stand-in source
const LH = await h.ev(() => {
  const T = window.__tw; let heard = null, cb = null;
  T.town.addRumours({ source: 'testlight', list: () => [{ id: 'lh-lens', text: 'The old lens went down with a wreck.', where: { x: 100, z: 200 } }], hear: (id) => { heard = id; } });
  T.missions.addChain({ id: 'testlight', title: 'The test light', list: () => [{ id: 'a', title: 'Find the log', text: 'In the cottage.', state: 'done' }, { id: 'b', title: 'Fit the lens', text: 'Up the stair.', state: 'active' }], onChange: (fn) => { cb = fn; } });
  const inPool = T.town.rumours().some((r) => r.id === 'testlight-lh-lens' && r.x === 100);
  const ch = T.missions.chains.find((c) => c.id === 'testlight');
  T.missions.openBoard('gull'); document.querySelector('.twb-panel [data-tab="mine"]').click(); const txt = document.querySelector('.twb-panel').innerText; T.missions.closeBoard(); if (cb) cb();
  const r = T.town.rumours().find((q) => q.id === 'testlight-lh-lens'); r.prov.hear(r.orig);
  return { inPool, steps: ch && ch.steps.length, shown: /The test light/.test(txt) && /Fit the lens/.test(txt), heard };
});
ok(LH.inPool && LH.steps === 2 && LH.shown && LH.heard === 'lh-lens', 'town.addRumours and missions.addChain work (lighthouse.js hooks)', LH);
// ---- 3. rumours
const C = await h.ev(async () => {
  const T = window.__tw; T.freeze = true;
  for (let i = 0; i < 60 && !(T.town.rumours().some((r) => r.src === 'landmark') && T.town.rumours().some((r) => r.src === 'wrecks')); i++) await new Promise((r) => setTimeout(r, 100));
  const pool = T.town.rumours();
  const { LANDMARKS } = await import('/landmarks.js'); const { ISLANDS } = await import('/atlas.js');
  const bySrc = {}; for (const r of pool) bySrc[r.src] = (bySrc[r.src] ?? 0) + 1;
  const placed = pool.filter((r) => Number.isFinite(r.x));
  const lmOk = pool.filter((r) => r.src === 'landmark').every((r) => { const L = LANDMARKS.find((l) => 'lm-' + l.id === r.id); return L && Math.hypot(r.x - L.x, r.z - L.z) <= 260; });
  const inWorld = placed.every((r) => Math.abs(r.x) < 9000 && Math.abs(r.z) < 9000);
  const keyed = pool.filter((r) => r.key).map((r) => r.key);
  T.state.g.money = 100;
  const h1 = T.town.hearRumour(), money1 = T.state.g.money, h2 = T.town.hearRumour();
  const mark = h1.ok && Number.isFinite(h1.rumour.x) ? T.world.mapPlaces.some((m) => m.id === 'rumour-' + h1.rumour.id) : null;
  const { bearingWord } = await import('/town.js'), { SEAFLOOR_LAYOUT } = await import('/seafloor.js'), GULL = ISLANDS.find((I) => I.id === 'cliffs');
  const B = SEAFLOOR_LAYOUT.BENCH, er = pool.find((r) => r.id === 'eruption'), stm = pool.find((r) => r.id === 'wreck-steamer');
  const word = (x, z) => bearingWord(GULL.x, GULL.z, x, z);
  const dirs = { n: word(GULL.x, GULL.z - 100), e: word(GULL.x + 100, GULL.z), s: word(GULL.x, GULL.z + 100), w: word(GULL.x - 100, GULL.z), ne: word(GULL.x + 100, GULL.z - 100) };
  const dir = { dirs, eruption: er && er.text.includes(`lava fields ${word(B.x, B.z)} of here`), steamer: stm && stm.text.includes(`wreck field, ${word(stm.x, stm.z)} of here`) };
  return { dir, n: pool.length, bySrc, placed: placed.length, lmOk, inWorld, keyed: keyed.slice(0, 6), h1: h1.ok && { src: h1.rumour.src, text: h1.rumour.text }, money1, h2: h2.reason, mark, islands: ISLANDS.length };
});
ok(C.n >= 10 && Object.keys(C.bySrc).length >= 5, 'rumours come from several modules\' data', C.bySrc);
ok(C.dir.dirs.n === 'north' && C.dir.dirs.e === 'east' && C.dir.dirs.s === 'south' && C.dir.dirs.w === 'west' && C.dir.dirs.ne === 'north-east', 'the rumour bearing word is the real direction from the town', C.dir.dirs);
ok(C.dir.eruption && C.dir.steamer, 'the eruption and steamer rumours name the real direction from the town to the place', C.dir);
ok(C.lmOk && C.inWorld, 'every placed rumour points within 260 m of a real landmark or a real spot in the world', `${C.placed} placed`);
ok(C.h1 && C.money1 === 92 && /tomorrow/.test(C.h2 || ''), 'one rumour a day for 8 coins', { heard: C.h1, second: C.h2 });
ok(C.mark !== false, 'a rumour with a place is marked on the map', C.mark);

// ---- 4. the telescope
const D = await h.ev(async () => {
  const T = window.__tw, tw = T.town; T.freeze = true;
  const L = tw.layout || tw.computeLayout(); if (!tw.built) { __twTeleport(L.spots.head.x, L.spots.head.z, 'walk'); for (let i = 0; i < 40 && !tw.built; i++) T.advance(0.5); }
  __twTeleport(L.look.x, L.look.z, 'walk'); T.advance(0.5);
  tw.scope.enter();
  const tel = L.look.tel, res = [];
  const aim = (x, y, z) => { const dx = x - tel.x, dz = z - tel.z, d = Math.hypot(dx, dz); tw.scope.yaw = Math.atan2(dx, dz); tw.scope.pitch = Math.atan2(y - tel.y - 1.45, d); };
  // a sail in range and a landmark
  const sails = tw.sails.map((s) => ({ ...s, d: Math.hypot(s.x - tel.x, s.z - tel.z) })).sort((a, b) => a.d - b.d);
  const s = sails[0]; aim(s.x, 6, s.z); T.advance(1.2);
  res.push(['sail', s.name, Math.round(s.d), tw.scope.spotted.has('sail-' + s.name), T.world.mapPlaces.some((m) => m.id === 'scope-sail-' + s.name)]);
  const tg = tw.scopeTargets().filter((g) => g.kind === 'landmark').map((g) => ({ ...g, d: Math.hypot(g.x - tel.x, g.z - tel.z) })).filter((g) => g.d < g.range).sort((a, b) => a.d - b.d)[0];
  if (tg) { aim(tg.x, tg.y, tg.z); T.advance(1.2); res.push(['landmark', tg.name, Math.round(tg.d), tw.scope.spotted.has(tg.id), T.world.mapPlaces.some((m) => m.id === 'scope-' + tg.id)]); }
  const wx = tw.scopeTargets().filter((g) => g.kind === 'weather' || g.kind === 'bait');
  return { res, fov: T.camera.fov, far: T.camera.far, paused: T.state.paused, others: wx.length, kinds: [...new Set(tw.scopeTargets().map((g) => g.kind))] };
});
for (const [k, n, d, sp, mk] of D.res) ok(sp && mk, `telescope spots and marks a ${k}`, `${n}, ${d} m`);
ok(D.fov < 15 && D.far >= 9000 && D.paused, 'telescope zooms (narrow field, far view) and pauses the game', { fov: D.fov, far: D.far });
console.log('  telescope target kinds now:', D.kinds.join(', '), '| weather or bait targets:', D.others);
await h.ev(() => { window.__tw.freeze = false; });
await shot('telescope');
const E = await h.ev(() => { const T = window.__tw; T.town.scope.exit(); return { fov: T.camera.fov, paused: T.state.paused }; });
ok(!E.paused && E.fov > 20, 'stepping back restores the camera and unpauses', E);

// ---- 5. panels: tavern and the board
await h.ev(() => { const T = window.__tw, L = T.town.layout; T.freeze = false; __twTeleport(L.spots.tavern.x, L.spots.tavern.z, 'walk'); T.town.openPanel('tavern'); });
await shot('tavern');
const F = await h.ev(() => { const T = window.__tw; const txt = document.querySelector('.twt-panel').innerText; T.town.closePanel(); T.missions.rep = 40; T.missions.openBoard('gull'); return { txt: txt.slice(0, 600), paused: T.state.paused }; });
ok(/Old Tam/.test(F.txt) && /catch board/i.test(F.txt), 'tavern panel shows the rumour corner and the catch board', F.txt.replace(/\n/g, ' | ').slice(0, 120));
await shot('board');
const G = await h.ev(() => { const T = window.__tw; const n = document.querySelectorAll('.twb-panel [data-act="accept"]').length; const txt = document.querySelector('.twb-panel').innerText; T.missions.closeBoard(); T.missions.rep = 1; return { n, txt: txt.slice(0, 900), paused: T.state.paused }; });
ok(G.n >= 1 && !G.paused, 'board panel lists jobs with accept buttons, and closes', G);

// ---- 6. night
await h.ev(() => { const T = window.__tw, L = T.town.layout; T.state.g.time = 1200 * (21.5 / 24); const c = L.W(118, 30); __twTeleport(c.x, c.z, 'walk', null, Math.atan2(-L.ax, -L.az) - 0.25, -0.12); });
await h.page.waitForTimeout(6000);
const N = await h.ev(() => ({ night: window.__tw.state.hour(), folk: window.__tw.town.stats.folk }));
await shot('night');
await h.ev(() => { const T = window.__tw, L = T.town.layout; T.state.g.time = 1200 * (11 / 24); const c = L.W(118, 30); __twTeleport(c.x, c.z, 'walk', null, Math.atan2(-L.ax, -L.az) - 0.25, -0.12); });
await h.page.waitForTimeout(5000);
await shot('day');
console.log('  night hour', N.night.toFixed(1), 'folk outside at night', N.folk);
ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 5));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
