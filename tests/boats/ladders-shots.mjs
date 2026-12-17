// Boarding ladders in the game (ladders.js, player.js): a swimmer climbs aboard several boats from the water.
//   flock <lock> node --import ./tests/zone/on-index.mjs tests/boats/ladders-shots.mjs <out dir> [boats]
// boats: comma list of shipyard ids (default sloop,classic,smack,barque). For each: the swimmer a few metres off her ladder
// (or her gunwale), the prompt, E, and the climb to the helm. Shots before, on the ladder, at its head and aboard, from
// outside her, and close up: the ladder alone, the climber halfway up and at its head. On the ladder the hands hold its
// rungs (or, past the top one, the grab handles or stanchions). Every frame of the climb is checked against her collider (ladders.js makeCollider): the feet and the chest
// never pass through her. (Heel and pitch: tests/boats/ladders-node.mjs.)
import { open } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), out = args[0] && !args[0].startsWith('--') ? args[0] : 'p4shots/ladders';
const boats = (args[1] && !args[1].startsWith('--') ? args[1] : 'sloop,classic,smack,barque,brig,cutter,catamaran').split(',');
mkdirSync(out, { recursive: true });
const h = await open('index.html', 'play=1', { width: 1280, height: 720 });
await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
let fails = 0;
const ok = (c, text, extra = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${text}${!c && extra ? ' ' + extra : ''}`); if (!c) fails++; };
const frame = () => h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
for (const id of boats) {
  const set = await h.ev(async ([id]) => {
    const tw = window.__tw, B = tw.boat, Y = await import('/shipyard.js'), L = await import('/ladders.js'), THREE = await import('three'), tier = Y.tierOf(id);
    tw.yard.preview({ tier, owned: [tier], up: {}, look: {}, paid: {}, name: '', cloth: 0 });
    tw.weather.force('calm', { instant: true }); tw.state.g.time = 11 * 50;
    if (tw.rowing.out) tw.rowing.toggle(0);
    tw.player.setMode('helm'); B.position.set(160, 0, -260); B.heading = 1.1; B.speed = 0;
    for (let i = 0; i < 30; i++) { B.speed = 0; tw.advance(1 / 30); }
    const plan = L.ensureBoarding(B); if (!plan) return { err: 'no boarding plan' };
    const P = plan.kind === 'roll' ? null : plan.points[0];
    // a swimmer 3 m out from the ladder's foot (a roll-in: abeam of her middle)
    const ax = P ? P.approach[0] + P.out[0] * 3 : -(plan.prof.at(plan.prof.low, (plan.rollZ[0] + plan.rollZ[1]) / 2, 0.5) + 3), az = P ? P.approach[2] + P.out[1] * 3 : (plan.rollZ[0] + plan.rollZ[1]) / 2;
    const v = new THREE.Vector3(ax, 0, az).applyQuaternion(B.group.quaternion).add(B.group.position);
    tw.player.setMode('swim', { x: v.x, z: v.z }); tw.advance(1 / 30); tw.advance(0.2);
    const W = { kind: plan.kind, P: P ? { id: P.id, line: P.line, out: P.out, head: P.head } : null, prompt: tw.player.prompt, ladder: !!B.group.getObjectByName('tw-boardladders') };
    window.__lad = { L, plan, THREE, hits: [], frames: 0, maxU: 0 };
    return W;
  }, [id]);
  if (set.err) { ok(false, `${id}: ${set.err}`); continue; }
  ok(set.prompt === 'E board the boat', `${id} (${set.kind}): a swimmer by her ${set.kind === 'roll' ? 'gunwale' : 'ladder'} is offered "E board the boat"`, set.prompt);
  // the camera: outside her, off the ladder's side, looking at it
  const look = () => h.ev(() => {
    const tw = window.__tw, B = tw.boat, { plan, THREE } = window.__lad, P = plan.kind === 'roll' ? null : plan.points[0];
    const tx = P ? P.line[0][0] : 0, tz = P ? P.line[0][2] : (plan.rollZ[0] + plan.rollZ[1]) / 2, ox = P ? P.out[0] : -1, oz = P ? P.out[1] : 0, ty = P ? (P.head[1] + P.line[0][1]) / 2 + 0.6 : 0.8;
    const big = plan.freeboard > 2 ? 2.2 : 1;
    const from = new THREE.Vector3(tx + (ox * 6.5 - oz * 3.5) * big, ty + 1.6 * big, tz + (oz * 6.5 + ox * 3.5) * big).applyQuaternion(B.group.quaternion).add(B.group.position);
    const at = new THREE.Vector3(tx, ty, tz).applyQuaternion(B.group.quaternion).add(B.group.position);
    tw.camera.position.copy(from); tw.camera.fov = 42; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(at); tw.camera.updateMatrixWorld(); B.viewFade(tw.camera.position, null, false, 0.016);
  });
  // close up: off the ladder's side, at the ladder (who), or at the climber's chest
  const close = (who) => h.ev((who) => {
    const tw = window.__tw, B = tw.boat, { plan, THREE } = window.__lad, P = plan.kind === 'roll' ? null : plan.points[0];
    const ox = P ? P.out[0] : -1, oz = P ? P.out[1] : 0, q = B.group.quaternion;
    let at;
    if (who === 'ladder' && P) { const L = P.line, m = L[Math.floor(L.length / 2)]; at = new THREE.Vector3(m[0], (L[0][1] + P.head[1]) / 2, m[2]).applyQuaternion(q).add(B.group.position); }
    else at = tw.player.position.clone().add(new THREE.Vector3(0, 0.9, 0));
    const tall = P ? Math.max(1, (P.head[1] - P.line[0][1]) / 2.4) : 1, d = who === 'ladder' ? 2.6 * tall : 2.6;
    const off = new THREE.Vector3(ox * d - oz * d * 0.55, who === 'ladder' ? 1.1 * tall : 0.5, oz * d + ox * d * 0.55).applyQuaternion(q);
    tw.camera.position.copy(at).add(off); tw.camera.fov = 45; tw.camera.updateProjectionMatrix(); tw.camera.lookAt(at); tw.camera.updateMatrixWorld(); B.viewFade(tw.camera.position, null, false, 0.016);
  }, who);
  await look(); await frame(); await h.page.screenshot({ path: `${out}/${id}-1-before.png` });
  if (set.kind !== 'roll') { await close('ladder'); await frame(); await h.page.screenshot({ path: `${out}/${id}-0-ladder-close.png` }); }
  // E, then step the climb, checking each frame and stopping for the shots
  await h.ev(() => { const tw = window.__tw; tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.pressed.delete('KeyE'); });
  const step = (until) => h.ev((until) => {
    const tw = window.__tw, B = tw.boat, S = window.__lad, { plan, THREE } = S, p = tw.player;
    const inv = new THREE.Quaternion(), up = new THREE.Vector3();
    for (let i = 0; i < 900; i++) {
      inv.copy(B.group.quaternion).invert();   // (each frame: she heaves and pitches, and far from her middle a stale turn is tens of centimetres)
      const T = p.animState.transit, u = p.animState.u;
      if (!T && S.frames > 0) return { done: true, mode: p.mode, frames: S.frames, hits: S.hits.slice(0, 4), maxU: S.maxU, handOn: S.handOn ?? 0, handN: S.handN ?? 0 };
      if (T && u >= until) return { done: false, kind: T, u, frames: S.frames };
      const prev = p.position.clone().sub(B.group.position).applyQuaternion(inv);
      tw.advance(1 / 30); S.frames++;
      const T2 = p.animState.transit; if (!T2) continue;
      S.maxU = Math.max(S.maxU, p.animState.u);
      inv.copy(B.group.quaternion).invert(); up.set(0, 1.1, 0).applyQuaternion(inv);
      const cur = p.position.clone().sub(B.group.position).applyQuaternion(inv);
      const a = [prev.x, prev.y + 0.06, prev.z], b = [cur.x, cur.y + 0.06, cur.z];
      // the hands on the ladder: each on a rung's end, or on a grab handle or stanchion (the ladder's grips) past the top one
      const TT = p.debug.st.transit, LD = TT && TT.P ? TT.P.ladder : null;   // (the move itself: its ladder, and the hands' holds in boat space)
      if (LD && LD.rungs && TT.kind === 'ladder' && p.animState.u > 0.3 && p.animState.u < 0.76 && TT.hands) {
        for (const hb of [TT.hands.l, TT.hands.r]) {
          const ends = []; for (const r of LD.rungs) for (const sd of [-0.17, 0.17]) ends.push([r[0] + LD.across[0] * sd, r[1], r[2] + LD.across[1] * sd]);
          ends.push(...LD.grips);
          const dmin = Math.min(...ends.map((q) => Math.hypot(hb.x - q[0], hb.y - q[1], hb.z - q[2])));
          S.handN = (S.handN || 0) + 1; if (dmin < 0.06) S.handOn = (S.handOn || 0) + 1;   // (between rungs: a hand on its way to the next one)
        }
      }
      const w = p.animState.u < 0.18;   // (in the water the root is the swimmer's, not the feet)
      if (!w && p.animState.u < 0.95) {
        const h1 = plan.col.seg(a, b), h2 = plan.col.seg([a[0] + up.x, a[1] + up.y, a[2] + up.z], [b[0] + up.x, b[1] + up.y, b[2] + up.z]);
        if (h1) S.hits.push(`feet through ${h1.part} at u ${p.animState.u.toFixed(2)}`);
        if (h2 && p.animState.u < 0.9) S.hits.push(`chest through ${h2.part} at u ${p.animState.u.toFixed(2)}`);
      }
    }
    return { done: false, timeout: true, frames: S.frames };
  }, until);
  let r = await step(0.5);
  ok(r.kind && r.kind !== 'climb' || set.kind === 'roll', `${id}: the climb is a ladder move (${r.kind})`, JSON.stringify(r));
  await look(); await frame(); await h.page.screenshot({ path: `${out}/${id}-2-climbing.png` });
  await close('climber'); await frame(); await h.page.screenshot({ path: `${out}/${id}-2b-climbing-close.png` });
  r = await step(0.78);
  await close('climber'); await frame(); await h.page.screenshot({ path: `${out}/${id}-3b-at-the-head-close.png` });
  r = await step(0.9);
  await look(); await frame(); await h.page.screenshot({ path: `${out}/${id}-3-at-the-rail.png` });
  r = await step(2);
  ok(r.done && (r.mode === 'helm' || r.mode === 'crew'), `${id}: aboard (${r.mode === 'helm' ? 'at the helm' : 'on deck at the ladder\'s head'}) after ${(r.frames / 30).toFixed(1)} s`, JSON.stringify(r));
  ok(r.done && !r.hits.length, `${id}: the feet and the chest never pass through her`, JSON.stringify(r.hits));
  if (set.kind !== 'roll') ok(r.handN > 0 && r.handOn / r.handN > 0.6, `${id}: on the ladder the hands are on its rungs or grips most of the way (${r.handOn} of ${r.handN}; the rest on their way to the next)`);
  // aboard: stand up beside the helm (solo E) and look again
  await h.ev(() => { const tw = window.__tw; if (tw.player.mode === 'helm') { tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.pressed.delete('KeyE'); } tw.advance(0.5); });
  if (r.mode === 'crew') {   // at a ladder's head on deck: offered the way down
    const pr = await h.ev(() => { const tw = window.__tw; tw.advance(0.2); return tw.player.prompt; });
    ok(pr === 'E climb down the ladder', `${id}: at the ladder's head she offers "E climb down the ladder"`, pr);
  }
  await look(); await frame(); await h.page.screenshot({ path: `${out}/${id}-4-aboard.png` });
}
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exitCode = fails ? 1 : 0;
