// Tidewright: rare parts (Phase 7, agent gear; draft docs/drafts/phase7-rare-parts-used-boats.md). Special versions of parts the
// shipyard already has, found or earned and never sold: raised from four wrecks, given by Whalebone once it knows you, and won at the
// Gullhaven contest. Each is a little better at one thing and pays for it with a small trade-off.
//
//   part         slot   is a rare level of    where it comes from                                  what it does / what it costs
//   sheathing    hull   copper (sheathing)    the wreck of the White Wake, 18 m off Whalebone      hull wear builds 12% slower / hull repairs cost 10% more
//   keelshoe     hull   keel                  Whalebone's boatyard, once Whalebone knows you       slips sideways 8% less than the deep keel / turns 6% slower
//   vane         rig    vane (steering)       the wreck of the Saltern, 14 m below the Lantern Cays   steers 10% harder to the wind / damped 10% less, so it settles more slowly
//   longwinch    rig    winch                 the wreck of the White Thread, 16 m off Emberpeak    the anchor comes home 12% faster / sheets move 10% slower than two-speed winches
//   baitwell     work   livewell              the wreck of the Brine Jar, on the bar outside the Tangle Isles   as the livewell; bites 12% sooner while she moves slowly / no gain at rest, a 10% smaller fish hold
//   swivel       deck   rods                  the Gullhaven contest: release a fish of 8 kg or more on contest day   big fish tire 45% sooner / gathers way 3% slower
//
// The draft's stone anchor, woven sail patch, bone line guide, clipped chart board and hooded cabin lamp are not built: the game
// has no anchor, seam, handline-wear, plotting or lamp-oil system to hang them on, and the draft's two Tavari wrecks only carry those.
// The draft's storm trysail is not built either: the only sail part is parts2.js's storm locker, and rare parts stay off parts2.js's
// own parts (its effects read the fitted level straight from its tables, so a rare level there would need hooks in that file too).
// So the bait well is a livewell and the contest prize sits on the rods.
//
// How a rare part is stored. It has the level number after its part's own levels (a keel has three, so the keel shoe is level 4),
// but it is not put in UPGRADES[key].levels: that list stays the ladder for sale, which other code and tests walk. shipyard.js reads
// any level through levelOf(k, lv) and clamps to maxLv(k). So the co-op string (shipyard.js encodeYard: one character per part from
// the CODE alphabet) carries it with no change of format, and a save keeps it like any other part. Two numbers say how the rest of the game reads it:
//   as    the level it is drawn as (ship.js and parts2.js draw levels 1..3; specOf hands them drawUp(up))
//   eff   the level its plain effects count as (shipyard.js applyTune, the vane's compass, the self-tailing winches, parts2.js effects)
// and rareTune adds its own difference on top. parts2.js's parts get none (see above), so its own rare levels (the contest chair,
// the admiral's weather station) and its effects are untouched.
//
// Hooks (all small):
//   shipyard.js  rareLevelsInto(UPGRADES); levelOf / maxLv where it named or clamped a level; specOf -> drawUp; applyTune -> effUp + rareTune; up() and the winches -> effLv;
//                fitProblem asks rareFits and lets a rare part and a sold one replace each other; yardHooks.repairK (sheathing);
//                yardPanels (the Fitting tab's card of rare parts)
//   index.html   createRareParts({ ... }) after parts2, ownership and travel (it wraps boat.fightTire, boat.biteQuiet, pilot.steer,
//                yard.addWear and state.stat)
// Saved in state.g.rare = { v: 1, got: { rid: day }, rel: { day: kg } } (got: found or earned, once each; rel: the biggest fish
// released in the contest water on a day). A save without it has found nothing.
import * as THREE from 'three';
import { makeToonMaterial } from './shared.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ───────────────────────────── Numbers (one table, for tuning) ─────────────────────────────
export const RARE_TUNE = {
  sheathing: { wear: 0.88, repair: 1.1 },          // hull wear points times this; hull repair price times this
  keelshoe: { lee: 0.92, turn: 0.94 },             // on top of the deep keel
  vane: { gain: 1.1, damp: 0.9 },                  // the vane's steering rule (travel.js TRAVEL.vane) times these
  longwinch: { anchor: 1.12, sheet: 0.9 },         // anchor hauls this much faster; sheets at this share of the two-speed winches
  baitwell: { wait: 0.88, min: 0.6, max: 3.0, hold: 0.9 },   // the wait for a bite times `wait` while |speed| is min..max m/s; fish hold times `hold`
  swivel: { tire: 0.55, minKg: 8, acc: 0.97, relKg: 8 },     // big fish (minKg+) tire in this share of the time; relKg: the released fish that wins it
  sites: { show: 320, reach: 2.6 },                // m from a wreck site it is drawn; m a diver must be from the part to raise it
};

