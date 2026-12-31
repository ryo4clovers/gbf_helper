import { matchesWeaponCombatCondition, matchesWeaponSkillActor } from "./weaponSkillTarget.js";
import { resolvePendulumCaps } from "./weaponDamageCaps.js";
import { COMMON_SUPPLEMENTAL_CAP, isPactSkill, pactPerWeapon } from "./pact.js";
import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../types/index.js";

export interface OtherWeaponSkillRateSummary {
  contributions: EffectiveWeaponSkillEffect[];
  /** Debuff rates before and after including the protagonist's non-weapon bonus. */
  weaponPercent?: number;
  jobCompletionPercent?: number;
  currentJobPercent?: number;
  limitBonusPercent?: number;
  uncappedPercent: number;
  effectivePercent: number;
  capPercent?: number;
}

export interface OtherWeaponSkillFlatSummary {
  contributions: EffectiveWeaponSkillEffect[];
  uncappedAmount: number;
  effectiveAmount: number;
  capAmount?: number;
}

export interface OtherWeaponSkillResult {
  schemaVersion: 1;
  damageDealt: OtherWeaponSkillRateSummary;
  supplementalDamage: OtherWeaponSkillFlatSummary;
  criticalHit?: {
    damageCap?: OtherWeaponSkillRateSummary;
    damageDealt: OtherWeaponSkillRateSummary;
    /** Increment after sharing the 100k frame with unconditional supplements. */
    supplementalDamage: number;
    combinedSupplemental: OtherWeaponSkillFlatSummary;
  };
  arcarumDamageCap: OtherWeaponSkillRateSummary;
  abilityDamageCap: OtherWeaponSkillRateSummary;
  specialAbilityDamageCap: OtherWeaponSkillRateSummary;
  specialAbilityDamageDealt: OtherWeaponSkillRateSummary;
  abilityDamage: OtherWeaponSkillRateSummary;
  chainBurstDamage: OtherWeaponSkillRateSummary;
  chainBurstCap: OtherWeaponSkillRateSummary;
  chargeSealImmune: boolean;
  petrificationImmune: boolean;
  chargeDamage: OtherWeaponSkillRateSummary;
  chargeDamageCap: OtherWeaponSkillRateSummary;
  chargeSupplementalDamage: OtherWeaponSkillFlatSummary;
  abilitySupplementalDamage: OtherWeaponSkillFlatSummary;
  healingCap: OtherWeaponSkillRateSummary;
  debuffResistance: OtherWeaponSkillRateSummary;
  abilityAccuracy?: OtherWeaponSkillRateSummary;
  debuffSuccess?: OtherWeaponSkillRateSummary;
  /** Weapon rates only. No incoming hit or counter action is simulated here. */
  dodgeCounter?: { chance: OtherWeaponSkillRateSummary; damageUp: OtherWeaponSkillRateSummary };
  /** Provisional simple model requested for an enemy effect whose base success rate is 100%. */
  incomingDebuffSuccessRateAt100Percent: number;
}

