// node tests/shark/checks.mjs : the rules, checked numerically. Prints PASS / FAIL lines.
import { open } from './lib.mjs';
const h = await open();
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) { fails++; process.exitCode = 1; } };
await h.ev(() => { __tw.freeze = true; __tw.noRender = true; __tw.sharks.debug.G.censusT = 1e9; __tw.cam.debug.forceFallback();
  const el = __tw.renderer.domElement, R = el.getBoundingClientRect(); window.__mid = { clientX: R.left + R.width / 2, clientY: R.top + R.height / 2, button: 0, bubbles: true };
  window.dispatchEvent(new PointerEvent('pointermove', __mid)); el.dispatchEvent(new PointerEvent('pointerdown', __mid)); window.dispatchEvent(new PointerEvent('pointerup', __mid)); __tw.advance(0.3);
  window.__reset = (s, mode = 'dive', y = -3.5) => { const T = __tw; T.sharks.debug.clear(); T.sharks.debug.G.censusT = 1e9; T.sharks.debug.G.lull = 0; T.sharks.debug.G.aggrCool = 0; T.danger.health = 1; T.danger.grace = 0; T.state.g.bag = []; for (const k in T.sharks.counts) T.sharks.counts[k] = 0;
    __twTeleport(s.x, s.z, mode, y, 0, 0.1); T.player.breath = 1; T.advance(0.5); if (mode === 'dive') { T.player.position.y = y; T.advance(0.2); } };
  window.__run = (secs, each) => { const T = __tw; for (let i = 0, n = Math.round(secs * 30); i < n; i++) { T.player.breath = 1; if (each && each(i / 30) === false) break; T.advance(1 / 30, 1 / 30); } };
  // spawn about `dist` m away, trying bearings from `ang` round until the water is deep enough
  window.__spawn = (kind, dist, ang = 0) => { for (let k = 0; k < 16; k++) { const s = __tw.sharks.debug.spawn(kind, dist, ang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39); if (s) return s; } return null; };
  window.__look = (s) => { const T = __tw, c = T.camera.position; T.cam.reset(Math.atan2(s.x - c.x, s.z - c.z), Math.atan2(c.y - s.y, Math.hypot(s.x - c.x, s.z - c.z))); };
});
const cays = await h.findWater(4300, -300, 8);

// 1. who lives where
const cen = await h.ev((cays) => {
  const S = __tw.sharks, c = (x, z, t = 5000) => S.debug.census(x, z, t);
  let home = 0, white = 0, ham = 0; const N = 4000;
  for (let i = 0; i < N; i++) { if (c(60, -84, i * 300 + 1).greyreef) home++; if (c(700, 4600, i * 300 + 1).greatwhite) white++; if (c(600, 6900, i * 600 + 1).hammerhead) ham++; }
  return { cays: c(cays.x, cays.z), atoll: c(1900 + 520, -1300), wreck: c(3250, -3240), mid: c(3000, 1200), kelp: c(-3924, -1640), flats: c(1916, 2200), home: home / N, white: white / N, ham: ham / N, trenchG: __tw.world.groundAt(600, 6900), wbG: __tw.world.groundAt(700, 4600) };
}, cays);
ok('cays: three grey reef sharks', cen.cays.greyreef === 3);
ok('atoll outer reef: two grey reef sharks', cen.atoll.greyreef === 2);
ok('wreck field: a tiger shark', cen.wreck.tiger === 1);
ok('open sea, kelp and flats: none', [cen.mid, cen.kelp, cen.flats].every((c) => c.greyreef + c.tiger + c.hammerhead + c.greatwhite === 0));
ok('home reef: a visitor in about 5% of 5-minute slots', cen.home > 0.03 && cen.home < 0.07, `fraction ${cen.home.toFixed(3)}`);
ok('off Whalebone: a great white in about 30% of slots', cen.white > 0.25 && cen.white < 0.35, `fraction ${cen.white.toFixed(3)}, seabed ${cen.wbG.toFixed(0)} m`);
ok('trench: the hammerhead school in about 75% of slots', cen.ham > 0.7 && cen.ham < 0.8, `fraction ${cen.ham.toFixed(3)}, seabed ${cen.trenchG.toFixed(0)} m`);

