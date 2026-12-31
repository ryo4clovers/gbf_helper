import { normalizeAbilityId, selectableAbilityId } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { legacySummonStage } from "@gbf/calculator/summon/supportSummonLevels.js";
import { isCharacterBonuses } from "@gbf/calculator/environment/characterBonuses.js";
import type { CalculatorDeckConfig } from "@gbf/calculator/types/index.js";
type DataRecord = Record<string, unknown>;
type DeckRequest = { schemaVersion: number; deckConfig: CalculatorDeckConfig; supportSummon?: DataRecord; modifiers?: DataRecord; random?: DataRecord };

import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "@gbf/calculator/protagonist/protagonistDisplayedStats.js";
import { PROTAGONIST_OTHER_LIMIT_BONUS_IDS } from "@gbf/calculator/protagonist/protagonistLimitBonusCatalog.js";

export const CALCULATOR_FORMATION_STORAGE_KEY = "gbf-helper-calculator-formation-v2";
export const CALCULATOR_FORMATION_FORMAT = "gbf-helper-calculator-formation";
export const CALCULATOR_ENVIRONMENT_STORAGE_KEY = "gbf-helper-calculator-environment-v1";
export const CALCULATOR_ENVIRONMENT_FORMAT = "gbf-helper-calculator-environment";
export const CALCULATOR_PROFILES_STORAGE_KEY = "gbf-helper-calculator-formation-profiles-v2";
export const CALCULATOR_PROFILES_FORMAT = "gbf-helper-calculator-formation-profiles";
export const LEGACY_CALCULATOR_STORAGE_KEYS = [
  "gbf-helper-calculator-state-v1",
  "gbf-helper-calculator-profiles-v1",
];

function isRecord(value: unknown): value is DataRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick(value: object | undefined, keys: string[]) {
  const source = isRecord(value) ? value : undefined;
  return Object.fromEntries(keys.flatMap((key) => source?.[key] === undefined ? [] : [[key, source[key]]]));
}

const protagonistKeys = [
  "abilityIds",
  "attackLimitBonusLevel", "hpLimitBonusLevel", "hp2LimitBonusLevel", "otherLimitBonusLevels",
  ...PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey }) => fieldKey),
  ...PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey }) => fieldKey),
  ...PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey }) => fieldKey),
  ...PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey }) => fieldKey),
  ...PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS.map(({ fieldKey }) => fieldKey),
  "elementCode", "jobId", "jobNameHint", "jobLevel", "masterLevel", "perfectionProofLevel", "shieldCount",
];

function sanitizeOtherLimitBonusLevels(value: unknown) {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("その他LBの設定が正しくありません");
  const levels: Record<string, number> = {};
  for (const [id, level] of Object.entries(value)) {
    if (!PROTAGONIST_OTHER_LIMIT_BONUS_IDS.has(id)
      || typeof level !== "number" || !Number.isInteger(level)
      || level < 0
      || level > 3) {
      throw new Error(`その他LB.${id} は既知の項目に対する0〜3の整数である必要があります`);
    }
    if (level > 0) levels[id] = level;
  }
  return levels;
}
const weaponKeys = [
  "slot", "position", "weaponId", "isJobFallback", "nameHint", "level", "skillLevel", "uncapLevel", "plusMark", "awakening",
  "axAttackPercent", "axAbilityCapPercent",
];
const summonKeys = ["slot", "position", "summonId", "nameHint", "level", "uncapLevel", "transcendenceStage", "plusMark"];
const characterKeys = ["slot", "position", "characterId", "nameHint", "level", "uncapLevel", "plusMark",
  "displayedStatMode", "statsBeforeBonuses", "limitBonuses", "awakening", "mastery", "artifact", "perpetuityRing", "elementCode"];
