import { open } from './lib.mjs';
const h = await open();
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; });
const spot = await h.findWater(4300, -300, 7);
const r = await h.ev((spot) => {
  const T = __tw, P = T.player, S = T.sharks, out = [];
  __twTeleport(spot.x, spot.z, 'dive', -3, 0, 0.15); T.advance(0.5);
  S.debug.G.censusT = 1e9; T.cam.debug.forceFallback(); T.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); T.advance(0.5);
  const s = S.debug.spawn('greyreef', 6, Math.PI);   // behind
  S.debug.force(s, 'orbit', { esc: 0.95, rad: 6, interest: 1 });
  for (let i = 0; i < 300; i++) {
    P.breath = 1;
    const yaw = i > 120 ? Math.atan2(s.x - P.position.x, s.z - P.position.z) : 0;
    T.cam.reset(yaw, 0.12);
    if (i === 200) { T.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); }
    T.advance(1 / 30, 1 / 30);
    if (i % 10 === 0 || (i >= 200 && i < 204)) out.push([i, s.state, +s.esc.toFixed(2), +s.dist.toFixed(1), s.watched, +s.nerveT.toFixed(1), +s.dispT.toFixed(1), +S.threat.toFixed(2), JSON.stringify(S.edge), P.mouse.pressed, S.counts.jabs, P.debug.spear.state, +T.cam.yaw.toFixed(2), P.mode, P.tool]);
  }
  return out;
}, spot);
for (const x of r) console.log(x.join(' '));
console.log(h.errors.join('\n'));
await h.close();
