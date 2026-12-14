const vscode = require("vscode");
const adb = require("./src/adbManager");
const { DeviceStore } = require("./src/deviceStore");
const { ScrcpyManager } = require("./src/scrcpyManager");
const { DeviceTreeProvider } = require("./src/deviceTreeProvider");

function getConfig() {
  const cfg = vscode.workspace.getConfiguration("scrcpyLauncher");
  const scrcpyPath = (cfg.get("executablePath") || "").trim();
  const adbPath = adb.resolveAdbPath(cfg.get("adbPath"), scrcpyPath);
  return {
    scrcpyPath,
    adbPath,
    autoDiscovery: cfg.get("autoDiscovery", true),
    autoReconnect: cfg.get("autoReconnect", true),
    discoveryIntervalMs: Math.max(5, cfg.get("discoveryIntervalSeconds", 15)) * 1000,
    showOfflineDevices: cfg.get("showOfflineDevices", true),
    rememberDevices: cfg.get("rememberDevices", true),
  };
}

class AndroidDeviceController {
  constructor(context) {
    this._context = context;
    this._store = new DeviceStore(context.globalState);
    this._scrcpy = new ScrcpyManager();
    this._tree = new DeviceTreeProvider();
    this._refreshing = false;
    this._pendingRefresh = false;
    this._reconnectAttempts = new Map();
    this._tracker = null;
    this._timer = null;
    this._availableDevices = [];
  }

  get treeProvider() {
    return this._tree;
  }

  start() {
    const cfg = getConfig();
    this._tracker = adb.startTrackDevices(cfg.adbPath, () => this.refresh());
    this._resetTimer();
    this.refresh();
  }

