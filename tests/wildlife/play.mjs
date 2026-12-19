// Wildlife in the game (wildlife.js) and the ship's pet reacting. Prints PASS or FAIL per check and exits 1 on a failure.
//   node --import ./tests/zone/on-index.mjs tests/wildlife/play.mjs [shots]     (shots: also write screenshots to SHOTS or p4shots/wildlife/)
// 1 the camera: bought at the market tab, opened, zoomed; a picture of a fish under water is scored, goes in the album and the
//   encyclopedia, pays the record fee; the lens is given back when it is put away; a picture of nothing says so
// 2 a turtle in a net beside the boat: E cuts it free, the rescue log has it, it swims off; it is never caught
// 3 a pelican with a hook: lifted into the carrying box, handed to the carer at the care pen, notes change with the days, released
// 4 a young seal with a strap needs the carer: fetched from the pen, then the strap comes off and the seal goes to the pen
// 5 the aquarium: built (home's aquarium), a live clownfish goes in, a speared one does not, visitors pay by day, the takings are collected
// 6 the ship's cat reacts to a catch in words and comes to beg; the parrot says its line
// 7 the journal pages (Photos, Rescue log) and a save and load keep everything; no console errors
import { mkdirSync } from 'fs';
import { open, ROOT } from '../zone/harness.mjs';
const SHOTS = process.argv.includes('shots') ? (process.env.SHOTS || ROOT + 'p4shots/wildlife/') : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const h = await open('index.html', 'play=1&hour=12&mute=1', { width: 960, height: 540 });
h.page.setDefaultTimeout(600000);
const ev = (fn, a) => h.page.evaluate(fn, a);
const shot = async (name) => { if (!SHOTS) return; await ev(() => { window.__tw.noRender = false; }); await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: SHOTS + name + '.png' }); await ev(() => { window.__tw.noRender = true; }); };
await ev(() => { localStorage.clear(); const tw = window.__tw; tw.freeze = true; tw.noRender = true; tw.weather.force('calm', { instant: true }); tw.state.g.money = 5000; });

