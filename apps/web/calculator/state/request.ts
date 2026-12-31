import type { Payload } from "@gbf/ui/payload";
import type { CalculatorDeckConfig } from "@gbf/calculator/types/index.js";
import { USED_LIGNOID_ATTACK } from "@gbf/calculator/damage/common/incomingDamageBase.js";
import { findTrial, trialPresetById } from "../../shared/trialPresets";
import { findEnemyPreset } from "../../shared/enemyPresets";
import { screenState, setFields } from "../screen";
import { publish, currentFormation, readDeckConfig, writeDeckConfig, setSupportSummon } from "../formation";
import { validateAbilitySelection } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { createCalculatorEnvironment } from "@gbf/storage/calculatorStateStorage.js";
import { PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS } from "@gbf/calculator/protagonist/protagonistLimitBonusCatalog.js";
import {
  rebaseProtagonistForCompletionBonusChange,
  rebaseProtagonistForRankChange,
} from "@gbf/calculator/protagonist/summonStatContribution.js";
import {
  calculateMemorialItemModifiers,
  excludesExtinctionCrest,
  defaultMemorialItemSettings,
} from "@gbf/calculator/environment/memorialItemConfig.js";
import {
  calculateCrewSupportEffects,
  normalizeCrewSupportSettings,
} from "@gbf/calculator/environment/crewSupportConfig.js";
import {
  calculateJobCompletionBonuses,
  normalizeCompletedJobIds,
} from "@gbf/calculator/protagonist/jobCompletionBonusConfig.js";
import {
  calculateJobGrowthBonuses,
  normalizeJobGrowthLevels,
} from "@gbf/calculator/protagonist/jobGrowthConfig.js";
import { jobCatalog, weaponCatalog, fallbackWeaponCatalog, catalogJob } from "./catalogs.js";
import { applyEquipmentRules, normalizeFormation } from "./equipment.js";

function readCrewSupportSettings() {
  return currentFormation().crew;
}

function readCompletedJobIds() {
  return currentFormation().completed ?? [];
}

export function renderJobCompletionEditor(value: unknown) {
  publish({ completed: normalizeCompletedJobIds(value, jobCatalog) });
}

export function loadPersonalBonuses(crew?: Payload, memorial?: Payload, characterBonuses?: Payload) {
  const defaults = defaultMemorialItemSettings();
  publish({
    crew: normalizeCrewSupportSettings(crew),
    characterBonuses,
    memorial: { ...defaults, ...memorial, items: { ...defaults.items, ...memorial?.items } },
  });
}

function currentMainWeaponKindCode(config: CalculatorDeckConfig) {
  const main = config.weapons.find((weapon: Payload) => weapon.position === "main");
  const catalog = main?.isJobFallback ? fallbackWeaponCatalog : weaponCatalog;
  return catalog.find((weapon) => weapon.weaponId === main?.weaponId)?.weaponKindCode;
}

function mainWeaponCompletionAttackContribution(config: CalculatorDeckConfig, amountPercent: number) {
  const main = config.weapons.find((weapon: Payload) => weapon.position === "main");
  if (
    main?.attackOverride === undefined ||
    !Number.isFinite(main.attackOverride) ||
    !Number.isFinite(amountPercent)
  )
    return 0;
  return Math.round((main.attackOverride * amountPercent) / 100);
}

