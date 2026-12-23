# Testing: `node tests/demo-check.mjs`

One command that runs every standing rule from `docs/VISION.md` ("Every demo checks ...") plus the main feature suites,
prints one table, and exits 1 if anything fails. It fixes nothing: a failing check is reported as found.

```
node tests/demo-check.mjs                 full run: 51 checks, 8 of them in --quick
node tests/demo-check.mjs --quick         standing rules only (trace, eloop x2, clip, perf, co-op host/guest, gear) plus HUD
node tests/demo-check.mjs --only=clip     only checks whose name contains the text (comma list allowed)
node tests/demo-check.mjs --list          show the checks and the exact command of each
node tests/demo-check.mjs --log-dir=DIR   keep the full output of each check in DIR (default: a new folder in the OS temp dir)
```

Run it from the repo root. No web server is needed: the checks use the routing hook
(`node --import ./tests/zone/on-index.mjs`), which serves the repo to Playwright. Checks run one at a time, each as a child
process with its own timeout (the whole process group is killed on timeout), because the machine is shared and short of memory.

## What it runs

| Standing rule | Check | Command | Passes when |
|---|---|---|---|
| Sailing feel | sailing feel (trace) | `tests/ship/trace.mjs new --no-gust` | prints `IDENTICAL` (calm sail with the cat's-paws off matches the old code bit for bit) |
| Zero console errors | core loop (eloop), and eloop muted | `tests/zone/eloop.mjs` (muted: `PAGE=index.html?mute=1`) | prints `no console errors` and no `error:` line |
| Boat clipping | boat clipping (clip) | `tests/ship/clip.mjs 0,1,2,3,4,5 --quick` | prints `no clashes` and 0 errors |
| Boat clipping | boat clipping (turns, fine) | `tests/ship/big-clip-node.mjs 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15 --turns --fine` | prints `no clashes`: every boat (tier 15 is the fjord boat) through a tack and a gybe, both ways, full and reefed, every 2.5 % of the turn (node only, about 16 minutes; full mode only) |
| Performance budget | perf budget | `tests/perf/views.mjs demo-check` | every view is at most 1.7 M triangles and at most 400 draw calls, no console errors |
| Performance budget | perf budget (yard 3, 4 and 5 full) | `tests/perf/views.mjs demo-check-yard3full --query=yard=3full` (and `yard=4full`, `yard=5full`) | same limits (full mode only) |
| Performance budget | perf budget (regions) | `tests/perf/views.mjs demo-check-regions --regions` | the open sea at noon and dusk, the proving ground at arrival, at Tern Cay and at Grey Skerry, the far coral chain's eight views and the cold north's fifteen: within 1.7 M triangles and 400 calls and each region's own budget (open 0.85 M / 160 calls, test 0.85 M / 210, coral 1.2 M / 300, north 1.3 M / 320); every coral and north view must be measured (full mode only) |
| Performance budget | perf memory (five crossings) | `tests/perf/region-memory.mjs` | five trips through home, the open sea, the proving ground, the far coral chain and the cold north, then the day leg: geometries, textures, programs and JS heap back near the first return home, no growth, `ALL PASS` (full mode only) |
| Far regions | voyage to the far coral chain | `tests/region/voyage-coral.mjs` | `ALL PASS` and `no console errors` (full mode only) |
| Far regions | region gate in the far coral chain | `tests/region/coral-gate.mjs` | `ALL PASS` (full mode only) |
| Far regions | voyage to the cold north and back | `tests/region/voyage-north.mjs` | `ALL PASS` and `no console errors`: Tam's rumour, the waypoint on Ravenhithe, a watch there, landfall, the way home and landfall at home (full mode only) |
| Far regions | region gate in the cold north | `tests/region/north-gate.mjs` | `ALL PASS` and `no console errors`: no home-bound or coral module answers at any place in the north (full mode only) |
| Every system | the full run (one save through every system) | `tests/p14/fullrun.mjs` | `ALL PASS`: a new game, the first hour, the Key, Gullhaven, the cold north and home again, a friend joining, quit and Continue, with no console error in any step (full mode only) |
| Co-op | host and guest | `tests/water/coop-routed.mjs` | `no console errors` |
| Co-op | shipyard boat | `tests/yard/coop.mjs` | no FAIL rows, `no console errors` |
| Co-op | gear | `tests/coop/gear.mjs` | `ALL PASS` |
| Co-op | a friend's float and stringer | `tests/coop/float-stringer.mjs` | `ALL PASS` |

Feature suites (full mode): water horizon, water seam, water seabed lines (the Anchor field off Gullhaven is faint from the helm, still seen from above it), water refraction (the seabed seen through the sea keeps its detail; post.refract = false turns it off), stars, star navigation, dive gun, dive spear (main), dive light,
anim bend, anim game, shark rules, HUD, audio music, audio settings, audio render in six parts (`--part=` because of memory:
dive,sharks / encounters,landmarks,weather / island-life / fishing,spear,ship / master / sfx), yard fleet, holdwear, func, ui and smoke, the cabins walk, every boat's oars and sweeps clear of her houses and rigging through the stroke, while shipping and stowed, at the loom's real thickness (tests/row/clear.mjs); `ROWUP=voyage` (the voyage gear at its best) or `ROWUP=all` (every part at its best) runs it with parts fitted, and the mangrove canals with every boat.
Not run on purpose, because they only write screenshots or JSON, or diagnose a load failure, and give no verdict:
`tests/yard/shots.mjs`, `shots5.mjs`, `loaderr.mjs`, `polars.mjs`, and `tests/row/stroke-shots.mjs` (rowing frame by frame, day and night).

The cat's-paws (gusts.js) change the calm sail on purpose, so plain `tests/ship/trace.mjs new` is not IDENTICAL. Sloop, the
150 s script, with the fair breeze's own paws against the old trace: auto trim, strongest paw felt +20% wind, largest
differences heel 0.053 rad, speed 0.64 m/s, heading 0.145 rad, end position 8.9 m apart, mean speed 3.005 > 3.000 m/s;
upgraded sails, paw +24%, heel 0.139 rad, speed 0.55 m/s, mean speed 4.019 > 4.082 m/s, mean heel 0.179 > 0.193 rad; manual
sheet, paw +2%, heel 0.019 rad, speed 0.09 m/s. `node tests/ship/seaway-check.mjs calm` prints these; docs/BOATS.md section 7
has the rest of the seaway numbers. Rough-water checks: `node tests/ship/seaway-check.mjs` (node, all six boats, several minutes) and
`node tests/ship/coop-seaway.mjs` (co-op: the guest sees the host's waves and cat's-paws).

## Co-op crew tests (`tests/crew/`)

Run each with the routing hook, one at a time: `node --import ./tests/zone/on-index.mjs tests/crew/<name>.mjs`. They are not part of
`demo-check.mjs` yet (a check passes when no line starts with `FAIL` and the console-error line reads 0).

| Test | What it checks |
|---|---|
| `stations.mjs [sync\|stations\|fish\|all]` | Real net.js over the local room. `sync`: every sail's sheet, boom, reef and swing on a guest follow the host (delay fitted again each second within 100 ms, then 15 mrad on sheets, 30 mrad on booms; every reef equal). `stations`: the guest takes the helm, the foresail, headsails, lookout (Q calls) and stern rod, G picks a sail at the helm, nobody doubles up, an old client (the game as on main before the crew work, `OLD_REV` overrides) joins and works the sails, presence under 3 KiB. `fish`: a fish really hooked through fishing.js at the stern rod is heard by the other player, both ways. |
| `ships.mjs` | Real net.js over the local room, on the brigantine and the four-masted barque: the guest is offered a station at every mast (the barque's fore is `m3`), every sail group's sheet and reef follow the host, the guest's W and R at the forward mast work the host's sail. `ALL PASS`. |
| `coop.mjs`, `realnet.mjs` | Sailing in co-op: guest position and heading error against the host, on the fake net and through net.js with lag. They load `index-crew.html` (index.html with tests/crew/fakenet.js wired in), which is not in the repository, so they stop at the first page load. |
| `deck.mjs`, `ashore.mjs` | Walking the deck, stepping ashore and boarding again (printed, no verdict: read the lines and `console errors: 0`). |
| `solo-trace.mjs <page> <out.json>` | Solo sailing script: run on main and on the branch and `cmp` the two JSON files (identical on crew2). |
| `shots5.mjs`, `shots.mjs`, `closeup.mjs` | Screenshots only. `TIER=1\|2\|3 [STN=helm,head,...] shots5.mjs` writes a guest at each station, as the guest sees it and as the host draws it, into `p4shots/crew5/`. |

## The ship's pet (`tests/pet/`)

`node --import ./tests/zone/on-index.mjs tests/pet/pet.mjs [--quick]` prints `PASS` or `FAIL` per check and exits 1 on a failure: buying and naming (also the
market tab typed by hand and the pet's own E prompt), the cat and the parrot on the deck of every boat tier (0 to 5) for 2 minutes of sailing in a squall with heel
(`--quick`: 40 s), a landed fish, feeding, petting, mood, birds, rain, dolphins and thunder, save and load (an old save, a broken record), and co-op (a guest sees the
host's pet). `tests/pet/shots.mjs [scene,...]` writes screenshots to `p4shots/pet/`; `tests/pet/viewer-shots.mjs [cat|parrot|fly]` draws the models in every pose
without the game (fast; `tests/pet/viewer.html`). Not in `demo-check.mjs` yet.

## Photo mode (`tests/photo/mode-rules.mjs`)

`node --import ./tests/zone/on-index.mjs tests/photo/mode-rules.mjs` (fast, no browser): photomode-rules.js (moving, the reach and the
ground, the sliders, the blur, autofocus, the still sea, co-op, the file name, old saves), then photomode.js on a stand-in page: F2
opens and Esc closes it, the keys it holds back and lets through, flying under water, the panel's settings, the last pass and the
saved picture, the pause menu button, and the hooks in index.html, post.js and the keys.

## Wildlife: camera, rescue, care pen, aquarium (`tests/wildlife/`)

`node --import ./tests/zone/on-index.mjs tests/wildlife/node.mjs` (fast, no browser): the photo score, behaviour and pay, the research lines, the rescue
kinds and log, the care timer, cleaning a saved `state.g.wild`, the aquarium's visitors and the pet's saved record and lines.
`node --import ./tests/zone/on-index.mjs tests/wildlife/play.mjs [shots]` (about 2 minutes) drives the game: buying the camera, photographing a fish under
water, freeing a turtle from a net at the helm, a pelican carried to the care pen and released, a seal that needs the carer, the aquarium, the pet reacting to a
catch, the journal pages, save, load and a new game. `shots` writes screenshots to `p4shots/wildlife/`. Not in `demo-check.mjs` yet.
`node --import ./tests/zone/on-index.mjs tests/sealpen/sealpen-node.mjs [--verbose]` (no browser, about a minute: it loads Stillwater Rock): the seal pen
on Stillwater Rock (Phase 9): its place on the game's own ground, which carer a rescue needs, old saves, the model, a young seal rescued there end to end on a
stand-in game (also from a save mid-rescue and before the island has loaded) and the co-op view of the host's two pens.

Part tiers and customising (in demo-check full mode as "part tiers (node)", "refit every part (node)", "yard part tiers and looks" and "yard panel, every boat"; desktop width only):
`node --import ./tests/zone/on-index.mjs tests/yard/custom.mjs` (what each best part does, looks, the panel), `tests/yard/panel-all.mjs`
(every boat class including the dinghy and the skiff, which only get the parts made for them: each tier of each part and each look changes the model, the panel fits at basic, good and best, a save and reload
brings everything back; screenshots in `p4shots/panel/`), `tests/yard/shots-custom.mjs [filter,filter]` (model screenshots in
`p4shots/custom/`), `tests/yard/custom-node.mjs` and `tests/ship/refit-node.mjs` (node only). `tests/ship/clip.mjs 0,1,2,3 --quick --look=finish:1,cloth:2,rope:3,boot:2`
checks the clash rules with the looks on.

Sails drawn as one mesh (ship.js makeSailBatch): `node --import ./tests/zone/on-index.mjs tests/ship/sailbatch-node.mjs` (node only, about
10 seconds): on every boat with more than one sail, one batch holds them all, no sail is drawn itself, and each sail's cloth is copied
into the batch where the sail would be drawn, with its sails up, reefed (with and without the reef points) and lowered.

## Animal avoidance tests (`tests/avoid/`)

avoid.js moves drawn animals off one another, the boats, the anchor chain and the sea floor. Its rule is that a drawn animal is
never deeper into anything than its own script put it. Browser tests run with the routing hook, one at a time.

| Test | What it checks |
|---|---|
| `node --import ./tests/avoid/register.mjs tests/avoid/safe.mjs` | Node, no browser: synthetic scenes (a boat sailing at animals, a whale by a rising floor, dolphins round the chain, a crowd). Every drawn animal against its script pose for hull, chain, floor, surface and every pair; `ALL PASS` |
| `node --import ./tests/avoid/register.mjs tests/avoid/bench.mjs [frames] [fish]` | Node CPU cost of `avoid.update` in a dense synthetic scene (median, p95, p99) and its floor lookups per frame. `GROUND_US=2` makes each lookup cost about what the game's `world.groundAt` does; `WHERE=1` counts them by line |
| `measure.mjs <label> [scenes] [off]` | The avoid scenes (anchored whale, whale shark, buoy orbit, pod, dolphins, bow riders, sailing at a whale, mantas, sharks, school): worst overlap per category into `p4shots/avoid/<label>.json`. `PAIRED=1` also writes `<label>-raw.json`, the same frames at the scripts' own poses |
| `node tests/avoid/compare.mjs <off> <on>` | The before and after table, and the row "worse with avoid on than off by more than 0.05 m in any category" (exit 1 if yes) |
| `cost.mjs` | Browser: avoid's own time per frame over 700 frames at the home start and diving the home reef (median, p95); on a build without avoid.js it reads 0 and the whole step is the comparison |
| `lifehull.mjs [anchored,bow,sail] [secs]` | Avoid off: the life system's own scripts (sealife.js) never put a body inside the player's hull, at anchor, riding her bow at 4.5 m/s or sailing and turning at 5 m/s, tiers 3 and 1; also prints how far ahead of her stem the bow riders swim and how often a body had to be slid out of her; `ALL PASS` |
| `prof.mjs` | Browser: the floor and sea lookups avoid.js makes per frame at the helm, by line |
| `cpuprof.mjs [helm\|reef] [frames]` | Browser CPU profile of the game step: self time per function, with avoid.js's share |
| `shots.mjs on whale-boat,dolphins,bow,whale-under,bow-under` | Screenshots into `p4shots/avoid/`; `whale-under` and `bow-under` are a diver's view of her hull with a whale or a bow-riding pod passing it |
| `hits.mjs`, `spawn.mjs` | Spear, hook and sonar hits (sealife.fishNear and critters.spearNear) are where the animal is drawn; life-system whales are not spawned inside one another |

## The guided first hour (`tests/firsthour/`)

| File | Kind | What it shows |
|---|---|---|
| `rules.mjs` | node (`--import ./tests/zone/on-index.mjs`) | keys from the live Controls table, prompts under 12 words in sentence case, actions done early, skip and finish ending alike, the gifts once |
| `steps-node.mjs` | node (`--import ./tests/avoid/register.mjs`) | every step through the real createFirstHour with plain objects: waits on a near miss, moves on, says its line once |
| `quiet-node.mjs` | node (`--import ./tests/zone/on-index.mjs`) | the shared guided flag (hour-flag.js): while it is up no rescue, rogue wave or waterspout starts and the shallow warning comes once per step; they start again after; encounters, events and contests are checked at their gate |
| `guided.mjs` | browser | the offer card and the first step with real clicks and keys |
| `skip.mjs` | browser | "I know my way around": the gifts, no coins, no hint |
| `steps.mjs` | browser, long | all fifteen steps with the game's keys; long sails are placed as tests/dock/dock.mjs does |
| `play.mjs` | browser, long | a play-through from New game to the first sale, played from what a player sees (the wind, the sail hint, the float, the prompt line); prints each step's prompt with game and wall seconds, writes `record.json` and one picture per step to the folder given (`TW_NO_SHOTS=1` for timings only). The bite wait is shortened with `fishing.debug.fastBite` unless `TW_REAL_BITE=1`; if its helmsman cannot bring her alongside the jetty it says FAIL and places her, so the sale is still checked. |

## Module check (`tests/lint/modules-lint.mjs`)

Run by `node tests/lint/tests-lint.mjs` on a full run (about half a second), or alone with `node --experimental-vm-modules --no-warnings tests/lint/modules-lint.mjs [files]`. It parses every game `.js` file (outside `tests/`, `vendor/`) and every inline `<script type="module">` in the `.html` pages with the engine's module parser, without running them. It also fails on a duplicate property name in any object literal (plain, shorthand, method, a doubled getter or setter; a get and set pair and computed keys are fine), which the engine silently resolves by keeping the last one. That check uses the acorn bundled inside node (`--expose-internals`; the script re-runs itself with it), so there is no dependency to install. `desktop/build` (a staged copy) is not scanned. It fails on a syntax error and on any name imported or declared twice at the top level (the merge that doubled `import { REGION }` in `index.html`), and prints `file:line  message` naming the duplicate.

## Lint for the tests themselves (`tests/lint/tests-lint.mjs`)

`node tests/lint/tests-lint.mjs` (node only, no browser, no hook, about a second) scans every `.mjs` and `.js` file under `tests/` for the patterns that hide a real failure, prints `file:line  rule  text` for each, and exits 1 if there is any. Run it before committing a test. It also checks itself against small samples on every run.

| Rule | Finds | Why it matters |
|---|---|---|
| `swallowed-code` | a trailing `//` comment or a `/* */` block that holds statements (`; await ...`, `; ok(...)`, `await x(...)`) | the code after `//` never runs: a wait that sat in a comment once made a co-op check run too early |
| `disabled-check` | a comment that is only a check call, like `// ok('name', cond)` | a check switched off by hand |
| `always-true` | `ok('name', true)`, `ok(true, ...)`, `x \|\| true`, `.length >= 0` | a check that cannot fail |
| `no-exit-code` | a file that prints `FAIL` rows but never sets `process.exitCode`, calls `process.exit`, or throws | it exits 0 when it fails, so a script or CI reads it as a pass |
| `tight-wait` | `waitForTimeout(n)` under 150 ms next to a check, outside a pacing loop | too short on the shared machine, and a wait before "nothing happens" proves nothing |

Deliberate cases are allowed in two ways: a comment on the same line, `// lint-allow <rule>: why`, or an entry in `ALLOW` at the top of the lint (`'tests/path/file.mjs': { 'rule': 'why' }`, the reason is required). Property loops that report `ok(false, ...)` on the first violation and then print one closing pass row use the line comment. The lint is not part of `demo-check.mjs` yet; a pass prints `PASS tests-lint: N files, no findings`.

## How a check is judged

Exit codes alone are not trusted: several tests print failures and exit 0 (`dive/spear-main`, `yard/func`, `yard/ui`,
`zone/eloop`, the co-op runs), and `spear-main` prints `ALL PASS` without ever setting an exit code. A check passes only if ALL hold:

1. exit code 0 and no timeout;
2. no output line starting with `FAIL`;
3. the test's own pass marker is present (`ALL PASS`, `ALL PASSED`, `IDENTICAL`, `no clashes`, `no console errors`, `hud: ALL PASSED`,
   `horizon: all scenes pass`, `seam: all checks pass`, shark's lower-case `all passed`, `console errors: 0`);
4. no console errors reported in any of the spellings the tests use;
5. for the perf checks, the numbers in the JSON are inside the budget.

A crash is its own reason: `Target crashed` / `Target page, context or browser has been closed` is reported as
**page crashed (likely out of memory)**, not as a timeout.

## Reading the output

```
 check                | result | key number                       | time
 sailing feel (trace) | PASS   | IDENTICAL, every sample matches  | 24.7s
```

- `result` is PASS or FAIL. `key number` is the headline figure for a pass (views and the worst triangle count for perf, clashes for clip,
  pass-line count for suites) and the first problem for a fail.
- Below the table, a FAILURES section lists every problem and the matching output lines. The complete output of every check is in the log
  folder printed on the first line, one file per check (`NN-<name>.log`, with the exact command, exit code and time at the top).
- Exit code 0 means all selected checks passed.

## How long it takes, and what the last run showed

No complete run exists yet. The machine was shared and heavily loaded (load average about 50, 13 of 16 GB in use, 100+ browsers from
other agents), so the checks were run in three sessions, one check at a time. Times are upper bounds; expect a fraction on a quiet machine.

| Check | Result | Time | Note |
|---|---|---|---|
| sailing feel (trace) | PASS | 25 s | IDENTICAL |
| core loop (eloop) | FAIL | 12 min | finishes all steps, then logs `error: The AudioContext encountered an error from the audio device or the WebAudio renderer.` (an earlier run died with "page closed", likely out of memory) |
| core loop, muted (eloop) | PASS | 15 min | so the console error comes from the shared audio |
| boat clipping | PASS | 8 min 53 s | no clashes, tiers 0 to 3 |
| perf budget | FAIL | 17 min 38 s | page crashed (`Target crashed`) at view 14; views 1 to 13 were inside the limits (highest 1.24 M triangles, 338 calls); the JSON is only written at the end so no budget numbers were saved |
| perf budget (yard 3 full) | PASS | 23 min 34 s | |
| co-op host and guest | PASS | 4 min 20 s | |
| co-op shipyard boat | PASS | 4 min 10 s | |
| co-op gear | PASS | 5 min 14 s | |
| water horizon | FAIL | 15 min (timeout) | 4 of 7 scenes passed (sunset, sunset-deep, dawn, noon) before the timeout |
| water seam | FAIL | 5 min 15 s | `page.screenshot: Timeout 30000ms exceeded` (machine overloaded) |
| stars | FAIL | 8 min 5 s | `page.waitForFunction: Timeout 180000ms exceeded` in `tests/stars/lib.mjs` while the game started (overloaded; starnav passes through the same hook) |
| star navigation | PASS | 6 min 23 s | |
| dive gun | FAIL | 5 min 59 s | 3 PASS lines, then `page.screenshot: Timeout 30000ms exceeded` |
| dive spear (main) | PASS | 5 min 31 s | |
| dive light | FAIL | 15 min (timeout) | |
| anim bend | PASS | 20 s | |
| anim game | PASS | 2 min 3 s | |
| shark rules | PASS | 2 min 31 s | |
| HUD | PASS | 3 min 57 s | |
| audio music | PASS | 41 s | numbers only, a person must still listen |
| audio settings | PASS | 31 s | |
| audio render, 6 parts | PASS x6 | 19 to 28 s each | dive,sharks / encounters,landmarks,weather / island-life / fishing,spear,ship / master / sfx |
| yard fleet | PASS | 31 s | |
| yard holdwear | PASS | 29 s | |
| yard func | PASS | 1 min 34 s | |
| yard ui | PASS | 2 min 29 s | |
| yard smoke | PASS | 29 s | 8 of 8 tier runs, max 14404 triangles |

The audio, yard and anim checks ran in 20 s to 3 min once the machine was quieter; the long times above were load.

None of the FAILs above except the eloop audio error is a confirmed game defect: the rest are timeouts or browser crashes under load,
and each should be re-run on a quieter machine (`--only=<name>`) before it is read as a regression. Timeouts in the script are generous
(15 min default; 20 for eloop and audio, 30 for perf, 40 for clip) but Playwright's own 30 s screenshot limit inside the tests is not
under this script's control. A browser step that times out is reported as `browser step timed out ... machine overloaded?`.
Estimated `--quick` time on a loaded machine is about an hour, the full run several hours.

Some test files were being changed by other agents during these runs; failures are reported as found.

## Travel and outposts tests (`tests/travel/`)

| Test | What it checks |
|---|---|
| `node tests/travel/rules.mjs` | Node: route recording (landing to landing, a jump or a drift is no route, best time kept), skipper and fast-travel prices and rules, the hands' share, the crew roster shared with agent people, outpost build steps and materials, and state.g.travel / state.g.outposts through a real save and load; `ALL PASS` |
| `node tests/travel/autopilot.mjs` | Node: the real boat (ocean.js) steered by travel.js's `vaneRudder` (the wind vane's tiller) and `handHelm` (a hired helmsman): holds the wind angle, follows a shift, the course keeper holds a compass course, the vane hangs slack in no wind, a helmsman stops her short of a shoal; `ALL PASS` |
| `node --import ./tests/zone/on-index.mjs tests/travel/outpost-fast.mjs [shotDir]` | Browser: builds an outpost (jetty, hut, beacon) through the travel panel, sleeps aboard only at anchor, fast-travels from home to the outpost, a skipper takes you home on a sailed route, hires a hand; `ALL PASS` and no console errors |

## The trading ships (`tests/traders/`)

Phase 7, `traders.js` and `trader-boat.js`. Not part of `demo-check.mjs` yet.

| Test | What it checks |
|---|---|
| `node tests/traders/rules.mjs` | No browser. The tables (eight ships, their boats, rounds, goods, jobs and lines), job pay inside the courier range, the save mended; eight game days of the fleet (every port called at, never within 100 m of an island, no two ships touching, the helm's turn rate kept); a boat lying dead ahead is passed clear; a hail heaves her to; a bank outside the island circles is sounded and rounded; a guest's fleet follows the host's messages within 4 m in under 300 bytes; each far model is two meshes (hull and sails in one, lights) under 1,500 triangles. Prints `ALL PASS`. |
| `node tests/traders/swing-node.mjs` | No browser. The town ketch and the far ship draw hull and swinging sails as one mesh (trader-boat.js swingBatch, swingSync): on every wind, on both tacks, hidden and shown again, each sail's points and normals in the batch are where its pivot puts them, each triangle faces as three would face it on a mirrored pivot, the bounding sphere holds every point, a sync with nothing moved uploads nothing, and nothing aims at the batch. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/traders/browser.mjs [--shots]` | The real game: the full model up close with her captain and the far one hidden, the hail prompt at the helm, heave and pitch on the swell, the hull slot and wake, sails down off a port, lamps dark by day and lit at night (far running lights too), the panel, a purchase, the daily stock, a sale, a job taken and paid at its island, the player's bow roller untouched, and four game days of the fleet over the real sea bed (never less than 3 m of water). `--shots` writes `p3shots/traders/`. Prints `ALL PASS` and `no console errors`. |
| `node --import ./tests/zone/on-index.mjs tests/traders/perf.mjs [--detail]` | The budget with ships in view, counted as `tests/perf/views.mjs` counts: mid-sea by day and by night and the Gullhaven harbour approach, each with two full models, a third ship inside the wake range and five far ones, beside the same views with the ships sent away. Exit 1 over 1.7 M triangles or 400 calls. |
| `node --import ./tests/zone/on-index.mjs tests/traders/coop.mjs` | Two pages over the local transport: the guest draws every ship where the host has her (within 6 m at 80 ms of lag), a ship lying off a port lies there for the guest, and a guest's hail heaves her to on the host. |

## Store material and early access (Phase 10)
| Test | What it checks |
|---|---|
| `node --import ./tests/zone/on-index.mjs tests/store/store-node.mjs` | Node only. The "What's new" notes shown once per version, the first-launch preset from frame times, pause on lost focus only when solo, the trailer move table and its smoothness, and the shot list against docs/STEAM-ART.md. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/store/panel-browser.mjs` | One short browser run (about 2 minutes): the panel opens after the title, stops the game, is remembered, is in the pause menu; losing focus pauses solo and not in co-op; the forced benchmark picks a preset. |
| `node --import ./tests/zone/on-index.mjs tests/store/shots.mjs [--only=01,05]` | Screenshots only, no verdict: the store shots into `p10shots/store/`. `FULL=1` for 1920 x 1080 on a PC. Not run on purpose in demo-check. |

## Phase 11 test map (regions, voyages, co-op, saves, perf, ship clip, lint)

Phase 11 adds about forty tests. This is the one place that lists them, by area. "Node" means no browser (a few seconds to a minute,
safe to run at any time); "browser" means one headless Playwright page, which on this shared machine you run one at a time. Times
are the quiet-machine figures the authors measured, or measured again when this map was written (15 December 2026); a loaded machine
can take several times longer. Every command is run from the repo root with `node --import ./tests/zone/on-index.mjs <test>` unless
it says otherwise. The gates for any Phase 11 change are `node tests/lint/tests-lint.mjs`, `node tests/ship/trace.mjs new --no-gust`
(which must print the string `IDENTICAL`; the exit code alone is not enough) and the node tests of the area you touched.

Which of them `demo-check.mjs` runs: the trace, eloop, clip, `perf budget (regions)` and `perf memory (five crossings)` (the last two
in full mode). Everything else below is run by hand.

| Area | Tests | Run by |
|---|---|---|
| Region (the loader, the gate, the moving origin, the module table) | `region/home-same`, `atlas-imports`, `module-table`, `gate`, `test-region`, `origin-trace`, `origin-shot`, `shift-scene`, `shift-sail`, `loader`, `crossing`, `load-place`, `ledger-node`, `town-steps` | by hand |
| Voyage (stand a watch, polars, fronts, stores, landfall, encounters, the chart) | `voyage/polars`, `watch`, `fronts`, `stores`, `landfall`, `encounters`, `chart`, `chart-shot`; `region/voyage-e2e` | by hand |
| Co-op across regions | `coop/wire-frame`, `fleet-node`, `fleet-voyage` | by hand |
| Saves (version 3, a save at sea, the ship's boat) | `saves/migrate-node`, `saves-node`, `load-hold-node`, `shipsboat-node` | by hand |
| Performance (per-region budgets, memory) | `perf/views --regions`, `perf/region-memory` | demo-check, full mode |
| Ship clip (the sweep, the tack phase, the nest) | `ship/clip`, `big-clip-node`, `small-clip-node`, `nest-node` | `clip` in demo-check; `big-clip-node --turns --fine` in demo-check, full mode; the other node ones by hand |
| Lint | `lint/modules-lint`, `lint/tests-lint` | by hand (`tests-lint` runs `modules-lint`) |

### Region (`tests/region/`)

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/region/home-same.mjs` | node | about 1 s | Node only. Region 0 is the home sea unchanged: the package holds the same atlas objects as atlas.js and zones.js, its kinds are the generators index.html loads, region.js answers `zoneAt` like atlas.js on 21025 points and switches and notifies on `setRegion`, and `field.groundAt` on a 64 x 64 grid hashes to the pinned value, from the game's kinds and from the package's kinds. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/atlas-imports.mjs` | node | under 1 s | Node only. Lists every runtime module that imports atlas.js, by class (35 since task 2.5: the 24 generic modules read region.js instead, and regions/home/wrecks.js holds the home wrecks), and fails on a new importer that is not in the module table or a global that is not a named exception, on a generic module that imports atlas.js, or on a generic module the page loads that does not import region.js. |
| `node --import ./tests/zone/on-index.mjs tests/region/module-table.mjs` | node | under 1 s | Node only. Lint: every module the page loads is in `regions/modules.js` with a class, every entry is a real file, and the list of modules that read the Key's anchors is exact. `graph.mjs` in the same folder is the shared import-graph helper, not a test. |
| `node --import ./tests/zone/on-index.mjs tests/region/gate.mjs [--static]` | node, then browser | `--static` instant; the browser part about 1 min | The region gate (regiongate.js, task 2.2). Node part (`--static` runs only this): every home-bound module whose method step(), view() or frame() calls is registered with `homeBound()` in index.html, and every registration names a home-bound module. Browser part (one headless page, about a minute): at home the probes answer (the market's E, the map's places, the Key's obstacles and boxes, `groundAt` and `walkHeight` on the Key, the Key jetty's berth, the Key anchors, a camera solid, an atlas island loaded); in a dummy region set with `setRegion` the game steps and none of them answers, no home-bound method runs, the home islands unload and the home E layers step aside; back home every probe answers as before. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/test-region.mjs` | node | about 1 to 2 s | Node only, about 2 s. The proving ground, `regions/test/` (task 2.4): the package answers the region contract, sits at {98304, -40960} with half 8000, shares nothing with the home atlas and imports no home-bound module itself; each island's shape is finite inside 1.6 r, null outside and small land inside r; the field from the package's seabed and island shapes (createField's blend rule) has no NaN over the whole region, land only at the declared islands and water deeper than 5 m elsewhere, the zones at their depths (drop past 150 m, kelp 8 to 25 m, wrecks 18 to 30 m) and the approaches in 4 to 40 m; both islands build headless through `build` and `buildFar` with no NaN and only materials the home islands already draw; `systems()` installs; region.js switches to the package and back. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/origin-trace.mjs` | node | under 1 min | Node only, under a minute. origin.js: the shift rule (open sea only, past 6144 m, the nearest multiple of 4096), whole steps only, subscribers called. The waves' phase term `w.ph` is exactly +0 at home and heightAt with it matches the global sea within 1e-9 m. Every look-only pattern offset (`uNzO`) is exactly +0 at home, the wrapped noise lattice is plain twNoise across the home sea, and every pattern reads the same at a global place after a shift. The cat's-paws are hashed by global place (the same field after a shift) and the water's window is local. The trace script of `tests/ship/trace.mjs` sailed from global (131072, -40960) unshifted and again locally with a (4096, -4096) shift at 60 s, cat's-paws off and on, for the three set-ups: within 1e-6 m and 1e-9 rad. The weather cells are read region-local whatever the origin, and a lightning strike moves with a shift. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/origin-shot.mjs [outDir]` | browser | several minutes on software GL | One browser run (several minutes on software GL). The sea from the helm on the open sea of a test region, one frozen moment, before and after a shift (from home, and from far out); every system re-centres itself through its own subscriber (task 2.3), then one 0.1 ms step places what is drawn each frame (the before shots get the same step); "sea" is the lower half less the boat and the player (found by drawing the frame once with them hidden: the deck under the helm camera re-rounds in float32 after a shift). The after shot is not bit-identical (positions round to smaller float32s after the shift, so glints speckle); it must differ from the before shot by at most twice what moving the camera 1 mm does (or 0.2% of sea pixels off by more than 8 levels and mean 0.5, if larger); two controls (the wave phase, and the look-only offsets `uNzO` and the wind-frame offsets, held back) must pop. Writes the shots and `origin-shot.json` to outDir (default `p3shots/region/`). Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/shift-scene.mjs` | browser | a few minutes on software GL | One browser run (a few minutes on software GL). The shift subscribers (task 2.3): a test region of open sea, the boat 11 km out with a bait ball and birds, dolphins and a whale, a rogue wave, a waterspout, the float out and a friend swimming alongside (a stand-in for net.peers()); shift-probe.js reads every world position within 3 km reachable from the `window.__tw` handles and every object, vertex and instance drawn there, shifts the origin (8192, -8192), and every one must move by exactly the shift (1e-9 m, or the float32 rounding); drawn things rewritten each frame get one frame to be in place (2 m). A failure names the module. Also: the subscriber list covers PHASE11.md's world-coordinate table, no camera velocity spike, no page errors. Terrain tiles are covered since 2.1 (they move in place) and zones.js streamed cells since 2.5 (nothing is left out). Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/shift-sail.mjs [outDir]` | browser | a few minutes on software GL | One browser run. 30 s of sailing east across x 6144 in a test region with origin.js `AUTO_SHIFT` on (index.html calls maybeShift at the top of each step): the origin moves once by (8192, 0), the nearest multiple of 4096; the boat's and the camera's step in the frame of the shift is like their other steps; the frames drawn either side of the shift differ no more than neighbouring frames (1.5 times plus 0.5 levels); no console errors. Writes `shift-sail-before.png` and `-after.png`. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/loader.mjs` | node | about 10 s | Node only, about 10 s. The region loader (task 2.1: regions/loader.js, world.setRegion, regions/dispose.js, regions/open/) on the world built as the game builds it, with a stand-in renderer for the warmer: at home the loader only watches (no ledger slice, the home field and tiles as built); past home's ring (+500 m) the open sea, AUTO_SHIFT on, the origin under the boat, nothing home-bound answers (gate.mjs's probes, a stand-in home module's own mesh hidden), the home tiles queued and the queue empties; a shift moves every terrain tile by exactly the shift; within 40 km the proving ground is fetched and its `warm()` list compiled one item a frame before arrival; inside its ring the origin on its `at`, its field and islands (Tern Cay loads); leaving it, every geometry it drew is disposed through the queue with no long step; back home the probes answer as before. Since 2.5 also the generic modules (zones.js, sealife, landproxy, horizon's island air, weather, waterspouts, rarity, travel, sharks): on the open sea no wreck, kelp site, island proxy, island air or home place; at the proving ground its own wreck and kelp sites, the tint baked from its zones and its kinds read there, its wreck streams in and its kelp bed grows, nothing at home's places; back home every one as it was and the zones hash pinned (b669a6ac). Lists frames over 20 ms. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/crossing.mjs` | browser | about 1 min | One browser run, about a minute. A crossing at speed in the real page with the loader and AUTO_SHIFT as the game runs them: home, the open sea, the proving ground, the open sea, home. Times each 1/30 s step (sim and loader, drawing off) and prints the worst frames of each leg and the frames around each crossing; checks the home modules' own meshes are hidden away (regions/home-hide.js), the warm list is done before arrival and drawing at Tern Cay links no new program, the dispose queue empties and every geometry in the scene at the cay that left it was disposed (renderer.info.memory printed), back home the origin is 0 and nothing is hidden, no page errors. Since 2.5: at the proving ground the map's islands, found islands and seen zones and zones.js's wrecks are its own only; the home-hide audit on the open sea (both legs) and at the cay: no top-level scene object a home-bound module added is drawn (the new programs, if any, are named). Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/load-place.mjs` | node | about 10 s | Node only, about 10 s. A loaded save goes straight to its region (regions/loader.js `ready`, `prefetch`, `enter`, which index.html applyWorld calls before it places the boat), on the world built as the game builds it: a home save changes nothing (no shift, no event); a save at sea is the open sea at the saved origin with AUTO_SHIFT on, and the loader keeps her there; the first v3 saves' `open-sea` is the open sea; a region this build does not know is the open sea at the saved origin with a sentence for the player; a content region is fetched first, then the origin stands on its `at` and Tern Cay streams in; `enter('home')` from there is home as it was (field, ground, origin 0, nothing hidden). Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/ledger-node.mjs` | node | under 1 s | Node only, under a second. The frame-build ledger (lod.js `frameBudget`) on a fake clock: it books what a taker really spent, not its grant (an overrun step leaves the later takers less, a taker run inside another is booked once); a more important taker that built last frame keeps the 1 ms floor reserved until it has taken; a taker refused 30 frames in a row goes first and gets at least the floor; lazy and free takers, a new frame on a second take with no `begin()`, `over()`. Also reads the source: every time-sliced builder takes from the ledger and `FRAME_WORK` and `sliceMs` are gone. Prints `PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/region/town-steps.mjs` | node | about 20 s | Node only, about 20 s. Gullhaven's near build (town.js `buildGen`) in steps the frame ledger can share: the town built from nothing three times on the game's ground, one `update` a frame; the least of each named step's three longest times is at most 30 ms (`town.stats.steps`), and the town is the same as before the split (93788 triangles, 267738 vertices). Prints `ALL PASS`. |

`tests/region/graph.mjs` is the shared import-graph helper, and `loader-probe.js` and `shift-probe.js` are page-side helpers; none is a test.
A "missing: <file>" line from `module-table.mjs` means a new runtime module is not yet in `regions/modules.js`.

### Voyage (`tests/voyage/`, and `tests/region/voyage-e2e.mjs`)

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/voyage/polars.mjs [--quick]` | node | a few minutes (`--quick`: less) | Node only, a few minutes. The passage table voyage-polars.json against the real boat run headless (ocean.js, shipyard.js), at points between the grid lines: the stock boat of every tier, an upgraded boat (sails 3, copper 3, keel 3), a damaged one (bilge water, hull wear) and a reefed one within 3%, a seaway within 4%; and that the table's drag constants are ocean.js's. Prints the worst and mean error of each kind and `ALL PASS`. `--quick`: three tiers. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/watch.mjs` | node | about 1 min | Node only, about a minute. Standing a watch (voyage.js) on the real boat with a wind vane: the rules for starting one, the passage (no physics step, the boat 30 times faster at the table speed with the game clock at its normal speed, the route log, the planner's cruise speed), a save and load mid-watch, every interrupt (a key, steering, land, shoal water, a rogue sea, a waterspout, an encounter, the weather, damage, the bilge, low stores, a guest, leaving the boat, the vane, the wind), the hand-back to the physics with no jump, and a boat never put on watch sailing bit for bit as without voyage.js. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/fronts.mjs` | node | about 1 s | Node only. Route fronts and the ocean swell (weather.js, task 3.2): with no voyage the home weather hashes to the values pinned from main; `routeFronts` is the same for the same voyage and day and differs for another; one to three fronts per 100 km leg, each crossing the route after the boat is due there on watch; they drift downwind with the climate's prevailing wind; they are held in global metres; a front brings rain, wind and sea through the usual outputs and the glass warns of it first; the swell holds `state.wave` at 1.1..1.4 only while a voyage is set and the calm default is exact before and after; a co-op guest runs the host's fronts from `snapshot()`; the planner's forecast sentence; fronts stay put across an origin shift; voyage.js sets them on a watch with a destination and a front arriving ends the watch. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/stores.mjs` | node | about 10 s | Node only, about 20 s. The voyage's stores (stores-rules.js, voyage.js createStores, task 3.3): capacity from the cask (modes.js litresFor and caskExtra) and the long-voyage hold, provisioning, consumption per crew-day, the cook topping up from the catch (fresh first, then salted, smoked, dried), Normal (morale and meal buffs, never the boat) and Survival (the cask is the water store, rations, then modes.js thirst and hunger), the log line and chronometer fixes, a save round trip, home play untouched with no voyage, the guided hour, low stores ending a real watch, and travel.js sleeping at sea on a sea anchor (stub DOM). Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/lifecycle.mjs` | node | about 3 s | Node only, a few seconds. The voyage's lifecycle in play with no `g.voyage` set by hand (voyage.js `lifecycle`, the real createStores, state.js clock, sleep, save and load, stand-in regions switched as the loader does): a watch at home leaves no voyage; a watch carried over the ring turns its own record into the voyage (from home, to and dest from the planner's waypoint with its global `gx, gz`), provisioned, with the route fronts to that place and its leg marked; the voyage outlives the watch; the stores run down by game days x crew, over a sleep too; a save and load keeps it and they go on running down; landfall at the cay ends it; sailing out with no watch starts a second voyage, ended moored at home; a co-op guest makes none; the wayfinder's star path (`g.wayfind.voyage`) never touches `g.voyage`. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/landfall.mjs` | node | about 3 s | Node only, a few seconds. Landfall and the route log's legs (voyage.js, voyage-rules.js `isLandfall`, worldchart-rules.js `reopenLeg`) on the real boat with stand-in regions: the rule (after the open sea, in a content region, anchored, moored or beached within 2 km of an island edge); a voyage provisioned and anchored at home is not closed; watches stood again on one voyage carry on one leg (hours and stores add); off the cay not anchored the stores still go down, anchored the voyage closes, the leg is closed and named for the landfall, the log is kept, the stores and the voyage weather stop; moored at home closes a second voyage; a watch's own record never makes landfall; a save keeps the open-sea mark. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/encounters.mjs` | node | about 2 s | Node only, about 5 s. The open-sea encounters (encounters.js, task 3.4) on stand-ins in the proving ground: the home table hashes to its pinned value and at home no open-sea kind starts (even on a voyage inside the home square), away only open-sea kinds do; each of the seven (whale pod, becalmed trader, derelict, castaway raft, squall line, land birds, bottle) is forced, plays and ends with its outcome, and its E works headless (water into `g.voyage.stores`, a lift bag's salvage into the wrecks save, a castaway into the rescues save, a note kept); the rolls repeat with the same seed; the guided first hour holds them; `seaActive()` and `onSea()`; the stores helpers. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/chart.mjs` | node | about 1 s | Node only. The world chart's rules (worldchart-rules.js): the route log delta-coded in 64 m units, one point per 500 m, a round trip through the real state.js save and load, the 4000-point cap, ETA and stores maths, bearings, region states (home charted, heard of, unknown), destinations and global positions. Prints `ALL PASS`. Also: a leg is thinned to 1000 points when it ends, encounters met are written to the open leg, the ETA against a watch simulated with voyage-rules.js `advance`, the planner page (worldchart.js on a stand-in page) with its Forecast row, and the journal (journal.js on the same stand-in) listing the seven open-sea encounters with a toast. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/chart-shot.mjs [out-dir]` | browser | about 1 min (not timed on a quiet machine) | Browser. Opens the map, the World button, and the chart with a heard-of region, a charted region and a leg; checks the planner, the route log, that Esc returns to the map with the pause menu shut, and saves `world-chart.png`. |
| `node --import ./tests/zone/on-index.mjs tests/region/voyage-e2e.mjs` | browser | 3 to 4 min on software GL; run nothing beside it | One browser run (about 3 to 4 minutes on software GL; run nothing else beside it). A whole voyage (task 4.2): a new game at home, the course keeper on the bearing of Tern Cay, the waypoint set as the planner sets it (no `g.voyage` by hand: the voyage is made and provisioned as the watch carries her over the home ring), a watch stood through `voyage.start()` (the pause menu's call), home -> open sea -> proving ground across both rings with origin shifts; a save at sea 42 km out, the page loaded again and Continue clicked with the real mouse, then on to the cay, anchored off it, and a second voyage home (tacking: upwind a watch has no polar), anchored off the atoll. Checks: no console errors; the region at each stage; the save holds the region and the origin (origin + local is her global place) and no frame after Continue is at home; the stores down by game days x crew, water and food, on both voyages; the route log has the legs, one per voyage however often the watch is stood again; after the reload the place, region, origin, voyage, stores, route log, fronts and the watch with its course keeper are back, and a save the load itself asked for holds the loaded place; landfall (anchored off the cay, and off the atoll at home) closes the voyage by itself, keeps the log with its leg named for the landfall, and the stores stop; home at the end as at the start (the height field on a 32 x 32 grid at the same game clock, the atlas arrays are the home package's, origin 0, nothing hidden, nothing of the proving ground loaded, drawn or on the map). Prints the frame times at each crossing. Known gaps of the game go in `EXPECTED_GAPS` (none now) and print `XGAP`; a gap that starts to pass prints `FIXED` and fails the run. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/voyage/make-polars.mjs [--jobs=3] [--tier=id,...] [--sea-only]` | not a test | about 1.5 hours | Not a test: writes voyage-polars.json from the real boat (about 8 minutes of one core per tier, 14 tiers, run in parallel: about 1.5 hours on the shared machine with 3 jobs). Rerun it when the sailing physics or a tier's tune changes; polars.mjs fails until then. `--sea-only` measures only the seaway factors again (4 runs of 75 s per sea state and angle). |

### Co-op across regions (`tests/coop/`)

These are not in `demo-check.mjs` (they were listed under "What it runs" by mistake and are moved here). The older co-op checks
(`gear`, `float-stringer`, host and guest, shipyard boat) stay in the table above.

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/coop/wire-frame.mjs` | node (two worker threads) | about 2 s | Prints `ALL PASS`: every world-metre key of the presence wire is converted exactly between two origins, and every presence key is classified. |
| `node --import ./tests/zone/on-index.mjs tests/coop/fleet-node.mjs` | node | about 4 s | Prints `ALL PASS`: the fleet rule (solo and the host cross every way, a guest only toward the host, the turn-back text), `joinDays`, the host asking friends aboard or near and each agreeing with E, the 30 s time-out, a friend arriving ending a watch, a guest told it can Join the fleet after the host's landfall. |
| `node --import ./tests/zone/on-index.mjs tests/coop/fleet-voyage.mjs` | browser (two pages, local BroadcastChannel) | about 3 min | Prints `ALL PASS` (positions agree within 0.05 m) and `no console errors`: host and guest sail out of the home sea into the open sea, each shifting its own origin at its own moment. |

### Saves (`tests/saves/`)

Save version 3 (the home sea is region 0; the voyage and chart slots), a save at sea, the ship's boat, and where a save puts you back (Phase 14). All but `place-browser` are node only.

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/saves/migrate-node.mjs` | node | under 1 s | Every older save shape the game has written (`tests/saves/fixtures/history/*`, made from git history by `make-history.mjs`, plus the unversioned `old-version.json`) is loaded by the real state.js, migrated step by step (the 2 to 3 block marks the home sea as region 0), and checked; then the rolling backups. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/saves/saves-node.mjs` | node | under 1 s | Save-file robustness: every fixture in `tests/saves/fixtures/` goes through the real state.js `load()`; `newer-version.json` is version 4 and must stay newer than the game. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/saves/restore-node.mjs` | node | under 1 s | Restore a backup: the list, the confirm-free store call, in browser storage and in the desktop app's files. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/saves/load-hold-node.mjs` | node | under 1 s | Node only, instant. state.js holds the world from a load until `worldApplied()` (index.html applyWorld): a save asked for by the load's own events (an achievement it earns) is owed and written after the place is applied, never with the new game's spawn; any other save meanwhile writes the loaded world; with no `writeWorld` (the old way) and after a new game nothing is held. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/saves/shipsboat-node.mjs` | node | under 1 s | Node. The ship's boat's saved region and origin (`shipsboat-rules.js`): a boat saved at sea and one in the test region, kept by a save and load round trip, here only in its own region, moved into a new origin's frame, and a v2 record read as the home sea. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/saves/place-node.mjs` | node | about 10 s | Phase 14, save-place.js: where a save puts you back. The record for each place through a real save and load, older records read as before; a co-op guest's save keeps its own boat (audit C9); on her deck (real crew.js and boat: the sloop's foredeck, the barque's poop and waist) at the same spot and facing; below (real cabins.js: the barque's saloon, hold and half deck, a boat with no cabin now, the sloop's cuddy); swimming and diving at the same place, depth and breath; the Kenwyn's older save still at the helm; Palm Ring's jetty, Gullhaven's quay (no town built, no layout), Ravenhithe's quay and the coral village jetty stood on from a fresh world. Prints `ALL PASS`. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/saves/place-browser.mjs` | browser | about 1 min, run alone | Phase 14: saves made on the barque's poop, below in her hold and diving by the Key's reef, each loaded and continued where and how they were made; a save on Gullhaven's quay over water continued on a fresh page by a real click, standing on the quay before the town is built. No console errors. |

`tests/saves/make-history.mjs` writes the history fixtures from git history; run it only to regenerate them. It is not a test.

### Performance (`tests/perf/`)

Both are in `demo-check.mjs` full mode ("perf budget (regions)" and "perf memory (five crossings)").

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/perf/views.mjs <label> --regions` | browser | about 8 min | The frame budget in the regions (task 4.3): the open sea at the helm at noon and at dusk, the proving ground the frame after arrival, Tern Cay and Grey Skerry at the helm. Each view crosses as crossing.mjs does. Per-region budgets are in the file (REGION_BUDGET). Exit 1 over budget. About 8 minutes. |
| `node --import ./tests/zone/on-index.mjs tests/perf/region-memory.mjs [trips]` | browser | about 1.5 min | Memory after five round trips (home, open sea, proving ground, Tern Cay, open sea, home): renderer.info.memory geometries and textures, programs and the JS heap (collected through CDP) after each stop, in a table. Passes when each return home is within tolerance of the first and nothing grows trip on trip. About 1.5 minutes. Prints `ALL PASS`. |

### Ship clip (`tests/ship/`)

The standing rule is `node tests/ship/clip.mjs 0,1,2,3,4,5 --quick` (browser; "boat clipping" in demo-check). The node versions run the
same geometry rules (they read the block from `clip.mjs`, so there is one set of rules) on models built headless, for the cloud
computer and for quick turns. The browser test stays the one that counts.

| Command | Kind | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/ship/clip.mjs [tiers] [--quick] [--look=...] [--json=out.json]` | browser | 8 min 53 s for tiers 0 to 3 on a loaded machine | Every tier with every part fitted, against the walk-in cabin and itself. Since the wide sweep the points of sail are twa 38, 45, 60, 90, 120, 150, 178 (`--quick`: 38, 45, 90, 150). Counts triangle pairs that cut through each other; prints `no clashes`. |
| `node tests/ship/big-clip-node.mjs <tiers> [--quick] [--stowed] [--lv=N] [--twa=38,45] [--turns] [--fine]` | node | about 6 s a tier with `--quick`; about 8 s for `--turns`; about 35 s a tier for `--turns --fine` (all 15 tiers: about 16 min) | Every sail, boom, headsail, topsail and furled bundle of a big boat, drawn by ship.js `drawExtraRig` as shipyard.js draws it, over the points of sail on both tacks, the sheet range and the reefs; `--stowed` adds the case at anchor with the sails down. **The tack phase:** after the points of sail it puts each boat through a tack (twa 45 to 45) and a gybe (150 to 150), both ways, at reef 0 and 3 (quick: reef 0), turned at a steady rate over 4 s, and checks 7 moments of each (quick: 4). The helmsman and the tiller are read where they are at each moment. `--turns` runs only the tack and the gybe; `--fine` samples them every 2.5 % from 20 % (33 moments a turn). Prints `no clashes`. `--fine` is clean on every boat since wip/p11-finetack (docs/BACKLOG.md). It is too slow for the standard full run (that run is about 18 min for tiers 0 to 13 without it), so demo-check runs `0,...,14 --turns --fine` in full mode (14 is the reef outrigger since Phase 12 task 3.5) as "boat clipping (turns, fine)". |
| `node tests/ship/small-clip-node.mjs [4,5,outrigger] [--quick]` | node | about 5 s with `--quick`; about 35 s for the outrigger in full | The same rules for the small boats (tiers 4 and 5 by default, the dinghy and the skiff; a boat id such as `outrigger` is looked up with `tierOf`). **The sea** (boats with an outrigger float): her booms, platform and stern light's post must stay above the sea surface through the last 2 s of every sailing case, and the float must lie in the water at rest; how deep the float's top goes under as she heels onto it is printed as a note, not a clash. |
| `node tests/ship/nest-node.mjs` | node | about 3 s | The nest on the raked mast: on every boat the crow's nest fits, at each of its three levels, and the nest's floor centre, read from the drawn triangles, is on the spar it stands round (on that spar's rake, a gaff rig's topmast above the cap) within 7 cm, and that axis is on the spar as drawn. Prints `ALL PASS`. |

`tests/ship/sailbatch-node.mjs` (sails drawn as one mesh, about 8 s) is described with the part tiers above.

### Lint (`tests/lint/`)

`modules-lint.mjs` (about half a second, node) is the module check described below: it fails on a syntax error and on a name imported or
declared twice at the top level. `tests-lint.mjs` (about a second, node) runs it on a full run, and its own rules are listed after it.
Neither is in `demo-check.mjs`. Neither sees a duplicate key in an object literal.

## Phase 12 test map (the far coral chain, the reef outrigger, the gates)

Phase 12 adds about thirty tests and changes a few. "Node" means no browser; "browser" means one headless Playwright page, run one at a
time on the shared machine. Times are what the authors measured on a loaded machine with software GL. Run from the repo root as
`node --import ./tests/zone/on-index.mjs <test>` unless it says otherwise. The gates for any change are the same as Phase 11's:
`node tests/lint/tests-lint.mjs`, `node tests/ship/trace.mjs new --no-gust` (must print `IDENTICAL`) and the node tests of the area.

Which of them `demo-check.mjs` runs, all in full mode: `perf budget (regions)` (the eight coral views), `perf memory (five crossings)`
(the trips now include the chain), `voyage to the far coral chain` (`region/voyage-coral`), `region gate in the far coral chain`
(`region/coral-gate`) and `boat clipping (turns, fine)` (tiers 0 to 14, the outrigger included). The coral tour, the co-op, trade, save
and village browser tests, the squares test and every node test below are run by hand.

### The package, its places and its people (`tests/region/`)

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `tests/region/coral-region.mjs` | node | a few seconds | The package `regions/coral/` answers the region contract: its shape, no home-bound import, the depth at each named site, approaches in keel water, the seabed within 50 m of the open floor at the ring, the generators no longer placeholders and given the wind and the shelf. |
| `tests/region/coral-islands.mjs` | node | about 4 s | Ringwater and Shearwater Isle build headless from inline records: lagoon depth, a closed ring with the Gate, Manta Rock's depth, the Blue Edge's drop, the spring and the colony, the near and far builds within the frame ledger's slices and the triangle budgets. |
| `tests/region/coral-life.mjs` | node | about 2 s | Home is unchanged (no site, kind, patrol or colony; the encounter table hash). In the chain: the Manta Rock station and its turns, the lagoon turtles by day and night, the whale shark's odds by place and hour, the grey reef shark patrol on the Edge, the seabird colony, and that two players see the patrols and encounters alike. |
| `tests/region/coral-village.mjs` | node | a few seconds | Brightwater: the twelve people and their text, the plan (houses on land or shallow water, walkways, the jetty's depth, the stall pad, the shed's slip), the island built with the village and its far model, every person on land or a deck at every game minute and within their pace. |
| `tests/region/coral-village-p14-node.mjs` | node | about 5 s | Brightwater after the structures review (P14 S-02, S-04, S-07, S-08, S-11): three house builds, up every stair to the door on the veranda in steps of at most 0.45 m, the walls a box and the veranda posts obstacles, the trodden paths in the ground colour; the stall's counter collider with the keeper in talking reach across it; up the causeway's side steps from the beach and the shallows; the jetty's berths 12 m or more each side at the same deck height; the lights headless (dark by day, lit at 21:00 with the fire, houses dark at 3, two lamp slots held near the green and given back far away, hidden and on dispose, far points from 900 m) and their materials on the region's warm list. |
| `tests/region/coral-village-walk.mjs` | browser | about 100 s | `?region=coral`, ashore on the green at 10:00: people built and drawn, the jetty and a veranda walkable, the keeper's line, no console errors (the old ground shader error is no longer allowed). |
| `tests/region/coral-trade.mjs` | node | a few seconds | The stall's lists, prices and stock, its buttons headless, co-op host and guest, the keeper's hours, the canoe shed and a stand-in region yard tier; home's prices and yard list as before. |
| `tests/region/coral-trade-walk.mjs` | browser | about 2 min | E to the keeper opens the stall, buy taro, sell a far coral fish and salt on the panel's buttons, E at the shed opens the region yard. |
| `tests/region/coral-boats.mjs` | node | a few seconds | The village outriggers: every path stays in the lagoon water over 5.7 m and clear of the reef, where each boat is follows from the game clock alone, the far models and the near build through the boat kit. |
| `tests/region/coral-saves-node.mjs` | node | a few seconds | What the chain adds to a save loads with its defaults: the stall, dishes, discs, wreck finds and stones; the v3 fixture `tests/saves/fixtures/history/v3-coral.json` (regenerate with `TW_WRITE_CORAL_FIXTURE=1`); the wreck's loot priced from the start. |
| `tests/region/coral-saves.mjs` | browser | about 110 s | Four saves made in the page (village on foot, diving on the Blue Edge, at anchor mid-lagoon, at the helm of the outrigger), each loaded back where it was made; the village one Continued in a fresh page by a real click. |
| `tests/region/coral-coop-node.mjs` | node | about 6 s | Co-op with four players: the fleet rule for three guests, Join the fleet, the stall on four different days, the villagers, the shark patrol (worst 0.01 m), Manta Rock at four frame rates, the whale shark, wreck finds per player, the outrigger's room for two. |
| `tests/region/coral-coop4.mjs` | browser, four pages | about 4 min, run alone | The host starts in the chain, one guest is carried across aboard and two Join the fleet; no desync over 0.05 m, villagers alike, the stall, the whale shark and the patrol clock, four aboard the outrigger refused politely, no console errors. |
| `tests/region/voyage-coral.mjs [--full]` | browser | about 4 min (`--full` about 3.5 min more) | The first voyage: the rumour by a real click, the world chart's Destination list and "Set waypoint", a watch out over the home ring with five origin shifts and the map's waypoint kept on the Gate, a waypoint set at sea kept through a shift. `--full` sails on across the chain's ring, anchors off the Gate and closes the voyage at landfall. In demo-check without `--full`. |
| `tests/region/coral-gate.mjs` | browser | about 80 s | The region gate in the real chain: at each place (green, stall, jetty, lagoon, Manta Rock, the Edge, the steamer, the deep blue, and the home sea's own coordinates inside the ring) no home-bound module runs, every interactable and animal is the chain's, no home market, wreck or disc answers. In demo-check. The map check is vacuous on a fresh start (no island found yet). |
| `tests/region/coral-tour.mjs` | browser | about 90 s | A scripted tour of every site: walk the green, learn a dish, buy a coconut, buy the outrigger, sail her 20 s on a reach, cast and land a fish, cook it, dive Manta Rock and photograph it, dive the Edge and the steamer; no console errors. The story steps (the steamer's pages, the reef stones) run since the story merged; they print SKIP only on a branch without it. Not in demo-check. |
| `tests/region/systems-ctx.mjs` | node | about 1 s | The keys index.html hands a region's systems match the list in `regions/loader.js` and a system receives every one. |
| `tests/region/dev-start.mjs` | browser | about 1 min | `?region=test` starts at Tern Cay with the boat at anchor and no console errors. |
| `tests/region/voyage-e2e.mjs` | browser | as before | Now sets the planner's waypoint instead of a hand-made voyage, and counts the stores from the ring crossing. |

### Coral, species, wrecks, voyage and saves

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `tests/coral/region-node.mjs [--quick]` | node | about 10 s | The region reef dressing: the home coral reefs hash as before, the plan's bands, the hook, five views (wall dive, wall from the helm, crest, a lagoon head, the Gate) within 0.45 M triangles and 90 calls of the dressing, the face in view, collisions, the life joined at Manta Rock. `--quick` skips the home hash and four views. |
| `tests/coral/squares.mjs [home\|region]` | browser | about 5 min for both | No bright squares under water: described below. Not in demo-check. |
| `tests/species/region-species.mjs` | node | a few seconds | Species by region: pinned hashes of the home lists, bite tables, prices and a seeded sealife run; in the chain far coral species spawn and bite and Caribbean ones do not; far species survive a save and a trip home. |
| `tests/wreck/region-node.mjs` | node | a few seconds | A region wreck's loot, pages and pick points: the proving schooner's compass is reachable, taken, saved and reloaded. |
| `tests/voyage/lifecycle.mjs` | node | a few seconds | A voyage is made when she leaves a region for the open sea, lasts across watches, sleep and saves, and a star path does not touch it. |
| `tests/voyage/farsea.mjs` | node | about 8 s | Tam's rumour, the far chart, arrival, the waypoint's origin mark across shifts, the landfall signs near the chain and none mid-ocean. |
| `tests/voyage/chart.mjs` | node | as before | The open-sea table now has eight kinds. |
| `tests/cook/coral-cook-node.mjs` | node | a few seconds | The five dishes, villagers teaching them, the three discs reachable, the home ten discs and the home recipes unchanged. |
| `tests/shore/far-shore.mjs` | node | as before | Also: three sets of terrain tiles on one material patch the ground shader once. Low islands through a long lens: nothing moves at 38 degrees and wider, and through a longer one a foot high over the last water melts as it does at the helm. |
| `tests/shore/wet-sand.mjs` | node | a second | Wet sand (tide-wet.js `wetAt`, terrain.js `twWetAt`): ground the tide never reaches is never wet; the band is narrow (about 0.9 m at spring high water, 0.3 m at low), dries from the top only as the tide falls, has a soft top; the shader is built from `WET_LOOK`; rock on steep ground (`ROCK_LOOK`) is on. |
| `tests/caves/fit.mjs`, `tests/ship/small-clip-node.mjs`, `tests/ship/clip.mjs` | node and browser | as before | The outrigger fits White arch and Shell passage; her booms, platform and stern light stay above the sea and her float lies in the water at rest; she is in the clip tiers. `tests/fleet/outrigger-shots.mjs <dir> [views]` takes her pictures from every side (not a pass or fail test). |

### Performance (`tests/perf/`)

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `node tests/perf/views.mjs <label> --regions` | browser | about 60 min with the crossings | Eight coral views within `REGION_BUDGET.coral` (1.2 M triangles, 300 calls) and every view's 1.7 M and 400: arrival at the helm, Brightwater at noon and at dusk, the wall dive, Manta Rock, the Gate with a forced whale shark, the village boats near the helm, the outrigger at the helm. In demo-check. |
| `tests/perf/region-memory.mjs [--no-coral]` | browser | about 7 min for 20 trips | Each trip also goes home, open sea, the chain, off the Brightwater jetty, open sea, home; the counts after each return home stay level (textures flat at 31). `--no-coral` is the old path. In demo-check. |
| `tests/perf/region-memory.mjs [--clock] [--no-day] [--days N]` | browser | about 25 min for 20 trips with the north | Every trip starts at the same time of day (noon), so the stops are compared at the same game time; then a day leg holds the boat in home's harbour while the clock steps through two days, and each noon must come back within tolerance. `--clock` lets the clock run through the trips (the old measure, which fails at 20 trips on night-only content, not a leak); `--no-day` skips the day leg. Phase 14: every noon of the day leg is read after the same 90 s held at noon (before, only the first was; the later ones still held the morning's sea life, kept 60 s), each reading prints how many sea life species are built, and `--days N` runs N days (each must end no higher than the one before). Each reading's frame is drawn after one more world update for the boat at the surface, so a reading in a swell's trough no longer draws the sea floor at full resolution (both of a tile's geometries then counted: +26). At each return home a census of the three.js objects alive in the page (Object3D, BufferGeometry, Material, Texture; Runtime.queryObjects) must not grow from trip 2 (60, 40, 40 and 5 over the first). |
| `tests/perf/hitch-path.mjs --coral [--check]` | browser | several minutes | The crossing with the real frame loop; frames over 100 ms with their causes and the programs compiled after the warm. `--check` passes since Phase 13 task 1.7 put the two late programs on the coral warm list. Not in demo-check. |
| `tests/perf/hitch-path.mjs [label] --check` | browser | about 10 min | The home path (New game, the harbour, the passage to Palm Ring, a dive there, Gullhaven, night) with the real frame loop and the loading card; `--check` fails on any program compiled in play after the card (performance package E's home warm list, prewarm.js homeWarm). Not in demo-check. |
| `node --import ./tests/zone/on-index.mjs tests/perf/build-steps-node.mjs` | node | about 15 s | Performance package E: a rig built in two steps (character.js buildCharacterSteps) is byte for byte the rig of one call, with another build between the steps; the near outrigger in two steps (boatkit.js start) is the boat of build(), the bow roller put back; the village boats take one step of a full model a frame and never finish two boats in frames next to each other; the home warm list is made once. |
| `node --import ./tests/zone/on-index.mjs tests/perf/static-matrix-node.mjs` | node | about 10 s | Performance package F: the home world, every atlas island (near and far) and the coral reefs built as the game builds them, on a tour with an origin shift; every object world.js, corals.js and shore.js froze (userData.staticMatrix) still holds the matrix composed from its position, rotation and scale, the world matrices equal a full recompose, a frame composes none of them, and a control move is caught. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/perf/builders-node.mjs` | node | about 60 s | Performance review 2, package C: the land proxies built in 0.05 ms steps are byte for byte the ones built at once and their normals are three's; the outpost site table (outposts-sites.js) equals findSite for every site (`--write` makes it again), it is used only where the ground probe matches, and other ground still searches; Gullhaven's near build, far build and rigs hash the same at game pace and on a slow clock, rigs are built in their own steps, 17 frozen town objects hold over 600 frames by day and night, the boats still move and a frame composes none of the frozen matrices. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/perf/uploads-c-node.mjs` | node | about 20 s | Performance review 2, package C, on a mock WebGL: Ravenhithe's glow buffer on the GPU equals the one in memory in every drawn frame, and once settled a hearth flicker sends its own span (a tenth or less of whole buffers); the furled sail bundles send their colours only when a colour changed, and the GPU copy is right. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/water/depthmap-reuse-node.mjs` | node | about 10 s | Perf review 2 (P2-02): ocean.js's two depth maps copy the cells a new map shares with the published one. Along a sail with about 50 rebakes, a ground mod (before and during a bake), an origin shift and a region change, the near map, the far map, the far map's soft copy and their rectangles are byte-equal every frame to the old baker (kept in the test verbatim); counts the groundAt calls of both. Two controls (no ground-mod or region invalidation) fail it. |
| `node --import ./tests/zone/on-index.mjs tests/avoid/floor-memo-node.mjs` | node | about 5 s | Perf review 2 (P2-06): avoid.js's floor memo kept across frames answers every lookup with the very number a fresh lookup gives (Object.is) over 1300 frames of pods round a moving boat, through a ground mod, a region change and a swapped groundAt; it stays under its cap; counts the lookups against a memo cleared every frame. |
| `node --import ./tests/zone/on-index.mjs tests/perf/instup-node.mjs` | node | about 10 s | Perf review 2 (P2-05): instup.js's upChanged on three's real WebGLRenderer over a mock context that keeps every buffer's bytes: after each drawn frame the GPU copy of the drawn instances equals the array bit for bit, through 4000 random frames (still or changed items, the count moving, frames not drawn, the mesh hidden, another writer flagging the buffer, -0 and NaN); bytes and calls against upTo. |
| `node --import ./tests/zone/on-index.mjs tests/perf/shown-matrix-node.mjs` | node | about 5 s | Perf review 2 (P2-01 a): lod.js updateShownMatrices (index.html's prepass) skips hidden subtrees. Two copies of six random graphs (meshes, instanced, skinned, cameras, frozen matrices, nested hidden groups) take the same moves, shows and hides for 3000 frames: every drawn object's matrix and world matrix equal scene.updateMatrixWorld()'s bit for bit, with 74 % fewer composes; a frozen child shown again under a moved frozen parent is composed (the control without that compose fails); KEEP_HIDDEN and shownMatrices.skip; the dev pass (createMatrixCheck) records a stale read with its reader but not getWorldPosition. |
| `node --import ./tests/zone/on-index.mjs tests/perf/frame-grant-node.mjs` | node | about 2 s | Perf review 2 (P2-04): lod.js createFrameGrant. 60, 50 and 30 Hz frame loops (jitter, dropped frames, hitches, and 60 Hz with frames from 10 to 23 ms) grant exactly 6 ms every frame, and a busy ledger run grants and refuses exactly as with begin(6); 120, 144, 165 and 240 Hz settle on 3, 2.5, 2.2 and 2 ms; never over 6; index.html's frame() uses it and advance() keeps 6. |
| `node --import ./tests/zone/on-index.mjs tests/perf/depth-resolve-node.mjs` | node | about 2 s | Perf review 2 (P2-10 a): post.js resolves the multisampled scene buffer's depth only while photo mode asks for it. Every GL call of a frame on three's real renderer over mock-gl: in play the resolve blit is colour only (plus two invalidateFramebuffer calls), every other call the same; post.depthResolve and photo mode's depth give the old frame. |
| `node --import ./tests/zone/on-index.mjs tests/perf/portrait-warm-node.mjs` | node | about 3 s | Perf review 2 (P2-14): prewarm.js portraitWarm (index.html's prewarm extra list) links the character program variant of the sailor's picture (char-ui.js: its own lights, an off-screen target); after it the picture links nothing (the control without it links one). |
| `node --import ./tests/zone/on-index.mjs tests/own/own-paid-node.mjs` | node | about 10 s | Perf review 2 (P2-11): the trophies' medal count follows the journal's paid list (a set paid, a load, a set added later by another module) and counts the journal's sets at most twice a minute instead of every 2 s. |

## Bright squares under water (`tests/coral/squares.mjs`)

`node --import ./tests/zone/on-index.mjs tests/coral/squares.mjs [home|region]` (browser, about 5 minutes for both, one at a time):
deep coral at two home reefs and at the far coral chain's wall, four frames each. It fails on any value in the scene buffer
(`post.sceneTarget`, before bloom and grade) that is not finite or above 4, and on any saturated pure-colour pixel on screen.
Prints `PASS` or `FAIL` per view, then `ALL PASS`; exits 1 on a failure. The cause it guards is in docs/BACKLOG.md. Not in `demo-check.mjs`.

## Kelp Sound (Phase 13 task 2.1: `tests/kelp/region-node.mjs`, `tests/kelp/north-shots.mjs`)

`node --import ./tests/zone/on-index.mjs tests/kelp/region-node.mjs` (node only, about 3 s): the home kelp forest built on the home
world hashes as on main 5c8cd65 (density grid 138c3db6 over 303601 points, stipe list f7f34979 of 78855 plants) and again after a
trip to the north; Kelp Sound's field on the north's ground (only in the zone, only 4.5 to 24 m, thick in the middle, five open
clearings); the forest (oarweed and sugar kelp, every plant inside the zone and 2 m or more under the surface, no build step or cell
over 30 ms, within 0.2 M triangles and 14 calls beside the big clearing, the same on a second build); the region change (the forest
and sealife.js's kelp sites in the north, gone and freed back home). Prints `ALL PASS`.
`flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/kelp/north-shots.mjs [hour]` (browser, about 5 minutes): four
shots in Kelp Sound to p3shots/dive/kelpsound-*.png. The browser checks are `tests/region/north-gate.mjs` (its task 2.1 block) and
`tests/perf/views.mjs --regions --only=kelp-sound-dive`.
`node --import ./tests/zone/on-index.mjs tests/kelp/water-node.mjs` (node only, a few seconds; the Phase 13 visual pass): the north's
look.water reads in daylight (vis 30 to 60 m, some red left at 10 m, blue going faster than green), Kelp Sound's `water` and `shade`
are in range and its plant colours brown; a region forest scales dive.js's water colours by its `water` in full in the kelp zone,
half way at weight 0.5, not at all outside it, above the surface or without one; home has no `water` or `shade`. Prints `ALL PASS`.

## Phase 13 test map (the cold north, the fjord boat, free look, the barque)

Phase 13 adds about thirty-five tests and changes a few. "Node" means no browser; "browser" means one headless Playwright page, run one at a time on the shared
machine, under `flock $S/browser.lock` where several agents share it. Times are what the authors measured on a loaded machine with
software GL. Run from the repo root as `node --import ./tests/zone/on-index.mjs <test>` unless it says otherwise. The gates for any
change: `node tests/lint/tests-lint.mjs` (it runs modules-lint), `tests/ship/trace.mjs new --no-gust` (must print `IDENTICAL`), the node
tests of the area, and `north-gate.mjs` and `coral-gate.mjs` (one at a time).

Which of them `demo-check.mjs` runs, all in full mode: `perf budget (regions)` (the coral and north views, each must be measured), `perf
memory (five crossings)` (the trips include the north), `voyage to the cold north and back` (`region/voyage-north`), `region gate in the
cold north` (`region/north-gate`), and `boat clipping (turns, fine)` (tiers 0 to 15, the fjord boat included). The tour, the co-op, the
saves and the town walk, hitch-path and every node test below are run by hand. Kelp Sound's tests are in the section above.

### The package, its places and its people

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `tests/region/north-region.mjs` | node | a few seconds | The package `regions/north/` answers the region contract (as coral's does), is a KNOWN region (not dev) and ships in the desktop build; nothing in it imports a home-bound module; the ground has no NaN past the ring; the channel is water from the mouth to the Ice Wall, the Sill 22 to 28 m, the basin 200 to 260 m; every named site's depth; the trawler; the approaches in keel water; the seabed within 50 m of the open floor at the ring; Longfjord's land proxy cell (task 3.6). |
| `tests/region/north-islands.mjs` | node | several seconds | Longfjord and the Skerries build headless from the package's own records: the shape hands over to the seabed with no step, the walls 51 to 61 degrees, the snow, the Ice Wall's face and crevasses, Ravenhithe's shelf flat enough for the town, Puffin Stack and the seal ledges, the near and far builds within the frame ledger's slices and the triangle budgets (the town's share included). |
| `tests/region/water-look.mjs` | node | about 1 s | Region-aware underwater colour (task 1.3): home, the open sea, the proving ground and the coral chain get home's absorption bit for bit and no tint; the north's four `look.water` keys are read as given; bad values fall back. |
| `tests/dive/water-hash.mjs [home\|region]` | browser | a few minutes, run alone | Three home dive frames and the coral wall hashed with the region water on, off and on again (equal), and a green-grey test water at 10 m that must differ. |
| `tests/cold/cold-node.mjs` | node | about 1 s | Cold water and the drysuit (task 1.6): home, the open sea and the coral chain never move the meter or write the save; at 4 degrees a swimmer is full in about 3 minutes, about 25 with the drysuit; warm-up rates aboard, by a stove and at `town.fires`; survival mode; two players; a save round trip and the v2 and v3 fixtures. |
| `tests/cold/cold-swim.mjs` | browser | a few minutes | The real player.js turns a diver for the surface after about 180 s in 4 degree water with breath to spare, the sentence, the bar beside the breath bar at 640 and 375 px wide, the meter empties aboard, water without a temperature moves nothing. |
| `tests/region/north-town.mjs` | node | a few seconds | Ravenhithe (task 2.4): the fourteen people, their days, barks and talk (docs/WRITING.md's rules, no line copied from Gullhaven or Brightwater), the plan on Longfjord's shelf (houses, hall, smokehouse, boat shed, the quay's depth), the fires for the cold meter, every person on land or a deck at every game minute, the rigs built in ledger steps. |
| `tests/region/north-town-p14.mjs` | node | a few seconds | Ravenhithe after the Phase 14 structures review (S-03, S-05, S-07, S-08): four house kinds, sheds, boathouses, gardens and woodpiles walled, worn paths; the stall's counter, posts and keeper's spot; the quay's landing stairs walked down with no hole or drop over 0.3 m; the lights' spec, hours, lamp slots held and let go, dispose. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-quay-board.mjs` | browser | about 90 s, in a browser lane | Ravenhithe's quay stairs and lights (Phase 14 S-08, S-03): moored alongside the stairs on either face, "E step ashore" puts you on them, you climb onto the quay's top and back down a tread at a time; at 22:00 the windows, panes, hearth flame and smoke are drawn, at noon no window is lit; no console errors. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-town-walk.mjs` | browser | about 80 s, run alone | Ashore in the yard in front of the hall: the town built and its people drawn, the quay's head walkable, the hall's fire warms you, the stall keeper's line; no console errors. |
| `tests/trade/p14-trade2.mjs` | node | a few seconds | Phase 14 market fixes: no market price for fish that are let go, Ravenhithe buys the north's food fish, the three coral aquarium fish, bait and tackle at both regional stalls, the head lamp price, the bag's pantry rows, the tin bread as a story reward. |
| `tests/trade/p14-trade2-browser.mjs` | browser | about 2 minutes | Phase 14, coral chain: the Brightwater stall's bait goes into the tackle box (a lure is held to three), its panel closes on walking off, the bag's Pantry tab lists dishes and goods, and Release asks first. |
| `tests/shops/p14-shopsc-node.mjs` | node | a second | Phase 14 shops, group C: what Elowen's chandlery stocks (tackle.js `sold` has `'gull'`): each line is also at the Key's market, costs coins, is bought not gathered, and the dearest lures stay at the Key. Prints `ALL PASS`. |
| `tests/shops/p14-shopsc-browser.mjs` | browser | about 2 minutes, run alone | Phase 14 shops, group C: a boat costing thousands asks twice and the second press buys; a part under 500 coins goes in at once, one over asks; changing tab disarms; a colour not paid for is drawn on the boat and Put it back restores her; a boat you cannot pay for is off with "You need N more"; the chandlery's six tabs, bait bought there goes in the box without changing the line, a lure it does not stock is refused; a lure held three times shows 3 of 3 with Buy off in the market's Tackle tab. |
| `tests/region/north-trade.mjs` | node | a few seconds | Ravenhithe's fish quay stall: its lists (stockfish, wool, tar, the drysuit and the pantry goods sold; cod, halibut, herring and the coral chain's pearl shell bought), prices and stock as at home, its buttons headless (the drysuit sets `state.g.upgrades.drysuit`, coldwater.js reads it), co-op host and guest, the keeper's two spells at the stall and her hours, the boat shed's E and its region yard (the fjord boat only); home's and the coral chain's prices and yard lists as before. |
| `tests/cook/north-cook-node.mjs` | node | a few seconds | The north's five dishes: fish, goods and teachers line up with people.js; each cooks; Margit's drink needs no fish, and drinking it empties the cold meter through coldwater.js `cold.warm` (normal and survival mode); other dishes leave the meter alone; the warmth buff counts in the north's cold water. |
| `tests/cook/fire-node.mjs` | node | a few seconds | Phase 14 fixes from the activities audit (stub DOM, real state, activities and cooking): E at the Driftwood Key fire opens the cook panel and its fire tab holds the story and sleep (A-01); E at a beach fire opens the same panel, a fish is cooked only when picked, sleep stays on offer, and in survival mode the fish fills the food meter (A-02, A-03); all fifteen Gullhaven posters are live and a common find is handed over from the pocket (A-04); the Price list is exactly what the stall buys (B-01); Ravenhithe's racks dry with no salt (A-05); the hold is out of reach at the smokehouse and racks unless the boat is alongside (A-07). Prints `ALL PASS`. |
| `tests/region/north-boats.mjs` | node | about 20 s | Ravenhithe's town boats: every path in the north's own water (4 m deep, off the walls, the skerries and the pack ice), where each boat is from the game clock alone, two to four under way by day, the far models, and the near build through the boat kit, step by step and timed. |
| `tests/region/north-life.mjs` | node | about 2 s | The north's big animals (Phase 13 task 2.3): the bubble-net feeding, the orca pod and the seal ledges only in the north; their odds by place and hour; the whales lunge at a slant and at different moments; home and coral encounter rolls unchanged in a seeded run; host and guest see the same bout, pass and seals through `sharedDay`; the eider and the white-tailed eagle kept off the home bird list. |
| `tests/region/north-animals-shots.mjs` | browser | about 2 min | Pictures for a look by eye: the bubble ring, the herring boil, the lunge from a boat about 40 m off, the jaws close to (front and side), the gulls, the spiral from below, the orcas, the seals on a ledge, Puffin Stack, its ledges and its puffins (long lens), in `p4shots/north-animals/`. |
| `tests/region/north-story.mjs` | node | about 2 s | The cold north's wreck, cairns and discs (Phase 13 task 2.6): the Kenwyn's text, her seven points streamed, reachable, taken and saved through a reload, her loot priced from the start; the five cairns on land on the fjord's shores, in order from the Ice Wall to the mouth, each sight line clear of the ground, the last on the Long Gate of Tavaren where the coral line crosses; the thread read start to end in a real save ("Two lines" waits for the reef stones too); the system's E points, card, journal page and toast; the home ten and coral three discs hashed as on main, the north's three placed, picked up with E, saved. Prints `ALL PASS`. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-story-shots.mjs [dir] [names]` | browser | about 8 min | Pictures for a look by eye (default p13shots/story/): the Kenwyn from a diver 15 m off, each cairn from the helm of a boat at anchor off it, the sky cairn from a swimmer below, each disc's place. |

### Ice, weather and the lights

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `tests/region/north-ice.mjs` | node | about 30 s | The bergs and the Ice Wall's calving (task 2.2) and the pack ice (task 3.3, section 7): 80 berg paths in water, clear of the walls, out on the ebb, grounding on the Sill; two players see each berg alike at four frame rates; a boat that meets one takes a hit and the sentence; the calving wave; the floe field from the seed and the clock, alike for two frame rates and a guest on another day, the drag only in the ice (outside it the speed is not touched). damage.js's own tests are unchanged. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-pack-run.mjs [--sail]` | browser | a few minutes, run alone | The fjord boat rowed (or sailed) up the pack's open lead to within 110 m of the Ice Wall with A and D only, slowed by the ice, never leaving the lead. |
| `tests/region/north-ice-shots.mjs [names]`, `tests/region/north-pack-shots.mjs [names]` | browser | a few minutes each, run alone | Pictures for a look by eye (p13shots/ice/, p13shots/pack/): a berg from the water, from below and from the helm, the calving and its wave, the pack from the helm, from the air and in the lead. No verdict. |
| `node --import ./tests/zone/on-index.mjs tests/wx/north-weather.mjs` | node | a few seconds | The cold north's weather and lights (task 3.2): home and coral weather runs (2400 s of every output, the rain mesh's uniforms, 40 days of weather.at) and home's aurora nights hash as pinned on main, with no snow, smoke, fall wind or air there; the north's air by hour and place, snow and rain by place and hour, the fall wind down the fjord at night only (veer toward the mouth, stronger wind), sea smoke on cold still nights only, the rain mesh falling as snow, more gales than home, a co-op guest matching the host with no new snapshot field, and the aurora's odds (about 6 nights in 10). Prints `ALL PASS`. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/wx/north-shots.mjs [dir] [aurora mirror snow smoke]` | browser | about 2 min | Pictures of the north's lights in the fjord (and low over the water), a snow shower by the Ice Wall and sea smoke, with the weather and sky state of each. |

### Getting there, the gate, saves and co-op

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `tests/voyage/farsea-north.mjs` | node | about 4 s | The voyage north (task 3.1): Tam's rumour from day 10 on the real town, the chart, arrival, the planner's way home from the north (the home harbours, never the north's islands under the home sea's name), the compass's region waypoints, the cold coast's signs (over 3000 seeded checks; the seeded runs near the chain and mid-ocean as on main). |
| `tests/region/voyage-north.mjs` | browser | about 4 min, run alone | Home to Ravenhithe on a watch and back home in one page, by real clicks at the tavern and on the World chart, the compass checked at each end and half way. In demo-check. |
| `tests/region/north-gate.mjs` | browser | about 2 min, run alone | The region gate at every place in the north (the town, the stall, the quay, Kelp Sound, the Sill, the Ice Wall, the pack, the skerries, the approaches, the snowfield and the glacier, and the home sea's and the coral chain's own coordinates inside the ring): no home-bound module runs, every interactable, animal, bite and disc is the north's, each later task's block (kelp, animals, town, stall, ice, cairns, weather, leaks). In demo-check. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-tour.mjs` | browser | long (the voyage out), run alone | A scripted tour from a new save (task 3.7): the rumour and the waypoint by real clicks, a watch to Ravenhithe, the town walked and Old Margit's drink learnt, the stall (the drysuit, crowberries, honey), the boat shed (the fjord boat), a reach and 400 m rowed up the lead, a cod landed, dives in Kelp Sound and under a berg's keel, the meter filling at the drysuit's rate, the drink cooked at the hall hearth and drunk, Puffin Stack photographed, the first cairn read. Not in demo-check. |
| `tests/region/north-saves-node.mjs` | node | a few seconds | Phase 13 task 3.4: what the north keeps in a save comes back the same through its owners: the Ravenhithe stall, the dishes taught, the cairns read (cairns.js), the Kenwyn's finds, pages and loot, the north's discs, the cold meter (coldwater.js) and the drysuit, the fjord boat owned and sailed; the fixture `tests/saves/fixtures/history/v3-north.json` (regenerate with `TW_WRITE_NORTH_FIXTURE=1`) and the older v3 saves load with no step; the four places (Ravenhithe on foot, the Kenwyn dive, the helm under way, the pack ice) load in the north through the loader, the pack rebuilt from the saved clock with no floe over her; a co-op guest's save keeps its own stall. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-saves.mjs` | browser | a few minutes, run alone | Four saves made in the page (on foot by the stall, diving on the Kenwyn, at the helm of the fjord boat under way, at her helm in the pack ice), the town one Continued in a fresh page by a real click and the others loaded in turn, each where it was made; no console errors. |
| `tests/region/north-coop-node.mjs` | node | about 30 s | Four players in the north (task 3.5): the fleet crossing and Join the fleet for three guests, the stall alike on four save days, each player's own drysuit and cold meter, the townspeople, the bergs and town boats alike at four frame rates and four save days (apart without the `sharedDay` fix), the bubble net and the orca pass, the host's gusts, snow and aurora, the fjord boat's four places. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/region/north-coop4.mjs` | browser, four pages | about 2 min, run alone | The host in the north, one guest carried across at the helm, two Join the fleet; no desync over 0.05 m; people, bergs, town boats, wind and the host's day alike; two drysuits; four aboard the fjord boat; two guests in the water chill on their own pages; no console errors. The pack ice and the cairns are not in it yet. |
| `tests/region/region-leaks.mjs` | node | a few seconds | No home species where a region does not list it: seeded critters, schools and shark census runs at home and in the chain (and the chain's sealife run and rod list) are pinned; in the north and the far coral chain every critter (hand-made kinds, friends, data species), journal sighting, line, sealife species, shark and encounter is on the package's list, and no curious grouper follows the diver. The browser half is the leak block of `north-gate.mjs` and `coral-gate.mjs`. |

### Boats, cabins and the camera

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/deck/partboxes-node.mjs [--strict]` | node | about 35 s | Phase 14 (B2-02, B2-03, B2-14): every part that stands on the walked deck, alone at every level on every boat, is walked round by crew.js's own constrain() and keeps the way; every part fitted at once has the boxes it has alone; all legal fit-outs (about 8,000, a part's boxes over all its levels): the walker reaches the bare deck's stern and bow; fit-outs that keep the way only by leaving a box out are printed as WAIT on the boats where parts2.js placement fills both side decks (B2-10) and fail with `--strict` or on any other boat; the ketch's own chests are boxes with her side decks open past them; the catamaran's walked height on her hull decks and bridge deck against the model's surface, her hull trunks walked round, her bows reached. Prints `ALL PASS`. |
| `tests/yard/polars.mjs --tier=15`, `tests/voyage/polars.mjs`, `tests/ship/small-clip-node.mjs`, `tests/ship/big-clip-node.mjs 15 --turns --fine`, `tests/caves/fit.mjs`, `tests/hulls/hulls-node.mjs`, `tests/deck/deck-node.mjs` | node | as before | The fjord boat (task 1.5, tier 15, `tierOf('fjordboat')`) in every boat gate: her polars and voyage rows, no clashes through a tack and a gybe, her oars in `ROW_TIERS`. `big-clip-node 15 --turns --fine` is in demo-check's fine run (about 20 s for her). |
| `tests/fleet/fjordboat-save-node.mjs` | node | a few seconds | A save aboard the fjord boat loads: her tier, parts, name and paint through state.js and cleanYard, the model rebuilt from the record, the co-op string. |
| `tests/fleet/fjordboat-shots.mjs <dir> [views] [--bare]` | browser | a few minutes | Her pictures from every side, by day and night, rowing and far off. No verdict. |
| `node --import ./tests/zone/on-index.mjs tests/cabin/walk-fwd-node.mjs` | node | a few seconds | The barque's walk forward below: from the ladder through the saloon's door into the hold and the half deck, searched every 5 cm with the player's own step rule, never into the cargo, the chests or the mast; every other cabin keeps its one rectangle. |
| `tests/cabin/walk.mjs` | browser | as before | Now walks forward longer in a long saloon (the barque's), still to the walk's end. Name parts to run a few boats at a time (`walk.mjs 0`, `walk.mjs 12`, `walk.mjs end`). In demo-check (cabins walk). |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/cam/freelook.mjs [--no-shots] [--frame-only] [--deck-only]` | browser | a few minutes, run alone | Free look: the view tilts up to about 64 degrees at the helm, on foot, on deck and swimming; the lens stays above the sea, the ground and the deck and is never under water; the subject stays in frame to -0.6 rad; aboard (`--deck-only`), the lens never inside a deckhouse or past the rail through a full turn; the default views hash as before. Shots to p4shots/freelook/. |
| `node --import ./tests/zone/on-index.mjs tests/move/transitions-node.mjs` | node | about 10 s | Moves between land, water, docks and boats (Phase 14 move), the real player.js, camera.js and crew.js on the whole ground (tests/move/node-rig.mjs): the camera's jerk wading in and out, climbing the Key's dock, jumping off it and on and off a boarding ladder; standing up under the Key's dock stays on the seabed (it used to lift you onto the deck); every island pier, jetty and quay can be climbed from the water; on a ladder each hand is on its own hold. Fails 17 checks on main before the fix. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/move/probe.mjs [out.json] [scenes]` | node | about 30 s | The measuring tool behind it: every frame (mode, root, pelvis, head, camera, hands, feet, in the boat's frame on a ladder) through each move, one JSON line a scene; `shoreHome` swims in at 48 spots round the Key. No verdict. |

### Performance (`tests/perf/`)

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `node tests/perf/views.mjs <label> --regions [--only=<view>]` | browser | about 35 min for all 28 region views | Adds the cold north's fifteen views (tasks 2.1 and 3.6) within `REGION_BUDGET.north` (1.3 M triangles, 320 calls) and every view's 1.7 M and 400: the arrival, Kelp Sound, the fjord walls, the Ice Wall, the town boats near, an aurora night, a snow squall, Ravenhithe at noon and dusk, under a berg, the Herring Grounds with humpbacks, the pack's lead, the voyage's landfall and its signs at sea, the fjord boat fitted out. In demo-check (`perf budget (regions)`), which fails if a coral or north view is missing. |
| `tests/perf/hitch-path.mjs --north [--check]` | browser | several minutes | The crossing into the north with the real frame loop, then the anchorage and two town boats built near, up the fjord to the Ice Wall, the town, the Kenwyn, the ice, the whales, Kelp Sound and dusk; `--check` fails on a program compiled after the warm or a frame over 100 ms of which the north's own builds took over 30 ms. Passes (task 3.6). Not in demo-check. |
| `tests/perf/region-memory.mjs [trips] [--no-north] [--heap-sample]` | browser | about 25 min for 20 trips | Each trip also goes to the north ('fjord': the anchorage, the town and a town boat built near; 'ice': the pack's lead) and the day leg runs after the trips. Five trips (the default, in demo-check, about 8 minutes): task 4.1 ran it twice; every return home and every stop passed both times, and the day leg failed once by a hair (noons 384, 405, 426 geometries, the limit 40 over the first; the second day +21, the limit 20) and passed once (386, 426, 419). It sits at its limit. Twenty trips fail two "no steady growth" checks (the cay +21, the ice stop +26, limit 20), a step after the first reading and not a climb (BACKLOG, task 3.6 second pass). |
| `node --import ./tests/zone/on-index.mjs tests/perf/build-steps-node.mjs` | node | about 15 s | Also: a boat model built in four steps (`buildBoatModelSteps`, the town boats' `fine` build) hashes the same as the whole one, with other boats built between the steps. Phase 14: the fit-out in parts (`refitBoatModelSteps`; the fjord boat's in 8, no fit-out over `REFIT_STEPS_MAX`) gives `refitBoatModel`'s boat for the fjord boat, the outrigger and two keelboats with another boat refitted between the parts, the caller's colours and roller between the parts; kitWarm fine draws the boat once. |

| `node --import ./tests/zone/on-index.mjs tests/perf/build-steps-node.mjs` | node | about 15 s | Also: a boat model built in four steps (`buildBoatModelSteps`, the town boats' `fine` build) hashes the same as the whole one, with other boats built between the steps. |

### Pause, the guest's calendar and the guest's boat (Phase 14)

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/pause/holds.mjs` | node | about 2 s | The counted pause (`pause.js`): holds by name, the order of events that froze the game on the sleep card run the old way and with holds, 20 000 random orders of eight holders, a holder that never releases, writing `state.paused` from a test, and that no game source writes `state.paused`. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/pause/play.mjs` | browser | about 1 min, run alone | Esc pressed and the pause menu opened and closed over the "slept until morning" card, the market bed's card and the "Loading the sea where you saved" cover (a save in the proving ground, its package held back 4 s); after each the game runs: nothing holds the pause and the clock moves. No console errors. |
| `node --import ./tests/zone/on-index.mjs tests/coop/clock-follow.mjs` | node | about 2 s | A guest's day and time follow the host's (`coopclock-rules.js`): the page's loop replayed through three midnights with the guest 0.02 to 40 s ahead of or behind the host (the old rule is shown to fail it), a guest on another day number, a host that sleeps, the rounded 1200, a slow guest clock. |
| `node --import ./tests/zone/on-index.mjs tests/coop/own-boat.mjs` | node | about 1 s | What happens to a guest's own boat when the session ends (`coopboat-rules.js`): stays under a guest aboard, goes back where she lay for a guest ashore, anchored where she is otherwise; and that `crew.js` records and applies it. |
| `node --import ./tests/zone/on-index.mjs tests/spear/station-node.mjs` | node | under 1 s | The snapper at a cleaner station are spear targets (critters.spearNear): every client that is out is a hit where it is, a real length inside the species' size; take() sends it away, the rest of the line leaves, customers come back later; bluestripe snapper in the far coral chain, none in the north. Fails on main before the fix (no client hits). |
| `node --import ./tests/zone/on-index.mjs tests/spear/feel-node.mjs` | node | about 2 s | Where the spear point goes in and whether it holds: the shaft flown as player.js flies it at a red snapper from every side (still and swimming, led and not, 1158 throws) scores where it is drawn going in (spear.js placement), side shots at the middle are never tail shots, straight behind is a tail shot and straight ahead a head shot, the aim ring agrees; with the dice at 0.3 gill, body and tail shots on a 2 kg snapper hold, a big one shot behind the gills is landed and one shot in the tail tears. Fails on wip/p14-stage before the fix (e90bcf4): placement read the tip short of the body, and a hiding constant named HOLD hid the hold table so every gill and body shot over 1.5 kg tore. |
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/spear/snapper.mjs` | browser | about 3 min, run alone | Through the real aim and throw, up to three throws each, side on, then from a rear and a front quarter (90, 120, 60 degrees off the nose): a red snapper at a cleaner station and one in a school lock on every throw, one of each is speared, logged as a spear catch and gone from the water, and every hit anywhere but the tail is landed (the dice at 0.3). |

| `node --import ./tests/zone/on-index.mjs tests/coop/coop2-node.mjs` | node | about 20 s | Prints `ALL PASS`: a watch waits while the host's menu is open (C11); the host publishes its voyage's stores and a guest with the fleet reads them, a guest ashore at home does not (C19); requests are never dropped, a full queue refuses with a line and the gift comes back (C13, source checks); the world chart's "You" is the player ashore (C20); a guest's Continue keeps its place. |
| `node --import ./tests/zone/on-index.mjs tests/coop/coop2-browser.mjs` | browser (two pages, local BroadcastChannel) | about 4 min | Prints `ALL PASS`: the same in the page with a host and a guest: the guest's "You" ashore, 22 Key fund gifts while the host's page is busy, the guest's Quit to title and Continue ashore, the guest's stores line and planner on the open sea, the host's watch with the menu open. |


## The full run (Phase 14: `tests/p14/fullrun.mjs`)

One save played through every system, as a player would: E at the prompt the game shows, the panels' own buttons with the real
mouse, the keys from the Controls card. The `__tw` hooks only skip waiting: long sails and walks are placed (the boat is put
alongside a berth, the player is stood by the thing), the clock is moved to the hour a thing needs, and the bite is hurried
with the fishing module's own switch. Buying, cooking, selling, saving and loading are never done by a hook. The two
exceptions are said in the output as notes: the guest's fish in the co-op step is given (catching one is waiting), and where
a real control fails the step says so as a FAIL and then goes on by a hook so the later steps still run.

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `flock $S/browser.lock node --import ./tests/zone/on-index.mjs tests/p14/fullrun.mjs` | browser | about 10 min, run alone | All 16 steps below on one save. In demo-check (full mode). |
| `... tests/p14/fullrun.mjs --to=save` | browser | about 4 min | The home half: steps 1 to 7. |
| `... tests/p14/fullrun.mjs --from=gull` | browser | about 6 min | The rest, from the files the first half left (see `--dir`). |
| `... tests/p14/fullrun.mjs --only=raven` | browser | 1 to 3 min | One step, from the step before it. |

Steps (`--list` prints them): `new` (title, New game, the character maker), `hour` (the guided first hour), `key` (the
chandlery, the Key's market, rod, cast net, a pot), `ashore` (sell, claim, build, cook, sleep, smoke, dry, craft), `yard`
(shipyard parts, a chart, trade goods, a hired hand, the cat, the pot hauled), `wreck` (the dive on the home wreck), `save`
(Save game, a new page, Continue, everything compared), `gull` (trade counter, quay market, an order, the tavern, the job
board), `north` (the world chart, a watch from the pause menu, the open sea, landfall), `raven` (cold water, the quay, the
stall and the drysuit, hearth, smokehouse, racks, a cold dive), `ice` (the fjord boat from the shed, rowed into the pack,
the sloop again), `save2` (save and Continue in the north), `home` (the voyage home, the northern goods sold), `coop` (a
second page joins with the game code; both cook, a gift, both sleep, the guest leaves), `sleep`, `title` (Quit to title,
Save and quit, Continue).

How it stays the same from run to run: the page is frozen and undrawn from its first frame and moves only through
`advance()` in 1/30 s steps; `Math.random` is seeded (`--seed`, default 14) with separate streams for the simulation, for
animation frames and for events. After each step the browser's saved files are written to `--dir` (default `tw-fullrun` in
the OS temp directory) as `after-<step>.json`; `--from=<step>` loads the files of the step before it and comes in through
the title screen's Continue. What is not the same from run to run: builders that budget their work by the real clock, the
cooking bar (real time), and co-op messages between two pages.

After every step it checks that no panel or pause is left up and that the console has no error, and prints a table: wall
seconds, game seconds, the longest simulation step, the mean, the steps over 50 ms, the JS heap and the scene's object count.
Drawing is off, so the step times are the simulation's only; frame times belong to a run on a PC.

Checks look at what happened (coins, the bag, the save, where she lies), not at exact wording; prompts are matched by a loose
pattern. A failure is either a bug or a control that moved: the line says which button or prompt was not there and what was
on screen.


## Island shapes and the walking slope (Phase 14, islandsC)

| Command | Runs | Time | What it checks |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/land/walk-slope-node.mjs [island,...]` | node | about 25 s | The walking slope limit (player.js `SLOPE_MAX`, `SLIDE_AT`) on the real islands: every trail and footpath walks both ways, Brightwater's and Ravenhithe's routes walk, every place reached at the old limit (KEEP places, trail ends, docks, summits, layout sites, cairns) is still reached, the Longfjord walls cannot be climbed from the shore, and a walker coming ashore at Puffin Stack stays at the foot of its faces. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/land/landforms14-node.mjs` | node | about 20 s | Pins the island review's shape fixes: the Skerries in clusters with reefs and the seal ledges where they were, Puffin Stack's height and sheer foot, Ringwater's uneven ring with the Gate, Manta Rock and the motu where they were and an islet at the Gate, Shearwater's summit at the layout's height and off the middle with no six-fold star, Stillwater Rock's zawn and blowhole, the cays' shapes, bird rock and low-water bar, and far versions with about as many trees as the near ones. Prints `ALL PASS`. |
| `node --import ./tests/zone/on-index.mjs tests/land/ways-node.mjs` | node | a second or two | The footpaths the ground draws (ground-ways.js): the map holds the true distance to each path's edge, is built in short steps, one island's at a time, keeps its place when the origin moves and is always freed; the shader text; each island's ways of one surface. |
| `node --import ./tests/zone/on-index.mjs tests/land/ground-detail-node.mjs` | node | a second or two | The ground up close (ground-detail.js) and its painted texture (ground-tex.js): the texture tiles without a seam, is level and is made once; the shader reads it at most three times, never with a derivative inside a branch; switched off, the ground's shader is what it was; the grass marks average to 1 and keep their place when the origin moves. |
| `node --import ./tests/zone/on-index.mjs tests/land/rock-look-node.mjs` | node | a second or two | Rock on steep ground (rock-look.js): `v` 1 builds exactly the old text, off builds none, `v` 2 the new one with at most three texture reads a pixel; ground, cliff faces and boulders share the one texture. |
| `node --import ./tests/zone/on-index.mjs tests/land/tile-morph-node.mjs` | node | about 25 s | New ground tiles ease from their parent (tile-morph.js): the first frame of a split draws exactly the parent's surface, a finished tile is the plain one bit for bit; it runs on splits and merges but not on a first load or a teleport; turning round, a rebuild and a move of the origin half way; the shadow stand-in stays put while its tile eases and lies under what is drawn; the pool gets every set back, skirts cover the cracks, build time (compared on the spot: run it on a quiet machine) and no buffer leaks. |
| `node --import ./tests/zone/on-index.mjs tests/isle/farmarks-node.mjs` | node | about 15 s | The islands' far versions (farmarks.js, world.js): Driftwood Key's far palms stand where the real ones do and never with them; Palm Ring sailed up to and away from changes over without a frame without trees; `MARK.on = false` changes in one frame. |

## Plant layers of the far regions (Phase 14: `tests/flora/regions-node.mjs`)

| Command | Kind | Time | What it proves |
|---|---|---|---|
| `node --import ./tests/zone/on-index.mjs tests/flora/regions-node.mjs [island,...]` | node | about 15 s | The plants of the islands review (I-02, I-03, I-14, I-17, I-19): the new plants (buttonwood, Turk's cap, coconut sprout; the north's birch, heather, crowberry, thrift, bog cotton, lichen) build within their triangle allowance with a lighter far look-alike and, the small ones, a draw distance; lod.js `lodSplit` farD drops what is past it; Gullhaven, Stillwater Rock, Whalebone, Emberpeak, Ringwater, Shearwater, Longfjord and the Skerries build with their layers through the frame ledger (flora.js's own steps under 30 ms), each layer places most of what it asks, nothing it placed floats or is swallowed, nothing stands on built ground (the island's `K.floraClear`, walls, walks, docks, trails), no plant of the wrong sea, nothing on islandsC's Gate islet, Stillwater Rock's zawn or the Lantern Cays' low-water bar, Ringwater's, Shearwater's and the Skerries' near groups, plants and all, draw under their 250000-triangle cap, and what the new sets draw from each island's landing or town stays under an allowance (at most six new sets an island); the Tangle Isles' low ground under the canopy is mud and olive, not lawn. |

`tests/flora/node.mjs` (the home islands' layers and trails) checks the band of a layer only for flora.js's own instances of a
key (past `K.floraFrom`), since a Phase 14 layer may add to a key the island places itself.
