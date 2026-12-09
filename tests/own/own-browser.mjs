// Making the boat yours, in the game: node --import ./tests/zone/on-index.mjs tests/own/own-browser.mjs
// Opens the shipyard at the dock, buys helm, light, name and cabin things in the Paint tab with the buttons, checks the
// money and the notes, what is drawn on the boat and in her cabin, rings the bell, saves, reloads the page, continues, and
// checks it all came back. Then the page with ?own=full (everything on). Zero console errors throughout.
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
await q(() => { const T = window.__tw; T.advance(0.5); T.state.g.money = 20000; T.state.emit('money', 20000); });
ok(await q(() => !!(window.__tw.yard && window.__tw.yard.own)), 'the ownership module is running');

// the shipyard's Paint tab
const panel = await q(() => {
  const T = window.__tw; T.yard.open();
  document.querySelector('.twy-panel [data-act="tab"][data-tab="paint"]').click();
  const p = document.querySelector('.twy-panel');
  // (the string lights and their colour are cards in the one "Deck and lights" group, after the deck's own lamps)
  const g = [...p.querySelectorAll('.twy-group')].find((e) => e.textContent === 'Deck and lights'); let cardsOf = g && g.nextElementSibling; while (cardsOf && !cardsOf.classList.contains('twy-cards')) cardsOf = cardsOf.nextElementSibling;
  return { heads: [...p.querySelectorAll('.twy-group')].map((e) => e.textContent), buttons: p.querySelectorAll('[data-act="own"]').length,
    lightsIn: !!(cardsOf && cardsOf.querySelector('[data-act="own"][data-k="string"]') && cardsOf.querySelector('[data-act="own"][data-k="lampcol"]') && cardsOf.querySelector('[data-act="deck"][data-k="string"]')) };
});
ok(['At the helm', 'Deck and lights', 'Her name and burgee', 'Setting out the cabin'].every((x) => panel.heads.includes(x)) && !panel.heads.includes('Deck lights') && panel.lightsIn && panel.buttons > 30,
  'the Paint tab has the new groups, every lamp in the one "Deck and lights" group', panel);
const buy = (k, i) => q(([k, i]) => {
  const T = window.__tw, before = T.state.g.money, b = document.querySelector(`.twy-panel [data-act="own"][data-k="${k}"][data-i="${i}"]`);
  if (!b) return { missing: true };
  b.click();
  return { paid: before - T.state.g.money, note: document.querySelector('.twy-panel .twy-note')?.textContent || '', on: !!document.querySelector(`.twy-panel [data-act="own"][data-k="${k}"][data-i="${i}"].on`) };
}, [k, i]);
const price = (k) => q((k) => window.__tw.yard.own && import('./ownership.js').then((M) => M.ownPrice(k, window.__tw.yard.record.tier)), k);
const buys = [['tiller', 2], ['bell', 1], ['bed', 1], ['string', 2], ['lampcol', 1], ['board', 1], ['letters', 2], ['bows', 1], ['table', 2], ['shelves', 1], ['trophies', 1], ['charts', 1], ['quilt', 1]];
for (const [k, i] of buys) {
  const r = await buy(k, i), p = await price(k);
  ok(!r.missing && r.paid === p && r.on && /\.$/.test(r.note), `bought ${k} for ${p}`, r);
}
const again = await buy('bell', 0), back = await buy('bell', 1);
ok(again.paid === 0 && back.paid === 0, 'switching back to as built and to a thing already paid for is free', [again.paid, back.paid]);
const locked = await q(() => { const b = document.querySelector('.twy-panel [data-act="own"][data-k="bell"][data-i="3"]'); return { lock: b && b.classList.contains('locked'), title: b && b.title }; });
ok(locked.lock && /\.$/.test(locked.title), 'the wreck bell is locked until found, and says why', locked);
const poor = await q(() => { const T = window.__tw; T.state.g.money = 10; document.querySelector('.twy-panel [data-act="own"][data-k="bed"][data-i="2"]').click(); return { money: T.state.g.money, note: document.querySelector('.twy-panel .twy-note.bad')?.textContent || '' }; });
ok(poor.money === 10 && /^Not enough money: .+ costs \d+ coins and you have 10\.$/.test(poor.note), 'too little money: nothing changes and the note says why', poor.note);

