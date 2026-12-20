import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { readFile, writeFile, mkdtemp, mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { once } from "node:events";
import path from "node:path";
import os from "node:os";

const [codex, plugin] = process.argv.slice(2);
assert(codex && plugin && process.env.CODEX_HOME, "Pass Codex executable and installed plugin path with isolated CODEX_HOME");
const runtime = path.join(plugin, "runtime/node.exe");
const workspace = await mkdtemp(path.join(os.tmpdir(), "gbf-player-smoke-"));
const env = { ...process.env, PATH: process.env.SystemRoot + "\\System32" };
delete env.GBF_KNOWLEDGE_PATH;
delete env.NODE_PATH;
const options = { cwd: workspace, env, windowsHide: true };
const app = spawn(codex, ["app-server", "--stdio"], { ...options, stdio: ["pipe", "pipe", "inherit"] });
const lines = createInterface({ input: app.stdout });
const pending = new Map();
let sequence = 0;
lines.on("line", line => {
  const message = JSON.parse(line);
  const handler = pending.get(message.id);
  if (!handler) return;
  pending.delete(message.id);
  if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
  else handler.resolve(message.result);
});
function send(data) {
  app.stdin.write(JSON.stringify(data) + "\n");
}
function rpc(method, params) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Timeout: " + method)), 45000);
    pending.set(id, {
      resolve(result) { clearTimeout(timeout); resolve(result); },
      reject(error) { clearTimeout(timeout); reject(error); }
    });
    send({ id, method, params });
  });
}
let web;
try {
  await rpc("initialize", { clientInfo: { name: "gbf-smoke", version: "1" }, capabilities: { experimentalApi: true } });
  send({ method: "initialized", params: {} });
  const { thread } = await rpc("thread/start", { cwd: workspace, ephemeral: true, approvalPolicy: "never" });
  const { data } = await rpc("mcpServerStatus/list", { threadId: thread.id });
  const server = data.find(s => s.tools.calculate_normal_attack_damage);
  assert(server, "Codex did not discover calculator: " + JSON.stringify(data.map(s => s.name)));
  console.log("Codex-discovered MCP tools:", Object.keys(server.tools).length);
  async function call(tool, args) {
    const result = await rpc("mcpServer/tool/call", { threadId: thread.id, server: server.name, tool, arguments: args });
    assert(!result.isError, tool + " returned an error");
    return result;
  }
  const topics = await call("search_mechanics", { query: "ラカム" });
  assert.match(topics.content[0].text, /new-player-tutorial/);
  const article = await call("get_mechanics_topic", { id: "new-player-tutorial" });
  assert.match(article.content[0].text, /帝国から街を守る/);
  assert.match(article.content[0].text, /ステータス: 下書き/);
  assert.match(article.content[0].text, /出典:/);
  console.log("Rackam chapter 2: matched source, observation and draft status");
  function cli(script, input) {
    return JSON.parse(execFileSync(runtime, [path.join(plugin, "tools", script), input], { ...options, encoding: "utf8" }));
  }
  const news = cli("notices.mjs", "正式サービス開始");
  assert(news.matches.some(row => row.id === "1" && row.published_jst.startsWith("2014-03-10") && row.source));
  const deckPath = path.join(workspace, "test deck.json");
  await writeFile(deckPath, JSON.stringify({ deck: { name: "test", npc: {}, pc: {
    param: { attribute: 1, hp: 1000, attack: 2500 }, weapons: { 1: { master: { id: "1010000400", name: "ブロンズソード" },
    param: { id: "instance-must-be-absent", level: 1, skill_level: 1, attack: 70, hp: 6 } } }, summons: {}, sub_summons: {}
  } } }));
  const converted = cli("convert-deck.mjs", deckPath);
  assert.equal(converted.weapons[0].weaponId, "1010000400");
  assert(!JSON.stringify(converted).includes("instance-must-be-absent"));
  console.log("Notice ID 1 and synthetic deck conversion OK");
  const afOptions = { ...options, env: { ...env, LOCALAPPDATA: workspace } };
  const afCli = (...args) => JSON.parse(execFileSync(runtime, [path.join(plugin, "packages/artifacts/af-inventory.mjs"), ...args], afOptions));
  const oldAf = path.join(workspace, "test-af.json");
  await writeFile(oldAf, JSON.stringify([{ id: "9007199254740993", name: "試験AF" }]));
  assert.deepEqual(afCli("list"), []);
  afCli("import-json", oldAf);
  afCli("candidate", "9007199254740993", "favorite", "試験用");
  assert.equal(afCli("get", "9007199254740993").candidate, "favorite");
  console.log("Installed SQLite AF inventory and candidate update OK");
  const imagePack = path.join(workspace, "drive-download");
  const imageName = "3000000001_01_low.jpg";
  const sampleImage = Buffer.from([255,216,1,2,255,217]);
  await mkdir(path.join(imagePack, "character"), { recursive: true });
  await writeFile(path.join(imagePack, "character", imageName), sampleImage);
  const archive = path.join(workspace, "drive-images.zip");
  execFileSync("tar.exe", ["-a", "-cf", archive, "-C", imagePack, "character"], options);
  const imageOptions = { ...afOptions, env: { ...afOptions.env, GBF_IMAGE_DIR: "" } };
  const powershell = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const install = () => JSON.parse(execFileSync(powershell, ["-NoProfile", "-NonInteractive", "-File",
    path.join(plugin, "tools/install-drive-images.ps1"), "-Archive", archive], imageOptions));
  assert.equal(install().installed, 1);
  assert.equal(install().unchanged, 1);
  assert.deepEqual(await readFile(path.join(workspace, "GBFHelper/user/images/character", imageName)), sampleImage);
  console.log("Downloaded image archive installed into the isolated Windows user directory");
  const request = JSON.parse(await readFile(path.join(plugin, "data/examples/normal-attack-request.v1.json"), "utf8"));
  const baseline = (await call("calculate_normal_attack_damage", request)).structuredContent;
  const changed = structuredClone(request);
  changed.deckConfig.weapons[1] = { ...converted.weapons[0], slot: 2, position: "grid" };
  const replacement = (await call("calculate_normal_attack_damage", changed)).structuredContent;
  const range = result => result.result.totalDamageDistribution;
  assert(range(baseline).minimumDamage > range(replacement).minimumDamage);
  console.log("Original / replacement range:", [baseline, replacement].map(r => [range(r).minimumDamage, range(r).maximumDamage]));
  const port = String(20000 + process.pid % 25000);
  web = spawn(runtime, [path.join(plugin, "dist/apps/server/webServer.js")], {
    ...options, env: { ...env, GBF_CALCULATOR_PORT: port }, stdio: ["ignore", "ignore", "pipe"]
  });
  const webReady = once(web.stderr, "data", { signal: AbortSignal.timeout(10000) });
  assert.match((await webReady)[0].toString(), /GBF Calculator/);
  const url = "http://127.0.0.1:" + port;
  assert.match(await (await fetch(url)).text(), /計算/);
  const brand = JSON.parse(await readFile(path.join(plugin, "assets/brand/manifest.json"), "utf8"));
  for (const route of [
    "artifacts.html", "battle.html", "actions.html", "progress.html",
    "app.js", "artifacts.js", "battle.js", "actions.js", "progress.js",
    "calculator.css", "helper-theme.css", "helper-theme.js", "af-thumbnail.js",
    ...Object.keys(brand.web).map(route => route.slice(1)),
  ]) {
    const response = await fetch(url + "/" + route);
    assert.equal(response.status, 200, route);
    assert.ok((await response.arrayBuffer()).byteLength > 0, route);
  }
  console.log("Installed Web pages, bundles and shared assets OK");
  const viaWeb = await fetch(url + "/api/calculate", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(changed)
  });
  assert.equal(viaWeb.status, 200);
  assert.deepEqual(range(await viaWeb.json()), range(replacement));
  console.log("Installed Web UI and MCP calculation agree");
} finally {
  web?.kill();
  app.stdin.end();
  lines.close();
  app.kill();
}
