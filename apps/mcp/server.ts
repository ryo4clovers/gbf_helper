import { loadJobs, loadWeapons } from "@gbf/knowledge/knowledgeStore.js";
import { loadAbilities } from "@gbf/knowledge/abilities.js";
import { registerNamedArticles } from "./tools/articles.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { KNOWLEDGE_BASE_PATH } from "@gbf/knowledge/constants.js";
import { registerCalculatorTools } from "./tools/calculator.js";
import { registerCharacterTools } from "./tools/characters.js";
import { registerMechanicsTools } from "./tools/mechanics.js";
import { registerSummonTools } from "./tools/summons.js";

export function createGbfMcpServer(knowledgeBasePath = KNOWLEDGE_BASE_PATH): McpServer {
  const server = new McpServer({
    name: "gbf-knowledge-mcp-server",
    version: "0.1.0",
  });
  registerCharacterTools(server, knowledgeBasePath);
  registerMechanicsTools(server, knowledgeBasePath);
  registerSummonTools(server, knowledgeBasePath);
  registerNamedArticles(server, "weapon", () => loadWeapons(knowledgeBasePath));
  registerNamedArticles(server, "job", () => loadJobs(knowledgeBasePath));
  registerNamedArticles(server, "ability", () => loadAbilities(knowledgeBasePath));
  registerCalculatorTools(server);
  return server;
}
