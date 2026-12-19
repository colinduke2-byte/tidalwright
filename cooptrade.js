// Tidewright: co-op trading and gifting (Phase 7, agent modes). In a game with friends you can give a catch, a find or a boat part
// to another player, offer one for sale at a price, and run a shared stall at the market on Driftwood Key that sells to the
// townsfolk while you are away. What you are given waits in your gift crate until you take it.
//
//   const ct = createCoopTrade({ state, net, coop, market, boat, player, menu, modes, economy });   // after coophome, market, modes
//   ct.update(dt)                     once per frame of play (index.html, next to coophome.update): the stall's sales, deliveries
//   ct.open(tab) / close() / isOpen   the Trade panel (pause menu: Trade with friends; E at the shared stall opens its tab)
//   ct.give(peer, src) / offer(peer, src, price) / accept(key) / decline(key) / cancel(id)
//   ct.putOnStall(src, price) / takeBack(id) / takeGift(i) / takeAll()        what the panel's buttons call (tests call them too)
//     src: { from: 'bag' | 'hold', id } for a fish or find, { from: 'store', k, lv } for a boat part in the shipyard storage
//   ct.lots() / book() / inbox()      what there is to trade, the host's book as seen here, the gift crate
//   ct.priceOf(lot)                   the fair price: economy.js when it is wired, else the market's price (see fairPrice)
//
// THE RULES (also in the report):
//  - The host keeps the book (offers and the shared stall) and publishes it as sharedW.ct; nothing is ever in two places. A thing
//    you give, offer or put on the stall leaves your bag, hold or storage at once and is held for you ("in escrow", state.g.ctrade.esc)
//    until the host hands it on. If the game ends first, or the other player leaves, it comes back to your gift crate.
//  - A gift and a bought lot go to the receiver's gift crate (state.g.ctrade.inbox), never straight into a full bag: E at the
//    crate's tab moves it to the bag (or the hold near the boat), a part to the shipyard storage. A gift is final once it arrived.
//  - A sale: the buyer pays when accepting; the seller is paid when the host hands the lot over. An offer that was withdrawn in the
//    meantime gives the buyer the coins back.
//  - The shared stall sells one lot every COOP_TRADE.stallEvery seconds of the host's play, oldest first, at the price set when it
//    was put up (the fair price), and pays whoever put it there. Any player may take their own lots back.
//  - A Creative sandbox never trades with a normal game (money is no object there): both sides must be Creative, or neither.
//  - Prices: fairPrice() asks economy.js (the market agent's island prices) when index.html passes it, else the home market's
//    price of the day (market.price). This is the one function to change when economy.js lands.
//
// Wire (all through the host, like coophome.js): a guest asks with coop.send (net.request); the host answers through its own
// delivery list in sharedW.ct.d, which each guest confirms in its presence (cta: delivery ids). The host gives up on an
// unconfirmed delivery after COOP_TRADE.ackWait seconds or when that guest leaves; a gift then goes back to its giver.
// Lots on the wire are short arrays: a fish or find ['f', speciesId, kg, m, age in days, method, loot, name], a part ['p', key, level].
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { UPGRADES as PARTS } from './shipyard.js';
import { REQ_FULL } from './net.js';   // the line when the host has not answered a guest's last requests

// ───────────────────────────── the numbers (one table, for tuning) ─────────────────────────────
export const COOP_TRADE = {
  maxOffers: 5,       // open offers in the whole game (the host's presence carries them: keep it small)
  maxStall: 6,        // lots on the shared stall at once
  maxInbox: 40,       // things waiting in one gift crate
  maxEscrow: 12,      // things one player has given, offered or put up that the host has not handed on yet
  stallEvery: 40,     // s of the host's play between two sales at the shared stall
  stallK: 1,          // the stall asks the fair price times this
  partResale: 0.5,    // a boat part's fair price: this share of its shipyard price (as a used boat sells for half)
  ackWait: 45,        // s the host waits for a guest to confirm a delivery
  stallReach: 3,      // m from the shared stall's spot to use it
  stallSide: -2.6,    // m along the market stall's front: the shared stall's spot (modes.js puts the meal at +2.6)
  holdReach: 30,      // m from the boat to give from the hold (market.js SELL_FROM_HOLD_RADIUS)
  priceMax: 1000000,
  soldLines: 3,       // sale lines the stall shows
  tick: 0.25,         // s between delivery checks
};
const DAY = 20 * 60;   // state.js DAY_SECONDS

// ───────────────────────────── pure functions (node tests) ─────────────────────────────
const r2 = (v) => Math.round(v * 100) / 100;
const SP_RE = /^[A-Za-z0-9_-]{1,40}$/;
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, n) : '');

/** A fish or find from a save -> a lot. Its age (days since caught) travels instead of a catch day, so freshness is kept. */
export function lotOfItem(item, day, time) {
  const age = Math.max(0, (day - (item.caughtDay ?? day)) + (time - (item.caughtTime ?? time)) / DAY);
  return ['f', String(item.speciesId), r2(item.weight), r2(item.length || 0), r2(age), str(item.method || '', 12), item.loot ? (typeof item.loot === 'string' ? str(item.loot, 40) : 1) : 0, str(item.name || '', 24)];
}
export const lotOfPart = (k, lv) => ['p', k, lv | 0];
/** A lot as one short string, for a request to the host (net.js passes only numbers and strings of up to 64 characters in a
 *  request). The name is cut to fit; the receiver falls back on the species id. */
