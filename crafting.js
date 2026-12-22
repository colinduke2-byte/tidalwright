// Tidewright: crafting at the workshop on Driftwood Key (Phase 7, agent workshop). Draft: docs/drafts/phase7-crafting.md.
// Lures and flies, nets, pots, spear tips, lift bags and the dive lamps, made at the workshop bench from what you catch, find,
// beachcomb or buy. Nothing made here is a new kind of gear: every recipe puts its result into the system that already fishes
// or dives with it, so a crafted spoon is a spoon in the tackle box and a crafted pot is one more pot to set.
//   tackle box  state.g.tackle (tackle.js addItem)        fly box     state.g.fly.n (fly-rules.js)
//   nets        state.g.tackle.gear (tackle.js NETS)       landing net state.g.tackle.gear.net = 2 (the boat net)
//   pots        state.g.activities.potsOwned (activities.js TUNE.potMax)
//   spear tips  state.g.spearKit.tips (spear.js TIPS)      lift bags   state.g.wrecks.bags (wrecks.js LIFT_BAG.max)
//   dive lamps  state.g.lamps.own (divelights.js)
//
// Where the materials come from (one craft material can draw on several stores, cheapest first; MATS below):
//   stock   state.g.craft.stock: supplies ordered at the bench (thread, feathers, cork, lead, brass, wool, cane, cloth, carbide)
//   pocket  state.g.activities.pocket: beachcombing finds (cork floats, lead sinkers, brass swivels, shells, cuttlebone, sea glass)
//   goods   state.g.cook.goods: what the kitchen's trim gives from a catch (fish oil, fish leather, shell, cuttlebone)
//   key     state.g.home.mat: the Key's building store (timber, driftwood, rope, ironwork, stone, glass panes)
// Other modules can add craft materials with crafting.addMaterial(id, n) (for example feathers from a nest, Phase 7 nights).
//
// The top half of this file is pure (no DOM, no three.js), for node tests: tests/craft/recipes.mjs.
// createCrafting({ state, player, home, market, get }) -> crafting   (window.__tw.crafting)
//   crafting.open() / close() / isOpen    the bench panel (E at the workshop bench once the workshop stands)
//   crafting.craft(id) -> { ok, text }    make one (the panel's button)
//   crafting.have(matId) / addMaterial(id, n) / buy(matId)
//   crafting.setPriceSource(fn)           fn(matId, basePrice) -> coins: the economy agent's prices (economy.js), when it lands
// Save: state.g.craft = { v, stock: { matId: n }, made: { recipeId: n } } (normalizeCraft fills in an old save).
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { TACKLE_BY, NET_BY, normalizeTackle, addItem as addTackle, gearOf } from './tackle.js';
import { FLY_BY, normalizeFly } from './fly-rules.js';
import { potMaxOf } from './home-perks.js';   // the net loft on the Key: more pots
import { TUNE as ACT_TUNE, ensure as ensureActivities, FIND } from './activities.js';
import { LAMPS, LAMP_BY, normalizeLamps } from './divelights.js';
import { UI_VARS, UI_BASE_CSS, UI_SCALE_CSS, scalePx } from './ui-style.js';
import { isAction } from './controls-settings.js';
import { chandRow, CH_CSS } from './chandlery-ui.js';
import { ensureShopCss } from './shop-ui.js';   // the player's chosen keys

const plural = (s) => (/fly$/.test(s) ? s.slice(0, -1) + 'ies' : s + 's');

// ═════════════════════════════ numbers (one place, for the economy agent) ═════════════════════════════
// TODO(economy): supply prices are a local table until economy.js lands; setPriceSource() lets it take them over.
/** Craft materials. value: coins one unit is worth (for the value checks). sold: coins per unit at the bench (null: not sold).
 *  lot: units per order. key: ids in the Key's store; pocket: beachcombing find ids; goods: kitchen goods id. */
