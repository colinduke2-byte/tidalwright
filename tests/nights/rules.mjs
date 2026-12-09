// Night fishing, cliff diving and nest climbing rules with no page (agent nights, Phase 7).
// Prints PASS or FAIL per check and exits 1 on a failure.
//   node tests/nights/rules.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const NF = await import('../../nightfish.js');
const CD = await import('../../cliffdive.js');
const NC = await import('../../nestclimb.js');
const FI = await import('../../fishing.js');
const NETS = await import('../../nets.js');
const { BIRD_BY_ID } = await import('../../birds.js');
const BD = await import('../../birding.js');
const { LOOT_PRICES } = await import('../../catch.js');
const { readFileSync } = await import('node:fs');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const plain = (t) => typeof t === 'string' && /^[A-Z0-9"'].*[.]$/.test(t) && !t.includes('!');
const TAU = Math.PI * 2;

// ================================================================= night fishing
const { NIGHT } = NF;
ok('three lamps, the oil lamp free with the dip net, each better one wider and faster', NIGHT.order.join() === 'oil,storm,reflector' && NIGHT.lamps.oil.price === 0
  && NIGHT.order.every((id, i) => i === 0 || (NIGHT.lamps[id].r > NIGHT.lamps[NIGHT.order[i - 1]].r && NIGHT.lamps[id].draw > NIGHT.lamps[NIGHT.order[i - 1]].draw && NIGHT.lamps[id].price > NIGHT.lamps[NIGHT.order[i - 1]].price)));
ok('the oil lamp is the dip net\'s: same pool radius as nets.js and the same night hours as tackle.js', NIGHT.lamps.oil.r === NETS.NET_TUNE.lampR && NIGHT.hours.join() === '19.5,5');
ok('lamp texts are plain sentences', NIGHT.order.every((id) => plain(NIGHT.lamps[id].text)));
ok('night hours wrap past midnight', NF.isNightHour(22) && NF.isNightHour(2) && !NF.isNightHour(12) && !NF.isNightHour(5.5) && NF.isNightHour(19.5));
ok('a full moon slows the draw; a new moon does not', NF.drawRate('oil', 0) === 1 && Math.abs(NF.drawRate('oil', 1) - (1 - NIGHT.moonDim)) < 1e-9 && NF.drawRate('reflector', 0) > NF.drawRate('storm', 0));
ok('moon lit share: 0 at new, 1 at full', Math.abs(NF.moonLit(0)) < 1e-9 && Math.abs(NF.moonLit(0.5) - 1) < 1e-9);
{ let mono = true, prevB = -1, prevP = -1, predEarly = 0;
  for (let s = 0; s <= 200; s += 1) { const b = NF.baitLevel(s), p = NF.predLevel(s); if (b < prevB || p < prevP) mono = false; prevB = b; prevP = p; if (s < NIGHT.gather.pred && p > 0) predEarly++; }
  ok('bait gathers first and only then the predators come; both only grow with time', mono && predEarly === 0 && NF.baitLevel(NIGHT.gather.bait) === 1 && NF.predLevel(NIGHT.gather.full) === 1); }
ok('the oil lamp blows out in a strong wind and in rain; the storm lantern does not', NF.lampOut('oil', 12, 0) !== '' && NF.lampOut('oil', 3, 0.8) !== '' && NF.lampOut('storm', 12, 0.8) === '' && NF.lampOut('oil', 3, 0) === '' && NF.lampOut('storm', 20, 0) !== '');
ok('the light falls off to nothing at reach x the pool radius', NF.lightAt(0, 3) === 1 && NF.lightAt(3 * NIGHT.reach, 3) === 0 && NF.lightAt(3, 3) > 0 && NF.lightAt(3, 3) < 1);
ok('predators bite far more under a working light; squid more with bait in; other fish unchanged; nothing outside the light',
  NF.biteMul('swordfish', 1, 1, 1) === 1 + NIGHT.predK && NF.biteMul('reefsquid', 1, 1, 0) === 1 + NIGHT.baitK && NF.biteMul('bluetang', 1, 1, 1) === 1 && NF.biteMul('swordfish', 0, 1, 1) === 1);
ok('bites come sooner under the light', NF.waitMul(1, 1, 1) === NIGHT.wait && NF.waitMul(0, 1, 1) === 1 && NF.waitMul(1, 1, 0) < 1);
ok('the best lamp owned is used', NF.bestLamp(['oil']) === 'oil' && NF.bestLamp(['reflector', 'oil']) === 'reflector' && NF.bestLamp([]) === null);
{ const g = {}; const d = NF.nightData(g); const g2 = { nightfish: { owned: ['storm', 'lantern-of-nothing'], nights: 'x' } }; const d2 = NF.nightData(g2);
  ok('an old save gets a night fishing record; unknown lamps are dropped', g.nightfish === d && d.owned.length === 0 && d.nights === 0 && d2.owned.join() === 'storm' && d2.nights === 0); }
const rod = new Set(FI.rodSpecies().map((s) => s.id));
ok('every predator and bait of the light is a fish you can catch on the rod', [...NIGHT.predators, ...NIGHT.bait].every((id) => rod.has(id)), [...NIGHT.predators, ...NIGHT.bait].filter((id) => !rod.has(id)).join(' '));
// the hook in the real bite table: a stub game with the lamp hung and the light full
{
  const ev = {}, state = { g: { day: 3, money: 1000, tackle: { gear: { 'dip-net': true } } }, hour: () => 23, on: (e, f) => { (ev[e] ||= []).push(f); }, emit: () => {}, addMoney(n) { this.g.money += n; }, save() {} };
  const player = { mode: 'helm', tool: 'rod', position: new THREE.Vector3(0, 0, 0), facing: 0, prompt: '', say() {}, _t: 0 };
  const boat = { position: new THREE.Vector3(0, 0, 0), heading: 0, speed: 0, anchorState: 'set' };
  const nf = NF.createNightFish({ scene: new THREE.Scene(), state, player, boat, ocean: { heightAt: () => 0 }, world: { groundAt: () => -20 }, weather: { state: { wind: { speed: 3 }, rain: 0 } }, beam: () => 2.4 });
  await new Promise((r) => setTimeout(r, 50));   // the dynamic imports (fishing.js, nets.js)
  ok('the dip net owner owns the oil lamp', nf.lamp === 'oil');
  player.onNear(); ok('at anchor after dark E offers to hang the lamp', player.prompt === 'E hang the lamp over the side', player.prompt);
  player.onInteract(0); ok('E hangs it', nf.hung);
  nf.debug.chain();
  const far = FI.biteTable('open', 'bait', 30, { x: 300, z: 300, hour: 23 }), Lx = nf.debug.L.px, Lz = nf.debug.L.pz;
  const at0 = FI.biteTable('open', 'bait', 30, { x: Lx, z: Lz, hour: 23 });
  nf.debug.L.s = 400; nf.update(0.016, 1);
  const at1 = FI.biteTable('open', 'bait', 30, { x: Lx, z: Lz, hour: 23 });
  const share = (T, id) => { const i = T.ids.indexOf(id); return i < 0 ? 0 : T.w[i] / T.W; };
  ok('a fresh lamp changes nothing yet', Math.abs(share(at0, 'swordfish') - share(far, 'swordfish')) < 1e-9);
  ok('a working light makes the swordfish a much bigger share of the bites at the lamp', share(at1, 'swordfish') > share(far, 'swordfish') * 2, `${share(far, 'swordfish').toFixed(3)} -> ${share(at1, 'swordfish').toFixed(3)}`);
  ok('and the wait for a bite shorter there (BITE_HOOKS.speed)', FI.BITE_HOOKS.speed(Lx, Lz) < 0.6 && Math.abs(FI.BITE_HOOKS.speed(300, 300) - 1) < 1e-9, FI.BITE_HOOKS.speed(Lx, Lz).toFixed(2));
  ok('the dip net\'s pool follows the lamp you own (nets.js LAMP)', NETS.LAMP.r === NIGHT.lamps.oil.r);
  state.g.money = 1000; const r = nf.buy('storm'); nf.debug.sync();
  ok('buying a storm lantern costs its price and lights a wider dip net pool', r.ok && state.g.money === 1000 - NIGHT.lamps.storm.price && nf.lamp === 'storm' && NETS.LAMP.r === NIGHT.lamps.storm.r && NETS.LAMP.draw === NIGHT.lamps.storm.draw);
  ok('you cannot buy it twice or buy the free oil lamp', !nf.buy('storm').ok && !nf.buy('oil').ok);
  boat.speed = 1.2; nf.update(1.1, 2); ok('swinging at anchor (the log reads a knot or so) keeps the lamp hung', nf.hung);
  boat.anchorState = 'up'; boat.speed = 2; nf.update(1.1, 2); ok('getting under way takes the lamp in', !nf.hung);
  boat.anchorState = 'set'; boat.speed = 0; nf.hang(); nf.debug.dbg.wind = 20; nf.update(1.1, 3); ok('a gale puts even the storm lantern out', !nf.hung);
  nf.debug.dbg.wind = null; state.hour = () => 12; player.prompt = ''; player.onNear(); ok('by day nothing is offered', player.prompt !== 'E hang the lamp over the side');
  const shop = nf.shopHtml(); ok('Elowen\'s shelf lists the two lamps with prices', shop.includes('Storm lantern') && shop.includes('Reflector lamp') && shop.includes('data-act="lamp-buy"'));
}

// ================================================================= cliff diving
const { DIVE, scoreDive } = CD;
const draft = readFileSync(new URL('../../docs/drafts/phase7-dives-nests-whalefall.md', import.meta.url), 'utf8');
ok('the eight marks of the draft, with their islands, heights and ways up', DIVE.spots.length === 8 && DIVE.spots.every((s) => draft.includes(s.name) && draft.includes(`${s.drafted ?? s.h} m / ${s.draft} m`) && draft.includes(s.way) && draft.includes(s.tricky)));
ok('the six dives of the draft', DIVE.styles.map((s) => s.name).join() === 'Pencil,Tuck,Pike,Twist,Backward entry,Swan' && DIVE.styles.every((s) => draft.includes(s.text)));
ok('Demelza\'s ten lines and the five messages are the draft\'s', CD.ADVICE.length === 10 && CD.ADVICE.every((l) => draft.includes(l.replace(/'/g, '’')) || draft.includes(l)) && Object.entries(CD.MESSAGES).every(([k, [a, b]]) => draft.includes(a) && (k === 'all' || draft.includes(b) || draft.includes(b.replace(/'/g, '’')))));
ok('all eight marks are built (Root Bridge too) and only Black Step is lower than drafted (10 m on Emberpeak\'s lava coast, not 22 m)', DIVE.spots.every((s) => s.placed !== false) && DIVE.spots.filter((s) => s.drafted).map((s) => `${s.id}:${s.h}`).join() === 'black:10');
ok('every cliff mark has a landing pool cut as deep as the draft says', DIVE.spots.filter((s) => s.kind === 'cliff').every((s) => s.cut && s.cut.depth === s.draft && s.cut.depth >= CD.needDepth(s.h)));
ok('the swan only from the lowest marks (6 m or lower): the high marks take feet-first entries', CD.stylesFor(5).some((s) => s.swan) && CD.stylesFor(6).some((s) => s.swan) && !CD.stylesFor(8).some((s) => s.swan) && !CD.stylesFor(22).some((s) => s.swan)
  && DIVE.spots.filter((s) => s.h <= DIVE.swanMax).map((s) => s.id).sort().join() === 'ladder,notch,root');
