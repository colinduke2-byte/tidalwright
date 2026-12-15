// Sea caves and hidden lagoons (Phase 8, caves): headroom, width and keel against every shipyard boat, headless in node.
//   node tests/caves/fit.mjs [--table]
// For every cave and every tier in shipyard.js TIERS (by tierOf, never a number):
//   1. the rule (seacaves.js fitOf): the dinghy, and only the dinghy, fits White arch and Shell passage; no boat fits Black seam or
//      Deep sill (the lead's note); every refusal names its reason in a plain sentence. (Phase 12 task 1.6: the reef outrigger, low
//      rigged and drawing 0.3 m, fits the two boat caves as well, by the same rule.)
//   2. the rock you see agrees with the rule for a boat that fits: anywhere her centre line is let go (boatGround null), her hull
//      and oar blades at the water and her mast heeled to CAVES_TUNING.heelDeg either way are clear of the rock, and her keel has
//      water under it; her mast also clears the profile at the top of the tide window plus the swell allowance.
//   3. the mouth: a boat that does not fit is stopped at it (boatGround), and so is the dinghy outside the tide window or in a swell;
//      a swimmer is let into Black seam only in its window and never past Deep sill's mouth.
//   4. the lagoons: the cut into Root basin and Stick lagoon takes the dinghy and the skiff and stops every other boat at its mouth;
//      the basin is water, the rim is land, the cut is water deep enough.
//   5. every sentence shown for a cave or lagoon is the draft's own (docs/drafts/phase8-caves-bays-storms.md).
import { readFileSync } from 'fs';
import { loadField } from '../geo/field.mjs';
const THREE = await import('three');
const { TIERS, tierOf } = await import('../../shipyard.js');
const SC = await import('../../seacaves.js');
const LG = await import('../../lagoons.js');
const { field } = await loadField();
const TABLE = process.argv.includes('--table');
let fails = 0, checks = 0;
const ok = (cond, text) => { checks++; if (!cond) { fails++; console.log('FAIL ' + text); } else if (TABLE) console.log('ok   ' + text); };
const K = SC.CAVES_TUNING, DINGHY = tierOf('dinghy'), SKIFF = tierOf('skiff'), OUTRIG = tierOf('outrigger');
ok(DINGHY >= 0 && SKIFF >= 0, 'the dinghy and the skiff are shipyard tiers');

// a game state and a shipyard stand-in for the runtime's gates (no scene is drawn)
const shown = { tier: 0 };
const state = { g: { day: 1, found: {}, yard: { tier: 0 } }, on() {}, emit() {}, save() {}, hour: () => 12 };
const scene = new THREE.Scene();
const caves = SC.createSeaCaves({ scene, world: field, state, yard: { shown } });
const lagoons = LG.createLagoons({ scene, world: field, state, yard: { shown }, caves });

// 1. the rule, every cave, every tier
const expectFit = { 'white-arch': [DINGHY, OUTRIG].filter((t) => t >= 0).sort((a, b) => a - b), 'shell-passage': [DINGHY, OUTRIG].filter((t) => t >= 0).sort((a, b) => a - b), 'black-seam': [], 'deep-sill': [] };
for (const C of SC.CAVES) {
  const fitted = [];
  for (let t = 0; t < TIERS.length; t++) {
    const f = SC.fitOf(C, t), N = SC.needOf(t);
    if (f.ok) fitted.push(t);
    else ok(typeof f.text === 'string' && f.text.length > 10 && /\.$/.test(f.text) && !/undefined|NaN/.test(f.text), `${C.name}, ${TIERS[t].id}: the refusal is a plain sentence ("${f.text}")`);
    if (TABLE) {
      const heel = K.heelDeg * Math.PI / 180;
      console.log(`     ${C.name.padEnd(14)} ${TIERS[t].id.padEnd(10)} room ${N.room.toFixed(1)} of ${(2 * C.W).toFixed(1)} m, mast ${(N.mastH * Math.cos(heel) + K.head).toFixed(2)} under ${(SC.clearAt(C, N.mastH * Math.sin(heel)) - C.tide[1]).toFixed(2)} m, keel ${N.ground} over ${C.sill ? (C.tide[0] - C.sill.top).toFixed(2) : '-'} m -> ${f.ok ? 'fits' : f.why}`);
    }
  }
  ok(JSON.stringify(fitted) === JSON.stringify(expectFit[C.id]), `${C.name}: the boats that fit are ${fitted.map((t) => TIERS[t].id).join(', ') || 'none'} (expected ${expectFit[C.id].map((t) => TIERS[t].id).join(', ') || 'none'})`);
}

