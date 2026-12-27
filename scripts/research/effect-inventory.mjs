// Run from the repository root with node --import tsx scripts/research/effect-inventory.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import matter from "gray-matter";
import { loadIncrementalWeaponCatalog } from "../../packages/calculator/weapon/weaponCatalog.ts";
import { loadIncrementalSummonCatalog } from "../../packages/calculator/summon/summonCatalog.ts";
import {
  aggregateConnection,
  summonCoverage,
  weaponCoverage,
} from "../../packages/calculator/catalog/catalogCoverage.ts";

const dir = "docs/research/effect-inventory";
mkdirSync(dir, { recursive: true });
const read = (path) => readFileSync(path, "utf8");
const catalog = (name) => JSON.parse(read("knowledge/abilities/" + name + ".json"));
const join = (values) => [...new Set(values)].join(" / ");
const label = { connected: "登録分接続", partial: "一部接続", unconnected: "未接続", unknown: "要調査" };
function csv(name, header, rows) {
  function escape(value) {
    const text = String(value ?? "")
      .replace(/[\r\n]+/g, " ")
      .trim()
      .replace(/^[=+@-]/, "'$&");
    return '"' + text.replaceAll('"', '""') + '"';
  }
  const lines = [header, ...rows].map((row) => {
    assert.equal(row.length, header.length);
    return row.map(escape).join(",");
  });
  writeFileSync(dir + "/" + name + ".csv", "\uFEFF" + lines.join("\n") + "\n");
  console.log(
    name,
    rows.length,
    Object.fromEntries(Object.entries(Object.groupBy(rows, (row) => row[2])).map(([k, v]) => [k, v.length])),
  );
}

const { weapons, skills } = loadIncrementalWeaponCatalog();
const { summons } = loadIncrementalSummonCatalog();
const refs = new Map();
const gaps = [];
const coverage = new Map();
for (const w of weapons.values()) {
  // The existing coverage cache separates skill effects from weapon charge attacks.
  weaponCoverage(w, skills, coverage);
  for (const slot of w.skillSlots) {
    for (const id of slot.upgrade ? [slot.skillId, slot.upgrade.skillId] : [slot.skillId]) {
      if (!refs.has(id)) refs.set(id, new Set());
      refs.get(id).add(w.weaponId);
    }
  }
  for (const listed of w.listedSkills ?? []) {
    if (!w.skillSlots.some((slot) => slot.sourceKey === listed.sourceKey)) {
      gaps.push([w.weaponId, w.name, "枠ID未照合", listed.sourceKey, listed.name]);
    }
  }
  if (!w.skillSlots.length && !w.listedSkills?.length) gaps.push([w.weaponId, w.name, "枠情報なし", "", ""]);
}
csv("weapon-gaps", ["weapon_id", "武器", "区分", "枠", "記載名"], gaps);
const rawSkills = new Map(
  JSON.parse(read("data/catalog/weapon-skills.v1.json")).skills.map((s) => [s.skillId, s]),
);
assert.equal(rawSkills.size, skills.size);
const skillRows = [];
for (const [id, skill] of skills) {
  assert.match(id, /^\d+$/);
  if (!coverage.has(id)) {
    // Evaluate the definition in isolation. Do not count this as an equipment reference.
    weaponCoverage({ skillSlots: [{ skillId: id }] }, skills, coverage);
  }
  const effects = coverage.get(id);
  const ids = [...(refs.get(id) ?? [])];
  const levels = [
    ...new Set(skill.effects.flatMap((e) => (e.skillLevel === undefined ? [] : [e.skillLevel]))),
  ].sort((a, b) => a - b);
  if (skill.effects.some((e) => e.skillLevel === undefined)) levels.push("指定なし");
  skillRows.push([
    id,
    skill.name,
    label[aggregateConnection(effects)],
    ids.length,
    skill.verificationStatus,
    skill.description,
    join(skill.effects.map((e) => e.kind)),
    levels.join(" "),
    join(skill.unsupportedEffects ?? []),
    join(effects.filter((e) => e.evidence.length).map((e) => e.evidence.at(-1))),
    join(effects.filter((e) => e.structured).map((e) => e.verificationStatus)),
    skill.confirmedAt,
    skill.source,
    ids.join(" "),
    join(
      Object.entries(rawSkills.get(id))
        .filter(([key]) => key.endsWith("AmountTable"))
        .map(([key, value]) => key + "=" + value.tableId),
    ),
  ]);
}
csv(
  "skills",
  [
    "skill_id",
    "スキル",
    "計算経路",
    "参照武器数",
    "登録状態",
    "説明",
    "効果種別",
    "登録SLvの和集合",
    "明記された未対応分",
    "計算先",
    "効果状態",
    "確認日",
    "登録出典",
    "weapon_id一覧",
    "共有表",
  ],
  skillRows,
);

