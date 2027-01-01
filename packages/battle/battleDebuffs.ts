import type { BattleDamageEffects } from "@gbf/calculator/damage/common/battleDamageEffects.js";


// Order is oldest to newest. Sources use weapon skill IDs or character action IDs.
export const elementDefenseKinds = ["fireDefense", "waterDefense", "earthDefense", "windDefense", "lightDefense", "darkDefense"] as const;
export const ninjaMarks = ["markFire","markWater","markEarth","markWind","markLight","markDark"] as const;
export const haloKinds = ["halo1","halo2","halo3","halo4","halo5","halo6"] as const;
export const lightningKinds = ["lightningFire","lightningWater","lightningEarth","lightningWind","lightningLight","lightningDark"] as const;
export function repeatingDebuffs(id: "203141" | "202291", element?: string) {
  return id === "203141" ? ["gizokuAttack", "gizokuDefense"] as const :
    [lightningKinds[Number(element) - 1], "bleakDA", "bleakTA"] as const;
}

export const rhythmKinds = ["rhythmFire", "rhythmWater", "rhythmEarth", "rhythmWind", "rhythmLight", "rhythmDark"] as const;
export const breakKinds = ["breakFire", "breakWater", "breakEarth", "breakWind", "breakLight", "breakDark"] as const;
export const songKinds = ["songFire", "songWater", "songEarth", "songWind", "songLight", "songDark"] as const;
export const draftKinds = ["draftFire","draftWater","draftEarth","draftWind","draftLight","draftDark"] as const;
export const leadAttackKinds = ["leadFire", "leadWater", "leadEarth", "leadWind", "leadLight", "leadDark"] as const;
export const reserveDebuffs = ["afAttack", "afDefense", "afResistance", "afMulti"] as const;
export const debuffKinds = ["mantraAttack","mantraDefense","garroteAttack","garroteDefense","needleParalysis","stone","autophagon","autoAttack","autoDefense","autoDA","autoTA", ...draftKinds, "coldcage", "blackSand", ...ninjaMarks, "ninjaAttack", "ninjaDA", "ninjaParalysis", "chidoriDA", "chidoriTA", ...reserveDebuffs, "defense", "resistance", "accuracy", "stackResistance", "amplify", "shock",
  "gizokuAttack", "gizokuDefense", "bleakDA", "bleakTA", "chaosRot", "chaosResistance", "chaosDA", "chaosTA", "singed", "glaciate", "chaosBlind", "chaosAccuracy", "chaosSpecial", "chaosTaken",
  "holySpike", "targetBurn", "targetPoison", "targetAccuracy", "targetParalysis", "targetShort",
  "mailBreak", "boutAttack", "boutDefense",
  "wyrmResistance", "wyrmDA", "wyrmTA", "wyrmSpecial", "spiralSpecial", "reitoSpecial",
  "kingAttack", "kingDefense", "kingTaken",
  "diseaseAttack", "diseaseDefense", "diseaseAccuracy", "corrosion", "forfeit", "sherwood",
  "submerged", "manaAttack", "manaDefense", "halo1", "halo2", "halo3", "halo4", "halo5", "halo6",
  "heelBlind", "singularBlind", "singularTaken", "singularAccuracy", "azureMark", "azureAmp",
  "impulseI", "impulseII", "impulseIII", "impulseTriple", "chaosAttack", "chaosDefense",
  "aetherBane","randomDA","randomTA","randomCharm","randomBlind","randomFear","randomParalysis","randomBurn","sleep",
  "arrowDA", "arrowTA", "arrowBlind", "arrowCharm", "arrowFear", "arrowParalysis", "arrowResist", "greenFog", "hazePoison", "parabellum", "onslaught", "freikugel", "syringePoison", "syringeBlind", "syringeSleep", "syringeStun",
  "voice", "harpVoice", "voiceII", "harpVoiceII", "pilfer", "harpPilfer", "mechanicResistance", "mechanicDefense", "rosenResistance",
  ...lightningKinds, "lightningAttack", ...elementDefenseKinds, ...rhythmKinds, ...breakKinds, ...songKinds, ...leadAttackKinds, "astrapsAttack", "astrapsDefense", "thousandDA", "thousandTA", "thousandAccuracy", "heavyDefense", "heavyTaken", "homing", "burstDefense", "burstAccuracy", "spiral", "dawn", "flareAttack", "flareDefense", "flareDA", "flareTA", "flareResistance", "dischargeStun", "yashioriDA", "yashioriTA", "steadyAim", "slapDefense", "sliceAccuracy", "toxinAttack", "toxinDefense", "toxicosis", "wire", "songDefense", "pizzicato", "tuning", "seal", "sealDA", "sealTA", "sealAccuracy", "gate", "wyrmAttack", "wyrmDefense", "quickDA", "quickTA", "tenebraeAttack", "tenebraeDA", "tenebraeTA", "tenebraeResistance", "leadDA", "leadTA", "tempestAttack", "tempestDA", "tempestTA", "storm",
  "akDefense", "akDefensePlus", "taisaiDefense", "taisaiDA", "taisaiTA", "roseFire",
  "cyclone", "cyclonePlus", "mistAttack", "mistDefense", "rainAttackII", "rainAttack", "armorDefense", "armorDefenseII", "gravity", "poison", "blind"] as const;
export type DebuffKind = typeof debuffKinds[number];
export type EnemyDebuff = { kind: DebuffKind; count: number; expiresAt?: number; expiresOnTurn?: number };
export type BattleMode = "normal" | "downside" | "upside";
type DebuffExpiry = { expiresAt?: number; expiresOnTurn?: number };

// Character/job timers retain their original save fields. Resolve them alongside the shared list.
type EnemyDebuffState = {
  weaponDebuffs?: EnemyDebuff[];
  weaponCasts?: { accuracyUntil?: number; resistanceUntil?: number };
  fighterOrigin?: { abilities?: { fangDebuffExpiresAt: number } };
  ilsa?: { sinExpiresOnTurn: number };
  chocolateStacks?: number;
  chocolateExpiresAt?: number;
  deathSentenceExpiresOnTurn?: number;
};

const fangDown = 25;
const ilsaDown = 25;

