import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../../types/index.js";
import { matchesWeaponCombatCondition } from "../../weapon/weaponSkillTarget.js";
import type { BattleDamageEffects } from "../common/battleDamageEffects.js";

/** Passive A: Deathstrike adds within its own frame before competing with single-source echoes. */
export function resolveWeaponAttackSequence(deck: DeckSnapshot, effects: BattleDamageEffects = {},
  element = deck.protagonist.elementCode, mc = true) {
  const applicable = (deck.effectiveWeaponSkillEffects ?? []).filter(e =>
    matchesWeaponCombatCondition(e, effects) && (mc || !e.protagonistOnly) && (!e.elementCode || e.elementCode === element));
  const echoes = applicable.filter(e => e.kind === "elemental-pursuit");
  const summed = echoes.reduce((sum, e) => sum + e.effectiveAmountPercent, 0);
  const deathstrike = Math.min(echoes[0]?.stackingCapPercent ?? Infinity, Math.round(summed * 1e6) / 1e6);
  const passives = applicable.filter(e => e.kind === "passive-pursuit");
  function select(count: number, swing: number) {
    let percent = deathstrike;
    let source: EffectiveWeaponSkillEffect | undefined;
    for (const effect of passives) {
      const condition = effect.pursuitCondition;
      if ((condition === "triple" && count !== 3) || (condition === "third" && (count !== 3 || swing !== 3)) ||
          (condition === "petrified" && !effects.enemyPetrified) || (condition === "charmed" && !effects.enemyCharmed) ||
          (condition === "bounty" && !effects.enemyBountyLevel)) continue;
      if (effect.effectiveAmountPercent > percent) {
        percent = effect.effectiveAmountPercent;
        source = effect;
      }
    }
    return { percent, source };
  }
  const fixed = applicable.find(e => e.kind === "normal-attack-split")?.effectiveAmountFlat ?? 1;
  const progressive = applicable.find(e => e.kind === "progressive-attack-split")?.effectiveAmountFlat ?? 1;
  const normal = select(1, 1);
  const triple = [1, 2, 3].map(swing => select(3, swing));
  const splits = [1, 2, 3].map(swing => Math.max(fixed, Math.min(progressive, swing)));
  const gainModifier = applicable.reduce((sum, effect) => {
    if (effect.kind === "charge-bar-gain-down") return sum - effect.effectiveAmountPercent;
    if (effect.kind === "charge-bar-gain-up") return sum + effect.effectiveAmountPercent;
    return sum;
  }, 0);
  return {
    normal, triple, splits, gainModifier,
    guaranteedTA: applicable.some(e => e.kind === "guaranteed-triple-attack"),
    destruction: applicable.some(e => e.kind === "destruction-pursuit" && e.effectiveAmountPercent > 0),
    variable: progressive > 1 || triple.some(hit => hit.percent !== normal.percent),
  };
}

export function weaponSwings(sequence: ReturnType<typeof resolveWeaponAttackSequence>, count: number, baseSplit: number) {
  return Array.from({ length: count }, (_, i) => {
    const echo = count === 3 ? sequence.triple[i] : sequence.normal;
    return { split: Math.max(baseSplit, sequence.splits[i] ?? 1), pursuitPercent: echo.percent,
      ...(echo.source ? { sourceSkillId: echo.source.sourceSkillId } : {}) };
  });
}

export function chargeGain(base: number, modifier: number) {
  const adjusted = base * Math.max(0, 100 + modifier) / 100;
  return modifier > 0 ? Math.ceil(adjusted) : Math.floor(adjusted);
}

export function normalChargeGain(count: number, modifier: number, completion = 0) {
  // Positive gains round up per swing. Keep the provisional aggregate for reductions.
  const gain = modifier > 0
    ? [10, 12, 15].slice(0, count).reduce((sum, base) => sum + chargeGain(base, modifier), 0)
    : chargeGain([0, 10, 22, 37][count], modifier);
  return gain + count * completion;
}
