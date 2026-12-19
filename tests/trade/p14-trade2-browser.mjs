// Phase 14 (trade2) in the real page: one short headless run, software GL.
//   node --import ./tests/zone/on-index.mjs tests/trade/p14-trade2-browser.mjs
// index.html?region=coral at mid morning. The Brightwater stall sells bait into the tackle box (C-03) and its panel closes when you walk
// off (F-01); the bag's Pantry tab lists a dish, an ingredient, a good and a craft supply (E-02); Release asks first, Keep keeps the fish.
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height);
const h = await open('index.html', `region=coral&hour=10&mute=1&x=${(plan.jetty.end.x + 9).toFixed(1)}&z=${plan.jetty.end.z.toFixed(1)}`, { width: 800, height: 450 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 90000 }).catch(() => {});
await h.adv(1);
await h.ev(([x, z]) => window.__twTeleport(x, z, 'walk', null, 0, 0.12), [plan.stall.x, plan.stall.z]);
await h.adv(0.5);

// C-03: the stall's bait goes into the tackle box
const B = await h.ev(([x, z]) => {
  const tw = window.__tw; tw.state.g.money = 500; tw.trade.openStall('coral', { x, z });
  const before = tw.fishing.tackle.count('live-shrimp'), b = document.querySelector('.twt-panel [data-act="st-buy"][data-line="live-shrimp"][data-n="1"]'); if (!b) return { button: false };
  b.click();
  return { button: true, before, after: tw.fishing.tackle.count('live-shrimp'), money: tw.state.g.money, note: document.querySelector('.twt-panel .twm-note')?.textContent };
}, [plan.stall.x, plan.stall.z]);
ok('C-03: Buy puts a pack of live shrimp in the tackle box and takes the coins', B.button && B.after === B.before + 8 && B.money < 500 && /tackle box/.test(B.note || ''), JSON.stringify(B));
const L = await h.ev(() => {
  const tw = window.__tw, T = tw.fishing.tackle, out = []; T.add('popper', 2);   // two on the line already: one more reaches the box's three
  for (let i = 0; i < 4; i++) { const b = document.querySelector('.twt-panel [data-act="st-buy"][data-line="popper"][data-n="1"]'); if (b && !b.disabled) b.click(); out.push(T.count('popper')); }
  return out;
});
ok('C-03: a lure is kept to three, as at the Driftwood Key shop', L[2] === 3 && L[3] === 3, JSON.stringify(L));

// F-01: walking off closes the stall's panel
await h.ev(([x, z]) => window.__twTeleport(x + 60, z, 'walk', null, 0, 0.12), [plan.stall.x, plan.stall.z]);
await h.adv(0.5);
// (the game is paused while a panel is open, so the game's own loop does not call the region's tick: call it as the region does each frame it runs)
const W = await h.ev(() => { window.__tw.trade.regionTick(0.1, 'coral'); const pl = window.__tw.player; return { open: window.__tw.trade.isOpen, mode: pl.mode, x: +pl.position.x.toFixed(1), z: +pl.position.z.toFixed(1) }; });
ok("F-01: the Brightwater stall closes when you walk away from it", W.open === false, JSON.stringify({ ...W, stall: [plan.stall.x, plan.stall.z] }));

// E-02: the bag's Pantry tab and the Release confirm
await h.ev(() => {
  const g = window.__tw.state.g; g.cook = g.cook || {}; g.cook.pantry = { ...(g.cook.pantry || {}), lime: 2 }; g.cook.goods = { ...(g.cook.goods || {}), oil: 1 };
  g.craft = g.craft || { v: 1, stock: {}, made: {} }; g.craft.stock = { ...(g.craft.stock || {}), thread: 3 };
  window.__tw.state.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 0.3, weight: 0.5, method: 'rod' }); window.__tw.state.emit('change');
});
await h.page.keyboard.press('Tab'); await h.adv(0.3);
const tabs = await h.ev(() => [...document.querySelectorAll('.inv-tab')].map((t) => t.textContent));
ok('E-02: the bag has a Pantry tab', tabs.includes('Pantry'), tabs.join());
await h.ev(() => [...document.querySelectorAll('.inv-tab')].find((t) => t.textContent === 'Pantry').click());
const T = await h.ev(() => document.querySelector('.inv-list, .inv-body, .inv-panel')?.textContent || document.body.textContent);
ok('E-02: it lists an ingredient, a good and a craft supply', /Lime/.test(T) && /Fish oil/.test(T) && /Waxed thread/.test(T), T.slice(0, 200));
await h.ev(() => [...document.querySelectorAll('.inv-tab')].find((t) => t.textContent === 'Bag').click());
const R = await h.ev(() => {
  const n0 = window.__tw.state.g.bag.length; document.querySelector('.inv-row [data-a="release"]').click();
  const asked = !!document.querySelector('.inv-row [data-a="release-yes"]'), n1 = window.__tw.state.g.bag.length;
  document.querySelector('.inv-row [data-a="release-no"]').click();
  return { asked, kept: n1 === n0 && window.__tw.state.g.bag.length === n0 };
});
ok('E-02: Release asks first, and Keep keeps the fish', R.asked && R.kept, JSON.stringify(R));
await h.adv(0.5);
const known = h.errors.filter((e) => /vTwShoreK|twWetK/.test(e)), errs = h.errors.filter((e) => !known.includes(e));
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