// The parts. value: what it would be worth (the labour fee to fit it is 25 coins and 4% of this, as for any part).
export const RARE = [
  { rid: 'sheathing', key: 'copper', as: 1, eff: 1, value: 3000, name: 'Overlapped copper sheathing',
    fits: ['cutter', 'smack', 'lugger', 'schooner', 'classic', 'junk', 'ketch', 'brig', 'barque'], from: { site: 'whitewake' },
    text: 'Sheets laid with a wide overlap and a close fastening pattern. As the copper sheathing, and hull wear builds 12% slower. Damaged sheets cost 10% more to patch.',
    hist: 'The White Wake carried spare sheets flat under her cabin floor.' },
  { rid: 'keelshoe', key: 'keel', as: 2, eff: 2, value: 3600, name: 'Deep keel shoe',
    fits: ['sloop', 'cutter', 'ketch'], from: { burgee: 'whalebone' },
    text: 'A long shoe on the deep keel. She slips sideways 8% less than with the deep keel alone, and turns 6% slower.',
    hist: 'The Whalebone boatwright drew it after watching the fishing boats slide sideways on the windward run home.' },
  { rid: 'vane', key: 'vane', as: 1, eff: 1, value: 2800, name: 'Balanced wind vane',
    fits: ['sloop', 'cutter', 'schooner', 'yacht', 'ketch'], from: { site: 'saltern' },
    text: 'A vane with a filed brass weight. It holds her 10% harder to the wind she is set to, and settles 10% more slowly after she is knocked off it.',
    hist: 'Saltern\'s skipper filed the weight until the vane moved in the evening breeze off Palm Ring.' },
  { rid: 'longwinch', key: 'winch', as: 1, eff: 1, value: 1600, name: 'Long-arm hand winch',
    fits: ['smack', 'lugger', 'schooner', 'classic', 'junk', 'ketch', 'brig', 'barque'], from: { site: 'whitethread' },
    text: 'A drum and pawl with a long handle. The anchor comes home 12% faster, and the sheets move 10% slower than with two-speed winches.',
    hist: 'The pearl crew fitted the longer handle when the winch began seeing more work than their oars.' },
  { rid: 'baitwell', key: 'livewell', as: 2, eff: 1, value: 3000, name: 'Flow-through bait well',
    fits: ['smack', 'lugger', 'ketch'], from: { site: 'brinejar' },
    text: 'A livewell with a grating and an inlet, so the sea runs through it. As the livewell, and bites come 12% sooner while she moves slowly under way, with no gain at rest. It takes 10% of the fish hold.',
    hist: 'Brine Jar\'s crew widened the grating after weed stopped the old inlet on the run home.' },
  { rid: 'swivel', key: 'rods', as: 3, eff: 3, value: 9000, name: 'Swivel rod mounts',
    fits: ['cutter', 'schooner', 'classic', 'smack', 'catamaran', 'ketch'], from: { contest: 'release' },
    text: 'The contest committee\'s prize for a big fish released alive: four rods and outriggers on bronze swivel mounts. Big fish tire 45% sooner. The heavy mounts make her gather way 3% slower.',
    hist: 'Demelza had the stops fitted after the first mount swung a rod against the rail.' },
];
export const RARE_BY_ID = Object.fromEntries(RARE.map((r) => [r.rid, r]));