  _resetTimer() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    const cfg = getConfig();
    if (cfg.autoDiscovery) {
      this._timer = setInterval(() => this.refresh(), cfg.discoveryIntervalMs);
    }
  }

  async refresh() {
    if (this._refreshing) {
      this._pendingRefresh = true;
      return;
    }
    this._refreshing = true;

    try {
      const cfg = getConfig();
      const wifiSsid = adb.hasActiveNetwork() ? await adb.getLocalWifiSsid() : null;

      let adbDevices = [];
      try {
        const out = await adb.execAdb(cfg.adbPath, ["devices", "-l"]);
        adbDevices = adb.parseAdbDevices(out);
      } catch {
        // ADB server might not be running yet; try start-server once
        try {
          await adb.execAdb(cfg.adbPath, ["start-server"], 5000);
          const out = await adb.execAdb(cfg.adbPath, ["devices", "-l"]);
          adbDevices = adb.parseAdbDevices(out);
        } catch {
          adbDevices = [];
        }
      }

      let mdns = { connectServices: [], pairingServices: [] };
      if (cfg.autoDiscovery && adb.hasActiveNetwork()) {
        try {
          const mdnsOut = await adb.execAdb(cfg.adbPath, ["mdns", "services"]);
          mdns = adb.parseMdnsServices(mdnsOut);
        } catch {
          // mDNS unavailable or blocked
        }
      }

      const available = [];
      const seenIds = new Set();
      const connectedAddrs = new Set();

      for (const dev of adbDevices) {
        if (dev.ip && dev.port) connectedAddrs.add(`${dev.ip}:${dev.port}`);

        let props = {};
        if (dev.state === "device") {
          props = await adb.getDeviceProperties(cfg.adbPath, dev.serial);
        }
        const id = adb.computeDeviceId(props, dev.serial);
        const saved = this._store.get(id);

        let status = "Connected";
        if (dev.state === "unauthorized") status = "Pairing required";
        else if (dev.state === "offline") status = "Offline";
        else if (this._scrcpy.isMirroring(dev.serial)) status = "Mirroring";

        const entry = {
          id,
          serial: dev.serial,
          transport: dev.transport,
          ip: dev.ip,
          port: dev.port,
          model: props.model || dev.model || saved?.model || null,
          manufacturer: props.manufacturer || saved?.manufacturer || null,
          androidVersion: props.androidVersion || saved?.androidVersion || null,
          hardwareSerial: props.hardwareSerial || saved?.hardwareSerial || null,
          customName: saved?.customName || null,
          status,
        };

        if (dev.state === "device" && cfg.rememberDevices) {
          await this._store.upsert({
            ...entry,
            lastAddress: dev.ip && dev.port ? `${dev.ip}:${dev.port}` : null,
          });
        }

        if (!seenIds.has(id)) {
          seenIds.add(id);
          available.push(entry);
        }
      }

      for (const svc of mdns.connectServices) {
        if (connectedAddrs.has(svc.address)) continue;
        const id = `mdns:${svc.address}`;
        const entry = {
          id,
          serial: svc.address,
          transport: "Wireless",
          ip: svc.ip,
          port: svc.port,
          model: svc.serviceName,
          customName: null,
          status: "Discovered",
        };
        available.push(entry);

        if (cfg.autoReconnect) {
          this._tryAutoReconnect(cfg.adbPath, svc.address);
        }
      }

      const savedAll = Object.values(this._store.getAll());
      const savedList = savedAll
        .filter((s) => !seenIds.has(s.id))
        .map((s) => ({
          ...s,
          serial: s.lastAddress || s.hardwareSerial || s.id,
          transport: s.lastTransport || "Wireless",
          status: "Disconnected",
        }));

      this._availableDevices = available;
      this._tree.update({
        discoveryLabel: cfg.autoDiscovery ? "Auto-Discovery: Active (mDNS)" : "Auto-Discovery: Paused",
        wifiSsid,
        available,
        saved: savedList,
        showOffline: cfg.showOfflineDevices,
      });
    } finally {
      this._refreshing = false;
      if (this._pendingRefresh) {
        this._pendingRefresh = false;
        this.refresh();
      }
    }
  }

  async _tryAutoReconnect(adbPath, address) {
    const attempts = this._reconnectAttempts.get(address) || 0;
    if (attempts >= 3) return;
    this._reconnectAttempts.set(address, attempts + 1);
    const delayMs = Math.min(4000, 500 * Math.pow(2, attempts));
    await new Promise((r) => setTimeout(r, delayMs));
    try {
      await adb.connectDevice(adbPath, address);
      this._reconnectAttempts.delete(address);
      this.refresh();
    } catch {
      // Bounded retry; will not spam
    }
  }

  async openScrcpyForDevice(device) {
    const cfg = getConfig();
    if (!device || !device.serial) {
      vscode.window.showWarningMessage("No device selected.");
      return;
    }
    if (device.status !== "Connected" && device.status !== "Mirroring") {
      vscode.window.showWarningMessage(`Device "${device.customName || device.model || device.serial}" is not connected.`);
      return;
    }
    try {
      const res = this._scrcpy.launch(cfg.scrcpyPath, device.serial, {
        onExit: () => this.refresh(),
        onError: (err) => {
          vscode.window.showErrorMessage(`Failed to launch scrcpy: ${err.message}`);
          this.refresh();
        },
      });
      if (res.alreadyRunning) {
        vscode.window.showInformationMessage(`scrcpy is already mirroring ${device.customName || device.serial}.`);
      } else {
        vscode.window.showInformationMessage(`Connected via ${device.transport} (${device.customName || device.model || device.serial})`);
      }
      this.refresh();
    } catch (err) {
      vscode.window.showErrorMessage(err.message);
    }
  }

  async launchQuick() {
    const connected = this._availableDevices.filter(
      (d) => d.status === "Connected" || d.status === "Mirroring"
    );
    if (connected.length === 0) {
      await this.refresh();
      const refreshed = this._availableDevices.filter((d) => d.status === "Connected");
      if (refreshed.length === 0) {
        vscode.window.showWarningMessage(
          "No connected Android device found. Open the Android Device Manager sidebar to pair or connect."
        );
        return;
      }
      return this.openScrcpyForDevice(refreshed[0]);
    }
    if (connected.length === 1) {
      return this.openScrcpyForDevice(connected[0]);
    }
    const picked = await vscode.window.showQuickPick(
      connected.map((d) => ({
        label: d.customName || d.model || d.serial,
        description: `${d.transport} • ${d.serial}`,
        device: d,
      })),
      { placeHolder: "Select Android device to mirror with scrcpy" }
    );
    if (picked) {
      await this.openScrcpyForDevice(picked.device);
    }
  }

  async pairNewDevice() {
    const cfg = getConfig();
    let pairingServices = [];
    try {
      const out = await adb.execAdb(cfg.adbPath, ["mdns", "services"]);
      pairingServices = adb.parseMdnsServices(out).pairingServices;
    } catch {
      // Fallback to manual entry
    }

    let targetAddress = null;
    if (pairingServices.length > 0) {
      const items = [
        ...pairingServices.map((s) => ({
          label: s.address,
          description: s.serviceName,
          address: s.address,
        })),
        { label: "$(edit) Enter IP:Port manually...", description: "Manual pairing", address: null },
      ];
      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: "Select Wireless Debugging pairing service",
      });
      if (!picked) return;
      targetAddress = picked.address;
    }

    if (!targetAddress) {
      const input = await vscode.window.showInputBox({
        prompt: "Enter the pairing IP address and port (e.g. 192.168.1.50:37123)",
        placeHolder: "192.168.1.50:37123",
        validateInput: (v) => (adb.validateIpPort(v) ? null : "Enter a valid IPv4:port"),
      });
      if (!input) return;
      targetAddress = adb.validateIpPort(input).address;
    }

    const code = await vscode.window.showInputBox({
      prompt: `Enter the 6-digit pairing code shown on your phone for ${targetAddress}`,
      placeHolder: "123456",
      password: true,
      validateInput: (v) => (/^\d{6}$/.test((v || "").trim()) ? null : "Enter a 6-digit pairing code"),
    });
    if (!code) return;

    try {
      await adb.pairDevice(cfg.adbPath, targetAddress, code);
      vscode.window.showInformationMessage(`Paired with ${targetAddress}. Discovering connection endpoint...`);
      await this.refresh();
    } catch (err) {
      vscode.window.showErrorMessage(`Pairing failed: ${err.message}`);
    }
  }

  async manualConnect() {
    const cfg = getConfig();
    const input = await vscode.window.showInputBox({
      prompt: "Enter Wireless Debugging IP address and port (e.g. 192.168.1.50:41235)",
      placeHolder: "192.168.1.50:41235",
      validateInput: (v) => (adb.validateIpPort(v) ? null : "Enter a valid IPv4:port"),
    });
    if (!input) return;
    const parsed = adb.validateIpPort(input);
    try {
      await adb.connectDevice(cfg.adbPath, parsed.address);
      vscode.window.showInformationMessage(`Connected to ${parsed.address}`);
      await this.refresh();
    } catch (err) {
      vscode.window.showErrorMessage(`Connection failed: ${err.message}`);
    }
  }

  async connectTarget(device) {
    const cfg = getConfig();
    if (!device) return;
    const addr = device.ip && device.port ? `${device.ip}:${device.port}` : device.serial;
    try {
      await adb.connectDevice(cfg.adbPath, addr);
      await this.refresh();
    } catch (err) {
      vscode.window.showErrorMessage(`Failed to connect to ${addr}: ${err.message}`);
    }
  }

  async disconnectTarget(device) {
    const cfg = getConfig();
    if (!device) return;
    if (device.transport === "USB") {
      vscode.window.showInformationMessage("USB devices cannot be disconnected via ADB. Unplug the cable to disconnect.");
      return;
    }
    try {
      await adb.disconnectDevice(cfg.adbPath, device.serial);
      await this.refresh();
    } catch (err) {
      vscode.window.showErrorMessage(`Disconnect failed: ${err.message}`);
    }
  }

  async renameTarget(device) {
    if (!device) return;
    const name = await vscode.window.showInputBox({
      prompt: `Enter custom name for ${device.model || device.serial}`,
      value: device.customName || device.model || "",
    });
    if (name === undefined) return;
    await this._store.rename(device.id, name);
    await this.refresh();
  }

  async forgetTarget(device) {
    if (!device) return;
    await this._store.forget(device.id);
    await this.refresh();
  }

  dispose() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    if (this._tracker) {
      this._tracker.dispose();
      this._tracker = null;
    }
  }
}

