// Part tiers and customising in the running game: node --import ./tests/zone/on-index.mjs tests/yard/custom.mjs
// What each best part does, the looks on the model, paid once for the fleet, and the panel at desktop width
// (screenshots into p4shots/custom/ui-*.png).
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
mkdirSync(ROOT + 'p4shots/custom', { recursive: true });
const rows = []; const ok = (name, pass, info = '') => (pass || (process.exitCode = 1), rows.push(`${pass ? 'PASS' : 'FAIL'}  ${name}  ${typeof info === 'string' ? info : JSON.stringify(info)}`));
const h = await open(process.env.PAGE || 'index.html', 'play=1&mute=1', { width: 1280, height: 720 });
h.page.on('pageerror', (e) => console.log('pageerror stack:', String(e.stack).slice(0, 900)));
const shot = async (name) => { await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: ROOT + 'p4shots/custom/' + name + '.png', timeout: 180000 }); };

const r = await h.ev(async () => {
  const tw = __tw, { yard, state, boat, player, world } = tw, o = {}, M = await import('./shipyard.js'), { SHARED } = await import('./shared.js');
  tw.freeze = true; tw.noRender = true; state.newGame(); tw.advance(0.1); state.g.money = 1e6;
  const dockAt = () => boat.position.set(world.dock.x + 4, 0, world.dock.zend - 2);
  const atDock = (fn) => { const p = boat.position.clone(); dockAt(); const q = fn(); boat.position.copy(p); return q; };
  const buy = (k, n = 1) => { let q; for (let i = 0; i < n; i++) q = atDock(() => yard.buyUp(k)); return q; };
  const press = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
  const sea = () => { boat.position.set(300, 0, -900); boat.heading = 2.2; boat.speed = 0; player.setMode('helm'); };
  atDock(() => yard.buyTier(3)); tw.advance(0.2); sea(); tw.advance(2);
  // ── every part to its best, three at a time by kind (the three-master has room for most; the rest go to storage in between) ──
  o.levels = {}; o.spent0 = state.g.money;
  for (const k of ['keel', 'rudder', 'copper', 'winch', 'vane', 'sonar', 'livewell', 'icebox']) { buy(k, 3); o.levels[k] = yard.record.up[k]; }
  o.fourth = buy('keel'); tw.advance(0.2);
  o.tune = { heel: boat.tune.heel, turn: boat.tune.turn, hull: boat.tune.hull, sheetRate: boat.tune.sheetRate, autoRate: yard.plan.autoRate };
  o.base = (() => { const b = { tune: {} }; M.applyTune(b, 3, {}); return b.tune; })();
  // the course keeper: V wind angle, V compass course, V off
  sea(); tw.advance(8); press('KeyV'); o.v1 = { on: yard.pilot.on, compass: yard.pilot.compass };
  press('KeyV'); o.v2 = { on: yard.pilot.on, compass: yard.pilot.compass }; const hd0 = boat.heading;
  tw.advance(45); o.held = +(Math.abs(Math.atan2(Math.sin(boat.heading - hd0), Math.cos(boat.heading - hd0))) * 57.3).toFixed(1); o.chip = document.querySelector('.twy-chip').textContent.slice(0, 160);
  // knock her 25 degrees off: the keeper brings her back
  boat.heading = hd0 + 0.44; tw.advance(30); o.back = +(Math.abs(Math.atan2(Math.sin(boat.heading - hd0), Math.cos(boat.heading - hd0))) * 57.3).toFixed(1);
  press('KeyV'); o.v3 = yard.pilot.on;
  // livewell and ice chest
  const fish = (id, weight) => ({ id, name: 'Test fish', weight, caughtDay: state.g.day - 2, caughtTime: state.g.time });
  const small = fish(99991, 2), mid = fish(99992, 8), big = fish(99993, 14); state.g.hold.push(small, mid, big);
  o.fresh = [small, mid, big].map((f) => +state.freshness(f).toFixed(3));
  yard.record.up.icebox = 1; yard.record.up.livewell = 1; o.freshBasic = [small, mid, big].map((f) => +state.freshness(f).toFixed(3));
  yard.record.up.icebox = 3; yard.record.up.livewell = 3;
  yard.record.up.icebox = 0; yard.record.up.livewell = 0; o.freshNone = [small, mid, big].map((f) => +state.freshness(f).toFixed(3));
  yard.record.up.icebox = 3; yard.record.up.livewell = 3;
  for (const f of [small, mid, big]) state.g.hold.splice(state.g.hold.indexOf(f), 1);
  // sounder text with the scanning head
  tw.advance(3); o.sonar = document.querySelector('.twy-fish').textContent;
  // the deck parts: swap the work parts out for room is not needed (deck slots are their own kind)
  for (const k of ['platform', 'lights', 'signal', 'nest', 'rods']) { buy(k, 3); o.levels[k] = yard.record.up[k]; }
  tw.advance(0.2); o.board = boat.boardReach;
  state.g.time = 23 / 24 * 1200; tw.advance(4); o.lamp3 = +SHARED.lampPos.value[5].w.toFixed(2); o.glow3 = +SHARED.lampCol.value[5].x.toFixed(3);
  yard.preview({ ...JSON.parse(JSON.stringify(yard.record)), up: { ...yard.record.up, lights: 1 }, fleet: undefined }); tw.advance(4); o.lamp1 = +SHARED.lampPos.value[5].w.toFixed(2); o.glow1 = +SHARED.lampCol.value[5].x.toFixed(3);
  yard.preview(null); tw.advance(0.2); state.g.time = 12 / 24 * 1200; tw.advance(1);
  press('KeyB'); o.flare = yard.debug.flares.filter((f) => f.t > 0).map((f) => [+f.t.toFixed(1), +f.vy.toFixed(0)]);
  tw.advance(0.2); o.lookRange = M.NEST_RANGE[yard.shown.up.nest]; o.lines = (tw.advance(1), yard.debug.lines.length); o.rodsLv = yard.debug.linesReady.rods;
  o.spent = o.spent0 - state.g.money;
  // ── looks: paid once, free on every boat, shown on the model ──
  dockAt(); tw.advance(0.1);
  const m0 = state.g.money; o.finish = yard.setLook('finish', 1); o.cloth = yard.setLook('cloth', 2); o.rope = yard.setLook('rope', 3); o.boot = yard.setLook('boot', 4); o.lookCost = m0 - state.g.money;
  tw.advance(0.2);
  const model = boat.debug.model, S = await import('./ship.js');
  const flags = (mesh) => { const a = mesh.geometry.attributes.aDeck; let wood = 0, metal = 0; if (a) for (let i = 0; i < a.count; i++) { const v = a.getX(i); if (v < -150) metal++; else if (v < -99.5) wood++; } return { wood, metal }; };
  let wood = 0, metal = 0; model.root.traverse((c) => { if (c.isMesh && c.geometry.attributes.aDeck) { const f = flags(c); wood += f.wood; metal += f.metal; } });
  o.onModel = { wood, metal, spec: yard.spec().look };
  yard.buyTier(0); tw.advance(0.2); const m1 = state.g.money; o.sloopFinish = yard.setLook('finish', 1); o.sloopCloth = yard.setLook('cloth', 2); o.sloopCost = m1 - state.g.money; o.paid = JSON.stringify(yard.record.paid);
  tw.advance(0.2); let wood0 = 0; model.root.traverse((c) => { if (c.isMesh && c.geometry.attributes.aDeck) wood0 += flags(c).wood; }); o.sloopWood = wood0;
  o.back0 = yard.setLook('finish', 0); tw.advance(0.2); let wood1 = 0; model.root.traverse((c) => { if (c.isMesh && c.geometry.attributes.aDeck) wood1 += flags(c).wood; }); o.sloopWoodOff = wood1;
  o.wire = yard.wire(); o.guest = JSON.stringify(M.specOf(M.decodeYard(o.wire), M.decodeYard(o.wire).cloth).look) === JSON.stringify(yard.spec().look);
  yard.buyTier(3); tw.advance(0.2);
  return o;
});
const all3 = ['keel', 'rudder', 'copper', 'winch', 'sonar', 'livewell', 'icebox', 'platform', 'lights', 'signal', 'nest', 'rods'];
ok('every tiered part reaches its best, and there is no fourth', all3.every((k) => r.levels[k] === 3) && r.levels.vane === 2 && !r.fourth.ok, { levels: r.levels, fourth: r.fourth.reason });
ok('best keel, rudder, sheathing and winches handle better than the bare boat', r.tune.heel < r.base.heel * 0.71 && r.tune.turn > r.base.turn * 1.39 && r.tune.hull > r.base.hull * 1.08 && r.tune.sheetRate === 3 && r.tune.autoRate === 0.8, r.tune);
ok('V sets the wind vane, V again the compass course', r.v1.on && !r.v1.compass && r.v2.on && r.v2.compass, [r.v1, r.v2]);
ok('the course keeper holds the heading for 45 s', r.held < 4, `drift ${r.held} deg; HUD: ${r.chip}`);
ok('knocked 25 degrees off, she comes back to her course', r.back < 5, `${r.back} deg off after 30 s`);
ok('a third V gives the helm back', r.v3 === false);
ok('teak livewell keeps fish under 10 kg alive; cold store slows the loss to a fifth', r.fresh[0] === 1 && r.fresh[1] === 1 && r.fresh[2] < 1 && r.fresh[2] > r.freshBasic[2] && r.freshBasic[1] < 1 && r.freshBasic[0] === 1
  && Math.abs((1 - r.fresh[2]) - (1 - r.freshNone[2]) * 0.2) < 0.002, `2, 8, 14 kg two days old: none ${r.freshNone}, basic ${r.freshBasic}, best ${r.fresh}`);
