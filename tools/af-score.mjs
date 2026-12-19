// Scoring and catalog follow gbf_af develop f7ac72f (see knowledge/mechanics/artifact-scoring.md).
import catalog from "./af-score-catalog.json" with { type: "json" };

export { catalog };
const groups = ["firstSecondSlot", "firstSecondSlot", "thirdSlot", "fourthSlot"];
const byKey = new Map(catalog.map(skill => [skill.key, skill]));
const initialWeights = { normal_attack_damage_cap: 25, element_attack: 25, ougi_damage_cap: 25,
  ability_damage_cap: 19, triple_attack_rate: 14, attack_power: 10 };
const attributes = ["1", "2", "3", "4", "5", "6"];
const kinds = [...attributes, "7", "8", "9", "10"];
export const defaults = {
  skillScores: Object.fromEntries(catalog.map(({ key }) => [key, initialWeights[key] ?? 0])),
  idealMatchScores: { 1: 0, 2: 0, 3: 75, 4: 100 },
  tableRankPenalties: { a: 0, b: 1, c: 2, d: 3, e: 4 },
  ideals: [{ attributeKeys: attributes, kindKeys: kinds, slots: ["element_attack", "triple_attack_rate", "normal_attack_damage_cap", null] }],
};

function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
function validSelection(values, allowed) {
  return Array.isArray(values) && values.length > 0 && new Set(values).size === values.length && values.every(v => allowed.includes(v));
}
function validateIdeals(ideals) {
  if (!Array.isArray(ideals) || ideals.length > 60) throw Error("理想構成は属性・武器種ごとに指定してください。");
  const covered = new Set();
  for (const ideal of ideals) {
    if (!object(ideal) || Object.keys(ideal).some(k => !["attributeKeys", "kindKeys", "slots"].includes(k)) ||
        !validSelection(ideal.attributeKeys, attributes) || !validSelection(ideal.kindKeys, kinds) ||
        !Array.isArray(ideal.slots) || ideal.slots.length !== 4 ||
        !ideal.slots.every((key, i) => key === null || byKey.get(key)?.group === groups[i])) {
      throw Error("理想構成には有効な属性・武器種・各枠のスキルキー（任意はnull）が必要です。");
    }
    for (const a of ideal.attributeKeys) for (const k of ideal.kindKeys) {
      const pair = a + "/" + k;
      if (covered.has(pair)) throw Error("理想構成の属性と武器種の範囲が重複しています。");
      covered.add(pair);
    }
  }
}

export function applyScoreChanges(settings, changes) {
  if (!object(changes) || !Object.keys(changes).length) throw Error("変更する採点項目を指定してください。");
  const result = { ...settings };
  for (const [field, patch] of Object.entries(changes)) {
    if (!Object.hasOwn(defaults, field)) throw Error("未知の採点項目です: " + field);
    if (field === "ideals") { validateIdeals(patch); result.ideals = patch; continue; }
    if (!object(patch) || !Object.keys(patch).length) throw Error("変更する配点を指定してください。");
    const max = field === "idealMatchScores" ? 100 : 25;
    for (const [key, value] of Object.entries(patch)) {
      if (!Object.hasOwn(defaults[field], key) || !Number.isInteger(value) || value < 0 || value > max)
        throw Error("無効な配点です: " + field + "." + key + "（整数 0〜" + max + "）");
    }
    result[field] = { ...settings[field], ...patch };
  }
  for (const field of ["idealMatchScores", "tableRankPenalties"]) {
    const values = Object.values(result[field]);
    if (values.some((value, i) => i > 0 && value < values[i - 1])) throw Error("一致点と品質減点は昇順で指定してください。");
  }
  if (result.tableRankPenalties.a !== 0) throw Error("品質Aの減点は0です。");
  return result;
}

const normalize = name => String(name ?? "").trim().replaceAll("&", "/").replaceAll("％", "%").replace(/\s+/gu, " ");
const options = catalog.map(s => ({ ...s, names: [s.label, ...(s.aliases || [])].map(normalize) }));
function matches(option, skill) {
  return option.ids?.includes(skill.id) || option.names.includes(skill.name);
}

export function skillQuality(raw) {
  return raw.is_max_quality === true ? "a" : [null, "e", "d", "c", "b", "a"][raw.skill_quality] ?? null;
}

export function evaluateScore(artifact, settings) {
  if (artifact.is_quirk === true) return { total: 100, route: "quirk", ideal: 0, priority: 0,
    reasons: [{ label: "クァーキー固定点", delta: 100 }] };
  const skills = groups.flatMap((group, index) => {
    const raw = artifact["skill" + (index + 1) + "_info"];
    if (!raw) return [];
    const quality = skillQuality(raw);
    const skill = { index, id: Number(raw.skill_id), name: normalize(raw.name) };
    const option = options.find(o => o.group === group && matches(o, skill));
    return [{ ...skill, key: option?.key, label: raw.name || option?.label || "不明",
      penalty: index < 3 && quality ? settings.tableRankPenalties[quality] : 0 }];
  });
  const priorityReasons = [];
  let priority = 0;
  for (const skill of skills) {
    const base = settings.skillScores[skill.key] ?? 0;
    const penalty = Math.min(base, skill.penalty);
    priority += base - penalty;
    priorityReasons.push({ label: skill.label, key: skill.key ?? null, delta: base });
    if (penalty) priorityReasons.push({ label: skill.label + " 品質減点", delta: -penalty });
  }
  const config = settings.ideals.find(c => c.attributeKeys.includes(String(artifact.attribute)) && c.kindKeys.includes(String(artifact.kind)));
  const remaining = [...skills];
  const matched = [];
  let count = 0;
  for (const [index, key] of (config?.slots ?? []).entries()) {
    if (key === null) { count++; continue; }
    const option = options.find(o => o.key === key);
    const found = remaining.findIndex(s => groups[s.index] === groups[index] && matches(option, s));
    if (found !== -1) { matched.push(...remaining.splice(found, 1)); count++; }
  }
  let ideal = settings.idealMatchScores[count] ?? 0;
  const idealReasons = [{ label: "理想構成 " + count + "/4 一致", delta: ideal }];
  for (const skill of matched) {
    const penalty = Math.min(ideal, skill.penalty);
    if (penalty) idealReasons.push({ label: skill.label + " 品質減点", delta: -penalty });
    ideal -= penalty;
  }
  return { total: Math.max(ideal, priority), route: ideal >= priority ? "ideal" : "priority", ideal, priority,
    reasons: ideal >= priority ? idealReasons : priorityReasons };
}
