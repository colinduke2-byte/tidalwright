// The rules of the one message place on a touch screen (touchcards.js createSayQueue), in node.
//   node --import ./tests/zone/on-index.mjs tests/ui/touchcards-node.mjs
import { createSayQueue, SAY } from '../../touchcards.js';
let bad = 0; const ok = (m, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (i !== '' ? '  ' + i : '')); if (!c) bad++; };
{ const Q = createSayQueue(); Q.see('a', 'Saved', true, 0); Q.see('b', '<b>New bird</b> Laughing gull', true, 0); ok('one at a time, first come first', Q.step(0) === 'Saved');
  ok('it stays long enough to be read', Q.step(SAY.min - 0.1) === 'Saved'); ok('then the next', /gull/.test(Q.step(SAY.min + 0.1)), Q.waiting); }
{ const Q = createSayQueue(); Q.see('a', 'Too deep to anchor here', true, 0); Q.step(0); Q.see('a', '', false, 0.5); ok('gone from its module: still read to the end', Q.step(1) !== ''); ok('and then it goes', Q.step(6) === ''); }
{ const Q = createSayQueue(); Q.see('a', 'one', true, 0); Q.step(0); Q.see('b', 'two', true, 0.2); Q.see('b', '', false, 1); ok('a notice whose module let it go is still shown in its turn', Q.step(3) === 'two'); }
{ const Q = createSayQueue(); Q.see('a', 'Coins 5', true, 0); Q.step(0); Q.see('a', 'Coins 9', true, 0.3); ok('a number that moves is the same message', Q.step(0.4) === 'Coins 9' && Q.waiting === 0); Q.see('a', 'Sold', true, 0.5); ok('another line from the same module waits', Q.step(0.6) === 'Coins 9' && Q.waiting === 1); }
{ const Q = createSayQueue(); Q.see('h', 'step', true, 0, true); ok('what stands shows when nothing is new', Q.step(0) === 'step'); Q.see('a', 'news', true, 1); ok('news goes before it', Q.step(1) === 'news'); Q.see('a', '', false, 2); ok('and it comes back', Q.step(9) === 'step'); Q.see('h', '', false, 10, true); ok('until it is no longer true', Q.step(10) === ''); }
{ const Q = createSayQueue(); Q.see('a', 'news', true, 0); Q.step(0); ok('a card with buttons is alone', Q.step(0.5, true) === ''); ok('what it cut short comes after', Q.step(3) === 'news'); }
{ const Q = createSayQueue(); for (let i = 0; i < 12; i++) Q.see('s' + i, 'line ' + String.fromCharCode(97 + i), true, 0); ok('never a long tail', Q.waiting === SAY.keep, Q.waiting); ok('nor old news', Q.step(SAY.stale + 1) === ''); }
{ const Q = createSayQueue(); Q.see('a', 'same', true, 0); Q.step(0); Q.see('b', 'same', true, 0.1); ok('not twice', Q.waiting === 0); }
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
