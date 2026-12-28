import { updateScreen } from "./screen";
import { publish, readDeckConfig } from "./formation";
import { mountCalculator } from "./mount";
import { LEGACY_CALCULATOR_STORAGE_KEYS } from "@gbf/storage/calculatorStateStorage.js";
import {
  jobCatalog,
  characterCatalog,
  weaponCatalog,
  summonCatalog,
  catalogJob,
  catalogCharacter,
  catalogWeapon,
  catalogFallbackWeapon,
  catalogSummon,
  loadCalculatorCatalogs,
} from "./state/catalogs.js";
import { normalizeFormation } from "./state/equipment.js";
import { renderJobCompletionEditor, loadPersonalBonuses } from "./state/request.js";
import { toggle } from "./state/results.js";
import {
  setPersistenceStatus,
  schedulePersistence,
  restorePersistedState,
  enablePersistence,
} from "./services/persistence.js";
import { initializeProfiles } from "./services/profiles.js";
import { createSelectionActions } from "./state/selection.js";
import { registerWebMcpTools } from "./services/webmcp.js";
import { calculate } from "./services/calculation.js";
import { openBattle } from "./services/battle.js";

mountCalculator();

function reportUnexpectedUiError(error: unknown) {
  updateScreen({
    error: true,
    message: "画面の初期化に失敗しました: " + (error instanceof Error ? error.message : String(error)),
  });
}

window.addEventListener("error", (event) => reportUnexpectedUiError(event.error ?? event.message));

window.addEventListener("unhandledrejection", (event) => reportUnexpectedUiError(event.reason));

async function initialize() {
  for (const key of LEGACY_CALCULATOR_STORAGE_KEYS) localStorage.removeItem(key);
  const player = readDeckConfig().protagonist;
  loadPersonalBonuses(player.crewSupport, player.memorialItems, player.characterBonuses);
  try {
    await loadCalculatorCatalogs();
    publish({
      catalogs: {
        job: jobCatalog,
        character: characterCatalog,
        weapon: weaponCatalog,
        summon: summonCatalog,
      },
      actions: {
        catalogJob,
        catalogWeapon,
        catalogFallbackWeapon,
        catalogSummon,
        catalogCharacter,
        calculate,
        setPersistenceStatus,
        select: createSelectionActions(calculate),
      },
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "編成カタログを読み込めませんでした";
    updateScreen({
      message: `${reason}。保存状態は変更していません。サーバ起動後に再読み込みしてください`,
      error: true,
    });
    setPersistenceStatus("カタログ未取得のため自動保存を停止しています", true);
    return;
  }
  renderJobCompletionEditor(readDeckConfig().protagonist.completedJobIds);
  restorePersistedState();
  initializeProfiles(calculate);
  enablePersistence();
  updateScreen({ actions: { calculate, openBattle, schedulePersistence, toggle } });
  normalizeFormation();

  await calculate();
  registerWebMcpTools(reportUnexpectedUiError);
}

void initialize();
