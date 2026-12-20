# Tidewright desktop app (Electron, Windows first)

The Steam build of Tidewright is the web game in an Electron window, as decided in docs/TECH.md section 15 (14 December
2026): stay on the web code, Electron, Windows only for now. Everything for it lives in `desktop/`. The web game is
unchanged: `python3 -m http.server 8000` and the claude.ai publish copy (build-publish.py) work as before, and no game
file depends on `desktop/`.

## Running it

You need Node 20 or newer. On the PC, from the repository:

    cd desktop
    npm install          # Electron 45.7.0, electron-builder 26.18.0 and steamworks.js 0.4.0, pinned in package.json and package-lock.json
    npm start            # opens the game from the repository's own files (dev mode)
    npm run build:win    # copies the game into desktop/build/game, then writes desktop/dist/win-unpacked
    npm run check        # the node checks (tests/desktop/check.mjs, steam-coop.mjs and steam-achievements.mjs)

`desktop/dist/win-unpacked/Tidewright.exe` is the game. That whole folder is what Steam installs.

Building the Windows app on Windows also sets the exe's icon and version details; a build on another system needs
`-c.win.signAndEditExecutable=false` and gets Electron's own icon. Put a 256 x 256 `icon.ico` in
`desktop/build-resources/` to give the exe Tidewright's icon (none exists yet).

## How it works

| File | What it does |
|---|---|
| `main.js` | The main process: registers the `app://` scheme, opens one window on `app://tidewright/index.html`, sets permissions, keeps a log |
| `protocol.js` | Serves the game's files to the window (module scripts do not load from `file://`), refuses any path outside the game folder |
| `preload.js` | Hands the page one object, `window.tidewrightDesktop` (`isDesktop`, `info()`, `quit()`, `saves`, `steam`, `reports`), and warns when WebGL is drawn in software |
| `reports.js` | Beta feedback reports saved as text files in `%APPDATA%\Tidewright\reports` (newest 20 kept), and the end of the desktop log with the Windows user folder shown as `~` (docs/BETA.md) |
| `saves.js` | Save games as files in `%APPDATA%\Tidewright\saves`, with backups (section "Saves as files with Steam Cloud") |
| `ipc.js` | The channel names between the window and the main process, and the ones reserved for the follow-on tasks |
| `steam.js` | Steam: the app ID placeholder, `initSteam()` (starts steamworks.js only when there is an app ID), and the co-op controller (lobbies, invites, P2P messages) |
| `game-files.js`, `stage.js` | Which repository files ship (index.html, the top-level modules, islands/, islands-extra/, species/, vendor/, sounds/) and the copy into `build/game` |
| `electron-builder.yml` | Packs the shell into `resources/app.asar` and the game as plain files in `resources/game` |
| `steam/` | SteamPipe upload script template (placeholders) |

Behaviour in the desktop app:

- **Saves** are files in `%APPDATA%\Tidewright\saves`, one per save (see "Saves as files with Steam Cloud" below), synced
  by Steam Auto-Cloud once it is set up. Settings, keys and volume stay in the window's own storage on each computer.
  Desktop and web-link saves are still separate.
- **The window** opens maximized at the desktop. Full screen is the game's own: Settings, or F9. It is the window's own full
  screen (`desktop:fullscreen`), not the page's Fullscreen API, so Esc never takes the game out of it. There is no menu bar.
- **Quit to desktop** appears on the title screen only in the desktop app (menu.js checks for `window.tidewrightDesktop`).
  Alt+F4 and the window's close button also quit; mid-game, the game saves first (as it now does on the web link when the
  tab closes). Quit to title without saving still discards.
- **The GPU**: the app asks Chromium for the high-performance GPU on laptops with two. If Chromium falls back to drawing
  WebGL in software (a blocklisted or missing driver), a red note at the top of the page says so.
- **Security**: the window is sandboxed with context isolation and no Node; it cannot leave `app://tidewright/`; an
  `https` link opens in the player's own browser; only full screen, pointer lock, keyboard lock and clipboard writes are
  allowed.
- **Co-op** goes through Steam when Steam is running for the game (see "Co-op on Steam" below). Without an app ID, or with
  Steam not running, the desktop app finds no transport and plays solo, as on any page outside claude.ai.
- **The log** is `%APPDATA%\Tidewright\logs\tidewright.log`: start-up, the GPU status, and every console warning and error
  from the page. It rolls over at 2 MB.
