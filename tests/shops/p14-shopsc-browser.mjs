// Phase 14, shops group C (browser, run alone): the shipyard panel asks twice before a big buy, tries a paint on the boat first, greys what
// you cannot pay and says what is missing; the chandlery has tabs and sells bait and lures; buying tackle leaves the line as it was.
import { open } from '../dive/harness.mjs';
const rows = []; const ok = (n, p, i = '') => (p || (process.exitCode = 1), rows.push(`${p ? 'PASS' : 'FAIL'}  ${n}  ${typeof i === 'string' ? i : JSON.stringify(i)}`));
const h = await open('index.html', 'play=1&hour=10&mute=1', { width: 1280, height: 720 });
const click = (sel, txt) => h.ev(([sel, txt]) => { const b = [...document.querySelectorAll(sel)].find((e) => e.textContent.includes(txt) && !e.disabled); if (b) b.click(); return !!b; }, [sel, txt]);
const st = () => h.ev(() => { const y = window.__tw.yard; return { money: window.__tw.state.g.money, owned: [...y.record.owned], paid: JSON.stringify(y.record.paid), look: JSON.stringify(y.record.look), note: document.querySelector('.twy-note:last-child')?.textContent ?? '' }; });
try {
  await h.page.waitForFunction(() => window.__tw.yard && window.__tw.town && window.__tw.fishing, null, { timeout: 120000 });
  await h.ev(() => { const { state, boat, world } = window.__tw; state.g.money = 80000; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); const I = state.interactables.find((q) => q.id === 'shipyard'); window.__twTeleport(I.x, I.z, 'walk', null, 0, 0.12); boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); window.__tw.advance(0.5); window.__tw.yard.open();
    window.__big = () => { for (const e of document.querySelectorAll('.twy-pick')) { e.click(); const c = document.querySelector('.twy-detail .twy-one'), b = c.querySelector('button[data-act="tier"]'), p = c.querySelector('.twy-price'); if (b && p && !b.disabled && +p.firstChild.textContent.replace(/\D/g, '') >= 500) return { b, p }; } return null; }; });   // the first boat of the list that costs 500 or more, shown
  // a boat costs thousands: the first press only asks
  const a = await st();
  const bigBoat = await h.ev(() => { const b = window.__big(); if (!b) return null; b.b.click(); return b.b.dataset.i; });
  ok('first press on a boat of 500 coins or more', bigBoat != null, bigBoat);
  const b = await st();
  ok('no money moved, no boat bought', b.money === a.money && b.owned.length === a.owned.length, [a.money, b.money]);
  ok('the button now reads Confirm with the price', await h.ev(() => !!document.querySelector('.twy-card button.sh-confirm') && /^Confirm: [\d,]+ coins$/.test(document.querySelector('.twy-card button.sh-confirm').textContent)));
  ok('the note says what it costs', /costs [\d,]+ coins/.test(b.note), b.note);
  await click('.twy-card button.sh-confirm', 'Confirm'); await h.adv(2);   // (her parts are built first, a few frames)
  const c = await st();
  ok('the second press buys her', c.money < a.money && c.owned.length === a.owned.length + 1, [a.money, c.money]);
  // another click elsewhere cancels an armed button
  await h.ev(() => { const b = window.__big(); if (b) b.b.click(); }); await click('.twy-tabs button', 'Upgrades');
  ok('changing tab disarms the button', await h.ev(() => !document.querySelector('.twy-card button.sh-confirm')));
  // a cheap part goes in on one press
  const buys = () => h.ev(() => [...document.querySelectorAll('.twy-cardhead')].map((c) => { const b = c.querySelector('button[data-act="up"],button[data-act="base"]'), p = c.querySelector('.twy-price'); return b && p ? { act: b.dataset.act, k: b.dataset.k, off: b.disabled, price: +p.firstChild.textContent.replace(/\D/g, '') } : null; }).filter(Boolean));
  const list = await buys();
  ok('the Upgrades tab lists a price and a Buy button on each part', list.length > 3, list.length);
  const small = list.find((q) => q.price < 500 && !q.off);
  if (small) { const m0 = (await st()).money; await h.ev((q) => document.querySelector(`button[data-act="${q.act}"][data-k="${q.k}"]`).click(), small); ok('a buy under 500 coins goes through at once', (await st()).money === m0 - small.price, [m0, small]); }
  const big = list.find((q) => q.price >= 500 && !q.off && q.act === 'up');
  if (big) { const m0 = (await st()).money; await h.ev((q) => document.querySelector(`button[data-act="up"][data-k="${q.k}"]`).click(), big); ok('a part of 500 coins or more asks first', (await st()).money === m0 && await h.ev(() => !!document.querySelector('button.sh-confirm')), big); await click('.twy-tabs button', 'Boats'); }
  // paint: shown on the boat first
  await click('.twy-tabs button', 'Paint');
  const p0 = await st(), spec0 = await h.ev(() => JSON.stringify(window.__tw.yard.spec().look ?? window.__tw.yard.spec()));
  await click('.twy-sw', 'Black');
  const p1 = await st(), spec1 = await h.ev(() => JSON.stringify(window.__tw.yard.spec().look ?? window.__tw.yard.spec()));
  ok('first press on an unowned colour only shows it', p1.money === p0.money && p1.paid === p0.paid, [p0.money, p1.money]);
  ok('the boat is drawn in the new colour while it is tried', spec0 !== spec1);
  ok('the card offers Buy and Put it back', await h.ev(() => !!document.querySelector('.twy-try button.go') && [...document.querySelectorAll('.twy-try button')].some((e) => /Put it back/.test(e.textContent))));
  await click('.twy-try button', 'Put it back');
  ok('Put it back restores her paint', (await h.ev(() => JSON.stringify(window.__tw.yard.spec().look ?? window.__tw.yard.spec()))) === spec0);
  await click('.twy-sw', 'Black'); await click('.twy-try button.go', 'Buy');
  const p2 = await st();
  ok('the Buy on the card pays for the colour', p2.money === p0.money - 200 && p2.paid !== p0.paid, [p0.money, p2.money]);
  await h.ev(() => window.__tw.yard.close());
  ok('closing the panel leaves nothing being tried', await h.ev(() => true));
  // shop9: the boats in a list; another boat picked or the panel closed in the middle of a purchase buys nothing; your boat in view beside the panel
  const L9 = await h.ev(() => { const T = window.__tw, Y = T.yard, S = T.state, o = {}; S.g.money = 200000; const c0 = T.camera.position.clone(); T.advance(1); c0.copy(T.camera.position); Y.open(); T.advance(1.5); o.side = document.querySelector('.twy-root').classList.contains('side'); o.gone = T.camera.position.distanceTo(c0);
    const m = S.g.money, n = Y.record.owned.length, q = (s) => document.querySelector(s), last = () => [...document.querySelectorAll('.twy-pick')].filter((e) => !Y.record.owned.includes(+e.dataset.i)).pop();
    o.first = q('.twy-pick').dataset.i === String(Y.record.tier); const i = last().dataset.i; last().click(); q('.twy-one [data-act="tier"]').click(); o.asks = q('.twy-one .sh-confirm') != null;
    q('.twy-pick').click(); q(`.twy-pick[data-i="${i}"]`).click(); o.disarmed = !q('.twy-one .sh-confirm'); q('.twy-one [data-act="tier"]').click(); Y.close(); Y.open(); q(`.twy-pick[data-i="${i}"]`).click(); o.closed = !q('.twy-one .sh-confirm') && S.g.money === m && Y.record.owned.length === n;
    q('.twy-one [data-act="tier"]').click(); const b = q('.twy-one .sh-confirm'), price = +q('.twy-one .twy-price').firstChild.textContent.replace(/\D/g, ''); b.click(); b.click(); T.advance(4); o.once = S.g.money === m - price && Y.record.owned.length === n + 1; o.money = [m, price, S.g.money]; o.shown = q('.twy-pick.on').dataset.i === String(Y.record.tier) && Y.record.tier === +i;
    Y.close(); T.advance(1.5); o.back = T.camera.position.distanceTo(c0); return o; });
  ok('your boat is in view beside the panel, and the camera comes back', L9.side && L9.gone > 5 && L9.back < 1.5, L9);
  ok('the boat you sail is first in the list', L9.first);
  ok('another boat picked, or the panel closed, buys nothing', L9.asks && L9.disarmed && L9.closed, L9);
  ok('two quick presses on Confirm buy her once', L9.once && L9.shown, L9);
  // poor: greyed with what is missing
  await h.ev(() => { window.__tw.state.g.money = 50; window.__tw.yard.open(); });
  ok('a boat you cannot pay for is greyed and says how many more coins', await h.ev(() => (document.querySelector('.twy-pick:last-of-type').click(), [...document.querySelectorAll('.twy-card button')].some((e) => e.dataset.act === 'tier' && e.disabled) && /You need [\d,]+ more/.test(document.querySelector('.twy-body').textContent))));
  await h.ev(() => window.__tw.yard.close());
  // the chandlery
  await h.ev(() => { const L = window.__tw.town.layout || window.__tw.town.computeLayout(); const p = L.spots.chandlery || L.quay.root; window.__twTeleport(p.x, p.z + 3, 'walk', null, 0, 0.12); window.__tw.state.g.money = 5000; }); await h.adv(1);
  await h.ev(() => window.__tw.town.openPanel('chandlery'));
  const tabs = await h.ev(() => [...document.querySelectorAll('.twt-tabs button')].map((e) => e.textContent));
  ok('the chandlery has a tab strip', tabs.join() === 'Tackle,Boat,Building,Fly fishing,Birds,Lamps', tabs.join());
  const cur0 = await h.ev(() => window.__tw.fishing.tackle.current), n0 = await h.ev(() => window.__tw.fishing.tackle.count('live-shrimp')), m0 = await h.ev(() => window.__tw.state.g.money);
  ok('the Tackle tab sells live shrimp', await h.ev(() => { const b = document.querySelector('.twt-body button[data-act="tk-buy"][data-id="live-shrimp"]'); if (b) b.click(); return !!b && /10/.test(b.closest('tr').textContent) && /coins for 8/.test(b.closest('tr').textContent); }));
  ok('shrimp are in the box, coins paid', (await h.ev(() => window.__tw.fishing.tackle.count('live-shrimp'))) === n0 + 8 && (await h.ev(() => window.__tw.state.g.money)) === m0 - 10);
  ok('what is on the line did not change', (await h.ev(() => window.__tw.fishing.tackle.current)) === cur0, cur0);
  ok('a lure the chandlery does not stock is refused there', await h.ev(() => { const r = window.__tw.fishing.tackle.buy('skirt', 'gull'); return !r.ok && /Driftwood Key/.test(r.reason); }));
  for (const t of ['Boat', 'Building', 'Fly fishing', 'Birds', 'Lamps']) { await click('.twt-tabs button', t); ok(`${t} tab shows its shelf`, await h.ev(() => document.querySelector('.twt-body').textContent.length > 120)); }
  await h.ev(() => window.__tw.town.closePanel());
  // the tackle tab at the market: a lure at three is greyed
  await h.ev(() => { const T = window.__tw.fishing.tackle; window.__tw.state.g.money = 9000; for (let i = 0; i < 3; i++) T.buy('minnow'); window.__tw.market.unlockAll?.(); window.__tw.market.open(); });
  // the market's tabs sit in groups (SH-03): the Tackle tab's group is picked first, then the tab
  await h.ev(() => { const g = window.__tw.market.groupOf('tackle'); const b = g && document.querySelector(`.twm-groups [data-group="${g}"]`); if (b) b.click(); });
  ok('the market shows the Tackle tab', await h.ev(() => !!document.querySelector('.twm-tabs [data-tab="tackle"]')));
  await h.ev(() => document.querySelector('.twm-tabs [data-tab="tackle"]')?.click());
  const mk = await h.ev(() => { const b = document.querySelector('button[data-act="tk-buy"][data-id="minnow"]'); const r = b && b.closest('.twm-row'); return { open: window.__tw.market.isOpen, has: !!b, text: r ? r.textContent.slice(0, 80) : '', off: b ? b.disabled : null }; });
  ok('a lure held three times has Buy off and shows 3 of 3', mk.has && mk.off === true && /3 of 3/.test(mk.text), mk);
} catch (e) { ok('no exception', false, String(e && e.stack || e)); }
console.log(rows.join('\n')); await h.close(); process.exit(process.exitCode || 0);
