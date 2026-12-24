// Seals and sea lions in the water (sealswim.js): they go where they point, turn and roll smoothly, breathe, never touch the seabed, look at a still
// diver and turn from one who comes at them fast, and the same seed gives the same life.
//   node --import ./tests/zone/on-index.mjs tests/animals/sealswim-node.mjs
import { newSwimmer, swimStep, SEALFX } from '../../sealswim.js';
let bad = 0; const ok = (n, c, d = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? ` (${d})` : ''}`); if (!c) bad++; };
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const chase0 = { x: 0, y: -4, z: 0 };
const floor = (x, z) => -9 + 1.5 * Math.sin(x * 0.2) * Math.cos(z * 0.17);
function live(seed, eared, secs, fps, who) {
  const L = eared ? 2 : 1.7, b = newSwimmer(seed, L, 1.4, eared ? 6 : 4.6, eared), E = { hx: 0, hz: 0, hy: -4, R: 8, floor, who: null, goal: null, fear: null }, acts = {}, m = { yr: 0, pr: 0, rr: 0, side: 0, step: 0, low: 9, high: -9, far: 0, blows: 0, gap: 0, look: 0, lookN: 0, acts, trace: 0 };
  let last = 0; const dt = 1 / fps;
  for (let k = 0; k < secs * fps; k++) {
    const t = k * dt, p = { ...b }; E.who = who ? who(t, b) : null; swimStep(b, dt, E); acts[b.act] = (acts[b.act] || 0) + dt;
    if (![b.x, b.y, b.z, b.yaw, b.pitch, b.roll, b.head, b.nod, b.ph, b.fa].every(Number.isFinite)) return { nan: b.act };
    m.yr = Math.max(m.yr, Math.abs(wrap(b.yaw - p.yaw)) / dt); m.pr = Math.max(m.pr, Math.abs(wrap(b.pitch - p.pitch)) / dt); m.rr = Math.max(m.rr, Math.abs(wrap(b.roll - p.roll)) / dt);
    const vx = (b.x - p.x) / dt, vz = (b.z - p.z) / dt; m.step = Math.max(m.step, Math.hypot(vx, vz, (b.y - p.y) / dt)); if (b.act !== 'bottle' && b.act !== 'breath') m.side = Math.max(m.side, Math.abs(vx * Math.cos(b.yaw) - vz * Math.sin(b.yaw)));
    m.low = Math.min(m.low, b.y - floor(b.x, b.z)); m.high = Math.max(m.high, b.y); m.far = Math.max(m.far, Math.hypot(b.x, b.z)); if (b.blow) { m.blows++; m.gap = Math.max(m.gap, t - last); last = t; }
    if (E.who && (b.act === 'circle' || b.act === 'bottle')) { m.look += Math.abs(b.head) + Math.abs(b.nod); m.lookN++; }
  }
  m.end = [b.x, b.y, b.z, b.yaw]; return m;
}
for (const eared of [false, true]) {
  const nm = eared ? 'sea lion' : 'seal'; let all = {}, w = null;
  for (let s = 1; s <= 12; s++) { const m = live(s * 37, eared, 240, 60); if (m.nan) { ok(`${nm}: no broken numbers`, false, m.nan); break; } for (const k in m.acts) all[k] = (all[k] || 0) + m.acts[k]; w ??= m; for (const k of ['yr', 'pr', 'rr', 'side', 'step', 'high', 'far', 'gap']) w[k] = Math.max(w[k], m[k]); w.low = Math.min(w.low, m.low); w.blows = Math.min(w.blows, m.blows); }
  ok(`${nm}: turns, pitches and rolls smoothly`, w.yr < 5.5 && w.pr < 2.7 && w.rr < 4.8, `yaw ${w.yr.toFixed(1)}, pitch ${w.pr.toFixed(1)}, roll ${w.rr.toFixed(1)} rad/s`);
  ok(`${nm}: goes where it points`, w.side < 0.2 && w.step < 7, `sideways ${w.side.toFixed(2)}, fastest ${w.step.toFixed(1)} m/s`);
  ok(`${nm}: off the seabed, never out of the water, near its home`, w.low > 0.3 && w.high < 0 && w.far < 22, `${w.low.toFixed(2)} m over the bottom, highest ${w.high.toFixed(2)}, ${w.far.toFixed(1)} m from home`);
  ok(`${nm}: comes up to breathe`, w.blows >= 6 && w.gap < 80, `${w.blows} breaths in 4 minutes at least, longest wait ${w.gap.toFixed(0)} s`);
  ok(`${nm}: swims, rolls over and more`, all.swim > 60 && all.back > 20 && (eared ? all.loop > 10 : all.bottle > 20), Object.entries(all).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
  const still = live(5, eared, 120, 60, () => ({ x: 1, y: -4, z: 1 })); ok(`${nm}: circles and watches a diver who keeps still`, still.acts.circle > 25 && still.acts.bottle > 4 && still.look / still.lookN > 0.4, `circle ${still.acts.circle?.toFixed(0)} s, upright ${still.acts.bottle?.toFixed(0)} s, bolts ${(still.acts.bolt ?? 0).toFixed(0)} s`);
  let bub = 0; SEALFX.bubbles = (n) => { bub += n; }; let near = 9, t0 = 0; const chase = live(9, eared, 20, 60, (t, b) => { if (t < 6) { chase0.x = b.x - 6 * Math.sin(b.yaw + 2.2); chase0.z = b.z - 6 * Math.cos(b.yaw + 2.2); chase0.y = b.y; } else if (t < 9) { const d = Math.hypot(b.x - chase0.x, b.z - chase0.z); near = Math.min(near, d); chase0.x += (b.x - chase0.x) / d * 2.8 / 60; chase0.z += (b.z - chase0.z) / d * 2.8 / 60; } return { ...chase0 }; });
  ok(`${nm}: turns away from someone who comes at it fast, in bubbles`, chase.acts.bolt > 0.8 && near > 1 && bub > 5, `bolt ${chase.acts.bolt?.toFixed(1)} s, nearest ${near.toFixed(1)} m, ${bub} bubbles`); SEALFX.bubbles = null;
  const a = live(77, eared, 60, 60), b = live(77, eared, 60, 60), c = live(77, eared, 60, 30); ok(`${nm}: the same seed, the same life`, a.end.every((v, i) => v === b.end[i]) && Number.isFinite(c.end[0]));
}
// a goal given only while it swims, and then taken away (a sea lion coming to a diver in the kelp, 24 m off): this threw on every frame until the visit was over
{
  const b = newSwimmer(5, 2.2, 1.7, 5.5, true), G = { x: 0, y: -4, z: 0, v: 3 }, E = { hx: 0, hz: 0, hy: -4, R: 6, floor: () => -18, who: { x: 0, y: -4, z: 0 }, goal: null, fear: null };
  Object.assign(b, { x: 23, y: -4, z: 9, act: 'swim', at: 0, air: 40 }); let err = '';
  try { for (let i = 0; i < 900; i++) { E.goal = Math.hypot(b.x, b.z) > 11 && b.act === 'swim' ? G : null; swimStep(b, 1 / 60, E); } } catch (e) { err = e.message; }
  ok('a goal that ends in the middle of the way does not stop it', !err && Number.isFinite(b.x + b.y + b.z), err || b.act);
}
process.exit(bad ? 1 : 0);
