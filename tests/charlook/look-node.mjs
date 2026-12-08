// node --import ./tests/zone/on-index.mjs tests/charlook/look-node.mjs
// Skills (skills.js): the curve, the caps, save and load, every effect bounded, the practice hooks. Looks (looks-char.js): ownership,
// buying, the co-op code, old and broken saves. The mesh (character.js): every piece of clothing in every build stays within the
// triangle budget, restyle keeps the skeleton. char-ui.js in node with stand-ins: found and given clothes, the beach hook, the save.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const SK = await import('../../skills.js');
const LK = await import('../../looks-char.js');
const CH = await import('../../character.js');
const fails = []; let n = 0;
const ok = (c, m, info = '') => { n++; if (!c) { fails.push(m); console.log('FAIL ' + m + (info !== '' ? '  [' + JSON.stringify(info) + ']' : '')); } };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// ─────────────── skills: the curve (docs/PROGRESSION.md: 50% at the start, full after 6 hours) ───────────────
{
  const T = SK.SKILL_TABLE, r = SK.emptySkills();
  ok(T.start === 0.5 && T.hours === 6, 'the table: 50% start, 6 hours');
  for (const s of SK.SKILLS) ok(near(SK.levelOf(r, s.id), 0.5), `${s.id}: a new hand is at 50%`);
  SK.practise(r, 'sailing', 3 * 3600);
  ok(near(SK.levelOf(r, 'sailing'), 0.75), 'three hours of sailing: 75%', SK.levelOf(r, 'sailing'));
  SK.practise(r, 'sailing', 3 * 3600);
  ok(near(SK.levelOf(r, 'sailing'), 1), 'six hours: 100%');
  SK.practise(r, 'sailing', 100 * 3600);
  ok(near(SK.levelOf(r, 'sailing'), 1) && r.p.sailing === 6 * 3600, 'capped at 100%: more practice changes nothing', r.p.sailing);
  ok(near(SK.levelOf(r, 'fishing'), 0.5), 'practice in one skill leaves the others alone');
  for (const bad of [-5, NaN, Infinity, 'x', null]) { const b = SK.practise(r, 'fishing', bad); ok(r.p.fishing === 0, `practise ignores ${bad}`); }
  ok(SK.practise(r, 'juggling', 100).level === SK.SKILL_TABLE.start, 'an unknown skill is ignored');
  // titles step up as the level rises, five of them, and a step is reported once
  const q = SK.emptySkills(); let ups = 0; for (let i = 0; i < 6 * 60; i++) if (SK.practise(q, 'diving', 60).up) ups++;
  ok(ups === 4, 'four title steps from the first to the fifth', ups);
  ok(SK.titleOf('diving', 0.5).name === SK.SKILLS.find((s) => s.id === 'diving').titles[0] && SK.titleOf('diving', 1).name === SK.SKILLS.find((s) => s.id === 'diving').titles[4], 'first and last titles');
}
// ─────────────── skills: save and load ───────────────
{
  const r = SK.emptySkills(); SK.practise(r, 'cooking', 1234.5); SK.practise(r, 'spotting', 99);
  const back = SK.cleanSkills(JSON.parse(JSON.stringify(r)));
  ok(JSON.stringify(back) === JSON.stringify(r), 'a record round-trips through JSON');
  for (const raw of [undefined, null, 7, 'x', [], {}, { p: null }, { p: { sailing: 'lots', fishing: -9, diving: 1e12, cooking: NaN } }]) {
    const c = SK.cleanSkills(raw);
    ok(c.v === 1 && SK.SKILLS.every((s) => Number.isFinite(c.p[s.id]) && c.p[s.id] >= 0 && c.p[s.id] <= 6 * 3600), 'a broken record loads safely: ' + JSON.stringify(raw), c);
  }
  const old = SK.cleanSkills(undefined);
  ok(SK.SKILLS.every((s) => near(SK.levelOf(old, s.id), 0.5)), 'an old save (no skills) starts everyone at 50%');
}
// ─────────────── skills: every effect bounded, and a new hand changes nothing ───────────────
{
  const E = SK.SKILL_TABLE.effect, base = SK.effectsOf(SK.emptySkills());
  ok(base.strike === 1 && base.breath === 1 && base.cookHead === 0 && base.spot === 1, 'a new hand: no change to strike, breath, cooking, spotting', base);
  ok(JSON.stringify(SK.FX) === JSON.stringify(SK.effectsOf(SK.emptySkills())), 'FX defaults are a new hand\'s (modules that read FX behave as before without the game)');
  for (let i = 0; i <= 40; i++) {
    const r = SK.emptySkills(); for (const s of SK.SKILLS) r.p[s.id] = (i / 40) * 7 * 3600;   // past the cap too
    const f = SK.effectsOf(r);
    ok(f.strike >= 1 && f.strike <= 1 + E.fishing.strike + 1e-12, 'strike bounded', f.strike);
    ok(f.breath >= 1 && f.breath <= 1 + E.diving.breath + 1e-12, 'breath bounded', f.breath);
    ok(f.cookHead >= 0 && f.cookHead <= E.cooking.head + 1e-12, 'cooking head start bounded', f.cookHead);
    ok(f.spot >= 1 && f.spot <= 1 + E.spotting.range + 1e-12, 'spotting bounded', f.spot);
    ok(f.trimQ >= E.sailing.trimQ[0] - 1e-12 && f.trimQ <= E.sailing.trimQ[1] + 1e-12 && f.trimOff <= E.sailing.trimOff[0] + 1e-12 && f.trimOff >= E.sailing.trimOff[1] - 1e-12, 'trim hint bounds', f);
  }
  ok(E.fishing.strike <= 0.2 && E.diving.breath <= 0.2 && E.cooking.head <= 0.25 && E.spotting.range <= 0.3, 'the effects are small (at most 20-30%)');
  ok(E.cooking.head < 0.62, 'the cooking head start stays short of the gold band (62%)');
  // the trim note: only from the hint the boat gives, never instead of the boat's own hint
  const fx = SK.effectsOf(SK.emptySkills());
  ok(SK.trimNoteFor(fx, true, 0.5, 0.9, 0.6, '') === 'Haul in a touch' && SK.trimNoteFor(fx, true, 0.5, 0.3, 0.6, '') === 'Ease out a touch', 'trim note: haul in, ease out');
  ok(SK.trimNoteFor(fx, true, 0.5, 0.9, 0.6, 'Sails luffing') === '' && SK.trimNoteFor(fx, false, 0.5, 0.9, 0.6, '') === '' && SK.trimNoteFor(fx, true, 0.99, 0.9, 0.6, '') === '', 'trim note: quiet when the boat has its own hint, not sailing, or trimmed well');
  const full = SK.emptySkills(); full.p.sailing = 6 * 3600; const fxf = SK.effectsOf(full);
  ok(SK.trimNoteFor(fx, true, 0.9, 0.66, 0.6, '') === '' && SK.trimNoteFor(fxf, true, 0.9, 0.66, 0.6, '') === 'Haul in a touch', 'a skilled sailor gets the finer hint');
}
// ─────────────── skills: the game part with stand-ins ───────────────
function fakeState(g = {}) {
  const fns = {}; const S = { g, paused: false, inter: [], on(e, f) { (fns[e] ??= []).push(f); }, emit(e, ...a) { for (const f of fns[e] || []) f(...a); },
    stat: (k) => (k === 'breathSeconds' ? 40 : 0), addInteractable(o) { S.inter.push(o); }, save() { S.saved = JSON.stringify(S.g); }, addMoney(n) { S.g.money += n; } };
  return S;
}
{
  const state = fakeState({ money: 0 }), player = { mode: 'helm', say(t) { player.message = t; } }, boat = { anchored: false, speed: 3, hoist: 1, trimQuality: 1, sheet: 0, idealSheet: 0, sailHint: '' };
  let st = { debris: 0, frenzies: 0 }; const activities = { status: () => ({ stats: st }) };
  const sk = SK.createSkills({ state, player, boat, activities });
  ok(state.stat('breathSeconds') === 40, 'breath unchanged for a new hand');
  for (let i = 0; i < 3600 * 4; i++) sk.update(0.25);   // an hour at the helm under way
  ok(near(state.g.skills.p.sailing, 3600, 1e-6), 'an hour under way at the helm counts an hour', state.g.skills.p.sailing);
  boat.anchored = true; for (let i = 0; i < 100; i++) sk.update(0.5); ok(near(state.g.skills.p.sailing, 3600, 1e-6), 'at anchor: no sailing practice');
  boat.anchored = false; boat.speed = 0.3; for (let i = 0; i < 100; i++) sk.update(0.5); ok(near(state.g.skills.p.sailing, 3600, 1e-6), 'drifting: no sailing practice');
  state.paused = true; boat.speed = 3; for (let i = 0; i < 100; i++) sk.update(0.5); ok(near(state.g.skills.p.sailing, 3600, 1e-6), 'paused: no practice'); state.paused = false;
  player.mode = 'dive'; for (let i = 0; i < 3600 * 4 * 6 + 8; i++) sk.update(0.25);   // the effects follow within a second
  ok(state.g.skills.p.diving === 6 * 3600 && near(state.stat('breathSeconds'), 40 * 1.12, 1e-9), 'six hours diving: full skill, 12% more breath', state.stat('breathSeconds'));
  state.emit('catch', { method: 'rod' }); state.emit('catch', { method: 'spear' }); state.emit('released', { method: 'rod' });
  ok(state.g.skills.p.fishing === 120, 'a rod catch and a release count, a speared fish does not (it is diving)', state.g.skills.p.fishing);
  state.emit('cooked', {}); ok(state.g.skills.p.cooking === 300, 'a dish counts five minutes of cooking');
  state.emit('sighting', 'whale'); for (let i = 0; i < 24; i++) sk.update(0.25); st = { debris: 2, frenzies: 1 }; for (let i = 0; i < 24; i++) sk.update(0.25);
  ok(state.g.skills.p.spotting === 90 + 240 + 120 + 0, 'a sighting, two debris and a frenzy count as spotting', state.g.skills.p.spotting);
  // save and load through the state
  const saved = JSON.parse(JSON.stringify(state.g)); state.g = saved; state.emit('load');
  ok(state.g.skills.p.diving === 6 * 3600 && state.g.skills.p.fishing === 120, 'the skills come back after a load');
  state.g = { money: 0 }; state.emit('load');
  ok(SK.FX.breath === 1 && SK.FX.strike === 1 && state.g.skills.p.diving === 0, 'a new game (or an old save) puts the effects back to a new hand\'s');
}

