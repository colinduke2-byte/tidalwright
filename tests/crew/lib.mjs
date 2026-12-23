// Shared helpers for the crew tests: pages of one browser context, stepped in lockstep on simulation time.
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
// Run it through the routing hook (no web server): node --import ./tests/zone/on-index.mjs tests/crew/coop.mjs
// index-crew.html carries the fake network (fnet=), so the hook must keep that page instead of sending it to index.html.
// That page is not a file in the repo: it is made from index.html every time a page asks for it (crewPage below), so it can
// never fall behind index.html.
process.env.TW_KEEP_PAGE ??= '1';
import { readFileSync } from 'node:fs';
const INDEX = new URL('../../index.html', import.meta.url);
const NET_LINE = /^const net = await (createNet\(\{.*\}\));/gm;   // (whatever index.html hands it: the real net below is made with the same)
// index.html with tests/crew/fakenet.js in place of net.js when the URL has fnet=host|guest (peer, name, pal, lag, jit, loss, seed);
// without fnet= it is the real net, as in index.html (realnet.mjs uses net=local). Throws if index.html no longer has the line it patches.
export function crewPage() {
  const html = readFileSync(INDEX, 'utf8');
  const lines = [...html.matchAll(NET_LINE)];
  if (lines.length !== 1) throw new Error(`index.html has ${lines.length} lines like "const net = await createNet({ ... });" where one is wanted, so index-crew.html cannot be made from it; update NET_LINE in tests/crew/lib.mjs`);
  const fake = `const net = await (async () => {
  const fq = new URLSearchParams(location.search), role = fq.get('fnet');
  if (role !== 'host' && role !== 'guest') return ${lines[0][1]};
  const { createFakeNet } = await import('./tests/crew/fakenet.js'), n = (k, d) => (fq.has(k) ? Number(fq.get(k)) : d);
  const fn = createFakeNet({ role, peer: fq.get('peer') || 'A', name: fq.get('name') || undefined, pal: fq.get('pal') || undefined, lag: n('lag', 0), jit: n('jit', 0), loss: n('loss', 0), seed: n('seed', 1) });
  // what the lobby and the rest of the game read from the real net and the test stand-in leaves out
  fn.ready ??= Promise.resolve(true); fn.invites ??= null; fn.myName ??= fq.get('name') || fq.get('peer') || 'A'; fn.myPal ??= fq.get('pal') || 'islander'; fn.code ??= null; fn.connected ??= true;
  return fn;
})();`;
  return html.replace(lines[0][0], () => fake);
}
export const PORT = Number(process.env.PORT) || 8772, H = 1 / 30;
export async function launch() {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 } });
  const errors = [];
  await ctx.route(/\/index-crew\.html(\?|$)/, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: crewPage() }));
  async function open(query, tag) {
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag}: ${m.text()}`); });
    p.on('pageerror', (e) => errors.push(`${tag}: ${e}`));
    await p.addInitScript(() => { try { localStorage.clear(); } catch (e) { /* */ } });
    await p.goto(`http://127.0.0.1:${PORT}/index-crew.html?play=1&${query}`, { timeout: 120000 });
    await p.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: Number(process.env.TW_LOAD_MS) || 240000 });   // (the game takes 25 s to load alone and several times that on the shared machine)
    await p.evaluate(() => { const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.cam.debug.forceFallback?.();   // (no pointer lock: the first click would be spent on asking for it, and nothing cast or thrown)
      if (tw.state.g.activities) tw.state.g.activities.potsOwned = 0;   // (no pot aboard: with one, E on the side deck sets it over the side before it steps ashore or jumps in)
      tw.sample = () => { const b = tw.boat, pl = tw.player; return { t: tw.clock.t, x: b.position.x, z: b.position.z, y: b.position.y, h: b.heading, spd: b.speed, sheet: b.sheet, hoist: b.hoist,
        mode: pl.mode, seat: tw.crew.mySeat, px: pl.position.x, py: pl.position.y, pz: pl.position.z, prompt: pl.prompt, msg: pl.message, seats: { ...tw.crew.seats }, net: tw.net ? tw.net.mode : 'none' }; };
      // the player's place in boat space, from the boat's full transform (heave, pitch, roll and heading)
      tw.local = () => { tw.boat.group.updateMatrixWorld(true); const v = tw.player.position.clone(); tw.boat.group.worldToLocal(v); return [v.x, v.y, v.z]; };
    });
    return p;
  }
  return { browser, ctx, open, errors };
}
// Advance all pages n steps in lockstep; fn(k, samples[]) is called after each step when given.
export async function run(pages, seconds, fn) {
  const n = Math.round(seconds / H);
  for (let k = 0; k < n; k++) {
    const out = [];
    for (const p of pages) out.push(await p.evaluate(fn ? () => { window.__tw.advance(1 / 30); return window.__tw.sample(); } : () => { window.__tw.advance(1 / 30); }));
    if (fn) fn(k, out);
  }
}
// after E beside her: she goes round to the ladder, up it and along the deck to her place, which takes some seconds. Up to `most` s.
export async function aboard(p, pages, most = 20) {
  let t = 0; await run(pages, 0.5);
  for (; t < most && await p.evaluate(() => !/^(crew|helm)$/.test(window.__tw.player.mode)); t += 0.5) await run(pages, 0.5);
  const T = await p.evaluate(() => { const T = window.__tw.player.debug?.st?.transit; return T ? [T.kind, +T.t.toFixed(1), +T.dur.toFixed(1)] : null; });
  if (T || t >= most) console.log(`  not aboard after ${t + 0.5} s: ${JSON.stringify(T)}`);
}
export const press = (p, key) => p.evaluate((k) => window.__tw.pressed.add(k), key);
export const hold = (p, key) => p.evaluate((k) => window.__tw.keys.add(k), key);
export const lift = (p, key) => p.evaluate((k) => window.__tw.keys.delete(k), key);
export const sample = (p) => p.evaluate(() => window.__tw.sample());
export const wrapPi = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
export const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
export const max = (a) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const f = (v, d = 3) => (typeof v === 'number' ? +v.toFixed(d) : v);
