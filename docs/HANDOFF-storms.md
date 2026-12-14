# Handoff: storms (branch wip/p8-storms, finished on wip/p9-storms)

## Done
- `rogue.js`: the old big wave ('sea') and the wall of water ('wall'), the bow-on rule (`meetShare`, `meetWave`), warnings held on screen, spume, co-op snapshot (8 numbers in `w.wx.r`).
- `waterspouts.js`: spouts as a pure function of the weather clock (`spoutOf`), stages, funnel and spray, marks on the sea, push and throw (one throw per pass, 25 s before it can throw again), hand-made spout synced in `w.wx.p`.
- Hooks: `weather.js` (makes and steps both, `glassNote`, snapshot/apply), `ocean.js` (`uRogueC`, `setRogue` shape fields, `uSpout`/`uSpoutB`, `setSpout`, `boat.shove`), `dive.js` (one uniform), `parts2.js` (barometer reads `weather.glassNote`). `ship.js` needed no edit.
- Passing: `tests/ship/trace.mjs new --no-gust` IDENTICAL; `tests/wx/rogue-rules.mjs` (14 checks); `tests/wx/spout-rules.mjs` (14 checks); `tests/wx/storms-play.mjs` (browser, 7 checks, no console errors); `tests/lint/tests-lint.mjs tests/wx`.

- 14 Dec (wip/p9-storms, review fixes): `setSpout(null)` clears the streaks and ring too; the weather's own spouts stay away while the weather is forced calm, breezy or fog (`quiet` from weather.js), and `spouts.auto = false` switches them off for tests (not shared in co-op); `SPOUT.draw` is the inward pull (2, what the tests are tuned to) and `SPOUT.drawn` the number of looks.

## Half done
- `tests/wx/coop-storms.mjs` has never passed. On the shared machine (load 30 to 60 on 4 cores) one `advance` step kept a page busy for 4 to 6 s of real time, and `net.js` drops a session after 5 s of silence (`HOST_SILENT`), so the guest fell back to solo before the wall was thrown. The test now prints the link state and the longest step so this is visible. The last change (a warm-up second before hosting) was not seen to finish. The node tests do cover snapshot/apply for both dangers.
- Spout pictures were not re-shot after the last look changes (dark spot drawn after the sky reflection, stouter funnel far off). Wall pictures were checked and read well.

## To do next
1. Run `node --import ./tests/zone/on-index.mjs tests/wx/coop-storms.mjs` on a quiet machine; fix what it finds.
2. `node --import ./tests/zone/on-index.mjs tests/wx/storm-shots.mjs <outDir> spout` and look at the pictures.
3. Run `tests/perf/views.mjs` (budget) and `tests/zone/eloop.mjs` (console errors): neither was run on this branch.
4. Season weighting: spouts use a fixed warmth of 0.6 until the calendar is wired, one line where seasons are set up:
   `setSpoutSeason((T) => clamp((R.waterTemp(Math.floor(T / 1200) + 1, off, 12) - 26.2) / 3.3, 0, 1))`.
5. Add the new tests to docs/TESTING.md and the demo check if the lead wants them there.

## Known gaps
- Trader and other computer-sailed boats are not moved by a spout. The wall has no sound of its own.
- After a spout throw the damage line still reads "A breaking wave knocked her down" (damage-rules.js, not edited); the spout is named first and the swim hint follows.
- A wall thrown by hand with a lead under 22 s warns the host at once and a guest only at "brace" (the weather's own walls lead by 30 s).
- While in danger the barometer shows the danger note in place of the forecast.
- `tests/wx/rogue.js` (old probe) uses a position that is now shallow.