const stones = [],
  auras = [];
for (const [id, stone] of summons) {
  assert.match(id, /^\d+$/);
  const report = summonCoverage(stone);
  const definitions = [stone, ...(stone.auraOverrides ?? [])].flatMap((stage) => stage.auraEffects);
  assert.equal(report.effects.length, definitions.length);
  stones.push([
    id,
    stone.name,
    label[report.connection],
    stone.verificationStatus,
    stone.auraName,
    stone.auraDescription,
    definitions.length,
    report.effects.filter((e) => e.connection === "connected").length,
    stone.confirmedAt,
    stone.source,
  ]);
  report.effects.forEach((e, i) => {
    const d = definitions[i];
    auras.push([
      id,
      stone.name,
      label[e.connection],
      e.name,
      d.kind,
      e.scope,
      e.verificationStatus,
      e.confirmedAt,
      e.source,
      e.evidence.at(-1),
      JSON.stringify(d),
    ]);
  });
}
csv(
  "summons",
  [
    "summon_id",
    "召喚石",
    "登録加護の経路",
    "登録状態",
    "加護名",
    "基本加護説明",
    "段階別効果行数",
    "接続行数",
    "確認日",
    "登録出典",
  ],
  stones,
);
csv(
  "auras",
  [
    "summon_id",
    "召喚石",
    "計算経路",
    "段階・効果",
    "種別",
    "配置・範囲",
    "状態",
    "確認日",
    "出典",
    "計算先",
    "効果定義",
  ],
  auras,
);
const articles = [];
for (const file of readdirSync("knowledge/summons", { recursive: true }).sort()) {
  if (!file.endsWith(".md") || /(?:^|[\\/])(README|_template)\.md$/.test(file)) continue;
  const path = "knowledge/summons/" + file.replaceAll("\\", "/");
  const { data } = matter(read(path));
  if (!data.id || summons.has(String(data.summon_id))) continue;
  articles.push([data.summon_id, data.name_jp, data.summon_id ? "石未登録" : "ID未照合", data.status, path]);
}
csv("summon-gaps", ["summon_id", "召喚石", "区分", "記事状態", "参照記事"], articles);

// Full status strings remain distinct. Base matching is limited to explicit reader branches.
const statuses = catalog("status-effects").status_effects;
const names = new Map();
function record(id, name, source) {
  assert.match(id, /^\d+(?:_\d+)*$/);
  if (!names.has(id)) names.set(id, { names: [], sources: [] });
  names.get(id).names.push(name);
  names.get(id).sources.push(source);
}
for (const [id, status] of Object.entries(statuses)) {
  assert.equal(id, status.status_id);
  record(id, status.name, "knowledge/abilities/status-effects.json");
}
const actions = new Map();
for (const action of Object.values(catalog("free-slot-candidates").abilities)) {
  for (const effect of action.status_effects ?? []) {
    if (!actions.has(effect.status)) actions.set(effect.status, new Set());
    actions.get(effect.status).add(action.action_id);
    if (!statuses[effect.status])
      record(effect.status, effect.detail, "knowledge/abilities/free-slot-candidates.json");
  }
}
const event = "knowledge/events/2026-09-light-guild-war-poppet-hareloom.md";
const table = read(event).split("## 観測したステータスID")[1].split("## 解析カバレッジ")[0];
for (const line of table.split(/\r?\n/).filter((line) => line.startsWith("| `"))) {
  const [, codes, name] = line.split("|");
  const ids = codes.includes("〜")
    ? ["6579_19_1", "6579_19_2", "6579_19_3", "6579_19_4", "6579_19_5"]
    : codes.match(/\d+(?:_\d+)*/g);
  if (codes.includes("〜")) assert.equal(codes.trim(), "`6579_19_1`〜`6579_19_5`");
  for (const id of ids) record(id, name.trim(), event);
}
const profile = "knowledge/abilities/damage-profiles.md";
record("1609", "木人の既存状態（効果未特定）", profile);
record("1020", "防御DOWN", profile);
for (let level = 1; level <= 10; level++)
  record("7392_" + level, "火傷Lv" + level, "docs/history/data-collection-notes.md#L786");
