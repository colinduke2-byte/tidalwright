// Tidewright charts: sea charts sold at the market, one per region. Buying one clears the fog over that area of the map
// and names the islands and sea zones inside it (they are then drawn as if you had sailed there).
//
// What this module owns: the list of charts (CHARTS), ownership (state.g.charts = array of chart ids, saved with the game)
// and buying (buyChart). It does not touch the map: buyChart emits state 'chart' (id) and map.js listens, reveals the area and
// marks the islands and zones. The map also re-applies every owned chart when a save loads, so nothing else has to be saved.
// The market shows them in a Charts tab that this module adds with market.addTab (market.js needs no edit): addChartsTab(market, state).
import { ISLANDS, ZONES } from './atlas.js';
import { ONE, PART_AREA } from './places.js';
import { KNOWN } from './regions/loader.js';   // Phase 12 (3.1): where a far region lies
import { toolPic } from './shop-pics.js';   // a small picture for each thing on sale

// area: a circle (metres, world coordinates) that is cleared on the map. islands and zones: ids from atlas.js that the chart names.
// Prices (coins) sit between the first and second upgrades for the near charts and above them for the remote trench.
export const CHARTS = [
  { id: 'cays',     name: 'Chart of the eastern cays',      price: 150, area: { x: 3100,  z: -900,  r: 2500 }, islands: ['atoll', 'cays'],   zones: ['reef-atoll', 'reef-cays'] },
  { id: 'wrecks',   name: 'Chart of the wreck field',       price: 130, area: { x: 3100,  z: -3200, r: 1100 }, islands: [],                  zones: ['wrecks'] },
  { id: 'cliffs',   name: 'Chart of the northern cliffs', price: 140, area: { x: -1600, z: -3300, r: 1500 }, islands: ['cliffs'],        zones: [] },
  { id: 'volcano',  name: 'Chart of the volcano coast',     price: 120, area: { x: -2700, z: 1500,  r: 1500 }, islands: ['volcano'],         zones: [] },
  { id: 'mangrove', name: 'Chart of the mangrove shallows', price: 90,  area: { x: 2300,  z: 2500,  r: 1300 }, islands: ['mangrove'],        zones: ['flats-mangrove'] },
  { id: 'kelp',     name: 'Chart of the kelp forest',       price: 160, area: { x: -4300, z: -1900, r: 1400 }, islands: ['kelprock'],        zones: ['kelp'] },
  { id: 'trench',   name: 'Chart of the trench',            price: 300, area: { x: 600,   z: 6300,  r: 2800 }, islands: ['whalebone'],       zones: ['deep-north'] },
  // Phase 12 (3.1): a far region's chart. `region` is its id (regions/loader.js KNOWN) and `area` is in that region's own metres.
  // Buying it puts the region on the world chart as charted (worldchart.js listens to 'chart'); the map clears its area and names its
  // islands when you first come into the region (map.js).
  { id: 'farcoral', name: 'Chart of the far coral chain', price: 450, region: 'coral', area: ONE ? PART_AREA.coral : { x: 0, z: 0, r: 8000 }, islands: [], zones: [] },
  // Phase 13 (3.1): the cold north. `whole`: what the market's line says the chart puts on the world chart (the chain's is the default).
  { id: 'farnorth', name: 'Chart of the cold north', price: 480, region: 'north', area: ONE ? PART_AREA.north : { x: 0, z: 0, r: 8000 }, islands: [], zones: [], whole: 'the whole coast' },
];

const byId = new Map(CHARTS.map((c) => [c.id, c]));
/** A far region's centre in global metres (regions/loader.js KNOWN), or null. */
export const farAt = (id) => { const K = KNOWN.find((k) => k.id === id); return K ? K.at : null; };
export const chartById = (id) => byId.get(id) ?? null;
export const chartOwned = (state, id) => Array.isArray(state.g.charts) && state.g.charts.includes(id);

