// Display (HUD) shots: helm, walking, diving, market, phone width. Lists the fixed panels and where they sit.
//   node --import ./tests/zone/on-index.mjs tests/zone/hud-shots.mjs <label> [--list]
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const args = process.argv.slice(2), label = args.find((a) => !a.startsWith('--')) || 'shot', LIST = args.includes('--list');
const OUT = ROOT + 'p4shots/hud/'; mkdirSync(OUT, { recursive: true });
const h = await open('index.html', 'play=1&mute=1');
const frame = async () => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
const list = () => h.ev(() => [...document.body.querySelectorAll('*')].filter((e) => { const s = getComputedStyle(e); if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && e.tagName !== 'CANVAS'; })
  .map((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return `${(e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '') || e.tagName}  x ${Math.round(r.left)}-${Math.round(r.right)} y ${Math.round(r.top)}-${Math.round(r.bottom)}  radius ${s.borderRadius} font ${s.fontSize} pad ${s.padding} z ${s.zIndex}`; }));
const shot = async (name) => { await h.ev(() => { __tw.noRender = false; __tw.advance(0.5); }); await frame(); await h.page.screenshot({ path: OUT + `${name}-${label}.png`, timeout: 240000 }); if (LIST) console.log('== ' + name + '\n' + (await list()).join('\n')); else console.log(name); };
await h.ev(() => { __tw.state.g.time = 10 / 24 * 1200; });
await h.ev(() => { __twTeleport(14, -88, 'helm'); __tw.advance(2); }); await shot('helm');
// a fitted-out boat: sounder (fish finder), crow's nest, wind vane, so every panel of the right column shows
const fit = await h.ev(() => { const Y = __tw.state.g.yard; if (!Y || !Y.up) return null; Object.assign(Y.up, { sonar: 2, nest: 1, vane: 1, signal: 1 }); __tw.advance(1.5); return JSON.stringify(Y.up); });
console.log('fitted:', fit); await shot('helm-fitted');
// the bottom-right group with the fishing panel up (forced on with sample text: a real fight needs a hooked fish)
await h.ev(() => { const p = document.querySelector('.fx-panel'), l = document.querySelector('.fx-lure'); if (!p) return; p.style.display = 'block'; p.querySelector('.fx-status').textContent = 'Fish on: keep the line tight'; p.querySelector('.fx-sub').textContent = 'Yellowfin tuna, about 14 kg'; p.querySelectorAll('.fx-row').forEach((r) => { r.style.display = 'flex'; }); if (l) { l.style.display = 'block'; if (!l.textContent) l.innerHTML = '<kbd>T</kbd>Lure: feather jig'; } });
await shot('fishing');
await h.ev(() => { const p = document.querySelector('.fx-panel'), l = document.querySelector('.fx-lure'); if (p) { p.style.display = ''; p.querySelectorAll('.fx-row').forEach((r) => { r.style.display = ''; }); } if (l) l.style.display = ''; });
if (args.includes('--fishing-only')) { await h.browser.close(); process.exit(0); }
await h.ev(() => { __twTeleport(1, -32, 'walk'); __tw.advance(1.5); }); await shot('walk');
await h.go(60, -4, -84, 0.4, 0.3, 1.5, 'dive'); await shot('dive');
const mk = await h.ev(() => { const M = __tw.market, f = M.stall.front; __twTeleport(f.x, f.z, 'walk'); __tw.advance(0.5); try { M.open(); } catch (e) { return String(e); } __tw.advance(0.1); return !!M.isOpen; }); await shot('market'); console.log('market open:', mk);
await h.ev(() => { try { __tw.market.close && __tw.market.close(); } catch (e) { /* ignore */ } });
await h.page.setViewportSize({ width: 390, height: 780 });
await h.ev(() => { __twTeleport(14, -88, 'helm'); __tw.advance(2); }); await shot('phone-helm');
await h.page.setViewportSize({ width: 900, height: 620 }); await h.ev(() => { __tw.advance(0.5); }); await shot('small-helm'); await h.page.setViewportSize({ width: 390, height: 780 });
await h.go(60, -4, -84, 0.4, 0.3, 1.5, 'dive'); await shot('phone-dive');
console.log(h.errors.length ? 'console errors: ' + h.errors.slice(0, 3).join(' | ') : 'no console errors');
await h.browser.close();
