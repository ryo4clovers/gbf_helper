// NPC bonus_list for アビリティダメージ上限, observed 2026-12-28.
export const abilityCapByStars = [0, 5, 8, 10] as const;

// 対オーバードライブ時攻撃. ★1 observed on Summer Anila, 2026-12-28.
export const overdriveAttackByStars = [0, 5, 8, 10] as const;

// Chance and bonus have equal percentages. https://gbf.wiki/Permanent_Mastery
export const criticalByStars = [0, 12, 20, 25] as const;

// https://gbf.wiki/Permanent_Mastery (2026-12-28). Only full HP at 3 stars matched in battle.
export function enmityLimitBonusPercent(stars: number, hpPercent: number) {
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) throw new Error("Enmity LB stars must be in 0..3");
  if (!Number.isFinite(hpPercent) || hpPercent < 0 || hpPercent > 100) throw new Error("HP must be in 0..100");
  if (!stars) return 0;
  if (hpPercent > 75) return 1;
  const full = hpPercent >= 50 ? 3 + (75 - hpPercent) / 50 : (39 + (50 - hpPercent) * 1.2) / 11;
  return full * stars / 3;
}
