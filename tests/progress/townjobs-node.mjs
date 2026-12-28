// The jobs of the towns and tides (townjobs.js), node only:   node --import ./tests/zone/on-index.mjs tests/progress/townjobs-node.mjs
// 200 days of offers for every town with three board seeds: one or two a day, never the same kind twice running, every kind comes, the host's and a
// guest's are the same, and each can be done whatever hour it is taken at: the tide it needs comes, the hour it is due leaves room. Every place, and
// everywhere a drifting thing can lie, has water for the barque and is reached from the town's roads over water she floats in. Then every kind played
// from its board to its pay in a small game, saved and loaded half way, put down and taken up again, by the sloop and by the barque.
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
import * as THREE from 'three';
{ let a = 7; Math.random = () => { a = (a * 48271) % 2147483647; return a / 2147483647; }; }
const store = new Map(); globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { W } = await import('../layout/world-node.mjs'), G = (x, z) => W.groundAt(x, z);
const J = await import('../../townjobs.js'), { TOWNS, TJ, dayJobs, doBy, until, isLow, isSlack, isDark, isAfloat, placesOf } = J;
const { createMissions } = await import('../../missions.js'), { createGameState } = await import('../../state.js'), { SEA } = await import('../../sealevel.js'), { TIERS } = await import('../../shipyard.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${i !== '' ? '  ' + i : ''}`); if (!c) fails++; };
const towns = Object.keys(TOWNS), DRAFT = Math.max(...TIERS.map((t) => t.draught)), LOW = 0.55;   // m: the deepest boat, and how far the sea falls under its mean

// ---- the offers
{
  let count = true, twice = 0, same = true, room = [], pays = [], perDay = 0, days = 0; const seen = {};
  for (const seed of [7, 4711, 903221]) for (const town of towns) { let last = '';
    for (let day = TJ.from; day < TJ.from + 200; day++) {
      const L = dayJobs(town, seed, day); if (L.length < 1 || L.length > 2) count = false; if (JSON.stringify(L) !== JSON.stringify(dayJobs(town, seed, day))) same = false; if (L[0].q === last) twice++; last = L[0].q;
      let sum = 0; for (const j of L) { (seen[town] ||= new Set()).add(j.q); sum += j.pay; pays.push(j.pay); } perDay = Math.max(perDay, sum); days++;
      for (const j of L) for (const hour of [0.2, 5, 9.5, 12, 15.9, 19.5, 23.7]) {
        const T = (day - 1) * 24 + hour, h = doBy(j.q, hour, T), end = h ?? 48 - hour, share = (f) => { let n = 0; for (let k = 0; k < end; k += 0.1) if (f(T + k)) n += 0.1; return n; };   // hours of it
        const g = j.q === 'aground' ? G(TOWNS[town].aground.at[j.v].x, TOWNS[town].aground.at[j.v].z) : 0;
        const have = j.q === 'packet' || j.q === 'adrift' ? end : j.q === 'lamp' ? share((t) => isDark(t % 24)) : j.q === 'sound' ? share(isLow) : j.q === 'anchor' ? share(isSlack) : j.q === 'aground' ? share((t) => isAfloat(t, g)) : end;
        const need = { packet: TJ.packetRoom, adrift: TJ.darkRoom, lamp: TJ.nightRoom, sound: 8, anchor: 8, aground: 5, floats: 24 }[j.q]; if (have < need - 0.2) room.push(`${town} ${j.q} day ${day} at ${hour}: ${have.toFixed(1)} h`);
        if (j.q === 'aground' && !(until(T, (t) => isAfloat(t, g)) < 13)) room.push('never floats'); if (j.q === 'packet') { const p = J.isAfloat && ((T + h - 3.1) / 12.42) % 1; if (Math.abs(p - 0.5) > 0.01) room.push('not at high water ' + p); }
      } } }
  ok('one or two jobs a town a day, the same for everyone', count && same); ok('never the same kind first two days running', twice === 0, twice); ok('every kind of every town comes', towns.every((t) => seen[t].size === TOWNS[t].kinds.length));
  ok('whatever hour it is taken at, the tide or the night it needs comes with room', room.length === 0, room.slice(0, 4).join('; '));
  ok('the pay is a small job\'s', Math.min(...pays) >= 105 && Math.max(...pays) <= 210, `${Math.min(...pays)} to ${Math.max(...pays)}; at most ${perDay} in one town in a day (20 minutes)`);
  ok('nothing in the first days', towns.every((t) => [1, 2, 3].every((d) => dayJobs(t, 7, d).length === 0)));
}

// ---- the places
{
  const C = 25, bad = [], roads = { home: [{ x: 1, z: -200 }], gull: [{ x: -1400, z: -2880 }], ravenhithe: [{ x: -1246, z: -8968 }], brightwater: [{ x: 9850, z: -430 }] };
  for (const town of towns) {
    const S = TOWNS[town], pts = [];
    for (const q of S.kinds) { const K = S[q]; if (!K.at) continue; K.at.forEach((_, v) => {
      if (q === 'aground') { const p = K.at[v], g = G(p.x, p.z); if (Math.abs(g) > 0.15) bad.push(`${town} aground ${v}: ${g.toFixed(2)}`); let d = 0; while (d < 80 && G(p.x + p.ux * d, p.z + p.uz * d) > -DRAFT - LOW - 1) d += 2; if (d > TJ.line - 15) bad.push(`${town} aground ${v}: deep water ${d} m off`); pts.push([q, { x: p.x + p.ux * (d + 6), z: p.z + p.uz * (d + 6) }]); return; }
      const j = { id: `tj-${town}40-0`, b: town, q, v, s0: 0 }; for (let s0 = 0; s0 < 12; s0 += 3) for (let a = 0; a < 8; a++) for (const T of [0, 3, 6, 9]) for (const id of ['', '9']) for (const p of placesOf({ ...j, id: j.id + id, s0 }, { T: s0 + T, dir: a / 8 * 6.283 })) pts.push([`${q} ${v}`, p]); }); if (K.to) pts.push([q + ' to', K.to]); }
    let least = 99; for (const [n, p] of pts) { const d = -G(p.x, p.z); least = Math.min(least, d); if (d < DRAFT + LOW + 0.8) bad.push(`${town} ${n}: ${d.toFixed(1)} m at ${p.x | 0}, ${p.z | 0}`); if (/^anchor/.test(n) && d > 16.5) bad.push(`${town} ${n}: too deep, ${d.toFixed(1)}`); }
    // the barque's way there from the roads: over water she floats in at the lowest tide
    const x0 = Math.min(...pts.map((q) => q[1].x), roads[town][0].x) - 500, z0 = Math.min(...pts.map((q) => q[1].z), roads[town][0].z) - 500, nx = Math.ceil((Math.max(...pts.map((q) => q[1].x), roads[town][0].x) + 500 - x0) / C), nz = Math.ceil((Math.max(...pts.map((q) => q[1].z), roads[town][0].z) + 500 - z0) / C), seen = new Uint8Array(nx * nz), cell = (p) => Math.round((p.z - z0) / C) * nx + Math.round((p.x - x0) / C), Q = [cell(roads[town][0])]; seen[Q[0]] = 1;
    while (Q.length) { const k = Q.pop(), i = k % nx, l = (k / nx) | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = l + b; if (u < 0 || v < 0 || u >= nx || v >= nz) continue; const m = v * nx + u; if (seen[m]) continue; seen[m] = 2; if (-G(x0 + u * C, z0 + v * C) > DRAFT + LOW + 0.3) { seen[m] = 1; Q.push(m); } } }
    let far = 0; for (const [n, p] of pts) { let hit = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (seen[cell(p) + a * nx + b] === 1) hit = true; if (!hit) bad.push(`${town} ${n}: not reached`); far = Math.max(far, Math.hypot(p.x - roads[town][0].x, p.z - roads[town][0].z)); }
    console.log(`      ${town}: least water ${least.toFixed(1)} m, furthest ${far.toFixed(0)} m from the roads, ${pts.length} places looked at`);
  }
  ok(`every place has water for the deepest boat (${DRAFT} m) at the lowest tide, and she can sail there from the town`, bad.length === 0, bad.slice(0, 6).join('; '));
}

