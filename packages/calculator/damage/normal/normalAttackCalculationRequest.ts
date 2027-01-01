import { passiveChargeModifier } from "./chargeGainModifier.js";
import { excludesExtinctionCrest } from "../../environment/memorialItemConfig.js";
import { actionProgressSchema } from "../../character/artifactActions.js";
import { abilityProgressSchema } from "../../character/abilityProgress.js";
import { characterElementReductions } from "../../character/characterLimitBonuses.js";
import { divineStampBookEnabled } from "../../character/characterIdentity.js";
import { incomingAttackPower, rampartReduction } from "../common/incomingDamageCalculator.js";
import { hasTwelveWings } from "../../summon/tripleZero.js";
import { USED_LIGNOID_ATTACK } from "../common/incomingDamageBase.js";
import { resolveRingOfDeathSettings, ringOfDeathDamageModifiers, RING_OF_DEATH_WARNING } from "../../environment/ringOfDeath.js";
import { characterStatProfile } from "../../character/characterCatalogView.js";
import { characterWeaponTraits } from "../../character/characterCombatProfiles.js";
import { z } from "zod";
import { resolveWeaponEvents, weaponSkillStateSchema } from "../../weapon/weaponSkillEvents.js";
import { calculateBattleHp } from "../common/battleHpCalculator.js";
import { resolveCalculatorDeckConfig } from "../../deck/calculatorDeckResolver.js";
import { parseCalculatorDeckConfig } from "../../deck/calculatorDeckConfig.js";
import { resolveAbilityBonuses } from "../ability/abilityBonusResolver.js";
import { jobOverdriveReduction, resolveProtagonistIncomingDamageBonuses } from "../../protagonist/protagonistIncomingDamageBonuses.js";
import { elementalSuperiorityPercent } from "../common/baseDamageCalculator.js";
import { FIGHTER_ORIGIN_ID, FIGHTER_ORIGIN_UNRESOLVED } from "../../protagonist/fighterOriginState.js";
import { resolveBattleSupportSummon } from "../../summon/summonCatalog.js";
import {
  calculateNormalAttackDamage,
  type NormalAttackDamageResult,
  type NormalAttackDamageOptions,
} from "./normalAttackDamageCalculator.js";
import type {
  AccountBonusSnapshot,
  BattleSnapshot,
  DeckSummonAura,
  DamageCalculationInput,
  EffectiveWeaponSkillEffect,
  DamageModifier,
} from "../../types/index.js";

const optionalPercent = z.number().finite().min(0).max(1000).optional();

