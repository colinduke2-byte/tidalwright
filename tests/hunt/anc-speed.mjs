import { open } from '/home/user/tw-hunt2/tests/dive/harness.mjs';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1'); h.page.setDefaultTimeout(180000);
const r = await h.ev(() => { const T = __tw, B = T.boat; T.noRender = true; const out = [];
  B.position.set(130, 0, -84); B.heading = 0.4; B.speed = 0; B.restoreRig({ anchor: 1, reef: 0 });
  for (let i = 0; i < 8; i++) { T.advance(5); out.push([i * 5 + 5, +B.speed.toFixed(2), +B.position.x.toFixed(1), +B.position.z.toFixed(1), B.anchorState, document.querySelector('#boatSpeed, .stats')?.innerText.replace(/\n/g, ' ')]); }
  return out; });
console.log(r.map((x) => JSON.stringify(x)).join('\n'));
await h.close();
