// Tidewright: the worked land of island 'whalebone' (plan data for farmland.js; the format is at the top of that file). World metres.
// A station that nobody keeps any more. Whalers rendered blubber in the round tryworks by the old jetty and salt-rakers filled pans along
// the top of the beach; their crofts, garden and in-by fields lie behind, on the low shoulder between the dunes and the moor, out of the
// worst of the wind. The walls have half fallen and the fields have gone back to grass: tall, uncut, full of daisies and knapweed (sow: 'meadow'). The goat keeper
// still takes a few stooks of hay off the summer hut's plot. The well ran dry, so the water path went on round
// the west side to the head of Spring cut, and a goat keeper from the Lee berth still uses the last roof on the island, with a pen beside
// it. On the lee of the moor a summer hut stands by the pond. The paths join them all, with a way round by the east cove and Long Face and a spur out
// on each point of the north beach: the west one looks down on the Cleft and back to the jetty, the east one along the bones' beach.
const G = 'fallow', w = 'wall';
export const LAND = {
  stone: ['#8f8a80', '#7d786f', '#a19b8e', '#6f6a63'], worn: '#9a8a68',   // the island's own basalt, weathered and lichened
  fields: [
    // the in-by land: two crofts' fields either side of the way up the moor, one line of wall between neighbours
    { id: 'croft-garden', sow: 'meadow', thin: 0.28, pts: [[547, 5469], [590, 5473], [597, 5497], [571, 5499], [552, 5491]], edge: [w, w, w, w, w], gates: [{ e: 0, t: 0.62, w: 3, kind: 'gap' }], ground: G, tumble: 0.35, cover: 0.5 },
    { id: 'jetty-field', sow: 'meadow', pts: [[600, 5475], [639, 5473], [653, 5500], [607, 5505]], edge: [w, w, w, w], gates: [{ e: 0, t: 0.3, w: 4, kind: 'gap' }], ground: G, strips: 6, rows: 0.12, tumble: 0.45 },
    { id: 'steep-field', sow: 'meadow', thin: 0.28, pts: [[607, 5505], [653, 5500], [663, 5533], [640, 5541], [614, 5537]], edge: [null, w, w, w, w], gates: [{ e: 1, t: 0.7, w: 4, kind: 'gap' }], ground: G, strips: 7, rows: 0.3, tumble: 0.6, cover: 0.5 },
    { id: 'bone-field', sow: 'meadow', pts: [[656, 5467], [704, 5461], [712, 5493], [665, 5501]], edge: [w, w, w, w], gates: [{ e: 0, t: 0.5, w: 3, kind: 'gap' }, { e: 3, t: 0.35, w: 3.5, kind: 'gap' }], ground: G, strips: 5, rows: 0.15, tumble: 0.4 },
    { id: 'long-field', sow: 'meadow', thin: 0.12, pts: [[704, 5461], [764, 5465], [770, 5487], [757, 5503], [712, 5493]], edge: [w, w, w, w, null], gates: [{ e: 1, t: 0.5, w: 4, kind: 'gap' }], ground: G, tumble: 0.5, strips: 8, rows: 1.35, cover: 0.55 },
    { id: 'heather-field', pts: [[665, 5501], [712, 5493], [724, 5534], [699, 5545], [675, 5537]], edge: [null, w, w, w, w], gates: [{ e: 4, t: 0.4, w: 4, kind: 'gap' }], ground: G, tumble: 0.6, cover: 0.4 },
    // the salt pans on the dry sand above the tide wrack, silted up
    { id: 'salt-pan-w', pts: [[628, 5412], [645, 5413], [645, 5423], [630, 5423]], edge: [w, null, w, w], gates: [{ e: 0, t: 0.5, w: 3, kind: 'gap' }], ground: 'sand', tumble: 0.9 },
    { id: 'salt-pan-e', pts: [[645, 5413], [664, 5411], [665, 5421], [645, 5423]], edge: [w, w, w, w], gates: [{ e: 1, t: 0.5, w: 3, kind: 'gap' }], ground: 'sand', tumble: 0.9 },
    // the goat keeper's pen above the Lee berth, its walls kept up
    { id: 'goat-pen', pts: [[492, 5762], [511, 5759], [517, 5771], [508, 5782], [493, 5778]], edge: [w, 'rail', w, w, w], gates: [{ e: 4, t: 0.5, w: 3 }], ground: 'stubble', tumble: 0.08, cover: 0.6 },
    // the summer hut's hay plot in the hollow behind the south cove
    { id: 'summer-plot', sow: 'hay', thin: 0.3, pts: [[622, 5870], [648, 5871], [653, 5884], [643, 5896], [624, 5891]], edge: [w, w, w, w, w], gates: [{ e: 0, t: 0.8, w: 3, kind: 'gap' }], ground: G, tumble: 0.5 },
    // two low walls on the brow over the jetty: where the watch sat, with the bay and the dark line of the Cleft below
    { id: 'watch', pts: [[622, 5557], [622, 5548], [631, 5547], [632, 5556]], edge: [w, null, w, w], ground: G, tumble: 0.45, cover: 0.3 },
  ],
  buildings: [
    { kind: 'ruin', x: 598, z: 5456, ry: 3.0 }, { kind: 'ruin', x: 573, z: 5459, ry: 2.6 }, { kind: 'ruin', x: 653, z: 5432, ry: 3.35 }, { kind: 'ruin', x: 631, z: 5866.5, ry: 0.05 },
    { kind: 'kiln', x: 549, z: 5439, ry: 2.7 }, { kind: 'well', x: 586, z: 5449, ry: 0.4 },
    { kind: 'shelter', x: 486, z: 5772, ry: 1.2, roof: '#7d6f5a' }, { kind: 'dryrack', x: 479, z: 5789.5, ry: 0.9 },
  ],
  props: [
    { key: 'creels', x: 483.5, z: 5786.5, ry: 0.9, r: 0.7 }, { key: 'woodpile', x: 487, z: 5767, ry: 1.2, r: 0.9 }, { key: 'trough', x: 498, z: 5769, ry: 0.4, r: 0.8 }, { key: 'barrow', x: 482, z: 5767, ry: 2.4, r: 0.6 },
  ],
  paths: [
    { id: 'station', name: 'the station way', pts: [[592, 5419], [578, 5432], [566, 5444], [562, 5456], [572, 5468], [590, 5468], [610, 5464], [628, 5455]], surface: 'grit' },
    { id: 'bones', name: 'the beach way to the bones', pts: [[606, 5431], [628, 5428], [645, 5427], [668, 5428], [690, 5424], [704, 5421]], surface: 'sand' },
    { id: 'water', name: 'the water path', pts: [[562, 5456], [548, 5464], [538, 5476], [532, 5492], [524, 5510], [519, 5530], [517, 5550], [519, 5572], [520, 5584], [524, 5592.1], [526, 5600.8], [527.8, 5609.5], [530.4, 5618.1], [533.1, 5626.7], [536.7, 5634.9], [538.9, 5643.6], [538.7, 5652.6], [539.4, 5661.5], [538.4, 5670.4], [538, 5671.9], [539, 5688], [532, 5708], [522, 5726], [508, 5741], [494, 5749], [485, 5757], [479, 5766], [475, 5776], [465, 5783]], surface: 'soil' },
    { id: 'moor', name: 'the moor crossing', pts: [[690, 5654], [672, 5660], [650, 5663], [626, 5672], [604, 5682], [580, 5685], [558, 5684], [539, 5688]], surface: 'grit' },
    { id: 'watch', name: 'the way to the watch', pts: [[666, 5548], [652, 5551], [640, 5549], [627, 5544], [612, 5550], [596, 5554], [578, 5560], [560, 5568], [540, 5574], [519, 5572]], surface: 'grit' },
    { id: 'pond', name: 'the west way', pts: [[475, 5776], [483, 5781], [491, 5787], [500, 5795], [512, 5804], [526, 5818], [542, 5829], [562, 5838], [584, 5846], [604, 5853], [622, 5855], [642, 5855], [660, 5854], [678, 5856], [700, 5854], [728, 5850], [756, 5848], [786, 5848], [815, 5842]], surface: 'grit' },
    { id: 'boatyard', name: 'along to the boatyard', pts: [[445.5, 5783.5], [447.6, 5777], [445.6, 5771.5], [442.5, 5768.5]], surface: 'grit' },
    { id: 'south-cove', name: 'the way down to the south cove', pts: [[660, 5854], [663, 5872], [660, 5890], [654, 5908], [652, 5924], [651, 5938]], surface: 'soil' },
    { id: 'long-face', name: 'the way to Long Face', pts: [[887, 5884], [902, 5874], [916, 5860], [930, 5849], [944, 5838], [958, 5826], [970, 5818], [981, 5813]], surface: 'grit' },
    { id: 'east-cove', name: 'the east cove way', pts: [[745, 5711], [760, 5704], [778, 5696], [800, 5686], [820, 5672], [838, 5657], [851, 5641], [862, 5625], [875, 5610], [876, 5585], [870, 5560], [860, 5536], [846, 5514], [828, 5494], [808, 5478], [786, 5462], [764, 5446], [746, 5433], [729, 5421]], surface: 'grit' },
    { id: 'try-point', name: 'the way out on the west point', pts: [[518, 5540], [510.7, 5541.4], [503.5, 5539.5], [496.7, 5536.3], [489.8, 5533.4], [483.2, 5529.9], [478.6, 5524.1], [474.6, 5517.8], [469, 5512.7], [462.4, 5509.2], [455.3, 5507.1], [447.8, 5507], [440.3, 5506.9], [434, 5505]], surface: 'grit' },
    { id: 'wake-point', name: 'the way out on the east point', pts: [[846, 5514], [849.4, 5507.3], [854, 5501.4], [858.7, 5495.6], [863.9, 5490.2], [869.8, 5485.5], [875.2, 5480.3], [879.9, 5474.5], [883.3, 5467.8], [887.1, 5461.4], [892.9, 5456.8], [899.6, 5453.4], [906.3, 5449.9], [911.8, 5446.1]], surface: 'grit' },
  ],
  yards: [{ x: 586, z: 5458, r: 9 }, { x: 482, z: 5776, r: 7 }, { x: 556, z: 5447, r: 6 }, { x: 631, z: 5859, r: 5 }, { x: 438, z: 5767, r: 9 }],   // the last: the boatyard by the Lee berth (shoreyards-look.js)
  joins: [[445.5, 5783.5, 4], [704, 5421, 8], [729, 5421, 12], [465, 5783, 14], [651, 5938, 8], [981, 5813, 20], [434, 5505, 8], [911.8, 5446.1, 8]],   // the skeleton, the Lee berth, the south cove, Long Face, the two points
};
