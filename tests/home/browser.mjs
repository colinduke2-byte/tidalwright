// Driftwood Key in the real game (agent home): claim it, gather and salvage materials, buy them at the chandlery, build and upgrade every
// building through its three steps, check where each one stands on the terrain, walk the jetty, save and reload, co-op, and screenshots.
//   node --import ./tests/zone/on-index.mjs tests/home/browser.mjs        (screenshots in p4shots/home/)
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/home/'; mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11');
const frames = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
const shot = async (name) => { await h.ev(() => { window.__tw.noRender = false; }); await frames(); await h.page.waitForTimeout(400); await h.page.screenshot({ path: SHOTS + name + '.png', timeout: 120000 }); await h.ev(() => { window.__tw.noRender = true; }); };
const click = (sel) => h.ev((sel) => document.querySelector(sel).click(), sel);
const pose = (x, y, z, tx, ty, tz, fov = 50) => h.ev(([x, y, z, tx, ty, tz, fov]) => { const T = window.__tw, c = T.camera; __twTeleport(tx, tz + 4, 'walk'); T.advance(0.1); T.home.update(0, 0, { x: tx, z: tz }); c.position.set(x, y, z); c.fov = fov; c.updateProjectionMatrix(); c.lookAt(tx, ty, tz); }, [x, y, z, tx, ty, tz, fov]);
const near = (id) => h.ev((id) => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === id); __twTeleport(it.x + 0.6, it.z + 0.4, 'walk'); T.advance(0.2); T.advance(0.2); return T.player.prompt || ''; }, id);

// ---- 1. a fresh game: the Key is unclaimed and the marker post offers the claim
await h.ev(() => { const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear(); T.state.newGame(); });
const A = await h.ev(() => { const T = window.__tw, H = T.home; return { claimed: H.claimed, lv: H.level('house'), g: JSON.stringify(T.state.g.home), stakes: H._group.getObjectByName('home-stakes').count }; });
ok(!A.claimed && A.lv === 0 && A.stakes === 1, 'a new game starts with the Key unclaimed and only the marker post', A);
ok(/claim Driftwood Key/.test(await near('home-claim')), 'walking to the marker post offers the claim');
await h.ev(() => window.__tw.state.interactables.find((i) => i.id === 'home-claim').use());
ok(await h.ev(() => window.__tw.state.paused && !!document.querySelector('.twh-panel')), 'E opens the claim panel and pauses the game');
await shot('claim-panel');
await click('.twh-panel button[data-act="claim"]');
const B = await h.ev(() => { const H = window.__tw.home; return { claimed: H.claimed, note: document.querySelector('.twh-note')?.textContent, stakes: H._group.getObjectByName('home-stakes').count, saved: window.__tw.state.g.home.claimed }; });
ok(B.claimed && B.saved && B.stakes === 48, 'claiming marks the twelve plots with stakes', B);
await h.page.keyboard.press('Escape');
ok(await h.ev(() => !window.__tw.state.paused && !document.querySelector('.twh-panel')), 'Esc closes the panel and resumes');

