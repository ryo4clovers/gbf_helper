import { fixedEnhancements } from "./characterEnhancements.js";
import { characterExtraLb } from "./characterLbEffects.js";
import type { CalculatorDeckCharacterConfig } from "../types/index.js";
import { catalogBonusId, characterStatProfile } from "./characterCatalogView.js";
import { characterBonusesFor, type CharacterBonuses } from "../environment/characterBonuses.js";

export { characterAwakeningBonuses, awakeningCombat } from "./characterEnhancements.js";

export function calculateCharacterDisplayedStats(character: CalculatorDeckCharacterConfig,
  weapons: Array<{ stats?: { attack: number; hp: number }; weaponKindCode?: string }>,
  summons: Array<{ attack: number; hp: number } | undefined>, partyHpLimitBonus = 0,
  settings?: CharacterBonuses) {
  const mode = character.displayedStatMode ?? "manual";
  const issues: string[] = [];
  if (mode === "manual") return { slot: character.slot, mode, attack: character.attackOverride, hp: character.hpOverride, issues };
  const bonusId = catalogBonusId(character.characterId);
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
  const profile = characterStatProfile(bonusId);
  const base = profile?.points.find(point => point.level === character.level);
  if (!profile || !base) return { slot: character.slot, mode, issues: ["このキャラの指定Lvは基礎値が未登録です。表示HP・ATKを任意入力してください。"] };
  if (weapons.some(w => !w.stats || !w.weaponKindCode) || summons.some(s => !s)) issues.push("装備ステータスまたは武器種が未解決です");
  if (character.awakening && (character.awakening.level === undefined || character.awakening.formCode === undefined)) issues.push("覚醒タイプとLvの両方を設定してください");
  if (issues.length) return { slot: character.slot, mode, issues };
  const total = (key: "attack" | "hp") => {
    // Allies only gain ATK. The Lv200 Rhomphaia capture gives +715 ATK and +0 HP.
    const proficiency = key === "hp" ? 0 : weapons.reduce((sum, weapon) =>
      sum + (profile.weaponKinds.includes(weapon.weaponKindCode!) ? Math.floor(weapon.stats!.attack / 5) : 0), 0);
    const equipment = weapons.reduce((sum, w) => sum + w.stats![key], 0) + summons.reduce((sum, s) => sum + s![key], 0);
    const { awakening, ring, artifact } = fixedEnhancements(character, key);
    const limitBonus = key === "attack"
      ? (character.limitBonuses?.attackFlatBonus ?? 0) + characterExtraLb(character.limitBonuses).attack
      : character.limitBonuses?.hpFlatBonus ?? 0;
    const plus = (character.plusMark ?? 0) * (key === "attack" ? 3 : 1);
    return { base: base[key], plus, awakening, limitBonus, ring, artifact, equipment, proficiency,
      partyLimitBonus: key === "hp" ? partyHpLimitBonus : 0, favorite: favorite[key], crossFate: crossFate[key] };
  };
  const attack = total("attack"), hp = total("hp");
  return { slot: character.slot, mode, attack: Object.values(attack).reduce((a, b) => a + b, 0),
    hp: Object.values(hp).reduce((a, b) => a + b, 0), breakdown: { attack, hp }, issues,
    verificationStatus: "下書き", source: base.source ?? profile.source };
}
