// Phase 14 (I-06, I-11): what world.js does with the islands' far versions (farmarks.js). Node only, about 15 s.
//   node --import ./tests/zone/on-index.mjs tests/isle/farmarks-node.mjs
// 1. Driftwood Key: its real props are drawn out to 3 km; past that its palms stand in their places in one cheap mesh, as tall as
//    the real ones, and never with the real ones, nor in another region.
// 2. The change from a far island to the near one, on Palm Ring sailed up to and away from again: the near island shows at once, the
//    far trees go over about MARK.fade seconds and never come back meanwhile, sailing away the same the other way round; there is never a frame without
//    trees; the far surf and the like never stand in the near island; close in the change is made at once.
// 3. MARK.on = false: no far Key, and the two versions change in one frame.
import * as THREE from 'three';
const { W, ISLANDS } = await import('../layout/world-node.mjs');
const { MARK, stepFade, keyFar, thinNear, closeSurf } = await import('../../farmarks.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${i ? '  (' + i + ')' : ''}`); if (!c) fails++; };
const IS = W._islands, root = IS.group.parent; let t = 0;
const go = (x, z, dt = 0.05) => { t += dt; W.update(t, { x, y: 0, z }); };
const calls = (o) => { let n = 0, tris = 0; o.traverse((m) => { if (m.isMesh) { n++; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } }); return [n, tris]; };

// ---- 1. the Key
{
  const props = root.children.find((c) => c.isMesh && c.geometry.boundingSphere && new THREE.Box3().setFromObject(c).max.y > 12);
  go(0, 0); ok('at the Key: its own props, no far palms', props.visible && !IS.keyFar);
  go(2600, 0); ok('2.6 km off: still its own props', props.visible && !IS.keyFar);
  go(3100, 0); const K = IS.keyFar, [n, tris] = calls(K);
  ok('3.1 km off: the far palms, not the props', K && K.visible && !props.visible);
  ok('one draw call, under 1200 triangles, its matrix frozen', n === 1 && tris < 1200 && K.userData.staticMatrix && !K.matrixAutoUpdate, `${tris} triangles, ${W.palms.length} palms`);
  const p = K.geometry.attributes.position, per = p.count / W.palms.length; let bad = 0, hi = 0, lo = 1e9;
  W.palms.forEach(([x, z], i) => { let top = -1e9, off = 0; for (let k = i * per; k < (i + 1) * per; k++) { top = Math.max(top, p.getY(k)); off = Math.max(off, Math.hypot(p.getX(k) - x, p.getZ(k) - z)); } const h = top - W.groundAt(x, z); hi = Math.max(hi, h); lo = Math.min(lo, h); if (off > 7) bad++; });
  ok('each stands in its place, as tall as the real palms (8 to 11 m)', bad === 0 && lo > 8 && hi < 11.5, `${lo.toFixed(1)} to ${hi.toFixed(1)} m`);
  go(2970, 0); ok('the hiding of the props keeps its 60 m of play', K.visible && !props.visible);
  go(2900, 0); ok('2.9 km off, coming back: the props again, not the far palms', !K.visible && props.visible);
}

// ---- 2. Palm Ring, near and far
const I = ISLANDS.find((i) => i.id === 'atoll'), E = IS.list.find((e) => e.I === I), at = (de) => [I.x - (I.r + de), I.z];
const trees = () => { let n = 0, full = 0; for (const o of E.far.children) if (['far-fur', 'far-props'].includes(o.name)) { const c = o.geometry.attributes.position.count; full += c; if (E.far.visible && o.visible) n += Math.min(c, o.geometry.drawRange.count); } return n / full; };
const surf = () => { const s = E.far.children.find((o) => o.name === 'far-surf'); return E.far.visible && s.visible; };
{
  go(...at(2500)); ok('2.5 km off: the far version, whole', E.far && E.far.visible && trees() === 1 && surf());
  let n = 0; while (E.state !== 'loaded' && n++ < 20000) go(...at(1150), 0.016);
  ok('it loads at 1150 m', E.state === 'loaded', `${n} frames`);
  let frames = 0, last = 1, mono = true, near = true, noSurf = true; while (E.far.visible && frames < 400) { go(...at(1150)); const k = trees(); if (k > last) mono = false; last = k; near &&= E.res.group.visible; noSurf &&= !surf(); frames++; }
  ok('the near island is there at once and the far trees go one after another', near && mono && Math.abs(frames * 0.05 - MARK.fade) < 0.15, `${(frames * 0.05).toFixed(2)} s`);
  ok('the far surf does not lie on the near one meanwhile', noSurf);
  frames = 0; last = 0; mono = true; let some = true; while (E.res.group.visible && frames < 400) { go(...at(1350)); const k = trees(); if (k < last) mono = false; last = k; some &&= E.res.group.visible || k === 1; frames++; }
  ok('sailing away the far trees come back first, then the near island goes', mono && some && trees() === 1 && surf() && E.state === 'loaded', `${(frames * 0.05).toFixed(2)} s`);
  go(...at(1000)); go(...at(1000)); const part = E.fade; go(...at(400)); ok('close in the change is made at once', part > 0 && part < 1 && !E.far.visible && E.res.group.visible);
  go(...at(1600)); ok('unloaded (1.6 km): the far version, whole, at once', E.state === 'far' && E.far.visible && trees() === 1 && surf());
}

{ // at the island while the near one is still being built: the far surf does not lie on the beach
  const s = E.far.children.find((o) => o.name === 'far-surf'), on = () => (closeSurf(E.far, 900), s.visible), off = () => (closeSurf(E.far, 20), s.visible);
  ok('the far surf is not drawn while you stand at the island, and is back when you are away from it', on() && !off() && !off() && on());
}

// ---- 3. the switch
MARK.on = false;
ok('MARK.on = false: the change is made in one frame and the Key has no far palms', stepFade(0, true, 1150, 0.05) === 1 && stepFade(1, false, 1350, 0.05) === 0 && keyFar({ palms: W.palms, groundAt: W.groundAt, shore: IS.shore }) === null);
{ const g = { userData: {}, traverse(f) { L.forEach(f); } }, L = [['isle-gumbo', 100], ['isle-rockA', 7], ['town-doors', 5]].map(([name, count]) => ({ name, count, isInstancedMesh: true })), at = () => L.map((o) => o.count).join();
  thinNear(g, 0.25); const a = at(); L[0].count = 80; thinNear(g, 0.5); const b = at(); thinNear(g, 1); ok('the near trees come in one after another, a set packed again meanwhile keeps its new number, and at the end all of them stand', a === '25,2,5' && b === '40,4,5' && at() === '80,7,5' && !g.userData.fadeSets, [a, b, at()].join(' | ')); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