export const MATS = {
  thread:  { name: 'Waxed thread', unit: 'hank', value: 2, sold: 2, lot: 5, from: 'Order it at the bench.' },
  feather: { name: 'Moulted feathers', unit: 'feather', value: 2, sold: 2, lot: 6, from: 'Order them at the bench.' },
  wool:    { name: 'Brown wool yarn', unit: 'skein', value: 2, sold: 2, lot: 4, from: 'Order it at the bench.' },
  cane:    { name: 'Cane lengths', unit: 'bundle', value: 1, sold: 1, lot: 10, from: 'Order it at the bench from the basket maker.' },
  cloth:   { name: 'Sailcloth', unit: 'square metre', value: 12, sold: 12, lot: 1, from: 'Order it at the bench.' },
  carbide: { name: 'Carbide', unit: 'tin', value: 15, sold: 15, lot: 2, from: 'Order it at the bench. It comes sealed in tins.' },
  cork:    { name: 'Cork', unit: 'piece', value: 3, sold: 3, lot: 4, pocket: ['corknetfloat'], from: 'Order it at the bench, or pick up cork net floats on the beach.' },
  lead:    { name: 'Lead', unit: 'weight', value: 3, sold: 3, lot: 6, pocket: ['leadsinker'], from: 'Order it at the bench, or pick up lost lead sinkers on the beach.' },
  brass:   { name: 'Brass', unit: 'blank', value: 8, sold: 8, lot: 2, pocket: ['brassswivel', 'creellatch'], from: 'Order blanks at the bench, or pick up brass swivels and latches on the beach.' },
  iron:    { name: 'Ironwork', unit: 'piece', value: 8, sold: null, key: ['iron'], from: 'Nails and ironwork in the Key\'s store: order them at the Gullhaven chandlery or salvage them from the old wreck.' },
  wood:    { name: 'Wood', unit: 'piece', value: 6, sold: null, key: ['timber', 'driftwood'], pocket: ['cedarslat', 'driftwoodknot', 'forkeddriftwood', 'greyroot'], from: 'Sawn timber or driftwood in the Key\'s store, or wood picked up on the beach.' },
  rope:    { name: 'Rope', unit: 'length', value: 5, sold: null, key: ['rope'], from: 'Rope in the Key\'s store: order it at the Gullhaven chandlery or salvage it from the old wreck.' },
  stone:   { name: 'Ballast stone', unit: 'stone', value: 3, sold: null, key: ['stone'], from: 'Building stone in the Key\'s store: gather it on the Key\'s rocky beach.' },
  glass:   { name: 'Glass pane', unit: 'pane', value: 20, sold: null, key: ['glass'], from: 'Glass panes in the Key\'s store: buy them at the Gullhaven chandlery.' },
  shell:   { name: 'Shell', unit: 'shell', value: 3, sold: null, goods: 'shell', pocket: ['cockleshell', 'limpetshell', 'pinkscallopshell', 'whelkshell'], from: 'Shells from the beach, or shell craft from the kitchen\'s trim.' },
  bone:    { name: 'Bone', unit: 'piece', value: 3, sold: null, goods: 'bone', pocket: ['cuttlebone'], from: 'Cuttlebone from the beach or from the kitchen\'s trim.' },
  oil:     { name: 'Fish oil', unit: 'flask', value: 26, sold: null, goods: 'oil', from: 'Render oily fish at the kitchen (Trim).' },
  leather: { name: 'Fish leather', unit: 'skin', value: 70, sold: null, goods: 'leather', from: 'Tan the skin of a big fish at the kitchen (Trim), once the workshop stands.' },
  blueglass:  { name: 'Blue bottle glass', unit: 'piece', value: 18, sold: null, pocket: ['bluebottlelip'], from: 'A blue bottle lip, found now and then on the beach.' },
  amberglass: { name: 'Brown sea glass', unit: 'piece', value: 3, sold: null, pocket: ['brownseaglass'], from: 'Brown sea glass from the beach.' },
};
export const MAT_IDS = Object.keys(MATS);
/** The order the stores are drawn on: bench stock first, then beach finds, then the kitchen's goods, then the Key's store. */
export const STORE_ORDER = ['stock', 'pocket', 'goods', 'key'];

