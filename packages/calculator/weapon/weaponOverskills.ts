import type { BattleDamageEffects } from "../damage/common/battleDamageEffects.js";
import { matchesWeaponCombatCondition, matchesWeaponSkillTarget } from "./weaponSkillTarget.js";
import { weaponEffectAtTurn } from "./weaponTurnGrowth.js";
import type { DeckSnapshot } from "../types/index.js";
import type { DamageAttenuationProfile } from "../damage/common/damageAttenuationCalculator.js";

/** Weapon frames only: actor buffs and account caps never generate overskills. */
export function calculateWeaponOverskills(deck: DeckSnapshot, turn = 1, hpPercent = 100, state?: BattleDamageEffects) {
  const sum = (kind: string) => (deck.effectiveWeaponSkillEffects ?? [])
    .filter(effect => effect.kind === kind && (!effect.elementCode || effect.elementCode === deck.protagonist.elementCode) && matchesWeaponSkillTarget(deck, effect) && matchesWeaponCombatCondition(effect, state))
    .reduce((total, effect) => total + weaponEffectAtTurn(effect, turn, hpPercent).effectiveAmountPercent, 0);
  const round = (value: number) => Math.round(value * 1e6) / 1e6;
  const addedRate = round(Math.min(100, Math.max(0, sum("double-attack-rate-up") - sum("double-attack-rate-down") - 75) * .4
    + Math.max(0, sum("triple-attack-rate-up") - 75) * .6));
  // Provisional: force an existing Multi overskill, pending a 0%-excess observation.
  const forced = addedRate > 0 && deck.effectiveWeaponSkillEffects?.some(e => e.kind === "guaranteed-overskill-multi"
    && turn >= 1 && turn <= (e.activeThroughTurn ?? 0) && matchesWeaponSkillTarget(deck, e));
  const excessCap = Math.max(0, sum("normal-frame-damage-cap-up") - 20)
    + Math.max(0, sum("special-frame-damage-cap-up") - 20);
  return {
    verificationStatus: "下書き" as const,
    damageCapPenetrationPercent: excessCap < 2 ? 0 : round(Math.min(20, excessCap / 2)),
    addedHitRatePercent: forced ? 100 : addedRate,
    sources: ["https://gbf.wiki/Overskills", "https://gbf.wiki/Damage_Cap"],
  };
}

/** Penetration raises the retained fraction, not thresholds or the unattenuated segment. */
export function applyDamageCapPenetration(profile: DamageAttenuationProfile, percent: number): DamageAttenuationProfile {
  if (!Number.isFinite(percent) || percent < 0 || percent > 20) throw new Error("Invalid weapon damage cap penetration");
  if (percent === 0) return profile;
  return { ...profile, lines: profile.lines.map(line => ({ ...line, passRate: Math.min(1, line.passRate * (1 + percent / 100)) })) };
}