const arrow = { skill: "class4-robin-hood:fixed:1", baseAccuracy: 100, max: 1, turns: 3 } as const;
const unpredictable = { skill: "7290", max: 1, baseAccuracy: 100, seconds: 180 } as const;
const spell = { skill: "ex2-magic-warrior:fixed:1", baseAccuracy: 100, max: 1 } as const;
const draft = { ...spell, amount: 15, seconds: 180 } as const;
const ninjaMark = { skill: "ex1-ninja:fixed:1", amount: 1, baseAccuracy: 100, max: 2, seconds: 180 } as const;
export const debuffEffects = {
  mantraAttack: { skill: "armguards", name: "攻撃（累積）", max: 5, amount: 7, seconds: 180, baseAccuracy: 80 },
  mantraDefense: { skill: "armguards", name: "防御（累積）", max: 5, amount: 7, seconds: 180, baseAccuracy: 80 },
  garroteAttack: { skill: "garrote", name: "攻撃（累積）", max: 5, amount: 5, seconds: 180, baseAccuracy: 100 },
  garroteDefense: { skill: "garrote", name: "防御（累積）", max: 5, amount: 5, seconds: 180, baseAccuracy: 100 },
  needleParalysis: { skill: "paralysisNeedle", name: "麻痺", max: 1, amount: 1, turns: 3, baseAccuracy: 100 },
  stone: { skill: "stoneNeedle", name: "石化", max: 1, amount: 120, seconds: 30, baseAccuracy: 100 },
  autophagon: { skill: "autophagon", name: "自壊因子", max: 1, amount: 50000, turns: Number.MAX_SAFE_INTEGER, baseAccuracy: 200 },
  autoAttack: { skill: "autophagon", name: "攻撃", max: 1, amount: 50, turns: 6, baseAccuracy: 200 },
  autoDefense: { skill: "autophagon", name: "防御", max: 1, amount: 50, turns: 6, baseAccuracy: 200 },
  autoDA: { skill: "autophagon", name: "DA率", max: 1, amount: 100, turns: 6, baseAccuracy: 200 },
  autoTA: { skill: "autophagon", name: "TA率", max: 1, amount: 100, turns: 6, baseAccuracy: 200 },
  draftFire: { ...draft, name: "火属性攻撃" }, draftWater: { ...draft, name: "水属性攻撃" },
  draftEarth: { ...draft, name: "土属性攻撃" }, draftWind: { ...draft, name: "風属性攻撃" },
  draftLight: { ...draft, name: "光属性攻撃" }, draftDark: { ...draft, name: "闇属性攻撃" },
  coldcage: { ...spell, name: "氷牢", turns: 2, amount: 1 },
  blackSand: { ...spell, name: "命中率", turns: 2, amount: 30 },
  markFire: { ...ninjaMark, name: "火印" }, markWater: { ...ninjaMark, name: "水印" },
  markEarth: { ...ninjaMark, name: "土印" }, markWind: { ...ninjaMark, name: "風印" },
  markLight: { ...ninjaMark, name: "雷印" }, markDark: { ...ninjaMark, name: "忍印" },
  ninjaAttack: { ...ninjaMark, amount: 30, max: 1, name: "攻撃" },
  ninjaDA: { ...ninjaMark, amount: 30, max: 1, name: "DA率" },
  ninjaParalysis: { ...ninjaMark, seconds: 30, max: 1, name: "麻痺" },
  chidoriDA: { ...ninjaMark, amount: 50, max: 1, seconds: 90, name: "DA率" },
  chidoriTA: { ...ninjaMark, amount: 50, max: 1, seconds: 90, name: "TA率" },
  songDefense: { skill: "3327", amount: 15, baseAccuracy: 90, max: 1, seconds: 180, name: "防御（両面）" },
  pizzicato: { skill: "203871", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "弱体耐性（累積）" },
  slapDefense: { skill: "203521", amount: 25, baseAccuracy: 100, max: 1, turns: 2, name: "防御（個別）" },
  lightningAttack: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "攻撃（累積）" },
  lightningFire: { skill: "203281", status: "1436", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "火属性防御（累積）" },
  lightningWater: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "水属性防御（累積）" },
  lightningEarth: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "土属性防御（累積）" },
  lightningWind: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "風属性防御（累積）" },
  lightningLight: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "光属性防御（累積）" },
  lightningDark: { skill: "203281", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "闇属性防御（累積）" },
  gizokuAttack: { skill: "203141", status: "1428", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "攻撃（累積）" },
  gizokuDefense: { skill: "203141", status: "1427", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "防御（累積）" },
  bleakDA: { skill: "202291", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "DA率（累積）" },
  bleakTA: { skill: "202291", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "TA率（累積）" },
  chaosRot: { skill: "202301", amount: 10000, baseAccuracy: 100, max: 1, seconds: 180, name: "腐敗" },
  chaosResistance: { skill: "202301", amount: 10, baseAccuracy: 100, max: 1, seconds: 180, name: "弱体耐性" },
  chaosDA: { skill: "202301", amount: 50, baseAccuracy: 100, max: 1, seconds: 180, name: "DA率" },
  chaosTA: { skill: "202301", amount: 50, baseAccuracy: 100, max: 1, seconds: 180, name: "TA率" },
  singed: { skill: "202301", amount: 1, baseAccuracy: 10000, max: 10, seconds: 180, name: "火傷" },
  glaciate: { skill: "202301", amount: 1, baseAccuracy: 10000, max: 10, seconds: 180, name: "氷結" },
  chaosBlind: { skill: "202301", amount: 30, baseAccuracy: 100, max: 1, turns: 6, name: "暗闇" },
  chaosAccuracy: { skill: "202301", amount: 30, baseAccuracy: 100, max: 1, turns: 6, name: "命中率" },
  chaosSpecial: { skill: "202301", amount: 20, baseAccuracy: 100, max: 1, turns: 6, name: "特殊技ダメージ" },
  chaosTaken: { skill: "202301", amount: 30000, baseAccuracy: 100, max: 1, turns: 6, name: "被ダメージ加算" },
  holySpike: { skill: "4001", amount: 5000, baseAccuracy: 100, max: 1, seconds: 180, name: "ホーリースパイク" },
  targetBurn: { skill: "200761", amount: 10000, baseAccuracy: 100, max: 1, seconds: 180, name: "灼熱" },
  targetPoison: { skill: "200761", amount: 10000, baseAccuracy: 100, max: 1, seconds: 180, name: "毒" },
  targetAccuracy: { skill: "200761", amount: 30, baseAccuracy: 100, max: 1, turns: 2, name: "命中率" },
  targetParalysis: { skill: "200761", amount: 1, baseAccuracy: 100, max: 1, turns: 2, name: "麻痺" },
  targetShort: { skill: "200761", amount: 1, baseAccuracy: 100, max: 1, turns: 1, name: "麻痺" },
  boutAttack: { skill: "203541", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "攻撃（累積）" },
  mailBreak: { skill: "300301", amount: 5, baseAccuracy: 100, max: 4, seconds: 180, name: "メイルブレイク・防御（累積）" },
  boutDefense: { skill: "203541", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "防御（累積）" },
  wyrmResistance: { skill: "203435", amount: 5, baseAccuracy: 100, max: 5, seconds: 180, name: "弱体耐性（累積）" },
  wyrmDA: { skill: "203435", amount: 10, baseAccuracy: 100, max: 5, seconds: 180, name: "DA率（累積）" },
  wyrmTA: { skill: "203435", amount: 10, baseAccuracy: 100, max: 5, seconds: 180, name: "TA率（累積）" },
  wyrmSpecial: { skill: "203435", amount: 6, baseAccuracy: 100, max: 5, seconds: 180, name: "特殊技ダメージ（累積）" },
  reitoSpecial: { skill: "1040917300", amount: 20, baseAccuracy: 100, max: 1, turns: 3, name: "五相剋生・特殊技ダメージ" },
  spiralSpecial: { skill: "203241", amount: 5, baseAccuracy: 100, max: 4, turns: 100, name: "特殊技ダメージ（累積）" },
  kingAttack: { skill: "202751", amount: 15, baseAccuracy: 100, max: 3, seconds: 180, name: "「王」の知恵・攻撃（累積）" },
  kingDefense: { skill: "202751", amount: 15, baseAccuracy: 100, max: 3, seconds: 180, name: "「王」の知恵・防御（累積）" },
  kingTaken: { skill: "202751", amount: 30000, baseAccuracy: 100, max: 1, turns: 2, name: "大立者の才腕" },
  diseaseAttack: { skill: "202801", amount: 30, baseAccuracy: 100, max: 1, turns: 3, name: "病魔・攻撃" },
  diseaseDefense: { skill: "202801", amount: 30, baseAccuracy: 100, max: 1, turns: 3, name: "病魔・防御" },
  diseaseAccuracy: { skill: "202801", amount: 50, baseAccuracy: 100, max: 1, turns: 3, name: "病魔・命中率" },
  corrosion: { skill: "202801", amount: 10, baseAccuracy: 100, max: 1, turns: 3, name: "侵食" },
  forfeit: { skill: "202801", amount: 10, baseAccuracy: 100, max: 1, turns: 3, name: "喪失" },
  sherwood: { skill: "1040710000", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "緑林白浪・弱体耐性（累積）" },
  submerged: { skill: "130401", amount: 30000, baseAccuracy: 100, max: 1, turns: 2, name: "溺水" },
  manaAttack: { skill: "130501", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "シャルク・攻撃（累積）" },
  manaDefense: { skill: "130501", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "シャルク・防御（累積）" },
  halo1: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "火属性防御（累積）" },
  halo2: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "水属性防御（累積）" },
  halo3: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "土属性防御（累積）" },
  halo4: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "風属性防御（累積）" },
  halo5: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "光属性防御（累積）" },
  halo6: { skill: "130401", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "闇属性防御（累積）" },
  heelBlind: { skill: "202511", amount: 60, baseAccuracy: 100, max: 1, turns: 5, name: "暗闇" },
  singularBlind: { skill: "204611", amount: 60, baseAccuracy: 100, max: 1, turns: 3, name: "暗闇" },
  singularTaken: { skill: "204611", amount: 30000, baseAccuracy: 100, max: 1, turns: 3, name: "被ダメージ加算" },
  singularAccuracy: { skill: "204611", amount: 50, baseAccuracy: 100, max: 1, turns: 3, name: "命中率" },
  azureMark: { skill: "origin1-ranger-origin:fixed:1", amount: 20, baseAccuracy: 100, max: 1, turns: 3, name: "蒼箭傷" },
  azureAmp: { skill: "origin1-ranger-origin:fixed:1", amount: 30, baseAccuracy: 100, max: 1, turns: 1, name: "蒼箭傷・被ダメージ上昇" },
  astrapsAttack: { skill: "202961", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "攻撃（累積）" },
  astrapsDefense: { skill: "202961", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "防御（累積）" },
  thousandDA: { skill: "202761", amount: 100, baseAccuracy: 100, max: 1, turns: 5, name: "DA率" },
  thousandTA: { skill: "202761", amount: 100, baseAccuracy: 100, max: 1, turns: 5, name: "TA率" },
  thousandAccuracy: { skill: "202761", amount: 30, baseAccuracy: 100, max: 1, turns: 5, name: "命中率" },
  heavyDefense: { skill: "202801", amount: 30, baseAccuracy: 100, max: 1, turns: 2, name: "防御" },
  heavyTaken: { skill: "202801", amount: 50000, baseAccuracy: 100, max: 1, turns: 2, name: "被ダメージ加算" },
  homing: { skill: "203091", amount: 1, baseAccuracy: 100, max: 1, turns: 101, name: "ホーミングマーク" },
  burstDefense: { skill: "204210", amount: 50, baseAccuracy: 100, max: 1, turns: 2, name: "防御" },
  burstAccuracy: { skill: "204210", amount: 50, baseAccuracy: 100, max: 1, turns: 2, name: "命中率" },
  spiral: { skill: "204061", amount: 15, baseAccuracy: 100, max: 1, turns: 5, name: "螺旋創" },
  dawn: { skill: "203951", amount: 30000, baseAccuracy: 100, max: 1, turns: 3, name: "被ダメージ加算" },
  flareAttack: { skill: "202881", amount: 40, baseAccuracy: 100, max: 1, turns: 6, name: "攻撃" },
  flareDefense: { skill: "202881", amount: 40, baseAccuracy: 100, max: 1, turns: 6, name: "防御" },
  flareDA: { skill: "202881", amount: 50, baseAccuracy: 100, max: 1, turns: 6, name: "DA率" },
  flareTA: { skill: "202881", amount: 50, baseAccuracy: 100, max: 1, turns: 6, name: "TA率" },
  flareResistance: { skill: "202881", amount: 20, baseAccuracy: 100, max: 1, turns: 6, name: "弱体耐性" },
  dischargeStun: { skill: "203450", amount: 1, baseAccuracy: 100, max: 1, turns: 1, name: "気絶" },
  yashioriDA: { skill: "203191", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "DA率（累積）" },
  yashioriTA: { skill: "203191", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "TA率（累積）" },
  steadyAim: { skill: "1530", amount: 1, baseAccuracy: 100, max: 1, seconds: 180, name: "スタディエイム" },
  sliceAccuracy: { skill: "202621", amount: 50, baseAccuracy: 100, max: 1, turns: 2, name: "命中率" },
  toxinAttack: { skill: "202601", amount: 5, baseAccuracy: 100, max: 8, seconds: 180, name: "攻撃（累積）" },
  toxinDefense: { skill: "202601", amount: 5, baseAccuracy: 100, max: 8, seconds: 180, name: "防御（累積）" },
  toxicosis: { skill: "202601", amount: 1, baseAccuracy: 100, max: 10, seconds: 180, name: "劇毒" },
  wire: { skill: "200651", amount: 100000, baseAccuracy: 100, max: 5, turns: 5, name: "牢問" },
  tuning: { skill: "203871", amount: 1, baseAccuracy: 100, max: 10, seconds: 180, name: "調律" },
  seal: { skill: "203443", amount: 1, baseAccuracy: 10000, max: 1, turns: 1, name: "行動封印" },
  sealDA: { skill: "203443", amount: 100, baseAccuracy: 100, max: 1, turns: 6, name: "DA率" },
  sealTA: { skill: "203443", amount: 100, baseAccuracy: 100, max: 1, turns: 6, name: "TA率" },
  sealAccuracy: { skill: "203443", amount: 30, baseAccuracy: 100, max: 1, turns: 6, name: "命中率" },
  gate: { skill: "200741", amount: 1, baseAccuracy: 100, max: 1, turns: 3, name: "強襲" },
  wyrmAttack: { skill: "203435", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "攻撃（累積）" },
  wyrmDefense: { skill: "203435", amount: 10, baseAccuracy: 100, max: 4, seconds: 180, name: "防御（累積）" },
  aetherBane: { skill: "852", amount: 1, max: 20, baseAccuracy: 100, seconds: 180, name: "エーテルフラップ" },
  randomDA: { ...unpredictable, amount: 60, name: "DA率" },
  randomTA: { ...unpredictable, amount: 60, name: "TA率" },
  randomCharm: { ...unpredictable, amount: 40, name: "魅了" },
  randomBlind: { ...unpredictable, amount: 60, name: "暗闇" },
  randomBurn: { ...unpredictable, amount: 3000, name: "灼熱" },
  randomFear: { ...unpredictable, amount: 1, seconds: 60, name: "恐怖" },
  randomParalysis: { ...unpredictable, amount: 1, seconds: 60, name: "麻痺" },
  sleep: { skill: "7290", amount: 1, max: 1, baseAccuracy: 100, turns: 3, name: "睡眠" },
  arrowDA: { ...arrow, status: "1106_13", amount: 100, name: "DA率" },
  arrowTA: { ...arrow, status: "1107_13", amount: 100, name: "TA率" },
  arrowBlind: { ...arrow, status: "1032_33", amount: 50, name: "暗闇" },
  arrowCharm: { ...arrow, status: "6156_3", amount: 30, name: "魅了" },
  arrowFear: { ...arrow, amount: 1, name: "恐怖" },
  arrowParalysis: { ...arrow, amount: 1, name: "麻痺" },
  arrowResist: { ...arrow, amount: 10, name: "弱体耐性" },
  parabellum: { skill: "class5-boogeyman:fixed:1", amount: 30000, baseAccuracy: 100, max: 1, turns: 1, name: "被ダメージ加算" },
  freikugel: { skill: "freikugel", amount: 0, baseAccuracy: 100, max: 1, turns: 4, name: "強襲" },
  syringePoison: { skill: "syringe", status: "1008", amount: 30000, baseAccuracy: 100, max: 1, seconds: 180, name: "毒" },
  syringeBlind: { skill: "syringe", status: "1032", amount: 50, baseAccuracy: 100, max: 1, seconds: 180, name: "暗闇" },
  syringeSleep: { skill: "syringe", amount: 1, baseAccuracy: 100, max: 1, turns: 2, name: "睡眠" },
  syringeStun: { skill: "syringe", amount: 1, baseAccuracy: 100, max: 1, turns: 2, name: "麻痺" },
  onslaught: { skill: "class5-king:fixed:1", amount: 0, baseAccuracy: 100, max: 1, turns: 2, name: "強襲" },
  greenFog: { skill: "200991", amount: 3000, baseAccuracy: 120, max: 1, turns: 4, name: "致命の緑霧" },
  hazePoison: { skill: "1422", status: "1008", amount: 9999, baseAccuracy: 100, max: 1, seconds: 180, name: "毒" },
  impulseI: { skill: "221", status: "1106", amount: 5, baseAccuracy: 75, max: 1, seconds: 180, name: "DA率" },
  impulseII: { skill: "223", status: "1106", amount: 10, baseAccuracy: 75, max: 1, seconds: 180, name: "DA率" },
  impulseIII: { skill: "222", status: "1106", amount: 20, baseAccuracy: 75, max: 1, seconds: 180, name: "DA率" },
  impulseTriple: { skill: "222", status: "1107", amount: 10, baseAccuracy: 75, max: 1, seconds: 180, name: "TA率" },
  chaosAttack: { skill: "class4-chaos-ruder:fixed:1", status: "1010", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "攻撃（累積）" },
  chaosDefense: { skill: "class4-chaos-ruder:fixed:1", status: "1020", amount: 10, baseAccuracy: 100, max: 3, seconds: 180, name: "防御（累積）" },
  voice: { skill: "1701", status: "1101", amount: 15, baseAccuracy: 80, max: 1, seconds: 180, name: "魅了" },
  harpVoice: { skill: "1701", status: "1101", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "魅了" },
  voiceII: { skill: "1702", status: "1101", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "魅了" },
  harpVoiceII: { skill: "1702", status: "1101", amount: 55, baseAccuracy: 100, max: 1, seconds: 180, name: "魅了" },
  mechanicResistance: { skill: "ex1-mechanic:fixed:2", status: "1011", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "弱体耐性" },
  rosenResistance: { skill: "rosenbogen", status: "1011", amount: 10, baseAccuracy: 100, max: 1, seconds: 180, name: "弱体耐性（奥義）" },
  mechanicDefense: { skill: "mechanic-break", status: "1046", amount: 7, baseAccuracy: 100, max: 5, seconds: 180, name: "防御" },
  pilfer: { skill: "1900", status: "1011", amount: 5, baseAccuracy: 90, max: 1, seconds: 180, name: "弱体耐性" },
  harpPilfer: { skill: "1900", status: "1011", amount: 30, baseAccuracy: 200, max: 1, seconds: 180, name: "弱体耐性" },
  // Provisional magnitudes. 180s per stack group, refreshed on a second application.
  afAttack: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・攻撃" },
  afDefense: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・防御" },
  afResistance: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・弱体耐性" },
  afMulti: { skill: "AF", amount: 5, max: 6, seconds: 180, name: "AF・DA/TA率" },
  akDefense: { skill: "1040504300", status: "1020", amount: 15, baseAccuracy: 100, max: 1, seconds: 10, name: "防御（奥義）" },
  akDefensePlus: { skill: "1040504300", status: "1020", amount: 35, baseAccuracy: 100, max: 1, seconds: 10, name: "防御（奥義）" },
  taisaiDefense: { skill: "1040708700", status: "1020", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "防御（奥義）" },
  taisaiDA: { skill: "1040708700", amount: 65, baseAccuracy: 100, max: 1, seconds: 180, name: "DA率（奥義）" },
  taisaiTA: { skill: "1040708700", amount: 65, baseAccuracy: 100, max: 1, seconds: 180, name: "TA率（奥義）" },

  cyclone: { skill: "tiamatOmega", status: "1010", amount: 10, baseAccuracy: 100, max: 1, seconds: 180, name: "攻撃（奥義）" },
  cyclonePlus: { skill: "tiamatOmega", status: "1010", amount: 15, baseAccuracy: 100, max: 1, seconds: 180, name: "攻撃（奥義）" },
  // Free-slot action IDs. The same 1010/1020 icon occurs in both stacking frames.
  mistAttack: { skill: "1600", status: "1010", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "攻撃（両面）" },
  mistDefense: { skill: "1600", status: "1020", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "防御（両面）" },
  rainAttack: { skill: "4122", status: "1010", amount: 25, max: 1, seconds: 180, name: "攻撃（片面）" },
  rainAttackII: { skill: "4121", status: "1010", amount: 10, baseAccuracy: 80, max: 1, seconds: 180, name: "攻撃（片面）" },
  armorDefense: { skill: "1000", status: "1020", amount: 20, baseAccuracy: 80, max: 1, seconds: 180, name: "防御（片面）" },
  armorDefenseII: { skill: "1096", status: "1020", amount: 25, baseAccuracy: 80, max: 1, seconds: 180, name: "防御（片面）" },
  gravity: { skill: "1500", status: "1027", amount: 1, baseAccuracy: 100, max: 1, seconds: 180, name: "グラビティ（最大CT+1）" },
  poison: { skill: "1300", status: "1008", amount: 4000, baseAccuracy: 100, max: 1, seconds: 180, name: "毒" },
  blind: { skill: "1410", status: "1032", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "暗闇" },
  defense: { skill: "1114", amount: 10, max: 3, seconds: 180, name: "防御" },
  resistance: { skill: "2590", amount: 20, max: 1, seconds: 180, name: "弱体耐性" },
  accuracy: { skill: "2590", amount: 50, max: 1, turns: 3, name: "命中率" },
  stackResistance: { skill: "3017", amount: 10, max: 3, seconds: 180, name: "弱体耐性" },
  amplify: { skill: "3019", amount: 20, max: 1, turns: 1, name: "被ダメージ" },
  shock: { skill: "3017", amount: 1, max: 10, seconds: 180, name: "感電" },
  // 森羅万象＋, base accuracy before resistance. GameWith 219299 (2026-12-28).
  rhythmFire: { skill: "3341", status: "1021", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "火属性防御" },
  breakFire: { skill: "ex2-magic-warrior:fixed:1", status: "1021", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "火属性防御" },
  songFire: { skill: "3327", status: "1021", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "火属性防御" },
  rhythmWater: { skill: "3341", status: "1022", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "水属性防御" },
  breakWater: { skill: "ex2-magic-warrior:fixed:1", status: "1022", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "水属性防御" },
  songWater: { skill: "3327", status: "1022", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "水属性防御" },
  rhythmEarth: { skill: "3341", status: "1023", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "土属性防御" },
  breakEarth: { skill: "ex2-magic-warrior:fixed:1", status: "1023", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "土属性防御" },
  songEarth: { skill: "3327", status: "1023", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "土属性防御" },
  rhythmWind: { skill: "3341", status: "1024", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "風属性防御" },
  breakWind: { skill: "ex2-magic-warrior:fixed:1", status: "1024", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "風属性防御" },
  songWind: { skill: "3327", status: "1024", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "風属性防御" },
  rhythmLight: { skill: "3341", status: "1025", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "光属性防御" },
  breakLight: { skill: "ex2-magic-warrior:fixed:1", status: "1025", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "光属性防御" },
  songLight: { skill: "3327", status: "1025", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "光属性防御" },
  rhythmDark: { skill: "3341", status: "1026", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "闇属性防御" },
  breakDark: { skill: "ex2-magic-warrior:fixed:1", status: "1026", amount: 30, baseAccuracy: 100, max: 1, seconds: 180, name: "闇属性防御" },
  songDark: { skill: "3327", status: "1026", amount: 20, baseAccuracy: 90, max: 1, seconds: 180, name: "闇属性防御" },
  roseFire: { skill: "1040409500", status: "1021", amount: 15, baseAccuracy: 95, max: 1, seconds: 180, name: "火属性防御" },
  fireDefense: { skill: "222311", status: "1021", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "火属性防御" },
  waterDefense: { skill: "222311", status: "1022", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "水属性防御" },
  earthDefense: { skill: "222311", status: "1023", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "土属性防御" },
  windDefense: { skill: "222311", status: "1024", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "風属性防御" },
  lightDefense: { skill: "222311", status: "1025", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "光属性防御" },
  darkDefense: { skill: "222311", status: "1026", amount: 10, baseAccuracy: 85, max: 1, seconds: 180, name: "闇属性防御" },
  // 220181: full status keys from ability_detail and turn 5 battle response (2026-12-28).
  leadFire: { skill: "origin1-lancer-origin:fixed:1", status: "1122", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "火属性攻撃" },
  leadWater: { skill: "origin1-lancer-origin:fixed:1", status: "1123", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "水属性攻撃" },
  leadEarth: { skill: "origin1-lancer-origin:fixed:1", status: "1124", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "土属性攻撃" },
  leadWind: { skill: "origin1-lancer-origin:fixed:1", status: "1121", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "風属性攻撃" },
  leadLight: { skill: "origin1-lancer-origin:fixed:1", status: "1126", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "光属性攻撃" },
  leadDark: { skill: "origin1-lancer-origin:fixed:1", status: "1125", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "闇属性攻撃" },
  quickDA: { skill: "1520", status: "1106", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "DA率" },
  quickTA: { skill: "1520", status: "1107", amount: 25, baseAccuracy: 100, max: 1, seconds: 180, name: "TA率" },
  leadDA: { skill: "origin1-lancer-origin:fixed:1", status: "1106", amount: 50, baseAccuracy: 100, max: 1, seconds: 180, name: "DA率" },
  leadTA: { skill: "origin1-lancer-origin:fixed:1", status: "1107", amount: 50, baseAccuracy: 100, max: 1, seconds: 180, name: "TA率" },
  tenebraeAttack: { skill: "200081", status: "1010", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "攻撃" },
  tenebraeDA: { skill: "200081", status: "1106", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "DA率" },
  tenebraeTA: { skill: "200081", status: "1107", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "TA率" },
  tenebraeResistance: { skill: "200081", status: "1078", amount: 20, baseAccuracy: 100, max: 1, seconds: 180, name: "弱体耐性" },
  tempestAttack: { skill: "220181", status: "1010_15", amount: 25, baseAccuracy: 200, max: 1, turns: 5, name: "攻撃" },
  tempestDA: { skill: "220181", status: "1106_15", amount: 100, baseAccuracy: 200, max: 1, turns: 5, name: "DA率" },
  tempestTA: { skill: "220181", status: "1107_15", amount: 100, baseAccuracy: 200, max: 1, turns: 5, name: "TA率" },
  storm: { skill: "220181", status: "66942_5", amount: 30, baseAccuracy: 150, max: 1, turns: 5, name: "暴威の嵐" },
} as const;

