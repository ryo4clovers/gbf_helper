import { skillHit } from "./skillHit.js";
export { applyChargeSpecialCap } from "./skillHit.js";
import { artifactCriticalRates } from "../../character/characterArtifact.js";
import { ringOfDeathDamagePercent, RING_OF_DEATH_WARNING } from "../../environment/ringOfDeath.js";
import { calculateWeaponOverskills, applyDamageCapPenetration } from "../../weapon/weaponOverskills.js";
import { calculateWeaponSkillCriticalProfile } from "../normal/criticalBodyDamageCalculator.js";
import { z } from "zod";
import { normalAttackCalculationRequestSchema, resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "../normal/normalAttackCalculationRequest.js";
import { prepareNormalAttackActor, selectedCharacter, resolveCharacterArtifact, resolveNormalAttackSupport } from "../../character/characterNormalAttack.js";
import { abilityEnhancements } from "../../character/characterEnhancements.js";
import { resolveCharacterMastery } from "../../character/characterMastery.js";
import { calculateBattleNormalAttackPower } from "../normal/normalAttackPowerCalculator.js";
import { calculateHpDependentAttack } from "../normal/hpDependentAttackCalculator.js";
import { calculateArticleBaseDamage } from "../common/articleBaseDamageCalculator.js";
import { calculateOtherWeaponSkills } from "../../weapon/otherWeaponSkillCalculator.js";
import { calculateNormalAttackSkillFrames } from "../normal/normalAttackSkillFrames.js";
import { resolveBattleDamageEffects } from "../common/battleDamageEffects.js";
import { resolveSummonDamageEffects } from "../../summon/summonDamageEffects.js";
import { sharpChargeCap } from "../../weapon/weaponEventRules.js";
import type { DamageAttenuationProfile } from "../common/damageAttenuationCalculator.js";
import { characterModeAttack, characterLb } from "../../character/characterLimitBonuses.js";
import { elementalSuperiorityPercent } from "../common/baseDamageCalculator.js";

export const automaticAbilityIdSchema = z.enum(["mythical-arms", "mission-chocolate", "scythe-of-execution", "other-self"]);
export type AutomaticAbilityId = z.infer<typeof automaticAbilityIdSchema>;

function attenuation(id: string, thresholds: number[], rates: number[], tableId?: string): DamageAttenuationProfile {
  return { id, name: tableId ? `${id}（実機減衰設定 ${tableId}）` : `${id}（同概算上限のアビリティからの候補）`,
    lines: thresholds.map((threshold, i) => ({ threshold, passRate: rates[i] })) };
}

/** Captured table settings verify only attenuation parameters, not multipliers, modifiers or rounding. */
export const AUTOMATIC_ABILITY_PROFILES = {
  "mythical-arms": { name: "ミソロジックアームズ", multiplier: 1, element: "character", characterId: undefined,
    attenuationTableId: undefined, actionId: undefined,
    attenuation: attenuation("mythical-arms", [100000, 133333, 166666, 333333], [.5, .3, .05, .01]),
    source: "https://gbf.wiki/Lancer_Origin", multiplierStatus: "1倍を仮置き・独立検証が必要" },
  "mission-chocolate": { name: "菓製猛虎", multiplier: 4, element: "character", characterId: "3040512000",
    attenuationTableId: "5000001", actionId: "239421",
    attenuation: attenuation("mission-chocolate", [500000, 600000, 700000, 800000], [.5, .25, .05, .01], "5000001"),
    source: "https://gbf.wiki/Cidala_(Valentine)", multiplierStatus: "二次情報" },
  "scythe-of-execution": { name: "エクスキューショナーズ・サイス＋", multiplier: 8, element: "character", characterId: "3040611000",
    attenuationTableId: "6000001", actionId: "245941",
    attenuation: attenuation("scythe-of-execution", [600000, 700000, 800000, 1000000], [.7, .5, .05, .01], "6000001"),
    source: "https://gbf.wiki/Sariel", multiplierStatus: "二次情報" },
  "other-self": { name: "他化自在", multiplier: 3, element: "destruction", characterId: undefined,
    attenuationTableId: undefined, actionId: undefined,
    attenuation: attenuation("other-self", [300000, 400000, 500000, 1000000], [.7, .5, .05, .01]),
    source: "https://gbf.wiki/Versusia", multiplierStatus: "二次情報" },
} as const;

export const automaticAbilityCalculationRequestSchema = z.object({
  abilityId: automaticAbilityIdSchema,
  calculation: normalAttackCalculationRequestSchema.omit({ random: true, calculationModel: true }),
  criticalDamageBonusPercent: z.number().finite().min(0).max(1000).default(0)
    .describe("この発動に適用するクリティカル倍率加算。未入力は不発条件。通常攻撃の確定クリティカルを流用しない"),
}).strict();

export function calculateAutomaticAbilityDamage(input: unknown) {
  const { abilityId, calculation, criticalDamageBonusPercent } = automaticAbilityCalculationRequestSchema.parse(input);
  return calculateProfileDamage(calculation, abilityId, AUTOMATIC_ABILITY_PROFILES[abilityId], criticalDamageBonusPercent);
}

export interface SkillDamageProfile {
  hitElementCode?: string;
  attenuationConfirmedAt?: string;
  name: string; multiplier: number; element: "character" | "destruction"; characterId: string | undefined;
  attenuationTableId?: string; actionId?: string; attenuation: DamageAttenuationProfile;
  source: string; multiplierStatus: string;
  fixedChargeDamage?: number;
  bladeSwap?: boolean;
}

/** Shared outgoing skill stages; charge attacks deliberately exclude ability-only bonuses. */
export function calculateProfileDamage(input: NormalAttackCalculationRequest, abilityId: string,
  profile: SkillDamageProfile, criticalDamageBonusPercent = 0, kind: "ability" | "charge" | "weapon-ability" = "ability", fixedHitCount?: number) {
  const { request: calculation, calculationInput: original, resolution, weaponEvents } = resolveDamageCalculationRequest(input);
  const charge = kind === "charge";
  const character = selectedCharacter(original);
  if (profile.characterId !== character?.masterId) throw new Error("アビリティと攻撃者が一致しません");
  if (character && (character.level ?? 0) < 80) throw new Error("自動アビリティはキャラクターLv80以上に対応しています");
  const weapon = kind === "weapon-ability";
  const job = original.deck.protagonist.job;
  const lancerBonus = job?.masterId === "190501" && (job.level ?? 0) >= 40;
  const fighterBonus = job?.masterId === "100501" && job.level === 50;
  const fang = abilityId === "beast-fang";
  if (fang && (character || original.deck.protagonist.job?.masterId !== "100501" || original.deck.protagonist.job.level !== 50)) throw new Error("ビーストファングはLv50ファイター・オリジン専用です");
  if (!weapon && !charge && !fang && !character && original.deck.protagonist.elementCode !== "6") throw new Error("自動アビリティ計算は闇属性の主人公に対応しています");
  if (!weapon && !fang && !charge && !character && (original.deck.protagonist.job?.masterId !== "190501" || (original.deck.protagonist.job.level ?? 0) < 40)) {
    throw new Error("主人公の自動アビリティはランサー・オリジンLv40以上に対応しています");
  }
  if (abilityId === "other-self" && !original.deck.summons.some((summon) =>
    summon.masterId === "2040448000" && summon.position === "main" && summon.uncapLevel === 4)) {
    throw new Error("他化自在はメイン4凸ヴェルサシアに対応しています");
  }
  // Impalement reduces enemy defense for damage in general; only the other
  // Executioner effects are normal-attack-only.
  const actor = prepareNormalAttackActor(original);
  const sharpCharge = charge && actor.deck.weaponAssassinPercent;
  // Rhomphaia retains its full 30% on charge attacks, including the party proc.
  if (sharpCharge && actor.deck.weaponAssassinSource !== "1930")
    actor.deck = { ...actor.deck, weaponAssassinPercent: sharpCharge * 2 / 3 };
  const support = resolveNormalAttackSupport(actor);
  const level = character ? 0 : support.mythicalLancerLevel;
  const hitCount = fixedHitCount ?? (charge ? 1 : abilityId === "mythical-arms" ? level : abilityId === "scythe-of-execution" ? 1 : 2);
  if (hitCount < 1) throw new Error("神伝の槍手Lv1以上が必要です");
  const target = actor.battle.enemies[0];
  const base = calculateArticleBaseDamage(actor, calculateBattleNormalAttackPower(actor.deck, actor.battle),
    calculateHpDependentAttack(actor.deck, actor.protagonistCurrentHpPercent ?? 100), profile.element,
    { hitElementCode: profile.hitElementCode,
      modeAttackPercent: charge ? characterModeAttack(character, actor.battleEffects) : 0 });
  const artifact = resolveCharacterArtifact(actor);
  const mastery = resolveCharacterMastery(character, actor.protagonistCurrentHpPercent ?? 100, target.maxHp);
  const weapons = calculateOtherWeaponSkills(actor.deck, target.maxHp, actor.protagonistCurrentHpPercent, original.battleEffects);
  const frames = calculateNormalAttackSkillFrames(actor.deck, target.elementCode);
  const summons = resolveSummonDamageEffects(actor.deck, profile.element === "destruction" ? "5" : target.elementCode,
    target.maxHp, actor.protagonistCurrentHpPercent ?? 100);
  const effects = resolveBattleDamageEffects(actor.battleEffects, character ? 0 : support.supplementalDamage);
  const { awakening, artifactAbilityPercent, artifactCap, artifactSpecialChargeCap, artifactSupplemental, ringCapPercent, ringChargeDamage } =
    abilityEnhancements(character, charge);
  const bonuses = original.abilityDamage!;
  const caLevels = (calculation.deckConfig.protagonist as { otherLimitBonusLevels?: Record<string, number> })?.otherLimitBonusLevels ?? {};
  const caLb = ["21", "35", "41", "91"].reduce((sum, id) => sum + (id === "91" ? [0, 2, 4, 8] : [0, 1, 3, 5])[caLevels[id] ?? 0], 0);
  const jobLevel = job?.level ?? 1;
  const skillJobBonus = job?.masterId === "430301" ? [5, 15].filter(n => jobLevel >= n).length * 15 :
    job?.masterId === "130401" ? [1, 10, 20].filter(n => jobLevel >= n).length * 10 :
    job?.masterId === "170401" ? (jobLevel >= 20 ? 10 : 0) : undefined;
  const jobDamage = character || charge || fang ? 0 : weapon && !lancerBonus ? skillJobBonus ?? 0 : 40;
  const jobCap = character || charge ? 0 : fang || (weapon && fighterBonus) ? 25 : weapon && !lancerBonus ? 0 : 20;
  const oath = !charge && original.battleEffects?.bloodOath;
  const lb = characterLb(character);
  const stacks = charge ? original.battleEffects?.fangStacks ?? 0 : 0;
  const damageContributions = { ...(stacks ? { fang: stacks * 10 } : {}), ...(charge && profile.bladeSwap ? { bladeSwap: 30 } : {}), ...(oath ? { bloodOath: 40 } : {}), account: (charge ? calculation.modifiers.chargeDamagePercent : calculation.modifiers.abilityDamagePercent) ?? 0,
    weapon: charge ? weapons.chargeDamage.effectivePercent : weapons.abilityDamage.effectivePercent,
    artifact: artifactAbilityPercent + (charge ? artifact.actions.chargeDamage : artifact.actions.abilityDamage) + (artifact.allStartBuffs ? (charge ? 20 : 80) : 0), jobLevel: jobDamage,
    limitBonus: character ? (charge ? lb.chargeDamage : lb.abilityDamage) : charge ? caLb : bonuses.limitBonusPercent ?? 0,
    completion: character || charge ? 0 : resolution.protagonistAbilityCompletion.damagePercent,
    ...(charge ? { awakening: awakening.chargeDamagePercent, ringChargeDamage } : {}) };
  const damageUpPercent = Object.values(damageContributions).reduce((sum, value) => sum + value, 0);
  const effectiveMultiplier = charge ? profile.multiplier * (1 + damageUpPercent / 100) : profile.multiplier + damageUpPercent / 100;
  const generalCap = base.deferredCapModifiers.filter((modifier) => modifier.stage === "damage-cap")
    .reduce((sum, modifier) => sum + modifier.amountPercent, 0);
  const weaponCap = (kind: string, cap = 20) => Math.min(cap, (actor.deck.effectiveWeaponSkillEffects ?? [])
    .filter((effect) => effect.kind === kind && (!effect.elementCode || effect.elementCode === actor.deck.protagonist.elementCode))
    .reduce((sum, effect) => sum + effect.effectiveAmountPercent, 0));
  const actorCap = character ? (character.perpetuityRing ? 5 : 0)
    + lb.cap + artifact.startCapPercent : support.damageCapPercent - (original.battleEffects?.damageCapPercent ?? 0);
  // Target-element memorial bonuses use the character's affinity. Crit eligibility uses the hit.
  const actorAdvantageous = profile.element === "destruction" || elementalSuperiorityPercent(actor.deck.protagonist.elementCode, target.elementCode) > 0;
  const advantageous = profile.hitElementCode ? elementalSuperiorityPercent(profile.hitElementCode, target.elementCode) > 0 : actorAdvantageous;
  const canCrit = advantageous || target.elementCode === "7" || original.battleEffects?.piercingSight || original.battleEffects?.lastStorm;
  const ringDamagePercent = ringOfDeathDamagePercent(original.accountBonuses?.modifiers, actor.deck.protagonist.elementCode, target.elementCode);
  const baseAmplificationPercent = ringDamagePercent + (calculation.modifiers.damageDealtPercent ?? 0) + (actorAdvantageous ? calculation.modifiers.targetElementDamagePercent ?? 0 : 0)
    + (charge ? 0 : weapons.specialAbilityDamageDealt.effectivePercent) + weapons.damageDealt.effectivePercent + summons.amplificationPercent + artifact.fullHpAmplificationPercent
    + Math.max(artifact.entryAmplification, artifact.ability.amplificationPercent)
    + (advantageous ? frames.elementalSuperiority.effectivePercent : 0) + (frames.neutralFoe?.effectivePercent ?? 0) + level * 2;
  const selectedSupplemental = weaponEvents.reduce((sum, event) => {
    const values = event.values;
    if (event.skillId === "1275" && !charge) return sum + Number(values.abilitySupplemental ?? 0);
    if (event.skillId === "2654" && values.anklet === (charge ? "神奥" : "神技")) return sum + Number(values.separateSupplemental);
    return sum;
  }, 0);
  const standardSupplemental = Math.max(mastery.supplementalDamage, artifact.chargeSpentSupplemental, artifact.actions.supplemental);
  const artifactStackSupplemental = charge ? 0 : artifact.ability.supplemental;
  const baseSupplementalDamage = artifactStackSupplemental + (charge ? lb.chargeSupplemental : lb.abilitySupplemental)
    + selectedSupplemental + artifactSupplemental + weapons.supplementalDamage.effectiveAmount + (charge ? weapons.chargeSupplementalDamage.effectiveAmount : weapons.abilitySupplementalDamage.effectiveAmount)
    + effects.supportSkillSupplementalDamage + effects.enemySupplementalDamage + summons.supplementalDamage + standardSupplemental;
  criticalDamageBonusPercent += canCrit ? original.battleEffects?.criticalDamageBonusPercent ?? 0 : 0;
  const criticalProfile = calculateWeaponSkillCriticalProfile(weaponCap("critical-rate-up", Infinity));
  // Fang's six 101.4% observations match +50%. Keep this provisional exception scoped
  // to Fang: the exact low-surplus activation boundary is not independently measured.
  const weaponCritical = fang && criticalProfile.overcriticalRatePercent > 0 && criticalProfile.overcriticalRatePercent < 2
    ? { ...criticalProfile, overcriticalDamageDisplayPercent: 0, criticalDamageBonusPercent: 50, criticalDamageMultiplier: 1.5 }
    : criticalProfile;
  // Only guaranteed weapon criticals can be selected without a separate random branch.
  if (canCrit && weaponCritical.effectiveRatePercent === 100) criticalDamageBonusPercent += weaponCritical.criticalDamageBonusPercent;
  const afRates = canCrit ? artifactCriticalRates(character) : [];
  const criticalHit = criticalDamageBonusPercent > 0 ? weapons.criticalHit : undefined;
  const characterAbilityCap = charge ? 0 : lb.abilityCap;
  const artifactCapTrade = charge ? artifact.capTrade.charge : artifact.capTrade.ability;
  const artifactActionCap = artifact.actions.cap + (charge ? artifact.actions.chargeCap : artifact.actions.abilityCap);
  const capContributions = {
    ...(artifactActionCap ? { artifactActionCap } : {}),
    ...(artifact.ability.capPercent ? { artifactStackCap: artifact.ability.capPercent } : {}),
    ...(artifact.delayedCapPercent ? { artifactDelayedCap: artifact.delayedCapPercent } : {}),
    ...(artifactCapTrade ? { artifactCapTrade } : {}),
    ...(artifactCap ? { artifactCap } : {}),
    ...(oath ? { bloodOath: 20 } : {}),
    ...(weapons.arcarumDamageCap.effectivePercent ? { arcarumCap: weapons.arcarumDamageCap.effectivePercent } : {}),
    ...(characterAbilityCap ? { characterAbilityCap } : {}),
    ...(criticalDamageBonusPercent > 0 && support.wind?.criticalCap ? { windCriticalCap: support.wind.criticalCap } : {}),
    ...(criticalDamageBonusPercent > 0 && artifact.criticalCapPercent ? { artifactCriticalCap: artifact.criticalCapPercent } : {}),
    ...(criticalHit?.damageCap ? { weaponCriticalCap: criticalHit.damageCap.effectivePercent } : {}),
    generalCap, battleBuffCap: original.battleEffects?.damageCapPercent ?? 0, weaponGeneralCap: weaponCap("normal-frame-damage-cap-up"),
    ...(charge && profile.bladeSwap ? { bladeSwap: 15 } : {}),
    ...(stacks ? { fang: stacks * 5 } : {}),
    awakeningChargeCap: charge ? awakening.chargeCapPercent : 0,
    weaponChargeCap: charge ? weapons.chargeDamageCap.effectivePercent : 0,
    weaponSpecialChargeCap: charge ? weaponCap("special-charge-damage-cap-up", 30) : 0,
    weaponSpecialGeneralCap: weaponCap("special-frame-damage-cap-up"), weaponAbilityCap: charge ? 0 : weapons.abilityDamageCap.effectivePercent,
    weaponSpecialAbilityCap: charge ? 0 : weapons.specialAbilityDamageCap.effectivePercent, actorCap, summonCap: summons.capPercent,
    ringCap: ringCapPercent, jobLevelCap: jobCap, accountAbilityCap: (charge ? calculation.modifiers.chargeDamageCapPercent : calculation.modifiers.abilityDamageCapPercent) ?? 0,
    limitBonusCap: charge ? lb.chargeCap : bonuses.limitBonusDamageCapUpPercent ?? 0,
    completionCap: character || charge ? 0 : resolution.protagonistAbilityCompletion.capPercent };
  const capPercent = Object.values(capContributions).reduce((sum, value) => sum + value, 0);
  const authority = !charge && calculation.weaponSkillState?.authority && actor.deck.protagonist.elementCode === "5"
    && resolution.deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "3015" && e.kind === "weapon-event");
  const keen = criticalDamageBonusPercent > 0
    ? Math.max(0, (original.battleEffects?.criticalSupplementalDamage ?? 0) - standardSupplemental) : 0;
  const supplementalDamage = baseSupplementalDamage + (criticalHit?.supplementalDamage ?? 0) + keen + (authority ? 30000 : 0);
  const amplificationPercent = baseAmplificationPercent + (criticalHit?.damageDealt.effectivePercent ?? 0);
  const weaponOverskills = calculateWeaponOverskills(actor.deck, actor.battle.turn, actor.protagonistCurrentHpPercent, original.battleEffects);
  const attenuationProfile = applyDamageCapPenetration(sharpCharge ? { ...profile.attenuation,
    lines: profile.attenuation.lines.map(line => ({ ...line, threshold: line.threshold + sharpChargeCap })) }
    : profile.attenuation, weaponOverskills.damageCapPenetrationPercent);
  const fixedChargeDamage = charge ? profile.fixedChargeDamage ?? 0 : 0;
  // One Destroyer per grid. Share the parent's roll and do not reapply CA boosts or supplements.
  const pursuit = charge && actor.deck.effectiveWeaponSkillEffects?.find(effect =>
    effect.kind === "destruction-charge-pursuit" && effect.elementCode === actor.deck.protagonist.elementCode);
  const pursuitDamage = (damage: number) => pursuit ? Math.floor(damage * pursuit.effectiveAmountPercent / 100) : 0;
  const specialChargeCapPercent = lb.specialChargeCap + artifactSpecialChargeCap;
  const specialCap = charge ? calculation.enemy.specialDamageCap ?? (character
    ? (/^(?:\d+HELL木人|エクストリーム・木人＋)$/.test(calculation.enemy.name ?? "") ? 6600000 : 13100000)
    : undefined) : undefined;
  const stages = {
    commonPreAbilityDamage: base.articleTrace!.prePostCapDamage, effectiveMultiplier, fixedChargeDamage,
    capPercent, attenuation: attenuationProfile, supplementalDamage, amplificationPercent,
    enemyDamageTakenAmplificationPercent: effects.enemyDamageTakenAmplificationPercent,
    ...(specialCap ? { specialCap, specialChargeCapPercent } : {}),
  };
  const predictions = Array.from({ length: 101 }, (_, index) => {
    const randomMultiplier = (950 + index) / 1000;
    const damage = skillHit(stages, randomMultiplier, criticalDamageBonusPercent);
    return { randomMultiplier, damage, ...(authority ? { abilityEchoDamage: Math.floor(damage / 10) } : {}), ...(pursuit ? { destructionChargePursuitDamage: pursuitDamage(damage) } : {}) };
  });
  const minimum = predictions[0].damage, maximum = predictions[100].damage;
  return {
    schemaVersion: 1 as const, verificationStatus: "下書き" as const, modelVersion: "automatic-ability-candidate-v4", abilityId, abilityName: profile.name, hitCount,
    element: profile.element, criticalDamageBonusPercent,
    perHit: { minimum, maximum, mean: predictions.reduce((sum, p) => sum + p.damage, 0) / predictions.length },
    total: { minimum: (minimum + pursuitDamage(minimum) + (predictions[0].abilityEchoDamage ?? 0)) * hitCount,
      maximum: (maximum + pursuitDamage(maximum) + (predictions[100].abilityEchoDamage ?? 0)) * hitCount },
    ...(pursuit ? { destructionChargePursuit: {
      effect: pursuit, element: "destruction" as const, minimum: pursuitDamage(minimum), maximum: pursuitDamage(maximum),
    } } : {}),
    predictions,
    trace: { ...stages, intrinsicMultiplier: profile.multiplier,
      ...(artifact.chargeSpentSupplemental ? { artifactChargeSupplemental: artifact.chargeSpentSupplemental } : {}),
      ...(artifactStackSupplemental ? { artifactStackSupplemental } : {}),
      ...(afRates.length ? { artifactCriticalRates: afRates } : {}),
      ...(specialCap && artifactSpecialChargeCap ? { artifactSpecialChargeCap } : {}),
      damageUpPercent, damageContributions, capContributions, thresholdRounding: "ceil-increase" as const,
      weaponOverskills, weaponCritical, advantageous, ringCapPercent, artifactAbilityPercent, level },
    attenuationEvidence: profile.attenuationTableId ? {
      status: "実機設定確認" as const, tableId: profile.attenuationTableId, actionId: profile.actionId,
      confirmedAt: profile.attenuationConfirmedAt ?? "2026-10-04", source: "ユーザー提供キャラ詳細のdamage_limit_type・damage_limit1〜4・damage_deduction1〜4を照合",
    } : { status: "候補" as const, source: "同概算上限の別アビリティからの候補。対象自身の実機減衰設定は未確認" },
    deckResolutionIssues: resolution.issues,
    issues: [profile.attenuationTableId
      ? "減衰ID・4ライン・通過率はキャラ詳細の実機設定を確認済み。倍率・編成補正・境界実測・丸めは未検証"
      : "減衰ラインは同概算上限の別アビリティからの候補で、対象ごとの実機検証が必要",
      ...(pursuit ? ["破壊属性奥義追撃は奥義本体の最終値に対する割合で計算。小数点以下の切り捨ては暫定"] : []),
      "上限増加分の切り上げはイルザ2アビ・奥義と主人公奥義の照合で支持。対象・編成ごとの倍率・補正範囲・丸めは引き続き要検証",
      "減衰→被ダメージUP→固定加算→与ダメージ増幅→切り上げの順は下書き。通常専用補正は適用しない",
      "有利属性の武器技巧100%以上は自動適用。100%未満の武器技巧抽選は未接続。キャラ強化のクリティカルは戦闘の行動ごとに判定。追加のバフクリティカルは入力条件",
      character ? "キャラ本人の対応するLBを反映。主人公のジョブ補正とLBは除外。" :
      weapon && !lancerBonus && !fighterBonus ? (skillJobBonus === undefined
        ? "このジョブ・Lvのアビリティ補正は未反映" : "ジョブLvのアビダメ補正を適用。マスターLv・ジョブ固有の補正は一部未対応") :
      fang || (weapon && fighterBonus) ? "オリジンファイターLv50のアビ倍率補正0%・全上限25%を接続（二次情報）。他Lvは要検証" : "主人公のジョブLv補正40%/20%・LB・選択済みジョブのコンプリート補正は主人公だけに自動加算（二次情報）",
      ...(!character && !resolution.protagonistAbilityCompletion.specified
        ? ["completedJobIds未入力のためアビリティのコンプリート補正は未反映（全取得を仮定しない）"] : []),
      ...(ringDamagePercent ? [RING_OF_DEATH_WARNING] : []),
      ...(abilityId === "mythical-arms" ? [profile.multiplierStatus] : []),
      ...(summons.enemyHpCapUnresolved || mastery.enemyHpCapUnresolved || (target.maxHp === undefined &&
        (weapons.supplementalDamage.effectiveAmount || criticalHit?.supplementalDamage || (charge ? weapons.chargeSupplementalDamage : weapons.abilitySupplementalDamage).effectiveAmount)) ? ["敵最大HP未入力のためHP依存の固定与ダメージは上限値で計算"] : []),
      ...artifact.unsupportedSkills.map((id) => `未接続アーティファクト: ${id}`),
      ...mastery.unsupportedBonuses.map((id) => `未接続強化: ${id}`)],
    sources: [profile.source,
      ...(profile.attenuationTableId ? ["https://gbf.wiki/User:Cajunwildcat/Skill_Attenuation"] : []),
      "https://kikumarogaming.com/granbluefantasy-damegecaplist/", "https://gbf.wiki/Damage_Formula/Detailed_Damage_Formula"],
  };
}
