// The Key's narrow ways on foot, with the real player.js (tests/move/node-rig.mjs) and the running home.js. Node only, about 15 s:
//   node --import ./tests/zone/on-index.mjs tests/home/walk-node.mjs          prints PASS / FAIL, exits 1 on a failure
// Each route is walked in straight lines in the plot's own frame, as someone holding W and steering at the next point does.
import { mkHome } from './stand-in.mjs';
const { playerRig } = await import('../move/node-rig.mjs'), { W } = await import('../layout/world-node.mjs');
const { defaultHome, IDS } = await import('../../home.js');
let bad = 0; const ok = (c, m, info = '') => { if (!c) { bad++; process.exitCode = 1; } console.log(`${c ? 'PASS' : 'FAIL'} ${m}${c || info === '' ? '' : ' : ' + JSON.stringify(info).slice(0, 400)}`); };
const R = await playerRig(), P = R.player, H = await mkHome(W, { player: P });
const load = (lv) => { H.state.g.home = { ...defaultHome(), claimed: true, lv: Object.fromEntries(IDS.map((i) => [i, lv])) }; P.position.set(500, 0, 500); H.state.emit('load', H.state.g); H.frame(0.05); };
const frame = (id) => { const p = H.home._plots[id], c = Math.cos(p.ry), s = Math.sin(p.ry); return { p, out: (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c], in: (x, z) => [(x - p.x) * c - (z - p.z) * s, (x - p.x) * s + (z - p.z) * c] }; };
/** Walk from start through the points; returns the first one not reached, or null, and the heights above the plot's floor on the way. */
function walk(id, start, path) {
  const F = frame(id), [sx, sz] = F.out(...start), ys = []; P.setMode('walk', { x: sx, z: sz, facing: 0 }); for (let i = 0; i < 5; i++) R.step();
  for (const q of path) {
    const [tx, tz] = F.out(...q); let i = 0; R.keysTo(['KeyW']);
    for (; i < 300 && Math.hypot(tx - P.position.x, tz - P.position.z) > 0.2; i++) { R.cam.reset?.(Math.atan2(tx - P.position.x, tz - P.position.z), 0.3); R.step(); }
    R.keysTo(); ys.push(+(P.position.y - F.p.y).toFixed(2)); if (i === 300 || P.mode !== 'walk') return { stuck: q, at: F.in(P.position.x, P.position.z).map((v) => +v.toFixed(2)), mode: P.mode, ys };
  }
  return { stuck: null, ys };
}
function clearWidth(id, x0, x1, z) { const F = frame(id); let best = 0, run = 0; for (let x = x0; x <= x1 + 1e-9; x += 0.02) { run = clearOf(...F.out(x, z), W.boxes, W.obstacles, 0) ? run + 0.02 : 0; best = Math.max(best, run); } return best; }

for (const lv of [2, 3]) {   // the tide stair in the pier's sheltered side
  load(lv); const n0 = [26, 34][lv - 2] - 7.6, down = walk('docks', [-0.4, n0 - 1.4], [[0.58, n0 - 0.4], [0.58, n0 + 1.4], [0.58, n0 + 3.2]]), up = walk('docks', [0.58, n0 + 3.2], [[0.58, n0 + 1.4], [0.58, n0 - 0.4], [-0.4, n0 - 1.4]]);
  ok(!down.stuck && down.ys.at(-1) < -0.8, `jetty step ${lv}: down the tide stair to the water's edge`, down); ok(!up.stuck && up.ys.at(-1) > -0.05, 'and up it again', up);
}
{ const down = walk('docks', [0, 33], [[0, 36.3], [3.2, 37.2], [5.05, 37.75], [5.05, 36.4], [5.3, 35.4]]); ok(!down.stuck && down.ys.at(-1) < -0.6, 'the jetty with its landing: you walk down the steps to the sheltered stage', down);
  for (const x of [5.0, 5.35]) { const up = walk('docks', [5.3, 35.4], [[x, 36.4], [x, 37.7], [3.2, 37.2], [0, 36.3]]); ok(!up.stuck && up.ys.at(-1) > -0.05, `and back up again, ${x < 5.2 ? 'close by the rail' : 'up the middle'}`, up); } }
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