export function chaosStage(until: number | undefined, seconds: number) {
  const remaining = (until ?? 0) - seconds;
  return remaining <= 0 ? 0 : remaining <= 60 ? 3 : remaining <= 120 ? 2 : 1;
}

export function debuffChance(base: number, bonus: number, resistance: number, reduction = 0) {
  // Resistance may become negative. Clamp only after applying it to the full accuracy.
  return Math.max(0, Math.min(100, (base + bonus) * (100 - resistance + reduction) / 100));
}

export function debuffRoll(mode: BattleMode, chance: number, random: () => number, hostile = false) {
  if (chance <= 0 || chance >= 100) return chance >= 100;
  if (mode === "normal") return random() < chance / 100;
  return hostile ? mode === "downside" : mode === "upside";
}

function isActive(e: DebuffExpiry, turn: number, seconds: number) {
  return turn < (e.expiresOnTurn ?? Infinity) && seconds < (e.expiresAt ?? Infinity);
}

export function activeDebuffs<T extends DebuffExpiry>(list: readonly T[], turn: number, seconds: number) {
  return list.filter(e => isActive(e, turn, seconds));
}

export function intrinsicEnemyDebuffs(state: EnemyDebuffState, turn: number, seconds: number) {
  const fang = { expiresAt: state.fighterOrigin?.abilities?.fangDebuffExpiresAt ?? 0 };
  const ilsa = { expiresOnTurn: state.ilsa?.sinExpiresOnTurn ?? 0 };
  const chocolate = { expiresAt: state.chocolateExpiresAt ?? 0, count: state.chocolateStacks ?? 0 };
  const deathSentence = { expiresOnTurn: state.deathSentenceExpiresOnTurn ?? 0 };
  return {
    fang: isActive(fang, turn, seconds) ? fang : undefined,
    ilsa: isActive(ilsa, turn, seconds) ? ilsa : undefined,
    chocolate: chocolate.count && isActive(chocolate, turn, seconds) ? chocolate : undefined,
    deathSentence: isActive(deathSentence, turn, seconds) ? deathSentence : undefined,
  };
}

