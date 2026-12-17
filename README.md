# 📱 Scrcpy Device Manager for VS Code

Windows · VS Code extension · ADB · scrcpy

Manage Android devices from the Visual Studio Code Activity Bar and launch screen mirroring without leaving your development environment.

Built around [scrcpy](https://github.com/Genymobile/scrcpy) and [Android Debug Bridge (ADB)](https://developer.android.com/tools/adb), this extension is designed to simplify USB and wireless connections, device selection and reconnection when wireless debugging ports change.

This guide targets Windows 10/11. `scrcpy` runs in its own desktop window. The VS Code sidebar manages the connection and launches it.

---

## 🪞 What is scrcpy?

`scrcpy` is a free, open-source tool for viewing and controlling an Android device from a computer using a mouse and keyboard. It works over USB or a supported network connection, requires no root access and does not require a permanently installed Android app.

It is useful for mobile development, responsive web testing on real phones, debugging and demonstrations. This extension provides a convenient VS Code interface for the underlying tools.

---

## ✨ Features

The device manager is designed to provide the following workflow:

- 📱 Android device selection from the VS Code Activity Bar.
- 🔌 USB and wireless ADB connections.
- 📡 Automatic discovery of advertised wireless debugging services using mDNS.
- 🔄 Rediscovery of changing wireless debugging IP addresses and ports.
- 🔐 Pairing and reconnection of authorized Android devices.
- 🎛️ Device connection status and device-specific `scrcpy` launching.
- 📸 Compact floating screenshot toolbar beside each `scrcpy` window (capture PNG, open folder, copy latest to clipboard).
- 🛠️ Manual connections when automatic discovery is unavailable.

Emulator connections are covered separately below. Some capabilities depend on the Android version, ADB installation and network configuration.

---

## 🚀 Quick Start

1. Install [Visual Studio Code](https://code.visualstudio.com/download).
2. Install `scrcpy` using one of the methods below.
3. Install the extension from its `.vsix` package.
4. Enable **USB debugging** or **Wireless debugging** on your Android phone.
5. Open the smartphone icon in the VS Code Activity Bar, connect to your device and launch `scrcpy`.

---

## 📥 1. Install scrcpy on Windows

### ⚡ Option A: WinGet (recommended)

Open PowerShell and run:

```powershell
winget install --exact Genymobile.scrcpy
```

Open a new terminal afterwards and verify:

```powershell
scrcpy --version
adb version
```

If VS Code was already running, restart it so that it inherits any updated `PATH` settings.

### 📦 Option B: Download the portable ZIP

1. Open the [official scrcpy releases page](https://github.com/Genymobile/scrcpy/releases/latest).
2. Download the Windows 64-bit ZIP (`scrcpy-win64-vX.Y.Z.zip`) for an ordinary x64 Windows PC. Choose the appropriate architecture for other PCs.
3. Extract the entire archive to a permanent location, such as `C:\Tools\scrcpy`.
4. Keep the executable, bundled ADB and other files together.
5. Check that `scrcpy` starts from PowerShell:

```powershell
& 'C:\Tools\scrcpy\scrcpy.exe' --version
& 'C:\Tools\scrcpy\adb.exe' version
```

Adjust the paths to match the actual extracted folder. If the extension does not detect the installation, configure its `scrcpy` executable path in VS Code. Configure the ADB path too if the extension exposes that setting.

Use the official [Windows installation guide](https://github.com/Genymobile/scrcpy/blob/master/doc/windows.md) for other package managers. Download `scrcpy` only from trusted sources.

---

## 🧩 2. Install the VS Code Extension

If a `.vsix` package is provided under this repository's Releases tab, download it. Otherwise, obtain a package from the maintainer or build it from source using the repository's build instructions.

### 🖱️ From VS Code

1. Open VS Code.
2. Press `Ctrl+Shift+X` to open Extensions.
3. Click the `...` menu and select **Install from VSIX...**.
4. Select the downloaded `.vsix` file.
5. Reload VS Code if prompted.
6. Find the smartphone icon in the Activity Bar. If it is hidden, right-click the Activity Bar and check the extension's entry.

### 💻 From PowerShell

```powershell
code --install-extension '.\scrcpy-launcher-0.3.0.vsix'
```

Replace the example filename with the actual package filename and path.

---

## ⚙️ 3. Configure the Extension

Open VS Code Settings using `Ctrl+,` and search for `scrcpy`. If required, set the executable path to the location of `scrcpy.exe`. For portable installs, use the matching `adb.exe` if an ADB path setting is available.

Example paths:

| Program | Example path |
|---|---|
| `scrcpy` | `C:\Tools\scrcpy\scrcpy.exe` |
| `ADB` | `C:\Tools\scrcpy\adb.exe` |

Search for `scrcpyLauncher` in VS Code Settings to find the extension's configuration options. Avoid mixing incompatible ADB installations.

---

## 📶 4. Connect an Android Phone over Wi-Fi

Wireless debugging with pairing requires Android 11 or later and an up-to-date ADB installation.

### 🔐 First Connection

1. Connect your computer and phone to the same trusted local network.
2. On your phone, open **Settings > About phone** and tap the build number seven times (on some Xiaomi/Redmi devices, tap the OS or MIUI version instead).
3. Open **Developer options** and enable **Wireless debugging**. Accept the network trust prompt if shown.
4. Open **Wireless debugging > Pair device with pairing code**.
5. In the extension sidebar, use the pairing action if available. Select the advertised pairing service or enter the pairing IP and port, then enter the six-digit code.
6. After successful pairing, refresh the device list if necessary and connect to the phone.
7. Select the connected phone and choose the `scrcpy` launch action.

If the extension version has no pairing UI, use the VS Code integrated terminal (`` Ctrl+` ``) with ADB:

```powershell
adb pair 192.168.1.100:37001
```

Enter the pairing code when prompted. If ADB does not connect automatically, use the IP address & Port from the main Wireless debugging screen:

```powershell
adb connect 192.168.1.100:38749
adb devices -l
```

Both addresses above are examples. Use the actual values shown on your phone. The temporary pairing port and the regular debugging port are usually different.

### 🔄 Connect Again Later

1. Turn on Wi-Fi and **Wireless debugging** on the phone.
2. Open the extension sidebar and allow discovery to run (or refresh).
3. Select the connected device and launch `scrcpy`.

Android can choose a new debugging port after Wireless debugging is toggled. ADB uses mDNS to find currently advertised connection endpoints and can reconnect to previously paired devices when the network supports it. Normally, you do not need to pair again unless authorization has been removed or expired.

If discovery fails, use the current connection endpoint in the extension's manual connection action or `adb connect`. Do not reuse a stale port.

---

## 🔌 5. Connect Using USB

1. Enable **USB debugging** in Android **Developer options**.
2. Connect the phone with a USB data cable.
3. Unlock the phone and approve the USB debugging authorization request.
4. Refresh the extension device list and select the connected phone.
5. Launch `scrcpy`.

USB is a useful fallback on networks that block wireless discovery. Windows may require the manufacturer's USB driver.

---

## 🎛️ 6. Using the VS Code Sidebar

Open the smartphone icon in the Activity Bar to access the **Android Devices** sidebar. The main workflow is:

| Action | Purpose |
|---|---|
| **Refresh** | Update the device list and connection status |
| **Pair New Device** | Authorize a new wireless debugging device |
| **Connect** | Establish an ADB connection |
| **Open scrcpy** | Mirror the selected authorized device |
| **Disconnect** | End the selected wireless ADB connection, if supported |
| **Settings** | Configure the local executables and discovery preferences |

When more than one device is connected, select the correct device before launching. `scrcpy` opens separately from the VS Code editor. Close its window to stop mirroring.

---

## 🎮 7. Optional: BlueStacks and Android Emulators

Running emulators can sometimes be used through ADB as well. Native BlueStacks instance management is not assumed to be part of this extension.

For BlueStacks 5:

1. Open **BlueStacks Multi-Instance Manager** and start the instance you want to use.
2. Open that instance's **Settings > Advanced**.
3. Enable **Android Debug Bridge (ADB)** and save the changes.
4. Find the actual ADB port for the running instance, if exposed by its version.
5. If needed, connect from the VS Code terminal:

```powershell
adb connect 127.0.0.1:5555
adb devices -l
```

`5555` is only an example. Each instance may use a different port. If it appears as an authorized ADB device, refresh the extension and try launching `scrcpy`. Mirroring compatibility depends on the emulator and its graphics/encoding support.

See [BlueStacks ADB setup](https://support.bluestacks.com/hc/en-us/articles/23925869130381-How-to-enable-Android-Debug-Bridge-on-BlueStacks-5).

---

## ⌨️ 8. Useful Commands in the VS Code Terminal

These work independently of the extension UI when the tools are on `PATH`:

| Command | Purpose |
|---|---|
| `adb devices -l` | List connected Android devices |
| `adb mdns check` | Check ADB mDNS support (where available) |
| `adb mdns services` | List advertised services (where available) |
| `scrcpy` | Mirror when exactly one device is connected |
| `scrcpy -s DEVICE_SERIAL` | Mirror a specific device using its actual ADB serial |
| `scrcpy --max-size=1280 --max-fps=30` | Reduce mirroring workload |
| `scrcpy --no-audio` | Disable audio forwarding |
| `scrcpy --help` | Show options supported by your installed version |

For portable installations without `PATH` entries, run these commands from the extracted folder using `.\adb.exe` and `.\scrcpy.exe`, or use full executable paths.

---

## 🛠️ 9. Troubleshooting

| Problem | What to check |
|---|---|
| `scrcpy` is not found | Check the executable path and verify the installation. |
| No device appears | Enable debugging, check the USB cable or local Wi-Fi, and run `adb devices -l`. |
| Wireless port changes | Refresh discovery or manually connect using the new endpoint. |
| Pairing fails | Open a fresh pairing dialog and use the current pairing port and code. |
| mDNS finds no devices | Check for guest Wi-Fi isolation, VPN interference or blocked multicast. Try a manual connection. |
| Device is unauthorized | Unlock the phone and approve the authorization request. |
| Multiple devices error | Select one device or supply its exact ADB serial to `scrcpy`. |
| Mirroring is slow | Use USB, improve Wi-Fi or reduce resolution/frame rate. |
| Redmi/Xiaomi screen appears but input fails | Check the device's additional USB debugging security setting, if present. Enable it only if needed and trusted. |
| BlueStacks is missing | Start the desired instance, enable ADB and confirm its actual port. |

Keep ADB and `scrcpy` compatible and up to date. Do not disable the firewall or expose ADB ports to the public internet to resolve connection issues.

---

## 🔒 10. Security and Privacy

The extension uses argument-array process execution with `execFile` / `spawn` and `shell: false`, validation of manual IP/port inputs and six-digit pairing codes, and local device metadata persistence through VS Code `globalState`. Pairing codes and private ADB keys are not stored by the extension. The extension communicates with local ADB and `scrcpy` processes.

Only pair and control devices you own or have explicit permission to use. Wireless debugging grants substantial access to a device. Use trusted networks, keep pairing codes private, disable debugging when you no longer need it and remove old paired computers from Android settings.

Automatic discovery only finds supported debugging services. It cannot identify or control every phone on a Wi-Fi network.

---

## 🔄 11. Updates and Removal

To update, install a newer `.vsix` package using the same installation steps. To remove the extension, open the VS Code Extensions view, find the installed extension and select **Uninstall**. `scrcpy` and ADB are separate tools and can be retained or removed independently.

---

## 🏗️ 12. Architecture

The extension uses a native VS Code `TreeView` and separates ADB communication, remembered device metadata and `scrcpy` process management into dedicated modules.

```mermaid
flowchart TD
  UI["VS Code Activity Bar / Android Devices"] --> Controller["AndroidDeviceController"]
  Controller --> Tree["Device Tree Provider"]
  Controller --> Store["Device Store / globalState"]
  Controller --> ADB["ADB Manager"]
  Controller --> Scrcpy["Scrcpy Manager"]
  ADB -->|"track-devices / devices -l / mdns services / pair / connect"| ADBExe["adb.exe (ADB_MDNS_OPENSCREEN=1)"]
  Scrcpy -->|"spawn --serial (detached, unref)"| ScrcpyExe["scrcpy.exe"]
```

---

## 👨‍💻 13. Development and Contribution

### 📂 Repository Structure

```text
scrcpy-launcher/
├── extension.js               # Extension entry point & AndroidDeviceController
├── package.json               # Manifest, commands, menus, settings
├── media/
│   └── smartphone.svg         # Activity Bar icon
├── src/
│   ├── adbManager.js          # ADB CLI wrappers, mDNS & device parsing
│   ├── deviceStore.js         # globalState persistence
│   ├── deviceTreeProvider.js  # Native VS Code TreeView provider
│   └── scrcpyManager.js       # Per-serial scrcpy process manager
└── test/
    └── adb.test.js            # Unit tests (node:test)
```

### 🧪 Run Tests

```powershell
node --test test/adb.test.js
```

### 📦 Build the VSIX

```powershell
npx @vscode/vsce package --allow-missing-repository
```

### 🧩 Install the Local Build

```powershell
code --install-extension scrcpy-launcher-0.3.0.vsix --force
```

**Latest Release (`v0.3.0`)**: `scrcpy-launcher-0.3.0.vsix` (`174.35 KB`, SHA-256: `01BF032BB66E0E0F942C32FDEEB4444240F35BCB7DB9159ECF80E1C3EC94094B`)

Adjust the filename when packaging a different version.

### 🐛 Debug in VS Code

Open the extension folder in VS Code and press `F5` to launch an Extension Development Host, provided the project's launch configuration is available.

---

## 📸 14. Screenshots

### Compact Floating Screenshot Toolbar (`v0.3.0`)

![Compact Floating Screenshot Toolbar](media/screenshots/toolbar-compact.jpg)

---

## 📚 15. License, Credits and References

- [Genymobile/scrcpy](https://github.com/Genymobile/scrcpy) (Apache-2.0): screen mirroring and input control.
- [scrcpy connection guide](https://github.com/Genymobile/scrcpy/blob/master/doc/connection.md)
- [Android ADB documentation](https://developer.android.com/tools/adb)
- [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools)
- [VS Code extension installation](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace)

This extension is an independent integration and is not an official product of Genymobile, Google, Microsoft or BlueStacks. See the repository's license, if provided, for the extension's licensing terms. Third-party tools retain their respective licenses.
