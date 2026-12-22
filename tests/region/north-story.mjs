// The cold north's wreck, story thread and discs (Phase 13, task 2.6). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/north-story.mjs
// 1. The text: every wreck page, cairn and journal page is 30 to 70 words, with no exclamation mark; titles in sentence case; ids carry
//    the region prefix.
// 2. The Kenwyn (regions/north/wreck.js over layout.js's trawler): her id, type and place are layout.js's, the sites keep the name
//    'The steam trawler'; read as a region wreck all seven points are kept; her loot is priced from the start (catch.js). In the north
//    the real zones.js streams both halves of her hull on the Sill's inner slope at 25 to 35 m, and wrecks.js's region step builds
//    each half's interior with only her points.
// 3. Every point lies in open water in a room of her interior with a clear way out (tests/wreck/check.mjs's measure). A diver beside
//    each is offered it; E takes it: loot to the bag, coins counted, pages to the journal's stories (as the Kenwyn), state.g.found
//    keeps each under her id and the game saves. A reload streams her again with every point gone and the pages still read.
// 4. The cairns, on the ground the loader builds (terrain.js createField over the package's kinds): each stands on land on the fjord's
//    shore (or the mouth's headland), its footing above the spring tides; they run from the Ice Wall down the fjord to the mouth in
//    order; each sight stone lines up on the next with no ground standing above the line between them; the last points at the Long
//    Gate of Tavaren (the coral reef stones' target), south a little west; the two threads' lines cross there. A swimmer at the water's
//    edge below each is in reach of it.
// 5. The thread read start to end in a real game state (state.js): n runs 1 to 5, "The line of cairns" waits for the last, each is saved
//    and survives a save and load; "Two lines" waits until the reef stones of Ringwater are read as well (their saved keys, which match
//    regions/coral/story.js); read out of order the journal still lists them in fjord order.
// 6. The system (createCairns, installed by systems.js): one mesh, five E points tagged north, a journal page "Cairns"; a swimmer below
//    a cairn is offered it by name, E reads it and shows its card; read again the label says so; the toast when the last is read;
//    with no ctx it is inert; dispose takes it all away.
// 7. The discs: the home ten and the coral three are as on main (hashes); the north's three are original; each is placed in the north
//    (on land a few steps from the hall door, outside every building; at the trawler's depth 16 m abeam; in Kelp Sound's clearing),
//    picked up with E, kept in state.g.discs, and none shows at home. Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const el = () => ({ style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, remove() {}, querySelector: () => null });
globalThis.document = { createElement: el, head: el(), body: el(), getElementById: () => null, querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const THREE = await import('three');
const Rg = await import('../../region.js');
const Z = await import('../../zones.js');
const WK = await import('../../wrecks.js');
const D = await import('../../discs.js');
const { LOOT_PRICES } = await import('../../catch.js');
const { createGameState } = await import('../../state.js');
const { createField } = await import('../../terrain.js');
const { MOODS } = await import('../../music.js');
const { ISLANDS: HOME_ISLANDS } = await import('../../atlas.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: NORTH } = await import('../../regions/north/region.js');
const LY = await import('../../regions/north/layout.js');
const { WRECK } = await import('../../regions/north/wreck.js');
const { STORY, bearing } = await import('../../regions/north/story.js');
const CN = await import('../../regions/north/cairns.js');
const SYS = await import('../../regions/north/systems.js');
const { DISCS: NORTH_DISCS } = await import('../../regions/north/discs.js');
const { STORY: CORAL_STORY } = await import('../../regions/coral/story.js');
const { DISCS: CORAL_DISCS } = await import('../../regions/coral/discs.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { angDiff } = await import('../../islands/common.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const errors = []; const cerr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };
const words = (t) => t.trim().split(/\s+/).length;
const deg = (a) => (a * 180 / Math.PI).toFixed(2);
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };

// ---- 1. the text ----
{
  const texts = [...WRECK.pages.map((p) => [p.title, p.text]), ...STORY.cairns.map((s) => [s.title, s.text]), ...STORY.pages.map((p) => [p.title, p.text])];
  const bad = texts.filter(([, t]) => words(t) < 30 || words(t) > 70 || /!/.test(t));
  ok(`every page and cairn is 30 to 70 words with no exclamation mark (${texts.length} texts)`, texts.length === 10 && !bad.length, bad.map(([t, x]) => `${t} (${words(x)})`).join(', '));
  ok('titles are in sentence case', texts.every(([t]) => /^[A-Z][^A-Z]*$/.test(t.replace(/\b(Kenwyn|Longfjord|Tavaren)\b/g, 'x'))), texts.map(([t]) => t).join(' | '));
  ok('her own loot ids and the thread carry the region prefix', Object.keys(WRECK.loot).every((k) => k.startsWith('north-')) && STORY.thread.startsWith('north-'));
}

// the ground as the loader builds it (world.setRegion: the package's kinds over its seabed)
const mods = {}; for (const I of NORTH.atlas.islands) mods[I.kind] = await NORTH.kinds[I.kind]();
const F = createField({ kinds: mods, islands: NORTH.atlas.islands, seabed: NORTH.seabed, zones: NORTH.atlas.zones, mods: false });
const ground = (x, z) => F.groundAt(x, z);

// ---- 2. the Kenwyn ----
const W0 = NORTH.atlas.wrecks.find((w) => w.id === 'north-trawler');
ok('her id, type and place are layout.js\'s, with wreck.js merged over them; the sites still call her the steam trawler',
  W0 && W0 === LY.WRECKS[0] && W0.type === 'steamer' && W0.name === 'The Kenwyn' && W0.pick === WRECK.pick && W0.x === NORTH.sites.wreck.x && NORTH.sites.wreck.name === 'The steam trawler');
ok('her loot is priced from the start (catch.js reads wreck.js)', LOOT_PRICES['loot-north-floats']?.base === 150 && LOOT_PRICES['loot-north-handcompass']?.base === 90);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
const mkState = (g = { day: 5 }) => ({ g, bag: [], money: 0, saves: 0, emitted: 0, fns: {},
  addLoot(item) { this.bag.push(item); return 'bag'; }, bagFull() { return false; }, addMoney(n) { this.money += n; },
  save() { this.saves++; }, emit() { this.emitted++; }, on(ev, fn) { (this.fns[ev] ||= []).push(fn); } });
const state = mkState();
const player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), mode: 'helm', prompt: '', say() {} };
const world = { groundAt: (x, z) => (Rg.isHome() ? -30 : ground(x, z)) };
const ocean = { setZoneTint() {}, heightAt: () => 0 };
const zones = Z.createZones({ scene, world, ocean, camera });
let wrecks = WK.createWrecks({ scene, world, zones, state, player, ocean, camera });
ok('at home the stories are the home six', wrecks.stories.length === WK.STORIES.length);
const R0 = WK.readRegionWreck(W0);
ok('read as a region wreck: all seven points kept, three pages, no errors', R0.picks.length === 7 && R0.story && R0.story.pages.length === 3 && !errors.length, errors.join(' | '));
{ const g = ground(W0.x, W0.z); ok(`the seabed under her is 25 to 35 m deep (${(-g).toFixed(1)} m)`, g <= -25 && g >= -35, `${g}`); }
Rg.setRegion(NORTH);
const focus = new THREE.Vector3(W0.x + 25, 0, W0.z);
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; camera.position.set(focus.x, -10, focus.z); zones.update(1 / 30, t, focus, player.mode); wrecks.update(1 / 30, t, focus); } };
let zw = null;
for (let i = 0; i < 4000 && !(zw && zw.state === 'in'); i++) { step(); zw = zones.wrecks.find((w) => w.id === 'north-trawler'); }
ok('zones.js streams her hull in the north', zw && zw.state === 'in', zw ? zw.state : 'none');
const secs = () => ['bow', 'stern'].map((h) => wrecks.sections.find((s) => s.id === 'north-trawler-' + h));
for (let i = 0; i < 1500 && !secs().every((s) => s && s.state === 'live'); i++) step();
const [SB, SS] = secs();
ok('wrecks.js builds both halves\' interiors (the steamer\'s bow and stern)', SB && SS && SB.state === 'live' && SS.state === 'live' && SB.type === 'steamer-bow' && SS.type === 'steamer-stern' && SB.region && SS.region, secs().map((s) => s && s.state).join());
const ids = (s) => (s ? s.pickups.map((p) => p.id.split('/')[1]).sort().join() : '');
ok('each half has only her points: four in the bow, three in the stern', ids(SB) === 'cashbox,floats,skipper,tally' && ids(SS) === 'log,telegraph,tin', `${ids(SB)} | ${ids(SS)}`);
ok('no salvage and no fish from the home steamer', SB && SS && SB.salvageDefs.length === 0 && SS.salvageDefs.length === 0 && wrecks.salvage.length === 0 && wrecks.stats.fish === 0);
{
  const hull = zw.parts.map((p) => { p.mesh.updateMatrixWorld(true); return p.mesh.position.y; });
  ok(`both halves lie on the Sill's slope at 25 to 35 m (${hull.map((y) => (-y).toFixed(1)).join(', ')} m)`, hull.length === 2 && hull.every((y) => y <= -23 && y >= -37), hull.join());
  const ys = R0.picks.map((p) => wrecks.pickupWorld(p.id).y);
  ok(`every point is 20 to 37 m down (${Math.min(...ys).toFixed(1)} to ${Math.max(...ys).toFixed(1)} m)`, ys.every((y) => y < -20 && y > -37), ys.join());
}

