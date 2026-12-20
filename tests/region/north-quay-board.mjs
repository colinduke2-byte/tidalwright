// Ravenhithe's quay and lights in the real page (Phase 14 structures review S-08 and S-03). One short headless browser run, a few
// minutes on software GL. Run it in a browser lane:
//   flock <lock> node --import ./tests/zone/on-index.mjs tests/region/north-quay-board.mjs
// 1. S-08: the boat lying still alongside the quay's landing stairs, on either face: E at the helm throws the lines, and once she is
//    made fast and you are up on deck the prompt is "E step ashore"; E puts you on the stairs (the landing at 0.94 m, or a tread), and walking up the flight brings you onto the quay's top (1.9 m) without falling in; the walk
//    back down to the landing never drops more than a tread at a time.
// 2. S-03: at 22:00 from the yard the town's lights are built and drawn (windows lit, the panes, the hearth's flame and
//    the smoke drawn); at noon no window is lit. No console errors.
// Pictures (p3shots/dive/): north-quay-stairs.png (the boat at the stairs), north-lights-night.png (the yard at 22:00).
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const T = await import('../../regions/north/town.js');
const plan = T.ravenhithe(), Q = plan.quay;
const bx = Q.end.x + Q.dx * 10, bz = Q.end.z + Q.dz * 10;
const h = await open('index.html', `region=north&hour=11&mute=1&x=${bx.toFixed(1)}&z=${bz.toFixed(1)}`, { width: 800, height: 450 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'north', null, { timeout: 240000 }).catch(() => {});
await h.adv(1);
// wait for Longfjord's near build with the town
for (let k = 0; k < 80; k++) {
  await h.adv(0.5);
  const done = await h.ev(() => { const rec = window.__tw.world.islands.find((I) => I.id === 'north-longfjord'); return !!(rec && rec.loaded); });
  if (done) break;
}
const al = { x: Q.dz, z: -Q.dx };   // across the quay, +u
const at = (u, a) => ({ x: Q.root.x + al.x * u + Q.dx * a, z: Q.root.z + al.z * u + Q.dz * a });
for (const st of Q.stairs) {
  const aMid = (st.a0 + st.a1) / 2, b = at(st.s * (Q.w / 2 + 1.7), aMid);
  const R = await h.ev(([b, ry]) => {
    const tw = window.__tw, B = tw.boat, P = tw.player;
    if (tw.docking.moored) { P.setMode('helm'); tw.docking.castOff(); for (let k = 0; k < 25; k++) tw.advance(0.2); }   // the last side's lines aboard
    if (B.anchorState && B.anchorState !== 'up') B.restoreRig({ anchor: 0 });
    B.position.set(b.x, 0, b.z); B.heading = ry; B.speed = 0; P.setMode('helm'); tw.advance(0.5);
    B.position.x = b.x; B.position.z = b.z; B.heading = ry; B.speed = 0; tw.advance(1 / 30);
    for (let k = 0; k < 10 && P.prompt !== 'E throw the lines'; k++) tw.advance(0.1);
    const lines = P.prompt;
    const said = tw.docking.tryMoor().text || '';   // what E at the helm does (tests/dock/dock.mjs presses E for it)
    for (let k = 0; k < 30; k++) tw.advance(0.2);   // the lines hauled in
    const moored = tw.docking.moored, fast = P.prompt;
    tw.pressed.add('KeyE'); tw.advance(1 / 30); tw.advance(0.3);   // a tap of E: up from the helm, on deck
    // a step forward along her deck, away from the helm (beside it the prompt is "E take the helm")
    for (let k = 0; k < 12 && P.prompt !== 'E step ashore'; k++) { tw.cam.reset(ry); tw.keys.add('KeyW'); tw.pressed.add('KeyW'); tw.advance(1 / 30); tw.advance(1 / 30); tw.advance(1 / 30); }
    tw.keys.clear(); tw.advance(0.2);
    const crewMode = P.mode, prompt = P.prompt;
    tw.pressed.add('KeyE'); tw.advance(1 / 30);
    for (let k = 0; k < 20 && P.mode !== 'walk'; k++) tw.advance(0.1);
    tw.advance(0.5);
    const info0 = fast;
    return { said, info0, lines, moored, crewMode, prompt, mode: P.mode, y: P.position.y, x: P.position.x, z: P.position.z };
  }, [b, Q.ry]);
  ok(`side ${st.s}: alongside the stairs at the helm, "E throw the lines" (${R.lines}); E makes her fast (${R.moored})`, R.lines === 'E throw the lines' && R.moored, `${R.said} ${R.info0}`);
  ok(`side ${st.s}: made fast, up on deck and a step from the helm, the prompt is "E step ashore" (${R.crewMode}: ${R.prompt})`, R.prompt === 'E step ashore');
  ok(`side ${st.s}: E puts you on the stairs (${R.mode} at ${R.y.toFixed(2)} m)`, R.mode === 'walk' && R.y > st.steps.at(-1).y - 0.12 && R.y < Q.y - 0.15);
  // walk up the flight toward the root, onto the quay's top, then back down to the landing
  const up = at(st.s * (Q.w / 2 - st.cut / 2), st.a0 - 1.2), down = at(st.s * (Q.w / 2 - st.cut / 2), st.a1 - 0.3);
  const walk = (to, secs) => h.ev(([to, secs]) => {
    const tw = window.__tw, P = tw.player; let lo = 99, drop = 0, prev = P.position.y;
    for (let s = 0; s < secs * 10; s++) {
      const dx = to.x - P.position.x, dz = to.z - P.position.z; if (Math.hypot(dx, dz) < 0.4) break;
      tw.cam.reset(Math.atan2(dx, dz)); tw.keys.add('KeyW'); tw.pressed.add('KeyW');
      for (let k = 0; k < 3; k++) tw.advance(1 / 30);
      lo = Math.min(lo, P.position.y); drop = Math.max(drop, prev - P.position.y); prev = P.position.y;
    }
    tw.keys.clear(); tw.advance(0.3);
    return { mode: P.mode, y: P.position.y, lo, drop, left: Math.hypot(to.x - P.position.x, to.z - P.position.z) };
  }, [to, secs]);
  const U = await walk(up, 12);
  ok(`side ${st.s}: up the stairs onto the quay's top (${U.mode} at ${U.y.toFixed(2)} m, ${U.left.toFixed(1)} m short, lowest ${U.lo.toFixed(2)})`, U.mode === 'walk' && Math.abs(U.y - Q.y) < 0.05 && U.left < 1 && U.lo > 0.5);
  const D = await walk(down, 12);
  ok(`side ${st.s}: back down to the landing, never more than a tread at a time (${D.y.toFixed(2)} m, worst drop ${D.drop.toFixed(2)} m)`, D.mode === 'walk' && Math.abs(D.y - st.steps.at(-1).y) < 0.12 && D.drop < 0.45);
  if (st.s > 0) {
    await h.ev(([b, ry]) => { const tw = window.__tw; tw.boat.position.set(b.x, 0, b.z); tw.boat.heading = ry; tw.cam.reset(ry + Math.PI * 0.75, 0.25); tw.cam.settle(); tw.advance(0.2); }, [b, Q.ry]);
    await h.shot('north-quay-stairs');
  }
}
// the lights
const c = plan.centre, Hc = plan.hall, yaw = Math.atan2(Hc.x - c.x, Hc.z - c.z);
const L = async (hr) => h.ev(([c, yaw, hr]) => {
  const tw = window.__tw; window.__twTeleport(c.x, c.z, 'walk', null, yaw, 0.12); tw.state.g.time = hr / 24 * 1200;
  for (let k = 0; k < 16; k++) tw.advance(0.5);
  const town = tw.regionLoader.regions.get('north').sys.parts.town, Lg = town.lights;
  return { built: !!Lg, lit: Lg ? Lg.stats.lit : -1, glow: Lg ? Lg.glow.visible : null, flame: Lg && Lg.flame ? Lg.flame.visible : null, smoke: Lg ? Lg.smoke.visible : null };
}, [c, yaw, hr]);
const N = await L(22);
ok(`at 22:00 the lights are built, windows lit (${N.lit}), panes, flame and smoke drawn`, N.built && N.lit >= 5 && N.glow && N.flame && N.smoke, JSON.stringify(N));
await h.ev(([yaw]) => { window.__tw.cam.reset(yaw, 0.12); window.__tw.cam.settle(); }, [yaw]); await h.adv(0.3);
await h.shot('north-lights-night');
const D = await L(12);
ok(`at noon no window is lit (${D.lit} owners lit)`, D.built && D.lit === 0, JSON.stringify(D));
const errs = h.errors;
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
