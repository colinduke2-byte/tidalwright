// Tidewright co-op home (Phase 6 later wave, agent coophome): the shared home life for two (or more) players.
// The Phase 6 modules each keep their own co-op parts (home.js, villagers.js, rescues.js, wildlife.js, pet.js, outposts.js,
// activities.js, travel.js); this file holds what they share: the rules (pure, node-tested), a reliable "host gives a guest
// something" channel, gifts that come back if the host leaves before taking them, the sleep vote, the travel rule, and the
// other players' pots, beach fires and the host's rail bird.
//
//   const coop = createCoopHome({ state, net, sharedW, player, boat });   (window.__tw.coophome; made before the Phase 6 modules)
//   coop.attach({ activities, makeView })   once activities.js exists (makeView: () => a second activities-view.js view)
//   coop.update(dt, t, focus)          once per frame (index.html, after activities.update)
//   coop.mode                          'solo' | 'host' | 'guest'
//   coop.hostW(key)                    a guest: the host's published block sharedW[key] (null when none / not a guest)
//   coop.publish(key, value)           the host: sharedW[key] = value (null deletes); a no-op elsewhere
//   coop.grant(peer, kind, a, b, lost) the host gives peer something: on that guest coop.onGrant(kind) handlers run once
//                                      (a: a number, b: a short string). For the host's own peer it runs at once here.
//                                      lost() (optional, Phase 9) runs on the host if the guest never got it (left, or the game ended):
//                                      the guest says what it has read (presence 'ga': [nonce, last seq]).
//   coop.sleepPrompt(base)             the bunk's E prompt (cabins.js): co-op says you turn in and wait for the others
//   coop.onGrant(kind, fn(a, b))       a guest: what a grant of this kind does
//   coop.send(kind, args, refund)      a guest: net.request; refund() runs if the session ends before the host took it
//   coop.peerName(peer) / guests()     names; the guests in the session (host only): [{ peer, name, p }]
//   coop.sleepGate(kind, run)          true when it took over a "sleep until morning" (co-op: wait for everyone); run() is the
//                                      module's own sleep, called again (with the gate open) once everyone is ready
//   coop.travelGate()                  null when fast travel or a skipper may go now, else the reason (plain sentence)
//   coop.isWaiting                     waiting for the others to sleep
//
// THE RULES (docs/PHASE6.md "co-op home"; also the report):
//  - The host's save is the truth for the shared home: Driftwood Key's buildings, its material store and its fund, the
//    villagers, the rescue in progress, the garden, the care pen, the aquarium, the pet, the outposts. A guest's own progress
//    (money, catch, pantry, register, photos, own Key) stays in the guest's own save, as before.
//  - Building: the host builds and pays from the Key fund first, then from the host's own purse. A guest may give coins to the
//    Key fund and materials from the guest's own store, and may start a build only when the fund and the Key's store cover all
//    of it: a guest never spends the host's own coins. Gifts are final once the host has them; if the host leaves first, they
//    come back.
//  - Food: whatever you cook, smoke, salt or dry is yours (your fish, your pantry). The home kitchen, smokehouse and racks are
//    free for everyone in the game. The garden is shared: in a co-op game a pick takes half of what is ripe (rounded up), so
//    the other player finds the rest; alone you take it all, as before.
//  - Money: each player is paid for their own work: the catch register pays whoever measured the fish, the naturalist pays the
//    photographer, a sale pays the seller. A rescued ship's skipper pays every player who joined the rescue the full reward.
//    The aquarium's takings are the host's (his building, his tank); a guest's fish in it become the host's. Whoever releases
//    an animal from the care pen gets the thanks.
//  - Pots belong to whoever set them: everyone sees every buoy. Anyone may haul a friend's ready pot (Phase 9): the owner's
//    game hauls it, the catch goes to the owner (bag, then hold) and the owner is told who hauled it. Beach fires are seen by everyone and
//    anyone may sit at any of them. The tired bird lands on the shared boat: the host's, seen by everyone.
//  - Sleep: the night passes only when everyone in the game has turned in (any bed, the bunk, an outpost hut or a beach fire).
//    The first to turn in waits; Esc or walking away gets them up again.
//  - Fast travel and the hired skipper: the host decides and pays, and only when everyone is aboard the boat.
import { COOP_PICK_SHARE } from './coophome-rules.js';
export * from './coophome-rules.js';
import { sleepAllReady, travelBlock, decodeGrants, bunkPrompt, nearestPeerPot, haulNotes } from './coophome-rules.js';

