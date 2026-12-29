import type { DeckCharacter } from "../types/index.js";

const STAMINA_SOURCE = "https://resoleil.hatenablog.com/entry/2021/03/30/010000";
// Displayed ratings are not percentages. The published table has HP plateaus.
const STAMINA_MINIMUMS = [1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5];
const STAMINA_BREAKPOINTS = [1, 1 / 2, 3 / 4, 1, 2 / 3, 5 / 6, 1, 3 / 4, 7 / 8, 1, 4 / 5, 9 / 10];
const NORMAL_IRRELEVANT_BONUSES = new Set(["攻撃力", "HP", "防御力", "防御", "アビリティダメージ上限",
  "奥義ダメージ", "奥義ダメージ上限", "トリプルアタック確率", "ダブルアタック確率",
  "弱体成功率", "弱体耐性", "回復性能", "回避率", "回避", "カウンター（回避）", "カウンター（被ダメージ）",
  "カウンター(回避)", "カウンター(被ダメージ)", "属性攻撃力", "属性攻撃", "属性軽減", "属性ダメージ軽減", "クリティカル確率", "クリティカル"]);

export function masteryPercent(character: Pick<DeckCharacter, "mastery"> | undefined, source: "ring" | "earring", ...names: string[]) {
  return (character?.mastery?.[source] ?? []).reduce((sum, b) =>
    b.unit === "percent" && names.includes(b.name) ? sum + b.value : sum, 0);
}

export function masteryCriticalRates(character?: DeckCharacter) {
  return (["ring", "earring"] as const).map(source => masteryPercent(character, source, "クリティカル確率", "クリティカル")).filter(Boolean);
}

// https://gbf.wiki/Permanent_Mastery — displayed Enmity is a rating, not a percent.
export function masteryEnmityPercent(rating: number, hp: number) {
  const a = [0, 5, 6, 7.5, 9, 10, 11, 12, 12.5, 13.75, 15, 15.96, 17.99][rating];
  const b = [0, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 7][rating];
  if (!a || !Number.isFinite(hp) || hp < 0 || hp > 100) throw new Error("背水は評価値1～12、HPは0～100%で指定してください");
  if (hp > 75) return 1;
  return hp > 50 ? b + (a - b) * (75 - hp) / 300 : a - (a - b) * hp / 55;
}

export function masteryStaminaPercent(rating: number, hpPercent: number): number {
  if (!Number.isInteger(rating) || rating < 1 || rating > 12) throw new Error("Mastery stamina rating must be in 1..12");
  if (!Number.isFinite(hpPercent) || hpPercent < 0 || hpPercent > 100) throw new Error("Mastery stamina HP must be in 0..100");
  const minimum = STAMINA_MINIMUMS[rating - 1];
  return minimum + (rating + 2 - minimum) * Math.min(1, hpPercent / 100 / STAMINA_BREAKPOINTS[rating - 1]);
}

export function normalStaminaLimitBonusPercent(stars: number, hpPercent: number): number {
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) throw new Error("Character stamina LB stars must be in 0..3");
  if (!Number.isFinite(hpPercent) || hpPercent < 0 || hpPercent > 100) throw new Error("Character stamina LB HP must be in 0..100");
  if (stars === 0) return 0;
  const minimum = [0, 1, 1.5, 2][stars];
  const maximum = [0, 3, 4, 6][stars];
  const breakpoint = stars === 2 ? 5 / 6 : 1;
  return minimum + (maximum - minimum) * Math.min(1, hpPercent / 100 / breakpoint);
}

/** ATK/HP already belong to displayed totals. Multiattack affects action count, not one hit. */
export function resolveCharacterMastery(character: DeckCharacter | undefined, hpPercent = 100, enemyMaxHp?: number) {
  if (enemyMaxHp !== undefined && (!Number.isFinite(enemyMaxHp) || enemyMaxHp <= 0)) throw new Error("Enemy maximum HP must be positive and finite");
  let staminaPercent = 0;
  let enmityPercent = 0;
  let supplementalDamageCap = 0;
  const unsupportedBonuses: string[] = [];
  for (const [source, bonuses] of Object.entries(character?.mastery ?? {})) {
    for (const bonus of bonuses) {
      if (NORMAL_IRRELEVANT_BONUSES.has(bonus.name) || /^[火水土風光闇]属性(攻撃力|軽減|ダメージ軽減)$/.test(bonus.name)) continue;
      if (bonus.name === "背水" && bonus.unit === "rating") {
        if (source === "ring" && bonus.value > 10) throw new Error("指輪の背水は10以下で指定してください");
        enmityPercent += masteryEnmityPercent(bonus.value, hpPercent);
        continue;
      }
      if (bonus.name === "渾身" && bonus.unit === "rating") {
        if (source === "ring" && bonus.value > 10) throw new Error("Ring stamina rating cannot exceed 10");
        staminaPercent += masteryStaminaPercent(bonus.value, hpPercent);
      } else if (source === "earring" && bonus.name === "与ダメージ上昇" && bonus.unit === "flat") {
        supplementalDamageCap = Math.max(supplementalDamageCap, bonus.value);
      } else unsupportedBonuses.push(`${source}:${bonus.bonusId}`);
    }
  }
  return { staminaPercent, enmityPercent, supplementalDamageCap,
    supplementalDamage: enemyMaxHp === undefined ? supplementalDamageCap : Math.min(supplementalDamageCap, Math.ceil(enemyMaxHp / 100)),
    enemyHpCapUnresolved: supplementalDamageCap > 0 && enemyMaxHp === undefined,
    unsupportedBonuses, source: STAMINA_SOURCE,
    supplementalSource: "https://gbf.wiki/Supplemental_Damage",
    verificationStatus: "下書き" as const };
}
