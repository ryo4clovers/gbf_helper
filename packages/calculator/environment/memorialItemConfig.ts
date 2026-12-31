type MemorialItem = typeof MEMORIAL_ITEM_DEFINITIONS[number];
type SavedItem = { enabled?: boolean; level?: number; amountPercent?: number; hpEnabled?: boolean; damageEnabled?: boolean };
type MemorialSettings = { items?: Record<string, SavedItem | undefined>; includeExtinctionCrestInLocalResults?: boolean };

import { resolveRingOfDeathSettings } from "./ringOfDeath.js";
export const MEMORIAL_ITEM_DEFINITIONS = [
  { id: "2003", name: "リング・オブ・デス", group: "運命の契環", kind: "ring-of-death", effect: "闇キャラHP+30%／対光与ダメージ+10%（効果別設定・暫定）" },
  { id: "1001", name: "祝融の玲瓏佩", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "火属性キャラをLvに応じて強化", elementCode: "1", targetElementCode: "4", defaultLevel: 10, maxLevel: 10 },
  { id: "1002", name: "玄冥の玲瓏佩", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "水属性キャラをLvに応じて強化", elementCode: "2", targetElementCode: "1", defaultLevel: 10, maxLevel: 10 },
  { id: "1003", name: "蓐収の玲瓏佩", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "土属性キャラをLvに応じて強化", elementCode: "3", targetElementCode: "2", defaultLevel: 10, maxLevel: 10 },
  { id: "1004", name: "句芒の玲瓏佩", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "風属性キャラをLvに応じて強化", elementCode: "4", targetElementCode: "3", defaultLevel: 10, maxLevel: 10 },
  { id: "1005", name: "黄金の龍心", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "光属性キャラをLvに応じて強化", elementCode: "5", targetElementCode: "6", defaultLevel: 10, maxLevel: 10 },
  { id: "1006", name: "黒曜石の龍心", group: "四聖の玲瓏佩・龍心", kind: "four-saints" as const, effect: "闇属性キャラをLvに応じて強化", elementCode: "6", targetElementCode: "5", defaultLevel: 10, maxLevel: 10 },
  { id: "9009", name: "赫焔灯す菩薩の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "火属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "1", defaultLevel: 20, maxLevel: 20 },
  { id: "9008", name: "冥府座す獄帝の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "水属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "2", defaultLevel: 20, maxLevel: 20 },
  { id: "9007", name: "罪咎裁く善神の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "土属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "3", defaultLevel: 20, maxLevel: 20 },
  { id: "9006", name: "天翔ける射手の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "風属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "4", defaultLevel: 25, maxLevel: 25 },
  { id: "9010", name: "燦輝祝く煌后の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "光属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "5", defaultLevel: 20, maxLevel: 20 },
  { id: "9011", name: "暗翳禍つ悪鬼の印章", group: "神滅の印章", kind: "extinction-crest" as const, effect: "闇属性キャラの防御・連撃率などをLvに応じて強化", elementCode: "6", defaultLevel: 20, maxLevel: 20 },
  { id: "29", name: "父からの手紙", group: "メインクエスト", kind: "character-deferred", effect: "ルリアなどメインクエスト加入キャラ6人のステータスUP" },
  { id: "9003", name: "十天光輝の楯", group: "その他", kind: "character-deferred", effect: "バトル開始時に十天衆のステータスと奥義ゲージUP" },
  { id: "9013", name: "シグナム・へレディス", group: "その他", kind: "all-element-attack", effect: "全属性攻撃力+3%", amountPercent: 3 },
  { id: "9014", name: "オプリメル・フラゴル", group: "その他", kind: "damage-cap", effect: "全属性キャラのダメージ上限+3%", amountPercent: 3 },
  { id: "9015", name: "シンボルム・アミキティアエ", group: "その他", kind: "damage-dealt", effect: "全属性キャラの与ダメージUP（上限5%）", defaultAmountPercent: 3.6, maxAmountPercent: 5 },
  { id: "9016", name: "十二神将の御朱印帳", group: "その他", kind: "divine-stamp-book", effect: "水着アニラ・闇シンダラの攻撃・HP・開幕奥義ゲージ各＋10%（暫定）" },
  { id: "9017", name: "三界の繋環", group: "その他", kind: "chain-burst", effect: "チェインバースト性能+5%", amountPercent: 5 },
];

