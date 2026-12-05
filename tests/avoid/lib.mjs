// Shared helpers for the avoidance tests. Run through the routing hook: node --import ./tests/zone/on-index.mjs tests/avoid/<test>.mjs
import { open as zopen, ROOT } from '../zone/harness.mjs';
import { readFileSync, mkdirSync } from 'fs';
import { join } from 'path';
export const OUT = join(ROOT, 'p4shots/avoid/');
mkdirSync(OUT, { recursive: true });
export async function open(query = 'play=1&hour=10&mute=1') {
  const h = await zopen('index.html', query, { width: 1280, height: 720 });
  await h.page.evaluate(readFileSync(join(ROOT, 'tests/avoid/scan.js'), 'utf8'));
  /** Make Math.random repeatable (same seed, same animals), so before and after runs see the same encounters. */
  h.seed = (n) => h.page.evaluate((n) => { let a = n >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let r = Math.imul(a ^ (a >>> 15), a | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; }, n);
  await h.page.evaluate(() => { __tw.freeze = true; __tw.life.fixedBudget = true; });   // (sealife streams by count, not by time: off and on runs see the same animals)   // the simulation runs only through advance(): repeatable, whatever the machine load
  h.adv = (s) => h.page.evaluate((s) => __tw.advance(s), s);
  h.shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); };
  h.findWater = (x, z, depth, r = 400) => h.page.evaluate(([x, z, depth, r]) => {
    let best = null, bd = 1e9;
    for (let d = 0; d <= r; d += 20) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, g = __tw.world.groundAt(px, pz); const e = Math.abs(-g - depth) + d * 0.002; if (e < bd) { bd = e; best = { x: px, z: pz, g }; } }
    return best;
  }, [x, z, depth, r]);
  /** Run `secs` of simulation in 1/30 s steps, scanning after each; returns the merged worst numbers. `hook(step, t)` runs before each step. */
  h.measure = (secs, hookSrc = null, opts = {}) => h.page.evaluate(([secs, hookSrc, opts]) => {
    const hook = hookSrc ? new Function('return ' + hookSrc)() : null, acc = {}, tr = opts.trace ? new Function('return ' + opts.trace)() : null; acc.trace = []; const n = Math.round(secs * 30), every = opts.every || 1;
    const pr = window.__avmPaired; if (pr) window.__avmRaw ??= {};
    for (let i = 0; i < n; i++) { if (hook) hook(i, i / 30); __tw.advance(1 / 30); if (i % every === 0) { const sc = window.__avm.scan({ ...opts, names: true }); window.__avm.merge(acc, sc); if (pr) window.__avm.merge(window.__avmRaw, window.__avm.scan({ ...opts, raw: true })); if (tr) { const line = tr(sc, i / 30); if (line && acc.trace.length < 200) acc.trace.push(line); } } }
    return acc;
  }, [secs, hookSrc, opts]);
  return h;
}
export function table(title, acc, keys = null) {
  console.log(`\n== ${title}  (frames ${acc.frames}, most animals in view ${acc.maxN})`);
  const rows = Object.entries(acc.cat || {}).filter(([k, v]) => (!keys || keys.test(k)) && (v.pen > 0.02 || /boat|chain/.test(k))).sort((a, b) => b[1].pen - a[1].pen);
  for (const [k, v] of rows) console.log(`  ${k.padEnd(16)} worst ${v.pen.toFixed(2).padStart(6)} m  (${(v.frac * 100).toFixed(0)}% of body)  frames>2cm ${String(v.frames).padStart(4)}  ${v.info}`);
  if (!rows.length) console.log('  no overlap');
}
