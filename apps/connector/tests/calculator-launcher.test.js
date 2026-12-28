import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("open uses a new tab without calling the launcher and remembers the last launched port", async t => {
  const tabs = [], actions = [];
  const settings = {};
  let receive, result = { ok: false, error: "未対応の操作です。" };
  const ignored = { addListener() {} };
  globalThis.chrome = {
    storage: { local: {
      get: async key => ({ [key]: settings[key] }),
      set: async values => Object.assign(settings, values),
    } },
    debugger: { onEvent: ignored, onDetach: ignored },
    runtime: {
      onConnect: ignored,
      onMessage: { addListener(fn) { receive = fn; } },
      sendNativeMessage: async (host, { action }) => {
        assert.equal(host, "jp.gbfhelper.calculator");
        actions.push(action);
        return result;
      },
    },
    tabs: { create: async ({ url }) => tabs.push(url) },
  };
  t.after(() => { delete globalThis.chrome; });
  await import("../background.js");
  const send = type => new Promise(resolve => receive({ type }, {}, resolve));
  assert.equal((await send("OPEN_CALCULATOR")).ok, true);
  assert.deepEqual(actions, []);
  assert.deepEqual(tabs, ["http://127.0.0.1:4174/"]);
  result = { ok: true, port: 65536 };
  assert.equal((await send("START_CALCULATOR")).ok, false);
  assert.deepEqual(settings, {});
  result = { ok: true, port: 4173 };
  assert.equal((await send("START_CALCULATOR")).ok, true);
  assert.equal(tabs.length, 1);
  assert.equal((await send("OPEN_CALCULATOR")).ok, true);
  result = { ok: true, port: 4180 };
  assert.equal((await send("OPEN_AF_EDITOR")).ok, true);
  assert.equal((await send("OPEN_CALCULATOR")).ok, true);
  assert.deepEqual(tabs, [
    "http://127.0.0.1:4174/", "http://127.0.0.1:4173/",
    "http://127.0.0.1:4180/artifacts.html", "http://127.0.0.1:4180/",
  ]);
  assert.deepEqual(actions, ["open", "open", "openAfEditor"]);
});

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
    assert.equal(request("openRunning").ok, false);
    assert.ok(other.listening);
  } finally {
    await new Promise(resolve => other.close(resolve));
  }
  assert.deepEqual(request("openRunning"), { ok: true, running: false });
  assert.deepEqual(request("open"), { ok: true, port });
  assert.deepEqual(request("openRunning"), { ok: true, port });
  assert.deepEqual(request("stop"), { ok: true, stopped: true });
  assert.deepEqual(request("stop"), { ok: true, stopped: false });
});
