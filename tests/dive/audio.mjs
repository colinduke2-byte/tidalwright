// The sound bed: starts on the first click, plays the plunge / breaths / surfacing cues. node tests/dive/audio.mjs
import { open } from './harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11');
await h.ev(() => { __tw.noRender = true; });
const a0 = await h.ev(() => ({ ready: __tw.dive.audio.ready, ctx: !!__tw.dive.audio.context }));
await h.page.mouse.move(640, 300); await h.page.mouse.down(); await h.page.mouse.up(); await h.page.waitForTimeout(300);
const a1 = await h.ev(() => ({ ready: __tw.dive.audio.ready, state: __tw.dive.audio.context?.state }));
const a2 = await h.ev(() => { const T = __tw, A = T.dive.audio; T.player.breath = 1;
  T.player.setMode('swim', { x: -200, z: -300, facing: 0 }); T.cam.reset(0, 0.3); T.cam.settle(); T.advance(1);
  const p0 = A.played; T.keys.add('KeyC'); T.pressed.add('KeyC'); T.advance(3); T.keys.delete('KeyC'); const p1 = A.played;
  T.advance(6); const p2 = A.played; T.keys.add('Space'); T.advance(8); T.keys.delete('Space');
  return { plunge: p1 - p0, breaths: p2 - p1, surface: A.played - p2, mode: T.player.mode }; });
await h.page.waitForTimeout(400);
console.log(JSON.stringify({ a0, a1, a2 }));
if (!(!a0.ctx && a1.ready && a1.state === 'running' && a2.plunge >= 1 && a2.breaths >= 1 && a2.surface >= 1)) process.exitCode = 1;
console.log(!a0.ctx && a1.ready && a1.state === 'running' && a2.plunge >= 1 && a2.breaths >= 1 && a2.surface >= 1 ? 'PASS sound starts on the first click and plays its cues' : 'FAIL');
await h.close();
