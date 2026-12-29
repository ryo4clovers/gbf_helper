import type { DeckCharacter } from "../types/character.js";
import { allOpeningBuffs, artifactHpTrade, artifactValue } from "./characterArtifact.js";
import { characterExtraLb } from "./characterLbEffects.js";
import { masteryPercent } from "./characterMastery.js";

type Member = Pick<DeckCharacter, "awakening" | "artifact" | "mastery" | "limitBonuses" | "perpetuityRing">;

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

// Combat modifiers also apply when displayed ATK/HP are entered directly.
export function awakeningCombat(level = 1, formCode = "1") {
  const balanced = formCode === "1" ? (level >= 5 ? 2 : 0) + (level >= 9 ? 2 : 0) : 0;
  const multi = formCode === "4";
  return {
    defense: formCode === "3" ? (level >= 5 ? 5 : 0) + (level >= 8 ? 15 : 0) : 0,
    reduction: formCode === "3" && level >= 10 ? 5 : 0,
    da: multi ? (level >= 3 ? 4 : 0) + (level >= 7 ? 6 : 0) : balanced,
    ta: multi ? (level >= 5 ? 2 : 0) + (level >= 8 ? 3 : 0) : balanced,
    normalAmp: multi && level >= 9 ? 5 : 0,
    normalCap: multi && level >= 10 ? 5 : 0,
  };
}

// Keep the sources separate for the displayed-stat breakdown. Never add them to manual totals.
export function fixedEnhancements(member: Member, stat: "attack" | "hp") {
  const name = stat === "attack" ? "攻撃力" : "HP";
  const ring = (member.mastery?.ring ?? []).reduce((sum, b) =>
    b.name === name && b.unit === "flat" ? sum + b.value : sum, 0);
  return {
    awakening: characterAwakeningBonuses(member.awakening?.level, member.awakening?.formCode)[stat],
    ring, artifact: artifactValue(member, stat === "attack" ? "attack_power" : "hp"),
  };
}

export function perpetuityBonuses(member: Member) {
  return member.perpetuityRing ? { attack: 10, hp: 10, cap: 5 } : { attack: 0, hp: 0, cap: 0 };
}

export function multiattackEnhancements(member: Member, hpPercent: number) {
  const awakening = awakeningCombat(member.awakening?.level, member.awakening?.formCode);
  const rate = (name: string) => masteryPercent(member, "ring", name) + masteryPercent(member, "earring", name);
  return {
    da: awakening.da + rate("ダブルアタック確率") + artifactValue(member, "double_attack_rate"),
    ta: awakening.ta + rate("トリプルアタック確率") + artifactValue(member, "triple_attack_rate")
      + (hpPercent >= 50 ? artifactValue(member, "high_hp_triple_attack_rate_up") : 0),
  };
}

export function characterDebuffAccuracy(member: Member | undefined, turn: number) {
  return characterExtraLb(member?.limitBonuses).accuracy + masteryPercent(member, "ring", "弱体成功率")
    + artifactValue(member, "debuff_success_rate") + (allOpeningBuffs(member, turn) ? 10 : 0);
}

export function characterHealingBonus(member?: Member) {
  return characterExtraLb(member?.limitBonuses).healing + masteryPercent(member, "ring", "回復性能")
    + artifactValue(member, "healing_performance");
}

export function defensiveEnhancements(member: Member | undefined, hpPercent?: number) {
  const awakening = awakeningCombat(member?.awakening?.level, member?.awakening?.formCode);
  const defense = member?.mastery?.ring?.find(b => b.unit === "percent" && (b.name === "防御" || b.name === "防御力"));
  const lowHp = hpPercent !== undefined && hpPercent <= 50 ? artifactValue(member, "low_hp_damage_reduction") : 0;
  const advantage = artifactValue(member, "advantageous_element_damage_reduction");
  return {
    defense: awakening.defense + (defense?.value ?? 0) + artifactValue(member, "defense") + artifactHpTrade(member).defense,
    dodge: masteryPercent(member, "ring", "回避率", "回避") + artifactValue(member, "dodge_rate"),
    // Reductions are independent multipliers. Check each hit's element, including neutral dummy rolls.
    reductions(hit: string, superior: boolean) {
      const label = "火水土風光闇"[Number(hit) - 1];
      const names = [label + "属性軽減", label + "属性ダメージ軽減"];
      if (superior) names.push("属性軽減", "属性ダメージ軽減");
      return [awakening.reduction, superior ? advantage : 0, lowHp, masteryPercent(member, "earring", ...names)].filter(Boolean);
    },
  };
}

export function reactionEnhancements(member?: Member) {
  return {
    resistance: masteryPercent(member, "ring", "弱体耐性") + artifactValue(member, "debuff_resistance"),
    earringDodge: masteryPercent(member, "earring", "カウンター（回避）", "カウンター(回避)"),
    earringCounter: masteryPercent(member, "earring", "カウンター（被ダメージ）", "カウンター(被ダメージ)"),
  };
}

export function abilityEnhancements(member: Member | undefined, charge: boolean) {
  const awakening = characterAwakeningBonuses(member?.awakening?.level, member?.awakening?.formCode);
  function ringPercent(name: string, error: string) {
    let total = 0;
    for (const bonus of member?.mastery?.ring ?? []) {
      if (bonus.name !== name) continue;
      if (bonus.unit !== "percent") throw new Error(error);
      total += bonus.value;
    }
    return total;
  }
  return {
    awakening, ringChargeDamage: charge ? ringPercent("奥義ダメージ", "指輪奥義ダメージはpercentで指定してください") : 0,
    ringCapPercent: ringPercent(charge ? "奥義ダメージ上限" : "アビリティダメージ上限", "指輪のアビリティ上限はpercentで指定してください"),
    artifactAbilityPercent: artifactValue(member, charge ? "ougi_damage" : "ability_damage"),
    artifactSpecialChargeCap: charge ? artifactValue(member, "ougi_special_damage_cap") : 0,
    artifactCap: artifactValue(member, charge ? "ougi_damage_cap" : "ability_damage_cap"),
    artifactSupplemental: artifactValue(member, charge ? "ougi_supplemental_damage" : "ability_supplemental_damage"),
  };
}
