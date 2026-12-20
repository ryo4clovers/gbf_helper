import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { matchesFilters, searchDocs } from "@gbf/knowledge/search.js";
import { masterId, type MechanicsDoc, type NamedArticle } from "@gbf/knowledge/types.js";
import { READ_ONLY_ANNOTATIONS, textResult } from "./common.js";

export const refresh = z.boolean().optional().describe("更新直後にキャッシュを破棄して再読込");
export const status = z.enum(["検証済み", "下書き", "未着手"]).optional().describe("記事の検証状況で絞り込む");
export const query = z.string().trim().min(1).max(200).describe("空白区切りで全語に一致。英字の大小は不問");

const categories = {
  character: ["キャラクター", "characters", "火 SSR シオン"],
  summon: ["召喚石", "summons", "闇 加護 HP"],
  weapon: ["武器", "weapons", "闇 斧 エレシュキガル"],
  job: ["ジョブ", "jobs", "ベルセルク レイジ"],
  ability: ["アビリティ", "abilities", "レイジ 攻撃"],
} as const;

export function evidence(doc: NamedArticle | MechanicsDoc): string {
  const fm = doc.frontmatter;
  // gray-matter parses unquoted YAML dates as Date objects.
  const updated: unknown = fm.last_updated;
  const date = updated instanceof Date ? updated.toISOString().slice(0, 10) : updated;
  const note = fm.status === "検証済み" ? "" : "（未検証）";
  return `検証状況: ${fm.status || "不明"}${note} / 最終更新: ${date || "不明"}\n  出典: ${fm.source || "未記載"}`;
}

export function summary(doc: NamedArticle | MechanicsDoc): string {
  const fm = doc.frontmatter;
  if (!("name_jp" in fm)) return `- ${doc.title || doc.id} [id: ${doc.id}]\n  ${evidence(doc)}`;
  const name = fm.name_en ? `${fm.name_jp}(${fm.name_en})` : fm.name_jp;
  const tags: string[] = [];
  if ("rarity" in fm) tags.push(fm.rarity, fm.element);
  if ("weapon_id" in fm) tags.push(fm.weapon_type, fm.series);
  if ("job_id" in fm) tags.push(fm.class_tier, fm.weapon_type);
  if ("origin" in fm) tags.push(fm.origin === "free_slot" ? "自由枠" : fm.origin === "job" ? "ジョブ" : "キャラ",
    fm.category ?? "", fm.owner ?? "", fm.ownerId ?? "");
  const numeric = masterId(fm);
  if (numeric) tags.push(`マスターID: ${numeric}`);
  return `- ${name} [id: ${doc.id}] — ${tags.filter(Boolean).join(" / ")}\n  ${evidence(doc)}`;
}

function detail(doc: NamedArticle) {
  const fm = doc.frontmatter;
  const jobs = "candidateJobs" in fm && fm.candidateJobs?.length
    ? "\n\n自由枠で観測されたジョブ（習得状況に依存）\n" + fm.candidateJobs.join(", ")
    : "";
  return textResult(`${summary(doc)}\n\n${doc.body.trim()}${jobs}`);
}

