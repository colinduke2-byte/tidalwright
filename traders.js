// Phase 7: the trading ships (docs/drafts/phase7-traders.md). Eight named ships sail fixed rounds between the islands.
// Up close each one is a real boat from the ship builder (ship.js buildBoatModel + refitBoatModel: her hull, houses, rig
// and working sails, a captain at the helm, lit cabin windows and side lights at night); far off she is the cheap version
// from trader-boat.js (buildFarTrader, two or three draw calls). They ride the swell, leave a wake (ocean.hulls), steer
// clear of land, of the player's boat and of one another, lie off each port with their sails down, and can be hailed
// (E when close) to trade or take a delivery job.
//
// Who simulates: solo and the co-op host run the fleet (createFleet below, plain numbers, no three.js); the host publishes
// it four times a second (coophome.js publish('tr')) and guests draw the host's ships, dead-reckoned between messages.
// A guest's hail reaches the host as a request ('trh'), so the ship heaves to for a guest as she does for the host.
// Trade and jobs are each player's own (their own coins, materials and save).
//
// The economy interface this file needs (economy.js is the market agent's; it is looked up as window.__tw.economy at
// call time, and every call is guarded, so this file runs without it):
//   economy.quote(islandId, goodId)   -> { buy, sell } coins per unit at that island, or one number for both, or null
//   economy.has(goodId)               -> true when the player can hold this good (cargo)
//   economy.count(goodId)             -> units the player holds
//   economy.give(goodId, n) / economy.take(goodId, n)   -> true when done
//   economy.traded(islandId, goodId, n)                 optional: n > 0 the island's supply grew, n < 0 it shrank
// economy.js's real API is quote(market, good, qty, side), cargoCount, addCargo, takeCargo (and it names goods by its own
// ids). economyForTraders(e) below turns it into the interface above, through TRADER_GOODS; a good with no entry there, and
// any economy that already speaks the interface above, is left as it is (the fallback prices and materials do the rest).
// Without economy.js: a good's price is GOODS[id].price times MARKETS (cheap / dear by island), and only the goods that
// map onto a building material (GOODS[id].mat, home.js) can change hands, through home.addMaterial.
// Save: state.g.traders = { v: 1, job, done: { jobKey: day }, stock: { shipId: { day, n: { good: units }, kg: fresh fish bought that day } } }.
import { stepStow } from './stow.js';
import { isPlainPrompt } from './prompts.js';   // the one list of plain prompts (Phase 14)
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { frameBudget } from './lod.js';
import { ISLANDS } from './atlas.js';
import { ONE } from './places.js';
import { GOOD as ECON_GOOD } from './economy.js';
import { COOK, isFood } from './cooking.js';   // Phase 14 (SH-01 step 3): the fish a ship buys at sea, and at what share of the Key's price
import { fishPic, goodPic } from './shop-pics.js';
import { sellRow, ensureShopCss, buyButton, createPurse, redrawPanel, panelKeys, focusFirst, fmtCoins } from './shop-ui.js';   // Phase 14 (SH-20): the shared shop rows
import { SEA_TEXT } from './trade-words.js';   // Phase 14: the words of fresh fish sold at sea
import { isAction, held } from './controls-settings.js';   // the player's chosen keys
import { createRide, leanOf } from './boatride.js';   // how she rides the sea
import { homeLayer } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// ═════════════════════════════ numbers (tune here) ═════════════════════════════
export const SAIL = {
  cruise: 4.3,          // m/s with the wind free, in the usual breeze (each ship's own `speed` multiplies it)
  closeK: 0.55,         // speed factor hard on the wind (below 0.5 rad off the bow), rising to 1 by 1.2 rad
  windRef: 8,           // m/s of wind for full speed; factor clamped to windLo..windHi
  windLo: 0.55, windHi: 1.15,
  acc: 0.22,            // m/s2
  turn: 0.16,           // rad/s at speed
  standOff: 260,        // m outside an island's radius where a ship lies off its port
  clear: 160,           // m outside an island's radius that no course crosses
  look: 320,            // m from that line at which she starts to bear away
  arrive: 80,           // m from the stand-off point: arrived
  portSecs: 150,        // s lying off a port with the sails down (a game day is 1200 s)
  shoal: 3.5,           // m of water: less than this ahead and she turns for deeper water
  probe: 70,            // m ahead (and on each bow) that she sounds
  probeEvery: 0.6,      // s between soundings
  shyTurn: 0.9, shySecs: 4,
  avoidR: 95,           // m: the player's boat closer than this and ahead of her, she bears away
  avoidNear: 32,        // m: this close anywhere round her, she bears away
  avoidCone: 1.15,      // rad either side of the bow
  avoidTurn: 1.2,       // rad of course change at no distance
  easeR: 130,           // m: with the player's boat this close she eases her sheets so a faster boat can come up
  easeK: 0.7,
  shipR: 85,            // m: the same between two traders
  hoveSpeed: 0.5,       // m/s hove to after a hail
  holdSecs: 25,         // s she stays hove to after the last hail
  holdR: 170,           // m: the player farther off than this and she sails on
  spoutClear: 320,      // m: she keeps her closest approach to a live spout (waterspouts.js: reach 120 m, foot 14 m) at least this far, a ship's length of margin for a spout that wanders
  spoutLook: 1500,      // m: a spout farther off than this is no concern yet
  spoutSecs: 120,       // s ahead: where the spout and she will be (each on her present course and speed) when she judges the closest approach
  spoutTurn: 1.7,       // rad of course change at no distance (she turns at 0.16 rad/s, so she must start early)
};
export const LOD = {
  nearIn: 230, nearOut: 280,   // m from the camera: the full model is shown inside nearIn and dropped outside nearOut
  nearMax: 2,                  // full models drawn at once (the nearest ships)
  prebuild: 650,               // m: her full model is built when she comes this close (once, in slices of the frame's build ledger)
  ropes: 70,                   // m: sheets and halyards are drawn inside this
  waves: 2600,                 // m: beyond this she is not put on the swell (she is a few pixels)
  hull: 400,                   // m: inside this the sea is cut round her hull and she leaves a wake (ocean.hulls)
  sink: 0.12,                  // m: she sits this far below the mean of the swell under her (a laden hull, and her keel stays wet in a trough)
};
export const HAIL = { r: 60, key: 'E' };   // m between the player and the ship's middle for the prompt
export const TRADE = {
  cheapK: 0.7, dearK: 1.45,   // fallback island prices: a good costs this much of its usual price where it is made / wanted
  sellK: 1.1,                 // a trader sells at her home island's price times this
  buyK: 0.9,                  // and buys at the best price on her round times this
  lot: 5,                     // units per click
  stock: 20,                  // units of each good she sells, and takes, in one game day (goods with no economy.js price)
  stockValue: 160,            // coins: with economy.js a unit is a whole parcel (30 to 40 coins, not 3 to 14), so a good's daily stock is
                              // this much value in parcels, 4 to `stock` units. Keeps one ship's trade margin near 500 coins an hour
                              // of play, under the trade income PROGRESSION.md plans for hour 20 (570 an hour from all sources).
  stockMin: 4,
};
export const JOB = {
  base: 80, perKm: 60,        // coins: base + perKm x kilometres carried (missions.js couriers pay 50 + 42 a kilometre and up)
  days: 3,                    // game days to deliver
  arriveR: 220,               // m outside an island's radius that counts as there
  again: 2,                   // days before the same job is offered again
};

// Goods the traders deal in. price: coins per unit at an ordinary island. mat: the home.js building material a unit is,
// when there is one (the only goods that can change hands until economy.js holds the rest as cargo).
export const GOODS = {
  sailcloth: { name: 'sailcloth', price: 14 }, hooks: { name: 'hooks', price: 6 }, lampoil: { name: 'lamp oil', price: 12 },
  irontools: { name: 'iron tools', price: 8, mat: 'iron' }, ironfittings: { name: 'iron fittings', price: 8, mat: 'iron' }, ironfastenings: { name: 'iron fastenings', price: 8, mat: 'iron' },
  smokedmullet: { name: 'smoked mullet', price: 9 }, driedfish: { name: 'dried fish', price: 7 }, curingsalt: { name: 'curing salt', price: 4 }, ice: { name: 'ice', price: 3 },
  nettwine: { name: 'net twine', price: 5, mat: 'rope' }, coconuts: { name: 'coconuts', price: 3 }, palmmatting: { name: 'palm matting', price: 2, mat: 'thatch' },
  coircord: { name: 'coir cord', price: 5, mat: 'rope' }, glazedjars: { name: 'glazed jars', price: 10 }, coffee: { name: 'coffee', price: 16 }, limes: { name: 'limes', price: 4 },
  ginger: { name: 'ginger', price: 6 }, canebaskets: { name: 'cane baskets', price: 5 }, hardwoodpoles: { name: 'hardwood poles', price: 6, mat: 'timber' },
  honey: { name: 'mangrove honey', price: 11 }, coarsesalt: { name: 'coarse salt', price: 3 }, driedsprats: { name: 'dried sprats', price: 5 }, flatwick: { name: 'flat wick', price: 4 },
  lampglass: { name: 'lamp glass', price: 20, mat: 'glass' }, dressedstone: { name: 'dressed stone', price: 3, mat: 'stone' }, firedtiles: { name: 'fired tiles', price: 2, mat: 'brick' },
  soundtimber: { name: 'sound timber', price: 6, mat: 'timber' }, sawntimber: { name: 'sawn timber', price: 6, mat: 'timber' }, oarblanks: { name: 'ash oar blanks', price: 15 }, driedkelp: { name: 'dried kelp', price: 3 },
};
// What each island makes cheaply and pays well for (the draft's section 5), used only while economy.js gives no quote.
export const MARKETS = {
  home:      { cheap: ['smokedmullet', 'driedfish'], dear: ['curingsalt', 'ice', 'nettwine'] },
  cliffs:    { cheap: ['sailcloth', 'irontools', 'ironfittings', 'ironfastenings', 'hooks'], dear: ['coffee', 'oarblanks', 'lampglass'] },
  atoll:     { cheap: ['coconuts', 'coircord', 'palmmatting'], dear: ['glazedjars', 'irontools', 'lampoil'] },
  volcano:   { cheap: ['coffee', 'limes', 'ginger'], dear: ['curingsalt', 'sailcloth', 'irontools'] },
  mangrove:  { cheap: ['canebaskets', 'hardwoodpoles', 'honey'], dear: ['ironfittings', 'lampoil', 'coarsesalt'] },
  cays:      { cheap: ['coarsesalt', 'curingsalt', 'driedsprats'], dear: ['lampoil', 'flatwick', 'lampglass'] },
  kelprock:  { cheap: ['dressedstone', 'glazedjars', 'firedtiles'], dear: ['soundtimber', 'smokedmullet', 'coffee'] },
  whalebone: { cheap: ['sawntimber', 'oarblanks', 'driedkelp'], dear: ['sailcloth', 'ironfastenings', 'lampoil'] },
};

