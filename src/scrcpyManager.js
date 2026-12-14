const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

class ScrcpyManager {
  constructor() {
    this._active = new Map();
  }

  isMirroring(serial) {
    return this._active.has(serial);
  }

  getActiveSerials() {
    return Array.from(this._active.keys());
  }

  launch(scrcpyExePath, serial, { onExit, onError } = {}) {
    if (!scrcpyExePath || !fs.existsSync(scrcpyExePath)) {
      throw new Error(
        `Scrcpy executable not found: "${scrcpyExePath || "(empty)"}". Check scrcpyLauncher.executablePath.`
      );
    }
    if (!serial) {
      throw new Error("No ADB device serial provided.");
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

    child.on("error", (err) => {
      this._active.delete(serial);
      if (onError) onError(err);
    });

    child.on("exit", (code) => {
      this._active.delete(serial);
      if (onExit) onExit(code);
    });

    child.unref();
    return { alreadyRunning: false, pid: child.pid };
  }
}

module.exports = { ScrcpyManager };
