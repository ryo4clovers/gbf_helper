import { updateScreen } from "../screen";
import { applyCharacterStats } from "../state/equipment.js";
import { buildRequest } from "../state/request.js";
import { render } from "../state/results.js";
import { persistRequest } from "./persistence.js";
import { calculatePredictions } from "./http.js";
import { rememberSuccessfulCalculation } from "./webmcp.js";

let calculationRevision = 0;

export async function calculate() {
  const revision = ++calculationRevision;
  updateScreen({ busy: true });
  try {
    const request = buildRequest();
    persistRequest(request);
    const { response, predictions } = await calculatePredictions(request);
    if (revision !== calculationRevision) return;
    // Ignore stale responses after a newer edit, including edits still waiting for blur.
    if (JSON.stringify(buildRequest()) !== JSON.stringify(request)) return;
    rememberSuccessfulCalculation(request, response, predictions);
    applyCharacterStats(response);
    updateScreen({ calculatedRequest: request });
    render(response, predictions);
  } catch (error) {
    if (revision !== calculationRevision) return;
    updateScreen({ message: error instanceof Error ? error.message : "計算に失敗しました", error: true });
  } finally {
    if (revision === calculationRevision) updateScreen({ busy: false });
  }
}