export function lotToStr(lot) {
  const head = lot.slice(0, 7).map((v) => String(v).replace(/\|/g, '')).join('|');
  if (lot[0] === 'p') return lot.join('|');
  const room = 63 - head.length;
  return room > 0 ? `${head}|${String(lot[7] || '').replace(/\|/g, '').slice(0, room)}` : head;
}
export function lotFromStr(s) {
  if (typeof s !== 'string') return null;
  const a = s.split('|');
  if (a[0] === 'p') return cleanLot(['p', a[1], +a[2]]);
  if (a[0] !== 'f') return null;
  return cleanLot(['f', a[1], +a[2], +a[3], +a[4], a[5] || '', a[6] === '1' ? 1 : a[6] === '0' || !a[6] ? 0 : a[6], a[7] || '']);
}
/** A received lot, checked: null when it is not a fish, find or part this game knows. */
export function cleanLot(a) {
  if (!Array.isArray(a)) return null;
  if (a[0] === 'p') { const k = a[1], lv = a[2] | 0; return typeof k === 'string' && Object.prototype.hasOwnProperty.call(PARTS, k) && lv >= 1 && lv <= PARTS[k].levels.length ? ['p', k, lv] : null; }
  if (a[0] !== 'f' || typeof a[1] !== 'string' || !SP_RE.test(a[1])) return null;
  const w = +a[2], l = +a[3], age = +a[4];
  if (!(w > 0 && w <= 5000) || !(l >= 0 && l <= 50) || !(age >= 0 && age <= 3650)) return null;
  const loot = typeof a[6] === 'string' ? str(a[6], 40) : a[6] ? 1 : 0;
  return ['f', a[1], r2(w), r2(l), r2(age), str(a[5], 12), loot, str(a[7], 24)];
}
/** A lot -> an item for a save (without an id: state.giveItem gives it one), dated against this player's clock. */
export function itemOfLot(lot, day, time) {
  const t = day * DAY + time - lot[4] * DAY, cd = Math.floor(t / DAY);
  const it = { speciesId: lot[1], name: lot[7] || lot[1], length: lot[3], weight: lot[2], method: lot[5] || 'gift', caughtDay: cd, caughtTime: t - cd * DAY };
  if (lot[6]) it.loot = lot[6] === 1 ? true : lot[6];
  return it;
}
export function lotLabel(lot) {
  if (!lot) return 'something';
  if (lot[0] === 'p') { const U = PARTS[lot[1]], L = U && U.levels[lot[2] - 1]; return L ? `${L.name} (${U.name.toLowerCase()})` : 'a boat part'; }
  return `${lot[7] || lot[1]}, ${lot[2] < 10 ? lot[2].toFixed(1) : Math.round(lot[2])} kg`;
}
/** The fair price of a lot. economy: economy.js when index.html passes it (priceOf(item) or price(item)); market: market.js.
 *  economy.priceOf(item) prices a fish (the market's stall price) and a part ({ part: { k, lv } }); when it has no price (0) the market's or
 *  the shipyard's own price below is used, so the stall never sells for nothing. */
export function fairPrice(lot, { economy = null, market = null, day = 1, time = 0 } = {}) {
  if (!lot) return 0;
  const fn = economy && (typeof economy.priceOf === 'function' ? economy.priceOf : typeof economy.price === 'function' ? economy.price : null);
  if (lot[0] === 'p') {   // economy.js first (the one price source), else half the shipyard price
    if (fn && typeof economy.priceOf === 'function') { try { const p = fn.call(economy, { part: { k: lot[1], lv: lot[2] } }); if (Number.isFinite(p) && p > 0) return Math.round(p); } catch (e) { /* the shipyard's price below */ } }
    const L = PARTS[lot[1]] && PARTS[lot[1]].levels[lot[2] - 1]; return L && Number.isFinite(L.price) ? Math.round(L.price * COOP_TRADE.partResale) : 0;
  }
  const item = itemOfLot(lot, day, time);
  if (fn) { try { const p = fn.call(economy, item); if (Number.isFinite(p) && (p > 0 || fn !== economy.priceOf)) return Math.max(0, Math.round(p)); } catch (e) { /* the market's price below */ } }
  if (market && typeof market.price === 'function') { const p = market.price(item); if (Number.isFinite(p)) return Math.max(0, Math.round(p)); }
  return 0;
}
export const cleanPrice = (p) => Math.max(0, Math.min(COOP_TRADE.priceMax, Math.round(+p) || 0));
/** A Creative sandbox trades only with another Creative game. */
export const canTrade = (meCreative, otherCreative) => !!meCreative === !!otherCreative;

// The host's book. offers: { id, from, to, lot, price, name } (name: the seller's), stall: { id, owner, lot, price, name }.
export const emptyBook = () => ({ offers: [], stall: [], sold: [] });
export function bookOffer(B, o) {
  if (B.offers.some((x) => x.from === o.from && x.id === o.id)) return { ok: true, dup: true };
  if (B.offers.length >= COOP_TRADE.maxOffers) return { ok: false, reason: `There are already ${COOP_TRADE.maxOffers} offers open in this game. Wait for one to be taken or withdrawn.` };
  if (o.from === o.to) return { ok: false, reason: 'You cannot sell to yourself.' };
  B.offers.push({ id: o.id, from: o.from, to: o.to, lot: o.lot, price: cleanPrice(o.price), name: str(o.name, 16) });
  return { ok: true };
}
export function bookTake(B, from, id) { const i = B.offers.findIndex((x) => x.from === from && x.id === id); return i < 0 ? null : B.offers.splice(i, 1)[0]; }
export function bookStallPut(B, s) {
  if (B.stall.some((x) => x.owner === s.owner && x.id === s.id)) return { ok: true, dup: true };
  if (B.stall.length >= COOP_TRADE.maxStall) return { ok: false, reason: `The shared stall holds ${COOP_TRADE.maxStall} lots and it is full. Wait for a sale or take one back.` };
  B.stall.push({ id: s.id, owner: s.owner, lot: s.lot, price: cleanPrice(s.price), name: str(s.name, 16) });
  return { ok: true };
}
export function bookStallTake(B, owner, id) { const i = B.stall.findIndex((x) => x.owner === owner && x.id === id); return i < 0 ? null : B.stall.splice(i, 1)[0]; }
/** The stall's next sale: the oldest lot. Returns it (and logs the line) or null. */
export function bookStallSell(B) {
  const s = B.stall.shift(); if (!s) return null;
  B.sold.push(`${s.name || 'A friend'}: ${s.lot[0] === 'f' ? s.lot[7] || s.lot[1] : lotLabel(s.lot)} sold for ${s.price} coins.`.slice(0, 64));   // (presence strings stop at 64)
  while (B.sold.length > COOP_TRADE.soldLines) B.sold.shift();
  return s;
}
/** A player left: their offers and stall lots go, and so do offers made to them. Returns what was removed. */
export function bookDropPeer(B, peer) {
  const offers = B.offers.filter((o) => o.from === peer || o.to === peer), stall = B.stall.filter((s) => s.owner === peer);
  B.offers = B.offers.filter((o) => !offers.includes(o)); B.stall = B.stall.filter((s) => !stall.includes(s));
  return { offers, stall };
}
/** The book on the wire, kept small (the host's whole presence has a 3 KiB budget): each peer id once in `p`, and the others
 *  by their place in it; each name once in `m`. sharedW.ct = { n, p: [peer], m: [name], o: [[id, from, to, lot, price]],
 *  s: [[id, owner, lot, price]], l: [lines], d: deliveries }. */
