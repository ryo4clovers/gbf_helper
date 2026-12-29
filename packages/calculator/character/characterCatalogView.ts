import { lookupCharacterLbLayout, type CharacterLbCatalog } from "./characterLbSlots.js";
import { knowledgeFilesSync } from "../../shared/knowledgeFiles.mjs";
import { createMasterCache } from "../catalog/masterCache.js";
import { bonusCharacterId } from "../environment/characterBonuses.js";
import { catalogPath } from "@gbf/shared/paths.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { z } from "zod";
import { KNOWLEDGE_BASE_PATH } from "@gbf/knowledge/constants.js";

const characterFrontmatterSchema = z
  .object({
    id: z.string().min(1),
    name_jp: z.string().min(1),
    name_en: z.string().min(1),
    rarity: z.enum(["SSR", "SR", "R"]),
    element: z.enum(["火", "水", "土", "風", "光", "闇"]),
    status: z.enum(["検証済み", "下書き", "未着手"]),
  })
  .passthrough();

const elementCodes: Record<string, string> = {
  火: "1",
  水: "2",
  土: "3",
  風: "4",
  光: "5",
  闇: "6",
};

export interface SelectableCharacterCatalogEntry {
  characterId: string;
  masterId?: string;
  wikiPage?: string;
  styleId?: number;
  imageUrl?: string;
  name: string;
  nameEn: string;
  elementCode: string;
  rarity: "SSR" | "SR" | "R";
  verificationStatus: "検証済み" | "下書き" | "未着手";
}

export interface SelectableCharacterCatalog {
  schemaVersion: 1;
  characters: SelectableCharacterCatalogEntry[];
}

export interface CharacterCatalogRecord {
  data: z.infer<typeof characterFrontmatterSchema>;
  content: string;
}
const recordCache = createMasterCache<CharacterCatalogRecord[]>();
const imageSchema = z.object({ entries: z.record(z.object({
  masterId: z.string().regex(/^30[234]\d{7}$/), wikiPage: z.string(), styleId: z.literal(2).optional(),
})) });
const imageCache = createMasterCache<z.infer<typeof imageSchema>>();

function characterImageCatalog() {
  const file = catalogPath("character-images.v1.json");
  return imageCache([file], () => imageSchema.parse(JSON.parse(readFileSync(file, "utf8"))));
}

const lbCache = createMasterCache<CharacterLbCatalog>();
export function catalogCharacterLbLayout(id: string) {
  const file = catalogPath("character-lb-layouts.v1.json");
  const catalog = lbCache([file], () => JSON.parse(readFileSync(file, "utf8")));
  const entries = /^\d+$/.test(id) ? undefined : characterImageCatalog().entries;
  const masterId = entries && Object.hasOwn(entries, id) ? entries[id].masterId : id;
  return lookupCharacterLbLayout(catalog, masterId);
}

// Resolve account bonuses without enabling a combat model for an alternate style.
export function catalogBonusId(id: string) {
  if (/^\d+$/.test(id)) return id;
  const entries = characterImageCatalog().entries;
  return Object.hasOwn(entries, id) ? bonusCharacterId(entries[id]) : id;
}

/** Raw knowledge records stay server-side. */
export function readCharacterCatalogRecords(knowledgeBasePath = KNOWLEDGE_BASE_PATH): CharacterCatalogRecord[] {
  const charactersPath = path.join(knowledgeBasePath, "characters");
  const files = knowledgeFilesSync(charactersPath).map(name => path.join(charactersPath, name));
  return recordCache(files, () => files.map(file => {
    const parsed = matter(readFileSync(file, "utf8"));
    return { data: characterFrontmatterSchema.parse(parsed.data), content: parsed.content };
  }));
}

/** Browser-safe character metadata. Character instance and account data are never included. */
export function createSelectableCharacterCatalog(
  knowledgeBasePath = KNOWLEDGE_BASE_PATH,
  records = readCharacterCatalogRecords(knowledgeBasePath),
): SelectableCharacterCatalog {
  const imageCatalog = characterImageCatalog();
  const characters = records.map(({ data: frontmatter }): SelectableCharacterCatalogEntry => {
      const image = imageCatalog.entries[frontmatter.id];
      return {
        characterId: frontmatter.id,
        ...(image ? {
          masterId: image.masterId,
          wikiPage: image.wikiPage,
          ...(image.styleId ? { styleId: image.styleId } : {}),
          imageUrl: `/images/character/${image.masterId}_01${image.styleId ? `_st${image.styleId}` : ""}.jpg`,
        } : {}),
        name: frontmatter.name_jp,
        nameEn: frontmatter.name_en,
        elementCode: elementCodes[frontmatter.element],
        rarity: frontmatter.rarity,
        verificationStatus: frontmatter.status,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name, "ja"));
  return { schemaVersion: 1, characters };
}