// ─────────────── looks: ownership, buying, the co-op code ───────────────
{
  const c = LK.emptyChar(), d = LK.defaultLook();
  ok(LK.SLOTS.every((s) => d[s] === 'none' || LK.owns(c, d[s])), 'the default look is all start clothes');
  ok(LK.WARDROBE.every((w) => ['start', 'sell', 'found', 'gift'].includes(w.from) && LK.SLOTS.includes(w.slot) && w.name && w.text), 'every item has a slot, a source, a name and a line');
  ok(LK.WARDROBE.filter((w) => w.from === 'sell').every((w) => w.seller && w.price > 0 && LK.SELLERS[w.seller]), 'every item for sale has a seller and a price');
  ok(LK.WARDROBE.filter((w) => w.from === 'found').every((w) => !w.price), 'found things are not for sale');
  const L = { ...d, top: 'oilskin', hat: 'rainhat' };
  const cl = LK.cleanLook(L, c);
  ok(cl.top === d.top && cl.hat === d.hat, 'a look with clothes you do not own falls back to your own', cl);
  let r = LK.buy(c, 'oilskin', 100); ok(!r.ok && /costs 260/.test(r.reason), 'too few coins: says the price', r.reason);
  r = LK.buy(c, 'oilskin', 300); ok(r.ok && r.cost === 260 && LK.owns(c, 'oilskin'), 'buying');
  r = LK.buy(c, 'oilskin', 300); ok(!r.ok && /already/.test(r.reason), 'buying twice is refused');
  r = LK.buy(c, 'rainhat', 9999); ok(!r.ok, 'a found hat cannot be bought');
  ok(LK.grant(c, 'rainhat') && !LK.grant(c, 'rainhat') && !LK.grant(c, 'crown'), 'grant: new once, never twice, unknown never');
  ok(LK.cleanLook(L, c).top === 'oilskin' && LK.cleanLook(L, c).hat === 'rainhat', 'owned now: worn');
  // the code: every item, every body choice, round trip
  let bad = 0, rnd = 1; const pick = (a) => a[(rnd = (rnd * 16807) % 2147483647) % a.length];
  const T = LK.LOOK_TABLE;
  for (let i = 0; i < 2000; i++) {
    const look = { build: pick(T.builds)[0], skin: rnd % T.skins.length, hair: pick(T.hairStyles)[0], hairCol: pick([0, 1, 2, 3, 4, 5, 6, 7]), iris: pick([0, 1, 2, 3, 4]), eyes: pick(T.eyes)[0], brows: pick(T.brows)[0], nose: pick(T.noses)[0], beard: pick(T.beards)[0], freckles: !!(rnd & 1), lashes: !!(rnd & 2) };
    for (const s of LK.SLOTS) { const opts = LK.WARDROBE.filter((w) => w.slot === s).map((w) => w.id); if (s === 'hat' || s === 'neck' || s === 'dive') opts.push('none'); look[s] = pick(opts); }
    const code = LK.encodeLook(look), back = LK.decodeLook(code);
    if (!LK.isLookCode(code) || code.length > 64 || JSON.stringify(back) !== JSON.stringify(LK.cleanLook(look))) bad++;
  }
  ok(bad === 0, '2000 random looks round-trip through the co-op code', bad);
  for (const s of [null, 5, '', 'islander', 'c1', 'c1' + 'z'.repeat(23), 'c1' + '!'.repeat(23), 'x1' + '0'.repeat(23), 'c1' + '0'.repeat(30)]) {
    let threw = false, v; try { v = LK.decodeLook(s); LK.rigOptsFor(s); } catch (e) { threw = true; }
    ok(!threw, 'decodeLook never throws: ' + JSON.stringify(s));
  }
  ok(LK.decodeLook('islander') === null && !LK.isLookCode('islander') && LK.rigOptsFor('islander').palette === 'islander', 'a palette name stays a palette name (players without a look)');
  ok(LK.shirtOf(LK.encodeLook({ ...d, top: 'driftshirt' })) === LK.ITEM.driftshirt.look.c.shirt, 'the name-tag colour is the shirt');
  // old and broken saves
  for (const raw of [undefined, null, 'x', [], { owned: 'all' }, { owned: ['crown', 'oilskin'], look: { top: 'crown', skin: 99, build: 'giant' }, rescues: -4, finds: 'many' }]) {
    const k = LK.cleanChar(raw);
    ok(Array.isArray(k.owned) && k.owned.every((id) => LK.ITEM[id]) && k.rescues >= 0 && k.finds >= 0 && (k.look === null || LK.SLOTS.every((s) => k.look[s] === 'none' || LK.owns(k, k.look[s]))), 'a broken char record loads safely: ' + JSON.stringify(raw), k);
  }
  const k = LK.cleanChar({ owned: ['crown', 'oilskin'], look: { top: 'crown', skin: 99, build: 'giant' } });
  ok(k.owned.includes('oilskin') && !k.owned.includes('crown') && k.look.top === d.top && k.look.skin === d.skin && k.look.build === d.build, 'unknown things are dropped, the rest kept', k.look);
  ok(LK.cleanChar(undefined).look === null, 'an old save has no look (the lobby colours are kept)');
  // period clothes: no modern words in the wardrobe
  const words = LK.WARDROBE.map((w) => w.name + ' ' + w.text).join(' ');
  ok(!/zip|nylon|neoprene|sneaker|trainer|t-shirt|hoodie|jeans|plastic|rubber|velcro|sunglasses/i.test(words), 'sailing-era words only', words.match(/zip|nylon|neoprene|sneaker|trainer|t-shirt|hoodie|jeans|plastic|rubber|velcro|sunglasses/i));
  ok(!/!/.test(words), 'no exclamation marks');
}

