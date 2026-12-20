import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { projectRoot } from "@gbf/shared/paths.mjs";
import { json, securityHeaders } from "./http.js";

const WEB_ROOT = path.join(projectRoot, "apps/web");

const staticFiles: Record<string, { file: string; contentType: string }> = {
  "/artifacts.html": { file: "artifacts/index.html", contentType: "text/html; charset=utf-8" },
  "/artifacts.js": { file: "../../dist/calculator-ui/artifacts.js", contentType: "text/javascript; charset=utf-8" },
  "/artifacts.css": { file: "artifacts/styles.css", contentType: "text/css; charset=utf-8" },
  "/ring-of-death.js": { file: "../../dist/packages/calculator/environment/ringOfDeath.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-abilities.js": { file: "../../dist/packages/calculator/protagonist/protagonistAbilities.js", contentType: "text/javascript; charset=utf-8" },
  "/fighter-origin-reactions.js": { file: "../../dist/packages/calculator/protagonist/fighterOriginReactions.js", contentType: "text/javascript; charset=utf-8" },
  "/weapon-awakening-stats.js": { file: "../../dist/packages/calculator/weapon/weaponAwakeningStats.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.html": { file: "actions/index.html", contentType: "text/html; charset=utf-8" },
  "/actions.js": { file: "../../dist/calculator-ui/actions.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.css": { file: "actions/styles.css", contentType: "text/css; charset=utf-8" },
  "/": { file: "calculator/index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "calculator/index.html", contentType: "text/html; charset=utf-8" },
  "/calculator.css": { file: "../../dist/calculator-ui/calculator.css", contentType: "text/css; charset=utf-8" },
  "/app.js": { file: "../../dist/calculator-ui/app.js", contentType: "text/javascript; charset=utf-8" },
  "/named-profiles.js": { file: "../../dist/calculator-ui/named-profiles.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-webmcp.js": { file: "../../dist/calculator-ui/calculator-webmcp.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-default-deck.js": { file: "../../dist/calculator-ui/calculator-default-deck.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-state-storage.js": { file: "../../dist/packages/storage/calculatorStateStorage.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-stats.js": { file: "../../dist/packages/calculator/deck/equipmentLevelStats.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-options.js": { file: "../../dist/packages/calculator/deck/equipmentLevelOptions.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-uncap.js": { file: "../../dist/packages/calculator/deck/equipmentUncap.js", contentType: "text/javascript; charset=utf-8" },
  "/summon-stat-contribution.js": { file: "../../dist/packages/calculator/protagonist/summonStatContribution.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-displayed-stats.js": { file: "../../dist/packages/calculator/protagonist/protagonistDisplayedStats.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-limit-bonus-catalog.js": { file: "../../dist/packages/calculator/protagonist/protagonistLimitBonusCatalog.js", contentType: "text/javascript; charset=utf-8" },
  "/memorial-item-config.js": { file: "../../dist/packages/calculator/environment/memorialItemConfig.js", contentType: "text/javascript; charset=utf-8" },
  "/crew-support-config.js": { file: "../../dist/packages/calculator/environment/crewSupportConfig.js", contentType: "text/javascript; charset=utf-8" },
  "/job-completion-bonus-config.js": { file: "../../dist/packages/calculator/protagonist/jobCompletionBonusConfig.js", contentType: "text/javascript; charset=utf-8" },
  "/job-growth-config.js": { file: "../../dist/packages/calculator/protagonist/jobGrowthConfig.js", contentType: "text/javascript; charset=utf-8" },
  "/job-picker-filter.js": { file: "../../dist/calculator-ui/job-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/catalog-picker-filter.js": { file: "../../dist/calculator-ui/catalog-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { file: "calculator/styles.css", contentType: "text/css; charset=utf-8" },
  "/helper-theme.css": { file: "../../packages/ui/helper-theme.css", contentType: "text/css; charset=utf-8" },
  "/raziel-book.svg": { file: "../../assets/brand/raziel-book.svg", contentType: "image/svg+xml" },
  "/favicon.ico": { file: "../../assets/brand/favicon.ico", contentType: "image/x-icon" },
  "/favicon16.png": { file: "../../assets/brand/favicon16.png", contentType: "image/png" },
  "/favicon32.png": { file: "../../assets/brand/favicon32.png", contentType: "image/png" },
  "/helper-theme.js": { file: "../../packages/ui/helper-theme.js", contentType: "text/javascript; charset=utf-8" },
  "/af-thumbnail.js": { file: "../connector/af-thumbnail.js", contentType: "text/javascript; charset=utf-8" },
  "/battle.html": { file: "battle/index.html", contentType: "text/html; charset=utf-8" },
  "/battle.js": { file: "../../dist/calculator-ui/battle.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-state.js": { file: "../../dist/packages/battle/battleState.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-turn-client.js": { file: "../../dist/calculator-ui/battle-turn-client.js", contentType: "text/javascript; charset=utf-8" },
  "/normal-attack-rounding.js": { file: "../../dist/packages/calculator/damage/normal/normalAttackRounding.js", contentType: "text/javascript; charset=utf-8" },
  "/battle.css": { file: "battle/styles.css", contentType: "text/css; charset=utf-8" },
  "/progress.html": { file: "progress/index.html", contentType: "text/html; charset=utf-8" },
  "/catalog-progress-filter.js": { file: "../../dist/calculator-ui/catalog-progress-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.js": { file: "../../dist/calculator-ui/progress.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.css": { file: "progress/styles.css", contentType: "text/css; charset=utf-8" },
};

export async function serveStatic(request: IncomingMessage, response: ServerResponse, url: URL) {
  const target = /^\/ui\/[\w-]+\.js$/.test(url.pathname)
    ? { file: "../../dist/calculator-ui" + url.pathname, contentType: "text/javascript; charset=utf-8" }
    : staticFiles[url.pathname];
  if (target === undefined) {
    json(response, 404, { error: "ページが見つかりません" });
    return;
  }
  const content = await readFile(path.join(WEB_ROOT, target.file));
  if (url.pathname === "/artifacts.html") response.setHeader("X-Frame-Options", "DENY");
  securityHeaders(response, target.contentType);
  response.writeHead(200, {
    "Content-Type": target.contentType,
    "Cache-Control": "no-cache",
  });
  response.end(request.method === "HEAD" ? undefined : content);
}