const personalProtagonistKeys = [
  "rank", "jobCompletionDoubleAttackRate", "jobCompletionTripleAttackRate", "masterBonusAttackPercent", "masterBonusHpPercent", "masterBonusDefensePercent",
  "attackOverride", "hpOverride", "memorialItems", "crewSupport", "completedJobIds", "mainWeaponCompletionAttackContribution",
  "jobGrowthAttackContribution", "jobGrowthHpContribution", "characterBonuses",
];
const environmentProtagonistKeys = [
  "rank", "jobCompletionDoubleAttackRate", "jobCompletionTripleAttackRate", "masterBonusAttackPercent", "masterBonusHpPercent", "masterBonusDefensePercent",
];
const modifierKeys = [
  "shipAttackPercent", "furnaceAttackPercent", "jobNormalAttackDamagePercent",
];
const randomKeys = ["minimum", "maximum", "step"];

function pickFiniteNumbers(source: DataRecord | undefined, keys: string[], label: string) {
  const picked = pick(source, keys);
  for (const [key, value] of Object.entries(picked)) {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new Error(`${label}.${key} は有限の数値である必要があります`);
    }
  }
  return picked as Record<string, number>;
}

function sanitizeMemorialItems(value: unknown) {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !isRecord(value.items)) throw new Error("大事なもの設定が正しくありません");
  const items: Record<string, DataRecord> = {};
  for (const [id, raw] of Object.entries(value.items)) {
    if (!/^\d+$/.test(id) || !isRecord(raw) || typeof raw.enabled !== "boolean") {
      throw new Error("大事なものの項目設定が正しくありません");
    }
    const item: DataRecord = { enabled: raw.enabled };
    for (const key of ["hpEnabled", "damageEnabled"]) {
      if (raw[key] !== undefined) {
        if (typeof raw[key] !== "boolean") throw new Error(`大事なもの.${id}.${key} は真偽値である必要があります`);
        item[key] = raw[key];
      }
    }
    for (const key of ["level", "amountPercent"]) {
      if (raw[key] !== undefined) {
        if (typeof raw[key] !== "number" || !Number.isFinite(raw[key]) || raw[key] < 0) {
          throw new Error(`大事なもの.${id}.${key} は0以上の有限数である必要があります`);
        }
        item[key] = raw[key];
      }
    }
    items[id] = item;
  }
  return {
    includeExtinctionCrestInLocalResults: value.includeExtinctionCrestInLocalResults !== false,
    items,
  };
}

const crewSupportKeys = ["airshipEnabled", "rainbowFurnaceEnabled", "copperGongEnabled", "potionMakerEnabled"];

function sanitizeCrewSupport(value: unknown) {
  if (value === undefined) return undefined;
  if (!isRecord(value)) throw new Error("騎空団サポート設定が正しくありません");
  const sanitized: Record<string,boolean> = {};
  for (const key of crewSupportKeys) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") {
      throw new Error(`騎空団サポート.${key} は真偽値である必要があります`);
    }
    sanitized[key] = value[key] ?? true;
  }
  return sanitized;
}

function assertEnvironment(environment: unknown) {
  if (!isRecord(environment) || environment.schemaVersion !== 1) {
    throw new Error("保存データの個別環境形式が正しくありません");
  }
  if (!isRecord(environment.protagonist) || !isRecord(environment.modifiers) || !isRecord(environment.random)) {
    throw new Error("保存データの個別環境設定が正しくありません");
  }
  const bonuses = environment.characterBonuses;
  if (bonuses !== undefined && !isCharacterBonuses(bonuses)) throw new Error("キャラの環境設定が正しくありません");
  const protagonist: { rank?: number; completedJobIds?: string[] } & DataRecord = pickFiniteNumbers(environment.protagonist, environmentProtagonistKeys, "protagonist");
  if (environment.protagonist.completedJobIds !== undefined) {
    if (!Array.isArray(environment.protagonist.completedJobIds) || environment.protagonist.completedJobIds.some((id) => typeof id !== "string" || id.trim() === "")) {
      throw new Error("protagonist.completedJobIds はジョブIDの配列である必要があります");
    }
    protagonist.completedJobIds = [...new Set(environment.protagonist.completedJobIds)];
  }
  if (protagonist.rank !== undefined && (!Number.isInteger(protagonist.rank) || protagonist.rank < 1 || protagonist.rank > 425)) {
    throw new Error("protagonist.rank は1〜425の整数である必要があります");
  }
  const random = pickFiniteNumbers(environment.random, randomKeys, "random");
  const { minimum = 0.95, maximum = 1.05, step = 0.001 } = random;
  if (minimum <= 0 || maximum < minimum || step <= 0) throw new Error("乱数の範囲または刻みが正しくありません");
  return {
    schemaVersion: 1,
    protagonist,
    ...(environment.memorialItems === undefined ? {} : { memorialItems: sanitizeMemorialItems(environment.memorialItems) }),
    ...(environment.crewSupport === undefined ? {} : { crewSupport: sanitizeCrewSupport(environment.crewSupport) }),
    ...(bonuses === undefined ? {} : { characterBonuses: structuredClone(bonuses) }),
    modifiers: pickFiniteNumbers(environment.modifiers, modifierKeys, "modifiers"),
    random,
  };
}

