// Browser test of the activities: node --import ./tests/zone/on-index.mjs tests/world/activities.mjs [--only=pot,beach,...]
// Sets and checks a pot from the deck (E), beachcombs after a storm, and so on, in the real game; prints PASS / FAIL rows.
import { open } from '../zone/harness.mjs';
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
// With no --only, each section runs in its own page (a child process): sections change the save (a lobster left in the bag, the
// pocket, a bait ball), and run in one page they fail on each other's leftovers, not on the activities. Every check still runs.
const SECTIONS = ['pot', 'beach', 'debris', 'bird', 'frenzy', 'palm', 'camp'];
if (!only.length) {
  const { spawnSync } = await import('child_process'); let failed = 0;
  for (const s of SECTIONS) {
    console.log(`-- ${s}`);
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1], `--only=${s}`], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', timeout: 900000 });
    process.stdout.write((r.stdout || '').split('\n').filter((l) => !/^(ALL PASS|\d+ FAILED)$/.test(l)).join('\n'));
    if (r.status !== 0) { failed++; if (r.status === null) console.log(`FAIL section ${s} did not finish (${r.signal || 'timeout'})`); }
  }
  console.log(failed ? `${failed} section(s) FAILED` : 'ALL PASS');
  process.exit(failed ? 1 : 0);
}
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11');
await h.ev(() => { window.__tw.freeze = true; localStorage.clear(); window.__tw.activities.reload(); });

if (want('pot')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, W = tw.world, out = {};
    tw.state.g.money = 100;
    const M = await import('/activities.js'); let spot = null;   // a boat spot whose starboard side (3.2 m out, 1.3 m forward) is a good bottom
    for (let i = 0; i < 400 && !spot; i++) { const x = W.reef.x + (i % 20) * 6 - 60, z = W.reef.z + Math.floor(i / 20) * 5 - 50; if (W.groundAt(x, z) < -4 && M.potSpot(W.groundAt, x + 3.2, z + 1.3).ok && M.potSpot(W.groundAt, x, z).ok) spot = { x, z }; }
    out.spot = spot; B.position.set(spot.x, 0, spot.z); B.heading = 0; B.speed = 0; tw.advance(2);
    tw.state.g.time = 17 / 24 * 1200; tw.advance(0.1);
    P.setMode('crew'); tw.advance(1); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5);
    P.onNear(); out.prompt = P.prompt;
    out.depth = -W.groundAt(B.position.x + 3, B.position.z);
    const handled = P.onInteract(0); out.handled = handled; out.msg = P.message;
    out.pots = A.status().pots; tw.advance(1);
    const named = []; tw.scene.traverse((o) => { if (o.name === 'activity-pot' || o.name === 'activity-buoy') named.push([o.name, o.visible]); });
    out.meshes = named;
    // too soon
    P.onNear(); out.promptSoon = P.prompt; P.onInteract(0); out.msgSoon = P.message;
    // next day
    tw.state.g.day += 1; tw.state.g.time = 9 / 24 * 1200; tw.advance(0.2);
    P.onNear(); out.promptReady = P.prompt;
    const before = tw.state.g.bag.length + tw.state.g.hold.length;
    const lie = tw.boat.position.clone(); P.onInteract(0); A.keys.add('KeyE'); for (let i = 0; i < 100 && A.status().pots.length; i++) { tw.boat.position.x = lie.x; tw.boat.position.z = lie.z; tw.boat.speed = 0; tw.advance(0.1); }   /* she lies still over it while it comes up */ A.keys.delete('KeyE'); out.msgHaul = P.message; out.after = tw.state.g.bag.concat(tw.state.g.hold).filter((f) => f.method === 'trap').map((f) => f.name);
    out.potsAfter = A.status().pots.length; tw.advance(2.2);   /* (it stands on deck for a moment first) */
    out.meshesAfter = []; tw.scene.traverse((o) => { if (o.name === 'activity-pot') out.meshesAfter.push(o.name); });
    // the save carries the pot
    A.setPot(B.position.x + 3, B.position.z - 30); const saved = JSON.parse(JSON.stringify(tw.state.g)).activities;
    out.saved = saved.pots.length;
    return out;
  });
  ok(r.prompt === 'E set a pot over the side', 'on deck beside the cabin the prompt offers to set a pot', r.prompt);
  ok(r.handled && r.pots.length === 1 && r.pots[0].depth >= 3, 'E sets a pot in water deep enough', r.msg);
  ok(r.meshes.filter((m) => m[0] === 'activity-pot').length === 1 && r.meshes.filter((m) => m[0] === 'activity-buoy').length === 1, 'the pot and its buoy are drawn', r.meshes);
  ok(/haul|look at/.test(r.promptSoon) && /only a few hours/.test(r.msgSoon), 'the same day it is too soon', r.msgSoon);
  ok(r.promptReady === 'E haul the pot', 'the next day the prompt is to haul', r.promptReady);
  ok(r.potsAfter === 0 && /In the pot|comes up empty/.test(r.msgHaul), 'E hauls it', r.msgHaul);
  ok(r.meshesAfter.length === 0, 'the pot is gone from the water');
  ok(r.saved === 1, 'the save carries a pot that is down');
}

