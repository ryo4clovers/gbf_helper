import { characterExtraLb, standardLb, damageLb } from "./characterLbEffects.js";
import type { CharacterLbSingleField } from "../types/character.js";
import type { DeckCharacter, DeckSnapshot } from "../types/index.js";
import { ANILA, GRIMNIR, NARMAYA } from "./windSupport.js";

export { standardLb, damageLb };
export const reductionLb = [0, 2, 4, 5] as const;
export const counterGaugeLb = [0, 1, 3, 5] as const;
// Only rank 3 has a published rate. Do not infer lower ranks from other characters.
export const anilaCooldownChance = [0, undefined, undefined, 5] as const;

export function sumCharacterLb(member: DeckCharacter | undefined, field: CharacterLbSingleField,
  effect: readonly number[] | ((stars: number) => number)) {
  const lb = member?.limitBonuses;
  if (!lb) return 0;
  const amount = typeof effect === "function" ? effect : (level: number) => effect[level];
  const levels = lb.repeatedLevels?.[field];
  return levels ? levels.reduce((sum, level) => sum + amount(level), 0) : amount(lb[field] ?? 0);
}

export function characterMultiattackLb(member: DeckCharacter) {
  const lb = member.limitBonuses;
  return {
    da: sumStars(lb?.doubleAttackLevels, doubleAttackByStars),
    ta: lb?.tripleAttackLevels ? sumStars(lb.tripleAttackLevels, tripleAttackByStars) : tripleAttackByStars[lb?.tripleAttackLevel ?? 0],
  };
}

export function characterLb(member?: DeckCharacter) {
  const lb = member?.limitBonuses;
  const extra = characterExtraLb(lb);
  return {
    ...extra,
    defense: extra.defense + (lb?.defenseLevels ?? []).reduce((total, level) => total + standardLb[level], 0),
    resistance: sumCharacterLb(member, "debuffResistanceLevel", standardLb),
    suppression: sumCharacterLb(member, "overdriveSuppressionLevel", standardLb),
    gauge: sumCharacterLb(member, "chargeGaugeLevel", standardLb),
    counterGauge: member?.masterId === NARMAYA ? counterGaugeLb[lb?.supportLevel ?? 0] : 0,
    cooldownChance: member?.masterId === ANILA ? anilaCooldownChance[lb?.supportLevel ?? 0] : 0,
    abilityCap: sumStars(lb?.abilityCapLevels, abilityCapByStars),
    abilityDamage: sumCharacterLb(member, "abilityDamageLevel", damageLb),
    chargeDamage: sumCharacterLb(member, "chargeDamageLevel", damageLb),
    chargeCap: sumCharacterLb(member, "chargeCapLevel", standardLb),
  };
}

export function characterModeAttack(member: DeckCharacter | undefined, effects?: { enemyInBreak?: boolean; enemyInOverdrive?: boolean }) {
  if (effects?.enemyInBreak) return characterExtraLb(member?.limitBonuses).breakAttack;
  return effects?.enemyInOverdrive ? sumCharacterLb(member, "overdriveAttackLevel", overdriveAttackByStars) : 0;
}

const elements = "火水土風光闇";

function sumStars(stars: number[] | undefined, table: readonly number[]) {
  return stars?.reduce((sum, level) => sum + table[level], 0) ?? 0;
}

// A multi-element ability can hit with a different element from its caster.
export function characterElementAttack(member: DeckCharacter, hit: string | undefined, own = member.elementCode) {
  const element = elements[Number(hit) - 1];
  if (!element) return 0;
  const lb = member.limitBonuses;
  if (!lb?.elementalLevels) return hit === own ? sumStars(lb?.elementAttackLevels, elementAttackByStars) : 0;
  return sumStars(lb.elementalLevels[element + "属性攻撃力"], elementAttackByStars)
    + (hit === own ? sumStars(lb.elementalLevels["属性攻撃力"], elementAttackByStars) : 0);
}

export function characterElementReduction(member: DeckCharacter | undefined, hit: string | undefined) {
  const element = elements[Number(hit) - 1];
  if (!element) return 0;
  const levels = member?.limitBonuses?.elementalLevels;
  return levels ? sumStars(levels[element + "属性軽減"], reductionLb)
    : hit === "3" ? sumCharacterLb(member, "earthReductionLevel", reductionLb) : 0;
}

// Match each incoming hit, including the random elements of a neutral Lignoid.
// Personal LB nodes add together. Grimnir's party support is a separate source.
export function characterElementReductions(deck: DeckSnapshot, defeated: readonly number[] = [], hit?: string, member?: DeckCharacter) {
  const personal = characterElementReduction(member, hit);
  const grimnir = hit === "3" ? deck.characters.find(c => c.masterId === GRIMNIR && c.position === "front" && !defeated.includes(c.slot)) : undefined;
  return [personal, reductionLb[grimnir?.limitBonuses?.supportLevel ?? 0]].filter(Boolean);
}

export const attackByStars = [0, 500, 800, 1000] as const;
export function attackTotal(levels: number[]) {
  return levels.reduce((total, stars) => total + attackByStars[stars], 0);
}
export const hpByStars = [0, 250, 500, 750] as const;
export const elementAttackByStars = standardLb;

// NPC bonus_list for アビリティダメージ上限, observed 2026-12-28.
export const abilityCapByStars = [0, 5, 8, 10] as const;

// GameWith 52847 (2026-12-29). TA also matches Summer Anila's NPC bonus_list.
export const doubleAttackByStars = [0, 3, 5, 6] as const;
export const tripleAttackByStars = [0, 2, 4, 5] as const;

// 対オーバードライブ時攻撃. ★1 observed on Summer Anila, 2026-12-28.
export const overdriveAttackByStars = [0, 5, 8, 10] as const;

// Chance and bonus have equal percentages. https://gbf.wiki/Permanent_Mastery
export const criticalByStars = [0, 12, 20, 25] as const;

// https://gbf.wiki/Permanent_Mastery (2026-12-28). Only full HP at 3 stars matched in battle.
export function enmityLimitBonusPercent(stars: number, hpPercent: number) {
  if (!Number.isInteger(stars) || stars < 0 || stars > 3) throw new Error("Enmity LB stars must be in 0..3");
  if (!Number.isFinite(hpPercent) || hpPercent < 0 || hpPercent > 100) throw new Error("HP must be in 0..100");
  if (!stars) return 0;
  if (hpPercent > 75) return 1;
  const full = hpPercent >= 50 ? 3 + (75 - hpPercent) / 50 : (39 + (50 - hpPercent) * 1.2) / 11;
  return full * stars / 3;
}
