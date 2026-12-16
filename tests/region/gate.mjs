// The region gate (Phase 11, task 2.2; regiongate.js). Away from home no home-bound module acts and nothing at home answers.
//   node --import ./tests/zone/on-index.mjs tests/region/gate.mjs            (one headless browser, about a minute)
//   node --import ./tests/zone/on-index.mjs tests/region/gate.mjs --static   (the node part only)
// 1. Static, over index.html: every home-bound module (regions/modules.js) whose per-frame method step(), view() or frame()
//    calls is registered with homeBound(), and every registration names a home-bound module.
// 2. The game, headless: at home the probes answer (an interactable, a map place, the Key's obstacles and boxes, groundAt,
//    walkHeight, the dock's berth, the dock deck, the Key anchors). Then region.js setRegion() moves to a dummy region and the
//    game steps: no home-bound module's method runs, every probe is silent, the Key's anchors read null, the home islands
//    unload, the home E layers step aside. Back home, every probe answers as before and the modules run again.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODULES } from '../../regions/modules.js';
import { ROOT } from './graph.mjs';

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : ' ' + why}`); };
const homeBoundFile = (f) => MODULES[f]?.[0] === 'home-bound';

// ---- 1. static: the loop's calls against the registrations ----------------------------------------------------------------
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const fileOf = new Map();   // factory name -> module file
for (const m of html.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/([^']+\.js)'/g)) for (const n of m[1].split(',')) { const k = n.trim().split(/\s+as\s+/).pop(); if (k) fileOf.set(k, m[2]); }
const varFile = new Map();  // variable -> module file
for (const m of html.matchAll(/(?:const|let)?\s*\b([A-Za-z_]\w*)\s*=\s*(?:homeBound\('[^']+',\s*)?(create\w+)\(/g)) if (fileOf.has(m[2])) varFile.set(m[1], fileOf.get(m[2]));
const registered = new Map();   // variable (or 'living.fall' ...) -> file
for (const m of html.matchAll(/homeBound\('([^']+)',\s*([A-Za-z_]\w*)\b(?!\()/g)) registered.set(m[2], m[1]);
for (const m of html.matchAll(/\b([A-Za-z_]\w*)\s*[=:]\s*homeBound\('([^']+)'/g)) registered.set(m[1], m[2]);
// the async ones: people (villagers.js), living.fall, living.settlers, traders, regatta
for (const [v, f] of [['people', 'villagers.js'], ['traders', 'traders.js'], ['regatta', 'regatta.js']]) if (!varFile.has(v)) varFile.set(v, f);
const body = (name) => { const i = html.indexOf(`function ${name}(`); let d = 0, j = html.indexOf('{', i); const s = j; for (; j < html.length; j++) { if (html[j] === '{') d++; else if (html[j] === '}' && --d === 0) break; } return html.slice(s, j); };
const loop = ['step', 'view', 'frame'].map(body).join('\n'), stepView = ['step', 'view'].map(body).join('\n');
const calls = new Map();   // variable -> methods called per frame
for (const m of loop.matchAll(/\b([A-Za-z_]\w*)(?:\.(fall|settlers))?\.(update|updateCorals|afterSky|warmCloudyAt)\(/g)) {
  const v = m[2] ? `${m[1]}.${m[2]}` : m[1]; if (!calls.has(v)) calls.set(v, new Set()); calls.get(v).add(m[3]);
}
const fileOfCall = (v) => (v === 'living.fall' ? 'whalefall.js' : v === 'living.settlers' ? 'settlers.js' : v === 'reefSites' ? null : varFile.get(v));
const missing = [];
for (const [v, ms] of calls) {
  if (v === 'reefSites') { if (![...registered].some(([rv, f]) => rv === 'reefSites' && f === 'corals.js')) missing.push('reefSites.updateCorals (corals.js)'); continue; }
  const f = fileOfCall(v); if (!f || !homeBoundFile(f)) continue;
  const reg = v.startsWith('living.') ? [...registered.values()].includes(f) : registered.get(v) === f;
  if (!reg) missing.push(`${v} (${f}: ${[...ms].join(', ')})`);
}
ok(`every home-bound module the loop calls is gated (${[...calls.keys()].filter((v) => homeBoundFile(fileOfCall(v) || (v === 'reefSites' ? 'corals.js' : ''))).length} of ${calls.size} loop calls)`, !missing.length, `not gated: ${missing.join('; ')}`);
const wrongClass = [...registered.values()].filter((f) => !homeBoundFile(f));
ok('every registration names a home-bound module', !wrongClass.length, wrongClass.join(', '));
// advance() steps step() (and view()) only; the modules frame() alone calls are not stepped by the test
const frameOnly = new Set([...calls.keys()].filter((v) => !new RegExp(`\\b${v.replace('.', '\\.')}\\.\\w+\\(`).test(stepView)).map((v) => fileOfCall(v)).filter(Boolean));

if (process.argv.includes('--static')) { console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0); }

// ---- 2. the game -----------------------------------------------------------------------------------------------------------
const { open } = await import('../zone/harness.mjs');
const h = await open('index.html', '', {});
await h.page.waitForTimeout(1500);
await h.page.waitForFunction(() => window.__tw.people && window.__tw.whalefall && window.__tw.traders && window.__tw.regatta, null, { timeout: 60000 }).catch(() => {});
const R = await h.ev(async () => {
  const tw = window.__tw, out = {};
  const G = await import('./regiongate.js'), Rg = await import('./region.js');
  const btn = (txt) => [...document.querySelectorAll('button')].find((b) => b.offsetParent && b.textContent.trim().startsWith(txt));
  btn('New game')?.click(); document.querySelector('.twk [data-act="done"]')?.click(); tw.advance(0.5);
  const S = tw.state, W = tw.world;
  out.paused = S.paused;
  out.list = G.homeBoundList();
  const ranOf = () => Object.fromEntries(Object.entries(G.gateStats().modules).map(([f, s]) => [f, s.ran]));
  const skippedOf = () => Object.fromEntries(Object.entries(G.gateStats().modules).map(([f, s]) => [f, s.skipped]));
  // probes, at fixed home places
  const mk = S.interactables.find((i) => i.id === 'market');
  const hut = W.hut, dock = W.dock, ob = W.obstacles.find((o) => o.r > 0.3), bx = W.boxes.find((b) => b.hut);
  const deckP = { x: dock.x, z: (dock.zroot + dock.zend) / 2 };
  const P = { mk: { x: mk.x, z: mk.z }, hut: { x: hut.x, z: hut.z }, ob: { x: ob.x, z: ob.z }, bx: { x: bx.x, z: bx.z }, deck: deckP };
  // a camera solid near home (the reef, the wreck, a ruin): the first grid point where cam.solidAt answers
  let solid = null;
  for (const c of [W.wreck, W.reef, hut]) { if (solid) break; for (let i = -12; i <= 12 && !solid; i++) for (let j = -12; j <= 12 && !solid; j++) for (const y of [-12, -8, -4, -1]) { const x = c.x + i * 2, z = c.z + j * 2; if (tw.cam.solidAt(x, c.y != null ? c.y + y + 10 : y, z)) { solid = { x, y: c.y != null ? c.y + y + 10 : y, z }; break; } } }
  const probe = () => ({
    interact: (S.nearestInteractable(P.mk.x, P.mk.z) || {}).id || null,
    mapPlaces: tw.map.features.places.length,
    obstacles: W.obstaclesNear(P.ob.x, P.ob.z, 1).length, boxes: W.boxesNear(P.bx.x, P.bx.z, 1).length,
    ground: W.groundAt(P.hut.x, P.hut.z), walk: W.walkHeight(P.deck.x, P.deck.z),
    homeBerth: tw.docking.berths().some((b) => /^home/.test(b.id) || /Driftwood/.test(b.name || '')),
    anchors: ['dock', 'dockDeck', 'hut', 'fire', 'palms', 'reef'].filter((k) => W[k] != null).length,
    lists: W.obstacles.length + W.boxes.length,
    loadedIslands: W._islands.list.filter((E) => E.state === 'loaded' || E.state === 'loading').length,
    solid: solid ? tw.cam.solidAt(solid.x, solid.y, solid.z) : null,
  });
  const mapNow = () => { for (let i = 0; i < 4; i++) { tw.advance(0.2); tw.map.update(1.6); } };   // map.js re-reads its places every 5 s of frame()
  tw.player.setMode('walk', { x: P.mk.x, z: P.mk.z }); tw.advance(0.5); mapNow();   // the home probes, standing at the market
  out.homeBefore = probe(); out.solidProbe = solid;
  // an atlas island loaded near the boat, so leaving home has something to unload: sail her to the nearest one (up to 40 s)
  { const near = W._islands.list.slice().sort((a, b) => Math.hypot(a.I.x, a.I.z) - Math.hypot(b.I.x, b.I.z))[0];
    if (near) { const a = Math.atan2(-near.I.x, -near.I.z); tw.boat.position.set(near.I.x + Math.sin(a) * (near.I.r + 300), 0, near.I.z + Math.cos(a) * (near.I.r + 300)); tw.boat.speed = 0; tw.player.setMode('helm');
      for (let i = 0; i < 80 && !W._islands.list.some((E) => E.state === 'loaded'); i++) tw.advance(0.5);
      out.isleLoaded = W._islands.list.filter((E) => E.state === 'loaded').map((E) => E.I.id); } }
  // away: a dummy region (the package contract's minimum)
  const ran0 = ranOf(), sk0 = skippedOf(), reads0 = G.gateStats().anchorReadsAway, lay0 = G.gateStats().layersSteppedAside;
  G.gateStats().who = {};
  const HOME = Rg.current();
  const DUMMY = { id: 'gate-test', name: 'A test sea', version: 1, at: { x: 98304, z: -40960 }, half: 8000,
    atlas: { islands: [], zones: [], climate: HOME.atlas.climate, wrecks: [] }, kinds: {}, seabed: null, look: null, life: null, people: null,
    story: null, discs: null, recipes: null, approaches: [], systems: async () => ({ install: () => ({ update() {}, hide() {}, dispose() {} }) }), warm: () => [] };
  Rg.setRegion(DUMMY);
  out.atHomeAway = G.atHome();
  tw.advance(0.5); out.loadedAway = W._islands.list.filter((E) => E.state === 'loaded' || E.state === 'loading').length;   // with the focus still by that island
  tw.player.setMode('walk', { x: P.mk.x, z: P.mk.z }); tw.advance(0.5);   // standing where the market was
  mapNow();
  out.away = probe();
  out.promptAway = tw.player.prompt;
  const ran1 = ranOf(), sk1 = skippedOf();
  out.ranAway = Object.entries(ran1).filter(([f, n]) => n !== ran0[f]).map(([f, n]) => `${f} +${n - ran0[f]}`);
  out.skippedAway = Object.entries(sk1).filter(([f, n]) => n > sk0[f]).length;
  out.skippedNone = Object.entries(sk1).filter(([f, n]) => n === sk0[f]).map(([f]) => f);
  out.readsAway = G.gateStats().anchorReadsAway - reads0; out.who = G.gateStats().who; G.gateStats().who = null;
  out.layersAway = G.gateStats().layersSteppedAside - lay0;
  out.hiddenAway = out.list.filter((m) => m.visual).length;
  // back home
  Rg.setRegion(HOME);
  tw.player.setMode('walk', { x: P.mk.x, z: P.mk.z }); tw.advance(0.5); mapNow();
  out.homeAfter = probe();
  const ran2 = ranOf();
  out.ranBack = Object.entries(ran2).filter(([f, n]) => n > ran1[f]).length;
  out.modules = Object.keys(ran2).length;
  return out;
});

console.log(`registered home-bound modules: ${R.list.length}; hidden by group/root/hide(): ${R.list.filter((m) => m.visual).length}; no handle: ${R.list.filter((m) => !m.visual).map((m) => m.file).join(' ')}`);
console.log(`never called in the away steps (no verdict): ${R.skippedNone.join(' ') || 'none'}`);
console.log('home  ', JSON.stringify(R.homeBefore));
console.log('away  ', JSON.stringify(R.away));
console.log('back  ', JSON.stringify(R.homeAfter));
const A = R.away, H0 = R.homeBefore, H1 = R.homeAfter;
ok('the game started (not paused)', R.paused === false);
ok('at home the probes answer (market, map, obstacle, box, berth, anchors, Key land)', H0.interact === 'market' && H0.mapPlaces > 0 && H0.obstacles > 0 && H0.boxes > 0 && H0.homeBerth && H0.anchors === 6 && H0.ground > 0 && H0.walk > 0.5);
ok('regiongate.atHome() is false in the dummy region', R.atHomeAway === false);
ok('away: no home-bound module method ran', R.ranAway.length === 0, R.ranAway.join(', '));
ok(`away: the loop's calls were skipped (${R.skippedAway} of ${R.modules} modules; the rest are frame()-only: ${[...frameOnly].filter((f) => homeBoundFile(f)).join(' ')})`, R.skippedNone.every((f) => frameOnly.has(f)), `never called away: ${R.skippedNone.filter((f) => !frameOnly.has(f)).join(', ')}`);
ok('away: no interactable answers at the market', A.interact === null, A.interact);
ok('away: the map shows no home places', A.mapPlaces === 0, `${A.mapPlaces}`);
ok('away: no home obstacle or box answers', A.obstacles === 0 && A.boxes === 0 && A.lists === 0);
ok('away: groundAt and walkHeight answer the open floor, not the Key', A.ground < -50 && A.walk < -50, `${A.ground}, ${A.walk}`);
ok('away: the Key jetty is no berth', !A.homeBerth);
ok('away: the Key anchors read null', A.anchors === 0);
ok(`away: the home islands unloaded (${(R.isleLoaded || []).join(' ') || 'none'} loaded before, the boat still beside it)`, R.loadedAway === 0 && A.loadedIslands === 0, `${R.loadedAway}, ${A.loadedIslands}`);
ok('away: no camera solid answers at home coordinates', R.solidProbe == null || A.solid === false, R.solidProbe ? JSON.stringify(R.solidProbe) : '');
ok('away: the home E and prompt layers stepped aside', R.layersAway > 0, `${R.layersAway}`);
ok('away: no prompt where the market was', !R.promptAway, R.promptAway);
console.log(`(anchor reads away, each answered with null: ${R.readsAway}: ${Object.entries(R.who || {}).map(([k, n]) => `${k.replace(/^\? /, 'the test probe ')} x${n}`).join(', ')}; camera-solid probe: ${R.solidProbe ? 'found' : 'none near home'}; island loaded at home before leaving: ${(R.isleLoaded || []).join(' ') || 'none'})`);
ok('back home: every probe answers as before', ['interact', 'mapPlaces', 'obstacles', 'boxes', 'ground', 'walk', 'homeBerth', 'anchors', 'lists', 'solid'].every((k) => H1[k] === H0[k]),
  ['interact', 'mapPlaces', 'obstacles', 'boxes', 'ground', 'walk', 'homeBerth', 'anchors', 'lists', 'solid'].filter((k) => H1[k] !== H0[k]).map((k) => `${k} ${H0[k]} -> ${H1[k]}`).join(', '));
ok(`back home: the modules run again (${R.ranBack} of ${R.modules})`, R.ranBack + [...frameOnly].filter((f) => homeBoundFile(f)).length >= R.modules);
ok('no console errors', !h.errors.length, h.errors.slice(0, 8).join('\n'));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
