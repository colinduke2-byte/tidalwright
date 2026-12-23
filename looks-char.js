// Tidewright character looks (Phase 6, agent char): the body, face and hair you choose, and the clothes you own and wear.
// Pure module: no three.js, no DOM, safe to import from node. char-ui.js puts it on the screen and on the player.
//
//   LOOK_TABLE                 the choices for the body, face and hair (builds, skin tones, hair styles and colours, face)
//   WARDROBE, ITEM             every piece of clothing: slot, name, one line about it, where it comes from, price, and the look
//   defaultLook()              the starting look (the islander's colours in the starting clothes)
//   emptyChar(), cleanChar(c)  the saved record (state.g.char); a missing or broken one starts fresh, so old saves load
//   cleanLook(look, c?)        a look with every field valid; with c, clothes you do not own come off
//   lookOpts(look)             -> the options buildCharacter() takes (character.js)
//   encodeLook / decodeLook    a short text (under 40 characters) that carries a look to the other players in co-op
//   grant(c, id), buy(c, id, money), owns(c, id)
//
// Clothes come from docs/drafts/phase6-home-market.md section A. The sellers are the Gullhaven sellers that draft names
// (the cloth stall, the quay stall and the basket maker in the market, the sailmaker, the cobbler, the chandlery). Left
// out: the belt pouch, the sailmaker's palm and the cuff ties (small things the toon model has no place for yet).
// Added (not in the draft): the starting shirt and shorts, a shirt washed up on a beach after a storm, and two bathing
// costumes for the water. Sailing-era cloth only: linen, wool, canvas, oilskin and leather.

import { WEAR, coldOpts } from './coldwear.js';   // warm clothes in the cold north

// ═════════════════════════════ THE TABLE (every number and colour in one place) ═════════════════════════════
export const LOOK_TABLE = {
  builds: [['slight', 'Slight'], ['average', 'Average'], ['sturdy', 'Sturdy'], ['broad', 'Broad'], ['stout', 'Stout']],
  // height (character wave, A1): [key, name, scale of the whole figure]
  heights: [['short', 'Short', 0.93], ['shortish', 'A little short', 0.965], ['average', 'Average', 1], ['tallish', 'A little tall', 1.03], ['tall', 'Tall', 1.06]],
  // skin tone: [skin, shade]
  skins: [['#f6cfae', '#e2a987'], ['#f3cba8', '#dba483'], ['#f0b888', '#d9946a'], ['#e2a47a', '#c4825a'], ['#d6a06c', '#b97f50'], ['#b97a50', '#9c6040'], ['#8a563a', '#70422c'], ['#5e3a26', '#4a2c1c']],
  hairStyles: [['tousle', 'Short and tousled'], ['pony', 'Tied back'], ['bob', 'Jaw length'], ['curls', 'Curls'], ['crop', 'Cropped'],
    ['plait', 'A long plait'], ['bun', 'A bun'], ['long', 'Long and loose'], ['queue', 'A sailor\'s queue'], ['headscarf', 'Under a headscarf'], ['shaved', 'Shaved at the sides']],
  hairColours: [['#1c1613', 'Black'], ['#3a2a22', 'Dark brown'], ['#7a5a3a', 'Light brown'], ['#b5562a', 'Red'], ['#d9b25f', 'Fair'], ['#8a8a88', 'Grey'], ['#e9e4dc', 'White'], ['#17161a', 'Blue black']],
  irises: [['#5b3f2b', 'Brown'], ['#2c1a12', 'Dark'], ['#3f7d55', 'Green'], ['#4f86a8', 'Blue'], ['#7a6a3a', 'Hazel']],
  eyes: [['almond', 'Almond'], ['round', 'Round'], ['narrow', 'Narrow']],
  brows: [['soft', 'Soft'], ['thick', 'Thick'], ['fine', 'Fine'], ['arched', 'Arched']],
  noses: [['straight', 'Straight'], ['button', 'Small'], ['broad', 'Broad']],
  beards: [['none', 'None'], ['stubble', 'Stubble'], ['full', 'Short beard']],
  accentPlain: '#7a5a3c',      // the cord bracelet, knife grip and sandal straps when no neckerchief sets the colour
};

