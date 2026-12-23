// Tidewright co-op session: host / join with a short code, presence publishing, requests to the host, peer liveness.
// Contract: docs/PHASE2.md. Transport: net-transport.js (artifact room capability, ?net=local for the fake, or Steam in the
// desktop app, where friends join by Steam invite instead of typing the code).
//
// const net = await createNet({ state });   // resolves at once; never throws; solo when no transport
// net.available / net.ready (Promise<bool>, settles once we know) / net.mode / net.selfPeer / net.code
// net.host({ name, pal }) -> Promise<{ ok, code, reason }>
// net.join(code, { name, pal }) -> Promise<{ ok, reason }>
// net.leave()
// net.setPresence(patch)    merge top-level fields into own presence; published coalesced at about 18 Hz
// net.peers()               others in the session: [{ peer, isMe, role, name, pal, p, recvAt, conn }] (same array until it changes)
// net.hostPresence()        latest host presence (sanitized) or null; on the host, its own presence
// net.request(kind, args)   queue a request for the host; returns its id. Resent (it rides in presence) until acked.
//                           A guest with MAX_REQ requests still unacked gets 0 back and a 'status' line: nothing was sent.
//                           On the host itself (and in solo) the request goes straight to onRequest with peer = net.selfPeer || 'self'.
// net.onRequest(fn)         host: fn(peer, req) once per req id per peer. Return value ignored; net acks.
// net.on(ev, fn)            'mode'(mode) 'peerJoin'(info) 'peerLeave'(info) 'hostLeft'() 'status'(text)
//                           extras: 'available'(bool) 'presence'(info) when a peer's presence changes, 'connection'(bool)
//                           Steam only: 'invite'({ code } | { error }) when the player accepts a friend's invite in Steam
// Steam only (net.invites is null elsewhere): net.invites.inviteFriends() opens Steam's invite dialog while hosting;
//   net.invites.take() -> Promise<{ code } | null> an invite accepted before the page was ready; net.invites.decline();
//   net.invites.selfName, the player's Steam name
// net.update(dt)            once per frame (an internal 20 Hz timer also runs, so background tabs and frozen tests keep going)
// net.clockOffset           host clock minus local clock, ms;  net.rtt  round trip to the host, ms
// net.stats                 { bytes, maxBytes, sends, sendRate, perSec } of our own published presence (perSec: bytes in the last second)
//
// Wire notes (presence keys must be identifiers on the real room, and peer ids are opaque, so peer ids are never keys):
//   host w.ack = [[peer, lastReqId], ...]   w.ros = [peer, ...] admitted guests   w.no = [peer, ...] refused (game full)
//   host w.tp  = [[peer, peerSent, hostRecvClock], ...] for the clock estimate
//   Fields the host's game code puts in `w` are kept; net adds its own four when it publishes.
//
// Parts (wire version 2, `v`). The room sends a presence whole, and refuses one over 4 KiB. Most of it stands still (the home, the
// homesteads, the paint, the flags), so when everyone in the room can read it (v 2 or more) a presence carries what has to be fresh
// (CORE, CORE_W) and what changed in the last few sends, and one of the rest in turn: every block comes round in a second or two,
// so a lost message mends itself. `pt` 1 says that some were left out: the reader keeps what it had of them; `gone` names those that
// no longer exist ('cr', 'w.hs'). As soon as an older game is in the room everything goes each time, as before; only when that
// would pass the room's limit are the least needed blocks (LAST) left out, where before the whole presence was refused and every
// friend froze. createPacker and mergeParts are the two ends (tests/coop/parts-node.mjs).
//
// One presence origin (Phase 11 task 4.1, docs/PHASE11.md section 6). Every client keeps its own moving origin (origin.js), so a
// place in world metres means something only with the frame it was written in. Every presence carries that frame at the top:
//   rg   the region the sender is in: a region id ('home', 'test', ...) or 'sea' for the open sea between them
//   ox, oz   the sender's ORIGIN in whole steps of 4096 m (integers; home is 0, 0)
// and net.js converts every world-metre value listed in WIRE_METRES, in one place, on receipt:
//   local = theirLocal + (theirO - myO) x 4096      (exact: whole multiples of 4096 added in float64; home to home adds nothing)
// The stored copy (info.p) follows this page's own origin shifts (onShift moves it in place), and so do our own queued requests;
// values our own modules put in presence before an origin shift are moved to the new frame when they are published (each top-level
// key remembers the origin it was set in). A peer whose rg is not ours is `away` (info.away): remote-players.js and crew.js do not
// draw them, the world chart may. Old clients send no frame: they read as home, ORIGIN 0, as they are.
//   net.frame()        our own { rg, ox, oz }       net.hostFrame()   the host's { rg, ox, oz } (a guest), or our own (the host)
//   info.rg / ox / oz / away   each peer's frame
import { createTransport } from './net-transport.js';
import { ORIGIN, SHIFT_STEP, onShift } from './origin.js';

/** Every world-metre place a presence carries (task 4.1). path: keys from the top of a presence ('[]': each item of an array);
 *  pairs: the [x, z] keys (or indices) of each place found there; host: only in the host's world block; from: who writes it;
 *  fresh: how the writer keeps it in the current frame ('set': net.js re-frames it from the origin it was set in; 'frame': rewritten
 *  every frame; 'home': written only in the home sea, whose origin never moves). tests/coop/wire-frame.mjs checks every one. */
