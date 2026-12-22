// People, second pass (phase 8): faces that differ, no player's kit on the townsfolk, the rod clear of the hat's brim in a cast, hair inside
// the caps, the stall keepers' acts and the pets' skins. node --import ./tests/zone/on-index.mjs tests/charlook/people2-node.mjs
import * as THREE from 'three';
import fs from 'fs';
const CH = await import('../../character.js'), FA = await import('../../folk-acts.js'), IS = await import('../../island-stalls.js'), PM = await import('../../pet-model.js'), RS = await import('../../rescues.js');
let bad = 0; const ok = (c, n, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c || x === undefined ? '' : '  ' + JSON.stringify(x))); if (!c) bad++; };
const V = () => new THREE.Vector3();

// faces: the shape, nose and the rest together are nobody else's among the people met in one place
for (const reg of ['coral', 'north']) {
  const { PEOPLE } = await import(`../../regions/${reg}/people.js`), seen = new Map(), twins = [];
  for (const p of PEOPLE) { const f = CH.buildCharacter({ ...p.look, age: p.age, kit: false }).outfit.face, k = [f.shape, f.nose, f.mw, f.set].join(); if (seen.has(k)) twins.push([seen.get(k), p.id]); seen.set(k, p.id); }
  ok(!twins.length, `${reg}: no two faces the same`, twins);
}
{ const seen = new Set(); for (const id of Object.keys(RS.LOOKS)) { const f = FA.lookOf(id, RS.LOOKS[id]).face; seen.add(f.shape + f.nose + (f.eyes ?? '') + (f.beard ?? '')); } ok(seen.size >= 8, 'the rescued crew: at least eight different faces', seen.size); }
{ const a = CH.buildCharacter({ palette: 'coral' }).outfit.face; ok(a.shape === 'oval' && a.mw === undefined, 'a player: the face the maker shows', a); }

// the player's creel, strap, knife and line are not on the townsfolk (they were: the animator put the creel's size back every frame)
{ const n = (o) => CH.buildCharacter(o).stats.triangles; ok(n({ palette: 'coral' }) - n({ palette: 'coral', kit: false, face: { shape: 'oval', nose: 'straight' } }) > 300, 'kit: false leaves the fishing kit out of the mesh');
  ok(FA.lookOf('morwenna', {}).kit === false && FA.lookOf('hedra', {}).kit === false, 'townsfolk and crew are asked for without it'); }

// the rod passes beside the straw hat all through a cast
{ const rig = CH.buildCharacter({}), an = CH.createAnimator(rig), d = V(), B = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0, tool: 'rod' }, R = 0.372 * 0.83 * 1.14; let t = 0, mn = 9;
  const go = (S, n) => { for (let i = 0; i < n; i++) { an.update(1 / 60, t += 1 / 60, { ...B, ...S(i / n) }); rig.root.updateMatrixWorld(true); d.set(0, Math.sin(an.st.rodPitch), Math.cos(an.st.rodPitch)); const h = rig.hand.getWorldPosition(V()), inv = rig.parts.hatPivot.matrixWorld.clone().invert();
    for (let u = -0.35; u <= 2.6; u += 0.02) { const p = h.clone().addScaledVector(d, u).applyMatrix4(inv); mn = Math.min(mn, Math.hypot(Math.max(0, Math.hypot(p.x, p.z) - R), p.y)); } } };
  go(() => ({ rod: 0 }), 40); go((u) => ({ rod: 1, rodPower: u }), 50); go(() => ({ rod: 1, rodPower: 1 }), 40); go(() => ({ rod: 2 }), 25); go(() => ({ rod: 3 }), 30);
  ok(mn > 0.05, 'a cast: the rod keeps clear of the brim', mn); }

// the brim moves in a wind, and only with a straw hat; the loose tail of an untucked shirt lifts at a run
{ const go = (o, S, wind) => { const rig = CH.buildCharacter(o), an = CH.createAnimator(rig); CH.AIR.x = CH.AIR.ax = 0; CH.AIR.z = CH.AIR.az = wind; let lo = 9, hi = -9; for (let i = 0; i < 180; i++) { an.update(1 / 60, i / 60, { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0, ...S }); lo = Math.min(lo, rig.parts.brimF.rotation.x); hi = Math.max(hi, rig.parts.brimF.rotation.x); } CH.AIR.x = CH.AIR.ax = CH.AIR.z = CH.AIR.az = 0; return [lo, hi]; };
  const a = go({}, { speed: 6 }, 0), b = go({ hat: 'cap' }, { speed: 6 }, 0); ok(a[1] - a[0] > 0.02, 'the brim gives with the run', a); ok(b[0] === 0 && b[1] === 0, 'a cap has no brim to move', b); }

