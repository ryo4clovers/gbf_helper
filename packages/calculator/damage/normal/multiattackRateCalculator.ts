import { weaponMastery } from "../../protagonist/weaponMastery.js";
import { resolveProtagonistNormalAttackSupport } from "../../protagonist/protagonistNormalAttackSupport.js";
import type { BattleDamageEffects } from "../common/battleDamageEffects.js";
import { matchesWeaponCombatCondition, matchesWeaponSkillTarget } from "../../weapon/weaponSkillTarget.js";
import { weaponEffectAtTurn } from "../../weapon/weaponTurnGrowth.js";
import type { DeckSnapshot, EffectiveWeaponSkillEffect } from "../../types/index.js";

export interface MultiattackRateContribution {
  sourceType:
    | "job-base"
    | "job-level"
    | "master-level"
    | "perfection-proof"
    | "job-limit-bonus"
    | "job-completion"
    | "memorial-item"
    | "battle-buff"
    | "weapon-skill";
  sourceName: string;
  doubleAttackRatePercent: number;
  tripleAttackRatePercent: number;
  verificationStatus: "検証済み" | "下書き";
}

export interface ProtagonistMultiattackRateResult {
  schemaVersion: 1;
  status: "provisional";
  scope: "job-weapon-and-account-items";
  doubleAttackRatePercent: number;
  tripleAttackRatePercent: number;
  /** Net weapon DA after the 75% ceiling. Haunt can make it negative. */
  weaponSkillDoubleAttackRatePercent: number;
  weaponSkillTripleAttackRatePercent: number;
  uncappedWeaponSkillDoubleAttackRatePercent: number;
  uncappedWeaponSkillTripleAttackRatePercent: number;
  uncappedDoubleAttackRatePercent: number;
  uncappedTripleAttackRatePercent: number;
  guaranteedMinimumAttackCount: 1 | 2 | 3;
  contributions: MultiattackRateContribution[];
  issues: Array<"job-base-rate-unresolved" | "character-effects-unresolved" | "battle-buffs-unresolved">;
}

