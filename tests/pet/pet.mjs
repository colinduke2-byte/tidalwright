// The ship's pet (pet.js). Prints PASS or FAIL for each check and exits 1 if any failed.
//   node --import ./tests/zone/on-index.mjs tests/pet/pet.mjs [--quick]     (--quick: 40 s of sailing per boat instead of 120)
// 1 buying (price, one pet at a time, not enough money) and naming (filters, the market tab typed by hand, the pet's own prompt)
// 2 the pet stays on the deck and out of the hull, the rig and the water for 2 minutes of sailing with heel, on every boat tier (0 to 5)
//   (cat on every tier; the parrot on the roof or the deck of every tier, too)
// 3 a landed fish brings the cat to beg; E feeds it from the bag; E pets it; the mood moves
// 4 a bird near, rain and a dolphin pod: the cat watches, hides; the parrot squawks
// 5 save and load keep it (and an old save without a pet loads); a new game has none
// 6 co-op: a guest sees the host's pet on the host's boat
import { createRequire } from 'module';
import { open } from '../zone/harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const QUICK = process.argv.includes('--quick');
const SAIL_S = QUICK ? 40 : 120;
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };

const h = await open('index.html', 'play=1&hour=12&mute=1', { width: 640, height: 360 });
h.page.setDefaultTimeout(600000);
const ev = (fn, a) => h.page.evaluate(fn, a);
await ev(() => { localStorage.clear(); const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.weather.force('calm', { instant: true }); });

// ---------------------------------------------------------------- 1 buying and naming
{
  const r = await ev(() => {
    const tw = window.__tw, P = tw.pet, S = tw.state; S.g.money = 30; S.g.bag.length = 0;
    const poor = P.buy('cat', 'Biscuit');
    S.g.money = 500;
    const a = P.buy('cat', 'Biscuit');
    const money = S.g.money, rec = { ...P.rec };
    const again = P.buy('parrot', 'Polly');
    return { poor, a, money, rec, again, has: P.has };
  });
  ok('buy: not enough money is refused and says why', r.poor.ok === false && /Not enough money/.test(r.poor.reason) && /40 coins/.test(r.poor.reason), r.poor.reason);
  ok('buy: a cat costs 40 coins and is aboard', r.a.ok && r.money === 460 && r.has && r.rec.type === 'cat' && r.rec.name === 'Biscuit', JSON.stringify(r.rec));
  ok('buy: only one pet at a time', r.again.ok === false && /one pet/.test(r.again.reason), r.again.reason);
  const n = await ev(() => {
    const P = window.__tw.pet, o = {};
    o.long = P.rename('Bartholomew the Third of Gullhaven').name;
    o.markup = P.rename('<b>Tam</b> & "co"').name;
    o.empty = P.rename('   ').ok;
    o.lower = P.rename('pepper').name;
    o.rec = P.rec.name;
    return o;
  });
  ok('name: a long name is cut to 14 characters', n.long.length <= 14 && n.long.startsWith('Bartholomew'), n.long);
  ok('name: markup and symbols are removed', n.markup === 'Tam co', n.markup);
  ok('name: an empty name is refused', n.empty === false);
  ok('name: the first letter is a capital and the record keeps it', n.lower === 'Pepper' && n.rec === 'Pepper', n.rec);
}
// the market tab, typed by hand: the letter E in a name must not close the panel
{
  await ev(() => { const tw = window.__tw; tw.state.save(); tw.state.newGame(); tw.state.g.money = 300; tw.player.setMode('walk', { x: tw.market.stall.front.x, z: tw.market.stall.front.z }); tw.advance(0.3); tw.market.unlockAll(); tw.market.open(); });
  await h.page.click('.twm-groups [data-group="more"]');   // Phase 14 (SH-03): the market's tabs sit in groups; pick the group first
  await h.page.click('.twm-tabs button[data-tab="pet"]');
  await h.page.focus('input[data-key="pet-name"]');
  await h.page.keyboard.type('Pepper Ee');
  const open1 = await ev(() => window.__tw.market.isOpen);
  ok('market tab: typing a name with the letter E keeps the market open', open1 === true);
  await h.page.click('button[data-act="pet-buy"][data-type="cat"]');
  const t = await ev(() => { const P = window.__tw.pet; return { has: P.has, name: P.rec && P.rec.name, money: window.__tw.state.g.money, note: document.querySelector('.twm-note')?.textContent }; });
  ok('market tab: Bring aboard buys the cat with the typed name', t.has && t.name === 'Pepper Ee' && t.money === 260, JSON.stringify(t));
  const shown = await ev(() => document.querySelector('.twp-own b')?.textContent);
  ok('market tab: then it shows the pet and a rename field', shown === 'Pepper Ee', shown);
  await ev(() => window.__tw.market.close());
}
// the pet's own prompt: an unnamed pet asks for a name with E
{
  const r = await ev(() => {
    const tw = window.__tw, P = tw.pet; P.rename('X'); P.rec.name = ''; tw.state.g.pet = P.rec;
    tw.player.setMode('helm'); tw.advance(0.3); tw.crew.standAt(0, 0.2); tw.advance(0.3);
    const d = P.debug; const sp = d.spot('sun'); d.place(sp.x, sp.z); d.force('idle', 60); tw.advance(0.1);
    const near = P.view();
    const pl = tw.crew.debug.my; pl.lx = near.x + 0.4; pl.lz = near.z; tw.advance(0.05); tw.advance(0.3);
    return { prompt: tw.player.prompt };
  });
  ok('prompt: an unnamed pet offers "E name ..."', /^E name /.test(r.prompt), r.prompt);
  await ev(() => { const tw = window.__tw; tw.pressed.add('KeyE'); tw.advance(0.1); });
  const dlg = await h.page.$('.twp-dlg input');
  ok('prompt: E opens the naming field', !!dlg);
  if (dlg) {
    await dlg.fill('');
    await h.page.keyboard.type('Marmalade Jam Toast');
    await h.page.keyboard.press('Enter');
    const nm = await ev(() => ({ n: window.__tw.pet.rec.name, open: !!document.querySelector('.twp-dlg') }));
    ok('prompt: Enter keeps the name (cut to 14) and closes the field', nm.n === 'Marmalade Jam' && !nm.open, JSON.stringify(nm));
  }
}

