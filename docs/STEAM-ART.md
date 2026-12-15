# Steam store art: sizes and shot list (Phase 9, wave 5)

Draft, 14 December 2026. Nothing is uploaded anywhere; the art is Colin's to make (or approve) and upload in Steamworks.
Most shots can come straight from the game's photo mode (pause menu, Photo mode; H hides the HUD), with the beta label
off (`CHANNEL = 'release'` in beta-rules.js, or crop it out).

## Sizes Steam asks for

Checked against Steamworks' documentation on 14 December 2026
(partner.steamgames.com/doc/store/assets/standard and /libraryassets). Steam changes these from time to time, so check
again when uploading.

### Store page

| Asset | Size (px) | Required | Notes |
|---|---|---|---|
| Header capsule | 920 × 430 | yes | Top of the store page, recommendations. Title logo plus key art; no other text |
| Small capsule | 462 × 174 | yes | Search results and lists. The logo should nearly fill it; art barely shows |
| Main capsule | 1232 × 706 | yes | Front-page carousel |
| Vertical capsule | 748 × 896 | yes | Seasonal sales and some store pages |
| Screenshots | at least 1920 × 1080, 16:9 | at least 5 | Gameplay only, no marketing text or awards; at least 4 must suit all ages |
| Page background | 1438 × 810 | no | Behind the store page; Steam darkens and blurs it if wanted |
| Bundle header | 707 × 232 | only for bundles | Not needed now |

Steam's rules for capsules: no text but the game's name (no quotes, review scores or "Early Access" stickers, which Steam
adds itself), the logo must be readable at the small size, and time-limited text (a sale, an update) goes through artwork
overrides, not the base art.

### Library (the player's Steam library)

| Asset | Size (px) | Required | Notes |
|---|---|---|---|
| Library capsule | 600 × 900 | yes | Portrait cover, title logo on it |
| Library header | 920 × 430 | yes | Can match the store header capsule |
| Library hero | 3840 × 1240 | yes | Wide banner, no text or logo; keep the important part in the centred 860 × 380 safe area |
| Library logo | 1280 wide and/or 720 tall | yes | Transparent PNG of the title logo, placed over the hero |

### Not checked yet (from memory; confirm in Steamworks)

| Asset | Size (px) | Notes |
|---|---|---|
| Event cover | 800 × 450 | For update and news posts |
| Event header | 1920 × 622 | For update and news posts |
| Community icon | 184 × 184 | Square, shown in the community hub |
| Client icon | .ico / 32 × 32 | The small icon in the Steam client; the game icon Colin owes covers it |

## One piece of key art, many crops

Making one large painting or render and cropping it saves work. Suggested key art: the four-masted barque (or the brigantine)
under full sail at golden hour, heeled over in a fresh breeze, with the home island's cliffs or the volcano behind and a
diver's view of the reef cut in below the waterline (a split above-and-below shot is what sets the game apart from other
sailing games). Make it at least 3840 × 2160 so every capsule and the hero can be cut from it.

- Header, main and vertical capsules: the boat and the waterline split, logo top or bottom.
- Small capsule: the logo large on calm blue water; the boat only as a shape.
- Library capsule: portrait crop, the boat's masts up the frame, the reef below.
- Library hero: the wide sea and the island, no boat in the centre safe area if the logo sits there.

The title logo is still to be designed. Hand lettering or a serif that reads like a ship's nameboard suits the game.

## Screenshot shot list (aim for 8 to 10; Steam shows the first 4 most)

All at 1920 × 1080 or larger (the desktop at 4K, High, downscaled gives the cleanest result), HUD hidden unless the shot is
about the interface. Mark at least four as suitable for all ages (all of these are, except possibly 7).

1. **At the helm in open water**: a mid-size boat heeling in a fresh breeze, spray, the sea to the horizon. The first
   screenshot sells the game.
2. **The reef dive**: a diver over the home reef's corals with a school of fish, sun rays from the surface.
3. **Above and below**: the camera at the waterline with the hull above and the reef below (photo mode, camera lowered to
   the surface).
4. **Gullhaven harbour**: the town, its quay and moored boats at dusk with lights on.
5. **The fleet**: three or four of the boats side by side (dinghy to barque) at the home dock, for scale.
6. **Kelp forest in the cold north**: the Stillwater kelp with cold-water animals, blue-green light.
7. **Spearfishing or a shark pass**: a diver with a speargun and a big fish or a shark; no blood in the frame.
8. **A wreck**: the galleon or the submarine on the sand, a diver's torch on it.
9. **Tavari ruins**: carvings on an island at dawn, the player walking.
10. **Storm**: a boat in heavy swell under dark cloud, lightning if the timing allows.
11. **Co-op**: two or three players' boats sailing together (needs two PCs on Steam, after the real app ID).
12. **Night sailing by the stars**: the star sky and the lighthouse beam.

