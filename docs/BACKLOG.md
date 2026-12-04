# Tidewright backlog for the next phase

## From the player (after Demo 3)
- **Swimming needs work.** Surface swimming and diving should feel as good as sailing: stroke rhythm, speed and turning,
  getting in and out of the water, and the swim camera.
- **The shore has an edge you often cannot walk up.** Walking out of the water onto a beach or bank, the player gets
  stuck on a lip at the waterline. Coming ashore should be smooth everywhere a beach looks walkable (step-up height and
  slope limits in player.js, the shore profiles in islands/*.js and shore.js, and the home terrain in world.js).

## Known issues carried over from Demo 3
- Mainsail cloth can poke through the shrouds on a dead run and when flogging (ocean.js sail shape).
- Anchor and reef settings are not saved.
- Encounters and lightning are local to each player in co-op.
- Bushes on the home island now block walking (they got colliders so the market stall avoids them).
- Not yet checked: real 4K frame rate on a GPU, co-op between real players on the published link, pointer lock in the
  published page, and how the new sounds actually sound.
