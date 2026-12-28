// Phase 14 shops (group A): the fish market panel and the bag in the real page. One short browser run.
//   node --import ./tests/zone/on-index.mjs tests/market/shops-browser.mjs
// SH-03 tab groups; SH-05 "Sell all the fish" keeps finds and wanted fish, says so, and can be undone; SH-06 a Buy you cannot pay
// for is disabled with the shortfall; SH-04 a big buy takes two presses (the market's own rows and another module's tab); SH-08 the
// list keeps its scroll after a purchase; SH-12 ] changes tab; SH-09 the bag shows values, sorts, and throws a find away by name.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) fails++; };
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 1280, height: 720 });
try {
  await h.ev(() => {
    const tw = window.__tw, f = tw.market.stall.front; window.__twTeleport(f.x, f.z, 'walk', null, 0, 0.12);
    const S = tw.state; S.g.money = 240; S.g.upgrades.bag = 2;
    S.valueMult({ speciesId: 'sardine', weight: 1 });   // cooking.js makes its record the first time it is asked
    S.g.cook.orders.act.push({ id: 'tegen', due: S.g.day + 2 });   // Tegen's poster wants two striped mullet
    for (const [id, name, len, w] of [['sardine', 'Sardine', 0.2, 0.1], ['snapper', 'Snapper', 0.6, 3.1], ['snapper', 'Snapper', 0.5, 2.2], ['stripedmullet', 'Striped mullet', 0.4, 0.9]]) S.addCatch({ speciesId: id, name, length: len, weight: w, method: 'rod' });
    S.addLoot({ speciesId: 'loot-pearl', name: 'Pearl', length: 0.01, weight: 0.01, loot: true });
  });
  await h.page.waitForFunction(() => window.__tw.fishing && window.__tw.fishing.tackle && window.__tw.lamps, null, { timeout: 60000 });   // (the rod's and the dive lamps' modules come a moment after the page, and their tabs with them)
  await h.adv(0.5);
  await h.ev(() => window.__tw.market.open());
  const first = await h.ev(() => ({ groups: [...document.querySelectorAll('.twm-groups [data-group]')].map((b) => b.dataset.group), tabs: [...document.querySelectorAll('.twm-tabs [data-tab]')].map((b) => b.dataset.tab) }));
  ok('SH-03 a first visit shows a few groups and the Sell group\'s tabs', first.groups.length >= 2 && first.groups.length <= 5 && first.groups[0] === 'sell' && first.tabs.includes('sell') && first.tabs.length <= 5, first);
  await h.ev(() => window.__tw.market.unlockAll());
  const all = await h.ev(() => {
    const gs = [...document.querySelectorAll('.twm-groups [data-group]')].map((b) => b.dataset.group), per = {};
    for (const g of gs) { document.querySelector(`[data-group="${g}"]`).click(); per[g] = [...document.querySelectorAll('.twm-tabs [data-tab]')].map((b) => b.dataset.tab); }
    document.querySelector('[data-group="sell"]').click();
    return { gs, per, n: Object.values(per).flat().length };
  });
  ok('SH-03 with every tab open: five groups, at most five tabs under each, 20 tabs in all', all.gs.length === 5 && Object.values(all.per).every((t) => t.length <= 5) && all.n === 20, all);
  const tabsH = await h.ev(() => document.querySelector('.twm-tabs').getBoundingClientRect().height + document.querySelector('.twm-groups').getBoundingClientRect().height);
  ok('SH-03 the two tab rows take one line each', tabsH < 90, String(Math.round(tabsH)));

  // SH-05
  const conf = await h.ev(() => { return document.querySelector('.twm-foot')?.textContent || ''; });
  ok('SH-05 the line beside Sell all counts only the fish it sells and says what it keeps', /^3 fish,/.test(conf) && /1 kept back/.test(conf) && /not sold/.test(conf), conf);
  const rowTag = await h.ev(() => [...document.querySelectorAll('.twm-row')].find((r) => /Striped mullet/.test(r.textContent))?.querySelector('.sh-tag')?.textContent || '');
  ok('SH-05 the wanted fish is tagged with the order', /Tegen/.test(rowTag), rowTag);
  const sold = await h.ev(() => { const m0 = window.__tw.state.g.money; const b = document.querySelector('[data-act="sell-all"]'); b.click(); b.click(); const g = window.__tw.state.g; return { bag: g.bag.map((f) => f.name), gained: g.money - m0, undo: !!document.querySelector('[data-act="undo"]'), mk: JSON.stringify(g.cook.mk.home || {}) }; });
  ok('SH-05 after the sale the pearl and the wanted mullet are still in the bag', sold.bag.length === 2 && sold.bag.includes('Pearl') && sold.bag.includes('Striped mullet') && sold.gained > 0, sold);
  ok('SH-05 an Undo button is offered', sold.undo);
  ok('the sale is one press, a second press sells nothing more, and the keys go on from the tab', sold.gained === +conf.replace(/^3 fish, ([\d,]+) coins.*$/, '$1').replace(/,/g, '') && await h.ev(() => document.activeElement?.dataset.tab === 'sell'), [sold.gained, conf]);
  const undone = await h.ev(() => { const m0 = window.__tw.state.g.money; document.querySelector('[data-act="undo"]').click(); const g = window.__tw.state.g; return { n: g.bag.length, back: m0 - g.money, mk: JSON.stringify(g.cook.mk.home || {}), sold: g.stats.sold }; });
  ok('SH-05 Undo puts the fish back and takes the coins back', undone.n === 5 && undone.back === sold.gained, undone);
  ok('SH-05 and the market forgets the sale', undone.mk === '{}' && undone.mk !== sold.mk && (undone.sold | 0) === 0, undone);

  // SH-06 a poor player
  const poor = await h.ev(() => {
    const S = window.__tw.state; S.g.money = 30; S.emit('change');
    document.querySelector('[data-group="fishing"]').click(); document.querySelector('[data-tab="upgrades"]').click();
    const b = document.querySelector('[data-act="buy"][data-up="rod"]');
    document.querySelector('[data-group="diving"]').click(); document.querySelector('[data-tab="spear"]').click();
    const sb = [...document.querySelectorAll('.twm-body button')].filter((x) => /^Buy/.test(x.textContent.trim()));
    return { rod: b && b.disabled, title: b && b.title, need: !!document.querySelector('.twm-body .sh-need'), spear: sb.length > 0 && sb.every((x) => x.disabled) };
  });
  ok('SH-06 the rod\'s Buy is disabled and says how much more is needed', poor.rod && /You need 90 more/.test(poor.title), poor);
  ok('SH-06 the same on another module\'s tab (Spear gear)', poor.spear && poor.need, poor);

  // SH-04 two presses
  const two = await h.ev(() => {
    const S = window.__tw.state; S.g.money = 5000; S.g.upgrades.rod = 2; S.emit('change');
    document.querySelector('[data-group="fishing"]').click(); document.querySelector('[data-tab="upgrades"]').click();
    const q = () => document.querySelector('[data-act="buy"][data-up="rod"]');
    q().click(); const after1 = { lv: S.g.upgrades.rod, label: q().textContent, money: S.g.money };
    q().click(); const after2 = { lv: S.g.upgrades.rod, money: S.g.money };
    S.g.upgrades.spear = 2; S.emit('change');
    document.querySelector('[data-group="diving"]').click(); document.querySelector('[data-tab="spear"]').click();
    const gun = () => document.querySelector('[data-act="gun"]');
    gun().click(); const s1 = { lv: S.g.upgrades.spear, label: gun().textContent };
    gun().click(); const s2 = { lv: S.g.upgrades.spear };
    return { after1, after2, s1, s2 };
  });
  ok('SH-04 the first press on a 1,200-coin rod buys nothing and asks to confirm', two.after1.lv === 2 && two.after1.money === 5000 && /Confirm: 1,200 coins/.test(two.after1.label), two.after1);
  ok('SH-04 the second press buys it', two.after2.lv === 3 && two.after2.money === 3800, two.after2);
  ok('SH-04 the same on another module\'s tab (the pneumatic gun)', two.s1.lv === 2 && /Confirm/.test(two.s1.label) && two.s2.lv === 3, two);

  // SH-08 scroll kept after a purchase
  const sc = await h.ev(() => {
    document.querySelector('[data-group="fishing"]').click(); document.querySelector('[data-tab="tackle"]').click();
    const body = document.querySelector('.twm-body'); body.scrollTop = 600; const before = body.scrollTop;
    const btn = [...body.querySelectorAll('button')].find((x) => !x.disabled && /^Buy/.test(x.textContent.trim()) && x.getBoundingClientRect().top > body.getBoundingClientRect().top + 10);
    const m0 = window.__tw.state.g.money; btn.click();
    return { before, after: document.querySelector('.twm-body').scrollTop, spent: m0 - window.__tw.state.g.money };
  });
  ok('SH-08 the tackle list stays where it was after a purchase', sc.before > 100 && sc.spent > 0 && Math.abs(sc.after - sc.before) < 2, sc);

  // SH-12 ] goes to the next tab
  const key = await h.ev(() => { const t0 = window.__tw.market.tab; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'BracketRight', key: ']', bubbles: true })); return [t0, window.__tw.market.tab]; });
  ok('SH-12 ] moves to the next tab', key[0] === 'tackle' && key[1] === 'shore', key);
  await h.ev(() => window.__tw.market.close());

  // SH-09 the bag
  const bag = await h.ev(() => {
    window.__tw.inv.open('bag');
    const rows = [...document.querySelectorAll('.inv-row')], pearl = rows.find((r) => /Pearl/.test(r.textContent));
    const vals = rows.map((r) => r.querySelector('.c')?.textContent || '');
    const sum = document.querySelector('.inv-sum').textContent;
    document.querySelector('[data-a="sort"][data-sort="value"]').click();
    const byValue = [...document.querySelectorAll('.inv-row .c')].map((c) => parseInt(c.textContent, 10) || 0);
    const pr = [...document.querySelectorAll('.inv-row')].find((r) => /Pearl/.test(r.textContent));
    const label = pr.querySelector('[data-a="release"]').textContent; pr.querySelector('[data-a="release"]').click();
    const yes = document.querySelector('.inv-row .inv-btn.warn')?.textContent, toast = document.querySelector('.inv-note')?.textContent;
    document.querySelector('.inv-row .inv-btn[data-a="release-no"]').click();
    const still = window.__tw.state.g.bag.some((f) => f.name === 'Pearl');
    window.__tw.inv.close();
    return { vals, sum, byValue, label, yes, toast, still, hadPearl: !!pearl };
  });
  ok('SH-09 every bag row shows its value', bag.vals.length === 5 && bag.vals.every((v) => /\d+ coins/.test(v)), bag.vals);
  ok('SH-09 the summary says what the bag is worth', /worth about \d+ coins/.test(bag.sum), bag.sum);
  ok('SH-09 sorting by value puts the most valuable first', bag.byValue.every((v, i) => i === 0 || v <= bag.byValue[i - 1]), bag.byValue);
  ok('SH-09 a find is thrown away, not released, and its worth is said first', bag.label === 'Throw away' && /Throw it away/.test(bag.yes) && /worth about \d+ coins/.test(bag.toast) && bag.still, bag);

  // shop9: the chandlery, the island counter and the quay market answer the market's keys and keep the button under them
  const K = async (c) => { await h.page.keyboard.press(c); }, at = () => h.ev(() => { const a = document.activeElement, d = a.dataset || {}; return [d.key || d.act || d.tab || a.tagName, d.tab || ''].join(' '); });
  await h.ev(() => { const S = window.__tw.state; window.__tw.inventory?.close?.(); S.g.money = 3000; S.emit('change'); window.__tw.town.openPanel('chandlery'); });
  const c0 = await at(); await h.ev(() => document.querySelector('[data-jump="metal"]').click()); const c1 = await at();
  ok('the chandlery opens on its tab; Metals goes to the first metal lure', /tackle/.test(c0) && /^tk-/.test(c1), [c0, c1]);
  const p0 = await h.ev(() => window.__tw.state.g.money); await K('Enter'); await K('ArrowDown'); await K('ArrowUp'); const c2 = await at(), p1 = await h.ev(() => window.__tw.state.g.money);
  ok('Enter buys one and the keys stay on that button', p1 < p0 && c2 === c1, [p0, p1, c2]);
  await K('BracketRight'); const c3 = await at(); await K('PageUp'); await K('BracketLeft'); const c4 = await at(); ok('[ and ] change the chandlery\'s tab', /boat/.test(c3) && /lamps/.test(c4), [c3, c4]);
  const lamp = await h.ev(() => { const S = window.__tw.state, b = () => document.querySelector('[data-act="lamp-buy"][data-kind="reflector"]'), m0 = S.g.money; if (!b()) return null; b().click(); const m1 = S.g.money; b()?.click(); const m2 = S.g.money; b()?.click(); return { first: m0 - m1, second: m1 - m2, third: m2 - S.g.money }; });
  ok('a pressed again and again lamp is paid for once', !!lamp && lamp.first + lamp.second > 0 && lamp.third === 0, lamp); await K('Escape');
  ok('Escape closes it', await h.ev(() => !document.querySelector('.twt-root')));
  await h.ev(() => { const S = window.__tw.state; S.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 0.6, weight: 3, method: 'rod' }); window.__tw.trade.open('atoll'); });
  const t0 = await at(), tm = await h.ev(() => window.__tw.state.g.money); await K('Enter'); const t1 = await at(); await K('Enter'); await K('Enter'); const tn = await h.ev(() => ({ m: window.__tw.state.g.money, left: window.__tw.state.g.bag.filter((f) => f.speciesId === 'snapper').length, open: window.__tw.trade.isOpen }));
  ok('an island counter opens on Sell all the fish, Enter asks, Enter sells, once', /tr-fish-all/.test(t0) && /tr-fish-ok/.test(t1) && tn.m > tm && tn.left === 0, [t0, t1, tm, tn]); if (tn.open) await K('Escape');
} catch (e) { ok('the run finished', false, String(e && e.stack || e)); }
ok('no console errors', !h.errors.length, h.errors.slice(0, 5).join(' | '));
await h.browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
