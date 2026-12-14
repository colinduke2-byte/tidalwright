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
import { ECON, GOOD, GOODS, MARKET_NAMES, ROUTES, stepsText, roleOf } from './economy.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys

const TRADE_UI = {
  counterR: 2.4,        // m: E reach at a counter
  walkAway: 6,          // m: the panel closes beyond this from the counter
  reachDock: 40,        // m: the boat's distance from the Driftwood Key dock or the Gullhaven quay that counts as alongside
  reachBeach: ECON.reach,   // m: from an outpost landing (a boat may lie at anchor off it)
  upFromRoot: 0.4,      // the outpost counter's place between the jetty root (0) and the hut spot (1)
};
const OUTPOST_MARKETS = ['atoll', 'volcano', 'mangrove', 'cays', 'whalebone'];

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coins = (n) => `${n} coin${n === 1 ? '' : 's'}`;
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

export function createTradeUI({ state, economy, player, boat, world = null, market = null, town = null, outposts = null }) {
  const counters = [];
  const byMarket = {};
  function addCounter(c) {
    counters.push(c); byMarket[c.market] = c;
    if (c.it) state.addInteractable({ id: 'trade-' + c.market, x: c.x, z: c.z, r: TRADE_UI.counterR, label: `E trade goods at ${MARKET_NAMES[c.market]}`, use: () => open(c.market) });
  }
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

  // ───────── the panel's content (shared with the market tab) ─────────
  function renderBody(m) {
    const near = boatNear(m), name = MARKET_NAMES[m];
    const used = Math.round(state.holdKgUsed()), cap = state.stat('holdKg'), cargo = economy.cargo();
    let h = `<p class="twm-hint top">${near ? `The boat is at the landing. Hold: ${used} of ${cap} kg used, ${Math.round(economy.cargoKg())} kg of it cargo.`
      : `Bring the boat to the landing to load or unload cargo. Hold: ${used} of ${cap} kg used.`}${economy.mode === 'guest' ? ' Prices are the host\'s.' : ''}</p>`;

    // requests
    const reqs = economy.requests(m);
    h += '<h3 class="twt-h">Requests</h3><div class="twm-rows">';
    if (!reqs.length) h += '<p class="twm-hint">No requests are posted here today. Islands post a new one every few days.</p>';
    for (const r of reqs) {
      const G = GOOD[r.good];
      h += `<div class="twm-row"><div class="twm-name"><b>${esc(r.by)}</b> ${r.booked ? '<em>Booked</em>' : ''}<span>${esc(r.text)} Needs ${r.qty} ${esc(G.name.toLowerCase())}; you have ${r.have} aboard. Pays ${coins(r.pay)} and ${esc(lc(r.extra))}. Due by the end of day ${r.due}.</span></div>
        ${r.booked ? '' : `<button data-act="tr-book" data-req="${esc(r.key)}">Book it</button>`}<button class="go" data-act="tr-deliver" data-req="${esc(r.key)}"${near && r.have >= r.qty ? '' : ' disabled'}>Deliver</button></div>`;
    }
    h += '</div>';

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
        h += `<div class="twm-row"><div class="twm-name"><b>${esc(G.name)}</b><small>${esc(G.parcel)}, ${kg} kg</small><span>${one.units[0]} coins each, ${spoilWord(G)}.${G.note ? ' ' + esc(G.note) : ''} Wanted at ${esc(G.wanted.map((w) => MARKET_NAMES[w]).join(', '))}.</span></div>
          <button data-act="tr-buy" data-good="${G.id}" data-n="1"${near && fit >= 1 ? '' : ' disabled'}>Buy 1 for ${one.units[0]}</button>
          ${lot > 1 ? `<button data-act="tr-buy" data-good="${G.id}" data-n="${lot}"${near ? '' : ' disabled'}>Buy ${lot} for ${ql.total}</button>` : ''}
          ${afford > lot ? `<button data-act="tr-buy" data-good="${G.id}" data-n="${afford}"${near ? '' : ' disabled'} title="${esc(stepsText(qa.steps))}">Buy ${afford} for ${qa.total}</button>` : ''}</div>`;
      }
      h += '</div>';
    }

    // sell the cargo
    h += '<h3 class="twt-h">Your cargo</h3><div class="twm-rows">';
    if (!cargo.length) h += '<p class="twm-hint">No trade goods in the hold.</p>';
    for (const c of cargo) {
      const role = roleOf(m, c.good), all = economy.quoteCargo(m, c.good, c.n), one = economy.quoteCargo(m, c.good, 1);
      const why = role === 'wanted' ? 'Wanted here.' : role === 'made' ? 'Made here, so they pay little for it.' : 'Not much call for it here.';
      h += `<div class="twm-row"><div class="twm-name"><b>${esc(c.name)}</b><small>${c.n} aboard, ${Math.round(c.kg)} kg, ${keepsText(c)}</small><span>${why}${c.n > 1 ? ` All ${c.n}: ${esc(stepsText(all.steps))}.` : ''}</span></div>
        <button data-act="tr-sell" data-good="${c.good}" data-n="1"${near ? '' : ' disabled'}>Sell 1 for ${one.total}</button>
        ${c.n > 1 ? `<button class="go" data-act="tr-sell" data-good="${c.good}" data-n="${c.n}"${near ? '' : ' disabled'}>Sell ${c.n} for ${all.total}</button>` : ''}</div>`;
    }
    h += '</div>';

    // what this island pays most for
    const wanted = economy.priceTable(m).filter((r) => r.role === 'wanted');
    if (wanted.length) h += `<p class="twm-hint">${esc(name)} pays best for ${esc(wanted.map((r) => `${r.name.toLowerCase()} (${r.sell})`).join(', '))}. The more of one good you bring, the less each parcel fetches, until the island has used it up over the next days.</p>`;

    // prices seen elsewhere, and the routes
    const others = Object.keys(MARKET_NAMES).filter((k) => k !== m && economy.seen(k));
    if (others.length) {
      h += '<h3 class="twt-h">Prices you have seen</h3><div class="twm-rows">';
      for (const k of others) {
        const s = economy.seen(k), list = Object.entries(s.prices).map(([g, p]) => `${GOOD[g].name.toLowerCase()} ${p}`).join(', ');
        h += `<div class="twm-row"><div class="twm-name"><b>${esc(MARKET_NAMES[k])}</b><small>day ${s.day}</small><span>${esc(list)}</span></div></div>`;
      }
      h += '</div>';
    }
    h += `<details class="twt-routes"><summary>Trade runs worth sailing</summary>${ROUTES.map((r) => `<p><b>${esc(r.name)}.</b> ${esc(r.text)}</p>`).join('')}</details>`;
    const S = economy.record.stats;
    if (S.runs) h += `<p class="twm-hint">${S.runs} trade ${S.runs === 1 ? 'run' : 'runs'} so far, ${S.profit >= 0 ? `${coins(Math.round(S.profit))} profit` : `${coins(-Math.round(S.profit))} lost`} in all.</p>`;
    return h;
  }
  const lc = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  function maxAfford(m, good, fit) {
    let lo = 0, hi = Math.max(0, Math.min(fit, 200));
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (economy.quote(m, good, mid, 'buy').total <= state.g.money) lo = mid; else hi = mid - 1; }
    return lo;
  }

  /** A button pressed: returns { note, bad } (the market tab shows it) and refreshes. */
  function act(m, a, d) {
    let r = null;
    // (tr- names: the fish market's own panel already answers 'buy' and 'sell')
    if (a === 'tr-buy' || a === 'tr-sell' || a === 'tr-deliver') {
      if (!boatNear(m)) return { note: 'The boat is not at the landing. Bring her alongside to load or unload cargo.', bad: true };
    }
    if (a === 'tr-buy') r = economy.buy(m, d.good, +d.n || 1);
    else if (a === 'tr-sell') r = economy.sell(m, d.good, +d.n || 1);
    else if (a === 'tr-book') r = economy.book(d.req);
    else if (a === 'tr-deliver') r = economy.deliver(d.req);
    else return undefined;
    return r.ok ? { note: r.text, bad: false } : { note: r.reason, bad: true };
  }

  // ───────── the standalone panel (Gullhaven and the outpost islands) ─────────
  let root = null, panel = null, isOpen = false, cur = '', note = '', noteBad = false, wasPaused = false, unsub = null;
  function build() {
    if (root || typeof document === 'undefined') return;
    injectCss();
    root = document.createElement('div'); root.className = 'twm-root twt-root';
    root.innerHTML = '<div class="twm-panel twt-panel" role="dialog" aria-label="Trade goods"></div>';
    panel = root.firstChild;
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
    root.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b) { if (b.dataset.act === 'close') { close(); return; } const r = act(cur, b.dataset.act, b.dataset); if (r) { note = r.note; noteBad = r.bad; } render(); return; }
      if (e.target === root) close();
    });
  }
  // While open, the panel takes the keys (registered now, with the other panels, so it runs before the pause menu's Esc).
  if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);
  function open(m) {
    if (!MARKET_NAMES[m]) return false;
    build(); if (!root) return false;
    if (isOpen) close();
    cur = m; note = ''; noteBad = false; isOpen = true; wasPaused = state.paused; state.paused = true;
    economy.noteSeen(m);
    document.body.appendChild(root); render();
    unsub = economy.onChange(() => { if (isOpen) render(); });
    return true;
  }
  function close() {
    if (!isOpen) return; isOpen = false; root.remove(); state.paused = wasPaused;
    if (unsub) { unsub(); unsub = null; }
  }
  function render() {
    if (!isOpen) return;
    const top = panel.querySelector('.twm-body')?.scrollTop || 0;
    panel.innerHTML = `<div class="twm-head"><div><b>Trade at ${esc(MARKET_NAMES[cur])}</b><span>${esc(state.clockText())}</span></div>
      <div class="twm-money">${state.g.money} coins</div><button class="twm-x" data-act="close" aria-label="Close">Esc</button></div>
      <div class="twm-body">${renderBody(cur)}</div>${note ? `<div class="twm-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`;
    const b = panel.querySelector('.twm-body'); if (b) b.scrollTop = top;
  }

  function update(dt) {
    placeQuay();
    economy.update(dt);
    if (isOpen && player && player.position && player.mode === 'walk') {
      const c = byMarket[cur]; if (c && c.it && Math.hypot(player.position.x - c.x, player.position.z - c.z) > TRADE_UI.walkAway) close();
    }
  }

  return { update, open, close, renderBody, act, counters, boatNear, get isOpen() { return isOpen; } };
}

function injectCss() {
  if (typeof document === 'undefined' || document.getElementById('twt-css')) return;
  const s = document.createElement('style'); s.id = 'twt-css';
  s.textContent = `.twt-panel .twm-body h3.twt-h{margin:14px 0 6px;font-size:14px;color:#ffd27a;font-weight:600}
.twt-panel .twm-body h3.twt-h:first-of-type{margin-top:6px}
.twm-panel .twt-routes{margin:12px 0 4px;color:#cfe6f5;font-size:13px}.twm-panel .twt-routes summary{cursor:pointer;color:#ffd27a}
.twm-panel .twt-routes p{margin:6px 0}
.twm-panel h3.twt-h{margin:14px 0 6px;font-size:14px;color:#ffd27a;font-weight:600}
.twm-panel button[disabled]{opacity:.45;cursor:default}`;
  document.head.appendChild(s);
}