// The wreck sites, placed on the sea bed at the depths the draft gives near the named islands (found with tests/gear/probe-sites.mjs
// and checked by tests/gear/browser.mjs). The Brine Jar lies on the bar where the Tangle Isles' shallows end (about 3 m): the
// isles' shelf drops from 3 to 4 m to 45 m within 100 m, with no ground at the draft's 11 m to lay a hull on. len: hull length, m.
export const WRECK_SITES = [
  { id: 'whitewake', name: 'White Wake', island: 'Whalebone', x: 239, z: 5365, depth: 17.6, ry: 0.9, len: 15, rid: 'sheathing', what: 'a copper-sheathed coastal schooner that struck the outer reef',
    raise: 'the spare sheathing bundle', beside: 'A carpenter\'s rule and a tally slate with the last load marked lie in the silt beside it.' },
  { id: 'saltern', name: 'Saltern', island: 'the Lantern Cays', x: 3747, z: -448, depth: 13.4, ry: 2.2, len: 11, rid: 'vane', what: 'a light supply cutter that lost her rudder in a blow',
    raise: 'the vane linkage and its brass weight', beside: 'A capped oil flask and a pair of brass chart clips lie under her stern.' },
  { id: 'whitethread', name: 'White Thread', island: 'Emberpeak', x: -1745, z: 806, depth: 16, ry: -0.6, len: 10, rid: 'longwinch', what: 'a pearl lugger that flooded through an opened seam',
    raise: 'the winch drum, its pawl and handle', beside: 'A brass measure and a coil of line lie in her deck locker.' },
  { id: 'brinejar', name: 'Brine Jar', island: 'the Tangle Isles', x: 1982, z: 2818, depth: 3.2, ry: 1.4, len: 12, rid: 'baitwell', what: 'a fishing smack caught broadside on a bar',
    raise: 'the bait-well grating and inlet', beside: 'A net needle and a marked float lie in her bilge.' },
];

// ───────────────────────────── Levels ─────────────────────────────
let LEVELS = null;   // shipyard.js UPGRADES, once rareLevelsInto has run
const ALT = {};      // part key -> its rare levels, in order: level U.levels.length + 1, + 2, ...
/** shipyard.js: give each rare part its level number, after its part's own levels (once). UPGRADES itself is not changed. */
export function rareLevelsInto(UPGRADES) {
  LEVELS = UPGRADES;
  for (const R of RARE) {
    const U = UPGRADES[R.key], A = ALT[R.key] || (ALT[R.key] = []); if (!U || A.some((L) => L.rid === R.rid)) continue;
    A.push({ name: R.name, price: R.value, rare: true, alt: true, rid: R.rid, as: R.as, eff: R.eff, text: R.text });
    R.lv = U.levels.length + A.length;
  }
  return UPGRADES;
}
/** The rare level lv of part k ({ name, price, rare, alt, rid, as, eff, text }), or null when lv is not a rare part. */
export const rareLevel = (k, lv) => { const U = LEVELS && LEVELS[k], A = ALT[k]; return (U && A && A[(lv | 0) - U.levels.length - 1]) || null; };
/** Any level of part k, for sale or rare (1-based), or null. */
export const levelOf = (k, lv) => (LEVELS && LEVELS[k] && LEVELS[k].levels[(lv | 0) - 1]) || rareLevel(k, lv);
/** The highest level part k can be at, its rare parts included. */
export const maxLv = (k) => (LEVELS && LEVELS[k] ? LEVELS[k].levels.length + (ALT[k] ? ALT[k].length : 0) : 0);
/** The rare part at level lv of part k, or null. */
export const altOf = (k, lv) => { const L = rareLevel(k, lv); return L ? RARE_BY_ID[L.rid] : null; };
/** The level a part at lv is drawn as / counts as for plain effects. */
export const drawLv = (k, lv) => { const R = altOf(k, lv); return R ? R.as : lv | 0; };
export const effLv = (k, lv) => { const R = altOf(k, lv); return R ? R.eff : lv | 0; };
/** up with every rare level put to the level it is drawn as / counts as (a new object; only rebuilt on a refit). */
export function drawUp(up) { const o = {}; for (const k in up) o[k] = drawLv(k, up[k]); return o; }
export function effUp(up) { const o = {}; for (const k in up) o[k] = effLv(k, up[k]); return o; }
/** The level of rare part rid (1-based), or 0 before rareLevelsInto. */
export const rareLv = (rid) => (RARE_BY_ID[rid] && RARE_BY_ID[rid].lv) | 0;
/** Is rare part rid fitted in this up set? */
export const hasRare = (up, rid) => { const R = RARE_BY_ID[rid]; return !!(R && up && (up[R.key] | 0) === R.lv && R.lv); };
/** Can part k at level lv go on the boat with this id (only rare levels have their own list)? */
export const rareFits = (id, k, lv) => { const R = altOf(k, lv); return !R || R.fits.includes(id); };
/** shipyard.js applyTune, after the plain numbers: each rare part's own difference. */
export function rareTune(T, up) {
  if (!up) return;
  if (hasRare(up, 'keelshoe')) { T.lee *= RARE_TUNE.keelshoe.lee; T.turn *= RARE_TUNE.keelshoe.turn; }
  if (hasRare(up, 'longwinch')) { T.anchorK *= RARE_TUNE.longwinch.anchor; T.sheetRate *= RARE_TUNE.longwinch.sheet; }
  if (hasRare(up, 'swivel')) T.acc *= RARE_TUNE.swivel.acc;
}
/** Where a rare part comes from, in a sentence (the shipyard card). */
export function whereText(R) {
  const f = R.from;
  if (f.site) { const S = WRECK_SITES.find((s) => s.id === f.site); return `In the wreck of the ${S.name}, ${Math.round(S.depth)} m down off ${S.island}.`; }
  if (f.burgee === 'whalebone') return 'A gift from the Whalebone boatyard once the island knows you: find it and every hidden place in its waters.';
  if (f.contest) return `The Gullhaven contest committee gives it for a fish of ${RARE_TUNE.swivel.relKg} kg or more released alive in the contest water on contest day.`;
  return '';
}
export function cleanRare(r) {
  const out = { v: 1, got: {}, rel: {} };
  if (r && typeof r === 'object') {
    if (r.got && typeof r.got === 'object') for (const k of Object.keys(r.got)) if (RARE_BY_ID[k]) out.got[k] = Math.max(1, r.got[k] | 0);
    if (r.rel && typeof r.rel === 'object') for (const k of Object.keys(r.rel).slice(-8)) { const v = +r.rel[k]; if (/^\d{1,6}$/.test(k) && Number.isFinite(v) && v > 0) out.rel[k] = Math.round(v * 10) / 10; }
  }
  return out;
}

