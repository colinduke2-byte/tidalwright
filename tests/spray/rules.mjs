// Spray spawn rules (spray-rules.js) and the pooled emitter (spray.js), headless in node:
//   node --import ./tests/zone/on-index.mjs tests/spray/rules.mjs
// Checks: nothing at rest; more with speed, sea state and size (all 12 boats, found with tierOf); slam sheets; rain rings only in
// real rain and open sky; the pools never overflow, the emitter allocates nothing per frame, and the rings stay near the camera.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const R = await import('../../spray-rules.js');
const { createSprayFx } = await import('../../spray.js');
const { TIERS, tierOf } = await import('../../shipyard.js');
const { SHARED } = await import('../../shared.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL', m); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// size: every boat, by id, never by number
const ids = TIERS.map((t) => t.id);
ok(ids.length >= 12, `12 boats (found ${ids.length})`);
const K = (id) => R.sizeK(TIERS[tierOf(id)].lengthM);
for (const id of ids) { const k = K(id); ok(k >= R.SPRAY.size.min && k <= R.SPRAY.size.max, `${id} size ${k} in range`); }
ok(near(K('sloop'), 1), 'the sloop (7 m) is size 1');
ok(K('dinghy') < K('sloop') && K('sloop') < K('cutter') && K('cutter') < K('schooner') && K('schooner') < K('classic'), 'size grows dinghy < sloop < cutter < schooner < classic');

// bow: nothing at rest, grows with speed, sea and size, capped
ok(R.bowRate(0, 0, 0, 7) === 0 && R.bowRate(R.floorOf('bow', 7), 0, 0, 7) === 0, 'no bow spray at rest or at the speed floor');
for (const id of ids) { const L = TIERS[tierOf(id)].lengthM, f = R.floorOf('bow', L); ok(R.bowRate(f * 0.99, 0, 0, L) === 0 && R.bowRate(f + 1, 0, 0, L) > 0, `${id}: bow spray starts at her own floor (${f.toFixed(1)} m/s)`); ok(R.floorOf('wake', L) > f, `${id}: the wake starts above the bow`); }
ok(R.floorOf('bow', 3.5) < R.floorOf('bow', 7) && R.floorOf('bow', 7) < R.floorOf('bow', 14.6), 'a small boat starts throwing at a lower speed than a big one');
ok(R.bowRate(-6, 0, 0, 7) === R.bowRate(6, 0, 0, 7), 'backing down throws the same (speed is signed)');
let prev = 0; for (const v of [3, 4, 5, 6, 8, 10]) { const r = R.bowRate(v, 0, 0, 7); ok(r > prev, `bow spray rises with speed at ${v} m/s`); prev = r; }
ok(R.bowRate(5, 0, 1.5, 7) > R.bowRate(5, 0, 0, 7) * 1.5, 'a rough sea throws more');
ok(R.bowRate(0.5, 0.9, 1, 7) > 0, 'a slow boat slamming into a wave still throws water');
ok(R.bowRate(0.5, 0.2, 1, 7) === 0, 'a slight pitch throws none');
ok(R.bowRate(40, 1.5, 2.5, 30) <= R.SPRAY.bow.max, 'bow rate is capped');
for (const v of [6, 8]) { let p = 0; for (const id of ['dinghy', 'sloop', 'cutter', 'schooner', 'classic']) { const r = R.bowRate(v, 0, 0.5, TIERS[tierOf(id)].lengthM); ok(r >= p, `bow rate at ${v} m/s does not fall with size (${id})`); p = r; } }
ok(R.bowRate(7, 0, 0, 14.6) > 1.5 * R.bowRate(7, 0, 0, 7), 'a three-master throws over half as much again as a sloop at the same speed');
ok(R.throwUp(6, 14.6) > R.throwUp(6, 7) && R.throwOut(6, 14.6) > R.throwOut(6, 3.5), 'bigger boats throw it higher and wider');

// wake: only fast
ok(R.wakeRate(R.floorOf('wake', 7), 0, 7) === 0 && R.wakeRate(0, 0, 7) === 0, 'no wake spray at or below the floor');
ok(R.wakeRate(6, 0, 7) > 0 && R.wakeRate(8, 0, 7) > R.wakeRate(6, 0, 7), 'wake spray rises with speed');
ok(R.wakeRate(7, 0, 12) > R.wakeRate(7, 0, 4), 'a bigger boat lifts more');

// sheet
ok(R.sheetCount(0.5, 1, 7) === 0 && R.sheetCount(0, 0, 7) === 0 && R.sheetCount(NaN, 0, 7) === 0, 'no sheet under the slam threshold');
ok(R.sheetCount(1, 1, 7) > R.sheetCount(0.7, 1, 7) && R.sheetCount(1, 1, 14) > R.sheetCount(1, 1, 7), 'a harder slam and a bigger boat throw a bigger sheet');
ok(R.sheetCount(9, 9, 99) <= R.SPRAY.sheet.max, 'sheet is capped');

