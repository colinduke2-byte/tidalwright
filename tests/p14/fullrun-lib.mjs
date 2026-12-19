// The parts of tests/p14/fullrun.mjs that are not the route: the browser, the seeded page, the keys and the mouse, the
// frame and heap record, and the checkpoints a run can be started again from. See fullrun.mjs for how to run it.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, extname } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');
export const ROOT = new URL('../../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.css': 'text/css' };

/** Runs before the page's own scripts. Three things:
 *  1. The game is frozen and undrawn from its first frame (window.__tw.freeze and noRender are set as index.html assigns
 *     __tw), so the simulation only ever moves through __tw.advance, in fixed steps: the machine's speed decides nothing.
 *  2. Math.random is seeded, with one stream for the simulation (inside advance), one for the page's own frames (menus,
 *     sound) and one for everything else (clicks, loading), so the number of real frames drawn never shifts the
 *     simulation's numbers.
 *  3. Every simulation step is timed, one step at a time: __fr.F holds the longest, the count over 50 ms and the worst few. */
const initScript = ({ seed, store, memStore }) => `(() => {
  const mul = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = { sim: mul(${seed >>> 0}), frame: mul(${(seed ^ 0x85ebca6b) >>> 0}), event: mul(${(seed ^ 0x9e3779b9) >>> 0}) };
  let mode = 'event';
  Math.random = () => R[mode]();
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => { const m = mode; mode = 'frame'; try { cb(t); } finally { mode = m; } });
  Element.prototype.requestPointerLock = function () { return Promise.reject(new Error('no pointer lock in this run')); };
  ${memStore ? `{ const m = new Map(); const mem = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
    Object.defineProperty(window, 'localStorage', { get: () => mem, configurable: true }); }` : ''}
  ${store ? `try { if (!sessionStorage.getItem('__fr_seeded')) { const s = ${JSON.stringify(store)}; localStorage.clear(); for (const k of Object.keys(s)) localStorage.setItem(k, s[k]); sessionStorage.setItem('__fr_seeded', '1'); } } catch (e) {}` : `try { if (!sessionStorage.getItem('__fr_seeded')) { ${memStore ? '' : 'localStorage.clear();'} sessionStorage.setItem('__fr_seeded', '1'); } } catch (e) {}`}
  const F = { n: 0, sum: 0, max: 0, over50: 0, worst: [], label: '' };
  const fr = window.__fr = { F, mode: () => mode,
    reset(label) { F.n = 0; F.sum = 0; F.max = 0; F.over50 = 0; F.worst = []; F.label = label || ''; },
    stats() { return { steps: F.n, mean: F.n ? F.sum / F.n : 0, max: F.max, over50: F.over50, worst: F.worst.slice() }; },
    heap() { try { if (window.gc) window.gc(); } catch (e) {} const m = performance.memory; return { heap: m ? m.usedJSHeapSize : 0 }; },
    /** Advances until test(tw) is true, at most maxS game seconds, giving the page's own events a turn every few steps. */
    async until(test, maxS, h = 1 / 30, every = 6) {
      const n = Math.round(maxS / h);
      for (let i = 0; i < n; i++) { if (test(real)) return true; real.advance(h, h); if (i % every === every - 1) await new Promise((r) => setTimeout(r, 0)); }
      return !!test(real);
    } };
  let real;
  Object.defineProperty(window, '__tw', { configurable: true, get: () => real, set(v) {
    real = v; if (!v || v.__frWrapped) return; v.__frWrapped = true; v.freeze = true; v.noRender = true;
    const orig = v.advance;
    v.advance = (seconds, h = 1 / 30) => {
      for (let i = 0, n = Math.round(seconds / h); i < n; i++) {
        const m = mode, t = performance.now(); mode = 'sim';
        try { orig(h, h); } finally { mode = m; }
        const d = performance.now() - t; F.n++; F.sum += d;
        if (d > 50) { F.over50++; F.worst.push({ ms: Math.round(d), at: F.label, day: v.state.g.day, clock: v.state.clockText ? v.state.clockText() : '' }); F.worst.sort((a, b) => b.ms - a.ms); if (F.worst.length > 5) F.worst.length = 5; }
        if (d > F.max) F.max = d;
      }
    };
  } });
})();`;

let browser = null;
export async function launch() {
  if (!browser) browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
  return browser;
}
export async function closeBrowser() { if (browser) await browser.close().catch(() => {}); browser = null; }

/** Opens the game. store: the saved files to start from (a checkpoint), or null for an empty browser. memStore: this page
 *  keeps its saves in memory (the guest, so that it never writes over the host's save in the same browser).
 *  Returns the game handle G: the page, the real keys and mouse, and what a player reads off the screen. */
