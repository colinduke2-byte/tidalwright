// Save and load in the cold north, in the real page (Phase 13 task 3.4). One headless browser, run alone, a few minutes:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-saves.mjs
// The world is one connected sea (oneworld.js), so the north has no map of its own: a save made there says region 'home', origin 0, 0, and its
// places are world metres (the loader's `state` names the part of that sea she is in, 'north' here, and its `current` stays the home sea); the north's own systems are up round her when it loads (regions/near.js).
// ?region=north starts in the north. The fjord boat is made the player's own boat in the save (the tier with regionYard 'north'), a
// cairn is read through cairns.js, two of the Kenwyn's points and a disc are found, the stall has traded, the drysuit is bought and
// the cold meter is part full. Four saves are made where a player makes them: on foot by the stall in Ravenhithe, diving on the
// Kenwyn with the boat anchored on the Sill beside her, at the helm of the fjord boat under way in the fjord, and at her helm in the
// pack ice (a place among the floes, chosen on the page's own clock, with no solid floe over her). Then:
//   - the town save: the page is opened again with no ?region and Continue clicked; the world stays the one sea throughout, the north's systems start, and she
//     stands by the stall where she saved, with the cairn, the Kenwyn's finds, the disc, the stall, the suit and the meter in the game;
//   - the Kenwyn, helm and ice saves are loaded in turn in that page (state.load and the menu's Continue, as the title does): the
//     fjord boat where she was saved, the anchor and reef as saved, the player at the helm, and the diver (Phase 14, save-place.js)
//     back under water over the Kenwyn where and as deep as she saved, no longer at the helm. In the
//     ice she is still where she was after three seconds of play: no floe was over her to put her out of it, and she took no hit.
//   - on foot over water on the quay; on the barque's deck and below in her cabin at anchor in the fjord: back at the same spot aboard.
// No console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now(), AT = { x: 0, z: 0 };   // the one sea's origin
const UP = () => { const R = window.__tw.regionLoader.regions.get('north'); return !!(R && R.sys && R.shown); };   // the north's systems are running
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const LY = await import('../../regions/north/layout.js');
const T = await import('../../regions/north/trade.js');
const { TOWN } = await import('../../regions/north/town.js');
const F = LY.FJORD, WR = LY.WRECKS[0], H = LY.SITES.harbour, st = TOWN.stall;
const sill = { x: WR.x + Math.sin(WR.heading + Math.PI / 2) * 14, z: WR.z + Math.cos(WR.heading + Math.PI / 2) * 14 };   // anchored 14 m off the Kenwyn
const helm = F.at(2000, 60), h0 = Math.atan2(F.d.x, F.d.z);
const stall = T.cleanStall(null); T.applyStall(stall, 'potato', -6, 1.3); T.applyStall(stall, 'wool', -2, 1.35);

