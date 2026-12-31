import { z } from "zod";

export const FIGHTER_ORIGIN_ID = "100501";
export const FIGHTER_ORIGIN_UNRESOLVED = "オリファイ：闘心の攻防・確定クリティカル・与ダメージ、通常分割、奥義後のLv更新を試算。被弾ゲージは実HP減少率から推定、闘心Lv5で反撃1倍。HP10%消費時の攻防・上限の累積数値、反撃の内訳は要検証。";
export const fighterLoadoutSchema = z.array(z.enum(["beast-fang", "ulfhedinn", "unlimited-boost"])).max(3)
  .refine(v => new Set(v).size === v.length, "アビリティの装備が重複しています");
export const fighterAbilitiesSchema = z.object({
  loadout: fighterLoadoutSchema,
  readyOnTurn: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative()]).default([1, 1, 1]),
  weaponBurstExpiresOnTurn: z.number().int().nonnegative().default(0),
  weaponBurstLevel: z.number().int().min(0).max(5).optional(),
  woolExpiresOnTurn: z.number().int().nonnegative().default(0),
  fangCapObserved: z.boolean().default(false),
  fangDebuffObserved: z.boolean().default(false),
  fangCapExpiresOnTurn: z.number().int().nonnegative().default(0),
  fangDebuffExpiresAt: z.number().finite().nonnegative().default(0),
  unlimitedPrepared: z.boolean().default(false),
  unlimitedUsed: z.boolean().default(false),
  endless: z.boolean().default(false),
}).strict().refine(v => !v.unlimitedPrepared || (v.unlimitedUsed && !v.endless), "アンリミ準備状態が不正です");
export const fighterOriginStateSchema = z.object({
  level: z.number().int().min(0).max(5).default(0),
  consumedGaugeRemainder: z.number().finite().min(0).lt(100).default(0),
  toughness: z.number().int().min(0).max(5).optional(),
  conversionPursuit: z.literal(true).optional(),
  abilities: fighterAbilitiesSchema.optional(),
}).strict();
export type FighterOriginState = z.infer<typeof fighterOriginStateSchema>;

export function consumeFighterOriginGauge(state: FighterOriginState, consumed: number, jobLevel: number) {
  if (!Number.isFinite(consumed) || consumed < 0) throw new Error("Consumed gauge must be non-negative");
  const total = state.consumedGaugeRemainder + consumed;
  return fighterOriginStateSchema.parse({
    ...state,
    level: Math.min(jobLevel >= 40 ? 5 : 3, state.level + Math.floor(total / 100)),
    consumedGaugeRemainder: total % 100,
  });
}