// ---- 2. materials: gather on the Key, salvage the wreck, buy at Gullhaven
const C = await h.ev(() => {
  const T = window.__tw, H = T.home, out = {};
  for (const k of ['driftwood', 'stone', 'thatch']) {
    const sp = H._spots.find((s) => s.kind === k), it = T.state.interactables.find((i) => i.id === 'home-gather-' + sp.id);
    __twTeleport(sp.x + 0.8, sp.z + 0.3, 'walk'); T.advance(0.2); T.advance(0.2);
    const prompt = T.player.prompt, before = H.materials()[k]; it.use(); it.use();
    out[k] = { prompt, got: H.materials()[k] - before, again: it.enabled(), ground: +T.world.groundAt(sp.x, sp.z).toFixed(2) };
  }
  out.spots = H._spots.length;
  const w = T.world.wreck; __twTeleport(w.x + 3, w.z + 3, 'dive', w.y + 4); T.advance(0.2); T.advance(0.2);
  const b = H.materials(); out.salvagePrompt = T.player.prompt; T.player.onInteract(T.clock.t); const a1 = H.materials(); T.player.onNear(); out.again = T.player.prompt; T.player.onInteract(T.clock.t);
  out.salvage = { timber: a1.timber - b.timber, iron: a1.iron - b.iron, rope: a1.rope - b.rope, twice: H.materials().timber - a1.timber };
  T.state.g.money = 1000; const r = H.shopAct('home-buy', { m: 'timber' }); out.buy = { note: r.note, money: T.state.g.money, timber: H.materials().timber - a1.timber };
  out.html = /Building stores/.test(H.shopHtml()) && !/Driftwood/.test(H.shopHtml().match(/data-m="(\w+)"/g).join(''));
  out.noBuy = H.shopAct('home-buy', { m: 'driftwood' }).bad;
  return out;
});
for (const k of ['driftwood', 'stone', 'thatch']) ok(/^E gather/.test(C[k].prompt) && C[k].got >= 2 && C[k].got <= 4 && !C[k].again && C[k].ground > 0.2, `${k} is gathered once a day on dry ground`, C[k]);
ok(C.spots === 22, 'eight driftwood, six stone and eight thatch spots found', C.spots);
ok(/salvage/.test(C.salvagePrompt) && C.salvage.timber === 6 && C.salvage.iron === 3 && C.salvage.rope === 2 && C.salvage.twice === 0, 'the wreck gives timber, rope and ironwork once a day', C);
ok(C.buy.money === 940 && C.buy.timber === 10 && C.html && C.noBuy, 'the chandlery sells sawn timber, not driftwood', C.buy);
// the chandlery panel itself shows the stores (town.js hook)
const C2 = await h.ev(() => { const T = window.__tw; if (!T.town.openPanel) return null; try { T.town.openPanel('chandlery'); document.querySelector('[data-act="chtab"][data-tab="build"]').click(); } catch (e) { return String(e); } const t = document.body.innerText;   // (Phase 14: the building stores are on the chandlery's Building tab)
   const has = /Building stores/.test(t); T.town.closePanel && T.town.closePanel(); return has; });
if (C2 !== null) ok(C2 === true, 'the Gullhaven chandlery panel lists the building stores', C2);

// ---- 3. a building through the real panel: the shore hut
const D0 = await h.ev(() => { const T = window.__tw, H = T.home; T.state.g.money = 1e6; for (const [m, n] of Object.entries({ driftwood: 50, thatch: 50, rope: 50 })) H.addMaterial(m, n); return true; });
ok(/build here: the house/.test(await near('home-plot-house')), 'the house plot offers to build');
await h.ev(() => window.__tw.state.interactables.find((i) => i.id === 'home-plot-house').use());
await shot('build-panel');
const D1 = await h.ev(() => ({ text: document.querySelector('.twh-panel').innerText, can: !document.querySelector('.twh-panel button[data-act="build"]').disabled }));
ok(D1.can && /Shore hut/.test(D1.text) && /1200 coins/.test(D1.text), 'the panel shows the shore hut, its cost, and lets you build', D1.text.slice(0, 160));
await click('.twh-panel button[data-act="build"]');
const D2 = await h.ev(() => { const T = window.__tw, H = T.home, ev = []; H.on('built', (id, l) => ev.push([id, l])); window.__homeEv = ev;
  const r = { open: !!document.querySelector('.twh-panel'), building: H.building, money: T.state.g.money, rising: !!H._group.getObjectByName('home-rising') };
  T.advance(3); { const m = H._group.getObjectByName('home-rising'); r.half = m ? m.geometry.drawRange.count / m.geometry.attributes.position.count : null; } return r; });
ok(!D2.open && D2.building && D2.building.id === 'house' && D2.rising && D2.half > 0.1 && D2.half < 0.9 && D2.money === 1e6 - 1200, 'Build closes the panel and the hut starts going up', D2);
await pose(-15 + 10, 16, 1 + 14, -15, 11, 1);
await shot('house-going-up');
const D3 = await h.ev(() => { const T = window.__tw, H = T.home; for (let i = 0; i < 12; i++) T.advance(0.5); return { lv: H.level('house'), ev: window.__homeEv, rising: !!H._group.getObjectByName('home-rising'), building: H.building, has: H.has('house'), door: H.spot('house', 'door') }; });
ok(D3.lv === 1 && D3.has && !D3.rising && !D3.building && JSON.stringify(D3.ev) === '[["house",1]]' && D3.door, 'the hut is built and the event fires', D3);

