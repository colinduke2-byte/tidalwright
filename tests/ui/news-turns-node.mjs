// The one desk for news: a notice waits while another is up or a screen is open, nothing is lost, and lessons wait until they matter.
import { createTurns, noticeUp, GAP, SAY_S, OFFER_HOLD } from '../../reward-turns.js';
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
{ // a notice from elsewhere is up: everything waits, then comes one at a time, in order
  let t = 0, up = true; const timers = [], shown = [];
  const T = createTurns({ now: () => t, up: () => up, later: (fn, ms) => { const x = { fn, at: t + ms }; timers.push(x); return x; }, stop: (x) => { const i = timers.indexOf(x); if (i >= 0) timers.splice(i, 1); } });
  const run = (to) => { while (timers.length) { timers.sort((a, b) => a.at - b.at); if (timers[0].at > to) break; const x = timers.shift(); t = x.at; x.fn(); } t = to; };
  T.take(() => shown.push(['a', t]), 3000); T.take(() => shown.push(['b', t]), 3000);
  run(20000); ok('nothing shows while another notice is up', !shown.length && T.busy() && T.waiting === 2);
  up = false; run(40000); ok('then both show, one after the other, none lost', shown.map((s) => s[0]).join('') === 'ab' && shown[1][1] - shown[0][1] >= 3000 + GAP, JSON.stringify(shown));
  ok('and the desk is free again', !T.busy());
}
{ // what counts as up
  const found = new Set(), cls = new Set(), doc = { body: { classList: { contains: (k) => cls.has(k) } }, querySelector: (q) => (q.split(', ').some((s) => found.has(s)) ? {} : null) };
  const tw = { clock: { t: 100 }, player: { message: '', messageAt: 0 } }; let t = 1e6;
  const up = () => noticeUp(doc, tw, (t += 10000));
  ok('a clear screen is free', !up());
  tw.player.message = 'x'; tw.player.messageAt = tw.clock.t - SAY_S + 0.1; ok('a line the player is being told holds news', up()); tw.player.message = '';
  cls.add('tw-panel'); ok('an open panel holds news (it would be lost behind it)', up()); cls.delete('tw-panel');
  found.add('.twj-toast.on'); ok('a notice from another module holds news', up()); found.delete('.twj-toast.on');
  found.add('.twfh-offer.on'); const t0 = 5e6; ok('the first hour offer holds news for a while', noticeUp(doc, tw, t0) && noticeUp(doc, tw, t0 + OFFER_HOLD - 1));
  ok('but not for ever', !noticeUp(doc, tw, t0 + OFFER_HOLD + GAP + 1));
  ok('no page: always free', noticeUp(undefined, undefined, 0) === false);
}
{ // the morning card: not on the first day, and a lesson is held until it matters
  const store = new Map(); globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const { createGameState } = await import('../../state.js'), { createTips, tipsOf, nextCardTip, cardTips } = await import('../../tips.js');
  ok('a tip that does not matter yet is passed over, not marked', nextCardTip('normal', {}, (id) => id !== 'crew').id === cardTips('normal')[1].id);
  const G = createGameState(); G.hour = () => 7; let routes = [];
  const T = createTips({ state: G, player: { mode: 'helm', position: { x: 0, z: 0 } }, boat: { position: { x: 0, z: 0 } }, travel: { routes: () => routes } });
  for (let i = 0; i < 60; i++) T.update(0.5);
  ok('no card on the first day', !Object.keys(tipsOf(G).card).length);
  G.g.day = 2; for (let i = 0; i < 4; i++) T.update(0.5);
  ok('the second morning gives a lesson that can be used already', tipsOf(G).card.camera === 1 && !tipsOf(G).card.crew && !tipsOf(G).card.skills, JSON.stringify(tipsOf(G).card));
  routes = [{ a: 'x', b: 'y' }]; G.g.day = 3; for (let i = 0; i < 40; i++) T.update(0.5);
  ok('the skipper lesson comes once there is a route', tipsOf(G).card.crew === 1);
}
process.exitCode = fails ? 1 : 0; console.log(fails ? `${fails} FAILED` : 'ALL PASS');
