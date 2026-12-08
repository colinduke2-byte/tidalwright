// The swimmer's free (left) arm while a speargun is raised, at the surface and under water: it sculls, it does not trail.
//   node --import ./tests/zone/on-index.mjs tests/anim/freearm.mjs [--shots]     (screenshots in p4shots/arm/)
// Checks, at the surface (treading and moving) and under water (hovering): the left hand stays in front of or beside the
// root at the surface (never trailing behind the body) with the elbow bent and the hand under the surface; under water the
// arm lies along the side (the hand does not hang below the body); and it moves in a slow sculling sweep (not still, not flailing).
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const SHOTS = ROOT + 'p4shots/arm/'; mkdirSync(SHOTS, { recursive: true });
const SHOT = process.argv.includes('--shots');
const h = await open('index.html', 'play=1&hour=18.6&mute=1', { width: 900, height: 900 });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceCapture(true); __tw.player.spearKit.rng = () => 0.5; });
await h.page.mouse.move(450, 300);
const shot = async (name, ang, dist, up) => {
  if (!SHOT) return;
  await h.ev(([ang, dist, up]) => { const T = __tw, P = T.player, c = T.camera, p = P.position, a = P.facing + ang;
    c.position.set(p.x + Math.sin(a) * dist, p.y + up, p.z + Math.cos(a) * dist); c.lookAt(p.x + Math.sin(P.facing) * 0.6, p.y - 0.2, p.z + Math.cos(P.facing) * 0.6); c.updateMatrixWorld(); T.noRender = false; }, [ang, dist, up]);
  await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await h.page.screenshot({ path: SHOTS + name + '.png' });
  await h.ev(() => { __tw.noRender = true; });
};
// the left hand in the body's frame (fwd along facing, side to the left, up from the root), and the water height there
const sample = (secs, keys = []) => h.ev(([secs]) => {
  const T = __tw, P = T.player, out = [], V = P.position.constructor;
  for (let k = 0; k < secs * 30; k++) {
    T.advance(1 / 30);
    const rig = P.debug.anim.rig, w = rig.handL.getWorldPosition(new V()), p = P.position, f = P.facing, dx = w.x - p.x, dz = w.z - p.z;
    const sh = rig.L.sh.getWorldPosition(new V()), el = rig.L.el.getWorldPosition(new V()), u = sh.clone().sub(el).normalize(), fa = w.clone().sub(el).normalize();
    out.push({ elbow: Math.PI - Math.acos(Math.max(-1, Math.min(1, u.dot(fa)))), drop: sh.y - w.y, fwd: dx * Math.sin(f) + dz * Math.cos(f), side: dx * Math.cos(f) - dz * Math.sin(f), up: w.y - p.y, wy: w.y, sea: T.ocean.heightAt(w.x, w.z, T.clock.t), mode: P.mode, aim: P.charge });
  }
  return out;
}, [secs]);
const judge = (label, s, { surface }) => {
  const fw = s.map((q) => q.fwd), up = s.map((q) => q.up), r = s.map((q) => Math.hypot(q.fwd, q.side, q.up));
  const min = (a) => Math.min(...a), max = (a) => Math.max(...a);
  let path = 0; for (let k = 1; k < s.length; k++) path += Math.hypot(s[k].fwd - s[k - 1].fwd, s[k].side - s[k - 1].side, s[k].up - s[k - 1].up);
  const speed = path / (s.length / 30);
  ok(`${label}: aiming the whole time`, s.every((q) => q.aim >= 1), `${s.filter((q) => q.aim >= 1).length}/${s.length}`);
  if (surface) ok(`${label}: the free hand never trails behind the body`, min(fw) > 0.1, `hand ${min(fw).toFixed(2)}..${max(fw).toFixed(2)} m ahead of the root`);
  ok(`${label}: the free hand stays within reach of the shoulder`, max(r) < 0.95, `hand at most ${max(r).toFixed(2)} m from the root`);
  if (surface) ok(`${label}: the free arm is bent at the elbow (not held out stiff)`, min(s.map((q) => q.elbow)) > 1.0, `elbow bent ${(min(s.map((q) => q.elbow)) * 57.3).toFixed(0)}..${(max(s.map((q) => q.elbow)) * 57.3).toFixed(0)} degrees`);
  else ok(`${label}: the free arm lies along the body (not hanging down)`, max(s.map((q) => q.drop)) < 0.3, `hand at most ${max(s.map((q) => q.drop)).toFixed(2)} m below the shoulder`);
  if (surface) ok(`${label}: the free hand sculls under the surface`, s.filter((q) => q.wy < q.sea - 0.02).length > 0.9 * s.length, `${s.filter((q) => q.wy < q.sea - 0.02).length}/${s.length} frames under`);
  ok(`${label}: the free hand sculls (a slow sweep, not still, not flailing)`, speed > 0.12 && speed < 1.2 && max(fw) - min(fw) + max(up) - min(up) > 0.06, `hand moves ${speed.toFixed(2)} m/s, sweep ${(max(fw) - min(fw)).toFixed(2)} m fore and aft`);
};
await h.ev(() => { const T = __tw; T.state.g.upgrades.spear = 2; T.player.tool = 'spear'; T.player.breath = 1; const d = T.world.dock; __twTeleport(d.x + 14, d.zend + 6, 'swim', null, 0, 0.35); T.advance(0.6); });
await h.page.mouse.down({ button: 'right' }); await h.adv(0.6);
judge('surface, treading', await sample(3), { surface: true });
await shot('surface-tread-back', Math.PI - 0.3, 2.6, 2.4); await shot('surface-tread-side', 1.6, 2.4, 0.6);
await h.page.keyboard.down('KeyW'); await h.adv(0.8);
judge('surface, swimming ahead', await sample(2), { surface: true });
await shot('surface-swim-back', Math.PI - 0.3, 2.6, 2.4);
await h.page.keyboard.up('KeyW'); await h.page.mouse.up({ button: 'right' }); await h.adv(0.5);
await h.ev(() => { const T = __tw; __twTeleport(-200, -300, 'dive', -4, 0, 0.35); T.life.reset?.(T.player.position); T.advance(0.6); T.player.breath = 1; });
await h.page.mouse.down({ button: 'right' }); await h.adv(0.6);
judge('under water, hovering', await sample(3), { surface: false });
await shot('dive-hover-side', 1.6, 2.4, 0.4);
await h.page.mouse.up({ button: 'right' });
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