// The ships. boat: the shipyard boat she is built as (shipyard.js tierOf). route: island ids (atlas.js), sailed round and
// round from her home. jobs: from null = the cargo is aboard her and handed over at the hail; else collect it at `from`.
// The Exe is a brigantine in the draft; the ship builder has no square rig yet, so she is built and named as a schooner.
// Jobs whose draft text named a time of day ("before dusk") have that clause left out: the game gives JOB.days days.
export const SHIPS = [
  { id: 'skylark', name: 'Skylark', kind: 'schooner', boat: 'schooner', home: 'cliffs', route: ['cliffs', 'home', 'cays'], speed: 1.05,
    captain: 'Tressa', who: { palette: 'storm', hat: 'cap', kit: false, vary: 'Tressa' }, look: { hull: '#2f4a5e', stripe: '#f0e2b6', canvas: '#f1e7d2' },
    carries: ['sailcloth', 'hooks', 'lampoil', 'irontools'], buys: ['smokedmullet', 'driedfish'],
    alongside: 'She has a cream stripe above the waterline and flat bales lashed under grey canvas.',
    night: 'A hooded oil lamp lights her stern rail while her crew draw a damp canvas cover over the bales.',
    greet: 'Come up on the lee side. The deck cleat there is clear.', tip: 'Buy sailcloth in Gullhaven before the loft starts cutting for the next fit-out.',
    part: 'Take smoked mullet to the cays. The keeper\'s been asking after it.', yes: 'I\'ll take the smoked mullet for the sailcloth.', no: 'That twine is too fine for the net I\'m fitting.',
    jobs: [{ text: 'Deliver 30 metres of sailcloth to Driftwood Key before the sailmaker cuts the ferry\'s new sail.', cargo: '30 metres of sailcloth', from: null, to: 'home' },
      { text: 'Collect the lamp oil from Elowen in Gullhaven and deliver it to the Lantern Cays light.', cargo: 'the lamp oil', from: 'cliffs', to: 'cays' }] },
  { id: 'goodmeasure', name: 'Good Measure', kind: 'lugger', boat: 'lugger', home: 'home', route: ['home', 'whalebone', 'cliffs'], speed: 0.92,
    captain: 'Samuel Mensah', who: { palette: { skin: '#6b4028', skinShade: '#52301e', hair: '#1a1514', shirt: '#c58a3a', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#3d4650', shortsTrim: '#3d4650', accent: '#b8463a' }, hat: false, hair: 'crop', top: 'vest', legs: 'trousers', feet: 'boot', build: 'broad', height: 1.03, face: { shape: 'square', nose: 'broad', beard: 'stubble' }, kit: false, vary: 'Samuel Mensah' }, look: { hull: '#3b3b40', stripe: '#c9b98a', canvas: '#a8553a' },
    carries: ['smokedmullet', 'driedfish'], buys: ['curingsalt', 'ice', 'nettwine'],
    alongside: 'She smells of smoke, and her fish boxes are stacked with the handles facing out.',
    night: 'She shows an amber light over her fish boxes while a deckhand scrapes salt off the hatch cover.',
    greet: 'Keep your bow into the swell until I have your line.', tip: 'Driftwood Key has smoked fish to spare. Bring salt if you want a good exchange.',
    part: 'Snapper are feeding over the sand beside Whalebone\'s kelp on the flood.', yes: 'That sack of dry salt will do for the box of smoked fish.', no: 'Your salt has taken water. I\'d pay for the sack and carry half of it home wet.',
    jobs: [{ text: 'Bring 40 kg of coarse salt from the Lantern Cays to the Driftwood Key smokehouse before the next catch comes in.', cargo: '40 kg of coarse salt', from: 'cays', to: 'home' },
      { text: 'Take 25 kg of smoked mullet from Driftwood Key to the Gull and Anchor in Gullhaven.', cargo: '25 kg of smoked mullet', from: 'home', to: 'cliffs' }] },
  { id: 'greyrain', name: 'Grey Rain', kind: 'sloop', boat: 'sloop', home: 'atoll', route: ['atoll', 'kelprock', 'cliffs'], speed: 0.95,
    captain: 'Lucía Vidal', who: { palette: { skin: '#c48a5e', skinShade: '#a46e46', hair: '#241a18', shirt: '#3f8f86', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#e3d6b4', shortsTrim: '#e3d6b4', accent: '#e0a13a' }, hat: true, hair: 'plait', top: 'camp', legs: 'slops', feet: 'sandal', height: 0.97, face: { shape: 'heart', nose: 'straight' }, kit: false, vary: 'Lucía Vidal' }, look: { hull: '#8a9097', stripe: '#e6e9ea', canvas: '#ece4cf' },
    carries: ['coconuts', 'palmmatting', 'coircord'], buys: ['glazedjars', 'irontools'],
    alongside: 'She has a shallow cargo hatch covered with a clean palm mat.',
    night: 'A low lantern shines through the palm matting while her crew ease a creaking jar rack away from the rail.',
    greet: 'Come alongside from the lagoon side. There\'s coral under the other rail.', tip: 'Palm Ring has coconuts to spare. The potter at Stillwater Rock will take the sound ones.',
    part: 'Wait for the flood if you\'re leaving the lagoon. The pale bar is still showing.', yes: 'The jar holds water. You can have the matting.', no: 'That pot has a crack under the lip. It\'ll leak when we lash it down.',
    jobs: [{ text: 'Carry the palm matting from Palm Ring to Stillwater Rock under a dry cover for the potter\'s packing bench.', cargo: 'the palm matting', from: 'atoll', to: 'kelprock' },
      { text: 'Bring six glazed water jars from Stillwater Rock to Palm Ring to replace the ones broken at the landing.', cargo: 'six glazed water jars', from: 'kelprock', to: 'atoll' }] },
  { id: 'stanne', name: 'St Anne', kind: 'ketch', boat: 'ketch', home: 'volcano', route: ['volcano', 'cliffs', 'cays'], speed: 1.0,
    captain: 'Bess Hart', who: { palette: { skin: '#e8b48c', skinShade: '#cc9068', hair: '#7a4a2c', shirt: '#7f9a52', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#5a4634', shortsTrim: '#5a4634', accent: '#d9822b' }, hat: true, hair: 'bun', top: 'waistcoat', legs: 'trousers', feet: 'shoe', build: 'sturdy', height: 0.98, age: 'adult', face: { shape: 'round', nose: 'button', freckles: true }, kit: false, vary: 'Bess Hart' }, look: { hull: '#4d6b4a', stripe: '#e9dcb8', canvas: '#f3ecdb' },
    carries: ['coffee', 'limes', 'ginger'], buys: ['curingsalt', 'sailcloth', 'irontools'],
    alongside: 'She has lime baskets wedged under her aft bench, with a folded cloth between each basket and the boards.',
    night: 'She has a warm square of light at her hatch while someone below spoons supper into tin bowls.',
    greet: 'Bring a basket if you\'re buying limes. The loose ones will roll straight through your scuppers.', tip: 'Emberpeak\'s coffee is plentiful this week. Gullhaven will take dry sacks.',
    part: 'Shorten sail before you round Emberpeak. The gusts are coming off the slope.', yes: 'I\'ll take the sound sailcloth for the coffee.', no: 'I\'ve ginger under both benches already.',
    jobs: [{ text: 'Deliver 60 kg of dry coffee from Emberpeak to the Gullhaven market.', cargo: '60 kg of dry coffee', from: 'volcano', to: 'cliffs' },
      { text: 'Bring 40 kg of curing salt from the Lantern Cays to Emberpeak before the fish are split for drying.', cargo: '40 kg of curing salt', from: 'cays', to: 'volcano' }] },
  { id: 'ebbtern', name: 'Ebb Tern', kind: 'junk-rigged trader', boat: 'junk', home: 'mangrove', route: ['mangrove', 'atoll', 'home'], speed: 0.95,
    captain: 'Rafael Soto', who: { palette: { skin: '#b07a50', skinShade: '#8f5f3c', hair: '#2a1e1a', shirt: '#a8553a', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#4a4a3a', shortsTrim: '#4a4a3a', accent: '#e3cfa0' }, hat: false, hair: 'queue', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'sandal', height: 1.02, face: { shape: 'long', nose: 'hook', beard: 'stubble' }, kit: false, vary: 'Rafael Soto' }, look: { hull: '#6a4a36', stripe: '#d9b56a', canvas: '#c9955a' },
    carries: ['canebaskets', 'hardwoodpoles', 'honey'], buys: ['curingsalt', 'lampoil', 'ironfittings'],
    alongside: 'She has spare sail battens tied flat under her rail.',
    night: 'An oil lantern throws bars of light across her deck while her watch taps a loose batten back into place.',
    greet: 'Follow my wake through the bend. There\'s a branch just under the outside bank.', tip: 'Iron hinges sell well in the Tangle Isles. The damp has finished off a good many.',
    part: 'Fish the mouth of the channel on the ebb. The small fish come out with the brown water.', yes: 'Those hinges will fit the store shutters. Take the baskets.', no: 'I need straight nails. Those will split the wood when I drive them.',
    jobs: [{ text: 'Carry the cane baskets from the Tangle Isles to Palm Ring before the coconut boats unload.', cargo: 'the cane baskets', from: 'mangrove', to: 'atoll' },
      { text: 'Bring Gullhaven hinges and nails to the Tangle Isles for the store shutters before the next spring tide.', cargo: 'the hinges and nails', from: 'cliffs', to: 'mangrove' }] },
  { id: 'whitesquall', name: 'White Squall', kind: 'cutter', boat: 'cutter', home: 'cays', route: ['cays', 'kelprock', 'cliffs'], speed: 1.0,
    captain: 'Awa Diop', who: { palette: { skin: '#5c3826', skinShade: '#46291b', hair: '#15110f', shirt: '#e6dcc4', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#3d5a6c', shortsTrim: '#3d5a6c', accent: '#e07a3a' }, hat: false, hair: 'headscarf', top: 'smock', legs: 'slops', feet: 'sandal', height: 1.0, face: { shape: 'oval', nose: 'broad' }, kit: false, vary: 'Awa Diop' }, look: { hull: '#e8e4da', stripe: '#3d5a6c', canvas: '#f4f1e6' },
    carries: ['coarsesalt', 'driedsprats'], buys: ['lampoil', 'flatwick', 'lampglass'],
    alongside: 'She has salt whitening the seams of her hatch cover.',
    night: 'She shows a narrow light astern while her crew pass wick tins below, their lids rattling as she rolls.',
    greet: 'Stay outside my stern until the sand goes dark. There\'s a bar between us.', tip: 'Lamp oil gets a better price at the cays than at Gullhaven this week.',
    part: 'Leave the cays on the flood if you need water over the inside bar.', yes: 'That wick fits the lamp. Take a sack of salt.', no: 'I can see water at the bottom of that oil flask.',
    jobs: [{ text: 'Take 50 kg of coarse salt to Stillwater Rock for the fish curer before the next landing of sprats.', cargo: '50 kg of coarse salt', from: null, to: 'kelprock' },
      { text: 'Deliver a fitted lamp pane and flat wick from Gullhaven to the Lantern Cays light.', cargo: 'the lamp pane and flat wick', from: 'cliffs', to: 'cays' }] },
  { id: 'exe', name: 'Exe', kind: 'schooner', boat: 'schooner', home: 'kelprock', route: ['kelprock', 'whalebone', 'volcano'], speed: 0.98,
    captain: 'Nora Finch', who: { palette: { skin: '#f0c4a2', skinShade: '#d49c78', hair: '#a8a49c', shirt: '#4a5a6c', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#33343c', shortsTrim: '#33343c', accent: '#b9523a' }, hat: true, hair: 'bob', top: 'jacket', legs: 'trousers', feet: 'boot', height: 0.99, age: 'old', face: { shape: 'long', nose: 'straight' }, kit: false, vary: 'Nora Finch' }, look: { hull: '#2b2b30', stripe: '#b9523a', canvas: '#e4dcc6' },
    carries: ['dressedstone', 'glazedjars', 'firedtiles'], buys: ['soundtimber', 'coffee', 'smokedmullet'],
    alongside: 'She sits low, with straw showing between the jars in her deck rack.', night: '',
    greet: 'Keep your fender level with my rail. The stone has brought her low.', tip: 'Glazed jars are cheap at Stillwater Rock. Take lidded ones to Palm Ring.',
    part: 'Use the inner berth at Whalebone. The outer steps take the wash on this tide.', yes: 'Those planks will hold the shelves. You can take the glazed jars.', no: 'The timber\'s twisted. I\'d lose too much of it to the plane.',
    jobs: [{ text: 'Carry 180 kg of dressed stone from Stillwater Rock to Emberpeak for the damaged landing step.', cargo: '180 kg of dressed stone', from: 'kelprock', to: 'volcano' },
      { text: 'Bring sound planks from Whalebone to Stillwater Rock to replace the cracked shelves in the pottery store.', cargo: 'the sound planks', from: 'whalebone', to: 'kelprock' }] },
  { id: 'threesisters', name: 'Three Sisters', kind: 'lugger', boat: 'lugger', home: 'whalebone', route: ['whalebone', 'home', 'cliffs'], speed: 0.9,
    captain: 'Femi Adebayo', who: { palette: { skin: '#7a4a30', skinShade: '#5e3622', hair: '#171312', shirt: '#7a2f2a', stripe: '#f0e7d2', trim: '#f0e7d2', shorts: '#4a4438', shortsTrim: '#4a4438', accent: '#e8d9a6' }, hat: 'cap', hair: 'curls', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', height: 1.04, face: { shape: 'oval', nose: 'broad', beard: 'full' }, kit: false, vary: 'Femi Adebayo' }, look: { hull: '#7a2f2a', stripe: '#e8d9a6', canvas: '#e8d9a6' },
    carries: ['sawntimber', 'oarblanks', 'driedkelp'], buys: ['sailcloth', 'ironfastenings', 'lampoil'],
    alongside: 'She has pale oar blanks over her stern, each end wrapped in sacking.', night: '',
    greet: 'Come to my bow. The oar blanks hang past the stern.', tip: 'Ash is cheap at Whalebone after a fresh cutting. Gullhaven pays well for straight blanks.',
    part: 'If Whalebone\'s west point goes grey, get your wet coat out before you cross.', yes: 'I\'ll take the iron fastenings for the ash blanks.', no: 'That canvas has gone thin at the fold. It won\'t last on a working sail.',
    jobs: [{ text: 'Deliver six straight ash blanks from Whalebone to Piran in Gullhaven before he fits out the ferry.', cargo: 'six straight ash blanks', from: 'whalebone', to: 'cliffs' },
      { text: 'Bring the sawn boards from Whalebone to Driftwood Key for the wet end of the jetty.', cargo: 'the sawn boards', from: 'whalebone', to: 'home' }] },
];
// What the traders tell the tavern (town.addRumours), from the draft's section 6.
export const RUMOURS = [
  'The Lantern Cays pans are dry right across. Salt should come down once the sacks reach Gullhaven.',
  'The schooner Skylark was due in Gullhaven on the flood. Look for her in the lee of Driftwood Key if the wind held her there.',
  'There are mackerel outside Palm Ring\'s pass. The terns have been dropping into the same strip of water since dawn.',
  'A bank of rain is building beyond Emberpeak. I\'d take the inside landing while it\'s clear.',
  'Driftwood Key is down to the twine on the mender\'s bench. Take a sound coil if you\'re going that way.',
  'Stillwater Rock has jars stacked under the kiln roof. The potter says she\'ll take less for them when the next firing cools.',
  'The ash came down from the sawyard at Whalebone this morning. Buy the straight blanks before the Gullhaven boats get there.',
  'Fresh water\'s running out of the Tangle Isles. Fish the clear edge of it on the ebb.',
  'A heavy sea broke a pane at the Lantern Cays light. The keeper has the spare in and wants another on the shelf.',
  'The first coffee sacks are ashore at Gullhaven. The stall keeper says another boat is bringing more before the week\'s out.',
];

// ═════════════════════════════ rules (plain numbers: node tests run these) ═════════════════════════════
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const islandOf = (id, list = ISLANDS) => list.find((I) => I.id === id) || null;
export const islandName = (id) => islandOf(id)?.name ?? 'somewhere';
/** "the schooner Skylark". */
export const shipTitle = (D) => `the ${D.kind} ${D.name}`;
const listWords = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

/** A job's pay: by the distance its cargo travels (from the ship's home when the cargo is aboard her), rounded to 10 coins. */
export function jobPay(D, j, islands = ISLANDS) {
  const A = islandOf(j.from || D.home, islands), B = islandOf(j.to, islands);
  const km = A && B ? Math.hypot(B.x - A.x, B.z - A.z) / 1000 : 0;
  return Math.round((JOB.base + JOB.perKm * km) / 10) * 10;
}
// Which economy.js trade good each of the traders' goods is (economy.js GOODS ids). A good left out has no economy price: it
// keeps the fallback price and can be held only as a building material.
export const TRADER_GOODS = {
  sailcloth: 'sailcloth', smokedmullet: 'mullet', driedfish: 'saltfish', coffee: 'coffee', limes: 'limes', ginger: 'ginger',
  coconuts: 'coconuts', coarsesalt: 'salt', curingsalt: 'salt', canebaskets: 'baskets',
};
// (Goods that are a building material of the Key, GOODS[id].mat, stay out of this table on purpose: they go into the Key's store
// through home.addMaterial, which is how the Key is built; the economy's hold would take them off that road.)
/** Units of a good one ship sells and takes in a day. A good that economy.js prices is held in whole parcels, so its stock is a value
 *  (TRADE.stockValue) in parcels at the table price; any other good keeps TRADE.stock units. */
export function dailyStock(good, viaEconomy = true) {
  const g = viaEconomy ? ECON_GOOD[TRADER_GOODS[good]] : null;
  if (!g || !(g.price > 0)) return TRADE.stock;
  return Math.max(TRADE.stockMin, Math.min(TRADE.stock, Math.round(TRADE.stockValue / g.price)));
}
/** The traders' view of economy.js (null when there is no real economy). One unit here is one economy parcel. */
export function economyForTraders(e) {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.has === 'function' && typeof e.give === 'function') return e;   // already speaks the traders' interface
  if (typeof e.quote !== 'function' || typeof e.cargoCount !== 'function' || typeof e.addCargo !== 'function' || typeof e.takeCargo !== 'function') return null;
  const gid = (good) => TRADER_GOODS[good] || null;
  const one = (m, g, side) => { const q = e.quote(m, g, 1, side); return q && q.ok && q.units && q.units[0] > 0 ? q.units[0] : null; };
  return {
    quote(island, good) {   // buy: what a unit costs the player there; sell: what it pays (a market that does not make it sells it dear)
      const g = gid(good); if (!g) return null;
      const sell = one(island, g, 'sell'), buy = one(island, g, 'buy');
      if (sell == null && buy == null) return null;
      return { buy: buy ?? sell, sell: sell ?? buy };
    },
    has: (good) => !!gid(good),
    count: (good) => (gid(good) ? e.cargoCount(gid(good)) | 0 : 0),
    give(good, n) {   // all of it or none: a hold with room for only some gives that back
      const g = gid(good); if (!g || !(n > 0)) return false;
      const k = e.addCargo(g, n) | 0; if (k >= n) return true;
      if (k > 0) e.takeCargo(g, k);
      return false;
    },
    take(good, n) { const g = gid(good); if (!g || !(n > 0) || e.cargoCount(g) < n) return false; return e.takeCargo(g, n) >= n; },
    // a deal with a ship moves her home island's supply (economy.js traded): n > 0 the player sold her parcels, n < 0 bought them
    traded(island, good, n) { const g = gid(good); return !!g && typeof e.traded === 'function' && !!e.traded(island, g, n); },
  };
}

/** Fallback price of a good at an island (coins per unit) while economy.js gives no quote. */
export function fallbackPrice(island, good) {
  const G = GOODS[good], M = MARKETS[island]; if (!G) return 0;
  return G.price * (M && M.cheap.includes(good) ? TRADE.cheapK : M && M.dear.includes(good) ? TRADE.dearK : 1);
}

/** Where a ship lies off an island: outside its radius, on the side of the islands before and after it on her round. */
export function standOffPoint(I, prev, next, depthAt = null) {
  let ux = 0, uz = 0;
  for (const O of [prev, next]) if (O && O !== I) { const d = Math.hypot(O.x - I.x, O.z - I.z) || 1; ux += (O.x - I.x) / d; uz += (O.z - I.z) / d; }
  let l = Math.hypot(ux, uz);
  if (l < 0.2 && prev) { ux = prev.x - I.x; uz = prev.z - I.z; l = Math.hypot(ux, uz); }
  if (l < 1e-6) { ux = 0; uz = 1; l = 1; }
  ux /= l; uz /= l;
  let r = I.r + SAIL.standOff;
  if (depthAt) for (let k = 0; k < 10 && depthAt(I.x + ux * r, I.z + uz * r) > -(SAIL.shoal + 2.5); k++) r += 60;   // out to water she floats in
  return { x: I.x + ux * r, z: I.z + uz * r };
}

/**
 * The fleet: every ship's place, heading, speed and state. islands: [{ id, x, z, r }]. depthAt(x, z): the ground's height
 * there (negative under water), or null (node tests: land is the islands' circles only).
 *   place(clock)  spread the ships along their rounds by the game clock (a new game, a load)
 *   step(dt, env) sail them. env: { windDir (rad, blowing toward), windSpeed, px, pz (the player's boat), hail (ship index or -1) }
 *   encode() / apply(list), guest(dt)   the host's ships for the guests, and a guest following them
 */
/** The course change that keeps a ship clear of the live waterspouts, in rad (+ to port), and whether one worries her.
 *  ship: { x, z, h, v }; spouts: [{ x, z, vx, vz }] (waterspouts.js list: only the live ones). Each spout and the ship are carried
 *  on at their present course and speed for SAIL.spoutSecs; a spout whose closest approach in that time is inside SAIL.spoutClear
 *  turns her away from the side it will pass on, the more the closer it will come. Pure. */
export function spoutAvoid(ship, spouts, out = { turn: 0, near: false }) {
  out.turn = 0; out.near = false;
  if (!spouts || !spouts.length) return out;
  const svx = Math.sin(ship.h) * ship.v, svz = Math.cos(ship.h) * ship.v, H = SAIL.spoutSecs;
  for (const q of spouts) {
    const px = q.x - ship.x, pz = q.z - ship.z, d = Math.hypot(px, pz);
    if (d > SAIL.spoutLook) continue;
    const ux = (q.vx || 0) - svx, uz = (q.vz || 0) - svz, uu = ux * ux + uz * uz;
    const t = uu > 1e-6 ? clamp(-(px * ux + pz * uz) / uu, 0, H) : 0;
    const cx = px + ux * t, cz = pz + uz * t, c = Math.hypot(cx, cz);
    if (c >= SAIL.spoutClear) continue;
    out.near = true;
    // which side it passes her: side > 0 when it lies at a larger bearing than her heading (the same test as the player's boat above,
    // rel >= 0), and she bears away from that side; dead on, she turns the other way
    const side = cx * Math.cos(ship.h) - cz * Math.sin(ship.h), away = side > 0 ? -1 : 1;
    out.turn += away * SAIL.spoutTurn * (1 - c / SAIL.spoutClear) * Math.max(0.35, 1 - d / SAIL.spoutLook);
  }
  out.turn = clamp(out.turn, -SAIL.spoutTurn, SAIL.spoutTurn);
  return out;
}

/** The spouts a ship must keep clear of, from waterspouts.js's list (spouts.list): those with a dark spot on the water or a funnel,
 *  the same ones the player is warned about, as { x, z, vx, vz } into `out` (emptied first). */
export function liveSpouts(list, out = []) {
  out.length = 0;
  if (list) for (const q of list) if (q && (q.dark > 0.02 || q.power > 0)) out.push({ x: q.x, z: q.z, vx: q.vx || 0, vz: q.vz || 0 });
  return out;
}
const _sa = { turn: 0, near: false };
/** In the one connected sea four of the ships stand out toward the far shores on one leg of their round, so the long crossings have a sail on
 *  them: ship id: { leg (the port she is then bound for, as an index of her route), at: [x, z] }. Their ports and trade stay as they were. */
export const VIA = ONE ? { whitesquall: { leg: 1, at: [6900, 1000] }, ebbtern: { leg: 0, at: [4900, 3500] }, skylark: { leg: 0, at: [-900, -6300] }, stanne: { leg: 2, at: [-1700, -5900] } } : {};
export function createFleet({ islands = ISLANDS, ships = SHIPS, depthAt = null } = {}) {
  const fleet = ships.map((D, i) => {
    const R = D.route.map((id) => islandOf(id, islands)), n = R.length;
    const wp = R.map((I, k) => standOffPoint(I, R[(k + n - 1) % n], R[(k + 1) % n], depthAt));
    const V = VIA[D.id], via = V && { leg: V.leg % n, x: V.at[0], z: V.at[1] };
    let len = 0; const legs = wp.map((p, k) => { const q = wp[(k + 1) % n], l = via && via.leg === (k + 1) % n ? Math.hypot(via.x - p.x, via.z - p.z) + Math.hypot(q.x - via.x, q.z - via.z) : Math.hypot(q.x - p.x, q.z - p.z); len += l; return l; });
    return { i, D, wp, legs, len, via, out: false, cruise: SAIL.cruise * (D.speed || 1), x: wp[0].x, z: wp[0].z, h: 0, v: 0, leg: 1 % n, mode: 'sail', wait: 0, hold: 0,
      pt: i * 0.07, shy: 0, shyT: 0, twa: 0, tx: wp[0].x, tz: wp[0].z, th: 0, tv: 0, got: false };
  });
  const pushOut = (S) => {
    for (const I of islands) { const dx = S.x - I.x, dz = S.z - I.z, d = Math.hypot(dx, dz) || 1, R = I.r + SAIL.clear + 20; if (d < R) { S.x = I.x + dx / d * R; S.z = I.z + dz / d * R; } }
  };
  function place(clock) {
    for (const S of fleet) {
      const n = S.wp.length; let s = (((clock * S.cruise * 0.8 / S.len + S.i * 0.37) % 1) + 1) % 1 * S.len, k = 0;
      while (k < n - 1 && s > S.legs[k]) { s -= S.legs[k]; k++; }
      let a = S.wp[k], b = S.wp[(k + 1) % n], l = S.legs[k];
      S.out = false; if (S.via && S.via.leg === (k + 1) % n) { const o = Math.hypot(S.via.x - a.x, S.via.z - a.z); if (s < o) { b = S.via; l = o; S.out = true; } else { a = S.via; s -= o; l -= o; } }   // out: still standing out to it
      const f = clamp(s / (l || 1), 0, 1);
      S.x = a.x + (b.x - a.x) * f; S.z = a.z + (b.z - a.z) * f; S.h = Math.atan2(b.x - a.x, b.z - a.z); S.leg = (k + 1) % n;
      S.v = S.cruise * 0.8; S.mode = 'sail'; S.wait = 0; S.hold = 0; S.shyT = 0; pushOut(S);
      S.tx = S.x; S.tz = S.z; S.th = S.h; S.tv = S.v;
    }
  }
  function step(dt, env) {
    const wd = env.windDir || 0, ws = env.windSpeed ?? SAIL.windRef, hasP = Number.isFinite(env.px) && Number.isFinite(env.pz);
    for (let i = 0; i < fleet.length; i++) {
      const S = fleet[i], W = S.out ? S.via : S.wp[S.leg], dx = W.x - S.x, dz = W.z - S.z, d = Math.hypot(dx, dz);
      const pdx = hasP ? env.px - S.x : 1e9, pdz = hasP ? env.pz - S.z : 1e9, pd = Math.hypot(pdx, pdz);
      if (env.hail === i) S.hold = SAIL.holdSecs;
      if (S.hold > 0) { S.hold -= dt; if (pd > SAIL.holdR) S.hold = 0; }
      if (S.mode === 'port') {
        S.wait -= dt; S.v = Math.max(0, S.v - SAIL.acc * 2 * dt);
        if (S.wait <= 0 && S.hold <= 0) { S.mode = 'sail'; S.leg = (S.leg + 1) % S.wp.length; S.out = !!S.via && S.via.leg === S.leg; }
        S.x += Math.sin(S.h) * S.v * dt; S.z += Math.cos(S.h) * S.v * dt;
        continue;
      }
      let want = Math.atan2(dx, dz), slow = 1, reach = d;
      // shoal water the circles do not cover (a reef, a rock, an outpost): sound ahead and turn for the deeper bow
      if (depthAt && (S.pt -= dt) <= 0) {
        S.pt = SAIL.probeEvery;
        if (depthAt(S.x + Math.sin(S.h) * SAIL.probe, S.z + Math.cos(S.h) * SAIL.probe) > -SAIL.shoal) {
          const gl = depthAt(S.x + Math.sin(S.h + 0.6) * SAIL.probe, S.z + Math.cos(S.h + 0.6) * SAIL.probe), gr = depthAt(S.x + Math.sin(S.h - 0.6) * SAIL.probe, S.z + Math.cos(S.h - 0.6) * SAIL.probe);
          if (S.shyT <= 0) S.shy = gl < gr ? SAIL.shyTurn : -SAIL.shyTurn;
          S.shyT = SAIL.shySecs;
        }
      }
      if (S.shyT > 0) { S.shyT -= dt; want = S.h + S.shy; slow = 0.6; }
      // the player's boat, then the other traders: bear away from a boat ahead or very close
      if (S.hold <= 0 && pd < SAIL.avoidR) {
        const rel = wrap(Math.atan2(pdx, pdz) - S.h);
        if (Math.abs(rel) < SAIL.avoidCone || pd < SAIL.avoidNear) { want += (rel >= 0 ? -1 : 1) * SAIL.avoidTurn * (1 - pd / SAIL.avoidR); reach = SAIL.look; }
      }
      // live waterspouts (waterspouts.js, the same list the player's warnings come from): keep clear of where they will be
      if (env.spouts && env.spouts.length) { const sa = spoutAvoid(S, env.spouts, _sa); if (sa.near) { want += sa.turn; reach = SAIL.look; } }
      if (pd < SAIL.easeR) slow = Math.min(slow, SAIL.easeK);
      for (let j = 0; j < fleet.length; j++) {
        if (j === i) continue;
        const O = fleet[j], ox = O.x - S.x, oz = O.z - S.z; if (Math.abs(ox) > SAIL.shipR || Math.abs(oz) > SAIL.shipR) continue;
        const od = Math.hypot(ox, oz); if (od > SAIL.shipR) continue;
        const rel = wrap(Math.atan2(ox, oz) - S.h);
        if (Math.abs(rel) < SAIL.avoidCone || od < SAIL.avoidNear) { want += (rel >= 0 ? -1 : 1) * SAIL.avoidTurn * (1 - od / SAIL.shipR); reach = SAIL.look; }
      }
      // land, last, so that no course she chooses crosses an island's clear circle: she passes it on the side that course already favours
      if (S.shyT > 0) reach = SAIL.look;
      for (let k = 0; k < islands.length; k++) {
        const I = islands[k], ex = I.x - S.x, ez = I.z - S.z, R = I.r + SAIL.clear;
        if (Math.abs(ex) > R + SAIL.look || Math.abs(ez) > R + SAIL.look) continue;
        const dI = Math.hypot(ex, ez), ux = Math.sin(want), uz = Math.cos(want), along = ex * ux + ez * uz;
        if (dI > R && along <= 0) continue;                          // the island is astern of this course
        const tt = clamp(along, 0, reach);
        if (dI > R && Math.hypot(ex - ux * tt, ez - uz * tt) >= R) continue;   // the course ends short of it, or passes clear
        const cb = Math.atan2(ex, ez), half = dI > R ? Math.asin(R / dI) : Math.PI / 2 + 0.6 * (1 - dI / R), off = wrap(want - cb);
        if (Math.abs(off) < half) want = cb + (off >= 0 ? half : -half);
      }
      const turn = clamp(wrap(want - S.h), -SAIL.turn * dt, SAIL.turn * dt) * clamp(S.v / 2, 0.2, 1);
      S.h = wrap(S.h + turn);
      S.twa = wrap(wd + Math.PI - S.h);
      let target = S.cruise * (SAIL.closeK + (1 - SAIL.closeK) * sstep(0.5, 1.2, Math.abs(S.twa))) * clamp(ws / SAIL.windRef, SAIL.windLo, SAIL.windHi) * slow;
      if (S.hold > 0) target = SAIL.hoveSpeed;
      S.v += clamp(target - S.v, -SAIL.acc * 2 * dt, SAIL.acc * dt);
      S.x += Math.sin(S.h) * S.v * dt; S.z += Math.cos(S.h) * S.v * dt;
      if (S.out) { if (d < SAIL.arrive * 3) S.out = false; } else if (d < SAIL.arrive && S.hold <= 0) { S.mode = 'port'; S.wait = SAIL.portSecs; }
    }
  }
  // co-op: five whole numbers a ship (x, z, heading in hundredths of a radian, speed in tenths, leg * 4 + port + 2 * hove to),
  // one small list per ship (net.js keeps at most 32 entries of a list in a presence block)
  function encode() {
    return fleet.map((S) => [Math.round(S.x), Math.round(S.z), Math.round((wrap(S.h) + Math.PI) * 100), Math.round(S.v * 10), S.leg * 4 + (S.mode === 'port' ? 1 : 0) + (S.hold > 0 ? 2 : 0)]);
  }
  const last = new Float64Array(fleet.length * 5).fill(NaN);
  function apply(list) {
    if (!Array.isArray(list) || list.length !== fleet.length) return false;
    for (let i = 0; i < list.length; i++) { const e = list[i]; if (!Array.isArray(e) || e.length !== 5) return false; for (let k = 0; k < 5; k++) if (!Number.isFinite(e[k])) return false; }
    let same = true; for (let i = 0; same && i < list.length; i++) for (let k = 0; k < 5; k++) if (list[i][k] !== last[i * 5 + k]) { same = false; break; }
    if (same) return true;
    for (const S of fleet) {
      const e = list[S.i]; for (let k = 0; k < 5; k++) last[S.i * 5 + k] = e[k];
      S.tx = e[0]; S.tz = e[1]; S.th = e[2] / 100 - Math.PI; S.tv = e[3] / 10;
      S.leg = (e[4] >> 2) % S.wp.length; S.mode = e[4] & 1 ? 'port' : 'sail'; S.hold = e[4] & 2 ? 1 : 0;
      if (!S.got || Math.hypot(S.tx - S.x, S.tz - S.z) > 150) { S.x = S.tx; S.z = S.tz; S.h = S.th; }
      S.got = true;
    }
    return true;
  }
  function guest(dt, windDir = 0) {
    const k = 1 - Math.exp(-dt * 2.5);
    for (const S of fleet) {
      S.tx += Math.sin(S.th) * S.tv * dt; S.tz += Math.cos(S.th) * S.tv * dt;
      S.x += Math.sin(S.h) * S.tv * dt + (S.tx - S.x) * k; S.z += Math.cos(S.h) * S.tv * dt + (S.tz - S.z) * k;
      S.h = wrap(S.h + wrap(S.th - S.h) * k); S.v = S.tv; S.twa = wrap(windDir + Math.PI - S.h);
    }
  }
  return { ships: fleet, place, step, encode, apply, guest };
}

// ═════════════════════════════ Phase 14 (SH-01 step 3): fresh fish bought at sea ═════════════════════════════
// Each ship buys fresh fish (not salted, smoked or dried; COOK.atSea.minFresh or better) at COOK.atSea.k of the Driftwood Key price,
// up to COOK.atSea.kgDay kilograms a day. The answer for a full hold far from land; the Key and Gullhaven still pay more.
/** Can a ship buy this item? fresh(item) -> 0..1. */
export const seaFish = (f, fresh) => !!f && !f.loot && !f.pres && isFood(f.speciesId) && fresh >= COOK.atSea.minFresh;
/** What she pays for one fish, from its Driftwood Key price (market.js price). */
export const seaPrice = (keyPrice) => Math.max(1, Math.floor((+keyPrice || 0) * COOK.atSea.k));
/** Of `items` (in order), the ones she takes with `kgLeft` kilograms of room left today: each that still fits. */
export function seaTake(items, kgLeft) {
  const out = []; let left = Math.max(0, kgLeft);
  for (const f of items) { const w = Math.max(0, f.weight || 0); if (w <= left + 1e-9) { out.push(f); left -= w; } }
  return out;
}

/** The saved record, mended (an old save has none). */
export function cleanTraderSave(r) {
  const o = r && typeof r === 'object' ? r : {};
  const job = o.job && typeof o.job === 'object' && SHIPS.some((D) => D.id === o.job.ship) && [0, 1].includes(o.job.i) && ['collect', 'deliver'].includes(o.job.stage) && Number.isFinite(o.job.day) ? { ship: o.job.ship, i: o.job.i, stage: o.job.stage, day: o.job.day } : null;
  const done = {}, stock = {};
  if (o.done && typeof o.done === 'object') for (const k in o.done) if (Number.isFinite(o.done[k])) done[k] = o.done[k];
  if (o.stock && typeof o.stock === 'object') for (const D of SHIPS) { const s = o.stock[D.id]; if (s && Number.isFinite(s.day) && s.n && typeof s.n === 'object') { const n = {}; for (const g in s.n) if (GOODS[g] && Number.isFinite(s.n[g])) n[g] = s.n[g]; stock[D.id] = { day: s.day, n }; if (Number.isFinite(s.kg) && s.kg > 0) stock[D.id].kg = s.kg; } }
  return { v: 1, job, done, stock };
}

// ═════════════════════════════ the game side ═════════════════════════════
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export async function createTraders({ scene, world, state, player, boat, ocean = null, camera = null, net = null,
  get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  const SHIP = await import('./ship.js'), YARD = await import('./shipyard.js'), FARM = await import('./trader-boat.js'), { SHARED, LAYER, twinMaterial } = await import('./shared.js');
  let CHAR = null, coopHub = null;
  import('./character.js').then((m) => { CHAR = m; }).catch(() => {});
  import('./coophome.js').then((m) => { coopHub = m.coopHub; }).catch(() => {});
  const LOOKU = ocean && ocean.look ? ocean.look : null;
  const depthAt = world && typeof world.groundAt === 'function' ? (x, z) => world.groundAt(x, z) : null;
  const fleet = createFleet({ depthAt });
  const group = new THREE.Group(); group.name = 'traders'; scene.add(group);
  const clockNow = () => (state.g.day - 1) * 1200 + state.g.time;
  const save = () => { if (!state.g.traders || state.g.traders.v !== 1) state.g.traders = cleanTraderSave(state.g.traders); return state.g.traders; };
  fleet.place(clockNow());
  state.on && state.on('load', () => { state.g.traders = cleanTraderSave(state.g.traders); fleet.place(clockNow()); markJob(); });
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const say = (html, secs = 6) => { const J = get('journal'); if (J && J.toast) J.toast(html, secs); else if (player && player.say) player.say(String(html).replace(/<br>/g, '. ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()); };

  // ───────── what is drawn ─────────
  const GLASS_OFF = new THREE.Color(SHIP.C.glassOff), GLASS_ON = new THREE.Color(SHIP.C.glassOn);
  const V = fleet.ships.map((S) => {
    const D = S.D, tier = Math.max(0, YARD.tierOf(D.boat)), G = SHIP.RIG[tier];
    const root = new THREE.Group(); root.name = 'trader-' + D.id; group.add(root);
    const far = FARM.buildFarTrader(G, D.look, 31 + S.i); root.add(far.root);
    far.hull.material = twinMaterial(far.hull.material, 'plain');   // the shore kit's solid2 for plain meshes only: no program switch against its instanced users (shared.js twinMaterial)
    for (const m of [far.hull, far.sails]) m.layers.enable(LAYER.reflect);   // the water mirrors her (reflect.js)
    const hull = ocean && ocean.hulls ? ocean.hulls.add({ object: root, tier, wake: true }) : null;
    if (hull) { hull.on = false; hull.name = 'the ' + D.name; hull.push = (dx, dz) => { S.x += dx; S.z += dz; }; }   // (solid, and gives way a little: hullcontact.js)
    return { S, D, tier, G, root, far, near: null, nearOn: false, hull, d: 1e9, hoist: 1, y: 0, half: (G.bow + 3.3) / 2, ride: createRide(D.boat, (G.bow + 3.3) / 2, 1.4), cz: (G.bow - 3.3) / 2 };
  });
  const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3(), _e = new THREE.Euler();
  const lerp = (a, b, t) => a + (b - a) * t;

  /** Her full model from the ship builder (once), about ms of it at a call (it was one frame of some 100 ms): her hull, her fitting out,
   *  then her captain. ROLLER is the builder's own bow roller, which the player's anchor reads: put back after every slice. */
  function buildNear(v, ms) {
    const D = v.D, keep = { x: SHIP.ROLLER.x, y: SHIP.ROLLER.y, z: SHIP.ROLLER.z };
    const J = v.job || (v.job = { wet: SHIP.makeHullWet(), hull: null, fit: null, who: null, model: null, roller: null });
    try {
      if (J.roller) Object.assign(SHIP.ROLLER, J.roller);
      if (!J.model) { if (!J.hull) J.hull = SHIP.buildBoatModelSteps(LOOKU, { wet: J.wet }); J.model = J.hull.step(ms); J.roller = { ...SHIP.ROLLER }; return; }
      if (!J.fit) J.fit = SHIP.refitBoatModelSteps(J.model, LOOKU, { tier: v.tier, up: {}, look: { hull: D.look.hull, stripe: D.look.stripe, sail: D.look.canvas, jib: D.look.canvas, band: D.look.stripe, name: D.name, port: islandName(D.home) } });
      if (!J.fitted) { J.fitted = J.fit.step(ms); return; }
    } finally { Object.assign(SHIP.ROLLER, keep); }
    if (CHAR && !J.who) J.who = CHAR.buildCharacterSteps(D.who);
    if (J.who && !J.who.step(ms)) return;
    const { model, wet } = J; v.job = null;
    model.root.name = 'trader-near';
    model.root.traverse((o) => { if (o.isMesh) { o.castShadow = o === model.hull; } });
    model.burgee.visible = false; model.tellMain.visible = model.tellJibP.visible = model.tellJibS.visible = false;
    let person = null;
    if (J.who) {   // her captain at the helm
      try {
        const rig = J.who.finish(); rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
        model.captain.add(rig.root);
        person = { rig, anim: CHAR.createAnimator(rig), S: { mode: 'helm', speed: 0, grounded: true, vy: 0, yawRate: 0, rudder: 0, trim: 0 } };
      } catch (e) { person = null; }
    }
    model.root.visible = false;   // (kept out of the scene graph until shown: see update)
    v.near = { model, wet, person, st: { hoist: v.hoist, awa: 0, aws: 6, far: true, fine: false, ropeMin: 0, sheet: 0.5, luff: 0, quality: 1, reef: 0, reefF: 0, side: 0, boom: 0, fillM: 0, fillJ: 0, jib: 0 } };
    if (v.hull) v.hull.wet = wet;
    stats.built++;
  }
  /** Set her sails, flags and lights for this frame (the full model). */
  function driveNear(v, dt, t, awa, aws, lampL) {
    const N = v.near, model = N.model, st = N.st, X = model.extra, A = Math.abs(awa), windward = awa >= 0 ? 1 : -1;
    st.hoist += clamp(v.hoist - st.hoist, -dt * 0.3, dt * 0.3);
    const hs = st.hoist, hoist = hs * hs * (3 - 2 * hs), kf = Math.min(1, dt * 5), wxl = -Math.sin(awa), wzl = -Math.cos(awa);
    st.awa = awa; st.aws = aws; st.sheet = clamp(A * 0.5, 0.13, 1.4); st.far = v.d > LOD.ropes;
    st.side += (windward - st.side) * Math.min(1, dt * 4);
    st.boom += (windward * Math.min(st.sheet, A) * hoist - st.boom) * kf;
    model.bundles.begin(false, false);
    if (!X.gaff) {   // a boom mainsail on the after mast: ocean.js draws the player's; this is the same cloth with no hand on the sheet
      const pv = model.boomPivot, ease = Math.abs(st.boom) / 1.5, camber = (0.13 + 0.11 * ease) * clamp(aws / 5, 0.6, 1.2) * hoist;
      pv.rotation.y = st.boom; pv.rotation.x = SHIP.TOPPED * (1 - hoist);
      st.fillM += (clamp((wxl * Math.cos(st.boom) - wzl * Math.sin(st.boom)) * -6, -1, 1) - st.fillM) * kf;
      SHIP.shapeSail(model.main, tA.set(0, 0.12, -0.08), tB.set(0, lerp(0.32, SHIP.MAST_TOP - SHIP.BOOM_Y - 0.3, hoist), -0.05), tC.set(0, 0.1, -SHIP.BOOM_LEN + 0.1),
        st.fillM * camber, 0, t, 0.6 * v.S.i, st.side * (0.07 + 0.16 * ease) * hoist, 0, 0.1 * hoist);
      SHIP.sailNormals(model.main);
      model.main.visible = SHIP.footBundle(model.bundles, model.main, model.root, 1 - hoist, hoist < 0.5, 0.4);
      if (!X.tier) {   // the sloop's jib
        st.jib += (-windward - st.jib) * Math.min(1, dt * 4);
        tA.set(0, 1.3, SHIP.BOW_Z - 0.217); tB.set(0, 7.3, SHIP.MAST_Z + 0.12); tC.set(st.jib * (0.3 + 0.75 * ease), 1.75, SHIP.MAST_Z - 0.65 + 0.5 * ease);
        if (hoist < 1) { tC.x = tA.x + (tC.x - tA.x) * hoist; tC.y = tA.y + (tC.y - tA.y) * (0.25 + 0.75 * hoist); tC.z = tA.z + (tC.z - tA.z) * hoist; }
        const jx = (tB.y - tA.y) * (tC.z - tA.z) - (tB.z - tA.z) * (tC.y - tA.y), jz = -(tB.y - tA.y) * (tC.x - tA.x);
        st.fillJ += (clamp((jx * wxl + jz * wzl) / (Math.hypot(jx, jz) + 1e-6) * 6, -1, 1) - st.fillJ) * kf;
        model.jib.visible = hoist > 0.04;
        SHIP.shapeSail(model.jib, tA, tB, tC, st.fillJ * camber * 1.15, 0, t, 1.7);
        SHIP.stayFurl(model.bundles, model.jib, tA, tB, hoist, model.jib.userData.furlR || 0.066, 2, 3.1);
        if (model.ropes.mesh.visible) model.ropes.mesh.visible = false;
      }
    }
    SHIP.drawExtraRig(model, st, null, null, dt, t, LOOKU.sailGlow.value, null);
    if (model.extra && model.extra.stow) { const go = Math.abs(v.S.v || 0) > 0.5; stepStow(model.extra.stow, dt, !go, !go); }   // her fenders come in when she sails
    const yaw = Math.atan2(wxl, wzl), k = clamp(aws / 7, 0.12, 1);
    model.pennant.rotation.y = yaw; SHIP.shapeStreamer(model.pennant, t + v.S.i, k);
    model.ensign.rotation.y = yaw; SHIP.shapeStreamer(model.ensign, t + 1.3 + v.S.i, k);
    model.lanternMat.color.copy(GLASS_OFF).lerp(GLASS_ON, lampL); model.navMat.color.setScalar(0.22 + 0.78 * lampL);
    if (N.person && v.d < 140) { try { N.person.anim.update(dt, t, N.person.S); } catch (e) { N.person = null; } }
  }

  // ───────── hail: the prompt, the panel, trade and jobs ─────────
  const stats = { near: 0, far: 0, built: 0, triangles: 0 };
  let open = -1, note = '', noteBad = false, root = null, panel = null, hailTimer = 0, fishAll = false;
  const pPos = () => (player && (player.mode === 'helm' || player.mode === 'crew') && boat ? boat.position : player ? player.position : null);
  function nearest() {
    const p = pPos(); if (!p) return -1; let best = -1, bd = HAIL.r;
    for (let i = 0; i < V.length; i++) { const S = V[i].S, d = Math.hypot(S.x - p.x, S.z - p.z); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const prompts = V.map((v) => `${HAIL.key} hail ${shipTitle(v.D)}`), promptOf = (i) => prompts[i];
  let cand = -1;
  if (player) {
    let otherI = player.onInteract || null, otherN = player.onNear || null;
    const mineI = (t) => { if (cand >= 0 && player.prompt === promptOf(cand)) { hail(cand); return true; } return otherI ? otherI(t) : false; };
    const mineN = () => {
      if (otherN) otherN();
      cand = nearest();
      if (cand >= 0 && isPlainPrompt(player.prompt)) player.prompt = promptOf(cand); else if (cand >= 0 && player.prompt !== promptOf(cand)) cand = -1;
    };
    const homeI = homeLayer(mineI, () => otherI), homeN = homeLayer(mineN, () => otherN);   // Phase 11 (2.2): away from home the layers under ours answer
    Object.defineProperty(player, 'onInteract', { configurable: true, get: () => homeI, set: (f) => { otherI = f; } });
    Object.defineProperty(player, 'onNear', { configurable: true, get: () => homeN, set: (f) => { otherN = f; } });
  }
  if (net && net.onRequest) net.onRequest((peer, req) => { if (req && req.k === 'trh' && mode() === 'host' && Number.isInteger(req.s) && V[req.s]) guestHail = req.s; });
  let guestHail = -1;

  // the economy (economy.js when it is there; see the top of this file)
  const E = () => economyForTraders(get('economy')), HOME = () => get('home');
  function priceAt(island, good) {
    let q = null; const e = E();
    try { q = e && typeof e.quote === 'function' ? e.quote(island, good) : null; } catch (err) { q = null; }
    if (typeof q === 'number' && q > 0) return { buy: q, sell: q };
    if (q && q.buy > 0 && q.sell > 0) return { buy: q.buy, sell: q.sell };
    const p = fallbackPrice(island, good); return { buy: p, sell: p };
  }
  const canHold = (good) => { const e = E(); try { if (e && typeof e.has === 'function' && e.has(good)) return true; } catch (err) { /* fall through */ } return !!(GOODS[good].mat && HOME() && HOME().addMaterial); };
  const viaEcon = (good) => { const e = E(); try { return !!(e && typeof e.has === 'function' && e.has(good) && typeof e.give === 'function' && typeof e.take === 'function' && typeof e.count === 'function'); } catch (err) { return false; } };
  function held(good) {
    if (viaEcon(good)) { try { return E().count(good) | 0; } catch (err) { return 0; } }
    const h = HOME(), m = GOODS[good].mat; return h && m && h.keyMaterials ? h.keyMaterials()[m] | 0 : 0;
  }
  function move(good, n) {   // n > 0 to the player, n < 0 from the player
    if (viaEcon(good)) { try { return n > 0 ? E().give(good, n) !== false : E().take(good, -n) !== false; } catch (err) { return false; } }
    const h = HOME(), m = GOODS[good].mat; if (!h || !m) return false; h.addMaterial(m, n); return true;
  }
  /** What she asks for a unit of a good she carries, and what she pays for one she buys (whole coins). */
  function quote(D, good) {
    if (D.carries.includes(good)) return { side: 'sell', price: Math.max(1, Math.ceil(priceAt(D.home, good).buy * TRADE.sellK)) };
    if (D.buys.includes(good)) { let best = 0; for (const id of D.route) best = Math.max(best, priceAt(id, good).sell); return { side: 'buy', price: Math.max(1, Math.floor(best * TRADE.buyK)) }; }
    return null;
  }
  function stockLeft(D, good) {
    const T = save(); let s = T.stock[D.id]; if (!s || s.day !== state.g.day) s = T.stock[D.id] = { day: state.g.day, n: {} };
    return Math.max(0, dailyStock(good, viaEcon(good)) - (s.n[good] | 0));
  }
  // Phase 14 (SH-17): a good the economy holds is named and counted as the island counters name it (economy.js, in parcels)
  const gName = (g) => (viaEcon(g) && ECON_GOOD[TRADER_GOODS[g]] ? ECON_GOOD[TRADER_GOODS[g]].name.toLowerCase() : GOODS[g].name);
  const unitW = (g, n) => (viaEcon(g) && ECON_GOOD[TRADER_GOODS[g]] ? `${n} ${ECON_GOOD[TRADER_GOODS[g]].parcel}${n === 1 ? '' : 's'}` : `${n} ${n === 1 ? 'unit' : 'units'}`);
  function trade(i, good, dir, lot = TRADE.lot) {   // dir 'buy': the player buys up to `lot` from her; 'sell': the player sells her up to `lot`
    const D = V[i].D, q = quote(D, good); if (!q || !canHold(good)) return { ok: false, text: 'She does not deal in that.' };
    const T = save(), left = stockLeft(D, good), have = held(good);
    lot = Math.max(1, Math.min(TRADE.lot, Math.floor(+lot) || TRADE.lot));
    if (dir === 'buy') {
      if (q.side !== 'sell') return { ok: false, text: `The ${D.name} does not sell ${GOODS[good].name}.` };
      const n = Math.min(lot, left); if (n <= 0) return { ok: false, text: `The ${D.name} has no more ${GOODS[good].name} to spare today.` };
      const cost = n * q.price; if (state.g.money < cost) return { ok: false, text: `${cap(unitW(good, n))} of ${gName(good)} cost ${cost} coins and you have ${state.g.money}.` };
      if (!move(good, n)) return { ok: false, text: 'You have nowhere to stow it.' };
      state.addMoney(-cost); T.stock[D.id].n[good] = (T.stock[D.id].n[good] | 0) + n; tell(D, good, -n);
      return { ok: true, text: `Bought ${unitW(good, n)} of ${gName(good)} for ${cost} coins.` };
    }
    if (q.side !== 'buy') return { ok: false, text: `The ${D.name} does not buy ${GOODS[good].name}.` };
    if (left <= 0) return { ok: false, text: `${D.captain}: "${D.no}"` };
    const n = Math.min(lot, left, have); if (n <= 0) return { ok: false, text: `You have no ${GOODS[good].name} to sell.` };
    if (!move(good, -n)) return { ok: false, text: `You have no ${GOODS[good].name} to sell.` };
    state.addMoney(n * q.price); T.stock[D.id].n[good] = (T.stock[D.id].n[good] | 0) + n; tell(D, good, n);
    return { ok: true, text: `${D.captain}: "${D.yes}" Sold ${unitW(good, n)} of ${gName(good)} for ${n * q.price} coins.` };
  }
  // Phase 14 (SH-01 step 3): fresh fish at sea, from the bag, and from the hold with your boat close by her
  const freshOf = (f) => (state.freshness ? state.freshness(f) : 1);
  const keyPrice = (f) => { const M = get('market'); try { return M && typeof M.price === 'function' ? M.price(f) : 0; } catch (err) { return 0; } };
  function dayRec(D) { const T = save(); let s = T.stock[D.id]; if (!s || s.day !== state.g.day) s = T.stock[D.id] = { day: state.g.day, n: {} }; return s; }
  const kgLeft = (D) => Math.max(0, COOK.atSea.kgDay - (dayRec(D).kg || 0));
  const boatBy = (i) => !!(boat && boat.position && V[i] && Math.hypot(boat.position.x - V[i].S.x, boat.position.z - V[i].S.z) < HAIL.r * 2.5);
  function seaFishOf(i) {
    const out = [];
    for (const where of boatBy(i) ? ['bag', 'hold'] : ['bag']) for (const f of state.g[where] || []) if (!(state.unsellable && state.unsellable(f)) && seaFish(f, freshOf(f)) && keyPrice(f) > 0) out.push(f);
    return out.sort((a, b) => freshOf(a) - freshOf(b));
  }
  /** Sell fish to ship i: list in order (she takes each that still fits her day's room). -> { ok, text } */
  function sellFish(i, list) {
    const D = V[i] && V[i].D; if (!D) return { ok: false, text: 'There is no ship here.' };
    if (!list.length) return { ok: false, text: SEA_TEXT.none || 'Nothing to sell.' };
    const take = seaTake(list, kgLeft(D));
    if (!take.length) return { ok: false, text: SEA_TEXT.full(D.name, Math.floor(kgLeft(D))) || 'No room.' };
    let total = 0; for (const f of take) total += seaPrice(keyPrice(f));
    const kg = take.reduce((a, f) => a + (f.weight || 0), 0), n = state.removeFish(take.map((f) => f.id));
    state.addMoney(total); dayRec(D).kg = (dayRec(D).kg || 0) + kg;
    const st = state.g.stats; if (st) { st.sold = (st.sold ?? 0) + n; st.earned = (st.earned ?? 0) + total; }
    state.emit && state.emit('change'); state.save && state.save();
    return { ok: true, text: `Sold ${n} fish to the ${D.name} for ${total} coins.${take.length < list.length ? SEA_TEXT.rest : ''}` };
  }
  function tell(D, good, n) { const e = E(); try { if (e && typeof e.traded === 'function') e.traded(D.home, good, n); } catch (err) { /* optional */ } state.emit && state.emit('change'); state.save && state.save(); }

  // jobs
  const jobKey = (D, j) => `${D.id}:${j}`;
  const jobOf = (J) => { const D = SHIPS.find((d) => d.id === J.ship); return D ? { D, j: D.jobs[J.i] } : null; };
  function markJob() {
    if (!world) return; if (!Array.isArray(world.mapPlaces)) world.mapPlaces = [];
    const k = world.mapPlaces.findIndex((m) => m.id === 'trader-job'); if (k >= 0) world.mapPlaces.splice(k, 1);
    const J = save().job, o = J && jobOf(J); if (!o) return;
    const I = islandOf(J.stage === 'collect' ? o.j.from : o.j.to); if (!I) return;
    world.mapPlaces.push({ id: 'trader-job', kind: 'landmark-rumour', name: `${J.stage === 'collect' ? 'Collect' : 'Deliver'} ${o.j.cargo} (the ${o.D.name})`, x: I.x, z: I.z, always: true });
  }
  function takeJob(i, k) {
    const T = save(), D = V[i].D, j = D.jobs[k]; if (!j) return { ok: false, text: 'She has no such job.' };
    if (T.job) { const o = jobOf(T.job); return { ok: false, text: `You are already carrying ${o ? o.j.cargo : 'a cargo'} for the ${o ? o.D.name : 'another ship'}. Deliver it or give it up first.` }; }
    const last = T.done[jobKey(D, k)]; if (Number.isFinite(last) && state.g.day - last < JOB.again) return { ok: false, text: `${D.captain} has no more of that work until ${JOB.again - (state.g.day - last) === 1 ? 'tomorrow' : 'the day after tomorrow'}.` };
    T.job = { ship: D.id, i: k, stage: j.from ? 'collect' : 'deliver', day: state.g.day }; markJob(); state.emit && state.emit('change'); state.save && state.save();
    return { ok: true, text: j.from ? `Collect ${j.cargo} at ${islandName(j.from)} and take it to ${islandName(j.to)} within ${JOB.days} days. It is marked on your map.` : `${cap(j.cargo)} is aboard. Take it to ${islandName(j.to)} within ${JOB.days} days. It is marked on your map.` };
  }
  function dropJob() { const T = save(); if (!T.job) return { ok: false, text: 'You have no job to give up.' }; T.job = null; markJob(); state.save && state.save(); return { ok: true, text: 'You gave the job up. Nothing is owed.' }; }
  let jobT = 0;
  function jobTick(dt) {
    if ((jobT -= dt) > 0) return; jobT = 1;
    const T = save(), J = T.job; if (!J) return; const o = jobOf(J); if (!o) { T.job = null; return; }
    if (state.g.day - J.day > JOB.days) { T.job = null; markJob(); say(`<b>The ${esc(o.D.name)}</b><br><span>${esc(cap(o.j.cargo))} was wanted sooner. ${esc(o.D.captain)} has found another boat for it.</span>`, 7); state.save && state.save(); return; }
    const p = pPos(); if (!p) return;
    const I = islandOf(J.stage === 'collect' ? o.j.from : o.j.to); if (!I || Math.hypot(p.x - I.x, p.z - I.z) > I.r + JOB.arriveR) return;
    if (J.stage === 'collect') { J.stage = 'deliver'; markJob(); say(`<b>${esc(I.name)}</b><br><span>${esc(cap(o.j.cargo))} is aboard. Take it to ${esc(islandName(o.j.to))}.</span>`, 7); }
    else { const pay = jobPay(o.D, o.j); T.job = null; T.done[jobKey(o.D, J.i)] = state.g.day; markJob(); state.addMoney(pay); say(`<b>Delivered to ${esc(I.name)}</b><br><span>${esc(cap(o.j.cargo))} is ashore. ${esc(o.D.captain)} of the ${esc(o.D.name)} pays ${pay} coins.</span>`, 7); }
    state.emit && state.emit('change'); state.save && state.save();
  }

  // the panel (the town panels' look: town.js puts the .twt- rules in the page)
  function ensurePanel() {
    if (root || typeof document === 'undefined') return;
    ensureShopCss(document);
    root = document.createElement('div'); root.className = 'twt-root'; root.innerHTML = '<div class="twt-panel" role="dialog"></div>'; panel = root.firstChild;
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' });
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) act(b.dataset.act, b.dataset); else if (e.target === root) close(); });
    window.addEventListener('keydown', (e) => {
      if (open < 0) return; if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
      if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); } else panelKeys(e, panel);
      e.stopImmediatePropagation();
    }, true);
  }
  function hail(i) {
    if (open >= 0 || !V[i]) return false;
    ensurePanel(); open = i; note = ''; noteBad = false; fishAll = false; pauseHold(state, 'traders', () => open >= 0);
    if (mode() === 'guest') {   // tell the host, and again every few seconds while the panel is open (the panel pauses this player's own game, not the host's ships)
      const tellHost = () => { if (open !== i || mode() !== 'guest') { clearInterval(hailTimer); hailTimer = 0; return; } const C = coopHub && coopHub.inst; try { if (C) C.send('trh', { s: i }); else if (net.request) net.request('trh', { s: i }); } catch (e) { /* the host may be gone */ } };
      tellHost(); clearInterval(hailTimer); hailTimer = setInterval(tellHost, 5000);
    }
    if (root) { document.body.appendChild(root); purse.set(state.g.money); render(); focusFirst(panel, '[data-act="fish-all"]') || focusFirst(panel, '[data-act="close"]'); }
    return true;
  }
  function close() {
    if (open < 0) return; const D = V[open].D; open = -1; if (root) root.remove(); pauseRelease(state, 'traders'); if (hailTimer) { clearInterval(hailTimer); hailTimer = 0; }
    say(`<b>${esc(D.captain)}</b><br><span>"${esc(D.part)}"</span>`, 6);
  }
  function act(a, d = {}) {
    if (a === 'close') return close();
    let r = null;
    if (a === 'buy' || a === 'sell') { fishAll = false; r = trade(open, d.good, a, d.n); }
    else if (a === 'fish' || a === 'fish-kind') { fishAll = false; const all = seaFishOf(open).filter((f) => f.speciesId === d.sp); r = sellFish(open, a === 'fish' ? all.slice(0, 1) : all); }
    else if (a === 'fish-all') { fishAll = true; r = { ok: true, text: '' }; }
    else if (a === 'fish-no') { fishAll = false; r = { ok: true, text: '' }; }
    else if (a === 'fish-ok') { fishAll = false; r = sellFish(open, seaFishOf(open)); }
    else if (a === 'job') r = takeJob(open, Number(d.k));
    else if (a === 'drop') r = dropJob();
    if (r) { note = r.text; noteBad = !r.ok; }
    render(); return r;
  }
  function panelHtml(i) {
    const D = V[i].D, T = save(), night = SHARED.night.value > 0.5;
    const goods = [...D.carries, ...D.buys].filter(canHold);
    // Phase 14 (SH-17, SH-20): a good the economy holds is named and counted as the island counters name it (economy.js, in parcels); rows
    // in the shops' style, with the real total on each button
    const rows = goods.map((g) => { const q = quote(D, g), left = stockLeft(D, g), have = held(g), sells = q.side === 'sell';
      const lots = [...new Set([1, Math.min(TRADE.lot, sells ? left : Math.min(left, have))])].filter((n) => n >= 1);
      const btns = lots.map((n) => sells ? buyButton({ price: n * q.price, money: state.g.money, key: `tb-${g}-${n}`, data: { act: 'buy', good: g, n }, label: `Buy ${n} for ${n * q.price}` })
        : `<button data-act="sell" data-good="${g}" data-n="${n}"${have < n ? ' disabled' : ''}>Sell ${n} for ${n * q.price}</button>`).join('');
      return `<div class="twm-row">${goodPic(g)}<div class="twm-name"><b>${esc(cap(gName(g)))}</b><small>you have ${unitW(g, have)}</small><span>${sells ? 'She sells' : 'She buys'} at ${q.price} coins each${left <= 0 ? (sells ? '. None left to spare today.' : '. She has all she wants today.') : `, ${left} more today`}.</span></div>${left > 0 && (sells || have > 0) ? btns : `<button disabled>${sells ? 'Buy' : 'Sell'}</button>`}</div>`; }).join('');
    const fish = seaFishOf(i), kinds = new Map(); for (const f of fish) { let k = kinds.get(f.speciesId); if (!k) kinds.set(f.speciesId, (k = { name: f.name, items: [] })); k.items.push(f); }
    const room = Math.floor(kgLeft(D)), seaTot = (list) => seaTake(list, kgLeft(D)).reduce((a, f) => a + seaPrice(keyPrice(f)), 0);
    const seaRule = [SEA_TEXT.rule(COOK.atSea.kgDay, room), boatBy(i) ? '' : SEA_TEXT.hold].filter(Boolean).join(' ');
    let fishHtml = seaRule ? `<p class="q">${esc(seaRule)}</p>` : '';
    if (!fish.length && SEA_TEXT.none) fishHtml += `<p class="q">${esc(SEA_TEXT.none)}</p>`;
    else {
      fishHtml += '<div class="twm-rows">' + [...kinds.values()].map((k) => { const n = k.items.length, one = seaTake(k.items.slice(0, 1), kgLeft(D)).length ? seaPrice(keyPrice(k.items[0])) : 0;
        const kg = k.items.reduce((a, f) => a + (f.weight || 0), 0), kgW = kg >= 10 ? Math.round(kg) : Math.round(kg * 10) / 10;
        const row = sellRow({ pic: fishPic(k.items[0].speciesId), key: k.items[0].speciesId, name: k.name, n, data: { sp: k.items[0].speciesId }, oneAct: 'fish', allAct: 'fish-kind',
          oneLabel: one ? `Sell one for ${one}` : 'No room', allLabel: `Sell all ${n} for ${seaTot(k.items)}`, sub: `Freshness ${Math.round(freshOf(k.items[0]) * 100)}% for the oldest, ${kgW} kg.` });
        return one ? row : row.replace('<button', '<button disabled'); }).join('') + '</div>';
      fishHtml += fishAll ? `<div class="twm-confirm"><span>Sell her what fits of ${fish.length} fish for <b>${seaTot(fish)} coins</b>?</span><button class="go" data-act="fish-ok">Confirm</button><button data-act="fish-no">Cancel</button></div>`
        : `<div class="twm-foot"><span>${fish.length} fish, ${seaTot(fish)} coins for what fits</span><button class="go" data-act="fish-all">Sell all the fish</button></div>`;
    }
    const jobs = D.jobs.map((j, k) => {
      const mine = T.job && T.job.ship === D.id && T.job.i === k, last = T.done[jobKey(D, k)], resting = Number.isFinite(last) && state.g.day - last < JOB.again;
      return `<p class="q">${esc(j.text)} It pays ${jobPay(D, j)} coins.</p>${mine ? `<p class="q">You have this job. ${T.job.stage === 'collect' ? `Collect ${esc(j.cargo)} at ${esc(islandName(j.from))}.` : `Take ${esc(j.cargo)} to ${esc(islandName(j.to))}.`}</p><button data-act="drop">Give the job up</button>`
        : `<button class="${T.job || resting ? '' : 'go'}" data-act="job" data-k="${k}"${T.job || resting ? ' disabled' : ''}>Take the job</button>`}`; }).join('');
    return `<div class="twt-head"><b>${esc(cap(shipTitle(D)))}</b><span>${esc(D.captain)}, of ${esc(islandName(D.home))}</span><span class="twt-money" style="flex:none">${fmtCoins(state.g.money)} coins</span><button class="twt-x" data-act="close">Close</button></div>
<div class="twt-body"><section><blockquote>${esc(D.greet)}</blockquote><p class="q">${esc(night && D.night ? D.night : D.alongside)}</p></section>
${fish.length ? `<section><h3>${esc(SEA_TEXT.head)}</h3>${fishHtml}</section>
` : ''}<section><h3>Trade</h3><p class="q">She carries ${esc(listWords(D.carries.map((g) => GOODS[g].name)))}, and buys ${esc(listWords(D.buys.map((g) => GOODS[g].name)))}.</p>
${rows ? `<div class="twm-rows">${rows}</div>` : '<p class="q">Nothing she carries fits your boat today.</p>'}<blockquote>${esc(D.tip)}</blockquote></section>
${fish.length ? '' : `<section><h3>${esc(SEA_TEXT.head)}</h3>${fishHtml}</section>
`}<section><h3>Work</h3>${jobs}</section></div>
<div class="twt-note${noteBad ? ' bad' : ''}">${note ? esc(note) : 'Press E or Escape to cast off.'}</div>`;
  }
  const purse = createPurse();
  function render() { if (open >= 0 && panel) { redrawPanel(panel, '.twt-body', () => { panel.innerHTML = panelHtml(open); }); purse.show(panel.querySelector('.twt-money'), state.g.money); } }

  // the tavern hears the traders' news (town.js addRumours)
  { const T = get('town'); if (T && T.addRumours) T.addRumours({ source: 'traders', list: () => RUMOURS.map((text, k) => ({ id: 'r' + k, name: 'Traders\' news', text: `"${text}"` })) }); }
  markJob();

  // ───────── every frame ─────────
  const _live = [], liveNow = () => { const w = get('weather'); return w && w.spouts ? liveSpouts(w.spouts.list, _live) : null; };
  const env = { windDir: 0, windSpeed: 8, px: NaN, pz: NaN, hail: -1, spouts: null }, order = V.map((_, i) => i);
  let pubT = 0, buildT = 0;
  const byD = (a, b) => V[a].d - V[b].d;
  function update(dt, t) {
    const W = ocean ? (ocean.seaWind ? ocean.seaWind(t) : ocean.wind) : null, wd = W ? W.dir : 0, ws = W ? W.speed : 8, m = mode(), C = coopHub && coopHub.inst;
    const simDt = state.paused && m !== 'host' ? 0 : clamp(dt, 0, 0.1);   // (a paused solo game stops the ships; a host's ships sail on for the guests)
    if (m === 'guest') { const w = C ? C.hostW('tr') : null; if (w) fleet.apply(w); fleet.guest(simDt, wd); }
    else if (simDt > 0) {
      env.windDir = wd; env.windSpeed = ws; env.px = boat ? boat.position.x : NaN; env.pz = boat ? boat.position.z : NaN;
      env.hail = open >= 0 ? open : guestHail; guestHail = -1;
      env.spouts = liveNow();
      fleet.step(simDt, env);
      if (m === 'host' && C && (pubT -= dt) <= 0) { pubT = 0.25; C.publish('tr', fleet.encode()); }
    }
    jobTick(simDt);
    // nearest first: the full model for the nearest ships, the far one for the rest
    const cp = camera ? camera.position : pPos() || tA.set(0, 0, 0);
    for (const v of V) v.d = Math.hypot(v.S.x - cp.x, v.S.z - cp.z);
    order.sort(byD);
    const night = SHARED.night.value, lampL = sstep(0.3, 0.6, night);
    FARM.farLampMaterial().color.setScalar(lampL);
    if (buildT > 0) buildT -= dt;
    let nNear = 0, building = false; stats.triangles = 0;
    for (let r = 0; r < order.length; r++) {
      const v = V[order[r]], S = v.S;
      if (!v.near && !v.noNear && LOOKU && (v.job || v.d < LOD.prebuild && buildT <= 0) && !building) {   // one ship at a time, the nearest first, as a taker of the frame-build ledger (lod.js)
        building = true;
        frameBudget.run('traders', 3, (ms) => {
          try { buildNear(v, ms); } catch (e) { console.error('traders.js: ' + v.D.name + ' ' + e.message); v.near = null; v.job = null; v.noNear = true; }
          if (!v.job) buildT = 0.5;
        }, { d: Math.max(0, v.d - LOD.nearIn) });
      }
      const want = !!v.near && nNear < LOD.nearMax && v.d < (v.nearOn ? LOD.nearOut : LOD.nearIn);
      if (want) nNear++;
      // perf review 2 (P2-01 c): her full model is in the scene graph only while it shows, so its few hundred hidden objects do not
      // have their matrices composed every frame while the far model stands in. Put back, its world matrices are worked out at once
      // under her root's matrix of last frame, as the frame's update left them when it stayed in the graph (her captain's animator
      // reads them in driveNear below, before this frame's update)
      if (want !== v.nearOn) { v.nearOn = want; if (v.near) { const R = v.near.model.root; R.visible = want; if (want) { v.root.add(R); R.updateMatrixWorld(true); } else R.removeFromParent(); } v.far.root.visible = !want; }
      v.far.lamps.visible = !want && lampL > 0.02;
      stats.triangles += want ? v.near.model.triangles.far : v.far.triangles;
      // her place on the swell
      v.hoist = S.mode === 'port' ? 0 : 1;
      const fx = Math.sin(S.h), fz = Math.cos(S.h), twa = S.twa;
      let y = 0, pitch = 0, roll = 0;
      const lean = S.mode === 'port' ? 0 : leanOf(twa, ws, S.v);
      if (ocean && ocean.heightAt && v.d < LOD.waves) { const q = v.ride.step(dt, ocean, t, S.x, S.z, S.h, lean, v.root); y = q.y - LOD.sink; pitch = -q.pitch; roll = q.roll; }   // at her own pace (boatride.js)
      else { v.ride.reset(); roll = lean; }
      _e.set(pitch, S.h, roll, 'YXZ'); v.root.quaternion.setFromEuler(_e);
      v.root.position.set(S.x - fx * v.cz, y + v.cz * Math.sin(pitch), S.z - fz * v.cz);
      v.y = y;
      if (v.hull) { v.hull.on = v.d < LOD.hull || !!boat && Math.hypot(boat.position.x - S.x, boat.position.z - S.z) < 120; v.hull.speed = S.v; v.hull.heel = roll; }   // (and by our own boat, wherever we look from: a friend may be sailing her)
      const awa = Math.atan2(ws * Math.sin(twa), ws * Math.cos(twa) + S.v);
      if (want) driveNear(v, clamp(dt, 0, 0.05), t, awa, Math.hypot(ws * Math.sin(twa), ws * Math.cos(twa) + S.v), lampL);
      else { const sx = twa >= 0 ? 1 : -1; if (v.far.sails.scale.x !== sx) v.far.sails.scale.x = sx; const up = S.mode !== 'port'; if (v.far.sails.visible !== up) v.far.sails.visible = up; FARM.swingSync(v.far.hull); }   // (her hull and sails are one mesh: trader-boat.js)
    }
    stats.near = nNear; stats.far = V.length - nNear;
  }

  const api = {
    update, stats, fleet, hail, close, act, sellFish, seaFishOf, quote: (id, good) => { const D = SHIPS.find((d) => d.id === id); return D ? quote(D, good) : null; },
    get isOpen() { return open >= 0; }, get openShip() { return open >= 0 ? V[open].D.id : null; }, get job() { return save().job; }, takeJob, dropJob, panelHtml,
    /** Every ship as the telescope and the tests read her. sails: the same list under the old town.js name. */
    get ships() { return V.map((v) => ({ id: v.D.id, name: v.D.name, kind: v.D.kind, x: v.S.x, z: v.S.z, h: v.S.h, v: v.S.v, y: v.y, mode: v.S.mode, hold: v.S.hold > 0, bound: v.D.route[v.S.leg], near: v.nearOn, built: !!v.near, d: v.d })); },
    get sails() { return V.map((v) => ({ name: v.D.name, kind: v.D.kind, x: v.S.x, z: v.S.z, bound: v.D.route[v.S.leg] })); },
    /** Tests: put ship i at (x, z) heading h, under way. */
    put(i, x, z, h = 0, speed = null) { const S = V[i].S; S.x = S.tx = x; S.z = S.tz = z; S.h = S.th = h; S.v = S.tv = speed ?? S.cruise; S.mode = 'sail'; S.wait = 0; S.shyT = 0; },
    view: (i) => V[i],
  };
  return api;
}
