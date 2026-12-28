// Tidewright: second-hand boats at Piran's yard in Gullhaven (Phase 7, agent gear; draft docs/drafts/phase7-rare-parts-used-boats.md
// section 2). Now and then Piran has a boat for sale that somebody has sailed before: cheaper than new, with some wear, one fault
// that needs his hands, a history, and sometimes a rare part still fitted (rareparts.js). They are the fleet's own tiers
// (shipyard.js TIERS, found by id), so a used boat is a boat like any other once she is yours.
//
// When. One listing at a time, for USED_TUNE.lasts days of every USED_TUNE.every, from day USED_TUNE.firstDay. Which one is drawn
// from the save's seed among the listings you can buy: a boat of a kind you do not own yet, one you have not bought before, and
// her owner's to sell. The boats of people who were rescued (Iwan, Peter, Hester, Rosa) are sold once they have moved to
// Driftwood Key (roster.js status 'villager'): their old boats were laid up in Gullhaven. Demelza's skiff is hers to sell any time.
// The draft's sixth listing, Bram's sloop Low Water, is left out: you always own a sloop (the boat you started with) and a fleet
// holds one boat of each kind, so she could never be sold to you. Bram's keel shoe comes from Whalebone instead (rareparts.js).
//
// Where. The card is in the shipyard's Boats tab (shipyard.js yardPanels). Buying needs the panel opened at Gullhaven (E with
// Piran, town.js), the boat lying in the harbour as for any yard work; anywhere else the card says what is waiting there.
// The price is a share of the same boat new. Her fault holds that much wear on the hull or the sails (shipyard.js
// yardHooks.wearFloor): ordinary repairs and kits cannot take it off until Piran fixes it, for its own share of the new price.
//
// Saved in state.g.used = { v: 1, seed, bought: { id: day }, fault: { tier: id } }. A save without it has bought none.
import { RARE_BY_ID } from './rareparts.js';

export const USED_TUNE = { every: 6, lasts: 3, firstDay: 2 };

// The listings (the draft's table). share: price as a share of the boat new. fault: the repair it needs (share of the boat new,
// and the wear it holds until fixed). rare: the rare part still fitted (rareparts.js), or null.
export const USED = [
  { id: 'bracken', boat: 'skiff', name: 'Bracken', owner: 'demelza', ownerName: 'Demelza', share: 0.65, rare: null,
    fault: { text: 'The starboard oarlock is worn oval.', fix: 'refit the oarlock', done: 'The oarlock is refitted.', part: 'hull', share: 0.07, wear: 30 },
    quirk: 'The port thwart takes a sideways seat with a handline.',
    says: 'She spent most mornings on the flats, and Demelza always pulled the starboard oar a little harder.' },
  { id: 'northwindow', boat: 'cutter', name: 'North Window', owner: 'iwan', ownerName: 'Iwan', share: 0.72, rare: null,
    fault: { text: 'The mainsail seam is worn by the reef points.', fix: 'restitch the seam', done: 'The seam is restitched.', part: 'sail', share: 0.08, wear: 35 },
    quirk: 'A narrow pane above the chart table lets in a strip of daylight.',
    says: 'Iwan fitted that pane so he could read a bearing without lighting the cabin lamp.' },
  { id: 'ashspoon', boat: 'smack', name: 'Ash Spoon', owner: 'peter', ownerName: 'Peter', share: 0.72, rare: 'baitwell',
    fault: { text: 'The bait-well grate is warped.', fix: 'replace the grate', done: 'The grate is replaced.', part: 'hull', share: 0.09, wear: 30 },
    quirk: 'The old well cover doubles as a low seat.',
    says: 'Peter could tell the grate was lifting by the sound it made under his boots.' },
  { id: 'shortstitch', boat: 'lugger', name: 'Short Stitch', owner: 'hester', ownerName: 'Hester', share: 0.76, rare: 'longwinch',
    fault: { text: 'The winch pawl is rounded.', fix: 'replace the pawl', done: 'The pawl is replaced.', part: 'sail', share: 0.08, wear: 25 },
    quirk: 'A rope grip Hester laid herself on the winch handle.',
    says: 'She came into Gullhaven with a plain handle and left with that grip before the tide turned.' },
  { id: 'eveningrill', boat: 'ketch', name: 'Evening Rill', owner: 'rosa', ownerName: 'Rosa', share: 0.79,
    fault: { text: 'The companionway seal is tired and the cask cradle loose.', fix: 'reseal the hatch and fix the cradle', done: 'The hatch is resealed and the cradle is fast.', part: 'hull', share: 0.06, wear: 20 },
    quirk: 'A thumb groove worn into one corner of the hatch.',
    says: 'Rosa brought her in for the loose cask before it had done any harm to the boards.' },
];
export const USED_BY_ID = Object.fromEntries(USED.map((u) => [u.id, u]));
const ANYTIME = new Set(['demelza']);   // townsfolk who can sell whenever (the rest once they live on the Key)

