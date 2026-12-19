import type { Payload } from "@gbf/ui/payload";
import { currentTargetRequest } from "../damage-view.js";
import { profileTools, registerCalculatorWebMcpTools, registerPageTools } from "../../shared/calculator-webmcp.js";
import { postJson, calculatePredictions } from "./http.js";

let latestCalculatorRequest: Payload | null = null;

let latestCalculationResponse: Payload | null = null;

let latestPredictionResponses: Payload | null = null;

let latestCalculatedAt: string | null = null;

function conciseResult(response: Payload) {
  const result = response.result;
  return {
    status: result.status,
    body: result.bodyDamageDistribution,
    critical: result.criticalBodyDamage,
    pursuit: result.pursuitDamage?.damageDistribution,
    total: result.totalDamageDistribution,
    issues: result.issues,
    deckResolutionIssues: response.deckResolutionIssues,
  };
}

export function rememberSuccessfulCalculation(request: Payload, response: Payload, predictions: Payload) {
  latestCalculatorRequest = structuredClone(request);
  latestCalculationResponse = structuredClone(response);
  latestPredictionResponses = structuredClone(predictions);
  latestCalculatedAt = new Date().toISOString();
}

function getCalculatorStateForWebMcp() {
  if (
    latestCalculatorRequest === null ||
    latestCalculationResponse === null ||
    latestPredictionResponses === null
  ) {
    return { status: "not-ready", message: "計算機の初期計算がまだ完了していません" };
  }
  return {
    status: "ready",
    calculatedAt: latestCalculatedAt,
    request: structuredClone(latestCalculatorRequest),
    calculation: conciseResult(latestCalculationResponse),
    predictions: {
      normal: conciseResult(latestPredictionResponses.normal),
      advantage: conciseResult(latestPredictionResponses.advantage),
    },
  };
}

async function calculateCurrentSetupForWebMcp() {
  if (latestCalculatorRequest === null) {
    return { status: "not-ready", message: "計算機の初期計算がまだ完了していません" };
  }
  const request = structuredClone(latestCalculatorRequest);
  const { response, predictions } = await calculatePredictions(request);
  return {
    status: "calculated",
    calculatedAt: new Date().toISOString(),
    request,
    calculation: conciseResult(response),
    predictions: {
      normal: conciseResult(predictions.normal),
      advantage: conciseResult(predictions.advantage),
    },
  };
}

export function registerWebMcpTools(reportUnexpectedUiError: (error: unknown) => void) {
  registerCalculatorWebMcpTools({
    modelContext: document.modelContext ?? navigator.modelContext,
    getCalculatorState: getCalculatorStateForWebMcp,
    calculateCurrentSetup: calculateCurrentSetupForWebMcp,
    onRegistrationError: reportUnexpectedUiError,
  });
  registerPageTools(
    profileTools(postJson, async (defense: number) => {
      if (!latestCalculatorRequest || !latestCalculationResponse) return { status: "not-ready" };
      const request = structuredClone(latestCalculatorRequest);
      const original = {
        defense: request.enemy.defense,
        calculation: conciseResult(latestCalculationResponse),
      };
      request.enemy.defense = defense;
      const response = await postJson("/api/calculate", currentTargetRequest(request));
      return { status: "preview", original, defense, calculation: conciseResult(response) };
    }),
  );
}