export const WIRE_METRES = [
  { path: 'pl', pairs: [['x', 'z']], from: 'remote-players.js localAvatarState (index.html every frame)', fresh: 'set' },
  { path: 'pl.a', pairs: [['bx', 'bz']], from: 'remote-players.js: the bobber', fresh: 'set' },
  { path: 'pl.a.fl', pairs: [[0, 1], [2, 4]], from: 'remote-players.js: the spearfishing float and the spear in the fish', fresh: 'set' },
  { path: 'pl.a.fh', pairs: [[2, 4]], from: 'remote-players.js: the fish on the line, the gaff or the spear', fresh: 'set' },
  { path: 'fl', pairs: [['x', 'z']], from: 'shipyard.js fireSignal: a signal flare', fresh: 'set' },
  { path: 'bd', pairs: [[1, 2]], from: 'birding.js shareRare: a rare bird', fresh: 'set' },
  { path: 'ac.p.[]', pairs: [[0, 1]], from: 'coophome.js: lobster pots', fresh: 'set' },
  { path: 'ac.f', pairs: [[0, 1]], from: 'coophome.js: the camp fire', fresh: 'set' },
  { path: 'w.boat', pairs: [['x', 'z']], host: true, from: 'crew.js: the host boat snapshot', fresh: 'frame' },
  { path: 'w.boat.cl', pairs: [['x', 'z']], host: true, from: 'crew.js doCall: the lookout call', fresh: 'frame' },
  { path: 'w.wx.r', pairs: [[1, 2]], host: true, from: 'weather.js snapshot: rogue.js wave', fresh: 'frame' },
  { path: 'w.wx.p', pairs: [[1, 2]], host: true, from: 'weather.js snapshot: waterspouts.js hand-made spout', fresh: 'frame' },
  { path: 'w.wx.l', pairs: [[1, 2]], host: true, from: 'weather.js snapshot: the lightning strike', fresh: 'frame' },
  { path: 'w.enc', pairs: [['x', 'z']], host: true, from: 'encounters.js share: where the host is', fresh: 'frame' },
  { path: 'w.enc.e.[].c', pairs: [['x', 'z'], ['px', 'pz']], host: true, from: 'encounters.js share: start conditions', fresh: 'frame' },
  { path: 'w.ev.f', pairs: [[1, 2]], host: true, from: 'events.js snapshot: a forced fish event', fresh: 'frame' },
  { path: 'w.rs', pairs: [[2, 3]], host: true, from: 'rescues.js (coophome publish rs): the boat in trouble', fresh: 'home' },
  { path: 'w.tr.[]', pairs: [[0, 1]], host: true, from: 'traders.js encode: the trading ships', fresh: 'home' },
  { path: 'w.town.v', pairs: [['x', 'z']], host: true, from: 'town.js: the co-op voyage mark', fresh: 'home' },
];
/** Places that ride in global metres already and are never converted: weather.js snapshot v (the voyage route: fronts are global). */
export const WIRE_GLOBAL = [{ path: 'w.wx.v', pairs: [[1, 2], [3, 4]], from: 'weather.js snapshot: the voyage route, global metres' }];
/** Requests (net.request) that carry places: kind -> [x, z] key pairs. */
export const REQ_METRES = { call: [['x', 'z']] };
const PATHS = WIRE_METRES.map((E) => ({ ...E, segs: E.path.split('.') }));

function walkPath(o, segs, i, pairs, dx, dz) {
  if (o === null || typeof o !== 'object') return;
  if (i === segs.length) { movePairs(o, pairs, dx, dz); return; }
  const k = segs[i];
  if (k === '[]') { if (Array.isArray(o)) for (let j = 0; j < o.length; j++) walkPath(o[j], segs, i + 1, pairs, dx, dz); return; }
  if (Object.prototype.hasOwnProperty.call(o, k)) walkPath(o[k], segs, i + 1, pairs, dx, dz);
}
function movePairs(o, pairs, dx, dz) {
  for (let j = 0; j < pairs.length; j++) {
    const [kx, kz] = pairs[j];
    if (typeof o[kx] === 'number') o[kx] += dx;
    if (typeof o[kz] === 'number') o[kz] += dz;
  }
}
/** Add (dx, dz) in place to every world-metre place of a presence p (WIRE_METRES). root: only the paths under that top-level key.
 *  host false: leave the host's world block alone. Nothing at all happens for (0, 0). */
export function moveWire(p, dx, dz, { root = null, host = true } = {}) {
  if (!p || typeof p !== 'object' || (dx === 0 && dz === 0)) return p;
  for (const E of PATHS) {
    if ((root && E.segs[0] !== root) || (E.host && !host)) continue;
    walkPath(p, E.segs, 0, E.pairs, dx, dz);
  }
  return p;
}
/** The same for a request of kind k (REQ_METRES). */
export function moveReq(r, dx, dz) {
  const pairs = r && REQ_METRES[r.k];
  if (pairs && (dx !== 0 || dz !== 0)) movePairs(r, pairs, dx, dz);
  return r;
}
/** What to add to a place written in a frame whose origin is (ox, oz) steps, to read it in ours: (theirO - myO) x 4096. */
export const frameOffset = (ox, oz, myX = ORIGIN.x, myZ = ORIGIN.z) => [ox * SHIFT_STEP - myX, oz * SHIFT_STEP - myZ];
const FRAME_STEPS = 256;   // origins within 1 048 576 m of home (sanitize clamps every number to 1e6 m)
/** A peer's frame from its sanitized presence: { rg, ox, oz }. No frame (an old client): home, 0, 0. */
export function frameOf(p) {
  const st = (v) => (Number.isInteger(v) && Math.abs(v) <= FRAME_STEPS ? v : 0);
  const rg = p && typeof p.rg === 'string' && /^[a-z0-9_-]{1,32}$/.test(p.rg) ? p.rg : 'home';
  return { rg, ox: st(p && p.ox), oz: st(p && p.oz) };
}
/** Our region for the wire: the open sea is 'sea'. */
export const wireRegion = (id) => (id === 'open' || !id ? (id ? 'sea' : 'home') : String(id));

/** The game day the host is on, as a guest should count it (Phase 12 task 3.3). A guest keeps its own save's day, but what the
 *  host owns and everyone sees alike (a region stall's prices and stock, a shark patrol's beat) runs on the host's. net: this
 *  page's session (or null); day, time: this page's state.g.day and state.g.time (index.html keeps a guest's time within 5 s of
 *  the host's); daySec: state.js DAY_SECONDS. Solo, on the host, or under a host that sends no clock: `day` as it is. Near
 *  midnight the host's day is taken on the side of midnight our own time is on, so the two never straddle it. */
