import type { DamageCalculationInput, DeckSnapshot, DeckSummon, EffectiveWeaponSkillEffect } from "../../types/index.js";
import { elementalSuperiorityPercent } from "./baseDamageCalculator.js";
import { incomingDamageBase } from "./incomingDamageBase.js";

/** Check the actual leader before replacing the deck's actor with a defending ally. */
export function rampartReduction(deck: DeckSnapshot, defeated: readonly number[] = []) {
  const job = deck.protagonist.job;
  return job?.masterId === "110301" && (job.masterLevel ?? 0) >= 20 && !defeated.includes(0) ? 10 : 0;
}

export function incomingAttackPower(enemy: { name?: string; attack: number; elementCode: string }, defender?: string) {
  // Other manual attack inputs already represent effective damage before DEF.
  if (enemy.name !== "ユーズド・木人") return enemy.attack;
  const affinity = elementalSuperiorityPercent(defender, enemy.elementCode);
  return enemy.attack * (affinity > 0 ? 0.75 : affinity < 0 ? 1.5 : 1);
}

/** Incoming predictions use the selected enemy's element as the damage element. */
export function resolveWeaponDamageReductions(deck: DeckSnapshot, incomingElementCode?: string): number[] {
  if (!incomingElementCode) return [];
  // Weapon reductions share one 30% frame. Apply it once alongside independent LB and manual modifiers.
  const total = (deck.effectiveWeaponSkillEffects ?? []).filter(effect =>
    effect.kind === "elemental-damage-reduction" && effect.incomingElementCode === incomingElementCode &&
    (effect.elementCode === "0" || effect.elementCode === deck.protagonist.elementCode)
  ).reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);
  return total > 0 ? [Math.min(30, Math.round(total * 1_000_000) / 1_000_000)] : [];
}

export function resolveSummonDefense(summons: DeckSummon[], elementCode?: string): number {
  // Magna sub auras share one defense bonus, including grid and sub-aura-only slots.
  let defense = 0;
  for (const summon of summons) {
    if (summon.position === "main") continue;
    for (const effect of summon.aura?.effects ?? []) {
      if (effect.kind === "character-defense-up" && effect.activation === "sub-only" &&
          effect.elementCode === elementCode) defense = Math.max(defense, effect.amountPercent);
    }
  }
  return defense;
}

/** The deck is already scoped to the defending actor, including any applicable trigger conditions. */
export function weaponDefensePenalty(deck: DeckSnapshot) {
  return (deck.effectiveWeaponSkillEffects ?? []).reduce(
    (sum, effect) => effect.kind === "weapon-defense-down" && effect.elementCode === deck.protagonist.elementCode
      ? sum + effect.effectiveAmountPercent : sum, 0);
}

export function predictActorIncoming(deck: DeckSnapshot, turn: number, hp: number,
  attack: NonNullable<DamageCalculationInput["incomingDamage"]>,
  element?: string, random?: { minimum?: number; maximum?: number }, penalty = weaponDefensePenalty(deck)) {
  if (penalty >= 100) return undefined;
  const fullHp = attack.fullHpDefensePercent ?? 0;
  const result = calculateIncomingDamagePrediction(attack.enemyAttack, attack.defensePercent + (hp === 100 ? fullHp : 0),
    [...attack.elementalDamageReductionPercents, ...resolveWeaponDamageReductions(deck, element)], random,
    (deck.effectiveWeaponSkillEffects ?? []).filter(e =>
      (e.kind === "weapon-defense-up" || e.kind === "weapon-garrison") &&
      (e.activeThroughTurn === undefined || turn <= e.activeThroughTurn) &&
      (e.elementCode === undefined || e.elementCode === deck.protagonist.elementCode)),
    resolveSummonDefense(deck.summons, deck.protagonist.elementCode), hp, penalty, attack.overdriveReductionPercent,
    attack.rampartReductionPercent);
  if (!result) return undefined;
  // A multi-hit enemy action can remove or restore this condition between hits.
  if (fullHp) {
    result.fullHpDefensePercent = fullHp * (1 - penalty / 100);
    result.defenseWithoutFullHp = result.defensePercent - (hp === 100 ? result.fullHpDefensePercent : 0);
  }
  return result;
}