function roundPercentage(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function matchingEffects(
  deck: DeckSnapshot,
  kind:
    | "damage-dealt-up"
    | "supplemental-damage"
    | "special-ability-damage-cap-up"
    | "special-ability-damage-dealt-up"
    | "ability-damage-cap-up"
    | "ability-damage-up"
    | "chain-burst-damage-up"
    | "chain-burst-cap-up"
    | "petrification-immunity"
    | "charge-seal-immunity"
    | "charge-damage-up"
    | "charge-damage-cap-up"
    | "charge-supplemental-damage"
    | "critical-supplemental-damage"
    | "arcarum-damage-cap-up"
    | "critical-damage-cap-up"
    | "critical-damage-dealt-up"
    | "ability-supplemental-damage"
    | "healing-cap-up"
    | "dodge-counter-rate-up"
    | "dodge-counter-damage-up"
    | "ability-accuracy-up"
    | "debuff-success-up"
    | "debuff-resistance-up",
): EffectiveWeaponSkillEffect[] {
  const elementCode = deck.protagonist.elementCode;
  return (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === kind && matchesWeaponSkillActor(deck.protagonist, effect) &&
      (effect.elementCode === undefined || effect.elementCode === elementCode ||
        (elementCode === undefined && kind !== "damage-dealt-up")),
  );
}

function isPact(effect: EffectiveWeaponSkillEffect) {
  return effect.kind === "supplemental-damage" && isPactSkill(effect.sourceSkillId);
}

/** Pact contributions already have individual HP limits. Only the flat cap is shared with other sources. */
export function weaponSupplementalLimit(cap: number, enemyMaxHp: number | undefined, contributions: EffectiveWeaponSkillEffect[]) {
  if (enemyMaxHp === undefined) return cap;
  const pact = contributions.reduce((sum, effect) => sum + (isPact(effect) ? effect.effectiveAmountFlat ?? 0 : 0), 0);
  const divisor = contributions[0]?.kind === "charge-supplemental-damage" ? 20
    : contributions.some(e => e.combatCondition === "break") ? 50 : 100;
  return Math.min(cap, pact + Math.ceil(enemyMaxHp / divisor));
}

export function summarizeWeaponSupplemental(
  effects: EffectiveWeaponSkillEffect[], capAmount: number, enemyMaxHp?: number, hpPercent = 100,
): OtherWeaponSkillFlatSummary {
  const contributions = effects.map(effect => {
    if (isPact(effect) && enemyMaxHp !== undefined) {
      return { ...effect, effectiveAmountFlat: pactPerWeapon(effect.effectiveAmountFlat ?? 0, enemyMaxHp) };
    }
    const zero = effect.amountFlatAtZeroHp;
    if (zero === undefined) return effect;
    const full = effect.effectiveAmountFlat ?? 0;
    return { ...effect, effectiveAmountFlat: Math.ceil(zero + (full - zero) * hpPercent / 100) };
  });
  const limit = weaponSupplementalLimit(capAmount, enemyMaxHp, contributions);
  const uncappedAmount = contributions.reduce(
    (sum, effect) => sum + (effect.effectiveAmountFlat ?? 0),
    0,
  );
  return {
    contributions,
    uncappedAmount,
    effectiveAmount: Math.min(uncappedAmount, limit),
    capAmount,
  };
}

function summarizeRate(
  contributions: EffectiveWeaponSkillEffect[],
  capPercent?: number,
): OtherWeaponSkillRateSummary {
  const uncappedPercent = roundPercentage(
    contributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0),
  );
  return {
    contributions,
    uncappedPercent,
    effectivePercent: capPercent === undefined ? uncappedPercent : Math.min(capPercent, uncappedPercent),
    ...(capPercent === undefined ? {} : { capPercent }),
  };
}

function summarizeWithGroupCap(
  contributions: EffectiveWeaponSkillEffect[], group: EffectiveWeaponSkillEffect[], capPercent: number,
): OtherWeaponSkillRateSummary {
  const capped = summarizeRate(group, capPercent);
  if (group.length === contributions.length) return capped;
  const total = summarizeRate(contributions);
  const excess = capped.uncappedPercent - capped.effectivePercent;
  return { ...total, effectivePercent: roundPercentage(total.uncappedPercent - excess) };
}

function addJobRates(rate: OtherWeaponSkillRateSummary, completion = 0, current = 0, lb = 0): OtherWeaponSkillRateSummary {
  const percent = completion + current + lb;
  if (!percent) return rate;
  return {
    ...rate, weaponPercent: rate.effectivePercent, jobCompletionPercent: completion,
    ...(current ? { currentJobPercent: current } : {}),
    ...(lb ? { limitBonusPercent: lb } : {}),
    uncappedPercent: roundPercentage(rate.uncappedPercent + percent),
    effectivePercent: roundPercentage(rate.effectivePercent + percent),
  };
}

function summarizeDebuffResistance(contributions: EffectiveWeaponSkillEffect[]): OtherWeaponSkillRateSummary {
  // Refuge and Grace share the weapon cap. Keep MC-only passives and awakening
  // separate until their interaction with that cap is confirmed.
  const elemental = contributions.filter(effect => effect.elementCode !== undefined && !effect.protagonistOnly);
  return summarizeWithGroupCap(contributions, elemental, 30);
}

/** Only Empowerment has a shared cap. Apotheosis remains additive outside it. */
export function summarizeWeaponDamageDealt(deck: DeckSnapshot): OtherWeaponSkillRateSummary {
  const contributions = matchingEffects(deck, "damage-dealt-up");
  const taboo = contributions.filter(effect => effect.stackingCapPercent !== undefined);
  const cap = taboo[0]?.stackingCapPercent;
  return cap === undefined ? summarizeRate(contributions) : summarizeWithGroupCap(contributions, taboo, cap);
}

