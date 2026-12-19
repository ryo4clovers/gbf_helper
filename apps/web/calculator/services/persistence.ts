import type { Payload } from "@gbf/ui/payload";
import { updateScreen } from "../screen";
import { applyCatalogSummonLevelStats } from "../formation";
import {
  CALCULATOR_ENVIRONMENT_STORAGE_KEY,
  CALCULATOR_FORMATION_STORAGE_KEY,
  createCalculatorEnvironment,
  createCalculatorFormation,
  mergeCalculatorEnvironment,
  mergeCalculatorFormation,
  parseCalculatorEnvironment,
  parseCalculatorFormation,
  serializeCalculatorEnvironment,
  serializeCalculatorFormation,
} from "@gbf/storage/calculator-state-storage.js";
import { catalogSummon } from "../state/catalogs.js";
import { applyCatalogWeaponLevelStatsToConfig } from "../state/equipment.js";
import { buildRequest, applyRequestToForm } from "../state/request.js";

let persistenceReady = false;

let persistenceTimer: number | null = null;

export function setPersistenceStatus(message: string, isError = false) {
  updateScreen({ persistence: message, persistenceError: isError });
}

export function persistRequest(
  request: ReturnType<typeof buildRequest>,
  message = "編成・個別環境をこの端末に自動保存済み",
) {
  if (!persistenceReady) return;
  const errors = [];
  try {
    localStorage.setItem(
      CALCULATOR_FORMATION_STORAGE_KEY,
      serializeCalculatorFormation(createCalculatorFormation(request)),
    );
  } catch (error) {
    errors.push(error);
  }
  try {
    localStorage.setItem(
      CALCULATOR_ENVIRONMENT_STORAGE_KEY,
      serializeCalculatorEnvironment(createCalculatorEnvironment(request)),
    );
  } catch (error) {
    errors.push(error);
  }
  if (errors.length === 0) setPersistenceStatus(message);
  else setPersistenceStatus(errors[0] instanceof Error ? errors[0].message : "自動保存に失敗しました", true);
}

export function persistCurrentState(message?: string) {
  try {
    persistRequest(buildRequest(), message);
  } catch (error) {
    // Keep the latest valid state while a number field is temporarily invalid.
    if (message !== undefined) {
      setPersistenceStatus(error instanceof Error ? error.message : "端末への保存に失敗しました", true);
    }
  }
}

export function schedulePersistence() {
  if (!persistenceReady) return;
  if (persistenceTimer !== null) window.clearTimeout(persistenceTimer);
  persistenceTimer = window.setTimeout(() => {
    persistenceTimer = null;
    persistCurrentState();
  }, 250);
}

export function applyFormationToForm(formation: Payload) {
  const request = mergeCalculatorFormation(buildRequest(), formation);
  applyResolvedRequestToForm(request);
}

function applyResolvedRequestToForm(request: ReturnType<typeof buildRequest>) {
  applyCatalogWeaponLevelStatsToConfig(request.deckConfig);
  for (const summon of request.deckConfig.summons) {
    applyCatalogSummonLevelStats(summon, catalogSummon(summon.summonId));
  }
  applyRequestToForm(request);
}

export function restorePersistedState() {
  let request = buildRequest();
  const restored = [];
  const failed = [];
  const environment = localStorage.getItem(CALCULATOR_ENVIRONMENT_STORAGE_KEY);
  if (environment !== null) {
    try {
      request = mergeCalculatorEnvironment(request, parseCalculatorEnvironment(environment));
      restored.push("個別環境");
    } catch {
      localStorage.removeItem(CALCULATOR_ENVIRONMENT_STORAGE_KEY);
      failed.push("個別環境");
    }
  }
  const formation = localStorage.getItem(CALCULATOR_FORMATION_STORAGE_KEY);
  if (formation !== null) {
    try {
      request = mergeCalculatorFormation(request, parseCalculatorFormation(formation));
      restored.push("編成");
    } catch {
      localStorage.removeItem(CALCULATOR_FORMATION_STORAGE_KEY);
      failed.push("編成");
    }
  }
  if (restored.length > 0) applyResolvedRequestToForm(request);
  if (failed.length > 0) {
    const restoredMessage = restored.length > 0 ? `${restored.join("・")}を復元、` : "";
    setPersistenceStatus(`${restoredMessage}${failed.join("・")}は復元できないため初期設定を使用`, true);
  } else if (restored.length > 0) {
    setPersistenceStatus(`保存した${restored.join("・")}を復元しました`);
  }
  return restored.length > 0;
}

export function enablePersistence() {
  persistenceReady = true;
}
