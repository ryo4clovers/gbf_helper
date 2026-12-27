import type { DeckSnapshot, DeckSummon, EffectiveWeaponSkillEffect } from "../../types/index.js";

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
  attack: { enemyAttack: number; defensePercent: number; elementalDamageReductionPercents: number[] },
  element?: string, random?: { minimum?: number; maximum?: number }, penalty = weaponDefensePenalty(deck)) {
  if (penalty >= 100) return undefined;
  return calculateIncomingDamagePrediction(attack.enemyAttack, attack.defensePercent,
    [...attack.elementalDamageReductionPercents, ...resolveWeaponDamageReductions(deck, element)], random,
    (deck.effectiveWeaponSkillEffects ?? []).filter(e =>
      (e.kind === "weapon-defense-up" || e.kind === "weapon-garrison") &&
      (e.activeThroughTurn === undefined || turn <= e.activeThroughTurn) &&
      (e.elementCode === undefined || e.elementCode === deck.protagonist.elementCode)),
    resolveSummonDefense(deck.summons, deck.protagonist.elementCode), hp, penalty);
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
): IncomingDamagePredictionResult {
  const weaponDefenseContributions = weaponEffects.map(effect => effect.kind === "weapon-garrison"
    ? { ...effect, effectiveAmountPercent: garrisonDefensePercent(effect.effectiveAmountPercent, hpPercent) }
    : effect);
  const weaponDefensePercent = Math.min(400, weaponDefenseContributions.reduce(
    (sum, contribution) => sum + contribution.effectiveAmountPercent,
    0,
  ));
  const totalDefensePercent = defensePercent + weaponDefensePercent + summonDefensePercent;
  const reductionMultiplier = elementalDamageReductionPercents.reduce(
    (product, percent) => product * (1 - percent / 100),
    1,
  );
  // Bloodrage lowers base DEF separately from the capped positive weapon frame.
  if (weaponDefenseDownPercent >= 100) throw new RangeError("Base defense must be positive");
  const finalDefensePercent = weaponDefenseDownPercent
    ? (100 + totalDefensePercent) * (100 - weaponDefenseDownPercent) / 100 - 100
    : totalDefensePercent;
  const baseDamage = enemyAttack / ((100 + finalDefensePercent) / 100) * reductionMultiplier;
  return {
    schemaVersion: 1,
    status: weaponDefenseDownPercent ? "provisional" : "verified-formula",
    ...(weaponDefenseDownPercent ? { weaponDefenseDownPercent } : {}),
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
