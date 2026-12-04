// node tests/wreck/stream.mjs : sail into the wreck field, through it and away again in fixed steps; reports the longest
// single wrecks.update() (the build is spread over frames), how many frames each build took, and that far wrecks are dropped.
import { open } from '../zone/harness.mjs';
const h = await open('index-wreck.html', 'play=1&hour=11');
const r = await h.ev(() => {
  __tw.freeze = true; __tw.advance(0.5);
  const steps = [], W = __tw.wrecks, out = { frames: 0, builds: {}, maxUpdateMs: 0, maxStepMs: 0, liveMax: 0 };
  const path = [[2400, -3200], [3300, -3200], [3100, -2700], [2850, -3100], [3150, -3460], [1500, -3200]];
  __tw.player.setMode('helm');
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az);
    for (let d = 0; d < L; d += 8) {   // 8 m a frame (a fast boat at 30 fps is ~0.4 m: this is harsher)
      const x = ax + (bx - ax) * d / L, z = az + (bz - az) * d / L; __tw.boat.position.set(x, 0, z);
      W.stats.lastStepMs = -1; const t0 = performance.now(); __tw.advance(1 / 30); const ms = performance.now() - t0;
      out.frames++; const b = W.stats.building; if (b) out.builds[b] = (out.builds[b] || 0) + 1;
      out.maxStepMs = Math.max(out.maxStepMs, ms); if (W.stats.lastStepMs >= 0) { steps.push(W.stats.lastStepMs); if (W.stats.lastStepMs > 6) (out.slow ||= []).push(W.stats.lastStepAt + ' ' + W.stats.lastStepMs.toFixed(0)); } out.liveMax = Math.max(out.liveMax, W.stats.live);
    }
  }
  out.maxUpdateMs = +W.stats.maxStepMs.toFixed(2); out.at = W.stats.maxStepAt; out.finishMs = +W.stats.maxFinishMs.toFixed(1); out.maxStepMs = +out.maxStepMs.toFixed(1);
  steps.sort((a, b) => a - b); out.buildSteps = steps.length; out.stepMedianMs = +steps[steps.length >> 1].toFixed(2); out.stepP90Ms = +steps[Math.floor(steps.length * 0.9)].toFixed(2); out.stepsOver6ms = steps.filter((v) => v > 6).length; out.liveAtEnd = W.stats.live; out.fish = W.stats.fish;
  return out;
});
console.log(JSON.stringify(r));
console.log(h.errors.length ? h.errors.slice(0, 20).join('\n') : 'no console errors');
await h.close();
// steady state at the perf view 'wreck-dive' once everything near is built: time wrecks.update and the whole step
const h2 = await open('index-wreck.html', 'play=1&hour=11');
const s = await h2.ev(() => {
  __tw.freeze = true; __tw.advance(0.5); __twTeleport(3224, -3244, 'dive', -14, 1.6); __tw.advance(2); __tw.wrecks.buildNow(3224, -3244, 700);
  for (let i = 0; i < 300 && __tw.wrecks.stats.building; i++) __tw.advance(1 / 30);
  __tw.advance(1);
  const W = __tw.wrecks, P = __tw.player.position.clone();
  let t0 = performance.now(); for (let i = 0; i < 60; i++) { __tw.player.position.copy(P); __tw.advance(1 / 30); } const step = (performance.now() - t0) / 60;
  t0 = performance.now(); for (let i = 0; i < 300; i++) W.update(1 / 30, __tw.clock.t + i / 30, P); const upd = (performance.now() - t0) / 300;
  t0 = performance.now(); const q = P.clone(); for (let i = 0; i < 300; i++) { q.copy(P); __tw.world.reefCollide(q, 0.45); } const col = (performance.now() - t0) / 300;
  return { stepMs: +step.toFixed(2), wrecksUpdateMs: +upd.toFixed(3), reefCollideMs: +col.toFixed(3), live: W.stats.live, building: W.stats.building, fish: W.stats.fish, secs: W.sections.filter((x) => x.state === 'live').map((x) => x.id).join(',') };
});
console.log('steady', JSON.stringify(s));
console.log(h2.errors.length ? h2.errors.slice(0, 20).join('\n') : 'no console errors');
await h2.close();
