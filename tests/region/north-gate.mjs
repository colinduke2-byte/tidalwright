// The region gate in the cold north (Phase 13; regiongate.js, regions/modules.js). Written by task 1.1 on the empty region and grown
// by every later task (docs/PHASE13.md sections 2 and 6): each task appends its places to PLACES in its own block, headed
// `// Phase 13 task N.M`, and its own checks after the ones here. One headless browser, a few minutes on software GL, run alone:
//   flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-gate.mjs
// The page starts at ?region=north (the loader arrives, the region's systems install). The player first finds Longfjord, so the
// map check below has an island to list, then is put at each place of PLACES in turn, then at the home sea's own coordinates (where
// the home interactables, wrecks and discs are; the origin has moved, so those are the north's water or land now). Nothing of the
// home sea may answer there:
//   1. no home-bound module (regions/modules.js) runs a gated method in the north (regiongate gateStats);
//   2. home interactables: every interactable that answers here is tagged with the north's region (or '*'); the home ones answer
//      nowhere, not at their own coordinates, not anywhere on the walk, and no prompt seen is a home interactable's label;
//   3. home animals: every animal awake in sealife.js, every bite and every reef-life site is the north's (sealife.js
//      regionSpecies(), which is the package's life.species once task 1.4 sets it; the package zones), and fishing.js reads the
//      north's zones;
//   4. home prices: no home market is "here" (cooking.hereMarket) anywhere on the walk;
//   5. home photos: the camera's places are the north's only, and what it sees at each place is the north's or open sea;
//   6. home wrecks and discs: no home wreck streams in, the trawler does when you dive to her, no home disc is put down; the map
//      has found Longfjord and lists only the north's islands and places.
// No console errors.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const { WRECKS: HOME_WRECKS } = await import('../../regions/home/wrecks.js');
const S = P.sites, FJ = LY.FJORD, SK = LY.SKERRIES;
const { createIceClock, createPack } = await import('../../ice.js');   // Phase 13 tasks 2.2 and 3.3
const { shoreAt } = await import('../../regions/north/story.js');   // Phase 13 task 2.6
const toward = (p, q, d) => { const k = d / Math.hypot(q.x - p.x, q.z - p.z); return { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }; };

// Phase 13 task 3.7: the rest of the north's places: Ravenhithe's green, a house front, the smokehouse door and the racks; each
// approach a voyage aims for; the water before the Ice Wall; ashore on a skerry, on Longfjord's snowfield and on the glacier.
const P37 = (() => { const T = P.town, H = T.houses[0], sm = T.smokehouse.door || T.smokehouse, rk = SK.islets.filter((q) => !q.stack).sort((a, b) => b.top - a.top)[0];
    return [
      ['Ravenhithe\'s green', 'walk', T.centre.x, T.centre.z, null],
      ['before a house', 'walk', H.x + Math.sin(H.heading) * (H.d / 2 + 2.5), H.z + Math.cos(H.heading) * (H.d / 2 + 2.5), null],
      ['the smokehouse door', 'walk', sm.x, sm.z, null],
      ['the fish racks', 'walk', T.racks[0].x + Math.cos(T.racks[0].heading) * 2, T.racks[0].z - Math.sin(T.racks[0].heading) * 2, null],
      ...P.approaches.map((a) => [`the approach ${a.name}`, 'swim', a.x, a.z, null]),
      ['before the Ice Wall', 'swim', ...Object.values(toward(S.iceWall, S.basin, 150)), null],
      [`ashore on a skerry (${rk.id})`, 'walk', rk.x, rk.z, null],
      ['on Longfjord\'s snowfield', 'walk', FJ.at(3000, 1800).x, FJ.at(3000, 1800).z, null],
      ['on the glacier', 'walk', FJ.at(7500, 0).x, FJ.at(7500, 0).z, null],
    ]; })();
