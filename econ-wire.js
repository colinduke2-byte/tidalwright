// Tidewright: the wires from the Phase 7 modules to the one price source, economy.js (Phase 7 fix round).
// economy.js owns every trade price (quote(market, good, qty, side)). The workshop (crafting.js) asks for its bench supplies
// through setPriceSource(fn); this file builds that fn. The traders' adapter is in traders.js (economyForTraders), the co-op
// stall's price hook is in cooptrade.js (fairPrice). Pure: no DOM, no three.js (tests/econ-wire/*.mjs).
import { GOOD, ECON } from './economy.js';

// ═════════════════════════════ numbers (one table) ═════════════════════════════
/** Craft supplies that are also an economy.js trade good: matId -> { good, market (where it is made, so it can be bought) }.
 *  The bench keeps its own price scale (a square metre of cloth is not a cut length): the economy moves it by the same
 *  share the economy's price has moved from its table price (a flooded or short market, the daily swing). */
export const CRAFT_GOODS = {
  cloth: { good: 'sailcloth', market: 'cliffs' },
};
/** The ratio is held between these, so a bad quote can never make a bench supply free or absurd. */
export const CRAFT_RATIO = { min: 0.5, max: 2 };

/** fn(matId, basePrice) -> coins per unit, for crafting.setPriceSource. getEconomy: () => economy | null (looked up each call). */
export function craftPriceSource(getEconomy, table = CRAFT_GOODS) {
  return (mat, base) => {
    const T = table[mat], e = typeof getEconomy === 'function' ? getEconomy() : null;
    if (!T || !e || typeof e.quote !== 'function' || !GOOD[T.good]) return base;
    let q; try { q = e.quote(T.market, T.good, 1, 'buy'); } catch (err) { return base; }
    const rest = GOOD[T.good].price * ECON.role.made.buy;
    if (!q || !q.ok || !q.units || !(q.units[0] > 0) || !(rest > 0)) return base;
    const k = Math.min(CRAFT_RATIO.max, Math.max(CRAFT_RATIO.min, q.units[0] / rest));
    return Math.max(1, base * k);
  };
}
