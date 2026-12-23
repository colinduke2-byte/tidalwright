// The storm sea, three rules (node only): under a closed sky no colour of the palette is violet at any hour, and a clear sky is left alone;
// the white wake is nothing at its strip's own border (it was cut there along a ruled line); the wind's wisps have no border and no glow at night.
//   node --import ./tests/zone/on-index.mjs tests/wx/storm-water-node.mjs
import fs from 'fs';
import { paletteAt, newPalette, applyWeather } from '../../sky.js';
import { WISP, createWisps } from '../../foamtex.js';
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i !== '' ? '  ' + i : '')); if (!c) fails++; };
const KEYS = ['bg', 'sky', 'zenith', 'hemiSky', 'hemiGround', 'shallow', 'mid', 'deep', 'foam', 'glint'];
// how violet: how far green falls short of where slate (cool) or warm grey (warm) has it, as a share of the colour's brightness
const violet = (c) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11, t = c.b > c.r ? (c.r + c.b) / 2 : c.b + 0.35 * (c.r - c.b); return (t - c.g) / Math.max(l, 1e-4); };
let worst = [-1], clear = [-1], moved = 0;
for (let h = 0; h < 24; h += 0.25) for (const cloud of [0, 0.6, 0.8, 1]) for (const rain of [0, 0.8]) {
  if (!cloud && rain) continue;
  const P = paletteAt(h, newPalette()), Q = paletteAt(h, newPalette()); applyWeather(P, { cloud, rain, fog: 0, flash: 0 });
  for (const k of KEYS) { const v = violet(P[k]); if (cloud) { if (v > worst[0]) worst = [v, k, h, cloud]; } else { if (v > clear[0]) clear = [v, k, h]; moved = Math.max(moved, Math.abs(P[k].r - Q[k].r), Math.abs(P[k].g - Q[k].g), Math.abs(P[k].b - Q[k].b)); } }
}
ok('a closed sky is never violet, at any hour', worst[0] < 0.06, worst.join(' '));
ok('a clear sky keeps its own dusk', moved === 0 && clear[0] > 0.1, clear.join(' '));
// the shaders' own lines, read as they stand
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const src = fs.readFileSync(new URL('../../ocean.js', import.meta.url), 'utf8'), rim = /m \*= (smoothstep\(.*\)); {3}\/\/ always nothing/.exec(src);
ok('the wake has its border rule', !!rim); ok('measured from the strip itself, which is narrower inside a turn', (src.match(/setAttribute\('aRim'/g) || []).length === 2);
if (rim) { const f = new Function('vRim', 'ft', 'smoothstep', 'clamp', 'abs', 'return ' + rim[1]); let edge = 0, mid = 1, cut = new Set();
  for (let x = 0; x <= 1; x += 0.05) for (let z = 0; z <= 1; z += 0.05) { edge = Math.max(edge, f(1, { x, z }, ss, clamp, Math.abs)); mid = Math.min(mid, f(0.5, { x, z }, ss, clamp, Math.abs)); let u = 1; while (u > 0 && f(u, { x, z }, ss, clamp, Math.abs) < 0.5) u -= 0.01; cut.add(u.toFixed(2)); }
  { const pad = +/WAKE_PAD = ([\d.]+)/.exec(src)[1]; ok('the strip is wider than the wake on it: the ragged foam ends before the border', pad >= 1.3 && Math.min(...[0, 0.5, 1].map((q) => f(1 / pad, { x: 0.5, z: q }, ss, clamp, Math.abs))) > 0.3, pad); }
  ok('nothing at the border, whatever the foam does', edge === 0, edge); ok('and nothing taken from the middle', mid === 1, mid); ok('along a line that wanders', cut.size > 12, cut.size + ' different places'); }
const W = createWisps(8, { name: 'w' }), fs2 = W.mesh.material.fragmentShader, body = /body = (.*);/.exec(fs2);
{ const f = new Function('x', 'y', 'smoothstep', 'n', 'return ' + body[1]); let e = 0; for (let s = 0; s <= 1; s += 0.05) e = Math.max(e, Math.abs(f(1, s, ss, { b: s })), Math.abs(f(s, 0, ss, { b: s })), Math.abs(f(s, 1, ss, { b: s }))); ok('a wisp fades out before its border', e < 1e-9, e); }
ok('longer than it is high, and it streams', WISP.run[1] > 5 * WISP.lift[1] && WISP.run[1] > 4 * WISP.run[0]); ok('the night takes most of it', WISP.dark >= 0.75);
ok('nothing drawn when none fly', W.mesh.visible === false); W.touch(3); ok('and one mesh when they do', W.mesh.visible && W.mesh.geometry.index.count === 6);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