// 2. the rock agrees with the rule for every boat that fits
const W = { x: 0, z: 0 };
for (const C of SC.CAVES) for (let t = 0; t < TIERS.length; t++) {
  if (!SC.fitOf(C, t).ok) continue;
  shown.tier = t; caves.force(0.5 * (C.tide[0] + C.tide[1]), 0);
  const N = SC.needOf(t), heel = K.heelDeg * Math.PI / 180, sEnd = C.through ? C.len + 2 : C.chamber.at;
  let lane = 0, worst = { hull: 9, mast: 9, keel: 9, head: 9 };
  for (let s = 1; s <= sEnd; s += 0.5) {
    for (let u = -C.W; u <= C.W; u += 0.1) {
      SC.worldOf(C, s, u, W);
      if (caves.boatGround(W.x, W.z) != null) continue;   // she is not let here
      lane++;
      // hull and oar blades at the water, both sides
      for (const side of [-1, 1]) {
        const ub = u + side * N.room / 2, p = SC.worldOf(C, s, ub, { x: 0, z: 0 });
        worst.hull = Math.min(worst.hull, SC.rockSdf(C, p.x, 0.3, p.z));
        // the mast heeled either way, its top and its middle
        for (const k of [0.5, 1]) { const um = u + side * N.mastH * k * Math.sin(heel), y = N.mastH * k * Math.cos(heel) + (k === 1 ? K.head : 0), q = SC.worldOf(C, s, um, { x: 0, z: 0 }); worst.mast = Math.min(worst.mast, SC.rockSdf(C, q.x, y, q.z)); }
      }
      worst.keel = Math.min(worst.keel, -field.groundAt(W.x, W.z) - N.ground);
      // the profile holds in the passage (s up to len); past it the chamber or the lagoon is open, and the rock checks above cover it
      if (s <= C.len) worst.head = Math.min(worst.head, SC.clearAt(C, Math.abs(u) + N.mastH * Math.sin(heel)) - C.tide[1] - (N.mastH * Math.cos(heel) + K.head));
    }
  }
  ok(lane > 20, `${C.name}, ${TIERS[t].id}: there is a lane to row in (${lane} places)`);
  { // and the centre line is open all the way in (no waist where the passage meets the chamber)
    let shut = null; for (let s = 1; s <= sEnd && shut == null; s += 0.25) { SC.worldOf(C, s, 0, W); if (caves.boatGround(W.x, W.z) != null) shut = s; }
    ok(shut == null, `${C.name}, ${TIERS[t].id}: the centre line is open from the mouth to ${sEnd.toFixed(0)} m in${shut != null ? ` (shut at ${shut.toFixed(1)} m)` : ''}`);
  }
  ok(worst.hull > 0, `${C.name}, ${TIERS[t].id}: hull and oars clear of the rock in the whole lane (closest ${worst.hull.toFixed(2)} m)`);
  ok(worst.mast > 0, `${C.name}, ${TIERS[t].id}: mast heeled ${K.heelDeg} degrees clear of the rock in the whole lane (closest ${worst.mast.toFixed(2)} m)`);
  ok(worst.keel > K.keel, `${C.name}, ${TIERS[t].id}: water under her keel in the whole lane (least ${worst.keel.toFixed(2)} m)`);
  ok(worst.head >= -1e-9, `${C.name}, ${TIERS[t].id}: the mast is under the profile at the top of the tide window across the whole lane (least ${worst.head.toFixed(2)} m)`);
}

// 3. the mouth
const mouth = (C, s = 1) => SC.worldOf(C, s, 0, { x: 0, z: 0 });
for (const C of SC.CAVES) {
  const m = mouth(C), mid = 0.5 * (C.tide[0] + C.tide[1]);
  ok(SC.rockSdf(C, m.x, 0.3, m.z) > K.boatPad, `${C.name}: the mouth is open water at the waterline`);
  ok(field.groundAt(m.x, m.z) < -0.9, `${C.name}: the mouth has water under it (${field.groundAt(m.x, m.z).toFixed(2)} m)`);
  for (let t = 0; t < TIERS.length; t++) {
    shown.tier = t; caves.force(mid, 0);
    const g = caves.boatGround(m.x, m.z), fit = SC.fitOf(C, t).ok;
    ok(fit ? g == null : g != null, `${C.name}, ${TIERS[t].id}: ${fit ? 'let in' : 'stopped'} at the mouth in the tide window`);
  }
  if (C.by === 'boat') {
    shown.tier = DINGHY;
    for (const [tide, swell, why] of [[C.tide[0] - 0.3, 0, 'below the window'], [C.tide[1] + 0.3, 0, 'above the window'], [mid, C.swell + 0.3, 'in a swell']]) {
      caves.force(tide, swell); ok(caves.boatGround(m.x, m.z) != null, `${C.name}: the dinghy is stopped at the mouth ${why}`);
      const g = SC.gateOf(C, DINGHY, tide, swell); ok(!g.open && /\.$/.test(g.text), `${C.name}: the dinghy is told why (${g.text})`);
    }
  }
  // a swimmer
  const p = SC.worldOf(C, (C.plug ?? 1) + 0.8, 0, { x: 0, z: 0 }), sw = { x: p.x, y: 0, z: p.z };
  caves.force(mid, 0); caves.collide(sw, 0.4);
  const moved = Math.hypot(sw.x - p.x, sw.z - p.z) > 0.3;
  if (C.plug != null) ok(moved, `${C.name}: a swimmer is kept at the mouth, never under the rock`);
  else if (C.by === 'swim') {
    ok(!moved, `${C.name}: a swimmer goes in near low water on a calm day`);
    const q = { x: p.x, y: 0, z: p.z }; caves.force(C.tide[1] + 0.5, 0); caves.collide(q, 0.4);
    ok(Math.hypot(q.x - p.x, q.z - p.z) > 0.3, `${C.name}: the sea shuts the mouth to a swimmer at high water`);
  }
}
caves.force(null, null);