export const SLOTS = ['hat', 'top', 'legs', 'feet', 'neck', 'dive'];
export const SLOT_NAME = { hat: 'Hat', top: 'Shirt or coat', legs: 'Trousers', feet: 'Footwear', neck: 'Neckerchief', dive: 'In the water' };
// Where each seller is (all at Gullhaven, docs/drafts/phase6-home-market.md).
export const SELLERS = { cloth: 'The cloth stall', quay: 'The quay stall', basket: 'The basket maker', sail: 'The sailmaker', cobbler: 'The cobbler', chandlery: 'The chandlery' };

// from: 'start' (owned at the start), 'sell' (bought from `seller` for `price` coins), 'found' (found where `where` says),
// 'gift' (a rescued skipper's thanks; also sold if it has a seller). look: what the mesh needs (character.js options and colours).
export const WARDROBE = [
  // ---- hats ----
  { id: 'palmhat', slot: 'hat', name: 'Palm sun hat', text: 'The wide woven brim dips low over the ears.', from: 'start', seller: 'basket', price: 40,
    look: { hat: 'hat', c: { hat: '#f2c14e', hatLight: '#f9d977', hatEdge: '#b87f2e' } } },
  { id: 'watchcap', slot: 'hat', name: 'Wool watch cap', text: 'Dark blue wool is folded thickly around the rim.', from: 'sell', seller: 'chandlery', price: 60,
    look: { hat: 'watch', c: { hat: '#2b3a55', hatLight: '#3a4c6c', hatEdge: '#23304a' } } },
  { id: 'deckcap', slot: 'hat', name: 'Canvas deck cap', text: 'The short peak is stitched from doubled grey canvas.', from: 'sell', seller: 'sail', price: 70,
    look: { hat: 'cap', c: { hat: '#8a8f8a', hatLight: '#a3a89f', hatEdge: '#5d625d' } } },
  { id: 'rainhat', slot: 'hat', name: 'Keeper\'s rain hat', text: 'The black brim curves down far enough to cover the neck.', from: 'found', where: 'Hanging inside the door of Kestrel Light.', rare: true,
    look: { hat: 'souwester', c: { hat: '#2a2a2c', hatLight: '#3c3c40', hatEdge: '#1a1a1c' } } },
  // ---- shirts and coats ----
  { id: 'blueshirt', slot: 'top', name: 'Faded blue shirt', text: 'Your own work shirt, washed pale at the shoulders.', from: 'start',
    look: { top: 'camp', sleeve: 'short', tuck: true, fade: ['#a7c0d2', 0.55], c: { shirt: '#3f6f9a', stripe: '#e8e0cc', trim: '#e8e0cc' } } },
  { id: 'linenshirt', slot: 'top', name: 'Collarless linen shirt', text: 'The cream linen gathers loosely at the wrists.', from: 'sell', seller: 'cloth', price: 80,
    look: { top: 'camp', sleeve: 'long', tuck: true, collar: false, c: { shirt: '#e9dfc4', stripe: '#e9dfc4', trim: '#d8cba8' } } },
  { id: 'stripeshirt', slot: 'top', name: 'Striped deck shirt', text: 'Narrow blue stripes run across the faded white cloth.', from: 'sell', seller: 'sail', price: 90,
    look: { top: 'jersey', sleeve: 'elbow', tuck: false, c: { shirt: '#ece6d6', stripe: '#3b5f8a', trim: '#3b5f8a' } } },
  { id: 'smokeshirt', slot: 'top', name: 'Smokehouse shirt', text: 'The brown sleeves are cut short and the elbows are neatly patched.', from: 'sell', seller: 'cloth', price: 70,
    look: { top: 'camp', sleeve: 'elbow', tuck: true, patch: 'elbows', c: { shirt: '#7a5236', stripe: '#8c6446', trim: '#5e3e28' } } },
  { id: 'greenshirt', slot: 'top', name: 'Green work shirt', text: 'The green cloth has faded to grey along the shoulders.', from: 'sell', seller: 'quay', price: 75,
    look: { top: 'camp', sleeve: 'elbow', tuck: false, fade: ['#9a9f96', 0.65], c: { shirt: '#5f7a5a', stripe: '#7c8f77', trim: '#4a5f46' } } },
  { id: 'driftshirt', slot: 'top', name: 'Sun-faded shirt', text: 'Washed up after a storm. The salt has bleached the red cloth to pink at the shoulders.', from: 'found', where: 'On a wrack line after a storm.',
    look: { top: 'camp', sleeve: 'elbow', tuck: false, fade: ['#eab4aa', 0.75], c: { shirt: '#c2685c', stripe: '#e0a59a', trim: '#e9d8c4' } } },
  { id: 'oilskin', slot: 'top', name: 'Yellow oilskin jacket', text: 'A broad flap covers the buttons on the dull yellow coat.', from: 'sell', seller: 'chandlery', price: 260,
    look: { top: 'oilskin', c: { shirt: '#c9a83a', stripe: '#c9a83a', trim: '#b39230' } } },
  { id: 'wooljacket', slot: 'top', name: 'Short wool jacket', text: 'The thick grey wool ends just above the hips.', from: 'gift', seller: 'cloth', price: 220,
    look: { top: 'jacket', c: { shirt: '#6c6f72', stripe: '#6c6f72', trim: '#55585b' } } },
  { id: 'smock', slot: 'top', name: 'Waxed canvas smock', text: 'The loose brown smock has a high collar and a deep front pocket.', from: 'sell', seller: 'sail', price: 180,
    look: { top: 'smock', c: { shirt: '#7d6446', stripe: '#7d6446', trim: '#66503a' } } },
  { id: 'bluecoat', slot: 'top', name: 'Pilot\'s blue coat', text: 'The blue wool has plain horn buttons and a cuff mended in white thread.', from: 'found', where: 'In a lined locker aboard the wreck off Whalebone.', rare: true,
    look: { top: 'coat', patch: 'cuff', c: { shirt: '#243a5e', stripe: '#243a5e', trim: '#1b2c48', buckle: '#d8c8a0' } } },
  // ---- trousers ----
  { id: 'shorts', slot: 'legs', name: 'Canvas shorts', text: 'Sand-coloured canvas, cut off at the knee.', from: 'start',
    look: { legs: 'shorts', salt: 0.35, c: { shorts: '#c99a52', shortsTrim: '#dcb46e' } } },
  { id: 'decktrousers', slot: 'legs', name: 'Deck trousers', text: 'The heavy canvas is doubled at the knees.', from: 'sell', seller: 'cloth', price: 110,
    look: { legs: 'trousers', roll: true, knees: true, salt: 0.5, c: { shorts: '#9a8a6a', shortsTrim: '#867758' } } },
  { id: 'linentrousers', slot: 'legs', name: 'Rolled linen trousers', text: 'The loose legs turn up well clear of the ankles.', from: 'sell', seller: 'quay', price: 90,
    look: { legs: 'slops', roll: true, c: { shorts: '#ddd2b6', shortsTrim: '#efe6cf' } } },
  { id: 'oilskintrousers', slot: 'legs', name: 'Oilskin overtrousers', text: 'The dark legs are wide enough to pull over boots.', from: 'sell', seller: 'chandlery', price: 150,
    look: { legs: 'slops', roll: false, c: { shorts: '#3a3d34', shortsTrim: '#2e3029' } } },
  { id: 'wooltrousers', slot: 'legs', name: 'Piled wool trousers', text: 'The brown wool has a soft, raised surface and a broad waistband.', from: 'sell', seller: 'cloth', price: 130,
    look: { legs: 'trousers', roll: false, c: { shorts: '#6a4a34', shortsTrim: '#5a3e2c' } } },
  // ---- footwear ----
  { id: 'bare', slot: 'feet', name: 'Bare feet', text: 'Nothing between you and the deck.', from: 'start', look: { feet: 'bare' } },
  { id: 'ropesandals', slot: 'feet', name: 'Rope sandals', text: 'Flat braided straps cross over a woven sole.', from: 'start', seller: 'basket', price: 35,
    look: { feet: 'sandal', c: { sandal: '#b89a68' } } },
  { id: 'reefshoes', slot: 'feet', name: 'Reef shoes', text: 'Laced canvas uppers sit on thick soles with shallow grooves.', from: 'sell', seller: 'cobbler', price: 90,
    look: { feet: 'shoe', c: { boot: '#8f948c', sandal: '#3a3430' } } },
  { id: 'quayboots', slot: 'feet', name: 'Quay boots', text: 'The leather is dark with oil and the toes are rounded.', from: 'sell', seller: 'cobbler', price: 160,
    look: { feet: 'boot', c: { boot: '#3e2c22', sandal: '#2a1e18' } } },
  { id: 'deckshoes', slot: 'feet', name: 'Soft deck shoes', text: 'The pale leather uppers are stitched around flat, flexible soles.', from: 'sell', seller: 'cobbler', price: 120,
    look: { feet: 'moc', c: { boot: '#c8ad86', sandal: '#8a7458' } } },
  // ---- neckerchief ----
  { id: 'redkerchief', slot: 'neck', name: 'Red neckerchief', text: 'A narrow white border runs round the faded red square.', from: 'start', seller: 'cloth', price: 30,
    look: { scarf: true, c: { accent: '#c8503e' } } },
  // ---- in the water ----
  { id: 'woolcostume', slot: 'dive', name: 'Wool bathing costume', text: 'Knitted navy wool from the shoulders to the knees. It stays warm when wet.', from: 'sell', seller: 'cloth', price: 120,
    look: { suit: { top: 'jersey', sleeve: 'short', tuck: false, legs: 'shorts', feet: 'bare', scarf: false, c: { shirt: '#24324a', stripe: '#24324a', trim: '#e6dcc6', shorts: '#24324a', shortsTrim: '#2c3c58' } } } },
  { id: 'stripecostume', slot: 'dive', name: 'Striped bathing costume', text: 'Red and white hoops of knitted cotton. A rescued skipper\'s thanks.', from: 'gift',
    look: { suit: { top: 'jersey', sleeve: 'short', tuck: false, legs: 'shorts', feet: 'bare', scarf: false, c: { shirt: '#b8463a', stripe: '#efe6d6', trim: '#efe6d6', shorts: '#b8463a', shortsTrim: '#efe6d6' } } } },
];
export const ITEM = Object.fromEntries(WARDROBE.map((w) => [w.id, w]));
// A rescued skipper's thanks, in this order, one for each of the first ship rescues (rescues.js state event 'rescue').
export const RESCUE_GIFTS = ['stripecostume', 'watchcap', 'wooljacket'];
// Found: what is found where. beach: a share of the rare finds on beaches after a storm (activities.js takeFind) brings this
// shirt as well, once. landmark/wreck: the first time that place is found or that wreck searched.
export const FOUND = { beach: { item: 'driftshirt', afterFinds: 3 }, landmark: { lighthouse: 'rainhat' }, wreck: { sub: 'bluecoat' } };

