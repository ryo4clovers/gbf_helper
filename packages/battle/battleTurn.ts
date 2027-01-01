import { chipCount, units, companionAction, maneuvers } from "@gbf/calculator/protagonist/mechanic.js";
import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
import { quirkPartySchema, quirkStats, malletEffects } from "./quirkTriggers.js";
import { artifactConditionsSchema } from "./artifactTriggers.js";
import { advanceEnemyCt, drainEnemyCt, hasJobCtAction } from "./enemyCt.js";
import { weaponHealing } from "@gbf/calculator/weapon/weaponRecovery.js";
import { mysticStart } from "@gbf/calculator/protagonist/mystic.js";
import { healAllWeapon, jobHealing, periodicHealing } from "./jobHealing.js";
import { crestPackets, quirkHit } from "./quirkDamage.js";
import { actionProgressFor, finishActions, type ActionRules } from "@gbf/calculator/character/artifactActions.js";
import { ilsaCategories, recordCharacterCast } from "./characterAbility.js";
import { lightningKinds, rhythmKinds, repeatingDebuffs, applyIntrinsicEnemyDebuffs, applySharedEnemyDebuffs, debuffRoll, enemyAttackDown, putDebuff, resolveEnemyDebuffs } from "./battleDebuffs.js";
import { artifactBattleEffects, artifactCriticalRates, artifactValue } from "@gbf/calculator/character/characterArtifact.js";
import { masteryCriticalRates } from "@gbf/calculator/character/characterMastery.js";
import { characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { partyChargeGains, passiveChargeModifiers } from "./partyCharge.js";
import { otherLimitBonusTotal } from "@gbf/calculator/protagonist/protagonistLimitBonusCatalog.js";
import { elapsedAtStart } from "./battleTime.js";
import { resolveRingOfDeathSettings, RING_OF_DEATH_WARNING } from "@gbf/calculator/environment/ringOfDeath.js";
import { normalSkills, endSkills, weaponAbilities } from "./weaponAutomaticAbilities.js";
import { bountyWeapon, rollBounty } from "./bounty.js";
import { berserkerFang, castWeaponAbility, countSurplus } from "./weaponAbilityCasts.js";
import { hasRevive, swapAbilities, type Exchange } from "./partyRotation.js";
import { jobFollowUp } from "./jobDamageProfiles.js";
import { prepareMana, applyManaBonus, manaBonus, manaDamage, countDelta, shortenWizardStandby } from "./manatura.js";
import { haloKinds } from "./battleDebuffs.js";
import { panaceaAura } from "@gbf/calculator/protagonist/panacea.js";
import { planDebuffs, debuffSettingsSchema } from "./weaponDebuffs.js";
import { consumeSharp, prepareAssassin } from "./weaponAssassin.js";
import { characterWeaponTraits } from "@gbf/calculator/character/characterCombatProfiles.js";
import { characterStatProfile } from "@gbf/calculator/character/characterCatalogView.js";
import { secretGearWeapon } from "@gbf/calculator/protagonist/abilityCommands.js";
import { isFreikugel, fixedMainSkill, forgedWeapon, emblemMainSkill, isWasserspeier, boutSkills, classFiveMainSkill, enablesFatedChain, ensembleCost, jobCategories, spiritSeals, weaponAbilityActions } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { countActiveBuffs, crestByElement, checkCrestLimit, prepareAllyBuffs, hasOath, rhomphaiaEffects, grantPartyProtection, spartanRates } from "./weaponBuffs.js";
import { ATHENA, THE_SUN, TRIPLE_ZERO, summonReady, sunPositions, tripleZeroMain } from "./summonCalls.js";
import { activeStats, wrestlerOpening, jobGaugeBoost, applyStats, braveSoulPercent, gainDance, gainDancerStack, grantFeedback, grantFever, grantStats, multiattackBuffs, shorted, sumoRateBase, forestStacks, spearHpBonus } from "./statBuffs.js";
import { planWeaponBattle } from "./weaponBattlePlan.js";
import { protagonistChargeLimit } from "./turnSpending.js";
import { addWeaponStacks, countWeaponAbilityHits } from "@gbf/calculator/weapon/weaponEventRules.js";
import { z } from "zod";
import { calculateChainBurst } from "@gbf/calculator/damage/common/chainBurst.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import { activeChargeWeapon, boundlessBlade, calculateWeaponChargeDamage } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { planIncomingAttack, reactionSettingsSchema } from "./incomingAttack.js";
import { battleActionStateSchema, generateBattleActions, supportsFrontAction } from "./battleActionGenerator.js";
import { applyTrialRestrictions, calculateNormalAttackFromRequest, resolveDamageCalculationRequest, normalAttackCalculationRequestSchema, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { applyIlsaBuff, castIlsaAbility, initialIlsaState, ilsaOnAllyDefeat, ILSA_ID } from "@gbf/calculator/character/ilsaBattleState.js";
import { GRIMNIR, windActors } from "@gbf/calculator/character/windSupport.js";
import { characterMultiattackRates } from "@gbf/calculator/character/characterMultiattack.js";
import { activeExtinctionCrest } from "@gbf/calculator/environment/memorialItemConfig.js";
import { isWindBuff, windAbilities } from "@gbf/calculator/character/windAbilities.js";
import { castWindBuff, castWindDamage, rollCharacterCritical } from "./windAbilityCasts.js";
import { calculateWindCharge } from "@gbf/calculator/character/windCharge.js";
import { calculateIlsaDamage } from "@gbf/calculator/character/ilsaDamage.js";
import { resolveCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckResolver.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { matchesWeaponSkillActor } from "@gbf/calculator/weapon/weaponSkillTarget.js";
import { dualBlades, weaponMastery } from "@gbf/calculator/protagonist/weaponMastery.js";
import { hasTrample, resolveProtagonistNormalAttackSupport } from "@gbf/calculator/protagonist/protagonistNormalAttackSupport.js";
import { calculateAutomaticAbilityDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { FIGHTER_ORIGIN_ID, FIGHTER_ORIGIN_UNRESOLVED, fighterOriginStateSchema, fighterLoadoutSchema } from "@gbf/calculator/protagonist/fighterOriginState.js";
import { configureFighterAbilities, castFighterAbility, FIGHTER_ABILITY_WARNING } from "@gbf/calculator/protagonist/fighterOriginAbilities.js";
import { fireRounds, shotGroups } from "./bulletMagazine.js";
import { chargeGain, resolveWeaponAttackSequence } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { resolveFighterOriginIncoming } from "@gbf/calculator/protagonist/fighterOriginReactions.js";
import { fighterLoadoutFromDeck, validateOriginLevels } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { applyBeastFangCap, BEAST_FANG_WARNING } from "@gbf/calculator/damage/ability/beastFangDamage.js";

const rates = z.object({ doubleAttackRatePercent: z.number().min(0).max(100), tripleAttackRatePercent: z.number().min(0).max(100) }).strict();
export const battleTurnRequestSchema = z.object({
  calculation: normalAttackCalculationRequestSchema,
  state: battleActionStateSchema.optional(),
  quirks: quirkPartySchema.optional(),
  artifactConditions: artifactConditionsSchema.optional(),
  debuffSettings: debuffSettingsSchema.optional(),
  reactionSettings: reactionSettingsSchema.optional(),
  enemyBuffCount: z.number().int().min(0).max(999).optional(),
  breakStatusCount: z.number().int().min(0).max(4).optional(),
  action: z.discriminatedUnion("kind", [z.object({ kind: z.literal("ilsa-ability"), characterSlot: z.number().int().min(1).max(5),
    ability: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict(),
    z.object({ kind: z.literal("wind-ability"), characterSlot: z.number().int().min(1).max(5),
      abilityId: z.enum(["espoir", "222311", "222331", "222341", "220161", "220181", "220191", "225941", "225961", "225971"]),
      targetSlot: z.number().int().min(0).max(5).optional() }).strict(),
    z.object({ kind: z.literal("fated-chain") }).strict(),
    z.object({ kind: z.literal("summon"), slot: z.string().regex(/^(support|deck:(main|grid):\d+)$/) }).strict(),
    z.object({ kind: z.literal("weapon-ability"), command: z.string().min(1).max(20).optional(), abilityId: z.string().min(1).max(72),
      exchange: z.tuple([z.number().int().min(0).max(5), z.number().int().min(0).max(5)]).optional(),
      characterSlot: z.number().int().min(0).max(5).optional() }).strict(),
    z.object({ kind: z.literal("fighter-ability"), ability: z.enum(["weapon-burst", "beast-fang", "ulfhedinn", "unlimited-boost"]) }).strict()]).optional(),
  fighterLoadout: fighterLoadoutSchema.optional(),
  ilsaChargeEnabled: z.boolean().default(false),
  protagonistMaxHp: z.number().int().positive().optional(),
  protagonistCharge: z.object({ sealed: z.boolean().optional(), enabled: z.boolean(), gauge: z.number().finite().min(0).max(200) }).strict().optional(),
  protagonistIncoming: z.object({
    hpBefore: z.number().finite().nonnegative(), hpAfter: z.number().finite().nonnegative(), maxHp: z.number().finite().positive(),
    incomingChargeGain: z.number().finite().min(0).max(100).optional(),
    barrier: z.object({ before: z.number().int().nonnegative(), absorbed: z.number().int().nonnegative(),
      after: z.number().int().nonnegative() }).strict().refine(v => v.absorbed <= v.before && v.after === v.before - v.absorbed,
      { message: "バリアの吸収前・吸収量・残量が一致しません" }).optional(),
  }).strict().optional().describe("主人公への1hitの実HP変化（バリア後）。オリファイ限定。被弾ゲージは明示量のみ、カウンターは行動/+5のみでダメージ未接続。有効バリアのある状態へAPI単独適用する場合はbarrierの明示観測が必要"),
  // Whether cleansing one removable effect also clears the actor's debuffed condition.
  openingPotionGauge: z.number().int().min(0).max(100).optional(),
  frontOrder: z.array(z.number().int().min(0).max(5)).min(1).max(4).optional(),
  revivableReserve: z.number().int().min(1).max(5).optional(),
  cleanseTargets: z.array(z.object({ slot: z.number().int().min(1).max(5), last: z.boolean() }).strict()).max(4).optional(),
  spartanTarget: z.object({ last: z.boolean(), abyss: z.boolean() }).strict().optional(),
  debuffedSlots: z.array(z.number().int().min(0).max(5)).max(4).optional(),
  trainingDebuffs: z.array(z.object({
    slot: z.number().int().min(0).max(5), status: z.enum(["1111","1032"]), latest: z.boolean(),
  }).strict()).max(4).optional(),
  defeatedPositions: z.array(z.number().int().min(0).max(5)).max(5).optional(),
  mode: z.enum(["normal", "downside", "upside"]),
  secondsPerTurn: z.number().finite().positive().max(3600),
  characters: z.array(z.object({
    characterSlot: z.number().int().min(1).max(5),
    currentHpPercent: z.number().finite().min(0).max(100),
    buffCount: z.number().int().nonnegative().optional(),
    waterDamageCut: z.boolean().optional(),
    divinity: z.boolean().optional(),
    activeWeaponSkillTypeCount: z.number().int().nonnegative().optional(),
    chargeSealed: z.boolean().optional(),
    chargeGauge: z.number().finite().min(0).max(100).optional(),
    rates: rates.optional(),
    artifactEntry: z.boolean().optional(),
    chargeSpentLastTurn: normalAttackCalculationRequestSchema.shape.attacker.unwrap().shape.chargeSpentLastTurn,
    artifactStartBuffs: normalAttackCalculationRequestSchema.shape.attacker.unwrap().shape.artifactStartBuffs,
  }).strict()).max(4),
}).strict();

// Insignias combine into one hit per ally, even across normal, positional and Omega variants.
const insigniaSkillIds = new Set(["494", "770", "1128", "1947", "2519"]);

// Use resolved elements. Current HP and remaining barriers are known only after retaliation.
export function resolveTurnEndHpDamage(deck: DeckSnapshot, defeated: number[]) {
  const effects = deck.effectiveWeaponSkillEffects?.filter(effect => effect.kind === "turn-end-hp-damage");
  if (!effects?.length) return [];
  const party = [
    { slot: 0, actor: deck.protagonist },
    ...deck.characters.filter(c => c.position === "front").map(c => ({ slot: c.slot, actor: characterWeaponActor(c, deck) })),
  ];
  return party.flatMap(({ slot, actor }) => {
    if (defeated.includes(slot)) return [];
    // Add copies before rounding and absorbing a single hit with the remaining shield.
    const hits = new Map<string, { sources: Map<string, string>; percent: number }>();
    for (const effect of effects) {
      if (actor.elementCode !== effect.elementCode || !matchesWeaponSkillActor(actor, effect)) continue;
      const skillId = effect.sourceSkillId;
      const key = insigniaSkillIds.has(skillId) ? "insignia" : skillId;
      const loss = hits.get(key) ?? { sources: new Map<string, string>(), percent: 0 };
      loss.sources.set(skillId, effect.sourceSkillName);
      loss.percent += effect.effectiveAmountPercent;
      hits.set(key, loss);
    }
    return [...hits.values()].map(({ sources, percent }) => {
      const skillIds = [...sources.keys()];
      return { slot, ...(skillIds.length === 1 ? { skillId: skillIds[0] } : { skillIds }),
        name: [...sources.values()].join("・"), percent };
    });
  });
}

// The browser requests this roll only when the turn-end HP check succeeds.
export function resolveThermopylae(input: unknown) {
  const request = normalAttackCalculationRequestSchema.parse(input);
  if (request.attacker || !parseCalculatorDeckConfig(request.deckConfig).protagonist.abilityIds?.includes("202531"))
    throw new Error("テルモピュライを設定した主人公が必要です");
  return jobFollowUp(request, "thermopylae");
}

/** The same composition rules drive batch diagnostics and the interactive battle.
 * The caller owns HP and applies packets sequentially; this function never reads battle captures.
 */
export function calculateBattleTurn(input: unknown, random: () => number = Math.random) {
  const request = battleTurnRequestSchema.parse(input);
  applyTrialRestrictions(request.calculation);
  if (request.protagonistIncoming && (request.action || !request.protagonistCharge)) throw new Error("被弾反応は攻撃ターンと主人公ゲージ設定が必要です");
  if (new Set(request.characters.map((entry) => entry.characterSlot)).size !== request.characters.length) throw new Error("前衛の設定枠が重複しています");
  if ((request.state?.turn ?? 1) > 100) throw new Error("現在のシミュレーションは100ターンまでです");
  const normals: { result: ReturnType<typeof calculateNormalAttackFromRequest>["result"]; lbCriticalPercent: number; jobCritical: number }[] = [];
  const warnings = new Set<string>([
    "下書き：自動アビリティは実測未一致の候補値。武器技巧100%以上・イルザ1アビは適用。総ダメージも参考値です。",
    "手動アビリティは対応する主人公アビ、浴衣イルザ、水着アニラ、バレグリームニル、リミナルメア、風レナ3アビとLv50オリファイに対応。召喚はアテナのカットとザ・サンの再攻撃に対応。無窮の蒼剣の倍率・減衰と劇毒の継続ダメージは暫定です。",
  ]);
  const protagonistConfig = parseCalculatorDeckConfig(request.calculation.deckConfig).protagonist;
  if ((request.protagonistCharge?.gauge ?? 0) > protagonistChargeLimit(protagonistConfig.jobId))
    throw new Error("主人公の奥義ゲージがジョブの上限を超えています");
  const ring = resolveRingOfDeathSettings(protagonistConfig.memorialItems, request.calculation.modifiers);
  if (ring.hpEnabled || ring.damageEnabled) warnings.add(RING_OF_DEATH_WARNING);
  const resolution = request.calculation.supportSummon
    ? resolveDamageCalculationRequest({ ...request.calculation, weaponSkillState: undefined }).resolution
    : resolveCalculatorDeckConfig(request.calculation.deckConfig);
  const deck = resolution.deck;
  const frontSlots = deck.characters.filter(c => c.position === "front").map(c => c.slot);
  if (request.frontOrder) {
    const order = new Set(request.frontOrder);
    if ((!hasRevive(protagonistConfig) && !protagonistConfig.abilityIds?.some(id => swapAbilities.some(a => a === id))) ||
        order.size !== request.frontOrder.length || order.size !== frontSlots.length + Number(order.has(0)) ||
        !frontSlots.every(slot => order.has(slot)) || (!order.has(0) && !request.defeatedPositions?.includes(0)))
      throw new Error("交代後の前衛順が不正です");
  } else if (frontSlots.length > 3 || frontSlots.some(s => s > 3)) throw new Error("前衛の設定枠が不正です");
  const ilsaCharacter = deck.characters.find((entry) => entry.position === "front" && entry.masterId === ILSA_ID);
  const initial = { turn: 1, protagonistHitCount: 0,
    mythicalLancerLevel: resolveProtagonistNormalAttackSupport(deck).initialMythicalLancerLevel,
    otherSelfReady: false, chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0 };
  const state = structuredClone(request.state ?? initial) as import("./battleActionGenerator.js").BattleActionState;
  const mainWeapon = deck.weapons.find(w => w.position === "main");
  const garrote = protagonistConfig.jobId === "260301" && secretGearWeapon(mainWeapon?.masterId) === "garrote"
    ? mainWeapon?.emblem : undefined;
  const emblemSkill = emblemMainSkill(protagonistConfig.jobId, mainWeapon?.masterId);
  const fixedSkill = fixedMainSkill(protagonistConfig.jobId, mainWeapon?.masterId);
  if (fixedSkill) warnings.add("クラスIVの固定スキル型英雄武器は5凸奥義5.5倍、固定4000・追加効果は公開資料を基に試算します。");
  const freikugel = isFreikugel(mainWeapon?.masterId) ? (mainWeapon?.level ?? 0) : 0;
  const forged = forgedWeapon(mainWeapon?.masterId);
  const proximo = forged?.family === "proximo" && forged.stage !== "replica" &&
    ["300201","300301"].includes(protagonistConfig.jobId ?? "");
  if (emblemSkill) warnings.add(emblemSkill === "originalSin"
    ? "カオスクリエイターのエンブレム効果と奥義連撃率は公開資料に基づく暫定値です。"
    : emblemSkill === "pilgrimage" ? "聖者の行進はヒールオールIII・III＋の回復力と上限に各20ポイント加算。復活・エンブレム・活性は暫定です。"
    : emblemSkill === "broom" ? "ルナティックブルームのMP回復とエンブレムは暫定。天聖は主人公が対象の対応済みの味方の強化・回復アビリティで判定します。"
    : emblemSkill === "tetra" ? "テトラストリーマのターン末付与は6属性から1回抽選。天聖は1個につきDA・TA各10%と仮定。奥義追加ダメージの減衰は暫定です。"
    : emblemSkill === "barrage" ? "ベルセルク・オクスはバーストIIIで奥義ダメージと上限各10%（1T）を追加。ML30と加算し、魔獄はゲージ0でもレイジIVを使えると仮定。"
    : emblemSkill === "demonic" ? "デモンズシャフトの追撃・奥義強化・バウンスの弱体成功率は公開資料に基づく暫定値です。"
    : emblemSkill === "storyteller" ? "浄瑠璃の英勇はOD削りとブレイク時攻撃各20%。天聖の全体化は木人1体、魔獄は通常攻撃1行動ごとに20%と仮定します。"
    : emblemSkill === "belt" ? "チャンピオンベルトは攻撃対象が単体の時にかばう。天聖の持続は高揚と同じ3T、奥義反撃とナイフハンドは後発優先と仮定します。"
    : emblemSkill === "xiphos" ? "サイフォスは単体対象に30%でかばう、ガッツ1回。魔獄のバリアは指定先に付与と仮定（主人公説あり）。"
    : emblemSkill === "chanteuse" ? "シャンゼリゼの再生と弱体無効は暫定。魔獄は睡眠中の敵に先頭の通常攻撃1行動だけ追撃と仮定します。"
    : emblemSkill === "maverick" ? "メースは通常攻撃1打ごと、奥義、敵の攻撃対象になったとき（回避含む）にゲージ＋5。多段被弾は1回と仮定。"
    : emblemSkill === "syringe" ? "マッドネスシリンジはポーション使用対象を強化。魔獄は主人公の回復アビリティが対象。アンデッドは未対応です。"
    : emblemSkill === "rudolfina" ? "ルドルフィーナの回避率UP強化量は未確認。魔獄はステップの後に4回、追撃は同枠最大として試算します。"
    : emblemSkill === "helmholtz" ? "ヘルムホルツのハイテンションはターン末にテンションを1段階上げる仮定。追撃は同枠最大、天聖は被ダメージ由来のゲージにのみ反映します。"
    : emblemSkill === "johnDoe" ? "ジョン・ドゥの魔獄はリロード前の残弾×5%、天聖は被ダメージなしで4回（減衰は暫定）です。"
    : emblemSkill === "kaneshige" ? "無銘金重の魔獄は全体ゲージ＋10%の後に付与（初回と連続奥義で確認）。英勇とオメガのCB上限枠の競合は未判定です。"
    : "ヘルムヴィーゲの槍斧両効果・天聖・魔獄は暫定。英勇の連撃率は未計算です。");
  const heroSkill = classFiveMainSkill(protagonistConfig.jobId, mainWeapon?.masterId);
  const awakenedSkill = mainWeapon?.uncapLevel === 5 && mainWeapon.level === 200 && (mainWeapon.awakening?.level ?? 0) >= 15 ? heroSkill : undefined;
  const norden = heroSkill === "norden";
  const mastery = weaponMastery(deck);
  const mailBreak = dualBlades(deck) === "300301";
  const mailBreakChance = request.reactionSettings?.mailBreakChance;
  if (mailBreak && mailBreakChance === undefined)
    warnings.add("メイルブレイクは発動率未確認のため、戦闘条件で指定した場合のみ抽選します。");
  const initialBladeEnergy = state.weaponCasts?.bladeEnergy;
  const kingReserve = protagonistConfig.jobId === "140401" && request.frontOrder && !request.frontOrder.includes(0) && state.turn % 3 === 0;
  const diadem = heroSkill === "diadem" && deck.weapons.some(w => w.position === "grid" && w.slot === 2 &&
    w.weaponKindCode === "6" && w.elementCode === deck.protagonist.elementCode);
  const initialBounty = request.calculation.battleEffects?.enemyBountyLevel ?? 0;
  let bountyLevel = initialBounty;
  const initialSurplus = state.weaponCasts?.surplus;
  const weaponBountyRolls = new Map<number, number>();
  function gainWeaponBounty(successes: number) {
    countSurplus(state.weaponCasts ??= { readyOnTurn: {} }, bountyLevel, successes);
    const gain = Math.max(0, Math.min(successes, 9 - bountyLevel));
    bountyLevel += gain;
    return gain;
  }
  const rangerLevel = protagonistConfig.jobId === "170501" ? protagonistConfig.jobLevel ?? 1 : 0;
  if (rangerLevel) (state.weaponCasts ??= { readyOnTurn: {} }).ranger ??= {
    standby: 31, hits: 0, reset: false, criticals: 0, element: deck.protagonist.elementCode ?? "",
  };
  const banahogg = norden && protagonistConfig.abilityIds?.includes("201661");
  if (banahogg) (state.weaponCasts ??= { readyOnTurn: {} }).nordenHits ??= 0;
  const hasFC = ["180401","260201","260301","460301"].includes(protagonistConfig.jobId ?? "") || protagonistConfig.abilityIds?.some(enablesFatedChain);
  if (hasFC && state.weaponCasts?.fatalGauge === undefined)
    (state.weaponCasts ??= { readyOnTurn: {} }).fatalGauge = !request.state ? request.openingPotionGauge ?? 0 : 0;
  checkCrestLimit(state, deck);
  const quirk = (slot: number) => request.quirks?.[slot];
  const lantern = deck.characters.some(c => getQuirk(c) === "lantern");
  const stats = (slot: number) => quirkStats({ ...quirk(slot), lantern }, state.turn);
  if (deck.characters.some(c => getQuirk(c))) warnings.add("クァーキーAFは未実測。小槌の抽選率、明鉱の弱体量、犀牙の強化量、紋章の倍率・上限は仮定値です。");
  const castSlot = request.action?.kind === "wind-ability" || request.action?.kind === "ilsa-ability"
    ? request.action.characterSlot : request.action?.kind === "weapon-ability" || request.action?.kind === "fighter-ability" ? 0 : undefined;
  if (request.trainingDebuffs?.some(d => d.slot === castSlot && d.status === "1111"))
    throw new Error("アビリティ封印中は使用できません");
  if (request.action?.kind === "wind-ability" || request.action?.kind === "ilsa-ability") {
    const slot = request.action.characterSlot;
    if (getQuirk(deck.characters.find(c => c.slot === slot)) === "fang" || quirk(slot)?.stoneTurn === state.turn)
      throw new Error("アビリティ封印・石化中は使用できません");
  }
  const elapsedSeconds = elapsedAtStart(state, request.secondsPerTurn);
  state.elapsedSeconds = elapsedSeconds;
  const fighter = deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID;
  const deckLoadout = fighterLoadoutFromDeck(protagonistConfig);
  if (deckLoadout !== undefined && request.fighterLoadout !== undefined
    && JSON.stringify([...deckLoadout].sort()) !== JSON.stringify([...request.fighterLoadout].sort())) {
    throw new Error("戦闘のアビリティ装備が編成と一致しません");
  }
  const loadout = deckLoadout ?? request.fighterLoadout;
  if (request.fighterLoadout !== undefined && fighter && deck.protagonist.job?.level !== 50) throw new Error("オリファイの専用装備設定はLv50のみです");
  if (state.fighterOrigin && !fighter) throw new Error("闘心状態はファイター・オリジン専用です");
  if (request.fighterLoadout && !fighter) throw new Error("オリファイの装備設定は専用ジョブのみ対応です");
  if (fighter) state.fighterOrigin = configureFighterAbilities(fighterOriginStateSchema.parse(state.fighterOrigin ?? {}),
    deck.protagonist.job?.level === 50 ? loadout : undefined);
  if (deckLoadout !== undefined && !fighter && state.fighterOrigin?.abilities) throw new Error("編成外の主人公アビリティ状態です");
  validateOriginLevels(deck.protagonist.job?.level ?? 0, state.mythicalLancerLevel, state.fighterOrigin);
  if (state.fighterOrigin?.abilities) {
    if (!request.protagonistCharge) throw new Error("オリファイのアビ対応には主人公ゲージ設定が必要です");
    warnings.add(FIGHTER_ABILITY_WARNING);
    if (state.fighterOrigin.abilities.loadout.includes("beast-fang")) warnings.add(BEAST_FANG_WARNING);
  }
  if (ilsaCharacter) state.ilsa ??= initialIlsaState();
  const defeated = [...new Set([...(request.defeatedPositions ?? state.defeatedPositions ?? []),
    ...request.characters.filter((entry) => entry.currentHpPercent === 0).map((entry) => entry.characterSlot)])];
  if (defeated.some((position) => position !== 0 && !deck.characters.some((entry) => entry.position === "front" && entry.slot === position))) {
    throw new Error("戦闘不能の枠が編成に存在しません");
  }
  if (ilsaCharacter && state.ilsa && !defeated.includes(ilsaCharacter.slot)) {
    const newDefeats = defeated.filter((position) => position !== ilsaCharacter.slot && !state.defeatedPositions?.includes(position));
    state.ilsa = ilsaOnAllyDefeat(state.ilsa, state.turn, newDefeats.length);
  }
  const spartanCleansed = !request.action && protagonistConfig.jobId === "110301" && !defeated.includes(0) &&
    request.spartanTarget && request.debuffedSlots?.includes(0) &&
    debuffRoll(request.mode, request.reactionSettings?.spartanCleanse ?? spartanRates.cleanse, random);
  if (spartanCleansed) {
    if (request.spartanTarget?.last) request.debuffedSlots = request.debuffedSlots?.filter(slot => slot !== 0);
    if (request.spartanTarget?.abyss && state.statBuffs)
      state.statBuffs = state.statBuffs.filter(b => b.slot !== 0 || b.frame !== "abyssDown");
  }
  const artifactCleanses: number[] = [];
  if (!request.action && request.cleanseTargets?.length) {
    for (const actor of deck.characters) {
      const target = request.cleanseTargets.find(t => t.slot === actor.slot);
      if (!target || actor.position !== "front" || defeated.includes(actor.slot) || !request.debuffedSlots?.includes(actor.slot)) continue;
      if (debuffRoll(request.mode, artifactValue(actor, "chance_to_clear_debuff_on_attack"), random)) {
        artifactCleanses.push(actor.slot);
        if (target.last) request.debuffedSlots = request.debuffedSlots.filter(slot => slot !== actor.slot);
      }
    }
  }
  const trainingBlind = (slot: number) => request.trainingDebuffs?.some(d => d.slot === slot && d.status === "1032" &&
    !(d.latest && (slot === 0 ? spartanCleansed : artifactCleanses.includes(slot))));
  const ml = protagonistConfig.masterLevel ?? 0;
  const hasBout = protagonistConfig.abilityIds?.includes("203541");
  const mariachi = protagonistConfig.jobId === "180401";
  const notes = mariachi && !defeated.includes(0)
    ? ((state.weaponCasts ??= { readyOnTurn: {} }).notes ??= { passion: 0, hope: 0, harmony: 0, triples: 0 })
    : undefined;
  function countTriples(count: number) {
    if (!notes) return;
    const total = notes.triples + count;
    notes.passion = Math.min(10, notes.passion + Math.floor(total / 3));
    notes.triples = total % 3;
  }
  function addNote(key: "passion" | "hope" | "harmony") {
    if (notes) notes[key] = Math.min(10, notes[key] + 1);
  }
  const bout = state.weaponCasts?.bout;
  if ((bout || state.weaponCasts?.champ) && !hasBout) throw new Error("取組は捔力節会の装備が必要です");
  if (bout && request.action && request.action.kind !== "weapon-ability" && request.action.kind !== "summon")
    throw new Error("取組中は他の前衛は参加できません");
  const wrestler = protagonistConfig.jobId === "160301";
  const heel = wrestler && !!protagonistConfig.abilityIds?.includes("202511");
  if (wrestler && !request.state && !defeated.includes(0)) (state.statBuffs ??= []).push(...wrestlerOpening(heel));
  if (fixedSkill === "kusanagi" && !request.state) (state.weaponCasts ??= { readyOnTurn: {} }).yashiori = 2;
  if (fixedSkill === "kusanagi") warnings.add("邪払三戒の追加は1hitと仮定。八塩折Lv別の倍率・上限が未確認のため追加ダメージ量は未加算です。");
  if (fixedSkill === "suppressor")
    warnings.add("ボーライドクラッシュは次の通常攻撃1回を確定TA、宣誓Lvごとに追加1hitと仮定。倍率未確認のため追加ダメージ量は未加算です。");
  if (emblemSkill === "xiphos" && !request.state) grantStats(state, deck, defeated, "xiphos-start", {}, warnings);
  if (emblemSkill === "johnDoe" && mainWeapon?.emblem === "英勇" && !request.state)
    grantStats(state, deck, defeated, "johnDoe-start", {}, warnings);
  if (heel) {
    if (request.action?.kind === "weapon-ability") throw new Error("ヒール・タイム中はアビリティ使用不可です");
    warnings.add("ヒール・タイムは通常攻撃・特殊技の被ダメージ時に1回反撃します。自動発動の減衰は暫定です。");
  }
  const aura = panaceaAura(deck);
  if (state.weaponCasts?.panacea && state.weaponCasts.panacea !== aura) throw new Error("パナケイアの二刀流と保存済みの武器種が一致しません");
  if (aura) {
    const casts = state.weaponCasts ??= { readyOnTurn: {} };
    casts.panacea = aura;
    if (aura === "healing") {
      casts.autoRevive ??= true;
      warnings.add("治癒の波動は回復上限＋20%。自動復活は最大HPの50%に回復力を適用し、奥義ゲージを維持する仮定です。");
    }
    if (aura === "aiding") warnings.add("扶翼の波動はターン開始時に弱体が残る場合、30%の確率で各人1個解除と仮定。");
  }
  if (protagonistConfig.jobId === "120301" && ml >= 20 && !request.state)
    (state.weaponCasts ??= { readyOnTurn: {} }).autoRevive = true;
  const gunJob = protagonistConfig.jobId === "240201" || protagonistConfig.jobId === "240301";
  const ammo = gunJob ? ((state.weaponCasts ??= { readyOnTurn: {} }).ammo ??= { left: 6 }) : undefined;
  if (ammo) warnings.add("弾倉は一律6発、各弾の威力は通常攻撃と同じと仮定。武器ごとの装弾数・バレット効果は未対応です。");
  const boogeyman = protagonistConfig.jobId === "170401";
  if (protagonistConfig.jobId === "110401") (state.weaponCasts ??= { readyOnTurn: {} }).paladin ??= true;
  if (protagonistConfig.jobId === "440301") (state.weaponCasts ??= { readyOnTurn: {} }).arrows ??= 3;
  if (boogeyman) (state.weaponCasts ??= { readyOnTurn: {} }).infamy ??= awakenedSkill === "lux" ? 1 : 0;
  if (protagonistConfig.jobId === "150401") (state.weaponCasts ??= { readyOnTurn: {} }).talismans ??= spiritSeals(protagonistConfig.jobId);
  if (!request.action && !defeated.includes(0) && (request.protagonistCharge?.gauge ?? 0) >= 30 &&
      activeStats(state, 0, state.turn).some(b => b.frame === "sombrero"))
    grantStats(state, deck, defeated, "sombrero-party", {}, warnings);
  if (protagonistConfig.jobId === "210301") {
    const casts = state.weaponCasts ??= { readyOnTurn: {} };
    if (!casts.circles) {
      const circles = casts.circles = [0,0,0,0,0,0];
      if (ml >= 20) {
        const available = [0, 1, 2, 3, 4, 5];
        for (let i = 0; i < 2; i++) {
          const index = request.mode === "normal" ? Math.min(available.length - 1, Math.floor(random() * available.length)) :
            request.mode === "upside" && !i ? Math.max(0, available.indexOf(Number(deck.protagonist.elementCode) - 1)) : 0;
          circles[available.splice(index, 1)[0]] = 1;
        }
      }
    }
  }
  if (!request.action && state.weaponCasts?.einherjar && !defeated.includes(0)) grantStats(state, deck, defeated, "einherjar", {}, warnings);
  const initialMagic = mysticStart(protagonistConfig);
  const magic = initialMagic && ((state.weaponCasts ??= { readyOnTurn: {} }).mystic ??= initialMagic);
  const cat = protagonistConfig.jobId === "250301";
  let exhausted = false;
  if (magic && !request.action && !defeated.includes(0)) {
    if (magic.active) {
      if (magic.mp >= 3) grantStats(state, deck, defeated, "stance", {}, warnings);
      magic.mp = Math.max(0, magic.mp - 3);
      exhausted = magic.mp === 0;
    } else if (cat && magic.mp) grantStats(state, deck, defeated, "cat-echo", {}, warnings);
  }
  const newWave = new Set<number>();
  if (protagonistConfig.jobId === "270301" && !defeated.includes(0)) {
    newWave.add(0);
    for (const c of deck.characters) if (c.position === "front" &&
        (characterStatProfile(c.masterId) ?? characterWeaponTraits(c.masterId)).weaponKinds.includes("9"))
      newWave.add(c.slot);
  }
  const dancer = protagonistConfig.jobId === "280201" && !defeated.includes(0);
  if (dancer && (request.reactionSettings?.dancerDA === undefined || request.reactionSettings.dancerDodge === undefined))
    warnings.add("静謐の舞・情熱の舞は発動を記録します。上昇量は未確認のため、戦闘条件で指定した値だけ加算します。");
  if (emblemSkill === "helmholtz" && !request.state && !defeated.includes(0))
    for (const slot of [0,...deck.characters.filter(c => c.position === "front").map(c => c.slot)])
      if (!defeated.includes(slot)) grantFeedback(state, slot, false);
  const masquerade = protagonistConfig.jobId === "280301";
  if (masquerade)
    (state.weaponCasts ??= { readyOnTurn: {} }).danceHits ??= 0;
  if (masquerade && !request.state && (protagonistConfig.masterLevel ?? 0) >= 20)
    for (const slot of [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)])
      if (!defeated.includes(slot)) gainDance(state, slot, 1);
  prepareAllyBuffs(state, deck, defeated);
  if (protagonistConfig.jobId === "460301" && state.weaponCasts) {
    const { omenGoal, omenRequirement } = request.reactionSettings ?? {};
    const casts = state.weaponCasts;
    if (!omenGoal || !omenRequirement) delete casts.omen;
    else if (casts.omen?.goal !== omenGoal || casts.omen.original !== omenRequirement)
      casts.omen = { goal: omenGoal, original: omenRequirement, required: omenRequirement, progress: 0 };
    // One button press can emit several damage, buff and automatic follow-up events.
    if (casts.omen?.goal === "abilities" && castSlot !== undefined && casts.interruptedTurn !== state.turn)
      casts.omen.progress++;
  }
  const mana = !defeated.includes(0) ? prepareMana(state,deck,request.reactionSettings?.manatura,!request.action,defeated) : undefined;
  if (mana) warnings.add(mana.key === "leviathan"
    ? "リヴァイアサンは通常攻撃・奥義の直後に判定。再行動と奥義再発動は各回で確認済み。減衰区間と追撃の共存関係は暫定です。"
    : "マナベリは公開資料による暫定計算。減衰区間と同枠の重複、再行動時の処理順は未実測です。");
  const grimnir = deck.characters.find(c => c.masterId === GRIMNIR && c.position === "front" && !defeated.includes(c.slot));
  if (grimnir && state.gale?.slot !== grimnir.slot) state.gale = { slot: grimnir.slot, level: 0, hits: 0 };
  const assassin = prepareAssassin(deck, state, defeated, request.calculation.weaponSkillState);
  if (assassin) warnings.add("攻撃大幅UPの重複・消費順と減衰表は暫定。非攻撃指定は防御補正なし。稲妻は単体木人に実行したhitを集計し、指定値を優先します。");
  // Optional OD-only experiment. The capacity is in damage units at 0% mode-bar bonus.
  const capacity = request.calculation.weaponSkillState?.overdriveCapacity;
  const odSkills = deck.effectiveWeaponSkillEffects?.filter(e => e.kind === "weapon-event" && (e.sourceSkillId === "321" || e.sourceSkillId === "826")) ?? [];
  const suppression: Record<number, number> = {};
  const sealSuppression = activeStats(state, 0, state.turn).find(b => b.frame === "sealSuppression");
  const lbLevels = protagonistConfig.otherLimitBonusLevels;
  const mcSuppression = (sealSuppression?.amount ?? 0) + otherLimitBonusTotal(lbLevels, "6");
  if (mcSuppression) suppression[0] = mcSuppression;
  const modeCut: Record<number, number> = {};
  for (const member of deck.characters) {
    if (member.position !== "front" || defeated.includes(member.slot)) continue;
    const lb = characterLb(member);
    if (lb.modeCut) modeCut[member.slot] = lb.modeCut;
    if (lb.suppression) suppression[member.slot] = lb.suppression;
    if (lb.cooldownChance === undefined)
      warnings.add("水着アニラのLBサポアビは★1・2の発動率が未確認のため、短縮を抽選しません。");
  }
  const storytellerCut = emblemSkill === "storyteller" && mainWeapon?.emblem === "英勇" ? 20 : 0;
  const weaponOd = (capacity || request.calculation.battleEffects?.enemyInOverdrive) && odSkills.length;
  const overdrive = request.calculation.enemy.hasModeGauge !== false && (weaponOd || storytellerCut || Object.keys(suppression).length || Object.keys(modeCut).length) ? {
    ...(Object.keys(modeCut).length ? { modeCut } : {}),
    ...(Object.keys(suppression).length ? { suppression } : {}),
    ...(capacity ? { capacity } : {}), party: odSkills.filter(e => e.sourceSkillId === "321").reduce((sum,e) => sum + e.effectiveAmountPercent, 0),
    mc: storytellerCut + (odSkills.find(e => e.sourceSkillId === "826")?.effectiveAmountPercent ?? 0),
  } : undefined;
  if (overdrive && weaponOd) warnings.add("OD減少量は熱狂の弾音を全員、未完の錬金術を主人公に加算。未実測の倍率は除外。手動指定した残量の試算は自動ゲージと独立です。");
  const weaponPlan = planWeaponBattle(deck, state, request.calculation, defeated, request.characters, !request.action,
    resolution.healing, hasJobCtAction(protagonistConfig, mainWeapon?.masterId));
  if (weaponPlan.main.has("538")) warnings.add("半獣の咆哮は狙われるたびに5T更新。DA増分と上限・敵対心は同SLvの設定値のみ適用します。");
  if (state.enemyCt && request.calculation.enemy.name === "ユーズド・木人")
    warnings.add("ユーズド・木人の攻撃力・特殊技倍率・被弾ゲージは実測推定です。下段攻撃は生存者から10回抽選します。");
  else if (state.enemyCt) warnings.add("この敵の特殊技のダメージとHPトリガーは未対応です。");
  else if (weaponPlan.main.has("2428")) warnings.add("敵の最大CTが不明です。攻撃開始時のCT指定がある場合のみ懺禍魔爵の神性を判定します。");
  const debuffs = planDebuffs(deck, state, request.calculation, request.debuffSettings,
    elapsedSeconds, request.mode, random, weaponPlan.main, warnings);
  if (request.defeatedPositions || defeated.length) state.defeatedPositions = defeated;
  let protagonistFullyHealed = false;
  const shieldsworn = protagonistConfig.jobId === "470301";
  const valor = shieldsworn && state.weaponCasts?.valor?.turn === state.turn;
  const relic = protagonistConfig.jobId === "450301";
  const relicKind = relic ? deck.weapons.find(w => w.position === "main")?.weaponKindCode : undefined;
  const selfStats = activeStats(state, 0, state.turn);
  const sumo = protagonistConfig.jobId === "160401";
  // The client also counts member-only effects such as veil and shields.
  const sumoBuffs = sumo ? Math.max(request.calculation.battleEffects?.buffCount ?? 0,
    countActiveBuffs(state, {slot:0}, state.turn)) : 0;
  const sumoStacks = Math.min(10, sumoBuffs);
  const triggeredHeal = (percent: number, cap: number) =>
    jobHealing(deck, resolution.healing, state, percent, cap);
  const cavalry = protagonistConfig.jobId === "420301" && !defeated.includes(0)
    ? deck.weapons.find(w => w.position === "main")?.weaponKindCode : undefined;
  const mounted = selfStats.find(b => b.frame === "mounted")?.amount ?? 0;
  const command = selfStats.some(b => b.frame === "command");
  const braveSoul = selfStats.some(b => b.frame === "braveSoul");
  function harpSouls(slot: number, buffs = state) {
    return emblemSkill === "helmholtz" && mainWeapon?.emblem === "英勇" && !defeated.includes(0)
      ? activeStats(buffs, slot, state.turn).find(b => b.frame === "feedback")?.amount ?? 0 : 0;
  }
  const jobCriticals = selfStats.filter(b => ["ninjaCritical", "sealCritical", "colmillos", "powerRaise", "specialBomb", "kengoCritical", "meditationCritical", "banditCritical", "loggerCritical", "rockCritical", "fortitudeCritical"].includes(b.frame));
  function rollJobCritical(input: NormalAttackCalculationRequest, hitElement?: string, buffs = state) {
    const position = input.attacker?.characterSlot ?? 0;
    const highChaser = (!position && state.weaponCasts?.arrowType === "重撃") ||
      activeStats(state, position, state.turn).some(b => b.frame === "highChaser" || b.frame === "circleLight" || b.frame === "sentinel");
    const backing = activeStats(state, position, state.turn).some(b => b.frame === "backing" || b.frame === "backingLead");
    const jamming = activeStats(state, position, state.turn).some(b => b.frame === "jamming");
    const flare = activeStats(state, position, state.turn).some(b => b.frame === "flareCritical");
    const swan = activeStats(state, position, state.turn).find(b => b.frame === "swanCritical");
    const maverick = activeStats(buffs, position, state.turn).some(b => b.frame === "maverickCritical");
    const raised = position && activeStats(state, position, state.turn).some(b => b.frame === "powerRaise");
    const trine = !position && activeStats(buffs, 0, state.turn).some(b => b.frame === "trineCritical");
    const longRange = !position && protagonistConfig.jobId === "240201";
    const souls = harpSouls(position, buffs);
    if (!souls && !trine && !raised && !longRange && !maverick && !swan && !flare && !backing && !highChaser && !jamming && (!jobCriticals.length || position)) return 0;
    const element = hitElement ?? (position ? deck.characters.find(c => c.slot === position)?.elementCode : undefined) ?? deck.protagonist.elementCode;
    const target = input.enemy.elementCode;
    const eligible = target === "7" || input.battleEffects?.piercingSight || input.battleEffects?.lastStorm ||
      elementalSuperiorityPercent(element, target) > 0;
    if (!eligible) return 0;
    const jam = (souls && debuffRoll(request.mode, 10 + souls * 10, random) ? 50 : 0) + (trine ? 50 : 0) + (maverick && debuffRoll(request.mode, 80, random) ? 20 : 0) + (longRange && debuffRoll(request.mode,10,random) ? 30 : 0) + (swan && debuffRoll(request.mode, 80, random) ? swan.amount : 0) + (flare && debuffRoll(request.mode, 50, random) ? 30 : 0) + (backing ? 20 : 0) + (jamming && debuffRoll(request.mode, 40, random) ? 40 : 0) + (highChaser ? 20 : 0);
    return position ? jam + (raised && debuffRoll(request.mode, 50, random) ? 50 : 0) : jobCriticals.reduce((sum, buff) => sum + (buff.frame === "specialBomb" || buff.frame === "banditCritical" ||
      debuffRoll(request.mode, ["loggerCritical","rockCritical","fortitudeCritical"].includes(buff.frame) ? 70 : 50, random) ? buff.amount : 0), jam);
  }
  // Keep the roll local to one attack, including any recalculation after resolving TA.
  function withJobCritical(input: NormalAttackCalculationRequest, bonus = rollJobCritical(input)) {
    return bonus ? { ...input, battleEffects: { ...input.battleEffects,
      criticalDamageBonusPercent: (input.battleEffects?.criticalDamageBonusPercent ?? 0) + bonus } } : input;
  }
  let currentFighterState = state.fighterOrigin;
  let intrinsicDebuffState = state;
  const currentEnemyDebuffs = (fighterOrigin = currentFighterState) => resolveEnemyDebuffs({
    ...intrinsicDebuffState, fighterOrigin, weaponDebuffs: state.weaponDebuffs, weaponCasts: state.weaponCasts,
  }, state.turn, elapsedSeconds);
  function weakCount(resolved = currentEnemyDebuffs()) {
    return Math.max(request.calculation.battleEffects?.enemyDebuffCount ?? 0,
      resolved.shared.length + Object.values(resolved.intrinsic).filter(Boolean).length + (request.breakStatusCount ?? 0));
  }
  function manualEffects(slot: number, effects = request.calculation.battleEffects) {
    const element = slot === 0 ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === slot)?.elementCode;
    return applyBeastFangCap(applyIlsaBuff(applyIntrinsicEnemyDebuffs(effects, currentEnemyDebuffs().intrinsic),
      state.ilsa, state.turn, element === "6"), currentFighterState, state.turn, slot === 0);
  }
  const lineup = request.frontOrder ?? [0,...deck.characters.filter(c => c.position === "front").map(c => c.slot).sort((a,b) => a-b)];
  const sneakTarget = lineup.includes(0) ? lineup.slice(lineup.indexOf(0) + 1).find(slot => !defeated.includes(slot)) : undefined;
  let sneakCharged = false;
  function calculationFor(patch: Pick<NormalAttackCalculationRequest, "attacker" | "battleEffects" | "mythicalLancerLevel" | "fighterSpiritLevel">,
    hitElement?: string, fighterState = currentFighterState, statState = state): NormalAttackCalculationRequest {
    const position = patch.attacker?.characterSlot;
    const character = request.characters.find((entry) => entry.characterSlot === position);
    if (position !== undefined && !character) throw new Error(`前衛${position}のHP設定が必要です`);
    const activeDebuffs = currentEnemyDebuffs(fighterState);
    // Action patches already include buffs and intrinsic debuffs at the time of each action.
    const effects = patch.battleEffects ?? applyIntrinsicEnemyDebuffs(request.calculation.battleEffects, activeDebuffs.intrinsic);
    let base = applySharedEnemyDebuffs(request.action && !immediate ? {
      ...effects, ...rhomphaiaEffects(state, position ?? 0, state.turn, request.calculation.enemy.maxHp, effects),
    } : effects, activeDebuffs, hitElement ?? (position === undefined ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === position)?.elementCode),request.calculation.enemy.maxHp);
    if (!request.action && bountyLevel !== initialBounty) base = { ...base, enemyBountyLevel: bountyLevel };
    let battleEffects = applyStats(statState, position ?? 0, state.turn,
      hasOath(state, position ?? 0) ? { ...base, bloodOath: true } : base, trainingBlind(position ?? 0));
    if (activeStats(state, position ?? 0, state.turn).some(b => b.frame === "equilibrium"))
      battleEffects = { ...battleEffects, jobSupplementalDamage: Math.max(battleEffects?.jobSupplementalDamage ?? 0,
        Math.min(100000, Math.floor((request.calculation.enemy.maxHp ?? 10000000) / 100))) };
    const souls = harpSouls(position ?? 0, statState);
    if (souls) battleEffects = { ...battleEffects,
      damageCapPercent: (battleEffects?.damageCapPercent ?? 0) + [0,5,8,10][souls] };
    if (state.weaponCasts?.mana) battleEffects = applyManaBonus(battleEffects, manaBonus(state,deck,position ?? 0).effects);
    if (position === undefined) {
      const forest = forestStacks(protagonistConfig.jobId, state.turn);
      if (forest) battleEffects = { ...battleEffects,
        uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 3 * forest,
        defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + 3 * forest };
      if (sumo) battleEffects = { ...battleEffects,
        perpetuityBuffPercent: (battleEffects?.perpetuityBuffPercent ?? 0) + 3 * sumoStacks,
        defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + 5 * sumoStacks,
        damageCapPercent: (battleEffects?.damageCapPercent ?? 0) + 10,
        jobNormalAmpPercent: (battleEffects?.jobNormalAmpPercent ?? 0) + 10 };
      if (proximo) battleEffects = { ...battleEffects,
        abilityBuffPercent: (battleEffects?.abilityBuffPercent ?? 0) + 20,
        jobAbilityCapPercent: (battleEffects?.jobAbilityCapPercent ?? 0) + 10 };
      if (mainWeapon?.emblem === "英勇") {
        if (emblemSkill === "barrage") battleEffects = { ...battleEffects, jobChargeCapPercent: (battleEffects?.jobChargeCapPercent ?? 0) + 10 };
        if (emblemSkill === "demonic" || emblemSkill === "maverick") battleEffects = { ...battleEffects, jobAbilityCapPercent: (battleEffects?.jobAbilityCapPercent ?? 0) + 20 };
        if (emblemSkill === "storyteller" && (battleEffects?.enemyInBreak || battleEffects?.enemyOnslaught))
          battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects.uniqueBuffPercent ?? 0) + 20 };
      }
      if (boogeyman && (state.weaponCasts?.infamy ?? 0) >= 3)
        battleEffects = { ...battleEffects, jobAbilityCapPercent: 10,
          ...((state.weaponCasts?.infamy ?? 0) >= 4 ? { jobAbilitySupplemental: 50000 } : {}) };
      if (valor) battleEffects = { ...battleEffects, defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + 1000 };
      if (relic) {
        const sword = relicKind === "1" && !!state.weaponCasts?.cells;
        battleEffects = { ...battleEffects,
          defensePenaltyPercent: Math.min(100, (battleEffects?.defensePenaltyPercent ?? 0) + 25),
          jobNormalAmpPercent: (battleEffects?.jobNormalAmpPercent ?? 0) + (sword ? 50 : 30),
          ...(sword ? { uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 30 } : {}),
        };
      }
      const sharp = selfStats.find(b => b.frame === "breakAssassin");
      if (sharp && (battleEffects?.enemyInBreak || battleEffects?.enemyOnslaught) &&
          (request.action || patch.battleEffects?.attackActionNumber === 1))
        battleEffects = { ...battleEffects, breakAssassinPercent: sharp.amount };
      if (ml >= 20 && protagonistConfig.jobId === "260301" && activeDebuffs.shared.some(d => d.kind === "wire"))
        battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 30,
          damageCapPercent: (battleEffects?.damageCapPercent ?? 0) + 10 };
      const count = Math.max(battleEffects?.enemyDebuffCount ?? 0,
        weakCount(activeDebuffs));
      if (count) battleEffects = { ...battleEffects, enemyDebuffCount: count };
    }
    if (!position && state.weaponCasts?.guidance && !battleEffects?.jobAssassinPercent && (patch.battleEffects?.attackActionNumber ?? 1) === 1)
      battleEffects = { ...battleEffects, jobAssassinPercent: 20 };
    if (!position && battleEffects?.jobAssassinPercent === 30 && (patch.battleEffects?.attackActionNumber ?? 1) > 1)
      delete battleEffects.jobAssassinPercent;
    if ((state.weaponCasts?.twilightUntil ?? 0) > elapsedSeconds) {
      const element = hitElement ?? (position === undefined ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === position)?.elementCode);
      if (element && ["1","2","3","4"].includes(element) && elementalSuperiorityPercent(element, request.calculation.enemy.elementCode) > 0)
        battleEffects = { ...battleEffects, elementAttackPercent: (battleEffects?.elementAttackPercent ?? 0) + 30 };
    }
    const higan = activeStats(state, position ?? 0, state.turn);
    if (higan.some(b => b.frame === "bloodStrength")) {
      const hp = character?.currentHpPercent ?? (protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100);
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 5 + hp / 10 };
    }
    if (position && position === sneakTarget &&
      (patch.battleEffects?.attackActionNumber ?? 1) === 1 && sneakCharged)
      battleEffects = { ...battleEffects, jobAssassinPercent: 100 };
    if (cavalry === "3" && !position && mounted)
      battleEffects = { ...battleEffects, defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + mounted * 20,
        ...(fixedSkill === "vanguard" ? { jobNormalAmpPercent: (battleEffects?.jobNormalAmpPercent ?? 0) + mounted * 5 } : {}) };
    const underCommand = higan.find(b => b.frame === "underCommand");
    if (underCommand) {
      const element = deck.characters.find(c => c.slot === position)?.elementCode;
      battleEffects = { ...battleEffects,
        ...(element === String(underCommand.amount) ? { elementAttackPercent: (battleEffects?.elementAttackPercent ?? 0) + 30 } : {}),
        ...(element && elementalSuperiorityPercent(element, request.calculation.enemy.elementCode) > 0
          ? { criticalDamageBonusPercent: (battleEffects?.criticalDamageBonusPercent ?? 0) + 20 } : {}) };
    }
    if (higan.some(b => b.frame === "nutrients")) {
      const hp = character?.currentHpPercent ?? (protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100);
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 15 + .3 * hp };
    }
    if (higan.some(b => b.frame === "primaryCare") &&
        deck.characters.some(c => c.slot === position && c.elementCode === deck.protagonist.elementCode)) {
      battleEffects = { ...battleEffects, elementAttackPercent: Math.max(battleEffects?.elementAttackPercent ?? 0, 50) };
    }
    if (position === undefined && selfStats.some(b => b.frame === "fortitude" || b.frame === "tempest")) {
      const hp = protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100;
      const bonus = selfStats.some(b => b.frame === "tempest") ? 120 - .8 * hp : 20 - .13 * hp;
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + bonus };
    }
    const spearBonus = spearHpBonus(higan, character?.currentHpPercent ?? request.calculation.protagonistCurrentHpPercent ?? 100);
    if (spearBonus) battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + spearBonus };
    const strength = higan.some(b => b.frame === "higanStrength");
    const enmity = higan.some(b => b.frame === "higanEnmity");
    if (strength || enmity) {
      const hp = character?.currentHpPercent ?? request.calculation.protagonistCurrentHpPercent ?? 100;
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0)
        + (strength ? Math.min(20, 10 + hp / 5) : 0) + (enmity ? Math.min(20, 30 - hp / 5) : 0) };
    }
    const strengthStats = higan;
    if (strengthStats.some(b => b.frame === "reunionWind") &&
        (hitElement ?? (position === undefined ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === position)?.elementCode)) === "4")
      battleEffects = { ...battleEffects, elementAttackPercent: Math.max(20, battleEffects?.elementAttackPercent ?? 0) };
    if (strengthStats.some(b => b.frame === "vanguardStrength")) {
      const hp = character?.currentHpPercent ?? request.calculation.protagonistCurrentHpPercent ?? 100;
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 10 + hp / 5 };
    } else if (strengthStats.some(b => b.frame === "songStrength")) {
      const hp = character?.currentHpPercent ?? request.calculation.protagonistCurrentHpPercent ?? 100;
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 10 + hp / 10 };
    }
    if (strengthStats.some(b => b.frame === "reunionStrength") &&
        !strengthStats.some(b => ["strength","songStrength","vanguardStrength","xiphosStrength","shout","hopliteStrength","nutrients"].includes(b.frame))) {
      const hp = character?.currentHpPercent ?? (protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100);
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 5 + hp / 10 };
    }
    if (higan.some(b => b.frame === "strength")) {
      const hp = character?.currentHpPercent ?? (protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100);
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 15 + .3 * hp };
    }
    if (position === undefined && selfStats.some(b => b.frame === "jammed")) {
      const hp = protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100;
      battleEffects = { ...battleEffects, uniqueBuffPercent: (battleEffects?.uniqueBuffPercent ?? 0) + 90 - .6 * hp };
    }
    const bladeJob = protagonistConfig.jobId;
    // During replay earlier actions have already spent their energy. Use the
    // opening stock for numbered attacks, the live remainder for reactions.
    const actionNumber = patch.battleEffects?.attackActionNumber;
    const bladeEnergy = actionNumber ? initialBladeEnergy : state.weaponCasts?.bladeEnergy;
    if (!position && (bladeJob === "230201" || bladeJob === "230301") &&
        (bladeEnergy ?? 0) >= (actionNumber ?? 1)) {
      battleEffects = { ...battleEffects, normalBuffPercent: (battleEffects?.normalBuffPercent ?? 0) + (bladeJob === "230301" ? 25 : 20),
        ...(bladeJob === "230201" ? { defensePenaltyPercent: (battleEffects?.defensePenaltyPercent ?? 0) + 10 } : {}) };
    }
    if (position === undefined && braveSoul) {
      if (!request.protagonistMaxHp) throw new Error("ブレイブソウルの計算には主人公の最大HPが必要です");
      const hp = protagonistFullyHealed ? 100 : request.calculation.protagonistCurrentHpPercent ?? 100;
      battleEffects = { ...battleEffects, normalBuffPercent: (battleEffects?.normalBuffPercent ?? 0) +
        braveSoulPercent(request.protagonistMaxHp, hp) };
    }
    const q = quirk(position ?? 0);
    if (newWave.has(position ?? 0)) battleEffects = { ...battleEffects,
      perpetuityBuffPercent: (battleEffects?.perpetuityBuffPercent ?? 0) + 10,
      defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + 20 };
    const { attack, defense } = stats(position ?? 0);
    if (attack || defense || q) battleEffects = {
      ...battleEffects,
      ...(attack > 0 ? { normalBuffPercent: (battleEffects?.normalBuffPercent ?? 0) + attack } : {}),
      ...(attack < 0 ? { quirkPenalty: Math.min(90, (battleEffects?.quirkPenalty ?? 0) - attack) } : {}),
      ...(defense > 0 ? { defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + defense } : {}),
      ...(defense < 0 ? { defensePenaltyPercent: Math.min(100, (battleEffects?.defensePenaltyPercent ?? 0) - defense) } : {}),
      ...(q?.stacks ? { fangStacks: q.stacks } : {}),
      ...(q?.sharpTurn === state.turn && (patch.battleEffects?.attackActionNumber ?? 1) === 1 ? { fallingMist: true } : {}),
      ...(q?.crestStart && state.turn >= q.crestStart ? { piercingSight: true } : {}),
    };
    const attackDown = enemyAttackDown(activeDebuffs, request.calculation.enemy.elementCode);
    return { ...request.calculation, ...patch, turn: state.turn,
      ...(position === undefined && fighterState ? { fighterSpiritLevel: patch.fighterSpiritLevel ?? fighterState.level } : {}),
      weaponSkillState: weaponPlan.forActor(position, patch.battleEffects?.attackActionNumber),
      ...(battleEffects || defeated.length || state.tripleZeroLost || request.debuffedSlots?.length || character?.buffCount !== undefined || character?.waterDamageCut ||
        character?.divinity || character?.activeWeaponSkillTypeCount !== undefined ? { battleEffects: {
        ...battleEffects,
        ...(defeated.length ? { defeatedPositions: defeated } : {}),
        ...(state.tripleZeroLost ? { tripleZeroLost: true as const } : {}),
        ...(request.debuffedSlots?.includes(position ?? 0) ? { allyDebuffed: true } : {}),
        buffCount: position === undefined ? battleEffects?.buffCount : character?.buffCount,
        divinity: position === undefined ? battleEffects?.divinity : character?.divinity,
        activeWeaponSkillTypeCount: position === undefined ? battleEffects?.activeWeaponSkillTypeCount : character?.activeWeaponSkillTypeCount,
        waterDamageCut: position === undefined ? battleEffects?.waterDamageCut : character?.waterDamageCut,
        normalAttackCount: undefined,
      } } : {}),
      ...(protagonistFullyHealed ? { protagonistCurrentHpPercent: 100 } : {}),
      enemy: { ...request.calculation.enemy, attack: (request.calculation.enemy.attack ?? 10000) * (100 - attackDown) / 100 },
      attacker: position === undefined ? undefined : {
        ...patch.attacker!, currentHpPercent: character!.currentHpPercent, artifactStartBuffs: character!.artifactStartBuffs,
        artifactActions: patch.attacker?.artifactActions ?? state.actionProgress?.[position],
        artifactEntry: character!.artifactEntry, abilityProgress: state.abilityProgress?.[position], chargeSpentLastTurn: character!.chargeSpentLastTurn,
    } };
  }
  const song = protagonistConfig.jobId === "410301" && !defeated.includes(0) && state.turn < (state.weaponCasts?.song?.expires ?? 0)
    ? state.weaponCasts?.song : undefined;
  const songChance = request.reactionSettings?.songChance ?? (request.mode === "upside" ? 100 : 0);
  const rollSong = () => debuffRoll(request.mode, songChance, random);
  // Count the button once after resolving all of its hits. Automatic follow-ups never enter this path.
  function afterSkill(sequence: number, counts = true) {
    if (!song || !counts || ++song.count < 3) return [];
    song.count = 0;
    const enhanced = rollSong();
    const hit = jobFollowUp(withJobCritical(calculationFor({})), "songSkills", enhanced);
    state.protagonistHitCount += hit.hitCount;
    const notes = [debuffs.applyJobDebuff("chaosAttack"), debuffs.applyJobDebuff("chaosDefense")];
    if (enhanced) notes.push(...grantStats(state, deck, defeated, "song-skills-rare", {}, warnings));
    return [{ ...hit, sequence: sequence + 1 }, ...notes.map((name,i) =>
      ({ kind: "effect" as const, actorPosition: 0, name, effect: "weapon-buff", sequence: sequence + 2 + i }))];
  }
  function malletCast(actor: DeckSnapshot["characters"][number], number: number) {
    if (number !== 1 || getQuirk(actor) !== "mallet") return {};
    const outcome = request.artifactConditions?.malletOutcome ?? Math.floor(random() * malletEffects.length);
    return { mallet: { slot: actor.slot, outcome,
      ...(outcome === 1 ? { hit: quirkHit(actor, calculationFor, request.mode, random) } : {}) } };
  }

  if (request.action?.kind === "fated-chain") {
    const casts = state.weaponCasts;
    if (!hasFC || casts?.fatalGauge !== 100 || defeated.includes(0)) throw new Error("FCゲージ100%と生存中の主人公が必要です");
    casts.fatalGauge = 0;
    const hope = notes && notes.hope >= 7;
    const yamato = protagonistConfig.jobId === "460301" && ml >= 20;
    if (protagonistConfig.jobId === "460301") casts.yashiori = Math.min(8, (casts.yashiori ?? 0) + 2);
    const harmony = notes && notes.harmony >= 7;
    const harmonyHeal = harmony ? triggeredHeal(20, 3000) : undefined;
    if (notes) {
      const id = "class5-mariachi:fixed:1";
      if (casts.readyOnTurn[id] > state.turn) casts.readyOnTurn[id]--;
      if (notes.passion >= 7) {
        notes.passion -= 7;
        grantStats(state, deck, defeated, "passion", {}, warnings);
        warnings.add("情熱の奏の弱点属性追撃は自属性追撃と同じ枠で概算します。");
      }
      if (hope) notes.hope -= 7;
      if (harmony) {
        notes.harmony -= 7;
        grantStats(state, deck, defeated, "harmony", {}, warnings);
        warnings.add("調和の奏のHP回復は最大3000、回復率は暫定で20%です。");
      }
    }
    if (awakenedSkill === "guitarron" && selfStats.some(b => b.frame === "sombrero")) grantStats(state, deck, defeated, "guitarron-fc", {}, warnings);
    if (protagonistConfig.abilityIds?.includes("203891")) {
      const limit = ensembleCost(deck.weapons.find(w => w.position === "main")?.masterId);
      casts.arpa = Math.min(limit,(casts.arpa ?? 0) + 1);
    }
    if (protagonistConfig.abilityIds?.includes("203191")) delete casts.readyOnTurn["203191"];
    if ((state.artifactTaken?.percent ?? 0) <= 20)
      state.artifactTaken = hope ? { source:"希望の奏", percent:20, remaining:0, expiresOnTurn:state.turn+2 }
        : { source:"フェイタルチェイン", percent:20, remaining:30, expiresOnTurn:state.turn+1 };
    warnings.add("FCは150万（ヤマトML20で300万、希望の奏で450万）、被ダメージUPは他の回数制効果と強い方を優先。FCは奥義・TA・アビリティ使用の回数に含めません。");
    return {schemaVersion:1,verificationStatus:"下書き",modelVersion:"fated-chain-v1",turn:state.turn,elapsedSeconds,
      advancesTurn:false,tripleAttackActions:0,damageCompleteness:"partial",endState:state,warnings:[...warnings],
      events:[{ kind:"effect",actorPosition:0,name:"フェイタルチェイン",effect:"fated-chain",value:hope ? 4500000 : yamato ? 3000000 : 1500000 },
        ...(harmonyHeal ? [
          { kind:"effect" as const,actorPosition:0,name:"調和の奏",effect:"party-heal" as const,healingPercent:harmonyHeal.healingPercent,value:harmonyHeal.healingCap },
          { kind:"effect" as const,actorPosition:0,name:"調和の奏",effect:"party-debuff-shorten" as const,value:2 },
        ] : [])]};
  }
  if (request.action?.kind === "summon") {
    const { slot } = request.action;
    const stone = deck.summons.find(s => `deck:${s.position}:${s.slot}` === slot);
    const id = slot === "support" ? request.calculation.supportSummon?.summonId : stone?.masterId;
    const sun = id === THE_SUN && stone ? sunPositions(stone.uncapLevel, stone.level) : 0;
    const zero = tripleZeroMain(id, slot, stone?.uncapLevel, stone?.level);
    if (id === TRIPLE_ZERO && !zero) throw new Error("トリプルゼロは4凸メインの初回召喚のみ対応しています");
    if ((!sun && id !== ATHENA && !zero) || defeated.includes(0)) throw new Error("生存中の主人公と召喚可能なトリプルゼロ、ザ・サンまたはアテナが必要です");
    if (zero && state.athenaReadyOnTurn?.[slot]) throw new Error("トリプルゼロの初回召喚は使用済みです");
    if (zero && state.tripleZeroLost) throw new Error("主人公の戦闘不能で約束の羽が失われています");
    if (state.turn < summonReady(slot, state.turn, state.athenaReadyOnTurn, sun, deck.protagonist.elementCode === "1"))
      throw new Error((zero ? "トリプルゼロ" : sun ? "ザ・サン" : "アテナ") + "は召喚待ちです");
    (state.athenaReadyOnTurn ??= {})[slot] = state.turn + 9;
    if (zero) {
      if (!request.protagonistCharge) throw new Error("トリプルゼロの召喚には主人公ゲージ設定が必要です");
      const locked = shorted(state,0,state.turn);
      (state.weaponCasts ??= {readyOnTurn:{}}).recastCharge = true;
      warnings.add("トリプルゼロは4凸メインの初回召喚に対応。終末の羽12枚の補正は継続します。召喚ダメージと変化後の召喚は未計算です。");
      return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: "triple-zero-first-call-v1",
        turn: state.turn, elapsedSeconds, advancesTurn: false,
        tripleAttackActions: 0, damageCompleteness: "partial", endState: state, warnings: [...warnings],
        events: [
          { kind:"effect", actorPosition:0, effect:"summon", name:"トリプルゼロ・主人公に奥義再発動（1回）" },
          { kind:"effect", actorPosition:0, effect:"charge-ready", name:locked ? "主人公の奥義ゲージ上昇不可" : "主人公が即座に奥義発動可能",
            value:locked ? request.protagonistCharge.gauge : Math.max(100,request.protagonistCharge.gauge) },
        ] };
    }
    if (sun) {
      const actors = [{ slot: 0, elementCode: deck.protagonist.elementCode }, ...deck.characters.filter(c => c.position === "front")];
      for (const actor of actors) {
        if (actor.slot >= sun || defeated.includes(actor.slot) || actor.elementCode !== "1") continue;
        const buffs = (state.allyBuffs ??= {})[actor.slot] ??= {};
        buffs["6107"] = { count: 1, expiresOnTurn: state.turn + 1 };
      }
      warnings.add("ザ・サンは再攻撃のみ計算。召喚ダメージは未計算。火属性主人公の初回短縮はSSRメイン武器の3Tを仮定します。");
    } else {
      grantPartyProtection(state, deck, defeated, "athena");
      warnings.add("アテナの召喚ダメージ・再生・召喚間隔短縮は未計算です。");
    }
    return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: sun ? "sun-double-strike-v1" : "athena-cut-v1",
      turn: state.turn, elapsedSeconds, advancesTurn: false,
      tripleAttackActions: 0, damageCompleteness: "partial", endState: state, warnings: [...warnings],
      events: [{ kind: "effect", actorPosition: 0, effect: "summon", name: sun
        ? "ザ・サン・" + sun + "番目までの火属性キャラに再攻撃（1T）" : "アテナ・神盾アイギス 全属性カット30%（1T）" }] };
  }
  function suppressSpirit(ct = state.enemyCt) {
    const effects = [debuffs.applyJobDebuff("boutAttack"), debuffs.applyJobDebuff("boutDefense")];
    if (ct && debuffs.jobLands(100) && drainEnemyCt(ct)) effects.push("スロウ");
    return "練気圧倒・" + effects.join("・");
  }
  let immediate: { scope: "party" | "protagonist"; volleys?: number[]; cast: ReturnType<typeof castWeaponAbility> } | undefined;
  if (request.action?.kind === "weapon-ability") {
    if (!request.protagonistCharge || defeated.includes(0)) throw new Error("生存中の主人公とゲージ設定が必要です");
    if (bout) {
      const action = request.action;
      const skill = boutSkills.find(a => a.id === action.abilityId);
      if (!skill || action.characterSlot !== undefined || action.command !== undefined) throw new Error("取組中は専用の技を選択してください");
      const ready = state.weaponCasts!.readyOnTurn;
      if (ready[skill.id]) throw new Error(skill.name + "は再使用不可です");
      ready[skill.id] = state.turn;
      const strike = skill.id === "bout-1";
      if (skill.id === "bout-3") grantStats(state, deck, defeated, skill.id, {}, warnings);
      const name = skill.id === "bout-4" ? suppressSpirit() : skill.name;
      return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: "weapon-ability-use-v1",
        turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, damageCompleteness: "partial",
        endState: state, warnings: [...warnings], events: [
          ...(strike ? [{ ...jobFollowUp(withJobCritical(calculationFor({})), "skySplitter"), sequence: 1, kind: "manual-ability" }] : []),
          { sequence: strike ? 2 : 1, kind: "effect", actorPosition: 0, name, value: 0,
            ...(skill.id === "bout-2" ? { heal: triggeredHeal(10, 1000) } : {}),
            effect: strike ? "dispel" : skill.id === "bout-2" ? "salt" : skill.id === "bout-4" ? "suppression" : "weapon-buff" },
        ] };
    }
    const battleEffects = manualEffects(0);
    const swap = request.action.exchange;
    const idForSwap = request.action.abilityId;
    const isSwap = swapAbilities.some(a => a === idForSwap);
    if (!!swap !== isSwap) throw new Error("交代対象を確認してください");
    let exchange: Exchange | undefined;
    if (swap) {
      const [first, second] = swap;
      const valid = (s: number) => !defeated.includes(s) && (s === 0 || deck.characters.some(c => c.slot === s));
      const sub = (s: number) => deck.characters.some(c => c.slot === s && c.position === "back");
      if (first === second || !valid(first) || !valid(second) || (sub(first) && sub(second)) ||
          (idForSwap !== "6205" && (first !== 0 || !deck.characters.some(c => c.slot === second && c.position === "back"))))
        throw new Error("交代できる生存メンバーを選択してください");
      if (idForSwap === "202751" && deck.characters.some(c => c.masterId === "3030182000"))
        throw new Error("ルリアがいる場合は使用できません");
      exchange = { id: idForSwap, slots: swap };
    }
    const target = request.action.characterSlot;
    if (request.action.abilityId === "202991" && deck.characters.some(c => c.position === "front" &&
      !defeated.includes(c.slot) && (request.characters.find(a => a.characterSlot === c.slot)?.chargeGauge ?? 0) < 30))
      throw new Error("生存中の前衛全員の奥義ゲージが30%以上必要です");
    if (["200461","202701"].includes(request.action.abilityId)) {
      const hp = request.characters.find(c => c.characterSlot === target)?.currentHpPercent;
      if (!target || !hp || defeated.includes(target) || !deck.characters.some(c => c.slot === target && c.position === "front"))
        throw new Error("主人公以外の生存中の前衛が必要です");
      if (request.action.abilityId === "200461" && hp < 20) throw new Error("マッドバイタリティにはHP20%以上が必要です");
    } else if (["3030","class3-bishop:fixed:3"].includes(request.action.abilityId)) {
      const inBack = request.frontOrder && request.revivableReserve === target &&
        deck.characters.some(c => c.slot === target && c.position === "back");
      if (!target || (!defeated.includes(target) && !inBack) || quirk(target)?.noRevive)
        throw new Error("復活可能な戦闘不能の味方を選択してください");
    } else if (["7242","ex1-assassin:fixed:2","202691","200621"].includes(request.action.abilityId)) {
      if (!target || defeated.includes(target) || !deck.characters.some(c => c.position === "front" && c.slot === target)) {
        const skill = request.action.abilityId === "200621" ? "ディヴォーション" : request.action.abilityId === "202691" ? "プライマリ・ケア" : "バニッシュ";
        throw new Error(skill + "は生存中の主人公以外の前衛を選択してください");
      }
    } else if (["202411","977","613","201751","200161","200141"].includes(request.action.abilityId) ||
      (request.action.command === "medicine" && ["ex1-assassin:fixed:1","ex2-tormentor:fixed:1","202631"].includes(request.action.abilityId))) {
      if (target === undefined || defeated.includes(target) || (target !== 0 && !deck.characters.some(c => c.position === "front" && c.slot === target)))
        throw new Error("生存中の味方を選択してください");
    } else if (request.action.abilityId === "203651") {
      const hp = request.characters.find(c => c.characterSlot === target)?.currentHpPercent;
      if (!target || hp === undefined) throw new Error("血の誓印を結ぶ前衛を選択してください");
      if (hp <= 10 || (request.calculation.protagonistCurrentHpPercent ?? 100) <= 10)
        throw new Error("血の誓印は主人公と対象のHPがともに10%を超える場合に対応しています");
    } else if (target !== undefined) throw new Error("このアビリティに前衛指定は不要です");
    if (request.action.abilityId === "ex1-dancer:fixed:1" && (request.protagonistMaxHp === 1 || state.weaponCasts?.salsa === 10))
      throw new Error("最大HPが1のためアトラクト・サルサを使用できません");
    const hp = request.protagonistMaxHp === undefined ? undefined :
      Math.round(request.protagonistMaxHp * request.calculation.protagonistCurrentHpPercent / 100);
    const previousCt = state.enemyCt?.current ?? 0;
    const castEffects = state.weaponCasts?.blitzTurn === state.turn
      ? { ...battleEffects, jobAssassinPercent: 300 as const } : battleEffects;
    const useBreakBoost = protagonistConfig.jobId !== "140401" && selfStats.some(b => b.frame === "breakAssassin") &&
      (castEffects?.enemyInBreak || applySharedEnemyDebuffs(castEffects, currentEnemyDebuffs())?.enemyOnslaught);
    const useOdBoost = castEffects?.enemyInOverdrive && selfStats.some(b => b.frame === "daggerOD");
    const events = castWeaponAbility(request.action.abilityId, afterBounty => calculationFor({
      battleEffects: afterBounty === undefined ? castEffects : { ...castEffects, enemyBountyLevel: afterBounty },
      fighterSpiritLevel: state.fighterOrigin?.level, mythicalLancerLevel: state.mythicalLancerLevel }),
      deck, state, request.protagonistCharge.gauge, hp, debuffs, warnings, defeated, lineup, request.mode, random, target, request.reactionSettings,
      (input, element) => withJobCritical(input, rollJobCritical(input, element)), request.action.command, request.enemyBuffCount);
    const id = request.action.abilityId;
    if (rangerLevel && (weaponAbilityActions[id]?.dispel || id === "204611")) {
      if ((state.enemyCt?.current ?? 0) < previousCt) state.weaponCasts!.ranger!.reset = true;
      if (id === "origin1-ranger-origin:fixed:1" && rangerLevel >= 50 && !request.debuffSettings?.immune) {
        const name = debuffs.applyJobDebuff("azureMark");
        events.push({ sequence: events.length + 1, kind: "effect", actorPosition: 0, name, effect: "azure-mark", value: 0 });
      }
      if (rangerLevel >= 40) grantStats(state, deck, defeated, "sentinel", {}, warnings);
      events.push({ ...jobFollowUp(withJobCritical(calculationFor({})), "sentinel"), sequence: events.length + 1 });
    }
    const category = id === "ex1-mechanic:fixed:2" ? maneuvers[companionAction(state.weaponCasts?.companion)].category : jobCategories[id];
    if (category === "ダメージ") countDelta(state,deck.protagonist.elementCode);
    if (category === "ダメージ" || category === "弱体") addNote("hope");
    else if (category === "強化" || weaponAbilityActions[id]?.healing || id === "203891") addNote("harmony");
    if (id === "203443" || id === "203521" || id === "202621") {
      const seal = id === "203443" && state.weaponCasts?.realm === 0;
      const source = id === "203521" ? "無双張手" : seal ? "五行封印" : "呪々相乗";
      const previous = state.artifactTaken;
      const applied = (previous?.percent ?? 0) <= (id === "202621" ? 10 : 30) && debuffs.jobLands(100);
      if (applied) {
        state.artifactTaken = id === "202621"
          ? { source: "酷刑", percent: 10, remaining: 20, expiresOnTurn: state.turn + 2 }
          : { source, percent: 30, remaining: seal ? 18 : 6, expiresOnTurn: state.turn + 1 };
        events.push({ sequence: events.length + 1, kind: "effect", actorPosition: 0, name: "被ダメージUP・残り" + state.artifactTaken.remaining + "回",
          effect: "weapon-buff", value: state.artifactTaken.percent, grantsArtifactTaken: true });
      }
    }
    if (events.some(e => e.kind === "manual-ability" || e.kind === "automatic-ability")) {
      if (state.weaponCasts?.guidance) delete state.weaponCasts.guidance;
      if (state.weaponCasts?.blitzTurn === state.turn) delete state.weaponCasts.blitzTurn;
      consumeSharp(state.assassin, 0);
      if (useBreakBoost || useOdBoost)
        state.statBuffs = state.statBuffs?.filter(b => !(useBreakBoost && b.frame === "breakAssassin") && !(useOdBoost && b.frame === "daggerOD"));
    }
    const shots = ammo && shotGroups(request.action.abilityId, ammo.left);
    if (shots || ["201101","7228","204071"].includes(request.action.abilityId)) {
      immediate = { scope: request.action.abilityId === "7228" ? "party" : "protagonist", volleys: shots, cast: events };
    } else return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "weapon-ability-use-v1",
      turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0,
      damageCompleteness: "partial", endState: state,
      ...(exchange ? { exchange } : {}),
      events: [...events, ...afterSkill(events.length, request.action.abilityId !== "class4-lumberjack:fixed:1" &&
        (state.weaponCasts?.readyOnTurn[request.action.abilityId] ?? 0) > state.turn)], warnings: [...warnings] };
  }
  if (request.action?.kind === "fighter-ability") {
    if (!fighter || !request.protagonistCharge) throw new Error("オリファイと主人公ゲージ設定が必要です");
    if (request.action.ability !== "weapon-burst" && deck.protagonist.job?.level !== 50) throw new Error("このアビリティはLv50オリファイ専用です");
    if (defeated.includes(0)) throw new Error("戦闘不能の主人公はアビリティを使用できません");
    state.fighterOrigin = configureFighterAbilities(state.fighterOrigin!, loadout ?? state.fighterOrigin?.abilities?.loadout ?? []);
    const previous = state.fighterOrigin!;
    const effects = manualEffects(0, { ...request.calculation.battleEffects,
      elementAttackPercent: (request.calculation.battleEffects?.elementAttackPercent ?? 0) + (state.weaponCharge?.darkAttackStacks ?? 0) * 10,
    });
    const input = calculationFor({ fighterSpiritLevel: previous.level, battleEffects: effects });
    const cast = castFighterAbility(previous, state.turn, request.protagonistCharge.gauge, request.action.ability,
      "manual", true, { calculation: request.action.ability === "beast-fang" ? withJobCritical(input) : input, elapsedSeconds, jobLevel: deck.protagonist.job?.level ?? 1 });
    for (const issue of cast.event.preAttenuationDamage?.issues ?? []) warnings.add(issue);
    state.fighterOrigin = cast.state;
    state.protagonistHitCount += cast.event.hitCount;
    if (cast.event.hitCount) consumeSharp(state.assassin, 0);
    warnings.add(FIGHTER_ABILITY_WARNING);
    const events = [{ ...cast.event, sequence: 1 },
      { sequence: 2, kind: "effect" as const, actorPosition: 0, name: "アビ使用後の主人公奥義ゲージ", effect: "charge-ready" as const, value: cast.gauge,
        chargeCost: Math.max(0, request.protagonistCharge.gauge - cast.gauge) },
      ...(previous.level !== cast.state.level ? [{ sequence: 3, kind: "effect" as const, actorPosition: 0, name: "闘心Lv", effect: "fighter-spirit-level" as const, value: cast.state.level }] : [])];
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "composition-fighter-origin-abilities-v1", turn: state.turn,
      elapsedSeconds, advancesTurn: false, damageCompleteness: "partial", tripleAttackActions: 0,
      endState: state, events, warnings: [...warnings] };
  }
  function broomRecovery(received: boolean) {
    if (!received || defeated.includes(0) || !magic || magic.mp >= 15 ||
        emblemSkill !== "broom" || mainWeapon?.emblem !== "天聖") return "";
    magic.mp++;
    return "・黒猫の極み・天聖 MP＋1（MP" + magic.mp + "）";
  }
  if (request.action?.kind === "wind-ability") {
    const { abilityId, characterSlot } = request.action;
    const actor = deck.characters.find(c => c.slot === characterSlot && c.position === "front");
    if (!actor || actor.masterId !== windAbilities[abilityId].owner || (actor.level ?? 0) < 80 ||
        defeated.includes(characterSlot) || !request.characters.some(c => c.characterSlot === characterSlot && c.currentHpPercent > 0))
      throw new Error("アビリティに対応する生存中の前衛（Lv80以上）を選択してください");
    const category = windAbilities[abilityId].category;
    if (category === "damage") countDelta(state,actor.elementCode);
    if (category !== "field") addNote(category === "buff" || category === "healing" ? "harmony" : "hope");
    if (isWindBuff(abilityId)) {
      const living = [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]
        .filter(s => !defeated.includes(s));
      const received = abilityId === "espoir" || (abilityId === "222341" && request.action.targetSlot === 0) ||
        (abilityId === "222331" && !!state.allyBuffs?.[characterSlot]?.["6945"]);
      const events = castWindBuff(abilityId, actor, state, living, request.action.targetSlot, warnings);
      events[0].name += broomRecovery(received);
      return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: "wind-ability-v1", ...malletCast(actor, windAbilities[abilityId].number),
        turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state,
        events: [...events, ...afterSkill(events.length)], warnings: [...warnings] };
    }
    if (request.action.targetSlot !== undefined) throw new Error("ダメージアビリティの味方対象は指定できません");
    const effects = manualEffects(characterSlot);
    const events = castWindDamage(abilityId, characterSlot, state,
      element => {
        const input = calculationFor({ attacker: { characterSlot }, battleEffects: effects }, element);
        return withJobCritical(input, rollJobCritical(input, element));
      }, debuffs, warnings,
      actor, request.mode, random, !!request.debuffSettings?.immune);
    consumeSharp(state.assassin, characterSlot);
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "wind-ability-v1", ...malletCast(actor, windAbilities[abilityId].number),
      turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state,
      events: [...events, ...afterSkill(events.length)], warnings: [...warnings] };
  }
  function rollSkillCritical(actor: typeof ilsaCharacter, calculation: NormalAttackCalculationRequest, automatic = false) {
    const target = calculation.enemy.elementCode;
    if (!actor || !(target === "7" || calculation.battleEffects?.piercingSight ||
      calculation.battleEffects?.lastStorm || elementalSuperiorityPercent(characterWeaponActor(actor).elementCode, target) > 0)) return 0;
    // Automatic skills previously skipped LB and mastery. Keep their existing behavior.
    return rollCharacterCritical(automatic ? [] : actor.limitBonuses?.criticalLevels ?? [], request.mode, random,
      automatic ? [] : masteryCriticalRates(actor), artifactCriticalRates(actor));
  }
  if (request.action?.kind === "ilsa-ability") {
    const { ability, characterSlot } = request.action;
    if (!ilsaCharacter || ilsaCharacter.slot !== characterSlot || (ilsaCharacter.level ?? 0) < 80) throw new Error("Lv80以上の前衛浴衣イルザを選択してください");
    if (defeated.includes(characterSlot)) throw new Error("戦闘不能のイルザはアビリティを使用できません");
    if (!request.characters.some((entry) => entry.characterSlot === characterSlot && entry.currentHpPercent > 0)) throw new Error("イルザの生存時HP設定が必要です");
    const previous = state.ilsa!;
    const next = castIlsaAbility(previous, state.turn, ability);
    addNote(ability === 2 ? "hope" : "harmony");
    if (ability === 2) countDelta(state,ilsaCharacter.elementCode);
    // Resolve skill 2 damage against the state BEFORE its own DEF Down is applied.
    const calculation = ability === 2 ? withJobCritical(calculationFor({ attacker: { characterSlot }, battleEffects: manualEffects(characterSlot) })) : undefined;
    const lbCriticalPercent = calculation ? rollSkillCritical(ilsaCharacter, calculation) : 0;
    const damage = calculation ? calculateIlsaDamage(calculation, "ability", previous.flowers, lbCriticalPercent) : undefined;
    for (const issue of damage?.issues ?? []) warnings.add(issue);
    state.ilsa = next;
    recordCharacterCast(state, ilsaCharacter, ilsaCategories[ability - 1], next.readyOnTurn[ability - 1] - state.turn);
    if (ability === 1 && artifactValue(ilsaCharacter, "first_ability_hp_cost_cooldown_reduction")) next.readyOnTurn[0]--;
    if (damage) consumeSharp(state.assassin, characterSlot);
    const name = ["ウォー・エターナル", "ウェイジズ・オブ・シン＋", "ディヴァ・サタニカ"][ability - 1]
      + broomRecovery(ability === 1 && deck.protagonist.elementCode === "6");
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "composition-ilsa-v4", ...malletCast(ilsaCharacter, ability), turn: state.turn,
      elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state, warnings: [...warnings],
      events: [damage ? { sequence: 1, kind: "manual-ability" as const, actorPosition: characterSlot, name, hitCount: 1, damage, ...(lbCriticalPercent ? { lbCriticalPercent } : {}) }
        : { sequence: 1, kind: "effect" as const, effect: "ability-used" as const, actorPosition: characterSlot, name, value: ability },
        ...afterSkill(1)],
    };
  }
  const windCharge = new Map<number, { enabled: boolean; gauge: number }>();
  for (const actor of deck.characters) {
    if (actor.position !== "front" || defeated.includes(actor.slot)) continue;
    if (artifactCriticalRates(actor).length) warnings.add("AFクリティカルは各枠を独立抽選し、発動ごとに倍率＋30%として試算します。");
    if (masteryCriticalRates(actor).length || actor.limitBonuses?.criticalLevels?.some(level => level > 0)) {
      warnings.add("キャラのクリティカルLB・指輪・耳飾りは通常攻撃とダメージのある奥義の各行動で抽選し、連撃・分割・追撃で共有します。");
    }
    if (!Object.hasOwn(windActors, actor.masterId)) continue;
    const config = request.characters.find(c => c.characterSlot === actor.slot);
    const enabled = !immediate && (!!request.protagonistCharge?.enabled || getQuirk(actor) === "fang") && !config?.chargeSealed;
    if (enabled && config?.chargeGauge === undefined) throw new Error("前衛" + actor.slot + "の奥義ゲージが必要です");
    if (config?.chargeGauge !== undefined) windCharge.set(actor.slot, { enabled, gauge: config.chargeGauge });
  }
  const ilsaSettings = request.characters.find((entry) => entry.characterSlot === ilsaCharacter?.slot);
  if (request.ilsaChargeEnabled && ilsaCharacter && ilsaSettings?.chargeGauge === undefined) throw new Error("イルザの奥義ゲージが必要です");
  if (ilsaSettings?.chargeGauge !== undefined) warnings.add("イルザの通常TAゲージは固有−35%と武器の上昇量補正を合算。低下時の端数処理は暫定です。");
  const active = (id: string) => !defeated.includes(0) && weaponPlan.main.has(id);
  const afterNormal = normalSkills.some(active);
  const observed = request.calculation.weaponSkillState;
  const levels: NonNullable<typeof state.weaponLevels> = {};
  if (active("2353")) levels.burn = state.weaponLevels?.burn ?? 0;
  if (active("3017") || active("3015")) levels.thunderstruck = observed?.thunderstruck ?? state.weaponLevels?.thunderstruck ?? 0;
  if (active("3019")) levels.retribution = observed?.retribution ?? state.weaponLevels?.retribution ?? 0;
  const passiveSlots = request.reactionSettings?.passiveAllies
    ? deck.characters.filter(c => c.position === "front" && !supportsFrontAction(c.masterId, c.level)).map(c => c.slot) : [];
  if (passiveSlots.length) warnings.add("前衛" + passiveSlots.join("・") + "は被攻撃の検証のみ。通常行動と反撃ダメージは未加算です。");
  const actionRules = new Map<number, ActionRules>();
  const skipped = new Set(assassin?.skipped);
  const guards = immediate ? [] : [...new Set(request.reactionSettings?.guardSlots)].filter(slot =>
    !defeated.includes(slot) && !(slot === 0 && valor) && (slot === 0 || deck.characters.some(c => c.position === "front" && c.slot === slot)));
  for (const slot of guards) skipped.add(slot);
  const commander = shieldsworn && ml >= 20 && guards.includes(0);
  if (commander) warnings.add("シールドコマンダーでガード中の強化消去を無効化。盾数による弱体耐性の上昇量は未確認です。");
  if (valor) skipped.add(0);
  if (bout) for (const ally of deck.characters) if (ally.position === "front") skipped.add(ally.slot);
  for (const actor of deck.characters) {
    const slot = actor.slot;
    if (actor.position !== "front" || defeated.includes(slot) || passiveSlots.includes(slot)) continue;
    if (quirk(slot)?.stoneTurn === state.turn) skipped.add(slot);
    if (!actor.artifact) continue;
    const rules = artifactBattleEffects(actor)?.actions;
    if (!rules) continue;
    actionRules.set(slot, rules);
    const progress = actionProgressFor(state, slot);
    if (rules.skipCount && observed?.skipAttackSlots?.includes(slot)) skipped.add(slot);
    if (rules.sixChance && !skipped.has(slot) && !progress.sixReady && debuffRoll(request.mode, rules.sixChance, random))
      progress.sixReady = true;
  }
  function chargeStatId(weapon: NonNullable<ReturnType<typeof activeChargeWeapon>>) {
    if (weapon.chargeBuff) return weapon.chargeBuff;
    if (isWasserspeier(weapon.id) && protagonistConfig.jobId === "300301") return "wasser-ca";
    if (weapon.classWeapon && (weapon.classWeapon === emblemSkill || weapon.classWeapon === fixedSkill))
      return weapon.classWeapon + "-ca";
    if (weapon.forged?.stage === "elemental" && weapon.forged.family !== "kapilavastu")
      return weapon.forged.family + "-ca";
  }
  // Counts and critical rolls are decided before damage resolution. Keep the pre-CA state intact.
  function grantOugiCircle(circles: number[]) {
    const slot = Number(deck.protagonist.elementCode) - 1;
    circles[slot] = Math.min(2, circles[slot] + 1);
  }
  function reloadsOnCharge(weapon: ReturnType<typeof activeChargeWeapon>) {
    return weapon?.classWeapon === "johnDoe" ||
      (weapon?.forged?.family === "nebuchad" && weapon.forged.stage === "elemental") ||
      (protagonistConfig.jobId === "240301" && ml >= 20);
  }
  function spendTrine(current: typeof state) {
    if (protagonistConfig.jobId !== "240201" || !activeStats(current, 0, state.turn).some(b=>b.frame==="trine")) return false;
    current.statBuffs = current.statBuffs?.filter(b => b.slot || (b.frame !== "onceTA" && b.frame !== "trineCritical"));
    return true;
  }
  // Plan on a separate magazine. Both passes must see the pre-reload stock on each CA.
  const plannedAmmo = ammo && { ...ammo };
  let rollState = plannedAmmo && state.weaponCasts
    ? { ...state, weaponCasts: { ...state.weaponCasts, ammo: plannedAmmo } } : state;
  const previewStats = () => {
    if (rollState.statBuffs === state.statBuffs)
      rollState = { ...rollState, statBuffs: structuredClone(state.statBuffs ?? []) };
    return rollState;
  };
  const feedback = protagonistConfig.jobId === "270301" && !defeated.includes(0);
  const automaticChop = song && protagonistConfig.abilityIds?.includes("202861");
  const nextExecution = (level = 0) => Math.min(10, level + 1);
  const stackingMana = mana && ["burlona","agastia","europa","coco","qilin","hexa"].includes(mana.key);
  const nextManaLevel = (level: number) => Math.min(5, level + 1);
  // Preview the stocks in action order. The damage pass spends the actual cells.
  let plannedCells = state.weaponCasts?.cells ?? 0;
  const plan = generateBattleActions({ schemaVersion: 1, deckConfig: request.calculation.deckConfig,
    turns: request.state?.turn ?? 1, secondsPerTurn: request.secondsPerTurn, chargeAttack: false, manualAbilities: false,
    multiattack: { mode: "minimum", seed: 1 },
  }, { state, manaSkill: mana, frontOrder: request.frontOrder, ammo: plannedAmmo, windCharge, passiveSlots, instantAttack: immediate?.scope, volleys: immediate?.volleys, skipAttackSlots: [...skipped], weaponDoubleAction: !!bout || !!state.assassin?.doubleStrike || state.turn < (state.weaponCasts?.diptychUntil ?? 0) ||
      state.weaponCasts?.xiphosTurn === state.turn || (shieldsworn && state.weaponCasts?.defenderTurn === state.turn) ||
      (active("3017") && levels.thunderstruck === 10) || (active("1836") && observed?.multistrike === true),
    calculationContext: request.calculation, protagonistCharge: request.protagonistCharge && {
      ...request.protagonistCharge, enabled: !immediate && (heel || request.protagonistCharge.enabled) && !selfStats.some(b => b.frame === "enmityCover" || b.frame === "martial") &&
        (!request.protagonistCharge.sealed || calculateOtherWeaponSkills(deck).chargeSealImmune),
    },
    landsCharacterAbility: debuffs.landsCharacterAbility,
    chargeSlowLands: debuffs.chargeSlowLands,
    resolveCalculation: (patch, fighter, fang) => {
      const input = calculationFor(patch, undefined, fighter);
      return fang ? withJobCritical(input) : input;
    },
    ilsaCharge: ilsaSettings?.chargeGauge === undefined ? undefined : { enabled: !immediate && (request.ilsaChargeEnabled || getQuirk(ilsaCharacter) === "fang") && !ilsaSettings.chargeSealed, gauge: ilsaSettings.chargeGauge },
    guaranteedCritical: () => {
      const preview = normals.at(-1);
      return !!preview?.lbCriticalPercent || !!preview?.result.guaranteedCriticalBodyDamageDistribution
        || preview?.result.criticalBodyDamage?.effectiveWeaponSkillCriticalRatePercent === 100;
    },
    resolveProc: rate => request.mode === "downside" ? rate === 100 : request.mode === "upside" ? rate > 0 : random() < rate / 100,
    fangEcho: slot => quirk(slot)?.fangTurn === state.turn,
    apsarasEcho: mastery.echo,
    sleepEcho: emblemSkill === "chanteuse" && mainWeapon?.emblem === "魔獄" && currentEnemyDebuffs().shared.some(d => d.kind === "sleep"),
    steadyEcho: emblemSkill === "maverick" && mainWeapon?.emblem === "天聖" && currentEnemyDebuffs().shared.some(d => d.kind === "steadyAim"),
    heroPursuit: () => fixedSkill === "tallTales" && song ? 30
      : fixedSkill === "mezieres" ? 5 * mounted
      : fixedSkill === "reboot" ? 10 * plannedCells
      : emblemSkill === "rudolfina" && mainWeapon?.emblem === "天聖"
      ? (activeStats(rollState, 0, state.turn).find(b => b.frame === "dance")?.amount ?? 0) * 2
      : emblemSkill === "helmholtz" && mainWeapon?.emblem === "魔獄" && selfStats.some(b => b.frame === "jet") ? 50 : 0,
    diademFlurry: () => diadem && awakenedSkill === "diadem" && (state.weaponCasts?.surplus ?? 0) >= 5,
    storytellerProc: emblemSkill === "storyteller" && mainWeapon?.emblem === "魔獄",
    weaponBounty: (source, attempts, sequence) => {
      const result = rollBounty(source,deck.protagonist.job,bountyLevel,attempts,bountyWeapon(),
        request.reactionSettings ?? {},request.mode,random,activeStats(state,0,state.turn).some(b=>b.frame==="parfait"));
      if (result.assumed) warnings.add("ダイアデム奥義のトレハン基礎値未指定時は下振れで失敗、通常・上振れは耐性のみ反映します。");
      if (source !== "diadem") warnings.add("オリバー・浄瑠璃の奥義と魔獄はトレハン基礎値100にジョブ補正・現在Lv・専用耐性を適用する仮定です。");
      if (!result.successes) return 0;
      weaponBountyRolls.set(sequence, result.successes);
      return gainWeaponBounty(result.successes);
    },
    normalArtifact: () => normals.at(-1)?.result.characterArtifact?.actions,
    previewDryReload: () => spendTrine(rollState),
    previewCharge: feedback ? slot => grantFeedback(previewStats(), slot, !slot && ml >= 20) : undefined,
    previewManatura: () => {
      // Only a paid or otherwise successful trigger changes later multiattack rolls.
      const current = rollState.weaponCasts?.mana;
      if (stackingMana && current && rollState.weaponCasts)
        rollState = { ...rollState, weaponCasts: { ...rollState.weaponCasts,
          mana: { ...current, stacks: nextManaLevel(current.stacks) } } };
    },
    previewNormalAttack: (slot, count) => {
      if (!slot && plannedAmmo) spendTrine(rollState);
      if (!slot && relic && plannedCells) plannedCells--;
      if (masquerade && count > 1) gainDance(previewStats(), slot, count - 1);
      if (!slot && automaticChop) grantStats(previewStats(), deck, defeated, "202861", {}, warnings);
    },
    previewWeaponCharge: (weapon, circles) => {
      // Plan against the generator's copy. Damage resolution replays each grant in order.
      if (weapon.classWeapon === "garrote" && protagonistConfig.jobId === "260301") {
        const casts = rollState.weaponCasts ?? { readyOnTurn: {} };
        rollState = { ...rollState, weaponCasts: { ...casts, execution: nextExecution(casts.execution) } };
      }
      if (relic) {
        if (weapon.classWeapon === "reboot" && fixedSkill === "reboot") plannedCells = Math.min(5, plannedCells + 2);
        if (plannedCells && protagonistConfig.abilityIds?.includes("203281")) plannedCells--;
      }
      if (circles && protagonistConfig.jobId === "210301" && state.weaponCasts) {
        grantOugiCircle(circles);
        rollState = { ...rollState, weaponCasts: { ...state.weaponCasts, circles } };
      }
      const id = chargeStatId(weapon);
      if (id) grantStats(previewStats(), deck, defeated, id, {}, warnings);
      if (plannedAmmo && reloadsOnCharge(weapon)) plannedAmmo.left = 6;
    },
    resolveAttackCount: (position, patch, guaranteed, fighter, volley) => {
    // Preserve this action's buffs for recalculation, then spend them before a double strike.
    const progress = state.actionProgress?.[position];
    if (progress && patch.attacker) patch.attacker.artifactActions = structuredClone(progress);
    if (!position && plannedAmmo) {
      const echo = activeStats(rollState, 0, state.turn).find(b=>b.frame==="johnEcho");
      if (echo) {
        const effects = patch.battleEffects ??= {};
        effects.abilityNormalPursuitPercent = Math.max(effects.abilityNormalPursuitPercent ?? 0, echo.amount);
      }
    }
    const input = calculationFor(patch, undefined, fighter);
    const jobCritical = rollJobCritical(input, undefined, rollState);
    const response = calculateNormalAttackFromRequest(withJobCritical(input, jobCritical));
    const result = response.result;
    if (progress) {
      if (result.characterArtifact?.actions.flurry) progress.spentFlurry = true;
      if (result.characterArtifact?.actions.targeted) progress.spentEcho = true;
      delete progress.sixReady;
    }
    normals.push({ result, jobCritical, lbCriticalPercent: rollCharacterCritical(result.characterCriticalLevels ?? [], request.mode, random, result.characterMasteryCriticalRates, result.characterArtifactCriticalRates) });
    for (const issue of response.deckResolutionIssues) warnings.add(JSON.stringify(issue));
    for (const issue of result.attacker?.unresolvedInputs ?? [])
      if (issue !== "character-critical-lb-non-proc") warnings.add(String(issue));
    if (volley !== undefined) return volley;
    if (position === 0 && relicKind === "1" && plannedCells) return 3;
    if (position === 0 && selfStats.some(b => b.frame === "noMulti")) return 1;
    if (guaranteed === 3 || (position !== 0 && hasOath(state, position))) return 3;
    // Explicit rates reproduce recorded attacks in the examples and simulation tests.
    const configured = request.characters.find((entry) => entry.characterSlot === position)?.rates;
    let resolvedRates = position === 0 ? result.multiattackRates : configured;
    if (position !== 0 && !resolvedRates && result.characterWeaponRates) {
      const actor = deck.characters.find(c => c.position === "front" && c.slot === position);
      if (actor) {
        const element = actor.elementCode ?? (Object.hasOwn(windActors, actor.masterId) ? "4" : "6");
        const crest = activeExtinctionCrest(protagonistConfig.memorialItems, element);
        const modifiers = element === deck.protagonist.elementCode ? request.calculation.modifiers : undefined;
        resolvedRates = characterMultiattackRates(actor, result.characterWeaponRates, {
          extinctionCrestDoubleAttackRatePercent: modifiers?.extinctionCrestDoubleAttackRatePercent ?? crest?.doubleAttack,
          extinctionCrestTripleAttackRatePercent: modifiers?.extinctionCrestTripleAttackRatePercent ?? crest?.tripleAttack,
        }, request.characters.find(c => c.characterSlot === position)?.currentHpPercent);
      }
    }
    if (!resolvedRates) {
      if (request.mode === "normal") throw new Error(`前衛${position}の連撃率は自動合成未対応です。「連撃・開始時の強化」で実効DA/TA率を入力するか、比較シナリオを選択してください`);
      warnings.add(`前衛${position}：連撃率未入力のため確定連撃のみを制約とする比較シナリオです。総ダメージの上下限ではありません。`);
      return request.mode === "upside" ? 3 : guaranteed;
    }

    const buffs = configured ? undefined : result.characterArtifact?.actions;
    const multi = stats(position).multi;
    const elegante = protagonistConfig.jobId === "180301" && ml >= 20 && !defeated.includes(0) ? input.battleEffects?.buffCount : 0;
    const bonus = multiattackBuffs(rollState, position, state.turn, patch.battleEffects?.attackActionNumber, elegante, cavalry === "6", protagonistConfig.jobId, request.reactionSettings?.dancerDA);
    if ("sumo" in bonus && bonus.sumo && result.multiattackRates)
      resolvedRates = { ...resolvedRates, ...sumoRateBase(result.multiattackRates, !!bonus.forcedTA) };
    if (!position && freikugel >= 100 && (input.battleEffects?.enemyInBreak || input.battleEffects?.enemyOnslaught)) {
      if (freikugel >= 150) return 3;
      bonus.da += 75;
      bonus.ta += 30;
    }
    if (emblemSkill === "maverick" && mainWeapon?.emblem === "魔獄" && (state.weaponCasts?.twilightUntil ?? 0) > elapsedSeconds) {
      bonus.da += 15;
      bonus.ta += 10;
    }
    const parfaitStatus = activeStats(state, position, state.turn).find(b => b.frame === "parfait");
    const parfait = parfaitStatus ? bountyLevel : 0;
    const surplus = parfaitStatus?.amount === 2 ? state.weaponCasts?.surplus ?? 0 : 0;
    const manaRates = manaBonus(rollState,deck,position);

    const bravery = !position && emblemSkill === "originalSin" && mainWeapon?.emblem === "英勇" ? Math.min(50, weakCount() * 5) : 0;
    const circles = !position && emblemSkill === "tetra" && mainWeapon?.emblem === "天聖"
      ? Math.min(100, (rollState.weaponCasts?.circles?.reduce((n, v) => n + v, 0) ?? 0) * 10) : 0;
    const da = Math.min(100, resolvedRates.doubleAttackRatePercent + manaRates.da + parfait * 20 + (buffs?.da ?? 0) + multi + bonus.da + bravery + circles);
    const ta = Math.min(100, resolvedRates.tripleAttackRatePercent + manaRates.ta + (parfait + surplus) * 5 + (buffs?.ta ?? 0) + multi + bonus.ta + circles + (quirk(position)?.fangTurn === state.turn ? 100 : 0));
    const count = request.mode === "downside" ? (ta === 100 ? 3 : da === 100 ? 2 : 1)
      : request.mode === "upside" ? (ta > 0 ? 3 : da > 0 ? 2 : 1)
      : random() < ta / 100 ? 3 : random() < da / 100 ? 2 : 1;
    return Math.max(guaranteed, count);
  } });
  let index = 0;
  const turn = plan.turns[0];
  // Attack counts use the live levels during planning. Replay those rolls in order for damage.
  if (weaponBountyRolls.size) {
    bountyLevel = initialBounty;
    if (initialSurplus === undefined) delete state.weaponCasts!.surplus;
    else state.weaponCasts!.surplus = initialSurplus;
  }
  let tripleChanged = false;
  let defenseChanged = false;
  function consumeJomsborgCap(slot: number) {
    const buffs = state.statBuffs;
    if (!buffs?.some(b => b.frame === "jomsCap" && b.slot === slot)) return;
    state.statBuffs = buffs.filter(b => b.frame !== "jomsCap" || b.slot !== slot);
    defenseChanged = true;
  }
  const autoFang = protagonistConfig.jobId === "100301" && protagonistConfig.abilityIds?.includes("202071")
    && state.turn < (state.weaponCasts?.woolUntil ?? 0);
  type FollowUp = ReturnType<typeof manaDamage> | ReturnType<typeof weaponAbilities>[number] | ReturnType<typeof jobFollowUp> |
    (ReturnType<typeof berserkerFang> & { kind: "automatic-ability"; abilityId: "202071" });
  const followUps = new Map<number, FollowUp[]>();
  const prowessTaken = new Set<number>();
  type ChargeEffect = { effect: "syringe" | "self-heal" | "party-heal" | "party-shield" | "party-clear" | "charge-extra-hits"; name: string;
    value: number; healingPercent?: number; expiresOnTurn?: number;
    ailment?: "syringePoison" | "syringeBlind" | "syringeSleep" | "syringeStun" };
  const chargeEffects = new Map<number, ChargeEffect[]>();
  function chargeHeal(sequence: number, party: boolean, percent: number, cap: number, name: string) {
    const { healingCap, healingPercent } = triggeredHeal(percent, cap);
    chargeEffects.set(sequence, [...(chargeEffects.get(sequence) ?? []),
      { name: name + "・HP回復", effect: party ? "party-heal" : "self-heal", value: healingCap, healingPercent }]);
  }
  if (!immediate && state.assassin) state.assassin.rest = false;
  const companion = protagonistConfig.jobId === "290201" && !defeated.includes(0) ? state.weaponCasts?.companion : undefined;
  const unit = companion?.unit ?? "assault";
  const activeUnit = companion && companion.energy >= units[unit].energy ? unit : undefined;
  let assault = activeUnit === "assault" || activeUnit === "bomber" || activeUnit === "tri" ? activeUnit : undefined;
  if (companion && !activeUnit) companion.energy = 0;
  const actions = turn.events.map((event) => {
    // Recalculations and follow-ups see Fang only after the hit that applied it.
    if (event.kind === "fighter-ability" && event.debuffOutcome === "hit") currentFighterState = turn.endState.fighterOrigin;
    // A dry attack consumes Trine. The Bullet Reload ability does not.
    if (event.kind === "effect" && event.effect === "ammo-reload" && ammo) {
      ammo.left = 6;
      spendTrine(state);
    }
    if (event.kind === "effect" && event.effect === "fighter-full-heal") protagonistFullyHealed = true;
    if (event.kind === "effect" && event.effect === "manatura" && mana && state.weaponCasts?.mana) {
      const progress = state.weaponCasts.mana;
      const hits: ReturnType<typeof manaDamage>[] = [];
      if (mana.key === "hexa") {
        for (const element of ["1","2","3","4","5","6"])
          hits.push(manaDamage(mana,withJobCritical(calculationFor({},element)),element,1));
      } else if (mana.hits) hits.push(manaDamage(mana,withJobCritical(calculationFor({},mana.element))));
      if (mana.key === "agastia" && event.name.endsWith("奥義後") &&
          countActiveBuffs(state,{slot:0},state.turn) + (progress.stacks ? 4 : 0) >= 12)
        hits.push(manaDamage(mana,withJobCritical(calculationFor({})),undefined,10,1,111250));
      if (hits.length) {
        followUps.set(event.sequence,hits);
        turn.endState.protagonistHitCount += hits.reduce((n,h) => n + h.hitCount,0);
      }
      if (stackingMana) progress.stacks = nextManaLevel(progress.stacks);
      switch (mana.key) {
        case "schalk":
          debuffs.applyJobDebuff(mana.enhanced ? "manaAttack" : "chaosAttack");
          debuffs.applyJobDebuff(mana.enhanced ? "manaDefense" : "chaosDefense");
          break;
        case "leviathan": debuffs.applyJobDebuff("submerged"); break;
        case "ouroboros": debuffs.applyJobDebuff("chaosDefense"); break;
        case "europa": debuffs.applyJobDebuff("glaciate",10000); break;
        case "perfida": debuffs.applyCharacterDebuff("stackResistance",100); break;
        case "hexa": for (const kind of haloKinds) debuffs.applyJobDebuff(kind); break;
        case "octavia":
          debuffs.applyJobDebuff("halo2");
          progress.storage = Math.min(3,progress.storage+1);
          break;
        case "mimic": {
          const attempts = request.mode === "downside" ? 0 : mana.enhanced ? 2 : 1;
          countSurplus(state.weaponCasts,bountyLevel,attempts);
          const gain = Math.max(0,Math.min(9-bountyLevel,attempts));
          bountyLevel += gain;
          return { ...event, effect:"bounty" as const, value:gain };
        }
      }
      defenseChanged = true;
      return { ...event, manaKey:mana.key, enhanced:mana.enhanced };
    }
    if ((event.kind === "normal" || event.kind === "charge-attack") && event.actorPosition &&
        activeStats(state, event.actorPosition, state.turn).some(b => b.frame === "backingLead")) {
      const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "backing");
      followUps.set(event.sequence, [{ ...hit, actorPosition: event.actorPosition }]);
    }
    if (event.kind === "normal") {
      // Plague Arrow and other follow-ups can change the count before the next action.
      const sherwood = !event.actorPosition && protagonistConfig.jobId === "440301" && /^1040710[0-5]00$/.test(mainWeapon?.masterId ?? "")
        ? Math.min(50, weakCount() * 5) : 0;
      const garrotePercent = !event.actorPosition && garrote === "魔獄" ? (state.weaponCasts?.execution ?? 0) * 5 : 0;
      const tetra = emblemSkill === "tetra" && mainWeapon?.emblem === "英勇" &&
        (applyStats(state, event.actorPosition, state.turn, request.calculation.battleEffects)?.elementAttackPercent ?? 0) > 0;
      if (!event.actorPosition && ammo) fireRounds(ammo, event.attackCount, state.turn);
      if (hasBout && !defeated.includes(0) && !state.weaponCasts?.readyOnTurn["203541"]) {
        const ally = deck.characters.find(c => c.slot === event.actorPosition);
        if (!event.actorPosition || (ally && ally.elementCode === deck.protagonist.elementCode &&
          (characterStatProfile(ally.masterId) ?? characterWeaponTraits(ally.masterId)).weaponKinds.includes("7"))) {
          const casts = state.weaponCasts ??= { readyOnTurn: {} };
          casts.boutStandby = Math.max(1, (casts.boutStandby ?? (heroSkill === "sumo" ? 6 : 11)) - 1);
        }
      }
      const { result: preview, lbCriticalPercent, jobCritical } = normals[index++];
      // Resolve the current action before stacking. Recalculate later actions without rerolling attack counts.
      const claw = event.attackCount >= 2 && deck.effectiveWeaponSkillEffects?.some(e => e.pendulumCondition?.kind === "multiattack");
      let calculation = preview;
      const trample = event.actorPosition === 0 && event.attackCount === 3 && hasTrample(deck);
      if (claw || trample || defenseChanged || (tripleChanged && event.actorPosition === 0)) {
        const input = calculationFor(event.calculationPatch);
        if (claw || trample) input.battleEffects = { ...input.battleEffects, normalAttackCount: event.attackCount };
        calculation = calculateNormalAttackFromRequest(withJobCritical(input, jobCritical)).result;
      }
      consumeJomsborgCap(event.actorPosition);
      // The triggering TA uses the old stacks, but its automatic abilities already use the new ones.
      if (event.actorPosition === 0 && event.attackCount === 3 &&
          mainWeapon?.masterId === "1040118000" && (mainWeapon.level ?? 0) >= 100) {
        grantStats(state, deck, defeated, "mitrah-ta", {}, warnings);
        defenseChanged = true;
      }
      const bountyRoll = weaponBountyRolls.get(event.sequence);
      if (bountyRoll) {
        gainWeaponBounty(bountyRoll);
        defenseChanged = true;
      }
      consumeSharp(state.assassin, event.actorPosition);
      if (event.actorPosition === 0 && active("1114") && debuffs.arachne()) defenseChanged = true;
      if (mailBreak && !event.actorPosition && event.attackCount >= 2 && debuffRoll(request.mode,mailBreakChance ?? 0,random)) {
        debuffs.applyJobDebuff("mailBreak");
        defenseChanged = true;
      }
      if (!event.actorPosition && diadem && (state.weaponCasts?.banquetEnd ?? 0) > state.turn &&
          protagonistConfig.abilityIds?.includes("202731")) {
        const input = withJobCritical(calculationFor(event.calculationPatch));
        const hits = [jobFollowUp(input, "knife")];
        if (bountyLevel) hits.push(jobFollowUp(input, "knifeExtra", false, Math.min(5, Math.ceil(bountyLevel / 2))));
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), ...hits]);
        turn.endState.protagonistHitCount += hits.reduce((n,h) => n + h.hitCount, 0);
        grantStats(state, deck, defeated, "202731", {}, warnings);
      }
      // Only the water variant currently carries the catalog skill 2588.
      if (heroSkill === "lux" && !active("2588") && !defeated.includes(0) && event.attackCount === 3 && hasOath(state, event.actorPosition)) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "luxOath");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), { ...hit, actorPosition: event.actorPosition, weaponSkillId: "2588" }]);
        if (!event.actorPosition) turn.endState.protagonistHitCount++;
      }
      if (afterNormal && (event.actorPosition === 0 || (active("2588") && hasOath(state, event.actorPosition)))) {
        const procs = weaponAbilities(withJobCritical(calculationFor(event.calculationPatch)), "normal", event.attackCount);
        for (const proc of procs) {
          for (const issue of proc.damage?.issues ?? []) warnings.add(issue);
          if (proc.weaponSkillId === "2353") levels.burn = debuffs.burn();
          if (proc.weaponSkillId === "3017") {
            levels.thunderstruck = debuffs.shock(1);
            debuffs.resistance();
          }
          Object.assign(turn.endState, countWeaponAbilityHits(turn.endState.protagonistHitCount,
            turn.endState.mythicalLancerLevel, proc.hitCount, deck.protagonist.job?.masterId === "190501" && (deck.protagonist.job.level ?? 0) >= 20));
        }
        if (procs.length) followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), ...procs]);
      }
      if (!event.actorPosition && state.weaponCasts?.bladeEnergy) state.weaponCasts.bladeEnergy--;
      if (!event.actorPosition && selfStats.some(b => b.frame === "returning")) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "returning");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        if (turn.enemyCtBeforeAction?.current && debuffs.slowLands()) {
          drainEnemyCt(turn.enemyCtBeforeAction);
          turn.endState.enemyCt = { ...turn.enemyCtBeforeAction };
          if (!immediate) advanceEnemyCt(turn.endState.enemyCt, request.calculation.battleEffects);
        }
      }
      if (sumo && !event.actorPosition && (sumoBuffs >= 18 || state.weaponCasts?.champ)) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "combatProwess", !!state.weaponCasts?.champ);
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        debuffs.applyJobDebuff("slapDefense");
        if (debuffs.jobLands(100)) prowessTaken.add(event.sequence);
        defenseChanged = true;
      }
      const execution = state.weaponCasts?.execution ?? 0;
      if (!event.actorPosition && execution >= 5 && protagonistConfig.abilityIds?.includes("202601")) {
        for (let i = 0; i < (execution >= 7 ? 2 : 1); i++) {
          const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "mortalVenom");
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
          turn.endState.protagonistHitCount += hit.hitCount;
          debuffs.venom();
        }
        defenseChanged = true;
      }
      if (!event.actorPosition && state.weaponCasts?.arrowType === "病魔") {
        const kinds = ["diseaseAttack","diseaseDefense","diseaseAccuracy","corrosion","forfeit"] as const;
        const index = request.mode === "downside" ? 0 : request.mode === "upside" ? 4 : Math.floor(random() * kinds.length);
        debuffs.applyJobDebuff(kinds[index]);
        debuffs.applyJobDebuff("chaosAttack");
        debuffs.applyJobDebuff("chaosDefense");
        debuffs.applyCharacterDebuff("toxicosis",100);
        defenseChanged = true;
      }
      if (!event.actorPosition && automaticChop) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "chop");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        grantStats(state, deck, defeated, "202861", {}, warnings);
        defenseChanged = true;
      }
      if (!event.actorPosition && event.attackCount === 3) {
        const match = selfStats.find(b => b.frame === "match");
        if (match) match.amount = Math.min(7, match.amount + 1);
      }
      if (!event.actorPosition && heel) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "heelNormal");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        debuffs.applyJobDebuff("gizokuAttack");
        debuffs.applyJobDebuff("gizokuDefense");
        defenseChanged = true;
      }
      if (!event.actorPosition && selfStats.some(b => b.frame === "lapinBack")) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "lapin");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (!event.actorPosition && selfStats.some(b => b.frame === "revival")) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "revival");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (!event.actorPosition && protagonistConfig.abilityIds?.includes("203871") && selfStats.some(b => b.frame === "sombrero")) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "pizzicato");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        debuffs.applyJobDebuff("pizzicato");
        if (heroSkill === "guitarron") for (const kind of repeatingDebuffs("202291",deck.protagonist.elementCode)) debuffs.applyJobDebuff(kind);
        debuffs.applyJobDebuff("tuning");
        defenseChanged = true;
      }
      if (!event.actorPosition && protagonistConfig.abilityIds?.some(id => id === "203141" || id === "202291")) {
        const input = calculationFor(event.calculationPatch);
        const id = protagonistConfig.abilityIds.includes("203141") ? "203141" : "202291";
        const enabled = id === "203141" ? (input.battleEffects?.enemyBountyLevel ?? 0) >= 5 :
          (input.battleEffects?.enemyDebuffCount ?? 0) >= 12;
        if (enabled) {
          const hit = jobFollowUp(withJobCritical(input), id === "203141" ? "chivalry" : "bleak");
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
          turn.endState.protagonistHitCount += hit.hitCount;
          for (const kind of repeatingDebuffs(id, deck.protagonist.elementCode)) debuffs.applyJobDebuff(kind);
          defenseChanged = true;
        }
      }
      if (!event.actorPosition && assault) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), assault);
        // Assault follows each normal action. Other AI parts still need a double-strike trial.
        if (assault !== "assault") assault = undefined;
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (!event.actorPosition && selfStats.some(b => b.frame === "muzzle" || b.frame === "talisman")) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), boogeyman ? "muzzle" : "talisman");
        if (!boogeyman) {
          debuffs.applyJobDebuff(lightningKinds[Number(deck.protagonist.elementCode) - 1]);
          defenseChanged = true;
        }
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (masquerade) gainDance(state, event.actorPosition, event.attackCount - 1);
      if (dancer && !event.actorPosition && event.attackCount >= 2) gainDancerStack(state,"sereneDance");
      if (!event.actorPosition && event.attackCount === 3 && (state.weaponCasts?.readyOnTurn["203241"] ?? 0) > state.turn)
        state.weaponCasts!.readyOnTurn["203241"]--;
      if (state.statBuffs?.some(b => b.slot === event.actorPosition && (b.frame === "boundlessSpear" || b.frame === "boundlessAxe")))
        state.statBuffs = state.statBuffs.filter(b => b.slot !== event.actorPosition || (b.frame !== "boundlessSpear" && b.frame !== "boundlessAxe"));
      if (!event.actorPosition && state.weaponCasts?.bloodSharp) {
        delete state.weaponCasts.bloodSharp;
        defenseChanged = true;
      }
      if (!event.actorPosition && state.statBuffs?.some(b => b.frame === "armsEcho"))
        state.statBuffs = state.statBuffs.filter(b => b.frame !== "armsEcho");
      if (state.statBuffs?.some(b => b.frame === "scratch" && b.slot === event.actorPosition))
        state.statBuffs = state.statBuffs.filter(b => b.frame !== "scratch" || b.slot !== event.actorPosition);
      if (state.statBuffs?.some(b => (b.frame === "onceTA" || b.frame === "trineCritical" || b.frame === "ravdosEcho") && b.slot === event.actorPosition))
        state.statBuffs = state.statBuffs.filter(b => (b.frame !== "onceTA" && b.frame !== "trineCritical" && b.frame !== "ravdosEcho") || b.slot !== event.actorPosition);
      if (event.actorPosition === 0 && state.weaponCasts?.cells && relic) {
        if (relicKind === "6") {
          const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "machine");
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
          turn.endState.protagonistHitCount += hit.hitCount;
        }
        if (--state.weaponCasts.cells === 0) defenseChanged = true;
      }
      if (event.actorPosition === 0 && state.statBuffs?.some(b => b.frame === "axeEcho")) {
        state.statBuffs = state.statBuffs.filter(b => b.frame !== "axeEcho");
        defenseChanged = true;
      }
      if (event.dawnProc) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "dawn");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), { ...hit, name: "ドーンブレイク・通常攻撃後" }]);
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.dawnStacks = (casts.dawnStacks ?? 0) + 1;
        debuffs.applyJobDebuff("dawn");
        defenseChanged = true;
        if (loadout?.includes("beast-fang")) warnings.add("無窮の蒼剣の自動発動はビーストファングとドーンブレイクの2択を等確率と仮定します。");
      }
      if (autoFang && event.actorPosition === 0) {
        const hit = berserkerFang(withJobCritical(calculationFor(event.calculationPatch)), deck, state, debuffs, warnings);
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []),
          { ...hit, kind: "automatic-ability", abilityId: "202071", name: hit.name + "（ウールヴヘジン）" }]);
        turn.endState.protagonistHitCount++;
        // Normal attacks were previewed before this proc. Re-evaluate later actors and reattacks.
        defenseChanged = true;
      }
      // The action that lands Thunderstruck 10 also grants the first Retribution stack.
      if (levels.retribution !== undefined && levels.thunderstruck === 10 &&
        (event.actorPosition === 0 || deck.characters.some(c => c.slot === event.actorPosition && c.elementCode === "5"))) {
        levels.retribution = Math.min(10, levels.retribution + 1);
      }
      const triple = weaponPlan.triple;
      if (triple && event.actorPosition === 0 && event.attackCount === 3) {
        addWeaponStacks(weaponPlan.stacks, triple, 1, turn.turn);
        tripleChanged = true;
      }
      const blind = Math.max(trainingBlind(event.actorPosition) ? 25 : 0,
        event.actorPosition === 0 ? selfStats.find(b => b.frame === "selfBlind")?.amount ?? 0 : 0);
      const misses = blind && Array.from({length: event.attackCount}, () => debuffRoll(request.mode, blind, random, true));
      const manaActive = mana?.key === "leviathan" && !event.actorPosition && state.weaponDebuffs?.some(b => b.kind === "submerged")
        || mana?.key === "europa" && (event.actorPosition ? deck.characters.find(c => c.slot === event.actorPosition)?.elementCode : deck.protagonist.elementCode) === "2"
          && state.weaponDebuffs?.some(b => b.kind === "glaciate");
      // Job-specific passives compete with Falsehood and conditional weapons on each swing.
      // Replacing a weaker echo changes damage without adding another hit.
      const passive = calculation.pursuitDamage?.effectivePursuitPercentage ?? 0;
      const percent = sherwood || garrotePercent || (manaActive || tetra ? 10 : 0);
      const stronger = event.swings
        ? event.swings.some(s => s.pursuitPercent < percent) || (event.addedHit && passive < percent) : passive < percent;
      const extraHits = !stronger ? 0 : event.swings
        ? event.swings.reduce((n, s) => n + (s.pursuitPercent ? 0 : s.split), 0) + Number(!!event.addedHit && !passive)
        : passive ? 0 : event.bodyHitCount;
      if (!event.actorPosition) turn.endState.protagonistHitCount += extraHits;
      return { ...event, calculation, pursuitHitCount: event.pursuitHitCount + extraHits,
        ...(stronger && sherwood ? { sherwoodEcho: sherwood } : {}),
        ...(stronger && garrotePercent ? { garroteEcho: garrotePercent } : {}),
        ...(stronger && tetra ? { tetraEcho: true } : {}),
        ...(stronger && manaActive ? { manaEcho: true } : {}),
        ...(misses ? { misses } : {}), ...(lbCriticalPercent ? { lbCriticalPercent } : {}) };
    }
    if (event.kind === "charge-attack") {
      if (state.weaponCasts?.talismans !== undefined && (!event.actorPosition ||
          deck.characters.some(c => c.slot === event.actorPosition && c.elementCode === deck.protagonist.elementCode)))
        state.weaponCasts.talismans = Math.min(10, state.weaponCasts.talismans + 1);
      if (hasOath(state,event.actorPosition)) {
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "bloodOath");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), { ...hit, actorPosition: event.actorPosition }]);
        if (!event.actorPosition) turn.endState.protagonistHitCount++;
      }
      if (event.windCharge === "grimnir") {
        if (feedback) grantFeedback(state, event.actorPosition, false);
        // Non-damaging charge attacks spend reactivation alone, leaving both one-use boosts.
        const buff = state.statBuffs?.find(b => b.slot === event.actorPosition && b.frame === "outperform");
        if (buff) buff.frame = "outperformPower";
        state.statBuffs = state.statBuffs?.filter(b => b.slot !== event.actorPosition || b.frame !== "tagCharge");
        return { ...event, damage: null };
      }
      if (event.fighterReplacement) {
        const damage = boundlessBlade(withJobCritical(calculationFor(event.calculationPatch)));
        consumeSharp(state.assassin, event.actorPosition);
        return { ...event, calculationStatus: "下書き" as const, damage, criticalDamage: undefined };
      }
      const chargeInput = calculationFor(event.calculationPatch);
      consumeJomsborgCap(event.actorPosition);
      const bountyRoll = weaponBountyRolls.get(event.sequence);
      if (bountyRoll) {
        gainWeaponBounty(bountyRoll);
        defenseChanged = true;
      }
      const weapon = !event.actorPosition ? activeChargeWeapon(deck, !!(event.bladeSwap || event.auxiliary), !!bout) : undefined;
      // The hit counts are known separately from the unresolved per-hit damage profiles.
      const extraHits = weapon?.classWeapon === "kusanagi" ? 1 : weapon?.classWeapon === "suppressor"
        ? selfStats.find(b => b.frame === "pledge")?.amount ?? 0 : 0;
      if (extraHits) {
        turn.endState.protagonistHitCount += extraHits;
        chargeEffects.set(event.sequence, [{ effect: "charge-extra-hits", value: extraHits,
          name: event.name + "・追加" + extraHits + "hit（ダメージ量は未加算）" }]);
      }
      // The triggering CA cannot use its own buffs. John Doe reads the magazine before reloading.
      const chargeCritical = rollJobCritical(chargeInput);
      if (feedback) {
        grantFeedback(state, event.actorPosition, !event.actorPosition && ml >= 20);
        if (emblemSkill === "helmholtz" && mainWeapon?.emblem === "英勇") defenseChanged = true;
      }
      const buff = weapon && chargeStatId(weapon);
      if (buff && grantStats(state, deck, defeated, buff, {}, warnings).size) defenseChanged = true;
      if (weapon?.classWeapon === "belt" || (weapon?.forged?.family === "gauntlet" && weapon.forged.stage === "elemental"))
        (state.weaponCasts ??= { readyOnTurn: {} }).counter = { count: 3, expires: state.turn + 2,
          rank: weapon.classWeapon === "belt" ? "belt" : "gauntlet" };
      if (weapon?.classWeapon === "syringe") {
        const roll = request.mode === "downside" ? 0 : request.mode === "upside" ? 0.95 : random();
        const ailment = roll < .6 ? "syringePoison" : roll < .8 ? "syringeBlind" : roll < .9 ? "syringeSleep" : "syringeStun";
        const landed = !request.debuffSettings?.immune && debuffRoll(request.mode, debuffs.jobDebuffChance(), random);
        const duration = ailment === "syringeStun" && !debuffRoll(request.mode, 50, random) ? 1 : 2;
        chargeEffects.set(event.sequence, [{ name: weapon.name, effect: "syringe", value: duration,
          ...(landed ? { ailment } : {}) }]);
        warnings.add("黒白分明は毒60%・暗闇20%・睡眠10%・麻痺10%を仮採用。奥義前から毒状態なら20%追加（25%説あり）。下振れは毒、上振れは麻痺2Tを選択。");
      }
      if (weapon?.effect === "harmonia") {
        const { healingCap, healingPercent } = weaponHealing(deck, resolution.healing,
          { percent: 10, flat: 0, additiveCrest: true }, 1000, true);
        chargeEffects.set(event.sequence, [{ name: event.name + "・HP回復", effect: "party-heal", value: healingCap, healingPercent }]);
      }
      if (weapon?.effect === "rose-wand") {
        debuffs.applyJobDebuff("roseFire");
        defenseChanged = true;
      }
      if (weapon?.effect === "ak") {
        debuffs.applyJobDebuff(weapon.plus ? "akDefensePlus" : "akDefense");
        defenseChanged = true;
      }
      if (weapon?.effect === "taisai") {
        debuffs.applyJobDebuff("taisaiDA");
        debuffs.applyJobDebuff("taisaiTA");
        if (weapon.plus) debuffs.applyJobDebuff("taisaiDefense");
        defenseChanged = true;
      }
      if (weapon?.effect === "fist") {
        debuffs.fistFire();
        defenseChanged = true;
      }
      if (weapon?.classWeapon === "pilgrimage") chargeHeal(event.sequence, true, 10, 700, event.name);
      if (weapon?.forged?.family === "faust" && weapon.forged.stage === "elemental")
        chargeHeal(event.sequence, false, 5, 1000, event.name);
      if (weapon?.forged?.family === "rosenbogen" && weapon.forged.stage === "elemental" && debuffs.rosenResistance())
        defenseChanged = true;
      if (weapon?.classWeapon === "xiphos")
        chargeEffects.set(event.sequence, [{ name: event.name + "・全体バリア2000", effect: "party-shield", value: 2000, expiresOnTurn: state.turn + 4 }]);
      if (weapon && isFreikugel(weapon.id) && !request.debuffSettings?.immune) {
        putDebuff(state.weaponDebuffs ??= [], "freikugel", state.turn, elapsedSeconds);
        defenseChanged = true;
      }
      if (weapon?.id === "1040705200") grantStats(state, deck, defeated, weapon.indraPlus ? "indra-plus" : "indra", {}, warnings);
      if (weapon?.id === "1040422200") {
        chargeEffects.set(event.sequence, [
          { name: event.name + "・全体バリア2000", effect: "party-shield", value: 2000, expiresOnTurn: state.turn + 3 },
          { name: event.name + "・弱体を1つ回復", effect: "party-clear", value: 1 },
        ]);
        chargeHeal(event.sequence, true, 10, 2000, event.name);
      }
      if (weapon?.forged?.stage === "elemental" && weapon.forged.family === "kapilavastu") {
        chargeHeal(event.sequence, false, 5, 1000, event.name);
        warnings.add("カピラヴァストゥの奥義回復は最大HP5%・上限1,000と仮定。10%・750とする資料もあります。");
      }
      const swan = activeStats(state, event.actorPosition, state.turn).find(b => b.frame === "swanCharge");
      if (swan) {
        const effects = chargeInput.battleEffects;
        chargeInput.battleEffects = { ...effects, jobChargePercent: (effects?.jobChargePercent ?? 0) + swan.amount };
        state.statBuffs = state.statBuffs?.filter(b => b !== swan);
      }
      const garroteCharge = weapon?.classWeapon === "garrote" && protagonistConfig.jobId === "260301";
      if (garroteCharge || (weapon?.forged?.family === "misericorde" && weapon.forged.stage === "elemental")) {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        if (garroteCharge) {
          casts.execution = nextExecution(casts.execution);
          defenseChanged = true;
        }
        for (const [id, ready] of Object.entries(casts.readyOnTurn))
          if (!weaponAbilityActions[id]?.once && ready > state.turn + 1) casts.readyOnTurn[id]--;
      }
      if (weapon?.classWeapon === "reboot" && fixedSkill === "reboot") {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.cells = Math.min(5, (casts.cells ?? 0) + 2);
        defenseChanged = true;
      }
      if (weapon?.classWeapon === "kanabo" || weapon?.classWeapon === "selene") {
        const hits = weapon.classWeapon === "kanabo" ? 4 : (state.weaponCasts?.cells ?? 0) + 1;
        const hit = jobFollowUp(withJobCritical(chargeInput), weapon.classWeapon, false, hits);
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (weapon?.classWeapon === "sherwood") debuffs.applyJobDebuff("sherwood");
      if (weapon?.chargeAttackDown) debuffs.applyJobDebuff(weapon.chargeAttackDown);
      if (notes && weapon?.classWeapon === "guitarron" && weapon.five) {
        addNote((["passion","hope","harmony"] as const)[Math.floor(random() * 3)]);
      }
      if (weapon?.classWeapon === "sumo") {
        grantStats(state, deck, defeated, "sumo-ca", {}, warnings);
        if (weapon.five) (state.weaponCasts ??= { readyOnTurn: {} }).sumoDouble = state.turn + 1;
      } else if (weapon?.classWeapon === "lux") {
        grantStats(state, deck, defeated, "lux-ca", {}, warnings);
      }
      if (weapon?.five && (weapon.classWeapon === "lux" || weapon.classWeapon === "cometa" || weapon.classWeapon === "diadem")) {
        const id = weapon.classWeapon === "lux" ? "luxCharge" : weapon.classWeapon === "cometa" ? "cometaCharge" : "diademCharge";
        const hits = id === "luxCharge" ? state.weaponCasts?.infamy : id === "cometaCharge"
          ? turn.endState.allyBuffs?.[0]?.[crestByElement[deck.protagonist.elementCode ?? ""]]?.count
          : bountyLevel;
        if (hits) {
          const input = id === "diademCharge" && bountyRoll ? calculationFor(event.calculationPatch) : chargeInput;
          const hit = jobFollowUp(withJobCritical(input),id,false,Math.min(hits,id === "diademCharge" ? 10 : 5));
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
          turn.endState.protagonistHitCount += hit.hitCount;
        }
      }
      if (weapon?.classWeapon === "norden") {
        const hit = jobFollowUp(withJobCritical(chargeInput), "nordenCharge");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        warnings.add("ノルデンスイングの追加ダメージは4倍・約70万型で仮計算します。");
      } else if (weapon?.classWeapon === "ravdos" && weapon.five) {
        (state.weaponCasts ??= { readyOnTurn: {} }).ravdosTurn = state.turn;
      } else if (weapon?.classWeapon === "reito") {
        if (!request.debuffSettings?.immune) putDebuff(state.weaponDebuffs ??= [], "reitoSpecial", state.turn, elapsedSeconds);
        if (weapon.five && state.weaponCasts?.talismans !== undefined)
          state.weaponCasts.talismans = Math.min(10, state.weaponCasts.talismans + 1);
      }
      if (!event.actorPosition && state.weaponCasts?.xiphos && (event.bladeSwap || event.auxiliary))
        state.weaponCasts.xiphosTurn = state.turn + 1;
      if (!event.actorPosition && selfStats.some(b => b.frame === "sneak")) {
        sneakCharged = true;
        defenseChanged = true;
      }
      if (!event.actorPosition && state.weaponCasts?.arrowType === "重撃") {
        debuffs.applyJobDebuff("heavyDefense");
        debuffs.applyJobDebuff("heavyTaken");
        defenseChanged = true;
      }
      if (!event.actorPosition && state.weaponCasts?.bladeEnergy) state.weaponCasts.bladeEnergy--;
      if (!event.actorPosition && ammo && reloadsOnCharge(weapon)) ammo.left = 6;
      if (!event.actorPosition && state.weaponCasts?.recastCharge) delete state.weaponCasts.recastCharge;
      if (!event.actorPosition && state.weaponCasts?.circles && protagonistConfig.jobId === "210301") {
        grantOugiCircle(state.weaponCasts.circles);
        defenseChanged = true;
      }
      if (!event.actorPosition && companion && activeUnit)
        companion.energy = Math.min(10 + companion.tankChips, companion.energy + 2 +
          (debuffRoll(request.mode, 10 * chipCount(companion, "generator"), random) ? 2 : 0));
      if (magic && !event.actorPosition && magic.mp > 0) {
        const effects = chargeInput.battleEffects;
        chargeInput.battleEffects = { ...effects, jobChargePercent: (effects?.jobChargePercent ?? 0) + magic.mp * 10,
          jobChargeCapPercent: (effects?.jobChargeCapPercent ?? 0) + (cat ? magic.mp * 2 : 0) };
        magic.mp = 0;
        // Black Charm checks the MP paid for upkeep before the ougi consumes the rest.
        if (!cat && magic.active) exhausted = true;
      }
      const calculation = withJobCritical(chargeInput, chargeCritical);
      const actor = deck.characters.find(c => c.slot === event.actorPosition);
      const lbCriticalPercent = rollSkillCritical(actor, calculation);
      const burstCharge = event.actorPosition === 0 && !!state.weaponCasts?.burstCharge;
      const damage = event.actorPosition === 0 ? calculateWeaponChargeDamage(calculation, 0, event.bladeSwap, burstCharge, event.auxiliary, !!bout)
        : event.windCharge ? calculateWindCharge(calculation, event.windCharge, lbCriticalPercent)
        : calculateIlsaDamage(calculation, "charge", state.ilsa?.flowers ?? 1, lbCriticalPercent);
      const criticalBuff = ["5", "7"].includes(request.calculation.enemy.elementCode) ? event.criticalBuff : undefined;
      const criticalDamage = criticalBuff && event.actorPosition === 0 ? calculateWeaponChargeDamage(calculation, criticalBuff.damagePercent, event.bladeSwap, burstCharge, event.auxiliary, !!bout) : undefined;
      if (event.actorPosition === 0 && protagonistConfig.jobId === "430301") {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.martialLevel = Math.min(10, (casts.martialLevel ?? 0) + (fixedSkill === "armguards" ? 2 : 1));
      }
      if (event.actorPosition === 0 && protagonistConfig.jobId === "440301") {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.arrows = Math.min(3, (casts.arrows ?? 3) + 2);
      }
      if (event.actorPosition === 0 && protagonistConfig.jobId === "220301") {
        grantStats(state, deck, defeated, "unyo", {}, warnings);
        defenseChanged = true;
      }
      if (state.statBuffs?.some(b => (b.frame === "limitBurst" || b.frame === "limitCap") && b.slot === event.actorPosition))
        state.statBuffs = state.statBuffs.filter(b => b.slot !== event.actorPosition || (b.frame !== "limitBurst" && b.frame !== "limitCap"));
      if (burstCharge && state.weaponCasts) delete state.weaponCasts.burstCharge;
      if (event.actorPosition === 0 && active("1275")) {
        const extra = weaponAbilities(withJobCritical(chargeInput), "charge");
        if (extra.length) {
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), ...extra]);
          turn.endState.protagonistHitCount += extra.length;
          warnings.add("双剣の極み・魔獄はコンパニオン奥義を含む主人公奥義ごとに5倍・約63万型で試算します。");
        }
      }
      if (state.statBuffs?.some(b => b.slot === event.actorPosition && b.frame === "kengoOver"))
        state.statBuffs = state.statBuffs.filter(b => b.slot !== event.actorPosition || b.frame !== "kengoOver");
      if (state.statBuffs?.some(b => b.slot === event.actorPosition && (b.frame === "tagCharge" || b.frame === "outperform" || b.frame === "outperformPower"))) {
        state.statBuffs = state.statBuffs.filter(b => b.slot !== event.actorPosition ||
          (b.frame !== "tagCharge" && b.frame !== "outperform" && b.frame !== "outperformPower"));
        defenseChanged = true;
      }
      if (!event.actorPosition && heel) {
        // The CA's own defense debuffs (e.g. Fist of Destruction) are already active.
        const hit = jobFollowUp(withJobCritical(calculationFor(event.calculationPatch)), "heelOugi");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        grantStats(state,deck,defeated,"heel-echo",{},warnings);
      }
      if (relic && protagonistConfig.abilityIds?.includes("203361") && !defeated.includes(0) &&
          (!event.actorPosition || actor?.elementCode === deck.protagonist.elementCode)) {
        const casts = state.weaponCasts ??= { readyOnTurn: {} };
        casts.brutalCells = Math.min(9, (casts.brutalCells ?? 0) + 1);
      }
      if (!event.actorPosition) {
        const lightning = state.weaponCasts?.cells && protagonistConfig.abilityIds?.includes("203281");
        const picking = protagonistConfig.abilityIds?.includes("203001") && (chargeInput.battleEffects?.buffCount ?? 0) >= 10;
        if (lightning || picking) {
          const hit = jobFollowUp(withJobCritical(chargeInput), lightning ? "lightning" : "picking");
          followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
          turn.endState.protagonistHitCount += hit.hitCount;
          if (lightning) {
            state.weaponCasts!.cells = (state.weaponCasts!.cells ?? 1) - 1;
            debuffs.applyJobDebuff("lightningAttack");
            debuffs.applyJobDebuff(lightningKinds[Number(deck.protagonist.elementCode) - 1]);
            defenseChanged = true;
          }
        }
      }
      if (!event.actorPosition && selfStats.some(b => b.frame === "talisman")) {
        const hit = jobFollowUp(withJobCritical(chargeInput), "talismanCharge");
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
      }
      if (song && event.actorPosition === 0) {
        const enhanced = rollSong();
        const hit = jobFollowUp(withJobCritical(chargeInput), "songCharge", enhanced);
        followUps.set(event.sequence, [...(followUps.get(event.sequence) ?? []), hit]);
        turn.endState.protagonistHitCount += hit.hitCount;
        grantStats(state, deck, defeated, enhanced ? "song-charge-rare" : "song-charge", {}, warnings);
        defenseChanged = true;
      }
      if (event.bladeSwap && state.weaponCasts) delete state.weaponCasts.bladeSwap;
      for (const issue of damage.issues) warnings.add(issue);
      consumeSharp(state.assassin, event.actorPosition);
      if (event.actorPosition === 0 && state.assassin) {
        const main = deck.weapons.find(w => w.position === "main");
        if (main?.masterId === "1040418200") state.assassin.rest = true;
        if (main?.masterId === "1040217400" && (main.uncapLevel ?? ((main.level ?? 0) > 150 ? 5 : 4)) >= 5)
          state.assassin.level = Math.min(2, state.assassin.level + 1);
      }
      return { ...event, damage, criticalBuff, criticalDamage, ...(lbCriticalPercent ? { lbCriticalPercent } : {}) };
    }
    if (event.kind === "automatic-ability") {
      const { random: _random, calculationModel: _model, ...calculation } = withJobCritical(calculationFor(event.calculationPatch));
      const actor = deck.characters.find(c => c.slot === event.actorPosition);
      const lbCriticalPercent = rollSkillCritical(actor, calculation, true);
      const damage = calculateAutomaticAbilityDamage({ abilityId: event.abilityId, calculation, criticalDamageBonusPercent: lbCriticalPercent });
      const criticalBuff = ["5", "7"].includes(request.calculation.enemy.elementCode) || damage.element === "destruction" ? event.criticalBuff : undefined;
      const criticalDamage = criticalBuff ? calculateAutomaticAbilityDamage({ abilityId: event.abilityId, calculation, criticalDamageBonusPercent: criticalBuff.damagePercent + lbCriticalPercent }) : undefined;
      for (const issue of damage.issues) warnings.add(issue);
      return { ...event, damage, criticalBuff, criticalDamage, ...(lbCriticalPercent ? { lbCriticalPercent } : {}) };
    }
    return event;
  });
  let sequence = 0;
  type Action = typeof actions[number] | (FollowUp & { sequence: number }) |
    { kind: "effect"; sequence: number; actorPosition: 0; name: string; effect: "chivalry"; value: number; healingCap: number } |
    (ChargeEffect & { kind: "effect"; sequence: number; actorPosition: 0 });
  const events = actions.flatMap((event): Action[] => [
    { ...event, sequence: ++sequence },
    ...(chargeEffects.get(event.sequence) ?? []).map(effect => ({ ...effect, kind: "effect" as const, actorPosition: 0 as const, sequence: ++sequence })),
    ...(bout && event.kind === "charge-attack" && !event.actorPosition
      ? [{ kind: "effect" as const, sequence: ++sequence, actorPosition: 0, name: suppressSpirit(turn.endState.enemyCt), effect: "boutCharge" as const, value: 1 }] : []),
    ...(followUps.get(event.sequence) ?? []).map(proc => ({ ...proc, sequence: ++sequence })),
    ...(prowessTaken.has(event.sequence)
      ? [{ kind:"effect" as const, sequence:++sequence, actorPosition:0, name:"昇華されし戦技・被ダメージ30%UP（6回）", effect:"prowess-taken" as const, value:30 }] : []),
    ...(event.kind === "effect" && event.effect === "manatura" && mana?.key === "rapture" && !request.debuffSettings?.immune
      ? [{ kind:"effect" as const,sequence:++sequence,actorPosition:0,name:"ダーク・ラプチャー・被ダメージ30%UP（6回）",effect:"mana-taken" as const,value:30 }] : []),
    ...(event.kind === "normal" && !event.actorPosition && event.attackCount === 3 && selfStats.some(b => b.frame === "chivalry")
      ? [{ kind: "effect" as const, sequence: ++sequence, actorPosition: 0 as const, name: "義侠の神髄・TA", effect: "chivalry" as const,
        value: 555555, healingCap: triggeredHeal(0, 1000).healingCap }] : []),
    ...(followUps.get(event.sequence)?.some(proc => "abilityId" in proc && (proc.abilityId === "talismanCharge" || proc.abilityId === "picking"))
      ? [{ kind: "effect" as const, sequence: ++sequence, actorPosition: 0, name: protagonistConfig.jobId === "270301" ? "ピッキングハーモニクス・強化1つ消去" : "霊符の陣・強化1つ消去", effect: "dispel" as const, value: 1 }] : []),
  ]);
  for (const event of events)
    if (event.kind === "effect" && event.effect === "chivalry") turn.endState.protagonistHitCount++;
  if (request.protagonistCharge) {
    warnings.add("主人公の通常ゲージはSA10/DA22/TA37%に武器の上昇量補正を適用。賢者コンプリート選択時は補正後に攻撃回数ごとに+1（暫定）。被弾ゲージの推定値は補正順を要検証");
    if (!resolution.protagonistNormalAttackChargeGain.specified) warnings.add("コンプリート選択が未指定のため通常ゲージ追加量は未確認（0として計算）");
  }
  if (deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID) warnings.add(FIGHTER_ORIGIN_UNRESOLVED);
  if (state.weaponCasts?.blitzTurn === state.turn && events.some(e => !e.actorPosition && (e.kind === "charge-attack" || e.kind === "normal")))
    delete state.weaponCasts.blitzTurn;
  if (state.weaponCasts?.guidance && events.some(e => !e.actorPosition && (e.kind === "charge-attack" || e.kind === "normal")))
    delete state.weaponCasts.guidance;
  if (immediate) {
    countTriples(turn.tripleAttackActions);
    // Reuse normal attack resolution and on-hit triggers, without committing turn-end progression.
    state.protagonistHitCount = turn.endState.protagonistHitCount;
    if (turn.endState.fighterOrigin) state.fighterOrigin = turn.endState.fighterOrigin;
    state.mythicalLancerLevel = turn.endState.mythicalLancerLevel;
    state.chocolateStacks = turn.endState.chocolateStacks;
    state.chocolateExpiresAt = turn.endState.chocolateExpiresAt;
    state.deathSentenceExpiresOnTurn = turn.endState.deathSentenceExpiresOnTurn;
    if (Object.keys(levels).length) state.weaponLevels = levels;
    if (Object.keys(weaponPlan.stacks).length) state.weaponStacks = weaponPlan.stacks;
    const attacks = events.map((e, i) => ({ ...e, sequence: immediate!.cast.length + i + 1 }));
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "weapon-ability-use-v1",
      turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: turn.tripleAttackActions,
      damageCompleteness: "partial", endState: state, warnings: [...warnings],
      events: [...immediate.cast, ...attacks, ...afterSkill(immediate.cast.length + attacks.length, immediate.scope === "party" || !!immediate.volleys)] };
  }
  // The Web simulation will re-evaluate the same formula with its actual (possibly critical) rolls.
  if (state.statBuffs && events.some(e => !e.actorPosition && (e.kind === "charge-attack" || e.kind === "normal")))
    state.statBuffs = state.statBuffs.filter(b => b.frame !== "danceSharp");
  const charges = events.flatMap(e => e.kind === "charge-attack" && e.damage ? [e] : []);
  if (hasFC) {
    const casts = state.weaponCasts ??= { readyOnTurn: {} };
    const n = events.filter(e => e.kind === "charge-attack").length;
    casts.fatalGauge = Math.min(100, (casts.fatalGauge ?? 0) + n * 10 + [0,0,3,6,10][Math.min(4,n)]);
  }
  countTriples(turn.tripleAttackActions);
  const minuet = selfStats.find(b => b.frame === "minuet");
  if (minuet && !defeated.includes(0)) minuet.amount = Math.min(10,minuet.amount+turn.tripleAttackActions);
  const chainBurst = (() => {
    if (charges.length < 2) return undefined;
    const first = charges[0].actorPosition;
    const elementCode = first === 0 ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === first)?.elementCode;
    if (!elementCode) return undefined;
    const resolved = resolveDamageCalculationRequest(request.calculation).resolution.deck;
    const skills = calculateOtherWeaponSkills({ ...resolved, protagonist: { ...resolved.protagonist, elementCode } }, request.calculation.enemy.maxHp);
    // Provisional: each living frontliner's AF contributes once to the shared chain.
    const artifactAmplificationPercent = deck.characters.reduce((sum, c) =>
      c.position === "front" && !defeated.includes(c.slot) ? sum + artifactValue(c, "chain_supplemental_damage") : sum, 0);
    const bonus = request.calculation.modifiers.chainBurstPerformancePercent ?? 0;
    const drag = selfStats.find(b => b.frame === "drag")?.amount ?? 0;
    const force = protagonistConfig.jobId === "300301" && ml >= 20;
    const katana = emblemSkill === "kaneshige" && mainWeapon?.emblem === "英勇" ? 30 : 0;
    const drum = forged?.family === "soulDrum" && forged.stage !== "replica" &&
      (protagonistConfig.jobId === "270201" || protagonistConfig.jobId === "270301");
    const modifiers = {
      elementCode, superiorityPercent: elementalSuperiorityPercent(elementCode, request.calculation.enemy.elementCode),
      ...(artifactAmplificationPercent ? { artifactAmplificationPercent } : {}),
      damagePercent: Math.min(120, skills.chainBurstDamage.effectivePercent + katana + (drum ? 20 : 0)) + (deck.protagonist.job?.combatGrowth?.chain ?? 0)
        + otherLimitBonusTotal(lbLevels, "37", "74") + (force ? 50 : 0) + bonus + 40 * drag
        + (activeStats(state, 0, state.turn).find(b => b.frame === "chainDamage")?.amount ?? 0),
      supplementalDamage: skills.supplementalDamage.effectiveAmount,
      capPercent: Math.min(100, skills.chainBurstCap.effectivePercent + katana + (drum ? 10 : 0)) + (deck.protagonist.job?.combatGrowth?.chainCap ?? 0)
        + otherLimitBonusTotal(lbLevels, "85", "105") + (force ? 20 : 0) + bonus + 15 * drag + (activeStats(state, 0, state.turn).find(b => b.frame === "chainCap")?.amount ?? 0),
    };
    const minimum = calculateChainBurst(charges.map(e => e.damage!.perHit.minimum), modifiers)!;
    const maximum = calculateChainBurst(charges.map(e => (e.criticalDamage ?? e.damage!).perHit.maximum), modifiers)!;
    warnings.add("チェインバーストは奥義本体の合計、先頭属性の相性、CB専用補正、標準減衰表を使った暫定値です。");
    return { modifiers, first, count: minimum.count, minimum: minimum.damage, maximum: maximum.damage };
  })();
  if (chainBurst && state.statBuffs) state.statBuffs = state.statBuffs.filter(b => b.frame !== "chainCap");
  const lead = request.frontOrder?.[0];
  const abrupt = chainBurst && protagonistConfig.jobId === "170301" && ml >= 20 &&
    lead && !request.frontOrder?.includes(0) && !defeated.includes(lead)
    ? { ...jobFollowUp(calculationFor({ attacker: { characterSlot: lead } }), "abrupt"), actorPosition: lead } : undefined;
  if (abrupt) warnings.add("アブラプトショットは前衛先頭の攻撃・上限を参照し、3倍・上限約82万で仮計算。");
  const drumChain = chainBurst && protagonistConfig.jobId === "270201" && !defeated.includes(0);
  const feverTurns = charges.length >= 4 ? 5 : charges.length === 3 ? 3 : 1;
  if (drumChain) grantFever(state,deck,defeated,feverTurns);
  const kengoChain = chainBurst && protagonistConfig.jobId === "220301" && ml >= 20 && !defeated.includes(0);
  const forestBath = chainBurst && protagonistConfig.jobId === "410301" && ml >= 20 && !defeated.includes(0);
  if (forestBath) warnings.add("森林浴は最大HPの10%・基礎上限1000に主人公の回復補正を適用。風属性の3チェインで照合。");
  if (kengoChain) {
    grantStats(state,deck,defeated,"kengo-chain",{},warnings);
    if (charges.length >= 3) grantStats(state,deck,defeated,"kengo-multi",{},warnings);
    if (charges.length >= 5) grantStats(state,deck,defeated,"kengo-over",{},warnings);
  }
  const onmyojiChain = chainBurst && protagonistConfig.jobId === "150401" && !defeated.includes(0);
  const talismanChain = onmyojiChain && selfStats.some(b => b.frame === "talisman");
  if (onmyojiChain && charges.length >= 4 && state.weaponCasts) {
    const ready = state.weaponCasts.readyOnTurn;
    for (const id of Object.keys(ready)) {
      if (!weaponAbilityActions[id]?.once && ready[id] > state.turn + 1) ready[id]--;
    }
  }
  if (talismanChain && state.weaponCasts)
    state.weaponCasts.talismanCutTurn = state.turn;
  const fighterChargeModifier = fighter ? resolveWeaponAttackSequence(deck).gainModifier : 0;
  let incomingReaction: (ReturnType<typeof resolveFighterOriginIncoming> & Pick<NonNullable<typeof request.protagonistIncoming>, "hpBefore" | "hpAfter" | "maxHp" | "barrier">) | undefined;
  if (request.protagonistIncoming) {
    if (!turn.endState.fighterOrigin) throw new Error("明示被弾反応はファイター・オリジン専用です");
    const chargeEvent = [...events].reverse().find(e => e.kind === "effect" && e.effect === "charge-ready" && e.actorPosition === 0);
    const chargeBefore = chargeEvent?.kind === "effect" ? chargeEvent.value : request.protagonistCharge!.gauge;
    incomingReaction = { ...resolveFighterOriginIncoming({ ...request.protagonistIncoming,
      chargeGainModifier: fighterChargeModifier, level: turn.endState.fighterOrigin.level, chargeBefore }),
      hpBefore: request.protagonistIncoming.hpBefore, hpAfter: request.protagonistIncoming.hpAfter, maxHp: request.protagonistIncoming.maxHp,
      ...(request.protagonistIncoming.barrier ? { barrier: request.protagonistIncoming.barrier } : {}) };
    events.push({ sequence: (events.at(-1)?.sequence ?? 0) + 1, kind: "effect", actorPosition: 0,
      name: "被弾/カウンター：主人公奥義ゲージ", effect: "charge-ready", value: incomingReaction.chargeAfterCounter });
    for (const warning of incomingReaction.warnings) warnings.add(warning);
  }
  currentFighterState = turn.endState.fighterOrigin;
  // Reactions still occur on this turn, with the effects applied by the completed party actions.
  intrinsicDebuffState = turn.endState;
  const postActionDebuffs = currentEnemyDebuffs();
  const turnEndHpDamage = resolveTurnEndHpDamage(deck, defeated);
  if (turnEndHpDamage.length) warnings.add("武器の毎ターンHP消費は最大HP比で切り捨て、バリアを先に消費。戦闘不能判定と端数は暫定です。");
  // A counter cannot reuse a triple attack's Trample bonus, even without an automatic Fang.
  const reversedEvents = [...turn.events].reverse();
  const lastNormal = reversedEvents.find(event => event.kind === "normal" && event.actorPosition === 0);
  const reuseNormal = lastNormal?.kind === "normal" && lastNormal.calculationPatch.mythicalLancerLevel === turn.endState.mythicalLancerLevel && !(lastNormal.attackCount === 3 && hasTrample(deck))
    && !(initialBladeEnergy && !state.weaponCasts?.bladeEnergy)
    && !heel && !assassin && !autoFang && !state.fighterOrigin?.abilities?.loadout.includes("beast-fang");
  const protagonistCalculation = reuseNormal || defeated.includes(0) ? undefined
    : calculateNormalAttackFromRequest(calculationFor({ fighterSpiritLevel: currentFighterState?.level, mythicalLancerLevel: turn.endState.mythicalLancerLevel })).result;
  // An explicit burn observation is the final value. Do not add this turn's procs to it.
  if (levels.burn !== undefined && observed?.burn !== undefined) levels.burn = debuffs.observeBurn(observed.burn);
  if (turn.endState.allyBuffs) {
    if (state.weaponCasts?.wizardBurst) {
      // Each weapon CA can add one crest, up to the job's cap.
      const crest = crestByElement[deck.protagonist.elementCode ?? ""];
      const gained = (turn.endState.allyBuffs[0]?.[crest]?.count ?? 0) - (state.allyBuffs?.[0]?.[crest]?.count ?? 0);
      shortenWizardStandby(state.weaponCasts, gained);
    }
    state.allyBuffs = turn.endState.allyBuffs;
  }
  const tracking = weaponPlan.tracking(levels.burn ?? observed?.burn);
  const lastMain = reversedEvents.find(e => e.actorPosition === 0 && "calculationPatch" in e);
  const lastMainPatch = lastMain && "calculationPatch" in lastMain ? lastMain.calculationPatch : undefined;
  function weaponEndEffects() {
    const effects = request.calculation.battleEffects;
    const field = rhomphaiaEffects(turn.endState, 0, state.turn, request.calculation.enemy.maxHp, effects);
    // The previous attack patch includes the then-active debuffs. Rebuild those fields from the base input.
    const intrinsic = applyIntrinsicEnemyDebuffs({
      enemyDefenseDownPercent: effects?.enemyDefenseDownPercent,
      enemyDefenseDownBeyondCapPercent: effects?.enemyDefenseDownBeyondCapPercent,
      enemySupplementalDamage: field.enemySupplementalDamage ?? effects?.enemySupplementalDamage,
      supportSkillSupplementalDamage: effects?.supportSkillSupplementalDamage,
    }, postActionDebuffs.intrinsic);
    return applyStats(state, 0, state.turn, applySharedEnemyDebuffs({
      ...(lastMainPatch?.battleEffects ?? effects), ...intrinsic,
    }, postActionDebuffs, deck.protagonist.elementCode), trainingBlind(0));
  }
  const monk = deck.protagonist.job?.masterId === "430301";
  const martial = state.weaponCasts?.martialLevel ?? 0;
  const fervor = monk && selfStats.some(b => b.frame === "fervor");
  if (fervor && state.weaponCasts) state.weaponCasts.martialLevel = Math.min(10, martial + 1);
  const mantra = fervor || monk && martial > 0 &&
    (request.mode === "normal" ? random() < martial / 10 : request.mode === "upside" || martial === 10);
  const weaponTurnEnd = endSkills.some(active) || mantra ? {
    ...lastMainPatch, turn: turn.turn, fighterSpiritLevel: turn.endState.fighterOrigin?.level,
    // HP may change before the turn-end request. Pass the scale, not a snapshot of the bonus.
    ...(braveSoul ? { braveSoulMaxHp: request.protagonistMaxHp } : {}),
    battleEffects: withJobCritical({ ...request.calculation, battleEffects: weaponEndEffects() }).battleEffects,
    weaponSkillState: { ...weaponPlan.forActor(), ...levels, ...(mantra ? { ability: "mantra" as const, martialLevel: Math.max(1, martial), ...(fervor ? { fervor: true } : {}) } : {}) },
  } : undefined;
  if (levels.burn !== undefined) warnings.add("火傷は共通の弱体効果として180秒、最大Lv10。ターン末の明示値を優先します。");
  if (state.turn < (state.weaponCasts?.authorityUntil ?? 0)) warnings.add("雷神の威光はアビ与ダメージ上限3万を満額仮定し、冴手は各hit最終値の10%を切り捨てる暫定値です。");
  if (active("3017")) warnings.add("感電の基礎成功率は10000%と仮定。感電10到達時から天譴を加算し、10消費後の被ダメージUPは翌1Tと仮定。");
  if (active("538") && incomingReaction) addWeaponStacks(weaponPlan.stacks, "538", 1, turn.turn);
  if (tracking?.mutiny && incomingReaction && incomingReaction.hpLost > 0 && incomingReaction.hpAfter > 0)
    addWeaponStacks(weaponPlan.stacks, tracking.mutiny, 1, turn.turn);
  const attacked = turn.events.some(e => (e.kind === "normal" || e.kind === "charge-attack") && !e.actorPosition);
  const hate = attacked && activeUnit === "hate" && (request.calculation.protagonistCurrentHpPercent ?? 100) >= 30;
  if (hate || (attacked && activeUnit === "guard")) grantStats(state, deck, defeated, "mechanic-" + activeUnit, {}, warnings);
  const incomingAttack = request.protagonistIncoming ? undefined : planIncomingAttack(deck, state, defeated,
    request.characters, weaponPlan.main, request.mode, { ...request.reactionSettings, guardSlots: guards }, random, calculationFor({}).enemy,
    request.debuffSettings?.incomingChance, warnings, request.debuffedSlots,
    { protagonist: protagonistConfig, modifiers: request.calculation.modifiers, completion: resolution.protagonistDefenseCompletion },
    !!turn.enemyCtBeforeAction?.max && turn.enemyCtBeforeAction.current === turn.enemyCtBeforeAction.max,
    slot => stats(slot).defense + (slot && newWave.has(slot) ? 20 : 0) + manaBonus(state,deck,slot).defense + (slot ? 0 : mastery.defense + 5 * chipCount(companion, "defense") + (hate ? 50 : 0)), weakCount());
  // An ally using a charge attack may still need a normal-hit profile for the counter.

  const chaff = protagonistConfig.jobId === "170301" && selfStats.some(b => b.frame === "dodgeAll");
  const bandit = protagonistConfig.jobId === "440301" && ml >= 20;
  if (kingReserve) warnings.add("「王」の知恵は3の倍数ターン末に判定。減衰は1発5万、大立者の才腕は追加8回各1倍、弱体耐性DOWNは累積10%・最大30%と仮定。");
  const step = masquerade && selfStats.some(b => b.frame === "step");
  const guerrilla = selfStats.some(b => b.frame === "guerrilla");
  const kenbun = selfStats.some(b => b.frame === "kenbun");
  const onDodge = incomingAttack && !defeated.includes(0) && (kenbun || guerrilla || chaff || bandit || (step && ml >= 30))
    ? { ...jobFollowUp(calculationFor({}), kenbun ? "kenbun" : guerrilla ? "guerrilla" : chaff ? "chaff" : step ? "step" : "bandit"), plus: ml >= 30,
        ...(chaff ? { chance: debuffs.jobDebuffChance() } : {}) } : undefined;
  const slot = incomingAttack?.slot;
  // Reuse the ally's own normal attack. A special can also hit an ally who used a charge attack.
  const allyCounter = (position: number) => {
    if (events.some(e => e.kind === "normal" && e.actorPosition === position)) return;
    const hp = request.characters.find(c => c.characterSlot === position)?.currentHpPercent ?? 100;
    return calculateNormalAttackFromRequest(calculationFor({ attacker: { characterSlot: position, currentHpPercent: hp },
      battleEffects: applyIntrinsicEnemyDebuffs({ ...request.calculation.battleEffects, ...rhomphaiaEffects(turn.endState, position, state.turn,
        request.calculation.enemy.maxHp, request.calculation.battleEffects) },
      postActionDebuffs.intrinsic) })).result;
  };
  const madCounter = (position: number) => activeStats(state,position,state.turn).some(b => b.frame === "madCounter");
  const counterCalculation = slot && (((madCounter(slot) || incomingAttack.chance || incomingAttack.earringDodge || incomingAttack.earringCounter)
      && !passiveSlots.includes(slot)) || state.allyBuffs?.[slot]?.["1062_3"]) ? allyCounter(slot) : undefined;
  const specialCounters: Record<number, NonNullable<ReturnType<typeof allyCounter>>> = {};
  for (const {slot: position} of incomingAttack?.specialTargets ?? []) {
    if (!position || position === slot || passiveSlots.includes(position) || !madCounter(position)) continue;
    const result = allyCounter(position);
    if (result) specialCounters[position] = result;
  }
  const activeDrainSlots = (state.statBuffs ?? []).filter(b => b.frame === "jobDrain" && b.expiresOnTurn > state.turn).map(b => b.slot);
  const drainSlots = weaponPlan.drainTargets.filter(slot => actions.filter(event =>
    event.actorPosition === slot && (event.kind === "normal" || event.kind === "charge-attack")).length > 1);
  if (drainSlots.length) warnings.add("教皇と太陽の祝福は再攻撃中の本体ダメージから行動ごとに最大1900吸収（暫定）。同ターンの攻撃計算には回復後HPを再反映しません。");
  if (tracking?.recoveries.some(e => e.id === "1829")) warnings.add("強化数は被弾後の対応済み効果を各1個として集計。未対応分の加算と合計の指定が可能です。");
  if (tracking?.recoveries.length) warnings.add("武器のターン末回復はHP消費後に適用。回復上限補正・処理順は暫定です。");
  const endState: import("./battleActionGenerator.js").BattleActionState = turn.endState;
  if (state.actionProgress) endState.actionProgress = structuredClone(state.actionProgress);
  for (const [slot, rules] of actionRules) {
    const actions = turn.events.filter(event => event.actorPosition === slot);
    finishActions(actionProgressFor(endState, slot), rules, actions, skipped.has(slot), request.mode, random);
  }
  if (magic && !defeated.includes(0)) {
    if (exhausted) {
      magic.active = false;
      if (!cat || ml < 30) grantStats(state, deck, defeated, "stance-expired", {}, warnings);
      else magic.mp = 1; // ML30 has no exhaustion penalty, so the end-of-turn MP recovery still applies.
    } else magic.mp = Math.min(cat ? 15 : 10, magic.mp + 1);
    if (emblemSkill === "broom") {
      const charged = events.some(e => !e.actorPosition && e.kind === "charge-attack");
      magic.mp = Math.min(15, magic.mp + 1 + (charged ? 3 : 0));
    }
  }
  // Converter restores EN up to the cap on each charge attack, then upkeep is paid once per turn.
  if (companion && activeUnit && !debuffRoll(request.mode, 10 * chipCount(companion, "eco"), random))
    companion.energy -= units[activeUnit].energy;
  if (activeUnit === "power" || activeUnit === "quick") grantStats(state, deck, defeated, "mechanic-" + activeUnit, {}, warnings);
  if (activeUnit === "break" && turn.events.some(e => e.kind === "normal" && !e.actorPosition)) debuffs.applyJobDebuff("mechanicDefense");
  if (state.weaponCasts?.banquetEnd === state.turn + 1 && !defeated.includes(0)) {
    const casts = state.weaponCasts;
    delete casts.banquetEnd;
    grantStats(state, deck, defeated, "banquet-end", {}, warnings);
    if (!request.debuffSettings?.immune) putDebuff(state.weaponDebuffs ??= [], "onslaught", state.turn + 1, 0);
    for (const key of Object.keys(casts.readyOnTurn)) if (jobCategories[key] === "ダメージ") delete casts.readyOnTurn[key];
  }
  if (state.assassin) endState.assassin = state.assassin;
  if (state.weaponDebuffs) endState.weaponDebuffs = state.weaponDebuffs;
  if (state.weaponCasts && deck.protagonist.job?.masterId === "300201") delete state.weaponCasts.bladeSwap;
  if (state.weaponCasts) endState.weaponCasts = state.weaponCasts;
  if (state.statBuffs) endState.statBuffs = state.statBuffs.filter(b => b.expiresOnTurn > state.turn);
  if (Object.keys(levels).length) endState.weaponLevels = levels;
  if (Object.keys(weaponPlan.stacks).length) endState.weaponStacks = weaponPlan.stacks;
  const crestHits = deck.characters.flatMap(actor => {
    const start = quirk(actor.slot)?.crestStart;
    if (actor.position !== "front" || defeated.includes(actor.slot) || getQuirk(actor) !== "crest" || !start || start > state.turn) return [];
    return crestPackets(actor, calculationFor, request.mode, random, state.turn - start, request.artifactConditions?.crestPlain);
  });
  const songSpecial = song && !!turn.enemyCtBeforeAction?.max && turn.enemyCtBeforeAction.current === turn.enemyCtBeforeAction.max;
  const specialEnhanced = songSpecial && rollSong();
  // Oath gains up to two levels from the same attack. Only the Lv5 response
  // uses the projected stats, never the preceding normal attack or defense.
  const pledge = shieldsworn && selfStats.find(b => b.frame === "pledge");
  const fullOath = pledge && pledge.amount >= (fixedSkill === "suppressor" ? 3 : 4)
    ? calculationFor({}, undefined, currentFighterState, {
      ...state, statBuffs: state.statBuffs?.map(b => b.frame === "pledge" ? { ...b, amount: 5 } : b),
    }) : undefined;
  const generated = { schemaVersion: 1, ...(crestHits.length ? { crestPackets: crestHits } : {}),
    ...periodicHealing(deck, resolution.healing, state),
    ...(activeUnit && (activeUnit !== "shield" || attacked) ? { mechanicUnit: activeUnit } : {}),
    ...(state.weaponCasts?.harmonyTurn || state.weaponCasts?.tagStart || (state.weaponCasts?.moshUntil ?? 0) > state.turn ||
      state.statBuffs?.some(b => b.frame === "uplift" || b.frame === "revitalise" || b.frame === "vinland")
      ? { endChargeModifiers: passiveChargeModifiers(deck) } : {}),
    ...(activeUnit === "charge" ? { mechanicCharge: chargeGain(20, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, state.turn)) } : {}),
    ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: plan.modelVersion, ...turn, endState, advancesTurn: true, events, protagonistCalculation,
    secondsPerTurn: request.secondsPerTurn,
    ...(assassin ? { assassin } : {}),
    ...(drainSlots.length ? { drainSlots } : {}), ...(activeDrainSlots.length ? { activeDrainSlots } : {}),
    ...(fixedSkill === "vanguard" ? { vanguardDrain: true } : {}),
    ...(fixedSkill ? { fixedSkill } : {}),
    ...(fixedSkill === "armguards" && mantra && !request.debuffSettings?.immune
      ? { mantraChance: debuffs.jobDebuffChance(80) } : {}),
    ...(fighterChargeModifier ? { fighterChargeModifier } : {}),
    ...(fighter ? { fighterMode: request.mode, toughnessEnabled: (deck.protagonist.job?.level ?? 0) >= 20 } : {}),
    ...(selfStats.some(b => b.frame === "vinland") ? { vinlandGain: 100 } : {}),
    ...(norden && selfStats.some(b => b.frame === "vinland" && b.expiresOnTurn === state.turn + 1) ? { vinlandRecast: true } : {}),
    ...(banahogg && !defeated.includes(0) ? { banahogg: {
      hit: jobFollowUp(withJobCritical(calculationFor({}, ["2","3","4","1","6","5"][Number(request.calculation.enemy.elementCode)-1])), "banahogg",
        deck.weapons.some(w => w.position === "grid" && w.slot === 2 && w.weaponKindCode === "1" && w.elementCode === deck.protagonist.elementCode)),
      element: rhythmKinds[Number(deck.protagonist.elementCode)-1],
      defenseChance: debuffs.jobDebuffChance(80), elementChance: debuffs.jobDebuffChance(),
    } } : {}),
    ...(aura === "healing" && state.weaponCasts?.autoRevive ? { revivePercent: Math.min(100, (100 + resolution.healing.amountPercent) / 2) } : {}),
    ...(state.statBuffs?.some(b => b.frame === "reincarnation") ? {
      reincarnationPercent: Math.min(100, (100 + resolution.healing.amountPercent + (["120201","120301"].includes(protagonistConfig.jobId ?? "") ? 100 : 0)) / 4)
    } : {}),
    ...(state.weaponCasts?.therapy ? { therapy: jobHealing(deck, resolution.healing, state,
      { percent: 30, flat: 150, additiveCrest: true }, protagonistConfig.jobId === "120301" && ml < 30 ? 3000 : 5000, protagonistConfig.jobId === "120301"),
      therapyRevive: ["nirvana","pilgrimage"].includes(healAllWeapon(deck) ?? ""),
      therapyShorten: protagonistConfig.jobId === "120301" ? (ml >= 30 ? 2 : 0) : 1 } : {}),
    ...(mana?.key === "yggdrasil" ? { manaCounter: manaDamage(mana,calculationFor({}),undefined,4,1,73750) } : {}),
    ...(mana?.key === "perfida" ? { restoreCrest: crestByElement[deck.protagonist.elementCode ?? ""] } : {}),
    ...(kingReserve ? { kingsWisdom: { hit: jobFollowUp(calculationFor({}), "king"), chance: debuffs.jobDebuffChance(),
      ...(diadem ? { extra: jobFollowUp(calculationFor({}), "kingExtra") } : {}) } } : {}),
    ...(cavalry ? { cavalry: { spear: cavalry === "3", command, shorten: ml >= 20,
      ...(selfStats.some(b => b.frame === "commander") ? { response: jobFollowUp(calculationFor({}), "commander"),
        chance: debuffs.jobDebuffChance() } : {}) } } : {}),
    ...(protagonistConfig.jobId === "200301" ? { lifeSaving: triggeredHeal(10, 1500) } : {}),
    ...(selfStats.some(b => b.frame === "diligence") ? { diligenceHeal: triggeredHeal(10, 1000) } : {}),
    ...(selfStats.some(b => b.frame === "birdsong") ? { birdsongHeal: triggeredHeal(10, 1000) } : {}),
    ...(song ? { woodcutter: { songChance, heal: triggeredHeal(20, 1000), rareHeal: triggeredHeal(20, 3000), ...(songSpecial
      ? { specialEnhanced, special: jobFollowUp(calculationFor({}), "songSpecial", specialEnhanced), chance: debuffs.jobDebuffChance() } : {}) } } : {}),
    ...(garrote === "英勇" ? { garroteBravery: true } : {}),
    ...(selfStats.some(b => b.frame === "sneak") ? { sneak: jobFollowUp(calculationFor({}), "sneak"), sneakChance: debuffs.jobDebuffChance() } : {}),
    ...(protagonistConfig.abilityIds?.includes("203951") && !defeated.includes(0)
      ? { dawn: jobFollowUp(withJobCritical(calculationFor({})), "dawn"), dawnGain: chargeGain(20, fighterChargeModifier), dawnChance: debuffs.jobDebuffChance() } : {}),
    ...(protagonistConfig.jobId === "460301" ? { omenType: request.reactionSettings?.omenType } : {}),
    ...(shieldsworn && !defeated.includes(0) ? { shieldsworn: {
      track: !!protagonistConfig.abilityIds?.includes("203450"),
      ...(fullOath ? { response: jobFollowUp(fullOath, "oath") } : {}),
    } } : {}),
    ...(protagonistConfig.abilityIds?.includes("202531") && !defeated.includes(0)
      ? { thermopylae: calculationFor({}) } : {}),
    ...(emblemSkill === "tetra" ? { tetraCircle: true } : {}),
    ...(activeStats(state, 0, state.turn).some(b => b.frame === "reactiveSeal")
      ? { reactiveSeal: jobFollowUp(calculationFor({}), "reactiveSeal") } : {}),
    ...((state.weaponCasts?.brutalCells ?? 0) >= 3 ? { brutal: jobFollowUp(calculationFor({}), "brutal"), brutalChance: debuffs.jobDebuffChance() } : {}),
    ...(bout || state.weaponCasts?.champ ? { saltHeal: triggeredHeal(10, 1000), skySplitter: jobFollowUp(calculationFor({}), bout ? "skySplitter" : "champ") } : {}),
    ...(heel ? { heelSpecial: jobFollowUp(calculationFor({}),"heelSpecial"), heelChance: debuffs.jobDebuffChance(), heelToxinChance: debuffs.jobDebuffChance(10000) } : {}),
    ...(minuet?.amount === 10 ? { accelerando: jobFollowUp(calculationFor({}), "accelerando") } : {}),
    ...(selfStats.some(b => b.frame === "arcane") ? { arcane: jobFollowUp(calculationFor({}), "arcane") } : {}),
    ...(protagonistConfig.abilityIds?.includes("202781") && !defeated.includes(0)
      ? { rebellion: jobFollowUp(calculationFor({}), "rebellion") } : {}),
    ...(selfStats.some(b => b.frame === "martial") ? { martial: jobFollowUp(calculationFor({}), "martial") } : {}),
    ...(state.weaponCasts?.bombTurn && state.weaponCasts.bombTurn <= state.turn + 1
      ? { bomb: jobFollowUp(calculationFor({}), "bomb") } : {}),
    ...(shieldsworn && selfStats.some(b => b.frame === "defiance") ? { defiance: true } : {}),
    ...(shieldsworn && protagonistConfig.abilityIds?.includes("203681") ? { hurl: jobFollowUp(fullOath ?? calculationFor({}), "shieldHurl") } : {}),
    ...(valor && state.weaponCasts?.valor?.enhanced ? { combatShield: jobFollowUp(calculationFor({}), "combatShield") } : {}),
    ...(relic && ml >= 20 && !defeated.includes(0) ? { autoAugment: { sword: relicKind === "1", plus: ml >= 30, heal: triggeredHeal(20, 2000) } } : {}),
    ...(valor && !defeated.includes(0) ? { valorHit: jobFollowUp(calculationFor({}), "valor") } : {}),
    ...(commander ? { shieldCommander: true } : {}),
    ...(guards.length ? { guards } : {}),
    ...(shieldsworn && skipped.has(0) && !defeated.includes(0) ? { defender: triggeredHeal(100, 1500) } : {}),
    ...(["170001", "170101", "170201"].includes(protagonistConfig.jobId ?? "") ? { lightweight: true } : {}),
    ...(emblemSkill === "rudolfina" && mainWeapon?.emblem === "魔獄" && !defeated.includes(0)
      ? { rudolfina: jobFollowUp(calculationFor({}), "rudolfina") } : {}),
    ...(step ? { danceOnDodge: true } : {}),
    ...(protagonistConfig.jobId === "210201" && selfStats.some(b => b.frame === "dodgeAll") &&
      forged?.family === "muramasa" && forged.stage !== "replica"
      ? { muramasaDodge: true } : {}),
    ...(emblemSkill === "johnDoe" && mainWeapon?.emblem === "天聖" && lineup.includes(0) && !defeated.includes(0)
      ? { johnDoe: jobFollowUp(calculationFor({}), "johnDoe") } : {}),
    ...(dancer ? { dancerOnDodge: true } : {}),
    ...(onDodge ? { onDodge } : {}),
    ...(incomingAttack ? { incomingAttack } : {}), ...(counterCalculation ? { counterCalculation } : {}),
    ...(Object.keys(specialCounters).length ? { specialCounters } : {}),
    ...(debuffs.defense ? { weaponDefense: debuffs.defense } : {}),
    ...(request.debuffSettings?.incomingKind === "abilitySeal"
      ? { trainingDebuff: { name: "アビリティ封印", status: "1111", immunity: protagonistConfig.jobId === "120301" ? "不屈の説法" : emblemSkill === "originalSin" ? "奸雄の賦性" : undefined } }
      : request.debuffSettings?.incomingKind === "blind"
      ? { trainingDebuff: { name: "暗闇", status: "1032", immunity: protagonistConfig.jobId === "170301" ? "闇夜の狩人" : undefined } } : {}),
    ...(onDodge || state.weaponCasts || state.weaponDebuffs || debuffs.defense ||
      deck.characters.some(c => c.position === "back" ? artifactValue(c, "sub_member_periodic_random_debuff") :
        artifactValue(c, "turn_end_chance_dispel_all") || artifactValue(c, "chance_advance_five_turns") ||
        artifactValue(c, "chance_to_keep_buff") || artifactValue(c, "knockout_party_random_buffs_once"))
      ? { mode: request.mode, nextElapsedSeconds: turn.endState.elapsedSeconds } : {}),
    ...(weaponTurnEnd ? { weaponTurnEnd } : {}),
    ...(tracking ? { weaponBattle: { ...tracking, mode: request.mode } } : {}),
    ...(artifactCleanses.length ? { artifactCleanses } : {}),
    ...(rangerLevel >= 20 && weakCount() >= 10 ? { houndImmune: true } : {}),
    ...(protagonistConfig.jobId === "160301" && ml >= 20 ? { strongStyle: true } : {}),
    ...(sumo ? { wellHonedBody: true } : {}),
    ...(spartanCleansed ? { spartanCleansed: true } : {}),
    ...(chainBurst ? { chainBurst } : {}),
    ...(abrupt ? { abrupt } : {}),
    ...(forestBath ? { forestBath: triggeredHeal(10, 1000) } : {}),
    ...(drumChain ? { festival: { turns: feverTurns, gauge: chargeGain(charges.length >= 4 ? 50 : charges.length === 3 ? 30 : 15,
      resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state,state.turn)) } } : {}),
    ...(kengoChain && charges.length >= 4 ? { kengoGauge: partyChargeGains(deck, state, 10) } : {}),
    ...(talismanChain ? { talismanGauge: partyChargeGains(deck, state, 10) } : {}),
    ...(chainBurst && !defeated.includes(0) && protagonistConfig.abilityIds?.includes("202961")
      ? { astraps: { ...jobFollowUp(calculationFor({}), "astraps"), hitCount: Math.min(10, 2 * charges.length),
        gain: chargeGain(20, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state,state.turn)), chance: debuffs.jobDebuffChance() } } : {}),
    ...(request.debuffSettings?.immune ? { debuffImmune: true } : {}),
    ...(turnEndHpDamage.length ? { turnEndHpDamage } : {}),
    ...(passiveSlots.length || state.fighterOrigin?.abilities ? { damageCompleteness: "partial" as const } : {}),
    ...(incomingReaction ? { incomingReaction } : {}), warnings: [...warnings] };
  // The synchronous runner can call the local calculator. Wire and cloned results
  // carry only the input, which resolveTurnEnd yields to the browser's API client.
  if (generated.thermopylae) Object.defineProperty(generated, "resolveThermopylae", { value: resolveThermopylae });
  return generated;
}
