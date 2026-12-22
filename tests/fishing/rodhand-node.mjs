// Node test: the rod's angle from the mouse, the stick and the keys (rodhand.js), how bites read (bitefeel.js) and where a cast lands (fight.js castTiming).
//   node --import ./tests/zone/on-index.mjs tests/fishing/rodhand-node.mjs
import { pathToFileURL } from 'node:url';
const ROOT = new URL('../../', import.meta.url).pathname, imp = (f) => import(pathToFileURL(ROOT + f).href);
const { createRodHand } = await imp('rodhand.js'), { biteTap, biteTake, TAP, TAKE } = await imp('bitefeel.js'), { castTiming, biteProfile, TUNE, BEHAVIOUR, hookQuality } = await imp('fight.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const run = (h, secs, inp, on = true) => { for (let i = 0; i < secs * 60; i++) h.update(1 / 60, on, inp, 0); return h; };
{ const h = createRodHand(), r = { x: 0, y: 0 }; run(h, 2, { rodIn: r, camYaw: 0 }); ok('a rod nobody moves stays in the middle', h.side === 0 && h.lift === 0);
  r.x = 0.04; run(h, 1 / 60, { rodIn: r, camYaw: 0 }); ok('a small stray movement is no side pressure', h.side === 0 && r.x === 0);
  r.x = 0.5; r.y = 0.4; run(h, 1 / 60, { rodIn: r, camYaw: 0 }); const a = h.side, b = h.lift; ok('mouse right and up: the rod goes right and up', a > 0.8 && b > 0.8, `${a.toFixed(2)} ${b.toFixed(2)}`);
  run(h, 1, { rodIn: r, camYaw: 0 }); ok('it stays most of the way over for a second', h.side > 0.6); run(h, 12, { rodIn: r, camYaw: 0 }); ok('and comes home by itself', h.side === 0);
  r.x = 0.5; run(h, 1 / 60, { rodIn: r, camYaw: Math.PI }); ok('seen from in front, right on the screen is still right on the screen', h.side < -0.8);
  h.reset(); run(h, 0.5, { keys: new Set(['KeyA', 'KeyS']), camYaw: 0 }); ok('A leans it left, S lifts it', h.side < -0.9 && h.lift > 0.9); run(h, 1.2, { keys: new Set() }); ok('let go, it is back within a second or so', h.side === 0 && h.lift === 0);
  r.x = 0.5; run(h, 0.1, { rodIn: r }, false); ok('with no fish on, what the view turned by is thrown away', r.x === 0 && h.side === 0); }
{ const styles = [...new Set(Object.values(BEHAVIOUR).map((b) => b.bite))]; let bad = [];
  for (const s of styles) { const id = Object.keys(BEHAVIOUR).find((k) => BEHAVIOUR[k].bite === s), p = biteProfile({ id }), W = p.window;
    for (let t = 0; t <= W; t += 0.02) { const o = biteTake(s, t, p.sweet, W), q = hookQuality(p, t), under = o.dip > 0.8; if (under && q < 1 && Math.min(Math.abs(t - p.sweet[0]), Math.abs(t - p.sweet[1])) > 0.12) bad.push(`${s}@${t.toFixed(2)} under but poor`); if (!under && q === 1 && t > p.sweet[0] + 0.1 && t < p.sweet[1] - 0.02) bad.push(`${s}@${t.toFixed(2)} good but not under`); } }
  ok(`for all ${styles.length} styles the float is right under exactly while a strike holds`, bad.length === 0, bad.slice(0, 5).join(', '));
  const sig = styles.map((s) => { const id = Object.keys(BEHAVIOUR).find((k) => BEHAVIOUR[k].bite === s), p = biteProfile({ id }), t = Math.max(0.03, p.sweet[0] * 0.45), o = biteTake(s, t, p.sweet, p.window), k = biteTap(s, 0.12); return [s, o.dip, o.lay, o.tow / 3, o.load, o.shiver, o.pay / 14, k.lay, k.dip, k.shiver, k.tow, p.sweet[0], p.taps[1] / 5]; });
  let near = 9, who = ''; for (let i = 0; i < sig.length; i++) for (let j = 0; j < i; j++) { const d = Math.hypot(...sig[i].slice(1).map((v, k) => v - sig[j][k + 1])); if (d < near) { near = d; who = sig[i][0] + '/' + sig[j][0]; } }
  ok('no two styles look alike before the strike', near > 0.15, `closest ${who} ${near.toFixed(2)}`); }
{ const at = (p, o, d) => castTiming(p, o, d, 28), a = at(0.85, 0, 20), b = at(0.2, 0, 20), c = at(1, 0.8, 20), d = at(1, 2.4, 20), e = at(0.45, 0, 6);
  ok('let go in time, a cast lands on the mark', a.along === 0 && a.side === 0 && c.side === 0); ok('let go at once it drops well short', b.along < -6, b.along.toFixed(1) + ' m of 20');
  ok('held far too long it swings wide, a metre or two', Math.max(...[1.4, 1.8, 2.4, 3].map((o) => Math.abs(at(1, o, 20).side))) > 1.5); ok('a short lob needs less wind-up than a long throw', e.along === 0 && at(0.45, 0, 26).along < -3);
  const err = (sd) => { let s = 12345, r = () => { s = s * 16807 % 2147483647; return s / 2147483647; }, l = []; for (let i = 0; i < 400; i++) { const g = Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.283 * r()), T = Math.max(0.05, 1.25 + sd * g), p = Math.min(1, T / 1.1), x = at(p, Math.max(0, T - 1.1), 20); l.push(Math.hypot(x.along, x.side)); } l.sort((x, y) => x - y); return [l[200], l[360]]; };
  const N = err(0.55), X = err(0.12); ok('at 20 m a practised hand lands within half a metre nine times in ten, a new one does not', X[1] < 0.5 && N[1] > 2, `new: median ${N[0].toFixed(1)}, nine in ten ${N[1].toFixed(1)} m; practised ${X[0].toFixed(1)}, ${X[1].toFixed(1)} m`); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