export function sharedDay(net, day, time, daySec) {
  if (!net || net.mode !== 'guest' || typeof net.hostPresence !== 'function') return day;
  const hp = net.hostPresence(), c = hp && hp.w && hp.w.clock;
  if (!c || !Number.isInteger(c.day) || !Number.isFinite(c.time)) return day;
  const q = daySec / 4;
  if (time < q && c.time > daySec - q) return c.day + 1;
  if (time > daySec - q && c.time < q) return c.day - 1;
  return c.day;
}

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // no 0/O, 1/I
const MAX_PLAYERS = 4;
const PUBLISH_MS = 55;          // about 18 Hz (scheduled, so a 50 ms timer and 60 fps frames both average out)
const IDLE_PUBLISH_MS = 400;    // heartbeat while nothing changes
const PEER_TIMEOUT = 8000, HOST_SILENT = 5000, JOIN_WAIT = 6000, HOST_PROBE = 1200;
const LOST_AFTER = 2000, GIVE_UP_AFTER = 25000;
// A guest's requests not yet acked ride in every presence until the host acks them. 16 hold about 5 s of a guest pumping (one
// every 0.3 s), as long as a host can go silent before it counts as lost (HOST_SILENT). When they are all waiting, a new request is
// refused with a line, never queued over an old one: the old one may be coins or an item the guest has already given (Phase 14).
const MAX_REQ = 16;
const PRESENCE_BUDGET = 3072;
/** What this game speaks. 1: every presence whole. 2: it also reads presences in parts (see Parts above). */
export const WIRE_V = 2;
export const WIRE_MAX = 3900;       // bytes: never published over this (the room refuses 4096)
const WIRE_ROOM = 2800;             // bytes in parts: more changed at once than this goes over the next sends
const RACE_MS = 5000;           // two hosts on one code settle it this soon after opening; later a claim to be host is not a race and changes nothing
const HOLD = 6, GONE_MS = 60000;    // sends a changed block rides in; how long a block that went is named
const CORE = new Set(['v', 'sent', 'rg', 'ox', 'oz', 'role', 'name', 'pal', 'req', 'pl', 'cr', 'in', 'w', 'pt', 'gone']);
const CORE_W = new Set(['ack', 'ros', 'no', 'tp', 'boat', 'clock']);
/** The blocks a room with an older game in it can do without, the least needed first, when the whole would not be sent at all. */
const LAST = ['rgb', 'cs', 'tw', 'w.wild', 'w.pet', 'w.vil', 'w.tr', 'w.own', 'w.deck', 'w.bird', 'w.flags', 'w.hs', 'w.lh', 'w.home', 'w.op', 'w.cn', 'w.enc', 'w.rg', 'w.town'];
const bytesOf = (v) => { const s = JSON.stringify(v); let n = s.length; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c > 127) n += c > 2047 && (c < 0xd800 || c > 0xdfff) ? 2 : 1; } return n; };

/** The sender's end of Parts. pack(out, t, whole) takes blocks out of a finished presence `out` in place and returns its bytes;
 *  whole: someone in the room cannot read parts. all(): somebody new is here, everything goes again. */
export function createPacker() {
  const recs = new Map(), gone = new Map();   // key ('cs', 'w.hs') -> { s, n, left, at }; key -> until
  let turn = 0;
  return {
    all() { for (const r of recs.values()) r.left = HOLD; },
    reset() { recs.clear(); gone.clear(); turn = 0; },
    pack(out, t, whole) {
      turn++;
      const w = out.w && typeof out.w === 'object' ? out.w : null, here = new Set(); let total = 0, base = 0;
      const take = (k, v, name) => {
        const s = JSON.stringify(v); if (s === undefined) return;
        let r = recs.get(k); if (!r) recs.set(k, r = { s: '', n: 0, left: 0, at: 0, k: name, w: k !== name });
        if (r.s !== s) { r.s = s; r.n = bytesOf(v) + name.length + 4; r.left = HOLD; }
        here.add(k); total += r.n; gone.delete(k);
      };
      for (const k in out) if (!CORE.has(k)) take(k, out[k], k);
      if (w) for (const k in w) if (!CORE_W.has(k)) take('w.' + k, w[k], k);
      for (const k of recs.keys()) if (!here.has(k)) { recs.delete(k); gone.set(k, t + GONE_MS); }
      for (const [k, until] of gone) if (t > until) gone.delete(k);
      const cut = (r) => { if (r.w) delete w[r.k]; else delete out[r.k]; out.pt = 1; };
      if (whole) {
        for (const r of recs.values()) if (r.left > 0) r.left--;
        let n = bytesOf(out);
        for (let i = 0; i < LAST.length && n > WIRE_MAX; i++) { const r = recs.get(LAST[i]); if (r) { cut(r); n -= r.n; } }
        return out.pt ? bytesOf(out) : n;
      }
      base = bytesOf(out) - total; let used = base, spare = 1;
      if (gone.size) { out.gone = [...gone.keys()].slice(0, 32); used += bytesOf(out.gone) + 8; }
      for (const r of [...recs.values()].sort((a, b) => (b.left > 0) - (a.left > 0) || a.at - b.at)) {
        const fresh = r.left > 0;
        if ((fresh || spare > 0) && used + r.n < (r.at ? WIRE_ROOM : WIRE_MAX - 200)) { used += r.n; r.at = turn; if (fresh) r.left--; else spare--; } else cut(r);
      }
      return bytesOf(out);
    },
  };
}
/** The reader's end: p, a presence just read (already sanitized and in our frame), keeps what `old` (the one before it) had of the
 *  blocks left out. A stranger cannot make it grow: at most 48 keys, as the sanitizer allows. */