// ---------------------------------------------------------------- 1 the camera
{
  const r0 = await ev(() => { const W = window.__tw.wildlife; return { open: W.camera.open(), owned: W.camera.owned, msg: window.__tw.player.message }; });
  ok('camera: without one it will not open, and says where to buy it', r0.open === false && !r0.owned && /market stall/.test(r0.msg), r0.msg);
  await ev(() => { const tw = window.__tw; tw.player.setMode('walk', { x: tw.market.stall.front.x, z: tw.market.stall.front.z }); tw.advance(0.3); tw.market.unlockAll(); tw.market.open(); });
  await h.page.click('.twm-groups [data-group="diving"]');   // Phase 14 (SH-03): the market's tabs sit in groups; pick the group first
  await h.page.click('.twm-tabs button[data-tab="camera"]');
  await h.page.click('button[data-act="cam-buy"]');
  const b = await ev(() => { const tw = window.__tw; const r = { owned: tw.wildlife.camera.owned, money: tw.state.g.money, req: tw.wildlife.research.open.length }; tw.market.close(); return r; });
  ok('camera: the market tab sells it for 300 coins, and Dr Quayle has requests', b.owned && b.money === 4700 && b.req === 3, JSON.stringify(b));
  const m = await ev(() => { const tw = window.__tw; tw.menu.open(); return [...document.querySelectorAll('.twm button')].map((x) => x.textContent); });
  ok('camera: the pause menu has a Camera entry', m.some((t) => /^Camera/.test(t)), m.join(' | '));
  await h.page.click('.twm button:has-text("Camera")');
  await h.page.waitForTimeout(300);
  const o = await ev(() => { const tw = window.__tw; return { active: tw.wildlife.camera.active, menu: tw.menu.isOpen, vf: getComputedStyle(document.querySelector('.twl-vf')).display }; });
  ok('camera: the menu entry closes the menu and raises the viewfinder', o.active && !o.menu && o.vf === 'block', JSON.stringify(o));
  // under water over the home reef, with a fish in front of the lens
  const p = await ev(() => {
    const tw = window.__tw, W = tw.wildlife; W.camera.close();
    window.__twTeleport(tw.world.reef.x, tw.world.reef.z, 'dive', -4, 0, 0.1); tw.advance(1);
    const fov0 = tw.camera.fov; W.camera.open(); W.camera.zoom = 2; tw.advance(0.1);
    const fovZoom = tw.camera.fov;
    let hits = tw.life.fishNear(tw.camera.position.x, tw.camera.position.y, tw.camera.position.z, 30, { families: ['bony'] }).filter((x) => x.y < -1);
    if (!hits.length) return { none: true };
    // the nearest fish that is not too small: put the lens 3 to 4 body lengths from it and look straight at it
    hits.sort((a, b) => b.length - a.length); const f = hits.find((x) => x.length > 0.15) || hits[0];
    W.camera.zoom = 1; tw.advance(0.4);
    const d = Math.max(1.2, f.length * 3.5), c = tw.camera; c.position.set(f.x - d * 0.7, Math.min(-0.8, f.y + 0.3), f.z - d * 0.7); c.lookAt(f.x, f.y, f.z); c.updateMatrixWorld();
    const before = tw.state.g.money, seen = tw.journal.known.includes(f.species.id);
    const r = W.camera.shoot();
    return { fp: [f.x, f.y, f.z], fov0, fovZoom, sp: f.species.id, name: f.species.name, r, paid: tw.state.g.money - before, seenBefore: seen, seenAfter: tw.journal.known.includes(f.species.id), thumb: W.camera.thumbs.has(f.species.id), ph: W.data().ph[f.species.id] };
  });
  ok('camera: the wheel zoom narrows the lens', p.fovZoom < p.fov0 * 0.6, `${p.fov0?.toFixed(1)} -> ${p.fovZoom?.toFixed(1)}`);
  ok('photo: a fish under water is the subject and is scored', !p.none && p.r && p.r.key === p.sp && p.r.stars >= 2 && p.r.score > 30, JSON.stringify(p.r));
  ok('photo: it goes in the album with its stars and the day', Array.isArray(p.ph) && p.ph[1] === p.r.stars && p.ph[3] === 1, JSON.stringify(p.ph));
  ok('photo: it fills the encyclopedia (the journal knows the fish)', p.seenAfter, `${p.name}, known before: ${p.seenBefore}`);
  ok('photo: the first good picture pays the record fee', p.paid > 0 && p.r.paid === p.paid, `${p.paid} coins`);
  ok('photo: a small picture is kept for the album', p.thumb);
  await shot('photo-fish');
  const again = await ev(([sp, fp]) => { const tw = window.__tw, W = tw.wildlife, before = tw.state.g.money; tw.advance(0.8);
    // the camera rig moved the lens on: aim again at the nearest fish of the same kind
    const c = tw.camera, hs = tw.life.fishNear(fp[0], fp[1], fp[2], 20, { families: ['bony'] }).filter((x) => x.species.id === sp);
    if (!hs.length) return { lost: true };
    hs.sort((a, b) => Math.hypot(a.x - fp[0], a.y - fp[1], a.z - fp[2]) - Math.hypot(b.x - fp[0], b.y - fp[1], b.z - fp[2])); const f = hs[0];
    const d = Math.max(1.2, f.length * 3.5); c.position.set(f.x - d * 0.7, Math.min(-0.8, f.y + 0.3), f.z - d * 0.7); c.lookAt(f.x, f.y, f.z); c.updateMatrixWorld();
    const r = W.camera.shoot(); return { r, paid: tw.state.g.money - before }; }, [p.sp, p.fp]);
  ok('photo: the same animal again pays only for a better picture', again.r && again.r.key === p.sp && (again.paid === 0 || again.r.stars > p.r.stars), JSON.stringify(again));
  const none = await ev(() => { const tw = window.__tw, W = tw.wildlife, c = tw.camera; tw.advance(1); c.position.set(c.position.x, -1, c.position.z); c.lookAt(c.position.x, 40, c.position.z + 1); c.updateMatrixWorld(); return W.camera.shoot(); });
  ok('photo: a picture of open water says there is nothing in it', none && none.none === true, JSON.stringify(none));
  const off = await ev(() => { const tw = window.__tw, W = tw.wildlife; W.camera.close(); tw.advance(0.1); return { active: W.camera.active, fov: tw.camera.fov }; });
  ok('camera: put away, the lens is the game\'s own again', !off.active && off.fov > p.fov0 * 0.9 && off.fov > p.fovZoom * 1.5, `${off.fov} vs ${p.fov0} (zoomed ${p.fovZoom})`);
}

