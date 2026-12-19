export interface EquipmentLevelStatPoint {
  level: number;
  attack: number;
  hp: number;
}

export interface EquipmentLevelStatProgression {
  maximumLevel: number;
  points: EquipmentLevelStatPoint[];
}

export interface EquipmentPlusBonus {
  attack: number;
  hp: number;
}

const MAX_EQUIPMENT_LEVEL = 250;

function requireInteger(value: number, label: string, minimum: number, maximum: number) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${label}は${minimum}〜${maximum}の整数で指定してください`);
  }
}

function validateProgression(progression: EquipmentLevelStatProgression) {
  if (!progression || !Array.isArray(progression.points) || progression.points.length < 2) {
    throw new Error("装備ステータスの境界値が不足しています");
  }
  requireInteger(progression.maximumLevel, "装備の最大Lv", 1, MAX_EQUIPMENT_LEVEL);
  let previousLevel = 0;
  for (const point of progression.points) {
    requireInteger(point.level, "境界Lv", 1, progression.maximumLevel);
    requireInteger(point.attack, "境界ATK", 0, Number.MAX_SAFE_INTEGER);
    requireInteger(point.hp, "境界HP", 0, Number.MAX_SAFE_INTEGER);
    if (point.level <= previousLevel) throw new Error("装備ステータスの境界Lvは昇順で指定してください");
    previousLevel = point.level;
  }
  if (previousLevel !== progression.maximumLevel) {
    throw new Error("装備ステータスには検証範囲の最大Lv境界値が必要です");
  }
}

function interpolateStat(start: number, end: number, progress: number, span: number) {
  return Math.floor((start * span + (end - start) * progress) / span);
}

/**
 * Calculates base equipment stats from verified level breakpoints.
 * Lv1 is a fixed special point when the verified range starts there. Its first
 * growth segment uses Lv itself as progress (Lv1 -> Lv2 applies two increments).
 * A later verified range may start from another breakpoint, such as Lv150.
 */
export function calculateEquipmentLevelStats(progression: EquipmentLevelStatProgression, level: number, plusMark: number = 0, plusBonus: EquipmentPlusBonus = { attack: 0, hp: 0 }): { attack: number; hp: number } {
  validateProgression(progression);
  const first = progression.points[0];
  requireInteger(level, "装備Lv", first.level, progression.maximumLevel);
  requireInteger(plusMark, "プラスボーナス", 0, 99);

  let attack = first.attack;
  let hp = first.hp;
  if (level !== first.level) {
    const endIndex = progression.points.findIndex((point) => point.level >= level);
    const end = progression.points[endIndex];
    const start = progression.points[endIndex - 1];
    const firstGrowthSegment = start.level === 1;
    const span = firstGrowthSegment ? end.level : end.level - start.level;
    const progress = firstGrowthSegment ? level : level - start.level;
    attack = interpolateStat(start.attack, end.attack, progress, span);
    hp = interpolateStat(start.hp, end.hp, progress, span);
  }

  return {
    attack: attack + plusMark * plusBonus.attack,
    hp: hp + plusMark * plusBonus.hp,
  };
}

/**
 * Restores catalog stats when only a verified selection default is available.
 * The default must match the equipped level; applying a max-level value to an
 * arbitrary imported level would silently produce incorrect stats.
 */
export function calculateEquipmentSelectionDefaultStats(
  selectionDefaults: { level?: number; attack?: number; hp?: number } | undefined,
  level: number | undefined,
  plusMark: number = 0,
  plusBonus: EquipmentPlusBonus = { attack: 0, hp: 0 },
): { attack: number; hp: number } | undefined {
  if (
    !selectionDefaults || selectionDefaults.level !== level
    || selectionDefaults.attack === undefined || selectionDefaults.hp === undefined
    || !Number.isInteger(selectionDefaults.attack)
    || selectionDefaults.attack < 0
    || !Number.isInteger(selectionDefaults.hp)
    || selectionDefaults.hp < 0
  ) return undefined;
  requireInteger(plusMark, "プラスボーナス", 0, 99);

  return {
    attack: selectionDefaults.attack + plusMark * plusBonus.attack,
    hp: selectionDefaults.hp + plusMark * plusBonus.hp,
  };
}
