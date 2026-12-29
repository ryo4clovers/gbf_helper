import { ANILA, GRIMNIR, NARMAYA } from "./windSupport.js";

// Lv80 action_id and damage_limit_type, from the supplied NPC details (2026-12-28).
export const windDamageAbilities = {
  "222311": {
    category: "damage", owner: ANILA, name: "森羅万象＋", number: 1, interval: 6, multiplier: 2, elements: "123456",
    tableId: "500002", thresholds: [50000, 100000, 150000, 500000], rates: [.5, .3, .05, .01],
    description: "火水土風光闇の順に各2倍。攻撃後に風防御20%・他属性防御10%DOWN（180秒）",
  },
  "220161": {
    category: "damage", owner: GRIMNIR, name: "燦煌閃＋", number: 1, interval: 1, multiplier: 1.5, elements: "444444",
    tableId: "200002", thresholds: [20000, 40000, 60000, 200000], rates: [.8, .6, .05, .01],
    description: "風属性1.5倍×6回。颶風Lv＋1（最大10）。リンクアビリティ",
  },
  "220181": {
    category: "debuff", owner: GRIMNIR, name: "ディバインテンペスト＋", number: 2, interval: 1, multiplier: 1.5, elements: "4".repeat(20),
    tableId: "600001", thresholds: [60000, 80000, 100000, 200000], rates: [.5, .3, .05, .01],
    description: "颶風Lv7消費。風属性1.5倍×20回。攻撃・連撃DOWN、暴威の嵐（5T）。リンクアビリティ",
  },
} as const;

export type WindDamageId = keyof typeof windDamageAbilities;

export const windBuffAbilities = {
  espoir: { category: "healing", owner: "3040021000", name: "エスポワール", number: 3, interval: 3, group: "espoir",
    description: "味方全体の弱体効果を1つ回復" },
  "222331": { category: "buff", owner: ANILA, name: "夏雲奇峰＋", number: 2, interval: 6, group: "summer",
    description: "確定TA（1T）・ストレングス10～20%（3T）。奥義後は即時使用可能、次の1回は全体化" },
  "222341": { category: "buff", owner: ANILA, name: "羊姿玉質", number: 3, interval: 7, group: "sheep",
    description: "味方単体に弱点属性追撃30%（3T）・完全回避（1回）" },
  "220191": { category: "field", owner: GRIMNIR, name: "輝羅･神聖滅闇晄", number: 3, interval: 1, group: "grimnir",
    description: "颶風Lv10消費。全属性でクリティカル発動可、敵味方の与ダメージ上昇（永続）。リンクアビリティ" },
  "225941": { category: "buff", owner: NARMAYA, name: "槿花泡影＋", number: 1, interval: 6, group: "butterfly",
    description: "弱点属性追撃100%・慧眼（4T）。2アビとリンク" },
  "225961": { category: "buff", owner: NARMAYA, name: "寂寞無為＋", number: 2, interval: 6, group: "butterfly",
    description: "全体かばう（1T）・カウンター2.5倍と反射50%（各5回・5T）。1アビとリンク" },
  "225971": { category: "buff", owner: NARMAYA, name: "花風・薄紅舞", number: 3, interval: 6, group: "mist",
    description: "攻撃大幅UP50%（1T）・確定クリティカル倍率20%と会心（3T）" },
} as const;
export const windAbilities = { ...windDamageAbilities, ...windBuffAbilities };
export type WindBuffId = keyof typeof windBuffAbilities;
export type WindAbilityId = keyof typeof windAbilities;
export function isWindBuff(id: WindAbilityId): id is WindBuffId {
  return Object.hasOwn(windBuffAbilities, id);
}

export function windAbilityIssue(id: WindAbilityId, turn: number, ready: number, gale: number) {
  if (ready > turn) return "あと" + (ready - turn) + "T";
  if (id === "220181" && gale < 7) return "颶風Lv7必要";
  if (id === "220191" && gale < 10) return "颶風Lv10必要";
  return "";
}