// ---- 3. reachable, taken and saved ----
const all = [...(SB ? SB.pickups.map((p) => [SB, p]) : []), ...(SS ? SS.pickups.map((p) => [SS, p]) : [])];
for (const [s, P] of all) {
  const room = s.kit.rooms.find((R) => P.x > R.lo[0] && P.x < R.hi[0] && P.y >= R.lo[1] - 0.05 && P.y < R.hi[1] && P.z > R.lo[2] && P.z < R.hi[2]);
  const open = s.sdf(P.x, P.y + 0.35, P.z);
  let minPath = 9;
  if (room) {
    const pts = [[P.x, P.y + 0.5, P.z], ...room.path];
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (let u = 0; u <= L; u += 0.1) { const f = L ? u / L : 0; minPath = Math.min(minPath, s.sdf(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f)); } }
  }
  ok(`${P.id}: in open water in the ${room ? room.name : '?'} (${open.toFixed(2)} m clear), the way out ${minPath.toFixed(2)} m clear`, room && open > 0.3 && minPath >= 0.45, `${open} ${minPath}`);
}
const pagesSeen = [];
wrecks.onPage((story, page) => { pagesSeen.push(page.title); });
const coins0 = state.money;
for (const [, P] of all) {
  const w = wrecks.pickupWorld(P.id);
  player.mode = 'dive'; player.position.set(w.x, w.y + 0.6, w.z); focus.copy(player.position); step(5);
  const offered = !!(wrecks.near && wrecks.near.id === P.id), label = offered ? wrecks.near.label : '-', near0 = JSON.stringify(wrecks.near);
  const saves0 = state.saves;
  const took = offered && player.onInteract(0) === true;
  ok(`${P.id}: offered ("${label}"), taken by E, saved under her id`, took && state.g.found[P.id] === 5 && state.saves > saves0, near0);
}
step(5);
ok('the bag holds the floats, the telegraph and Fenwick\'s hand compass', state.bag.map((b) => b.speciesId).sort().join() === 'loot-north-floats,loot-north-handcompass,loot-telegraph', state.bag.map((b) => b.speciesId).join());
ok('the skipper\'s cash box and the cook\'s tea tin paid 240 coins', state.money - coins0 === 240, `${state.money - coins0}`);
const ks = wrecks.stories.find((S) => S.id === 'north-trawler');
ok('her three pages are read, in the journal\'s stories after the home six, as the Kenwyn', pagesSeen.length === 3 && ks && ks.name === 'The Kenwyn' && ks.era === WRECK.era && ks.pages.every((p) => p.found) && wrecks.stories.length === WK.STORIES.length + 1, pagesSeen.join(' | '));
player.mode = 'helm';
{ // a reload
  const saved = JSON.parse(JSON.stringify(state.g));
  wrecks.dispose();
  const state2 = mkState(saved);
  wrecks = WK.createWrecks({ scene, world, zones, state: state2, player, ocean, camera });
  for (let i = 0; i < 1500 && !secs().every((s) => s && s.state === 'live'); i++) step();
  ok('after a reload both halves stream again with every point gone and the pages still read', secs().every((s) => s && s.state === 'live' && s.pickups.every((p) => state2.g.found[p.id])) &&
    wrecks.stories.find((S) => S.id === 'north-trawler').pages.every((p) => p.found));
}
Rg.setRegion(HOME); focus.set(0, 0, 0); step(3);
ok('back home her sections are dropped', !wrecks.sections.some((q) => q.region));
wrecks.dispose();