export async function openGame(ctx, { tag = 'game', query = 'mute=1', seed = 1, store = null, memStore = false, width = 1280, height = 720 } = {}) {
  const page = await ctx.newPage();
  await page.setViewportSize({ width, height });
  const errors = [], warnings = [];
  page.on('console', (m) => { const t = m.text();
    if (m.type() === 'error') errors.push(`${tag} error: ${t}`);
    else if (m.type() === 'warning' && !/GL Driver|GPU stall|WebGL|AudioContext|swiftshader/i.test(t)) warnings.push(`${tag} warning: ${t}`); });
  page.on('pageerror', (e) => errors.push(`${tag} pageerror: ${e.message}`));
  await page.addInitScript(initScript({ seed, store, memStore }));
  await page.goto(`http://tw.test/index.html?${query}`);
  await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.fishing && window.__tw.docking && window.__tw.firstHour, null, { timeout: 180000 });
  page.setDefaultTimeout(600000);
  return gameHandle(page, tag, errors, warnings);
}

export async function newContext() {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await ctx.route('http://tw.test/**', (route) => {
    const u = new URL(route.request().url()), f = join(ROOT, decodeURIComponent(u.pathname));
    if (!existsSync(f)) return route.fulfill({ status: 404, body: 'not found' });
    route.fulfill({ status: 200, contentType: TYPES[extname(f)] ?? 'application/octet-stream', body: readFileSync(f) });
  });
  return ctx;
}

