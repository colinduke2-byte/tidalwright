// node tests/flags/flags-node.mjs : the fleet's finishing touches (flags.js), the data side and the build, no browser:
// prices per boat factor, what fits which boat, the saved record and the co-op string; then every boat built with
// everything on: the transom carving on both sides of her name (or the crest), the bow scrolls on both bows, the gilt cove line
// on both sides, the signal flags dressed at anchor and struck under sail, the burgee flying on every boat that takes one, the
// sail badge measured and placed inside the mainsail; and a co-op guest drawing the host's.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('./canvas-stub.mjs');   // (the name plate and the badge are built with their textures)
const THREE = await import('three');
const { createOcean, createBoat } = await import('../../ocean.js');
const { refitBoatModel, RIG, drawExtraRig } = await import('../../ship.js');
const { createMainClearance } = await import('../../ocean.js');
const Y = await import('../../shipyard.js');
const DL = await import('../../boatlooks.js');
const OW = await import('../../ownership.js');
const F = await import('../../flags.js');
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

// ── prices, names, fits ──
ok('a thing costs its price times the boat factor, rounded to 5', F.FLAG_KEYS.every((k) => F.flagPrice(k, 0) === F.FLAGS[k].price && F.flagPrice(k, 3) === F.FLAGS[k].price * 3 && F.flagPrice(k, 1) === Math.round(F.FLAGS[k].price * 1.5 / 5) * 5));
ok('every option has a name and every thing a hint that ends in a full stop', F.FLAG_KEYS.every((k) => F.FLAGS[k].opts.every((o) => typeof o[0] === 'string' && o[0].length > 2) && /\.$/.test(F.FLAGS[k].hint)));
ok('names and options are in sentence case', F.FLAG_KEYS.every((k) => /^[A-Z][^A-Z]*$/.test(F.FLAGS[k].name) && F.FLAGS[k].opts.every((o) => /^[A-Z][^A-Z]*$/.test(o[0]))), F.FLAG_KEYS.map((k) => F.FLAGS[k].name).join(', '));
const all = F.FLAG_KEYS.reduce((n, k) => n + F.FLAGS[k].price * (F.FLAGS[k].opts.length - 1), 0);
ok('the whole set is a late sink (sloop under 10,000, a factor 3 boat under 30,000)', all < 10000 && all * 3 < 30000, `${all} and ${all * 3}`);
ok('the numbers are all in one table (N) and finite', Object.values(F.N).every((v) => Number.isFinite(v)));
ok('every boat has her own sail number', Y.TIERS.every((T) => typeof F.SAIL_NO[T.id] === 'string') && new Set(Object.values(F.SAIL_NO)).size === Object.keys(F.SAIL_NO).length);
const fitsOf = (t) => F.FLAG_KEYS.filter((k) => F.fits(t, k)).join('+');
ok('the dinghy and the skiff take the emblem and number only', [4, 5].every((t) => F.FLAG_KEYS.every((k) => F.fits(t, k) === ['emblem', 'number', 'embcol'].includes(k))), [fitsOf(4), fitsOf(5)]);
ok('every keelboat takes every thing, but where there is no room (F.NO_ROOM: the yacht\'s transom; the junk\'s, the brig\'s and the barque\'s bows)', Y.TIERS.every((T, t) => RIG[t].small || F.FLAG_KEYS.every((k) => F.fits(t, k) === !(F.NO_ROOM[T.id] || []).includes(k))), Y.TIERS.map((T, t) => fitsOf(t)));
ok('the burgee flies on every keelboat but the smack (her one mast\'s truck carries the pennant)', Y.TIERS.every((T, t) => F.burgeeFlies(t) === (!RIG[t].small && T.id !== 'smack')) && Y.TIERS.every((T, t) => OW.fits(t, 'burgee') === F.burgeeFlies(t)));
RIG[0].flags = { signal: false }; ok('a boat can opt out in RIG[tier].flags', !F.fits(0, 'signal') && F.fits(0, 'carving')); delete RIG[0].flags;
ok('fittedLook drops what does not fit, and the colour without an emblem or number', JSON.stringify(F.fittedLook({ carving: 1, emblem: 2, embcol: 1 }, 4)) === '{"emblem":2,"embcol":1}'
  && JSON.stringify(F.fittedLook({ carving: 1, embcol: 2 }, 0)) === '{"carving":1}');
