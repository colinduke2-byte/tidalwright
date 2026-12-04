// Node sim of the Phase 3 fight model (fishing.js FIGHT-MODEL): drag, jumps and a moving boat.
// Bots react after 0.25 s. good: holds when tension < 0.62 and the fish is not running or in the air.
// holdjump: like good but keeps holding through jumps. greedy: holds whenever tension < 0.9. never: never holds.
import fs from 'fs';
const src = fs.readFileSync(new URL('../../fishing.js', import.meta.url), 'utf8');
const code = src.split('// FIGHT-MODEL-BEGIN')[1].split('// FIGHT-MODEL-END')[0].replace(/export /g, '');
const M = new Function(code + '; return { FIGHT, fightK, newFight, stepFight };')();
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function run(wt, d0, o = {}) {
  const f = {}, env = { ox: 0, oz: 0, rnd, lineStrength: o.ls ?? 1, reelSpeed: 1, depthAt: () => 30, landR: 3.2, drag: o.drag === false ? undefined : 0.8, jumper: !!o.jumper, awayV: o.away ?? 0, maxLine: 130 };
  M.newFight(f, wt, 0, d0, 0, 0, rnd);
  const dt = 1 / 30; let t = 0, held = false, q = [], jumps = 0;
  while (t < 400) {
    const air = f.jump >= 0, run = f.phase === 'run' || f.phase === 'tell';
    let want = o.bot === 'never' ? false : o.bot === 'greedy' ? f.T < 0.9 : o.bot === 'holdjump' ? f.T < 0.62 && (!run || air) : f.T < 0.62 && !run && !air;
    q.push([t + 0.25, want]); while (q.length && q[0][0] <= t) held = q.shift()[1];
    if (o.easeAfter != null && t > o.easeAfter) env.awayV = 0;
    const ev = M.stepFight(f, held, dt, env); t += dt; if (ev === 'jump') jumps++;
    if (ev === 'land' || ev === 'snap' || ev === 'thrown') return { ev, t, jumps };
  }
  return { ev: 'timeout', t, jumps };
}
const N = 60;
const cases = [
  ['snapper 3 kg', 3, 18, {}], ['amberjack 22 kg', 22, 25, {}], ['tuna 60 kg', 60, 28, {}],
  ['mahi 17 kg, jumper', 17, 28, { jumper: true }], ['sailfish 35 kg, jumper', 35, 28, { jumper: true }], ['marlin 150 kg, jumper', 150, 28, { jumper: true }],
];
const bots = [['greedy, no drag', { bot: 'greedy', drag: false }], ['good', {}], ['holdjump', { bot: 'holdjump' }], ['greedy', { bot: 'greedy' }], ['never', { bot: 'never' }], ['boat 3 m/s', { away: 3 }], ['boat 4.5 m/s', { away: 4.5 }], ['boat 3, eased 5 s', { away: 3, easeAfter: 5 }], ['good, no drag', { drag: false }]];
for (const [name, wt, d0, base] of cases) {
  for (const [bn, bo] of bots) {
    const res = []; for (let i = 0; i < N; i++) res.push(run(wt, d0, { ...base, ...bo }));
    const c = (e) => res.filter((r) => r.ev === e).length, land = res.filter((r) => r.ev === 'land').map((r) => r.t).sort((a, b) => a - b);
    const jm = res.reduce((a, r) => a + r.jumps, 0) / N;
    console.log(`${name.padEnd(24)} ${bn.padEnd(18)} landed ${String(c('land')).padStart(2)}/${N} median ${land.length ? land[land.length >> 1].toFixed(0).padStart(3) : '  -'} s  snap ${String(c('snap')).padStart(2)}  thrown ${String(c('thrown')).padStart(2)}  timeout ${c('timeout')}  jumps/fight ${jm.toFixed(1)}`);
  }
}