const START = WARDROBE.filter((w) => w.from === 'start').map((w) => w.id);
const NONE_OK = { hat: true, neck: true, dive: true };
const opt = (list, v, d) => (list.some((x) => x[0] === v) ? v : d);
const idx = (list, v) => Math.max(0, list.findIndex((x) => x[0] === v));
const inRange = (n, len, d) => (Number.isInteger(n) && n >= 0 && n < len ? n : d);

export function defaultLook() {
  return { build: 'average', height: 'average', skin: 2, hair: 'tousle', hairCol: 1, iris: 0, eyes: 'almond', brows: 'soft', nose: 'straight', beard: 'none', freckles: false, lashes: false,
    hat: 'palmhat', top: 'blueshirt', legs: 'shorts', feet: 'ropesandals', neck: 'redkerchief', dive: 'none' };
}
export function emptyChar() { return { v: 1, look: null, owned: START.slice(), rescues: 0, finds: 0, made: false }; }
/** A saved record made safe: unknown items dropped, start items always owned, a broken look replaced. */
export function cleanChar(raw) {
  const c = emptyChar();
  if (!raw || typeof raw !== 'object') return c;
  if (Array.isArray(raw.owned)) for (const id of raw.owned) if (ITEM[id] && !c.owned.includes(id)) c.owned.push(id);
  c.rescues = Math.max(0, Math.min(99, raw.rescues | 0)); c.finds = Math.max(0, Math.min(9999, raw.finds | 0));
  c.made = !!raw.made;
  c.look = raw.look && typeof raw.look === 'object' ? cleanLook(raw.look, c) : null;
  return c;
}
export const owns = (c, id) => id === 'none' || (!!c && Array.isArray(c.owned) && c.owned.includes(id));
/** Every field valid. With c, a piece of clothing that is not owned is swapped for the starting one in that slot. */
export function cleanLook(raw, c = null) {
  const d = defaultLook(), T = LOOK_TABLE, L = raw && typeof raw === 'object' ? raw : {};
  const out = {
    build: opt(T.builds, L.build, d.build), height: opt(T.heights, L.height, d.height), skin: inRange(L.skin, T.skins.length, d.skin), hair: opt(T.hairStyles, L.hair, d.hair),
    hairCol: inRange(L.hairCol, T.hairColours.length, d.hairCol), iris: inRange(L.iris, T.irises.length, d.iris),
    eyes: opt(T.eyes, L.eyes, d.eyes), brows: opt(T.brows, L.brows, d.brows), nose: opt(T.noses, L.nose, d.nose), beard: opt(T.beards, L.beard, d.beard),
    freckles: !!L.freckles, lashes: !!L.lashes,
  };
  for (const s of SLOTS) {
    const v = L[s], it = ITEM[v];
    let ok = (v === 'none' && NONE_OK[s]) || (it && it.slot === s);
    if (ok && c && !owns(c, v)) ok = false;
    out[s] = ok ? v : (NONE_OK[s] && s !== 'hat' && s !== 'neck' ? 'none' : d[s]);
    if (c && !owns(c, out[s])) out[s] = NONE_OK[s] ? 'none' : d[s];
  }
  return out;
}
/** The options for character.js buildCharacter(): palette colours, outfit, face, hair, build and the bathing costume. */
export function lookOpts(look) {
  const L = cleanLook(look), T = LOOK_TABLE, [skin, skinShade] = T.skins[L.skin];
  const pal = { skin, skinShade, hair: T.hairColours[L.hairCol][0], iris: T.irises[L.iris][0], accent: T.accentPlain, belt: '#5b4033', buckle: '#d8b878' };
  const o = { palette: pal, hair: L.hair, build: L.build, height: T.heights[idx(T.heights, L.height)][2], face: { eyes: L.eyes, brows: L.brows, nose: L.nose, beard: L.beard, freckles: L.freckles, lashes: L.lashes }, scarf: false, hat: false };
  for (const s of ['hat', 'top', 'legs', 'feet', 'neck']) {
    const it = ITEM[L[s]]; if (!it) continue;
    const { c, ...rest } = it.look; Object.assign(o, rest); if (c) Object.assign(pal, c);
  }
  const suit = ITEM[L.dive];
  if (suit) { const { c, ...rest } = suit.look.suit; o.suit = { ...rest, palette: { ...(c || {}) } }; }
  return o;
}