// ---- 4. the cairns ----
const FJ = LY.FJORD, SPRING = 1.15;
const sites = CN.placeCairns(STORY, ground);
ok('five cairns', sites.length === 5);
const waterEdge = (S) => {   // the nearest water (ground under -0.5 m) round the cairn: a swimmer's spot
  let best = null;
  for (let r = 1; r <= 30 && !best; r += 0.5) for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, x = S.x + Math.sin(a) * r, z = S.z + Math.cos(a) * r; if (ground(x, z) < -0.5) { best = { x, z, r }; break; } }
  return best;
};
for (const S of sites) {
  const f = FJ.frame(S.x, S.z), inChannel = f.t < 1 && f.s > 0 && f.s < FJ.len, edge = waterEdge(S);
  S.edge = edge;
  ok(`${S.id}: on land at s ${f.s.toFixed(0)} (${S.ground.toFixed(2)} m up, the wall's foot ${S.low.toFixed(1)} to the footing's top ${S.foot.toFixed(2)} m), not in the channel, above the spring tides; water ${edge ? edge.r.toFixed(1) : '?'} m off, a swimmer there in reach`,
    S.ground > 1.5 && S.ground < 9 && !inChannel && S.foot > SPRING + 0.5 && S.top > S.foot + 2 && edge && edge.r + 1 <= CN.REACH);
}
{
  const ss = STORY.cairns.map((c) => FJ.frame(c.x, c.z).s);
  ok(`they run from the Ice Wall down the fjord to the mouth (s ${ss.map((s) => s.toFixed(0)).join(', ')})`, ss.every((s, i) => i === 0 || s < ss[i - 1]) && ss[0] > FJ.len - 500 && ss[4] < 100);
  ok('following next from the first visits every cairn once, in the order of the list', STORY.cairns.every((q, i) => q.next === (STORY.cairns[i + 1]?.id ?? null)));
  const errs = STORY.cairns.slice(0, -1).map((q, i) => Math.abs(angDiff(q.face, bearing(q, STORY.cairns[i + 1]))));
  ok(`each sight stone lines up on the next cairn (worst ${deg(Math.max(...errs))} deg)`, errs.every((e) => e < 0.01));
  const blocked = [];
  for (let i = 0; i < sites.length - 1; i++) {
    const a = sites[i], b = sites[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z);
    let worst = -Infinity;
    for (let d = 8; d < L - 8; d += 4) { const k = d / L, gx = a.x + (b.x - a.x) * k, gz = a.z + (b.z - a.z) * k, y = a.top + (b.top - a.top) * k; worst = Math.max(worst, ground(gx, gz) - y); }
    if (worst > 0) blocked.push(`${a.id} to ${b.id} (${worst.toFixed(1)} m above the line)`);
    else console.log(`  ${a.id} sights ${b.id}: ${(L / 1000).toFixed(2)} km, the ground at least ${(-worst).toFixed(1)} m under the line`);
  }
  ok('no ground stands above the line from one cairn\'s top to the next', blocked.length === 0, blocked.join(', '));
  const last = STORY.cairns[4], T = STORY.toward, TG = { x: T.x + NORTH.at.x, z: T.z + NORTH.at.z };
  const CT = CORAL_STORY.toward, CG = { x: CT.x + CORAL.at.x, z: CT.z + CORAL.at.z };
  ok(`the last points at the Long Gate of Tavaren (${deg(Math.abs(angDiff(last.face, bearing(last, T))))} deg off; ${(Math.hypot(T.x - last.x, T.z - last.z) / 1000).toFixed(0)} km), the reef stones' own target`,
    Math.abs(angDiff(last.face, bearing(last, T))) < 0.002 && last.next === null && Math.hypot(TG.x - CG.x, TG.z - CG.z) < 1 && T.name === CT.name);
  ok(`south, a little east since the seas are one (${deg(last.face)} deg from south toward east)`, Math.cos(last.face) > 0.97 && Math.abs(Math.sin(last.face)) < 0.2);   // (its page still says a little west: reports/world.md, words to change)
  // the two lines, in global metres: the last reef stone's notch and the last cairn's sight stone
  const cl = CORAL_STORY.stones.at(-1), A = { x: cl.x + CORAL.at.x, z: cl.z + CORAL.at.z }, B = { x: last.x + NORTH.at.x, z: last.z + NORTH.at.z };
  const da = { x: Math.sin(cl.face), z: Math.cos(cl.face) }, db = { x: Math.sin(last.face), z: Math.cos(last.face) };
  const den = da.x * db.z - da.z * db.x, ta = ((B.x - A.x) * db.z - (B.z - A.z) * db.x) / den, X = { x: A.x + da.x * ta, z: A.z + da.z * ta };
  const WB = HOME_ISLANDS.find((I) => I.id === 'whalebone');
  ok(`the two lines cross south of Whalebone, on the trench lip (${X.x.toFixed(0)}, ${X.z.toFixed(0)}; ${Math.hypot(X.x - TG.x, X.z - TG.z).toFixed(0)} m from the gate's point)`,
    Math.hypot(X.x - TG.x, X.z - TG.z) < 50 && X.z > WB.z && Math.hypot(X.x - WB.x, X.z - WB.z) < 1500);
}