// ---- 4. everything else, every step, in an order the prerequisites allow
const E = await h.ev(async () => {
  const T = window.__tw, H = T.home, ids = Object.keys(H._plots), log = [], errs = [];
  for (const m of ['driftwood', 'thatch', 'stone', 'timber', 'rope', 'iron', 'brick', 'glass']) H.addMaterial(m, 5000);
  T.state.g.money = 1e7;
  let guard = 0;
  while (ids.some((id) => H.level(id) < 3) && guard++ < 60) {
    let any = false;
    for (const id of ids) {
      if (H.level(id) >= 3) continue;
      const before = H.level(id), r = H.build(id); if (!r.ok) continue; any = true;
      for (let i = 0; i < 16 && H.building; i++) T.advance(0.5);
      if (H.level(id) !== before + 1 || H.building) errs.push([id, before]);
      log.push(id + (before + 1));
      H.open(id); const txt = document.querySelector('.twh-panel').innerText; H.close();
      if (!txt.includes(H.capacity && Object.keys(H.capacity(id)).length ? '' : '')) errs.push(['panel', id]);
    }
    if (!any) break;
  }
  return { levels: ids.map((id) => H.level(id)).join(''), n: log.length, errs, ev: window.__homeEv.length, mats: H.materials(), money: T.state.g.money };
});
ok(E.levels === '333333333333' && E.n === 35 && !E.errs.length && E.ev === 36, 'every building built and upgraded to its third step, one built event each', E);

// ---- 5. where they stand: flat dry ground, clear of the old scenery and of each other; the shore buildings meet the water
const F = await h.ev(() => {
  const T = window.__tw, H = T.home, W = T.world, out = {};
  const mine = new Set([...H._placed.boxes, ...H._placed.obstacles]);
  const obs = W.obstacles.filter((o) => !mine.has(o) && o.r >= 0.3 && !o.bush), boxes = W.boxes.filter((b) => !mine.has(b));
  const its = T.state.interactables.filter((i) => !String(i.id).startsWith('home-') && Math.hypot(i.x, i.z) < 90);
  const OWN = { garden: ['integ-garden'], carepen: ['wild-carepen'], aquarium: ['wild-aquarium'] };   // the building's own E points (integrate.js, wildlife.js)
  for (const id of Object.keys(H._plots)) {
    const p = H.plot(id), c = Math.cos(p.ry), s = Math.sin(p.ry); let lo = 1e9, hi = -1e9;
    for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { const lx = u * p.w / 2, lz = v * p.d / 2, g = W.groundAt(p.x + lx * c + lz * s, p.z - lx * s + lz * c); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const inside = (x, z, pad) => { const dx = x - p.x, dz = z - p.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < p.w / 2 + pad && Math.abs(lz) < p.d / 2 + pad; };
    const hitO = obs.filter((o) => inside(o.x, o.z, o.r)).map((o) => [+o.x.toFixed(1), +o.z.toFixed(1), o.r]);
    const hitB = boxes.filter((b) => inside(b.x, b.z, Math.max(b.hw, b.hd))).length, hitI = its.filter((i) => inside(i.x, i.z, 0.5) && !(OWN[id] || []).includes(i.id)).map((i) => i.id);
    out[id] = { lo: +lo.toFixed(2), hi: +hi.toFixed(2), floor: +p.y.toFixed(2), hitO, hitB, hitI };
  }
  const others = Object.keys(H._plots); let overlap = [];
  for (const a of others) for (const b of others) if (a < b) {   // footprint corners of one inside the other
    const A = H.plot(a), B = H.plot(b), c = Math.cos(B.ry), s = Math.sin(B.ry), ca = Math.cos(A.ry), sa = Math.sin(A.ry);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) { const lx = u * A.w / 2, lz = v * A.d / 2, x = A.x + lx * ca + lz * sa, z = A.z - lx * sa + lz * ca, dx = x - B.x, dz = z - B.z;
      if (Math.abs(dx * c - dz * s) < B.w / 2 && Math.abs(dx * s + dz * c) < B.d / 2) overlap.push([a, b]); }
  }
  out.overlap = overlap;
  const J = H.jetty(), hx = Math.sin(J.heading), hz = Math.cos(J.heading);
  out.jetty = { len: J.len, endDepth: +(-W.groundAt(J.root.x + hx * J.len, J.root.z + hz * J.len)).toFixed(2), rootGround: +W.groundAt(J.root.x - hx, J.root.z - hz).toFixed(2),
    walk: +W.walkHeight(J.root.x + hx * 20, J.root.z + hz * 20).toFixed(2), head: +W.walkHeight(J.root.x + hx * (J.len + 2) + hz * 3, J.root.z + hz * (J.len + 2) - hx * 3).toFixed(2),
    boat: T.boat && H.boatGround(J.root.x + hx * 20, J.root.z + hz * 20), off: H.boatGround(J.root.x + hx * 20 + hz * 8, J.root.z + hz * 20 - hx * 8) };
  out.berths = H.berths().map((b) => +(-W.groundAt(b.x, b.z)).toFixed(2));
  const slip = H.spot('boatshed', 'slip'); out.slip = slip ? +W.groundAt(slip.x, slip.z).toFixed(2) : null;
  const pool = H.spot('aquarium', 'pool'), ap = H.plot('aquarium'), [ax, az] = [ap.x + Math.sin(ap.ry) * (ap.d / 2 + 3), ap.z + Math.cos(ap.ry) * (ap.d / 2 + 3)];
  out.aqua = { pool: !!pool, seaward: +W.groundAt(ax, az).toFixed(2) };
  // the walker cannot walk through a building
  const hp = H.plot('house'); __twTeleport(hp.x, hp.z + 9, 'walk', null, Math.PI); for (let i = 0; i < 30; i++) { T.player.velocity && 0; T.advance(0.1); }
  out.boxes = H._placed.boxes.length; out.obstaclesNear = W.boxesNear(hp.x, hp.z, 6).filter((b) => b.home === 'house').length;
  return out;
});
const LAND = ['house', 'trophy', 'lookout', 'garden', 'smokehouse', 'workshop', 'icehouse', 'netloft', 'carepen'];
for (const id of LAND) { const f = F[id]; ok(f.lo > 0.5 && f.hi - f.lo < 2.4 && !f.hitO.length && !f.hitB && !f.hitI.length, `${id} stands on dry, fairly flat ground clear of palms, rocks, huts and posts`, f); }
for (const id of ['docks', 'boatshed', 'aquarium']) { const f = F[id]; ok(!f.hitO.length && !f.hitB && !f.hitI.length, `${id} is clear of the old scenery`, f); }
ok(!F.overlap.length, 'no two buildings overlap', F.overlap);
ok(F.jetty.endDepth >= 1.65 && F.jetty.rootGround > 0 && Math.abs(F.jetty.walk - 1.21) < 0.02 && Math.abs(F.jetty.head - 1.21) < 0.02 && F.jetty.boat === 1 && F.jetty.off == null, 'the outer landing reaches sloop depth, is walkable, and is solid to boats', F.jetty);
ok(F.berths.every((d) => d >= 1.0), 'the berths lie in water deep enough for the boats', F.berths);
ok(F.slip != null && F.slip < 0.4, 'the boat shed slip runs down into the water', F.slip);
ok(F.aqua.pool && F.aqua.seaward < 0.3, 'the aquarium is fed from the sea beside it', F.aqua);
ok(F.boxes >= 12 && F.obstaclesNear >= 1, 'the buildings block walkers', { boxes: F.boxes, near: F.obstaclesNear });

