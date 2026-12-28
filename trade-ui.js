// Tidewright trade counters (Phase 7, agent market): where the player meets economy.js.
//
// const trade = createTradeUI({ state, economy, player, boat, world, market, town, outposts });   (window.__tw.trade)
//   trade.update(dt)          once per frame: places the Gullhaven counter once the town is built, closes the panel on walking away
//   trade.open(market)        opens the trade panel of a market ('cliffs', 'cays', ...); trade.close(); trade.isOpen
//   trade.counters            [{ market, x, z }] the counters placed so far
//   trade.renderBody(market) / trade.act(market, a, data)   the panel's content and buttons (also used by the market tab)
//
// Counters (placement decided here):
//   Driftwood Key: a "Trade goods" tab on the fish market (market.addTab), so nothing new stands on the Key.
//   Gullhaven: beside the root of the quay, across from the quay market (town.js lays the quay out; cooking.js has its cart).
//   Palm Ring, Emberpeak, Tangle Isles, Lantern Cays, Whalebone: at each island's outpost landing (outposts.js SITES),
//   a few steps up from the jetty root towards the hut spot, so it does not take the outpost's own E.
// Cargo is loaded and unloaded only while the boat lies at that landing (within the counter's reach of it), like selling
// fish from the hold at the stall.
//
// Phase 12 (2.4), the region split: a content region's village stall (regions/<id>/trade.js, the package's `trade.stall`) uses the same
// panel. Nothing here changes at home: the stall opens only when that region's system asks (its keeper's talk).
//   trade.openStall(region, at)   opens region's stall (at: { x, z } where it stands, for the boat at the jetty); false if unknown
//   trade.stallAct(region, a, d)  its buttons (also for tests): st-buy / st-sell (data-line, data-n), st-fish (data-sp, data-n)
//   trade.stallRecord(region)     the stall's record in use (the host's in co-op)
//   trade.regionTick(dt, region)  the region system's update: co-op publishing (the host) and reading (a guest)
// The stall's prices and stock are the host's in co-op: the host publishes its record (w['rstall_<id>']), a guest prices from it
// and sends each trade to the host (net request 'rstall'). Money, cargo, pantry and bag are each player's own. A guest counts the
// stall's day (its prices' swing and its stock's recovery) on the host's day (net.js sharedDay), not its own save's (task 3.3).
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import { ECON, GOOD, GOODS, MARKET_NAMES, ROUTES, stepsText, roleOf } from './economy.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { coopHub } from './coophome.js';
import { sharedDay } from './net.js';   // Phase 12 (3.3): a guest prices the stall on the host's day
import { TRADE as CORAL_TRADE, LINES as CORAL_LINES, lineOf as coralLine, stallQuote, stockLeft, applyStall, cleanStall, encodeStall, decodeStall,
  isStallFish, isOtherFish, fishBase, STALL_RULES } from './regions/coral/trade.js';   // Phase 12 (2.4): data and pure rules only
import { fishQuote as cookFishQuote, sellFishAt, buysFish, leastFreshFirst, isFood, cleanCook, nowOf, supplyMult, PRES_WORD } from './cooking.js';   // Phase 14 (SH-01): the fish buyers' one price rule
import { goodPic, fishPic } from './shop-pics.js';   // small pictures of the goods and the fish
import { sellRow, createConfirm, buyButton, ensureShopCss, createPurse, redrawPanel, panelKeys, focusFirst, fmtCoins, WALK_AWAY } from './shop-ui.js';   // Phase 14 (SH-02, SH-04): the shared shop pieces
import { SHOP_TEXT } from './shop-text.js';
import { yardAt } from './island-yards.js';   // boat work at the islands
import { FISH_TEXT, STALL_TEXT, SEEN_TEXT } from './trade-words.js';   // Phase 14: the fish buyers' words
import { TRADE as NORTH_TRADE, LINES as NORTH_LINES, lineOf as northLine, RULES as NORTH_RULES } from './regions/north/trade.js';   // Phase 13 (2.5): the same, for Ravenhithe's stall

// Phase 14 (C-03): the words of the stall's tackle lines. Kept apart so the text commit can be held back: with these empty the stall
// still sells the tackle, and says only what it said before.
const P14 = { where: 'Goes in your tackle box.', done: ' It is in your tackle box.', notReady: 'The tackle box could not take it. Try again.' };

const TRADE_UI = {
  counterR: 2.4,        // m: E reach at a counter
  reachDock: 40,        // m: the boat's distance from the Driftwood Key dock or the Gullhaven quay that counts as alongside
  reachBeach: ECON.reach,   // m: from an outpost landing (a boat may lie at anchor off it)
  upFromRoot: 0.4,      // the outpost counter's place between the jetty root (0) and the hut spot (1)
};
const OUTPOST_MARKETS = ['atoll', 'volcano', 'mangrove', 'cays', 'whalebone'];
// Phase 14 (SH-01): the counters that buy fish (cooking.js COOK.taste has a row for each: what that island pays by food group)
const FISH_AT = OUTPOST_MARKETS;
// Phase 12 (2.4): the content regions' stalls, by region id: { stall, lines, lineOf }
// rules: each stall's own pure price rules (its lines, its fish); the same functions, the same numbers
const CORAL_RULES = { stallQuote, stockLeft, applyStall, cleanStall, encodeStall, decodeStall, isStallFish, isOtherFish, fishBase };
const STALLS = {
  coral: { stall: CORAL_TRADE.stall, lines: CORAL_LINES, lineOf: coralLine, rules: CORAL_RULES },
  north: { stall: NORTH_TRADE.stall, lines: NORTH_LINES, lineOf: northLine, rules: NORTH_RULES },   // Phase 13 (2.5)
};
const rulesOf = (r) => (STALLS[r] ? STALLS[r].rules : CORAL_RULES);
const DAY_S = 20 * 60;   // state.js DAY_SECONDS

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coins = (n) => `${fmtCoins(n)} coin${n === 1 ? '' : 's'}`;
const segDist = (px, pz, ax, az, bx, bz) => {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
  const t = L > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
};
function keepsText(c) {
  const G = GOOD[c.good];
  if (G.spoils === 'never') return 'keeps';
  if (c.fresh < 0.999) return `${Math.round(c.fresh * 100)}% fresh`;
  const h = c.keeps * 24;
  return h < 1.5 ? 'fresh for under two hours' : h < 36 ? `fresh for about ${Math.round(h)} hours` : `fresh for about ${Math.round(c.keeps)} days`;
}
const spoilWord = (G) => ({ hours: 'spoils within hours', days: 'keeps for days', weeks: 'keeps for weeks', never: 'never spoils' })[G.spoils];

