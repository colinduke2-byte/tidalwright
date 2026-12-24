// Tidewright nest climbing (Phase 7, agent nights): eight marked nests, each watched from a hide, a screen or an overlook at the
// end of a climb, for photographs and the moulted feathers found outside the nesting ground. Never eggs.
// Text (the sites, the feathers, Dr Quayle's rules and notes) is from docs/drafts/phase7-dives-nests-whalefall.md.
//
//   const nc = createNestClimb({ scene, state, player, world, birding, wildlife, camera })
//   nc.update(dt, t)        once per frame after birding.update
//   nc.sites                the eight sites (NESTS.sites) with their bird and where you stand
//   nc.data()               the saved record (state.g.nests)
// How it plays:
//   1. Each nest has a viewing place: a bench, a ledge with a fence, a screen or a hide. At the foot of its path, E climbs to it.
//   2. From the viewing place a picture of the bird at its nest is judged as if close (the long lens), and Dr Quayle pays for the
//      first one of each nest. Go inside the nesting boundary and the bird leaves its nest (birds.js flushes it at that distance);
//      a picture taken from inside the boundary loses two stars and earns her a note, not a fee.
//   3. One moulted feather lies at each site on the path outside the boundary: E picks it up (it goes in the bag). There is no
//      way to take an egg, a chick or nest material: go near the nest and you hear her rule instead.
// Wiring: birds.js ISLAND_HOOKS (the nest and its bird), birding.js setNestHook (wildlife.js PHOTO_HOOKS: the picture before it is
// kept), catch.js LOOT_PRICES (the feathers' prices), player.onInteract / onNear (E), index.html (create, update). state.g.nests.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';
import { ISLAND_HOOKS } from './birds.js';
import { LOOT_PRICES } from './catch.js';
import { hookInteract } from './nightfish.js';
import { homeHooks } from './regiongate.js';   // Phase 11 (2.2): away from home this module's E and prompt layer steps aside

