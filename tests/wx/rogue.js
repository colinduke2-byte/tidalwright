// Rogue wave: warning, timing, the boat's ride over it, and the knock calls (run with FREEZE=1).
const tw = __tw, b = tw.boat, wx = tw.weather, r3 = (v) => Math.round(v * 1000) / 1000;
b.position.set(600, 0, -900); b.heading = 2.4;
wx.force("storm", { instant: true }); tw.advance(10);
const calls = [], ev = []; let t0 = 0;
const hadKnock = typeof b.knock === 'function', hadOver = typeof tw.player.knockOverboard === 'function';
const k0 = b.knock, o0 = tw.player.knockOverboard;
b.knock = function (dx, dz, s) { calls.push(['boat.knock', r3(tw.clock.t - t0), r3(dx), r3(dz), r3(s)]); return k0 && k0.apply(this, arguments); };
tw.player.knockOverboard = function (dx, dz) { calls.push(['player.knockOverboard', r3(tw.clock.t - t0), r3(dx), r3(dz)]); return o0 && o0.apply(this, arguments); };
wx.onWave((e) => ev.push([e.phase, r3(tw.clock.t - t0), r3(e.strength), r3(e.eta)]));
// baseline motion for 15 s, then the wave
let base = { y: 0, pitch: 0, roll: 0 };
for (let i = 0; i < 120; i++) { tw.advance(0.1); base.y = Math.max(base.y, b.position.y); base.pitch = Math.max(base.pitch, Math.abs(b.group.rotation.x)); base.roll = Math.max(base.roll, Math.abs(b.group.rotation.z)); }
t0 = tw.clock.t;
const ok = wx.rogue({ offset: 0, amp: 4 });
let msgAt = null, peak = { y: -9, pitch: 0, roll: 0, rogueH: 0 }, shot = null;
for (let i = 0; i < 160; i++) {
  tw.advance(0.1);
  if (msgAt == null && tw.player.message === 'Big wave coming. Hold on!') msgAt = r3(tw.clock.t - t0);
  peak.y = Math.max(peak.y, b.position.y); peak.pitch = Math.max(peak.pitch, Math.abs(b.group.rotation.x)); peak.roll = Math.max(peak.roll, Math.abs(b.group.rotation.z));
  peak.rogueH = Math.max(peak.rogueH, tw.ocean.rogueAt(b.position.x, b.position.z, tw.clock.t));
  if (window.__shotAt && !shot && tw.clock.t - t0 >= window.__shotAt) break;
}
return { spawned: ok, hadKnock, hadOver, messageAtS: msgAt, events: ev, calls, mode: tw.player.mode,
  baseline12s: { y: r3(base.y), pitch: r3(base.pitch), roll: r3(base.roll) }, withRogue: { y: r3(peak.y), pitch: r3(peak.pitch), roll: r3(peak.roll), rogueHeightAtBoat: r3(peak.rogueH) },
  snapshotBytes: JSON.stringify(wx.snapshot()).length, snap: JSON.stringify(wx.snapshot()) };
