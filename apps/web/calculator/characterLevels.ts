import catalog from "../../../data/catalog/character-level-caps.v1.json";
import { CHARACTER_STAT_PROFILES } from "@gbf/calculator/character/characterDisplayedStats.js";
import type { CalculatorDeckCharacterConfig } from "@gbf/calculator/types/index.js";

type Master = { characterId?: string; masterId?: string; rarity?: string; styleId?: number };
const maximumLevels: Record<string, number> = catalog.maximumLevels;
const transcendence = ["超越①", "超越②", "超越③", "超越④", "超越⑤"];

export function characterStageName(stage: number) {
  return transcendence[stage - 6] ?? (stage === 5 ? "5凸・最終" : stage + "凸");
}

// Character uncapLevel is the stage index. Stages 6–10 are independent of the current Lv.
export function characterLevelCaps(master?: Master) {
  const id = master?.characterId ?? "";
  const rarity = master?.rarity;
  const numericId = master?.masterId ?? id;
  if (rarity === "R" || /^302\d{7}$/.test(numericId)) return [20, 30, 40, 50];
  const sr = rarity === "SR" || /^303\d{7}$/.test(numericId);
  const caps = sr ? [30, 40, 50, 60, 70] : [40, 50, 60, 70, 80];
  const maximum = Object.hasOwn(maximumLevels, id) ? maximumLevels[id] : undefined;
  if (maximum) {
    caps.push(sr ? 90 : 100);
    for (let cap = 110; cap <= maximum; cap += 10) caps.push(cap);
  }
  return caps;
}

export function characterDefaults(master?: Master) {
  const caps = characterLevelCaps(master);
  const uncapLevel = Math.min(4, caps.length - 1);
  return {
    level: caps[uncapLevel],
    uncapLevel,
    displayedStatMode: master?.masterId && Object.hasOwn(CHARACTER_STAT_PROFILES, master.masterId) && !master.styleId
      ? "auto" as const : "manual" as const,
    plusMark: 0,
  };
}

export function characterStage(caps: number[], character: CalculatorDeckCharacterConfig) {
  const { level, uncapLevel } = character;
  if (uncapLevel != null) return uncapLevel;
  if (level == null) return Math.min(4, caps.length - 1);
  const inferred = caps.findIndex(cap => cap >= level);
  return inferred < 0 ? caps.length - 1 : inferred;
}
