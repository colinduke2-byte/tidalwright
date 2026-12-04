// Spear fishing in numbers (agent Y): hit rate by distance and gear, flight time, cycle (throw to ready again) time,
// how close fish come to a still diver and to a swimming one. Works on the old and the new spear code.
// node tests/spear/numbers.mjs [page] [trials] [sections: hit,approach,rolls,fight,reload]
// (the first baseline run stepped at 1/30 s while counting 1/60: its flight and cycle times read half the real ones)
import { open } from '../dive/harness.mjs';
const page = process.argv[2] ?? 'index.html', N = +(process.argv[3] ?? 6), SEC = (process.argv[4] ?? 'hit,approach,rolls,fight,reload').split(',');
const h = await open(page, 'play=1&hour=11&mute=1');
await h.ev(() => { __tw.noRender = true; __tw.cam.debug.forceFallback(); __tw.cam.debug.forceCapture(true); try { localStorage.clear(); } catch (e) {} });
const R = await h.ev(() => ({ x: __tw.world.reef.x, z: __tw.world.reef.z }));
await h.go(R.x, -3, R.z - 6, 0, 0.2, 3);
const trial = (lvl, dist, seed) => h.ev(([lvl, dist, seed]) => {
  const T = __tw, P = T.player, D = P.debug, el = T.renderer.domElement;
  T.state.g.upgrades.spear = lvl; T.state.g.bag.length = 0; if (T.state.g.spearKit) T.state.g.spearKit.pressure = {};
  const pick = () => { const p = P.position; return T.life.fishNear(p.x, p.y, p.z, 70).filter((f) => f.species.family === 'bony' && f.y < -1.5 && f.species.beh.kind !== 'school' && !f.species.protect); };
  let fs = pick(); if (!fs.length) return null;
  const f0 = fs[seed % Math.min(fs.length, 6)], key = (f) => f.pop === f0.pop && f.index === f0.index;
  P.breath = 1; P.setMode('dive', { x: f0.x, z: f0.z - dist, y: Math.max(f0.y + 0.3, T.world.groundAt(f0.x, f0.z - dist) + 0.8), facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.2); T.cam.settle();
  T.advance(lvl >= 2 ? 3.2 : 0.8);
  const cur = () => pick().find(key);
  const centre = () => { for (let k = 0; k < 6; k++) { const f = cur(); if (!f) return; const v = T.camera.position.clone().set(f.x, f.y, f.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
  centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 }));
  T.advance(0.25); centre(); T.advance(0.3); centre(); T.advance(0.15);
  const f = cur(); if (!f) { window.dispatchEvent(new PointerEvent('pointerup', { button: 0 })); T.advance(1); return null; }
  const hd = P.hand.getWorldPosition(T.camera.position.clone()), d = Math.hypot(f.x - hd.x, f.y - hd.y, f.z - hd.z), locked = D.aim.locked, reach = D.aim.inReach, e0 = T.log.entries.length;
  window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
  let fly = 0, cyc = 0, hit = false, sp = null;
  for (let i = 0; i < 900; i++) { T.advance(1 / 30); cyc += 1 / 30; const s = D.spear.state; if (s === 'fly') fly += 1 / 30; if (D.spear.hit) { hit = true; sp = D.spear.hit.species.name; } if (s === 'hand' && !P.reloading && i > 5) break; }
  return { d, locked, reach, hit, caught: T.log.entries.length - e0, fly, cyc, sp };
}, [lvl, dist, seed]);
const rows = [];
if (SEC.includes('hit')) for (const lvl of [0, 1, 2, 3]) for (const dist of [3, 5, 7, 10, 13]) {
  let n = 0, hit = 0, caught = 0, lock = 0, fly = 0, cyc = 0, dsum = 0;
  for (let i = 0; i < N; i++) { const r = await trial(lvl, dist, i); if (!r) continue; n++; dsum += r.d; if (r.locked) lock++; if (r.hit) { hit++; fly += r.fly; } caught += r.caught; cyc += r.cyc; }
  const row = { gear: lvl, placed: dist, dist: +(dsum / n).toFixed(1), n, lock: +(lock / n).toFixed(2), hit: +(hit / n).toFixed(2), landed: +(caught / n).toFixed(2), flyHit: hit ? +(fly / hit).toFixed(2) : null, cycle: +(cyc / n).toFixed(2) };
  rows.push(row); console.log(JSON.stringify(row));
}
// approach: how near do fish come to a diver lying still on the bottom, and to one swimming along it
const appr = !SEC.includes('approach') ? null : await h.ev(([R]) => {
  const T = __tw, P = T.player, out = {};
  const near = () => { const p = P.position; const a = T.life.fishNear(p.x, p.y, p.z, 30).filter((f) => f.species.family === 'bony'); return { d1: a[0]?.dist ?? 99, d5: a.slice(0, 5).reduce((s, f) => s + f.dist, 0) / Math.max(1, Math.min(5, a.length)), in4: a.filter((f) => f.dist < 4).length, in8: a.filter((f) => f.dist < 8).length }; };
  for (const mode of ['still', 'swim', 'sprint']) {
    const x = R.x, z = R.z - 4, g = T.world.groundAt(x, z); P.breath = 1; P.setMode('dive', { x, z, y: g + 0.7, facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.05); T.cam.settle(); T.life.reset(P.position); T.advance(3);
    let d1 = 0, d5 = 0, in4 = 0, in8 = 0, n = 0, min = 99;
    if (mode !== 'still') T.keys.add('KeyW'); if (mode === 'sprint') T.keys.add('ShiftLeft');
    for (let i = 0; i < 40; i++) { P.breath = 1; if (mode !== 'still' && i % 8 === 7) T.cam.turn(1.6, 0); T.advance(0.5); if (i < 16) continue; const m = near(); d1 += m.d1; d5 += m.d5; in4 += m.in4; in8 += m.in8; min = Math.min(min, m.d1); n++; }
    T.keys.delete('KeyW'); T.keys.delete('ShiftLeft');
    out[mode] = { nearest: +(d1 / n).toFixed(2), nearest5: +(d5 / n).toFixed(2), within4: +(in4 / n).toFixed(1), within8: +(in8 / n).toFixed(1), closest: +min.toFixed(2) };
  }
  return out;
}, [R]);
if (appr) console.log('approach', JSON.stringify(appr));
const hasKit = await h.ev(() => !!__tw.player.spearKit);
// shot outcomes by placement, tip and size: 4000 rolls each (spear.js rollShot)
if (hasKit && SEC.includes('rolls')) {
  const rolls = await h.ev(() => {
    const kit = __tw.player.spearKit, out = [], fake = (kg) => ({ weight: kg, length: 0.5, species: { name: 'fish', id: 'x' } });
    for (const [gi, kg] of [[0, 0.8], [0, 3], [0, 8], [2, 8], [2, 22], [3, 30]]) for (const tip of ['flopper', 'paralyser', 'slip']) for (const float of [false, true]) {
      if (float && kg < kit.GEAR[gi].big) continue;
      const row = { gear: kit.GEAR[gi].id, kg, tip, float };
      for (const place of ['gill', 'body', 'tail', 'spine']) { let hold = 0, tear = 0, stone = 0; const n = 4000;
        for (let i = 0; i < n; i++) { const r = kit.rollShot(fake(kg), place, 1, { gear: kit.GEAR[gi], tip, float }); if (r.hold && r.tearAt < 0 && !r.monster) hold++; if (r.tearAt >= 0) tear++; if (r.stoned) stone++; }
        row[place] = +(hold / n).toFixed(2); }
      out.push(row);
    }
    return out;
  });
  console.log('landed share by placement (full power; a monster without a float never lands unless stoned):'); for (const r of rolls) console.log(JSON.stringify(r));
}
// real fights: a fish of a set weight, speared from 4 m, through the whole state machine
if (hasKit && SEC.includes('fight')) {
  const fight = (lvl, kg, float, tip, seed) => h.ev(([lvl, kg, float, tip, seed]) => {
    const T = __tw, P = T.player, D = P.debug, el = T.renderer.domElement, kit = P.spearKit;
    T.state.g.upgrades.spear = lvl; T.state.g.bag.length = 0; const d = kit.data(); d.float = float ? 1 : 0; d.tips[tip] = 1; d.tip = tip; d.pressure = {}; T.advance(1 / 30);
    if (!T.life._fn) { T.life._fn = T.life.fishNear; T.life.fishNear = (...a) => { const r = T.life._fn(...a); if (T.life._kg) for (const h of r) h.weight = T.life._kg; return r; }; }
    T.life._kg = 0;
    const pick = () => { const p = P.position; return T.life.fishNear(p.x, p.y, p.z, 70).filter((f) => f.species.family === 'bony' && f.y < -2 && f.species.beh.kind !== 'school' && !f.species.protect); };
    const fs = pick(); if (!fs.length) return null;
    const f0 = fs[seed % Math.min(fs.length, 6)], key = (f) => f.pop === f0.pop && f.index === f0.index;
    P.breath = 1; P.setMode('dive', { x: f0.x, z: f0.z - 4, y: Math.max(f0.y + 0.3, T.world.groundAt(f0.x, f0.z - 4) + 0.8), facing: 0 }); P.velocity.set(0, 0, 0); T.cam.reset(0, 0.2); T.cam.settle();
    T.advance(lvl >= 2 ? 3.2 : 0.8); T.life._kg = kg;
    const cur = () => pick().find(key);
    const centre = () => { for (let k = 0; k < 6; k++) { const f = cur(); if (!f) return; const v = T.camera.position.clone().set(f.x, f.y, f.z).project(T.camera); T.cam.turn(v.x * 640 * 0.0011, -v.y * 360 * 0.0011); T.advance(1 / 30); } };
    centre(); el.dispatchEvent(new PointerEvent('pointerdown', { button: 0 })); T.advance(0.3); centre(); T.advance(0.5); centre();
    const e0 = T.log.entries.length, c0 = { ...kit.counts }, p0 = P.position.clone();
    window.dispatchEvent(new PointerEvent('pointerup', { button: 0 }));
    let ft = 0, tow = 0, place = null, fought = false, maxLine = 0;
    for (let i = 0; i < 1500; i++) { P.breath = 1; T.advance(1 / 30); const s = D.spear.state; if (D.spear.shot) place = D.spear.shot.place; if (s === 'fight') { fought = true; ft += 1 / 30; tow = Math.max(tow, P.position.distanceTo(p0)); maxLine = Math.max(maxLine, D.spear.pos.distanceTo(P.position)); } if ((s === 'hand' || s === 'lost') && !P.reloading && i > 5) break; }
    const c = kit.counts, out = D.spear.state === 'lost' ? 'lost' : T.log.entries.length > e0 ? 'landed' : c.hits === c0.hits ? 'miss' : 'tore';
    if (D.spear.state === 'lost') { D.spear.state = 'hand'; kit.onRecover(0, true); T.advance(0.2); }   // (a spare, without the trip to the boat)
    T.life._kg = 0;
    return { out, place: place + (out === 'tore' ? `(${D.spear.shot ? [D.spear.shot.hold ? 'held' : 'nohold', D.spear.shot.tearAt.toFixed(2), (D.spear.power ?? -1).toFixed(2)].join('/') : '?'}|${P.message.slice(0, 40)})` : ''), fought, ft, tow, maxLine };
  }, [lvl, kg, float, tip, seed]);
  for (const [lvl, kg, float, tip] of [[0, 9, false, 'flopper'], [0, 9, true, 'flopper'], [0, 16, false, 'flopper'], [0, 16, true, 'slip'], [2, 24, false, 'flopper'], [2, 24, true, 'flopper'], [2, 24, true, 'slip']]) {
    const tally = { landed: 0, tore: 0, lost: 0, miss: 0 }; let ft = 0, tow = 0, line = 0, nf = 0, n = 0; const tr = [];
    for (let i = 0; i < N; i++) { const r = await fight(lvl, kg, float, tip, i); if (!r) continue; n++; tally[r.out]++; tr.push(`${r.place}:${r.out}`); if (r.fought) { nf++; ft += r.ft; tow = Math.max(tow, r.tow); line = Math.max(line, r.maxLine); } }
    console.log('fight', JSON.stringify({ gear: lvl, kg, float, tip, n, ...tally, fights: nf, fightSecs: nf ? +(ft / nf).toFixed(1) : null, maxTow: +tow.toFixed(1), maxLine: +line.toFixed(1), shots: tr.join(' ') }));
  }
}
// reload: seconds from the shaft coming home to the first band and to full power
if (hasKit && SEC.includes('reload')) {
  const rl = await h.ev(() => { const T = __tw, P = T.player, kit = P.spearKit, out = {};
    for (const lvl of [0, 1, 2, 3]) { T.state.g.upgrades.spear = lvl; P.breath = 1; P.setMode('dive', { x: -200, z: -300, y: -4, facing: 0 }); T.advance(0.1); kit.onReturned(); let first = null, full = null;
      for (let i = 0; i < 200; i++) { T.advance(1 / 30); if (first == null && kit.ready(0, false)) first = (i + 1) / 30; if (kit.bands >= (kit.gear.bands ?? 1)) { full = (i + 1) / 30; break; } }
      out[kit.gear.id] = { reload: kit.gear.reload, draw: kit.gear.charge, firstShot: kit.gear.mode === 'gun' ? +first.toFixed(2) : 0, fullPower: kit.gear.mode === 'gun' ? +full.toFixed(2) : 0, reach1: +(T.state.stat('spearRange') * (0.5 + 0.5 * (kit.gear.mode === 'gun' ? 1 / kit.gear.bands : 1))).toFixed(1), reachFull: T.state.stat('spearRange') }; }
    T.state.g.upgrades.spear = 0; return out; });
  console.log('reload', JSON.stringify(rl));
}
await h.close();
