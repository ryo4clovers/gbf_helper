import type { Payload } from "@gbf/ui/payload";
import { predictionRequests, currentTargetRequest } from "../damage-view.js";

export async function postJson(url: string, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "処理に失敗しました");
  return payload;
}

export async function calculatePredictions(request: Payload) {
  const comparisonRequests = predictionRequests(request);
  const [response, normalPrediction, advantagePrediction] = await Promise.all([
    postJson("/api/calculate", currentTargetRequest(request)),
    postJson("/api/calculate", comparisonRequests.normal),
    postJson("/api/calculate", comparisonRequests.advantage),
  ]);
  return { response, predictions: { normal: normalPrediction, advantage: advantagePrediction } };
}
