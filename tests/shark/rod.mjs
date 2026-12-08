// node tests/shark/rod.mjs : a shark takes a fish that fights too long on the rod; a fish landed quickly is safe.
import { open } from './lib.mjs';
const h = await open();
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) { fails++; process.exitCode = 1; } };
await h.page.waitForFunction(() => !!__tw.fishing, null, { timeout: 60000 });
await h.ev(() => { __tw.freeze = true; __tw.noRender = !window.__shots; });
const w = await h.findWater(3250, -3240, 15, 60);
const r = await h.ev((w) => { const T = __tw, S = T.sharks, f = T.fishing;
  T.boat.position.set(w.x, 0, w.z); T.boat.speed = 0; T.player.setMode('helm'); T.player.tool = 'rod'; T.cam.reset(T.boat.heading); T.cam.settle(); T.advance(1);
  S.debug.clear(); S.debug.G.censusT = 1e9;
  const a = S.debug.spawn('tiger', 30, 1); 
  f.debug.force('fight'); T.advance(1 / 30, 1 / 30);
  const F = f.debug.fight, log = [], fish = f.debug.fish;
  if (a.state !== 'hunt') { S.debug.force(a, 'hunt'); a.huntT = 0; }
  let t = 0, tookAt = -1, finAt = -1, minY = -9;
  for (let i = 0; i < 30 * 60; i++) { f.debug.tensionPin = 0.5; T.advance(1 / 30, 1 / 30); t += 1 / 30;
    const d = Math.hypot(a.x - F.x, a.z - F.z); if (d < 8 && finAt < 0) finAt = t; if (d < 8) minY = Math.max(minY, a.y);
    if (i % 60 === 0) log.push([+t.toFixed(0), a.state, +d.toFixed(1), +a.huntT.toFixed(1), f.debug.rawState, T.state.paused, T.menu.isOpen, T.inv.isOpen, T.market.isOpen, T.journal.isOpen, +T.clock.t.toFixed(0)].join(' '));
    if (S.counts.rodSteals && tookAt < 0) { tookAt = t; break; } if (f.debug.rawState !== 'fight' && f.debug.rawState !== 'gaff') { log.push('fight ended: ' + f.debug.rawState + ' ' + f.debug.lastEnd); break; } }
  return { fish, tookAt, finAt, minY, state: f.debug.rawState, lastEnd: f.debug.lastEnd, shark: a.state, log, bag: T.state.g.bag.length, hold: T.state.g.hold.length, msgs: document.body.innerText.match(/[^\n]*shark[^\n]*/gi) };
}, w);
ok('the shark shows up at the fish first, fin near the surface', r.finAt > 0 && r.tookAt - r.finAt >= 8 && r.minY > -1.2, `circling from ${r.finAt.toFixed(1)} s, top of its swim ${r.minY.toFixed(2)} m`);
ok('it takes the fish after circling it', r.tookAt > 0 && r.lastEnd === 'shark' && r.bag === 0 && r.hold === 0, `taken at ${r.tookAt.toFixed(1)} s; fishing state ${r.state}; ${JSON.stringify(r.msgs)} ${r.tookAt < 0 ? r.log.join(' | ') : ''}`);
if (process.argv[2] === 'shots') { await h.ev(() => { __tw.noRender = false; }); }
console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
