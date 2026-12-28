import type { CalculatorDeckCharacterConfig } from "../types/index.js";
import { resolveCharacterModelId } from "./characterIdentity.js";
import { characterBonusesFor, type CharacterBonuses } from "../environment/characterBonuses.js";

// Lv80 only. Do not interpolate unverified growth curves or borrow another style.
export const CHARACTER_STAT_PROFILES: Record<string, { attack: number; hp: number; weaponKinds: string[]; isPrimal?: boolean; source: string }> = {
  "3040288000": { attack: 8990, hp: 1400, weaponKinds: ["3", "7"], source: "https://gbf.wiki/Anila_(Summer)" },
  "3040261000": { attack: 9900, hp: 1214, weaponKinds: ["3", "5"], isPrimal: true, source: "https://gbf.wiki/Grimnir_(Valentine)" },
  "3040335000": { attack: 11830, hp: 1000, weaponKinds: ["10"], source: "https://gbf.wiki/Narmaya_(Grand)" },
  "3040456000": { attack: 11200, hp: 1266, weaponKinds: ["6", "8"], source: "https://gbf.wiki/Ilsa_(Yukata)" },
  "3040512000": { attack: 8810, hp: 1118, weaponKinds: ["4"], source: "https://gbf.wiki/Cidala_(Valentine)" },
  "3040611000": { attack: 9190, hp: 1042, isPrimal: true, weaponKinds: ["4"], source: "https://gbf.wiki/Sariel" },
};

export function characterWeaponTraits(masterId: string) {
  const profile = CHARACTER_STAT_PROFILES[masterId];
  return { weaponKinds: profile?.weaponKinds ?? [], isPrimal: profile?.isPrimal ?? false };
}

export function characterAwakeningBonuses(level = 1, formCode = "1") {
  const reached = (at: number, amount: number) => level >= at ? amount : 0;
  if (!["1", "2", "3", "4"].includes(formCode)) throw new Error("覚醒タイプは1〜4で指定してください");
  const attack = reached(2, 1000) + (formCode === "3" ? 0 : reached(6, 2000))
    + (formCode === "1" ? reached(10, 1000) : formCode === "2" ? reached(3, 1000) + reached(7, 2000) + reached(9, 2000) : 0);
  const hp = ["1", "3"].includes(formCode) ? reached(3, 500) + reached(7, 1000)
    + (formCode === "1" ? reached(10, 500) : reached(4, 500) + reached(6, 1000) + reached(9, 1000)) : 0;
  const chargeDamagePercent = formCode === "3" ? 0 : reached(4, 5)
    + (formCode === "2" ? reached(5, 5) : 0) + (["1", "2"].includes(formCode) ? reached(8, 15) : 0);
  return { attack, hp, chargeDamagePercent, chargeCapPercent: formCode === "2" ? reached(10, 15) : 0 };
}

export function calculateCharacterDisplayedStats(character: CalculatorDeckCharacterConfig,
  weapons: Array<{ stats?: { attack: number; hp: number }; weaponKindCode?: string }>,
  summons: Array<{ attack: number; hp: number } | undefined>, partyHpLimitBonus = 0,
  settings?: CharacterBonuses, bonusId = resolveCharacterModelId(character.characterId)) {
  const mode = character.displayedStatMode ?? "manual";
  const base = CHARACTER_STAT_PROFILES[resolveCharacterModelId(character.characterId)];
  const issues: string[] = [];
  if (mode === "manual") return { slot: character.slot, mode, attack: character.attackOverride, hp: character.hpOverride, issues };
  const { favorite, crossFate } = characterBonusesFor(bonusId, settings);
  if (mode === "beforeBonuses") {
    const { attack, hp } = character.statsBeforeBonuses ?? {};
    if (attack == null || hp == null) return { slot: character.slot, mode, issues: ["環境補正前の攻撃力とHPを入力してください"] };
    return { slot: character.slot, mode, issues,
      attack: attack + favorite.attack + crossFate.attack, hp: hp + favorite.hp + crossFate.hp,
      breakdown: {
        attack: { beforeBonuses: attack, favorite: favorite.attack, crossFate: crossFate.attack },
        hp: { beforeBonuses: hp, favorite: favorite.hp, crossFate: crossFate.hp },
      } };
  }
  if (!base || character.level !== 80) issues.push("自動算出は浴衣イルザ・闇シンダラ・サリエル・水着アニラ・バレグリームニル・リミナルメアのLv80に対応。その他は表示値を直接入力してください");
  if (weapons.some(w => !w.stats || !w.weaponKindCode) || summons.some(s => !s)) issues.push("装備ステータスまたは武器種が未解決です");
  if (character.awakening && (character.awakening.level === undefined || character.awakening.formCode === undefined)) issues.push("覚醒タイプとLvの両方を設定してください");
  if (issues.length) return { slot: character.slot, mode, issues };
  const awakening = characterAwakeningBonuses(character.awakening?.level, character.awakening?.formCode);
  const total = (key: "attack" | "hp", name: string) => {
    // Allies only gain ATK. The Lv200 Rhomphaia capture gives +715 ATK and +0 HP.
    const proficiency = key === "hp" ? 0 : weapons.reduce((sum, weapon) =>
      sum + (base.weaponKinds.includes(weapon.weaponKindCode!) ? Math.floor(weapon.stats!.attack / 5) : 0), 0);
    const equipment = weapons.reduce((sum, w) => sum + w.stats![key], 0) + summons.reduce((sum, s) => sum + s![key], 0);
    const ring = (character.mastery?.ring ?? []).filter(b => b.name === name && b.unit === "flat").reduce((sum, b) => sum + b.value, 0);
    const artifact = (character.artifact?.skills ?? []).filter(b => b.name === name).reduce((sum, b) => {
      if (!/^\+\d+$/.test(b.effectValue)) throw new Error("ステータス用アーティファクトは固定値で指定してください");
      return sum + Number(b.effectValue.slice(1));
    }, 0);
    const limitBonus = character.limitBonuses?.[key === "attack" ? "attackFlatBonus" : "hpFlatBonus"] ?? 0;
    const plus = (character.plusMark ?? 0) * (key === "attack" ? 3 : 1);
    return { base: base[key], plus, awakening: awakening[key], limitBonus, ring, artifact, equipment, proficiency,
      partyLimitBonus: key === "hp" ? partyHpLimitBonus : 0, favorite: favorite[key], crossFate: crossFate[key] };
  };
  const attack = total("attack", "攻撃力"), hp = total("hp", "HP");
  return { slot: character.slot, mode, attack: Object.values(attack).reduce((a, b) => a + b, 0),
    hp: Object.values(hp).reduce((a, b) => a + b, 0), breakdown: { attack, hp }, issues,
    verificationStatus: "下書き", source: base.source };
}
