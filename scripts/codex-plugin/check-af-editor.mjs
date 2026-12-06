// Run after building mcp-server. Set CHROME_PATH and PLAYWRIGHT_PATH for the test browser.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const cwd = fileURLToPath(new URL("../../", import.meta.url));
const local = await mkdtemp(path.join(tmpdir(), "gbf-af-editor-test-"));
let browser;
let server;
try {
  const listener = createServer().listen(0, "127.0.0.1");
  await once(listener, "listening");
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const env = { ...process.env, LOCALAPPDATA: local, GBF_CALCULATOR_PORT: String(port) };
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, ["tools/af-inventory.mjs", ...args], { cwd, env }));
  const id = "9007199254740993";
  const data = Array.from({ length: 35 }, (_, i) => ({
    id: i === 0 ? id : String(i), name: i < 2 ? "同名AF" : "検証AF" + i, level: "5",
    skill1_info: { name: "攻撃力", skill_id: 10011, skill_quality: 4, effect_value: "+2%" },
  }));
  const fixture = path.join(local, "fixture.json");
  await writeFile(fixture, JSON.stringify(data));
  cli("import-json", fixture);
  server = spawn(process.execPath, ["mcp-server/dist/webServer.js"], { cwd, env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  await Promise.race([once(server.stderr, "data"), once(server, "exit").then(() => { throw Error("Server exited before startup"); })]);
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--enable-experimental-web-platform-features", "--enable-features=WebMCP"] });
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:" + port + "/");
  await page.getByRole("link", { name: "AFデータ一覧" }).click();
  await page.waitForFunction(() => document.querySelector("#toolStatus").textContent);
  assert.equal(await page.locator("#toolStatus").innerText(), "WebMCP 接続可能");
  const tool = async (name, input) => {
    const result = await page.evaluate(async args => {
      const context = document.modelContext;
      const definition = (await context.getTools()).find(t => t.name === args.name);
      return context.executeTool(definition, args.input);
    }, { name, input });
    return typeof result === "string" ? JSON.parse(result) : result;
  };
  await page.locator("#rows button").first().waitFor();
  assert.equal(await page.locator("#rows tr").count(), 30);
  await page.locator("#next").click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 5);
  await page.locator("#query").fill("同名AF");
  await page.locator("#search button").click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 2);
  const first = await tool("list_owned_artifacts", { query: "同名AF", limit: 1 });
  assert.equal(first.items.length, 1);
  assert.equal((await tool("list_owned_artifacts", { query: "同名AF", after: first.next })).items[0].id, id);
  const row = page.locator('tr[data-id="' + id + '"] button');
  await row.click();
  await page.locator("#memo").fill("画面から記入");
  await page.locator("#rating").selectOption("4");
  await page.locator("#review button.primary").click();
  await page.waitForFunction(() => document.querySelector("#editStatus").textContent === "保存しました。");
  const read = await tool("get_owned_artifact", { id });
  assert.equal(read.memo, "画面から記入");
  assert.equal(read.rating, 4);
  const edit = await tool("update_artifact_review", { id, expectedRevision: read.revision, changes: { candidate: "favorite", reason: "AIの候補" } });
  assert.equal(edit.memo, read.memo);
  assert.equal(await page.locator("#candidate").inputValue(), "favorite");
  await page.locator("#memo").fill("未保存の入力");
  await tool("update_artifact_review", { id, expectedRevision: edit.revision, changes: { rating: 5 } });
  assert.equal(await page.locator("#memo").inputValue(), "未保存の入力");
  await page.locator("#review button.primary").click();
  await page.waitForFunction(() => document.querySelector("#editStatus").textContent.includes("別の編集"));
  assert.equal(cli("get", id).rating, 5);
  assert.equal(cli("get", id).memo, read.memo);
  await page.reload();
  await page.locator("#query").fill(id);
  await page.locator("#search button").click();
  await row.click();
  await page.waitForFunction(() => document.querySelector("#memo").value === "画面から記入");
  assert.equal(await page.locator("#rating").inputValue(), "5");
  const settings = await tool("get_artifact_score_settings", {});
  assert.match(settings.guidance, /公式告知12084/);
  assert.equal(settings.catalog.length, 63);
  assert.equal(settings.revision, 0);
  const changes = { skillScores: { attack_power: 18 } };
  const preview = await tool("preview_artifact_scores", { ids: [id], changes });
  assert.deepEqual([preview.items[0].before.total, preview.items[0].after.total, preview.items[0].delta], [9,17,8]);
  assert.equal(cli("get", id).score.total, 9);
  await page.locator("#scoreEditor > summary").click();
  await page.getByText("第1・第2枠", { exact: true }).click();
  const weight = page.locator("#weight-skillScores-attack_power");
  await weight.fill("18");
  await page.locator("#previewWeights").click();
  await page.waitForFunction(() => document.querySelector("#weightPreview").textContent.includes("変更後 17点"));
  await page.getByRole("button", { name: "採点設定を保存" }).click();
  await page.waitForFunction(() => document.querySelector("#weightStatus").textContent.includes("保存しました"));
  assert.equal((await tool("get_owned_artifact", { id })).score.total, 17);
  assert.equal((await tool("get_artifact_score_settings", {})).settings.skillScores.attack_power, 18);
  await tool("update_artifact_score_settings", { expectedRevision: 1, changes: { skillScores: { attack_power: 22 } } });
  assert.equal(await weight.inputValue(), "22");
  await page.waitForFunction(() => document.querySelector("#customScore").textContent.includes("21点"));
  await weight.fill("23");
  await tool("update_artifact_score_settings", { expectedRevision: 2, changes: { tableRankPenalties: { b: 2 } } });
  await page.getByRole("button", { name: "採点設定を保存" }).click();
  await page.waitForFunction(() => document.querySelector("#weightStatus").textContent.includes("再取得"));
  assert.equal(await weight.inputValue(), "23");
  await page.reload();
  const persisted = await tool("get_artifact_score_settings", {});
  assert.equal(persisted.revision, 3);
  assert.equal(persisted.settings.skillScores.attack_power, 22);
  assert.equal(cli("get", id).score.total, 20);
  assert.equal(cli("get", id).memo, read.memo);
  console.log("PASS: Chrome", browser.version(), "UI, native WebMCP, pagination, concurrent edits and SQLite persistence");
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, "exit");
    server.kill();
    await stopped;
  }
  await rm(local, { recursive: true, force: true });
}