// The places the player is put, region-local metres: [name, mode, x, z, depth below the surface for a diver (null: on the surface
// or ashore)]. Each task appends its own rows in its own block.
const PLACES = [
  // Phase 13 task 1.1: the package's sites
  ['Ravenhithe\'s shelf', 'walk', FJ.town.x, FJ.town.z, null],
  ['the anchorage', 'swim', S.harbour.x, S.harbour.z, null],
  ['the Sill', 'dive', S.sill.x, S.sill.z, -12],
  ['the trawler', 'dive', S.wreck.x + 10, S.wreck.z, -20],
  ['the fjord basin', 'swim', S.basin.x, S.basin.z, null],
  ['the pack ice', 'swim', S.packIce.x, S.packIce.z, null],
  ['under the Ice Wall', 'dive', S.iceWall.x, S.iceWall.z, -15],
  ['Kelp Sound', 'dive', S.kelpSound.x, S.kelpSound.z, -5],
  ['the Herring Grounds', 'swim', S.herring.x, S.herring.z, null],
  ['off Puffin Stack', 'swim', ...Object.values(toward(SK.stack, SK.sound, SK.stack.rad * 2.4)), null],
  // Phase 13 task 2.3: the big animals' places
  ['off a seal ledge', 'swim', P.life.haulouts.ledges[0].x + Math.sin(P.life.haulouts.ledges[0].heading) * 40, P.life.haulouts.ledges[0].z + Math.cos(P.life.haulouts.ledges[0].heading) * 40, null],
  ['under the Herring Grounds', 'dive', S.herring.x + 200, S.herring.z, -15],
  // Phase 13 task 2.4: Ravenhithe (the package's town: on the quay's head, by the hall fire, at the boat shed's door)
  ['Ravenhithe\'s quay', 'walk', P.town.quay.end.x - Math.sin(P.town.quay.heading) * 3, P.town.quay.end.z - Math.cos(P.town.quay.heading) * 3, null],
  ['by the hall fire', 'walk', P.town.hall.x + 2, P.town.hall.z, null],
  ['the boat shed', 'walk', P.town.shed.door.x, P.town.shed.door.z, null],
  // Phase 13 task 2.5: the fish quay stall's ground
  ['the fish quay stall', 'walk', P.town.stall.x, P.town.stall.z, null],
  // Phase 13 task 2.2: beside an iceberg out in the fjord and down by its keel (where one is at 10:00 on day 1, from the game clock)
  ...(() => { const C = createIceClock(P.ice, P.seabed), t = 10 * 50, k = C.alive(t).find((j) => { const w = C.at(j, t); return !w.grounded && w.s > 1500 && w.s < 5000; }), w = C.at(k, t), q = C.spec(k), d = q.a * w.m * 1.3 + 25;
    return [['beside an iceberg', 'swim', w.x + d, w.z, null], ['by an iceberg\'s keel', 'dive', w.x - d, w.z, -12]]; })(),
  // Phase 13 task 3.3: in the pack ice's lead, and down under the floes beside it
  ...(() => { const K = createPack(P.ice), s = 5800, a = FJ.at(s, K.leadU(s)), b = FJ.at(s, K.leadU(s) + K.leadW(s) / 2 + 25);
    return [['in the pack ice\'s lead', 'swim', a.x, a.z, null], ['under the pack ice', 'dive', b.x, b.z, -8]]; })(),
  // Phase 13 task 2.6: a swimmer at the water's edge below each cairn (in reach of it), and each disc's place (the hall's on foot)
  ...P.story.cairns.map((c) => [`below the ${c.title.replace(/^The /, '').toLowerCase()}`, 'swim', ...Object.values(shoreAt(c.s, c.side, -1)), null]),
  ['by the hall door', 'walk', P.discs[0].site.x, P.discs[0].site.z, null],
  ['beside the Kenwyn', 'dive', P.discs[1].site.x, P.discs[1].site.z, -24],
  ['in Kelp Sound\'s north clearing', 'dive', P.discs[2].site.x, P.discs[2].site.z, -9],
  // Phase 13 task 3.7: the rest of the north's places (P37 above; kept before task 2.1's row: Kelp Sound's forest must stay LAST,
  // its check reads PLACES.at(-1))
  ...P37,
  // Phase 13 task 2.1: among Kelp Sound's plants, beside its big clearing
  ['Kelp Sound\'s forest', 'dive', P.life.kelp.clearings[0].x + P.life.kelp.clearings[0].r + 7, P.life.kelp.clearings[0].z, -8.5],
];
const HW = HOME_WRECKS.map((w) => ({ id: w.id, x: w.x, z: w.z }));
const FIND = { x: S.harbour.x, z: S.harbour.z };   // where the player first finds Longfjord (within the map's 2.5 km sight of it)

const h = await open('index.html', `region=north&hour=10&mute=1&x=${S.harbour.x.toFixed(1)}&z=${S.harbour.z.toFixed(1)}`, { width: 640, height: 360 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 180000 }).catch(() => {});
await h.ev(() => { window.__tw.noRender = true; });
await h.adv(1);