Optional for the page: one short trailer (Steam plays it above the screenshots). A 60 to 90 second cut of the shots above,
no voice, music from the game.

## The screenshot script and trailer mode (Phase 10, wave 3)

Two tools make the pictures above without hand-flying the camera. Neither is in any menu or shown to players, and neither
touches the normal camera.

### The screenshot script

`tests/store/shots.mjs` takes a fixed list of seven store shots, set up through the game's own test hooks (`__tw`: the time
of day, weather, the boat from the shipyard, the camera, and photo mode for the last one). The HUD and menus are hidden.

| Shot | What it is |
|---|---|
| `01-boats-under-sail` | the schooner under sail in a fresh breeze, late afternoon |
| `02-reef-dive` | a diver over the home reef, noon |
| `03-night-sky` | the star sky over the deck at 23:00 with a full moon |
| `04-gullhaven-dusk` | Gullhaven from above at dusk, lamps on |
| `05-barque-at-anchor` | the four-masted barque at anchor, calm, morning |
| `06-brigantine` | the brigantine under sail, late afternoon |
| `07-photo-mode` | the cutter off the home island through photo mode: golden hour, a narrow lens, a wide aperture, a warm filter |

Quick check here (software drawing, 640 x 360, a few minutes; the whole list is slow, so use `--only`):

```
node --import ./tests/zone/on-index.mjs tests/store/shots.mjs --only=01,05
```

On Colin's PC at full quality (1920 x 1080, his graphics card, High or Ultra preset):

1. Install Node 22 and, once, in the repository's folder: `npm install playwright` then `npx playwright install chromium`.
2. In a terminal in the repository's folder, Windows PowerShell: `$env:FULL = "1"; node --import ./tests/zone/on-index.mjs tests/store/shots.mjs`
   (Command Prompt: `set FULL=1` first; macOS or Linux: `FULL=1 node ...`).
3. The pictures are in `p10shots/store/<name>.png`, 1920 x 1080. For 4K shots add `SIZE=3840x2160` next to `FULL`
   (PowerShell: `$env:SIZE = "3840x2160"`); the capsules want the key art at least that big.
4. Run one shot again with `--only=05` (a name, or the start of one). The script exits non-zero if a shot fails or the page
   logs an error, and prints the line for each shot.

The list is a table at the top of the script (`SHOTS`). A shot is a place, a boat, an hour, a weather and a camera in the boat's
own frame, so framing is a matter of changing six numbers. The beta label (`CHANNEL` in beta-rules.js) is hidden along
with the rest of the display. Check each picture by eye: the script puts the camera where the table says, and cannot
tell a good picture from a poor one.

### Trailer mode

Open the game with `?trailer=1` on the address (for the desktop app, start it from a shortcut that opens the page with
that option, or use the web link). It skips the title screen, hides the whole display and, after 2.5 seconds, plays six
smooth camera moves round the boat, one after another and looping: a sweep round the quarter, a low pass along the wake,
a rise at the bow, a pass up the masts, a drift at the helm and a high look down. The camera eases to a stop at the end
of each move, so the moves cut together cleanly in an editor.

- Set the look with the page's other options: `&hour=18` (time of day), `&wx=breezy` (calm, breezy, squall, storm, fog),
  `&x=900&z=900&h=1` (where the boat starts). Or sail there first; the moves follow the boat wherever it is.
- You can still steer the boat with the keys while the moves play. Enter plays the list again from the start; Esc stops it
  and brings the display back.
- Record with OBS: Window Capture or Game Capture on the game, 1920 x 1080 at 60 frames per second, then cut the moves.
- The moves are a table in `trailer-rules.js` (`MOVES`): a straight run or an arc round the boat, its length in seconds
  and the lens. The offsets are in the boat's own frame and grow with the boat's size, so the same table frames a dinghy and the
  barque. Add a line to add a move.
- Not in trailer mode yet: underwater moves (the camera stays above the water) and moves along a sailing course. Both are
  a new line type in the same table.

## What Colin owes before any of this can go up

- The Steamworks account and its app fee, and the real Steam app ID (still a placeholder in desktop/steam.js).
- The game icon (also needed for the exe and the client icon).
- A decision on the title logo and the key art: make it himself, commission it, or render it from the game.
