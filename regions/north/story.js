// Tidewright: the cold north's story thread (Phase 13; docs/PHASE13.md section 7, task 2.6). Data and small pure helpers only; no
// home-bound import. Text follows docs/WRITING.md and was read and approved by Colin before it went in.
//
// The thread: five cairns on the headlands of Longfjord, set by the Tavari crews who came north each summer, while Tavaren still
// stood, to cut grey stone for the Long Gate and tow it home. They run from the Ice Wall down the fjord to the mouth; each long sight
// stone lines up on the next cairn, and the last one's points south over the open sea, a little west, at the Long Gate of Tavaren on
// the trench lip at home (the drowned capital of Phase 17), the same place the reef stones of Ringwater point at from the far coral
// chain (regions/coral/story.js). The locals call them "the grey men"; the thread's own text says cairns.
//
// Shape (the package's `story`; regions/north/cairns.js places and reads it):
//   { thread, name, label, toward: { name, x, z }, cairns: [{ id, title, what, s, side, x, z, face, next, text }], pages: [{ id, title, text, needs }] }
//   s, side  where it stands in the fjord's frame (layout.js FJORD): s metres up the fjord from the mouth, on the +n (+1) or -n (-1)
//            shore, `up` metres inland of the waterline (a few metres up the wall's foot, above the spring tides, in reach of a
//            swimmer or a walker at the water's edge)
//   x, z     region-local metres; face: the bearing (x = sin, z = cos) its sight stone lies along (to the next cairn, or for the last,
//            to `toward`)
//   next     the next cairn's id, or null for the last; the thread's order is the order of `cairns`
//   pages    in the player's notebook voice, shown in the journal: needs 'all' (every cairn read), or { all: true, also: { thread,
//            ids } } (every cairn read and every one of another thread's keys found too: the reef stones of Ringwater)
// Saved by cairns.js under state.g.found['<thread>/<cairn id>'], as the reef stones are.
import { FJORD, AT } from './layout.js';

/** The bearing from a to b (x = sin, z = cos), as regions/coral/story.js has it. */
export const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
/** A point s up the fjord on a shore (side +1 / -1), `up` metres inland of its waterline (fjordland.js longfjord().shore, for s < len). */
export const shoreAt = (s, side, up) => { const p = FJORD.at(s, side * (FJORD.halfW(Math.max(0, s)) + up)); return { x: p.x, z: p.z }; };

// The Long Gate of Tavaren, global metres: on the trench lip south of Whalebone, beside the lost submarine. The same point as
// regions/coral/story.js TAVAREN_GLOBAL (tests/region/north-story.mjs checks), so the two lines cross there. From the mouth of
// Longfjord, 134 km off, it lies about 6 degrees west of south.
const TAVAREN_GLOBAL = { x: 700, z: 6300 };
const TOWARD = { name: 'The Long Gate of Tavaren', x: TAVAREN_GLOBAL.x - AT.x, z: TAVAREN_GLOBAL.z - AT.z };

// Where each stands, down the fjord (FJORD.len is 7000 m; the Ice Wall's face about s 6960, Ravenhithe at s 900 on the +1 shore, its
// shelf to about s 1310). Each sight line between two cairns runs over the fjord's water (crossing it, or along the +1 shore, whose
// bend makes it a bay): the test checks no ground stands above it. The last is on the tip of the headland on the south-east (-1)
// side of the mouth, the point that runs out furthest toward home.
const AT_FJ = {
  quarry: { s: 6650, side: 1, up: 3.5 },   // bare rock beside the Ice Wall
  raft: { s: 5000, side: -1, up: 3.5 },    // above the basin's deep water
  sky: { s: 3300, side: 1, up: 5 },        // the high wall in the middle of the fjord
  cold: { s: 1600, side: 1, up: 3.5 },     // up the shore from Ravenhithe, past its shelf
  last: { s: 25, side: -1, up: 6 },        // the headland at the mouth
};

const TEXT = [
  { id: 'quarry', title: 'The quarry cairn', what: 'A cairn on bare rock near the Ice Wall, its face stone cut with a boat towing a long block.',
    text: 'This rock rings when you strike it, and it does not split in the frost. We cut it here for the Long Gate of Tavaren. Twelve stones this summer, each as long as a boat. The white river at the head of the water moves a hand\'s length in a day, so we do not stand under it. Follow the cairns down to the sea.' },
  { id: 'raft', title: 'The raft cairn', what: 'A cairn on a headland above deep water, its face stone cut with two boats and a block slung between them.',
    text: 'We sling each stone between two boats at the top of the tide and row it down the water on the ebb. If the rope parts the stone goes to the bottom, and nobody dives for it here. Three are down there from my father\'s time. Count the boats when you pass this cairn. We count them every time.' },
  { id: 'sky', title: 'The sky cairn', what: 'A cairn on a high headland, its face stone cut with wavy lines over a row of stars.',
    text: 'Here the sky goes green at night and moves like a net in the water. At home the sky turns. Here it shakes as well. Nobody knows why. Our navigator says the stars still turn behind it, so the way home is still there. The young ones lie on the rock and watch it until they are too cold to sleep.' },
  { id: 'cold', title: 'The cold cairn', what: 'A cairn on a low headland near the fishing shore, its face stone cut with a fire and two people sitting close to it.',
    text: 'The water here takes your strength before you know it. Two of ours went in to free a line and came out slow and grey. We sat them by the fire between us until they could talk. Do not stay in this water longer than a short song. Then get out and get warm.' },
  { id: 'last', title: 'The last cairn', what: 'The last cairn, on the headland at the mouth, the turning knot cut on its seaward face.',
    text: 'This is the last boat for stone. The sea has climbed at Tavaren, and the gate needs a higher sill every lifetime. We will not come again. Steer with the noon sun on the bow. When you see Ama\'s stone face on the hill, the gate is a morning on. Take what you need from this water, and remember us.' },
];

const at = Object.fromEntries(TEXT.map((c) => { const q = AT_FJ[c.id]; return [c.id, shoreAt(q.s, q.side, q.up)]; }));
const CAIRNS = TEXT.map((c, i) => {
  const next = TEXT[i + 1] ? TEXT[i + 1].id : null, p = at[c.id], q = AT_FJ[c.id];
  return { id: c.id, title: c.title, what: c.what, s: q.s, side: q.side, up: q.up, x: p.x, z: p.z, face: bearing(p, next ? at[next] : TOWARD), next, text: c.text };
});

export const STORY = {
  thread: 'north-cairns',
  name: 'The cairns of Longfjord',
  label: 'Cairns',
  toward: TOWARD,
  cairns: CAIRNS,
  pages: [
    { id: 'line', title: 'The line of cairns', needs: 'all',
      text: 'Five cairns on the headlands of Longfjord, from the ice down to the mouth. Each sight stone lines up on the next, and the last points south over the open sea, a little west, toward home. The Tavari cut grey stone here for the Long Gate of Tavaren, long before the sea came over it. Their boats towed it all that way.' },
    // the reef stones of Ringwater (regions/coral/story.js STORY.thread and its stones' ids; tests/region/north-story.mjs checks they match)
    { id: 'twolines', title: 'Two lines', needs: { all: true, also: { thread: 'coral-stones', ids: ['pass', 'count', 'storm', 'navigator', 'knot', 'home'] } },
      text: 'The reef stones at Ringwater point north-east. The cairns of Longfjord point south, a little west. Ruled on the chart, the two lines cross south of Whalebone, on the lip of the trench. Fenwick ruled the same two lines seventy years ago and meant to go and look. The chart shows nothing there but deep water.' },
  ],
};