function renderJobCompletionSummary(
  completedJobIds: string[],
  config: CalculatorDeckConfig,
  currentHpPercent = 100,
) {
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

export function renderEnvironment(environment: Payload) {
  // Let buildRequest recalculate bonuses against the current party and enemy.
  setFields({ "player-rank": String(environment.protagonist?.rank ?? 1) });
  renderJobCompletionEditor(environment.protagonist?.completedJobIds);
  loadPersonalBonuses(environment.crewSupport, environment.memorialItems, environment.characterBonuses);
  setFields({ "random-min": String(environment.random?.minimum ?? 0.95) });
  setFields({ "random-max": String(environment.random?.maximum ?? 1.05) });
  setFields({ "random-step": String(environment.random?.step ?? 0.001) });
}

function numberValue(id: keyof ReturnType<typeof screenState>["fields"]) {
  const value = Number(screenState().fields[id]);
  return Number.isFinite(value) ? value : 0;
}

function readMemorialItemSettings() {
  return currentFormation().memorial;
}

export function buildRequest() {
  const trial = trialPresetById(screenState().fields["enemy-preset"]);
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
  deckConfig.protagonist.characterBonuses = currentFormation().characterBonuses;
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
  deckConfig.protagonist.jobCompletionOverdriveSuppression = completion.totals.overdriveSuppression ?? 0;
  writeDeckConfig(deckConfig);
  const enemyName = screenState().fields["enemy-name"].trim() || undefined;
  if (deckConfig.protagonist.memorialItems && excludesExtinctionCrest({ name: enemyName })) {
    deckConfig.protagonist.memorialItems = { ...deckConfig.protagonist.memorialItems, includeExtinctionCrestInLocalResults: false };
  }
  const memorialModifiers = calculateMemorialItemModifiers(
    deckConfig.protagonist.memorialItems,
    deckConfig.protagonist.elementCode ?? "",
    screenState().fields["enemy-element"],
  );
  const {
    defensePercent: memorialDefensePercent,
    incomingElementalDamageReductionPercents: memorialReductionPercents,
    ...outgoingMemorialModifiers
  } = memorialModifiers;
  const crewSupportEffects = calculateCrewSupportEffects(deckConfig.protagonist.crewSupport);
  const otherLevels = deckConfig.protagonist.otherLimitBonusLevels ?? {};
  const otherLimitBonusAmount = (id: string) => {
    const definition = PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS.find((entry) => entry.id === id);
    return definition?.values[otherLevels[id] ?? 0] ?? 0;
  };
  const abilityDamageLimitBonusPercent = ["5", "32"].reduce((sum, id) => sum + otherLimitBonusAmount(id), 0);
  const abilityDamageCapLimitBonusPercent = ["84", "89"].reduce((sum, id) => sum + otherLimitBonusAmount(id), 0);
  return {
    schemaVersion: 1,
    deckConfig,
    protagonistCurrentHpPercent: currentHpPercent,
    ...(numberValue("enemyBountyLevel") || screenState().fields.enemyBlinded || screenState().fields.enemyCharmed || screenState().fields.enemyInOverdrive === "1" || screenState().fields.flare
      ? { battleEffects: { enemyBountyLevel: numberValue("enemyBountyLevel"), enemyBlinded: !!screenState().fields.enemyBlinded, enemyCharmed: !!screenState().fields.enemyCharmed,
          ...(screenState().fields.enemyInOverdrive === "1" ? { enemyInOverdrive: true } : {}),
          flare: !!screenState().fields.flare } } : {}),
    supportSummon: currentFormation().support ?? undefined,
    enemy: {
      ...(screenState().fields.enemyInOverdrive === "none" ? { hasModeGauge: false } : {}),
      name: enemyName,
      elementCode: screenState().fields["enemy-element"],
      defense: numberValue("enemy-defense"),
      ...(trial?.maxHp != null ? { maxHp: trial.maxHp } : {}),
      attack:
        screenState().fields["enemy-preset"] === "used-training-dummy"
          ? USED_LIGNOID_ATTACK
          : screenState().fields["enemy-preset"] === "old-training-dummy"
            ? 0
            : 10_000,
    },
    modifiers: {
      ...outgoingMemorialModifiers,
      shipAttackPercent: crewSupportEffects.shipAttackPercent,
      furnaceAttackPercent: crewSupportEffects.furnaceAttackPercent,
      jobNormalAttackDamagePercent:
        deckConfig.protagonist.nonClassVNormalAttackDamagePercent ?? completion.totals.normalAttackDamage ?? 0,
      abilityDamagePercent: outgoingMemorialModifiers.abilityDamagePercent ?? 0,
      abilityDamageLimitBonusPercent,
      abilityDamageCapPercent: outgoingMemorialModifiers.abilityDamageCapPercent ?? 0,
      abilityDamageCapLimitBonusPercent,
      incomingDamageModifierMode: "additional",
      // The defense preview and each incoming hit evaluate Doctor at their own HP.
      protagonistDefensePercent:
        growth.totals.defensePercent + (completion.totals.defense ?? 0) + memorialDefensePercent
        - (currentHpPercent === 100 ? completion.fullHpDefensePercent : 0),
      incomingElementalDamageReductionPercents: memorialReductionPercents,
    },
    random: {
      minimum: numberValue("random-min"),
      maximum: numberValue("random-max"),
      step: numberValue("random-step"),
    },
  };
}

export function applyRequestToForm(request: ReturnType<typeof buildRequest>) {
  validateAbilitySelection(
    request.deckConfig.protagonist,
    catalogJob(request.deckConfig.protagonist.jobId)?.abilities,
  );
  setSupportSummon(request.supportSummon);
  writeDeckConfig(request.deckConfig);
  publish({ stats: [], battleHp: [], dialog: null });
  normalizeFormation();

  renderEnvironment(createCalculatorEnvironment(request));
  setFields({ "enemy-element": request.enemy.elementCode,
    enemyBountyLevel: String(request.battleEffects?.enemyBountyLevel ?? 0),
    enemyBlinded: request.battleEffects?.enemyBlinded ? "1" : "", enemyCharmed: request.battleEffects?.enemyCharmed ? "1" : "",
    enemyInOverdrive: request.enemy.hasModeGauge === false ? "none" : request.battleEffects?.enemyInOverdrive ? "1" : "",
    flare: request.battleEffects?.flare ? "1" : "" });
  setFields({ "enemy-defense": String(request.enemy.defense) });
  setFields({ "enemy-name": request.enemy.name || "" });
  const name = request.enemy.name ?? "";
  const trial = findTrial(name);
  const matchesTrial = trial?.maxHp != null
    ? trial.maxHp === request.enemy.maxHp
    : trial?.defense == null || trial.defense === request.enemy.defense;
  setFields({
    "enemy-preset": trial && matchesTrial
      ? trial.id : findEnemyPreset(name, request.enemy.elementCode)?.imageId ?? "custom",
  });
  setFields({ "protagonist-hp-percent": String(request.protagonistCurrentHpPercent ?? 100) });
}
