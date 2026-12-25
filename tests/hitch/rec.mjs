// Records every frame of a run of the page in node (page.mjs) and says what the long ones were doing: each frame's processor ms over the
// running median, with the build ledger's takers, the systems' update times, uploads, new programs, garbage collections, and the heaviest
// path of the V8 profile's samples inside that frame.
import { Session } from 'node:inspector';
import { PerformanceObserver } from 'node:perf_hooks';
import { wallNow } from './clock.mjs';
const hr = () => Number(process.hrtime.bigint() / 1000n);
// every single build step (one next() of the outermost generator: what no ledger can cut) of `min` ms or more, for report()'s list of steps
const STEPS = []; let gen = 0, where = () => '';
export function watchSteps(min = 4) {
  const P = Object.getPrototypeOf(Object.getPrototypeOf((function* () {})())), nx = P.next, now = performance.now;
  // GAP=1: not the whole step, which is mostly the time it was given, but each stretch between two looks at the clock: what cannot be cut
  const gap = !!process.env.GAP; let last = 0, hLast = 0; if (gap) performance.now = () => { const t = now(); if (gen) { if (t - last >= min) STEPS.push({ d: t - last, h0: hLast, h1: hr(), at: where() }); hLast = hr(); return last = now(); } return t; };
  P.next = function (v) {
    if (gen) return nx.call(this, v); gen = 1; const t = now(), h0 = hr(); last = t; hLast = h0;
    try { return nx.call(this, v); } finally { gen = 0; const t1 = now(), d = gap ? t1 - last : t1 - t; if (d >= min) STEPS.push({ d, h0: gap ? hLast : h0, h1: hr(), at: where() }); } };
}
export async function recorder(page, { profile = true, over = 3 } = {}) {
  const { tw } = page, FB = tw.frameBudget, rows = [], gcs = [], sys = {};
  new PerformanceObserver((l) => { for (const e of l.getEntries()) gcs.push({ at: e.startTime, d: e.duration, k: e.detail?.kind }); }).observe({ entryTypes: ['gc'] });
  for (const k of Object.keys(tw)) {
    const d = Object.getOwnPropertyDescriptor(tw, k), o = d && d.value; if (!o || typeof o !== 'object') continue;
    for (const m of ['update', 'updateCorals', 'prepass', 'render']) { const pd = Object.getOwnPropertyDescriptor(o, m), f = o[m]; if (typeof f !== 'function' || f.__w || (pd && !('value' in pd))) continue;
      const g = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { sys[k] = (sys[k] || 0) + performance.now() - t; } }; g.__w = 1; try { o[m] = g; } catch { /* frozen */ } }
  }
  let S = null; const post = (m, p) => new Promise((r, j) => S.post(m, p, (e, v) => (e ? j(e) : r(v))));
  if (profile) { S = new Session(); S.connect(); await post('Profiler.enable'); await post('Profiler.setSamplingInterval', { interval: 400 }); await post('Profiler.start'); }
  let leg = '', med = 0; where = () => `${leg || 'start'} #${rows.length}`;
  return {
    rows, leg(n) { leg = n; },
    async frame(ms) {
      for (const k in sys) sys[k] = 0; const b0 = page.gl.bytes, p0 = page.gl.programs, h0 = hr(), w0 = wallNow(), d = page.frame(ms), h1 = hr(), w1 = wallNow();
      const last = rows.slice(-60).map((r) => r.d).sort((a, b) => a - b); med = last.length ? last[last.length >> 1] : d;
      const r = { n: rows.length, leg, d, over: d - med, h0, h1, w0, w1, kb: (page.gl.bytes - b0) >> 10, prog: page.gl.programs - p0 };
      if (r.over > over) { r.sys = Object.entries(sys).sort((a, b) => b[1] - a[1]).slice(0, 4).filter((e) => e[1] > 1).map(([k, v]) => k + ' ' + v.toFixed(1));
        r.led = Object.values(FB.stats.takers).filter((T) => T.frame === FB.stats.frame && T.spent > 0.7).sort((a, b) => b.spent - a.spent).slice(0, 4).map((T) => T.name + ' ' + T.spent.toFixed(1)); }
      if (page.gl.bigs.length) {   // (what was sent to the card in one piece of 400 kB or more, and by which mesh)
        const L = page.gl.bigs.splice(0), names = new Map(); tw.scene.traverse((o) => { const g = o.geometry; if (!g) return; for (const [k, a] of [...Object.entries(g.attributes), ['index', g.index], ['instances', o.instanceMatrix]]) if (a) names.set(a.isInterleavedBufferAttribute ? a.data.array : a.array, `${o.name || o.parent?.name || o.type}.${k}`); });
        r.up = L.map(({ a, z, st }) => `${names.get(a) || '?'} ${(z / 1048576).toFixed(1)}${st ? ` {${st}}` : ''}`).slice(0, 8); r.upMB = L.reduce((q, { z }) => q + z, 0) / 1048576; }
      rows.push(r); if (rows.length % 4 === 0) await page.settle(); return d;
    },
    async report({ top = 30, min = over, tree = 0 } = {}) {
      let prof = null; if (S) { prof = (await post('Profiler.stop')).profile; S.disconnect(); }
      const trees = [], H = rows.filter((r) => r.over > min && r.n > 5).sort((a, b) => b.over - a.over), out = [];
      if (prof) {
        const N = new Map(prof.nodes.map((q) => [q.id, q])); for (const q of prof.nodes) for (const c of q.children || []) N.get(c).up = q;
        const T = []; let t = prof.startTime; prof.timeDeltas.forEach((d) => { t += d; T.push(t); });
        const lo = (x) => { let a = 0, b = T.length; while (a < b) { const m = (a + b) >> 1; if (T[m] < x) a = m + 1; else b = m; } return a; };
        const nm = (q) => { const c = q.callFrame, f = c.url.split('/').pop().replace(/^\.page.*/, 'index.html'); return (c.functionName || '(anon)') + (f ? `@${f}:${c.lineNumber + 1}` : ''); };
        const paths = (a, b) => { const root = { n: 0, k: new Map() }; for (let i = lo(a); i < T.length && T[i] < b; i++) { const st = []; for (let q = N.get(prof.samples[i]); q && q.up; q = q.up) st.push(nm(q)); let w = root; w.n++; for (const s of st.reverse()) { let c = w.k.get(s); if (!c) w.k.set(s, c = { n: 0, k: new Map() }); c.n++; w = c; } } return root; };
        const gens = new Map(); for (const r of STEPS) {   // (a step without its garbage collections, named by its heaviest path; the worst of each name)
          const w0 = paths(r.h0, r.h1); let w = w0, gc = 0; const P = []; for (const [s, c] of w0.k) if (/garbage/.test(s)) gc += c.n; const all = Math.max(1, w0.n); w0.n -= gc; w0.k.delete('(garbage collector)');
          while (w.k.size) { const [s, c] = [...w.k].sort((a, b) => b[1].n - a[1].n)[0]; if (c.n < w0.n * 0.45) break; P.push(s); w = c; } const i = P.findIndex((s) => /nx|next@rec|P\.next/.test(s)), q = P.slice(i + 1).filter((s) => !/rec.mjs|page.mjs|route.mjs|^step@index|drawFrame@|^\(anon\)@index|runMicro|^frame@|^drive@/.test(s)), k = q.slice(-5).join(' > '), d = r.d * (all - gc) / all;
          const o = gens.get(k) || { n: 0, w: 0, over: 0, gc: 0 }; o.n++; if (d > 6) o.over++; if (d > o.w) { o.w = d; o.gc = r.d - d; o.at = r.at; } gens.set(k, o); }
        if (STEPS.length) trees.push('single steps:\n' + [...gens].filter(([, o]) => o.w > (process.env.GAP ? 2 : 4)).sort((a, b) => b[1].w - a[1].w).slice(0, 90).map(([k, o]) => `  ${o.w.toFixed(1)} ms${o.gc > 1 ? ` (+gc ${o.gc.toFixed(1)})` : ''} x${o.n}, over 6: ${o.over}  [${o.at}] ${k}`).join('\n'));
        for (const r of H.slice(0, tree)) {   // (the whole call tree of the longest: every branch of 2.5 % or more of the frame)
          const w0 = paths(r.h0, r.h1), L = [`tree of #${r.n} (${r.d.toFixed(1)} ms)`]; const go = (w, d) => { for (const [s, c] of [...w.k].sort((a, b) => b[1].n - a[1].n)) { if (c.n < w0.n * 0.025) break; const skip = /^(frame|drive|wait)@|rec.mjs|page.mjs|route.mjs|continue.mjs|processT|^runMicro|runNextTicks/.test(s); if (!skip) L.push(' '.repeat(d * 2 + 2) + `${(c.n / w0.n * r.d).toFixed(1)} ${s}`); go(c, skip ? d : d + 1); } }; go(w0, 0); trees.push(L.join('\n'));
        }
        for (const r of H.slice(0, top)) { const w0 = paths(r.h0, r.h1); let w = w0; const P = []; while (w.k.size) { const [s, c] = [...w.k].sort((a, b) => b[1].n - a[1].n)[0]; if (c.n < w0.n * 0.3) break; P.push(`${s} ${(c.n / w0.n * 100) | 0}%`); w = c; } r.path = P.filter((s) => !/index.html:|^(frame|drive)|rec.mjs|page.mjs|route.mjs|processTicks|^g@|^runMicro/.test(s)).slice(0, 9); }
      }
      for (const r of H) { const g = gcs.filter((g) => g.at >= r.w0 - 0.5 && g.at < r.w1); r.gc = g.map((q) => `${q.k === 1 ? 'young' : q.k === 4 ? 'full' : 'step'} ${q.d.toFixed(1)}`).join(' '); }
      for (const r of H.slice(0, top)) out.push(`+${r.over.toFixed(1)} ms (${r.d.toFixed(1)}) ${r.leg} #${r.n}${r.prog ? ` prog+${r.prog}` : ''} ${r.kb > 300 ? r.kb + ' kB up ' : ''}${r.gc ? `gc ${r.gc} ` : ''}| led ${r.led.join(', ') || '-'} | sys ${r.sys.join(', ')}\n        ${(r.path || []).join(' > ')}`);
      trees.push('largest uploads in a frame (MB in pieces of 0.4 or more):\n' + rows.filter((r) => r.upMB > 1).sort((a, b) => b.upMB - a.upMB).slice(0, 14).map((r) => `  ${r.upMB.toFixed(1)}  ${r.leg} #${r.n}  ${r.up.join(', ')}`).join('\n'));
      const legs = {}; for (const r of rows) { const L = legs[r.leg] ??= []; L.push(r); }
      for (const [k, L] of Object.entries(legs)) { const d = L.map((r) => r.d).sort((a, b) => a - b), q = (p) => d[Math.min(d.length - 1, d.length * p | 0)].toFixed(1); out.unshift(`${k.padEnd(12)} frames ${String(L.length).padStart(5)}  median ${q(0.5)}  p99 ${q(0.99)}  worst ${d.at(-1).toFixed(1)}  over median by 4+: ${L.filter((r) => r.over > 4).length}, 8+: ${L.filter((r) => r.over > 8).length}, 16+: ${L.filter((r) => r.over > 16).length}`); }
      return [...out, ...trees].join('\n');
    },
  };
}
