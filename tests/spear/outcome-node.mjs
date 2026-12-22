// Node test: what a spear shot does follows from where it lands (spear.js touches, placement, rollShot, fight). No dice anywhere.
//   node --import ./tests/zone/on-index.mjs tests/spear/outcome-node.mjs [--table]
// newcomer: aims at the fish, off by a hand's breadth or two, shoots half drawn half the time, hangs on in a fight.
// hunter: aims behind the gills, full draw, side on, swims with a big fish.
import * as THREE from 'three';
const ROOT = new URL('../../', import.meta.url).href, SP = await import(ROOT + 'spear.js'), SL = await import(ROOT + 'sealife.js'), FM = await import(ROOT + 'fight.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
let seed = 7; const r = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }, g = () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(6.2832 * r());
const player = { say() {}, position: new THREE.Vector3(), facing: 0 };
const kit = SP.createSpearKit({ scene: new THREE.Scene(), state: null, life: null, world: { groundAt: () => -30 }, ocean: { heightAt: () => 0 }, camera: new THREE.PerspectiveCamera(), player, bubbles() {}, spear: new THREE.Group() });
kit.craft = false; kit.rng = () => { throw new Error('dice'); };
const fish = (sp, L, yaw) => { const show = sp.show ?? 1, scale = L / sp.length * show, B = sp.body; return { species: sp, pop: { sp, yaw: [yaw], scale: [scale], gone: [0], p: [0, -5, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0, x: 0, y: -5, z: 0, vx: 0, vy: 0, vz: 0, length: L, weight: SL.weightOf(sp, L), radius: Math.max(...(B?.depth ?? [0.25])) * sp.length * 0.65 * scale }; };
/** One shot from ang degrees off the nose, at s along the body and y (of half its depth) up, from D metres. swim: goes with it in a fight. */
export function shot(sp, { L = sp.length, ang = 90, s = 0.2, y = 0, D = 3.2, power = 1, gear = 0, tip = 'flopper', float = false, swim = 0, grace = 0.1, dy = 0, fps = 60 }) {
  const yaw = 0.7, h = fish(sp, L, yaw), hx = Math.sin(yaw), hz = Math.cos(yaw), half = 0.5 * L * (sp.show ?? 1), hh = Math.max(...(sp.body?.depth ?? [0.25])) * half, a = yaw + ang * Math.PI / 180;
  const st = new THREE.Vector3(Math.sin(a) * D, -5 + dy, Math.cos(a) * D), dir = new THREE.Vector3(hx * s * half, -5 + y * hh, hz * s * half).sub(st).normalize(), end = st.clone().addScaledVector(dir, D + 2);
  // the shaft flies as player.js flies it: a frame at a time, each frame's path being the last half metre of the shaft and the way it went
  { const v0 = 14; let at = 0, hit = false; const a = new THREE.Vector3(), b = new THREE.Vector3(); while (!hit && at < D + 2) { const d = v0 / fps; a.copy(st).addScaledVector(dir, at - 0.5); at += d; b.copy(st).addScaledVector(dir, at); hit = kit.touches(h, a, b, grace); } if (!hit) return { out: 'miss' }; }
  const way = 1 - 0.8 * Math.min(1, D / 6.5) ** 2, place = kit.placement(h, dir, st.x, st.y, st.z), x = kit.rollShot(h, place, power, { off: kit.offCentre, way, gear: SP.GEAR[gear], tip, float });
  if (!x.hold) return { out: 'tore off', ...x }; if (x.stoned) return { out: 'stone dead', ...x }; if (!x.fight) return { out: 'landed', ...x };
  kit.K.shot = x; kit.K.gear = SP.GEAR[gear]; const F = kit.K.fight; Object.assign(F, { on: true, t: 0, stam: 1, T: Math.min(20, Math.max(5, 4 + 1.6 * Math.sqrt(h.weight))), taut: 0, tautT: 0, kg: h.weight, name: 'x', float, pay: 0, said: 0, wear: 0, wob: 1, fx: 0, fz: 1 });
  const S = { pos: new THREE.Vector3(0, -5, 0), dir: dir.clone() }, hand = st.clone(), v = new THREE.Vector3(); kit.snd && 0; let o = 'fight', k = 0;
  const keep = kit.K; kit.rng = () => 0.5; for (; k < 3000 && o === 'fight'; k++) { o = kit.fight(1 / 30, k / 30, S, hand, v); const t = S.pos.clone().sub(hand).setLength(swim); hand.addScaledVector(v, 1 / 30).addScaledVector(t, 1 / 30); v.multiplyScalar(0.96); } kit.rng = () => { throw new Error('dice'); };
  return { out: { land: 'landed', tear: 'tore in the fight', lost: 'took the spear' }[o] ?? o, secs: k / 30, ...x };
}
const byId = (id) => SL.ALL_SPECIES.find((s) => s.id === id), snap = byId('snapper');
ok('the same shot twice does the same thing', JSON.stringify(shot(snap, { s: -0.6, y: 0.6 })) === JSON.stringify(shot(snap, { s: -0.6, y: 0.6 })));
{ const L = 0.5, at = (o) => shot(snap, { L, ...o }).out;   // about 1.6 kg
  const row = [['behind the gills', at({ s: 0.2 })], ['head', at({ s: 0.75 })], ['head, near its edge', at({ s: 0.75, y: 0.75 })], ['body', at({ s: -0.25 })], ['tail, square on', at({ s: -0.75 })], ['tail, near its edge', at({ s: -0.8, y: 0.3 })], ['over the back', at({ y: 2.8 })]];
  console.log('  1.6 kg red snapper, side on: ' + row.map((x) => x.join(': ')).join('; '));
  ok('a red snapper hit fair and square anywhere from the gills to the body is landed', at({ s: 0.2 }) === 'landed' && at({ s: -0.25 }) === 'landed'); ok('through the head it is stone dead', at({ s: 0.75 }) === 'stone dead'); ok('clear over its back is a miss, not a hit', at({ y: 2.8 }) === 'miss');
  const h = fish(snap, L, 0.7), v = new THREE.Vector3(0, -5 + 0.12, 0), w = v.clone(); v.x -= 3; w.x += 3; ok('the tail is part of the fish: a shaft through the root of it hits', shot(snap, { L, s: -0.85, grace: 0 }).out !== 'miss'); }
{ const T = [['pole', 0, 'flopper', false], ['pole, slip tip', 0, 'slip', false], ['pneumatic, float', 3, 'flopper', true]], big = byId('amberjack') ?? byId('almaco');
  for (const [n, gear, tip, float] of T) for (const L of [0.6, 0.9]) { const o = (s, swim, y = 0) => shot(big, { L, s, y, gear, tip, float, swim }).out; console.log(`  ${fish(big, L, 0).weight.toFixed(1)} kg ${big.id}, ${n}: gills ${o(0.2, 0)}; body ${o(-0.2, 0)}, swum with ${o(-0.2, 2.6)}; tail ${o(-0.7, 0)}, swum with ${o(-0.7, 2.6)}`); }
  ok('swimming with a big fish saves a middling shot that hanging on would tear', shot(snap, { L: 0.86, s: -0.3, y: 0.4, swim: 0 }).out === 'tore in the fight' && shot(snap, { L: 0.86, s: -0.3, y: 0.4, swim: 3 }).out === 'landed', `${fish(snap, 0.86, 0).weight.toFixed(1)} kg: ${shot(snap, { L: 0.86, s: -0.3, y: 0.4 }).out} / ${shot(snap, { L: 0.86, s: -0.3, y: 0.4, swim: 3 }).out}`); }
{ const kg = SP.GEAR[0].big * 1.12, L = snap.length * Math.cbrt(kg / SL.weightOf(snap, snap.length)), o = (x) => shot(snap, { L, D: 3.2, ...x }).out;
  ok('a snapper a little over the pole spear, hit soundly in the body, outlasts the fight without being chased', [90, 60].every((ang) => [-0.25, 0.1].every((s) => o({ s, ang, y: 0.3 }) === 'landed')), `${fish(snap, L, 0).weight.toFixed(1)} kg: ${[90, 60].map((ang) => o({ s: -0.25, ang, y: 0.3 })).join(', ')}`); }
{ const same = []; for (const fps of [30, 60, 144]) same.push([[-0.25, 0], [0.2, 0.3], [0.75, 0.2], [-0.7, 0.4]].map(([s, y]) => { const x = shot(snap, { L: 0.72, s, y, fps }); return x.out + ' ' + (x.off ?? 9).toFixed(2); }).join(', '));
  ok('the same shot does the same thing at 30, 60 and 144 frames a second', same.every((x) => x === same[0]), same[0]);
  ok('aimed at the middle it goes in at the middle', shot(snap, { L: 0.72, s: -0.2 }).off < 0.1); }
// every species a spear may take, by skill
const list = SL.ALL_SPECIES.filter((s) => s.body && s.body.width && !s.lake && FM.ruleOf(s) === 'keep' && SL.weightOf(s, s.length) < 60 && !FM.handNetOnly(s)), rows = [];
for (const sp of list) { const R = { id: sp.id, kg: SL.weightOf(sp, sp.length) };
  for (const who of ['newcomer', 'hunter']) { let n = 0; const ends = {}; for (let i = 0; i < 60; i++) { const half = 0.5 * sp.length, new_ = who === 'newcomer', e = new_ ? 0.11 : 0.035, x = shot(sp, { ang: new_ ? 90 + 40 * g() : 90 + 18 * g(), D: new_ ? 2.4 + 3 * r() : 2 + 1.6 * r(), s: (new_ ? 0 : 0.22) + g() * e / half, y: g() * e / Math.max(0.02, half * Math.max(...sp.body.depth)), power: new_ ? (r() < 0.5 ? 0.6 : 1) : 1, gear: R.kg > 5 ? 2 : 0, swim: new_ ? 0 : 2.6 }); ends[x.out] = (ends[x.out] ?? 0) + 1; if (x.out === 'landed' || x.out === 'stone dead') n++; } R[who] = n / 60; R[who + 'E'] = ends; }
  rows.push(R); }
if (process.argv.includes('--table')) for (const R of rows) console.log(`  ${R.id.padEnd(20)}${R.kg.toFixed(1).padStart(6)} kg  newcomer ${(R.newcomer * 100).toFixed(0).padStart(3)}%  hunter ${(R.hunter * 100).toFixed(0).padStart(3)}%  ${JSON.stringify(R.newcomerE)}`);
const avg = (l, k) => l.reduce((s, x) => s + x[k], 0) / Math.max(1, l.length), pc = (x) => (x * 100).toFixed(0) + '%';
for (const [n, a, b] of [['under 1.5 kg', 0, 1.5], ['1.5 to 5 kg', 1.5, 5], ['5 to 20 kg', 5, 20], ['over 20 kg', 20, 1e9]]) { const l = rows.filter((x) => x.kg >= a && x.kg < b); console.log(`  ${n.padEnd(14)} ${String(l.length).padStart(3)} species  newcomer ${pc(avg(l, 'newcomer'))}  hunter ${pc(avg(l, 'hunter'))}`); }
ok(`every one of the ${rows.length} species a spear may take can be taken`, rows.every((x) => x.hunter > 0.3), rows.filter((x) => x.hunter <= 0.3).map((x) => x.id + ' ' + pc(x.hunter)).join(', '));
ok('a newcomer takes more than half of the ordinary fish shot at', avg(rows.filter((x) => x.kg < 5), 'newcomer') > 0.5); ok('and a hunter nearly all', avg(rows.filter((x) => x.kg < 5), 'hunter') > 0.9 && avg(rows, 'hunter') - avg(rows, 'newcomer') > 0.15);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
