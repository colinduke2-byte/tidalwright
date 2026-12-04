// Island build slices (Phase 4 performance pass): node tests/perf/chunks.mjs [island id,...]
// Loads each island by sailing into range and times every slice of its build generator (islands/<kind>.js through
// world.js Islands.step). Prints the slowest slices with the label the generator yielded after them. Run it on a quiet
// machine: a slice is wall time.
import { open } from '../zone/harness.mjs';
const only = (process.argv[2] || '').split(',').filter(Boolean);
const h = await open('index.html', 'play=1&hour=11');
const ids = await h.ev(async () => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.advance(0.5); const { ISLANDS } = await import('/atlas.js'); return ISLANDS.filter((I) => I.kind !== 'home').map((I) => [I.id, I.x, I.z, I.r]); });
for (const [id, x, z, r] of ids) {
  if (only.length && !only.includes(id)) continue;
  const res = await h.ev(([id, x, z, r]) => {
    const tw = window.__tw, IS = tw.world._islands, E = IS.list.find((e) => e.I.id === id), log = [];
    const start = IS.start.bind(IS);
    IS.start = (e) => { start(e); if (e.gen) { const g = e.gen; let last = 'start'; e.gen = { next() { const t0 = performance.now(), s = g.next(), ms = performance.now() - t0; log.push([ms, `${last} -> ${s.done ? 'done' : s.value ?? '?'}`]); last = s.done ? 'done' : s.value ?? '?'; return s; } }; } };
    // the callbacks other modules registered with world.onIslandLoad run in the step that finishes the island
    const fns = IS.loadFns.slice(), cb = [];
    fns.forEach((fn, i) => { IS.loadFns[i] = (rec) => { const t0 = performance.now(); fn(rec); cb.push([performance.now() - t0, String(fn).replace(/\s+/g, ' ').slice(0, 90)]); }; });
    const fin = IS.finish.bind(IS); let finMs = 0; IS.finish = (e, r) => { const t0 = performance.now(); fin(e, r); finMs = performance.now() - t0; };
    tw.boat.position.set(x + r + 900, 0, z); tw.player.setMode('helm');
    let n = 0; while (E.state !== 'loaded' && E.state !== 'failed' && n++ < 3000) tw.advance(1 / 30, 1 / 30);
    IS.start = start; IS.finish = fin; fns.forEach((fn, i) => { IS.loadFns[i] = fn; });
    cb.sort((a, b) => b[0] - a[0]);
    log.sort((a, b) => b[0] - a[0]);
    return { state: E.state, slices: log.length, total: log.reduce((a, b) => a + b[0], 0), over8: log.filter((l) => l[0] > 8).length, top: log.slice(0, 4).map((l) => `${l[0].toFixed(1)} ms ${l[1]}`), finMs, cb: cb.slice(0, 4).filter((c) => c[0] > 1).map((c) => `${c[0].toFixed(1)} ms ${c[1]}`) };
  }, [id, x, z, r]);
  console.log(`${id.padEnd(10)} ${res.state}  ${res.slices} slices, ${res.total.toFixed(0)} ms in all, ${res.over8} over 8 ms`);
  for (const t of res.top) console.log('     ' + t);
  console.log(`     finishing step ${res.finMs.toFixed(1)} ms` + (res.cb.length ? ', load callbacks:' : '')); for (const t of res.cb) console.log('       ' + t);
}
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
await h.close();