export function encodeBook(B, n, deliveries = []) {
  const p = [], m = [], at = (peer, name) => { let i = p.indexOf(peer); if (i < 0) { i = p.push(peer) - 1; m[i] = ''; } if (name) m[i] = name; return i; };
  const o = B.offers.map((x) => [x.id, at(x.from, x.name), at(x.to), x.lot, x.price]), s = B.stall.map((x) => [x.id, at(x.owner, x.name), x.lot, x.price]);
  return { n, p, m, o, s, l: B.sold.slice(), d: deliveries };
}
export function decodeBook(w) {
  const B = emptyBook(); if (!w || typeof w !== 'object') return B;
  const P = Array.isArray(w.p) ? w.p : [], N = Array.isArray(w.m) ? w.m : [], peer = (i) => (Number.isInteger(i) && typeof P[i] === 'string' ? P[i] : null), name = (i) => str(N[i], 16);
  for (const o of Array.isArray(w.o) ? w.o : []) { const lot = Array.isArray(o) && cleanLot(o[3]); if (lot && peer(o[1]) && peer(o[2])) B.offers.push({ id: o[0] | 0, from: peer(o[1]), to: peer(o[2]), lot, price: cleanPrice(o[4]), name: name(o[1]) }); }
  for (const s of Array.isArray(w.s) ? w.s : []) { const lot = Array.isArray(s) && cleanLot(s[2]); if (lot && peer(s[1])) B.stall.push({ id: s[0] | 0, owner: peer(s[1]), lot, price: cleanPrice(s[3]), name: name(s[1]) }); }
  for (const l of Array.isArray(w.l) ? w.l : []) if (typeof l === 'string') B.sold.push(l);
  return B;
}
/** Deliveries addressed to `self` that this player has not had yet. A delivery: [gid, to, kind, coins, ref, name, lot]. */
export function decodeDeliveries(w, self, seen) {
  const out = [];
  for (const d of w && Array.isArray(w.d) ? w.d : []) {
    if (!Array.isArray(d) || d[1] !== self || typeof d[0] !== 'string' || seen.has(d[0])) continue;
    seen.add(d[0]);
    out.push({ gid: d[0], kind: str(d[2], 8), coins: cleanPrice(d[3]), ref: d[4] | 0, name: str(d[5], 16), lot: d[6] == null ? null : cleanLot(d[6]) });
  }
  return out;
}
export const emptyTrade = () => ({ inbox: [], esc: [], n: 0 });
export function migrateTrade(t) {
  const out = emptyTrade(); if (!t || typeof t !== 'object') return out;
  for (const e of Array.isArray(t.inbox) ? t.inbox.slice(0, COOP_TRADE.maxInbox * 2) : []) { const lot = e && cleanLot(e.lot); if (lot) out.inbox.push({ lot, from: str(e.from, 16), day: e.day | 0, item: e.item && typeof e.item === 'object' ? e.item : null }); }
  for (const e of Array.isArray(t.esc) ? t.esc : []) { const lot = e && cleanLot(e.lot); if (lot) out.esc.push({ id: e.id | 0, w: e.w === 's' ? 's' : e.w === 'g' ? 'g' : 'o', to: str(e.to, 64), lot, price: cleanPrice(e.price), item: e.item && typeof e.item === 'object' ? e.item : null }); }
  out.n = Math.max(0, t.n | 0);
  return out;
}

// ───────────────────────────── the game side ─────────────────────────────
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const CSS = `
.twct { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(4,14,22,0.4); font: 400 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #eaf7ff; }
.twct-p { width: min(640px, calc(100vw - 32px)); max-height: calc(100vh - 40px); overflow: auto; background: rgba(8,30,46,0.95); border: 1px solid rgba(190,230,255,0.22); border-radius: 12px; padding: 14px 18px 16px; }
.twct-p header { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.twct-p h2 { margin: 0; font-size: 18px; font-weight: 600; }
.twct-tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 8px; }
.twct button { font: inherit; color: #eaf7ff; background: rgba(255,255,255,0.08); border: 1px solid rgba(190,230,255,0.25); border-radius: 7px; padding: 4px 10px; cursor: pointer; }
.twct button:hover, .twct button:focus-visible { background: rgba(255,255,255,0.16); outline: none; }
.twct button.on { background: #ffd27a; color: #10232f; border-color: #ffd27a; }
.twct button:disabled { opacity: 0.45; cursor: default; }
.twct-row { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; padding: 6px 0; border-top: 1px solid rgba(190,230,255,0.1); }
.twct-row span small { display: block; color: #a9cbe0; font-size: 12px; }
.twct-row div { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
.twct input[type=number] { width: 6.5em; font: inherit; color: #eaf7ff; background: rgba(0,0,0,0.25); border: 1px solid rgba(190,230,255,0.25); border-radius: 6px; padding: 3px 6px; }
.twct-p p { margin: 6px 0; color: #cfe6f3; }
.twct-note { font-size: 12px; color: #a9cbe0; }
.twct-msg { min-height: 1.4em; color: #ffd27a; }
`;
const TABS = [['give', 'Give or sell'], ['offers', 'Offers'], ['stall', 'Shared stall'], ['crate', 'Gift crate']];

