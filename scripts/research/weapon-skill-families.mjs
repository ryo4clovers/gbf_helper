// Run after effect-inventory.mjs. Group by the original skill_id, never by translated names.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { analyzeReuse } from "./weapon-skill-reuse.mjs";
import { loadIncrementalWeaponCatalog } from "../../packages/calculator/weapon/weaponCatalog.ts";
import { weaponCoverage, aggregateConnection } from "../../packages/calculator/catalog/catalogCoverage.ts";

const dir = "docs/research/effect-inventory/";
const { weapons, skills } = loadIncrementalWeaponCatalog();
const cache = new Map();
const equipment = new Map();
for (const weapon of weapons.values()) {
  weaponCoverage(weapon, skills, cache);
  for (const { skillId } of weapon.skillSlots) {
    if (!equipment.has(skillId)) equipment.set(skillId, new Set());
    equipment.get(skillId).add(weapon.weaponId);
  }
}
const missing = new Map();
for (const [id, skill] of skills) {
  if (!cache.has(id)) weaponCoverage({ skillSlots: [{ skillId: id }] }, skills, cache);
  if (aggregateConnection(cache.get(id)) === "unconnected") missing.set(id, skill);
}

// Heading lines set the group. The other lines are separated by vertical bars.
function sections(text, add) {
  let section;
  for (const line of text.trim().split("\n")) {
    if (line.includes("|")) add(section, ...line.split("|"));
    else section = line;
  }
}

const terms = new Map();
sections(
  `
流用候補
攻撃|攻刃等の枠別合計を攻撃力に反映。減少・特殊枠は別確認
DA|DA率の合算と上限
新規候補
個数補正|強化数・敵数・トレハンLv等を補正値に変換
敵対心|被ターゲット確率の配分
モード減少|モードゲージ減少量補正
`,
  (route, key, detail) => {
    assert.ok(!terms.has(key), key);
    terms.set(key, { route, detail, ids: [] });
  },
);

// IDs | calculation targets | implementation notes | non-numeric requirements
const entries = new Map();
sections(
  `
反撃・敵対心
538|DA 敵対心|被ターゲット時|対象抽選 累積
ゲージ・敵状態
321 826|モード減少|敵ゲージ
859|個数補正 DA|トレハンLv
2882|個数補正 攻撃|トレハンLv
ジョブ・選択式
1275 2654|-|エンブレム・アンクレットの選択内容が必要|未確定
`,
  (group, ids, outputs, note, actions = "") => {
    const keys = outputs === "-" ? [] : outputs.split(" ");
    assert.equal(new Set(keys).size, keys.length);
    for (const id of ids.split(" ")) {
      assert.ok(!entries.has(id), "Duplicate skill " + id);
      if (!missing.has(id)) continue;
      for (const key of keys) {
        assert.ok(terms.has(key), key);
        terms.get(key).ids.push(id);
      }
      const routes = keys.map((key) => terms.get(key).route);
      const work = actions.includes("未確定")
        ? "内訳保留"
        : actions && actions !== "条件"
          ? "戦闘処理"
          : routes.includes("新規候補")
            ? "新規候補あり"
            : actions || routes.includes("拡張候補")
              ? "条件・経路拡張"
              : "流用候補のみ";
      entries.set(id, { group, keys, note, actions, work });
    }
  },
);
assert.deepEqual([...entries.keys()].sort(), [...missing.keys()].sort());
function save(name, rows) {
  const cell = (value) =>
    '"' +
    String(value)
      .replace(/[\n\r]+/g, " ")
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  writeFileSync(dir + name + ".csv", "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\n") + "\n");
}
const sorted = (ids) => [...ids].sort((a, b) => Number(a) - Number(b));
const gear = (ids) => new Set(ids.flatMap((id) => [...(equipment.get(id) ?? [])])).size;
const reuse = analyzeReuse({ weapons, missing, entries, save, sorted });
save("unconnected-skills", [
  [
    "skill_id",
    "スキル名",
    "主系統",
    "必要作業",
    "計算項目",
    "条件・イベント等",
    "調査メモ",
    "参照武器数",
    "登録状態",
    "効果文",
    "発動条件・重複の調査",
  ],
  ...sorted(entries.keys()).map((id) => {
    const { name, description, verificationStatus } = missing.get(id);
    const { group, keys, note, actions, work } = entries.get(id);
    return [id, name, group, work, keys.join(" / "), actions, note, gear([id]), verificationStatus, description, reuse.get(id)];
  }),
]);
save("calculation-targets", [
  ["計算項目", "見立て", "対象スキル数", "参照武器数", "内容・確認点", "skill_id一覧"],
  ...[...terms].filter(([, term]) => term.ids.length).map(([key, { route, detail, ids }]) => {
    assert.ok(ids.length, key);
    return [key, route, ids.length, gear(ids), detail, sorted(ids).join(" ")];
  }),
]);
function counts(rows, field) {
  return Object.fromEntries(
    Object.entries(Object.groupBy([...rows], (item) => item[field])).map(([k, v]) => [k, v.length]),
  );
}
console.log(counts(entries.values(), "group"), counts(entries.values(), "work"), counts([...terms.values()].filter(t => t.ids.length), "route"));
for (const route of ["流用候補", "拡張候補", "新規候補"]) {
  const ids = new Set([...terms.values()].filter((t) => t.route === route).flatMap((t) => t.ids));
  console.log(route, ids.size, gear([...ids]));
}
console.log(
  "数値項目あり",
  [...entries.values()].filter((e) => e.keys.length).length,
  "武器数",
  gear([...entries.keys()]),
);
