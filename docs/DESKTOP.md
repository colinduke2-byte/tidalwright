# Tidewright desktop app (Electron, Windows first)

The Steam build of Tidewright is the web game in an Electron window, as decided in docs/TECH.md section 15 (14 December
2026): stay on the web code, Electron, Windows only for now. Everything for it lives in `desktop/`. The web game is
unchanged: `python3 -m http.server 8000` and the claude.ai publish copy (build-publish.py) work as before, and no game
file depends on `desktop/`.

## Running it

You need Node 20 or newer. On the PC, from the repository:

    cd desktop
    npm install          # Electron 45.7.0 and electron-builder 26.18.0, pinned in package.json and package-lock.json
    npm start            # opens the game from the repository's own files (dev mode)
    npm run build:win    # copies the game into desktop/build/game, then writes desktop/dist/win-unpacked
    npm run check        # the node checks (same as `node tests/desktop/check.mjs` from the repo root)

`desktop/dist/win-unpacked/Tidewright.exe` is the game. That whole folder is what Steam installs.

Building the Windows app on Windows also sets the exe's icon and version details; a build on another system needs
`-c.win.signAndEditExecutable=false` and gets Electron's own icon. Put a 256 x 256 `icon.ico` in
`desktop/build-resources/` to give the exe Tidewright's icon (none exists yet).

## How it works

| File | What it does |
|---|---|
| `main.js` | The main process: registers the `app://` scheme, opens one window on `app://tidewright/index.html`, sets permissions, keeps a log |
| `protocol.js` | Serves the game's files to the window (module scripts do not load from `file://`), refuses any path outside the game folder |
| `preload.js` | Hands the page one object, `window.tidewrightDesktop` (`isDesktop`, `info()`, `quit()`, `saves`), and warns when WebGL is drawn in software |
| `saves.js` | Save games as files in `%APPDATA%\Tidewright\saves`, with backups (section "Saves as files with Steam Cloud") |
| `ipc.js` | The channel names between the window and the main process, and the ones reserved for the follow-on tasks |
| `steam.js` | The Steam seam: app ID placeholder, `initSteam()` (returns "not available" until the binding is added) |
| `game-files.js`, `stage.js` | Which repository files ship (index.html, the top-level modules, islands/, islands-extra/, species/, vendor/, sounds/) and the copy into `build/game` |
| `electron-builder.yml` | Packs the shell into `resources/app.asar` and the game as plain files in `resources/game` |
| `steam/` | SteamPipe upload script template (placeholders) |

Behaviour in the desktop app:

- **Saves** are files in `%APPDATA%\Tidewright\saves`, one per save (see "Saves as files with Steam Cloud" below), synced
  by Steam Auto-Cloud once it is set up. Settings, keys and volume stay in the window's own storage on each computer.
  Desktop and web-link saves are still separate.
- **The window** opens maximized at the desktop. Full screen is the game's own: Settings, or F9. There is no menu bar.
- **Quit to desktop** appears on the title screen only in the desktop app (menu.js checks for `window.tidewrightDesktop`).
  Alt+F4 and the window's close button also quit; mid-game, the game saves first (as it now does on the web link when the
  tab closes). Quit to title without saving still discards.
- **The GPU**: the app asks Chromium for the high-performance GPU on laptops with two. If Chromium falls back to drawing
  WebGL in software (a blocklisted or missing driver), a red note at the top of the page says so.
- **Security**: the window is sandboxed with context isolation and no Node; it cannot leave `app://tidewright/`; an
  `https` link opens in the player's own browser; only full screen, pointer lock, keyboard lock and clipboard writes are
  allowed.
- **Co-op** finds no transport in the desktop app yet and plays solo, as on any page outside claude.ai. The Steam
  transport is a follow-on task.
- **The log** is `%APPDATA%\Tidewright\logs\tidewright.log`: start-up, the GPU status, and every console warning and error
  from the page. It rolls over at 2 MB.

Launch options (in a terminal after the exe, or as Steam launch options):

| Option | Effect |
|---|---|
| `"--query=play=1&hour=21"` | the page's query string, as on the web link (`?play=1` skips the title screen); keep the quotes in a terminal because of the `&` |
| `--devtools` | opens the developer tools (Ctrl+Shift+I toggles them); in dev mode Ctrl+Shift+I always works |
| `--dev` | treats the packaged exe like `npm start` for the developer tools key (it still loads the packaged game) |
| `--ignore-gpu-blocklist` | Chromium's own switch: draw on a GPU Chromium has blocklisted |

## Seams for the follow-on tasks

**Saves as files with Steam Cloud** (TECH.md section 7): built, see the section below.

**Co-op through Steam invites** (TECH.md section 8, option A). Fill in `steam.js` (the comment there lists the steps: the
binding, `asarUnpack` for its native file, the overlay switches before `ready`), answer `steam:*` channels in main.js,
expose `steam` in preload.js, and add a Steam backend to net-transport.js beside the claude.ai room and the test fake.
Check first that the chosen binding supports Electron 45 (TECH.md suggested steamworks.js).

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

## Steam

- **App ID**: `STEAM_APP_ID` in `desktop/steam.js` is `null`, a placeholder. Colin supplies the real one once Tidewright
  has a Steamworks app (Steam Direct fee and partner forms, TECH.md section 9). The check fails if Valve's test app ID
  (480) is left in.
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
