import { cachedLoader } from "@gbf/knowledge/cache.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadCharacters } from "@gbf/knowledge/knowledgeStore.js";
import { registerNamedArticles } from "./articles.js";

export function registerCharacterTools(server: McpServer, knowledgeBasePath: string) {
  const read = cachedLoader(() => loadCharacters(knowledgeBasePath));
  registerNamedArticles(server, "character", read);
  return read;
}
