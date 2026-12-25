// Tidewright side quests (Phase 7, agent story): a small quest framework in the journal, and the side quests of
// docs/drafts/phase7-side-quests.md. The first ten are here; the other 26 are in quests-more.js, each behind its own switch (QUEST_ON) until its
// words are approved, and quest-parts.js does their kinds of step. WAITING lists the ones that are off.
//
//   createQuests({ state, player, journal?, get? }) -> quests
//     quests.update(dt)          a few times a second: places reached, birds named through the glasses, night, rowing
//     quests.offers()            quests that can be taken where you are now; quests.take(id), quests.choose(id, 'a' | 'b')
//     quests.active() / done()   [{ id, step, choice }] and [{ id, choice, day }]; quests.data() the save (state.g.quests)
//     quests.journalPage         { id: 'quests', label: 'Quests', count, html } (index.html adds it to the journal)
//   get(): the live modules the checks read, { birding, rowing } (index.html passes () => window.__tw).
// The rules are pure (stepDone, advance) so node tests walk every quest from its offer to its reward.
//
// How a quest runs. Each quest has a giver and an island. While you are at that island (on land or within its waters) the
// Quests page of the journal offers it, with the giver's opening line; "Take it on" starts it. Each step is something the
// game can check: a place reached (on foot, on the water, rowing, at night), a catch by a method, a fish let go, a photo
// with enough stars, a bird named through the glasses, a fish in your bag. The choice (in the draft, step 3) is made on
// the Quests page before the step it changes, so the game knows which ending you are working toward. The last step is
// always to go back to the giver's island; then the closing line for your choice, the coins and the keepsake.
// Keepsakes (burgees, recipes, marks, plates) are recorded on the Quests page; a mark is also drawn on the chart where the work was done.
// The aquarium print stands by the Key's aquarium; the two bird plates, the burgee and the net needle hang in the Key's house (home-look.js
// KEEPSAKES). Recipe cards are names only.
// Saved in state.g.quests = { a: { id: { s, c, n, at, day } }, d: { id: { c, day } }, keep: [names] } (old saves: empty).
import { ISLANDS } from './atlas.js';
import { MORE, ORDER, SAY, questOn } from './quests-more.js';
import { partDone, canOffer, createParts } from './quest-parts.js';
import { RECIPE_BY } from './cooking.js';

const ISL = Object.fromEntries(ISLANDS.map((I) => [I.id, I]));
// Every number in one table (the economy agent tunes these). coins: docs/drafts/phase7-side-quests.md (180 to 650).
export const QUEST_TUNE = {
  maxActive: 3,          // quests you can carry at once
  near: 220,             // m beyond an island's radius that still counts as "at" it (its waters)
  photoStars: 2,         // stars a quest photo needs
  spotGap: 6,            // s between two sightings that count apart (a count)
  spotAway: 20, spotMove: 25,   // one bird counts again only after s out of the glasses, and m from where it was counted (it comes in again, or calls from another perch)
  potNear: 280,          // m beyond the shore where a pot is still off that island
  apart: 30,             // m between two pot hauls that count as two patches
  awayMin: 30,           // real minutes since the save that make it a break: then the quest you were last on is said once...
  backS: 5,              // ...this many seconds into play
};

