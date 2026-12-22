// Saves from before the seas were one (version 3), brought into the one sea: node tests/oneworld/saves-node.mjs   (no browser, about 20 s)
// Every region, the open sea, the ship's boat, pots, waypoints, charts, the route log, and the copy of the old save kept first.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { field, O } from './lib.mjs';
const { createGameState, SAVE_KEY, SAVE_VERSION } = await import('../../state.js');
const { STEPS, migrateSave } = await import('../../save-migrate.js');
const { toOneWorld, moveOf, readFog, writeFog, potPlace, OLD_AT } = await import('../../one-save.js');
const { createSaveStore, BEFORE_UPDATE_KEY } = await import('../../save-store.js');
const { PLACE, CHART } = await import('../../places.js');
let fails = 0; const ok = (n, c, w = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${w !== '' ? '  ' + w : ''}`); };
const fx = (f) => readFileSync(new URL('../saves/fixtures/' + f, import.meta.url), 'utf8'), clone = (o) => JSON.parse(JSON.stringify(o));
const mem = () => { const m = new Map(); return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null }; };
ok('the save version is 4, with a step for each version before it', SAVE_VERSION === 4 && STEPS.length === 4);

// ---- the ground under a moved place is the ground that was there ----
const spots = { coral: [], north: [] };
const old = (id) => { const I = O.FAR_ISLANDS.find((q) => q.id === id), s = PLACE[id]; return { x: I.x - s.x, z: I.z - s.z, r: I.r }; };
for (const [rg, id] of [['coral', 'coral-ringwater'], ['coral', 'coral-shearwater'], ['north', 'north-longfjord'], ['north', 'north-skerries']]) {
  const I = old(id); for (let k = 0; k < 40; k++) { const a = k * 2.399, d = I.r * (0.15 + 0.027 * k); spots[rg].push([I.x + Math.sin(a) * d, I.z + Math.cos(a) * d]); }
}
const cor = JSON.parse(fx('history/v3-coral.json')), nor = JSON.parse(fx('history/v3-north.json')), sea = JSON.parse(fx('history/v3-sea.json'));
for (const [rg, g] of [['coral', cor], ['north', nor]]) spots[rg].unshift([g.world.boat.x, g.world.boat.z], [g.world.player.x, g.world.player.z]);
const made = JSON.parse(execFileSync(process.execPath, [new URL('./made-at.mjs', import.meta.url).pathname, JSON.stringify(spots)], { maxBuffer: 1 << 24 }));
for (const rg of ['coral', 'north']) {
  let n = 0, bad = 0, worst = 0, dry = 0;
  spots[rg].forEach(([x, z], i) => { const m = moveOf(rg, x, z), h = field.meshHeight(x + m.dx, z + m.dz), a = made[rg][i]; if (a > 0.2 !== h > 0.2) dry++; if (a > -8) { n++; const d = Math.abs(h - a); worst = Math.max(worst, d); if (d > 0.1) bad++; } });
  ok(`${rg}: on land and in the shallows the ground is the same after the move`, n > 20 && bad <= 1, `${n} places, ${bad} differ, worst ${worst.toFixed(2)} m`);
  ok(`${rg}: nobody at sea wakes on land, nobody ashore in the sea`, dry === 0, `${dry} of ${spots[rg].length}`);
}

// ---- whole saves, through the game's own load ----
const loadIt = (g) => { const L = mem(); globalThis.localStorage = L; L.m.set(SAVE_KEY, typeof g === 'string' ? g : JSON.stringify(g)); const S = createGameState(); S.store = createSaveStore({}); return { S, L, loaded: S.load() }; };
const KEEP = ['money', 'day', 'time', 'bag', 'hold', 'upgrades', 'found', 'stats', 'trails', 'yard', 'outposts', 'gear', 'wrecks', 'skills', 'cairns'];
const same = (a, b) => KEEP.filter((k) => k in a && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
for (const [name, raw] of [['home (v2)', fx('history/v2-home.json')], ['coral', fx('history/v3-coral.json')], ['north', fx('history/v3-north.json')], ['open sea', fx('history/v3-sea.json')], ['midgame', fx('midgame.json')]]) {
  const o = JSON.parse(raw), { S, L, loaded } = loadIt(raw), g = S.g, w = g.world;
  ok(`${name}: loads at version 4 in the one sea`, loaded && g.version === 4 && w.region === 'home' && w.origin.ix === 0 && w.origin.iz === 0);
  const v3 = migrateSave(o, S.g), lost = same(migrateTo3(o), g); ok(`${name}: money, fish, gear, found places and the rest are untouched`, !!v3 && lost.length === 0, lost.join());
  ok(`${name}: the old save is copied before anything is written`, L.m.get(BEFORE_UPDATE_KEY(SAVE_KEY)) === raw && L.m.get(SAVE_KEY) === raw);
  ok(`${name}: she floats inside the sea`, field.groundAt(w.boat.x, w.boat.z) < 0.3 && Math.hypot(w.boat.x, w.boat.z) < 21000, `(${Math.round(w.boat.x)}, ${Math.round(w.boat.z)}), ground ${field.groundAt(w.boat.x, w.boat.z).toFixed(1)} m`);
  ok(`${name}: the save after that is version 4 and loads the same`, S.save({ now: true }) && (() => { const t = L.m.get(SAVE_KEY), S2 = createGameState(); S2.store = createSaveStore({}); return S2.load() && JSON.stringify({ ...S2.g, savedAt: 0 }) === JSON.stringify({ ...JSON.parse(t), savedAt: 0 }); })());
}
function migrateTo3(o) { let g = clone(o); const base = createGameState().g; for (let v = Number.isSafeInteger(g.version) && g.version > 0 ? g.version : 0; v < 3; v++) g = { ...STEPS[v](g, base), version: v + 1 }; return g; }
{ // the boat and the player keep their places to each other, and to the shore
  for (const [rg, g] of [['coral', cor], ['north', nor]]) {
    const n = toOneWorld(clone(g)), a = g.world, b = n.world;
    ok(`${rg}: boat and player stay as they lay to each other`, Math.abs((a.player.x - a.boat.x) - (b.player.x - b.boat.x)) < 1e-6 && Math.abs((a.player.z - a.boat.z) - (b.player.z - b.boat.z)) < 1e-6 && b.boat.anchor === a.boat.anchor && b.player.mode === a.player.mode);
    ok(`${rg}: anchored in the far part, so its landfall is not counted twice`, n.port === rg);
  }
}
// ---- the open sea ----
{
  const at = (x, z, v) => { const g = clone(sea); g.world.region = 'open'; g.world.origin = { ix: Math.floor(x / 4096), iz: Math.floor(z / 4096) }; g.world.boat.x = x - g.world.origin.ix * 4096; g.world.boat.z = z - g.world.origin.iz * 4096; g.world.player.x = g.world.boat.x; g.world.player.z = g.world.boat.z; g.voyage = v; g.waypoint = null; return toOneWorld(g); };
  const near = (g) => O.climateAt(g.world.boat.x, g.world.boat.z), clear = (g) => { let m = Infinity; for (let k = 0; k < 24; k++) { const a = k * 0.2618; m = Math.min(m, -field.groundAt(g.world.boat.x + Math.sin(a) * 60, g.world.boat.z + Math.cos(a) * 60)); } return m; };
  for (const [n, g, part] of [['bound for the coral chain, half way', at(-45000, 39000, { from: 'home', to: 'coral', sea: 1 }), 'coral'], ['bound for the north, just out', at(4000, -22000, { from: 'home', to: 'north', sea: 1 }), 'north'], ['bound home from the north', at(15000, -110000, { from: 'north', to: 'home', sea: 1 }), 'home'], ['no voyage, nearest the coral chain', at(-80000, 60000, null), 'coral']]) {
    const c = near(g); ok(`open sea, ${n}: off that shore in clear water, the voyage over`, g.voyage === null && c[part] > 0.4 && clear(g) > 8, `(${Math.round(g.world.boat.x)}, ${Math.round(g.world.boat.z)}) ${part} ${c[part].toFixed(2)}, least water ${clear(g).toFixed(0)} m`);
    ok(`open sea, ${n}: everyone aboard stays aboard`, g.world.player.x === g.world.boat.x && g.world.player.z === g.world.boat.z);
  }
}
// ---- the ship's boat out, waypoints, pots ----
{
  const g = clone(cor); g.shipsBoat = { out: 1, x: g.world.boat.x + 90, z: g.world.boat.z - 40, h: 1, tier: 'yacht', region: 'coral', origin: { ...g.world.origin } };
  const n = toOneWorld(g); ok("the ship at anchor lies where she lay to the ship's boat", Math.abs(n.shipsBoat.x - n.world.boat.x - 90) < 1e-6 && Math.abs(n.shipsBoat.z - n.world.boat.z + 40) < 1e-6 && n.shipsBoat.region === 'home' && n.shipsBoat.out === 1);
  { const t = clone(cor), b = t.world.boat; t.wrecks = { bags: 1, salvage: { a: { s: 'tow', kind: 'cannon', x: b.x - 9, z: b.z + 4 }, b: { s: 'surface', kind: 'statue', x: 500, z: 7000 }, c: { s: 'seabed' } } }; const m = toOneWorld(t), q = m.wrecks.salvage;
    ok('salvage in tow comes with her; a piece left afloat at home stays there', Math.abs(q.a.x - m.world.boat.x + 9) < 1e-6 && Math.abs(q.a.z - m.world.boat.z - 4) < 1e-6 && q.b.x === 500 && q.b.z === 7000 && q.c.s === 'seabed' && m.wrecks.bags === 1); }
  const h = toOneWorld({ ...clone(cor), world: { ...clone(JSON.parse(fx('history/v2-home.json'))).world, region: 'home', origin: { ix: 0, iz: 0 } }, waypoint: { x: 100, z: 200, region: 'home' } });
  ok('a home save keeps its boat, player and waypoint to the metre', h.world.boat.x === JSON.parse(fx('history/v2-home.json')).world.boat.x && h.waypoint.x === 100 && h.waypoint.z === 200);
  const I = old('north-longfjord'), hb = O.FAR_ISLANDS.find((q) => q.id === 'north-longfjord');
  const w = toOneWorld({ ...clone(nor), waypoint: { x: I.x + 50, z: I.z, region: 'north' } }); ok('a waypoint in the north stands at the same place of the land', Math.abs(w.waypoint.x - hb.x - 50) < 0.2 && Math.abs(w.waypoint.z - hb.z) < 0.2, JSON.stringify(w.waypoint));
  const p = { x: spots.coral[0][0], z: spots.coral[0][1], depth: -made.coral[0] }, q = potPlace(p, ['coral'], -field.groundAt(p.x, p.z));
  ok('a pot set in the coral chain lies where it lay there', Math.abs(field.groundAt(q.x, q.z) + p.depth) < 0.2, `${p.depth.toFixed(1)} m, now ${(-field.groundAt(q.x, q.z)).toFixed(1)} m`);
  const hp = { x: 600, z: 200, depth: -field.groundAt(600, 200) }, hq = potPlace(hp, ['coral', 'north'], -field.groundAt(600, 200)); ok('a home pot stays', hq.x === 600 && hq.z === 200);
}
// ---- the charts and the route log ----
{
  const homeCells = [[-4000, 1000], [25, 25], [7975, -7975]], fogHome = (() => { const n = 320, on = new Uint8Array(n * n); for (const [x, z] of homeCells) on[Math.floor((z + 8000) / 50) * n + Math.floor((x + 8000) / 50)] = 1; const out = []; let r = 0, c = 0; for (const v of on) { if (v !== c) { out.push(r.toString(36)); r = 0; c = v; } r++; } if (c) out.push(r.toString(36)); return `e2:50:8000:${out.join(',')};i=home.atoll;z=flats`; })();
  const S0 = old('north-skerries'), fogNorth = fogHome.replace('i=home.atoll', 'i=north-longfjord').replace('z=flats', 'z=north-kelp');
  const g = clone(nor); g.explored = fogHome; g.chart = { regions: { north: { state: 'charted', at: { x: 16384, z: -131072 }, half: 8000, approaches: [{ id: 'a', x: 16384, z: -131072, name: 'x' }], explored: fogNorth, seen: 1 } }, log: [{ from: 'home', to: 'north', day0: 20, day1: 24, km: 140, pts: [-18, -40, 40, -400, 230, -1600, 4, 10] }] };
  const n = toOneWorld(g), F = readFog(n.explored), H = readFog(fogHome);
  ok('the home map and the far chart are one map now', F && F.cells.length >= 5 && F.cells.length <= 6 && F.islands.join() === 'home,atoll,north-longfjord' && F.zones.join() === 'flats,north-kelp', F && `${F.cells.length} cells`);
  ok('every cell of the home map is still known', homeCells.every(([x, z]) => F.cells.some((c) => Math.abs(c[0] - x) <= 50 && Math.abs(c[1] - z) <= 50)) && H.cells.length === 3);
  ok('the far region stays charted, with its landing places in the one sea', n.chart.regions.north.state === 'charted' && n.chart.regions.north.seen === 1 && n.chart.regions.north.approaches.every((a) => Math.hypot(a.x, a.z) < 16000) && !('explored' in n.chart.regions.north));
  let x = 0, z = 0; const P = n.chart.log[0].pts, far = []; for (let i = 0; i < P.length; i += 2) { x += P[i] * 64; z += P[i + 1] * 64; far.push(Math.hypot(x, z)); }
  ok('the route log keeps its leg, days and length, drawn between the shores as they lie now', n.chart.log[0].km === 140 && n.chart.log[0].day1 === 24 && far.length >= 2 && Math.max(...far) < 18000, far.map((f) => Math.round(f)).join(' '));
  ok('the fog written reads back the same', writeFog(F.cells, F.islands, F.zones) === n.explored && n.explored.startsWith(`e3:50:${CHART.half}:`));
}
// ---- when the copy cannot be made ----
{
  const raw = fx('history/v3-coral.json'), { S, L } = loadIt(raw);
  const S2 = createGameState(), st = createSaveStore({}); let can = false; L.m.set(SAVE_KEY, raw); L.m.delete(BEFORE_UPDATE_KEY(SAVE_KEY));
  S2.store = { ...st, keepOriginal: (k, t) => can && st.keepOriginal(k, t) }; let said = null; S2.on('savefail', (w) => { said = w; });
  ok('with no room for the copy the old save still loads', S2.load() === true && S2.g.version === 4);
  ok('and is not written over; the game says that saving failed', S2.save({ now: true }) === false && said === 'store' && L.m.get(SAVE_KEY) === raw);
  can = true; ok('once there is room, the copy is made and saving works', S2.save({ now: true }) === true && L.m.get(BEFORE_UPDATE_KEY(SAVE_KEY)) === raw && JSON.parse(L.m.get(SAVE_KEY)).version === 4);
  ok('a damaged save is not made worse', (() => { for (const bad of [{ world: null }, { world: { region: 'coral' } }, { world: { region: 'coral', boat: { x: 'a' } }, chart: { regions: { coral: null }, log: [null, {}] }, voyage: 5, shipsBoat: [], waypoint: { x: 1 } }, { world: { region: 'north', boat: { x: 1, z: NaN }, player: {} }, explored: 'zz' }]) { try { if (!migrateSave({ version: 3, ...bad }, S.g)) return false; } catch (e) { console.log(e); return false; } } return true; })());
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