type IntrinsicEnemyDebuffs = ReturnType<typeof intrinsicEnemyDebuffs>;

export function storedEnemyDebuffs(state: EnemyDebuffState): EnemyDebuff[] {
  const list = state.weaponDebuffs ?? [];
  const casts = state.weaponCasts;
  // Older saves put these timers in the cast record before the shared list existed.
  if (!casts?.accuracyUntil && !casts?.resistanceUntil) return list;
  return [
    ...list,
    ...(casts?.accuracyUntil && !list.some(e => e.kind === "accuracy")
      ? [{ kind: "accuracy" as const, count: 1, expiresOnTurn: casts.accuracyUntil }] : []),
    ...(casts?.resistanceUntil && !list.some(e => e.kind === "resistance")
      ? [{ kind: "resistance" as const, count: 1, expiresAt: casts.resistanceUntil }] : []),
  ];
}

export function resolveEnemyDebuffs(state: EnemyDebuffState, turn: number, seconds: number) {
  const intrinsic = intrinsicEnemyDebuffs(state, turn, seconds);
  const activeShared = activeDebuffs(storedEnemyDebuffs(state), turn, seconds);
  // Keep the weaker application and its timer in storage for the existing expiry/clear behavior.
  const stronger = activeShared.some(e => e.kind === "armorDefenseII");
  const shared = activeShared.filter(e => !(e.kind === "armorDefense" && (intrinsic.fang || stronger))
    && !(e.kind === "armorDefenseII" && intrinsic.fang));
  return { intrinsic, shared };
}