export const priceOf = (u, newPrice) => Math.round(newPrice * u.share / 10) * 10;
export const fixPriceOf = (u, newPrice) => Math.max(10, Math.round(newPrice * u.fault.share / 5) * 5);
export function cleanUsed(r) {
  const out = { v: 1, seed: 0, bought: {}, fault: {} };
  if (r && typeof r === 'object') {
    out.seed = Number.isFinite(r.seed) ? r.seed >>> 0 : 0;
    if (r.bought && typeof r.bought === 'object') for (const k of Object.keys(r.bought)) if (USED_BY_ID[k]) out.bought[k] = Math.max(1, r.bought[k] | 0);
    if (r.fault && typeof r.fault === 'object') for (const k of Object.keys(r.fault)) if (/^\d{1,2}$/.test(k) && USED_BY_ID[r.fault[k]]) out.fault[k] = r.fault[k];
  }
  return out;
}
const hash = (a, b) => { let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0x27d4eb2d) >>> 0; return (h ^ (h >>> 15)) >>> 0; };
/** The listing for sale on `day`, or null. can(u): may this one be offered (shipyard and roster rules). Pure: tests call it. */
export function offerOn(day, seed, can) {
  const T = USED_TUNE, d = (day | 0) - T.firstDay; if (d < 0) return null;
  const k = Math.floor(d / T.every); if (d - k * T.every >= T.lasts) return null;
  const list = USED.filter(can); if (!list.length) return null;
  return { u: list[hash(seed, k) % list.length], until: T.firstDay + k * T.every + T.lasts - 1 };
}
/** The next day from `day` on which a listing is up (for "come back on day ..."). */
export function nextOfferDay(day) {
  const T = USED_TUNE, d = Math.max(0, (day | 0) - T.firstDay), k = Math.floor(d / T.every);
  return d - k * T.every < T.lasts ? day | 0 : T.firstDay + (k + 1) * T.every;
}

/** createUsedBoats({ state, yard, tiers, tierOf, yardPanels, yardHooks, roster?, rare? }) -> api. tiers / tierOf: shipyard.js TIERS and
 *  tierOf; yardPanels / yardHooks: shipyard.js's hooks; roster: roster.js (getRoster(state)); rare: rareparts.js's api. */
