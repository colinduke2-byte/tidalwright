// Deck looks in the game: node --import ./tests/zone/on-index.mjs tests/deck/deck-browser.mjs
// Opens the shipyard at the dock, buys deck things and cabin things in the Paint tab with the buttons, checks the money, what is
// drawn on the boat and in the cabin, saves, reloads the page, continues, and checks it all came back. Zero console errors.
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; });
const title = (act) => q((act) => { const b = document.querySelector(`.twm [data-act="${act}"]`); if (!b) return false; b.click(); return true; }, act);
ok(await title('new'), 'a new game');
await q(() => { const T = window.__tw; T.advance(0.5); T.state.g.money = 5000; T.state.emit('money', 5000); });

// the shipyard's Paint tab
const panel = await q(() => {
  const T = window.__tw; T.yard.open();
  document.querySelector('.twy-panel [data-act="tab"][data-tab="paint"]').click();
  const p = document.querySelector('.twy-panel');
  return { heads: [...p.querySelectorAll('.twy-group')].map((e) => e.textContent), deckButtons: p.querySelectorAll('[data-act="deck"]').length };
});
ok(panel.heads.includes('Deck and lights') && panel.heads.includes('Below deck'), 'the Paint tab has the deck and below deck groups', panel.heads);
const buy = (k, i) => q(([k, i]) => {
  const T = window.__tw, before = T.state.g.money, b = document.querySelector(`.twy-panel [data-act="deck"][data-k="${k}"][data-i="${i}"]`);
  if (!b) return { missing: true };
  b.click();
  return { paid: before - T.state.g.money, note: document.querySelector('.twy-panel .twy-note')?.textContent || '', on: !!document.querySelector(`.twy-panel [data-act="deck"][data-k="${k}"][data-i="${i}"].on`) };
}, [k, i]);
const prices = { deck: 400, awning: 350, lantern: 200, string: 400, covers: 250, rug: 120, pictures: 200 };
for (const [k, i] of [['deck', 1], ['awning', 1], ['lantern', 3], ['string', 1], ['covers', 2], ['rug', 1], ['pictures', 2]]) {
  const r = await buy(k, i);
  ok(!r.missing && r.paid === prices[k] && r.on && /\.$/.test(r.note), `bought ${k} for ${prices[k]} on the sloop`, r);
}
const again = await buy('deck', 0); const back = await buy('deck', 1);
ok(again.paid === 0 && back.paid === 0, 'switching back to as built and to a look already paid for is free', [again.paid, back.paid]);
const poor = await q(() => { const T = window.__tw; T.state.g.money = 10; const b = document.querySelector('.twy-panel [data-act="deck"][data-k="hatch"][data-i="1"]'); b.click(); return { money: T.state.g.money, note: document.querySelector('.twy-panel .twy-note.bad')?.textContent || '' }; });
ok(poor.money === 10 && /^Not enough money: hatches \(oiled teak\) costs 150 coins and you have 10\.$/.test(poor.note), 'too little money: nothing changes and the note says why', poor.note);

// drawn on the boat, and in her cabin
const drawn = async () => q(() => {
  const T = window.__tw; T.advance(0.2);
  const L = T.yard.looks, kids = L.group.children.map((m) => m.name);
  const cab = T.cabins || null;
  return { shown: L.shown, kids, cover: !!T.boat.debug.model.bundles.cover, saved: T.state.g.deck };
});
const d1 = await drawn();
ok(d1.shown.deck === 1 && d1.shown.awning === 1 && d1.shown.lantern === 3 && d1.shown.rug === 1 && d1.kids.includes('deck-solid') && d1.kids.includes('deck-glass') && d1.cover, 'the boat shows what was bought', d1);
await q(() => { window.__tw.yard.close(); window.__tw.state.save(); window.__tw.advance(0.3); });

// save, reload, continue
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; });
ok(await title('continue'), 'continue the saved game');
await q(() => window.__tw.advance(1));
const d2 = await drawn();
const sorted = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
ok(sorted(d2.saved) === sorted(d1.saved), 'the deck record came back from the save', d2.saved);
ok(sorted(d2.shown) === sorted(d1.shown) && d2.kids.includes('deck-glass') && d2.cover, 'and the boat is drawn as before', d2.shown);
// below: the cabin is furnished
const below = await q(async () => {
  const C = await import('./cabins.js'), cab = C.buildInterior(0, {});
  const names = cab.group.children.map((m) => m.name); cab.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  return names;
});
ok(below.includes('cabin-furniture') && below.includes('cabin-pictures'), 'her cabin is built with the rug and the pictures', below);
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
ok(!h.errors.length, 'no console errors');
await h.close();
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
