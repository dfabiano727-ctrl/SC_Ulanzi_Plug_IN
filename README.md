# Star Citizen MFD for Ulanzi D200X

Run `node setup-simulator.js` to clone the Ulanzi SDK, HA Hub and Sokren references under `_refs` and prepare the simulator. Git, Node.js and npm must be installed. The reference repositories and downloaded dependencies are not committed here. The SDK's `common-html` submodule contains `js`, `css` and `assets` directly (there is no upstream `common-html/libs` directory); these are already copied into the plugin's `libs`.

## Real telemetry

1. Install Node.js 18 or newer. Run Sokren's SC Telemetry Deck web server on the same machine and create an external **pilot** token with ship read and required action rights. Its current default port is 8743, not 2943. Check Sokren's API docs and the game-version caveats in `_refs/sc-telemetry-deck/README.md`.
2. Set `SC_TELEMETRY_URL` to the server origin if it differs from `http://127.0.0.1:2943`. Set `SC_TELEMETRY_TOKEN` to the external token. Set `SC_BRIDGE_KEY` to a separate, unpredictable secret of at least 24 characters. Start `node telemetry-bridge.js` on the same machine as Ulanzi Studio. It listens only on `127.0.0.1:2944`.
3. Install `com.ulanzi.starcitizen.ulanziPlugin` in Ulanzi Studio. Add any action, enter the same bridge key in its property inspector, and save. This setting is shared by the plugin's actions and stored by Ulanzi Studio; protect its settings and logs as sensitive. The server token stays in the bridge process, not in the plugin. Run the bridge each time you use the plugin.
4. Add the eight actions to keys or D200X encoders. A key press or encoder press sends the corresponding command. Rotations refresh the display only. ATC and Flight Ready are commands, not reported state; Quantum shows the server's quantum-travel state when available. Missing or stale data is shown as unknown or no data rather than guessed. No action is retried automatically.

For example, in PowerShell, from this workspace:

```powershell
$env:SC_TELEMETRY_URL = 'http://127.0.0.1:8743'
$env:SC_TELEMETRY_TOKEN = Read-Host 'Sokren external token'
$env:SC_BRIDGE_KEY = Read-Host 'Separate random bridge key (at least 24 characters)'
node telemetry-bridge.js
```

The bridge deliberately accepts only a loopback telemetry origin, whitelisted routes, and requests carrying the bridge key. Treat the key as a password: anyone who has it can issue the allowed ship commands from the same machine. The plugin and bridge must run on the same machine; the URL inside the plugin is fixed to port 2944.

## Mock and simulator

Set the same `SC_TELEMETRY_TOKEN` for `node mock-telemetry.js` and `node telemetry-bridge.js`; use the default telemetry URL. The mock listens on `127.0.0.1:2943` and never connects to the game. Do not run it on a machine where the real service uses that port.

Run `node setup-simulator.js` once, then `node _refs/UlanziDeckPlugin-SDK/UlanziDeckSimulator/app.js`. Open `http://127.0.0.1:39069`, then open the main-service URL shown by the simulator (it does not start HTML main services itself). Drag actions onto keys and configure the bridge key in the inspector. Simulator settings are in-memory only. The setup applies `simulator.patch` to fix broken global-settings handling, redact global-setting contents from logs, and bind the simulator to loopback only. The plugin is linked into the simulator; on Windows, the setup creates a directory junction.

The simulator does not simulate page switches automatically; use its manual `setactive` event to test them. Final D200X display and encoder behavior require Ulanzi Studio and hardware.

Run `node --test test-telemetry.js` to exercise the mock and bridge without a game connection.
