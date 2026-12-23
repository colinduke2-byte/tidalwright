// On a touch screen no card lies over another card or over a button, and the message place is at most about a quarter of the screen.
//   node --import ./tests/zone/on-index.mjs tests/ui/touch-overlap.mjs [picture folder]
// On a slow machine: SIZES=844x390,390x844 and then SIZES=1024x768,768x1024.
// One page, four sizes (two phones, two tablets), at the helm with the first-hour question, at the helm, on deck, fishing, with a fish on, swimming and in a
// shop, and each with every notice in the game asking for the place at once. Every visible panel and button is measured, by what is drawn
// (any fixed piece with a ground of its own), not by a list, so a new notice that ignores touchcards.js fails here.
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || ''; if (OUT) mkdirSync(OUT, { recursive: true });
const SIZES = (process.env.SIZES || '844x390,390x844,1024x768,768x1024').split(',').map((s) => s.split('x').map(Number)), ONLY = (process.env.SCENES || '').split(',').filter(Boolean);
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + (typeof i === 'string' ? i : JSON.stringify(i)) : '')); if (!c) fails++; };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: SIZES[0][0], height: SIZES[0][1] }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const page = await ctx.newPage(); const errors = []; page.setDefaultTimeout(240000);
page.on('console', (m) => { if (m.type() === 'error' && !/AudioContext|404/.test(m.text())) errors.push(m.text()); }); page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.goto('http://127.0.0.1:1/index.html?mute=1');
await page.waitForFunction(() => window.__tw?.player && document.querySelector('[data-act="new"]'), null, { timeout: 240000 }); await page.waitForTimeout(1200);
await page.evaluate(() => { __tw.freeze = true; __tw.noRender = true; document.querySelector('[data-act="new"]').click(); }); await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-act="new-yes"],[data-act="new"]')?.click()); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector('.twk-panel [data-act="done"]')?.click());
await page.evaluate(() => {
  window.adv = async (s) => { for (let i = 0; i < s * 20; i++) { __tw.advance(0.05); if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0)); } };
  window.key = async (c) => { const o = { code: c, key: c.replace('Key', '').toLowerCase(), bubbles: true, cancelable: true }; document.body.dispatchEvent(new KeyboardEvent('keydown', o)); await adv(0.1); document.body.dispatchEvent(new KeyboardEvent('keyup', o)); };
  // every notice there is, asking at once
  window.flood = (on) => { const T = 'A long enough line to wrap on a phone: the wind backs to the west before dusk, 12 knots.';
    for (const q of ['.msg', '.inv-note', '.poi-toast', '.geo-toast', '.wk-toast', '.lm-toast', '.ru-toast', '.bw-toast', '.gd-toast', '.kelp-toast', '.twev', '.tw-tip-toast', '.tw-tip-card', '.twb-toast', '.twt-toast', '.tw-toast', '.tw-best', '.twj-toast', '.twach-toast', '.twm-toast', '.twbd-heard', '.twc-hint', '.twb-hud', '.twd-hud', '.sailhint'])
      for (const e of document.querySelectorAll(q)) { if (on) { e.dataset.was = e.style.cssText; e.hidden = false; e.style.opacity = '1'; e.style.display = 'block'; if (!e.textContent.trim()) { e.innerHTML = '<b>' + q.slice(1) + '</b> ' + T; e.dataset.put = '1'; } }
        else { e.style.cssText = e.dataset.was || ''; if (e.dataset.put) { e.innerHTML = ''; delete e.dataset.put; } } } };
  window.measure = () => {
    const W = innerWidth, H = innerHeight, all = [], seen = new Set();
    const vis = (e) => { if (!e.offsetWidth && !e.getBoundingClientRect().width) return false; let o = 1; for (let n = e; n && n !== document.body; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none') return false; o *= +c.opacity; } return o > 0.06 && getComputedStyle(e).visibility !== 'hidden'; };
    const ground = (e) => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []; return m.length === 3 || +m[3] > 0.05 || getComputedStyle(e).backgroundImage !== 'none'; };
    const fixed = (e) => { for (let n = e; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true; return false; };
    const add = (e, btn) => { if (seen.has(e)) return; seen.add(e); const b = e.getBoundingClientRect(), r = { n: (e.className && e.className.baseVal === undefined ? '.' + String(e.className).trim().split(/\s+/).join('.') : e.tagName) + (btn ? ' "' + (e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 18) + '"' : ''), l: b.left, r: b.right, t: b.top, b: b.bottom, btn, e }; if (b.width < 3 || b.height < 3) return; all.push(r); };
    const walk = (e, d) => { if (/^(CANVAS|SCRIPT|STYLE)$/.test(e.tagName) || !vis(e)) { if (d < 3 && e.children && getComputedStyle(e).display !== 'none') for (const k of e.children) walk(k, d + 1); return; } const b = e.getBoundingClientRect();
      if (e.tagName === 'BUTTON') { if (fixed(e)) add(e, true); return; } const big = b.width * b.height > 0.55 * W * H;
      if (!big && ground(e) && fixed(e)) { add(e, false); for (const k of e.querySelectorAll('button')) if (vis(k)) add(k, true); return; } for (const k of e.children) walk(k, d + 1); };
    for (const e of document.body.children) walk(e, 0);
    const bad = []; for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], c = all[j]; if (a.e.contains(c.e) || c.e.contains(a.e)) continue; const x = Math.min(a.r, c.r) - Math.max(a.l, c.l), y = Math.min(a.b, c.b) - Math.max(a.t, c.t); if (x > 1 && y > 1) bad.push(`${a.n} and ${c.n} (${Math.round(x)}x${Math.round(y)})`); }
    const out = all.filter((a) => a.l < -1 || a.t < -1 || a.r > W + 1 || a.b > H + 1).map((a) => a.n);
    const m = document.querySelector('.tw-say.on > div') || [...document.querySelectorAll('body > .twfh-offer.on')][0], mb = m && m.getBoundingClientRect();
    return { bad, out, say: mb ? +(mb.width * mb.height / (W * H)).toFixed(2) : 0, text: m ? m.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) : '', all: all.map((a) => `${a.n} ${Math.round(a.l)},${Math.round(a.t)}-${Math.round(a.r)},${Math.round(a.b)}`) }; };
});
const run = (c) => page.evaluate(`(async()=>{ const tw=__tw,P=tw.player,B=tw.boat; ${c} })()`);
const SCENES = {
  'helm-question': `P.setMode('helm'); B.position.set(200,0,-300); B.heading=0.6; await adv(11);`,
  helm: `document.querySelector('[data-fh="skip"]').click(); await adv(3); B.hoist = 1; B.speed = 0; await adv(0.1);`,
  deck: `B.anchored = true; P.setMode('helm'); await adv(1); await key('KeyE'); await adv(2);`,
  fishing: `P.tool = 'rod'; await adv(1);`,
  fight: `tw.fishing.debug.forceSpecies = 'yellowtail'; tw.fishing.debug.force('fight'); await adv(0.3);`,
  swim: `P.tool = 'spear'; await adv(0.3); const v = B.group.localToWorld(new (tw.camera.position.constructor)(5, 0, 0)); P.setMode('swim', { x: v.x, z: v.z, facing: 0.6 }); await adv(2);`,
  shop: `P.setMode('walk',{x:14,z:-60}); await adv(1); tw.market.open(tw.market.id || undefined); await adv(0.5);`,
};
for (const [name, code] of Object.entries(SCENES)) {
  await run(code); console.log(`-- ${name}: ` + await page.evaluate(() => __tw.player.mode + ', ' + (__tw.fishing?.state || '') + ', prompt ' + (__tw.player.prompt || 'none')));
  if (ONLY.length && !ONLY.includes(name)) continue;
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h }); await run('dispatchEvent(new Event("resize")); await adv(0.2); tw.hud?.apply?.();'); await page.waitForTimeout(500); await run('await adv(0.3);'); await page.waitForTimeout(350);
    for (const flood of [0, 1]) {
      if (flood) { await run('flood(true); await adv(0.1);'); await page.waitForTimeout(150); await run('await adv(0.2);'); await page.waitForTimeout(350); }
      const r = await page.evaluate(() => measure()), t = `${w}x${h} ${name}${flood ? ', every notice at once' : ''}`;
      ok(`${t}: nothing over a card or a button`, !r.bad.length, r.bad.slice(0, 6).join('; ')); ok(`${t}: nothing off the screen`, !r.out.length, r.out.join(', '));
      ok(`${t}: the message place is at most a quarter of the screen`, r.say <= 0.26, `${r.say} ${r.text}`);
      if (name === 'helm-question') ok(`${t}: the question is alone`, /guided first hour/.test(r.text) && !(await page.evaluate(() => !!document.querySelector('.tw-say.on'))));
      if (process.env.LIST) console.log(r.all.join('\n'));
      if (OUT && !process.env.NOPIC) { await page.evaluate(() => { __tw.noRender = false; __tw.advance(0.02); __tw.noRender = true; }); await page.waitForTimeout(100); await page.screenshot({ path: `${OUT}/o-${w}-${name}${flood ? '-all' : ''}.jpg`, type: 'jpeg', quality: 70, timeout: 240000 }); }
    }
    await run('flood(false);');
  }
}
ok('no page errors', !errors.length, errors.slice(0, 3).join(' | '));
await browser.close(); console.log(fails ? `touch-overlap: ${fails} FAILED` : 'touch-overlap: ALL PASSED'); process.exit(fails ? 1 : 0);
