import { emblemMainSkill, murakumoStage } from "../../protagonist/weaponAbilityActions.js";
import { dualBlades } from "../../protagonist/weaponMastery.js";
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
  const dual = mc && !!dualBlades(deck);
  const main = mc ? deck.weapons?.find(w => w.position === "main") : undefined;
  const katanaGain = main && murakumoStage(deck.protagonist.job?.masterId, main.masterId) ? 20 :
    main && emblemMainSkill(deck.protagonist.job?.masterId, main.masterId) === "kaneshige" ? 50 : 0;
  const bravery = main?.emblem === "英勇" && emblemMainSkill(deck.protagonist.job?.masterId, main.masterId) === "broom";
  const normal = select(1, 1);
  const triple = [1, 2, 3].map(swing => select(3, swing));
  const splits = [1, 2, 3].map(swing => Math.max(fixed, Math.min(progressive, swing)));
  const gainModifier = applicable.reduce((sum, effect) => {
    if (effect.kind === "charge-bar-gain-down") return sum - effect.effectiveAmountPercent;
    if (effect.kind === "charge-bar-gain-up") return sum + effect.effectiveAmountPercent;
    return sum;
  }, 0);
  return {
    normal, triple, splits, gainModifier: gainModifier
      + (mc ? deck.protagonist.job?.combatGrowth?.gauge ?? 0 : 0) + (bravery ? 20 : 0) + katanaGain
      - (mc && deck.protagonist.job?.masterId === "420301" &&
      deck.weapons.some(w => w.position === "main" && w.weaponKindCode === "3") ? 25 : 0),
    guaranteedTA: applicable.some(e => e.kind === "guaranteed-triple-attack"),
    destruction: applicable.some(e => e.kind === "destruction-pursuit" && e.effectiveAmountPercent > 0),
    dual, variable: dual || progressive > 1 || triple.some(hit => hit.percent !== normal.percent),
  };
}

export function weaponSwings(sequence: ReturnType<typeof resolveWeaponAttackSequence>, count: number, baseSplit: number) {
  return Array.from({ length: count }, (_, i) => {
    const echo = count === 3 ? sequence.triple[i] : sequence.normal;
    return { split: Math.max(baseSplit, sequence.splits[i] ?? 1), pursuitPercent: echo.percent,
      ...(sequence.dual && count === 3 && i === 2 ? { thirdHitPercent: 20 } : {}),
      ...(echo.source ? { sourceSkillId: echo.source.sourceSkillId } : {}) };
  });
}

export function chargeGain(base: number, modifier: number) {
  const adjusted = base * Math.max(0, 100 + modifier) / 100;
  return modifier > 0 ? Math.ceil(adjusted) : Math.floor(adjusted);
}

export function normalChargeGain(count: number, modifier: number, completion = 0) {
  // Round each swing, not each split or echo. At -35%, TA gives 7+8+10 before completion.
  const rate = Math.max(0, 100 + modifier);
  const gain = [10, 12, 15].slice(0, count).reduce((sum, base) => sum + Math.ceil(base * rate / 100), 0);
  return gain + count * completion;
}