ok('scanning sonar reports fish and the nearest wreck or bait ball', /fish/i.test(r.sonar), r.sonar);
ok('best platform: climb aboard from 8.5 m', r.board === 8.5, r.board);
ok('great bronze lanterns light half as far again, and brighter', Math.abs(r.lamp3 / r.lamp1 - 1.5) < 0.02 && r.glow3 > r.glow1 * 1.2, `radius ${r.lamp1} -> ${r.lamp3} m, glow ${r.glow1} -> ${r.glow3}`);
ok('bronze cannon: the flare burns 18 s and climbs faster', r.flare.length === 1 && r.flare[0][0] === 18 && r.flare[0][1] === 50, r.flare);
ok('great top: the lookout sees 2.2 times as far; outriggers keep four lines', r.lookRange === 2.2 && r.rodsLv === 3 && r.lines <= 4, { range: r.lookRange, lines: r.lines });
ok('finish, cloth, rope and boot top cost 800 + 600 + 150 + 120', r.finish.ok && r.cloth.ok && r.rope.ok && r.boot.ok && r.lookCost === 1670, r.lookCost);
ok('the model wears them: varnished planks, sheathed bottom, the spec', r.onModel.wood > 100 && r.onModel.metal > 100 && r.onModel.spec.finish === 1 && r.onModel.spec.cloth === 2 && r.onModel.spec.rope === '#2f4d78' && r.onModel.spec.boot === '#27496b', r.onModel);
ok('bought once, free on the sloop too', r.sloopFinish.ok && r.sloopCloth.ok && r.sloopCost === 0 && r.sloopWood > 50, `cost ${r.sloopCost}, paid ${r.paid}, varnished vertices ${r.sloopWood}`);
ok('back to painted for free', r.back0.ok && r.sloopWoodOff === 0);
ok('a guest reading my string builds the same looks', r.guest && r.wire.length <= 64, r.wire);
console.log('spent on best parts:', r.spent);
for (const l of rows) console.log(l.slice(0, 460));
const nGame = rows.length;   // (printed now, so a slow screenshot later does not hide them)

