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

  const file = path.join(root, "characters", "test-char-no-ex.md");
  await writeFile(file, (await readFile(file, "utf8")) + "\n追記キーワード");
  const query = { query: "追記キーワード" };
  assert.match(await call("search_characters", query), /見つかりません/);
  assert.match(await call("search_characters", { ...query, refresh: true }), /test-char-no-ex/);
  assert.match(await call("get_character", { id_or_name: "test-char-no-ex" }), /追記キーワード/);
});