const h = await open('index.html', `region=north&hour=12&mute=1&x=${H.x.toFixed(1)}&z=${H.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(UP, null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; window.__tw.weather.force('calm', { instant: true }); });   // (still air: the boat stays where she is put)
await h.adv(1);
const KEY = await h.ev(() => window.__tw.state.saveKey);
const TIER = await h.ev(async () => { const Y = await import('/shipyard.js'), T = Y.TIERS[Y.tierOf('fjordboat')]; return { bow: T.bow, mid: T.mid, stern: T.stern, beam: T.beam }; });   // her size, as damage.js reads it
const fjTier = await h.ev(async () => (await import('/shipyard.js')).TIERS.findIndex((t) => t.regionYard === 'north'));

// ---- the north's progress before the saves ----
const pre = await h.ev(([stall, tier]) => {
  const tw = window.__tw, sys = tw.regionLoader.regions.get('north').sys, G = tw.state.g;
  const r = sys.cairns.read('quarry');   // the real reader (saves under north-cairns/quarry)
  G.discs = { ...(G.discs || {}), kenwyn: G.day };
  G.found = { ...(G.found || {}), 'north-trawler/log': G.day, 'north-trawler/floats': G.day };
  G.regionTrade = { north: stall };
  G.upgrades = { ...G.upgrades, drysuit: 1 };
  G.cold = { meter: 0.4 };
  const Y = JSON.parse(JSON.stringify(tw.yard.record)); Y.owned = [...new Set([...(Y.owned || [0]), tier])]; Y.tier = tier; G.yard = Y; tw.advance(0.1);
  return { read: !!(r && r.first), tier: tw.yard.spec().tier };
}, [stall, fjTier]);
ok(`a cairn is read through cairns.js and the fjord boat is the boat she sails (tier ${pre.tier})`, pre.read && fjTier >= 0 && pre.tier === fjTier);

// ---- four saves where they are made ----
const save = (fn, arg) => h.ev(([src, arg]) => { const tw = window.__tw; const extra = (0, eval)(src)(tw, arg) || {}; tw.advance(0.3);
  const R = { ...extra, mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], y: tw.player.position.y, b: [tw.boat.position.x, tw.boat.position.z], heading: tw.boat.heading, anchor: !!tw.boat.anchored, reef: tw.boat.reef, tier: tw.yard.spec().tier, cold: tw.cold.meter };
  tw.state.save({ now: true }); R.text = localStorage.getItem(tw.state.saveKey); return R; }, [String(fn), arg]);
const town = await save((tw, a) => { tw.boat.position.set(a.bx, 0, a.bz); tw.boat.speed = 0; tw.boat.restoreRig({ reef: 0, anchor: 1 }); window.__twTeleport(a.x, a.z, 'walk', null, 0.4, 0.1); tw.boat.position.set(a.bx, 0, a.bz); },
  { x: st.x, z: st.z, bx: H.x, bz: H.z });
ok(`a save on foot by the stall in Ravenhithe (${town.mode})`, town.mode === 'walk' && Math.hypot(town.p[0] - st.x, town.p[1] - st.z) < 2);
const kenwyn = await save((tw, a) => { window.__twTeleport(a.wx, a.wz, 'dive', -22, 1.5, 0.1); tw.player.velocity.set(0, 0, 0); tw.boat.position.set(a.x, 0, a.z); tw.boat.speed = 0; tw.boat.restoreRig({ anchor: 0 }); tw.boat.restoreRig({ reef: 0, anchor: 1 }); },
  { x: sill.x, z: sill.z, wx: WR.x, wz: WR.z });
ok(`a save diving on the Kenwyn, the boat anchored on the Sill beside her (${kenwyn.mode}, anchor ${kenwyn.anchor ? 'down' : 'up'})`, kenwyn.mode === 'dive' && kenwyn.anchor && Math.hypot(kenwyn.b[0] - sill.x, kenwyn.b[1] - sill.z) < 1);
const under = await save((tw, a) => { tw.player.setMode('helm'); tw.boat.position.set(a.x, 0, a.z); tw.boat.heading = a.h; tw.boat.restoreRig({ reef: 1, anchor: 0 }); tw.boat.speed = 2; }, { x: helm.x, z: helm.z, h: h0 + 0.3 });
ok(`a save at the helm of the fjord boat under way in the fjord (tier ${under.tier}, anchor ${under.anchor ? 'down' : 'up'})`, under.mode === 'helm' && under.tier === fjTier && !under.anchor);
// the pack ice: up the fjord to it, the floes thrown on the page's own clock, then a place among them with none over her
const ice = await save((tw, a) => {
  const I = tw.regionLoader.regions.get('north').sys.ice, K = I.pack.plan, F = K.F, T = a.T;
  const m = F.at(5400, -300); tw.player.setMode('helm'); tw.boat.position.set(m.x, 0, m.z); tw.boat.speed = 0;
  for (let i = 0; i < 400 && !I.pack.floes; i++) tw.advance(0.1);
  const clk = (tw.state.g.day - 1) * 1200 + tw.state.g.time + 0.3;   // (the clock at the save, after the save's own 0.3 s)
  const clear = (x, z, h, obs) => { const fx = Math.sin(h), fz = Math.cos(h); let w = Infinity; for (const off of [T.bow * 0.85, T.mid, -T.stern * 0.7]) for (const o of obs) w = Math.min(w, Math.hypot(x + fx * off - o.x, z + fz * off - o.z) - o.r - T.beam / 2); return w; };
  let best = null;
  for (let s = 5300; s < 6300 && !best; s += 7) for (let u = -400; u <= 400 && !best; u += 5) {
    const p = F.at(s, u); if (K.dragAt(p.x, p.z, clk) < 0.9 || tw.world.groundAt(p.x, p.z) > -40 || K.leadGap(s, u) < 40) continue;
    const obs = I.pack.obstacles(p, 40), c = clear(p.x, p.z, a.h, obs); if (obs.length >= 10 && c > 3) best = { s, u, x: p.x, z: p.z, c, n: obs.length };
  }
  if (!best) return { none: true, floes: I.pack.floes ? I.pack.floes.length : 0 };
  tw.boat.position.set(best.x, 0, best.z); tw.boat.heading = a.h; tw.boat.speed = 0; tw.boat.restoreRig({ reef: 0, anchor: 0 });
  return { spot: best, floes: I.pack.floes.length };
}, { h: h0, T: TIER });
ok(`a save at her helm in the pack ice (${ice.spot ? `${ice.spot.s} m up the fjord among ${ice.spot.n} parts of solid floes, the nearest ${ice.spot.c.toFixed(1)} m off her side; ${ice.floes} floes` : 'no place found: ' + JSON.stringify(ice)})`, !!ice.spot && ice.mode === 'helm' && Math.hypot(ice.b[0] - ice.spot.x, ice.b[1] - ice.spot.z) < 0.5);
for (const [k, R] of Object.entries({ town, kenwyn, under, ice })) {
  const w = JSON.parse(R.text).world;
  ok(`the ${k} save says the one sea, its places in world metres`, w.region === 'home' && w.origin.ix === 0 && w.origin.iz === 0 && Math.hypot(w.player.x - R.p[0], w.player.z - R.p[1]) < 1 && Math.hypot(w.boat.x - R.b[0], w.boat.z - R.b[1]) < 1, JSON.stringify(w));
}

// ---- the town save: open the game again and Continue ----
await h.ev(([k, t]) => localStorage.setItem(k, t), [KEY, town.text]);
await h.page.goto('http://tw.test/index.html?mute=1&hour=10');
await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 240000 });
await h.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; window.__tw.weather.force('calm', { instant: true }); });
await h.ev(async () => { const Rg = await import('/region.js'); const rec = window.__seen = []; window.__tw.state.on('load', () => { const f = () => { rec.push(Rg.REGION.id + (window.__tw.state.paused ? '-held' : '')); if (rec.length < 300) requestAnimationFrame(f); }; f(); }); });
const at = await h.ev(() => { const e = [...document.querySelectorAll('.twm .twm-btn')].find((b) => b.textContent.trim().startsWith('Continue')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
ok('Continue is offered', !!at);
if (at) await h.page.mouse.click(at.x, at.y);
await h.page.waitForFunction(() => { const R = window.__tw.regionLoader.regions.get('north'); return !!(R && R.sys && R.shown) && !window.__tw.state.paused; }, null, { timeout: 180000 }).catch(() => {});
await h.adv(0.5);
const back = await h.ev(async () => {
  const tw = window.__tw, O = await import('/origin.js'), G = tw.state.g, sys = tw.regionLoader.regions.get('north').sys;
  return { state: tw.regionLoader.state, world: tw.regionLoader.current.id, origin: [O.ORIGIN.x, O.ORIGIN.z], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], b: [tw.boat.position.x, tw.boat.position.z], anchor: !!tw.boat.anchored,
    cairn: sys.cairns.thread.isRead('quarry'), cairns: sys.cairns.thread.count(), disc: !!(G.discs && G.discs.kenwyn), log: !!G.found['north-trawler/log'], floats: !!G.found['north-trawler/floats'],
    stall: G.regionTrade && G.regionTrade.north, suit: tw.cold.drysuit, cold: tw.cold.meter, tier: tw.yard.spec().tier, seen: window.__seen.slice() };
});
ok(`after Continue the world stays the one sea (${back.seen.length} frames: ${[...new Set(back.seen)].join(', ')})`, back.seen.length > 0 && back.seen.every((r) => /^(home|north)(-held)?$/.test(r)));
ok('the town save loads in the one sea, its origin where it was', back.world === 'home' && back.state === 'north' && back.origin[0] === AT.x && back.origin[1] === AT.z, JSON.stringify(back));
ok(`she stands by the stall where she saved (${back.mode}, ${Math.hypot(back.p[0] - town.p[0], back.p[1] - town.p[1]).toFixed(2)} m off)`, back.mode === 'walk' && Math.hypot(back.p[0] - town.p[0], back.p[1] - town.p[1]) < 0.5);
ok('the fjord boat lies at the anchorage, at anchor, and is still the boat she sails', Math.hypot(back.b[0] - town.b[0], back.b[1] - town.b[1]) < 1 && back.anchor && back.tier === fjTier);
ok(`the cairn read (${back.cairns.join(' of ')}), the Kenwyn's log and floats, the disc and the stall's record came back`, back.cairn && back.cairns[0] === 1 && back.log && back.floats && back.disc && JSON.stringify(back.stall) === JSON.stringify(stall), JSON.stringify(back.stall));
ok(`the drysuit is on and the cold meter is as saved, draining ashore (${town.cold.toFixed(3)} saved, ${back.cold.toFixed(3)} now)`, back.suit && back.cold > 0 && back.cold <= town.cold && town.cold - back.cold < 0.05);

// ---- the Kenwyn, the helm and the ice: loaded in turn ----
for (const [k, R, want] of [['diving on the Kenwyn', kenwyn, 'diving over her where and as deep as she saved (Phase 14)'], ['under way in the fjord', under, 'the helm'], ['in the pack ice', ice, 'the helm, still among the floes after 3 s']]) {
  const L = await h.ev(async ([key, text, wait, T]) => {
    const tw = window.__tw, O = await import('/origin.js'); localStorage.setItem(key, text);
    const hit0 = tw.damage && tw.damage.lastHit;
    const loaded = tw.state.load(); if (loaded) tw.menu.onContinue(); tw.advance(0.3);
    const b0 = [tw.boat.position.x, tw.boat.position.z];
    if (wait) tw.advance(wait);
    return { loaded, state: tw.regionLoader.state, origin: [O.ORIGIN.x, O.ORIGIN.z], mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], y: tw.player.position.y, b: b0, b1: [tw.boat.position.x, tw.boat.position.z], heading: tw.boat.heading, anchor: !!tw.boat.anchored, reef: tw.boat.reef, tier: tw.yard.spec().tier,
      hit: !!(tw.damage && tw.damage.lastHit && tw.damage.lastHit !== hit0), drag: tw.regionLoader.regions.get('north').sys.ice.pack.drag, v: tw.boat.speed, wind: tw.ocean.windAt ? tw.ocean.windAt(0).speed : null,
      // how far her three circles (damage.js: bow, middle, stern, half her beam each) stand off the solid floes now (Infinity: none near)
      clear: (() => { const I = tw.regionLoader.regions.get('north').sys.ice, b = tw.boat.position, fx = Math.sin(tw.boat.heading), fz = Math.cos(tw.boat.heading); let w = 1e9;
        for (const off of [T.bow * 0.85, T.mid, -T.stern * 0.7]) for (const o of I.pack.obstacles(b, 40)) w = Math.min(w, Math.hypot(b.x + fx * off - o.x, b.z + fz * off - o.z) - o.r - T.beam / 2); return w; })() };
  }, [KEY, R.text, k === 'in the pack ice' ? 3 : 0, TIER]);
  const off = Math.hypot(L.b[0] - R.b[0], L.b[1] - R.b[1]), off1 = Math.hypot(L.b1[0] - R.b[0], L.b1[1] - R.b[1]);
  const base = L.loaded && L.state === 'north' && L.origin[0] === AT.x && L.origin[1] === AT.z && off < 1 && L.anchor === R.anchor && L.reef === R.reef && L.tier === fjTier && (R.mode === 'dive' ? L.mode === 'dive' && Math.hypot(L.p[0] - R.p[0], L.p[1] - R.p[1]) < 0.5 && Math.abs(L.y - R.y) < 0.5 : L.mode === 'helm');
  // (in the 3 s her sail moves her on a little, slowed by the ice: no floe put her out of its way, she touches none and took no hit)
  if (k === 'in the pack ice') ok(`${k}: loads by Longfjord, the fjord boat where she was (${off.toFixed(2)} m), in the ice (drag ${(+L.drag).toFixed(2)}); after 3 s of play ${off1.toFixed(2)} m on at ${L.v.toFixed(2)} m/s, ${L.clear.toFixed(1)} m clear of every solid floe, no hit, at ${want}`, base && off1 < 4 && L.clear > 0.5 && L.drag > 0.5 && !L.hit, JSON.stringify(L));
  else ok(`${k}: loads by Longfjord, the fjord boat where she was (${off.toFixed(2)} m), anchor ${L.anchor ? 'down' : 'up'}, reef ${L.reef}, at ${want}`, base, JSON.stringify(L));
}

// ---- a save on foot on a pier or quay over water resumes on foot, not at the helm (index.html canStandAt) ----
// The outer half of Ravenhithe's quay (ground 0 to -8 m under it) and the outer end of the home pier: the ground there is below -0.75 m,
// but a walk surface stands over it, so she loads standing where she saved (within 0.2 m).
const QY = TOWN.quay, qd = { x: Math.sin(QY.heading), z: Math.cos(QY.heading) };
const reload = (text) => h.ev(async ([key, text]) => {
  const tw = window.__tw, O = await import('/origin.js'); localStorage.setItem(key, text);
  const loaded = tw.state.load(); if (loaded) tw.menu.onContinue(); tw.advance(0.3);
  return { loaded, state: tw.regionLoader.state, mode: tw.player.mode, p: [tw.player.position.x, tw.player.position.z], y: tw.player.position.y, origin: [O.ORIGIN.x, O.ORIGIN.z] };
}, [KEY, text]);
for (const [name, f] of [['the outer half of the quay', 0.75], ['the quay\'s head', 0.95]]) {
  const q = { x: QY.x + qd.x * QY.len * f, z: QY.z + qd.z * QY.len * f };
  const S = await save((tw, a) => { window.__twTeleport(a.x, a.z, 'walk', null, 0.4, 0.1); tw.boat.position.set(a.bx, 0, a.bz); tw.boat.speed = 0; tw.boat.restoreRig({ reef: 0, anchor: 1 });
    for (let i = 0; i < 900 && !(tw.world.walkHeight(a.x, a.z) > 0); i++) tw.advance(0.05);   // (up the fjord a moment ago: the quay is built as she comes back to it)
    window.__twTeleport(a.x, a.z, 'walk', null, 0.4, 0.1); return { g: tw.world.groundAt(a.x, a.z), wh: tw.world.walkHeight(a.x, a.z) }; }, { x: q.x, z: q.z, bx: H.x, bz: H.z });
  ok(`${name}: a save on foot over water (ground ${S.g.toFixed(2)} m, quay top ${S.wh.toFixed(2)} m, saved ${S.mode})`, S.g < -0.75 && S.wh > 0 && S.mode === 'walk' && Math.hypot(S.p[0] - q.x, S.p[1] - q.z) < 0.5);
  const R = await reload(S.text), off = Math.hypot(R.p[0] - S.p[0], R.p[1] - S.p[1]);
  ok(`${name}: loads on foot where she saved (${R.mode}, ${off.toFixed(2)} m off, at ${R.y.toFixed(2)} m)`, R.loaded && R.state === 'north' && R.mode === 'walk' && off < 0.2 && Math.abs(R.y - S.wh) < 0.3, JSON.stringify(R));
}
// ---- aboard in the fjord: on her deck, and below in her cabin (the barque, at anchor on the Sill) ----
{
  const spot = F.at(220, 0);   // (on the Sill, 25 m deep: an anchor holds there)
  const aboard = await h.ev(async (at) => {
    const tw = window.__tw, Y = await import('/shipyard.js'), { RIG } = await import('/ship.js'), tier = Y.tierOf('barque');
    const R = JSON.parse(JSON.stringify(tw.yard.record)); R.owned = [...new Set([...(R.owned || [0]), tier])]; R.tier = tier; tw.state.g.yard = R; tw.advance(0.1);
    tw.player.setMode('helm'); tw.boat.position.set(at.x, 0, at.z); tw.boat.heading = 0.8; tw.boat.speed = 0; tw.boat.restoreRig({ reef: 0, anchor: 1 }); tw.advance(1);
    const D = RIG[tier].deck; tw.crew.standAt(1.6, D.zmin + 1.3); tw.advance(0.2);
    tw.player.setMode('crew', { x: tw.player.position.x, y: tw.player.position.y, z: tw.player.position.z, facing: tw.boat.heading + 1.2 }); tw.advance(0.1);
    tw.state.save({ now: true }); const c = tw.crew.local, out = { tier, shown: tw.yard.spec().tier, mode: tw.player.mode, deck: [c.x, c.z], b: [tw.boat.position.x, tw.boat.position.z], deckText: localStorage.getItem(tw.state.saveKey) };
    tw.player.setMode('helm'); tw.advance(0.1); const G = RIG[tier]; tw.crew.standAt(0, G.houses[G.cabin || 0].z0 - 0.4); tw.advance(0.1);
    const C = tw.cabins; out.went = C.goBelow(); for (let i = 0; i < 80 && (C.busy || !C.below); i++) tw.advance(0.1);
    tw.advance(0.3); out.below = C.below; out.cab = [C.local.x, C.local.z]; tw.state.save({ now: true }); out.belowText = localStorage.getItem(tw.state.saveKey); return out;
  }, { x: spot.x, z: spot.z });
  ok(`saves on her deck (${aboard.mode}) and below (${aboard.below ? 'below' : 'not below'}) at anchor in the fjord`, aboard.shown === aboard.tier && aboard.mode === 'crew' && aboard.went && aboard.below);
  for (const [name, text, low] of [['on her deck', aboard.deckText, false], ['below in her cabin', aboard.belowText, true]]) {
    const L = await h.ev(async ([key, text]) => {   // (put ashore at home first, so nothing is still standing where it was)
      const tw = window.__tw; if (tw.cabins.below) { tw.player.setMode('helm'); tw.advance(0.2); } window.__twTeleport(0, 0, 'walk', null, 0, 0.1); tw.advance(0.2); localStorage.setItem(key, text);
      const loaded = tw.state.load(); if (loaded) tw.menu.onContinue(); const b0 = [tw.boat.position.x, tw.boat.position.z], an = tw.ocean.anchorPoint || tw.boat.anchorPoint; tw.advance(0.4); const c = tw.crew.local, k = tw.cabins.local;
      return { loaded, mode: tw.player.mode, below: tw.cabins.below, deck: [c.x, c.z], cab: [k.x, k.z], b: b0, b1: [tw.boat.position.x, tw.boat.position.z], v: tw.boat.speed, rode: an ? { x: an.x, z: an.z, depth: an.depth, scope: an.scope } : null, tier: tw.yard.spec().tier };
    }, [KEY, text]);
    const was = low ? aboard.cab : aboard.deck, now = low ? L.cab : L.deck, off = Math.hypot(now[0] - was[0], now[1] - was[1]), sb = JSON.parse(text).world.boat, bo = Math.hypot(L.b[0] - sb.x, L.b[1] - sb.z);
    ok(`${name}: loads at the same spot aboard (${L.below ? 'below' : L.mode}, ${off.toFixed(3)} m off; the ship ${bo.toFixed(2)} m)`, L.loaded && L.mode === 'crew' && L.below === low && off < 0.05 && bo < 1.5 && L.tier === aboard.tier, JSON.stringify(L));
  }
  await h.ev(() => { const tw = window.__tw; if (tw.cabins.below) tw.player.setMode('helm'); tw.advance(0.2); });
}
{ // a home save on the home pier: the same save with the region and origin at home
  const w0 = JSON.parse(town.text);
  const dd = await h.ev(async () => { const tw = window.__tw; await tw.regionLoader.enter('home', 0, 0); let best = null; for (const sg of tw.world.dockDeck.segments) for (let x = sg.x0 + 0.1; x < sg.x1; x += 0.25) for (let z = sg.z0 + 0.1; z < sg.z1; z += 0.25) { const g = tw.world.groundAt(x, z); if (!best || g < best.g) best = { x, z, g, wh: tw.world.walkHeight(x, z) }; } return best; });   // (the deepest water under the pier's deck)
  w0.world = { ...w0.world, region: 'home', origin: { ix: 0, iz: 0 }, player: { mode: 'walk', x: dd.x, z: dd.z }, boat: { x: dd.x + 12, z: dd.z, heading: 1, anchor: 1, reef: 0 } };
  const R = await reload(JSON.stringify(w0));
  ok(`the home pier's outer end: a save on foot over water (ground ${dd.g.toFixed(2)} m, deck ${dd.wh.toFixed(2)} m) loads on foot where she saved (${R.mode}, ${Math.hypot(R.p[0] - dd.x, R.p[1] - dd.z).toFixed(2)} m off)`, dd.g < -0.75 && dd.wh > 0 && R.loaded && R.state === 'home' && R.mode === 'walk' && Math.hypot(R.p[0] - dd.x, R.p[1] - dd.z) < 0.2, JSON.stringify(R));
}

ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
