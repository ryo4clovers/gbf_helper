export interface CharacterFrontmatter {
  id: string;
  name_jp: string;
  name_en: string;
  rarity: "SSR" | "SR" | "R";
  element: "火" | "水" | "土" | "風" | "光" | "闇";
  race?: string;
  gender?: string;
  job_type?: string;
  obtain?: string;
  has_ex_ability: boolean;
  release_date?: string;
  status: "未着手" | "下書き" | "検証済み";
  last_updated: string;
  source: string;
}

export interface MechanicsFrontmatter {
  status: "未着手" | "下書き" | "検証済み";
  last_updated: string;
  source: string;
}

export interface SummonFrontmatter {
  summon_id?: string;
  id: string;
  name_jp: string;
  name_en: string;
  rarity: "SSR" | "SR" | "R";
  element: "火" | "水" | "土" | "風" | "光" | "闇" | "無属性";
  obtain?: string;
  status: "未着手" | "下書き" | "検証済み";
  last_updated: string;
  source: string;
}

export interface KnowledgeDoc<TFrontmatter> {
  id: string;
  filePath: string;
  frontmatter: TFrontmatter;
  title: string;
  body: string;
  sections: Record<string, string>;
}

export type CharacterDoc = KnowledgeDoc<CharacterFrontmatter>;
export type MechanicsDoc = KnowledgeDoc<MechanicsFrontmatter>;
export type SummonDoc = KnowledgeDoc<SummonFrontmatter>;

export interface WeaponFrontmatter extends MechanicsFrontmatter {
  id: string;
  name_jp: string;
  name_en: string;
  weapon_id: string;
  weapon_type: string;
  series: string;
  element: SummonFrontmatter["element"];
  rarity: SummonFrontmatter["rarity"];
}

export interface JobFrontmatter extends MechanicsFrontmatter {
  id: string;
  name_jp: string;
  name_en: string;
  job_id: string;
  class_tier: string;
  weapon_type: string;
}

export interface AbilityFrontmatter extends MechanicsFrontmatter {
  name_jp: string;
  name_en: string;
  origin: "free_slot" | "character" | "job";
  owner?: string;
  ownerId?: string;
  category?: string;
  candidateJobs?: string[];
}

export type WeaponDoc = KnowledgeDoc<WeaponFrontmatter>;
export type JobDoc = KnowledgeDoc<JobFrontmatter>;
export type AbilityDoc = KnowledgeDoc<AbilityFrontmatter>;
export type NamedArticle = CharacterDoc | SummonDoc | WeaponDoc | JobDoc | AbilityDoc;

export function masterId(fm: NamedArticle["frontmatter"]): string | undefined {
  if ("weapon_id" in fm) return fm.weapon_id;
  if ("job_id" in fm) return fm.job_id;
  if ("summon_id" in fm) return fm.summon_id;
}
