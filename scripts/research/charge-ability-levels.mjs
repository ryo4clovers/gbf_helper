// Offline research export. No values are loaded by the calculator.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

const read = (name) => JSON.parse(readFileSync("data/catalog/" + name + ".v1.json", "utf8"));
const skills = new Map(read("weapon-skills").skills.map((s) => [s.skillId, s]));
const weapons = read("weapons").weapons;
const damage = "charge-damage-up";
const cap = "charge-damage-cap-up";
const ability = "ability-damage-cap-up";
const rows = [],
  selected = new Set();
const wiki = "https://gbf.wiki/Weapon_Skills";
const gw = (id) => "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/" + id;
const overview = gw(255060);
const reference = "https://github.com/MotocalDevelopers/motocal/blob/master/src/global_const.js";
const lv = Array.from({ length: 20 }, (_, i) => i + 1);

// Only levels explicitly present in the reviewed comparison implementation.
// Represent regular sequences by their first term and step in tenths of a percent.
function comparison(line, tenths) {
  return { line, values: lv.slice(0, 15).map((n) => tenths(n) / 10) };
}
const small = comparison(2084, (n) => 5 * n);
const medium = comparison(2085, (n) => 20 + 5 * n);
const big = comparison(2086, (n) => 50 + 5 * n);
function add(ids, family, kind, boost, points, sources, options = {}) {
  const { other, condition = "", note = "", unleveled = "" } = options;
  for (const id of ids.split(" ")) {
    const skill = skills.get(id);
    assert.ok(skill, id);
    assert.ok(!selected.has(id + ":" + kind));
    selected.add(id + ":" + kind);
    if (other)
      for (const [n, value] of Object.entries(points)) {
        if (+n <= 15) assert.equal(value, other.values[n - 1], id + " SLv" + n);
      }
    const values = lv.map((n) => points[n] ?? other?.values[n - 1] ?? "");
    const compared = lv.filter((n) => points[n] === undefined && other?.values[n - 1] !== undefined);
    const refs = weapons.filter((w) => w.skillSlots.some((slot) => slot.skillId === id));
    assert.ok(refs.length);
    rows.push([
      id,
      skill.name,
      family,
      kind,
      boost,
      condition,
      ...values,
      unleveled,
      Object.keys(points).join(" "),
      compared.join(" "),
      note,
      refs.length,
      refs.map((w) => w.weaponId).join(" "),
      sources.join(" "),
      other ? reference + "#L" + other.line : "",
      "下書き",
      "2026-12-26",
    ]);
  }
}

const standard = [wiki, overview];
const s = { 1: 0.5, 10: 5, 15: 7.5 },
  m = { 1: 2.5, 10: 7, 15: 9.5 },
  b = { 1: 5.5, 10: 10, 15: 12.5 };
add("639 640 641 642 643 644", "秘奥小", damage, "通常", s, standard, { other: small });
add("646 648 649 650", "秘奥中", damage, "通常", m, standard, { other: medium });
add("651 652 653 654 655 656", "秘奥大", damage, "通常", b, standard, { other: big });
add(
  "1549",
  "巌迫の秘奥",
  damage,
  "対象外",
  { 1: 11, 10: 20, 15: 25 },
  [gw(218511), "https://gbf.wiki/Galleon%27s_Jaw"],
  { other: comparison(2087, (n) => 100 + 10 * n), note: "固有の加護・合算枠に注意" },
);
const smallPair = "1081 1082 1083 1084 1086";
const smallSources = [wiki, "https://kikumarogaming.com/granbluefantasy-weaponskills/"];
add(smallPair, "必殺小", damage, "通常", s, smallSources, { note: "秘奥小と代表値は同じ。中間値は転用せず" });
add(smallPair, "必殺小", cap, "通常", { 1: 0.2, 10: 2, 15: 3 }, smallSources);
const medPair = "1087 1089 1091 1092";
add(medPair, "必殺中", damage, "通常", m, standard, { other: medium });
add(medPair, "必殺中", cap, "通常", { 1: 0.8, 10: 3.5, 15: 5 }, standard, {
  other: comparison(2091, (n) => 5 + 3 * n),
});
add("1097 1098", "必殺大", damage, "通常", { ...b, 20: 14.5 }, standard, {
  other: big,
  note: "SLv20はGameWith共通表のみ。装備可否は別",
});
add("1097 1098", "必殺大", cap, "通常", { 1: 1.2, 10: 4.8, 15: 6.8, 20: 7.8 }, standard, {
  other: comparison(2092, (n) => 8 + 4 * n),
  note: "SLv20はGameWith共通表のみ。装備可否は別",
});
add("932 949", "方陣必殺II", damage, "方陣", m, standard, { other: comparison(2104, (n) => 20 + 5 * n) });
add("932 949", "方陣必殺II", cap, "方陣", m, standard, { other: comparison(2108, (n) => 20 + 5 * n) });
add("777 778 779 780 781 782", "イクシード", cap, "対象外", { 1: 5.5, 10: 10, 15: 15 }, standard, {
  other: comparison(2123, (n) => (n <= 10 ? 50 + 5 * n : 10 * n)),
});
add(
  "1126 1166 1286 1302 1316 1471",
  "アーツ",
  ability,
  "対象外",
  { 1: 5.5, 10: 10, 15: 15, 20: 20 },
  [...standard, gw(270277)],
  { note: "SLv20は系列値。イクシードの中間値は転用せず" },
);

