const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execAdb, parseAdbDevices, validateSerial } = require("./adbManager");

const MAX_PNG_BYTES = 32 * 1024 * 1024;
const CAPTURE_TIMEOUT_MS = 10000;

function getDefaultScreenshotsDir() {
  return path.join(os.homedir(), "Documents", "scrcpy-screenshots");
}

function sanitizeSegment(name) {
  const cleaned = String(name || "device")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_");
  return cleaned || "device";
}

function resolveTargetDir(configuredDir, organizeByDevice, deviceKey) {
  const base = (configuredDir || "").trim() || getDefaultScreenshotsDir();
  if (!path.isAbsolute(base)) {
    throw new Error("Screenshot directory must be an absolute path.");
  }
  if (!organizeByDevice) return base;
  return path.join(base, sanitizeSegment(deviceKey));
}

function generateFilename(now = new Date()) {
  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "_",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
    "_",
    pad(now.getMilliseconds(), 3),
  ].join("");
  return `scrcpy_${stamp}.png`;
}

async function captureScreenshot(adbPath, serial, outPath) {
  if (!validateSerial(serial)) {
    throw new Error("Invalid device serial.");
  }

  const devicesOut = await execAdb(adbPath, ["devices", "-l"], 4000);
  const authorized = parseAdbDevices(devicesOut).some(
    (d) => d.serial === serial && d.state === "device"
  );
  if (!authorized) {
    throw new Error(`Device "${serial}" is not connected or not authorized.`);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const pngBuffer = await new Promise((resolve, reject) => {
    const child = spawn(adbPath, ["-s", serial, "exec-out", "screencap", "-p"], {
      env: { ...process.env, ADB_MDNS_OPENSCREEN: "1" },
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const chunks = [];
    let total = 0;
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // Ignore
      }
      reject(new Error("Screenshot capture timed out."));
    }, CAPTURE_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_PNG_BYTES) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try {
            child.kill();
          } catch {
            // Ignore
          }
          reject(new Error("Screenshot exceeded maximum allowed size."));
        }
        return;
      }
      chunks.push(chunk);
    });

    child.stderr.on("data", (chunk) => {
      if (stderr.length < 4096) stderr += chunk.toString();
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(err.message));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `screencap failed with code ${code}`));
        return;
      }
      resolve(Buffer.concat(chunks));
    });
  });

  if (
    pngBuffer.length < 8 ||
    pngBuffer[0] !== 0x89 ||
    pngBuffer[1] !== 0x50 ||
    pngBuffer[2] !== 0x4e ||
    pngBuffer[3] !== 0x47
  ) {
    throw new Error("Captured data is not a valid PNG image.");
  }

  fs.writeFileSync(outPath, pngBuffer, { flag: "wx" });
  return outPath;
}

module.exports = {
  getDefaultScreenshotsDir,
  sanitizeSegment,
  resolveTargetDir,
  generateFilename,
  captureScreenshot,
};
