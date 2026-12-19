// Phase 14 state fixes in the real page (one short browser run):
//   node --import ./tests/zone/on-index.mjs tests/fix/statefix-browser.mjs
// 1. E at the helm (audit C16): with another layer's prompt over "E leave the helm" (a stand-in layer chained the way
//    traders.js chains its hail), a tap of E does that thing and leaves you at the helm; holding E stands you up.
//    With no other prompt, E stands you up at once as before.
// 2. A clean slate (C6, C7): oars out, the wind vane on and a scripted move under way, then Quit to title and New game,
//    and the same before Continue: none of it carries over. Other state is listed for the report (leaks).
// 3. The ship's boat at the home ring (C14): lowered at anchor, the boat put past the ring stays in the home sea, is put
//    back inside and is still the ship's boat; the ship's saved place is unchanged.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await browser.newContext({ viewport: { width: 800, height: 450 } })).newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
p.setDefaultTimeout(240000);
let fails = 0;
const check = (ok, text, extra) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); if (!ok) fails++; };
const q = (fn, a) => p.evaluate(fn, a);
await p.goto('http://127.0.0.1:8851/index.html?play=1&mute=1');
await p.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.shipsBoat, null, { timeout: 240000 });
await q(() => { __tw.noRender = true; __tw.freeze = true; __tw.state.paused = false; __tw.advance(0.5); });

// ── 1. E at the helm ──
const helm = await q(() => {
  const T = __tw, P = T.player, kd = (down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: 'KeyE' }));
  P.setMode('helm'); T.advance(0.5);
  const plain = { prompt: P.prompt, shared: P.helmShared };
  let hailed = 0, on = false;
  let otherN = P.onNear, otherI = P.onInteract;   // a stand-in layer, chained as traders.js chains its hail
  const mineN = () => { if (otherN) otherN(); if (on && P.prompt === 'E leave the helm') P.prompt = 'E hail the test ship'; };
  const mineI = (t) => { if (P.prompt === 'E hail the test ship') { hailed++; return true; } return otherI ? otherI(t) : false; };
  Object.defineProperty(P, 'onNear', { configurable: true, get: () => mineN, set: (f) => { otherN = f; } });
  Object.defineProperty(P, 'onInteract', { configurable: true, get: () => mineI, set: (f) => { otherI = f; } });
  on = true; T.advance(0.5);
  const sharedNow = { prompt: P.prompt, shared: P.helmShared };
  kd(true); T.advance(1 / 30); kd(false); T.advance(0.2);
  const tap = { hailed, mode: P.mode };
  kd(true); T.advance(0.25); const half = P.helmHold; T.advance(0.4); kd(false); T.advance(0.2);
  const hold = { hailed, mode: P.mode, half };
  on = false; P.setMode('helm'); T.advance(0.5);
  kd(true); T.advance(1 / 30); kd(false); T.advance(0.3);
  const plainE = { mode: P.mode };
  P.setMode('helm'); T.advance(0.3);
  return { plain, sharedNow, tap, hold, plainE };
});
check(helm.plain.prompt === 'E leave the helm' && !helm.plain.shared, 'at the helm with nothing near: "E leave the helm", not shared', helm.plain);
check(helm.sharedNow.prompt === 'E hail the test ship' && helm.sharedNow.shared, 'a layer over it: its prompt shows and E is shared', helm.sharedNow);
check(helm.tap.hailed === 1 && helm.tap.mode === 'helm', 'a tap of E does the layer\'s thing and stays at the helm', helm.tap);
check(helm.hold.hailed === 1 && helm.hold.mode === 'crew' && helm.hold.half > 0.3 && helm.hold.half < 0.8, 'holding E stands you up (and the hold fills)', helm.hold);
check(helm.plainE.mode === 'crew', 'with nothing near, a tap of E stands you up as before', helm.plainE);