type ResolvedEnemyDebuffs = ReturnType<typeof resolveEnemyDebuffs>;

function fangDefense(base: number, intrinsic: IntrinsicEnemyDebuffs) {
  return Math.max(base, intrinsic.fang ? fangDown : 0);
}

export function applyIntrinsicEnemyDebuffs(effects: BattleDamageEffects | undefined, intrinsic: IntrinsicEnemyDebuffs): BattleDamageEffects {
  const chocolate = intrinsic.chocolate?.count ?? 0;
  return {
    ...effects,
    enemyDefenseDownPercent: fangDefense((effects?.enemyDefenseDownPercent ?? 0) + Math.min(4, chocolate) * 10
      + (intrinsic.ilsa ? ilsaDown : 0), intrinsic),
    enemyDefenseDownBeyondCapPercent: (effects?.enemyDefenseDownBeyondCapPercent ?? 0) + (intrinsic.deathSentence ? 10 : 0),
    enemySupplementalDamage: (effects?.enemySupplementalDamage ?? 0) + chocolate * 3000,
    supportSkillSupplementalDamage: Math.max(effects?.supportSkillSupplementalDamage ?? 0, intrinsic.deathSentence ? 30000 : 0),
  };
}

// Action patches already contain intrinsic effects at the time of the action. Weapon effects may change on a preceding hit.
export function applySharedEnemyDebuffs(effects: BattleDamageEffects | undefined, { intrinsic, shared }: ResolvedEnemyDebuffs,
  element?: string, enemyMaxHp = 3000000): BattleDamageEffects | undefined {
  const kind = elementDefenseKinds[Number(element) - 1];
  const defense = debuffAmount(shared,"mailBreak") + debuffAmount(shared,"mechanicDefense") + debuffAmount(shared,"mantraDefense") + debuffAmount(shared,"garroteDefense") + debuffAmount(shared,"autoDefense") + (kind ? debuffAmount(shared, haloKinds[Number(element)-1]) : 0) + debuffAmount(shared,"manaDefense") + debuffAmount(shared, "diseaseDefense") + debuffAmount(shared, "defense") + (kind ? Math.max(debuffAmount(shared, kind), kind === "fireDefense" ? debuffAmount(shared, "roseFire") : 0, debuffAmount(shared, breakKinds[Number(element) - 1]), debuffAmount(shared, songKinds[Number(element) - 1]), debuffAmount(shared, rhythmKinds[Number(element) - 1])) : 0)
    + (kind ? debuffAmount(shared, lightningKinds[Number(element) - 1]) : 0) + debuffAmount(shared, "spiral") + debuffAmount(shared, "heavyDefense") + debuffAmount(shared, "burstDefense") + debuffAmount(shared, "flareDefense") + debuffAmount(shared, "afDefense") + Math.max(debuffAmount(shared, "mistDefense"), debuffAmount(shared, "songDefense")) + debuffAmount(shared, "boutDefense") + debuffAmount(shared, "kingDefense") + debuffAmount(shared, "gizokuDefense") + debuffAmount(shared, "astrapsDefense") + debuffAmount(shared, "chaosDefense") + debuffAmount(shared, "wyrmDefense") + debuffAmount(shared, "toxinDefense") + debuffAmount(shared, "slapDefense")
    + Math.max(debuffAmount(shared, "akDefense"), debuffAmount(shared, "akDefensePlus"), debuffAmount(shared, "taisaiDefense"))
    + Math.max(debuffAmount(shared, "armorDefense"), debuffAmount(shared, "armorDefenseII"));
  const amplify = Math.max(debuffAmount(shared, "amplify"), debuffAmount(shared,"azureAmp"));
  const forfeit = debuffAmount(shared, "forfeit");
  const charm = charmChance(shared);
  const fear = debuffAmount(shared, "arrowFear") || debuffAmount(shared, "randomFear");
  const fog = Math.min(debuffAmount(shared,"submerged"), Math.floor(enemyMaxHp / 100)) + (debuffAmount(shared, "spiral") ? 30000 : 0) + Math.max(debuffAmount(shared, "singularTaken"), debuffAmount(shared, "kingTaken"), debuffAmount(shared, "chaosTaken"), debuffAmount(shared, "heavyTaken"), debuffAmount(shared, "dawn"), debuffAmount(shared, "parabellum")) + debuffAmount(shared, "greenFog") * Math.min(10, Math.max(effects?.enemyDebuffCount ?? 0,
    shared.length + Object.values(intrinsic).filter(Boolean).length));
  const onslaught = shared.some(d => d.kind === "onslaught" || d.kind === "gate" || d.kind === "freikugel");
  if (!intrinsic.fang && !defense && !forfeit && !amplify && !charm && !fear && !fog && !onslaught) return effects;
  return { ...effects,
    ...(forfeit ? { enemyDefenseDownBeyondCapPercent: (effects?.enemyDefenseDownBeyondCapPercent ?? 0) + forfeit } : {}),
    ...(onslaught ? { enemyOnslaught: true } : {}),
    ...(charm ? { enemyCharmed: true } : {}),
    ...(fear ? { enemyPetrified: true } : {}),
    ...(fog ? { enemySupplementalDamage: (effects?.enemySupplementalDamage ?? 0) + fog } : {}),
    ...(intrinsic.fang || defense ? { enemyDefenseDownPercent: Math.min(100, fangDefense(effects?.enemyDefenseDownPercent ?? 0, intrinsic) + defense) } : {}),
    ...(amplify ? { enemyDamageTakenAmplificationPercent: Math.max(amplify, effects?.enemyDamageTakenAmplificationPercent ?? 0) } : {}),
  };
}