/** Shelves of the bench, in the order the panel shows them. */
export const GROUPS = [['lures', 'Lures'], ['flies', 'Flies'], ['nets', 'Nets'], ['pots', 'Pots and traps'], ['dive', 'Diving gear'], ['lamps', 'Dive lamps']];
// The recipes. lv: workshop step needed (1 work shelter, 2 tool shop, 3 fitting workshop with its metalworking hearth).
// mats: craft materials. gives: { to, id, n } (see the header). make/use: the draft's lines (docs/drafts/phase7-crafting.md).
export const RECIPES = [
  // ---- lures (draft 1.1 to 1.12; the ones that fish as an existing tackle item)
  { id: 'feather-jig', name: 'White feather jig', group: 'lures', lv: 1, mats: { iron: 1, feather: 3, thread: 1 }, gives: { to: 'tackle', id: 'bucktail', n: 1 },
    make: 'Bind the feathers behind the weighted head so they lie straight along the hook.', use: 'Lift it through the school and let the feathers open as it drops.' },
  { id: 'brass-spoon', name: 'Beaten brass spoon', group: 'lures', lv: 1, mats: { brass: 1, iron: 1 }, gives: { to: 'tackle', id: 'spoon', n: 1 },
    make: 'Hammer a shallow curve into the brass, smooth the edges and fit a ring through each end.', use: 'Draw it fast enough to wobble, then ease off to let it flutter down.' },
  { id: 'wooden-popper', name: 'Wooden popper', group: 'lures', lv: 1, mats: { wood: 1, iron: 1, lead: 1, oil: 1 }, gives: { to: 'tackle', id: 'popper', n: 1 },
    make: 'Cut a shallow cup in the nose, fit the wire and belly weight, then oil the wood.', use: 'Pull it sharply enough to spit water, then let it sit between pulls.' },
  { id: 'bone-minnow', name: 'Bone minnow', group: 'lures', lv: 1, mats: { bone: 1, iron: 1 }, gives: { to: 'tackle', id: 'minnow', n: 1 },
    make: 'Shape the bone into a slim baitfish, polish it smooth and drill an eye at either end for the rings.', use: 'Draw it through clear water with quick pulls and brief pauses.' },
  { id: 'shell-jig', name: 'Shell-backed jig', group: 'lures', lv: 1, mats: { iron: 2, lead: 1, shell: 1, thread: 1 }, gives: { to: 'tackle', id: 'jig', n: 1 },
    make: 'Smooth the shell and bind it flat against the shank with its pale face exposed.', use: 'Let it sink clear of cover and lift it in short strokes so the shell flashes as it tips.' },
  { id: 'cloth-squid', name: 'Black cloth squid', group: 'lures', lv: 1, mats: { cork: 1, iron: 1, cloth: 1, thread: 1 }, gives: { to: 'tackle', id: 'feather', n: 1 },
    make: 'Cut the cloth into a fringe, leaving the top joined, and lash it behind the cork head.', use: 'Tow it just below the surface so the strips stream behind the head.' },
  // ---- flies (draft 1.7 to 1.9): two to a tying, like a packet from the chandlery
  { id: 'shrimp-fly', name: 'Thread shrimp fly', group: 'flies', lv: 1, mats: { iron: 1, thread: 1, feather: 2, brass: 1 }, gives: { to: 'fly', id: 'fly-shrimp', n: 2 },
    make: 'Bind the paired beads across the shank and tie a sparse tuft of fibres behind them.', use: 'Let it sink near a feeding fish and move it with short pulls along the sand.' },
  { id: 'tarpon-streamer', name: 'Tarpon streamer', group: 'flies', lv: 1, mats: { iron: 1, feather: 4, thread: 1 }, gives: { to: 'fly', id: 'fly-minnow', n: 2 },
    make: 'Tie the feathers in matched pairs so the fly tracks straight when pulled.', use: 'Cast ahead of a moving fish and draw the fly across its path with steady pulls.' },
  { id: 'crab-fly', name: 'Wool crab fly', group: 'flies', lv: 1, mats: { iron: 1, wool: 1, thread: 1, brass: 1 }, gives: { to: 'fly', id: 'fly-crab', n: 2 },
    make: 'Tie the beads across the shank and trim the wool into a low, wide body with loose ends for legs.', use: 'Let it sink and use an occasional short pull to make it scuttle.' },
  // ---- nets (draft 2.1, 2.2, 2.6)
  { id: 'cast-net', name: 'Weighted cast net', group: 'nets', lv: 1, mats: { thread: 6, rope: 2, lead: 6 }, gives: { to: 'net', id: 'cast-net' },
    make: 'Space the weights evenly along the edge rope and rig the draw lines so the circle closes on retrieval.', use: 'Cast it over a shallow school on clear ground, let the edge sink and draw it shut.' },
  { id: 'bait-net', name: 'Fine-mesh bait net', group: 'nets', lv: 1, mats: { thread: 4, cane: 1, wood: 1 }, gives: { to: 'net', id: 'hand-net' },
    make: 'Sew the bag around the cane hoop and bind the hoop to the handle with a close whipping.', use: 'Lift it from underneath a passing fish and let it go again, or keep it for the aquarium.' },
  { id: 'ash-net', name: 'Ash hand net', group: 'nets', lv: 2, mats: { wood: 3, thread: 4, rope: 2, iron: 1 }, gives: { to: 'landing', id: 'net-boat' },
    make: 'Bend the ash into a hoop, lash it to the handle and sew the soft mesh around the rim.', use: 'Hold the hoop still in the water and guide the fish into it head first.' },
  // ---- pots and traps (draft 2.3 to 2.5): each is one more pot to set (activities.js); the bottom decides what comes up
  { id: 'cane-trap', name: 'Cane fish trap', group: 'pots', lv: 1, mats: { cane: 4, wood: 1, rope: 2, stone: 1, cork: 1, thread: 1 }, gives: { to: 'pot', id: 'pot' },
    make: 'Weave the cane around the ribs, narrow one end into a funnel and tie a separate escape flap with untreated cotton.', use: 'Set it on bare sand away from living coral and check it often enough to release unwanted fish promptly.' },
  { id: 'crab-pot', name: 'Slatted crab pot', group: 'pots', lv: 2, mats: { wood: 3, cane: 2, stone: 1, rope: 2, cork: 1, thread: 1 }, gives: { to: 'pot', id: 'pot' },
    make: 'Lash the slats around the frame, fit the funnels and hold the escape panel shut with plain cotton twine.', use: 'Bait it with fish scraps, set it on soft ground outside a channel and lift it on the next round.' },
  { id: 'lobster-pot', name: 'Lobster parlour pot', group: 'pots', lv: 2, mats: { wood: 4, thread: 2, stone: 2, rope: 3, cork: 1 }, gives: { to: 'pot', id: 'pot' },
    make: 'Build an outer chamber around the bait and fit a second funnel into the inner chamber, with a cotton-tied escape panel.', use: 'Set it on level sand beside the reef and haul it clear before the line can drag across coral.' },
  // ---- diving gear (draft 3.2 to 3.4)
  { id: 'three-prong', name: 'Three-prong spear tip', group: 'dive', lv: 2, mats: { iron: 3 }, gives: { to: 'tip', id: 'paralyser' },
    make: 'Forge the prongs into a common socket at the vice and pin it to the shaft.', use: 'Close the distance before taking a short shot over unobstructed sand.' },
  { id: 'slip-tip', name: 'Detachable slip tip', group: 'dive', lv: 3, mats: { iron: 6, brass: 2, thread: 2 }, gives: { to: 'tip', id: 'slip' },
    make: 'Seat the tip on the adaptor and join it to the shaft with a short tether so the tip can turn sideways when it slips free.', use: 'Take the shot in open water and recover the fish by the spear line from clear of its path.' },
  { id: 'lift-bag', name: 'Tarred canvas lift bag', group: 'dive', lv: 2, mats: { cloth: 3, oil: 2, rope: 2, iron: 1 }, gives: { to: 'liftbag', id: 'liftbag', n: 1 },
    make: 'Stitch the webbing around the outer shell to carry the load and fit the inner skin with an open mouth at the bottom.', use: 'Fix it to the piece with E, then stand clear while it rises.' },
  // ---- dive lamps (divelights.js): the brass and glass work needs the tool shop; the carbide lamps need the hearth
  { id: 'lamp-wide', name: 'Wide-beam oil lamp', group: 'lamps', lv: 2, mats: { brass: 4, glass: 2, oil: 2, iron: 2, leather: 1 }, gives: { to: 'lamp', id: 'wide' } },
  { id: 'lamp-head', name: 'Carbide head lamp', group: 'lamps', lv: 2, mats: { leather: 2, brass: 3, carbide: 2, iron: 2, glass: 1 }, gives: { to: 'lamp', id: 'head' } },
  { id: 'lamp-long', name: 'Long-throw carbide lamp', group: 'lamps', lv: 3, mats: { brass: 10, glass: 3, carbide: 4, iron: 4, leather: 1 }, gives: { to: 'lamp', id: 'long' } },
  { id: 'lamp-blue', name: 'Blue-glass reef lamp', group: 'lamps', lv: 3, mats: { brass: 10, glass: 4, blueglass: 1, amberglass: 1, carbide: 4, iron: 4, leather: 2, oil: 1 }, gives: { to: 'lamp', id: 'blue' } },
];
export const RECIPE_BY = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
/** Draft items left out on purpose, and why (the report and tests/craft/recipes.mjs read this). */
export const LEFT_OUT = {
  'bone-squid-jig': 'No tackle item fishes as a squid jig of bone; the glow squid jig is a different lure.',
  'cork-float': 'Bait and float is free and never runs out, so a crafted float would change nothing.',
  'sinker-set': 'Sinkers are part of every bottom rig already; there is no sinker item to put them in.',
  'barbed-tip': 'The single flopper comes with every spear, so there is nothing to make.',
  'catch-bag': 'There is no catch bag in the diving code to put it in.',
  'shell-knife': 'There is no shell knife in the game to put it in.',
};
/** The workshop tips (draft section 5), one a day on the bench. */
export const TIPS = [
  'Lay the spoon on the bench and run a scrap of line through the holes. If it comes out rough, smooth the edges again.',
  'Tie the feathers in with their curves facing each other. The fly will pull straighter.',
  'Try the float beside the steps before you fish it. With the bait hanging, you want just enough cork showing to see it dip.',
  'Close the hook eye before you tie on. A small gap is enough for fine line to slip through.',
  'Hang the cast net by its centre and look at the edge. A heavy patch will bring that side down first.',
  'Match the size of the old mesh when you mend a hole. A tight patch pulls the next row out of shape.',
  'Use plain cotton on the pot\'s escape flap. Tarred cord can keep it shut long after a lost pot ought to open.',
  'Swing the spear\'s flopper both ways before you put it away. Salt in the hinge can leave it stuck flat.',
  'Test the lift bag in the shallows after a patch. Watch the seam for bubbles before you trust it with a load.',
  'Trim the oil wick evenly and wipe the soot off the glass. A higher flame is little use behind a black pane.',
];
/** Limits the crafting rules check against (the live game reads them from wrecks.js and activities.js). */
export const LIMITS = { potMax: ACT_TUNE.potMax, liftBags: 3 };
/** What the same thing costs ready-made (coins): the value checks keep a crafted item cheaper than buying it. */
export function shopPrice(R) {
  const G = R.gives;
  if (G.to === 'tackle') return (TACKLE_BY[G.id]?.price ?? 0) * (G.n || 1);
  if (G.to === 'fly') return 50 * (G.n || 1) / 2;   // fly-rules.js FLY.kit: 2 flies for 50 coins
  if (G.to === 'net') return NET_BY[G.id]?.price ?? 0;
  if (G.to === 'landing') return 120;                // tackle.js GEAR net-boat
  if (G.to === 'pot') return ACT_TUNE.potPrice;
  if (G.to === 'tip') return { paralyser: 60, slip: 240 }[G.id] ?? 0;   // spear.js TIPS
  if (G.to === 'liftbag') return 150;                // wrecks.js LIFT_BAG.price
  if (G.to === 'lamp') return LAMP_BY[G.id]?.price ?? 0;
  return 0;
}
/** Coins the materials of a recipe are worth. */
export const matValue = (R) => Object.entries(R.mats).reduce((s, [m, n]) => s + MATS[m].value * n, 0);
/** Where a recipe's result goes, in words for the panel. */
export function givesText(R) {
  const G = R.gives, n = G.n || 1;
  if (G.to === 'tackle') { const nm = TACKLE_BY[G.id].name.toLowerCase(); return `Goes in the tackle box as ${n > 1 ? n + ' ' + plural(nm) : 'a ' + nm}.`; }
  if (G.to === 'fly') return `Ties ${n}. They go in the fly box as ${plural(FLY_BY[G.id].name.toLowerCase())}.`;
  if (G.to === 'net') return `A ${NET_BY[G.id].name.toLowerCase()} to hold in place of the rod.`;
  if (G.to === 'landing') return 'Lands fish to 15 kg beside the boat, like the boat net.';
  if (G.to === 'pot') return 'One more pot to set over the side. What comes up depends on the bottom you set it on.';
  if (G.to === 'tip') return `A ${G.id === 'slip' ? 'slip tip' : 'paralyser'} for the spear. Fit it on the market's Spear gear tab.`;
  if (G.to === 'liftbag') return 'Raises one heavy piece of salvage from a wreck.';
  if (G.to === 'lamp') return LAMP_BY[G.id].works;
  return '';
}