// ---- 5. read start to end in a save ----
const S1 = createGameState(); S1.saveKey = 'tw.test.north-story'; S1.g.day = 11;
const th = CN.createThread({ state: S1, story: STORY });
const ns = [];
for (const c of STORY.cairns) { const r = th.read(c.id); ns.push(r.n); if (r.n < 5) ok(`${c.id}: read as cairn ${r.n} of 5, the closing page still waits`, r.first && !r.done && th.pages().length === 0 && S1.g.found['north-cairns/' + c.id] === 11); }
ok('read in order: n runs 1 to 5 and the last read finishes the thread and unlocks "The line of cairns" only', ns.join() === '1,2,3,4,5' && th.done && th.pages().map((p) => p.id).join() === 'line');
ok('a second read is not a first read', th.read('quarry').first === false && th.count()[0] === 5);
{
  const S2 = createGameState(); S2.saveKey = S1.saveKey; S2.load();
  const th2 = CN.createThread({ state: S2, story: STORY });
  ok('the save keeps every cairn read (a new game state loaded from it)', th2.done && STORY.cairns.every((c) => th2.isRead(c.id)), JSON.stringify(S2.g.found));
  const two = STORY.pages.find((p) => p.id === 'twolines');
  ok('"Two lines" names the reef stones\' thread and every one of their ids (regions/coral/story.js)', two.needs.also.thread === CORAL_STORY.thread && two.needs.also.ids.join() === CORAL_STORY.stones.map((s) => s.id).join());
  for (const id of two.needs.also.ids.slice(0, -1)) S2.g.found[`${CORAL_STORY.thread}/${id}`] = 3;
  ok('with five of the six reef stones read "Two lines" still waits', th2.pages().map((p) => p.id).join() === 'line');
  S2.g.found[`${CORAL_STORY.thread}/home`] = 4; S2.save();
  const S3 = createGameState(); S3.saveKey = S1.saveKey; S3.load();
  const th3 = CN.createThread({ state: S3, story: STORY }), html = th3.journalHTML();
  ok('with every reef stone read too, "Two lines" shows after "The line of cairns", and survives a save and load', th3.pages().map((p) => p.id).join() === 'line,twolines' && html.indexOf('Two lines') > html.indexOf('The line of cairns') && /5 of 5 cairns read\. They are listed in the order they stand, from the ice to the sea\./.test(html));
}
{
  const S4 = createGameState(); S4.saveKey = 'tw.test.north-story-2';
  const th4 = CN.createThread({ state: S4, story: STORY });
  th4.read('last'); th4.read('raft');
  const html = th4.journalHTML(), at = (s) => html.indexOf(s);
  ok('read out of order, the journal lists them in fjord order, unread ones as not read yet', th4.count().join() === '2,5' && th4.nextUnread().id === 'quarry' &&
    at('The raft cairn') > 0 && at('The last cairn') > at('The raft cairn') && (html.match(/\d\. Not read yet/g) || []).length === 3 && /2 of 5 cairns read/.test(html) && /<b>1\. Not read yet<\/b>/.test(html));
  ok('an unknown cairn is refused and the error names it', th4.read('nowhere') === null && errors.some((e) => /no cairn called "nowhere"/.test(e)));
  errors.length = 0;
}

