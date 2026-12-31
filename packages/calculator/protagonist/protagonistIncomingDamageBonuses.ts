import type { CalculatorDeckProtagonistConfig } from "../types/index.js";

export function jobOverdriveReduction(jobId?: string) {
  if (jobId === "180001" || jobId === "180101")
    return { percent: 15, warning: "ハーピスト・ミンストレルのカンタービレは、スーパースターと同じOD被ダメージ15%軽減を仮定しています。" };
  return { percent: jobId === "180201" || jobId === "180301" ? 15 : 0 };
}

export function rareJobReaction(jobId?: string) {
  switch (jobId) {
    case "100301": return { name: "逆襲", counter: true };
    case "210201": return { name: "隠密", counter: false };
    case "260201": return { name: "イヴェイドステップ", counter: false };
  }
}

/** Existing inputs are total overrides; additive inputs exclude the deck LB. */
export function resolveProtagonistIncomingDamageBonuses(
  protagonist: CalculatorDeckProtagonistConfig,
  enemyElementCode: string,
  modifiers: {
    protagonistDefensePercent?: number;
    incomingElementalDamageReductionPercents?: number[];
    incomingDamageModifierMode?: "total" | "additional";
  },
) {
  const levels = protagonist.otherLimitBonusLevels ?? {};
  const amount = (id: number) => [0, 1, 3, 5][levels[String(id)] ?? 0];
  const defenseLimitBonusPercent = [2, 29, 81, 98].reduce((sum, id) => sum + amount(id), 0);
  const elementIndex = Number(enemyElementCode) - 1;
  const reductionLimitBonusPercents = [15, 75, 112]
    .map((start) => amount(start + elementIndex)).filter((percent) => percent > 0);
  const additional = modifiers.incomingDamageModifierMode === "additional";
  return {
    defensePercent: additional
      ? defenseLimitBonusPercent + (modifiers.protagonistDefensePercent ?? 0)
      : modifiers.protagonistDefensePercent ?? defenseLimitBonusPercent,
    elementalDamageReductionPercents: additional
      ? [...reductionLimitBonusPercents, ...(modifiers.incomingElementalDamageReductionPercents ?? [])]
      : modifiers.incomingElementalDamageReductionPercents ?? reductionLimitBonusPercents,
  };
}
