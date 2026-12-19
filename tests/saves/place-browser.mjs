// Saves put you back where and how you saved (Phase 14, save-place.js), in the real page. One headless browser, run alone, a few minutes:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/saves/place-browser.mjs
// The player's own boat is made the four-masted barque. Saves are made where a player makes them and continued:
//   1. on her deck: standing on her poop, facing out over her quarter, and below in her hold (gone below by the companionway and
//      walked forward through the saloon door). Each is loaded back (state.load and the menu's Continue, as the title does) with
//      the barque put somewhere else first: the first stands on her poop at the same spot facing the same way from her bow, the
//      second is below in her hold at the same spot, never at the helm;
//   2. diving by the Key's reef with some breath used: loaded back diving at the same place and depth with that breath;
//   3. on foot on the outer end of Gullhaven's quay, over the water: the page is opened again and Continue clicked with the real
//      mouse. At that moment the town is not built; she stands on the quay where she saved, and three seconds on she is still on it.
// No console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info && !cond ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const h = await open('index.html', 'play=1&mute=1&hour=12', { width: 640, height: 360 });   // (play: past the title, so the game runs)
await h.ev(() => { window.__tw.noRender = true; window.__tw.weather.force('calm', { instant: true }); });
await h.adv(0.5);
const KEY = await h.ev(() => window.__tw.state.saveKey);
const save = () => h.ev(() => { const tw = window.__tw; tw.state.save({ now: true }); return localStorage.getItem(tw.state.saveKey); });
const reload = (text, move) => h.ev(async ([key, text, move]) => {
  const tw = window.__tw; localStorage.setItem(key, text);
  if (move) { tw.player.setMode('helm'); tw.boat.position.set(move[0], 0, move[1]); tw.boat.heading = move[2]; tw.advance(0.2); }   // (the page plays on somewhere else first)
  const loaded = tw.state.load(); if (loaded) tw.menu.onContinue(); tw.advance(0.3);
  const p = tw.player.position, c = tw.crew.local, k = tw.cabins.local;
  return { loaded, mode: tw.player.mode, p: [p.x, p.y, p.z], facing: tw.player.facing, heading: tw.boat.heading, b: [tw.boat.position.x, tw.boat.position.z], deck: [c.x, c.z], cab: [k.x, k.z], below: tw.cabins.below, breath: tw.player.breath, tier: tw.yard.spec().tier };
}, [KEY, text, move]);
const wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

// ---- the barque, at anchor in open water off the Key ----
const setup = await h.ev(async () => {
  const tw = window.__tw, Y = await import('/shipyard.js'), tier = Y.tierOf('barque');
  const R = JSON.parse(JSON.stringify(tw.yard.record)); R.owned = [...new Set([...(R.owned || [0]), tier])]; R.tier = tier; tw.state.g.yard = R; tw.advance(0.1);
  let at = null; for (let r = 400; r < 2000 && !at; r += 50) for (let a = 0; a < 6.28 && !at; a += 0.4) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (tw.world.groundAt(x, z) < -30 && tw.world.groundAt(x + 60, z + 60) < -30) at = { x, z }; }
  tw.player.setMode('helm'); tw.boat.position.set(at.x, 0, at.z); tw.boat.heading = 0.8; tw.boat.speed = 0; tw.boat.restoreRig({ reef: 0, anchor: 1 }); tw.advance(1);
  return { tier, shown: tw.yard.spec().tier, at };
});
ok(`the barque is the boat she sails (tier ${setup.shown}), anchored off the Key`, setup.shown === setup.tier);

