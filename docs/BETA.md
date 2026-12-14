# Tidewright closed beta (Phase 9, wave 5)

Written 14 December 2026 on wip/p9-beta. ROADMAP Phase 9 ends with a closed beta: a beta build, a short feedback form and
a task per reported bug, with the Steam page drafts started alongside (docs/STEAM-PAGE.md, docs/STEAM-ART.md). Nothing
in this wave is public: the build is not published, no tester is invited and nothing is set up on Steam or any other
service until Colin says so.

## What the beta build is

- **One version** for the web link and the desktop app: `VERSION` in `beta-rules.js`, now `0.9.4-beta.1`, shown as
  "Closed beta 0.9.4 (beta 1)". `desktop/package.json` carries the same string (it becomes the exe's version and the
  first line of each run in the desktop log); `tests/beta/beta-node.mjs` and `tests/desktop/check.mjs` fail if the two
  drift apart. The page title reads "Tidewright · Closed beta 0.9.4".
- **The beta label**: a small "Tidewright beta 0.9.4" at the bottom centre of the screen, so every screenshot in a bug
  report shows the version. It hides with the HUD (H) and in photo mode. `CHANNEL = 'release'` in beta-rules.js turns it
  off for the early-access build.
- **The error log** (beta.js): from the moment the page loads it keeps the last 30 errors of the run in memory:
  uncaught errors, failed promises, files that failed to load and `console.error` lines, each with a count and the time
  into the run. Links and paths are cut to the file name, user folders and e-mail addresses are taken out (`scrub` in
  beta-rules.js). Nothing is stored or sent. The first uncaught error of a run shows one line: "Something went wrong in
  the game. If you notice a problem, report it from the pause menu with Send feedback."
- **The desktop log** (already there): `%APPDATA%\Tidewright\logs\tidewright.log`, every console warning and error, the
  GPU status, crashes of the page. The crash dialog now asks the player to send feedback after restarting.

## Send feedback

"Send feedback" is on the title screen and the pause menu. The panel asks:

1. What kind: "Something is wrong", "An idea or a wish" or "Something else".
2. In a few words (the title, 120 characters).
3. What happened and what they were doing (up to 4,000 characters).
4. "Include game details", on by default, with "See exactly what the report holds" showing the whole report as it will go.

Game details are: the version; web link (browser and system) or desktop app (Electron and Chrome versions, GPU status,
whether Steam is running); the graphics card's name; window size and pixel ratio; the graphics preset and settings; the
frame rate and 1% low; the game mode and in-game day and time; walking, swimming, diving or at the helm, the position to the
metre and the depth; the boat; solo or co-op and how many players; minutes played this run; the error log; and in the
desktop app the last 60 lines of the desktop log with the Windows user folder shown as `~`. Never the player's name, co-op
codes or the saved game.

Then the player can:

- **Copy report**: the whole report as text, to paste into a message.
- **Save as a file**: the desktop app writes `%APPDATA%\Tidewright\reports\tidewright-report-<date>-<time>.txt` (the
  newest 20 are kept) and opens that folder; the web link downloads the same text file.
- **Send report** (only once a destination is set, below): opens the report in the player's own browser, ready to post.

### Where reports go (Colin's decision)

`FEEDBACK` in beta-rules.js is empty, so today testers copy or save the report and send it to Colin. Three ways to
make "Send report" work, in the order I suggest:

| Option | How it works for a tester | For the feedback loop | To set it up |
|---|---|---|---|
| **A. A private GitHub repository for beta issues** (suggested), for example `tidewright-beta` | "Send report" opens a new GitHub issue with the title, the text, the details and the labels `beta` and `bug`/`idea`/`feedback` filled in; they check it and press Submit | Claude can read the issues and open one Duet task per bug, and close the issue when its fix merges | Colin creates the repository (private, issues on, labels `beta`, `bug`, `idea`, `feedback`) and invites each tester as a collaborator; then set `FEEDBACK.github = { owner, repo }` |
| B. A form (Google Forms, Tally or similar) | The report is copied, the form opens, they paste it in; no account needed | Colin exports or forwards the answers; Claude can read a shared sheet of answers if it is connected | Colin makes the form; set `FEEDBACK.link` to its https address |
| C. Steam, later | A Steam Playtest or the game's Steam discussions | Needs the Steamworks app first | After the Steam app exists (TECH.md section 9) |

Testers without a GitHub account can still Copy or Save in every case. The game repository itself stays private and
is not the destination: testers would see the code.

### A task per reported bug

Once reports arrive (issues, form answers or files Colin forwards):

1. Colin asks in the Tidewright channel ("triage the beta reports"), or a routine does it on a schedule if he sets one up.
2. Claude reads the new reports, merges duplicates, and gives each real bug one Duet task with the report's words, the
   version, the game details and the errors, plus a severity: crash or save loss first, then broken progress, then the
   rest. Ideas go to a list in docs/BACKLOG.md for Colin to pick from, not into tasks.
3. Each fix goes on its own branch and merges as the other waves did; the issue (with option A) gets a comment naming
   the fixed version.
4. A new beta build bumps `VERSION` (`0.9.4-beta.2`) in beta-rules.js, desktop/package.json and its lock file, and the
   page title, so reports say which build they came from.

## Getting the build to testers (Colin's decision; nothing done yet)

- **Web link**: the claude.ai publish copy (build-publish.py) as before. Anyone with the link can play, so share it
  only with the testers.
- **Desktop app**: `cd desktop`, `npm install`, `npm run build:win`, then zip `desktop/dist/win-unpacked` (about 320 MB)
  and share it privately. Windows SmartScreen warns about an unsigned exe ("More info", "Run anyway"); the Steam app ID
  is still a placeholder, so Steam invites are off in this build (DESKTOP.md). Once the Steamworks app exists, Steam
  Playtest or a beta branch with keys is the better way.
- The tester welcome note below is a draft for Colin to send.

### Draft welcome note for testers

> Thanks for testing Tidewright, an open-sea sailing, fishing and diving game. This is a closed beta, so please don't
> share the build or the link.
>
> Play however you like. When something looks wrong, feels wrong or breaks, open the pause menu (Esc) and choose
> Send feedback. Keep "Include game details" on: it tells me your version, graphics card and where you were, and
> never your name or your save. Then copy the report or save it as a file and send it to me.
>
> Things I'd love to hear about: anything that crashes or loses progress, places you got stuck, the first hour
> (was it clear what to do?), how the frame rate feels on your PC, and what you enjoyed most.

## Checks

`node tests/beta/beta-node.mjs` (node only): one version everywhere, the error log, scrubbing, the report with details
on and off, the GitHub link (off until set, filled in, always under the address limit), desktop/reports.js (saving,
keeping 20, refusing empty or huge reports, the log tail without the user folder) and beta.js loading without a window.
`node tests/desktop/check.mjs` runs it too and checks the report channels.

The panel itself, the label, the copy, the download and the desktop reports folder need a real browser and PC: see
"Closed beta (wip/p9-beta)" in docs/BACKLOG.md.