// rain
ok(R.rainRate(0) === 0 && R.rainRate(R.SPRAY.rain.min) === 0 && R.rainRate(0.05) === 0, 'no rings in no rain or a sprinkle below the floor');
ok(R.rainRate(0.3) > 0 && R.rainRate(1) > R.rainRate(0.6) && R.rainRate(0.6) > R.rainRate(0.3), 'rings rise with the rain');
ok(R.rainRate(1) <= R.SPRAY.rain.perSec + 1e-9, 'rain rate stays in its table');
ok(R.rainAngle(0.1, 0.5, 1.0) === 1.0 && Math.abs(R.rainAngle(0.1, 1, 1.0) - 1.0) <= R.SPRAY.rain.viewArc / 2 + 1e-9 && R.rainAngle(0.9, 0.25, 1.0) === 0.25 * Math.PI * 2, 'light rain: most rings fall within the camera\'s view arc, the rest all round (Phase 8: the rain-rings-light frame had no rings in it)');
ok(R.rainRadius(0) >= 5 && R.rainRadius(1) <= 20 && R.rainRadius(1) > R.rainRadius(0), 'the rain disc is small and grows a little with the rain');
ok(R.rainOpen(0, 0, 2) && !R.rainOpen(1, 0, 2) && !R.rainOpen(0, 1, 2) && !R.rainOpen(0, 0, -1), 'no rings under water, in a cabin, or from a camera below the surface');
ok(R.roughOf(1) === 0 && R.roughOf(2) === 1 && R.roughOf(9) === 2.5 && R.roughOf(NaN) === 0, 'sea state to rough');

// the emitter, headless
const look = { spray: new THREE.Color('#fff'), wetK: { value: 0 }, bio: { value: 0 } };
const sea = { heightAt: (x, z, t) => 0.3 * Math.sin(x * 0.3 + t), profHalf: () => 0.9, wave: () => 1.6 };
const scene = new THREE.Scene(), fx = createSprayFx(scene, sea, look);
ok(scene.children.length === 2 && fx.drops.name === 'tw-spray-fx' && fx.rings.name === 'tw-rainrings-fx', 'two meshes, two draw calls');
const e = new THREE.Matrix4().makeRotationY(0.4).setPosition(100, 0, 50).elements;   // a boat at (100, 50), heading 0.4
const P = { z0: -3, z1: 5 }, h = { speed: 7, slam: 0.9 };
const focus = new THREE.Vector3(100, 0, 50);
let t = 0, peak = 0, peakR = 0; const dt = 1 / 30;
SHARED.diveMix.value = 0; SHARED.indoors.value = 0; SHARED.uw.value.x = 0;
fx.update(0, focus, 0);
const heap0 = process.memoryUsage().heapUsed;
for (let n = 0; n < 3000; n++) {   // 100 s under way in a heavy shower
  t += dt; fx.hull(h, P, e, t); fx.update(t, focus, n < 1500 ? 0 : 1);
  const s = fx.stats(); peak = Math.max(peak, s.drops); peakR = Math.max(peakR, s.rings);
  ok(s.drops <= s.dropCap && s.rings <= s.ringCap, 'pool within its cap');
  if (n === 1499) ok(fx.stats().drops > 0 && fx.drops.visible, 'a fast boat has drops in the air');
}
ok(peak > 20, `drops were thrown (peak ${peak})`); ok(peakR > 5, `rings were made (peak ${peakR})`);
const grew = (process.memoryUsage().heapUsed - heap0) / 1e6;
ok(grew < 12, `no per-frame garbage to speak of (heap grew ${grew.toFixed(1)} MB over 3000 frames)`);
// rings near the camera only
{ const A = fx.rings.geometry.attributes.aA.array, n = fx.rings.geometry.instanceCount; let far = 0;
  for (let i = 0; i < n; i++) if (Math.hypot(A[i * 4] - 100, A[i * 4 + 2] - 50) > R.SPRAY.rain.radiusHi + 3) far++;
  ok(far <= Math.ceil(n * 0.3), `rain rings stay near the camera (${far} of ${n} far; the rest are landings by the boat)`); }
// still water, no rain: all quiet after a few seconds
for (let n = 0; n < 150; n++) { t += dt; h.speed = 0; h.slam = 0; fx.hull(h, P, e, t); fx.update(t, focus, 0); }
ok(fx.stats().drops === 0 && fx.stats().rings === 0 && !fx.drops.visible && !fx.rings.visible, 'at rest in dry weather nothing is drawn');
// under water: nothing drawn, nothing falls
SHARED.diveMix.value = 1; h.speed = 7; for (let n = 0; n < 30; n++) { t += dt; fx.hull(h, P, e, t); fx.update(t, focus, 1); }
ok(!fx.drops.visible && !fx.rings.visible, 'nothing drawn while diving'); SHARED.diveMix.value = 0;
// determinism: the same run twice gives the same pool
const run = () => { const f = createSprayFx(new THREE.Scene(), sea, look), hh = { speed: 6, slam: 0.7 }; let tt = 0; f.update(0, focus, 0.5); for (let n = 0; n < 300; n++) { tt += dt; f.hull(hh, P, e, tt); f.update(tt, focus, 0.5); } return Array.from(f.drops.geometry.attributes.aA.array.slice(0, 16)).join(); };
ok(run() === run(), 'the emitter is deterministic');
console.log(fails ? `${fails} FAILED` : 'spray rules: all passed', `(peak drops ${peak}/${fx.stats().dropCap}, rings ${peakR}/${fx.stats().ringCap})`);
process.exitCode = fails ? 1 : 0;
