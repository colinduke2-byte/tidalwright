// Phase 14 (spear feel): where the point goes in, and whether it holds. Node only, a second or two:
//   node --import ./tests/zone/on-index.mjs tests/spear/feel-node.mjs
// Two faults made side and rear quarter shots at red snapper tear free:
//   1. spear.js placement() read where the tip was when the fish first came within its radius plus pad(): the tip is then up
//      to about 0.7 m short of the body, so a rear quarter shot scored as a tail shot while the shaft was drawn going in at
//      the middle. It now scores where the shaft is drawn going in.
//   2. A hiding constant inside createSpearKit was also called HOLD, and it hid the table of hold chances: HOLD[place] was
//      undefined, every gill, body and tail shot on a fish of 1.5 kg or more rolled NaN and tore free, whatever the dice.
// This flies the shaft the way player.js does (straight at 15 m/s, 1/30 s steps, hit when the tip's path comes within the
// fish's radius plus pad()), at a red snapper of real size from every side, still and swimming, led and not, and checks:
//   a. the place scored is where the shaft is drawn going in: the first point of the line inside the drawn body (an oval
//      tube from tail to head), worked out here separately (a miss only right at a boundary between two places);
//   b. side shots (60 to 120 degrees off the nose) at the middle of the body are never tail shots; a shot from straight
//      behind is a tail shot and one from straight ahead a head shot; the aim ring (kit.preview) agrees;
//   c. with the dice at 0.3 (spearKit.rng = () => 0.3, as tests/spear/snapper.mjs sets it) every shot that rollShot says
//      holds does hold: gill, body and tail shots on a 2 kg snapper hold, and a big one shot behind the gills lands.
// On wip/p14-stage before the fix (e90bcf4), a and c fail.
import * as THREE from 'three';
const ROOT = new URL('../../', import.meta.url).href;
const SP = await import(ROOT + 'spear.js');
const SL = await import(ROOT + 'sealife.js');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond || !extra ? '' : ' :: ' + extra}`); if (!cond) fails++; };

const sp = SL.ALL_SPECIES.find((s) => s.id === 'snapper');
const player = { say(m) { player.msg = m; }, position: new THREE.Vector3(), facing: 0 };
const kit = SP.createSpearKit({ scene: new THREE.Scene(), state: null, life: null, world: { groundAt: () => -30 }, ocean: { heightAt: () => 0 },
  camera: new THREE.PerspectiveCamera(), player, bubbles() {}, spear: new THREE.Group() });
kit.rng = () => 0.3; kit.craft = false;
const TIP = 1.2, V0 = 15, SHOW = sp.show ?? 1;

// a fish the way sealife.fishNear gives it: drawn scale, drawn radius, real length and weight
function fish(L, yaw, u) {
  const scale = (L / sp.length) * SHOW, halfH = Math.max(...sp.body.depth) * sp.length * 0.5, halfW = Math.max(...sp.body.width) * sp.length * 0.5;
  return { species: sp, pop: { sp, yaw: [yaw], scale: [scale], gone: [0], p: [0, -5, 0], v: [0, 0, 0], fl: [0, 0, 0] }, index: 0, x: 0, y: -5, z: 0,
    vx: Math.sin(yaw) * u, vy: 0, vz: Math.cos(yaw) * u, length: L, weight: SL.weightOf(sp, L), radius: Math.max(halfW, halfH) * scale * 1.3 };
}
const segDist = (p, a, b) => { const ab = b.clone().sub(a), l2 = ab.lengthSq(); const t = l2 > 1e-9 ? Math.min(1, Math.max(0, p.clone().sub(a).dot(ab) / l2)) : 0; return p.distanceTo(a.clone().addScaledVector(ab, t)); };
// where the shaft is drawn going in, -1 tail .. 1 head (a march along its line into an oval tube the size of the drawn body)
function drawnEntry(h, a, dir) {
  const yaw = h.pop.yaw[0], hx = Math.sin(yaw), hz = Math.cos(yaw), drawn = h.length * SHOW, half = drawn * 0.5;
  const hw = Math.max(...sp.body.width) * 0.5 * drawn, hh = Math.max(...sp.body.depth) * 0.5 * drawn;
  for (let t = 0; t < 14; t += 0.002) {
    const x = a.x + dir.x * t - h.x, y = a.y + dir.y * t - h.y, z = a.z + dir.z * t - h.z, u = x * hx + z * hz, l = x * hz - z * hx;
    if (Math.abs(u) <= half && (l / hw) ** 2 + (y / hh) ** 2 <= 1) return u / half;
  }
  let best = 1e9, bs = 0;   // it passes outside the drawn body (inside the hit pad): the axis point nearest the line
  for (let s = -1; s <= 1.0001; s += 0.01) {
    const q = new THREE.Vector3(h.x + hx * s * half, h.y, h.z + hz * s * half), d = q.distanceTo(a.clone().addScaledVector(dir, q.clone().sub(a).dot(dir)));
    if (d < best - 1e-9) { best = d; bs = s; }
  }
  return bs;
}
const CUTS = [0.55, -0.02, -0.42], section = (s) => s > 0.55 ? 'head' : s > -0.02 ? 'gill' : s > -0.42 ? 'body' : 'tail';

// one throw from ang degrees off the fish's nose (0 ahead, 90 side on, 180 behind), aimed aimS along the body (-1 tail .. 1 head)
function shoot({ L = 0.6, ang, u = 0.6, D = 3.2, aimS = 0, lead = true, dy = 0 }) {
  const yaw = 0.7, h = fish(L, yaw, u), hx = Math.sin(yaw), hz = Math.cos(yaw), half = L * 0.5 * SHOW;
  const a = yaw + ang * Math.PI / 180, start = new THREE.Vector3(h.x + Math.sin(a) * D, h.y + dy, h.z + Math.cos(a) * D);
  let target = new THREE.Vector3(h.x + hx * aimS * half, h.y, h.z + hz * aimS * half);
  if (lead) for (let k = 0; k < 4; k++) { const tt = Math.max(0, target.distanceTo(start) - TIP) / V0; target = new THREE.Vector3(h.x + hx * aimS * half + h.vx * tt, h.y, h.z + hz * aimS * half + h.vz * tt); }
  const dir = target.clone().sub(start).normalize(), preview = kit.preview(h, dir);
  const S = { pos: start.clone(), prev: new THREE.Vector3(), dir, start: start.clone(), power: 1, charge: 1 };
  for (let f = 0; f < 60; f++) {
    S.prev.copy(S.pos); S.pos.addScaledVector(dir, V0 / 30);
    h.x += h.vx / 30; h.z += h.vz / 30; h.pop.p[0] = h.x; h.pop.p[2] = h.z;
    const w = S.pos.clone().addScaledVector(dir, TIP), v = S.prev.clone().addScaledVector(dir, TIP - 0.5);
    if (segDist(new THREE.Vector3(h.x, h.y, h.z), v, w) > h.radius + kit.pad(h, true)) continue;
    const vis = drawnEntry(h, S.pos.clone().addScaledVector(dir, TIP - 8), dir), shot = kit.onHit(S, h, 0);
    let out = shot.hold ? 'held' : 'tore';
    if (shot.fight) { let r = 'fight'; const hand = start.clone(), vel = new THREE.Vector3(); for (let k = 0; k < 3000 && r === 'fight'; k++) r = kit.fight(1 / 30, k / 30, S, hand, vel); out = r === 'land' ? 'held' : r; }
    return { place: shot.place, vis: section(vis), visS: +vis.toFixed(3), preview, out, kg: +h.weight.toFixed(2), big: shot.big, hold: shot.hold, tearAt: shot.tearAt };
  }
  return null;
}

// a. the place scored is where the shaft is drawn going in
let n = 0, bad = 0, edge = 0, miss = 0; const wrong = [];
for (const L of [0.45, 0.6, 0.74]) for (const u of [0, 0.8, 2]) for (let ang = 0; ang <= 180; ang += 15) for (const aimS of [-0.7, -0.4, 0, 0.3, 0.7]) for (const lead of [true, false]) {
  const r = shoot({ L, ang, u, aimS, lead }); if (!r) { miss++; continue; }
  n++; if (r.place === r.vis) continue;
  if (CUTS.some((c) => Math.abs(r.visS - c) < 0.03)) { edge++; continue; }   // right on a boundary between two places
  bad++; if (wrong.length < 4) wrong.push({ L, u, ang, aimS, lead, ...r });
}
ok(`the place scored is where the shaft is drawn going in (${n} throws, ${edge} on a boundary, ${miss} missed)`, n > 1000 && bad === 0 && miss < n * 0.05, JSON.stringify(wrong));

// b. side shots at the middle are not tail shots; end on is head or tail; the aim ring agrees
const side = []; for (let ang = 60; ang <= 120; ang += 10) for (const u of [0, 0.8, 2]) for (const L of [0.45, 0.6, 0.74]) side.push(shoot({ L, ang, u }));
ok('side shots (60 to 120 degrees) at the middle of the body: none is a tail shot', side.every((r) => r && r.place !== 'tail'), JSON.stringify(side.filter((r) => !r || r.place === 'tail').slice(0, 3)));
ok('side on (90 degrees) at the middle: a gill shot, and the aim ring says so', [0, 0.8, 2].every((u) => { const r = shoot({ ang: 90, u }); return r && r.place === 'gill' && r.preview === 'gill'; }));
const rq = shoot({ ang: 135, u: 0 });
ok('a rear quarter shot (135 degrees) at the middle is not a tail shot', rq && rq.place !== 'tail' && rq.preview !== 'tail', JSON.stringify(rq));
const behind = shoot({ ang: 180, u: 0 }), ahead = shoot({ ang: 0, u: 0 }), above = shoot({ ang: 90, u: 0, dy: 3, D: 1.2 });
ok('from straight behind: a tail shot, and the aim ring says so', behind && behind.place === 'tail' && behind.preview === 'tail', JSON.stringify(behind));
ok('from straight ahead: a head shot', ahead && ahead.place === 'head', JSON.stringify(ahead));
ok('from above, into the middle of the back: a spine shot', above && above.place === 'spine', JSON.stringify(above));

// c. with the dice at 0.3 every shot that should hold does
const kg2 = fish(0.53, 0, 0);   // about 2 kg: not small (1.5 kg), not big for the pole spear (5 kg)
const rolls = ['head', 'spine', 'gill', 'body', 'tail'].map((pl) => [pl, kit.rollShot(kg2, pl, 1, { gear: SP.GEAR[0], tip: 'flopper', float: false })]);
ok(`a ${kg2.weight.toFixed(1)} kg snapper with the dice at 0.3: head, spine, gill, body and tail shots all hold`, rolls.every(([, r]) => r.hold && r.tearAt < 0), JSON.stringify(rolls.map(([p, r]) => [p, r.hold])));
const p = kit.rollShot(kg2, 'gill', 1, { gear: SP.GEAR[0], tip: 'flopper', float: false });
ok('the hold chance is a number again (the gill shot\'s text says it holds)', /behind the gill plate\.$/.test(p.text), p.text);
const sideAll = side.filter((r) => r && !r.big), bigGill = shoot({ L: 0.74, ang: 90, u: 0 });
ok(`side shots at the middle, dice at 0.3: every one under 5 kg holds (${sideAll.length})`, sideAll.length > 20 && sideAll.every((r) => r.out === 'held'), JSON.stringify(sideAll.filter((r) => r.out !== 'held').slice(0, 3)));
ok('a big snapper (over 5 kg, the pole spear) shot behind the gills fights and is landed', bigGill && bigGill.big && bigGill.place === 'gill' && bigGill.out === 'held', JSON.stringify(bigGill));
const bigTail = shoot({ L: 0.74, ang: 180, u: 0 });
ok('a big snapper shot in the tail still tears free in the fight (the dice at 0.3 are under its tear chance)', bigTail && bigTail.place === 'tail' && bigTail.tearAt >= 0 && bigTail.out === 'tear', JSON.stringify(bigTail));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
