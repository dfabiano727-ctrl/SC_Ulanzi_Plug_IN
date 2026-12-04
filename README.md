# Star Citizen MFD for Ulanzi D200X

Run `node setup-simulator.js` to clone the Ulanzi SDK, HA Hub and Sokren references under `_refs` and prepare the simulator. Git, Node.js and npm must be installed. The reference repositories and downloaded dependencies are not committed here. The SDK's `common-html` submodule contains `js`, `css` and `assets` directly (there is no upstream `common-html/libs` directory); these are already copied into the plugin's `libs`.

## Real telemetry

When upgrading an existing installation, fully quit Ulanzi Studio, replace its installed `com.ulanzi.starcitizen.ulanziPlugin` folder with this version, restart Ulanzi Studio, and stop and restart `telemetry-bridge.js` from this updated workspace. Existing action UUIDs and the shared bridge key are retained. The new bridge requires `send-hotkey.ps1` and the plugin's `plugin/catalog.js` next to it in this workspace.

1. Install Node.js 18 or newer. Run Sokren's SC Telemetry Deck web server on the same machine and create an external **pilot** token with ship read and required action rights. Its current default port is 8743, not 2943. Check Sokren's API docs and the game-version caveats in `_refs/sc-telemetry-deck/README.md`.
2. Set `SC_TELEMETRY_URL` to the server origin if it differs from `http://127.0.0.1:2943`. Set `SC_TELEMETRY_TOKEN` to the external token. Set `SC_BRIDGE_KEY` to a separate, unpredictable secret of at least 24 characters. Start `node telemetry-bridge.js` on the same machine as Ulanzi Studio. It listens only on `127.0.0.1:2944`.
3. Install `com.ulanzi.starcitizen.ulanziPlugin` in Ulanzi Studio. Add any action, enter the same bridge key in its property inspector, and save. This setting is shared by the plugin's actions and stored by Ulanzi Studio; protect its settings and logs as sensitive. The server token stays in the bridge process, not in the plugin. Run the bridge each time you use the plugin.
4. Add actions to keys or D200X encoders. Select one and choose **LIVE: Windows hotkeys** (the default) or **5.0: telemetry API** in the inspector, then save. This choice is shared by all actions. Rotations refresh the display only; presses on telemetry-only actions do nothing.

The plugin has the 18 Sokren ship functions, all 15 ship instruments, 10 ship warning lights, all 13 character vitals, plus ATC, Flight Ready, Quantum Drive and mobiGlas. Telemetry-only buttons include speed, radar altitude, hydrogen and quantum fuel, boost, health, oxygen, hunger, thirst, body and outside temperature, heart rate, gravity, pressure, radiation, intoxication, breathable atmosphere and balance. Values unavailable in the game or on the current ship show `UNKNOWN`; being outside the ship can make ship readings unavailable. Character vitals need the token's character-read permission as well as ship-read permission.

Icons use cyan for flight and navigation, blue for ship systems, amber for fuel and resources, purple for character vitals, and white for communications and tools. Control status is green for on, red for off, and amber while moving; unavailable or unknown status is neutral. Warning lights use amber for minor and red for major alerts. Telemetry bars use the group color normally and amber or red when the reported level is a warning or critical.

### LIVE hotkeys

Hotkey mode is Windows-only and sends input **only when Star Citizen is the active window**. A press is refused if the game is not focused, a modifier key is held, another hotkey is in progress, Windows blocks input, or no verified default mapping exists. The bridge logs the reason and the deck shows an alert. If the game runs as administrator, the bridge may also need the same elevation. Do not run it elevated unless necessary.

These are default US keyboard mappings; changes to your in-game bindings or Star Citizen updates can change their meaning:

| Action | Default shortcut |
|---|---|
| Landing gear | N |
| ATC request | Left Alt+N |
| Flight ready | Right Alt+R |
| Main power / engines / shields / weapons | U / I / O / P |
| Lights / VTOL / decoupled | L / K / C |
| Cruise / NAV-SCM mode | Left Alt+C / hold B |
| mobiGlas | F1 |
| Power allocation: weapons + / - | F5 / Left Alt+F5 |
| Power allocation: engines + / - | F6 / Left Alt+F6 |
| Power allocation: shields + / - | F7 / Left Alt+F7 |

Other ship-function buttons still show telemetry, but their LIVE presses report **no verified default hotkey** rather than guessing. In particular, Quantum Drive has no LIVE press mapping: changing master mode and engaging quantum travel are different operations. Use the game's bindings for these actions. Check your in-game binding menu before using the shortcuts, especially when using custom profiles or a non-US keyboard. These defaults are based on [Star Citizen keybinds](https://starcitizenhelp.com/game-guides/keybinds); they are not configurable through this plugin yet.

