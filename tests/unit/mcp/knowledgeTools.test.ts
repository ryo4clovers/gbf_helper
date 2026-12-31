import assert from "node:assert/strict";
import { test } from "node:test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createGbfMcpServer } from "../../../apps/mcp/server.ts";

test("knowledge tools filter, cite evidence and refresh one server's snapshot", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "gbf-search-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL("../../fixtures/knowledge/", import.meta.url), root, { recursive: true });
  const server = createGbfMcpServer(root);
  const client = new Client({ name: "knowledge-test", version: "1" });
  const [c, s] = InMemoryTransport.createLinkedPair();
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([client.connect(c), server.connect(s)]);
  const tools = (await client.listTools()).tools;
  async function call(name: string, args: Record<string, unknown>) {
    assert.equal(tools.find(tool => tool.name === name)?.annotations?.readOnlyHint, true);
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true);
    return (result.content as { text: string }[])[0].text;
  }

  for (const [name, args] of [
    ["list_characters", { element: "火" }],
    ["search_characters", { query: "SR　テストキャラ 火属性", status: "検証済み" }],
    ["get_character", { id_or_name: "test-char-no-ex" }],
    ["list_summons", { status: "検証済み" }],
    ["search_summons", { query: "テスト 召喚石", rarity: "SSR", element: "火" }],
    ["get_summon", { id_or_name: "test-summon" }],
    ["search_mechanics", { query: "満タン 渾身", status: "検証済み" }],
    ["get_mechanics_topic", { id: "test-topic" }],
  ] as const) {
    const text = await call(name, args);
    assert.match(text, /検証状況: 検証済み/);
    assert.match(text, /最終更新: 2026-08-17/);
    assert.match(text, /出典: https:\/\/example\.com/);
    assert.doesNotMatch(text, /test-char-ex/);
  }
  assert.match(await call("search_characters", { query: "テストキャラ", element: "闇" }), /下書き（未検証）/);
  assert.match(await call("search_characters", { query: "火 テストキャラ", element: "闇" }), /見つかりません/);
  assert.match(await call("list_characters", { name: "test character" }), /1件中/);
  assert.match(await call("search_mechanics", { query: "渾身", status: "下書き" }), /見つかりません/);

  const cross = {
    query: "ファイアボール", categories: ["abilities", "characters", "abilities"], status: "検証済み", limit: 1,
  };
  const first = await call("search_knowledge", cross);
  assert.match(first, /全2件.*\nキャラ 1件 \/ アビリティ 1件/);
  assert.match(first, /get_ability .*character:test-char-no-ex:1/);
  assert.doesNotMatch(first, /get_character/);
  const next = await call("search_knowledge", { ...cross, offset: 1 });
  assert.match(next, /get_character .*test-char-no-ex/);
  assert.doesNotMatch(next, /get_ability/);
  assert.match(await call("search_knowledge", { ...cross, offset: 2 }), /範囲外/);
  assert.match(await call("search_knowledge", { ...cross, status: "下書き" }), /全0件/);
  const filtered = await call("search_knowledge", { query: "テスト", element: "火", rarity: "SSR" });
  assert.match(filtered, /全1件.*\nキャラ 0件 \/ 召喚石 1件/);
  assert.match(await call("search_knowledge", { query: "渾身", categories: ["mechanics"] }),
    /get_mechanics_topic .*"id":"test-topic"/);

  const file = path.join(root, "characters", "test-char-no-ex.md");
  await writeFile(file, (await readFile(file, "utf8")) + "\n追記キーワード");
  const query = { query: "追記キーワード" };
  assert.match(await call("search_characters", query), /見つかりません/);
  assert.match(await call("search_characters", { ...query, refresh: true }), /test-char-no-ex/);
  assert.match(await call("get_character", { id_or_name: "test-char-no-ex" }), /追記キーワード/);
  assert.match(await call("search_knowledge", { ...query, categories: ["abilities"] }), /character:test-char-no-ex:1/);
  await writeFile(file, (await readFile(file, "utf8")) + "\n再読込キーワード");
  const updated = { query: "再読込キーワード" };
  assert.match(await call("search_knowledge", { ...updated, refresh: true }), /全2件/);
  assert.match(await call("search_abilities", updated), /character:test-char-no-ex:1/);
});

test("weapon, job and ability tools search the shipped knowledge and keep evidence separate", async t => {
  const server = createGbfMcpServer(path.resolve("knowledge"));
  const client = new Client({ name: "category-test", version: "1" });
  const [c, s] = InMemoryTransport.createLinkedPair();
  t.after(async () => { await client.close(); await server.close(); });
  await Promise.all([client.connect(c), server.connect(s)]);
  const { tools } = await client.listTools();
  async function call(name: string, args: Record<string, unknown>) {
    const annotations = tools.find(tool => tool.name === name)?.annotations;
    assert.equal(annotations?.readOnlyHint, true);
    assert.equal(annotations?.openWorldHint, false);
    const result = await client.callTool({ name, arguments: args });
    assert.notEqual(result.isError, true);
    const text = (result.content as { text: string }[])[0].text;
    assert.match(text, /検証状況:/);
    assert.match(text, /出典:/);
    assert.doesNotMatch(text, /undefined|\[object Object\]/);
    return text;
  }

  const query = "防御DOWN";
  let total = 0;
  for (const category of ["characters", "summons", "weapons", "jobs", "abilities", "mechanics"]) {
    const result = await call("search_" + category, { query, limit: 1 });
    total += Number(result.match(/検索結果 (\d+)件/)![1]);
  }
  assert.ok((await call("search_knowledge", { query })).includes("全" + total + "件"));

  const weapon = "dark-ssr-illustrious-ereshkigal";
  assert.match(await call("list_weapons", { series: "ルミナスシリーズ", weapon_type: "斧" }), /エレシュキガル/);
  assert.match(await call("search_weapons", { query: "闇 SSR 斧 1040315100" }), /エレシュキガル/);
  assert.equal(await call("get_weapon", { id_or_name: weapon }), await call("get_weapon", { id_or_name: "1040315100" }));
  assert.match(await call("list_jobs", { class_tier: "ClassI", weapon_type: "斧" }), /class1-fighter/);
  assert.match(await call("search_jobs", { query: "ファイター レイジ", class_tier: "ClassI" }), /100001/);
  assert.match(await call("get_job", { id_or_name: "100001" }), /ウェポンバースト/);

  const free = await call("list_abilities", { candidate_job: "class4-berserker", category: "limit", name: "ビーストファング" });
  assert.match(free, /202071/);
  const skill = await call("search_abilities", { query: "レイジ 攻撃UP", origin: "free_slot", name: "レイジ" });
  assert.match(skill, /id: 10\]/);
  assert.doesNotMatch(skill, /job:class1-fighter/);
  assert.match(await call("get_ability", { id_or_name: "レイジ" }), /複数.*\n[\s\S]+job:class1-fighter:2/);
  assert.match(await call("get_ability", { id_or_name: "10" }), /外部資料（未検証）/);
  assert.match(await call("get_ability", { id_or_name: "20" }), /外部資料（未検証）[\s\S]+gbf\.wiki\/Priest/);
  assert.match(await call("search_abilities", { query: "茶柱繚乱", owner: "fire-ssr-shion-normal" }), /character:fire-ssr-shion-normal:1/);
  const detail = await call("get_ability", { id_or_name: "character:fire-ssr-shion-normal:1" });
  assert.match(detail, /攻防ダウン/);
  assert.doesNotMatch(detail, /天麩羅閃/);
});