export function registerNamedArticles(
  server: McpServer,
  kind: keyof typeof categories,
  read: (refresh?: boolean) => Promise<NamedArticle[]>,
): void {
  const [label, plural, example] = categories[kind];
  const field = z.string().trim().min(1).max(200).optional();
  const filters = {
    name: z.string().trim().min(1).max(200).optional().describe("日本語名または英語名に完全一致。本文だけの一致を除く"),
    ...(kind === "job" || kind === "ability" ? {} : {
      element: (kind === "character"
        ? z.enum(["火", "水", "土", "風", "光", "闇"])
        : z.enum(["火", "水", "土", "風", "光", "闇", "無属性"])).optional().describe("属性"),
      rarity: z.enum(["SSR", "SR", "R"]).optional().describe("レアリティ"),
    }),
    ...(kind === "job" || kind === "weapon" ? { weapon_type: field.describe("武器種またはジョブの得意武器。例 剣") } : {}),
    ...(kind === "job" ? { class_tier: field.describe("クラスの完全一致。例 ClassIV、オリジン") } : {}),
    ...(kind === "weapon" ? { series: field.describe("シリーズの完全一致。例 ルミナスシリーズ") } : {}),
    ...(kind === "ability" ? {
      origin: z.enum(["free_slot", "job", "character"]).optional().describe("自由枠候補・ジョブ記事・キャラ記事の区別"),
      owner: field.describe("記事由来の所有者名または記事ID。自由枠の装備可否は判定しない"),
      candidate_job: field.describe("自由枠の候補として観測されたジョブの記事ID。習得・装備可否は要確認"),
      category: z.enum(["ex-damage", "ex-buff", "ex-debuff", "ex-heal", "limit", "base"]).optional().describe("自由枠の種別"),
    } : {}),
    status, refresh,
    offset: z.number().int().min(0).default(0),
  };

  server.registerTool(`list_${plural}`, {
    title: `${label}一覧`,
    description: `${label}のナレッジ一覧を指定条件と検証状況で絞り込む。`,
    inputSchema: { ...filters, limit: z.number().int().min(1).max(100).default(20) },
    annotations: READ_ONLY_ANNOTATIONS,
  }, async ({ limit, offset, refresh, ...conditions }) => {
    const docs = (await read(refresh)).filter(doc => matchesFilters(doc, conditions));
    if (!docs.length) return textResult(`該当する${label}が見つかりませんでした。`);
    const page = docs.slice(offset, offset + limit);
    if (!page.length) return textResult(`全${docs.length}件。offset が範囲外です。`);
    return textResult(`${docs.length}件中 ${offset + 1}-${offset + page.length}件を表示:\n${page.map(summary).join("\n")}`);
  });

  server.registerTool(`search_${plural}`, {
    title: `${label}検索`,
    description: `${label}の名前・ID・効果・本文を部分一致でAND検索。例「${example}」。検証状況などを引数で指定可能。`,
    inputSchema: { ...filters, query, limit: z.number().int().min(1).max(50).default(10) },
    annotations: READ_ONLY_ANNOTATIONS,
  }, async ({ query, refresh, ...options }) => {
    const { results, total } = searchDocs(await read(refresh), query, options);
    if (!total) return textResult(`「${query}」に一致する${label}は見つかりませんでした。`);
    if (!results.length) return textResult(`全${total}件。offset が範囲外です。`);
    const lines = results.map(r => `${summary(r.doc)}\n  一致: ${r.matchedIn.join(", ")}\n  ${r.snippet}`);
    return textResult(`「${query}」の検索結果 ${total}件中 ${options.offset + 1}-${options.offset + results.length}件:\n${lines.join("\n")}`);
  });

  server.registerTool(`get_${kind}`, {
    title: `${label}詳細取得`,
    description: kind === "ability"
      ? "自由枠のaction_id、記事由来の検索結果ID、または名前でアビリティの効果と出典を取得する。"
      : `${label}の記事ID・名前（武器・ジョブ・召喚石はマスターIDも可）で検証状況・出典と全文を取得する。`,
    inputSchema: { id_or_name: z.string().trim().min(1).max(200), refresh },
    annotations: READ_ONLY_ANNOTATIONS,
  }, async ({ id_or_name, refresh }) => {
    const docs = await read(refresh);
    const byId = docs.find(doc => doc.id === id_or_name || masterId(doc.frontmatter) === id_or_name);
    if (byId) return detail(byId);
    const name = id_or_name.toLowerCase();
    const exact = docs.filter(doc => matchesFilters(doc, { name }));
    const matches = exact.length ? exact : docs.filter(doc =>
      [doc.id, doc.frontmatter.name_jp, doc.frontmatter.name_en].some(value => value.toLowerCase().includes(name)));
    if (!matches.length) return textResult(`「${id_or_name}」に一致する${label}が見つかりませんでした。`);
    if (matches.length === 1) return detail(matches[0]);
    const candidates = matches.slice(0, 10).map(summary).join("\n");
    return textResult(`複数の${label}が該当しました（全${matches.length}件、最大10件表示）。\n${candidates}\nsearch_${plural} で絞り込み、id_or_name に id を指定してください。`);
  });
}