// ---------------------------------------------------------------- 2 a turtle in a net beside the boat
{
  const t = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, S = tw.state;
    tw.boat.position.set(300, 0, -400); tw.boat.speed = 0; tw.player.setMode('helm');
    // stopped, as a player would: ship the oars (the sails furl) and let her lose way
    if (!tw.rowing.out) tw.rowing.toggle(tw.clock.t); tw.advance(20);
    const caught0 = S.g.stats.caught;
    const h0 = tw.boat.heading, x = tw.boat.position.x + Math.cos(h0) * 4, z = tw.boat.position.z - Math.sin(h0) * 4;
    W.rescue.clear(); W.rescue.spawn('turtle', x, z, { quiet: true, hurt: false }); tw.advance(0.3);
    const model = !!W.rescue.model, tangle = W.rescue.model && W.rescue.model.children.length >= 2;
    const prompt = tw.player.prompt;
    return { model, tangle, prompt, caught0, active: W.rescue.active && W.rescue.active.k };
  });
  ok('rescue: a turtle in a net turns up beside the boat, drawn with its net', t.active === 'turtle' && t.model && t.tangle, JSON.stringify(t));
  ok('rescue: from the helm, E offers to cut the net away', t.prompt === 'E cut the net away', t.prompt);
  await ev(() => { const tw = window.__tw, W = tw.wildlife, c = tw.camera, m = W.rescue.model; c.position.set(m.position.x + 3, 2.2, m.position.z + 3); c.lookAt(m.position); c.updateMatrixWorld(); });
  await shot('rescue-turtle');
  const f = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, S = tw.state; const money0 = S.g.money;
    tw.pressed.add('KeyE'); tw.advance(0.1); const working = W.rescue.working;
    tw.advance(3.2);
    const L = W.rescue.log, e = L[L.length - 1];
    return { working, active: W.rescue.active, e, msg: tw.player.message, money: S.g.money - money0, caught: S.g.stats.caught, seen: tw.journal.known.includes('turtle') };
  });
  ok('rescue: E starts the work and a few seconds later the turtle is free', f.working && f.active === null && f.e && f.e.k === 'turtle' && f.e.o === 'freed', JSON.stringify(f.e));
  ok('rescue: the notebook line is the draft\'s and the message says what you did', f.e && f.e.n === 'It took a breath beside the boat and went off over the reef.' && /cut the net away/.test(f.msg), f.msg);
  ok('rescue: the turtle is never caught (no catch, nothing in the bag), it counts as seen, and the thanks is paid', f.caught === t.caught0 && f.seen && f.money > 0, `caught ${f.caught}, +${f.money} coins`);
  const gone = await ev(() => { const tw = window.__tw; let n = 0; tw.scene.traverse((o) => { if (o.name === 'wildlife-rescue-turtle') n++; }); tw.advance(7); let m = 0; tw.scene.traverse((o) => { if (o.name === 'wildlife-rescue-turtle') m++; }); return { during: n, after: m }; });
  ok('rescue: the freed turtle swims off and is gone', gone.during === 1 && gone.after === 0, JSON.stringify(gone));
}

