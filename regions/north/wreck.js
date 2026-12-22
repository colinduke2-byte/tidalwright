// Tidewright: the cold north's wreck (Phase 13; docs/PHASE13.md section 7, task 2.6). Data only; no home-bound import.
//
// WRECK is merged over the trawler's record in layout.js WRECKS ({ id: 'north-trawler', type: 'steamer', x, z, heading, roll, r,
// seed }, across the channel on the inner slope of the Sill at 25 to 35 m). id, type, x and z stay layout.js's: the tests and the
// wreck zone read them there. The fields below are the region wreck contract (the header of wrecks.js): her own loot, era, pages
// and pick points.
//
// She is the Kenwyn, a Gullhaven steam trawler on the northern grounds about seventy years ago. Her skipper, E. Fenwick, was the
// Helford's mate twenty years before (regions/coral/wreck.js); he found the cairns of Longfjord too (story.js). She struck the Sill
// in sea smoke, swinging to clear a berg aground in the channel. Her hull is zones.js's steamer, broken in two, as the Helford's is,
// so her points are in each half's own frame (bow toward +z, y up from the keel) at the places the Helford's proved clear: the bow
// half's hold (her fish room) floor at 1.3 m and its forepeak, the stern half's engine room floor at 2.0 m and its shaft tunnel at
// 1.95 m. tests/region/north-story.mjs streams her and takes every point. The layout's name, 'The steam trawler', stays on the
// sites and the zone: she is the Kenwyn once a page is read (as the Helford is).
// Loot ids carry the region prefix, so they cannot meet another region's in catch.js LOOT_PRICES or a save. catch.js prices them
// from the start (as it does the Helford's).
export const WRECK = {
  name: 'The Kenwyn',
  era: 'A Gullhaven steam trawler, about seventy years ago',
  loot: {
    'north-floats': { name: 'Crate of glass net floats', weight: 6, length: 0.5, price: 150 },
    'north-handcompass': { name: 'Fenwick\'s hand compass', weight: 0.4, length: 0.1, price: 90 },
  },
  pages: [
    { id: 'tally', title: 'A fish room tally',
      text: 'Steam trawler Kenwyn of Gullhaven, on the northern grounds. Cod, ninety boxes in ice. Herring, forty baskets. Coal for six days more. Ice taken on at Ravenhithe, two tons. Crew of nine and the cook\'s cat. Wind north-east, falling down the fjord at night. Glass steady.' },
    { id: 'skipper', title: 'The skipper\'s pocket book',
      text: 'Twenty years ago, as mate of the Helford, I took bearings off the stones at Ringwater. The grey men on these headlands are the same work. Each sights the next, and the last points south, a little east. Both carry the same knot. I have ruled the two lines on the chart. I will not say where they cross until I have sounded there. E. Fenwick.' },
    { id: 'log', title: 'The last page of the log',
      text: 'Sea smoke on the Sill at the bottom of the ebb, and a berg aground in the channel where there was none at noon. Put the helm over to clear it and struck the Sill on the starboard side. The fish room is filling. All hands are in the boat for Ravenhithe, and the town is showing lights. The cat went first. E. Fenwick, skipper.' },
  ],
  pick: [
    // the bow half: the fish room (the hold) and the forepeak
    { id: 'floats', kind: 'loot', loot: 'north-floats', part: 'bow', x: 1.0, y: 1.35, z: 5.0, ry: 0.2, look: 'crate' },
    { id: 'tally', kind: 'page', page: 'tally', part: 'bow', x: 0.6, y: 1.63, z: 11.4, ry: 0.2 },
    { id: 'cashbox', kind: 'chest', loot: 'north-handcompass', amount: 200, part: 'bow', x: -1.0, y: 1.35, z: 16.4, ry: 0.4, label: 'open the skipper\'s cash box' },
    { id: 'skipper', kind: 'page', page: 'skipper', part: 'bow', x: 0.2, y: 1.35, z: 18.4, ry: 1.0 },
    // the stern half: the engine room (the telegraph, the log on the control stand) and the shaft tunnel
    { id: 'telegraph', kind: 'loot', loot: 'telegraph', part: 'stern', x: -1.6, y: 2.05, z: -3.9, ry: 0.3 },
    { id: 'log', kind: 'page', page: 'log', part: 'stern', x: -2.0, y: 3.12, z: -2.6, ry: 0.8 },
    { id: 'tin', kind: 'money', amount: 40, part: 'stern', x: -0.3, y: 1.95, z: -16.5, label: 'open the cook\'s tea tin' },
  ],
};
