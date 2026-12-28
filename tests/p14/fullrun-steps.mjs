// The route of tests/p14/fullrun.mjs: one step per part of a session. Each step is { id, title, run(C) }. C.G is the game
// (fullrun-lib.mjs: keys, clicks, what the player reads), C.ok(name, cond, info) is a check, C.note(text) goes in the table.
// Checks look at what happened (coins, the bag, the save, where she is), never at exact wording, so that the route still
// holds when the text of a prompt or a panel changes. A prompt is matched by a loose pattern.

const at = (G, label) => G.ev((l) => { window.__fr.F.label = l; }, label);

// ---- 1. a new game ---------------------------------------------------------------------------------------------------
async function newGame(C) {
  const { G, ok } = C;
  const title = await G.ev(() => ({ onTitle: window.__tw.menu.onTitle, cont: [...document.querySelectorAll('.twm .twm-btn')].some((b) => /^Continue/.test(b.textContent.trim())), frozen: window.__tw.freeze === true, day: window.__tw.state.g.day }));
  ok('the title screen is up, with no Continue in an empty browser', title.onTitle && !title.cont && title.frozen, JSON.stringify(title));
  ok('New game takes a real click', await G.clickText('.twm', /^New game/));
  ok('the character maker opens', await G.until((T) => !!T.charLooks?.isOpen, 5));
  ok('Set sail takes a real click', await G.click('.twk-panel [data-act="done"]'));
  ok('the guide is offered', await G.until((T) => T.firstHour.offering, 20));
  const s = await G.ev(() => { const T = window.__tw, g = T.state.g; return { money: g.money, day: g.day, mode: T.player.mode, tier: g.yard ? g.yard.tier | 0 : 0, key: T.state.saveKey, look: !!g.char }; });
  ok('a new game: day 1, at the helm of the first boat, a look chosen', s.day === 1 && s.mode === 'helm' && s.tier === 0 && s.look, JSON.stringify(s));
  C.start = s;
}

