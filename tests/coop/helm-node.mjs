// Host and guest always agree who has the helm: two real players, two crews and the test network (tests/crew/fakenet.js), in node:
//   node --import ./tests/zone/on-index.mjs tests/coop/helm-node.mjs
// The rule checked: once nothing is on its way, a guest's body sits at the seat the host's book gives, stands on deck with a deck
// place, or is off the boat with none. Cases: the climb from the water to the helm at its own pace and slower than the host's 6 s of
// silence, the helm taken meanwhile, cuts of the link either way, a lossy link, the host or the guest leaving half way up,
// joining and opening a game half way up, and a body put at the helm by another module.
const chans = [], link = { A: true, B: true };   // link.X: what X sends arrives
globalThis.BroadcastChannel = class {
  constructor(n) { this.n = n; chans.push(this); }
  postMessage(m) { if (!link[m.from]) return; const s = JSON.stringify(m); for (const c of chans) if (c !== this && c.n === this.n && c.onmessage) c.onmessage({ data: JSON.parse(s) }); }
  close() {}
};
const { playerRig } = await import('../move/node-rig.mjs'), { createCrew } = await import('../../crew.js'), { createFakeNet } = await import('../crew/fakenet.js');
let fails = 0; const ok = (n, c, i = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${i !== '' ? '  ' + JSON.stringify(i).slice(0, 320) : ''}`); if (!c) fails++; };
const RA = await playerRig(), RB = await playerRig(), H = 1 / 30, X = 200, Z = -300; let t = 1, chan = 0;
function side(R, peer) {
  const s = { peer, R, player: R.player, boat: R.boat, keys: new Set(), pressed: new Set(), said: [], net: null, crew: null };
  const say = R.player.say; R.player.say = (text, ...a) => { s.said.push(text); return say.call(R.player, text, ...a); };
  return s;
}
const A = side(RA, 'A'), B = side(RB, 'B');
/** a fresh game: A sails her (or stands where `a` says), B swims beside her at (lx, lz) off her middle */
function begin({ opts = {}, a = 'helm', lx = 3.2, lz = 1.5, solo = '' } = {}) {
  chan++; link.A = link.B = true;
  for (const s of [A, B]) {
    s.net = createFakeNet({ role: s === A ? 'host' : 'guest', peer: s.peer, channel: 'helm' + chan, seed: chan * 7 + (s === A ? 1 : 2), ...opts });
    s.off = s.peer === solo;   // still alone: the crew hears of no session until join()
    const n = s.net, told = [], wrap = Object.create(n, { mode: { get: () => (s.off ? 'solo' : n.mode) }, on: { value: (ev, f) => { if (ev === 'mode') told.push(f); n.on(ev, f); } } }); s.told = told;
    s.keys.clear(); s.pressed.clear(); s.said.length = 0; s.player.stopMoves(); s.boat.puppet = null; s.boat.speed = 0; s.boat.heading = 0; s.boat.position.set(X, 0, Z);
    s.boat.restoreRig?.({ anchor: 1 });
    s.crew = createCrew({ net: wrap, boat: s.boat, player: s.player, w: {} });
  }
  if (a === 'helm') A.player.setMode('helm'); else A.player.setMode('walk', { x: X + 60, z: Z + 60 });
  B.player.setMode('swim', { x: X + lx, z: Z + lz }); step(20);
}
const join = (s) => { s.off = false; for (const f of s.told) f(s.net.mode); };
let slow = 1;   // the guest's climb takes this many times as long
function step(n = 1, each = null) {
  for (let i = 0; i < n; i++) {
    t += H; SH.time.value = t;
    for (const s of [A, B]) {
      s.R.ocean.update(t, s.boat.position);
      s.crew.update(H, t, { keys: s.keys, pressed: s.pressed });
      const T = s.player.debug.st.transit; if (T && s === B && slow !== 1) T.t -= H * (1 - 1 / slow);
      s.player.update(H, t, { keys: s.keys, pressed: s.pressed, camYaw: 0, locked: false, faceAim: false });
      s.pressed.clear();
    }
    A.net.update(H); B.net.update(H);
    if (each && each(i)) return i;
  }
  return n;
}
const { SHARED: SH } = await import('../../shared.js');
const sec = (s) => Math.round(s / H), moving = (s) => !!s.player.debug.st.transit;
const onSeat = (id) => id === 'helm' || id === 'sails' || id === 'm1' || id === 'm2' || id === 'm3' || id === 'head';
/** does this player's body fit the host's book? */
function fits(s) {
  const b = A.crew.seatOf(s.peer), m = s.player.mode;
  return m === 'helm' ? onSeat(b) && s.crew.debug.my.seat === b : m === 'crew' ? !!b && !onSeat(b) && s.crew.debug.my.seat === b : b === null;
}
const facts = () => ({ A: [A.player.mode, A.crew.debug.my.seat], B: [B.player.mode, B.crew.debug.my.seat], book: Object.fromEntries(Object.entries(A.crew.seats).filter(([, v]) => v)), t: +t.toFixed(1), said: B.said.slice(-2) });
const agree = (n) => ok(n + ': both agree who is where', !moving(A) && !moving(B) && fits(A) && fits(B), facts());
/** the guest's hand on the tiller turns the host's boat (or: it does not) */
function steers(n, want = true) {
  step(3); let seen = 0; B.keys.add('KeyA'); step(sec(1), () => { seen = Math.max(seen, Math.abs(A.crew.boatInput.rudder)); }); B.keys.clear(); step(sec(0.5));
  ok(n + (want ? ': the guest steers her' : ': the guest does not steer her'), (seen > 0.5) === want, seen);
}
const press = (s) => { s.pressed.add('KeyE'); step(1); };
/** E beside her, until the climb is over; returns the seconds it took */
function climb(each = null) { press(B); step(sec(4), () => moving(B)); let n = 0; step(sec(60), (i) => { n = i; if (each) each(i * H); return !moving(B) && !B.crew.pending; }); return n * H; }

for (const tier of ['sloop', 'cutter', 'classic', 'catamaran', 'dinghy']) {
  RA.setTier(tier); RB.setTier(tier); slow = 1;
  begin({ a: 'shore', lx: tier === 'classic' || tier === 'catamaran' ? 5.5 : 3.2 });
  const s = climb(); step(sec(2)); agree(`${tier}, the climb at its own pace (${s.toFixed(1)} s)`);
  ok(`${tier}: she has the helm`, A.crew.seats.helm === 'B' && B.player.mode === 'helm', facts()); steers(tier);
}
RA.setTier('sloop'); RB.setTier('sloop');
// slower than the 6 s of silence after which the host frees a helm
for (const k of [4, 12]) {
  begin({ a: 'shore' }); slow = k; const s = climb(); slow = 1; step(sec(2));
  ok(`a climb of ${s.toFixed(1)} s is slower than the silence`, s > 7); agree('slow climb'); ok('slow climb: the helm is hers', A.crew.seats.helm === 'B', facts()); steers('slow climb');
}
// the helm taken: she comes up on deck, and the host keeps it
{ begin({ a: 'helm' }); climb(); step(sec(2)); agree('host at the helm'); ok('host at the helm: she stands on deck', B.player.mode === 'crew' && A.crew.seats.helm === 'A', facts()); steers('host at the helm', false); }
// the link cut while she climbs, one way or both, shorter and longer than the silence (never so long that the session ends: 5 s without the host, 8 without a guest)
for (const [who, from, len] of [['B', 0, 2], ['A', 0, 2], ['A', 0, 4.5], ['B', 0, 7.5], ['B', 3, 7.5], ['A', 3, 4.5], ['AB', 1, 4.5]]) {
  begin({ a: 'shore' }); slow = 6; const n = `link cut from ${who === 'AB' ? 'both' : who === 'A' ? 'the host' : 'the guest'} at ${from} s for ${len} s`; 
  press(B); for (let i = 0; i < sec(30); i++) { const s = i * H; for (const w of who) link[w] = !(s >= from && s < from + len); step(1); }
  slow = 1; link.A = link.B = true; step(sec(5)); agree(n);
  if (!A.crew.seats.helm && B.player.mode !== 'crew') press(B), step(sec(12)), agree(n + ', E again'); if (B.player.mode === 'helm') steers(n);
}
// the helm taken by the host while the link was down: he keeps it, she is put on deck
{ begin({ a: 'shore' }); slow = 8; press(B); step(sec(2)); link.B = false; step(sec(7)); ok('silent too long: the helm is free', !A.crew.seats.helm, facts());
  A.player.setMode('helm'); A.crew.debug.my.seat = A.crew.debug.my.want = A.crew.debug.claim('A', 'helm'); link.B = true; step(sec(30)); slow = 1; step(sec(5));
  agree('the host took the helm meanwhile'); ok('the host took the helm meanwhile: he has it, she is on deck', A.crew.seats.helm === 'A' && B.player.mode === 'crew', facts()); ok('and nothing told her she is at the helm', !B.said.includes('Back at the helm.'), B.said); }
// a lossy, late link: aboard, off the helm, back to it, over and over
for (const loss of [0.3, 0.6]) {
  begin({ a: 'shore', opts: { lag: 120, jit: 80, loss } }); let bad = 0, n = 0; const seen = [];
  for (let k = 0; k < 14; k++) { if (!B.crew.pending) press(B); step(sec(k % 3 === 0 ? 0.4 : 2.6)); if (k % 2) { step(sec(14)); n++; if (moving(B) || !fits(B)) { bad++; seen.push(facts()); } } }
  ok(`a link that loses ${loss * 100} % : they agree each time it settles (${n} times)`, !bad, seen);
}
// the host leaves while she climbs: the boat is hers again, and she ends at her own helm or on her own deck
for (const at of [0.03, 1, 7]) { begin({ a: 'shore' }); slow = 6; press(B); step(sec(at)); A.net.leave(); step(sec(40)); slow = 1; step(sec(2));
  const m = B.player.mode; ok(`the host leaves ${at} s after her E: she is alone, not stuck`, B.crew.mode === 'solo' && !moving(B) && !B.crew.pending && B.crew.debug.my.want === null && ['helm', 'crew', 'swim'].includes(m), facts());
  if (m !== 'helm') { press(B); step(sec(12)); } ok(`the host leaves ${at} s after her E: she can take her helm`, B.player.mode === 'helm', facts());
  B.keys.add('KeyA'); let r = 0; step(20, () => { r = Math.max(r, Math.abs(B.crew.boatInput.rudder)); }); B.keys.clear(); ok('and steer', r > 0.5, r); }
// she leaves while she climbs: the host's helm is free again
{ begin({ a: 'shore' }); slow = 6; press(B); step(sec(2)); const had = A.crew.seats.helm; B.net.leave(); step(sec(20)); slow = 1; ok('she leaves half way up: the helm is free', had === 'B' && !A.crew.seats.helm, facts()); }
// a session that starts half way up her own ladder, and a game opened to friends half way up
{ begin({ a: 'shore', solo: 'B' }); slow = 4; press(B); step(sec(2)); ok('climbing her own boat, alone', moving(B) && B.crew.mode === 'solo'); join(B); step(2); ok('she joins half way up', B.crew.mode === 'guest' && moving(B)); step(sec(20)); slow = 1; step(sec(4)); agree('she joins half way up'); if (B.player.mode === 'helm') steers('she joins half way up'); }
{ begin({ a: 'shore', solo: 'A' }); A.player.setMode('swim', { x: X - 3.2, z: Z + 1.5 }); step(10); press(A); step(5); ok('he climbs his own boat, alone', moving(A) && A.crew.mode === 'solo'); join(A); step(2); ok('he opens the game half way up', A.crew.mode === 'host' && moving(A)); step(sec(12)); agree('he opens the game half way up');
  A.keys.add('KeyA'); let r = 0; step(20, () => { r = Math.max(r, Math.abs(A.crew.boatInput.rudder)); }); A.keys.clear(); ok('and he steers', A.player.mode === 'helm' && r > 0.5, facts()); }
// another module puts a body at the helm (travel.js on arrival) while a friend has it, and while it is free
{ begin({ a: 'shore' }); climb(); step(sec(1)); A.player.setMode('helm'); step(sec(3)); agree('the host put at the helm while she has it'); ok('she keeps it', A.crew.seats.helm === 'B', facts());
  B.pressed.add('KeyE'); step(sec(3)); A.player.setMode('helm'); step(sec(3)); agree('the host put at a free helm'); ok('it is his', A.crew.seats.helm === 'A', facts()); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