// ---------------------------------------------------------------- 2 deck, every tier, with heel
const TIERS = ['sloop', 'cutter', 'schooner', 'three-master', 'dinghy', 'skiff'];
for (const type of ['cat', 'parrot']) for (let tier = 0; tier <= 5; tier++) {
  const r = await ev(async ([type, tier, SAIL_S]) => {
    const tw = window.__tw, S = tw.state, P = tw.pet;
    const Y = await import('./shipyard.js'), { RIG } = await import('./ship.js'), T = await import('./crew.js');
    S.g.yard = Y.cleanYard({ tier, owned: [0, 1, 2, 3, 4, 5], up: {} }, true); tw.yard.preview(null); tw.advance(0.2);
    if ((tw.yard.shown.tier | 0) !== tier) return { err: 'the yard did not take tier ' + tier };
    // a fresh pet of this type (the one pet is replaced for the test)
    S.g.pet = undefined; delete S.g.pet; S.emit('load', S.g);
    S.g.money = 1000; const b = P.buy(type, type === 'cat' ? 'Pepper' : 'Polly', 0); if (!b.ok) return { err: b.reason };
    tw.weather.force('squall', { instant: true }); S.g.time = 12 / 24 * 1200;
    tw.boat.setAnchor && tw.boat.setAnchor(false);
    tw.boat.position.set(300, 0, -400); tw.boat.heading = 0.6; tw.boat.speed = 3;
    tw.player.setMode('helm'); tw.advance(0.5); tw.crew.standAt(0, tier >= 4 ? -1.7 : 0.4); tw.advance(0.3);
    const G = RIG[tier], D = G.deck;
    const W = (z) => { const Z = D.Z; if (z <= Z[0]) return D.W[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return D.W[i - 1] + (D.W[i] - D.W[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return D.W[Z.length - 1]; };
    const Yd = (z) => { const Z = D.Z; if (z <= Z[0]) return D.Y[0]; for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return D.Y[i - 1] + (D.Y[i] - D.Y[i - 1]) * (z - Z[i - 1]) / (Z[i] - Z[i - 1]); return D.Y[Z.length - 1]; };
    const houses = (G.houses || []).filter((x) => x), masts = G.masts || [];
    const worst = { n: 0, hull: 0, house: 0, mast: 0, water: 0, floor: 0, outline: 0, heel: 0, pitch: 0, minWater: 9, minRail: 9, acts: {}, moved: 0 };
    let last = null, steps = 0;
    const gp = tw.boat.group;
    const sample = () => {
      const v = P.view();
      // below decks in a squall (a boat with a cabin): sheltered, a state the game reports (shown false, act 'below'), counted as a sample
      if (!v.shown && v.act === 'below') { worst.n++; worst.acts.below = (worst.acts.below || 0) + 1; return; }
      if (!v.shown) { return; }
      worst.n++;
      const parrot = v.type === 'parrot', x = v.x, z = v.z;
      // the outline of the deck, with the rail's margin
      const w = W(z) - 0.05;
      if (!(Math.abs(x) <= w + 1e-6) || z < D.zmin - 0.02 || z > D.zmax + 0.02) { if (!(parrot && tier <= 3)) worst.outline++; }
      // inside a deck house or at a mast: only the parrot's roof perch may be over a house
      for (const hs of houses) if (Math.abs(x) < hs.w + 0.04 && z > hs.z0 - 0.03 && z < hs.z1 + 0.03) { if (!(parrot && v.y > Yd(z) + hs.h - 0.05)) worst.house++; }
      for (const m of masts) { if (tier && Math.abs(x) < 0.2 && Math.abs(z - m.z) < 0.2 && !(parrot && v.y > 1.0)) worst.mast++; }
      // on the deck: its feet at the deck height (the cat), or on a roof or the deck (the parrot)
      if (!parrot && Math.abs(v.y - Yd(z)) > 0.03) worst.floor++;
      if (parrot && v.y < Yd(z) - 0.03) worst.hull++;
      worst.minRail = Math.min(worst.minRail, W(z) - Math.abs(x));
      // the water: the world height of its feet against the sea there
      gp.updateMatrixWorld(true);
      const root = P.debug.rigRoot; if (!root) return;
      const wp = root.getWorldPosition(new tw.boat.group.position.constructor());
      const sea = tw.ocean.heightAt(wp.x, wp.z, tw.clock.t);
      worst.minWater = Math.min(worst.minWater, wp.y - sea);
      if (wp.y < sea + (G.small ? -0.4 : 0.05) + (G.small ? base : 0)) worst.water++;
      worst.heel = Math.max(worst.heel, Math.abs(gp.rotation.z)); worst.pitch = Math.max(worst.pitch, Math.abs(gp.rotation.x));
      worst.acts[v.act] = (worst.acts[v.act] || 0) + 1;
      if (last) worst.moved += Math.hypot(x - last.x, z - last.z); last = { x, z };
    };
    // a small open boat has her floor near the waterline: measure how deep her floor sits in the calm first, then allow the squall's waves on top
    let base = 0;
    if (G.small) {
      tw.weather.force('calm', { instant: true }); tw.advance(2, 1 / 30); sample(); sample();
      base = worst.minWater; worst.minWater = 9; worst.water = 0; worst.n = 0; worst.acts = {}; worst.moved = 0; last = null;
      tw.weather.force('squall', { instant: true });
    }
    // 2 minutes (or --quick) of sailing: the player strolls the deck, the pet is sent to every place it can be (the sun, the hatch, the storm spots) and wanders
    const sp = P.debug.layout.spots, goals = [sp.sun, sp.night, sp.stormL, sp.stormR];
    let gi = 0;
    for (let s = 0; s < SAIL_S * 2; s++) {
      tw.advance(0.5, 1 / 30);
      if (s % 24 === 5 && !parrot(type)) { const g = goals[gi++ % goals.length]; P.debug.goto(g.x, g.z, 'sit'); }
      if (s % 24 === 5 && type === 'parrot') { const n = P.debug.layout.perches.length; if (n > 1) P.debug.hop((gi++ % n)); }
      if (s % 10 === 3) { const my = tw.crew.debug.my; const q = P.debug.layout.nearest(Math.sin(s) * 0.7, (P.debug.layout.zLo + P.debug.layout.zHi) / 2 + Math.cos(s * 0.7) * 1.5); if (q) { my.lx = q.x; my.lz = q.z; } }
      for (let k = 0; k < 4; k++) { tw.advance(0.125, 1 / 30); sample(); }
    }
    function parrot(t) { return t === 'parrot'; }
    return { tier, worst, base, n: worst.n, cells: P.debug.layout.n, perches: P.debug.layout.perches.length };
  }, [type, tier, SAIL_S]);
  if (r.err) { ok(`${type}, ${TIERS[tier]}: set up`, false, r.err); continue; }
  const w = r.worst;
  ok(`${type}, ${TIERS[tier]}: stays on deck, out of the hull, house, mast and water (${w.n} samples, heel up to ${(w.heel * 57.3).toFixed(0)} deg, pitch ${(w.pitch * 57.3).toFixed(0)} deg)`,
    w.n > 40 && w.outline === 0 && w.house === 0 && w.mast === 0 && w.water === 0 && w.floor === 0 && w.hull === 0,
    `outline ${w.outline}, house ${w.house}, mast ${w.mast}, water ${w.water}, floor ${w.floor}, hull ${w.hull}, rail gap >= ${w.minRail.toFixed(2)} m, over the sea >= ${w.minWater.toFixed(2)} m${r.base ? ` (calm floor ${r.base.toFixed(2)} m)` : ''}, walked ${w.moved.toFixed(1)} m, free cells ${r.cells}, acts ${JSON.stringify(w.acts)}`);
}

// ---------------------------------------------------------------- 3 a landed fish, feeding, petting
{
  await ev(async () => {
    const tw = window.__tw, S = tw.state, P = tw.pet;
    const Y = await import('./shipyard.js'); S.g.yard = Y.cleanYard({ tier: 1, owned: [0, 1, 2, 3], up: {} }, true); tw.yard.preview(null); tw.advance(0.2);
    delete S.g.pet; S.emit('load', S.g); S.g.money = 500; P.buy('cat', 'Pepper', 0);
    tw.weather.force('calm', { instant: true }); S.g.time = 12 / 24 * 1200; tw.boat.speed = 0; tw.boat.position.set(300, 0, -400);
    tw.player.setMode('helm'); tw.advance(0.3); tw.crew.standAt(0, 0.2); tw.advance(0.3);
    P.debug.setOverride('noBirds', true);
    const q = P.debug.layout.nearest(0.5, 3); P.debug.place(q.x, q.z); P.debug.force('idle', 30);
    tw.crew.debug.my.lx = -0.5; tw.crew.debug.my.lz = 1.0; tw.advance(0.2);
  });
  const before = await ev(() => { const P = window.__tw.pet; return { act: P.act, mood: P.rec.mood }; });
  const after = await ev(() => {
    const tw = window.__tw, P = tw.pet;
    tw.state.addCatch({ speciesId: 'sardine', name: 'Sardine', length: 20, weight: 0.12, method: 'rod' }, { nearBoat: true });
    const acts = []; let begAt = -1;
    for (let k = 0; k < 120; k++) { tw.advance(0.1); const a = P.act; if (acts[acts.length - 1] !== a) acts.push(a); const v = P.view(), my = tw.crew.debug.my; if (a === 'beg' && begAt < 0 && Math.hypot(v.x - my.lx, v.z - my.lz) < 1.3) begAt = k / 10; }
    const v = P.view(), my = tw.crew.debug.my;
    return { acts, begAt, dist: Math.hypot(v.x - my.lx, v.z - my.lz), act: P.act };
  });
  ok('fish: a landed fish brings the cat to the player to beg', after.acts.includes('trot') && after.acts.includes('beg') && after.dist < 1.3 && after.begAt >= 0, `${before.act} -> ${after.acts.join(' > ')}; ${after.dist.toFixed(2)} m from you after ${after.begAt}s`);
  const f = await ev(() => {
    const tw = window.__tw, P = tw.pet, S = tw.state;
    S.g.bag.length = 0; S.addCatch({ speciesId: 'sardine', name: 'Sardine', length: 20, weight: 0.12, method: 'rod' }, { nearBoat: false });
    S.addCatch({ speciesId: 'tuna', name: 'Tuna', length: 90, weight: 20, method: 'rod' }, { nearBoat: false });
    P.rec.fed = 0.2; P.rec.mood = 0.4;
    const v = P.view(), my = tw.crew.debug.my; my.lx = v.x - 0.5; my.lz = v.z; tw.advance(0.1);
    const prompt = tw.player.prompt;
    tw.pressed.add('KeyE'); tw.advance(0.1);
    return { prompt, bag: S.g.bag.map((x) => x.speciesId), fed: P.rec.fed, mood: P.rec.mood, act: P.act, msg: tw.player.message };
  });
  ok('feed: a hungry pet offers "E feed ..." and takes the small fish, not the tuna', /^E feed Pepper$/.test(f.prompt) && f.bag.length === 1 && f.bag[0] === 'tuna' && f.fed > 0.99 && f.mood > 0.55 && f.act === 'eat', JSON.stringify(f));
  ok('feed: the message is plain and names the pet', /^Pepper eats the sardine/.test(f.msg || ''), f.msg);
  const p = await ev(() => {
    const tw = window.__tw, P = tw.pet; tw.advance(6);
    const v = P.view(), my = tw.crew.debug.my; my.lx = v.x - 0.5; my.lz = v.z; tw.advance(0.1);
    const prompt = tw.player.prompt, m0 = P.rec.mood; tw.pressed.add('KeyE'); tw.advance(0.1);
    return { prompt, m0, m1: P.rec.mood, act: P.act, msg: tw.player.message };
  });
  ok('pet: a fed pet offers "E pet ...", purrs and is happier', /^E pet Pepper$/.test(p.prompt) && p.m1 > p.m0 && p.act === 'purr' && /purrs/.test(p.msg || ''), JSON.stringify(p));
  const mo = await ev(() => {
    const tw = window.__tw, P = tw.pet; P.rec.mood = 0.9; P.rec.fed = 1; const m = P.rec.mood; tw.advance(120, 1 / 10); return { m, after: P.rec.mood, fed: P.rec.fed };
  });
  ok('mood: it fades slowly and never below a floor (no harsh penalty)', mo.after < mo.m && mo.after >= 0.29, JSON.stringify(mo));
  const hu = await ev(() => { const tw = window.__tw, P = tw.pet; P.rec.fed = 0; P.rec.mood = 0.5; P.debug.ageBy(3); return { mood: P.rec.mood, fed: P.rec.fed }; });
  ok('mood: a hungry, neglected pet is only quieter (mood stays at 0.2 or more)', hu.mood >= 0.19 && hu.mood <= 0.3, JSON.stringify(hu));
}

// ---------------------------------------------------------------- 4 birds, rain, dolphins
{
  const r = await ev(() => {
    const tw = window.__tw, P = tw.pet, S = tw.state, d = P.debug; S.g.time = 12 / 24 * 1200; tw.weather.force('calm', { instant: true });
    P.rec.mood = 0.7; P.rec.fed = 0.9; d.setOverride('noBirds', false); d.setOverride('wet', false); d.setOverride('marine', false);
    const q = d.layout.nearest(0.4, 2.5); d.place(q.x, q.z); d.force('idle', 30); tw.advance(0.2);
    d.setOverride('bird', { x: 5, z: 6, y: 6, d: 8, air: true, id: 'gull' });
    const acts = []; for (let k = 0; k < 40; k++) { tw.advance(0.1); if (acts[acts.length - 1] !== P.act) acts.push(P.act); }
    const bird = { acts, yawToBird: Math.abs(Math.atan2(Math.sin(Math.atan2(5 - P.view().x, 6 - P.view().z) - P.view().yaw), Math.cos(Math.atan2(5 - P.view().x, 6 - P.view().z) - P.view().yaw))) };
    d.setOverride('bird', undefined); d.setOverride('noBirds', true); for (let k = 0; k < 60; k++) tw.advance(0.1);
    const after = P.act;
    // rain: it goes to the cabin side and crouches
    d.setOverride('wet', true); tw.advance(0.1); const wacts = []; for (let k = 0; k < 150; k++) { tw.advance(0.1); if (wacts[wacts.length - 1] !== P.act) wacts.push(P.act); }
    const v = P.view(), L = d.layout, nearStorm = Math.min(Math.hypot(v.x - L.spots.stormL.x, v.z - L.spots.stormL.z), Math.hypot(v.x - L.spots.stormR.x, v.z - L.spots.stormR.z));
    const nearHatch = Math.hypot(v.x - L.spots.night.x, v.z - L.spots.night.z), below = !!L.below;
    d.setOverride('wet', false);
    return { bird, after, wacts, nearStorm, nearHatch, below, act: P.act };
  });
  ok('birds: a gull near makes the cat sit and watch, facing it', r.bird.acts.includes('watch') && r.bird.yawToBird < 0.5, `${r.bird.acts.join(' > ')}, off by ${r.bird.yawToBird.toFixed(2)} rad`);
  ok('birds: when the gull is gone it goes back to what it was doing', r.after !== 'watch', r.after);
  // a boat with a cabin: the cat goes down the hatch (act below, not drawn); a boat without one: it crouches at the storm spot
  ok(r.below ? 'rain: on a boat with a cabin the cat goes below' : 'rain: the cat goes to the cabin side and hides',
    r.below ? r.wacts.includes('below') && r.nearHatch < 0.4 && r.act === 'below' : r.wacts.includes('hide') && r.nearStorm < 0.4 && r.act === 'hide',
    `${r.wacts.join(' > ')}, ${r.below ? r.nearHatch.toFixed(2) + ' m from the hatch' : r.nearStorm.toFixed(2) + ' m from the storm spot'}`);
  const pr = await ev(async () => {
    const tw = window.__tw, S = tw.state, P = tw.pet, d = P.debug;
    delete S.g.pet; S.emit('load', S.g); S.g.money = 500; P.buy('parrot', 'Polly', 1); tw.advance(0.5);
    d.setOverride('wet', false); d.setOverride('marine', false); d.setOverride('noBirds', true); d.force('perch', 20); tw.advance(0.2);
    const a0 = P.act, n0 = d.brain.sndN;
    d.setOverride('marine', true); const acts = []; for (let k = 0; k < 30; k++) { tw.advance(0.1); if (acts[acts.length - 1] !== P.act) acts.push(P.act); }
    const squawks = d.brain.sndN - n0; d.setOverride('marine', false);
    d.force('perch', 20); d.brain.flashed = false; const hops0 = P.view();
    const perchBefore = d.brain.perch; d.setOverride('flash', 1); for (let k = 0; k < 12; k++) tw.advance(0.1); d.setOverride('flash', undefined);
    return { a0, acts, squawks, hopped: d.brain.perch !== perchBefore || P.act === 'fly', n: d.layout.perches.length };
  });
  ok('dolphins: the parrot squawks and bobs', pr.acts.includes('squawk') && pr.squawks >= 1, `${pr.acts.join(' > ')}, ${pr.squawks} cry`);
  ok('thunder: a flash startles the parrot into a hop to another perch', pr.n < 2 || pr.hopped, `perches ${pr.n}`);
}

// ---------------------------------------------------------------- 5 save and load
{
  const r = await ev(() => {
    const tw = window.__tw, S = tw.state, P = tw.pet;
    delete S.g.pet; S.emit('load', S.g); S.g.money = 500; P.buy('parrot', 'Captain', 1); P.rec.mood = 0.77; P.rec.fed = 0.33; S.save();
    const raw = localStorage.getItem('tidewright.save.v1'), saved = JSON.parse(raw).pet;
    // wipe it from memory, then load
    delete S.g.pet; S.emit('load', S.g); const gone = !P.has;
    const loaded = S.load();
    const rec = P.rec ? { ...P.rec } : null;
    tw.advance(0.5);
    return { saved, gone, loaded, rec, shown: P.view().shown, type: P.view().type };
  });
  ok('save: type, name, coat and mood are in the save file', r.saved && r.saved.type === 'parrot' && r.saved.name === 'Captain' && r.saved.coat === 1 && Math.abs(r.saved.mood - 0.77) < 0.02, JSON.stringify(r.saved));
  ok('load: the same pet comes back and is drawn', r.loaded && r.rec && r.rec.type === 'parrot' && r.rec.name === 'Captain' && Math.abs(r.rec.mood - 0.77) < 0.02 && r.shown && r.type === 'parrot', JSON.stringify(r.rec));
  const old = await ev(() => {
    const tw = window.__tw, S = tw.state; const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); delete g.pet; localStorage.setItem('tidewright.save.v1', JSON.stringify(g));
    const okLoad = S.load(); return { okLoad, has: tw.pet.has, shown: tw.pet.view().shown };
  });
  ok('load: an old save without a pet loads and has none', old.okLoad && !old.has && !old.shown);
  const bad = await ev(() => {
    const tw = window.__tw, S = tw.state; const g = JSON.parse(localStorage.getItem('tidewright.save.v1')); g.pet = { type: 'dragon', name: 5, mood: 'x' }; localStorage.setItem('tidewright.save.v1', JSON.stringify(g));
    const okLoad = S.load(); const a = { okLoad, has: tw.pet.has };
    g.pet = { type: 'cat', coat: 99, name: '<img src=x onerror=alert(1)>', mood: 7, fed: -3 }; localStorage.setItem('tidewright.save.v1', JSON.stringify(g)); S.load();
    return { ...a, rec: tw.pet.rec };
  });
  ok('load: a broken pet record is ignored or cleaned, never trusted', bad.okLoad && !bad.has === true && bad.rec && bad.rec.coat === 2 && bad.rec.mood === 1 && bad.rec.fed === 0 && !/[<>=]/.test(bad.rec.name), JSON.stringify(bad));
  const ng = await ev(() => { const tw = window.__tw; tw.state.newGame(); tw.advance(0.2); return { has: tw.pet.has, shown: tw.pet.view().shown, g: 'pet' in tw.state.g }; });
  ok('new game: no pet', !ng.has && !ng.shown && !ng.g);
}
ok('no console errors in the game page', h.errors.length === 0, h.errors.slice(0, 3).join(' | '));
await h.close();

// ---------------------------------------------------------------- 6 co-op
{
  const port = 8841;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const errs = [];
  const openP = async (tag) => {
    const p = await ctx.newPage(); p.setDefaultTimeout(600000);
    p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
    p.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
    await p.goto(`http://127.0.0.1:${port}/index.html?net=local&play=1&mute=1&hour=12`);
    await p.waitForFunction(() => window.__tw && window.__tw.net, null, { timeout: 180000 });
    await p.evaluate(() => { __tw.noRender = true; __tw.freeze = true; __tw.weather.force('calm', { instant: true }); });
    return p;
  };
  const A = await openP('host'), Bp = await openP('guest');
  const adv = async (s, step = 0.1) => { for (let k = 0; k < s / step; k++) { await A.evaluate((x) => __tw.advance(x), step); await Bp.evaluate((x) => __tw.advance(x), step); await A.waitForTimeout(30); } };
  const hh = await A.evaluate(() => { const tw = window.__tw; tw.state.newGame(); tw.state.g.money = 500; return tw.net.host({ name: 'Ana', pal: 'islander' }); });
  await Bp.evaluate((c) => __tw.net.join(c, { name: 'Ben', pal: 'coral' }), hh.code);
  await adv(2);
  const b0 = await Bp.evaluate(() => ({ shown: __tw.pet.view().shown }));
  ok('co-op: before the host has a pet the guest sees none', b0.shown === false);
  await A.evaluate(() => { const tw = window.__tw; tw.pet.buy('cat', 'Pepper', 2); tw.player.setMode('helm'); tw.advance(0.2); tw.crew.standAt(0, 0.4); });
  await adv(4);
  const cmp = async () => {
    const a = await A.evaluate(() => ({ ...__tw.pet.view(), p: { x: __tw.boat.position.x, z: __tw.boat.position.z } }));
    const g = await Bp.evaluate(() => ({ ...__tw.pet.view(), mine: __tw.pet.has, p: { x: __tw.boat.position.x, z: __tw.boat.position.z } }));
    return { a, g };
  };
  let { a, g } = await cmp();
  ok('co-op: the guest sees the host\'s cat, with its name', g.shown && g.type === 'cat' && g.name === 'Pepper' && g.coat === 2, JSON.stringify(g));
  ok('co-op: it is in the same place on the boat', Math.hypot(a.x - g.x, a.z - g.z) < 0.4, `host ${a.x.toFixed(2)},${a.z.toFixed(2)} guest ${g.x.toFixed(2)},${g.z.toFixed(2)}`);
  await A.evaluate(() => { const P = __tw.pet; P.debug.setOverride('noBirds', true); P.debug.force('sleep', 30); });
  await adv(1.5);
  ({ a, g } = await cmp());
  ok('co-op: the guest sees what it is doing', g.act === 'sleep' && a.act === 'sleep', `${a.act} / ${g.act}`);
  await A.evaluate(() => { const P = __tw.pet, v = P.debug.layout.nearest(-0.6, 2.0); P.debug.goto(v.x, v.z, 'sit'); });
  await adv(5);
  ({ a, g } = await cmp());
  ok('co-op: it walks on the guest\'s screen too', Math.hypot(a.x - g.x, a.z - g.z) < 0.4 && g.shown, `host ${a.x.toFixed(2)},${a.z.toFixed(2)} guest ${g.x.toFixed(2)},${g.z.toFixed(2)}`);
  const bag = await Bp.evaluate(() => { const tw = __tw; tw.state.g.money = 500; const r = tw.pet.buy('parrot', 'Nope'); return { r, own: !!tw.state.g.pet }; });
  ok('co-op: a guest cannot bring a second pet aboard the host\'s boat', bag.r.ok === false && !bag.own, bag.r.reason);
  await A.evaluate(() => { __tw.state.newGame(); });
  await adv(2);
  ({ a, g } = await cmp());
  ok('co-op: when the host has none, the guest sees none', g.shown === false);
  ok('co-op: no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await browser.close();
}
console.log(fails ? `FAIL (${fails} checks)` : 'PASS (all checks)');
process.exit(fails ? 1 : 0);
