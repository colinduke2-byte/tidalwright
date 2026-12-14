// node tests/fishing/release-rules.mjs : Phase 9 gameplay leftovers. The endangered-fish release rule (fight.js ENDANGERED), the
// journal's catchable flag and price line for release and aquarium species, and the tiger shark as a targeted catch-and-release
// fish (tackle.js TARGETED: a fish head by a wreck at dusk with chum out). Node only, no browser.
import { load } from '../tackle/load.mjs';
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, set innerHTML(v) {}, set textContent(v) {} });
globalThis.document = globalThis.document || { createElement: el, head: el(), body: el() };
const FT = await load('fight.js'), T = await load('tackle.js'), F = await load('fishing.js'), SL = await load('sealife.js');
const CK = await load('cooking.js'), J = await load('journal.js'), C = await load('catch.js');
const { createGameState } = await load('state.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
const spOf = (id) => SL.ALL_SPECIES.find((s) => s.id === id);

// ---- endangered fish: catch and release, whatever the method
const E = [...FT.ENDANGERED];
ok('every endangered id is a species in the game', E.every((id) => spOf(id)), E.filter((id) => !spOf(id)));
ok('every endangered species is release-only (never bagged, never sold)', E.every((id) => FT.ruleOf(id) === 'release' && FT.ruleOf(spOf(id)) === 'release' && !FT.canBag(id)));
ok('the prickly redfish (endangered, picked up by hand) is now release-only; it was a keeper with a market price', FT.ruleOf('pineapplecucumber') === 'release' && spOf('pineapplecucumber').catch?.hand === true);
ok('every endangered species that can be caught pays the scientist\'s register; the hammerhead is never caught (sharks.js)',
  E.filter((id) => id !== 'hammerhead').every((id) => CK.onRegister(id)) && !FT.rodCatchable(spOf('hammerhead')), E.filter((id) => id !== 'hammerhead' && !CK.onRegister(id)));
ok('keepers stay keepers (snapper, mahi, tuna)', ['snapper', 'mahi', 'tuna'].every((id) => FT.ruleOf(id) === 'keep'));
{
  const st = createGameState(); st.addCatch = () => { throw new Error('a released animal must not reach the bag'); };
  const log = C.createCatchLog(st), seen = [];
  st.on('released', (e) => seen.push(e));
  const where = log.add({ speciesId: 'pineapplecucumber', name: 'Prickly redfish', length: 0.5, weight: 2, method: 'hand' });
  ok('a prickly redfish picked up by hand is measured, photographed and put back: not bagged, counted as released', where === null && seen.length === 1 && seen[0].photo === true && seen[0].how === 'hand' && (st.g.stats.released | 0) === 1, seen);
}

// ---- the journal: release and aquarium species are catchable, and say how
{
  const I = (id) => J.speciesInfo(spOf(id));
  ok('garibaldi (the aquarium hand net takes it) shows as catchable, with the aquarium rule', I('garibaldi').catchable && I('garibaldi').rule === 'aquarium');
  ok('goliath, the prickly redfish and the tiger shark show as catchable, catch and release, with no market price', ['goliath', 'pineapplecucumber', 'tigershark'].every((id) => I(id).catchable && I(id).rule === 'release' && I(id).typicalPrice === 0));
  ok('the endangered ones are marked endangered; the tiger shark is not', I('goliath').endangered && I('pineapplecucumber').endangered && !I('tigershark').endangered);
  ok('the hammerhead and the whale shark stay "cannot be caught" (watched, never caught)', !I('hammerhead').catchable && !I('whaleshark').catchable && I('hammerhead').rule === null);
  ok('a keeper still has its typical market price', I('snapper').catchable && I('snapper').rule === 'keep' && I('snapper').typicalPrice > 0);
}

// ---- the tiger shark: targeted with a fish head by a wreck at dusk with chum
{
  const share = (kind, lure, hour, chum) => { const t = F.biteTable(kind, lure, 30, { hour, chum }); const i = t.ids.indexOf('tigershark'); return i < 0 ? 0 : t.w[i] / t.W; };
  const best = share('wreck', 'fish-head', 18.5, 1), noon = share('wreck', 'fish-head', 12, 0), plain = share('wreck', 'bait', 12, 0), open = share('open', 'fish-head', 18.5, 1);
  ok('fish head by a wreck at dusk with chum out: a fifth to a third of the bites are tiger sharks', best >= 0.2 && best <= 0.35, (best * 100).toFixed(1) + '%');
  ok('the same bait at noon with no chum: a few in a hundred; float bait at noon: about one in a hundred', noon > 0.03 && noon < 0.09 && plain < 0.015, [(noon * 100).toFixed(1), (plain * 100).toFixed(2)]);
  ok('open water at dusk with chum works too', open >= 0.2 && open <= 0.4, (open * 100).toFixed(1) + '%');
  ok('chum and the hour each raise it (the slick and the evening are the plan)', share('wreck', 'fish-head', 18.5, 1) > share('wreck', 'fish-head', 18.5, 0) && share('wreck', 'fish-head', 18.5, 0) > share('wreck', 'fish-head', 12, 0));
  ok('no other species is changed by TARGETED (targetFactor is 1 for them)', ['snapper', 'goliath', 'blacktip', 'cobia'].every((id) => T.targetFactor(spOf(id), 'fish-head', { hour: 18.5, chum: 1 }) === 1));
  const ts = spOf('tigershark');
  ok('a tiger shark is a rod fish, released on the leader, and the register pays for it', FT.rodCatchable(ts) && FT.ruleOf('tigershark') === 'release' && FT.BEHAVIOUR.tigershark.tool === 'leader' && CK.onRegister('tigershark'));
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
