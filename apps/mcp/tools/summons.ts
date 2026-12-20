import { cachedLoader } from "@gbf/knowledge/cache.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadSummons } from "@gbf/knowledge/knowledgeStore.js";
import { registerNamedArticles } from "./articles.js";

export function registerSummonTools(server: McpServer, knowledgeBasePath: string) {
  const read = cachedLoader(() => loadSummons(knowledgeBasePath));
  registerNamedArticles(server, "summon", read);
  return read;
}
