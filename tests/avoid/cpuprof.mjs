// Browser CPU profile of the game step at the helm (or diving the home reef with 'reef'): self time by function, avoid.js lines.
//   node --import ./tests/zone/on-index.mjs tests/avoid/cpuprof.mjs [helm|reef] [frames=300]
import { open } from './lib.mjs';
const where = process.argv[2] || 'helm', N = +(process.argv[3] || 300);
const h = await open('play=1&hour=10&mute=1'); await h.seed(5);
await h.page.evaluate((where) => { const T = __tw; if (where === 'reef') { T.encounters.stop(); T.player.setMode('dive', { x: 60, z: -84, y: -6 }); T.advance(20); } else T.player.setMode('helm'); T.advance(8); }, where);
const cdp = await h.page.context().newCDPSession(h.page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 100 }); await cdp.send('Profiler.start');
await h.page.evaluate((N) => { for (let i = 0; i < N; i++) __tw.advance(1 / 60); }, N);
const { profile: p } = await cdp.send('Profiler.stop');
const dt = {}; for (let i = 0; i < p.samples.length; i++) dt[p.samples[i]] = (dt[p.samples[i]] || 0) + (p.timeDeltas[i] || 0);
const self = {}; let tot = 0, av = 0;
for (const n of p.nodes) { const t = dt[n.id] || 0; tot += t; const cf = n.callFrame, f = cf.url.split('/').pop(); if (f === 'avoid.js') av += t; const k = cf.functionName + ' ' + f + ':' + (cf.lineNumber + 1); self[k] = (self[k] || 0) + t; }
console.log(`${where}: ${N} frames, total sampled ${(tot / 1000 / N).toFixed(2)} ms/frame, avoid.js self ${(av / 1000 / N).toFixed(2)} ms/frame`);
for (const [k, v] of Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(((v / 1000 / N).toFixed(3) + ' ms').padStart(10) + '  ' + k);
await h.close();