function crestBonuses(level: number) {
  const count = (...levels: number[]) => levels.filter(threshold => level >= threshold).length;
  return {
    reductionSteps: count(1, 20, 24),
    defense: 3 * count(2, 6, 11, 17, 21),
    doubleAttack: 3 * count(3, 13, 22),
    healingCap: 3 * count(4, 8, 12, 18, 23),
    resistance: 3 * count(5, 9, 14) + count(16),
    tripleAttack: 3 * count(7) + 2 * count(15, 19),
    debuffSuccess: 5 * count(10),
    elementAttack: 5 * count(25),
  };
}

// Extreme+ was excluded on 2023-05-18. The 2027-01-01 Sage healing trial
// also matched the crest-free cap on Swarm, but not Training Turret α.
export function excludesExtinctionCrest(enemy: { id?: string; name?: string }) {
  const name = enemy.name?.normalize("NFKC").trim();
  return enemy.id === "extreme-training-dummy" || enemy.id === "swarm-training-dummy" ||
    name === "エクストリーム・木人+" || name === "スウォーム・木人";
}

// A missing record is not evidence that the crest was obtained.
export function activeExtinctionCrest(settings: MemorialSettings | undefined, element?: string) {
  if (!settings?.items || settings.includeExtinctionCrestInLocalResults === false) return;
  const crest = MEMORIAL_ITEM_DEFINITIONS.find(d => d.kind === "extinction-crest" && d.elementCode === element);
  if (!crest || !settings.items[crest.id]) return;
  const state = activeSetting(settings, crest);
  return state.enabled ? crestBonuses(state.level) : undefined;
}

export function extinctionHealingCap(settings: MemorialSettings | undefined, element?: string) {
  return activeExtinctionCrest(settings, element)?.healingCap ?? 0;
}

export function defaultMemorialItemSettings() {
  return {
    includeExtinctionCrestInLocalResults: true,
    items: Object.fromEntries(MEMORIAL_ITEM_DEFINITIONS.map((item) => [item.id, {
      enabled: item.kind !== "ring-of-death",
      ...(item.kind === "ring-of-death" ? { hpEnabled: false, damageEnabled: false } : {}),
      ...(item.defaultLevel === undefined ? {} : { level: item.defaultLevel }),
      ...(item.defaultAmountPercent === undefined ? {} : { amountPercent: item.defaultAmountPercent }),
    }])),
  };
}

const ELEMENT_NAMES: Record<string, string> = { "1": "火", "2": "水", "3": "土", "4": "風", "5": "光", "6": "闇" };
const ADVANTAGE_TARGETS: Record<string, string> = { "1": "4", "2": "1", "3": "2", "4": "3", "5": "6", "6": "5" };

export function describeMemorialItemEffect(definition: MemorialItem, savedState: SavedItem | undefined) {
  const state = activeSetting({ items: { [definition.id]: savedState } }, definition);
  if (definition.kind === "four-saints") {
    const effects = [];
    if (state.level >= 1) effects.push(`${ELEMENT_NAMES[definition.elementCode ?? ""]}属性攻撃+${state.level >= 5 ? 10 : 5}%`);
    if (state.level >= 2) effects.push(`防御+${state.level >= 6 ? 10 : 5}%`);
    if (state.level >= 3) effects.push("アビリティダメージ+5%");
    if (state.level >= 4) effects.push("奥義ダメージ+5%");
    if (state.level >= 7) effects.push(`対${ELEMENT_NAMES[definition.targetElementCode ?? ""]}属性与ダメージ+5%`);
    if (state.level >= 8) effects.push("通常攻撃ダメージ上限+5%");
    if (state.level >= 9) effects.push("アビリティダメージ上限+5%");
    if (state.level >= 10) effects.push("奥義ダメージ上限+5%");
    return effects.length === 0 ? "Lv0：効果なし" : `Lv${state.level}：${effects.join("、")}`;
  }
  if (definition.kind === "extinction-crest" && definition.elementCode) {
    const bonus = crestBonuses(state.level);
    const effects = ([
      [`${ELEMENT_NAMES[ADVANTAGE_TARGETS[definition.elementCode]]}属性ダメージ軽減`, 5 * bonus.reductionSteps],
      ["防御", bonus.defense],
      ["DA率", bonus.doubleAttack],
      ["回復上限", bonus.healingCap],
      ["弱体耐性", bonus.resistance],
      ["TA率", bonus.tripleAttack],
      ["弱体成功率", bonus.debuffSuccess],
      [`${ELEMENT_NAMES[definition.elementCode]}属性攻撃力`, bonus.elementAttack],
    ] as [string, number][]).filter(([, amount]) => amount > 0).map(([name, amount]) => `${name}+${amount}%`);
    return effects.length === 0 ? "Lv0：効果なし" : `Lv${state.level}：${effects.join("、")}`;
  }
  return definition.effect;
}

