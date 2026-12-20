import { cachedLoader } from "@gbf/knowledge/cache.js";
import { evidence, query, refresh, status } from "./articles.js";
import { READ_ONLY_ANNOTATIONS, textResult } from "./common.js";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadMechanicsTopics } from "@gbf/knowledge/knowledgeStore.js";
import { searchDocs } from "@gbf/knowledge/search.js";

export function registerMechanicsTools(server: McpServer, knowledgeBasePath: string) {
  const read = cachedLoader(() => loadMechanicsTopics(knowledgeBasePath));
  server.registerTool(
    "search_mechanics",
    {
      title: "ゲームシステム用語検索",
      description:
        "ゲームシステム・用語(背水、渾身、上限開放など)をキーワードで検索する。スキル効果の説明を補足する際に使う。",
      inputSchema: {
        query, status, refresh,
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(20).default(5),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ query, limit, offset, status, refresh }) => {
      const topics = await read(refresh);
      const { results, total } = searchDocs(topics, query, { limit, offset, status });
      if (!total) {
        return textResult(`「${query}」に一致するトピックは見つかりませんでした。`);
      }
      if (!results.length) return textResult(`全${total}件。offset が範囲外です。`);
      const lines = results.map((r) => `- ${r.doc.title || r.doc.id} [id: ${r.doc.id}]\n  ${evidence(r.doc)}\n  ${r.snippet}`);
      return textResult(`「${query}」の検索結果 ${total}件中 ${offset + 1}-${offset + results.length}件:\n${lines.join("\n")}`);
    },
  );

  server.registerTool(
    "get_mechanics_topic",
    {
      title: "ゲームシステムトピック取得",
      description: "id(ファイル名)を指定してゲームシステムのトピック全文を取得する。",
      inputSchema: {
        refresh,
        id: z.string().min(1).max(200).describe("トピックのファイル名(拡張子なし、例: buffs-debuffs)"),
      },
      annotations: READ_ONLY_ANNOTATIONS,
    },
    async ({ id, refresh }) => {
      const topics = await read(refresh);
      const topic = topics.find((t) => t.id === id);
      if (!topic) {
        return textResult(`id「${id}」に一致するトピックが見つかりませんでした。`);
      }
      return textResult(`[id: ${topic.id}] ${evidence(topic)}\n\n${topic.body.trim()}`);
    },
  );
  return read;
}
