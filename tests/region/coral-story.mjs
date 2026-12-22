// The far coral chain's wreck and story thread (Phase 12, task 2.6). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/region/coral-story.mjs
// 1. The text: every wreck page, stone and closing page is 30 to 70 words, with no exclamation mark; ids carry the region prefix.
// 2. The Helford (regions/coral/wreck.js over layout.js's steamer): her id, type, x and z are layout.js's; read as a region wreck,
//    all seven points are kept (none left out with an error). In the coral region the real zones.js streams both halves of her
//    hull on the wall's terrace at 28 to 40 m, and wrecks.js's region step builds each half's interior with only her points.
// 3. Every point lies in open water in a room of her interior with a clear way out (tests/wreck/check.mjs's measure). A diver
//    beside each is offered it; E takes it: loot to the bag, coins counted, pages to the journal's stories, state.g.found keeps
//    each under her id and the game saves. A reload streams her again with every point gone and the pages still read.
// 4. The stones: each stands on Ringwater's reef flat (not in the pass, not on a motu), its footing above the highest spring tide;
//    each notch sights on the next and the last on the Long Gate of Tavaren at home; the thread runs from the Gate's side round
//    the north rim in order.
// 5. Read in order in a real game state: n runs 1 to 6, the closing page waits for the last, each is saved and survives a
//    save and load; read out of order the journal still lists them in rim order.
// 6. The system (systems.js with a scene, a state and a journal): one mesh, six E points tagged for the region, a stone read by
//    E shows its card; with no ctx it is inert; dispose takes it all away. Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

const el = () => ({ style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, remove() {} });
globalThis.document = { createElement: el, head: el(), body: el(), querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const THREE = await import('three');
const Rg = await import('../../region.js');
const Z = await import('../../zones.js');
const WK = await import('../../wrecks.js');
const { LOOT_PRICES } = await import('../../catch.js');
const { createGameState } = await import('../../state.js');
const { ISLANDS: HOME_ISLANDS } = await import('../../atlas.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { WRECKS } = await import('../../regions/coral/layout.js');
const { WRECK } = await import('../../regions/coral/wreck.js');
const { STORY, bearing } = await import('../../regions/coral/story.js');
const ST = await import('../../regions/coral/stones.js');
const SYS = await import('../../regions/coral/systems.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const { angDiff } = await import('../../islands/common.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const errors = []; const cerr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };
const words = (t) => t.trim().split(/\s+/).length;
const deg = (a) => (a * 180 / Math.PI).toFixed(2);

// ---- 1. the text ----
{
  const texts = [...WRECK.pages.map((p) => [p.title, p.text]), ...STORY.stones.map((s) => [s.title, s.text]), ...STORY.pages.map((p) => [p.title, p.text])];
  const bad = texts.filter(([, t]) => words(t) < 30 || words(t) > 70 || /!/.test(t));
  ok(`every page and stone is 30 to 70 words with no exclamation mark (${texts.length} texts)`, texts.length === 10 && !bad.length, bad.map(([t, x]) => `${t} (${words(x)})`).join(', '));
  ok('titles are in sentence case', texts.every(([t]) => /^[A-Z][^A-Z]*$/.test(t.replace(/\b(Helford|Ringwater|Tavaren)\b/g, 'x'))), texts.map(([t]) => t).join(' | '));
  ok('her own loot ids and the thread carry the region prefix', Object.keys(WRECK.loot).every((k) => k.startsWith('coral-')) && STORY.thread.startsWith('coral-'));
}

// ---- 2. the Helford ----
const W0 = CORAL.atlas.wrecks.find((w) => w.id === 'coral-steamer');
ok('her id, type and place are layout.js\'s, with wreck.js merged over them', W0 && W0 === WRECKS[0] && W0.type === 'steamer' && W0.name === 'The Helford' && W0.pick === WRECK.pick && W0.x === CORAL.sites.wreck.x);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
const mkState = (g = { day: 5 }) => ({ g, bag: [], money: 0, saves: 0, emitted: 0, fns: {},
  addLoot(item) { this.bag.push(item); return 'bag'; }, bagFull() { return false; }, addMoney(n) { this.money += n; },
  save() { this.saves++; }, emit() { this.emitted++; }, on(ev, fn) { (this.fns[ev] ||= []).push(fn); } });
const state = mkState();
const player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), mode: 'helm', prompt: '', say() {} };
const ground = (x, z) => (Rg.isHome() ? -30 : CORAL.seabed(x, z));
const world = { groundAt: ground };
const ocean = { setZoneTint() {}, heightAt: () => 0 };
const zones = Z.createZones({ scene, world, ocean, camera });
let wrecks = WK.createWrecks({ scene, world, zones, state, player, ocean, camera });
ok('at home the stories are the home six, and her loot is priced from the start (catch.js reads wreck.js, task 3.2)', wrecks.stories.length === WK.STORIES.length && LOOT_PRICES['loot-coral-pearlshell']?.base === 180 && LOOT_PRICES['loot-coral-purserseal']?.base === 70);
const R0 = WK.readRegionWreck(W0);
ok('read as a region wreck: all seven points kept, three pages, no errors', R0.picks.length === 7 && R0.story && R0.story.pages.length === 3 && !errors.length, errors.join(' | '));
ok('her own loot is priced on the market', LOOT_PRICES['loot-coral-pearlshell']?.base === 180 && LOOT_PRICES['loot-coral-purserseal']?.base === 70);
{
  const g = CORAL.seabed(W0.x, W0.z);
  ok(`the seabed under her is 28 to 40 m deep (${(-g).toFixed(1)} m)`, g <= -28 && g >= -40, `${g}`);
}
Rg.setRegion(CORAL);
const focus = new THREE.Vector3(W0.x + 25, 0, W0.z);
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; camera.position.set(focus.x, -10, focus.z); zones.update(1 / 30, t, focus, player.mode); wrecks.update(1 / 30, t, focus); } };
let zw = null;
for (let i = 0; i < 4000 && !(zw && zw.state === 'in'); i++) { step(); zw = zones.wrecks.find((w) => w.id === 'coral-steamer'); }
ok('zones.js streams her hull in the coral region', zw && zw.state === 'in', zw ? zw.state : 'none');
const secs = () => ['bow', 'stern'].map((h) => wrecks.sections.find((s) => s.id === 'coral-steamer-' + h));
for (let i = 0; i < 1500 && !secs().every((s) => s && s.state === 'live'); i++) step();
const [SB, SS] = secs();
ok('wrecks.js builds both halves\' interiors (the steamer\'s bow and stern)', SB && SS && SB.state === 'live' && SS.state === 'live' && SB.type === 'steamer-bow' && SS.type === 'steamer-stern' && SB.region && SS.region,
  secs().map((s) => s && s.state).join());