// ───────────────────────────── At sea and in the shipyard ─────────────────────────────
/** createRareParts({ state, boat, yard, player, scene?, world?, events?, travelVane?, yardHooks?, yardPanels?, tiers }) -> api.
 *  tiers: shipyard.js TIERS (passed in, so this file never imports shipyard.js, which imports it). */
export function createRareParts({ state, boat, yard, player = null, scene = null, world = null, events = null, travelVane = null, yardHooks = null, yardPanels = null, tiers = [] } = {}) {
  const say = (text) => { if (player && player.say) player.say(text); else if (state.emit) state.emit('message', text); };
  const D = () => { if (!state.g.rare || state.g.rare.v !== 1) state.g.rare = cleanRare(state.g.rare); return state.g.rare; };
  if (state.on) state.on('load', () => { state.g.rare = cleanRare(state.g.rare); refreshSites(); });
  const Y = () => yard.record;
  const mine = () => yard.shown === yard.record;
  const sailed = (rid) => mine() && hasRare(Y().up, rid);
  const aboard = () => !player || player.mode === 'helm' || player.mode === 'crew';

  // ── grant: into the shipyard's storage, once each ──
  function grant(rid, why) {
    const R = RARE_BY_ID[rid], G = D(); if (!R || G.got[rid] || !R.lv) return false;
    G.got[rid] = state.g.day || 1;
    Y().store.push({ k: R.key, lv: R.lv });
    say(`${why} The ${R.name.toLowerCase()} is waiting in the shipyard's storage: fit it in the Fitting tab.`);
    if (state.emit) state.emit('change');
    if (state.save) state.save();
    return true;
  }
  /** usedboats.js: a second-hand boat came with this part fitted; count it as found. */
  const markGot = (rid) => { const G = D(); if (RARE_BY_ID[rid] && !G.got[rid]) G.got[rid] = state.g.day || 1; };

  // ── effects that are not in boat.tune ──
  // the swivel rod mounts: big fish tire sooner (fishing.js multiplies a new fight's tire time by boat.fightTire)
  const tire0 = boat.fightTire;
  boat.fightTire = (kg) => (sailed('swivel') && kg >= RARE_TUNE.swivel.minKg ? RARE_TUNE.swivel.tire : tire0 ? tire0(kg) : 1);
  // the flow-through bait well: sooner while she moves slowly under way (parts2.js gives it nothing at rest: eff 0)
  const quiet0 = boat.biteQuiet;
  boat.biteQuiet = (x, z) => {
    const q = quiet0 ? quiet0(x, z) : 1, B = RARE_TUNE.baitwell;
    if (!sailed('baitwell') || !aboard() || boat.anchored) return q;
    const v = Math.abs(boat.speed || 0);
    return v >= B.min && v <= B.max ? q * B.wait : q;
  };
  // ...and it takes a share of the fish hold (shipyard.js scales holdKg by the hull before this)
  const stat0 = state.stat;
  state.stat = (name) => { const v = stat0(name); return name === 'holdKg' && hasRare(Y().up, 'baitwell') ? Math.round(v * RARE_TUNE.baitwell.hold) : v; };
  // the copper sheathing: hull wear builds slower (damage.js adds wear through yard.addWear), and costs more to patch
  const addWear0 = yard.addWear;
  if (addWear0) yard.addWear = (part, points = 1, why = '') => addWear0(part, part === 'hull' && hasRare(Y().up, 'sheathing') && points > 0 ? points * RARE_TUNE.sheathing.wear : points, why);
  if (yardHooks) { const k0 = yardHooks.repairK; yardHooks.repairK = (t, q) => (k0 ? k0(t, q) : 1) * (q === 'hull' && Y().fleet[t] && hasRare(Y().fleet[t].up, 'sheathing') ? RARE_TUNE.sheathing.repair : 1); }
  // the balanced vane: travel.js's rule with a harder pull and less damping
  const pilot = yard.pilot;
  if (pilot && travelVane) {
    const steer0 = pilot.steer;
    pilot.steer = (b, p) => {
      if (!sailed('vane')) return steer0 ? steer0(b, p) : 0;
      const V = travelVane, W = RARE_TUNE.vane;
      if (!p.compass && !(b.aws >= V.slackAws)) return 0;
      const a = p.compass ? p.hdg - b.heading : b.twa - p.twa, err = Math.atan2(Math.sin(a), Math.cos(a));
      return clamp(V.gain * W.gain * err - V.damp * W.damp * b.yawRate, -1, 1);
    };
  }

  // ── reputation: an island's burgee (ownership.js) brings its gift ──
  let burgT = 0;
  function checkBurgees() {
    const own = yard.own; if (!own || !own.burgees) return;
    const B = own.burgees();
    if (B.includes('whalebone')) grant('keelshoe', 'The Whalebone boatyard sends word: the boatwright has made you a keel shoe.');
  }
  // ── the contest: a big fish released in the contest water on contest day ──
  const contestAt = (x, z) => (events && events.inEvent ? events.inEvent(x, z, 'contest') : null);
  const onRelease = (item) => {
    const kg = item && +item.weight; if (!(kg >= RARE_TUNE.swivel.relKg)) return;
    const p = player ? player.position : boat.position; if (!contestAt(p.x, p.z)) return;
    const G = D(), day = String(state.g.day | 0); G.rel[day] = Math.max(G.rel[day] || 0, Math.round(kg * 10) / 10);
  };
  if (state.on) { state.on('released', onRelease); }
  if (events && events.on) events.on((type, e) => {
    if (type !== 'contest' || !e || !e.event) return;
    const kg = D().rel[String(e.event.day | 0)] || D().rel[String(state.g.day | 0)] || 0;
    if (kg >= RARE_TUNE.swivel.relKg) grant('swivel', `The contest committee thanks you for the ${kg} kg fish you let go: a set of swivel rod mounts.`);
  });

  // ── the wreck sites: a broken hull on the sea bed, and the part to raise ──
  const sites = [];
  const siteGroup = scene ? new THREE.Group() : null;
  if (siteGroup) { siteGroup.name = 'tw-rare-sites'; scene.add(siteGroup); }
  function buildSite(S) {
    const y = world && world.groundAt ? world.groundAt(S.x, S.z) : -S.depth;
    const mesh = new THREE.Mesh(siteGeometry(S, world), siteMat());
    mesh.position.set(S.x, 0, S.z); mesh.visible = false; mesh.name = 'tw-rare-' + S.id;
    const glint = new THREE.Mesh(glintGeometry(), glintMat());
    const gx = S.x + Math.sin(S.ry) * S.len * 0.15, gz = S.z + Math.cos(S.ry) * S.len * 0.15;
    const gy = (world && world.groundAt ? world.groundAt(gx, gz) : y) + 0.25;
    glint.position.set(gx, gy, gz); glint.visible = false; glint.name = 'tw-rare-part-' + S.id;
    if (siteGroup) { siteGroup.add(mesh); siteGroup.add(glint); }
    return { S, mesh, glint, px: gx, py: gy, pz: gz };
  }
  if (scene) for (const S of WRECK_SITES) sites.push(buildSite(S));
  function refreshSites() { for (const s of sites) s.taken = !!D().got[s.S.rid]; }
  refreshSites();
  let nearSite = null;
  function nearest() {
    if (!player || (player.mode !== 'dive' && player.mode !== 'swim')) return null;
    const p = player.position;
    for (const s of sites) if (!s.taken && Math.hypot(p.x - s.px, (p.y - s.py) * 0.8, p.z - s.pz) < RARE_TUNE.sites.reach) return s;
    return null;
  }
  function raise(s) {
    const S = s.S, R = RARE_BY_ID[S.rid];
    if (D().got[S.rid]) { s.taken = true; return false; }
    const ok = grant(S.rid, `You raise ${S.raise} from the ${S.name}. ${S.beside}`);
    s.taken = true;
    if (ok && state.emit) state.emit('rare-found', { site: S.id, rid: R.rid });
    return ok;
  }
  if (player) hookInteract(player, {   // E under water at a site: raise the part (in front of the other hooks, as discs.js does)
    interact: () => { if (!nearSite) return false; raise(nearSite); nearSite = null; return true; },
    near: () => { if (nearSite) player.prompt = `E raise ${nearSite.S.raise} from the ${nearSite.S.name}`; },
  });

  // ── the Fitting tab: every rare part, found or where to look ──
  if (yardPanels) yardPanels.push({ tab: 'fitting', render(ctx) {
    const G = D();
    let h = '<div class="twy-card twy-wide"><div class="twy-cardhead"><div><b>Rare parts</b><small>Found or earned, never sold. A rare part does one thing better than the best for sale, and costs a little for it.</small></div></div><div class="twy-rare">';
    for (const R of RARE) {
      const got = G.got[R.rid], fits = R.fits.map((id) => (tiers.find((T) => T.id === id) || { name: id }).name.toLowerCase());
      h += `<div class="twy-part"><div class="nm"><b>${ctx.esc(R.name)}</b><small>${got ? `Found on day ${got}. ${ctx.esc(R.hist)}` : ctx.esc(whereText(R))}</small><small>${ctx.esc(R.text)} Fits the ${ctx.esc(listText(fits))}.</small></div></div>`;
    }
    return h + '</div></div>';
  }, act: () => null });

  function update(dt) {
    if ((burgT -= dt) <= 0) { burgT = 5; checkBurgees(); }
    if (!sites.length) return;
    const c = player ? player.position : boat.position;
    for (const s of sites) {
      const d = Math.hypot(c.x - s.S.x, c.z - s.S.z), show = d < RARE_TUNE.sites.show;
      if (s.mesh.visible !== show) s.mesh.visible = show;
      const g = show && !s.taken; if (s.glint.visible !== g) s.glint.visible = g;
      if (g) s.glint.rotation.y += dt * 0.8;
    }
    nearSite = nearest();
  }

  const api = { update, grant, markGot, sites, raise, get record() { return D(); }, checkBurgees, debug: { contestAt } };
  if (typeof window !== 'undefined' && window.__tw) window.__tw.rare = api;
  return api;
}
// Chain in front of whatever answers E and sets the prompt (the wrapping of discs.js / critters.js: a hook installed with a getter
// and a setter, as cabins.js does, keeps working).
function hookInteract(player, { interact, near }) {
  for (const [key, mine] of [['onInteract', interact], ['onNear', near]]) {
    const prev = Object.getOwnPropertyDescriptor(player, key);
    let other = prev && !prev.get ? prev.value : null;
    const inner = () => (prev && prev.get ? prev.get() : other);
    const fn = key === 'onInteract' ? (t) => mine(t) || (inner() ? inner()(t) : false) : () => { const f = inner(); if (f) f(); mine(); };
    Object.defineProperty(player, key, { configurable: true, get: () => fn, set: (f) => { if (prev && prev.set) prev.set(f); else other = f; } });
  }
}
const listText = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// ───────────────────────────── The wreck sites' look ─────────────────────────────
let MAT = null, GMAT = null;
const siteMat = () => MAT || (MAT = makeToonMaterial({ vertexColors: true }));
const glintMat = () => GMAT || (GMAT = makeToonMaterial({ color: '#d79a55' }));
const glintGeometry = () => new THREE.OctahedronGeometry(0.22, 0);
/** A broken wooden hull on the sea bed, in boat space turned ry about the site: keel, ribs standing up out of the sand, a few
 *  planks still on, the stump of a mast and a fallen spar. One vertex-coloured mesh, a few hundred triangles. y follows the bed. */
