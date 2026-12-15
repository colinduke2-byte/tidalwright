// node tests/traders/rules.mjs : the trading ships' rules with no browser (traders.js createFleet and its tables, trader-boat.js buildFarTrader).
// Prints PASS or FAIL per check and exits 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const T = await import('../../traders.js');
const { ISLANDS } = await import('../../atlas.js');
const Y = await import('../../shipyard.js');
const { RIG } = await import('../../ship.js');
const { buildFarTrader } = await import('../../trader-boat.js');
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) bad++; };
const isl = (id) => ISLANDS.find((I) => I.id === id && Number.isFinite(I.r));
const LAND = ISLANDS.filter((I) => I.seed);

// ── the tables ──
ok('eight ships, each with a boat the yard builds, a home on her round and real islands', T.SHIPS.length === 8 && T.SHIPS.every((D) => Y.tierOf(D.boat) >= 0 && D.route[0] === D.home && D.route.length >= 3 && D.route.every(isl)), T.SHIPS.map((D) => `${D.name}:${D.boat}`).join(' '));
ok('every good a ship carries or buys is in GOODS, and none is on both lists', T.SHIPS.every((D) => [...D.carries, ...D.buys].every((g) => T.GOODS[g]) && !D.carries.some((g) => D.buys.includes(g))));
ok('every ship has a good that can change hands without economy.js (a building material)', T.SHIPS.every((D) => [...D.carries, ...D.buys].some((g) => T.GOODS[g].mat)), T.SHIPS.map((D) => [...D.carries, ...D.buys].filter((g) => T.GOODS[g].mat).join('+')).join(' '));
ok('MARKETS names real islands and goods', Object.keys(T.MARKETS).every(isl) && Object.values(T.MARKETS).every((M) => [...M.cheap, ...M.dear].every((g) => T.GOODS[g])));
const pays = T.SHIPS.flatMap((D) => D.jobs.map((j) => T.jobPay(D, j)));
ok('two jobs a ship, to real islands, paying within the courier range (150 to 520 coins)', T.SHIPS.every((D) => D.jobs.length === 2 && D.jobs.every((j) => isl(j.to) && (j.from === null || isl(j.from)) && j.from !== j.to)) && pays.every((p) => p >= 150 && p <= 520), pays.join(' '));
ok('a trader sells below an ordinary price and pays less than she sells for', T.TRADE.cheapK * T.TRADE.sellK < 1 && T.TRADE.buyK < 1 && T.fallbackPrice('cliffs', 'irontools') < T.GOODS.irontools.price && T.fallbackPrice('atoll', 'irontools') > T.GOODS.irontools.price);
ok('every line of dialogue is there', T.SHIPS.every((D) => D.greet && D.tip && D.part && D.yes && D.no && D.alongside && D.captain) && T.RUMOURS.length === 10);
{ const c = T.cleanTraderSave({ job: { ship: 'skylark', i: 1, stage: 'deliver', day: 3 }, done: { 'exe:0': 2, x: 'q' }, stock: { exe: { day: 2, n: { firedtiles: 5, nope: 1 } }, ghost: {} } });
  ok('the save is mended', c.v === 1 && c.job.ship === 'skylark' && c.done['exe:0'] === 2 && !('x' in c.done) && c.stock.exe.n.firedtiles === 5 && !('nope' in c.stock.exe.n) && !c.stock.ghost && T.cleanTraderSave(null).job === null && T.cleanTraderSave({ job: { ship: 'nobody', i: 0, stage: 'deliver', day: 1 } }).job === null); }