// An enemy's ordinary DA/TA debuffs share a frame. Cumulative effects,
// field bonuses and the two elemental levels are evaluated separately.
export function enemyMultiattackRates(list: EnemyDebuff[], baseDA = 0, baseTA = 0, ballroom = false) {
  const value = (key: DebuffKind) => debuffAmount(list, key);
  const common = value("afMulti") + 2 * (value("glaciate") + value("shock"));
  const ordinary = ["quick","lead","tenebrae","ninja","chidori","random","chaos","flare","arrow","thousand","seal","tempest","auto"] as const;
  const rate = (attack: "DA" | "TA", base: number) => {
    const impulse = attack === "DA" ? Math.max(value("impulseI"), value("impulseII"), value("impulseIII")) : value("impulseTriple");
    const single = Math.max(impulse, ...ordinary.map(prefix => prefix === "ninja" ? attack === "DA" ? value("ninjaDA") : 0 : value(`${prefix}${attack}`)));
    const stacks = value(`bleak${attack}`) + value(`wyrm${attack}`) + value(`yashiori${attack}`);
    const bonus = ballroom ? attack === "DA" ? 50 : 30 : 0;
    return Math.min(100, Math.max(0, base + bonus - single - common - stacks - value(`taisai${attack}`)));
  };
  return { da: rate("DA", baseDA), ta: rate("TA", baseTA) };
}

