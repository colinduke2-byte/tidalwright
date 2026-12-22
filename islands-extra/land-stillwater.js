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
    { id: 'cairn', name: 'the way to the cairn', surface: 'grit', pts: [[-4352, -1861.5], [-4349.9, -1861.7], [-4347.6, -1858], [-4347.1, -1855], [-4342.4, -1854.3], [-4341.1, -1850.8], [-4338.3, -1848.4], [-4336.5, -1848.7], [-4333.5, -1850.5], [-4332.7, -1851.4], [-4331, -1853.1], [-4328, -1854.2], [-4325.1, -1855.9], [-4323.2, -1859.7], [-4322.2, -1861.6], [-4318.2, -1863.8], [-4317.5, -1864.9], [-4317.7, -1867.2], [-4318.2, -1869.3], [-4318.7, -1872.6], [-4315.4, -1876.9], [-4315.4, -1877.2], [-4321.7, -1881.3], [-4323.3, -1880.9], [-4324.7, -1881.7], [-4327.9, -1886.9], [-4331, -1887.1]] },
    { id: 'ledge', name: 'the ledge way', surface: 'grit', pts: [[-4324.8, -1881.5], [-4320.6, -1883.6], [-4319.9, -1883.3], [-4316.7, -1885.5], [-4317.4, -1888.2], [-4320, -1889.4], [-4321.3, -1892.4], [-4321.7, -1893.5], [-4323.5, -1897.8], [-4326.9, -1899.4], [-4328.2, -1900.6], [-4329.9, -1903.8], [-4333.8, -1906.2], [-4336.9, -1910.2], [-4338.7, -1911.8], [-4340.4, -1912.4], [-4342.4, -1912.4], [-4343.2, -1913.7], [-4342.6, -1915], [-4341.3, -1916.8], [-4340.2, -1921.1], [-4341.4, -1923.9], [-4339, -1927.1], [-4338.8, -1927.3], [-4339.1, -1933.9], [-4339.1, -1934.8], [-4337.5, -1937.8]] },
  ],
  joins: [[-4352, -1861.5, 9], [-4331, -1887.5, 7], [-4337.5, -1938, 9]],   // the Kelp steps landing, the cairn, the deck on Lee Shelf
};
