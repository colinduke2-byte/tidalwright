# Steam files for the desktop app

- `app_build.vdf`: the SteamPipe script that uploads `desktop/dist/win-unpacked` as the Windows depot. `APP_ID` and
  `DEPOT_ID` are placeholders until Tidewright has its own Steamworks app.
- Launch option in Steamworks (Installation > General): executable `Tidewright.exe`, operating system Windows, no
  arguments. Optional launch options players can add are listed in docs/DESKTOP.md.
- Steam Cloud (Auto-Cloud) waits for the saves-as-files task: saves will live in `%APPDATA%/Tidewright/saves`.
