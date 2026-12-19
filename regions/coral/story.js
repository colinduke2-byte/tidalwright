// Tidewright: the far coral chain's story thread (Phase 12; docs/PHASE12.md section 4, task 2.6). Data and small pure helpers
// only; no home-bound import. Text follows docs/WRITING.md (2.3, the lost people's words; 5, lore pages).
//
// The thread: six navigation stones on Ringwater's reef rim, set by the Tavari boats that drifted here a generation after they
// left Seren (story.js f19, f20) and went home again (story.js c13, "My mother's boat went east"). They run from the Gate round
// the north side of the ring; each stone's sight notch lines up on the next, and the last one's notch and knot point out to sea
// at the Long Gate of Tavaren on the trench lip at home, the drowned capital of Phase 17.
//
// Shape (the package's `story`; regions/coral/stones.js places and reads it):
//   { thread, name, toward: { name, x, z }, stones: [{ id, title, what, th, x, z, face, next, text }], pages: [{ id, title, text, needs }] }
//   th     the stone's bearing from Ringwater's centre (x = sin, z = cos), on the reef flat's centre line (islands/plan.js)
//   x, z   region-local metres; face: the bearing its notch sights along (to the next stone, or for the last, to `toward`)
//   next   the next stone's id, or null for the last; the thread's order is the order of `stones`
//   pages  the closing note, in the player's notebook voice, shown in the journal once every stone is read (`needs: 'all'`)
// Saved by stones.js under state.g.found['<thread>/<stone id>'], as region wreck pages are (wrecks.js).
import { AT, ISLANDS } from './layout.js';
import { ringPlan } from './islands/plan.js';

const RW = ISLANDS.find((I) => I.id === 'coral-ringwater');
const PLAN = ringPlan(RW);
/** A point on the reef flat's centre line at bearing th from Ringwater's centre (where the generator puts the rim). */
export function rimAt(th) {
  const sx = Math.sin(th), cx = Math.cos(th), R = PLAN.ringR(cx, sx);
  return { x: RW.x + sx * R, z: RW.z + cx * R };
}
/** The bearing from a to b, in the same convention (x = sin, z = cos). */
export const bearing = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

// The Long Gate of Tavaren, global metres: on the trench lip south of Whalebone, beside the lost submarine (tavaren.js gateSite
// finds the exact place by a march along the seabed; it lies within about 1 km of this point). From Ringwater, 118 km off, the
// bearing to this point and to the gate differ by under half a degree.
const TAVAREN_GLOBAL = { x: 700, z: 6300 };
const TOWARD = { name: 'The Long Gate of Tavaren', x: TAVAREN_GLOBAL.x - AT.x, z: TAVAREN_GLOBAL.z - AT.z };

// Bearings on the ring, in thread order: from beside the Gate (on the Manta Rock side) round the north rim to the north-east,
// past the lee end of Brightwater motu and on beyond its windward end. Each lies on the flat, clear of the motu and the pass.
const AT_TH = { pass: PLAN.thG - 0.14, count: 4.3, storm: 3.85, navigator: 3.4, knot: 2.95, home: 2.02 };

const TEXT = [
  { id: 'pass', title: 'The stone at the pass', what: 'A standing stone on the reef flat beside the pass, a boat with eyes cut on its face',
    text: 'Eleven boats came in through this pass, of the thirty-one that left Seren. The deep current carried us east, then south, then it carried us here. There is water when it rains and the fish are fat. Nobody is lost who reached this stone. Follow the rim north from the pass and read the next one.' },
  { id: 'count', title: 'The counting stone', what: 'A stone on the reef flat, its face cut with rows of short strokes',
    text: 'Here we counted ourselves at each new moon. Seventy-eight in the first summer. Nine children born since, and six of us buried in the sand. Fish every day, sweet water only after rain. The sand moves under the houses, so we rebuild them each dry season. Cut your own count below ours.' },
  { id: 'storm', title: 'The storm stone', what: 'A stone on the reef flat, its top broken off and set back with coral lime',
    text: 'In the fourth summer the sea came over the motu in one night. It took the houses and the drying racks, and it left fish in the palm trees. In the morning I stood on the reef and saw the lagoon on both sides of me. This is a good place to fish. It is not a shore that stays.' },
  { id: 'navigator', title: 'The navigator\'s stone', what: 'A stone on the reef flat with a sight notch cut in its top',
    text: 'I am Ralu. Teru taught me the Net and the Long Fish on Ama\'s Hill when I was small. Stand behind this stone and look through the notch to the next. Two stones make a line. Follow the lines, and the last one runs home. I set them by the morning star for three summers. I was wrong twice and cut them again.' },
  { id: 'knot', title: 'The knot stone', what: 'A stone on the reef flat, carved with a knot, its loose end long',
    text: 'Before a long crossing we tie this knot on every bow post. The loose end passes under and points the way you mean to go. My mother tied it on the night we left Seren and has tied it every night since. She says the knot keeps the way when the people who knew it are asleep. The next stone is past the long motu.' },
  { id: 'home', title: 'The last stone', what: 'The last stone on the rim, the knot cut on its seaward face',
    text: 'We go home in the eighth summer, nine boats. Keep the morning star off the right bow until the birds fly to land at evening. Then look for the fire on the Tide Stair. Tavaren is under the water there, behind the gate my mother barred. We will build above it. Take what you need from this reef, and remember us.' },
];

const at = Object.fromEntries(TEXT.map((s) => [s.id, rimAt(AT_TH[s.id])]));
const STONES = TEXT.map((s, i) => {
  const next = TEXT[i + 1] ? TEXT[i + 1].id : null, p = at[s.id];
  return { id: s.id, title: s.title, what: s.what, th: AT_TH[s.id], x: p.x, z: p.z, face: bearing(p, next ? at[next] : TOWARD), next, text: s.text };
});

export const STORY = {
  thread: 'coral-stones',
  name: 'The reef stones of Ringwater',
  toward: TOWARD,
  stones: STONES,
  pages: [
    { id: 'line', title: 'The line of stones', needs: 'all',
      text: 'Six stones on Ringwater\'s rim, from the pass round the north side to the far end of the long motu. Each notch lines up on the next one, and the last points out to sea, north-east, toward home. Eleven Tavari boats lived here for eight summers. Nine went back, steering for the fire on the Tide Stair and the gate of Tavaren.' },
  ],
};
