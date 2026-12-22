// node --import ./tests/zone/on-index.mjs tests/firsthour/steps.mjs        (browser; owed on Colin's PC, not run in the cloud)
// The whole guided first hour in the real game, every step after the first two with the game's own keys and clicks:
// New game, Set sail, "Show me the ropes", then steer, trim, tack, anchor, rod, cast, catch, weigh, dock, sell, mark, gull,
// yard, dive and journal. tests/firsthour/guided.mjs checks the offer card and the first step in detail; this one goes to
// the end. Where real play would take minutes of sailing (stopping her for the anchor, bringing her alongside a jetty,
// walking to the stall and the slip, stepping off the quay), the test places the boat or the player as tests/dock/dock.mjs
// does and then uses the real key. Each step waits at most STEP_S seconds; a FAIL names the step it stopped on.
import { open } from '../zone/harness.mjs';
const STEP_S = 90;
const h = await open('index.html', 'mute=1', { width: 1280, height: 720 });
const { page } = h;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const ev = h.ev;
const step = () => ev(() => window.__tw.firstHour.step);
const waitFor = (fn, ms, arg) => page.waitForFunction(fn, arg, { timeout: ms, polling: 200 }).then(() => true, () => false);
const leaves = (id, ms = STEP_S * 1000) => waitFor((id) => window.__tw.firstHour.step !== id, ms, id);
const realClick = async (sel) => {
  const at = await ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)) }; }, sel);
  if (!at || !at.hit) return false;
  await page.mouse.click(at.x, at.y); return true;
};
const hold = async (key, id, ms) => { await page.keyboard.down(key); const moved = await leaves(id, ms); await page.keyboard.up(key); return moved; };
const hint = () => ev(() => window.__tw.firstHour.hint);
/** Left button down on the game. A click that only captures the mouse (camera.js: it is not passed on) leaves the game's
 *  button up, so a player clicks again; here: up to three times. */
const leftDown = async () => { for (let i = 0; i < 3; i++) { await page.mouse.down(); if (await ev(() => window.__tw.player.mouse.held)) return true; await page.mouse.up(); } return false; };
// a berth: bring her alongside slowly (tests/dock/dock.mjs's way), then the real moor key
const moorAt = (bid) => ev(async (bid) => {
  const T = window.__tw, D = T.docking, DK = await import('./docking.js');
  T.freeze = true;
  if (bid.startsWith('gull')) { const q = (T.town.layout || T.town.computeLayout()).quay; T.boat.position.set(q.moor.x + 12, 0, q.moor.z + 14); for (let s = 0; s < 80 && !T.town.built; s += 0.5) T.advance(0.5); T.advance(1); }
  const B = D.berths().find((b) => b.id === bid); if (!B) { T.freeze = false; return 'no berth ' + bid; }
  const H = DK.hullFor(T.state.g.yard ? T.state.g.yard.tier | 0 : 0), st = T.boat.debug.st;
  const place = (a) => { const th = Math.atan2(B.ax, B.az) + 0.1, d = H.bmax + 1.4, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
    T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.7; st.lee = 0; st.yawRate = 0; };
  let a = B.a1 - 1.5; T.player.setMode('helm'); place(a); T.advance(0.2);
  for (let k = 0; k < 40 && !D.candidate; k++) { a -= 0.5; place(a); T.advance(0.2); }
  T.freeze = false;
  return D.candidate ? 'ready' : 'no moor prompt at ' + bid;
}, bid);
const goTo = (id, near = null) => ev(({ id, near }) => {   // stand at an interactable (the stall, the slip)
  const T = window.__tw, list = T.state.interactables.filter((i) => i.id === id);
  const it = near ? list.sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0] : list[0];
  if (!it) return false;
  if (T.player.mode !== 'walk') T.player.setMode('walk');
  const y = T.world.walkHeight ? T.world.walkHeight(it.x, it.z) : 1;
  T.player.position.set(it.x, Number.isFinite(y) ? y : 1, it.z); return true;
}, { id, near });