// drawn on the boat
const drawn = async () => q(() => {
  const T = window.__tw, O = T.yard.own, st = T.boat.debug.st; T.boat.restoreRig({ anchor: 1 }); for (let i = 0; i < 12; i++) { st.hoist = 0; T.advance(0.35); }   // (at anchor, the sails down a while)
  return { shown: O.shown, kids: O.group.children.map((m) => m.name), bell: !!O.bell, strung: !!(O.strung && O.strung.length), saved: T.state.g.own, tri: O.triangles(),
    tiller: T.boat.debug.model.tiller.children.some((m) => /^own/.test(m.name)), hoist: st.hoist };
});
await q(() => { window.__tw.yard.close(); });
const d1 = await drawn();
ok(d1.shown.tiller === 2 && d1.shown.bell === 1 && d1.kids.includes('own-bows') && d1.bell && d1.tiller, 'the boat shows the tiller, the bell and the bow boards', d1);
ok(d1.strung, 'the string lights are hung once the sails are down', d1.kids);
ok(d1.tri < 30000, 'within the triangle budget', d1.tri);
// the bell: stand beside it, E rings it
const rang = await q(() => {
  const T = window.__tw, O = T.yard.own; const s0 = O.bell; if (!s0) return { none: true };
  O.ring(0); T.advance(0.2); return { swing: O.bell.swing };
});
ok(!rang.none && Math.abs(rang.swing) > 0.01, 'the bell swings when rung', rang);
// below: the cabin is furnished
const below = await q(async () => {
  const C = await import('./cabins.js'), T = window.__tw, cab = C.buildInterior(T.yard.record.tier, T.yard.record.up || {});
  const names = cab.group.children.map((m) => m.name), spots = cab.plan.spots.map((s) => s.id); cab.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  return { names, spots };
});
ok(below.names.includes('own-furniture') && below.names.includes('own-wallchart'), 'her cabin is built with the table, the shelf and the wall chart', below);
await q(() => { window.__tw.state.save(); window.__tw.advance(0.3); });

// save, reload, continue
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
await q(() => { window.__tw.freeze = true; });
ok(await title('continue'), 'continue the saved game');
await q(() => window.__tw.advance(1));
const d2 = await drawn();
const sorted = (o) => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v));
ok(sorted(d2.saved) === sorted(d1.saved), 'the record came back from the save', d2.saved);
ok(sorted(d2.shown) === sorted(d1.shown) && d2.bell && d2.strung && d2.tiller, 'and the boat is drawn as before', { bell: d2.bell, strung: d2.strung, tiller: d2.tiller, kids: d2.kids, hoist: d2.hoist });
console.log(h.errors.length ? h.errors.slice(0, 8).join('\n') : 'no console errors');
ok(!h.errors.length, 'no console errors');
await h.close();

// everything on: ?own=full
const f = await open('index.html', 'mute=1&own=full');
f.page.setDefaultTimeout(240000);
await f.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
const full = await f.page.evaluate(() => { const T = window.__tw; T.freeze = true; T.boat.debug.st.hoist = 0; T.advance(4); const O = T.yard.own; return { shown: Object.keys(O.shown).length, kids: O.group.children.map((m) => m.name), tri: O.triangles() }; });
ok(full.shown >= 10 && full.kids.includes('own-bows'), '?own=full draws everything', full);
console.log(f.errors.length ? f.errors.slice(0, 8).join('\n') : 'no console errors with ?own=full');
ok(!f.errors.length, 'no console errors with ?own=full');
await f.close();
console.log(fails.length ? `${fails.length} FAILED` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
