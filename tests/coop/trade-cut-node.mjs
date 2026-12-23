// Gifts and sales between two games, with the link cut, or a game killed, at every single message and every single save:
//   node --import ./tests/zone/on-index.mjs tests/coop/trade-cut-node.mjs
// After each cut both go on alone, load their saves, meet again (in either role) and settle. The fish and the coins are always there exactly once.
// Then: an older game in the room, full crates and old saves, salted and iced fish, the shared stall, and the deliveries' memory.
const { createCoopTrade, migrateTrade, lotOfItem, itemOfLot, cleanLot, lotFromStr, lotToStr, readUpTo, decodeDeliveries, TRADE_V, COOP_TRADE } = await import('../../cooptrade.js');
const { createGameState } = await import('../../state.js'), { freshnessAt, presMult, nowOf, preserveItem, packIce } = await import('../../cooking.js');
let fails = 0, checks = 0; const ok = (n, c, i = '') => { checks++; if (c) return; if (++fails < 25) console.log('FAIL ' + n + (i !== '' ? '  ' + JSON.stringify(i).slice(0, 500) : '')); };
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** One player: a save on their own disk, and a game that can be started from it again. */
function player(name, disk = new Map(), key = 'k-' + name) {
  const P = { name, disk, saves: 0, killAt: Infinity, dead: false };
  P.start = () => {
    const on = {}, reqs = []; P.dead = false;
    const state = P.state = createGameState(); state.saveKey = key;
    state.store = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => { if (P.dead) return; if (P.full) throw new Error('disk full'); disk.set(k, String(v)); if (++P.saves === P.killAt) { P.dead = true; P.room = null; } }, removeItem: (k) => disk.delete(k) };
    P.own = {}; P.said = [];
    const net = P.net = { mode: 'solo', selfPeer: null, setPresence(p) { for (const k in p) if (p[k] == null) delete P.own[k]; else P.own[k] = p[k]; P.dirty = true; },
      peers: () => (P.room ? [...P.room.get(P).values()] : []), hostPresence: () => net.peers().find((i) => i.role === 'host')?.p || null, on: (e, f) => { (on[e] ||= []).push(f); }, onRequest: (f) => { P.onReq = f; }, request: (k, a) => { reqs.push({ k, ...a }); return reqs.length; } };
    P.emit = (e, ...a) => { for (const f of on[e] || []) f(...a); }; P.reqs = reqs;
    const coop = { send: (k, a) => (net.mode === 'host' ? (P.onReq('self', { k, ...a }), 1) : net.request(k, a)), hostW: (k) => clone(net.hostPresence()?.w?.[k]) ?? null, publish: (k, v) => { P.own.w ||= {}; if (v == null) delete P.own.w[k]; else P.own.w[k] = v; }, peerName: (p) => net.peers().find((i) => i.peer === p)?.name || 'Your friend' };
    const menu = { saveTrouble: (why) => (why === 'tab' ? 'This game was saved in another tab.' : 'The game could not be saved.') };
    P.ct = createCoopTrade({ state, net, coop, menu, market: { price: () => 7, stall: { x: 0, z: 0 } }, player: { position: { x: COOP_TRADE.stallSide, z: 0 }, mode: 'walk', say: (t) => P.said.push(t) } });
    if (!state.load()) { state.newGame(); state.g.money = 100; state.save(); }
    return P;
  };
  return P.start();
}
let peerN = 0;
/** A room: what each shows reaches the other one message at a time (link.left: how many more get through). */
function meet(H, G, link = { left: Infinity }, ...more) {
  const all = [H, G, ...more], room = new Map(all.map((P) => [P, new Map()]));
  for (const P of all) { const role = P === H ? 'host' : 'guest'; P.peer = 'p' + (++peerN); P.role = role; P.room = room; P.sent = 0; P.net.selfPeer = P.peer; P.shownTo = {}; }
  for (const P of all) { P.net.mode = P.role; P.emit('mode', P.role); }
  const send = (A, B) => {
    const s = JSON.stringify(A.own), key = B.name; A.shownTo ||= {}; if (A.room !== room) return; if (A.dead || (s === A.shownTo[key] && (B !== H || !A.reqs.length))) return; if (link.left <= 0) return; link.left--; link.used = (link.used || 0) + 1; A.shownTo[key] = s;
    room.get(B).set(A.peer, { peer: A.peer, role: A.role, name: A.name, sent: ++A.sent, p: JSON.parse(s) });
    if (B === H) while (A.reqs.length) { const r = A.reqs.shift(); if (!B.dead) B.onReq(A.peer, r); }
  };
  return { step() { for (const A of all) { if (!A.dead) A.ct.update(0.3); for (const B of all) if (B !== A) send(A, B); } }, run(n) { for (let i = 0; i < n; i++) this.step(); } };
}
function part(...Ps) { for (const P of Ps) { P.room = null; if (P.dead) continue; P.net.mode = 'solo'; P.own = {}; P.emit('mode', 'solo'); } }
const worth = (P) => { const g = P.state.g, t = g.ctrade || {}; return { fish: [...g.bag, ...(t.inbox || [])].length, held: (t.esc || []).filter((x) => x.st !== 'c').length, over: (t.esc || []).filter((x) => x.st === 'c').length, rx: (t.rx || []).length, aside: (t.rx || []).reduce((a, r) => a + r.price, 0), money: g.money }; };
const fish = (P, extra = {}) => { P.state.giveItem({ speciesId: 'sardine', name: 'Sardine', length: 0.2, weight: 0.3, method: 'rod', caughtDay: 1, caughtTime: 0, ...extra }); P.state.save(); };