export const COOP_HOME = {
  grantKeep: 30,       // s a grant stays in the host's presence (a guest reads it many times; seq keeps it once)
  grantMax: 12,        // grants kept at once
  sleepWalk: 4,        // m: walking further from where you lay down gets you up
  potsEvery: 0.5,      // s between publishing your pots and fire, and reading the others'
  potIdBase: 100000,   // the second view's pot ids start here (never the owner's own ids)
  birdScare: 1.7,      // m: a guest walking this close to the host's bird startles it (activities TUNE.birdScare)
  tick: 0.2,           // s between the grant, ack and sleep checks (not every frame)
  lostGrace: 2,        // s a guest may be missing before a gift they never read goes back to the host (Phase 9)
};
void COOP_PICK_SHARE;

// The hub the modules import (they are made before this module's instance): grant handlers register here at any time, and
// coopHub.inst is the running instance (null before it is made, and in node tests).
const handlers = new Map();
let INST = null;
export const coopHub = {
  onGrant(kind, fn) { if (!handlers.has(kind)) handlers.set(kind, []); handlers.get(kind).push(fn); },
  get inst() { return INST; },
};

export function createCoopHome({ state, net = null, sharedW = null, player = null, boat = null, activities: acts = null, makeView: mkView = null } = {}) {
  let activities = acts, makeView = mkView;
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const say = (t) => { if (player && player.say) player.say(t, player._t); else if (state && state.emit) state.emit('message', t); };
  const hostW = (k) => { if (mode() !== 'guest') return null; const w = net.hostPresence()?.w; return w && typeof w === 'object' && w[k] != null ? w[k] : null; };
  const publish = (k, v) => { if (mode() !== 'host' || !sharedW) return; if (v == null) delete sharedW[k]; else sharedW[k] = v; };
  const peerName = (peer) => { if (!net) return 'Your friend'; for (const i of net.peers()) if (i.peer === peer) return i.name; return 'Your friend'; };
  const hostName = () => { if (!net) return 'the host'; for (const i of net.peers()) if (i.role === 'host') return i.name; return 'the host'; };
  const guests = () => (mode() === 'host' ? net.peers().filter((i) => i.role === 'guest') : []);

  // ───────── grants: the host gives one guest something, exactly once ─────────
  const out = [];                    // host: [peer, seq, kind, a, b, born]
  // read by this guest: the host numbers grants upwards and shows them in that order, so the last number stands for all before it (it never grows)
  const seen = { last: 0, has: (q) => q <= seen.last, add(q) { seen.last = Math.max(seen.last, q); } };
  let gseq = 0, hostRun = 0, lastNonce = null, clock = 0, outDirty = false, tickT = 0;
  function grant(peer, kind, a = 0, b = '', lost = null) {
    if (mode() !== 'host' || !peer || peer === net.selfPeer || peer === 'self') { runGrant(kind, a, b); return; }
    out.push([peer, ++gseq, String(kind).slice(0, 12), Number.isFinite(a) ? a : 0, String(b).slice(0, 64), clock, typeof lost === 'function' ? lost : null]);
    while (out.length > COOP_HOME.grantMax) dropGrant(out.shift());
    outDirty = true;
  }
  // a grant with lost(): it goes back to the host if the guest never read it (Phase 9: a garden pick is not lost if someone leaves)
  function dropGrant(e) { const f = e && e[6]; if (!f) return; e[6] = null; try { f(); } catch (err) { console.error(err); } }
  function ackGrants() {
    const live = new Map(); for (const i of net.peers()) live.set(i.peer, i.p && i.p.ga);
    const n = `${net.selfPeer}:${hostRun}`;
    for (let k = out.length - 1; k >= 0; k--) {
      const e = out[k]; if (!e[6]) continue;
      if (!live.has(e[0])) {   // the guest left before reading it (after a short grace: their 'read' may still be on its way)
        if (e[7] == null) e[7] = clock; else if (clock - e[7] > COOP_HOME.lostGrace) { dropGrant(e); out.splice(k, 1); outDirty = true; }
        continue;
      }
      e[7] = null;
      const ga = live.get(e[0]);
      if (Array.isArray(ga) && ga[0] === n && Number.isFinite(ga[1]) && ga[1] >= e[1]) e[6] = null;   // read: it is theirs now
    }
  }
  let gaSent = '';
  function runGrant(kind, a, b) { const fns = handlers.get(kind); if (fns) for (const fn of fns) { try { fn(a, b); } catch (e) { console.error(e); } } }
  const onGrant = coopHub.onGrant;
  onGrant('note', (a, b) => { if (b) say(b); });
  onGrant('coins', (a, b) => { const n = Math.max(0, Math.min(1e6, Math.round(a) || 0)); if (n && state.addMoney) state.addMoney(n); if (b) say(b); if (n && state.save) state.save(); });
  function pumpGrants() {
    if (mode() === 'host') {
      ackGrants();
      while (out.length && clock - out[0][5] > COOP_HOME.grantKeep) { dropGrant(out.shift()); outDirty = true; }
      if (!outDirty) return; outDirty = false;
      publish('cg', out.length ? { n: `${net.selfPeer}:${hostRun}`, g: out.map((e) => [e[0], e[1], e[2], e[3], e[4]]) } : null);
    } else if (mode() === 'guest') {
      const cg = hostW('cg'); if (!cg) return;
      if (cg.n !== lastNonce) { lastNonce = cg.n; seen.last = 0; }
      for (const e of decodeGrants(cg, net.selfPeer, seen)) runGrant(e.kind, e.a, e.b);
      const last = seen.last;
      const ga = `${cg.n}|${last}`; if (last && ga !== gaSent) { gaSent = ga; net.setPresence({ ga: [cg.n, last] }); }   // tell the host what has arrived
    }
  }

  // ───────── a guest's gifts and asks: back to the guest if the host never took them ─────────
  const pend = [];   // { id, refund }
  function send(kind, args, refund = null) {
    if (!net) return 0;
    const id = net.request(kind, args || {});
    if (mode() === 'guest' && refund) {
      if (id) pend.push({ id, refund });
      else { try { refund(); } catch (e) { console.error(e); } }   // net.js refused it (the host has not answered the last ones, and it said so): give it back now
    }
    return id;
  }
  function pumpAcks() {
    if (!pend.length || mode() !== 'guest') return;
    const ack = net.hostPresence()?.w?.ack;
    if (!Array.isArray(ack)) return;
    for (const a of ack) if (Array.isArray(a) && a[0] === net.selfPeer && Number.isFinite(a[1])) { while (pend.length && pend[0].id <= a[1]) pend.shift(); }
  }
  function refundAll() {
    if (!pend.length) return;
    const n = pend.length;
    while (pend.length) { const p = pend.shift(); try { p.refund(); } catch (e) { console.error(e); } }
    say(`The game ended before the host took ${n === 1 ? 'your gift' : 'your gifts'}, so ${n === 1 ? 'it is' : 'they are'} back with you.`);
    if (state.save) state.save();
  }

  // ───────── sleep: everyone turns in, then the night passes for all ─────────
  let waiting = null, bypass = false, goSent = 0, goSeen = null, readyWas = new Map(), card = null;
  function showCard(text) {
    if (typeof document === 'undefined') return;
    if (!card) {
      card = document.createElement('div'); card.className = 'twch-card'; card.setAttribute('role', 'status');
      card.style.cssText = 'position:fixed;left:50%;bottom:18%;transform:translateX(-50%);z-index:40;background:rgba(8,22,30,.9);color:#eaf7ff;'
        + 'font:14px/1.45 system-ui,sans-serif;padding:12px 18px;border-radius:10px;border:1px solid rgba(190,230,255,.25);max-width:min(520px,90vw);text-align:center;pointer-events:none';
    }
    card.textContent = text; if (!card.parentNode) document.body.appendChild(card);
  }
  const hideCard = () => { if (card && card.parentNode) card.remove(); };
  // The friends the night waits for: the host waits only for those in the host's region (Phase 14: one left behind in another
  // region, net.js info.away, no longer holds it back); a guest waits for the host as before (the host keeps the clock).
  const sleepers = () => net.peers().filter((i) => mode() !== 'host' || !i.away);
  function awakeNames() { const n = []; for (const i of sleepers()) if (!(i.p && i.p.zz === 1)) n.push(i.name); return n; }
  function sleepGate(kind, run) {
    if (bypass || mode() === 'solo' || !sleepers().length) return false;
    if (waiting) { waiting.run = run; return true; }
    waiting = { kind, run, x: player ? player.position.x : 0, z: player ? player.position.z : 0 };
    net.setPresence({ zz: 1 });
    const names = awakeNames();
    showCard(names.length ? `You turn in. The night passes when ${names.join(' and ')} ${names.length > 1 ? 'turn' : 'turns'} in too. Press Esc or walk away to get up.` : 'You turn in.');
    return true;
  }
  function getUp(why) {
    if (!waiting) return; waiting = null; hideCard(); if (net) net.setPresence({ zz: 0 });
    if (why) say(why);
  }
  function wake() {
    const w = waiting; waiting = null; hideCard(); if (net) net.setPresence({ zz: 0 });
    if (!w) return;
    bypass = true; try { w.run(); } catch (e) { console.error(e); } finally { bypass = false; }
  }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => { if (waiting && e.code === 'Escape' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); getUp('You get up again.'); } }, true);   // before the pause menu takes Esc
  function pumpSleep() {
    const m = mode();
    if (m === 'solo') { if (waiting) getUp(''); readyWas.clear(); goSeen = null; return; }
    // the others turning in: a line once each time
    for (const i of net.peers()) {
      const r = !!(i.p && i.p.zz === 1);
      if (r && !readyWas.get(i.peer)) say(`${i.name} has turned in for the night. Sleep too (a bed, the bunk, an outpost hut or a beach fire) and the night passes.`);
      readyWas.set(i.peer, r);
    }
    if (waiting && player && Math.hypot(player.position.x - waiting.x, player.position.z - waiting.z) > COOP_HOME.sleepWalk && player.mode !== 'helm' && player.mode !== 'crew') getUp('You get up again.');
    if (waiting) { const names = awakeNames(); if (names.length) showCard(`You turn in. The night passes when ${names.join(' and ')} ${names.length > 1 ? 'turn' : 'turns'} in too. Press Esc or walk away to get up.`); }
    if (m === 'host') {
      if (waiting && sleepAllReady(true, sleepers().map((i) => !!(i.p && i.p.zz === 1)))) { goSent++; publish('zg', goSent); wake(); }
    } else {
      const zg = hostW('zg'); const g = Number.isFinite(zg) ? zg : 0;
      if (goSeen === null) goSeen = g;
      if (g !== goSeen) { goSeen = g; if (waiting) wake(); }
    }
  }

  // ───────── fast travel and the skipper ─────────
  function travelGate() {
    const m = mode(); if (m === 'solo') return null;
    return travelBlock(m, hostName(), net.peers().map((i) => ({ name: i.name, role: i.role, aboard: !!(i.p && i.p.pl && (i.p.pl.m === 'crew' || i.p.pl.m === 'helm')) })));
  }

  // ───────── the others' pots and fires, and the host's bird on the rail ─────────
  let view = null, potT = 0;
  const potIds = new Map();   // `${peer}:${x},${z}` -> view id
  let potSeq = COOP_HOME.potIdBase, viewFire = null;
  const birdView = { on: false, side: 1, z: 0, ph: 'perch', t: 0 };
  function ensureView() {
    if (view || !makeView) return view;
    view = makeView();
    if (view && view.root) view.root.traverse((o) => { if (o.name === 'activity-nuts') o.visible = false; });
    return view;
  }
  function pumpActivities(dt, t, focus) {
    if (!activities) return;
    const m = mode();
    activities.noBird = m === 'guest';   // the bird lands on the host's boat (the host's), seen by everyone
    if ((potT -= dt) <= 0) {
      potT = COOP_HOME.potsEvery;
      if (m === 'solo') { peerPots.length = 0; if (view && potIds.size) { for (const id of potIds.values()) view.potRemoved(id); potIds.clear(); } if (view && viewFire) { view.setFire(null); viewFire = null; } if (activities.peerFires) activities.peerFires.length = 0; }
      else {
        const st = activities.status ? activities.status() : null, a = state.g.activities;
        net.setPresence({ ac: { p: st ? st.pots.slice(0, 8).map((p) => [Math.round(p.x * 10) / 10, Math.round(p.z * 10) / 10, p.ready ? 1 : 0, p.id | 0]) : [], f: a && a.fire ? [a.fire.x, a.fire.z] : null } });
        const want = new Map(), fires = []; peerPots.length = 0;
        for (const i of net.peers()) {
          const ac = i.p && i.p.ac; if (!ac || typeof ac !== 'object') continue;
          if (Array.isArray(ac.p)) for (const q of ac.p.slice(0, 8)) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) {
            want.set(`${i.peer}:${q[0]},${q[1]}`, q);
            if (Number.isInteger(q[3]) && q[3] >= 0) peerPots.push({ peer: i.peer, name: i.name, id: q[3], x: q[0], z: q[1], ready: q[2] === 1 });
          }
          if (Array.isArray(ac.f) && Number.isFinite(ac.f[0]) && Number.isFinite(ac.f[1])) fires.push({ x: ac.f[0], z: ac.f[1], home: false, who: i.name });
        }
        if (want.size || potIds.size || fires.length || viewFire) ensureView();
        if (view) {
          for (const [k, id] of potIds) if (!want.has(k)) { view.potRemoved(id); potIds.delete(k); }
          for (const [k, q] of want) if (!potIds.has(k)) { const id = ++potSeq; potIds.set(k, id); view.potAdded({ id, x: q[0], z: q[1] }); }
          const f = fires[0] || null;
          if (!f && viewFire) { view.setFire(null); viewFire = null; } else if (f && (!viewFire || viewFire.x !== f.x || viewFire.z !== f.z)) { viewFire = f; view.setFire(f); }
        }
        activities.peerFires = fires;
      }
      // the bird: the host publishes it, a guest draws it on the host's boat (its own never lands)
      if (m === 'host') { const b = activities.bird; publish('bird', b && b.on ? [b.side, Math.round(b.z * 100), b.ph === 'arrive' ? 0 : b.ph === 'leave' ? 2 : 1] : null); }
    }
    if (m === 'guest') {
      const hb = hostW('bird');
      if (Array.isArray(hb)) {
        const ph = hb[2] === 0 ? 'arrive' : hb[2] === 2 ? 'leave' : 'perch';
        if (!birdView.on || birdView.ph !== ph) { birdView.t = 0; }
        birdView.on = true; birdView.side = hb[0] < 0 ? -1 : 1; birdView.z = (+hb[1] || 0) / 100; birdView.ph = ph; birdView.t += dt;
        // walking up to it on deck startles it (the host's bird, so the host lets it go)
        if (ph === 'perch' && player && player.mode === 'crew' && !player.indoors && boat && view && view.perchLocal && !birdView.asked) {
          const h = boat.heading, c = Math.cos(h), s = Math.sin(h), dx = player.position.x - boat.position.x, dz = player.position.z - boat.position.z;
          const lx = dx * c - dz * s, lz = dx * s + dz * c, pp = view.perchLocal(birdView.side, birdView.z);
          if (Math.hypot(lx - pp.x, lz - pp.z) < COOP_HOME.birdScare) { birdView.asked = true; send('birdScare', {}); }
        }
      } else { birdView.on = false; birdView.asked = false; }
      if (birdView.on || (view && birdView.was)) { ensureView(); if (view) view.setBird(birdView); }
      birdView.was = birdView.on;
    } else if (birdView.was && view) { birdView.on = false; birdView.was = false; view.setBird(birdView); }
    if (view && focus) view.update(dt, t, focus, { ready: () => false });
  }
  // ───────── hauling a friend's pot (Phase 9): ask the owner's game, which hauls it and keeps the catch ─────────
  const peerPots = [];   // the others' pots: { peer, name, id, x, z, ready } (from their presence 'ac')
  const askedAt = new Map();
  function wirePots() {
    if (!activities || activities.peerPot) return;
    activities.peerPot = (x, z, r) => {   // activities.js asks on deck when none of your own pots is in reach
      const p = mode() === 'solo' ? null : nearestPeerPot(peerPots, x, z, r); if (!p) return null;
      return { ready: !!p.ready, prompt: p.ready ? `E haul ${p.name}'s pot for them` : `E look at ${p.name}'s pot`, use: () => haulFor(p) };
    };
  }
  function haulFor(p) {
    if (!p.ready) { say(`${p.name}'s pot needs more time on the bottom. Leave it for them.`); return; }
    const k = `${p.peer}:${p.id}`; if (clock - (askedAt.get(k) ?? -99) < 4) return; askedAt.set(k, clock);
    if (mode() === 'guest') send('potHaul', { o: p.peer, i: p.id });
    else if (mode() === 'host') grant(p.peer, 'potHaul', p.id, net.selfPeer || 'self');
  }
  /** My own pot, hauled because helperPeer asked: the catch is mine. Returns the line for the helper. */
  function haulMine(id, helperPeer) {
    const r = activities && activities.haulPot ? activities.haulPot(id | 0) : { ok: false };
    const t = haulNotes(net && net.myName ? net.myName : 'Your friend', peerName(helperPeer), r);
    if (t.owner) { say(t.owner); if (state.save) state.save(); }
    return t.helper;
  }
  onGrant('potHaul', (id, helperPeer) => { const t = haulMine(id, helperPeer); send('potDone', { to: helperPeer, t }); });
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode() !== 'host' || !req) return;
    const self = net.selfPeer || 'self';
    if (req.k === 'potHaul' && typeof req.o === 'string' && Number.isInteger(req.i)) {
      if (req.o === self) grant(peer, 'note', 0, haulMine(req.i, peer));                     // the host's own pot
      else if (net.peers().some((i) => i.peer === req.o && i.role === 'guest')) grant(req.o, 'potHaul', req.i, peer);   // another guest's: pass it on
      else grant(peer, 'note', 0, 'That pot\'s owner has left the game.');
      return;
    }
    if (req.k === 'potDone' && typeof req.to === 'string' && typeof req.t === 'string') {
      const t = req.t.slice(0, 64);
      if (req.to === self) say(t); else grant(req.to, 'note', 0, t);
      return;
    }
    if (req.k === 'birdScare' && activities && activities.birdLeaves) activities.birdLeaves(`The seabird startles and flies off: ${peerName(peer)} came too close.`);
  });

  if (net && net.on) net.on('mode', (m) => {
    outDirty = true; if (m === 'host') { for (const e of out) dropGrant(e); hostRun++; out.length = 0; }   // a new session: its grants are told apart from the last one's
    if (m === 'solo') { for (const e of out) dropGrant(e); out.length = 0; refundAll(); getUp(''); goSeen = null; readyWas.clear(); gaSent = ''; }
    else if (m === 'guest') { goSeen = null; }
  });

  const api = {
    attach(o = {}) { if (o.activities) activities = o.activities; if (o.makeView) makeView = o.makeView; wirePots(); },
    sleepPrompt: (base) => bunkPrompt(base, net && net.peers().length ? mode() : 'solo', !!waiting),   // no one else in the game yet: the bunk as alone
    get mode() { return mode(); }, hostW, publish, grant, onGrant, send, peerName, hostName, guests, sleepGate, travelGate,
    get isWaiting() { return !!waiting; }, getUp,
    update(dt, t, focus) {
      clock += dt;
      if (!net) return;
      if ((tickT -= dt) <= 0) { tickT = COOP_HOME.tick; pumpGrants(); pumpAcks(); pumpSleep(); }
      pumpActivities(dt, t, focus);
    },
    debug: { out, pend, get view() { return view; }, potIds, birdView, get seen() { return seen; }, peerPots, haulFor },
  };
  wirePots();
  INST = api;
  return api;
}