// ── 2. a clean slate on New game and Continue ──
const dirty = () => q(() => {
  const T = __tw, P = T.player;
  P.setMode('helm'); T.boat.restoreRig({ anchor: 0 }); T.boat.speed = 0; T.advance(0.3);
  if (!T.rowing.out) T.rowing.toggle(T.clock.t);
  T.boat.position.x += 400; T.advance(0.2);
  const knocked = P.knockOverboard(1, 0); T.advance(0.1);
  const V = T.yard.pilot; V.on = true; V.compass = false; V.twa = 1;   // (last: this boat has no vane, so a step would turn it off)
  return { oars: T.rowing.out, vane: V.on, transit: !!P.debug.st.transit, knocked };
});
const leaks = () => q(() => {
  const T = __tw, P = T.player, enc = T.encounters && T.encounters.debug ? T.encounters.debug : null;
  return { oars: T.rowing.out, vane: !!T.yard.pilot.on, transit: !!P.debug.st.transit, knockT: P.debug.st.knockT, mode: P.mode, indoors: !!P.indoors,
    puppet: !!P.puppet, diveView: !!T.cam.diveView, fishing: !!(T.fishing && T.fishing.active), towing: !!(T.tow && T.tow.active),
    moored: !!(T.docking && T.docking.moored), sbOut: T.shipsBoat.out, tender: !!T.yard.tender, busy: !!T.travel.busy, charge: P.charge || 0 };
});
const before = await dirty();
check(before.oars && before.vane && before.transit, 'set up: oars out, the vane on, a tumble under way', before);
await q(() => { const T = __tw; T.state.save({ now: true }); T.state.newGame(); T.menu.onNewGame(); if (T.charLooks.isOpen) T.charLooks.close(); T.state.paused = false; T.advance(0.5); });
const afterNew = await leaks();
check(!afterNew.oars && !afterNew.vane && !afterNew.transit && afterNew.knockT === 0 && afterNew.mode === 'helm', 'after New game: oars in, the vane off, no tumble, at the helm', afterNew);
await dirty();
await q(() => { const T = __tw; T.state.load(); T.menu.onContinue(); T.state.paused = false; T.advance(0.5); });
const afterLoad = await leaks();
check(!afterLoad.oars && !afterLoad.vane && !afterLoad.transit, 'after Continue: the same', afterLoad);
console.log('state after New game (for the leak list): ' + JSON.stringify(afterNew));

// ── 3. the ship's boat at the home ring ──
const sb = await q(async () => {
  const T = __tw, Y = await import('/shipyard.js'), R = await import('/region.js'), tier = Y.tierOf('brig');
  T.state.g.money = 1e6; T.yard.open({ x: 0, z: 0, r: 1e9, name: 'the test harbour' }); T.yard.close();
  T.yard.buyTier(tier); T.advance(0.8);
  T.weather.force && T.weather.force('calm', { instant: true });
  // a spot 10 to 30 m deep near the start
  const W = T.world, s0 = { x: T.boat.position.x, z: T.boat.position.z }; let spot = null;
  for (let r = 40; r < 1500 && !spot; r += 40) for (let a = 0; a < 6.28 && !spot; a += 0.3) { const x = s0.x + Math.cos(a) * r, z = s0.z + Math.sin(a) * r, g = W.groundAt(x, z); if (g < -10 && g > -30) spot = { x, z }; }
  if (!spot) return { spot: null };
  T.player.setMode('helm'); T.boat.position.set(spot.x, 0, spot.z); T.boat.speed = 0; T.advance(0.3);
  T.boat.restoreRig({ anchor: 1 }); T.advance(1);
  const anchor = T.boat.anchorState;
  T.player.setMode('crew'); T.advance(0.2);
  const lo = T.shipsBoat.lower(T.clock.t); T.advance(6);
  const rec0 = JSON.stringify(T.state.g.shipsBoat);
  const L = T.regionLoader, H = L.regions.get('home'), ring = H.ring;
  const paused = T.state.paused;
  T.boat.position.set(0, 0, ring + 600); T.boat.speed = 2; T.advance(1);
  const d = Math.hypot(T.boat.position.x - H.at.x, T.boat.position.z - H.at.z);
  return { spot, anchor, lowered: lo.ok, text: lo.text, region: R.REGION.id, out: T.shipsBoat.out, tender: !!T.yard.tender, d: Math.round(d), ring: Math.round(ring),
    same: JSON.stringify(T.state.g.shipsBoat) === rec0, canLower: T.shipsBoat.canLower().ok, msg: T.player.message, paused };
});
check(sb.anchor === 'set' && sb.lowered, 'the brigantine anchors and lowers her boat', { spot: sb.spot, anchor: sb.anchor, text: sb.text });
check(sb.region === 'home' && sb.out && sb.tender, 'past the ring in the ship\'s boat the world stays the home sea, and the boat is still hers', sb);
check(sb.d <= sb.ring + 500, `the boat is put back inside the ring (${sb.d} m from the centre, ring ${sb.ring})`);
check(sb.same && !sb.canLower, 'the ship\'s saved place is unchanged, and no second lowering');
check(errs.length === 0, `no console errors (${errs.length})`, errs.slice(0, 3));
await browser.close();
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