// ── sailing: eight game days, a quarter second a step, the wind backing round ──
{
  const F = T.createFleet({}), n = F.ships.length;
  F.place(300);
  const env = { windDir: 0.8, windSpeed: 8, px: NaN, pz: NaN, hail: -1 };
  const ports = F.ships.map((S) => new Set()), minLand = new Array(n).fill(1e9), minShip = { d: 1e9, at: '' }, dist = new Array(n).fill(0), maxTurn = new Array(n).fill(0);
  let fin = true;
  for (let k = 0; k < 8 * 1200 * 4; k++) {
    env.windDir = 0.8 + 1.5 * Math.sin(k / 4000); env.windSpeed = 8 + 4 * Math.sin(k / 2500);
    const h0 = F.ships.map((S) => S.h), x0 = F.ships.map((S) => S.x), z0 = F.ships.map((S) => S.z);
    F.step(0.25, env);
    for (const S of F.ships) {
      if (!Number.isFinite(S.x + S.z + S.h + S.v)) fin = false;
      if (S.mode === 'port') ports[S.i].add(S.leg);
      for (const I of LAND) minLand[S.i] = Math.min(minLand[S.i], Math.hypot(S.x - I.x, S.z - I.z) - I.r);
      dist[S.i] += Math.hypot(S.x - x0[S.i], S.z - z0[S.i]);
      let dh = Math.abs(S.h - h0[S.i]); if (dh > Math.PI) dh = 2 * Math.PI - dh; maxTurn[S.i] = Math.max(maxTurn[S.i], dh / 0.25);
      for (const O of F.ships) if (O.i > S.i && k > 400) { const d = Math.hypot(O.x - S.x, O.z - S.z); if (d < minShip.d) { minShip.d = d; minShip.at = `${S.D.name}/${O.D.name}`; } }
    }
  }
  ok('every number stays finite', fin);
  ok('every ship calls at every port of her round within eight days', ports.every((p, i) => p.size === F.ships[i].wp.length), ports.map((p) => p.size).join(' '));
  ok('no ship comes within 100 m of an island\'s edge', minLand.every((d) => d > 100), minLand.map((d) => Math.round(d)).join(' '));
  ok('no two ships touch (20 m apart or more)', minShip.d > 20, `${Math.round(minShip.d)} m ${minShip.at}`);
  ok('they sail between 20 and 42 km in eight days (a day is 1,200 s)', dist.every((d) => d > 20000 && d < 42000), dist.map((d) => Math.round(d / 1000)).join(' '));
  ok('no ship turns faster than her helm allows', maxTurn.every((r) => r <= T.SAIL.turn + 1e-6), maxTurn.map((r) => r.toFixed(3)).join(' '));
}
// ── the player's boat lying across her course ──
{
  const F = T.createFleet({}); F.place(0);
  const S = F.ships[0]; S.x = 3000; S.z = 1200; S.h = Math.atan2(S.wp[S.leg].x - S.x, S.wp[S.leg].z - S.z); S.v = S.cruise; S.mode = 'sail';
  const px = S.x + Math.sin(S.h) * 260, pz = S.z + Math.cos(S.h) * 260, env = { windDir: S.h, windSpeed: 8, px, pz, hail: -1 };
  let min = 1e9; for (let k = 0; k < 600; k++) { F.step(0.25, env); min = Math.min(min, Math.hypot(S.x - px, S.z - pz)); }
  ok('she steers clear of a boat lying dead ahead (passes 25 m off or more)', min > 25, `${min.toFixed(1)} m`);
  ok('and comes back to her course for the port', Math.abs(Math.atan2(Math.sin(Math.atan2(S.wp[S.leg].x - S.x, S.wp[S.leg].z - S.z) - S.h), Math.cos(Math.atan2(S.wp[S.leg].x - S.x, S.wp[S.leg].z - S.z) - S.h))) < 0.3 || S.mode === 'port');
}
// ── a hail: she heaves to, and sails on when the boat leaves ──
{
  const F = T.createFleet({}); F.place(0);
  const S = F.ships[3]; S.x = -500; S.z = -900; S.v = S.cruise; S.mode = 'sail';
  const env = { windDir: S.h, windSpeed: 8, px: S.x + 30, pz: S.z, hail: 3 };
  for (let k = 0; k < 120; k++) { env.px = S.x + 30; env.pz = S.z; F.step(0.25, env); }
  const hove = S.v;
  env.hail = -1; for (let k = 0; k < 40; k++) { env.px = S.x + 30; env.pz = S.z; F.step(0.25, env); }
  const held = S.v;
  env.px = S.x + 900; for (let k = 0; k < 160; k++) F.step(0.25, env);
  ok('hailed, she heaves to; she waits while you lie alongside; she sails on when you leave', hove <= T.SAIL.hoveSpeed + 0.05 && held <= T.SAIL.hoveSpeed + 0.05 && S.v > 2, `${hove.toFixed(2)} ${held.toFixed(2)} ${S.v.toFixed(2)} m/s`);
}
// ── shoal water outside the circles: a bank across her course ──
{
  const bank = { x: 3000, z: 900, r: 120 }, depthAt = (x, z) => -Math.min(40, 1 + Math.max(0, Math.hypot(x - bank.x, z - bank.z) - bank.r) / 6);   // 1 m over the bank, shelving away
  const F = T.createFleet({ depthAt }); F.place(0);
  const S = F.ships[0]; S.x = 3000; S.z = 400; S.h = 0; S.v = S.cruise; S.mode = 'sail'; S.wp[S.leg] = { x: 3000, z: 2500 };
  const env = { windDir: 1.6, windSpeed: 8, px: NaN, pz: NaN, hail: -1 };
  let least = 1e9, far = 0; for (let k = 0; k < 1600; k++) { F.step(0.25, env); least = Math.min(least, -depthAt(S.x, S.z)); far = Math.max(far, S.z); }
  ok('she sounds a bank ahead, goes round it in 2 m of water or more, and carries on', least >= 2 && far > 1400, `least water ${least.toFixed(1)} m, reached z ${Math.round(far)}`);
}
// ── co-op: a guest's fleet follows the host's messages ──
{
  const H = T.createFleet({}), Gs = T.createFleet({}); H.place(500); Gs.place(90000);
  const env = { windDir: 0.3, windSpeed: 9, px: NaN, pz: NaN, hail: -1 };
  let worst = 0, bytes = 0;
  for (let k = 0; k < 2400; k++) {
    H.step(1 / 30, env);
    if (k % 8 === 0) { const w = JSON.parse(JSON.stringify(H.encode())); bytes = Math.max(bytes, JSON.stringify(w).length); Gs.apply(w); }
    Gs.guest(1 / 30, env.windDir);
    if (k > 300) for (const S of H.ships) worst = Math.max(worst, Math.hypot(S.x - Gs.ships[S.i].x, S.z - Gs.ships[S.i].z));
  }
  ok('a guest draws each ship within 4 m of the host\'s, and port and leg agree', worst < 4 && H.ships.every((S) => Gs.ships[S.i].mode === S.mode && Gs.ships[S.i].leg === S.leg), `${worst.toFixed(2)} m`);
  ok('the message is under 300 bytes', bytes < 300, `${bytes} bytes`);
  ok('a damaged message changes nothing', Gs.apply([1, 2, 3]) === false && Gs.apply(null) === false && Gs.apply(H.encode().map((e) => e.slice(0, 4))) === false);
  ok('no list in the message is longer than the 32 entries net.js keeps', H.encode().length <= 32 && H.encode().every((e) => e.length <= 32));
}
// ── the far models ──
{
  const rows = [];
  let fine = true;
  for (const D of T.SHIPS) {
    const far = buildFarTrader(RIG[Y.tierOf(D.boat)], D.look, 3);
    let meshes = 0; far.root.traverse((o) => { if (o.isMesh) meshes++; });
    const box = new (await import('three')).Box3().setFromObject(far.root), G = RIG[Y.tierOf(D.boat)];
    rows.push(`${D.name} ${far.triangles}`);
    if (meshes !== 2 || far.triangles > 1500 || far.triangles < 200 || Math.abs(box.min.z - -3.3) > 0.6 || box.max.z < G.bow - 0.2 || box.max.y < 5) fine = false;
  }
  ok('each far model is two meshes (hull and sails, lights), under 1,500 triangles, as long as her real hull and as tall as her masts', fine, rows.join(', '));
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
