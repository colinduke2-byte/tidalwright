// Tidewright co-op: the shared boat and its crew jobs. Contract: docs/PHASE2.md.
//
// const crew = createCrew({ net, boat, player, ocean, world, state, w?, palette?, loneHelmAutoTrim? });
// crew.update(dt, t, { keys, pressed })   once per frame, INSTEAD of the `boat.crewed = ...; boat.update(...)` block and
//                                         BEFORE player.update. It runs the boat: sailed here (solo, host) or drawn from the
//                                         host's snapshots (guest).
// crew.mySeat        'helm' | 'sails' | 'deck1'..'deck3' | 'deck' | a station (below) | null: where this player is aboard
//                    (publish it as pl.seat)
// crew.seatOf(peer)  the seat the host has that peer in, or null;  crew.seats = { helm, sails, deck1, deck2, deck3,
//                    m1, m2, m3, head, look, rod } -> peer | null
// crew.stations()    the stations of the boat that is drawn: ['helm', 'sails'] on the sloop (or under a host that predates
//                    stations), plus one per sail group of the rig ('m1', 'm2', 'm3', 'head') and 'look', 'rod' on bigger boats
// crew.stationHint(K, act) -> '' or the HUD line for the station this player holds (index.html adds the common keys)
// crew.prompt        what E does aboard right now (the same text is put in player.prompt)
// crew.boatInput     { rudder, trim }: what this page steers and trims with this frame
// crew.yawDelta      how far the boat turned this frame, rad (to turn an on-foot camera with her in mode 'crew')
// crew.placeOf(peer, outVec3) -> bool   world position of a remote player this module draws (for a name tag)
//
// Stations (crew stations, the cutter and the schooners; agent CREW). The sail groups of shipyard.js's sail plan are seats:
// 'm1', 'm2', 'm3' the sheets of the second, third and fourth mast (the barque's fore is 'm3'), 'head' the headsails. W/S at one trims that group's sheet, R reefs it.
// 'sails' is then the sheet of masts[0] (the sail ocean.js sails: Mainsail, or the Mizzen of the three-master); R there
// reefs it and every group nobody is working. 'look' stands at the bow: the lookout's report, Q calls it to everyone.
// 'rod' stands at the stern rail with the rod out; when a fish takes it everyone hears. Seated stations (sheets) use
// player.mode 'helm' at the station's place; 'look' and 'rod' use mode 'crew', held at the spot (E leaves them).
// The helm's G choice of sail group (shipyard.js plan.select) rides to the host as in.sel, so a guest at the helm trims the
// group it chose; a group somebody works is theirs alone.
//
// Seats. 'helm' steers (and trims while nobody holds 'sails'; the sheet then also trims itself, so one sailor is enough).
// 'sails' trims the sheet with W/S. 'deck1'..'deck3' are places to stand; someone on deck walks freely (player.mode 'crew').
// player.mode 'helm' means seated at a station (helm or sails, crew.mySeat says which), so the boat camera, the dive view and
// the sail hint work for both. E at a seat leaves it, E beside a free seat takes it, E away from the seats goes over the side.
//
// Authority. The host sails the boat and is the judge of seats: guests ask with net.request('seat', { seat }) and
// net.request('leaveSeat'); first claim wins; a seat frees when its holder leaves the game or stops sending input.
// Presence written here:   in: { seat, rudder, trim, seq, sel? }     guest at the helm or a sheet -> host (sel: helm's group)
//                          cr: { s: seat, x, z, f, st?, b? }         everyone aboard: seat and place on deck in BOAT space
//                              b: [x, y, z, f] while below in the cabin, where they stand there (x, z, f stay at the hatch for older games)
//                          w.boat (host): { t, x, z, xr, zr, h, hq, spd, sheet, hoist, boom, heel, yr, rud, rf, an, kk,
//                                           crew: { helm, sails, deck1..3, m1, m2, m3, head, look, rod },
//                                           cv, sq, aw, as, sp?, cl? }  (peer ids are values, never keys)
//   t = host boat clock, ms modulo 600000. net.js rounds numbers to 2 decimals, so the precise parts ride as integers:
//   xr/zr = the rest of x/z in 0.1 mm, hq = heading in 0.0001 rad, yr = yaw rate in 0.0001 rad/s.
//   Per-sail state (agent CREW): cv = 2 (this host has stations), sq = main sheet in mrad, aw = apparent wind angle in mrad
//   and as = its speed (so the guest swings every boom exactly as the host's), sp = [off, reef, off, reef, ...] one pair
//   per sail group of the plan (off = that group's sheet relative to the main sheet, mrad). cl = { i, p, x, z, w } the
//   last lookout call. A guest at a station that an old client does not know publishes cr.s = 'deck' and the station in
//   cr.st: an old client then draws it standing at that place. Old hosts send none of these: guests fall back to the
//   main reef for every group (as before) and offer only the helm and the sails.
// Guests draw the boat 120 ms in the past, between two snapshots, and run ahead of the newest one for at most 250 ms.
//
// Drawing rule shared with remote-players.js: a remote player whose presence has a seat (`cr.s`, the same value as
// `pl.seat`) is drawn HERE, as a child of the boat, and remote-players.js hides its avatar for them.
//
// Room aboard (Phase 12 task 3.3). boat.carries = { n, name } | null (shipyard.js sets it from TIERS[tier].carries): a boat that
// takes only n people (the reef outrigger takes two). The host then gives a place to n players at most, counting itself when
// aboard; one more is refused politely (roomText), and one who stands on her deck without a place (Join the fleet, or a boat
// changed under a crew larger than she takes: the host lets the last places go) goes over the side beside her. null, as on every boat before her: as many as she has places, exactly as before.
// Solo (no net, or net.mode 'solo'): update() does exactly what index.html did in Demo 1 and nothing else.
import * as THREE from 'three';
import { buildCharacter, PALETTES } from './character.js';
import { WEAR, dress, undress } from './coldwear.js';
import { createStationDriver, boatRail } from './crew-stations.js';   // people aboard run the animator at their station (Phase 9, A3)
import { makeToonMaterial, PALETTE } from './shared.js';
import { RIG, headSheetLead } from './ship.js';
import { isLookCode, rigOptsFor } from './looks-char.js';
import { held } from './controls-settings.js';   // the player's chosen keys
import { ownBoatRecord, boatAfterSession } from './coopboat-rules.js';   // Phase 14: a guest's own boat when the session ends
import { worldId } from './region.js';
import { helmLean, tillerHold, tillerLean, wheelGrips, WHEEL_ROOT_Y } from './helmseats.js';
import { deckAt, tab } from './partboxes.js';   // the walked height across a catamaran's hulls
import { DECKROD, deckBend, bendDeckRod } from './friendrod.js';   // a friend's rod bends to his fish
import { setSloopDeck } from './ladders.js';   // boarding ladders: the sloop's deck to plan on
import { onShift, shiftXZ, shiftArray, ORIGIN } from './origin.js';   // Phase 11: the moving origin (places here are local metres)   // a friend at the helm sits on the same seat and leans as the local helmsman does

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapPi = (a) => a - TAU * Math.round(a / TAU);
const num = (v, lo, hi, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const r2 = (v) => Math.round(v * 100) / 100;

export const SEATS = ['helm', 'sails', 'deck1', 'deck2', 'deck3', 'm1', 'm2', 'm3', 'head', 'look', 'rod'];
const DECKS = ['deck1', 'deck2', 'deck3'];
const SHEETS = new Set(['sails', 'm1', 'm2', 'm3', 'head']);           // seated at a sheet (player.mode 'helm')
const SEATED = new Set(['helm', 'sails', 'm1', 'm2', 'm3', 'head']);   // stations sat at in player.mode 'helm'
const PINNED = new Set(['look', 'rod']);                         // stations stood at in player.mode 'crew', held in place
const OLD_SEATS = new Set(['helm', 'sails', 'deck1', 'deck2', 'deck3']);   // what a client from before stations knows
const CREW_V = 2, NG = 4;
const HELM = { x: 0, z: -2.15 }, SAILS = { x: 0, z: -1.05 }, STAND = { x: 0, z: -1.6 };
const SAILS_SPOT = { x: 0.55, z: -1.05 };   // where E offers the sails seat: the seat itself is on the thwart at x 0, which is the companionway's hatch zone   // boat space: +x port, +z bow
const BESIDE = { x: 0.45, z: -1.95 };    // where E at the helm stands you up: in the cockpit beside the tiller (still within reach of it)
const SPOTS = { deck1: { x: 0, z: 2.5, f: 0 }, deck2: { x: 0.8, z: 0.9, f: Math.PI / 2 }, deck3: { x: -0.8, z: 0.9, f: -Math.PI / 2 } };
const SEAT_REACH = 0.75;                 // how close to a seat E takes it, m
const NET_REST = 6;   // s of standing still on the catamaran's netting before you lie down on it
const DECK_WALK = 1.7, DECK_ACC = 14;    // walking on deck: m/s, m/s^2
const INTERP_DELAY = 0.12, EXTRAP_MAX = 0.4, T_WRAP = 600000, NBUF = 32, NOFF = 40;
const INPUT_STALE = 1.5, SEAT_STALE = 6, REQ_TIMEOUT = 2.5;

// The deck of the hull in ocean.js (stations, deck height, half width of the deck).
const DZ = [-3.3, -2.6, -1.5, 0, 1.4, 2.5, 3.2, 3.7], DY = [0.67, 0.64, 0.61, 0.63, 0.70, 0.80, 0.88, 0.95];
const DW = [0.752, 0.921, 1.072, 1.128, 0.959, 0.602, 0.282, 0.019];
let DECK = null;   // a bigger hull's deck from shipyard.js ({ Z, Y, W, zmin, zmax, boxes }); null = the sloop above
export function setDeck(d) { DECK = d || null; }
/** The box around every place on this deck a friend's message may name (boat space): { x, z0, z1 }. Wide decks and the boarding
 *  platform are in it, a damaged message is not. */
const _box = { d: undefined, on: null, x: 2, z0: -3.4, z1: 14 };
export function deckBox() {
  const D = DECK; if (_box.d === D && _box.on === (D && D.swimOn)) return _box;
  _box.d = D; _box.on = D && D.swimOn; _box.x = 2; _box.z0 = -3.4; _box.z1 = 14;
  if (D) {
    _box.x = Math.max(...D.W) + 0.3; _box.z0 = D.zmin - 0.8; _box.z1 = D.zmax + 0.8;
    if (D.swim && D.swim.walk) for (const r of D.swim.walk) { _box.x = Math.max(_box.x, -r[0], r[1]); _box.z0 = Math.min(_box.z0, r[2]); }
  }
  return _box;
}
function deckOf(z, arr) {
  const Z = DECK ? DECK.Z : DZ;
  if (DECK) arr = arr === DY ? DECK.Y : DECK.W;
  if (z <= Z[0]) return arr[0];
  for (let i = 1; i < Z.length; i++) if (z <= Z[i]) return lerp(arr[i - 1], arr[i], (z - Z[i - 1]) / (Z[i] - Z[i - 1]));
  return arr[arr.length - 1];
}
export const deckY = (z, x) => (DECK && (DECK.hulls || DECK.rise) && x !== undefined ? deckAt(DECK, x, z) : deckOf(z, DY));   // x: on the catamaran, her hull decks stand higher than her bridge deck (ship.js catDeck)
const CABIN = { x: 0.725, z0: -0.5, z1: 1.75 };   // cabin and mast, with a foot of margin
export const SLOOP_DECK = { Z: DZ, Y: DY, W: DW, zmin: -2.6, zmax: 3.0, boxes: [CABIN] };   // the sloop's deck as a record like shipyard.js's
setSloopDeck(SLOOP_DECK);   // ladders.js plans her boarding on it
// Keep a point on the walkable deck: inside the rail, outside the cabin.
export function constrain(p) {
  if (DECK && DECK.swimOn && p.z < DECK.zmin) {   // aft of the walked deck: past her bench, through the gap in the stern rail and down onto her boarding platform (deck.swim.walk: the open floor there)
    let bd = p.z > DECK.zmin - 0.5 ? DECK.zmin - p.z : Infinity, bx = p.x, bz = DECK.zmin; const R = DECK.swim.walk;
    for (let i = 0; i < R.length; i++) { const r = R[i], x = clamp(p.x, r[0], r[1]), z = clamp(p.z, r[2], r[3]), d = Math.hypot(x - p.x, z - p.z); if (d < bd - 1e-9) { bd = d; bx = x; bz = z; } }
    p.x = bx; p.z = bz; if (bz < DECK.zmin) return p;
  }
  p.z = clamp(p.z, DECK ? DECK.zmin : -2.6, DECK ? DECK.zmax : 3.0);
  for (let i = 0, n = DECK ? DECK.boxes.length : 1; i < n; i++) {
    const B = DECK ? DECK.boxes[i] : CABIN;
    if (B.cx !== undefined) {   // Phase 14: a box off the middle line (the barque's binnacle): { cx, hx, z0, z1 }, out by the nearest edge
      if (!(Math.abs(p.x - B.cx) < B.hx && p.z > B.z0 && p.z < B.z1)) continue;
      const e = [[B.hx - (p.x - B.cx), 0], [B.hx + (p.x - B.cx), 1], [p.z - B.z0, 2], [B.z1 - p.z, 3]].sort((a, b) => a[0] - b[0])[0][1];
      if (e === 0) p.x = B.cx + B.hx; else if (e === 1) p.x = B.cx - B.hx; else if (e === 2) p.z = B.z0; else p.z = B.z1;
      continue;
    }
    if (!(Math.abs(p.x) < B.x && p.z > B.z0 && p.z < B.z1)) continue;
    const dx = B.x - Math.abs(p.x), da = p.z - B.z0, df = B.z1 - p.z;
    if (dx <= da && dx <= df) p.x = (p.x >= 0 ? 1 : -1) * B.x; else if (da <= df) p.z = B.z0; else p.z = B.z1;
  }
  const w = Math.max(0.05, deckOf(p.z, DW) - 0.1);
  p.x = clamp(p.x, -w, w);
  return p;
}

// The seat of this deck you are standing at (deck.seats: ship.js catDeck; any boat's deck may carry a list), or null; and where it seats you:
// out = { x, y, z (feet, boat space), seat (its height over them), f }.
export function seatAt(D, x, z) {
  const L = D && D.seats; if (!L) return null;
  for (let i = 0; i < L.length; i++) { const Z = L[i].zone; if (x > Z[0] && x < Z[1] && z > Z[2] && z < Z[3]) return L[i]; }
  return null;
}
export function seatSpot(D, s, x, z, out) {
  const Z = s.zone, i = s.in || 0; let top = s.top;
  out.z = s.at[1] ?? clamp(z, Z[2] + i, Z[3] - i); out.f = s.f;
  if (s.at[0] === 'hull') { const sx = x < 0 ? -1 : 1; out.x = sx * (tab(D.Z, D.hulls.X, out.z) + 0.06); top = tab(D.Z, D.hulls.Y, out.z) + 0.05; }   // (her toe rail)
  else out.x = s.at[0] ?? clamp(x, Z[0] + i, Z[1] - i);
  if (top == null) top = deckAt(D, out.x, out.z);
  out.y = deckAt(D, out.x + 0.45 * Math.sin(s.f), out.z + 0.45 * Math.cos(s.f)) + (s.foot || 0); out.seat = top - out.y;
  return out;
}

// Would a shaft carried at the hip, point up and forward, run into something on deck? From (x, z) facing f (boat space), feet at y: along it from the butt to the point.
const SHAFT = [-0.65, -0.35, 0.3, 0.6, 0.9, 1.2, 1.5];
const GUN = [0.2, 0.45, 0.7, 0.95];   // (a speargun is carried muzzle down and is shorter)
function shaftFouls(x, z, f, y, gun) {
  const s = Math.sin(f), c = Math.cos(f), px = x - 0.25 * c, pz = z + 0.25 * s, B = DECK ? DECK.boxes : SLOOP_DECK.boxes;   // (the right hand is on the -x side of the body)
  for (const d of gun ? GUN : SHAFT) {
    const qx = px + s * d, qz = pz + c * d, qy = y + 0.8 + (gun ? -0.34 : 0.85) * d;
    if (gun && Math.abs(qx) > deckOf(qz, DW) + 0.05) return true;   // (the rail: the muzzle hangs lower than its top)
    for (const b of B) if (Math.abs(qx - (b.cx || 0)) < (b.hx ?? b.x) && qz > b.z0 && qz < b.z1 && qy < (b.top ?? y + 1.2) + 0.1) return true;
  }
  return false;
}

// Where a station is, in boat space, on the rig of tier `tier`: { x, z, f } (f = facing in boat space, 0 = to the bow).
// Sheets of a mast: on its port side just aft of it; headsails: forward of the foremast; lookout: the bow; rod: the
// starboard quarter, facing aft. Kept on the walkable deck (constrain), so it is right for every hull.
function stationSpot(id, tier, out, hs = -1) {   // hs: -1..1, which side the headsail station stands on (crew follows the tack)
  const G = RIG[tier] || RIG[0];
  out.f = 0;
  if (id === 'helm') { out.x = HELM.x; out.z = HELM.z; return out; }
  if (id === 'sails') { out.x = SAILS_SPOT.x; out.z = SAILS_SPOT.z; return out; }   // beside the companionway, not in it (cabins.js: E there goes below)
  if (id === 'm1' || id === 'm2' || id === 'm3') { const m = G.masts[Math.min(G.masts.length - 1, +id[1])]; out.x = 0.75; out.z = m.z - 0.55; out.f = Math.PI; }
  else if (id === 'head') {   // at the staysail's sheet lead on the leeward side (x follows the tack), so the sheet runs ahead of the hands
    const L = headSheetLead(tier, 0);
    if (L) { out.x = hs * (L.x - 0.15); out.z = L.z + 0.1; } else { const m = G.masts[G.masts.length - 1]; out.x = hs * 0.75; out.z = m.z + 0.7; }
  }
  else if (id === 'look') { out.x = 0; out.z = DECK ? DECK.zmax - 0.1 : 3.0; }
  else if (id === 'rod') { out.x = -0.65; out.z = -2.35; out.f = Math.PI; }
  else { const d = SPOTS[id] || STAND; out.x = d.x; out.z = d.z; out.f = d.f || 0; return out; }
  return constrain(out);
}

// Where the rescued crew stand aboard (villagers.js updateAboard): { look, sails, helm, 0..3 } in boat space, each the nearest
// clear place on this hull's own deck to where it is wanted: a pace from cabins, masts, gear and one another, out of the
// companionway and off the wheel. Worked out once for each deck record.
const MATE_WANT = { sails: [-0.55, -1.1], helm: [0.6, -2.3], 0: [0.75, 0.9], 1: [-0.75, 0.9], 2: [0, 2.3], 3: [0.55, -0.35] };
let _mateDeck, _mates = null;
export function mateSpots() {
  if (_mates && _mateDeck === DECK) return _mates;
  _mateDeck = DECK; const D = DECK || SLOOP_DECK, k = D.zmax / SLOOP_DECK.zmax, q = { x: 0, z: 0 }, door = D.boxes[0];
  const keep = [{ x: HELM.x, z: HELM.z, r: 0.6 }]; if (door && door.cx === undefined) keep.push({ x: 0, z: door.z0 - 0.3, r: 0.5 });
  const T = D.trampoline, net = (x, z) => T && z > T.start - 0.2 && z < T.end + 0.2 && Math.abs(x) < D.hulls.X[Math.min(D.Z.length - 1, Math.max(0, D.Z.findIndex((v) => v >= z)))] + 0.2;
  const step = (x, z) => T && Math.abs(deckAt(D, x + 0.2, z) - deckAt(D, x - 0.2, z)) > 0.06;   // (astride the edge of her hull deck)
  const open = (x, z) => { q.x = x; q.z = z; constrain(q); return Math.abs(q.x - x) < 1e-6 && Math.abs(q.z - z) < 1e-6; };
  const clear = (x, z, m, near) => open(x, z) && open(x + m, z) && open(x - m, z) && open(x, z + m) && open(x, z - m) && !net(x, z) && !step(x, z) && keep.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r * near);
  const out = {}; q.x = 0; q.z = D.zmax - 0.1; constrain(q); out.look = { x: q.x, z: q.z }; keep.push({ x: q.x, z: q.z, r: 0.8 });
  for (const id of ['helm', 'sails', 0, 1, 2, 3]) {
    const [wx, z0] = MATE_WANT[id], wz = z0 > 0 ? z0 * k : z0; let best = null;   // (the cockpit is in the same place on every hull; the foredeck grows with her)
    for (const [m, near] of [[0.25, 1], [0.12, 1], [0, 1], [0, 0.5], [0, 0]]) {   // (an open boat is small: they stand closer)
      let bd = 1e9;
      for (let z = D.zmin; z <= D.zmax; z += 0.1) for (let x = wx - 6; x <= wx + 6; x += 0.1) { const d = Math.hypot(x - wx, z - wz); if (d < bd && clear(x, z, m, near)) { bd = d; best = { x, z }; } }
      if (best) break;
    }
    if (!best) { q.x = wx; q.z = wz; constrain(q); best = { x: q.x, z: q.z }; }
    out[id] = best; keep.push({ x: best.x, z: best.z, r: 0.7 });
  }
  return (_mates = out);
}