export const normalAttackCalculationRequestSchema = z
  .object({
    schemaVersion: z.literal(1),
    formationPreview: z.boolean().optional().describe("編成画面の予測用。開幕の攻撃大幅UPと風キャラの戦闘時攻撃補正を除外"),
    turn: z.number().int().positive().optional().describe("戦闘ターン。省略時は1ターン目として計算"),
    calculationModel: z
      .enum(["article-2026-07", "defense-first-provisional", "article-2026-07-experimental"])
      .optional(),
    deckConfig: z.record(z.unknown()).describe("CalculatorDeckConfig v1"),
    attacker: z.object({
      characterSlot: z.number().int().min(1).max(5),
      currentHpPercent: z.number().finite().positive().max(100).optional(),
      coupledConfectionActive: z.boolean().optional(),
      artifactEntry: z.boolean().optional(),
      chargeSpentLastTurn: z.number().int().nonnegative().safe().optional(),
      artifactActions: actionProgressSchema.optional(),
      abilityProgress: abilityProgressSchema.optional(),
      artifactStartBuffs: z.object({ attackUp: z.boolean(), damageCapUp: z.boolean() }).strict().optional(),
    }).strict().optional().describe("前衛キャラの単発通常攻撃。シンダラ(バレンタイン)/サリエル/浴衣イルザのアビリティ未使用時に対応。シンダラは双子緒虎の有無を明示"),
    protagonistCurrentHpPercent: z.number().finite().positive().max(100).default(100),
    mythicalLancerLevel: z.number().int().min(0).max(5).optional().describe("攻撃時点の神伝の槍手Lv。省略時は開始時の槍/斧本数"),
    fighterSpiritLevel: z.number().int().min(0).max(5).optional().describe("攻撃時点の闘心Lv。省略時0。攻防・確定クリティカル・与ダメージ加算・通常分割に使用（暫定）"),
    beastFangDebuffHit: z.boolean().optional().describe("Fang攻防DOWNの命中観測/シナリオ。未指定は命中不明で新規数値付与なし"),
    weaponSkillState: weaponSkillStateSchema.optional(),
    battleEffects: z.object({
      normalBuffPercent: optionalPercent,
      quirkPenalty: z.number().min(0).max(90).optional(),
      fangStacks: z.number().int().min(0).max(5).optional(),
      uniqueBuffPercent: optionalPercent,
      stancePenalty: z.boolean().optional(),
      stackedBuffPercent: optionalPercent,
      perpetuityBuffPercent: optionalPercent,
      defenseBuffPercent: z.number().min(0).max(2000).optional(),
      defensePenaltyPercent: z.number().min(0).max(100).optional(),
      elementAttackPercent: optionalPercent,
      criticalDamageBonusPercent: optionalPercent,
      defeatedPositions: z.array(z.number().int().min(0).max(5)).max(5).optional(),
      tripleZeroLost: z.literal(true).optional(),
      allyDebuffed: z.boolean().optional(),
      criticalSupplementalDamage: z.number().finite().min(0).max(1_000_000).optional(),
      damageCapPercent: optionalPercent,
      abilityBuffPercent: optionalPercent,
      jobAbilityCapPercent: z.number().min(0).max(50).optional(),
      jobAbilitySupplemental: z.number().int().min(0).max(100000).optional(),
      jobChargePercent: optionalPercent,
      jobChargeCapPercent: optionalPercent,
      jobSpecialChargeCapPercent: optionalPercent,
      sumoBout: z.boolean().optional(),
      jobNormalAmpPercent: optionalPercent,
      jobAllAmpPercent: z.number().min(0).max(20).optional(),
      jobDefenseIgnorePercent: z.number().min(0).max(35).optional(),
      abilityNormalPursuitPercent: optionalPercent,
      abilityEchoIndex: z.number().int().min(0).max(2).optional(),
      anilaEcho: z.boolean().optional(),
      banditEcho: z.boolean().optional(),
      crestEcho: z.boolean().optional(),
      demonicEcho: z.boolean().optional(),
      circleEcho: z.boolean().optional(),
      breakAssassinPercent: z.number().refine(value => [250,280,350,400].includes(value)).optional(),
      narmayaEcho: z.boolean().optional(),
      anilaEchoFirst: z.boolean().optional(),
      piercingSight: z.boolean().optional(),
      summerStrength: z.boolean().optional(),
      summerPartyStrength: z.boolean().optional(),
      fallingMist: z.boolean().optional(),
      jobAssassinPercent: z.union([z.literal(20), z.literal(30), z.literal(50), z.literal(100), z.literal(280), z.literal(300)]).optional(),
      jobAbilityEchoPercent: z.literal(20).optional(),
      lastStorm: z.boolean().optional(),
      bloodOath: z.boolean().optional(),
      enemyPetrified: z.boolean().optional(),
      enemyCharmed: z.boolean().optional(),
      enemyRedHeat: z.boolean().optional(),
      divinity: z.boolean().optional(),
      activeWeaponSkillTypeCount: z.number().int().nonnegative().optional(),
      enemyBlinded: z.boolean().optional(),
      enemyInBreak: z.boolean().optional(),
      enemyInOverdrive: z.boolean().optional(),
      enemyOnslaught: z.boolean().optional(),
      flare: z.boolean().optional(),
      waterDamageCut: z.boolean().optional(),
      arcarum: z.boolean().optional(),
      buffCount: z.number().int().nonnegative().optional(),
      enemyDebuffCount: z.number().int().nonnegative().optional(),
      attackActionNumber: z.number().int().positive().optional(),
      normalAttackCount: z.number().int().min(1).max(3).optional(),
      enemyBountyLevel: z.number().int().min(0).max(10).optional(),
      enemyDefenseDownPercent: z.number().finite().min(0).max(100).optional(),
      enemyDefenseDownBeyondCapPercent: z.number().finite().min(0).max(99).optional(),
      enemySupplementalDamage: z.number().finite().min(0).max(1_000_000).optional(),
      jobSupplementalDamage: z.number().int().min(0).max(150000).optional(),
      supportSkillSupplementalDamage: z.number().finite().min(0).max(1_000_000).optional(),
      normalAttackSupplementalDamage: z.number().finite().min(0).max(1_000_000).optional(),
      enemyDamageTakenAmplificationPercent: z.number().finite().min(0).max(1_000).optional(),
    }).strict().optional().describe("攻撃時点で有効な敵弱体・与ダメージ加算。一般防御DOWNは50%上限、サポアビ与ダメージは主人公と最大値を採用する下書きモデル"),
    supportSummon: z
      .object({
        summonId: z.string().min(1),
        level: z.number().int().min(1).max(250).optional(),
        uncapLevel: z.number().int().min(0).max(6).optional(),
        transcendenceStage: z.number().int().min(1).max(5).optional(),
        nameHint: z.string().min(1).max(100).optional(),
      })
      .strict()
      .optional(),
    enemy: z
      .object({
        id: z.string().min(1).max(100).optional(),
        name: z.string().min(1).max(100).optional(),
        elementCode: z.enum(["1", "2", "3", "4", "5", "6", "7"]),
        defense: z.number().finite().positive().max(10000),
        attack: z.number().finite().nonnegative().max(1_000_000_000).optional(),
        maxHp: z.number().int().positive().optional(),
        specialDamageCap: z.union([z.literal(6600000), z.literal(13100000)]).optional(),
        hasModeGauge: z.boolean().optional(),
      })
      .strict().transform(enemy => ({
        ...enemy, attack: enemy.attack ?? (enemy.name === "ユーズド・木人" ? USED_LIGNOID_ATTACK : 10_000),
      })),
    modifiers: z
      .object({
        divineStampBookEnabled: z.boolean().optional(),
        ringOfDeathHpEnabled: z.boolean().optional(),
        ringOfDeathDamageEnabled: z.boolean().optional(),
        allElementAttackPercent: optionalPercent,
        elementAttackPercent: optionalPercent,
        shipAttackPercent: optionalPercent,
        furnaceAttackPercent: optionalPercent,
        jobNormalAttackDamagePercent: optionalPercent,
        damageDealtPercent: optionalPercent,
        targetElementDamagePercent: optionalPercent,
        damageCapPercent: optionalPercent,
        normalAttackDamageCapPercent: optionalPercent,
        extinctionCrestElementAttackPercent: optionalPercent,
        extinctionCrestDoubleAttackRatePercent: optionalPercent,
        extinctionCrestTripleAttackRatePercent: optionalPercent,
        chainBurstPerformancePercent: optionalPercent,
        chargeDamagePercent: optionalPercent,
        chargeDamageCapPercent: optionalPercent,
        abilityDamagePercent: optionalPercent.describe("大事なもの等の共通追加補正。主人公LB・コンプリート分を含めない"),
        abilityDamageLimitBonusPercent: optionalPercent.describe("主人公アビダメLBの置換値。キャラには適用しない"),
        abilityDamageCapPercent: optionalPercent.describe("大事なもの等の共通追加上限。主人公LB・コンプリート分を含めない"),
        abilityDamageCapLimitBonusPercent: optionalPercent.describe("主人公アビ上限LBの置換値。キャラには適用しない"),
        incomingDamageModifierMode: z.enum(["total", "additional"]).optional()
          .describe("省略/total: 明示値はLB込み合計の置換（未指定項目は編成LB）。additional: 明示値を編成LBへ追加。武器防御は別加算"),
        protagonistDefensePercent: optionalPercent.describe("LB込み防御合計の置換値。additional指定時はLBとHP最大時の防御を除く追加補正"),
        incomingElementalDamageReductionPercents: z.array(z.number().finite().min(0).max(100)).max(20).optional()
          .describe("LB込み軽減配列の置換値。additional指定時はLB以外の追加軽減（各要素は独立乗算）"),
      })
      .strict()
      .default({}),
    random: z
      .object({
        minimum: z.number().finite().positive().optional(),
        maximum: z.number().finite().positive().optional(),
        step: z.number().finite().positive().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export type NormalAttackCalculationRequest = z.input<typeof normalAttackCalculationRequestSchema>;

export interface NormalAttackCalculationResponse {
  schemaVersion: 1;
  warnings?: string[];
  harpMembers?: string[];
  swordOrKatanaMembers?: string[];
  doctorChargeModifiers?: Record<number, number>;
  battleHp: ReturnType<typeof calculateBattleHp>;
  weaponEvents?: ReturnType<typeof resolveWeaponEvents>;
  characterStats: ReturnType<typeof resolveCalculatorDeckConfig>["characterStats"];
  /** Resolved formation bonuses, including allies without a normal attack model. */
  positionWeaponEffects?: EffectiveWeaponSkillEffect[];
  deckResolutionIssues: ReturnType<typeof resolveCalculatorDeckConfig>["issues"];
  result: NormalAttackDamageResult;
  supportSummon?: {
    summonId: string;
    name: string;
    transcendenceStage?: number;
    uncapLevel?: number;
    auraSummary?: string;
    callableFromTurn: 1;
    statsIncluded: false;
    subAuraIncluded: false;
    mainOnlyAuraEffectsIncluded: false;
  };
}

function modifier(
  stage: DamageModifier["stage"],
  amountPercent: number | undefined,
  sourceId: string,
  sourceName: string,
  elementCode?: string,
  targetElementCode?: string,
  condition?: DamageModifier["condition"],
): DamageModifier[] {
  if (amountPercent === undefined || amountPercent === 0) return [];
  return [
    {
      stage,
      amountPercent,
      sourceType: "user-input",
      sourceId,
      sourceName,
      elementCode,
      targetElementCode,
      condition,
      verificationStatus: "下書き",
    },
  ];
}

// Apply to the parsed request only. Nested deck fields in z.record(z.unknown())
// can still point to the caller's saved formation.
export function applyTrialRestrictions(request: z.output<typeof normalAttackCalculationRequestSchema>) {
  if (!excludesExtinctionCrest(request.enemy)) return;
  const { protagonist } = parseCalculatorDeckConfig(request.deckConfig);
  if (protagonist.memorialItems?.includeExtinctionCrestInLocalResults) {
    request.deckConfig = { ...request.deckConfig, protagonist: { ...protagonist,
      memorialItems: { ...protagonist.memorialItems, includeExtinctionCrestInLocalResults: false } } };
  }
  request.modifiers.extinctionCrestElementAttackPercent = 0;
  request.modifiers.extinctionCrestDoubleAttackRatePercent = 0;
  request.modifiers.extinctionCrestTripleAttackRatePercent = 0;
}

// Apply once, before switching to a character's view of the deck. The King's aura also affects allies.
function enemyConditionSupports(input: DamageCalculationInput, enemyMaxHp?: number) {
  const job = input.deck.protagonist.job;
  const effects = input.battleEffects;
  if (!job || !effects || effects.defeatedPositions?.includes(0)) return effects;
  const bounty = effects.enemyBountyLevel ?? 0;
  const count = Math.min(10, effects.enemyDebuffCount ?? 0);
  const unique = effects.uniqueBuffPercent ?? 0;
  if (job.masterId === "140401" && bounty) return { ...effects, uniqueBuffPercent: unique + bounty };
  if (input.attacker) return effects;
  if (bounty && ["140001", "140101", "140201", "140301"].includes(job.masterId)) {
    const bonus = { ...effects, uniqueBuffPercent: unique + bounty };
    if (job.masterId === "140301" && (job.masterLevel ?? 0) >= 20 && bounty >= 9)
      bonus.supportSkillSupplementalDamage = Math.max(effects.supportSkillSupplementalDamage ?? 0,
        Math.min(100000, Math.floor((enemyMaxHp ?? 10000000) / 100)));
    return bonus;
  }
  if (!count) return effects;
  if (["170001", "170101", "170201", "170301"].includes(job.masterId))
    return { ...effects, uniqueBuffPercent: unique + 5 };
  if (job.masterId === "440301") return { ...effects, uniqueBuffPercent: unique + 2 * count };
  if (job.masterId === "170501" && (job.level ?? 0) >= 20) return {
    ...effects, perpetuityBuffPercent: (effects.perpetuityBuffPercent ?? 0) + 5 * count,
    abilityBuffPercent: (effects.abilityBuffPercent ?? 0) + 10 * count,
    jobAbilityCapPercent: (effects.jobAbilityCapPercent ?? 0) + 5 * count,
  };
  return effects;
}

/** Shared, side-effect-free facade used by the local Web UI and the MCP tool. */
export function resolveDamageCalculationRequest(input: unknown) {
  const request = parseNormalAttackCalculationRequest(input);
  const battle: BattleSnapshot = {
    turn: request.turn,
    schemaVersion: 1,
    enemies: [
      {
        slot: 1,
        enemyId: request.enemy.id ?? "manual-enemy",
        nameJp: request.enemy.name,
        elementCode: request.enemy.elementCode,
        defense: request.enemy.defense,
        maxHp: request.enemy.maxHp,
        hasModeGauge: request.enemy.hasModeGauge,
        defenseSource: "user-override",
      },
    ],
    enemyPassiveEffectCount: 0,
    fieldEffectCount: 0,
    supportSummon:
      request.supportSummon === undefined
        ? undefined
        : {
            masterId: request.supportSummon.summonId,
            name: request.supportSummon.nameHint,
            level: request.supportSummon.level,
            uncapLevel: request.supportSummon.uncapLevel,
            transcendenceStage: request.supportSummon.transcendenceStage,
          },
  };
  const supportSummon = resolveBattleSupportSummon(battle);
  const resolution = resolveCalculatorDeckConfig(request.deckConfig, supportSummon, {
    characterSlot: request.attacker?.characterSlot,
    activeWeaponSkillTypeCount: request.battleEffects?.activeWeaponSkillTypeCount,
  });
  const protagonistElementCode = request.attacker
    ? resolution.deck.characters.find((character) => character.slot === request.attacker!.characterSlot)?.elementCode ?? "6"
    : resolution.deck.protagonist.elementCode;
  const weaponEvents = resolveWeaponEvents(resolution.deck, request, protagonistElementCode, resolution.healing);
  const sharp = request.battleEffects?.breakAssassinPercent;
  if (!request.attacker && sharp && (request.battleEffects?.enemyInBreak || request.battleEffects?.enemyOnslaught) &&
      (resolution.deck.weaponAssassinPercent ?? 0) < sharp) {
    resolution.deck.weaponAssassinPercent = sharp;
    delete resolution.deck.weaponAssassinSource;
  }
  const jobSharp = Math.max(request.battleEffects?.fallingMist ? 50 : 0, request.battleEffects?.jobAssassinPercent ?? 0);
  if (jobSharp > (resolution.deck.weaponAssassinPercent ?? 0)) {
    resolution.deck.weaponAssassinPercent = jobSharp;
    delete resolution.deck.weaponAssassinSource;
  }
  const memorialItems = parseCalculatorDeckConfig(request.deckConfig).protagonist.memorialItems;
  const ringOfDeath = resolveRingOfDeathSettings(memorialItems, request.modifiers);
  const accountModifiers: DamageModifier[] = [
    ...ringOfDeathDamageModifiers(ringOfDeath.damageEnabled),
    ...modifier(
      "elemental-attack",
      request.modifiers.allElementAttackPercent,
      "manual-all-element-attack",
      "全属性攻撃力（手入力）",
    ),
    ...modifier(
      "elemental-attack",
      request.modifiers.elementAttackPercent,
      "manual-element-attack",
      "属性攻撃力（手入力）",
      protagonistElementCode,
    ),
    ...modifier(
      "elemental-attack",
      protagonistElementCode === resolution.deck.protagonist.elementCode ? request.modifiers.extinctionCrestElementAttackPercent : undefined,
      "memorial-item-extinction-crest",
      "神滅の印章",
      protagonistElementCode,
    ),
    ...modifier(
      "damage-dealt",
      request.modifiers.damageDealtPercent,
      "manual-damage-dealt",
      "与ダメージ（手入力）",
      protagonistElementCode,
    ),
    ...modifier(
      "target-element-damage",
      request.modifiers.targetElementDamagePercent,
      "manual-target-element-damage",
      "対属性与ダメージ（手入力）",
      protagonistElementCode,
      request.enemy.elementCode,
    ),
    ...modifier("damage-cap", request.modifiers.damageCapPercent, "memorial-item-9014", "オプリメル・フラゴル"),
    ...modifier(
      "normal-attack-damage-cap",
      request.modifiers.normalAttackDamageCapPercent,
      "memorial-item-four-saints",
      "四聖の玲瓏佩・龍心",
      protagonistElementCode,
    ),
  ];
  const accountBonuses: AccountBonusSnapshot | undefined =
    accountModifiers.length === 0 && !ringOfDeath.hpEnabled
      ? undefined
      : { schemaVersion: 1, modifiers: accountModifiers, issues: ringOfDeath.hpEnabled || ringOfDeath.damageEnabled ? [RING_OF_DEATH_WARNING] : [], ringOfDeath };

  if (request.modifiers.jobNormalAttackDamagePercent !== undefined) {
    resolution.deck.protagonist.job ??= {
      masterId: "manual-job",
      weaponKindCodes: [],
    };
    resolution.deck.protagonist.job.damageModifiers ??= [];
    // The explicit account completion input replaces the imported value.
    resolution.deck.protagonist.job.damageModifiers = resolution.deck.protagonist.job.damageModifiers.filter(
      (effect) => effect.sourceId !== "my_job_class_if:final_attack_rise_plus",
    );
    resolution.deck.protagonist.job.damageModifiers.push(
      ...modifier(
        "normal-attack-damage",
        request.modifiers.jobNormalAttackDamagePercent,
        "manual-job-normal-attack-damage",
        "ジョブ通常攻撃与ダメージ（手入力）",
        protagonistElementCode,
        undefined,
        "non-class-v",
      ),
    );
  }

  resolution.deck.protagonist.memorialDoubleAttackRatePercent =
    request.modifiers.extinctionCrestDoubleAttackRatePercent;
  resolution.deck.protagonist.memorialTripleAttackRatePercent =
    request.modifiers.extinctionCrestTripleAttackRatePercent;

  const protagonist = parseCalculatorDeckConfig(request.deckConfig).protagonist;
  const defense = resolution.protagonistDefenseCompletion;
  const od = jobOverdriveReduction(protagonist.jobId);
  const overdriveReductionPercent = !request.attacker && request.enemy.hasModeGauge !== false && request.battleEffects?.enemyInOverdrive
    ? defense.overdriveReductionPercent + od.percent : 0;
  const fixedDefense = request.modifiers.incomingDamageModifierMode !== "additional"
    && request.modifiers.protagonistDefensePercent !== undefined;
  const incoming = resolveProtagonistIncomingDamageBonuses(protagonist, request.enemy.elementCode, request.modifiers);
  incoming.elementalDamageReductionPercents = [...incoming.elementalDamageReductionPercents,
    ...characterElementReductions(resolution.deck, request.battleEffects?.defeatedPositions, request.enemy.elementCode)];
  const calculationInput: DamageCalculationInput = {
    schemaVersion: 1,
    divineStampBookEnabled: divineStampBookEnabled(memorialItems, request.modifiers),
    deck: resolution.deck,
    attacker: request.attacker,
    battle,
    targetEnemySlot: 1,
    protagonistCurrentHpPercent: request.protagonistCurrentHpPercent,
    mythicalLancerLevel: request.mythicalLancerLevel,
    fighterSpiritLevel: request.fighterSpiritLevel,
    battleEffects: request.enemy.hasModeGauge === false && request.battleEffects
      ? { ...request.battleEffects, enemyInOverdrive: false, enemyInBreak: false }
      : request.battleEffects,
    accountBonuses,
    crewModifiers: {
      shipAttackPercent: request.modifiers.shipAttackPercent,
      furnaceAttackPercent: request.modifiers.furnaceAttackPercent,
    },
    incomingDamage: {
      enemyAttack: incomingAttackPower(request.enemy, protagonistElementCode),
      rampartReductionPercent: rampartReduction(resolution.deck, request.battleEffects?.defeatedPositions),
      ...incoming,
      ...(!request.attacker && !fixedDefense && defense.fullHpDefensePercent
        ? { fullHpDefensePercent: defense.fullHpDefensePercent } : {}),
      ...(overdriveReductionPercent ? { overdriveReductionPercent } : {}),
    },
    abilityDamage: resolveAbilityBonuses(protagonist,
      resolution.protagonistAbilityCompletion, request.modifiers, request.attacker !== undefined),
  };

  calculationInput.battleEffects = enemyConditionSupports(calculationInput, request.enemy.maxHp);
  const effects = calculationInput.battleEffects;
  if (!request.attacker && hasTwelveWings(resolution.deck.summons, effects?.tripleZeroLost, effects?.defeatedPositions)) {
    calculationInput.battleEffects = { ...effects, perpetuityBuffPercent: (effects?.perpetuityBuffPercent ?? 0) + 36 };
    if (!fixedDefense) calculationInput.incomingDamage!.defensePercent += 60;
  }
  // Use the level at the start of the hit for both battle and standalone previews.
  const spirit = !request.attacker && resolution.deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID
    ? request.fighterSpiritLevel ?? 0 : 0;
  if (spirit) {
    const effects = calculationInput.battleEffects = { ...calculationInput.battleEffects };
    effects.perpetuityBuffPercent = (effects.perpetuityBuffPercent ?? 0) + 30;
    effects.defenseBuffPercent = (effects.defenseBuffPercent ?? 0) + 50;
    if (spirit >= 2 && (request.enemy.elementCode === "7" || effects.piercingSight || effects.lastStorm ||
        elementalSuperiorityPercent(protagonistElementCode, request.enemy.elementCode) > 0))
      effects.criticalDamageBonusPercent = (effects.criticalDamageBonusPercent ?? 0) + 20;
    if (spirit >= 3) effects.jobSupplementalDamage = (effects.jobSupplementalDamage ?? 0) + 30000;
  }
  return { request, calculationInput, resolution, supportSummon, weaponEvents, odWarning: overdriveReductionPercent ? od.warning : undefined };
}

function supportAuraSummary(aura: DeckSummonAura) {
  const summary = aura.effects.filter(effect => "activation" in effect && effect.activation === "always")
    .map(effect => effect.description).join(" / ");
  if (!summary) return "この段階で計算に反映できるサポート加護はありません";
  return aura.verificationStatus === "下書き" ? summary + "（暫定）" : summary;
}

export function calculateNormalAttackFromRequest(input: unknown,
  diagnostics: Pick<NormalAttackDamageOptions, "compareDestructionPursuitRounding"> = {}): NormalAttackCalculationResponse {
  const { request, calculationInput, resolution, supportSummon, weaponEvents, odWarning } = resolveDamageCalculationRequest(input);
  const positionWeaponEffects = resolution.deck.effectiveWeaponSkillEffects?.filter(effect => {
    const { target } = effect;
    return typeof target === "object" && "characterSlot" in target && resolution.deck.characters.some(
      ally => ally.position === "front" && ally.slot === target.characterSlot && ally.elementCode === effect.elementCode,
    );
  });
  return {
    schemaVersion: 1,
    ...(weaponEvents.length ? { weaponEvents } : {}),
    deckResolutionIssues: resolution.issues,
    warnings: [...(odWarning ? [odWarning] : []), ...(resolution.deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID ? [FIGHTER_ORIGIN_UNRESOLVED] : []), ...(calculationInput.accountBonuses?.issues ?? [])],
    characterStats: resolution.characterStats,
    ...(resolution.deck.protagonist.job?.masterId === "200301" && (resolution.deck.protagonist.job.masterLevel ?? 0) >= 20
      ? { doctorChargeModifiers: { 0: passiveChargeModifier(resolution.deck),
          ...Object.fromEntries(resolution.deck.characters.map(c => [c.slot, passiveChargeModifier(resolution.deck, c)])) } }
      : {}),
    ...(resolution.deck.protagonist.job?.masterId === "270301" ? { harpMembers: parseCalculatorDeckConfig(request.deckConfig).characters
      .filter(c => characterStatProfile(c.characterId)?.weaponKinds.includes("9")).map(c => c.characterId) } : {}),
    ...(resolution.deck.protagonist.job?.masterId === "230301" ? { swordOrKatanaMembers: parseCalculatorDeckConfig(request.deckConfig).characters
      .filter(c => (characterStatProfile(c.characterId) ?? characterWeaponTraits(c.characterId)).weaponKinds
        .some(kind => kind === "1" || kind === "10")).map(c => c.characterId) } : {}),
    ...(positionWeaponEffects?.length ? { positionWeaponEffects } : {}),
    battleHp: calculateBattleHp(resolution.deck, supportSummon, calculationInput.divineStampBookEnabled, calculationInput.accountBonuses?.ringOfDeath?.hpEnabled),
    result: calculateNormalAttackDamage(calculationInput, {
      ...diagnostics,
      formationPreview: request.formationPreview,
      baseDamageModel: request.calculationModel,
      multiplierMin: request.random?.minimum,
      multiplierMax: request.random?.maximum,
      multiplierStep: request.random?.step,
    }),
    supportSummon:
      supportSummon === undefined
        ? undefined
        : {
            summonId: supportSummon.masterId,
            name: supportSummon.name,
            ...(request.supportSummon?.level !== undefined || request.supportSummon?.uncapLevel !== undefined || request.supportSummon?.transcendenceStage !== undefined ? {
              transcendenceStage: supportSummon.transcendenceStage,
              uncapLevel: supportSummon.uncapLevel,
              auraSummary: supportAuraSummary(supportSummon.aura),
            } : {}),
            callableFromTurn: 1,
            statsIncluded: false,
            subAuraIncluded: false,
            mainOnlyAuraEffectsIncluded: false,
          },
  };
}

export function parseNormalAttackCalculationRequest(input: unknown) {
  const request = normalAttackCalculationRequestSchema.parse(input);
  applyTrialRestrictions(request);
  return request;
}
