// Tidewright: the cold north's discs (Phase 13; docs/PHASE13.md section 7, task 2.6). Data only; the only imports are the package's own
// layout and Kelp Sound's plan (no home-bound module, and not town.js: the root discs.js imports this file at home).
//
// Three music discs, found in the north and kept with the home sea's ten and the coral chain's three (discs.js reads the package's
// `discs`, REGION_DISCS there). A disc is a recipe for music.js's generative engine, not a recording: a mood, a tempo, a fixed seed (so
// the same notes every time) and a length in four-bar phrases; the three below are original to Tidewright. The record fields are those
// of discs.js DISCS (name, mood, bpm, seed, phrases, col, ink, where, hint), plus
//   site: { kind: 'spot', at: 'town' | 'wreck' | 'kelp', x, z, depth? | land: true }   region-local metres. A spot with `depth` [min, max]
//         (metres under the surface) is found on the seabed by discs.js's seabed search round (x, z); without it, on the ground (land).
// Each lies free on the ground or the seabed, a pickup of its own:
//   ravenhithe  on a patch of flagstones a few steps from the hall's door, toward the water (town.js LAYOUT.hall: ds -8 along the shelf from its
//               middle, its front 48 m inland of the waterline; the door is at its middle). The point is worked out from the fjord's plan
//               the way town.js townPlan's pt() does, so this file need not import town.js; tests/region/north-story.mjs checks it lies
//               2 to 5 m from TOWN.hall.door, on the shelf and outside every building.
//   kenwyn      16 m abeam of the trawler's centre on her port side, clear of every pick point inside her, 25 to 35 m down.
//   kelpsound   in Kelp Sound's north clearing (kelp.js), on the open floor where the kelp opens out, about 12 m down.
import { FJORD, WRECKS } from './layout.js';
import { KELP } from './kelp.js';

const W = WRECKS[0];
const abeam = { x: W.x - Math.cos(W.heading) * 16, z: W.z + Math.sin(W.heading) * 16 };
const townPt = (ds, c) => { const s = FJORD.town.s + ds, p = FJORD.at(s, FJORD.town.side * (FJORD.halfW(s) + c)); return { x: p.x, z: p.z }; };
const HALL = townPt(-8 + 2.5, 53 - 5 - 3);   // the hall: ds -8, c 53, 10 m deep; 2.5 m along the shelf and 3 m toward the water from its door
const KC = KELP.clearings.find((c) => c.id === 'north');
// the flagstones it lies on: a patch r metres round it whose top stands `lift` above the ground at its middle (regions/north/cairns.js
// draws them with the cairns, in the same merged mesh; discs.js lays the disc flat on them)
const PAVE = { r: 1.7, lift: 0.1 };

export const DISCS = [
  { id: 'ravenhithe', name: 'The hall at Ravenhithe', mood: 'town', bpm: 94, seed: 7143, phrases: 14, col: '#8a3a28', ink: '#f4e8d6',
    where: 'on the flagstones by the door of the hall in Ravenhithe', hint: 'The people of Ravenhithe keep a disc by the hall door, for the nights the fire is lit.',
    site: { kind: 'spot', at: 'town', x: HALL.x, z: HALL.z, land: true, ry: 0.4, lift: PAVE.lift, pave: PAVE } },
  { id: 'kenwyn', name: 'Below the Sill', mood: 'night', bpm: 50, seed: 5309, phrases: 8, col: '#2f4a52', ink: '#dcecef',
    where: 'on the gravel beside the wreck of the Kenwyn', hint: 'A diver\'s find: one lies on the gravel beside the trawler that struck the Sill.',
    site: { kind: 'spot', at: 'wreck', x: abeam.x, z: abeam.z, depth: [25, 35], step: 4, pull: 6 } },
  { id: 'kelpsound', name: 'Kelp Sound swell', mood: 'day', bpm: 80, seed: 2687, phrases: 12, col: '#6b5a2a', ink: '#f6f0dc',
    where: 'on a bare rock among the kelp in Kelp Sound', hint: 'Seal watchers say one lies on a bare rock in Kelp Sound, where the kelp opens out.',
    site: { kind: 'spot', at: 'kelp', x: KC.x, z: KC.z, depth: [11, 16], step: 2, pull: 6 } },
];