// =============================================================================================
// Every number in one table (the economy agent tunes these)
// =============================================================================================
// nest: where the nest is (y is its height: on a tree or shrub of height tree, else on the ground); view: where you stand to watch it;
// foot: where the climb to it starts; feather: where the moulted feather lies; R: the nesting boundary (m), also how near the bird lets you come.
export const NESTS = {
  sites: [
    { id: 'osprey', bird: 'osprey', isle: 'home', place: 'Driftwood Key', name: 'the osprey nest', look: 'bench', viewName: 'the lookout bench',
      text: 'A bulky stick nest sits on a dead tree above the dock. Take the upper garden path to the lookout bench. The foot of the tree is too close, and a disturbed adult may circle and call instead of bringing in its fish.',
      season: 'Used from late winter into spring.', tree: 7, nestCol: '#6b5435', nestS: 1.5,
      nest: { x: 37, z: 4 }, view: { x: 10, z: -3.3 }, foot: { x: 16, z: -33.3 }, feather: { x: 13, z: -18.3 }, R: 16 },
    { id: 'tropicbird', bird: 'tropicbird', isle: 'cliffs', place: 'Gullhaven', name: 'the tropicbird nest', look: 'ledge', viewName: 'the ledge opposite the opening',
      text: 'The egg lies in a sheltered chalk recess with little nesting material. Follow the fenced cliff path to a ledge opposite the opening. The nesting face is too close, and an incoming adult may veer away if you block its approach.',
      season: 'Used in spring and early summer.', tree: 0, nestCol: null, nestS: 0.8,
      nest: { x: -1551, z: -3704 }, view: { x: -1525.9, z: -3697.3 }, foot: { x: -1463.9, z: -3699.3 }, feather: { x: -1494.9, z: -3698.3 }, R: 14 },
    { id: 'frigate', bird: 'frigate', isle: 'atoll', place: 'Palm Ring', name: 'the frigatebird platforms', look: 'hide', viewName: 'the screened hide',
      text: 'A loose stick platform rests in low mangroves above the lagoon. Use the screened hide across the water. Landing beneath the nesting shrubs is too close, and adults may call or leave their platforms.',
      season: 'Used from the dry season into spring.', tree: 2.2, nestCol: '#5d4a32', nestS: 1.1,
      nest: { x: 2182, z: -1255 }, view: { x: 2168, z: -1230.8 }, foot: { x: 2168, z: -1226.8 }, feather: { x: 2172, z: -1230.3 }, R: 16 },
    { id: 'egret', bird: 'egret', isle: 'volcano', place: 'Emberpeak', name: 'the egret nest', look: 'screen', viewName: 'the screened opening',
      text: 'A stick platform sits in trees above a pool at the foot of a ravine. Climb the upper path to a screened opening on the opposite slope. The pool bank beneath the trees is too close, and adults may stand rigid or stop coming in with food.',
      season: 'Used in spring as the feeding pools begin to shrink.', tree: 4.5, nestCol: '#6a5638', nestS: 1.1,
      nest: { x: -2872, z: 1667 }, view: { x: -2852.2, z: 1647.2 }, foot: { x: -2910.2, z: 1703.2 }, feather: { x: -2855.1, z: 1650 }, R: 16 },
    { id: 'redfoot', bird: 'redfoot', isle: 'mangrove', place: 'Tangle Isles', name: 'the red-footed booby nest', look: 'hide', viewName: 'the hide on the far bank',
      text: 'A twig platform sits in the outer branches of a mangrove. Take the raised boardwalk to the hide on the far bank. The channel directly under the nest is too close, and an adult carrying food may circle without landing.',
      season: 'Used from late winter into early summer.', tree: 3, nestCol: '#5d4a32', nestS: 0.9,
      nest: { x: 2391, z: 2597 }, view: { x: 2368.5, z: 2584 }, foot: { x: 2372.5, z: 2580 }, feather: { x: 2370.5, z: 2582 }, R: 14 },
    { id: 'sooty', bird: 'sooty', isle: 'cays', place: 'Lantern Cays', name: 'the sooty tern colony', look: 'screen', viewName: 'the screened landing',
      text: 'The egg lies in a shallow scrape on open sand among many others. Climb the lighthouse path to the screened landing, well above the colony. Crossing the rope at the foot of the slope is too close, and terns may rise together and call.',
      season: 'Used in late spring and summer.', tree: 0, nestCol: '#cdb98f', nestS: 0.6, cluster: 6,
      nest: { x: 4252, z: -324 }, view: { x: 4258.7, z: -298.9 }, foot: { x: 4254.7, z: -296.9 }, feather: { x: 4256.7, z: -297.9 }, R: 14 },
    { id: 'booby', bird: 'booby', isle: 'kelprock', place: 'Stillwater Rock', name: 'the brown booby nest', look: 'slit', viewName: 'the viewing slit',
      text: 'The nest is a shallow scrape on a broad rock shelf, sometimes edged with scraps of vegetation. Take the lee steps to the viewing slit across the cleft. The next ledge beyond the screen is too close, and a sitting bird may stretch its neck and call.',
      season: 'Used from late winter into summer.', tree: 0, nestCol: '#8f8a5a', nestS: 0.8,
      nest: { x: -4359, z: -1881 }, view: { x: -4346, z: -1903.5 }, foot: { x: -4368, z: -1899.5 }, feather: { x: -4357, z: -1901.5 }, R: 14 },
    { id: 'redtropic', bird: 'redtropic', isle: 'whalebone', place: 'Whalebone', name: 'the red-billed tropicbird nest', look: 'ledge', viewName: 'the fenced overlook',
      text: 'An egg rests deep in a crack in the sea cliff. Follow the inland track to the fenced overlook across the inlet. The ledge below the crack is too close, and a returning bird may keep circling rather than enter.',
      season: 'Used in spring and early summer.', tree: 0, nestCol: null, nestS: 0.8,
      nest: { x: 1014, z: 5756 }, view: { x: 991.5, z: 5769 }, foot: { x: 1017.5, z: 5777 }, feather: { x: 1004.5, z: 5773 }, R: 14 },
  ],
  // the moulted feathers (the draft, 2b): one per site, outside the boundary. price: what the market pays (catch.js LOOT_PRICES)
  feathers: {
    osprey: { name: 'Osprey tail feather', text: 'A pale underside crossed by dark bars. Lash the stiff shaft to the spine of a decorative boat pennant.', price: 12, col: '#d8d0bc' },
    tropicbird: { name: 'White-tailed tropicbird streamer', text: 'A very long, narrow white tail feather. Tie it beneath a glass-fronted frame so the tip stays straight.', price: 18, col: '#f4f2ea' },
    frigate: { name: 'Magnificent frigatebird flight feather', text: 'A long, dark feather with one vane much narrower than the other. Mount it flat in a workshop display.', price: 14, col: '#2c2a2c' },
    egret: { name: 'Great egret contour feather', text: 'A soft white feather with a fine shaft and rounded tip. Tie a small tuft behind a hook for a pale shrimp fly.', price: 8, col: '#f6f4ee' },
    redfoot: { name: 'Red-footed booby flight feather', text: 'A narrow, dark outer wing feather from a white adult. Bind a matched pair of slips along a streamer hook to make a slim wing.', price: 10, col: '#3a3634' },
    sooty: { name: 'Sooty tern flight feather', text: 'A tapered, sooty feather from the outer wing. Tie short slips along the back of a small baitfish fly.', price: 8, col: '#2e2c2e' },
    booby: { name: 'Brown booby wing feather', text: 'A broad, dark brown feather with a firm shaft. Cut the shaft into a short quill for writing on catch labels.', price: 10, col: '#4a3626' },
    redtropic: { name: 'Red-billed tropicbird back feather', text: 'A pale feather crossed by fine dark bars. Set it under glass beside a sketch of the bird\'s barred back.', price: 12, col: '#e6e2d6' },
  },
  close: -2,                  // stars a picture from inside the boundary loses (it keeps at least one)
  lens: 4,                    // from the viewing place the picture is judged as if from this many body lengths
  viewR: 3.5,                 // m: within this of the viewing place counts as being at it
  pay: 60,                    // coins: Dr Quayle's fee for the first picture of each nest from its viewing place (3 stars or more)
  payStars: 3,
  reach: 2.2,                 // m: how close the foot of a path or a feather must be for E
  eggR: 4,                    // m: this close to the nest you hear the rule about eggs
};
export const RULES = [   // Dr Quayle's rules (the draft, 2c)
  'Stop at the screen and let your binoculars do the rest.',
  'If an adult calls at you or leaves its nest, go back the way you came.',
  'Keep clear of the route an adult takes in with food.',
  'Use daylight for your photographs so you can leave the flash off.',
  'Take only shed feathers you find outside the nesting ground, where collecting is allowed.',
  'Leave eggs, chicks and nest material where they are.',
];
export const NOTES = {   // Dr Quayle's notes (the draft, 2d), shown with the first picture of that nest
  osprey: 'The osprey came in from the seaward side, so I moved to the far end of the bench to keep its approach clear.',
  tropicbird: 'The tropicbird\'s tail showed before its bill, which gave me time to focus on the opening.',
  frigate: 'I counted the frigatebird platforms through the gap in the screen, using the forked branch to keep my place.',
  egret: 'The egret brought a stick while I was looking for a chick, so I marked the nest as still being built.',
  redfoot: 'The booby\'s feet showed as it reached for the outer branch, just before the leaves hid them.',
  sooty: 'The tern chicks went still when a gull passed, and I counted the adults while the sand was quiet.',
};
export const featherId = (siteId) => 'loot-feather-' + siteId;
for (const S of NESTS.sites) LOOT_PRICES[featherId(S.id)] = { base: NESTS.feathers[S.id].price, perKg: 0 };   // the market knows them