ok('deeper water is needed for higher marks', CD.needDepth(5) < CD.needDepth(12) && CD.needDepth(12) < CD.needDepth(22) && CD.needDepth(5) >= 3.5);
{ const h = 12, T = CD.flightTime(h), y = h + DIVE.run.vy * T - DIVE.g * T * T / 2; ok('time in the air is the fall from the deck after the push off', Math.abs(y) < 1e-9 && T > 1.5 && T < 1.8, T.toFixed(2)); }
{
  const p = scoreDive({ style: 'pencil', h: 5, roll: 0.02, twist: 0, tucked: false });
  ok('a straight pencil is a clean entry with full execution', p.entry === 'clean' && p.exec > 9.7 && p.points > 0, JSON.stringify(p));
  const t1 = scoreDive({ style: 'tuck', h: 12, roll: TAU + 0.1, twist: 0, tucked: false }), t2 = scoreDive({ style: 'tuck', h: 12, roll: 2 * TAU + 0.1, twist: 0, tucked: false });
  ok('a tuck with one full turn is clean; two turns score a higher difficulty', t1.entry === 'clean' && t1.turns === 1 && t2.turns === 2 && t2.dd > t1.dd && t2.points > t1.points, `${t1.points} ${t2.points}`);
  const half = scoreDive({ style: 'tuck', h: 12, roll: TAU * 0.6, twist: 0, tucked: false });
  ok('a tuck that opens with half a turn to go lands flat: a slap, little execution', half.entry === 'slap' && half.exec < 2, JSON.stringify(half));
  const tucked = scoreDive({ style: 'pike', h: 10, roll: TAU, twist: 0, tucked: true });
  ok('going in still tucked costs execution and is not clean', tucked.entry !== 'clean' && tucked.exec <= 10 - DIVE.tuckedLoss);
  const sw = scoreDive({ style: 'swan', h: 5, roll: Math.PI - 0.05, twist: 0, tucked: false }), swFeet = scoreDive({ style: 'swan', h: 5, roll: 0, twist: 0, tucked: false });
  ok('the swan goes in hands first: half a turn is clean, feet first is a slap', sw.entry === 'clean' && swFeet.entry === 'slap');
  const tw = scoreDive({ style: 'twist', h: 10, roll: 0.05, twist: TAU + 0.1, tucked: false }), twShort = scoreDive({ style: 'twist', h: 10, roll: 0.05, twist: TAU * 0.5, tucked: false });
  ok('a twist finished before the water is clean; half finished is not', tw.entry === 'clean' && twShort.entry !== 'clean');
  ok('the same dive scores more from higher up', scoreDive({ style: 'pencil', h: 22, roll: 0, twist: 0 }).points > scoreDive({ style: 'pencil', h: 5, roll: 0, twist: 0 }).points);
}
// can a player do it? Simulate the controls: hold Space from the push off for the hold time, then open out (cliffdive.js PUP.move)
function fly(style, h, hold, dt = 1 / 60) {
  const S = CD.STYLE_BY[style], T = CD.flightTime(h), spin = S.spin * TAU; let t = 0, roll = 0, twist = 0, w = 0, tw = 0, opened = false; const drift = 0.25;
  while (t < T) { const held = t < hold;
    if (S.axis === 'line') w = held ? -roll * 3 : drift;
    else if (S.axis === 'twist') { w = held ? 0 : drift * 0.4; tw = held ? spin : tw * Math.exp(-dt * 8); twist += tw * dt; }
    else { if (held) { w = spin; opened = false; } else if (!opened && w > drift) { opened = true; w = spin * DIVE.openK; } else if (!opened) w = drift; }
    roll += w * dt; t += dt; }
  return scoreDive({ style, h, roll, twist, tucked: S.axis !== 'line' && !S.swan && hold >= T });
}
const bestHold = (style, h) => { let b = null; for (let hold = 0; hold <= CD.flightTime(h); hold += 0.01) { const r = fly(style, h, hold); if (!b || r.points > b.r.points) b = { hold, r }; } return b; };
let allClean = true;
for (const s of DIVE.spots) {
  const ok1 = DIVE.styles.filter((S) => !S.swan || s.h <= DIVE.swanMax).every((S) => bestHold(S.id, s.h).r.entry === 'clean');
  if (!ok1) { allClean = false; ok(`${s.name}: every dive allowed there can be done clean`, false, DIVE.styles.map((S) => `${S.id}:${bestHold(S.id, s.h).r.entry}`).join(' ')); }
}
ok('every dive allowed at every mark can be timed to a clean entry', allClean);
ok('holding a pencil straight the whole way is clean even from 22 m; letting it drift is not', fly('pencil', 22, 99).entry === 'clean' && fly('pencil', 22, 0).entry !== 'clean');
ok('a tuck held to the water goes in tucked', fly('tuck', 12, 99).entry !== 'clean');
ok('closed marks: shallow water, wind, swell, timber after rain at Root Bridge, a boat in the landing',
  CD.closedWhy(CD.SPOT_BY.chalk, { depth: 3, wind: 0, wave: 0, rain: 0 }) === 'shallow' && CD.closedWhy(CD.SPOT_BY.chalk, { depth: 20, wind: 15, wave: 0, rain: 0 }) === 'wind'
  && CD.closedWhy(CD.SPOT_BY.chalk, { depth: 20, wind: 2, wave: 2, rain: 0 }) === 'swell' && CD.closedWhy(CD.SPOT_BY.root, { depth: 20, wind: 2, wave: 0, rain: 0.8 }) === 'timber'
  && CD.closedWhy(CD.SPOT_BY.chalk, { depth: 20, wind: 2, wave: 0, rain: 0.8 }) === '' && CD.closedWhy(CD.SPOT_BY.chalk, { depth: 20, wind: 0, wave: 0, rain: 0, boat: 3 }) === 'boat');
