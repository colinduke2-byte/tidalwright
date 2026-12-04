// Sea state and boat response per weather kind (run with FREEZE=1). Same 60 s beam-reach sail in each.
const tw = __tw, b = tw.boat, wx = tw.weather, r3 = (v) => Math.round(v * 1000) / 1000;
const rows = {};
wx.autoRogues = false;   // measure the sea itself; tests/wx/rogue.js covers the rogue waves
for (const kind of ['calm', 'breezy', 'squall', 'storm', 'fog']) {
  b.position.set(600, 0, -900); b.heading = 2.4; b.speed = 0;
  wx.force(kind, { instant: true }); tw.advance(15);
  let n = 0, h2 = 0, hmax = 0, heel = 0, heelMax = 0, roll2 = 0, pitch2 = 0, heave2 = 0, spd = 0, wind = 0, y0 = 0;
  for (let i = 0; i < 600; i++) {
    tw.advance(0.1);
    // sea: sample the surface at 9 fixed points around the boat
    for (let k = 0; k < 9; k++) { const h = tw.ocean.heightAt(b.position.x + (k % 3 - 1) * 40, b.position.z + (Math.floor(k / 3) - 1) * 40, tw.clock.t); h2 += h * h; hmax = Math.max(hmax, Math.abs(h)); n++; }
    heel += Math.abs(b.heel); heelMax = Math.max(heelMax, Math.abs(b.heel));
    roll2 += b.group.rotation.z ** 2; pitch2 += b.group.rotation.x ** 2; heave2 += b.position.y ** 2; spd += b.speed; wind += tw.ocean.wind.speed;
  }
  rows[kind] = { windMs: r3(wind / 600), seaRmsM: r3(Math.sqrt(h2 / n)), seaMaxM: r3(hmax), sigWaveHeightM: r3(4 * Math.sqrt(h2 / n)),
    boatKn: r3(spd / 600 * 1.944), heelMeanRad: r3(heel / 600), heelMaxRad: r3(heelMax), rollRmsRad: r3(Math.sqrt(roll2 / 600)), pitchRmsRad: r3(Math.sqrt(pitch2 / 600)), heaveRmsM: r3(Math.sqrt(heave2 / 600)),
    st: { rain: r3(wx.state.rain), fog: r3(wx.state.fog), cloud: r3(wx.state.cloud), wave: r3(wx.state.wave), kind: wx.state.kind } };
}
// Build-up: from calm, force a storm without `instant` and watch it come in.
wx.force('calm', { instant: true }); tw.advance(1); wx.force('storm');
const build = [];
for (let s = 0; s <= 240; s += 30) { build.push([s, r3(tw.ocean.wind.speed), r3(wx.state.wave), r3(wx.state.rain), r3(wx.state.cloud), wx.state.kind]); tw.advance(30); }
// Largest wind change in any one second while it builds (smoothness).
wx.force('calm', { instant: true }); tw.advance(1); wx.force('storm', { veer: 0.8 });
let dMax = 0, dDir = 0, ps = tw.ocean.wind.speed, pd = tw.ocean.wind.dir;
for (let s = 0; s < 200; s++) { tw.advance(1); dMax = Math.max(dMax, Math.abs(tw.ocean.wind.speed - ps)); dDir = Math.max(dDir, Math.abs(tw.ocean.wind.dir - pd)); ps = tw.ocean.wind.speed; pd = tw.ocean.wind.dir; }
wx.force(null); wx.autoRogues = true;
return { rows, build, maxWindStepPerSecond: r3(dMax), maxDirStepPerSecondRad: r3(dDir), snapshotBytes: JSON.stringify(wx.snapshot()).length };