// ─────────────── the mesh: every item in every build within budget; restyle ───────────────
{
  const BUD = { near: 8500, far: 3800 };
  let maxN = 0, maxF = 0, worst = '';
  const d = LK.defaultLook(), own = { owned: LK.WARDROBE.map((w) => w.id) };
  const looks = [];
  for (const b of LK.LOOK_TABLE.builds) for (const w of LK.WARDROBE) looks.push({ ...d, build: b[0], [w.slot]: w.id, dive: w.slot === 'dive' ? w.id : 'woolcostume' });
  looks.push({ ...d, hat: 'rainhat', top: 'oilskin', legs: 'oilskintrousers', feet: 'quayboots', neck: 'redkerchief', hair: 'curls', beard: 'full', build: 'sturdy' });
  looks.push({ ...d, hat: 'watchcap', top: 'smock', legs: 'wooltrousers', feet: 'deckshoes', hair: 'pony', beard: 'stubble', freckles: true, lashes: true });
  const rig = CH.buildCharacter(LK.lookOpts(looks[0]));
  const bones0 = rig.root.children.length, skel = rig.mesh?.skeleton ?? null;
  for (const L of looks) {
    rig.restyle(LK.lookOpts(LK.cleanLook(L, own)));
    for (const g of rig.geometries) { const t = g.attributes.position.count / 3; }
    const s = rig.stats; if (s.triangles > maxN) { maxN = s.triangles; worst = JSON.stringify(L); } maxF = Math.max(maxF, s.trianglesFar);
    for (const sg of rig.geometries.slice(2)) { const t = sg.attributes.position.count / 3; if (t > BUD.near) { maxN = Math.max(maxN, t); worst = 'suit ' + L.dive; } }
  }
  ok(maxN <= BUD.near, `every look within ${BUD.near} triangles near`, { maxN, worst });
  ok(maxF <= BUD.far, `every look within ${BUD.far} triangles far`, maxF);
  console.log(`mesh: ${looks.length} looks, at most ${maxN} triangles near and ${maxF} far`);
  ok(rig.root.children.length === bones0 && (rig.mesh?.skeleton ?? null) === skel, 'restyle keeps the skeleton');
  rig.restyle(LK.lookOpts({ ...d, build: 'slight', dive: 'woolcostume' }));
  ok(rig.build === 'slight' && rig.geometries.length === 4, 'the costume comes as a near and a far mesh');
  rig.setSuit(true); ok(rig.suit === true, 'setSuit puts it on'); rig.setSuit(false); ok(rig.suit === false, 'and takes it off');
  // the maker's picture of the costume (suit.bare): no dive knife and no creel strap over it; the suit worn in the game keeps them
  { const o = LK.lookOpts({ ...d, build: 'slight', dive: 'woolcostume' }), tri = (op) => CH.buildCharacter(op).geometries.slice(2).map((g) => g.attributes.position.count / 3), game = tri(o), bare = tri({ ...o, suit: { ...o.suit, bare: true } });
    ok(bare[0] < game[0] && bare[1] < game[1], 'the costume picture has no knife and no strap', `near ${game[0]} to ${bare[0]}, far ${game[1]} to ${bare[1]}`);
    ok(tri(o)[0] === game[0], 'the suit in the game still has them (same triangles on a second build)'); }
  // a restyle while diving does not show the hat, even for one frame; on the surface it does
  { const r2 = CH.buildCharacter(LK.lookOpts({ ...d, hat: 'strawhat' })); r2.inDive = true; r2.restyle(LK.lookOpts({ ...d, hat: 'strawhat', top: d.top })); ok(r2.hasHat && r2.hat.visible === false, 'restyle while diving: the hat stays off');
    r2.inDive = false; r2.restyle(LK.lookOpts({ ...d, hat: 'strawhat' })); ok(r2.hat.visible === true, 'restyle on the surface: the hat is on'); }
}