/** Garrison's table value is a coefficient, boosted once during deck resolution. */
export function garrisonDefensePercent(boostedCoefficient: number, hpPercent: number): number {
  const lost = (100 - hpPercent) / 100;
  return boostedCoefficient * (4 * lost - lost ** 3);
}

export interface IncomingDamagePredictionResult {
  schemaVersion: 1;
  status: "verified-formula" | "provisional";
  enemyAttack: number;
  baseDefensePercent: number;
  weaponDefensePercent: number;
  weaponDefenseDownPercent?: number;
  summonDefensePercent: number;
  /** Per-weapon amounts after HP scaling, before the shared weapon DEF limit. */
  weaponDefenseContributions: EffectiveWeaponSkillEffect[];
  defensePercent: number;
  fullHpDefensePercent?: number;
  defenseWithoutFullHp?: number;
  overdriveReductionPercent?: number;
  rampartReductionPercent?: number;
  elementalDamageReductionPercents: number[];
  effectiveElementalDamageReductionPercent: number;
  nominalDamage: number;
  minimumDamage: number;
  maximumDamage: number;
}

export function calculateIncomingDamagePrediction(
  enemyAttack: number,
  defensePercent: number,
  elementalDamageReductionPercents: number[],
  random: { minimum?: number; maximum?: number } = {},
  weaponEffects: EffectiveWeaponSkillEffect[] = [],
  summonDefensePercent = 0,
  hpPercent = 100,
  weaponDefenseDownPercent = 0,
  overdriveReductionPercent = 0,
  rampartReductionPercent = 0,
): IncomingDamagePredictionResult | undefined {
  const weaponDefenseContributions = weaponEffects.map(effect => effect.kind === "weapon-garrison"
    ? { ...effect, effectiveAmountPercent: garrisonDefensePercent(effect.effectiveAmountPercent, hpPercent) }
    : effect);
  const weaponDefensePercent = Math.min(400, weaponDefenseContributions.reduce(
    (sum, contribution) => sum + contribution.effectiveAmountPercent,
    0,
  ));
  const totalDefensePercent = defensePercent + weaponDefensePercent + summonDefensePercent;
  // Bloodrage lowers base DEF separately from the capped positive weapon frame.
  if (weaponDefenseDownPercent >= 100) throw new RangeError("Base defense must be positive");
  const finalDefensePercent = weaponDefenseDownPercent
    ? (100 + totalDefensePercent) * (100 - weaponDefenseDownPercent) / 100 - 100
    : totalDefensePercent;
  // The defense floor when AF and other penalties stack is unverified.
  if (finalDefensePercent <= -100) return undefined;
  const { damage, reductionMultiplier } = incomingDamageBase(enemyAttack, finalDefensePercent, elementalDamageReductionPercents, rampartReductionPercent);
  // Keep the preview's OD reduction separate. Combat checks the mode after the party attacks.
  const baseDamage = damage * (1 - overdriveReductionPercent / 100);
  return {
    schemaVersion: 1,
    status: weaponDefenseDownPercent ? "provisional" : "verified-formula",
    ...(weaponDefenseDownPercent ? { weaponDefenseDownPercent } : {}),
    ...(overdriveReductionPercent ? { overdriveReductionPercent } : {}),
    ...(rampartReductionPercent ? { rampartReductionPercent } : {}),
    enemyAttack,
    baseDefensePercent: defensePercent,
    weaponDefensePercent,
    summonDefensePercent,
    weaponDefenseContributions,
    defensePercent: finalDefensePercent,
    elementalDamageReductionPercents,
    effectiveElementalDamageReductionPercent: (1 - reductionMultiplier) * 100,
    nominalDamage: Math.ceil(baseDamage),
    minimumDamage: Math.ceil(baseDamage * (random.minimum ?? 0.95)),
    maximumDamage: Math.ceil(baseDamage * (random.maximum ?? 1.05)),
  };
}
