// Region wrecks (Phase 12, task 1.7; the contract at the top of wrecks.js). Node only, no browser:
//   node --import ./tests/zone/on-index.mjs tests/wreck/region-node.mjs
// 1. The proving ground's schooner (regions/test/region.js) reads: its loot point and its page, saved keys under its id, and
//    its own loot priced in catch.js LOOT_PRICES. A bad point is left out with an error that names the cause.
// 2. At home wrecks.js does not read region wrecks: the stories are the home six, and nothing of the test wreck's is read.
// 3. In the test region the real zones.js streams the schooner's hull; wrecks.js's region step (its update away from home,
//    with no region gate on this page) streams her interior with only her own points (none of the home schooner's).
// 4. The loot point is reachable: in open water in her hold, whose way out is clear for the diver (tests/wreck/check.mjs's
//    measure), and a diver beside it is offered it. E takes it: the item goes to the bag, state.g.found keeps it, the game
//    saves, it is not offered again. The page is read the same way and shows in api.stories.
// 5. A fresh wrecks.js on the saved state (a reload) streams her again with the compass gone and the page still read.
// 6. Back home the region section is dropped. Prints ALL PASS.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);

// a small DOM for wrecks.js's toast, prompt and page card
const el = () => ({ style: {}, className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, appendChild() {}, remove() {} });
globalThis.document = { createElement: el, head: el(), body: el(), querySelectorAll: () => [] };
globalThis.window = globalThis; globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }

const THREE = await import('three');
const Rg = await import('../../region.js');
const G = await import('../../regiongate.js');
const Z = await import('../../zones.js');
const WK = await import('../../wrecks.js');
const { LOOT_PRICES } = await import('../../catch.js');
const { default: HOME } = await import('../../regions/home/region.js');
const { default: TEST } = await import('../../regions/test/region.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const errors = []; const cerr = console.error; console.error = (...a) => { errors.push(a.map(String).join(' ')); };

// ---- 1. reading the package's entry ----
const W0 = TEST.atlas.wrecks.find((w) => w.id === 'test-schooner');
{
  const bad = WK.readRegionWreck({ id: 'bad-wreck', name: 'A bad wreck', pick: [{ id: 'x', kind: 'loot', loot: 'nothing', x: 0, y: 1, z: 0 }, { id: 'y', kind: 'money', x: 0, y: 1, z: 0 }] });
  ok('a bad pick point is left out and the error names the cause', bad.picks.length === 0 && errors.some((e) => /bad-wreck pick x: no loot called "nothing"/.test(e)) && errors.some((e) => /pick y: a chest or money point needs an amount/.test(e)), errors.join(' | '));
  errors.length = 0;
}

// ---- 2. home ----
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 5000);
const state = { g: { day: 3 }, bag: [], money: 0, saves: 0, emitted: 0, fns: {},
  addLoot(item) { this.bag.push(item); return 'bag'; }, bagFull() { return false; }, addMoney(n) { this.money += n; },
  save() { this.saves++; }, emit() { this.emitted++; }, on(ev, fn) { (this.fns[ev] ||= []).push(fn); } };
const player = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), mode: 'helm', prompt: '', say() {} };
const ground = (x, z) => (Rg.isHome() ? -30 : TEST.seabed(x, z));
const world = { groundAt: ground };
const ocean = { setZoneTint() {}, heightAt: () => 0 };
ok('the page starts at home', Rg.isHome() && G.atHome());
const zones = Z.createZones({ scene, world, ocean, camera });
let wrecks = WK.createWrecks({ scene, world, zones, state, player, ocean, camera });
ok('at home the stories are the home six', wrecks.stories.length === WK.STORIES.length && wrecks.stories.every((S, i) => S.id === WK.STORIES[i].id));
ok('at home the test wreck is not read (its loot is not priced)', !LOOT_PRICES['loot-test-compass']);

// ---- 3. the test region ----
Rg.setRegion(TEST);
ok('the region is the proving ground', Rg.REGION.id === 'test' && !G.atHome());
const focus = new THREE.Vector3(W0.x + 20, 0, W0.z);
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 30; camera.position.set(focus.x, -5, focus.z); zones.update(1 / 30, t, focus, player.mode); wrecks.update(1 / 30, t, focus); } };
let zw = null;
for (let i = 0; i < 3000 && !(zw && zw.state === 'in'); i++) { step(); zw = zones.wrecks.find((w) => w.id === 'test-schooner'); }
ok('zones.js streams the proving schooner\'s hull', zw && zw.state === 'in', zw ? zw.state : 'none');
const sec = () => wrecks.sections.find((s) => s.id === 'test-schooner');
for (let i = 0; i < 600 && !(sec() && sec().state === 'live'); i++) step();
const s = sec();
ok('wrecks.js streams her interior away from home (a schooner hold, built over frames)', s && s.state === 'live' && s.type === 'schooner' && s.region && s.kit.rooms.length === 2, s ? s.state : 'no section');
const ids = s ? s.pickups.map((p) => p.id).sort() : [];
ok('her pickups are her own two, saved under her id; none of the home schooner\'s', ids.join() === 'test-schooner/compass,test-schooner/log', ids.join());
ok('no salvage from the home schooner', s && s.salvageDefs.length === 0 && wrecks.salvage.length === 0);
// (changed: region wrecks stood empty of fish; the ones in waters that have such fish now hold their own)
ok('fish live in the region wreck: its rooms\' schools and groupers, no more', s && wrecks.stats.fish === s.kit.schools.reduce((n, q) => n + q.n, 0) + s.kit.groupers.length && wrecks.stats.fish > 0, String(wrecks.stats.fish));
ok('her own loot is priced on the market', LOOT_PRICES['loot-test-compass'] && LOOT_PRICES['loot-test-compass'].base === 90);
ok('her interior hangs in the region group, which the region gate leaves shown', s && s.group.parent && s.group.parent.name === 'wrecks-region' && s.group.parent.parent === scene);
ok('measure() counts the region interior', wrecks.measure().tris > 1000, JSON.stringify(wrecks.measure()));