// 2. health: holds in the water, comes back out of it
const reg = await h.ev((s) => { const T = __tw; __reset(s); T.danger.hurt(0.3); __run(20); const wet = T.player.health; T.player.setMode('helm'); __run(20); const dry20 = T.player.health; __run(30); return { wet, dry20, dry50: T.player.health, hud: getComputedStyle(document.getElementById('twHealth')).display }; }, cays);
ok('health does not come back in the water', Math.abs(reg.wet - 0.7) < 1e-6, `after 20 s in the water ${reg.wet.toFixed(2)}`);
ok('health comes back on the boat', reg.dry20 > 0.95 && reg.dry50 === 1, `after 20 s aboard ${reg.dry20.toFixed(2)}, after 50 s ${reg.dry50}`);
ok('health panel hidden when healthy', reg.hud === 'none');

// 3. black-out: only the bag's fish are lost
const bo = await h.ev((s) => { const T = __tw; __reset(s);
  for (const [id, name, L, W] of [['snapper', 'Red snapper', 0.6, 2.8], ['snapper', 'Red snapper', 0.5, 2.1], ['sardine', 'Sardine', 0.2, 0.1]]) T.log.add({ speciesId: id, name, length: L, weight: W, method: 'spear' });
  T.state.addLoot({ speciesId: 'loot-coin', name: 'Old coin', length: 0.03, weight: 0.01, loot: true });
  T.state.g.hold.push({ id: 999, speciesId: 'tuna', name: 'Bluefin tuna', length: 2, weight: 100, method: 'rod', caughtDay: 1, caughtTime: 0 });
  const before = { money: T.state.g.money, up: JSON.stringify(T.state.g.upgrades), hold: T.state.g.hold.length, bag: T.state.g.bag.length };
  T.danger.hurt(0.6, { by: 'a tiger shark', text: 'A tiger shark took' }); const mid = T.player.health; T.danger.hurt(0.6, { by: 'a tiger shark', text: 'A tiger shark took' });
  __run(1.5); const during = { out: T.danger.blackedOut, mode: T.player.mode, text: T.danger.lastText, blackOpacity: document.getElementById('twBlackout').style.opacity };
  __run(6);
  const r = { before, mid, during, after: { money: T.state.g.money, up: JSON.stringify(T.state.g.upgrades), hold: T.state.g.hold.length, bag: T.state.g.bag.map((f) => f.name), hp: T.player.health, out: T.danger.blackedOut, grace: T.danger.grace, mode: T.player.mode, n: T.sharks.list.length } };
  T.state.g.hold = []; T.state.g.bag = []; return r; }, cays);
ok('black-out: wakes at the helm, screen black with the text', bo.during.out && bo.during.mode === 'helm' && Number(bo.during.blackOpacity) === 1, `${bo.during.mode}, overlay ${bo.during.blackOpacity}: ${bo.during.text}`);
ok('black-out: bag fish lost, treasure kept', bo.after.bag.length === 1 && bo.after.bag[0] === 'Old coin', JSON.stringify(bo.after.bag));
ok('black-out: money, gear and hold untouched', bo.after.money === bo.before.money && bo.after.up === bo.before.up && bo.after.hold === bo.before.hold);
ok('black-out: awake again at half health with a truce', !bo.after.out && bo.after.hp >= 0.5 && bo.after.grace > 20, `health ${bo.after.hp.toFixed(2)}, truce ${bo.after.grace.toFixed(0)} s`);

