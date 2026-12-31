import { resolvePendulumCaps } from "../../weapon/weaponDamageCaps.js";
import { summarizeWeaponSupplemental, weaponSupplementalLimit, type OtherWeaponSkillResult } from "../../weapon/otherWeaponSkillCalculator.js";
import type { DeckSnapshot, WeaponSkillEffectKind } from "../../types/index.js";
import { resolveBattleDamageEffects, type BattleDamageEffects } from "../common/battleDamageEffects.js";

/** Keep normal-only effects out of ability/charge calculations. Numeric caps are provisional. */
export function calculateNormalAttackSkillFrames(deck: DeckSnapshot, targetElementCode?: string, enemyMaxHp?: number, state?: BattleDamageEffects) {
  const matching = (kind: WeaponSkillEffectKind) => (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) => effect.kind === kind && (effect.elementCode === undefined || effect.elementCode === deck.protagonist.elementCode),
  );
  const rate = (kind: WeaponSkillEffectKind, cap: number) => {
    // Blessing checks the actual foe even on destruction hits. Only the strongest eligible weapon applies.
    const contributions = kind === "elemental-superiority-damage-up"
      ? matching(kind).filter(effect => effect.targetElementCode === undefined || effect.targetElementCode === targetElementCode)
        .sort((a, b) => b.effectiveAmountPercent - a.effectiveAmountPercent).slice(0, 1)
      : resolvePendulumCaps(matching(kind), state);
    const rawPercent = contributions.reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0);
    return { contributions, rawPercent, effectivePercent: Math.min(cap, rawPercent), capPercent: cap };
  };
  const flat = (kind: WeaponSkillEffectKind, cap: number) => {
    const contributions = matching(kind);
    if (kind === "normal-supplemental-damage" && (state?.attackActionNumber ?? 1) >= 2) {
      contributions.push(...matching("repeat-normal-supplemental-damage"));
    }
    const summary = summarizeWeaponSupplemental(contributions, cap, kind === "normal-supplemental-damage" ? enemyMaxHp : undefined);
    return { contributions, rawAmount: summary.uncappedAmount, effectiveAmount: summary.effectiveAmount, capAmount: cap };
  };
  return {
    defenseIgnore: rate("enemy-defense-ignore", 30),
    damageCap: rate("normal-only-damage-cap-up", 20),
    damageAmplification: rate("normal-only-damage-dealt-up", 30),
    specialDamageAmplification: rate("special-normal-damage-dealt-up", 20),
    neutralFoe: targetElementCode === "7" ? rate("neutral-foe-damage-up", 10) : undefined,
    elementalSuperiority: rate("elemental-superiority-damage-up", 30),
    supplementalDamage: flat("normal-supplemental-damage", 100_000),
    separateSupplementalDamage: flat("separate-normal-supplemental-damage", 100_000),
  };
}

/** Extra Weapon Skill A damage beyond the first hit. Splits and echoes reuse their parent swing. */
export function multiattackSupplements(deck: DeckSnapshot, weapons: OtherWeaponSkillResult, maxHp?: number) {
  const effects = deck.effectiveWeaponSkillEffects?.filter(e =>
    e.kind === "multiattack-supplemental-damage" && e.elementCode === deck.protagonist.elementCode);
  if (!effects?.length) return undefined;
  const base = weapons.supplementalDamage;
  const critical = weapons.criticalHit?.combinedSupplemental ?? base;
  const limit = weaponSupplementalLimit(base.capAmount ?? 100_000, maxHp, base.contributions);
  return [2, 3, 4].map(hitNumber => {
    const contributions = effects.filter(e => e.hitNumber === hitNumber);
    const raw = contributions.reduce((sum, e) => sum + (e.effectiveAmountFlat ?? 0), 0);
    const delta = (existing: number) => Math.min(raw, Math.max(0, limit - existing));
    return { hitNumber, contributions, normal: delta(base.effectiveAmount), critical: delta(critical.effectiveAmount) };
  });
}

export function effectiveEnemyDefense(deck: DeckSnapshot, defense: number, effects?: BattleDamageEffects) {
  const frame = calculateNormalAttackSkillFrames(deck).defenseIgnore;
  const debuffs = resolveBattleDamageEffects(effects);
  const defenseAfterDebuffs = defense * (1 - debuffs.totalDefenseDownPercent / 100);
  return { originalDefense: defense, defenseAfterDebuffs, defenseDownPercent: debuffs.totalDefenseDownPercent,
    effectiveDefense: defenseAfterDebuffs * (1 - frame.effectivePercent / 100) * (1 - (effects?.jobDefenseIgnorePercent ?? 0) / 100),
    ...(effects?.jobDefenseIgnorePercent ? { jobDefenseIgnorePercent: effects.jobDefenseIgnorePercent } : {}), ...frame };
}