// ═════════════════════════════ the save and the stores ═════════════════════════════
export function defaultCraft() { return { v: 1, stock: {}, made: {} }; }
/** Bring state.g.craft of any age to the current shape (in place on g). Returns it. */
export function normalizeCraft(g) {
  let c = g.craft; if (!c || typeof c !== 'object') c = g.craft = defaultCraft();
  c.v = 1;
  for (const k of ['stock', 'made']) if (!c[k] || typeof c[k] !== 'object' || Array.isArray(c[k])) c[k] = {};
  for (const k of Object.keys(c.stock)) if (!MATS[k] || !(c.stock[k] > 0)) delete c.stock[k]; else c.stock[k] = Math.floor(c.stock[k]);
  for (const k of Object.keys(c.made)) if (!RECIPE_BY[k] || !(c.made[k] > 0)) delete c.made[k]; else c.made[k] = Math.floor(c.made[k]);
  return c;
}
// One store's record on g, read-only (null when the save has none yet): stock, pocket, goods, key.
function storeOf(g, s) {
  if (s === 'stock') return g.craft?.stock ?? null;
  if (s === 'pocket') return g.activities?.pocket ?? null;
  if (s === 'goods') return g.cook?.goods ?? null;
  if (s === 'key') return g.home?.mat ?? null;
  return null;
}
// The ids a material takes from each store, in order.
function sourcesOf(m) {
  const M = MATS[m], out = [];
  for (const s of STORE_ORDER) {
    if (s === 'stock' && M.sold) out.push([s, m]);
    if (s === 'pocket') for (const id of M.pocket || []) out.push([s, id]);
    if (s === 'goods' && M.goods) out.push([s, M.goods]);
    if (s === 'key') for (const id of M.key || []) out.push([s, id]);
  }
  return out;
}
/** How many units of a craft material the player has, over every store. */
export function have(g, m) {
  if (!MATS[m]) return 0;
  let n = 0; for (const [s, id] of sourcesOf(m)) { const S = storeOf(g, s); if (S) n += Math.max(0, Math.floor(S[id] || 0)); }
  return n;
}
/** Take n units, cheapest store first. Returns false (and takes nothing) when there are not enough. */
export function take(g, m, n) {
  if (have(g, m) < n) return false;
  for (const [s, id] of sourcesOf(m)) {
    if (n <= 0) break;
    const S = storeOf(g, s); if (!S || !(S[id] > 0)) continue;
    const k = Math.min(n, Math.floor(S[id])); S[id] -= k; n -= k;
    if (!S[id] && s !== 'key') delete S[id];
  }
  return true;
}

