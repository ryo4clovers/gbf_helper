import { createLocalImageStore } from "./services/localImageStore.js";
import { imageDirectory } from "../../tools/image-directory.mjs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ZodError } from "zod";
import { generateBattleActions } from "./calculator/battleActionGenerator.js";
import { calculateBattleTurn } from "./calculator/battleTurn.js";
import { calculateAutomaticAbilityDamage } from "./calculator/automaticAbilityDamage.js";
import { convertDeckResponseToCalculatorDeckConfig } from "./calculator/calculatorDeckConfig.js";
import { calculateNormalAttackFromRequest } from "./calculator/normalAttackCalculationRequest.js";
import { createSelectableCharacterCatalog } from "./calculator/characterCatalogView.js";
import { createSelectableJobCatalog } from "./calculator/jobCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "./calculator/jobFallbackWeaponCatalog.js";
import { createSelectableWeaponCatalog } from "./calculator/weaponCatalogView.js";
import { createSelectableSummonCatalog } from "./calculator/summonCatalogView.js";
import { createCalculatorCatalogProgressView } from "./services/calculatorCatalogProgress.js";

const HOST = "127.0.0.1";
const requestedPort = Number.parseInt(process.env.GBF_CALCULATOR_PORT ?? "4173", 10);
const PORT = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535 ? requestedPort : 4173;
const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const MAX_BODY_BYTES = 1_048_576;

