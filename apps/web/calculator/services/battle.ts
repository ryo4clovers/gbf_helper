import type { Payload } from "@gbf/ui/payload";
import { updateScreen } from "../screen";
import { currentTargetRequest } from "../damageView.js";
import { BATTLE_SETUP_STORAGE_KEY, battleSetupStatIssues } from "@gbf/battle/battleState.js";
import { applyCharacterStats } from "../state/equipment.js";
import { buildRequest } from "../state/request.js";
import { persistRequest } from "./persistence.js";
import { postJson } from "./http.js";

export async function openBattle() {
  updateScreen({ openingBattle: true });
  try {
    let configuredRequest = buildRequest();
    const response = await postJson("/api/calculate", currentTargetRequest(configuredRequest));
    if (JSON.stringify(buildRequest()) !== JSON.stringify(configuredRequest))
      throw new Error("計算中に編成が変更されました。もう一度戦闘シミュレートを押してください");
    applyCharacterStats(response);
    configuredRequest = buildRequest();
    const statIssues = battleSetupStatIssues(configuredRequest.deckConfig);
    if (statIssues.length) {
      updateScreen({ message: statIssues.join("\n"), error: true });
      document.getElementById("deck-state")?.scrollIntoView({ block: "center" });
      return;
    }
    const request = currentTargetRequest(configuredRequest);
    persistRequest(configuredRequest);
    sessionStorage.setItem(
      BATTLE_SETUP_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        request: { ...request, attacker: undefined },
        protagonistMaxHp: response.battleHp.protagonist?.hp,
        initialHpResolved: true,
        initialShields: Object.fromEntries([
          [0, response.battleHp.protagonistStart?.shield],
          ...response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.start?.shield]),
        ]),
        protagonistInitialHp: response.battleHp.protagonistStart?.hp,
        characterInitialHp: Object.fromEntries(
          response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.start?.hp]),
        ),
        characterMaxHp: Object.fromEntries(
          response.battleHp.characters.map((entry: Payload) => [entry.slot, entry.result?.hp]),
        ),
        enemyMaxHp: "maxHp" in request.enemy ? (request.enemy.maxHp ?? 1_000_000) : 1_000_000,
      }),
    );
    window.location.href = "/battle.html";
  } catch (error) {
    updateScreen({
      message: error instanceof Error ? error.message : "編成を計算できませんでした",
      error: true,
    });
  } finally {
    updateScreen({ openingBattle: false });
  }
}