const R = await h.ev(async ([PLACES, HW, FIND]) => {
  const tw = window.__tw, G = await import('/regiongate.js'), Rg = await import('/region.js'), SL = await import('/sealife.js'), D = await import('/discs.js');
  const S = tw.state, W = tw.world, out = { region: Rg.REGION.id, atHome: G.atHome() };
  const ranOf = () => Object.fromEntries(Object.entries(G.gateStats().modules).map(([f, s]) => [f, s.ran]));
  const ran0 = ranOf(), lay0 = G.gateStats().layersSteppedAside;
  const pkg = tw.regionLoader.regions.get('north').pkg;
  const mine = (i) => i && (i.region === 'north' || i.region === G.EVERYWHERE);
  const step = (n, dt = 0.1) => { for (let k = 0; k < n; k++) tw.advance(dt); };
  // ---- 6 (first): find Longfjord, so the map has an island to list
  window.__twTeleport(FIND.x, FIND.z, 'swim', null, 0, 0.12); step(10, 0.2); tw.map.scanNow(); step(2);
  out.found = tw.map.foundIslands.map((I) => I.id);
  // ---- 2. the interactables, and the home ones' labels
  const homeIts = S.interactables.filter((i) => !mine(i));
  out.homeIts = homeIts.length; out.northIts = S.interactables.filter(mine).map((i) => i.id);
  out.answering = S.interactables.filter((i) => G.here(i) && !mine(i)).map((i) => `${i.id} (${i.region || 'home'})`);
  out.atHomeSpots = homeIts.map((i) => { const n = S.nearestInteractable(i.x, i.z); return n && !mine(n) ? `${i.id} -> ${n.id}` : null; }).filter(Boolean);
  const homeLabels = new Set(homeIts.map((i) => i.label).filter(Boolean));
  const listed = new Set(SL.regionSpecies().map((sp) => sp.id));
  const prompts = new Set(), uses = new Set(), awake = new Set(), notListed = new Set(), markets = new Set(), looks = [], modes = [];
  const siteMap = new Map();
  const wantPlaces = new Set(tw.photo.places.map((q) => q.id));
  const at = (mode, x, z, depth) => {
    window.__twTeleport(x, z, mode, depth, 0, 0.12); step(6);
    if (tw.player.prompt) prompts.add(tw.player.prompt);
    const u = tw.player.near && tw.player.near.use; if (u) uses.add(`${u.id}:${u.region || 'home'}`);
    for (const id of tw.life.awakeSpecies) { awake.add(id); if (!listed.has(id)) notListed.add(id); }
    markets.add(tw.cooking.hereMarket());
  };
  // a place by the ground under it: ashore on land, a diver a little above the floor in shallow water, else swimming
  const anywhere = (x, z) => { const g = W.groundAt(x, z); if (g > 0.3) at('walk', x, z, null); else at('dive', x, z, Math.max(g + 3, -10)); };
  // ---- the walk round the north's places, with a look through the camera at each
  tw.wildlife.data().cam = 1;
  for (const [name, mode, x, z, depth] of PLACES) {
    at(mode, x, z, depth); modes.push(`${name}: ${tw.player.mode}`);
    for (const q of tw.reefSites.sites()) siteMap.set(q.id, q);
    const l = tw.photo.sceneLook(); looks.push(`${name}: ${l.place || '-'} (${l.name})`);
    if (l.place && !wantPlaces.has(l.place)) looks.push(`  NOT THE NORTH'S: ${l.place}`);
  }
  // a sweep over Ravenhithe's shelf on foot, 12 m apart (every prompt and interactable there)
  { const T = PLACES[0]; out.sweep = 0;
    for (let x = T[2] - 72; x <= T[2] + 72; x += 12) for (let z = T[3] - 72; z <= T[3] + 72; z += 12) {
      if (W.walkHeight(x, z) < 0.3) continue;
      window.__twTeleport(x, z, 'walk', null, 0, 0.12); tw.advance(0.05); out.sweep++;
      if (tw.player.prompt) prompts.add(tw.player.prompt);
      const u = tw.player.near && tw.player.near.use; if (u) uses.add(`${u.id}:${u.region || 'home'}`);
    } }
  // the home sea's own coordinates (the north's water or land now): each home interactable's spot and each home wreck (only those
  // inside the north's ring: past it the loader leaves the north for the open sea)
  const { ringOf } = await import('/regions/loader.js'), inRing = (p) => Math.hypot(p.x, p.z) < ringOf(pkg) - 1500;
  const near = homeIts.filter(inRing), sample = near.filter((_, k) => k % Math.max(1, Math.floor(near.length / 16)) === 0);
  out.homeSpots = sample.length;
  for (const i of sample) anywhere(i.x, i.z);
  for (const w of HW.filter(inRing)) { anywhere(w.x, w.z); step(10, 0.2); }
  out.prompts = [...prompts]; out.uses = [...uses];
  out.homePrompts = out.prompts.filter((p) => homeLabels.has(p));
  out.homeUses = out.uses.filter((u) => /:home$/.test(u));
  // ---- 3. animals
  out.awake = [...awake]; out.notListed = [...notListed];
  const F = tw.fishing && tw.fishing.debug, bites = new Set();
  if (F && F.biteTable) for (const k of ['reef', 'kelp', 'wreck', 'open', 'sand', 'deep']) for (const l of ['worm', 'jig', 'plug', 'shrimp', 'fly']) for (const w of [4, 30, 200]) {
    try { for (const id of F.biteTable(k, l, w, { alsoOpen: k === 'reef', trolling: k === 'open', speed: k === 'open' ? 3 : 0, hour: 10 }).ids) bites.add(id); } catch (e) { /* a kind or lure this table does not know */ }
  }
  out.zoneOdd = F ? [['the basin', 'basin'], ['Kelp Sound', 'kelpSound'], ['the trawler', 'wreck'], ['the Sill', 'sill']].map(([n, k]) => { const q = pkg.sites[k]; const a = F.zoneAt(q.x, q.z), b = Rg.zoneAt(q.x, q.z).kind; return a === b ? null : `${n}: ${a} for ${b}`; }).filter(Boolean) : ['no fishing'];
  out.bites = bites.size; out.badBites = [...bites].filter((id) => !listed.has(id));
  const zones = pkg.atlas.zones;
  const inNorth = (s) => zones.some((Z) => Math.hypot(s.x - Z.x, s.z - Z.z) < Math.max(Z.r || 0, Z.rx || 0) + 300) || pkg.atlas.islands.some((I) => Math.hypot(s.x - I.x, s.z - I.z) < I.r * 1.6 + 200);
  const sites = [...siteMap.values()];
  out.reefSites = sites.length; out.foreignSites = sites.filter((s) => !inNorth(s)).map((s) => s.id);
  // ---- 4. prices
  out.markets = [...markets];
  // ---- 5. photos
  out.places = [...wantPlaces]; out.looks = looks; out.modes = modes;
  // ---- 6. wrecks, discs, the map
  out.sections = tw.wrecks.sections.map((s) => `${s.id}:${s.region ? 'region' : 'home'}:${s.state}`);
  out.homeLive = tw.wrecks.sections.filter((s) => !s.region && s.state === 'live').map((s) => s.id);
  { const sw = pkg.atlas.wrecks[0]; window.__twTeleport(sw.x + 6, sw.z + 6, 'dive', -20, 0, 0.12);
    for (let k = 0; k < 120 && !tw.wrecks.sections.some((s) => s.region && s.state === 'live'); k++) tw.advance(0.25);
    out.northLive = tw.wrecks.sections.filter((s) => s.region && s.state === 'live').map((s) => s.id);
    out.homeLive2 = tw.wrecks.sections.filter((s) => !s.region && s.state === 'live').map((s) => s.id); }
  const homeShown = new Set(), northDiscs = new Set((D.REGION_DISCS.north || []).map((d) => d.id));
  { const { ISLANDS } = await import('/atlas.js'); out.homeSeabed = [];
    for (const d of D.DISCS.filter((q) => q.site && q.site.kind === 'seabed')) {
      const I = ISLANDS.find((q) => q.id === d.site.island); if (!I) continue;
      const x = I.x + Math.sin(d.site.bearing) * d.site.dist, z = I.z + Math.cos(d.site.bearing) * d.site.dist; if (!inRing({ x, z })) continue;
      anywhere(x, z); step(3);
      await new Promise((r) => setTimeout(r, 1500));   // discs.js places in frame() (the page's own frames), not in advance()
      const rec = tw.discs.sites().find((q) => q.id === d.id);
      out.homeSeabed.push(`${d.id}:${rec && rec.shown ? 'put down' : 'none'}`);
      if (rec && rec.shown) homeShown.add(d.id);
    } }
  await new Promise((r) => setTimeout(r, 2500));
  const ds = tw.discs ? tw.discs.sites() : [];
  out.discsShown = ds.filter((d) => d.shown).map((d) => d.id);
  out.homeDiscsShown = [...new Set([...homeShown, ...out.discsShown.filter((id) => !northDiscs.has(id))])];
  for (let i = 0; i < 4; i++) { tw.advance(0.2); tw.map.update(1.6); }
  const names = new Set([...pkg.atlas.islands.map((I) => I.name), ...pkg.atlas.zones.map((Z) => Z.name), ...pkg.atlas.wrecks.map((w) => w.name), ...Object.values(pkg.sites || {}).map((s) => s.name)]);
  out.mapPlaces = tw.map.features.places.map((p) => p.name || p.id || '?');
  out.homeMap = tw.map.features.places.filter((p) => p.region !== 'north' && !names.has(p.name)).map((p) => p.name || p.id);
  out.mapIslands = tw.map.foundIslands.map((I) => I.id);
  out.ownIslands = pkg.atlas.islands.map((I) => I.id);
  // ---- Phase 13 task 2.7: the town boats are the north's, drawn off the quay and nowhere else
  { const B = pkg.boats, sysB = tw.regionLoader.regions.get('north').sys, bs = sysB && sysB.parts && sysB.parts.boats;
    out.boats = { n: B ? B.length : 0, installed: !!bs };
    window.__twTeleport(FIND.x, FIND.z, 'swim', null, 0, 0.12); for (let k = 0; k < 40; k++) tw.advance(0.1);
    const grp = tw.scene.getObjectByName('north-town-boats'), list = bs ? bs.boats : [];
    out.boats.group = !!grp; out.boats.built = list.filter((b) => b.built).length; out.boats.visible = list.filter((b) => b.visible).length;
    out.boats.homeGroups = ['coral-village-boats'].filter((n) => tw.scene.getObjectByName(n));
    out.boats.far = list.filter((b) => Math.hypot(b.x - FIND.x, b.z - FIND.z) > 8000).map((b) => b.id); }
  // ---- Phase 13 task 3.2: the sky part of events.js runs here (its gated update does not, check 1), on a night of the north's own
  // lights with its own curtains; the weather is the north's (air, snow in a night squall). The clock and weather are put back.
  { const E = await import('/events.js'), was = { day: S.g.day, time: S.g.time };
    let d = 3; while (!(E.regionSkyNight(d, pkg.look.sky.aurora) || {}).aurora) d++;
    S.g.day = d; S.g.time = 23.5 / 24 * 1200; tw.weather.force('calm', { instant: true });
    window.__twTeleport(FIND.x, FIND.z, 'swim', null, 0, 0.12);
    for (let k = 0; k < 60; k++) tw.advance(0.1);
    const dome = tw.scene.getObjectByName('tw-events-sky'), U = dome.material.uniforms, sk = tw.events.debug.skyNow;
    out.sky = { day: d, aurora: +sk.aurora.toFixed(3), north: U.uNorth.value, dome: dome.visible, refl: tw.scene.getObjectByName('tw-events-reflection').visible, air: tw.weather.state.air };
    tw.weather.force('squall', { instant: true }); for (let k = 0; k < 40; k++) tw.advance(0.1);
    const rain = tw.scene.getObjectByName('tw-rain');
    out.sky.snow = +tw.weather.state.snow.toFixed(2); out.sky.uSnow = +rain.material.uniforms.uSnow.value.toFixed(2); out.sky.rain = rain.visible;
    tw.weather.force(null); S.g.day = was.day; S.g.time = was.time; for (let k = 0; k < 5; k++) tw.advance(0.1); }
  // ---- Phase 13 task 2.3: the big animals are the north's own kinds and play where they belong; Puffin Stack's colony is placed
  { const E = tw.encounters, L = pkg.life, q = L.haulouts.ledges[0], A = out.animals = {}, PS = pkg.sites;
    A.kinds = Object.keys(E.regionKinds);
    const play = (id, x, z, mode, secs) => {
      window.__twTeleport(x, z, mode, null, 0, 0.12); step(3); E.stop();
      const forced = E.force(id); let live = 0, dbg = null;
      for (let k = 0; k < secs * 4; k++) { tw.advance(0.25); if (E.active.includes(id)) { live++; const e = E.get(id); if (e && e.debug) { const d = e.debug; if (id !== 'bubblenet' || !dbg || d.whales.some((w, i) => w.open > dbg.whales[i].open)) dbg = d; } } }
      const st = E.stats; E.stop(id);
      return { forced, live: live / (secs * 4), tris: st.tris, draws: st.draws, open: dbg && dbg.whales ? Math.max(...dbg.whales.map((w) => w.open)) : null, seals: dbg && dbg.seals ? dbg.seals.length : null, pod: dbg && dbg.animals ? dbg.animals.length : null };
    };
    A.bubblenet = play('bubblenet', PS.herring.x, PS.herring.z, 'swim', 20);
    A.orcas = play('orcas', PS.basin.x, PS.basin.z, 'swim', 10);
    A.seals = play('seals', q.x + Math.sin(q.heading) * 120, q.z + Math.cos(q.heading) * 120, 'swim', 6);
    const st = L.colonies.find((c) => c.id === 'puffin-stack'); window.__twTeleport(st.x + 300, st.z, 'swim', null, 0, 0.12); step(10, 0.2);
    A.colonies = [...tw.birds._test.regionCols.keys()];
    A.colonyBirds = [...new Set((tw.birds._test.regionCols.get('puffin-stack')?.agents || []).map((a) => a.B.id))]; }
  // ---- Phase 13 task 2.5: the stall and the boat shed are the north's: installed, the shed's E is tagged north, the stall opens as the north's
  { const sysT = tw.regionLoader.regions.get('north').sys, tr = sysT && sysT.parts && sysT.parts.trade, it = S.interactables.find((i) => i.id === 'ravenhithe-shed');
    out.trade = { installed: !!tr, shed: !!it && it.region === 'north', coralShed: S.interactables.some((i) => i.id === 'brightwater-shed' && G.here(i)),
      opens: !!tw.trade && typeof tw.trade.openStall === 'function' && tw.trade.openStall('north', pkg.town.stall) === true && tw.trade.stall === 'north' };
    if (tw.trade && tw.trade.close) tw.trade.close(); }
  // ---- Phase 13 task 2.6: the cairns are installed and the north's (five E points tagged north, offered by name below each); each
  // north disc is put down at its place (discs.js places in frame(), the page's own frames)
  { const sysC = tw.regionLoader.regions.get('north').sys, C = sysC && sysC.cairns, its = S.interactables.filter((i) => i.id.startsWith('north-cairns/'));
    out.cairns = { installed: !!(C && C.mesh), drawn: !!tw.scene.getObjectByName('north-cairns'), its: its.length, north: its.every((i) => i.region === 'north'), offered: [] };
    for (const c of pkg.story.cairns) {
      const q = (await import('/regions/north/story.js')).shoreAt(c.s, c.side, -1);
      window.__twTeleport(q.x, q.z, 'swim', null, 0, 0.12); step(4);
      out.cairns.offered.push(tw.player.prompt || '-');
    }
    out.northDiscs = [];
    for (const d of pkg.discs) {
      const g = W.groundAt(d.site.x, d.site.z);
      if (g > 0.3) window.__twTeleport(d.site.x, d.site.z, 'walk', null, 0, 0.12); else window.__twTeleport(d.site.x, d.site.z, 'dive', g + 2, 0, 0.12);
      step(4); await new Promise((r) => setTimeout(r, 1500)); step(2);
      const rec = tw.discs.sites().find((q) => q.id === d.id);
      out.northDiscs.push(`${d.id}:${rec && rec.shown ? 'put down' : 'none'}`);
    } }
  // ---- 1. the gated modules
  const ran1 = ranOf();
  out.ranAway = Object.entries(ran1).filter(([f, n]) => n !== (ran0[f] || 0)).map(([f, n]) => `${f} +${n - (ran0[f] || 0)}`);
  out.gated = Object.keys(ran1).length; out.layers = G.gateStats().layersSteppedAside - lay0;
  out.regionEnd = Rg.REGION.id;
  // Phase 13 task 3.3: the pack ice runs in the north: at the helm in its lead, the field is built near and far and the ice slows her
  { const I = tw.regionLoader.regions.get('north').sys?.ice, K = I && I.pack;
    if (K) { const pl = PLACES.find((q) => q[0] === 'in the pack ice\'s lead');
      window.__twTeleport(pl[2], pl[3], 'helm', null, 0, 0.1); tw.boat.position.set(pl[2], 0, pl[3]); tw.boat.speed = 0;
      for (let i = 0; i < 200 && !(K.floes && I.pack.tiles.some((t) => t.nearOn)); i++) tw.advance(0.1);
      const P2 = I.pack; out.pack = { floes: P2.floes ? P2.floes.length : 0, near: P2.tiles.filter((t) => t.nearOn).length, far: P2.tiles.filter((t) => t.far).length, drag: +P2.drag.toFixed(2), group: !!P2.group && P2.group.parent === I.group }; } }
  // Phase 13 task 2.2: the ice runs in the north (bergs in the fjord, far models drawn, the near one by the keel built)
  { const I = tw.regionLoader.regions.get('north').sys?.ice; out.ice = I ? { bergs: I.bergs.length, far: I.bergs.filter((b) => b.far).length, built: I.bergs.filter((b) => b.built).length } : null; }
  return out;
}, [PLACES, HW, FIND]);