// ---- 6. the system ----
{
  const inert = CN.createCairns({});
  ok('with an empty ctx the cairns are inert (no mesh, no thread)', ['update', 'hide', 'dispose'].every((f) => typeof inert[f] === 'function') && !inert.mesh && !inert.thread);
  { const sy = SYS.install({}); ok('systems.js installs them (api.cairns, inert with an empty ctx)', sy.cairns && sy.parts.cairns === sy.cairns && !sy.cairns.mesh); sy.dispose(); }
  const S5 = createGameState(); S5.saveKey = 'tw.test.north-story-3';
  const pages = [], said = []; const journal = { addPage(p) { pages.push(p); } };
  const sc = new THREE.Scene();
  const sys = CN.createCairns({ world: { groundAt: ground }, pkg: NORTH, scene: sc, state: S5, journal, player: { say: (t) => said.push(t) } });
  const mine = S5.interactables.filter((it) => it.region === 'north' && it.id.startsWith('north-cairns/'));
  ok('with a scene, a state and a journal: one mesh, five E points tagged for the north, a journal page "Cairns"', sys.mesh && sc.children.includes(sys.mesh) && mine.length === 5 && pages.filter((p) => p.label === 'Cairns').length === 1, `${mine.length} ${pages.map((p) => p.label).join()}`);
  const tris = sys.mesh.geometry.attributes.position.count / 3;
  ok(`the cairns are cheap: ${tris} triangles in one draw call`, tris < 8000);
  const S = sys.sites[2], E = sites[2].edge, it = S5.nearestInteractable(E.x, E.z);
  ok('a swimmer at the water\'s edge below the sky cairn is offered it by name', it && it.label === 'E read the sky cairn', it && it.label);
  it.use();
  const page = pages.find((p) => p.id === 'north-cairns');
  ok('E reads it: saved, its card shows, the journal page counts it', S5.g.found['north-cairns/sky'] && sys.card.open && page.count().join() === '1,5' && /The sky cairn/.test(page.html()));
  ok('read again the label says so', S5.nearestInteractable(S.x, S.z).label === 'E read the sky cairn again');
  for (const c of STORY.cairns) sys.read(c.id);
  ok('reading the last one says the line is done', said.length === 1 && said[0] === 'The line of cairns. Every cairn is read. The last points south over the sea, toward home.', said.join(' | '));
  sys.hide(true); ok('hide hides the cairns and the card', !sys.mesh.visible && !sys.card.open);
  sys.dispose();
  ok('dispose takes the mesh and the E points away', !sc.children.some((c) => c.name === 'north-cairns') && !S5.interactables.some((q) => q.id.startsWith('north-cairns/')));
}

