// Co-op home leftovers (Phase 9 gameplay leftovers). No browser:
//   node tests/coophome/leftovers-node.mjs
// coophome.js with a fake two- and three-player net (each player gets its own copy of the module, as in real games):
//  - a grant sent with lost() (the garden pick) goes back to the host if the guest never read it: the guest left, the game
//    ended, or it was never read in time; once the guest has read it, it is theirs.
//  - hauling a friend's pot: the owner's game hauls it and keeps the catch, both players are told; host, guest and
//    guest-to-guest; a pot that is not ready is left alone.
//  - the bunk's prompt in co-op.
// The live versions (two real browsers) are tests/coophome/coop.mjs, owed on a machine with a browser.
import { readFileSync } from 'node:fs';
import * as R from '../../coophome-rules.js';
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };

// ── a fake session ──
function session(names) {
  const P = names.map((name, k) => ({ peer: k ? `g${k}` : 'h0', name, role: k ? 'guest' : 'host', pres: {}, reqFns: [], modeFns: [], queue: [], msgs: [], left: false }));
  const hostW = {};
  for (const me of P) {
    me.net = {
      get mode() { return me.left ? 'solo' : me.role; }, selfPeer: me.peer, myName: me.name,
      setPresence(o) { Object.assign(me.pres, o); },
      peers: () => P.filter((o) => o !== me && !o.left && !me.left).map((o) => ({ peer: o.peer, name: o.name, role: o.role, p: o.pres })),
      hostPresence: () => ({ w: hostW }),
      request(k, args) { P[0].queue.push([me.peer, { k, ...args }]); return ++me.rq || (me.rq = 1); },
      onRequest(fn) { me.reqFns.push(fn); }, on(ev, fn) { if (ev === 'mode') me.modeFns.push(fn); },
    };
    me.state = { g: { activities: {} }, emit(ev, t) { if (ev === 'message') me.msgs.push(t); }, save() {}, addMoney() {} };
    me.pots = []; me.hauled = [];
    me.acts = {
      status: () => ({ pots: me.pots.map((p) => ({ ...p })) }),
      haulPot(id) { const i = me.pots.findIndex((p) => p.id === id); if (i < 0) return { ok: false, reason: 'no such pot' }; const p = me.pots[i]; if (!p.ready) return { ok: false, reason: 'not yet' }; me.pots.splice(i, 1); me.hauled.push(id); return { ok: true, got: p.got || [], left: 0 }; },
    };
  }
  return { P, hostW };
}
async function boot(S) {
  for (const me of S.P) {
    const M = await import(`../../coophome.js?${me.peer}${Math.random()}`);   // a fresh module: its own grant handlers, as each player's own game
    me.coop = M.createCoopHome({ state: me.state, net: me.net, sharedW: me.role === 'host' ? S.hostW : null, player: null, boat: null });
    me.coop.attach({ activities: me.acts });
  }
}
function step(S, n = 3, dt = 0.25) {
  for (let k = 0; k < n; k++) for (const me of S.P) {
    if (me.left) continue;
    me.coop.update(dt, 0, null);
    if (me.role === 'host') while (me.queue.length) { const [peer, req] = me.queue.shift(); for (const f of me.reqFns) f(peer, req); }
  }
}
const leave = (me) => { me.left = true; for (const f of me.modeFns) f('solo'); };

// ── 1. pure rules ──
ok('bunk alone: as before', R.bunkPrompt('E sleep until morning', 'solo', false) === 'E sleep until morning');
ok('bunk in co-op: you turn in and wait for the others', /turn in/.test(R.bunkPrompt('E sleep until morning', 'guest', false)) && /Esc/.test(R.bunkPrompt('x', 'host', true)));
ok('nearest friend\'s pot within reach', R.nearestPeerPot([{ x: 0, z: 0, id: 1 }, { x: 3, z: 0, id: 2 }], 2.6, 0, 5).id === 2 && R.nearestPeerPot([{ x: 9, z: 0 }], 0, 0, 5) === null);
const long = R.haulNotes('Bartholomew-the-Very-Long', 'Maximiliana-Long', { ok: true, got: [1, 2, 3], left: 2 });
ok('the helper\'s line fits a grant note (64 characters)', long.helper.length <= 64 && /3 go to/.test(long.helper), long.helper);
ok('the owner is told who hauled it and what is theirs', /hauled your pot: 3 animals are yours, and 2 stay in it/.test(long.owner), long.owner);
ok('a pot that was not ready: the helper is told, the owner nothing', /more time/.test(R.haulNotes('Bo', 'Ann', { ok: false }).helper) && R.haulNotes('Bo', 'Ann', { ok: false }).owner === '');
ok('an empty pot', /comes up empty/.test(R.haulNotes('Bo', 'Ann', { ok: true, got: [], left: 0 }).helper));

