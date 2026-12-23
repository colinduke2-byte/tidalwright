// The spear on a ladder: both hands are on the rungs, the spear goes on the back and comes back to the hand (player.js sling).
//   node --import ./tests/zone/on-index.mjs tests/move/sling-node.mjs
const { playerRig } = await import('./node-rig.mjs'); const R = await playerRig(), P = R.player, { THREE } = R; let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
let spear = null; R.scene.traverse((o) => { if (o.name === 'spear') spear = o; }); const v = new THREE.Vector3(), rig = P.debug.anim.rig;
for (const id of ['sloop', 'catamaran', 'dinghy']) { const plan = R.setTier(id); R.moor(200, -300, 0.7); const B = R.boat, Pt = plan.points[0], at = Pt ? [Pt.approach[0] + Pt.out[0] * 2, Pt.approach[2] + Pt.out[1] * 2] : [-3, 0];
  v.set(at[0], 0, at[1]).applyQuaternion(B.group.quaternion).add(B.group.position); R.place('swim', v.x, v.z, Math.atan2(B.position.x - v.x, B.position.z - v.z)); P.tool = 'spear'; for (let i = 0; i < 20; i++) R.step();
  const c = () => rig.chest.getWorldPosition(v).clone(), S = () => (spear ?? P.debug.spearObj); let gone = 0, worst = 0, last = null, slung = 0, n = 0; const h0 = P.back.w; R.press('KeyE');
  for (let i = 0; i < 900; i++) { R.step(); if (P.mode === 'helm') break; if (!P.debug.st.transit && i > 5) break; n++; const o = S(); if (!o.visible) gone++; const rel = o.position.clone().sub(c()); if (last) worst = Math.max(worst, rel.distanceTo(last)); last = rel; if (P.back.w === 1) { slung++; } }
  ok(`${id}: in the hand before, on the back on the way up`, h0 === 0 && slung > n * 0.6, `${slung} of ${n}`); ok(`${id}: never gone, never jumps`, gone === 0 && worst < 0.15, `${gone} ${worst.toFixed(3)}`); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