if (want('beach')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, P = tw.player, A = tw.activities, S = tw.state, W = tw.world, out = {};
    const { ISLANDS } = await import('/atlas.js'), home = ISLANDS.find((I) => I.id === 'home');
    const DAY = 1200, setAbs = (d) => { S.g.day = Math.floor(d) + 1; S.g.time = (d - Math.floor(d)) * DAY; };
    out.points = A.surveyNow(home);
    const pt = A.status; // (kept for the table)
    // before any storm: the start beach has a few finds
    setAbs(17.0); tw.advance(2.2); out.gen0 = S.g.activities.beach.gen.home | 0; out.start = A.findsOn(home).length;
    // the storm of day 17.3 to 17.6 (weather.at, read from the game clock) passes: jump past it
    out.sigmaMid = 0; for (let d = 17.2; d < 17.7; d += 0.01) out.sigmaMid = Math.max(out.sigmaMid, tw.weather.at(home.x, home.z, d * DAY).sigma);
    setAbs(17.8); tw.advance(2.2); out.gen1 = S.g.activities.beach.gen.home | 0; out.msg = P.message;
    for (let i = 0; i < 4 && !/storm has passed/.test(out.msg || ''); i++) { tw.advance(3.4); out.msg = P.message; }   // announcements queue (a frenzy can come first)
    out.finds = A.findsOn(home).length;
    // walk to the nearest find
    const list = A.findsOn(home), f = list[0], pts = [];
    P.setMode('walk', { x: f.x + 1.0, z: f.z, facing: 0 }); B(tw); tw.advance(1.5);
    function B(tw) { tw.boat.position.set(f.x + 60, 0, f.z + 60); }
    P.onNear(); out.prompt = P.prompt;
    const drawn = []; tw.scene.traverse((o) => { if (o.name.startsWith('activity-finds-')) drawn.push([o.name, o.count]); }); out.drawn = drawn;
    const before = [S.g.bag.length, Object.values(S.g.activities.pocket).reduce((a, b) => a + b, 0)];
    out.handled = P.onInteract(0); out.pickMsg = P.message;
    out.after = [S.g.bag.length, Object.values(S.g.activities.pocket).reduce((a, b) => a + b, 0)]; out.before = before;
    out.left = A.findsOn(home).length;
    // sell the pocket on the market's Shore tab
    S.g.activities.pocket = { corknetfloat: 3, lead: 0 }; const m0 = S.g.money;
    tw.market.unlockAll(); tw.market.open(); document.querySelector('.twm-groups [data-group="fishing"]')?.click(); const tabs = [...document.querySelectorAll('.twm-tabs button')].map((b) => b.textContent); out.tabs = tabs;   // Phase 14 (SH-03): Shore is in the Fishing group
    document.querySelector('.twm-tabs button[data-tab="shore"]').click(); const html = document.querySelector('.twm-body').innerHTML; out.shoreHasPocket = /Cork net float/.test(html);
    document.querySelector('[data-act="shore-sellall"]').click(); out.sold = S.g.money - m0; tw.market.close();
    out.reload = (() => { const g = JSON.parse(JSON.stringify(S.g)); return g.activities.beach.gen.home; })();
    return out;
  });
  ok(r.points > 100, 'the shore of Driftwood Key is surveyed for the wrack line', r.points);
  ok(r.gen0 === 0 && r.start >= 3, 'before any storm the beach has a few finds', [r.gen0, r.start]);
  ok(r.sigmaMid >= 0.55, 'the weather has a storm over the island on day 18 (game day 17.2 to 17.7)', r.sigmaMid);
  ok(r.gen1 === 1 && /storm has passed/.test(r.msg || '') && r.finds >= 6, 'after the storm passes the beach has new finds and says so', [r.gen1, r.finds, r.msg]);
  ok(/^E pick up /.test(r.prompt), 'walking up to a find, E offers to pick it up', r.prompt);
  ok(r.drawn.reduce((a, b) => a + b[1], 0) >= 5, 'finds are drawn on the sand', r.drawn);
  ok(r.handled && (r.after[0] + r.after[1] === r.before[0] + r.before[1] + 1) && r.left === r.finds - 1, 'E picks it up: it goes in the pocket or the bag, and is gone from the sand', r.pickMsg);
  ok(r.tabs.includes('Shore') && r.shoreHasPocket && r.sold === 3 * 4, 'the market Shore tab lists the pocket and sells it at the table price', r.sold);
}