const CARD = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Plain description of where a chart's area is, from the home dock: "about 4 km east". */
export function chartWhere(c, from = { x: 0, z: 0 }) {
  const at = c.region ? farAt(c.region) : null, cx = at ? at.x + c.area.x : c.area.x, cz = at ? at.z + c.area.z : c.area.z;
  const dx = cx - from.x, dz = cz - from.z, km = Math.hypot(dx, dz) / 1000;
  if (at) return `about ${Math.round(km / 10) * 10} km ${CARD[Math.round(((Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8]} of the dock`;
  const brg = (Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2);          // 0 = north (-z), 90 degrees = east (+x)
  return `about ${Math.max(1, Math.round(km * 2) / 2)} km ${CARD[Math.round(brg / (Math.PI / 4)) % 8]} of the dock`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** One line for the market: counts only, so the names stay a discovery. */
export function chartBlurb(c) {
  if (c.region) return `Far islands ${chartWhere(c)}. It puts ${c.whole || 'the whole chain'} on your world chart.`;
  const parts = [];
  if (c.islands.length) parts.push(plural(c.islands.length, 'island', 'islands'));
  if (c.zones.length) parts.push(plural(c.zones.length, 'sea area', 'sea areas'));
  return `Names ${parts.join(" and ") || "the waters"} ${chartWhere(c)}.` + (c.rumours ? ' The fisherman who drew it marked something strange out at sea.' : '');   // rumours: set by landmarks.js
}
/** Names a chart reveals (for the "bought" note). */
export function chartContents(c) {
  if (c.region) return [];
  const isl = c.islands.map((id) => ISLANDS.find((i) => i.id === id)?.name).filter(Boolean);
  return isl;
}

/** Buy a chart with coins. Returns { ok, reason? }. Emits 'chart' (id) so the map can reveal the area. */
export function buyChart(state, id) {
  const c = byId.get(id);
  if (!c) return { ok: false, reason: 'That chart is not for sale.' };
  if (chartOwned(state, id)) return { ok: false, reason: 'You already own this chart.' };
  if (state.g.money < c.price) return { ok: false, reason: `Not enough money: it costs ${c.price} coins and you have ${state.g.money}.` };
  if (!Array.isArray(state.g.charts)) state.g.charts = [];
  state.g.charts.push(id);
  state.addMoney(-c.price);
  state.emit('chart', id);
  state.emit('change');
  if (state.save) state.save();
  return { ok: true, chart: c };
}

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
/** Add the Charts tab to the market panel (market.addTab, see market.js). Call once after createMarket. */
export function addChartsTab(market, state) {
  if (!market || !market.addTab) return false;
  market.addTab({
    id: 'charts', label: 'Charts',
    render() {
      let h = '<p class="twm-hint top">A chart clears the fog on your map over one region and names its islands and sea areas. Open the map with M to see it.</p><div class="twm-rows">';
      for (const c of CHARTS) {
        const own = chartOwned(state, c.id), can = state.g.money >= c.price;
        h += `<div class="twm-row">${toolPic('chart')}<div class="twm-name"><b>${esc(c.name)}</b><span>${own ? (c.region ? 'On your world chart (M, then World).' : `On your map: ${esc(chartContents(c).join(', ') || 'sea areas')}.`) : esc(chartBlurb(c))}</span></div>`
          + (own ? '<div class="twm-val dim">Owned</div>'
            : `<div class="twm-val${can ? '' : ' dim'}">${c.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="buy-chart" data-chart="${c.id}" data-key="c-${c.id}">Buy</button>`) + '</div>';
      }
      return h + '</div>';
    },
    act(a, d) {
      if (a !== 'buy-chart') return undefined;
      const r = buyChart(state, d.chart);
      return r.ok ? { note: `Bought: ${r.chart.name}. ${r.chart.region ? 'It is on your world chart now (M, then World).' : 'It is on your map now (M).'}` } : { note: r.reason, bad: true };
    },
  });
  return true;
}

// sanity: every id a chart names must exist in the atlas (checked once, logs nothing in normal play)
export const CHARTS_OK = CHARTS.every((c) => c.islands.every((i) => ISLANDS.some((x) => x.id === i)) && c.zones.every((z) => ZONES.some((x) => x.id === z)));
