import { type AbilityDamageProfile, calculateEffectiveAbilityMultiplier, resolveAbilityDamageVariant } from "../../../../packages/calculator/damage/ability/abilityDamageProfile.js";
import { ABILITY_DAMAGE_PROFILES } from "../../../../packages/calculator/damage/ability/abilityDamageProfiles.js";

export const OBSERVED_ABILITY_DAMAGE_UP_PERCENT = 34;

export function observedDriveBurstMultiplier(): number {
  const variant = resolveAbilityDamageVariant(ABILITY_DAMAGE_PROFILES["2040"], {
    enemyMode: "normal",
  });
  return calculateEffectiveAbilityMultiplier(
    variant.multiplier,
    OBSERVED_ABILITY_DAMAGE_UP_PERCENT,
  ).min;
}

export function makeDriveBurstProfile(): AbilityDamageProfile {
  return {
    schemaVersion: 1,
    abilityId: "2040",
    name: "ドライブバースト",
    element: "own",
    targeting: "single",
    variants: [
      {
        id: "overdrive",
        condition: { type: "enemy-mode", mode: "overdrive" },
        multiplier: { min: 3, max: 3 },
        hitCount: 1,
        attenuation: { status: "unresolved" },
        verificationStatus: "下書き",
        source: "secondary-source-and-user-observation",
      },
      {
        id: "default",
        condition: { type: "always" },
        multiplier: { min: 1.5, max: 1.5 },
        hitCount: 1,
        attenuation: { status: "unresolved" },
        verificationStatus: "下書き",
        source: "user-observation",
      },
    ],
  };
}