// =============================================================================================
// Pure rules (node-tested: tests/nights/rules.mjs)
// =============================================================================================
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const SITE_BY = Object.fromEntries(NESTS.sites.map((s) => [s.id, s]));
/** Where you stood for a picture of site S: 'view' (at the viewing place), 'close' (inside the boundary) or 'out'. */
export function standing(S, x, z) {
  if (Math.hypot(x - S.view.x, z - S.view.z) <= NESTS.viewR) return 'view';
  if (Math.hypot(x - S.nest.x, z - S.nest.z) < S.R) return 'close';
  return 'out';
}
/** The stars a picture keeps: from inside the boundary it loses NESTS.close (at least one is left). */
export const closeStars = (stars) => clamp(stars + NESTS.close, 1, 5);
/** The marked site of a bird near (x, z), or null (within 150 m of its nest). */
export function siteFor(birdId, x, z) {
  for (const S of NESTS.sites) if (S.bird === birdId && Math.hypot(x - S.nest.x, z - S.nest.z) < 150) return S;
  return null;
}
/** A valid state.g.nests (an old save has none). Changes and returns it. */
export function nestData(g) {
  let D = g.nests; if (!D || typeof D !== 'object' || Array.isArray(D)) D = g.nests = {};
  if (!D.photo || typeof D.photo !== 'object') D.photo = {};
  if (!Array.isArray(D.feathers)) D.feathers = [];
  D.feathers = D.feathers.filter((id) => SITE_BY[id]);
  if (!Array.isArray(D.paidFor)) D.paidFor = [];
  for (const k of ['disturbed', 'paid']) if (!Number.isFinite(D[k])) D[k] = 0;
  return D;
}

