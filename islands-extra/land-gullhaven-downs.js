// Tidewright: Gullhaven's downs: the upland farm, the sheepfolds and the paths round the cliffs (merged into LAND by land-gullhaven.js).
// The farm lies on the broad shoulder west of the down's top: the summit takes the trade wind (it blows from the east-south-east) and the
// ground there is level and deep. Its garth is ringed by one wall, with the meadow, the oats, the plough and the orchard round the yard; every shared
// line is drawn by one field only (null on the other). Long walls run from the garth over the skyline to the sheepwalks. North and west the
// land was given up: a roofless croft in the last dry valley. The cliff path goes round the seaward side of it all, from the lookout to the
// Keyhole and home, at least 7 m back from the lip.
const A = [-1650, -3363], B = [-1704, -3354], C = [-1758, -3350], D = [-1794, -3370], E = [-1778, -3411], F = [-1727, -3433], N = [-1698, -3428], G = [-1667, -3427], H = [-1639, -3398],
  T = [-1652, -3385], S = [-1665, -3406], M = [-1701, -3405], R = [-1723, -3401], V = [-1750, -3407], W = [-1756, -3385], Q = [-1717, -3371];   // the garth's corners
const J = [-1606, -3450], K = [-1555, -3486], L = [-1524, -3526];                                                                               // the skyline wall
const FARM = [
  { id: 'garth-paddock', pts: [A, B, Q, [-1696, -3368], [-1667, -3374]], edge: ['wall', null, null, null, 'wall'], crop: null, ground: 'pasture', cover: 0.6, tumble: 0.03 },   // open to the yard: the home green
  { id: 'garth-meadow', pts: [B, C, D, W, Q], edge: ['wall', 'wall', null, 'wall', 'wall'], gates: [{ e: 3, t: 0.8, w: 3 }], crop: null, ground: 'hay', rows: 0.35, strips: 5, tumble: 0.03 },
  { id: 'garth-oats', pts: [W, D, E, V], edge: ['wall', 'wall', 'wall', 'wall'], gates: [{ e: 3, t: 0.75, w: 3 }, { e: 0, t: 0.3, w: 3 }], crop: 'hay', tumble: 0.05 },
  { id: 'garth-orchard', pts: [Q, W, V, R], edge: [null, null, 'wall', 'wall'], gates: [{ e: 3, t: 0.45, w: 2.6 }], crop: 'orchard', tumble: 0.03 },
  { id: 'garth-plough', pts: [R, V, E, F, N, M], edge: [null, null, 'wall', 'wall', 'wall', 'wall'], gates: [{ e: 5, t: 0.5, w: 3 }], crop: null, ground: 'soil', rows: 0.42, strips: 2.4, tumble: 0.04 },
  { id: 'garth-garden', pts: [S, M, N, G], edge: ['wall', null, 'wall', 'wall'], gates: [{ e: 0, t: 0.2, w: 2.4 }], crop: 'greens', row: 2.6, step: 2, rows: 1.5, margin: 2.4, tumble: 0.02 },
  { id: 'garth-calves', pts: [S, G, H, T], edge: [null, 'wall', 'wall', 'wall'], gates: [{ e: 3, t: 0.6, w: 3 }], crop: null, ground: 'pasture', tumble: 0.05 },
];
const WALKS = [
  // the top walk: from the garden's corner over the summit, its lower wall half gone; the ground west of it was never taken in
  { id: 'walk-top', pts: [G, J, K, L, [-1592, -3536], [-1668, -3518], [-1690, -3468]], edge: ['wall', 'wall', 'wall', 'wall', 'wall', 'wall', 'wall'], gates: [{ e: 1, t: 0.5, w: 4 }], crop: null, ground: 'pasture', cover: 0.5, tumble: 0.38 },
  // the east walk: along the skyline over the town, then down to the fold; its north side lies open to the down
  { id: 'walk-east', pts: [K, [-1536, -3424], [-1470, -3402], [-1448, -3452], [-1454, -3512], [-1500, -3518]], edge: ['wall', 'wall', 'wall', null, null, null], crop: null, ground: 'pasture', cover: 0.36, tumble: 0.2 },
  { id: 'walk-fold', pts: [[-1470, -3402], [-1404, -3424], [-1374, -3472], [-1412, -3500], [-1454, -3512], [-1448, -3452]], edge: ['wall', 'wall', 'wall', null, null, null], gates: [{ e: 2, t: 0.45, w: 3.4 }], crop: null, ground: 'fallow', cover: 0.36, tumble: 0.26 },
  { id: 'fold', pts: [[-1371, -3473], [-1366, -3463], [-1354, -3460], [-1343, -3466], [-1341, -3478], [-1350, -3487], [-1363, -3485]], edge: 'wall', gates: [{ e: 6, t: 0.45, w: 2.6 }, { e: 2, t: 0.5, w: 2.4, kind: 'gap' }], crop: null, ground: 'fallow', tumble: 0.08 },
  // the west walk: the old outfield toward the western cliffs, its walls half fallen and none left toward the sea
  { id: 'walk-west', pts: [[-1800, -3374], [-1850, -3380], [-1912, -3356], [-1928, -3304], [-1884, -3262], [-1826, -3286], [-1802, -3334]], edge: ['wall', 'wall', 'wall', null, null, 'wall', 'wall'], gates: [{ e: 0, t: 0.3, w: 3.4 }, { e: 2, t: 0.5, w: 11, kind: 'gap' }], crop: null, ground: 'pasture', cover: 0.36, tumble: 0.5 },
  // the croft's lost garden and its two rigs, given up long ago
  { id: 'croft-garden', pts: [[-1880, -3575], [-1859, -3572], [-1857, -3553], [-1879, -3550]], edge: 'wall', gates: [{ e: 3, t: 0.5, w: 2.4, kind: 'gap' }], crop: null, ground: 'green', tumble: 0.45 },
  { id: 'croft-rigs', pts: [[-1880, -3547], [-1856, -3550], [-1850, -3526], [-1892, -3514], [-1906, -3534]], edge: [null, 'wall', 'wall', null, 'wall'], crop: null, ground: 'fallow', rows: 0.2, strips: 3.4, tumble: 0.6 },
];
// What stands in the walks and beside the ways: field stones too big to shift, a few wind-bent trees, scrub creeping back in.
const put = (key, r, list) => list.map(([x, z, s = 1, sy = 1]) => ({ key, x, z, s, sy, ry: key === 'windtree' || key === 'buttonwood' ? -0.37 + 0.2 * Math.sin(x) : (x * 0.7 + z) % 6.28, ...(key === 'slab' ? { c: '#d6cfbe' } : {}), ...(r ? { r: r * s } : {}) }));
const LOOSE = [
  ...put('windtree', 0.45, [[-1580, -3496, 1.1], [-1574, -3501, 0.9], [-1585, -3504, 1], [-1508, -3441, 1.1], [-1501, -3446, 0.9], [-1868, -3318, 1.1], [-1874, -3324, 0.95], [-1429, -3421, 1]]),
  ...put('gumbo', 0.4, [[-1671.5, -3403, 0.95], [-1720.5, -3377.5, 0.85], [-1646, -3391, 0.9]]),   // the farm's own shade trees
  ...put('limeA', 0.95, [[-1613, -3472, 1.4, 0.7], [-1641, -3501, 0.9], [-1553, -3509, 1.1, 0.8], [-1480, -3474, 1.5, 0.7], [-1521, -3493, 0.9], [-1399, -3462, 1, 0.8], [-1838, -3353, 1.6, 0.7], [-1892, -3299, 1.1], [-1869, -3532, 0.9]]),
  ...put('dryscrub', 0, [[-1441, -3495], [-1436, -3489, 0.8], [-1905, -3331, 1.1], [-1900, -3337, 0.8], [-1233.5, -3557, 0.9], [-2018, -3269.5, 0.9], [-1590, -3524], [-1878, -3556, 0.9], [-1861, -3541], [-1887, -3528, 0.9]]),
  ...put('tussock', 0, [[-1630, -3478, 1.3], [-1627, -3481], [-1633, -3483, 1.2], [-1660, -3447, 1.2], [-1768.5, -3703.5, 1.2], [-1562, -3520, 1.3], [-1566, -3517], [-1604, -3507, 1.2], [-1755.5, -3707, 1.1], [-1490, -3448, 1.3], [-1487, -3452], [-1470, -3440, 1.2], [-1420, -3470, 1.3], [-1424, -3467], [-1390, -3448, 1.2], [-1852, -3302, 1.3], [-1849, -3306], [-1830, -3330, 1.2], [-1880, -3345, 1.3], [-1876, -3348], [-1907, -3310, 1.2], [-1870, -3536, 1.3], [-1874, -3539]]),
  ...put('crop-fruit', 0.25, [[-1866, -3565, 1.15, 0.85], [-1873, -3557, 0.8]]),   // the croft's two trees, gone wild
  ...put('flowers', 0, [[-1224.5, -3560, 1.2], [-2025.5, -3263.5, 1.1], [-1758.5, -3705], [-1689, -3401.6], [-1678, -3394.4]]),
  // a leaning marker stone and a flat one to sit on, wherever the path comes to something worth the walk. Three stand at the ends of the short
  // look-* paths, at the only places on the cliffs from which the whole of each sea arch, and the mouth of the Tide-gate cave, can be seen
  ...put('limeA', 0.6, [[-1231, -3560.5, 0.62, 2.1], [-1536, -3687, 0.62, 2.2], [-1766.5, -3706, 0.6, 2.1], [-2021, -3266.5, 0.65, 2.3], [-1990, -3129, 0.62, 2.1], [-1386, -3646, 0.6, 2.0]]),
  ...put('slab', 0.7, [[-1227, -3563, 0.8, 0.8], [-1533, -3688, 0.8, 0.8], [-1761, -3707.5, 0.8, 0.8], [-2022.5, -3259.5, 0.85, 0.8], [-1991, -3132, 0.8, 0.8], [-1389, -3648, 0.8, 0.8]]),
];
const lee = 4.34;   // facing away from the wind
export const DOWNS = {
  fields: [...FARM, ...WALKS],
  buildings: [
    { kind: 'byre', x: -1683, z: -3398, ry: 0, size: [9.4, 5.2], roof: '#8a6248', door: '#4f7f8a' },   // the farmhouse, its back to the garden
    { kind: 'byre', x: -1711, z: -3386, ry: 1.75, roof: '#7a6654' }, { kind: 'shed', x: -1666, z: -3391, ry: -1.7 },
    { kind: 'shelter', x: -1412, z: -3440, ry: lee }, { kind: 'ruin', x: -1887, z: -3562, ry: -1.4 }, { kind: 'kiln', x: -1306, z: -3576, ry: 0.4 },
  ],
  props: [
    { key: 'trough', x: -1699, z: -3377, ry: 0.4, r: 0.8 }, { key: 'woodpile', x: -1675.5, z: -3399.2, ry: 0, r: 0.9 }, { key: 'barrow', x: -1694, z: -3401.5, ry: 2.2 }, { key: 'trough', x: -1418, z: -3431, ry: 1.2, r: 0.8 }, ...LOOSE,
  ],
  paths: [
    { id: 'farm-track', name: 'Up to the farm', pts: [[-1590, -3335], [-1606, -3346], [-1626, -3358], [-1646, -3372], [-1664, -3382], [-1684, -3385], [-1700, -3385]], surface: 'grit' },
    { id: 'down-top', name: 'Over the top of the down', pts: [[-1634, -3364], [-1630, -3384], [-1631, -3406], [-1642, -3436], [-1662, -3466], [-1664, -3492], [-1652, -3520], [-1640, -3548], [-1622, -3580], [-1612, -3610], [-1610, -3634]], surface: 'grit' },
    { id: 'cliff-gannet', name: 'Lookout to Gannet Arch', pts: [[-1238, -3264], [-1241, -3280], [-1236, -3291], [-1230, -3301], [-1223, -3310], [-1222, -3326], [-1225, -3344], [-1229, -3366], [-1232, -3388], [-1240, -3410], [-1250, -3436], [-1255, -3462], [-1256, -3484], [-1267, -3490], [-1278, -3498], [-1286, -3512], [-1282, -3530], [-1273, -3548], [-1272, -3562], [-1284, -3578], [-1300, -3585]], surface: 'grit' },
    { id: 'cliff-north', name: 'The north cliffs', pts: [[-1300, -3585], [-1322, -3587], [-1336, -3576], [-1346, -3570], [-1354, -3580], [-1360, -3592], [-1370, -3608], [-1380, -3630], [-1394, -3643], [-1412, -3636], [-1436, -3627], [-1458, -3638], [-1484, -3666], [-1508, -3680], [-1534, -3683], [-1550, -3673], [-1560, -3683], [-1572, -3691], [-1583, -3688], [-1590, -3676], [-1597, -3660], [-1602, -3646], [-1610, -3634]], surface: 'grit' },
    { id: 'cliff-cave', name: 'The Tide-gate headland', pts: [[-1610, -3634], [-1614, -3664], [-1628, -3692], [-1654, -3707], [-1680, -3699], [-1704, -3702], [-1730, -3698], [-1760, -3687], [-1794, -3676], [-1818, -3667], [-1816, -3646], [-1813, -3628], [-1826, -3611], [-1842, -3599], [-1860, -3597], [-1880, -3588], [-1894, -3577], [-1901, -3564]], surface: 'grit' },
    { id: 'cliff-west', name: 'The west cliffs', pts: [[-1901, -3564], [-1918, -3552], [-1926, -3530], [-1926, -3504], [-1914, -3480], [-1898, -3464], [-1885, -3455], [-1890, -3444], [-1906, -3433], [-1920, -3414], [-1932, -3392], [-1952, -3370], [-1982, -3358], [-2005, -3348], [-2006, -3322], [-2002, -3290], [-1998, -3264], [-1984, -3240], [-1968, -3214], [-1970, -3190], [-1982, -3166], [-1990, -3144], [-1984, -3126]], surface: 'grit' },
    { id: 'cliff-home', name: 'The Keyhole to the farm', pts: [[-1984, -3126], [-1962, -3128], [-1936, -3146], [-1908, -3164], [-1880, -3184], [-1852, -3212], [-1826, -3244], [-1808, -3278], [-1794, -3316], [-1780, -3342], [-1758, -3344], [-1704, -3348], [-1662, -3354], [-1628, -3359]], surface: 'grit' },
    { id: 'look-gannet', name: 'To where the whole of Gannet Arch is seen', pts: [[-1273, -3548], [-1258, -3547], [-1243, -3554], [-1230, -3564]], surface: 'grit' },
    { id: 'look-keyhole', name: 'To where the whole of the Keyhole is seen', pts: [[-1998, -3264], [-2010, -3265], [-2020, -3262.5]], surface: 'grit' },
    { id: 'look-cave', name: 'To where the Tide-gate mouth is seen', pts: [[-1760, -3687], [-1765, -3696], [-1763, -3706]], surface: 'grit' },
    { id: 'brow-link', name: 'From the brow above the town to the west cliffs', pts: [[-1847, -3218], [-1826, -3208], [-1798, -3202], [-1764, -3194], [-1734, -3186], [-1706, -3183]], surface: 'grit' },
  ],
  yards: [{ x: -1688, z: -3386, r: 15 }, { x: -1356, z: -3473, r: 9 }, { x: -1230, z: -3564, r: 3.2 }, { x: -2020, z: -3262.5, r: 3.2 }, { x: -1763, z: -3706, r: 3.2 }],
  joins: [[-1590, -3335, 6], [-1706, -3183, 6]],   // where the near hill's lane and its brow track are met
};
