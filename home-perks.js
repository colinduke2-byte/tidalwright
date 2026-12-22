// Tidewright: what the buildings of Driftwood Key do in play (open list 6.04, 6.16). Pure rules over the save (state.g.home), no DOM and
// no three.js; node tests: tests/home/perks-node.mjs. House (sleep), workshop (crafting level), jetty (berths), garden (crops), aquarium,
// trophy wall and lookout already worked; this file gives the other five something to do at every step:
//   smokehouse   fish smoked at the Key sells for a little more at each step (SMOKE_K, on top of COOK.preserve.smoke)
//   boat shed    repairs cost less while the boat lies at the Key (REPAIR_K; the shipyard card shows the lower price)
//   care pen     animals are well again sooner (careDays)
//   ice house    fish left on ice at the Key do not go off (store / take, home.capacity('icehouse').iceKg)
//   net loft     room to look after more pots (potMaxOf)
// Everything is read from the save, never from what is drawn, so nothing depends on load order. A guest in a co-op game has the
// use of their OWN Key's buildings only (their own save), as with the crops and the crafting levels.
export const HOME_PERKS = {
  smokeK: [1, 1.06, 1.12],          // by smokehouse step: the value of fish smoked at the Key
  repairK: [0.7, 0.55, 0.4],        // by boat shed step: share of the shipyard's repair price at the Key
  careK: [1, 0.75, 0.5],            // by care pen step: share of an animal's stay
  pots: [4, 5, 6, 8],               // by net loft step (0 = none): the pots you can look after
  keyR: 330,                        // m from the middle of the Key: a boat here lies at the Key
};
const DAY = 20 * 60;   // state.js DAY_SECONDS
export const homeLv = (g, id) => { const h = g && g.home; return h && h.claimed && h.lv ? Math.max(0, Math.min(3, h.lv[id] | 0)) : 0; };
export const smokeK = (g) => { const l = homeLv(g, 'smokehouse'); return l ? HOME_PERKS.smokeK[l - 1] : 1; };
export const repairK = (g) => { const l = homeLv(g, 'boatshed'); return l ? HOME_PERKS.repairK[l - 1] : 1; };
export const potMaxOf = (g) => HOME_PERKS.pots[homeLv(g, 'netloft')];
/** Whole days an animal stays, never under one. */
export const careDays = (g, days) => { const l = homeLv(g, 'carepen'); return Math.max(1, Math.round(days * (l ? HOME_PERKS.careK[l - 1] : 1))); };

// ---- the ice house store: state.g.home.ice = [fish items], each with storedAt (day * 1e6 + seconds) ----
export const iceList = (g) => (g.home && Array.isArray(g.home.ice) ? g.home.ice : []);
export const iceUsed = (g) => iceList(g).reduce((a, f) => a + (f.weight || 0), 0);
/** A saved list made safe: real items only, never cut (what was put in comes out, whatever the ice house holds now). */
export const cleanIce = (l) => (Array.isArray(l) ? l.filter((f) => f && typeof f === 'object' && Number.isFinite(f.id) && typeof f.speciesId === 'string') : []);
/** Put items on ice up to maxKg. take(id) removes the item from bag or hold and says whether it did. Returns how many went in. */
export function iceStore(g, items, maxKg, take) {
  const l = g.home.ice = iceList(g); let n = 0, kg = iceUsed(g);
  for (const f of items) {
    if (f.loot || kg + (f.weight || 0) > maxKg) continue;   // (a lighter fish further on may still fit)
    if (!take(f.id)) continue;
    f.storedAt = g.day * 1e6 + g.time; l.push(f); kg += f.weight || 0; n++;
  }
  return n;
}
/** Move the clocks of a stored fish on by the time it lay on ice, so it comes out as fresh as it went in (caught, preserved and
 *  packed-in-ice times alike: cooking.js reads all of them as days with a fraction, except caughtDay / caughtTime). */
export function offIce(f, day, time) {
  if (Number.isFinite(f.storedAt)) {
    const d0 = Math.floor(f.storedAt / 1e6), held = Math.max(0, (day - d0) * DAY + (time - (f.storedAt - d0 * 1e6)));
    let t = (f.caughtTime || 0) + held, d = f.caughtDay || 1; while (t >= DAY) { t -= DAY; d++; }
    f.caughtDay = d; f.caughtTime = t;
    for (const k of ['presAt', 'iceAt', 'iceUntil']) if (Number.isFinite(f[k])) f[k] += held / DAY;
    delete f.storedAt;
  }
  return f;
}
/** Take fish off the ice into the bag until it is full. Returns how many came out. */
export function iceTake(g, bagFull, put) {
  const l = iceList(g); let n = 0;
  while (l.length && !bagFull()) { put(offIce(l.shift(), g.day, g.time)); n++; }
  return n;
}
/** The boat shed's price on repairs, on top of whatever else sets it (rareparts.js uses the same hook). boat: { position }; away() true
 *  outside the home waters. The shipyard shows and takes the lower price by itself (shipyard.js fixCost). */
export function installRepair(hooks, state, boat, away = () => false) {
  const k0 = hooks.repairK;
  hooks.repairK = (t, q) => (k0 ? k0(t, q) : 1) * (!away() && Math.hypot(boat.position.x, boat.position.z) < HOME_PERKS.keyR ? repairK(state.g) : 1);
}
