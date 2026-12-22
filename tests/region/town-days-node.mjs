// How the people of Brightwater and Ravenhithe live their day (regions/coral/folk-life.js, 22 December 2026), node only:
//   node --import ./tests/zone/on-index.mjs tests/region/town-days-node.mjs
// 1. whereAt is the plain day it was: every person at every few minutes hashes to the value pinned before this work, storm or no storm.
// 2. The lived day keeps to whereAt's hours; people have a spot each (nobody inside anybody or anything), at meals and in the evening too.
// 3. A storm: people at the water leave first, everybody is home or under a roof within the time it takes to walk, nobody walks through a
//    wall or a post on the way in or out, nobody jumps, and some time after it has eased all are back at their ordinary day.
// 4. Two players on the same weather clock, one there from the start, one who has just come (or slept, or has slow frames), see the
//    same people in the same places to the last digit; weather made by hand (weather.force) sends them in and out as well.
// 5. The weather's own storms over sixty days at both towns: how often they go in, never more than a fair share of the time.
// 6. Noticing: a few at a time, not everybody, never over a talk or on the move, and with a rest between; a boat coming in once.
// 7. The cost of a frame.
// 8. The installed systems on real weather: a guest on another day of their own save, following the host's snapshot, has the same people
//    going in at the same moment; Ravenhithe's hall has a floor to stand on, a step up to it, and benches at a seat's height over it.
import { createHash } from 'node:crypto';
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const Rg = await import('../../region.js');
const W = await import('../../weather.js');
const FL = await import('../../regions/coral/folk-life.js');
const { default: CORAL } = await import('../../regions/coral/region.js');
const { default: NORTH } = await import('../../regions/north/region.js');
const RA = await import('../../regions/coral/islands/ringatoll.js');
const LF = await import('../../regions/north/islands/fjordland.js');
const V = await import('../../regions/coral/village.js');
const T = await import('../../regions/north/town.js');
const { PEOPLE: PC } = await import('../../regions/coral/people.js');
const { PEOPLE: PN } = await import('../../regions/north/people.js');

let fails = 0;
const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const PRINT = process.argv.includes('--print');
const WAS = { Brightwater: 'a3e80a29ff5855ea', Ravenhithe: 'cff054cd1c98d717' };   // (the same day, in the one sea's metres)
const f2 = (v) => v.toFixed(2), DAY = 1200;
const inBox = (b, x, z, r = 0) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot || 0), s = Math.sin(b.rot || 0); return Math.abs(dx * c - dz * s) <= b.hw + r && Math.abs(dx * s + dz * c) <= b.hd + r; };

const RW = CORAL.atlas.islands.find((I) => I.kind === 'ringatoll'), planC = V.villagePlan(RW, RA.shape(RW).height);
const FJ = NORTH.atlas.islands.find((I) => I.kind === 'fjordland'), H0 = LF.shape(FJ).height, HN = (x, z) => H0(x, z) ?? NORTH.seabed(x, z), planN = T.ravenhithe();
const G = planC.grounds;
const towns = [
  { name: 'Brightwater', M: V, PE: PC, plan: planC, pkg: CORAL, days: () => { delete planC.days; return V.villageDays(planC); }, roof: (q) => q.place === 'meeting' || q.place === 'shed' || q.place === 'stall',
    solid: { obstacles: [...planC.obstacles, ...planC.stallBuild.obstacles, ...G.obstacles], boxes: [...planC.boxes, ...planC.stallBuild.boxes, ...G.boxes] } },
  { name: 'Ravenhithe', M: T, PE: PN, plan: planN, pkg: NORTH, days: () => { T.townDays(planN, HN); planN.days.H = null; return T.townDays(planN, HN); }, roof: (q) => q.place === 'hall' || q.place === 'stall',
    solid: { obstacles: [...planN.obstacles, ...planN.stallObstacles], boxes: [...planN.boxes, ...planN.stallBoxes] } },
];
/** What a person standing or walking at (x, z) is in: a wall, a post. Their own radius is 0.2 m (they are drawn 0.4 m broad). */
const within = (S, x, z, r = 0.12) => { for (const o of S.obstacles) if (Math.hypot(o.x - x, o.z - z) < o.r + r) return `post r ${o.r}`; for (const b of S.boxes) if (inBox(b, x, z, r - 0.06)) return `wall ${f2(b.hw)}x${f2(b.hd)}`; return null; };