export function siteGeometry(S, world = null) {
  const parts = [], col = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const ry = S.ry, cs = Math.cos(ry), sn = Math.sin(ry);
  const ground = (lx, lz) => (world && world.groundAt ? world.groundAt(S.x + lx * cs + lz * sn, S.z - lx * sn + lz * cs) : -S.depth);
  const add = (g, c, lx, ly, lz, rx = 0, ryy = 0, rz = 0) => {
    const wx = lx * cs + lz * sn, wz = -lx * sn + lz * cs;
    e.set(rx, ry + ryy, rz); q.setFromEuler(e); m.compose(new THREE.Vector3(wx, ground(lx, lz) + ly, wz), q, new THREE.Vector3(1, 1, 1));
    const n = g.index ? g.toNonIndexed() : g; n.applyMatrix4(m);
    col.set(c); const cs2 = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < cs2.length; i += 3) { cs2[i] = col.r; cs2[i + 1] = col.g; cs2[i + 2] = col.b; }
    n.setAttribute('color', new THREE.BufferAttribute(cs2, 3)); n.deleteAttribute('uv'); parts.push(n);
  };
  const L = S.len, WOOD = '#5d4a36', WOOD2 = '#6e5940', DARK = '#3f3428', WEED = '#4f6b45';
  add(new THREE.BoxGeometry(0.35, 0.4, L), DARK, 0, 0.05, 0, 0.02, 0, 0.12);   // the keel, half buried
  const n = Math.max(6, Math.round(L / 1.5));
  for (let i = 0; i < n; i++) {
    const z = -L / 2 + 0.8 + (L - 1.6) * i / (n - 1), w = 1.1 + 1.1 * Math.sin(Math.PI * (i + 0.5) / n), h = 0.9 + 0.7 * Math.sin(Math.PI * (i + 0.5) / n);
    for (const sx of [1, -1]) {
      const broken = ((i * 7 + (sx > 0 ? 3 : 0)) % 5) === 0;   // a few ribs gone at the turn of the bilge
      const hh = broken ? h * 0.45 : h;
      add(new THREE.BoxGeometry(0.14, hh, 0.16), i % 2 ? WOOD : WOOD2, sx * (w * 0.55), hh / 2 - 0.1, z, 0, 0, sx * -0.35);
    }
  }
  for (const [sx, y, a, b] of [[1, 0.35, -0.3, 0.25], [-1, 0.3, -0.42, 0.1], [1, 0.75, -0.2, 0.05]]) {   // planks still fastened on one side
    add(new THREE.BoxGeometry(0.06, 0.22, L * (b - a + 0.5)), WOOD2, sx * (1.0 + y * 0.4), y, L * (a + b) / 2, 0, 0, sx * -0.3);
  }
  add(new THREE.CylinderGeometry(0.14, 0.16, 1.4, 7), DARK, 0, 0.6, L * 0.18);   // the mast stump
  add(new THREE.CylinderGeometry(0.09, 0.11, L * 0.55, 6), WOOD, 1.6, 0.15, L * 0.05, Math.PI / 2, 0.35, 0);   // a fallen spar
  for (const [x, z] of [[0.4, -0.3], [-0.6, 0.25], [0.9, 0.1]]) add(new THREE.ConeGeometry(0.18, 0.7, 5), WEED, x, 0.3, L * z);   // weed on her
  // merge
  let count = 0; for (const p of parts) count += p.attributes.position.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), cl = new Float32Array(count * 3);
  let o = 0; for (const p of parts) { pos.set(p.attributes.position.array, o * 3); nor.set(p.attributes.normal.array, o * 3); cl.set(p.attributes.color.array, o * 3); o += p.attributes.position.count; p.dispose(); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  g.computeBoundingSphere();
  return g;
}