// ---------------------------------------------------------------- 3 a pelican to the care pen
{
  const r = await ev(() => {
    const tw = window.__tw, W = tw.wildlife;
    const h0 = tw.boat.heading, x = tw.boat.position.x + Math.cos(h0) * 5, z = tw.boat.position.z - Math.sin(h0) * 5;
    W.rescue.clear(); W.rescue.spawn('pelican', x, z, { quiet: true }); tw.advance(0.3);
    const prompt = tw.player.prompt; tw.pressed.add('KeyE'); tw.advance(3.4);
    return { prompt, carry: W.rescue.carrying.map((a) => a.k), active: W.rescue.active, msg: tw.player.message, oars: tw.rowing.out, speed: +tw.boat.speed.toFixed(2) };
  });
  ok('care: E lifts the pelican into the carrying box', r.prompt === 'E lift the pelican into the carrying box' && r.carry.join() === 'pelican' && !r.active, JSON.stringify(r));
  ok('care: the message says to take it to the care pen', /care pen on Driftwood Key/.test(r.msg), r.msg);
  const pen = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, P = W.place('carepen'), pl = { x: P.x, z: P.z };
    tw.player.setMode('walk', { x: pl.x + 2.2, z: pl.z }); tw.advance(0.4);
    const prompt = tw.player.prompt; tw.pressed.add('KeyE'); tw.advance(0.2);
    return { prompt, pen: W.rescue.pen.map((a) => a.k), carry: W.rescue.carrying.length, msg: tw.player.message, place: pl, ground: tw.world.groundAt(pl.x, pl.z) };
  });
  ok('care: at the pen, E hands it to the carer, with the arrival note', /^E hand the pelican to the carer$/.test(pen.prompt) && pen.pen.join() === 'pelican' && pen.carry === 0 && /hook is out/.test(pen.msg), JSON.stringify(pen));
  ok('care: the pen stands on dry ground on Driftwood Key', pen.ground > 0.5 && Math.hypot(pen.place.x, pen.place.z) < 170, JSON.stringify(pen.place));
  await ev(() => { const tw = window.__tw, P = tw.wildlife.place('carepen'), c = tw.camera; c.position.set(P.x + 7, tw.world.groundAt(P.x, P.z) + 4, P.z + 7); c.lookAt(P.x, tw.world.groundAt(P.x, P.z), P.z); c.updateMatrixWorld(); });
  await shot('care-pen');
  const days = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, S = tw.state, out = {};
    const early = W.rescue.release(0); out.early = early;
    S.g.day += 2; out.mid = W.rescue.pen[0] && (W.openPen(), document.querySelector('.twl-pan')?.textContent || ''); W.closePanel();
    S.g.day += 2; W.openPen(); out.ready = document.querySelector('.twl-pan')?.textContent || '';
    document.querySelector('.twl-pan button[data-a="release"]')?.click(); out.after = document.querySelector('.twl-pan')?.textContent || ''; W.closePanel();
    const L = W.rescue.log; out.last = L[L.length - 1]; out.pen = W.rescue.pen.length; out.paused = S.paused;
    return out;
  });
  ok('care: too early, the carer says how many days are left', days.early.ok === false && /more day/.test(days.early.reason), days.early.reason);
  ok('care: a few days later the note has moved on', /swallowed a small fish/.test(days.mid), days.mid.slice(0, 120));
  ok('care: when it is ready, the pen panel offers to release it', /can catch fish for itself again/.test(days.ready) && /Release it/.test(days.ready), days.ready.slice(0, 160));
  ok('care: released, the draft\'s release line goes in the log, the pen is empty and the game runs on', /swam out past the landing/.test(days.after) && days.last.o === 'released' && days.pen === 0 && days.paused === false, JSON.stringify(days.last));
}

// ---------------------------------------------------------------- 4 a young seal needs the carer
{
  const s = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, P = W.place('carepen'), out = {};
    W.rescue.clear(); W.rescue.spawn('seal', P.x + 30, P.z + 30, { quiet: true }); tw.player.setMode('walk', { x: P.x + 2.2, z: P.z }); tw.advance(0.3);
    out.penPrompt = tw.player.prompt;
    const A = W.rescue.active; tw.player.setMode('walk', { x: A.x + 1.5, z: A.z }); tw.advance(0.3);
    out.p1 = tw.player.prompt; tw.pressed.add('KeyE'); tw.advance(0.2); out.need = tw.player.message; out.still = !!W.rescue.active;
    tw.player.setMode('walk', { x: P.x + 2.2, z: P.z }); tw.advance(0.3); tw.pressed.add('KeyE'); tw.advance(0.2); out.carer = W.rescue.carer; out.m2 = tw.player.message;
    tw.player.setMode('walk', { x: A.x + 1.5, z: A.z }); tw.advance(0.3); out.p2 = tw.player.prompt; tw.pressed.add('KeyE'); tw.advance(3.4);
    out.pen = W.rescue.pen.map((a) => a.k); out.active = W.rescue.active; out.carerAfter = W.rescue.carer;
    return out;
  });
  ok('carer: a seal with a strap cannot be helped alone; E explains the carer is needed', /carer is needed/.test(s.p1) && /care pen on Driftwood Key/.test(s.need) && s.still, s.p1 + ' / ' + s.need);
  ok('carer: at the pen, E asks the carer to come', s.penPrompt === 'E ask the carer to come with you' && s.carer && /comes with you/.test(s.m2), s.penPrompt + ' / ' + s.m2);
  ok('carer: back at the seal the carer takes the strap off and it goes to the pen', /carer/.test(s.p2) && s.pen.includes('seal') && !s.active && !s.carerAfter, JSON.stringify(s));
}

