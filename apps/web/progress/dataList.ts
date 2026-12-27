import type { Payload } from "@gbf/ui/payload";
import type { SelectableJobCatalogEntry } from "@gbf/calculator/catalog/jobCatalogView.js";
import { connectionLabels, filterCatalogItems, normalize } from "./catalogProgressFilter";
import { loadSkillDirectory, matchesSkill, type Skill } from "./SkillDirectory";

export type Criteria = Record<string, string | boolean>;

async function readCatalog(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error("データリストを読み込めませんでした");
  return response.json();
}

function jobDirectory(jobs: SelectableJobCatalogEntry[]) {
  const items = jobs.map(job => ({
    ...job, id: job.jobId, detail: job.classTier,
    facets: { classTier: [job.classTier], proficiency: job.weaponKinds.map(w => w.name) },
  }));
  return { items, registeredCount: items.length, stateCounts: {
    unverified: items.filter(item => item.verificationStatus !== "検証済み").length,
  } };
}

function skillDirectory(items: Skill[]) {
  const counts = Object.fromEntries(Object.keys(connectionLabels).map(key =>
    [key, items.filter(skill => skill.connection === key).length]));
  return { items, registeredCount: items.length, stateCounts: {
    ...counts, unverified: items.filter(item => item.status !== "検証済み").length,
  } };
}

export async function loadDataList() {
  // Keep the other categories available if one of the additional directories fails.
  const [progress, skills, jobs] = await Promise.all([
    readCatalog("/api/catalog-progress"),
    loadSkillDirectory().then(skillDirectory).catch(() => null),
    readCatalog("/api/catalog/jobs").then(result => jobDirectory(result.jobs)).catch(() => null),
  ]);
  const categories: Payload[] = [...progress.categories];
  categories.splice(1, 0, { id: "weapon-skills", label: "武器スキル", reference: progress.skillReference, ...skills });
  categories.push({ id: "jobs", label: "主人公ジョブ", references: progress.jobReferences, ...jobs });
  return { ...progress, categories };
}

export function searchDirectory(category: Payload, filters: Criteria) {
  if (!category.items) throw Error(category.label + "を読み込めませんでした");
  if (category.id !== "weapon-skills") return filterCatalogItems(category.items, filters);
  const query = String(filters.query ?? "");
  const rows = (category.items as Skill[]).filter(s =>
    (!filters.element || s.weapons.some(w => w.element === filters.element)) &&
    (!filters.connection || s.connection === filters.connection) &&
    (!filters.verification || s.status === filters.verification) && matchesSkill(s, query));
  const exact = normalize(query).trim();
  return exact ? rows.sort((a, b) => Number(b.id === exact) - Number(a.id === exact)) : rows;
}
