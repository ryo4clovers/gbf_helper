import { getQuirk } from "./quirkArtifact.js";
import { actionBonuses } from "./artifactActions.js";
import { characterExtraLb, extraLbKey } from "./characterLbEffects.js";
import { elementalLbKind, flatLbTotal, orderedLbStars, type CharacterLBLayout } from "./characterLbSlots.js";
import { sumCharacterLb, enmityLimitBonusPercent, attackTotal, hpByStars } from "./characterLimitBonuses.js";
import { actionArtifactRules, abilityArtifactBonuses, abilityArtifactRules, artifactSummary, chargeSpentSupplemental } from "./characterArtifact.js";
import { awakeningCombat, perpetuityBonuses } from "./characterEnhancements.js";
import { receivesDivineStampBook } from "./characterIdentity.js";
import { GRIMNIR, NARMAYA, windActors, windSupport } from "./windSupport.js";
import { CHARACTER_COMBAT_PROFILES, characterWeaponTraits } from "./characterCombatProfiles.js";
import { resolveProtagonistNormalAttackSupport } from "../protagonist/protagonistNormalAttackSupport.js";
import type { CharacterLimitBonuses, DamageCalculationInput, DeckCharacter, DeckSnapshot } from "../types/index.js";
import { masteryPercent, normalStaminaLimitBonusPercent, resolveCharacterMastery } from "./characterMastery.js";

const modelElement = (id: string) => Object.hasOwn(windActors, id) ? "4" : "6";

export function resolveCharacterArtifact(input: DamageCalculationInput) {
  const character = selectedCharacter(input);
  const { start, values, capTrade, unsupportedSkills } = artifactSummary(character);
  const actions = actionBonuses(actionArtifactRules(values), input.attacker?.artifactActions);
  const ability = abilityArtifactBonuses(abilityArtifactRules(values), input.attacker?.abilityProgress, input.battle.turn ?? 1);
  const firstTurn = !!start && (input.battle.turn ?? 1) === 1;
  const allStartBuffs = firstTurn && start.effectValue === "5個";
  if (firstTurn && !allStartBuffs && input.attacker?.artifactStartBuffs === undefined)
    throw new Error("AFの開始時ランダム強化を「連撃・開始時の強化」で指定してください");
  const startCapPercent = allStartBuffs || (firstTurn && input.attacker?.artifactStartBuffs?.damageCapUp) ? 10 : 0;
  const delayedCapPercent = input.battle.turn === 4 ? values.battle_start_hp_cost_delayed_damage_cap_up ?? 0 : 0;
  const entryAmplification = input.attacker?.artifactEntry ? values.battle_entry_damage_up_once ?? 0 : 0;
  return { entryAmplification, fullHpAmplificationPercent: (input.attacker?.currentHpPercent ?? input.protagonistCurrentHpPercent ?? 100) === 100 ? values.full_hp_damage_up ?? 0 : 0,
    chargeSpentSupplemental: chargeSpentSupplemental(values.turn_end_charge_spent_damage_up,
      input.attacker?.chargeSpentLastTurn, input.battle.enemies[0]?.maxHp),
    criticalCapPercent: values.critical_damage_cap_up ?? 0,
    elementalAttackPercent: values.element_attack ?? 0,
    normalAttackSupplementalDamage: values.normal_attack_supplemental_damage ?? 0,
    allStartBuffs,
    startCapPercent, delayedCapPercent, capTrade, ability, actions: { ...actions, supplemental: chargeSpentSupplemental(actions.supplemental, 100, input.battle.enemies[0]?.maxHp) },
    damageCapPercent: (values.normal_attack_damage_cap ?? 0) + startCapPercent + delayedCapPercent + capTrade.normal + ability.capPercent + actions.cap,
    normalAttackPercent: actions.attack + (allStartBuffs || (firstTurn && input.attacker?.artifactStartBuffs?.attackUp) ? 50 : 0),
    unsupportedSkills, source: "https://gbf.wiki/Artifacts", verificationStatus: "下書き" as const };
}

export function hasCharacterNormalAttackModel(characterId: string): boolean {
  return Object.hasOwn(CHARACTER_COMBAT_PROFILES, characterId);
}

