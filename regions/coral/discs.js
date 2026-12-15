// Tidewright: the far coral chain's discs (Phase 12; docs/PHASE12.md section 4, task 2.5). Data only; the only import is the package's own
// layout (no home-bound module).
//
// Three music discs, found in the chain and kept with the ten of the home sea (discs.js reads the package's `discs`, REGION_DISCS there).
// A disc is a recipe for music.js's generative engine, not a recording: a mood, a tempo, a fixed seed (so the same notes every time) and a
// length in four-bar phrases; the three below are original to Tidewright. The record fields are those of discs.js DISCS (name, mood, bpm,
// seed, phrases, col, ink, where, hint), plus
//   site: { kind: 'spot', at: 'village' | 'wreck' | 'wall', x, z, depth? | land: true }   region-local metres. A spot with `depth` [min, max]
//         (metres under the surface) is found on the seabed by discs.js's seabed search round (x, z); without it, on the ground (land).
// Each lies free on the ground or sand, a pickup of its own: the wreck's is 16 m abeam of her centre, clear of every pick point inside her
// (task 2.6's points are in her halves; the nearest is 3 m or more from the hull's skin).
import { SITES, WRECKS } from './layout.js';

const B = SITES.brightwater, W = WRECKS[0], WALL = SITES.wall;
const abeam = { x: W.x - Math.cos(W.heading) * 16, z: W.z + Math.sin(W.heading) * 16 };   // the port side, in 29 to 30 m of sand
// the lip of the Blue Edge above the drop: where the terrace the steamer lies on ends, in 36 to 40 m (layout.js crestX is the crest)
const lipZ = WALL.z, lipX = WALL.x - 320 + 225;

export const DISCS = [
  { id: 'brightwater', name: 'Brightwater evening', mood: 'town', bpm: 98, seed: 6021, phrases: 14, col: '#e0764a', ink: '#fff0d2',
    where: 'on the sand a few steps from the houses of Brightwater', hint: 'The people of Brightwater leave a disc on the sand by the houses, where the evening music is played.',
    site: { kind: 'spot', at: 'village', x: B.x + 12, z: B.z, land: true, ry: 0.5 } },
  { id: 'helford', name: 'The Helford\'s bell', mood: 'night', bpm: 52, seed: 3377, phrases: 8, col: '#3b6f8c', ink: '#e3f4f7',
    where: 'on the sand beside the wreck of the Helford', hint: 'A diver\'s find: one lies in the sand beside the steamer that went onto the Long Reef.',
    site: { kind: 'spot', at: 'wreck', x: abeam.x, z: abeam.z, depth: [28, 40], step: 4, pull: 6 } },
  { id: 'blueedge', name: 'Blue Edge drift', mood: 'day', bpm: 86, seed: 8809, phrases: 12, col: '#2a8fc8', ink: '#f4fbff',
    where: 'on the sand at the lip of the Blue Edge', hint: 'A rare find for divers: one lies on the last of the sand, where the reef falls away into the deep blue.',
    site: { kind: 'spot', at: 'wall', x: lipX, z: lipZ, depth: [34, 42], step: 4, pull: 6 } },
];
