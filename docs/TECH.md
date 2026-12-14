# Tidewright: technology review (Phase 9, wave 4)

Written 14 December 2026 against main at ed3b5c3. Read-only: no game code changed. The decision at the end is Colin's.

ROADMAP Phase 9 asks: measure what three.js on WebGPU in a desktop wrapper can do for the huge world (streaming, view
distance, water, crowds of fish, 4 players), and decide whether to stay on the web code or move to a full engine before
the far regions. The browser link stays playable either way.

**How this was done, and what it could not do.** The review was written on a cloud machine with no browser and no GPU, so
nothing here is a new frame-rate measurement. It reads the code, the budgets and the numbers the repository already holds
(tests/perf/out/*.json, docs/BACKLOG.md, docs/PHASE8.md, docs/SHOWCASE-REVIEW.md) and the real-hardware baseline Colin
measured on 9 December. There is no WebGPU build of the game to measure yet; section 13 lists what to run on Colin's PC
and what a WebGPU spike would have to show. Rough costs are given in Duet tasks (one task is one branch of focused work,
about a day of agent time) and are estimates.

## 1. The short answer

Stay on three.js and WebGL for early access, and ship on Steam inside an Electron desktop shell with the Steamworks
bindings. The game is not limited by WebGL in a way WebGPU would fix soon: the binding limits are draw calls, main-thread
JavaScript and shader warm-up, and each has a cheaper fix inside today's code. A WebGPU move means rewriting every custom
shader (67 shader materials, the water-tint patch that every toon material carries, about 2,550 lines of GLSL in
`/* glsl */` strings alone)
in three.js's node language, plus a jump of many three.js releases, so it belongs after early access, decided by a small
spike for the far regions. A full engine port (Godot, Unity, Unreal) would mean rewriting about 121,700 lines and losing
the sailing feel the trace test guards; it is not worth it before Phase 10.

Five pieces of work stand between today's code and a Steam build, none of them a rewrite: the desktop shell, saves as
files with Steam Cloud, co-op over Steam (today co-op only works inside claude.ai), headroom on draw calls, and an
automatic test run so browser checks stop waiting for Colin's PC.

## 2. The stack today

| Part | What it is |
|---|---|
| Engine | three.js r160 (vendor/three.module.js), ES modules with an import map, no build step, no package.json |
| Code | 243 game modules (islands/, islands-extra/ and species/ included), about 121,700 lines, about 9.5 MB of JavaScript, all on the main thread (no Web Workers) |
| Renderer | WebGLRenderer, PCF soft shadows (2048 map), post.js bloom and grade, reflect.js mirrored water pass, farshadow.js far island shadows |
| Materials | `makeToonMaterial` (shared.js) on 154 call sites, each patched by `applyWaterTint` through `onBeforeCompile` (underwater fade, caustics, lamp, spot, veil); 50 mentions of `onShader` GLSL edits; 67 `ShaderMaterial`s (ocean, sky, post and others); 17 other `onBeforeCompile` uses |
| World | the 16 km home sea (VISION.md; the 8 islands in atlas.js spread over about 9 by 10 km) with island content built procedurally in slices (world.js, 6 ms budget a frame) as the boat nears and unloaded past a distance; scenery in distance chunks (lod.js); reefs, kelp and land proxies each stream within their own time budget; camera far plane 2,000 m |
| Saves | one JSON object in localStorage (`tidewright.save.v1`, a Creative key beside it), version 1, additive `migrate()`; settings, audio, camera and photo thumbnails in their own localStorage keys |
| Co-op | net.js (host, 4-letter code, up to 4 players, requests to the host) over net-transport.js: the claude.ai artifact room (presence only, 4 KiB per player, coalesced at about 18 Hz) or a BroadcastChannel fake for tests |
| Delivery | the claude.ai artifact page (build-publish.py points three.js at the jsDelivr CDN) |
| Tests | 702 test scripts under tests/, 372 of them driving headless Chromium through Playwright with SwiftShader software WebGL, the rest node checks and helpers; `tests/demo-check.mjs` runs 36 checks in full (8 in `--quick`) one at a time; no CI |

## 3. The baseline

From docs/BACKLOG.md "Performance on real hardware" (9 December 2026):

- MacBook Air M5 (24 GB), in the Claude app's browser: Medium 60 fps (the screen's cap), 1% low 45 fps; High about 55 fps.
  Colin is happy with this and asked that presets stay as they are.
- Desktop: 120 to 160 fps.
- The 1% lows come from short stalls, not low throughput: first-use shader compiles, garbage from per-frame allocations,
  island content building in.

Budget per typical view (tests/perf/views.mjs, counted the same on any machine): at most 1.7 M triangles and 400 draw
calls, counting the main, shadow, mirror and far-shadow passes. The fullest views on record:

| View (file) | Draw calls | Triangles | JS step (cloud CPU) |
|---|---|---|---|
| brig-helm-full | 384 | 1.60 M | 7.7 ms |
| ketch-helm-full | 382 | 1.37 M | 9.8 ms |
| catamaran-helm-full | 378 | 1.39 M | 7.8 ms |
| yacht-helm-full | 376 | 1.34 M | 8.4 ms |
| lugger-helm-full | 375 | 1.36 M | 8.6 ms |
| barque-helm-full | 367 | 1.51 M | 9.4 ms |

All rows are from tests/perf/out/barque.json (Demo 9.3, 10 December), one snapshot, before the wave 1 to 3 merges of 14
December. Open sea had 124 calls and 0.64 M triangles in now.json (SHOWCASE-REVIEW.md). The JS step is `step()` alone on the shared cloud machine, without rendering; compare it between views, not with a real
PC. SHOWCASE-REVIEW.md expected wave 2 to add up to about 13 calls and 35 k triangles in the worst case; on the brig's
row that is about 397 calls. **Draw calls, not triangles, are the budget that runs out first.**

## 4. Rendering and the frame budget

**What holds up.** The budget is enforced by a test that counts every pass. Instanced scenery is split into chunks that
cull and thin with distance. Quality presets, a resolution scale with 720p to 4K stops and a frame limiter exist. The
MacBook holds 60 on Medium and the desktop has two to three times the headroom.

**Risks.**
- Draw calls sit at 92 to 96 percent of the cap in the fullest helm views. Every new feature now needs a trim elsewhere,
  and Phase 11's richer regions will hit it at once.
- The shadow pass costs up to about 260 k triangles in the big-ship views (barque.json).
- No real 4K test on a GPU yet (open in BACKLOG).

**Options.**
| Option | What it buys | Rough cost |
|---|---|---|
| A. Merge static scenery into one geometry per material, per island chunk and per ship fit-out; `BatchedMesh` (already in r160) where parts must move or hide | Many calls become one per material; island dressing, ship fittings and town props are the likely winners. Keeps every shader. Caution: r160's `BatchedMesh` counts as one call in `renderer.info` even where the driver may still draw item by item, so views.mjs would under-count it; judge it by real frame time on the MacBook, and prefer plain merging where nothing moves | 2 to 3 tasks, measured view by view with views.mjs and on the MacBook |
| B. Cheaper shadow casters: low-detail stand-ins for rigging and props in the shadow pass, shadows off for small far things | Fewer shadow calls and triangles in the helm views | 1 task |
| C. Raise the cap | Nothing real: the cap exists so the MacBook holds 60 | none, but not advised |
| D. WebGPU | Lower cost per draw call on the CPU side; does not remove the need for A | see section 5 |

## 5. WebGPU

**What it would bring.** WebGPU can lower the CPU cost of issuing draws (how much three.js's WebGPU renderer delivers
today is not proven, and is what the spike must measure) and opens compute shaders, which would let fish
crowds, foam and particles move on the GPU instead of the main thread. three.js's WebGPU renderer can also fall back to
WebGL 2 where WebGPU is missing, so the browser link would keep working.

**What it costs here.** three.js's WebGPU renderer does not run GLSL `ShaderMaterial`s or `onBeforeCompile` patches;
materials have to be written as node materials (TSL). In Tidewright that is:
- the water-tint patch inside `applyWaterTint` that every toon material carries (the underwater look of the whole game),
- 54 further `onShader` edits (swimming, swaying, flags, sails and the like),
- 67 `ShaderMaterial`s: ocean.js (2,700 lines with the water), the sky, stars, post.js, reflect.js, farshadow.js,
  foam, surf, glow bays and the rest,
- an upgrade from three.js r160 to a current release, many versions of breaking changes, done first and on its own.

Rough cost: the three.js upgrade alone 2 to 4 tasks; the shader port a full wave (8 or more tasks) plus a long
look-and-feel pass, because every surface would be redrawn by new code and compared shot by shot. Until it is done the
game runs on two renderers or neither fully.

**Shader stutter does not go away with WebGPU.** Pipelines still compile on first use; the prewarm approach carries over.

**Verdict.** Not before early access. Decide it for Phase 11 with a spike (section 13, item 8) that measures both the
draw-call load and the far-region load (fish crowds, view distance) on the MacBook. Set the bar before the spike runs:
a port costing a wave or more is worth it only for a large gain, for example frame time down by a third or more in the
heaviest scene. If the gain is small, stay on WebGL.

## 6. Loading, streaming and shader stutter

**What holds up.** The loading card (prewarm.js) compiles the scene, dry-draws hidden groups and warms the post and mirror
passes; it links 86 programs where 282 compiled before the hitch pass. Islands, reefs, kelp and land proxies all build in
slices inside a frame budget and unload behind the boat. `tests/perf/hitch-path.mjs --check` fails a run if any program
compiles after the card.

**Risks, open today.**
- About 13 programs still compile in play, mostly at Set sail (the player, the boat and their shadow variants), then Palm
  Ring and Gullhaven (BACKLOG). A fix is on the GitHub branch wip/p9-setsail (wave 0) and waits on Colin's MacBook
  measurement before it merges.
- Each module's build budget is its own, so on arrival at an island several builders can each spend their share in the
  same frame. BACKLOG asks for one shared per-frame build budget.
- Garbage: `avoid.js` threats(), the sea-life burst at New game, and the save's JSON.stringify (section 7).
- Load time from a cold start has not been measured on real hardware: about 290 module files are fetched one by one.

**Options.**
| Option | Rough cost |
|---|---|
| Merge wip/p9-setsail once the MacBook run is clean | done, waits on Colin |
| One shared frame-build budget across world.js, corals.js, kelpforest.js, landproxy.js and the town | 1 task |
| Bundle and minify the modules for the desktop build only (esbuild or similar, the browser link unchanged) | 1 task, part of the desktop shell work |
| In the desktop build, keep a persistent profile folder so Chromium's on-disk GPU program cache can speed up second launches (to be confirmed by measuring) | free with the shell |

## 7. Saves

**What holds up.** One versioned object, a migrate step that refuses saves from a newer build rather than corrupting
them, Creative games kept apart, an autosave every minute of play and a "Saved" toast.

**Risks.**
- 139 calls in 54 files run `state.save()`, and each one stringifies the whole game on the main thread; BACKLOG already
  links the autosave's JSON.stringify to hitches.
- A failed save returns `false` and nothing tells the player (the only sign is a missing "Saved" toast). localStorage is
  limited (often about 5 MB per origin) and photo thumbnails share that space.
- Browsers can clear localStorage. In a desktop shell the page has a different origin from the web link, so a save does
  not move between the two, and Steam Cloud cannot sync localStorage.
- `migrate()` merges defaults over old fields; there is no step-by-step migration ladder for renamed or reshaped fields,
  and no backup copy.

**Option (recommended).** A small storage layer (`save-store.js`) under state.js with three backends: localStorage for
the web link, files through the shell for the desktop build, the fake for tests. Write saves as files in the user's save
folder, keep the last 3 as backups, debounce event saves to at most one every few seconds, tell the player when a save
fails, and add a version ladder for future changes. Steam Auto-Cloud can then sync the save folder by configuration alone.
Rough cost: 2 tasks. "Own worlds and visits" (design note docs/drafts/phase9-own-worlds.md, waiting for Colin's yes)
puts a visitor's own place aside during a visit; that record should live on the same layer.

**Built (14 December 2026, wip/p9-saves).** save-store.js with the localStorage and file backends (the test fake is a
fake bridge in tests/desktop/saves.mjs), files with 3 backups in the desktop app, disk writes batched to one per 1.5 s,
a plain-words message when a save fails, save on close, and the Steam Auto-Cloud settings in DESKTOP.md. Not done yet:
state.save() still stringifies the whole game on every call (the batching saves disk writes, not that work), and there
is still no step-by-step version ladder.

## 8. Co-op networking

**What holds up.** net.js is a clean contract (host, join by code, presence, acknowledged requests to the host, clock
offset, liveness) and net-transport.js is the only file that knows the transport. The crew, stations, gear and seaway
tests run it over a local fake with simulated lag and loss.

**Risks.**
- **Co-op works only inside claude.ai.** The real transport is the artifact `room` capability. On the game's own website,
  in a desktop build or on Steam there is no transport, and the game quietly plays solo.
- Presence is the only channel: each player's whole state is resent, capped at about 3 KiB of the 4 KiB limit, at about
  18 Hz. That is enough for 4 players sailing and fishing today, and the own worlds note keeps that model (it adds about
  40 bytes), but every later shared feature has to fit the same budget.
- Co-op between real players on the published link has never been tested (BACKLOG, ROADMAP).

**Options.**
| Option | What it means | Rough cost |
|---|---|---|
| A. Steam transport (recommended for Steam) | A third backend in net-transport.js using Steam lobbies and peer-to-peer messages through the Steamworks bindings; invites through the Steam friends list instead of a code; Steam relays traffic, so no server to run | 2 to 3 tasks, after the desktop shell |
| B. WebRTC with a small signalling server | Co-op on the web link outside claude.ai; a server to host and pay for, plus a relay for players behind strict routers | 3 tasks plus hosting |
| C. Keep the claude.ai room for the web link | The browser demo keeps co-op as today | none |

A plus C covers Steam and the demo link. With A, messages are no longer limited to presence, which gives later co-op
features room (the own worlds note already names a version check at join as a Steam-time fix).

Status (14 December 2026): option A is built in the desktop app (wip/p9-steamcoop): Steam lobbies, friend invites and
Steam P2P messages through steamworks.js, as a third backend in net-transport.js. The web link keeps the claude.ai room.
See docs/DESKTOP.md, "Co-op on Steam".

## 9. Desktop packaging for Steam

Nothing exists yet: no shell, no Steamworks code, no build script.

| Shell | For | Against |
|---|---|---|
| **Electron (recommended)** | Ships its own Chromium, so the game renders exactly as in Chrome on every machine, WebGL and WebGPU both available; mature Steamworks bindings (steamworks.js) with achievements, cloud, lobbies, networking and an overlay switch for Electron; Windows, Mac and Linux builds | Roughly 150 to 200 MB installed; the Steam overlay inside Electron needs care (to prove in the spike) |
| Tauri | Small download | Uses the system web view: WebKit on Mac and Linux, so rendering and performance differ by machine; weaker Steam overlay support |
| NW.js | Similar to Electron | Fewer current Steamworks bindings |

What the Steam build needs, beyond the shell: loading the ES modules from a custom app protocol (file:// blocks module
scripts), saves as files (section 7), Steam achievements mapped from achievements.js, the co-op transport (section 8),
Steam Input working with controller support (being built by the wave 3 controls task; there is no gamepad code on main
yet, so its finish is part of the Steam path), and a Steam Deck pass (1280 by 800, readable text, controller only) if
the Deck is a target. Mac builds also need signing and notarisation with an Apple developer account, which has a yearly fee.

Electron GPU risks to check in the spike: Chromium's GPU blocklist can drop an old or odd driver to software drawing
without telling anyone (the game should detect it and say so); laptops with two GPUs may start on the integrated one
(the shell can ask for the high-performance GPU); and frame pacing and vsync differ from the browser.

Steam's own side (check the Steamworks documentation at the time): a Steam Direct fee per game (it has been US$100,
paid back after the game earns a set amount), partner onboarding with tax and bank forms, a waiting period after paying
before release, a "coming soon" store page for a set time before launch, and Valve's review of the store page and the
build. These take weeks, so start them before the Phase 10 build is ready.

Rough cost: a shell spike against Steam's public test app (achievement, the cloud file calls, overlay, a two-machine
lobby) 1 to 2 tasks; Auto-Cloud for the save folder can only be proved once the game has its own Steam app; the full
Steam build with achievements and packaging scripts 2 to 3 more.

## 10. Build and test tooling

**What holds up.** The no-build setup keeps the demo link simple. Tests are many, cover the standing rules, and run
without a web server. Software WebGL (SwiftShader) means browser tests do not need a GPU.

**Risks.**
- No package.json or lockfile: the Playwright and Node versions are whatever the machine has.
- No CI. The Duet cloud tasks that now build the game have no browser (the earlier Claude Code machine did, shared and
  heavily loaded), so every browser check (perf budgets, console errors, co-op, shots) waits for
  Colin's PC; the home list grows with every merge, and main can break between his runs.
- The full demo-check is long and runs one check at a time.

**Options.**
| Option | Rough cost |
|---|---|
| package.json with pinned Playwright and a lockfile; one `npm test` for the node checks | under 1 task |
| GitHub Actions: node checks on every push, and demo-check (headless Chromium with SwiftShader) on main nightly or on request. Before it can gate anything: demo-check still judges triangles at 1.5 M (tests/demo-check.mjs `LIMITS`) against the 1.7 M budget, so the brig and barque views would fail it; a few tests already fail on main (BACKLOG "Test fixes"); and no complete run is on record (TESTING.md, 25 to 40 minutes a run). Private repositories get a free monthly allowance of Actions minutes, enough for a few dozen full runs; past it, minutes are billed | 2 to 3 tasks, plus the minutes |
| A desktop build script (bundle, Electron package, Steam upload config) | part of section 9 |

Real frame rates and the 4K run still need a real GPU; CI only removes the correctness checks from Colin's list.

## 11. The huge world (Phase 11 on)

**What holds up.** The world already streams: islands are generated, sliced, loaded and unloaded by distance, and
scenery is chunked. Far regions are reached by long voyages, so each region can be its own atlas loaded on arrival, with
only one region in memory.

**Risks.**
- Positions are absolute world metres in 32-bit floats on the GPU. Within the 16 km home sea that is fine;
  regions placed tens of kilometres out would need a moving origin (shift the world so the boat stays near zero).
- View distance is the 2,000 m far plane plus land proxies and far shadows; longer views multiply draw calls (section 4).
- Fish crowds and steering run on the main thread; the reef fish already budget about 1,800 instances. Big schools in the
  far coral chain are the place where WebGPU compute or a Web Worker would pay off.
- Four players spread across a region means four streaming focuses on the host.

**Options.** A region loader and moving origin (2 to 3 tasks, before the first region); fish steering in a Web Worker
(2 tasks) or on the GPU after a WebGPU move; a per-region budget table in views.mjs.

## 12. A full engine instead

| | Stay on three.js (WebGL now) | Godot 4 | Unity | Unreal 5 |
|---|---|---|---|---|
| Rewrite | none | all 121,700 lines, every shader, every test | same | same, in C++ or Blueprints |
| Sailing feel | kept (trace stays IDENTICAL) | rebuilt and retuned by eye | same | same |
| Browser link | kept | web export possible, heavy | web build possible, heavy | none |
| Gains | none new | editor, streaming, profiler, consoles later | large asset store, consoles | top-end graphics, world partition streaming |
| Rough cost | none | many months of waves | many months | many months, steeper |

A port would stop new content for months right before early access and throw away the measured feel. It makes sense only
if Phase 11 measurements show the web stack cannot carry a region, and then as a decision of its own, with licence terms
checked at the time.

## 13. Measurements owed on Colin's PC

These need a real browser and GPU and are not run here:

1. The set-sail stutter: `node --import ./tests/zone/on-index.mjs tests/perf/hitch-path.mjs --check` on wip/p9-setsail,
   then play New game to Set sail on the MacBook with the FPS panel open (1% low should rise above 45).
2. The frame on real hardware, Medium and High, on the MacBook and the desktop, at the home harbour helm with the brig,
   Gullhaven harbour, home reef dive and mid-sea: average and 1% low from the graphics panel.
3. The desktop at 4K, High, the same four places.
4. Save size: in the browser console, `localStorage.getItem('tidewright.save.v1').length` on a long save.
5. Cold start: time from opening the page to the title screen, first visit and second visit.
6. A weak machine, to set a minimum spec: an integrated-GPU Windows laptop on Low and Medium at 1080p and 720p, and a
   Steam Deck (or a borrowed one) if the Deck is a target. Nothing below the MacBook has been measured.
7. Co-op between two real machines on the published link (host on one, join with the code on the other).
8. Later, for the WebGPU decision: a spike page (not the game) on the current three.js with two scenes, each drawn once
   with the WebGL renderer and once with WebGPU, on the MacBook and the desktop: (a) 400, 800 and 1,600 separate meshes,
   the game's real limit; (b) the open sea, one island and 2,000, 5,000 and 10,000 fish. It answers whether WebGPU buys
   real headroom before anyone ports the game's shaders.

## 14. Recommendation

1. **Engine:** stay on three.js and WebGL r160 through early access. Do not port to WebGPU or a full engine now.
2. **Before Phase 10, in this order:** the Electron and Steamworks spike; saves as files with Steam Cloud; draw-call
   headroom (batching and cheaper shadow casters); the Steam co-op transport; the shared build budget; package.json and CI.
   Roughly 14 to 20 tasks, about two to three waves, plus finishing controller support, and the Steam paperwork started
   early because it takes weeks.
3. **For Phase 11:** run the WebGPU spike (section 13, item 8). Port to TSL only if it shows a clear gain on the MacBook; add
   the region loader and moving origin either way.

## 15. Decisions (Colin, 14 December 2026)

1. **Engine for early access:** stay on the three.js web code, in a desktop app. No port now.
2. **Desktop shell:** Electron (Colin left the choice to the recommendation).
3. **Platforms at launch:** Windows only for now. Steam Deck and Mac are left for later; the minimum spec still waits on a
   weak-machine run (section 13, item 6).
4. **Co-op on Steam:** Steam lobbies and friend invites only. No paid co-op server for the web link; the browser demo
   keeps the claude.ai room.
5. **Automatic tests on GitHub Actions:** no, for now. Browser checks stay on Colin's PC, and package.json with pinned
   tools is still worth doing without CI.
6. **WebGPU spike:** after early access.

What this changes in section 14: the work before Phase 10 drops CI and any web co-op server, and the shell targets Windows
first.