if (want('debris')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, S = tw.state, out = {};
    const M = await import('/activities.js'); S.g.time = 10 / 24 * 1200;
    let d = null; const abs = M.absTime(S.g);
    for (let i = 0; i < 400 && !d; i++) { const x = 2600 + (i % 20) * 200, z = 800 + Math.floor(i / 20) * 200; const l = M.debrisNear(tw.world.groundAt, x, z, 150, abs).filter((q) => q.fade > 0.95); if (l.length) d = l[0]; }
    out.found = !!d; if (!d) return out;
    const kinds = {}; out.kind = d.kind;
    B.position.set(d.x + 60, 0, d.z); B.speed = 0; P.setMode('helm'); tw.advance(1); A.reload(); tw.advance(2.5);
    const vis = []; tw.scene.traverse((o) => { if ((o.name === 'activity-log' || o.name.startsWith('activity-under-')) && o.visible) vis.push(o.name); }); out.vis = vis;
    out.underCount = 0; tw.scene.traverse((o) => { if (o.name.startsWith('activity-under-') && o.visible) { const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) if (a[i * 16 + 13] > -9000) out.underCount++; } });
    B.position.set(d.x + 20, 0, d.z); tw.advance(2.5); out.msg = P.message; for (let i = 0; i < 4 && !/log|turtle/.test(out.msg || ''); i++) { tw.advance(3.4); out.msg = P.message; } out.boost = A.biteBoost(d.x, d.z); out.debrisStat = S.g.activities.stats.debris;
    return out;
  });
  ok(r.found, 'floating debris exists in open water at a game hour', r.kind);
  ok(r.vis.includes('activity-log'), 'the log is drawn', r.vis);
  ok(r.underCount >= 1 && (r.kind !== 'small' || r.underCount === 6) && (r.kind !== 'mahi' || r.underCount === 3), 'its fish or turtle are drawn with it', [r.kind, r.underCount]);
  ok(/log|turtle/.test(r.msg || '') && r.debrisStat >= 1, 'coming within sight says what is under it', r.msg);
  ok(r.kind === 'turtle' ? r.boost === 1 : r.boost < 1, 'fish under it bite faster', r.boost);
}

