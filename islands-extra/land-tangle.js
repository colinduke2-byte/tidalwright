// Tidewright: the worked land of island 'mangrove' (plan data for farmland.js; the format is at the top of that file). World metres.
// Nobody farms the Tangle Isles: the mud is a metre and a half above the sea at its highest. Crabbers and honey-gatherers keep a few small
// clearings on the driest islets, each a thatched hut with its pots, skeps, fish rack and a bed or two of mud hoed up out of the wet, and a
// trodden way down to where they tie up. Every one is 80 m or more from the Still Pool, and none stands in sight of it.
// islands/mangrove.js keeps the mangrove stands off these places too (openMud), not only the small plants.
export const LAND = {
  stone: ['#8d8674', '#7c7564', '#9a917c'], worn: '#8d7a56',
  fields: [
    { id: 'honey-bed', pts: [[2085, 2447], [2092, 2447], [2093, 2453], [2086, 2453.5]], edge: null, crop: 'greens', ground: 'darksoil', rows: 1.5, margin: 0.9 },
    { id: 'landing-bed', pts: [[2313, 2467], [2321, 2465], [2323, 2470], [2315, 2472]], edge: null, crop: 'greens', ground: 'darksoil', rows: 1.35, margin: 0.9 },
    { id: 'creek-bananas', pts: [[2214, 2562], [2230, 2561], [2231, 2572], [2222, 2574], [2213, 2571]], edge: null, crop: 'bananas', ground: 'green', margin: 1.4 },
    { id: 'creek-bed', pts: [[2218, 2588], [2227, 2589], [2228, 2594], [2220, 2594]], edge: null, crop: 'yams', ground: 'darksoil', rows: 1.6, margin: 0.9 },
    { id: 'reach-bed', pts: [[2340, 2584], [2350, 2582], [2351, 2589], [2342, 2591]], edge: null, crop: 'greens', ground: 'darksoil', rows: 1.4, margin: 0.9 },
    { id: 'reach-yams', pts: [[2329, 2585], [2337, 2584], [2339, 2591], [2331, 2593]], edge: null, crop: 'yams', ground: 'darksoil', rows: 0.2, margin: 0.9 },
    { id: 'reach-bananas', pts: [[2313.5, 2579], [2325, 2580], [2326.5, 2588.5], [2315, 2589]], edge: null, crop: 'bananas', ground: 'green', margin: 1.4 },
  ],
  buildings: [
    { kind: 'thatch', x: 2094.5, z: 2434, ry: -0.5 },                                            // the honey-gatherer's, off the Root walk
    { kind: 'thatch', x: 2320, z: 2453, ry: -0.6 }, { kind: 'dryrack', x: 2309, z: 2463, ry: 0.35 },   // the crabbers' camp below the Root landing
    { kind: 'thatch', x: 2221, z: 2580, ry: 1.3 }, { kind: 'dryrack', x: 2231, z: 2577.5, ry: 0.2 },    // on the creek of the south-west islet
    { kind: 'thatch', x: 2355, z: 2585, ry: -0.2 },                                              // the gardens south of Firefly Reach: all of it 9 m or more from the red-footed booby hide (nestclimb.js)
    { kind: 'thatch', x: 2142, z: 2639, ry: 0.4 }, { kind: 'dryrack', x: 2149, z: 2645, ry: 1.3 },   // the far south-west islet
  ],
  props: [
    ...[[2084.5, 2440, 0.9], [2086.2, 2442.4, 0.7], [2088.6, 2443.8, 0.5], [2084, 2436.8, 1.2]].map(([x, z, ry]) => ({ key: 'skep', x, z, ry, r: 0.45 })),
    { key: 'woodpile', x: 2099, z: 2437, ry: 0.5, r: 0.9 },
    { key: 'creels', x: 2315.5, z: 2461.5, ry: 0.4, r: 0.7 }, { key: 'creels', x: 2323.5, z: 2459, ry: 1.9, r: 0.7 }, { key: 'creels', x: 2302, z: 2454.5, ry: 0.9, r: 0.7 }, { key: 'woodpile', x: 2325.5, z: 2453, ry: 0.9, r: 0.9 },
    { key: 'creels', x: 2236, z: 2581, ry: 1.2, r: 0.7 }, { key: 'creels', x: 2235, z: 2587, ry: 0.2, r: 0.7 }, { key: 'woodpile', x: 2218.5, z: 2584, ry: 1.3, r: 0.9 },
    ...[[2374, 2594.5, 2.4], [2376.6, 2595, 2.6], [2379, 2594.8, 2.9]].map(([x, z, ry]) => ({ key: 'skep', x, z, ry, r: 0.45 })),
    { key: 'creels', x: 2320, z: 2591, ry: 0.3, r: 0.7 }, { key: 'woodpile', x: 2351.5, z: 2580.5, ry: 0.1, r: 0.9 },
    { key: 'creels', x: 2137, z: 2652, ry: 0.7, r: 0.7 }, { key: 'woodpile', x: 2137, z: 2638, ry: 0.4, r: 0.9 },
    ...[[2133, 2643, 1.2], [2132.4, 2646, 1.5]].map(([x, z, ry]) => ({ key: 'skep', x, z, ry, r: 0.45 })),
  ],
  paths: [
    { id: 'tangle-honey', name: 'the honey-gatherer\'s way', threads: true, surface: 'soil', pts: [[2082.4, 2430.1], [2084.4, 2432.2], [2086.6, 2434], [2089.5, 2437.5]] },   // (threads: it goes between the trees; clearing them would move the Root walk, which is routed round them)
    { id: 'tangle-landing', name: 'the way from the Root landing to the crabbers\' camp', surface: 'soil', pts: [[2291, 2382], [2288, 2392], [2290, 2402], [2294, 2410], [2297, 2416], [2300, 2422], [2303, 2428], [2307, 2436], [2311, 2446], [2313.5, 2455]] },
    { id: 'tangle-boatyard', name: 'across to the boatyard', surface: 'soil', pts: [[2288.8, 2394.6], [2286.3, 2393.6]] },
    { id: 'tangle-crossing', name: 'the crabbers\' way down to the channel', surface: 'soil', pts: [[2313, 2457], [2307, 2456], [2299.5, 2457.5]] },
    { id: 'tangle-creek', name: 'the way down to the creek', surface: 'soil', pts: [[2226, 2582], [2232, 2584], [2238, 2584]] },
    { id: 'tangle-reach', name: 'the way across the garden islet', surface: 'soil', pts: [[2318, 2593], [2327, 2597.5], [2338, 2597.5], [2348, 2595.5], [2357, 2592.5], [2368, 2593.8], [2380, 2592], [2390, 2587]] },
    { id: 'tangle-far', name: 'the way down to the far creek', surface: 'soil', pts: [[2143, 2643.5], [2141, 2649], [2140, 2655]] },
  ],
  yards: [{ x: 2091, z: 2438, r: 8 }, { x: 2314, z: 2457, r: 9 }, { x: 2226, z: 2582, r: 8 }, { x: 2355, z: 2590, r: 7 }, { x: 2142, z: 2643, r: 7 }, { x: 2281, z: 2396, r: 8.2 }],   // the last: the boatyard by the Root landing (shoreyards-look.js)
  joins: [[2288, 2371, 14], [2297, 2458, 6], [2240, 2584, 6], [2317, 2592, 6], [2392, 2586, 6], [2140, 2657, 6]],   // the Root landing, and the banks where the punts tie up
};