/** Flat LB totals are used only when deriving stats; manual displayed totals already include them. */
export function importCharacterLimitBonuses(value: unknown, layout?: CharacterLBLayout): CharacterLimitBonuses {
  const rows = (value as { bonus_list?: unknown[] })?.bonus_list;
  if (!Array.isArray(rows)) throw new Error("Character LB list is missing");
  const byName = (name: string) => rows.flatMap((row) => {
    if (row === null || typeof row !== "object") throw new Error("Invalid character LB entry");
    const bonus = row as { name?: string; current_level?: unknown };
    if (bonus.name !== name) return [];
    if (bonus.current_level === null || typeof bonus.current_level === "boolean" || bonus.current_level === "") {
      throw new Error("Invalid character LB stars");
    }
    const stars = Number(bonus.current_level);
    if (!Number.isInteger(stars) || stars < 0 || stars > 3) throw new Error("Character LB stars must be in 0..3");
    return [stars];
  });
  if (layout) {
    // A named field cannot store a repeated single-value bonus (e.g. Ilsa's
    // charge damage). Keep partial single entries in the legacy format.
    const counts = new Map<string, number>();
    for (const slot of layout) if (slot) counts.set(slot.name, (counts.get(slot.name) ?? 0) + 1);
    const levels = new Map([...counts.keys()].map(name => [name, byName(name)]));
    const matched = [...levels.values()].reduce((sum, group) => sum + group.length, 0);
    const fits = matched === rows.length && [...levels].every(([name, group]) => group.length <= counts.get(name)!);
    if (fits && (matched === layout.length || [...levels].some(([name, group]) => group.length && extraLbKey(name)) || [...levels.values()].some(group => group.length > 1))) {
      const slotLevels = orderedLbStars(layout, (name, index) => levels.get(name)?.[index] ?? 0);
      return { slotLevels, attackFlatBonus: flatLbTotal(layout, slotLevels, "攻撃力"), hpFlatBonus: flatLbTotal(layout, slotLevels, "HP") };
    }
  }
  const extraLevels: NonNullable<CharacterLimitBonuses["extraLevels"]> = {};
  const elementalLevels: Record<string, number[]> = {};
  for (const row of rows) {
    const name = (row as { name?: string }).name;
    const key = name && extraLbKey(name);
    if (key) extraLevels[key] ??= byName(key);
    if (name && elementalLbKind(name)) elementalLevels[name] ??= byName(name);
  }
  const caps = extraLevels.ダメージ上限;
  if (caps && caps.length === 2) extraLevels.ダメージ上限小 = caps.splice(1);
  const attackLevels = byName("攻撃力");
  const ta = byName("トリプルアタック確率");
  return { attackLevels, attackFlatBonus: attackTotal(attackLevels),
    defenseLevels: byName("防御力"),
    ...(Object.keys(extraLevels).length ? { extraLevels } : {}),
    ...(Object.keys(elementalLevels).length ? { elementalLevels } : {}),
    doubleAttackLevels: byName("ダブルアタック確率"),
    debuffResistanceLevel: byName("弱体耐性")[0],
    overdriveSuppressionLevel: byName("オーバードライブ抑制")[0],
    earthReductionLevel: byName("土属性軽減")[0],
    chargeGaugeLevel: byName("奥義ゲージ上昇量")[0],
    chargeDamageLevel: byName("奥義ダメージ")[0],
    chargeCapLevel: byName("奥義ダメージ上限")[0],
    abilityDamageLevel: byName("アビリティダメージ")[0],
    supportLevel: byName("リミットボーナスアビリティ")[0],
    hpFlatBonus: byName("HP").reduce((sum, lv) => sum + hpByStars[lv], 0),
    elementAttackLevels: [...byName("闇属性攻撃力"), ...byName("風属性攻撃力")], staminaLevel: byName("渾身")[0],
    enmityLevel: byName("背水")[0], overdriveAttackLevel: byName("対オーバードライブ時攻撃")[0],
    ...(ta.length > 1 ? { tripleAttackLevels: ta } : { tripleAttackLevel: ta[0] }),
    abilityCapLevels: byName("アビリティダメージ上限"), criticalLevels: byName("クリティカル確率") };
}

export function selectedCharacter(input: DamageCalculationInput) {
  if (!input.attacker) return undefined;
  const character = input.deck.characters.find((entry) => entry.slot === input.attacker!.characterSlot && entry.position === "front");
  if (!character || !hasCharacterNormalAttackModel(character.masterId)) throw new Error("Selected character has no supported normal-attack model");
  if (character.attack === undefined) throw new Error(`前衛${character.slot}の表示ATKが未入力です。編成画面のキャラ欄に、使用する編成の表示ATKを入力してください`);
  if (character.elementCode !== undefined && character.elementCode !== modelElement(character.masterId)) throw new Error("Supported character has inconsistent elementCode");
  if (character.masterId === "3040512000" && input.attacker.coupledConfectionActive === undefined) {
    throw new Error("Cidala requires explicit coupledConfectionActive state");
  }
  return character;
}

/** Keep formation slots even when the preceding ally is knocked out. */
export function characterWeaponActor(character: DeckCharacter, deck?: DeckSnapshot): DeckSnapshot["protagonist"] {
  return {
    attack: character.attack, hp: character.hp,
    // Older snapshots may omit the element. Only registered models supply a fallback.
    elementCode: character.elementCode ?? (hasCharacterNormalAttackModel(character.masterId) ? modelElement(character.masterId) : undefined),
    allyTraits: { ...characterWeaponTraits(character.masterId, deck), ...(getQuirk(character) === "lantern" ? { lantern: true } : {}), characterSlot: character.slot },
  };
}

