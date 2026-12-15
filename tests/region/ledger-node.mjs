// Node checks for the frame-build ledger (Phase 11 task 1.4, lod.js createBuildLedger / frameBudget).
//   node --import ./tests/zone/on-index.mjs tests/region/ledger-node.mjs
// On a fake clock:
//  - spend: the ledger books what a taker really spent (an overrun step), not its grant; later takers get that much less;
//    a taker that runs inside another is not counted twice; a frame that is spent gives the next takers nothing;
//  - priority by what the player will see: a near taker (the town beside the player, or one in view) keeps its whole ask
//    from far ones still to come and is not refused after world.js over-spent the frame (past the 6 ms
//    over-spend cap only the nearest near taker starts); among far takers the
//    nearer goes first; a far taker's reservation never holds back a near one; in view halves the distance;
//  - starvation: a taker refused 30 frames in a row goes first: the others leave it the floor, which it gets even in a frame
//    already over; while the busy run lasts it goes first every 4th frame;
//  - lazy takers take only when asked; free takers (teleports, loading) are booked outside the rules; a second take with no
//    begin() starts a new frame (tests that call update() in a loop); over() for generators that pace themselves;
// and on the source: every time-sliced builder named in docs/PHASE11.md section 2 takes from frameBudget, and FRAME_WORK and
// sliceMs are gone.
import { readFileSync } from 'fs';
const ROOT = new URL('../../', import.meta.url).pathname;
const { createBuildLedger, frameBudget, REACH, NEAR_M } = await import('../../lod.js');
let bad = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { bad++; console.log('FAIL', m); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;

let T = 0;
const now = () => T;
const work = (L, name, own, ms, opt) => { const g = L.take(name, own, opt); if (g > 0) T += ms; L.spend(name); return g; };   // a taker that runs `ms` if granted

// ── spend: actual, not the grant
{
  const L = createBuildLedger({ now });
  L.begin(6);
  const g = L.take('terrain', 4); ok(g === 4, `terrain asks 4 of 6 and gets 4 (got ${g})`);
  T += 5;   // one step that could not be stopped ran over
  const s = L.spend('terrain'); ok(near(s, 5), `the spend is the 5 ms it used, not the 4 it was given (${s})`);
  ok(near(L.left(), 1), `1 ms left (${L.left()})`);
  const t = L.take('town', 3); ok(near(t, 1), `the town gets what is left, 1 ms (got ${t})`); T += 0.5; L.spend('town');
  const c = L.take('map', 2); ok(c === 0, `the map (far): 0.5 ms left is under the 1 ms floor, so none this frame (got ${c})`); L.spend('map');
  ok(L.stats.takers.map.hungry === 1, 'a refused taker counts a hungry frame');
  // explicit spend and nesting
  L.begin(6);
  L.take('zones', 1.2); T += 0.3;
  L.take('reef:atoll', 3); T += 2; const r = L.spend('reef:atoll');
  T += 0.4; const z = L.spend('zones');
  ok(near(r, 2) && near(z, 0.7), `a taker run inside another is booked once: reef 2, zones 0.7 (got ${r}, ${z})`);
  ok(near(L.spent, 2.7), `frame spend 2.7 (got ${L.spent})`);
  L.spend('map', 1.5); ok(near(L.spent, 4.2), 'spend(name, ms) books a known time');
  // a small own ask has its own floor (the veil asks 0.6)
  L.begin(6); const v = L.take('veil', 0.6); ok(near(v, 0.6), `an ask under the floor is given whole (${v})`); L.spend('veil', 0.6);
  L.begin(6); L.spend('terrain', 5.6); const v2 = L.take('veil', 0.6); ok(v2 === 0, `and nothing when less than it is left (${v2})`); L.spend('veil', 0);
}

// ── priority: what the player will see first
{
  const far = { d: 900 }, close = { d: 50 };
  // the town beside the player runs after the far corals in the frame, but keeps its whole ask from them
  const L = createBuildLedger({ now });
  L.begin(6); work(L, 'corals', 2, 1); L.take('town', 3, close); T += 1; L.spend('town');
  L.begin(6); L.take('terrain', 4.5, true); T += 4.5; L.spend('terrain');
  const c = L.take('corals', 2, far); L.spend('corals', 0);
  const t = L.take('town', 3, close); L.spend('town', 1);
  ok(c === 0, `far corals, earlier in the frame, leave the near town its ask: 6 - 4.5 - 3 < floor, so 0 (got ${c})`);
  ok(near(t, 1.5), `the near town, later in the frame, gets the 1.5 left (got ${t})`);
  // a near taker is never refused, even when world.js has over-spent the frame (as every slicer before the ledger)
  L.begin(6); L.take('islands', 6, true); T += 9; L.spend('islands');
  const c2 = L.take('corals', 2, far); L.spend('corals', 0);
  const t2 = L.take('town', 3, close); L.spend('town', 1);
  ok(c2 === 0 && near(t2, 1), `over-spent frame: far corals 0, the near town its 1 ms floor (got ${c2}, ${t2})`);
  ok(L.stats.takers.town.refused === 0, 'the near town was never refused');
  // over-spend cap: once the frame is capMs (6) past its budget, only the nearest near taker still starts
  {
    const C = createBuildLedger({ now }), quay = { d: 0, seen: true }, shore = { d: 200 };
    C.begin(6); work(C, 'town', 3, 1, quay); work(C, 'island-life', 3, 1, shore);
    C.begin(6); C.take('islands', 6, true); T += 13; C.spend('islands');   // world.js 13 ms: 7 over budget, past the cap
    const il = C.take('island-life', 3, shore); C.spend('island-life', 0);
    const tw = C.take('town', 3, quay); C.spend('town', 1);
    ok(il === 0, `past the cap the further near taker waits a frame (island-life got ${il})`);
    ok(near(tw, 1), `past the cap the nearest near taker still gets its floor, wherever it runs (town got ${tw})`);
    ok(!C.stats.takers.islands.near || C.stats.takers.islands.free, 'a free taker (world.js) is not the nearest the cap keeps');
    C.begin(6); C.take('islands', 6, true); T += 9; C.spend('islands');      // 3 over: under the cap, both near ones start
    const il2 = C.take('island-life', 3, shore); C.spend('island-life', 0);
    ok(near(il2, 1), `under the cap every near taker still gets its floor (island-life got ${il2})`);
    // a near taker capped 30 frames in a row goes first like a starved far one
    let g = 0;
    for (let f = 0; f < 31; f++) { C.begin(6); C.take('islands', 6, true); T += 13; C.spend('islands'); C.take('town', 3, quay); C.spend('town', 0); g = C.take('island-life', 3, shore); C.spend('island-life', 0); }
    ok(near(g, 1) && C.stats.takers['island-life'].firsts === 1, `a near taker capped 30 frames goes first (got ${g})`);
  }
  // among far takers, the nearer one goes first
  const L2 = createBuildLedger({ now });
  L2.begin(6); work(L2, 'reef:atoll', 3, 1); L2.take('map', 3); T += 1; L2.spend('map');   // reef sites at 600 m, the map (5000 m)
  L2.begin(6); L2.take('terrain', 4.5, true); T += 4.5; L2.spend('terrain');
  const m = L2.take('map', 3); L2.spend('map', 0);
  const r = L2.take('reef:atoll', 3, { d: 600 }); L2.spend('reef:atoll', 1);
  ok(m === 0 && near(r, 1.5), `the map waits for the nearer reef (map ${m}, reef ${r})`);
  // and a far taker's reservation does not hold back a near one
  const L3 = createBuildLedger({ now });
  L3.begin(6); work(L3, 'map', 3, 1); L3.take('town', 3, close); T += 1; L3.spend('town');
  L3.begin(6); L3.take('terrain', 4.5, true); T += 4.5; L3.spend('terrain');
  const t3 = L3.take('town', 3, close); L3.spend('town', 1);
  ok(near(t3, 1.5), `the near town ignores the map's floor: it gets 1.5 (got ${t3})`);
  // in view counts as half the distance; no distance means the taker's usual one
  const L4 = createBuildLedger({ now }); L4.begin(6);
  L4.take('town', 3, { d: 700, seen: true }); L4.spend('town', 0); ok(L4.stats.takers.town.near, `700 m off and in view is near (key ${L4.stats.takers.town.key})`);
  L4.take('wrecks', 1.5, { d: 700 }); L4.spend('wrecks', 0); ok(!L4.stats.takers.wrecks.near, '700 m off and not in view is far');
  L4.take('terrain', 4); L4.spend('terrain', 0); L4.take('veil', 0.6); L4.spend('veil', 0); L4.take('reef:cays', 1); L4.spend('reef:cays', 0);
  ok(L4.stats.takers.terrain.near && !L4.stats.takers.veil.near, 'by default the terrain is near and the veil far');
  ok(L4.stats.takers['reef:cays'].key === REACH.reef, 'reef:<zone> takes the usual distance of reef');
  L4.take('newcomer', 1); L4.spend('newcomer', 0); ok(L4.stats.takers.newcomer.key === 1000 && NEAR_M === 400, 'an unlisted taker counts as 1000 m, far');
}

// ── starvation: refused 30 frames in a row, it goes first
{
  const L = createBuildLedger({ now, starve: 30 });
  let refused = 0, first = -1;
  for (let f = 0; f < 31; f++) {
    L.begin(6);
    const tg = L.take('terrain', 6); T += tg; L.spend('terrain');   // the terrain could fill every frame
    const g = L.take('map', 3); if (g > 0) { T += g; if (first < 0) first = f; } else refused++; L.spend('map');
    if (f === 30) {
      ok(near(tg, 6), `frame 31: the near terrain keeps its 6 ms (it got ${tg})`);
      ok(near(g, 1), `frame 31: the starved far taker still gets its 1 ms floor, though the frame is spent (got ${g})`);
    }
  }
  ok(refused === 30 && first === 30, `refused exactly 30 frames, then built (refused ${refused}, first built at frame ${first + 1})`);
  ok(L.stats.takers['map'].hungry === 27, `fed by going first, its hunger drops back to 27 (${L.stats.takers['map'].hungry})`);
  ok(L.stats.takers['map'].firsts === 1, 'it went first once');
  // while the busy run lasts it goes first again every 4th frame; an ordinary grant resets it
  const fed = [];
  for (let f = 0; f < 12; f++) { L.begin(6); T += L.take('terrain', 6); L.spend('terrain'); const g = L.take('map', 3); T += g; L.spend('map'); if (g > 0) fed.push(f); }
  ok(fed.join() === '3,7,11', `then fed every 4th frame (frames ${fed.join()})`);
  L.begin(6); L.take('terrain', 6); L.spend('terrain', 0); L.take('map', 3); L.spend('map', 1);   // a quiet frame
  ok(L.stats.takers['map'].hungry === 0, 'an ordinary grant resets its hunger');
  // in a frame already over, a starved taker still gets the floor
  const L2 = createBuildLedger({ now, starve: 3 });
  for (let f = 0; f < 3; f++) { L2.begin(6); L2.spend('islands', 9); const g = L2.take('zones', 3); L2.spend('zones', 0); ok(g === 0, `over-spent frame ${f + 1}: zones refused`); }
  L2.begin(6); L2.spend('islands', 9); const g4 = L2.take('zones', 3); L2.spend('zones', 1);
  ok(near(g4, 1), `the fourth over-spent frame: the starved zones still gets the 1 ms floor (got ${g4})`);
  // hunger forgets a gap: a taker with no work for a frame starts again from zero
  const L3 = createBuildLedger({ now, starve: 3 });
  for (let f = 0; f < 2; f++) { L3.begin(6); L3.spend('islands', 9); L3.take('zones', 3); L3.spend('zones', 0); }
  L3.begin(6); L3.begin(6); L3.spend('islands', 9); L3.take('zones', 3); L3.spend('zones', 0);
  ok(L3.stats.takers.zones.hungry === 1, `after a frame with no work the count restarts (hungry ${L3.stats.takers.zones.hungry})`);
}

// ── lazy, free, implicit frames, over()
{
  const L = createBuildLedger({ now });
  L.begin(6);
  const lz = L.lazy('critters', 1.2); lz.done();
  ok(!L.stats.takers.critters, 'a lazy taker that never asked has not taken');
  const lz2 = L.lazy('kelp', 1.2); const g = lz2.ms(); T += 0.5; ok(near(lz2.left(), 0.7), `lazy left() counts down (${lz2.left()})`); lz2.done();
  ok(near(g, 1.2) && near(L.spent, 0.5), 'a lazy taker takes on first use and books its spend');
  const f = L.take('zones', 8, true); T += 7; L.spend('zones');
  ok(f === 8 && near(L.spent, 7.5), `a free taker (a teleport) gets its own 8 ms and is booked (spent ${L.spent})`);
  const fr = L.frame; L.take('kelp', 1.2); L.spend('kelp', 0);
  ok(L.frame === fr + 1 && near(L.spent, 0), 'a second take by the same taker with no begin() starts a new frame');
  L.begin(6); L.take('islands', 2); T += 1; ok(!L.over(), 'over() is false inside the grant'); T += 1.5; ok(L.over(), 'over() is true past it'); L.spend('islands');
  ok(!L.over(), 'over() is false with no taker running');
  L.take('islands', 2, true); T += 3; ok(!L.over(), 'over() is false for a free taker (world.js keeps its own pace)'); L.spend('islands');
  const st = L.stats; ok(st.frames >= 2 && st.worst >= 7.5 && st.over >= 1, `stats: frames ${st.frames}, worst ${st.worst} ms, ${st.over} over budget`);
  let ran = 0; const rg = L.run('town', 3, (ms) => { ran = ms; T += 2; }); ok(rg === 3 && ran === 3 && near(L.stats.takers.town.spent, 2), 'run() takes, runs with the grant and books the time');
  ok(typeof frameBudget.begin === 'function' && typeof frameBudget.take === 'function', 'lod.js exports the shared frameBudget');
}

// ── the source: every slicer takes from frameBudget
{
  const want = { 'world.js': ["'islands'"], 'terrain.js': ["'terrain'", "'veil'"], 'corals.js': ["'corals'"], 'kelpforest.js': ["'kelp'", "'kelp-props'"],
    'landproxy.js': ["'landproxy'"], 'town.js': ["'town'"], 'guides.js': ["'guides'", "'guides-site'"], 'island-life.js': ["'island-life'", 'frameBudget.over()'],
    'reef.js': ["'reef:'"], 'zones.js': ["'zones'", "'wrecks'"], 'reef-life.js': ["'reef-life:'", "'coral-life'"], 'map.js': ["'map'"], 'critters.js': ["'critters'"],
    'shore.js': ['frameBudget.over()'], 'index.html': ['frameBudget.begin(6)'] };
  for (const [f, keys] of Object.entries(want)) {
    const s = readFileSync(ROOT + f, 'utf8');
    for (const k of keys) ok(s.includes(k), `${f} uses the ledger (${k})`);
    ok(!/FRAME_WORK\.ms|\bFRAME_WORK\b.*from|sliceMs\(/.test(s), `${f}: no FRAME_WORK or sliceMs left`);
  }
  for (const n of ['terrain', 'islands', 'town', 'landproxy', 'veil', 'zones', 'wrecks', 'reef', 'reef-life', 'kelp', 'kelp-props', 'corals', 'coral-life', 'critters', 'guides-site', 'guides', 'island-life', 'map'])
    ok(n in REACH, `REACH gives ${n} a usual distance`);
  ok(!/export const (FRAME_WORK|sliceMs)/.test(readFileSync(ROOT + 'lod.js', 'utf8')), 'lod.js: FRAME_WORK and sliceMs are gone');
}

console.log(bad ? `FAIL ${bad} of ${checks} ledger checks` : `PASS ${checks} ledger checks (spend, priority, starvation, lazy, free, source)`);
process.exit(bad ? 1 : 0);