// Step kinds: at { island, on: 'land' | 'water' | 'row' | 'any', night? }, choose, catch { sp, method?, n?, night? },
// release { sp, night? }, photo { key, stars? }, spot { bird, n? }, have { sp }, haul { sp?, apart: true | false }.
// branch: { a: step, b: step } picks by the choice. Every step has text (what the Quests page shows).
const FIRST = [
  { id: 'q05', n: 5, title: 'The fish on the slate', island: 'cliffs', giver: 'Demelza', coins: 300,
    start: 'You can put a fish on the slate without putting it in the kitchen.',
    choice: { a: 'Log its length and let it go', b: 'Keep it for the contest supper' },
    keep: { a: 'A release-class burgee', b: 'Demelza\'s grunt broth recipe' },
    close: { a: 'The length is plain on the slate. I saw it swim off well enough.', b: 'Leave it with the cook. I\'ll put your name by the bowl.' },
    learn: 'Keeping a fish in the water cuts handling stress.',
    steps: [
      { k: 'at', island: 'cliffs', on: 'land', text: 'Register at the Gullhaven quay.' },
      { k: 'choose', text: 'Decide: log it and let it go, or keep it for the contest supper.' },
      { k: 'branch', a: { k: 'release', sp: 'frenchgrunt', method: 'rod', text: 'Catch a French grunt on rod and line and let it go (Y).' },
        b: { k: 'catch', sp: 'frenchgrunt', method: 'rod', text: 'Catch a French grunt on rod and line and keep it.' } },
    ] },
  { id: 'q06', n: 6, title: 'A clear cast', island: 'cliffs', giver: 'Old Tam', coins: 210,
    start: 'Wait till they come over the clean sand, where you can see what the net will fall on.',
    choice: { a: 'Keep two mullet for supper', b: 'Let them all go' },
    keep: { a: 'A net needle', b: 'A practice mark' },
    close: { a: 'Those will do. Leave the net spread while we eat.', b: 'A clean cast is worth seeing even when the basket comes back empty.' },
    learn: 'Striped mullet school in shallow coastal water.',
    steps: [
      { k: 'at', island: 'cliffs', on: 'water', text: 'Find the mullet by the Gullhaven quay.' },
      { k: 'choose', text: 'Decide: two mullet for supper, or let them all go.' },
      { k: 'branch', a: { k: 'catch', sp: 'stripedmullet', method: 'net', n: 2, text: 'Cast the net over the bare sand and keep two striped mullet.' },
        b: { k: 'release', sp: 'stripedmullet', text: 'Cast the net over the bare sand and let the mullet go.' } },
    ] },
  { id: 'q10', n: 10, title: 'The pot by the roots', island: 'home', giver: 'Peter', coins: 250,
    start: 'Try the marked patches of mud and tell me which one lets the pot come up clean.',
    choice: { a: 'Test the second patch', b: 'Move the marker off the roots and lift again' },
    keep: { a: 'A pot-ground mark', b: 'A quick-release marker line' },
    close: { a: 'That\'s another place to set when the first one\'s crowded.', b: 'Leave the mark there. I\'d sooner have a clean haul than a short row.' },
    learn: 'Blue crabs swim with paddle-shaped rear legs.',
    steps: [
      { k: 'haul', sp: 'bluecrab', island: 'home', text: 'Set a pot on the mud off Driftwood Key and haul up a blue crab.' },
      { k: 'choose', text: 'Decide: try the second patch, or move the marker and lift again.' },
      { k: 'branch', a: { k: 'haul', apart: true, text: 'Set a pot on another patch, at least 30 m from the first, and haul it.' },
        b: { k: 'haul', apart: false, text: 'Set the pot again close by, clear of the roots, and haul it.' } },
    ] },
  { id: 'q12', n: 12, title: 'Fish from the sand', island: 'home', giver: 'Demelza', coins: 280,
    start: 'Look over the bare sand first. The one against the coral can stay there.',
    choice: { a: 'Spear it over open sand', b: 'Photograph it' },
    keep: { a: 'A flounder recipe', b: 'An aquarium print' },
    close: { a: 'That\'s supper. Lay it flat on the board while I fetch the pan.', b: 'I can see the rings once I know where to look. Leave the sand in the print.' },
    learn: 'Peacock flounders change pattern to match the bottom.',
    steps: [
      { k: 'at', island: 'home', on: 'swim', text: 'Swim to the sand outside the Driftwood Key reef.' },
      { k: 'choose', text: 'Decide: spear it over open sand, or photograph it.' },
      { k: 'branch', a: { k: 'catch', sp: 'peacockflounder', method: 'spear', text: 'Spear a peacock flounder.' },
        b: { k: 'photo', key: 'peacockflounder', text: 'Photograph a peacock flounder (two stars or more).' } },
    ] },
  { id: 'q15', n: 15, title: 'Sticks in the lagoon', island: 'atoll', giver: 'Dr Quayle', coins: 260,
    start: 'You can see the nest from the far bank if you take the path above the sand.',
    choice: { a: 'Photograph a nest bird', b: 'Count the adults coming in' },
    keep: { a: 'A pelican plate', b: 'A flyway mark' },
    close: { a: 'The feet are on the rim. I can see where the bird put the stick.', b: 'The arrivals came from the same gap. I\'ll watch there on the next visit.' },
    learn: 'Brown pelicans nest on mangrove stick platforms.',
    steps: [
      { k: 'at', island: 'atoll', on: 'land', text: 'Walk the path above the sand at Palm Ring.' },
      { k: 'spot', bird: 'pelican', text: 'Name a brown pelican through the glasses.' },
      { k: 'choose', text: 'Decide: photograph one, or count the adults coming in.' },
      { k: 'branch', a: { k: 'photo', key: 'bird:pelican', text: 'Photograph a brown pelican (two stars or more).' },
        b: { k: 'spot', bird: 'pelican', n: 3, text: 'Count three brown pelicans coming in, through the glasses.' } },
    ] },
  { id: 'q22', n: 22, title: 'The tern watch', island: 'cays', giver: 'Dr Quayle', coins: 260,
    start: 'Take the screened path and watch which birds carry a fish all the way in.',
    choice: { a: 'Photograph birds coming in', b: 'Count the birds passing seaward' },
    keep: { a: 'A colony mark', b: 'A seaward watch mark' },
    close: { a: 'That fish is still in the bill. I can tell where the bird was going.', b: 'Good. I\'ll count them apart from the ones coming in over the sand.' },
    learn: 'Sooty terns breed in island colonies and feed at sea.',
    steps: [
      { k: 'at', island: 'cays', on: 'land', text: 'Walk to the screen on Lantern Cays.' },
      { k: 'spot', bird: 'sooty', text: 'Name a sooty tern through the glasses.' },
      { k: 'choose', text: 'Decide: photograph the birds coming in, or count the ones going out.' },
      { k: 'branch', a: { k: 'photo', key: 'bird:sooty', text: 'Photograph a sooty tern (two stars or more).' },
        b: { k: 'spot', bird: 'sooty', n: 3, text: 'Count three sooty terns passing seaward, through the glasses.' } },
    ] },
  { id: 'q23', n: 23, title: 'A school at the bar', island: 'cays', giver: 'Demelza', coins: 240,
    start: 'Cast when the whole edge of the school is over water deep enough for the net.',
    choice: { a: 'Land a small supper', b: 'Let the school go and mark the ground' },
    keep: { a: 'A sardine recipe', b: 'A school mark' },
    close: { a: 'That\'s enough for the pan. Spread the net where it can drain.', b: 'I\'ll try your mark when there are more mouths to feed.' },
    learn: 'A cast net sinks by its weighted edge and closes on retrieval.',
    steps: [
      { k: 'at', island: 'cays', on: 'water', text: 'Find the sardines inside the bar at Lantern Cays.' },
      { k: 'choose', text: 'Decide: a small supper, or let the school go.' },
      { k: 'branch', a: { k: 'catch', sp: 'sardine', method: 'net', text: 'Cast the net on the school and keep a few sardines.' },
        b: { k: 'release', sp: 'sardine', text: 'Cast the net on the school and let the sardines go.' } },
    ] },
  { id: 'q24', n: 24, title: 'Grunts after dark', island: 'cays', giver: 'Demelza', coins: 290, night: true,
    start: 'Try the sand beyond the ledge and tell me what takes the shrimp.',
    choice: { a: 'Log it and let it go', b: 'Keep it for the pan' },
    keep: { a: 'A night feeding mark', b: 'Fried grunt with lime (recipe)' },
    close: { a: 'Put the sand patch in your notes. That\'s where I\'ll try on the next quiet night.', b: 'Set it down here. There\'s enough heat left in the pan.' },
    learn: 'French grunts leave reef shelter at dusk to feed.',
    steps: [
      { k: 'at', island: 'cays', on: 'row', night: true, text: 'Row out to the sand beyond the ledge at Lantern Cays after dark.' },
      { k: 'choose', text: 'Decide: log it and let it go, or keep it for the pan.' },
      { k: 'branch', a: { k: 'release', sp: 'frenchgrunt', night: true, text: 'Catch a French grunt after dark and let it go.' },
        b: { k: 'catch', sp: 'frenchgrunt', night: true, text: 'Catch a French grunt after dark and keep it.' } },
    ] },
  { id: 'q28', n: 28, title: 'A call behind the leaves', island: 'mangrove', giver: 'Dr Quayle', coins: 250,
    start: 'Walk to the quiet bend and wait where the branches part over the channel.',
    choice: { a: 'Photograph its face', b: 'Map two calling perches' },
    keep: { a: 'A cuckoo plate', b: 'A listening stop' },
    close: { a: 'The dark mask shows, just above the little twig.', b: 'That gap between the perches is worth keeping on the map.' },
    learn: 'Mangrove cuckoos stay hidden while calling.',
    steps: [
      { k: 'at', island: 'mangrove', on: 'any', text: 'Go to the quiet bend in the Tangle Isles.' },
      { k: 'spot', bird: 'cuckoo', text: 'Name a mangrove cuckoo through the glasses.' },
      { k: 'choose', text: 'Decide: photograph its face, or map two calling perches.' },
      { k: 'branch', a: { k: 'photo', key: 'bird:cuckoo', text: 'Photograph a mangrove cuckoo (two stars or more).' },
        b: { k: 'spot', bird: 'cuckoo', n: 2, text: 'Name mangrove cuckoos at two perches, through the glasses.' } },
    ] },
  { id: 'q29', n: 29, title: 'Mullet on the open flat', island: 'mangrove', giver: 'Demelza', coins: 270,
    start: 'Row past the last roots before you cast, where you can see the whole net come down.',
    choice: { a: 'Keep a supper portion', b: 'Let them all go for a count' },
    keep: { a: 'A mullet recipe', b: 'A flat mark' },
    close: { a: 'That\'ll feed the crew. Keep the small ones moving next time too.', b: 'The tally tells me enough. We can leave that flat quiet for the rest of the tide.' },
    learn: 'Mullet feed on material mixed with sediment.',
    steps: [
      { k: 'at', island: 'mangrove', on: 'row', text: 'Row to the bare flat past the last roots at the Tangle Isles.' },
      { k: 'choose', text: 'Decide: a supper portion, or let them all go for a count.' },
      { k: 'branch', a: { k: 'catch', sp: 'stripedmullet', method: 'net', text: 'Cast on the mullet and keep a supper portion.' },
        b: { k: 'release', sp: 'stripedmullet', text: 'Cast on the mullet and let them go.' } },
    ] },
];
/** The quests that are in the game: the first ten, and those of quests-more.js that are switched on. */
export const QUESTS = [...FIRST, ...MORE.filter((q) => questOn(q.id))];
export const WAITING = MORE.filter((q) => !questOn(q.id)).map((q) => ({ n: q.n, id: q.id, title: q.title, waits: 'its words to be approved (quests-more.js QUEST_ON)' }));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------------------------------------------------------------
// The pure rules
// ---------------------------------------------------------------------------------------------------------------------
/** The step a quest is on, with its branch resolved by the choice (null when every step is done: go back to the giver). */
export function stepOf(Q, rec) {
  const S = Q.steps[rec.s]; if (!S) return null;
  return S.k === 'branch' ? (rec.c ? S[rec.c] : null) : S;
}
/** Is the player at island id? ctx.pos {x, z}, ctx.mode ('walk', 'swim', 'dive', 'helm', 'crew'), ctx.rowing. */
export function atIsland(id, on, ctx) {
  const I = ISL[id]; if (!I || !ctx.pos) return false;
  const d = Math.hypot(ctx.pos.x - I.x, ctx.pos.z - I.z);
  if (on === 'land') return ctx.mode === 'walk' && d < I.r;
  if (d > I.r + QUEST_TUNE.near) return false;
  if (on === 'water') return ctx.mode === 'swim' || ctx.mode === 'dive' || ctx.mode === 'helm' || ctx.mode === 'crew';
  if (on === 'swim') return ctx.mode === 'swim' || ctx.mode === 'dive';
  if (on === 'row') return !!ctx.rowing;
  return true;
}
/**
 * Does `ev` (or the world as ctx sees it now, when ev is null) finish step S? rec carries the step's counters.
 * ev: { type: 'catch' | 'release' | 'photo' | 'spot', sp?, method?, key?, stars?, bird?, who? (the very bird), x?, z?, t? }
 * ctx: { pos, mode, rowing, night, bag: [speciesId...], t }
 */