// ── 2. a grant that goes back if the guest never had it ──
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H, G] = S.P; let back = 0;
  H.coop.grant('g1', 'crop', 2, 'mango', () => back++); step(S, 1);   // published, but Bo's game has not read it yet
  G.left = true; for (const f of G.modeFns) f('solo');
  H.coop.update(0.25, 0, null);
  ok('a guest missing for a moment: nothing goes back yet (their read may be on its way)', back === 0, back);
  for (let t = 0; t < 3; t += 0.25) H.coop.update(0.25, 0, null);
  ok('the guest leaves before reading the pick: it goes back to the host, once', back === 1, back);
  H.coop.update(0.25, 0, null); ok('and only once', back === 1);
}
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H, G] = S.P; let back = 0, got = 0;
  G.coop.onGrant('crop', (n) => { got += n; });   // (the module hub of Bo's copy: integrate.js registers the same way)
  H.coop.grant('g1', 'crop', 3, 'mango', () => back++); step(S, 3);
  ok('the guest reads it and says so (presence ga)', Array.isArray(G.pres.ga) && G.pres.ga[1] >= 1 && got === 3, G.pres.ga);
  leave(H);
  ok('read before the game ends: it stays with the guest', back === 0);
}
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H] = S.P; let back = 0;
  H.coop.grant('g1', 'crop', 1, 'mango', () => back++); H.coop.update(0.25, 0, null);
  leave(H);
  ok('the host ends the game before the guest read it: it goes back', back === 1);
}
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H] = S.P; let back = 0;
  H.coop.grant('g1', 'crop', 1, 'mango', () => back++);
  for (let t = 0; t < 40; t += 0.5) H.coop.update(0.5, 0, null);   // Bo's game never reads it
  ok('never read in time: it goes back', back === 1);
}

// ── 3. hauling a friend's pot ──
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H, G] = S.P;
  G.pots.push({ id: 3, x: 10, z: 0, ready: true, got: ['crab', 'lobster'] });
  step(S, 4);
  const pp = H.acts.peerPot(10.5, 0, 5);
  ok('the host sees Bo\'s ready pot and may haul it', pp && pp.prompt === 'E haul Bo\'s pot for them', pp && pp.prompt);
  pp.use(); step(S, 6);
  ok('Bo\'s own game hauled it: the catch is Bo\'s', G.hauled.includes(3) && G.pots.length === 0);
  ok('Bo is told Ann hauled it', G.msgs.some((m) => /Ann hauled your pot: 2 animals are yours/.test(m)), G.msgs);
  ok('Ann is told it went to Bo', H.msgs.some((m) => /You haul Bo's pot: 2 go to Bo/.test(m)), H.msgs);
  pp.use(); step(S, 4);
  ok('asking again at once does nothing more', G.hauled.length === 1);
}
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H, G] = S.P;
  H.pots.push({ id: 7, x: -4, z: 2, ready: true, got: ['crab'] }, { id: 8, x: 30, z: 30, ready: false });
  step(S, 4);
  G.acts.peerPot(-4, 2.5, 5).use(); step(S, 6);
  ok('a guest hauls the host\'s pot: the host\'s game hauls it', H.hauled.includes(7) && H.msgs.some((m) => /Bo hauled your pot: 1 animal is yours/.test(m)), H.msgs);
  ok('the guest is told', G.msgs.some((m) => /You haul Ann's pot: 1 go to Ann/.test(m)), G.msgs);
  const np = G.acts.peerPot(30, 30, 5); ok('a pot that is not ready says look, not haul', /^E look at Ann's pot/.test(np.prompt));
  np.use(); step(S, 4);
  ok('and is left alone', !H.hauled.includes(8) && G.msgs.some((m) => /needs more time/.test(m)));
}
{
  const S = session(['Ann', 'Bo', 'Cy']); await boot(S); const [H, B, C] = S.P;
  C.pots.push({ id: 1, x: 50, z: 50, ready: true, got: ['spiny lobster'] });
  step(S, 4);
  B.acts.peerPot(50, 51, 5).use(); step(S, 10);
  ok('guest to guest: Cy\'s game hauls it, Cy keeps it', C.hauled.includes(1) && C.msgs.some((m) => /Bo hauled your pot/.test(m)), C.msgs);
  ok('Bo is told, through the host', B.msgs.some((m) => /You haul Cy's pot: 1 go to Cy/.test(m)), B.msgs);
  ok('the host\'s own pots are untouched', H.hauled.length === 0);
}
{
  const S = session(['Ann', 'Bo']); await boot(S); const [H, G] = S.P;
  G.pots.push({ id: 2, x: 0, z: 0, ready: true }); step(S, 4); leave(G); leave(H); step(S, 2);
  ok('alone again: no friend\'s pots', H.acts.peerPot(0, 0, 5) === null);
  ok('the bunk prompt alone is the bunk\'s own', H.coop.sleepPrompt('E sleep until morning') === 'E sleep until morning');
}
{
  const S = session(['Ann']); await boot(S);
  ok('a host with no one joined yet: the bunk as alone', S.P[0].coop.sleepPrompt('E sleep until morning') === 'E sleep until morning');
  const T = session(['Ann', 'Bo']); await boot(T);
  ok('with a guest in the game: you turn in and wait', /turn in/.test(T.P[0].coop.sleepPrompt('E sleep until morning')));
}

// ── 4. wiring in the game's own modules ──
const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
ok('home.js: a guest\'s garden pick is granted with a way back', /C\.grant\(peer, 'crop', got, c\.id, lost\(c\.id, got\)\)/.test(src('home.js')));
ok('activities.js: on deck, a friend\'s pot in reach prompts and hauls', (src('activities.js').match(/api\.peerPot && api\.peerPot\(boat\.position\.x, boat\.position\.z, potReach\(\) \+ 1\.5\)/g) || []).length === 2);
ok('cabins.js: the bunk asks coophome for its prompt', /sp\.id === 'bunk' && C && C\.sleepPrompt \? C\.sleepPrompt\(sp\.label\)/.test(src('cabins.js')));

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