ok('every closed reason has a title and a line from the draft', Object.values(CD.CLOSED_TEXT).every(([a, b]) => a && b && b.endsWith('.')));
ok('the depth is the tide above the sea floor', CD.depthAt(-6, 1) === 7 && CD.depthAt(-6, -1) === 5);
{ const g = {}; const d = CD.diveData(g); ok('an old save gets a diving record', g.cliffdive === d && d.done.length === 0 && d.high === 0 && d.all === false); }
for (const s of DIVE.spots.filter((q) => q.placed !== false)) { const L = CD.landingOf(s), k = CD.deckOf(s); if (!(Math.hypot(L.x - k.fx, L.z - k.fz) > 2)) ok(s.name + ' lands out from the deck', false); }

// ================================================================= nest climbing
const { NESTS } = NC;
ok('the eight nest sites of the draft, each with its bird and viewing place', NESTS.sites.length === 8 && NESTS.sites.every((S) => draft.includes(S.text.replace(/'/g, '’')) || draft.includes(S.text)));
ok('each site\'s bird is a bird of the game that nests here (it has a nest picture)', NESTS.sites.every((S) => BIRD_BY_ID[S.bird] && BD.posesFor(S.bird).some((p) => p[0] === 'nest')), NESTS.sites.filter((S) => !BIRD_BY_ID[S.bird] || !BD.posesFor(S.bird).some((p) => p[0] === 'nest')).map((S) => S.bird).join());
ok('the viewing place and the foot of the path are outside the nesting boundary', NESTS.sites.every((S) => Math.hypot(S.view.x - S.nest.x, S.view.z - S.nest.z) > S.R + 2 && Math.hypot(S.foot.x - S.nest.x, S.foot.z - S.nest.z) > S.R));
ok('every feather lies outside the nesting ground', NESTS.sites.every((S) => Math.hypot(S.feather.x - S.nest.x, S.feather.z - S.nest.z) > S.R));
ok('eight feathers from the draft, each sold at the market (catch.js LOOT_PRICES) and none of them an egg', NESTS.sites.every((S) => { const F = NESTS.feathers[S.id]; return F && draft.includes(F.name) && LOOT_PRICES[NC.featherId(S.id)] && LOOT_PRICES[NC.featherId(S.id)].base === F.price; })
  && !Object.keys(LOOT_PRICES).some((k) => /egg/i.test(k)));
ok('Dr Quayle\'s six rules and six notes are the draft\'s', NC.RULES.length === 6 && NC.RULES.every((l) => draft.includes(l)) && Object.values(NC.NOTES).length === 6 && Object.values(NC.NOTES).every((l) => draft.includes(l.replace(/'/g, '’')) || draft.includes(l)));
{ const S = NC.SITE_BY.osprey;
  ok('where you stood: at the viewing place, inside the boundary, or out', NC.standing(S, S.view.x, S.view.z) === 'view' && NC.standing(S, S.nest.x + 3, S.nest.z) === 'close' && NC.standing(S, S.nest.x + S.R + 30, S.nest.z) === 'out');
  ok('a picture from inside the boundary loses two stars and keeps one', NC.closeStars(5) === 3 && NC.closeStars(2) === 1 && NC.closeStars(1) === 1);
  ok('the site of a bird near its nest, none far away or for another bird', NC.siteFor('osprey', S.nest.x + 10, S.nest.z)?.id === 'osprey' && NC.siteFor('osprey', 2000, 2000) === null && NC.siteFor('laughing', S.nest.x, S.nest.z) === null); }
{ const g = {}; const d = NC.nestData(g); ok('an old save gets a nest record', g.nests === d && d.feathers.length === 0 && d.disturbed === 0); }
// the judge, with a stub game: a picture from the viewing place, and one from inside the boundary
{
  const state = { g: { day: 2, money: 0, bag: [] }, hour: () => 10, on() {}, emit() {}, addLoot(e) { this.g.bag.push(e); return 'bag'; }, save() {} };
  const S = NC.SITE_BY.osprey, said = [];
  const player = { mode: 'walk', position: new THREE.Vector3(S.view.x, 5, S.view.z), prompt: '', say: (t) => said.push(t), setMode(m, o) { this.mode = m; if (o.x != null) this.position.set(o.x, 0, o.z); } };
  let paid = 0; const wildlife = { payResearch: (c) => { paid += c; return c; } };
  const nc = NC.createNestClimb({ scene: new THREE.Scene(), state, player, world: { groundAt: () => 2 }, birding: { setNestHook() {} }, wildlife });
  NC.createNestClimb.length;   // (no-op)
  const fake = (stars) => ({ key: 'bird:osprey', extra: { bird: 'osprey' }, cx: 0, cy: 0, size: 0.3, cut: 0, beh: 'perched', rarity: 'uncommon', score: { stars, total: [0, 10, 30, 50, 70, 90][stars], words: [] } });
  player.position.set(S.nest.x + 4, 0, S.nest.z); const b1 = fake(4); nc.judge(b1);
  ok('from inside the boundary: two stars off, "too close", a disturbance counted, no fee', b1.score.stars === 2 && /too close/.test(b1.score.words[0]) && nc.data().disturbed === 1 && paid === 0 && said.some((t) => t.includes(NC.RULES[1])));
  player.position.set(S.foot.x, 0, S.foot.z); player.prompt = ''; player.onNear();
  ok('at the foot of the path E climbs to the viewing place', player.prompt === `E climb to ${S.viewName}`, player.prompt);
  player.onInteract(0); ok('and you stand at it, facing the nest', Math.hypot(player.position.x - S.view.x, player.position.z - S.view.z) < 0.01);
  player.position.set(S.feather.x, 0, S.feather.z); player.prompt = ''; player.onNear();
  ok('at the feather E picks it up', player.prompt === 'E pick up the moulted feather'); player.onInteract(0);
  ok('the feather goes in the bag as a find, once', state.g.bag.length === 1 && state.g.bag[0].speciesId === NC.featherId('osprey') && nc.data().feathers.includes('osprey') && (player.prompt = '', player.onNear(), player.prompt !== 'E pick up the moulted feather'));
  player.position.set(S.nest.x + 1, 0, S.nest.z); player.prompt = ''; player.onNear();
  ok('at the nest itself nothing can be taken: no prompt for eggs, chicks or nest material', !/egg|chick|take/i.test(player.prompt));
  const src = readFileSync(new URL('../../nestclimb.js', import.meta.url), 'utf8');
  ok('no egg item anywhere in the nest code', !/loot-egg|'egg'|"egg"/.test(src));
}

console.log(fails ? `${fails} FAILED` : 'All passed.');
process.exit(fails ? 1 : 0);