if (want('bird')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, out = {};
    B.position.set(3000, 0, 1200); B.speed = 0; P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-1.0, 2.0); tw.advance(0.5); tw.state.g.time = 10 / 24 * 1200;
    A.landBird(1, 0.2, 9999); tw.advance(0.5); out.msg = P.message; for (let i = 0; i < 4 && !/tired seabird/.test(out.msg || ''); i++) { tw.advance(3.4); out.msg = P.message; }
    tw.advance(3.2); const m = []; tw.scene.traverse((o) => { if (o.name === 'activity-bird') m.push(o); });
    out.bird = m.length === 1 && m[0].visible; out.ph = A.bird.ph;
    if (m[0]) { const p = m[0].position; out.pos = [p.x, p.y, p.z]; out.onBoat = m[0].parent === B.group; }
    // size and feet: the folded gull's own geometry (metres), and where its feet are against the rail data of the hull
    const RIG = (await import('/ship.js')).RIG, perchInfo = (tier) => {
      const mm = []; tw.scene.traverse((o) => { if (o.name === 'activity-bird') mm.push(o); }); const q = mm[0]; if (!q || !q.visible) return null;
      q.geometry.computeBoundingBox(); const bb = q.geometry.boundingBox, sc = q.scale.y, R = (B.deck && B.deck.rail) || RIG[0].deck.rail;
      const side = q.position.x > 0 ? 1 : -1, z = q.position.z; let i = 0; while (i < R.length - 2 && z > R[i + 1][0]) i++;
      const u = Math.max(0, Math.min(1, (z - R[i][0]) / (R[i + 1][0] - R[i][0]))), rx = R[i][1] + (R[i + 1][1] - R[i][1]) * u, ry = R[i][2] + (R[i + 1][2] - R[i][2]) * u;
      return { tier, len: +((bb.max.z - bb.min.z) * sc).toFixed(3), span: +((bb.max.x - bb.min.x) * sc).toFixed(3), high: +((bb.max.y - bb.min.y) * sc).toFixed(3), foot: +(q.position.y + bb.min.y * sc).toFixed(3), rail: +ry.toFixed(3), dx: +(Math.abs(q.position.x) - rx).toFixed(3), side };
    };
    out.perch = [perchInfo(0)];
    // every hull: buy it at the dock, take it out, and land a bird
    tw.state.g.money = 1e7; P.setMode('walk'); tw.advance(0.2);
    for (const tier of [1, 2, 3]) {
      B.position.set(tw.world.dock.x + 4, 0, tw.world.dock.zend - 2); const bought = tw.yard.buyTier(tier); tw.advance(0.3);
      B.position.set(3000, 0, 1200); B.speed = 0; P.setMode('crew'); tw.advance(1.5); tw.crew.standAt(-0.6, -1.7); tw.advance(0.5);
      A.landBird(tier % 2 ? 1 : -1, 0.3 + tier * 0.2, 9999); tw.advance(0.5); tw.advance(3.4);
      out.perch.push(perchInfo(tier) || { tier, none: true, bought: String(bought && bought.ok) });
    }
    return out;
  });
  ok(/tired seabird/.test(r.msg || ''), 'a tired seabird lands on the rail', r.msg);
  ok(r.bird && r.ph === 'perch' && r.onBoat, 'it perches on the boat', [r.ph, r.pos]);
  ok(r.pos && Math.abs(r.pos[0]) > 0.5 && Math.abs(r.pos[0]) < 1.6 && r.pos[1] > 0.6 && r.pos[1] < 1.8, 'on the rail: out at the side, above the deck', r.pos);
  ok(Array.isArray(r.perch) && r.perch.length === 4 && r.perch.every((q) => q && !q.none), 'a bird perches on the sloop, the cutter, the schooner and the three-master', r.perch);
  ok(r.perch.every((q) => q.len >= 0.35 && q.len <= 0.6 && q.high >= 0.15 && q.high <= 0.4), 'its world size is a gull\'s: 0.35 to 0.6 m long, 0.15 to 0.4 m tall', r.perch.map((q) => [q.len, q.high]));
  ok(r.perch.every((q) => q.span <= 0.3), 'perched, its wings are folded along the body (under 0.3 m across)', r.perch.map((q) => q.span));
  ok(r.perch.every((q) => Math.abs(q.foot - q.rail) <= 0.05), 'its feet are within 5 cm of the rail on every hull', r.perch.map((q) => [q.tier, q.foot, q.rail]));
  ok(r.perch.every((q) => Math.abs(q.dx) <= 0.05), 'and over the rail, not inboard of it', r.perch.map((q) => [q.tier, q.dx]));
}