console.log(`places: ${R.looks.join(' | ')}`);
console.log(`modes: ${R.modes.join(' | ')}`);
console.log(`prompts seen: ${R.prompts.join(' | ') || 'none'}`);
console.log(`interactables used: ${R.uses.join(' ') || 'none'}`);
console.log(`awake species: ${R.awake.join(' ') || 'none'}`);
console.log(`wreck sections: ${R.sections.join(' ')}; home seabed discs at their places: ${R.homeSeabed.join(' ') || 'none in the ring'}; discs put down: ${R.discsShown.join(' ') || 'none'}; map islands: ${R.mapIslands.join(', ')}; map places: ${R.mapPlaces.join(', ') || 'none'}`);
ok('the page is in the cold north throughout, and the gate says away from home', R.region === 'north' && R.regionEnd === 'north' && R.atHome === false, `${R.region} ${R.regionEnd} ${R.atHome}`);
ok(`1. no home-bound module ran a gated method in the north (${R.gated} gated modules; home E layers stepped aside ${R.layers} times)`, R.ranAway.length === 0, R.ranAway.join(', '));
ok(`2. every interactable that answers here is the north's (${R.northIts.length} of the north's, ${R.homeIts} of the home sea's)`, R.answering.length === 0 && R.homeIts > 0, R.answering.slice(0, 8).join(', '));
ok('2. no home interactable answers at its own coordinates', R.atHomeSpots.length === 0, R.atHomeSpots.slice(0, 8).join(', '));
ok(`2. no home interactable and no home label answered on the walk (${R.sweep} spots on Ravenhithe's shelf, ${R.homeSpots} home spots, ${R.uses.length} interactables met)`, R.homeUses.length === 0 && R.homePrompts.length === 0 && R.sweep > 20 && R.homeSpots > 0, `${R.homeUses.join(' ')} ${R.homePrompts.join(' | ')}`);
ok(`3. every animal awake is on the north's list (${R.awake.length} species)`, R.notListed.length === 0, R.notListed.join(', '));
ok('3. fishing reads the north\'s zones at the basin, Kelp Sound, the trawler and the Sill', R.zoneOdd.length === 0, R.zoneOdd.join(', '));
ok(`3. every bite is on the north's list (${R.bites} species)`, R.badBites.length === 0 && R.bites > 0, R.badBites.join(', '));
ok(`3. every reef-life site is in the north (${R.reefSites})`, R.foreignSites.length === 0, R.foreignSites.join(', '));
ok(`4. no home market is here anywhere on the walk (${R.markets.join(', ')})`, R.markets.every((m) => m === 'sea'), R.markets.join(', '));
ok(`5. the camera's places are the north's only (${R.places.length})`, R.places.length > 0 && R.places.every((id) => id.startsWith('north.')), R.places.join(' '));
ok('5. what the camera sees at each place is the north\'s or the open sea', !R.looks.some((l) => /NOT THE NORTH'S/.test(l)), R.looks.filter((l) => /NOT/.test(l)).join(' '));
ok('6. no home wreck streamed in, at the north\'s places or at the home wrecks\' coordinates', R.homeLive.length === 0 && R.homeLive2.length === 0, `${R.homeLive.join(' ')} ${R.homeLive2.join(' ')}`);
ok(`6. the north's trawler streamed in when you dived to her (${R.northLive.join(' ') || 'none'})`, R.northLive.length > 0);
ok(`6. no home disc is put down in the north, not even at its own place (${R.homeSeabed.length} seabed ones tried)`, R.homeDiscsShown.length === 0, `home: ${R.homeDiscsShown.join(' ')}; shown: ${R.discsShown.join(' ')}`);
ok(`6. the map found Longfjord first (${R.found.join(', ') || 'nothing'}), and lists only the north's islands`, R.found.includes('north-longfjord') && R.mapIslands.length > 0 && R.mapIslands.every((id) => R.ownIslands.includes(id)), R.mapIslands.join(', '));
ok(`6. the map lists only the north's places (${R.mapPlaces.length} listed)`, R.homeMap.length === 0, R.homeMap.join(', '));
ok(`7. the north's town boats are installed and drawn off the quay (${R.boats.n} boats, ${R.boats.built} built, ${R.boats.visible} in view), no coral boat group beside them`, R.boats.installed && R.boats.group && R.boats.n >= 2 && R.boats.built >= 2 && R.boats.visible >= 2 && R.boats.homeGroups.length === 0 && R.boats.far.length === 0, JSON.stringify(R.boats));
// Phase 13 task 2.1: Kelp Sound's forest is kelpforest.js's region forest (section 6), drawn and swum through in the north; the home
// forest stays hidden and its update gated; zones.js draws no kelp of its own here; the kelp sites are Kelp Sound's clearings.
{ const K = await h.ev(([x, z]) => {
    const tw = window.__tw, k = tw.kelp, R = k.region;
    window.__twTeleport(x, z, 'dive', -8.5, -Math.PI / 2, 0.05);
    for (let i = 0; i < 40 && !(R && R.stats.ready && R.stats.plants.near > 0); i++) tw.advance(0.25);
    tw.player.velocity.set(-2, 0, 0); const x0 = tw.player.position.x; tw.advance(1);
    const zk = tw.zones.root.children.filter((o) => /^zones-kelp-(near|far)$/.test(o.name)).reduce((a, o) => a + (o.visible ? o.count : 0), 0);
    return { has: !!R, id: R && R.spec.zones[0].id, ready: R && R.stats.ready, plants: R && R.stats.plants, root: k.regionRoot.visible, home: k.root.visible,
      slow: R ? R.stats.slow : 0, moved: tw.player.position.x - x0, zonesKelp: zk };
  }, [PLACES.at(-1)[2], PLACES.at(-1)[3]]);
  const sites = await h.ev(async () => (await import('/sealife.js')).SITES.kelp.map((s) => s.id));
  console.log(`Kelp Sound: ${JSON.stringify(K)}; kelp sites ${sites.join(' ')}`);
  ok('2.1 Kelp Sound\'s forest is built and drawn in the north (oarweed and sugar kelp round the diver), the home forest hidden', K.has && K.id === 'north-kelp' && K.ready && K.plants.near > 50 && K.plants.mid > 200 && K.root && !K.home, JSON.stringify(K.plants));
  ok('2.1 a diver swims through it (slowed a little in the thick of it, never stopped)', K.slow > 0 && K.moved < -0.3, `slow ${K.slow} moved ${K.moved}`);
  ok('2.1 zones.js draws no kelp of its own in Kelp Sound', K.zonesKelp === 0, `${K.zonesKelp}`);
  ok('2.1 the kelp sites are Kelp Sound\'s clearings', sites.length === P.life.kelp.clearings.length && sites.every((id) => id.startsWith('kelp-north-')), sites.join(' ')); }
// Phase 13 leak fix: no home species in the north from the other spawn paths (critters.js, schools.js, the shark census): a diver at
// each place, then 2 m from every follower that is out, sees only species (life.species and life.critters) on the north's list (species/index.js speciesSet of the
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
  }, [PLACES, 'north']);
  console.log(`leak check: critters ${L.shown.join(' ') || 'none'}; sightings ${L.sights.join(' ') || 'none'}; schools ${L.schools.join(' ') || 'none'}; sharks ${L.sharks.join(' ') || 'none'}; kinds away ${L.away.join(' ') || 'none'}`);
  ok(`leak: every critter, school and shark seen is on the north's list (${L.shown.length + L.schools.length + L.sharks.length} species)`, L.badShown.length + L.badSchools.length + L.badSharks.length === 0, [...L.badShown, ...L.badSchools, ...L.badSharks].join(' '));
  ok(`leak: every journal sighting is on the north's list (${L.sights.length})`, L.badSights.length === 0, L.badSights.join(' '));
  ok('leak: no line about an animal not listed here (no curious grouper unless it is listed)', L.lines.length === 0, L.lines.join(' | '));
  ok(`leak: a bait ball forced here forms only if its fish (${L.bait}) is listed (${L.forced} formed)`, L.baitListed ? L.forced > 0 : L.forced === 0, `${L.forced}`); }
