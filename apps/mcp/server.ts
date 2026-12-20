import { loadJobs, loadWeapons } from "@gbf/knowledge/knowledgeStore.js";
import { cachedLoader } from "@gbf/knowledge/cache.js";
import { registerKnowledgeSearch } from "./tools/knowledge.js";
import { createAbilityReader } from "@gbf/knowledge/abilities.js";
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
  const characters = registerCharacterTools(server, knowledgeBasePath);
  const mechanics = registerMechanicsTools(server, knowledgeBasePath);
  const summons = registerSummonTools(server, knowledgeBasePath);
  const weapons = cachedLoader(() => loadWeapons(knowledgeBasePath));
  const jobs = cachedLoader(() => loadJobs(knowledgeBasePath));
  const abilities = createAbilityReader(knowledgeBasePath, jobs, characters);
  registerNamedArticles(server, "weapon", weapons);
  registerNamedArticles(server, "job", jobs);
  registerNamedArticles(server, "ability", abilities);
  registerKnowledgeSearch(server, { characters, summons, weapons, jobs, abilities, mechanics });
  registerCalculatorTools(server);
  return server;
}
