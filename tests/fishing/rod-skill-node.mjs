// Node test: what each way of playing a rod fight is worth, per species and skill (fight.js, TUNE.rod).
//   node --import ./tests/zone/on-index.mjs tests/fishing/rod-skill-node.mjs [--table] [--ref <another tree>]
// newcomer: only holds and lets go, sees things late (0.45 s), keeps holding through three runs or leaps in ten, never moves the rod. seasoned: the same button, quicker and better timed.
// angler: also lays the rod over against the fish, keeps it low for jumpers and bows to a leap, high for a sounding fish, pumps a heavy one.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname, arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? '' : process.argv[i + 1]; };
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(pathToFileURL(ROOT + 'vendor/three.module.js').href)}, shortCircuit: true }; return n(s, c); }`));
const FM = await import(pathToFileURL((arg('--ref') || ROOT.slice(0, -1)) + '/fight.js').href);
const { ALL_SPECIES, weightOf } = await import(pathToFileURL(ROOT + 'sealife.js').href);
const { TUNE, newFight, stepFight, profileOf, behaviourOf, rodCatchable, landingFor } = FM;
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const rng = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const byId = (id) => ALL_SPECIES.find((s) => s.id === id);
const WHO = { newcomer: { react: 0.45, ease: 0.62, hook: 0.75, miss: 0.3 }, seasoned: { react: 0.22, ease: 0.7, hook: 1, reads: true }, angler: { react: 0.22, ease: 0.72, hook: 1, reads: true, rod: true } };
export function fight(sp, who, o = {}) {
  const W = WHO[who], wt = weightOf(sp, sp.length), rnd = rng(o.seed ?? 7), rnd2 = rng((o.seed ?? 7) * 131 + 5), f = {}, ld = landingFor(sp, wt, sp.length, { net: 2, gaff: true }, { nearBoat: true, aboard: true });
  const env = { ox: 0, oz: 0, rnd, lineStrength: o.ls ?? 1, reelSpeed: o.rs ?? 1, depthAt: () => o.water ?? 30, landR: 3.2, drag: o.drag ?? TUNE.dragDefault, awayV: 0, chafe: o.chafe ?? 0, maxLine: o.maxLine ?? 60 + 2.5 * (o.range ?? 28), cover: o.cover ?? 'reef', coverDist: 9, landStam: ld.stam, side: 0, lift: 0 };
  newFight(f, wt, 0, 22, 0, 0, rnd, profileOf(sp), { hook: W.hook });
  const q = [], dt = 1 / 30, seen = {}; let t = 0, cur = [false, 0, 0], miss = false, was = '';
  while (t < 1200) {
    const air = f.jump >= 0, run = f.phase === 'run' || f.phase === 'tell', pull = (0.35 + 0.65 * f.k) * f.runPow / env.lineStrength; let want, side = 0, lift = 0;
    const what = air ? 'air' : run ? 'run' : ''; if (what !== was) { was = what; miss = !!what && !!W.miss && rnd2() < W.miss; }
    if (miss) want = true; else if (air) want = false; else if (f.inCover) want = !!W.rod && f.k < 0.55 && !f.P.twist; else if (W.reads && f.phase === 'run' && f.act === 'cover') want = 0.55 + 0.75 * pull < 1 && f.T < 0.9;
    else if (run) want = W.rod && f.phase === 'run' ? 0.65 + 0.75 * pull < 0.92 && f.T < 0.88 : false; else if (f.sulk > 0 && W.reads) want = !!W.rod || t % 1.5 > 0.55;   // down and sulking: ease off and heave (the angler lifts and swings)
    else want = f.T < W.ease;
    if (W.rod) {
      const dx = f.x, dz = f.z, d = Math.hypot(dx, dz) || 1, across = f.phase === 'run' ? (f.rdx * -dz + f.rdz * dx) / d : f.face;
      side = f.inCover ? Math.sign(Math.sin(t * 3.4)) : -Math.sign(across) * 0.9;
      lift = air ? -1 : f.phase === 'run' && f.act === 'sound' ? 1 : f.phase === 'run' && (f.P.jump ?? 0) > 0.3 ? -0.6 : !run && !f.inCover && f.k > 0.4 ? Math.sin(t * 2.6) * 0.8 : 0;
    }
    q.push([t + W.react, [want, side, lift]]); while (q.length && q[0][0] <= t) cur = q.shift()[1];
    env.side = cur[1]; env.lift = cur[2];
    const ev = stepFight(f, cur[0], dt, env); t += dt; if (ev) seen[ev] = (seen[ev] ?? 0) + 1;
    if (['land', 'snap', 'thrown', 'pulled', 'cut'].includes(ev)) return { ev, t, seen, f };
  }
  return { ev: 'timeout', t, seen, f };
}
const rod = ALL_SPECIES.filter((s) => rodCatchable(s) && !behaviourOf(s).instant).map((sp) => ({ sp, kg: weightOf(sp, sp.length) })).sort((a, b) => a.kg - b.kg), N = 24;
const rows = rod.map(({ sp, kg }) => {
  const r = { id: sp.id, kg, way: profileOf(sp).way?.kind ?? '' };
  for (const who in WHO) { let land = 0; const ts = [], ends = {}; for (let i = 0; i < N; i++) { const x = fight(sp, who, { seed: 31 + i * 7 }); ends[x.ev] = (ends[x.ev] ?? 0) + 1; if (x.ev === 'land') { land++; ts.push(x.t); } } ts.sort((a, b) => a - b); r[who] = { land: land / N, t: ts[ts.length >> 1] ?? NaN, ends }; }
  return r;
});
const pc = (x) => (x * 100).toFixed(0).padStart(4) + '%', avg = (l, f) => l.reduce((s, r) => s + f(r), 0) / (l.length || 1);
if (process.argv.includes('--table')) for (const r of rows) console.log(`  ${r.id.padEnd(22)}${r.kg.toFixed(1).padStart(7)} kg ${r.way.padEnd(6)} ` + Object.keys(WHO).map((w) => `${pc(r[w].land)} ${r[w].t.toFixed(0).padStart(4)} s`).join('  | ') + '   ' + JSON.stringify(r.newcomer.ends));
const CLASS = [['small, under 1 kg', 0, 1], ['ordinary, 1 to 5 kg', 1, 5], ['strong, 5 to 20 kg', 5, 20], ['big, 20 to 80 kg', 20, 80], ['giants, over 80 kg', 80, 1e9]], C = {};
for (const [n, a, b] of CLASS) {
  const l = rows.filter((r) => r.kg >= a && r.kg < b); C[a] = {};
  for (const w in WHO) { const ts = l.map((r) => r[w].t).filter(Number.isFinite).sort((x, y) => x - y); C[a][w] = { land: avg(l, (r) => r[w].land), t: ts[ts.length >> 1] }; }
  console.log(`  ${n.padEnd(22)} ${String(l.length).padStart(3)} species  ` + Object.keys(WHO).map((w) => `${w} ${pc(C[a][w].land)} ${C[a][w].t?.toFixed(0)} s`).join('   '));
}
if (!arg('--ref')) {
  ok('a newcomer who only holds and lets go lands ordinary fish', C[0].newcomer.land > 0.85 && C[1].newcomer.land > 0.8, `${pc(C[0].newcomer.land)} ${pc(C[1].newcomer.land)}`);
  ok('the rod is worth at least a fifth of the time on every size from 1 kg up', [1, 5, 20, 80].every((a) => C[a].angler.t < 0.8 * C[a].seasoned.t));
  ok('skill lands the big ones: a clear step from newcomer to angler', C[20].angler.land - C[20].newcomer.land > 0.15 && C[80].angler.land - C[80].newcomer.land > 0.15);
  ok('no species is worse off for a well handled rod', rows.every((r) => r.angler.land >= r.seasoned.land - 0.17), rows.filter((r) => r.angler.land < r.seasoned.land - 0.17).map((r) => `${r.id} ${pc(r.seasoned.land)} ${pc(r.angler.land)}`).join(', '));
  // the drag: what a missed run costs
  const D = (drag, id) => { let n = 0; for (let i = 0; i < 40; i++) if (fight(byId(id), 'newcomer', { seed: 11 + i * 5, drag }).ev === 'land') n++; return n / 40; }, amb = [0.65, 0.8, 1.05].map((x) => D(x, 'yellowfin'));
  ok('an easier drag forgives a run held through, a tight one does not', amb[0] > amb[2] + 0.3, `yellowfin, newcomer, drag 65 / 80 / 105%: ${amb.map(pc).join('')}`);
  // under the hull: the line frays, so the same pull that held before parts it
  { const f = {}, rnd = rng(3), sp = byId('almaco') ?? byId('amberjack'), env = { ox: 0, oz: 0, rnd, lineStrength: 1, reelSpeed: 1, depthAt: () => 30, landR: 0.1, drag: 1.1, awayV: 0, maxLine: 150, cover: '', coverDist: 9, landStam: 0.3, side: 0, lift: 0, chafe: 1 }; newFight(f, 10, 0, 12, 0, 0, rnd, profileOf(sp), { hook: 1 }); for (let i = 0; i < 240; i++) stepFight(f, f.T < 0.6 && f.phase === 'rest', 1 / 30, env); ok('a line dragged under the boat wears', f.fray > 0.2, f.fray.toFixed(2)); }
  // each kind known by its way: turns between runs, how far it swims across, what the tip does
  { const kinds = {}; for (const r of rows) (kinds[r.way] ??= []).push(r.id); console.log('  ways: ' + Object.entries(kinds).map(([k, l]) => `${k} ${l.length} (${l.slice(0, 3).join(', ')})`).join('; '));
    ok('the species fight in at least seven recognisable ways', Object.keys(kinds).length >= 7 && Math.max(...Object.values(kinds).map((l) => l.length)) < rows.length * 0.4); }
  // the fly rod: the same fight on a light leader
  const { FLY, FLY_SPECIES } = await import(pathToFileURL(ROOT + 'fly-rules.js').href), ids = (Array.isArray(FLY_SPECIES) ? FLY_SPECIES.map((x) => x.id ?? x) : Object.keys(FLY_SPECIES)).filter(byId), fl = {};
  for (const id of ids) { const R = {}; for (const w in WHO) { let n = 0; const ts = []; for (let i = 0; i < 40; i++) { const x = fight(byId(id), w, { seed: 9 + i * 13, ls: FLY.fight.strength, rs: FLY.fight.reel, drag: FLY.fight.drag, water: 1.2, cover: '', maxLine: FLY.line.len + FLY.line.backing }); if (x.ev === 'land') { n++; ts.push(x.t); } } ts.sort((a, b) => a - b); R[w] = [n / 40, ts[ts.length >> 1]]; } fl[id] = R; console.log(`  fly ${id.padEnd(12)}` + Object.entries(R).map(([w, v]) => `${w} ${pc(v[0])} ${v[1]?.toFixed(0)} s`).join('   ')); }
  ok('on the fly rod a well handled rod is worth as much', Object.values(fl).every((R) => R.angler[0] >= R.seasoned[0] - 0.05 && !(R.seasoned[1] > 15 && R.angler[1] > 0.85 * R.seasoned[1])), "fights over 15 s are at least 15% shorter");
}
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
