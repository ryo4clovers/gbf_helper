import type { IncomingMessage, ServerResponse } from "node:http";
import { isJsonPost, isLocalRequest, json, readJsonBody } from "../http.js";

const actions = new Map([
  ["/api/af/list", "search"],
  ["/api/af/get", "get"],
  ["/api/af/update", "updateReview"],
  ["/api/af/settings", "scoreSettings"],
  ["/api/af/preview", "previewScores"],
  ["/api/af/save-settings", "updateScoreSettings"],
]);

export async function handleArtifacts(request: IncomingMessage, response: ServerResponse, authority: string, pathname: string) {
  if (!isLocalRequest(request, authority)) {
    json(response, 403, { error: "ローカルのAF管理画面から操作してください。" });
    return;
  }
  if (!isJsonPost(request)) {
    json(response, 400, { error: "JSONのPOSTが必要です。" });
    return;
  }
  const action = actions.get(pathname);
  if (!action) { json(response, 404, { error: "未対応のAF操作です。" }); return; }
  const input = await readJsonBody(request);
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("入力形式が不正です。");
  const { runInventory } = await import("@gbf/artifacts/af-inventory.mjs");
  json(response, 200, runInventory({ ...input, action }));
}
