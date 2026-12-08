// Integration rules in node (agent integrate): the Phase 6 modules joined up. One material store (home.js) seen through
// outposts.mats, and an old save's outpost materials moved into it.
//   node --import ./tests/zone/on-index.mjs tests/integrate/node.mjs      (or plain node: it registers its own hook)
// Prints PASS / FAIL rows and ends with ALL PASS or the number of failures (exit 1).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const OP = await import('../../outposts.js');
const HM = await import('../../home.js');

let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };
const mkState = (g = {}) => { const fns = {}; return { g: { day: 1, time: 0, money: 0, bag: [], hold: [], ...g }, paused: false,
  on: (e, f) => (fns[e] = fns[e] || []).push(f), emit: (e, ...a) => (fns[e] || []).forEach((f) => f(...a)), addInteractable: () => () => {},
  addMoney(n) { this.g.money += n; }, save: () => true, hour: () => 12 }; };
// home.js's material store as its API gives it (materials / addMaterial over state.g.home.mat), without three.js
const fakeHome = (S) => { const G = () => (S.g.home = S.g.home && S.g.home.v === 1 ? S.g.home : HM.migrateHome(S.g.home));
  return { materials() { const o = {}; for (const m of HM.MATERIAL_IDS) o[m] = G().mat[m] | 0; return o; },
    addMaterial(id, n) { const h = G(); h.mat[id] = Math.max(0, (h.mat[id] | 0) + Math.round(n)); if (!h.mat[id]) delete h.mat[id]; return h.mat[id] | 0; } }; };
const stubWorld = { groundAt: () => -20 };   // all sea: no site is placed, the store still works
const scene = { add() {}, remove() {} };

// ── 2. one material store ──
{
  ok('outposts materials are home.js materials', Object.values(OP.MAT_HOME).every((m) => HM.MATERIALS[m]) && OP.MATERIALS.wood.price === HM.MATERIALS.timber.price);
  const S = mkState({ outposts: { v: 1, sites: {}, mats: { wood: 7, stone: 3, rope: 0 } }, home: { v: 1, claimed: true, lv: {}, mat: { timber: 10 } } });
  const H = fakeHome(S), O = OP.createOutposts({ scene, world: stubWorld, state: S, player: {}, boat: {}, market: null, camera: null, home: H });
  const m = O.mats.get();
  ok('an old save\'s outpost materials move into home\'s store', m.wood === 17 && m.stone === 3 && H.materials().timber === 17 && S.g.outposts.mats.wood === 0, JSON.stringify({ m, home: S.g.home.mat, op: S.g.outposts.mats }));
  O.mats.add({ wood: 5, rope: 2 });
  ok('outposts.mats.add adds to home', H.materials().timber === 22 && H.materials().rope === 2);
  H.addMaterial('stone', 4);
  ok('home.addMaterial is seen by the outposts', O.mats.get().stone === 7);
  ok('take refuses what is not there and takes nothing', !O.mats.take({ wood: 99, stone: 1 }) && H.materials().stone === 7);
  ok('take takes from home', O.mats.take({ wood: 2, stone: 7 }) && H.materials().timber === 20 && H.materials().stone === 0);
  S.g = { day: 1, money: 0, bag: [], hold: [], outposts: { v: 1, sites: {}, mats: { rope: 3 } }, home: { v: 1, claimed: false, mat: {} } }; S.emit('load');
  ok('a loaded save moves its outpost rope too', H.materials().rope === 3 && S.g.outposts.mats.rope === 0);
  const S2 = mkState(), O2 = OP.createOutposts({ scene, world: stubWorld, state: S2, player: {}, boat: {}, market: null, camera: null });
  O2.mats.add({ wood: 4 }); ok('without home.js the outposts keep their own store', O2.mats.get().wood === 4 && S2.g.outposts.mats.wood === 4);
}