export function stepDone(S, ctx, ev, rec, Q = null) {
  if (!S) return false;
  if (S.night && !ctx.night) return false;
  if (Q) { const p = partDone(Q, S, ctx, ev, rec); if (p !== undefined) return p; }   // the kinds of quest-parts.js
  switch (S.k) {
    case 'at': return !ev && atIsland(S.island, S.on || 'any', ctx);
    case 'choose': return !!rec.c;
    case 'have': return !ev && Array.isArray(ctx.bag) && ctx.bag.includes(S.sp);
    case 'catch': if (!ev || ev.type !== 'catch' || ev.sp !== S.sp || (S.method && ev.method !== S.method)) return false; rec.n = (rec.n || 0) + 1; return rec.n >= (S.n || 1);
    case 'release': return !!ev && ev.type === 'release' && ev.sp === S.sp && (!S.method || (ev.method === S.method && !(ev.caught < rec.ct)));   // (method: caught that way, and since you chose)
    case 'photo': return !!ev && ev.type === 'photo' && ev.key === S.key && (ev.stars || 0) >= (S.stars || QUEST_TUNE.photoStars);
    case 'spot': {
      if (!ev || ev.type !== 'spot' || ev.bird !== S.bird) return false;
      const L = SEEN.get(rec) || { t: null, birds: new Map() }; SEEN.set(rec, L);
      const b = ev.who ? L.birds.get(ev.who) : null, away = b ? ev.t - b.t : 0; if (b) b.t = ev.t;
      if (b && (away < QUEST_TUNE.spotAway || Math.hypot(ev.x - b.x, ev.z - b.z) < QUEST_TUNE.spotMove)) return false;
      if (L.t != null && ev.t - L.t < QUEST_TUNE.spotGap) return false;
      L.t = ev.t; if (ev.who) L.birds.set(ev.who, { t: ev.t, x: ev.x, z: ev.z }); rec.n = (rec.n || 0) + 1; return rec.n >= (S.n || 1);
    }
    case 'haul': {
      if (S.apart == null) { const I = S.island && ISL[S.island]; return !!ev && ev.type === 'catch' && ev.method === 'trap' && (!S.sp || ev.sp === S.sp) && (!I || Math.hypot(ev.x - I.x, ev.z - I.z) < I.r + QUEST_TUNE.potNear); }
      if (!ev || ev.type !== 'pot') return false;   // the second lift counts whatever is in the pot, or nothing
      if (!rec.at) return false;
      const d = Math.hypot(ev.x - rec.at.x, ev.z - rec.at.z);
      return S.apart ? d >= QUEST_TUNE.apart : d < QUEST_TUNE.apart;
    }
    default: return false;
  }
}
/** The birds counted for a step, by its record: of this session only (the clock and the birds are; a saved clock once refused every sighting after a load). */
const SEEN = new WeakMap();
/** Move a quest on as far as ctx and ev allow. Returns 'step' (a step was done), 'ready' (back to the giver), or null. */
export function advance(Q, rec, ctx, ev = null) {
  let moved = null;
  for (let guard = 0; guard < 8; guard++) {
    const S = stepOf(Q, rec);
    if (!S) { if (rec.s >= Q.steps.length && atIsland(Q.end || Q.island, 'any', ctx)) return 'ready'; return moved; }
    if (!stepDone(S, ctx, guard === 0 ? ev : null, rec, Q)) return moved;
    if (ctx.done) ctx.done(Q, rec, S);   // what the step takes, gives and says (quest-parts.js effects)
    if (S.k === 'haul' && ev) rec.at = { x: ev.x, z: ev.z };   // where the first haul came up
    rec.s++; rec.n = 0; delete rec.lt; SEEN.delete(rec); delete rec.w; delete rec.vd; delete rec.pl; if (ctx.day) rec.sd = ctx.day; moved = 'step'; ev = null;
  }
  return moved;
}