// ---- the nests and their birds: added to each island's birds as it is placed (birds.js ISLAND_HOOKS), at import time so the
// home island, which is placed first, gets its own
const live = {};   // site id -> { agent, nest } once its island's birds are placed
ISLAND_HOOKS.push((Bc, I) => {
  for (const S of NESTS.sites) {
    if (S.isle !== I.id) continue;
    const g = (x, z) => Bc.world.groundAt(x, z), y = g(S.nest.x, S.nest.z) + (S.tree ? S.tree : 0.05);
    const sites = [{ x: S.nest.x, y, z: S.nest.z, yaw: Math.atan2(S.view.x - S.nest.x, S.view.z - S.nest.z) }];
    for (let i = 0; i < (S.cluster | 0); i++) { const a = i / S.cluster * Math.PI * 2 + 0.4, r = 2.2 + (i % 2) * 1.6, x = S.nest.x + Math.sin(a) * r, z = S.nest.z + Math.cos(a) * r; sites.push({ x, y: g(x, z) + 0.05, z, yaw: a }); }
    const list = Bc.colony(S.bird, sites, { chick: 0.5, nest: S.nestCol, nestS: S.nestS, shy: S.R, restless: 1 / 120,
      call: S.bird === 'sooty' ? 'sooty' : /tropic/.test(S.bird) ? 'tropic' : null, callEvery: 30, mob: S.bird === 'sooty',
      orbit: { x: S.nest.x, z: S.nest.z, r: S.R + 14, y: y + 14, dy: 4 } });
    live[S.id] = { agent: list[0] || null, nest: list[0] ? list[0].perch : null, Bc };
  }
});

