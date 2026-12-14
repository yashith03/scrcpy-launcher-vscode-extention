const STORAGE_KEY = "scrcpyLauncher.savedDevices";

class DeviceStore {
  constructor(globalState) {
    this._state = globalState;
  }

  getAll() {
    return this._state.get(STORAGE_KEY, {});
  }

  get(id) {
    const all = this.getAll();
    return all[id] || null;
  }

  async upsert(device) {
    const all = { ...this.getAll() };
    const existing = all[device.id] || {};
    all[device.id] = {
      id: device.id,
      hardwareSerial: device.hardwareSerial || existing.hardwareSerial || null,
      customName: existing.customName || null,
      model: device.model || existing.model || null,
      manufacturer: device.manufacturer || existing.manufacturer || null,
      androidVersion: device.androidVersion || existing.androidVersion || null,
      lastAddress: device.lastAddress || existing.lastAddress || null,
      lastTransport: device.transport || existing.lastTransport || null,
      lastSeen: Date.now(),
    };
    await this._state.update(STORAGE_KEY, all);
    return all[device.id];
  }

  async rename(id, customName) {
    const all = { ...this.getAll() };
    if (!all[id]) return;
    all[id] = { ...all[id], customName: (customName || "").trim() || null };
    await this._state.update(STORAGE_KEY, all);
  }

  async forget(id) {
    const all = { ...this.getAll() };
    delete all[id];
    await this._state.update(STORAGE_KEY, all);
  }
}

module.exports = { DeviceStore };