export function mergeParts(p, old) {
  const part = p.pt === 1, gone = Array.isArray(p.gone) ? p.gone : []; delete p.pt; delete p.gone;
  if (!part || !old) return p;
  const keep = (to, from, core, pre) => { let n = Object.keys(to).length; for (const k of Object.keys(from)) if (n < 48 && !core.has(k) && !Object.prototype.hasOwnProperty.call(to, k) && !gone.includes(pre + k)) { to[k] = from[k]; n++; } };
  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  keep(p, old, CORE, ''); if (obj(p.w) && obj(old.w)) keep(p.w, old.w, CORE_W, 'w.');
  return p;
}
export const REQ_FULL = 'Your host has not answered your last requests yet, so that one did not go. Try again in a moment.';

const clampNum = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const CTRL = /[\u0000-\u001f\u007f­​-‏‪-‮⁠-⁤﻿]/g;
export function cleanName(s) {
  if (typeof s !== 'string') return '';
  return s.replace(CTRL, '').replace(/\s+/g, ' ').trim().slice(0, 16);
}
export function normalizeCode(c) { return typeof c === 'string' ? c.toUpperCase().replace(/[^A-Z0-9]/g, '') : ''; }
export function validCode(c) { return c.length === 4 && [...c].every((ch) => CODE_ALPHABET.includes(ch)); }
function makeCode() {
  const a = new Uint8Array(4); crypto.getRandomValues(a);
  let s = ''; for (let i = 0; i < 4; i++) s += CODE_ALPHABET[a[i] % CODE_ALPHABET.length];
  return s;
}

// Untrusted presence from others -> a plain, bounded copy: finite clamped numbers, short clean strings, small arrays.
function sanitize(v, depth) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.min(1e6, Math.max(-1e6, v)) : 0;
  if (typeof v === 'string') return v.length > 64 ? v.slice(0, 64).replace(CTRL, '') : v.replace(CTRL, '');
  if (depth >= 8 || typeof v !== 'object') return null;   // (w.hs: where a homestead's buildings were moved to is six down)
  if (Array.isArray(v)) { const n = Math.min(v.length, 32), out = new Array(n); for (let i = 0; i < n; i++) out[i] = sanitize(v[i], depth + 1); return out; }
  const out = {}; let n = 0;
  for (const k in v) { if (!Object.prototype.hasOwnProperty.call(v, k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue; if (++n > 48) break; out[k] = sanitize(v[k], depth + 1); }
  return out;
}
// Outgoing: numbers rounded to 2 decimals (integers stay exact).
function rounded(v, depth = 0) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
  if (v === null || typeof v !== 'object' || depth > 8) return v;
  if (Array.isArray(v)) return v.map((x) => rounded(x, depth + 1));
  const out = {}; for (const k in v) if (v[k] !== undefined) out[k] = rounded(v[k], depth + 1);
  return out;
}