// ═════════════════════════════ the rules ═════════════════════════════
/** Can the result go where it goes? '' or the reason in a sentence. lim: LIMITS (or the live ones). */
export function giveBlock(g, R, lim = LIMITS) {
  const G = R.gives;
  if (G.to === 'net') { const t = g.tackle ? normalizeTackle(g.tackle) : null; return t && gearOf(t)[G.id] ? `You already have a ${NET_BY[G.id].name.toLowerCase()}.` : ''; }
  if (G.to === 'landing') { const t = g.tackle ? normalizeTackle(g.tackle) : null; return t && gearOf(t).net === 2 ? 'You already have a boat net. It lands fish to 15 kg.' : ''; }
  if (G.to === 'pot') { const a = ensureActivities(g); return a.potsOwned >= lim.potMax ? `You own ${lim.potMax} pots already, as many as you can look after.` : ''; }
  if (G.to === 'tip') return g.spearKit?.tips?.[G.id] ? `You already have a ${G.id === 'slip' ? 'slip tip' : 'paralyser'}.` : '';
  if (G.to === 'liftbag') return (g.wrecks?.bags | 0) >= lim.liftBags ? `You can carry ${lim.liftBags} lift bags at most, and you have ${g.wrecks.bags | 0}.` : '';
  if (G.to === 'lamp') return normalizeLamps(g).own[G.id] ? `You already have the ${LAMP_BY[G.id].name.toLowerCase()}.` : '';
  return '';
}
/** Put the result where it goes. Returns the sentence for the panel. */
export function give(g, R) {
  const G = R.gives, n = G.n || 1;
  if (G.to === 'tackle') { const t = g.tackle = normalizeTackle(g.tackle); const c = addTackle(t, G.id, n); const nm = TACKLE_BY[G.id].name.toLowerCase(); return `${R.name} made. You have ${c} ${c > 1 ? plural(nm) : nm} in the tackle box.`; }
  if (G.to === 'fly') { const f = g.fly = normalizeFly(g.fly); f.n[G.id] = (f.n[G.id] | 0) + n; if (!f.cur) f.cur = G.id; return `You tie ${n} ${plural(R.name.toLowerCase())}. The fly box has ${f.n[G.id]}.`; }
  if (G.to === 'net') { const t = g.tackle = normalizeTackle(g.tackle); gearOf(t)[G.id] = true; return `${R.name} made. Choose it in the tackle box (hold T).`; }
  if (G.to === 'landing') { const t = g.tackle = normalizeTackle(g.tackle); gearOf(t).net = 2; return `${R.name} made. Fish to 15 kg can now be netted beside the boat.`; }
  if (G.to === 'pot') { const a = ensureActivities(g); a.potsOwned++; return `${R.name} made. You own ${a.potsOwned} pot${a.potsOwned > 1 ? 's' : ''}; set them from the deck with E.`; }
  if (G.to === 'tip') { const d = g.spearKit && typeof g.spearKit === 'object' ? g.spearKit : (g.spearKit = {}); if (!d.tips || typeof d.tips !== 'object') d.tips = {}; d.tips.flopper = 1; d.tips[G.id] = 1; return `${R.name} made. Fit it on the market's Spear gear tab.`; }
  if (G.to === 'liftbag') { const w = g.wrecks && typeof g.wrecks === 'object' ? g.wrecks : (g.wrecks = { bags: 0, salvage: {} }); w.bags = (w.bags | 0) + n; return `${R.name} made. You carry ${w.bags}.`; }
  if (G.to === 'lamp') { const L = normalizeLamps(g); L.own[G.id] = 1; if (!L.cur) L.cur = G.id; return `${R.name} made. Press L under water to light it, Shift and L to change lamps.`; }
  return '';
}
/** Can recipe R be made now? ctx: { level (the workshop's step, 0 when not built), lim }. Returns { ok, reason, missing }. */
export function check(g, R, ctx = {}) {
  if (!R) return { ok: false, reason: 'There is no such thing to make.', missing: [] };
  const lv = ctx.level | 0;
  if (!lv) return { ok: false, reason: 'Build the workshop on Driftwood Key first.', missing: [] };
  if (lv < R.lv) return { ok: false, reason: `This needs the ${['work shelter', 'tool shop', 'fitting workshop'][R.lv - 1]}. Your workshop is the ${['work shelter', 'tool shop', 'fitting workshop'][lv - 1]}.`, missing: [] };
  const missing = [];
  for (const [m, n] of Object.entries(R.mats)) { const h = have(g, m); if (h < n) missing.push({ m, need: n, have: h }); }
  if (missing.length) return { ok: false, reason: 'Not enough materials: ' + missing.map((x) => `${MATS[x.m].name.toLowerCase()} ${x.have} of ${x.need}`).join(', ') + '.', missing };
  const b = giveBlock(g, R, ctx.lim || LIMITS); if (b) return { ok: false, reason: b, missing };
  return { ok: true, reason: '', missing };
}
/** Make one. Takes the materials and puts the result where it goes. Returns { ok, text }. */
export function craft(g, id, ctx = {}) {
  const R = RECIPE_BY[id], c = check(g, R, ctx);
  if (!c.ok) return { ok: false, text: c.reason };
  for (const [m, n] of Object.entries(R.mats)) take(g, m, n);
  const text = give(g, R), cr = normalizeCraft(g); cr.made[id] = (cr.made[id] | 0) + 1;
  return { ok: true, text };
}
/** Order one lot of a supply at the bench. price(m) -> coins per unit. Returns { ok, text, coins }. */
export function order(g, m, money, price = (id) => MATS[id].sold) {
  const M = MATS[m]; if (!M || !M.sold) return { ok: false, text: 'That is not sold at the bench.', coins: 0 };
  const coins = Math.round(price(m, M.sold) * M.lot);
  if (money < coins) return { ok: false, text: `${M.lot} ${M.name.toLowerCase()} cost ${coins} coins and you have ${Math.floor(money)}.`, coins: 0 };
  const c = normalizeCraft(g); c.stock[m] = (c.stock[m] | 0) + M.lot;
  return { ok: true, text: `Ordered ${M.lot} ${M.name.toLowerCase()}. You have ${have(g, m)}.`, coins };
}
/** The tip shown on the bench on a given day. */
export const tipOf = (day) => TIPS[((day | 0) % TIPS.length + TIPS.length) % TIPS.length];

