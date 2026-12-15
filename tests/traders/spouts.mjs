// node tests/traders/spouts.mjs : trading ships steer clear of a live waterspout (traders.js spoutAvoid, liveSpouts, createFleet env.spouts).
// No browser. Prints PASS or FAIL per check and exits 1 on a failure.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const T = await import('../../traders.js');
const { SPOUT, spoutStage } = await import('../../waterspouts.js');
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) bad++; };

// ── the pure rule ──
{
  const ship = { x: 0, z: 0, h: 0, v: 4.3 };   // heading north (+z)
  ok('no spouts: no turn', T.spoutAvoid(ship, []).turn === 0 && T.spoutAvoid(ship, null).near === false);
  ok('a spout far off is no concern', !T.spoutAvoid(ship, [{ x: 0, z: T.SAIL.spoutLook + 500, vx: 0, vz: 0 }]).near);
  ok('a spout well to one side of her course is no concern', !T.spoutAvoid(ship, [{ x: 900, z: 600, vx: 0, vz: 0 }]).near);
  const right = T.spoutAvoid(ship, [{ x: 60, z: 600, vx: 0, vz: 0 }]), left = T.spoutAvoid(ship, [{ x: -60, z: 600, vx: 0, vz: 0 }]);
  ok('a spout on her track turns her, away from the side it lies on', right.near && left.near && right.turn < 0 && left.turn > 0, [right.turn, left.turn]);
  ok('a spout coming down on her turns her too, though it is now off her bow', T.spoutAvoid(ship, [{ x: 500, z: 100, vx: -9, vz: 0 }]).near);
  ok('the turn grows as the spout will pass closer', Math.abs(T.spoutAvoid(ship, [{ x: 20, z: 600, vx: 0, vz: 0 }]).turn) > Math.abs(T.spoutAvoid(ship, [{ x: 250, z: 600, vx: 0, vz: 0 }]).turn));
  ok('the turn is never more than spoutTurn', Math.abs(T.spoutAvoid(ship, [{ x: 0, z: 100, vx: 0, vz: 0 }, { x: 5, z: 120, vx: 0, vz: 0 }]).turn) <= T.SAIL.spoutTurn + 1e-9);
}
// ── which spouts count (the list waterspouts.js keeps) ──
{
  const stage = (age) => ({ x: 1, z: 2, vx: 3, vz: 4, ...spoutStage(age, 1, {}) });
  const l = T.liveSpouts([stage(5), stage(60), stage(SPOUT.life + 1), null]);
  ok('a spout with a dark spot or a funnel counts, one that has lifted does not', l.length === 2 && l[0].x === 1 && l[0].vz === 4 && Object.keys(l[0]).sort().join() === 'vx,vz,x,z', l.length);
  ok('no list, no spouts', T.liveSpouts(null).length === 0 && T.liveSpouts(undefined, [{ x: 1 }]).length === 0);
}
// ── at sea: a ship on a long open leg with a spout drifting down her track ──
const ISL = [{ id: 'a', x: 0, z: 0, r: 100 }, { id: 'b', x: 8000, z: 0, r: 100 }];
const SHIP = [{ id: 'tester', name: 'Tester', route: ['a', 'b', 'a'], speed: 1 }];
function sail(spouts) {
  const F = T.createFleet({ islands: ISL, ships: SHIP }), S = F.ships[0];
  S.x = 3000; S.z = 0; S.h = Math.PI / 2; S.v = 4.3; S.leg = 1; S.mode = 'sail';
  const sp = { x: 4200, z: 0, vx: -5, vz: 0 }, env = { windDir: 0, windSpeed: 8, px: NaN, pz: NaN, hail: -1, spouts: spouts ? [sp] : null };
  let min = 1e9, fin = true; const path = [];
  for (let k = 0; k < 1200 * 4; k++) {
    sp.x += sp.vx * 0.25; sp.z += sp.vz * 0.25;
    F.step(0.25, env);
    if (!Number.isFinite(S.x + S.z + S.h)) fin = false;
    min = Math.min(min, Math.hypot(S.x - sp.x, S.z - sp.z));
    if (k % 200 === 0) path.push(`${Math.round(S.x)},${Math.round(S.z)}`);
  }
  return { min, fin, S, path };
}
{
  const without = sail(false), withIt = sail(true);
  ok('control: with no spout list she sails straight into its track and passes inside its reach', without.min < SPOUT.reach, `${Math.round(without.min)} m`);
  ok('with the spout in view she never comes inside one and a half times its reach', withIt.min > SPOUT.reach * 1.5, `${Math.round(withIt.min)} m  (${withIt.path.join(' ')})`);
  ok('and she goes on to her port afterwards, every number finite', withIt.fin && withIt.S.x > 5000, `x ${Math.round(withIt.S.x)}`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS');
process.exit(bad ? 1 : 0);
