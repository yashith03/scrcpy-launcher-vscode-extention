const { execFile, spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ADB_TIMEOUT_MS = 5000;

function resolveAdbPath(configuredAdbPath, scrcpyExePath) {
  const custom = (configuredAdbPath || "").trim();
  if (custom && fs.existsSync(custom)) {
    return custom;
  }
  if (scrcpyExePath) {
    const bundled = path.join(path.dirname(scrcpyExePath), "adb.exe");
    if (fs.existsSync(bundled)) {
      return bundled;
    }
  }
  return "adb";
}

function execAdb(adbPath, args, timeoutMs = ADB_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    execFile(
      adbPath,
      args,
      {
        env: { ...process.env, ADB_MDNS_OPENSCREEN: "1" },
        timeout: timeoutMs,
        windowsHide: true,
      },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr && stderr.trim()) || err.message));
          return;
        }
        resolve(stdout || "");
      }
    );
  });
}

function validateIpPort(value) {
  const trimmed = (value || "").trim();
  const match = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/);
  if (!match) return null;
  const octets = match[1].split(".").map(Number);
  const port = Number(match[2]);
  if (octets.some((o) => o < 0 || o > 255) || port < 1 || port > 65535) {
    return null;
  }
  return { ip: match[1], port, address: `${match[1]}:${port}` };
}

function parseAdbDevices(stdout) {
  const devices = [];
  for (const rawLine of (stdout || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("List of devices")) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 2) continue;
    const [serial, state, ...rest] = parts;
    const info = rest.join(" ");
    const isWifi = serial.includes(":") || serial.includes("_adb-tls-connect");
    const ipMatch = serial.match(/^(\d{1,3}(?:\.\d{1,3}){3}):(\d+)$/);
    const modelMatch = info.match(/model:([^\s]+)/);
    const productMatch = info.match(/product:([^\s]+)/);
    devices.push({
      serial,
      state,
      transport: isWifi ? "Wireless" : "USB",
      ip: ipMatch ? ipMatch[1] : null,
      port: ipMatch ? Number(ipMatch[2]) : null,
      model: modelMatch ? modelMatch[1].replace(/_/g, " ") : null,
      product: productMatch ? productMatch[1] : null,
      info,
    });
  }
  return devices;
}

function parseMdnsServices(stdout) {
  const connectServices = [];
  const pairingServices = [];
  const seenConnect = new Set();
  const seenPairing = new Set();

  for (const rawLine of (stdout || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("List of")) continue;

    const addrMatch = line.match(/(\d{1,3}(?:\.\d{1,3}){3}):(\d+)/);
    if (!addrMatch) continue;
    const address = addrMatch[0];
    const ip = addrMatch[1];
    const port = Number(addrMatch[2]);
    const serviceName = line.split(/\s+/)[0] || address;

    if (line.includes("_adb-tls-connect._tcp")) {
      if (!seenConnect.has(address)) {
        seenConnect.add(address);
        connectServices.push({ serviceName, ip, port, address, type: "connect" });
      }
    } else if (line.includes("_adb-tls-pairing._tcp")) {
      if (!seenPairing.has(address)) {
        seenPairing.add(address);
        pairingServices.push({ serviceName, ip, port, address, type: "pairing" });
      }
    }
  }

  return { connectServices, pairingServices };
}

async function getDeviceProperties(adbPath, serial) {
  const props = {};
  const keys = [
    ["manufacturer", "ro.product.manufacturer"],
    ["model", "ro.product.model"],
    ["androidVersion", "ro.build.version.release"],
    ["hardwareSerial", "ro.serialno"],
  ];
  await Promise.all(
    keys.map(async ([field, prop]) => {
      try {
        const out = await execAdb(adbPath, ["-s", serial, "shell", "getprop", prop], 3000);
        const val = out.trim();
        if (val) props[field] = val;
      } catch {
        // Ignore individual property failures
      }
    })
  );
  return props;
}

function computeDeviceId(props, fallbackSerial) {
  if (props && props.hardwareSerial) {
    return `hw:${props.hardwareSerial}`;
  }
  return `serial:${fallbackSerial}`;
}

function hasActiveNetwork() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const addr of list || []) {
      if (!addr.internal && addr.family === "IPv4") {
        return true;
      }
    }
  }
  return false;
}

function getLocalWifiSsid() {
  return new Promise((resolve) => {
    execFile(
      "netsh",
      ["wlan", "show", "interfaces"],
      { timeout: 2000, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        const match = stdout.match(/^\s*SSID\s*:\s*(.+)$/m);
        if (!match) {
          resolve(null);
          return;
        }
        const ssid = match[1].trim();
        resolve(ssid && !/^bssid/i.test(ssid) ? ssid : null);
      }
    );
  });
}

async function connectDevice(adbPath, address) {
  const out = await execAdb(adbPath, ["connect", address], 5000);
  if (/failed|unable|refused|timed out/i.test(out)) {
    throw new Error(out.trim() || `Failed to connect to ${address}`);
  }
  return out.trim();
}

async function disconnectDevice(adbPath, address) {
  const out = await execAdb(adbPath, ["disconnect", address], 4000);
  return out.trim();
}

async function pairDevice(adbPath, address, pairingCode) {
  const cleanCode = (pairingCode || "").trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    throw new Error("Pairing code must be a 6-digit number.");
  }
  const out = await execAdb(adbPath, ["pair", address, cleanCode], 10000);
  if (/failed|error|invalid|wrong/i.test(out)) {
    throw new Error(out.trim() || "Pairing failed.");
  }
  return out.trim();
}

function startTrackDevices(adbPath, onChange) {
  let child = null;
  let stopped = false;

  try {
    child = spawn(adbPath, ["track-devices"], {
      env: { ...process.env, ADB_MDNS_OPENSCREEN: "1" },
      shell: false,
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });

    child.stdout.on("data", () => {
      if (!stopped) onChange();
    });

    child.on("error", () => {
      // Fallback to periodic reconciliation
    });
  } catch {
    // Ignore spawn errors
  }

  return {
    dispose() {
      stopped = true;
      if (child && !child.killed) {
        try {
          child.kill();
        } catch {
          // Ignore
        }
      }
    },
  };
}

module.exports = {
  resolveAdbPath,
  execAdb,
  validateIpPort,
  parseAdbDevices,
  parseMdnsServices,
  getDeviceProperties,
  computeDeviceId,
  hasActiveNetwork,
  getLocalWifiSsid,
  connectDevice,
  disconnectDevice,
  pairDevice,
  startTrackDevices,
};
