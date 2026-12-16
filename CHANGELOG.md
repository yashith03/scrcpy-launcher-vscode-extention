# Changelog

## [0.3.0] - 2026-12-17

### Added
- Native C# Windows Forms floating screenshot toolbar (`native/ScrcpyToolbar.exe`, 12 KB) beside each `scrcpy` window with **Take Screenshot**, **Open Screenshots Folder**, and **Copy Latest Screenshot** buttons.
- Shared `src/screenshotService.js` using `adb -s <serial> exec-out screencap -p` (binary PNG, authorized device verification, `Documents\scrcpy-screenshots` default storage, per-device subfolders).
- Native Windows STA clipboard image copy with bounded retries.
- `Scrcpy: Take Screenshot` and `Scrcpy: Open Screenshots Folder` commands and `scrcpyLauncher.screenshots.*` settings.

## [0.2.1] - 2026-12-14

### Security
- Enforced `vscode.workspace.isTrusted` across all sensitive commands (`openScrcpyForDevice`, `pairNewDevice`, `manualConnect`, `connectTarget`, `disconnectTarget`).
- Added `scope: "machine"` to `scrcpyLauncher.executablePath` and `scrcpyLauncher.adbPath` and declared `capabilities.untrustedWorkspaces.supported: "limited"`.
- Added `validateExecutablePath`, `validateSerial`, `maxBuffer` bounds on `execFile`, and corrupted `globalState` resilience.
- Passed 6-digit pairing codes to `adb pair` via `stdin` instead of CLI arguments.
- Added `.vscodeignore`, `SECURITY.md`, and pinned GitHub Actions CI + CodeQL v4 workflow.

## [0.2.0] - 2026-12-14

### Added
- Native VS Code `TreeView` Android Device Manager with automatic ADB mDNS discovery, wireless pairing, hardware-serial identity, auto-reconnection, and per-device `scrcpy --serial` launching.