const raw = { v: 1, boats: { 0: { look: { carving: 2, emblem: 9, bogus: 1 }, paid: { carving: [2, 2, 1, 99], emblem: [] } }, x: { look: { carving: 1 } } } };
const c = F.cleanFlags(JSON.parse(JSON.stringify(raw)));
ok('a saved record is cleaned: only paid things stay chosen, bad values go', JSON.stringify(c) === '{"v":1,"boats":{"0":{"look":{"carving":2},"paid":{"carving":[2,1]}}}}', c);
ok('an empty or broken record is a fresh one, and cleaning twice changes nothing', JSON.stringify(F.cleanFlags(null)) === '{"v":1,"boats":{}}' && JSON.stringify(F.cleanFlags(c)) === JSON.stringify(c));
const look = { carving: 2, scrolls: 1, gilt: 2, emblem: 6, number: 1, embcol: 5, signal: 2 }, code = F.encodeFlags(look);
ok('the co-op string carries every thing, one character each', JSON.stringify(F.decodeFlags(code)) === JSON.stringify(look) && code.length === F.FLAG_KEYS.length, code);
ok('an empty, short or wrong string reads as built', JSON.stringify(F.decodeFlags('')) === '{}' && JSON.stringify(F.decodeFlags('2')) === '{"carving":2}' && JSON.stringify(F.decodeFlags(7)) === '{}');

// ── built on every boat ──
const scene = new THREE.Scene(), ocean = createOcean(scene);
const boat = createBoat(scene, ocean, { groundAt: () => -30, spawn: { x: 0, z: 0, heading: 0 } });
const model = boat.debug.model, st = boat.debug.st;
const state = { g: { money: 1e6, deck: null, own: null, flags: null, day: 9, stats: { best: {} }, town: { m: { rep: 90 } } }, on() {}, emit() {}, save() {}, addLoot() { return 'bag'; } };
let rec = Y.cleanYard({ tier: 0 });
const yard = { get record() { return rec; }, get shown() { return rec; }, update() {} };
DL.createBoatLooks({ state, boat, yard });
const own = OW.createOwnership({ state, boat, yard, journal: { sets: () => [] } });
const fl = own.flags;
ok('flags.js is running with its panel', !!fl && yard.flags === fl && Y.lookPanels.length === 3);
const tags = (m) => new Set((m && m.userData.parts || []).map((p) => p[0]));
const finite = (m) => { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };
const h = 1 / 30, full = { carving: 2, scrolls: 1, gilt: 2, emblem: 5, number: 1, embcol: 1, signal: 1 };
for (let tier = 0; tier < Y.TIERS.length; tier++) {
  const id = Y.TIERS[tier].id;
  rec = Y.cleanYard({ tier, owned: [tier] });
  refitBoatModel(model, ocean.look, Y.specOf(rec, 0));
  const plan = Y.createSailPlan(boat, tier); if (plan) plan.followReef(0);
  fl.giveAll(full); st.hoist = 1; st.reefF = 0;
  for (let i = 0; i < 4; i++) { if (plan) plan.dt = h; boat.update(h, i * h, { rudder: 0, trim: 0, crewed: true }); drawExtraRig(model, st, boat.debug.mainClear, plan, h, i * h, 0.62, createMainClearance); yard.update(h, 0); }
  const L = fl.shown, T = tags(fl.solid), why = fl.debug.why.join('; ');
  if (F.fits(tier, 'carving')) ok(`${id}: the transom carving is built (both sides or the crest), with the rope moulding`, T.has('flagscarve') && T.has('flagsrope') && fl.debug.carveMade === 2, why);
  if (F.fits(tier, 'scrolls')) ok(`${id}: the bow scrolls are built on both bows`, T.has('flagsbow') && fl.debug.bowMade === 2, why);
  if (F.fits(tier, 'gilt')) ok(`${id}: the gilt cove line is built`, T.has('flagscove'), why);
  if (fl.solid) ok(`${id}: the carving's mesh is sound`, finite(fl.solid) && fl.solid.parent === fl.group);
  // the badge: measured on the full mainsail and inside it
  const b = fl.debug.badge, m = fl.debug.measured;
  ok(`${id}: the sail badge is measured on her mainsail and fits inside it`, !!(b && m && b.w > 0.15 && b.h > 0.15 && b.y - b.h / 2 >= F.N.badgeLo * m.luff - 1e-6 && b.y + b.h / 2 <= F.N.badgeHi * m.luff + 1e-6
    && b.x + b.w / 2 <= m.foot + (m.top - m.foot) * ((b.y + b.h / 2) / m.luff) + 1e-6 && b.x - b.w / 2 >= 0 && fl.debug.emblemOn === 1), { b, m });
  // the badge is drawn by what draws her mainsail: on a boat whose sails are one mesh (ship.js makeSailBatch) the batch's
  // material, on the mainsail's vertices only (the sail's own material is on no layer there and never drawn)
  { const B = model.sailBatch, main = fl.debug.mainSail(), part = B && B.userData.sailParts.find((p) => p.s === main), mat = fl.debug.emblemMaterial;
    if (part) {
      const a = B.geometry.attributes.aSailMain.array, ones = a.reduce((n, x) => n + (x === 1), 0), onMain = a.subarray(part.v0, part.v0 + part.n).every((x) => x === 1);
      const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' };
      mat.onBeforeCompile(sh, null);
      ok(`${id}: the badge is drawn through the sails' batch, on her mainsail only`, mat === B.material && main.layers.mask === 0 && B.layers.isEnabled(0) && ones === part.n && onMain
        && sh.fragmentShader.includes('uEmbOn > 0.5 && vSailMain > 0.5') && sh.uniforms.uEmbOn && sh.uniforms.uEmbOn.value === 1 && B.material.customProgramCacheKey() !== main.material.customProgramCacheKey(), { ones, n: part.n, same: mat === B.material });
    } else ok(`${id}: the badge is drawn by her one sail's own material`, !!main && mat === main.material && main.layers.isEnabled(0));
  }
  // the burgee
  if (F.burgeeFlies(tier)) ok(`${id}: her burgee flies, over her rig`, model.burgee.scale.x > 0.5 && model.burgee.position.y > 4, model.burgee.position.toArray().map((q) => +q.toFixed(2)));
  // the signal flags at anchor with the sails down, struck under sail
  if (F.fits(tier, 'signal')) {
    st.hoist = 0; for (let i = 0; i < 100; i++) yard.update(h, 0);
    const s = fl.signal, n = s ? s.geometry.attributes.position.count / 6 : 0;
    ok(`${id}: dressed overall at anchor (${Math.round(n / 9)} flags), the line from her bow over every masthead to a quarter`, !!s && s.visible && n / 9 >= 6 && finite(s) && fl.debug.lastLine.length === (RIG[tier].masts.length + 1), { legs: fl.debug.lastLine.length, why: fl.debug.why.filter((q) => /line/.test(q)) });
    st.hoist = 1; yard.update(h, 0); ok(`${id}: struck when the sails go up`, !s || !s.visible);
  }
  fl.giveAll({}); yard.update(h, 0);
  ok(`${id}: as built again: nothing of it drawn`, !fl.solid && !fl.signal && fl.debug.emblemOn === 0);
}

