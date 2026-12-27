import type { SummonMasterCatalogEntry } from "../types/index.js";

type Master = Pick<SummonMasterCatalogEntry, "rarityCode" | "levelStats" | "selectionDefaults">;

export const transcendenceStages = [1, 2, 3, 4, 5] as const;
export const stageCap = (stage: number) => 200 + 10 * stage;
export const stageLabel = (stage: number) => "超越" + "①②③④⑤"[stage - 1];

// Legacy records only stored 6★ and actual Lv. At a shared boundary prefer the
// earliest possible unlock, e.g. Lv210 could be fully levelled I or newly unlocked II.
export function legacySummonStage(level?: number) {
  return transcendenceStages.find(stage => (level ?? 250) <= stageCap(stage)) ?? 5;
}

// Summons have different SR caps from weapons. Prefer each catalog breakpoint.
export function summonLevelCaps(master: Master) {
  const caps = master.rarityCode === "3" ? [30, 45, 60, 75] : [40, 60, 80, 100];
  for (const point of master.levelStats?.points ?? []) {
    if (point.level > 1) caps[point.uncapLevel] = point.level;
  }
  const defaults = master.selectionDefaults;
  if (!master.levelStats && defaults && defaults.uncapLevel > 3) {
    caps[4] = 150;
    caps[defaults.uncapLevel] = defaults.level;
  }
  return caps;
}

export function supportSummonLevels(master: Master, choice: { level?: number; uncapLevel?: number; transcendenceStage?: number } = {}) {
  const caps = summonLevelCaps(master);
  const defaults = master.selectionDefaults;
  const uncapLevel = choice.uncapLevel ?? defaults?.uncapLevel ?? caps.length - 1;
  const max = caps[uncapLevel];
  if (!max || (choice.level != null && (!Number.isInteger(choice.level) || choice.level < 1 || choice.level > max))) {
    throw new Error("サポート召喚石の上限解放段階とLvの組み合わせが正しくありません");
  }
  if (choice.transcendenceStage != null && (uncapLevel !== 6 || !transcendenceStages.some(s => s === choice.transcendenceStage))) {
    throw new Error("サポート召喚石の超越段階が正しくありません");
  }
  return { uncapLevel, transcendenceStage: uncapLevel === 6 ? choice.transcendenceStage ?? legacySummonStage(choice.level) : undefined };
}
