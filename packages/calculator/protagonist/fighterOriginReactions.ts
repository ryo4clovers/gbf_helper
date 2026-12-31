import { chargeGain } from "../damage/normal/weaponAttackSequence.js";

export interface FighterOriginIncomingInput {
  chargeGainModifier?: number;
  level: number; hpBefore: number; hpAfter: number; maxHp: number; chargeBefore: number; incomingChargeGain?: number;
}

export function risingHeartGain(loss: number, maxHp: number, modifier = 0) {
  return chargeGain(2 * Math.ceil(50 * loss / maxHp), modifier);
}

/** Actual HP loss is measured after barrier absorption.
 * An observed gauge gain overrides the estimate.
 * This currently supports one incoming hit on the protagonist per turn.
 */
export function resolveFighterOriginIncoming(input: FighterOriginIncomingInput): {
  hpLost: number; chargeAfterIncoming: number; counterActions: number; counterDamageSupported: boolean;
  chargeAfterCounter: number; turnEndThresholdReached: boolean; warnings: string[];
} {
  const { level, hpBefore, hpAfter, maxHp, chargeBefore, incomingChargeGain } = input;
  if (!Number.isFinite(input.chargeGainModifier ?? 0) || !Number.isInteger(level) || level < 0 || level > 5 ||
      ![hpBefore, hpAfter, maxHp, chargeBefore].every(Number.isFinite) || maxHp <= 0 ||
      hpBefore < 0 || hpAfter < 0 || hpBefore > maxHp || hpAfter > maxHp || chargeBefore < 0 || chargeBefore > 100 ||
      (incomingChargeGain !== undefined && (!Number.isFinite(incomingChargeGain) || incomingChargeGain < 0 || incomingChargeGain > 100))) {
    throw new Error("Invalid Fighter Origin incoming state");
  }
  const hpLost = Math.max(0, hpBefore - hpAfter);
  const warnings = [];
  const gain = hpLost > 0 ? incomingChargeGain ?? risingHeartGain(hpLost, maxHp, input.chargeGainModifier) : 0;
  if (hpLost > 0 && incomingChargeGain === undefined) warnings.push("被弾ゲージはHP減少率×50の切り上げを2倍。複数の上昇量補正との合成順は暫定");
  const chargeAfterIncoming = Math.min(100, chargeBefore + gain);
  const counterActions = hpLost > 0 && hpAfter > 0 && level === 5 ? 1 : 0;
  const counterGain = chargeGain(5, input.chargeGainModifier ?? 0);
  if (counterActions) warnings.push("闘心Lv5のカウンターダメージは1倍1回で試算。観測した2成分の内訳と倍率は要検証");
  const turnEndThresholdReached = hpLost * 10 >= maxHp;
  if (turnEndThresholdReached) warnings.push("HP10%消費時の累積強化はターン終了処理で試算");
  return { hpLost, chargeAfterIncoming, counterActions, counterDamageSupported: true,
    chargeAfterCounter: Math.min(100, chargeAfterIncoming + counterActions * counterGain), turnEndThresholdReached, warnings };
}
