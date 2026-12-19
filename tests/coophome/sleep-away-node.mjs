// The co-op sleep vote and a friend in another region (Phase 14, audit C12). No browser:
//   node tests/coophome/sleep-away-node.mjs
// coophome.js with a fake host-and-guest net (as tests/coophome/leftovers-node.mjs). A peer whose region is not ours is
// `away` (net.js info.away). The host turning in waits only for the friends in the host's region: one left behind in another
// region (still awake) no longer holds the night back, and the card does not name them. A friend here still counts.
let fails = 0;
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? `  [${typeof info === 'string' ? info : JSON.stringify(info)}]` : ''}`); };
if (typeof globalThis.document === 'undefined') globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, remove() {}, appendChild() {} }), body: { appendChild() {} } };

function session(names) {
  const P = names.map((name, k) => ({ peer: k ? `g${k}` : 'h0', name, role: k ? 'guest' : 'host', pres: {}, reqFns: [], modeFns: [], queue: [], msgs: [], away: false }));
  const hostW = {};
  for (const me of P) {
    me.net = {
      get mode() { return me.role; }, selfPeer: me.peer, myName: me.name,
      setPresence(o) { Object.assign(me.pres, o); },
      peers: () => P.filter((o) => o !== me).map((o) => ({ peer: o.peer, name: o.name, role: o.role, p: o.pres, away: o.away !== me.away })),
      hostPresence: () => ({ w: hostW }),
      request(k, args) { P[0].queue.push([me.peer, { k, ...args }]); return 1; },
      onRequest(fn) { me.reqFns.push(fn); }, on(ev, fn) { if (ev === 'mode') me.modeFns.push(fn); },
    };
    me.state = { g: { activities: {} }, emit(ev, t) { if (ev === 'message') me.msgs.push(t); }, save() {}, addMoney() {} };
  }
  return { P, hostW };
}
async function boot(S) {
  for (const me of S.P) {
    const M = await import(`../../coophome.js?${me.peer}${Math.random()}`);
    me.coop = M.createCoopHome({ state: me.state, net: me.net, sharedW: me.role === 'host' ? S.hostW : null, player: null, boat: null });
    me.coop.attach({ activities: { status: () => ({ pots: [] }) } });
  }
}
function step(S, n = 6, dt = 0.25) {
  for (let k = 0; k < n; k++) for (const me of S.P) {
    me.coop.update(dt, 0, null);
    if (me.role === 'host') while (me.queue.length) { const [peer, req] = me.queue.shift(); for (const f of me.reqFns) f(peer, req); }
  }
}

// a friend left behind in the home sea while the host is in the north
{
  const S = session(['Ana', 'Ben']); await boot(S);
  const [H, G] = S.P;
  G.away = true;   // (Ben is in another region: each sees the other as away)
  let slept = 0;
  const took = H.coop.sleepGate('bunk', () => { slept++; });
  step(S);
  ok('the host turns in with the only friend in another region: no wait, the bed sleeps as alone (sleepGate does not take it)', took === false || slept === 1, { took, slept });
}
// the same friend here, awake: the host waits; once they turn in too, the night passes
{
  const S = session(['Ana', 'Ben']); await boot(S);
  const [H, G] = S.P;
  let slept = 0, gs = 0;
  const took = H.coop.sleepGate('bunk', () => { slept++; });
  step(S);
  ok('a friend in the same region, awake: the host waits', took && slept === 0, { took, slept });
  G.coop.sleepGate('bunk', () => { gs++; }); step(S);
  ok('when they turn in too, the night passes for both', slept === 1 && gs === 1, { slept, gs });
}
// three: one here, one away; the one here is enough
{
  const S = session(['Ana', 'Ben', 'Cy']); await boot(S);
  const [H, B, C] = S.P;
  C.away = true;
  let slept = 0;
  H.coop.sleepGate('bunk', () => { slept++; }); step(S);
  ok('three in the game, one away: the host waits for the one here', slept === 0);
  B.coop.sleepGate('bunk', () => {}); step(S);
  ok('and not for the one away', slept === 1, { slept });
}
console.log(fails ? `${fails} FAILED` : 'all passed');
process.exit(fails ? 1 : 0);