for (const t of towns) {
  const { name, M, PE, plan, solid } = t;
  // ---- 1. whereAt as it was
  const plain = () => { const h = createHash('sha256'); PE.forEach((P, i) => { for (let q = 0; q < 24; q += 0.04) { const w = M.whereAt(P, q, plan, i, {}); h.update(JSON.stringify([w.x, w.z, w.yaw, w.moving, w.doing, w.inside, w.place])); } }); return h.digest('hex').slice(0, 16); };
  const h0 = plain(); if (PRINT) console.log(name, h0);
  ok(`${name}: whereAt is the plain day it was before (${h0})`, h0 === WAS[name], WAS[name]);

  // ---- 2. the lived day, fair weather
  const D = t.days(), o = {}, calm = () => 0.05; D.reset(); D.sense(5000, calm);
  { const off = []; PE.forEach((P, i) => { for (let q = 0.02; q < 24; q += 0.05) { const w = M.whereAt(P, q, plan, i, {}); D.at(i, q, null, o); if (!w.moving && !o.moving && w.place && o.place && w.place !== o.place && !(o.place === 'stallFront' && w.place === 'stall') && !(q >= 12 && q < 15.5)) off.push(`${P.id} ${f2(q)} ${w.place}/${o.place}`); } });
    ok(`${name}: the lived day keeps whereAt's places and hours outside the noon meal`, !off.length, off.slice(0, 4).join('; ')); }
  const crowd = (at, step, from, to) => { let worst = 9, who = ''; for (let q = from; q < to; q += step) { const L = PE.map((P, i) => ({ id: P.id, ...at(i, q, {}) })).filter((w) => !w.moving && !w.inside).map((w) => ({ ...w, X: w.seat ? w.seat.x : w.x, Z: w.seat ? w.seat.z : w.z })); for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) { const d = Math.hypot(L[a].X - L[b].X, L[a].Z - L[b].Z); if (d < worst) { worst = d; who = `${L[a].id} and ${L[b].id} at ${L[a].place} ${f2(q)}`; } } } return [worst, who]; };
  { const [d, who] = crowd((i, q, w) => D.at(i, q, null, w), 0.05, 0, 24); ok(`${name}: nobody stands or sits within 0.65 m of anybody all day (${f2(d)} m)`, d > 0.65, who); }
  { const bad = []; PE.forEach((P, i) => { for (let q = 0; q < 24; q += 0.004) { D.at(i, q, null, o); if (o.inside) continue; const why = within(solid, o.x, o.z); if (why) { const k = `${P.id} ${o.moving ? 'on the way' : 'at ' + o.place} ${f2(q)} ${why}`; if (!bad.some((s) => s.startsWith(P.id + ' ' + (o.moving ? 'on' : 'at')))) bad.push(k); } } }); ok(`${name}: nobody stands in or walks through a wall or a post all day`, !bad.length, bad.join('; ')); }
  { let far = 0, who = ''; PE.forEach((P, i) => { let l = null; for (let q = 0; q <= 24; q += 0.01) { const w = D.at(i, q % 24, null, {}); if (l) { const d = Math.hypot(l.x - w.x, l.z - w.z); if (d > far) { far = d; who = `${P.id} ${f2(q)}`; } } l = w; } }); ok(`${name}: nobody jumps all day (${f2(far)} m the longest half second)`, far < 0.65, who); }
  { const ev = PE.map((P, i) => ({ ...D.at(i, 20.2, null, {}) })), sit = ev.filter((q) => q.seat).length, noon = PE.map((P, i) => D.at(i, 13.2, null, {})).filter((q) => !q.moving && (q.place === 'oven' || q.place === 'hall')).length;
    ok(`${name}: people meet at noon (${noon}) and sit down of an evening (${sit} on seats)`, noon >= 5 && sit >= 4); }

  // ---- 3. a storm, at different hours
  const storm = (a, b) => (q) => (q < a || q > b + 60 ? 0.05 : q < a + 60 ? 0.05 + 0.5 * (q - a) / 60 : q > b ? 0.55 * (1 - (q - b) / 60) : 0.55);
  const S0 = 20 * DAY, runs = [[9, 300], [12.4, 260], [15, 420], [17.9, 300], [19.5, 240], [4.5, 300], [11, 30]];
  let late = 0, jump = 0, jumpWho = '', walls = [], seaFirst = true, away = [], outs = [], backAt = 0, close = 9, closeWho = '', spells = 0;
  for (const [hr, len] of runs) {
    const a = S0 + hr * 50, sig = storm(a, a + len); D.reset(); let t0 = null, t1 = null; const last = PE.map(() => null), leave = PE.map(() => null), was = PE.map(() => null);
    for (let q = a - 60; q < a + len + 900; q += 0.5) {
      D.sense(q, sig); const e = D.storms[D.storms.length - 1]; if (e) { t0 = e.t0; t1 = e.t1; }
      const L = PE.map((P, i) => ({ ...D.at(i, (q % DAY) / 50, q, {}) }));
      L.forEach((w, i) => {
        if (last[i]) { const j = Math.hypot(w.x - last[i].x, w.z - last[i].z); if (j > jump) { jump = j; jumpWho = `${PE[i].id} ${f2((q % DAY) / 50)}`; } }
        if (e && w.sheltering && leave[i] === null) { leave[i] = q - t0; was[i] = last[i]; }
        if (!w.inside && (w.sheltering || w.moving)) { const why = within(solid, w.x, w.z); if (why && !walls.some((s) => s.startsWith(PE[i].id))) walls.push(`${PE[i].id} ${f2((q % DAY) / 50)} ${why}`); }
        last[i] = w;
      });
      if (e && t1 === null && q > t0 + 170) { spells++; for (const [i, w] of L.entries()) if (!(w.inside || t.roof(w))) { if (w.moving) late = Math.max(late, q - t0); away.push(`${PE[i].id} ${w.place} ${Math.round(q - t0)}`); }
        const R = L.filter((w) => !w.inside); for (let x = 0; x < R.length; x++) for (let y = x + 1; y < R.length; y++) { const p = R[x].seat || R[x], r = R[y].seat || R[y], d = Math.hypot(p.x - r.x, p.z - r.z); if (d < close) { close = d; closeWho = R[x].place; } } }
      if (t1 !== null) { const n = L.filter((w, i) => { const g = D.fair(i, (q % DAY) / 50, {}); return Math.hypot(g.x - w.x, g.z - w.z) > 0.01; }).length; if (n) backAt = Math.max(backAt, q - t1); if (q > t1 + 700 && n) outs.push(n); }
    }
    const sea = leave.filter((v, i) => v !== null && was[i] && ['jetty', 'jettyEnd', 'slip', 'beach', 'lookout', 'quay', 'quayEnd'].includes(was[i].place)), land = leave.filter((v, i) => v !== null && was[i] && ['shed', 'nets', 'racks', 'oven', 'taro', 'palms', 'yard', 'tar', 'smokehouse', 'green'].includes(was[i].place));
    if (sea.length && land.length && Math.max(...sea) > Math.min(...land)) seaFirst = false;
  }
  ok(`${name}: in a storm everybody is home or under a roof within 170 s of its start (${spells} looks)`, !away.length && spells > 100, [...new Set(away)].slice(0, 5).join('; '));
  ok(`${name}: people at the water leave first`, seaFirst);
  ok(`${name}: nobody walks through a wall or a post on the way in, out or back`, !walls.length, walls.join('; '));
  ok(`${name}: nobody jumps (${f2(jump)} m the longest half second)`, jump < 1.1, jumpWho);
  ok(`${name}: under the roof they stand apart (${f2(close)} m)`, close > 0.65, closeWho);
  ok(`${name}: they are all back at their ordinary day ${Math.round(backAt)} s after it has eased`, !outs.length && backAt > 40 && backAt < 600);

  { D.reset(); const a = S0 + 500, sg = storm(a, a + 400), i = PE.findIndex((P) => P.id === (name === 'Ravenhithe' ? 'brenna' : 'akesin')); for (let q = a - 60; q < a + 300; q += 5) D.sense(q, sg); const w = D.at(i, 16, a + 300, {}); ok(`${name}: the stall keeper waits where she can still be asked to trade (${w.place})`, !w.inside && w.place === 'stall' && Math.hypot(w.x - t.plan.stall.x, w.z - t.plan.stall.z) < 5); }

  // ---- 4. two players
  const E = t.days();
  const mk = () => t.days();
  const A = mk(), sig2 = (q) => Math.max(storm(S0 + 500, S0 + 800)(q), storm(S0 + 1010, S0 + 1200)(q), storm(S0 + 2900, S0 + 3000)(q));   // (the second comes while they are on their way back from the first)
  const seen = new Map(); for (let q = S0 - 300; q < S0 + 3600; q += 0.5) { A.sense(q, sig2); if (q % 7 === 0) seen.set(q, PE.map((P, i) => { const w = A.at(i, (q % DAY) / 50, q, {}); return [w.x, w.z, w.moving, w.inside, w.place]; })); }
  let diff = 0, n = 0; const B = mk(); for (const [q, L] of seen) { if (q < S0) continue; if (q % 5 === 0) B.reset(); B.sense(q, sig2); n++; if (JSON.stringify(PE.map((P, i) => { const w = B.at(i, (q % DAY) / 50, q, {}); return [w.x, w.z, w.moving, w.inside, w.place]; })) !== JSON.stringify(L)) diff++; }
  ok(`${name}: a player who has just come sees what one there from the start sees (${n} moments, three storms)`, diff === 0 && A !== B, `${diff} differ`);
  { let forced = null; const w = { get forced() { return forced; }, at: () => ({ sigma: 0.05 }) }, sv = FL.severity(w, 0, 0); E.reset(); let q = S0 + 330; const count = () => PE.filter((P, i) => { const s = E.at(i, (q % DAY) / 50, q, {}); return s.inside || t.roof(s); }).length, go = (s) => { for (const e = q + s; q < e; q += 1) E.sense(q, sv); };
    go(30); const c0 = count(); forced = 'storm'; go(200); const c1 = count(); forced = null; go(300); const c2 = count(); ok(`${name}: weather made by hand sends them in and out (${c0}, ${c1}, ${c2} under a roof)`, c1 === PE.length && c0 < 6 && c2 < 6); }

  // ---- 5. the weather's own storms
  Rg.setRegion(t.pkg);
  { const D5 = mk(), s = {}, sg = (q) => W.weatherSample(plan.centre.x, plan.centre.z, q, s).sigma; let inn = 0, tot = 0, ev = 0, lastE = null; for (let q = 0; q < 60 * DAY; q += 10) { D5.sense(q, sg); const e = D5.storms[D5.storms.length - 1]; if (e && e !== lastE) { ev++; lastE = e; } tot++; if (e && e.t1 === null) inn++; }
    ok(`${name}: a storm sends them in about once every ${f2(60 / ev)} days, ${Math.round(100 * inn / tot)}% of the time`, ev >= 10 && inn / tot < 0.2); }

  // ---- 6. noticing
  { const N = FL.createNotice({ seed: 7 }), folk = PE.map((P, i) => ({ P, i, x: (i % 4) * 1.2, z: Math.floor(i / 4) * 1.2, visible: true, inside: false, moving: i === 2, talkT: i === 3 ? 1e9 : 0, quay: i % 2 === 0, nt: FL.newNotice(i) }));
    const who = { px: 1, pz: 1, foot: true, boat: false, bx: 0, bz: 0, bv: 0, catchAt: -1e9 }; let most = 0; const got = new Map();
    let prev = folk.map(() => false); for (let k = 0; k < 60 * 60; k++) { N.step(1 / 60, k / 60, folk, who); const on = folk.map((q) => q.nt.on); most = Math.max(most, on.filter(Boolean).length); on.forEach((v, i) => { if (v && !prev[i]) got.set(i, [...(got.get(i) || []), k / 60]); }); prev = on; }
    const rests = [...got.values()].flatMap((L) => L.slice(1).map((v, i) => v - L[i]));
    ok(`${name}: standing among them for a minute, ${got.size} of ${PE.length} look up, ${most} at once at most, none on the move or in a talk`, most <= FL.NOTICE.most && got.size >= 4 && got.size < PE.length && !got.has(2) && !got.has(3) && rests.every((v) => v > 15));
    who.foot = false; who.boat = true; who.bx = 90; let boat = 0, was = folk.map(() => false); for (let k = 0; k < 180 * 60; k++) { const s = k / 60; who.bx = Math.max(8, 90 - s * 4); who.bv = who.bx > 8 ? 2 : 0; N.step(1 / 60, 100 + s, folk, who); folk.forEach((q, i) => { if (q.nt.on && !was[i] && q.nt.mode === 'boat') boat++; was[i] = q.nt.on; }); }
    ok(`${name}: a boat coming in is looked at once by those at the water (${boat}), not for as long as she lies there`, boat >= 1 && boat <= folk.filter((q) => q.quay).length); }

  // ---- 7. cost
  { const D7 = mk(), w = PE.map(() => ({})), run = (sg, q0) => { D7.reset(); let q = q0; for (let k = 0; k < 2000; k++) { q += 1 / 60; D7.sense(q, sg); PE.forEach((P, i) => D7.at(i, (q % DAY) / 50, q, w[i])); } const t0 = performance.now(); for (let k = 0; k < 6000; k++) { q += 1 / 60; D7.sense(q, sg); for (let i = 0; i < PE.length; i++) D7.at(i, (q % DAY) / 50, q, w[i]); } return (performance.now() - t0) / 6000; };
    const wp = PE.map(() => ({})); let t1 = 0; for (let z = 0; z < 2; z++) { const s = performance.now(); for (let k = 0; k < 6000; k++) for (let i = 0; i < PE.length; i++) M.whereAt(PE[i], 9 + k / 3000, plan, i, wp[i]); t1 = (performance.now() - s) / 6000; }
    const fairMs = run(() => 0.05, S0 + 450), stormMs = run(storm(S0 + 460, S0 + 700), S0 + 450);
    console.log(`      ${name}: ${PE.length} people a frame: whereAt ${t1.toFixed(4)} ms before, the lived day ${fairMs.toFixed(4)} ms, in a storm ${stormMs.toFixed(4)} ms`);
    ok(`${name}: the lived day costs under 0.05 ms a frame`, fairMs < 0.05 && stormMs < 0.05); }
  D.reset();

  // ---- 8. host and guest
  { const THREE = await import('three'), mk8 = (g, net) => { const ocean = { weather: { windDir: 0.8, windSpeed: 7 }, setWeather() {}, heightAt: () => 0 }, state = { g, hour: () => g.time / 50, addInteractable: () => () => {}, emit() {}, on: () => () => {} };
      const weather = W.createWeather({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), ocean, state, net }), sys = (name === 'Ravenhithe' ? T.installTown : V.installVillage)({ state, weather, player: { position: new THREE.Vector3(9999, 0, 0), mode: 'walk' } });
      return { g, weather, sys }; };
    let when = 0; const s = {}; for (let q = 6 * DAY; q < 200 * DAY; q += 10) if (W.weatherSample(plan.centre.x, plan.centre.z, q, s).sigma > FL.LIFE.on && (q % DAY) / 50 > 9 && (q % DAY) / 50 < 14) { when = q; break; }   // a storm of the weather's own by day
    const day = Math.floor(when / DAY) + 1, time = when % DAY - 120, host = mk8({ day, time }, null), guest = mk8({ day: 3, time: time + 1.5 }, { mode: 'guest' });
    let worst = 0, in0 = 0, most = 0, t = 0; for (let k = 0; k < 420 * 5; k++) { const dt = 0.2; t += dt; for (const c of [host, guest]) { c.g.time += dt; } host.weather.update(dt, t, plan.centre); guest.weather.apply(JSON.parse(JSON.stringify(host.weather.snapshot()))); guest.weather.update(dt, t, plan.centre); host.sys.update(dt); guest.sys.update(dt);
      const a = host.sys.people, b = guest.sys.people; if (k > 50) a.forEach((p, i) => { worst = Math.max(worst, Math.hypot(p.x - b[i].x, p.z - b[i].z)); if (p.sheltering !== b[i].sheltering) in0++; }); most = Math.max(most, a.filter((p) => p.sheltering).length); }
    ok(`${name}: a guest sees the host's people go in from the host's storm (${most} of ${PE.length} sheltering, at most ${f2(worst)} m apart with the guest's clock 1.5 s ahead)`, most >= PE.length - 1 && worst < 4 && in0 < PE.length * 6, `${in0} looks differ`); }
  if (name === 'Ravenhithe') { const Hl = plan.hall, walk = T.hallWalk(Hl, HN), at = (u, v) => { const c = Math.cos(Hl.ry), q = Math.sin(Hl.ry), x = Hl.x + c * u + q * v, z = Hl.z - q * u + c * v; let y = HN(x, z); for (const r of walk) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) y = Math.max(y, r.y); return y; };
    const up = []; for (let v = 7; v > -4; v -= 0.1) up.push(at(0, v)); const rise = Math.max(...up.slice(1).map((y, i) => y - up[i])), D8 = t.days(), sit = PE.map((P, i) => D8.at(i, 20.3, null, {})).filter((w) => w.seat).map((w) => { const c = Math.cos(Hl.ry), q = Math.sin(Hl.ry), dx = w.x - Hl.x, dz = w.z - Hl.z; return w.seat.top - at(c * dx - q * dz, q * dx + c * dz); });
    ok(`the hall has a floor (${f2(at(3, 0) - HN(Hl.x, Hl.z))} m over the ground), every step up to it at most 0.45 m (${f2(rise)}), its bench ${f2(sit[0])} m over it`, at(3, 0) - HN(Hl.x, Hl.z) > 0.2 && rise <= 0.45 && sit.every((v) => v > 0.4 && v < 0.6)); }
}
{ let fn = null; const W = FL.watchFor({ state: { on: (n, f) => { if (n === 'catch') fn = f; } } }); W.read(50); fn({ weight: 2 }); const small = W.who.catchAt; fn({ weight: 30 }); ok('a big catch is noticed by its weight, as state.js records it, a small one is not', small < 0 && W.who.catchAt === 50); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
