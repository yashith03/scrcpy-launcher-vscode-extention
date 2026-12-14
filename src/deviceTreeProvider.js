const vscode = require("vscode");

class SectionItem extends vscode.TreeItem {
  constructor(label, sectionId, collapsibleState = vscode.TreeItemCollapsibleState.Expanded) {
    super(label, collapsibleState);
    this.sectionId = sectionId;
    this.contextValue = `section-${sectionId}`;
  }
}

class StatusItem extends vscode.TreeItem {
  constructor(label, description, iconId) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = description;
    this.iconPath = new vscode.ThemeIcon(iconId);
    this.contextValue = "status-info";
  }
}

class DeviceItem extends vscode.TreeItem {
  constructor(device) {
    const displayName = device.customName || device.model || device.serial;
    super(displayName, vscode.TreeItemCollapsibleState.None);
    this.device = device;
    const endpoint = device.ip && device.port ? `${device.ip}:${device.port}` : device.serial;
    const transport = device.transport || "Saved";
    this.description = `${transport} • ${device.status} • ${endpoint}`;
    this.tooltip = [
      `Name: ${displayName}`,
      device.manufacturer ? `Manufacturer: ${device.manufacturer}` : null,
      device.model ? `Model: ${device.model}` : null,
      device.androidVersion ? `Android: ${device.androidVersion}` : null,
      `Transport: ${transport}`,
      `Status: ${device.status}`,
      `Serial/Endpoint: ${device.serial}`,
    ]
      .filter(Boolean)
      .join("\n");

    const statusKey = device.status.toLowerCase().replace(/\s+/g, "-");
    this.contextValue = `device-${statusKey}`;

    const iconMap = {
      Mirroring: "vm-running",
      Connected: "device-mobile",
      Connecting: "sync~spin",
      Discovered: "radio-tower",
      "Pairing required": "key",
      Offline: "warning",
      Disconnected: "circle-slash",
      Unavailable: "circle-slash",
    };
    this.iconPath = new vscode.ThemeIcon(iconMap[device.status] || "device-mobile");
  }
}

class DeviceTreeProvider {
  constructor() {
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
    this._state = {
      discoveryLabel: "Initializing...",
      wifiSsid: null,
      available: [],
      saved: [],
      showOffline: true,
    };
  }

  update(nextState) {
    this._state = { ...this._state, ...nextState };
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element) {
    return element;
  }

  getChildren(element) {
    if (!element) {
      const roots = [
        new StatusItem(
          this._state.discoveryLabel,
          this._state.wifiSsid ? `Wi-Fi: ${this._state.wifiSsid}` : "No Wi-Fi SSID",
          "broadcast"
        ),
        new SectionItem("Available Devices", "available"),
      ];
      if (this._state.showOffline && this._state.saved.length > 0) {
        roots.push(new SectionItem("Previously Connected", "saved"));
      }
      return roots;
    }

    if (element instanceof SectionItem) {
      if (element.sectionId === "available") {
        if (this._state.available.length === 0) {
          return [new StatusItem("No devices detected", "Connect USB or enable Wireless Debugging", "info")];
        }
        return this._state.available.map((d) => new DeviceItem(d));
      }
      if (element.sectionId === "saved") {
        return this._state.saved.map((d) => new DeviceItem(d));
      }
    }

    return [];
  }
}

module.exports = { DeviceTreeProvider, DeviceItem };
