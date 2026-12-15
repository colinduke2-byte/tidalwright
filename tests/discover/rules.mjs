// Discovery hints in node: the saved flags have defaults, the morning tip order, the outpost map mark, and the text rules.
//   node --import ./tests/zone/on-index.mjs tests/discover/rules.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const { tipsOf, cardTips, nextCardTip, TOASTS, MENU_TIPS, TIPS } = await import('../../tips.js');
const { createGameState } = await import('../../state.js');
const { MODES } = await import('../../modes.js');
const OP = await import('../../outposts.js');
let fails = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ': ' + extra : ''}`); if (!cond) fails++; };

// an old save has no state.g.tips: the defaults appear and nothing breaks
const S = createGameState(); delete S.g.tips;
const t = tipsOf(S);
ok('defaults for a save without tips', t.seen && t.outposts && t.card && t.cardDay === 0 && S.g.tips === t);
S.g.tips = { seen: 'x', outposts: null, card: [], cardDay: 'a' }; tipsOf(S);
ok('a damaged tips record is repaired', typeof S.g.tips.seen === 'object' && !Array.isArray(S.g.tips.card) && S.g.tips.cardDay === 0);

// the morning card: menu entries first, then the mode's tips, one at a time, until none is left
for (const id of ['normal', 'survival']) {
  const all = cardTips(id), seen = {}; const order = [];
  for (let i = 0; i < 40; i++) { const n = nextCardTip(id, seen); if (!n) break; order.push(n.id); seen[n.id] = 1; }
  ok(`${id}: every tip is shown once, then none`, order.length === all.length && new Set(order).size === all.length && nextCardTip(id, seen) === null, `${order.length} tips`);
  ok(`${id}: includes its modes.js tips`, MODES[id].tips.every((x) => all.some((q) => q.text === x)));
}
ok('menu tips come first and name the pause menu entries', cardTips('normal').slice(0, 3).map((q) => q.id).join() === 'crew,skills,camera'
  && /Travel and crew/.test(MENU_TIPS[0].text) && /Skills/.test(MENU_TIPS[1].text) && /press 3/.test(MENU_TIPS[2].text));

// text rules: sentence case, no exclamation marks, no emoji
const texts = [...Object.values(TOASTS).flatMap((x) => [x.title, x.line]), ...MENU_TIPS.map((q) => q.text)];
ok('texts are plain sentences', texts.every((x) => /^[A-Z]/.test(x) && !/[!]/.test(x) && !/[\u{1F300}-\u{1FAFF}]/u.test(x)), '');

// the map mark for an outpost site comes only once you have been near it
{
  const world = { mapPlaces: [], groundAt: () => -20, dock: null }, player = { position: { x: 0, y: 0, z: 0 }, mode: 'walk' }, boat = { position: { x: 0, y: 0, z: 0 } };
  const O = OP.createOutposts({ scene: null, world, state: S, player, boat, market: null, camera: null, home: null });
  const marks = () => world.mapPlaces.filter((m) => m.outpost && /outpost site/.test(m.name));
  const sites = O.sites;
  if (!sites.length) console.log('SKIP outposts placed (needs the full world): no sites in this harness');
  else {
    S.g.tips.outposts = {}; O.refreshMap();
    ok('no site is marked before you have been near one', marks().length === 0);
    S.g.tips.outposts[sites[0].id] = 1; O.refreshMap();
    ok('a site you have been near is marked, always shown', marks().length === 1 && marks()[0].always === true);
  }
}
// the guided first hour (firsthour.js) runs alone: no morning card or toast while it is on, the card as soon as it is over
{
  const { createTips, guiding } = await import('../../tips.js');
  const G = createGameState(); G.hour = () => 7;
  G.g.firstHour = { choice: 'guided', done: false, off: false };
  const T = createTips({ state: G, player: { mode: 'helm', position: { x: 0, z: 0 } }, boat: { position: { x: 0, z: 0 } } });
  for (let i = 0; i < 40; i++) T.update(0.5);
  ok('no morning card while the guided first hour runs', guiding(G) && tipsOf(G).cardDay === 0 && !Object.keys(tipsOf(G).card).length);
  G.g.firstHour.done = true; for (let i = 0; i < 4; i++) T.update(0.5);
  ok('the card shows once the first hour is over', !guiding(G) && tipsOf(G).cardDay === G.g.day && Object.keys(tipsOf(G).card).length === 1);
  ok('skipped, turned off or an old save: never held', !guiding({ g: { firstHour: { choice: 'skipped' } } }) && !guiding({ g: { firstHour: { choice: 'guided', off: true } } }) && !guiding({ g: {} }));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
