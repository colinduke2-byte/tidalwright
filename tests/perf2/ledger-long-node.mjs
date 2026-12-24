// The build ledger (lod.js): two builders with long steps do not land in the same frame, and neither is kept waiting for two frames running.
//   node --import ./tests/zone/on-index.mjs tests/perf2/ledger-long-node.mjs
import { createBuildLedger } from '../../lod.js';
let T = 0, bad = 0; const ok = (c, s) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', s); };
const L = createBuildLedger({ now: () => T }), at = { d: 0, seen: true };
const long = { rooms: 7, traders: 6 }; let both = 0, gap = 0, since = { rooms: 0, traders: 0 }, ran = { rooms: 0, traders: 0 };
for (let f = 0; f < 60; f++) {
  L.begin(6); let n = 0; for (const k of Object.keys(long)) { const g = L.take(k, 3, at); if (g > 0) { T += long[k]; n++; ran[k]++; since[k] = 0; } else gap = Math.max(gap, ++since[k]); L.spend(k); }
  if (f > 0 && n > 1) both++;   // (the first time their steps are not known yet)
}
ok(both === 0, `both in one frame: ${both} of 59`); ok(ran.rooms > 25 && ran.traders > 25, `each gets its turn: ${ran.rooms} and ${ran.traders} of 60 frames`); ok(gap === 1, `the longest wait: ${gap} frame`);
const S = createBuildLedger({ now: () => T }); let refused = 0;
for (let f = 0; f < 30; f++) { S.begin(6); S.take('terrain', 4, at); T += 9; S.spend('terrain'); const g = S.take('town', 3, at); if (!(g > 0)) refused++; T += 1; S.spend('town'); }
ok(refused === 0, 'a near builder with short steps is never made to wait');
// the island being built (free, in turns) against a near builder with long steps, and against one with short steps
for (const ms of [6, 2]) {
  const I = createBuildLedger({ now: () => T }); let two = 0, isl = 0, run = 0;
  for (let f = 0; f < 60; f++) { I.begin(6); const a = I.take('islands', 5, { free: true, turns: true }); if (a > 0) { T += 5; isl++; } I.spend('islands'); const b = I.take('town', 3, at); if (b > 0) { T += ms; run++; } I.spend('town'); if (f && a > 0 && b > 0) two++; }
  if (ms > 4) ok(two === 0 && isl >= 30 && run >= 30, `the island and a long-stepping town take turns (${two} together, ${isl} and ${run} frames)`); else ok(isl === 60 && run === 60, 'the island never waits for a town with short steps');
}
// five builders whose steps run past their grant: one a frame, each in its turn, whatever their order in the frame
{ const M = createBuildLedger({ now: () => T }), ms = { a: 4.5, b: 7, c: 5, d: 6, e: 9 }, names = Object.keys(ms), last = {}, runs = {}; let two = 0, wait = 0;
  for (let f = 0; f < 200; f++) { M.begin(6); let n = 0; for (const k of f & 1 ? names : [...names].reverse()) { const g = M.take(k, 3, at); if (g > 0) { T += ms[k]; n++; if (f > 5) wait = Math.max(wait, f - (last[k] ?? f)); last[k] = f; runs[k] = (runs[k] ?? 0) + 1; } M.spend(k); } if (f > 5 && n > 1) two++; }
  ok(two <= 2, `five long-stepping builders: two in one frame ${two} times in 194`); ok(wait <= 6 && names.every((k) => runs[k] >= 30), `and none starves: the longest wait ${wait} frames, ${names.map((k) => runs[k]).join(' ')} of 200`); }
// a builder that keeps to what it is granted shares the frame with a long-stepping one, however long its whole ask is
{ const M = createBuildLedger({ now: () => T }); let refused = 0; for (let f = 0; f < 60; f++) { M.begin(6); const a = M.take('islands', 3, { free: true, turns: true }); if (a > 0) T += 3.5; M.spend('islands'); const g = M.take('ice', 4, at); if (g > 0) T += g; else refused++; M.spend('ice'); }
  ok(refused === 0, `a builder that keeps to its grant is never made to wait (${refused})`); }
process.exit(bad ? 1 : 0);
