// Tidewright co-op: the shared boat and its crew jobs. Contract: docs/PHASE2.md.
//
// const crew = createCrew({ net, boat, player, ocean, world, state, w?, palette?, loneHelmAutoTrim? });
// crew.update(dt, t, { keys, pressed })   once per frame, INSTEAD of the `boat.crewed = ...; boat.update(...)` block and
//                                         BEFORE player.update. It runs the boat: sailed here (solo, host) or drawn from the
//                                         host's snapshots (guest).
// crew.mySeat        'helm' | 'sails' | 'deck1'..'deck3' | 'deck' | null: where this player is aboard (publish it as pl.seat)
// crew.seatOf(peer)  the seat the host has that peer in, or null;  crew.seats = { helm, sails, deck1, deck2, deck3 } -> peer | null
// crew.prompt        what E does aboard right now (the same text is put in player.prompt)
// crew.boatInput     { rudder, trim }: what this page steers and trims with this frame
// crew.yawDelta      how far the boat turned this frame, rad (to turn an on-foot camera with her in mode 'crew')
// crew.placeOf(peer, outVec3) -> bool   world position of a remote player this module draws (for a name tag)
//
// Seats. 'helm' steers (and trims while nobody holds 'sails'; the sheet then also trims itself, so one sailor is enough).
// 'sails' trims the sheet with W/S. 'deck1'..'deck3' are places to stand; someone on deck walks freely (player.mode 'crew').
// player.mode 'helm' means seated at a station (helm or sails, crew.mySeat says which), so the boat camera, the dive view and
// the sail hint work for both. E at a seat leaves it, E beside a free seat takes it, E away from the seats goes over the side.
//
// Authority. The host sails the boat and is the judge of seats: guests ask with net.request('seat', { seat }) and
// net.request('leaveSeat'); first claim wins; a seat frees when its holder leaves the game or stops sending input.
// Presence written here:   in: { seat, rudder, trim, seq }           guest at the helm or the sails -> host
//                          cr: { s: seat, x, z, f }                  everyone aboard: seat and place on deck in BOAT space
//                          w.boat (host): { t, x, z, xr, zr, h, hq, spd, sheet, hoist, boom, heel, yr, rud,
//                                           crew: { helm, sails, deck1, deck2, deck3 } }  (peer ids are values, never keys)
//   t = host boat clock, ms modulo 600000. net.js rounds numbers to 2 decimals, so the precise parts ride as integers:
//   xr/zr = the rest of x/z in 0.1 mm, hq = heading in 0.0001 rad, yr = yaw rate in 0.0001 rad/s.
// Guests draw the boat 120 ms in the past, between two snapshots, and run ahead of the newest one for at most 250 ms.
//
// Drawing rule shared with remote-players.js: a remote player whose presence has a seat (`cr.s`, the same value as
// `pl.seat`) is drawn HERE, as a child of the boat, and remote-players.js hides its avatar for them.
//
// Solo (no net, or net.mode 'solo'): update() does exactly what index.html did in Demo 1 and nothing else.
import * as THREE from 'three';
import { buildCharacter, poseSeated, PALETTES } from './character.js';
import { makeToonMaterial, PALETTE } from './shared.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const r2 = (v) => Math.round(v * 100) / 100;

export const SEATS = ['helm', 'sails', 'deck1', 'deck2', 'deck3'];
const DECKS = ['deck1', 'deck2', 'deck3'];
const HELM = { x: 0, z: -2.15 }, SAILS = { x: 0, z: -1.05 }, STAND = { x: 0, z: -1.6 };   // boat space: +x port, +z bow
const BESIDE = { x: 0.45, z: -1.95 };    // where E at the helm stands you up: in the cockpit beside the tiller (still within reach of it)
const SPOTS = { deck1: { x: 0, z: 2.5, f: 0 }, deck2: { x: 0.8, z: 0.9, f: Math.PI / 2 }, deck3: { x: -0.8, z: 0.9, f: -Math.PI / 2 } };
const SEAT_REACH = 0.75;                 // how close to a seat E takes it, m
const DECK_WALK = 1.7, DECK_ACC = 14;    // walking on deck: m/s, m/s^2
const INTERP_DELAY = 0.12, EXTRAP_MAX = 0.25, T_WRAP = 600000, NBUF = 32, NOFF = 40;
const INPUT_STALE = 1.5, SEAT_STALE = 6, REQ_TIMEOUT = 2.5;

