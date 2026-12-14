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

## What Colin owes before any of this can go up

- The Steamworks account and its app fee, and the real Steam app ID (still a placeholder in desktop/steam.js).
- The game icon (also needed for the exe and the client icon).
- A decision on the title logo and the key art: make it himself, commission it, or render it from the game.