// 1a. on her poop
const poop = await h.ev(async () => {
  const tw = window.__tw, { RIG } = await import('/ship.js'), D = RIG[tw.yard.spec().tier].deck;
  tw.crew.standAt(1.6, D.zmin + 1.3); tw.advance(0.2);
  tw.player.setMode('crew', { x: tw.player.position.x, y: tw.player.position.y, z: tw.player.position.z, facing: tw.boat.heading + 1.2 }); tw.advance(0.1);
  const c = tw.crew.local; return { mode: tw.player.mode, deck: [c.x, c.z], lf: wrap(tw.player.facing - tw.boat.heading), zmin: D.zmin };
  function wrap(a) { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; }
});
const poopText = await save();
ok(`a save standing on her poop (${poop.mode}, ${poop.deck.map((v) => v.toFixed(2)).join(', ')} in boat space)`, poop.mode === 'crew' && poop.deck[1] < poop.zmin + 2);
{ const L = await reload(poopText, [setup.at.x + 300, setup.at.z - 200, -1.9]), off = Math.hypot(L.deck[0] - poop.deck[0], L.deck[1] - poop.deck[1]);
  ok(`the poop save loads standing on her poop at the same spot (${L.mode}, ${off.toFixed(3)} m off), facing the same way from her bow, not at the helm`,
    L.loaded && L.mode === 'crew' && !L.below && off < 0.05 && Math.abs(wrap(L.facing - L.heading - poop.lf)) < 0.05, JSON.stringify(L)); }

// 1b. below in her hold
const hold = await h.ev(async () => {
  const tw = window.__tw, C = tw.cabins;
  tw.player.setMode('helm'); tw.advance(0.1);
  const G = (await import('/ship.js')).RIG[tw.yard.spec().tier], hz = G.houses[G.cabin || 0].z0;
  tw.crew.standAt(0, hz - 0.4); tw.advance(0.1);
  const went = C.goBelow(); for (let i = 0; i < 80 && (C.busy || !C.below); i++) tw.advance(0.1);
  const P = C.plan, Z = P.walk.zones[2], free = (x, z) => !P.blocks.some((b) => x > b.x0 - 0.05 && x < b.x1 + 0.05 && z > b.z0 - 0.05 && z < b.z1 + 0.05);
  let best = null; for (let x = Z.x0; x <= Z.x1; x += 0.1) for (let z = Z.z0; z <= Z.z1; z += 0.1) if (free(x, z)) { const d = Math.hypot(x - 0.8, z - (Z.z0 + Z.z1) / 2); if (!best || d < best.d) best = { x, z, d }; }
  C.standAt(best.x, best.z); tw.advance(0.2);
  const k = C.local; return { went, below: C.below, mode: tw.player.mode, cab: [k.x, k.z], zone: Z, rooms: P.rooms.map((r) => r.name) };
});
const holdText = await save();
ok(`a save below in her hold (${hold.below ? 'below' : 'on deck'}, ${hold.cab.map((v) => v.toFixed(2)).join(', ')} on the sole; ${hold.rooms.join(', ')})`, hold.went && hold.below && hold.cab[1] > hold.zone.z0 && hold.cab[1] < hold.zone.z1);
ok('the save says she was below', JSON.parse(holdText).world.player.below === 1, JSON.stringify(JSON.parse(holdText).world.player));
{ const L = await reload(holdText, [setup.at.x - 250, setup.at.z + 150, 2.6]), off = Math.hypot(L.cab[0] - hold.cab[0], L.cab[1] - hold.cab[1]);
  ok(`the hold save loads below in her hold at the same spot (${L.below ? 'below' : L.mode}, ${off.toFixed(3)} m off)`, L.loaded && L.mode === 'crew' && L.below && off < 0.05, JSON.stringify(L)); }
await h.ev(() => { const tw = window.__tw; tw.cabins.debug.my.below && tw.player.setMode('helm'); tw.advance(0.2); });