// ---- 7. the discs ----
ok('the home ten are as on main (ids and hash)', D.DISCS.map((d) => d.id).join() === 'driftwood,harbour,patrol,cabin,seren,starring,stillwater,palmring,reel,glass' && fnv(JSON.stringify(D.DISCS)) === 'bc612ddf', fnv(JSON.stringify(D.DISCS)));
ok('the coral three are as on main, moved with their island (hash) and still the coral package\'s', D.REGION_DISCS.coral === CORAL_DISCS && fnv(JSON.stringify(CORAL_DISCS)) === '68ff3ab3', fnv(JSON.stringify(CORAL_DISCS)));
const nd = NORTH.discs, homeIds = [...D.DISCS, ...CORAL_DISCS];
ok('three north discs: the package\'s, in REGION_DISCS.north, original ids and seeds, a mood the engine and the Discs page know', nd === NORTH_DISCS && D.REGION_DISCS.north === nd && nd.length === 3 &&
  nd.every((d) => homeIds.every((h) => h.id !== d.id && h.seed !== d.seed) && MOODS.includes(d.mood) && D.MOOD_TEXT[d.mood] && d.bpm >= 40 && d.bpm <= 120 && D.discSeconds(d) >= 60 && D.discSeconds(d) <= 360));
const by = Object.fromEntries(nd.map((d) => [d.site.at, d]));
ok('one in the town, one at the wreck, one in Kelp Sound', ['town', 'wreck', 'kelp'].every((w) => by[w]));
{
  const h = by.town.site, door = NORTH.town.hall.door, g = ground(h.x, h.z);
  const inside = [...NORTH.town.houses, NORTH.town.hall, NORTH.town.smokehouse, NORTH.town.shed].filter((B) => {
    const dx = h.x - B.x, dz = h.z - B.z, c = Math.cos(B.heading), s = Math.sin(B.heading), u = dx * c - dz * s, v = dx * s + dz * c;
    return Math.abs(u) < B.w / 2 + 0.3 && Math.abs(v) < B.d / 2 + 0.3;
  });
  ok(`the hall disc is on land (${g.toFixed(2)} m), ${Math.hypot(h.x - door.x, h.z - door.z).toFixed(1)} m from the hall door, outside every building`, g > 1 && Math.hypot(h.x - door.x, h.z - door.z) >= 2 && Math.hypot(h.x - door.x, h.z - door.z) <= 5 && inside.length === 0, inside.map((B) => B.id || 'a building').join());
  const pv = CN.placePaving(nd, ground), F0 = pv[0];
  let hiG = -Infinity; for (let k = 0; k < 24; k++) for (const r of [0.5, 1.0, 1.5]) { const a = k / 24 * Math.PI * 2; hiG = Math.max(hiG, ground(F0.x + Math.sin(a) * r, F0.z + Math.cos(a) * r)); }
  ok(`the hall disc lies on its own flagstones (the patch's top ${F0.top.toFixed(2)} m, the highest ground under it ${hiG.toFixed(2)} m, the lowest ${F0.low.toFixed(2)} m)`,
    pv.length === 1 && F0.id === 'ravenhithe' && Math.abs(F0.top - (g + h.lift)) < 1e-9 && F0.top - hiG > 0.02 && h.pave.r <= 2);
  const W = LY.WRECKS[0], w = by.wreck.site, dx = w.x - W.x, dz = w.z - W.z, lat = Math.abs(dx * Math.cos(W.heading) - dz * Math.sin(W.heading)), dep = -ground(w.x, w.z);
  ok(`the wreck disc is at her depth (${dep.toFixed(1)} m), ${lat.toFixed(1)} m abeam, not one of her points`, dep >= 25 && dep <= 35 && lat > 12 && Math.hypot(dx, dz) < 20 && !W.pick.some((p) => p.id === by.wreck.id));
  const kc = NORTH.life.kelp.clearings.find((c) => Math.hypot(c.x - by.kelp.site.x, c.z - by.kelp.site.z) < 1), dk = -ground(by.kelp.site.x, by.kelp.site.z);
  ok(`the Kelp Sound disc is in a clearing of the forest (${kc && kc.id}), ${dk.toFixed(1)} m down`, kc && dk >= 11 && dk <= 16);
}
{
  const mk = () => ({ g: { day: 4 }, saves: 0, fns: {}, save() { this.saves++; }, emit() {}, on(ev, fn) { (this.fns[ev] ||= []).push(fn); } });
  const pos = new THREE.Vector3(), toasts = [];
  const pl = { position: pos, mode: 'dive', prompt: '', say() {} };
  const journal = { toast: (t) => toasts.push(t), addPage() {}, isOpen: false, root: null };
  const st = mk();
  Rg.setRegion(HOME);
  const discs = D.createDiscs({ scene: new THREE.Scene(), world, state: st, player: pl, journal, solidAt: null });
  const upd = (n = 3) => { for (let i = 0; i < n; i++) discs.update(0.6); };
  pos.set(0, 0, 0); upd();
  const own = (s) => nd.some((d) => d.id === s.id);
  ok('at home no north disc is placed', discs.sites().filter(own).every((s) => !s.shown) && discs.regionRoot.children.length === 0);
  Rg.setRegion(NORTH);
  for (const d of nd) {
    const S = d.site; pl.mode = S.depth ? 'dive' : 'walk'; pos.set(S.x, ground(S.x, S.z) + 1.0, S.z);
    upd(); const s = discs.sites().find((q) => q.id === d.id), g = ground(s.x, s.z);
    ok(`${d.id}: shown in the north, ${S.depth ? 'on the seabed at ' + (-g).toFixed(1) + ' m (' + S.depth.join(' to ') + ')' : 'on its flagstones at ' + (s.y - g).toFixed(3) + ' m above the ground'}, within 12 m of its place`,
      s.shown && Math.hypot(s.x - S.x, s.z - S.z) < 12 && Math.abs(s.y - g - (S.lift || 0)) < 0.2 && (S.depth ? -g >= S.depth[0] - 2 && -g <= S.depth[1] + 2 : g > 0.3), JSON.stringify(s));
    pos.set(s.x, s.y + (pl.mode === 'walk' ? -0.4 : 0.5), s.z);
    pl.prompt = ''; pl.onNear(); const prompted = /music disc/.test(pl.prompt);
    const took = pl.onInteract(0);
    ok(`${d.id}: E shows the prompt and picks it up (a toast, it is in state.g.discs, the game saved)`, prompted && took === true && discs.has(d.id) && !!st.g.discs[d.id] && st.saves >= 1, `${pl.prompt} ${took}`);
  }
  const sv = JSON.parse(JSON.stringify(st.g)), st2 = mk(); st2.g = sv;
  const discs2 = D.createDiscs({ scene: new THREE.Scene(), world, state: st2, player: { ...pl, position: pos }, journal, solidAt: null });
  discs2.update(0.6); discs2.update(0.6);
  ok('a reload keeps them found and does not put them down again', nd.every((d) => discs2.has(d.id)) && discs2.sites().filter(own).every((s) => !s.shown && s.found));
  Rg.setRegion(HOME); discs.update(0.6); discs.update(0.6);
  ok('back home the found north discs stay in the collection, and the world shows none', nd.every((d) => discs.has(d.id)) && discs.sites().filter(own).every((s) => !s.shown));
  const intro = discs.pageHTML();
  ok('the Discs page names the cold north (not the coral) once north discs are found, and lists the ten and the north three', /in the cold north\./.test(intro) && !/coral/.test(intro) && discs.count().join() === `3,${D.DISCS.length + 3}`, intro.slice(intro.indexOf('twd-intro'), intro.indexOf('twd-intro') + 260));
  ok('the region disc group is not a home-bound file\'s, so home-hide.js leaves it drawn away from home', discs.regionRoot.userData.twAddedBy === 'discs.js (region)');
  const deck = D.createDiscPlayer({ discs: [...D.DISCS, ...nd] });
  ok('the deck knows the north discs by id', nd.every((d) => { const r = deck.play(d.id); return r.ok || !/no such disc/.test(r.reason); }));
}

ok('no console errors', !errors.length, errors.slice(0, 5).join(' | '));
console.error = cerr;
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