/** An immutable actor view lets the shared weapon/crew/element calculations use displayed character ATK. */
export function prepareNormalAttackActor(input: DamageCalculationInput): DamageCalculationInput {
  const character = selectedCharacter(input);
  if (!character) return input;
  const elementalPercent = resolveCharacterArtifact(input).elementalAttackPercent
    + masteryPercent(character, "earring", "属性攻撃力", "属性攻撃", "火水土風光闇"[Number(character.elementCode ?? modelElement(character.masterId)) - 1] + "属性攻撃力");
  return { ...input, protagonistCurrentHpPercent: input.attacker?.currentHpPercent ?? 100,
    incomingDamage: undefined, abilityDamage: undefined,
    deck: { ...input.deck, protagonist: characterWeaponActor(character, input.deck),
      effectiveWeaponSkillEffects: input.deck.effectiveWeaponSkillEffects?.filter(effect => !effect.protagonistOnly) },
    accountBonuses: { schemaVersion: 1, issues: input.accountBonuses?.issues ?? [], modifiers: [
      ...(input.accountBonuses?.modifiers ?? []),
      ...(elementalPercent === 0 ? [] : [{ stage: "elemental-attack" as const, amountPercent: elementalPercent,
        sourceType: "user-input" as const, sourceId: "character-element-enhancements", sourceName: "キャラクター耳飾り/アーティファクト",
        elementCode: character.elementCode ?? modelElement(character.masterId), verificationStatus: "下書き" as const }]),
    ] } };
}

export function resolveNormalAttackSupport(input: DamageCalculationInput) {
  const character = selectedCharacter(input);
  const wind = windSupport(input.deck, character ? characterWeaponActor(character).elementCode : input.deck.protagonist.elementCode,
    input.battleEffects?.defeatedPositions, input.battleEffects?.allyDebuffed);
  const buffCritical = input.battleEffects?.criticalDamageBonusPercent ?? 0;
  const buffCap = input.battleEffects?.damageCapPercent ?? 0;
  if (!character) {
    const support = resolveProtagonistNormalAttackSupport(input.deck, input.mythicalLancerLevel, input.fighterSpiritLevel);
    return { ...support, ...(wind && { wind }), perpetuityAttackPercent: support.perpetuityAttackPercent + (wind?.attack ?? 0), damageCapPercent: support.damageCapPercent + buffCap,
      criticalDamageBonusPercent: support.criticalDamageBonusPercent + buffCritical,
      criticalTriggerRatePercent: buffCritical > 0 ? 100 : support.criticalTriggerRatePercent, normalAttackAmplificationPercent: 0, sources: [support.source] };
  }
  const lb = characterExtraLb(character.limitBonuses);
  const artifact = resolveCharacterArtifact(input);
  const cidala = character.masterId === "3040512000" && input.attacker?.coupledConfectionActive;
  const perpetuity = perpetuityBonuses(character);
  const awakening = awakeningCombat(character.awakening?.level, character.awakening?.formCode);
  return { initialMythicalLancerLevel: 0, mythicalLancerLevel: 0, levelSource: "explicit-character-state",
    ...(wind && { wind }),
    perpetuityAttackPercent: (wind?.attack ?? 0) + perpetuity.attack + (receivesDivineStampBook(character.masterId) && input.divineStampBookEnabled ? 10 : 0),
    randomTargetHitCount: Math.max(artifact.actions.split, cidala ? 2 : character.masterId === GRIMNIR || character.masterId === "3040456000" ? 3 : 1),
    // Coupled Confection is normal-only, not Support Skill B. Its coexistence
    // with Ereshkigal is provisional and verified conditionally against captures.
    supplementalDamage: 0, normalAttackSupplementalDamage: cidala ? 50_000 : 0,
    damageCapPercent: buffCap + lb.cap + perpetuity.cap + awakening.normalCap
      + artifact.damageCapPercent,
    normalAttackAmplificationPercent: (character.masterId === NARMAYA ? 20 : 0) + awakening.normalAmp + lb.normalAmp,
    criticalDamageBonusPercent: buffCritical, criticalTriggerRatePercent: buffCritical > 0 ? 100 : 0,
    verificationStatus: "下書き" as const, source: CHARACTER_COMBAT_PROFILES[character.masterId].source, sources: [CHARACTER_COMBAT_PROFILES[character.masterId].source,
      ...(receivesDivineStampBook(character.masterId) && input.divineStampBookEnabled ? ["https://gbf.wiki/Wonders#Other"] : []),
      "https://gbf.wiki/Character_Extended_Mastery_Perks#Awakening", "https://gbf.wiki/Character_Extended_Mastery_Perks#Perpetuity_Ring"] };
}

export function characterHpBonuses(input: DamageCalculationInput) {
  const character = selectedCharacter(input);
  const hpPercent = input.protagonistCurrentHpPercent ?? 100;
  // Ordinary LB and ring/earring stamina share one frame, separate from weapon stamina.
  const mastery = resolveCharacterMastery(character, hpPercent);
  return {
    stamina: sumCharacterLb(character, "staminaLevel", stars => normalStaminaLimitBonusPercent(stars, hpPercent)) + mastery.staminaPercent,
    enmity: sumCharacterLb(character, "enmityLevel", stars => enmityLimitBonusPercent(stars, hpPercent)) + mastery.enmityPercent,
  };
}
