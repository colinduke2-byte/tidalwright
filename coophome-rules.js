// Tidewright co-op home: the pure rules (no DOM, no three.js). coophome.js and the Phase 6 modules use them; the node test
// tests/coophome/rules.mjs checks them. Every number is in COOP_RULES at the top.

export const COOP_RULES = {
  pickShare: 0.5,              // a garden pick in a co-op game takes this share of each crop (rounded up)
  giveCoins: [100, 500, 1000], // the Key fund buttons a guest sees
  rescueJoinR: 300,            // m: a guest this close to the boat in trouble when she is saved joined the rescue
  maxGift: 100000,             // the most coins or materials one gift carries
};
export const COOP_PICK_SHARE = COOP_RULES.pickShare;

/** What a garden pick takes of n ripe: all of it alone, half (rounded up) in a co-op game. */
export function pickShare(n, inSession) { n = Math.max(0, Math.floor(n) || 0); return inSession ? Math.ceil(n * COOP_RULES.pickShare) : n; }

/** The night passes when I am ready and every other player in the game is too. */
export function sleepAllReady(meReady, othersReady) { return !!meReady && othersReady.every(Boolean); }

/** Fast travel and the skipper in a co-op game: null (go) or the reason. players: [{ name, role, aboard }] (the others). */
export function travelBlock(mode, hostName, players) {
  if (mode === 'solo') return null;
  if (mode === 'guest') return `The host decides where the boat goes. Ask ${hostName} to fast travel or hire the skipper.`;
  const off = players.filter((p) => p.role === 'guest' && !p.aboard).map((p) => p.name);
  if (off.length) return `Everyone must be aboard first: ${off.join(' and ')} ${off.length > 1 ? 'are' : 'is'} not on the boat.`;
  return null;
}

/** A build paid by the host: the Key fund first, then the host's purse. { ok, fromFund, fromPurse, reason } */
export function payBuild(coins, fund, money) {
  coins = Math.max(0, Math.round(coins) || 0); fund = Math.max(0, Math.floor(fund) || 0); money = Math.max(0, Math.floor(money) || 0);
  const fromFund = Math.min(coins, fund), fromPurse = coins - fromFund;
  if (fromPurse > money) return { ok: false, fromFund, fromPurse, reason: `Not enough money: it costs ${coins} coins, the Key fund holds ${fund} and you have ${money}.` };
  return { ok: true, fromFund, fromPurse, reason: '' };
}
/** A build a guest asks for: only the fund pays (the host's purse is never spent by a guest). */
export function guestPays(coins, fund) {
  coins = Math.max(0, Math.round(coins) || 0); fund = Math.max(0, Math.floor(fund) || 0);
  if (fund < coins) return { ok: false, reason: `The Key fund holds ${fund} coins and this step costs ${coins}. Give coins to the fund, or ask the host to build it.` };
  return { ok: true, reason: '' };
}

// Presence strings are cut at 64 characters and arrays at 32 entries (net.js), so everything published is short arrays.
/** Counts of the ids in `obj`, as the host publishes them: [12, 0, 4, ...] (ids order). */
export function encodeCounts(ids, obj) { return ids.map((id) => Math.max(0, Math.min(1e6, Math.floor((obj && obj[id]) || 0)))); }
export function decodeCounts(ids, a) {
  const out = {}; if (!Array.isArray(a)) return out;
  ids.forEach((id, i) => { const n = Math.max(0, Math.min(1e6, Math.floor(+a[i] || 0))); if (n) out[id] = n; });
  return out;
}

/** A gift of materials from what the giver has: { give: { id: n }, total } (never more than they have, nor than wanted). */
export function giftOf(have, want = null) {
  const give = {}; let total = 0;
  for (const id of Object.keys(have || {})) {
    const h = Math.max(0, Math.floor(have[id]) || 0), w = want ? Math.max(0, Math.floor(want[id] || 0)) : h, n = Math.min(h, w, COOP_RULES.maxGift);
    if (n > 0) { give[id] = n; total += n; }
  }
  return { give, total };
}
/** What a build step still lacks in the Key's store: { id: n }. */
export function missingMats(cost, store) {
  const out = {}; for (const id of Object.keys(cost || {})) { const n = (cost[id] | 0) - ((store && store[id]) | 0); if (n > 0) out[id] = n; } return out;
}

/** A guest reads the host's grants: the new ones addressed to `self` (seq not in `seen`, which it then holds). */
export function decodeGrants(cg, self, seen) {
  const out = [];
  if (!cg || !Array.isArray(cg.g) || !self) return out;
  for (const e of cg.g) {
    if (!Array.isArray(e) || e[0] !== self || !Number.isFinite(e[1]) || seen.has(e[1])) continue;
    seen.add(e[1]);
    out.push({ seq: e[1], kind: String(e[2] || ''), a: Number.isFinite(e[3]) ? e[3] : 0, b: typeof e[4] === 'string' ? e[4] : '' });
  }
  return out;
}

/** The guests who joined a rescue: those who helped (acted) and those within reach of her when she was saved. */
export function rescueJoiners(players, x, z, acted) {
  const out = [];
  for (const p of players) {
    if (p.role !== 'guest') continue;
    const near = Number.isFinite(p.x) && Number.isFinite(p.z) && Math.hypot(p.x - x, p.z - z) < COOP_RULES.rescueJoinR;
    if (near || (acted && acted.has(p.peer))) out.push(p.peer);
  }
  return out;
}