// Phase 13 task 3.2
ok(`8. the sky part runs in the north on a night of its own lights, with its own curtains (night ${R.sky.day}: aurora ${R.sky.aurora}, dome ${R.sky.dome}, reflection ${R.sky.refl})`, R.sky.aurora > 0.3 && R.sky.north === 1 && R.sky.dome, JSON.stringify(R.sky));
ok(`8. the north's weather: the air is set (${R.sky.air && R.sky.air.toFixed(1)} degrees) and a night squall falls as snow`, Number.isFinite(R.sky.air) && R.sky.snow > 0.9 && R.sky.uSnow > 0.9 && R.sky.rain, JSON.stringify(R.sky));
// Phase 13 task 2.3
{ const A = R.animals;
  console.log(`big animals: ${JSON.stringify(A)}`);
  ok('8. the bubble net, the orcas and the seals are the north\'s encounter kinds', ['bubblenet', 'orcas', 'seals'].every((id) => A.kinds.includes(id)), A.kinds.join(' '));
  ok(`8. each plays in the north: the whales lunge with their jaws open (${A.bubblenet.open}), the pod (${A.orcas.pod}) and the seals (${A.seals.seals}) are drawn`,
    A.bubblenet.forced && A.bubblenet.live > 0.9 && A.bubblenet.open > 0.9 && A.orcas.forced && A.orcas.live > 0.9 && A.orcas.pod >= 4 && A.seals.forced && A.seals.live > 0.9 && A.seals.seals >= 3);
  ok(`8. Puffin Stack's colony is placed (${A.colonyBirds.join(' ')})`, A.colonies.includes('puffin-stack') && ['puffin', 'guillemot', 'kittiwake'].every((id) => A.colonyBirds.includes(id)), A.colonies.join(' ')); }