export async function createNet({ state = null, palettes = null, region = () => 'home' } = {}) {
  const q = new URLSearchParams(location.search);
  const localKind = q.get('net') === 'local';
  const palOk = (p) => typeof p === 'string' && /^[a-z]{1,16}$/.test(p) && (!palettes || Object.prototype.hasOwnProperty.call(palettes, p));
  const now = () => performance.now();
  const clockNow = () => Math.round(performance.timeOrigin + performance.now());   // sender clock in `sent`

  const handlers = new Map();
  const emit = (ev, ...a) => { const s = handlers.get(ev); if (s) for (const fn of s) { try { fn(...a); } catch (e) { console.error(e); } } };
  const reqHandlers = new Set();

  let transport = null, room = null, unPeers = null, unConn = null;
  let mode = 'solo', selfPeer = null, code = null, hostPeer = null;
  let own = {}, dirty = false, lastPub = -1e9, nextPub = 0, pubTimes = [];
  const ownAt = new Map();        // top-level presence key -> [ORIGIN.x, ORIGIN.z] when it was set (task 4.1)
  const myRg = () => { try { return wireRegion(region()); } catch (e) { return 'home'; } };
  let hostAt = 0, company = '', lastSnapshot = null, myName = '', myPal = 'islander';
  const infos = new Map();        // peer -> info for everyone we track in the room (admitted or not)
  const all = [];                 // the same infos as an array, so per-frame loops allocate nothing
  const EMPTY = Object.freeze([]);
  let list = Object.freeze([]);   // net.peers() result
  let hostInfo = null;
  // requests
  let reqSeq = 0; const myReqs = [];   // guest: pending {id, k, ...}
  const localReqs = [];               // host/solo: requests to dispatch locally
  const handled = new Map();          // host: peer -> last handled id
  // host bookkeeping
  const admitted = [];                // guest peers in admission order
  const refused = new Set();
  const heardSent = new Map();        // host: peer -> [peerSent, hostRecvClock]
  // connection
  let conn = true, connDownAt = 0, lostShown = false;
  // clock
  let bestRtt = Infinity, bestAt = 0;
  let joinWaiter = null;
  const stats = { bytes: 0, maxBytes: 0, sends: 0, sendRate: 0, perSec: 0, refused: 0 };
  const packer = createPacker(); let sentKeys = [], whole = true;   // whole: someone here reads only whole presences (Parts above)
  let warnedSize = false;

  const net = {
    available: false, ready: null,
    get mode() { return mode; }, get selfPeer() { return selfPeer; }, get myPal() { return myPal; }, get myName() { return myName; }, get code() { return code; },
    clockOffset: 0, rtt: 0, stats, maxPlayers: MAX_PLAYERS,
    host, join, leave, setPresence, peers: () => list, hostPresence, request, onRequest, on, off, update,
    frame: () => ({ rg: myRg(), ox: ORIGIN.x / SHIFT_STEP, oz: ORIGIN.z / SHIFT_STEP }),
    hostFrame() { if (mode === 'host') return net.frame(); return hostInfo && mode === 'guest' && hostInfo.rg ? { rg: hostInfo.rg, ox: hostInfo.ox, oz: hostInfo.oz } : null; },
    get transportKind() { return transport ? transport.kind : null; },
    invites: null,
    get room() { return room; },
    get connected() { return mode === 'solo' ? true : conn; },
    /** True while everyone in the room speaks wire version 2 or newer: what only older games read need not be sent. */
    get slim() { return !whole; },
  };

  function on(ev, fn) { if (!handlers.has(ev)) handlers.set(ev, new Set()); handlers.get(ev).add(fn); return () => off(ev, fn); }
  function off(ev, fn) { const s = handlers.get(ev); if (s) s.delete(fn); }
  function onRequest(fn) { reqHandlers.add(fn); return () => reqHandlers.delete(fn); }
  function status(text) { emit('status', text); }
  // A guest hears "X left" a moment late: when the host goes, the other guests drop out first, and those lines are noise.
  const leftLater = [];
  function leftStatus(name) { if (mode === 'guest') leftLater.push([now() + 700, name]); else status(`${name} left.`); }
  function setMode(m) { if (m === mode) return; mode = m; emit('mode', m); }

  // ---------- availability (never blocks startup) ----------
  net.ready = (async () => {
    transport = await createTransport(localKind
      ? { kind: 'local', lag: clampNum(Number(q.get('lag')), 0, 5000), jit: clampNum(Number(q.get('jit')), 0, 5000),
          loss: clampNum(Number(q.get('loss')), 0, 0.95), digitFirst: q.get('pid') === 'num' }
      : { kind: 'room' });
    if (!palettes) { try { palettes = (await import('./character.js')).PALETTES; } catch (e) { palettes = null; } }   // known palette keys
    net.available = !!transport;
    if (transport && typeof transport.onInvite === 'function') {   // Steam: friends join by invite
      net.invites = {
        selfName: cleanName(transport.selfName),
        inviteFriends: () => { if (mode === 'host') transport.inviteFriends(); },
        take: () => transport.takeInvite(),
        decline: () => transport.declineInvite(),
      };
      transport.onInvite((inv) => emit('invite', inv));
    }
    emit('available', net.available);
    return net.available;
  })();

  // ---------- presence ----------
  function setPresence(patch) {
    if (!patch || typeof patch !== 'object') return;
    for (const k in patch) { if (patch[k] === null || patch[k] === undefined) { delete own[k]; ownAt.delete(k); } else { own[k] = patch[k]; ownAt.set(k, [ORIGIN.x, ORIGIN.z]); } }
    dirty = true;
  }
  function buildOut() {
    own.v = WIRE_V; own.sent = clockNow();
    const out = rounded(own);
    // our own frame, and anything set before an origin shift moved into it (task 4.1). The host's world block is not: its writers
    // keep it in the current frame themselves (WIRE_METRES fresh 'frame' or 'home').
    for (const [k, at] of ownAt) if (k !== 'w' && (at[0] !== ORIGIN.x || at[1] !== ORIGIN.z) && out[k] !== undefined) moveWire(out, at[0] - ORIGIN.x, at[1] - ORIGIN.z, { root: k });
    out.rg = myRg(); out.ox = ORIGIN.x / SHIFT_STEP; out.oz = ORIGIN.z / SHIFT_STEP;
    out.req = myReqs.length && mode === 'guest' ? myReqs.slice() : undefined;
    if (out.req === undefined) delete out.req;
    if (mode === 'host') {
      const w = (own.w && typeof own.w === 'object') ? out.w : {};
      const ack = [];
      for (const [p, id] of handled) if (admitted.includes(p)) ack.push([p, id]);
      w.ack = ack; w.ros = admitted.slice(); w.no = [...refused].slice(-8);
      const tp = [];
      for (const p of admitted) { const h = heardSent.get(p); if (h) tp.push([p, h[0], h[1]]); }
      w.tp = tp;
      out.w = w;
    } else delete out.w;
    return out;
  }
  function publish(t) {
    if (!room || mode === 'solo') return;
    const out = buildOut(), bytes = packer.pack(out, t, whole);
    for (const k of sentKeys) if (!(k in out)) out[k] = null;   // the room keeps a field until it is told that it is gone
    sentKeys = Object.keys(out).filter((k) => out[k] !== null);
    stats.bytes = bytes; if (bytes > stats.maxBytes) stats.maxBytes = bytes;
    if (bytes > PRESENCE_BUDGET && !warnedSize) { warnedSize = true; console.warn(`Co-op presence is ${bytes} bytes, over the 3 KiB budget.`); }
    dirty = false; lastPub = t; stats.sends++;
    pubTimes.push(t, bytes); while (pubTimes.length && t - pubTimes[0] > 1000) pubTimes.splice(0, 2);
    { let n = 0; for (let k = 1; k < pubTimes.length; k += 2) n += pubTimes[k]; stats.perSec = n; }
    stats.sendRate = pubTimes.length / 2;
    const r = room;
    r.presence(out).catch((e) => {
      if (r !== room) return;
      stats.refused++;
      if (stats.refused === 1) { console.warn('Co-op presence refused:', e && e.message); status('Your game state could not be sent: ' + ((e && e.message) || 'the room refused it') + '.'); }
    });
  }

  // ---------- peers ----------
  function infoFor(peer) {
    let i = infos.get(peer);
    if (!i) { i = { peer, isMe: false, role: null, name: 'Sailor', pal: 'islander', p: null, raw: null, recvAt: now(), firstAt: now(), conn: 'ok', inSession: false, v: 0, sent: 0, rg: 'home', ox: 0, oz: 0, away: false }; infos.set(peer, i); all.push(i); }
    return i;
  }
  function readPresence(i, raw) {
    i.raw = raw;
    const role = raw.role === 'host' || raw.role === 'guest' ? raw.role : null;
    i.role = role;
    i.name = cleanName(raw.name) || 'Sailor';
    i.pal = palOk(raw.pal) ? raw.pal : 'islander';
    i.sent = clampNum(raw.sent, 0, 1e15, 0);
    const p = sanitize(raw, 0);
    if (role !== 'host') delete p.w;   // only the host speaks for the world
    // their frame, and every place in it read in ours (task 4.1)
    const f = frameOf(p), [dx, dz] = frameOffset(f.ox, f.oz);
    i.rg = f.rg; i.ox = f.ox; i.oz = f.oz; i.away = f.rg !== myRg();
    moveWire(p, dx, dz);
    i.v = Number.isInteger(p.v) ? p.v : 1;
    i.p = mergeParts(p, i.p);
  }
  // Our origin moved (origin.js): what we hold of everyone else's presence, and our own queued requests, move with it.
  onShift((dx, dz) => {
    for (let k = 0; k < all.length; k++) if (all[k].p) moveWire(all[k].p, -dx, -dz);
    for (let k = 0; k < myReqs.length; k++) moveReq(myReqs[k], -dx, -dz);
  }, 'net');
  function processPeers(t) {
    const snap = room.peers();
    if (snap === lastSnapshot) return;
    lastSnapshot = snap;
    const seen = new Set();
    for (const pr of snap) {
      if (!pr || typeof pr.peer !== 'string') continue;
      if (pr.sameTab) { selfPeer = pr.peer; continue; }
      seen.add(pr.peer);
      const i = infoFor(pr.peer);
      const raw = pr.presence && typeof pr.presence === 'object' ? pr.presence : null;
      if (raw && raw !== i.raw) {
        readPresence(i, raw);
        i.recvAt = t;
        if (mode === 'host' && i.role === 'guest') heardSent.set(pr.peer, [i.sent, clockNow()]);
        if (i.inSession) emit('presence', i);
      }
    }
    for (let k = all.length - 1; k >= 0; k--) { const i = all[k]; if (i && !seen.has(i.peer)) dropPeer(i.peer, i, 'gone'); }
    // who can read parts; and whoever is new here gets everything once more
    let who = '', old = !all.length; for (let k = 0; k < all.length; k++) { who += all[k].peer + ' '; if (all[k].v < 2) old = true; }
    if (who !== company || old !== whole) { company = who; whole = old; packer.all(); dirty = true; }
  }
  function dropPeer(peer, i, why) {
    infos.delete(peer);
    const at = all.indexOf(i); if (at >= 0) all.splice(at, 1);
    if (mode === 'host') {
      const k = admitted.indexOf(peer);
      if (k >= 0) admitted.splice(k, 1);
      handled.delete(peer); heardSent.delete(peer); refused.delete(peer);
      dirty = true;
    }
    if (i.inSession) { i.inSession = false; i.conn = 'gone'; rebuildList(); emit('peerLeave', i); if (!(mode === 'guest' && peer === hostPeer)) leftStatus(i.name); }
    if (mode === 'guest' && peer === hostPeer) hostGone(why);
  }
  function rebuildList() {
    const arr = [];
    for (let k = 0; k < all.length; k++) if (all[k].inSession) arr.push(all[k]);
    list = Object.freeze(arr);
  }

  // Host: admit guests in order of arrival, up to MAX_PLAYERS in all; a second host on our code is resolved here too.
  function hostTick(t) {
    for (let ix = 0; ix < all.length; ix++) {
      const i = all[ix], peer = i.peer;
      if (i.role === 'host' && i.raw) {
        // two hosts on one code: the lowest peer id keeps it
        if (selfPeer && peer < selfPeer && t - hostAt < RACE_MS) { lostCodeRace(); return; }
        continue;
      }
      if (i.role !== 'guest') continue;
      if (!admitted.includes(peer) && !refused.has(peer)) {
        if (admitted.length < MAX_PLAYERS - 1) { admitted.push(peer); dirty = true; }
        else { refused.add(peer); dirty = true; }
      }
      if (admitted.includes(peer) && !i.inSession) { i.inSession = true; rebuildList(); emit('peerJoin', i); status(`${i.name} joined.`); }
      if (i.inSession) {
        // requests: once per id per peer, in order
        const reqs = i.raw && Array.isArray(i.raw.req) ? i.raw.req : null;
        if (reqs) {
          let last = handled.get(peer) || 0;
          const n = Math.min(reqs.length, MAX_REQ);
          for (let k = 0; k < n; k++) {
            const r = reqs[k];
            if (!r || typeof r !== 'object' || !Number.isInteger(r.id) || r.id <= last || r.id > last + 10000) continue;
            if (typeof r.k !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(r.k)) { last = r.id; continue; }
            last = r.id; handled.set(peer, last); dirty = true;
            const req = cleanReq(r);
            { const [dx, dz] = frameOffset(i.ox, i.oz); moveReq(req, dx, dz); }   // its places in our frame (task 4.1)
            for (const fn of reqHandlers) { try { fn(peer, req); } catch (e) { console.error(e); } }
          }
        }
      }
    }
  }
  function cleanReq(r) {
    const out = { id: r.id, k: r.k };
    let n = 0;
    for (const key in r) {
      if (key === 'id' || key === 'k' || !Object.prototype.hasOwnProperty.call(r, key) || ++n > 12) continue;
      const v = r[key];
      if (typeof v === 'number') out[key] = clampNum(v, -1e6, 1e6, 0);
      else if (typeof v === 'string') out[key] = v.replace(CTRL, '').slice(0, 64);
      else if (typeof v === 'boolean' || v === null) out[key] = v;
    }
    return out;
  }

  // Guest: follow the host (lowest peer id among hosts), learn who is in the session from its roster, read acks.
  function guestTick(t) {
    let h = null;
    for (let k = 0; k < all.length; k++) { const i = all[k]; if (i.role === 'host' && i.raw && (!h || i.peer < h.peer)) h = i; }
    if (!h) return;
    if (hostPeer && h.peer !== hostPeer && infos.has(hostPeer)) h = infos.get(hostPeer);
    hostPeer = h.peer; hostInfo = h;
    const w = h.p && h.p.w && typeof h.p.w === 'object' ? h.p.w : null;
    const ros = w && Array.isArray(w.ros) ? w.ros : EMPTY;
    const no = w && Array.isArray(w.no) ? w.no : EMPTY;
    if (joinWaiter) {
      if (selfPeer && ros.includes(selfPeer)) { const j = joinWaiter; joinWaiter = null; j({ ok: true }); }
      else if (selfPeer && no.includes(selfPeer)) { const j = joinWaiter; joinWaiter = null; j({ ok: false, reason: `This game is full (${MAX_PLAYERS} players).` }); }
      return;
    }
    // session membership: the host plus everyone on its roster
    let changed = false;
    for (let k = 0; k < all.length; k++) {
      const i = all[k];
      const should = i === h || (i.role === 'guest' && ros.includes(i.peer));
      if (should && !i.inSession) { i.inSession = true; changed = true; rebuildList(); emit('peerJoin', i); if (i !== h) status(`${i.name} joined.`); }
      else if (!should && i.inSession) { i.inSession = false; changed = true; rebuildList(); emit('peerLeave', i); leftStatus(i.name); }
    }
    if (changed) rebuildList();
    // acks
    if (w && Array.isArray(w.ack) && selfPeer) {
      for (let x = 0; x < w.ack.length; x++) {
        const a = w.ack[x];
        if (Array.isArray(a) && a[0] === selfPeer && Number.isInteger(a[1])) {
          let k = 0; while (k < myReqs.length && myReqs[k].id <= a[1]) k++;
          if (k) { myReqs.splice(0, k); dirty = true; }
        }
      }
    }
    // clock: NTP-style from our own `sent` echoed back by the host
    // (read from the raw presence: the generic sanitizer clamps numbers to 1e6, too small for clock times)
    const rw = h.raw && h.raw.w && typeof h.raw.w === 'object' ? h.raw.w : null;
    if (rw && Array.isArray(rw.tp) && selfPeer && h.recvAt === t) {
      for (let x = 0, n = Math.min(rw.tp.length, 8); x < n; x++) {
        const e = rw.tp[x];
        if (!Array.isArray(e) || e[0] !== selfPeer) continue;
        const t0 = clampNum(e[1], 0, 1e15), t1 = clampNum(e[2], 0, 1e15), t2 = h.sent, t3 = clockNow();
        if (!t0 || !t1 || !t2) break;
        const rtt = (t3 - t0) - (t2 - t1);
        if (rtt < 0 || rtt > 20000) break;
        const off = ((t1 - t0) + (t2 - t3)) / 2;
        // keep the tightest recent sample; let it age so a changed path is picked up
        if (rtt <= bestRtt || t - bestAt > 10000) { bestRtt = rtt; bestAt = t; net.clockOffset = Math.round(off); }
        net.rtt = Math.round(net.rtt ? net.rtt * 0.8 + rtt * 0.2 : rtt);
        break;
      }
    }
  }
  function hostGone(why) {
    if (mode !== 'guest') return;
    const name = hostInfo ? hostInfo.name : 'The host';
    teardown();
    setMode('solo');
    emit('hostLeft', { why, name });
    status(why === 'lost' ? "Connection lost. You're sailing on your own now." : "The host left. You're sailing on your own now.");
  }
  function lostCodeRace() {
    const c = code;
    teardown(); setMode('solo');
    status(`Another game started with code ${c} at the same moment. Host again to get a new code.`);
  }

  // ---------- the pump: publish, liveness, timeouts (from update() and a 20 Hz timer) ----------
  let lastPump = -1e9;
  function pump() {
    const t = now();
    if (t - lastPump < 25) return;
    lastPump = t;
    if (!room) return;
    processPeers(t);
    if (!room) return;   // the host may have just gone
    // own connection
    const c = room.connected();
    if (c !== conn) {
      conn = c; emit('connection', c);
      if (!c) { connDownAt = t; lostShown = false; }
      else {
        if (lostShown) status('Connected again.');
        for (let k = 0; k < all.length; k++) all[k].recvAt = t;   // grace after a reconnect
      }
    }
    if (!conn) {
      if (!lostShown && t - connDownAt > LOST_AFTER && mode !== 'solo') { lostShown = true; status('Connection lost, trying again.'); }
      if (t - connDownAt > GIVE_UP_AFTER && mode === 'guest') { hostGone('lost'); }
      else if (t - connDownAt > GIVE_UP_AFTER && mode === 'host') { teardown(); setMode('solo'); status("Connection lost. You're sailing on your own now."); }
      return;
    }
    { const rg = myRg(); for (let k = 0; k < all.length; k++) all[k].away = all[k].rg !== rg; }   // we may have crossed
    if (mode === 'host') hostTick(t);
    else if (mode === 'guest') guestTick(t);
    if (!room) return;   // a tick can end the session
    // silent peers and a silent host
    for (let k = all.length - 1; k >= 0; k--) {
      const i = all[k], peer = i.peer;
      if (!i) continue;
      const age = t - i.recvAt;
      const cs = age > 4000 ? 'lost' : age > 1500 ? 'slow' : 'ok';
      if (cs !== i.conn) i.conn = cs;
      if (mode === 'guest' && peer === hostPeer && !joinWaiter && age > HOST_SILENT) { hostGone('silent'); return; }
      if (age > PEER_TIMEOUT) dropPeer(peer, i, 'silent');
      if (!room) return;
    }
    if (mode === 'guest' && hostPeer && !joinWaiter && !infos.has(hostPeer)) { hostGone('gone'); return; }
    // requests made on the host itself (or in solo) go straight to the handlers
    if (localReqs.length) dispatchLocal();
    while (leftLater.length && t >= leftLater[0][0]) status(`${leftLater.shift()[1]} left.`);
    if (t >= nextPub && (dirty || t - lastPub >= IDLE_PUBLISH_MS)) { nextPub = t - nextPub > PUBLISH_MS ? t + PUBLISH_MS : nextPub + PUBLISH_MS; publish(t); }
  }
  function dispatchLocal() {
    const me = selfPeer || 'self';
    while (localReqs.length) { const r = localReqs.shift(); for (const fn of reqHandlers) { try { fn(me, r); } catch (e) { console.error(e); } } }
  }
  setInterval(() => { pump(); if (!room && localReqs.length) dispatchLocal(); }, 50);
  function update() { pump(); }

  // ---------- requests ----------
  function request(kind, args) {
    const id = ++reqSeq;
    const r = Object.assign({}, args || {}, { id, k: String(kind) });
    if (mode === 'guest') {
      if (myReqs.length >= MAX_REQ) { status(REQ_FULL); return 0; }   // the host has not answered the last ones: this one does not go
      myReqs.push(cleanReq(r));
      dirty = true;
    } else localReqs.push(cleanReq(r));
    return id;
  }

  // ---------- sessions ----------
  async function openRoom(c, role) {
    room = await transport.join('tw-' + c.toLowerCase(), { role });
    lastSnapshot = null; conn = room.connected(); connDownAt = now(); lostShown = false;
    unPeers = room.onPeers(() => pump());
    unConn = room.onConnection(() => pump());
  }
  function teardown() {
    const r = room;
    room = null; code = null; hostPeer = null; hostInfo = null; lastSnapshot = null;
    if (unPeers) unPeers(); if (unConn) unConn(); unPeers = unConn = null;
    const leaving = all.filter((i) => i.inSession);
    infos.clear(); all.length = 0; list = Object.freeze([]);
    admitted.length = 0; refused.clear(); handled.clear(); heardSent.clear(); myReqs.length = 0;
    net.clockOffset = 0; net.rtt = 0; bestRtt = Infinity; leftLater.length = 0;
    for (const k of ['role', 'w', 'req', 'in']) delete own[k];
    for (const i of leaving) { i.inSession = false; emit('peerLeave', i); }
    sentKeys = []; packer.reset(); company = ''; whole = true;
    if (r) r.leave().catch(() => {});
  }
  function identity(opts) {
    myName = cleanName(opts && opts.name) || 'Sailor';
    myPal = palOk(opts && opts.pal) ? opts.pal : 'islander';
    own.name = myName; own.pal = myPal;
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function host(opts = {}) {
    await net.ready;
    if (!transport) return { ok: false, code: null, reason: 'Co-op is not available on this page.' };
    if (mode !== 'solo') return { ok: false, code: null, reason: mode === 'host' ? 'You are already hosting a game.' : 'Leave the game you are in first.' };
    identity(opts);
    for (let attempt = 0; attempt < 4; attempt++) {
      const forced = attempt === 0 && typeof opts._code === 'string' ? normalizeCode(opts._code) : '';   // tests only
      const c = forced && validCode(forced) ? forced : makeCode();
      try { await openRoom(c, 'host'); } catch (e) {
        teardown();
        return { ok: false, code: null, reason: `The game could not be opened (${(e && (e.code || e.message)) || 'unknown error'}). Try again in a moment.` };
      }
      code = c;
      // is somebody already hosting on this code? late joiners get current presence within a moment
      own.role = 'guest-probe'; dirty = true; mode = 'probe';
      const until = now() + HOST_PROBE;
      let taken = false;
      while (now() < until) {
        await wait(100);
        processPeers(now());
        for (let k = 0; k < all.length; k++) if (all[k].role === 'host') taken = true;
        if (taken) break;
      }
      mode = 'solo';
      if (taken) { teardown(); continue; }
      own.role = 'host'; dirty = true; hostPeer = selfPeer; hostAt = now();
      setMode('host');
      pump();
      return { ok: true, code: c, reason: '' };
    }
    return { ok: false, code: null, reason: 'Could not find a free game code. Try again in a moment.' };
  }

  async function join(rawCode, opts = {}) {
    await net.ready;
    const c = normalizeCode(rawCode);
    if (!transport) return { ok: false, reason: 'Co-op is not available on this page.' };
    if (mode !== 'solo') return { ok: false, reason: mode === 'host' ? 'Stop hosting before you join another game.' : 'You are already in a game.' };
    if (!c) return { ok: false, reason: 'Type the 4-letter code your friend sees on their screen.' };
    if (!validCode(c)) return { ok: false, reason: `${c.slice(0, 8)} is not a game code. Codes have 4 letters and digits, like K7QF.` };
    identity(opts);
    try { await openRoom(c, 'guest'); } catch (e) {
      teardown();
      if (e && e.code === 'not_found' && e.message) return { ok: false, reason: e.message };   // Steam: join by invite
      return { ok: false, reason: `Could not reach the game (${(e && (e.code || e.message)) || 'unknown error'}). Try again in a moment.` };
    }
    code = c;
    own.role = 'guest'; dirty = true;
    mode = 'guest';   // quietly: 'mode' fires once we are admitted
    const res = await new Promise((resolve) => {
      joinWaiter = resolve;
      setTimeout(() => {
        if (joinWaiter !== resolve) return;
        joinWaiter = null;
        resolve(hostPeer ? { ok: false, reason: `The game with code ${c} did not let you in. Try again in a moment.` }
          : { ok: false, reason: `No game with code ${c} is running. Check the code with your friend.` });
      }, JOIN_WAIT);
      pump();
    });
    if (!res.ok) { mode = 'solo'; teardown(); return res; }
    mode = 'solo'; setMode('guest');
    for (let k = 0; k < all.length; k++) all[k].recvAt = now();
    pump();
    return res;
  }

  function leave() {
    if (!room && mode === 'solo') return;
    teardown(); setMode('solo');
  }
  function hostPresence() {
    if (mode === 'host') return own;
    return hostInfo && mode === 'guest' ? hostInfo.p : null;
  }

  return net;
}