try {
  await page.evaluate(() => { window.__tw.noRender = true; });   // the menus work undrawn; drawn, a software frame takes seconds and the offer's 1.2 s of play took minutes
  // No pointer lock (as tests/firsthour/play.mjs): locked, headless Chromium sends a move with no button down after every
  // press, which player.js rightly reads as the button let go, so no hold (the cast's wind-up, the reel) reached the game.
  await page.evaluate(() => { Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no pointer lock in this run')); }; });
  ok('New game takes a real click', await realClick('[data-act="new"]'));
  ok('the character maker opens', await waitFor(() => !!window.__tw.charLooks?.isOpen, 20000));
  ok('Set sail takes a real click', await realClick('.twk-panel [data-act="done"]'));
  ok('the guide is offered', await waitFor(() => window.__tw.firstHour.offering, 30000));
  ok('"Show me the ropes" takes a real click', await realClick('.twfh-offer [data-fh="guided"]'));
  ok('step 1 is steer', await step() === 'steer');

  // 1 steer, 2 trim: the steering and sheet keys
  const steerKey = await ev(() => (window.__tw.boat.twa > 0 ? 'KeyD' : 'KeyA'));
  let moved = await hold(steerKey, 'steer', 40000) || await hold(steerKey === 'KeyA' ? 'KeyD' : 'KeyA', 'steer', 40000);
  ok('steer: the wind on her side moves the guide on', moved && await step() === 'trim', await hint());
  moved = false;
  for (const key of ['KeyS', 'KeyW', 'KeyS']) { if (await step() !== 'trim') { moved = true; break; } moved = await hold(key, 'trim', 6000) || await leaves('trim', 8000); if (moved) break; }
  ok('trim: 3 knots on a reach for 4 seconds moves it on', moved && await step() === 'tack', await hint());

  // 3 tack: turn up through the wind with the steering keys
  const upKey = await ev(() => (window.__tw.boat.twa > 0 ? 'KeyA' : 'KeyD'));
  moved = await hold(upKey, 'tack', 30000) || await hold(upKey === 'KeyA' ? 'KeyD' : 'KeyA', 'tack', 30000);
  ok('tack: through the wind onto the other side moves it on', moved && await step() === 'anchor', await hint());

  // 4 anchor: she is stopped (the test takes her way off), then the real anchor key
  await ev(() => { const T = window.__tw; T.boat.speed = 0; });
  ok('anchor: the hint names the live key', /Press X to drop the anchor/.test(await hint()), await hint());
  await page.keyboard.press('KeyX');
  ok('anchor: X drops it and the guide moves on once it holds', await leaves('anchor') && await step() === 'rod');

  // 5 rod, 6 cast, 7 catch
  await page.keyboard.press('Digit2');
  ok('rod: 2 takes the rod and moves it on', await leaves('rod', 20000) && await step() === 'cast');
  await page.mouse.move(640, 300); await leftDown(); await page.waitForTimeout(700); await page.mouse.up();
  ok('cast: holding and letting go of the mouse casts', await leaves('cast', 20000) && await step() === 'catch');
  const t0 = Date.now(); let caught = false;
  while (Date.now() - t0 < 240000 && !caught) {
    const s = await ev(() => window.__tw.fishing?.state);
    if (s === 'bite') { await leftDown(); await page.waitForTimeout(150); }
    else if (s === 'fight') { await leftDown(); await page.waitForTimeout(400); await page.mouse.up(); }
    else if (s === 'idle') { await page.mouse.up(); await leftDown(); await page.waitForTimeout(700); await page.mouse.up(); }   // cast again
    else await page.waitForTimeout(200);
    caught = (await step()) !== 'catch';
  }
  await page.mouse.up();
  ok('catch: striking and reeling in a fish moves it on', caught && await step() === 'dive', await hint());

  // 8 dive: in the water beside the boat where she lies at anchor, the real dive key
  await page.waitForTimeout(500);
  await ev(() => { const T = window.__tw, B = T.boat.position; T.player.setMode('swim'); let best = null;
    for (let d = 4; d <= 30; d += 2) for (let a = 0; a < 6.28; a += 0.4) { const x = B.x + d * Math.cos(a), z = B.z + d * Math.sin(a), y = -T.world.groundAt(x, z); if (y > 2.5 && !best) best = [x, z]; }
    if (best) T.player.position.set(best[0], 0, best[1]); });
  await page.keyboard.down('KeyC'); const dived = await leaves('dive', 20000); await page.keyboard.up('KeyC');
  ok('dive: C dives under the boat and moves it on', dived && await step() === 'weigh', await hint());
  await ev(() => window.__tw.player.setMode('helm')); await page.waitForTimeout(500);

  // 9 weigh
  await page.keyboard.press('KeyX');
  ok('weigh: X raises the anchor and moves it on', await leaves('weigh', 40000) && await step() === 'dock');

  // 10 dock at Driftwood Key, 11 sell at the stall
  ok('dock: alongside the home jetty with the moor prompt', (await moorAt('home:l')) === 'ready');
  await page.keyboard.press('KeyE');
  ok('dock: E moors her and moves it on', await leaves('dock', 20000) && await step() === 'sell');
  ok('sell: standing at the fish stall', await goTo('market'));
  await page.keyboard.press('KeyE');
  ok('sell: E opens the market', await waitFor(() => !!window.__tw.market?.isOpen, 10000));
  ok('sell: "Sell everything" and its Confirm take real clicks', (await realClick('[data-act="sell-all"]') && await realClick('[data-act="confirm-all"]')) || await realClick('[data-act="sell-one"]'));   // (Sell everything asks first)
  ok('sell: the sale moves it on', await leaves('sell', 20000) && await step() === 'work');
  ok('sell: the rod holders come with the first sale', await ev(() => !!window.__tw.firstHour.record.rods && !window.__tw.firstHour.record.gifts), await hint());
  await page.keyboard.press('Escape'); await waitFor(() => !window.__tw.market?.isOpen, 5000);

  // 12 the work on offer: J opens the journal at the Quests page
  await page.keyboard.press('KeyJ');
  ok('work: J opens the journal at the work on offer and moves it on', await leaves('work', 20000) && await step() === 'mark' && await ev(() => window.__tw.journal.page === 'quests'));
  ok('work: Demelza\'s fish from the sand is on offer', await ev(() => /Fish from the sand/.test(document.body.innerText)));
  await page.keyboard.press('Escape'); await waitFor(() => !window.__tw.journal?.isOpen, 5000);

  // 13 mark Gullhaven: M, then two clicks tell where the map is looking, then a click on Gullhaven
  await page.keyboard.press('KeyM');
  ok('mark: M opens the map', await waitFor(() => !!window.__tw.map?.isOpen, 10000));
  // 0 shows the whole world and stops the map gliding to centre on you (it did between the two clicks below, so they misread it)
  await page.keyboard.press('Digit0'); await page.waitForTimeout(500);
  const box = await ev(() => { const c = [...document.querySelectorAll('canvas')].find((e) => e !== window.__tw.renderer.domElement && e.offsetParent && e.width > 200); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  let marked = false;
  if (box) {
    const p1 = { x: box.x + box.w * 0.3, y: box.y + box.h * 0.3 }, p2 = { x: box.x + box.w * 0.7, y: box.y + box.h * 0.7 };
    await page.mouse.click(p1.x, p1.y); const w1 = await ev(() => window.__tw.state.g.waypoint);
    await page.mouse.click(p2.x, p2.y); const w2 = await ev(() => window.__tw.state.g.waypoint);
    if (w1 && w2) {
      const sx = (p2.x - p1.x) / (w2.x - w1.x), sz = (p2.y - p1.y) / (w2.z - w1.z), G = { x: -1600, z: -3300 };
      await page.mouse.click(p1.x + (G.x - w1.x) * sx, p1.y + (G.z - w1.z) * sz);
      marked = await leaves('mark', 10000);
    }
  }
  ok('mark: a click on Gullhaven marks it and moves it on', marked && await step() === 'gull', JSON.stringify(await ev(() => window.__tw.state.g.waypoint)));
  await page.keyboard.press('Escape'); await waitFor(() => !window.__tw.map?.isOpen, 5000);

  // 14 gull: cast off (hold E), then alongside the Gullhaven quay and E
  await ev(() => { const T = window.__tw; T.player.setMode('helm'); });
  await page.keyboard.down('KeyE'); await page.waitForTimeout(1000); await page.keyboard.up('KeyE'); await page.waitForTimeout(1500);   // at a moored helm a tap stands you up; holding E casts off
  ok('gull: alongside the Gullhaven quay with the moor prompt', (await moorAt('gull:r')) === 'ready');
  await page.keyboard.press('KeyE');
  ok('gull: E moors her at the quay and moves it on', await leaves('gull', 20000) && await step() === 'yard');

  // 15 yard: the gifts are given as the step comes up; E at the slip opens the shipyard
  ok('yard: the gifts are given (rod holders fitted or stored, one part in storage)', await ev(() => window.__tw.firstHour.record.gifts === 1));
  ok('yard: standing at the shipwright\'s slip', await goTo('shipyard', { x: -1600, z: -3300 }));
  await page.keyboard.press('KeyE');
  ok('yard: E opens the shipyard and ends the first hour', await waitFor(() => window.__tw.firstHour.record.done === true, 20000));
  await page.keyboard.press('Escape'); await waitFor(() => !window.__tw.yard?.isOpen, 5000);

  const end = await ev(() => ({ hint: window.__tw.firstHour.hint, step: window.__tw.firstHour.step, gifts: window.__tw.firstHour.record.gifts, paused: window.__tw.state.paused }));
  ok('after the last step: no hint, no step, gifts given once', !end.hint && end.step === null && end.gifts === 1, JSON.stringify(end));
  ok('the screen centre is the canvas', await ev(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.tagName === 'CANVAS'));
  ok('no console errors', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
} finally { await h.browser.close(); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