ok(`8. the stall and the boat shed are installed and the north's: the shed's E is tagged north, no coral shed answers, the stall opens as the north's`, R.trade.installed && R.trade.shed && !R.trade.coralShed && R.trade.opens, JSON.stringify(R.trade));
// Phase 13 task 2.2
ok(`the ice runs in the north: ${R.ice ? `${R.ice.bergs} bergs, ${R.ice.far} far models, ${R.ice.built} near` : 'no ice system'}`, !!R.ice && R.ice.bergs >= 5 && R.ice.far >= 3 && R.ice.built >= 1);
// Phase 13 task 3.3
ok(`the pack ice runs in the north: ${R.pack ? `${R.pack.floes} floes, ${R.pack.near} tiles drawn near the boat in the lead, ${R.pack.far} far, the ice there ${R.pack.drag}` : 'no pack'}`, !!R.pack && R.pack.floes > 1000 && R.pack.near >= 1 && R.pack.far >= 1 && R.pack.drag > 0 && R.pack.drag < 0.5 && R.pack.group);
// Phase 13 task 2.6
console.log(`cairns: ${JSON.stringify(R.cairns)}; north discs: ${R.northDiscs.join(' ')}`);
ok(`2.6 the cairns are installed and drawn, five E points all tagged north`, R.cairns.installed && R.cairns.drawn && R.cairns.its === 5 && R.cairns.north, JSON.stringify(R.cairns));
ok('2.6 a swimmer below each cairn is offered it by name', R.cairns.offered.length === 5 && R.cairns.offered.every((p) => /^E read the [a-z]+ cairn( again)?$/.test(p)), R.cairns.offered.join(' | '));
ok('2.6 each north disc is put down at its place', R.northDiscs.length === 3 && R.northDiscs.every((d) => /put down$/.test(d)), R.northDiscs.join(' '));
// ---- Phase 13 task 3.7 -------------------------------------------------------------------------------------------------------------
// (a) every place of the north can be visited in the mode its row asks (the walk rows on land or the town's decks, the swim rows
//     afloat, the dive rows under): each row is visited again here, and a walk row that is not walkable at once (the quay's deck is
//     the town's, built in the frame ledger's slices as you come near) is given up to 30 s for the town to build;
// (b) the coral chain's and home's coordinates: every one (the chain's sites, islands, wreck, discs and approaches; home's islands,
//     wrecks, interactables and seabed discs) lies inside the north's ring, so the walk above and the visit below stay in the north;
//     a player put at each of the chain's coordinates is still in the north (the loader and region.js), and nothing of the chain's
//     answers there: no coral interactable or prompt, no coral wreck streams in, no coral disc is put down, no market is here.
{ const M = await h.ev((places) => {
    const tw = window.__tw, out = { odd: [], waited: [] };
    for (const [name, mode, x, z, depth] of places) {
      window.__twTeleport(x, z, mode, depth, 0, 0.12); for (let k = 0; k < 6; k++) tw.advance(0.1);
      for (let k = 0; k < 15 && mode === 'walk' && tw.player.mode !== 'walk'; k++) {
        for (let j = 0; j < 10; j++) tw.advance(0.2);
        window.__twTeleport(x, z, mode, depth, 0, 0.12); for (let j = 0; j < 6; j++) tw.advance(0.1);
        if (tw.player.mode === 'walk') out.waited.push(`${name} (${(k + 1) * 2} s)`);
      }
      if (tw.player.mode !== mode) out.odd.push(`${name}: ${tw.player.mode} for ${mode}`);
    }
    return out;
  }, PLACES);
  if (M.waited.length) console.log(`3.7 walk rows that waited for the town to build: ${M.waited.join(', ')}`);
  ok(`3.7 every one of the north's ${PLACES.length} places can be visited in its own mode (${P37.length} added by this task)`, M.odd.length === 0, M.odd.join(' | '));
  const { default: CP } = await import('../../regions/coral/region.js'), { ISLANDS: HOME_ISLANDS } = await import('../../atlas.js');
  const coral = [...Object.entries(CP.sites).map(([k, s]) => [`site ${k}`, s.x, s.z]), ...CP.atlas.islands.map((I) => [`island ${I.id}`, I.x, I.z]),
    ...CP.atlas.wrecks.map((w) => [`wreck ${w.id}`, w.x, w.z]), ...(CP.discs || []).filter((d) => d.site).map((d) => [`disc ${d.id}`, d.site.x, d.site.z]),
    ...CP.approaches.map((a) => [`approach ${a.id}`, a.x, a.z])];
  const home = [...HOME_ISLANDS.map((I) => [`island ${I.id}`, I.x, I.z]), ...HW.map((w) => [`wreck ${w.id}`, w.x, w.z])];
  const C = await h.ev(async ([coral, home]) => {
    const tw = window.__tw, S = tw.state, W = tw.world, G = await import('/regiongate.js'), Rg = await import('/region.js'), D = await import('/discs.js');
    const pkg = tw.regionLoader.regions.get('north').pkg, { ringOf } = await import('/regions/loader.js'), ring = ringOf(pkg) - 1500;
    const out = { ring: Math.round(ring), outCoral: [], outHome: [], left: [], coralIts: 0, answers: [], prompts: [], markets: new Set(), live: [], discs: [], visited: 0 };
    const inRing = (x, z) => Math.hypot(x, z) < ring;
    for (const [n, x, z] of coral) if (!inRing(x, z)) out.outCoral.push(n);
    for (const [n, x, z] of home) if (!inRing(x, z)) out.outHome.push(n);
    const homeIts = S.interactables.filter((i) => !i.region), coralIts = S.interactables.filter((i) => i.region === 'coral');
    const placed = (i) => Number.isFinite(i.x) && Number.isFinite(i.z) && Math.hypot(i.x, i.z) < 1e8;   // (1e9 or none: not put down anywhere)
    out.unplaced = homeIts.filter((i) => !placed(i)).length;
    for (const i of homeIts.filter(placed)) if (!inRing(i.x, i.z)) out.outHome.push(`interactable ${i.id}`);
    { const { ISLANDS } = await import('/atlas.js');
      for (const d of D.DISCS.filter((q) => q.site && q.site.kind === 'seabed')) { const I = ISLANDS.find((q) => q.id === d.site.island); if (!I) continue;
        if (!inRing(I.x + Math.sin(d.site.bearing) * d.site.dist, I.z + Math.cos(d.site.bearing) * d.site.dist)) out.outHome.push(`disc ${d.id}`); } }
    out.homeIts = homeIts.length; out.coralIts = coralIts.length;
    const coralLabels = new Set(coralIts.map((i) => i.label).filter(Boolean)), coralDiscs = new Set((D.REGION_DISCS.coral || []).map((d) => d.id));
    const step = (n, dt = 0.1) => { for (let k = 0; k < n; k++) tw.advance(dt); };
    for (const [n, x, z] of [...coral, ...coralIts.map((i) => [`interactable ${i.id}`, i.x, i.z])]) {
      const g = W.groundAt(x, z);
      if (g > 0.3) window.__twTeleport(x, z, 'walk', null, 0, 0.12); else window.__twTeleport(x, z, 'dive', Math.max(g + 3, -10), 0, 0.12);
      step(8); out.visited++;
      if (tw.regionLoader.state !== 'north' || Rg.REGION.id !== 'north') out.left.push(`${n}: ${tw.regionLoader.state}/${Rg.REGION.id}`);
      for (const i of coralIts) if (G.here(i)) out.answers.push(`${n}: ${i.id}`);
      const nr = S.nearestInteractable(x, z); if (nr && nr.region === 'coral') out.answers.push(`${n}: nearest ${nr.id}`);
      if (tw.player.prompt && coralLabels.has(tw.player.prompt)) out.prompts.push(`${n}: ${tw.player.prompt}`);
      out.markets.add(tw.cooking.hereMarket());
      for (const s of tw.wrecks.sections) if (s.region === 'coral' && s.state === 'live') out.live.push(`${n}: ${s.id}`);
    }
    await new Promise((r) => setTimeout(r, 1500));   // discs.js places in frame() (the page's own frames)
    out.discs = tw.discs.sites().filter((d) => d.shown && coralDiscs.has(d.id)).map((d) => d.id);
    out.markets = [...out.markets]; out.end = `${tw.regionLoader.state}/${Rg.REGION.id}`;
    return out;
  }, [coral, home]);
  console.log(`3.7 coordinates: ring ${C.ring} m; ${coral.length} of the chain's, ${home.length} of home's and ${C.homeIts} home interactables (${C.unplaced} of them put nowhere); ${C.visited} of the chain's places visited (${C.coralIts} coral interactables)`);
  ok(`3.7 the coral chain's coordinates all lie inside the north's ring (${coral.length})`, C.outCoral.length === 0, C.outCoral.join(', '));
  ok(`3.7 home's coordinates all lie inside the north's ring (${home.length} islands and wrecks, ${C.homeIts} interactables, the seabed discs)`, C.outHome.length === 0 && C.homeIts > 0, C.outHome.join(', '));
  ok(`3.7 at each of the chain's ${C.visited} coordinates the player is still in the north`, C.left.length === 0 && C.end === 'north/north' && C.visited >= coral.length, C.left.join(', '));
  ok('3.7 nothing of the chain\'s answers there: no coral interactable or prompt, no market', C.answers.length === 0 && C.prompts.length === 0 && C.markets.every((m) => m === 'sea'), [...C.answers, ...C.prompts, ...C.markets].slice(0, 8).join(', '));
  ok('3.7 no coral wreck streams in and no coral disc is put down there', C.live.length === 0 && C.discs.length === 0, [...C.live, ...C.discs].join(', ')); }
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