// ── 3. villagers.js against the real home.js ──
{
  const V = await import('../../villagers.js');
  const bad = Object.entries(V.JOB_NEED).filter(([, b]) => !HM.BUILDINGS[b]);
  ok('every job\'s building is a home.js building', !bad.length, JSON.stringify(bad));
  const homeJobs = HM.JOBS.map((J) => J.job.toLowerCase().replace(/[^a-z]+/g, ''));
  const allowedHome = V.ALLOWED_JOBS.filter((j) => homeJobs.includes(j.id));
  ok('the villagers\' jobs that home.js offers need its building', allowedHome.length >= 8 && allowedHome.every((j) => V.JOB_NEED[j.id] === HM.JOBS.find((J) => J.job.toLowerCase().replace(/[^a-z]+/g, '') === j.id).building), allowedHome.map((j) => j.id).join());
  ok('a work spot named for every building a job needs', Object.values(V.JOB_NEED).every((b) => V.WORK_SPOT[b]));
  ok('no stub kinds left (cottage, count)', !/H\.count|'cottage'/.test((await import('node:fs')).readFileSync(new URL('../../villagers.js', import.meta.url), 'utf8')));
}

// ── 4. research pay through the register; released fish make their record ──
{
  const C = await import('../../cooking.js');
  const c = C.cleanCook(null);
  ok('payResearch records research pay in the register', C.researchRecord(c, { coins: 60.4 }) === 60 && c.reg.res === 60 && c.reg.rn === 1 && c.reg.paid === 60);
  ok('nothing for nothing', C.researchRecord(c, { coins: -5 }) === 0 && c.reg.rn === 1);
  const old = C.cleanCook({ ...C.emptyCook(), reg: { n: {}, best: {}, day: {}, pend: [], paid: 5 } });
  ok('an older register gets the research fields', old.reg.res === 0 && old.reg.rn === 0 && old.reg.paid === 5);
}

// ── 5. docking berths for the Key's jetty and the outposts' jetties ──
{
  const I = await import('../../integrate.js'), D = await import('../../docking.js');
  const sea = () => -4, J = { root: { x: 39, z: 28 }, heading: 0.57, len: 12, hw: 1.1, y: 1.21 };
  const b1 = I.homeJettySpecs(J, 1).flatMap((s) => D.dockBerths(s, sea));
  ok('shore jetty: a berth each side', b1.length === 2 && b1.every((b) => b.cleats.length >= 3 && b.a1 === 12), b1.map((b) => b.id + ' ' + b.cleats.length).join());
  const along = Math.hypot(b1[0].ax - Math.sin(0.57), b1[0].az - Math.cos(0.57));
  ok('the berth runs along the jetty, its face 1.15 m off the centre line', along < 1e-9 && b1.every((b) => Math.abs(((b.ox - 39) * b.nx + (b.oz - 28) * b.nz) - 1.15) < 1e-9));
  const J2 = { ...J, len: 26 }, b2 = I.homeJettySpecs(J2, 2).flatMap((s) => D.dockBerths(s, sea));
  ok('tide pier: longer berths with its bollards', b2.length === 2 && b2[0].a1 === 26 && b2[0].cleats.some((c) => c.inb > 0.2));
  const J3 = { ...J, len: 34 }, s3 = I.homeJettySpecs(J3, 3), b3 = s3.flatMap((s) => D.dockBerths(s, sea));
  const end = b3.find((b) => b.id.startsWith('keylanding'));
  const ex = 39 + Math.sin(0.57) * 38.55, ez = 28 + Math.cos(0.57) * 38.55;   // the landing's outer face, 0.05 m proud of its edge
  ok('outer landing: an end berth facing out to sea', b3.length === 3 && !!end && Math.abs((ex - end.ox) * end.nx + (ez - end.oz) * end.nz) < 1e-6 && end.nx * Math.sin(0.57) + end.nz * Math.cos(0.57) > 0.999, end && JSON.stringify({ ox: end.ox, oz: end.oz, nx: end.nx, nz: end.nz }));
  ok('a jetty on dry ground has no berth', I.homeJettySpecs(J, 1).flatMap((s) => D.dockBerths(s, () => 1)).length === 0);
  ok('nothing before the jetty is built', I.homeJettySpecs(null, 0).length === 0);
  const site = { id: 'kelp-steps', name: 'Kelp steps', x: 100, z: 50, a: 1.2, len: 14 };
  const bo = D.dockBerths(I.outpostJettySpec(site), sea);
  ok('an outpost jetty: a berth each side, ids for the save', bo.length === 2 && bo[0].id === 'op-kelp-steps:l' && bo[0].cleats.length >= 4);
  const r = I.outpostRect(site), on = (u, v) => I.rectHit(r, 100 + Math.sin(1.2) * u + Math.cos(1.2) * v, 50 + Math.cos(1.2) * u - Math.sin(1.2) * v);
  ok('an outpost jetty is solid to the boat on its deck only', on(7, 0) && on(13.9, 0.9) && !on(7, 1.4) && !on(15, 0) && !on(-4, 0));
  const sr = I.shoreDockRects({ x0: 0, z0: 0, dx: 0, dz: 1, len: 20, w: 2, head: 4, headW: 6 });
  ok('an island dock: walkway and wider head', sr.some((q) => I.rectHit(q, 0.9, 5)) && !sr.some((q) => I.rectHit(q, 2.5, 5)) && sr.some((q) => I.rectHit(q, 2.5, 18)) && !sr.some((q) => I.rectHit(q, 0, 21)));
}

