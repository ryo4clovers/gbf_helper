import {
  PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_LIMIT_BONUS_VALUES as values,
  PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS,
} from "@gbf/calculator/protagonist/protagonistDisplayedStats.js";
import { PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS } from "@gbf/calculator/protagonist/protagonistLimitBonusCatalog.js";

type ProficiencyTarget = typeof PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS[number]["target"];
type Primary = { limitBonusId: string; fieldKey: string; label: string; target?: ProficiencyTarget };
function primary(entries: readonly Primary[], kind: keyof typeof values, unit = "%") {
  return entries.map(({ limitBonusId, fieldKey, label, target }) => ({
    id: limitBonusId, field: fieldKey, label, target, unit, values: values[kind], connected: true,
  }));
}

export type Bonus = {
  target?: ProficiencyTarget;
  id: string;
  field?: string;
  label: string;
  values: readonly number[];
  unit: string;
  connected: boolean;
  requiredRank?: number;
  connectionScope?: string;
};

const definitions: Bonus[] = [
  ...primary([{ limitBonusId: "1", fieldKey: "attackLimitBonusLevel", label: "攻撃力" }], "attack", ""),
  ...primary(PROTAGONIST_ELEMENT_ATTACK_LIMIT_BONUS_DEFINITIONS, "elementAttack"),
  ...primary(PROTAGONIST_PROFICIENCY_ATTACK_LIMIT_BONUS_DEFINITIONS, "proficiencyAttack"),
  ...primary(PROTAGONIST_MULTIATTACK_LIMIT_BONUS_DEFINITIONS, "multiattack"),
  ...primary(PROTAGONIST_CRITICAL_LIMIT_BONUS_DEFINITIONS, "critical"),
  ...primary([
    { limitBonusId: "3", fieldKey: "hpLimitBonusLevel", label: "HP" },
    { limitBonusId: "103", fieldKey: "hp2LimitBonusLevel", label: "HP II" },
    ...PROTAGONIST_PARTY_HP_LIMIT_BONUS_DEFINITIONS,
  ], "hp", ""),
  ...PROTAGONIST_OTHER_LIMIT_BONUS_DEFINITIONS,
];
const bonusById = new Map(definitions.map(entry => [Number(entry.id), entry]));

// Display order from the supplied group_list. Catalog categories still drive calculations.
function group(id: number, label: string, ids: number[]) {
  return { id, label, entries: ids.map(key => {
    const entry = bonusById.get(key);
    if (!entry) throw new Error("Unknown protagonist LB: " + key);
    return entry;
  }) };
}

export const bonusGroups = [
  group(1, "攻撃力・属性攻撃", [1, 9, 67, 106, 10, 68, 107, 11, 69, 108, 12, 70, 109, 13, 71, 110, 14, 72, 111]),
  group(2, "アビリティ・奥義・チェインバースト", [5, 32, 21, 35, 41, 91, 37, 74]),
  group(3, "ダメージ上限", [36, 39, 118, 84, 89, 85, 105]),
  group(4, "得意武器攻撃", [22, 30, 64, 23, 31, 65, 83, 97]),
  group(5, "連続攻撃確率・弱体成功率", [24, 33, 102, 34, 88, 8, 92]),
  group(6, "クリティカル確率", [27, 38, 99]),
  group(7, "防御力・属性軽減", [2, 29, 81, 98, 15, 75, 112, 16, 76, 113, 17, 77, 114, 18, 78, 115, 19, 79, 116, 20, 80, 117]),
  group(8, "HP", [3, 103, 28, 40, 73]),
  group(9, "回復性能・弱体耐性", [4, 90, 101, 7, 104]),
  group(11, "その他", [6, 59, 87, 100]),
];

const jobOnly: Record<string, Bonus> = {
  "230201": { id: "25", label: "剣気上限", connected: true, connectionScope: "剣気の全回復時の上限（下書き）", values: [0, 1, 2, 3], unit: "" },
  "230301": { id: "82", label: "剣気上限", connected: true, connectionScope: "剣気の全回復時の上限（下書き）", values: [0, 1, 2, 3], unit: "" },
  "240201": { id: "26", label: "バレット生成技術", connected: false, values: [0, 1, 2, 3], unit: "" },
  "240301": { id: "86", label: "バレット生成技術 II", connected: false, values: [0, 1, 2, 3], unit: "" },
};

export function jobBonusGroups(jobId?: string) {
  if (!jobId || !Object.hasOwn(jobOnly, jobId)) return bonusGroups;
  return [...bonusGroups.slice(0, -1), { id: 10, label: "ジョブ専用", entries: [jobOnly[jobId]] }, bonusGroups.at(-1)!];
}
