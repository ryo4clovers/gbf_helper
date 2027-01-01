import { fighterAbilitiesSchema, fighterOriginStateSchema, consumeFighterOriginGauge, type FighterOriginState } from "./fighterOriginState.js";
import { beastFangDamage, beastFangPreAttenuationDamage } from "../damage/ability/beastFangDamage.js";
import type { NormalAttackCalculationRequest } from "../damage/normal/normalAttackCalculationRequest.js";

export type FighterAbility = "weapon-burst" | "beast-fang" | "ulfhedinn" | "unlimited-boost";
export type FighterTrigger = "manual" | "ulfhedinn" | "endless";
export type FighterAbilityEvent = {
  kind: "fighter-ability"; actorPosition: 0; name: string; ability: FighterAbility;
  trigger: FighterTrigger; hitCount: 0 | 1; damage: ReturnType<typeof beastFangDamage> | null; calculationStatus: "未計算" | "下書き";
  criticalDamage?: ReturnType<typeof beastFangDamage>; criticalBuff?: { ratePercent: number; damagePercent: number };
  preAttenuationDamage?: ReturnType<typeof beastFangPreAttenuationDamage>;
  debuffOutcome?: "hit" | "miss" | "unknown";
  triggerOrderVerified: boolean;
};
export const FIGHTER_ABILITY_WARNING = "オリファイ：ウェポンバーストIV・IV＋は使用前の闘心Lvで固定し、貫撃は武器と別乗算。無窮の蒼剣は12倍・約340万上限を仮定。ウールヴは追撃30%。ビーストファングの減衰は暫定、弱体は命中指定時。自動発動の共存順・他のダメージ技との抽選は未検証。";

/** Loadout is immutable during a battle; omitted on continuation means reuse it. */
export function configureFighterAbilities(state: FighterOriginState, loadout?: string[]): FighterOriginState {
  if (!loadout) return state;
  if (state.abilities && JSON.stringify([...state.abilities.loadout].sort()) !== JSON.stringify([...loadout].sort())) {
    throw new Error("戦闘開始後にオリファイの装備アビリティは変更できません");
  }
  return fighterOriginStateSchema.parse({ ...state, abilities: state.abilities ?? fighterAbilitiesSchema.parse({ loadout }) });
}

/** The same execution handles manual and normal-action triggers. Use only the adopted observed curve candidate. */
export function castFighterAbility(input: FighterOriginState, turn: number, gauge: number, ability: FighterAbility,
  trigger: FighterTrigger = "manual", triggerOrderVerified = true,
  context?: { calculation: NormalAttackCalculationRequest; elapsedSeconds: number; jobLevel?: number },
  elapsedSeconds = context?.elapsedSeconds ?? 0) {
  const state = structuredClone(input);
  const a = state.abilities;
  if (!a || (ability !== "weapon-burst" && !a.loadout.includes(ability))) throw new Error("装備していないアビリティです");
  const slot = ability === "weapon-burst" ? 0 : ability === "beast-fang" ? 1 : 2;
  if (trigger !== "manual" && ability !== "beast-fang") throw new Error("この自動アビリティは未対応です");
  if (trigger === "manual") {
    if (turn < a.woolExpiresOnTurn) throw new Error("ウールヴ効果中は手動アビリティを使用できません");
    if (ability === "unlimited-boost") {
      if (a.unlimitedUsed || state.level !== 5) throw new Error("アンリミは闘心5かつ未使用時のみ使用できます");
    } else if (turn < a.readyOnTurn[slot]) throw new Error("アビリティは再使用待ちです");
  }
  const enhanced = (context?.jobLevel ?? 50) === 50;
  const name = { "weapon-burst": enhanced ? "ウェポンバーストIV＋" : "ウェポンバーストIV", "beast-fang": "ビーストファング", "ulfhedinn": "ウールヴヘジン", "unlimited-boost": "アンリミテッド・ブースト" }[ability];
  if (ability === "weapon-burst") {
    gauge = 100;
    a.weaponBurstLevel = state.level;
    if (enhanced) state.level = Math.min(5, state.level + 1); // Direct gain does not consume gauge/remainder.
    a.weaponBurstExpiresOnTurn = turn + 3;
    a.readyOnTurn[0] = turn + 5;
  } else if (ability === "ulfhedinn") {
    if (gauge !== 100) throw new Error("ウールヴはゲージ100%の観測範囲に対応しています");
    gauge -= 100;
    const consumed = consumeFighterOriginGauge(state, 100, 50);
    state.level = consumed.level;
    state.consumedGaugeRemainder = consumed.consumedGaugeRemainder;
    a.woolExpiresOnTurn = turn + 4;
    a.readyOnTurn[2] = turn + 5;
  } else if (ability === "beast-fang") {
    a.fangDebuffObserved = true;
    a.fangCapObserved = true;
    if (context?.calculation.beastFangDebuffHit === true) a.fangDebuffExpiresAt = elapsedSeconds + 180;
    a.fangCapExpiresOnTurn = turn + 2; // Refresh candidate; not a buff-duration extension operation.
    if (trigger === "manual") a.readyOnTurn[1] = turn + 7;
  } else {
    a.unlimitedPrepared = a.unlimitedUsed = true;
  }
  // Context must represent the state BEFORE this cast's debuff/cap are applied.
  const damage = ability === "beast-fang" && context ? beastFangDamage(context.calculation) : null;
  const critical = damage?.trace.weaponCritical;
  // Non-guaranteed weapon criticals need a separate branch; guaranteed ones are already applied.
  const partialCritical = damage && critical && critical.effectiveRatePercent > 0 && critical.effectiveRatePercent < 100
    && damage.trace.advantageous;
  const event: FighterAbilityEvent = { kind: "fighter-ability", actorPosition: 0, name, ability, trigger,
    hitCount: ability === "beast-fang" ? 1 : 0, damage, calculationStatus: damage ? "下書き" : "未計算", triggerOrderVerified,
    ...(partialCritical && context ? { criticalDamage: beastFangDamage(context.calculation, critical.criticalDamageBonusPercent), criticalBuff: { ratePercent: critical.effectiveRatePercent, damagePercent: critical.criticalDamageBonusPercent } } : {}),
    ...(ability === "beast-fang" && context ? { preAttenuationDamage: beastFangPreAttenuationDamage(context.calculation),
      debuffOutcome: context.calculation.beastFangDebuffHit === undefined ? "unknown" as const : context.calculation.beastFangDebuffHit ? "hit" as const : "miss" as const } : {}),
  };
  return { state, gauge, event };
}

export function fighterNormalTriggers(state: FighterOriginState, turn: number): FighterTrigger[] {
  const a = state.abilities;
  if (!a?.loadout.includes("beast-fang")) return [];
  // Stable internal order only. The log cannot identify which of the two identical casts fires first.
  return [...(turn < a.woolExpiresOnTurn ? ["ulfhedinn" as const] : []), ...(a.endless ? ["endless" as const] : [])];
}
