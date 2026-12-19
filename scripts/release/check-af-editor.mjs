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
  const cli = (...args) => JSON.parse(execFileSync(process.execPath, ["packages/artifacts/af-inventory.mjs", ...args], { cwd, env }));
  const id = "9007199254740993";
  const data = Array.from({ length: 185 }, (_, i) => ({
    id: i === 0 ? id : String(i), name: i < 2 ? "同名AF" : "検証AF" + i, level: "5",
    artifact_id: "301010101", attribute: i % 2 ? "2" : "1", kind: i % 2 ? "2" : "1",
    is_locked: i === 1, is_unnecessary: i === 0, is_quirk: i === 2,
    skill1_info: { name: "攻撃力", skill_id: 10011, skill_quality: 4, effect_value: "+2%" },
    ...(i < 2 && { skill2_info: { name: "追加効果", effect_value: 0, is_max_quality: true } }),
    ...(i === 2 && { skill2_info: { name: "クァーキー専用効果", effect_value: "1%" } }),
    ...([2, 3].includes(i) && { skill3_info: { name: "追加効果", effect_value: "+1%" } }),
    ...(i % 2 === 0 && { skill4_info: { name: "特殊効果", effect_value: "1%" } }),
  }));
  const fixture = path.join(local, "fixture.json");
  await writeFile(fixture, JSON.stringify(data));
  cli("import-json", fixture);
  server = spawn(process.execPath, ["dist/apps/server/webServer.js"], { cwd, env, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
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
  const firstRow = page.locator("#rows tr").first();
  assert.equal(await firstRow.getAttribute("data-id"), "1");
  assert.deepEqual(await firstRow.locator(".tier").allTextContents(), ["Tier B", "Tier A"]);
  assert.deepEqual(await firstRow.locator(".skill-list strong").allTextContents(), ["+2%", "0"]);
  await page.waitForFunction(() => [...document.querySelectorAll("#rows tr:first-child img")].filter(img => img.naturalWidth > 0).length === 3);
  assert.equal(await firstRow.locator(".af-mark").count(), 0);
  const upper = page.getByRole("navigation", { name: "一覧上部のページ切り替え" });
  const lower = page.getByRole("navigation", { name: "一覧下部のページ切り替え" });
  const numbers = upper.getByRole("group", { name: "ページ番号" });
  for (const pager of [upper, lower]) {
    const strip = pager.locator(".page-numbers");
    assert.equal(await strip.locator("button").count(), 7);
    assert.equal(await strip.evaluate(el => el.scrollWidth > el.clientWidth && getComputedStyle(el).scrollbarWidth === "none"), true);
    assert.deepEqual(await pager.locator(".page-arrows button").allTextContents(), ["<<", "<", ">", ">>"]);
    assert.deepEqual(await pager.locator(".page-arrows :disabled").allTextContents(), ["<<", "<"]);
  }
  await numbers.hover();
  await page.mouse.wheel(0, 220);
  await page.waitForFunction(() => document.querySelector(".page-numbers").scrollLeft > 0);
  await numbers.getByRole("button", { name: "7ページ目" }).click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 5);
  assert.equal(await firstRow.getAttribute("data-id"), "181");
  for (const pager of [upper, lower]) {
    assert.equal(await pager.locator("[aria-current=page]").innerText(), "7");
    assert.deepEqual(await pager.locator(".page-arrows :disabled").allTextContents(), [">", ">>"]);
  }
  await lower.getByRole("button", { name: "前のページ" }).click();
  await page.waitForFunction(() => document.querySelector("#rows tr").dataset.id === "151");
  await upper.getByRole("button", { name: "次のページ" }).click();
  await page.waitForFunction(() => document.querySelector("#rows tr").dataset.id === "181");
  await upper.getByRole("button", { name: "最初のページ" }).click();
  await page.waitForFunction(() => document.querySelector("#rows tr").dataset.id === "1");
  await lower.getByRole("button", { name: "最後のページ" }).click();
  await page.waitForFunction(() => document.querySelector("#rows tr").dataset.id === "181");
  await page.locator("#query").fill("同名AF");
  await page.locator("#search button[type=submit]").click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 2);
  for (const pager of [upper, lower]) {
    assert.equal(await pager.locator("[aria-current=page]").innerText(), "1");
    assert.equal(await pager.locator(".page-numbers button").count(), 1);
    assert.equal(await pager.locator(".page-arrows :disabled").count(), 4);
  }
  const first = await tool("list_owned_artifacts", { query: "同名AF", limit: 1 });
  assert.ok(first.skillGroups[0].includes("攻撃力"));
  assert.ok(!first.skillOptions.includes("クァーキー専用効果"));
  assert.ok(!first.skillGroups.flat().includes("クァーキー専用効果"));
  const quirks = await tool("list_owned_artifacts", { artifactTypes: ["quirk"] });
  assert.ok(quirks.items[0].skills.some(skill => skill.name === "クァーキー専用効果"));
  assert.equal(first.items.length, 1);
  assert.equal((await tool("list_owned_artifacts", { query: "同名AF", after: first.next })).items[0].id, id);
  for (const [sort, firstId] of [["score-desc", "2"], ["score-asc", "1"], ["id-desc", id]]) {
    const results = await tool("list_owned_artifacts", { sort, limit: 100 });
    assert.equal(results.items[0].id, firstId);
    const tail = await tool("list_owned_artifacts", { sort, limit: 100, after: results.next });
    assert.equal(new Set([...results.items, ...tail.items].map(item => item.id)).size, data.length);
  }
  await page.locator("#filters > summary").click();
  await page.locator("#gameStates").getByText("不要品", { exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 1);
  assert.equal(await firstRow.getAttribute("data-id"), id);
  for (const group of ["attributes", "kinds"]) {
    for (const value of ["1", "2"]) await page.locator('#' + group + ' input[value="' + value + '"]').check();
  }
  await page.locator("#gameStates").getByText("お気に入り", { exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 2);
  await page.locator("#search button[type=reset]").click();
  const applySet = async (index, choices) => {
    await page.getByRole("button", { name: "条件セット" + index, exact: true }).click();
    for (const [group, name] of choices) {
      await page.locator("#skillTab" + group).click();
      await page.locator("#skillGroup" + group).getByLabel(name, { exact: true }).check();
    }
    await page.locator("#skillPicker").getByRole("button", { name: "適用" }).click();
  };
  await applySet(1, [[1, "追加効果"], [2, "追加効果"]]);
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 4);
  await page.getByRole("button", { name: "条件セット1", exact: true }).click();
  const picker = page.locator("#skillPicker");
  assert.equal(await picker.getByRole("tabpanel").count(), 1);
  assert.equal(await picker.getByLabel("クァーキー専用効果").count(), 0);
  const rows = picker.getByRole("tabpanel").locator("label");
  const bounds = await rows.evaluateAll(labels => labels.map(label => label.getBoundingClientRect().toJSON()));
  assert.ok(bounds.length >= 2 && bounds.every((rect, i) => i === 0 || rect.top >= bounds[i - 1].bottom));
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#skillTab2").getAttribute("aria-selected"), "true");
  assert.equal(await picker.getByRole("tabpanel").getByLabel("追加効果", { exact: true }).isChecked(), true);
  await page.keyboard.press("Escape");
  await applySet(2, [[3, "特殊効果"]]);
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 2);
  await applySet(3, [[2, "追加効果"]]);
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 1);
  assert.equal(await firstRow.getAttribute("data-id"), "2");
  await page.getByRole("button", { name: "条件セット3", exact: true }).click();
  await page.locator("#clearSkillSet").click();
  await page.locator("#cancelSkills").click();
  assert.match(await page.locator("#skillSetSummary2").innerText(), /追加効果/);
  await page.locator("#search button[type=reset]").click();
  await page.locator('#artifactTypes input[value="quirk"]').check();
  await page.waitForFunction(() => document.querySelector("#listStatus").textContent.startsWith("1件中"));
  assert.equal(await firstRow.getAttribute("data-id"), "2");
  await page.locator('#managementStates input[value="keep"]').check();
  await page.waitForFunction(() => document.querySelector("#listStatus").textContent.includes("該当するAFはありません"));
  await page.locator('#managementStates input[value="unclassified"]').check();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 1);
  await page.locator("#search button[type=reset]").click();
  await page.waitForFunction(() => document.querySelector("#rows").rows.length === 30);
  await page.locator("#sort").selectOption("id-desc");
  await page.waitForFunction(id => document.querySelector("#rows tr")?.dataset.id === id, id);
  await page.locator('#attributes input[value="1"]').check();
  await page.waitForFunction(() => document.querySelector(".page-numbers").childElementCount === 4);
  await numbers.getByRole("button", { name: "3ページ目" }).click();
  await page.waitForFunction(() => document.querySelector("#rows tr")?.dataset.id === "66");
  await numbers.getByRole("button", { name: "1ページ目" }).click();
  await page.waitForFunction(id => document.querySelector("#rows tr")?.dataset.id === id, id);
  await page.locator("#filters > summary").click();
  const row = page.locator('tr[data-id="' + id + '"] button');
  const table = page.locator("table");
  const listWidth = (await table.boundingBox()).width;
  await row.click();
  assert.equal(await page.locator("#drawer").isVisible(), true);
  assert.equal((await table.boundingBox()).width, listWidth);
  await page.locator("#memo").fill("画面から記入");
  await page.locator("#rating").selectOption("4");
  await page.locator("#candidate").selectOption("keep");
  await page.locator("#reason").fill("代替装備を検討中");
  await page.locator("#review button.primary").click();
  await page.waitForFunction(() => document.querySelector("#editStatus").textContent === "保存しました。");
  const read = await tool("get_owned_artifact", { id });
  assert.equal(read.memo, "画面から記入");
  assert.equal(read.rating, 4);
  assert.equal(read.candidate, "keep");
  await row.locator(".af-mark.keep").waitFor({ state: "attached" });
  const kept = await tool("list_owned_artifacts", { managementStates: ["keep"], gameStates: ["unnecessary"],
    artifactTypes: ["normal"], skillSets: [[{ group: 3, name: "特殊効果" }]] });
  assert.deepEqual(kept.items.map(item => item.id), [id]);
  const edit = await tool("update_artifact_review", { id, expectedRevision: read.revision, changes: { candidate: "favorite", reason: "AIの候補" } });
  assert.equal(edit.memo, read.memo);
  assert.equal(await page.locator("#candidate").inputValue(), "favorite");
  await row.locator(".af-mark.favorite").waitFor({ state: "attached" });
  await page.locator("#memo").fill("未保存の入力");
  await tool("update_artifact_review", { id, expectedRevision: edit.revision, changes: { rating: 5 } });
  assert.equal(await page.locator("#memo").inputValue(), "未保存の入力");
  await page.locator("#review button.primary").click();
  await page.waitForFunction(() => document.querySelector("#editStatus").textContent.includes("別の編集"));
  assert.equal(cli("get", id).rating, 5);
  assert.equal(cli("get", id).memo, read.memo);
  await page.reload();
  await page.locator("#query").fill(id);
  await page.locator("#search button[type=submit]").click();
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
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#drawer").isVisible(), false);
  assert.equal((await table.boundingBox()).width, listWidth);
  await page.setViewportSize({ width: 360, height: 780 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await row.click();
  await page.locator("#closeDrawer").click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator("#scoreEditor > summary").click();
  await page.locator("#weightGroups").getByText("第1・第2枠", { exact: true }).click();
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
