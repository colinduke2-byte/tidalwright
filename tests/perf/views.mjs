// Frame budget per typical view (agent P). Repeatable: node tests/perf/views.mjs [label] [--shots] [--detail]
// Loads index.html?play=1 (served from disk through Playwright routing), teleports through window.__tw, advances the
// sim, renders twice and counts the second frame: renderer.info.render (main pass) plus the shadow map pass, which three
// r160 does not include in info (it resets info after the shadow pass), counted by wrapping renderBufferDirect. The water's mirrored pass (reflect.js)
// and the far shadow layer (farshadow.js) are drawn before the scene by __tw.fx.prepass; they are counted the same way (the far layer is forced to
// draw on the measured frame, although it normally draws only every few frames). Also times step() (JS only, no rendering) per view. Writes tests/perf/out/<label>.json and prints a table.
// --detail prints the top objects by triangles per view (main and shadow pass split); --shots saves p3shots/perf/<label>-<view>.png.
// A view may carry its own URL parameters (q: e.g. the fully upgraded three-master); it is measured on a page of its own,
// its parameters taking precedence over --query. Ends with a budget line (<= 1.7 M triangles and <= 400 calls per view); exit code 1 when over.
import { open, ROOT } from '../zone/harness.mjs';
import { writeFileSync, mkdirSync } from 'fs';
const args = process.argv.slice(2);
const label = args.find((a) => !a.startsWith('--')) || 'now';
const SHOTS = args.includes('--shots'), DETAIL = args.includes('--detail'), BYCALLS = args.includes('--calls');   // --calls: --detail sorted by draw calls
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7);
const NTOP = Number((args.find((a) => a.startsWith('--n=')) || '--n=14').slice(4));
const PAGE = (args.find((a) => a.startsWith('--page=')) || '--page=index.html').slice(7);
const QUERY = (args.find((a) => a.startsWith('--query=')) || '').slice(8);   // extra URL parameters, e.g. --query=yard=3full (shipyard.js)
const REGIONS = args.includes('--regions');   // Phase 11 (4.3): measure the region views (open sea, proving ground) instead of the home ones
const BUDGET = { tris: 1.7e6, calls: 400 };
const COST = args.includes('--cost');   // tests/perf/cost.mjs: its extra views, no drawing by the frame loop, programs and JS heap per view
// Per-region budgets (docs/PHASE11.md 4.3): the limit above holds for every view; a region may carry a tighter one. Measured first run (SwiftShader):
// home-helm 1.33 M tris / 349 calls; open sea 0.64-0.67 M / 114-120; proving ground 0.59-0.62 M / 112-161. The open sea is half of home's helm but not
// far below home's mid-sea view (0.64 M): water (134 k) and the open-water shoals and bait (about 300 k) dominate it, and they are the same there.
// Limits sit about 25% over the measured worst, so a regression shows; they are not a target.
// The far coral chain (Phase 12 task 3.4): 1.2 M triangles and 300 calls a view, the plan's proposed budget (docs/PHASE12.md, Colin's choice),
// tighter than the 1.7 M / 400 every view keeps and looser than the open sea's: an atoll with a dressed reef ring, a village and the wall.
const REGION_BUDGET = { open: { tris: 0.85e6, calls: 160 }, test: { tris: 0.85e6, calls: 210 }, coral: { tris: 1.2e6, calls: 300 }, north: { tris: 1.3e6, calls: 320 } };   // north: Phase 13 task 1.1 (3.6 measures it)
// The far coral chain's places for its views (Phase 12 task 3.4), in region-local metres, read from the package and the plans (node side, as
// tests/region/coral-village-walk.mjs does): Brightwater's green looking at the meeting house, the lagoon off the jetty's end, the Blue Edge
// 30 m out from the face at 50 m (tests/coral/region-node.mjs's wall dive), Manta Rock's bommie and the Gate.
const CORAL = REGIONS ? await (async () => {
  const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
  const { default: P } = await import('../../regions/coral/region.js'), L = await import('../../regions/coral/layout.js');
  const RA = await import('../../regions/coral/islands/ringatoll.js'), V = await import('../../regions/coral/village.js');
  const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height), MR = RA.plan(RW).mantaRock;
  const g = plan.centre, M = plan.meeting, J = plan.jetty.end, wz = 800 + (await import('../../places.js')).shiftOf(RW.id).z, wx = L.crestX(wz), G = L.SITES.gate;
  return {
    green: { x: g.x, z: g.z, yaw: Math.atan2(M.x - g.x, M.z - g.z) },
    jetty: { x: J.x + 12, z: J.z, lookX: g.x, lookZ: g.z },
    wall: { x: wx + 300, z: wz, y: -50, yaw: Math.atan2(-50, 12) },
    manta: { x: MR.x + 16, z: MR.z + 6, y: MR.top - 2, yaw: Math.atan2(-16, -6) },
    gate: { x: G.x, z: G.z, y: -9, yaw: -Math.PI / 2 },
  };
})() : null;
// The cold north's places (Phase 13): task 2.1's dive among Kelp Sound's plants beside its big clearing, looking into it. Task 3.6 (first
// pass), from the fjord's plan (layout.js FJORD, region-local metres): at the helm 130 m off the wall across the fjord from the town, 2.6 km
// up, looking on up the fjord along the wall; 350 m off the Ice Wall's face, looking at it; in Ravenhithe's anchorage looking at the
// town (the fjord boat's view); out on the Herring Grounds looking north over the coast (the aurora night); 4 km up the fjord, where a
// squall's showers fall as snow before dawn.
const NORTH = REGIONS ? await (async () => {
  const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
  const { KELP } = await import('../../regions/north/kelp.js'), hall = KELP.clearings[0], { FJORD: F, SITES } = await import('../../regions/north/layout.js');
  const T = (await import('../../regions/north/town.js')).ravenhithe();
  const wallU = (s) => -F.town.side * (F.halfW(s) - 130), at = (s, u) => { const p = F.at(s, u); return { x: p.x, z: p.z }; };
  const w0 = at(2600, wallU(2600)), w1 = at(3600, wallU(3600)), i0 = at(F.iceFront.s - 350, 0), q0 = at(5000, 0), q1 = at(6000, 0);
  return {
    kelp: { x: hall.x + hall.r + 7, z: hall.z, y: -8.5, yaw: -Math.PI / 2 },
    walls: { x: w0.x, z: w0.z, lookX: w1.x, lookZ: w1.z },
    ice: { x: i0.x, z: i0.z, lookX: F.iceFront.x, lookZ: F.iceFront.z },
    harbour: { x: F.harbour.x, z: F.harbour.z, lookX: F.town.x, lookZ: F.town.z },
    herring: { x: SITES.herring.x, z: SITES.herring.z, yaw: Math.PI },
    squall: { x: q0.x, z: q0.z, lookX: q1.x, lookZ: q1.z },
    town: { x: T.centre.x, z: T.centre.z, yaw: Math.atan2(T.hall.x - T.centre.x, T.hall.z - T.centre.z) },   // second pass: the yard before the hall
  };
})() : null;
const YACHT = await (async () => { const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url); return (await import('../../shipyard.js')).tierOf('yacht'); })();
const EXTRA = COST ? await (async () => { const { TIERS } = await import('../../shipyard.js'); const { costViews } = await import('./cost-views.mjs'); const e = costViews(TIERS); return [...e.boats, ...e.special]; })() : [];
const queryFor = (vq) => { const u = new URLSearchParams('play=1&hour=11' + (QUERY ? '&' + QUERY : '')); for (const [k, v] of new URLSearchParams(vq || '')) u.set(k, v); return u.toString(); };
let h = null, hq = null;
async function pageFor(vq) {   // the page for a view's parameters (reused while they stay the same)
  const q = queryFor(vq);
  if (h && hq === q) return h;
  if (h) { errors.push(...h.errors); await h.close(); }
  h = await open(PAGE, q, { width: 1280, height: 720 }); hq = q;
  await h.ev(async (cost) => {
    const tw = window.__tw; tw.freeze = true; if (cost) tw.noRender = true; tw.advance(0.5);
    const { PASS } = await import('/shared.js');   // which pass is drawing: 'main', 'reflect' or 'far' (undefined before the light and water work)
    // Per-object accounting: wrap renderBufferDirect and read the triangle counter around each call.
    const R = tw.renderer, info = R.info.render, orig = R.renderBufferDirect.bind(R);
    window.__perfAcc = null;
    R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      const acc = window.__perfAcc;
      if (!acc) return orig(camera, scene, geometry, material, object, group);
      const t0 = info.triangles; const r = orig(camera, scene, geometry, material, object, group);
      const names = []; for (let o = object; o && names.length < 3; o = o.parent) if (o.name) names.push(o.name);
      const key = (scene ? (PASS ? PASS.name : 'main') + ' ' : 'shadow ') + (names.reverse().join('/') || object.type);
      const e = acc[key] || (acc[key] = [0, 0, 0]); e[0]++; e[1] += info.triangles - t0; if (object.isInstancedMesh) e[2] += object.count;
      return r;
    };
  }, COST);
  return h;
}
const errors = [];
const VIEWS = [
  // [name, kind, args]
  ['home-helm', 'helm', { spawn: true }],
  ['home-dock-walk', 'walk', { dock: true }],
  ['home-beach-walk', 'walk', { x: -20, z: -26, yaw: 1.2 }],   // the home beach by the Driftwood Key camp fire (Phase 6, world)
  ['home-reef-dive', 'dive', { reef: true, y: -5 }],
  ['mid-sea', 'helm', { x: 3000, z: 1200, lookX: 3000, lookZ: 0 }],
  ['kelp-dive', 'dive', { x: -3924, z: -1640, y: -6, yaw: 0.4 }],
  ['wreck-dive', 'dive', { x: 3224, z: -3244, y: -14, yaw: 1.6 }],
  ['flats-dive', 'dive', { x: 1916, z: 2200, y: -1.2, yaw: 0.5 }],
  ...['atoll', 'volcano', 'mangrove', 'cliffs', 'cays', 'kelprock', 'whalebone'].map((id) => [`${id}-300m`, 'helm', { island: id }]),
  // Phase 4 places (agent Z, integration)
  ['gullhaven-quay-walk', 'walk', { town: 'quayRoot' }],
  ['gullhaven-harbour-helm', 'helm', { town: 'quayEnd', off: 70 }],
  ['emberpeak-summit-walk', 'walk', { x: -2672.3, z: 1484.1, yaw: 2.4 }],
  ['kestrel-light-helm', 'helm', { x: -150, z: 3140, lookX: -150, lookZ: 3300 }],
  ['sub-dive', 'dive', { x: 700, z: 6250, y: -18, yaw: 0.7 }],
  ['cays-bommie-dive', 'dive', { x: 4338, z: -182, y: -6, yaw: 0.7 }],
  // Phase 6 (perf): the harbour view with the biggest boat fully upgraded and every deck option (shipyard.js ?yard=3full,
  // boatlooks.js ?deck=full), the worst case for the boat; last, so it costs one extra page load
  ['gullhaven-harbour-helm-full', 'helm', { town: 'quayEnd', off: 70, q: 'yard=3full&deck=full' }],
  // Phase 6 (fleet): the pearl lugger and the catamaran (fleet.js), fully upgraded with every deck option, at the helm off the home dock; a page each
  ['lugger-helm-full', 'helm', { spawn: true, q: 'yard=7full&deck=full' }],
  ['catamaran-helm-full', 'helm', { spawn: true, q: 'yard=8full&deck=full' }],
  // the junk-rigged trader (junk.js, by her id), fully upgraded with every deck option, in the harbour view the three-master is measured in
  ['gullhaven-harbour-helm-junk-full', 'helm', { town: 'quayEnd', off: 70, q: 'yard=junkfull&deck=full' }],
  // fleet wave 2: the expedition ketch (ketch.js), fully upgraded with every deck option, off the home dock and in the harbour
  ['ketch-helm-full', 'helm', { spawn: true, q: 'yard=ketchfull&deck=full' }],
  ['ketch-harbour-helm-full', 'helm', { town: 'quayEnd', off: 70, q: 'yard=ketchfull&deck=full' }],
  ['yacht-helm-full', 'helm', { spawn: true, q: `yard=${YACHT}full&deck=full` }],   // the racing yacht (yacht.js), her tier from shipyard.js tierOf
  // the brigantine (brig.js), fully upgraded with every deck option, off the home dock and in the harbour
  ['brig-helm-full', 'helm', { spawn: true, q: 'yard=brigfull&deck=full' }],
  ['brig-harbour-helm-full', 'helm', { town: 'quayEnd', off: 70, q: 'yard=brigfull&deck=full' }],
  // the four-masted barque (barque.js), fully upgraded with every deck option, off the home dock and in the harbour
  ['barque-helm-full', 'helm', { spawn: true, q: 'yard=barquefull&deck=full' }],
  ['barque-harbour-helm-full', 'helm', { town: 'quayEnd', off: 70, q: 'yard=barquefull&deck=full' }],
  // Phase 8 (caves): the dinghy in White arch and Shell passage, the swim into Black seam, Pale basin and Stick lagoon (seacaves.js, lagoons.js)
  ['white-arch-helm', 'helm', { x: -2045.4, z: -3316.5, lookX: -2044.7, lookZ: -3333.3, q: 'yard=dinghy' }],
  ['shell-passage-helm', 'helm', { x: 2119.2, z: -1131.9, lookX: 2108.6, lookZ: -1143.9, q: 'yard=dinghy' }],
  ['pale-basin-helm', 'helm', { x: 2101, z: -1152, lookX: 2085, lookZ: -1170, q: 'yard=dinghy' }],
  ['black-seam-dive', 'dive', { x: -2916.8, z: 1406.2, y: -0.8, yaw: 3.1 }],
  ['stick-lagoon-helm', 'helm', { x: 4513, z: -195, lookX: 4505, lookZ: -215 }],
  // Phase 11 (4.3): the regions. Run with --regions (the home views are skipped then, the region ones otherwise). A view with `region` first
  // crosses to it as the game does (the boat is carried over the rings, one step a frame, the loader and the moving origin doing the rest).
  // Order matters: arrival is measured the frame after the loader arrives, before the islands have streamed in.
  ['open-noon-helm', 'helm', { region: 'open', x: 0, z: 0, yaw: 1.57, q: 'hour=12' }],
  ['test-arrival-helm', 'helm', { region: 'test', arrival: true, q: 'hour=12' }],
  ['tern-cay-helm', 'helm', { region: 'test', x: -1950, z: -1100, lookX: -1500, lookZ: -1100, q: 'hour=12' }],
  ['grey-skerry-helm', 'helm', { region: 'test', x: 1510, z: 1110, lookX: 1800, lookZ: 1400, q: 'hour=12' }],
  ['open-dusk-helm', 'helm', { region: 'open', x: 0, z: 0, yaw: 1.57, q: 'hour=19' }],
  // Phase 12 (3.4): the far coral chain, on a page of its own (crossed to from home toward the chain, as a voyage comes), then the outrigger's.
  // hour sets the game clock in the page (state.g.time) before the view is placed, so noon and dusk share one crossing. near2: re-placed at
  // the helm 60 m off the two nearest village outriggers once the view has settled, until both are drawn as full models (boats.js nearMax).
  // shark: a whale shark forced (encounters.force) and the diver turned to face it.
  ...(CORAL ? [
    ['coral-arrival-helm', 'helm', { region: 'coral', arrival: true, q: 'hour=12&mute=1' }],
    ['brightwater-noon-walk', 'walk', { region: 'coral', ...CORAL.green, hour: 12, q: 'hour=12&mute=1' }],
    ['brightwater-dusk-walk', 'walk', { region: 'coral', ...CORAL.green, hour: 19, q: 'hour=12&mute=1' }],
    ['blue-edge-wall-dive', 'dive', { region: 'coral', ...CORAL.wall, hour: 12, q: 'hour=12&mute=1' }],
    ['manta-rock-dive', 'dive', { region: 'coral', ...CORAL.manta, hour: 12, q: 'hour=12&mute=1' }],
    ['gate-whaleshark-dive', 'dive', { region: 'coral', ...CORAL.gate, hour: 15, shark: true, q: 'hour=12&mute=1' }],
    ['village-boats-near-helm', 'helm', { region: 'coral', ...CORAL.jetty, hour: 13, near2: true, q: 'hour=12&mute=1' }],
    ['outrigger-lagoon-helm', 'helm', { region: 'coral', ...CORAL.jetty, hour: 12, q: 'yard=outriggerfull&deck=full&hour=12&mute=1' }],
  ] : []),
  // Phase 13 task 2.1: Kelp Sound, a dive among the oarweed and sugar kelp beside the big clearing (the north's own budget)
  // Task 3.6 (first pass, what is on main): the arrival, the fjord under the walls, the Ice Wall, the town boats near (near2, as the
  // coral chain's), an aurora night (sky: events.forceSky) and a snow squall (wx: weather.force, before dawn up the fjord), all on one
  // page and one crossing; then the fjord boat fully fitted out in the anchorage, on a page of her own. A north view sets its own weather
  // and sky (calm and none unless it names them), so the order does not matter.
  ...(NORTH ? [
    ['north-arrival-helm', 'helm', { region: 'north', arrival: true, q: 'hour=11&mute=1' }],
    ['kelp-sound-dive', 'dive', { region: 'north', ...NORTH.kelp, hour: 11, q: 'hour=11&mute=1' }],
    ['fjord-walls-helm', 'helm', { region: 'north', ...NORTH.walls, hour: 11, q: 'hour=11&mute=1' }],
    ['ice-wall-helm', 'helm', { region: 'north', ...NORTH.ice, hour: 11, q: 'hour=11&mute=1' }],
    ['town-boats-near-helm', 'helm', { region: 'north', ...NORTH.harbour, day: 2, hour: 10.5, near2: true, q: 'hour=11&mute=1' }],
    ['aurora-night-helm', 'helm', { region: 'north', ...NORTH.herring, hour: 23, sky: 'aurora', q: 'hour=11&mute=1' }],
    ['snow-squall-helm', 'helm', { region: 'north', ...NORTH.squall, hour: 4.5, wx: 'squall', q: 'hour=11&mute=1' }],
    // Task 3.6 (second pass): Ravenhithe at noon and at dusk, walking in the yard before the hall with its people built round you
    // (people: until every townsperson is built); under a berg (berg: a diver at 14 m beside the biggest berg out in the fjord, as
    // tests/region/north-ice-shots.mjs's berg-under, its near model built); the Herring Grounds with the humpbacks lunging (whales: a
    // bubble net forced and stepped to the lunge, the boat turned to it); the pack ice at the helm in the open lead 5.6 km up the fjord
    // (pack: as north-pack-shots.mjs's pack-lead, the tiles near her built); the voyage's landfall signs (signs: held at sea 3.5 km
    // outside the north's ring with the package fetched and warmed, ice drifting from land forced and turned to; measured in the open
    // sea, against the north's budget) and its landfall (anchored in Ravenhithe's anchorage, the voyage's waypoint, at 10 h).
    ['ravenhithe-noon-walk', 'walk', { region: 'north', ...NORTH.town, hour: 12, people: true, q: 'hour=11&mute=1' }],
    ['ravenhithe-dusk-walk', 'walk', { region: 'north', ...NORTH.town, hour: 19, people: true, q: 'hour=11&mute=1' }],
    ['under-berg-dive', 'dive', { region: 'north', ...NORTH.harbour, y: -14, hour: 11, berg: true, q: 'hour=11&mute=1' }],
    ['herring-humpbacks-helm', 'helm', { region: 'north', ...NORTH.herring, hour: 10, whales: true, q: 'hour=11&mute=1' }],
    ['pack-lead-helm', 'helm', { region: 'north', ...NORTH.harbour, hour: 11, pack: true, q: 'hour=11&mute=1' }],
    ['voyage-landfall-helm', 'helm', { region: 'north', ...NORTH.harbour, hour: 10, anchor: true, q: 'hour=11&mute=1' }],
    ['fjordboat-helm-full', 'helm', { region: 'north', ...NORTH.harbour, hour: 11, q: 'yard=fjordboatfull&deck=full&hour=11&mute=1' }],
    ['voyage-signs-helm', 'helm', { region: 'north', signs: true, hour: 10, q: 'hour=10&mute=1' }],   // a page of its own: measured before the crossing
  ] : []),
  ...EXTRA,
].filter((v) => !!v[2].region === REGIONS).filter((v) => !only || only.split(',').includes(v[0]));
if (args.includes('--list')) { console.log(JSON.stringify(VIEWS.map((v) => [v[0], v[2].q || '']))); process.exit(0); }
const rows = [];
for (const [name, kind, a0] of VIEWS) {
  const a = { ...a0, detailN: NTOP, byCalls: BYCALLS };
  await pageFor(a0.q);
  const r = await h.ev(async ([kind, a]) => {
    const tw = window.__tw, W = tw.world, B = tw.boat, P = tw.player;
    const { ONE } = await import('/places.js');
    if (ONE && a.region && a.region !== 'open' && a.region !== 'test') {   // the one connected sea: the boat is put there and the shore's package comes as she nears it
      const PK = (await import(`/regions/${a.region}/region.js`)).default, p = a.x != null ? a : PK.approaches[0], I = PK.atlas.islands[0], L = tw.regionLoader;
      tw.weather.force('calm', { instant: true }); P.setMode('helm'); await L.prefetch('home', p.x, p.z); B.position.set(p.x, 0, p.z); B.speed = 0; B.heading = Math.atan2(I.x - p.x, I.z - p.z);
      for (let i = 0; i < 40 || (i < 1500 && !L.ready('home', p.x, p.z)); i++) { tw.advance(1 / 30); await new Promise((res) => setTimeout(res, 0)); }
      if (a.signs) { const O = await import('/origin.js'); window.__perfStage = [p.x + O.ORIGIN.x, p.z + O.ORIGIN.z]; }
      if (a.arrival) { tw.cam.reset(B.heading); tw.cam.settle(); }
    } else if (a.region) {   // cross to the region as tests/region/crossing.mjs does: carried over the rings, one 1/30 s step a frame
      const O = await import('/origin.js'), Rg = await import('/region.js'), { ringOf } = await import('/regions/loader.js');
      const TEST = (await import('/regions/test/region.js')).default, HOME = (await import('/regions/home/region.js')).default, hring = ringOf(HOME);
      const tick = () => new Promise((res) => setTimeout(res, 0));
      const g = () => [B.position.x + O.ORIGIN.x, B.position.z + O.ORIGIN.z];
      const frame = () => tw.advance(1 / 30);
      const carry = async (gx, gz, stepM, until, max) => { for (let i = 0; i < max && !until(); i++) { const [x, z] = g(), d = Math.hypot(gx - x, gz - z), k = Math.min(1, stepM / d); B.position.x += (gx - x) * k; B.position.z += (gz - z) * k; B.speed = 4; frame(); await tick(); } return until(); };
      tw.weather.force('calm', { instant: true }); P.setMode('helm'); B.heading = 1.57;
      if (Rg.REGION.id === 'home' && a.region !== 'home') {
        B.position.set(hring - 900, 0, -1500); await carry(hring + 1500, -1500, 100, () => Rg.REGION.id === 'open', 60);
        for (let i = 0; i < 20; i++) frame();
        for (let i = 0; i < 400 && W.disposer.pending; i++) { frame(); await tick(); }
      }
      if (a.region === 'test' && Rg.REGION.id !== 'test') {
        await carry(TEST.at.x - 15000, TEST.at.z, 2000, () => Math.hypot(g()[0] - TEST.at.x, g()[1] - TEST.at.z) < 15500, 200);
        for (let i = 0; i < 40; i++) { frame(); await tick(); }   // the warm list finishes at sea
        await carry(TEST.at.x, TEST.at.z, 300, () => Rg.REGION.id === 'test', 80);
        if (!a.arrival) for (let i = 0; i < 5; i++) { frame(); await tick(); }
      }
      if (a.region !== 'test' && a.region !== 'open' && Rg.REGION.id !== a.region) {   // Phase 12 (3.4): any other region, e.g. the far coral chain
        const PK = (await import(`/regions/${a.region}/region.js`)).default, ring = ringOf(PK), L = tw.regionLoader, near = (r) => Math.hypot(g()[0] - PK.at.x, g()[1] - PK.at.z) < r;
        const l = Math.hypot(PK.at.x, PK.at.z), ux = PK.at.x / l, uz = PK.at.z / l, stage = ring + 3500;
        B.heading = Math.atan2(ux, uz);
        if (Rg.REGION.id === 'home') {   // out over the home ring on the side facing the region, so the voyage never crosses home again
          B.position.set(ux * (hring - 900), 0, uz * (hring - 900)); await carry(ux * (hring + 1500), uz * (hring + 1500), 100, () => Rg.REGION.id === 'open', 60);
          for (let i = 0; i < 20; i++) frame();
          for (let i = 0; i < 400 && W.disposer.pending; i++) { frame(); await tick(); }
        }
        await carry(PK.at.x - ux * stage, PK.at.z - uz * stage, 2000, () => near(stage + 500), 200);
        for (let i = 0; i < 40 || (i < 1500 && !(L.regions.get(a.region).status === 'ready' && L.state === 'sea')); i++) { frame(); await tick(); }   // fetched and warmed at sea
        if (a.signs) window.__perfStage = [PK.at.x - ux * stage, PK.at.z - uz * stage];   // Phase 13 (3.6): the voyage's landfall signs, held here
        else await carry(PK.at.x, PK.at.z, 300, () => Rg.REGION.id === a.region, 80);
        if (!a.arrival) for (let i = 0; i < 5; i++) { frame(); await tick(); }
      }
      if (Rg.REGION.id !== a.region && !a.signs) throw new Error(`The boat did not reach the ${a.region} region (it is in ${Rg.REGION.id}).`);
      if (a.arrival) { B.speed = 0; tw.cam.reset(B.heading); tw.cam.settle(); }
    }

    const { ISLANDS } = await import('/atlas.js');
    if (a.day != null) tw.state.g.day = a.day;   // Phase 13 (3.6): the game day, for the town boats near (day 2 is calm, so the rower is out)
    if (a.hour != null) tw.state.g.time = (a.hour % 24) / 24 * 1200;   // state.js: a day is 1200 s
    if (a.region === 'north') { tw.weather.force(a.wx || 'calm', { instant: true }); tw.events.forceSky(a.sky || null); }   // Phase 13 (3.6): each north view's own weather and sky
    if (a.wx && a.region !== 'north') tw.weather.force(a.wx, { instant: true });   // cost.mjs's storm and calm views
    let x, z, yaw;
    if (a.spawn) { x = W.spawn?.x ?? B.position.x; z = W.spawn?.z ?? B.position.z; yaw = null; }
    else if (a.town) {   // a spot in Gullhaven (town.js layout); with off, that far out along the quay line, looking back at it
      const L = tw.town.layout || tw.town.computeLayout(), q = L.spots[a.town], r = L.spots.quayRoot, dx = q.x - r.x, dz = q.z - r.z, l = Math.hypot(dx, dz) || 1, o = a.off || 0;
      x = q.x + dx / l * o; z = q.z + dz / l * o; yaw = o ? Math.atan2(-dx, -dz) : Math.atan2(L.ax, L.az) + 2.4;
    } else if (a.island) {
      const I = ISLANDS.find((q) => q.id === a.island), dx = -I.x, dz = -I.z, l = Math.hypot(dx, dz) || 1, d = I.r + 300;
      x = I.x + dx / l * d; z = I.z + dz / l * d; yaw = Math.atan2(I.x - x, I.z - z);
    } else if (a.signs) { const O = await import('/origin.js'), [gx, gz] = window.__perfStage; x = gx - O.ORIGIN.x; z = gz - O.ORIGIN.z; yaw = B.heading; }
    else if (a.berg || a.pack) {   // Phase 13 (3.6): placed from the ice as it is now (the bergs drift and the pack sways with the clock)
      const I = tw.regionLoader.regions.get('north').sys.ice; tw.advance(1 / 30);   // (the bergs' places at this view's hour, not the last view's)
      if (a.berg) {   // the biggest berg out in the fjord, not on the Sill; the diver 14 m down off its side (north-ice-shots.mjs berg-under)
        const b = I.bergs.filter((q) => !q.grounded && q.s > 1200 && q.s < 5500 && q.m > 0.5).map((q) => ({ q, L: I.clock.spec(q.k).L })).sort((p, q) => q.L * q.q.m - p.L * p.q.m)[0];
        window.__perfBerg = b.q; x = b.q.x - 26 - b.L * b.q.m * 0.6; z = b.q.z + 8; yaw = Math.atan2(b.q.x - x, b.q.z - z);
      } else {   // in the open lead 5.6 km up the fjord, looking on up it (north-pack-shots.mjs pack-lead)
        const K = I.pack.plan, c = K.F.at(5600, K.leadU(5600)), c2 = K.F.at(5630, K.leadU(5630));
        x = c.x; z = c.z; yaw = Math.atan2(c2.x - x, c2.z - z);
      }
    } else if (a.lookX != null) { x = a.x; z = a.z; yaw = Math.atan2(a.lookX - x, a.lookZ - z); }
    else { x = a.x; z = a.z; yaw = a.yaw; }
    if (a.arrival) { /* measured where the loader put the boat, the frame after arriving */ }
    else if (kind === 'helm') {
      if (x != null) { B.position.set(x, 0, z); if (yaw != null) B.heading = yaw; }
      B.speed = 0; P.setMode('helm');
      tw.advance(4); tw.cam.reset(B.heading); tw.cam.settle();
    } else if (kind === 'walk') {
      const D = W.dock, here = x != null;
      if (here) B.position.set(x + 40, 0, z + 40);
      P.setMode('walk', here ? { x, z, facing: yaw ?? Math.PI } : { x: D.x, z: D.zroot - 8, facing: Math.PI });
      tw.advance(4); tw.cam.reset(here ? yaw ?? Math.PI : Math.PI); tw.cam.settle();
    } else {
      if (a.reef) { x = W.reef.x; z = W.reef.z; yaw = 0.8; }
      B.position.set(x - 4, 0, z); B.speed = 0;
      P.setMode('dive', { x, z, y: a.y ?? undefined, facing: yaw });
      tw.advance(1); tw.cam.reset(yaw); tw.cam.settle();
    }
    if (!a.arrival) tw.advance(kind === 'dive' ? 0.2 : 1);
    // let streaming settle (terrain tiles and islands build inside a per-step time budget) so step() is timed steady.
    // Dive views keep the diver where they are while waiting: freeze the player by re-placing it each second.
    for (let k = 0, calm = 0; !a.arrival && k < 60 && calm < 4; k++) {
      calm = W.stats.tiles.queued > 0 || W.stats.tiles.buildMs > 0.05 || W.stats.islands.loading ? 0 : calm + 1;
      const px = P.position.x, py = P.position.y, pz = P.position.z, m = P.mode;
      tw.advance(0.5);
      if (kind === 'dive' && m === 'dive') { P.position.set(px, py, pz); }
    }
    if (a.near2) {   // Phase 12 (3.4): at the helm 60 m off the two village outriggers nearest each other now, until both are full models
      const sys = tw.regionLoader.regions.get(a.region).sys.parts.boats;
      let pr = null;
      const bs = sys.boats; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const d = Math.hypot(bs[i].x - bs[j].x, bs[i].z - bs[j].z); if (!pr || d < pr.d) pr = { d, p: bs[i], q: bs[j] }; }
      const mx = (pr.p.x + pr.q.x) / 2, mz = (pr.p.z + pr.q.z) / 2, dx = pr.q.x - pr.p.x, dz = pr.q.z - pr.p.z, l = Math.hypot(dx, dz) || 1;
      B.position.set(mx - dz / l * 60, 0, mz + dx / l * 60); B.heading = Math.atan2(mx - B.position.x, mz - B.position.z); B.speed = 0;
      tw.cam.reset(B.heading); tw.cam.settle();
      for (let k = 0; k < 120 && sys.boats.filter((b) => b.near).length < 2; k++) { tw.advance(1 / 30); B.position.set(mx - dz / l * 60, 0, mz + dx / l * 60); tw.cam.reset(B.heading); tw.cam.settle(); }
      window.__perfNear = sys.boats.filter((b) => b.near).length;
    }
    if (a.people) {   // Phase 13 (3.6): until Ravenhithe's people are built (they build near the camera, a ledger step at a time); the walker held
      const T = tw.regionLoader.regions.get('north').sys.parts.town, px = P.position.x, pz = P.position.z;
      for (let k = 0; k < 600 && !T.people.every((q) => q.built); k++) { tw.advance(1 / 30); P.position.x = px; P.position.z = pz; }
      tw.advance(0.5); window.__perfTown = { built: T.people.filter((q) => q.built).length, drawn: T.people.filter((q) => q.visible).length, of: T.people.length };
    }
    if (a.berg) {   // its near model built, the diver held off its side
      const I = tw.regionLoader.regions.get('north').sys.ice, px = P.position.x, py = P.position.y, pz = P.position.z;
      for (let k = 0; k < 300 && !I.bergs.some((q) => q.near); k++) { tw.advance(1 / 30); P.position.set(px, py, pz); }
      const b = window.__perfBerg; tw.cam.reset(Math.atan2(b.x - px, b.z - pz), -0.32); tw.cam.settle();
      window.__perfBergs = { near: I.bergs.filter((q) => q.near).length, nearest: Math.round(Math.min(...I.bergs.map((q) => Math.hypot(q.x - px, q.z - pz)))), depth: +py.toFixed(1) };
    }
    if (a.pack) {   // the pack's tiles near her built (the ledger's slices, as in play)
      const p = tw.regionLoader.regions.get('north').sys.ice.pack, bx = B.position.x, bz = B.position.z, hd = B.heading;
      for (let k = 0; k < 600 && !(p.floes && p.tiles.every((t) => t.far || t.d > 9000) && p.tiles.filter((t) => t.d < 420).every((t) => t.near)); k++) { tw.advance(0.1); B.position.set(bx, 0, bz); B.heading = hd; B.speed = 0; }
      tw.cam.reset(hd); tw.cam.settle(); tw.advance(0.1);
      window.__perfPack = { near: p.tiles.filter((t) => t.nearOn).length, far: p.tiles.filter((t) => t.visible && !t.nearOn).length, drag: +p.drag.toFixed(2) };
    }
    if (a.whales) {   // the humpbacks' bubble net forced, stepped to the lunge (its own clock, T 16.5 s), the boat held and turned to it
      tw.encounters.stop(); tw.encounters.force('bubblenet');
      const bx = B.position.x, bz = B.position.z;
      for (let k = 0; k < 800; k++) { const e = tw.encounters.get('bubblenet'); if (!e || (e.debug.T ?? 1e9) >= 16.5) break; tw.advance(0.1); B.position.set(bx, 0, bz); B.speed = 0; }
      const e = tw.encounters.get('bubblenet'), d = e && e.debug;
      if (d) { B.heading = Math.atan2(d.x - bx, d.z - bz); tw.cam.reset(B.heading); tw.cam.settle(); }
      window.__perfWhales = d ? { T: +d.T.toFixed(1), lunging: d.whales.filter((w) => w.lunging).length, dist: Math.round(Math.hypot(d.x - bx, d.z - bz)) } : null;
    }
    if (a.signs) {   // ice drifting from land, the voyage's landfall sign, forced and turned to
      tw.encounters.stop(); let f = false;   // (the land out here is the known regions' islands, fetched once asked for: encounters.js landIslands)
      for (let k = 0; k < 40 && !f; k++) { tw.encounters.conditions(); tw.advance(0.2); await new Promise((res) => setTimeout(res, 25)); f = tw.encounters.force('bergybits'); }
      tw.advance(2);
      let m = null; tw.scene.traverse((q) => { if (!m && q.name === 'encounter-bergybits' && q.visible !== false) m = q; });
      if (m && m.count) { const e = m.instanceMatrix.array, w = Math.atan2(e[12] - B.position.x, e[14] - B.position.z); B.heading = w; tw.cam.reset(w); tw.cam.settle(); }
      window.__perfSigns = { forced: !!f, active: tw.encounters.seaActive().slice(), region: (await import('/region.js')).REGION.id, bits: m ? m.count : 0 };
    }
    if (a.anchor) {   // the voyage's landfall: anchored at the waypoint, Ravenhithe's anchorage
      window.__perfAnchor = B.setAnchor ? B.setAnchor(true) : null; tw.advance(1); tw.cam.reset(B.heading); tw.cam.settle();
    }
    if (a.shark) {   // Phase 12 (3.4): a whale shark at the Gate, the diver turned to face it
      tw.encounters.force('whaleshark'); tw.advance(3);
      let m = null; tw.scene.traverse((q) => { if (!m && q.isInstancedMesh && q.name.startsWith('encounter') && q.count >= 1 && q.visible !== false) m = q; });
      if (m) { const e = m.instanceMatrix.array, w = Math.atan2(e[12] - P.position.x, e[14] - P.position.z); tw.cam.reset(w); tw.cam.settle(); }
      window.__perfShark = !!m && !!tw.encounters.get('whaleshark');
    }
    if (!a.arrival) tw.advance(0.1);
    const R = tw.renderer, S = tw.scene, C = tw.camera, DETAILN = a.detailN || 14;
    const pre = (force) => { if (tw.fx && tw.fx.prepass) tw.fx.prepass(force); };   // the mirrored pass and the far shadow layer, as the frame loop draws them before the scene
    pre(true); R.render(S, C); window.__perfAcc = {}; pre(true); R.render(S, C);
    const acc = window.__perfAcc; window.__perfAcc = null;
    const top = Object.entries(acc).sort((p, q) => (a.byCalls ? q[1][0] - p[1][0] : q[1][1] - p[1][1])).slice(0, DETAILN).map(([k, v]) => `${k}: ${v[0]}c ${Math.round(v[1] / 1000)}k${v[2] ? ` (${v[2]} inst)` : ''}`);
    const pos = [Math.round(P.position.x), Math.round(P.position.y * 10) / 10, Math.round(P.position.z)], mode = P.mode, info = { calls: R.info.render.calls, tris: R.info.render.triangles };
    let shadowCalls = 0, shadowTris = 0, reflCalls = 0, reflTris = 0, farCalls = 0, farTris = 0;
    for (const [k, v] of Object.entries(acc)) {
      if (k.startsWith('shadow')) { shadowCalls += v[0]; shadowTris += v[1]; }
      else if (k.startsWith('reflect')) { reflCalls += v[0]; reflTris += v[1]; }
      else if (k.startsWith('far')) { farCalls += v[0]; farTris += v[1]; }
    }
    // three r160 resets renderer.info AFTER the shadow map pass, so info.render holds the main pass only; add the shadow pass, the mirrored pass and the far shadow layer.
    const extra = a.near2 ? { nearBoats: window.__perfNear } : a.shark ? { whaleShark: window.__perfShark } : {};
    if (a.people) extra.people = window.__perfTown;   // Phase 13 (3.6): what each second-pass view had in it
    if (a.berg) extra.bergs = window.__perfBergs;
    if (a.pack) extra.pack = window.__perfPack;
    if (a.whales) extra.whales = window.__perfWhales;
    if (a.signs) extra.signs = window.__perfSigns;
    if (a.anchor) extra.anchor = window.__perfAnchor;
    if (a.sky) extra.aurora = +(tw.events.debug && tw.events.debug.skyNow ? tw.events.debug.skyNow.aurora : NaN).toFixed(2);   // Phase 13 (3.6): the lights are up
    if (a.wx) { const w = tw.weather.state; extra.snow = +(+w.snow).toFixed(2); extra.rain = +(+(w.rain ?? NaN)).toFixed(2); }   // and the squall falls as snow
    extra.textures = R.info.memory.textures; extra.geometries = R.info.memory.geometries;
    return { ...extra, calls: info.calls + shadowCalls + reflCalls + farCalls, tris: info.tris + shadowTris + reflTris + farTris, mainCalls: info.calls, mainTris: info.tris, shadowCalls, shadowTris, reflCalls, reflTris, farCalls, farTris, mode, pos, top };
  }, [kind, a]);
  // screenshot of exactly the measured state (the frame loop is frozen), then time step(): median of 3 runs of 20 steps
  if (SHOTS) await h.page.screenshot({ path: `${ROOT}p3shots/perf/${label}-${name}.png` });
  r.stepMs = await h.ev(() => {
    const tw = window.__tw, runs = [];
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); tw.advance(20 / 30); runs.push((performance.now() - t0) / 20); }
    return runs.sort((p, q) => p - q)[1];
  });
  if (COST) Object.assign(r, await h.ev(() => { window.gc?.(); window.gc?.(); return { programs: window.__tw.renderer.info.programs.length, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) }; }));
  r.region = a0.region || 'home'; r.budget = { ...BUDGET, ...(REGION_BUDGET[r.region] || {}) };
  rows.push({ name, ...r });
  console.log(`${name.padEnd(16)} ${String(r.tris).padStart(9)} tris ${String(r.calls).padStart(4)} calls ${String(r.textures).padStart(3)} tex (main ${Math.round(r.mainTris / 1000)}k/${r.mainCalls}c, shadow ${Math.round(r.shadowTris / 1000)}k/${r.shadowCalls}c, mirror ${Math.round(r.reflTris / 1000)}k/${r.reflCalls}c, far shadow ${Math.round(r.farTris / 1000)}k/${r.farCalls}c)  step ${r.stepMs.toFixed(2)} ms  ${r.mode} ${r.pos}`);
  const seen = ['people', 'bergs', 'pack', 'whales', 'signs', 'anchor', 'nearBoats'].filter((k) => r[k] !== undefined).map((k) => `${k} ${JSON.stringify(r[k])}`);
  if (seen.length) console.log('     ' + seen.join('  '));   // Phase 13 (3.6): what the view had in it
  if (DETAIL) for (const l of r.top) console.log('     ' + l);
}
mkdirSync(`${ROOT}tests/perf/out`, { recursive: true });
writeFileSync(`${ROOT}tests/perf/out/${label}.json`, JSON.stringify(rows, null, 1));
if (h) { errors.push(...h.errors); await h.close(); }
const over = rows.filter((r) => r.tris > (r.budget || BUDGET).tris || r.calls > (r.budget || BUDGET).calls);
if (REGIONS) console.log('region budgets:', JSON.stringify({ all: BUDGET, ...REGION_BUDGET }));
console.log(over.length ? `budget: OVER in ${over.map((r) => `${r.name} (${(r.tris / 1e6).toFixed(3)} M tris, ${r.calls} calls; limit ${((r.budget || BUDGET).tris / 1e6)} M, ${(r.budget || BUDGET).calls})`).join(', ')}`
  : `budget: every view within ${BUDGET.tris / 1e6} M triangles and ${BUDGET.calls} calls`);
if (over.length) process.exitCode = 1;
console.log(errors.length ? errors.slice(0, 20).join('\n') : 'no console errors');
