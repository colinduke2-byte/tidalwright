// Screenshots of the bag and journal pages.
//   node --import ./tests/zone/on-index.mjs tests/ui/shots.mjs <before|after> <1280|390> <bag|journal> [page ...]
// TW_BEFORE=<dir>: serve inventory-ui.js and journal.js from that directory (the old look).
import { open } from '../dive/harness.mjs';
import { readFileSync } from 'fs';
const [tag = 'after', W = '1280', group = 'bag', ...want] = process.argv.slice(2);
const B = process.env.TW_BEFORE, override = B ? { 'journal.js': readFileSync(B + '/journal.js', 'utf8'), 'inventory-ui.js': readFileSync(B + '/inventory-ui.js', 'utf8') } : {};
const OUT = new URL('../../p4shots/ui5/', import.meta.url).pathname;
const w = +W, hgt = w > 600 ? 720 : 800, T = { timeout: 280000 };
const h = await open('index.html', 'play=1&mute=1', { width: w, height: hgt, override });
const shot = async (name) => { await h.page.screenshot({ path: `${OUT}${tag}-${name}-${w}.png`, ...T }); console.log('shot', name); };
await h.ev(() => { const S = __tw.state; S.g.money = 340;
  for (const [id, name, len, kg, m] of [['snapper', 'Red snapper', 0.46, 1.8, 'rod'], ['tuna', 'Yellowfin tuna', 0.92, 12.4, 'spear'], ['parrot', 'Parrotfish', 0.38, 0.9, 'spear']]) S.addCatch({ speciesId: id, name, length: len, weight: kg, method: m });
  S.addLoot({ speciesId: 'urn', name: 'Old clay urn', length: 0.3, weight: 2, loot: true }); S.moveFish([S.g.bag[2].id], 'bag', 'hold'); });
await h.ev(() => { __twTeleport(14, -88, 'helm'); __tw.advance(1); });
if (group === 'bag') {
  await h.page.keyboard.press('Tab'); await h.page.waitForTimeout(300); await shot('bag');
  for (const t of ['hold', 'tackle', 'log']) { await h.ev((t) => __tw.inv.open(t), t); await h.page.waitForTimeout(150); await shot('bag-' + t); }
} else {
  const pages = await h.ev(() => { __tw.journal.close(); __tw.journal.open('creatures'); return [...document.querySelectorAll('.twj-tab')].map((b) => b.dataset.page); });
  console.log(pages.join(','));
  for (const p of (want.length ? want : ['creatures', 'stars', 'wrecks', 'rewards'])) {
    await h.ev((p) => { __tw.journal.close(); __tw.journal.open(p); }, p); await h.page.waitForTimeout(300); await shot('j-' + p);
  }
}
await h.close();