// ── 7. cross-agent hooks: garden crops, rewards, eat, released fish ──
{
  const I = await import('../../integrate.js'), C = await import('../../cooking.js'), M = await import('../../modes.js'), F = await import('../../fight.js');
  ok('every garden crop mapped to the pantry is a pantry ingredient', Object.values(I.CROP_PANTRY).every((p) => C.PANTRY_BY[p]) && Object.keys(I.CROP_PANTRY).every((k) => HM.CROPS.some((c) => c.id === k)));
  const tp = I.cropsToPantry({ herbs: 3, mint: 2, tomato: 4, lime: 0 });
  ok('crops to the pantry: herbs and mint are herbs, tomatoes are tomatoes', tp.add.herbs === 5 && tp.add.tomato === 4 && tp.take.tomato === 4 && !tp.add.lime);
  const D0 = await import('../../people-data.js');
  ok('every reward is for a crew member', Object.keys(I.REWARDS).every((id) => D0.CREW.some((c) => c.id === id)));
  ok('the reward recipe exists', Object.values(I.REWARDS).filter((r) => r.recipe).every((r) => C.RECIPES.some((x) => x.id === r.recipe)));
  const g = {}; I.giveReward(g, 'hedra'); I.giveReward(g, 'tilda');
  ok('rewards: a sail kit and a recipe', g.dmg.kits.sail === 1 && g.cook.known.includes('smokedmullet'));
  ok('a crew member with no reward entry gives nothing', I.giveReward(g, 'nobody') === '');
  // every crew member's story ends in something real
  ok('every crew story reward is given by something', D0.CREW.every((c) => I.REWARDS[c.id]));
  // new rewards: each given once through the module (a fresh save), survives a JSON save and load
  const who = ['agnes', 'bram', 'maud', 'ansel', 'iwan', 'nell', 'peter'];
  const gg = { money: 5 }; const S = mkState(gg), msgs = []; S.g = gg;
  const store = {}; for (const id of who) store[id] = I.giveReward(gg, id);
  ok('the seven new rewards each tell what they give', who.every((id) => store[id].length > 20));
  const gh = JSON.parse(JSON.stringify(gg));
  ok('agnes: palm thatch in the home store', gh.home.mat.thatch === 10 && HM.migrateHome({ ...gh.home, v: 1 }).mat.thatch === 10);
  ok('bram: rope; nell: timber and ironwork (one home store)', gh.home.mat.rope === 4 && gh.home.mat.timber === 4 && gh.home.mat.iron === 2);
  ok('maud: the tin bread recipe is known', gh.cook.known.includes('tinbread') && C.cleanCook(gh.cook).known.includes('tinbread'));
  ok('ansel: flat baits in the tackle box', gh.tackle.n.sandworm === 6 && gh.tackle.n['hermit-crab'] === 3 && gh.tackle.own.includes('sandworm'));
  ok('iwan: the dip net and lamp, and fish oil', gh.tackle.gear['dip-net'] === true && gh.cook.goods.oil === 3);
  ok('peter: a cast net', gh.tackle.gear['cast-net'] === true);
  const T = await import('../../tackle.js');
  ok('a saved tackle box with the gifts is still valid', T.tackleOk(T.normalizeTackle(gh.tackle)) && T.normalizeTackle(gh.tackle).n.sandworm === 6);
  // a net already owned gives the small tackle instead
  const g2 = { tackle: T.normalizeTackle({ gear: { 'cast-net': true } }) }; I.giveReward(g2, 'peter');
  ok('a cast net already owned: a sabiki rig instead', g2.tackle.n.sabiki === 1);
  // coins: nothing worth more than 300
  const worth = (id) => { const R = I.REWARDS[id]; let v = 0; for (const [m, n] of Object.entries(R.mat || {})) v += (HM.MATERIALS[m].price || 0) * n; if (R.gear) v += T.NET_BY[R.gear].price; if (R.goods) v += (C.COOK.goods.oil || 0) * (R.goods.oil || 0); return v; };
  ok('no reward is worth more than 300 coins', who.every((id) => worth(id) <= 300), who.map((id) => id + ' ' + worth(id)).join(' '));
  // through the module: given once, also after a load
  const I2 = await import('../../integrate.js');
  const S3 = mkState({ people: { v: { got: ['agnes', 'maud', 'peter'] } } }); S3.save = () => true; S3.g.cook = C.emptyCook();
  const inst = I2.createIntegration({ state: S3, world: { islands: [] }, boat: {}, player: { say: (t) => msgs.push(t) } });
  ok('on creation the finished stories give their rewards once', S3.g.integ.rw.length === 3 && S3.g.home.mat.thatch === 10 && S3.g.cook.known.includes('tinbread') && S3.g.tackle.gear['cast-net']);
  S3.emit('people-reward', { id: 'agnes' }); await Promise.resolve(); S3.emit('load'); await Promise.resolve();
  ok('no reward is given twice', S3.g.home.mat.thatch === 10 && S3.g.integ.rw.length === 3);
  S3.g.people.v.got.push('nell'); S3.emit('people-reward', { id: 'nell' }); await Promise.resolve();
  const saved = JSON.parse(JSON.stringify(S3.g)), S4 = mkState(saved); S4.save = () => true;
  I2.createIntegration({ state: S4, world: { islands: [] }, boat: {}, player: { say() {} } }); S4.emit('load');
  ok('a new reward is given once and survives save and load', S4.g.home.mat.timber === 4 && S4.g.home.mat.iron === 2 && S4.g.integ.rw.includes('nell') && S4.g.home.mat.thatch === 10);
  // the tin bread and the garden recipes
  const r = C.RECIPE_BY.tinbread;
  ok('tin bread: ingredients the game has, a real fish, cooks at the home kitchen', r && Object.keys(r.extras).every((e) => C.PANTRY_BY[e] && C.COOK.pantry[e] > 0) && C.canCookAt(r, 'home') && C.fishFit(r, { speciesId: 'mojarra', weight: 1 }, 'fish') > 0);
  for (const crop of ['tomato', 'ginger', 'mango']) {
    const used = C.RECIPES.filter((x) => x.extras[crop]);
    ok(crop + ': a pantry ingredient with a price and a recipe', C.PANTRY_BY[crop] && C.COOK.pantry[crop] > 0 && used.length >= 1, used.map((x) => x.id).join());
    ok(crop + ': picking it from the garden fills the pantry', I.CROP_PANTRY[crop] === crop && C.canMake(used[0], { ...Object.fromEntries(Object.keys(used[0].extras).map((e) => [e, 1])) }, [{ speciesId: used[0].fish[0], weight: 1 }]));
  }
  const used = C.RECIPES.filter((x) => x.extras.tomato);
  const cc = C.emptyCook(); cc.pantry = { tomato: 1, herbs: 1 }; ok('the crop recipe is found by trying tomato and herbs on a snapper', C.matchRecipe('snapper', ['tomato', 'herbs'])?.id === 'tomatosnapper' && used.length);
  // 'eat': cooking's meal is what modes.eat takes
  const meal = C.mealOf(C.RECIPES.find((r) => r.str === 'medium'), 1);
  const ms = M.emptyMode('survival'); ms.food = 10; ms.water = 10;
  ok('eat: cooking\'s meal has the fields modes.js reads', ['food', 'water', 'rest', 'name'].every((k) => k in meal) && meal.food > 0);
  // the spear loophole: catch.js refuses release-only and aquarium species
  ok('release and aquarium species exist to guard', F.ruleOf('clownfish') === 'aquarium' && F.ruleOf('snapper') === 'keep');
}

