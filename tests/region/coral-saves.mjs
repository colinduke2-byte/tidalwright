// Save and load in the far coral chain, in the real page (Phase 12 task 3.2). One headless browser, run alone, a few minutes:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-saves.mjs
// ?region=coral starts in the chain. Four saves are made where a player makes them: on foot on Brightwater's green, diving on the
// Blue Edge with the boat anchored on the terrace behind it, at anchor mid-lagoon at the helm, and at the helm under way by the jetty
// aboard the reef outrigger (task 1.6: the tier with regionYard 'coral', made the player's own boat in the save). Before the saves Nauren teaches her dish (the village's talk), a disc
// and a stone are found and the stall has traded. Then:
//   - the village save: the page is opened again with no ?region and Continue clicked; no frame runs at home, the chain loads, and
//     she stands on the green where she saved, with the dish, the disc, the stone and the stall's record in the game;
//   - the wall, lagoon and aboard saves are loaded in turn in that page (state.load and the menu's Continue, as the title does):
//     the boat where it was saved, the anchor and reef as saved, the player at the helm, and the diver (Phase 14, save-place.js)
//     back under water where and as deep as she saved, no longer at the helm.
// (The world is one connected sea, oneworld.js: a save made in the chain says region 'home', origin 0, 0, its places in world metres.)
// No console errors but the one task 2.3 lists as KNOWN (terrain.js's ground shader in the chain, on main).
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const LY = await import('../../regions/coral/layout.js');
const T = await import('../../regions/coral/trade.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height);
const je = plan.jetty.end, g = plan.centre, wall = LY.SITES.wall, lagoon = LY.SITES.lagoon;
let terrace = LY.crestX(wall.z); while (P.seabed(terrace, wall.z) > -26) terrace += 2;   // the boat anchored on the terrace behind the Edge
let face = terrace; while (P.seabed(face, wall.z) > -80) face += 2;                          // the diver out over the face
const stall = T.cleanStall(null); T.applyStall(stall, 'taro', -6, 1.3); T.applyStall(stall, 'salt', 3, 1.35);

const h = await open('index.html', `region=coral&hour=10&mute=1&x=${(je.x + 9).toFixed(1)}&z=${je.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 120000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; });
await h.adv(1);
const KEY = await h.ev(() => window.__tw.state.saveKey);

// ---- the chain's progress before the saves ----
const pre = await h.ev(([stall]) => {
  const tw = window.__tw, vil = tw.regionLoader.regions.get('coral').sys.parts.village, G = tw.state.g;
  vil.talk('nauren');   // she teaches her dish (cooking.teach through the village's talk)
  G.discs = { ...(G.discs || {}), brightwater: G.day };
  G.found = { ...(G.found || {}), 'coral-stones/pass': G.day, 'coral-steamer/manifest': G.day };
  G.regionTrade = { coral: stall };
  return { known: tw.cooking.knows('snappercoconut') };
}, [stall]);
const coralTier = await h.ev(async () => (await import('/shipyard.js')).TIERS.findIndex((t) => t.regionYard === 'coral'));
ok('Nauren taught her dish through the village\'s talk', pre.known);

// ---- four saves where they are made ----
const save = (fn, arg) => h.ev(([src, arg]) => { const tw = window.__tw; (0, eval)(src)(tw, arg); tw.advance(0.3);
  const R = { mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], y: tw.player.position.y, b: [tw.boat.position.x, tw.boat.position.z], heading: tw.boat.heading, anchor: !!tw.boat.anchored, reef: tw.boat.reef, tier: tw.yard.spec().tier };
  tw.state.save({ now: true }); R.text = localStorage.getItem(tw.state.saveKey); return R; }, [String(fn), arg]);
const village = await save((tw, a) => { tw.boat.position.set(a.bx, 0, a.bz); tw.boat.speed = 0; tw.boat.restoreRig({ anchor: 0 }); tw.boat.restoreRig({ reef: 0, anchor: 1 }); window.__twTeleport(a.x, a.z, 'walk', null, 0.4, 0.1); tw.boat.position.set(a.bx, 0, a.bz); },
  { x: g.x, z: g.z, bx: je.x + 9, bz: je.z });
ok(`a save on foot on the green (${village.mode})`, village.mode === 'walk' && Math.hypot(village.p[0] - g.x, village.p[1] - g.z) < 1.5);
const dive = await save((tw, a) => { window.__twTeleport(a.fx, a.z - 4, 'dive', -15, 1.5, 0.1); tw.player.velocity.set(0, 0, 0); tw.boat.position.set(a.x, 0, a.z); tw.boat.speed = 0; tw.boat.restoreRig({ anchor: 0 }); tw.boat.restoreRig({ reef: 2, anchor: 1 }); }, { x: terrace, fx: face, z: wall.z });
ok(`a save diving on the Blue Edge, the boat anchored on the terrace behind it (${dive.mode}, anchor ${dive.anchor ? 'down' : 'up'})`, dive.mode === 'dive' && dive.anchor && Math.hypot(dive.b[0] - terrace, dive.b[1] - wall.z) < 1);
const anchor = await save((tw, a) => { tw.player.setMode('helm'); tw.boat.position.set(a.x, 0, a.z); tw.boat.speed = 0; tw.boat.heading = 0.4; tw.boat.restoreRig({ anchor: 0 }); tw.boat.restoreRig({ reef: 0, anchor: 1 }); }, { x: lagoon.x + 300, z: lagoon.z - 200 });
ok(`a save at anchor mid-lagoon (${anchor.mode})`, anchor.mode === 'helm' && anchor.anchor);
const aboard = await save((tw, a) => { if (a.tier >= 0) { const Y = JSON.parse(JSON.stringify(tw.yard.record)); Y.owned = [...new Set([...(Y.owned || [0]), a.tier])]; Y.tier = a.tier; tw.state.g.yard = Y; tw.advance(0.1); } tw.player.setMode('helm'); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = -0.7; tw.boat.restoreRig({ reef: 1, anchor: 0 }); }, { x: je.x + 40, z: je.z + 25, tier: coralTier });
ok(`a save aboard the reef outrigger at the helm by the jetty, anchor up (tier ${aboard.tier}, the coral yard's boat ${coralTier})`, coralTier >= 0 && aboard.tier === coralTier && aboard.mode === 'helm' && !aboard.anchor);
for (const [k, R] of Object.entries({ village, dive, anchor, aboard })) {
  const w = JSON.parse(R.text).world;
  ok(`the ${k} save says the one sea, its places in world metres`, w.region === 'home' && w.origin.ix === 0 && w.origin.iz === 0 && Math.hypot(w.player.x - R.p[0], w.player.z - R.p[1]) < 1 && Math.hypot(w.boat.x - R.b[0], w.boat.z - R.b[1]) < 1, JSON.stringify(w));
}

// ---- the village save: open the game again and Continue ----
await h.ev(([k, t]) => localStorage.setItem(k, t), [KEY, village.text]);
await h.page.goto('http://tw.test/index.html?mute=1&hour=10');
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 240000 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await h.ev(async () => { const Rg = await import('/region.js'); const rec = window.__seen = []; window.__tw.state.on('load', () => { const f = () => { rec.push(Rg.REGION.id + (window.__tw.state.paused ? '-held' : '')); if (rec.length < 300) requestAnimationFrame(f); }; f(); }); });
const at = await h.ev(() => { const e = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith('Continue')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
ok('Continue is offered', !!at);
if (at) await h.page.mouse.click(at.x, at.y);
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral' && !window.__tw.state.paused, null, { timeout: 120000 }).catch(() => {});
await h.adv(0.5);
const back = await h.ev(async () => {
  const tw = window.__tw, O = await import('/origin.js'), G = tw.state.g;
  return { state: tw.regionLoader.state, origin: [O.ORIGIN.x, O.ORIGIN.z], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], b: [tw.boat.position.x, tw.boat.position.z], anchor: !!tw.boat.anchored,
    known: tw.cooking.knows('snappercoconut'), disc: !!(G.discs && G.discs.brightwater), stone: !!G.found['coral-stones/pass'], page: !!G.found['coral-steamer/manifest'], stall: G.regionTrade && G.regionTrade.coral, seen: window.__seen.slice() };
});
const home = back.seen.filter((r) => r === 'home');
ok(`after Continue no frame runs at home (${back.seen.length} frames: ${[...new Set(back.seen)].join(', ')})`, back.seen.length > 0 && !home.length);
ok('the village save loads in the far coral chain, the origin on its `at`', back.state === 'coral' && back.origin[0] === P.at.x && back.origin[1] === P.at.z, JSON.stringify(back));
ok(`she stands on the green where she saved (${back.mode}, ${Math.hypot(back.p[0] - village.p[0], back.p[1] - village.p[1]).toFixed(2)} m off)`, back.mode === 'walk' && Math.hypot(back.p[0] - village.p[0], back.p[1] - village.p[1]) < 0.5);
ok('the boat is off the jetty, at anchor', Math.hypot(back.b[0] - village.b[0], back.b[1] - village.b[1]) < 1 && back.anchor);
ok('Nauren\'s dish, the disc, the stone, the Helford\'s page and the stall\'s record came back', back.known && back.disc && back.stone && back.page && JSON.stringify(back.stall) === JSON.stringify(stall), JSON.stringify(back.stall));

// ---- the wall, the lagoon and aboard: loaded in turn ----
for (const [k, R, want] of [['diving on the Blue Edge', dive, 'diving where and as deep as she saved (Phase 14)'], ['at anchor mid-lagoon', anchor, 'the helm'], ['aboard the outrigger by the jetty', aboard, 'the helm of the outrigger']]) {
  const L = await h.ev(async ([key, text]) => {
    const tw = window.__tw, O = await import('/origin.js'); localStorage.setItem(key, text);
    const loaded = tw.state.load(); if (loaded) tw.menu.onContinue(); tw.advance(0.3);
    return { loaded, state: tw.regionLoader.state, origin: [O.ORIGIN.x, O.ORIGIN.z], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], y: tw.player.position.y, b: [tw.boat.position.x, tw.boat.position.z], heading: tw.boat.heading, anchor: !!tw.boat.anchored, reef: tw.boat.reef, tier: tw.yard.spec().tier };
  }, [KEY, R.text]);
  const off = Math.hypot(L.b[0] - R.b[0], L.b[1] - R.b[1]);
  ok(`${k}: loads in the chain, the boat where she was (${off.toFixed(2)} m), anchor ${L.anchor ? 'down' : 'up'}, reef ${L.reef}, at ${want}`, L.loaded && L.state === 'coral' && L.origin[0] === P.at.x && L.origin[1] === P.at.z && off < 1 && L.anchor === R.anchor && L.reef === R.reef && L.tier === R.tier && (R.mode === 'dive' ? L.mode === 'dive' && Math.hypot(L.p[0] - R.p[0], L.p[1] - R.p[1]) < 0.5 && Math.abs(L.y - R.y) < 0.5 : L.mode === 'helm'), JSON.stringify(L));
}

const known = h.errors.filter((e) => /vTwShoreK|twWetK/.test(e)), errs = h.errors.filter((e) => !known.includes(e));
if (known.length) console.log(`KNOWN  terrain.js's ground shader fails to link in the coral chain (on main, task 2.3's note): ${known.length} error(s)`);
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