The six power-allocation actions are separate keypad buttons; each tap sends one increase or decrease shortcut in LIVE hotkey mode. They do not operate in API mode or report the current pip count. The referenced Sokren ship-status response and extracted game schema expose system power on/off, but no allocation-pip count was found; availability on future game versions is unverified. These actions do not change the existing system on/off controls.

### 5.0 API mode

API mode sends Sokren's ship-function and action requests instead of keyboard input. It never silently falls back to hotkeys. The game build must provide the relevant action API and your token must grant the required rights; a failure is reported rather than retried. Sokren notes that some builds do not enable telemetry and mobiGlas can be accepted without opening. LIVE builds without the action API return `UNIMPLEMENTED`; use hotkey mode instead.

For example, in PowerShell, from this workspace:

```powershell
$env:SC_TELEMETRY_URL = 'http://127.0.0.1:8743'
$env:SC_TELEMETRY_TOKEN = Read-Host 'Sokren external token'
$env:SC_BRIDGE_KEY = Read-Host 'Separate random bridge key (at least 24 characters)'
node telemetry-bridge.js
```

The bridge deliberately accepts only a loopback telemetry origin, whitelisted routes, and requests carrying the bridge key. Treat the key as a password: anyone who has it can issue the allowed ship commands from the same machine. The plugin and bridge must run on the same machine; the URL inside the plugin is fixed to port 2944.

## Optional: start when Star Citizen starts

On Windows, `setup-game-watcher.cmd` installs a per-user Startup shortcut and starts a small background watcher. It checks for `StarCitizen.exe` every five seconds, starts Sokren and the bridge when the game starts, and stops only the processes it started when the game exits. It uses a healthy, authenticated Sokren or bridge that was already running without taking ownership of it. If a port is occupied by a service it cannot authenticate, it reports an error instead of killing or replacing it.

1. Keep this workspace and `sc-telemetry-web.exe` in stable locations. Install Node.js, Ulanzi Studio, and the plugin as above. Make sure Sokren is configured on port 8743 and your external token has the required rights.
2. Double-click `setup-game-watcher.cmd` from the workspace. Confirm the Sokren executable path, then paste your Sokren external token and your existing Ulanzi bridge key when prompted; input is hidden. You can instead choose a new bridge key of at least 24 characters and save that same key in Ulanzi Studio. Never put either secret in a chat.
3. Keep Ulanzi Studio running. Launch the game normally through RSI Launcher. The watcher starts Sokren without opening its browser and launches the bridge when it detects the game. If Sokren or a bridge you started manually was already running, the watcher leaves it running after game exit.

The watcher stores the token and bridge key encrypted with Windows user-bound DPAPI under `%LOCALAPPDATA%\SC-Ulanzi-Watcher`, restricted to your Windows account. The bridge key also remains in Ulanzi Studio's settings. The Startup shortcut launches its own PowerShell process with `-ExecutionPolicy Bypass`, inherited by the bridge's hotkey helper; it does not change the system-wide execution policy. Organization-enforced policy can still block it. Logs and errors are in `%LOCALAPPDATA%\SC-Ulanzi-Watcher\watcher.log`; no secrets are intentionally logged. The watcher does not start Ulanzi Studio or the RSI Launcher, and no administrator rights are needed.

To disable automatic startup, open the Windows Startup folder (`shell:startup` in File Explorer) and delete only `SC Ulanzi Game Watcher.lnk`, then sign out and back in. This does not remove your encrypted settings; to remove them too, delete `%LOCALAPPDATA%\SC-Ulanzi-Watcher\config.json` after the watcher has stopped. If you move the workspace or change credentials, disable the shortcut, sign out and back in to stop the old watcher, and run setup again. The watcher requires your Windows user session to be signed in.

## Mock and simulator

Set the same `SC_TELEMETRY_TOKEN` for `node mock-telemetry.js` and `node telemetry-bridge.js`; use the default telemetry URL. The mock listens on `127.0.0.1:2943` and never connects to the game. Do not run it on a machine where the real service uses that port.

Run `node setup-simulator.js` once, then `node _refs/UlanziDeckPlugin-SDK/UlanziDeckSimulator/app.js`. Open `http://127.0.0.1:39069`, then open the main-service URL shown by the simulator (it does not start HTML main services itself). Drag actions onto keys and configure the bridge key in the inspector. Simulator settings are in-memory only. The setup applies patches to fix global-settings and image handling, redact global-setting contents from logs, and bind the simulator to loopback only. The plugin is linked into the simulator; on Windows, the setup creates a directory junction.

The simulator does not simulate page switches automatically; use its manual `setactive` event to test them. Final D200X display and encoder behavior require Ulanzi Studio and hardware.

Run `node --test test-plugin.js test-telemetry.js test-game-watcher.js` to exercise the plugin, mock, bridge and watcher lifecycle without a game connection. The mock simulates API actions; it does not send hotkeys.