// ---------------------------------------------------------------- 5 the aquarium
{
  const a = await ev(() => {
    const tw = window.__tw, W = tw.wildlife, S = tw.state, out = {};
    const P = W.place('aquarium'); tw.player.setMode('walk', { x: P.x + 2, z: P.z }); tw.advance(0.3);
    out.p0 = tw.player.prompt; out.built0 = P.built; out.stub = P.stub;
    // with home.js in the game the tank is home's aquarium building (agent integrate): the stand-in shed is not sold
    out.stubBuild = W.aquarium.build();
    const H = tw.home; S.g.money += 1e5; if (!H.claimed) H.claim(); if (!H.has('house')) H.build('house', { free: true, instant: true });
    out.build = H.build('aquarium', { free: true, instant: true }); tw.advance(0.3); out.built = W.place('aquarium').built;
    tw.player.setMode('walk', { x: W.place('aquarium').x + 2, z: W.place('aquarium').z }); tw.advance(0.3);
    S.g.bag.length = 0;
    S.addCatch({ speciesId: 'clownfish', name: 'Clownfish', length: 0.09, weight: 0.02, method: 'rod' });
    S.addCatch({ speciesId: 'clownfish', name: 'Clownfish', length: 0.09, weight: 0.02, method: 'spear' });
    S.addCatch({ speciesId: 'snapper', name: 'Snapper', length: 0.5, weight: 2, method: 'rod' });
    tw.advance(0.3); out.p1 = tw.player.prompt; tw.pressed.add('KeyE'); tw.advance(0.2);
    out.fish = W.aquarium.fish.map((f) => f.s); out.bag = S.g.bag.map((f) => f.speciesId + ':' + f.method);
    out.v = W.aquarium.visitorsPerDay;
    S.g.day += 1; S.emit('time', 10); out.tk = W.aquarium.takings;
    const m0 = S.g.money; out.got = W.aquarium.collect(); out.money = S.g.money - m0;
    W.openAquarium(); out.panel = document.querySelector('.twl-pan')?.textContent || ''; W.closePanel();
    return out;
  });
  ok('aquarium: it is home\'s aquarium building; the stand-in shed is not sold beside it', a.built0 === false && a.stub === false && a.stubBuild.ok === false && /at home/.test(a.stubBuild.reason) && a.build.ok && a.built, JSON.stringify(a.build) + ' ' + JSON.stringify(a.stubBuild));
  ok('aquarium: E puts the live clownfish in; the speared one and the snapper stay in the bag', /E put the live fish in the aquarium/.test(a.p1) && a.fish.join() === 'clownfish' && a.bag.join() === 'clownfish:spear,snapper:rod', JSON.stringify(a));
  ok('aquarium: visitors come by day and leave coins, which you take', a.v > 0 && a.tk === a.v * 2 && a.got === a.tk && a.money === a.got, JSON.stringify({ v: a.v, tk: a.tk, got: a.got }));
  ok('aquarium: a visitor talks about the clownfish', /orange fish/.test(a.panel), a.panel.slice(0, 200));
}