export function createTradeUI({ state, economy, player, boat, world = null, market = null, town = null, outposts = null, coop = () => coopHub.inst, net = null, boats = null }) {
  const counters = [];
  const byMarket = {};
  // Phase 14 (SH-04, SH-06): one Buy button everywhere (shop-ui.js): disabled with "You need N more" when you cannot pay, two presses
  // for a big purchase (the drysuit). `off`: closed for another reason (the boat away, sold out): a plain disabled button.
  const bigBuy = createConfirm();
  const buyBtn = (price, key, data, label, off) => (off
    ? `<button${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')} disabled>${esc(label)}</button>`
    : buyButton({ price, money: state.g.money, key, data: { ...data, price }, label, confirm: bigBuy, cls: '' }));
  function addCounter(c) {
    counters.push(c); byMarket[c.market] = c;
    if (c.it) state.addInteractable(c.at = { id: 'trade-' + c.market, x: c.x, z: c.z, r: TRADE_UI.counterR, label: `E trade goods at ${MARKET_NAMES[c.market]}`, use: () => open(c.market) });
  }
  /** island-stalls.js stands the counter on level ground near the place above: E answers in front of it. The boat's reach (c.seg) stays the landing's. */
  function moveCounter(m, x, z) { const c = byMarket[m]; if (!c || !c.at) return false; c.x = c.at.x = x; c.z = c.at.z = z; return true; }
  // Driftwood Key: the fish market's tab (the stall's own E opens it)
  if (market && market.stall && world && world.dock) {
    const d = world.dock, f = market.stall.front;
    addCounter({ market: 'home', x: f.x, z: f.z, seg: [d.x, d.zroot, d.x, d.zend], reach: TRADE_UI.reachDock, it: false });
  }
  if (market && market.addTab) market.addTab({ id: 'trade', label: 'Trade goods', render: () => { economy.noteSeen('home'); return renderBody('home'); }, act: (a, d) => act('home', a, d) });
  // the outpost islands
  if (outposts && Array.isArray(outposts.sites)) for (const s of outposts.sites) {
    if (!OUTPOST_MARKETS.includes(s.island) || byMarket[s.island] || !s.hut) continue;
    const k = TRADE_UI.upFromRoot, x = s.x + (s.hut.x - s.x) * k, z = s.z + (s.hut.z - s.z) * k;
    addCounter({ market: s.island, x, z, seg: [s.x, s.z, s.x, s.z], reach: TRADE_UI.reachBeach, it: true });
  }
  // Gullhaven: once the town has laid out its quay
  function placeQuay() {
    if (byMarket.cliffs) return;
    const L = town && town.layout; if (!L || !L.quay) return;
    const Q = L.quay, sa = [-Q.dv[1], Q.dv[0]];
    const x = Q.root.x - Q.dv[0] * 3.5 - sa[0] * 1.6, z = Q.root.z - Q.dv[1] * 3.5 - sa[1] * 1.6;
    addCounter({ market: 'cliffs', x, z, seg: [Q.root.x, Q.root.z, Q.end.x, Q.end.z], reach: TRADE_UI.reachDock, it: true });
  }
  placeQuay();

  const boatNear = (m) => {
    const c = byMarket[m]; if (!c || !boat || !boat.position) return false;
    return segDist(boat.position.x, boat.position.z, ...c.seg) <= c.reach;
  };

  // ───────── boat work (open list 6.01, 6.03): the shipyard's own panel, with the parts this island sells (the same words as the market's Shipyard tab) ─────────
  const yardMod = () => { try { return (typeof window !== 'undefined' && window.__tw && window.__tw.yard) || null; } catch (e) { return null; } };
  function yardWhere(m) { const c = byMarket[m]; return c && c.it ? yardAt(m, c.seg, c.reach, MARKET_NAMES[m]) : null; }
  /** The island's shipyard panel: from the counter's button, and from the shipwright in the yard by the landing (shoreyards.js). */
  function openYard(m) { const w = yardWhere(m), Y = yardMod(); if (!w || !Y || typeof Y.open !== 'function') return false; close(); return Y.open(w); }
  function yardRow(m) {
    const Y = yardMod(), w = yardWhere(m); if (!Y || !w || typeof Y.open !== 'function') return '';
    if (!boats) return '';
    const R = Y.record, n = Object.keys(R.up || {}).length;
    return `<h3 class="twt-h">Shipyard</h3><div class="twm-rows"><div class="twm-row"><div class="twm-name"><b>${esc(boats.names[R.tier] || '')}${R.name ? ` "${esc(R.name)}"` : ''}</b><span>${n} of ${boats.parts} boat upgrades fitted. Hold ${state.stat('holdKg')} kg.</span></div><button class="go" data-act="tr-yard" data-key="tr-yard">Open the shipyard</button></div></div>`;
  }

  // ───────── the panel's content (shared with the market tab) ─────────
  function renderBody(m) {
    const near = boatNear(m), name = MARKET_NAMES[m];
    const used = Math.round(state.holdKgUsed()), cap = state.stat('holdKg'), cargo = economy.cargo();
    let h = `<p class="twm-hint top">${near ? `The boat is at the landing. Hold: ${used} of ${cap} kg used, ${Math.round(economy.cargoKg())} kg of it cargo.`
      : `Bring the boat to the landing to load or unload cargo. Hold: ${used} of ${cap} kg used.`}${economy.mode === 'guest' ? ' Prices are the host\'s.' : ''}</p>`;

    // the fish you carry come first: what most calls at a counter are for
    const fishFirst = FISH_AT.includes(m) && counterFish(m).length > 0;
    if (fishFirst) h += fishBody(m, near);
    h += yardRow(m);

    // requests
    const reqs = economy.requests(m);
    h += '<h3 class="twt-h">Requests</h3><div class="twm-rows">';
    if (!reqs.length) h += '<p class="twm-hint">No requests are posted here today. Islands post a new one every few days.</p>';
    for (const r of reqs) {
      const G = GOOD[r.good];
      h += `<div class="twm-row">${goodPic(G.id)}<div class="twm-name"><b>${esc(r.by)}</b> ${r.booked ? '<em>Booked</em>' : ''}<span>${esc(r.text)} Needs ${r.qty} ${esc(G.name.toLowerCase())}; you have ${r.have} aboard. Pays ${coins(r.pay)} and ${esc(lc(r.extra))}. Due by the end of day ${r.due}.</span></div>
        ${r.booked ? '' : `<button data-act="tr-book" data-req="${esc(r.key)}">Book it</button>`}<button class="go" data-act="tr-deliver" data-req="${esc(r.key)}"${near && r.have >= r.qty ? '' : ' disabled'}>Deliver</button></div>`;
    }
    h += '</div>';

    // Phase 14 (SH-01): the island's fish buyer (the five outpost islands; Gullhaven has its quay market, the Key its stall)
    if (FISH_AT.includes(m) && !fishFirst) h += fishBody(m, near);

    // buy what this island makes
    const made = GOODS.filter((G) => roleOf(m, G.id) === 'made');
    if (made.length) {
      h += `<h3 class="twt-h">Made at ${esc(name)}</h3><div class="twm-rows">`;
      const free = economy.freeKg();
      for (const G of made) {
        const one = economy.quote(m, G.id, 1, 'buy'), kg = ECON.kg[G.w];
        const fit = Math.floor(free / kg + 1e-9);
        const lot = Math.min(fit, ECON.want[G.w]), afford = maxAfford(m, G.id, fit);
        const ql = economy.quote(m, G.id, lot, 'buy'), qa = economy.quote(m, G.id, afford, 'buy');
        h += `<div class="twm-row">${goodPic(G.id)}<div class="twm-name"><b>${esc(G.name)}</b><small>${esc(G.parcel)}, ${kg} kg</small><span>${one.units[0]} coins each, ${spoilWord(G)}.${G.note ? ' ' + esc(G.note) : ''} Wanted at ${esc(G.wanted.map((w) => MARKET_NAMES[w]).join(', '))}.</span></div>
          ${buyBtn(one.units[0], `tb-${G.id}-1`, { act: 'tr-buy', good: G.id, n: 1 }, `Buy 1 for ${one.units[0]}`, !(near && fit >= 1))}
          ${lot > 1 ? buyBtn(ql.total, `tb-${G.id}-${lot}`, { act: 'tr-buy', good: G.id, n: lot }, `Buy ${lot} for ${ql.total}`, !near) : ''}
          ${afford > lot ? buyBtn(qa.total, `tb-${G.id}-${afford}`, { act: 'tr-buy', good: G.id, n: afford }, `Buy ${afford} for ${qa.total}`, !near) : ''}</div>`;
      }
      h += '</div>';
    }

    // sell the cargo
    h += '<h3 class="twt-h">Your cargo</h3><div class="twm-rows">';
    if (!cargo.length) h += '<p class="twm-hint">No trade goods in the hold.</p>';
    for (const c of cargo) {
      const role = roleOf(m, c.good), all = economy.quoteCargo(m, c.good, c.n), one = economy.quoteCargo(m, c.good, 1);
      const why = role === 'wanted' ? 'Wanted here.' : role === 'made' ? 'Made here, so they pay little for it.' : 'Not much call for it here.';
      h += `<div class="twm-row">${goodPic(c.good)}<div class="twm-name"><b>${esc(c.name)}</b><small>${c.n} aboard, ${Math.round(c.kg)} kg, ${keepsText(c)}</small><span>${why}${c.n > 1 ? ` All ${c.n}: ${esc(stepsText(all.steps))}.` : ''}</span></div>
        <button data-act="tr-sell" data-good="${c.good}" data-n="1"${near ? '' : ' disabled'}>Sell 1 for ${one.total}</button>
        ${c.n > 1 ? `<button class="go" data-act="tr-sell" data-good="${c.good}" data-n="${c.n}"${near ? '' : ' disabled'}>Sell ${c.n} for ${all.total}</button>` : ''}</div>`;
    }
    h += '</div>';

    // what this island pays most for
    const wanted = economy.priceTable(m).filter((r) => r.role === 'wanted');
    if (wanted.length) h += `<p class="twm-hint">${esc(name)} pays best for ${esc(wanted.map((r) => `${r.name.toLowerCase()} (${r.sell})`).join(', '))}. The more of one good you bring, the less each parcel fetches, until the island has used it up over the next days.</p>`;

    // prices seen elsewhere, and the routes
    const others = Object.keys(MARKET_NAMES).filter((k) => k !== m && economy.seen(k));
    if (others.length) {   // Phase 14 (SH-19): a small table, goods down the side and islands across, the best price for each good marked
      const goods = GOODS.filter((G) => others.some((k) => economy.seen(k).prices[G.id] != null));
      h += `<h3 class="twt-h">Prices you have seen</h3><div class="twt-seen"><table><thead><tr><th></th>${others.map((k) => `<th>${esc(MARKET_NAMES[k])}<small>day ${economy.seen(k).day}</small></th>`).join('')}</tr></thead><tbody>`;
      for (const G of goods) {
        const ps = others.map((k) => economy.seen(k).prices[G.id]), best = Math.max(...ps.filter((p) => p != null));
        h += `<tr><th>${esc(G.name)}</th>${ps.map((p) => `<td${p != null && p === best && ps.filter((x) => x != null).length > 1 ? ' class="best"' : ''}>${p != null ? p : ''}</td>`).join('')}</tr>`;
      }
      h += '</tbody></table></div>' + (SEEN_TEXT.note ? `<p class="twm-hint">${esc(SEEN_TEXT.note)}</p>` : '');
    }
    h += `<details class="twt-routes"><summary>Trade runs worth sailing</summary>${ROUTES.map((r) => `<p><b>${esc(r.name)}.</b> ${esc(r.text)}</p>`).join('')}</details>`;
    const S = economy.record.stats;
    if (S.runs) h += `<p class="twm-hint">${S.runs} trade ${S.runs === 1 ? 'run' : 'runs'} so far, ${S.profit >= 0 ? `${coins(Math.round(S.profit))} profit` : `${coins(-Math.round(S.profit))} lost`} in all.</p>`;
    return h;
  }
  // ───────── Phase 14 (SH-01, SH-02): the fish buyer at an island counter ─────────
  const freshOf = (f) => (state.freshness ? state.freshness(f) : 1);
  const cookRec = () => (state.g.cook = cleanCook(state.g.cook));
  const fishLine = (f) => f.speciesId + (f.pres ? ':' + f.pres : '');
  /** The fish this counter buys from you, least fresh first: the bag, and the hold while the boat lies at the landing. */
  function counterFish(m) {
    const out = [];
    for (const where of boatNear(m) ? ['bag', 'hold'] : ['bag']) for (const f of state.g[where] || []) if (buysFish(f) && !(state.unsellable && state.unsellable(f))) out.push(f);
    return leastFreshFirst(out, freshOf);
  }
  const counterQuote = (m, list) => cookFishQuote(cookRec(), m, list, nowOf(state.g), state.g.day, freshOf);
  function fishBody(m, near) {
    const all = counterFish(m), by = new Map();
    for (const f of all) { const k = fishLine(f); let g = by.get(k); if (!g) by.set(k, (g = { k, name: f.name, items: [] })); g.items.push(f); }
    let h = `<h3 class="twt-h">${esc(FISH_TEXT.head)}</h3><div class="twm-rows">`;
    if (!by.size) h += FISH_TEXT.none(near) ? `<p class="twm-hint">${esc(FISH_TEXT.none(near))}</p>` : '';
    for (const g of by.values()) {
      const f = g.items[0], n = g.items.length, sm = supplyMult(cookRec().mk[m], f.speciesId, nowOf(state.g)), all = counterQuote(m, g.items).total;
      h += sellRow({ pic: fishPic(f.speciesId), key: g.k, name: g.name, n, data: { line: g.k }, oneAct: 'tr-fish', allAct: 'tr-fish-kind',
        oneLabel: `Sell one for ${counterQuote(m, [f]).total}`, allLabel: `Sell all ${n} for ${all}`,
        sub: `${f.pres ? esc(cap(PRES_WORD[f.pres])) + '.' : `Freshness ${Math.round(freshOf(f) * 100)}% for the oldest.`}${sm < 0.99 && FISH_TEXT.plenty(1) ? ' ' + esc(FISH_TEXT.plenty(Math.round((1 - sm) * 100))) : ''}` });
    }
    h += '</div>';
    if (by.size) {
      const tot = counterQuote(m, all).total;
      h += fishConfirm === m ? `<div class="twm-confirm"><span>Sell all ${all.length} fish for <b>${coins(tot)}</b>?</span><button class="go" data-act="tr-fish-ok">Confirm</button><button data-act="tr-fish-no">Cancel</button></div>`
        : `<div class="twm-foot"><span>${all.length} fish, ${coins(tot)}</span><button class="go" data-act="tr-fish-all">Sell all the fish</button></div>`;
    }
    const rule = [FISH_TEXT.rule(MARKET_NAMES[m]), near ? '' : FISH_TEXT.hold].filter(Boolean).join(' ');
    if (rule) h += `<p class="twm-hint">${esc(rule)}</p>`;
    return h;
  }
  let fishConfirm = '';
  function fishAct(m, a, d) {
    if (a === 'tr-fish-all') { fishConfirm = m; return { note: '', bad: false }; }
    if (a === 'tr-fish-no') { fishConfirm = ''; return { note: '', bad: false }; }
    const all = counterFish(m), list = a === 'tr-fish-ok' ? all : all.filter((f) => fishLine(f) === d.line);
    const take = a === 'tr-fish' ? list.slice(0, Math.max(1, Math.floor(+d.n || 1))) : list;   // tr-fish: one (or d.n); tr-fish-kind: all of a kind; tr-fish-ok: every fish
    fishConfirm = '';
    if (!take.length) return { note: 'You have none of those fish here.', bad: true };
    const r = sellFishAt(state, m, take, freshOf);
    if (!r.ok) return { note: r.reason, bad: true };
    return { note: r.n === 1 ? `Sold ${lcName(take[0].name)} for ${coins(r.total)}.` : `Sold ${r.n} fish for ${coins(r.total)}.`, bad: false };
  }
  const lcName = (t) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  const lc = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  function maxAfford(m, good, fit) {
    let lo = 0, hi = Math.max(0, Math.min(fit, 200));
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (economy.quote(m, good, mid, 'buy').total <= state.g.money) lo = mid; else hi = mid - 1; }
    return lo;
  }

  /** A button pressed: returns { note, bad } (the market tab shows it) and refreshes. */
  function act(m, a, d) {
    let r = null;
    if (a === 'tr-yard') { openYard(m); return { note: '', bad: false }; }
    // (tr- names: the fish market's own panel already answers 'buy' and 'sell')
    if (a === 'tr-buy' || a === 'tr-sell' || a === 'tr-deliver') {
      if (!boatNear(m)) return { note: 'The boat is not at the landing. Bring her alongside to load or unload cargo.', bad: true };
    }
    if (/^tr-fish/.test(a)) return FISH_AT.includes(m) ? fishAct(m, a, d) : { note: 'Nobody buys fish at this counter.', bad: true };
    if (a === 'tr-buy') r = economy.buy(m, d.good, +d.n || 1);
    else if (a === 'tr-sell') r = economy.sell(m, d.good, +d.n || 1);
    else if (a === 'tr-book') r = economy.book(d.req);
    else if (a === 'tr-deliver') r = economy.deliver(d.req);
    else return undefined;
    return r.ok ? { note: r.text, bad: false } : { note: r.reason, bad: true };
  }

  // ───────── the standalone panel (Gullhaven and the outpost islands) ─────────
  let root = null, panel = null, isOpen = false, cur = '', note = '', noteBad = false, unsub = null;
  const purse = createPurse(), openAtFish = () => { purse.set(state.g.money); render(); focusFirst(panel, '[data-act="tr-fish-all"],[data-act="st-fish-all"]') || focusFirst(panel, '[data-act="close"]'); };
  let curStall = null, stallAt = null, stallConfirm = '';   // Phase 12 (2.4): the region whose stall is open, and where it stands
  function build() {
    if (root || typeof document === 'undefined') return;
    injectCss(); ensureShopCss(document);
    root = document.createElement('div'); root.className = 'twm-root twt-root';
    root.innerHTML = '<div class="twm-panel twt-panel" role="dialog" aria-label="Trade goods"></div>';
    panel = root.firstChild;
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
    root.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b) {
        if (b.dataset.act === 'close') { close(); return; }
        // SH-04: a big purchase on the panel takes a second press (the first turns the button into "Confirm: N coins"); any other button starts again
        const price = +b.dataset.price || 0;
        if (b.dataset.key && price && !bigBuy.ask(b.dataset.key, price)) { note = SHOP_TEXT.confirmHint; noteBad = false; render(); return; }
        if (!price || !b.dataset.key) bigBuy.clear();
        const r = curStall ? stallAct(curStall, b.dataset.act, b.dataset) : act(cur, b.dataset.act, b.dataset); if (r) { note = r.note; noteBad = r.bad; } render(); return; }
      if (e.target === root) close();
    });
  }
  // While open, the panel takes the keys (registered now, with the other panels, so it runs before the pause menu's Esc).
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); } else panelKeys(e, panel);
    e.stopImmediatePropagation();
  }, true);
  function open(m) {
    if (!MARKET_NAMES[m]) return false;
    build(); if (!root) return false;
    if (isOpen) close();
    cur = m; curStall = null; note = ''; noteBad = false; isOpen = true; bigBuy.clear(); fishConfirm = ''; pauseHold(state, 'trade-ui', () => isOpen);
    economy.noteSeen(m);
    document.body.appendChild(root); openAtFish();
    unsub = economy.onChange(() => { if (isOpen) render(); });
    return true;
  }
  function close() {
    if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'trade-ui');
    if (unsub) { unsub(); unsub = null; }
  }
  function render() {
    if (!isOpen) return;
    const title = curStall ? cap(STALLS[curStall].stall.name) : `Trade at ${MARKET_NAMES[cur]}`;
    redrawPanel(panel, '.twm-body', () => { panel.innerHTML = `<div class="twm-head"><div><b>${esc(title)}</b><span>${esc(state.clockText())}</span></div>
      <div class="twm-money">${fmtCoins(state.g.money)} coins</div><button class="twm-x" data-act="close" aria-label="Close">Esc</button></div>
      <div class="twm-body">${curStall ? stallBody(curStall) : renderBody(cur)}</div>${note ? `<div class="twm-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`; });
    purse.show(panel.querySelector('.twm-money'), state.g.money);
  }

  function update(dt) {
    placeQuay();
    economy.update(dt);
    if (isOpen && player && player.position && player.mode === 'walk') {
      const c = byMarket[cur]; if (c && c.it && Math.hypot(player.position.x - c.x, player.position.z - c.z) > WALK_AWAY) close();
    }
    stallWalkAway();
  }
  // Phase 14 (F-01): the regional stalls close the same way: on foot or swimming (not at the helm), beyond WALK_AWAY (shop-ui.js) from the stall.
  // Called from update (home) and from regionTick (the region's systems call it each frame; trade-ui.js's own update is home-bound).
  function stallWalkAway() {
    if (isOpen && curStall && stallAt && player && player.position && player.mode !== 'helm' && Math.hypot(player.position.x - stallAt.x, player.position.z - stallAt.z) > WALK_AWAY) close();
  }

  // ───────── Phase 12 (2.4): a content region's village stall ─────────
  const tw = () => (typeof window !== 'undefined' && window.__tw) || {};
  const cookApi = () => tw().cooking || null;
  // Phase 12 (3.3): the stall's day is the host's for a guest (sharedDay), so every player sees the same prices and stock
  const stallDay = () => sharedDay(net || tw().net || null, state.g.day, state.g.time, DAY_S);
  const stallNow = () => stallDay() + state.g.time / DAY_S;
  // the host's record in the world block: the key must be an identifier (net-transport.js presenceProblem), so no dot in it
  const wireKey = (r) => 'rstall_' + r;
  const cmode = () => { const C = coop(); return C ? C.mode : 'solo'; };
  const hostView = {}, pubSig = {};
  /** The stall's record in use: the host's (published) for a guest, else this save's (state.g.regionTrade[region]). */
  function stallRecord(r) {
    if (cmode() === 'guest') {
      const C = coop(), s = C ? C.hostW(wireKey(r)) : null, sig = typeof s === 'string' ? s : '';
      let v = hostView[r]; if (!v || v.sig !== sig) { v = hostView[r] = { sig, rec: rulesOf(r).decodeStall(sig) }; const t = stallNow(); for (const k in v.rec.mk) v.rec.mk[k][1] = t; }   // (read at our own now, as economy.js decodeSupply)
      return v.rec;
    }
    const g = state.g; if (!g.regionTrade || typeof g.regionTrade !== 'object' || Array.isArray(g.regionTrade)) g.regionTrade = {};
    return (g.regionTrade[r] = rulesOf(r).cleanStall(g.regionTrade[r]));
  }
  function publishStall(r, force = false) {
    if (cmode() !== 'host') return;
    const C = coop(), s = rulesOf(r).encodeStall(stallRecord(r), stallNow());
    if (C && (force || s !== pubSig[r])) { pubSig[r] = s; C.publish(wireKey(r), s || null); }
  }
  /** n units of a line traded (n > 0: sold to the stall). A guest's goes to the host, who owns the stall; the guest's copy moves at once. */
  function recordStall(r, line, n) {
    if (cmode() === 'guest') { const C = coop(); if (C) C.send('rstall', { r, l: line, n }); }
    rulesOf(r).applyStall(stallRecord(r), line, n, stallNow());
    publishStall(r, true);
  }
  let netHooked = false;
  function hookNet() {   // the host takes the guests' trades (window.__tw.net is there once the page has made it)
    const N = net || tw().net; if (netHooked || !N || typeof N.onRequest !== 'function') return; netHooked = true;
    N.onRequest((peer, req) => {
      if (cmode() !== 'host' || !req || req.k !== 'rstall') return;
      const S = STALLS[req.r], n = Number(req.n);
      if (!S || !S.lineOf(req.l) || !Number.isInteger(n) || !n || Math.abs(n) > STALL_RULES.maxPerTrade) return;
      rulesOf(req.r).applyStall(stallRecord(req.r), req.l, n, stallNow()); publishStall(req.r, true);
      if (isOpen && curStall === req.r) render();
    });
  }
  if (typeof setTimeout === 'function') setTimeout(hookNet, 0);
  let tickT = 0;
  function regionTick(dt, r) {
    hookNet(); if (curStall === r) stallWalkAway();
    if ((tickT -= dt) > 0) return; tickT = ECON.coopEvery;
    if (STALLS[r]) { publishStall(r); if (cmode() === 'guest' && isOpen && curStall === r && hostView[r] && hostView[r].sig !== (coop()?.hostW(wireKey(r)) || '')) render(); }
  }
  const boatAtStall = () => !!(stallAt && boat && boat.position && Math.hypot(boat.position.x - stallAt.x, boat.position.z - stallAt.z) <= STALL_RULES.reach);
  /** The far coral fish you carry, grouped: from the bag, and from the hold while the boat lies at the jetty. */
  // Phase 14 (SH-01 step 2): the stall also takes food fish from other waters, for less (other: true); a fish it will not take is listed
  // in `refused` so the panel can say why (SH-07). Each kind least fresh first, as every buyer sells (SH-23).
  function stallFish(r, refused = null) {
    const R = rulesOf(r), out = [], by = new Map();
    for (const where of boatAtStall() ? ['bag', 'hold'] : ['bag']) for (const f of state.g[where] || []) {
      if (f.loot || (state.unsellable && state.unsellable(f))) continue;
      const other = !R.isStallFish(f.speciesId);
      if (other && !(R.isOtherFish && R.isOtherFish(f.speciesId) && isFood(f.speciesId))) { if (refused && !refused.includes(f.name)) refused.push(f.name); continue; }
      let g = by.get(f.speciesId); if (!g) { g = { id: f.speciesId, name: f.name, items: [], other }; by.set(f.speciesId, g); out.push(g); }
      g.items.push(f);
    }
    for (const g of out) g.items.sort((a, b) => fresh(a) - fresh(b));
    return out;
  }
  const fresh = (f) => (state.freshness ? state.freshness(f) : 1);
  const fishQuote = (r, g, n) => rulesOf(r).stallQuote(stallRecord(r), 'fish:' + g.id, n, stallDay(), stallNow(), g.items.slice(0, n).map((f) => rulesOf(r).fishBase(f, fresh(f))));
  const findsIn = (l) => (state.g.bag || []).filter((f) => f.speciesId === l.item && !(state.unsellable && state.unsellable(f)));   // Phase 13 (2.5)
  const many = (l, n) => `${n} ${n === 1 ? l.one : l.many}`;

  function stallBody(r) {
    const S = STALLS[r], rec = stallRecord(r), day = stallDay(), now = stallNow(), near = boatAtStall(), who = S.stall.keeperName, quay = S.stall.landing || 'jetty';
    const { stallQuote, stockLeft } = rulesOf(r);
    let h = `<p class="twm-hint top">${near ? `The boat is at the ${quay}. Hold: ${Math.round(state.holdKgUsed())} of ${state.stat('holdKg')} kg used.` : `Bring the boat to the ${quay} to unload cargo or sell fish from the hold.`}${cmode() === 'guest' ? ' Prices and stock are the host\'s.' : ''}</p>`;
    const goods = h; h = '';   // (the fish you carry go above her goods, when you have any)
    h += `<h3 class="twt-h">${esc(who)} sells</h3><div class="twm-rows">`;
    for (const l of S.lines.filter((x) => x.side === 'sell')) {
      const owned = l.kind === 'upgrade' && !!(state.g.upgrades && state.g.upgrades[l.upgrade]);   // Phase 13 (2.5): the drysuit is yours for good once bought
      const left = owned ? 0 : stockLeft(rec, l.id, now), one = stallQuote(rec, l.id, 1, day, now), five = stallQuote(rec, l.id, Math.min(5, left), day, now);
      const where = l.kind === 'pantry' ? 'Goes to your pantry.' : l.kind === 'upgrade' ? '' : l.kind === 'tackle' ? P14.where : 'Goes in your bag.';
      h += `<div class="twm-row"><div class="twm-name"><b>${esc(l.name)}</b><small>${owned ? 'You have it' : l.kind === 'upgrade' ? 'One to a person' : left ? `${left} in stock` : 'Sold out for now'}</small><span>${esc(l.text)} ${where}</span></div>
        ${buyBtn(one.units[0], `sb-${l.id}-1`, { act: 'st-buy', line: l.id, n: 1 }, `Buy 1 for ${one.units[0]}`, !left)}
        ${l.kind === 'pantry' && left > 1 ? buyBtn(five.total, `sb-${l.id}-5`, { act: 'st-buy', line: l.id, n: Math.min(5, left) }, `Buy ${Math.min(5, left)} for ${five.total}`, false) : ''}</div>`;
    }
    h += `</div><h3 class="twt-h">${esc(who)} wants</h3><div class="twm-rows">`;
    for (const l of S.lines.filter((x) => x.side === 'buy' && x.kind === 'cargo')) {
      const have = economy.cargoCount ? economy.cargoCount(l.good) : 0, G = GOOD[l.good], one = stallQuote(rec, l.id, 1, day, now), all = stallQuote(rec, l.id, have, day, now);
      h += `<div class="twm-row">${goodPic(l.good)}<div class="twm-name"><b>${esc(l.name)}</b><small>${G ? esc(G.name.toLowerCase()) : ''}, ${have} aboard</small><span>${esc(l.text)} Pays ${one.units[0]} coins a ${esc(G ? G.parcel : l.unit)} today.</span></div>
        <button data-act="st-sell" data-line="${l.id}" data-n="1"${near && have ? '' : ' disabled'}>Sell 1 for ${one.units[0]}</button>
        ${have > 1 ? `<button class="go" data-act="st-sell" data-line="${l.id}" data-n="${have}"${near ? '' : ' disabled'}>Sell ${have} for ${all.total}</button>` : ''}</div>`;
    }
    for (const l of S.lines.filter((x) => x.side === 'buy' && x.kind === 'find')) {   // Phase 13 (2.5): finds in your bag that the stall wants (the coral chain's pearl shell)
      const have = findsIn(l).length, one = stallQuote(rec, l.id, 1, day, now), all = stallQuote(rec, l.id, have, day, now);
      h += `<div class="twm-row"><div class="twm-name"><b>${esc(l.name)}</b><small>${have} in your bag</small><span>${esc(l.text)} Pays ${one.units[0]} coins a ${esc(l.unit)} today.</span></div>
        <button data-act="st-find" data-line="${l.id}" data-n="1"${have ? '' : ' disabled'}>Sell 1 for ${one.units[0]}</button>
        ${have > 1 ? `<button class="go" data-act="st-find" data-line="${l.id}" data-n="${have}">Sell ${have} for ${all.total}</button>` : ''}</div>`;
    }
    h += '</div>'; const wares = h; h = `<h3 class="twt-h">Fish of these waters</h3><div class="twm-rows">`;
    const refused = [], fish = stallFish(r, refused), local = fish.filter((g) => !g.other), other = fish.filter((g) => g.other), T = STALL_TEXT[r] || STALL_TEXT.coral;
    const fishRow = (g) => {
      const n = g.items.length, one = fishQuote(r, g, 1), all = fishQuote(r, g, n);
      return sellRow({ pic: fishPic(g.id), key: g.id, name: g.name, n, data: { sp: g.id }, oneAct: 'st-fish', allAct: 'st-fish-kind',
        oneLabel: `Sell one for ${one.units[0]}`, allLabel: `Sell all ${n} for ${all.total}`,
        sub: `Freshness ${Math.round(fresh(g.items[0]) * 100)}% for the oldest.${g.other && T.other(who) ? ' ' + esc(T.other(who)) : ''}` });
    };
    if (!local.length) h += `<p class="twm-hint">${esc(who)} buys the fish of these waters at their own prices. You have none of them${near ? '' : ' in your bag'}.</p>`;
    for (const g of local) h += fishRow(g);
    if (other.length) { h += `</div><h3 class="twt-h">${esc(T.otherHead)}</h3><div class="twm-rows">`; for (const g of other) h += fishRow(g); }
    if (refused.length && T.refused(who, refused)) h += `<p class="twm-hint">${esc(T.refused(who, refused))}</p>`;
    h += '</div>';
    if (fish.length) {
      const n = fish.reduce((a, g) => a + g.items.length, 0), tot = fish.reduce((a, g) => a + fishQuote(r, g, g.items.length).total, 0);
      h += stallConfirm === r ? `<div class="twm-confirm"><span>Sell all ${n} fish for <b>${coins(tot)}</b>?</span><button class="go" data-act="st-fish-ok">Confirm</button><button data-act="st-fish-no">Cancel</button></div>`
        : `<div class="twm-foot"><span>${n} fish, ${coins(tot)}</span><button class="go" data-act="st-fish-all">Sell all the fish</button></div>`;
    }
    h = goods + (fish.length ? h + wares : wares + h);
    h += '<p class="twm-hint">Prices change a little every day. The more of one thing you sell here, the less the next one fetches, and what you buy is scarce for a few days.</p>';
    return h;
  }

  /** A stall button: { note, bad } (shown on the panel). */
  function stallAct(r, a, d) {
    const S = STALLS[r]; if (!S) return { note: 'There is no stall here.', bad: true };
    const rec = stallRecord(r), day = stallDay(), now = stallNow();
    const { stallQuote, stockLeft } = rulesOf(r);
    if (a === 'st-buy') {
      const l = S.lineOf(d.line); if (!l || l.side !== 'sell') return { note: 'The stall does not sell that.', bad: true };
      if (l.kind === 'upgrade') {   // Phase 13 (2.5): the drysuit: set in state.g.upgrades (coldwater.js reads it); no stock, no supply, one to a person
        if (state.g.upgrades && state.g.upgrades[l.upgrade]) return { note: `You have the ${l.one} already.`, bad: true };
        const price = stallQuote(rec, l.id, 1, day, now).total;
        if (state.g.money < price) return { note: `Not enough money: the ${l.one} costs ${price} coins and you have ${state.g.money}.`, bad: true };
        state.addMoney(-price); if (!state.g.upgrades || typeof state.g.upgrades !== 'object') state.g.upgrades = {}; state.g.upgrades[l.upgrade] = 1;
        if (state.emit) state.emit('change'); if (state.save) state.save();
        return { note: `Bought the ${l.one} for ${price} coins. It is yours from now on.`, bad: false };
      }
      const left = stockLeft(rec, l.id, now), n = Math.min(Math.max(1, Math.floor(+d.n || 1)), left);
      if (!left) return { note: `${l.name} is sold out for now. The village makes more over the next few days.`, bad: true };
      const q = stallQuote(rec, l.id, n, day, now);
      if (state.g.money < q.total) return { note: `Not enough money: ${many(l, n)} cost ${q.total} coins and you have ${state.g.money}.`, bad: true };
      let got = 0;
      if (l.kind === 'tackle') {   // Phase 14 (C-03): bait and lures into the tackle box (fishing.js tackle.add; a lure is kept up to three, as at the Driftwood Key shop)
        const T = tw().fishing && tw().fishing.tackle; if (!T || typeof T.add !== 'function') return { note: P14.notReady, bad: true };
        const have = typeof T.count === 'function' ? T.count(l.tackle) : 0;
        if (!l.pack && have >= 3) return { note: `You already have three of the ${l.name.toLowerCase()}. That is all your tackle box holds.`, bad: true };
        const k = l.pack ? n : Math.min(n, 3 - have);
        for (let i = 0; i < k; i++) T.add(l.tackle, l.pack || 1);
        got = k;
      } else if (l.kind === 'pantry') { const C = cookApi(); if (!C || typeof C.addIngredient !== 'function' || !C.addIngredient(l.pantry, n)) return { note: 'Your pantry cannot take it: the cooking pantry is not ready.', bad: true }; got = n; }
      else for (let i = 0; i < n; i++) { if (!state.addLoot || !state.addLoot({ speciesId: l.item, name: l.name, length: l.length, weight: l.weight, loot: r })) break; got++; }
      if (!got) return { note: 'Your bag is full. Sell or stow something first.', bad: true };
      const paid = got === n ? q.total : q.units.slice(0, got).reduce((x, y) => x + y, 0);
      state.addMoney(-paid); recordStall(r, l.id, -got); if (state.save) state.save();
      return { note: `Bought ${many(l, got)} for ${paid} coins.${l.kind === 'pantry' ? ' It is in your pantry.' : l.kind === 'tackle' ? P14.done : ' It is in your bag.'}${got < n && l.kind !== 'tackle' ? ' Your bag had no room for the rest.' : ''}`, bad: false };
    }
    if (a === 'st-sell') {
      const l = S.lineOf(d.line); if (!l || l.side !== 'buy' || l.kind !== 'cargo') return { note: 'The stall does not buy that.', bad: true };
      if (!boatAtStall()) return { note: `The boat is not at the ${S.stall.landing || 'jetty'}. Bring her alongside to unload cargo.`, bad: true };
      const have = economy.cargoCount(l.good), n = Math.min(have, Math.max(1, Math.floor(+d.n || 1)));
      if (!n) return { note: `You have no ${GOOD[l.good].name.toLowerCase()} in the hold.`, bad: true };
      const q = stallQuote(rec, l.id, n, day, now), took = economy.takeCargo(l.good, n);
      if (took < n) return { note: 'The cargo could not be unloaded. Try again.', bad: true };
      state.addMoney(q.total); recordStall(r, l.id, n); if (state.save) state.save();
      return { note: `Sold ${n} ${n === 1 ? GOOD[l.good].parcel : GOOD[l.good].parcel + 's'} of ${GOOD[l.good].name.toLowerCase()} for ${q.total} coins.`, bad: false };
    }
    if (a === 'st-find') {   // Phase 13 (2.5): a find in your bag the stall wants
      const l = S.lineOf(d.line); if (!l || l.side !== 'buy' || l.kind !== 'find') return { note: 'The stall does not buy that.', bad: true };
      const have = findsIn(l), n = Math.min(have.length, Math.max(1, Math.floor(+d.n || 1)));
      if (!n) return { note: `You have no ${l.many} in your bag.`, bad: true };
      const q = stallQuote(rec, l.id, n, day, now), k = state.removeFish(have.slice(0, n).map((f) => f.id));
      if (k !== n) return { note: 'They could not be sold. Try again.', bad: true };
      state.addMoney(q.total); recordStall(r, l.id, n); if (state.save) state.save();
      return { note: `Sold ${many(l, n)} for ${q.total} coins.`, bad: false };
    }
    if (a === 'st-fish-all') { stallConfirm = r; return { note: '', bad: false }; }
    if (a === 'st-fish-no') { stallConfirm = ''; return { note: '', bad: false }; }
    if (a === 'st-fish' || a === 'st-fish-kind' || a === 'st-fish-ok') {   // one (or d.n) of a kind, all of a kind, every fish
      stallConfirm = '';
      const gs = a === 'st-fish-ok' ? stallFish(r) : stallFish(r).filter((x) => x.id === d.sp); if (!gs.length) return { note: 'You have none of those fish here.', bad: true };
      let total = 0, count = 0;
      for (const g of gs) {
        const n = a === 'st-fish' ? Math.min(g.items.length, Math.max(1, Math.floor(+d.n || 1))) : g.items.length, q = fishQuote(r, g, n), items = g.items.slice(0, n);
        const k = state.removeFish(items.map((f) => f.id)); if (k !== n) return { note: 'The fish could not be sold. Try again.', bad: true };
        state.addMoney(q.total); recordStall(r, 'fish:' + g.id, n); total += q.total; count += n;
      }
      const st = state.g.stats; st.sold = (st.sold ?? 0) + count; st.earned = (st.earned ?? 0) + total;
      if (state.save) state.save();
      return { note: gs.length === 1 ? `Sold ${count} ${gs[0].name.toLowerCase()} for ${total} coins.` : `Sold ${count} fish for ${total} coins.`, bad: false };
    }
    return undefined;
  }

  function openStall(r, at = null) {
    if (!STALLS[r]) return false;
    build(); if (!root) return false;
    if (isOpen) close();
    cur = ''; curStall = r; stallAt = at && Number.isFinite(at.x) ? { x: at.x, z: at.z } : null; bigBuy.clear(); stallConfirm = '';
    note = ''; noteBad = false; isOpen = true; pauseHold(state, 'trade-ui', () => isOpen);
    hookNet(); publishStall(r);
    document.body.appendChild(root); openAtFish();
    unsub = state.on('change', () => { if (isOpen) render(); });
    return true;
  }

  return { update, open, close, renderBody, act, counters, moveCounter, boatNear, openYard, get isOpen() { return isOpen; },
    openStall, stallAct, stallBody, stallRecord, regionTick, get stall() { return curStall; } };
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('twt-css')) return;
  const s = document.createElement('style'); s.id = 'twt-css';
  s.textContent = `.twt-panel .twm-body h3.twt-h{margin:14px 0 6px;font-size:14px;color:#ffd27a;font-weight:600}
.twt-panel .twm-body h3.twt-h:first-of-type{margin-top:6px}
.twm-panel .twt-routes{margin:12px 0 4px;color:#cfe6f5;font-size:13px}.twm-panel .twt-routes summary{cursor:pointer;color:#ffd27a}
.twm-panel .twt-routes p{margin:6px 0}
.twm-panel h3.twt-h{margin:14px 0 6px;font-size:14px;color:#ffd27a;font-weight:600}
.twm-panel button[disabled]{opacity:.45;cursor:default}
.twm-panel .twt-seen{overflow-x:auto}.twm-panel .twt-seen table{border-collapse:collapse;font-size:12.5px;width:100%}
.twm-panel .twt-seen th,.twm-panel .twt-seen td{padding:4px 6px;border-bottom:1px solid rgba(190,230,255,.1);text-align:right;font-weight:400;color:#cfe6f5}
.twm-panel .twt-seen thead th{color:#a9cbe0;vertical-align:bottom}.twm-panel .twt-seen thead th small{display:block;font-size:11px;color:#8fb3c9}
.twm-panel .twt-seen tbody th{text-align:left;color:#eaf7ff}.twm-panel .twt-seen td.best{color:#ffd27a;font-weight:600}`;
  document.head.appendChild(s);
}