// keepers: they wave when you come, stay with you at the counter, and have work of their own
{ const ids = Object.keys(IS.KEEPER_WORK), miss = ids.flatMap((id) => IS.KEEPER_WORK[id].filter((a) => !FA.ACTS[a])); ok(!miss.length, 'every keeper act exists', miss);
  ok(ids.every((id) => IS.keeperAct(id, 3, 6, 0.5) === 'wave'), 'a hand up as you come'); ok(ids.every((id) => { for (let t = 0; t < 60; t += 0.5) if (![null, 'lean'].includes(IS.keeperAct(id, t, 2, 5))) return false; return true; }), 'with a customer: no work');
  ok(ids.every((id) => { const s = new Set(); for (let t = 0; t < 60; t++) s.add(IS.keeperAct(id, t, 40, -1)); return s.size >= 4; }), 'alone: each act in turn, and a plain stand between'); }

// every trader captain has an outfit of their own
{ const src = fs.readFileSync(new URL('../../traders.js', import.meta.url), 'utf8'), W = [...src.matchAll(/captain: '[^']+', who: (\{.*?\}), look:/g)].map((m) => m[1]); ok(W.length === 8 && new Set(W.map((w) => w.replace(/, vary: .*/, ''))).size === 8, 'eight captains, eight looks', W.length); }

// pets: weights that add up, bones that exist, no broken numbers, in every pose
for (const [ty, max] of [['cat', 3600], ['parrot', 2500]]) for (let c = 0; c < PM.COAT_NAMES[ty].length; c++) { const r = PM.buildPet(ty, c), g = r.mesh.geometry, w = g.attributes.skinWeight, s = g.attributes.skinIndex, nb = r.mesh.skeleton.bones.length; let e = 0;
  for (let i = 0; i < w.count; i++) if (Math.abs(w.getX(i) + w.getY(i) - 1) > 1e-6 || s.getX(i) >= nb || s.getY(i) >= nb) e++;
  for (const k of ['position', 'normal', 'color']) for (const x of g.attributes[k].array) if (!Number.isFinite(x)) e++; ok(!e && r.tris <= max, `${ty} ${PM.COAT_NAMES[ty][c]}: a sound skin, ${r.tris} triangles`, e); }

// a closed fist stays in one piece (the finger bones sat 2.5 cm under the knuckles: loose fingertips), and closes round the grip point
{ const r = CH.buildCharacter({}); r.setGrip('L', 1); r.setGrip('R', 1); r.root.updateMatrixWorld(true); const g = r.mesh.geometry.attributes.skinIndex, of = (b) => { const id = r.bones.indexOf(b), l = []; for (let i = 0; i < g.count; i++) if (g.getX(i) === id) l.push(r.mesh.getVertexPosition(i, V()).applyMatrix4(r.mesh.matrixWorld)); return l; };
  let worst = 0; for (const H of [r.L, r.R]) for (const [p, q] of [['hand', 'f1'], ['f1', 'f2'], ['hand', 'i1'], ['i1', 'i2']]) { const A = of(H[p]), B = of(H[q]); let d = 9; for (const x of A) for (const y of B) d = Math.min(d, x.distanceTo(y)); worst = Math.max(worst, d); }
  ok(worst < 0.015, 'a closed fist: every finger joint shut', worst);
  for (const [H, h] of [[r.L, r.handL], [r.R, r.hand]]) { const c = h.getWorldPosition(V()), near = Math.min(...['f1', 'f2', 'i1', 'i2'].flatMap((k) => of(H[k])).map((p) => Math.hypot(p.x - c.x, p.y - c.y))); ok(near > 0.004, 'and the shaft lies in the hollow of it, not through a finger', near); } }

// a rescued hand at the sails holds a sheet: through both fists, on the planks at both ends, put away when they leave the station
{ const CS = await import('../../crew-stations.js'), rig = CH.buildCharacter({}), pr = { rig, anim: CH.createAnimator(rig), S: { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 } }; let d, off = 0, gone = 0;
  const m = new THREE.Matrix4(), end = (i, y) => { d.line.getMatrixAt(i, m); return V().set(0, y, 0).applyMatrix4(m).applyMatrix4(rig.root.matrixWorld); };
  for (let i = 0; i < 3600; i++) { d = CS.driveCrewman(pr, 1 / 60, i / 60, 'sails', {}); if (i > 90 && i % 7) continue; if (i < 90) continue; rig.root.updateMatrixWorld(true); gone = Math.max(gone, rig.handL.getWorldPosition(V()).distanceTo(d.tL), rig.hand.getWorldPosition(V()).distanceTo(d.tR)); off = Math.max(off, end(0, 1).distanceTo(rig.handL.getWorldPosition(V())), end(1, 1).distanceTo(rig.hand.getWorldPosition(V())), end(2, 0).distanceTo(rig.hand.getWorldPosition(V()))); }
  ok(gone < 0.15, 'both fists stay at the sheet for a minute, whatever else they do', gone);
  ok(d.line?.visible && off < 0.003 && end(0, 0).y < 0.06 && end(2, 1).y < 0.06, 'the sheet runs through both fists and to the deck', off);
  for (let i = 0; i < 60; i++) CS.driveCrewman(pr, 1 / 60, 60 + i / 60, 'look', {}); ok(!d.line.visible, 'and is put away at another station'); }
console.log(bad ? 'FAILED ' + bad : 'ALL PASS'); process.exit(bad ? 1 : 0);
