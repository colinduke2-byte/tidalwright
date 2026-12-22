// Tidewright: the worked land of island 'kelprock' (plan data for farmland.js; the format is at the top of that file). World metres.
// Nobody ever farmed Stillwater Rock. Two trodden ways only, found on the real ledges at an easy grade and round the boulders (routed on
// the built ground, so they wind: a straight line up the weather side is a stair of 2.6 m steps). The first goes from the Kelp steps landing
// round the south shoulder to the cairn; the second leaves it below the top, crosses the head of the cleft and comes down to a stance over
// the seal ledges, then goes on to the deck at Lee Shelf. They keep 16 m off the booby nest and stay well above the ledges where the seals
// lie. On the shoulder there is a low windbreak, two walls against the west, for whoever waits for weather. The summit stays bare.
export const LAND = {
  stone: ['#a99d95', '#968b84', '#b8ada5', '#8a807a'], worn: '#8f8678',
  fields: [{ id: 'windbreak', pts: [[-4315.4, -1875], [-4315.4, -1869.4], [-4310.4, -1869], [-4310.4, -1875]], edge: ['wall', 'wall', null, null], ground: 'fallow', cover: 0.18, tumble: 0.35 }],
  buildings: [], props: [], yards: [],
  paths: [
    { id: 'cairn', name: 'the way to the cairn', surface: 'grit', pts: [[-4352, -1861.5], [-4350.1, -1858.3], [-4346.3, -1857.6], [-4345.2, -1856.8], [-4344.2, -1852.8], [-4343.8, -1851.5], [-4342.1, -1848.8], [-4340.7, -1845.7], [-4339.2, -1845.1], [-4332.6, -1845], [-4329.5, -1846.3], [-4324.3, -1847.2], [-4323.8, -1849.7], [-4324.4, -1850.3], [-4325.5, -1852.3], [-4323.1, -1857.2], [-4321.8, -1862.2], [-4317.8, -1862.5], [-4316.6, -1863.4], [-4316.4, -1864.1], [-4316.2, -1865.7], [-4318.2, -1871.3], [-4316.6, -1876.7], [-4316, -1877.5], [-4316.7, -1878.5], [-4319.2, -1880.1], [-4324, -1881.3], [-4327.6, -1886.2], [-4328.5, -1886.8], [-4331, -1887.1]] },
    { id: 'ledge', name: 'the ledge way', surface: 'grit', pts: [[-4324.8, -1881.5], [-4324.2, -1883.4], [-4322.1, -1885.5], [-4320.4, -1889.1], [-4321.4, -1892.9], [-4321.6, -1894.5], [-4324.5, -1896.7], [-4326.5, -1897], [-4329.5, -1901.4], [-4333.8, -1905.3], [-4334.7, -1907.3], [-4336.9, -1908.3], [-4338.5, -1908.4], [-4339.7, -1908.7], [-4341.8, -1912.1], [-4346.2, -1914.4], [-4346.3, -1915.2], [-4346.1, -1915.5], [-4342.5, -1921.6], [-4342.2, -1927.3], [-4341.1, -1930], [-4338.7, -1931.7], [-4337.6, -1932.7], [-4337.2, -1934.9], [-4337.5, -1937.6]] },
  ],
  joins: [[-4352, -1861.5, 9], [-4331, -1887.5, 7], [-4337.5, -1938, 9]],   // the Kelp steps landing, the cairn, the deck on Lee Shelf
};
