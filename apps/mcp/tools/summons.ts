import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadSummons } from "@gbf/knowledge/knowledgeStore.js";
import { registerNamedArticles } from "./articles.js";

export function registerSummonTools(server: McpServer, knowledgeBasePath: string): void {
  registerNamedArticles(server, "summon", () => loadSummons(knowledgeBasePath));
}
