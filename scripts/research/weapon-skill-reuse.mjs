import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Research annotations only. No inferred condition is written into the calculator.
export function analyzeReuse({ weapons, missing, entries, save, sorted }) {
  const priority = new Map();
  const competition = new Map();
  const source = JSON.parse(readFileSync("data/sources/weapons/wiki-catalog.v1.json", "utf8"));
  const wiki = new Map(source.weapons.filter(w => w.weaponId === w.wikiId).map(w => [w.weaponId, w]));
  const refs = new Map([...missing.keys()].map(id => [id, []]));
  for (const w of weapons.values()) {
    for (const { sourceKey, skillId } of w.skillSlots) {
      if (!missing.has(skillId)) continue;
      const slot = wiki.get(w.weaponId)?.skills.find(s => "skill" + s.slot === sourceKey);
      refs.get(skillId).push({ w, sourceKey, slot });
    }
  }

  const result = new Map();
  const rows = [["skill_id", "スキル名", "流用判定", "メイン明記", "主人公のみ明記", "武器Lv候補",
    "外部枠の追加照合", "重複制御候補", "単一Lv・既存経路", "優先調査", "必要作業", "計算項目", "weapon_id一覧", "登録状態", "効果文"]];
  const slots = [["skill_id", "スキル名", "weapon_id", "武器名", "sourceKey", "外部枠", "初期名", "初期Lv", "変化名", "変化Lv", "追加照合"]];
  for (const id of sorted(missing.keys())) {
    const { name, description, verificationStatus } = missing.get(id);
    const { work, keys } = entries.get(id);
    const main = description.includes("メイン装備時");
    const mc = description.includes("主人公のみ");
    const matches = refs.get(id);
    const flags = new Set();
    const levels = new Set();
    let changed = false;
    for (const { w, sourceKey, slot } of matches) {
      const a = slot?.initial;
      const b = slot?.upgraded;
      const extra = [];
      const text = [a?.description, b?.description].join(" ");
      if (!main && /main (hand|weapon)/i.test(text)) extra.push("メイン表記");
      if (!mc && /MC only/i.test(text)) extra.push("主人公表記");
      if (/pendulum|anklet/i.test(text)) extra.push("選択枠");
      for (const flag of extra) flags.add(flag);
      levels.add(a?.level);
      if (b) changed = true;
      slots.push([id, name, w.weaponId, w.name, sourceKey, slot ? "同位置" : "未照合",
        a?.name ?? "", a?.level ?? "", b?.name ?? "", b?.level ?? "", extra.join(" / ")]);
    }
    const level = changed ? "変化あり" : levels.size > 1 ? "武器別" :
      levels.has(undefined) || !matches.length ? "" : "Lv" + [...levels][0];
    const condition = Boolean(main || mc || level || flags.size);
    const overlap = competition.has(id);
    const label = condition && overlap ? "両方" : condition ? "発動条件" : overlap ? "重複制御" : "抽出外";
    result.set(id, label);
    const simple = /^Lv\d+$/.test(level) && !flags.size && !overlap && work === "流用候補のみ";
    if (priority.has(id)) assert.ok(simple, id);
    if (condition || overlap) {
      rows.push([id, name, label, main ? "有" : "", mc ? "有" : "", level, [...flags].join(" / "),
        competition.get(id) ?? "", simple ? "有" : "", priority.get(id) ?? "", work, keys.join(" / "),
        sorted(new Set(matches.map(({ w }) => w.weaponId))).join(" "), verificationStatus, description]);
    }
  }
  save("reuse-candidates", rows);
  save("weapon-skill-conditions", slots);
  console.log("候補", rows.length - 1, "優先", priority.size, "参照枠", slots.length - 1);
  saveReuseSeries({ entries, save, sorted });
  return result;
}

// Review groups for the narrower "流用候補のみ" set, including skills without condition flags.
// Keep only unresolved IDs when a group is connected. Never infer unlock levels from empty cells.
function saveReuseSeries({ entries, save, sorted }) {
  const rows = [["skill_id", "スキル名", "作業区分", "系列", "計算項目", "比較先・要確認点",
    "weapon_id一覧", "武器名一覧", "外部初期Lv120のweapon_id", "外部変化Lv", "登録状態"]];
  const pending = new Set([...entries].filter(([, e]) => e.work === "流用候補のみ").map(([id]) => id));
  assert.equal(pending.size, 0, "未分類の流用候補 " + sorted(pending).join(" "));
  save("reuse-series", rows);
}
