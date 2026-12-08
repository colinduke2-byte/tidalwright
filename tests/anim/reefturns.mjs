// The bigger reef-life.js animals (green turtles, stingrays) turn with an eased turn rate: no bang-bang turn whose rate
// jumps from nothing to full in one frame.
//   node --import ./tests/zone/on-index.mjs tests/anim/reefturns.mjs
// Diving the home reef for 60 s in 1/30 s steps (the player's breath kept full). Per kind, from each animal's own heading:
// the worst turn rate (rad/s) and the worst change of turn rate in one step (rad/s^2). The old code: turtles 22.6 rad/s^2.
// (The mantas and the nurse shark use the same eased turn; the mantas are checked in reeffish.mjs, the nurse shark lives
// only at the ledges site.)
import { open } from '../dive/harness.mjs';
const h = await open('index.html', 'play=1&mode=dive&hour=10&mute=1', { width: 320, height: 200 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.advance(3); });
const r = await h.ev(() => {
  const T = __tw, S = T.reefLife.systems, out = {}, last = {}, lastW = {};
  for (const key of ['turtles', 'rays']) if (S[key]?.state) out[key] = { n: S[key].state.length, wMax: 0, aMax: 0 };
  for (let f = 0; f < 60 * 30; f++) {
    T.player.breath = 1; T.advance(1 / 30);
    for (const key in out) {
      const st = S[key].state;
      for (let i = 0; i < st.length; i++) {
        const id = key + i, y = st[i].yaw;
        if (last[id] !== undefined) {
          let d = y - last[id]; d -= 6.283185 * Math.round(d / 6.283185); const w = d * 30;
          out[key].wMax = Math.max(out[key].wMax, Math.abs(w));
          if (lastW[id] !== undefined) out[key].aMax = Math.max(out[key].aMax, Math.abs(w - lastW[id]) * 30);
          lastW[id] = w;
        }
        last[id] = y;
      }
    }
  }
  return out;
});
await h.browser.close();
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + '  ' + info); if (!cond) fails++; };
for (const key of ['turtles', 'rays']) {
  const x = r[key];
  if (!x) { ok(`${key}: at the home reef`, false, 'none'); continue; }
  const info = `${x.n} animals: turn ${x.wMax.toFixed(2)} rad/s, change of turn ${x.aMax.toFixed(1)} rad/s^2`;
  ok(`${key}: turned at all`, x.wMax > 0.1, info);
  ok(`${key}: eased turns (under 8 rad/s^2)`, x.aMax < 8, info);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
