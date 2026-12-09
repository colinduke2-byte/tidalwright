// What each upgrade does, measured: node tests/yard/func.mjs
import { open } from '../zone/harness.mjs';
const h = await open(process.env.PAGE || 'index-yard.html', 'play=1', {});
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const rows = []; const ok = (name, pass, info = '') => (pass || (process.exitCode = 1), rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`));
const r = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, player, world } = tw, o = {};
  tw.freeze = true; tw.noRender = true; state.g.money = 1e6;
  const atDock = (fn) => { const p = boat.position.clone(); boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); const r = fn(); boat.position.copy(p); return r; };
  const buy = (k) => atDock(() => yard.buyUp(k)), buyT = (i) => atDock(() => yard.buyTier(i));   // the shipwright only works at the dock
  const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  const sea = () => { boat.position.set(300, 0, -900); boat.heading = 2.2; boat.speed = 0; player.setMode('helm'); };
  // keys with nothing fitted say why
  sea(); tw.advance(1);
  // sail groups on the schooner
  buyT(1); buyT(2); tw.advance(0.2);
  const P = yard.plan; o.groups = P.groups.map((g) => g.name);
  press('KeyG'); o.sel1 = P.select; const g0 = P.groups[P.select];
  const off0 = g0.off; tw.keys.add('KeyW'); tw.advance(1); tw.keys.delete('KeyW'); o.trimMoved = +(g0.off - off0).toFixed(3);
  const r1 = boat.cycleReef(); o.reefSel = [r1.text, g0.reef, boat.reef];
  press('KeyG'); press('KeyG'); o.selBack = P.select;
  const r2 = boat.cycleReef(); o.reefAll = [r2 && r2.text, boat.reef, P.groups.map((g) => g.reef)];
  while (boat.reef) boat.cycleReef();
  for (const g of P.groups) { while (g.reef) { P.select = P.groups.indexOf(g); P.cycleReef(); } } P.select = -1; g0.off = 0;
  // winches level 2: trims by itself
  boat.autoTrim = false; tw.advance(12); o.qManual = +P.quality.toFixed(2); o.knManual = +(boat.speed * 1.944).toFixed(2);
  buy('winch'); buy('winch'); tw.advance(12); o.qAuto = +yard.plan.quality.toFixed(2); o.auto = [yard.plan.auto, boat.autoTrim]; o.knAuto = +(boat.speed * 1.944).toFixed(2);
  // wind vane
  o.vaneNone = (press('KeyV'), yard.pilot.on);
  buy('vane'); tw.advance(0.1); press('KeyV'); o.vaneOn = yard.pilot.on; const twa0 = boat.twa, hd0 = boat.heading;
  tw.advance(40); o.vaneHeld = +(Math.abs(boat.twa - twa0) * 57.3).toFixed(1); o.vaneTwa = +(twa0 * 57.3).toFixed(0);
  tw.keys.add('KeyA'); tw.advance(0.5); tw.keys.delete('KeyA'); o.vaneOffBySteering = !yard.pilot.on;
  // rod holders: sail for ten minutes of game time at trolling speed
  buy('rods'); buy('rods'); tw.advance(0.1);
  for (let i = 0; i < 240 && !(yard.debug.linesReady.fishing && yard.debug.linesReady.sealife); i++) { tw.advance(0.05); await new Promise((r) => setTimeout(r, 500)); }   // fishing.js loads on first need
  const n0 = state.g.hold.length; let said = 0; const off = state.on('message', () => said++);
  boat.position.set(300, 0, -900); for (let i = 0; i < 1200; i++) { tw.advance(1); }
  o.trolled = state.g.hold.length - n0; o.trollKn = +(boat.speed * 1.944).toFixed(1); o.trollFish = state.g.hold.slice(n0, n0 + 4).map((f) => `${f.name} ${(+f.weight).toFixed(1)} kg`);
  // livewell and ice box
  const item = { id: 99999, name: 'Test fish', weight: 1.2, caughtDay: state.g.day - 2, caughtTime: state.g.time }; const big = { ...item, id: 99998, weight: 8 };
  state.g.hold.splice(0, state.g.hold.length);   // (the trolled fish out of the hold: the tank keeps only its boat's number of small fish alive, the first in)
  state.g.hold.push(item, big); o.fresh0 = [state.freshness(item), state.freshness(big)].map((v) => +v.toFixed(2));
  buy('icebox'); o.freshIce = [state.freshness(item), state.freshness(big)].map((v) => +v.toFixed(2));
  buy('livewell'); o.freshWell = [state.freshness(item), state.freshness(big)].map((v) => +v.toFixed(2));
  // the tank holds only so many live fish (galley.js LIVE_SLOTS, per boat); a speared fish is never live
  { const G = await import('./galley.js'), cap = G.LIVE_SLOTS[yard.shown.tier | 0], extra = [];
    state.g.hold.splice(0, state.g.hold.length);
    for (let i = 0; i < cap + 2; i++) extra.push({ id: 90000 + i, name: 'Small fish', weight: 0.5, caughtDay: state.g.day, caughtTime: state.g.time });
    const spear = { id: 90100, name: 'Speared fish', weight: 0.5, method: 'spear', caughtDay: state.g.day, caughtTime: state.g.time };
    state.g.hold.push(spear, ...extra);
    o.liveCap = { tier: yard.shown.tier | 0, cap, live: extra.filter((f) => state.isLive(f)).length, firstInAreLive: extra.slice(0, cap).every((f) => state.isLive(f)), spearLive: state.isLive(spear) };
    // the size limit follows the livewell's tier (shipyard.js LIVE_KG: 3, 6, 10 kg)
    const mid = { id: 90200, name: 'Mid fish', weight: 5, caughtDay: state.g.day, caughtTime: state.g.time }; state.g.hold.splice(0, state.g.hold.length); state.g.hold.push(mid);
    o.liveKg = [state.isLive(mid)]; buy('livewell'); o.liveKg.push(state.isLive(mid), state.g.yard.up.livewell);
    state.g.hold.splice(0, state.g.hold.length); state.g.hold.push(item, big); }
  state.g.hold.splice(state.g.hold.indexOf(item), 1); state.g.hold.splice(state.g.hold.indexOf(big), 1);
  // sounder, lookout
  buy('sonar'); buy('sonar'); buy('nest'); tw.advance(4);
  const cs = (q) => { const e = document.querySelector(q); return e ? getComputedStyle(e).display : 'missing'; };
  o.sonar = [cs('.twy-sonar'), document.querySelector('.twy-depth b').textContent, document.querySelector('.twy-fish').textContent];
  o.look = document.querySelector('.twy-look').textContent; o.chip = document.querySelector('.twy-chip').textContent.slice(0, 120);
  // crane
  o.craneNone = yard.craneLift(200); buy('crane'); o.craneSailing = yard.craneLift(200); o.craneHeavy = yard.craneLift(5000); o.craneMax = yard.craneMaxKg();
  // signal
  buy('signal'); press('KeyB'); o.flares = yard.debug.flares.filter((f) => f.t > 0).length;
  // the schooner has four deck slots (docs/BOATS.md): the rod holders and the crow's nest are tested, so take them off (free) to make room for the lanterns and the platform
  atDock(() => { yard.movePart('rods', yard.record.tier, 'store'); yard.movePart('nest', yard.record.tier, 'store'); });
  // lanterns: light in lamp slot 5 at night
  const { SHARED } = await import('./shared.js');
  buy('lights'); state.g.time = 23 / 24 * 1200; tw.advance(4); o.lampNight = +SHARED.lampPos.value[5].w.toFixed(1);
  state.g.time = 12 / 24 * 1200; tw.advance(4); o.lampDay = +SHARED.lampPos.value[5].w.toFixed(1);
  // bunk
  press('KeyZ'); const d0 = state.g.day; buy('bunk');
  state.g.time = 12 / 24 * 1200; o.sleepNoon = (yard.sleepAboard(), state.paused);
  state.g.time = 21 / 24 * 1200; boat.speed = 3; yard.sleepAboard(); o.sleepMoving = state.paused;
  o.day0 = d0; o.keelTune = [boat.tune.heel, boat.tune.lee, boat.tune.point];
  buy('keel'); buy('keel'); buy('rudder'); buy('rudder'); buy('copper'); buy('platform'); tw.advance(0.1);
  o.tuneAfter = { heel: boat.tune.heel, lee: boat.tune.lee, point: boat.tune.point, turn: boat.tune.turn, hull: boat.tune.hull, acc: boat.tune.acc, board: boat.boardReach };
  o.spent = 1e6 - state.g.money; o.said = said; off();
  return o;
});
ok('schooner has a group per extra mast and the headsails', r.groups.length === 2, r.groups);
ok('G selects a sail; W trims only that one', r.sel1 === 0 && r.trimMoved !== 0, `selected ${r.sel1}, sheet offset moved ${r.trimMoved}`);
ok('R reefs the selected sail only', r.reefSel[1] === 1 && r.reefSel[2] === 0, r.reefSel);
ok('with all sails selected R reefs every sail', r.selBack === -1 && r.reefAll[1] === 1 && r.reefAll[2].every((v) => v === 1), r.reefAll);
ok('self-tailing winches trim every sail', r.qAuto >= 0.97 && r.auto[0] && r.auto[1], `trim quality ${r.qManual} by hand left alone -> ${r.qAuto} (${r.knManual} -> ${r.knAuto} kn)`);
ok('V without a vane does nothing', r.vaneNone === false);
ok('wind vane holds the wind angle for 40 s', r.vaneOn && r.vaneHeld < 4, `set at ${r.vaneTwa} deg, drift ${r.vaneHeld} deg`);
ok('steering takes the helm back', r.vaneOffBySteering);
ok('rod holders catch fish while she sails', r.trolled >= 1, `${r.trolled} fish in 20 min at ${r.trollKn} kn: ${r.trollFish.join(', ')}`);
ok('ice box halves the loss of freshness', r.freshIce[1] > r.fresh0[1], `2-day-old fish: ${r.fresh0} -> ice ${r.freshIce} -> livewell ${r.freshWell}`);
ok('livewell keeps small fish alive', r.freshWell[0] === 1 && r.freshWell[1] < 1);
ok('the livewell tier sets the size limit (a 5 kg fish: tier 1 no, tier 2 yes)', r.liveKg[0] === false && r.liveKg[1] === true && r.liveKg[2] === 2, JSON.stringify(r.liveKg));
ok('the tank holds only its boat\'s number of live fish', r.liveCap.live === r.liveCap.cap && r.liveCap.firstInAreLive && !r.liveCap.spearLive, JSON.stringify(r.liveCap));
ok('sounder shows the depth and the fish', r.sonar[0] === 'block' && parseFloat(r.sonar[1]) > 0, r.sonar);
ok('lookout line is a text (empty when nothing is in sight)', typeof r.look === 'string', r.look || '(nothing in sight)');
ok('crane: needs fitting, an anchored boat, and has a limit', !r.craneNone.ok && !r.craneSailing.ok && !r.craneHeavy.ok, `${r.craneNone.text} / ${r.craneSailing.text} / ${r.craneHeavy.text} / max ${r.craneMax} kg`);
ok('B fires a flare', r.flares === 1);
ok('deck lanterns light the deck at night only', r.lampNight > 0 && r.lampDay === 0, `lamp radius night ${r.lampNight}, day ${r.lampDay}`);
ok('bunk: not at noon, not under way', !r.sleepNoon && !r.sleepMoving);
ok('keel, rudder, copper change the handling', r.tuneAfter.heel < r.keelTune[0] && r.tuneAfter.point > 0 && r.tuneAfter.board > 3.5, r.tuneAfter);
// sleep for real (timers run in the page). Since travel.js (sleep aboard rules) a drifting boat is no place to sleep: she is
// anchored first with the game's own anchor (X), as a player must. The voyage card takes about 4.5 s, so the wait is 8 s.
const s = await h.ev(async () => {
  const { yard, state, boat, world } = __tw; __tw.freeze = false; boat.speed = 0;
  // she is in 60 m of water here: move her to the nearest 6 to 20 m of water (rings around where she lies) to anchor
  const P = boat.position, x0 = P.x, z0 = P.z; let spot = null;
  for (let r = 40; r < 3000 && !spot; r += 40) for (let a = 0; a < 6.283 && !spot; a += 0.2) { const x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, g = world.groundAt(x, z); if (g < -6 && g > -20 && world.groundAt(x + Math.sin(boat.heading) * 8, z + Math.cos(boat.heading) * 8) < -6) spot = [x, z]; }
  if (spot) { P.x = spot[0]; P.z = spot[1]; __tw.advance(0.5); boat.speed = 0; }
  const anc = boat.setAnchor(true); for (let k = 0; k < 60 && boat.anchorState !== 'set'; k++) __tw.advance(0.5);
  state.g.time = 21 / 24 * 1200; const d = state.g.day; yard.sleepAboard(); await new Promise((r) => setTimeout(r, 8000));
  return { moved: spot ? Math.round(Math.hypot(spot[0] - x0, spot[1] - z0)) : null, anchor: anc.text, anchorState: boat.anchorState, d, day: state.g.day, clock: state.clockText(), hour: state.hour(), paused: state.paused };
});
ok('sleep aboard (at anchor): morning of the next day, saved', s.anchorState === 'set' && s.day === s.d + 1 && s.hour < 12 && !s.paused, s);
for (const l of rows) console.log(l.slice(0, 420));
console.log('spent on everything:', r.spent, ' messages said:', r.said);
console.log('console errors:', h.errors.length); for (const e of h.errors.slice(0, 10)) console.log('  ', e.slice(0, 300));
await h.close();
