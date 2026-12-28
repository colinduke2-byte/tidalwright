// Tidewright "What's new": the update notes as a data table, and the plain rule for when to show them (docs/PHASE10.md, wave 4).
// No DOM and no game state here, so node can test it (tests/store/store-node.mjs). whatsnew-ui.js is the panel on screen.
//
// To add notes for a release: put a new entry at the TOP of NOTES whose `version` is the exact VERSION string in
// beta-rules.js. The panel shows that version's entry once per player (and always from the pause menu).
// Plain sentences, sentence case; say what the player will notice, not how it was built.
import { VERSION } from './beta-rules.js';

export const NOTES = [
  {
    version: '0.9.9-beta.1',
    title: 'Closed beta 0.9.9',
    lead: 'A build about feel: islands, towns, shops and boats, smoother all round.',
    items: [
      { head: "Sell fish anywhere", text: "Five islands have a fish counter, the village stalls take fish from other waters, and trader ships buy fresh fish at sea. Sell all the fish keeps back finds and fish wanted for jobs, and you can undo it." },
      { head: "Shops", text: "The market's tabs sit in five groups. Big buys ask twice, a price you cannot pay says how much more you need, and you can try a paint on the boat before you buy it." },
      { head: "Islands", text: "Steep ground shows rock ledges, the wet sand band follows the tide, and Gullhaven, the Skerries, Shearwater, Ringwater and the Lantern Cays are reshaped." },
      { head: "Towns at night", text: "Ravenhithe, Brightwater and Gullhaven have lit windows and lanterns you can see from the water, and Ravenhithe has new houses, a real stall and stairs down its quay." },
      { head: "Moving about", text: "Walking, swimming, climbing ladders and stepping ashore are smoother, and E steps you ashore at any quay." },
      { head: "Spearfishing", text: "Red snapper can be speared." },
      { head: "Faster", text: "Fewer stutters when you arrive somewhere new, and less work each frame." },
    ],
  },
  {
    version: '0.9.8-beta.1',
    title: 'Closed beta 0.9.8',
    lead: 'A second far sea to sail to, with colder water than anywhere else. Here is what is in this build.',
    items: [
      { head: 'The cold north', text: 'A cold coast with a long fjord, a glacier at its head and a fishing town lies about 11 km north. Old Tam at the tavern tells of it from day ten. Plan the voyage on the world chart and stand a watch to get there.' },
      { head: 'Cold water and the drysuit', text: 'The water there is about 4 degrees. A cold bar fills beside the breath bar, and without a suit you must get out after about three minutes. With the drysuit from Ravenhithe it is about 25. A hot drink warms you at once.' },
      { head: 'Ravenhithe', text: 'Tie up at the stone quay. Fourteen people live in the town and five of them teach a dish. Brenna\'s stall sells the drysuit, stockfish, wool and tar, and buys your cod, halibut and herring.' },
      { head: 'The fjord boat', text: 'An open clinker boat with one square sail and three pairs of oars, sold only at the Ravenhithe boat shed. She takes four and is fast with the wind free, but she will not point.' },
      { head: 'Ice', text: 'Icebergs calve from the Ice Wall and drift down the fjord, and pack ice fills its inner reach with one open lead to the glacier. Ice scuffs the hull but never sinks her.' },
      { head: 'Animals and Kelp Sound', text: 'Humpbacks feed in rings of bubbles at the Herring Grounds, orcas pass up the fjord, seals haul out on the Skerries and Puffin Stack is crowded with seabirds. Dive Kelp Sound among the kelp and the cold-water fish.' },
      { head: 'A wreck and the cairns', text: 'A steam trawler lies on the Sill at about 31 m, five cairns on the fjord\'s shores point the way to an older story, and three new music discs are hidden in the north.' },
      { head: 'Weather and the northern lights', text: 'The north has snow showers, sea smoke, gusts falling down the fjord at night and more gales. On about six nights in ten the northern lights hang over the fjord.' },
      { head: 'Co-op and saving', text: 'Up to four friends can sail north together, each with their own cold bar. You can save anywhere there and Continue puts you back in the same place.' },
      { head: 'Looking around', text: 'The camera can now tilt up to the sky, the masts and the cliffs. Hold the right mouse button and drag.' },
      { head: 'The four-masted barque', text: 'She has been rebuilt with a raised poop and fo\'c\'sle, deck gear and a wake to her size. Zoom all the way in at her helm to stand on her poop, and walk below through the hold to the half deck.' },
      { head: 'The barque\'s davits', text: 'Her ship\'s boat now hangs in davits on her port quarter: stand by it on deck and press E to lower it into the water.' },
      { head: 'Boarding ladders', text: 'Boats that sit high in the water now have ladders that suit them: swim ladders on yachts, rope ladders on working boats and pilot ladders on the brig and the barque. Swim to one and press E to climb aboard.' },
      { head: 'The sky at home', text: 'The northern lights, meteors and eclipses at home were hidden behind the sky. They now show.' },
      { head: 'Fixes', text: 'A save made on foot on a pier or quay now loads on foot, not at the helm. Aboard, the camera no longer passes through deckhouses.' },
    ],
  },
  {
    version: '0.9.7-beta.1',
    title: 'Closed beta 0.9.7',
    lead: 'A faster build. The game looks exactly as it did; it just does less work to draw it.',
    items: [
      { head: 'Smoother frames', text: 'Each frame does less work: positions are worked out once instead of twice, empty draws and repeated uploads are gone, and things that never move are no longer recalculated.' },
      { head: 'Fewer stutters', text: 'The shaders that used to compile mid-game are now prepared behind the loading card, so New game and arriving in Gullhaven no longer freeze for a moment. The loading card takes a few seconds longer.' },
      { head: 'The far coral chain', text: 'Villagers and the village canoes are built in small steps, so walking into Brightwater no longer stutters.' },
    ],
  },
  {
    version: '0.9.6-beta.1',
    title: 'Closed beta 0.9.6',
    lead: 'A new place to sail to. Here is what is in this build.',
    items: [
      { head: 'The far coral chain', text: 'A chain of coral atolls with the clearest water in the game lies about 9 km east. Old Tam at the tavern tells of it from day seven. Plan the voyage on the world chart and stand a watch to get there.' },
      { head: 'Ringwater and Brightwater', text: 'Sail in by the Gate, the one pass into the lagoon, and tie up at Brightwater. The village has a dozen people, a stall that trades local goods and a canoe shed.' },
      { head: 'The reef outrigger', text: 'A slim canoe with a float on long booms, sold only at the Brightwater canoe shed. She takes two, floats in a third of a metre of water and is very fast on a reach.' },
      { head: 'Diving', text: 'Dive Manta Rock, where mantas wait their turn to be cleaned, and the Blue Edge, a wall that drops past 300 m. A whale shark may pass the Gate in the afternoon.' },
      { head: 'A wreck and the reef stones', text: 'The steamer Helford lies broken in two on the Blue Edge at about 33 m, with her papers still aboard, and six carved stones on the reef rim point the way to an older story.' },
      { head: 'Food and music', text: 'Villagers teach five new dishes, and three new music discs are hidden in the chain.' },
      { head: 'Co-op and saving', text: 'Up to four friends can sail to the chain together. You can save anywhere there and Continue puts you back in the same place.' },
      { head: 'Fixes', text: 'The bright coloured squares seen over deep coral under water are gone.' },
    ],
  },
  {
    version: '0.9.5-beta.1',
    title: 'Closed beta 0.9.5',
    lead: 'The sea is bigger now. Here is what is in this build.',
    items: [
      { head: 'Voyages', text: 'Open the world chart from the map, pick a harbour and set a waypoint. The planner shows the distance, the time at sea and a forecast of the weather fronts on the way.' },
      { head: 'Standing a watch', text: 'On open water, with the wind vane or course keeper set, stand a watch from the pause menu. She holds her course and sails 30 times faster, and any key takes the helm back.' },
      { head: 'Stores', text: 'Water and food run down once you sail out of a region onto the open sea, and the cook takes fish from the hold when the food runs low.' },
      { head: 'Gear and weather', text: 'The shipwright sells a sea anchor, a log line, a chronometer and a long-voyage hold. With a sea anchor you can sleep on the open sea, more than 3 km from land. A barometer warns of fronts ahead.' },
      { head: 'Meetings at sea', text: 'Away from home you may meet becalmed traders, dismasted boats and castaways, as well as whales, squalls and bottles with notes.' },
      { head: 'Co-op voyages', text: 'Friends can cross with you. A friend left behind when you make landfall can choose Join the fleet from the pause menu.' },
      { head: 'Market', text: 'The market opens its tabs one by one as you trade, so a first visit is simpler.' },
    ],
  },
  {
    version: '0.9.4-beta.1',
    title: 'Closed beta 0.9.4',
    lead: 'Thank you for sailing with us. Here is what is in this build.',
    items: [
      { head: 'Ships', text: 'The brigantine and the four-masted barque are in the shipyard, with square sails you can trim from the deck.' },
      { head: 'Co-op', text: 'Up to four players can sail one boat. Start from the title screen, and invite friends through Steam on the desktop app.' },
      { head: 'Photo mode', text: 'Press F2 or choose Photo mode in the pause menu to fly the camera, set the time of day and save a picture.' },
      { head: 'Saves', text: 'The game keeps your last three saves, so an old one can be brought back if something goes wrong.' },
      { head: 'Feedback', text: 'Choose Send feedback in the pause menu to report a bug or share an idea.' },
    ],
  },
];

/** The notes written for one version, or null. */
export function notesFor(version = VERSION, notes = NOTES) {
  return notes.find((n) => n.version === version) || null;
}

/**
 * The notes to show on their own (after the title screen): the current version's, when this player has not seen that
 * version yet. `lastSeen` is the version string saved the last time they closed the panel (null for a new install).
 */
export function notesToShow(lastSeen, version = VERSION, notes = NOTES) {
  if (lastSeen === version) return null;
  return notesFor(version, notes);
}

export const SEEN_KEY = 'tidewright.whatsnew.v1';
/** Read the saved version (storage may be blocked: then nothing is remembered, and the panel shows each run). */
export function readSeen(storage) {
  try { const v = storage.getItem(SEEN_KEY); return typeof v === 'string' && v ? v : null; } catch (e) { return null; }
}
export function writeSeen(storage, version = VERSION) {
  try { storage.setItem(SEEN_KEY, version); return true; } catch (e) { return false; }
}
/** Nobody has played here before: no save of either kind, and no notes read. */
export const neverPlayed = (storage) => !readSeen(storage) && !['tidewright.save.v1', 'tidewright.save.creative.v1'].some((k) => { try { return !!storage.getItem(k); } catch (e) { return false; } });