const ids = (s) => (s ? s.pickups.map((p) => p.id.split('/')[1]).sort().join() : '');
ok('each half has only her points: four in the bow, three in the stern', ids(SB) === 'cashbox,manifest,mate,pearlshell' && ids(SS) === 'log,telegraph,tin', `${ids(SB)} | ${ids(SS)}`);
ok('no salvage from the home steamer', SB && SS && SB.salvageDefs.length === 0 && SS.salvageDefs.length === 0 && wrecks.salvage.length === 0);
// (changed: the wreck stood empty of fish; her rooms now hold their own schools and groupers, no more)
{ const own = [SB, SS].reduce((n, w) => n + (w?.kit?.schools || []).reduce((m, q) => m + q.n, 0) + (w?.kit?.groupers || []).length, 0);
  ok('fish live in her rooms: their own schools and groupers, no more', own > 0 && wrecks.stats.fish <= own && wrecks.stats.fish > 0, `${wrecks.stats.fish} of ${own}`); }
{
  const hull = zw.parts.map((p) => { p.mesh.updateMatrixWorld(true); return p.mesh.position.y; });
  ok(`both halves lie on the terrace at 28 to 40 m (${hull.map((y) => (-y).toFixed(1)).join(', ')} m)`, hull.length === 2 && hull.every((y) => y <= -27 && y >= -42), hull.join());
  const ys = R0.picks.map((p) => wrecks.pickupWorld(p.id).y);
  ok(`every point is 24 to 42 m down (${Math.min(...ys).toFixed(1)} to ${Math.max(...ys).toFixed(1)} m)`, ys.every((y) => y < -24 && y > -42), ys.join());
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
let pagesSeen = [];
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
ok('the bag holds the pearl shell, the telegraph and the purser\'s seal', state.bag.map((b) => b.speciesId).sort().join() === 'loot-coral-pearlshell,loot-coral-purserseal,loot-telegraph', state.bag.map((b) => b.speciesId).join());
ok('the cash box and the stoker\'s tin paid 220 coins', state.money - coins0 === 220, `${state.money - coins0}`);
const hs = wrecks.stories.find((S) => S.id === 'coral-steamer');
ok('her three pages are read, in the journal\'s stories after the home six', pagesSeen.length === 3 && hs && hs.name === 'The Helford' && hs.pages.every((p) => p.found) && wrecks.stories.length === WK.STORIES.length + 1, pagesSeen.join(' | '));
player.mode = 'helm';
{ // a reload
  const saved = JSON.parse(JSON.stringify(state.g));
  wrecks.dispose();
  const state2 = mkState(saved);
  wrecks = WK.createWrecks({ scene, world, zones, state: state2, player, ocean, camera });
  for (let i = 0; i < 1500 && !secs().every((s) => s && s.state === 'live'); i++) step();
  const live = secs();
  ok('after a reload both halves stream again with every point gone and the pages still read', live.every((s) => s && s.state === 'live' && s.pickups.every((p) => state2.g.found[p.id])) &&
    wrecks.stories.find((S) => S.id === 'coral-steamer').pages.every((p) => p.found));
}
Rg.setRegion(HOME); focus.set(0, 0, 0); step(3);
ok('back home her sections are dropped', !wrecks.sections.some((q) => q.region));
wrecks.dispose();

// ---- 4. the stones on the rim ----
const RW = CORAL.atlas.islands.find((I) => I.id === 'coral-ringwater'), shp = RA.shape(RW), geo = {};
const rimGround = (x, z) => { const h = shp.height(x, z); return h == null ? CORAL.seabed(x, z) : h; };
const sites = ST.placeStones(STORY, rimGround);
const SPRING = 1.15;   // tides.js: the highest spring tide, m above mean sea
ok('six stones', sites.length === 6);
for (const S of sites) {
  shp.geo(S.x, S.z, geo);
  const pass = Math.abs(angDiff(geo.th, shp.plan.thG)) * geo.d, motu = shp.plan.motu.some((m) => Math.abs(angDiff(geo.th, m.th)) * shp.plan.R0 < m.len * 1.3);
  ok(`${S.id}: on the reef flat (${S.ground.toFixed(2)} m, ${Math.abs(geo.q).toFixed(0)} m off the centre line of a ${(2 * geo.hw).toFixed(0)} m flat), not in the pass (${pass.toFixed(0)} m off its axis) nor on a motu; footing ${S.foot.toFixed(2)} m, top ${S.top.toFixed(2)} m`,
    Math.abs(geo.q) <= geo.hw && S.ground > -1.5 && S.ground < 0 && pass > 150 && !motu && S.foot > SPRING + 0.3 && S.top > S.foot + 1.5);
}
{
  const seen = new Set(); let s = STORY.stones[0], n = 0;
  while (s && !seen.has(s.id)) { seen.add(s.id); n++; s = STORY.stones.find((q) => q.id === s.next); }
  ok('following next from the first visits every stone once, in the order of the list', n === 6 && STORY.stones.every((q, i) => q.next === (STORY.stones[i + 1]?.id ?? null)));
  const errs = STORY.stones.slice(0, -1).map((q, i) => Math.abs(angDiff(q.face, bearing(q, STORY.stones[i + 1]))));
  ok(`each notch sights on the next stone (worst ${deg(Math.max(...errs))} deg)`, errs.every((e) => e < 0.01));
  const ths = STORY.stones.map((q) => q.th);
  ok('the thread starts beside the Gate and runs round the north rim (bearings fall from the lee toward the north-east)', Math.abs(angDiff(ths[0], shp.plan.thG)) < 0.2 && ths.every((th, i) => i === 0 || th < ths[i - 1]) && STORY.stones.every((q) => q.z < RW.z + 300));
  const last = STORY.stones[5], T = STORY.toward, WB = HOME_ISLANDS.find((I) => I.id === 'whalebone');
  const TG = { x: T.x + CORAL.at.x, z: T.z + CORAL.at.z };
  ok(`the last stone's notch points out to sea at the Long Gate of Tavaren (${deg(Math.abs(angDiff(last.face, bearing(last, T))))} deg off; ${(Math.hypot(T.x - last.x, T.z - last.z) / 1000).toFixed(0)} km)`,
    Math.abs(angDiff(last.face, bearing(last, T))) < 0.002 && last.next === null);
  ok('the Long Gate target lies on the trench lip south of Whalebone, at home', WB && TG.z > WB.z && Math.hypot(TG.x - WB.x, TG.z - WB.z) > WB.r && Math.hypot(TG.x - WB.x, TG.z - WB.z) < 1500);
  ok(`home is south-west of the last stone (+x east, -z north), since the seas are one (${deg(last.face)} deg from south toward east)`, Math.sin(last.face) < -0.3 && Math.cos(last.face) > 0.3, `${last.face}`);   // (its page still says north-east: reports/world.md, words to change)
}

// ---- 5. read in order, saved ----
const S1 = createGameState(); S1.saveKey = 'tw.test.coral-story'; S1.g.day = 9;
const th = ST.createThread({ state: S1, story: STORY });
const ns = [];
for (const s of STORY.stones) { const r = th.read(s.id); ns.push(r.n); if (r.n < 6) ok(`${s.id}: read as stone ${r.n} of 6, the closing page still waits`, r.first && !r.done && th.pages().length === 0 && S1.g.found['coral-stones/' + s.id] === 9); }
ok('read in order: n runs 1 to 6 and the last read finishes the thread and unlocks the closing page', ns.join() === '1,2,3,4,5,6' && th.done && th.pages().length === 1 && th.pages()[0].id === 'line');
ok('a second read is not a first read', th.read('pass').first === false && th.count()[0] === 6);
{
  const S2 = createGameState(); S2.saveKey = S1.saveKey; S2.load();
  const th2 = ST.createThread({ state: S2, story: STORY });
  ok('the save keeps every stone read (a new game state loaded from it)', th2.done && STORY.stones.every((s) => th2.isRead(s.id)), JSON.stringify(S2.g.found));
}
{
  const S3 = createGameState(); S3.saveKey = 'tw.test.coral-story-2';
  const th3 = ST.createThread({ state: S3, story: STORY });
  th3.read('home'); th3.read('storm');
  const html = th3.journalHTML(), at = (s) => html.indexOf(s);
  ok('read out of order, the journal lists them in rim order, unread ones as not read yet', th3.count().join() === '2,6' && th3.nextUnread().id === 'pass' &&
    at('The storm stone') > 0 && at('The last stone') > at('The storm stone') && (html.match(/Not read yet/g) || []).length === 4 && /2 of 6 stones read/.test(html));
  ok('an unknown stone is refused and the error names it', th3.read('nowhere') === null && errors.some((e) => /no stone called "nowhere"/.test(e)));
  errors.length = 0;
}

// ---- 6. the system ----
{
  const inert = SYS.install({});
  ok('with an empty ctx the system is inert (no mesh, no thread)', ['update', 'hide', 'dispose'].every((f) => typeof inert[f] === 'function') && !inert.stones.mesh && !inert.stones.thread);
  inert.update(1 / 30, 0, null); inert.dispose();
  const S4 = createGameState(); S4.saveKey = 'tw.test.coral-story-3';
  const pages = []; const journal = { addPage(p) { pages.push(p); } };
  const sc = new THREE.Scene();
  const sys = SYS.install({ world: { groundAt: rimGround }, pkg: CORAL, scene: sc, state: S4, journal });
  const mine = S4.interactables.filter((it) => it.region === 'coral' && it.id.startsWith('coral-stones/'));
  ok('with a scene, a state and a journal: one mesh, six E points tagged for the coral region, a journal page', sys.stones.mesh && sc.children.includes(sys.stones.mesh) && mine.length === 6 && pages.filter((p) => p.label === 'Reef stones').length === 1, `${mine.length} ${pages.map((p) => p.label).join()}`);
  const stonePage = pages.find((p) => p.id === 'coral-stones');
  const tris = sys.stones.mesh.geometry.attributes.position.count / 3;
  ok(`the stones are cheap: ${tris} triangles in one draw call`, tris < 8000);
  const S = sys.stones.sites[2], it = S4.nearestInteractable(S.x + 1, S.z + 1);
  ok('beside the storm stone E offers it by name', it && it.label === 'E read the storm stone', it && it.label);
  it.use();
  ok('E reads it: saved, its card shows, the journal page counts it', S4.g.found['coral-stones/storm'] && sys.stones.card.open && stonePage.count().join() === '1,6' && /The storm stone/.test(stonePage.html()));
  ok('read again the label says so', S4.nearestInteractable(S.x, S.z).label === 'E read the storm stone again');
  sys.hide(true); ok('hide hides the stones and the card', !sys.stones.mesh.visible && !sys.stones.card.open);
  sys.dispose();
  ok('dispose takes the mesh and the E points away', !sc.children.some((c) => c.name === 'coral-stones') && !S4.interactables.some((q) => q.id.startsWith('coral-stones/')));
}

ok('no console errors', !errors.length, errors.slice(0, 5).join(' | '));
console.error = cerr;
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