const staticFiles: Record<string, { file: string; contentType: string }> = {
  "/artifacts.html": { file: "artifacts.html", contentType: "text/html; charset=utf-8" },
  "/artifacts.js": { file: "artifacts.js", contentType: "text/javascript; charset=utf-8" },
  "/artifact-weights.js": { file: "artifact-weights.js", contentType: "text/javascript; charset=utf-8" },
  "/artifacts.css": { file: "artifacts.css", contentType: "text/css; charset=utf-8" },
  "/ring-of-death.js": { file: "ring-of-death.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-abilities.js": { file: "protagonist-abilities.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-ability-editor.js": { file: "protagonist-ability-editor.js", contentType: "text/javascript; charset=utf-8" },
  "/fighter-origin-reactions.js": { file: "fighter-origin-reactions.js", contentType: "text/javascript; charset=utf-8" },
  "/weapon-awakening-stats.js": { file: "weapon-awakening-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.html": { file: "actions.html", contentType: "text/html; charset=utf-8" },
  "/actions.js": { file: "actions.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.css": { file: "actions.css", contentType: "text/css; charset=utf-8" },
  "/": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", contentType: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-webmcp.js": { file: "calculator-webmcp.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-default-deck.js": { file: "calculator-default-deck.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-state-storage.js": { file: "calculator-state-storage.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-stats.js": { file: "equipment-level-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-options.js": { file: "equipment-level-options.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-uncap.js": { file: "equipment-uncap.js", contentType: "text/javascript; charset=utf-8" },
  "/weapon-awakening-controls.js": { file: "weapon-awakening-controls.js", contentType: "text/javascript; charset=utf-8" },
  "/summon-stat-contribution.js": { file: "summon-stat-contribution.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-displayed-stats.js": { file: "protagonist-displayed-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-limit-bonus-catalog.js": { file: "protagonist-limit-bonus-catalog.js", contentType: "text/javascript; charset=utf-8" },
  "/memorial-item-config.js": { file: "memorial-item-config.js", contentType: "text/javascript; charset=utf-8" },
  "/crew-support-config.js": { file: "crew-support-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-completion-bonus-config.js": { file: "job-completion-bonus-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-growth-config.js": { file: "job-growth-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-picker-filter.js": { file: "job-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/catalog-picker-filter.js": { file: "catalog-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { file: "styles.css", contentType: "text/css; charset=utf-8" },
  "/battle.html": { file: "battle.html", contentType: "text/html; charset=utf-8" },
  "/battle.js": { file: "battle.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-state.js": { file: "battle-state.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-turn-client.js": { file: "battle-turn-client.js", contentType: "text/javascript; charset=utf-8" },
  "/normal-attack-rounding.js": { file: "normal-attack-rounding.js", contentType: "text/javascript; charset=utf-8" },
  "/battle.css": { file: "battle.css", contentType: "text/css; charset=utf-8" },
  "/progress.html": { file: "progress.html", contentType: "text/html; charset=utf-8" },
  "/catalog-progress-filter.js": { file: "catalog-progress-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.js": { file: "progress.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.css": { file: "progress.css", contentType: "text/css; charset=utf-8" },
};

function securityHeaders(response: ServerResponse): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'",
  );
}

function json(response: ServerResponse, status: number, body: unknown): void {
  securityHeaders(response);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) throw new Error("リクエストが1 MiBを超えています");
    chunks.push(buffer);
  }
  if (chunks.length === 0) throw new Error("JSONが空です");
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function errorMessage(error: unknown): string {
  if (error instanceof ZodError) {
    return error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).join(" / ");
  }
  return error instanceof Error ? error.message : "計算中に不明なエラーが発生しました";
}

const localImages = createLocalImageStore(imageDirectory(path.resolve(WEB_ROOT, "..", "..")));

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${HOST}:${PORT}`);
    if (url.pathname.startsWith("/api/af/")) {
      const origin = `http://${HOST}:${PORT}`;
      if (request.headers.host !== `${HOST}:${PORT}` || request.headers.origin !== origin) {
        json(response, 403, { error: "ローカルのAF管理画面から操作してください。" });
        return;
      }
      if (request.method !== "POST" || request.headers["content-type"]?.split(";")[0] !== "application/json") {
        json(response, 400, { error: "JSONのPOSTが必要です。" });
        return;
      }
      const actions = new Map([["/api/af/list", "search"], ["/api/af/get", "get"], ["/api/af/update", "updateReview"],
        ["/api/af/settings", "scoreSettings"], ["/api/af/preview", "previewScores"], ["/api/af/save-settings", "updateScoreSettings"]]);
      const action = actions.get(url.pathname);
      if (!action) { json(response, 404, { error: "未対応のAF操作です。" }); return; }
      const input = await readJsonBody(request);
      if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("入力形式が不正です。");
      const { runInventory } = await import("../../tools/af-inventory.mjs");
      json(response, 200, runInventory({ ...input, action }));
      return;
    }
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/images/")) {
      securityHeaders(response);
      try {
        const image = await localImages.get(url.pathname.slice("/images/".length));
        if (!image) { json(response, 404, { error: "ローカル画像が未保存か、形式が不正です" }); return; }
        response.writeHead(200, { "Content-Type": image.contentType, "Content-Length": image.bytes.length,
          "Cache-Control": "private, max-age=3600" });
        response.end(request.method === "HEAD" ? undefined : image.bytes);
      } catch (error) {
        console.error("Local images:", errorMessage(error));
        json(response, 503, { error: "ローカル画像を読み取れませんでした" });
      }
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog/weapons") {
      json(response, 200, createSelectableWeaponCatalog());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog/characters") {
      json(response, 200, createSelectableCharacterCatalog());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog/jobs") {
      json(response, 200, createSelectableJobCatalog());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog/job-fallback-weapons") {
      json(response, 200, createJobFallbackWeaponCatalogView());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog/summons") {
      json(response, 200, createSelectableSummonCatalog());
      return;
    }
    if (request.method === "GET" && url.pathname === "/api/catalog-progress") {
      json(response, 200, createCalculatorCatalogProgressView());
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/calculate") {
      json(response, 200, calculateNormalAttackFromRequest(await readJsonBody(request)));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/simulate-turn") {
      json(response, 200, calculateBattleTurn(await readJsonBody(request)));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/generate-actions") {
      json(response, 200, generateBattleActions(await readJsonBody(request)));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/calculate-automatic-ability") {
      json(response, 200, calculateAutomaticAbilityDamage(await readJsonBody(request)));
      return;
    }
    if (request.method === "POST" && url.pathname === "/api/convert-deck") {
      json(response, 200, convertDeckResponseToCalculatorDeckConfig(await readJsonBody(request)));
      return;
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      json(response, 405, { error: "許可されていないメソッドです" });
      return;
    }
    const target = staticFiles[url.pathname];
    if (target === undefined) {
      json(response, 404, { error: "ページが見つかりません" });
      return;
    }
    const content = await readFile(path.join(WEB_ROOT, target.file));
    if (url.pathname === "/artifacts.html") response.setHeader("X-Frame-Options", "DENY");
    securityHeaders(response);
    response.writeHead(200, {
      "Content-Type": target.contentType,
      "Cache-Control": "no-cache",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch (error) {
    json(response, error instanceof Error && error.name === "AfReviewConflict" ? 409 : 400, { error: errorMessage(error) });
  }
});

server.listen(PORT, HOST, () => {
  console.error(`GBF Calculator: http://${HOST}:${PORT}`);
});
