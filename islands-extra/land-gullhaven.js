// Tidewright: Gullhaven's worked land (plan data for farmland.js; the format is at the top of that file). World metres.
// NEAR: the hill round the town, the first thing seen from the harbour. DOWNS (land-gullhaven-downs.js): the upland farm and the ways round the cliffs.
import { DOWNS } from './land-gullhaven-downs.js';
// Hedges set along the contour of banks too steep to plough (a plot there would be a cliff of soil): sections s times a hedge's own 2 m along
// the line, its ends free. They hold the bank, shelter the trees below them, and draw the hillside's shape for a boat coming in.
const bank = (pts, s = 1.15) => pts.slice(1).flatMap(([bx, bz], i) => {
  const [ax, az] = pts[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / (2 * s))), ry = Math.atan2(bx - ax, bz - az);
  return Array.from({ length: n }, (_, k) => ({ key: 'field-hedge', x: ax + (bx - ax) * (k + 0.5) / n, z: az + (bz - az) * (k + 0.5) / n, ry, sz: L / n / 2 * 1.12, sy: 0.95 + 0.15 * Math.sin(ax + k * 2), r: 0.8 }));
});
/** Fruit trees standing free on a bank, no plot round them. */
const trees = (list) => list.map(([x, z, s = 1]) => ({ key: 'crop-fruit', x, z, s, ry: (x * 1.7 + z) % 6.28, r: 0.28 * s }));
const NEAR = {
  fields: [
    // ── the allotments above the back lane: three narrow terraces on the shelf over the cottages, sheltered by the flank behind them
    { id: 'lane-greens', pts: [[-1600.5, -3104], [-1593.5, -3089], [-1605.5, -3083], [-1613, -3099.5]], edge: ['hedge', 'rail', 'wall', 'rail'], gates: [{ e: 0, t: 0.7, w: 1.6, kind: 'gap' }], crop: 'greens', rows: 0.44, row: 1.7, step: 1.9 },
    { id: 'lane-dug', pts: [[-1593.5, -3089], [-1586, -3073.5], [-1598.5, -3067], [-1605.5, -3083]], edge: ['hedge', 'rail', 'wall', null], gates: [{ e: 0, t: 0.35, w: 1.6, kind: 'gap' }], crop: null, ground: 'soil', strips: 1.7, rows: 0.44, sow: 'sown', even: 1, thin: 0, row: 1.7 },
    { id: 'lane-top', pts: [[-1586, -3073.5], [-1580, -3061], [-1589.5, -3055.5], [-1598.5, -3067]], edge: ['hedge', 'hedge', 'wall', null], gates: [{ e: 0, t: 0.6, w: 1.6, kind: 'gap' }], crop: 'greens', rows: 0.5, row: 1.8, step: 2 },
    // ── the good flat soil by the wood, behind the tavern
    { id: 'wood-garden', pts: [[-1601, -3152], [-1599.5, -3134], [-1592, -3134.5], [-1577, -3142], [-1579, -3152]], edge: ['wall', 'hedge', 'hedge', 'rail', null], gates: [], crop: 'greens', rows: 1.6, row: 1.9, step: 2.1 },
    // ── the ring of terraces round the head of the combe, below the terrace lane
    { id: 'ring-west', pts: [[-1583, -3199], [-1591, -3216], [-1611, -3208.5], [-1604, -3191]], edge: [null, 'hedge', 'wall', 'rail'], gates: [], crop: 'orchard', rows: 0.44, row: 5, step: 4.8 },
    { id: 'ring-corner', pts: [[-1591, -3216], [-1597.5, -3231], [-1597, -3238], [-1612, -3240], [-1611, -3208.5]], edge: ['rail', 'rail', 'wall', 'wall', null], gates: [{ e: 0, t: 0.5, w: 2.4, kind: 'bars' }], crop: null, ground: 'green', strips: 3.4, rows: 0.2 },
    { id: 'ring-school', pts: [[-1597, -3238], [-1581, -3246], [-1586, -3258.5], [-1605, -3249.5], [-1612, -3240]], edge: ['hedge', 'rail', 'hedge', 'hedge', null], gates: [{ e: 0, t: 0.8, w: 2, kind: 'gap' }], crop: 'greens', rows: 2.03, row: 1.8, step: 2 },
    { id: 'ring-end', pts: [[-1581, -3246], [-1552, -3259], [-1554.5, -3267], [-1586, -3258.5]], edge: ['hedge', 'hedge', 'hedge', null], gates: [{ e: 1, t: 0.5, w: 2, kind: 'gap' }], crop: 'maize', rows: 1.99, row: 2.2, step: 2.1 },
    // ── the east foot of the combe: an orchard and two narrow closes that follow the hill round to the east bank
    { id: 'east-orchard', pts: [[-1507, -3238], [-1483, -3216], [-1473, -3228], [-1498, -3247]], edge: ['hedge', 'wall', null, 'wall'], gates: [{ e: 0, t: 0.55, w: 2.4, kind: 'bars' }], crop: 'orchard', rows: 0.83, row: 5, step: 4.8 },
    { id: 'east-close', pts: [[-1483, -3216], [-1464, -3198.5], [-1453, -3208], [-1473, -3228]], edge: ['hedge', 'rail', null, null], gates: [], crop: null, ground: 'soil', strips: 2.2, rows: 0.83, sow: 'sown', even: 1, thin: 0, row: 1.8 },
    { id: 'east-plot', pts: [[-1464, -3198.5], [-1447, -3177], [-1435, -3183], [-1453, -3208]], edge: ['hedge', 'wall', null, null], gates: [{ e: 0, t: 0.5, w: 2, kind: 'gap' }], crop: 'maize', rows: 0.67, row: 2.1, step: 2 },
    // ── the brow west of the town: hill pasture and strips of hay, their lower wall the line a boat sees
    { id: 'brow-north', pts: [[-1651, -3188], [-1675, -3193], [-1698, -3185], [-1708, -3152], [-1676, -3141], [-1643, -3147], [-1642, -3166]], edge: ['rail', 'rail', 'rail', 'rail', 'rail', 'wall', 'wall'], gates: [{ e: 1, t: 0.5, w: 3, kind: 'bars' }], crop: null, ground: 'pasture' },
    { id: 'brow-hay', pts: [[-1643, -3147], [-1676, -3141], [-1708, -3152], [-1702, -3118], [-1709, -3098], [-1672, -3104], [-1642, -3096], [-1647, -3126]], edge: [null, null, null, null, null, null, 'wall', 'wall'], gates: [], crop: 'hay', rows: 1.6, strips: 9, row: 11, step: 10 },
    { id: 'brow-south', pts: [[-1642, -3096], [-1672, -3104], [-1709, -3098], [-1710, -3070], [-1682, -3052], [-1632, -3058], [-1637, -3076]], edge: ['rail', 'rail', 'rail', 'rail', 'rail', 'wall', 'wall'], gates: [{ e: 2, t: 0.5, w: 3, kind: 'bars' }], crop: null, ground: 'pasture' },
    { id: 'head-strips', pts: [[-1632, -3058], [-1682, -3052], [-1710, -3070], [-1700, -3030], [-1704, -3010], [-1664, -3006], [-1630, -3014], [-1626, -3036]], edge: [null, null, null, null, null, 'wall', 'wall', 'wall'], gates: [], crop: null, ground: 'stubble', strips: 8, rows: 1.75 },
    { id: 'head-down', pts: [[-1630, -3014], [-1664, -3006], [-1704, -3010], [-1690, -2968], [-1660, -2958], [-1638, -2966]], edge: null, gates: [], crop: null, ground: 'pasture' },
    // ── the low shelf inside the harbour mouth: the first worked ground a boat passes, tilled in strips behind a hedge against the salt wind
    { id: 'cove-greens', pts: [[-1577, -2967], [-1598, -2962], [-1605, -2941], [-1580, -2942]], edge: ['wall', 'wall', null, 'hedge'], gates: [{ e: 3, t: 0.45, w: 2.4, kind: 'bars' }], crop: 'greens', rows: 3.02, row: 2.1, step: 2.1 },
    { id: 'cove-strips', pts: [[-1580, -2942], [-1605, -2941], [-1614, -2917], [-1588, -2915]], edge: [null, 'wall', null, 'hedge'], gates: [], crop: null, ground: 'soil', strips: 2.6, rows: 1.7, sow: 'sown', even: 1, thin: 0, row: 1.8 },
    { id: 'cove-close', pts: [[-1588, -2915], [-1614, -2917], [-1624, -2896], [-1612, -2888], [-1595, -2890]], edge: ['wall', 'rail', 'rail', 'rail', 'hedge'], gates: [{ e: 4, t: 0.5, w: 2.6, kind: 'bars' }], crop: null, ground: 'pasture' },
    { id: 'farm-fold', pts: [[-1694, -3220], [-1678, -3218], [-1679, -3228], [-1695, -3230.5]], edge: 'wall', gates: [{ e: 0, t: 0.35, w: 3, kind: 'bars' }], crop: null, ground: 'fallow', tumble: 0.12 },
    // ── the high hay ground over the combe
    { id: 'high-hay', pts: [[-1653, -3243], [-1665, -3266], [-1665, -3286], [-1688, -3292], [-1706, -3276], [-1695, -3252], [-1698, -3236], [-1676, -3232]], edge: ['wall', 'wall', null, null, null, null, null, 'wall'], gates: [], crop: 'hay', rows: 0.2, strips: 8, row: 12, step: 11 },
    // ── the east shelf, along the lookout trail
    { id: 'shelf-corn', pts: [[-1373, -3160], [-1379, -3185], [-1377, -3207], [-1350, -3203], [-1328, -3210], [-1333, -3182], [-1327, -3160], [-1350, -3164]], edge: ['wall', 'wall', null, null, null, null, null, null], gates: [], crop: null, ground: 'stubble', strips: 6, rows: 0.05 },
    { id: 'shelf-green', pts: [[-1377, -3207], [-1367, -3223], [-1351, -3239], [-1330, -3248], [-1322, -3230], [-1328, -3210], [-1350, -3203]], edge: ['wall', 'wall', 'wall', null, null, null, null], gates: [{ e: 1, t: 0.5, w: 3, kind: 'bars' }], crop: null, ground: 'green', strips: 7, rows: 1.5 },
    { id: 'east-down', pts: [[-1391, -3225], [-1404, -3232], [-1430, -3263], [-1424, -3283], [-1388, -3276], [-1369, -3246]], edge: ['wall', 'wall', 'wall', 'rail', 'rail', 'wall'], gates: [{ e: 5, t: 0.35, w: 3, kind: 'bars' }, { e: 3, t: 0.7, w: 3, kind: 'bars' }], crop: null, ground: 'pasture' },
    { id: 'saddle-hay', pts: [[-1424, -3293], [-1446, -3296], [-1466, -3295], [-1482, -3316], [-1464, -3334], [-1440, -3329], [-1412, -3333], [-1417, -3312]], edge: null, gates: [], crop: null, ground: 'hay', strips: 9, rows: 1.5 },
  ],
  buildings: [
    { kind: 'byre', x: -1701, z: -3213, ry: 1.1 }, { kind: 'shed', x: -1711, z: -3199, ry: 1.9 },
    { kind: 'shed', x: -1538.5, z: -3249, ry: -1.35, size: [3.4, 2.8], wall: '#a88f6e', door: '#7a4a3a' }, { kind: 'well', x: -1540, z: -3261.5, ry: 0.4 },
    { kind: 'thatch', x: -1597, z: -3146, ry: 1.4 },
    { kind: 'kiln', x: -1606.5, z: -3006, ry: 1.5 }, { kind: 'shelter', x: -1343, z: -3153, ry: -0.3 },
    { kind: 'shed', x: -1567, z: -2950, ry: 1.9, wall: '#8f8a80' }, { kind: 'ruin', x: -1685, z: -2896, ry: 0.6 },
  ],
  props: [
    { key: 'trough', x: -1690.5, z: -3214, ry: 0.3, r: 0.8 }, { key: 'trough', x: -1660, z: -3184, ry: 1.5, r: 0.8 },
    { key: 'skep', x: -1600, z: -3195.5, ry: 2 }, { key: 'skep', x: -1602, z: -3199, ry: 2.2 },
    { key: 'woodpile', x: -1534.5, z: -3249, ry: 1.7, r: 0.8 }, { key: 'woodpile', x: -1598, z: -3012, ry: 0.9, r: 0.8 },
    // ── the west bank over the cottages: one long hedge along it and an old orchard above, up to the foot of the pasture wall
    ...bank([[-1623.3, -3146], [-1624.8, -3132], [-1626.3, -3118], [-1625.5, -3104], [-1623, -3090], [-1618.3, -3076], [-1612.8, -3062]]),
    ...trees([[-1630, -3144], [-1632.6, -3137, 0.9], [-1629.6, -3131, 1.1], [-1630, -3119, 0.9], [-1634, -3113, 1.1], [-1633, -3101, 0.85], [-1629.5, -3095, 1.05], [-1630.6, -3088], [-1626.4, -3075, 1.1], [-1621, -3070], [-1621.4, -3063, 0.9]]),
    // ── the head of the combe over the school: two hedges and a row of trees, each higher and shorter than the last, and the trees at the top of the
    //    lane that mark the way to the farm from the water
    ...bank([[-1604, -3281], [-1586, -3285.5], [-1568, -3288.3], [-1559, -3291.3], [-1550, -3296], [-1541, -3299.5]]),
    ...bank([[-1624, -3303.2], [-1610, -3305.5], [-1600, -3307.8], [-1590, -3310.8], [-1580, -3314.3], [-1572, -3318]]),
    ...trees([[-1593, -3274.5], [-1586.5, -3277.5, 0.9], [-1580, -3277, 1.1], [-1573, -3280], [-1566, -3280.5, 0.9], [-1559.5, -3284.5, 1.05], [-1552.5, -3287], [-1606, -3298, 0.95], [-1598, -3300.5], [-1589, -3302.5, 0.9], [-1580.5, -3306]]),
    { key: 'gumbo', x: -1609, z: -3352.5, ry: 0.4, s: 1.15, r: 0.45 }, { key: 'gumbo', x: -1603, z: -3350, ry: 2.1, s: 0.95, r: 0.4 }, { key: 'gumbo', x: -1615.5, z: -3358, ry: 4, r: 0.4 },
  ],
  paths: [
    { id: 'hill-path', name: 'from the back lane to the hill farm', surface: 'grit', pts: [[-1566.2, -3095.2], [-1576, -3099], [-1589, -3107], [-1599, -3116], [-1609, -3135], [-1625, -3165], [-1643, -3194], [-1662, -3212], [-1677, -3212], [-1692, -3205]] },
    { id: 'garden-path', name: 'behind the lane cottages', surface: 'grit', pts: [[-1593, -3110], [-1595, -3103], [-1590, -3090], [-1582.5, -3074.5], [-1576.5, -3062], [-1573, -3045]] },
    { id: 'headland-path', name: 'from the back lane to the headland', surface: 'grit', pts: [[-1558.8, -3063.8], [-1562, -3054], [-1573, -3043], [-1590, -3026], [-1611, -3013], [-1621, -2992], [-1628, -2962], [-1633, -2934], [-1650, -2907], [-1674, -2889]] },
    { id: 'terrace-lane', name: 'from the school round the head of the combe', surface: 'grit', pts: [[-1556.1, -3232.4], [-1549.5, -3236], [-1548, -3246], [-1547, -3260], [-1550.5, -3269.5], [-1557, -3270.8], [-1572, -3267], [-1589, -3261.5], [-1609, -3250.5], [-1622, -3238], [-1642, -3226], [-1661.5, -3212]] },
    { id: 'combe-climb', name: 'from the terrace lane to the top of the combe', surface: 'grit', pts: [[-1589, -3261.5], [-1604, -3270], [-1625, -3282], [-1645, -3297], [-1641, -3316], [-1616, -3328], [-1590, -3335]] },
    { id: 'foot-path', name: 'from the school to the lookout trail', surface: 'grit', pts: [[-1548, -3246], [-1529, -3242], [-1509, -3234], [-1485, -3212], [-1466, -3195], [-1449, -3174], [-1441, -3157], [-1436, -3140], [-1428, -3128]] },
    { id: 'cove-path', name: 'along the low shelf inside the harbour mouth, a loop with the headland path', surface: 'grit', pts: [[-1562, -3054], [-1558, -3035], [-1561, -3008], [-1564, -2984], [-1573, -2965], [-1576.5, -2941], [-1584, -2914], [-1591, -2889], [-1608, -2883], [-1628, -2886], [-1650, -2892], [-1674, -2889]] },
    { id: 'brow-track', name: 'from the hill farm along the brow to the headland', surface: 'grit', pts: [[-1692, -3205], [-1703, -3191], [-1712, -3152], [-1707, -3118], [-1715, -3084], [-1707, -3040], [-1709, -3012], [-1695, -2966], [-1684, -2915], [-1676, -2890]] },
    { id: 'saddle-path', name: 'from the lookout trail over the saddle to the brow of the combe', surface: 'grit', pts: [[-1356, -3242], [-1364, -3256], [-1386, -3280], [-1424, -3288], [-1444, -3289], [-1458, -3290.5]] },
  ],
  yards: [{ x: -1692, z: -3206, r: 9 }, { x: -1538, z: -3257, r: 6 }, { x: -1599, z: -3015, r: 5 }],
  // street ends (the back lane, the combe street), the seat on the headland, the brow over the combe, and the join with the downs
  joins: [[-1566, -3095, 4], [-1559, -3064, 4], [-1556, -3233, 4], [-1674, -2889, 5], [-1458, -3290.5, 5], [-1590, -3335, 5], [-1573, -3045, 4]],
};
const both = (k) => [...(NEAR[k] || []), ...(DOWNS[k] || [])];
export const LAND = { stone: ['#efeadd', '#dcd6c6', '#f4f0e6', '#cfc8b6'], fields: both('fields'), buildings: both('buildings'), props: both('props'), paths: both('paths'), yards: both('yards'), joins: both('joins') };