- **Version and feedback** (closed beta, docs/BETA.md): the app's version, `0.9.4-beta.1` in package.json, must equal
  `VERSION` in beta-rules.js (check.mjs fails otherwise). Send feedback (title screen and pause menu) adds the last 60 lines
  of the log to a report and can save it to `%APPDATA%\Tidewright\reports` and open that folder (channels
  `reports:save`, `reports:log-tail`, `reports:show`, answered only for the game's own window). When the page crashes,
  the dialog asks the player to send feedback after the restart.

Launch options (in a terminal after the exe, or as Steam launch options):

| Option | Effect |
|---|---|
| `"--query=play=1&hour=21"` | the page's query string, as on the web link (`?play=1` skips the title screen); keep the quotes in a terminal because of the `&` |
| `--devtools` | opens the developer tools (Ctrl+Shift+I toggles them); in dev mode Ctrl+Shift+I always works |
| `--dev` | treats the packaged exe like `npm start` for the developer tools key (it still loads the packaged game) |
| `--ignore-gpu-blocklist` | Chromium's own switch: draw on a GPU Chromium has blocklisted |
| `--steam-test-app` | dev runs only (`npm start -- --steam-test-app`): start Steam as Valve's test app 480 (Spacewar), to try co-op invites on two PCs before Tidewright has its own app ID; a packaged build ignores it |
| `+connect_lobby <id>` | Steam adds this when a friend's invite starts the game; the game then joins that friend |

## Seams for the follow-on tasks

**Saves as files with Steam Cloud** (TECH.md section 7): built, see the section below.

**Co-op through Steam invites**: built (14 December 2026), see "Co-op on Steam" below.

## Co-op on Steam

Colin's call of 14 December 2026 (TECH.md section 15): Steam lobbies and friend invites only, no paid server; the web link
keeps the claude.ai room. The web game's co-op (net.js) is unchanged; Steam is a third backend in net-transport.js.

- **Binding**: steamworks.js 0.4.0 (Node-API prebuilt for Windows x64, so it loads in Electron 45 without a rebuild). Its
  native file and `steam_api64.dll` are unpacked from app.asar (`asarUnpack` in electron-builder.yml); the Linux and Mac
  copies are left out of the build. The binding only loads when there is an app ID.
- **Hosting** opens a friends-only Steam lobby for 4, tagged `tw_game=tidewright`, `tw_room=tw-<code>` and `tw_proto`
  (the co-op version, `LOBBY_PROTO` in steam.js; bump it when the messages change in a way older builds cannot read). The
  host screen shows "Invite Steam friends" (the Steam overlay's invite dialog) instead of the code.
- **Joining**: a friend accepts the invite in Steam, or chooses Join Game on the host's name in the friends list. Steam
  tells the app (or starts it with `+connect_lobby <id>`), the app joins the lobby, checks it is a Tidewright game of the
  same co-op version, and hands the page the code; the lobby screen then joins at once with the name and colours last used
  (or the Steam name). An invite that arrives only as `+connect_lobby` on the command line (which any shortcut or link
  can pass) asks "Join your friend's game?" first. A friends-only lobby cannot be found by typing a code, so on Steam the
  Join screen explains invites instead. An invite while already in a game is refused with a note before Steam joins
  anything; an invite nobody takes is dropped after 2 minutes.
- **Messages**: the same presence rules as the claude.ai room (each member's whole presence, 4 KiB at most, coalesced about
  30 times a second, a heartbeat each second, hello and bye), sent as Steam P2P messages (reliable, in order, relayed by
  Steam: no server, no open ports). The main process only accepts P2P sessions from lobby-mates and only passes the page
  messages from members of its own lobby, naming the sender itself. A member who leaves the lobby, says bye or is silent for
  6 seconds is gone; net.js's own timeouts and "connection lost" work as on the web.
- **Overlay**: steam.js calls the binding's Electron overlay helper before `ready`; it switches Chromium to an in-process
  GPU and turns off direct composition, and repaints the window each frame so the overlay draws. Watch the frame rate in the
  PC checks.
- **Started outside Steam**: once the real app ID is in, a packaged exe started directly asks Steam to start it again
  (restartAppIfNecessary), so invites and the overlay work.
- **Before the real app ID**: `npm start -- --steam-test-app` on two PCs with two Steam accounts that are friends tries
  everything except an invite to a game that is not running (Steam would start Spacewar, not Tidewright).

The channels are in ipc.js (`steam:*`); `tests/desktop/steam-coop.mjs` runs the real controller, the real Steam backend and
the real net.js against a fake Steam in Node (host, invite, join, presence, requests, leave, and the refusals).

## Saves as files with Steam Cloud

| Piece | Job |
|---|---|
| `save-store.js` (game) | The one place saves are read and written. Web link: localStorage, as before. Desktop: files through `window.tidewrightDesktop.saves`. Used by state.js (both save slots), menu.js and creative.js (the Continue lines), wildlife.js, birding.js and boatlooks.js (the photo albums). |
| `desktop/saves.js` | The files: `<userData>\saves\<save name>.json`, written to a temp file then renamed, the last 3 copies of each in `saves\backups` |
| `desktop/main.js`, `preload.js`, `ipc.js` | Eight `saves:*` channels, answered only for the game window and only for the four save names below |

- **What is a file**: `tidewright.save.v1` (the game), `tidewright.save.creative.v1` (the Creative sandbox),
  `tidewright.photos.v1` and `tidewright.birdposes.v1` (photo albums), each as `<name>.json`. Nothing else.
- **Reading**: all of them once, when the page starts, so the game reads them as before (no waiting).
- **Writing**: the autosave and the game's event saves go to the disk in the background, at most one write per save every
  1.5 s. A manual save, Quit to title with save, and closing the window write before they return, so a failure shows
  at once on the pause menu. A background write that fails shows a toast (at most every 30 s) and a line in the log.
- **Backups**: `saves\backups\<name>.1.json` (newest) to `.3.json`. A new backup at the first save of each run, then at most
  one per 10 minutes, and always before a save is deleted. To go back to one: quit the game, copy it over
  `saves\<name>.json` without the `.1`.
- **First run**: saves already in the app's window storage (from the wip/p9-desktop build) move into files once and stay
  in window storage as a spare. If a file is already there, the file wins and the window-storage save is kept as
  `saves\backups\<name>.from-browser-storage.json`.
- **Save on close**: index.html saves on `pagehide` and `beforeunload` once a game is under way (web link too), and only
  over the page's own save (state.saveOnClose): not if another tab saved since, nor from a `?play` link that never loaded
  or started a game.
- **Windows**: the rename that finishes a write is tried again up to 5 times when an antivirus or the Steam client holds
  the old file for a moment.

**Steam Auto-Cloud** (Steamworks, App Admin, Cloud, once Tidewright has an app; nothing in code):

| Setting | Value |
|---|---|
| Byte quota per user | 200 MB (a save is a few hundred kB; the photo albums can reach a few MB) |
| Number of files allowed per user | 20 |
| Root override / Root | `WinAppDataRoaming` |
| Subdirectory | `Tidewright/saves` |
| Pattern | `*.json` |
| OS | Windows |
| Recursive | off (the backups folder stays on each PC) |

Steam downloads the files before the game starts and uploads them after it closes, so the game needs no Steam calls for
this. If two PCs both changed a save offline, Steam asks the player which to keep.

## Steam achievements, stats, rich presence

See docs/STEAM-ACHIEVEMENTS.md for the list to enter on the Steamworks site. The page calls `window.tidewrightDesktop.steam`
(`unlockAchievement`, `setStat`, `setPresence`, plus the existing `status`); `desktop/steam.js` checks every name (`TW_` and capitals)
and value before it reaches the binding, and does nothing without Steam. `status()` now carries `code`: `no-app-id` (every build
today: silent), `not-running` (the game shows one plain line at the top of the page), `binding`, `restarting`.

**Save versions and backups**: every save has `version` (now 2); `save-migrate.js` brings an older save up one step at a time and
refuses a newer one. The text of an older save is kept as it was: `saves\backups\<name>.before-update.json` here, and
`tidewright.backup.before-update.<name>` in browser storage. Besides the desktop's three rolling backups, the web link keeps the
last three saves in `tidewright.backup.<name>.1` to `.3` (the first save of a page load, then one per 10 minutes; dropped first if
space runs short).

## Steam

- **App ID**: `STEAM_APP_ID` in `desktop/steam.js` is `null`, a placeholder. Colin supplies the real one once Tidewright
  has a Steamworks app (Steam Direct fee and partner forms, TECH.md section 9). The check fails if Valve's test app ID
  (480) is left in; `--steam-test-app` uses 480 in dev runs only.
- **Steamworks settings for co-op**: nothing extra; lobbies, invites and P2P messages need no configuration on the
  Steamworks site.
- **Launch setup** in Steamworks: executable `Tidewright.exe`, Windows, no arguments.
- **Upload**: `desktop/steam/app_build.vdf` uploads `dist/win-unpacked` as the Windows depot once `APP_ID` and
  `DEPOT_ID` are filled in.

## Checks

`node tests/desktop/check.mjs` (node only, a few seconds; it re-stages desktop/build/game): the shell parses, every required file is packed, the
protocol serves the right types and nothing outside the game folder, preload and ipc agree, every import, fetch, island
generator and recording the game loads is in the staged copy, nothing from tests/ or docs/ ships, and Quit to desktop
shows only in the desktop app. It also runs `tests/desktop/saves.mjs`: the save files, backups and refused names, the game's
save store over a fake desktop bridge (background and immediate writes, failures, the first-run move), and state.js over it.

Launch, frame rate, look, sound and full screen need a real PC: see "Desktop app (wip/p9-desktop)" in docs/BACKLOG.md.