// =============================================================================================
// The game side
// =============================================================================================
export function createNestClimb({ scene, state, player, world = null, birding = null, wildlife = null, camera = null } = {}) {
  let Dc = null;
  const D = () => { if (!Dc || state.g.nests !== Dc) Dc = nestData(state.g); return Dc; };
  const G = world ? world.groundAt : () => 0;
  const say = (s, sub) => { const txt = sub ? `${s}. ${sub}` : s; if (player && player.say) player.say(txt, player._t); else state.emit('message', txt); };
  const night = () => { const h = state.hour ? state.hour() : 12; return h < 6 || h > 19.5; };
  let scoreFn = null;   // wildlife.js scorePhoto (the browser only: the node tests never take a picture)
  if (typeof window !== 'undefined') import('./wildlife.js').then((m) => { scoreFn = m.scorePhoto || null; }).catch(() => {});

  // ---- props: the tree, shrub or bare rock the nest is on, the viewing place, the feather (one merged mesh a site, one feather mesh)
  const root = new THREE.Group(); root.name = 'nestclimb'; scene.add(root);
  const mat = makeToonMaterial({ vertexColors: true, key: 'nc-props' });
  const featherGeo = new THREE.PlaneGeometry(0.06, 0.34).rotateX(-Math.PI / 2);
  const props = NESTS.sites.map((S) => {
    const grp = new THREE.Group(); grp.visible = false; root.add(grp);
    grp.add(new THREE.Mesh(buildProps(S, G), mat));
    const F = NESTS.feathers[S.id], fm = new THREE.Mesh(featherGeo, makeToonMaterial({ color: F.col, side: THREE.DoubleSide, key: 'nc-feather' }));
    fm.position.set(S.feather.x, G(S.feather.x, S.feather.z) + 0.03, S.feather.z); fm.rotation.y = S.id.length; fm.name = 'nc-feather-' + S.id;
    grp.add(fm);
    return { S, grp, feather: fm };
  });

  // ---- E: climb to the viewing place and down again; pick up the feather
  let claimed = null, nearS = null;
  const SOFT = /^E (gather driftwood for a fire|light a campfire|hang the lamp over the water)$/;   // prompts a marked place may take over (activities.js, nightfish.js)
  function near() {
    claimed = null; nearS = null;
    if (player.mode !== 'walk' || (player.prompt && !SOFT.test(player.prompt))) return;   // a nest path's own E before the beach fire and the night lamp
    const p = player.position, d = D();
    for (const S of NESTS.sites) {
      if (Math.abs(p.x - S.nest.x) > 160 || Math.abs(p.z - S.nest.z) > 160) continue;
      if (!d.feathers.includes(S.id) && Math.hypot(p.x - S.feather.x, p.z - S.feather.z) < NESTS.reach) { player.prompt = 'E pick up the moulted feather'; claimed = 'feather'; nearS = S; return; }
      const atView = Math.hypot(p.x - S.view.x, p.z - S.view.z) < NESTS.reach, atFoot = Math.hypot(p.x - S.foot.x, p.z - S.foot.z) < NESTS.reach;
      const same = Math.hypot(S.view.x - S.foot.x, S.view.z - S.foot.z) < 4;
      if (atView && !same) { player.prompt = 'E climb down the path'; claimed = 'down'; nearS = S; return; }
      if (atFoot && !same) { player.prompt = `E climb to ${S.viewName}`; claimed = 'up'; nearS = S; return; }
    }
  }
  function interact() {
    if (!claimed || !nearS) return false;
    const S = nearS, what = claimed; claimed = null;
    if (what === 'feather') return pickFeather(S) || true;
    climb(S, what === 'up');
    return true;
  }
  if (player) hookInteract(player, homeHooks({ interact, near }));
  function climb(S, up) {
    if (up) {
      player.setMode('walk', { x: S.view.x, z: S.view.z, facing: Math.atan2(S.nest.x - S.view.x, S.nest.z - S.view.z) });
      say(`At ${S.viewName}`, `${RULES[0]} ${S.season}`);
    } else {
      player.setMode('walk', { x: S.foot.x, z: S.foot.z, facing: Math.atan2(S.view.x - S.foot.x, S.view.z - S.foot.z) + Math.PI });
      say('Down the path', '');
    }
  }
  function pickFeather(S) {
    const d = D(), F = NESTS.feathers[S.id];
    if (d.feathers.includes(S.id)) return false;
    const where = state.addLoot ? state.addLoot({ speciesId: featherId(S.id), name: F.name, length: 0.3, weight: 0.01, loot: true }) : null;
    if (!where) { say('Your bag is full', 'Make room for the feather and come back for it.'); return false; }
    d.feathers.push(S.id); props.find((q) => q.S === S).feather.visible = false;
    say(`${F.name} found`, `${F.text} ${RULES[4]}`);
    state.emit('change'); if (state.save) state.save();
    return true;
  }

  // ---- the picture (birding.js setNestHook, called by wildlife.js before the picture is kept): where you stood decides
  let lastJudge = null;
  function judge(best, cam) {
    const id = best.extra && best.extra.bird ? best.extra.bird : best.key.slice(5), p = player.position;
    const S = siteFor(id, p.x, p.z); if (!S) return;
    const where = standing(S, p.x, p.z), L = live[S.id], atNest = !!(L && L.agent && L.agent.perch === L.nest && L.agent.st === 'idle');
    const sc = best.score, before = sc.stars;
    if (where === 'close') {
      sc.stars = closeStars(sc.stars); sc.total = Math.min(sc.total, [0, 12, 30, 50, 70, 85][sc.stars]);
      sc.words = ['too close: the bird left its nest because of you'];
      const d = D(); d.disturbed++;
      say('Too close to the nest', RULES[1]);
    } else if (where === 'view' && atNest && !night()) {
      const W = scoreFn;
      const re = W ? W({ cx: best.cx, cy: best.cy, size: best.size, cut: best.cut, dist: NESTS.lens, length: 1, under: false, behaviour: best.beh, rarity: best.rarity }) : null;
      if (re && re.total > sc.total) { sc.total = re.total; sc.stars = re.stars; sc.framing = re.framing; sc.distance = re.distance; sc.words = ['from the hide, with the long lens', ...re.words.filter((w) => w !== 'too far off')]; }
      const d = D(), first = !(d.photo[S.id] > 0);
      d.photo[S.id] = Math.max(d.photo[S.id] | 0, sc.stars);
      if (sc.stars >= NESTS.payStars && !d.paidFor.includes(S.id)) {
        d.paidFor.push(S.id);
        const paid = wildlife && wildlife.payResearch ? wildlife.payResearch(NESTS.pay, `Dr Quayle: a picture of ${S.name} on ${S.place} from ${S.viewName}`, 'bird:' + S.bird) : 0;
        d.paid += paid | 0;
      }
      if (first && NOTES[S.id]) say('Dr Quayle\'s notes', NOTES[S.id]);
    } else if (where === 'view' && night()) say('Too dark for a picture', RULES[3]);
    lastJudge = { site: S.id, where, atNest, before, after: sc.stars };
    state.emit('change');
  }
  if (birding && birding.setNestHook) birding.setNestHook(judge);

  // ---- per frame: show the near sites; going near a nest brings the rules
  let slowT = 0, inside = null, eggSaid = null;
  function update(dt) {
    if ((slowT -= dt) > 0) return;
    slowT = 0.4;
    const p = player.mode === 'helm' && player.position ? player.position : player.position;
    let nowIn = null;
    for (const P of props) {
      const S = P.S, dn = Math.hypot(p.x - S.nest.x, p.z - S.nest.z);
      P.grp.visible = dn < 700;
      P.feather.visible = P.grp.visible && !D().feathers.includes(S.id);
      if (player.mode === 'walk' && dn < S.R) nowIn = S;
      if (player.mode === 'walk' && dn < NESTS.eggR && eggSaid !== S.id) { eggSaid = S.id; say('Leave the nest be', RULES[5]); }
      if (eggSaid === S.id && dn > S.R) eggSaid = null;
    }
    if (nowIn && inside !== nowIn) { D().disturbed++; say('You are inside the nesting boundary', RULES[1]); }
    inside = nowIn;
  }

  return {
    update, data: D, judge, sites: NESTS.sites, live,
    get last() { return lastJudge; },
    debug: { props, climb: (id, up) => climb(SITE_BY[id], up), pick: (id) => pickFeather(SITE_BY[id]) },
  };
}

