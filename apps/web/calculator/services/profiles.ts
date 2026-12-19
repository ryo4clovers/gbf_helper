import type { Payload } from "@gbf/ui/payload";
import { confirmFormationAction } from "../Profiles";
import { bindProfiles } from "../named-profiles.js";
import {
  createCalculatorEnvironment,
  createCalculatorFormation,
  parseCalculatorEnvironment,
  parseCalculatorFormation,
  serializeCalculatorEnvironment,
  serializeCalculatorFormation,
} from "@gbf/storage/calculator-state-storage.js";
import { DEFAULT_CALCULATOR_DECK } from "../calculator-default-deck.js";
import { renderEnvironment, buildRequest } from "../state/request.js";
import { setPersistenceStatus, persistCurrentState, applyFormationToForm } from "./persistence.js";
import { postJson } from "./http.js";

export function initializeProfiles(calculate: () => void) {
  let resetProfileName: () => void;

  function resetFormation() {
    confirmFormationAction(
      "編成の新規作成",
      "現在の編成をデフォルトに戻しますか？\n個別環境・保存済みの編成・戦闘条件は保持されます。",
      "新規作成",
      applyDefaultFormation,
    );
  }

  function applyDefaultFormation() {
    try {
      const currentRequest = buildRequest();
      applyFormationToForm(
        createCalculatorFormation({
          ...currentRequest,
          deckConfig: structuredClone(DEFAULT_CALCULATOR_DECK),
          supportSummon: undefined,
        }),
      );
      resetProfileName();
      persistCurrentState("デフォルト編成にリセットしました");
      void calculate();
    } catch (error) {
      setPersistenceStatus(error instanceof Error ? error.message : "編成をリセットできませんでした", true);
    }
  }

  function applyEnvironment(environment: Payload) {
    renderEnvironment(environment);
    void calculate();
  }

  const common = { postJson, confirmAction: confirmFormationAction };
  resetProfileName = bindProfiles({
    ...common,
    kind: "formations",
    reset: resetFormation,
    serialize: () => serializeCalculatorFormation(createCalculatorFormation(buildRequest())),
    parse: parseCalculatorFormation,
    apply(formation: Payload) {
      applyFormationToForm(formation);
      void calculate();
    },
  });
  const resetSettingName = bindProfiles({
    ...common,
    kind: "settings",
    reset: resetSetting,
    serialize: () => serializeCalculatorEnvironment(createCalculatorEnvironment(buildRequest())),
    parse: parseCalculatorEnvironment,
    apply: applyEnvironment,
  });
  function resetSetting() {
    confirmFormationAction(
      "環境設定の新規作成",
      "環境設定を初期値に戻しますか？\n編成・保存済みの環境設定・戦闘条件は保持されます。",
      "新規作成",
      () => {
        applyEnvironment({});
        resetSettingName();
      },
    );
  }
}
