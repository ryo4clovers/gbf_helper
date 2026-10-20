import { weaponAwakeningStatBonus } from "/weapon-awakening-stats.js";
import { createProtagonistAbilityEditor, createProtagonistAbilitySummary } from "/protagonist-ability-editor.js?v=2";
import { validateAbilitySelection, reconcileAbilitySelection } from "/protagonist-abilities.js?v=1";
import { BATTLE_SETUP_STORAGE_KEY, battleSetupStatIssues } from "/battle-state.js?v=10";
import {
  CALCULATOR_ENVIRONMENT_STORAGE_KEY,
  CALCULATOR_FORMATION_FORMAT,
  CALCULATOR_FORMATION_STORAGE_KEY,
  CALCULATOR_PROFILES_STORAGE_KEY,
  LEGACY_CALCULATOR_STORAGE_KEYS,
  createCalculatorEnvironment,
  createCalculatorFormation,
  mergeCalculatorEnvironment,
  mergeCalculatorFormation,
  parseCalculatorEnvironment,
  parseCalculatorFormation,
  parseCalculatorProfiles,
  removeCalculatorProfile,
  serializeCalculatorEnvironment,
  serializeCalculatorFormation,
  serializeCalculatorProfiles,
  upsertCalculatorProfile,
} from "/calculator-state-storage.js?v=13";
import { DEFAULT_CALCULATOR_DECK } from "/calculator-default-deck.js?v=1";
import { createWeaponAwakeningControls, weaponAwakeningSummary } from "/weapon-awakening-controls.js?v=3";
import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_LIMIT_BONUS_VALUES,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "/protagonist-displayed-stats.js?v=10";
import {
  PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES,
  PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS,
} from "/protagonist-limit-bonus-catalog.js?v=3";
import {
  calculateEquipmentLevelStats,
  calculateEquipmentSelectionDefaultStats,
} from "/equipment-level-stats.js";
import { createEquipmentLevelOptions } from "/equipment-level-options.js";
import {
  createEquipmentUncapStages,
  maximumLevelForUncap,
  maximumSkillLevelForUncap,
  uncapLabel,
} from "/equipment-uncap.js";
import {
  rebaseProtagonistForCompletionBonusChange,
  rebaseProtagonistForRankChange,
  rebaseProtagonistForSummonChange,
} from "/summon-stat-contribution.js";
import {
  MEMORIAL_ITEM_DEFINITIONS,
  calculateMemorialItemModifiers,
  defaultMemorialItemSettings,
  describeMemorialItemEffect,
} from "/memorial-item-config.js?v=2";
import {
  CREW_SUPPORT_DEFINITIONS,
  calculateCrewSupportEffects,
  defaultCrewSupportSettings,
  normalizeCrewSupportSettings,
} from "/crew-support-config.js";
import {
  JOB_COMPLETION_BONUS_DEFINITIONS,
  calculateJobCompletionBonuses,
  normalizeCompletedJobIds,
} from "/job-completion-bonus-config.js";
import {
  calculateJobGrowthBonuses,
  normalizeJobGrowthLevels,
} from "/job-growth-config.js?v=1";
import {
  JOB_CLASS_FILTER_ORDER,
  filterAndSortJobs,
} from "/job-picker-filter.js?v=1";
import {
  CATALOG_ELEMENT_ORDER,
  WEAPON_KIND_FILTER_OPTIONS,
  catalogRarityFilterOptions,
  filterAndSortCatalog,
} from "/catalog-picker-filter.js?v=1";
import { registerCalculatorWebMcpTools } from "/calculator-webmcp.js?v=1";

const $ = (id) => document.getElementById(id);
const form = $("calculator-form");
const deckField = $("deck-config");
function reportUnexpectedUiError(error) {
  const state = $("deck-state");
  if (!state) return;
  state.textContent = `画面の初期化に失敗しました: ${error instanceof Error ? error.message : String(error)}`;
  state.classList.add("error-text");
}
window.addEventListener("error", (event) => reportUnexpectedUiError(event.error ?? event.message));
window.addEventListener("unhandledrejection", (event) => reportUnexpectedUiError(event.reason));
const numberFormat = new Intl.NumberFormat("ja-JP", { maximumFractionDigits: 3 });
const elementMeta = {
  "0": { name: "属性可変", className: "unknown" },
  "1": { name: "火", className: "fire" },
  "2": { name: "水", className: "water" },
  "3": { name: "土", className: "earth" },
  "4": { name: "風", className: "wind" },
  "5": { name: "光", className: "light" },
  "6": { name: "闇", className: "dark" },
};
const weaponKindSymbols = { "1": "⚔", "2": "⌁", "3": "♜", "4": "⌁", "5": "✣", "6": "⌖", "7": "◈", "8": "✧", "9": "♩", "10": "◒" };
const rarityLabels = { "1": "N", "2": "R", "3": "SR", "4": "SSR" };
const equipmentPlusBonus = { maximum: 99, attackPerMark: 5, hpPerMark: 1 };
const characterPlusBonus = { maximum: 99, attackPerMark: 3, hpPerMark: 1 };
const characterPickerResultLimit = 100;
const weaponPickerResultLimit = 100;
let jobCatalog = [];
let selectedJobClassTier = "";
let characterCatalog = [];
let selectedCharacterElementCode = "";
let selectedCharacterRarity = "";
let editingCharacterSlot = null;
let weaponCatalog = [];
let fallbackWeaponCatalog = [];
let selectedWeaponElementCode = "";
let selectedWeaponRarity = "";
let selectedWeaponKindCode = "";
let editingWeaponSlot = null;
let summonCatalog = [];
let selectedSummonElementCode = "";
let selectedSummonRarity = "";
let editingSummonSlot = null;
let selectedSupportSummon = null;
let latestDamageResult = null;
let latestCalculatorRequest = null;
let latestCalculationResponse = null;
let latestPredictionResponses = null;
let latestCalculatedAt = null;
let weaponCriticalManuallySelected = false;
let limitBonusCriticalManuallySelected = false;
let persistenceReady = false;
let persistenceTimer = null;
let savedProfiles = [];
let selectedProfileId = "";
const CATALOG_LOAD_RETRY_DELAYS_MS = [0, 250, 750];

deckField.value = JSON.stringify(DEFAULT_CALCULATOR_DECK, null, 2);

function renderCatalogFilters({
  catalog,
  selectedElementCode,
  selectedRarity,
  rarities,
  elementContainerId,
  rarityContainerId,
  statusId,
  onChange,
}) {
  const availableElements = new Set(catalog.map((entry) => String(entry.elementCode)));
  const elementContainer = $(elementContainerId);
  elementContainer.replaceChildren();
  for (const elementCode of CATALOG_ELEMENT_ORDER.filter((code) => availableElements.has(code))) {
    const element = elementMeta[elementCode];
    const button = document.createElement("button");
    button.type = "button";
    button.className = `element-filter-button ${element?.className ?? "unknown"}`;
    button.textContent = element?.name ?? "属性不明";
    button.setAttribute("aria-pressed", String(selectedElementCode === elementCode));
    button.addEventListener("click", () => onChange({
      elementCode: selectedElementCode === elementCode ? "" : elementCode,
      rarity: selectedRarity,
    }));
    elementContainer.append(button);
  }

  const rarityContainer = $(rarityContainerId);
  rarityContainer.replaceChildren();
  for (const rarity of rarities) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rarity-filter-button";
    button.textContent = rarity;
    button.setAttribute("aria-pressed", String(selectedRarity === rarity));
    button.addEventListener("click", () => onChange({
      elementCode: selectedElementCode,
      rarity: selectedRarity === rarity ? "" : rarity,
    }));
    rarityContainer.append(button);
  }

  const elementLabel = selectedElementCode === ""
    ? "全属性"
    : elementMeta[selectedElementCode]?.name ?? "属性不明";
  const rarityLabel = selectedRarity === "" ? "全レアリティ" : selectedRarity;
  $(statusId).textContent = selectedElementCode === "" && selectedRarity === ""
    ? "すべての属性・レアリティを表示"
    : `選択中: ${elementLabel}・${rarityLabel}`;
}

function renderCrewSupportEditor(settings) {
  const normalized = normalizeCrewSupportSettings(settings);
  const container = $("crew-support-editor");
  container.replaceChildren();
  for (const definition of CREW_SUPPORT_DEFINITIONS) {
    const row = document.createElement("label");
    row.className = "crew-support-row";
    const copy = document.createElement("span");
    copy.className = "crew-support-copy";
    const name = document.createElement("strong");
    name.textContent = definition.name;
    const effect = document.createElement("small");
    effect.textContent = definition.effect;
    copy.append(name, effect);
    const input = document.createElement("input");
    input.id = `crew-support-${definition.key}`;
    input.type = "checkbox";
    input.checked = normalized[definition.key];
    row.append(input, copy);
    container.append(row);
  }
}

function readCrewSupportSettings() {
  return Object.fromEntries(CREW_SUPPORT_DEFINITIONS.map((definition) => [
    definition.key,
    $(`crew-support-${definition.key}`)?.checked ?? true,
  ]));
}

const jobClassOrder = ["オリジン", "ClassI", "ClassII", "ClassIII", "ClassIV", "ClassV", "エクストラ", "エクストラII"];