// ---- a small game
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : k === Symbol.iterator ? function* () {} : el()), set: () => true, apply: () => el(), construct: () => el() });
globalThis.document = el(); globalThis.window ??= globalThis; window.addEventListener ??= () => {}; window.removeEventListener ??= () => {};
function rig({ tier = 0, seed = 7, net = null, g = null } = {}) {
  const state = createGameState(); state.newGame(); if (g) state.g = g; state.save = () => {}; const R = { state, said: [] };
  if (!g) state.g.town = { m: { v: 1, seed, act: [], rep: 0, done: 0, earned: 0, got: [], tags: {}, hist: [], bucket: false, taken: {} } };
  R.boat = { position: new THREE.Vector3(), heading: 0, speed: 0, hullBow: tier ? TIERS[tier].bow - 0.2 : undefined }; R.player = { position: new THREE.Vector3(), mode: 'helm', prompt: '', say: (t) => R.said.push(t) };
  R.missions = createMissions({ state, net, boat: R.boat, player: R.player, get: () => null }); R.world = { groundAt: G, mapPlaces: [] };
  R.T = J.createTownJobs({ scene: new THREE.Scene(), state, world: R.world, boat: R.boat, player: R.player, net, ocean: { heightAt: () => SEA.y }, missions: R.missions, get: () => ({ yard: { record: { tier } } }) }); R.t = 0;
  R.go = (secs, dt = 0.1) => { for (let i = 0; i < secs / dt; i++) { R.t += dt; state.g.time += dt; if (state.g.time >= 1200) { state.g.time -= 1200; state.g.day++; } SEA.y = SEA.of(tideH()); R.T.update(dt, R.t); R.player.prompt = ''; R.player.onNear && R.player.onNear(); } };
  R.put = (x, z, o = 0) => { const b = R.boat; b.speed = 0; b.heading = 0.9; const c = 3 + TIERS[tier].beam / 2 + o; b.position.set(x + Math.cos(0.9) * c, 0, z - Math.sin(0.9) * c); R.player.position.copy(b.position); };   // alongside, the place on her beam
  R.press = () => !!(R.player.onInteract && R.player.onInteract(R.t)); return R;
}
const { tideHeight, seaHours } = await import('../../tides.js'); let cur = null; const tideH = () => tideHeight(seaHours(cur.state));
/** The first day this town offers that kind. */
const dayOf = (town, q, seed = 7) => { for (let d = TJ.from; d < 400; d++) if (dayJobs(town, seed, d).some((j) => j.q === q)) return d; return 0; };
const wait = (R, f, max = 1300) => { let n = 0; while (!f() && n < max) { R.go(2, 0.5); n += 2; } return f(); };
function play(town, q, tier) {
  const net = null; let R = cur = rig({ tier, net }); const S = R.state; S.g.day = dayOf(town, q); S.g.time = 6 * 50; S.g.money = 0; const M = R.missions; R.go(0.2);
  const j0 = M.offers(town).find((j) => j.q === q); if (!j0) return 'not offered'; const r = M.accept(j0.id, town); if (!r.ok) return r.reason; if (!M.abandon(j0.id).ok || S.g.town.m.rep !== 0) return 'putting it down cost something'; const r2 = M.accept(j0.id, town); if (!r2.ok) return 'not taken again: ' + r2.reason;
  let j = r2.job; const pay = j.pay, id = j.id, T = () => seaHours(S); R.go(1.5, 0.1); if (q !== 'packet' && R.world.mapPlaces.length !== 1) return 'no mark on the chart';
  const reload = () => { const g = JSON.parse(JSON.stringify(R.state.g)); R.state.g = g; R.state.emit('load'); j = R.missions.active()[0]; R.go(0.2); return !!j; }, line = () => R.missions.progress(j).text;
  if (q === 'packet') { for (let i = 0; i < 20; i++) S.g.bag.push({ id: 900 + i, speciesId: 'mackerel', name: 'Mackerel', length: 0.4, weight: 0.8, caughtDay: S.g.day, caughtTime: S.g.time }); if (!reload()) return 'lost'; const d = R.missions.deliver(j.id, town === 'gull' ? 'ravenhithe' : 'gull'); if (d.ok) return 'taken at another town'; const e = R.missions.deliver(j.id, town); if (!e.ok) return e.reason; }
  else if (q === 'floats') { for (let i = 0; i < 5; i++) { const p = R.T.where(j)[i]; R.put(p.x, p.z); R.go(0.2); if (R.player.prompt !== 'E take in the float') return `no prompt at float ${i}`; if (i === 1) { R.boat.speed = 5; R.go(0.2); if (R.player.prompt) return 'taken in at full speed'; R.boat.speed = 0; R.go(0.2); } if (!R.press()) return 'E did nothing'; if (i === 2 && (!reload() || (j.got | 0) !== 7)) return 'lost by a reload'; } }
  else if (q === 'sound') { wait(R, () => !isLow(T())); const p = R.T.where(j)[0]; R.put(p.x, p.z); R.go(6); if (j.got) return 'sounded at high water'; if (!wait(R, () => isLow(T()))) return 'no low water'; for (let i = 0; i < 4; i++) { const p = R.T.where(j)[i]; R.put(p.x, p.z); R.go(5); if (i < 3 && !((j.got | 0) & (1 << i))) return `mark ${i} not sounded`; if (i === 1 && !reload()) return 'lost'; } }
  else if (q === 'lamp') { const p = R.T.where(j)[0]; R.put(p.x, p.z); R.go(0.3); if (R.player.prompt) return 'lit by day'; if (!wait(R, () => isDark(S.hour()))) return 'no night'; if (!reload()) return 'lost'; R.put(p.x, p.z); R.go(0.3); if (R.player.prompt !== 'E light the lamp' || !R.press()) return 'no lamp'; reload(); if (!R.T.burning(TOWNS[town].lamp.buoy)) return 'it does not burn after a reload'; wait(R, () => !isDark(S.hour())); if (R.T.burning(TOWNS[town].lamp.buoy)) return 'it burns by day'; }
  else if (q === 'anchor') { const p = R.T.where(j)[0]; const dive = () => { R.player.mode = 'dive'; R.player.position.set(p.x + 1, G(p.x, p.z) + 1.2, p.z); R.go(0.2); }; wait(R, () => !isSlack(T())); dive(); if (R.player.prompt !== 'E try the anchor' || !R.press() || j.step) return 'made fast in the stream'; if (!wait(R, () => isSlack(T()))) return 'no slack'; dive(); if (!R.press() || !j.step) return 'not made fast'; if (!reload() || !j.step) return 'lost'; R.player.mode = 'helm'; R.put(p.x, p.z); R.go(0.2); if (R.player.prompt !== 'E heave up the anchor' || !R.press()) return 'no heave'; R.go(3); R.put(p.x + 60, p.z); R.go(0.3); if (!R.missions.active().length) return 'heaved from afar'; R.put(p.x, p.z); R.go(0.2); R.press(); R.go(8); }
  else {   // aground, adrift
    const P0 = R.T.where(j)[0], S0 = TOWNS[town][q].at[j.v]; if (q === 'aground') { wait(R, () => !isAfloat(T(), j.g)); R.put(P0.x + S0.ux * 42, P0.z + S0.uz * 42); } else R.put(P0.x, P0.z); R.go(0.3); if (R.player.prompt !== (q === 'aground' ? 'E pass a line across' : 'E take her in tow') || !R.press()) return 'no line: ' + R.player.prompt;
    const to = TOWNS[town][q].to, sail = (x, z, v, secs) => { const b = R.boat; for (let n = 0; n < secs * 5 && R.missions.active().length; n++) { const dx = x - b.position.x, dz = z - b.position.z, d = Math.hypot(dx, dz); if (d < 2) return; b.heading = Math.atan2(dx, dz); b.speed = v; b.position.x += dx / d * v * 0.2; b.position.z += dz / d * v * 0.2; R.player.position.copy(b.position); R.go(0.2, 0.2); } };
    if (q === 'aground') { R.go(5); if (Math.hypot(j.px - P0.x, j.pz - P0.z) > 0.5) return 'moved while aground'; if (!wait(R, () => isAfloat(T(), j.g))) return 'never floats'; sail(P0.x + S0.ux * 75, P0.z + S0.uz * 75, 1.5, 60); if (!j.off) return 'not off'; }
    sail((R.boat.position.x + to.x) / 2, (R.boat.position.z + to.z) / 2, 4, 400); if (!R.missions.active().length) return ''; if (!reload()) return 'lost'; if (R.T.lines.size) return 'a line after a reload'; const p = R.T.where(j)[0]; R.put(p.x, p.z); R.go(0.3); if (!R.press()) return 'no second line: ' + line(); sail(to.x, to.z, 4, 400); if (R.missions.active().length) sail(to.x + 30, to.z + 30, 4, 60); if (R.missions.active().length) return 'not home: ' + line();
  }
  if (R.missions.active().length) return 'not finished: ' + line(); if (R.state.g.money !== pay) return `paid ${R.state.g.money}, not ${pay}`; if (R.missions.offers(town).some((o) => o.id === id)) return 'offered again after the pay'; R.go(1.5); if (R.world.mapPlaces.length) return 'the chart keeps its mark'; return '';
}
for (const tier of [0, TIERS.findIndex((t) => t.id === 'barque')]) for (const town of towns) for (const q of TOWNS[town].kinds) { let why; try { why = play(town, q, tier); } catch (e) { why = e.stack.split('\n').slice(0, 3).join(' '); } ok(`${TIERS[tier].id}: ${town} ${q} from the board to the pay`, why === '', why); }