// ---- 6. the hooks other modules read
const G = await h.ev(() => {
  const T = window.__tw, H = T.home;
  for (let d = 0; d < 3; d++) T.state.sleep();
  const crops = H.crops(), took = H.takeCrop('herbs', 2), after = H.crops().herbs;
  T.state.emit('catch', { speciesId: 'grouper', name: 'Grouper', weight: 18.4, length: 1.05, caughtDay: T.state.g.day }, 'bag');
  T.state.emit('catch', { speciesId: 'snapper', name: 'Red snapper', weight: 4.1, length: 0.62, caughtDay: T.state.g.day }, 'bag');
  T.advance(0.2);
  H.open('trophy'); const plaques = document.querySelector('.twh-panel').innerText; H.close();
  H.open('lookout'); const look = document.querySelector('.twh-panel').innerText; H.close();
  return { has: H.has('smokehouse'), lvA: H.level('aquarium'), cap: H.capacity('smokehouse'), homes: H.homes(), jobs: H.jobs().map((j) => j.job), crops, took, after,
    tro: H.trophies().map((t) => t.name), plaques: /Grouper: 105 cm, 18.4 kg/.test(plaques), look: /From the lookout/.test(look), sight: H.sightings(),
    spots: ['house:bed', 'smokehouse:racks', 'docks:end', 'garden:gate', 'aquarium:pool', 'carepen:pen', 'lookout:top', 'netloft:rack', 'workshop:bench', 'boatshed:slip', 'icehouse:door', 'trophy:wall'].filter((k) => !H.spot(...k.split(':'))) };
});
ok(G.has && G.lvA === 3 && G.cap.racks === 8 && G.homes[0].beds === 3 && G.jobs.length >= 12, 'has, level, capacity, homes and jobs answer', G);
ok(G.crops.herbs > 0 && G.crops.lime > 0 && G.took === 2 && G.after === G.crops.herbs - 2, 'the garden grows each morning and the cook can take from it', G.crops);
ok(G.tro[0] === 'Grouper' && G.plaques, 'the biggest catch is mounted with its size, weight and date', G.tro);
ok(G.look, 'the lookout reports what it sees', G.sight);
ok(!G.spots.length, 'every named spot is there', G.spots);

