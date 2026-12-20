import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { searchDocs } from "@gbf/knowledge/search.js";
import type { MechanicsDoc, NamedArticle } from "@gbf/knowledge/types.js";
import { query, refresh, status, summary } from "./articles.js";
import { READ_ONLY_ANNOTATIONS, textResult } from "./common.js";

const categories = ["characters", "summons", "weapons", "jobs", "abilities", "mechanics"] as const;
type Category = typeof categories[number];
type Reader = (refresh?: boolean) => Promise<(NamedArticle | MechanicsDoc)[]>;

const targets = {
  characters: ["キャラ", "get_character"],
  summons: ["召喚石", "get_summon"],
  weapons: ["武器", "get_weapon"],
  jobs: ["ジョブ", "get_job"],
  abilities: ["アビリティ", "get_ability"],
  mechanics: ["仕様", "get_mechanics_topic"],
} as const;

export function registerKnowledgeSearch(server: McpServer, readers: Record<Category, Reader>): void {
  server.registerTool("search_knowledge", {
    title: "ナレッジ横断検索",
    description: "キャラ・召喚石・武器・ジョブ・アビリティ・ゲーム仕様をまとめてAND検索。カテゴリ別件数、出典、詳細取得先を返す。用語の一致だけでは効果の発動や装備可否は確定できない。",
    inputSchema: {
      query, status, refresh,
      categories: z.array(z.enum(categories)).min(1).optional().describe("省略時は全6カテゴリ。例 [\"weapons\", \"summons\"]"),
      element: z.enum(["火", "水", "土", "風", "光", "闇", "無属性"]).optional().describe("属性を持つキャラ・召喚石・武器だけを検索"),
      rarity: z.enum(["SSR", "SR", "R"]).optional().describe("レアリティを持つキャラ・召喚石・武器だけを検索"),
      limit: z.number().int().min(1).max(50).default(10),
      offset: z.number().int().min(0).default(0),
    },
    annotations: READ_ONLY_ANNOTATIONS,
  }, async ({ query, categories: selected, refresh, limit, offset, ...filters }) => {
    // Fixed category order breaks score ties independently of input and I/O order.
    const requested = categories.filter(key => !selected || selected.includes(key));
    const groups = await Promise.all(requested.map(async key => {
      if ((filters.element || filters.rarity) && !["characters", "summons", "weapons"].includes(key)) {
        return { key, total: 0, results: [] };
      }
      // No result beyond this prefix can make the requested global page.
      const docs = await readers[key](refresh);
      const matches = searchDocs(docs, query, { ...filters, limit: offset + limit, offset: 0 });
      return { key, ...matches };
    }));
    const total = groups.reduce((sum, group) => sum + group.total, 0);
    const counts = groups.map(({ key, total }) => `${targets[key][0]} ${total}件`).join(" / ");
    const header = `「${query}」全${total}件（記事・アビリティ別）\n${counts}`;
    if (!total) return textResult(`${header}\n該当する記事が見つかりませんでした。`);
    if (offset >= total) return textResult(`${header}\noffset が範囲外です。`);

    const page = groups.flatMap(({ key, results }) => results.map(hit => ({ key, hit })))
      .sort((a, b) => b.hit.score - a.hit.score)
      .slice(offset, offset + limit);
    const lines = page.map(({ key, hit }) => {
      const [label, tool] = targets[key];
      const args = key === "mechanics" ? { id: hit.doc.id } : { id_or_name: hit.doc.id };
      return `【${label}】${summary(hit.doc)}\n  ${hit.snippet}\n  詳細: ${tool} ${JSON.stringify(args)}`;
    });
    return textResult(`${header}\n${offset + 1}-${offset + page.length}件を表示\n${lines.join("\n\n")}`);
  });
}
