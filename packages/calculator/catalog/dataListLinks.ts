import { readFileSync } from "node:fs";
import path from "node:path";
import { catalogPath, projectRoot } from "@gbf/shared/paths.mjs";
import { z } from "zod";
import { createMasterCache } from "./masterCache.js";

const articleId = z.string().regex(/^\d+$/);
const page = z.string().min(1);
const reference = z.object({ group: z.boolean().optional(), wikiPage: page.optional(), articleId: articleId.optional() });
export type PageReference = z.infer<typeof reference>;
const linksSchema = z.object({
  schemaVersion: z.literal(1),
  weapons: z.record(reference), jobs: z.record(reference), summons: z.record(reference), characters: z.record(reference), skills: reference,
});
const wiki = z.object({ weapons: z.array(z.object({ weaponId: z.string().nullable(), nameEn: page, anyWeapon: z.string().nullish() })) });
const gameWith = z.object({ weapons: z.array(z.object({
  articleId, wikiMatch: z.object({ status: z.string(), weaponId: z.string().nullish() }),
})) });
const sources = path.join(projectRoot, "data", "sources", "weapons");
const files = [catalogPath("data-list-links.v1.json"), path.join(sources, "wiki-catalog.v1.json"),
  path.join(sources, "gamewith-catalog.v1.json")];

function build() {
  const [links, wikiData, gameWithData] = files.map(file => JSON.parse(readFileSync(file, "utf8")));
  const weapons = new Map<string, PageReference>();
  const rows = wiki.parse(wikiData).weapons;
  for (const row of rows) {
    if (row.weaponId) weapons.set(row.weaponId, { wikiPage: row.nameEn });
  }
  for (const { articleId, wikiMatch } of gameWith.parse(gameWithData).weapons) {
    if (wikiMatch.status !== "matched" || !wikiMatch.weaponId) continue;
    const entry = weapons.get(wikiMatch.weaponId);
    if (entry) entry.articleId = articleId;
  }
  const catalogLinks = linksSchema.parse(links);
  for (const [id, link] of Object.entries(catalogLinks.weapons)) {
    const entry = weapons.get(id);
    if (entry) Object.assign(entry, link);
  }
  // A single article may cover a weapon with multiple selectable elements.
  // Only propagate within an explicit Wiki group with one unambiguous article.
  const groups = new Map<string, Set<string>>();
  for (const { weaponId, anyWeapon } of rows) {
    if (!weaponId || !anyWeapon) continue;
    const article = weapons.get(weaponId)?.articleId;
    if (!article) continue;
    const group = groups.get(anyWeapon) ?? new Set<string>();
    group.add(article);
    groups.set(anyWeapon, group);
  }
  for (const { weaponId, anyWeapon } of rows) {
    if (!weaponId || !anyWeapon) continue;
    const group = groups.get(anyWeapon);
    const entry = weapons.get(weaponId);
    if (entry && !entry.articleId && group?.size === 1) {
      entry.articleId = [...group][0];
      entry.group = true;
    }
  }
  return { ...catalogLinks, weapons };
}

const cached = createMasterCache<ReturnType<typeof build>>();
export function dataListLinks() {
  return cached(files, build);
}
