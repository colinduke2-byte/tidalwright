// The shared shop pieces (shop-ui.js), no browser.
//   node --import ./tests/zone/on-index.mjs tests/market/shop-ui-node.mjs
// SH-06 one rule for a price you cannot pay; SH-04 two presses for a big purchase; SH-23 "Sell one" sells the least fresh;
// SH-12 the tab keys.
import { BIG_BUY, needMore, canPay, fmtCoins, priceCell, buyButton, createConfirm, sellRow, jumpBar, leastFreshFirst, tabStep, stepId } from '../../shop-ui.js';
import { SHOP_TEXT } from '../../shop-text.js';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };

ok('needMore is the shortfall, never below zero', needMore(400, 240) === 160 && needMore(100, 240) === 0 && needMore(240, 240) === 0);
ok('canPay at exactly the price', canPay(240, 240) && !canPay(241, 240));
ok('coins are written with thousands commas', fmtCoins(38000) === '38,000' && fmtCoins(12.4) === '12');

// SH-06: one rule for the Buy button
{
  const poor = buyButton({ price: 400, money: 240, key: 'b-rod', data: { act: 'buy', up: 'rod' } });
  ok('a Buy you cannot pay for is disabled', / disabled/.test(poor), poor);
  ok('and its title says how much more you need', poor.includes(`title="${SHOP_TEXT.needMore('160')}"`));
  ok('and it is not gold', !/class="[^"]*\bgo\b/.test(poor));
  const rich = buyButton({ price: 400, money: 1000, key: 'b-rod', data: { act: 'buy', up: 'rod' } });
  ok('a Buy you can pay for is live and gold', !/ disabled/.test(rich) && /class="go"/.test(rich), rich);
  ok('it carries its data and key', rich.includes('data-act="buy"') && rich.includes('data-up="rod"') && rich.includes('data-key="b-rod"'));
  const cell = priceCell(400, 240);
  ok('the price cell is dim and says what is missing', /class="twm-val dim"/.test(cell) && cell.includes(SHOP_TEXT.needMore('160')), cell);
  ok('a price you can pay is not dim and has no shortfall line', !/dim/.test(priceCell(400, 400)) && !/sh-need/.test(priceCell(400, 400)));
}

// SH-04: a big purchase takes two presses
{
  const c = createConfirm();
  ok('the threshold is 500 coins', BIG_BUY === 500 && c.needs(500) && !c.needs(499));
  ok('a small purchase goes ahead at once', c.ask('a', 120) === true && c.pending === null);
  ok('a big one waits on the first press', c.ask('boat', 38000) === false && c.isPending('boat'));
  const waiting = buyButton({ price: 38000, money: 50000, key: 'boat', data: { act: 'tier' }, confirm: c });
  ok('the waiting button reads "Confirm" with the price', waiting.includes(SHOP_TEXT.confirmBuy('38,000')), waiting);
  ok('a press on something else starts again', c.ask('paint', 800) === false && !c.isPending('boat') && c.isPending('paint'));
  ok('the second press on the same thing goes ahead', c.ask('paint', 800) === true && c.pending === null);
  c.ask('boat', 38000); c.clear();
  ok('clear() forgets the first press', !c.isPending('boat') && c.ask('boat', 38000) === false);
  const poorWaiting = buyButton({ price: 38000, money: 10, key: 'boat', confirm: c });
  ok('a button you cannot pay for never reads Confirm', !poorWaiting.includes('Confirm') && / disabled/.test(poorWaiting));
}

// SH-23 and the sell row
{
  const its = [{ id: 1, f: 0.9 }, { id: 2, f: 0.4 }, { id: 3, f: 0.7 }];
  ok('Sell one takes the least fresh first', leastFreshFirst(its, (x) => x.f)[0].id === 2 && its[0].id === 1);
  const r = sellRow({ key: 'bagsnapper', name: 'Snapper', n: 3, where: 'in the bag', sub: '3 kg', value: 1234, data: { where: 'bag', id: 'snapper' }, tag: 'Wanted: an order' });
  ok('a sell row has both buttons with their data', r.includes('data-act="sell-one"') && r.includes('data-act="sell-group"') && r.includes('data-id="snapper"') && r.includes('Sell all 3'), r);
  ok('it shows the value with commas and the tag', r.includes('1,234') && r.includes('Wanted: an order'));
  ok('Sell one says which fish it sells', r.includes(`title="${SHOP_TEXT.sellOneTitle}"`));
  ok('a single fish has no Sell all', / hidden>/.test(sellRow({ name: 'Tuna', n: 1, value: 150 })));
}

// SH-12: tab keys
{
  const k = (code, extra = {}) => ({ code, ...extra });
  ok('[ and Page Up go back, ] and Page Down go on', tabStep(k('BracketLeft')) === -1 && tabStep(k('PageUp')) === -1 && tabStep(k('BracketRight')) === 1 && tabStep(k('PageDown')) === 1);
  ok('other keys and Ctrl combinations do nothing', tabStep(k('KeyE')) === 0 && tabStep(k('BracketLeft', { ctrlKey: true })) === 0);
  ok('stepping wraps round', stepId(['a', 'b', 'c'], 'c', 1) === 'a' && stepId(['a', 'b', 'c'], 'a', -1) === 'c' && stepId(['a'], 'a', 1) === 'a');
}

ok('a sell row without a value leaves the price to its buttons', !/twm-val/.test(sellRow({ key: 'k', name: 'K', n: 2, data: {}, oneLabel: 'Sell one for 3', allLabel: 'Sell all 2 for 6' })) && /twm-val/.test(sellRow({ key: 'k', name: 'K', n: 2, value: 6, data: {} })));
ok('the group buttons name their heading', jumpBar([['live', 'Live bait'], ['cut', 'Cut <bait>']]) === '<div class="sh-jump"><button data-jump="live" data-key="jump-live">Live bait</button><button data-jump="cut" data-key="jump-cut">Cut &lt;bait&gt;</button></div>');

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