for (const [, count, flower, down] of read(profile).matchAll(/^\| (\d)個 \| (7555\d) .*?\| (1020_\d+)／/gm)) {
  record(flower, "浴衣イルザ 不散花" + count + "個", profile);
  record(down, "浴衣イルザ 防御DOWN", profile);
}
const dark = "knowledge/characters/dark/dark-ssr-";
record("3267", "双子緒虎", dark + "cidala-valentine.md");
record("7839", "被ダメージ上昇（累積）", dark + "cidala-valentine.md");
for (const suffix of [21, 22, 23, 24]) record("6058_" + suffix, "刑死", dark + "sariel-limited.md");
const reader = "packages/battle/recordings/recordedNormalAttackState.ts";
const test = "tests/unit/battle/recordedNormalAttackState.test.ts";
for (const [, id] of read(test).matchAll(/status: "(6523_[0-5])"/g)) record(id, "神伝の槍手Lv（テスト例）", test);
const exact = {
  1001: "初ターンのアーティファクト攻撃UP判定",
  1469: "初ターンのアーティファクト上限UP判定",
  3267: "闇シンダラの分割・与ダメージ条件",
};
const base = {
  1427: "闇シンダラの累積防御DOWN",
  7839: "闇シンダラの累積被ダメージ上昇",
  6058: "刑死の期限・防御下限超過・闇の与ダメージ条件",
  7368: "他化自在の演出・発動元と同ターンの付与を照合",
};
const code = read(reader);
// A new literal or a switch between exact and family matching needs a manual review.
const idsFor = (pattern) => [...new Set([...code.matchAll(pattern)].map((match) => match[1]))].sort();
assert.deepEqual(idsFor(/(?:hasBuff\("|statusId === ")(\d+)"/g), Object.keys(exact).sort());
assert.deepEqual(idsFor(/(?:has\("|statusId\.split\("_"\)\[0\] === ")(\d+)"/g), Object.keys(base).sort());
assert.ok(code.includes("/^6523_[0-5]$/"));
const statusRows = [...names]
  .sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
  .map(([id, info]) => {
    const family = id.split("_")[0];
    const job = statuses[id];
    const route = exact[id] ?? base[family] ?? (/^6523_[0-5]$/.test(id) ? "神伝の槍手Lv" : "");
    return [
      id,
      join(info.names),
      route ? "条件付き判定" : "個別判定なし",
      family,
      job?.type,
      job ? "あり" : "なし",
      exact[id] ? "完全一致" : base[family] ? "先頭ID" : route ? "6523_0〜5" : "",
      route,
      [...(actions.get(id) ?? [])].join(" "),
      job?.game_description,
      join(info.sources),
      route ? reader : "",
      "下書き",
    ];
  });
csv(
  "statuses",
  [
    "status",
    "名称・用途",
    "記録照合",
    "先頭ID",
    "ジョブ分類",
    "ジョブ辞書",
    "照合方式",
    "限定用途",
    "自由枠action_id",
    "辞書説明",
    "資料",
    "判定先",
    "状態",
  ],
  statusRows,
);
console.log("判定対象の先頭ID", join(statusRows.filter((r) => r[7]).map((r) => r[3])));
console.log("辞書内の条件付き判定", statusRows.filter((r) => r[7] && r[5] === "あり").length);