function activeSetting(settings: MemorialSettings | undefined, definition: MemorialItem) {
  const saved = settings?.items?.[definition.id];
  return {
    enabled: saved?.enabled ?? true,
    level: Math.min(definition.maxLevel ?? Infinity, Math.max(0, Number(saved?.level ?? definition.defaultLevel ?? 0))),
    amountPercent: Math.min(definition.maxAmountPercent ?? Infinity, Math.max(0, Number(saved?.amountPercent ?? definition.defaultAmountPercent ?? definition.amountPercent ?? 0))),
  };
}

export function calculateMemorialItemModifiers(settings: MemorialSettings | undefined, protagonistElementCode: string, enemyElementCode: string) {
  const result = {
    allElementAttackPercent: 0,
    elementAttackPercent: 0,
    damageDealtPercent: 0,
    targetElementDamagePercent: 0,
    damageCapPercent: 0,
    normalAttackDamageCapPercent: 0,
    extinctionCrestElementAttackPercent: 0,
    extinctionCrestDoubleAttackRatePercent: 0,
    extinctionCrestTripleAttackRatePercent: 0,
    chainBurstPerformancePercent: 0,
    chargeDamagePercent: 0,
    chargeDamageCapPercent: 0,
    abilityDamagePercent: 0,
    abilityDamageCapPercent: 0,
    defensePercent: 0,
    incomingElementalDamageReductionPercents: [] as number[],
    ringOfDeathHpEnabled: resolveRingOfDeathSettings(settings).hpEnabled,
    ringOfDeathDamageEnabled: resolveRingOfDeathSettings(settings).damageEnabled,
  };
  for (const definition of MEMORIAL_ITEM_DEFINITIONS) {
    const state = activeSetting(settings, definition);
    if (!state.enabled) continue;
    if (definition.kind === "four-saints" && definition.elementCode === protagonistElementCode) {
      if (state.level >= 1) result.elementAttackPercent += 5;
      if (state.level >= 5) result.elementAttackPercent += 5;
      if (state.level >= 7 && definition.targetElementCode === enemyElementCode) result.targetElementDamagePercent += 5;
      if (state.level >= 3) result.abilityDamagePercent += 5;
      if (state.level >= 4) result.chargeDamagePercent += 5;
      if (state.level >= 10) result.chargeDamageCapPercent += 5;
      if (state.level >= 8) result.normalAttackDamageCapPercent += 5;
      if (state.level >= 9) result.abilityDamageCapPercent += 5;
      if (state.level >= 2) result.defensePercent += 5;
      if (state.level >= 6) result.defensePercent += 5;
    }
    if (
      definition.kind === "extinction-crest" &&
      definition.elementCode === protagonistElementCode &&
      (settings?.includeExtinctionCrestInLocalResults ?? true)
    ) {
      const bonus = crestBonuses(state.level);
      result.defensePercent += bonus.defense;
      result.extinctionCrestDoubleAttackRatePercent += bonus.doubleAttack;
      result.extinctionCrestTripleAttackRatePercent += bonus.tripleAttack;
      result.extinctionCrestElementAttackPercent += bonus.elementAttack;
      if (ADVANTAGE_TARGETS[definition.elementCode] === enemyElementCode) {
        for (let i = 0; i < bonus.reductionSteps; i++) result.incomingElementalDamageReductionPercents.push(5);
      }
    }
    if (definition.kind === "all-element-attack") result.allElementAttackPercent += definition.amountPercent ?? 0;
    if (definition.kind === "damage-cap") result.damageCapPercent += definition.amountPercent ?? 0;
    if (definition.kind === "damage-dealt") result.damageDealtPercent += state.amountPercent;
    if (definition.kind === "chain-burst") result.chainBurstPerformancePercent += definition.amountPercent ?? 0;
  }
  return result;
}
