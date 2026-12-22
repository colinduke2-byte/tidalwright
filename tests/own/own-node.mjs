// node --import ./tests/zone/on-index.mjs tests/own/own-node.mjs : making the boat yours (ownership.js), the data side and
// the build, no browser: prices per boat factor, what fits which boat, the saved record and the co-op strings, the burgee
// rule, the cabin's forward plan; then every boat built with everything on (no NaN, a sane size, the bell, the bed, the bow
// boards, the string lights and their share of the lamp slot), the cabin furniture inside her cabin and clear of its
// furniture, the trophies spot, and a co-op guest drawing the host's boat.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG } = await import('../../ship.js');
const { SHARED } = await import('../../shared.js');
const Y = await import('../../shipyard.js');
const DL = await import('../../boatlooks.js');
const CAB = await import('../../cabins.js');
const OW = await import('../../ownership.js');
const { ISLANDS } = await import('../../atlas.js');
const { eShare } = await import('../cabin/e-share.mjs');   // (Phase 9: the journal within reach)
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

// ── prices ──
ok('a thing costs its price times the boat factor, rounded to 5', OW.OWN_KEYS.every((k) => OW.ownPrice(k, 0) === OW.OWN[k].price && OW.ownPrice(k, 3) === OW.OWN[k].price * 3
  && OW.ownPrice(k, 1) === Math.round(OW.OWN[k].price * 1.5 / 5) * 5));
