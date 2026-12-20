import type { CharacterFrontmatter, KnowledgeDoc, MechanicsFrontmatter, SummonFrontmatter } from "./types.js";

export interface ScoredMatch<T> {
  doc: T;
  score: number;
  matchedIn: string[];
  snippet: string;
}

type Article = KnowledgeDoc<CharacterFrontmatter | SummonFrontmatter | MechanicsFrontmatter>;
interface SearchOptions {
  limit: number;
  offset: number;
  name?: string;
  element?: SummonFrontmatter["element"];
  rarity?: SummonFrontmatter["rarity"];
  status?: MechanicsFrontmatter["status"];
}

const SNIPPET_RADIUS = 60;

// Parsed articles belong to one immutable snapshot. Replacing it releases these fields too.
const fields = new WeakMap<Article, ReturnType<typeof prepare>>();

function prepare(doc: Article) {
  const fm = doc.frontmatter;
  const names = [["id", doc.id], ["title", doc.title]];
  if ("name_jp" in fm) names.push(["name_jp", fm.name_jp], ["name_en", fm.name_en]);
  const sections = Object.entries(doc.sections).map(([heading, text]) => ({
    heading, text, key: heading.toLowerCase(), lower: text.toLowerCase(),
  }));
  return {
    names: names.map(([key, value]) => ({ key, lower: value.toLowerCase() })),
    body: doc.body.toLowerCase(),
    sections,
  };
}

function buildSnippet(text: string, term: string): string {
  const idx = Math.max(0, text.toLowerCase().indexOf(term));
  const start = Math.max(0, idx - SNIPPET_RADIUS);
  const end = Math.min(text.length, idx + term.length + SNIPPET_RADIUS);
  return (start ? "…" : "") + text.slice(start, end).trim() + (end < text.length ? "…" : "");
}

export function matchesFilters(doc: Article, filters: Omit<SearchOptions, "limit" | "offset">): boolean {
  const fm = doc.frontmatter;
  if (filters.status && fm.status !== filters.status) return false;
  if (!("element" in fm)) return !filters.element && !filters.rarity && !filters.name;
  if (filters.element && fm.element !== filters.element) return false;
  if (filters.rarity && fm.rarity !== filters.rarity) return false;
  const name = filters.name?.toLowerCase();
  return !name || fm.name_jp.toLowerCase() === name || fm.name_en.toLowerCase() === name;
}

export function searchDocs<T extends Article>(
  docs: T[], query: string, opts: SearchOptions,
): { results: ScoredMatch<T>[]; total: number } {
  const terms = [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
  const scored: { doc: T; score: number; matchedIn: string[]; text: string; term: string }[] = [];
  if (!terms.length) return { results: [], total: 0 };

  // A standalone attribute in a compound query is a filter, not a hit in a skill description.
  const named = docs.length > 0 && "element" in docs[0].frontmatter;
  const keywords: string[] = [];
  const filters: SearchOptions = { ...opts };
  for (const term of terms) {
    if (term === "下書き" || term === "検証済み" || term === "未着手") {
      if (filters.status && filters.status !== term) return { results: [], total: 0 };
      filters.status = term;
    } else if (named && /^(火|水|土|風|光|闇)(属性)?$|^無属性$/.test(term)) {
      const element = (term === "無属性" ? term : term[0]) as SearchOptions["element"];
      if (filters.element && filters.element !== element) return { results: [], total: 0 };
      filters.element = element;
    } else if (named && /^(ssr|sr|r)$/.test(term)) {
      const rarity = term.toUpperCase() as SearchOptions["rarity"];
      if (filters.rarity && filters.rarity !== rarity) return { results: [], total: 0 };
      filters.rarity = rarity;
    } else {
      keywords.push(term);
    }
  }

  articles: for (const doc of docs) {
    if (!matchesFilters(doc, filters)) continue;
    let score = 0;
    const matchedIn = new Set<string>();
    let text = "";
    let snippetTerm = keywords[0] ?? "";
    let index = fields.get(doc);
    if (!index) {
      index = prepare(doc);
      fields.set(doc, index);
    }

    for (const term of keywords) {
      let points = 0;
      for (const field of index.names) {
        if (!field.lower.includes(term)) continue;
        points += field.lower === term ? 100 : 50;
        matchedIn.add(field.key);
      }
      if (!points && !index.body.includes(term)) continue articles;
      for (const section of index.sections) {
        const headingHit = section.key.includes(term);
        if (!headingHit && !section.lower.includes(term)) continue;
        points += headingHit ? 20 : 5;
        matchedIn.add(`セクション: ${section.heading}`);
        if (!text && section.lower.includes(term)) {
          text = section.text;
          snippetTerm = term;
        }
      }
      if (!points) matchedIn.add("本文");
      score += points || 2;
    }
    if (!keywords.length) matchedIn.add("条件");
    scored.push({
      doc, score, matchedIn: [...matchedIn],
      text: text || doc.body || doc.title, term: snippetTerm,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const results = scored.slice(opts.offset, opts.offset + opts.limit)
    .map(({ text, term, ...match }) => ({ ...match, snippet: buildSnippet(text, term) }));
  return { results, total: scored.length };
}
