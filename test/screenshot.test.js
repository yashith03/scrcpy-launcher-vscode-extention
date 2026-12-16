const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const {
  sanitizeSegment,
  resolveTargetDir,
  generateFilename,
  captureScreenshot,
} = require("../src/screenshotService.js");

test("sanitizeSegment prevents path traversal and special characters", () => {
  assert.equal(sanitizeSegment("..\\..\\evil"), "____evil");
  assert.equal(sanitizeSegment("hw:R58M1234"), "hw_R58M1234");
  assert.equal(sanitizeSegment(""), "device");
});

test("resolveTargetDir rejects relative paths and organizes by device", () => {
  assert.throws(() => resolveTargetDir("relative\\dir", true, "dev1"), /absolute path/);
  const dir = resolveTargetDir("C:\\Users\\user\\Pictures", true, "hw:123");
  assert.equal(dir, path.join("C:\\Users\\user\\Pictures", "hw_123"));
});

test("generateFilename produces unique timestamped PNG names", () => {
  const f1 = generateFilename(new Date(2026, 11, 17, 0, 30, 15, 42));
  assert.equal(f1, "scrcpy_20261217_003015_042.png");
});

test("captureScreenshot rejects invalid serials", async () => {
  await assert.rejects(
    () => captureScreenshot("adb", "--help", "C:\\tmp\\out.png"),
    /Invalid device serial/
  );
});