// ---- the props of a site: one geometry with vertex colours
function buildProps(S, G) {
  const parts = [], col = new THREE.Color();
  const add = (geo, x, y, z, yaw, c, rx = 0) => {
    const g = geo.toNonIndexed ? (geo.index ? geo.toNonIndexed() : geo) : geo; const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, yaw, 0)).setPosition(x, y, z); g.applyMatrix4(m);
    col.set(c); const n = g.attributes.position.count, cs = new Float32Array(n * 3); for (let i = 0; i < n; i++) { cs[i * 3] = col.r; cs[i * 3 + 1] = col.g; cs[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(cs, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); parts.push(g);
  };
  const box = (x, y, z, sx, sy, sz, yaw, c) => add(new THREE.BoxGeometry(sx, sy, sz), x, y, z, yaw, c);
  const cyl = (x, y, z, r0, r1, h, c, n = 6) => add(new THREE.CylinderGeometry(r0, r1, h, n), x, y + h / 2, z, 0, c);
  const N = S.nest, ny = G(N.x, N.z), V = S.view, vy = G(V.x, V.z), face = Math.atan2(N.x - V.x, N.z - V.z);
  // what the nest is on
  if (S.id === 'osprey') {   // a dead tree: a grey trunk and a few bare limbs
    cyl(N.x, ny - 0.3, N.z, 0.16, 0.3, S.tree + 0.3, '#8d877c', 7);
    for (const [a, h, l] of [[0.6, 4.2, 1.6], [2.4, 5.1, 1.3], [4.2, 3.4, 1.8], [5.4, 6.0, 1.0]]) {
      const g = new THREE.CylinderGeometry(0.05, 0.08, l, 5).translate(0, l / 2, 0); g.rotateZ(-0.9); g.rotateY(a); add(g, N.x, ny + h, N.z, 0, '#8d877c');
    }
  } else if (S.tree) {   // a shrub or tree: a short trunk and a round crown of leaves the nest sits on
    cyl(N.x, ny - 0.2, N.z, 0.1, 0.16, S.tree * 0.7, '#5b4632', 6);
    for (const [ox, oz, r] of [[0, 0, S.tree * 0.42], [0.7, 0.3, S.tree * 0.3], [-0.6, -0.4, S.tree * 0.32]]) add(new THREE.IcosahedronGeometry(r, 0), N.x + ox, ny + S.tree * 0.72, N.z + oz, 0, '#3f6a34');
  }
  // the viewing place
  const fx = Math.sin(face), fz = Math.cos(face), sx = fz, sz = -fx;
  if (S.look === 'bench') {
    box(V.x - fx * 0.6, vy + 0.45, V.z - fz * 0.6, 1.8, 0.08, 0.42, face, '#8a6a46');
    for (const s of [-0.75, 0.75]) box(V.x - fx * 0.6 + sx * s, vy + 0.21, V.z - fz * 0.6 + sz * s, 0.08, 0.45, 0.36, face, '#6b5033');
  } else if (S.look === 'ledge') {   // a fence along the edge in front of you
    box(V.x + fx * 1.2, vy + 0.95, V.z + fz * 1.2, 3.2, 0.07, 0.07, face, '#6b5033');
    for (const s of [-1.5, 0, 1.5]) box(V.x + fx * 1.2 + sx * s, vy + 0.5, V.z + fz * 1.2 + sz * s, 0.09, 1.0, 0.09, face, '#5a4128');
  } else {   // a screen of boards with a slit at eye height; the hide has a roof and sides too
    const H = 2.1, W = 3.0, cx = V.x + fx * 0.9, cz = V.z + fz * 0.9;
    // boards on rails (they were two blank panels that read as an empty notice board): ends that do not line up, a gap here and there, every board its own shade
    const TONE = ['#7a6040', '#846a48', '#6e5638', '#8a7254', '#75603f'], n = 15, bw = W / n, at = (u, w) => [cx + sx * u + fx * w, cz + sz * u + fz * w];
    for (let i = 0; i < n; i++) {
      const u = -W / 2 + (i + 0.5) * bw, h = (k) => { const q = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return q - Math.floor(q); }, [px, pz] = at(u, 0), lo = 0.05 + 0.09 * h(1), hi = 2.06 + 0.12 * h(2), c = TONE[Math.floor(h(3) * 5)];
      box(px, vy + (lo + 1.4) / 2, pz, bw - 0.012 - 0.012 * h(4), 1.4 - lo, 0.03, face, c); box(px, vy + (1.6 + hi) / 2, pz, bw - 0.012 - 0.012 * h(5), hi - 1.6, 0.03, face, c);
    }
    for (const w of [-0.035, 0.035]) for (const y of [0.32, 1.3, 1.68, 1.96]) { const [px, pz] = at(0, w); box(px, vy + y, pz, W, 0.08, 0.04, face, '#5f4a2f'); }
    { const [px, pz] = at(0, -0.12); box(px, vy + 1.38, pz, W - 0.14, 0.035, 0.2, face, '#8a7254'); }   // a ledge under the slit to rest the elbows on
    for (const s of [-W / 2, W / 2]) box(cx + sx * s, vy + H / 2, cz + sz * s, 0.12, H, 0.12, face, '#5a4128');
    if (S.look === 'hide') {
      box(V.x - fx * 0.3, vy + H + 0.05, V.z - fz * 0.3, W + 0.3, 0.08, 2.6, face, '#6a5a3a');
      for (const s of [-W / 2, W / 2]) box(V.x - fx * 0.3 + sx * s, vy + H / 2, V.z - fz * 0.3 + sz * s, 0.08, H, 2.4, face, '#7a6040');
    }
  }
  // the boundary: a rope on short posts on the way in (the draft's rope at the foot of the slope)
  const bx = N.x + (V.x - N.x) / Math.hypot(V.x - N.x, V.z - N.z) * S.R, bz = N.z + (V.z - N.z) / Math.hypot(V.x - N.x, V.z - N.z) * S.R;
  for (const s of [-2, 0, 2]) { const px = bx + sx * s, pz = bz + sz * s; box(px, G(px, pz) + 0.4, pz, 0.08, 0.8, 0.08, face, '#5a4128'); }
  box(bx, G(bx, bz) + 0.72, bz, 4.1, 0.03, 0.03, face, '#c9b48a');
  // a marker post at the foot of the path
  if (Math.hypot(S.foot.x - V.x, S.foot.z - V.z) > 4) { const fy = G(S.foot.x, S.foot.z); box(S.foot.x, fy + 0.6, S.foot.z, 0.1, 1.2, 0.1, 0, '#5a4128'); box(S.foot.x, fy + 1.15, S.foot.z, 0.42, 0.24, 0.04, face, '#e9e1cc'); }
  let n = 0; for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3); let o = 0;
  for (const p of parts) { if (!p.attributes.normal) p.computeVertexNormals(); pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); cl.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.computeBoundingSphere(); return g;
}
