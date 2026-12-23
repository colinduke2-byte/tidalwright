// The region gate in the far coral chain (Phase 12 task 3.6; regiongate.js, regions/modules.js). One headless browser, about three
// minutes on software GL, run alone:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-gate.mjs
// tests/region/gate.mjs proves the gate with a dummy region; this proves it in the real chain, with everything on main loaded. The
// page starts at ?region=coral (the loader arrives, the region's systems install), and the player is put at each of the chain's
// places in turn: Brightwater's green and stall, the jetty, the lagoon, Manta Rock, the Blue Edge, the steamer, and at the home
// sea's own coordinates (where the home interactables, wrecks and discs are; the origin has moved, so those are coral water now).
// Nothing of the home sea may answer there:
//   1. no home-bound module (regions/modules.js) runs a gated method in the chain (regiongate gateStats);
//   2. home interactables: every interactable that answers here is tagged with the chain's region (or '*'); the home ones answer
//      nowhere, not at their own coordinates, not anywhere on the walk, and no prompt seen is a home interactable's label;
//   3. home animals: every animal awake in sealife.js, every bite on the reef and in the open, and every reef-life site is the
//      chain's (life.species, the package zones), and fishing.js reads the chain's zones, not the Key reef's outline;
//   4. home prices: no home market is "here" (cooking.hereMarket), and E at the stall keeper opens the Brightwater stall, not a
//      home counter;
//   5. home photos: the camera's places are the chain's only, and what it sees at each place is the chain's or open sea;
//   6. home wrecks and discs: only the chain's wreck streams in (and it does at the steamer), and only the chain's discs are put
//      down (and the village one is, by the houses); the map lists only the chain's places.
// No console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const LY = await import('../../regions/coral/layout.js');
const { WRECKS: HOME_WRECKS } = await import('../../regions/home/wrecks.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height), S = LY.SITES;
const je = plan.jetty.end;
// the places the player is put, region-local metres: mode, depth below the surface for a diver (null: on the surface or ashore)
const PLACES = [
  ['the green', 'walk', plan.centre.x, plan.centre.z, null],
  ['the stall', 'walk', plan.stall.x, plan.stall.z, null],
  ['the shed door', 'walk', plan.shed.door.x, plan.shed.door.z, null],
  ['the jetty end', 'walk', je.x, je.z, null],
  ['mid-lagoon', 'swim', S.lagoon.x + 300, S.lagoon.z - 200, null],
  ['Manta Rock', 'dive', S.mantaRock.x, S.mantaRock.z, -6],
  ['the Blue Edge', 'dive', S.wall.x, S.wall.z, -20],
  ['the steamer', 'dive', S.wreck.x, S.wreck.z + 12, -24],
  ['the deep blue', 'swim', S.blue.x, S.blue.z, null],
];
const HW = HOME_WRECKS.map((w) => ({ id: w.id, x: w.x, z: w.z }));

const h = await open('index.html', `region=coral&hour=10&mute=1&x=${(je.x + 9).toFixed(1)}&z=${je.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; });
await h.adv(1);

const R = await h.ev(async ([PLACES, HW]) => {
  const tw = window.__tw, G = await import('/regiongate.js'), Rg = await import('/region.js'), SL = await import('/sealife.js'), D = await import('/discs.js');
  const S = tw.state, W = tw.world, out = { region: Rg.REGION.id, atHome: G.atHome() };
  const ranOf = () => Object.fromEntries(Object.entries(G.gateStats().modules).map(([f, s]) => [f, s.ran]));
  const ran0 = ranOf(), lay0 = G.gateStats().layersSteppedAside;
  const pkg = tw.regionLoader.regions.get('coral').pkg;
  const mine = (i) => i && (i.region === 'coral' || i.region === G.EVERYWHERE);
  // ---- 2. the interactables, and the home ones' labels
  const homeIts = S.interactables.filter((i) => !mine(i));
  out.homeIts = homeIts.length; out.coralIts = S.interactables.filter(mine).map((i) => i.id);
  out.answering = S.interactables.filter((i) => G.here(i) && !mine(i)).map((i) => `${i.id} (${i.region || 'home'})`);
  out.atHomeSpots = homeIts.map((i) => { const n = S.nearestInteractable(i.x, i.z); return n && !mine(n) ? `${i.id} -> ${n.id}` : null; }).filter(Boolean);
  const homeLabels = new Set(homeIts.map((i) => i.label).filter(Boolean));
  const coralSet = new Set(SL.regionSpecies().map((sp) => sp.id));
  const prompts = new Set(), uses = new Set(), awake = new Set(), notListed = new Set(), markets = new Set(), looks = [];
  const siteMap = new Map(), regionLife = new Set();   // every reef-life site live at any of the places; the region's own life groups
  const wantPlaces = new Set(tw.photo.places.map((q) => q.id));
  const step = (n, dt = 0.1) => { for (let k = 0; k < n; k++) tw.advance(dt); };
  const at = (mode, x, z, depth) => {
    window.__twTeleport(x, z, mode, depth, 0, 0.12); step(6);
    if (tw.player.prompt) prompts.add(tw.player.prompt);
    const u = tw.player.near && tw.player.near.use; if (u) uses.add(`${u.id}:${u.region || 'home'}`);
    for (const id of tw.life.awakeSpecies) { awake.add(id); if (!coralSet.has(id)) notListed.add(id); }
    markets.add(tw.cooking.hereMarket());
  };
  // ---- the walk round the chain's places, with a look through the camera at each
  tw.wildlife.data().cam = 1;
  for (const [name, mode, x, z, depth] of PLACES) {
    at(mode, x, z, depth);
    for (const q of tw.reefSites.sites()) siteMap.set(q.id, q);
    tw.scene.traverse((o) => { if (/^reeflife-region-/.test(o.name) && o.children.length) regionLife.add(o.name); });
    const l = tw.photo.sceneLook(); looks.push(`${name}: ${l.place || '-'} (${l.name})`);
    if (l.place && !wantPlaces.has(l.place)) looks.push(`  NOT THE CHAIN'S: ${l.place}`);
  }
  // a sweep over Brightwater's motu on foot, 6 m apart (every prompt and interactable there)
  const V = tw.regionLoader.regions.get('coral').sys.parts.village, pl = V && V.plan;
  if (pl) {
    const xs = [pl.stall.x, pl.shed.door.x, pl.centre.x, pl.meeting.x, pl.jetty.end.x], zs = [pl.stall.z, pl.shed.door.z, pl.centre.z, pl.meeting.z, pl.jetty.end.z];
    const x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, z0 = Math.min(...zs) - 30, z1 = Math.max(...zs) + 30;
    out.sweep = 0;
    for (let x = x0; x <= x1; x += 6) for (let z = z0; z <= z1; z += 6) {
      if (W.walkHeight(x, z) < 0.3) continue;
      window.__twTeleport(x, z, 'walk', null, 0, 0.12); tw.advance(0.05); out.sweep++;
      if (tw.player.prompt) prompts.add(tw.player.prompt);
      const u = tw.player.near && tw.player.near.use; if (u) uses.add(`${u.id}:${u.region || 'home'}`);
    }
  }
  // the home sea's own coordinates (now water of the chain): each home interactable's spot and each home wreck
  // (only those inside the chain's ring: past it the loader leaves the chain for the open sea)
  const { ringOf } = await import('/regions/loader.js'), inRing = (p) => Math.hypot(p.x, p.z) < ringOf(pkg) - 1500;
  const near = homeIts.filter(inRing), sample = near.filter((_, k) => k % Math.max(1, Math.floor(near.length / 16)) === 0);
  out.homeSpots = sample.length;
  for (const i of sample) at(W.groundAt(i.x, i.z) > 0.3 ? 'walk' : 'swim', i.x, i.z, null);
  for (const w of HW.filter(inRing)) { at('dive', w.x, w.z, -10); step(10, 0.2); }
  out.prompts = [...prompts]; out.uses = [...uses];
  out.homePrompts = out.prompts.filter((p) => homeLabels.has(p));
  out.homeUses = out.uses.filter((u) => /:home$/.test(u));
  // ---- 3. animals
  out.awake = [...awake]; out.notListed = [...notListed];
  const F = tw.fishing && tw.fishing.debug, bites = new Set();
  if (F && F.biteTable) for (const k of ['reef', 'wall', 'lagoon', 'open', 'sand']) for (const l of ['worm', 'jig', 'plug', 'shrimp', 'fly']) for (const w of [4, 30, 200]) {
    try { for (const id of F.biteTable(k, l, w, { alsoOpen: k === 'reef', trolling: k === 'open', speed: k === 'open' ? 3 : 0, hour: 10 }).ids) bites.add(id); } catch (e) { /* a kind or lure this table does not know */ }
  }
  // fishing.js reads the chain's zones, not the Key reef's outline (world.reef is the home sea's)
  const Rz = await import('/region.js');
  out.zoneOdd = F ? [['the lagoon', 'lagoon'], ['Manta Rock', 'mantaRock'], ['the steamer', 'wreck'], ['the Blue Edge', 'wall']].map(([n, k]) => { const q = pkg.sites[k]; const a = F.zoneAt(q.x, q.z), b = Rz.zoneAt(q.x, q.z).kind; return a === b ? null : `${n}: ${a} for ${b}`; }).filter(Boolean) : ['no fishing'];
  out.bites = bites.size; out.badBites = [...bites].filter((id) => !coralSet.has(id));
  const zones = pkg.atlas.zones;
  const inChain = (s) => zones.some((Z) => Math.hypot(s.x - Z.x, s.z - Z.z) < (Z.r || 0) + 50) || pkg.atlas.islands.some((I) => Math.hypot(s.x - I.x, s.z - I.z) < (I.rim || I.r) * 1.6 + 200);
  const sites = [...siteMap.values()];
  out.reefSites = sites.length; out.foreignSites = sites.filter((s) => !inChain(s)).map((s) => s.id);
  out.regionLife = [...regionLife];
  out.station = out.regionLife.length > 0;
  // ---- 4. prices
  out.markets = [...markets];
  { const vil = V, K = vil && vil.person('akesin'); let opened = null;
    if (K) { window.__twTeleport(K.x + 1, K.z, 'walk', null, 0, 0.12); step(3); const n = S.nearestInteractable(tw.player.position.x, tw.player.position.z);
      if (n) { n.use(); opened = { id: n.id, region: n.region, trade: tw.trade.isOpen, stall: tw.trade.stall, market: tw.market.isOpen, title: document.querySelector('.twt-panel .twm-head b')?.textContent || '' }; tw.trade.close(); } }
    out.stall = opened; }
  // ---- 5. photos
  out.places = [...wantPlaces]; out.looks = looks;
  // ---- 6. wrecks, discs, the map
  out.sections = tw.wrecks.sections.map((s) => `${s.id}:${s.region ? 'region' : 'home'}:${s.state}`);
  out.homeLive = tw.wrecks.sections.filter((s) => !s.region && s.state === 'live').map((s) => s.id);
  // the steamer: dive beside her until her section is live (it builds a few ms a frame)
  { const sw = pkg.atlas.wrecks.find((q) => /^coral-/.test(q.id)); window.__twTeleport(sw.x + 6, sw.z + 6, 'dive', -24, 0, 0.12);
    for (let k = 0; k < 120 && !tw.wrecks.sections.some((s) => s.region && s.state === 'live'); k++) tw.advance(0.25);
    out.coralLive = tw.wrecks.sections.filter((s) => s.region && s.state === 'live').map((s) => s.id);
    out.homeLive2 = tw.wrecks.sections.filter((s) => !s.region && s.state === 'live').map((s) => s.id); }
  const homeShown = new Set();
  const coralDiscs = new Set((D.REGION_DISCS.coral || []).map((d) => d.id));
  // the home discs that lie on the seabed near a named home island: dive to that spot in the chain (its water now) and let the page
  // run its own frames there; none may be put down (an invisible disc would still answer E)
  { const { ISLANDS } = await import('/atlas.js'); out.homeSeabed = [];
    for (const d of D.DISCS.filter((q) => q.site && q.site.kind === 'seabed')) {
      const I = ISLANDS.find((q) => q.id === d.site.island); if (!I) continue;
      const x = I.x + Math.sin(d.site.bearing) * d.site.dist, z = I.z + Math.cos(d.site.bearing) * d.site.dist; if (!inRing({ x, z })) continue;
      window.__twTeleport(x, z, 'dive', Math.max(W.groundAt(x, z) + 3, -12), 0, 0.12); step(3);
      await new Promise((r) => setTimeout(r, 1500));
      const rec = tw.discs.sites().find((q) => q.id === d.id);
      out.homeSeabed.push(`${d.id}:${rec && rec.shown ? 'put down' : 'none'}${tw.player.prompt ? ' (' + tw.player.prompt + ')' : ''}`);
      if (rec && rec.shown) homeShown.add(d.id);
    } }
  const vd = (D.REGION_DISCS.coral || []).find((d) => d.id === 'brightwater');   // stand by the village disc, on the sand by the houses
  if (vd) { window.__twTeleport(vd.site.x + 3, vd.site.z, 'walk', null, 0, 0.12); step(3); }
  await new Promise((r) => setTimeout(r, 2500));   // discs.js places in frame() (the page's own frames), not in advance()
  const ds = tw.discs ? tw.discs.sites() : [];
  out.discsShown = ds.filter((d) => d.shown).map((d) => d.id);
  out.homeDiscsShown = [...new Set([...homeShown, ...out.discsShown.filter((id) => !coralDiscs.has(id))])];
  for (let i = 0; i < 4; i++) { tw.advance(0.2); tw.map.update(1.6); }
  const names = new Set([...pkg.atlas.islands.map((I) => I.name), ...pkg.atlas.zones.map((Z) => Z.name), ...pkg.atlas.wrecks.map((w) => w.name), ...Object.values(pkg.sites || {}).map((s) => s.name)]);
  out.mapPlaces = tw.map.features.places.map((p) => p.name || p.id || '?');
  out.homeMap = tw.map.features.places.filter((p) => p.region !== 'coral' && !names.has(p.name)).map((p) => p.name || p.id);
  // ---- 1. the gated modules
  const ran1 = ranOf();
  out.ranAway = Object.entries(ran1).filter(([f, n]) => n !== (ran0[f] || 0)).map(([f, n]) => `${f} +${n - (ran0[f] || 0)}`);
  out.gated = Object.keys(ran1).length; out.layers = G.gateStats().layersSteppedAside - lay0;
  out.regionEnd = Rg.REGION.id;
  return out;
}, [PLACES, HW]);