function assertFormation(formation: unknown) {
  if (!isRecord(formation) || formation.schemaVersion !== 1 || !isRecord(formation.deckConfig)) {
    throw new Error("保存データの編成形式が正しくありません");
  }
  const deck = formation.deckConfig;
  if (deck.schemaVersion !== 1 || deck.format !== "gbf-helper-calculator-deck" || !isRecord(deck.protagonist)) {
    throw new Error("保存データの編成設定が正しくありません");
  }
  if (!Array.isArray(deck.weapons) || !Array.isArray(deck.summons) || !Array.isArray(deck.characters)) {
    throw new Error("保存データの装備またはキャラクター形式が正しくありません");
  }
  if (formation.supportSummon !== undefined && !isRecord(formation.supportSummon)) {
    throw new Error("保存データのサポート召喚石形式が正しくありません");
  }
  const otherLimitBonusLevels = sanitizeOtherLimitBonusLevels(deck.protagonist.otherLimitBonusLevels);
  const normalizedProtagonist = { ...deck.protagonist };
  const rawIds = normalizedProtagonist.abilityIds ?? [];
  const abilityIds = Array.isArray(rawIds) ? rawIds.map(id => typeof id === "string" ? normalizeAbilityId(id) : id) : rawIds;
  if (!Array.isArray(abilityIds) || abilityIds.length > 3 || abilityIds.some(id => id !== null && (typeof id !== "string" || !selectableAbilityId.test(id)))
    || new Set(abilityIds.filter(Boolean)).size !== abilityIds.filter(Boolean).length) {
    throw new Error("主人公アビリティの保存形式が正しくありません");
  }
  // Old formations did not contain equipment choices: migrate to empty slots.
  normalizedProtagonist.abilityIds = [...abilityIds];
  if (normalizedProtagonist.hp2LimitBonusLevel === undefined
    && otherLimitBonusLevels?.["103"] !== undefined) {
    normalizedProtagonist.hp2LimitBonusLevel = otherLimitBonusLevels["103"];
  }
  if (otherLimitBonusLevels !== undefined) delete otherLimitBonusLevels["103"];
  if (otherLimitBonusLevels !== undefined && Object.keys(otherLimitBonusLevels).length > 0) {
    normalizedProtagonist.otherLimitBonusLevels = otherLimitBonusLevels;
  } else {
    delete normalizedProtagonist.otherLimitBonusLevels;
  }
  return {
    ...formation,
    ...(formation.supportSummon === undefined ? {} : { supportSummon: formation.supportSummon }),
    deckConfig: {
      ...deck,
      weapons: deck.weapons,
      summons: deck.summons,
      characters: deck.characters,
      protagonist: normalizedProtagonist,
    },
  };
}