function readCompletedJobIds() {
  return JOB_COMPLETION_BONUS_DEFINITIONS.flatMap((definition) => {
    const job = jobCatalog.find((candidate) => candidate.name === definition.name);
    return job && $(`job-completed-${job.jobId}`)?.checked ? [job.jobId] : [];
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
  return Math.round(main.attackOverride * amountPercent / 100);
}

function renderJobCompletionSummary(completedJobIds, config, currentHpPercent = 100) {
  const selectedJob = catalogJob(config.protagonist.jobId);
  const result = calculateJobCompletionBonuses(
    completedJobIds, jobCatalog, selectedJob, currentMainWeaponKindCode(config), currentHpPercent,
  );
  const labels = {
    attack: "攻撃力", hp: "HP", da: "DA率", ta: "TA率", normalAttackDamage: "通常攻撃与ダメージ",
    damageCap: "ダメージ上限", abilityDamage: "アビリティダメージ", abilityDamageCap: "アビリティダメージ上限",
    defense: "防御力", healing: "回復力", healingCap: "回復上限", debuffSuccess: "弱体成功率",
    debuffResistance: "弱体耐性", dodge: "回避率", overdriveSuppression: "OD抑制",
    overdriveDamageReduction: "OD中被ダメ軽減", normalAttackChargeGain: "通常攻撃時奥義ゲージ上昇量",
    mainWeaponAttack: "メイン武器攻撃力",
  };
  const summary = $("job-completion-summary");
  summary.replaceChildren();
  const connectedKeys = new Set(["attack", "hp", "defense", "da", "ta", "normalAttackDamage", "abilityDamage", "abilityDamageCap", "mainWeaponAttack"]);
  for (const [key, amount] of Object.entries(result.totals)) {
    const chip = document.createElement("span");
    chip.className = connectedKeys.has(key) ? "connected" : "pending";
    chip.title = connectedKeys.has(key) ? "計算へ反映" : "集計のみ（計算未接続）";
    chip.textContent = `${labels[key] ?? key} +${numberFormat.format(amount)}${key === "normalAttackChargeGain" ? "" : "%"}`;
    summary.append(chip);
  }
  if (result.inactiveConditionalEffects.length > 0) {
    const note = document.createElement("small");
    note.textContent = `条件付き効果 ${result.inactiveConditionalEffects.length}件は現在の編成では対象外です`;
    summary.append(note);
  }
  $("job-completion-count").textContent = `${result.selectedJobIds.length} / ${JOB_COMPLETION_BONUS_DEFINITIONS.length}ジョブ`;
  return result;
}

function renderJobCompletionEditor(value) {
  const completedIds = new Set(normalizeCompletedJobIds(value, jobCatalog));
  const jobByName = new Map(jobCatalog.map((job) => [job.name, job]));
  const groups = new Map(jobClassOrder.map((tier) => [tier, []]));
  for (const definition of JOB_COMPLETION_BONUS_DEFINITIONS) {
    const job = jobByName.get(definition.name);
    if (job) groups.get(job.classTier)?.push({ definition, job });
  }
  const editor = $("job-completion-editor");
  editor.replaceChildren();
  for (const tier of jobClassOrder) {
    const entries = groups.get(tier) ?? [];
    if (entries.length === 0) continue;
    const group = document.createElement("details");
    group.className = "job-completion-group";
    const heading = document.createElement("summary");
    heading.textContent = `${tier}（${entries.filter(({ job }) => completedIds.has(job.jobId)).length} / ${entries.length}）`;
    const list = document.createElement("div");
    list.className = "job-completion-list";
    for (const { definition, job } of entries) {
      const row = document.createElement("label");
      row.className = "job-completion-row";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.id = `job-completed-${job.jobId}`;
      input.checked = completedIds.has(job.jobId);
      const copy = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = definition.name;
      const description = document.createElement("small");
      description.textContent = definition.description;
      copy.append(name, description);
      row.append(input, copy);
      list.append(row);
    }
    group.append(heading, list);
    editor.append(group);
  }
  renderJobCompletionSummary([...completedIds], readDeckConfig());
}

function readDeckConfig() {
  return JSON.parse(deckField.value);
}

function writeDeckConfig(config) {
  config.characters.sort((left, right) => left.slot - right.slot);
  config.weapons.sort((left, right) => left.slot - right.slot);
  const summonPositionOrder = { main: 0, grid: 1, sub: 2 };
  config.summons.sort((left, right) =>
    summonPositionOrder[left.position] - summonPositionOrder[right.position] || left.slot - right.slot,
  );
  deckField.value = JSON.stringify(config, null, 2);
}

function setPersistenceStatus(message, isError = false) {
  const status = $("persistence-status");
  status.textContent = message;
  status.classList.toggle("error-text", isError);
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
    // Keep the latest valid state while the JSON editor or a number field is temporarily invalid.
    if (message !== undefined) {
      setPersistenceStatus(error instanceof Error ? error.message : "端末への保存に失敗しました", true);
    }
  }
}

function resetFormation() {
  if (!window.confirm("現在の編成をデフォルトへ戻しますか？\n個別環境・名前付き保存・戦闘条件は削除されません。")) return;
  try {
    const currentRequest = buildRequest();
    applyFormationToForm(createCalculatorFormation({
      ...currentRequest,
      deckConfig: structuredClone(DEFAULT_CALCULATOR_DECK),
      supportSummon: undefined,
    }));
    selectProfile("");
    persistCurrentState("デフォルト編成にリセットしました");
    setProfileStatus("名前付き編成は保持されています");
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

function setProfileStatus(message, isError = false) {
  const status = $("profile-status");
  status.textContent = message;
  status.classList.toggle("error-text", isError);
}

function selectedProfile() {
  return savedProfiles.find((profile) => profile.id === selectedProfileId);
}

function renderProfileOptions(message) {
  const select = $("profile-select");
  select.replaceChildren(new Option("新しい保存枠", ""));
  for (const profile of savedProfiles) {
    select.append(new Option(profile.name, profile.id));
  }
  if (selectedProfile()) select.value = selectedProfileId;
  else selectedProfileId = "";
  $("load-profile").disabled = selectedProfileId === "";
  $("rename-profile").disabled = selectedProfileId === "";
  $("delete-profile").disabled = selectedProfileId === "";
  $("save-profile").textContent = selectedProfileId === "" ? "新規保存" : "上書き保存";
  if (message !== undefined) setProfileStatus(message);
  else setProfileStatus(`保存済み ${savedProfiles.length}件`);
}

function selectProfile(profileId, { clearName = true } = {}) {
  selectedProfileId = savedProfiles.some((profile) => profile.id === profileId) ? profileId : "";
  const profile = selectedProfile();
  if (profile) $("profile-name").value = profile.name;
  else if (clearName) $("profile-name").value = "";
  renderProfileOptions();
}

function restoreNamedProfiles() {
  const serialized = localStorage.getItem(CALCULATOR_PROFILES_STORAGE_KEY);
  if (serialized === null) {
    renderProfileOptions();
    return;
  }
  try {
    savedProfiles = parseCalculatorProfiles(serialized);
    renderProfileOptions();
  } catch {
    localStorage.removeItem(CALCULATOR_PROFILES_STORAGE_KEY);
    savedProfiles = [];
    renderProfileOptions();
    setProfileStatus("名前付き保存を復元できませんでした", true);
  }
}

function persistNamedProfiles() {
  localStorage.setItem(CALCULATOR_PROFILES_STORAGE_KEY, serializeCalculatorProfiles(savedProfiles));
}

function createProfileId() {
  return globalThis.crypto?.randomUUID?.() ?? `profile-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function saveNamedProfile() {
  const name = $("profile-name").value.trim();
  if (name === "") {
    setProfileStatus("保存名を入力してください", true);
    $("profile-name").focus();
    return;
  }
  const duplicate = savedProfiles.find((profile) => profile.name === name && profile.id !== selectedProfileId);
  if (duplicate) {
    setProfileStatus("同じ保存名があります。一覧から選んで上書きしてください", true);
    return;
  }
  try {
    const id = selectedProfileId || createProfileId();
    savedProfiles = upsertCalculatorProfile(savedProfiles, {
      id,
      name,
      updatedAt: new Date().toISOString(),
      formation: createCalculatorFormation(buildRequest()),
    });
    selectedProfileId = id;
    persistNamedProfiles();
    persistCurrentState();
    renderProfileOptions(`「${name}」を保存しました`);
  } catch (error) {
    setProfileStatus(error instanceof Error ? error.message : "名前付き保存に失敗しました", true);
  }
}

function renameNamedProfile() {
  const profile = selectedProfile();
  if (!profile) return;
  const name = $("profile-name").value.trim();
  if (name === "") {
    setProfileStatus("新しい保存名を入力してください", true);
    $("profile-name").focus();
    return;
  }
  const duplicate = savedProfiles.find((candidate) => candidate.name === name && candidate.id !== profile.id);
  if (duplicate) {
    setProfileStatus("同じ保存名があります", true);
    return;
  }
  try {
    savedProfiles = upsertCalculatorProfile(savedProfiles, {
      ...profile,
      name,
      updatedAt: new Date().toISOString(),
    });
    persistNamedProfiles();
    renderProfileOptions(`「${name}」へ名前を変更しました`);
  } catch (error) {
    setProfileStatus(error instanceof Error ? error.message : "名前を変更できませんでした", true);
  }
}

function deleteNamedProfile() {
  const profile = selectedProfile();
  if (!profile) return;
  if (!window.confirm(`保存済み編成「${profile.name}」を削除しますか？\nこの操作は元に戻せません。`)) return;
  try {
    savedProfiles = removeCalculatorProfile(savedProfiles, profile.id);
    selectedProfileId = "";
    $("profile-name").value = "";
    persistNamedProfiles();
    renderProfileOptions(`「${profile.name}」を削除しました`);
  } catch (error) {
    setProfileStatus(error instanceof Error ? error.message : "保存済み編成を削除できませんでした", true);
  }
}

async function loadNamedProfile() {
  const profile = selectedProfile();
  if (!profile) return;
  try {
    applyFormationToForm(profile.formation);
    persistCurrentState(`「${profile.name}」を現在の編成にしました`);
    await calculate();
    setProfileStatus(`「${profile.name}」を読み込みました`);
  } catch (error) {
    setProfileStatus(error instanceof Error ? error.message : "名前付き保存を読み込めませんでした", true);
  }
}

function createText(className, text) {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function createJobArt(className, job) {
  const art = document.createElement("span");
  art.className = className;
  art.append(createText("job-art-fallback", "◆"));
  if (!job?.imageUrl) return art;

  const image = document.createElement("img");
  image.className = "job-thumbnail";
  image.src = job.imageUrl;
  image.alt = `${job.name}のジョブ画像`;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("load", () => art.classList.add("image-loaded"));
  image.addEventListener("error", () => image.remove());
  art.append(image);
  return art;
}

function createEquipmentArt(className, equipment, fallback, altText) {
  const art = document.createElement("span");
  art.className = className;
  art.append(createText("weapon-symbol equipment-art-fallback", fallback));
  if (!equipment?.imageUrl) return art;

  const image = document.createElement("img");
  image.className = "equipment-thumbnail";
  image.src = equipment.imageUrl;
  image.alt = altText;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("load", () => art.classList.add("image-loaded"));
  image.addEventListener("error", () => image.remove());
  art.append(image);
  return art;
}

function updateEquipmentPlusMark(equipment, nextPlusMark) {
  const previousPlusMark = equipment.plusMark ?? 0;
  const difference = nextPlusMark - previousPlusMark;
  equipment.plusMark = nextPlusMark;
  if (equipment.attackOverride != null) {
    equipment.attackOverride += difference * equipmentPlusBonus.attackPerMark;
  }
  if (equipment.hpOverride != null) {
    equipment.hpOverride += difference * equipmentPlusBonus.hpPerMark;
  }
}

function createEquipmentPlusField(equipment, name, findCurrentEquipment, onUpdated) {
  const label = document.createElement("label");
  label.textContent = "+";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = String(equipmentPlusBonus.maximum);
  input.step = "1";
  input.value = String(equipment.plusMark ?? 0);
  input.setAttribute("aria-label", `${name}のプラスボーナス`);
  input.addEventListener("input", () => {
    const value = Number(input.value);
    const isValid = Number.isInteger(value) && value >= 0 && value <= equipmentPlusBonus.maximum;
    input.setCustomValidity(isValid ? "" : `0〜${equipmentPlusBonus.maximum}の整数を入力してください`);
    if (!isValid) return;
    const config = readDeckConfig();
    const currentEquipment = findCurrentEquipment(config);
    if (!currentEquipment) return;
    const previousEquipment = { ...currentEquipment };
    updateEquipmentPlusMark(currentEquipment, value);
    writeDeckConfig(config);
    onUpdated(currentEquipment, config, previousEquipment);
    void calculate();
  });
  label.append(input);
  return label;
}

function openEquipmentStrengthening({ kind, name, slotLabel, controls }) {
  const dialog = $("equipment-strengthening");
  $("equipment-strengthening-title").textContent = `${name}のパラメータ設定`;
  $("equipment-strengthening-help").textContent = kind === "weapon"
    ? `${slotLabel}。上限解放段階に応じて武器LvとSLvの上限が連動します。変更はすぐ計算へ反映されます。`
    : `${slotLabel}。収集済みの境界Lvと＋値を変更できます。サブ加護枠のHP・ATKは計算へ加算しません。`;
  $("equipment-strengthening-fields").replaceChildren(controls);
  if (!dialog.open) dialog.showModal();
  controls.querySelector("input:not(:disabled), select:not(:disabled)")?.focus();
}

function catalogJob(jobId) {
  return jobCatalog.find((job) => job.jobId === jobId);
}

function createJobLevelField(config, job, key, label, maximum, minimum = 0) {
  const field = document.createElement("label");
  field.textContent = label;
  const input = document.createElement("input");
  input.type = "number";
  input.min = String(minimum);
  input.max = String(maximum);
  input.step = "1";
  input.value = String(config.protagonist[key] ?? minimum);
  input.disabled = maximum === 0;
  input.setAttribute("aria-label", `${label}を変更`);
  input.addEventListener("change", () => {
    const value = Number(input.value);
    const valid = input.value !== "" && Number.isInteger(value) && value >= minimum && value <= maximum;
    input.setCustomValidity(valid ? "" : `${minimum}〜${maximum}の整数を入力してください`);
    if (!valid) { input.reportValidity(); return; }
    config.protagonist[key] = value;
    normalizeJobGrowthLevels(config.protagonist, job);
    const reconciled = reconcileAbilitySelection(config.protagonist, job?.abilities);
    config.protagonist.abilityIds = reconciled.selected;
    if (reconciled.removed.length) setPersistenceStatus("育成段階の変更で装備条件を満たさなくなったアビリティを外しました");
    writeDeckConfig(config);
    renderJobEditor(config);
    $("protagonist-strengthening-fields").querySelector(`[aria-label="${label}を変更"]`)?.focus();
    void calculate();
  });
  field.append(input);
  return field;
}

function jobGrowthStageSummary(label, totals) {
  const values = [
    totals.attack > 0 ? `ATK +${numberFormat.format(totals.attack)}` : "",
    totals.hp > 0 ? `HP +${numberFormat.format(totals.hp)}` : "",
    totals.doubleAttackRatePercent > 0 ? `DA +${totals.doubleAttackRatePercent}%` : "",
    totals.tripleAttackRatePercent > 0 ? `TA +${totals.tripleAttackRatePercent}%` : "",
    totals.defensePercent > 0 ? `防御 +${totals.defensePercent}%` : "",
  ].filter(Boolean);
  return values.length > 0 ? `${label}: ${values.join(" / ")}` : "";
}

function configuredOtherLimitBonusCount(protagonist) {
  const visibleCategoryKeys = new Set(PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES.map(({ key }) => key));
  return PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS
    .filter(({ id, category }) => visibleCategoryKeys.has(category)
      && (protagonist.otherLimitBonusLevels?.[id] ?? 0) > 0).length;
}

const LIMIT_BONUS_STATUS_LABELS = Object.freeze({
  connected: "計算接続済み",
  mixed: "一部計算接続",
  unconnected: "入力・保存のみ",
});
const PROTAGONIST_LIMIT_BONUS_GROUP_ORDER = Object.freeze([
  "base-stats",
  "proficiency",
  "element-attack",
  "multiattack",
  "damage-multiplier",
  "damage-cap",
  "critical",
  "defense-evasion",
  "healing",
  "element-reduction",
  "debuff",
  "special",
]);

function createLimitBonusGroup({ key, label, icon, fields, configuredCount, status, defaultOpen = false }) {
  const group = document.createElement("details");
  group.className = `limit-bonus-group ${status}`;
  group.dataset.limitBonusGroup = key;
  group.open = defaultOpen || configuredCount > 0;
  const summary = document.createElement("summary");
  const iconElement = createText("limit-bonus-group-icon", icon);
  iconElement.setAttribute("aria-hidden", "true");
  const title = createText("limit-bonus-group-title", label);
  const count = createText("limit-bonus-group-count", `${configuredCount}/${fields.length}`);
  const statusBadge = createText(
    `limit-bonus-status ${status}`,
    LIMIT_BONUS_STATUS_LABELS[status],
  );
  summary.append(iconElement, title, count, statusBadge);
  const grid = document.createElement("div");
  grid.className = "limit-bonus-grid";
  grid.append(...fields);
  group.append(summary, grid);
  return group;
}

function createConnectedLimitBonusField(config, groupKey, [key, kind, name, unit]) {
  const field = document.createElement("label");
  field.className = "limit-bonus-field";
  field.textContent = name;
  const select = document.createElement("select");
  select.setAttribute("aria-label", name);
  PROTAGONIST_LIMIT_BONUS_VALUES[kind].forEach((amount, level) => {
    const option = document.createElement("option");
    option.value = String(level);
    option.textContent = `★${level}（+${numberFormat.format(amount)}${unit}）`;
    select.append(option);
  });
  select.value = String(config.protagonist[key] ?? 0);
  select.addEventListener("change", () => {
    const current = readDeckConfig();
    current.protagonist[key] = Number(select.value);
    writeDeckConfig(current);
    renderJobEditor(current);
    const replacement = $("protagonist-strengthening-fields").querySelector(`[aria-label="${name}"]`);
    replacement?.closest(`[data-limit-bonus-group="${groupKey}"]`)?.setAttribute("open", "");
    replacement?.focus();
    void calculate();
  });
  field.append(select);
  return field;
}

function createOtherLimitBonusField(config, definition) {
  const field = document.createElement("label");
  field.className = "other-limit-bonus-field";
  const heading = document.createElement("span");
  heading.className = "other-limit-bonus-label";
  heading.textContent = definition.label;
  const meta = document.createElement("span");
  meta.className = "other-limit-bonus-meta";
  meta.textContent = `ID ${definition.id}・${definition.requiredRank === 1 ? "初期解放" : `Rank ${definition.requiredRank}`}`;
  if (definition.connectionScope) meta.textContent += `・${definition.connectionScope}`;
  const select = document.createElement("select");
  const connectionLabel = definition.connected ? "計算接続済み" : "計算未接続";
  select.setAttribute("aria-label", `${definition.label}（${connectionLabel}）`);
  definition.values.forEach((amount, level) => {
    const option = document.createElement("option");
    option.value = String(level);
    option.textContent = `★${level}（+${numberFormat.format(amount)}${definition.unit}）`;
    select.append(option);
  });
  select.value = String(config.protagonist.otherLimitBonusLevels?.[definition.id] ?? 0);
  select.addEventListener("change", () => {
    const current = readDeckConfig();
    const levels = { ...(current.protagonist.otherLimitBonusLevels ?? {}) };
    const level = Number(select.value);
    if (level === 0) delete levels[definition.id];
    else levels[definition.id] = level;
    if (Object.keys(levels).length === 0) delete current.protagonist.otherLimitBonusLevels;
    else current.protagonist.otherLimitBonusLevels = levels;
    writeDeckConfig(current);
    persistCurrentState(definition.connected
      ? "その他LBをこの端末に自動保存し、計算へ反映しました"
      : "その他LBをこの端末に自動保存済み（計算未接続）");
    renderJobEditor(current);
    const replacement = $("protagonist-strengthening-fields")
      .querySelector(`[aria-label="${definition.label}（${connectionLabel}）"]`);
    replacement?.closest(`[data-limit-bonus-group="${definition.category}"]`)?.setAttribute("open", "");
    replacement?.focus();
    if (definition.connected) void calculate();
  });
  field.append(heading, meta, select);
  return field;
}

function createOtherLimitBonusGroup(config, category) {
  const definitions = PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS
    .filter((definition) => definition.category === category.key);
  const configuredCount = definitions
    .filter(({ id }) => (config.protagonist.otherLimitBonusLevels?.[id] ?? 0) > 0).length;
  return createLimitBonusGroup({
    key: category.key,
    label: category.label,
    icon: category.icon,
    fields: definitions.map((definition) => createOtherLimitBonusField(config, definition)),
    configuredCount,
    status: definitions.every(({ connected }) => connected)
      ? "connected"
      : definitions.some(({ connected }) => connected) ? "mixed" : "unconnected",
  });
}

function renderJobEditor(config) {
  const jobId = config.protagonist.jobId;
  const job = jobId ? catalogJob(jobId) : undefined;
  const protagonistElement = elementMeta[config.protagonist.elementCode];
  const card = document.createElement("article");
  card.className = `job-card ${jobId ? "occupied" : "empty"}`;
  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "job-choice";
  choice.addEventListener("click", openJobPicker);
  card.addEventListener("contextmenu", (event) => {
    if (!jobId) return;
    event.preventDefault();
    $("protagonist-strengthening").showModal();
  });
  choice.setAttribute("aria-label", "主人公ジョブを選択");
  const icon = jobId && job
    ? createJobArt("job-symbol", job)
    : createText("job-symbol", jobId ? "◆" : "+");
  const details = document.createElement("span");
  details.className = "job-details";
  const heading = document.createElement("span");
  heading.className = "job-heading-row";
  const elementChip = createText(
    `protagonist-element-chip ${protagonistElement?.className ?? "unknown"}`,
    protagonistElement ? `${protagonistElement.name}属性` : "属性不明",
  );
  elementChip.setAttribute(
    "aria-label",
    `現在の主人公属性: ${protagonistElement?.name ?? "不明"}`,
  );
  heading.append(
    createText("job-name", job?.name ?? config.protagonist.jobNameHint ?? (jobId ? `ジョブ ${jobId}` : "ジョブを選択")),
    elementChip,
  );
  details.append(
    heading,
    createText(
      "job-meta",
      job
        ? `${job.classTier}・得意武器 ${job.weaponKinds.map((weapon) => weapon.name).join(" / ")}`
        : jobId
          ? "未登録ジョブ"
          : "主人公のジョブを設定",
    ),
  );
  choice.append(icon, details);
  card.append(choice);
  card.append(createProtagonistAbilitySummary(config.protagonist, job?.abilities, (slot, index) => {
    const dialog = $("protagonist-ability-dialog");
    dialog.onclose = () => {
      const summary = document.querySelector(".protagonist-ability-summary");
      const target = index === undefined ? summary?.querySelector(".ability-summary-heading button")
        : summary?.querySelector('[data-ability-index="' + index + '"]');
      target?.focus();
    };
    if (!dialog.open) dialog.showModal();
    if (slot !== undefined) $("protagonist-ability-fields").querySelector('[data-ability-slot="' + slot + '"]')?.focus();
  }));
  $("protagonist-ability-fields").replaceChildren(createProtagonistAbilityEditor(config.protagonist, job?.abilities, (abilityIds, slot) => {
    const current = readDeckConfig();
    current.protagonist.abilityIds = abilityIds;
    writeDeckConfig(current);
    persistCurrentState("主人公アビリティをこの端末に自動保存しました");
    renderJobEditor(current);
    $("protagonist-ability-fields").querySelector('[data-ability-slot="' + slot + '"]')?.focus();
    void calculate();
  }));
  if (jobId) {
    normalizeJobGrowthLevels(config.protagonist, job);
    const controls = document.createElement("div");
    controls.className = "job-level-controls";
    const growthSection = document.createElement("section");
    growthSection.className = "job-growth-section";
    const growthHeading = document.createElement("h3");
    const growthIcon = createText("limit-bonus-group-icon", "🧭");
    growthIcon.setAttribute("aria-hidden", "true");
    growthHeading.append(growthIcon, document.createTextNode("ジョブ育成"));
    const growthFields = document.createElement("div");
    growthFields.className = "job-growth-fields";
    growthFields.append(
      createJobLevelField(config, job, "jobLevel", "ジョブLv", job?.maximumJobLevel ?? 20, 1),
      createJobLevelField(config, job, "masterLevel", "マスターレベル（ML）", job?.maximumMasterLevel ?? 0, job?.maximumMasterLevel ? 1 : 0),
      createJobLevelField(config, job, "perfectionProofLevel", "極致の証", job?.maximumPerfectionProofLevel ?? 0),
    );
    growthSection.append(growthHeading, growthFields);
    controls.append(growthSection);
    const currentElementAttackLimitBonuses = PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS
      .filter((definition) => definition.elementCode === config.protagonist.elementCode);
    if (config.protagonist.hp2LimitBonusLevel === undefined
      && config.protagonist.otherLimitBonusLevels?.["103"] !== undefined) {
      config.protagonist.hp2LimitBonusLevel = config.protagonist.otherLimitBonusLevels["103"];
      delete config.protagonist.otherLimitBonusLevels["103"];
      if (Object.keys(config.protagonist.otherLimitBonusLevels).length === 0) {
        delete config.protagonist.otherLimitBonusLevels;
      }
    }
    const connectedGroups = [
      {
        key: "base-stats", label: "基礎ステータス", icon: "💪", defaultOpen: true,
        definitions: [
          ["attackLimitBonusLevel", "attack", "攻撃力LB", ""],
          ["hpLimitBonusLevel", "hp", "HP LB", ""],
          ["hp2LimitBonusLevel", "hp", "HP II", ""],
          ...PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS
            .map(({ fieldKey, label }) => [fieldKey, "hp", label, ""]),
        ],
      },
      {
        key: "critical", label: "クリティカル", icon: "✦",
        definitions: PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS
          .map(({ fieldKey, label }) => [fieldKey, "critical", label, "%"]),
      },
      {
        key: "proficiency", label: "得意武器攻撃", icon: "⚔️",
        definitions: PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS
          .map(({ fieldKey, label }) => [fieldKey, "proficiencyAttack", label, "%"]),
      },
      {
        key: "multiattack", label: "連続攻撃", icon: "🔁",
        definitions: PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS
          .map(({ fieldKey, label }) => [fieldKey, "multiattack", label, "%"]),
      },
      {
        key: "element-attack",
        label: "属性攻撃",
        icon: "🌈",
        definitions: PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS
          .map(({ fieldKey, label }) => [fieldKey, "elementAttack", label, "%"]),
      },
    ];
    const limitBonusHeading = document.createElement("div");
    limitBonusHeading.className = "limit-bonus-heading";
    limitBonusHeading.append(
      createText("limit-bonus-heading-icon", "★"),
      createText("limit-bonus-heading-title", "リミットボーナス"),
      createText("limit-bonus-heading-note", "グループを開いて★段階を設定"),
    );
    controls.append(limitBonusHeading);
    const connectedGroupsByKey = new Map(connectedGroups.map((group) => [group.key, group]));
    const otherCategoriesByKey = new Map(
      PROTAGONIST_OTHER_LIMIT_BONUS_CATEGORIES.map((category) => [category.key, category]),
    );
    for (const groupKey of PROTAGONIST_LIMIT_BONUS_GROUP_ORDER) {
      const group = connectedGroupsByKey.get(groupKey);
      if (group) {
        const connectedConfiguredCount = group.definitions
          .filter(([key]) => (config.protagonist[key] ?? 0) > 0).length;
        const otherConfiguredCount = (group.otherDefinitions ?? [])
          .filter(({ id }) => (config.protagonist.otherLimitBonusLevels?.[id] ?? 0) > 0).length;
        controls.append(createLimitBonusGroup({
          ...group,
          configuredCount: connectedConfiguredCount + otherConfiguredCount,
          status: group.status ?? "connected",
          fields: [
            ...group.definitions.map((definition) =>
              createConnectedLimitBonusField(config, group.key, definition)),
            ...(group.otherDefinitions ?? []).map((definition) =>
              createOtherLimitBonusField(config, definition)),
          ],
        }));
        continue;
      }
      const category = otherCategoriesByKey.get(groupKey);
      if (category) controls.append(createOtherLimitBonusGroup(config, category));
    }
    const growth = calculateJobGrowthBonuses(job, config.protagonist);
    const summaryText = [
      jobGrowthStageSummary("Lv", growth.jobLevel),
      jobGrowthStageSummary("ML", growth.masterLevel),
      jobGrowthStageSummary("極致", growth.perfectionProof),
    ].filter(Boolean).join(" ｜ ");
    const summary = createText("job-growth-summary", summaryText || "現在の段階に計算対象ボーナスはありません");
    growthSection.append(summary);
    $("protagonist-strengthening-fields").replaceChildren(controls);
    $("protagonist-strengthening-title").textContent = `${job?.name ?? "主人公"}の強化設定`;
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "tonal-button";
    edit.textContent = "強化設定";
    edit.addEventListener("click", () => $("protagonist-strengthening").showModal());
    const elementAttackSummary = currentElementAttackLimitBonuses.length === 0
      ? "属性攻撃LB —"
      : `${currentElementAttackLimitBonuses[0].elementName}攻撃LB ★${currentElementAttackLimitBonuses.map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0).join("/")}`;
    const proficiency1Summary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS
      .filter(({ target }) => target === "first")
      .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
      .join("/");
    const proficiencyBothSummary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS
      .filter(({ target }) => target === "both")
      .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
      .join("/");
    const proficiency2Summary = PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS
      .filter(({ target }) => target === "second")
      .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
      .join("/");
    const multiattackSummary = ["double", "triple"].map((kind) => {
      const abbreviation = kind === "double" ? "DA" : "TA";
      const levels = PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS
        .filter((definition) => definition.kind === kind)
        .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
        .join("/");
      return `${abbreviation} LB ★${levels}`;
    }).join("・");
    const partyHpSummary = PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS
      .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
      .join("/");
    const criticalSummary = PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS
      .map(({ fieldKey }) => config.protagonist[fieldKey] ?? 0)
      .join("/");
    const otherLimitBonusSummary = configuredOtherLimitBonusCount(config.protagonist);
    card.append(edit, createText("job-growth-summary", `Lv ${config.protagonist.jobLevel ?? "—"} / ML ${config.protagonist.masterLevel ?? 0} / 極致 ${config.protagonist.perfectionProofLevel ?? 0} / 攻撃LB ★${config.protagonist.attackLimitBonusLevel ?? 0} / HP LB ★${config.protagonist.hpLimitBonusLevel ?? 0}/${config.protagonist.hp2LimitBonusLevel ?? 0} / 全体HP LB ★${partyHpSummary} / クリLB ★${criticalSummary} / 得意1 ★${proficiency1Summary}・得意2 ★${proficiency2Summary}・1・2 ★${proficiencyBothSummary} / ${multiattackSummary} / ${elementAttackSummary} / その他LB ${otherLimitBonusSummary}項目`));
  } else {
    $("protagonist-strengthening-fields").replaceChildren();
    if ($("protagonist-strengthening").open) $("protagonist-strengthening").close();
  }
  $("job-editor").replaceChildren(card);
}

function renderJobResults(query = "") {
  const matches = filterAndSortJobs(jobCatalog, query, selectedJobClassTier);
  const results = $("job-results");
  results.replaceChildren();
  for (const job of matches) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-weapon-card catalog-job-card";
    button.addEventListener("click", () => selectJob(job));
    const icon = createJobArt("catalog-art job-catalog-art", job);
    const details = document.createElement("span");
    details.className = "catalog-weapon-details";
    details.append(
      createText("catalog-weapon-name", job.name),
      createText("catalog-weapon-meta", `${job.nameEn} ・ ${job.jobId}`),
      createText("catalog-skill-list", `${job.classTier} ・ ${job.weaponKinds.map((weapon) => weapon.name).join(" / ")}`),
    );
    const status = createText(`verification-chip ${job.verificationStatus === "検証済み" ? "verified" : "draft"}`, job.verificationStatus);
    button.append(icon, details, status);
    results.append(button);
  }
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "picker-empty";
    empty.textContent = "一致するジョブがありません。未登録ジョブはJSONから指定できます。";
    results.append(empty);
  }
  $("job-catalog-count").textContent = `${matches.length} / ${jobCatalog.length}件`;
}

function renderJobClassFilters() {
  const availableClasses = new Set(jobCatalog.map((job) => job.classTier));
  const container = $("job-class-filters");
  container.replaceChildren();
  for (const classTier of JOB_CLASS_FILTER_ORDER.filter((name) => availableClasses.has(name))) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "job-class-filter";
    button.textContent = classTier;
    button.setAttribute("aria-pressed", String(selectedJobClassTier === classTier));
    button.addEventListener("click", () => {
      selectedJobClassTier = selectedJobClassTier === classTier ? "" : classTier;
      renderJobClassFilters();
      renderJobResults($("job-search").value);
    });
    container.append(button);
  }
  $("job-class-filter-status").textContent = selectedJobClassTier === ""
    ? "すべてのクラスを表示"
    : `選択中: ${selectedJobClassTier}`;
}

function openJobPicker() {
  $("job-search").value = "";
  selectedJobClassTier = "";
  $("remove-job").disabled = !readDeckConfig().protagonist.jobId;
  renderJobClassFilters();
  renderJobResults();
  $("job-picker").showModal();
  $("job-search").focus();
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
  renderWeaponEditor();
  $("job-picker").close();
  void calculate();
}

function removeSelectedJob() {
  const config = readDeckConfig();
  delete config.protagonist.jobId;
  config.protagonist.abilityIds = [];
  delete config.protagonist.jobNameHint;
  delete config.protagonist.jobLevel;
  delete config.protagonist.masterLevel;
  delete config.protagonist.perfectionProofLevel;
  delete config.protagonist.baseDoubleAttackRate;
  delete config.protagonist.baseTripleAttackRate;
  writeDeckConfig(config);
  renderWeaponEditor();
  $("job-picker").close();
  void calculate();
}

function catalogCharacter(characterId) {
  return characterCatalog.find((character) => character.characterId === characterId)
    ?? characterCatalog.find((character) => character.masterId === characterId && (character.styleId ?? 1) === 1);
}

function characterForSlot(config, slot) {
  return config.characters.find((character) => character.slot === slot);
}

function createCharacterNumberField(config, character, key, label, options = {}) {
  const field = document.createElement("label");
  field.textContent = label;
  const input = document.createElement("input");
  input.type = "number";
  input.min = String(options.minimum ?? 0);
  input.max = String(options.maximum ?? 999999);
  input.step = "1";
  input.placeholder = "—";
  input.value = character[key] == null ? "" : String(character[key]);
  input.dataset.characterField = key;
  if (["hpOverride", "attackOverride"].includes(key) && character.displayedStatMode === "auto") {
    input.readOnly = true;
    input.title = "装備とキャラ強化から自動算出。直接入力する場合は計算方法を切り替えてください";
  }
  input.setAttribute("aria-label", `${character.nameHint ?? character.characterId}の${label}`);
  input.addEventListener("change", () => {
    const value = Number(input.value);
    const latest = readDeckConfig();
    const current = characterForSlot(latest, character.slot);
    if (!current) return;
    if (input.value === "") delete current[key];
    else if (Number.isInteger(value) && value >= Number(input.min) && value <= Number(input.max)) current[key] = value;
    else return;
    writeDeckConfig(latest);
    updateCharacterStatDisplays(latest);
    void calculate();
  });
  field.append(input);
  return field;
}

function createCharacterPlusField(config, character) {
  const field = document.createElement("label");
  field.textContent = "+";
  const input = document.createElement("input");
  input.type = "number";
  input.min = "0";
  input.max = String(characterPlusBonus.maximum);
  input.step = "1";
  input.value = String(character.plusMark ?? 0);
  input.setAttribute("aria-label", `${character.nameHint ?? character.characterId}のプラスボーナス`);
  input.addEventListener("change", () => {
    const value = Number(input.value);
    if (!Number.isInteger(value) || value < 0 || value > characterPlusBonus.maximum) return;
    const latest = readDeckConfig();
    const current = characterForSlot(latest, character.slot);
    if (!current) return;
    const difference = value - (current.plusMark ?? 0);
    current.plusMark = value;
    if (current.attackOverride != null) current.attackOverride += difference * characterPlusBonus.attackPerMark;
    if (current.hpOverride != null) current.hpOverride += difference * characterPlusBonus.hpPerMark;
    writeDeckConfig(latest);
    renderCharacterEditor(latest);
    updateCharacterStatDisplays(latest);
    void calculate();
  });
  field.append(input);
  return field;
}

function createCharacterSlot(config, slot) {
  const character = characterForSlot(config, slot);
  const master = character ? catalogCharacter(character.characterId) : undefined;
  const element = master ? elementMeta[master.elementCode] : undefined;
  const article = document.createElement("article");
  article.className = `character-slot ${character ? "occupied" : "empty"}`;
  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "character-choice";
  choice.setAttribute("aria-label", `${slot <= 3 ? `前衛${slot}` : `サブ${slot - 3}`}のキャラクターを選択`);
  choice.addEventListener("click", () => openCharacterPicker(slot));
  const art = createEquipmentArt(`character-art ${element?.className ?? "unknown"}`, master,
    character ? "♟" : "+", `${master?.name ?? character?.nameHint ?? "キャラクター"}のキャラクター画像`);
  art.append(
    createText("slot-badge", slot <= 3 ? `FRONT ${slot}` : `SUB ${slot - 3}`),
    createText("rarity-badge", master?.rarity ?? "—"),
  );
  const info = document.createElement("span");
  info.className = "character-slot-info";
  info.append(
    createText("character-slot-name", character ? (master?.name ?? character.nameHint ?? character.characterId) : "キャラクターを選択"),
    createText("character-slot-meta", character ? `${element?.name ?? "属性不明"}・${master?.rarity ?? "未登録"}` : slot <= 3 ? `前衛 ${slot}` : `サブ ${slot - 3}`),
  );
  choice.append(art, info);
  article.append(choice);

  if (character) {
    const summary = document.createElement("p");
    summary.className = "character-parameter-summary";
    summary.dataset.characterSummarySlot = String(slot);
    summary.textContent = characterParameterSummary(character);
    article.append(summary);
    article.title = "右クリックでキャラクター情報を設定";
    article.addEventListener("contextmenu", event => {
      event.preventDefault();
      openCharacterStrengthening(slot);
    });
    choice.addEventListener("keydown", event => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
        event.preventDefault();
        openCharacterStrengthening(slot);
      }
    });
  }
  return article;
}

function characterParameterSummary(character) {
  return `Lv${character.level ?? "—"}・+${character.plusMark ?? 0}・${character.displayedStatMode === "auto" ? "自動算出" : "直接入力"}\nHP ${character.hpOverride == null ? "—" : numberFormat.format(character.hpOverride)} / ATK ${character.attackOverride == null ? "—" : numberFormat.format(character.attackOverride)}`;
}

function renderCharacterStrengtheningFields(slot) {
  const config = readDeckConfig(), character = characterForSlot(config, slot);
  if (!character) return;
  const controls = document.createElement("div");
  controls.className = "character-slot-controls";
  controls.append(
    createCharacterNumberField(config, character, "level", "Lv", { minimum: 1, maximum: 150 }),
    createCharacterPlusField(config, character),
    createCharacterNumberField(config, character, "hpOverride", "表示HP"),
    createCharacterNumberField(config, character, "attackOverride", "表示ATK"),
  );
  const methodLabel = document.createElement("label"); methodLabel.textContent = "HP・ATK計算 ";
  const method = document.createElement("select"); method.setAttribute("aria-label", `${character.nameHint ?? character.characterId}のHP・ATK計算`);
  for (const [value, label] of [["manual", "表示値を直接入力"], ["auto", "装備・強化から自動算出（Lv80・3キャラ）"]]) {
    const option = document.createElement("option"); option.value = value; option.textContent = label; method.append(option);
  }
  method.value = character.displayedStatMode ?? "manual";
  method.addEventListener("change", () => {
    const latest = readDeckConfig(), entry = characterForSlot(latest, slot);
    entry.displayedStatMode = method.value;
    if (method.value === "auto") { delete entry.attackOverride; delete entry.hpOverride; }
    writeDeckConfig(latest); renderCharacterEditor(latest); renderCharacterStrengtheningFields(slot);
    $("character-strengthening-fields").querySelector("select")?.focus();
    void calculate();
  });
  methodLabel.append(method); controls.append(methodLabel);
  $("character-strengthening-fields").replaceChildren(controls,
    ...(character.displayedStatMode === "auto" ? [createCharacterStatSettings(character)] : []));
}

function openCharacterStrengthening(slot) {
  const character = characterForSlot(readDeckConfig(), slot);
  if (!character) return;
  const dialog = $("character-strengthening");
  dialog.dataset.characterSlot = String(slot);
  $("character-strengthening-title").textContent = `${catalogCharacter(character.characterId)?.name ?? character.nameHint ?? character.characterId}のキャラクター情報`;
  renderCharacterStrengtheningFields(slot);
  if (!dialog.open) dialog.showModal();
  $("character-strengthening-fields").querySelector("input")?.focus();
  void calculate();
}

function createCharacterStatSettings(character) {
  const details = document.createElement("details"), summary = document.createElement("summary");
  details.className = "character-stat-settings";
  details.open = true;
  summary.textContent = "キャラ強化・ステータス内訳"; details.append(summary);
  const note = document.createElement("p"); note.className = "supporting-text";
  note.textContent = "未設定の強化は0として計算。指輪・アーティファクトの登録済み固定値も反映します。久遠の別枠攻撃は表示ATKへ重複加算しません。"; details.append(note);
  const ringValue = name => (character.mastery?.ring ?? []).filter(b => b.name === name && b.unit === "flat").reduce((sum, b) => sum + b.value, 0);
  const setRingValue = (c, name, value) => {
    c.mastery ??= { ring: [], earring: [] };
    const bonusId = (c.mastery.ring ?? []).find(b => b.name === name)?.bonusId ?? "10001";
    c.mastery.ring = [...(c.mastery.ring ?? []).filter(b => b.name !== name), { bonusId, name, value, unit: "flat" }];
  };
  const fields = [
    ["LB攻撃力合計", character.limitBonuses?.attackFlatBonus ?? 0, 10000, (c, v) => { (c.limitBonuses ??= {}).attackFlatBonus = v; }],
    ["LBHP合計", character.limitBonuses?.hpFlatBonus ?? 0, 10000, (c, v) => { (c.limitBonuses ??= {}).hpFlatBonus = v; }],
    ["指輪攻撃力", ringValue("攻撃力"), 10000, (c, v) => setRingValue(c, "攻撃力", v)],
    ["指輪HP", ringValue("HP"), 10000, (c, v) => setRingValue(c, "HP", v)],
    ["覚醒Lv", character.awakening?.level ?? 1, 10, (c, v) => { c.awakening = { formCode: c.awakening?.formCode ?? "1", level: v }; }],
  ];
  const fieldsGrid = document.createElement("div");
  fieldsGrid.className = "character-stat-fields";
  for (const [label, value, max, update] of fields) {
    const field = document.createElement("label"); field.textContent = label;
    const input = document.createElement("input"); input.type = "number"; input.min = label === "覚醒Lv" ? "1" : "0"; input.max = String(max); input.value = String(value);
    input.setAttribute("aria-label", `${character.nameHint ?? character.characterId}の${label}`);
    input.addEventListener("change", () => { if (!input.checkValidity() || input.value === "") return;
      const latest = readDeckConfig(); update(characterForSlot(latest, character.slot), Number(input.value)); writeDeckConfig(latest); void calculate(); });
    field.append(input); fieldsGrid.append(field);
  }
  const label = document.createElement("label"); label.textContent = "覚醒タイプ";
  const select = document.createElement("select"); select.setAttribute("aria-label", `${character.nameHint ?? character.characterId}の覚醒タイプ`);
  for (const [value, name] of [["1", "バランス"], ["2", "攻撃"], ["3", "防御"], ["4", "連続攻撃"]]) {
    const option = document.createElement("option"); option.value = value; option.textContent = name; select.append(option);
  }
  select.value = character.awakening?.formCode ?? "1";
  select.addEventListener("change", () => { const latest = readDeckConfig(), entry = characterForSlot(latest, character.slot);
    entry.awakening = { level: entry.awakening?.level ?? 1, formCode: select.value }; writeDeckConfig(latest); void calculate(); });
  label.append(select); fieldsGrid.append(label); details.append(fieldsGrid);
  const breakdown = document.createElement("p"); breakdown.className = "supporting-text"; breakdown.dataset.characterStatsSlot = String(character.slot); details.append(breakdown);
  const battleHp = document.createElement("p"); battleHp.className = "supporting-text"; battleHp.dataset.characterBattleHpSlot = String(character.slot);
  battleHp.textContent = "戦闘最大HPを計算中…"; details.append(battleHp);
  return details;
}

function applyCharacterStats(response) {
  const config = readDeckConfig();
  for (const stats of response.characterStats ?? []) {
    const character = characterForSlot(config, stats.slot);
    if (!character || character.displayedStatMode !== "auto") continue;
    for (const key of ["hp", "attack"]) {
      if (stats[key] === undefined) delete character[`${key}Override`]; else character[`${key}Override`] = stats[key];
    }
    const breakdown = document.querySelector(`[data-character-stats-slot="${stats.slot}"]`);
    if (breakdown) {
      const names = { base: "キャラ基礎", plus: "+", awakening: "覚醒", limitBonus: "LB", ring: "指輪", artifact: "アーティファクト", equipment: "装備", proficiency: "得意武器", partyLimitBonus: "主人公の全体HP LB" };
      breakdown.textContent = stats.breakdown ? ["attack", "hp"].map(key => `${key === "attack" ? "ATK" : "HP"}: ` + Object.entries(stats.breakdown[key]).map(([name, value]) => `${names[name]} ${value}`).join(" / ")).join("\n") : stats.issues.join("\n");
    }
  }
  writeDeckConfig(config);
  updateCharacterStatDisplays(config);
  for (const entry of response.battleHp?.characters ?? []) {
    const label = document.querySelector(`[data-character-battle-hp-slot="${entry.slot}"]`);
    if (!label) continue;
    const hp = entry.result;
    label.textContent = hp ? `戦闘最大HP（暫定）: ${numberFormat.format(hp.hp)}\n表示HP ${hp.baseHp} / 武器HP ${hp.weaponSkillHpPercent}%${hp.hpOverskillPercent === undefined ? "" : `（400%上限・オーバースキル ${hp.hpOverskillPercent}%）`}${hp.weaponHpReductionPercent ? ` / 武器HP減少 ${hp.effectiveWeaponHpReductionPercent}%（別乗算・要検証）` : ""} / 加護HP ${hp.summonAuraPercent}%${hp.summonHpReductionPercent ? `（減少 ${hp.summonHpReductionPercent}%を含む・要検証）` : ""} / 久遠 ${entry.perpetuityRingPercent}% / 御朱印帳 ${entry.divineStampBookPercent}%${entry.ringOfDeathHpPercent ? ` / リング・オブ・デス ${entry.ringOfDeathHpPercent}%（暫定）` : ""} / 固定加算 ${hp.summonAuraFlatHp ?? 0}` : "戦闘最大HP: 表示HPを設定してください";
  }
}

function updateCharacterStatDisplays(config) {
  for (const character of config.characters) {
    const summary = document.querySelector(`[data-character-summary-slot="${character.slot}"]`);
    if (summary) summary.textContent = characterParameterSummary(character);
    if ($("character-strengthening").dataset.characterSlot !== String(character.slot)) continue;
    for (const key of ["hpOverride", "attackOverride"]) {
      const input = $("character-strengthening-fields").querySelector(`[data-character-field="${key}"]`);
      if (input && (input.readOnly || document.activeElement !== input)) input.value = character[key] == null ? "" : String(character[key]);
    }
  }
}

function renderCharacterEditor(config = readDeckConfig()) {
  $("front-character-grid").replaceChildren(...Array.from({ length: 3 }, (_, index) => createCharacterSlot(config, index + 1)));
  $("back-character-grid").replaceChildren(...Array.from({ length: 2 }, (_, index) => createCharacterSlot(config, index + 4)));
  $("character-count").textContent = `${config.characters.length} / 5`;
}

function normalizeCharacterSearch(value) {
  return value.toLocaleLowerCase("ja").replace(/[\s・･._-]/g, "");
}

function renderCharacterResults(query = "") {
  const normalized = normalizeCharacterSearch(query.trim());
  const matches = filterAndSortCatalog(
    characterCatalog.filter((character) => {
      const element = elementMeta[character.elementCode]?.name ?? "";
      return normalizeCharacterSearch(
        [character.name, character.nameEn, character.characterId, element, character.rarity].join(" "),
      ).includes(normalized);
    }),
    selectedCharacterElementCode,
    selectedCharacterRarity,
    "characterId",
  );
  const visibleMatches = matches.slice(0, characterPickerResultLimit);
  const results = $("character-results");
  results.replaceChildren();
  for (const character of visibleMatches) {
    const element = elementMeta[character.elementCode];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-weapon-card catalog-character-card";
    button.addEventListener("click", () => selectCharacter(character));
    const art = createEquipmentArt(`catalog-art character-catalog-art ${element?.className ?? "unknown"}`,
      character, "♟", `${character.name}のキャラクター画像`);
    const details = document.createElement("span");
    details.className = "catalog-weapon-details";
    details.append(
      createText("catalog-weapon-name", character.name),
      createText("catalog-weapon-meta", `${character.nameEn} ・ ${character.characterId}`),
      createText("catalog-skill-list", `${element?.name ?? "属性不明"}属性 ・ ${character.rarity}`),
    );
    const status = createText(`verification-chip ${character.verificationStatus === "検証済み" ? "verified" : "draft"}`, character.verificationStatus);
    button.append(art, details, status);
    results.append(button);
  }
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "picker-empty";
    empty.textContent = "一致するキャラクターがありません。未登録キャラクターはJSONから指定できます。";
    results.append(empty);
  }
  $("character-catalog-count").textContent = matches.length > visibleMatches.length
    ? `${matches.length}件中 ${visibleMatches.length}件を表示（全${characterCatalog.length}件）`
    : `${matches.length} / ${characterCatalog.length}件`;
}

function renderCharacterFilters() {
  renderCatalogFilters({
    catalog: characterCatalog,
    selectedElementCode: selectedCharacterElementCode,
    selectedRarity: selectedCharacterRarity,
    rarities: catalogRarityFilterOptions("character"),
    elementContainerId: "character-element-filters",
    rarityContainerId: "character-rarity-filters",
    statusId: "character-filter-status",
    onChange: ({ elementCode, rarity }) => {
      selectedCharacterElementCode = elementCode;
      selectedCharacterRarity = rarity;
      renderCharacterFilters();
      renderCharacterResults($("character-search").value);
    },
  });
}

function openCharacterPicker(slot) {
  editingCharacterSlot = slot;
  $("character-picker-slot-label").textContent = slot <= 3 ? `前衛 ${slot}を変更` : `サブ ${slot - 3}を変更`;
  $("remove-character").disabled = !characterForSlot(readDeckConfig(), slot);
  renderCharacterFilters();
  renderCharacterResults($("character-search").value);
  $("character-picker").showModal();
  $("character-search").focus();
}

function selectCharacter(master) {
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
    displayedStatMode: ["3040456000", "3040512000", "3040611000"].includes(master.masterId) && !master.styleId ? "auto" : "manual",
    plusMark: 0,
  });
  writeDeckConfig(config);
  renderCharacterEditor(config);
  $("character-picker").close();
  void calculate();
}

function removeSelectedCharacter() {
  if (editingCharacterSlot == null) return;
  const config = readDeckConfig();
  config.characters = config.characters.filter((character) => character.slot !== editingCharacterSlot);
  writeDeckConfig(config);
  renderCharacterEditor(config);
  $("character-picker").close();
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
      config.weapons = config.weapons.filter(
        (weapon) => weapon.position !== "main" && weapon.slot !== 1,
      );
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
  const warning = $("weapon-compatibility-warning");
  const job = config.protagonist.jobId ? catalogJob(config.protagonist.jobId) : undefined;
  const mainWeapon = config.weapons.find((weapon) => weapon.position === "main");
  const master = mainWeapon
    ? mainWeapon.isJobFallback === true
      ? catalogFallbackWeapon(mainWeapon.weaponId)
      : catalogWeapon(mainWeapon.weaponId)
    : undefined;
  if (!job || !mainWeapon || !master || job.weaponKinds.some((kind) => kind.code === master.weaponKindCode)) {
    warning.hidden = true;
    warning.textContent = "";
    return;
  }
  const allowedNames = job.weaponKinds.map((kind) => kind.name).join(" / ");
  const selectedKindName = jobCatalog
    .flatMap((entry) => entry.weaponKinds)
    .find((kind) => kind.code === master.weaponKindCode)?.name ?? `武器種${master.weaponKindCode}`;
  warning.textContent = `⚠ ${job.name}の得意武器は${allowedNames}です。メイン武器「${master.name}」（${selectedKindName}）は装備できません。計算用設定は保持しています。`;
  warning.hidden = false;
}

function weaponForSlot(config, slot) {
  if (slot === 1) return config.weapons.find((weapon) => weapon.position === "main");
  return config.weapons.find((weapon) => weapon.position === "grid" && weapon.slot === slot);
}

function applyCatalogWeaponLevelStats(weapon, master) {
  if (!master || weapon.level == null) return false;
  const plusBonus = { attack: equipmentPlusBonus.attackPerMark, hp: equipmentPlusBonus.hpPerMark };
  let stats;
  if (master.levelStats) {
    const minimumLevel = master.levelStats.points[0]?.level;
    if (minimumLevel == null || weapon.level < minimumLevel || weapon.level > master.levelStats.maximumLevel) return false;
    stats = calculateEquipmentLevelStats(master.levelStats, weapon.level, weapon.plusMark ?? 0, plusBonus);
  } else {
    stats = calculateEquipmentSelectionDefaultStats(
      master.selectionDefaults,
      weapon.level,
      weapon.plusMark ?? 0,
      plusBonus,
    );
    if (!stats) return false;
  }
  const bonus = weaponAwakeningStatBonus(weapon, master.awakening);
  weapon.attackOverride = stats.attack + bonus.attack;
  weapon.hpOverride = stats.hp + bonus.hp;
  return true;
}

function applyCatalogWeaponLevelStatsToConfig(config) {
  for (const weapon of config.weapons) {
    if (weapon.isJobFallback === true) continue;
    applyCatalogWeaponLevelStats(weapon, catalogWeapon(weapon.weaponId));
  }
}

function createWeaponSlot(config, slot) {
  const weapon = weaponForSlot(config, slot);
  const isJobFallback = slot === 1 && weapon?.isJobFallback === true;
  const master = weapon
    ? isJobFallback
      ? catalogFallbackWeapon(weapon.weaponId)
      : catalogWeapon(weapon.weaponId)
    : undefined;
  const element = master ? elementMeta[master.elementCode] : undefined;
  const article = document.createElement("article");
  article.className = `weapon-slot ${slot === 1 ? "main-slot" : "grid-slot"} ${weapon && !isJobFallback ? "occupied" : "empty"} ${isJobFallback ? "job-fallback" : ""}`;

  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "weapon-choice";
  choice.setAttribute("aria-label", `${slot === 1 ? "メイン武器" : `武器${slot}`}を選択`);
  choice.addEventListener("click", () => openWeaponPicker(slot));

  const art = createEquipmentArt(
    `weapon-art ${isJobFallback ? "unknown" : (element?.className ?? "unknown")}`,
    weapon && !isJobFallback ? master : undefined,
    weapon && !isJobFallback ? (weaponKindSymbols[master?.weaponKindCode] ?? "◆") : "+",
    `${master?.name ?? weapon?.nameHint ?? weapon?.weaponId ?? "武器"}の武器画像`,
  );
  art.prepend(
    createText("slot-badge", slot === 1 ? "MAIN" : String(slot)),
    createText("rarity-badge", isJobFallback ? "未選択" : master?.rarityCode === "4" ? "SSR" : master?.rarityCode === "3" ? "SR" : master?.rarityCode === "2" ? "R" : "—"),
  );
  choice.append(art);

  const info = document.createElement("span");
  info.className = "weapon-slot-info";
  info.append(
    createText("weapon-slot-name", weapon && !isJobFallback ? (master?.name ?? weapon.nameHint ?? weapon.weaponId) : "武器を選択"),
    createText(
      "weapon-slot-meta",
      isJobFallback
        ? `仮メイン: ${master?.name ?? weapon.nameHint ?? weapon.weaponId}`
        : weapon
          ? `${element?.name ?? "属性不明"}・${master ? "登録済み" : "未登録"}`
          : slot === 1
            ? "メイン武器"
            : `武器枠 ${slot}`,
    ),
  );
  const parameterSummary = weapon && !isJobFallback
    ? createText("weapon-slot-parameters", "")
    : undefined;
  if (parameterSummary) info.append(parameterSummary);
  choice.append(info);
  article.append(choice);

  const updateParameterSummary = (currentWeapon = weapon) => {
    if (!parameterSummary || !currentWeapon) return;
    parameterSummary.textContent = [
      currentWeapon.level == null ? undefined : `Lv${currentWeapon.level}`,
      currentWeapon.uncapLevel == null ? undefined : uncapLabel(currentWeapon.uncapLevel),
      currentWeapon.skillLevel == null ? undefined : `SLv${currentWeapon.skillLevel}`,
      weaponAwakeningSummary(currentWeapon, master?.awakening),
      `+${currentWeapon.plusMark ?? 0}`,
    ].filter(Boolean).join("・");
    parameterSummary.title = `HP ${currentWeapon.hpOverride == null ? "—" : numberFormat.format(currentWeapon.hpOverride)} / ATK ${currentWeapon.attackOverride == null ? "—" : numberFormat.format(currentWeapon.attackOverride)}`;
  };

  if (weapon && !isJobFallback) {
    const controls = document.createElement("div");
    controls.className = "weapon-slot-controls equipment-parameter-controls";
    let stats;
    let levelInput;
    let skillInput;
    let awakeningControls;
    const uncapStages = createEquipmentUncapStages(master?.uncaps, master?.rarityCode, master?.levelStats);
    const fallbackUncap = uncapStages.at(-1)?.uncapLevel;
    const requestedUncap = weapon.uncapLevel ?? master?.selectionDefaults?.uncapLevel ?? fallbackUncap;
    const currentUncap = uncapStages.some((stage) => stage.uncapLevel === requestedUncap)
      ? requestedUncap
      : fallbackUncap;
    if (currentUncap != null) weapon.uncapLevel = currentUncap;
    if (uncapStages.length > 0) {
      const uncapLabelElement = document.createElement("label");
      uncapLabelElement.textContent = "解放";
      const uncapSelect = document.createElement("select");
      for (const stage of uncapStages) {
        uncapSelect.append(new Option(`${uncapLabel(stage.uncapLevel)}（Lv${stage.maximumLevel}）`, String(stage.uncapLevel)));
      }
      uncapSelect.value = String(currentUncap);
      uncapSelect.setAttribute("aria-label", `${master?.name ?? weapon.weaponId}の上限解放段階`);
      uncapSelect.title = master?.uncaps?.source ?? "上限解放情報は未登録です";
      uncapSelect.addEventListener("change", () => {
        const value = Number(uncapSelect.value);
        const maximumLevel = maximumLevelForUncap(uncapStages, value);
        if (!Number.isInteger(maximumLevel)) return;
        weapon.uncapLevel = value;
        weapon.level = Math.min(weapon.level ?? maximumLevel, maximumLevel);
        if (levelInput) {
          levelInput.max = String(maximumLevel);
          levelInput.value = String(weapon.level);
        }
        const maximumSkillLevel = maximumSkillLevelForUncap(value, master?.skillLevelCap?.maximum);
        if (skillInput && maximumSkillLevel !== undefined) {
          weapon.skillLevel = Math.min(weapon.skillLevel ?? maximumSkillLevel, maximumSkillLevel);
          skillInput.max = String(maximumSkillLevel);
          skillInput.value = String(weapon.skillLevel);
          skillInput.disabled = maximumSkillLevel === 1;
        }
        applyCatalogWeaponLevelStats(weapon, master);
        awakeningControls?.refresh();
        writeDeckConfig(config);
        updateParameterSummary();
        if (stats) {
          stats.textContent = `HP ${weapon.hpOverride == null ? "—" : numberFormat.format(weapon.hpOverride)} / ATK ${weapon.attackOverride == null ? "—" : numberFormat.format(weapon.attackOverride)}`;
        }
        void calculate();
      });
      uncapLabelElement.append(uncapSelect);
      controls.append(uncapLabelElement);
    }
    if (master?.levelStats) {
      const levelLabel = document.createElement("label");
      levelLabel.textContent = "Lv";
      const currentLevel = weapon.level ?? master.levelStats.maximumLevel;
      const maximumLevel = maximumLevelForUncap(uncapStages, currentUncap) ?? master.levelStats.maximumLevel;
      weapon.level = Math.min(currentLevel, maximumLevel);
      applyCatalogWeaponLevelStats(weapon, master);
      levelInput = document.createElement("input");
      levelInput.type = "number";
      levelInput.min = String(master.levelStats.points[0]?.level ?? 1);
      levelInput.max = String(maximumLevel);
      levelInput.step = "1";
      levelInput.value = String(weapon.level);
      levelInput.setAttribute("aria-label", `${master.name}のレベル`);
      levelInput.title = "Wiki・実機で収集した境界値の間を、検証済みの成長式で算出します";
      levelInput.addEventListener("change", () => {
        const value = Number(levelInput.value);
        const minimumLevel = Number(levelInput.min);
        const selectedMaximumLevel = Number(levelInput.max);
        if (!Number.isInteger(value) || value < minimumLevel || value > selectedMaximumLevel) {
          levelInput.value = String(weapon.level ?? currentLevel);
          return;
        }
        weapon.level = value;
        applyCatalogWeaponLevelStats(weapon, master);
        awakeningControls?.refresh();
        writeDeckConfig(config);
        updateParameterSummary();
        if (stats) {
          stats.textContent = `HP ${numberFormat.format(weapon.hpOverride)} / ATK ${numberFormat.format(weapon.attackOverride)}`;
        }
        void calculate();
      });
      levelLabel.append(levelInput);
      controls.append(levelLabel);
    }
    let skillLabel;
    if ((master?.skills.length ?? 0) > 0 || weapon.skillLevel !== undefined) {
      skillLabel = document.createElement("label");
      skillLabel.textContent = "SLv";
      const maximumSkillLevel = maximumSkillLevelForUncap(
        currentUncap,
        master?.skillLevelCap?.maximum,
      ) ?? master?.skillLevelCap?.maximum ?? 20;
      weapon.skillLevel = Math.min(
        weapon.skillLevel ?? master?.selectionDefaults?.skillLevel ?? maximumSkillLevel,
        maximumSkillLevel,
      );
      skillInput = document.createElement("input");
      skillInput.type = "number";
      skillInput.min = "1";
      skillInput.max = String(maximumSkillLevel);
      skillInput.step = "1";
      skillInput.value = String(weapon.skillLevel);
      skillInput.disabled = maximumSkillLevel === 1;
      skillInput.setAttribute("aria-label", `${master?.name ?? weapon.weaponId}のスキルレベル`);
      skillInput.title = master?.skillLevelCap?.source
        ?? "上限解放段階に応じた標準SLv上限です";
      skillInput.addEventListener("change", () => {
        const value = Number(skillInput.value);
        const selectedMaximumSkillLevel = Number(skillInput.max);
        if (!Number.isInteger(value) || value < 1 || value > selectedMaximumSkillLevel) {
          skillInput.value = String(weapon.skillLevel);
          return;
        }
        weapon.skillLevel = value;
        writeDeckConfig(config);
        updateParameterSummary();
        void calculate();
      });
      skillLabel.append(skillInput);
    }
    stats = createText("weapon-attack", `HP ${weapon.hpOverride == null ? "—" : numberFormat.format(weapon.hpOverride)} / ATK ${weapon.attackOverride == null ? "—" : numberFormat.format(weapon.attackOverride)}`);
    controls.append(
      ...(skillLabel ? [skillLabel] : []),
      createEquipmentPlusField(
        weapon,
        master?.name ?? weapon.weaponId,
        (currentConfig) => weaponForSlot(currentConfig, slot),
        (currentWeapon) => {
          Object.assign(weapon, currentWeapon);
          updateParameterSummary(currentWeapon);
          stats.textContent = `HP ${currentWeapon.hpOverride == null ? "—" : numberFormat.format(currentWeapon.hpOverride)} / ATK ${currentWeapon.attackOverride == null ? "—" : numberFormat.format(currentWeapon.attackOverride)}`;
        },
      ),
      stats,
    );
    if (master?.awakening || weapon.awakening) {
      awakeningControls = createWeaponAwakeningControls(weapon, master?.awakening, () => {
        applyCatalogWeaponLevelStats(weapon, master);
        writeDeckConfig(config);
        updateParameterSummary();
        void calculate();
      });
      controls.append(awakeningControls.element);
    }
    updateParameterSummary();
    article.title = "右クリックで武器パラメータを設定";
    article.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openEquipmentStrengthening({
        kind: "weapon",
        name: master?.name ?? weapon.nameHint ?? weapon.weaponId,
        slotLabel: slot === 1 ? "メイン武器" : `武器枠 ${slot}`,
        controls,
      });
    });
  } else if (isJobFallback) {
    const fallback = document.createElement("div");
    fallback.className = "weapon-slot-controls fallback-summary";
    fallback.append(
      createText("fallback-label", "仮武器を計算に反映"),
      createText("weapon-attack", `HP ${weapon.hpOverride == null ? "—" : numberFormat.format(weapon.hpOverride)} / ATK ${weapon.attackOverride == null ? "—" : numberFormat.format(weapon.attackOverride)}`),
    );
    article.append(fallback);
  }
  return article;
}

function renderWeaponEditor() {
  try {
    const config = readDeckConfig();
    applyEquipmentRules(config);
    applyCatalogWeaponLevelStatsToConfig(config);
    normalizeJobGrowthLevels(config.protagonist, catalogJob(config.protagonist.jobId));
    config.protagonist.abilityIds ??= [];
    validateAbilitySelection(config.protagonist, catalogJob(config.protagonist.jobId)?.abilities);
    writeDeckConfig(config);
    renderJobEditor(config);
    renderCharacterEditor(config);
    renderMainWeaponCompatibility(config);
    const mainSlot = $("main-weapon-slot");
    const grid = $("weapon-grid");
    mainSlot.replaceChildren(createWeaponSlot(config, 1));
    grid.replaceChildren(...Array.from({ length: 9 }, (_, index) => createWeaponSlot(config, index + 2)));
    const equippedWeaponCount = config.weapons.filter((weapon) => weapon.isJobFallback !== true).length;
    $("weapon-count").textContent = `${equippedWeaponCount} / 10`;
    renderSummonEditor();
    $("deck-state").classList.remove("error-text");
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "編成JSONを読み込めません";
    $("deck-state").classList.add("error-text");
  }
}

function renderWeaponResults(query = "") {
  const normalized = query.trim().toLocaleLowerCase("ja");
  const matches = filterAndSortCatalog(
    weaponCatalog.filter((weapon) => {
      const searchable = [weapon.name, weapon.nameEn, weapon.weaponId, ...weapon.skills.map((skill) => skill.name)].filter(Boolean).join(" ").toLocaleLowerCase("ja");
      return searchable.includes(normalized);
    }),
    selectedWeaponElementCode,
    selectedWeaponRarity,
    "weaponId",
    selectedWeaponKindCode,
  );
  const results = $("weapon-results");
  results.replaceChildren();
  for (const weapon of matches.slice(0, weaponPickerResultLimit)) {
    const element = elementMeta[weapon.elementCode];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-weapon-card catalog-equipment-card";
    button.addEventListener("click", () => selectWeapon(weapon));
    const art = createEquipmentArt(
      `catalog-art ${element?.className ?? "unknown"}`,
      weapon,
      weaponKindSymbols[weapon.weaponKindCode] ?? "◆",
      `${weapon.name}の武器画像`,
    );
    const details = document.createElement("span");
    details.className = "catalog-weapon-details";
    details.append(
      createText("catalog-weapon-name", weapon.name),
      createText("catalog-weapon-meta", `${element?.name ?? "属性不明"} ・ ${rarityLabels[weapon.rarityCode] ?? "未設定"} ・ ${weapon.weaponId}`),
      createText("catalog-skill-list", weapon.skills.length ? weapon.skills.map((skill) => skill.name).join(" / ") : "武器スキルなし"),
    );
    const status = createText(`verification-chip ${weapon.verificationStatus === "検証済み" ? "verified" : "draft"}`, weapon.verificationStatus);
    button.append(art, details, status);
    results.append(button);
  }
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "picker-empty";
    empty.textContent = "一致する登録武器がありません。未登録武器はJSONから追加できます。";
    results.append(empty);
  }
  const displayed = Math.min(matches.length, weaponPickerResultLimit);
  $("catalog-count").textContent = `${displayed}件表示 / 該当${matches.length}件 / 全${weaponCatalog.length}件`;
}

function renderWeaponFilters() {
  renderCatalogFilters({
    catalog: weaponCatalog,
    selectedElementCode: selectedWeaponElementCode,
    selectedRarity: selectedWeaponRarity,
    rarities: catalogRarityFilterOptions("weapon"),
    elementContainerId: "weapon-element-filters",
    rarityContainerId: "weapon-rarity-filters",
    statusId: "weapon-filter-status",
    onChange: ({ elementCode, rarity }) => {
      selectedWeaponElementCode = elementCode;
      selectedWeaponRarity = rarity;
      renderWeaponFilters();
      renderWeaponResults($("weapon-search").value);
    },
  });

  const weaponKindContainer = $("weapon-kind-filters");
  weaponKindContainer.replaceChildren();
  for (const weaponKind of WEAPON_KIND_FILTER_OPTIONS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "weapon-kind-filter-button";
    button.textContent = weaponKind.name;
    button.setAttribute("aria-pressed", String(selectedWeaponKindCode === weaponKind.code));
    button.addEventListener("click", () => {
      selectedWeaponKindCode = selectedWeaponKindCode === weaponKind.code ? "" : weaponKind.code;
      renderWeaponFilters();
      renderWeaponResults($("weapon-search").value);
    });
    weaponKindContainer.append(button);
  }

  const elementLabel = selectedWeaponElementCode === ""
    ? "全属性"
    : elementMeta[selectedWeaponElementCode]?.name ?? "属性不明";
  const rarityLabel = selectedWeaponRarity === "" ? "全レアリティ" : selectedWeaponRarity;
  const weaponKindLabel = selectedWeaponKindCode === ""
    ? "全武器種"
    : WEAPON_KIND_FILTER_OPTIONS.find((weaponKind) => weaponKind.code === selectedWeaponKindCode)?.name ?? "武器種不明";
  $("weapon-filter-status").textContent = selectedWeaponElementCode === ""
    && selectedWeaponRarity === ""
    && selectedWeaponKindCode === ""
    ? "すべての属性・レアリティ・武器種を表示"
    : `選択中: ${elementLabel}・${rarityLabel}・${weaponKindLabel}`;
}

function openWeaponPicker(slot) {
  editingWeaponSlot = slot;
  $("picker-slot-label").textContent = slot === 1 ? "メイン武器を変更" : `武器枠 ${slot}を変更`;
  const currentWeapon = weaponForSlot(readDeckConfig(), slot);
  $("remove-weapon").disabled = !currentWeapon || currentWeapon.isJobFallback === true;
  renderWeaponFilters();
  renderWeaponResults($("weapon-search").value);
  $("weapon-picker").showModal();
  $("weapon-search").focus();
}

function selectWeapon(master) {
  if (editingWeaponSlot == null) return;
  const config = readDeckConfig();
  config.weapons = config.weapons.filter((weapon) =>
    editingWeaponSlot === 1 ? weapon.position !== "main" && weapon.slot !== 1 : weapon.slot !== editingWeaponSlot,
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
  renderWeaponEditor();
  $("weapon-picker").close();
  void calculate();
}

function removeSelectedWeapon() {
  if (editingWeaponSlot == null) return;
  const config = readDeckConfig();
  config.weapons = config.weapons.filter((weapon) =>
    editingWeaponSlot === 1 ? weapon.position !== "main" : weapon.slot !== editingWeaponSlot,
  );
  writeDeckConfig(config);
  renderWeaponEditor();
  $("weapon-picker").close();
  void calculate();
}

function setEditorMode(mode) {
  if (mode === "visual") renderWeaponEditor();
  const visual = mode === "visual";
  $("visual-editor").hidden = !visual;
  $("json-editor").hidden = visual;
  $("visual-tab").classList.toggle("selected", visual);
  $("json-tab").classList.toggle("selected", !visual);
  $("visual-tab").setAttribute("aria-selected", String(visual));
  $("json-tab").setAttribute("aria-selected", String(!visual));
}

function catalogSummon(summonId) {
  return summonCatalog.find((summon) => summon.summonId === summonId);
}

function summonForSlot(config, position, slot) {
  return config.summons.find((summon) => summon.position === position && summon.slot === slot);
}

function summonSlotLabel(position, slot) {
  if (position === "main") return "メイン召喚石";
  if (position === "sub") return `サブ加護 ${slot}`;
  return `召喚石 ${slot}`;
}

function applyCatalogSummonLevelStats(summon, master) {
  if (!master?.levelStats || summon.level == null) return false;
  const point = master.levelStats.points.find((candidate) => candidate.level === summon.level);
  if (!point) return false;
  const stats = calculateEquipmentLevelStats(
    master.levelStats,
    summon.level,
    summon.plusMark ?? 0,
    { attack: equipmentPlusBonus.attackPerMark, hp: equipmentPlusBonus.hpPerMark },
  );
  summon.uncapLevel = point.uncapLevel;
  summon.attackOverride = stats.attack;
  summon.hpOverride = stats.hp;
  return true;
}

function createSummonSlot(config, position, slot) {
  const summon = summonForSlot(config, position, slot);
  const master = summon ? catalogSummon(summon.summonId) : undefined;
  const element = master ? elementMeta[master.elementCode] : undefined;
  const article = document.createElement("article");
  article.className = `weapon-slot summon-slot ${position === "main" ? "main-slot" : position === "sub" ? "sub-slot" : "grid-slot"} ${summon ? "occupied" : "empty"}`;

  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "weapon-choice";
  choice.setAttribute("aria-label", `${summonSlotLabel(position, slot)}を選択`);
  choice.addEventListener("click", () => openSummonPicker(position, slot));
  const art = createEquipmentArt(
    `weapon-art summon-art ${element?.className ?? "unknown"}`,
    master,
    summon ? "✦" : "+",
    `${master?.name ?? summon?.nameHint ?? summon?.summonId ?? "召喚石"}の召喚石画像`,
  );
  art.prepend(
    createText("slot-badge", position === "main" ? "MAIN" : position === "sub" ? `SUB ${slot}` : String(slot)),
    createText("rarity-badge", master?.rarityCode === "4" ? "SSR" : master?.rarityCode === "3" ? "SR" : master?.rarityCode === "2" ? "R" : "—"),
  );
  const info = document.createElement("span");
  info.className = "weapon-slot-info";
  info.append(
    createText("weapon-slot-name", summon ? (master?.name ?? summon.nameHint ?? summon.summonId) : "召喚石を選択"),
    createText("weapon-slot-meta", summon ? `${element?.name ?? "属性不明"}・${master ? "登録済み" : "未登録"}` : summonSlotLabel(position, slot)),
  );
  const parameterSummary = summon ? createText("weapon-slot-parameters", "") : undefined;
  if (parameterSummary) info.append(parameterSummary);
  choice.append(art, info);
  article.append(choice);

  const updateParameterSummary = (currentSummon = summon) => {
    if (!parameterSummary || !currentSummon) return;
    parameterSummary.textContent = [
      currentSummon.level == null ? undefined : `Lv${currentSummon.level}`,
      currentSummon.uncapLevel == null ? undefined : uncapLabel(currentSummon.uncapLevel),
      `+${currentSummon.plusMark ?? 0}`,
    ].filter(Boolean).join("・");
    parameterSummary.title = `HP ${currentSummon.hpOverride == null ? "—" : numberFormat.format(currentSummon.hpOverride)} / ATK ${currentSummon.attackOverride == null ? "—" : numberFormat.format(currentSummon.attackOverride)}`;
  };

  if (summon) {
    const controls = document.createElement("div");
    controls.className = "weapon-slot-controls equipment-parameter-controls";
    const levelLabel = document.createElement("label");
    levelLabel.textContent = "Lv";
    const levelSelect = document.createElement("select");
    const currentLevel = summon.level ?? master?.levelStats?.maximumLevel;
    const levelOptions = createEquipmentLevelOptions(master?.levelStats, currentLevel);
    if (levelOptions.length === 0 && currentLevel != null) {
      levelOptions.push({ level: currentLevel, verified: false });
    }
    for (const levelOption of levelOptions) {
      const option = new Option(
        levelOption.verified ? String(levelOption.level) : `${levelOption.level}（未検証）`,
        String(levelOption.level),
      );
      option.disabled = !levelOption.verified;
      levelSelect.append(option);
    }
    levelSelect.value = currentLevel == null ? "" : String(currentLevel);
    levelSelect.disabled = !master?.levelStats;
    levelSelect.setAttribute("aria-label", `${master?.name ?? summon.summonId}の検証済みレベル`);
    levelSelect.title = master?.levelStats
      ? "実測または図鑑で確認できた境界Lvだけ選択できます"
      : "この召喚石はレベル別ステータスが未登録です";
    let stats;
    levelSelect.addEventListener("change", () => {
      const value = Number(levelSelect.value);
      if (!levelOptions.some((option) => option.verified && option.level === value)) return;
      const previousSummons = config.summons.map((entry) => ({ ...entry }));
      summon.level = value;
      applyCatalogSummonLevelStats(summon, master);
      rebaseProtagonistForSummonChange(config, previousSummons);
      writeDeckConfig(config);
      updateParameterSummary();
      if (stats) {
        stats.textContent = `HP ${numberFormat.format(summon.hpOverride)} / ATK ${numberFormat.format(summon.attackOverride)}`;
      }
      void calculate();
    });
    levelLabel.append(levelSelect);
    stats = createText("weapon-attack", `HP ${summon.hpOverride == null ? "—" : numberFormat.format(summon.hpOverride)} / ATK ${summon.attackOverride == null ? "—" : numberFormat.format(summon.attackOverride)}`);
    controls.append(
      levelLabel,
      createEquipmentPlusField(
        summon,
        master?.name ?? summon.summonId,
        (currentConfig) => currentConfig.summons.find(
          (currentSummon) => currentSummon.position === position && currentSummon.slot === slot,
        ),
        (currentSummon, currentConfig, previousSummon) => {
          Object.assign(summon, currentSummon);
          const previousSummons = currentConfig.summons.map((entry) =>
            entry === currentSummon ? previousSummon : entry,
          );
          rebaseProtagonistForSummonChange(currentConfig, previousSummons);
          writeDeckConfig(currentConfig);
          updateParameterSummary(currentSummon);
          stats.textContent = `HP ${currentSummon.hpOverride == null ? "—" : numberFormat.format(currentSummon.hpOverride)} / ATK ${currentSummon.attackOverride == null ? "—" : numberFormat.format(currentSummon.attackOverride)}`;
        },
      ),
      stats,
    );
    updateParameterSummary();
    article.title = "右クリックで召喚石パラメータを設定";
    article.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      openEquipmentStrengthening({
        kind: "summon",
        name: master?.name ?? summon.nameHint ?? summon.summonId,
        slotLabel: summonSlotLabel(position, slot),
        controls,
      });
    });
  }
  return article;
}

function renderSummonEditor() {
  try {
    const config = readDeckConfig();
    $("main-summon-slot").replaceChildren(createSummonSlot(config, "main", 1));
    $("summon-grid").replaceChildren(...Array.from({ length: 4 }, (_, index) => createSummonSlot(config, "grid", index + 2)));
    $("sub-summon-grid").replaceChildren(...Array.from({ length: 2 }, (_, index) => createSummonSlot(config, "sub", index + 1)));
    $("summon-count").textContent = `${config.summons.length} / 7`;
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "召喚石編成を読み込めません";
    $("deck-state").classList.add("error-text");
  }
}

function renderSupportSummonEditor() {
  const master = selectedSupportSummon
    ? catalogSummon(selectedSupportSummon.summonId)
    : undefined;
  const element = master ? elementMeta[master.elementCode] : undefined;
  const article = document.createElement("article");
  article.className = `weapon-slot summon-slot support-summon-card ${master ? "occupied" : "empty"}`;
  const choice = document.createElement("button");
  choice.type = "button";
  choice.className = "weapon-choice";
  choice.setAttribute("aria-label", "サポート召喚石を選択");
  choice.addEventListener("click", openSupportSummonPicker);
  const art = createEquipmentArt(
    `weapon-art summon-art ${element?.className ?? "unknown"}`,
    master,
    master ? "✦" : "+",
    `${master?.name ?? "召喚石"}の召喚石画像`,
  );
  art.prepend(
    createText("slot-badge", "SUPPORT"),
    createText("rarity-badge", master?.rarityCode === "4" ? "SSR" : master?.rarityCode === "3" ? "SR" : master?.rarityCode === "2" ? "R" : "—"),
  );
  const info = document.createElement("span");
  info.className = "weapon-slot-info";
  info.append(
    createText("weapon-slot-name", master?.name ?? "サポート召喚石を選択"),
    createText("weapon-slot-meta", master ? `${element?.name ?? "属性不明"}・${master.auraName}` : "クエスト開始前の選択枠"),
  );
  choice.append(art, info);
  article.append(choice);
  if (master) {
    const notes = document.createElement("div");
    notes.className = "support-summon-notes";
    notes.append(
      createText("", "1ターン目から召喚可能"),
      createText("", "ステータス・サブ効果なし"),
      createText("", "メイン装備時のみの効果なし"),
    );
    article.append(notes);
  }
  $("support-summon-slot").replaceChildren(article);
}

function renderSummonResults(query = "") {
  const normalized = query.trim().toLocaleLowerCase("ja");
  const availableSummons = availableSummonsForPicker();
  const matches = filterAndSortCatalog(
    availableSummons.filter((summon) =>
      [summon.name, summon.summonId, summon.auraName, summon.auraDescription]
        .join(" ")
        .toLocaleLowerCase("ja")
        .includes(normalized),
    ),
    selectedSummonElementCode,
    selectedSummonRarity,
    "summonId",
  );
  const results = $("summon-results");
  results.replaceChildren();
  for (const summon of matches) {
    const element = elementMeta[summon.elementCode];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "catalog-weapon-card catalog-equipment-card catalog-summon-card";
    button.addEventListener("click", () => selectSummon(summon));
    const art = createEquipmentArt(
      `catalog-art summon-catalog-art ${element?.className ?? "unknown"}`,
      summon,
      "✦",
      `${summon.name}の召喚石画像`,
    );
    const details = document.createElement("span");
    details.className = "catalog-weapon-details";
    details.append(
      createText("catalog-weapon-name", summon.name),
      createText("catalog-weapon-meta", `${element?.name ?? "属性不明"} ・ ${rarityLabels[summon.rarityCode] ?? "未設定"} ・ ${summon.summonId}`),
      createText("catalog-skill-list", `${summon.auraName}：${summon.auraDescription}`),
    );
    const status = createText(`verification-chip ${summon.verificationStatus === "検証済み" ? "verified" : "draft"}`, summon.verificationStatus);
    button.append(art, details, status);
    results.append(button);
  }
  if (matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "picker-empty";
    empty.textContent = "一致する登録召喚石がありません。未登録召喚石はJSONから追加できます。";
    results.append(empty);
  }
  $("summon-catalog-count").textContent = `${matches.length} / ${availableSummons.length}件`;
}

function availableSummonsForPicker() {
  return editingSummonSlot?.kind === "support"
    ? summonCatalog.filter((summon) => summon.supportSelectable)
    : summonCatalog;
}

function renderSummonFilters() {
  renderCatalogFilters({
    catalog: availableSummonsForPicker(),
    selectedElementCode: selectedSummonElementCode,
    selectedRarity: selectedSummonRarity,
    rarities: catalogRarityFilterOptions("summon"),
    elementContainerId: "summon-element-filters",
    rarityContainerId: "summon-rarity-filters",
    statusId: "summon-filter-status",
    onChange: ({ elementCode, rarity }) => {
      selectedSummonElementCode = elementCode;
      selectedSummonRarity = rarity;
      renderSummonFilters();
      renderSummonResults($("summon-search").value);
    },
  });
}

function openSummonPicker(position, slot) {
  editingSummonSlot = { kind: "deck", position, slot };
  $("summon-picker-slot-label").textContent = `${summonSlotLabel(position, slot)}を変更`;
  const removeButton = $("remove-summon");
  removeButton.disabled = position === "main" || !summonForSlot(readDeckConfig(), position, slot);
  removeButton.title = position === "main" ? "メイン召喚石は外せません" : "";
  renderSummonFilters();
  renderSummonResults($("summon-search").value);
  $("summon-picker").showModal();
  $("summon-search").focus();
}

function openSupportSummonPicker() {
  editingSummonSlot = { kind: "support" };
  $("summon-picker-slot-label").textContent = "クエスト開始前に選ぶサポート召喚石を変更";
  $("remove-summon").disabled = selectedSupportSummon === null;
  $("remove-summon").title = "";
  renderSummonFilters();
  renderSummonResults($("summon-search").value);
  $("summon-picker").showModal();
  $("summon-search").focus();
}

function selectSummon(master) {
  if (editingSummonSlot == null) return;
  if (editingSummonSlot.kind === "support") {
    if (!master.supportSelectable) return;
    selectedSupportSummon = { summonId: master.summonId, nameHint: master.name };
    renderSupportSummonEditor();
    $("summon-picker").close();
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
  renderSummonEditor();
  $("summon-picker").close();
  void calculate();
}

function removeSelectedSummon() {
  if (editingSummonSlot == null) return;
  if (editingSummonSlot.kind === "support") {
    selectedSupportSummon = null;
    renderSupportSummonEditor();
    $("summon-picker").close();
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
  renderSummonEditor();
  $("summon-picker").close();
  void calculate();
}

function numberValue(id) {
  const value = Number($(id).value);
  return Number.isFinite(value) ? value : 0;
}

function readMemorialItemSettings() {
  const defaults = defaultMemorialItemSettings();
  return {
    includeExtinctionCrestInLocalResults: $("include-extinction-crest-local")?.checked ?? true,
    items: Object.fromEntries(MEMORIAL_ITEM_DEFINITIONS.map((definition) => {
      if (definition.kind === "ring-of-death") {
        const hpEnabled = $("memorial-hp-2003")?.checked ?? false;
        const damageEnabled = $("memorial-damage-2003")?.checked ?? false;
        return [definition.id, { enabled: hpEnabled || damageEnabled, hpEnabled, damageEnabled }];
      }
      const enabled = $(`memorial-enabled-${definition.id}`)?.checked ?? true;
      const levelField = $(`memorial-level-${definition.id}`);
      const amountField = $(`memorial-amount-${definition.id}`);
      return [definition.id, {
        enabled,
        ...(levelField === null ? {} : { level: Number(levelField.value) }),
        ...(amountField === null ? {} : { amountPercent: Number(amountField.value) }),
      }];
    })),
    ...($("memorial-item-editor") === null ? defaults : {}),
  };
}

function renderMemorialItemEditor(savedSettings) {
  const container = $("memorial-item-editor");
  if (container === null) return;
  const settings = savedSettings ?? defaultMemorialItemSettings();
  container.replaceChildren();

  $("include-extinction-crest-local").checked = settings.includeExtinctionCrestInLocalResults ?? true;

  for (const groupName of [...new Set(MEMORIAL_ITEM_DEFINITIONS.map((item) => item.group))]) {
    const group = document.createElement("section");
    group.className = "memorial-group";
    const heading = document.createElement("h3");
    heading.textContent = groupName;
    group.append(heading);
    for (const definition of MEMORIAL_ITEM_DEFINITIONS.filter((item) => item.group === groupName)) {
      const state = settings.items?.[definition.id] ?? {};
      const row = document.createElement("div");
      row.className = "memorial-item-row";
      const nameLabel = document.createElement("label");
      nameLabel.className = "memorial-name";
      const checkbox = document.createElement("input");
      checkbox.id = `memorial-enabled-${definition.id}`;
      checkbox.type = "checkbox";
      checkbox.checked = state.enabled ?? true;
      const name = document.createElement("span");
      name.textContent = definition.name;
      const effect = document.createElement("small");
      effect.className = "memorial-effect";
      effect.textContent = describeMemorialItemEffect(definition, state);
      name.append(effect);
      if (definition.kind === "character-deferred") {
        const deferred = document.createElement("small");
        deferred.className = "memorial-note";
        deferred.textContent = "設定のみ保存（キャラクター検証後に計算接続）";
        name.append(deferred);
      }
      nameLabel.append(checkbox, name);
      const controls = document.createElement("div");
      controls.className = "memorial-controls";
      if (definition.kind === "ring-of-death") {
        row.classList.add("ring-of-death-row");
        checkbox.hidden = true;
        checkbox.disabled = true;
        for (const [key, label, checked] of [["hp", "闇キャラHP+30%", state.hpEnabled === true], ["damage", "対光与ダメージ+10%（暫定）", state.damageEnabled === true]]) {
          const control = document.createElement("label");
          control.className = "ring-effect-toggle";
          const input = document.createElement("input"); input.type = "checkbox";
          input.id = `memorial-${key}-2003`; input.checked = checked;
          control.append(input, document.createTextNode(label)); controls.append(control);
        }
      }
      if (definition.defaultLevel !== undefined) {
        const levelLabel = document.createElement("label");
        levelLabel.className = "number-field";
        const levelText = document.createElement("span");
        levelText.textContent = "Lv";
        const level = document.createElement("input");
        level.id = `memorial-level-${definition.id}`;
        level.type = "number";
        level.min = "0";
        level.max = String(definition.maxLevel);
        level.step = "1";
        level.value = String(state.level ?? definition.defaultLevel);
        levelLabel.append(levelText, level);
        controls.append(levelLabel);
      }
      if (definition.kind === "damage-dealt") {
        const amountLabel = document.createElement("label");
        amountLabel.className = "number-field";
        const amountText = document.createElement("span");
        amountText.textContent = "効果量";
        const amount = document.createElement("input");
        amount.id = `memorial-amount-${definition.id}`;
        amount.type = "number";
        amount.min = "0";
        amount.max = String(definition.maxAmountPercent);
        amount.step = "0.1";
        amount.value = String(state.amountPercent ?? definition.defaultAmountPercent);
        const unit = document.createElement("em");
        unit.textContent = "%";
        amountLabel.append(amountText, amount, unit);
        controls.append(amountLabel);
      }
      row.append(nameLabel, controls);
      group.append(row);
    }
    container.append(group);
  }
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
    $("enemy-element").value,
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
  const abilityDamageLimitBonusPercent = ["5", "32"].reduce(
    (sum, id) => sum + otherLimitBonusAmount(id),
    0,
  );
  const abilityDamageCapLimitBonusPercent = ["84", "89"].reduce(
    (sum, id) => sum + otherLimitBonusAmount(id),
    0,
  );
  return {
    schemaVersion: 1,
    deckConfig,
    protagonistCurrentHpPercent: currentHpPercent,
    supportSummon: selectedSupportSummon ?? undefined,
    enemy: {
      name: $("enemy-name").value.trim() || undefined,
      elementCode: $("enemy-element").value,
      defense: numberValue("enemy-defense"),
      attack: $("enemy-preset").value === "used-training-dummy"
        ? 2_000
        : $("enemy-preset").value === "old-training-dummy"
          ? 0
          : 10_000,
    },
    modifiers: {
      ...outgoingMemorialModifiers,
      shipAttackPercent: crewSupportEffects.shipAttackPercent,
      furnaceAttackPercent: crewSupportEffects.furnaceAttackPercent,
      jobNormalAttackDamagePercent: deckConfig.protagonist.nonClassVNormalAttackDamagePercent ?? completion.totals.normalAttackDamage ?? 0,
      abilityDamagePercent: outgoingMemorialModifiers.abilityDamagePercent ?? 0,
      abilityDamageLimitBonusPercent,
      abilityDamageCapPercent: outgoingMemorialModifiers.abilityDamageCapPercent ?? 0,
      abilityDamageCapLimitBonusPercent,
      incomingDamageModifierMode: "additional",
      protagonistDefensePercent:
        growth.totals.defensePercent
        + (completion.totals.defense ?? 0)
        + memorialDefensePercent,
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

function formatDamage(value) {
  return Number.isFinite(value) ? numberFormat.format(value) : "—";
}

const advantageTargetByAttacker = {
  "1": "4",
  "2": "1",
  "3": "2",
  "4": "3",
  "5": "6",
  "6": "5",
};

function currentTargetRequest(request) {
  const attackerElement = request.deckConfig.protagonist?.elementCode;
  const advantageTarget = advantageTargetByAttacker[attackerElement];
  const appliesTargetDamage = request.enemy.elementCode === advantageTarget;
  return {
    ...request,
    modifiers: {
      ...request.modifiers,
      targetElementDamagePercent: appliesTargetDamage
        ? request.modifiers.targetElementDamagePercent
        : 0,
    },
  };
}

function predictionRequests(request) {
  const attackerElement = request.deckConfig.protagonist?.elementCode;
  const advantageTarget = advantageTargetByAttacker[attackerElement];
  if (advantageTarget === undefined) throw new Error("主人公属性から有利属性を解決できません");
  const advantageMemorial = calculateMemorialItemModifiers(
    request.deckConfig.protagonist?.memorialItems,
    attackerElement,
    advantageTarget,
  );
  return {
    normal: {
      ...request,
      enemy: { ...request.enemy, elementCode: attackerElement },
      modifiers: {
        ...request.modifiers,
        targetElementDamagePercent: 0,
        extinctionCrestDoubleAttackRatePercent: 0,
        extinctionCrestTripleAttackRatePercent: 0,
      },
    },
    advantage: {
      ...request,
      enemy: { ...request.enemy, elementCode: advantageTarget },
      modifiers: {
        ...request.modifiers,
        targetElementDamagePercent: advantageMemorial.targetElementDamagePercent,
        extinctionCrestDoubleAttackRatePercent: 0,
        extinctionCrestTripleAttackRatePercent: 0,
      },
    },
  };
}

const stageNames = {
  "normal-weapon-skill": "通常攻刃",
  "magna-weapon-skill": "方陣攻刃",
  "ex-weapon-skill": "EX攻刃",
  "normal-stamina": "通常渾身",
  "magna-stamina": "方陣渾身",
  "normal-enmity": "通常背水",
  "elemental-attack": "属性攻撃",
  "crew-ship": "船",
  "crew-furnace": "炉",
  "normal-attack-damage": "ジョブ通常与ダメ",
  "damage-dealt": "与ダメージ",
  "target-element-damage": "対属性与ダメ",
};

const issueNames = {
  "damage-cap-unresolved": "ダメージ上限は未適用です",
  "rounding-order-unresolved": "厳密な途中丸めは未確定です",
  "independent-component-randomness-provisional": "本体と追撃は独立乱数として計算しています",
  "critical-probability-unresolved": "クリティカル発生率の抽選規則は未確定のため、合計期待値には含めていません",
  "flurry-base-rounding-provisional": "通常攻撃の2分割に使う基礎値の丸め順は要検証です",
  "flurry-pursuit-rounding-provisional": "通常本体・追撃の整数化と被ダメージUPの丸めは検証条件外で要検証です",
};

const calculationModelNames = {
  "article-2026-07": "記事モデル（2026-07）",
  "staged-normal-attack-base": "防御先行モデル（旧）",
};

const roundingNames = {
  ceil: "切り上げ",
  floor: "切り捨て",
};

function appliedStageRow(stage) {
  const rounding = roundingNames[stage.rounding];
  return {
    name: `${stageNames[stage.stage] || stage.stage}${rounding ? `（${rounding}）` : ""}`,
    multiplier: stage.multiplier,
    output: stage.outputDamage,
  };
}

function calculationBreakdownRows(baseDamage) {
  if (baseDamage.model !== "article-2026-07" || baseDamage.articleTrace === undefined) {
    return [
      {
        name: `敵防御 ÷ ${numberFormat.format(baseDamage.enemyDefense)}（切り上げ）`,
        multiplier: 1 / baseDamage.enemyDefense,
        output: baseDamage.defenseAdjustedBaseAttack,
      },
      ...baseDamage.stages.map(appliedStageRow),
    ];
  }

  const trace = baseDamage.articleTrace;
  const rows = [
    { name: "表示攻撃力", multiplier: 1, output: trace.displayedAttack },
    { name: "精度処理 ÷ 10（切り上げ）", multiplier: 0.1, output: trace.precisionStep },
  ];
  for (const stage of baseDamage.stages) {
    rows.push(appliedStageRow(stage));
    if (stage.stage === "crew-furnace") {
      rows.push({ name: "精度を戻す × 10", multiplier: 10, output: trace.crewAdjustedAttack });
    }
    if (stage.stage === "elemental-attack") {
      rows.push({
        name: `敵防御 ÷ ${numberFormat.format(baseDamage.enemyDefense)}（丸めなし）`,
        multiplier: 1 / baseDamage.enemyDefense,
        output: trace.prePostCapDamage,
      });
    }
  }
  return rows;
}

function renderLocalResult(result) {
  const body = result.guaranteedCriticalBodyDamageDistribution ?? result.bodyDamageDistribution;
  const critical = result.criticalBodyDamage;
  const limitBonusCritical = result.protagonistLimitBonusCritical;
  const useWeaponCritical = $("weapon-critical-toggle").checked && critical !== undefined;
  const useLimitBonusCritical = $("limit-bonus-critical-toggle").checked && limitBonusCritical !== undefined;
  const selectedCritical = useLimitBonusCritical
    ? useWeaponCritical
      ? limitBonusCritical.combinedWithWeaponSkill
      : limitBonusCritical
    : useWeaponCritical
      ? critical
      : undefined;
  const distribution = selectedCritical?.damageDistribution ?? body;

  $("body-card").classList.toggle("critical-mode", selectedCritical !== undefined);
  $("body-icon").textContent = selectedCritical === undefined
    ? "◇"
    : `×${numberFormat.format(selectedCritical.damageMultiplier ?? selectedCritical.criticalDamageMultiplier)}`;
  $("body-expected").textContent = formatDamage(
    selectedCritical?.nominalDamage ?? body.nominalDamage,
  );
  $("body-range").textContent = `${formatDamage(distribution.minimumDamage)} — ${formatDamage(distribution.maximumDamage)}`;
  const bodyNotes = [];
  if (selectedCritical !== undefined) {
    if (useWeaponCritical) {
      bodyNotes.push(`武器 ${numberFormat.format(critical.effectiveWeaponSkillCriticalRatePercent)}%`);
      if (critical.overcriticalDamageDisplayPercent > 0) {
        bodyNotes.push(`オーバースキル・クリティカル ${numberFormat.format(critical.overcriticalDamageDisplayPercent)}%`);
      }
    }
    if (useLimitBonusCritical) bodyNotes.push("主人公LBは選択項目がすべて発動した場合");
  }
  const supplementalDamage = result.otherWeaponSkills?.supplementalDamage?.effectiveAmount ?? 0;
  if (supplementalDamage > 0) bodyNotes.push(`約定等の固定与ダメ +${formatDamage(supplementalDamage)}`);
  $("body-note").hidden = bodyNotes.length === 0;
  $("body-note").textContent = bodyNotes.join("・");

  const hp = result.protagonistHp;
  $("protagonist-hp").textContent = hp === undefined ? "—" : formatDamage(hp.hp);
  if (hp === undefined) {
    $("protagonist-hp-note").textContent = "主人公HPが未設定です";
  } else {
    const notes = [`基礎HP ${formatDamage(hp.baseHp)}`];
    if (hp.weaponSkillHpPercent > 0) {
      notes.push(`武器スキル +${numberFormat.format(hp.weaponSkillHpPercent)}%`);
    }
    if (hp.hpOverskillPercent !== undefined) notes.push(`武器400%上限・HPオーバースキル ${numberFormat.format(hp.hpOverskillPercent)}%`);
    if (hp.weaponHpReductionPercent) notes.push(`武器HP減少 ${hp.effectiveWeaponHpReductionPercent}%（合計 ${hp.weaponHpReductionPercent}%・別乗算）`);
    if (hp.summonAuraPercent !== 0) {
      notes.push(`召喚石加護 ${numberFormat.format(hp.summonAuraPercent)}%`);
    }
    if ((hp.summonAuraFlatHp ?? 0) > 0) {
      notes.push(`召喚石固定HP +${formatDamage(hp.summonAuraFlatHp)}`);
    }
    if (hp.otherHpPercent) notes.push(`リング・オブ・デス +${numberFormat.format(hp.otherHpPercent)}%（暫定）`);
    if (hp.weaponSkillHpPercent === 0 && hp.summonAuraPercent === 0 && !hp.weaponHpReductionPercent && !hp.otherHpPercent && (hp.summonAuraFlatHp ?? 0) === 0) {
      notes.push("補正なし");
    }
    if (hp.issues.includes("fractional-rounding-unresolved")) notes.push("端数処理は暫定");
    if (hp.issues.includes("hp-reduction-unverified")) notes.push("HP減少の計算枠・丸めは要検証");
    if (hp.issues.includes("weapon-skill-hp-baseline-unresolved")) notes.push("基礎HPの基準は要検証");
    $("protagonist-hp-note").textContent = notes.join("・");
  }

  const criticalRate = critical?.weaponSkillCriticalRatePercent ?? 0;
  const limitBonusRates = limitBonusCritical?.sources.map((source) => source.triggerRatePercent) ?? [];
  $("critical-rate").textContent = [
    ...(criticalRate === 0 ? [] : [`武器 ${numberFormat.format(criticalRate)}%`]),
    ...(limitBonusRates.length === 0 ? [] : [`LB ${limitBonusRates.map((rate) => numberFormat.format(rate)).join("/")}%`]),
  ].join(" / ") || "0%";
  $("critical-rate-note").textContent = critical === undefined && limitBonusCritical === undefined
    ? "現在の敵属性では発動なし"
    : "武器枠と主人公LBは独立抽選・有利属性時";

  const multiattack = result.multiattackRates;
  $("da-rate").textContent = `${numberFormat.format(multiattack.doubleAttackRatePercent)}%`;
  $("ta-rate").textContent = `${numberFormat.format(multiattack.tripleAttackRatePercent)}%`;
  const multiattackNotes = [];
  if (multiattack.issues.includes("job-base-rate-unresolved")) multiattackNotes.push("ジョブ基礎率未解決");
  if (multiattack.issues.includes("character-effects-unresolved")) multiattackNotes.push("キャラ効果未反映");
  if (multiattack.issues.includes("battle-buffs-unresolved")) multiattackNotes.push("バトル中バフ未反映");
  $("multiattack-rate-note").textContent = multiattackNotes.length === 0
    ? "ジョブ・武器スキル"
    : multiattackNotes.join("・");

  const otherSkills = result.otherWeaponSkills;
  const incoming = result.incomingDamage;
  $("protagonist-defense-rate").textContent = incoming === undefined
    ? "—"
    : `+${numberFormat.format(incoming.defensePercent)}%`;
  $("protagonist-defense-note").textContent = incoming === undefined
    ? "ジョブ・コンプリート・LB・大事なもの"
    : incoming.weaponDefensePercent > 0
      ? `基礎 +${numberFormat.format(incoming.baseDefensePercent)}%・武器スキル +${numberFormat.format(incoming.weaponDefensePercent)}%`
      : "ジョブ・コンプリート・LB・大事なもの";
  $("incoming-damage").textContent = incoming === undefined ? "—" : formatDamage(incoming.nominalDamage);
  $("incoming-damage-note").textContent = incoming === undefined
    ? "敵攻撃10,000・乱数範囲 —"
    : `敵攻撃 ${numberFormat.format(incoming.enemyAttack)}・${formatDamage(incoming.minimumDamage)} — ${formatDamage(incoming.maximumDamage)}・属性軽減 ${numberFormat.format(incoming.effectiveElementalDamageReductionPercent)}%`;
  const abilityDamage = result.abilityDamage;
  $("ability-damage-prediction").textContent = abilityDamage === undefined
    ? "—"
    : `${formatDamage(abilityDamage.damageDistribution.minimumDamage)} — ${formatDamage(abilityDamage.damageDistribution.maximumDamage)}`;
  $("ability-damage-note").textContent = abilityDamage === undefined
    ? "アーマーブレイク・計算対象外"
    : `減衰適用（暫定）・アビダメ +${numberFormat.format(abilityDamage.abilityDamageUpPercent)}%（LB +${numberFormat.format(abilityDamage.limitBonusPercent)}%）・アビ上限 +${numberFormat.format(abilityDamage.damageCapUpPercent)}%（LB +${numberFormat.format(abilityDamage.limitBonusDamageCapUpPercent)}%）・固定 +${formatDamage(abilityDamage.supplementalDamagePerHit)}`;
  $("damage-dealt-rate").textContent = `+${numberFormat.format(otherSkills.damageDealt.effectivePercent)}%`;
  $("damage-dealt-note").textContent = "武器スキル・加護後／減衰後段（ダメージ上限は未解決）";
  $("healing-cap-rate").textContent = `+${numberFormat.format(otherSkills.healingCap.effectivePercent)}%`;
  $("healing-cap-note").textContent = otherSkills.healingCap.uncappedPercent > otherSkills.healingCap.effectivePercent
    ? `合計 ${numberFormat.format(otherSkills.healingCap.uncappedPercent)}%・上限100%適用`
    : "スキルによるHP回復の上限・合算上限100%";
  $("debuff-resistance-rate").textContent = `+${numberFormat.format(otherSkills.debuffResistance.effectivePercent)}%`;
  $("debuff-resistance-note").textContent = `成功率100%の弱体を受ける確率 ${numberFormat.format(otherSkills.incomingDebuffSuccessRateAt100Percent)}%（暫定）`;
}

function selectWeaponCritical() {
  if (latestDamageResult === null) return;
  weaponCriticalManuallySelected = true;
  renderLocalResult(latestDamageResult);
}

function selectLimitBonusCritical() {
  if (latestDamageResult === null) return;
  limitBonusCriticalManuallySelected = true;
  renderLocalResult(latestDamageResult);
}

function render(response, predictions) {
  const result = response.result;
  const critical = result.criticalBodyDamage;
  const criticalToggle = $("weapon-critical-toggle");
  const limitBonusCritical = result.protagonistLimitBonusCritical;
  const limitBonusCriticalToggle = $("limit-bonus-critical-toggle");
  const advantageCritical = predictions.advantage.result.criticalBodyDamage;
  const advantageUsesCritical =
    advantageCritical !== undefined && advantageCritical.weaponSkillCriticalRatePercent >= 100;

  latestDamageResult = result;
  $("game-normal-prediction").textContent = formatDamage(
    predictions.normal.result.baseDamage.damageBeforeRandomAndCap,
  );
  $("game-advantage-prediction").textContent = formatDamage(
    advantageUsesCritical
      ? advantageCritical.nominalDamage
      : predictions.advantage.result.baseDamage.damageBeforeRandomAndCap,
  );
  $("game-advantage-note").textContent = advantageUsesCritical
    ? `武器クリティカル ${numberFormat.format(advantageCritical.weaponSkillCriticalRatePercent)}%を反映`
    : "武器クリティカル未反映";

  criticalToggle.disabled = critical === undefined;
  if (critical === undefined) {
    criticalToggle.checked = false;
    weaponCriticalManuallySelected = false;
    $("critical-switch-note").textContent = "有利属性かつ対象スキルがある場合に利用できます";
  } else if (critical.weaponSkillCriticalRatePercent >= 100) {
    criticalToggle.checked = true;
    weaponCriticalManuallySelected = false;
    $("critical-switch-note").textContent = `発生率 ${numberFormat.format(critical.weaponSkillCriticalRatePercent)}%・自動有効`;
  } else {
    if (!weaponCriticalManuallySelected) criticalToggle.checked = false;
    $("critical-switch-note").textContent = `発生率 ${numberFormat.format(critical.weaponSkillCriticalRatePercent)}%`;
  }

  limitBonusCriticalToggle.disabled = limitBonusCritical === undefined;
  if (limitBonusCritical === undefined) {
    limitBonusCriticalToggle.checked = false;
    limitBonusCriticalManuallySelected = false;
    $("limit-bonus-critical-switch-note").textContent = "有利属性かつ対象LBがある場合に利用できます";
  } else {
    if (!limitBonusCriticalManuallySelected) limitBonusCriticalToggle.checked = false;
    const rates = limitBonusCritical.sources.map((source) => `${numberFormat.format(source.triggerRatePercent)}%`);
    $("limit-bonus-critical-switch-note").textContent = `独立抽選 ${rates.join(" / ")}・ONで全項目発動時`;
  }

  renderLocalResult(result);
  $("pattern-count").textContent = `${numberFormat.format(result.bodyDamageDistribution.patternCount)} patterns`;
  $("calculation-model").textContent = calculationModelNames[result.baseDamage.model] || result.baseDamage.model;

  const rows = calculationBreakdownRows(result.baseDamage);
  const stageRows = $("stage-rows");
  stageRows.replaceChildren();
  for (const row of rows) {
    const tableRow = document.createElement("tr");
    for (const value of [row.name, `×${numberFormat.format(row.multiplier)}`, formatDamage(row.output)]) {
      const cell = document.createElement("td");
      cell.textContent = value;
      tableRow.append(cell);
    }
    stageRows.append(tableRow);
  }

  const notices = [
    ...(response.warnings ?? []),
    ...result.issues.map((issue) => issueNames[issue] || issue),
    ...response.deckResolutionIssues.map((issue) => `${issue.path}: ${issue.message}`),
  ];
  $("notice-panel").hidden = notices.length === 0;
  const noticeList = $("notice-list");
  noticeList.replaceChildren();
  for (const notice of notices) {
    const item = document.createElement("li");
    item.textContent = notice;
    noticeList.append(item);
  }
  $("deck-state").textContent = response.deckResolutionIssues.length === 0
    ? "編成を正常に解決しました"
    : `編成を解決しました（確認事項 ${response.deckResolutionIssues.length}件）`;
  $("deck-state").classList.remove("error-text");
}

function applyRequestToForm(request) {
  validateAbilitySelection(request.deckConfig.protagonist, catalogJob(request.deckConfig.protagonist.jobId)?.abilities);
  deckField.value = JSON.stringify(request.deckConfig, null, 2);
  selectedSupportSummon = request.supportSummon ?? null;
  renderWeaponEditor();
  renderSupportSummonEditor();
  renderMemorialItemEditor(request.deckConfig.protagonist.memorialItems);
  renderCrewSupportEditor(request.deckConfig.protagonist.crewSupport ?? defaultCrewSupportSettings());
  renderJobCompletionEditor(request.deckConfig.protagonist.completedJobIds);
  $("player-rank").value = String(request.deckConfig.protagonist.rank ?? 1);
  $("enemy-element").value = request.enemy.elementCode;
  $("enemy-defense").value = String(request.enemy.defense);
  $("enemy-name").value = request.enemy.name || "";
  $("enemy-preset").value = request.enemy.name === "ユーズド・木人" && request.enemy.defense === 10
    ? "used-training-dummy"
    : request.enemy.name === "オールド・木人" && request.enemy.defense === 10
      ? "old-training-dummy"
      : "custom";
  $("protagonist-hp-percent").value = String(request.protagonistCurrentHpPercent ?? 100);
  renderProtagonistHpPercent();
  $("random-min").value = String(request.random?.minimum ?? 0.95);
  $("random-max").value = String(request.random?.maximum ?? 1.05);
  $("random-step").value = String(request.random?.step ?? 0.001);
}

function renderProtagonistHpPercent() {
  $("protagonist-hp-percent-value").textContent = `${$("protagonist-hp-percent").value}%`;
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
  if (latestCalculatorRequest === null || latestCalculationResponse === null || latestPredictionResponses === null) {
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
    modelContext: document.modelContext,
    getCalculatorState: getCalculatorStateForWebMcp,
    calculateCurrentSetup: calculateCurrentSetupForWebMcp,
    onRegistrationError: reportUnexpectedUiError,
  });
}

async function calculate() {
  const button = form.querySelector(".calculate-button");
  button.disabled = true;
  button.classList.add("loading");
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
    rememberSuccessfulCalculation(request, response, predictions);
    // Ignore stale responses after a newer edit; derived values are only a UI cache.
    if (JSON.stringify(buildRequest()) === JSON.stringify(request)) applyCharacterStats(response);
    render(response, predictions);
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "計算に失敗しました";
    $("deck-state").classList.add("error-text");
  } finally {
    button.disabled = false;
    button.classList.remove("loading");
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void calculate();
});
form.addEventListener("input", schedulePersistence);
form.addEventListener("change", schedulePersistence);
$("protagonist-hp-percent").addEventListener("input", () => {
  renderProtagonistHpPercent();
  schedulePersistence();
});
$("protagonist-hp-percent").addEventListener("change", () => void calculate());
$("enemy-element").addEventListener("change", () => void calculate());
$("enemy-preset").addEventListener("change", (event) => {
  if (event.target.value === "old-training-dummy") {
    $("enemy-name").value = "オールド・木人";
    $("enemy-defense").value = "10";
  } else if (event.target.value === "used-training-dummy") {
    $("enemy-name").value = "ユーズド・木人";
    $("enemy-defense").value = "10";
  }
  if (event.target.value !== "custom") void calculate();
});
for (const id of ["enemy-name", "enemy-defense"]) {
  $(id).addEventListener("input", () => { $("enemy-preset").value = "custom"; });
}
$("memorial-item-editor").addEventListener("change", () => {
  renderMemorialItemEditor(readMemorialItemSettings());
  void calculate();
});
$("job-completion-editor").addEventListener("change", () => void calculate());
$("complete-all-jobs").addEventListener("click", () => {
  renderJobCompletionEditor(jobCatalog.map((job) => job.jobId));
  void calculate();
});
$("clear-completed-jobs").addEventListener("click", () => {
  renderJobCompletionEditor([]);
  void calculate();
});
$("include-extinction-crest-local").addEventListener("change", () => void calculate());
$("player-rank").addEventListener("change", () => void calculate());

$("config-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const content = await file.text();
    const parsed = JSON.parse(content);
    if (parsed?.format === CALCULATOR_FORMATION_FORMAT) {
      applyFormationToForm(parseCalculatorFormation(content));
    } else {
      deckField.value = JSON.stringify(parsed, null, 2);
      renderWeaponEditor();
    }
    selectProfile("");
    persistCurrentState("読み込んだ設定を端末に保存しました");
    void calculate();
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "設定を読み込めませんでした";
    $("deck-state").classList.add("error-text");
  } finally {
    event.target.value = "";
  }
});

$("game-deck-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const converted = await postJson("/api/convert-deck", JSON.parse(await file.text()));
    deckField.value = JSON.stringify(converted, null, 2);
    renderWeaponEditor();
    selectProfile("");
    $("deck-state").textContent = "deck.jsonを個人IDを含まない設定へ変換しました";
    $("deck-state").classList.remove("error-text");
    persistCurrentState("変換した編成を端末に保存しました");
    void calculate();
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "変換に失敗しました";
    $("deck-state").classList.add("error-text");
  }
});

$("save-local").addEventListener("click", () => {
  persistCurrentState("この端末に保存しました");
});

$("reset-formation").addEventListener("click", resetFormation);

$("profile-select").addEventListener("change", (event) => {
  selectProfile(event.target.value);
});

$("save-profile").addEventListener("click", saveNamedProfile);
$("load-profile").addEventListener("click", () => void loadNamedProfile());
$("rename-profile").addEventListener("click", renameNamedProfile);
$("delete-profile").addEventListener("click", deleteNamedProfile);

$("save-config").addEventListener("click", () => {
  try {
    const content = JSON.stringify(
      JSON.parse(serializeCalculatorFormation(createCalculatorFormation(buildRequest()))),
      null,
      2,
    );
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(new Blob([content], { type: "application/json" }));
    anchor.download = "gbf-calculator-formation.v2.json";
    anchor.click();
    URL.revokeObjectURL(anchor.href);
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "JSONを保存できませんでした";
    $("deck-state").classList.add("error-text");
  }
});

$("open-battle").addEventListener("click", async () => {
  const button = $("open-battle"); button.disabled = true;
  try {
    let configuredRequest = buildRequest();
    const response = await postJson("/api/calculate", currentTargetRequest(configuredRequest));
    if (JSON.stringify(buildRequest()) !== JSON.stringify(configuredRequest)) throw new Error("計算中に編成が変更されました。もう一度戦闘シミュレートを押してください");
    applyCharacterStats(response);
    configuredRequest = buildRequest();
    const statIssues = battleSetupStatIssues(configuredRequest.deckConfig);
    if (statIssues.length) {
      $("deck-state").textContent = statIssues.join("\n");
      $("deck-state").classList.add("error-text");
      $("deck-state").scrollIntoView({ block: "center" });
      return;
    }
    const request = currentTargetRequest(configuredRequest);
    persistRequest(configuredRequest);
    sessionStorage.setItem(
      BATTLE_SETUP_STORAGE_KEY,
      JSON.stringify({ schemaVersion: 1, request: { ...request, attacker: undefined },
        protagonistMaxHp: response.battleHp.protagonist?.hp,
        initialHpResolved: true,
        protagonistInitialHp: response.battleHp.protagonistStart?.hp,
        characterInitialHp: Object.fromEntries(response.battleHp.characters.map(entry => [entry.slot, entry.start?.hp])),
        characterMaxHp: Object.fromEntries(response.battleHp.characters.map(entry => [entry.slot, entry.result?.hp])),
        enemyMaxHp: request.enemy.maxHp ?? 1_000_000 }),
    );
    window.location.href = "/battle.html";
  } catch (error) {
    $("deck-state").textContent = error instanceof Error ? error.message : "編成を計算できませんでした";
    $("deck-state").classList.add("error-text");
  } finally { button.disabled = false; }
});

$("visual-tab").addEventListener("click", () => setEditorMode("visual"));
$("json-tab").addEventListener("click", () => setEditorMode("json"));
$("weapon-critical-toggle").addEventListener("change", selectWeaponCritical);
$("limit-bonus-critical-toggle").addEventListener("change", selectLimitBonusCritical);
$("close-job-picker").addEventListener("click", () => $("job-picker").close());
$("remove-job").addEventListener("click", removeSelectedJob);
$("job-search").addEventListener("input", (event) => renderJobResults(event.target.value));
$("job-picker").addEventListener("click", (event) => {
  if (event.target === $("job-picker")) $("job-picker").close();
});
$("equipment-strengthening").addEventListener("click", (event) => {
  if (event.target === $("equipment-strengthening")) $("equipment-strengthening").close();
});
$("character-strengthening").addEventListener("click", event => {
  if (event.target === $("character-strengthening")) $("character-strengthening").close();
});
$("character-strengthening").addEventListener("close", () => {
  $("character-strengthening-fields").replaceChildren();
  delete $("character-strengthening").dataset.characterSlot;
});
$("close-character-picker").addEventListener("click", () => $("character-picker").close());
$("remove-character").addEventListener("click", removeSelectedCharacter);
$("character-search").addEventListener("input", (event) => renderCharacterResults(event.target.value));
$("character-picker").addEventListener("click", (event) => {
  if (event.target === $("character-picker")) $("character-picker").close();
});
$("close-picker").addEventListener("click", () => $("weapon-picker").close());
$("remove-weapon").addEventListener("click", removeSelectedWeapon);
$("weapon-search").addEventListener("input", (event) => renderWeaponResults(event.target.value));
$("weapon-picker").addEventListener("click", (event) => {
  if (event.target === $("weapon-picker")) $("weapon-picker").close();
});
$("close-summon-picker").addEventListener("click", () => $("summon-picker").close());
$("remove-summon").addEventListener("click", removeSelectedSummon);
$("summon-search").addEventListener("input", (event) => renderSummonResults(event.target.value));
$("summon-picker").addEventListener("click", (event) => {
  if (event.target === $("summon-picker")) $("summon-picker").close();
});

async function loadCalculatorCatalogs() {
  let lastError;
  for (const delayMs of CATALOG_LOAD_RETRY_DELAYS_MS) {
    if (delayMs > 0) await new Promise((resolve) => window.setTimeout(resolve, delayMs));
    try {
      const [jobResponse, characterResponse, weaponResponse, fallbackWeaponResponse, summonResponse] = await Promise.all([
        fetch("/api/catalog/jobs"),
        fetch("/api/catalog/characters"),
        fetch("/api/catalog/weapons"),
        fetch("/api/catalog/job-fallback-weapons"),
        fetch("/api/catalog/summons"),
      ]);
      if (!jobResponse.ok || !characterResponse.ok || !weaponResponse.ok || !fallbackWeaponResponse.ok || !summonResponse.ok) {
        throw new Error("編成カタログを読み込めませんでした");
      }
      const [jobs, characters, weapons, fallbackWeapons, summons] = await Promise.all([
        jobResponse.json(),
        characterResponse.json(),
        weaponResponse.json(),
        fallbackWeaponResponse.json(),
        summonResponse.json(),
      ]);
      const catalogs = [jobs.jobs, characters.characters, weapons.weapons, fallbackWeapons.weapons, summons.summons];
      if (catalogs.some((catalog) => !Array.isArray(catalog) || catalog.length === 0)) {
        throw new Error("編成カタログが空です");
      }
      [jobCatalog, characterCatalog, weaponCatalog, fallbackWeaponCatalog, summonCatalog] = catalogs;
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("編成カタログを読み込めませんでした");
}

async function initialize() {
  for (const key of LEGACY_CALCULATOR_STORAGE_KEYS) localStorage.removeItem(key);
  renderCrewSupportEditor(readDeckConfig().protagonist.crewSupport);
  renderMemorialItemEditor(readDeckConfig().protagonist.memorialItems);
  try {
    await loadCalculatorCatalogs();
  } catch (error) {
    const reason = error instanceof Error ? error.message : "編成カタログを読み込めませんでした";
    $("deck-state").textContent = `${reason}。保存状態は変更していません。サーバ起動後に再読み込みしてください`;
    $("deck-state").classList.add("error-text");
    setPersistenceStatus("カタログ未取得のため自動保存を停止しています", true);
    restoreNamedProfiles();
    return;
  }
  renderJobCompletionEditor(readDeckConfig().protagonist.completedJobIds);
  restorePersistedState();
  restoreNamedProfiles();
  persistenceReady = true;
  renderWeaponEditor();
  renderSupportSummonEditor();
  await calculate();
  registerWebMcpTools();
}

void initialize();
