import type { SelectableJobCatalogEntry, JobGrowthBonus } from "../catalog/jobCatalogView.js";
type GrowthLevels = { jobLevel?: number; masterLevel?: number; perfectionProofLevel?: number };

function clampInteger(value: number | undefined, minimum: number, maximum: number, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) ? Math.min(maximum, Math.max(minimum, value)): fallback;
}

/** Normalizes the three job-growth controls and fills missing values with their maximums. */
export function normalizeJobGrowthLevels(protagonist: GrowthLevels, job: SelectableJobCatalogEntry | undefined) {
  if (!job) return protagonist;
  protagonist.jobLevel = clampInteger(
    protagonist.jobLevel,
    1,
    job.maximumJobLevel,
    job.maximumJobLevel,
  );

  if (job.maximumMasterLevel > 0) {
    protagonist.masterLevel = clampInteger(
      protagonist.masterLevel,
      1,
      job.maximumMasterLevel,
      job.maximumMasterLevel,
    );
    if (protagonist.jobLevel < 20) protagonist.masterLevel = 1;
  } else {
    protagonist.masterLevel = 0;
  }

  if (job.maximumPerfectionProofLevel > 0) {
    protagonist.perfectionProofLevel = clampInteger(
      protagonist.perfectionProofLevel,
      0,
      job.maximumPerfectionProofLevel,
      job.maximumPerfectionProofLevel,
    );
    if (protagonist.masterLevel < 30) protagonist.perfectionProofLevel = 0;
  } else {
    protagonist.perfectionProofLevel = 0;
  }
  return protagonist;
}

// Only flat percentage entries from level tables count. Exclude skill descriptions and completion bonuses.
const combatStats = {
  "アビリティダメージ": "ability", "アビリティダメージ上限": "abilityCap", "弱体成功率": "accuracy", "弱体耐性": "resistance",
  "奥義ゲージ上昇量": "gauge", "奥義ダメージ": "charge", "奥義ダメージ上限": "chargeCap", "チェインバーストダメージ": "chain",
  "トレジャーハント成功確率": "bounty", "チェインバーストダメージ上限": "chainCap", "ダメージ上限": "cap",
} as const;

export function combatGrowth(job: SelectableJobCatalogEntry | undefined, p: GrowthLevels) {
  const totals = { ability:0, abilityCap:0, bounty:0, accuracy:0, resistance:0, gauge:0, charge:0, chargeCap:0, chain:0, chainCap:0, cap:0 };
  if (!job) return totals;
  for (const [rows,level] of [[job.jobLevelBonuses,p.jobLevel ?? 1],[job.masterLevelBonuses,p.masterLevel ?? 0],
    [job.perfectionProofBonuses,p.perfectionProofLevel ?? 0]] as const) {
    for (const row of rows) {
      if (row.level > level) continue;
      for (const part of row.description.split("、")) {
        const match = part.trim().match(/^(.+?)\s*\+\s*(\d+(?:\.\d+)?)\s*[%％]$/);
        if (match && Object.hasOwn(combatStats,match[1])) totals[combatStats[match[1] as keyof typeof combatStats]] += Number(match[2]);
      }
    }
  }
  return totals;
}

function stageTotals(rows: JobGrowthBonus[], currentLevel: number) {
  return rows
    .filter((row) => row.level <= currentLevel)
    .reduce((totals, row) => ({
      attack: totals.attack + row.attack,
      hp: totals.hp + row.hp,
      doubleAttackRatePercent: totals.doubleAttackRatePercent + row.doubleAttackRatePercent,
      tripleAttackRatePercent: totals.tripleAttackRatePercent + row.tripleAttackRatePercent,
      defensePercent: totals.defensePercent + (row.defensePercent ?? 0),
    }), { attack: 0, hp: 0, doubleAttackRatePercent: 0, tripleAttackRatePercent: 0, defensePercent: 0 });
}

/** Returns current flat ATK/HP and multiattack totals for each growth system. */
export function calculateJobGrowthBonuses(job: SelectableJobCatalogEntry | undefined, protagonist: GrowthLevels) {
  const jobLevel = stageTotals(job?.jobLevelBonuses ?? [], protagonist.jobLevel ?? 0);
  const masterLevel = stageTotals(job?.masterLevelBonuses ?? [], protagonist.masterLevel ?? 0);
  const perfectionProof = stageTotals(
    job?.perfectionProofBonuses ?? [],
    protagonist.perfectionProofLevel ?? 0,
  );
  return {
    jobLevel,
    masterLevel,
    perfectionProof,
    totals: {
      attack: jobLevel.attack + masterLevel.attack + perfectionProof.attack,
      hp: jobLevel.hp + masterLevel.hp + perfectionProof.hp,
      doubleAttackRatePercent:
        jobLevel.doubleAttackRatePercent
        + masterLevel.doubleAttackRatePercent
        + perfectionProof.doubleAttackRatePercent,
      tripleAttackRatePercent:
        jobLevel.tripleAttackRatePercent
        + masterLevel.tripleAttackRatePercent
        + perfectionProof.tripleAttackRatePercent,
      defensePercent: jobLevel.defensePercent + masterLevel.defensePercent + perfectionProof.defensePercent,
    },
  };
}