// ---- 2. the guided first hour, with the game's own keys ---------------------------------------------------------------
async function firstHour(C) {
  const { G, ok } = C;
  const step = () => G.ev(() => window.__tw.firstHour.step);
  const hint = () => G.ev(() => window.__tw.firstHour.hint);
  const leaves = (id, maxS = 60) => G.ev(([id, maxS]) => window.__fr.until((T) => T.firstHour.step !== id, maxS), [id, maxS]);
  const holdUntilLeaves = async (key, id, maxS) => { await G.keys([key]); const r = await leaves(id, maxS); await G.keys([]); return r; };
  if (!(await G.ev(() => window.__tw.firstHour.offering))) { ok('the guide is still offered after a reload', false, await step()); return; }
  ok('"Show me the ropes" takes a real click', await G.click('.twfh-offer [data-fh="guided"]'));
  await G.tick(0.5);
  ok('the first step is steering', await step() === 'steer', await hint());

  await at(G, 'hour: steer, trim, tack');
  const steerKey = await G.ev(() => (window.__tw.boat.twa > 0 ? 'KeyD' : 'KeyA'));
  let moved = await holdUntilLeaves(steerKey, 'steer', 40) || await holdUntilLeaves(steerKey === 'KeyA' ? 'KeyD' : 'KeyA', 'steer', 40);
  ok('steer: A and D bring the wind on her side', moved && await step() === 'trim', await hint());
  moved = false;
  for (const key of ['KeyS', 'KeyW', 'KeyS', 'KeyW']) { if (await step() !== 'trim') { moved = true; break; } moved = await holdUntilLeaves(key, 'trim', 6) || await leaves('trim', 10); if (moved) break; }
  ok('trim: W and S get her to 3 knots on a reach', moved && await step() === 'tack', await hint());
  const upKey = await G.ev(() => (window.__tw.boat.twa > 0 ? 'KeyA' : 'KeyD'));
  moved = await holdUntilLeaves(upKey, 'tack', 30) || await holdUntilLeaves(upKey === 'KeyA' ? 'KeyD' : 'KeyA', 'tack', 30);
  ok('tack: she goes through the wind onto the other side', moved && await step() === 'anchor', await hint());

  // anchor: sailing to a shallow patch is waiting, so she is stopped over 8 to 30 m of water; the key is the player's
  await at(G, 'hour: anchor and fish');
  const spot = await G.ev(() => { const T = window.__tw, W = T.world, b = T.boat; const d = (x, z) => -W.groundAt(x, z);
    if (!(d(b.position.x, b.position.z) >= 6 && d(b.position.x, b.position.z) <= 30)) { let best = null;
      for (let r = 60; r < 900 && !best; r += 20) for (let a = 0; a < 6.28 && !best; a += 0.3) { const x = b.position.x + Math.sin(a) * r, z = b.position.z + Math.cos(a) * r; if (d(x, z) >= 8 && d(x, z) <= 25) best = { x, z }; }
      if (best) b.position.set(best.x, 0, best.z); }
    b.speed = 0; return { depth: d(b.position.x, b.position.z) }; });
  await G.press('KeyX');
  ok('anchor: X drops it and it holds', await leaves('anchor', 60) && await step() === 'rod', `${spot.depth.toFixed(1)} m; ${await hint()}`);
  await G.press('Digit2');
  ok('rod: 2 takes the rod', await leaves('rod', 20) && await step() === 'cast');
  await G.ev(() => { window.__tw.fishing.debug.fastBite = true; });   // the wait for a bite only (2.6 s in place of up to 60); the strike and the fight are the game's
  await G.page.mouse.move(640, 300); await G.leftDown(); await G.tick(0.7); await G.page.mouse.up(); await G.tick(0.3);
  ok('cast: holding and letting go of the mouse casts', await leaves('cast', 20) && await step() === 'catch', await G.ev(() => window.__tw.fishing.state));
  C.caught = await catchFish(G, async () => (await step()) !== 'catch', 600);
  ok('catch: striking and reeling lands a fish', C.caught.done && await step() === 'weigh', JSON.stringify(C.caught));
  await G.ev(() => { window.__tw.fishing.debug.fastBite = false; });
  if (await G.ev(() => window.__tw.player.tool === 'rod')) await G.press('Digit2');
  await G.press('KeyX');
  ok('weigh: X raises the anchor', await leaves('weigh', 60) && await step() === 'dock', await hint());

  await at(G, 'hour: dock and sell');
  const al = await G.alongside('home:l');
  ok('dock: alongside the home jetty the game offers to moor', al === 'ready', al);
  const mp = await G.prompt();
  await G.press('KeyE');
  ok('dock: E moors her', await leaves('dock', 20) && await step() === 'sell' && await G.ev(() => !!window.__tw.docking.moored), `prompt "${mp}"`);
  const st = await G.standAt('market');
  ok('sell: at the stall the prompt offers the market', st && /market/i.test(st.prompt), JSON.stringify(st));
  const m0 = await G.ev(() => window.__tw.state.g.money);
  await G.press('KeyE');
  ok('sell: E opens the market', await G.ev(() => !!window.__tw.market.isOpen));
  const sold = (await G.click('[data-act="sell-all"]') && (await G.tick(0.1), await G.click('[data-act="confirm-all"]'))) || await G.click('[data-act="sell-one"]');
  await G.tick(0.3);
  const m1 = await G.ev(() => ({ money: window.__tw.state.g.money, sold: window.__tw.state.g.stats.sold | 0 }));
  ok('sell: the first fish is sold for coins', sold && m1.money > m0 && m1.sold > 0 && await leaves('sell', 20), `${m0} to ${m1.money} coins`);
  await G.press('Escape');
  ok('sell: Esc closes the market', await G.ev(() => !window.__tw.market.isOpen));

  // mark Gullhaven on the map: M, two clicks to read where the map is looking, then a click on the town
  await at(G, 'hour: map, Gullhaven, yard, dive, journal');
  await G.press('KeyM');
  ok('mark: M opens the map', await G.ev(() => !!window.__tw.map.isOpen));
  await G.press('Digit0', 0.6);
  const box = await G.ev(() => { const c = [...document.querySelectorAll('canvas')].find((e) => e !== window.__tw.renderer.domElement && e.offsetParent && e.width > 200); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let marked = false;
  if (box) {
    const p1 = { x: box.x + box.w * 0.3, y: box.y + box.h * 0.3 }, p2 = { x: box.x + box.w * 0.7, y: box.y + box.h * 0.7 };
    await G.page.mouse.click(p1.x, p1.y); await G.tick(0.1); const w1 = await G.ev(() => window.__tw.state.g.waypoint);
    await G.page.mouse.click(p2.x, p2.y); await G.tick(0.1); const w2 = await G.ev(() => window.__tw.state.g.waypoint);
    const town = await G.ev(() => { const t = window.__tw.town.layout || window.__tw.town.computeLayout(); return { x: t.centre.x, z: t.centre.z }; });
    if (w1 && w2 && w2.x !== w1.x && w2.z !== w1.z) {
      const sx = (p2.x - p1.x) / (w2.x - w1.x), sz = (p2.y - p1.y) / (w2.z - w1.z);
      await G.page.mouse.click(p1.x + (town.x - w1.x) * sx, p1.y + (town.z - w1.z) * sz);
      marked = await leaves('mark', 10);
    }
  }
  ok('mark: a click on Gullhaven sets the waypoint there', marked && await step() === 'gull', JSON.stringify(await G.ev(() => window.__tw.state.g.waypoint)));
  await G.press('Escape');
  ok('mark: Esc closes the map', await G.ev(() => !window.__tw.map.isOpen));

  // Gullhaven: cast off with the game's key, then the 3.7 km sail is skipped: she is put alongside the quay
  await G.ev(() => { const T = window.__tw; if (T.player.mode !== 'helm') T.player.setMode('helm'); T.advance(0.2); });
  const cp = await G.prompt();
  await G.keys(['KeyE']); const off = await G.until((T) => !T.docking.moored, 8); await G.keys([]);
  ok('gull: at the helm of a moored boat, holding E casts off', off, `prompt "${cp}"`);
  const aq = await G.alongside('gull:r');
  ok('gull: alongside the Gullhaven quay the game offers to moor', aq === 'ready', aq);
  await G.press('KeyE');
  ok('gull: E moors her at the quay', await leaves('gull', 20) && await step() === 'yard');
  ok('yard: the gifts are given once', await G.ev(() => window.__tw.firstHour.record.gifts === 1));
  const town = await G.ev(() => { const t = window.__tw.town.layout; return { x: t.centre.x, z: t.centre.z }; });
  const sy = await G.standAt(/^shipwright/, town);
  ok('yard: at the shipwright the prompt offers the shipyard', sy && /shipyard|shipwright/i.test(sy.prompt), JSON.stringify(sy));
  await G.press('KeyE');
  ok('yard: E opens the shipyard', await leaves('yard', 20) && await step() === 'dive' && await G.ev(() => !!window.__tw.yard.isOpen));
  await G.press('Escape');
  ok('yard: Esc closes it', await G.ev(() => !window.__tw.yard.isOpen));
  await G.ev(() => { const T = window.__tw, W = T.world, b = T.docking.berths().find((x) => x.id === 'gull:r'); T.player.setMode('swim'); if (!b) return;
    const am = (b.a0 + b.a1) / 2;
    for (let d = 4; d <= 40; d += 2) for (const sg of [1, -1]) { const x = b.ox + b.ax * am + b.nx * d * sg, z = b.oz + b.az * am + b.nz * d * sg;
      if (-W.groundAt(x, z) > 3) { T.player.position.set(x, 0, z); return; } } });
  const dived = await holdUntilLeaves('KeyC', 'dive', 20);
  ok('dive: C dives', dived && await step() === 'journal', await G.ev(() => window.__tw.player.mode));
  await G.hold('Space', (T) => T.player.mode === 'swim' && T.player.position.y > -0.6, 20);
  await G.press('KeyJ');
  ok('journal: J opens it and the first hour is done', await G.until((T) => T.firstHour.record.done === true, 10));
  await G.press('Escape');
  const end = await G.ev(() => ({ hint: window.__tw.firstHour.hint, step: window.__tw.firstHour.step, gifts: window.__tw.firstHour.record.gifts, journal: !!window.__tw.journal.isOpen }));
  ok('after the last step there is no hint left and the journal is closed', !end.hint && end.step === null && end.gifts === 1 && !end.journal, JSON.stringify(end));
  // back aboard, the way the game offers it: swim to her and E
  ok('back aboard from the water with E', await boardFromWater(C));
}

/** Rod fishing as a player does it: cast when idle, click when the float goes under, reel while the line is in the green
 *  and let go while the fish runs. done(): the caller's own test that a fish came aboard. */
async function catchFish(G, done, maxS = 240) {
  let down = false, heldOk = 0, heldNo = 0, last = null; const seen = [];
  const mouse = async (on) => { if (on !== down) { if (on) { if (await G.leftDown()) heldOk++; else heldNo++; } else await G.page.mouse.up(); down = on; } };
  const t0 = await G.ev(() => window.__tw.clock.t);
  let t = t0, casts = 0, ok = false, gaffs = 0;
  while (t - t0 < maxS) {
    if (await done()) { ok = true; break; }
    const F = last = await G.ev(() => { const f = window.__tw.fishing, e = f.debug.events || []; return { s: f.state, run: !!f.debug.fishRun, T: +(+f.debug.tension || 0).toFixed(2), t: window.__tw.clock.t, ev: e.slice(-4).join(','), held: !!window.__tw.player.mouse.held, msg: window.__tw.player.message || '' }; });
    t = F.t; if (seen[seen.length - 1] !== F.s) seen.push(F.s);
    if (F.s === 'idle') { await mouse(false); await G.page.mouse.move(640, 300); await mouse(true); await G.tick(0.7); await mouse(false); await G.tick(0.3); casts++; }
    else if (F.s === 'bite') { await mouse(false); await mouse(true); await G.tick(0.1); }
    else if (F.s === 'fight' && /(^|,)gaff$/.test(F.ev)) { await mouse(false); await G.page.keyboard.press('KeyF'); gaffs++; await G.tick(1); }   // a big fish beside the boat: F gaffs it (or takes the leader)
    else if (F.s === 'fight') { await mouse(!(F.run || F.T > 0.85)); await G.tick(0.25); }
    else { await mouse(false); await G.tick(0.4); }
  }
  await mouse(false);
  return { done: ok, casts, gaffs, gameS: Math.round(t - t0), states: seen.slice(-12).join('>'), mouse: `${heldOk} holds taken, ${heldNo} not`, last };
}

/** From the water beside her: swim to the boat until the game offers to board, then E. */
async function boardFromWater(C) {
  const { G } = C;
  await G.ev(() => { const T = window.__tw, b = T.boat; if (T.player.mode !== 'swim' && T.player.mode !== 'dive') T.player.setMode('swim', { x: b.position.x + 3, z: b.position.z }); else T.player.position.set(b.position.x + Math.cos(b.heading) * 3, T.player.position.y, b.position.z - Math.sin(b.heading) * 3); T.advance(0.3); });
  let p = '';
  for (let k = 0; k < 40; k++) {
    p = await G.prompt();
    if (/board|climb/i.test(p)) break;
    await G.ev((k) => { const T = window.__tw, b = T.boat, a = k * 0.7, r = 1.2 + (k % 5) * 0.5; T.player.position.x = b.position.x + Math.sin(a) * r; T.player.position.z = b.position.z + Math.cos(a) * r; T.player.position.y = Math.min(T.player.position.y, -0.2); T.advance(0.2); }, k);
  }
  if (!/board|climb/i.test(p)) { C.note(`no boarding prompt in the water beside her (last prompt "${p}")`); return false; }
  await G.press('KeyE');
  return G.until((T) => T.player.mode === 'helm' || T.player.mode === 'crew', 15);
}


// ---- things a player does in more than one step ------------------------------------------------------------------------
/** What is on screen when a check fails: the visible buttons of a panel, for the log. */
const dom = (G, sel = 'button', n = 40) => G.ev(([sel, n]) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).slice(0, n).map((e) => `${[...e.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.name.slice(5) + '=' + a.value).join(' ')}${e.disabled ? ' [off]' : ''} "${e.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)}"`).join(' ; '), [sel, n]);
/** Esc until no panel is up (one Esc closes a panel; with nothing open it would bring up the pause menu, so it is not pressed then). */
async function closePanels(G) {
  for (let k = 0; k < 5; k++) {
    const st = await G.stuck(); if (!st.open.length && !st.paused) return true;
    if (st.open.length === 1 && st.open[0] === 'menu') { if (!(await G.clickText('.twm', /^Resume/))) await G.press('Escape'); }
    else await G.press('Escape');
    await G.tick(0.2);
  }
  const st = await G.stuck(); return !st.open.length && !st.paused;
}
/** The pause menu (Esc), then a real click on the entry whose text starts with the pattern. */
async function pauseMenu(G, re) {
  await closePanels(G);
  await G.press('Escape');
  if (!(await G.ev(() => window.__tw.menu.isOpen))) return false;
  return G.clickText('.twm', re);
}
/** The purse is topped up with the demo's own pause-menu entry ("Add 100,000 test coins"): earning it by fishing is waiting. */
async function fund(C) {
  const { G, ok } = C, m0 = await G.ev(() => window.__tw.state.g.money);
  await pauseMenu(G, /^\u0000/);   // the pause menu, nothing clicked: the entry shows only with the test tools on (menu.js), as Alt+Shift+C there turns them
  if (!(await G.ev(() => localStorage.getItem('tidewright.testtools') === '1'))) await G.press('Alt+Shift+KeyC');
  const clicked = await pauseMenu(G, /^Add 100,000 test coins/);
  await G.tick(0.2);
  const m1 = await G.ev(() => window.__tw.state.g.money);
  ok('the pause menu\'s test coins entry fills the purse', clicked && m1 >= m0 + 100000, `${m0} to ${m1}`);
  if (!(m1 >= m0 + 1000)) { await G.ev(() => { window.__tw.state.addMoney(100000); }); C.note('the test coins entry was not there: the purse was filled by a hook'); }
  await closePanels(G);
}
/** Game clock to this hour of the same day (waiting for the evening is waiting). */
const setHour = (G, h) => G.ev((h) => { const T = window.__tw, D = 1200; T.state.g.time = (h % 24) / 24 * D; T.advance(0.2); return T.state.clockText(); }, h);
/** E at the thing with this id: stand by it, check the prompt offers it, press E. Returns what was seen. */
async function useE(C, id, re, { near = null, name = null } = {}) {
  const { G, ok } = C;
  const st = await G.standAt(id, near);
  const good = !!st && re.test(st.prompt);
  ok(`${name || String(id)}: standing by it, the prompt offers it`, good, st ? `prompt "${st.prompt}" (its own label "${st.label}")` : 'no such thing here');
  if (st && !good) C.note(`in reach where the player stands: ${JSON.stringify(await G.ev(() => { const T = window.__tw, p = T.player.position; return T.state.interactables.filter((i) => (!i.enabled || i.enabled()) && Math.hypot(p.x - i.x, p.z - i.z) <= i.r).map((i) => `${i.id} ${Math.hypot(p.x - i.x, p.z - i.z).toFixed(2)}/${i.r}`); }))}`);
  if (!st) return null;
  await G.press('KeyE');
  return st;
}
/** From the shore or a pier beside her: the game offers to board, E takes you aboard. */
async function goAboard(C) {
  const { G } = C;
  const mode = await G.ev(() => window.__tw.player.mode);
  if (mode === 'helm' || mode === 'crew') return true;
  if (mode === 'swim' || mode === 'dive') return boardFromWater(C);
  const spot = await G.ev(() => { const T = window.__tw, b = T.boat.position, W = T.world; let best = null;
    for (let r = 1.6; r <= 3.4 && !best; r += 0.3) for (let a = 0; a < 6.28; a += 0.25) { const x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r, y = W.walkHeight(x, z); if (Number.isFinite(y) && y > 0.25) { best = { x, y, z }; break; } }
    if (!best) return null;
    T.player.setMode('walk', { x: best.x, z: best.z }); T.player.position.set(best.x, best.y, best.z); T.advance(0.2); return { ...best, prompt: T.player.prompt || '' }; });
  if (!spot || !/board/i.test(spot.prompt)) { C.note(`no way aboard from the pier was offered (${spot ? 'prompt "' + spot.prompt + '"' : 'no dry footing within 3.4 m of her'}); put aboard by a hook`); await G.ev(() => { window.__tw.player.setMode('helm'); window.__tw.advance(0.2); }); return false; }
  await G.press('KeyE');
  return G.until((T) => T.player.mode === 'helm' || T.player.mode === 'crew', 10);
}
/** On deck: go to the tiller (the few steps are placed) and take the helm with E. */
async function takeHelm(C) {
  const { G } = C;
  if (await G.ev(() => window.__tw.player.mode === 'helm')) return true;
  if (!(await goAboard(C)) && await G.ev(() => window.__tw.player.mode === 'helm')) return true;
  for (let k = 0; k < 60; k++) {
    const p = await G.ev((k) => { const T = window.__tw; if (T.player.mode !== 'crew') return 'mode ' + T.player.mode; if (k > 0) { const z = ((k % 30) - 15) * 0.5, x = k >= 30 ? -0.5 : 0.5; T.crew.standAt(x, z); } T.advance(0.15); return T.player.prompt || ''; }, k);
    if (/take the helm/i.test(p)) { await G.press('KeyE'); if (await G.until((T) => T.player.mode === 'helm', 5)) return true; }
    if (/^mode/.test(p)) break;
  }
  C.note('the tiller was not found on deck; put at the helm by a hook'); await G.ev(() => { window.__tw.player.setMode('helm'); window.__tw.advance(0.2); });
  return false;
}
/** At the helm of a moored boat: hold E to cast off. */
async function castOff(C) {
  const { G } = C;
  await takeHelm(C);
  if (!(await G.ev(() => !!window.__tw.docking.moored))) return { was: false, ok: true };
  await G.keys(['KeyE']); const off = await G.until((T) => !T.docking.moored, 10); await G.keys([]);
  await G.tick(1);
  return { was: true, ok: off };
}
/** Alongside a berth (the sail there is skipped), then E throws the lines. */
async function moor(C, bid, name) {
  const { G, ok } = C;
  await takeHelm(C);
  if (await G.ev(() => window.__tw.boat.anchorState !== 'up')) { await G.press('KeyX'); await G.until((T) => T.boat.anchorState === 'up', 60); }
  const al = await G.alongside(bid);
  ok(`${name}: alongside, the game offers to moor`, al === 'ready', al);
  await G.press('KeyE');
  const m = await G.until((T) => !!T.docking.moored, 15);
  const info = await G.ev(() => ({ berth: window.__tw.docking.info().berth, g: window.__tw.state.g.dock && window.__tw.state.g.dock.id, mode: window.__tw.player.mode }));
  ok(`${name}: E moors her there`, m && info.berth === bid, JSON.stringify(info));
  return m;
}
/** Moored or beached, on deck: the game offers to step ashore, E does it. */
async function stepAshore(C, name) {
  const { G, ok } = C;
  if (await G.ev(() => window.__tw.player.mode === 'helm')) { await G.press('KeyE'); await G.tick(0.3); }
  let p = '';
  for (let k = 0; k < 61; k++) {
    p = await G.ev((k) => { const T = window.__tw; if (T.player.mode !== 'crew') return 'mode ' + T.player.mode; if (k > 0) T.crew.standAt(((k % 5) - 2) * 0.55, ((k % 12) - 6) * 0.5); T.advance(0.15); return T.player.prompt || ''; }, k);
    if (/ashore/i.test(p) || /^mode/.test(p)) break;
  }
  ok(`${name}: on deck beside the pier the game offers to step ashore`, /ashore/i.test(p), `prompt "${p}"`);
  if (!/ashore/i.test(p)) { await G.ev(() => { const T = window.__tw, d = T.world.dock; T.player.setMode('walk', { x: d.x, z: d.zroot - 4 }); T.advance(0.2); }); return false; }
  await G.press('KeyE');
  return ok(`${name}: E puts you ashore`, await G.until((T) => T.player.mode === 'walk', 8), await G.ev(() => window.__tw.player.mode));
}
/** A real click on a panel button, with what was on screen if it was not there. */
async function clickOr(C, sel, name) {
  const { G } = C, r = await G.click(sel);
  if (!r) C.note(`${name}: ${G.why || 'no button ' + sel}. On screen: ${(await dom(G)).slice(0, 900)}`);
  await G.tick(0.15);
  return r;
}
/** A market tab by its id, with a real click. The market shows a tab once it is earned, so a tab may not be there yet. */
const marketTab = async (G, id) => {
  const g = await G.ev((id) => (window.__tw.market.groupOf ? window.__tw.market.groupOf(id) : null), id);   // Phase 14 (SH-03): the tab's group first
  if (g) await G.click(`.twm-groups [data-group="${g}"]`);
  return (await G.click(`.twm-tabs [data-tab="${id}"]`)) && (await G.tick(0.15), true);
};
const money = (G) => G.ev(() => window.__tw.state.g.money);

// ---- 3. Gullhaven's chandlery, the sail to Driftwood Key, the rod, the cast net and a pot --------------------------------
async function keyAndFishing(C) {
  const { G, ok } = C;
  const here = await G.ev(() => ({ moored: !!window.__tw.docking.moored, dock: window.__tw.state.g.dock, built: !!window.__tw.town.built, mode: window.__tw.player.mode }));
  C.note(`at the start of the step: ${JSON.stringify(here)}`);
  await fund(C);
  await at(G, 'key: chandlery');
  await G.ev(async () => { const T = window.__tw; for (let s = 0; s < 120 && !T.town.built; s += 0.5) { T.advance(0.5); await new Promise((r) => setTimeout(r, 0)); } });
  ok('Gullhaven is built round the player', await G.ev(() => !!window.__tw.town.built));
  const mat0 = await G.ev(() => ({ ...window.__tw.home.materials() })), m0 = await money(G);
  if (await useE(C, 'chandlery', /chandlery/i, { name: 'the chandlery' })) {
    ok('the chandlery opens and holds the game', await G.ev(() => !!window.__tw.town.isOpen && window.__tw.state.paused));
    await clickOr(C, '[data-act="chtab"][data-tab="build"]', 'chandlery Building tab');   // Phase 14: the chandlery has tabs
    for (const [m, n] of [['timber', 3], ['rope', 2], ['thatch', 3]]) for (let k = 0; k < n; k++) await clickOr(C, `[data-act="home-buy"][data-m="${m}"]`, 'chandlery');
    const mat1 = await G.ev(() => ({ ...window.__tw.home.materials() })), m1 = await money(G);
    ok('timber, rope and thatch are bought for the Key, and paid for', (mat1.timber | 0) >= (mat0.timber | 0) + 30 && (mat1.rope | 0) >= (mat0.rope | 0) + 10 && (mat1.thatch | 0) >= (mat0.thatch | 0) + 30 && m1 < m0, `${JSON.stringify(mat1)}, ${m0 - m1} coins`);
    await G.press('Escape');
    ok('Esc closes the chandlery', await G.ev(() => !window.__tw.town.isOpen && !window.__tw.state.paused), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);

  await at(G, 'key: sail to the Key');
  ok('back aboard from the quay with E', await goAboard(C));
  const co = await castOff(C);
  ok('she is cast off from the quay (or was not moored after a reload)', co.ok, JSON.stringify(co));
  await moor(C, 'home:l', 'the home jetty');
  // the market first, for the net, the limes and the salt
  await at(G, 'key: market');
  await stepAshore(C, 'the home jetty');
  if (await useE(C, 'market', /market/i, { name: 'the market stall' })) {
    const g0 = await G.ev(() => { const T = window.__tw, c = (T.state.g.cook && T.state.g.cook.pantry) || {}; return { net: T.fishing.tackle.ownsGear('cast-net'), pantry: { ...c }, money: T.state.g.money }; });
    ok('the Tackle tab is there', await marketTab(G, 'tackle'));
    await clickOr(C, '[data-act="tk-gear"][data-id="cast-net"]', 'tackle');
    let pantry = await marketTab(G, 'pantry');
    if (!pantry) { C.note('the Pantry tab is not shown yet on this visit; the market is opened again, as a player would come back'); for (let k = 0; k < 4 && !pantry; k++) { await G.press('Escape'); await G.standAt('market'); await G.press('KeyE'); pantry = await marketTab(G, 'pantry'); } }
    ok('the Pantry tab is there (it appears after a visit or two)', pantry);
    for (const id of ['lime', 'salt']) await clickOr(C, `[data-act="buy"][data-id="${id}"][data-n="5"]`, 'pantry');
    await clickOr(C, '[data-act="buy"][data-id="salt"][data-n="5"]', 'pantry');
    const g1 = await G.ev(() => { const T = window.__tw, c = (T.state.g.cook && T.state.g.cook.pantry) || {}; return { net: T.fishing.tackle.ownsGear('cast-net'), pantry: { ...c }, money: T.state.g.money }; });
    ok('the cast net is bought', g1.net && !g0.net && g1.money < g0.money, JSON.stringify(g1));
    ok('limes and salt are in the pantry', (g1.pantry.lime | 0) >= 5 && (g1.pantry.salt | 0) >= 10, JSON.stringify(g1.pantry));
    await G.press('Escape');
  }
  await closePanels(G);

  // out to the shallows off the Key (placed), anchor, and fish
  await at(G, 'key: fishing');
  ok('back aboard from the jetty with E', await goAboard(C));
  const co2 = await castOff(C);
  ok('cast off from the home jetty', co2.was && co2.ok, JSON.stringify(co2));
  const spot = await G.ev(() => { const T = window.__tw, W = T.world, b = T.boat, d = (x, z) => -W.groundAt(x, z); let best = null;
    for (let r = 60; r < 700 && !best; r += 15) for (let a = 0; a < 6.28 && !best; a += 0.2) { const x = Math.sin(a) * r, z = Math.cos(a) * r - 20; let okk = true;
      for (const [ox, oz] of [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8]]) { const q = d(x + ox, z + oz); if (!(q >= 3.2 && q <= 5.8)) okk = false; }
      if (okk) best = { x, z, depth: d(x, z) }; }
    if (!best) return null;
    b.position.set(best.x, 0, best.z); b.speed = 0; b.heading = 0.5; T.advance(0.5); return best; });
  ok('a patch of shallows off the Key to fish over', !!spot, JSON.stringify(spot));
  await G.press('KeyX');
  ok('X anchors her there', await G.until((T) => T.boat.anchorState === 'set', 60), await G.ev(() => window.__tw.boat.anchorState + ' ' + (window.__tw.player.message || '')));
  // the rod: three fish, one as it comes and two called for (a mullet to smoke and a white fish to dry: waiting for the right bite is waiting)
  const ways = await G.ev(async () => { const K = await import('/cooking.js'), T = window.__tw, out = { smoke: null, dry: null };
    const ids = ['stripedmullet', 'atlmackerel', 'bluefish', 'atlanticcod', 'herring'];
    for (const id of ids) { const w = K.keepWays(id); if (!out.smoke && w.includes('smoke')) out.smoke = id; if (!out.dry && w.includes('dry') && id !== out.smoke) out.dry = id; }
    return out; });
  C.keep = ways;
  if (await G.ev(() => window.__tw.player.tool !== 'rod')) await G.press('Digit2');
  ok('2 takes the rod', await G.ev(() => window.__tw.player.tool === 'rod'));
  await G.ev(() => { window.__tw.fishing.debug.fastBite = true; });
  const bagN = () => G.ev(() => window.__tw.state.g.bag.length + window.__tw.state.g.hold.length);
  let got = 0;
  for (const sp of [null, null, ways.smoke, ways.smoke, ways.dry, ways.dry]) {   // (two of each kind the Key can keep: one is sold and one cooked before the smokehouse stands)
    const n0 = await bagN();
    await G.ev((sp) => { window.__tw.fishing.debug.forceSpecies = sp; }, sp);
    const r = await catchFish(G, async () => (await bagN()) > n0, 200);
    if (r.done) got++; else C.note(`rod: no fish aboard this time (${JSON.stringify(r)}, last end "${await G.ev(() => window.__tw.fishing.debug.lastEnd)}")`);
    await G.tick(1.5);
    // a catch card or a fish beside the boat: the keys a player would press
    for (let k = 0; k < 6 && await G.ev(() => window.__tw.fishing.state !== 'idle'); k++) await G.tick(1);
  }
  await G.ev(() => { window.__tw.fishing.debug.fastBite = false; window.__tw.fishing.debug.forceSpecies = null; });
  ok('the rod lands six fish over the shallows', got === 6, `${got} of 6; bag ${JSON.stringify(await G.ev(() => window.__tw.state.g.bag.map((f) => f.speciesId)))}`);
  // the cast net: T goes through the tackle to the net, then hold and let go
  let inHand = '';
  for (let k = 0; k < 40; k++) { inHand = await G.ev(() => window.__tw.fishing.tackle.inHand); if (inHand === 'cast-net') break; await G.press('KeyT', 0.3); }
  ok('T goes through the tackle to the cast net', inHand === 'cast-net', `in hand: ${inHand}`);
  let netted = null, throws = 0;
  const count = () => G.ev(() => { const T = window.__tw; return T.state.g.bag.length + T.state.g.hold.length + (T.fishing.tackle.count('live-sardine') | 0) + (T.log.released ? T.log.released.length : 0); });
  const c0 = await count();
  for (; throws < 14 && !netted; throws++) {
    await G.ev(() => { window.__tw.fishing.debug.lastEnd = ''; });
    await G.page.mouse.move(640, 330); await G.leftDown(); await G.tick(1.0); await G.page.mouse.up();
    await G.until((T) => T.fishing.debug.lastEnd.startsWith('net:') || /empty/i.test(T.player.message || ''), 10);
    const e = await G.ev(() => window.__tw.fishing.debug.lastEnd);
    if (/^net:castnet:/.test(e) && (await count()) > c0) netted = e;
    await G.tick(2.5);
  }
  ok('the cast net takes fish from the shallows', !!netted, `after ${throws} throws: ${netted || 'nothing'} ("${await G.ev(() => window.__tw.player.message || '')}")`);
  for (let k = 0; k < 40 && await G.ev(() => window.__tw.fishing.tackle.net != null); k++) await G.press('KeyT', 0.3);
  if (await G.ev(() => window.__tw.player.tool === 'rod')) await G.press('Digit2');
  // a pot over the side, from the deck
  await G.press('KeyE');   // leave the helm
  const onDeck = await G.ev(() => { const T = window.__tw; if (T.player.mode !== 'crew') return { mode: T.player.mode }; T.crew.standAt(0.6, 1.6); T.advance(0.3); return { mode: T.player.mode, prompt: T.player.prompt || '', pots: T.activities.potsAvailable() }; });
  ok('on deck away from the helm the game offers to set a pot', onDeck.mode === 'crew' && /pot/i.test(onDeck.prompt || ''), JSON.stringify(onDeck));
  await G.press('KeyE');
  const pot = await G.ev(() => { const a = window.__tw.state.g.activities; return { pots: (a.pots || []).map((p) => ({ x: p.x, z: p.z, depth: p.depth, day: p.setDay })), msg: window.__tw.player.message || '' }; });
  ok('E sets the pot over the side', pot.pots.length === 1, JSON.stringify(pot));
  C.pot = pot.pots[0] || null;
  // weigh and back to the jetty
  await takeHelm(C);
  await G.press('KeyX');
  ok('X weighs the anchor', await G.until((T) => T.boat.anchorState === 'up', 60), await G.ev(() => window.__tw.boat.anchorState));
  await moor(C, 'home:l', 'the home jetty again');
}

// ---- 4. ashore on the Key: sell, claim and build, cook, sleep, smoke and dry, craft ---------------------------------------
async function buildIt(C, id, name) {
  const { G, ok } = C;
  const st = await G.standAt('home-plot-' + id);
  if (!st) { ok(`${name}: its plot is on the Key`, false); return false; }
  await G.press('KeyE');
  const open = await G.ev(() => !!window.__tw.home.isOpen);
  const m0 = await money(G);
  const clicked = open && await clickOr(C, `[data-act="build"][data-id="${id}"]`, name);
  await G.press('Escape'); await closePanels(G);
  const done = await G.ev(([id]) => window.__fr.until((T) => T.home.level(id) >= 1 && !T.home.building, 120), [id]);
  const m1 = await money(G);
  return ok(`${name}: E at its plot opens the plan, Build starts it, and it stands a little later, paid from the purse`, open && clicked && done && m1 < m0, `prompt "${st.prompt}", level ${await G.ev((id) => window.__tw.home.level(id), id)}, ${m0 - m1} coins, materials ${JSON.stringify(await G.ev(() => window.__tw.home.materials()))}`);
}
async function gather(C, kind) {
  const { G } = C; let n = 0;
  for (let k = 0; k < 8; k++) { const st = await G.standAt(`home-gather-${kind}-${k}`); if (!st || !/gather/i.test(st.prompt)) continue; await G.press('KeyE'); n++; }
  return n;
}
async function cookOne(C, name) {
  const { G, ok } = C;
  const d0 = await G.ev(() => (window.__tw.state.g.cook ? window.__tw.state.g.cook.dishes.length : 0));
  let how = '';
  if (await G.click('[data-act="cook"]:not([disabled])')) how = 'a dish from the cookbook';
  else {
    const picked = await G.ev(() => { const f = document.querySelector('input[data-pick^="f:"]'), p = [...document.querySelectorAll('input[data-pick^="p:"]')].find((e) => /lime/i.test(e.parentElement.textContent)) || document.querySelector('input[data-pick^="p:"]'); return { fish: !!f, pantry: !!p }; });
    if (picked.fish) await G.click('input[data-pick^="f:"]');
    if (picked.pantry) await G.ev(() => { const p = [...document.querySelectorAll('input[data-pick^="p:"]')].find((e) => /lime/i.test(e.parentElement.textContent)) || document.querySelector('input[data-pick^="p:"]'); p.scrollIntoView({ block: 'center' }); p.dataset.frPick = '1'; });
    if (picked.pantry) await G.click('input[data-fr-pick="1"]');
    await G.tick(0.1);
    if (await G.click('[data-act="try"]')) how = 'something new, a fish with lime';
  }
  await G.tick(0.1);
  // the bar runs in real time: take it off in the gold band
  let x = -1, bar = false;
  for (let k = 0; k < 400; k++) {
    x = await G.ev(() => { const m = document.querySelector('.twc-mark'); return m ? parseFloat(m.style.left) || 0 : -1; });
    if (x < 0) break; bar = true;
    if (x >= 66) { await G.click('[data-act="take"]'); break; }
    await new Promise((r) => setTimeout(r, 25));
  }
  await G.tick(0.3);
  const d1 = await G.ev(() => (window.__tw.state.g.cook ? window.__tw.state.g.cook.dishes.map((d) => d.r) : []));
  return ok(`${name}: ${how || 'no dish could be started'}; the bar runs and the dish is taken off in the gold band`, !!how && bar && d1.length === d0 + 1, `mark at ${x} %, dishes ${d1.join(',')}${how ? '' : '; on screen: ' + (await dom(G)).slice(0, 500)}`);
}

async function ashore(C) {
  const { G, ok } = C;
  if (!(await G.ev(() => !!window.__tw.docking.moored))) await moor(C, 'home:l', 'the home jetty');
  if (await G.ev(() => window.__tw.player.mode !== 'walk')) await stepAshore(C, 'the home jetty');
  // sell one fish (the others are for the fire, the smoke and the racks)
  await at(G, 'ashore: market');
  if (await useE(C, 'market', /market/i, { name: 'the market stall' })) {
    const m0 = await money(G), n0 = await G.ev(() => window.__tw.state.g.bag.length + window.__tw.state.g.hold.length);
    await marketTab(G, 'sell');
    const sold = await clickOr(C, '[data-act="sell-one"]', 'sell');
    const m1 = await money(G), n1 = await G.ev(() => window.__tw.state.g.bag.length + window.__tw.state.g.hold.length);
    ok('one fish is sold at the stall for coins', sold && m1 > m0 && n1 === n0 - 1, `${m1 - m0} coins, ${n0} to ${n1} fish`);
    await G.press('Escape');
  }
  await closePanels(G);
  // claim the Key, gather driftwood, build the house
  await at(G, 'ashore: claim and build');
  if (await useE(C, 'home-claim', /claim/i, { name: 'the marker post' })) {
    await clickOr(C, '[data-act="claim"]', 'claim');
    ok('the Key is claimed', await G.ev(() => !!window.__tw.home.claimed));
    await G.press('Escape');
  }
  await closePanels(G);
  const g1 = await gather(C, 'driftwood');
  const drift = await G.ev(() => window.__tw.home.materials().driftwood | 0);
  ok('E at the driftwood heaps gathers driftwood', g1 >= 4 && drift >= 10, `${g1} heaps, ${drift} driftwood`);
  await buildIt(C, 'house', 'the house');
  // cook at the fire
  await at(G, 'ashore: cook');
  if (await useE(C, 'cook-fire', /cook/i, { name: 'the fire by the hut' })) {
    ok('the cook panel opens', await G.ev(() => !!window.__tw.cooking.isOpen));
    await G.click('[data-act="tab"][data-tab="cook"]'); await G.tick(0.1);
    await cookOne(C, 'cooking at home');
    await G.press('Escape');
  }
  await closePanels(G);
  // the night in the hut: sleeping passes the night and saves
  await at(G, 'ashore: sleep');
  await setHour(G, 20.5);
  const d0 = await G.ev(() => ({ day: window.__tw.state.g.day, saved: window.__tw.state.g.savedAt || 0 }));
  const bed = await G.standAt('hut-bed');
  ok('at the hut bed in the evening the prompt offers sleep', !!bed && /sleep/i.test(bed.prompt), JSON.stringify(bed));
  await G.press('KeyE');
  const woke = await G.ev(([d]) => window.__fr.until((T) => T.state.g.day > d && !T.market.sleeping && !T.state.paused, 40), [d0.day]);
  const d1 = await G.ev(() => ({ day: window.__tw.state.g.day, hour: window.__tw.state.hour(), saved: !!localStorage.getItem(window.__tw.state.saveKey), day2: JSON.parse(localStorage.getItem(window.__tw.state.saveKey) || '{}').day }));
  ok('E sleeps until morning: the next day, and the game is saved', woke && d1.day === d0.day + 1 && d1.hour >= 5 && d1.hour <= 9 && d1.day2 === d1.day, JSON.stringify(d1));
  // the new day: more driftwood, the smokehouse and the workshop
  await at(G, 'ashore: smokehouse and workshop');
  const g2 = await gather(C, 'driftwood');
  ok('the heaps are full again in the morning', g2 >= 4, `${g2} heaps, ${await G.ev(() => window.__tw.home.materials().driftwood | 0)} driftwood`);
  await buildIt(C, 'smokehouse', 'the smokehouse');
  await buildIt(C, 'workshop', 'the workshop');
  // smoke one fish and dry another at home
  await at(G, 'ashore: smoke and dry');
  if (await useE(C, 'cook-fire', /cook/i, { name: 'the kitchen' })) {
    ok('the Keep tab is there', await G.click('[data-act="tab"][data-tab="keep"]')); await G.tick(0.1);
    const pres0 = await G.ev(() => [...window.__tw.state.g.bag, ...window.__tw.state.g.hold].filter((f) => f.pres).length);
    const sm = await clickOr(C, '[data-act="pres"][data-how="smoke"]:not([disabled])', 'smoke');
    const dr = await clickOr(C, '[data-act="pres"][data-how="dry"]:not([disabled])', 'dry');
    const kept = await G.ev(() => [...window.__tw.state.g.bag, ...window.__tw.state.g.hold].filter((f) => f.pres).map((f) => `${f.pres}:${f.speciesId}`));
    ok('a fish is smoked in the Key\'s smokehouse', sm && kept.some((k) => k.startsWith('smoke:')), kept.join(',') + ` (before: ${pres0})`);
    ok('a fish is dried on the racks', dr && kept.some((k) => k.startsWith('dry:')), kept.join(',') + (dr ? '' : ` ${G.why}; on screen: ${(await dom(G, '[data-act="pres"], .twc-note')).slice(0, 500)}`));
    await G.press('Escape');
  }
  await closePanels(G);
  // the workshop bench
  await at(G, 'ashore: craft');
  if (await useE(C, 'craft-bench', /bench/i, { name: 'the workshop bench' })) {
    ok('the bench opens', await G.ev(() => !!window.__tw.crafting.isOpen));
    await G.click('[data-act="tab"][data-id="supplies"]'); await G.tick(0.1);
    const buys = await G.ev(() => [...document.querySelectorAll('[data-act="buy"][data-m]')].filter((b) => !b.disabled).map((b) => b.dataset.m));
    for (const m of buys) for (let k = 0; k < 3; k++) await G.click(`[data-act="buy"][data-m="${m}"]`);
    await G.tick(0.1);
    const before = JSON.stringify(await G.ev(() => window.__tw.state.g.craft || null));
    let made = null;
    const tabs = await G.ev(() => [...document.querySelectorAll('[data-act="tab"][data-id]')].map((b) => b.dataset.id).filter((id) => id !== 'supplies'));
    for (const t of tabs) { await G.click(`[data-act="tab"][data-id="${t}"]`); await G.tick(0.1);
      const id = await G.ev(() => { const b = [...document.querySelectorAll('[data-act="make"]')].find((x) => !x.disabled); return b ? b.dataset.id : null; });
      if (id && await G.click(`[data-act="make"][data-id="${id}"]`)) { made = id; break; } }
    await G.tick(0.2);
    const after = JSON.stringify(await G.ev(() => window.__tw.state.g.craft || null));
    ok('supplies are bought at the bench and a thing is made from them', buys.length > 0 && !!made && after !== before, `bought ${buys.join(',')}; made ${made}; ${after.slice(0, 200)}${made ? '' : '; on screen: ' + (await dom(G)).slice(0, 600)}`);
    await G.press('Escape');
  }
  await closePanels(G);
  // the rest of the catch to the stall
  await at(G, 'ashore: sell the rest');
  if (await useE(C, 'market', /market/i, { name: 'the market stall, the second day' })) {
    const m0 = await money(G);
    await marketTab(G, 'sell');
    const sold = (await G.click('[data-act="sell-all"]') && (await G.tick(0.1), await G.click('[data-act="confirm-all"]')));
    await G.tick(0.2);
    const m1 = await money(G);
    ok('Sell everything and its Confirm sell the rest, smoked and dried fish too', sold && m1 > m0, `${m1 - m0} coins; left ${JSON.stringify(await G.ev(() => [...window.__tw.state.g.bag, ...window.__tw.state.g.hold].map((f) => f.speciesId)))}`);
    await G.press('Escape');
  }
  await closePanels(G);
}


// ---- 5. the shipyard, the charts, trade goods, a hand, the ship's cat, and the pot hauled -----------------------------------
/** The market, opened again until the tab has appeared (tabs come with visits; a player comes back), then the tab. */
async function marketWithTab(C, tab, name) {
  const { G, ok } = C;
  let shown = false, visits = 0;
  for (; visits < 6 && !shown; visits++) {
    await closePanels(G);
    const st = await G.standAt('market'); if (!st) break;
    await G.press('KeyE');
    shown = await marketTab(G, tab);
  }
  ok(`${name}: the market shows the tab (by the ${visits}${visits === 1 ? 'st' : 'th'} visit of this step)`, shown, shown ? '' : `tabs: ${await dom(G, '.twm-tabs button')}`);
  return shown;
}
async function yardCrewPet(C) {
  const { G, ok } = C;
  if (!(await G.ev(() => !!window.__tw.docking.moored))) await moor(C, 'home:l', 'the home jetty');
  if (await G.ev(() => window.__tw.player.mode !== 'walk')) await stepAshore(C, 'the home jetty');
  if (await money(G) < 30000) await fund(C);
  // the shipwright's bench: the vane and the course keeper, and the gift part fitted from storage
  await at(G, 'yard: shipyard');
  if (await useE(C, 'shipyard', /shipyard/i, { name: 'the shipwright\'s bench' })) {
    ok('the shipyard opens', await G.ev(() => !!window.__tw.yard.isOpen));
    const y0 = await G.ev(() => ({ money: window.__tw.state.g.money, vane: (window.__tw.yard.record.up || {}).vane | 0, store: window.__tw.state.g.yard.store.length, tier: window.__tw.state.g.yard.tier }));
    await G.press('Digit2');
    // A buy of 500 coins or more takes two presses (SH-04): the first press only asks, and the note says so; the second buys.
    const vaneTwice = async (lvl) => {
      await clickOr(C, '[data-act="up"][data-k="vane"]', 'upgrades');
      const mid = await G.ev(() => ({ vane: (window.__tw.yard.record.up || {}).vane | 0, note: (document.querySelector('.twy-note') || {}).textContent || '' }));
      ok(`the ${lvl ? 'course keeper' : 'wind vane'}: the first press asks again and buys nothing`, mid.vane === lvl && /Press the button again to buy/.test(mid.note), JSON.stringify(mid));
      await clickOr(C, '[data-act="up"][data-k="vane"]', 'upgrades');
    };
    await vaneTwice(y0.vane); await vaneTwice(y0.vane + 1);
    const y1 = await G.ev(() => ({ money: window.__tw.state.g.money, vane: (window.__tw.yard.record.up || {}).vane | 0 }));
    ok('the wind vane and then the course keeper are bought and fitted, and paid for', y1.vane === 2 && y0.money - y1.money >= 1400, `vane ${y0.vane} to ${y1.vane}, ${y0.money - y1.money} coins`);
    await G.press('Digit3');
    const mv = await G.ev(() => { const b = [...document.querySelectorAll('[data-act="move"][data-from="store"]')].find((x) => !x.disabled); return b ? { sel: b.dataset.sel, k: b.dataset.k, opts: [...(document.querySelector(`select[data-sel="${CSS.escape(b.dataset.sel)}"]`) || { options: [] }).options].map((o) => o.value) } : null; });
    if (mv) {
      const to = mv.opts.find((v) => v === String(y0.tier)) ?? mv.opts.find((v) => v !== 'store');
      if (to != null) await G.page.selectOption(`select[data-sel="${mv.sel}"]`, to);
      await clickOr(C, `[data-act="move"][data-from="store"][data-sel="${mv.sel}"]`, 'fitting');
      const y2 = await G.ev(() => ({ store: window.__tw.state.g.yard.store.length, up: window.__tw.yard.record.up, note: (document.querySelector('.twy-note') || {}).textContent || '' }));
      ok('a part from storage (the first hour\'s gift) is fitted on her', y2.store === y0.store - 1 && (y2.up[mv.k] | 0) > 0, `${mv.k}: storage ${y0.store} to ${y2.store}; ${JSON.stringify(y2.up)} ${y2.note}`);
    } else ok('a part from storage (the first hour\'s gift) is fitted on her', false, `nothing in storage to fit: ${JSON.stringify(await G.ev(() => window.__tw.state.g.yard.store))}; on screen: ${(await dom(G)).slice(0, 500)}`);
    await G.press('Escape');
    ok('Esc closes the shipyard', await G.ev(() => !window.__tw.yard.isOpen));
  }
  await closePanels(G);
  // the market: the chart of the cold north, a cat, and a few trade goods for Gullhaven
  await at(G, 'yard: market');
  if (await marketWithTab(C, 'charts', 'charts')) {
    const m0 = await money(G);
    await clickOr(C, '[data-act="buy-chart"][data-chart="farnorth"]', 'charts');
    const c = await G.ev(() => ({ charts: window.__tw.state.g.charts || [], north: ((window.__tw.state.g.chart || {}).regions || {}).north || null, money: window.__tw.state.g.money }));
    ok('the chart of the cold north is bought', c.charts.includes('farnorth') && c.money < m0, JSON.stringify(c).slice(0, 300));
    C.northByChart = !!(c.north && c.north.state);
  }
  if (await marketWithTab(C, 'pet', 'the ship\'s pet')) {
    const m0 = await money(G);
    const field = await G.click('.twp-in');
    if (field) await G.page.keyboard.type('Biscuit');
    await G.tick(0.1);
    const typed = await G.ev(() => ({ value: (document.querySelector('.twp-in') || {}).value || '', bag: !!window.__tw.inv.isOpen, market: !!window.__tw.market.isOpen, journal: !!(window.__tw.journal && window.__tw.journal.isOpen), map: !!(window.__tw.map && window.__tw.map.isOpen) }));
    ok('typing the pet\'s name types in the field and opens nothing else', field && typed.value === 'Biscuit' && typed.market && !typed.bag && !typed.journal && !typed.map, JSON.stringify(typed));
    if (typed.bag) await G.ev(() => window.__tw.inv.close());
    await clickOr(C, '[data-act="pet-buy"][data-type="cat"]', 'pet');
    const p = await G.ev(() => ({ pet: window.__tw.state.g.pet || null, money: window.__tw.state.g.money }));
    ok('a ship\'s cat is brought aboard and named', !!p.pet && p.pet.type === 'cat' && p.money < m0, JSON.stringify(p).slice(0, 300));
    C.petName = p.pet && p.pet.name;
  }
  if (await marketWithTab(C, 'trade', 'trade goods')) {
    const e0 = await G.ev(() => ({ n: window.__tw.economy.cargo().reduce((a, c) => a + c.n, 0), money: window.__tw.state.g.money }));
    const good = await G.ev(() => { const b = [...document.querySelectorAll('[data-act="tr-buy"]')].filter((x) => !x.disabled && +x.dataset.n > 1)[0] || document.querySelector('[data-act="tr-buy"]:not([disabled])'); return b ? { good: b.dataset.good, n: b.dataset.n } : null; });
    if (good) await clickOr(C, `[data-act="tr-buy"][data-good="${good.good}"][data-n="${good.n}"]`, 'trade goods');
    const e1 = await G.ev(() => ({ n: window.__tw.economy.cargo().reduce((a, c) => a + c.n, 0), money: window.__tw.state.g.money, cargo: window.__tw.economy.cargo() }));
    ok('trade goods are bought as cargo for the boat at the jetty', !!good && e1.n > e0.n && e1.money < e0.money, `${JSON.stringify(good)}: ${e0.n} to ${e1.n} in the hold, ${e0.money - e1.money} coins${good ? '' : '; on screen: ' + (await dom(G)).slice(0, 600)}`);
    C.cargo = good && good.good; C.cargoCost = e0.money - e1.money;
  }
  await closePanels(G);
  // a hired hand: pause menu, Travel and crew, Hands
  await at(G, 'yard: crew');
  const m0 = await money(G);
  const opened = await pauseMenu(G, /^Travel and crew/);
  await G.page.waitForTimeout(200); await G.tick(0.2);
  ok('the pause menu opens Travel and crew', opened && await G.ev(() => !!window.__tw.travel.isOpen), JSON.stringify(await G.stuck()));
  await G.click('.twv-tab[data-tab="hands"]'); await G.tick(0.1);
  const hired = await clickOr(C, '[data-act="hire"]', 'hands');
  let crew = await G.ev(() => ({ list: window.__tw.roster.list().map((m) => ({ id: m.id, kind: m.source, job: m.station })), money: window.__tw.state.g.money }));
  ok('a hand is hired in port for coins', hired && crew.list.some((m) => m.kind === 'hired') && crew.money < m0, JSON.stringify(crew));
  const job = await G.ev(() => { const b = [...document.querySelectorAll('[data-act="job"]')].find((x) => x.dataset.job && !x.disabled && !x.classList.contains('on')); return b ? { id: b.dataset.id, job: b.dataset.job } : null; });
  if (job) await clickOr(C, `[data-act="job"][data-id="${job.id}"][data-job="${job.job}"]`, 'hands');
  crew = await G.ev(() => ({ list: window.__tw.roster.list().map((m) => ({ id: m.id, kind: m.source, job: m.station })) }));
  ok('the hand is given a station', !!job && crew.list.some((m) => m.kind === 'hired' && !!m.job), `${JSON.stringify(job)} ${JSON.stringify(crew)}`);
  await G.press('Escape');
  ok('Esc closes Travel and crew', await G.ev(() => !window.__tw.travel.isOpen), JSON.stringify(await G.stuck()));
  await closePanels(G);
  // aboard: the cat
  await at(G, 'yard: pet and pot');
  ok('back aboard from the jetty with E', await goAboard(C));
  if (await G.ev(() => window.__tw.player.mode === 'helm')) { await G.press('KeyE'); await G.tick(0.3); }
  const pet = await G.ev(async () => { const T = window.__tw; if (!T.pet.has) return { has: false };
    const rec0 = JSON.stringify(T.pet.rec);
    for (let k = 0; k < 400; k++) { const x = ((k % 7) - 3) * 0.45, z = (Math.floor(k / 7) % 40 - 20) * 0.35; T.crew.standAt(x, z); T.advance(0.1);
      if (/^E (pet|feed|name) /.test(T.player.prompt || '')) return { has: true, prompt: T.player.prompt, rec0, mode: T.player.mode };
      if (k % 20 === 19) await new Promise((r) => setTimeout(r, 0)); }
    return { has: true, prompt: T.player.prompt || '', rec0, mode: T.player.mode, none: true }; });
  ok('on deck beside the cat the game offers to pet it', pet.has && !pet.none, JSON.stringify(pet).slice(0, 300));
  if (pet.has && !pet.none) {
    await G.press('KeyE'); await G.tick(1);
    const rec1 = await G.ev(() => JSON.stringify(window.__tw.pet.rec));
    ok('E pets (or feeds) the cat', rec1 !== pet.rec0 || /pet|purr|feed|fish/i.test(await G.ev(() => (window.__tw.pet.lastLine || '') + ' ' + (window.__tw.player.message || ''))), `${pet.rec0.slice(0, 160)} to ${rec1.slice(0, 160)}`);
    await closePanels(G);
  }
  // out to the pot set yesterday
  const potAt = await G.ev(() => { const a = window.__tw.state.g.activities, p = a && a.pots && a.pots[0]; return p ? { x: p.x, z: p.z, day: p.setDay } : null; });
  ok('yesterday\'s pot is still down', !!potAt, JSON.stringify(potAt));
  if (potAt) {
    const co = await castOff(C);
    ok('cast off from the home jetty', co.ok, JSON.stringify(co));
    await G.ev((p) => { const T = window.__tw; T.boat.position.set(p.x + 3, 0, p.z + 1); T.boat.speed = 0; T.advance(0.3); }, potAt);
    await G.press('KeyX');
    await G.until((T) => T.boat.anchorState === 'set', 60);
    await G.press('KeyE');
    const dk = await G.ev(() => { const T = window.__tw; T.crew.standAt(0.6, 1.6); T.advance(0.3); return { mode: T.player.mode, prompt: T.player.prompt || '', day: T.state.g.day }; });
    ok('beside the buoy the next day the game offers to haul the pot', /haul/i.test(dk.prompt), JSON.stringify(dk));
    const n0 = await G.ev(() => window.__tw.state.g.bag.length + window.__tw.state.g.hold.length);
    for (let i = 0; i < 40; i++) { await G.press('KeyE'); await G.tick(0.5); if (await G.ev(() => window.__tw.state.g.activities.pots.length === 0)) break; }   // a pull of the line for each press
    const hp = await G.ev(() => ({ pots: window.__tw.state.g.activities.pots.length, n: window.__tw.state.g.bag.length + window.__tw.state.g.hold.length, msg: window.__tw.player.message || '', free: window.__tw.activities.potsAvailable() }));
    ok('E hauls it: the pot is back aboard', hp.pots === 0 && hp.free >= 1, `${JSON.stringify(hp)}; ${hp.n - n0} in the catch`);
    await takeHelm(C);
    await G.press('KeyX'); await G.until((T) => T.boat.anchorState === 'up', 60);
  }
}

// ---- 6. a dive on the old wreck on the home reef ---------------------------------------------------------------------------
async function wreckDive(C) {
  const { G, ok } = C;
  await takeHelm(C);
  await castOff(C);
  if (await G.ev(() => window.__tw.boat.anchorState !== 'up')) { await G.press('KeyX'); await G.until((T) => T.boat.anchorState === 'up', 60); }
  const site = await G.ev(() => { const T = window.__tw, s = T.wrecks.sections.find((q) => q.id === 'home'); if (!s) return null;
    let at = null; for (let r = 16; r < 80 && !at; r += 4) for (let a = 0; a < 6.28 && !at; a += 0.4) { const x = s.cx + Math.sin(a) * r, z = s.cz + Math.cos(a) * r, d = -T.world.groundAt(x, z); if (d > 4 && d < 30) at = { x, z, d }; }
    if (at) { T.boat.position.set(at.x, 0, at.z); T.boat.speed = 0; T.advance(0.5); }
    return { cx: s.cx, cz: s.cz, cy: s.cy, state: s.state, at, picks: s.pickups ? s.pickups.length : null }; });
  ok('the old wreck is on the home reef, with water to anchor in beside it', !!site && !!site.at, JSON.stringify(site));
  if (!site || !site.at) return;
  await at(G, 'wreck: anchor and go over the side');
  await G.press('KeyX');
  ok('X anchors her by the wreck', await G.until((T) => T.boat.anchorState === 'set', 60), await G.ev(() => window.__tw.boat.anchorState + ' ' + (window.__tw.player.message || '')));
  await G.press('KeyE');   // leave the helm
  let p = '';
  for (let k = 0; k < 20; k++) { p = await G.ev((k) => { const T = window.__tw; if (T.player.mode !== 'crew') return 'mode ' + T.player.mode; if (k > 0) T.crew.standAt(((k % 3) - 1) * 0.7, -1 - (k % 6) * 0.5); T.advance(0.15); return T.player.prompt || ''; }, k); if (/overboard|ladder/i.test(p) || /^mode/.test(p)) break; }
  ok('on deck the game offers to go over the side', /overboard|ladder/i.test(p), `prompt "${p}"`);
  await G.press('KeyE');
  ok('E puts you in the water', await G.until((T) => T.player.mode === 'swim', 15), await G.ev(() => window.__tw.player.mode));
  ok('C dives', await G.hold('KeyC', (T) => T.player.mode === 'dive' && T.player.position.y < -2, 15), await G.ev(() => window.__tw.player.mode + ' ' + window.__tw.player.position.y.toFixed(1)));
  await at(G, 'wreck: inside');
  // the swim down to the wreck is skipped: the diver is put at a clear spot within reach of the coins inside it
  const live = await G.ev(async () => { const T = window.__tw, s = T.wrecks.sections.find((q) => q.id === 'home');
    window.__twTeleport(s.cx + 6, s.cz, 'dive', s.cy + 3);
    T.boat.position.set(s.cx + 22, 0, s.cz + 4);   // __twTeleport moves the boat 60 m off: she stays anchored by the wreck
    for (let k = 0; k < 400 && s.state !== 'live'; k++) { T.advance(0.1); if (k % 5 === 4) await new Promise((r) => setTimeout(r, 0)); }
    return { state: s.state, picks: (s.pickups || []).map((q) => ({ id: q.id, kind: q.kind, found: !!T.state.g.found[q.id] })) }; });
  ok('the wreck\'s inside is built as the diver comes near', live.state === 'live' && live.picks.length > 0, JSON.stringify(live).slice(0, 300));
  const m0 = await money(G), b0 = await G.ev(() => window.__tw.player.breath);
  const near = await G.ev(() => { const T = window.__tw, W = T.wrecks, s = W.sections.find((q) => q.id === 'home'), st = T.state, V = T.player.position.constructor;
    const p = s.pickups.find((q) => q.kind === 'money' && !st.g.found[q.id]) || s.pickups.find((q) => !st.g.found[q.id]); if (!p) return null;
    let best = null, bd = -1;
    for (let k = 0; k < 400; k++) { const a = k * 2.4, r = 0.5 + (k % 20) * 0.08, y = p.y + 0.3 + ((k * 7) % 13) * 0.08; const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, d = s.sdf(x, y, z); const dp = Math.hypot(x - p.x, (y - p.y) * 0.8, z - p.z); if (dp > 1.9) continue; if (s.pickups.some((o) => o !== p && !st.g.found[o.id] && Math.hypot(x - o.x, (y - o.y) * 0.8, z - o.z) < dp + 0.05)) continue; if (d > bd) { bd = d; best = [x, y, z]; } if (d > 0.6) break; }
    if (!best) return { id: p.id, none: true };
    const w = new V(...best).applyMatrix4(s.M);
    T.player.position.copy(w); T.player.velocity.set(0, 0, 0); T.advance(0.2);
    return { id: p.id, kind: p.kind, clear: +bd.toFixed(2), prompt: T.player.prompt || '', near: W.near, depth: +(-w.y).toFixed(1), mode: T.player.mode, dark: +W.darkness.toFixed(2) }; });
  ok('inside the wreck, within reach of the coins, the game offers to pick them up', !!near && !near.none && /^E /.test(near.prompt) && near.near && near.near.id === near.id, JSON.stringify(near));
  await G.press('KeyE'); await G.tick(0.5);
  const got = await G.ev((id) => ({ found: !!window.__tw.state.g.found[id], money: window.__tw.state.g.money, breath: window.__tw.player.breath, mode: window.__tw.player.mode }), near ? near.id : '');
  ok('E takes them: coins in the purse, and the find is kept', got.found && got.money > m0, `${got.money - m0} coins`);
  // whatever E offers next by the wreck (the other find, or sound timber to work loose), E does that and nothing else
  for (let k = 0; k < 3; k++) {
    const b = await G.ev(() => { const T = window.__tw; T.advance(0.2); return { prompt: T.player.prompt || '', found: Object.keys(T.state.g.found).length, mat: JSON.stringify(T.home.materials()), bag: T.state.g.bag.length, money: T.state.g.money }; });
    if (!/^E /.test(b.prompt)) break;
    await G.press('KeyE'); await G.tick(0.3);
    const a2 = await G.ev(() => { const T = window.__tw; return { found: Object.keys(T.state.g.found).length, mat: JSON.stringify(T.home.materials()), bag: T.state.g.bag.length, money: T.state.g.money, msg: T.player.message || '' }; });
    const find = /pick up|take the|open the|read the/.test(b.prompt);
    ok(`by the wreck, "${b.prompt}": E does what the prompt says`, find ? a2.found > b.found && a2.mat === b.mat : a2.mat !== b.mat && a2.found === b.found, `finds ${b.found} to ${a2.found}, bag ${b.bag} to ${a2.bag}, stores ${b.mat === a2.mat ? 'unchanged' : 'changed'} ${a2.msg}`);
  }
  ok('breath is being used under water', got.breath < b0 || got.breath < 1, `${b0.toFixed(2)} to ${got.breath.toFixed(2)}`);
  await at(G, 'wreck: up and aboard');
  // out of the wreck by the way in (placed above it), then Space to the surface
  await G.ev(() => { const T = window.__tw, s = T.wrecks.sections.find((q) => q.id === 'home'), b = T.boat.position; T.player.position.set(b.x + 4, Math.min(-3, T.world.groundAt(b.x + 4, b.z) + 2), b.z); T.player.velocity.set(0, 0, 0); T.advance(0.2); void s; });
  ok('Space brings the diver up to the surface', await G.hold('Space', (T) => T.player.mode === 'swim', 30), await G.ev(() => window.__tw.player.mode + ' ' + window.__tw.player.position.y.toFixed(1)));
  ok('breath comes back at the surface', await G.until((T) => T.player.breath > 0.95, 30), String(await G.ev(() => window.__tw.player.breath)));
  ok('back aboard from the water with E', await boardFromWater(C));
  await takeHelm(C);
  await G.press('KeyX');
  ok('X weighs the anchor', await G.until((T) => T.boat.anchorState === 'up', 60), await G.ev(() => window.__tw.boat.anchorState));
  await moor(C, 'home:l', 'the home jetty, after the dive');
}

// ---- 7. save, quit the page, come back: everything is where it was -------------------------------------------------------------
const snapshot = (G) => G.ev(() => { const T = window.__tw, g = T.state.g, p = T.player.position, b = T.boat.position;
  return { money: g.money, day: g.day, mode: T.player.mode, p: [p.x, p.y, p.z], b: [b.x, b.z], heading: T.boat.heading, moored: !!T.docking.moored, berth: T.docking.info().berth || null, anchor: T.boat.anchorState,
    region: T.regionLoader ? T.regionLoader.state : null, tier: g.yard.tier, vane: (T.yard.record.up || {}).vane | 0, owned: (g.yard.owned || []).slice(), store: g.yard.store.length,
    home: T.home.claimed ? ['house', 'smokehouse', 'workshop'].map((id) => T.home.level(id)).join('') : 'unclaimed', pet: g.pet ? g.pet.type + ':' + (g.pet.name || '') : null,
    crew: T.roster.list().map((m) => `${m.id}:${m.source}:${m.station || ''}`).join(','), pots: (g.activities && g.activities.pots ? g.activities.pots.length : 0), dishes: g.cook ? g.cook.dishes.length : 0, pantry: g.cook ? JSON.stringify(g.cook.pantry) : '',
    charts: (g.charts || []).join(','), cargo: JSON.stringify(T.economy.cargo().map((c) => [c.good, c.n])), found: Object.keys(g.found || {}).length, bag: g.bag.length, hold: g.hold.length, drysuit: !!(g.upgrades && g.upgrades.drysuit), firstHour: !!(g.firstHour && g.firstHour.done),
    net: !!T.fishing.tackle.ownsGear('cast-net'), craft: JSON.stringify((g.craft || {}).made || {}), voyage: g.voyage ? 1 : 0, waypoint: g.waypoint ? `${g.waypoint.region || 'home'}:${Math.round(g.waypoint.x)},${Math.round(g.waypoint.z)}` : null }; });
// docking.js stands a player who saved at the helm of a moored boat on her deck when the save loads, so helm and deck are both "aboard"
const aboardAs = (m) => (m === 'helm' || m === 'crew' ? 'aboard' : m);
const SAME = ['money', 'day', 'tier', 'vane', 'store', 'home', 'pet', 'crew', 'pots', 'dishes', 'pantry', 'charts', 'cargo', 'found', 'bag', 'hold', 'drysuit', 'firstHour', 'net', 'craft', 'voyage', 'waypoint', 'region'];
/** Save game from the pause menu (a real click), close the page, open it again, Continue (a real click), and compare. */
async function saveAndComeBack(C, name, { place = 2.5 } = {}) {
  const { ok } = C; let G = C.G;
  await closePanels(G);
  const before = await snapshot(G);
  const clicked = await pauseMenu(G, /^Save game/);
  const said = await G.ev(() => [...document.querySelectorAll('.twm-toast.on, .twm .twm-msg')].map((e) => e.textContent.trim()).filter(Boolean).join(' / '));
  await G.tick(0.2);
  ok(`${name}: Save game in the pause menu saves, and says so`, clicked && said.length > 0 && !/fail|could not|unavailable/i.test(said), `"${said}"`);
  await closePanels(G);
  const store = await G.storage();
  const saved = JSON.parse(store[await G.ev(() => window.__tw.state.saveKey)] || 'null');
  ok(`${name}: the save is in the browser's storage, with the day and the purse`, !!saved && saved.day === before.day && saved.money === before.money, saved ? `day ${saved.day}, ${saved.money} coins, player ${JSON.stringify(saved.world && saved.world.player).slice(0, 160)}` : 'nothing saved');
  G = await C.open(store);
  await G.tick(1);
  const after = await snapshot(G);
  const diff = SAME.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${JSON.stringify(before[k])} to ${JSON.stringify(after[k])}`);
  ok(`${name}: after Continue everything owned and done is as it was`, diff.length === 0, diff.join('; ') || JSON.stringify(after).slice(0, 300));
  const dp = Math.hypot(after.p[0] - before.p[0], after.p[2] - before.p[2]), db = Math.hypot(after.b[0] - before.b[0], after.b[1] - before.b[1]);
  ok(`${name}: the player is where and how the save was made`, aboardAs(after.mode) === aboardAs(before.mode) && dp < place, `${before.mode} to ${after.mode}, ${dp.toFixed(2)} m off; height ${before.p[1].toFixed(2)} to ${after.p[1].toFixed(2)}`);
  ok(`${name}: the boat is where she was left`, db < 6, `${db.toFixed(2)} m off, moored ${before.moored} to ${after.moored}, anchor ${before.anchor} to ${after.anchor}`);
  // a moored boat is made fast again once her berth exists (a town's quay is built a few seconds after the load)
  if (before.moored) {
    const again = await G.until((T) => !!T.docking.moored, 60);
    const b2 = await snapshot(G);
    ok(`${name}: she is moored at her berth again`, again && b2.berth === before.berth, `berth ${before.berth} to ${b2.berth}; moored at once: ${after.moored}; she lay ${Math.hypot(b2.b[0] - before.b[0], b2.b[1] - before.b[1]).toFixed(2)} m from where she was`);
    if (again && !after.moored) C.note(`${name}: for a moment after Continue she was not moored (her berth was not built yet); she drifted ${Math.hypot(b2.b[0] - before.b[0], b2.b[1] - before.b[1]).toFixed(2)} m`);
  }
  return { before, after };
}
async function saveHome(C) {
  const { ok } = C;
  // saved standing on the home jetty, the boat moored beside it
  if (await C.G.ev(() => window.__tw.player.mode !== 'walk')) await stepAshore(C, 'the home jetty');
  await C.G.tick(1.5);
  const r = await saveAndComeBack(C, 'on the home jetty');
  ok('a save made on foot on the jetty loads on foot there, not at the helm', r.after.mode === 'walk', r.after.mode);
  const G = C.G;
  const st = await G.standAt('market');
  ok('after the reload the market stall still answers E', !!st && /market/i.test(st.prompt), JSON.stringify(st));
}

// ---- 8. Gullhaven: trade goods, the quay market and its orders, the tavern, the job board ----------------------------------
async function gullhaven(C) {
  const { G, ok } = C;
  await at(G, 'gull: sail to Gullhaven');
  ok('back aboard at the home jetty with E', await goAboard(C));
  const co = await castOff(C); ok('cast off from the home jetty', co.ok, JSON.stringify(co));
  await moor(C, 'gull:r', 'Gullhaven\'s quay');
  await ashoreAt(C, 'Gullhaven\'s quay');
  await G.ev(async () => { const T = window.__tw; for (let s = 0; s < 120 && !T.town.built; s += 0.5) { T.advance(0.5); await new Promise((r) => setTimeout(r, 0)); } });
  await closePanels(G);
  if (await G.ev(() => { const h = window.__tw.state.g.time / 1200 * 24; return h < 8 || h > 17; })) await setHour(G, 10);
  // the trade counter: the cargo from the Key is sold where it is wanted, and a request is booked
  await at(G, 'gull: trade counter');
  if (await useE(C, 'trade-cliffs', /trade goods/i, { name: 'the trade counter' })) {
    const e0 = await G.ev(() => ({ cargo: window.__tw.economy.cargo().map((c) => [c.good, c.n]), money: window.__tw.state.g.money, booked: window.__tw.economy.booked().length }));
    const sell = await G.ev(() => { const b = [...document.querySelectorAll('[data-act="tr-sell"]')].filter((x) => !x.disabled).sort((p, q) => q.dataset.n - p.dataset.n)[0]; return b ? { good: b.dataset.good, n: b.dataset.n } : null; });
    if (sell) await clickOr(C, `[data-act="tr-sell"][data-good="${sell.good}"][data-n="${sell.n}"]`, 'trade counter');
    const e1 = await G.ev(() => ({ cargo: window.__tw.economy.cargo().map((c) => [c.good, c.n]), money: window.__tw.state.g.money }));
    ok('the cargo carried from the Key is sold at Gullhaven for more than it cost', !!sell && e1.money > e0.money && e1.cargo.length < e0.cargo.length && (!C.cargoCost || e1.money - e0.money > C.cargoCost), `${JSON.stringify(e0.cargo)} sold for ${e1.money - e0.money} coins${C.cargoCost ? ` (bought for ${C.cargoCost})` : ''}`);
    const book = await clickOr(C, '[data-act="tr-book"]', 'trade counter');
    const e2 = await G.ev(() => ({ booked: window.__tw.economy.booked().map((r) => r.key || r.id || r) }));
    ok('a request on the counter is booked', book && e2.booked.length > e0.booked, JSON.stringify(e2.booked).slice(0, 200));
    await G.press('Escape');
    ok('Esc closes the trade counter', await G.ev(() => !window.__tw.trade.isOpen && !window.__tw.state.paused), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);
  // the quay market: a cooked dish sold to the tavern, an order taken from the posters, stores bought
  await at(G, 'gull: quay market');
  if (await useE(C, 'quay-market', /quay market/i, { name: 'the quay market' })) {
    const c0 = await G.ev(() => { const c = window.__tw.state.g.cook; return { dishes: c.dishes.length, orders: c.orders.act.length, onion: c.pantry.onion | 0, money: window.__tw.state.g.money }; });
    if (c0.dishes) {
      await G.click('[data-act="tab"][data-tab="dishes"]'); await G.tick(0.1);
      await clickOr(C, '[data-act="sell-dish"]', 'quay market');
      const c1 = await G.ev(() => ({ dishes: window.__tw.state.g.cook.dishes.length, money: window.__tw.state.g.money }));
      ok('the dish cooked on the Key is sold to the Gull and Anchor', c1.dishes === c0.dishes - 1 && c1.money > c0.money, `${c1.money - c0.money} coins`);
    } else C.note('no cooked dish aboard to sell at the quay market (it was cooked in the step before; this run started later)');
    const m1 = await money(G);
    ok('the Orders tab is there', await G.click('[data-act="tab"][data-tab="orders"]')); await G.tick(0.1);
    const posters = await G.ev(() => [...document.querySelectorAll('.twm-row')].filter((e) => e.offsetParent).map((e) => e.textContent.trim().replace(/\s+/g, ' ').slice(0, 120)));
    await clickOr(C, '[data-act="accept"]', 'orders');
    const c2 = await G.ev(() => { const c = window.__tw.state.g.cook; return { orders: c.orders.act.map((o) => o.id), canHand: [...document.querySelectorAll('[data-act="deliver"]')].filter((b) => !b.disabled).length, rows: [...document.querySelectorAll('[data-act="deliver"]')].length }; });
    ok('an order is taken from the posters on the quay and is listed with what it wants', c2.orders.length === c0.orders + 1 && c2.rows >= 1, `${JSON.stringify(c2)}; posters: ${posters.join(' | ').slice(0, 300)}`);
    C.note(`quay orders today: ${posters.join(' | ').slice(0, 400)}`);
    await G.click('[data-act="tab"][data-tab="buy"]'); await G.tick(0.1);
    await clickOr(C, '[data-act="buy"][data-id="onion"][data-n="5"]', 'quay market');
    const c3 = await G.ev(() => ({ onion: window.__tw.state.g.cook.pantry.onion | 0, money: window.__tw.state.g.money }));
    ok('onions are bought for the pantry at the quay market', c3.onion === c0.onion + 5 && c3.money < m1 + 1, `${c0.onion} to ${c3.onion}`);
    await G.press('Escape');
    ok('Esc closes the quay market', await G.ev(() => !window.__tw.cooking.isOpen && !window.__tw.state.paused), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);
  // the tavern: a drink for Old Tam and what he tells
  await at(G, 'gull: tavern');
  if (await useE(C, 'tavern', /Gull and Anchor/i, { name: 'the tavern' })) {
    const m0 = await money(G);
    const drink = await clickOr(C, '.twt-panel [data-act="rumour"]', 'tavern');
    const told = await G.ev(() => ({ text: ((document.querySelector('.twt-panel blockquote') || {}).textContent || '').trim(), money: window.__tw.state.g.money }));
    ok('a drink for Old Tam is paid for and he tells a rumour', drink && told.text.length > 20 && told.money < m0, `"${told.text.slice(0, 110)}", ${m0 - told.money} coins`);
    await G.press('Escape');
  }
  await closePanels(G);
  // the job board
  await at(G, 'gull: job board');
  if (await useE(C, 'board-gull', /job board/i, { name: 'the job board' })) {
    const tabs0 = await dom(G, '[data-act="tab"]');
    const take = await clickOr(C, '[data-act="accept"]', 'job board');
    await G.tick(0.2);
    const tabs1 = await dom(G, '[data-act="tab"]');
    const n = (t) => +((/Your jobs \((\d+)/.exec(t) || [])[1] ?? -1);
    ok('a job is taken from the board and is counted among yours', take && n(tabs1) === n(tabs0) + 1, `${tabs0.slice(0, 120)} -> ${tabs1.slice(0, 120)}`);
    await G.press('Escape');
    ok('Esc closes the job board', await G.ev(() => !window.__tw.missions.isOpen && !window.__tw.state.paused), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);
  ok('back aboard at the quay with E', await goAboard(C));
}

// ---- 9. the voyage north: the world chart, a watch, the open sea, landfall at Ravenhithe -------------------------------------
/** The in-page sailing helper (after tests/region/voyage-north.mjs): the keeper's heading is set toward the mark, tacking when the
 *  wind heads her; the watch is stood again by its own start() after each course change (the first one is a real click). */
const installSailing = (G) => G.ev(async () => {
  if (window.__fs) return true;
  const tw = window.__tw, B = tw.boat, V = window.__twVoyage, g = tw.state.g;
  const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js');
  const HOME = (await import('/regions/home/region.js')).default, NORTH = (await import('/regions/north/region.js')).default;
  const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const gl = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const E = window.__fs = { tw, B, V, g, O, Rg, HOME, NORTH, ringOf, gl, tick, restarts: 0, whys: [], shifts: 0, tacks: 0, side: 0, from: null, tackMode: false };
  E.frame = (dt) => { const seq = O.ORIGIN.seq; tw.advance(dt, dt); if (O.ORIGIN.seq !== seq) { E.shifts++; tw.map.update(0); } };
  E.ensureWatch = () => { if (V.on) return true; const c = V.canStart(); if (!c.ok) { E.whys.push(c.text); if (E.whys.length > 20) E.whys.shift(); return false; } const r = V.start(); if (r.ok) E.restarts++; return r.ok; };
  E.steer = (to) => {
    const P = tw.yard.pilot, [x, z] = gl(), d = Math.atan2(to.x - x, to.z - z), ws = tw.ocean.wind.speed;
    const pn = V.polarNow(), wd = wrapPi(pn.twa + B.heading - Math.PI);
    const sp = (hh) => V.polar(wrapPi(wd + Math.PI - hh), ws).speed;
    let want = d;
    if (E.tackMode ? sp(d) < 2.6 : sp(d) < 1.6) {
      E.tackMode = true;
      const A = 1.15, hs = [wrapPi(wd + Math.PI + A), wrapPi(wd + Math.PI - A)], sideOf = (q) => Math.sign(Math.sin(q - d));
      if (!E.from) E.from = { x, z, d };
      const f = E.from, p = [Math.cos(f.d), -Math.sin(f.d)], xt = (x - f.x) * p[0] + (z - f.z) * p[1];
      if (!E.side) E.side = sideOf(hs[0]) * Math.cos(hs[0] - d) >= sideOf(hs[1]) * Math.cos(hs[1] - d) ? sideOf(hs[0]) : sideOf(hs[1]);
      if (xt * E.side > 7000) E.side = -E.side;
      want = sideOf(hs[0]) === E.side ? hs[0] : hs[1];
    } else { E.from = null; E.side = 0; E.tackMode = false; }
    if (Math.abs(wrapPi(want - P.hdg)) > 0.1 || !P.on) { const was = V.on; if (was) V.stop('key', null); P.on = true; P.compass = true; P.hdg = want; B.heading = want; if (was) E.ensureWatch(); E.tacks++; }
  };
  E.sail = async (until, max, { h = 1 / 30, batch = 1, to = null, watch = true } = {}) => {
    for (let i = 0; i < max && !until(); i += batch) { if (to && i % 5 === 0) E.steer(to); if (watch) E.ensureWatch(); for (let k = 0; k < batch; k++) E.frame(h); await tick(); }
    return until();
  };
  /** At the helm 900 m inside the ring of a region (centre c), on the line to `to`, the keeper on its bearing: the sail out to the ring is waiting. */
  E.startOut = (c, ring, to) => {
    const dx = to.x - c.x, dz = to.z - c.z, d = Math.hypot(dx, dz), r = ring - 900;
    B.position.set(c.x - O.ORIGIN.x + dx / d * r, 0, c.z - O.ORIGIN.z + dz / d * r); B.speed = 3;
    const [x, z] = gl(), hdg = Math.atan2(to.x - x, to.z - z), P = tw.yard.pilot; P.on = true; P.compass = true; P.hdg = hdg; B.heading = hdg;
    tw.cam.reset(hdg); tw.cam.settle(); E.from = null; E.side = 0; E.tackMode = false;
  };
  E.anchorSpot = (I) => { for (let d = (I.r || 0) + 40; d < (I.r || 0) + 1800; d += 20) for (const [ux, uz] of [[-1, 0], [0, 1], [1, 0], [0, -1]]) { const x = I.x + ux * d, z = I.z + uz * d, depth = -tw.world.groundAt(x, z); if (depth >= 4 && depth <= 35) return { x, z, depth }; } return null; };
  return true;
});
/** The map (M), its World button, the Destination list and "Set waypoint", all real keys and clicks. */
async function planTo(C, key) {
  const { G } = C;
  await closePanels(G);
  await G.press('KeyM');
  if (!(await G.ev(() => !!window.__tw.map.isOpen))) { C.note('M did not open the map; opened by a hook'); await G.ev(() => window.__tw.map.open()); }
  const opened = await G.click('.twmap .twwc-open'); await G.tick(0.2);
  const opts = await G.ev(() => [...document.querySelectorAll('.twwc select option')].map((x) => ({ v: x.value, t: x.textContent })));
  const has = opts.some((o) => o.v === key);
  if (has) await G.page.selectOption('.twwc select', key);
  await G.tick(0.1);
  const plan = await G.ev(() => ((document.querySelector('.twwc .twwc-plan') || {}).textContent || '').replace(/\s+/g, ' '));
  const set = await G.click('.twwc [data-a="wp"]'); await G.tick(0.2);
  const wp = await G.ev(() => { const w = window.__tw.state.g.waypoint; return w ? { ...w } : null; });
  for (let k = 0; k < 4 && await G.ev(() => !!window.__tw.map.isOpen); k++) await G.press('Escape');
  if (await G.ev(() => !!window.__tw.map.isOpen)) await G.ev(() => window.__tw.map.close());
  await closePanels(G);
  return { opened, opts, has, plan, set, wp };
}
/** The pause menu's "Stand a watch" (a real click). */
async function standWatch(C) {
  const { G } = C;
  const clicked = await pauseMenu(G, /^Stand a watch/);
  await G.page.waitForTimeout(120); await G.tick(0.3);
  return { clicked, on: await G.ev(() => !!window.__twVoyage.on), why: await G.ev(() => window.__twVoyage.on ? '' : window.__twVoyage.canStart().text), msg: await G.ev(() => window.__tw.player.message || '') };
}
async function voyageNorth(C) {
  const { G, ok } = C;
  await at(G, 'north: plan');
  ok('aboard at Gullhaven', await goAboard(C));
  const co = await castOff(C); ok('cast off from Gullhaven\'s quay', co.ok, JSON.stringify(co));
  const chart0 = await G.ev(() => ((window.__tw.state.g.chart || {}).regions || {}).north || null);
  ok('the cold north is on the world chart (from the chart bought on the Key)', !!chart0 && !!chart0.state, JSON.stringify(chart0).slice(0, 160));
  const P1 = await planTo(C, 'north:ravenhithe');
  ok('M opens the map, the World button the world chart, and the Destination list offers Ravenhithe', P1.opened && P1.has, P1.opts.map((o) => o.t).join(' | ').slice(0, 300));
  ok('the plan gives the distance and the stores the passage needs', /Distance\s*\d+ km/.test(P1.plan) && /Stores/i.test(P1.plan), P1.plan.slice(0, 160));
  ok('"Set waypoint" puts the waypoint on Ravenhithe in the north', P1.set && !!P1.wp && P1.wp.region === 'north', JSON.stringify(P1.wp));
  if (!P1.wp || P1.wp.region !== 'north') { await G.ev(async () => { const N = (await import('/regions/north/region.js')).default, a = N.approaches.find((q) => q.id === 'ravenhithe'); window.__tw.state.g.waypoint = { x: N.at.x + a.x, z: N.at.z + a.z, gx: Math.round(N.at.x + a.x), gz: Math.round(N.at.z + a.z), region: 'north' }; }); C.note('the waypoint was set by a hook so the voyage could go on'); }
  await installSailing(G);
  // the sail out to the edge of the home sea is waiting: she is put 900 m inside it, on her course, the keeper holding it
  await at(G, 'north: the watch');
  const st = await G.ev(() => { const E = window.__fs, g = E.g, to = { x: g.waypoint.gx, z: g.waypoint.gz }; E.to = to; E.tw.player.setMode('helm'); E.tw.weather.force('calm', { instant: true }); E.startOut({ x: 0, z: 0 }, E.ringOf(E.HOME), to); for (let i = 0; i < 90; i++) E.frame(1 / 30);
    return { can: E.V.canStart(), keeper: !!E.tw.yard.pilot.on, vane: (E.tw.yard.record.up || {}).vane | 0, stores: E.V.stores && E.V.stores.view ? E.V.stores.view() : null }; });
  ok('out near the edge of the home sea, on the keeper, a watch can be stood', st.can.ok && st.keeper && st.vane >= 2, JSON.stringify(st).slice(0, 300));
  const W1 = await standWatch(C);
  ok('"Stand a watch" in the pause menu starts the watch', W1.clicked && W1.on, JSON.stringify(W1));
  if (!W1.on) { await G.ev(() => window.__fs.ensureWatch()); C.note('the watch was started by its own call so the voyage could go on'); }
  const t0 = await G.ev(() => ({ t: window.__tw.clock.t, day: window.__tw.state.g.day, time: window.__tw.state.g.time }));
  const S1 = await G.ev(async () => { const E = window.__fs, out = {}; out.left = await E.sail(() => E.Rg.REGION.id === 'open', 30000, { to: E.to }); const v = E.g.voyage; out.voyage = v && { from: v.from, to: v.to, sea: v.sea }; return out; });
  ok('she crosses out of the home sea on watch, and a voyage is under way bound for the north', S1.left && !!S1.voyage && S1.voyage.from === 'home' && S1.voyage.to === 'north', JSON.stringify(S1));
  // any key takes the helm back
  await at(G, 'north: the open sea');
  await G.ev(async () => { const E = window.__fs; await E.sail(() => false, 600, { h: 0.1, batch: 10, to: E.to }); });
  // Something out here (a whale pod, a derelict, a squall) calls you up and holds the watch off while it lasts (voyage-rules.js
  // 'hazard'); the seeded run can end the sail above in one. She sails on, as a player would, until it has passed and the watch
  // is stood again; one that never passes fails the check below.
  const held = await G.ev(async () => { const E = window.__fs, enc = E.tw.encounters, sea = () => (enc && enc.seaActive ? enc.seaActive() : []);
    if (E.V.on) return null; const why = E.V.canStart().text, ids = sea().join(','); await E.sail(() => E.V.on, 6000, { h: 0.1, batch: 10, to: E.to }); return { why, ids, on: E.V.on, now: sea().join(',') }; });
  if (held) C.note(`the watch was off after the sail (${held.why}${held.ids ? ': ' + held.ids : ''}); sailed on until it was stood again: ${JSON.stringify(held)}`);
  const onBefore = await G.ev(() => !!window.__twVoyage.on);
  await G.press('KeyW', 0.3);
  const offAfter = await G.ev(() => ({ on: !!window.__twVoyage.on, msg: window.__tw.player.message || '', mode: window.__tw.player.mode }));
  ok('on watch on the open sea, any key takes the helm back', onBefore && !offAfter.on, `${JSON.stringify(offAfter)}`);
  const W2 = await standWatch(C);
  ok('the watch is stood again from the pause menu on the open sea', W2.clicked && W2.on, JSON.stringify(W2));
  const S2 = await G.ev(async () => { const E = window.__fs, { tw, g, Rg, NORTH, gl } = E, out = {}, to = E.to;
    const far = () => Math.hypot(gl()[0] - to.x, gl()[1] - to.z);
    out.mid = await E.sail(() => far() < 60000, 40000, { h: 0.1, batch: 10, to });
    tw.map.update(0); tw.compass.update(0); out.compassMid = tw.compass.debug.waypoint && { ...tw.compass.debug.waypoint }; out.farMid = Math.round(far());
    out.near = await E.sail(() => Math.hypot(gl()[0] - NORTH.at.x, gl()[1] - NORTH.at.z) < 26000, 40000, { h: 0.1, batch: 10, to });
    out.arrived = await E.sail(() => Rg.REGION.id === 'north', 30000, { h: 1 / 30, batch: 5, to });
    for (let i = 0; i < 300 && Rg.REGION.id === 'north' && tw.regionLoader && tw.regionLoader.state !== 'north'; i++) { E.frame(1 / 30); await E.tick(); }
    out.loader = tw.regionLoader.state; out.charted = g.chart.regions.north && g.chart.regions.north.state;
    out.shifts = E.shifts; out.restarts = E.restarts; out.tacks = E.tacks; out.whys = E.whys.slice(-3); out.stores = E.V.stores && E.V.stores.view ? E.V.stores.view() : null;
    return out; });
  const t1 = await G.ev(() => ({ t: window.__tw.clock.t, day: window.__tw.state.g.day }));
  C.note(`the passage north: ${S2.shifts} origin shifts, ${S2.restarts} watches stood again after a course change, ${S2.tacks} course changes, day ${t0.day} to day ${t1.day}; stores ${JSON.stringify(S2.stores)}`);
  ok('half way the compass still points at Ravenhithe, at its real distance', S2.mid && !!S2.compassMid && Math.abs(S2.compassMid.dist - S2.farMid) < 400, `${JSON.stringify(S2.compassMid)} against ${S2.farMid} m`);
  ok('she crosses the open sea to the north\'s edge, the origin shifting under her', S2.near && S2.shifts >= 8, `${S2.shifts} shifts ${S2.whys.join(' | ')}`);
  ok('she sails in and the cold north loads round her', S2.arrived && S2.loader === 'north', `${S2.loader} ${S2.whys.join(' | ')}`);
  ok('the north is charted', S2.charted === 'charted', String(S2.charted));
  // landfall: the anchorage off Ravenhithe (the last few km are placed), X lets the anchor go
  await at(G, 'north: landfall');
  await G.ev(async () => { const E = window.__fs, { B, g, V } = E; if (V.on) V.stop('key', null); E.tw.yard.pilot.on = false; B.position.set(g.waypoint.x, 0, g.waypoint.z); B.speed = 0; for (let i = 0; i < 10; i++) E.frame(1 / 30); });
  await G.press('KeyX');
  const down = await G.until((T) => T.boat.anchorState === 'set', 60);
  await G.tick(2);
  const L1 = await G.ev(() => { const g = window.__tw.state.g, L = g.chart.log.at(-1); return { closed: g.voyage == null, last: L && { from: L.from, to: L.to, open: !!L.open, km: Math.round(L.km) }, depth: Math.round(-window.__tw.world.groundAt(window.__tw.boat.position.x, window.__tw.boat.position.z)), msg: window.__tw.player.message || '' }; });
  ok('X anchors her in the anchorage off Ravenhithe', down, JSON.stringify(L1));
  ok('landfall closes the voyage and the passage is in the log', L1.closed && !!L1.last && !L1.last.open && L1.last.km > 100, JSON.stringify(L1));
  const who = await G.ev(() => ({ pet: !!window.__tw.pet.has, crew: window.__tw.roster.aboard().map((m) => m.id), region: window.__tw.regionLoader.state }));
  ok('the cat and the hired hand came north with her', who.pet && who.crew.length >= 1, JSON.stringify(who));
}

// ---- 10. Ravenhithe: cold water, the quay, the stall and the drysuit, the hearth, the smokehouse, the racks, a cold dive ------
/** At anchor, from the helm: up from the helm, to the rail, E over the side. */
async function overboard(C, name) {
  const { G, ok } = C;
  if (await G.ev(() => window.__tw.player.mode === 'helm')) { await G.press('KeyE'); await G.tick(0.3); }
  let p = '';
  for (let k = 0; k < 30; k++) { p = await G.ev((k) => { const T = window.__tw; if (T.player.mode !== 'crew') return 'mode ' + T.player.mode; if (k > 0) T.crew.standAt(((k % 3) - 1) * 0.7, -1 - (k % 6) * 0.5); T.advance(0.15); return T.player.prompt || ''; }, k); if (/overboard|ladder/i.test(p) || /^mode/.test(p)) break; }
  ok(`${name}: on deck the game offers to go over the side`, /overboard|ladder/i.test(p), `prompt "${p}"`);
  await G.press('KeyE');
  return ok(`${name}: E puts you in the water`, await G.until((T) => T.player.mode === 'swim' || T.player.mode === 'dive', 15), await G.ev(() => window.__tw.player.mode));
}
/** In the water for a while: how fast the cold meter fills (per minute). */
async function chill(G, secs = 20) {
  return G.ev(async (secs) => { const T = window.__tw, c0 = T.cold.meter; for (let s = 0; s < secs; s += 0.5) { T.advance(0.5); if ((s * 2) % 10 === 0) await new Promise((r) => setTimeout(r, 0)); }
    return { temp: T.cold.temp, suit: !!T.cold.drysuit, from: +c0.toFixed(3), to: +T.cold.meter.toFixed(3), perMin: +((T.cold.meter - c0) / secs * 60).toFixed(3), mode: T.player.mode, msg: T.player.message || '' }; }, secs);
}
/** The berth nearest a place (the boat must be within reach of the docks for them to be listed). */
const berthNear = (G, id) => G.ev((id) => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === id), bs = T.docking.berths(); if (!bs.length) return null;
  const p = it || T.boat.position; let best = null, bd = 1e9; for (const b of bs) { const d = Math.hypot(b.ox - p.x, b.oz - p.z); if (d < bd) { bd = d; best = b.id; } } return best; }, id);
/** Ashore from a berth away from home: stepAshore, with footing found beside her if the prompt is not offered. */
async function ashoreAt(C, name) {
  const { G } = C;
  if (await G.ev(() => window.__tw.player.mode === 'walk')) return true;
  if (await G.ev(() => window.__tw.player.mode === 'helm')) { await G.press('KeyE'); await G.tick(0.3); }
  // on deck, a few steps at a time until the game offers to step ashore (k0: where the search starts on deck)
  const search = async (k0) => { let q = '';
    for (let k = k0; k < k0 + 61; k++) {
      q = await G.ev((k) => { const T = window.__tw; if (T.player.mode !== 'crew') return 'mode ' + T.player.mode; if (k > 0) T.crew.standAt(((k % 5) - 2) * 0.55, ((k % 12) - 6) * 0.5); T.advance(0.15); return T.player.prompt || ''; }, k);
      if (/ashore/i.test(q) || /^mode/.test(q)) break;
    }
    return q; };
  let p = await search(0);
  const berth = await G.ev(() => window.__tw.docking.info().berth || 'not moored');
  C.noShore = C.noShore || {};
  const offered = /ashore/i.test(p);
  if (offered || !C.noShore[berth]) C.ok(`${name}: on deck beside the quay the game offers to step ashore`, offered, `prompt "${p}" at berth ${berth}`);
  if (!offered) C.noShore[berth] = true;
  if (offered) {
    // The ship's cat wanders the deck: when it comes up between reading the prompt and the key, the prompt is "E pet Biscuit"
    // and E pets it, as the prompt says. Then, as a player would, a step elsewhere on deck and E again. E with "E step ashore"
    // showing that does not put you ashore fails at once.
    let went = false, info = '';
    for (let tries = 0; tries < 3 && !went; tries++) {
      if (tries) { p = await search(7 * tries); if (!/ashore/i.test(p)) break; }
      await G.press('KeyE'); went = await G.until((T) => T.player.mode === 'walk', 8);
      if (went) break;
      const st = await G.ev(() => { const T = window.__tw, p = T.player.position, b = T.boat.position; return { mode: T.player.mode, prompt: T.player.prompt, msg: T.player.message || '', p: [p.x, p.y, p.z].map((v) => +v.toFixed(2)), b: [b.x, b.y, b.z].map((v) => +v.toFixed(2)), speed: +T.boat.speed.toFixed(2), near: { ...T.player.near, use: T.player.near.use && T.player.near.use.id } }; });
      info = JSON.stringify(st);
      if (/ashore/i.test(st.prompt) || st.mode !== 'crew') break;
      C.note(`${name}: E went to "${st.prompt}" (${st.msg}); a step elsewhere on deck and E again`);
    }
    return C.ok(`${name}: E puts you ashore`, went, went ? '' : info);
  }
  const put = await G.ev(() => { const T = window.__tw, b = T.boat.position, W = T.world; for (let r = 2; r <= 14; r += 0.5) for (let a = 0; a < 6.28; a += 0.2) { const x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r, y = W.walkHeight(x, z); if (Number.isFinite(y) && y > 0.4) { T.player.setMode('walk', { x, z }); T.advance(0.3); return { x, z, y }; } } return null; });
  C.note(`${name}: put ashore by a hook (${JSON.stringify(put)})`);
  return false;
}
async function ravenhithe(C) {
  const { G, ok } = C;
  await at(G, 'raven: fishing at anchor');
  await G.ev(async () => { const T = window.__tw; for (let i = 0; i < 400 && T.regionLoader.state !== 'north'; i++) { T.advance(0.1); await new Promise((r) => setTimeout(r, 0)); } });
  ok('the cold north is loaded round the boat', await G.ev(() => window.__tw.regionLoader.state === 'north'), await G.ev(() => window.__tw.regionLoader.state));
  await takeHelm(C);
  if (await G.ev(() => window.__tw.boat.anchorState !== 'set')) { await G.press('KeyX'); await G.until((T) => T.boat.anchorState === 'set', 60); }
  // fish for the hearth, the smokehouse and the racks
  // (which fish bites is waiting: the rod is given the north's own kinds, one that dries and one that smokes)
  const ways = await G.ev(async () => { const K = await import('/cooking.js'), N = await import('/regions/north/trade.js'), out = { smoke: null, dry: null };
    for (const id of [...(N.TRADE.stall.fish || []), 'herring', 'atlanticherring', 'atlanticcod', 'saithe', 'wolffish', 'atlmackerel']) { const w = K.keepWays(id); if (!out.smoke && w.includes('smoke')) out.smoke = id; if (!out.dry && w.includes('dry') && id !== out.smoke) out.dry = id; }
    return out; });
  if (await G.ev(() => window.__tw.player.tool !== 'rod')) await G.press('Digit2');
  await G.ev(() => { window.__tw.fishing.debug.fastBite = true; });
  const bagN = () => G.ev(() => window.__tw.state.g.bag.length + window.__tw.state.g.hold.length);
  let got = 0;
  for (const sp of [ways.dry, ways.dry, ways.smoke, ways.smoke]) {
    const n0 = await bagN();
    await G.ev((sp) => { window.__tw.fishing.debug.forceSpecies = sp; }, sp);
    const r = await catchFish(G, async () => (await bagN()) > n0, 200);
    if (r.done) got++; else C.note(`rod in the north: no fish aboard this time (${JSON.stringify(r)}, last end "${await G.ev(() => window.__tw.fishing.debug.lastEnd)}")`);
    await G.tick(1.5);
    for (let k = 0; k < 6 && await G.ev(() => window.__tw.fishing.state !== 'idle'); k++) await G.tick(1);
  }
  await G.ev(() => { window.__tw.fishing.debug.fastBite = false; window.__tw.fishing.debug.forceSpecies = null; });
  ok('the rod lands four fish at anchor off Ravenhithe', got === 4, `${got} of 4 (asked for ${ways.dry} and ${ways.smoke}); aboard ${JSON.stringify(await G.ev(() => [...window.__tw.state.g.bag, ...window.__tw.state.g.hold].map((f) => f.speciesId)))}`);
  // the water without the drysuit
  await at(G, 'raven: cold water, no suit');
  let cold1 = null;
  if (await overboard(C, 'off Ravenhithe')) {
    cold1 = await chill(G, 20);
    ok('the water is cold here and chills a swimmer fast', cold1.temp != null && cold1.temp < 12 && !cold1.suit && cold1.perMin > 0.1, JSON.stringify(cold1));
    ok('back aboard from the cold water with E', await boardFromWater(C));
  }
  // the quay
  await at(G, 'raven: quay');
  await takeHelm(C);
  await G.press('KeyX');
  ok('X weighs the anchor', await G.until((T) => T.boat.anchorState === 'up', 60), await G.ev(() => window.__tw.boat.anchorState));
  // (the pull in to the quay is waiting: she is put within sight of it, and then alongside)
  await G.ev(() => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'ravenhithe-shed') || T.state.interactables.find((i) => /^ravenhithe-/.test(i.id)); if (it) { T.boat.position.set(it.x, 0, it.z); T.advance(0.2); } });
  const bid = C.northBerth = await berthNear(G, 'ravenhithe-hearth');
  ok('Ravenhithe\'s quay has a berth', !!bid, String(bid));
  if (bid) await moor(C, bid, 'Ravenhithe\'s quay');
  await ashoreAt(C, 'Ravenhithe\'s quay');
  const warm = await G.ev(() => +window.__tw.cold.meter.toFixed(3));
  if (cold1) ok('out of the water the cold wears off', cold1.to > 0 && warm < cold1.to, `${cold1.to} on coming aboard, ${warm} on the quay`);
  // the bag is full with the four fish just caught and the finds Sell all keeps (SH-05), and a bundle of stockfish goes in the
  // bag: as a player would, the finds (no use at the hearth or the racks) go to the hold first, from the quay beside her (I, then
  // the find's own "To hold"); the fish stay in the bag for the hearth, the smokehouse and the racks
  if (await G.ev(() => window.__tw.state.bagFull())) {
    await G.press('KeyI'); await G.tick(0.2);
    await G.clickText('.inv-panel', /^Bag$/); await G.tick(0.1);
    const finds = await G.ev(() => window.__tw.state.g.bag.filter((f) => /^loot-/.test(f.speciesId)).map((f) => f.id));
    let stowed = finds.length > 0;
    for (const id of finds) { stowed = (await G.click(`.inv-panel .inv-row[data-id="${id}"] [data-a="move"]`)) && stowed; await G.tick(0.15); }
    const bg = await G.ev(() => ({ bag: window.__tw.state.g.bag.map((f) => f.speciesId), full: window.__tw.state.bagFull() }));
    ok('the finds in the full bag go to the hold from the quay with their "To hold"', stowed && !bg.full, `${finds.length} finds; ${JSON.stringify(bg)}`);
    await G.press('KeyI'); await G.tick(0.2); if (await G.ev(() => window.__tw.inv.isOpen)) await G.ev(() => window.__tw.inv.close());
  }
  // the stall: Brenna keeps it; talking to her opens it
  await at(G, 'raven: stall');
  if (await G.ev(() => { const h = window.__tw.state.g.time / 1200 * 24; return h < 7 || h > 11.5; })) await setHour(G, 9);
  let talk = null;
  for (let k = 0; k < 40 && !(talk && /talk/i.test(talk.prompt)); k++) { await G.tick(3); talk = await G.standAt(/^ravenhithe-brenna$/); }
  ok('Brenna is at her stall in the morning and the prompt offers to talk to her', !!talk && /talk/i.test(talk.prompt), JSON.stringify(talk));
  await G.press('KeyE'); await G.tick(0.3);
  let stall = await G.ev(() => ({ open: !!window.__tw.trade.isOpen, stall: window.__tw.trade.stall, msg: window.__tw.player.message || '' }));
  ok('talking to her opens the stall', stall.open && stall.stall === 'north', JSON.stringify(stall));
  if (!stall.open) { await closePanels(G); const o = await G.ev(() => window.__tw.regionLoader.regions.get('north').sys.trade.openStall()); C.note(`the stall did not open from the keeper (${stall.msg}); opened by its own call: ${o}`); stall = { open: o }; }
  if (stall.open) {
    const s0 = await G.ev(() => { const T = window.__tw, g = T.state.g; return { money: g.money, suit: !!(g.upgrades && g.upgrades.drysuit), potato: (g.cook.pantry.potato | 0), butter: (g.cook.pantry.butter | 0), stock: g.bag.filter((f) => f.speciesId === 'loot-stockfish').length }; });
    await clickOr(C, '[data-act="st-buy"][data-line="drysuit"]', 'stall');
    await clickOr(C, '[data-act="st-buy"][data-line="drysuit"]', 'stall');   // Phase 14 (SH-04): a purchase of 500 coins or more takes a second press
    await clickOr(C, '[data-act="st-buy"][data-line="potato"][data-n="5"]', 'stall');
    await clickOr(C, '[data-act="st-buy"][data-line="butter"][data-n="1"]', 'stall');
    await clickOr(C, '[data-act="st-buy"][data-line="stockfish"][data-n="1"]', 'stall');
    const s1 = await G.ev(() => { const T = window.__tw, g = T.state.g; return { note: ((document.querySelector('.twm-note') || {}).textContent || '').slice(0, 120), bag: `${g.bag.length}/${T.state.stat('bagSlots')}`, money: g.money, suit: !!(g.upgrades && g.upgrades.drysuit), cold: !!T.cold.drysuit, potato: (g.cook.pantry.potato | 0), butter: (g.cook.pantry.butter | 0), stock: g.bag.filter((f) => f.speciesId === 'loot-stockfish').length }; });
    ok('the drysuit is bought at the stall and is worn', !s0.suit && s1.suit && s1.cold && s0.money - s1.money >= 1800, JSON.stringify(s1));
    ok('potatoes and butter go into the pantry, a bundle of stockfish into the bag', s1.potato === s0.potato + 5 && s1.butter === s0.butter + 1 && s1.stock === s0.stock + 1, JSON.stringify(s1));
    await G.press('Escape');
    ok('Esc closes the stall', await G.ev(() => !window.__tw.trade.isOpen && !window.__tw.state.paused), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);
  // the hall's hearth, the smokehouse, the racks
  await at(G, 'raven: hearth');
  if (await useE(C, 'ravenhithe-hearth', /hearth|cook/i, { name: 'the hall hearth' })) {
    ok('the hearth opens the cook panel', await G.ev(() => !!window.__tw.cooking.isOpen));
    await G.click('[data-act="tab"][data-tab="cook"]'); await G.tick(0.1);
    await cookOne(C, 'cooking at the hall hearth');
    await G.press('Escape');
  }
  await closePanels(G);
  await at(G, 'raven: smokehouse and racks');
  for (const [id, re, how, name] of [['ravenhithe-smokehouse', /smoke/i, 'smoke', 'the smokehouse'], ['ravenhithe-racks', /dry|rack/i, 'dry', 'the drying racks']]) {
    if (!(await useE(C, id, re, { name }))) continue;
    if (!(await G.ev((how) => !!document.querySelector(`[data-act="pres"][data-how="${how}"]`), how))) { await G.click('[data-act="tab"][data-tab="keep"]'); await G.tick(0.1); }
    const did = await clickOr(C, `[data-act="pres"][data-how="${how}"]:not([disabled])`, name);
    const kept = await G.ev(() => [...window.__tw.state.g.bag, ...window.__tw.state.g.hold].filter((f) => f.pres).map((f) => `${f.pres}:${f.speciesId}`));
    ok(`${name}: a fish is ${how === 'smoke' ? 'smoked' : 'dried'} there`, did && kept.some((k) => k.startsWith(how + ':')), kept.join(',') || 'nothing kept');
    await G.press('Escape');
    await closePanels(G);
  }
  // the cold dive, in the drysuit
  await at(G, 'raven: cold dive');
  ok('back aboard at the quay with E', await goAboard(C));
  const co = await castOff(C); ok('cast off from Ravenhithe\'s quay', co.ok, JSON.stringify(co));
  await G.ev(() => { const T = window.__tw, w = T.state.g.waypoint; if (w && w.region === 'north') { T.boat.position.set(w.x, 0, w.z); T.boat.speed = 0; T.advance(0.5); } });
  await G.press('KeyX');
  ok('X anchors her in the anchorage again', await G.until((T) => T.boat.anchorState === 'set', 60), await G.ev(() => window.__tw.boat.anchorState + ' ' + (window.__tw.player.message || '')));
  if (await overboard(C, 'in the drysuit')) {
    const cold2 = await chill(G, 20);
    ok('in the drysuit the same water chills far more slowly', cold2.suit && (!cold1 || cold2.perMin < cold1.perMin * 0.4), `${cold1 ? cold1.perMin : '?'} a minute without it, ${cold2.perMin} with it`);
    const b0 = await G.ev(() => window.__tw.player.breath);
    ok('C dives in the cold water', await G.hold('KeyC', (T) => T.player.mode === 'dive' && T.player.position.y < -2, 15), await G.ev(() => window.__tw.player.mode + ' ' + window.__tw.player.position.y.toFixed(1)));
    await G.tick(6);
    const d = await G.ev(() => ({ breath: window.__tw.player.breath, chill: window.__tw.player.chill, meter: +window.__tw.cold.meter.toFixed(3), y: +window.__tw.player.position.y.toFixed(1), kelp: !!window.__tw.kelp }));
    ok('under the cold water breath is used and the cold is counted', d.breath < b0 && d.meter > 0, JSON.stringify(d));
    ok('Space brings the diver up', await G.hold('Space', (T) => T.player.mode === 'swim', 30), await G.ev(() => window.__tw.player.mode));
    ok('back aboard after the cold dive', await boardFromWater(C));
  }
  await takeHelm(C);
  await G.press('KeyX');
  ok('X weighs the anchor after the dive', await G.until((T) => T.boat.anchorState === 'up', 60), await G.ev(() => window.__tw.boat.anchorState));
  await G.ev(() => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'ravenhithe-shed'); if (it) { T.boat.position.set(it.x, 0, it.z); T.advance(0.2); } });
  if (bid) await moor(C, bid, 'Ravenhithe\'s quay, after the dive');
}

// ---- 11. the fjord boat and the pack ice ------------------------------------------------------------------------------------
async function packIce(C) {
  const { G, ok } = C;
  await at(G, 'ice: boat shed');
  await G.ev(async () => { const T = window.__tw; for (let i = 0; i < 400 && T.regionLoader.state !== 'north'; i++) { T.advance(0.1); await new Promise((r) => setTimeout(r, 0)); } });
  if (!(await G.ev(() => !!window.__tw.docking.moored))) { await takeHelm(C); await G.ev(() => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'ravenhithe-shed'); if (it) { T.boat.position.set(it.x, 0, it.z); T.advance(0.2); } }); const b = await berthNear(G, 'ravenhithe-hearth'); if (b) await moor(C, b, 'Ravenhithe\'s quay'); }
  const bid = await G.ev(() => window.__tw.docking.info().berth);
  await ashoreAt(C, 'Ravenhithe\'s quay');
  if (await money(G) < 20000) await fund(C);
  const fj = await G.ev(async () => { const Y = await import('/shipyard.js'); const i = Y.TIERS.findIndex((t) => t.regionYard === 'north'); return { i, name: i >= 0 ? Y.TIERS[i].name : null, price: i >= 0 ? Y.TIERS[i].price : null }; });
  const y0 = await G.ev(() => { const g = window.__tw.state.g; return { tier: g.yard.tier, owned: g.yard.owned.slice(), money: g.money, hold: g.hold.length, pet: !!window.__tw.pet.has, crew: window.__tw.roster.aboard().length }; });
  if (await useE(C, 'ravenhithe-shed', /shed/i, { name: 'the boat shed' })) {
    ok('the boat shed opens the shipyard', await G.ev(() => !!window.__tw.yard.isOpen));
    await clickOr(C, `[data-act="tier"][data-i="${fj.i}"]`, 'boat shed');
    // A buy of 500 coins or more takes two presses (SH-04): the first only asks and says so; the second buys.
    const ym = await G.ev(() => { const g = window.__tw.state.g; return { tier: g.yard.tier, money: g.money, note: ((document.querySelector('.twy-note') || {}).textContent || '').slice(0, 140) }; });
    ok(`the ${String(fj.name).toLowerCase()}: the first press asks again and buys nothing`, ym.tier === y0.tier && ym.money === y0.money && /Press the button again to buy/.test(ym.note), JSON.stringify(ym));
    await clickOr(C, `[data-act="tier"][data-i="${fj.i}"]`, 'boat shed');
    const y1 = await G.ev(() => { const g = window.__tw.state.g; return { tier: g.yard.tier, owned: g.yard.owned.slice(), money: g.money, note: ((document.querySelector('.twy-note') || {}).textContent || '').slice(0, 140) }; });
    ok(`the ${String(fj.name).toLowerCase()} is bought at the shed and she is the boat you sail`, y1.tier === fj.i && y1.owned.includes(fj.i) && y0.money - y1.money === fj.price, JSON.stringify(y1));
    await G.press('Escape');
    ok('Esc closes the boat shed', await G.ev(() => !window.__tw.yard.isOpen), JSON.stringify(await G.stuck()));
  }
  await closePanels(G);
  const fjord = await G.ev((i) => window.__tw.state.g.yard.tier === i, fj.i);
  if (fjord) {
    await at(G, 'ice: the lead');
    ok('aboard the fjord boat with E', await goAboard(C));
    const co = await castOff(C); ok('cast off in the fjord boat', co.ok, JSON.stringify(co));
    // the row out to the ice is waiting: she is put 60 m below the field's edge, on the line of its open lead, in still air
    const start = await G.ev(() => { const tw = window.__tw, I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, s0 = K.edgeS(K.leadU(K.K.s)) - 60, F = K.F;
      const a = F.at(s0, K.leadU(s0)), b = F.at(s0 + 30, K.leadU(s0 + 30)), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      tw.weather.force('calm', { instant: true });
      window.__twTeleport(a.x, a.z, 'helm', null, yaw, 0.1); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0; tw.advance(0.5);
      tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = yaw; tw.boat.speed = 0;
      return { s0: Math.round(s0), mode: tw.player.mode, tier: tw.state.g.yard.tier }; });
    ok('the fjord boat is at the edge of the pack, at the helm', start.mode === 'helm', JSON.stringify(start));
    // which way A turns her (a real key)
    const h0 = await G.ev(() => { window.__tw.boat.speed = 1.5; return window.__tw.boat.heading; });
    await G.keys(['KeyA']); await G.tick(1.5); await G.keys([]);
    const turn = await G.ev((h0) => { const h = window.__tw.boat.heading; return Math.atan2(Math.sin(h - h0), Math.cos(h - h0)); }, h0);
    ok('A turns her', Math.abs(turn) > 0.02, `${turn.toFixed(3)} rad`);
    await G.press('KeyO', 3);
    await G.keys(['KeyW']); await G.tick(3);
    const oars = await G.ev(() => ({ out: !!(window.__tw.boat.oars && window.__tw.boat.oars.out), kn: +(window.__tw.boat.speed * 1.944).toFixed(2) }));
    ok('O ships the oars and W rows her', oars.out && oars.kn > 0.3, JSON.stringify(oars));
    // up the lead with W held and A and D: 120 m into the field
    await G.ev(() => { const tw = window.__tw, K = tw.regionLoader.regions.get('north').sys.ice.pack.plan; window.__ice = { K, open: [], lead: [], pack: 0, maxGap: -1e9, maxDrag: 0, s1: K.edgeS(K.leadU(K.K.s)) + 120, said: [] }; const say0 = tw.player.say; tw.player.say = function (t, ...a) { window.__ice.said.push(String(t)); return say0.call(this, t, ...a); }; window.__ice.unsay = () => { tw.player.say = say0; }; });
    let keys = ['KeyW'], done = false, steps = 0;
    for (; steps < 1400 && !done; steps++) {
      const r = await G.ev((n) => { const tw = window.__tw, X = window.__ice, K = X.K, F = K.F, b = tw.boat; let fr = null, err = 0;
        for (let i = 0; i < n; i++) { tw.advance(0.25); const t = (tw.state.g.day - 1) * 1200 + tw.state.g.time; fr = K.frame(b.position.x, b.position.z, t);
          const c = K.dragAt(b.position.x, b.position.z, t), g = K.leadGap(fr.s, fr.u);
          if (c === 0) X.open.push(Math.abs(b.speed)); else X.lead.push(Math.abs(b.speed));
          X.maxDrag = Math.max(X.maxDrag, c); if (c > 0) X.maxGap = Math.max(X.maxGap, g); if (c > 0.6) X.pack++; }
        const t = (tw.state.g.day - 1) * 1200 + tw.state.g.time, aim = F.at(fr.s + 35, K.leadU(fr.s + 35)), sw = K.sway(t), want = Math.atan2(aim.x + F.d.x * sw - b.position.x, aim.z + F.d.z * sw - b.position.z);
        err = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
        return { err, done: fr.s > X.s1, s: Math.round(fr.s) }; }, 1);
      done = r.done;
      const want = Math.abs(r.err) > 0.04 ? ['KeyW', (r.err > 0) === (turn > 0) ? 'KeyA' : 'KeyD'] : ['KeyW'];
      if (want.join() !== keys.join()) { keys = want; await G.keys(keys); }
    }
    await G.keys([]);
    const R = await G.ev(() => { const X = window.__ice, avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); X.unsay(); return { openKn: +(avg(X.open.slice(20)) * 1.944).toFixed(2), leadKn: +(avg(X.lead) * 1.944).toFixed(2), maxDrag: +X.maxDrag.toFixed(2), maxGap: +X.maxGap.toFixed(1), pack: X.pack, said: X.said.slice(0, 4), wear: window.__tw.yard.wear ? window.__tw.yard.wear(window.__tw.yard.record.tier) : null }; });
    ok('rowed with W, A and D she comes 120 m up the open lead into the pack', done, `${steps} quarter-seconds; ${JSON.stringify(R).slice(0, 300)}`);
    ok('the ice slows her', R.maxDrag > 0 && R.leadKn > 0.3 && R.leadKn < R.openKn * 0.92, `${R.openKn} knots in open water, ${R.leadKn} in the lead (most ice met ${R.maxDrag})`);
    ok('she keeps to the lead', R.maxGap < 6 && R.pack < 20, `never more than ${R.maxGap} m outside it, ${R.pack} quarter-seconds in thick pack`);
    // back to the quay (the row back is waiting), and the sloop again at the shed
    await at(G, 'ice: back to the sloop');
    await G.press('KeyO', 1);
    await G.ev(() => { const T = window.__tw, it = T.state.interactables.find((i) => i.id === 'ravenhithe-shed'); if (it) { T.boat.position.set(it.x, 0, it.z); T.boat.speed = 0; T.advance(0.3); } });
    if (bid) await moor(C, bid, 'Ravenhithe\'s quay, in the fjord boat');
    await ashoreAt(C, 'Ravenhithe\'s quay, from the fjord boat');
    if (await useE(C, 'ravenhithe-shed', /shed/i, { name: 'the boat shed, again' })) {
      const back = await clickOr(C, `[data-act="tier"][data-i="${y0.tier}"]`, 'boat shed');
      const y2 = await G.ev(() => { const g = window.__tw.state.g; return { tier: g.yard.tier, owned: g.yard.owned.slice(), hold: g.hold.length, vane: (window.__tw.yard.record.up || {}).vane | 0, pet: !!window.__tw.pet.has, crew: window.__tw.roster.aboard().length, note: ((document.querySelector('.twy-note') || {}).textContent || '').slice(0, 140) }; });
      ok('at the shed "Sail this boat" puts you back in the sloop, with her parts, her hold, the cat and the hand', back && y2.tier === y0.tier && y2.owned.includes(fj.i) && y2.vane >= 2 && y2.hold === y0.hold && y2.pet === y0.pet && y2.crew === y0.crew, `${JSON.stringify(y2)} (before: ${JSON.stringify(y0)})`);
      if (y2.tier !== y0.tier) { await G.ev(async (i) => { const T = window.__tw; if (T.yard.setTier) T.yard.setTier(i); }, y0.tier); C.note('the sloop was not offered at the shed; see the check above'); }
      await G.press('Escape');
    }
    await closePanels(G);
  }
  ok('back aboard at Ravenhithe\'s quay', await goAboard(C));
}

// ---- 12. save and Continue in the north ---------------------------------------------------------------------------------
async function saveNorth(C) {
  const { ok } = C;
  await C.G.ev(async () => { const T = window.__tw; for (let i = 0; i < 400 && T.regionLoader.state !== 'north'; i++) { T.advance(0.1); await new Promise((r) => setTimeout(r, 0)); } });
  await C.G.tick(1.5);
  const r = await saveAndComeBack(C, 'at Ravenhithe\'s quay', { place: 4 });
  const G = C.G;
  const loaded = await G.ev(async () => { const T = window.__tw; for (let i = 0; i < 1200 && T.regionLoader.state !== 'north'; i++) { T.advance(0.1); await new Promise((r) => setTimeout(r, 0)); } const O = await import('/origin.js'); return { state: T.regionLoader.state, origin: [O.ORIGIN.x, O.ORIGIN.z], suit: !!T.cold.drysuit, temp: T.cold.temp }; });
  ok('after Continue the cold north is loaded again round her, the drysuit still worn', loaded.state === 'north' && loaded.suit && loaded.temp != null, JSON.stringify(loaded));
  ok('a save made aboard in the north loads aboard', aboardAs(r.after.mode) === aboardAs(r.before.mode), `${r.before.mode} to ${r.after.mode}`);
  await ashoreAt(C, 'Ravenhithe\'s quay, after the reload');
  const st = await G.standAt('ravenhithe-shed');
  ok('after the reload the boat shed still answers E', !!st && /shed/i.test(st.prompt), JSON.stringify(st));
  ok('back aboard', await goAboard(C));
}

// ---- 13. the voyage home ----------------------------------------------------------------------------------------------------
async function voyageHome(C) {
  const { G, ok } = C;
  await at(G, 'home: plan');
  await G.ev(async () => { const T = window.__tw; for (let i = 0; i < 1200 && T.regionLoader.state !== 'north'; i++) { T.advance(0.1); await new Promise((r) => setTimeout(r, 0)); } });
  ok('aboard at Ravenhithe', await goAboard(C));
  const co = await castOff(C); ok('cast off from Ravenhithe', co.ok, JSON.stringify(co));
  const P2 = await planTo(C, 'home:cliffs');
  const homeOpts = P2.opts.filter((o) => o.v.startsWith('home:'));
  ok('from the north the Destination list offers the home sea\'s harbours', P2.opened && P2.has && homeOpts.length >= 2, P2.opts.map((o) => o.t).join(' | ').slice(0, 300));
  ok('"Set waypoint" puts the waypoint on Gullhaven in the home sea', P2.set && !!P2.wp && P2.wp.region === 'home', JSON.stringify(P2.wp));
  if (!P2.wp || P2.wp.region !== 'home') { await G.ev(() => { window.__tw.state.g.waypoint = { x: 0, z: 0, gx: 0, gz: 0, region: 'home' }; }); C.note('the waypoint home was set by a hook so the voyage could go on'); }
  await installSailing(G);
  await at(G, 'home: the watch');
  await G.ev(() => { const E = window.__fs, g = E.g, to = { x: g.waypoint.gx, z: g.waypoint.gz }; E.to = to; E.tacks = 0; E.restarts = 0; E.shifts = 0; E.tw.player.setMode('helm'); E.tw.weather.force('calm', { instant: true }); E.startOut(E.NORTH.at, E.ringOf(E.NORTH), to); for (let i = 0; i < 60; i++) E.frame(1 / 30); });
  let W1 = { on: false };
  // (a sea encounter holds the watch off while it lasts, voyage-rules.js 'hazard': she sails on until it has passed, up to ten
  // game minutes a try; one that never passes fails the check below)
  for (let k = 0; k < 6 && !W1.on; k++) { W1 = await standWatch(C); if (!W1.on) { const why = W1.why; await G.ev(async () => { const E = window.__fs; await E.sail(() => E.V.canStart().ok, 6000, { h: 0.1, batch: 10, to: E.to, watch: false }); }); C.note(`the watch was held off (${why}); she sailed on until it could be stood`); } }
  ok('the watch is stood from the pause menu at the edge of the north', W1.clicked && W1.on, JSON.stringify(W1));
  const H1 = await G.ev(async () => { const E = window.__fs, { g, Rg, HOME, ringOf, gl } = E, out = {}, to = E.to;
    out.left = await E.sail(() => Rg.REGION.id === 'open', 30000, { to });
    const v = g.voyage; out.voyage = v && { from: v.from, to: v.to, sea: v.sea };
    out.homeBound = await E.sail(() => Math.hypot(...gl()) < ringOf(HOME) + 2500, 60000, { h: 0.1, batch: 10, to });
    out.home = await E.sail(() => Rg.isHome(), 8000, { to });
    out.tacks = E.tacks; out.restarts = E.restarts; out.shifts = E.shifts; out.whys = E.whys.slice(-3);
    return out; });
  C.note(`the passage home: ${H1.shifts} origin shifts, ${H1.restarts} watches stood again after a course change, ${H1.tacks} course changes`);
  ok('over the north\'s edge a voyage is under way from the north, bound home', H1.left && !!H1.voyage && H1.voyage.from === 'north' && H1.voyage.to === 'home', JSON.stringify(H1.voyage));
  ok('she sails home across the open sea and the home sea loads', H1.homeBound && H1.home, H1.whys.join(' | '));
  await at(G, 'home: landfall');
  const spot = await G.ev(async () => { const E = window.__fs, { tw, V, B, HOME } = E; if (V.on) V.stop('key', null); tw.yard.pilot.on = false;
    for (let i = 0; i < 600 && tw.regionLoader.state !== 'home'; i++) { E.frame(0.1); await E.tick(); }
    let s = null; for (const id of ['cliffs', 'atoll']) { const I = HOME.atlas.islands.find((q) => q.id === id); s = I && E.anchorSpot(I); if (s) { s.id = id; break; } }
    if (s) { B.position.set(s.x, 0, s.z); B.speed = 0; for (let i = 0; i < 10; i++) E.frame(1 / 30); }
    return s; });
  await G.press('KeyX');
  const down = await G.until((T) => T.boat.anchorState === 'set', 60);
  await G.tick(2);
  const N1 = await G.ev(async () => { const T = window.__tw, g = T.state.g, O = await import('/origin.js'), Rg = await import('/region.js'); const L = g.chart.log;
    return { closed: g.voyage == null, region: Rg.REGION.id, origin: [O.ORIGIN.x, O.ORIGIN.z], voyages: new Set(L.filter((l) => l.vid).map((l) => l.vid)).size, legs: L.map((l) => `${l.from}>${l.to} ${Math.round(l.km)} km`).slice(-6), pet: !!T.pet.has, crew: T.roster.aboard().length, stock: g.bag.filter((f) => f.speciesId === 'loot-stockfish').length, suit: !!T.cold.drysuit, temp: T.cold.temp }; });
  ok('X anchors her in the home sea and landfall closes the voyage home', down && N1.closed, JSON.stringify([spot, N1.closed]));
  ok('home is as it was: the home sea, the origin back at 0, the water warm', N1.region === 'home' && N1.origin[0] === 0 && N1.origin[1] === 0 && N1.temp == null, JSON.stringify(N1));
  ok('the log has both passages, and the cat, the hand and the stockfish came home', N1.voyages >= 2 && N1.pet && N1.crew >= 1 && N1.stock >= 1, JSON.stringify(N1));
  await G.press('KeyX');
  ok('X weighs the anchor', await G.until((T) => T.boat.anchorState === 'up', 60), await G.ev(() => window.__tw.boat.anchorState));
  await moor(C, 'home:l', 'the home jetty, home from the north');
  await stepAshore(C, 'the home jetty');
  // the stockfish from the north is sold at the Key's market
  if (await useE(C, 'market', /market/i, { name: 'the market stall, home from the north' })) {
    const m0 = await money(G);
    const sold = (await G.click('[data-act="sell-all"]')) && (await G.tick(0.1), await G.click('[data-act="confirm-all"]'));
    await G.tick(0.2);
    // Sell all keeps finds back (SH-05), and the bundle of stockfish is a find: it is sold on its own row, as a player would
    const kept = await G.ev(() => window.__tw.state.g.bag.filter((f) => f.speciesId === 'loot-stockfish').length);
    const one = kept ? await G.click('[data-act="sell-one"][data-where="bag"][data-id="loot-stockfish"]') : true;
    await G.tick(0.2);
    const m1 = await money(G), left = await G.ev(() => window.__tw.state.g.bag.filter((f) => f.speciesId === 'loot-stockfish').length);
    ok('the stockfish from Ravenhithe is sold at the Key\'s market', sold && one && m1 > m0 && left === 0, `${m1 - m0} coins for everything aboard; Sell all kept ${kept} stockfish back, then its own Sell one ${one ? 'sold it' : 'was not there: ' + G.why}`);
    await G.press('Escape');
  }
  await closePanels(G);
}

// ---- 14. a friend joins at home: both cook, a gift, both sleep, the friend leaves ----------------------------------------------
async function coopLeg(C) {
  const { ok } = C;
  const { openGame } = await import('./fullrun-lib.mjs');
  // the same save, with the local co-op transport on (two pages of one browser)
  await closePanels(C.G);
  await C.G.ev(() => window.__tw.state.save({ now: true }));
  const A = await C.open(await C.G.storage(), { query: 'mute=1&net=local' });
  await A.tick(1);
  const B = await openGame(C.ctx, { tag: 'guest', query: 'mute=1&net=local', seed: C.seed + 99, memStore: true });
  const CB = { ...C, G: B };
  const both = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.ev((x) => window.__tw.advance(x), step); await B.ev((x) => window.__tw.advance(x), step); await A.page.waitForTimeout(15); } };
  const lobby = async (G, sel, waitMs = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < waitMs) { if (await G.click(`.twl ${sel}`)) return true; await G.page.waitForTimeout(150); } return false; };
  try {
    // the guest: a new game of their own, then Play with friends
    await at(B, 'coop: guest');
    const made = (await B.clickText('.twm', /^New game/)) && (await B.until((T) => !!T.charLooks?.isOpen, 5)) && (await B.click('.twk-panel [data-act="done"]'));
    await B.until((T) => T.firstHour.offering, 20);
    await B.click('.twfh-offer [data-fh="skip"]'); await B.tick(0.5);
    ok('the guest starts a game of their own in a second page', !!made && await B.ev(() => !window.__tw.menu.onTitle), JSON.stringify(await B.stuck()));
    // the host: pause menu, Play with friends, Host a game
    await at(A, 'coop: host');
    const pf = await pauseMenu(A, /^Play with friends/);
    const hosted = pf && (await lobby(A, '[data-act="to-host"]')) && (await A.page.fill('#twlName', 'Ana').then(() => true, () => false)) && (await lobby(A, '[data-act="host"]'));
    let code = '';
    for (let k = 0; k < 60 && !code; k++) { await A.page.waitForTimeout(150); code = await A.ev(() => (window.__tw.net.mode === 'host' && window.__tw.net.code) || ''); }
    const shown = await A.ev(() => (document.querySelector('#twlCodeShow') || {}).textContent || '');
    ok('the host: pause menu, Play with friends, Host a game gives a game code on screen', !!hosted && code.length === 4 && shown.trim() === code, `code "${code}", on screen "${shown}"`);
    if (!code) { const h = await A.ev(() => window.__tw.net.host({ name: 'Ana', pal: 'islander' })); code = h.code || ''; C.note(`hosting did not start from the screen; started by its own call: ${JSON.stringify(h).slice(0, 120)}`); }
    await lobby(A, '[data-act="play"]', 1500);
    if (await A.ev(() => !!window.__tw.lobby.isOpen)) await A.ev(() => window.__tw.lobby.close());
    await closePanels(A);
    // the guest joins with the code
    const pj = await pauseMenu(B, /^Play with friends/);
    const typed = pj && (await lobby(B, '[data-act="to-join"]')) && (await B.page.fill('#twlCode', code).then(() => true, () => false)) && (await B.page.fill('#twlName', 'Ben').then(() => true, () => false)) && (await lobby(B, '[data-act="join"]'));
    let joined = false;
    for (let k = 0; k < 80 && !joined; k++) { await both(0.2); joined = await B.ev(() => window.__tw.net.mode === 'guest'); }
    ok('the guest: Play with friends, Join a game, the code typed, Join: in the host\'s game', !!typed && joined, JSON.stringify(await B.ev(() => ({ mode: window.__tw.net.mode, msg: (document.querySelector('.twl .twl-msg') || {}).textContent || '' }))));
    if (!joined) { const j = await B.ev((c) => window.__tw.net.join(c, { name: 'Ben', pal: 'coral' }), code); C.note(`joining did not work from the screen; joined by its own call: ${JSON.stringify(j).slice(0, 120)}`); for (let k = 0; k < 40 && !joined; k++) { await both(0.2); joined = await B.ev(() => window.__tw.net.mode === 'guest'); } }
    await lobby(B, '[data-act="play"]', 1500);
    if (await B.ev(() => !!window.__tw.lobby.isOpen)) await B.ev(() => window.__tw.lobby.close());
    await closePanels(B);
    await both(3);
    const seen = { host: await A.ev(() => window.__tw.net.peers().filter((p) => !p.isMe).map((p) => p.name)), guest: await B.ev(() => ({ peers: window.__tw.net.peers().filter((p) => !p.isMe).map((p) => p.name), claimed: !!window.__tw.home.claimed, house: window.__tw.home.level('house') })) };
    ok('each sees the other, and the guest sees the host\'s Key with its house', seen.host.includes('Ben') && seen.guest.peers.includes('Ana') && seen.guest.claimed && seen.guest.house >= 1, JSON.stringify(seen));
    if (joined) {
      // both cook at the host's kitchen (the guest's fish is given by a hook: catching one is waiting)
      await at(A, 'coop: cook'); await at(B, 'coop: cook');
      await B.ev(() => { const T = window.__tw; if (T.player.mode !== 'walk') { const i = T.state.interactables.find((o) => o.id === 'cook-fire'); T.player.setMode('walk', { x: i.x + 1.5, z: i.z + 1.5 }); }
        T.state.addCatch({ speciesId: 'bluestripedgrunt', name: 'Bluestriped grunt', length: 0.3, weight: 0.45, method: 'rod' }, { nearBoat: false }); T.state.addCatch({ speciesId: 'bluestripedgrunt', name: 'Bluestriped grunt', length: 0.31, weight: 0.5, method: 'rod' }, { nearBoat: false }); T.cooking.addIngredient('lime', 2); });
      await A.ev(() => { const T = window.__tw; if (![...T.state.g.bag].some((f) => !f.loot && !f.pres)) T.state.addCatch({ speciesId: 'bluestripedgrunt', name: 'Bluestriped grunt', length: 0.3, weight: 0.45, method: 'rod' }, { nearBoat: false }); });
      await both(1);
      const gd0 = await B.ev(() => window.__tw.state.g.cook.dishes.length), hd0 = await A.ev(() => window.__tw.state.g.cook.dishes.length);
      if (await useE(CB, 'cook-fire', /cook/i, { name: 'guest: the host\'s kitchen' })) { await B.click('[data-act="tab"][data-tab="cook"]'); await B.tick(0.1); await cookOne(CB, 'guest: cooking in the host\'s kitchen'); await B.press('Escape'); }
      await closePanels(B); await both(1);
      if (await useE(C, 'cook-fire', /cook/i, { name: 'host: the kitchen' })) { await A.click('[data-act="tab"][data-tab="cook"]'); await A.tick(0.1); await cookOne(C, 'host: cooking with a guest in the game'); await A.press('Escape'); }
      await closePanels(A); await both(1);
      const gd1 = await B.ev(() => window.__tw.state.g.cook.dishes.length), hd1 = await A.ev(() => window.__tw.state.g.cook.dishes.length);
      ok('each has their own dish: the guest\'s is the guest\'s, the host\'s the host\'s', gd1 === gd0 + 1 && hd1 === hd0 + 1, `guest ${gd0} to ${gd1}, host ${hd0} to ${hd1}`);
      // a gift: the guest gives the host a fish through Trade with friends; it waits in the host's gift crate
      await at(A, 'coop: trade'); await at(B, 'coop: trade');
      const hb0 = await A.ev(() => ({ inbox: window.__tw.coopTrade.inbox().length, n: window.__tw.state.g.bag.length + window.__tw.state.g.hold.length })), gb0 = await B.ev(() => window.__tw.state.g.bag.length);
      const tOpen = await pauseMenu(B, /^Trade with friends/);
      await B.page.waitForTimeout(150); await B.tick(0.2);
      const gave = tOpen && await B.click('[data-act="give"]');
      await B.tick(0.2); await closePanels(B);
      await both(4);
      const hb1 = await A.ev(() => window.__tw.coopTrade.inbox().length), gb1 = await B.ev(() => window.__tw.state.g.bag.length);
      ok('the guest gives a fish in Trade with friends: it leaves the guest\'s bag and waits in the host\'s gift crate', !!gave && gb1 === gb0 - 1 && hb1 === hb0.inbox + 1, `guest bag ${gb0} to ${gb1}, host crate ${hb0.inbox} to ${hb1}`);
      const hOpen = await pauseMenu(A, /^Trade with friends/);
      await A.page.waitForTimeout(150); await A.tick(0.2);
      await A.click('[data-act="tab"][data-t="crate"]'); await A.tick(0.1);
      const took = hOpen && await A.click('[data-act="take"]');
      await A.tick(0.2); await closePanels(A); await both(1);
      const hb2 = await A.ev(() => ({ inbox: window.__tw.coopTrade.inbox().length, n: window.__tw.state.g.bag.length + window.__tw.state.g.hold.length }));
      ok('the host takes it from the gift crate into the bag', !!took && hb2.inbox === hb0.inbox && hb2.n === hb0.n + 1, `${JSON.stringify(hb0)} to ${JSON.stringify(hb2)}`);
      // the night passes when both have turned in
      await at(A, 'coop: sleep'); await at(B, 'coop: sleep');
      await setHour(A, 21); await both(3);
      const day0 = [await A.ev(() => window.__tw.state.g.day), await B.ev(() => window.__tw.state.g.day)];
      const bedB = await B.standAt('hut-bed');
      await B.press('KeyE'); await both(2);
      const mid = [await A.ev(() => window.__tw.state.g.day), await B.ev(() => window.__tw.state.g.day)];
      ok('the guest turns in first: the night does not pass yet', !!bedB && /sleep/i.test(bedB.prompt) && mid[0] === day0[0], `${JSON.stringify(bedB)} days ${day0} to ${mid}`);
      const bedA = await A.standAt('hut-bed');
      await A.press('KeyE');
      let day1 = mid;
      for (let k = 0; k < 30 && !(day1[0] > day0[0] && day1[1] > day0[1]); k++) { await both(1); await A.page.waitForTimeout(250); day1 = [await A.ev(() => window.__tw.state.g.day), await B.ev(() => window.__tw.state.g.day)]; }
      await both(3);
      const hrs = [await A.ev(() => window.__tw.state.hour()), await B.ev(() => window.__tw.state.hour())];
      ok('the host turns in too: the night passes for both, and it is morning', !!bedA && /sleep/i.test(bedA.prompt) && day1[0] === day0[0] + 1 && day1[1] === day0[1] + 1 && hrs.every((h) => h >= 5 && h < 9), `${JSON.stringify(bedA)} days ${day0} to ${day1}, hours ${hrs.map((h) => h.toFixed(1))}`);
      await closePanels(A); await closePanels(B);
      // the guest leaves
      await at(A, 'coop: leave'); await at(B, 'coop: leave');
      const lf = (await pauseMenu(B, /^Play with friends/)) && (await lobby(B, '[data-act="leave"]'));
      for (let k = 0; k < 30 && await B.ev(() => window.__tw.net.mode !== 'solo'); k++) await both(0.3);
      await both(3);
      const after = { guest: await B.ev(() => window.__tw.net.mode), host: await A.ev(() => ({ mode: window.__tw.net.mode, others: window.__tw.net.peers().filter((p) => !p.isMe).length })) };
      ok('the guest leaves from Play with friends: back on their own, and the host sees them gone', !!lf && after.guest === 'solo' && after.host.others === 0, JSON.stringify(after));
    }
    const sp = (await pauseMenu(A, /^Play with friends/)) && (await lobby(A, '[data-act="stop"]'));
    for (let k = 0; k < 20 && await A.ev(() => window.__tw.net.mode !== 'solo'); k++) { await A.tick(0.3); await A.page.waitForTimeout(100); }
    ok('the host stops hosting: a game on their own again', !!sp && await A.ev(() => window.__tw.net.mode === 'solo'), await A.ev(() => window.__tw.net.mode));
    if (await A.ev(() => !!window.__tw.lobby.isOpen)) { await lobby(A, '[data-act="back"]', 800); if (await A.ev(() => !!window.__tw.lobby.isOpen)) await A.ev(() => window.__tw.lobby.close()); }
    await closePanels(A);
  } finally {
    const gs = await B.ev(() => ({ ...window.__fr.stats(), ...window.__fr.heap() })).catch(() => null);
    if (gs) C.note(`the guest's page: longest step ${Math.round(gs.max)} ms, heap ${Math.round((gs.heap || 0) / 1048576)} MB`);
    ok('the guest\'s page: no console errors', B.errors.length === 0, B.errors.slice(0, 4).join(' | '));
    await B.page.close().catch(() => {});
  }
}