if (want('frenzy')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, out = {};
    B.position.set(3000, 0, 1200); B.speed = 0; P.setMode('helm'); tw.advance(1);
    tw.schools.force({ x: 3000 + 500, z: 1200 - 500, age: 80, preds: { tuna: 3, dolphin: 2 } });
    for (let i = 0; i < 40 && !A.frenzy(); i++) tw.advance(1);
    out.frenzy = A.frenzy(); out.msg = P.message; out.status = tw.schools.status().live.map((b) => [b.boil, b.formed]);
    B.position.set(3000 + 490, 0, 1200 - 490); tw.advance(2.5); out.msg2 = P.message; for (let i = 0; i < 3 && !/You are in the frenzy/.test(out.msg2 || ''); i++) { tw.advance(3.4); out.msg2 = P.message; } out.stat = tw.state.g.activities.stats.frenzies;
    tw.schools.force(null);
    return out;
  });
  ok(!!r.frenzy && /boiling about .* to the north-east/.test(r.msg || ''), 'a boiling bait ball is announced with its direction', r.msg || r.status);
  ok(r.stat === 1 && /You are in the frenzy/.test(r.msg2 || ''), 'sailing to it counts as joining', r.msg2);
}

if (want('palm')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, S = tw.state, W = tw.world, out = {};
    out.palms = W.palms.length; A.reload(); tw.advance(2.5);
    const p = A.palmsOf('home')[0]; out.gathered = A.palmsOf('home').length;
    B.position.set(p.x + 40, 0, p.z + 40); P.setMode('walk', { x: p.x + 1.4, z: p.z, facing: 0 }); tw.advance(1);
    P.onNear(); out.prompt = P.prompt; const h0 = S.g.day;
    tw.advance(8); out.handled = P.onInteract(0); out.msg = P.message; out.pocket = { ...S.g.activities.pocket }; tw.advance(0.4);
    out.nuts = 0; tw.scene.traverse((o) => { if (o.name === 'activity-nuts') out.nuts = o.count; });
    P.onInteract(0); out.msg2 = P.message;
    S.g.day += 3; P.onInteract(0); out.msg3 = P.message; out.coconuts = S.g.activities.stats.coconuts;
    // another island: Palm Ring's palms are read from its loaded meshes
    const { ISLANDS } = await import('/atlas.js'), atoll = ISLANDS.find((I) => I.id === 'atoll');
    B.position.set(atoll.x - 500, 0, atoll.z + 100); P.setMode('helm'); tw.advance(40); A.reload(); tw.advance(4);
    out.atollLoaded = W.islands.find((r) => r.id === 'atoll').loaded; out.atollPalms = A.palmsOf('atoll').length;
    return out;
  });
  ok(r.palms > 10 && r.gathered === r.palms, 'the palms of Driftwood Key are known', [r.palms, r.gathered]);
  ok(r.prompt === 'E shake the palm', 'next to a palm E offers to shake it', r.prompt);
  ok(r.handled && /thump/.test(r.msg) && Object.keys(r.pocket).every((k) => /coconut/.test(k)), 'shaking drops coconuts into the pocket', r.msg);
  ok(r.nuts >= 1, 'coconuts are seen falling', r.nuts);
  ok(/Someone has shaken this palm lately/.test(r.msg2), 'the same palm gives nothing twice in a row', r.msg2);
  ok(/thump/.test(r.msg3) && r.coconuts >= 2, 'three days later it has fruit again', r.msg3);
  ok(!r.atollLoaded || r.atollPalms > 5, 'palms of another island are read from its loaded trees', [r.atollLoaded, r.atollPalms]);
}