// ── co-op: the host sends the look of the boat she sails; a guest draws the host's, not her own ──
{
  const w = {}, sH = { g: { flags: { v: 1, boats: { 1: { look: { carving: 1, emblem: 3 }, paid: { carving: [1], emblem: [3] } } } } }, on() {}, emit() {}, save() {} };
  const yH = { record: Y.cleanYard({ tier: 1 }), update() {} }; yH.shown = yH.record;
  F.createFlags({ state: sH, boat, yard: yH, net: { mode: 'host' }, w, tools: { cast: () => null, gearCloud: () => ({ near: () => false, hit: '' }), plateMesh: () => null } }); yH.update(0, 0);
  ok('the host sends her boat\'s look', w.flags === F.encodeFlags({ carving: 1, emblem: 3 }), w.flags);
  const sG = { g: {}, on() {}, emit() {}, save() {} }, yG = { record: Y.cleanYard({ tier: 1 }), update() {} }; yG.shown = yG.record;
  const guest = F.createFlags({ state: sG, boat, yard: yG, net: { mode: 'guest', hostPresence: () => ({ w }) }, tools: { cast: () => null, gearCloud: () => ({ near: () => false, hit: '' }), plateMesh: () => null } }); yG.update(0, 0);
  ok('a guest draws the host\'s look (and keeps her own record empty)', guest.shown.carving === 1 && guest.shown.emblem === 3 && JSON.stringify(sG.g.flags.boats) === '{}', guest.shown);
}
console.log(fails ? `${fails} FAILED` : 'all ok');
process.exit(fails ? 1 : 0);