// ---- 15. a night in the hut, alone ---------------------------------------------------------------------------------------------
async function sleepHome(C) {
  const { G, ok } = C;
  if (await G.ev(() => window.__tw.player.mode !== 'walk')) await stepAshore(C, 'the home jetty');
  await setHour(G, 20.5);
  const d0 = await G.ev(() => ({ day: window.__tw.state.g.day, hunger: window.__tw.state.g.hunger ?? null }));
  const bed = await G.standAt('hut-bed');
  ok('at the hut bed in the evening the prompt offers sleep', !!bed && /sleep/i.test(bed.prompt), JSON.stringify(bed));
  await G.press('KeyE');
  const woke = await G.ev(([d]) => window.__fr.until((T) => T.state.g.day > d && !T.market.sleeping && !T.state.paused, 40), [d0.day]);
  const d1 = await G.ev(() => ({ day: window.__tw.state.g.day, hour: window.__tw.state.hour(), day2: JSON.parse(localStorage.getItem(window.__tw.state.saveKey) || '{}').day, mode: window.__tw.player.mode }));
  ok('E sleeps until morning: the next day, on your feet, and the game is saved', woke && d1.day === d0.day + 1 && d1.hour >= 5 && d1.hour <= 9 && d1.day2 === d1.day && d1.mode === 'walk', JSON.stringify(d1));
}

