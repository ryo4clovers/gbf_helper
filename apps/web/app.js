import { screenState, updateScreen, setFields } from "./calculator/screen";
import {
  publish,
  currentFormation,
  readDeckConfig,
  writeDeckConfig,
  applyCatalogWeaponLevelStats,
  applyCatalogSummonLevelStats,
  normalizeWeapon,
} from "./calculator/formation";
import { localMetrics } from "./calculator/local-metrics.js";
import {
  numberFormat,
  formatDamage,
  predictionRequests,
  currentTargetRequest,
  calculationBreakdownRows,
  issueNames,
  calculationModelNames,
} from "./calculator/damage-view.js";
import { mountCalculator } from "./calculator/mount";
import { confirmFormationAction } from "./calculator/Profiles";
import { bindProfiles } from "./named-profiles.js";
import { validateAbilitySelection, reconcileAbilitySelection } from "../../packages/calculator/protagonist/protagonist-abilities.js";
import { BATTLE_SETUP_STORAGE_KEY, battleSetupStatIssues } from "../../packages/battle/battle-state.js";
import {
  CALCULATOR_ENVIRONMENT_STORAGE_KEY,
  CALCULATOR_FORMATION_STORAGE_KEY,
  LEGACY_CALCULATOR_STORAGE_KEYS,
  createCalculatorEnvironment,
  createCalculatorFormation,
  mergeCalculatorEnvironment,
  mergeCalculatorFormation,
  parseCalculatorEnvironment,
  parseCalculatorFormation,
  serializeCalculatorEnvironment,
  serializeCalculatorFormation,
} from "../../packages/storage/calculator-state-storage.js";
import { DEFAULT_CALCULATOR_DECK } from "./calculator-default-deck.js";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "../../packages/calculator/protagonist/protagonist-displayed-stats.js";
import { PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS } from "../../packages/calculator/protagonist/protagonist-limit-bonus-catalog.js";
import { createEquipmentUncapStages, maximumSkillLevelForUncap } from "../../packages/calculator/deck/equipment-uncap.js";
import {
  rebaseProtagonistForCompletionBonusChange,
  rebaseProtagonistForRankChange,
  rebaseProtagonistForSummonChange,
} from "../../packages/calculator/protagonist/summon-stat-contribution.js";
import { calculateMemorialItemModifiers, defaultMemorialItemSettings } from "../../packages/calculator/environment/memorial-item-config.js";
import { calculateCrewSupportEffects, normalizeCrewSupportSettings } from "../../packages/calculator/environment/crew-support-config.js";
import { calculateJobCompletionBonuses, normalizeCompletedJobIds } from "../../packages/calculator/protagonist/job-completion-bonus-config.js";
import { calculateJobGrowthBonuses, normalizeJobGrowthLevels } from "../../packages/calculator/protagonist/job-growth-config.js";
import { profileTools, registerCalculatorWebMcpTools, registerPageTools } from "./calculator-webmcp.js";

mountCalculator();
function reportUnexpectedUiError(error) {
  updateScreen({
    error: true,
    message: "画面の初期化に失敗しました: " + (error instanceof Error ? error.message : String(error)),
  });
}
window.addEventListener("error", (event) => reportUnexpectedUiError(event.error ?? event.message));
window.addEventListener("unhandledrejection", (event) => reportUnexpectedUiError(event.reason));
let jobCatalog = [],
  characterCatalog = [],
  weaponCatalog = [],
  fallbackWeaponCatalog = [],
  summonCatalog = [];
let latestDamageResult = null;
let latestCalculatorRequest = null;
let latestCalculationResponse = null;
let latestPredictionResponses = null;
let latestCalculatedAt = null;
let weaponCriticalManuallySelected = false;
let limitBonusCriticalManuallySelected = false;
let persistenceReady = false;
let persistenceTimer = null;
let resetProfileName;
const CATALOG_LOAD_RETRY_DELAYS_MS = [0, 250, 750];

