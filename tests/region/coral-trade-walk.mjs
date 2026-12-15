// Brightwater's stall and canoe shed in the real page (Phase 12 task 2.4): one short headless browser check, about two minutes on software GL.
//   node --import ./tests/zone/on-index.mjs tests/region/coral-trade-walk.mjs
// index.html?region=coral at mid morning with the boat off Brightwater's jetty. You walk up to the stall keeper, and E (the nearest
// interactable, as the game's E finds it) talks to her and opens her stall. On the panel's own buttons you buy taro (into the pantry),
// sell a far coral fish from the bag and unload two sacks of salt from the hold (the boat lies at the jetty). Then E at the canoe shed's
// door opens the shipyard as the shed. No console errors, but the known terrain.js ground shader one (printed as KNOWN).
import { open } from '../dive/harness.mjs';

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + info : ''}`); if (!cond) fails++; };
const t0 = performance.now();
const { register } = await import('node:module'); register('../ship/hooks.mjs', import.meta.url);
const { default: P } = await import('../../regions/coral/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const V = await import('../../regions/coral/village.js');
const RW = P.atlas.islands.find((I) => I.kind === 'ringatoll'), plan = V.villagePlan(RW, RA.shape(RW).height);
const bx = plan.jetty.end.x + 9, bz = plan.jetty.end.z;
const h = await open('index.html', `region=coral&hour=10&mute=1&x=${bx.toFixed(1)}&z=${bz.toFixed(1)}`, { width: 800, height: 450 });
await h.page.waitForFunction(() => window.__tw.regionLoader.state === 'coral', null, { timeout: 90000 }).catch(() => {});
await h.adv(1);
// walk to the keeper (at her stall by mid morning)
let K = null;
for (let k = 0; k < 40; k++) {
  await h.ev(([x, z]) => window.__twTeleport(x, z, 'walk', null, 0, 0.12), [plan.stall.x, plan.stall.z]);
  await h.adv(0.5);
  K = await h.ev(() => { const R = window.__tw.regionLoader.regions.get('coral'), vil = R && R.sys && R.sys.parts.village; return vil ? vil.person('akesin') : null; });
  if (K && K.visible) break;
}
ok('the keeper is at her stall at mid morning', K && K.visible && Math.hypot(K.x - plan.stall.x, K.z - plan.stall.z) < 8, JSON.stringify(K));
const it = await h.ev(([x, z]) => {
  const tw = window.__tw; window.__twTeleport(x, z, 'walk', null, 0, 0.12);
  const p = tw.player.position, near = tw.state.nearestInteractable(p.x, p.z);
  return near ? { id: near.id, label: near.label } : null;
}, [K.x + 1, K.z]);
ok('E next to her talks to her (her E answers in the chain)', it && it.id === 'brightwater-akesin', JSON.stringify(it));
const S0 = await h.ev(() => {
  const tw = window.__tw, p = tw.player.position; tw.state.nearestInteractable(p.x, p.z).use();
  return { open: tw.trade.isOpen, stall: tw.trade.stall, title: document.querySelector('.twt-panel .twm-head b')?.textContent, money: tw.state.g.money };
});
ok('talking to her opens the Brightwater stall', S0.open && S0.stall === 'coral' && S0.title === 'The Brightwater stall', JSON.stringify(S0));

// buy taro on the panel
const B = await h.ev(async () => {
  const tw = window.__tw; tw.state.g.money = 500; tw.state.emit('change');
  const before = tw.cooking.pantry.taro || 0, b = document.querySelector('.twt-panel [data-act="st-buy"][data-line="taro"][data-n="1"]'); b.click();
  return { before, after: tw.cooking.pantry.taro || 0, money: tw.state.g.money, note: document.querySelector('.twt-panel .twm-note')?.textContent };
});
ok('the Buy button puts a taro root in the pantry and takes the coins', B.after === B.before + 1 && B.money < 500, JSON.stringify(B));

// sell a far coral fish from the bag
const F = await h.ev(async () => {
  const tw = window.__tw, st = tw.state;
  st.addCatch({ speciesId: 'bluestripesnapper', name: 'Bluestripe snapper', length: 0.35, weight: 0.8, method: 'rod' }); st.emit('change');
  const m0 = st.g.money, b = document.querySelector('.twt-panel [data-act="st-fish"][data-sp="bluestripesnapper"]'); if (!b) return { button: false };
  b.click();
  return { button: true, gained: st.g.money - m0, left: st.g.bag.filter((f) => f.speciesId === 'bluestripesnapper').length, note: document.querySelector('.twt-panel .twm-note')?.textContent };
});
ok('a far coral fish sells from the bag', F.button && F.gained > 0 && F.left === 0, JSON.stringify(F));

// unload salt from the hold (the boat lies off the jetty)
const C = await h.ev(async () => {
  const tw = window.__tw, st = tw.state;
  tw.economy.addCargo('salt', 2, { at: 'cays', cost: 10 }); st.emit('change');
  const m0 = st.g.money, b = document.querySelector('.twt-panel [data-act="st-sell"][data-line="salt"][data-n="2"]'); if (!b || b.disabled) return { button: !!b, disabled: b && b.disabled };
  b.click();
  return { button: true, gained: st.g.money - m0, salt: tw.economy.cargoCount('salt'), note: document.querySelector('.twt-panel .twm-note')?.textContent };
});
ok('two sacks of salt unload at the jetty for coins', C.button && C.gained > 0 && C.salt === 0, JSON.stringify(C));
const rec = await h.ev(() => JSON.stringify(window.__tw.state.g.regionTrade?.coral?.mk || {}));
ok('the stall\'s record moved (taro, the fish, the salt)', /taro/.test(rec) && /fish:bluestripesnapper/.test(rec) && /salt/.test(rec), rec);
await h.shot('coral-stall');
await h.ev(() => window.__tw.trade.close());

// the canoe shed
const Y = await h.ev(([x, z]) => {
  const tw = window.__tw; window.__twTeleport(x, z, 'walk', null, 0, 0.12);
  const p = tw.player.position, near = tw.state.nearestInteractable(p.x, p.z); if (!near) return null;
  const id = near.id; near.use();
  const r = { id, open: tw.yard.isOpen, title: document.querySelector('.twy-head b')?.textContent, body: document.querySelector('.twy-body')?.textContent || '' };
  tw.yard.close(); return r;
}, [plan.shed.door.x, plan.shed.door.z]);
ok('E at the canoe shed opens the shipyard as the shed', Y && Y.id === 'brightwater-shed' && Y.open && Y.title === 'The Brightwater canoe shed', JSON.stringify(Y && { id: Y.id, open: Y.open, title: Y.title }));
ok('it sells only the coral yard\'s boats (none on this branch until the outrigger lands)', Y && !/Cutter|Schooner|Brigantine/.test(Y.body) && /No boat is for sale here yet|Outrigger/i.test(Y.body));
await h.adv(0.5);
const known = h.errors.filter((e) => /vTwShoreK|twWetK/.test(e)), errs = h.errors.filter((e) => !known.includes(e));
if (known.length) console.log(`KNOWN  terrain.js's ground shader fails to link in the coral chain: ${known.length} error(s)`);
ok('no console errors', errs.length === 0, errs.slice(0, 5).join(' | '));
await h.close();
console.log(`(${((performance.now() - t0) / 1000).toFixed(0)} s)`);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
