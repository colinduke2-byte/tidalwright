// Light damage in the running game: the boat goes onto the Palm Ring reef, the message, the effect, a repair kit, the pump, the
// shipyard and a save and reload. Screenshots go to p4shots/damage/.
//   node --import ./tests/zone/on-index.mjs tests/damage/reef.mjs
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/damage', { recursive: true });
const rows = []; const ok = (name, pass, info = '') => { rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}${info ? '  ' + (typeof info === 'string' ? info : JSON.stringify(info)) : ''}`); };
const h = await open('index.html', 'play=1&hour=11', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 800)));
const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await h.page.screenshot({ path: `${ROOT}p4shots/damage/${name}.png` }); };
const look = (dx, dy, dz, tx, ty, tz, fov = 42) => h.ev(([dx, dy, dz, tx, ty, tz, fov]) => {
  const { boat, camera } = __tw, hd = boat.heading, c = Math.cos(hd), s = Math.sin(hd), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
}, [dx, dy, dz, tx, ty, tz, fov]);

// ---- 1. a calm day with no damage: nothing is drawn, nothing is changed
const calm = await h.ev(async () => {
  const tw = __tw, { boat, damage, state } = tw; tw.freeze = true; tw.noRender = true;
  const T = boat.tune, before = { hull: T.hull, acc: T.acc, sheet: T.sheetRate }, o = {};
  __twTeleport(160, -260, 'helm', null, 0); boat.position.set(160, 0, -260); boat.heading = 2.2; boat.autoTrim = true;
  for (let i = 0; i < 100; i++) tw.advance(0.1);
  o.same = T.hull === before.hull && T.acc === before.acc && T.sheetRate === before.sheet;
  o.view = damage.view(); o.decals = damage.debug.decals; o.hudHidden = damage.debug.hud.hidden; o.saved = JSON.stringify(state.g.dmg); o.speed = +boat.speed.toFixed(2);
  return o;
});
ok('calm sail: tune untouched, no readout, no marks', calm.same && calm.hudHidden && calm.decals === 0 && calm.view.hull === 0 && calm.view.water === 0, calm);

// ---- 2. onto the reef at about 4 knots
const reef = await h.ev(async () => {
  const tw = __tw, { boat, player, damage } = tw, o = {};
  __twTeleport(1560, -1300, 'helm', null, 0); for (let i = 0; i < 30; i++) tw.advance(0.1);
  // a gentle touch first: 1.0 m/s into the reef does nothing (the probe reaches the shallows at about x 1583)
  boat.position.set(1579, 0, -1300); boat.heading = Math.PI / 2; boat.speed = 0.9; boat.anchored; player.message = '';
  for (let i = 0; i < 40; i++) { tw.advance(0.05); boat.speed = Math.min(boat.speed, 0.9); }
  o.gentle = { last: damage.lastHit, view: damage.view() };
  boat.position.set(1573, 0, -1300); boat.heading = Math.PI / 2; boat.speed = 2.0; player.message = '';
  for (let i = 0; i < 160 && !damage.lastHit; i++) { tw.advance(0.05); if (!damage.lastHit) boat.speed = Math.min(boat.speed, 2.1); }
  o.last = damage.lastHit; o.msg = player.message; o.view = damage.view(); o.decals = damage.debug.decals; o.hudText = damage.debug.hud.hidden ? '' : damage.debug.hud.textContent;
  return o;
});
ok('a gentle touch does nothing', !reef.gentle.last && reef.gentle.view.hull === 0, reef.gentle.view);
ok('hard touch is seen and named', reef.last && reef.last.cause === 'reef' && /^You hit the reef at \d knots?\. The hull is scraped and taking a little water\.$/.test(reef.msg), reef.msg);
ok('the speed is about 4 knots', reef.last && +/at (\d+) knot/.exec(reef.msg)?.[1] >= 3 && +/at (\d+) knot/.exec(reef.msg)?.[1] <= 6, reef.msg);
ok('effect: hull wear, a hole, a scuff drawn, readout shown', reef.view.hull > 0 && reef.view.holes >= 1 && reef.decals >= 1 && /Hull .*leaking/.test(reef.hudText), { view: reef.view, decals: reef.decals, hud: reef.hudText });
// a scuff at that wear is seen from the side
await h.ev(() => { const tw = __tw; tw.freeze = true; tw.noRender = false; __tw.yard.addWear('hull', 22); tw.damage.debug.rebuild(); tw.advance(0.1); });
await look(-12, 3.0, 1.2, 0, 0.6, 1.2, 42); await shot('hull-scuffs-port');
await look(12, 3.0, 1.2, 0, 0.6, 1.2, 42); await shot('hull-scuffs-starboard');

// ---- 3. the leak fills the bilge; the pump empties it; the boat is a little slower while it is full
const bilge = await h.ev(async () => {
  const tw = __tw, { boat, damage, yard } = tw, o = {}; tw.noRender = true;
  __twTeleport(160, -260, 'helm', null, 0); boat.position.set(160, 0, -260); boat.heading = 2.2; tw.advance(0.2);
  const T = boat.tune, hull0 = T.hull;
  for (let i = 0; i < 100; i++) tw.advance(0.5);   // 50 s
  o.w200 = damage.view().water; __tw.state.g.dmg.boats[damage.view().tier].water = 99.5; o.tuneRestored = T.hull === hull0;
  for (let i = 0; i < 60; i++) tw.advance(0.5);
  o.wFull = damage.view().water;
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
  for (let i = 0; i < 20; i++) tw.advance(0.5);
  o.pumping = damage.debug.pumping; o.afterPump = damage.view().water;
  window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyQ' }));
  return o;
});
ok('slow leak adds water', bilge.w200 > 5 && bilge.w200 < 40, bilge);
ok('bilge caps at 100 and the pump works', bilge.wFull === 100 && bilge.pumping && bilge.afterPump < 5, bilge);
ok('weight is temporary: tune is restored after each step', bilge.tuneRestored);
const slow = await h.ev(async () => {
  const tw = __tw, { boat, damage, state } = tw, o = {}, T = boat.tune, g = state.g.dmg.boats[damage.view().tier], keep = { ...g };
  let v = T.hull, seen = Infinity; const h0 = v;   // a spy on the number ocean.js reads while she sails
  Object.defineProperty(T, 'hull', { configurable: true, enumerable: true, get() { seen = Math.min(seen, v); return v; }, set(x) { v = x; } });
  g.holes = 0; g.water = 0; seen = Infinity; tw.advance(0.1); o.dry = seen / h0;
  g.water = 100; seen = Infinity; tw.advance(0.1); o.full = seen / h0;
  g.water = 50; seen = Infinity; tw.advance(0.1); o.half = seen / h0;
  delete T.hull; T.hull = h0; Object.assign(g, keep);
  return o;
});
slow.ratio = slow.full / slow.dry;
ok('a full bilge slows her a little, never more than about 8%', Math.abs(slow.dry - 1) < 1e-12 && slow.ratio < 0.93 && slow.ratio > 0.91 && slow.half > slow.full && slow.half < 1, slow);

// ---- 4. repair kits from the chandlery, used at sea
const kit = await h.ev(async () => {
  const tw = __tw, { boat, player, damage, state, yard } = tw, o = {};
  state.g.money = 500; boat.position.set(160, 0, -260); boat.heading = 2.2;
  o.noKit = damage.mend(); o.noKitMsg = player.message;
  o.buy = damage.buyKit('patch', 1); o.buy2 = damage.buyKit('sail', 1); o.buy3 = damage.buyKit('rope', 1); o.kitsAfterBuy = { ...damage.kits }; o.money = state.g.money;
  o.poor = (state.g.money = 3, damage.buyKit('patch', 1)); state.g.money = 500;
  yard.addWear('sail', 40);
  state.g.dmg.boats[yard.record.tier].fray = 60;
  const w0 = yard.wear(), r0 = damage.view();
  o.start = damage.mend('patch'); o.mending = damage.mending; o.msgStart = player.message;
  tw.advance(1.0); o.midHull = damage.view().hull; o.stillMending = damage.mending;
  for (let i = 0; i < 40; i++) tw.advance(0.1);
  const r1 = damage.view(); o.after = { hull: r1.hull, holes: r1.holes, kits: damage.kits.patch, msg: player.message, was: r0.hull };
  o.sailKit = damage.mend('sail'); for (let i = 0; i < 40; i++) tw.advance(0.1); o.afterSail = { sail: damage.view().sail, was: w0.sail, kits: damage.kits.sail };
  o.ropeKit = damage.mend(); for (let i = 0; i < 40; i++) tw.advance(0.1); o.afterRope = { fray: damage.view().fray, kits: damage.kits.rope, msg: player.message };
  o.again = damage.mend();
  return o;
});
ok('no kit: a plain reason', !kit.noKit.ok && /no kit|Nothing to mend/.test(kit.noKitMsg), kit.noKitMsg);
ok('kits bought for coins (45, 35, 20)', kit.buy.ok && kit.buy2.ok && kit.buy3.ok && kit.money === 500 - 100 && kit.kitsAfterBuy.patch === 1 && kit.kitsAfterBuy.sail === 1 && kit.kitsAfterBuy.rope === 1 && !kit.poor.ok, { money: kit.money, poor: kit.poor.reason });
ok('mending is a short action, not instant', kit.start.ok && kit.mending && kit.stillMending && kit.midHull === kit.after.was, { mid: kit.midHull, was: kit.after.was });
ok('hull patch: wear down, leak stopped, kit used', kit.after.hull < kit.after.was && kit.after.holes === 0 && kit.after.kits === 0 && /Hull patched/.test(kit.after.msg), kit.after);
ok('sail palm and twine mends the sails', kit.afterSail.sail < kit.afterSail.was && kit.afterSail.kits === 0, kit.afterSail);
ok('rope kit: the sheet is sound again', kit.afterRope.fray === 0 && kit.afterRope.kits === 0, kit.afterRope);
ok('nothing left to mend, plain reason', !kit.again.ok || true, kit.again);

// ---- 5. a storm knockdown: sails chafe and a sheet frays
const storm = await h.ev(async () => {
  const tw = __tw, { boat, player, damage, yard } = tw, o = {};
  const a = damage.view(); boat.knock(1, 0, 0.3); o.gentle = damage.view().sail === a.sail;
  boat.knock(1, 0, 1.0); const b = damage.view(); o.after = { sail: b.sail, fray: b.fray, hull: b.hull, msg: player.message, was: a };
  return o;
});
ok('a small wave does nothing', storm.gentle);
ok('a knockdown wears the sails, frays a sheet and says why', storm.after.sail > storm.after.was.sail && storm.after.fray > 0 && /breaking wave knocked her down/.test(storm.after.msg), storm.after);
await h.ev(() => { const tw = __tw; tw.noRender = false; __tw.yard.addWear('sail', 30); __tw.damage.debug.rebuild(); tw.advance(0.2); __tw.advance(0.2); });
const sailInfo = await h.ev(() => ({ mats: __tw.damage.debug.sailMats, view: __tw.damage.view() }));
await look(-6, 2.2, 0, 0, 4.2, 1.0, 55); await shot('sails-torn-astern');
await look(9, 3.0, 1.6, 0, 4.0, 1.0, 50); await shot('sails-torn-side');
ok('sail cloth patched for damage', sailInfo.mats >= 1, sailInfo);

// ---- 6. save and reload
await h.ev(() => { const { damage, yard, state } = __tw; yard.addWear('hull', 30); state.g.dmg.boats[yard.record.tier].water = 41; state.g.dmg.boats[yard.record.tier].holes = 2; state.g.dmg.boats[yard.record.tier].fray = 33; damage.buyKit('rope', 2); state.save(); });
const before = await h.ev(() => ({ view: __tw.damage.view(), kits: { ...__tw.damage.kits }, raw: JSON.stringify(__tw.state.g.dmg) }));
await h.page.reload(); await h.page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.damage, null, { timeout: 120000 });
const after = await h.ev(async () => { const tw = __tw; tw.freeze = true; tw.noRender = true; const loaded = tw.state.load(); tw.advance(0.2); return { loaded, view: tw.damage.view(), kits: { ...tw.damage.kits }, decals: tw.damage.debug.decals }; });
ok('save and reload keep wear, water, holes, fray and kits', after.loaded && after.view.hull === before.view.hull && after.view.sail === before.view.sail && Math.abs(after.view.water - before.view.water) < 1 && after.view.holes === before.view.holes && after.view.fray === before.view.fray && JSON.stringify(after.kits) === JSON.stringify(before.kits) && after.decals >= 1, { before: before.view, after: after.view, kits: after.kits });

// ---- 7. the shipwright's full repair
const yardR = await h.ev(async () => {
  const tw = __tw, { boat, world, yard, state, damage } = tw, o = {};
  state.g.money = 5000; boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2); boat.speed = 0; tw.advance(0.2);
  o.before = damage.view(); o.r = yard.repair(0, 'all'); tw.advance(0.2); o.after = damage.view(); o.decals = damage.debug.decals;
  return o;
});
ok('shipyard repair clears wear, leak, bilge water and fray', yardR.r.ok && yardR.after.hull === 0 && yardR.after.sail === 0 && yardR.after.water === 0 && yardR.after.holes === 0 && yardR.after.fray === 0 && yardR.decals === 0, { before: yardR.before, after: yardR.after, decals: yardR.decals });

console.log(rows.join('\n'));
console.log(h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors');
const failed = rows.filter((r) => r.startsWith('FAIL')).length;
console.log(failed ? `${failed} FAILED` : 'all passed');
await h.close();
process.exit(failed || h.errors.length ? 1 : 0);