// ---- 16. quit to the title screen, and Continue ---------------------------------------------------------------------------------
async function quitAndContinue(C) {
  const { G, ok } = C;
  await closePanels(G);
  await G.tick(1);
  const before = await snapshot(G);
  const q = await pauseMenu(G, /^Quit to title/);
  await G.tick(0.2);
  const sq = q && await G.clickText('.twm', /^Save and quit/);
  await G.page.waitForTimeout(200); await G.tick(0.5);
  const t = await G.ev(() => ({ onTitle: !!window.__tw.menu.onTitle, cont: [...document.querySelectorAll('.twm .twm-btn')].some((b) => /^Continue/.test(b.textContent.trim())), saved: JSON.parse(localStorage.getItem(window.__tw.state.saveKey) || '{}').day }));
  ok('Quit to title asks first, and Save and quit saves and shows the title screen with Continue', !!sq && t.onTitle && t.cont && t.saved === before.day, JSON.stringify(t));
  const cont = await G.clickText('.twm', /^Continue/);
  await G.tick(1);
  const st = await G.ev(() => ({ title: !!window.__tw.menu.onTitle, open: !!window.__tw.menu.isOpen }));
  ok('Continue (a real click) comes back into the game', !!cont && !st.title && !st.open, JSON.stringify(st));
  const after = await snapshot(G);
  const diff = SAME.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${JSON.stringify(before[k])} to ${JSON.stringify(after[k])}`);
  ok('after quitting to the title and Continue, everything owned and done is as it was', diff.length === 0, diff.join('; ') || JSON.stringify(after).slice(0, 300));
  const dp = Math.hypot(after.p[0] - before.p[0], after.p[2] - before.p[2]), db = Math.hypot(after.b[0] - before.b[0], after.b[1] - before.b[1]);
  ok('the player and the boat are where they were', after.mode === before.mode && dp < 2.5 && db < 6, `${before.mode} to ${after.mode}, player ${dp.toFixed(2)} m off, boat ${db.toFixed(2)} m off`);
  const again = !before.moored || await G.until((T) => !!T.docking.moored, 60);
  ok('she is still moored at the home jetty', again, JSON.stringify(await G.ev(() => window.__tw.docking.info())).slice(0, 200));
  const st2 = await G.standAt('market');
  ok('and the game goes on: the market stall answers E', !!st2 && /market/i.test(st2.prompt), JSON.stringify(st2));
  const totals = await G.ev(() => { const g = window.__tw.state.g; return { day: g.day, money: g.money, boats: g.yard.owned.length, charts: (g.charts || []).length, legs: g.chart && g.chart.log ? g.chart.log.length : 0, found: Object.keys(g.found || {}).length, caught: g.stats ? g.stats.caught : undefined }; });
  C.note(`at the end of the run: ${JSON.stringify(totals)}`);
}

export const STEPS = [
  { id: 'new', title: 'a new game from the title screen', run: newGame },
  { id: 'hour', title: 'the guided first hour', run: firstHour },
  { id: 'key', title: 'the chandlery, the sail to Driftwood Key, the rod, the cast net and a pot', run: keyAndFishing },
  { id: 'ashore', title: 'ashore on the Key: sell, claim and build, cook, sleep, smoke and dry, craft', run: ashore },
  { id: 'yard', title: 'the shipyard, a chart, trade goods, a hired hand, the ship\'s cat, and the pot hauled', run: yardCrewPet },
  { id: 'wreck', title: 'a dive on the old wreck on the home reef', run: wreckDive },
  { id: 'save', title: 'save on the home jetty, close the page, Continue, and check the place', run: saveHome },
  { id: 'gull', title: 'Gullhaven: trade goods, the quay market and an order, the tavern, the job board', run: gullhaven },
  { id: 'north', title: 'the world chart, a watch, the open sea, landfall at Ravenhithe', run: voyageNorth },
  { id: 'raven', title: 'Ravenhithe: cold water, the quay, the stall and the drysuit, the hearth, the smokehouse, the racks, a cold dive', run: ravenhithe },
  { id: 'ice', title: 'the fjord boat from the boat shed, rowed into the pack ice, and the sloop again', run: packIce },
  { id: 'save2', title: 'save at Ravenhithe, close the page, Continue in the north', run: saveNorth },
  { id: 'home', title: 'the voyage home, landfall, the northern goods sold on the Key', run: voyageHome },
  { id: 'coop', title: 'a friend joins at home: both cook, a gift, both sleep, the friend leaves', run: coopLeg },
  { id: 'sleep', title: 'a night in the hut', run: sleepHome },
  { id: 'title', title: 'quit to the title screen, and Continue', run: quitAndContinue },
];
export const helpers = { at, dom, closePanels, pauseMenu, fund, setHour, useE, goAboard, takeHelm, castOff, moor, stepAshore, clickOr, marketTab, money, catchFish, boardFromWater, cookOne, snapshot, saveAndComeBack };