// ═════════════════════════════ the bench in the game ═════════════════════════════
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
.twk-root { position: fixed; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; background: rgba(4, 14, 22, 0.35); ${UI_VARS} }
.twk-panel { width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 48px); display: flex; flex-direction: column; background: var(--ui-panel-menu); color: var(--ui-ink);
  border-radius: var(--ui-radius); font: 13px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; box-shadow: 0 8px 30px rgba(0,0,0,0.4); }
.twk-head { display: flex; align-items: center; gap: 12px; padding: 12px 14px 8px; border-bottom: 1px solid var(--ui-line); }
.twk-head b { font-size: 18px; flex: 1; } .twk-head .m { color: var(--ui-accent); }
.twk-tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 14px 0; }
.twk-body { overflow: auto; padding: 8px 14px 12px; }
.twk-tip { color: var(--ui-quiet); font-style: italic; margin: 4px 0 8px; }
.twk-row { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; padding: 8px 0; border-bottom: 1px solid var(--ui-line); }
.twk-row b { font-size: 14px; } .twk-row .q { color: var(--ui-quiet); font-size: 12px; } .twk-row .why { color: var(--ui-warn); font-size: 12px; }
.twk-row .mats span { display: inline-block; margin-right: 10px; font-size: 12px; } .twk-row .mats span.short { color: var(--ui-warn); }
.twk-row button { align-self: center; }
.twk-note { padding: 8px 14px; border-top: 1px solid var(--ui-line); color: var(--ui-good); } .twk-note.bad { color: var(--ui-warn); }
.twk-table { width: 100%; border-collapse: collapse; } .twk-table td { padding: 5px 6px; border-bottom: 1px solid var(--ui-line); font-size: 12.5px; } .twk-table td.n { text-align: right; white-space: nowrap; }
.twk-root .ui-btn.go { background: var(--ui-accent); color: #2a1c00; font-weight: 600; }
${UI_BASE_CSS('.twk-root')}`;


/** moreLevel() -> the step of a workshop bench in reach that is not the Key's (homestead.js), or null. */
export const craftHooks = { moreLevel: null };
export function createCrafting({ state, player = null, home = null, market = null, get = (k) => (typeof window !== 'undefined' && window.__tw ? window.__tw[k] ?? null : null) } = {}) {
  let priceSource = null;
  const G = () => state.g, H = () => home || get('home');
  const level = () => { const h = H(); return Math.max(h && h.level ? h.level('workshop') | 0 : 0, craftHooks.moreLevel ? craftHooks.moreLevel() : 0); };   // moreLevel: a workshop on another island (homestead.js)
  const lim = () => { const w = get('wrecks'); return { potMax: potMaxOf(state.g), liftBags: w?.LIFT_BAG?.max ?? LIMITS.liftBags }; };
  const price = (m, base) => { if (priceSource) { try { const p = priceSource(m, base); if (Number.isFinite(p) && p > 0) return p; } catch (e) { /* fall back to the local table */ } } return base; };
  const now = () => get('clock')?.t ?? 0;
  const say = (t) => { if (player && player.say) player.say(t, now()); };

  // ---- the bench: E at the workshop's bench once the workshop stands
  const benchAt = () => { const h = H(); return (h && h.spot && (h.spot('workshop', 'bench') || h.spot('workshop', 'door'))) || { x: 1e9, z: 1e9 }; };
  const bench = { id: 'craft-bench', r: 2.4, label: 'E work at the bench', enabled: () => level() > 0 && !isOpen, use: () => open() };
  Object.defineProperty(bench, 'x', { get: () => benchAt().x }); Object.defineProperty(bench, 'z', { get: () => benchAt().z });
  state.addInteractable(bench);

  // ---- the panel
  let root = null, panel = null, isOpen = false, tab = 'lures', note = '', noteBad = false, unsub = null;
  function build() {
    if (root || typeof document === 'undefined') return;
    const st = document.createElement('style'); st.textContent = UI_SCALE_CSS + scalePx(CSS + CH_CSS); document.head.appendChild(st); ensureShopCss();
    root = document.createElement('div'); root.className = 'twk-root';
    root.innerHTML = '<div class="twk-panel" role="dialog" aria-label="Workshop bench"></div>'; panel = root.firstChild;
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
    root.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) { act(b.dataset.act, b.dataset); return; } if (e.target === root) close(); });
    window.addEventListener('keydown', (e) => {
      if (!isOpen || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
      if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
      e.stopImmediatePropagation();
    }, true);
  }
  function open(t) {
    build(); if (!root) return false;
    if (isOpen) close();
    normalizeCraft(G()); if (t && GROUPS.some(([id]) => id === t) || t === 'supplies') tab = t;
    note = ''; noteBad = false; isOpen = true; pauseHold(state, 'crafting', () => isOpen);
    document.body.appendChild(root); render();
    unsub = state.on ? state.on('change', () => { if (isOpen) render(); }) : null;
    return true;
  }
  function close() {
    if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'crafting');
    if (typeof unsub === 'function') unsub(); unsub = null;
  }
  function matLine(R) {
    const g = G();
    return Object.entries(R.mats).map(([m, n]) => { const h = have(g, m); return `<span class="${h < n ? 'short' : ''}">${esc(MATS[m].name)} ${n} (you have ${Math.min(h, 999)})</span>`; }).join('');
  }
  function render() {
    if (!isOpen) return;
    const g = G(), lv = level(), L = lim();
    let body = `<p class="twk-tip">"${esc(tipOf(g.day))}"</p>`;
    if (tab === 'supplies') {
      body += '<p class="q">Elowen sends supplies over from the Gullhaven chandlery on the next boat. Everything else comes from the Key\'s store, the beach and the kitchen\'s trim.</p><table class="twk-table">';
      for (const m of MAT_IDS) {
        const M = MATS[m], h = have(g, m), coins = M.sold ? Math.round(price(m, M.sold) * M.lot) : 0;
        body += M.sold ? chandRow({ name: M.name, text: M.from, have: `You have ${h}`, price: coins, unit: `coins for ${M.lot}`, money: g.money, key: `sp-${m}`, data: { act: 'buy', m }, cls: 'ui-btn' })
          : `<tr><td><b>${esc(M.name)}</b> <small class="ch-have">You have ${h}</small><br><small class="q">${esc(M.from)}</small></td><td class="n" colspan="2"></td></tr>`;
      }
      body += '</table>';
    } else {
      for (const R of RECIPES.filter((r) => r.group === tab)) {
        const c = check(g, R, { level: lv, lim: L });
        body += `<div class="twk-row"><div><b>${esc(R.name)}</b>${R.make ? `<div class="q">${esc(R.make)}</div>` : ''}<div class="q">${esc(givesText(R))}</div><div class="mats">${matLine(R)}</div>${c.ok ? '' : `<div class="why">${esc(c.reason)}</div>`}</div>
          <button class="ui-btn${c.ok ? ' go' : ''}" data-act="make" data-id="${R.id}"${c.ok ? '' : ' disabled'}>Make it</button></div>`;
      }
    }
    const tabs = [...GROUPS, ['supplies', 'Supplies']].map(([id, label]) => `<button class="ui-tab${tab === id ? ' on' : ''}" data-act="tab" data-id="${id}">${esc(label)}</button>`).join('');
    panel.innerHTML = `<div class="twk-head"><b>Workshop bench</b><span class="m">${Math.floor(g.money)} coins</span><button class="ui-btn" data-act="close">Esc</button></div>
      <div class="twk-tabs">${tabs}</div><div class="twk-body">${body}</div>${note ? `<div class="twk-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
  }
  function changed() { if (state.emit) state.emit('change'); if (state.save) state.save(); }
  function doCraft(id) {
    const r = craft(G(), id, { level: level(), lim: lim() });
    if (r.ok) { changed(); if (state.emit) state.emit('crafted', id); }
    return r;
  }
  function buy(m) {
    const r = order(G(), m, G().money, price);
    if (r.ok) { state.addMoney ? state.addMoney(-r.coins) : (G().money -= r.coins); changed(); }
    return r;
  }
  function act(a, d) {
    if (a === 'close') return close();
    if (a === 'tab') { tab = d.id; note = ''; return render(); }
    let r = null;
    if (a === 'make') r = doCraft(d.id);
    if (a === 'buy') r = buy(d.m);
    if (r) { note = r.text; noteBad = !r.ok; render(); }
  }

  const api = {
    open, close, get isOpen() { return isOpen; }, get tab() { return tab; },
    craft: doCraft, buy, check: (id) => check(G(), RECIPE_BY[id], { level: level(), lim: lim() }),
    have: (m) => have(G(), m),
    /** Add craft materials to the bench stock (other modules: feathers from a nest, and so on). Returns the new total. */
    addMaterial(m, n) { if (!MATS[m] || !Number.isFinite(n)) return 0; const c = normalizeCraft(G()); c.stock[m] = Math.max(0, (c.stock[m] | 0) + Math.floor(n)); if (!c.stock[m]) delete c.stock[m]; changed(); return have(G(), m); },
    setPriceSource(fn) { priceSource = typeof fn === 'function' ? fn : null; },
    say, bench, RECIPES, MATS,
  };
  if (state.on) state.on('load', () => { normalizeCraft(G()); });
  normalizeCraft(G());
  return api;
}