/** One trade from A to B (A hosts or not), broken at one point, healed later; every ending must be whole. */
function trial(kind, aHosts, brk, heal) {
  const A = player('Ana'), B = player('Ben'), link = { left: Infinity }; fish(A);
  const room = aHosts ? meet(A, B, link) : meet(B, A, link); room.run(4);
  const r = kind === 'gift' ? A.ct.give(B.peer, A.ct.lots()[0].src) : A.ct.offer(B.peer, A.ct.lots()[0].src, 30); if (!r.ok) return { bad: 'not begun: ' + r.reason };
  const s0 = [A.saves, B.saves], m0 = link.used; let paid = false;
  if (brk.msg != null) link.left = brk.msg; if (brk.save != null) { const P = brk.who === 'A' ? A : B; P.killAt = P.saves + brk.save + 1; if (P === A && brk.save < 0) P.killAt = Infinity; }
  for (let i = 0; i < 14; i++) {
    if (kind !== 'gift' && !paid && !B.dead) { const o = B.ct.book().offers.find((x) => x.to === B.peer); if (o) { paid = true; if (kind === 'sale') B.ct.accept(`${o.from}:${o.id}`); else if (kind === 'decline') B.ct.decline(`${o.from}:${o.id}`); } }
    if (kind === 'withdraw' && i === (brk.at ?? 2) && !A.dead) { const o = A.ct.book().offers[0]; if (o) A.ct.cancel(o.id); }
    if (kind === 'withdraw' && i === 2 && !B.dead) { const o = B.ct.book().offers.find((x) => x.to === B.peer); if (o) B.ct.accept(`${o.from}:${o.id}`); }
    room.step();
  }
  const steps = { msgs: link.used - m0, a: A.saves - s0[0], b: B.saves - s0[1] };
  part(A, B); for (const P of [A, B]) { P.killAt = Infinity; if (P.dead || heal.load) P.start(); }
  const check = (when, done) => {
    const a = worth(A), b = worth(B), mine = a.fish + a.held + b.fish, why = { when, kind, aHosts, brk, heal, a, b };
    if (mine > 1) return { bad: 'two of it', ...why }; if (a.money + b.money + (a.over ? 0 : b.aside) !== 200) return { bad: 'coins lost or from nothing', ...why };   // (put aside: still the buyer's until it is handed over)
    if (mine + a.over < 1) return { bad: 'lost', ...why };
    if (!done) return null;
    if (mine !== 1) return { bad: 'not settled', ...why }; 
    if (a.held + a.over + a.rx + b.rx + b.held + b.over) return { bad: 'records left behind', ...why };
    const sold = b.fish === 1 && kind !== 'gift'; if (a.money !== (sold ? 130 : 100)) return { bad: 'paid and not had, or the other way', ...why };
    return null;
  };
  let e = check('apart', brk.msg == null && brk.save == null); if (e) return e;
  for (let again = 0; again < 2 && !e; again++) { const R = (heal.swap ? !aHosts : aHosts) ? meet(A, B) : meet(B, A); R.run(14); e = check('together again', again === 1); part(A, B); if (heal.load) for (const P of [A, B]) P.start(); e ||= check('after that'); }
  e ||= check('at the end', true); return e || { steps, b: worth(B) };
}
for (const kind of ['gift', 'sale', 'decline', 'withdraw']) for (const aHosts of [true, false]) {
  const base = trial(kind, aHosts, {}, {}); ok(`${kind}, ${aHosts ? 'the host gives' : 'a guest gives'}: goes through`, !base.bad && (kind === 'gift' || kind === 'sale' ? base.b.fish === 1 : true), base); if (base.bad) continue;
  let n = 0;
  for (const heal of [{}, { load: true }, { swap: true }, { load: true, swap: true }]) {
    for (let m = 0; m <= base.steps.msgs + 1; m++) for (const at of kind === 'withdraw' ? [1, 2, 3, 4] : [0]) { const e = trial(kind, aHosts, { msg: m, at }, heal); n++; ok(`${kind}: cut after message ${m}`, !e.bad, e); }
    for (const [who, k] of [['A', base.steps.a], ['B', base.steps.b]]) for (let s = 0; s < k; s++) { const e = trial(kind, aHosts, { save: s, who }, heal); n++; ok(`${kind}: ${who}'s game killed at save ${s + 1}`, !e.bad, e); }
  }
  console.log(`${kind}, ${aHosts ? 'the host gives' : 'a guest gives'}: ${base.steps.msgs} messages, ${base.steps.a} + ${base.steps.b} saves, ${n} ways to break it`);
}
{ // random: many things both ways, the link up and down, loads, a hundred times
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let run = 0; run < 100; run++) {
    const A = player('Ana'), B = player('Ben'), N = 6; for (let i = 0; i < N; i++) fish(i % 2 ? A : B, { weight: 1 + i });
    for (let m = 0; m < 6; m++) {
      const link = { left: 5 + rnd() * 40 | 0 }, R = rnd() < 0.5 ? meet(A, B, link) : meet(B, A, link);
      for (let i = 0; i < 30; i++) { R.step(); for (const [P, Q] of [[A, B], [B, A]]) { const x = rnd(), L = P.ct.lots(), o = P.ct.book().offers.find((q) => q.to === P.peer);
        if (x < 0.15 && L.length) P.ct.give(Q.peer, L[0].src); else if (x < 0.3 && L.length) P.ct.offer(Q.peer, L[0].src, 1 + (rnd() * 40 | 0)); else if (x < 0.5 && o) P.ct.accept(`${o.from}:${o.id}`); else if (x < 0.55 && o) P.ct.decline(`${o.from}:${o.id}`); else if (x < 0.6) { const w = P.ct.book().offers.find((q) => q.from === P.peer); if (w) P.ct.cancel(w.id); } else if (x < 0.8) P.ct.takeAll(); } }
      part(A, B); if (rnd() < 0.5) A.start(); if (rnd() < 0.5) B.start();
    }
    const R = meet(A, B); R.run(40); part(A, B); const a = worth(A), b = worth(B), w = [A, B].flatMap((P) => [...P.state.g.bag.map((f) => f.weight), ...P.state.g.ctrade.inbox.map((e) => e.lot[2])]).sort();
    ok('any order: everything once', w.join() === '1,2,3,4,5,6' && a.money + b.money === 200 && !a.rx && !b.rx && !a.over && !b.over, { run, w, a, b });
  } }
{ // a room of three: two guests give to each other past the host
  const H = player('Hal'), A = player('Ana'), B = player('Ben'); fish(A); const R = meet(H, A, undefined, B); R.run(3); A.ct.give(B.peer, A.ct.lots()[0].src); R.run(8);
  ok('it reaches the one it was for', B.state.g.ctrade.inbox[0]?.from === 'Ana' && !H.state.g.ctrade.inbox.length && !A.state.g.ctrade.esc.length && !B.state.g.ctrade.rx.length); }
{ // two games from one copied save
  const A = player('Ana'), B = player('Ben'); fish(A); A.state.g.ctrade.u = B.state.g.ctrade.u = 'samesame00'; const R = meet(A, B); R.run(4); ok('they still trade', A.ct.give(B.peer, A.ct.lots()[0].src).ok); R.run(8); ok('and it arrives', worth(B).fish === 1 && !worth(A).over); }