// ─────────────── char-ui.js with stand-ins: given and found clothes, the beach hook, the save ───────────────
{
  const UI = await import('../../char-ui.js');
  const THREE = await import('three');
  const state = fakeState({ money: 500 });
  const rig = CH.buildCharacter({ palette: 'islander' }), helm = CH.buildCharacter({ palette: 'islander' });
  const cap = new THREE.Group(); const hold = new THREE.Group(); hold.userData.rig = helm; cap.add(hold);
  const player = { model: { userData: { rig } }, captain: cap, say(t) { player.message = t; }, _t: 0 };
  const sent = []; const net = { setPresence: (p) => sent.push(p) };
  const world = { hut: { x: 10, z: 5 }, boxes: [{ hut: true, rot: 0.3 }], obstacles: [], groundAt: () => 2 };
  let takeN = 0; const activities = { takeFind: () => { takeN++; return { ok: true, text: 'A shell.' } } };
  let onItem = null; const wrecks = { onItem: (f) => { onItem = f; } };
  const menu = { onNewGame: () => 'reset' };
  const scene = new THREE.Scene();
  const L = UI.createCharLooks({ scene, state, player, renderer: null, menu, net, world, activities, wrecks });
  ok(state.inter.some((i) => i.id === 'sea-chest') && world.obstacles.length === 1 && scene.getObjectByName('sea-chest'), 'the sea chest is placed, usable and solid');
  ok(scene.getObjectByName('sea-chest').geometry.attributes.position.count / 3 < 400, 'the chest is a small mesh');
  ok(L.code === '' && sent.length === 0, 'no look yet: nothing sent, the lobby colours stay');
  ok(menu.onNewGame() === 'reset', 'the new-game hook still runs what was there (no document in node, so no panel)');
  // the beach: the third find picked up
  for (let i = 0; i < 2; i++) activities.takeFind({}, {}); await new Promise((r) => queueMicrotask(r));
  ok(!LK.owns(state.g.char, 'driftshirt') && state.g.char.finds === 2, 'two finds: nothing yet');
  activities.takeFind({}, {}); await new Promise((r) => queueMicrotask(r));
  ok(LK.owns(state.g.char, 'driftshirt') && /sea chest/.test(player.message) && takeN === 3, 'the third find brings the shirt', player.message);
  // a rescue, Kestrel Light, the wreck off Whalebone
  state.emit('rescue', { kind: 'ship' }); ok(LK.owns(state.g.char, LK.RESCUE_GIFTS[0]), 'the first rescue gives the first gift');
  state.emit('rescue', { kind: 'swimmer' }); ok(state.g.char.rescues === 1, 'only ships count');
  state.emit('landmark', 'lighthouse'); ok(LK.owns(state.g.char, 'rainhat'), 'Kestrel Light: the rain hat');
  onItem({ id: 'x', kind: 'item', wreck: 'galleon' }); ok(!LK.owns(state.g.char, 'bluecoat'), 'other wrecks: no coat');
  onItem({ id: 'x', kind: 'item', wreck: 'sub' }); ok(LK.owns(state.g.char, 'bluecoat'), 'the wreck off Whalebone: the coat');
  // wear and save (the panel's wear() goes through apply())
  state.g.char.look = LK.cleanLook({ ...LK.defaultLook(), top: 'driftshirt', hat: 'rainhat', build: 'sturdy' }, state.g.char); L.apply();
  ok(rig.palette.shirt === LK.ITEM.driftshirt.look.c.shirt && rig.hatKind === 'souwester' && helm.build === 'sturdy', 'the player and the helm sailor wear it', [rig.palette.shirt, rig.hatKind, helm.build]);
  ok(sent.length === 1 && LK.decodeLook(sent[0].lk).top === 'driftshirt', 'the look code goes into the presence');
  const saved = JSON.parse(JSON.stringify(state.g)); state.g = saved; state.emit('load');
  ok(state.g.char.look.top === 'driftshirt' && LK.owns(state.g.char, 'bluecoat') && state.g.char.rescues === 1, 'the wardrobe comes back after a load');
  state.g = { money: 0 }; state.emit('load');
  ok(rig.palette.shirt === CH.PALETTES.islander.shirt && L.code === '' && sent[sent.length - 1].lk === null, 'an old save puts the lobby colours back');
}

console.log(`${n - fails.length} of ${n} passed`);
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
