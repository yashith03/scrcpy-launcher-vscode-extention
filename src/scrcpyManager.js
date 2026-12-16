const { spawn } = require("child_process");
const path = require("path");
const { validateExecutablePath, validateSerial } = require("./adbManager");

class ScrcpyManager {
  constructor() {
    this._active = new Map();
    this._toolbars = new Map();
  }

  isMirroring(serial) {
    return this._active.has(serial);
  }

  getActiveSerials() {
    return Array.from(this._active.keys());
  }

  launch(scrcpyExePath, serial, { onExit, onError, toolbarOptions, onToolbarAction } = {}) {
    if (!validateExecutablePath(scrcpyExePath)) {
      throw new Error(
        `Invalid or missing scrcpy executable: "${scrcpyExePath || "(empty)"}". Check scrcpyLauncher.executablePath.`
      );
    }
    if (!validateSerial(serial)) {
      throw new Error("Invalid ADB device serial.");
    }
    if (this._active.has(serial)) {
      return { alreadyRunning: true };
    }

    const child = spawn(scrcpyExePath, ["--serial", serial], {
      cwd: path.dirname(scrcpyExePath),
      detached: true,
      shell: false,
      stdio: ["ignore", "ignore", "pipe"],
      windowsHide: false,
    });

    this._active.set(serial, child);

    if (toolbarOptions && toolbarOptions.enabled && validateExecutablePath(toolbarOptions.helperPath)) {
      this._spawnToolbar(serial, child.pid, toolbarOptions, onToolbarAction);
    }

    child.on("error", (err) => {
      this._active.delete(serial);
      this._closeToolbar(serial);
      if (onError) onError(err);
    });

    child.on("exit", (code) => {
      this._active.delete(serial);
      this._closeToolbar(serial);
      if (onExit) onExit(code);
    });

    child.unref();
    return { alreadyRunning: false, pid: child.pid };
  }

  _spawnToolbar(serial, scrcpyPid, { helperPath, position }, onToolbarAction) {
    try {
      const tb = spawn(helperPath, [String(scrcpyPid), position || "right"], {
        shell: false,
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: false,
      });
      this._toolbars.set(serial, tb);

      let buf = "";
      tb.stdout.on("data", (chunk) => {
        buf += chunk.toString();
        let idx;
        while ((idx = buf.indexOf("\n")) !== -1) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          try {
            const msg = JSON.parse(line);
            if (msg && msg.action && onToolbarAction) {
              onToolbarAction(serial, msg.action, (payload) => {
                if (!tb.killed && tb.stdin.writable) {
                  tb.stdin.write(JSON.stringify(payload) + "\n");
                }
              });
            }
          } catch {
            // Ignore malformed JSON
          }
        }
      });

      tb.on("exit", () => {
        this._toolbars.delete(serial);
      });
    } catch {
      // Non-fatal: scrcpy still runs
    }
  }

  _closeToolbar(serial) {
    const tb = this._toolbars.get(serial);
    if (tb) {
      this._toolbars.delete(serial);
      try {
        tb.stdin.end();
        tb.kill();
      } catch {
        // Ignore
      }
    }
  }

  disposeAllToolbars() {
    for (const serial of Array.from(this._toolbars.keys())) {
      this._closeToolbar(serial);
    }
  }
}

module.exports = { ScrcpyManager };
