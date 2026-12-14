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
| `preload.js` | Hands the page one object, `window.tidewrightDesktop` (`isDesktop`, `info()`, `quit()`), and warns when WebGL is drawn in software |
| `ipc.js` | The channel names between the window and the main process, and the ones reserved for the follow-on tasks |
| `steam.js` | The Steam seam: app ID placeholder, `initSteam()` (returns "not available" until the binding is added) |
| `game-files.js`, `stage.js` | Which repository files ship (index.html, the top-level modules, islands/, islands-extra/, species/, vendor/, sounds/) and the copy into `build/game` |
| `electron-builder.yml` | Packs the shell into `resources/app.asar` and the game as plain files in `resources/game` |
| `steam/` | SteamPipe upload script template (placeholders) |

Behaviour in the desktop app:

- **Saves** stay in localStorage, under the fixed `app://tidewright` origin, kept in `%APPDATA%\Tidewright`. They persist
  between runs but do not move between the desktop app and the web link (a different origin). Saves as files with Steam
  Cloud are the next task.
- **The window** opens maximized at the desktop. Full screen is the game's own: Settings, or F9. There is no menu bar.
- **Quit to desktop** appears on the title screen only in the desktop app (menu.js checks for `window.tidewrightDesktop`).
  Alt+F4 and the window's close button also quit. As on the web link, play since the last autosave (every minute) or
  manual save is lost when the window is closed mid-game; the saves task should save on close.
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

**Saves as files with Steam Cloud** (TECH.md section 7). Add a `save-store.js` under state.js with a localStorage backend
(web link) and a file backend that uses `window.tidewrightDesktop.saves`. In the shell: answer the reserved
`saves:list`, `saves:read`, `saves:write` and `saves:delete` channels in main.js (files in `app.getPath('userData')/saves`,
write to a temp file and rename, keep the last 3 as backups), expose them as `saves` in preload.js, and add them to
ipc.js's CHANNELS (the check makes preload.js and ipc.js agree). On first desktop run, copy any localStorage saves into
files. Steam Auto-Cloud then syncs `%APPDATA%\Tidewright\saves` by configuration on the Steamworks site.

**Co-op through Steam invites** (TECH.md section 8, option A). Fill in `steam.js` (the comment there lists the steps: the
binding, `asarUnpack` for its native file, the overlay switches before `ready`), answer `steam:*` channels in main.js,
expose `steam` in preload.js, and add a Steam backend to net-transport.js beside the claude.ai room and the test fake.
Check first that the chosen binding supports Electron 45 (TECH.md suggested steamworks.js).

## Steam

- **App ID**: `STEAM_APP_ID` in `desktop/steam.js` is `null`, a placeholder. Colin supplies the real one once Tidewright
  has a Steamworks app (Steam Direct fee and partner forms, TECH.md section 9). The check fails if Valve's test app ID
  (480) is left in.
- **Launch setup** in Steamworks: executable `Tidewright.exe`, Windows, no arguments.
- **Upload**: `desktop/steam/app_build.vdf` uploads `dist/win-unpacked` as the Windows depot once `APP_ID` and
  `DEPOT_ID` are filled in.

## Checks

`node tests/desktop/check.mjs` (node only, about a second; it re-stages desktop/build/game): the shell parses, every required file is packed, the
protocol serves the right types and nothing outside the game folder, preload and ipc agree, every import, fetch, island
generator and recording the game loads is in the staged copy, nothing from tests/ or docs/ ships, and Quit to desktop
shows only in the desktop app.

Launch, frame rate, look, sound and full screen need a real PC: see "Desktop app (wip/p9-desktop)" in docs/BACKLOG.md.