function unique(id, kind, boost, points, article, page, options) {
  add(id, "固有", kind, boost, points, [gw(article), "https://gbf.wiki/" + page, ...(options.extra ?? [])], {
    condition: "武器Lv120で習得",
    ...options,
  });
}
unique("535", ability, "要確認", {}, 71974, "Illusion_Scepter", {
  extra: [overview],
  note: "保留。GameWith早見表のマギサ杖はSLv15で4%、Wikiは約5%（SLv不詳）",
});
unique("542", ability, "対象外", { 15: 5 }, 71784, "Gargantua", {});
unique("803", ability, "対象外", { 1: 2, 10: 4, 15: 5 }, 71747, "Heaven%27s_Cloud", {});
unique("1069", ability, "対象外", { 15: 4 }, 72041, "Stratomizer", {
  extra: [overview],
  note: "SLv15は早見表のバンカー欄",
});
unique("1115", ability, "要確認", {}, 72114, "Roseate_Aetherial_Bow", {
  unleveled: 4,
  note: "個別記事。固定かどうか未確認",
});
unique("1188", ability, "対象外", { 15: 4 }, 71710, "Disparia", {});
unique("822", cap, "要確認", {}, 72038, "Vlisragna", {
  condition: "武器Lv120・メイン・主人公のみ",
  unleveled: 10,
  note: "数値はWiki。SLv依存不明",
});
unique("836", damage, "要確認", Object.fromEntries(lv.slice(9, 15).map((n) => [n, 10])), 72172, "Dragon_Slayer", {
  condition: "武器Lv120・メイン・風属性キャラ",
  note: "WikiはSLv10〜15を明記",
});
add("760", "オメガ第2", cap, "対象外", {}, [wiki, gw(63681)], {
  condition: "第2スキルでγ選択・得意武器不問",
  unleveled: 50,
  note: "固定値候補。終末の同枠との重複要確認",
});

rows.sort((a, b) => Number(a[0]) - Number(b[0]));
assert.equal(rows.length, 64);
assert.equal(new Set(rows.map((r) => r[0])).size, 51);
const header = [
  "skill_id",
  "名称",
  "系列",
  "効果種別",
  "加護候補",
  "条件（空欄は個別未精査）",
  ...lv.map((n) => "SLv" + n),
  "SLv指定なしの値",
  "攻略資料掲載SLv",
  "外部計算機のみのSLv",
  "注意点",
  "参照武器数",
  "weapon_id一覧",
  "攻略資料",
  "比較実装",
  "状態",
  "参照日",
];
const lines = [header, ...rows].map((row) => {
  assert.equal(row.length, header.length);
  return row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(",");
});
writeFileSync("docs/research/effect-inventory/charge-ability-levels.csv", "\uFEFF" + lines.join("\n") + "\n");