{ // missed, or slept through: it goes without harm
  const R = cur = rig(); R.state.g.money = 0; R.state.g.day = dayOf('gull', 'adrift'); R.state.g.time = 300; const M = R.missions, j = M.offers('gull').find((o) => o.q === 'adrift'); M.accept(j.id, 'gull'); R.state.g.day += 2; R.go(1); ok('missed: gone, and nothing lost', !M.active().length && M.rep === 0 && R.state.g.money === 0);
}
{ // co-op: the guest's offers are the host's, and each sees the other's floats, boat and lamp
  const pub = {}, wire = (me, mode, other) => ({ mode, peers: () => (pub[other] ? [{ peer: other, p: pub[other] }] : []), hostPresence: () => ({ w: { town: { s: 7, d: H.state.g.day, c: 1 } } }), setPresence: (p) => { pub[me] = JSON.parse(JSON.stringify({ ...pub[me], ...p })); } });
  const d = dayOf('ravenhithe', 'aground'); let H = cur = rig({ net: wire('h', 'host', 'g') }); H.state.g.day = d; H.state.g.time = 300; const Q = rig({ net: wire('g', 'guest', 'h'), seed: 99 }); Q.state.g.day = 3; Q.state.g.time = 300;
  const ids = (R) => towns.map((t) => R.missions.offers(t).filter((j) => j.t === 'town').map((j) => j.id + j.title).join()).join('|'); ok('the guest has the host\'s jobs', ids(H) === ids(Q) && ids(H).length > 40);
  const j = H.missions.offers('ravenhithe').find((o) => o.q === 'aground'); H.missions.accept(j.id, 'ravenhithe'); const a = H.missions.active()[0], p = H.T.where(a)[0]; H.put(p.x + 38, p.z + 26); H.go(1); a.px = p.x + 20; a.pz = p.z + 10; a.ph = 1; a.off = 1; H.go(1); Q.player.mode = 'walk'; Q.player.position.set(p.x, 1, p.z); Q.go(1);
  const m = Q.T.root.children.find((c) => /^tj-ph.*bfaering/.test(c.name)); ok('a friend sees the boat where it is', !!m && m.visible && Math.hypot(m.position.x - a.px, m.position.z - a.pz) < 0.2, JSON.stringify(pub.h).length + ' bytes'); ok('and it is not on the friend\'s chart, nor in the friend\'s hands', !Q.world.mapPlaces.length && !Q.missions.active().length);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