function readCrewSupportSettings() {
  return currentFormation().crew;
}
function readCompletedJobIds() {
  return currentFormation().completed;
}
function renderJobCompletionEditor(value) {
  publish({ completed: normalizeCompletedJobIds(value, jobCatalog) });
}
function loadPersonalBonuses(crew, memorial) {
  const defaults = defaultMemorialItemSettings();
  publish({
    crew: normalizeCrewSupportSettings(crew),
    memorial: { ...defaults, ...memorial, items: { ...defaults.items, ...memorial?.items } },
  });
}
function currentMainWeaponKindCode(config) {
  const main = config.weapons.find((weapon) => weapon.position === "main");
  const catalog = main?.isJobFallback ? fallbackWeaponCatalog : weaponCatalog;
  return catalog.find((weapon) => weapon.weaponId === main?.weaponId)?.weaponKindCode;
}

function mainWeaponCompletionAttackContribution(config, amountPercent) {
  const main = config.weapons.find((weapon) => weapon.position === "main");
  if (!Number.isFinite(main?.attackOverride) || !Number.isFinite(amountPercent)) return 0;
  return Math.round((main.attackOverride * amountPercent) / 100);
}

function renderJobCompletionSummary(completedJobIds, config, currentHpPercent = 100) {
  const selectedJob = catalogJob(config.protagonist.jobId);
  const result = calculateJobCompletionBonuses(
    completedJobIds,
    jobCatalog,
    selectedJob,
    currentMainWeaponKindCode(config),
    currentHpPercent,
  );
  publish({ completion: result });
  return result;
}

function setPersistenceStatus(message, isError = false) {
  updateScreen({ persistence: message, persistenceError: isError });
}