// 4. the lagoons
const expectCut = [DINGHY, SKIFF].sort();
for (const L of LG.LAGOONS) {
  const c = field.groundAt(L.x, L.z);
  ok(c < -1, `${L.name}: the middle of the basin is water (${c.toFixed(2)} m)`);
  const out = L.R + L.rim * 0.45; let land = 0, n = 0;
  for (let a = 0; a < Math.PI * 2; a += 0.1) {
    const da = Math.abs(((a - L.cut.a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
    if (da < 0.35) continue;
    n++; if (field.groundAt(L.x + Math.sin(a) * out, L.z + Math.cos(a) * out) > 0.2) land++;
  }
  ok(land >= n - (L.via ? 4 : 0), `${L.name}: the rim is land all the way round but for the way in (${land} of ${n})`);
  if (L.via) continue;
  for (let r = L.R + 1; r < L.R + L.rim + L.cut.len - 4; r += 2) {
    const x = L.x + Math.sin(L.cut.a) * r, z = L.z + Math.cos(L.cut.a) * r, h = field.groundAt(x, z);
    if (h > L.cut.depth + 0.2) { ok(false, `${L.name}: the cut is ${h.toFixed(2)} m deep ${r.toFixed(0)} m out`); break; }
  }
  const fitted = [];
  for (let t = 0; t < TIERS.length; t++) {
    const f = LG.cutFit(L, t); if (f.ok) fitted.push(t); else ok(/\.$/.test(f.text) && !/undefined|NaN/.test(f.text), `${L.name}, ${TIERS[t].id}: the refusal is a plain sentence`);
    shown.tier = t;
    const r = L.R + L.rim + 4, g = lagoons.boatGround(L.x + Math.sin(L.cut.a) * r, L.z + Math.cos(L.cut.a) * r);
    ok(f.ok ? g == null : g != null, `${L.name}, ${TIERS[t].id}: ${f.ok ? 'let into' : 'stopped at'} the cut`);
  }
  ok(JSON.stringify(fitted.sort()) === JSON.stringify(expectCut), `${L.name}: the cut takes ${fitted.map((t) => TIERS[t].id).join(', ')}`);
}
{ const P = LG.LAGOON_BY['pale-basin'], S = SC.CAVE_BY['shell-passage'], e = SC.worldOf(S, S.len + 1, 0, { x: 0, z: 0 });
  ok(field.groundAt(e.x, e.z) < -1, `Pale basin: Shell passage opens into it with water (${field.groundAt(e.x, e.z).toFixed(2)} m)`);
  ok(Math.hypot(e.x - P.x, e.z - P.z) < P.R + 1, 'Pale basin: Shell passage ends at its rim'); }

// 5. the writing is the draft's
// (the draft writes 'Entry: a dinghy fits ...'; the game starts the sentence with a capital, so the first letter is compared either way)
const draftText = readFileSync(new URL('../../docs/drafts/phase8-caves-bays-storms.md', import.meta.url), 'utf8').replace(/\s+/g, ' ');
const draft = { includes: (s) => draftText.includes(s) || draftText.includes(s.charAt(0).toLowerCase() + s.slice(1)) };
for (const C of SC.CAVES) for (const k of ['entry', 'inside', 'animals', 'danger']) ok(draft.includes(C[k]), `${C.name}: the ${k} text is the draft's`);
for (const C of SC.CAVES) ok(draft.includes(C.find.text), `${C.name}: the find is the draft's`);
for (const L of LG.LAGOONS) { ok(draft.includes(L.text), `${L.name}: the text is the draft's`); ok(draft.includes(L.species.replace(/\.$/, '')), `${L.name}: the species line is the draft's`); }

console.log(`${fails ? 'FAIL' : 'PASS'} caves fit: ${checks} checks, ${fails} failed, ${TIERS.length} boats, ${SC.CAVES.length} caves, ${LG.LAGOONS.length} lagoons`);
if (fails) process.exitCode = 1;