function roundPercentage(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function matchingWeaponRateEffects(
  deck: DeckSnapshot,
  kind: "double-attack-rate-up" | "double-attack-rate-down" | "triple-attack-rate-up",
  turn: number, hpPercent: number, state?: BattleDamageEffects,
): EffectiveWeaponSkillEffect[] {
  return (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === kind && matchesWeaponSkillTarget(deck, effect) && matchesWeaponCombatCondition(effect, state) &&
      (kind !== "double-attack-rate-down" || effect.elementCode === deck.protagonist.elementCode),
  ).map(effect => weaponEffectAtTurn(effect, turn, hpPercent));
}

/** Resolves protagonist rates for one turn. Includes explicit Blood Oath. Other dynamic battle buffs remain unresolved. */
export function calculateProtagonistMultiattackRates(
  deck: DeckSnapshot, turn = 1, hpPercent = 100, state?: BattleDamageEffects, mythicalLancerLevel?: number,
): ProtagonistMultiattackRateResult {
  const job = deck.protagonist.job;
  const contributions: MultiattackRateContribution[] = [];
  const mastery = weaponMastery(deck);
  const lancer = resolveProtagonistNormalAttackSupport(deck, mythicalLancerLevel).mythicalLancerLevel;
  if (lancer) contributions.push({
    sourceType: "battle-buff", sourceName: "神伝の槍手Lv" + lancer,
    doubleAttackRatePercent: lancer * 20, tripleAttackRatePercent: lancer * 20, verificationStatus: "下書き",
  });
  if (job?.masterId === "160401") contributions.push({
    sourceType: "battle-buff", sourceName: "研ぎ澄まされし身体",
    doubleAttackRatePercent: -50, tripleAttackRatePercent: -50, verificationStatus: "下書き",
  });
  const guaranteedDA = job?.masterId === "100501" || mastery.guaranteedDA;
  const hunt = job?.masterId === "170501" && (job.level ?? 0) >= 20 ? Math.min(10,state?.enemyDebuffCount ?? 0) : 0;
  if (mastery.da || hunt) contributions.push({
    sourceType: "battle-buff", sourceName: hunt ? "ハウンド" : mastery.daSource,
    doubleAttackRatePercent: mastery.da + 10 * hunt, tripleAttackRatePercent: mastery.ta + 5 * hunt, verificationStatus: "下書き",
  });
  if (job?.baseDoubleAttackRate !== undefined || job?.baseTripleAttackRate !== undefined) {
    contributions.push({
      sourceType: "job-base",
      sourceName: `${job.name ?? job.masterId} 基礎率`,
      doubleAttackRatePercent: job.baseDoubleAttackRate ?? 0,
      tripleAttackRatePercent: job.baseTripleAttackRate ?? 0,
      verificationStatus: "下書き",
    });
  }
  if (
    job?.jobCompletionDoubleAttackRate !== undefined ||
    job?.jobCompletionTripleAttackRate !== undefined
  ) {
    contributions.push({
      sourceType: "job-completion",
      sourceName: "取得済みジョブのコンプリートボーナス合計",
      doubleAttackRatePercent: job.jobCompletionDoubleAttackRate ?? 0,
      tripleAttackRatePercent: job.jobCompletionTripleAttackRate ?? 0,
      verificationStatus: "検証済み",
    });
  }
  for (const bonus of job?.multiattackRateBonuses ?? []) {
    contributions.push({
      sourceType: bonus.sourceType,
      sourceName: bonus.sourceName ?? `${job?.name ?? job?.masterId ?? "ジョブ"} ${bonus.sourceType} Lv${bonus.level}`,
      doubleAttackRatePercent: bonus.doubleAttackRatePercent,
      tripleAttackRatePercent: bonus.tripleAttackRatePercent,
      verificationStatus: bonus.verificationStatus,
    });
  }
  const doubleEffects = matchingWeaponRateEffects(deck, "double-attack-rate-up", turn, hpPercent, state);
  const penalties = matchingWeaponRateEffects(deck, "double-attack-rate-down", turn, hpPercent, state);
  const tripleEffects = matchingWeaponRateEffects(deck, "triple-attack-rate-up", turn, hpPercent, state);
  const weaponEffects = new Map<string, MultiattackRateContribution>();
  for (const effect of [...doubleEffects, ...penalties, ...tripleEffects]) {
    const key = `${effect.sourceWeaponSlot}:${effect.sourceSkillId}`;
    const contribution = weaponEffects.get(key) ?? {
      sourceType: "weapon-skill" as const,
      sourceName: effect.sourceSkillName,
      doubleAttackRatePercent: 0,
      tripleAttackRatePercent: 0,
      verificationStatus: effect.verificationStatus,
    };
    if (effect.kind === "double-attack-rate-up") contribution.doubleAttackRatePercent += effect.effectiveAmountPercent;
    if (effect.kind === "double-attack-rate-down") contribution.doubleAttackRatePercent -= effect.effectiveAmountPercent;
    if (effect.kind === "triple-attack-rate-up") contribution.tripleAttackRatePercent += effect.effectiveAmountPercent;
    weaponEffects.set(key, contribution);
  }
  contributions.push(...weaponEffects.values());
  if (
    deck.protagonist.memorialDoubleAttackRatePercent !== undefined ||
    deck.protagonist.memorialTripleAttackRatePercent !== undefined
  ) {
    contributions.push({
      sourceType: "memorial-item",
      sourceName: "神滅の印章（大事なもの）",
      doubleAttackRatePercent: deck.protagonist.memorialDoubleAttackRatePercent ?? 0,
      tripleAttackRatePercent: deck.protagonist.memorialTripleAttackRatePercent ?? 0,
      verificationStatus: "下書き",
    });
  }
  if (state?.bloodOath) contributions.push({
    sourceType: "battle-buff", sourceName: "血の誓印", doubleAttackRatePercent: 0,
    tripleAttackRatePercent: 100, verificationStatus: "下書き",
  });
  const nonWeaponContributions = contributions.filter((contribution) => contribution.sourceType !== "weapon-skill");
  const weaponContributions = contributions.filter((contribution) => contribution.sourceType === "weapon-skill");
  const uncappedWeaponSkillDoubleAttackRatePercent = roundPercentage(
    weaponContributions.reduce((sum, contribution) => sum + contribution.doubleAttackRatePercent, 0),
  );
  const uncappedWeaponSkillTripleAttackRatePercent = roundPercentage(
    weaponContributions.reduce((sum, contribution) => sum + contribution.tripleAttackRatePercent, 0),
  );
  // Apply the floor only after adding job and account rates, so a penalty can offset base DA.
  const weaponSkillDoubleAttackRatePercent = Math.min(75, uncappedWeaponSkillDoubleAttackRatePercent);
  const weaponSkillTripleAttackRatePercent = Math.min(75, Math.max(0, uncappedWeaponSkillTripleAttackRatePercent));
  const uncappedDoubleAttackRatePercent = roundPercentage(
    nonWeaponContributions.reduce((sum, contribution) => sum + contribution.doubleAttackRatePercent, 0) +
      weaponSkillDoubleAttackRatePercent,
  );
  const uncappedTripleAttackRatePercent = roundPercentage(
    nonWeaponContributions.reduce((sum, contribution) => sum + contribution.tripleAttackRatePercent, 0) +
      weaponSkillTripleAttackRatePercent,
  );
  const cappedDoubleAttackRatePercent = Math.min(100, Math.max(0, uncappedDoubleAttackRatePercent));
  const guaranteedTA = deck.effectiveWeaponSkillEffects?.some(e => e.kind === "guaranteed-triple-attack" && matchesWeaponSkillTarget(deck, e) && matchesWeaponCombatCondition(e, state));
  const cappedTripleAttackRatePercent = guaranteedTA ? 100 : Math.min(100, Math.max(0, uncappedTripleAttackRatePercent));
  return {
    schemaVersion: 1,
    status: "provisional",
    scope: "job-weapon-and-account-items",
    // The game truncates the final summed DA/TA values before displaying and rolling them.
    doubleAttackRatePercent: guaranteedDA ? 100 : Math.floor(cappedDoubleAttackRatePercent),
    tripleAttackRatePercent: Math.floor(cappedTripleAttackRatePercent),
    guaranteedMinimumAttackCount: guaranteedTA ? 3 : guaranteedDA ? 2 : 1,
    weaponSkillDoubleAttackRatePercent,
    weaponSkillTripleAttackRatePercent,
    uncappedWeaponSkillDoubleAttackRatePercent,
    uncappedWeaponSkillTripleAttackRatePercent,
    uncappedDoubleAttackRatePercent,
    uncappedTripleAttackRatePercent,
    contributions,
    issues: [
      ...(job?.baseDoubleAttackRate === undefined || job.baseTripleAttackRate === undefined
        ? (["job-base-rate-unresolved"] as const)
        : []),
      ...(deck.characters.length > 0 ? (["character-effects-unresolved"] as const) : []),
      "battle-buffs-unresolved",
    ],
  };
}