// The deck of the hull in ocean.js (stations, deck height, half width of the deck).
const DZ = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7], DY = [0.67, 0.64, 0.61, 0.63, 0.70, 0.80, 0.88, 0.95];
const DW = [0.752, 0.921, 1.072, 1.128, 0.959, 0.602, 0.282, 0.019];
let DECK = null;   // a bigger hull's deck from shipyard.js ({ Z, Y, W, zmin, zmax, boxes }); null = the sloop above
export function setDeck(d) { DECK = d || null; }
function deckOf(z, arr) {
  const Z = DECK ? DECK.Z : DZ;
  if (DECK) arr = arr === DY ? DECK.Y : DECK.W;
  if (z <= Z[0]) return arr[0];
  for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return lerp(arr[i - 1], arr[i], (z - Z[i - 1]) / (Z[i] - Z[i - 1]));
  return arr[arr.length - 1];
}
export const deckY = (z) => deckOf(z, DY);
const CABIN = { x: 0.725, z0: -0.5, z1: 1.75 };   // cabin and mast, with a foot of margin
// Keep a point on the walkable deck: inside the rail, outside the cabin.
function constrain(p) {
  p.z = clamp(p.z, DECK ? DECK.zmin : -2.6, DECK ? DECK.zmax : 3.0);
  for (let i = 0, n = DECK ? DECK.boxes.length : 1; i < n; i++) {
    const B = DECK ? DECK.boxes[i] : CABIN;
    if (!(Math.abs(p.x) < B.x && p.z > B.z0 && p.z < B.z1)) continue;
    const dx = B.x - Math.abs(p.x), da = p.z - B.z0, df = B.z1 - p.z;
    if (dx <= da && dx <= df) p.x = (p.x >= 0 ? 1 : -1) * B.x; else if (da <= df) p.z = B.z0; else p.z = B.z1;
  }
  const w = Math.max(0.05, deckOf(p.z, DW) - 0.1);
  p.x = clamp(p.x, -w, w);
  return p;
}

function poseStanding(rig) {
  rig.pelvis.position.y = 0.86; rig.pelvis.rotation.set(0.03, 0, 0);
  rig.neck.rotation.x = 0;
  rig.LL.hip.rotation.set(0, 0, 0.02); rig.RL.hip.rotation.set(0, 0, -0.02);
  rig.LL.knee.rotation.x = 0.08; rig.RL.knee.rotation.x = 0.08;
  rig.LL.foot.rotation.x = 0; rig.RL.foot.rotation.x = 0;
  rig.L.sh.rotation.set(0, 0, 0.12); rig.L.el.rotation.x = -0.25;
  rig.R.sh.rotation.set(0, 0, -0.12); rig.R.el.rotation.x = -0.25;
  rig.mask.visible = false; rig.LL.fin.visible = rig.RL.fin.visible = false; rig.hat.visible = true;
  return rig;
}
// At the sails: seated like the helm, both hands forward on the sheet.
function poseTrimmer(rig, pull = 0) {
  poseSeated(rig);
  rig.pelvis.rotation.set(-0.08 - 0.12 * pull, 0, 0);
  rig.L.sh.rotation.set(-0.95 + 0.35 * pull, 0, 0.1); rig.L.el.rotation.x = -0.75 - 0.5 * pull;
  rig.R.sh.rotation.set(-0.95 + 0.35 * pull, 0, -0.1); rig.R.el.rotation.x = -0.75 - 0.5 * pull;
  return rig;
}

