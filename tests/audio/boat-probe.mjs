// Probe: what the real boat's state looks like (pitch rate, heave rate, luff...) in calm / breeze / storm. Not part of the pass/fail tests.
import { open } from '../zone/harness.mjs';
const h = await open('index.html', 'play=1&hour=11', {});
await h.page.waitForTimeout(1500);
const out = await h.ev(async () => {
  const tw = window.__tw, b = tw.boat, res = {};
  tw.freeze = true; tw.noRender = true; tw.player.setMode('helm'); b.autoTrim = true;
  for (const kind of ['calm', 'breezy', 'storm']) {
    tw.weather.force(kind); tw.advance(6);
    const S = { v: [], pv: [], hv: [], rv: [], luff: [], aws: [], heel: [] }; let pp = -b.group.rotation.x, pr = b.group.rotation.z, py = b.position.y;
    for (let i = 0; i < 600; i++) { tw.advance(1 / 20, 1 / 20);
      const p = -b.group.rotation.x, r = b.group.rotation.z, y = b.position.y;
      S.pv.push((p - pp) * 20); S.rv.push((r - pr) * 20); S.hv.push((y - py) * 20); pp = p; pr = r; py = y;
      S.v.push(b.speed); S.luff.push(b.luffing); S.aws.push(b.aws); S.heel.push(b.heel); }
    const st = (a) => { const s = [...a].sort((x, y) => x - y); return [s[0], s[Math.floor(s.length * 0.05)], s[Math.floor(s.length * 0.5)], s[Math.floor(s.length * 0.95)], s[s.length - 1]].map((x) => +x.toFixed(2)); };
    res[kind] = { wave: tw.weather.state.wave, wind: tw.weather.state.wind.speed, speed: st(S.v), pitchV: st(S.pv), rollV: st(S.rv), heaveV: st(S.hv), luff: st(S.luff), aws: st(S.aws), heel: st(S.heel) };
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
console.log(h.errors.slice(0, 5).join('\n') || 'no console errors');
await h.close();
