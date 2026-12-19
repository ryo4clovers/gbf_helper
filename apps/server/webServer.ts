import { createLocalImageStore } from "../../packages/storage/localImageStore.js";
import { calculatorProfiles } from "../../packages/storage/calculatorProfiles.js";
import { homedir } from "node:os";
import { imageDirectory } from "../../packages/storage/image-directory.mjs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { projectRoot } from "../../packages/shared/paths.mjs";
import { ZodError } from "zod";
import { generateBattleActions } from "../../packages/battle/battleActionGenerator.js";
import { calculateBattleTurn } from "../../packages/battle/battleTurn.js";
import { calculateAutomaticAbilityDamage } from "../../packages/calculator/damage/ability/automaticAbilityDamage.js";
import { convertDeckResponseToCalculatorDeckConfig } from "../../packages/calculator/deck/calculatorDeckConfig.js";
import { calculateNormalAttackFromRequest } from "../../packages/calculator/damage/normal/normalAttackCalculationRequest.js";
import { createSelectableCharacterCatalog } from "../../packages/calculator/character/characterCatalogView.js";
import { createSelectableJobCatalog } from "../../packages/calculator/catalog/jobCatalogView.js";
import { createJobFallbackWeaponCatalogView } from "../../packages/calculator/catalog/jobFallbackWeaponCatalog.js";
import { createSelectableWeaponCatalog } from "../../packages/calculator/weapon/weaponCatalogView.js";
import { createSelectableSummonCatalog } from "../../packages/calculator/summon/summonCatalogView.js";
import { createCalculatorCatalogProgressView } from "../../packages/calculator/catalog/calculatorCatalogProgress.js";

const HOST = "127.0.0.1";
const requestedPort = Number.parseInt(process.env.GBF_CALCULATOR_PORT ?? "4173", 10);
const PORT = Number.isInteger(requestedPort) && requestedPort > 0 && requestedPort <= 65535 ? requestedPort : 4173;
const WEB_ROOT = path.join(projectRoot, "apps/web");
const MAX_BODY_BYTES = 1_048_576;