if (want('camp')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, S = tw.state, W = tw.world, out = {};
    const { ISLANDS } = await import('/atlas.js'), home = ISLANDS.find((I) => I.id === 'home'), M = await import('/activities.js');
    S.g.activities = M.defaults(); A.reload(); A.surveyNow(home);
    // a beach spot at least 14 m from the camp fire
    const pts = M.shorePoints(W.groundAt, home).filter((q) => Math.hypot(q.x - W.fire.x, q.z - W.fire.z) > 14 && M.isBeach(W.groundAt, q.x, q.z) && !W.palms.some((p) => Math.hypot(p[0] - q.x, p[1] - q.z) < 6));
    out.beachSpots = pts.length; const q = pts[0];
    S.g.time = 19 / 24 * 1200; B.position.set(q.x + 50, 0, q.z + 50);
    P.setMode('walk', { x: q.x, z: q.z, facing: 0 }); tw.advance(1.5); (P.prompt = '', P.onNear()); out.promptNoWood = P.prompt;
    out.noWoodMsg = (P.onInteract(0), P.message);
    S.g.activities.pocket = { forkeddriftwood: 1, cedarslat: 1, corknetfloat: 2 }; (P.prompt = '', P.onNear()); out.promptWood = P.prompt;
    P.onInteract(0); out.litMsg = P.message; out.fire = !!S.g.activities.fire; out.fireDist = S.g.activities.fire ? Math.hypot(S.g.activities.fire.x - P.position.x, S.g.activities.fire.z - P.position.z) : -1; out.pocketLeft = { ...S.g.activities.pocket };
    tw.advance(0.5); out.drawn = []; tw.scene.traverse((o) => { if (o.name === 'activity-campfire' && o.visible) out.drawn.push(o.name); });
    { const { SHARED } = await import('/shared.js'), P3 = SHARED.lampPos.vec[3], C3 = SHARED.lampCol.vec[3], fx = S.g.activities.fire, cols = []; out.lampX = fx.x; out.lampZ = fx.z;
      for (let i = 0; i < 6; i++) { tw.sky.update(0.01, tw.camera.position); tw.advance(0.17); cols.push(+C3.x.toFixed(3)); }
      out.lamp = { w: +P3.w.toFixed(1), hold: !!(SHARED.lampHold && SHARED.lampHold[3]), d: +Math.hypot(P3.x - fx.x, P3.z - fx.z).toFixed(2), up: +(P3.y - W.groundAt(fx.x, fx.z)).toFixed(2), cols, lit: +SHARED.lamp.value.toFixed(2) }; }
    // Phase 14 (A-01, A-02): E at a fire opens the cook panel; its fire tab holds the story, sleep and a fish of your choice
    const C = tw.cooking, press = (act, id) => { const b = document.querySelector(`.twc-panel [data-act="${act}"]${id ? `[data-id="${id}"]` : ''}`); if (b) b.click(); return !!b; };
    (P.prompt = '', P.onNear()); out.promptStory = P.prompt;
    P.onInteract(0); out.panelStory = C.isOpen; out.storyBtn = press('fire-story'); out.story1 = P.message; tw.advance(3.6); out.story2 = P.message;
    S.g.bag.push({ id: 900, speciesId: 'snapper', name: 'Red snapper', length: 0.3, weight: 1, method: 'rod' }); (P.prompt = '', P.onNear()); out.promptCook = P.prompt;
    P.onInteract(0); out.bagOnOpen = S.g.bag.length; out.cookBtn = press('fire-cook', '900'); out.cookMsg = (document.querySelector('.twc-panel .twm-note') || {}).textContent || ''; out.bagAfterCook = S.g.bag.length;
    const day0 = S.g.day; out.promptSleep = press('fire-sleep') ? 'sleep' : ''; out.sleepMsg = P.message; out.day = [day0, S.g.day, +S.hour().toFixed(1)]; out.fireAfter = S.g.activities.fire; out.nights = S.g.activities.stats.nights;
    out.heard = S.g.activities.heard.length; out.fireAt = null;
    tw.advance(0.5); { const { SHARED } = await import('/shared.js'), P3 = SHARED.lampPos.vec[3]; out.lampAfter = { hold: !!(SHARED.lampHold && SHARED.lampHold[3]), w: +P3.w.toFixed(1), x: +P3.x.toFixed(1), z: +P3.z.toFixed(1) }; }
    out.drawnAfter = []; tw.scene.traverse((o) => { if (o.name === 'activity-campfire' && o.visible) out.drawnAfter.push(o.name); });
    // the next night a different story, by the camp fire of the home island
    S.g.time = 20 / 24 * 1200; P.setMode('walk', { x: W.fire.x + 1.5, z: W.fire.z, facing: 0 }); tw.advance(1); out.promptHome = P.prompt;
    tw.pressed.add('KeyE'); tw.advance(0.3); tw.pressed.delete('KeyE'); tw.advance(0.2);   // the real E: there the cook-fire interactable answers, not activities.js
    out.homePanel = C.isOpen && /Home kitchen|Campfire/.test(document.querySelector('.twc-panel').textContent); press('fire-story'); out.story3 = P.message;
    // rain: no fire
    S.g.activities.pocket = { forkeddriftwood: 2 }; P.setMode('walk', { x: q.x, z: q.z, facing: 0 }); tw.advance(1); tw.weather.force('storm', { instant: true }); tw.advance(3);
    out.rain = tw.weather.state.rain; P.onInteract(0); out.rainMsg = P.message; tw.weather.force(null);
    return out;
  });
  ok(r.beachSpots > 20, 'Driftwood Key has beaches away from the camp fire', r.beachSpots);
  ok(r.promptNoWood === 'E gather driftwood for a fire' && /needs 2 pieces of driftwood/.test(r.noWoodMsg), 'on a beach after dusk, without wood, it says what a fire needs', r.noWoodMsg);
  ok(r.promptWood === 'E light a campfire' && r.fire && /light it/.test(r.litMsg) && r.pocketLeft.corknetfloat === 2 && !r.pocketLeft.forkeddriftwood, 'with two pieces of driftwood E lights a fire and uses them', r.pocketLeft);
  ok(r.drawn.length === 1, 'the fire is drawn');
  ok(r.lamp && r.lamp.hold && r.lamp.w >= 4 && r.lamp.w <= 12 && r.lamp.d < 0.1 && r.lamp.up > 0.3 && r.lamp.up < 1.5, 'a lit fire has a warm light pool at the fire, a few metres wide, just above the sand', r.lamp);
  ok(r.lamp && new Set(r.lamp.cols).size >= 3 && Math.min(...r.lamp.cols) > 0, 'the light flickers', r.lamp && r.lamp.cols);
  ok(r.lampAfter && !r.lampAfter.hold && !(r.lampAfter.w > 0 && Math.abs(r.lampAfter.x - r.lampX) < 2 && Math.abs(r.lampAfter.z - r.lampZ) < 2), 'when the fire is out its light is gone', r.lampAfter);
  ok(r.fireDist > 1 && r.fireDist < 3, 'the fire is laid on the sand beside you, not under your feet', r.fireDist);
  ok(r.promptStory === 'E sit by the fire' && r.panelStory && r.storyBtn && /tells it by the fire/.test(r.story1) && r.story2.length > 20 && r.story2 !== r.story1, 'by the fire E opens the cook panel, and its fire tab tells the night\'s story, a line at a time', [r.promptStory, r.story1, r.story2]);
  ok(r.bagOnOpen === 1 && r.cookBtn && /You cook the red snapper/.test(r.cookMsg) && r.bagAfterCook === 0, 'with a fish in the bag, E takes none; picking it on the fire tab cooks it', r.cookMsg);
  ok(r.promptSleep === 'sleep' && r.day[1] === r.day[0] + 1 && r.day[2] === 6 && r.fireAfter === null && r.nights === 1, 'then E sleeps until 06:00 next morning and the fire is out', r.day);
  ok(r.drawnAfter.length === 0 && r.heard === 1, 'the fire is gone from the beach by morning');
  ok(/^E cook (at home|at the campfire)$/.test(r.promptHome) && r.homePanel && /tells it by the fire/.test(r.story3) && r.story3 !== r.story1, 'the camp fire on Driftwood Key opens the cook panel, which tells the next night\'s story', [r.promptHome, r.story3]);
  ok(/rain would put a fire out/.test(r.rainMsg), 'in heavy rain you cannot light a fire', [r.rain, r.rainMsg]);
}

ok(h.errors.length === 0, 'no console errors', h.errors.join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
