import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("calculator host stops only its own server and tolerates repeated stops", {
  skip: process.platform !== "win32",
}, async t => {
  const root = mkdtempSync(join(tmpdir(), "gbf launcher "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const file of ["host.ps1", "player-root.ps1"]) {
    copyFileSync(new URL("../launcher/" + file, import.meta.url), join(root, file));
  }
  const dir = join(root, "dist/apps/server");
  mkdirSync(dir, { recursive: true });
  // Limit the lifetime even if an assertion interrupts the test.
  writeFileSync(join(dir, "webServer.js"), `
    setTimeout(() => process.exit(), 60000);
    require("node:http").createServer((req, res) => res.end("ok"))
      .listen(Number(process.env.GBF_CALCULATOR_PORT), "127.0.0.1");
  `);
  function request(action) {
    const body = Buffer.from(JSON.stringify({ action }));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    const response = execFileSync("powershell.exe", [
      "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "RemoteSigned", "-File", join(root, "host.ps1"),
    ], { input: Buffer.concat([size, body]), windowsHide: true, timeout: 30000 });
    assert.equal(response.readUInt32LE(), response.length - 4);
    return JSON.parse(response.subarray(4));
  }

  const other = createServer();
  await new Promise(resolve => other.listen(0, "127.0.0.1", resolve));
  const { port } = other.address();
  writeFileSync(join(root, "config.json"), JSON.stringify({ port, checkout: root }));
  try {
    assert.equal(request("stop").ok, false);
    assert.ok(other.listening);
  } finally {
    await new Promise(resolve => other.close(resolve));
  }
  assert.deepEqual(request("open"), { ok: true, port });
  assert.deepEqual(request("stop"), { ok: true, stopped: true });
  assert.deepEqual(request("stop"), { ok: true, stopped: false });
});