// ---- 4. reachable, taken and saved ----
const P = s.pickups.find((p) => p.id === 'test-schooner/compass');
const room = s.kit.rooms.find((R) => P.x > R.lo[0] && P.x < R.hi[0] && P.y >= R.lo[1] && P.y < R.hi[1] && P.z > R.lo[2] && P.z < R.hi[2]);
const open = s.sdf(P.x, P.y + 0.35, P.z);
let minPath = 9;
if (room) {
  const pts = [[P.x, P.y + 0.5, P.z], ...room.path];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (let u = 0; u <= L; u += 0.1) { const f = L ? u / L : 0; minPath = Math.min(minPath, s.sdf(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f)); } }
}
ok(`the compass lies in open water in the ${room ? room.name : '?'} (${open.toFixed(2)} m clear above it)`, room && open > 0.3, `${open}`);
ok(`the way out from it is clear for a diver (closest surface ${minPath.toFixed(2)} m, need 0.45)`, minPath >= 0.45, `${minPath}`);
const w = wrecks.pickupWorld('test-schooner/compass');
player.mode = 'dive'; player.position.set(w.x, w.y + 0.6, w.z);
focus.copy(player.position); step(5);
ok('a diver beside it is offered the compass', wrecks.near && wrecks.near.id === 'test-schooner/compass' && wrecks.near.label === 'take the brass boat compass', JSON.stringify(wrecks.near));
player.onNear(); ok('the prompt names it', player.prompt === 'E take the brass boat compass', player.prompt);
const saves0 = state.saves;
ok('E takes it', player.onInteract(0) === true);
ok('the compass is in the bag', state.bag.length === 1 && state.bag[0].speciesId === 'loot-test-compass' && state.bag[0].name === 'Brass boat compass' && state.bag[0].weight === 1.3, JSON.stringify(state.bag));
ok('state.g.found keeps it under her id, and the game saved', state.g.found['test-schooner/compass'] === 3 && state.saves > saves0, JSON.stringify(state.g.found));
step(5);
ok('it is not offered again', !wrecks.near || wrecks.near.id !== 'test-schooner/compass', JSON.stringify(wrecks.near));
const pw = wrecks.pickupWorld('test-schooner/log');
let pageSeen = null; wrecks.onPage((story, page) => { pageSeen = [story.name, page.title]; });
player.position.set(pw.x, pw.y + 0.6, pw.z); step(5);
ok('the page is offered by its title', wrecks.near && wrecks.near.label === 'read the damp logbook', JSON.stringify(wrecks.near));
player.onInteract(0);
const story = wrecks.stories.find((S) => S.id === 'test-schooner');
ok('reading it tells the journal and saves it', pageSeen && pageSeen[0] === 'The proving schooner' && pageSeen[1] === 'A damp logbook' && state.g.found['test-schooner/log'] === 3, JSON.stringify(pageSeen));
ok('api.stories lists her after the home six, the page read', wrecks.stories.length === WK.STORIES.length + 1 && story && story.era.startsWith('A coasting schooner') && story.pages.length === 1 && story.pages[0].found);
player.mode = 'helm';
const E0 = [...errors];
ok('away from home, with nothing near, E passes to the layer under', player.onInteract(0) === false);

// ---- 5. a reload ----
const saved = JSON.parse(JSON.stringify(state.g));
wrecks.dispose();
const state2 = { ...state, g: saved, bag: [], saves: 0 };
wrecks = WK.createWrecks({ scene, world, zones, state: state2, player, ocean, camera });
for (let i = 0; i < 600 && !(sec() && sec().state === 'live'); i++) step();
ok('after a reload she streams again', sec() && sec().state === 'live');
player.mode = 'dive'; player.position.set(w.x, w.y + 0.6, w.z); step(5);
ok('after a reload the compass is gone (not offered, not drawn) and the page is still read', (!wrecks.near || wrecks.near.id !== 'test-schooner/compass') &&
  wrecks.stories.find((S) => S.id === 'test-schooner').pages[0].found && sec().pickups.filter((p) => !state2.g.found[p.id]).length === 0);
player.mode = 'helm';

// ---- 6. home again ----
Rg.setRegion(HOME); focus.set(0, 0, 0); step(3);
ok('back home the region section is dropped', !wrecks.sections.some((q) => q.region), wrecks.sections.map((q) => q.id).join());
ok('no console errors', !errors.length && !E0.length, errors.slice(0, 5).join(' | '));
console.error = cerr;
wrecks.dispose();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