// 2. diving by the Key's reef
const dive = await h.ev(() => {
  const tw = window.__tw, W = tw.world, R = W.reef; let d = null;
  for (let r = 30; r < 400 && !d; r += 10) for (let a = 0; a < 6.28 && !d; a += 0.3) { const x = R.x + Math.sin(a) * r, z = R.z + Math.cos(a) * r; if (W.groundAt(x, z) < -9) d = { x, z, g: W.groundAt(x, z) }; }
  window.__twTeleport(d.x, d.z, 'dive', d.g + 3, 0.6, 0.1); tw.player.velocity.set(0, 0, 0); tw.player.breath = 0.55; tw.advance(0.2);
  const p = tw.player.position; return { mode: tw.player.mode, p: [p.x, p.y, p.z], breath: tw.player.breath, g: d.g };
});
const diveText = await save();
ok(`a save diving by the reef (${dive.mode} at ${(-dive.p[1]).toFixed(1)} m over ${(-dive.g).toFixed(1)} m, breath ${dive.breath.toFixed(2)})`, dive.mode === 'dive' && dive.p[1] < -2);
{ const L = await reload(diveText, [0, -60, 0]), off = Math.hypot(L.p[0] - dive.p[0], L.p[2] - dive.p[2]);
  ok(`the dive save loads under water at the same place and depth (${L.mode}, ${off.toFixed(2)} m off, ${(-L.p[1]).toFixed(2)} m deep, breath ${L.breath.toFixed(3)})`,
    L.loaded && L.mode === 'dive' && off < 0.5 && Math.abs(L.p[1] - dive.p[1]) < 0.5 && Math.abs(L.breath - dive.breath) < 0.03, JSON.stringify(L)); }

// 3. Gullhaven's quay, then a fresh page and Continue
const quay = await h.ev(() => {
  const tw = window.__tw, L = tw.town.layout || tw.town.computeLayout(), Q = L.quay; let best = null;
  for (let x = Q.x0 + 0.5; x < Q.x1; x += 0.5) for (let z = Q.z0 + 0.5; z < Q.z1; z += 0.5) { const g = tw.world.groundAt(x, z); if (!best || g < best.g) best = { x, z, g }; }
  window.__twTeleport(best.x, best.z, 'walk', null, 1.0, 0.2); tw.advance(0.3);
  const p = tw.player.position; return { mode: tw.player.mode, p: [p.x, p.y, p.z], g: best.g, top: Q.y + 0.01 };
});
const quayText = await save();
ok(`a save on foot on the outer end of Gullhaven's quay (${quay.mode} at ${quay.p[1].toFixed(2)} m over ${quay.g.toFixed(2)} m of ground)`, quay.mode === 'walk' && quay.g < -0.75 && Math.abs(quay.p[1] - quay.top) < 0.1);
ok('the save marks her on a walk surface', JSON.parse(quayText).world.player.on === 1);
await h.ev(([k, t]) => localStorage.setItem(k, t), [KEY, quayText]);
await h.page.goto('http://tw.test/index.html?mute=1&hour=12');
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 240000 });
await h.ev(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.weather.force('calm', { instant: true });
  const f = tw.menu.onContinue; tw.menu.onContinue = (...a) => { const r = f(...a); const p = tw.player.position; window.__after = { mode: tw.player.mode, p: [p.x, p.y, p.z], built: tw.town.built, layout: !!tw.town.layout }; return r; }; });
const at = await h.ev(() => { const e = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith('Continue')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
ok('Continue is offered on the fresh page', !!at);
if (at) await h.page.mouse.click(at.x, at.y);
await h.page.waitForFunction(() => !!window.__after, null, { timeout: 60000 }).catch(() => {});
const A = await h.ev(() => window.__after || null);
ok(`at Continue the town is not built yet (built ${A && A.built}, laid out ${A && A.layout}) and she stands on the quay where she saved (${A && A.mode}, ${A ? Math.hypot(A.p[0] - quay.p[0], A.p[2] - quay.p[2]).toFixed(2) : '?'} m off, at ${A ? A.p[1].toFixed(2) : '?'} m)`,
  !!A && !A.built && A.mode === 'walk' && Math.hypot(A.p[0] - quay.p[0], A.p[2] - quay.p[2]) < 0.2 && Math.abs(A.p[1] - quay.top) < 0.1, JSON.stringify(A));
const B = await h.ev(() => { const tw = window.__tw; tw.advance(3); const p = tw.player.position; return { mode: tw.player.mode, p: [p.x, p.y, p.z], built: tw.town.built }; });
ok(`three seconds on she is still standing on the quay (${B.mode} at ${B.p[1].toFixed(2)} m, town built ${B.built})`, B.mode === 'walk' && Math.abs(B.p[1] - quay.top) < 0.1 && Math.hypot(B.p[0] - quay.p[0], B.p[2] - quay.p[2]) < 0.5, JSON.stringify(B));

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.browser.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
