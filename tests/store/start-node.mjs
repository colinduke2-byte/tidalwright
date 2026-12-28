// The graphics start for a player who has never chosen, and the gentle step down after it (bench-rules.js, start9). No browser, no drawing.
//   node --import ./tests/zone/on-index.mjs tests/store/start-node.mjs
import { cardKind, startCap, pickStart, createStepDown, WATCH, ORDER } from '../../bench-rules.js';
let fails = 0; const ok = (n, c, i = '') => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i ? '  ' + i : ''}`); };
const run = (ms, n) => Array.from({ length: n }, () => ms);

for (const [name, k] of [
  ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'software'], ['llvmpipe (LLVM 17.0.6, 256 bits)', 'software'], ['ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)', 'software'],
  ['ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'shared'], ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 'shared'], ['Intel(R) HD Graphics, or similar', 'shared'],
  ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11)', 'shared'], ['ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11)', 'shared'], ['ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11)', 'shared'], ['ANGLE (Qualcomm, Qualcomm(R) Adreno(TM) 690 GPU)', 'shared'],
  ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)', 'card'], ['ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 Direct3D11)', 'card'], ['ANGLE (AMD, AMD Radeon RX 6800 XT Direct3D11)', 'card'], ['ANGLE (AMD, AMD Radeon RX 7600M XT Direct3D11)', 'card'], ['ANGLE (AMD, AMD Radeon RX 640 Direct3D11)', 'card'], ['Apple GPU', 'card'], ['', 'card']])
  ok(`${name || 'no name'}: ${k}`, cardKind(name) === k, cardKind(name));
ok('shared graphics start at Medium on a 1080p screen, and may have High on a small one', startCap('shared', 1920 * 1080) === 'medium' && startCap('shared', 1366 * 768) === 'high' && startCap('card', 3840 * 2160) === 'ultra');
ok('a fast card on a fast screen starts at Ultra, shared graphics never do', pickStart(run(6.9, 300)) === 'ultra' && pickStart(run(6.9, 300), 'high') === 'high');
ok('60 a second on shared graphics at 1080p starts at Medium', pickStart(run(16.7, 180), 'medium') === 'medium');
ok('about 15 a second starts at Low', pickStart(run(66, 45), 'medium') === 'low');
ok('3 a second starts at Low (it used to be too few frames to decide, so High stayed)', pickStart(run(330, 12)) === 'low' && pickStart(run(700, 13)) === 'low');
ok('a hidden tab decides nothing', pickStart([16, 16, 9000]) === null && pickStart([]) === null);

// `play` runs a list of [seconds, ms per frame, playing] and gives the steps taken, as [second, setting]
function play(list, start = 'high') { const w = createStepDown(), out = []; let p = start, t = 0; for (const [s, f, on = true] of list) { for (let e = t + s * 1000; t < e;) { const ms = typeof f === 'function' ? f(p, t) : f; t += ms; const n = w.sample(ms, on, p); if (n) { p = n; out.push([Math.round(t / 1000), n]); } } } return Object.assign(out, { w }); }
const J = JSON.stringify;
{ const r = play([[600, 16.7]]); ok('a steady 60 never steps down', !r.length); }
{ const r = play([[600, (p) => ({ high: 45, medium: 28, low: 14 })[p]]]); ok('slow at High and fine at Medium: one step, after half a minute or more', r.length === 1 && r[0][1] === 'medium' && r[0][0] >= WATCH.windowS * WATCH.windows, J(r)); }
{ const r = play([[600, (p) => ({ high: 120, medium: 80, low: 40 })[p]]]); ok('slow at both: Medium, then Low, well apart, and no further', r.length === 2 && r[1][1] === 'low' && r[1][0] - r[0][0] > 60, J(r)); }
{ const r = play([[600, 60]]); ok('a step that does not help is the last one', r.length === 1, J(r)); }
{ const r = play(Array.from({ length: 60 }, () => [[9.9, 16.7], [1, 1000]]).flat()); ok('a one-second hitch every ten seconds steps nothing down', !r.length, J(r)); }
{ const r = play(Array.from({ length: 12 }, () => [[20, 50], [30, 16.7]]).flat()); ok('twenty slow seconds now and then step nothing down', !r.length, J(r)); }
{ const r = play([[600, 200, false]]); ok('menus, loading, a hidden tab: nothing counts', !r.length); }
{ const r = play([[5, 16.7], [0.1, 60000], [30, 50], [0.1, 60000], [600, 16.7]]); ok('a tab left for a minute is not one slow frame', !r.length, J(r)); }
{ const r = play([[600, 33.3]]); ok('a steady 30 (a browser saving power) is left alone', !r.length); }
{ let n = 0; const r = play([[1800, (p) => (++n % 3 ? 14 : 60)]]); ok('mostly quick with slow ones between: left alone', !r.length); }
{ let up = false; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let k = 0; k < 200; k++) { const r = play(Array.from({ length: 20 }, () => [rnd() * 60, 5 + rnd() * 120, rnd() > 0.2])); let i = 2; for (const [, p] of r) { if (ORDER.indexOf(p) >= i) up = true; i = ORDER.indexOf(p); } if (r.length > 2) up = true; } ok('200 random games: only ever downward, never more than twice', !up); }
{ const r = play([[600, (p) => ({ ultra: 60, high: 55, medium: 20, low: 14 })[p]]], 'ultra'); ok('slow at an Ultra it picked itself: High, then Medium, and no further', r.length === 2 && r[1][1] === 'medium', J(r)); }
ok('the player\'s own mix is not in its table at all', !play([[600, 200]], 'custom').length && !play([[600, 200]], 'low').length);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