// ---- co-op: a look as a short text. 'c1' then one character for each body field and two for each slot (an item index).
// 'c2' (character wave) is the same with one more body character, the height, at the end of the body fields; a look of
// average height is still sent as 'c1', so older clients read it, and 'c1' always decodes (as average height).
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
export function encodeLook(look) {
  const L = cleanLook(look), T = LOOK_TABLE;
  const one = [idx(T.builds, L.build), L.skin, idx(T.hairStyles, L.hair), L.hairCol, L.iris, idx(T.eyes, L.eyes), idx(T.brows, L.brows), idx(T.noses, L.nose), idx(T.beards, L.beard), L.freckles ? 1 : 0, L.lashes ? 1 : 0];
  if (L.height !== 'average') one.push(idx(T.heights, L.height));
  let s = (one.length > 11 ? 'c2' : 'c1') + one.map((n) => B36[n]).join('');
  for (const k of SLOTS) { const i = L[k] === 'none' ? 0 : WARDROBE.findIndex((w) => w.id === L[k]) + 1; s += B36[Math.floor(i / 36)] + B36[i % 36]; }
  return s;
}
/** The look in a text from encodeLook, or null if it is not one. Never throws; any odd field falls back to the default. */
export function decodeLook(s) {
  const nb = typeof s === 'string' && s.startsWith('c2') ? 12 : 11;
  if (typeof s !== 'string' || s.length !== 2 + nb + 2 * SLOTS.length || !(s.startsWith('c1') || s.startsWith('c2'))) return null;
  const T = LOOK_TABLE, n = (i) => B36.indexOf(s[i]);
  for (let i = 2; i < s.length; i++) if (n(i) < 0) return null;
  const at = (list, i) => (list[n(i)] ? list[n(i)][0] : undefined);
  const L = { build: at(T.builds, 2), skin: n(3), hair: at(T.hairStyles, 4), hairCol: n(5), iris: n(6), eyes: at(T.eyes, 7), brows: at(T.brows, 8), nose: at(T.noses, 9), beard: at(T.beards, 10), freckles: n(11) === 1, lashes: n(12) === 1 };
  if (nb === 12) L.height = at(T.heights, 13);
  const o = 2 + nb;
  SLOTS.forEach((k, j) => { const i = n(o + j * 2) * 36 + n(o + 1 + j * 2); L[k] = i === 0 ? 'none' : WARDROBE[i - 1] ? WARDROBE[i - 1].id : undefined; });
  return cleanLook(L);
}