// ── 6. the stuck villager: a goal in a cluster of obstacles is moved where a villager can stand ──
{
  const V = await import('../../villagers.js');
  const ring = [{ x: 0, z: 0, r: 1.5 }, { x: 1.6, z: 0.2, r: 0.8 }, { x: -1.4, z: 1.1, r: 0.9 }, { x: 0.3, z: -1.7, r: 0.7 }, { x: 0.9, z: 1.6, r: 0.6 }];
  const clearOf = (p) => ring.every((o) => Math.hypot(p.x - o.x, p.z - o.z) >= o.r + V.TUNE.clear - 1e-6);
  // the old rule (three passes, each circle in turn) can leave the goal inside another circle
  const oldRule = (p) => { for (let k = 0; k < 3; k++) for (const o of ring) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), rr = o.r + 0.5; if (d < rr && d > 1e-4) { p.x = o.x + dx / d * rr; p.z = o.z + dz / d * rr; } } return p; };
  let left = 0; for (let i = 0; i < 400; i++) if (!clearOf(oldRule({ x: Math.sin(i * 2.4) * (i % 9) * 0.3, z: Math.cos(i * 2.4) * (i % 7) * 0.35 }))) left++;
  ok('the old rule left goals inside the cluster (the cause)', left > 0, `${left} of 400`);
  let all = true; for (let i = 0; i < 200; i++) { const p = V.freeSpot({ x: Math.sin(i * 2.4) * (i % 7) * 0.4, z: Math.cos(i * 2.4) * (i % 5) * 0.5 }, ring); if (!clearOf(p)) { all = false; break; } }
  ok('freeSpot: every goal ends clear of every obstacle', all);
  ok('freeSpot: a clear goal is left where it is', (() => { const p = V.freeSpot({ x: 9, z: 9 }, ring); return p.x === 9 && p.z === 9; })());
  // walk the villager (the rule of updateVillage) from all round towards goals in the cluster: everyone arrives
  let worst = 0, fails2 = 0;
  for (let i = 0; i < 64; i++) {
    const tgt = V.freeSpot({ x: Math.sin(i) * 0.8, z: Math.cos(i * 1.7) * 0.8 }, ring), a = i * 0.39;
    const W = { x: tgt.x + Math.sin(a) * 9, z: tgt.z + Math.cos(a) * 9, best: 1e9, stuck: 0 }; let t = 0, arrived = false;
    for (; t < 30 && !arrived; t += 1 / 30) {
      const dx = tgt.x - W.x, dz = tgt.z - W.z, d = Math.hypot(dx, dz); let jumped = false;
      if (W.stuck > V.TUNE.stuckS) { W.x = tgt.x; W.z = tgt.z; W.stuck = 0; W.best = 0; jumped = true; }
      else if (d < 0.4 || d < W.best - 0.3) { W.best = d; W.stuck = 0; } else W.stuck += 1 / 30;
      if (jumped || d < 0.4) { arrived = true; break; }
      const st = Math.min(d, V.TUNE.walk / 30); W.x += dx / d * st; W.z += dz / d * st;
      for (const o of ring) { const ox = W.x - o.x, oz = W.z - o.z, rr = o.r + 0.3, q = ox * ox + oz * oz; if (q < rr * rr && q > 1e-8) { const s = Math.sqrt(q); W.x = o.x + ox / s * rr; W.z = o.z + oz / s * rr; } }
    }
    if (!arrived) fails2++; worst = Math.max(worst, t);
  }
  ok('villagers reach goals in a cluster of obstacles (walking, or put there when caught)', fails2 === 0, `slowest ${worst.toFixed(1)} s`);
  ok('no timer workaround left', !('indoorsAfter' in V.TUNE));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