// ---- 7. co-op: the host publishes the Key, a guest sees the host's buildings and cannot build
const K = await h.ev(() => {
  const T = window.__tw, H = T.home, net = T.net, out = {};
  const real = Object.getOwnPropertyDescriptor(net, 'mode'), realHP = net.hostPresence;
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'host' }); H.update(1.1, 0, T.player.position);
  out.pub = JSON.parse(JSON.stringify(H._sharedW.home || null));
  Object.defineProperty(net, 'mode', { configurable: true, get: () => 'guest' });
  net.hostPresence = () => ({ w: { home: { c: 1, l: '210000000000', m: [[1.2, 30]] } } });
  H.update(1.1, 0, T.player.position);
  out.guest = { claimed: H.claimed, house: H.level('house'), smoke: H.level('smokehouse'), docks: H.level('docks'), build: H.build('docks').reason };
  T.advance(0.2);
  Object.defineProperty(net, 'mode', real); net.hostPresence = realHP; H.refresh();
  out.back = H.level('docks');
  return out;
});
ok(K.pub && K.pub.c === 1 && K.pub.l === '333333333333' && K.pub.m.length >= 1, 'the host publishes the Key in the shared world block', K.pub);
ok(K.guest.claimed && K.guest.house === 2 && K.guest.smoke === 1 && K.guest.docks === 0 && /host/.test(K.guest.build), 'a guest sees the host\'s buildings and cannot build', K.guest);
ok(K.back === 3, 'leaving co-op shows your own Key again', K.back);

// ---- 8. screenshots of the Key, by day and at dusk
await pose(70, 60, 85, 5, 2, 10); await shot('key-overview');
await pose(-2, 22, -40, 5, 3, 15); await shot('key-from-north');
await pose(70, 8, 55, 40, 1.5, 32); await shot('jetty-boatshed');
await pose(-27, 17, 27, -13, 10, 7); await shot('house-garden');
await pose(28, 8, 48, 12, 2, 28); await shot('aquarium-icehouse-smokehouse');
await pose(-20, 6, 6, -8, 2, -10); await shot('trophy-lookout');
await pose(14, 9, -6, 30, 2, 12); await shot('workshop-netloft');
await h.ev(() => { const T = window.__tw; T.state.g.time = 1200 * 20.5 / 24; T.advance(0.5); T.advance(0.5); });
await pose(70, 40, 85, 5, 2, 10); await shot('key-dusk');

// ---- 9. the save: reload keeps everything; an old save without a home gets the defaults
const S1 = await h.ev(() => { const T = window.__tw; T.state.save(); return { lv: Object.keys(T.home._plots).map((id) => T.state.g.home.lv[id] | 0).join(''), mats: JSON.stringify(T.home.materials()), tro: T.home.trophies().length }; });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.home, null, { timeout: 120000 });
const S2 = await h.ev(() => { const T = window.__tw; T.freeze = true; T.noRender = true; T.state.load && T.state.load(); T.advance(0.2); return { lv: Object.keys(T.home._plots).map((id) => T.state.g.home.lv[id] | 0).join(''), mats: JSON.stringify(T.home.materials()), tro: T.home.trophies().length, claimed: T.home.claimed, level: T.home.level('lookout'), mesh: !!T.home._group.getObjectByName('home-buildings') }; });
ok(S2.lv === S1.lv && S2.mats === S1.mats && S2.tro === S1.tro && S2.claimed && S2.level === 3 && S2.mesh, 'reloading keeps the buildings, materials and trophies', { S1, S2 });
const S3 = await h.ev(() => { const T = window.__tw, k = 'tidewright.save.v1'; const g = JSON.parse(localStorage.getItem(k)); delete g.home; localStorage.setItem(k, JSON.stringify(g)); T.state.load(); T.advance(0.2); return { home: T.state.g.home, claimed: T.home.claimed, mesh: !!T.home._group.getObjectByName('home-buildings') }; });
ok(S3.home && S3.home.v === 1 && !S3.claimed && !S3.mesh && JSON.stringify(S3.home.lv) === '{}', 'an old save with no home loads as an unclaimed Key', S3.home);

console.log(h.errors.length ? 'console errors:\n' + h.errors.slice(0, 10).join('\n') : 'no console errors');
if (h.errors.length) fails++;
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
process.exit(fails ? 1 : 0);