// ---------------------------------------------------------------------------------------------------------------------
// The live quests
// ---------------------------------------------------------------------------------------------------------------------
/** list: the quests of this game (tests pass others); scene: where the small things a quest leaves are drawn (none without it). */
export function createQuests({ state, player = null, journal = null, get = () => null, scene = null, list = QUESTS }) {
  const BY_ID = Object.fromEntries(list.map((q) => [q.id, q])), more = new Set(MORE.map((q) => q.id));
  const D = () => {
    let q = state.g.quests; if (!q || typeof q !== 'object' || Array.isArray(q)) q = state.g.quests = {};
    if (!q.a || typeof q.a !== 'object') q.a = {}; if (!q.d || typeof q.d !== 'object') q.d = {}; if (!Array.isArray(q.keep)) q.keep = [];
    for (const id of Object.keys(q.a)) if (!BY_ID[id] || !q.a[id] || typeof q.a[id] !== 'object' || !Number.isFinite(q.a[id].s)) delete q.a[id];
    return q;
  };
  const lines = [];   // the last few messages (tests)
  const say = (title, line, secs = 7) => {
    lines.push(title + ': ' + line); if (lines.length > 20) lines.shift();
    if (journal && journal.toast) journal.toast(`<b>${esc(title)}</b><br>${esc(line)}`, secs); else if (player && player.say) player.say(`${title}. ${line}`);
  };
  let clock = 0;
  const parts = createParts({ state, player, get, scene, say: (a, b, c) => say(a, b, c), press: (id) => tick({ type: 'use', id }) });
  let hinted = '', hintT = -99;
  const ctx = { pos: { x: 0, z: 0 }, mode: 'walk', rowing: false, night: false, bag: [], t: 0, day: 1, hour: 12, dt: 0, speed: 0, under: false, look: null, inc: null, whale: false, crabShot: null, fishShot: null,
    has: (n) => !parts.missing(n), missing: parts.missing, fits: parts.fits, choiceOf: (id) => (D().d[id] || {}).c, done: (Q, rec, S) => {
      parts.effects(Q, rec, S); const p = S.k === 'route' || S.k === 'shot' ? null : S.at; if (S.island && S.island !== Q.island) return;
      const P = p || (S.k === 'route' && (Array.isArray(S.pts) ? S.pts[S.pts.length - 1] : null)); if (P) rec.mp = [P[0], P[1]]; },   // (a mark is drawn where the last of the work was done)
    hint: (t) => { if (!t.trim() || (t === hinted && clock - hintT < 25)) return; hinted = t; hintT = clock; if (player && player.say) player.say(t); lines.push(t); } };
  function readCtx() {
    const tw = get() || {}, p = player ? player.position : null;
    if (p) { ctx.pos.x = p.x; ctx.pos.z = p.z; }
    if (player && player.mode === 'helm' && tw.boat) { ctx.pos.x = tw.boat.position.x; ctx.pos.z = tw.boat.position.z; }
    ctx.mode = player ? player.mode : 'walk'; ctx.rowing = !!(tw.rowing && tw.rowing.out);
    ctx.night = state.isNight ? state.isNight() : false; ctx.t = clock;
    ctx.bag = [...(state.g.bag || []), ...(state.g.hold || [])].map((f) => f.speciesId);
    ctx.day = state.g.day || 1; ctx.hour = state.hour ? state.hour() : 12; ctx.speed = tw.boat ? Math.abs(tw.boat.speed || 0) : 0; ctx.under = !!player && (player.depth || 0) > 1;
    const e = tw.camera && tw.camera.matrixWorld && tw.camera.matrixWorld.elements; ctx.look = e ? { x: -e[8], z: -e[10] } : null;
    const R = parts.rescuesOf(), W = tw.encounters && tw.encounters.get ? tw.encounters.get('whale') : null; ctx.inc = R ? R.incident : null; ctx.whale = !!(W && W.witnessed); ctx.crabShot = tw.seasons && tw.seasons.crabsSeen ? () => tw.seasons.crabsSeen(tw.camera) : null; ctx.fishShot = tw.mangroves && tw.mangroves.fishSeen ? () => tw.mangroves.fishSeen(tw.camera) : null;
    return ctx;
  }
  const offers = () => {
    const d = D(); readCtx();
    return list.filter((Q) => !d.a[Q.id] && !d.d[Q.id] && atIsland(Q.island, 'any', ctx) && open(Q, d));
  };
  const env = { season: '', guest: false, has: (id) => !!BY_ID[id] };
  let seasonDay = -1;
  /** May Q be offered at all now (quest-parts.js canOffer: the hours played, the quest before it, the season, a building)? */
  function open(Q, d = D()) {
    if (!more.has(Q.id)) return true;
    env.guest = parts.isGuest(); const s = (get() || {}).seasons; if (s && s.now && seasonDay !== (state.g.day || 1)) { seasonDay = state.g.day || 1; env.season = s.now().season; }
    return canOffer(Q.id, state.g, d.d, env);
  }
  /** The one offer a place makes: the first ten in their order, then those of quests-more.js in theirs, and of these a new one only on a day
   *  after the last quest there was done. Offers never come several at once. */
  function shownAt(island) {
    const d = D(), free = list.filter((Q) => Q.island === island && !d.a[Q.id] && !d.d[Q.id] && open(Q, d)); if (!free.length) return null;
    const first = free.find((Q) => !more.has(Q.id)); if (first) return first;
    if (list.some((Q) => Q.island === island && (d.a[Q.id] || (d.d[Q.id] && d.d[Q.id].day >= (state.g.day || 1))))) return null;
    return free.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))[0];
  }
  const shown = () => { readCtx(); const I = ISLANDS.find((q) => atIsland(q.id, 'any', ctx)); const Q = I && shownAt(I.id); return Q ? [Q] : []; };
  function take(id) {
    const Q = BY_ID[id], d = D(); if (!Q) return { ok: false, reason: 'There is no such quest.' };
    if (d.a[id] || d.d[id]) return { ok: false, reason: 'You have taken that one already.' };
    if (Object.keys(d.a).length >= QUEST_TUNE.maxActive) return { ok: false, reason: `You can carry ${QUEST_TUNE.maxActive} quests at once. Finish one first.` };
    if (!open(Q, d)) return { ok: false, reason: 'There is no such quest.' };
    readCtx(); if (!atIsland(Q.island, 'any', ctx)) return { ok: false, reason: `${Q.giver} is at ${ISL[Q.island].name}. Go there to take it on.` };
    d.a[id] = { s: 0, c: null, n: 0, day: state.g.day || 1 };
    say(Q.title, `${Q.giver}: “${Q.start}”`); save(); tick(null); return { ok: true };
  }
  /** One of the first ten, at the very step its choice changes: the way not chosen, which may still be taken instead (null: none). */
  const other = (Q, rec) => { const S = Q.steps[rec.s], P = Q.steps[rec.s - 1]; return !more.has(Q.id) && rec.c && S && S.k === 'branch' && P && P.k === 'choose' ? (rec.c === 'a' ? 'b' : 'a') : null; };
  const stamp = () => (state.g.day || 1) + (state.g.time || 0) / 1200;   // the day and the part of it
  function choose(id, c) {
    const Q = BY_ID[id], rec = D().a[id]; if (!Q || !rec || (c !== 'a' && c !== 'b')) return false;
    const S = Q.steps[rec.s]; if (other(Q, rec) === c) { rec.n = 0; SEEN.delete(rec); } else if (!S || S.k !== 'choose' || rec.c) return false;
    rec.c = c; rec.ct = stamp(); save(); tick(null); return true;
  }
  /** The keepsakes that are marks and listening stops, on the chart where the work was done, by the keepsake's own name. (A quest finished
   *  before this was added kept no place: it stays on the Quests page only.) */
  function marks() {
    const W = (get() || {}).world; if (!W) return; if (!Array.isArray(W.mapPlaces)) W.mapPlaces = []; const L = W.mapPlaces; for (let i = L.length - 1; i >= 0; i--) if (L[i].quest) L.splice(i, 1);
    for (const [id, q] of Object.entries(D().d)) { const Q = BY_ID[id], I = Q && ISL[Q.island], m = q && q.mp; if (!I || !Array.isArray(m) || !m.every(Number.isFinite)) continue; const n = (Q.keep[q.c] || Q.keep.a).replace(/^An? /, ''); L.push({ id: 'quest-' + id, kind: 'landmark', name: n.charAt(0).toUpperCase() + n.slice(1), x: I.x + m[0], z: I.z + m[1], quest: true }); }
    for (const [id, rec] of Object.entries(D().a)) { const Q = BY_ID[id], p = more.has(id) ? parts.markOf(Q, rec, stepOf(Q, rec), ctx.choiceOf) : null; if (p) L.push({ id: 'quest-now-' + id, kind: 'landmark', name: Q.title, x: p.x, z: p.z, always: true, quest: true }); }   // where the step you are on is
  }
  let marked = false;
  function finish(Q, rec) {
    const d = D(), keep = Q.keep[rec.c] || Q.keep.a;
    delete d.a[Q.id]; d.d[Q.id] = { c: rec.c, day: state.g.day || 1 };
    if (keep) d.keep.push(keep);
    if (keep && /(mark|stop)$/.test(keep) && rec.mp) d.d[Q.id].mp = rec.mp; marks();
    parts.dropE(Q.id); if (Q.gift) parts.give(Q.gift[rec.c]);
    if (state.addMoney) state.addMoney(Q.coins);
    say(`${Q.title}: done`, `${Q.giver}: “${Q.close[rec.c] || Q.close.a}” ${Q.coins} coins${keep ? ' and ' + keep.charAt(0).toLowerCase() + keep.slice(1) : ''}.`, 9);
    if (state.emit) state.emit('quest', Q.id, rec.c);
  }
  /** Run every active quest against the world now (ev null) or one event. */
  function tick(ev) {
    const d = D(); readCtx(); let changed = false;
    for (const id of Object.keys(d.a)) {
      const Q = BY_ID[id], rec = d.a[id], n0 = rec.n || 0, r = advance(Q, rec, ctx, ev), I = ISL[Q.island];
      if (r && ev && I && Math.hypot(ctx.pos.x - I.x, ctx.pos.z - I.z) < 2500) { if (!more.has(id)) rec.mp = [Math.round(ctx.pos.x - I.x), Math.round(ctx.pos.z - I.z)]; }   // where the work was done, from the island's middle: a mark is drawn there
      if (r === 'step') { changed = true; const S = stepOf(Q, rec); say(Q.title, S ? S.text : `Go back to ${Q.giver} at ${ISL[Q.end || Q.island].name}.`, 5); if (!S && atIsland(Q.end || Q.island, 'any', ctx)) { finish(Q, rec); } }
      else if (r === 'ready') { finish(Q, rec); changed = true; }
      else if (!r && (rec.n || 0) !== n0 && more.has(id)) { changed = true; const S = stepOf(Q, rec); if (S && S.k === 'whale') say(Q.title, SAY.visit, 5); else if (S && (S.secs || S.n)) say(Q.title, SAY.stop(rec.n, S.n || S.pts.length), 3); }   // part of a step: kept
      sync(id);
    }
    if (changed) { marks(); save(); }
  }
  /** The E that a step of quest id asks for (none when it is done). */
  function sync(id) { const Q = BY_ID[id], rec = D().a[id]; if (!more.has(id)) return; if (rec) parts.setE(Q, rec, stepOf(Q, rec), () => ctx); else parts.dropE(id); }
  /** What the steps under way need of the sea: a boat in trouble, whales, crabs, and the small things that stand (four times a second). */
  let props = [];
  function world() {
    const d = D(), act = Object.keys(d.a).filter((id) => more.has(id)).map((id) => { const Q = BY_ID[id], rec = d.a[id]; return [Q, rec, rec.s < Q.steps.length && Q.steps[rec.s].k === 'choose' ? Q.steps[rec.s] : stepOf(Q, rec)]; });
    parts.boats(act, ctx.pos); parts.whales(act, ctx, 0.25); const crabs = act.find(([Q]) => Q.crabs); if (!crabs) state.questCrabs = null; else if (!state.questCrabs) state.questCrabs = parts.crabLines(crabs[0]);
    props = act.flatMap(([Q, rec]) => parts.propsOf(Q, rec)); for (const id of Object.keys(d.d)) if (more.has(id) && BY_ID[id]) props.push(...parts.propsOf(BY_ID[id], null, d.d[id]));
    const at = act.map(([Q, rec, S]) => { const p = parts.markOf(Q, rec, S, ctx.choiceOf); return p ? Q.id + Math.round(p.x / 20) + ',' + Math.round(p.z / 20) : ''; }).join(); if (at !== markKey) { markKey = at; marks(); }   // (a boat under tow moves her mark)
  }
  let markKey = '';
  function save() { if (state.emit) state.emit('change'); if (state.save) state.save(); if (journal && journal.recheck) journal.recheck(); }
  // events from the rest of the game
  if (state.on) {
    state.on('catch', (item, where, at) => { if (item) tick({ type: 'catch', sp: item.speciesId, method: item.method, x: at ? at.x : ctx.pos.x, z: at ? at.z : ctx.pos.z, t: clock }); });   // (at: where a pot stood, not the boat over it)
    const rel = (item) => { if (item) tick({ type: 'release', sp: item.speciesId, method: item.method, caught: item.caughtDay == null ? undefined : item.caughtDay + (item.caughtTime || 0) / 1200, t: clock }); };
    state.on('cargo-sold', () => { const d = D(); for (const id of Object.keys(d.a)) { const why = more.has(id) && parts.lost(BY_ID[id], d.a[id]); if (why) say(BY_ID[id].title, why, 7); } });   // the quest's own load went with it
    state.on('released', rel);
    state.on('bag-release', rel);   // let go again from the bag (inventory-ui.js)
    state.on('welled', (c) => { if (c) tick({ type: 'catch', sp: c.speciesId, method: c.method, x: ctx.pos.x, z: ctx.pos.z, t: clock }); });   // small fish from the net that went live into the bait well (fishing.js)
    /** fishing.js asks: is this fish to go straight back? Only while a quest stands at the step where you chose to let it go. A small fish
     *  comes straight to hand (the Y key is for one lying beside the boat), so without this it went into the bag and the step never ended. */
    const freed = { sp: '', t: -1 };   // (the first of a netful ends the step: the rest of the same haul go back with it)
    state.letGo = (sp) => { if (freed.sp === sp && freed.t === clock) return true; const d = D(); for (const id of Object.keys(d.a)) { const S = stepOf(BY_ID[id], d.a[id]); if (S && S.k === 'release' && S.sp === sp && (!S.night || (state.isNight && state.isNight()))) { freed.sp = sp; freed.t = clock; return true; } } return false; };
    /** cooking.js asks: which fish does a quest want cooked at such a place now ('' for none)? A dish takes the best fish it finds, so with another
     *  fish aboard the one you were sent to cook could stay in the bag for ever. */
    state.questCook = (where) => { const d = D(); for (const id of Object.keys(d.a)) { const S = stepOf(BY_ID[id], d.a[id]); if (S && S.k === 'cook' && S.where.includes(where) && !parts.missing(S.take)) return S.sp; } return ''; };
    state.on('cooked-from', (dish, used) => { const R = dish && RECIPE_BY[dish.r]; if (R) tick({ type: 'cook', used: (used || []).map((f) => f.speciesId), where: R.where }); });
    state.on('pot-hauled', (pot) => { if (pot) tick({ type: 'pot', x: pot.x, z: pot.z }); });
    state.on('rescue', (r) => { if (r) tick({ type: 'rescue', ref: r.ref }); });
    state.on('photo', (p) => { if (p && p.key) tick({ type: 'photo', key: p.key, stars: p.stars, t: clock }); });
  }
  // back after a break: the one thing you were last on, once, in the words it was given (the place, the day and the jobs are on the screen already)
  let back = -1;
  if (state.on) state.on('load', () => { marked = false; seasonDay = -1; parts.clear(); const at = +state.g.savedAt; back = at > 0 && Date.now() - at > QUEST_TUNE.awayMin * 60000 ? QUEST_TUNE.backS : -1; });
  function remind() {
    const d = D(), ids = Object.keys(d.a); if (!ids.length) return; readCtx();
    // the one with a step you can do where you are, else the last you took on
    const here = ids.filter((id) => atIsland(BY_ID[id].island, 'any', ctx)), id = (here.length ? here : ids).pop(), Q = BY_ID[id], S = stepOf(Q, d.a[id]) || Q.steps[d.a[id].s];
    say(Q.title, S && S.text ? S.text : `Go back to ${Q.giver} at ${ISL[Q.end || Q.island].name}.`, 7);
  }
  // the journal page and its buttons
  function pageHTML() {
    const d = D(); readCtx();
    const act = Object.keys(d.a).map((id) => [BY_ID[id], d.a[id]]), here = shown(), done = Object.keys(d.d).map((id) => [BY_ID[id], d.d[id]]).filter(([Q]) => Q);
    let h = '<style>.twq{font-size:.97em;line-height:1.5}.twq h3{margin:.2em 0 .4em;color:#ffd27a;font-size:1.05em}.twq article{background:rgba(239,228,200,.1);border-radius:8px;padding:.6em .8em;margin:0 0 .7em}'
      + '.twq b{color:#ffe9b8}.twq i{color:#cfe3ef;display:block;margin:.2em 0}.twq ol{margin:.3em 0 .2em 1.2em;padding:0}.twq li{color:#a9cbe0}.twq li.done{color:#9fe0a8}.twq li.now{color:#fff}'
      + '.twq button{margin:.3em .5em 0 0;font:inherit;padding:.25em .7em;border-radius:6px;border:1px solid #ffd27a;background:#2a4a5e;color:#fff;cursor:pointer}.twq .q{color:#a9cbe0;font-size:.92em}</style><div class="twq">';
    h += `<p class="q">Ask around the islands: people offer work when you are there. You can carry ${QUEST_TUNE.maxActive} quests at once.</p>`;
    if (act.length) {
      h += '<h3>Under way</h3>';
      for (const [Q, rec] of act) {
        h += `<article><b>${esc(Q.title)}</b> · ${esc(Q.giver)}, ${esc(ISL[Q.island].name)}<i>“${esc(Q.start)}”</i><ol>`;
        Q.steps.forEach((S, i) => { const T = S.k === 'branch' ? (rec.c ? S[rec.c] : null) : S; if (T && T.k === 'skip') return; const txt = T ? T.text : 'Depends on your choice.'; h += `<li class="${i < rec.s ? 'done' : i === rec.s ? 'now' : ''}">${esc(txt)}</li>`; });
        h += `<li class="${rec.s >= Q.steps.length ? 'now' : ''}">Go back to ${esc(Q.giver)} at ${esc(ISL[Q.end || Q.island].name)}.</li></ol>`;
        const why = more.has(Q.id) ? parts.lost(Q, rec) : ''; if (why) h += `<p class="q">${esc(why)}</p>`;
        const S = Q.steps[rec.s];
        if (S && S.k === 'choose' && !rec.c) h += `<button type="button" data-q="${Q.id}" data-act="a">${esc(Q.choice.a)}</button><button type="button" data-q="${Q.id}" data-act="b">${esc(Q.choice.b)}</button>`;
        const o = other(Q, rec); if (o) h += `<button type="button" data-q="${Q.id}" data-act="${o}">${esc(Q.choice[o])}</button>`;
        if (Q.night) h += '<p class="q">After dark only.</p>';
        h += '</article>';
      }
    }
    if (here.length) {
      h += '<h3>Offered here</h3>';
      for (const Q of here) h += `<article><b>${esc(Q.title)}</b> · ${esc(Q.giver)}<i>“${esc(Q.start)}”</i><span class="q">${Q.coins} coins and a keepsake.${Q.night ? ' After dark.' : ''}</span><br><button type="button" data-q="${Q.id}" data-act="take">Take it on</button></article>`;
    }
    const elsewhere = new Map(); for (const I of ISLANDS) { const Q = shownAt(I.id); if (Q && !here.includes(Q)) elsewhere.set(I.id, 1); }
    if (elsewhere.size) h += `<p class="q">Work waiting elsewhere: ${[...elsewhere].map(([id, n]) => `${esc(ISL[id].name)} (${n})`).join(', ')}.</p>`;
    if (done.length) {
      h += '<h3>Done</h3>';
      for (const [Q, r] of done) h += `<article><b>${esc(Q.title)}</b> · ${esc(Q.giver)}, day ${r.day}<i>“${esc(Q.close[r.c] || Q.close.a)}”</i><span class="q">${esc(Q.learn)}</span></article>`;
    }
    if (d.keep.length) h += `<h3>Keepsakes</h3><p class="q">${d.keep.map(esc).join(' · ')}</p>`;
    return h + '</div>';
  }
  const journalPage = { id: 'quests', label: 'Quests', count: () => { const d = D(); return [Object.keys(d.d).filter((id) => BY_ID[id]).length, list.length]; }, html: pageHTML };
  let note = '';
  if (journal && journal.root) journal.root.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-q][data-act]') : null; if (!b) return;
    const id = b.dataset.q, a = b.dataset.act;
    if (a === 'take') { const r = take(id); note = r.ok ? '' : r.reason; if (!r.ok) say('Not now', r.reason, 5); } else choose(id, a);
    if (journal.isOpen && journal.page === 'quests') journal.page = 'quests';
  });

  let pollT = 0, offerT = 0; const offered = new Set();
  return {
    QUESTS: list, WAITING, journalPage, lines, parts,
    hide() { if (parts.props) parts.props.group.visible = false; }, show() { if (parts.props) parts.props.group.visible = true; },   // away from the home islands (regiongate.js)
    /** The one offer made where you are ([id] or []), and at a given island. */
    shown: () => shown().map((Q) => Q.id), shownAt: (island) => { const Q = shownAt(island); return Q ? Q.id : null; },
    data: () => D(), offers: () => offers().map((Q) => Q.id), take, choose,
    active: () => Object.entries(D().a).map(([id, r]) => ({ id, step: r.s, choice: r.c })),
    done: () => Object.entries(D().d).map(([id, r]) => ({ id, choice: r.c, day: r.day })),
    /** Tests and other modules: feed an event as if it had happened ({ type, sp, method, key, stars, bird, x, z }). */
    event(ev) { tick({ t: clock, x: ctx.pos.x, z: ctx.pos.z, ...ev }); },
    update(dt) {
      clock += dt; if (props.length || parts.props) { parts.drawProps(props, dt); }
      if ((pollT -= dt) > 0) return;
      pollT = 0.25; if (back >= 0 && player && !state.paused && (back -= 0.25) < 0) { back = -1; remind(); }
      if (!marked && (get() || {}).world) { marked = true; marks(); }
      const tw = get() || {}, B = tw.birding;
      if (B && B.active && B.target && B.target.identified) tick({ type: 'spot', bird: B.target.id, who: B.target.who, x: B.target.x, z: B.target.z, t: clock });
      ctx.dt = 0.25; tick(null); ctx.dt = 0; world();
      // a quiet word when you arrive somewhere with work on offer (once per quest per session)
      if ((offerT -= 0.25) <= 0) {
        offerT = 3;
        const o = shown().filter((Q) => !offered.has(Q.id));
        if (o.length && player && (player.mode === 'walk' || player.mode === 'helm')) { for (const Q of o) offered.add(Q.id); say('Work on offer', `${o.map((Q) => Q.giver).filter((v, i, a) => a.indexOf(v) === i).join(' and ')} ${o.length === 1 ? 'has a job' : 'have jobs'} for you here. See Quests in your journal (J).`, 6); }
      }
    },
  };
}
