import { recordCharacterCast } from "./characterAbility.js";
import { artifactCriticalRates, artifactValue } from "@gbf/calculator/character/characterArtifact.js";
import type { DeckCharacter } from "@gbf/calculator/types/index.js";
import { characterDebuffAccuracy } from "@gbf/calculator/character/characterEnhancements.js";
import { masteryCriticalRates } from "@gbf/calculator/character/characterMastery.js";
import { criticalByStars } from "@gbf/calculator/character/characterLimitBonuses.js";
import { windAbilityIssue, windBuffAbilities, windDamageAbilities, type WindBuffId, type WindDamageId } from "@gbf/calculator/character/windAbilities.js";
import { ANILA } from "@gbf/calculator/character/windSupport.js";
import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import type { NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { grantCriticalAndKeen, grantEcho, grantSummerStrength } from "./weaponBuffs.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { debuffEffects, elementDefenseKinds, type BattleMode } from "./battleDebuffs.js";
import type { planDebuffs } from "./weaponDebuffs.js";

function finishCast(state: BattleActionState, actor: DeckCharacter, group: keyof NonNullable<BattleActionState["windReady"]>, profile: (typeof windBuffAbilities)[WindBuffId] | (typeof windDamageAbilities)[WindDamageId],
  options: { living?: number[]; immune?: boolean }) {
  const { interval, number: abilityNumber } = profile;
  const link = group === "grimnir" || group === "butterfly";
  const { progress, note } = recordCharacterCast(state, actor, profile.category, interval, { ...options, link });
  const threshold = link && artifactValue(actor, "link_ability_cooldown_reduction");
  const first = abilityNumber === 1 && interval > 1 && artifactValue(actor, "first_ability_hp_cost_cooldown_reduction");
  const linkShortened = threshold && progress.linkUses % threshold === 0;
  (state.windReady ??= {})[group] = state.turn + interval - (first || linkShortened ? 1 : 0);
  const shortened = first ? "AF・1アビの再使用間隔を1ターン短縮"
    : linkShortened ? "AF・リンクアビリティ再使用間隔を1ターン短縮" : "";
  return [shortened, note].filter(Boolean).join("／");
}

export function castWindBuff(id: WindBuffId, actor: DeckCharacter, state: BattleActionState, living: number[],
  target: number | undefined, warnings: Set<string>) {
  const slot = actor.slot;
  const profile = windBuffAbilities[id];
  const ready = state.windReady ??= {};
  const issue = windAbilityIssue(id, state.turn, ready[profile.group] ?? 1, state.gale?.level ?? 0);
  if (issue) throw new Error(profile.name + "：" + issue);
  if (id !== "222341" && target !== undefined) throw new Error("対象指定は羊姿玉質のみです");
  const buffs = state.allyBuffs ??= {};
  function add(position: number, status: string, turns?: number, count = 1) {
    const list = buffs[position] ??= {};
    list[status] = { count, ...(turns ? { expiresOnTurn: state.turn + turns } : {}),
      ...(id === "222341" || id === "225971" ? { source: id } : {}) };
  }
  let note: string = profile.description;
  switch (id) {
    case "222331": {
      const all = !!buffs[slot]?.["6945"];
      if (all) delete buffs[slot]["6945"];
      const targets = all ? living : [slot];
      for (const position of targets) add(position, "1044", 1);
      grantSummerStrength(state, targets, all ? "party" : "single", state.turn);
      note = (all ? "味方全体" : "自分") + "に確定TA（1T）・ストレングス（3T）";
      break;
    }
    case "222341":
      if (target === undefined || !living.includes(target)) throw new Error("羊姿玉質の対象に生存中の味方を選択してください");
      grantEcho(buffs[target] ??= {}, id, state.turn, 3);
      add(target, "1405_21");
      note = (target === 0 ? "主人公" : "前衛" + target) + "に弱点属性追撃30%（3T）・完全回避（1回）";
      break;
    case "220191":
      if (!state.gale || state.gale.slot !== slot) throw new Error("颶風の所持者が一致しません");
      state.gale.level -= 10;
      state.windField = "5031";
      note = "颶風Lv0・個人フィールド展開（永続）";
      warnings.add("グリームニルのフィールドは土属性の木人戦で通常攻撃・追撃の各hitに3万加算を確認。最大HPが低い敵への加算量と敵側の効果は暫定です。");
      break;
    case "225941":
      grantEcho(buffs[slot] ??= {}, id, state.turn, 4);
      add(slot, "7122", 4);
      break;
    case "225961":
      add(slot, "1075", 1);
      add(slot, "1062_3", 5, 5);
      add(slot, "1045", 5, 5);
      warnings.add("寂寞無為は木人の単体通常攻撃に対応。全体攻撃・特殊技・反射の上限は未再現です。");
      break;
    case "225971":
      add(slot, "6724", 1);
      grantCriticalAndKeen(buffs[slot], id, state.turn, 3);
      break;
  }
  const shortened = finishCast(state, actor, profile.group, profile, { living });
  if (shortened) note += "／" + shortened;
  return [{ sequence: 1, kind: "effect" as const, effect: id === "espoir" ? "party-clear" as const : "ability-used" as const,
    actorPosition: slot, name: profile.name + "・" + note, value: profile.number }];
}

// Roll each LB node once per action. TA, split hits and echoes inherit the same result.
export function rollCharacterCritical(levels: number[], mode: BattleMode, random: () => number, rates: number[] = [], afRates: number[] = []) {
  const proc = (percent: number) => percent > 0 && (mode === "upside" || (mode === "normal" && random() < percent / 100));
  const lb = levels.reduce((sum, stars) => {
    const percent = criticalByStars[stars];
    return proc(percent) ? sum + percent : sum;
  }, 0);
  // AF damage per proc is provisionally the ring/earring value. Keep the rolls separate.
  return lb + rates.filter(proc).length * 30 + afRates.filter(proc).length * 30;
}

export function castWindDamage(id: WindDamageId, slot: number, state: BattleActionState,
  calculationFor: (element: string) => NormalAttackCalculationRequest,
  debuffs: ReturnType<typeof planDebuffs>, warnings: Set<string>,
  actor: DeckCharacter, mode: BattleMode, random: () => number, immune = false) {
  const profile = windDamageAbilities[id];
  const anila = profile.owner === ANILA;
  const group = anila ? "anila" : "grimnir";
  const issue = windAbilityIssue(id, state.turn, state.windReady?.[group] ?? 1, state.gale?.level ?? 0);
  if (issue) throw new Error(profile.name + "：" + issue);
  if (!anila && state.gale?.slot !== slot) throw new Error("颶風の所持者と使用者が一致しません");

  // Finish all hits before rolling any of this cast's debuffs.
  const elements = [...new Set(profile.elements)];
  const criticalBonus = rollCharacterCritical(actor.limitBonuses?.criticalLevels ?? [], mode, random, masteryCriticalRates(actor), artifactCriticalRates(actor));
  const hits = elements.map((element, index) => {
    const hitCount = anila ? 1 : profile.elements.length;
    const calculation = calculationFor(element);
    const target = calculation.enemy.elementCode;
    const bonus = state.windField || target === "7" || elementalSuperiorityPercent(element, target) > 0 ? criticalBonus : 0;
    const damage = calculateProfileDamage(calculation, id, {
      name: profile.name, actionId: id, characterId: profile.owner, multiplier: profile.multiplier,
      element: "character", hitElementCode: element, attenuationTableId: profile.tableId,
      attenuationConfirmedAt: "2026-12-28",
      attenuation: { id: profile.tableId, name: profile.name, lines: profile.thresholds.map((threshold, i) =>
        ({ threshold, passRate: profile.rates[i] })) },
      source: "キャラ詳細・戦闘開始時の受信データ（2026-12-28）", multiplierStatus: "実機設定・実測要照合",
    }, bonus, "ability", hitCount);
    return { sequence: index + 1, kind: "manual-ability" as const, actorPosition: slot, name: profile.name,
      ...(bonus ? { lbCriticalPercent: bonus } : {}),
      abilityId: id, elementCode: element, hitCount, hitOffset: index, totalHits: profile.elements.length, damage };
  });
  const previousTaken = state.artifactTaken;
  const shortened = finishCast(state, actor, group, profile, { immune });
  const effects: string[] = [];
  const accuracy = characterDebuffAccuracy(actor, state.turn);
  if (anila) {
    warnings.add("森羅万象＋は土・火属性の木人で開幕ダメージを照合。属性防御DOWNの基本成功率は風100%・他85%で、敵の弱体耐性などで変動します。");
    for (const kind of elementDefenseKinds) effects.push(debuffs.applyCharacterDebuff(kind, debuffEffects[kind].baseAccuracy + accuracy,actor.elementCode));
  } else if (state.gale) {
    state.gale.level = id === "220161" ? Math.min(10, state.gale.level + 1) : state.gale.level - 7;
    effects.push("颶風Lv" + state.gale.level);
    if (id === "220181") {
      for (const kind of ["tempestAttack", "tempestDA", "tempestTA", "storm"] as const)
        effects.push(debuffs.applyCharacterDebuff(kind, debuffEffects[kind].baseAccuracy + accuracy,actor.elementCode));
      warnings.add("暴威の嵐は単体通常攻撃のミス率30%として試算。敵の連撃・特殊技・特殊行動は未再現です。");
    }
  }
  if (shortened) effects.push(shortened);
  warnings.add("ダメージアビリティの倍率と減衰は実機設定。LB・指輪・耳飾り・AFのクリティカルは使用ごとに各枠を独立判定する仮定。非確定の武器技巧は未反映です。");
  return [...hits, { sequence: hits.length + 1, kind: "effect" as const, effect: "ability-used" as const,
    ...(state.artifactTaken !== previousTaken ? { grantsArtifactTaken: true } : {}),
    actorPosition: slot, name: effects.join("／"), value: profile.number }];
}
