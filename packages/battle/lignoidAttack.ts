import type { IncomingDamagePredictionResult } from "@gbf/calculator/damage/common/incomingDamageCalculator.js";
import { incomingDamageBase } from "@gbf/calculator/damage/common/incomingDamageBase.js";

// Post-shield damage, including overkill (Used Lignoid, 2026-12-28).
export function chargeFromDamage(damage: number, maxHp: number, gainModifier: number) {
  if (damage <= 0 || maxHp <= 0) return 0;
  const base = Math.ceil(50 * damage / maxHp);
  return Math.ceil(base * Math.max(0, 100 + gainModifier) / 100);
}

type ElementHit = Pick<IncomingDamagePredictionResult, "enemyAttack" | "elementalDamageReductionPercents"> & { name?: string; elementCode?: string };

export function rollIncomingDamage(prediction: IncomingDamagePredictionResult, multiplier: number,
  mode: string, random: () => number, elements: ElementHit[] | undefined,
  fullHp: boolean, overdriveReductionPercent: number, special?: string,
  penalty?: { enemyElement: string; elements: string[] }) {
  const fullBonus = fullHp ? prediction.fullHpDefensePercent ?? 0 : 0;
  const original = (prediction.defenseWithoutFullHp ?? prediction.defensePercent) + fullBonus;
  // Use the actual damage element, including conversions and random-element hits.
  const defense = (hit: ElementHit) => penalty?.elements.includes(hit.elementCode ?? penalty.enemyElement)
    ? Math.max(-99, original - 30) : original;
  const base = (hit: ElementHit) =>
    incomingDamageBase(hit.enemyAttack, defense(hit), hit.elementalDamageReductionPercents, prediction.rampartReductionPercent);
  let hit: ElementHit = prediction;
  if (elements?.length) {
    // The capture gives the actual element, not its probability.
    hit = mode === "normal" ? elements[Math.floor(random() * elements.length)]
      : elements.reduce((best, candidate) => {
        const diff = base(candidate).damage - base(best).damage;
        return (mode === "upside" ? diff < 0 : diff > 0) ? candidate : best;
      });
  }
  const roll = mode === "downside" ? 1050 : mode === "upside" ? 950 : 950 + Math.floor(random() * 101);
  // Multiply before rounding. Doubling nominalDamage would lose odd-valued special hits.
  const { damage, reductionMultiplier } = base(hit);
  const element = hit.name ? "・" + hit.name + "属性" : "";
  const note = special ? special + element : "通常攻撃" + element + "・攻撃力 " + hit.enemyAttack +
    "・防御 " + defense(hit) + "%・属性軽減 " + Number(((1 - reductionMultiplier) * 100).toFixed(3)) + "%";
  return {
    ...(hit.elementCode ? { elementCode: hit.elementCode } : {}),
    damage: Math.ceil(damage * (1 - overdriveReductionPercent / 100) * multiplier * roll / 1000),
    note: note + (fullBonus ? "・HP最大時防御UP" : "") +
      (prediction.rampartReductionPercent ? "・ランパート" + prediction.rampartReductionPercent + "%軽減" : "") +
      (overdriveReductionPercent ? "・OD軽減" + overdriveReductionPercent + "%" : ""),
  };
}

export function selectLowStrikeTarget(living: number[], probabilities: { slot: number; percent: number }[],
  preferred: number, weighted: boolean, random: () => number) {
  if (!weighted) return living.includes(preferred) ? preferred : probabilities.find(p => living.includes(p.slot))?.slot ?? living[0];
  const choices = probabilities.filter(p => living.includes(p.slot));
  if (choices.length <= 1) return choices[0]?.slot ?? living[0];
  let remaining = random() * choices.reduce((sum, p) => sum + p.percent, 0);
  for (const p of choices) {
    remaining -= p.percent;
    if (remaining < 0) return p.slot;
  }
  return choices[choices.length - 1].slot;
}