/** Outposts as the host publishes them: 'siteId:jhs,...' with one letter a built step. */
export const STEP_LETTER = { jetty: 'j', hut: 'h', stall: 's', store: 't', smoke: 'k', beacon: 'b' };
const LETTER_STEP = Object.fromEntries(Object.entries(STEP_LETTER).map(([k, v]) => [v, k]));
export function encodeOutposts(sites) {
  const out = [];
  for (const id of Object.keys(sites || {})) { const b = (sites[id] && sites[id].built) || []; if (b.length && out.length < 32) out.push([id, b.map((s) => STEP_LETTER[s] || '').join('')]); }
  return out;
}
export function decodeOutposts(a) {
  const out = {}; if (!Array.isArray(a)) return out;
  for (const e of a) { if (!Array.isArray(e) || typeof e[0] !== 'string' || typeof e[1] !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(e[0])) continue; out[e[0]] = [...e[1]].map((c) => LETTER_STEP[c]).filter(Boolean); }
  return out;
}

/** The village as the host publishes it: aboard [[id, station]] and villagers [[id, job, home]]. */
export function encodeVillage(members) {
  const a = [], v = [];
  for (const m of members) {
    if (m.source !== 'rescue') continue;
    if (m.status === 'crew' && a.length < 8) a.push([m.id, m.station || '']);
    else if (m.status === 'villager' && v.length < 24) v.push([m.id, m.job || '', m.home || '']);
  }
  return { a, v };
}
const ID = /^[a-z0-9_-]{1,32}$/;
export function decodeVillage(w, nameOf = (id) => id) {
  const out = []; if (!w || typeof w !== 'object') return out;
  const str = (x) => (typeof x === 'string' && ID.test(x) ? x : null);
  if (Array.isArray(w.a)) for (const e of w.a) { const id = Array.isArray(e) && str(e[0]); if (id) out.push({ id, name: nameOf(id), source: 'rescue', status: 'crew', station: ['helm', 'sails', 'look'].includes(e[1]) ? e[1] : null, job: null, home: null }); }
  if (Array.isArray(w.v)) for (const e of w.v) { const id = Array.isArray(e) && str(e[0]); if (id) out.push({ id, name: nameOf(id), source: 'rescue', status: 'villager', station: null, job: str(e[1]), home: str(e[2]) }); }
  return out;
}

/** The rescue in progress as the host publishes it (null: none). */
export function encodeRescue(inc, gc = 0) {
  if (!inc) return null;
  return [inc.ref, inc.kind === 'crew' ? 1 : 0, Math.round(inc.x * 10) / 10, Math.round(inc.z * 10) / 10, Math.round(inc.h * 100) / 100, inc.step | 0, inc.taken | 0,
    inc.towing ? 1 : 0, Math.max(0, Math.round(inc.sink || 0)), inc.seen ? 1 : 0, gc | 0, inc.pump > 0 ? 1 : 0];
}
export function decodeRescue(a) {
  if (!Array.isArray(a) || typeof a[0] !== 'string' || !ID.test(a[0])) return null;
  const n = (i) => (Number.isFinite(a[i]) ? a[i] : 0);
  return { ref: a[0], kind: a[1] === 1 ? 'crew' : 'ship', x: n(2), z: n(3), h: n(4), step: n(5) | 0, taken: n(6) | 0, towing: a[7] === 1, sink: n(8), seen: a[9] === 1, gc: n(10) | 0, pump: a[11] === 1 ? 1 : 0 };
}

/** Coins pass between two co-op games (the guest's gift to the host's Key fund) only when both are Creative sandboxes or neither is:
 *  a sandbox's coins are free, so they never reach a normal save (the same rule as cooptrade.js canTrade). */
export const coinsMayPass = (aCreative, bCreative) => !!aCreative === !!bCreative;

// ───────── Phase 9 (gameplay leftovers): the bunk's prompt, hauling a friend's pot ─────────
/** What E on a bunk says: alone as before; in a co-op game you turn in and wait for the others (coophome.js sleepGate). */
export function bunkPrompt(base, mode, waiting) {
  if (mode !== 'host' && mode !== 'guest') return base;
  return waiting ? 'You have turned in. Esc to get up' : /evening/.test(base) ? base : 'E turn in (the night passes when everyone has)';
}
/** The nearest of the other players' pots within r of (x, z): pots [{ peer, name, id, x, z, ready }]. */
export function nearestPeerPot(pots, x, z, r) {
  let best = null, bd = r;
  for (const p of pots || []) { if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue; const d = Math.hypot(p.x - x, p.z - z); if (d <= bd) { bd = d; best = p; } }
  return best;
}
/** The owner hauled their pot because a friend asked (activities haulPot's result r): the line for the friend who hauled it
 *  (kept under 64 characters, the grant note's limit) and the line for the owner. */
export function haulNotes(owner, helper, r) {
  owner = String(owner || 'Your friend').slice(0, 16); helper = String(helper || 'Your friend').slice(0, 16);
  if (!r || !r.ok) return { helper: `${owner}'s pot needs more time on the bottom.`.slice(0, 64), owner: '' };
  const n = Array.isArray(r.got) ? r.got.length : 0, left = r.left | 0;
  const h = n ? `You haul ${owner}'s pot: ${n} go to ${owner}${left ? `, ${left} stay in it` : ''}.` : `${owner}'s pot comes up empty. It goes back to ${owner}.`;
  const o = n ? `${helper} hauled your pot: ${n} ${n === 1 ? 'animal is' : 'animals are'} yours${left ? `, and ${left} stay in it because your bag and hold are full` : ''}.`
    : left ? `${helper} hauled your pot, but your bag and hold are full: ${left} stay in it.` : `${helper} hauled your pot. It came up empty and is back with you.`;
  return { helper: h.slice(0, 64), owner: o };
}
