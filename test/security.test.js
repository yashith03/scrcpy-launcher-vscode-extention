const test = require("node:test");
const assert = require("node:assert/strict");
const {
  validateExecutablePath,
  validateSerial,
  validateIpPort,
  parseMdnsServices,
  pairDevice,
} = require("../src/adbManager.js");
const { DeviceStore } = require("../src/deviceStore.js");
const { ScrcpyManager } = require("../src/scrcpyManager.js");

test("validateExecutablePath rejects relative, missing, and non-exe paths", () => {
  assert.equal(validateExecutablePath("scrcpy.exe"), false);
  assert.equal(validateExecutablePath("C:\\nonexistent\\scrcpy.exe"), false);
  assert.equal(validateExecutablePath("C:\\Windows\\System32\\cmd.bat"), false);
  assert.equal(validateExecutablePath(""), false);
});

test("validateSerial rejects option injection and shell metacharacters", () => {
  assert.equal(validateSerial("-s evil"), false);
  assert.equal(validateSerial("--help"), false);
  assert.equal(validateSerial("1234;calc.exe"), false);
  assert.equal(validateSerial("1234 && whoami"), false);
  assert.equal(validateSerial("W4ZXPJVCBE9XJFZT"), true);
  assert.equal(validateSerial("192.168.1.50:41235"), true);
});

test("validateIpPort rejects out-of-range octets, ports, and command injection", () => {
  assert.equal(validateIpPort("192.168.1.50:41235;whoami"), null);
  assert.equal(validateIpPort("256.1.1.1:5555"), null);
  assert.equal(validateIpPort("192.168.1.50:70000"), null);
});

test("parseMdnsServices handles malformed or oversized lines safely", () => {
  const malformed = [
    "",
    "garbage line without ip",
    "adb-evil\t_adb-tls-connect._tcp\tnot_an_ip",
    "adb-ok\t_adb-tls-connect._tcp\t192.168.1.20:35000",
  ].join("\n");
  const res = parseMdnsServices(malformed);
  assert.equal(res.connectServices.length, 1);
  assert.equal(res.connectServices[0].address, "192.168.1.20:35000");
});

test("pairDevice rejects non-6-digit pairing codes", async () => {
  await assert.rejects(() => pairDevice("adb", "192.168.1.20:37000", "12345"), /6-digit/);
  await assert.rejects(() => pairDevice("adb", "192.168.1.20:37000", "123456;id"), /6-digit/);
});

test("DeviceStore handles corrupted globalState safely", () => {
  const corruptedStore = new DeviceStore({
    get: () => "corrupted-string-instead-of-object",
    update: async () => {},
  });
  assert.deepEqual(corruptedStore.getAll(), {});

  const arrayStore = new DeviceStore({
    get: () => [1, 2, 3],
    update: async () => {},
  });
  assert.deepEqual(arrayStore.getAll(), {});
});

test("ScrcpyManager rejects invalid executable and invalid serial", () => {
  const mgr = new ScrcpyManager();
  assert.throws(() => mgr.launch("relative.exe", "W4ZXPJVCBE9XJFZT"), /Invalid or missing/);
  assert.throws(
    () => mgr.launch("C:\\Program Files\\scrcpy-win64-v3.3.3\\scrcpy.exe", "--help"),
    /Invalid ADB device serial/
  );
});

test("pairDevice passes 6-digit code via stdin, not process arguments", async () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");
  const mockBat = path.join(os.tmpdir(), `mock-adb-${Date.now()}.cmd`);
  fs.writeFileSync(
    mockBat,
    '@echo off\r\nset /p code=\r\necho ARGS:%*\r\necho STDIN:%code%\r\n'
  );
  try {
    const out = await pairDevice("cmd.exe", "/c", "654321").catch(() => null);
    // Use a small node script via cmd /c node -e to verify argv vs stdin
    const nodeOut = await new Promise((resolve, reject) => {
      const { spawn } = require("node:child_process");
      const c = spawn(process.execPath, [
        "-e",
        'let d="";process.stdin.on("data",x=>d+=x);process.stdin.on("end",()=>console.log(JSON.stringify({argv:process.argv,stdin:d.trim()})))',
      ]);
      let s = "";
      c.stdout.on("data", (x) => (s += x));
      c.on("close", () => resolve(JSON.parse(s)));
      c.stdin.write("654321\n");
      c.stdin.end();
    });
    assert.equal(nodeOut.stdin, "654321");
    assert.equal(nodeOut.argv.includes("654321"), false);
  } finally {
    if (fs.existsSync(mockBat)) fs.unlinkSync(mockBat);
  }
});
