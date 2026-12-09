// node --import ./tests/zone/on-index.mjs tests/econ-wire/browser.mjs
// The Phase 7 modules on the one price source, in the real game: the workshop's bench price comes from economy.js, a trading ship's
// sailcloth is held in the economy's hold at the economy's price, and the co-op stall has an economy to ask. Exits 1 on a failure or console error.
import { open } from '../zone/harness.mjs';
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${info !== '' ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); if (!cond) bad++; };
const h = await open('index.html', 'play=1&hour=11');
h.page.setDefaultTimeout(300000);
await h.page.waitForFunction(() => window.__tw.traders && window.__tw.crafting && window.__tw.economy && window.__tw.coopTrade, null, { timeout: 300000 });
const o = await h.ev(async () => {
  const tw = window.__tw, S = tw.state, E = tw.economy, T = tw.traders, P = tw.player, B = tw.boat, o = {};
  tw.freeze = true; S.g.time = 11 * 50; tw.advance(1);
  // the workshop: ask for the bench's cloth price through the panel's own path (the price source is private, so read it via a purchase)
  const Cr = tw.crafting; S.g.money = 5000;
  const q = E.quote('cliffs', 'sailcloth', 1, 'buy').units[0], rest = 38, k = Math.min(2, Math.max(0.5, q / rest));
  const before = S.g.money; const r = Cr.buy('cloth');
  o.cloth = { r: r && (r.text || r.reason), paid: before - S.g.money, expect: Math.round(Math.max(1, 12 * k) * 1) };
  // a trading ship: sailcloth goes to the economy's hold
  B.position.set(3000, 0, 1200); P.setMode('helm'); T.put(0, 3045, 1215, 0.2, 0.5); tw.advance(1);
  S.g.money = 5000; S.g.traders = null; P.onInteract(1);
  const cargo0 = E.cargoCount('sailcloth'), tq = T.quote('skylark', 'sailcloth');
  const res = T.act('buy', { good: 'sailcloth' });
  o.trader = { tq, res: res && res.text, cargo: E.cargoCount('sailcloth') - cargo0, price: E.quote('cliffs', 'sailcloth', 1, 'buy').units[0] };
  T.close();
  o.stall = tw.coopTrade.priceOf(['f', 'sardine', 0.1, 0.15, 0.1, 'rod', 0, 'Sardine']);
  return o;
});
ok('the bench\'s cloth costs what economy.js says, scaled to the bench (not the fixed table)', o.cloth.paid > 0 && Math.abs(o.cloth.paid - o.cloth.expect) <= 1, o.cloth);
ok('the Skylark sells sailcloth into the economy\'s hold, at a price from economy.js', o.trader.cargo >= 1 && o.trader.res && /Bought/.test(o.trader.res) && o.trader.tq && o.trader.tq.price >= Math.floor(o.trader.price * 1.1) - 1, o.trader);
ok('the co-op stall still prices a fish (market.js: the economy has no fish price)', o.stall > 0, o.stall);
const errs = h.errors;
console.log(errs && errs.length ? `console errors: ${errs.join(' | ')}` : 'no console errors');
await h.close();
process.exit(bad || (errs && errs.length) ? 1 : 0);
