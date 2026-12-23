// Is the first frame at the new place drawn behind the black card? Every frame of a skipper's voyage from home to Gullhaven is written down: how black
// the card is as it starts, how long the frame's own work takes, where the boat is. The heavy frames after the jump must all lie under a card that is black.
//   node --import ./tests/perf/cost-init.mjs tests/perf2/travel-card.mjs [cliffs]      (a browser: through the browser lane)
const { open } = await import('../zone/harness.mjs');
const to = process.argv[2] || 'cliffs', h = await open('index.html', 'play=1&hour=11'), { page } = h;
await page.setViewportSize({ width: 960, height: 540 });
await page.waitForFunction(() => window.__tw && window.__tw.travel && window.__prewarm !== undefined || (window.__tw && window.__tw.travel && performance.now() > 60000), null, { timeout: 120000 });
await page.waitForTimeout(3000);
const go = await page.evaluate(async (to) => {
  const W = window.__tw, L = [], s = W.world.spawn; W.boat.restoreRig({ anchor: 0 }); W.boat.position.set(s.x, 0, s.z); W.boat.speed = 0; W.boat.restoreRig({ anchor: 1 }); W.player.setMode('helm');
  W.state.g.travel.routes[`cliffs~home`] = W.state.g.travel.routes[`home~cliffs`] = { km: 3.4, sec: 1000, n: 1 }; W.state.g.money = 9000;
  await new Promise((r) => setTimeout(r, 3000));
  const raf = window.requestAnimationFrame.bind(window), x0 = W.boat.position.x, t0 = performance.now(), info = W.renderer && W.renderer.info;
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(), e = document.querySelector('.twv-fade'), o = e ? +getComputedStyle(e).opacity : 0, there = Math.abs(W.boat.position.x - x0) > 300; f(t); L.push([Math.round(a - t0), Math.round(performance.now() - a), +o.toFixed(2), there ? 1 : 0, info ? info.programs.length : 0]); });
  const r = W.travel.skipperTo(to); if (!r.ok) return { r };
  const n0 = performance.now(); while (performance.now() - n0 < 70000) { await new Promise((q) => setTimeout(q, 50)); if (L.length && L[L.length - 1][3] && !document.querySelector('.twv-fade') && L.filter((q) => q[3] && q[2] === 0).length >= 6) break; }
  return { r, L };
}, to);
if (!go.L) { console.log(JSON.stringify(go.r)); process.exit(1); }
const at = go.L.findIndex((q) => q[3]), A = go.L.slice(at), under = A.filter((q) => q[2] >= 0.999), after = A.filter((q) => q[2] < 0.999);
console.log('frame start ms, work ms, card, there, programs'); for (const q of go.L.slice(Math.max(0, at - 4), at + 30)) console.log(q.join('  '));
const ok = A[0][2] >= 0.999 && under.length > 1; console.log(`${ok ? 'ok  ' : 'FAIL'} the first frame there (${A[0][1]} ms) is under the black card; ${under.length} frames under it, the longest ${Math.max(...under.map((q) => q[1]))} ms; after it lifts the longest is ${Math.max(...after.map((q) => q[1]))} ms`);
console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no errors'); await h.close(); process.exit(ok ? 0 : 1);
