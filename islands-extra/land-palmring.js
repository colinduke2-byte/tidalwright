// Tidewright: the worked land of island 'atoll', Palm Ring (plan data for farmland.js; the format is at the top of that file). World metres.
// A coconut grove worked by a few hands, and no farm: there is no soil here and only the rain to drink. The nuts of the whole ring come in
// to one yard behind the dock, in the lee of the palms: split on the ground, dried on the racks, bagged under the thatch. Beside it is the
// one thing that has to be made, a garden pit of taro-like greens dug down toward the fresh water, its wall of coral rag keeping the salt
// wind off, with bananas on its spoil. Low walls of the same rag, half fallen, stand where each grove meets the reef-side scrub. The ways
// run the length of every motu you can wade to; the small lee motus and the frigatebirds' end of the big one stay wild.
/** A wall with nothing behind it: a strip 1.2 m deep along the line (in order, its back to the left of the way it runs). */
const wall = (id, line, tumble = 0.4) => {
  const back = line.map(([x, z], i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [x + (b[1] - a[1]) / L * 1.2, z - (b[0] - a[0]) / L * 1.2]; });
  return { id, pts: [...line, ...back.reverse()], edge: [...line.slice(1).map(() => 'wall'), ...line.map(() => null), null].slice(0, line.length * 2), crop: null, ground: 'sand', cover: 0, tumble };
};
const nuts = (x, z, n, r) => Array.from({ length: n }, (_, i) => ({ key: 'coconut', x: x + Math.sin(i * 2.4) * r * Math.sqrt((i + 0.5) / n), z: z + Math.cos(i * 2.4) * r * Math.sqrt((i + 0.5) / n), ry: i * 1.7, s: 1 + 0.25 * ((i * 0.618) % 1), c: i % 3 ? '#c9a878' : '#ffffff' }));
export const LAND = {
  stone: ['#efe6d2', '#e2d6bd', '#f3ecdc', '#d9ccb2'], worn: '#cdb88c',
  fields: [
    { id: 'pit', pts: [[1778, -1079], [1789, -1080.5], [1793, -1072], [1786, -1066.5], [1777.5, -1071]], edge: 'wall', gates: [{ e: 1, t: 0.5, w: 2.4, kind: 'gap' }], crop: 'greens', ground: 'darksoil', rows: 0.25, row: 1.45, margin: 1.1, tumble: 0.05 },
    { id: 'bananas', pts: [[1793, -1072], [1801, -1069.5], [1800.5, -1061], [1791.5, -1060.5], [1786, -1066.5]], edge: [null, null, 'wall', 'wall', null], crop: 'bananas', rows: 0.4, row: 2.7, step: 2.6, margin: 1.2, thin: 0.1, tumble: 0.3 },
    wall('dock-grove', [[1864, -1045.5], [1848, -1047], [1834, -1044.5], [1822, -1047], [1813, -1051.5]]),
    wall('stone-grove', [[2024, -1057], [2014, -1046], [1997, -1037], [1979, -1036.5]]),
    wall('trade-grove', [[2164, -1208], [2157, -1190], [2147, -1168], [2133, -1149]], 0.3),
    wall('hut-grove', [[2008, -1556], [2034, -1544.5], [2050, -1534], [2063, -1523]], 0.65),
  ],
  buildings: [
    { kind: 'thatch', x: 1804, z: -1079, ry: Math.PI / 2, size: [5.2, 3.8] },            // the copra hut, open to the yard
    { kind: 'dryrack', x: 1811.5, z: -1071.6, ry: 0.35 }, { kind: 'dryrack', x: 1817.5, z: -1074.6, ry: 0.5 },
    { kind: 'thatch', x: 2121.4, z: -1171, ry: -1.1, size: [3.4, 2.8] },                    // a husking shelter on the lagoon side of the big motu
  ],
  props: [
    { key: 'creels', x: 1814.4, z: -1086.4, ry: 0.5, r: 0.6 }, { key: 'creels', x: 1816.6, z: -1086.9, ry: 1.9, s: 0.9, r: 0.55 },
    { key: 'woodpile', x: 1800.6, z: -1079.6, ry: Math.PI / 2, r: 0.8, c: '#d8b48a' },   // husks and dead stems for the drying fire
    { key: 'barrow', x: 1796, z: -1078.6, ry: 2.2, r: 0.6 }, { key: 'trough', x: 1804.4, z: -1083.2, ry: Math.PI / 2, r: 0.8, c: '#efe6d2' },   // rain off the thatch
    { key: 'creels', x: 2119.8, z: -1174.6, ry: 0.8, r: 0.6 },
    ...nuts(1810.4, -1080.4, 15, 1.5), ...nuts(1813.2, -1078.6, 7, 0.9), ...nuts(2122.4, -1167.4, 11, 1.3),
  ],
  paths: [
    { id: 'copra', name: 'the copra yard', surface: 'coral', pts: [[1825, -1085.4], [1816, -1079.8], [1808.5, -1075], [1800, -1074.7], [1792.5, -1076]] },
    { id: 'bowl', name: 'the pass end', surface: 'coral', pts: [[1816.5, -1080.2], [1810, -1084.6], [1799, -1086.6], [1785, -1087.2], [1773, -1090], [1763, -1091.6]] },
    { id: 'reefside', name: 'over to the reef side', surface: 'coral', pts: [[1842, -1076.2], [1839, -1065], [1846, -1055], [1851, -1044], [1853, -1039.6]] },
    { id: 'grove', name: 'round the dock grove', surface: 'coral', pts: [[1844.5, -1057], [1831, -1051.5], [1819, -1053.5], [1809, -1061], [1807.6, -1068], [1808.5, -1075]] },
    { id: 'wade', name: 'the first wade', surface: 'coral', pts: [[1908.4, -1057.8], [1911.6, -1053.4]] },
    { id: 'stone', name: 'the stone motu', surface: 'coral', pts: [[1948.5, -1042.5], [1960, -1038.6], [1978, -1044.5], [1996, -1050], [2013, -1060.5], [2030, -1070.5], [2041, -1081.5]] },
    { id: 'motu-pass', name: 'the big motu', surface: 'coral', pts: [[2094, -1106.5], [2099, -1118], [2098, -1130]] },   // (to the edge of Shell passage: the way used to run on through the cave's rock)
    { id: 'windward', name: 'the big motu', surface: 'coral', pts: [[2119, -1152], [2123.5, -1163], [2137, -1183], [2147, -1203], [2158, -1219], [2166.4, -1226.4]] },
    { id: 'far', name: 'the far motu', surface: 'coral', pts: [[1983.5, -1560], [2001, -1546], [2028, -1533], [2055, -1514], [2078, -1493], [2091, -1478]] },
    { id: 'hutyard', name: 'along to the boatyard', surface: 'coral', pts: [[1981.5, -1567.6], [1988, -1567.6], [1994.5, -1566]] },
  ],
  yards: [{ x: 1809.5, z: -1077.5, r: 9 }, { x: 2123.6, z: -1168.6, r: 5.5 }, { x: 2001, z: -1563.6, r: 8.5 }],   // the last: the boatyard by the hut (shoreyards-look.js)
  joins: [[1757.2, -1090.3, 8], [1853, -1039, 5], [1912, -1053, 5], [1948, -1043, 6], [2042, -1082, 6], [2093, -1106, 6], [2098, -1130, 4], [2119, -1152, 4], [2168, -1226.8, 6], [1981, -1563, 6], [2092, -1477, 6]],
};