function gameHandle(page, tag, errors, warnings) {
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const held = new Set();
  const G = {
    page, tag, errors, warnings, ev,
    /** Game seconds, in the game's own fixed steps. */
    tick: (s = 0.25) => ev((s) => { window.__tw.advance(s); }, s),
    /** Runs the game until test(tw) holds (a function evaluated in the page), at most maxS game seconds. */
    until: (test, maxS = 30, h = 1 / 30) => ev(([src, maxS, h]) => window.__fr.until((0, eval)('(' + src + ')'), maxS, h), [test.toString(), maxS, h]),
    /** Hold exactly these keys (real key events). */
    async keys(want) {
      for (const k of [...held]) if (!want.includes(k)) { await page.keyboard.up(k); held.delete(k); }
      for (const k of want) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
    },
    /** A real key press, then a moment of the game so it is read. */
    async press(k, after = 0.2) { await G.keys([]); await page.keyboard.press(k); await G.tick(after); },
    /** Hold a key while the game runs until test(tw) holds. */
    async hold(k, test, maxS = 30) { await G.keys([k]); const r = await G.until(test, maxS); await G.keys([]); return r; },
    /** A real mouse click on the middle of the first element matching sel, if nothing covers it. */
    async click(sel) {
      // (scrolled into view first, then measured in a second look: a panel that scrolls smoothly is still moving in the first)
      const there = await ev((sel) => { const e = document.querySelector(sel); if (!e) return false; e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; }, sel);
      G.why = there ? '' : `no element ${sel}`;
      if (!there) return false;
      await page.waitForTimeout(40);
      const at = await ev((sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
        const top = document.elementFromPoint(x, y); return { x, y, hit: !!top && (top === e || e.contains(top)), dis: !!e.disabled, top: top ? `${top.tagName.toLowerCase()}.${String(top.className).slice(0, 40)}` : 'nothing (off screen)' }; }, sel);
      if (!at || !at.hit || at.dis) { G.why = !at ? `${sel} went away` : at.dis ? `${sel} is disabled` : `${sel} is covered by ${at.top} at ${Math.round(at.x)},${Math.round(at.y)}`; return false; }
      await page.mouse.click(at.x, at.y); return true;
    },
    /** A real click on the first visible button (or `what`) inside `within` whose text matches the pattern. */
    async clickText(within, re, what = 'button') {
      const find = ([within, src, flags, what, scroll]) => { const re = new RegExp(src, flags);
        for (const e of document.querySelectorAll(`${within} ${what}`)) { if (!e.offsetParent || e.disabled || !re.test(e.textContent.trim())) continue;
          if (scroll) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); return true; }
          const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
          if (top && (top === e || e.contains(top))) return { x, y, text: e.textContent.trim().slice(0, 80) }; }
        return null; };
      if (!(await ev(find, [within, re.source, re.flags, what, true]))) return false;
      await page.waitForTimeout(40);
      const at = await ev(find, [within, re.source, re.flags, what, false]);
      if (!at) return false;
      await page.mouse.click(at.x, at.y); return at.text || 'clicked';
    },
    /** Left button down on the game. A click that only captures the mouse leaves the game's button up, so a player clicks again. */
    async leftDown() { for (let i = 0; i < 3; i++) { await page.mouse.down(); if (await ev(() => window.__tw.player.mouse.held)) return true; await page.mouse.up(); } return false; },
    /** What the player reads: the prompt line, the message, the toasts, the mode and the open panels. */
    look: () => ev(() => { const T = window.__tw, p = T.player, b = T.boat, g = T.state.g;
      return { prompt: p.prompt || '', msg: p.message || '', mode: p.mode, tool: p.tool, paused: !!T.state.paused, holders: T.pauseHolders ? T.pauseHolders() : [], money: g.money, day: g.day, clock: T.state.clockText(),
        x: p.position.x, y: p.position.y, z: p.position.z, bx: b.position.x, bz: b.position.z, kn: Math.abs(b.speed) * 1.943844, anchor: b.anchorState, moored: !!T.docking.moored,
        toasts: T.journal.pendingToasts ? T.journal.pendingToasts().join(' | ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') : '' }; }),
    prompt: () => ev(() => { window.__tw.advance(1 / 30); return window.__tw.player.prompt || ''; }),
    /** Stand at an interactable (walking there is waiting, so the player is placed), and return the prompt the game then shows. */
    standAt: (id, near = null, off = 0.6) => ev(({ id, near, off }) => { const T = window.__tw;
      const list = T.state.interactables.filter((i) => (id instanceof Object ? new RegExp(id.re).test(i.id) : i.id === id) && Math.abs(i.x) < 1e8 && (!i.enabled || i.enabled()));
      const it = near ? list.sort((a, b) => Math.hypot(a.x - near.x, a.z - near.z) - Math.hypot(b.x - near.x, b.z - near.z))[0] : list[0];
      if (!it) return null;
      const want = it.label || '';
      // a step ashore is still under way for a moment, and the prompt is looked up a few times a second: settle, then read it
      for (let k = 0; k < 10; k++) {
        const a = k * 1.3, r = k < 2 ? off : Math.min(off + 0.2 * k, (it.r || 2) * 0.8), x = it.x + Math.cos(a) * r, z = it.z + Math.sin(a) * r;
        if (T.player.mode !== 'walk') T.player.setMode('walk', { x, z });
        const y = T.world.walkHeight ? T.world.walkHeight(x, z) : 1;
        T.player.position.set(x, Number.isFinite(y) ? y : 1, z); T.player.velocity.set(0, 0, 0); T.advance(0.25);
        if ((T.player.prompt || '') === want || (k >= 4 && T.player.prompt && !/board the boat/.test(T.player.prompt))) break;
      }
      return { id: it.id, x: it.x, z: it.z, label: it.label, prompt: T.player.prompt || '', mode: T.player.mode }; }, { id: id instanceof RegExp ? { re: id.source } : id, near, off }),
    /** Bring the boat alongside a berth slowly, at the helm (sailing in is waiting); the moor prompt is then the game's own. */
    alongside: (bid) => ev(async (bid) => {
      const T = window.__tw, D = T.docking, DK = await import('/docking.js');
      if (bid.startsWith('gull')) { const q = (T.town.layout || T.town.computeLayout()).quay; T.boat.position.set(q.moor.x + 12, 0, q.moor.z + 14); for (let s = 0; s < 80 && !T.town.built; s += 0.5) { T.advance(0.5); await new Promise((r) => setTimeout(r, 0)); } T.advance(1); }
      const B = D.berths().find((b) => b.id === bid); if (!B) return 'no berth ' + bid + ' among ' + D.berths().map((b) => b.id).join(',');
      const H = DK.hullFor(T.state.g.yard ? T.state.g.yard.tier | 0 : 0), st = T.boat.debug.st;
      const place = (a) => { const th = Math.atan2(B.ax, B.az) + 0.1, d = H.bmax + 1.4, cx = B.ox + B.ax * a + B.nx * d, cz = B.oz + B.az * a + B.nz * d;
        T.boat.position.set(cx - Math.sin(th) * H.zm, 0, cz - Math.cos(th) * H.zm); T.boat.heading = th; T.boat.speed = 0.7; st.lee = 0; st.yawRate = 0; };
      let a = B.a1 - 1.5; if (T.player.mode !== 'helm') T.player.setMode('helm'); place(a); T.advance(0.2);
      for (let k = 0; k < 60 && !D.candidate; k++) { a -= 0.5; if (a < B.a0) break; place(a); T.advance(0.2); }
      return D.candidate ? 'ready' : 'no moor prompt at ' + bid + ' (prompt "' + (T.player.prompt || '') + '")';
    }, bid),
    /** The local storage of this page, as a plain object (a checkpoint). */
    storage: () => ev(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; }),
    /** The panels and holds that would leave a player stuck if they were still up at the end of a step. */
    stuck: () => ev(() => { const T = window.__tw, open = [];
      for (const k of ['menu', 'market', 'yard', 'inv', 'map', 'journal', 'lobby', 'town', 'missions', 'home', 'charLooks', 'skills', 'trade', 'coopTrade', 'contests', 'creative', 'traders', 'settlers', 'cooking', 'crafting', 'travel', 'regatta']) { try { if (T[k] && T[k].isOpen) open.push(k); } catch (e) { /* not there */ } }
      return { open, paused: !!T.state.paused, holders: T.pauseHolders ? T.pauseHolders() : [] }; }),
  };
  return G;
}

/** Checkpoints: the browser's saved files after a step, so that --from=<step> starts from the step before it. */
export function checkpoints(dir) {
  mkdirSync(dir, { recursive: true });
  const file = (id) => join(dir, `after-${id}.json`);
  return { dir, has: (id) => existsSync(file(id)), read: (id) => JSON.parse(readFileSync(file(id), 'utf8')), write: (id, store) => writeFileSync(file(id), JSON.stringify(store)) };
}
