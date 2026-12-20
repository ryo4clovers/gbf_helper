import { cachedLoader } from "./cache.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadCharacters, loadJobs } from "./knowledgeStore.js";
import type { AbilityDoc, CharacterDoc, JobDoc } from "./types.js";

interface Candidate {
  name: string;
  kind: string;
  category: string;
  comment: string;
  recast: number;
  unlock_job_level?: number;
  status_effects?: { status: string; detail: string; effect: string }[];
}

interface Effect {
  name_en: string;
  unlock?: string;
  effect: string;
  duration?: string;
  cooldown?: string;
  match_confidence?: string;
  notes?: string;
  damage_profile?: unknown;
}

async function readCatalog<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function freeSlotAbilities(root: string): Promise<AbilityDoc[]> {
  const directory = path.join(root, "abilities");
  const filePath = path.join(directory, "free-slot-candidates.json");
  const candidates = await readCatalog<{
    _meta: { description: string; kind_map: Record<string, string> };
    abilities: Record<string, Candidate>;
    jobs: Record<string, { ex_ability_ids: string[]; limit_ability_ids: string[]; base_ability_ids: string[] }>;
  }>(filePath);
  if (!candidates) return [];
  const [effects, statuses] = await Promise.all([
    readCatalog<{ _meta: { primary_source: string }; abilities: Record<string, Effect> }>(
      path.join(directory, "ability-effects.json")),
    readCatalog<{ status_effects: Record<string, { name: string }> }>(
      path.join(directory, "status-effects.json")),
  ]);
  const jobsByAction = new Map<string, string[]>();
  for (const [job, slots] of Object.entries(candidates.jobs)) {
    for (const id of [...slots.ex_ability_ids, ...slots.limit_ability_ids, ...slots.base_ability_ids]) {
      const observed = jobsByAction.get(id) ?? [];
      observed.push(job);
      jobsByAction.set(id, observed);
    }
  }
  return Object.entries(candidates.abilities).map(([id, skill]) => {
    const effect = effects?.abilities[id];
    const kind = candidates._meta.kind_map[skill.kind] ?? skill.category;
    const observed = [
      `種別: ${kind}（${skill.category}）`,
      skill.comment,
      `使用間隔: ${skill.recast}ターン`,
      skill.unlock_job_level && `習得ジョブLv: ${skill.unlock_job_level}`,
      ...(skill.status_effects ?? []).map(s =>
        [statuses?.status_effects[s.status]?.name, s.status, s.detail, s.effect].filter(Boolean).join(" / ")),
    ].filter(Boolean).join("\n");
    const reference = effect ? [
      effect.unlock, effect.effect, effect.duration && `効果時間: ${effect.duration}`,
      effect.cooldown && `使用間隔: ${effect.cooldown}`, effect.notes,
      effect.match_confidence && `資料との対応確度: ${effect.match_confidence}`,
    ].filter(Boolean).join("\n") : "外部資料との対応は未収録";
    const sections: Record<string, string> = { "自由枠候補の観測": observed, "外部資料（未検証）": reference };
    if (effect?.damage_profile) sections["ダメージ検証記録"] = JSON.stringify(effect.damage_profile, null, 2);
    const title = skill.name;
    const body = [`# ${title}`, ...Object.entries(sections).map(([h, text]) => `## ${h}\n${text}`)].join("\n\n");
    const source = [
      `free-slot-candidates.json（action_id=${id}）${candidates._meta.description}`,
      skill.status_effects?.length && statuses && "状態名（暫定名を含む）: status-effects.json",
      effect && `効果量: ability-effects.json（${effects?._meta.primary_source}）`,
    ].filter(Boolean).join(" / ");
    return {
      id, title, body, sections, filePath,
      frontmatter: {
        name_jp: title, name_en: effect?.name_en ?? "", origin: "free_slot",
        category: skill.category, candidateJobs: jobsByAction.get(id), status: "下書き", last_updated: "", source,
      },
    };
  });
}

// Preserve each owner and variant separately. A matching display name is not an action ID.
function fromArticle(doc: CharacterDoc | JobDoc): AbilityDoc[] {
  const fm = doc.frontmatter;
  const origin = "job_id" in fm ? "job" : "character";
  const abilities: AbilityDoc[] = [];
  const counts = new Map<string, number>();
  const headings = [...doc.body.matchAll(/^#{1,3} +(.+)$/gm)];
  for (const [i, heading] of headings.entries()) {
    const match = /^アビリティ(\d+)[^:：]*[:：]\s*(.+)$/.exec(heading[1]);
    if (!match) continue;
    const [, slot, label] = match;
    const variant = (counts.get(slot) ?? 0) + 1;
    counts.set(slot, variant);
    const id = `${origin}:${doc.id}:${slot}${variant > 1 ? ":" + variant : ""}`;
    const title = label.replace(/\(.*$/, "").trim() || label;
    const section = doc.body.slice(heading.index, headings[i + 1]?.index).trim();
    const body = `# ${fm.name_jp}（${doc.id}）\n\n${section}`;
    abilities.push({
      id, title, body, filePath: doc.filePath, sections: { [heading[1]]: section },
      frontmatter: {
        name_jp: title, name_en: "", origin, owner: fm.name_jp, ownerId: doc.id,
        status: fm.status, last_updated: fm.last_updated, source: fm.source,
      },
    });
  }
  return abilities;
}

// Reuse the parsed owner articles. A refresh from either tool invalidates derived entries.
export function createAbilityReader(
  root: string,
  readJobs: (refresh?: boolean) => Promise<JobDoc[]>,
  readCharacters: (refresh?: boolean) => Promise<CharacterDoc[]>,
) {
  const readFree = cachedLoader(() => freeSlotAbilities(root));
  let previous: { free: AbilityDoc[]; jobs: JobDoc[]; characters: CharacterDoc[]; entries: AbilityDoc[] } | undefined;
  return async (refresh = false) => {
    const [free, jobs, characters] = await Promise.all([
      readFree(refresh), readJobs(refresh), readCharacters(refresh),
    ]);
    if (previous?.free === free && previous.jobs === jobs && previous.characters === characters) {
      return previous.entries;
    }
    const entries = [...free, ...jobs.flatMap(fromArticle), ...characters.flatMap(fromArticle)];
    previous = { free, jobs, characters, entries };
    return entries;
  };
}

export function loadAbilities(root: string): Promise<AbilityDoc[]> {
  return createAbilityReader(root, () => loadJobs(root), () => loadCharacters(root))();
}
