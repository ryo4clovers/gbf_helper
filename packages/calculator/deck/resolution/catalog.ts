import { parseCalculatorDeckConfig } from "../calculatorDeckConfig.js";
import { applyCalculatorDeckEquipmentRules } from "../calculatorDeckEquipmentRules.js";
import { createSelectableJobCatalog } from "../../catalog/jobCatalogView.js";
import { calculateJobCompletionBonuses } from "../../protagonist/job-completion-bonus-config.js";
import { loadJobFallbackWeaponCatalog } from "../../catalog/jobFallbackWeaponCatalog.js";
import { loadIncrementalSummonCatalog } from "../../summon/summonCatalog.js";
import { loadIncrementalWeaponCatalog } from "../../weapon/weaponCatalog.js";
import type { CalculatorDeckConfig } from "../../types/index.js";

export function loadDeckContext(input: unknown) {
  const catalog = loadIncrementalWeaponCatalog();
  const fallbackWeaponCatalog = loadJobFallbackWeaponCatalog();
  const jobCatalog = createSelectableJobCatalog();
  const config: CalculatorDeckConfig = applyCalculatorDeckEquipmentRules(parseCalculatorDeckConfig(input), {
    jobs: jobCatalog,
    fallbackWeapons: fallbackWeaponCatalog,
    weapons: catalog,
  });
  const summonCatalog = loadIncrementalSummonCatalog();
  const selectedJob = jobCatalog.jobs.find((job) => job.jobId === config.protagonist.jobId);
  // Missing completion data is unknown, never the UI's default of all jobs.
  const completion = calculateJobCompletionBonuses(
    config.protagonist.completedJobIds ?? [],
    jobCatalog.jobs,
    selectedJob,
  );
  return { config, catalog, fallbackWeaponCatalog, jobCatalog, summonCatalog, selectedJob, completion };
}

export type DeckContext = ReturnType<typeof loadDeckContext>;