export function createCrew({ net = null, boat, player, ocean = null, world = null, state = null, w = null, palette = null, loneHelmAutoTrim = true } = {}) {
  void ocean; void world; void state;
  const me = () => (net && net.selfPeer) || 'self';
  // In a session only once net.js has announced it ('mode' event): while a join is still waiting for the host, net.mode
  // already reads 'guest', and the player must keep their own boat until they are let in.
  let announced = net ? net.mode : 'solo';
  if (net && net.on) net.on('mode', (m) => { announced = m; });
  const netMode = () => (net && (net.mode === 'host' || net.mode === 'guest') && announced === net.mode ? net.mode : 'solo');
  const say = (text) => { if (player.say) player.say(text); };
  const transitTo = () => player.debug?.st?.transit?.toMode ?? null;

  let mode = 'solo', clock = 0, baseAuto = boat.autoTrim, inSeq = 0;
  const seats = { helm: null, sails: null, deck1: null, deck2: null, deck3: null };   // host: the truth; guest: the host's last word
  const my = { seat: null, want: null, lx: STAND.x, lz: STAND.z, vx: 0, vz: 0, hPrev: NaN, pend: null, boarding: false, retryAt: 0 };
  const boatInput = { rudder: 0, trim: 0 }, applied = { rudder: 0, trim: 0 };
  const W = w || {};
  const snap = { t: 0, x: 0, z: 0, xr: 0, zr: 0, h: 0, hq: 0, spd: 0, sheet: 0, hoist: 1, boom: 0, heel: 0, yr: 0, rud: 0, rf: 0, an: 0, kk: 0, crew: seats };
  const inMsg = { seat: 'helm', rudder: 0, trim: 0, seq: 0 }, crMsg = { s: null, x: 0, z: 0, f: 0 };
  const pW = { w: W }, pIn = { in: inMsg }, pCr = { cr: crMsg }, pNoIn = { in: null }, pNoCr = { cr: null };   // reused patches: nothing allocated per frame
  let sentIn = false, sentCr = false;
  const ins = new Map();   // host: peer -> { seq, at } for input staleness
  const _v = new THREE.Vector3(), _p = { x: 0, z: 0 };

  // ───────── seats: the host's book ─────────
  function anyAboard() { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]]) return true; return false; }
  function seatOf(peer) { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]] === peer) return SEATS[i]; return null; }
  function release(peer) { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]] === peer) seats[SEATS[i]] = null; }
  // First claim wins. 'deck' = any free place to stand (or the one already held). Returns the seat given, or null.
  function claim(peer, seat) {
    if (seat === 'deck') {
      const cur = seatOf(peer);
      if (cur && cur.startsWith('deck')) return cur;
      seat = DECKS.find((s) => !seats[s]) ?? null;
    }
    if (!seat || !SEATS.includes(seat)) return null;
    if (seats[seat] && seats[seat] !== peer) return null;
    release(peer); seats[seat] = peer; ins.delete(peer);   // a new holder starts with a fresh input clock
    return seat;
  }
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode !== 'host' || !req || peer === me()) return;
    if (req.k === 'seat' && typeof req.seat === 'string') claim(peer, req.seat);
    else if (req.k === 'leaveSeat') release(peer);
    else if (req.k === 'ship' && seatOf(peer)) shipDo(req.a);   // anchor or reef, asked by a guest who is aboard
  });
  if (net && net.on) net.on('peerLeave', (info) => { if (mode === 'host' && info) release(info.peer); dropRig(info && info.peer); });

  const peerInfo = (peer) => { const list = net.peers(); for (let i = 0; i < list.length; i++) if (list[i].peer === peer) return list[i]; return null; };
  const nameOf = (peer) => { const i = peerInfo(peer); return (i && i.name) || 'Someone'; };
  const matches = (hv, want) => (want == null ? hv == null : want === 'deck' ? !!hv && hv.startsWith('deck') : hv === want);

  // ───────── my own place aboard ─────────
  function place(lx, lz, out) {   // boat space -> world, riding her heave, pitch and roll
    return out.set(lx, deckY(lz), lz).applyEuler(boat.group.rotation).add(boat.group.position);
  }
  function sit(seat) {
    const S = seat === 'sails' ? SAILS : HELM;
    player.seat.x = S.x; player.seat.z = S.z;
    player.setMode('helm');
    syncVisuals(0);
  }
  function standUp(lx = STAND.x, lz = STAND.z) {
    my.lx = lx; my.lz = lz; my.vx = my.vz = 0; my.hPrev = NaN;
    player.seat.x = HELM.x; player.seat.z = HELM.z;
    place(lx, lz, _v);
    player.setMode('crew', { x: _v.x, y: _v.y, z: _v.z, facing: boat.heading });
    syncVisuals(0);
  }
  // The host answered (or, on the host, we answered ourselves): hv is the seat the host has us in.
  function settle(want, hv, timedOut) {
    if (matches(hv, want)) {
      my.seat = hv;
      if (my.boarding) {
        my.boarding = false;
        if (player.mode !== 'walk' && player.mode !== 'swim') return;
        if (hv === 'helm') { player.seat.x = HELM.x; player.seat.z = HELM.z; player.board('helm', HELM.x, HELM.z); }
        else if (hv) { const s = constrain({ x: SPOTS[hv].x, z: SPOTS[hv].z }); my.lx = s.x; my.lz = s.z; my.vx = my.vz = 0; my.hPrev = NaN; player.board('crew', s.x, s.z, deckY(s.z)); }
      } else if ((hv === 'helm' || hv === 'sails') && player.mode === 'crew') sit(hv);
      return;
    }
    // refused, or no answer
    const holder = want && want !== 'deck' ? seats[want] : null;
    if (timedOut) say('No answer from the host. Try again.');
    else if (want === 'helm') say(`${holder ? nameOf(holder) : 'Someone else'} has the helm.`);
    else if (want === 'sails') say(`${holder ? nameOf(holder) : 'Someone else'} is trimming the sails.`);
    else if (want === 'deck') say('The boat is full.');
    if (my.boarding && want === 'helm' && !timedOut) { ask('deck'); return; }   // the helm went to someone else meanwhile: come aboard on deck
    my.boarding = false;
    my.want = hv ? (hv.startsWith('deck') ? 'deck' : hv) : (player.mode === 'crew' || player.mode === 'helm' ? 'deck' : null);
    my.seat = hv ?? (my.want ? 'deck' : null);
    my.retryAt = clock + 1;
  }
  // Ask for a seat ('helm' | 'sails' | 'deck') or to leave the boat (null).
  function ask(want) {
    my.want = want;
    if (mode === 'host') {
      const got = want ? claim(me(), want) : (release(me()), null);
      settle(want, got, false);
    } else if (mode === 'guest') {
      const id = want ? net.request('seat', { seat: want }) : net.request('leaveSeat', {});
      my.pend = { id, at: clock, want };
    }
  }
  function nearSeat() {
    const dh = Math.hypot(my.lx - HELM.x, my.lz - HELM.z), ds = Math.hypot(my.lx - SAILS.x, my.lz - SAILS.z);
    return Math.min(dh, ds) > SEAT_REACH ? null : dh <= ds ? 'helm' : 'sails';
  }

  // E. Returns true when it was ours.
  // Solo (agent HC): E at the helm lets go of the tiller and stands you up on deck; she sails on as you left her (the sheet
  // trims itself, the tiller amidships). On deck E beside the tiller takes the helm again; anywhere else player.js steps
  // ashore (close to land, slow) or goes over the side, as from the helm before. The sails seat is a co-op station.
  function soloInteract() {
    const m = player.mode;
    if (m === 'helm') { const b = constrain({ x: BESIDE.x, z: BESIDE.z }); standUp(b.x, b.z); return true; }
    if (m === 'crew' && nearSeat() === 'helm') { sit('helm'); return true; }
    return false;
  }
  player.onInteract = () => {
    if (mode === 'solo') return soloInteract();
    const m = player.mode;
    if (my.pend) return true;                                    // still waiting for the host's answer
    if (m === 'helm') { const b = constrain({ x: BESIDE.x, z: BESIDE.z }); standUp(b.x, b.z); my.seat = 'deck'; ask('deck'); return true; }
    if (m === 'crew') {
      const s = nearSeat();
      if (!s) return false;                                      // away from the seats: player.js steps ashore or jumps overboard
      const holder = seats[s];
      if (holder && holder !== me()) { say(s === 'helm' ? `${nameOf(holder)} has the helm.` : `${nameOf(holder)} is trimming the sails.`); return true; }
      ask(s);
      return true;
    }
    if (player.near.boat && (m === 'walk' || m === 'swim')) { my.boarding = true; ask(seats.helm ? 'deck' : 'helm'); return true; }
    return false;
  };
  player.onNear = () => {
    if (mode === 'solo') {
      if (player.mode === 'helm') player.prompt = 'E leave the helm';
      else if (player.mode === 'crew' && nearSeat() === 'helm') player.prompt = 'E take the helm';
      crew.prompt = player.prompt; return;
    }
    const m = player.mode;
    if (my.pend) player.prompt = '';
    else if (m === 'helm') player.prompt = my.seat === 'sails' ? 'E leave the sails' : 'E leave the helm';
    else if (m === 'crew') {
      const s = nearSeat();
      if (s) {
        const holder = seats[s], taken = holder && holder !== me();
        player.prompt = s === 'helm' ? (taken ? `${nameOf(holder)} has the helm` : 'E take the helm') : (taken ? `${nameOf(holder)} is trimming the sails` : 'E trim the sails');
      }
    }
    crew.prompt = player.prompt;
  };
  // Mode 'crew': walk on the deck in boat space, so we ride the boat and never slide. Returns how far she turned.
  player.crewMove = (dt, t, input, want, position, velocity) => {
    const h = boat.heading, c = Math.cos(h), s = Math.sin(h);
    const has = want.lengthSq() > 0.01 && !input.locked;
    const tx = has ? (want.x * c - want.z * s) * DECK_WALK : 0, tz = has ? (want.x * s + want.z * c) * DECK_WALK : 0;
    const dvx = tx - my.vx, dvz = tz - my.vz, dv = Math.hypot(dvx, dvz), acc = DECK_ACC * dt;
    if (dv <= acc) { my.vx = tx; my.vz = tz; } else { my.vx += dvx / dv * acc; my.vz += dvz / dv * acc; }
    if (my.vx !== 0 || my.vz !== 0) {
      const ox = my.lx, oz = my.lz;
      _p.x = ox + my.vx * dt; _p.z = oz + my.vz * dt; constrain(_p);
      my.lx = _p.x; my.lz = _p.z;
      if (dt > 0) { my.vx = (my.lx - ox) / dt; my.vz = (my.lz - oz) / dt; }   // the rail and the cabin stop us
    }
    place(my.lx, my.lz, position);
    velocity.set(my.vx * c + my.vz * s, 0, -my.vx * s + my.vz * c);
    const dH = Number.isNaN(my.hPrev) ? 0 : wrapPi(h - my.hPrev);
    my.hPrev = h;
    return dH;
  };

  // ───────── seat avatars (children of the boat, so they can not slide) ─────────
  const cap = player.captain, capParent = cap ? cap.parent : boat.group;
  const builtin = cap ? cap.children[0] : null;      // ocean.js's own helm sailor: this player at the helm
  const rigs = new Map();                            // peer -> { rig, pal, seat, x, z, f, ph, sp, pull }
  let sailsSeat = null, deckGroup = null, bench = null;
  function ensureExtras() {
    if (sailsSeat) return;
    sailsSeat = new THREE.Group(); sailsSeat.position.set(0, cap ? cap.position.y : 0.78, SAILS.z); capParent.add(sailsSeat);
    deckGroup = new THREE.Group(); capParent.add(deckGroup);
    bench = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 0.3), makeToonMaterial({ color: PALETTE.wood, key: 'boat' }));   // a thwart for the trimmer
    bench.position.set(0, 0.72, SAILS.z - 0.32); bench.castShadow = bench.receiveShadow = true; capParent.add(bench);
  }
  const palOf = (p) => (typeof p === 'string' && Object.prototype.hasOwnProperty.call(PALETTES, p) ? p : 'islander');
  function rigFor(peer, pal) {
    let e = rigs.get(peer);
    if (e && e.pal === pal) return e;
    if (e) dropRig(peer);
    const rig = buildCharacter({ palette: pal });
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    e = { rig, pal, seat: null, x: 0, z: 0, f: 0, ph: 0, sp: 0, pull: 0, seen: 0 };
    rigs.set(peer, e);
    return e;
  }
  function dropRig(peer) {
    const e = rigs.get(peer); if (!e) return;
    if (e.rig.root.parent) e.rig.root.parent.remove(e.rig.root);
    e.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    rigs.delete(peer);
  }
  let syncN = 0;
  function showAt(e, seat, c, dt) {
    const root = e.rig.root, fresh = e.seat !== seat;
    if (seat === 'helm' || seat === 'sails') {
      const parent = seat === 'helm' ? cap : sailsSeat;
      if (fresh || root.parent !== parent) {
        parent.add(root); root.position.set(0, -0.42, 0); root.rotation.set(0, 0, 0);
        if (seat === 'helm') poseSeated(e.rig); else poseTrimmer(e.rig, 0);
      }
      if (seat === 'sails') {   // lean back on the sheet while hauling
        const pull = Math.abs(num(c && c.trim, -1, 1, 0));
        if (Math.abs(pull - e.pull) > 1e-3) { e.pull += (pull - e.pull) * Math.min(1, dt * 8); poseTrimmer(e.rig, e.pull); }
      }
    } else {
      const tx = num(c && c.x, -1.3, 1.3, 0), tz = num(c && c.z, -3.2, 3.2, 0), tf = num(c && c.f, -7, 7, 0);
      if (fresh || root.parent !== deckGroup) { deckGroup.add(root); poseStanding(e.rig); e.x = tx; e.z = tz; e.f = tf; e.sp = 0; }
      const k = Math.min(1, dt * 12), ox = e.x, oz = e.z;
      e.x += (tx - e.x) * k; e.z += (tz - e.z) * k; e.f += wrapPi(tf - e.f) * k;
      const sp = dt > 0 ? Math.hypot(e.x - ox, e.z - oz) / dt : 0;
      e.sp += (sp - e.sp) * Math.min(1, dt * 10);
      root.position.set(e.x, deckY(e.z), e.z); root.rotation.set(0, e.f, 0);
      // a small walk cycle while they move, standing still otherwise
      const mb = clamp(e.sp / 0.6, 0, 1);
      if (mb > 0.02 || e.walking) {
        e.ph += e.sp * dt * TAU / 1.4;
        const sw = Math.sin(e.ph) * 0.5 * mb, rg = e.rig;
        rg.LL.hip.rotation.x = -sw; rg.RL.hip.rotation.x = sw;
        rg.LL.knee.rotation.x = 0.08 + Math.max(0, Math.cos(e.ph)) * 0.6 * mb; rg.RL.knee.rotation.x = 0.08 + Math.max(0, -Math.cos(e.ph)) * 0.6 * mb;
        rg.L.sh.rotation.x = sw; rg.R.sh.rotation.x = -sw;
        e.walking = mb > 0.02;
      }
    }
    e.seat = seat; root.visible = true;
  }
  function syncVisuals(dt) {
    if (mode === 'solo' || !cap) return;
    ensureExtras();
    syncN++;
    let remoteHelm = false;
    const list = net.peers();
    for (let i = 0; i < list.length; i++) {
      const info = list[i], c = info.p && info.p.cr, s = c && typeof c.s === 'string' ? c.s : null;
      const seat = s === 'helm' || s === 'sails' ? s : s && s.startsWith('deck') ? 'deck' : null;
      if (!seat) continue;
      const e = rigFor(info.peer, palOf(info.pal));
      if (seat === 'sails') { const pin = info.p.in; _trim.trim = pin && pin.seat === 'sails' ? pin.trim : 0; showAt(e, seat, _trim, dt); }
      else showAt(e, seat, c, dt);
      e.seen = syncN;
      if (seat === 'helm') remoteHelm = true;
    }
    // me at the sails: a seated stand-in, as ocean.js does for the helm
    const meSails = player.mode === 'helm' && my.seat === 'sails';
    if (meSails) { const e = rigFor('self', palOf(typeof palette === 'function' ? palette() : palette)); _trim.trim = boatInput.trim; showAt(e, 'sails', _trim, dt); e.seen = syncN; }
    for (const e of rigs.values()) if (e.seen !== syncN && e.rig.root.visible) { e.rig.root.visible = false; e.seat = null; }
    const meHelm = player.mode === 'helm' && !meSails;
    if (builtin) builtin.visible = meHelm;
    cap.visible = meHelm || remoteHelm;
    sailsSeat.position.x = cap.position.x; sailsSeat.rotation.z = cap.rotation.z;   // both sit up to windward
    sailsSeat.position.y = cap.position.y; bench.visible = !(DECK && DECK.bench === false);   // a small open boat has her own thwart, and a lower sole
  }
  const _trim = { trim: 0 };
  function hideVisuals() {
    for (const e of rigs.values()) { e.rig.root.visible = false; e.seat = null; }
    if (builtin) builtin.visible = true;
    if (cap) cap.visible = player.mode === 'helm';
  }

  // ───────── guest: the host's boat, drawn a little in the past ─────────
  const buf = Array.from({ length: NBUF }, () => ({ T: 0, x: 0, z: 0, h: 0, spd: 0, sheet: 0.5, hoist: 1, yr: 0, rud: 0 }));
  const offs = new Float64Array(NOFF);
  const G = { n: 0, head: -1, lastRaw: -1, lastT: 0, offN: 0, offI: 0, off: 0, has: false, held: false, ex: 0, ez: 0, eh: 0, age: 0 };
  const P = { x: 0, z: 0, h: 0, spd: 0, sheet: 0.5, hoist: 1, yawRate: 0, reef: -1, anchor: -1, kick: 0 }, cur = { rud: 0 };
  function resetGuest() { G.n = 0; G.head = -1; G.lastRaw = -1; G.offN = 0; G.offI = 0; G.has = false; G.held = false; G.ex = G.ez = G.eh = 0; }
  function readHost() {
    const hp = net.hostPresence ? net.hostPresence() : null, b = hp && hp.w && typeof hp.w === 'object' ? hp.w.boat : null;
    if (!b || typeof b !== 'object') return;
    const cr = b.crew && typeof b.crew === 'object' ? b.crew : null;
    for (let i = 0; i < SEATS.length; i++) { const v = cr ? cr[SEATS[i]] : null; seats[SEATS[i]] = typeof v === 'string' && v ? v : null; }
    const raw = num(b.t, 0, T_WRAP, -1);
    if (raw < 0 || raw === G.lastRaw || typeof b.x !== 'number' || typeof b.z !== 'number') return;
    let T;
    if (G.lastRaw < 0) T = raw / 1000;
    else {
      let d = (raw - G.lastRaw) % T_WRAP; if (d > T_WRAP / 2) d -= T_WRAP; else if (d < -T_WRAP / 2) d += T_WRAP;
      if (d <= 0) return;                               // an older snapshot overtaken on the way: drop it
      if (d > 5000) { resetGuest(); T = raw / 1000; }   // a long gap: start again
      else T = G.lastT + d / 1000;
    }
    G.lastRaw = raw; G.lastT = T;
    G.head = (G.head + 1) % NBUF; if (G.n < NBUF) G.n++;
    const s = buf[G.head];
    s.T = T;
    s.x = num(b.x, -1e6, 1e6) + num(b.xr, -60, 60) / 10000; s.z = num(b.z, -1e6, 1e6) + num(b.zr, -60, 60) / 10000;
    s.h = typeof b.hq === 'number' ? num(b.hq, -40000, 40000) / 10000 : num(b.h, -7, 7);
    s.spd = num(b.spd, -10, 20); s.sheet = num(b.sheet, 0, 2, 0.5); s.hoist = num(b.hoist, 0, 1, 1);
    s.yr = num(b.yr, -20000, 20000) / 10000; s.rud = num(b.rud, -1, 1);
    P.reef = num(b.rf, 0, 3, -1); P.anchor = b.an === 1 ? 1 : b.an === 0 ? 0 : -1; P.kick = num(b.kk, -1.1, 1.1, 0);   // the host's reef, anchor and knockdown (ocean.js puppet)
    // host clock minus ours, from the least delayed of the recent snapshots
    offs[G.offI] = T - clock; G.offI = (G.offI + 1) % NOFF; if (G.offN < NOFF) G.offN++;
    let mx = -Infinity; for (let i = 0; i < G.offN; i++) if (offs[i] > mx) mx = offs[i];
    G.offMax = mx;
    if (!G.has) { G.off = mx; G.has = true; G.first = true; }
    G.age = 0;
  }
  function sampleBoat(dt) {
    G.off += (G.offMax - G.off) * Math.min(1, dt * 1.5);   // follow clock drift without a step
    G.age += dt;
    const rt = clock + G.off - INTERP_DELAY, newest = buf[G.head];
    let x, z, h, held = false;
    if (rt >= newest.T || G.n === 1) {
      const e = Math.max(0, rt - newest.T), ee = Math.min(e, EXTRAP_MAX);   // run ahead of the newest snapshot, briefly
      held = e > EXTRAP_MAX;
      h = newest.h + newest.yr * ee;
      x = newest.x + Math.sin(newest.h) * newest.spd * ee; z = newest.z + Math.cos(newest.h) * newest.spd * ee;
      P.spd = newest.spd; P.sheet = newest.sheet; P.hoist = newest.hoist; P.yawRate = newest.yr; cur.rud = newest.rud;
    } else {
      let i = G.head, b = newest, a = newest;
      for (let k = 1; k < G.n; k++) { i = (i + NBUF - 1) % NBUF; a = buf[i]; if (a.T <= rt) break; b = a; }
      const u = a === b ? 0 : clamp((rt - a.T) / (b.T - a.T), 0, 1);
      x = lerp(a.x, b.x, u); z = lerp(a.z, b.z, u); h = a.h + wrapPi(b.h - a.h) * u;
      P.spd = lerp(a.spd, b.spd, u); P.sheet = lerp(a.sheet, b.sheet, u); P.hoist = lerp(a.hoist, b.hoist, u);
      P.yawRate = lerp(a.yr, b.yr, u); cur.rud = lerp(a.rud, b.rud, u);
    }
    if (G.first) { G.first = false; G.ex = G.ez = G.eh = 0; }
    else if (G.held && !held) { G.ex = P.x - x; G.ez = P.z - z; G.eh = wrapPi(P.h - h); }   // back after a gap: ease onto the track
    G.held = held;
    const k = Math.exp(-dt * 6); G.ex *= k; G.ez *= k; G.eh *= k;
    P.x = x + G.ex; P.z = z + G.ez;
    P.h = boat.heading + wrapPi(h + G.eh - boat.heading);   // stay continuous across the wrap
  }

  // ───────── mode changes ─────────
  function switchMode(to) {
    const from = mode; mode = to;
    for (let i = 0; i < SEATS.length; i++) seats[SEATS[i]] = null;
    my.pend = null; my.boarding = false; my.retryAt = 0; ins.clear(); resetGuest();
    if (to === 'solo') {
      // the session is over (we left, or the host did): she is ours, where she was
      boat.puppet = null; boat.autoTrim = baseAuto;
      my.seat = my.want = null;
      player.seat.x = HELM.x; player.seat.z = HELM.z;
      if (player.mode === 'crew') player.setMode('helm');
      hideVisuals();
      if (net && net.setPresence) net.setPresence({ in: null, cr: null });
      sentIn = sentCr = false;
      return;
    }
    if (from === 'solo') baseAuto = boat.autoTrim;
    ensureExtras();
    if (to === 'host') {
      boat.puppet = null;
      if (player.mode === 'helm') { my.want = 'helm'; my.seat = claim(me(), 'helm'); }
      else if (player.mode === 'crew') { my.want = 'deck'; my.seat = claim(me(), 'deck'); }
      else my.seat = my.want = null;
    } else {
      // joined someone's game: their boat replaces ours; if we were aboard ours we stand on the deck of theirs
      if (player.mode === 'helm') standUp();
      if (player.mode === 'crew') { my.seat = 'deck'; ask('deck'); } else my.seat = my.want = null;
    }
  }

  // ───────── ship's work: X anchor (helm or bow), R reef (helm or sails). The host does it; a guest asks the host. ─────────
  function shipDo(what) {
    const r = what === 'anchor' ? boat.toggleAnchor?.() : what === 'reef' ? boat.cycleReef?.() : null;
    if (r && r.text) say(r.text);
  }
  function shipKeys(pressed, anchorHere, reefHere) {
    if (!pressed || !pressed.has) return;
    const a = anchorHere && pressed.has('KeyX'), r = reefHere && pressed.has('KeyR');
    if (!a && !r) return;
    if (mode === 'guest') { if (a) net.request('ship', { a: 'anchor' }); if (r) net.request('ship', { a: 'reef' }); return; }
    if (a) shipDo('anchor');
    if (r) shipDo('reef');
  }

  // ───────── per frame ─────────
  function hostInput(peer, seat) {
    const info = peerInfo(peer), inp = info && info.p ? info.p.in : null;
    let rec = ins.get(peer); if (!rec) { rec = { seq: -1, at: clock }; ins.set(peer, rec); }
    if (inp && typeof inp === 'object' && inp.seat === seat) {
      if (inp.seq !== rec.seq) { rec.seq = inp.seq; rec.at = clock; }
      if (clock - rec.at <= INPUT_STALE) { applied.rudder = num(inp.rudder, -1, 1); applied.trim = num(inp.trim, -1, 1); return; }
    }
    applied.rudder = applied.trim = 0;                         // silent: tiller amidships, sheet left alone
    if (clock - rec.at > SEAT_STALE) { release(peer); ins.delete(peer); }   // gone quiet for good: the seat is free again
  }

  function update(dt, t, input) {
    const keys = input && input.keys;
    const kr = keys ? (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) : 0;
    const kt = keys ? (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) : 0;
    const nm = netMode();
    if (nm !== mode) switchMode(nm);
    const h0 = boat.heading;

    if (mode === 'solo') {
      // Demo 1, unchanged at the helm. On deck (agent HC) she sails on with nobody steering: tiller amidships, the sheet
      // trimming itself as for a lone helm. With nobody aboard her sails come down and she drifts to a stop.
      const helm = player.mode === 'helm', tr = transitTo(), deck = !helm && (player.mode === 'crew' || tr === 'crew');
      if (tr === 'crew') { const b = player.debug.st.boardAt; my.lx = b.x; my.lz = b.z; my.vx = my.vz = 0; my.hPrev = NaN; }   // climbing aboard onto the deck
      boatInput.rudder = helm ? kr : 0; boatInput.trim = helm ? kt : 0;
      boat.crewed = helm || deck;
      shipKeys(input && input.pressed, helm || (deck && my.lz > 2.0), helm);   // X: the anchor from the helm or the bow
      if (deck) { const a0 = boat.autoTrim; boat.autoTrim = true; boat.update(dt, t, boatInput); boat.autoTrim = a0; }
      else boat.update(dt, t, helm ? boatInput : null);
      crew.yawDelta = boat.heading - h0;
      return;
    }
    clock += dt;
    const seated = player.mode === 'helm' && !my.pend, atHelm = seated && my.seat === 'helm', atSails = seated && my.seat === 'sails';

    shipKeys(input && input.pressed, atHelm || (player.mode === 'crew' && my.lz > 2.0), atHelm || atSails);
    // left the boat (over the side or ashore): give the place back
    const m = player.mode, tr = transitTo();
    if (my.want && !my.boarding && m !== 'helm' && m !== 'crew' && tr !== 'helm' && tr !== 'crew') { my.seat = null; ask(null); }

    if (mode === 'host') {
      // seats of players who are gone
      for (let i = 0; i < SEATS.length; i++) { const p = seats[SEATS[i]]; if (p && p !== me() && !peerInfo(p)) seats[SEATS[i]] = null; }
      const hp = seats.helm, sp = seats.sails;
      let rudder = 0, trim = 0;
      if (hp === me()) { rudder = atHelm ? kr : 0; trim = atHelm ? kt : 0; }
      else if (hp) { hostInput(hp, 'helm'); rudder = applied.rudder; trim = applied.trim; }
      if (sp === me()) trim = atSails ? kt : 0;
      else if (sp) { hostInput(sp, 'sails'); trim = applied.trim; }
      boatInput.rudder = rudder; boatInput.trim = trim;
      // with nobody at the helm but someone aboard she sails on as she was left (tiller amidships, the sheet trimming itself)
      const manned = !!seats.helm || anyAboard();
      boat.crewed = manned;
      boat.autoTrim = seats.sails ? false : (loneHelmAutoTrim || !seats.helm ? true : baseAuto);
      boat.update(dt, t, manned ? boatInput : null);
      // the snapshot guests draw her from
      const p = boat.position, x2 = r2(p.x), z2 = r2(p.z), hw = wrapPi(boat.heading);
      snap.t = Math.round(clock * 1000) % T_WRAP;
      snap.x = x2; snap.z = z2; snap.xr = Math.round((p.x - x2) * 10000); snap.zr = Math.round((p.z - z2) * 10000);
      snap.h = r2(hw); snap.hq = Math.round(hw * 10000); snap.spd = r2(boat.speed);
      snap.sheet = r2(boat.sheet); snap.hoist = r2(boat.hoist); snap.boom = r2(boat.boomAngle); snap.heel = r2(boat.heel);
      snap.yr = Math.round((boat.yawRate || 0) * 10000); snap.rud = r2(rudder);
      snap.rf = boat.reef || 0; snap.an = boat.anchored ? 1 : 0; snap.kk = r2(boat.kick || 0);
      W.boat = snap;
      net.setPresence(pW);
    } else {
      readHost();
      // what the host says about me
      const hv = seatOf(me());
      if (my.pend) {
        const hpz = net.hostPresence ? net.hostPresence() : null, acks = hpz && hpz.w && Array.isArray(hpz.w.ack) ? hpz.w.ack : null;
        let acked = false;
        if (acks) for (let i = 0; i < acks.length; i++) { const a = acks[i]; if (Array.isArray(a) && a[0] === me() && a[1] >= my.pend.id) acked = true; }
        if (acked || clock - my.pend.at > REQ_TIMEOUT) { const pd = my.pend; my.pend = null; settle(pd.want, hv, !acked); }
      } else if (G.has && !matches(hv, my.want) && clock > my.retryAt) {
        // the host's book and ours disagree (it freed a quiet seat, or a request was lost): follow it, and ask again for a place
        my.retryAt = clock + 1;
        if (my.want == null) ask(null);
        else {
          if (player.mode === 'helm') standUp();
          if (hv) { my.want = hv.startsWith('deck') ? 'deck' : hv; my.seat = hv; if (hv === 'helm' || hv === 'sails') sit(hv); }
          else { my.seat = 'deck'; ask('deck'); }
        }
      }
      boatInput.rudder = atHelm ? kr : 0;
      boatInput.trim = atSails || (atHelm && !seats.sails) ? kt : 0;
      if (G.has) sampleBoat(dt);
      else { P.x = boat.position.x; P.z = boat.position.z; P.h = boat.heading; P.spd = 0; P.sheet = boat.sheet; P.hoist = -1; P.yawRate = 0; P.reef = -1; P.anchor = -1; P.kick = 0; cur.rud = 0; }
      boat.puppet = P;
      boat.crewed = !!seats.helm || anyAboard();
      applied.rudder = atHelm ? kr : cur.rud; applied.trim = 0;   // the tiller answers our own hand at once
      boat.update(dt, t, applied);
      // inputs to the host while we hold a station
      if (atHelm || atSails) {
        inMsg.seat = my.seat; inMsg.rudder = boatInput.rudder; inMsg.trim = boatInput.trim; inMsg.seq = (inSeq = (inSeq + 1) % 100000);
        net.setPresence(pIn); sentIn = true;
      } else if (sentIn) { net.setPresence(pNoIn); sentIn = false; }
    }
    crew.yawDelta = wrapPi(boat.heading - h0);

    // where I am aboard, in boat space, for everyone else's picture of the deck
    const s = (player.mode === 'helm' || player.mode === 'crew') ? my.seat : null;
    if (s) {
      const seatP = s === 'helm' ? HELM : s === 'sails' ? SAILS : null;
      crMsg.s = s; crMsg.x = r2(seatP ? seatP.x : my.lx); crMsg.z = r2(seatP ? seatP.z : my.lz); crMsg.f = r2(seatP ? 0 : wrapPi(player.facing - boat.heading));
      net.setPresence(pCr); sentCr = true;
    } else if (sentCr) { net.setPresence(pNoCr); sentCr = false; }

    syncVisuals(dt);
  }

  function placeOf(peer, out) {
    const e = rigs.get(peer);
    if (!e || !e.rig.root.visible) return false;
    e.rig.root.getWorldPosition(out);
    return true;
  }

  const crew = {
    update, seatOf, placeOf, seats, boatInput, prompt: '', yawDelta: 0, world: W,
    get mode() { return mode; },
    get mySeat() { return (player.mode === 'helm' || player.mode === 'crew') ? (mode === 'solo' ? (player.mode === 'helm' ? 'helm' : null) : my.seat) : null; },
    get aboard() { return player.mode === 'helm' || player.mode === 'crew'; },
    get pending() { return !!my.pend; },
    deckY, constrain,
    /** Stand on deck at (lx, lz) in boat space, facing forward (coming up from the cabin, cabins.js). */
    standAt(lx, lz) { const p = constrain({ x: lx, z: lz }); standUp(p.x, p.z); },
    debug: { my, G, P, buf, snap, rigs, claim, release, get clock() { return clock; } },
  };
  return crew;
}