// ---------------------------------------------------------------- 6 the ship's pet reacts to a catch
{
  const c = await ev(async () => {
    const tw = window.__tw, S = tw.state, P = tw.pet;
    S.g.money += 100; P.buy('cat', 'Pepper', 0);
    tw.boat.position.set(300, 0, -400); tw.boat.speed = 0; tw.player.setMode('helm'); tw.advance(0.3); tw.crew.standAt(0, 0.2); tw.advance(0.3);
    P.debug.setOverride('noBirds', true); P.debug.setOverride('wet', false);
    const q = P.debug.layout.nearest(0.5, 3); P.debug.place(q.x, q.z); P.debug.force('idle', 30); tw.advance(0.3);
    S.addCatch({ speciesId: 'sardine', name: 'Sardine', length: 0.2, weight: 0.12, method: 'rod' }, { nearBoat: true });
    tw.advance(0.1); const line = P.lastLine, msg = tw.player.message; const acts = [];
    for (let k = 0; k < 80; k++) { tw.advance(0.1); if (acts[acts.length - 1] !== P.act) acts.push(P.act); }
    return { line, msg, acts };
  });
  ok('pet: the cat reacts to a catch in words (the draft\'s line)', /^Pepper sniffs the fish, draws back when it twitches/.test(c.line) && c.msg === c.line, c.line);
  ok('pet: and comes to beg', c.acts.includes('beg'), c.acts.join(' > '));
  await ev(() => { const tw = window.__tw, v = tw.pet.view(), b = tw.boat.group; const w = b.localToWorld(new (tw.camera.position.constructor)(v.x, v.y + 0.3, v.z)); const c = tw.camera; c.position.set(w.x + 2.2, w.y + 1.4, w.z + 2.2); c.lookAt(w); c.updateMatrixWorld(); });
  await shot('pet-catch');
  const pr = await ev(() => {
    const tw = window.__tw, S = tw.state, P = tw.pet;
    delete S.g.pet; S.emit('load', S.g); S.g.money += 200; P.buy('parrot', 'Polly', 0); tw.advance(0.5);
    const r = P.react('catch', true); return { r, line: P.lastLine };
  });
  ok('pet: the parrot says "Mind the tail."', pr.r && /"Mind the tail\."$/.test(pr.line), pr.line);
  const fed = await ev(() => { const tw = window.__tw, P = tw.pet; P.rec.fed = 0.1; tw.state.g.bag.length = 0; const ok2 = P.feedIt(); return { ok2, fed: P.rec.fed, line: P.lastLine }; });
  ok('pet: the parrot is fed fruit from the stores, no fish needed', fed.ok2 && fed.fed === 1 && /piece of fruit/.test(fed.line), fed.line);
}

// ---------------------------------------------------------------- 7 the journal pages, save and load
{
  const j = await ev(() => {
    const tw = window.__tw, J = tw.journal; J.open('photos'); tw.journal.page = 'photos';
    const photos = document.querySelector('.twj, body')?.innerText || ''; tw.journal.page = 'rescues'; const rescues = document.body.innerText; J.close();
    return { photos: /The album/.test(photos) && /Dr Quayle's requests/.test(photos), img: !!document.querySelector('.twl-j img') || /album/.test(photos), rescues: /The notebook/.test(rescues) && /went off over the reef/.test(rescues) && /swam out past the landing/.test(rescues) };
  });
  ok('journal: the Photos page has the album and the requests', j.photos);
  ok('journal: the Rescue log page has the notebook lines', j.rescues);
  const s = await ev(() => {
    const tw = window.__tw, S = tw.state, W = tw.wildlife, before = JSON.stringify(W.data());
    S.save(); S.g.wild = undefined; S.load();
    const after = JSON.stringify(W.data());
    return { same: before === after, log: W.rescue.log.length, fish: W.aquarium.fish.length, pen: W.rescue.pen.length, cam: W.camera.owned };
  });
  ok('save: a save and load keep the album, the log, the pen and the tank', s.same && s.log >= 4 && s.fish === 1 && s.cam, JSON.stringify(s));
  const n = await ev(() => { const tw = window.__tw; tw.state.newGame(); tw.advance(0.2); const W = tw.wildlife; return { cam: W.camera.owned, log: W.rescue.log.length, fish: W.aquarium.fish.length, active: W.rescue.active }; });
  ok('new game: nothing carried over', !n.cam && n.log === 0 && n.fish === 0 && !n.active, JSON.stringify(n));
  const sp = await ev(() => {   // a new game spawns its first animal in trouble a couple of game hours in, at a place that suits it
    const tw = window.__tw, W = tw.wildlife, S = tw.state; tw.boat.position.set(300, 0, -400); tw.player.setMode('helm'); tw.advance(0.2);
    S.g.time += 2.2 / 24 * 1200; tw.advance(0.2); const A = W.rescue.active; return A ? { k: A.k, g: tw.world.groundAt(A.x, A.z), d: Math.hypot(A.x - 300, A.z + 400), msg: tw.player.message } : null;
  });
  ok('spawn: an animal in trouble turns up on its own, somewhere that suits it, and you are told where', !!sp && sp.d > 30 && sp.d < 200 && /in trouble, about \d+ m to the/.test(sp.msg), JSON.stringify(sp));
}
ok('no console errors', h.errors.length === 0, h.errors.slice(0, 5).join(' | '));
console.log(fails ? `FAIL (${fails} checks)` : 'PASS (all checks)');
await h.close();
process.exit(fails ? 1 : 0);