// ── the panel at desktop width ──
const panel = async (tag) => h.ev(async (tag) => {
  const { yard } = __tw, o = {}, q = (s) => [...document.querySelectorAll(s)], click = (s) => { const b = document.querySelector(s); if (b) b.click(); return !!b; };
  __tw.freeze = true; __tw.noRender = true;   // (frozen: the boat still carries way from the sea trials above, and a live sim sails her more than 6 m from where the panel opened, which closes it (shipyard.js update); a slow screenshot let that happen. The panel is DOM only. The panel is the subject: the 3D frame behind it stays as it was, so a slow software renderer cannot stall the screenshot)
  yard.open(); click('[data-key="tab-upgrades"]');
  const fits = () => { const p = document.querySelector('.twy-panel'), pr = p.getBoundingClientRect(); const bad = q('.twy-panel button, .twy-panel .twy-card, .twy-panel .twy-tiers span').filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < pr.left - 1 || b.right > pr.right + 1); });
    const body = document.querySelector('.twy-body'); return { wide: bad.length, scrollX: body.scrollWidth - body.clientWidth, w: Math.round(pr.width), vw: innerWidth }; };
  { const { UP_KEYS, UPGRADES, partFits } = await import('./shipyard.js'), t = __tw.state.g.yard.tier;   // every part of hers with more than one level (Phase 7 added six)
    o.expectTiers = UP_KEYS.filter((k) => partFits(t, k) && UPGRADES[k].levels.length > 1).length; }
  o.tiers = q('.twy-tiers').length; o.chips = q('.twy-tiers span').map((e) => e.textContent).slice(0, 5); o.on = q('.twy-tiers span.on').length; o.best = q('.twy-tag').filter((e) => /Best fitted/.test(e.textContent)).length; o.upFits = fits();
  o.small = Math.min(...q('.twy-tiers span').map((e) => parseFloat(getComputedStyle(e).fontSize)));
  return o;
}, tag);
const pd = await panel('desktop'); await shot('ui-upgrades-desktop');
const paintTab = async () => h.ev(async () => {
  const { LOOKS, LOOK_GROUPS } = await import('./shipyard.js');
  const q = (s) => [...document.querySelectorAll(s)], o = {};
  document.querySelector('[data-key="tab-paint"]').click();
  // The shipyard's own looks (LOOK_GROUPS) come first; the panels other modules add to the tab (shipyard.js lookPanels: boatlooks.js
  // deck and cabin looks, ownership.js helm, names and burgee) follow with their own groups and buttons (data-act deck / own).
  o.groups = q('.twy-group').map((e) => e.textContent); o.cards = q('.twy-body .twy-card b').map((e) => e.textContent); o.expect = Object.values(LOOKS).reduce((a, L) => a + L.opts.length, 0); o.hidden = q('.twy-hidden').map((e) => e.textContent);
  o.own = LOOK_GROUPS.map(([t]) => t); o.ownCards = q('.twy-group').slice(0, LOOK_GROUPS.length).flatMap((g) => [...(g.nextElementSibling?.querySelectorAll('.twy-card b') ?? [])].map((e) => e.textContent));
  o.swatches = q('.twy-sw[data-act="look"]').length; o.others = q('.twy-sw').length - o.swatches;
  const p = document.querySelector('.twy-panel').getBoundingClientRect(); o.wide = q('.twy-panel button, .twy-panel .twy-card').filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < p.left - 1 || b.right > p.right + 1); }).length;
  const body = document.querySelector('.twy-body'); o.scrollX = body.scrollWidth - body.clientWidth;
    return o;
});
const pp = await paintTab(); await shot('ui-paint-desktop');
await h.ev(() => { document.querySelector('.twy-body').scrollTop = 1e5; }); await shot('ui-paint-desktop-2');
ok('upgrades tab: a basic, good, best strip on every tiered part', pd.tiers === pd.expectTiers && pd.tiers >= 13 && pd.chips.join() === 'Basic,Good,Best,Basic,Good' && pd.best >= 10, pd);
ok('upgrades tab fits the panel at desktop width', pd.upFits.wide === 0 && pd.upFits.scrollX <= 0, pd.upFits);
ok('paint tab: hull, sails and rope, flags and carving, eleven looks, then the other modules\' groups', pp.groups.slice(0, 3).join('|') === 'Hull|Sails and rope|Flags and carving' && pp.own.join('|') === 'Hull|Sails and rope|Flags and carving' && pp.ownCards.length === 11 && pp.swatches === pp.expect && pp.groups.length > 3 && pp.others > 0, pp);
ok('paint tab says why the topsides paint and the bottom paint do not show', pp.hidden.length === 2 && /varnished/.test(pp.hidden[0]) && /bronze bottom/.test(pp.hidden[1]), pp.hidden);
ok('paint tab fits the panel at desktop width', pp.wide === 0 && pp.scrollX <= 0, { wide: pp.wide, scrollX: pp.scrollX });
await h.ev(() => __tw.yard.close());
const errs = h.errors.filter((e) => !/favicon|404/.test(String(e)));
ok('no console errors', errs.length === 0, errs.slice(0, 3).join(' | '));
for (const l of rows.slice(nGame)) console.log(l.slice(0, 460));
console.log(rows.some((l) => l.startsWith('FAIL')) ? 'SOME FAILED' : 'ALL PASS');
await h.close();