/** Extracts formation choices without calculated stats, account environment, enemy, or random settings. */
export function createCalculatorFormation(request: DeckRequest) {
  if (!isRecord(request) || request.schemaVersion !== 1 || !isRecord(request.deckConfig)) {
    throw new Error("計算リクエストの形式が正しくありません");
  }
  const deck = request.deckConfig;
  const support = request.supportSummon;
  const supportSummon = support && pick(support, ["summonId", "nameHint", "uncapLevel", "transcendenceStage"]);
  if (supportSummon?.uncapLevel === 6 && supportSummon.transcendenceStage == null) {
    supportSummon.transcendenceStage = legacySummonStage(typeof support?.level === "number" ? support.level : undefined);
  }
  return assertFormation({
    schemaVersion: 1,
    deckConfig: {
      schemaVersion: 1,
      format: "gbf-helper-calculator-deck",
      ...pick(deck, ["name"]),
      protagonist: pick(deck.protagonist, protagonistKeys),
      weapons: (deck.weapons ?? []).map((entry) => pick(entry, weaponKeys)),
      summons: (deck.summons ?? []).map((entry) => pick(entry, summonKeys)),
      characters: (deck.characters ?? []).map((entry) => pick(entry, characterKeys)),
    },
    ...(supportSummon ? { supportSummon } : {}),
  });
}

/** Applies choices while retaining non-persisted personal/runtime values in memory. */
export function mergeCalculatorFormation<T extends DeckRequest>(currentRequest: T, formation: unknown) {
  const saved = assertFormation(formation);
  const currentDeck = currentRequest.deckConfig;
  const retainStats = (entries: object[], savedEntries: DataRecord[], idKey: string) => savedEntries.map((entry) => {
    const current = entries.find((candidate) =>
      isRecord(candidate) && candidate[idKey] === entry[idKey] && candidate.slot === entry.slot && candidate.position === entry.position,
    );
    return { ...pick(current, ["attackOverride", "hpOverride"]), ...entry };
  });
  return {
    ...currentRequest,
    deckConfig: {
      ...saved.deckConfig,
      protagonist: {
        ...pick(currentDeck.protagonist, personalProtagonistKeys),
        ...saved.deckConfig.protagonist,
      },
      weapons: retainStats(currentDeck.weapons ?? [], saved.deckConfig.weapons, "weaponId"),
      summons: retainStats(currentDeck.summons ?? [], saved.deckConfig.summons, "summonId"),
      characters: retainStats(currentDeck.characters ?? [], saved.deckConfig.characters, "characterId"),
    },
    supportSummon: saved.supportSummon,
  };
}

/** Extracts account-specific bonuses and local calculation settings independently of formation and enemy data. */
export function createCalculatorEnvironment(request: DeckRequest) {
  if (!isRecord(request) || request.schemaVersion !== 1 || !isRecord(request.deckConfig?.protagonist)) {
    throw new Error("計算リクエストの形式が正しくありません");
  }
  return assertEnvironment({
    schemaVersion: 1,
    protagonist: {
      ...pick(request.deckConfig.protagonist, environmentProtagonistKeys),
      ...pick(request.deckConfig.protagonist, ["completedJobIds"]),
    },
    memorialItems: request.deckConfig.protagonist.memorialItems,
    crewSupport: request.deckConfig.protagonist.crewSupport,
    characterBonuses: request.deckConfig.protagonist.characterBonuses,
    modifiers: pick(request.modifiers, modifierKeys),
    random: pick(request.random, randomKeys),
  });
}

/** Applies personal environment values without replacing formation, enemy, or calculated runtime stats. */
export function mergeCalculatorEnvironment<T extends DeckRequest>(currentRequest: T, environment: unknown) {
  const saved = assertEnvironment(environment);
  return {
    ...currentRequest,
    deckConfig: {
      ...currentRequest.deckConfig,
      protagonist: {
        ...currentRequest.deckConfig.protagonist,
        ...saved.protagonist,
        ...(saved.memorialItems === undefined ? {} : { memorialItems: saved.memorialItems }),
        ...(saved.crewSupport === undefined ? {} : { crewSupport: saved.crewSupport }),
        characterBonuses: saved.characterBonuses,
      },
    },
    modifiers: { ...currentRequest.modifiers, ...saved.modifiers },
    random: { ...currentRequest.random, ...saved.random },
  };
}

