// Wet sand (p14 review I-01, I-07): node --import ./tests/zone/on-index.mjs tests/shore/wet-sand.mjs
// Node only. Checks the tide-wetness model (tide-wet.js wetAt, the JS mirror of terrain.js twWetAt) and that the shader is
// built from the same numbers:
//   1. ground the tide never reaches is never wet, at any phase, any amplitude (it went dark and glossy at every high water);
//   2. the band is narrow: at spring high water nothing above about 0.9 m is wet, at low water nothing above 0.35 m;
//   3. it dries from the top as the tide falls, and fast enough that two hours after high water the top of the band is drying;
//   4. the shader text carries the WET_LOOK numbers and the rock and high-ground detail (ROCK_LOOK);
//   5. the shore up close (WET_LOOK.v 2): one gated texture read, no derivatives of its own, the band's height left alone; v 1 gives the old text.
import { wetAt, WET_LOOK } from '../../tide-wet.js';
import { TIDE_SEA } from '../../sealevel.js';
const seaY = (a, p) => TIDE_SEA.on ? -a * TIDE_SEA.share * Math.cos(p * Math.PI * 2) : 0, DOWN = TIDE_SEA.on ? 1.15 * TIDE_SEA.share : 0;   // the sea now (m from its mean), and the lowest it falls
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const AMPS = [0.6, 0.8, 1.0, 1.15], PH = []; for (let p = 0; p < 1; p += 0.005) PH.push(p);
// 1. never reached, never wet
for (const h of [1.2, 2, 10, 100, 500]) {
  let worst = 0; for (const a of AMPS) for (const p of PH) worst = Math.max(worst, wetAt(h, a, p));
  ok(worst === 0, `${h} m above the sea is never wet (worst ${worst.toFixed(3)})`);
}
ok(wetAt(10, 0.9, 0.501) === 0 && wetAt(2, 1.15, 0.51) === 0, 'just after high water a dry hillside stays dry (it used to read 1.00)');
// 2. narrow band
{
  let top = 0; for (let h = 0; h < 2; h += 0.01) if (wetAt(h, 1.15, 0.5) > 0.05) top = h;
  ok(top <= 0.9 && top >= 0.5, `at spring high water the wet band reaches ${top.toFixed(2)} m (0.5 to 0.9)`);
  let low = 0; for (let h = 0; h < 2; h += 0.01) if (wetAt(h, 1.15, 0) > 0.05) low = h;
  ok(low <= 0.35, `at low water only the sand within ${low.toFixed(2)} m of the sea is damp`);
  ok(AMPS.every((a) => PH.every((p) => wetAt(seaY(a, p) + 0.1, a, p) > 0.9)), 'the sand right at the sea is always damp');
  let tn = 0; for (let h = 0; h < 2; h += 0.01) if (wetAt(h, 0.6, 0.5) > 0.05) tn = h;
  ok(tn < top, `at neaps the band is lower (${tn.toFixed(2)} m)`);
}
// 3. dries from the top, only as the tide falls, with a soft top
for (const a of [0.6, 1.15]) {
  let mono = true; for (const p of PH) for (let h = 0.02; h < 1.5; h += 0.02) if (wetAt(h, a, p) > wetAt(h - 0.02, a, p) + 1e-9) mono = false;
  ok(mono, `amplitude ${a}: never wetter than the sand below it`);
  let fall = true; for (let h = 0; h < 1.2; h += 0.05) for (let p = 0.5; p < 0.99; p += 0.01) if (wetAt(h, a, p + 0.01) > wetAt(h, a, p) + 1e-9) fall = false;
  ok(fall, `amplitude ${a}: it only dries as the tide falls`);
  let step = 0; for (let h = 0.02; h < 1.5; h += 0.02) step = Math.max(step, wetAt(h - 0.02, a, 0.5) - wetAt(h, a, 0.5));
  ok(step < 0.35, `amplitude ${a}: the top of the band is soft (at most ${step.toFixed(2)} per 2 cm at high water)`);
}
{ const p2 = 0.5 + 3 / 12.42, a = wetAt(0.75, 1.15, 0.5), b = wetAt(0.75, 1.15, p2); ok(b < 0.5 * a, `three hours after spring high water the top of the band (0.75 m) has dried to ${b.toFixed(2)} from ${a.toFixed(2)}`); }
ok(WET_LOOK.damp.every((v) => v >= 0.6 && v <= 0.8) && WET_LOOK.damp[0] >= WET_LOOK.damp[2], 'wet sand is a little darker and warmer, not grey (damp factor 0.6 to 0.8, red at least blue)');
// 4. the shader is built from the same numbers
{
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../../terrain.js', import.meta.url), 'utf8');
  ok(/import \{ WET_LOOK \} from '\.\/tide-wet\.js'/.test(src) && /WET_LOOK\.reach/.test(src) && /WET_LOOK\.dryH/.test(src) && /if \(hm >= rv\) return sea;/.test(src), 'twWetAt takes its numbers from WET_LOOK and returns dry above the wet line');
  const T = await import('../../terrain.js');
  ok(T.ROCK_LOOK && T.ROCK_LOOK.on && T.ROCK_LOOK.steep[0] > T.ROCK_LOOK.steep[1] && T.ROCK_LOOK.bare[0] <= T.ROCK_LOOK.steep[1], 'rock on steep ground is on, and bare rock only where it is steeper still');
  ok(T.ROCK_LOOK.high[0] > 5, 'the weathered high ground starts well above any beach');
}
// 5. the shore up close
{
  const { wetFrag2, wetSheen2 } = await import('../../tide-wet.js');
  const g = wetFrag2({ tex: 'uTwGdTex', rock: true }), b = wetFrag2({ tex: 'uTwRockTex', rock: false }), code = (t) => t.replace(/\/\/.*$/gm, ''), n = (t, re) => (code(t).match(re) || []).length;
  ok(n(g, /textureGrad\(/g) === 1 && n(g, /texture\(/g) === 0 && n(g, /dFd[xy]|fwidth/g) === 0, 'one texture read, a textureGrad, and no derivatives of its own');
  ok(code(g).indexOf('if (twWn > 0.0)') > 0 && code(g).indexOf('if (twWn > 0.0)') < code(g).indexOf('textureGrad(') && WET_LOOK.from >= -0.75 - DOWN && WET_LOOK.to <= 1.6 && WET_LOOK.near[1] <= 60, 'read only near the camera and within about 1.5 m of the sea\'s level');
  ok(WET_LOOK.tex.every(Number.isInteger) && n(g, /undefined|NaN/g) === 0 && n(b, /twRockK/g) === 0 && n(b, /uTwGdTex/g) === 0 && n(g, /twRockK/g) === 1, 'the marks keep their place when the origin moves; bare rock only with rock-look v 2');
  for (const [t, m] of [[g, 'marks'], [b, 'marks without rock'], [wetSheen2(), 'sheen']]) ok(['()', '{}', '[]'].every(([a, z]) => code(t).split(a).length === code(t).split(z).length), `${m}: brackets match`);
  let up = 1; for (const m of code(g + wetSheen2()).matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)) if (!(+m[1] < +m[2])) up = 0;
  ok(up, 'every smoothstep rises (a falling one is undefined in GLSL)');
  // the ragged edge moves the band by at most wanderH either way: dry sand above the reach stays dry
  ok(WET_LOOK.wanderH <= 0.1, 'the ragged edge moves the band by at most 10 cm of height');
  let worst = 0; for (const a of AMPS) for (const p of PH) worst = Math.max(worst, wetAt(1.0 - WET_LOOK.wanderH, a, p)); ok(worst === 0, 'nothing a metre above the sea is ever wet, the ragged edge counted in');
  ok(WET_LOOK.near[0] > 0 && WET_LOOK.runup + 1.15 * WET_LOOK.reach + WET_LOOK.wrackUp < WET_LOOK.to, 'the high-water mark lies just above the highest wet line, inside the band that is drawn');
  // what the ground's program holds, for both looks
  const T = await import('../../terrain.js');
  const frag = (v) => { const was = WET_LOOK.v; WET_LOOK.v = v; try { return T.wetText(); } finally { WET_LOOK.v = was; } };
  ok(frag(2).includes('twFilm') && !frag(1).includes('twFilm') && /twWetK = twWetAt\(vTwWorld\.y\) \* twLand/.test(frag(1)) && /twWetK \* \(1\.0 - 0\.8 \* uWetNight\)/.test(frag(1)), 'v 2 draws the new shore, v 1 the old text');
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
