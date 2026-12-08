// node tests/deck/deck-node.mjs : deck looks and boat lights, the data side and the build (no browser): prices per boat factor,
// what fits which boat, save and load, the co-op string, and every boat built with every option on (no NaN, no runaway size,
// the colours really change, the built lantern hides and comes back).
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const { SHARED } = await import('../../shared.js');
const Y = await import('../../shipyard.js');
const DL = await import('../../boatlooks.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

// ── prices ──
const fac = Y.TIERS.map((T, i) => `${T.id} ${DL.boatFactor(i)}`);
ok('boat factors as docs/PROGRESSION.md item 4', DL.boatFactor(0) === 1 && DL.boatFactor(4) === 1 && DL.boatFactor(5) === 1 && DL.boatFactor(1) === 1.5 && DL.boatFactor(6) === 1.5
  && DL.boatFactor(2) === 2 && DL.boatFactor(3) === 3, fac.join(', '));
ok('a look costs its price times the factor', DL.DECK_KEYS.every((k) => DL.lookPrice(k, 0) === DL.DECK_LOOKS[k].price && DL.lookPrice(k, 3) === DL.DECK_LOOKS[k].price * 3 && DL.lookPrice(k, 1) === Math.round(DL.DECK_LOOKS[k].price * 1.5 / 5) * 5));
ok('every option has a name, every look a hint that ends in a full stop', DL.DECK_KEYS.every((k) => DL.DECK_LOOKS[k].opts.every((o) => typeof o[0] === 'string' && o[0].length > 2) && /\.$/.test(DL.DECK_LOOKS[k].hint)));
const all = DL.DECK_KEYS.reduce((n, k) => n + DL.DECK_LOOKS[k].price * (DL.DECK_LOOKS[k].opts.length - 1), 0);
ok('the whole set is a late sink, not a wall (sloop under 10,000, three-master under 30,000)', all < 10000 && all * 3 < 30000, `${all} and ${all * 3}`);

// ── fits ──
ok('the dinghy has no deck, rail, awning or rail lamps; every boat takes covers and a lantern', !DL.fits(4, 'deck') && !DL.fits(4, 'rail') && !DL.fits(4, 'awning') && !DL.fits(4, 'string')
  && Y.TIERS.every((T, i) => DL.fits(i, 'covers') && DL.fits(i, 'lantern')));
ok('the big boats take everything', [0, 1, 2, 3, 6].every((t) => DL.DECK_KEYS.every((k) => DL.fits(t, k))), [0, 1, 2, 3, 6].map((t) => DL.DECK_KEYS.filter((k) => !DL.fits(t, k)).join('+') || '-').join(' '));
RIG[0].deckLooks = { awning: false }; ok('a boat can opt out in RIG[tier].deckLooks', !DL.fits(0, 'awning')); delete RIG[0].deckLooks;
ok('fittedLook drops what does not fit', JSON.stringify(DL.fittedLook({ deck: 1, awning: 2, lantern: 1 }, 4)) === '{"lantern":1}');

// ── save and load ──
const raw = { v: 1, boats: { 0: { look: { deck: 2, rail: 9, awning: 1, bogus: 3 }, paid: { deck: [2, 2, 1, 99], awning: [] } }, x: { look: { deck: 1 } }, 3: { look: { lantern: 3 }, paid: { lantern: [3] } } } };
const c = DL.cleanDeck(JSON.parse(JSON.stringify(raw)));
ok('a saved record is cleaned: only paid looks stay chosen, bad values go', JSON.stringify(c) === '{"v":1,"boats":{"0":{"look":{"deck":2},"paid":{"deck":[2,1]}},"3":{"look":{"lantern":3},"paid":{"lantern":[3]}}}}', c);
ok('an empty or broken record is a fresh one', JSON.stringify(DL.cleanDeck(null)) === '{"v":1,"boats":{}}' && JSON.stringify(DL.cleanDeck({ boats: 5 })) === '{"v":1,"boats":{}}');
ok('cleaning twice changes nothing', JSON.stringify(DL.cleanDeck(c)) === JSON.stringify(c));
const look = { deck: 3, rail: 2, fittings: 1, hatch: 3, awning: 1, covers: 4, lantern: 2, string: 1, glow: 1 };
ok('the co-op string carries every look', JSON.stringify(DL.decodeDeck(DL.encodeDeck(look))) === JSON.stringify(look), DL.encodeDeck(look));
ok('an empty or short string reads as built', JSON.stringify(DL.decodeDeck('')) === '{}' && JSON.stringify(DL.decodeDeck('2')) === '{"deck":2}' && JSON.stringify(DL.decodeDeck(42)) === '{}');

// ── built on every boat ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model;
const listeners = {};
const state = { g: { money: 1e6, deck: null }, on(ev, f) { (listeners[ev] ||= []).push(f); }, emit() {}, save() {} };
let rec = Y.cleanYard({ tier: 0, owned: [0, 1, 2, 3, 4, 5, 6] });
const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
const looks = DL.createBoatLooks({ state, boat, yard });
ok('the shipyard panel is registered', Y.lookPanels.length === 1);
const full = { deck: 1, rail: 1, fittings: 1, hatch: 1, awning: 1, covers: 1, lantern: 3, string: 1, glow: 1 };
const colSum = (m) => { let s = 0; const a = m.geometry.attributes.color.array; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
const finite = (m) => { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
for (const tier of [0, 1, 2, 3, 4, 5, 6, Y.tierOf('yacht')]) {   // (the racing yacht: by her id, not her number)
  rec = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 4, 5, 6, tier] });
  if (tier) refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
  state.g.deck = DL.cleanDeck({}); yard.update(0, 0);
  const plain = colSum(model.hull) + colSum(model.detail);
  for (const variant of [full, { deck: 2, rail: 3, fittings: 2, hatch: 3, awning: 2, covers: 2, lantern: 1, string: 1, glow: 1 }, { rail: 2, lantern: 2, awning: 3 }]) {
    looks.giveAll(variant); yard.update(0, 0);
    const L = looks.shown, kids = looks.group.children, tri = looks.triangles();
    const bad = kids.filter((m) => !finite(m)).map((m) => m.name);
    ok(`tier ${tier} ${DL.encodeDeck(variant)}: built (${kids.map((m) => m.name).join(', ')}; ${tri} triangles)`, !bad.length && tri < 12000 && kids.length <= 4, bad.join(','));
    if (variant === full) {
      ok(`tier ${tier}: the colours change`, Math.abs(colSum(model.hull) + colSum(model.detail) - plain) > 1);
      ok(`tier ${tier}: draws only what fits`, JSON.stringify(L) === JSON.stringify(DL.fittedLook(full, tier)), L);
      if (DL.fits(tier, 'awning')) {
        boat.debug.st.hoist = 0; yard.update(1, 0); const early = !!looks.group.children.find((m) => m.name === 'deck-awning');
        yard.update(2, 0); const aw = looks.group.children.find((m) => m.name === 'deck-awning');
        ok(`tier ${tier}: the awning is rigged a little after the sails are down and struck when they go up`, !early && aw && aw.visible && ((boat.debug.st.hoist = 1), yard.update(0, 0), !aw.visible));
      }
    }
  }
  // back to as built: the colours and the stern lantern return
  looks.giveAll({}); yard.update(0, 0);
  ok(`tier ${tier}: back to as built`, Math.abs(colSum(model.hull) + colSum(model.detail) - plain) < 1e-3 && looks.group.children.length === 0 && model.bundles.cover === null);
}
// the lamp slot: lit at night by the rail lamps and the cabin glow, given back by day
rec = Y.cleanYard({ tier: 3, owned: [0, 1, 2, 3] }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
looks.giveAll(full); SHARED.lamp.value = 1; yard.update(0, 0);
const P = SHARED.lampPos.value[5];
ok('at night the rail lamps light the free lamp slot', P.w > 0 && SHARED.lampCol.value[5].x > 0, [P.w, SHARED.lampCol.value[5].x]);
SHARED.lamp.value = 0; yard.update(0, 0);
ok('by day it is given back', P.w === 0);
P.w = 30; SHARED.lampCol.value[5].set(1, 1, 1); SHARED.lamp.value = 1; yard.update(0, 0);
ok('a slot the shipyard\'s lanterns hold is left alone', P.w === 30 && SHARED.lampCol.value[5].x === 1);
// the deck lamps took the slot while the lanterns' glass was dark for a moment (a refit at night): once the lanterns burn
// again and hold it (SHARED.lampHold), the deck lamps give it up and leave the lanterns' light alone
P.w = 0; yard.update(0, 0);
const mine = P.w > 0 && P.w !== 30;
(SHARED.lampHold || (SHARED.lampHold = []))[5] = true; P.w = 30; SHARED.lampCol.value[5].set(1, 1, 1); yard.update(0, 0); yard.update(0, 0);
ok('the deck lamps give the slot back to the shipyard\'s lanterns when they hold it', mine && P.w === 30 && SHARED.lampCol.value[5].x === 1, [mine, P.w]);
SHARED.lampHold[5] = false; P.w = 0; SHARED.lampCol.value[5].set(0, 0, 0);
// below deck: the furniture is built into the cabin (cabins.js CABIN_HOOKS), and a change rebuilds it
const CAB = await import('../../cabins.js');
for (const tier of [0, 1, 2, 3, 6, 7, 8, Y.tierOf('junk'), Y.tierOf('yacht'), Y.tierOf('ketch')]) {
  rec = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 6, tier] }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
  looks.giveAll({}); yard.update(0, 0);
  const k0 = CAB.CABIN_HOOKS.key.map((f) => f(rec)).join(''), plain = CAB.buildInterior(tier, { bunk: 1 });
  looks.giveAll({ bedding: 1, rug: 1, pictures: 2, cablamp: 1 }); yard.update(0, 0);
  const k1 = CAB.CABIN_HOOKS.key.map((f) => f(rec)).join(''), cab = CAB.buildInterior(tier, { bunk: 1 });
  const names = cab.group.children.map((m) => m.name);
  const body = (g) => g.group.children.find((m) => m.name === 'cabin-body').geometry.attributes.color.array;
  let diff = 0; { const a = body(plain), b = body(cab); for (let i = 0; i < a.length; i++) diff += Math.abs(a[i] - b[i]); }
  ok(`tier ${tier}: the cabin is furnished (bedding recoloured, rug, lamp, pictures) and rebuilt on a change`, k0 !== k1 && names.includes('cabin-furniture') && names.includes('cabin-pictures') && diff > 1
    && cab.plan.lamps.length >= Math.min(6, plain.plan.lamps.length + 1), { names: names.join(','), lamps: [plain.plan.lamps.length, cab.plan.lamps.length], diff: Math.round(diff) });
}
// the pearl lugger's cabin under her deckhouse and the catamaran's saloon in her bridge-deck house: you sit on the
// starboard settee, the galley is forward of it, the berth with the bunk part, and E sleeps there at night
for (const tier of [7, 8, Y.tierOf('yacht')]) {   // (and the racing yacht's little cabin under her doghouse)
  const { plan } = CAB.buildInterior(tier, { bunk: 1 }), ids = plan.spots.map((x) => x.id), st = plan.spots.find((x) => x.id === 'stove');
  ok(`tier ${tier}: a ${plan.room} to sit in, with a berth, the hatch and a galley forward of the seat`, CAB.hasCabinFor(tier) && plan.sit && plan.bunk && ['up', 'bunk', 'stove', 'sink'].every((k) => ids.includes(k))
    && plan.seat && st.z > plan.seat.z && plan.seat.z > plan.za && plan.sole < plan.yc - 0.85, { room: plan.room, ids: ids.join(','), seat: plan.seat, stove: st && st.z });
  ok(`tier ${tier}: no berth without the bunk part`, !CAB.buildInterior(tier, {}).plan.spots.some((x) => x.id === 'bunk'));
  ok(`tier ${tier}: the cabin furnishings fit her`, ['bedding', 'rug', 'pictures', 'cablamp'].every((k) => DL.fits(tier, k)));
}
ok('the lugger has a cabin and the catamaran a saloon', CAB.buildInterior(7, {}).plan.room === 'cabin' && CAB.buildInterior(8, {}).plan.room === 'saloon');
looks.giveAll({}); yard.update(0, 0);
ok('the dinghy and the skiff have no cabin things', !DL.fits(4, 'rug') && !DL.fits(5, 'pictures'));
// co-op: the host sends the look of the boat she sails; a guest draws the host's, not her own
{
  const w = {}, hostNet = { mode: 'host' }, sH = { g: { deck: null }, on() {} };
  let recH = Y.cleanYard({ tier: 3, owned: [0, 3] });
  const yH = { get record() { return recH; }, get shown() { return recH; }, update() {} };
  rec = recH; refitBoatModel(model, ocean.look, Y.specOf(recH, 0));
  const host = DL.createBoatLooks({ state: sH, boat, yard: yH, net: hostNet, w });
  host.giveAll({ deck: 2, awning: 1, lantern: 1, rug: 1, bogus: 3 }); yH.update(0, 0);
  ok('the host puts her boat\'s look in the shared world block', w.deck === DL.encodeDeck({ deck: 2, awning: 1, lantern: 1, rug: 1 }), w.deck);
  const sG = { g: { deck: null }, on() {} }, guestNet = { mode: 'guest', hostPresence: () => ({ w }) };
  const yG = { get record() { return Y.cleanYard({ tier: 0 }); }, get shown() { return recH; }, update() {} };
  const guest = DL.createBoatLooks({ state: sG, boat, yard: yG, net: guestNet });
  yG.update(0, 0);
  ok('a guest draws the host\'s look on the host\'s boat (and keeps her own record empty)', JSON.stringify(guest.shown) === JSON.stringify({ deck: 2, awning: 1, lantern: 1, rug: 1 }) && JSON.stringify(sG.g.deck.boats) === '{}', guest.shown);
}
console.log(fails ? `${fails} checks failed` : 'every check passed');
process.exit(fails ? 1 : 0);
