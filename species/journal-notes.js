// Field journal entries (Phase 8), from docs/drafts/phase8-species-journal.md (30 species) and the Part 2 notes of
// docs/drafts/phase8-caribbean-species.md (the four stand-ins the journal draft does not cover). One row per species id:
//   [how to recognise it, what it does, Dr Quayle's note]
// The journal page shows these under the species' facts (journal.js). Where and when, size, price and how it is taken come
// from the species data itself, so they can never disagree with the game. Plain sentences, British spelling.
// Pure data: no three.js, safe to import from node.
export const JOURNAL_NOTES = {
  whitegrunt: ['Fine blue and yellow lines cross the pale head. The inside of the mouth is bright red.',
    'It grinds teeth in its throat to make a grunting sound.', 'I only saw the red when it opened its mouth.'],
  lanesnapper: ['Narrow yellow stripes run along its pinkish sides. A dark spot sits high on the flank below the rear of the back fin.',
    'Young fish use shallow seagrass beds.', 'The yellow lines were clearer than the spot when it turned into the light.'],
  yellowtail: ['A bright yellow stripe runs from the snout to the tail. The stripe widens towards the deeply forked yellow tail.',
    'Loose schools hold above the reef and turn into the current to feed.', 'Follow the stripe to the tail and you will see where it widens.'],
  muttonsnapper: ['Fine blue lines cross the cheek below the eye. There is often a dark spot high on the body, and the lower fins are usually reddish.',
    'It searches sandy ground beside reefs for crabs and other small prey.', 'The cheek lines held their colour after the spot went into shadow.'],
  greysnapper: ['The body is grey to brown, sometimes with small reddish spots. Young fish often have a dark stripe through the eye.',
    'Young fish shelter among mangrove roots before moving deeper as they grow.', 'The little ones stayed so close to the roots that I could only count their tails.'],
  schoolmaster: ['The fins are yellow against a grey to olive body. Narrow pale bars are clearest on younger fish.',
    'Several may gather beneath the same ledge during daylight.', 'The fins showed first. I had to wait for the bars.'],
  hogfish: ['A long snout projects beyond the red eye. The first three spines of the back fin trail well above the rest.',
    'It roots through sand for molluscs and other hard-shelled prey.', 'It pushed its snout into the sand and came up with a mouthful.'],
  nassaugrouper: ['Broad dark bars cross the pale body. A dark saddle sits on top of the tail base.',
    'Adults gather at traditional reef sites to spawn.', 'The saddle was still visible when the rest of the fish went into the hole.'],
  redhind: ['Round red spots cover the pale head and body. The rear edges of the tail and soft fins often have dark borders.',
    'It waits close to cover before rushing out at smaller prey.', 'The red spots were plain, but I waited for the dark edge of the tail.'],
  coney: ['Two dark spots sit high at the base of the tail, and another pair at the lower jaw, even when the body changes colour.',
    'It sometimes follows a moray and takes prey flushed from the reef.', 'The body went pale below, but the two spots at the tail stayed put.'],
  graysby: ['Reddish spots cover a grey-brown body, with a few dark spots along the base of the back fin.',
    'It holds close to a crevice and darts at prey, then retreats into cover.', 'The spots along the back went pale when it turned into the hole.'],
  barracuda: ['A long silver body narrows to a pointed head with a projecting lower jaw. Larger fish often show dark blotches low on the sides.',
    'It hovers almost motionless before a short, fast rush at prey.', 'It held still long enough for me to see the teeth through the open mouth.'],
  bonefish: ['The slender sides are bright silver and the tail is deeply forked. The pointed snout projects over a downward-facing mouth.',
    'It tips head down to feed, sometimes lifting its tail clear of the surface.', 'The tail showed above the water while the mouth was still in the sand.'],
  permit: ['The silver body is deep and narrow. The tail is deeply forked and the front rays of the back and lower fins sweep back.',
    'Feeding on crabs, it may tip so far forward that its tail breaks the surface.', 'It left the sand with a crab and turned just far enough to show the fork.'],
  tarpon: ['Large silver scales cover the sides, and the lower jaw points upwards. A long filament trails from the last ray of the back fin.',
    'It rolls at the surface to gulp air.', 'The back rolled through quietly. I heard the breath once the head came up.'],
  mahi: ['A long back fin begins just above the head, and the sides can flash green, blue and gold. Large males have a steep forehead.',
    'It hunts small fish that gather around floating weed.', 'It came out from the shade green along the back and gold below.'],
  wahoo: ['Narrow blue bars run down the long silver sides. The head tapers to a long, pointed snout.',
    'It can rush through a school of smaller fish close to the surface.', 'The bars were sharp when it turned, then there was only the wake.'],
  blackfin: ['The dark back can grade into a bronze band along the upper side. The small finlets near the tail are dusky.',
    'Schools drive small fish to the surface and feed through the breaking water.', 'The bronze stripe showed when it rolled below the white water.'],
  kingmackerel: ['The long silver body has small finlets near the forked tail. The line along the side drops abruptly below the second back fin.',
    'It may leap clear while chasing fish near the surface.', 'Follow the line along the side. It takes a sharp step down.'],
  spanishmackerel: ['Yellow to bronze spots mark the silver sides. The front of the first back fin is black, and the side line slopes down gradually.',
    'Schools pursue small fish near the surface.', 'The spots were clear, but the black fin was what settled it.'],
  sailfish: ['A long bill projects from the head. The first back fin rises into a tall sail when spread.',
    'It can raise its sail while working around a school of prey.', 'The fin lifted while the little fish were still packed close together.'],
  queentrigger: ['Curved blue lines cross the face behind the mouth. A stout spine rises at the front of the back fin.',
    'It blows water into the sand to uncover food.', 'The sand puffed up first. Then I saw what the fish had uncovered.'],
  stoplightparrot: ['In the final colour phase the body is greenish with a yellow patch near the tail base. Earlier-phase fish are darker above and reddish below.',
    'It scrapes the reef with fused teeth, often with an audible crunch.', 'The yellow patch showed each time it lifted its head from the rock.'],
  frenchangel: ['Adults are dark, with yellow edges on many of the scales. Young fish have broad yellow bands across a black body.',
    'Young French angelfish sometimes clean other fish.', 'The yellow on the adult sat along the scale edges. On the young one it crossed them.'],
  spinylobster: ['Long, stiff antennae reach beyond the mottled shell. The front legs lack the large crushing claws of a clawed lobster.',
    'It shelters by day and walks out to feed at night.', 'The antennae reached the sand a little before the lobster did.'],
  queenconch: ['The adult shell has a broad flared lip, often pink inside. Two eyes on stalks can extend below the lip.',
    'It plants the hard tip of its foot and levers the shell forwards.', 'The shell moved in short hops. The eyes came out again each time it stopped.'],
  'reef-nurse': ['Two short barbels hang beside the mouth on a broad, blunt head. The tail has a long upper lobe.',
    'Several may rest together under a ledge by day.', 'The barbels showed at the edge of the shade while the shark lay still.'],
  blacktip: ['The dark tip of the first back fin stands out against a grey back, and the fin under the belly is usually pale.',
    'It cruises high and accelerates sharply after baitfish, and veers away from a diver who swims towards it.', 'The back fin was dark at the tip, but the fin underneath stayed pale.'],
  stingray: ['The broad, diamond-shaped disc has pointed sides and a plain grey to brown back. A long whip-like tail extends behind it.',
    'It covers itself with sand, leaving its eyes exposed.', 'Only the eyes showed until it lifted and the sand fell off the back.'],
  eagleray: ['Pale spots mark the dark back, and a flattened snout projects ahead of the head. The disc has pointed wings and a long, slender tail.',
    'It digs for shellfish and crushes them with flat tooth plates.', 'The spots were clear when it banked. I kept a little sand in the frame.'],
  turtle: ['The oval shell is smooth, with plates that meet edge to edge. A single pair of scales sits between the eyes above the short, rounded beak.',
    'Adults graze seagrass and algae in shallow coastal water.', 'It cropped the grass close to the sand, then lifted its head with a blade still showing.'],
  blueparrot: ['A blue body with a blunt head, a fused beak and, on large adults, a fleshy forehead. The beak is pale.',
    'It moves between grazing patches with pectoral strokes and keeps feeding near a still diver.', 'The forehead came clear of the rock, then I heard the beak scrape again.'],
  rockbeauty: ['A yellow face and tail frame a dark body saddle, with blue touches at the eye and lips.',
    'It picks at sponges close to cover and moves a short way behind the reef face when a diver closes in.', 'The yellow face came out first. The dark side took another moment to see.'],
  bluestripedgrunt: ['Blue stripes run along a yellow body, and the tail and soft back fin are dark.',
    'It schools near cover by day and feeds out after dark.', 'The blue lines were still visible on the fish at the back of the school.'],
  queenangel: ['A dark spot ringed in blue sits on the forehead, and the body is blue-green with yellow fins.',
    'Alone or in pairs, it pauses to pick at reef growth and turns back to a ledge if approached directly.', 'I saw the blue ring only when it turned its forehead towards the light.'],
};

/** Put each species' journal entry on it as `journal: { recognise, does, note }` (mutates and returns the list). */
export function attachJournal(list) {
  for (const e of list) {
    const r = JOURNAL_NOTES[e.id];
    if (r && !e.journal) e.journal = { recognise: r[0], does: r[1], note: r[2] };
  }
  return list;
}
