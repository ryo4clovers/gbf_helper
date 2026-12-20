import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { loadCharacters } from "@gbf/knowledge/knowledgeStore.js";
import { registerNamedArticles } from "./articles.js";

export function registerCharacterTools(server: McpServer, knowledgeBasePath: string): void {
  registerNamedArticles(server, "character", () => loadCharacters(knowledgeBasePath));
}
