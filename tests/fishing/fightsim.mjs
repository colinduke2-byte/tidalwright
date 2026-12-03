// Node sim of the fight model in fishing.js (code between FIGHT-MODEL markers). Bot = "decent player":
// holds when tension < 0.62 and no run arrow is showing; reacts after a delay.
import fs from 'fs';
const src = fs.readFileSync(new URL('../../fishing.js', import.meta.url), 'utf8');
const code = src.split('// FIGHT-MODEL-BEGIN')[1].split('// FIGHT-MODEL-END')[0].replace(/export /g, '');
const M = new Function(code + '; return { FIGHT, fightK, newFight, stepFight };')();
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const depthAt = () => 20;
function run(wt, d0, opts = {}) {
  const f = {}, env = { ox: 0, oz: 0, rnd, lineStrength: opts.ls ?? 1, reelSpeed: opts.rs ?? 1, depthAt, landR: 2.2 + Math.min(1.2, Math.cbrt(wt / 13) * 0.5) };
  M.newFight(f, wt, 0, d0, 0, 0, rnd);
  const dt = 1 / 30, react = opts.react ?? 0.2; let t = 0, held = false, queue = [], maxD = 0;
  while (t < 300) {
    const arrow = f.phase === 'run' || f.phase === 'tell';
    const want = opts.bot ? opts.bot(f) : (f.T < 0.62 && !(arrow && f.T > 0.0));
    queue.push([t + react, want]);
    while (queue.length && queue[0][0] <= t) held = queue.shift()[1];
    const ev = M.stepFight(f, held, dt, env); t += dt; maxD = Math.max(maxD, f.d);
    if (ev === 'land' || ev === 'snap' || ev === 'thrown') return { ev, t, maxD };
  }
  return { ev: 'timeout', t, maxD };
}
const cases = [['sardine 0.12kg', 0.12, 18], ['small snapper 0.6kg', 0.6, 18], ['snapper 2.8kg', 2.8, 20], ['big snapper 5kg', 5, 24], ['tuna 25kg', 25, 24], ['tuna 60kg', 60, 24], ['tuna 110kg', 110, 24]];
for (const [name, wt, d0] of cases) {
  for (const [label, o] of [['base', {}], ['rod3', { ls: 1.9, rs: 1.5 }], ['react .4', { react: 0.4 }], ['react .55', { react: 0.55 }]]) {
    const res = []; for (let i = 0; i < 40; i++) res.push(run(wt, d0, o));
    const land = res.filter((r) => r.ev === 'land'), ts = land.map((r) => r.t).sort((a, b) => a - b);
    const cnt = (e) => res.filter((r) => r.ev === e).length;
    console.log(`${name.padEnd(20)} ${label.padEnd(14)} k=${M.fightK(wt).toFixed(2)} landed ${land.length}/40 median ${ts.length ? ts[ts.length >> 1].toFixed(0) : '-'}s range ${ts.length ? ts[0].toFixed(0) + '-' + ts[ts.length - 1].toFixed(0) : '-'} snap ${cnt('snap')} thrown ${cnt('thrown')} timeout ${cnt('timeout')} maxD ${Math.max(...res.map((r) => r.maxD)).toFixed(0)}`);
  }
}
// a lazy player who just holds the button the whole time
for (const [name, wt] of [['snapper 2.8kg', 2.8], ['tuna 60kg', 60], ['sardine', 0.12]]) {
  const r = []; for (let i = 0; i < 20; i++) r.push(run(wt, 20, { bot: () => true }));
  console.log('always-hold', name, r.map((x) => x.ev[0]).join(''));
  const r2 = []; for (let i = 0; i < 20; i++) r2.push(run(wt, 20, { bot: () => false }));
  console.log('never-hold ', name, r2.map((x) => x.ev[0]).join(''));
}
