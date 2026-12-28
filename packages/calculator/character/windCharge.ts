import { calculateProfileDamage } from "../damage/ability/automaticAbilityDamage.js";
import { PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES } from "../damage/common/damageAttenuationCalculator.js";
import type { NormalAttackCalculationRequest } from "../damage/normal/normalAttackCalculationRequest.js";
import { ANILA, NARMAYA } from "./windSupport.js";

export const windChargeNames = {
  anila: "前途羊羊意気羊羊＋", grimnir: "天佑神助晄＋", narmaya: "胡蝶刃・屠龍＋",
};

export function calculateWindCharge(calculation: NormalAttackCalculationRequest, key: "anila" | "narmaya", lbCriticalPercent = 0) {
  const massive = PROVISIONAL_STANDARD_DAMAGE_ATTENUATION_PROFILES.chargeAttackMassive;
  const anila = key === "anila";
  // Only the approximate cap is known for Narmaya. Preserve the shape of the standard profile.
  const attenuation = anila ? massive : {
    id: "narmaya-unworldly-candidate", name: "胡蝶刃・屠龍（約290万・暫定）",
    lines: massive.lines.map(line => ({ ...line, threshold: Math.round(line.threshold * 2_900_000 / 1_685_000) })),
  };
  return calculateProfileDamage(calculation, key + "-charge", {
    name: windChargeNames[key], characterId: anila ? ANILA : NARMAYA, element: "character",
    // 2015 fits all six Summer Anila observations (four normal, two OD).
    multiplier: anila ? 4.5 : 12.5, fixedChargeDamage: anila ? 2015 : 2000, attenuation,
    source: "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/" + (anila ? "219299" : "274463"),
    multiplierStatus: "二次情報・固定加算と減衰は暫定",
  }, lbCriticalPercent, "charge", 1);
}
