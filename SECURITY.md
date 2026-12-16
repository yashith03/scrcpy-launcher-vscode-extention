# Security Policy

## Supported Versions

| Version | Supported |
|---|---|
| `0.2.x` | ✅ Yes |
| `< 0.2.0` | ❌ No |

## Reporting a Vulnerability

If you discover a security vulnerability in **Scrcpy Launcher**, please report it responsibly:

1. **Do not** open a public GitHub issue for security vulnerabilities.
2. Contact the maintainer privately via GitHub Security Advisories on the repository.
3. Include a clear description, reproduction steps, and potential impact.

## Security Model & Known Limitations

- **Workspace Trust**: Executable paths (`scrcpyLauncher.executablePath`, `scrcpyLauncher.adbPath`) use `machine` scope so untrusted repositories cannot override them. Launching `scrcpy` and pairing devices are disabled in untrusted workspaces.
- **Process Execution**: All `adb.exe` and `scrcpy.exe` calls use `execFile`/`spawn` with argument arrays and `shell: false`.
- **Pairing & Credentials**: 6-digit pairing codes are masked in the UI, passed to `adb pair` via `stdin` (never as CLI arguments), and never logged or persisted.
- **Local Network**: mDNS discovery relies on your local Wi-Fi network; use Wireless Debugging only on trusted networks.
