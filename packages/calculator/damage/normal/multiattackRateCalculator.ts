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
  weaponSkillDoubleAttackRatePercent: number;
  weaponSkillTripleAttackRatePercent: number;
  uncappedWeaponSkillDoubleAttackRatePercent: number;
  uncappedWeaponSkillTripleAttackRatePercent: number;
  uncappedDoubleAttackRatePercent: number;
  uncappedTripleAttackRatePercent: number;
  guaranteedMinimumAttackCount: 1 | 2;
  contributions: MultiattackRateContribution[];
  issues: Array<"job-base-rate-unresolved" | "character-effects-unresolved" | "battle-buffs-unresolved">;
}

function roundPercentage(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function matchingWeaponRateEffects(
  deck: DeckSnapshot,
  kind: "double-attack-rate-up" | "triple-attack-rate-up",
): EffectiveWeaponSkillEffect[] {
  const elementCode = deck.protagonist.elementCode;
  return (deck.effectiveWeaponSkillEffects ?? []).filter(
    (effect) =>
      effect.kind === kind &&
      (elementCode === undefined || effect.elementCode === undefined || effect.elementCode === elementCode),
  );
}

/** Resolves static protagonist rates. Dynamic character effects and battle buffs remain outside this scope. */
export function calculateProtagonistMultiattackRates(
  deck: DeckSnapshot,
): ProtagonistMultiattackRateResult {
  const job = deck.protagonist.job;
  const contributions: MultiattackRateContribution[] = [];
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
  const doubleEffects = matchingWeaponRateEffects(deck, "double-attack-rate-up");
  const tripleEffects = matchingWeaponRateEffects(deck, "triple-attack-rate-up");
  const weaponEffects = new Map<string, MultiattackRateContribution>();
  for (const effect of [...doubleEffects, ...tripleEffects]) {
    const key = `${effect.sourceWeaponSlot}:${effect.sourceSkillId}`;
    const contribution = weaponEffects.get(key) ?? {
      sourceType: "weapon-skill" as const,
      sourceName: effect.sourceSkillName,
      doubleAttackRatePercent: 0,
      tripleAttackRatePercent: 0,
      verificationStatus: effect.verificationStatus,
    };
    if (effect.kind === "double-attack-rate-up") contribution.doubleAttackRatePercent += effect.effectiveAmountPercent;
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
  const nonWeaponContributions = contributions.filter((contribution) => contribution.sourceType !== "weapon-skill");
  const weaponContributions = contributions.filter((contribution) => contribution.sourceType === "weapon-skill");
  const uncappedWeaponSkillDoubleAttackRatePercent = roundPercentage(
    weaponContributions.reduce((sum, contribution) => sum + contribution.doubleAttackRatePercent, 0),
  );
  const uncappedWeaponSkillTripleAttackRatePercent = roundPercentage(
    weaponContributions.reduce((sum, contribution) => sum + contribution.tripleAttackRatePercent, 0),
  );
  const weaponSkillDoubleAttackRatePercent = Math.min(75, Math.max(0, uncappedWeaponSkillDoubleAttackRatePercent));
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
  const cappedTripleAttackRatePercent = Math.min(100, Math.max(0, uncappedTripleAttackRatePercent));
  return {
    schemaVersion: 1,
    status: "provisional",
    scope: "job-weapon-and-account-items",
    // The game truncates the final summed DA/TA values before displaying and rolling them.
    doubleAttackRatePercent: job?.masterId === "100501" ? 100 : Math.floor(cappedDoubleAttackRatePercent),
    tripleAttackRatePercent: Math.floor(cappedTripleAttackRatePercent),
    guaranteedMinimumAttackCount: job?.masterId === "100501" ? 2 : 1,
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