export function createUsedBoats({ state, yard, tiers, tierOf, yardPanels = null, yardHooks = null, roster = null, rare = null, player = null } = {}) {
  const D = () => { if (!state.g.used || state.g.used.v !== 1) { state.g.used = cleanUsed(state.g.used); if (!state.g.used.seed) state.g.used.seed = (Math.random() * 4294967295) >>> 0; } return state.g.used; };
  if (state.on) state.on('load', () => { state.g.used = cleanUsed(state.g.used); D(); });
  const Y = () => yard.record;
  const can = (u) => {
    const t = tierOf(u.boat); if (t < 0) return false;
    if (D().bought[u.id] || Y().owned.includes(t)) return false;
    if (ANYTIME.has(u.owner)) return true;
    const m = roster && roster.get ? roster.get(u.owner) : null;
    return !!(m && m.status === 'villager');
  };
  const offer = () => offerOn(state.g.day | 0, D().seed, can);
  const atGullhaven = (ctx) => { const p = ctx && ctx.place ? ctx.place() : null; return !!(p && p.name === 'Gullhaven'); };

  // a fault holds its wear until Piran fixes it
  if (yardHooks) {
    const f0 = yardHooks.wearFloor;
    yardHooks.wearFloor = (t, q) => { const id = D().fault[t], u = id && USED_BY_ID[id], b = (f0 ? f0(t, q) : 0) | 0; return u && u.fault.part === q && Y().owned.includes(t) ? Math.max(b, u.fault.wear) : b; };
  }

  /** Buy the listing on offer. pay: the shipyard panel's pay (it checks the boat lies in the harbour and the coins). */
  function buy(id, pay) {
    const o = offer(); if (!o || o.u.id !== id) return { ok: false, reason: 'That boat is not for sale today.' };
    const u = o.u, t = tierOf(u.boat), T = tiers[t], price = priceOf(u, T.price);
    const r = pay(price, `the ${T.name.toLowerCase()} ${u.name}`); if (!r.ok) return r;
    const y = Y(), up = {};
    let rareNote = '';
    if (u.rare && rare) {   // the rare part comes with her, if you have not found one already
      const R = RARE_BY_ID[u.rare];
      if (R && R.lv && !(rare.record.got || {})[u.rare]) { up[R.key] = R.lv; rare.markGot(u.rare); rareNote = ` She still has her ${R.name.toLowerCase()} fitted.`; }
    }
    y.owned.push(t);
    y.fleet[t] = { up, look: {}, name: u.name, wear: { hull: u.fault.part === 'hull' ? u.fault.wear : 10, sail: u.fault.part === 'sail' ? u.fault.wear : 10 }, hold: [] };
    const G = D(); G.bought[u.id] = state.g.day | 0; G.fault[t] = u.id;
    if (state.emit) state.emit('used-bought', { id: u.id, tier: t });
    return { ok: true, text: `She is yours: the ${T.name.toLowerCase()} ${u.name}, ${u.ownerName}'s old boat, for ${price.toLocaleString('en-US')} coins.${rareNote} ${u.fault.text} Piran can ${u.fault.fix} for ${fixPriceOf(u, T.price)} coins. Sail her from her card.` };
  }
  /** Have Piran fix the fault of boat t. */
  function fix(t, pay) {
    const G = D(), id = G.fault[t], u = id && USED_BY_ID[id]; if (!u || !Y().owned.includes(t)) return { ok: false, reason: 'Nothing on that boat needs Piran.' };
    const T = tiers[t], price = fixPriceOf(u, T.price);
    const r = pay(price, `Piran's work to ${u.fault.fix}`); if (!r.ok) return r;
    delete G.fault[t];
    const w = Y().fleet[t].wear; w[u.fault.part] = Math.max(0, w[u.fault.part] - u.fault.wear);
    return { ok: true, text: `${u.fault.done} Piran's work on the ${u.name} cost ${price} coins.` };
  }

  if (yardPanels) yardPanels.push({ tab: 'boats',
    /** The boat on offer, for the yard's list of boats (null: none today), and the words for when there is none. */
    offer: () => { const o = offer(); if (!o) return null; const t = tierOf(o.u.boat); return { tier: t, boat: tiers[t].id, name: `${tiers[t].name} ${o.u.name}`, price: priceOf(o.u, tiers[t].price) }; },
    none: () => `Second-hand boats: nothing for sale today. Ask again from day ${nextOfferDay((state.g.day | 0) + 1)}.`,
    /** at: the boat the yard shows, 'used' or a tier: the offer's card, or that boat's own fault (without it, everything). */
    render(ctx, at = null) {
    const e = ctx.esc, G = D(), o = offer(), here = atGullhaven(ctx);
    let h = '';
    if (at !== null && at !== 'used') { /* one of the other boats is shown */ } else if (o) {
      const u = o.u, t = tierOf(u.boat), T = tiers[t], price = priceOf(u, T.price), R = u.rare && rare ? RARE_BY_ID[u.rare] : null, withRare = R && !(rare.record.got || {})[u.rare];
      h += `<div class="twy-card twy-wide twy-used"><div class="twy-cardhead"><div><b>For sale at Gullhaven: the ${e(T.name.toLowerCase())} ${e(u.name)}</b><small>Second-hand, ${e(u.ownerName)}'s old boat. ${Math.round(u.share * 100)}% of her price new, until day ${o.until}.</small></div>`
        + (here ? (ctx.buyBtn ? ctx.buyBtn({ act: 'used-buy', id: u.id }, price, `used:${u.id}`) : `<button data-act="used-buy" data-id="${u.id}" data-key="used-buy">Buy for ${price.toLocaleString('en-US')}</button>`) : '<div class="twy-tag">At Piran\'s yard</div>') + '</div>'
        + `<p>Piran says: "${e(u.says)}"</p><p>${e(u.fault.text)} Piran can ${e(u.fault.fix)} for ${fixPriceOf(u, T.price)} coins (${Math.round(u.fault.share * 100)}% of her price new), charged apart. ${e(u.quirk)}${withRare ? ` Fitted: the ${e(R.name.toLowerCase())}, a rare part.` : ''}</p>`
        + (here ? '' : '<p>Ask Piran at the Gullhaven slip to buy her.</p>') + '</div>';
    } else {
      const nd = nextOfferDay((state.g.day | 0) + 1);
      h += `<div class="twy-card twy-wide twy-used"><div class="twy-cardhead"><div><b>Second-hand boats</b><small>Piran in Gullhaven sells a boat somebody has sailed before now and then, cheaper than new.</small></div></div><p>Nothing for sale today. Ask again from day ${nd}.</p></div>`;
    }
    for (const t of Object.keys(G.fault).map(Number)) {   // owned used boats with a fault
      const u = USED_BY_ID[G.fault[t]]; if (at !== null && at !== t || !u || !Y().owned.includes(t)) continue;
      const T = tiers[t], price = fixPriceOf(u, T.price);
      h += `<div class="twy-card twy-wide twy-used"><div class="twy-cardhead"><div><b>The ${e(T.name.toLowerCase())} ${e(u.name)}</b><small>${e(u.fault.text)} Repairs and kits cannot mend it.</small></div>`
        + (here ? (ctx.buyBtn ? ctx.buyBtn({ act: 'used-fix', i: t }, price, `used-fix:${t}`, false, `Piran, ${u.fault.fix}`) : `<button data-act="used-fix" data-i="${t}" data-key="used-fix${t}">Piran, ${e(u.fault.fix)} ${price}</button>`) : '<div class="twy-tag">Piran fixes it in Gullhaven</div>') + '</div></div>';
    }
    return h;
  }, act(a, d, ctx) {
    if (a === 'used-buy') { if (!atGullhaven(ctx)) return { ok: false, reason: 'Piran sells her at the Gullhaven slip. Sail there and ask him.' }; const o = offer(), T = o && tiers[tierOf(o.u.boat)], ask = o && o.u.id === d.id && ctx.ask ? ctx.ask(`used:${d.id}`, priceOf(o.u, T.price), `The ${T.name.toLowerCase()} ${o.u.name}`) : null; if (ask) return ask; const r = buy(d.id, ctx.pay); if (r.ok) ctx.done(); return r; }
    if (a === 'used-fix') { if (!atGullhaven(ctx)) return { ok: false, reason: 'Only Piran can fix it, at the Gullhaven slip.' }; const r = fix(+d.i, ctx.pay); if (r.ok) ctx.done(); return r; }
    return null;
  } });
  // a used boat's history, in her own words (for the shipyard and the journal)
  const historyOf = (t) => { const G = D(), id = Object.keys(G.bought).find((k) => tierOf(USED_BY_ID[k].boat) === t && Y().owned.includes(t)); const u = id && USED_BY_ID[id]; return u ? `${u.ownerName}'s old boat. ${u.quirk}` : ''; };

  const api = { offer, buy, fix, historyOf, get record() { return D(); }, can };
  if (typeof window !== 'undefined' && window.__tw) window.__tw.used = api;
  void player;
  return api;
}