for (const who of ['A', 'B']) for (const at of [0, 1, 2, 3, 4]) { // a save that cannot be written: nothing moves on until it can, and a game killed meanwhile makes no second fish
  for (const kill of [true, false]) { const A = player('Ana'), B = player('Ben'), P = who === 'A' ? A : B; fish(A); const R = meet(A, B); R.run(3); if (at === 0) P.full = true; A.ct.give(B.peer, A.ct.lots()[0].src); for (let i = 1; i < 30; i++) { if (i === at) P.full = true; R.step(); }
    P.full = false; if (kill) { P.dead = true; part(A, B); P.start(); } else R.run(30); part(A, B); const R2 = meet(A, B); R2.run(20); part(A, B); const a = worth(A), b = worth(B); ok('a full disk', a.fish + b.fish === 1 && !a.over && !b.rx, { who, at, kill, a, b }); } }
{ // two games on one save, as two tabs of one browser are: only one of them can save (state.js 'tab'), and the other one is told so before anything leaves it
  const disk = new Map(), A = player('Ana', disk, 'k'), B = player('Ben', disk, 'k'); for (const P of [A, B]) { P.state.newGame(); P.state.g.money = 100; } fish(B); fish(B); fish(A); const R = meet(A, B); R.run(3);
  ok('one of the two cannot save', A.state.save() === false);
  for (const how of ['give', 'offer']) { const r = A.ct[how](B.peer, A.ct.lots()[0].src, 5); R.run(20); ok(how + ': refused with the reason, and still in the bag', !r.ok && /another tab/.test(r.reason) && A.state.g.bag.length === 1 && !A.state.g.ctrade.esc.length, { r, a: worth(A) }); }
  B.ct.offer(A.peer, B.ct.lots()[0].src, 5); R.run(5); const o = A.ct.book().offers[0], r = o ? A.ct.accept(`${o.from}:${o.id}`) : null; ok('buying: refused, no coins gone', r && !r.ok && /another tab/.test(r.reason) && A.state.g.money === 100 && !worth(A).rx, { o, r, a: worth(A) });
  B.ct.give(A.peer, B.ct.lots()[0]?.src); R.run(10); ok('a gift to a game that cannot save goes back (the offer still stands)', worth(B).held === 1 && worth(A).fish === 1 && worth(B).fish === 1, { a: worth(A), b: worth(B) });
  A.state.save({ now: true, over: true }); ok('saved over by hand: it buys', A.ct.accept(`${o.from}:${o.id}`).ok); }
{ // an older game: it is never given to, and what it sends goes back to it
  const A = player('Ana'), B = player('Ben'); fish(A); const R = meet(A, B); R.run(2); const old = { peer: B.peer, role: 'guest', name: 'Ben', sent: 99, p: { v: 1 } }; A.room.get(A).set(B.peer, old);
  const r = A.ct.give(B.peer, A.ct.lots()[0].src); ok('nothing leaves the bag for an older game', !r.ok && A.state.g.bag.length === 1 && !A.state.g.ctrade.esc.length, r);
  const lot = lotToStr(['f', 'sardine', 0.3, 0.2, 0, 'rod', 0, 'Sardine']); A.onReq(B.peer, { id: 1, k: 'ctGive', to: A.peer, cid: 4, lot }); A.onReq(B.peer, { id: 2, k: 'ctOffer', to: A.peer, cid: 5, lot, price: 3 }); A.onReq(B.peer, { id: 3, k: 'ctBuy', from: A.peer, cid: 9, price: 12 }); A.ct.update(0.3);
  const d = A.own.w.ct.d.map((e) => [e[1] === B.peer, e[2], e[3], e[4]]); ok('its gift, offer and coins go straight back', JSON.stringify(d) === JSON.stringify([[true, 'back', 0, 4], [true, 'back', 0, 5], [true, 'coins', 12, 0]]) && !A.state.g.ctrade.inbox.length, d);
  const G = player('Gil'), H = player('Hal'), R2 = meet(H, G); R2.run(3); const inf = G.room.get(G).get(H.peer); inf.p = { v: 1, w: { ct: { n: H.peer + ':1', p: [H.peer, G.peer], m: ['Hal', ''], o: [[1, 0, 1, ['f', 'sardine', 0.3, 0.2, 0, 'rod', 0, 'Sardine'], 5]], s: [], l: [], d: [['1.1', G.peer, 'item', 0, 0, 'Hal', ['f', 'sardine', 0.3, 0.2, 0, 'rod', 0, 'Sardine']]] } } }; G.ct.update(0.3);
  ok('an older host\'s gift is not taken nor confirmed, so it goes back to it', !G.state.g.ctrade.inbox.length && !(G.own.cta || []).length); ok('nor its offers shown', !G.ct.book().offers.length); }
{ // saves
  const lot = ['f', 'sardine', 0.3, 0.2, 0, 'rod', 0, 'Sardine'], t = migrateTrade({ inbox: Array.from({ length: 200 }, () => ({ lot, from: 'Ana', day: 1 })), esc: [{ id: 1, w: 'g', to: 'peer-1', lot, price: 0 }], n: 1 }); ok('a crate of 200 stays 200', t.inbox.length === 200);
  const P = player('Pip'); P.state.g.ctrade = { inbox: t.inbox, esc: [{ id: 1, w: 'g', to: 'peer-1', lot, price: 0 }, { id: 2, w: 's', to: '', lot, price: 4 }, { id: 3, w: 'o', to: 'p', lot, price: 9 }], n: 3 }; P.state.save(); P.start(); P.state.save(); P.start(); ok('an old save\'s crate and held things all load', P.state.g.ctrade.inbox.length === 203 && !P.state.g.ctrade.esc.length, P.state.g.ctrade.inbox.length);
  const tiny = lotOfItem({ speciesId: 'sardine', name: 'Sardine', length: 0.03, weight: 0.004, caughtDay: 1, caughtTime: 0 }, 1, 0); ok('a fish of 4 g is a lot', !!cleanLot(tiny) && !!lotFromStr(lotToStr(tiny))); }
{ // salt, smoke and ice travel
  const A = player('Ana'), B = player('Ben'); A.state.g.day = 9; A.state.g.time = 300; B.state.g.day = 3; B.state.g.time = 900; const base = { speciesId: 'sardine', name: 'Sardine', length: 0.2, weight: 0.3, method: 'rod', caughtDay: 8, caughtTime: 900 };
  for (const [how, f] of [['salt', (i) => preserveItem(i, 'salt', nowOf(A.state.g), 'cliffs')], ['smoke', (i) => { preserveItem(i, 'smoke', nowOf(A.state.g), 'home'); i.presK = 1.12; }], ['ice', (i) => packIce([i], nowOf(A.state.g))], ['fresh', () => {}]]) {
    const it = { ...base }; f(it); A.state.g.bag = [{ id: 1, ...it }]; const R = meet(A, B); R.run(2); A.ct.give(B.peer, { from: 'bag', id: 1 }); R.run(8); part(A, B); B.ct.takeAll(); const got = B.state.g.bag.pop(), na = nowOf(A.state.g), nb = nowOf(B.state.g);
    ok(how + ' comes along', got && got.pres === it.pres && got.presWhere === it.presWhere && Math.abs(presMult(got, 'atoll') - presMult(it, 'atoll')) < 0.02, got);
    for (const d of [0, 1, 4]) ok(`${how}: as fresh ${d} days on`, Math.abs(freshnessAt(got, nb + d) - freshnessAt(it, na + d)) < 0.02, [freshnessAt(got, nb + d), freshnessAt(it, na + d)]); } }
{ // the shared stall: coins only for a lot that is still there
  for (const cut of [0, 1, 2, 3, 4, 5, 6, Infinity]) { const H = player('Hal'), G = player('Gil'), link = { left: Infinity }; fish(G); const R = meet(H, G, link); R.run(3); ok('put up', G.ct.putOnStall(G.ct.lots()[0].src, 20).ok); link.left = cut; for (let i = 0; i < 160; i++) R.step(); part(H, G); if (cut % 2) G.start(); const g = worth(G);
    ok(`stall, cut after ${cut}: the lot or its coins`, g.fish + g.held === 1 ? g.money === 100 : g.fish + g.held === 0 && g.money === 120, g); if (cut === Infinity) ok('and it sells', g.money === 120, g); } }
{ // what has been delivered is one number, and nothing old comes in twice
  const s = readUpTo(), w = (a, z) => ({ d: Array.from({ length: z - a + 1 }, (_, i) => ['1.' + (a + i).toString(36), 'me', 'paid', 1, 1, '', null]) });
  ok('in order', decodeDeliveries(w(1, 40), 'me', s).length === 40); ok('again: nothing', decodeDeliveries(w(1, 40), 'me', s).length === 0); ok('only the new', decodeDeliveries(w(30, 45), 'me', s).length === 5); ok('long gone ones neither', decodeDeliveries(w(1, 3), 'me', s).length === 0 && !('size' in s)); ok('version', TRADE_V === 2); void itemOfLot; }
console.log(fails ? `${fails} of ${checks} FAILED` : `ALL PASS (${checks} checks)`); process.exit(fails ? 1 : 0);