function persistRequest(request, message = "編成・個別環境をこの端末に自動保存済み") {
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

function persistCurrentState(message) {
  try {
    persistRequest(buildRequest(), message);
  } catch (error) {
    // Keep the latest valid state while a number field is temporarily invalid.
    if (message !== undefined) {
      setPersistenceStatus(error instanceof Error ? error.message : "端末への保存に失敗しました", true);
    }
  }
}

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

function schedulePersistence() {
  if (!persistenceReady) return;
  if (persistenceTimer !== null) window.clearTimeout(persistenceTimer);
  persistenceTimer = window.setTimeout(() => {
    persistenceTimer = null;
    persistCurrentState();
  }, 250);
}

function applyFormationToForm(formation) {
  const request = mergeCalculatorFormation(buildRequest(), formation);
  applyResolvedRequestToForm(request);
}

function applyResolvedRequestToForm(request) {
  applyCatalogWeaponLevelStatsToConfig(request.deckConfig);
  for (const summon of request.deckConfig.summons) {
    applyCatalogSummonLevelStats(summon, catalogSummon(summon.summonId));
  }
  applyRequestToForm(request);
}

function restorePersistedState() {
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

function renderEnvironment(environment) {
  // Let buildRequest recalculate bonuses against the current party and enemy.
  setFields({ "player-rank": String(environment.protagonist?.rank ?? 1) });
  renderJobCompletionEditor(environment.protagonist?.completedJobIds);
  loadPersonalBonuses(environment.crewSupport, environment.memorialItems);
  setFields({ "random-min": String(environment.random?.minimum ?? 0.95) });
  setFields({ "random-max": String(environment.random?.maximum ?? 1.05) });
  setFields({ "random-step": String(environment.random?.step ?? 0.001) });
}

function applyEnvironment(environment) {
  renderEnvironment(environment);
  void calculate();
}

function initializeProfiles() {
  const common = { postJson, confirmAction: confirmFormationAction };
  resetProfileName = bindProfiles({
    ...common,
    kind: "formations",
    reset: resetFormation,
    serialize: () => serializeCalculatorFormation(createCalculatorFormation(buildRequest())),
    parse: parseCalculatorFormation,
    apply(formation) {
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

function catalogJob(jobId) {
  return jobCatalog.find((job) => job.jobId === jobId);
}

function selectJob(job) {
  const config = readDeckConfig();
  if (config.protagonist.jobId !== job.jobId) {
    delete config.protagonist.attackLimitBonusLevel;
    delete config.protagonist.hpLimitBonusLevel;
    delete config.protagonist.hp2LimitBonusLevel;
    for (const { fieldKey } of PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS) {
      delete config.protagonist[fieldKey];
    }
    for (const { fieldKey } of PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS) {
      delete config.protagonist[fieldKey];
    }
    for (const { fieldKey } of PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS) {
      delete config.protagonist[fieldKey];
    }
    for (const { fieldKey } of PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS) {
      delete config.protagonist[fieldKey];
    }
    for (const { fieldKey } of PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS) {
      delete config.protagonist[fieldKey];
    }
    delete config.protagonist.otherLimitBonusLevels;
    delete config.protagonist.jobLevel;
    delete config.protagonist.masterLevel;
    delete config.protagonist.perfectionProofLevel;
    delete config.protagonist.baseDoubleAttackRate;
    delete config.protagonist.baseTripleAttackRate;
  }
  config.protagonist.jobId = job.jobId;
  config.protagonist.jobNameHint = job.name;
  normalizeJobGrowthLevels(config.protagonist, job);
  const reconciled = reconcileAbilitySelection(config.protagonist, job.abilities);
  config.protagonist.abilityIds = reconciled.selected;
  if (reconciled.removed.length) setPersistenceStatus("ジョブ変更で装備できなくなったアビリティを外しました");
  writeDeckConfig(config);
  normalizeFormation();

  void calculate();
}

function catalogCharacter(characterId) {
  return (
    characterCatalog.find((character) => character.characterId === characterId) ??
    characterCatalog.find((character) => character.masterId === characterId && (character.styleId ?? 1) === 1)
  );
}

function characterForSlot(config, slot) {
  return config.characters.find((character) => character.slot === slot);
}

function applyCharacterStats(response) {
  const config = readDeckConfig();
  for (const stats of response.characterStats ?? []) {
    const character = characterForSlot(config, stats.slot);
    if (!character || character.displayedStatMode !== "auto") continue;
    for (const key of ["hp", "attack"]) {
      if (stats[key] === undefined) delete character[`${key}Override`];
      else character[`${key}Override`] = stats[key];
    }
  }
  writeDeckConfig(config);
  publish({ stats: response.characterStats ?? [], battleHp: response.battleHp?.characters ?? [] });
}
function selectCharacter(master, editingCharacterSlot) {
  if (editingCharacterSlot == null) return;
  const config = readDeckConfig();
  config.characters = config.characters.filter((character) => character.slot !== editingCharacterSlot);
  config.characters.push({
    slot: editingCharacterSlot,
    position: editingCharacterSlot <= 3 ? "front" : "back",
    characterId: master.characterId,
    nameHint: master.name,
    elementCode: master.elementCode,
    level: 80,
    displayedStatMode:
      ["3040456000", "3040512000", "3040611000"].includes(master.masterId) && !master.styleId
        ? "auto"
        : "manual",
    plusMark: 0,
  });
  writeDeckConfig(config);

  void calculate();
}

function removeSelectedCharacter(editingCharacterSlot) {
  if (editingCharacterSlot == null) return;
  const config = readDeckConfig();
  config.characters = config.characters.filter((character) => character.slot !== editingCharacterSlot);
  writeDeckConfig(config);

  void calculate();
}

function catalogWeapon(weaponId) {
  return weaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

function catalogFallbackWeapon(weaponId) {
  return fallbackWeaponCatalog.find((weapon) => weapon.weaponId === weaponId);
}

function applyEquipmentRules(config) {
  const job = config.protagonist.jobId ? catalogJob(config.protagonist.jobId) : undefined;
  let mainWeapon = config.weapons.find((weapon) => weapon.position === "main");
  if (job && (!mainWeapon || mainWeapon.isJobFallback === true)) {
    const fallback = fallbackWeaponCatalog.find(
      (weapon) => weapon.weaponKindCode === job.weaponKinds[0]?.code,
    );
    if (fallback) {
      config.weapons = config.weapons.filter((weapon) => weapon.position !== "main" && weapon.slot !== 1);
      config.weapons.push({
        slot: 1,
        position: "main",
        weaponId: fallback.weaponId,
        isJobFallback: true,
        nameHint: fallback.name,
        level: fallback.level,
        uncapLevel: 0,
        plusMark: 0,
        attackOverride: fallback.attack,
        hpOverride: fallback.hp,
      });
      mainWeapon = config.weapons.find((weapon) => weapon.position === "main");
    }
  } else if (!config.protagonist.jobId && mainWeapon?.isJobFallback === true) {
    config.weapons = config.weapons.filter((weapon) => weapon !== mainWeapon);
    delete config.protagonist.elementCode;
    mainWeapon = undefined;
  }

  const master = mainWeapon
    ? mainWeapon.isJobFallback === true
      ? catalogFallbackWeapon(mainWeapon.weaponId)
      : catalogWeapon(mainWeapon.weaponId)
    : undefined;
  if (master?.elementCode) config.protagonist.elementCode = master.elementCode;
}

function renderMainWeaponCompatibility(config) {
  const job = config.protagonist.jobId ? catalogJob(config.protagonist.jobId) : undefined;
  const mainWeapon = config.weapons.find((weapon) => weapon.position === "main");
  const master = mainWeapon
    ? mainWeapon.isJobFallback === true
      ? catalogFallbackWeapon(mainWeapon.weaponId)
      : catalogWeapon(mainWeapon.weaponId)
    : undefined;
  if (!job || !mainWeapon || !master || job.weaponKinds.some((kind) => kind.code === master.weaponKindCode)) {
    updateScreen({ warning: "" });
    return;
  }
  const allowedNames = job.weaponKinds.map((kind) => kind.name).join(" / ");
  const selectedKindName =
    jobCatalog.flatMap((entry) => entry.weaponKinds).find((kind) => kind.code === master.weaponKindCode)
      ?.name ?? `武器種${master.weaponKindCode}`;
  updateScreen({
    warning: `⚠ ${job.name}の得意武器は${allowedNames}です。メイン武器「${master.name}」（${selectedKindName}）は装備できません。計算用設定は保持しています。`,
  });
}

function applyCatalogWeaponLevelStatsToConfig(config) {
  for (const weapon of config.weapons) {
    if (weapon.isJobFallback === true) continue;
    const master = catalogWeapon(weapon.weaponId);
    normalizeWeapon(weapon, master);
    applyCatalogWeaponLevelStats(weapon, master);
  }
}

function normalizeFormation() {
  try {
    const config = readDeckConfig();
    if (
      config.protagonist.hp2LimitBonusLevel === undefined &&
      config.protagonist.otherLimitBonusLevels?.["103"] !== undefined
    ) {
      config.protagonist.hp2LimitBonusLevel = config.protagonist.otherLimitBonusLevels["103"];
      delete config.protagonist.otherLimitBonusLevels["103"];
      if (Object.keys(config.protagonist.otherLimitBonusLevels).length === 0) {
        delete config.protagonist.otherLimitBonusLevels;
      }
    }
    applyEquipmentRules(config);
    applyCatalogWeaponLevelStatsToConfig(config);
    normalizeJobGrowthLevels(config.protagonist, catalogJob(config.protagonist.jobId));
    config.protagonist.abilityIds ??= [];
    validateAbilitySelection(config.protagonist, catalogJob(config.protagonist.jobId)?.abilities);
    writeDeckConfig(config);
    renderMainWeaponCompatibility(config);
    updateScreen({ error: false });
  } catch (error) {
    updateScreen({ message: error instanceof Error ? error.message : "編成を読み込めません", error: true });
  }
}

function selectWeapon(master, editingWeaponSlot) {
  if (editingWeaponSlot == null) return;
  const config = readDeckConfig();
  config.weapons = config.weapons.filter((weapon) =>
    editingWeaponSlot === 1
      ? weapon.position !== "main" && weapon.slot !== 1
      : weapon.slot !== editingWeaponSlot,
  );
  const uncapStages = createEquipmentUncapStages(master.uncaps, master.rarityCode, master.levelStats);
  const uncapLevel = master.selectionDefaults?.uncapLevel ?? uncapStages.at(-1)?.uncapLevel;
  const maximumSkillLevel = maximumSkillLevelForUncap(uncapLevel, master.skillLevelCap?.maximum);
  config.weapons.push({
    slot: editingWeaponSlot,
    position: editingWeaponSlot === 1 ? "main" : "grid",
    weaponId: master.weaponId,
    nameHint: master.name,
    level: master.levelStats?.maximumLevel ?? master.selectionDefaults?.level,
    uncapLevel,
    skillLevel: master.skills.length
      ? Math.min(master.selectionDefaults?.skillLevel ?? maximumSkillLevel ?? 15, maximumSkillLevel ?? 99)
      : undefined,
    plusMark: 0,
    attackOverride: master.selectionDefaults?.attack,
    hpOverride: master.selectionDefaults?.hp,
  });
  applyCatalogWeaponLevelStats(config.weapons.at(-1), master);
  writeDeckConfig(config);
  normalizeFormation();

  void calculate();
}

function removeSelectedWeapon(editingWeaponSlot) {
  if (editingWeaponSlot == null) return;
  const config = readDeckConfig();
  config.weapons = config.weapons.filter((weapon) =>
    editingWeaponSlot === 1 ? weapon.position !== "main" : weapon.slot !== editingWeaponSlot,
  );
  writeDeckConfig(config);
  normalizeFormation();

  void calculate();
}

function catalogSummon(summonId) {
  return summonCatalog.find((summon) => summon.summonId === summonId);
}

function selectSummon(master, editingSummonSlot) {
  if (editingSummonSlot == null) return;
  if (editingSummonSlot.position === "support") {
    if (!master.supportSelectable) return;
    publish({ support: { summonId: master.summonId, nameHint: master.name } });

    void calculate();
    return;
  }
  const { position, slot } = editingSummonSlot;
  const config = readDeckConfig();
  const previousSummons = [...config.summons];
  config.summons = config.summons.filter((summon) =>
    position === "main" ? summon.position !== "main" : summon.position !== position || summon.slot !== slot,
  );
  config.summons.push({
    slot,
    position,
    summonId: master.summonId,
    nameHint: master.name,
    level: master.selectionDefaults?.level,
    uncapLevel: master.selectionDefaults?.uncapLevel,
    plusMark: master.selectionDefaults?.plusMark ?? 0,
    attackOverride: master.selectionDefaults?.attack,
    hpOverride: master.selectionDefaults?.hp,
  });
  rebaseProtagonistForSummonChange(config, previousSummons);
  writeDeckConfig(config);

  void calculate();
}

function removeSelectedSummon(editingSummonSlot) {
  if (editingSummonSlot == null) return;
  if (editingSummonSlot.position === "support") {
    publish({ support: null });

    void calculate();
    return;
  }
  const { position, slot } = editingSummonSlot;
  if (position === "main") return;
  const config = readDeckConfig();
  const previousSummons = [...config.summons];
  config.summons = config.summons.filter((summon) => summon.position !== position || summon.slot !== slot);
  rebaseProtagonistForSummonChange(config, previousSummons);
  writeDeckConfig(config);

  void calculate();
}

function numberValue(id) {
  const value = Number(screenState().fields[id]);
  return Number.isFinite(value) ? value : 0;
}

function readMemorialItemSettings() {
  return currentFormation().memorial;
}
function buildRequest() {
  const deckConfig = readDeckConfig();
  const previousRank = deckConfig.protagonist.rank;
  deckConfig.protagonist.rank = numberValue("player-rank");
  rebaseProtagonistForRankChange(deckConfig, previousRank);
  applyEquipmentRules(deckConfig);
  const selectedJob = catalogJob(deckConfig.protagonist.jobId);
  normalizeJobGrowthLevels(deckConfig.protagonist, selectedJob);
  const growth = calculateJobGrowthBonuses(selectedJob, deckConfig.protagonist);
  const currentHpPercent = numberValue("protagonist-hp-percent");
  deckConfig.protagonist.memorialItems = readMemorialItemSettings();
  deckConfig.protagonist.crewSupport = readCrewSupportSettings();
  const completion = renderJobCompletionSummary(readCompletedJobIds(), deckConfig, currentHpPercent);
  deckConfig.protagonist.completedJobIds = completion.selectedJobIds;
  rebaseProtagonistForCompletionBonusChange(
    deckConfig,
    completion.totals.attack ?? 0,
    completion.totals.hp ?? 0,
    mainWeaponCompletionAttackContribution(deckConfig, completion.totals.mainWeaponAttack ?? 0),
    growth.totals.attack,
    growth.totals.hp,
  );
  deckConfig.protagonist.masterBonusAttackPercent = completion.totals.attack ?? 0;
  deckConfig.protagonist.masterBonusHpPercent = completion.totals.hp ?? 0;
  deckConfig.protagonist.masterBonusDefensePercent = completion.totals.defense ?? 0;
  deckConfig.protagonist.jobCompletionDoubleAttackRate = completion.totals.da ?? 0;
  deckConfig.protagonist.jobCompletionTripleAttackRate = completion.totals.ta ?? 0;
  writeDeckConfig(deckConfig);
  const memorialModifiers = calculateMemorialItemModifiers(
    deckConfig.protagonist.memorialItems,
    deckConfig.protagonist.elementCode,
    screenState().fields["enemy-element"],
  );
  const {
    defensePercent: memorialDefensePercent,
    incomingElementalDamageReductionPercents: memorialReductionPercents,
    ...outgoingMemorialModifiers
  } = memorialModifiers;
  const crewSupportEffects = calculateCrewSupportEffects(deckConfig.protagonist.crewSupport);
  const otherLevels = deckConfig.protagonist.otherLimitBonusLevels ?? {};
  const otherLimitBonusAmount = (id) => {
    const definition = PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS.find((entry) => entry.id === id);
    return definition?.values[otherLevels[id] ?? 0] ?? 0;
  };
  const abilityDamageLimitBonusPercent = ["5", "32"].reduce((sum, id) => sum + otherLimitBonusAmount(id), 0);
  const abilityDamageCapLimitBonusPercent = ["84", "89"].reduce(
    (sum, id) => sum + otherLimitBonusAmount(id),
    0,
  );
  return {
    schemaVersion: 1,
    deckConfig,
    protagonistCurrentHpPercent: currentHpPercent,
    supportSummon: currentFormation().support ?? undefined,
    enemy: {
      name: screenState().fields["enemy-name"].trim() || undefined,
      elementCode: screenState().fields["enemy-element"],
      defense: numberValue("enemy-defense"),
      attack:
        screenState().fields["enemy-preset"] === "used-training-dummy"
          ? 2_000
          : screenState().fields["enemy-preset"] === "old-training-dummy"
            ? 0
            : 10_000,
    },
    modifiers: {
      ...outgoingMemorialModifiers,
      shipAttackPercent: crewSupportEffects.shipAttackPercent,
      furnaceAttackPercent: crewSupportEffects.furnaceAttackPercent,
      jobNormalAttackDamagePercent:
        deckConfig.protagonist.nonClassVNormalAttackDamagePercent ??
        completion.totals.normalAttackDamage ??
        0,
      abilityDamagePercent: outgoingMemorialModifiers.abilityDamagePercent ?? 0,
      abilityDamageLimitBonusPercent,
      abilityDamageCapPercent: outgoingMemorialModifiers.abilityDamageCapPercent ?? 0,
      abilityDamageCapLimitBonusPercent,
      incomingDamageModifierMode: "additional",
      protagonistDefensePercent:
        growth.totals.defensePercent + (completion.totals.defense ?? 0) + memorialDefensePercent,
      incomingElementalDamageReductionPercents: memorialReductionPercents,
    },
    random: {
      minimum: numberValue("random-min"),
      maximum: numberValue("random-max"),
      step: numberValue("random-step"),
    },
  };
}

async function postJson(url, body) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "処理に失敗しました");
  return payload;
}

function toggle(key, value) {
  if (!latestDamageResult) return;
  if (key === "weapon") weaponCriticalManuallySelected = true;
  else limitBonusCriticalManuallySelected = true;
  const switches = { weapon: screenState().weapon, lb: screenState().lb, [key]: value };
  updateScreen({ ...switches, metrics: localMetrics(latestDamageResult, switches.weapon, switches.lb) });
}
function render(response, predictions) {
  const result = response.result;
  const critical = result.criticalBodyDamage;
  const limitBonusCritical = result.protagonistLimitBonusCritical;
  const advantageCritical = predictions.advantage.result.criticalBodyDamage;
  const advantageUsesCritical =
    advantageCritical !== undefined && advantageCritical.weaponSkillCriticalRatePercent >= 100;

  latestDamageResult = result;
  const prediction = {
    normal: formatDamage(predictions.normal.result.baseDamage.damageBeforeRandomAndCap),
    advantage: formatDamage(
      advantageUsesCritical
        ? advantageCritical.nominalDamage
        : predictions.advantage.result.baseDamage.damageBeforeRandomAndCap,
    ),
    note: advantageUsesCritical
      ? `武器クリティカル ${numberFormat.format(advantageCritical.weaponSkillCriticalRatePercent)}%を反映`
      : "武器クリティカル未反映",
  };
  const automatic = critical?.weaponSkillCriticalRatePercent >= 100;
  if (!critical || automatic) weaponCriticalManuallySelected = false;
  if (!limitBonusCritical) limitBonusCriticalManuallySelected = false;
  const weapon = automatic || (weaponCriticalManuallySelected && screenState().weapon);
  const lb = limitBonusCriticalManuallySelected && screenState().lb;
  const weaponNote = critical
    ? "発生率 " +
      numberFormat.format(critical.weaponSkillCriticalRatePercent) +
      "%" +
      (automatic ? "・自動有効" : "")
    : "有利属性かつ対象スキルがある場合に利用できます";
  const lbNote = limitBonusCritical
    ? "独立抽選 " +
      limitBonusCritical.sources.map((s) => numberFormat.format(s.triggerRatePercent) + "%").join(" / ") +
      "・ONで全項目発動時"
    : "有利属性かつ対象LBがある場合に利用できます";
  updateScreen({
    prediction,
    weapon,
    lb,
    weaponEnabled: !!critical,
    lbEnabled: !!limitBonusCritical,
    weaponNote,
    lbNote,
    metrics: localMetrics(result, weapon, lb),
  });

  const notices = [
    ...(response.warnings ?? []),
    ...result.issues.map((issue) => issueNames[issue] || issue),
    ...response.deckResolutionIssues.map((issue) => `${issue.path}: ${issue.message}`),
  ];
  updateScreen({
    details: {
      patterns: numberFormat.format(result.bodyDamageDistribution.patternCount) + " patterns",
      model: calculationModelNames[result.baseDamage.model] || result.baseDamage.model,
      rows: calculationBreakdownRows(result.baseDamage).map((row) => [
        row.name,
        "×" + numberFormat.format(row.multiplier),
        formatDamage(row.output),
      ]),
      notices,
    },
  });
  updateScreen({
    error: false,
    message:
      response.deckResolutionIssues.length === 0
        ? "編成を正常に解決しました"
        : "編成を解決しました（確認事項 " + response.deckResolutionIssues.length + "件）",
  });
}

function applyRequestToForm(request) {
  validateAbilitySelection(
    request.deckConfig.protagonist,
    catalogJob(request.deckConfig.protagonist.jobId)?.abilities,
  );
  writeDeckConfig(request.deckConfig);
  publish({ support: request.supportSummon ?? null, stats: [], battleHp: [], dialog: null });
  normalizeFormation();

  renderEnvironment(createCalculatorEnvironment(request));
  setFields({ "enemy-element": request.enemy.elementCode });
  setFields({ "enemy-defense": String(request.enemy.defense) });
  setFields({ "enemy-name": request.enemy.name || "" });
  setFields({
    "enemy-preset":
      request.enemy.name === "ユーズド・木人" && request.enemy.defense === 10
        ? "used-training-dummy"
        : request.enemy.name === "オールド・木人" && request.enemy.defense === 10
          ? "old-training-dummy"
          : "custom",
  });
  setFields({ "protagonist-hp-percent": String(request.protagonistCurrentHpPercent ?? 100) });
}

function conciseResult(response) {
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

function rememberSuccessfulCalculation(request, response, predictions) {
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
  const comparisonRequests = predictionRequests(request);
  const [response, normalPrediction, advantagePrediction] = await Promise.all([
    postJson("/api/calculate", currentTargetRequest(request)),
    postJson("/api/calculate", comparisonRequests.normal),
    postJson("/api/calculate", comparisonRequests.advantage),
  ]);
  return {
    status: "calculated",
    calculatedAt: new Date().toISOString(),
    request,
    calculation: conciseResult(response),
    predictions: {
      normal: conciseResult(normalPrediction),
      advantage: conciseResult(advantagePrediction),
    },
  };
}

function registerWebMcpTools() {
  registerCalculatorWebMcpTools({
    modelContext: document.modelContext ?? navigator.modelContext,
    getCalculatorState: getCalculatorStateForWebMcp,
    calculateCurrentSetup: calculateCurrentSetupForWebMcp,
    onRegistrationError: reportUnexpectedUiError,
  });
  registerPageTools(
    profileTools(postJson, async (defense) => {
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

let calculationRevision = 0;
async function calculate() {
  const revision = ++calculationRevision;
  updateScreen({ busy: true });
  try {
    const request = buildRequest();
    persistRequest(request);
    const comparisonRequests = predictionRequests(request);
    const [response, normalPrediction, advantagePrediction] = await Promise.all([
      postJson("/api/calculate", currentTargetRequest(request)),
      postJson("/api/calculate", comparisonRequests.normal),
      postJson("/api/calculate", comparisonRequests.advantage),
    ]);
    const predictions = { normal: normalPrediction, advantage: advantagePrediction };
    if (revision !== calculationRevision) return;
    // Ignore stale responses after a newer edit, including edits still waiting for blur.
    if (JSON.stringify(buildRequest()) !== JSON.stringify(request)) return;
    rememberSuccessfulCalculation(request, response, predictions);
    applyCharacterStats(response);
    render(response, predictions);
  } catch (error) {
    if (revision !== calculationRevision) return;
    updateScreen({ message: error instanceof Error ? error.message : "計算に失敗しました", error: true });
  } finally {
    if (revision === calculationRevision) updateScreen({ busy: false });
  }
}

async function openBattle() {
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
        protagonistInitialHp: response.battleHp.protagonistStart?.hp,
        characterInitialHp: Object.fromEntries(
          response.battleHp.characters.map((entry) => [entry.slot, entry.start?.hp]),
        ),
        characterMaxHp: Object.fromEntries(
          response.battleHp.characters.map((entry) => [entry.slot, entry.result?.hp]),
        ),
        enemyMaxHp: request.enemy.maxHp ?? 1_000_000,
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

async function loadCalculatorCatalogs() {
  let lastError;
  for (const delayMs of CATALOG_LOAD_RETRY_DELAYS_MS) {
    if (delayMs > 0) await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    try {
      const [jobResponse, characterResponse, weaponResponse, fallbackWeaponResponse, summonResponse] =
        await Promise.all([
          fetch("/api/catalog/jobs"),
          fetch("/api/catalog/characters"),
          fetch("/api/catalog/weapons"),
          fetch("/api/catalog/job-fallback-weapons"),
          fetch("/api/catalog/summons"),
        ]);
      if (
        !jobResponse.ok ||
        !characterResponse.ok ||
        !weaponResponse.ok ||
        !fallbackWeaponResponse.ok ||
        !summonResponse.ok
      ) {
        throw new Error("編成カタログを読み込めませんでした");
      }
      const [jobs, characters, weapons, fallbackWeapons, summons] = await Promise.all([
        jobResponse.json(),
        characterResponse.json(),
        weaponResponse.json(),
        fallbackWeaponResponse.json(),
        summonResponse.json(),
      ]);
      const catalogs = [
        jobs.jobs,
        characters.characters,
        weapons.weapons,
        fallbackWeapons.weapons,
        summons.summons,
      ];
      if (catalogs.some((catalog) => !Array.isArray(catalog) || catalog.length === 0)) {
        throw new Error("編成カタログが空です");
      }
      [jobCatalog, characterCatalog, weaponCatalog, fallbackWeaponCatalog, summonCatalog] = catalogs;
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
          select: {
            job: selectJob,
            weapon: (item, { slot }) => (item ? selectWeapon(item, slot) : removeSelectedWeapon(slot)),
            character: (item, { slot }) =>
              item ? selectCharacter(item, slot) : removeSelectedCharacter(slot),
            summon: (item, target) => (item ? selectSummon(item, target) : removeSelectedSummon(target)),
          },
        },
      });
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("編成カタログを読み込めませんでした");
}

async function initialize() {
  for (const key of LEGACY_CALCULATOR_STORAGE_KEYS) localStorage.removeItem(key);
  const player = readDeckConfig().protagonist;
  loadPersonalBonuses(player.crewSupport, player.memorialItems);
  try {
    await loadCalculatorCatalogs();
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
  initializeProfiles();
  persistenceReady = true;
  updateScreen({ actions: { calculate, openBattle, schedulePersistence, toggle } });
  normalizeFormation();

  await calculate();
  registerWebMcpTools();
}

void initialize();