function assertCalculatorProfile(profile: unknown) {
  if (!isRecord(profile) || typeof profile.id !== "string" || profile.id.trim() === "") {
    throw new Error("名前付き保存のIDが正しくありません");
  }
  if (typeof profile.name !== "string" || profile.name.trim() === "" || profile.name.trim().length > 80) {
    throw new Error("保存名は1〜80文字で入力してください");
  }
  if (typeof profile.updatedAt !== "string" || !Number.isFinite(Date.parse(profile.updatedAt))) {
    throw new Error("名前付き保存の更新日時が正しくありません");
  }
  const formation = assertFormation(profile.formation);
  return { ...profile, id: profile.id, name: profile.name.trim(), formation };
}

export function nextPartyName(profiles: { name: string }[]) {
  let max = 0;
  for (const { name } of profiles) {
    const match = /^party_(\d+)$/.exec(name);
    if (match && Number.isSafeInteger(Number(match[1]))) max = Math.max(max, Number(match[1]));
  }
  return "party_" + (max + 1);
}

export function formationFileName(name: string, profiles: {name: string}[]) {
  const base = name.trim().replace(/\.json$/i, "").replace(/[\\/:*?"<>|]/g, "_").trim();
  return (base || nextPartyName(profiles)) + ".json";
}

export function serializeCalculatorFormation(formation: unknown) {
  return JSON.stringify({ schemaVersion: 2, format: CALCULATOR_FORMATION_FORMAT, formation: assertFormation(formation) });
}

export function parseCalculatorFormation(serialized: string) {
  const state = JSON.parse(serialized);
  if (!isRecord(state) || state.schemaVersion !== 2 || state.format !== CALCULATOR_FORMATION_FORMAT) {
    throw new Error("ローカル計算機の編成保存データではありません");
  }
  return assertFormation(state.formation);
}

export function serializeCalculatorEnvironment(environment: unknown) {
  return JSON.stringify({
    schemaVersion: 1,
    format: CALCULATOR_ENVIRONMENT_FORMAT,
    environment: assertEnvironment(environment),
  });
}

export function parseCalculatorEnvironment(serialized: string) {
  const state = JSON.parse(serialized);
  if (!isRecord(state) || state.schemaVersion !== 1 || state.format !== CALCULATOR_ENVIRONMENT_FORMAT) {
    throw new Error("ローカル計算機の個別環境保存データではありません");
  }
  return assertEnvironment(state.environment);
}

export function serializeCalculatorProfiles(profiles: unknown) {
  if (!Array.isArray(profiles)) throw new Error("名前付き保存の一覧形式が正しくありません");
  const validated = profiles.map(assertCalculatorProfile);
  if (new Set(validated.map((profile) => profile.id)).size !== validated.length) {
    throw new Error("名前付き保存のIDが重複しています");
  }
  return JSON.stringify({ schemaVersion: 2, format: CALCULATOR_PROFILES_FORMAT, profiles: validated });
}

export function parseCalculatorProfiles(serialized: string) {
  const stored = JSON.parse(serialized);
  if (!isRecord(stored) || stored.schemaVersion !== 2 || stored.format !== CALCULATOR_PROFILES_FORMAT) {
    throw new Error("ローカル計算機の名前付き編成データではありません");
  }
  return JSON.parse(serializeCalculatorProfiles(stored.profiles)).profiles;
}

export function upsertCalculatorProfile(profiles: DataRecord[], profile: unknown) {
  const validatedProfile = assertCalculatorProfile(profile);
  return [validatedProfile, ...profiles.filter((candidate) => candidate.id !== validatedProfile.id)];
}

export function removeCalculatorProfile(profiles: DataRecord[], profileId: string) {
  if (!Array.isArray(profiles)) throw new Error("名前付き保存の一覧形式が正しくありません");
  return profiles.filter((profile) => profile.id !== profileId);
}