const NUM_WORDS = ['no one', 'one', 'two', 'three', 'four'];
/** What a player hears when a boat with a limit (boat.carries { n, name }) has no room left for them (task 3.3). */
export function roomText(c) {
  const n = c && c.n > 0 ? c.n : 0, name = c && c.name ? String(c.name).toLowerCase() : 'boat';
  return `The ${name} takes ${NUM_WORDS[n] || n}, and ${n === 1 ? 'that place is' : n === 2 ? 'both places are' : 'every place is'} taken. There is no room aboard for you.`;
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
  const seats = { helm: null, sails: null, deck1: null, deck2: null, deck3: null, m1: null, m2: null, m3: null, head: null, look: null, rod: null };   // host: the truth; guest: the host's last word
  const my = { seat: null, want: null, lx: STAND.x, lz: STAND.z, vx: 0, vz: 0, hPrev: NaN, pend: null, boarding: false, retryAt: 0, reefAt: -99 };
  const boatInput = { rudder: 0, trim: 0, mainOnly: false }, applied = { rudder: 0, trim: 0, sel: -1 };
  const W = w || {};
  const snap = { t: 0, x: 0, z: 0, xr: 0, zr: 0, h: 0, hq: 0, spd: 0, sheet: 0, hoist: 1, boom: 0, heel: 0, yr: 0, rud: 0, rf: 0, an: 0, kk: 0, crew: seats,
    cv: CREW_V, sq: 0, aw: 0, as: 0, sp: undefined, cl: undefined };
  const inMsg = { seat: 'helm', rudder: 0, trim: 0, seq: 0, sel: undefined }, crMsg = { s: null, x: 0, z: 0, f: 0, st: undefined, b: undefined }, below = [0, 0, 0, 0];
  const pW = { w: W }, pIn = { in: inMsg }, pCr = { cr: crMsg }, pNoIn = { in: null }, pNoCr = { cr: null };   // reused patches: nothing allocated per frame
  let sentIn = false, sentCr = false;
  const ins = new Map();   // host: peer -> { seq, at } for input staleness
  const _v = new THREE.Vector3(), _p = { x: 0, z: 0 }, _seat = { x: 0, y: 0, z: 0, seat: 0, f: 0 }, _s = { x: 0, z: 0, f: 0 }, _s2 = { x: 0, z: 0, f: 0 };
  let hostCv = 0;                     // guest: the host's crew version (2 = it knows stations and sends every sail); 0 = older
  const hands = [false, false, false, false], gTrim = [0, 0, 0, 0], spArr = [];
  let myTrim = 0;                     // what my own hands do to my sheet this frame (-1..1), for my stand-in's pose

  // ───────── stations of the boat that is drawn ─────────
  const planOf = () => boat.plan || null;   // shipyard.js: the sail plan of a bigger rig (null on the sloop)
  const tierOf = () => { const pl = planOf(); return pl && pl.tier > 0 ? pl.tier : 0; };
  let stKey = '', stList = ['helm', 'sails'];
  function stations() {
    const pl = planOf(), tier = tierOf(), ok = tier > 0 && !RIG[tier].small && (mode !== 'guest' || hostCv >= CREW_V);   // (every decked keelboat; the dinghy and the skiff have one sail and one sheet)
    const key = ok ? tier + ':' + pl.groups.length : '0';
    if (key !== stKey) { stKey = key; stList = ok ? ['helm', 'sails', ...pl.groups.map((g) => g.id), 'look', 'rod'] : ['helm', 'sails']; }
    return stList;
  }
  const isStation = (id) => stations().includes(id);
  const groupIx = (id) => { const pl = planOf(); if (!pl) return -1; for (let i = 0; i < pl.groups.length; i++) if (pl.groups[i].id === id) return i; return -1; };
  // The headsail station stands on the leeward side, where the sheet is drawn (ship.js: lead on the side -sign(awa)). When the boat
  // tacks with a player at it, they walk across the foredeck (about 1.5 s) instead of jumping; with nobody there it just follows.
  let leeSide = -1, headHs = -1;
  const spotOf = (id, out = _s) => stationSpot(id, tierOf(), out, headHs);
  function followTack(dt) {
    const aw = boat.awa; if (Number.isFinite(aw) && Math.abs(aw) > 0.2) leeSide = aw >= 0 ? -1 : 1;   // (a dead run or head to wind keeps the last side)
    if (my.seat === 'head' && player.mode === 'helm' && !my.pend) { const k = dt * 1.3; headHs += Math.max(-k, Math.min(k, leeSide - headHs)); }
    else headHs = leeSide;
  }
  // 'the helm', 'the sails' (sloop, or a host without stations: one sheet works them all), 'the mainsail', 'the foresail',
  // 'the headsails', 'the lookout', 'the stern rod'
  function label(id) {
    if (id === 'helm') return 'the helm';
    if (id === 'look') return 'the lookout';
    if (id === 'rod') return 'the stern rod';
    const pl = planOf();
    if (id === 'sails') return pl && stations().length > 2 ? 'the ' + pl.names[0].toLowerCase() : 'the sails';
    const gi = groupIx(id);
    return gi >= 0 ? 'the ' + pl.groups[gi].name.toLowerCase() : 'the sails';
  }
  function takeText(id) { return id === 'helm' ? 'E take the helm' : id === 'look' ? 'E take the lookout' : id === 'rod' ? 'E fish from the stern' : `E trim ${label(id)}`; }
  function takenText(id, holder) {
    const n = holder ? nameOf(holder) : 'Someone else';
    return id === 'helm' ? `${n} has the helm` : id === 'look' ? `${n} is on the lookout` : id === 'rod' ? `${n} has the stern rod` : `${n} is trimming ${label(id)}`;
  }

  // ───────── seats: the host's book ─────────
  function anyAboard() { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]]) return true; return false; }
  function seatOf(peer) { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]] === peer) return SEATS[i]; return null; }
  function release(peer) { for (let i = 0; i < SEATS.length; i++) if (seats[SEATS[i]] === peer) seats[SEATS[i]] = null; }
  // Room aboard (task 3.3): the players who hold a place, and whether a boat with a limit (boat.carries) has none left for peer.
  function aboardCount() { const seen = []; for (let i = 0; i < SEATS.length; i++) { const p = seats[SEATS[i]]; if (p && !seen.includes(p)) seen.push(p); } return seen.length; }
  const noRoomFor = (peer) => { const c = boat.carries; return !!(c && c.n > 0 && !seatOf(peer) && aboardCount() >= c.n); };
  const fullWithout = (peer) => { const c = boat.carries; return !!(c && c.n > 0 && aboardCount() - (seatOf(peer) ? 1 : 0) >= c.n); };   // (a guest's copy of the book may still hold it)
  // First claim wins. 'deck' = any free place to stand (or the one already held). Returns the seat given, or null.
  function claim(peer, seat) {
    if (noRoomFor(peer)) return null;   // (task 3.3: she takes no more)
    if (seat === 'deck') {
      const cur = seatOf(peer);
      if (cur && cur.startsWith('deck')) return cur;
      seat = DECKS.find((s) => !seats[s]) ?? null;
    }
    if (!seat || !SEATS.includes(seat) || (!DECKS.includes(seat) && !isStation(seat))) return null;   // a station this boat has
    if (seats[seat] && seats[seat] !== peer) return null;
    release(peer); seats[seat] = peer; ins.delete(peer);   // a new holder starts with a fresh input clock
    return seat;
  }
  if (net && net.onRequest) net.onRequest((peer, req) => {
    if (mode !== 'host' || !req || peer === me()) return;
    if (req.k === 'seat' && typeof req.seat === 'string') claim(peer, req.seat);
    else if (req.k === 'leaveSeat') release(peer);
    else if (req.k === 'ship' && seatOf(peer)) shipDo(req.a, typeof req.g === 'string' ? req.g : null, Number.isInteger(req.s) ? req.s : -1);   // anchor or reef, asked by a guest who is aboard
    else if (req.k === 'call' && seatOf(peer) === 'look' && typeof req.w === 'string') doCall(peer, num(req.x, -1e6, 1e6), num(req.z, -1e6, 1e6), req.w);
  });
  if (net && net.on) net.on('peerLeave', (info) => { if (mode === 'host' && info) release(info.peer); dropRig(info && info.peer); });

  const peerInfo = (peer) => { const list = net.peers(); for (let i = 0; i < list.length; i++) if (list[i].peer === peer) return list[i]; return null; };
  const nameOf = (peer) => { const i = peerInfo(peer); return (i && i.name) || 'Someone'; };
  const matches = (hv, want) => (want == null ? hv == null : want === 'deck' ? !!hv && hv.startsWith('deck') : hv === want);

  // ───────── my own place aboard ─────────
  function place(lx, lz, out) {   // boat space -> world, riding her heave, pitch and roll
    return out.set(lx, deckY(lz, lx), lz).applyEuler(boat.group.rotation).add(boat.group.position);
  }
  // Taking the helm from the deck: the helmsman's figure comes in from where you stood, in a third of a second.
  const slide = { k: 0, x: 0, z: 0, bx: 0, bz: 0 };
  function startSlide(dx, dz) { if (slide.k > 0) endSlide(); const d = Math.hypot(dx, dz); if (d < 0.02 || d > 1.2) return; slide.k = 1; slide.x = dx; slide.z = dz; slide.bx = builtin.position.x; slide.bz = builtin.position.z; stepSlide(0); }
  function endSlide() { slide.k = 0; builtin.position.x = slide.bx; builtin.position.z = slide.bz; }
  function stepSlide(dt) {
    if (!(slide.k > 0)) return;
    slide.k -= dt / 0.35; if (slide.k <= 0) { endSlide(); return; }
    const u = slide.k * slide.k * (3 - 2 * slide.k); builtin.position.x = slide.bx + slide.x * u; builtin.position.z = slide.bz + slide.z * u;
  }
  function sit(seat) {
    const S = seat === 'sails' ? SAILS : seat === 'helm' || !SEATED.has(seat) ? HELM : spotOf(seat);
    player.seat.x = S.x; player.seat.z = S.z;
    if (seat === 'helm' && player.mode === 'crew' && builtin && cap) startSlide(my.lx - cap.position.x, my.lz - HELM.z);
    player.setMode('helm');
    syncVisuals(0);
  }
  // Stand at a station that is worked on foot (lookout, stern rod): held at its place, facing its way.
  function pin(seat) {
    const S = spotOf(seat);
    my.lx = S.x; my.lz = S.z; my.vx = my.vz = 0; my.hPrev = NaN;
    player.seat.x = HELM.x; player.seat.z = HELM.z;
    place(S.x, S.z, _v);
    player.setMode('crew', { x: _v.x, y: _v.y, z: _v.z, facing: boat.heading + S.f });
    if (seat === 'rod') player.tool = 'rod';
    syncVisuals(0);
  }
  const pinned = () => PINNED.has(my.seat) && !my.pend && player.mode === 'crew';
  // Let go of a ship's wheel and you are standing where you stood (you were on your feet already); from a tiller's seat you get up beside it.
  const wheelHelm = () => !!(boat.debug && boat.debug.model && boat.debug.model.helmWheel);
  function besideHelm() { return wheelHelm() ? { x: HELM.x, z: HELM.z } : { x: BESIDE.x, z: BESIDE.z }; }
  function standUp(lx = STAND.x, lz = STAND.z) {
    // getting up from the helm: the body moves over to its new spot instead of being there in one frame (crewMove wears the offset off)
    const wasHelm = player.mode === 'helm' && (!my.seat || my.seat === 'helm'), fx = wasHelm && cap ? cap.position.x : lx;
    my.ex = wasHelm ? clamp(fx - lx, -0.9, 0.9) : 0; my.ez = wasHelm ? clamp(HELM.z - lz, -0.9, 0.9) : 0; my.gait = 0; my.rest = my.sit = 0; player.benchSeat = 0;
    if (slide.k > 0) endSlide();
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
        else if (hv) { const s = constrain({ x: SPOTS[hv].x, z: SPOTS[hv].z }); my.lx = s.x; my.lz = s.z; my.vx = my.vz = 0; my.hPrev = NaN; player.board('crew', s.x, s.z, deckY(s.z, s.x)); }
      } else if (SEATED.has(hv) && player.mode === 'crew') sit(hv);
      else if (PINNED.has(hv) && player.mode === 'crew') pin(hv);
      return;
    }
    // refused, or no answer
    if (!timedOut && want && fullWithout(me())) { say(roomText(boat.carries)); overSide(); return; }   // (task 3.3: she is full)
    const holder = want && want !== 'deck' ? seats[want] : null;
    if (timedOut) say('No answer from the host. Try again.');
    else if (want === 'deck') say('The boat is full.');
    else if (want && !holder && !isStation(want)) say(`This boat has no place for that now.`);
    else if (want) say(takenText(want, holder) + '.');
    if (my.boarding && want === 'helm' && !timedOut) { ask('deck'); return; }   // the helm went to someone else meanwhile: come aboard on deck
    if (want === 'helm' && !timedOut && transitTo() === 'helm') { toDeck(); return; }   // (the same, half way up)
    my.boarding = false;
    my.want = hv ? (hv.startsWith('deck') ? 'deck' : hv) : (player.mode === 'crew' || player.mode === 'helm' ? 'deck' : null);
    my.seat = hv ?? (my.want ? 'deck' : null);
    my.retryAt = clock + 1;
  }
  // Refused for want of room (task 3.3): stay where you are in the water or ashore; standing on her deck without a place, go over
  // the side beside her. Nothing is asked again until you try to board.
  function overSide() {
    my.boarding = false; my.want = null; my.seat = null; my.retryAt = clock + 1;
    if (player.mode === 'crew' || player.mode === 'helm') { place(-1.4, 0, _v); player.setMode('swim', { x: _v.x, z: _v.z, facing: boat.heading }); }   // (to starboard: the outrigger's float is to port)
  }
  // My body and the host's book must say the same (tests/coop/helm-node.mjs). goes: where my body is, or is climbing to ('helm' |
  // 'crew'). Bound for the helm without holding it: take it if it is free, else come to stand beside it. On deck without a deck
  // place (or still booked at a seat I got up from): ask for one.
  function fitSeat(goes) {
    if (goes === 'helm' && !SEATED.has(my.seat)) {
      if (!seats.helm || seats.helm === me()) ask('helm');
      else { say(takenText('helm', seats.helm) + '.'); toDeck(); }
    } else if (goes === 'crew' && (!my.want || SEATED.has(my.seat))) { my.seat = 'deck'; ask('deck'); }
  }
  // At the helm, or still climbing to it, when it is someone else's: stand on deck beside it instead.
  function toDeck() {
    const b = constrain(besideHelm()), T = player.debug?.st?.transit;
    if (T && T.toMode === 'helm') {
      const at = player.debug.st.boardAt, y = deckY(b.z, b.x), end = T.path && T.path[T.path.length - 1];
      T.toMode = 'crew'; T.toSeat = false; at.x = b.x; at.y = y; at.z = b.z; if (end) { end.x = b.x; end.y = y; end.z = b.z; }
      my.lx = b.x; my.lz = b.z; my.vx = my.vz = 0; my.hPrev = NaN; my.ex = my.ez = 0;
    } else if (player.mode === 'helm') standUp(b.x, b.z);
    my.seat = 'deck'; ask('deck');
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
  // The station within reach of where I stand on deck (the nearest), or null.
  function nearSeat() {
    const list = stations();
    let best = null, bd = SEAT_REACH;
    for (let i = 0; i < list.length; i++) { const S = spotOf(list[i]), d = Math.hypot(my.lx - S.x, my.lz - S.z); if (d < bd || (d === bd && !best)) { bd = d; best = list[i]; } }
    return best;
  }

  // E. Returns true when it was ours.
  // Solo (agent HC): E at the helm lets go of the tiller and stands you up on deck; she sails on as you left her (the sheet
  // trims itself, the tiller amidships). On deck E beside the tiller takes the helm again; anywhere else player.js steps
  // ashore (close to land, slow) or goes over the side, as from the helm before. The sails seat is a co-op station.
  function soloInteract() {
    const m = player.mode;
    if (m === 'helm') { const b = constrain(besideHelm()); standUp(b.x, b.z); return true; }
    if (m === 'crew' && nearSeat() === 'helm') { sit('helm'); return true; }
    return false;
  }
  const baseE = (t) => {
    if (mode === 'solo') return soloInteract();
    const m = player.mode;
    if (my.pend) return true;                                    // still waiting for the host's answer
    if (m === 'helm') {
      // leave a seat: from the helm or the cockpit thwart into the cockpit beside the tiller; from a mast's sheets, on the spot
      const b = my.seat && my.seat !== 'helm' && my.seat !== 'sails' && SEATED.has(my.seat) ? spotOf(my.seat) : constrain(besideHelm());
      standUp(b.x, b.z); my.seat = 'deck'; ask('deck'); return true;
    }
    if (m === 'crew') {
      if (pinned()) { my.seat = 'deck'; ask('deck'); return true; }   // leave the lookout or the rod, standing where you are
      const s = nearSeat();
      if (!s) return false;                                      // away from the seats: player.js steps ashore or jumps overboard
      const holder = seats[s];
      if (holder && holder !== me()) { say(takenText(s, holder) + '.'); return true; }
      ask(s);
      return true;
    }
    if (player.near.boat && (m === 'walk' || m === 'swim')) { my.boarding = true; ask(seats.helm ? 'deck' : 'helm'); return true; }
    return false;
  };
  player.onInteract = baseE;
  // Phase 14: leaving the helm is always possible. player.js holds E to leave it when another layer's prompt has E at the helm
  // (helmPrompt is this layer's own line there, leaveHelm the same E as here).
  player.leaveHelm = (t) => (player.mode === 'helm' ? baseE(t) : false);
  // A new or loaded game: no scripted move (a tumble, a hop, a ladder) carries over from the game before (Quit to title).
  if (state && state.on) state.on('load', () => { if (player.stopMoves) player.stopMoves(); });
  player.onNear = () => {
    if (mode === 'solo') {
      if (player.mode === 'helm') player.prompt = 'E leave the helm';
      else if (player.mode === 'crew' && nearSeat() === 'helm') player.prompt = 'E take the helm';
      crew.prompt = player.prompt; player.helmPrompt = player.mode === 'helm' ? player.prompt : ''; return;
    }
    const m = player.mode;
    if (my.pend) player.prompt = '';
    else if (m === 'helm') player.prompt = `E leave ${label(SEATED.has(my.seat) ? my.seat : 'helm')}`;
    else if (m === 'crew') {
      if (pinned()) player.prompt = `E leave ${label(my.seat)}`;
      else {
        const s = nearSeat();
        if (s) { const holder = seats[s]; player.prompt = holder && holder !== me() ? takenText(s, holder) : takeText(s); }
      }
    }
    crew.prompt = player.prompt; player.helmPrompt = m === 'helm' ? player.prompt : '';
  };
  // Mode 'crew': walk on the deck in boat space, so we ride the boat and never slide. Returns how far she turned.
  player.crewMove = (dt, t, input, want, position, velocity) => {
    const h = boat.heading, c = Math.cos(h), s = Math.sin(h);
    const has = want.lengthSq() > 0.01 && !input.locked && !pinned();   // held at the lookout or the rod
    const tx = has ? (want.x * c - want.z * s) * DECK_WALK : 0, tz = has ? (want.x * s + want.z * c) * DECK_WALK : 0;
    const dvx = tx - my.vx, dvz = tz - my.vz, dv = Math.hypot(dvx, dvz), acc = DECK_ACC * dt;
    if (dv <= acc) { my.vx = tx; my.vz = tz; } else { my.vx += dvx / dv * acc; my.vz += dvz / dv * acc; }
    if (my.vx !== 0 || my.vz !== 0) {
      const ox = my.lx, oz = my.lz;
      _p.x = ox + my.vx * dt; _p.z = oz + my.vz * dt; constrain(_p);
      my.lx = _p.x; my.lz = _p.z;
      if (dt > 0) { my.vx = clamp((my.lx - ox) / dt, Math.min(0, my.vx), Math.max(0, my.vx)); my.vz = clamp((my.lz - oz) / dt, Math.min(0, my.vz), Math.max(0, my.vz)); }   // the rail and the cabin stop us
    }
    // Her hulls stand a step above the bridge deck: walking, the body goes up it over a stride (the deck's height averaged across the step), not in a jump
    let up = 0;
    my.gait = (my.gait || 0) + (Math.min(1, Math.hypot(my.vx, my.vz) / 0.9) - (my.gait || 0)) * Math.min(1, dt * 9);
    if (DECK && DECK.hulls && my.gait > 0.01) { const v = Math.hypot(my.vx, my.vz), ux = v > 0.05 ? my.vx / v : 1, uz = v > 0.05 ? my.vz / v : 0; let m = 0; for (let i = -3; i <= 3; i++) m += deckY(my.lz + i * 0.075 * uz, my.lx + i * 0.075 * ux); up = (m / 7 - deckY(my.lz, my.lx)) * my.gait; }
    if (DECK && DECK.hulls && dt > 0) {   // the netting forward gives under you: it dips at each step and settles (its own sag is in deckAt)
      const N = DECK.trampoline, on = !!N && my.lz > N.start + 0.1 && my.lz < N.end - 0.1 && Math.abs(my.lx) > N.edge + 0.05 && deckY(my.lz, my.lx) < deckY(my.lz, 0) + 0.005;
      const v = Math.hypot(my.vx, my.vz); my.nph = on ? (my.nph || 0) + v * dt * 4.6 : 0;
      const to = on ? -0.045 * my.gait * Math.max(0, Math.sin(my.nph)) : 0, h = Math.min(dt, 0.05);
      my.nv = ((my.nv || 0) + (to - (my.ny || 0)) * 160 * h) / (1 + 9 * h); my.ny = clamp((my.ny || 0) + my.nv * h, -0.09, 0.03);
      if (!on && Math.abs(my.ny) < 0.001 && Math.abs(my.nv) < 0.01) my.ny = my.nv = 0;
      up += my.ny;
      // Stand still on the netting for a while with room for a body and nothing doing: he lies down on it, feet to the bow (player.js player.lie). A step and he is up
      const room = on && !has && my.lz > N.start + 0.9 && my.lz < N.end - 0.95 && Math.abs(my.lx) > N.edge + 0.3 && deckY(my.lz, my.lx + 0.32 * Math.sign(my.lx)) < deckY(my.lz, 0) + 0.005;
      my.netT = room && player.tool !== 'rod' && !player.aiming && !player.using?.act && !my.pend ? (my.netT || 0) + dt : 0;
      if (my.netT > NET_REST) { if (!player.lie) player.lie = my.lie = { h: 0.02, prop: 0, yaw: boat.heading }; my.lie.yaw = boat.heading; } else if (my.lie) { if (player.lie === my.lie) player.lie = null; my.lie = null; }
    }
    if (my.ex || my.ez) { const k = Math.exp(-dt * 9); my.ex *= k; my.ez *= k; if (Math.abs(my.ex) + Math.abs(my.ez) < 0.004) my.ex = my.ez = 0; }
    // A seat (seatAt): stand still at it with nothing in hand and you sit down on it; a step and you are up again. With a rod you sit if you fish the way the seat faces, and get up to cast
    let sx = 0, sz = 0, B = DECK && DECK.seats ? seatAt(DECK, my.lx, my.lz) || (my.sit > 0 ? my.seatB : null) : null; if (B !== my.seatB && dt > 0) { my.seatB = B; my.rest = 0; if (!B) my.sit = 0; }
    if (B && dt > 0) {
      const rod = player.tool === 'rod', near = !has && seatAt(DECK, my.lx, my.lz) === B && (!rod || (Math.abs(wrapPi(player.facing - h - B.f)) < (my.sit > 0 ? 0.9 : 0.6) && !(player.fishing?.debug?.state === 'charge'))) && !player.aiming && !player.using?.act && !my.pend;
      my.rest = near ? (my.rest || 0) + dt : 0;
      const to = my.rest > B.wait ? 1 : 0; my.sit = (my.sit || 0) + clamp(to - (my.sit || 0), -dt * 3.2, dt * 1.7);
      if (my.rest > B.wait - 0.3 && !rod) player.using = { x: my.lx + 6 * Math.sin(B.f), z: my.lz + 6 * Math.cos(B.f), act: null, t: 0.5 };   // facing the seat's way
    }
    const k = B ? (my.sit || 0) : 0, floor = deckY(my.lz, my.lx);
    if (k > 0) { const e = k * k * (3 - 2 * k); seatSpot(DECK, B, my.lx, my.lz, _seat); sx = (_seat.x - my.lx) * e; up += (_seat.y - floor - up) * e; sz = (_seat.z - my.lz) * e; }
    player.benchSeat = k > 0.35 ? _seat.seat : 0;
    if (dt > 0) player.tight = (player.tight || 0) + ((shaftFouls(my.lx, my.lz, player.facing - h, floor, player.gunCarried) ? 1 : 0) - (player.tight || 0)) * Math.min(1, dt * 7);   // (the carried spear: player.js spearDir)
    position.set(my.lx + (my.ex || 0) + sx, floor + up, my.lz + (my.ez || 0) + sz).applyEuler(boat.group.rotation).add(boat.group.position);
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
  const palOf = (p) => (typeof p === 'string' && (Object.prototype.hasOwnProperty.call(PALETTES, p) || isLookCode(p)) ? p : 'islander');   // a palette name or a look code
  function rigFor(peer, pal) {
    let e = rigs.get(peer);
    if (e && e.pal === pal) { if (e.cold !== WEAR.cold) { e.cold = WEAR.cold; dress(e.rig, rigOptsFor(pal)); } return e; }   // (warm things on in the cold north, and off again)
    if (e) dropRig(peer);
    const rig = buildCharacter(rigOptsFor(pal));
    rig.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    e = { rig, pal, cold: WEAR.cold, seat: null, x: 0, z: 0, f: 0, ph: 0, sp: 0, pull: 0, seen: 0, yr: 0, rud: 0, side: -1, drv: createStationDriver(rig), o: { kind: 'stand' } };
    rigs.set(peer, e);
    return e;
  }
  function dropRig(peer) {
    const e = rigs.get(peer); if (!e) return; undress(e.rig);
    if (e.rig.root.parent) e.rig.root.parent.remove(e.rig.root);
    e.rig.root.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    if (e.line) { if (e.line.parent) e.line.parent.remove(e.line); e.line.geometry.dispose(); e.rod?.geometry.dispose(); }
    rigs.delete(peer);
  }
  // The stern rod of someone at the 'rod' station (a child of their hand), and their line to the float (in the world).
  let rodGeo = null, rodMat = null, lineMat = null;
  const _tip = new THREE.Vector3(), _pull = new THREE.Vector3();
  function rodFor(e) {
    if (e.rod) return e.rod;
    if (!rodGeo) {
      rodGeo = new THREE.CylinderGeometry(0.009, 0.022, DECKROD.len, 6, 8); rodGeo.rotateX(Math.PI / 2); rodGeo.translate(0, 0, 0.85);   // along the hand's z
      rodMat = makeToonMaterial({ color: '#c79a5a', key: 'boat' });
      lineMat = new THREE.LineBasicMaterial({ color: '#e9eef2', transparent: true, opacity: 0.7 });
    }
    e.rod = new THREE.Mesh(rodGeo.clone(), rodMat); e.tip = [0, 0, 1.9]; e.bend = 0; e.rod.castShadow = true;   // (the animator lines the wrist up with the rod: tip up and out over the stern)
    (e.rig.hand || e.rig.R.hand).add(e.rod);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    e.line = new THREE.Line(g, lineMat); e.line.frustumCulled = false; e.line.visible = false;
    const scene = boat.group.parent; if (scene) scene.add(e.line);
    return e.rod;
  }
  // The line of a remote fisher at the stern rod: from the rod tip to the float they publish (pl.a.bx, bz) while it is out.
  function rodLine(e, pl) {
    if (!e.line || !e.rod || !e.rod.visible) return;
    const a = pl && pl.a, rs = a ? a.rs | 0 : 0, out = rs >= 3 && rs <= 8 && typeof a.bx === 'number' && typeof a.bz === 'number';
    e.line.visible = out; e.rod.updateWorldMatrix(true, false);
    const want = deckBend(rs, a ? num(a.rt, 0, 1.2, 0) : 0, performance.now() / 1000), was = e.bend; e.bend += (want - e.bend) * 0.2;   // it bends to the float, or to the weight of its own tip
    if (out || Math.abs(e.bend - was) > 0.002 || !e.bent) { e.bent = true; if (out) _pull.set(a.bx, typeof a.by === 'number' ? a.by : 0, a.bz); else { _pull.set(0, 0, 0).applyMatrix4(e.rod.matrixWorld); _pull.y -= 5; }
      e.rod.worldToLocal(_pull); const l = Math.hypot(_pull.x, _pull.y) || 1; e.tip = bendDeckRod(e.rod.geometry, rodGeo.attributes.position.array, e.bend, _pull.x / l, _pull.y / l); }
    if (!out) return;
    _tip.set(...e.tip).applyMatrix4(e.rod.matrixWorld);
    const P = e.line.geometry.attributes.position;
    P.setXYZ(0, _tip.x, _tip.y, _tip.z); P.setXYZ(1, a.bx, typeof a.by === 'number' ? a.by : 0, a.bz); P.needsUpdate = true;
  }
  let syncN = 0;
  // seat: 'helm' | 'sails' (seated) | 'deck' (walking) | 'haul' (a mast's sheets) | 'look' | 'rod' (standing at a station)
  // Every one of them runs the animator (crew-stations.js): the seat or the station is its mode, the boat's heel is in the body,
  // and the hands take real points (the sheet, the stay, the rail, the tiller). pl: their presence's pl (the rod state).
  const _rail = { x: 0, y: 0, z: 0 }, _till = new THREE.Vector3();
  function showAt(e, seat, c, dt, pl) {
    const root = e.rig.root, fresh = e.seat !== seat, o = e.o;
    const fishes = seat === 'rod' || (seat === 'deck' && !!pl && pl.tool === 'rod' && !(c && Array.isArray(c.b)));   // anyone on deck with a rod out, not only at the stern station
    if (fishes) rodFor(e).visible = true; else { if (e.rod) e.rod.visible = false; if (e.line) e.line.visible = false; }
    o.speed = 0; o.yawRate = 0; o.pull = 0; o.rail = null; o.level = 0.5; o.lie = null; o.chill = pl && pl.a ? num(pl.a.ch, 0, 1, 0) : 0;
    if (seat === 'haul' || seat === 'look' || seat === 'rod') {
      const K = deckBox(), tx = num(c && c.x, -K.x, K.x, 0), tz = num(c && c.z, K.z0, K.z1, 0), tf = num(c && c.f, -7, 7, 0);
      if (fresh || root.parent !== deckGroup) {
        deckGroup.add(root); e.pull = 0; e.drv.release();
        if (seat === 'haul') e.hd = !!(c && c.st === 'head'); else if (seat === 'rod') rodFor(e).visible = true;
      }
      if (fresh) { e.x = tx; e.z = tz; } else { const kk = Math.min(1, dt * 10); e.x += (tx - e.x) * kk; e.z += (tz - e.z) * kk; }   // (a headsail hand walks across on a tack)
      e.f = tf;
      root.position.set(e.x, deckY(e.z, e.x), e.z); root.rotation.set(0, tf, 0);
      if (seat === 'haul') { e.pull += (Math.abs(num(c && c.trim, -1, 1, 0)) - e.pull) * Math.min(1, dt * 8); o.kind = e.hd ? 'head' : 'haul'; o.pull = e.pull; }   // lean back on the sheet while hauling
      else if (seat === 'look') o.kind = 'look';
      else {
        const a = pl && pl.a;   // the stern rod: what their rod is doing (co-op presence a.rs state, a.rt tension, a.rf fish phase, a.c cast power)
        o.kind = 'rod'; o.rs = a ? a.rs | 0 : 0; o.rodT = a ? num(a.rt, 0, 1.2, 0) : 0; o.rodRun = a ? a.rf | 0 : 0; o.rodPower = a ? num(a.c, 0, 1, 0) : 0;
      }
    } else if (seat === 'helm' || seat === 'sails') {
      const parent = seat === 'helm' ? cap : sailsSeat;
      if (fresh || root.parent !== parent) { parent.add(root); root.position.set(0, -0.42, 0); root.rotation.set(0, 0, 0); e.drv.release(); }
      o.kind = seat; o.trim = num(c && c.trim, -1, 1, 0); o.seatHeel = helmLean(boat);
      if (seat === 'helm') {   // the steering hand on the tiller (as player.js does for the helmsman), the rudder as the boat's own
        const model = boat.debug && boat.debug.model, tobj = model && model.tiller ? model.tiller : null, wh = model && model.helmWheel && model.helmWheel.obj;
        e.rud += ((mode === 'guest' ? cur.rud : applied.rudder) - e.rud) * Math.min(1, dt * 6); o.rudder = e.rud;
        root.position.x = wh ? 0 : model?.helmAt || 0; root.position.y = wh ? WHEEL_ROOT_Y : -0.42;   // a ship: standing at her wheel (helmseats.js), both hands on it
        if (wh) { o.kind = 'wheel'; o.wheelL = o.wheelL || new THREE.Vector3(); o.wheelR = o.wheelR || new THREE.Vector3(); wheelGrips(model, o.wheelL, o.wheelR, o.wheelDL ||= new THREE.Vector3(), o.wheelDR ||= new THREE.Vector3()); o.tiller = null; }
        else if (tobj) {
          { const dx = boat.debug.model.tiller.position.x - cap.position.x; e.side = dx > 0.06 ? 1 : dx < -0.06 ? -1 : e.side; }   // (as player.js animateHelm)
          o.tiller = tillerHold(model, _till, o.tillerDir ||= new THREE.Vector3());
        } else o.tiller = null;
        o.tillerSide = e.side; o.tillerLean = tillerLean(model); o.barR = model && model.helmR;
      }
    } else {
      const K = deckBox(), b = c && Array.isArray(c.b) ? c.b : null;   // b: they are below in the cabin
      const tx = num(b ? b[0] : c && c.x, -K.x, K.x, 0), tz = num(b ? b[2] : c && c.z, K.z0, K.z1, 0), tf = num(b ? b[3] : c && c.f, -7, 7, 0), ty = b ? num(b[1], -6, 6, 0) : 0;
      if (!!b !== !!e.below) { e.below = !!b; e.x = tx; e.z = tz; e.f = tf; e.y = ty; e.vx = e.vz = 0; e.rest = e.sit = 0; }
      if (fresh || root.parent !== deckGroup) { deckGroup.add(root); e.x = tx; e.z = tz; e.f = tf; e.y = ty; e.sp = 0; e.yr = 0; e.drv.release(); }
      const k = Math.min(1, dt * 12), ox = e.x, oz = e.z, of = e.f;
      // their places come some 18 times a second: the body follows them on a critically damped spring, so it walks and does not hop from one to the next
      if (fresh || Math.hypot(tx - e.x, tz - e.z) > 2.5) { e.x = tx; e.z = tz; e.vx = e.vz = 0; }
      else if (dt > 0) { const w = 15, q = 1 / (1 + w * dt + 0.48 * (w * dt) ** 2 + 0.235 * (w * dt) ** 3), dx = e.x - tx, dz = e.z - tz, ux = (e.vx + w * dx) * dt, uz = (e.vz + w * dz) * dt; e.vx = (e.vx - w * ux) * q; e.vz = (e.vz - w * uz) * q; e.x = tx + (dx + ux) * q; e.z = tz + (dz + uz) * q; }
      e.f += wrapPi(tf - e.f) * k; e.y += (ty - e.y) * k;
      const sp = dt > 0 ? Math.hypot(e.x - ox, e.z - oz) / dt : 0;
      e.sp += (sp - e.sp) * Math.min(1, dt * 10);
      e.yr += ((dt > 0 ? wrapPi(e.f - of) / dt : 0) - e.yr) * Math.min(1, dt * 8);
      root.position.set(e.x, b ? e.y : deckY(e.z, e.x), e.z); root.rotation.set(0, e.f, 0);
      o.kind = 'stand'; o.speed = e.sp < 0.05 ? 0 : e.sp; o.yawRate = e.yr;
      const li = pl && pl.a && Array.isArray(pl.a.li) ? pl.a.li : null; if (li) { o.lie = num(li[0], -1, 3, 0); o.lieProp = num(li[1], 0, 1, 0); o.level = 0; }   // on the netting, or in a bunk
      const B = b || li ? null : seatAt(DECK, e.x, e.z); o.seat = b && !li && pl && pl.a ? num(pl.a.se, 0, 1, 0) : 0;   // (se: sat at a cabin table)
        // a friend standing still at a seat sits on it, as crewMove does for you
      if (B) {
        e.rest = Math.hypot(tx - e.x, tz - e.z) < 0.02 && !(pl && pl.a && pl.a.rs > 0) ? (e.rest || 0) + dt : 0;
        e.sit = clamp((e.sit || 0) + (e.rest > B.wait + 0.1 ? dt * 1.7 : -dt * 3.2), 0, 1);
        if (e.sit > 0) { const q = e.sit * e.sit * (3 - 2 * e.sit); seatSpot(DECK, B, e.x, e.z, _seat); root.position.x += (_seat.x - e.x) * q; root.position.z += (_seat.z - e.z) * q; root.position.y += (_seat.y - root.position.y) * q; if (e.sit > 0.35) o.seat = _seat.seat; }
      } else e.rest = e.sit = 0;
    }
    if (o.kind === 'stand' && fishes && !e.below && o.lie == null) { const a = pl.a; o.kind = 'rod'; o.rs = a ? num(a.rs, 0, 8, 0) | 0 : 0; o.rodT = a ? num(a.rt, 0, 1.2, 0) : 0; o.rodRun = a ? num(a.rf, 0, 2, 0) | 0 : 0; o.rodPower = a ? num(a.c, 0, 1, 0) : 0; }
    if ((o.kind === 'stand' && !e.below && o.lie == null) || o.kind === 'haul' || o.kind === 'head') o.rail = boatRail(boat, e.z, e.x >= 0 ? 1 : -1, _rail);
    e.drv.update(dt, clock, o);
    if (seat !== 'deck') e.below = false;
    e.seat = seat; root.visible = !e.below || !!player.indoors;   // (someone below is seen by whoever is below too)
  }
  function syncVisuals(dt) {
    if (mode === 'solo' || !cap) return;
    ensureExtras();
    syncN++;
    let remoteHelm = false;
    const list = net.peers();
    for (let i = 0; i < list.length; i++) {
      const info = list[i], c = info.p && info.p.cr;
      // a station rides in cr.st (cr.s is then 'deck', for clients from before stations); the seat itself otherwise
      const s = c && typeof c.st === 'string' && c.st ? c.st : c && typeof c.s === 'string' ? c.s : null;
      const seat = s === 'helm' || s === 'sails' ? s : SHEETS.has(s) ? 'haul' : s === 'look' || s === 'rod' ? s : s && s.startsWith('deck') ? 'deck' : null;
      if (!seat || info.away) continue;   // a friend in another region (net.js) is not drawn aboard (PHASE11.md section 6)
      const e = rigFor(info.peer, palOf(typeof info.p.lk === 'string' ? info.p.lk : info.pal));
      if (seat === 'sails' || seat === 'haul') {
        const pin = info.p.in; _trim.trim = pin && pin.seat === s ? pin.trim : 0; _trim.x = c.x; _trim.z = c.z; _trim.f = c.f; _trim.st = s;
        showAt(e, seat, _trim, dt);
      } else showAt(e, seat, c, dt, info.p.pl);
      if (seat === 'rod' || seat === 'deck') rodLine(e, info.p.pl);
      e.seen = syncN;
      if (seat === 'helm') remoteHelm = true;
    }
    // me at a sheet: a stand-in (seated at the sails, standing at a mast), as ocean.js does for the helm
    const meSheet = player.mode === 'helm' && SHEETS.has(my.seat) ? my.seat : null;
    if (meSheet) {
      const e = rigFor('self', palOf(typeof palette === 'function' ? palette() : palette)), S = spotOf(meSheet, _s2);
      _trim.trim = myTrim; _trim.x = S.x; _trim.z = S.z; _trim.f = S.f; _trim.st = meSheet;
      showAt(e, meSheet === 'sails' ? 'sails' : 'haul', _trim, dt); e.seen = syncN;
    }
    for (const e of rigs.values()) if (e.seen !== syncN && e.rig.root.visible) { e.rig.root.visible = false; e.seat = null; if (e.line) e.line.visible = false; }
    const meHelm = player.mode === 'helm' && !meSheet;
    if (builtin) builtin.visible = meHelm;
    cap.visible = meHelm || remoteHelm;
    sailsSeat.position.x = cap.position.x; sailsSeat.rotation.z = cap.rotation.z;   // both sit up to windward
    sailsSeat.position.y = cap.position.y; bench.visible = !(DECK && DECK.bench === false);   // a small open boat has her own thwart, and a lower sole
  }
  const _trim = { trim: 0, x: 0, z: 0, f: 0 };
  function hideVisuals() {
    for (const e of rigs.values()) { e.rig.root.visible = false; e.seat = null; if (e.line) e.line.visible = false; }
    if (builtin) builtin.visible = true;
    if (cap) cap.visible = player.mode === 'helm';
  }

  // ───────── guest: the host's boat, drawn a little in the past ─────────
  const buf = Array.from({ length: NBUF }, () => ({ T: 0, x: 0, z: 0, h: 0, spd: 0, sheet: 0.5, hoist: 1, yr: 0, rud: 0, rf: -1, aw: NaN, as: NaN,
    gn: 0, go: new Float64Array(NG), gr: new Int8Array(NG) }));
  const offs = new Float64Array(NOFF);
  const G = { n: 0, head: -1, lastRaw: -1, lastT: 0, offN: 0, offI: 0, off: 0, has: false, held: false, ex: 0, ez: 0, eh: 0, ux: 0, uz: 0, uh: 0, vx: 0, vz: 0, vh: 0, age: 0 };
  // the puppet ocean.js and shipyard.js draw her from: awa/aws the host's apparent wind (NaN: work it out here), gn/go/gr the
  // sail groups' sheet offsets and reefs (gn 0: the host does not send them; every group follows the main reef)
  const P = { x: 0, z: 0, h: 0, spd: 0, sheet: 0.5, hoist: 1, yawRate: 0, reef: -1, anchor: -1, kick: 0, awa: NaN, aws: NaN,
    gn: 0, go: new Float64Array(NG), gr: new Int8Array(NG) }, cur = { rud: 0 };
  let lastCall = -1, sawReef = '';
  // The origin moved (origin.js, Phase 11): the host's boat as a guest has buffered and draws her (every snapshot and the
  // puppet), and the far ends of remote fishers' lines. Seats and stations are in the boat's own frame and stay. (The wire
  // carries one origin for everyone: net.js converts w.boat, its lookout call cl and the 'call' request into our frame, task 4.1.)
  const offShift = onShift((dx, dz) => {
    shiftXZ(dx, dz, P, ...buf);
    for (const e of rigs.values()) if (e.line) { shiftArray(e.line.geometry.attributes.position.array, dx, dz); e.line.geometry.attributes.position.needsUpdate = true; }
  }, 'crew');
  function resetGuest() { G.n = 0; G.head = -1; G.lastRaw = -1; G.offN = 0; G.offI = 0; G.has = false; G.held = false; easeOff(); }
  function easeOff() { G.ex = G.ez = G.eh = G.ux = G.uz = G.uh = 0; }
  function readHost() {
    const hp = net.hostPresence ? net.hostPresence() : null, b = hp && hp.w && typeof hp.w === 'object' ? hp.w.boat : null;
    if (!b || typeof b !== 'object') return;
    const cr = b.crew && typeof b.crew === 'object' ? b.crew : null;
    for (let i = 0; i < SEATS.length; i++) { const v = cr ? cr[SEATS[i]] : null; seats[SEATS[i]] = typeof v === 'string' && v ? v : null; }
    hostCv = num(b.cv, 0, 99, 0) | 0;
    readCall(b.cl);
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
    s.spd = num(b.spd, -10, 20); s.sheet = typeof b.sq === 'number' ? num(b.sq, 0, 2000) / 1000 : num(b.sheet, 0, 2, 0.5); s.hoist = num(b.hoist, 0, 1, 1);
    s.yr = num(b.yr, -20000, 20000) / 10000; s.rud = num(b.rud, -1, 1);
    s.rf = num(b.rf, 0, 3, -1);
    s.aw = typeof b.aw === 'number' ? num(b.aw, -3200, 3200) / 1000 : NaN; s.as = typeof b.as === 'number' ? num(b.as, 0, 99) : NaN;
    const sp = Array.isArray(b.sp) ? b.sp : null;
    s.gn = sp ? Math.min(NG, sp.length >> 1) : 0;
    for (let i = 0; i < s.gn; i++) { s.go[i] = num(sp[2 * i], -2000, 2000) / 1000; s.gr[i] = num(sp[2 * i + 1], 0, 3) | 0; }
    P.anchor = b.an === 1 ? 1 : b.an === 0 ? 0 : -1; P.kick = num(b.kk, -1.1, 1.1, 0);   // the host's anchor and knockdown (ocean.js puppet); its reefs ride in the buffer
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
      const e = Math.max(0, rt - newest.T), ee = EXTRAP_MAX * (1 - Math.exp(-e / EXTRAP_MAX));   // run ahead of the newest snapshot, less and less: with nothing coming she loses way, she does not stop dead
      held = e > 0.02;
      h = newest.h + newest.yr * ee;
      x = newest.x + Math.sin(newest.h) * newest.spd * ee; z = newest.z + Math.cos(newest.h) * newest.spd * ee;
      P.spd = newest.spd; P.sheet = newest.sheet; P.hoist = newest.hoist; P.yawRate = newest.yr; cur.rud = newest.rud;
      sails(newest, newest, 0);
    } else {
      let i = G.head, b = newest, a = newest;
      for (let k = 1; k < G.n; k++) { i = (i + NBUF - 1) % NBUF; a = buf[i]; if (a.T <= rt) break; b = a; }
      const u = a === b ? 0 : clamp((rt - a.T) / (b.T - a.T), 0, 1);
      x = lerp(a.x, b.x, u); z = lerp(a.z, b.z, u); h = a.h + wrapPi(b.h - a.h) * u;
      P.spd = lerp(a.spd, b.spd, u); P.sheet = lerp(a.sheet, b.sheet, u); P.hoist = lerp(a.hoist, b.hoist, u);
      P.yawRate = lerp(a.yr, b.yr, u); cur.rud = lerp(a.rud, b.rud, u);
      sails(a, b, u);
    }
    if (G.first) { G.first = false; G.fresh = true; easeOff(); }
    else if (G.held && G.age <= dt && dt > 0) {   // news after running ahead: she goes on from the place and at the way she was drawn, and comes onto the track without a jerk
      G.ex = P.x + G.vx * dt - x; G.ez = P.z + G.vz * dt - z; G.eh = wrapPi(P.h + G.vh * dt - h);
      G.ux = G.vx - Math.sin(h) * P.spd; G.uz = G.vz - Math.cos(h) * P.spd; G.uh = G.vh - P.yawRate;
      if (Math.hypot(G.ex, G.ez) > 40) easeOff();   // (she was put somewhere else meanwhile)
    } else if (G.ex || G.ez || G.eh) {   // (critically damped, so neither her place nor her way steps)
      const w = 4, k = Math.exp(-w * dt), ax = G.ux + w * G.ex, az = G.uz + w * G.ez, ah = G.uh + w * G.eh;
      G.ex = (G.ex + ax * dt) * k; G.ux = (G.ux - w * ax * dt) * k; G.ez = (G.ez + az * dt) * k; G.uz = (G.uz - w * az * dt) * k; G.eh = (G.eh + ah * dt) * k; G.uh = (G.uh - w * ah * dt) * k;
      if (Math.abs(G.ex) + Math.abs(G.ez) + Math.abs(G.eh) < 1e-4) easeOff();
    }
    G.held = held;
    const nx = x + G.ex, nz = z + G.ez, nh = h + G.eh;
    if (G.fresh) { G.fresh = false; P.x = nx; P.z = nz; P.h = nh; }   // (the first place: she did not sail there from ours)
    if (dt > 0) { G.vx = (nx - P.x) / dt; G.vz = (nz - P.z) / dt; G.vh = wrapPi(nh - P.h) / dt; }
    P.x = nx; P.z = nz;
    P.h = boat.heading + wrapPi(h + G.eh - boat.heading);   // stay continuous across the wrap
  }

  // Every sail as the host has it at the moment drawn: the apparent wind (so each boom swings as far as the host's), each
  // group's sheet, and the reefs (a reef takes effect at the snapshot it arrived in, as the host tied it in).
  function sails(a, b, u) {
    const d = u >= 0.999 ? b : a;
    P.reef = d.rf;
    if (Number.isFinite(a.aw) && Number.isFinite(b.aw)) { P.awa = a.aw + wrapPi(b.aw - a.aw) * u; P.aws = lerp(a.as, b.as, u); } else { P.awa = NaN; P.aws = NaN; }
    P.gn = a.gn === b.gn ? d.gn : b.gn;
    for (let i = 0; i < P.gn; i++) { P.go[i] = a.gn === b.gn ? lerp(a.go[i], b.go[i], u) : b.go[i]; P.gr[i] = a.gn === b.gn ? d.gr[i] : b.gr[i]; }
  }
  // A lookout's call (host: cl in the snapshot). Everyone but the caller hears it once; one heard before joining is not replayed.
  function callText(who, x, z, w) {
    const where = boat.lookout && boat.lookout.describe ? boat.lookout.describe(x, z, w) : String(w).toLowerCase();
    return `${who} at the lookout: ${where}.`;
  }
  let callId = 0;
  function doCall(peer, x, z, w) {   // host
    const what = String(w).replace(/[^\p{L}\p{N} '\-]/gu, '').slice(0, 24) || 'Something';
    snap.cl = { i: ++callId, p: peer, x: Math.round(x), z: Math.round(z), w: what };
    say(peer === me() ? `You call it: ${boat.lookout ? boat.lookout.describe(x, z, what) : what.toLowerCase()}.` : callText(nameOf(peer), x, z, what));
  }
  function readCall(cl) {   // guest
    if (!cl || typeof cl !== 'object' || !Number.isInteger(cl.i)) return;
    if (lastCall < 0) { lastCall = cl.i; return; }
    if (cl.i === lastCall) return;
    lastCall = cl.i;
    if (cl.p !== me() && typeof cl.w === 'string') say(callText(nameOf(cl.p), num(cl.x, -1e6, 1e6), num(cl.z, -1e6, 1e6), cl.w));
  }
  function callOut() {   // Q at the lookout
    const f = boat.lookout && boat.lookout.find ? boat.lookout.find(true) : null;
    if (!f) { say('Nothing in sight from the lookout yet.'); return; }
    if (mode === 'host') doCall(me(), f.x, f.z, f.what);
    else { net.request('call', { x: Math.round(f.x), z: Math.round(f.z), w: String(f.what).slice(0, 24) }); say(`You call it: ${boat.lookout.describe(f.x, f.z, f.what)}.`); }
  }

  // ───────── mode changes ─────────
  // A guest's own boat (coopboat-rules.js). As a guest she was the host's boat on our screen; when the session ends she is
  // ours again. Aboard: she stays under our feet. Ashore and away from her, in the region we joined in: she goes back where
  // she lay before we joined. Otherwise she stays where she is. Not aboard, she is stopped and anchored either way (in water
  // too deep to anchor she is stopped with her sails down, as any boat with nobody aboard).
  let ownBoat = null, ownBoatEnd = '';
  function ownBoatBack() {
    const rec = ownBoat; ownBoat = null;
    const dist = Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z);
    const to = boatAfterSession(rec, { mode: player.mode, dist, origin: ORIGIN, region: worldId(), boat });
    ownBoatEnd = to.kind;
    if (to.kind === 'stay') return;
    boat.position.x = to.x; boat.position.z = to.z; boat.heading = to.heading; boat.speed = 0;
    if (boat.restoreRig) { boat.restoreRig({ anchor: 0 }); boat.restoreRig({ reef: to.reef, anchor: 1 }); }   // the anchor let go afresh, under her bow where she now lies
  }
  function switchMode(to) {
    const from = mode; mode = to;
    for (let i = 0; i < SEATS.length; i++) seats[SEATS[i]] = null;
    my.pend = null; my.boarding = false; my.retryAt = 0; ins.clear(); resetGuest(); hostCv = 0; lastCall = -1; snap.cl = undefined;
    if (boat.plan) boat.plan.hands = null;
    boat.crewStation = null;
    if (to === 'solo') {
      // the session is over (we left, or the host did): she is ours again
      const wasGuest = from === 'guest';
      if (!(boat.puppet && boat.puppet.towed)) boat.puppet = null; boat.autoTrim = baseAuto;   // (towed: the harbour tug has her, tow.js; it goes on)
      if (wasGuest) ownBoatBack();
      my.seat = my.want = null;
      player.seat.x = HELM.x; player.seat.z = HELM.z;
      if (player.mode === 'crew') player.setMode('helm');
      hideVisuals();
      boatInput.mainOnly = false;
      if (net && net.setPresence) net.setPresence({ in: null, cr: null });
      sentIn = sentCr = false;
      return;
    }
    if (from === 'solo') baseAuto = boat.autoTrim;
    if (to === 'guest' && from === 'solo') ownBoat = ownBoatRecord(boat, ORIGIN, worldId());   // before the host's boat takes her place
    ensureExtras();
    if (to === 'host') {
      if (!(boat.puppet && boat.puppet.towed)) boat.puppet = null;   // (a tow under way goes on when you open your game to friends)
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
  // what: 'anchor' | 'reef'. A reef goes to the sail of the station it was asked from (g): a group's own reef ('m1', 'm2',
  // 'head'), the main reef ('sails': masts[0] and every group nobody works), or from the helm (g 'helm') the group the helm
  // has chosen with G (sel), else the main reef. No g (an older guest): as before, boat.cycleReef with the host's choice.
  function shipDo(what, g = null, sel = -1) {
    let r = null;
    if (what === 'anchor') r = boat.toggleAnchor?.();
    else if (what === 'reef') {
      const pl = planOf(), gi = g === 'helm' ? sel : groupIx(g);
      if (pl && g && gi >= 0 && gi < pl.groups.length) {
        const G = pl.groups[gi]; G.reef = (G.reef + 1) % 4;
        r = { ok: true, text: G.reef ? `${G.name}: reef ${G.reef} of 3.` : `${G.name}: full sail.` };
      } else if (pl && g) { const s0 = pl.select; pl.select = -1; r = boat.cycleReef?.(); pl.select = s0; }
      else r = boat.cycleReef?.();
    }
    if (r && r.text) say(r.text);
  }
  function shipKeys(pressed, anchorHere, reefFrom) {
    if (!pressed || !pressed.has) return;
    const a = anchorHere && held(pressed, 'anchor'), r = !!reefFrom && held(pressed, 'reef');
    if (!a && !r) return;
    const pl = planOf(), sel = reefFrom === 'helm' && pl ? pl.select : -1;
    if (mode === 'guest') {
      if (a) net.request('ship', { a: 'anchor' });
      if (r) { if (hostCv >= CREW_V) net.request('ship', { a: 'reef', g: reefFrom, s: sel }); else net.request('ship', { a: 'reef' }); sawReef = reefKey(reefFrom); my.reefAt = clock; }
      return;
    }
    if (a) shipDo('anchor');
    if (r) shipDo('reef', stations().length > 2 ? reefFrom : null, sel);
  }
  // The reef of the sail my station works, as the snapshot shows it (guest): to tell me when the host has tied it in.
  function reefKey(from) {
    const pl = planOf(), gi = from === 'helm' && pl ? pl.select : groupIx(from);
    return gi >= 0 && P.gn > gi ? `${gi}:${P.gr[gi]}` : `m:${P.reef}`;
  }
  function reefNews(from) {
    if (!sawReef || clock - my.reefAt > 4) { sawReef = ''; return; }
    const k = reefKey(from); if (k === sawReef) return;
    sawReef = '';
    const pl = planOf(), gi = from === 'helm' && pl ? pl.select : groupIx(from);
    if (gi >= 0 && P.gn > gi) { const G = pl.groups[gi], r = P.gr[gi]; say(r ? `${G.name}: reef ${r} of 3.` : `${G.name}: full sail.`); }
    else if (P.reef >= 0) say(P.reef ? `Reef ${P.reef} of 3 in.` : 'Reefs shaken out. Full sail.');
  }

  // ───────── per frame ─────────
  function hostInput(peer, seat) {
    const info = peerInfo(peer), inp = info && info.p ? info.p.in : null;
    let rec = ins.get(peer); if (!rec) { rec = { seq: -1, at: clock }; ins.set(peer, rec); }
    applied.sel = -1;
    if (inp && typeof inp === 'object' && inp.seat === seat) {
      if (inp.seq !== rec.seq) { rec.seq = inp.seq; rec.at = clock; }
      if (clock - rec.at <= INPUT_STALE) {
        applied.rudder = num(inp.rudder, -1, 1); applied.trim = num(inp.trim, -1, 1);
        applied.sel = Number.isInteger(inp.sel) ? inp.sel : -1;   // the helm's choice of sail group (missing: an older guest)
        return;
      }
    }
    applied.rudder = applied.trim = 0;                         // silent: tiller amidships, sheet left alone
    if (clock - rec.at > SEAT_STALE) { release(peer); ins.delete(peer); }   // gone quiet for good: the seat is free again
  }

  // Host: everyone's hands on the boat this frame. The helm steers; W/S at a sheet trims that sheet. The helm trims the main
  // sheet while nobody holds 'sails', or the group it chose with G while nobody works that group. Groups nobody works stay
  // ganged to the main sheet (or self-tail, with the winches).
  function hostHands(dt, kr, kt, mine) {
    const pl = planOf(), ng = pl ? Math.min(NG, pl.groups.length) : 0;
    let rudder = 0, helmTrim = 0, helmSel = -1, trim = 0;
    const hp = seats.helm, sp = seats.sails;
    if (hp === me()) { rudder = mine === 'helm' ? kr : 0; helmTrim = mine === 'helm' ? kt : 0; helmSel = pl ? pl.select : -1; }
    else if (hp) { hostInput(hp, 'helm'); rudder = applied.rudder; helmTrim = applied.trim; helmSel = applied.sel; if (pl) pl.select = helmSel >= -1 && helmSel < ng ? helmSel : -1; }
    if (sp === me()) trim = mine === 'sails' ? kt : 0;
    else if (sp) { hostInput(sp, 'sails'); trim = applied.trim; }
    if (!pl) { if (!sp) trim = helmTrim; myTrim = mine === 'sails' ? kt : 0; boatInput.rudder = rudder; boatInput.trim = trim; boatInput.mainOnly = false; return rudder; }
    for (let i = 0; i < NG; i++) { hands[i] = false; gTrim[i] = 0; }
    for (let i = 0; i < ng; i++) {
      const id = pl.groups[i].id, holder = seats[id];
      if (!holder) continue;
      hands[i] = true;
      if (holder === me()) gTrim[i] = mine === id ? kt : 0;
      else { hostInput(holder, id); gTrim[i] = applied.trim; }
    }
    if (helmSel >= 0 && helmSel < ng) { if (!hands[helmSel]) { gTrim[helmSel] = helmTrim; hands[helmSel] = true; } }
    else if (!sp) trim = helmTrim;
    pl.hands = hands;
    const rate = 0.7 * ((boat.tune && boat.tune.sheetRate) || 1);
    if (!(boat.oars && boat.oars.out)) for (let i = 0; i < ng; i++) if (gTrim[i]) pl.trimGroup(i, gTrim[i], dt, rate);
    myTrim = mine === 'sails' ? kt : mine && groupIx(mine) >= 0 ? kt : 0;
    boatInput.rudder = rudder; boatInput.trim = trim; boatInput.mainOnly = true;   // shipyard.js: the groups are trimmed already
    return rudder;
  }

  function update(dt, t, input) {
    stepSlide(dt);
    const keys = input && input.keys;
    const kr = keys ? (held(keys, 'left') ? 1 : 0) - (held(keys, 'right') ? 1 : 0) : 0;
    const kt = keys ? (held(keys, 'forward') ? 1 : 0) - (held(keys, 'back') ? 1 : 0) : 0;
    const nm = netMode();
    if (nm !== mode) switchMode(nm);
    const h0 = boat.heading;

    if (mode === 'solo') {
      // Demo 1, unchanged at the helm. On deck (agent HC) she sails on with nobody steering: tiller amidships, the sheet
      // trimming itself as for a lone helm. With nobody aboard her sails come down and she drifts to a stop.
      const helm = player.mode === 'helm', tr = transitTo(), deck = !helm && (player.mode === 'crew' || tr === 'crew');
      if (tr === 'crew') { const b = player.debug.st.boardAt; my.lx = b.x; my.lz = b.z; my.vx = my.vz = 0; my.hPrev = NaN; my.ex = my.ez = 0; }   // climbing aboard onto the deck
      boatInput.rudder = helm ? kr : 0; boatInput.trim = helm ? kt : 0;
      boat.crewed = helm || deck;
      shipKeys(input && input.pressed, helm || (deck && my.lz > 2.0), helm ? 'helm' : null);   // X: the anchor from the helm or the bow
      if (deck) { const a0 = boat.autoTrim; boat.autoTrim = true; boat.update(dt, t, boatInput); boat.autoTrim = a0; }
      else boat.update(dt, t, helm ? boatInput : null);
      crew.yawDelta = boat.heading - h0;
      return;
    }
    clock += dt;
    followTack(dt);
    const seated = player.mode === 'helm' && !my.pend, atHelm = seated && my.seat === 'helm', atSails = seated && my.seat === 'sails';
    const atSheet = seated && SHEETS.has(my.seat) ? my.seat : null;          // 'sails' or a group's sheets
    const mine = atHelm ? 'helm' : atSheet;                                  // the station my keys work this frame
    const pressed = input && input.pressed;

    shipKeys(pressed, atHelm || (player.mode === 'crew' && !pinned() && my.lz > 2.0), mine);
    if (pinned() && my.seat === 'look' && pressed && pressed.has && held(pressed, 'pump')) callOut();
    // left the boat (over the side or ashore): give the place back
    const m = player.mode, tr = transitTo();
    if (my.want && !my.boarding && m !== 'helm' && m !== 'crew' && tr !== 'helm' && tr !== 'crew') { my.seat = null; ask(null); }
    // nobody is at her helm or on her deck without the place (task 3.3: on a boat with a limit she may have no room)
    else if (!my.pend && !my.boarding && clock > my.retryAt) fitSeat(m === 'helm' || m === 'crew' ? m : tr);

    if (mode === 'host') {
      // seats of players who are gone, and stations this boat no longer has (another boat was brought out)
      for (let i = 0; i < SEATS.length; i++) { const id = SEATS[i], p = seats[id]; if (p && ((p !== me() && !peerInfo(p)) || (!DECKS.includes(id) && !isStation(id)))) seats[id] = null; }
      if (boat.carries && boat.carries.n > 0) for (let i = SEATS.length - 1; i >= 0 && aboardCount() > boat.carries.n; i--) { const p = seats[SEATS[i]]; if (p && p !== me()) release(p); }   // (task 3.3: a boat that takes fewer than are aboard, the last places first)
      if (my.seat && !my.pend && !my.seat.startsWith('deck') && !isStation(my.seat) && (m === 'helm' || m === 'crew')) { if (m === 'helm') standUp(); my.seat = 'deck'; ask('deck'); }
      const rudder = hostHands(dt, kr, kt, mine);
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
      // every sail exactly: the main sheet in mrad, the apparent wind, and each sail group's sheet offset and reef
      snap.sq = Math.round(boat.sheet * 1000); snap.aw = Math.round(wrapPi(boat.awa || 0) * 1000); snap.as = r2(boat.aws || 0);
      const pl = planOf();
      if (pl) {
        const ng = Math.min(NG, pl.groups.length); spArr.length = 2 * ng;
        for (let i = 0; i < ng; i++) { spArr[2 * i] = Math.round(pl.groups[i].off * 1000); spArr[2 * i + 1] = pl.groups[i].reef | 0; }
        snap.sp = spArr;
      } else snap.sp = undefined;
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
        else if (tr === 'helm') { my.seat = hv; my.want = hv ? 'deck' : null; fitSeat('helm'); }   // still climbing to it: ask for the helm again
        else {
          if (player.mode === 'helm') standUp();
          if (hv) { my.want = hv.startsWith('deck') ? 'deck' : hv; my.seat = hv; if (SEATED.has(hv)) sit(hv); else if (PINNED.has(hv)) pin(hv); }
          else { my.seat = 'deck'; ask('deck'); }
        }
      }
      const pl = planOf(), sel = atHelm && pl && hostCv >= CREW_V ? pl.select : -1;
      boatInput.rudder = atHelm ? kr : 0;
      boatInput.trim = atSheet || (atHelm && (sel >= 0 ? !seats[pl.groups[sel] ? pl.groups[sel].id : ''] : !seats.sails)) ? kt : 0;
      myTrim = atSheet ? kt : 0;
      if (G.has) sampleBoat(dt);
      else { P.x = boat.position.x; P.z = boat.position.z; P.h = boat.heading; P.spd = 0; P.sheet = boat.sheet; P.hoist = -1; P.yawRate = 0; P.reef = -1; P.anchor = -1; P.kick = 0; P.awa = NaN; P.aws = NaN; P.gn = 0; cur.rud = 0; }
      boat.puppet = P;
      boat.crewed = !!seats.helm || anyAboard();
      applied.rudder = atHelm ? kr : cur.rud; applied.trim = 0;   // the tiller answers our own hand at once
      boat.update(dt, t, applied);
      if (mine) reefNews(mine);
      // inputs to the host while we hold a station. Climbing aboard to the helm takes longer than the silence after which the host
      // frees it (SEAT_STALE), so a hand that is on its way reports too, with the tiller amidships
      if (atHelm || atSheet || (tr === 'helm' && SEATED.has(my.seat) && !my.pend)) {
        inMsg.seat = my.seat; inMsg.rudder = boatInput.rudder; inMsg.trim = boatInput.trim; inMsg.seq = (inSeq = (inSeq + 1) % 100000);
        inMsg.sel = atHelm && hostCv >= CREW_V ? sel : undefined;
        net.setPresence(pIn); sentIn = true;
      } else if (sentIn) { net.setPresence(pNoIn); sentIn = false; }
    }
    crew.yawDelta = wrapPi(boat.heading - h0);
    // shipyard.js reads it for the sail chip (whose sheet W and S work) and the lookout's report
    boat.crewStation = (m === 'helm' || m === 'crew') && my.seat && (isStation(my.seat)) ? (my.seat === 'sails' && stations().length <= 2 ? null : my.seat) : null;
    fishNews();

    // where I am aboard, in boat space, for everyone else's picture of the deck. A station a client from before stations
    // does not know goes as cr.s 'deck' at its place, with the station in cr.st.
    const s = (player.mode === 'helm' || player.mode === 'crew') ? my.seat : null;
    if (s) {
      if (s === 'helm' || s === 'sails') { const P0 = s === 'helm' ? HELM : SAILS; crMsg.s = s; crMsg.st = undefined; crMsg.x = r2(P0.x); crMsg.z = r2(P0.z); crMsg.f = 0; }
      else if (OLD_SEATS.has(s) || s === 'deck' || !isStation(s)) { crMsg.s = s; crMsg.st = undefined; crMsg.x = r2(my.lx); crMsg.z = r2(my.lz); crMsg.f = r2(wrapPi(player.facing - boat.heading)); }
      else {
        const S = spotOf(s, _s2), standing = PINNED.has(s) && player.mode === 'crew';
        crMsg.s = 'deck'; crMsg.st = s; crMsg.x = r2(standing ? my.lx : S.x); crMsg.z = r2(standing ? my.lz : S.z);
        crMsg.f = r2(standing ? wrapPi(player.facing - boat.heading) : S.f);
      }
      crMsg.b = undefined;
      if (player.indoors && deckGroup) { deckGroup.updateWorldMatrix(true, false); deckGroup.worldToLocal(_tip.copy(player.position)); below[0] = r2(_tip.x); below[1] = r2(_tip.y); below[2] = r2(_tip.z); below[3] = r2(wrapPi(player.facing - boat.heading)); crMsg.b = below; }
      net.setPresence(pCr); sentCr = true;
    } else if (sentCr) { net.setPresence(pNoCr); sentCr = false; }

    syncVisuals(dt);
  }

  // Someone at the stern rod hooks a fish: everyone else aboard hears it (from their rod state, pl.a.rs 6 = fighting).
  let rodPeer = null, rodFight = false;
  function fishNews() {
    const holder = seats.rod;
    if (holder !== rodPeer) { rodPeer = holder; rodFight = false; }
    if (!holder || holder === me()) return;
    const info = peerInfo(holder), a = info && info.p && info.p.pl && info.p.pl.a, fight = !!a && (a.rs | 0) === 6;
    if (fight && !rodFight) say(`${nameOf(holder)} has a fish on at the stern rod.${player.mode === 'helm' && my.seat === 'helm' ? ' Ease her off a little.' : ''}`);
    rodFight = fight;
  }

  // The HUD line for the station I hold ('' at the helm, on deck or ashore: index.html keeps its own). act: what the
  // mouse does with the tool in hand.
  function stationHint(K, act = '') {
    if (mode === 'solo' || my.pend || !my.seat) return '';
    const s = my.seat, m = player.mode;
    if (m === 'helm' && SHEETS.has(s)) {
      const what = label(s);
      return `${K('W')} ${K('S')} trim ${what} · ${K('R')} reef ${s === 'sails' && stations().length > 2 ? 'it and every sail nobody works' : s === 'sails' ? '' : 'it'}`.replace(/ $/, '') + ` · ${K('E')} leave ${what}`;
    }
    if (m === 'crew' && pinned()) {
      if (s === 'look') return `Lookout: ${K('Q')} call what you see to everyone aboard · ${K('E')} leave the lookout`;
      if (s === 'rod') return `Stern rod: ${act} · ${K('E')} leave the rod`;
    }
    return '';
  }

  function placeOf(peer, out) {
    const e = rigs.get(peer);
    if (!e || !e.rig.root.visible) return false;
    e.rig.root.getWorldPosition(out);
    return true;
  }

  const crew = {
    offShift,
    update, seatOf, placeOf, seats, boatInput, prompt: '', yawDelta: 0, world: W, stations, stationHint,
    get mode() { return mode; },
    get ownBoatEnd() { return ownBoatEnd; },   // 'stay' | 'restore' | 'anchor': what the last session's end did with our own boat (tests)
    get mySeat() { return (player.mode === 'helm' || player.mode === 'crew') ? (mode === 'solo' ? (player.mode === 'helm' ? 'helm' : null) : my.seat) : null; },
    get aboard() { return player.mode === 'helm' || player.mode === 'crew'; },
    get pending() { return !!my.pend; },
    /** Where I stand on her deck in boat space (mode 'crew'; save-place.js writes it into a save). */
    get local() { return { x: my.lx, z: my.lz }; },
    deckY, constrain,
    /** Stand on deck at (lx, lz) in boat space, facing forward (coming up from the cabin, cabins.js). */
    // (player.placed counts these placements: camera.js keeps its plain view blend for them, the STAND_UP ease is for standing up)
    standAt(lx, lz) { const p = constrain({ x: lx, z: lz }); player.placed = (player.placed | 0) + 1; standUp(p.x, p.z); if (mode !== 'solo' && (boat.carries || !(my.seat && my.seat.startsWith('deck')))) { my.seat = 'deck'; ask('deck'); } },   // (task 3.3: a boat with a limit gives a place first; on every boat the helm or station held till now is free for a friend)
    get carries() { return boat.carries || null; },
    /** What a guest hears when the host's boat has no room for them, or '' (voyage.js Join the fleet). */
    get noRoom() { return mode === 'guest' && noRoomFor(me()) ? roomText(boat.carries) : ''; },
    debug: { mate(seat, c, dt, pl = null) { ensureExtras(); const e = rigFor('test', 'islander'); showAt(e, seat, c, dt, pl); return e; },   // (tests: a pretend friend aboard, drawn as a real one is)
      my, G, P, buf, snap, rigs, claim, release, aboardCount, noRoomFor, spotOf, label, get headHs() { return headHs; }, get hostCv() { return hostCv; }, get clock() { return clock; } },
  };
  return crew;
}

// ───────── Hands per mast (Phase 7, agent gear) ─────────
// On a boat with more than one sail group (the schooner, the three-master, the lugger, the ketch, the junk; and the headsails of
// every cutter-rigged boat) a member of your crew (roster.js: hired hands and rescued crew) can be stationed at one mast's sheet:
// 'm1', 'm2', 'm3' (the second, third and fourth mast's sail: the same stations a co-op crewmate takes; m3 is the barque's Fore) or 'head' (the headsails). A hand at a
// mast trims that sail to the wind while you sail, as a self-tailing winch does, and keeps that sail on the reef you set at the
// helm. The 'sails' hand (travel.js) still trims every sail at once. The helm's own mainsail (the first mast) stays yours.
// Solo and host only, and never a group a player holds (plan.hands). With no hand at a mast nothing here touches the boat, so
// the sailing trace is unchanged.
export const MAST_JOBS = ['m1', 'm2', 'm3', 'head'];
export const MAST_TUNE = { rate: 0.4 };   // how fast a hand brings the sheet to its best, rad/s (the self-tailing winches' rate)
/** The mast stations of a sail plan (shipyard.js createSailPlan): [{ id, name }] in the order of its groups; [] for one sail group or none. */
export function mastJobs(plan) {
  if (!plan || !plan.groups || !plan.groups.length) return [];
  return plan.groups.filter((g) => MAST_JOBS.includes(g.id)).map((g) => ({ id: g.id, name: g.name }));
}
/** One step of a hand at group g: the sheet eased toward the group's best (g.ideal), relative to the main sheet. */
export function handTrim(g, main, dt, rate = MAST_TUNE.rate) {
  const want = g.ideal - main - g.off, k = rate * dt;
  g.off += want < -k ? -k : want > k ? k : want;
}
/** createMastHands({ boat, yard, player, roster, net? }) -> { update? , active(), names }: wraps boat.update (call after travel.js). */
export function createMastHands({ boat, yard, player, roster, net = null }) {
  const st = boat.debug && boat.debug.st;
  const solo = () => !net || !net.mode || net.mode === 'solo' || net.mode === 'host';
  const mine = () => !yard || yard.shown === yard.record;
  const working = [null, null, null, null];   // per group: the member at it this frame, or null
  let any = false;
  function refresh() {
    any = false; working.fill(null);
    const plan = boat.plan; if (!plan || !roster || !solo() || !mine() || !(player.mode === 'helm' || player.mode === 'crew') || boat.puppet) return;
    for (let i = 0; i < plan.groups.length && i < working.length; i++) {
      const id = plan.groups[i].id; if (!MAST_JOBS.includes(id) || (plan.hands && plan.hands[i])) continue;
      const m = roster.at(id); if (m && m.status === 'crew') { working[i] = m; any = true; }
    }
  }
  const base = boat.update;
  boat.update = (dt, t, input) => {
    refresh();
    if (any && st) {
      const plan = boat.plan, main = st.sheet;
      for (let i = 0; i < plan.groups.length && i < working.length; i++) if (working[i] && plan.select !== i) handTrim(plan.groups[i], main, dt);
    }
    return base(dt, t, input);
  };
  return { active: () => any, at: (i) => working[i] || null, jobs: () => mastJobs(boat.plan) };
}