export function createCoopTrade({ state, net = null, coop = null, market = null, boat = null, player = null, menu = null, modes = null, economy = null } = {}) {
  const mode = () => (net && (net.mode === 'host' || net.mode === 'guest') ? net.mode : 'solo');
  const self = () => (net && net.selfPeer) || 'self';
  const T = () => (state.g.ctrade = state.g.ctrade && Array.isArray(state.g.ctrade.inbox) && Array.isArray(state.g.ctrade.esc) ? state.g.ctrade : migrateTrade(state.g.ctrade));
  const creative = () => !!(modes && modes.isCreative);
  const say = (t) => { if (player && player.say) player.say(t, player._t); else state.emit('message', t); };
  const nameOf = (peer) => { if (peer === self()) return 'You'; if (coop && coop.peerName) return coop.peerName(peer); return 'Your friend'; };
  const myName = () => { if (!net) return 'A friend'; for (const i of net.peers()) if (i.isMe || i.peer === self()) return i.name || 'A friend'; return 'A friend'; };
  const friends = () => (net && mode() !== 'solo' ? net.peers().filter((i) => !i.isMe && i.peer !== self()) : []);
  const peerCreative = (peer) => { if (peer === self()) return creative(); for (const i of net ? net.peers() : []) if (i.peer === peer) return !!(i.p && i.p.ctc); return false; };
  const priceOf = (lot) => fairPrice(lot, { economy: typeof economy === 'function' ? economy() : economy, market, day: state.g.day, time: state.g.time });
  const changed = () => { state.emit('change'); if (state.save) state.save(); render(); };
  const toInbox = (lot, from, item = null) => { const t = T(); t.inbox.push({ lot, from: str(from, 16), day: state.g.day | 0, item }); };
  if (net && net.setPresence) net.setPresence({ ctc: creative() ? 1 : null });
  state.on('mode', () => { if (net && net.setPresence) net.setPresence({ ctc: creative() ? 1 : null }); });

  // ───── the host's side: the book, the deliveries, the stall ─────
  let B = emptyBook(), run = 0, gseq = 0, sellT = 0, dirty = true;
  const dl = [];   // pending deliveries: { gid, to, kind, coins, ref, name, lot, at, lost }
  let clock = 0;
  function publish() {
    if (mode() !== 'host' || !coop) return;
    const empty = !B.offers.length && !B.stall.length && !B.sold.length && !dl.length;
    coop.publish('ct', empty ? null : encodeBook(B, `${self()}:${run}`, dl.map((d) => [d.gid, d.to, d.kind, d.coins, d.ref, d.name, d.lot])));
    if (net.setPresence) net.setPresence({});   // a heartbeat publish carries it; this sends it sooner
    dirty = false;
  }
  /** The host hands something to a player: to itself at once, to a guest through the delivery list. done(): once it has arrived
   *  (the guest confirmed it); lost(): when it never arrives. */
  function deliver(to, kind, { coins = 0, ref = 0, name = '', lot = null, lost = null, done = null } = {}) {
    if (to === self()) { receive({ kind, coins, ref, name, lot }); if (done) done(); return; }
    dl.push({ gid: `${run.toString(36)}.${(++gseq).toString(36)}`, to, kind, coins, ref, name: str(name, 16), lot, at: clock, lost, done }); dirty = true;
  }
  const back = (to, ref, why) => deliver(to, 'back', { ref, name: why });
  function handle(peer, req) {
    if (mode() === 'guest' || !req || typeof req.k !== 'string' || !req.k.startsWith('ct')) return;
    const a = req.args && typeof req.args === 'object' ? req.args : req;   // net.request(kind, args): the args ride in the request itself (net.js cleanReq)
    const from = peer === 'self' ? self() : peer, fromName = from === self() ? myName() : nameOf(from);
    const lot = typeof a.lot === 'string' ? lotFromStr(a.lot) : null, id = (a.cid | 0) || 0;
    switch (req.k) {
      case 'ctGive': {
        if (!lot) return;
        if (!canTrade(peerCreative(from), peerCreative(a.to)) || !(a.to === self() || friends().some((f) => f.peer === a.to))) { back(from, id, 'k'); break; }
        const toName = a.to === self() ? myName() : nameOf(a.to);   // the giver's hold is let go only once the gift has arrived
        deliver(a.to, 'item', { name: fromName, lot, lost: () => back(from, id, 'x'), done: () => deliver(from, 'given', { ref: id, name: toName }) });
        break;
      }
      case 'ctOffer': {
        if (!lot) return;
        if (!canTrade(peerCreative(from), peerCreative(a.to)) || !(a.to === self() || friends().some((f) => f.peer === a.to))) { back(from, id, 'k'); break; }
        const r = bookOffer(B, { id, from, to: a.to, lot, price: a.price, name: fromName });
        if (!r.ok) { back(from, id, 'f'); break; }
        if (!r.dup && a.to === self()) say(`${fromName} offers you ${lotLabel(lot)} for ${cleanPrice(a.price)} coins. Open Trade with friends to answer.`);
        else if (!r.dup) deliver(a.to, 'note', { name: fromName });
        dirty = true; break;
      }
      case 'ctBuy': {
        const o = B.offers.find((x) => x.from === a.from && x.id === id);
        const paid = cleanPrice(a.price);
        if (!o || o.to !== from || o.price !== paid) { deliver(from, 'coins', { coins: paid, name: 'g' }); break; }
        bookTake(B, o.from, o.id);
        deliver(from, 'item', { name: o.name, lot: o.lot });
        deliver(o.from, 'paid', { coins: o.price, ref: o.id, name: fromName });
        dirty = true; break;
      }
      case 'ctDrop': {   // the buyer declines, or the seller withdraws
        const o = B.offers.find((x) => x.from === a.from && x.id === id);
        if (!o || (from !== o.from && from !== o.to)) break;
        bookTake(B, o.from, o.id); back(o.from, o.id, from === o.from ? 'c' : 'd');
        if (from === o.from && o.to !== self()) deliver(o.to, 'note', { name: '' });
        dirty = true; break;
      }
      case 'ctStall': {
        if (!lot) return;
        const r = bookStallPut(B, { id, owner: from, lot, price: a.price, name: fromName });
        if (!r.ok) back(from, id, 's'); else dirty = true;
        break;
      }
      case 'ctUnstall': { const s = bookStallTake(B, from, id); if (s) { back(from, id, 'u'); dirty = true; } break; }
      default:
    }
  }
  if (net && net.onRequest) net.onRequest((peer, req) => handle(peer, req));

  function hostStall(dt) {   // every frame of the host's play (no allocation): the stall sells
    if (!B.stall.length) { sellT = 0; return; }
    sellT += dt;
    if (sellT < COOP_TRADE.stallEvery) return;
    sellT = 0; const s = bookStallSell(B);
    if (s) { deliver(s.owner, 'paid', { coins: s.price, ref: s.id, name: '' }); dirty = true; }
  }
  const peerInfo = (peer) => { for (const i of net.peers()) if (i.peer === peer) return i; return null; };
  function hostTick() {   // a few times a second: deliveries the guest has confirmed go; ones that never arrive are given up
    for (let k = dl.length - 1; k >= 0; k--) {
      const d = dl[k], p = peerInfo(d.to), acks = p && p.p && Array.isArray(p.p.cta) ? p.p.cta : null;
      if (acks && acks.includes(d.gid)) { dl.splice(k, 1); dirty = true; if (d.done) d.done(); continue; }
      if (!p || clock - d.at > COOP_TRADE.ackWait) { dl.splice(k, 1); dirty = true; if (d.lost) d.lost(); }
    }
    if (dirty) publish();
  }

  // ───── every player's side: what the host hands over ─────
  const seen = new Set(), acks = [];
  let lastNonce = null;
  function receive(d) {
    const t = T(), e = (ref) => { const i = t.esc.findIndex((x) => x.id === ref); return i < 0 ? null : t.esc.splice(i, 1)[0]; };
    switch (d.kind) {
      case 'item': {
        if (!d.lot) return;
        toInbox(d.lot, d.name);
        say(`${d.name || 'A friend'} sent you ${lotLabel(d.lot)}. It is in your gift crate.`);
        break;
      }
      case 'given': { const x = e(d.ref); if (x) say(`${d.name || 'Your friend'} has your gift: ${lotLabel(x.lot)}.`); break; }
      case 'paid': {
        const x = e(d.ref);
        if (d.coins > 0) state.addMoney(d.coins);
        say(x ? (d.name ? `${d.name} bought your ${lotLabel(x.lot)} for ${d.coins} coins.` : `The shared stall sold your ${lotLabel(x.lot)} for ${d.coins} coins.`) : `You were paid ${d.coins} coins.`);
        break;
      }
      case 'back': {
        const x = e(d.ref); if (!x) return;
        toInbox(x.lot, 'You', x.item);
        say({ c: `You withdrew your offer. ${lotLabel(x.lot)} is in your gift crate.`, d: `Your offer was declined. ${lotLabel(x.lot)} is back in your gift crate.`,
          u: `You took ${lotLabel(x.lot)} back from the shared stall. It is in your gift crate.`, s: 'The shared stall is full. Your lot is back in your gift crate.',
          f: `There are already ${COOP_TRADE.maxOffers} offers open in this game. Your lot is back in your gift crate.`,
          k: 'A Creative sandbox and a normal game cannot trade. Your lot is back in your gift crate.',
          x: `Your gift did not arrive: the other player left. ${lotLabel(x.lot)} is back in your gift crate.` }[d.name] || `${lotLabel(x.lot)} is back in your gift crate.`);
        break;
      }
      case 'coins': { if (d.coins > 0) state.addMoney(d.coins); say(`The offer was gone before you took it. Your ${d.coins} coins are back.`); break; }
      case 'note': { if (d.name) say(`${d.name} has an offer for you. Open Trade with friends in the pause menu to answer.`); break; }
      default: return;
    }
    changed();
  }
  function guestTick() {
    const w = coop && coop.hostW ? coop.hostW('ct') : null;
    if (!w) return;
    if (w.n !== lastNonce) { lastNonce = w.n; seen.clear(); acks.length = 0; }
    const got = decodeDeliveries(w, self(), seen);
    for (const d of got) { receive(d); acks.push(d.gid); }
    if (got.length) { while (acks.length > 24) acks.shift(); net.setPresence({ cta: acks.slice() }); }
  }

  // ───── the session starts or ends ─────
  function returnEscrow(why) {
    const t = T(); if (!t.esc.length) return;
    const n = t.esc.length;
    for (const x of t.esc.splice(0)) toInbox(x.lot, 'You', x.item);
    say(`${why} ${n === 1 ? 'What you had given or put up is' : `The ${n} things you had given or put up are`} back in your gift crate.`);
    changed();
  }
  if (net && net.on) {
    net.on('mode', (m) => {
      if (m === 'host') { run = (run + 1) % 1296; B = emptyBook(); dl.length = 0; dirty = true; }
      if (m === 'solo') { B = emptyBook(); dl.length = 0; lastNonce = null; seen.clear(); acks.length = 0; returnEscrow('The game with friends ended.'); }
      if (net.setPresence) net.setPresence({ ctc: creative() ? 1 : null, cta: null });
      render();
    });
    net.on('peerLeave', (info) => {
      if (mode() !== 'host' || !info || !info.peer) return;
      const r = bookDropPeer(B, info.peer);
      for (const o of r.offers) if (o.from !== info.peer) back(o.from, o.id, 'x');   // my offers to the one who left come back
      if (r.offers.length || r.stall.length) dirty = true;
    });
  }
  state.on('load', () => { state.g.ctrade = migrateTrade(state.g.ctrade); const t = T(); if (t.esc.length && mode() === 'solo') { for (const x of t.esc.splice(0)) toInbox(x.lot, 'You', x.item); } render(); });

  // ───── what a player can do ─────
  const nearBoat = () => !!(boat && player && player.position && (player.mode === 'helm' || player.mode === 'crew' || Math.hypot(player.position.x - boat.position.x, player.position.z - boat.position.z) < COOP_TRADE.holdReach));
  function lots() {
    const out = [], g = state.g;
    for (const f of g.bag) out.push({ src: { from: 'bag', id: f.id }, lot: lotOfItem(f, g.day, g.time), where: 'Bag' });
    if (nearBoat()) for (const f of g.hold) out.push({ src: { from: 'hold', id: f.id }, lot: lotOfItem(f, g.day, g.time), where: 'Hold' });
    const st = g.yard && Array.isArray(g.yard.store) ? g.yard.store : [];
    st.forEach((p) => { if (p && cleanLot(lotOfPart(p.k, p.lv))) out.push({ src: { from: 'store', k: p.k, lv: p.lv }, lot: lotOfPart(p.k, p.lv), where: 'Shipyard storage' }); });
    for (const L of out) L.price = priceOf(L.lot);
    return out;
  }
  /** Takes a thing out of the bag, hold or storage. Returns { lot, item } or a reason. */
  function takeOut(src) {
    const g = state.g;
    if (!src) return { reason: 'Choose something to give first.' };
    if (src.from === 'store') {
      const st = g.yard && Array.isArray(g.yard.store) ? g.yard.store : [], i = st.findIndex((p) => p && p.k === src.k && p.lv === (src.lv | 0));
      if (i < 0) return { reason: 'That part is no longer in your shipyard storage.' };
      const p = st.splice(i, 1)[0]; return { lot: lotOfPart(p.k, p.lv), item: null };
    }
    if (src.from === 'hold' && !nearBoat()) return { reason: 'Go to your boat to take fish from the hold.' };
    const arr = src.from === 'hold' ? g.hold : g.bag, i = arr.findIndex((f) => f.id === src.id);
    if (i < 0) return { reason: 'That is no longer in your bag or hold.' };
    const f = arr.splice(i, 1)[0]; return { lot: lotOfItem(f, g.day, g.time), item: f };
  }
  function putBack(lot, item) {
    if (lot[0] === 'p') { if (state.g.yard && Array.isArray(state.g.yard.store)) state.g.yard.store.push({ k: lot[1], lv: lot[2] }); return; }
    toInbox(lot, 'You', item);
  }
  function check(to) {
    if (mode() === 'solo') return 'Trading needs a game with friends. Host or join one from the pause menu.';
    if (to != null && !friends().some((f) => f.peer === to)) return 'That player is not in this game any more.';
    if (to != null && !canTrade(creative(), peerCreative(to))) return 'A Creative sandbox and a normal game cannot trade.';
    if (T().esc.length >= COOP_TRADE.maxEscrow) return `You already have ${COOP_TRADE.maxEscrow} things on their way. Wait for them to be handed on.`;
    return '';
  }
  function escrowSend(kind, w, src, extra) {
    const t = T(), r = takeOut(src); if (!r.lot) return { ok: false, reason: r.reason };
    const id = ++t.n;
    if (typeof extra.price === 'function') extra = { ...extra, price: extra.price(r.lot) };
    t.esc.push({ id, w, to: extra.to || '', lot: r.lot, price: cleanPrice(extra.price), item: r.item });
    const args = { ...extra, cid: id, lot: lotToStr(r.lot) };
    if (coop) { if (!coop.send(kind, args) && mode() === 'guest') { t.esc.pop(); if (r.item) (src.from === 'hold' ? state.g.hold : state.g.bag).push(r.item); else putBack(r.lot, null); changed(); return { ok: false, reason: REQ_FULL }; } }   // refused: it comes back
    else handle('self', { k: kind, ...args });
    changed();
    return { ok: true, id, lot: r.lot };
  }
  function give(to, src) {
    const why = check(to); if (why) return { ok: false, reason: why };
    const r = escrowSend('ctGive', 'g', src, { to });
    return r.ok ? { ...r, text: `You give ${lotLabel(r.lot)} to ${nameOf(to)}.` } : r;
  }
  function offer(to, src, price) {
    const why = check(to); if (why) return { ok: false, reason: why };
    const p = cleanPrice(price);
    const r = escrowSend('ctOffer', 'o', src, { to, price: p });
    return r.ok ? { ...r, text: `You offer ${lotLabel(r.lot)} to ${nameOf(to)} for ${p} coins. It is held for you until they answer.` } : r;
  }
  /** key: `${from}:${id}` of an offer made to you. You pay now; the coins come back if the offer is gone. */
  function accept(key) {
    const o = book().offers.find((x) => `${x.from}:${x.id}` === key && x.to === self());
    if (!o) return { ok: false, reason: 'That offer is no longer open.' };
    if (!canTrade(creative(), peerCreative(o.from))) return { ok: false, reason: 'A Creative sandbox and a normal game cannot trade.' };
    if (state.g.money < o.price) return { ok: false, reason: `It costs ${o.price} coins and you have ${Math.round(state.g.money)}.` };
    state.addMoney(-o.price);
    const args = { from: o.from, cid: o.id, price: o.price };
    if (coop) coop.send('ctBuy', args, () => state.addMoney(o.price)); else handle('self', { k: 'ctBuy', ...args });
    changed();
    return { ok: true, text: `You pay ${o.price} coins for ${lotLabel(o.lot)}. It goes to your gift crate.` };
  }
  function decline(key) {
    const o = book().offers.find((x) => `${x.from}:${x.id}` === key && (x.to === self() || x.from === self()));
    if (!o) return { ok: false, reason: 'That offer is no longer open.' };
    if (coop) coop.send('ctDrop', { from: o.from, cid: o.id }); else handle('self', { k: 'ctDrop', from: o.from, cid: o.id });
    return { ok: true, text: o.from === self() ? 'You withdraw the offer.' : 'You turn the offer down.' };
  }
  const cancel = (id) => decline(`${self()}:${id}`);
  const stallSpot = () => { const st = market && market.stall; if (!st) return null; const f = st.front || st; return { x: f.x + Math.cos(st.ry || 0) * COOP_TRADE.stallSide, z: f.z - Math.sin(st.ry || 0) * COOP_TRADE.stallSide }; };
  const atStall = () => { const s = stallSpot(); return !!(s && player && player.position && Math.hypot(player.position.x - s.x, player.position.z - s.z) <= COOP_TRADE.stallReach + 0.5); };
  function putOnStall(src, price) {
    const why = check(null); if (why) return { ok: false, reason: why };
    if (!atStall()) return { ok: false, reason: 'Go to the shared stall beside the market on Driftwood Key to put something on it.' };
    if (src && src.from === 'store') return { ok: false, reason: 'The shared stall sells fish and finds. Give or offer boat parts to a friend instead.' };
    const r = escrowSend('ctStall', 's', src, { price: price == null ? (lot) => Math.round(priceOf(lot) * COOP_TRADE.stallK) : cleanPrice(price) });
    return r.ok ? { ...r, text: `${lotLabel(r.lot)} is on the shared stall.` } : r;
  }
  function takeBack(id) {
    if (!book().stall.some((s) => s.owner === self() && s.id === id)) return { ok: false, reason: 'That lot is no longer on the stall.' };
    if (coop) coop.send('ctUnstall', { cid: id }); else handle('self', { k: 'ctUnstall', cid: id });
    return { ok: true, text: 'You take it back. It goes to your gift crate.' };
  }
  function takeGift(i) {
    const t = T(), e = t.inbox[i]; if (!e) return { ok: false, reason: 'That gift is no longer in the crate.' };
    if (e.lot[0] === 'p') {
      if (!state.g.yard || !Array.isArray(state.g.yard.store)) return { ok: false, reason: 'The shipyard storage is not open yet.' };
      state.g.yard.store.push({ k: e.lot[1], lv: e.lot[2] }); t.inbox.splice(i, 1); changed();
      return { ok: true, text: `${lotLabel(e.lot)} is in your shipyard storage. Fit it at the shipwright's bench.` };
    }
    const item = e.item ? (({ id, ...rest }) => rest)(e.item) : itemOfLot(e.lot, state.g.day, state.g.time);
    if (!e.item && e.lot[0] === 'f') item.from = String(e.from || 'friend');   // achievements.js: caught by someone else
    const where = state.giveItem(item, 'bag') || (nearBoat() ? state.giveItem(item, 'hold') : null);
    if (!where) return { ok: false, reason: nearBoat() ? 'Your bag and the boat\'s hold are both full.' : 'Your fish bag is full. Go to your boat to use the hold.' };
    t.inbox.splice(i, 1); changed();
    return { ok: true, text: `${lotLabel(e.lot)} is in your ${where === 'bag' ? 'bag' : 'boat\'s hold'}.` };
  }
  function takeAll() { let n = 0, last = null; for (let i = T().inbox.length - 1; i >= 0; i--) { const r = takeGift(i); if (r.ok) n++; else last = r; } return n ? { ok: true, text: `You took ${n} thing${n === 1 ? '' : 's'} from the gift crate.${last ? ' ' + last.reason : ''}` } : last || { ok: false, reason: 'The gift crate is empty.' }; }
  /** The book as this player sees it: the host's own, or the host's published copy. */
  function book() { if (mode() === 'host') return B; if (mode() === 'guest') return decodeBook(coop && coop.hostW ? coop.hostW('ct') : null); return emptyBook(); }

  // ───── the shared stall on Driftwood Key ─────
  if (typeof state.addInteractable === 'function' && market && market.stall) {
    const s = stallSpot();
    if (s) state.addInteractable({ id: 'coop-stall', x: s.x, z: s.z, r: COOP_TRADE.stallReach, label: 'E open the shared stall', enabled: () => mode() !== 'solo', use: () => open('stall') });
  }

  // ───── the panel ─────
  let root = null, isOpen = false, wasPaused = false, tab = 'give', pick = null, status = '';
  function rowsGive() {
    const fr = friends(); if (!fr.length) return '<p>Nobody else is in this game. Host or join a game with friends from the pause menu.</p>';
    if (!pick || !fr.some((f) => f.peer === pick)) pick = fr[0].peer;
    const L = lots();
    return `<p>To: ${fr.map((f) => `<button data-act="pick" data-p="${esc(f.peer)}" class="${f.peer === pick ? 'on' : ''}">${esc(f.name || 'Friend')}</button>`).join(' ')}</p>
      ${!canTrade(creative(), peerCreative(pick)) ? '<p class="twct-note">A Creative sandbox and a normal game cannot trade.</p>' : ''}
      ${L.length ? L.map((x, i) => `<div class="twct-row"><span>${esc(lotLabel(x.lot))}<small>${esc(x.where)} · fair price ${x.price} coins</small></span>
        <div><button data-act="give" data-i="${i}">Give</button><input type="number" min="0" step="1" value="${x.price}" data-i="${i}" aria-label="Price in coins"><button data-act="offer" data-i="${i}">Offer</button></div></div>`).join('')
        : '<p>Your bag is empty, and there are no parts in your shipyard storage.</p>'}
      <p class="twct-note">Fish in the hold show here when you are at your boat. A gift goes to your friend's gift crate. An offer is held for you until they answer.</p>`;
  }
  function rowsOffers() {
    const b = book(), me = self(), mine = b.offers.filter((o) => o.from === me), toMe = b.offers.filter((o) => o.to === me);
    const row = (o, btns) => `<div class="twct-row"><span>${esc(lotLabel(o.lot))}<small>${o.from === me ? `To ${esc(nameOf(o.to))}` : `From ${esc(o.name || nameOf(o.from))}`} · ${o.price} coins (fair price ${priceOf(o.lot)})</small></span><div>${btns}</div></div>`;
    return `${toMe.length ? toMe.map((o) => row(o, `<button data-act="accept" data-key="${esc(o.from)}:${o.id}">Pay ${o.price} coins</button><button data-act="decline" data-key="${esc(o.from)}:${o.id}">Decline</button>`)).join('') : '<p>No offers for you.</p>'}
      ${mine.length ? '<p>Your offers</p>' + mine.map((o) => row(o, `<button data-act="cancel" data-id="${o.id}">Withdraw</button>`)).join('') : ''}`;
  }
  function rowsStall() {
    const b = book(), me = self(), here = atStall();
    const lotsHere = b.stall.map((s) => `<div class="twct-row"><span>${esc(lotLabel(s.lot))}<small>${s.owner === me ? 'Yours' : esc(s.name || nameOf(s.owner))} · ${s.price} coins</small></span><div>${s.owner === me ? `<button data-act="unstall" data-id="${s.id}">Take back</button>` : ''}</div></div>`).join('');
    const mine = here ? lots().filter((x) => x.src.from !== 'store') : [];
    return `<p>The shared stall beside the market sells to the townsfolk, one lot every ${COOP_TRADE.stallEvery} seconds of the host's play, oldest first, and pays whoever put it up.</p>
      ${lotsHere || '<p>Nothing is on the stall.</p>'}
      ${b.sold.length ? `<p class="twct-note">${b.sold.map(esc).join('<br>')}</p>` : ''}
      ${here ? (mine.length ? '<p>Put up from your bag</p>' + mine.map((x, i) => `<div class="twct-row"><span>${esc(lotLabel(x.lot))}<small>${esc(x.where)}</small></span><div><button data-act="stall" data-i="${i}">Put up for ${Math.round(x.price * COOP_TRADE.stallK)} coins</button></div></div>`).join('') : '<p>Your bag is empty.</p>')
        : '<p class="twct-note">Stand at the shared stall beside the market on Driftwood Key to put something up.</p>'}`;
  }
  function rowsCrate() {
    const t = T();
    return t.inbox.length ? `${t.inbox.map((e, i) => `<div class="twct-row"><span>${esc(lotLabel(e.lot))}<small>${e.from === 'You' ? 'Came back to you' : `From ${esc(e.from || 'a friend')}`}, day ${e.day}</small></span><div><button data-act="take" data-i="${i}">Take</button></div></div>`).join('')}
      <p><button data-act="takeall">Take everything</button></p>` : '<p>The gift crate is empty.</p>';
  }
  function html() {
    const t = T(), b = book(), inc = b.offers.filter((o) => o.to === self()).length;
    const body = tab === 'give' ? rowsGive() : tab === 'offers' ? rowsOffers() : tab === 'stall' ? rowsStall() : rowsCrate();
    const n = { offers: inc, crate: t.inbox.length, stall: b.stall.length };
    return `<div class="twct-p" role="dialog" aria-label="Trade with friends"><header><h2>Trade with friends</h2><button data-act="close">Close</button></header>
      <div class="twct-tabs" role="tablist">${TABS.map(([id, l]) => `<button role="tab" data-act="tab" data-t="${id}" class="${tab === id ? 'on' : ''}">${esc(l)}${n[id] ? ` (${n[id]})` : ''}</button>`).join('')}</div>
      <p class="twct-msg" role="status">${esc(status)}</p>${body}</div>`;
  }
  let sig = '';
  function render() { if (!root) return; sig = signature(); root.innerHTML = html(); }
  const signature = () => { const b = book(); return [tab, pick, T().inbox.length, T().esc.length, b.offers.map((o) => o.from + o.id).join(), b.stall.map((s) => s.owner + s.id).join(), b.sold.length, state.g.bag.length, friends().length].join('|'); };
  function act(btn) {
    const a = btn.dataset.act; let r = null;
    const L = () => (tab === 'stall' ? lots().filter((x) => x.src.from !== 'store') : lots())[btn.dataset.i | 0];
    if (a === 'close') { close(); return; }
    if (a === 'tab') { tab = btn.dataset.t; status = ''; render(); return; }
    if (a === 'pick') { pick = btn.dataset.p; render(); return; }
    if (a === 'give') { const x = L(); r = x ? give(pick, x.src) : null; }
    else if (a === 'offer') { const x = L(), inp = root.querySelector(`input[data-i="${btn.dataset.i}"]`); r = x ? offer(pick, x.src, inp ? inp.value : x.price) : null; }
    else if (a === 'accept') r = accept(btn.dataset.key);
    else if (a === 'decline') r = decline(btn.dataset.key);
    else if (a === 'cancel') r = cancel(btn.dataset.id | 0);
    else if (a === 'stall') { const x = L(); r = x ? putOnStall(x.src) : null; }
    else if (a === 'unstall') r = takeBack(btn.dataset.id | 0);
    else if (a === 'take') r = takeGift(btn.dataset.i | 0);
    else if (a === 'takeall') r = takeAll();
    if (r) { status = r.ok ? (r.text || 'Done.') : r.reason; render(); }
  }
  function open(which) {
    if (isOpen || typeof document === 'undefined') return false;
    if (!document.getElementById('twct-css')) { const st = document.createElement('style'); st.id = 'twct-css'; st.textContent = CSS; document.head.appendChild(st); }
    if (which) tab = which;
    root = document.createElement('div'); root.className = 'twct'; status = '';
    root.addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b && !b.disabled) act(b); else if (e.target === root) close(); });
    for (const ev of ['pointerdown', 'mousedown', 'wheel', 'keydown', 'keyup']) root.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' ? true : undefined });
    // alone, the game waits behind the panel; with friends the world goes on (the host keeps the stall and the book running)
    isOpen = true; wasPaused = state.paused; if (mode() === 'solo') pauseHold(state, 'cooptrade', () => isOpen);
    document.body.appendChild(root); render();
    const f = root.querySelector('button[data-act="tab"].on') || root.querySelector('button'); if (f) f.focus();
    return true;
  }
  function close() { if (!isOpen) return; isOpen = false; if (root) root.remove(); root = null; pauseRelease(state, 'cooptrade'); if (menu && menu.open && wasPaused && !menu.isOpen) menu.open(); }
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    const t = e.target; if (t && t.tagName === 'INPUT' && e.code !== 'Escape') { e.stopImmediatePropagation(); return; }
    if (e.code === 'Escape') { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  if (menu && Array.isArray(menu.extras)) {
    menu.extras.push({ label: 'Trade with friends', get sub() { const n = T().inbox.length; return `Give, sell and share a stall.${n ? ` ${n} thing${n === 1 ? '' : 's'} in your gift crate.` : ''}`; },
      show: (v) => v === 'pause' && (mode() !== 'solo' || T().inbox.length > 0), run: () => { if (menu.close) menu.close(); open(mode() === 'solo' ? 'crate' : null); } });
  }

  // ───── the clock ─────
  let tickT = 0;
  function update(dt) {
    if (!(dt > 0)) return;
    clock += dt;
    if (mode() === 'host') hostStall(dt);
    if ((tickT -= dt) > 0) return; tickT = COOP_TRADE.tick;
    if (mode() === 'host') hostTick(); else if (mode() === 'guest') guestTick();
    if (isOpen && signature() !== sig) render();
  }
  state.g.ctrade = migrateTrade(state.g.ctrade);
  return { update, open, close, get isOpen() { return isOpen; }, give, offer, accept, decline, cancel, putOnStall, takeBack, takeGift, takeAll,
    lots, book, inbox: () => T().inbox, escrow: () => T().esc, priceOf, atStall, stallSpot, friends, debug: { get book() { return B; }, dl } };
}
