import type { DamageModifier } from "../types/types.js";

export interface RingOfDeathSettings { hpEnabled: boolean; damageEnabled: boolean; }

export const RING_OF_DEATH_WARNING: string = "リング・オブ・デス：闇主人公単独のHP・対光通常攻撃と初回フォールン奥義の観測に基づく暫定対応。味方キャラ・アビリティ・追撃・固定加算・減衰境界・他条件は未検証です。表示HPを変更せず、戦闘HPの補正枠へ30ポイント、対光与ダメージの既存枠へ10ポイントを加算します。";

// New effects are opt-in. A legacy item-level enabled flag never enables either action.
export function resolveRingOfDeathSettings(settings?: { items?: Record<string, { hpEnabled?: boolean; damageEnabled?: boolean } | undefined> }, overrides: { ringOfDeathHpEnabled?: boolean; ringOfDeathDamageEnabled?: boolean } = {}): RingOfDeathSettings {
  const saved = settings?.items?.["2003"];
  return {
    hpEnabled: overrides.ringOfDeathHpEnabled ?? saved?.hpEnabled ?? false,
    damageEnabled: overrides.ringOfDeathDamageEnabled ?? saved?.damageEnabled ?? false,
  };
}

export function ringOfDeathDamageModifiers(enabled: boolean): DamageModifier[] {
  return enabled ? [{ stage: "target-element-damage", amountPercent: 10,
    sourceType: "account-item", sourceId: "2003:200302", sourceName: "リング・オブ・デス（対光・暫定）",
    elementCode: "6", targetElementCode: "5", verificationStatus: "下書き" }] : [];
}

export function ringOfDeathDamagePercent(modifiers: DamageModifier[] | undefined, elementCode: string | undefined, enemyElementCode: string | undefined): number {
  if (elementCode !== "6" || enemyElementCode !== "5") return 0;
  return (modifiers ?? []).filter(m => m.sourceId === "2003:200302" && m.stage === "target-element-damage")
    .reduce((sum, m) => sum + m.amountPercent, 0);
}