/** Aggregates utility weapon-skill rates without mixing them into normal-attack damage. */
export function calculateOtherWeaponSkills(deck: DeckSnapshot, enemyMaxHp?: number, hpPercent = 100, state?: BattleDamageEffects): OtherWeaponSkillResult {
  const damageDealt = summarizeWeaponDamageDealt(deck);
  const common = matchingEffects(deck, "supplemental-damage").filter(e => matchesWeaponCombatCondition(e, state));
  const supplementalDamage = summarizeWeaponSupplemental(common, COMMON_SUPPLEMENTAL_CAP, enemyMaxHp, hpPercent);
  const craft = matchingEffects(deck, "critical-supplemental-damage");
  const stratagem = matchingEffects(deck, "critical-damage-dealt-up");
  const combinedSupplemental = craft.length ? summarizeWeaponSupplemental(
    [...common, ...craft], COMMON_SUPPLEMENTAL_CAP, enemyMaxHp, hpPercent,
  ) : supplementalDamage;
  const criticalCap = matchingEffects(deck, "critical-damage-cap-up");
  const abilityDamageCap = summarizeRate(resolvePendulumCaps(matchingEffects(deck, "ability-damage-cap-up"), state, hpPercent), 100);
  const abilitySupplementalDamage = summarizeWeaponSupplemental(
    matchingEffects(deck, "ability-supplemental-damage"),
    200_000, enemyMaxHp, hpPercent,
  );
  const healingCap = summarizeRate(matchingEffects(deck, "healing-cap-up"), 100);
  const abilityAccuracy = matchingEffects(deck, "ability-accuracy-up");
  const accuracy = matchingEffects(deck, "debuff-success-up");
  const job = deck.protagonist.job;
  // https://gbf.wiki/Chaos_Ruler#Support_Skills — Demolish is separate from level bonuses.
  const demolish = job?.masterId === "150301";
  const success = (job?.combatGrowth?.accuracy ?? 0) + (demolish ? 5 : 0);
  const resistance = (job?.combatGrowth?.resistance ?? 0) + (demolish ? 7 : 0);
  const debuffResistance = addJobRates(summarizeDebuffResistance(matchingEffects(deck, "debuff-resistance-up")),
    job?.jobCompletionDebuffResistancePercent, resistance, job?.debuffResistanceLimitBonus);
  const counterChance = matchingEffects(deck, "dodge-counter-rate-up");
  const counterDamage = matchingEffects(deck, "dodge-counter-damage-up");
  return {
    schemaVersion: 1,
    damageDealt,
    supplementalDamage,
    arcarumDamageCap: summarizeRate(state?.arcarum ? matchingEffects(deck, "arcarum-damage-cap-up") : [], 20),
    ...(craft.length || stratagem.length || criticalCap.length ? { criticalHit: {
      ...(criticalCap.length ? { damageCap: summarizeRate(criticalCap) } : {}),
      damageDealt: summarizeRate(stratagem, 20),
      supplementalDamage: combinedSupplemental.effectiveAmount - supplementalDamage.effectiveAmount,
      combinedSupplemental,
    } } : {}),
    abilityDamageCap,
    specialAbilityDamageCap: summarizeRate(matchingEffects(deck, "special-ability-damage-cap-up"), 30),
    specialAbilityDamageDealt: summarizeRate(matchingEffects(deck, "special-ability-damage-dealt-up"), 10),
    abilityDamage: summarizeRate(matchingEffects(deck, "ability-damage-up"), 100),
    // Shared weapon limits after aura resolution. Special CA cap is a separate stat.
    chainBurstDamage: summarizeRate(matchingEffects(deck, "chain-burst-damage-up"), 120),
    chainBurstCap: summarizeRate(matchingEffects(deck, "chain-burst-cap-up"), 100),
    petrificationImmune: matchingEffects(deck, "petrification-immunity").length > 0,
    chargeSealImmune: matchingEffects(deck, "charge-seal-immunity").length > 0,
    chargeDamage: summarizeRate(matchingEffects(deck, "charge-damage-up").filter(effect =>
      effect.observedHpPercent === undefined || effect.observedHpPercent === hpPercent), 120),
    chargeDamageCap: summarizeRate(matchingEffects(deck, "charge-damage-cap-up"), 100),
    chargeSupplementalDamage: summarizeWeaponSupplemental(matchingEffects(deck, "charge-supplemental-damage"), 1_000_000, enemyMaxHp, hpPercent),
    abilitySupplementalDamage,
    healingCap,
    debuffResistance,
    ...(abilityAccuracy.length ? { abilityAccuracy: summarizeRate(abilityAccuracy) } : {}),
    ...(accuracy.length || success || job?.jobCompletionDebuffSuccessPercent || job?.debuffSuccessLimitBonus
      ? { debuffSuccess: addJobRates(summarizeRate(accuracy), job?.jobCompletionDebuffSuccessPercent, success, job?.debuffSuccessLimitBonus) } : {}),
    ...(counterChance.length || counterDamage.length ? {
      dodgeCounter: { chance: summarizeRate(counterChance, 20), damageUp: summarizeRate(counterDamage) },
    } : {}),
    incomingDebuffSuccessRateAt100Percent: roundPercentage(
      Math.max(0, 100 - debuffResistance.effectivePercent),
    ),
  };
}
