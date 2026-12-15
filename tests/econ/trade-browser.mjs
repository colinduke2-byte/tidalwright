// node --import ./tests/zone/on-index.mjs tests/econ/trade-browser.mjs
// The trade economy in the real game: a new game, the Lantern Cays counter (E at the outpost landing), loading salt with the
// boat at the landing, the Driftwood Key market's Trade goods tab, selling the salt, the price falling and the quote shown
// before the sale, a request on the board, the cargo surviving a save and Continue, the Gullhaven counter at the quay.
// Prints ok/FAIL rows and the console errors (must be none).
import { open } from '../zone/harness.mjs';
const fails = [];
const ok = (c, m, info = '') => { console.log((c ? 'ok   ' : 'FAIL ') + m + (info !== '' ? '  [' + (typeof info === 'string' ? info : JSON.stringify(info)) + ']' : '')); if (!c) fails.push(m); };
const h = await open('index.html', 'mute=1');
h.page.setDefaultTimeout(240000);
const q = (fn, a) => h.page.evaluate(fn, a);
await q(() => { localStorage.clear(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.economy && window.__tw.trade, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await q(() => document.querySelector('.twm [data-act="new"]')?.click());
await q(() => document.querySelector('.twk [data-act="done"]')?.click());   // the sailor maker: Set sail
await q(() => window.__tw.advance(0.5));
await q(() => { window.__tw.state.g.money = 500; window.__tw.state.g.day = 3; window.__tw.state.emit('change'); });

// ---- the counters
const counters = await q(() => window.__tw.trade.counters.map((c) => c.market).sort());
ok(['atoll', 'cays', 'home', 'mangrove', 'volcano', 'whalebone'].every((m) => counters.includes(m)), 'counters at Driftwood Key and the five outpost islands', counters);
ok(await q(() => ['cays', 'atoll', 'volcano', 'mangrove', 'whalebone'].every((m) => window.__tw.state.interactables.some((i) => i.id === 'trade-' + m))), 'each outpost island counter is something to use with E');

// ---- at the Lantern Cays: walk to the counter, the boat at the landing
const atCounter = (m) => q((m) => {
  const T = window.__tw, c = T.trade.counters.find((x) => x.market === m), s = T.outposts.sites.find((x) => x.island === m);
  __twTeleport(c.x, c.z, 'walk');   // (it parks the boat 85 m off: put her at the landing after it)
  if (s) { T.boat.position.set(s.x, 0, s.z); }
  T.advance(0.3);
  const n = T.state.nearestInteractable(T.player.position.x, T.player.position.z);
  return n ? n.id : null;
}, m);
ok(await atCounter('cays') === 'trade-cays', 'walk up to the cays counter: it is the nearest thing to use');
const label = await q(() => window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z).label);
ok(/trade goods at Lantern Cays/.test(label), 'its prompt names the island', label);
await q(() => window.__tw.state.nearestInteractable(window.__tw.player.position.x, window.__tw.player.position.z).use());
let p = await q(() => ({ on: !!document.querySelector('.twt-panel'), paused: window.__tw.state.paused, txt: document.querySelector('.twt-panel')?.innerText.replace(/\s+/g, ' ') }));
ok(p.on && p.paused, 'E opens the trade panel and pauses the game', p.paused);
ok(/Trade at Lantern Cays/.test(p.txt) && /Coarse sea salt/.test(p.txt) && /Salt fish/.test(p.txt), 'the panel lists what the cays make', p.txt.slice(0, 300));
ok(/The boat is at the landing/.test(p.txt), 'it sees the boat at the landing');
const btn6 = await q(() => { const b = document.querySelector('.twt-panel [data-act="tr-buy"][data-good="salt"][data-n="6"]'); return b ? { t: b.textContent, off: b.disabled } : null; });
ok(btn6 && !btn6.off && /Buy 6 for \d+/.test(btn6.t), 'a "Buy 6" button shows the price of the whole lot before you buy', btn6);
const quoted = +btn6.t.match(/for (\d+)/)[1];
await q(() => document.querySelector('.twt-panel [data-act="tr-buy"][data-good="salt"][data-n="6"]').click());
let s = await q(() => ({ money: window.__tw.state.g.money, n: window.__tw.economy.cargoCount('salt'), kg: window.__tw.state.holdKgUsed(), cap: window.__tw.state.stat('holdKg'), note: document.querySelector('.twt-panel .twm-note')?.textContent }));
ok(s.n === 6 && s.money === 500 - quoted && Math.round(s.kg) === 120, 'six sacks loaded for the quoted price; the hold carries 120 kg', s);
ok(/Loaded 6 of coarse sea salt/.test(s.note || ''), 'the panel says what was loaded', s.note);
const cargoTxt = await q(() => document.querySelector('.twt-panel').innerText.replace(/\s+/g, ' '));
ok(/Your cargo/.test(cargoTxt) && /6 aboard, 120 kg/.test(cargoTxt), 'the cargo shows in the panel', cargoTxt.match(/Your cargo.{0,120}/)?.[0]);
// away from the landing nothing can be loaded
await q(() => { window.__tw.boat.position.set(window.__tw.boat.position.x + 2000, 0, window.__tw.boat.position.z); window.__tw.trade.open('cays'); });
s = await q(() => ({ txt: document.querySelector('.twt-panel').innerText.replace(/\s+/g, ' '), off: document.querySelector('.twt-panel [data-act="tr-buy"]').disabled,
  r: window.__tw.trade.act('cays', 'tr-buy', { good: 'salt', n: '1' }), n: window.__tw.economy.cargoCount('salt') }));
ok(/Bring the boat to the landing/.test(s.txt) && s.off && s.r.bad && /not at the landing/.test(s.r.note) && s.n === 6, 'with the boat away, the panel asks for her and loads nothing', s.r);
await h.page.keyboard.press('Escape'); await q(() => window.__tw.advance(0.2));
p = await q(() => ({ on: !!document.querySelector('.twt-panel'), paused: window.__tw.state.paused, open: window.__tw.trade.isOpen }));
ok(!p.on && !p.paused && !p.open, 'Esc closes it and the game runs again', p);

// ---- home: the fish market's Trade goods tab
await q(() => { const T = window.__tw, d = T.world.dock, f = T.market.stall.front; __twTeleport(f.x, f.z, 'walk');
  T.boat.position.set(d.x + 4, 0, (d.zroot + d.zend) / 2); T.state.g.day = 4; T.advance(0.3); T.market.unlockAll(); T.market.open(); });
ok(await q(() => window.__tw.trade.boatNear('home')), 'the boat alongside the Driftwood Key dock counts as at the landing');
await q(() => document.querySelector('.twm-panel [data-act="tab"][data-tab="trade"]')?.click());
let txt = await q(() => document.querySelector('.twm-panel').innerText.replace(/\s+/g, ' '));
ok(/Trade goods/.test(txt) && /Coarse sea salt/.test(txt) && /Wanted here/.test(txt), 'the market has a Trade goods tab with the salt aboard, wanted here', txt.slice(0, 200));
const sellBtn = await q(() => { const b = document.querySelector('.twm-panel [data-act="tr-sell"][data-good="salt"][data-n="6"]'); return b ? { t: b.textContent, off: b.disabled } : null; });
ok(sellBtn && !sellBtn.off && /Sell 6 for \d+/.test(sellBtn.t), 'a "Sell 6" button with the total', sellBtn);
const before = await q(() => window.__tw.state.g.money), one = await q(() => window.__tw.economy.quote('home', 'salt', 1).units[0]);
await q(() => document.querySelector('.twm-panel [data-act="tr-sell"][data-good="salt"][data-n="6"]').click());
s = await q(() => ({ money: window.__tw.state.g.money, n: window.__tw.economy.cargoCount('salt'), after: window.__tw.economy.quote('home', 'salt', 1).units[0], note: document.querySelector('.twm-panel .twm-note')?.textContent, runs: window.__tw.state.g.economy.stats.runs }));
ok(s.n === 0 && s.money === before + +sellBtn.t.match(/for (\d+)/)[1] && s.runs === 1, 'sold for the quoted total; a trade run counted', s);
ok(s.after < one, 'the Key now pays less for salt than before the sale', { before: one, after: s.after });
ok(/Sold 6 small sacks of coarse sea salt/.test(s.note || ''), 'the market says what was sold', s.note);
// recovery over the days
await q(() => { window.__tw.state.g.day = 8; });
const later = await q(() => window.__tw.economy.quote('home', 'salt', 1).units[0]);
ok(later > s.after, 'four days later the price has come back', { after: s.after, later });
// a request on the board
const reqDay = await q(() => { for (let d = 8; d < 40; d++) { window.__tw.state.g.day = d; if (window.__tw.economy.requests('home').length) return d; } return 0; });
await q(() => { window.__tw.state.emit('change'); });
txt = await q(() => document.querySelector('.twm-panel').innerText.replace(/\s+/g, ' '));
ok(reqDay > 0 && /Requests/.test(txt) && /(Tilda|Maud)/.test(txt) && /Due by the end of day/.test(txt), 'a Driftwood Key request is posted with its pay and deadline', txt.match(/Requests.{0,200}/)?.[0]);
await q(() => document.querySelector('.twm-panel [data-act="tr-book"]')?.click());
ok(await q(() => window.__tw.economy.booked().length === 1), 'Book it holds the request');
await q(() => window.__tw.market.close());

// ---- save and Continue: the cargo and the records come back
await q(() => { window.__tw.economy.addCargo('coffee', 2, { at: 'volcano', cost: 42 }); window.__tw.state.save(); });
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.economy, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
await q(() => document.querySelector('.twm [data-act="continue"]')?.click()); await q(() => window.__tw.advance(0.3));
s = await q(() => ({ coffee: window.__tw.economy.cargoCount('coffee'), booked: window.__tw.economy.booked().length, runs: window.__tw.state.g.economy.stats.runs, kg: window.__tw.state.holdKgUsed() }));
ok(s.coffee === 2 && s.booked === 1 && s.runs === 1 && Math.round(s.kg) >= 16, 'after Continue: the coffee aboard, the booked request and the run count', s);

// ---- Gullhaven: a counter at the quay once the town is laid out
const gull = await q(async () => {
  const T = window.__tw, I = { x: -1600, z: -3300 };
  for (let i = 0; i < 40 && !(T.town && T.town.layout && T.town.layout.quay); i++) { __twTeleport(I.x + 300, I.z + 300, 'swim'); T.advance(0.5); await new Promise((r) => setTimeout(r, 50)); }
  for (let i = 0; i < 4; i++) T.advance(0.2);
  const c = T.trade.counters.find((x) => x.market === 'cliffs');
  return c ? { x: Math.round(c.x), z: Math.round(c.z), it: T.state.interactables.some((i) => i.id === 'trade-cliffs') } : { quay: !!(T.town && T.town.layout && T.town.layout.quay) };
});
ok(gull && gull.it, 'Gullhaven has a trade counter at the root of the quay', gull);
if (gull && gull.it) {
  const r = await q(() => { const T = window.__tw; T.trade.open('cliffs'); const t = document.querySelector('.twt-panel').innerText.replace(/\s+/g, ' '); T.trade.close(); return t; });
  ok(/Trade at Gullhaven/.test(r) && /Sailcloth/.test(r) && /Handled adze/.test(r), 'its panel sells Gullhaven\'s goods', r.slice(0, 160));
}

ok(h.errors.length === 0, 'no console errors', h.errors.slice(0, 5).join(' | '));
console.log(fails.length ? `${fails.length} FAILED: ${fails.join('; ')}` : 'ALL PASS');
await h.close();
process.exit(fails.length ? 1 : 0);