console.log(`places: ${R.looks.join(' | ')}`);
console.log(`prompts seen: ${R.prompts.join(' | ') || 'none'}`);
console.log(`interactables used: ${R.uses.join(' ')}`);
console.log(`awake species: ${R.awake.join(' ')}`);
console.log(`wreck sections: ${R.sections.join(' ')}; home seabed discs at their places: ${R.homeSeabed.join(' ') || 'none in the ring'}; discs put down: ${R.discsShown.join(' ') || 'none'}; map places: ${R.mapPlaces.join(', ')}`);
ok('the page is in the far coral chain throughout, and the gate says away from home', R.region === 'coral' && R.regionEnd === 'coral' && R.atHome === false, `${R.region} ${R.regionEnd} ${R.atHome}`);
ok(`1. no home-bound module ran a gated method in the chain (${R.gated} gated modules; home E layers stepped aside ${R.layers} times)`, R.ranAway.length === 0, R.ranAway.join(', '));
ok(`2. every interactable that answers here is the chain's (${R.coralIts.length} of the chain's, ${R.homeIts} of the home sea's)`, R.answering.length === 0 && R.coralIts.length > 0, R.answering.slice(0, 8).join(', '));
ok('2. no home interactable answers at its own coordinates', R.atHomeSpots.length === 0, R.atHomeSpots.slice(0, 8).join(', '));
ok(`2. no home interactable and no home label answered on the walk (${R.sweep} spots on Brightwater's motu, ${R.homeSpots} home spots, ${R.uses.length} interactables met)`, R.homeUses.length === 0 && R.homePrompts.length === 0 && R.sweep > 20, `${R.homeUses.join(' ')} ${R.homePrompts.join(' | ')}`);
ok(`3. every animal awake is on the chain's list (${R.awake.length} species)`, R.notListed.length === 0 && R.awake.length > 0, R.notListed.join(', '));
ok('3. fishing reads the chain\'s zones at the lagoon, Manta Rock, the steamer and the Blue Edge (not the Key reef\'s outline)', R.zoneOdd.length === 0, R.zoneOdd.join(', '));
ok(`3. every bite on the reef, the wall, the lagoon and in the open is the chain's (${R.bites} species)`, R.badBites.length === 0 && R.bites > 0, R.badBites.join(', '));
ok(`3. every reef-life site is in the chain (${R.reefSites}), and the chain's own life is out (${R.regionLife.join(' ')})`, R.foreignSites.length === 0 && R.station, `${R.foreignSites.join(', ')}`);
ok(`4. no home market is here anywhere on the walk (${R.markets.join(', ')})`, R.markets.every((m) => m === 'sea'), R.markets.join(', '));
ok('4. E at the stall keeper opens the Brightwater stall, not a home counter', R.stall && R.stall.region === 'coral' && R.stall.trade && R.stall.stall === 'coral' && !R.stall.market && R.stall.title === 'The Brightwater stall', JSON.stringify(R.stall));
ok(`5. the camera's places are the chain's only (${R.places.length})`, R.places.length > 0 && R.places.every((id) => id.startsWith('coral.')), R.places.join(' '));
ok('5. what the camera sees at each place is the chain\'s or the open sea', !R.looks.some((l) => /NOT THE CHAIN'S/.test(l)), R.looks.filter((l) => /NOT/.test(l)).join(' '));
ok('6. no home wreck streamed in, at the chain\'s places or at the home wrecks\' coordinates', R.homeLive.length === 0 && R.homeLive2.length === 0, `${R.homeLive.join(' ')} ${R.homeLive2.join(' ')}`);
ok(`6. the chain's steamer streamed in when you dived to her (${R.coralLive.join(' ') || 'none'})`, R.coralLive.length > 0);
ok(`6. no home disc is put down in the chain, not even at its own place (${R.homeSeabed.length} seabed ones tried), and the village disc is`, R.homeDiscsShown.length === 0 && R.discsShown.includes('brightwater'), `home: ${R.homeDiscsShown.join(' ')}; shown: ${R.discsShown.join(' ')}`);
ok(`6. the map lists only the chain's places (${R.mapPlaces.length} listed)`, R.homeMap.length === 0, R.homeMap.join(', '));
// Phase 13 leak fix: no home species in the far coral chain from the other spawn paths (critters.js, schools.js, the shark census): a diver at
// each place, then 2 m from every follower that is out, sees only species (life.species and life.critters) on the chain's list (species/index.js speciesSet of the
// package's life.species); no line about an animal it does not list; a bait ball forced here forms only if the bait fish is listed.
{ const L = await h.ev(async ([places, rid]) => {
    const tw = window.__tw, D = await import('/species/index.js'), CR = await import('/critters.js'), SH = await import('/sharks.js'), SL = await import('/sealife.js');
    const pkg = tw.regionLoader.regions.get(rid).pkg, list = D.speciesSet(pkg.life.species);
    for (const name of pkg.life.critters || []) { for (const id of D.speciesSet([name])) list.add(id); if (CR.CRITTER_SPECIES.some((e) => e.id === name)) list.add(name); }   // and its life.critters
    const bait = ['sardine', 'anchovy', 'scad'].find((id) => SL.SPECIES.some((s) => s.id === id));   // schools.js's bait fish
    const sights = new Set(), says = new Set(), shown = new Set(), schools = new Set(), sharks = new Set(), cen = {};
    const offS = tw.state.on('sighting', (id) => sights.add(id));
    const say0 = tw.player.say; tw.player.say = function (t, ...a) { says.add(t); return say0.call(this, t, ...a); };
    const look = () => {
      const S = tw.critters.systems, p = tw.player.position;
      for (const [sys, id] of [[S.hermits, 'hermitcrab'], [S.octopus, 'dayoctopus'], [S.seahorses, 'seahorse'], [S.rays, 'stingray']]) if (sys.slots.some((o) => o.on)) shown.add(id);
      for (const o of S.morays.slots) if (o.on) shown.add(o.kind.id);
      if (S.cleaners.slots.some((o) => o.on)) { shown.add('cleanershrimp'); shown.add('cleanerwrasse'); }
      for (const o of S.followers.slots) if (o.on) shown.add(o.kind === 'grouper' ? 'nassaugrouper' : 'batfish');
      for (const g of S.generic.near) shown.add(g.sp.id);
      for (const s of tw.schools.schoolsNear(p.x, p.y, p.z, 300)) if (s.species) schools.add(s.species);
      SH.census(p.x, p.z, 0, (x, z) => tw.world.groundAt(x, z), cen);
      for (const k of ['greyreef', 'tiger', 'hammerhead', 'greatwhite', 'greyreefshark']) if (cen[k] > 0) sharks.add(SH.KINDS[k].sid);
    };
    for (const [, mode, x, z, depth] of places) {
      if (mode !== 'dive' && mode !== 'swim') continue;
      window.__twTeleport(x, z, 'dive', depth ?? -4, 0, 0.12);
      for (let k = 0; k < 30; k++) { tw.advance(0.1); if (k === 9 || k === 19 || k === 29) look(); }
      for (const o of tw.critters.systems.followers.slots.filter((q) => q.on && !q.friend)) {
        window.__twTeleport(o.x + 2, o.z, 'dive', o.y, 0, 0.12); for (let k = 0; k < 30; k++) tw.advance(0.1); look();
      }
    }
    const p = places.find((q) => q[1] === 'dive');
    tw.schools.force({ x: p[2], z: p[3], age: 60, preds: { tuna: 4, dolphin: 3, sailfish: 2 } });
    window.__twTeleport(p[2] + 6, p[3], 'dive', -6, 0, 0.12); for (let k = 0; k < 30; k++) tw.advance(0.1); look();
    const forced = tw.schools.status().live.length;
    tw.schools.force(null); if (typeof offS === 'function') offS(); tw.player.say = say0;
    const away = CR.KINDS.filter((k) => !CR.KIND_SPECIES[k].every((id) => list.has(id)));
    const LINES = { grouper: /grouper/, batfish: /batfish/, octopus: /octopus/, seahorse: /seahorse/, moray: /moray/, ray: /A ray /, cleaner: /cleaner shrimp|cleaning station/, hermit: /hermit crab/ };
    const bad = (s) => [...s].filter((id) => !list.has(id));
    return { shown: [...shown], sights: [...sights], schools: [...schools], sharks: [...sharks], badShown: bad(shown), badSights: bad(sights), badSchools: bad(schools),
      badSharks: bad(sharks), lines: [...says].filter((t) => away.some((k) => LINES[k].test(t))), away, forced, bait, baitListed: list.has(bait) };
  }, [PLACES, 'coral']);
  console.log(`leak check: critters ${L.shown.join(' ') || 'none'}; sightings ${L.sights.join(' ') || 'none'}; schools ${L.schools.join(' ') || 'none'}; sharks ${L.sharks.join(' ') || 'none'}; kinds away ${L.away.join(' ') || 'none'}`);
  ok(`leak: every critter, school and shark seen is on the chain's list (${L.shown.length + L.schools.length + L.sharks.length} species)`, L.badShown.length + L.badSchools.length + L.badSharks.length === 0, [...L.badShown, ...L.badSchools, ...L.badSharks].join(' '));
  ok(`leak: every journal sighting is on the chain's list (${L.sights.length})`, L.badSights.length === 0, L.badSights.join(' '));
  ok('leak: no line about an animal not listed here (no curious grouper unless it is listed)', L.lines.length === 0, L.lines.join(' | '));
  ok(`leak: a bait ball forced here forms only if its fish (${L.bait}) is listed (${L.forced} formed)`, L.baitListed ? L.forced > 0 : L.forced === 0, `${L.forced}`); }
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