export function enemyAttackDown({ intrinsic, shared }: ResolvedEnemyDebuffs, element?: string) {
  const kind = leadAttackKinds[Number(element) - 1];
  return debuffAmount(shared, "forfeit") + Math.min(50, debuffAmount(shared,"mantraAttack") + debuffAmount(shared,"garroteAttack") + debuffAmount(shared,"autoAttack") + debuffAmount(shared, "manaAttack") + debuffAmount(shared, "diseaseAttack") + Math.max(intrinsic.fang ? fangDown : 0, intrinsic.ilsa ? ilsaDown : 0,
    debuffAmount(shared, "ninjaAttack"), debuffAmount(shared, "rainAttack"), debuffAmount(shared, "rainAttackII"))
    + Math.max(debuffAmount(shared, "cyclone"), debuffAmount(shared, "cyclonePlus"))
    + debuffAmount(shared, "spiral") + debuffAmount(shared, "flareAttack") + debuffAmount(shared, "afAttack") + Math.max(debuffAmount(shared, "mistAttack"), debuffAmount(shared, "tenebraeAttack")) + debuffAmount(shared, "tempestAttack")
    + debuffAmount(shared, "lightningAttack") + debuffAmount(shared, "boutAttack") + debuffAmount(shared, "kingAttack") + debuffAmount(shared, "gizokuAttack") + debuffAmount(shared, "astrapsAttack") + debuffAmount(shared, "chaosAttack") + debuffAmount(shared, "wyrmAttack") + debuffAmount(shared, "toxinAttack") + (kind ? Math.max(debuffAmount(shared, kind), debuffAmount(shared, draftKinds[Number(element)-1])) : 0));
}

