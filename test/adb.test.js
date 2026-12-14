const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parseAdbDevices,
  parseMdnsServices,
  validateIpPort,
  computeDeviceId,
} = require("../src/adbManager.js");
const { DeviceStore } = require("../src/deviceStore.js");

test("parseAdbDevices separates USB, Wireless, unauthorized, and offline", () => {
  const out = [
    "List of devices attached",
    "R58M123456A            device product:beyond1 model:SM_G973F transport_id:1",
    "192.168.1.42:37891     device product:panther model:Pixel_7 transport_id:2",
    "ABCD1234               unauthorized transport_id:3",
    "192.168.1.99:40000     offline transport_id:4",
  ].join("\n");

  const devs = parseAdbDevices(out);
  assert.equal(devs.length, 4);
  assert.equal(devs[0].transport, "USB");
  assert.equal(devs[0].state, "device");
  assert.equal(devs[1].transport, "Wireless");
  assert.equal(devs[1].ip, "192.168.1.42");
  assert.equal(devs[1].port, 37891);
  assert.equal(devs[2].state, "unauthorized");
  assert.equal(devs[3].state, "offline");
});

test("parseMdnsServices separates connect and pairing services and deduplicates", () => {
  const out = [
    "List of discovered mdns services",
    "adb-R58M-abc\t_adb-tls-connect._tcp\t192.168.1.99:41235",
    "adb-R58M-abc\t_adb-tls-connect._tcp\t192.168.1.99:41235",
    "adb-R58M-pair\t_adb-tls-pairing._tcp\t192.168.1.99:37111",
  ].join("\n");

  const { connectServices, pairingServices } = parseMdnsServices(out);
  assert.equal(connectServices.length, 1);
  assert.equal(connectServices[0].address, "192.168.1.99:41235");
  assert.equal(pairingServices.length, 1);
  assert.equal(pairingServices[0].address, "192.168.1.99:37111");
});

test("validateIpPort accepts valid IPv4:port and rejects invalid", () => {
  assert.deepEqual(validateIpPort("192.168.1.50:41235"), {
    ip: "192.168.1.50",
    port: 41235,
    address: "192.168.1.50:41235",
  });
  assert.equal(validateIpPort("999.1.1.1:41235"), null);
  assert.equal(validateIpPort("192.168.1.50:0"), null);
  assert.equal(validateIpPort("not-an-ip"), null);
});

test("computeDeviceId distinguishes two phones with identical model names", () => {
  const id1 = computeDeviceId({ hardwareSerial: "SERIAL_A", model: "Pixel 7" }, "192.168.1.10:1111");
  const id2 = computeDeviceId({ hardwareSerial: "SERIAL_B", model: "Pixel 7" }, "192.168.1.11:2222");
  assert.notEqual(id1, id2);
  assert.equal(id1, "hw:SERIAL_A");
});

test("DeviceStore upsert, rename, and forget", async () => {
  const mem = new Map();
  const mockState = {
    get: (k, def) => (mem.has(k) ? mem.get(k) : def),
    update: async (k, v) => mem.set(k, v),
  };
  const store = new DeviceStore(mockState);
  await store.upsert({ id: "hw:123", model: "Pixel 7", transport: "Wireless", lastAddress: "192.168.1.10:41235" });
  await store.rename("hw:123", "My Test Phone");
  assert.equal(store.get("hw:123").customName, "My Test Phone");
  await store.forget("hw:123");
  assert.equal(store.get("hw:123"), null);
});