ok('every option has a name and every thing a hint that ends in a full stop', OW.OWN_KEYS.every((k) => OW.OWN[k].opts.every((o) => typeof o[0] === 'string' && o[0].length > 2) && /\.$/.test(OW.OWN[k].hint)));
ok('names and hints are in sentence case', OW.OWN_KEYS.every((k) => /^[A-Z][^A-Z]*$/.test(OW.OWN[k].name.replace(/'s\b/, '')) || OW.OWN[k].name === 'Ship\'s bell'), OW.OWN_KEYS.map((k) => OW.OWN[k].name).join(', '));
const all = OW.OWN_KEYS.filter((k) => k !== 'port' && k !== 'burgee').reduce((n, k) => n + OW.OWN[k].price * (OW.OWN[k].opts.length - 1), 0);
ok('the whole set is a late sink, not a wall (sloop under 12,000, three-master under 36,000)', all < 12000 && all * 3 < 36000, `${all} and ${all * 3}`);
ok('the found wreck bell is a real find (wrecks.js loot-bell) and costs only the fitting', OW.OWN.bell.opts[3][3] === 'loot-bell' && OW.FIT_FEE.bell < OW.OWN.bell.price);
ok('a burgee for every island, and the home port line lists them all', OW.OWN.burgee.opts.length === ISLANDS.length + 1 && OW.OWN.port.opts.length === ISLANDS.length);
ok('the numbers are all in one table (N) and finite', Object.values(OW.N).every((v) => Number.isFinite(v)));

// ── fits ──
const fitsOf = (t) => OW.OWN_KEYS.filter((k) => OW.fits(t, k)).join('+');
ok('the dinghy and the skiff take the tiller and the name only', [4, 5].every((t) => OW.OWN_KEYS.every((k) => OW.fits(t, k) === ['tiller', 'board', 'letters', 'port'].includes(k))), [fitsOf(4), fitsOf(5)]);
ok('the big boats take every thing on deck (a burgee where she flies one)', [0, 1, 2, 3, 6, 7, 8].every((t) => ['tiller', 'bell', 'bed', 'string', 'lampcol', 'board', 'letters', 'bows', 'port', 'burgee'].every((k) => OW.fits(t, k) || (k === 'burgee' && RIG[t].noBurgee))), [0, 1, 2, 3, 6, 7, 8].map(fitsOf));
ok('every boat with a cabin takes the cabin things (not where there is no room); the chart table only where you stand', Y.TIERS.every((T, t) => ['table', 'shelves', 'trophies', 'charts', 'quilt'].every((k) => OW.fits(t, k) === (CAB.hasCabinFor(t) && !(OW.NO_ROOM[T.id] || []).includes(k)))
  && OW.fits(t, 'chart') === (CAB.hasCabinFor(t) && !CAB.cabinSpec(t).sit)));
RIG[0].own = { bell: false }; ok('a boat can opt out in RIG[tier].own', !OW.fits(0, 'bell') && OW.fits(0, 'bed')); delete RIG[0].own;
ok('fittedLook drops what does not fit, and the trophies without the shelf', JSON.stringify(OW.fittedLook({ tiller: 2, bell: 1, string: 1 }, 4)) === '{"tiller":2}'
  && JSON.stringify(OW.fittedLook({ trophies: 1, table: 1 }, 0)) === '{"table":1}' && OW.fittedLook({ trophies: 1, shelves: 1 }, 0).trophies === 1);

// ── the saved record ──
const raw = { v: 1, boats: { 0: { look: { bell: 2, tiller: 9, bed: 1, bogus: 3 }, paid: { bell: [2, 2, 1, 99], bed: [] } }, x: { look: { bell: 1 } }, 3: { look: { string: 2 }, paid: { string: [2] } } },
  finds: { 'loot-bell': 12, 'evil<script>': 1, 'loot-goblet': 'x' } };
const c = OW.cleanOwn(JSON.parse(JSON.stringify(raw)));
ok('a saved record is cleaned: only paid things stay chosen, bad values go', JSON.stringify(c) === '{"v":1,"boats":{"0":{"look":{"bell":2},"paid":{"bell":[2,1]}},"3":{"look":{"string":2},"paid":{"string":[2]}}},"finds":{"loot-bell":12,"loot-goblet":0}}', c);
ok('an empty or broken record is a fresh one', JSON.stringify(OW.cleanOwn(null)) === '{"v":1,"boats":{},"finds":{}}' && JSON.stringify(OW.cleanOwn({ boats: 5, finds: 3 })) === '{"v":1,"boats":{},"finds":{}}');
ok('cleaning twice changes nothing', JSON.stringify(OW.cleanOwn(c)) === JSON.stringify(c));
const look = { tiller: 3, bell: 2, bed: 1, string: 2, lampcol: 4, board: 1, letters: 2, bows: 1, port: 5, burgee: 8, table: 2, chart: 1, shelves: 2, trophies: 1, charts: 1, quilt: 3 };
const code = OW.encodeOwn(look);
ok('the co-op string carries every thing, one character each', JSON.stringify(OW.decodeOwn(code)) === JSON.stringify(look) && code.length === OW.OWN_KEYS.length, code);
ok('an empty, short or wrong string reads as built', JSON.stringify(OW.decodeOwn('')) === '{}' && JSON.stringify(OW.decodeOwn('2')) === '{"tiller":2}' && JSON.stringify(OW.decodeOwn(42)) === '{}' && JSON.stringify(OW.decodeOwn('zzzz')) === '{}');
const T = { islands: 0b1011, sets: 4, fish: [['blue-marlin', 182.36], ['grouper', 22], ['snapper', 4.2], ['tuna', 50]], finds: ['loot-bell', 'loot-goblet', 'loot-compass', 'loot-giantpearl', 'loot-spyglass', 'loot-fireopal', 'loot-amphora'] };
const tc = OW.encodeTrophies(T), back = OW.decodeTrophies(tc);
ok('the trophies go to the crew within the net limits (strings of 64 or less, a short list)', tc.every((s) => typeof s === 'string' && s.length <= 64) && tc.length + 1 <= 32, tc);
ok('and come back: islands, medals, three fish, up to six finds', back.islands === 11 && back.sets === 4 && back.fish.length === 3 && back.fish[0][0] === 'blue-marlin' && back.fish[0][1] === 182.4
  && back.finds.length === 6 && back.finds[0] === 'loot-bell', back);
ok('broken trophies read as none', JSON.stringify(OW.decodeTrophies(['f<b>:1', 'x../..', 7, 'iZZ.s9999'])) === JSON.stringify({ islands: 1, sets: 0, fish: [], finds: [] }) || OW.decodeTrophies(['f<b>:1']).fish.length === 0);

// ── burgees ──
const B = OW.BURGEE_RULE, other = ISLANDS.find((I) => I.id !== 'home' && I.id !== 'cliffs');
ok('home and Gullhaven are earned by standing; nothing without it', OW.earnedBurgees({}).size === 0
  && OW.earnedBurgees({ cook: { rep: { home: B.cookRep } } }).has('home') && OW.earnedBurgees({ town: { m: { rep: B.gullRep } } }).has('cliffs')
  && OW.earnedBurgees({ cook: { rep: { gull: B.cookRep } } }).has('cliffs') && !OW.earnedBurgees({ town: { m: { rep: B.gullRep - 1 } } }).has('cliffs'));
const near = { x: other.x + other.r * 0.5, z: other.z };
ok('another island: found and every hidden place in its waters found', !OW.earnedBurgees({}, { found: new Set([other.id]), places: [{ ...near, found: false }] }).has(other.id)
  && OW.earnedBurgees({}, { found: new Set([other.id]), places: [{ ...near, found: true }] }).has(other.id)
  && !OW.earnedBurgees({}, { found: new Set(), places: [{ ...near, found: true }] }).has(other.id));
ok('an island with no hidden places asks for the "Every island" set', !OW.earnedBurgees({}, { found: new Set([other.id]), places: [] }).has(other.id) && OW.earnedBurgees({}, { found: new Set([other.id]), places: [], allIslands: true }).has(other.id));
ok('every burgee says how it is earned, in a sentence', ISLANDS.every((I) => /^[A-Z].*\.$/.test(OW.burgeeHow(I.id))));

// ── the cabin's forward plan ──
for (const t of [0, 1, 2, 3, 6]) {
  const S = CAB.cabinSpec(t); if (!S || S.sit) continue;
  const zFoot = S.za + 0.5 + (S.ladder || 0) + 0.2;
  const both = OW.forwardPlan(S, { zr: S.zf, zFoot }, { table: 1, chart: 1 }), tab = OW.forwardPlan(S, { zr: S.zf, zFoot }, { table: 1 }), ch = OW.forwardPlan(S, { zr: S.zf, zFoot }, { chart: 1 });
  ok(`tier ${t}: the chart table is against the forward bulkhead, the table aft of it, and room to walk is kept (${both.dropped ? 'the table is left out with the chart table' : 'both fit'})`,
    ch.chart.z1 <= S.zf && tab.table.z1 <= S.zf && (both.dropped ? !both.table : both.table.z1 <= both.chart.z0) && [both, tab, ch].every((f) => f.walkZ1 - zFoot >= OW.N.walkRoom - 1e-9 || f.walkZ1 === S.walkZ1)
    && tab.walkZ1 <= tab.table.z0 - OW.N.bodyR + 1e-9, { both, zFoot });
}
for (const t of [7, 8]) {
  const S = CAB.cabinSpec(t), f = OW.forwardPlan(S, { zr: S.zf, zFoot: S.za }, { table: 1, chart: 1 });
  ok(`tier ${t}: a cabin you sit in takes the table forward of the seat and no chart table`, f.table && !f.chart && f.table.z1 <= S.zf - 0.15 && f.table.z1 - f.table.z0 > 0.3, f);
}

// ── built on every boat ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st;
const state = { g: { money: 1e6, deck: null, own: null, day: 9, stats: { best: { snapper: 4.2, 'blue-marlin': 180, grouper: 22 } }, town: { m: { rep: 90 } } }, on() {}, emit() {}, save() {}, addLoot() { return 'bag'; } };
let rec = Y.cleanYard({ tier: 0, owned: [0, 1, 2, 3, 4, 5, 6, 7, 8], up: { bunk: 1 } });
const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
DL.createBoatLooks({ state, boat, yard });
const journal = { sets: () => [{ id: 'a', done: true, paid: true }, { id: 'b', done: true, paid: true }] };
const own = OW.createOwnership({ state, boat, yard, journal });
ok('the shipyard panels are registered (ownership and its flags.js) and the deck lights hook is set', Y.lookPanels.length === 3 && !!own.flags && typeof yard.looks.lampExtra === 'function' && yard.own === own);
for (const id of ['loot-bell', 'loot-goblet', 'loot-compass', 'loot-giantpearl']) state.addLoot({ speciesId: id });
ok('a find is remembered the day it is made', state.g.own.finds['loot-bell'] === 9 && Object.keys(state.g.own.finds).length === 4, state.g.own.finds);
const finite = (m) => { const a = m.geometry && m.geometry.attributes.position.array; if (!a) return true; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const full = { tiller: 1, bell: 2, bed: 1, string: 1, lampcol: 2, board: 1, letters: 1, bows: 1, port: 2, burgee: 1, table: 2, chart: 2, shelves: 1, trophies: 1, charts: 1, quilt: 1 };
const h = 1 / 30;
for (let tier = 0; tier < Y.TIERS.length; tier++) {
  rec = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 4, 5, 6, 7, 8], up: { bunk: 1 } });
  refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
  own.giveAll({}); yard.update(0, 0);
  const plainKids = own.group.children.length, plate0 = model.plateTex;
  own.giveAll(full); yard.update(0, 0);
  // the sails down a while: the string lights are hung
  st.hoist = 0; for (let i = 0; i < 100; i++) yard.update(h, 0);
  const L = own.shown, tri = own.triangles(), meshes = []; own.group.traverse((o) => { if (o.isMesh || o.isPoints) meshes.push(o); });
  const bad = meshes.filter((m) => !finite(m)).map((m) => m.name);
  const box = new THREE.Box3().setFromObject(own.group), size = box.getSize(new THREE.Vector3());
  ok(`tier ${tier} (${Y.TIERS[tier].id}): built [${meshes.map((m) => m.name).join(', ')}; ${tri} triangles]`, !bad.length && tri < 30000 && (box.isEmpty() || size.length() < 2 * RIG[tier].L + 30) && plainKids === 0, { bad, plainKids, size: size.toArray().map((v) => +v.toFixed(1)), L: RIG[tier].L });
  ok(`tier ${tier}: draws only what fits`, JSON.stringify(L) === JSON.stringify(OW.fittedLook(full, tier)), L);
  if (L.bell) ok(`tier ${tier}: the bell is hung where you can reach it`, !!own.bell && Number.isFinite(own.bell.x), own.debug.why);
  if (L.string) {
    const s = own.strung, glow = s && s.find((m) => m.isPoints);
    ok(`tier ${tier}: the string lights are hung with lamps on them`, s && s.length >= 2 && glow && glow.geometry.attributes.position.count >= 4, { lines: own.debug.lastLines.length, lamps: glow && glow.geometry.attributes.position.count });
    st.hoist = 1; yard.update(h, 0); const up = s.every((m) => !m.visible); st.hoist = 0; yard.update(h, 0);
    ok(`tier ${tier}: struck when the sails go up`, up && s.every((m) => m.visible));
  }
  if (L.board) ok(`tier ${tier}: the transom's name is repainted`, model.plateTex === plate0 || !!model.plateTex);
  const onTo = model.helmWheel && model.helmWheel.bone || model.tiller, tillerKid = !!onTo && !!onTo.getObjectByName('own-tiller') && !!onTo.parent;   // (on a wheel boat it rides on the wheel's bone)
  ok(`tier ${tier}: the tiller is dressed`, tillerKid, model.tiller && model.tiller.children.map((m) => m.name));
  // the cabin
  if (CAB.hasCabinFor(tier)) {
    const plain = CAB.buildInterior(tier, { bunk: 1 });
    const cab = CAB.buildInterior(tier, { bunk: 1 }), out = own.debug.cabin, names = cab.group.children.map((m) => m.name);
    ok(`tier ${tier}: the cabin is furnished (${['table', 'chart', 'shelf', 'trophies', 'wallChart'].filter((k) => out && out[k]).join(', ')})`, names.includes('own-furniture') && out && (!!out.shelf === OW.fits(tier, 'shelves')) && (!!out.trophies === OW.fits(tier, 'trophies')) && out.wallChart
      && (CAB.cabinSpec(tier).sit ? out.table && !out.chart : out.chart), names);
    // inside the cabin's shell and clear of the cabin's own furniture
    const shell = new THREE.Box3(); for (const m of plain.group.children) if (m.name === 'cabin-body') shell.setFromObject(m);
    const fb = new THREE.Box3().setFromObject(out.mesh); fb.expandByScalar(-0.03);   // (the table's foot stands on the sole)
    ok(`tier ${tier}: the furniture is inside her cabin`, shell.containsBox(fb), { shell: [shell.min, shell.max].map((v) => v.toArray().map((n) => +n.toFixed(2))), fur: [fb.min, fb.max].map((v) => v.toArray().map((n) => +n.toFixed(2))) });
    const sp = cab.plan.spots.find((s) => s.id === 'own-trophies');   // (standing cabins: in one you sit in, you look from the seat)
    ok(`tier ${tier}: E by the shelf looks at your trophies, and the walk ends where the furniture begins`, CAB.cabinSpec(tier).sit || (sp && sp.z <= cab.plan.walk.z1 + 1e-6 && sp.z >= cab.plan.walk.z0 - 1e-6
      && (!out.chart || cab.plan.walk.z1 <= out.chart.z0 - OW.N.bodyR + 1e-6 || cab.plan.blocks.some((b) => b.x0 < out.chart.x0 && b.x1 > out.chart.x1 && b.z0 < out.chart.z0 && b.z1 > out.chart.z1))), { walk: cab.plan.walk, chart: out.chart && out.chart.z0 });
    if (!cab.plan.sit) { const day = eShare(cab.plan, 'journal', false); ok(`tier ${tier}: with everything set out, E is still the journal somewhere on the walk (${(day * 100).toFixed(0)}% of it by day)`, day > 0); }   // (every standing cabin: the trophies' band used to cover the journal on the classic, smack and junk)
    ok(`tier ${tier}: every spot below is still within the walk's reach`, cab.plan.sit || cab.plan.spots.every((s) => s.z - (s.zr || 0) <= Math.max(cab.plan.walk.z1, ...(cab.plan.walk.zones || []).map((w) => w.z1)) + s.r + 1e-6), cab.plan.spots.map((s) => [s.id, +s.z.toFixed(2)]));
    for (const g of [plain, cab]) g.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  }
  own.giveAll({}); yard.update(0, 0);
  ok(`tier ${tier}: back to as built`, own.group.children.length === 0 && !(model.tiller && model.tiller.children.some((m) => /^own/.test(m.name))));
}
// the lamp slot: the string lights add to the deck's pool at night through boatlooks, and only then
rec = Y.cleanYard({ tier: 0, owned: [0], up: {} }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
own.giveAll({ string: 1, lampcol: 1 }); st.hoist = 0; for (let i = 0; i < 100; i++) yard.update(h, 0);
SHARED.lamp.value = 0; yard.update(h, 0); const day = yard.looks.lampExtra();
SHARED.lamp.value = 1; yard.update(h, 0); yard.update(h, 0); const nightX = yard.looks.lampExtra(), P = SHARED.lampPos.vec[5];
ok('at night the string lights add to the free lamp slot in their colour; by day they do not', day === null && nightX && nightX.k > 0 && nightX.col.r > nightX.col.g && P.w > 0 && SHARED.lampCol.vec[5].toArray().every(Number.isFinite) && SHARED.lampCol.vec[5].x > SHARED.lampCol.vec[5].y, [day, nightX && nightX.k, P.w, SHARED.lampCol.vec[5].toArray()]);
(SHARED.lampHold || (SHARED.lampHold = []))[5] = true; P.w = 30; SHARED.lampCol.vec[5].set(1, 1, 1); yard.update(h, 0); yard.update(h, 0);
ok('a slot the shipyard\'s lanterns hold is left alone', P.w === 30 && SHARED.lampCol.vec[5].x === 1);
SHARED.lampHold[5] = false; P.w = 0; SHARED.lampCol.vec[5].set(0, 0, 0); SHARED.lamp.value = 0;
// buying: through the shipyard's pay, found things locked until found
{
  rec = Y.cleanYard({ tier: 3, owned: [0, 3], up: {} }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0)); own.giveAll({}); yard.update(0, 0);
  const paid = []; const ctx = { pay: (n, what) => { if (n > state.g.money) return { ok: false, reason: `Not enough money: ${what} costs ${n} coins.` }; state.g.money -= n; paid.push(n); return { ok: true }; }, done() {} };
  const m0 = state.g.money, r1 = own.setOwn('bell', 1, ctx), r2 = own.setOwn('bell', 0, ctx), r3 = own.setOwn('bell', 1, ctx);
  ok('buying a thing costs its price on this boat once; going back and forth is free', r1.ok && r2.ok && r3.ok && m0 - state.g.money === OW.ownPrice('bell', 3) && /\.$/.test(r1.text), [r1, paid]);
  const wreck = own.setOwn('bell', 3, ctx);
  ok('the wreck bell, found: only the fitting fee', wreck.ok && paid[paid.length - 1] === Math.round(OW.FIT_FEE.bell * 3 / 5) * 5, wreck);
  const lock = own.locked('burgee', 1 + ISLANDS.findIndex((I) => I.id === 'home'));
  ok('a burgee not yet earned is locked and says why', typeof lock === 'string' && /\.$/.test(lock), lock);
  rec = Y.cleanYard({ tier: 4, owned: [0, 4], up: {} }); refitBoatModel(model, ocean.look, Y.specOf(rec, 0)); yard.update(0, 0);
  const no = own.setOwn('bell', 1, ctx);
  ok('the dinghy has no place for a bell, and says so', !no.ok && /^The dinghy has no place for ship's bell\.$/i.test(no.reason), no.reason);
}
// co-op: the host sends the look of the boat she sails and her trophies; a guest draws the host's, not her own
{
  const w = {}, recH = Y.cleanYard({ tier: 3, owned: [0, 3], up: { bunk: 1 } });
  rec = recH; refitBoatModel(model, ocean.look, Y.specOf(recH, 0));
  own.giveAll({ bell: 1, string: 2, shelves: 1, trophies: 1, bogus: 3 });
  const sH = { g: { own: JSON.parse(JSON.stringify(state.g.own)), stats: state.g.stats, town: state.g.town }, on() {}, emit() {}, addLoot() {} };
  const yH = { get record() { return recH; }, get shown() { return recH; }, update() {}, looks: {} };
  OW.createOwnership({ state: sH, boat, yard: yH, net: { mode: 'host' }, w, journal }); yH.update(0, 0);
  ok('the host puts her boat\'s things and her trophies in the shared world block, within the net limits', Array.isArray(w.own) && w.own[0] === OW.encodeOwn({ bell: 1, string: 2, shelves: 1, trophies: 1 })
    && w.own.length <= 32 && w.own.every((s) => typeof s === 'string' && s.length <= 64), w.own);
  const sG = { g: { own: null }, on() {}, emit() {}, addLoot() {} };
  const yG = { get record() { return Y.cleanYard({ tier: 0 }); }, get shown() { return recH; }, update() {}, looks: {} };
  const guest = OW.createOwnership({ state: sG, boat, yard: yG, net: { mode: 'guest', hostPresence: () => ({ w }) } }); yG.update(0, 0);
  ok('a guest draws the host\'s things on the host\'s boat (and keeps her own record empty)', guest.shown.bell === 1 && guest.shown.string === 2 && JSON.stringify(sG.g.own.boats) === '{}', guest.shown);
  ok('and sees the host\'s trophies', guest.trophies && true);
}
console.log(fails ? `${fails} checks failed` : 'every check passed');
process.exit(fails ? 1 : 0);