let controller = null;

function activate(context) {
  controller = new AndroidDeviceController(context);

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("scrcpyLauncher.sidebar", controller.treeProvider),
    vscode.commands.registerCommand("scrcpyLauncher.launch", () => controller.launchQuick()),
    vscode.commands.registerCommand("scrcpyLauncher.refresh", () => controller.refresh()),
    vscode.commands.registerCommand("scrcpyLauncher.pairDevice", () => controller.pairNewDevice()),
    vscode.commands.registerCommand("scrcpyLauncher.manualConnect", () => controller.manualConnect()),
    vscode.commands.registerCommand("scrcpyLauncher.openSettings", () =>
      vscode.commands.executeCommand("workbench.action.openSettings", "scrcpyLauncher")
    ),
    vscode.commands.registerCommand("scrcpyLauncher.connectDevice", (item) =>
      controller.connectTarget(item?.device)
    ),
    vscode.commands.registerCommand("scrcpyLauncher.openScrcpy", (item) =>
      controller.openScrcpyForDevice(item?.device)
    ),
    vscode.commands.registerCommand("scrcpyLauncher.disconnectDevice", (item) =>
      controller.disconnectTarget(item?.device)
    ),
    vscode.commands.registerCommand("scrcpyLauncher.retryDevice", (item) =>
      controller.connectTarget(item?.device)
    ),
    vscode.commands.registerCommand("scrcpyLauncher.renameDevice", (item) =>
      controller.renameTarget(item?.device)
    ),
    vscode.commands.registerCommand("scrcpyLauncher.forgetDevice", (item) =>
      controller.forgetTarget(item?.device)
    ),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("scrcpyLauncher")) {
        controller._resetTimer();
        controller.refresh();
      }
    }),
    controller
  );

  controller.start();
}

function deactivate() {
  if (controller) {
    controller.dispose();
    controller = null;
  }
}

module.exports = { activate, deactivate };
