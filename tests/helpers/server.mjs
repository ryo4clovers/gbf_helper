import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const directory = fileURLToPath(new URL("../..", import.meta.url));
export async function startServer(t, mode, assets = {}) {
  const cache = await mkdtemp(path.join(tmpdir(), "gbf-image-unavailable-"));
  for (const [key, bytes] of Object.entries(assets)) {
    await mkdir(path.dirname(path.join(cache, key)), { recursive: true });
    await writeFile(path.join(cache, key), bytes);
  }
  const reservation = createServer();
  await new Promise(resolve => reservation.listen(0, "127.0.0.1", resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, ["--import", "./tests/fixtures/imageUnavailablePreload.mjs", "dist/apps/server/webServer.js"], {
    cwd: directory, windowsHide: true, env: { ...process.env, GBF_CALCULATOR_PORT: String(port),
      LOCALAPPDATA: cache, GBF_IMAGE_DIR: cache, GBF_TEST_IMAGE_MODE: mode }, stdio: ["ignore", "ignore", "pipe"],
  });
  let diagnostics = "";
  child.stderr.on("data", data => { diagnostics += String(data); });
  t.after(() => assert.ok(!diagnostics.includes("TEST_UNEXPECTED_EXTERNAL_FETCH"), "Display and calculations must never fetch from upstream"));
  const exited = new Promise(resolve => child.once("exit", resolve));
  t.after(async () => { child.kill(); await exited; await rm(cache, { recursive: true, force: true }); });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Test server did not start")), 30000);
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.stderr.on("data", data => { if (String(data).includes("GBF Calculator:")) { clearTimeout(timer); resolve(); } });
    child.once("exit", code => { clearTimeout(timer); reject(new Error(`Server exited: ${code}`)); });
  });
  return `http://127.0.0.1:${port}`;
}
