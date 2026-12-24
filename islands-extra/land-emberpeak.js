// Tidewright: the worked land of island 'volcano' (plan data for farmland.js; the format is at the top of that file). World metres.
// Emberpeak: gardens where the ash has weathered to black soil and the ground lies level enough to hold it, walled in the basalt cleared off them.
//   the east shelves   small terraces over the cliffs by the east landing and Ember beach, wet from the ravine: yams, bananas, a little fruit
//   the cane ground    the broad shelf on the old slide's delta in the south-west, sheltered by the scar: cane, an orchard and yams round the
//                      ruined boiling house, a day's work from the Cinder shelter's landing
//   the high garden    the one flat in the scar under the headwall, with a hut to sit out the rain in
//   the north shelf    an old house and its fruit trees gone wild, over the lava arch
// One way goes right round the island by the shore (over both stream mouths), with spurs to the footbridge, the south bananas and up the scar.
// The hot springs stay on the summit trail alone: the banks tried between it and the Ravine steps are steeper than a walker climbs.
export const LAND = {
  stone: ['#736d64', '#857d72', '#605a53'], worn: '#6f5e48',
  fields: [
    // the east shelves
    { id: 'shelf-yams', pts: [[-2474, 1506], [-2466, 1512], [-2455, 1525], [-2461, 1531], [-2468, 1520]], edge: ['wall', 'wall', null, null, 'wall'], gates: [{ e: 0, t: 0.45, w: 2.4, kind: 'gap' }], crop: 'yams', ground: 'darksoil', rows: 0.65, row: 2, step: 2 },
    { id: 'shelf-bananas', pts: [[-2455, 1525], [-2452, 1537], [-2452, 1549], [-2459, 1552], [-2460, 1541], [-2461, 1531]], edge: ['wall', null, null, null, null, 'wall'], gates: [{ e: 5, t: 0.5, w: 2.4, kind: 'gap' }], crop: 'bananas', rows: 0.3 },
    { id: 'ravine-step', pts: [[-2505, 1552], [-2500, 1552], [-2497, 1556], [-2501, 1558], [-2505, 1557]], edge: [null, 'wall', 'wall', 'wall', null], crop: 'yams', ground: 'darksoil', rows: 0.2, row: 2, step: 2 },
    { id: 'bay-bananas', pts: [[-2467, 1578], [-2461, 1583], [-2466, 1597], [-2475, 1597], [-2471, 1587]], edge: ['wall', 'wall', 'wall', null, null], crop: 'bananas', rows: 0.4 },
    { id: 'bay-yams', pts: [[-2466, 1597], [-2473, 1615], [-2480, 1632], [-2489, 1628], [-2485, 1612], [-2475, 1597]], edge: ['wall', 'wall', 'wall', null, null, null], crop: 'yams', ground: 'darksoil', rows: 0.4, row: 2.1, step: 2.1 },
    { id: 'cove-orchard', pts: [[-2510, 1648], [-2501, 1650], [-2496, 1655], [-2512, 1667], [-2529, 1678], [-2535, 1672], [-2526, 1662], [-2515, 1655]], edge: ['wall', 'wall', 'wall', 'wall', 'wall', null, null, null], gates: [{ e: 4, t: 0.5, w: 2.6 }], crop: 'orchard' },
    // the cane ground
    { id: 'west-cane', pts: [[-2868, 1713], [-2848, 1720], [-2838, 1729], [-2841, 1745], [-2857, 1747], [-2866, 1732]], edge: ['wall', 'wall', 'wall', 'wall', null, null], gates: [{ e: 1, t: 0.5 }], crop: 'cane', rows: 0.25, row: 2.5, step: 2.1, strips: 7.5 },
    { id: 'middle-cane', pts: [[-2838, 1729], [-2816, 1732], [-2806, 1738], [-2811, 1757], [-2836, 1760], [-2841, 1745]], edge: ['wall', 'wall', 'wall', 'wall', 'wall', null], gates: [{ e: 2, t: 0.35 }, { e: 3, t: 0.4 }], crop: 'cane', rows: -0.2, row: 2.5, step: 2.1, strips: 7.5 },
    { id: 'cliff-bananas', pts: [[-2857, 1747], [-2841, 1745], [-2836, 1760], [-2838, 1772], [-2848, 1764]], edge: null, crop: 'bananas', rows: 0.8 },
    { id: 'cane-yams', pts: [[-2836, 1760], [-2811, 1757], [-2805, 1768], [-2810, 1781], [-2826, 1779], [-2838, 1772]], edge: [null, 'wall', 'wall', 'wall', 'wall', null], gates: [{ e: 1, t: 0.5, w: 2.6 }], crop: 'yams', ground: 'darksoil', rows: 1.45, row: 2.2, step: 2.2 },
    { id: 'house-orchard', pts: [[-2788, 1750], [-2768, 1743], [-2757, 1757], [-2762, 1776], [-2785, 1772]], edge: ['wall', 'wall', 'wall', 'wall', 'wall'], tumble: 0.3, gates: [{ e: 4, t: 0.6 }], crop: 'orchard' },
    { id: 'old-cane', pts: [[-2800, 1777], [-2785, 1772], [-2762, 1776], [-2767, 1789], [-2788, 1788]], edge: null, ground: 'fallow', strips: 5, rows: 1.5 },
    { id: 'point-cane', pts: [[-2723, 1787], [-2706, 1782], [-2691, 1782], [-2688, 1790], [-2703, 1796], [-2720, 1798]], edge: ['wall', 'wall', 'wall', null, null, 'wall'], tumble: 0.12, gates: [{ e: 0, t: 0.4 }], crop: 'cane', rows: 0.35, row: 2.5, step: 2.1, strips: 7.5 },
    // the far shelves
    { id: 'shelter-walk', pts: [[-2920, 1636], [-2909, 1640], [-2905, 1652], [-2913, 1658], [-2921, 1650]], edge: 'wall', tumble: 0.35, gates: [{ e: 0, t: 0.4 }], ground: 'pasture' },
    { id: 'west-strip', pts: [[-2944, 1597], [-2931, 1596], [-2927, 1615], [-2930, 1638], [-2938, 1640], [-2941, 1620]], edge: [null, 'wall', 'wall', null, null, null], crop: 'bananas', rows: 0.1 },
    { id: 'high-garden', pts: [[-2785, 1598], [-2773, 1595], [-2766, 1603], [-2766, 1618], [-2777, 1619], [-2783, 1609]], edge: ['wall', null, 'wall', 'wall', 'wall', 'wall'], gates: [{ e: 3, t: 0.5, w: 2.4 }], crop: 'yams', ground: 'darksoil', rows: 0.2, row: 2.1, step: 2.1 },
    { id: 'south-bananas', pts: [[-2660, 1739], [-2645, 1731], [-2628, 1729], [-2626, 1737], [-2640, 1744], [-2654, 1748]], edge: [null, null, null, 'wall', 'wall', null], gates: [{ e: 3, t: 0.88, w: 2.6 }], crop: 'bananas', rows: 1.2 },
    { id: 'north-fruit', pts: [[-2648, 1251], [-2634, 1248], [-2618, 1247], [-2612, 1250], [-2613, 1259], [-2630, 1260], [-2646, 1259]], edge: [null, null, null, 'wall', 'wall', 'wall', 'wall'], tumble: 0.55, gates: [{ e: 5, t: 0.5, w: 2.4, kind: 'gap' }], crop: 'orchard', thin: 0.3 },
  ],
  buildings: [
    { kind: 'dryrack', x: -2509, z: 1471, ry: 2.4 }, { kind: 'shed', x: -2522, z: 1649.5, ry: 0.9, wall: '#7d6c58', roof: '#5c4c40' }, { kind: 'thatch', x: -2770, z: 1602, ry: -0.6 },
    { kind: 'ruin', x: -2793, z: 1734, ry: 0.4 }, { kind: 'kiln', x: -2783, z: 1737, ry: -0.3 }, { kind: 'well', x: -2790, z: 1746 }, { kind: 'thatch', x: -2448, z: 1545, ry: -1.6 },
    { kind: 'shelter', x: -2920, z: 1628, ry: -1.3, roof: '#6b5a48' }, { kind: 'ruin', x: -2685, z: 1261, ry: 3 },
  ],
  props: [
    { key: 'trough', x: -2792.5, z: 1749.5, ry: 1.4, r: 0.8, c: '#8a857c' }, { key: 'barrow', x: -2787.5, z: 1739.5, ry: 0.8, r: 0.6 }, { key: 'woodpile', x: -2799, z: 1734, ry: 0.5, r: 0.9 },
    { key: 'woodpile', x: -2525.5, z: 1652.5, ry: 0.9, r: 0.9 }, { key: 'barrow', x: -2468, z: 1525, ry: 2.2, r: 0.6 }, { key: 'creels', x: -2908, z: 1668, ry: 0.4, r: 0.8 }, { key: 'creels', x: -2512.5, z: 1469, ry: 1.1, r: 0.8 },
    { key: 'trough', x: -2484, z: 1501, ry: 0.7, r: 0.8, c: '#8a857c' },
  ],
  paths: [
    { id: 'ember-beach', name: 'along Ember beach to the east landing', surface: 'soil', pts: [[-2517, 1431], [-2521, 1433], [-2517, 1438], [-2513, 1462], [-2503, 1472]] },
    { id: 'east-shelves', name: 'the shelf gardens, the bay and the cove orchard to the star stone', surface: 'soil', pts: [[-2494, 1490], [-2479, 1499], [-2465, 1518], [-2461, 1553], [-2468, 1563], [-2468, 1575], [-2487, 1610], [-2491, 1624], [-2498, 1624], [-2508, 1628], [-2510, 1631], [-2508, 1639], [-2510, 1644], [-2530, 1663], [-2549, 1688]] },
    { id: 'south-shore', name: 'the star stone to Black Step', surface: 'soil', pts: [[-2549, 1688], [-2567, 1725], [-2605, 1753], [-2621, 1770], [-2668, 1789], [-2683, 1789], [-2702, 1800], [-2718, 1804], [-2741, 1797]] },
    { id: 'south-spur', name: 'up to the south bananas', surface: 'soil', pts: [[-2623, 1768], [-2636, 1761], [-2633, 1751], [-2638, 1746]] },
    { id: 'step-way', name: 'Black Step to the boiling house', surface: 'soil', pts: [[-2741, 1797], [-2753, 1769], [-2754, 1757], [-2764, 1743], [-2794, 1742]] },
    { id: 'cane-way', name: 'the boiling house along the canes to the Cinder shelter', surface: 'soil', pts: [[-2794, 1742], [-2808, 1733], [-2834, 1727], [-2876, 1701], [-2888, 1700], [-2916, 1682]] },
    { id: 'cane-lane', name: 'between the plots to the cliff', surface: 'soil', pts: [[-2797, 1747], [-2801, 1756], [-2799, 1765], [-2803, 1784], [-2795, 1789]] },
    { id: 'west-shore', name: 'the Cinder shelter round the vent to the black sand cove', surface: 'soil', pts: [[-2916, 1682], [-2925, 1647], [-2926, 1627], [-2923, 1617], [-2926, 1603], [-2941, 1571], [-2945, 1554], [-2938, 1531], [-2933, 1524], [-2925, 1521], [-2906, 1490]] },
    { id: 'bridge-way', name: 'up to the Shingle run footbridge', surface: 'soil', pts: [[-2932, 1592], [-2928, 1589], [-2916, 1593], [-2898, 1590], [-2904, 1576], [-2903, 1571], [-2889.5, 1571]] },
    { id: 'north-west', name: 'the black sand cove round to the old north house', surface: 'soil', pts: [[-2906, 1490], [-2900, 1479], [-2906, 1442], [-2903, 1434], [-2901, 1435], [-2905, 1429], [-2905, 1406], [-2900, 1383], [-2886, 1358], [-2845, 1312], [-2783, 1281], [-2774, 1272], [-2778, 1268], [-2774, 1261], [-2748, 1249], [-2728, 1246], [-2723, 1249], [-2722, 1255], [-2718, 1255], [-2720, 1258], [-2695, 1260], [-2686, 1267], [-2676, 1264]] },
    { id: 'north-shore', name: 'the old north house to Ember beach', surface: 'soil', pts: [[-2676, 1264], [-2650, 1261], [-2611, 1261], [-2604, 1262], [-2598, 1268], [-2581, 1262], [-2567, 1262], [-2559, 1259], [-2555, 1270], [-2541, 1290], [-2538, 1299], [-2536, 1314], [-2538, 1321], [-2536, 1326], [-2522, 1334], [-2509, 1357], [-2511, 1366], [-2509, 1372], [-2517, 1398], [-2520, 1430]] },
    { id: 'scar-way', name: 'the canes up the scar to the high garden', surface: 'soil', pts: [[-2848, 1717], [-2845, 1711], [-2836, 1708], [-2833, 1700], [-2819, 1699], [-2825, 1680], [-2819, 1671], [-2800, 1665], [-2790, 1648], [-2769, 1634], [-2764, 1626], [-2764, 1611]] },
    { id: 'headwall', name: 'the high garden to the foot of the headwall', surface: 'soil', pts: [[-2764, 1611], [-2735, 1591], [-2720, 1586], [-2712, 1588]] },
  ],
  yards: [{ x: -2794, z: 1742, r: 11 }, { x: -2507, z: 1470, r: 6 }, { x: -2770, z: 1605, r: 4 }, { x: -2912.5, z: 1690.5, r: 8.5 }],   // the last: the boatyard by the shelter (shoreyards-look.js)
  joins: [[-2712, 1588, 4], [-2795, 1789, 4]],
};