const staticFiles: Record<string, { file: string; contentType: string }> = {
  "/artifacts.html": { file: "artifacts/index.html", contentType: "text/html; charset=utf-8" },
  "/artifacts.js": { file: "../../dist/calculator-ui/artifacts.js", contentType: "text/javascript; charset=utf-8" },
  "/artifacts.css": { file: "artifacts/styles.css", contentType: "text/css; charset=utf-8" },
  "/ring-of-death.js": { file: "../../dist/packages/calculator/environment/ring-of-death.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-abilities.js": { file: "../../dist/packages/calculator/protagonist/protagonist-abilities.js", contentType: "text/javascript; charset=utf-8" },
  "/fighter-origin-reactions.js": { file: "../../dist/packages/calculator/protagonist/fighter-origin-reactions.js", contentType: "text/javascript; charset=utf-8" },
  "/weapon-awakening-stats.js": { file: "../../dist/packages/calculator/weapon/weapon-awakening-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.html": { file: "actions/index.html", contentType: "text/html; charset=utf-8" },
  "/actions.js": { file: "../../dist/calculator-ui/actions.js", contentType: "text/javascript; charset=utf-8" },
  "/actions.css": { file: "actions/styles.css", contentType: "text/css; charset=utf-8" },
  "/": { file: "calculator/index.html", contentType: "text/html; charset=utf-8" },
  "/index.html": { file: "calculator/index.html", contentType: "text/html; charset=utf-8" },
  "/calculator.css": { file: "../../dist/calculator-ui/calculator.css", contentType: "text/css; charset=utf-8" },
  "/app.js": { file: "../../dist/calculator-ui/app.js", contentType: "text/javascript; charset=utf-8" },
  "/named-profiles.js": { file: "calculator/named-profiles.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-webmcp.js": { file: "shared/calculator-webmcp.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-default-deck.js": { file: "calculator/calculator-default-deck.js", contentType: "text/javascript; charset=utf-8" },
  "/calculator-state-storage.js": { file: "../../dist/packages/storage/calculator-state-storage.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-stats.js": { file: "../../dist/packages/calculator/deck/equipment-level-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-level-options.js": { file: "../../dist/packages/calculator/deck/equipment-level-options.js", contentType: "text/javascript; charset=utf-8" },
  "/equipment-uncap.js": { file: "../../dist/packages/calculator/deck/equipment-uncap.js", contentType: "text/javascript; charset=utf-8" },
  "/summon-stat-contribution.js": { file: "../../dist/packages/calculator/protagonist/summon-stat-contribution.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-displayed-stats.js": { file: "../../dist/packages/calculator/protagonist/protagonist-displayed-stats.js", contentType: "text/javascript; charset=utf-8" },
  "/protagonist-limit-bonus-catalog.js": { file: "../../dist/packages/calculator/protagonist/protagonist-limit-bonus-catalog.js", contentType: "text/javascript; charset=utf-8" },
  "/memorial-item-config.js": { file: "../../dist/packages/calculator/environment/memorial-item-config.js", contentType: "text/javascript; charset=utf-8" },
  "/crew-support-config.js": { file: "../../dist/packages/calculator/environment/crew-support-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-completion-bonus-config.js": { file: "../../dist/packages/calculator/protagonist/job-completion-bonus-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-growth-config.js": { file: "../../dist/packages/calculator/protagonist/job-growth-config.js", contentType: "text/javascript; charset=utf-8" },
  "/job-picker-filter.js": { file: "calculator/job-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/catalog-picker-filter.js": { file: "calculator/catalog-picker-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/styles.css": { file: "calculator/styles.css", contentType: "text/css; charset=utf-8" },
  "/helper-theme.css": { file: "../connector/helper-theme.css", contentType: "text/css; charset=utf-8" },
  "/clover-A-refined.svg": { file: "../../assets/brand/clover-A-refined.svg", contentType: "image/svg+xml" },
  "/favicon16.png": { file: "../../assets/brand/favicon16.png", contentType: "image/png" },
  "/favicon32.png": { file: "../../assets/brand/favicon32.png", contentType: "image/png" },
  "/helper-theme.js": { file: "../connector/helper-theme.js", contentType: "text/javascript; charset=utf-8" },
  "/af-thumbnail.js": { file: "../connector/af-thumbnail.js", contentType: "text/javascript; charset=utf-8" },
  "/battle.html": { file: "battle/index.html", contentType: "text/html; charset=utf-8" },
  "/battle.js": { file: "../../dist/calculator-ui/battle.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-state.js": { file: "../../packages/battle/battle-state.js", contentType: "text/javascript; charset=utf-8" },
  "/battle-turn-client.js": { file: "battle/battle-turn-client.js", contentType: "text/javascript; charset=utf-8" },
  "/normal-attack-rounding.js": { file: "../../dist/packages/calculator/damage/normal/normal-attack-rounding.js", contentType: "text/javascript; charset=utf-8" },
  "/battle.css": { file: "battle/styles.css", contentType: "text/css; charset=utf-8" },
  "/progress.html": { file: "progress/index.html", contentType: "text/html; charset=utf-8" },
  "/catalog-progress-filter.js": { file: "progress/catalog-progress-filter.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.js": { file: "../../dist/calculator-ui/progress.js", contentType: "text/javascript; charset=utf-8" },
  "/progress.css": { file: "progress/styles.css", contentType: "text/css; charset=utf-8" },
};

// SHA-256 of the Codex in-app browser's annotation shadow DOM stylesheet (2026-12-15).
// Review the stylesheet again if Codex changes it. Keep other inline styles blocked.
const codexAnnotationStyle = "'sha256-ZzewhgBFITQeUHvM5w6+OEK1cxiNvPd1ERZK8Kga1C8='";

function securityHeaders(response: ServerResponse, contentType = ""): void {
  const styleElements = contentType.startsWith("text/html") ? `; style-src-elem 'self' ${codexAnnotationStyle}` : "";
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'" + styleElements,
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
const afAssets = "../../apps/connector/af-assets/";
let approvedAfImages: Set<string> | undefined;

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? "/", `http://${HOST}:${PORT}`);
    if (url.pathname === "/api/calculator-profiles") {
      if (request.headers.host !== `${HOST}:${PORT}` || request.headers.origin !== `http://${HOST}:${PORT}` ||
          request.method !== "POST" || request.headers["content-type"]?.split(";")[0] !== "application/json") {
        json(response, 403, { error: "ローカル計算機から操作してください" });
        return;
      }
      const root = path.join(process.env.LOCALAPPDATA || path.join(homedir(), ".local", "share"), "GBFHelper", "user");
      try {
        json(response, 200, calculatorProfiles(root, await readJsonBody(request)));
      } catch (error) {
        json(response, 400, { error: error instanceof Error && "syscall" in error ? "保存先の読み書きに失敗しました" : errorMessage(error) });
      }
      return;
    }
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
      const { runInventory } = await import("../../packages/artifacts/af-inventory.mjs");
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
    if (url.pathname.startsWith("/af-assets/")) {
      const file = url.pathname.slice("/af-assets/".length);
      if (!approvedAfImages) {
        const manifest = await readFile(path.resolve(WEB_ROOT, afAssets, "../af-images.json"), "utf8");
        approvedAfImages = new Set(Object.keys(JSON.parse(manifest).files));
      }
      if (!approvedAfImages.has(file)) { json(response, 404, { error: "未登録のAF画像です。" }); return; }
      const image = await readFile(path.join(WEB_ROOT, afAssets, file));
      securityHeaders(response);
      response.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "private, max-age=86400" });
      response.end(image);
      return;
    }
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
  } catch (error) {
    json(response, error instanceof Error && error.name === "AfReviewConflict" ? 409 : 400, { error: errorMessage(error) });
  }
});

server.listen(PORT, HOST, () => {
  console.error(`GBF Calculator: http://${HOST}:${PORT}`);
});