/** Give an item. Returns true if it is new to you. */
export function grant(c, id) { if (!ITEM[id] || owns(c, id)) return false; c.owned.push(id); return true; }
/** Buy an item for coins. Returns { ok, cost, reason }; the caller takes the coins. */
export function buy(c, id, money) {
  const it = ITEM[id];
  if (!it || !it.seller || !(it.price > 0)) return { ok: false, cost: 0, reason: 'That is not for sale here.' };
  if (owns(c, id)) return { ok: false, cost: 0, reason: `You already have the ${it.name.toLowerCase()}.` };
  if (money < it.price) return { ok: false, cost: 0, reason: `Not enough coins: the ${it.name.toLowerCase()} costs ${it.price} and you have ${Math.floor(money)}.` };
  c.owned.push(id);
  return { ok: true, cost: it.price, reason: '' };
}
/** What is for sale at Gullhaven, by seller. */
export function shopList() {
  const out = {};
  for (const w of WARDROBE) if (w.seller && w.price > 0) (out[w.seller] ??= []).push(w);
  return out;
}

/** Build options for a co-op key: a look code (encodeLook) or, from players without one, a palette name. */
export function rigOptsFor(key) { const L = decodeLook(key), o = L ? lookOpts(L) : { palette: typeof key === 'string' && key ? key : 'islander' }; return WEAR.cold ? coldOpts(o) : o; }   // (friends dress for the north too)
/** The shirt colour of a look code (the name tag's dot), or null for a palette name. */
export function shirtOf(key) { const L = decodeLook(key); return L ? lookOpts(L).palette.shirt ?? null : null; }
/** True for a well-formed look code, without making anything (safe to call on every presence update). */
export function isLookCode(s) {
  if (typeof s !== 'string' || s.charCodeAt(0) !== 99 || !(s.charCodeAt(1) === 49 || s.charCodeAt(1) === 50) || s.length !== 2 + (s.charCodeAt(1) === 50 ? 12 : 11) + 2 * SLOTS.length) return false;
  for (let i = 2; i < s.length; i++) if (B36.indexOf(s[i]) < 0) return false;
  return true;
}