export function enemyDebuffDisplay({ intrinsic, shared }: ResolvedEnemyDebuffs, turn: number, seconds: number) {
  const { chocolate, deathSentence, fang, ilsa } = intrinsic;
  const row = (name: string, expiry: DebuffExpiry, status?: string) => ({
    name,
    remaining: expiry.expiresOnTurn === Number.MAX_SAFE_INTEGER ? "永続" : expiry.expiresAt !== undefined ? Math.ceil(expiry.expiresAt - seconds) + "秒" : (expiry.expiresOnTurn! - turn) + "T",
    ...(status !== undefined ? { status } : {}),
  });
  return [
    ...(chocolate ? [row(`菓製猛虎 ${chocolate.count}`, chocolate)] : []),
    ...(deathSentence ? [row("刑死", deathSentence)] : []),
    ...shared.map(e => {
      const definition = debuffEffects[e.kind];
      if (e.kind === "toxicosis") return row(debuffName(e), e, "7435_" + e.count);
      if (e.kind === "heelBlind") return row(debuffName(e), e, "1032_3" + (e.expiresOnTurn! - turn));
      return row(debuffName(e), e, "status" in definition ? definition.status : undefined);
    }),
    ...(fang ? [row(`ビーストファング 攻防${fangDown}%DOWN（片面）`, fang)] : []),
    ...(ilsa ? [row(`攻防${ilsaDown}%DOWN`, ilsa)] : []),
  ];
}

export function cleanseLatest<T>(list: T[], removable: (effect: T) => boolean) {
  for (let i = list.length - 1; i >= 0; i--) {
    if (removable(list[i])) return list.splice(i, 1)[0];
  }
}

export function removableEnemyDebuff(e: EnemyDebuff) {
  return !["autophagon","azureMark","azureAmp","spiralSpecial","amplify","shock","singed","glaciate","toxicosis"].includes(e.kind);
}

export function debuffAmount(list: EnemyDebuff[], kind: DebuffKind) {
  const amount = (list.find(e => e.kind === kind)?.count ?? 0) * debuffEffects[kind].amount;
  if (kind === "mechanicDefense" || kind === "mantraAttack" || kind === "mantraDefense") return Math.min(30, amount);
  return kind === "kingAttack" || kind === "kingDefense" ? Math.min(40, amount) : amount;
}

export const charmKinds = ["voice", "harpVoice", "voiceII", "harpVoiceII", "arrowCharm", "randomCharm"];
export function charmChance(list: EnemyDebuff[]) {
  const charm = list.find(e => charmKinds.includes(e.kind));
  return charm ? debuffEffects[charm.kind].amount : 0;
}

export function debuffName(e: EnemyDebuff) {
  const def = debuffEffects[e.kind];
  if (ninjaMarks.some(kind => e.kind === kind)) return def.name + (e.count === 2 ? "・弐" : "・壱");
  if (e.kind === "autophagon" || e.kind === "stone" || e.kind === "needleParalysis" || e.kind === "ninjaParalysis" || e.kind === "coldcage") return def.name;
  if (charmKinds.includes(e.kind)) return "魅了（行動阻害" + def.amount + "%・暫定）";
  if (e.kind === "submerged") return "溺水・被ダメージ加算 最大30,000";
  if (e.kind === "azureMark") return "蒼箭傷・主人公と同属性のクリティカル被ダメージ20%UP";
  if (e.kind === "azureAmp") return "蒼箭傷・被ダメージ30%UP";
  if (e.kind === "corrosion") return "侵食・弱体耐性10%DOWN／毎ターン20,000";
  if (e.kind === "forfeit") return "喪失・攻防10%DOWN（下限を超過）";
  if (e.kind === "heavyTaken") return "被ダメージ加算 最大50,000";
  if (e.kind === "homing") return "ホーミングマーク";
  if (e.kind === "spiral") return "螺旋創・攻防15%DOWN／被ダメージ加算30000";
  if (["gate","seal","steadyAim","dischargeStun"].includes(e.kind)) return def.name;
  if (e.kind === "wire") return "牢問・上限" + e.count * 10 + "万";
  if (e.kind === "singed" || e.kind === "glaciate") return def.name + "Lv" + e.count;
  if (e.kind === "syringeStun" || e.kind === "targetShort" || e.kind === "targetParalysis") return "麻痺";
  if (e.kind === "holySpike") return "ホーリースパイク（最大5,000）";
  if (e.kind === "targetPoison" || e.kind === "targetBurn") return def.name + "（毎ターン10,000）";
  if (e.kind === "chaosRot") return "腐敗（毎ターン10,000）";
  if (e.kind === "toxicosis") return "劇毒Lv" + e.count;
  if (e.kind === "tuning") return "調律Lv" + e.count;
  if (e.kind === "aetherBane") return def.name + "Lv" + e.count +
    (e.count === def.max ? "（最大）" : e.count % 2 ? "（次はブラスト）" : "（次はフラップ）");
  if (e.kind === "randomFear" || e.kind === "randomParalysis" || e.kind === "syringeSleep" || e.kind === "sleep") return def.name;
  if (e.kind === "shock") return "感電Lv" + e.count;
  if (e.kind === "arrowFear" || e.kind === "arrowParalysis" || e.kind === "greenFog") return def.name;
  if (e.kind === "syringePoison" || e.kind === "poison" || e.kind === "hazePoison" || e.kind === "randomBurn") return def.name + "（毎ターン" + def.amount.toLocaleString("ja-JP") + "）";
  if (e.kind === "syringeBlind" || e.kind === "heelBlind" || e.kind === "singularBlind" || e.kind === "blind" || e.kind === "arrowBlind" || e.kind === "randomBlind") return def.name + "（通常攻撃ミス率" + def.amount + "%・暫定）";
  if (e.kind === "kingTaken" || e.kind === "chaosTaken" || e.kind === "dawn" || e.kind === "parabellum") return "被ダメージ加算 最大30,000";
  if (e.kind === "freikugel" || e.kind === "onslaught" || e.kind === "storm" || e.kind === "gravity") return def.name;
  return def.name + debuffAmount([e],e.kind) + (e.kind === "amplify" ? "%UP" : "%DOWN");
}

// Called only on success. Refresh the same frame, including at the stack cap.
// The turn-end amplification starts after the triggering hits, on the following turn.
export function putDebuff(list: EnemyDebuff[], kind: DebuffKind, turn: number, seconds: number, increase = 1) {
  const def = debuffEffects[kind];
  const index = list.findIndex(e => e.kind === kind);
  const old = list[index];
  if (old && kind === "amplify" && turn < (old.expiresOnTurn ?? 0)) return old;
  const count = Math.min(def.max, (kind === "wire" ? 0 : old?.count ?? 0) + increase);
  const next: EnemyDebuff = { kind, count, ...("seconds" in def ? { expiresAt: seconds + def.seconds } : { expiresOnTurn: turn + def.turns }) };
  if (kind === "spiralSpecial" || kind === "autophagon") next.expiresOnTurn = Number.MAX_SAFE_INTEGER;
  if (kind === "aetherBane") {
    const maxSeconds = [180,180,180,160,160,160,140,140,140,100,90,80,70,50,50,30,30,20,20,15][count - 1];
    next.expiresAt = Math.min(old?.expiresAt ?? Infinity, seconds + maxSeconds);
  }
  if (old) list.splice(index, 1);
  list.push(next);
  return next;
}