// 4. the escalation is complete and ordered when ignored; looking at it stops it; a jab stops it; leaving the water stops it
const esc = await h.ev((s) => { const T = __tw, S = T.sharks; __reset(s);
  const a = __spawn('greyreef', 30, Math.PI); a.interest = 0.9; const seen = [], at = {};
  __run(300, (t) => { T.cam.reset(0, 1.35);   /* looking at the sand the whole time */ if (seen[seen.length - 1] !== a.state) { seen.push(a.state); if (at[a.state] == null) at[a.state] = +t.toFixed(1); } if (S.counts.bites) return false; });
  return { seen, at, c: { ...S.counts }, hp: T.player.health, msg: T.player.message }; }, cays);
const order = ['patrol', 'orbit', 'display', 'charge'].map((k) => esc.at[k]);
ok('ignored: patrol, circle, display, charge in that order, bumps before the bite', order.every((v, i) => v != null && (i === 0 || v > order[i - 1])) && esc.c.bumps >= 2 && esc.c.bites === 1, `first times ${JSON.stringify(esc.at)}; bumps ${esc.c.bumps}, bites ${esc.c.bites}, health ${esc.hp.toFixed(2)}`);
ok('ignored: at least 3 s of display before every charge', esc.c.displays >= esc.c.charges && esc.at.charge - esc.at.display >= 3, `display ${esc.at.display} s, charge ${esc.at.charge} s`);
for (const kind of ['greyreef', 'tiger', 'greatwhite', 'hammerhead']) {   // the hammerhead bites too since 14 December 2026
  const r = await h.ev(([s, kind]) => { const T = __tw, S = T.sharks; __reset(s);
    const a = __spawn(kind, 7, Math.PI); S.debug.force(a, 'display', { esc: 1, rad: 5.5, interest: 1 });
    let lookAt = 1.0;   // the player turns a second after the display starts
    __run(60, (t) => { if (t > lookAt) __look(a); });
    return { c: { ...S.counts }, state: a.state, hp: T.player.health }; }, [cays, kind]);
  ok(`${kind}: looking at it prevents every charge for a minute`, r.c.charges === 0 && r.c.bumps === 0 && r.c.bites === 0 && r.c.facedDown >= 1, `faced down ${r.c.facedDown}, displays ${r.c.displays}, now ${r.state}`);
  const j = await h.ev(([s, kind]) => { const T = __tw, S = T.sharks; __reset(s); T.cam.reset(0, 0.1);
    const a = __spawn(kind, 9, 0); a.bumps = 5; S.debug.force(a, 'charge', { esc: 1, interest: 1 });
    let clicked = false;
    __run(4, () => { __look(a); if (!clicked && a.dist < 3.4 + a.K.L * 0.3) { clicked = true; T.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', __mid)); } });
    window.dispatchEvent(new PointerEvent('pointerup', __mid)); __run(1.5);
    return { c: { ...S.counts }, state: a.state, wary: a.wary, hp: T.player.health }; }, [cays, kind]);
  ok(`${kind}: a jab during the charge turns it (it would have bitten)`, j.c.jabs === 1 && j.c.bites === 0 && j.c.bumps === 0 && j.hp === 1, `state ${j.state}, keeps away ${j.wary.toFixed(0)} s`);
}
const thr = await h.ev((s) => { const T = __tw, S = T.sharks; __reset(s); T.cam.reset(0, 0.1);
  const a = __spawn('tiger', 7.5, 0); S.debug.force(a, 'display', { esc: 1, rad: 7.5, interest: 1 }); a.yaw = Math.PI / 2;
  let n = 0; __run(3, () => { a.nerveT = 0; a.dispT = 0; __look(a); n++; if (n === 20) T.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', __mid)); if (n === 26) window.dispatchEvent(new PointerEvent('pointerup', __mid)); const sp = T.player.debug.spear; if (sp.state === 'fly') { const d = Math.hypot(sp.pos.x + sp.dir.x * 1.2 - a.x, sp.pos.y + sp.dir.y * 1.2 - a.y, sp.pos.z + sp.dir.z * 1.2 - a.z); window.__md = Math.min(window.__md ?? 99, d); } if (S.counts.jabs) return false; });
  return { jabs: S.counts.jabs, dist: a.dist, state: a.state, md: window.__md, sp: T.player.debug.spear.state, tool: T.player.tool }; }, cays);
ok('a spear thrown at a displaying shark 7 m away turns it', thr.jabs === 1, `state ${thr.state} ${JSON.stringify(thr)}`);
const out = await h.ev((s) => { const T = __tw, S = T.sharks; __reset(s);
  const a = __spawn('tiger', 6, Math.PI); S.debug.force(a, 'display', { esc: 1, rad: 5.5, interest: 1 });
  __run(1); T.player.setMode('helm'); __run(8);
  return { c: { ...S.counts }, state: a.state, threat: S.threat }; }, cays);
ok('getting out of the water ends it', out.c.charges === 0 && out.state === 'patrol' && out.threat === 0, `state ${out.state}`);

// 5. the timid home visitor stays harmless, even with blood in the water (the hammerhead was checked here too until it was
// given a bite on 14 December 2026; its bite is checked in tests/shark/hammerhead-node.mjs and in section 4 above)
for (const [kind, timid] of [['greyreef', true]]) {
  const r = await h.ev(([s, kind, timid]) => { const T = __tw, S = T.sharks; __reset(s);
    const a = __spawn(kind, 14, Math.PI); a.timid = timid; a.interest = 1; S.debug.G.school.x = a.x; S.debug.G.school.z = a.z; S.debug.G.school.has = true;
    __run(150, () => { T.cam.reset(0, 0.1); S.debug.G.blood = 1; S.debug.G.bx = T.player.position.x; S.debug.G.bz = T.player.position.z; });
    return { c: { ...S.counts }, hp: T.player.health }; }, [cays, kind, timid]);
  ok(`${timid ? 'the home visitor' : kind}: never displays, charges or bites (150 s ignored, blood in the water)`, r.c.displays === 0 && r.c.charges === 0 && r.c.bites === 0 && r.hp === 1, `came to look ${r.c.curious} times`);
}

// 6. shallow water is a refuge
const sh = await h.ev(() => { const T = __tw, S = T.sharks;
  // a spot about 1.3 m deep with deeper water beside it
  let best = null; for (let d = 0; d < 400 && !best; d += 4) for (let k = 0; k < 24 && !best; k++) { const a = k / 24 * 6.2832, x = 4300 + Math.sin(a) * d, z = -300 + Math.cos(a) * d, g = T.world.groundAt(x, z);
    if (g < -1.22 && g > -1.42) for (let j = 0; j < 12; j++) { const b = j / 12 * 6.2832, g2 = T.world.groundAt(x + Math.sin(b) * 22, z + Math.cos(b) * 22); if (g2 < -3.2) { best = { x, z, g, b }; break; } } }
  if (!best) return null;
  __reset(best, 'swim'); const a = S.debug.spawn('greyreef', 22, best.b); if (!a) return { spawned: false, best };
  a.bumps = 5; S.debug.force(a, 'charge', { esc: 1, interest: 1 });
  __run(14, () => { T.cam.reset(best.b + Math.PI, 0.3); });
  return { c: { ...S.counts }, hp: T.player.health, mode: T.player.mode, g: best.g }; });
ok('a shark cannot follow into chest-deep water', sh && sh.c && sh.c.bites === 0 && sh.c.bumps === 0, JSON.stringify(sh && (sh.c ? { depth: -sh.g.toFixed(2), mode: sh.mode, turnedBack: sh.c.shallowEscapes } : sh)));

console.log(h.errors.length ? h.errors.join('\n') : 'no console errors');
console.log(fails ? `${fails} FAILED` : 'all passed');
await h.close();
