import { mechanicChips, validChips, mechanicActions, mechanicUnits, availableManeuvers, companionAction } from "@gbf/calculator/protagonist/mechanic.js";
import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
import { protagonistChargeLimit } from "./turnSpending.js";
import { healingEchoesSchema, takenSchema } from "./characterAbility.js";
import { partyActionProgressSchema } from "@gbf/calculator/character/artifactActions.js";
import { partyAbilityProgressSchema } from "@gbf/calculator/character/abilityProgress.js";
import { characterDebuffAccuracy } from "@gbf/calculator/character/characterEnhancements.js";
import { characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { windActors, windSupport, type WindActor } from "@gbf/calculator/character/windSupport.js";
import { windChargeNames } from "@gbf/calculator/character/windCharge.js";
import { mutinyIds, weaponStackLimits } from "@gbf/calculator/weapon/weaponEventRules.js";
import { addSeconds, elapsedAtStart } from "./battleTime.js";
import { z } from "zod";
import { omenGoalSchema } from "./omen.js";
import { applyIntrinsicEnemyDebuffs, debuffEffects, debuffKinds, intrinsicEnemyDebuffs } from "./battleDebuffs.js";
import { fireRounds } from "./bulletMagazine.js";
import { chargeGain, normalChargeGain, resolveWeaponAttackSequence, weaponSwings } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { calculateWeaponOverskills } from "@gbf/calculator/weapon/weaponOverskills.js";
import { advanceEnemyCt, drainEnemyCt, enemyCtSchema } from "./enemyCt.js";
import { assassinSchema } from "./weaponAssassin.js";
import { manaturaKeys, type manaSkill } from "@gbf/calculator/protagonist/manatura.js";
import { crestByElement } from "./weaponBuffs.js";
import { countActiveBuffs, checkCrestLimit, allyBuffsSchema, grantCrest, grantGrimnir, grantKeen, grantRhomphaia, rhomphaiaEffects } from "./weaponBuffs.js";
import { boostedCharge } from "./partyCharge.js";
import { activeStats, applyStats, drumGaugeBoost, jobGaugeBoost, multiattackBuffs, oneUseEcho, shorted, statBuffsSchema } from "./statBuffs.js";
import { dualBlades } from "@gbf/calculator/protagonist/weaponMastery.js";
import { activeChargeWeapon, weaponChargeStateSchema } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { resolveCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckResolver.js";
import { resolveProtagonistNormalAttackSupport } from "@gbf/calculator/protagonist/protagonistNormalAttackSupport.js";
import { normalAttackCalculationRequestSchema, resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { calculateAutomaticAbilityDamage, AUTOMATIC_ABILITY_PROFILES, type AutomaticAbilityId } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";

import { applyIlsaBuff, initialIlsaState, ilsaBattleStateSchema, resetIlsaOnCharge } from "@gbf/calculator/character/ilsaBattleState.js";
import { consumeFighterOriginGauge, fighterOriginStateSchema, FIGHTER_ORIGIN_ID } from "@gbf/calculator/protagonist/fighterOriginState.js";
import { configureFighterAbilities, castFighterAbility, fighterNormalTriggers, type FighterAbilityEvent } from "@gbf/calculator/protagonist/fighterOriginAbilities.js";
import { fighterLoadoutFromDeck, validateOriginLevels } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { applyBeastFangCap, BEAST_FANG_WARNING } from "@gbf/calculator/damage/ability/beastFangDamage.js";

export const automaticAbilityConditionsSchema = normalAttackCalculationRequestSchema.pick({
  enemy: true, modifiers: true, supportSummon: true, beastFangDebuffHit: true,
}).extend({
  protagonistCurrentHpPercent: z.number().finite().positive().max(100),
  characters: z.array(normalAttackCalculationRequestSchema.shape.attacker.unwrap().omit({ coupledConfectionActive: true })
    .extend({ currentHpPercent: z.number().finite().positive().max(100) })).max(3),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.characters.map((character) => character.characterSlot)).size !== value.characters.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["characters"], message: "キャラ枠が重複しています" });
  }
});

const rateSchema = z.object({
  doubleAttackRatePercent: z.number().finite().min(0).max(100),
  tripleAttackRatePercent: z.number().finite().min(0).max(100),
}).strict();
const actorRateSchema = rateSchema.extend({ openingFourTurns: rateSchema.optional() }).strict();

export const battleActionGenerationRequestSchema = z.object({
  schemaVersion: z.literal(1),
  deckConfig: z.record(z.unknown()).describe("CalculatorDeckConfig v1"),
  turns: z.number().int().min(1).max(100),
  secondsPerTurn: z.number().finite().positive().max(3600),
  chargeAttack: z.literal(false),
  manualAbilities: z.literal(false),
  automaticAbilityConditions: automaticAbilityConditionsSchema.optional().describe("自動アビリティを計算する固定HP・敵・加護・大事なもの条件。未指定はdamage:null。クリティカル不発、HP推移なしの候補モデル"),
  multiattack: z.object({
    mode: z.enum(["minimum", "maximum", "sample"]),
    seed: z.number().int().min(0).max(0xffffffff).default(1),
    rates: z.object({
      protagonist: actorRateSchema,
      cidala: actorRateSchema,
      sariel: actorRateSchema,
      anila: actorRateSchema.optional(),
    }).strict().optional().describe("全補正込みの実効DA/TA率。未入力を実測から推定しない。openingFourTurnsは開幕4ターンのみの置換値"),
  }).strict(),
}).strict().superRefine((value, ctx) => {
  if (value.multiattack.mode === "sample" && !value.multiattack.rates) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["multiattack", "rates"], message: "抽選には主人公・シンダラ・サリエルの実効DA/TA率が必要です" });
  }
});

export type BattleActionGenerationRequest = z.input<typeof battleActionGenerationRequestSchema>;
type NormalAttackPatch = Pick<NormalAttackCalculationRequest, "attacker" | "mythicalLancerLevel" | "fighterSpiritLevel" | "battleEffects">;
type ActorKey = "protagonist" | "cidala" | "sariel" | "ilsa" | WindActor;
export const battleActionStateSchema = z.object({
  turn: z.number().int().min(1).max(101),
  elapsedSeconds: z.number().finite().min(0).max(360000).optional(),
  protagonistHitCount: z.number().int().min(0).max(100000),
  mythicalLancerLevel: z.number().int().min(0).max(5),
  otherSelfReady: z.boolean(),
  chocolateStacks: z.number().int().min(0).max(10),
  chocolateExpiresAt: z.number().finite().min(0).max(360000),
  ilsa: ilsaBattleStateSchema.optional(),
  gale: z.object({ slot: z.number().int().min(1).max(5), level: z.number().int().min(0).max(10), hits: z.number().int().nonnegative() }).strict().optional(),
  narmayaDoubleTurn: z.number().int().positive().optional(),
  artifactTaken: takenSchema.optional(),
  healingEchoes: healingEchoesSchema.optional(),
  actionProgress: partyActionProgressSchema.optional(),
  abilityProgress: partyAbilityProgressSchema.optional(),
  windReady: z.record(z.enum(["anila", "grimnir", "summer", "sheep", "butterfly", "mist", "espoir"]), z.number().int().positive()).optional(),
  windField: z.literal("5031").optional(),
  weaponCharge: weaponChargeStateSchema.optional(),
  allyBuffs: allyBuffsSchema.optional(),
  statBuffs: statBuffsSchema.optional(),
  athenaReadyOnTurn: z.record(z.string().regex(/^(support|deck:(main|grid):\d+)$/), z.number().int().min(1).max(109)).optional(),
  tripleZeroLost: z.literal(true).optional(),
  assassin: assassinSchema.optional(),
  enemyCt: enemyCtSchema.optional(),
  weaponDebuffs: z.array(z.object({
    kind: z.enum(debuffKinds), count: z.number().int().positive(),
    expiresAt: z.number().finite().positive().optional(), expiresOnTurn: z.number().int().positive().optional(),
  }).strict()).max(debuffKinds.length).refine(list => new Set(list.map(e => e.kind)).size === list.length &&
    list.every(e => e.count <= debuffEffects[e.kind].max && (("seconds" in debuffEffects[e.kind])
      ? e.expiresAt !== undefined && e.expiresOnTurn === undefined : e.expiresOnTurn !== undefined && e.expiresAt === undefined)),
    "武器弱体の重複、累積数または期限が不正です").optional(),
  weaponCasts: z.object({
    overtrance: z.number().int().min(1).max(106).optional(),
    robe: z.number().int().min(1).max(103).optional(),
    mythicalArmsSpent: z.boolean().optional(),
    einherjar: z.literal(true).optional(),
    gateLevel: z.number().int().min(0).max(10).optional(),
    realm: z.number().int().min(0).max(2).optional(),
    recastCharge: z.literal(true).optional(),
    bladeEnergy: z.number().int().nonnegative().optional(),
    bladeEnergyCap: z.number().int().min(15).optional(),
    ammo: z.object({ left: z.number().int().min(0).max(6), beltUntil: z.number().int().min(1).max(103).optional() }).strict().optional(),
    circles: z.array(z.number().int().min(0).max(2)).length(6).optional(),
    gearSpent: z.record(z.number().int().min(0).max(21)).optional(),
    gearUses: z.number().int().min(0).max(999).optional(),
    execution: z.number().int().min(0).max(10).optional(),
    // 100ターン目に使用間隔16ターンのアビリティを使った場合まで受け付ける。
    readyOnTurn: z.record(z.number().int().min(1).max(116)),
    prayer: z.object({ count: z.number().int().min(1).max(5), expires: z.number().int().positive() }).strict().optional(),
    counter: z.object({ count: z.number().int().positive().safe(), expires: z.number().int().positive(),
      rank: z.union([z.literal(1), z.literal(2), z.literal("monk"), z.literal("gauntlet"), z.literal("belt"), z.literal("wrestler"), z.literal("sumo"), z.literal("sword"), z.literal("kengo")]).optional() }).strict().optional(),
    salsa: z.number().int().min(1).max(10).optional(),
    companion: z.object({ energy: z.number().int().min(0).max(12), tankChips: z.number().int().min(0).max(2), maneuver: z.boolean(),
      chips: z.array(z.enum(mechanicChips)).max(4).optional(), action: z.enum(mechanicActions).optional(), unit: z.enum(mechanicUnits).optional() })
      .strict().refine(c => c.energy <= 10 + c.tankChips && (!c.chips || validChips(c.unit ?? "assault", c.chips, c.tankChips)) &&
        availableManeuvers(c.unit ?? "assault").includes(companionAction(c))).optional(),
    mystic: z.object({ mp: z.number().int().min(0).max(15), active: z.boolean() }).strict().optional(),
    talismans: z.number().int().min(0).max(10).optional(),
    infamy: z.number().int().min(0).max(5).optional(),
    infamyReset: z.literal(true).optional(),
    requiemSpent: z.literal(true).optional(),
    paladin: z.boolean().optional(),
    ballroomUntil: z.number().int().positive().optional(),
    banquetEnd: z.number().int().min(1).max(102).optional(),
    surplus: z.number().int().min(0).max(10).optional(),
    wizardBurst: z.number().int().min(1).max(6).optional(),
    mana: z.object({
      key: z.enum(["none", ...manaturaKeys]),
      stacks: z.number().int().min(0).max(5),
      delta: z.number().int().min(0).max(5),
      storage: z.number().int().min(0).max(3),
      backup: z.number().int().min(0).max(3),
      flurry: z.number().int().nonnegative(),
      boostedUntil: z.number().int().nonnegative(),
      restored: z.boolean(),
    }).strict().optional(),
    yashiori: z.number().int().min(0).max(8).optional(),
    chaosUntil: z.number().nonnegative().finite().optional(),
    twilightUntil: z.number().nonnegative().finite().optional(),
    boutStandby: z.number().int().min(1).max(11).optional(),
    bout: z.object({ expires: z.number().int().positive(), level: z.number().int().min(0).max(5),
      damage: z.number().int().min(0).lt(20000000), undying: z.boolean().optional() }).strict().optional(),
    champ: z.literal(true).optional(),
    rupies: z.number().int().min(0).max(100000).multipleOf(1000).optional(),
    tagStart: z.number().int().positive().optional(),
    autoRevive: z.boolean().optional(),
    panacea: z.enum(["healing","purging","aiding"]).optional(),
    fatalGauge: z.number().int().min(0).max(100).optional(),
    arpa: z.number().int().min(0).max(3).optional(),
    notes: z.object({
      passion: z.number().int().min(0).max(10),
      hope: z.number().int().min(0).max(10),
      harmony: z.number().int().min(0).max(10),
      triples: z.number().int().min(0).max(2),
    }).strict().optional(),
    harmonyTurn: z.number().int().positive().optional(),
    interruptedTurn: z.number().int().positive().optional(),
    guidance: z.literal(true).optional(),
    omen: z.object({
      goal: omenGoalSchema, original: z.number().int().min(1).max(9999999999),
      required: z.number().int().nonnegative(), progress: z.number().int().nonnegative(),
    }).strict().optional(),
    therapy: z.number().int().min(1).max(3).optional(),
    martialLevel: z.number().int().min(0).max(10).optional(),
    song: z.object({ count: z.number().int().min(0).max(2), expires: z.number().int().positive() }).strict().optional(),
    logger: z.number().int().min(1).max(3).optional(),
    melody: z.number().int().min(1).max(3).optional(),
    moshUntil: z.number().int().min(1).max(106).optional(),
    sunlight: z.number().int().min(1).max(3).optional(),
    arrows: z.number().int().min(0).max(3).optional(),
    valor: z.object({ turn: z.number().int().positive(), undying: z.boolean(), counters: z.number().int().min(0).max(6), enhanced: z.literal(true).optional() }).strict().optional(),
    shieldHurl: z.number().int().min(1).max(5).optional(),
    combatShield: z.literal(true).optional(),
    defianceTurn: z.number().int().positive().optional(),
    crownLevel: z.number().int().min(0).max(5).optional(),
    bloodRage: z.literal(true).optional(),
    bloodSharp: z.literal(true).optional(),
    xiphos: z.literal(true).optional(),
    xiphosTurn: z.number().int().positive().optional(),
    bowLevel: z.number().int().min(0).max(7).optional(),
    arrowType: z.enum(["拡散","重撃","病魔"]).optional(),
    swellTurn: z.number().int().positive().optional(),
    homingTurn: z.number().int().positive().optional(),
    spiralHits: z.number().int().min(0).max(79).optional(),
    blitzTurn: z.number().int().positive().optional(),
    flashTurn: z.number().int().positive().optional(),
    conversion: z.literal(true).optional(),
    dawnStacks: z.number().int().positive().optional(),
    nordenHits: z.number().int().min(0).max(40).optional(),
    ranger: z.object({
      standby: z.number().int().min(1).max(31), hits: z.number().int().min(0).max(19),
      reset: z.boolean(), criticals: z.number().int().min(0).max(40), element: z.string().max(2),
    }).strict().optional(),
    ravdosTurn: z.number().int().positive().optional(),
    sumoDouble: z.number().int().positive().optional(),
    weaponCharge: z.number().int().min(0).max(5).optional(),
    brutalCells: z.number().int().min(0).max(9).optional(),
    danceHits: z.number().int().nonnegative().optional(),
    bombTurn: z.number().int().positive().optional(),
    abilityLock: z.number().int().positive().optional(),
    nullifyElementTurn: z.number().int().positive().optional(),
    talismanCutTurn: z.number().int().positive().optional(),
    defenderTurn: z.number().int().positive().optional(),
    cells: z.number().int().min(0).max(5).optional(),
    suppressorUsed: z.literal(true).optional(),
    swordCells: z.literal(true).optional(),
    protection: z.number().int().min(0).max(2).optional(),
    dodge: z.boolean().optional(),
    bladeSwap: z.boolean().optional(),
    burstCharge: z.boolean().optional(),
    woolUntil: z.number().int().positive().optional(),
    diptychUntil: z.number().int().min(1).max(102).optional(),
    accuracyUntil: z.number().int().positive().optional(),
    resistanceUntil: z.number().finite().positive().optional(),
    authorityUntil: z.number().int().positive().optional(),
  }).strict().optional(),
  weaponLevels: z.object({
    burn: z.number().int().min(0).max(10).optional(),
    thunderstruck: z.number().int().min(0).max(10).optional(),
    retribution: z.number().int().min(0).max(10).optional(),
  }).strict().optional(),
  weaponStacks: z.record(z.string().refine(id => Object.hasOwn(weaponStackLimits, id)),
    z.object({ count: z.number().int().min(1).max(100), expiresOnTurn: z.number().int().min(1).max(106).optional() }).strict())
    .refine(stacks => Object.entries(stacks).every(([id, entry]) =>
      entry.count <= weaponStackLimits[id] && (id === "538" || mutinyIds.includes(id)) === (entry.expiresOnTurn !== undefined)),
      "武器スキルの累積数または失効ターンが不正です").optional(),
  fighterOrigin: fighterOriginStateSchema.optional(),
  defeatedPositions: z.array(z.number().int().min(0).max(5)).max(5).optional(),
  deathSentenceExpiresOnTurn: z.number().int().min(0).max(106),
}).strict();
export type BattleActionState = z.infer<typeof battleActionStateSchema>;
type GenerationOptions = {
  instantAttack?: "party" | "protagonist";
  volleys?: number[];
  passiveSlots?: number[];
  weaponDoubleAction?: boolean;
  frontOrder?: number[];
  skipAttackSlots?: number[];
  state?: BattleActionState;
  windCharge?: Map<number, { enabled: boolean; gauge: number }>;
  ilsaCharge?: { enabled: boolean; gauge: number };
  protagonistCharge?: { enabled: boolean; gauge: number };
  fighterLoadout?: string[];
  calculationContext?: Pick<NormalAttackCalculationRequest, "enemy" | "supportSummon" | "battleEffects">;
  fangEcho?: (position: number) => boolean;
  ammo?: { left: number; beltUntil?: number };
  diademFlurry?: () => boolean;
  manaSkill?: ReturnType<typeof manaSkill>;
  apsarasEcho?: boolean;
  sleepEcho?: boolean;
  steadyEcho?: boolean;
  heroPursuit?: () => number;
  previewNormalAttack?: (slot: number, count: number) => void;
  previewCharge?: (slot: number) => void;
  previewDryReload?: () => boolean;
  previewManatura?: () => void;
  chargeSlowLands?: () => boolean;
  previewWeaponCharge?: (weapon: NonNullable<ReturnType<typeof activeChargeWeapon>>, circles?: number[]) => void;
  weaponBounty?: (source: "diadem" | "oliver" | "storyteller", attempts: number, sequence: number) => number;
  storytellerProc?: boolean;
  normalArtifact?: () => { split: number; echo: number; targeted: boolean } | undefined;
  resolveAttackCount?: (position: number, patch: NormalAttackPatch, guaranteed: number, fighter?: BattleActionState["fighterOrigin"], volley?: number) => number;
  guaranteedCritical?: () => boolean;
  landsCharacterAbility?: (accuracy: number, element?: string) => boolean;
  resolveProc?: (ratePercent: number) => boolean;
  resolveCalculation?: (patch: NormalAttackPatch, fighter?: BattleActionState["fighterOrigin"], fang?: "beast-fang") => NormalAttackCalculationRequest;
};
export type GeneratedBattleEvent = {
  sequence: number;
  actorPosition: number;
  name: string;
  criticalBuff?: { ratePercent: number; damagePercent: number };
} & ({
  kind: "normal";
  healingEcho?: number;
  fangEcho?: boolean;
  woolEcho?: boolean;
  pneumaEcho?: boolean;
  purgingEcho?: boolean;
  taisaiEcho?: boolean;
  nordenEcho?: boolean;
  ballroomEcho?: boolean;
  apsarasEcho?: boolean;
  dawnProc?: boolean;
  addedHit?: boolean;
  addedHitPursuit?: number;
  attackCount: number;
  splitCount: number;
  swings?: ReturnType<typeof weaponSwings>;
  bodyHitCount: number;
  pursuitHitCount: number;
  calculationPatch: NormalAttackPatch;
} | {
  kind: "charge-attack";
  bladeSwap?: boolean;
  auxiliary?: boolean;
  fighterReplacement?: boolean;
  calculationStatus?: "未計算";
  hitCount: 0 | 1;
  windCharge?: WindActor;
  calculationPatch: NormalAttackPatch;
} | {
  kind: "automatic-ability";
  abilityId: AutomaticAbilityId;
  hitCount: number;
  calculationPatch: NormalAttackPatch;
  damage: ReturnType<typeof calculateAutomaticAbilityDamage> | null;
} | FighterAbilityEvent | {
  kind: "effect";
  effect: "ammo-reload" | "manatura" | "mana-taken" | "prowess-taken" | "bounty" | "boutCharge" | "chivalry" | "other-self-ready" | "target-charge" | "charge-ready" | "mythical-lancer-level" | "fighter-spirit-level" | "party-shield" | "dispel" | "dispel-all" | "weapon-buff" | "fighter-buff" | "fighter-full-heal";
  expiresOnTurn?: number;
  chargeCost?: number;
  value: number;
});

const CHARACTER_KEYS: Record<string, ActorKey> = {
  ...windActors,
  "3040512000": "cidala", "3040611000": "sariel", "3040456000": "ilsa",
};
const NAMES: Record<ActorKey, string> = {
  anila: "アニラ", grimnir: "グリームニル", narmaya: "ナルメア",
  protagonist: "主人公", cidala: "シンダラ", sariel: "サリエル", ilsa: "イルザ",
};

export function supportsFrontAction(id: string, level = 0) {
  return !!CHARACTER_KEYS[id] && level >= 80;
}

// A local, versioned PRNG: reproducible plans must not depend on Math.random().
function randomStream(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Pure action planning. Optional fixed damage conditions never come from a recorded action trace. */
function actionCopy(slot: number, enabled: boolean, events: GeneratedBattleEvent[]) {
  if (!slot || !enabled) return;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i];
    if (!event.actorPosition && (event.kind === "normal" || event.kind === "charge-attack")) return event;
  }
}

export function generateBattleActions(input: unknown, options: GenerationOptions = {}) {
  const request = battleActionGenerationRequestSchema.parse(input);
  const conditions = request.automaticAbilityConditions;
  const context = conditions ?? options.calculationContext;
  const resolved = context ? resolveDamageCalculationRequest({ schemaVersion: 1, deckConfig: request.deckConfig,
    enemy: context.enemy, supportSummon: context.supportSummon }).resolution : resolveCalculatorDeckConfig(request.deckConfig);
  const deck = resolved.deck;
  const gunCavalier = deck.protagonist.job?.masterId === "420301" && deck.weapons.some(w => w.position === "main" && w.weaponKindCode === "6");
  const lancer = deck.protagonist.job?.masterId === "190501" && (deck.protagonist.job.level ?? 0) >= 20;
  const fighter = deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID;
  const startCharge = deck.effectiveWeaponSkillEffects?.find(e => e.kind === "battle-start-charge");
  const turnEndCharge = deck.effectiveWeaponSkillEffects?.find(e => e.kind === "turn-end-charge-ready");
  const front = deck.characters.filter((character) => character.position === "front").sort((a, b) => a.slot - b.slot);
  if (new Set(front.map((character) => character.masterId)).size !== front.length) {
    throw new Error("同じキャラクターは各1人まで編成してください");
  }
  const activeFront = options.instantAttack === "protagonist" ? [] : front.filter(c => !options.passiveSlots?.includes(c.slot));
  for (const character of activeFront) {
    if (!supportsFrontAction(character.masterId, character.level)) {
      throw new Error(`前衛${character.slot}の行動効果は未対応です。現在はLv80以上の闇シンダラ・サリエル・浴衣イルザ・水着アニラ・バレグリームニル・リミナルメアに対応しています`);
    }
  }
  const versusia = deck.summons.find((summon) => summon.masterId === "2040448000" && summon.position === "main" && summon.uncapLevel === 4);
  const actors = [{ position: 0, key: "protagonist" as ActorKey }, ...activeFront.map((character) => ({
    position: character.slot, key: CHARACTER_KEYS[character.masterId],
  }))];
  const order = options.frontOrder;
  if (order) actors.sort((a,b) => order.indexOf(a.position) - order.indexOf(b.position));
  const attackSequences = new Map(actors.map(actor => {
    const member = front.find(c => c.slot === actor.position);
    const element = member ? characterWeaponActor(member).elementCode : deck.protagonist.elementCode;
    const state = options.calculationContext?.battleEffects;
    const conditions = actor.position === 0 ? state : options.resolveCalculation?.({
      attacker: { characterSlot: actor.position, currentHpPercent: 100 },
    }).battleEffects;
    const sequence = resolveWeaponAttackSequence(deck, conditions ?? state, element, actor.position === 0);
    const lb = characterLb(member);
    return [actor.position, { ...sequence, gainModifier: sequence.gainModifier + lb.gauge, cooldownChance: lb.cooldownChance }];
  }));
  const mcAttack = attackSequences.get(0)!;
  const ilsaBaseModifier = -35 + (attackSequences.get(actors.find(a => a.key === "ilsa")?.position ?? -1)?.gainModifier ?? 0);
  const katanaEmblem = deck.protagonist.job?.masterId === "220301"
    ? deck.weapons.find(w => w.position === "main")?.emblem : undefined;
  const initialLevel = resolveProtagonistNormalAttackSupport(deck).initialMythicalLancerLevel;
  const random = randomStream(request.multiattack.seed);
  const rollProc = (rate: number) => options.resolveProc?.(rate) ?? (request.multiattack.mode === "minimum"
    ? rate === 100 : request.multiattack.mode === "maximum" ? rate > 0 : random() < rate / 100);
  const saved = options.state && battleActionStateSchema.parse(options.state);
  checkCrestLimit(saved, deck);
  if (saved?.fighterOrigin && !fighter) throw new Error("闘心状態はファイター・オリジン専用です");
  let fighterOrigin = fighter ? fighterOriginStateSchema.parse(saved?.fighterOrigin ?? {}) : undefined;
  if (options.fighterLoadout && !fighter) throw new Error("オリファイの装備設定は専用ジョブのみ対応です");
  const protagonist = parseCalculatorDeckConfig(request.deckConfig).protagonist;
  const deckLoadout = fighterLoadoutFromDeck(protagonist);
  const dawn = fighter && protagonist.abilityIds?.includes("203951");
  if (deckLoadout !== undefined && options.fighterLoadout !== undefined
    && JSON.stringify([...deckLoadout].sort()) !== JSON.stringify([...options.fighterLoadout].sort())) throw new Error("戦闘のアビリティ装備が編成と一致しません");
  if (fighterOrigin) fighterOrigin = configureFighterAbilities(fighterOrigin,
    deck.protagonist.job?.level === 50 ? deckLoadout ?? options.fighterLoadout : options.fighterLoadout);
  validateOriginLevels(deck.protagonist.job?.level ?? 0, saved?.mythicalLancerLevel, fighterOrigin);
  let ilsa = actors.some((actor) => actor.key === "ilsa") ? saved?.ilsa ?? initialIlsaState() : undefined;
  const grimnir = actors.find(a => a.key === "grimnir");
  const gale = grimnir && { slot: grimnir.position, level: saved?.gale?.level ?? 0, hits: saved?.gale?.hits ?? 0 };
  let narmayaDoubleTurn = saved?.narmayaDoubleTurn;
  let ilsaGauge = options.ilsaCharge?.gauge ?? 0;
  let bladeSwap = !!saved?.weaponCasts?.bladeSwap;
  const mcLimit = protagonistChargeLimit(deck.protagonist.job?.masterId);
  let protagonistGauge = options.protagonistCharge?.gauge ?? 0;
  const enemyCt = saved?.enemyCt;
  const buffs = { statBuffs: saved?.statBuffs, allyBuffs: saved?.allyBuffs, windField: saved?.windField };
  let taisaiUntil = saved?.statBuffs?.find(b => b.frame === "taisaiEcho" && !b.slot)?.expiresOnTurn ?? 0;
  const windReady = { ...saved?.windReady };
  const weaponCharge = weaponChargeStateSchema.parse(saved?.weaponCharge ?? {});
  let ownHits = saved?.protagonistHitCount ?? 0;
  let level = saved?.mythicalLancerLevel ?? initialLevel;
  let otherSelfReady = saved?.otherSelfReady ?? false;
  let chocolateStacks = saved?.chocolateStacks ?? 0;
  let chocolateExpiresAt = saved?.chocolateExpiresAt ?? 0;
  let deathSentenceExpiresOnTurn = saved?.deathSentenceExpiresOnTurn ?? 0;
  let sequence = 0;
  const turns = [];

  function attackCount(key: ActorKey, turn: number, position: number): number {
    if (key === "grimnir" || key === "narmaya" || key === "ilsa" || (key === "sariel" && turn === 1)) return 3;
    const guaranteed = key === "cidala" || (key === "protagonist" && fighter) ? 2 : 1;
    const configured = request.multiattack.rates?.[key];
    if (key === "anila" && request.multiattack.mode === "sample" && !configured) throw new Error("水着アニラの実効DA/TA率が必要です");
    const rates = turn <= 4 && configured?.openingFourTurns ? configured.openingFourTurns : configured;
    const elegante = protagonist.jobId === "180301" && (protagonist.masterLevel ?? 0) >= 20 && !saved?.defeatedPositions?.includes(0)
      ? countActiveBuffs(saved ?? {}, { slot: position }, turn) : 0;
    const bonus = multiattackBuffs(saved ?? {}, position, turn, 1, elegante, gunCavalier, protagonist.jobId);
    if (bonus.single) return 1;
    const da = Math.min(100, (rates?.doubleAttackRatePercent ?? 0) + bonus.da);
    const ta = Math.min(100, (rates?.tripleAttackRatePercent ?? 0) + bonus.ta);
    if (request.multiattack.mode === "minimum") return ta === 100 ? 3 : Math.max(guaranteed, da === 100 ? 2 : 1);
    if (request.multiattack.mode === "maximum") return !rates || ta > 0 ? 3 : Math.max(guaranteed, da > 0 ? 2 : 1);
    if (random() < ta / 100) return 3;
    return Math.max(guaranteed, random() < da / 100 ? 2 : 1);
  }

  let elapsedSeconds = saved ? elapsedAtStart(saved, request.secondsPerTurn) : 0;
  for (let turn = saved?.turn ?? 1; turn <= request.turns; turn++) {
    const ilsaSlot = actors.find(a => a.key === "ilsa")?.position;
    const ilsaLocked = ilsaSlot !== undefined && shorted(saved, ilsaSlot, turn);
    let newKaneshige = false;
    function allyGaugeBoost(slot: number) {
      const current = drumGaugeBoost(saved, slot, turn);
      const active = saved?.statBuffs?.some(b => b.slot === slot && b.frame === "kaneshigeGauge" && b.expiresOnTurn > turn);
      return current + (newKaneshige && !active ? 30 : 0);
    }
    const ilsaModifier = () => ilsaBaseModifier + (ilsaSlot === undefined ? 0 : allyGaugeBoost(ilsaSlot));
    let ilsaGainModifier = ilsaModifier();
    let ilsaAllyCharge = ilsaLocked ? 0 : chargeGain(10, ilsaGainModifier);
    const gaugeLocked = shorted(saved, 0, turn);
    let mcGain = mcAttack.gainModifier + jobGaugeBoost(saved, turn);
    const bowBoost = saved?.statBuffs?.find(b => !b.slot && b.expiresOnTurn > turn && (b.frame === "rosenGauge" || b.frame === "maverickGauge"))?.frame;
    let mcAllyCharge = chargeGain(10, mcGain);
    function activeIntrinsic() {
      return intrinsicEnemyDebuffs({ chocolateStacks, chocolateExpiresAt, deathSentenceExpiresOnTurn, fighterOrigin, ilsa }, turn, elapsedSeconds);
    }
    chocolateStacks = activeIntrinsic().chocolate?.count ?? 0;
    function withEnemyDebuffs(effects: NormalAttackPatch["battleEffects"], actorPosition: number) {
      return applyBeastFangCap(applyIntrinsicEnemyDebuffs(effects, activeIntrinsic()), fighterOrigin, turn, actorPosition === 0);
    }
    const events: GeneratedBattleEvent[] = [];
    let tripleAttackActions = 0;
    let chargeAttackActions = 0;
    let ereshChargeActive = false;
    let nordenEcho = false;
    let cometa = false;
    let fighterGaugeConsumed = 0;
    const criticalBuff = (position: number) => position === 0 && turn < weaponCharge.criticalExpiresOnTurn
      ? { ratePercent: 30, damagePercent: 50 } : undefined;
    let takenAmplification = 0;
    function ability(actorPosition: number, abilityId: AutomaticAbilityId, hitCount: number, calculationPatch: NormalAttackPatch) {
      let damage: ReturnType<typeof calculateAutomaticAbilityDamage> | null = null;
      if (conditions) {
        const character = conditions.characters.find((entry) => entry.characterSlot === actorPosition);
        if (actorPosition > 0 && !character) throw new Error(`前衛${actorPosition}の固定HP・アーティファクト条件が必要です`);
        damage = calculateAutomaticAbilityDamage({ abilityId, calculation: {
          schemaVersion: 1, turn, deckConfig: request.deckConfig, enemy: conditions.enemy, modifiers: conditions.modifiers,
          supportSummon: conditions.supportSummon, protagonistCurrentHpPercent: conditions.protagonistCurrentHpPercent,
          ...calculationPatch,
          attacker: actorPosition === 0 ? undefined : { ...character, ...calculationPatch.attacker },
        } });
        if (damage.hitCount !== hitCount) throw new Error("生成hit数とアビリティモデルが一致しません");
      }
      events.push({ sequence: ++sequence, kind: "automatic-ability", actorPosition,
        name: AUTOMATIC_ABILITY_PROFILES[abilityId].name, abilityId, hitCount, calculationPatch, damage, criticalBuff: criticalBuff(actorPosition) });
      if (actorPosition === 0) ownHits += hitCount;
    }
    function effect(name: string, effect: Extract<GeneratedBattleEvent, { kind: "effect" }>["effect"], value: number, actorPosition = 0, expiresOnTurn?: number) {
      if (saved?.defeatedPositions?.includes(actorPosition)) return;
      events.push({ sequence: ++sequence, kind: "effect", actorPosition, name, effect, value, ...(expiresOnTurn === undefined ? {} : { expiresOnTurn }) });
    }
    function spendCharge(name: string, actorPosition: number, remainder = 0, chargeCost = 100) {
      events.push({ sequence: ++sequence, kind: "effect", effect: "charge-ready", actorPosition, name, value: remainder, chargeCost });
    }
    function triggerMana(charge: boolean) {
      const skill = options.manaSkill;
      if (!skill) return;
      const key = crestByElement[skill.element ?? deck.protagonist.elementCode ?? ""];
      const crests = buffs.allyBuffs?.[0]?.[key]?.count ?? 0;
      if (crests < skill.crests) return;
      if (protagonistGauge < skill.gauge) {
        const mana = options.state?.weaponCasts?.mana;
        if (!mana?.backup || mana.key !== "octavia") return;
        mana.backup--;
        effect("予備電源を1消費", "weapon-buff", mana.backup);
      } else if (skill.gauge && (saved?.weaponCasts?.overtrance ?? 0) <= turn) {
        protagonistGauge -= skill.gauge;
        events.push({ kind:"effect", sequence:++sequence, actorPosition:0, effect:"charge-ready",
          name:skill.name + "・ゲージ" + skill.gauge + "%消費", value:protagonistGauge, chargeCost:skill.gauge });
      }
      effect(skill.name + (charge ? "・奥義後" : "・通常攻撃後"), "manatura", crests);
      options.previewManatura?.();
    }
    function partyOugiCharge(name: string, sameElement: boolean) {
      protagonistGauge = Math.min(mcLimit, protagonistGauge + mcAllyCharge);
      effect(name, "charge-ready", protagonistGauge);
      for (const member of front) {
        if ((sameElement && characterWeaponActor(member).elementCode !== deck.protagonist.elementCode) || saved?.defeatedPositions?.includes(member.slot)) continue;
        const actor = actors.find(a => a.position === member.slot);
        const charge = options.windCharge?.get(member.slot);
        const gain = (sameElement ? chargeGain : boostedCharge)(10, (attackSequences.get(member.slot)?.gainModifier ?? 0) + allyGaugeBoost(member.slot) - (actor?.key === "grimnir" ? 35 : 0));
        if (actor?.key === "ilsa" && options.ilsaCharge) {
          ilsaGauge = Math.min(100, ilsaGauge + ilsaAllyCharge);
          effect(name, "charge-ready", ilsaGauge, member.slot);
        } else if (charge && actor) {
          charge.gauge = Math.min(100, charge.gauge + gain);
          effect(name, "charge-ready", charge.gauge, member.slot);
        } else effect(name, "target-charge", gain, member.slot);
      }
    }
    function chargeFollowing(position: number) {
      for (const other of actors) {
        if ((order ? order.indexOf(other.position) <= order.indexOf(position) : other.position <= position) || saved?.defeatedPositions?.includes(other.position)) continue;
        const charge = options.windCharge?.get(other.position);
        if (!charge) continue;
        // With devil, Grimnir gains 10 at -5% rather than 9 (30 -> 47 after both grants).
        const withDevil = newKaneshige || saved?.statBuffs?.some(b => b.slot === other.position && b.frame === "kaneshigeGauge" && b.expiresOnTurn > turn);
        const gain = (withDevil ? boostedCharge : chargeGain)(10, attackSequences.get(other.position)!.gainModifier + allyGaugeBoost(other.position) - (other.key === "grimnir" ? 35 : 0));
        charge.gauge = Math.min(100, charge.gauge + gain);
        effect("先行奥義：ゲージ上昇", "charge-ready", charge.gauge, other.position);
      }
    }
    if (saved?.statBuffs?.some(b => b.frame === "sombreroParty" && b.slot === 0 && b.expiresOnTurn > turn)) {
      protagonistGauge -= 30;
      events.push({ sequence: ++sequence, kind: "effect", effect: "charge-ready", actorPosition: 0,
        name: "ソンブレロ・ゲージ30%消費", value: protagonistGauge, chargeCost: 30 });
    }
    if (!options.instantAttack && turn === 1 && startCharge) {
      protagonistGauge = Math.min(mcLimit, protagonistGauge + startCharge.effectiveAmountPercent);
      effect("テル・イブラームII（開幕）", "charge-ready", protagonistGauge);
    }
    const convert = !options.instantAttack && saved?.weaponCasts?.conversion && protagonistGauge >= 100 &&
      !saved.defeatedPositions?.includes(0);
    if (convert) {
      fighterGaugeConsumed += protagonistGauge;
      if (fighterOrigin) fighterOrigin.conversionPursuit = true;
      spendCharge("チャージ・コンバージョン・追撃80%", 0);
      protagonistGauge = 0;
    }
    let flash = saved?.weaponCasts?.flashTurn === turn;
    for (const actor of actors) {
      if (saved?.defeatedPositions?.includes(actor.position)) continue;
      if (options.skipAttackSlots?.includes(actor.position)) {
        effect("攻撃行動なし", "weapon-buff", 0, actor.position);
        continue;
      }
      const weaponActor = actor.position === 0 ? deck.protagonist : characterWeaponActor(front.find(c => c.slot === actor.position)!, deck);
      const darkAlly = weaponActor.elementCode === "6";
      const ereshAlly = ereshChargeActive && actor.position > 0 && darkAlly;
      const baseActionCount = actor.key === "narmaya" && narmayaDoubleTurn === turn ? 2
        : actor.key === "sariel" && turn === 1 ? 3
        : actor.position === 0 && fighterOrigin?.abilities?.endless ? 2
        : actor.key === "ilsa" && ilsa?.multistrikeTurn === turn ? ilsa.multistrikeActions : 1;
      const doubleStrike = saved?.statBuffs?.some(b => b.frame === "highDouble" && b.slot === actor.position && b.expiresOnTurn > turn) || (buffs.allyBuffs?.[actor.position]?.["6107"]?.expiresOnTurn ?? 0) > turn;
      const dancing = (frame: "linger" | "bounce" | "passion") => saved?.statBuffs?.some(b =>
        b.frame === frame && b.slot === actor.position && b.expiresOnTurn > turn);
      const bounce = dancing("bounce");
      const principal = saved?.statBuffs?.some(b => b.frame === "principal" && !b.slot && b.expiresOnTurn > turn);
      const copy = actionCopy(actor.position, !!principal, events);
      const tripleAction = actor.position === 0 && (saved?.weaponCasts?.defianceTurn === turn || saved?.statBuffs?.some(b => b.frame === "tripleAction" && b.expiresOnTurn > turn));
      let firstNormal = true;
      let onceTA = saved?.statBuffs?.some(b => b.slot === actor.position && b.frame === "onceTA" && b.expiresOnTurn > turn);
      let recasting = false;
      let allyRecast = !!actor.position && saved?.statBuffs?.some(b => b.slot === actor.position &&
        (b.frame === "outperform" || b.frame === "tagCharge") && b.expiresOnTurn > turn);
      function allyCharge(name: string) {
        if (!recasting) spendCharge(name, actor.position);
        recasting = !!allyRecast;
        if (recasting) actionCount++;
        allyRecast = false;
      }
      let usedSecondCharge = false;
      let actionCount = options.instantAttack ? options.volleys?.length || 1 : Math.max(baseActionCount, !actor.position && saved?.weaponCasts?.sumoDouble === turn ? 2 : 1, tripleAction ? 3 : 1, actor.position === 0 && options.weaponDoubleAction ? 2 : 1, ereshAlly || doubleStrike || bounce || dancing("linger") ? 2 : 1);
      for (let action = 0; action < actionCount; action++) {
        const coupled = actor.key === "cidala" && turn <= 3;
        const sequenceEffects = attackSequences.get(actor.position)!;
        const defaultSplit = actor.key === "grimnir" || actor.key === "ilsa" ? 3 : coupled ? 2 : actor.key === "protagonist"
          ? resolveProtagonistNormalAttackSupport(deck, level, fighterOrigin?.level).randomTargetHitCount : 1;
        const calculationPatch: NormalAttackPatch = {
          mythicalLancerLevel: level,
          ...(actor.position === 0 && fighterOrigin ? { fighterSpiritLevel: fighterOrigin.level } : {}),
          battleEffects: {
            ...options.calculationContext?.battleEffects,
            ...(actor.position === 0 && fighterOrigin?.conversionPursuit && !fighterOrigin.abilities?.unlimitedPrepared ? { abilityNormalPursuitPercent: 80 } : actor.position === 0 && turn < (saved?.weaponCasts?.diptychUntil ?? 0)
              ? { abilityNormalPursuitPercent: Math.max(20, options.calculationContext?.battleEffects?.abilityNormalPursuitPercent ?? 0) } : {}),
            attackActionNumber: action + 1,
            ...(cometa && weaponActor.elementCode === deck.protagonist.elementCode ? { jobSupplementalDamage: 100000 } : {}),
            ...(actor.position === 0 && saved?.statBuffs?.some(b => (b.frame === "kingEcho" || b.frame === "banditEcho" || b.frame === "leadEcho") && b.expiresOnTurn > turn) ? { banditEcho: true } : {}),
            normalAttackSupplementalDamage: Math.max(options.calculationContext?.battleEffects?.normalAttackSupplementalDamage ?? 0, ereshAlly ? 50000 : 0),
            elementAttackPercent: (options.calculationContext?.battleEffects?.elementAttackPercent ?? 0) + (actor.position === 0 ? weaponCharge.darkAttackStacks * 10 : 0),
            enemyDamageTakenAmplificationPercent: Math.max(options.calculationContext?.battleEffects?.enemyDamageTakenAmplificationPercent ?? 0, takenAmplification),
          },
          ...(actor.position === 0 ? {} : { attacker: {
            characterSlot: actor.position,
            ...(actor.key === "cidala" ? { coupledConfectionActive: coupled } : {}),
          } }),
        };
        Object.assign(calculationPatch.battleEffects!, rhomphaiaEffects(buffs, actor.position, turn,
          context?.enemy.maxHp, calculationPatch.battleEffects));
        // Superior-element side A takes the strongest effect. Wind Circle is unique.
        const echoes = calculationPatch.battleEffects!;
        if (echoes.anilaEcho) delete echoes.banditEcho;
        if (!echoes.anilaEcho && !echoes.banditEcho && saved?.statBuffs?.some(b => b.slot === actor.position && b.frame === "release" && b.expiresOnTurn > turn))
          echoes.crestEcho = true;
        else if (!echoes.anilaEcho && !echoes.banditEcho && saved?.statBuffs?.some(b => b.slot === actor.position && b.frame === "demonicEcho" && b.expiresOnTurn > turn))
          echoes.demonicEcho = true;
        if (!actor.position && saved?.weaponCasts?.swellTurn && saved.weaponCasts.circles?.[3]) echoes.circleEcho = true;
        const beforeEnemyDebuffs = applyIlsaBuff(calculationPatch.battleEffects ?? {}, ilsa, turn, darkAlly);
        calculationPatch.battleEffects = withEnemyDebuffs(beforeEnemyDebuffs, actor.position);
        if (actor.position === 0 && fighterOrigin?.abilities?.unlimitedPrepared) {
          // Preparation overrides ON/OFF and gauge. No weapon damage/buffs, no gauge consumption.
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: 0, name: "無窮の蒼剣",
            hitCount: 1, calculationPatch, fighterReplacement: true, calculationStatus: "未計算" });
          effect("無窮の蒼剣：敵の消去可能な強化を全解除", "dispel-all", 1);
          effect("無窮の蒼剣：自分のHP・弱体を全回復", "fighter-full-heal", 1);
          fighterOrigin.abilities.unlimitedPrepared = false;
          fighterOrigin.abilities.endless = true;
          effect("無窮の蒼剣：継続強化（次ターンから2行動・確定TA・与ダメージ20%UP）", "fighter-buff", 1);
          chargeAttackActions++; ownHits++;
          if (options.protagonistCharge) effect("置換奥義：ゲージ消費なし", "charge-ready", protagonistGauge);
          chargeFollowing(0);
          if (options.ilsaCharge && ilsaAllyCharge > 0) {
            ilsaGauge = Math.min(100, ilsaGauge + ilsaAllyCharge);
            const ally = actors.find(a => a.key === "ilsa");
            if (ally) effect("主人公奥義：味方のゲージ上昇", "charge-ready", ilsaGauge, ally.position);
          }
          continue;
        }
        if (actor.position === 0 && !bounce && options.protagonistCharge?.enabled && (protagonistGauge >= 100 || recasting || flash)) {
          const auxiliary = recasting && !!dualBlades(deck);
          if (!action && saved?.weaponCasts?.blitzTurn === turn)
            (calculationPatch.battleEffects ??= {}).jobAssassinPercent = 300;
          const weaponChargeProfile = activeChargeWeapon(deck, bladeSwap || auxiliary, !!saved?.weaponCasts?.bout);
          if (!weaponChargeProfile) throw new Error("メイン武器の奥義は未対応です");
          const dualArts = saved?.statBuffs?.some(b => b.frame === "dualArts" && b.expiresOnTurn > turn);
          const extraCharge: boolean = !recasting && !!(flash || saved?.weaponCasts?.recastCharge || dualArts);
          const noCost = flash || (saved?.weaponCasts?.overtrance ?? 0) > turn;
          const cost = noCost ? 0 : !recasting ? 100 : mcLimit === 200 ? protagonistGauge : 0;
          protagonistGauge -= cost;
          if (fighter) fighterGaugeConsumed += 100;
          if (!cost) effect(flash ? "奥義煥発・ゲージ消費なし" : recasting ? "奥義再発動・ゲージ消費なし" : "オーバートランス・ゲージ消費なし", "charge-ready", protagonistGauge, 0);
          else spendCharge(recasting ? "奥義再発動・残りゲージ消費" : "武器奥義：ゲージ消費", 0, protagonistGauge, cost);
          const canDouble: boolean = mcLimit === 200 && !usedSecondCharge && !noCost && !recasting;
          flash = false;
          const chargeSequence = ++sequence;
          events.push({ sequence: chargeSequence, kind: "charge-attack", actorPosition: 0, name: weaponChargeProfile.name,
            ...(bladeSwap ? { bladeSwap } : {}),
            ...(auxiliary ? { auxiliary } : {}),
            hitCount: 1, calculationPatch, criticalBuff: criticalBuff(0) });
          chargeAttackActions++; ownHits++;
          bladeSwap = false;
          options.previewCharge?.(0);
          options.previewWeaponCharge?.(weaponChargeProfile, saved?.weaponCasts?.circles);
          if (weaponChargeProfile.classWeapon === "suppressor" && deck.protagonist.job?.masterId === "470301") onceTA = true;
          if (weaponChargeProfile.classWeapon === "ravdos") effect("波動の杖・強化効果を1つ消去", "dispel", 1);
          if (weaponChargeProfile.classWeapon === "guitarron") effect("シエリト・リンド・強化効果を1つ消去", "dispel", 1);
          if (weaponChargeProfile.classWeapon === "johnDoe" || weaponChargeProfile.classWeapon === "broom" ||
              (weaponChargeProfile.forged && weaponChargeProfile.forged.stage !== "replica")) {
            protagonistGauge = Math.min(mcLimit, protagonistGauge + chargeGain(weaponChargeProfile.classWeapon === "johnDoe" ? 30 : 20, mcGain));
            effect(weaponChargeProfile.name + "・奥義ゲージUP", "charge-ready", protagonistGauge, 0);
          }
          if (bowBoost && !gaugeLocked) {
            const extra = bowBoost === "rosenGauge" ? 10 : 5;
            protagonistGauge = Math.min(mcLimit, protagonistGauge + extra);
            effect("奥義・ゲージ＋" + extra + "%", "charge-ready", protagonistGauge);
          }
          if (weaponChargeProfile.classWeapon === "kaneshige") {
            partyOugiCharge("五輪剣・奥義ゲージUP", false);
            // The first grant uses the pre-CA rate. Subsequent actions see the new buff.
            if (katanaEmblem === "魔獄" && !newKaneshige) {
              newKaneshige = true;
              if (!saved?.statBuffs?.some(b => !b.slot && b.frame === "kaneshigeGauge" && b.expiresOnTurn > turn)) {
                mcGain += 30;
                mcAllyCharge = chargeGain(10, mcGain);
              }
              ilsaGainModifier = ilsaModifier();
              if (!ilsaLocked) ilsaAllyCharge = chargeGain(10, ilsaGainModifier);
            }
          }
          if (weaponChargeProfile.forged?.family === "misericorde" && weaponChargeProfile.forged.stage === "elemental")
            effect("ドゥーム・再使用間隔1T短縮", "weapon-buff", 1);
          if (weaponChargeProfile.classWeapon === "garrote")
            effect("鬼気森然・再使用間隔1T短縮／執行Lv＋1", "weapon-buff", 1);
          if (weaponChargeProfile.classWeapon === "sherwood") effect("緑林白浪・強化効果を1つ消去", "dispel", 1);
          const bountySource = weaponChargeProfile.forged?.family === "oliver" && weaponChargeProfile.forged.stage === "elemental"
            ? "oliver" : weaponChargeProfile.classWeapon;
          if (options.weaponBounty && (bountySource === "diadem" || bountySource === "oliver" || bountySource === "storyteller")) {
            const attempts = bountySource === "oliver" ? 1 : bountySource === "diadem" ? 2 : 3;
            const label = bountySource === "diadem" ? "ダイアデム・クロゼ" : weaponChargeProfile.name;
            effect(label + "・トレハン" + attempts + "回（暫定）", "bounty", options.weaponBounty(bountySource, attempts, chargeSequence));
          }
          if (weaponChargeProfile.classWeapon === "cometa" && deck.protagonist.elementCode) {
            grantCrest(buffs, deck, deck.protagonist.elementCode, saved?.defeatedPositions ?? [], true);
            cometa = true;
            effect("マギア・マーレ・同属性に刻印＋1／与ダメージ加算（発動ターン）", "weapon-buff", 1);
          }
          if (weaponChargeProfile.five) {
            if (weaponChargeProfile.classWeapon === "norden") nordenEcho = true;
            if (weaponChargeProfile.classWeapon === "reito") partyOugiCharge("五相剋生・奥義ゲージUP", true);
            if (weaponChargeProfile.classWeapon === "ravdos") effect("ペリストレフェタイ・同属性の被ダメージを2000軽減（このターン）", "weapon-buff", 2000);
          }
          if (weaponChargeProfile.effect === "ak" && weaponChargeProfile.plus)
            partyOugiCharge("アブス・スコルピオン・奥義ゲージUP", false);
          if (weaponChargeProfile.effect === "fist" && weaponChargeProfile.plus) {
            grantKeen(buffs, 0, turn);
            effect("崩天烈火・自分に会心（発動ターン含む4T）", "weapon-buff", 4);
          }
          if (weaponChargeProfile.effect === "taisai") taisaiUntil = turn + 4;
          if (weaponChargeProfile.effect === "harmonia" && weaponChargeProfile.plus && enemyCt?.current &&
              options.chargeSlowLands?.() && drainEnemyCt(enemyCt))
            effect("ミディエイション・レイ・スロウ", "weapon-buff", 1);
          if (weaponChargeProfile.rhomphaiaStage !== undefined) {
            const keen = weaponChargeProfile.rhomphaiaStage >= 4;
            grantRhomphaia(buffs, deck, weaponChargeProfile.rhomphaiaStage, turn, saved?.defeatedPositions ?? []);
            effect("風属性キャラに風追撃15%" + (keen ? "・クリティカルUP・会心" : "") + "（発動ターン含む4T）", "weapon-buff", 4);
          } else if (weaponChargeProfile.crestElement) {
            const label = grantCrest(buffs, deck, weaponChargeProfile.crestElement, saved?.defeatedPositions ?? []);
            effect("味方全体に" + label + "＋1", "weapon-buff", 1);
          } else if (weaponChargeProfile.id === "1040423200" && enemyCt && drainEnemyCt(enemyCt)) {
            if (!gaugeLocked) protagonistGauge = Math.min(mcLimit, protagonistGauge + 30);
            effect("ディアボリキ・ティモリア：敵CTを1吸収" + (gaugeLocked ? "" : "・ゲージ+30%"), "charge-ready", protagonistGauge);
          } else if (weaponChargeProfile.id === "fallen-sword") {
            weaponCharge.darkAttackStacks = Math.min(3, weaponCharge.darkAttackStacks + 1);
            weaponCharge.criticalExpiresOnTurn = turn + 4;
            effect("闇属性攻撃UP（累積）+" + weaponCharge.darkAttackStacks * 10 + "%・クリティカルUP", "weapon-buff", weaponCharge.darkAttackStacks);
            effect("味方全体バリア1500", "party-shield", 1500, 0, turn + 4);
          } else if (weaponChargeProfile.id === "ereshkigal") {
            ereshChargeActive = true;
            weaponCharge.tripleAttackExpiresOnTurn = turn + 2;
            effect("敵の強化効果を1個消去", "dispel", 1);
            effect("主人公TA確定・他の闇キャラ再攻撃／通常与ダメージ+50000（このターン）", "weapon-buff", 1);
          }
          // Resolve a second paid CA after weapon refunds (199% Kaneshige leaves 114%).
          // A pending reactivation still grants one more CA after the paid attacks.
          const secondCharge: boolean = canDouble && protagonistGauge >= 100;
          recasting = extraCharge && !secondCharge;
          if (secondCharge) {
            usedSecondCharge = true;
            actionCount++;
          } else if (recasting) {
            if (saved?.weaponCasts) delete saved.weaponCasts.recastCharge;
            actionCount++;
          }
          triggerMana(true);
          chargeFollowing(0);
          if (options.ilsaCharge && ilsaAllyCharge > 0) {
            ilsaGauge = Math.min(100, ilsaGauge + ilsaAllyCharge);
            const ally = actors.find((entry) => entry.key === "ilsa");
            if (ally) effect("主人公奥義：味方のゲージ上昇", "charge-ready", ilsaGauge, ally.position);
          }
          continue;
        }
        if (actor.key === "ilsa" && ilsa && !bounce && options.ilsaCharge?.enabled && (copy ? copy.kind === "charge-attack" : recasting || ilsaGauge >= 100)) {
          ilsaGauge = 0;
          allyCharge("バースト・イレイザー：奥義ゲージ消費");
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: actor.position,
            name: "バースト・イレイザー", hitCount: 1, calculationPatch });
          chargeFollowing(actor.position);
          ilsa = resetIlsaOnCharge(ilsa, turn);
          chargeAttackActions++;
          options.previewCharge?.(actor.position);
          if (options.protagonistCharge && mcAllyCharge > 0 && !events.some((entry) => entry.kind === "charge-attack" && entry.actorPosition === 0)) {
            protagonistGauge = Math.min(mcLimit, protagonistGauge + mcAllyCharge);
            effect(`味方奥義：主人公ゲージ+${mcAllyCharge}%`, "charge-ready", protagonistGauge);
          }
          continue;
        }
        const windGauge = options.windCharge?.get(actor.position);
        if (!bounce && windGauge?.enabled && (copy ? copy.kind === "charge-attack" : recasting || windGauge.gauge >= 100) &&
          (actor.key === "anila" || actor.key === "grimnir" || actor.key === "narmaya")) {
          windGauge.gauge = 0;
          allyCharge("奥義ゲージ消費");
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: actor.position, windCharge: actor.key,
            name: windChargeNames[actor.key], hitCount: actor.key === "grimnir" ? 0 : 1, calculationPatch });
          chargeAttackActions++;
          options.previewCharge?.(actor.position);
          if (actor.key === "grimnir" && gale) {
            gale.level = Math.min(10, gale.level + 2);
            grantGrimnir(buffs, deck, turn, saved?.defeatedPositions ?? []);
            effect("天佑神助晄：味方全体にバリア4000、風属性にクリティカルUP・会心、颶風Lv＋2", "party-shield", 4000, actor.position, turn + 4);
          } else if (actor.key === "anila") {
            const self = (buffs.allyBuffs ??= {})[actor.position] ??= {};
            self["6945"] = { count: 1 };
            delete windReady.summer;
            effect("夏雲奇峰が即時使用可能・次回全体化", "weapon-buff", 1, actor.position);
          } else if (actor.key === "narmaya") {
            narmayaDoubleTurn = turn + 1;
            for (const key of ["butterfly", "mist"] as const)
              if (windReady[key]) windReady[key] = Math.max(turn + 1, windReady[key] - 2);
            effect("次ターン2回行動・アビリティ再使用間隔2T短縮", "weapon-buff", 1, actor.position);
          }
          chargeFollowing(actor.position);
          continue;
        }
        if (actor.position === 0 && saved?.statBuffs?.some(b => (b.frame === "diatonic" || b.frame === "insight" || b.frame === "sneak") && b.expiresOnTurn > turn)) {
          effect(saved.statBuffs.some(b => b.frame === "diatonic") ? "ダイアトニック・通常攻撃なし" : saved.statBuffs.some(b => b.frame === "sneak") ? "スニーキングタイプ・通常攻撃なし" : "達眼・通常攻撃なし", "weapon-buff", 0);
          break;
        }
        const ammo = actor.position === 0 ? options.ammo : undefined;
        if (ammo && ammo.left === 0) {
          ammo.left = 6;
          if (options.previewDryReload?.()) onceTA = false;
          effect("弾切れ・通常攻撃の代わりにリロード", "ammo-reload", 0, 0);
          continue;
        }
        const boundless = (frame: "boundlessSpear" | "boundlessAxe") => firstNormal && saved?.statBuffs?.some(b =>
          b.slot === actor.position && b.frame === frame && b.expiresOnTurn > turn);
        const echo = options.sleepEcho && !events.some(e => e.kind === "normal" || e.kind === "charge-attack")
          ? 30 : options.steadyEcho && !actor.position ? 20 : 0;
        if (echo) {
          const effects = calculationPatch.battleEffects ??= {};
          effects.abilityNormalPursuitPercent = Math.max(echo, effects.abilityNormalPursuitPercent ?? 0);
        }
        const spear = boundless("boundlessSpear");
        const axe = boundless("boundlessAxe");
        if (spear || axe || (actor.position === 0 && !action && saved?.weaponCasts?.blitzTurn === turn)) {
          const effects = calculationPatch.battleEffects ??= {};
          if (spear) effects.abilityNormalPursuitPercent = Math.max(20, effects.abilityNormalPursuitPercent ?? 0);
          if (axe) {
            effects.criticalDamageBonusPercent = (effects.criticalDamageBonusPercent ?? 0) + 100;
            effects.damageCapPercent = (effects.damageCapPercent ?? 0) + 50;
          }
          if (actor.position === 0 && !action && saved?.weaponCasts?.blitzTurn === turn) effects.jobAssassinPercent = 300;
        }
        // A preceding CA does not consume one-use normal attack effects.
        const once = firstNormal && saved ? activeStats(saved, actor.position, turn) : [];
        const firstEcho = oneUseEcho(once);
        if (firstEcho) {
          const effects = calculationPatch.battleEffects ??= {};
          effects.abilityNormalPursuitPercent = Math.max(effects.abilityNormalPursuitPercent ?? 0, firstEcho);
        }
        const pneumaEcho = saved?.statBuffs?.some(b => b.slot === actor.position && b.frame === "pneumaEcho" && b.expiresOnTurn > turn);
        const purgingEcho = !actor.position && saved?.weaponCasts?.panacea === "purging";
        const apsarasEcho = !actor.position && options.apsarasEcho;
        firstNormal = false;
        const ballroomEcho = (saved?.weaponCasts?.ballroomUntil ?? 0) > turn;
        const woolEcho = actor.position === 0 && turn < (saved?.weaponCasts?.woolUntil ?? fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0);
        const guaranteedTA = purgingEcho || bounce || onceTA || woolEcho || (buffs.allyBuffs?.[actor.position]?.["1044"]?.expiresOnTurn ?? 0) > turn
          || actor.key === "grimnir" || (actor.key === "narmaya" && copy?.kind !== "normal") || actor.key === "ilsa"
          || sequenceEffects.guaranteedTA || (actor.key === "sariel" && turn === 1)
          || (actor.position === 0 && (turn < weaponCharge.tripleAttackExpiresOnTurn
            || fighterOrigin?.abilities?.endless || turn < (fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0)));
        onceTA = false;
        const single = actor.position === 0 && saved?.statBuffs?.some(b => b.frame === "noMulti" && b.expiresOnTurn > turn);
        const guaranteed = single ? 1 : guaranteedTA ? 3 : actor.key === "cidala" || (actor.position === 0 && fighter) ? 2 : 1;
        const volley = options.volleys?.[action];
        const rolled = options.resolveAttackCount?.(actor.position, calculationPatch, guaranteed, fighterOrigin, volley) ?? volley
          ?? (single ? 1 : Math.max(guaranteed, attackCount(actor.key, turn, actor.position)));
        let count = copy?.kind === "normal" ? Math.max(guaranteed, copy.attackCount) : rolled;
        const artifact = options.normalArtifact?.();
        const muzzle = actor.position === 0 && saved?.statBuffs?.some(b => b.frame === "muzzle" && b.expiresOnTurn > turn);
        const tripleSplit = !actor.position && (options.diademFlurry?.() || saved?.statBuffs?.some(b => (b.frame === "gamble" || b.frame === "jomsFlurry") && b.expiresOnTurn > turn) || saved?.weaponCasts?.defianceTurn === turn || saved?.weaponCasts?.arrowType === "拡散" ||
          (saved?.weaponCasts?.swellTurn && saved.weaponCasts.circles?.every(n => n > 0)));
        const pairedFlurry = saved?.weaponCasts?.mana?.flurry === turn && weaponActor.elementCode === deck.protagonist.elementCode;
        const split = Math.max(tripleSplit ? 3 : 1, dancing("passion") || pairedFlurry ? 2 : 1, muzzle ? 2 : 1, defaultSplit, sequenceEffects.splits[0], artifact?.split ?? 1) + (spear ? 1 : 0);
        if (!Number.isInteger(count) || count < (volley ?? guaranteed) || count > 3) throw new Error("連続攻撃回数が保証値と一致しません");
        if (ammo) count = fireRounds(ammo, count, turn);
        if (count === 3) tripleAttackActions++;
        const current = options.resolveCalculation?.(calculationPatch, fighterOrigin);
        const actorHp = actor.position === 0 ? current?.protagonistCurrentHpPercent ?? conditions?.protagonistCurrentHpPercent
          : current?.attacker?.currentHpPercent ?? conditions?.characters.find(c => c.characterSlot === actor.position)?.currentHpPercent;
        const addedHitRate = calculateWeaponOverskills(
          { ...deck, protagonist: weaponActor }, turn, actorHp, current?.battleEffects ?? calculationPatch.battleEffects,
        ).addedHitRatePercent;
        const addedHit = count > 1 && addedHitRate > 0 && rollProc(addedHitRate);
        const swings = weaponSwings(sequenceEffects, count, split);
        const katanaEcho = !actor.position && katanaEmblem === "天聖" && protagonistGauge >= 100 &&
          activeChargeWeapon(deck, false, false)?.classWeapon === "kaneshige";
        const heroPursuit = actor.position ? 0 : katanaEcho ? 50 : options.heroPursuit?.() ?? 0;
        if (heroPursuit) for (const swing of swings) if (swing.pursuitPercent < heroPursuit) {
          swing.pursuitPercent = heroPursuit;
          delete swing.sourceSkillId;
        }
        // Overskill is unsplit. Carry the job weapon's echo without copying third-swing bonuses.
        const addedHitPursuit = addedHit && heroPursuit > sequenceEffects.normal.percent ? heroPursuit : 0;
        const bodyHitCount = swings.reduce((total, swing) => total + swing.split, 0) + (addedHit ? 1 : 0);
        const wind = windSupport(deck, weaponActor.elementCode, saved?.defeatedPositions);
        const criticalEcho = !!wind?.criticalEcho && !!options.guaranteedCritical?.();
        // Both one-use AF echoes are Skill Side D. A targeted echo already supplies 20%.
        const healingEcho = artifact?.targeted ? undefined : saved?.healingEchoes?.[actor.position];
        if (saved?.healingEchoes) delete saved.healingEchoes[actor.position];
        const fangEcho = options.fangEcho?.(actor.position);
        const taisaiEcho = !actor.position && turn < taisaiUntil;
        // Stat buffs sharing this pursuit frame add one hit per body hit, even when several apply.
        const resolvedEffects = current ? current.battleEffects : saved
          ? applyStats(saved, actor.position, turn, calculationPatch.battleEffects) : calculationPatch.battleEffects;
        const extraFrames = Number(taisaiEcho) + Number(!!apsarasEcho) + Number(purgingEcho) + Number(!!pneumaEcho) + Number(nordenEcho) + Number(ballroomEcho) + Number(woolEcho) + Number(!!fangEcho) + Number(!!healingEcho) + Number(!!artifact?.echo) + Number(count === 3 && !!wind?.tripleEcho) + Number(criticalEcho)
          + Number(!!calculationPatch.battleEffects?.anilaEcho) + Number(!!calculationPatch.battleEffects?.narmayaEcho)
          + Number(!!calculationPatch.battleEffects?.banditEcho) + Number(!!echoes.crestEcho || !!echoes.demonicEcho) + Number(!!echoes.circleEcho)
          + Number(sequenceEffects.destruction) + Number((resolvedEffects?.abilityNormalPursuitPercent ?? 0) > 0);
        const pursuitHitCount = bodyHitCount * extraFrames + swings.reduce(
          (total, swing) => total + (swing.pursuitPercent > 0 ? swing.split : 0), 0,
        ) + (addedHit && (addedHitPursuit || sequenceEffects.normal.percent > 0) ? 1 : 0);
        // The transformed charge attack leaves the one-use echo for the next normal action.
        if (!actor.position && fighterOrigin) delete fighterOrigin.conversionPursuit;
        const dawnProc = !actor.position && dawn && fighterOrigin?.abilities?.endless &&
          (!fighterOrigin.abilities.loadout.includes("beast-fang") || rollProc(50));
        events.push({ sequence: ++sequence, kind: "normal", actorPosition: actor.position,
          ...(dawnProc ? { dawnProc } : {}),
          ...(fangEcho ? { fangEcho } : {}),
          ...(woolEcho ? { woolEcho } : {}),
          ...(pneumaEcho ? { pneumaEcho } : {}),
          ...(purgingEcho ? { purgingEcho } : {}),
          ...(taisaiEcho ? { taisaiEcho } : {}),
          ...(apsarasEcho ? { apsarasEcho } : {}),
          ...(nordenEcho ? { nordenEcho } : {}),
          ...(ballroomEcho ? { ballroomEcho } : {}),
          ...(healingEcho ? { healingEcho } : {}),
          ...(sequenceEffects.variable || spear || tripleSplit || heroPursuit ? { swings } : {}),

          ...(addedHit ? { addedHit: true } : {}),
          ...(addedHitPursuit ? { addedHitPursuit } : {}),
          name: NAMES[actor.key], attackCount: count, splitCount: split, bodyHitCount,
          pursuitHitCount, calculationPatch: structuredClone(calculationPatch), criticalBuff: criticalBuff(actor.position) });
        options.previewNormalAttack?.(actor.position, count);
        if (!actor.position && options.storytellerProc && options.weaponBounty && rollProc(20))
          effect("浄瑠璃・魔獄・トレハン1回（暫定）", "bounty", options.weaponBounty("storyteller", 1, sequence));
        // Roll once per attack action, independent of the number of swings, splits or echoes.
        if (sequenceEffects.cooldownChance) {
          const cooling = (["anila", "summer", "sheep"] as const).filter(key => (windReady[key] ?? 0) > turn + 1);
          if (cooling.length && rollProc(sequenceEffects.cooldownChance)) {
            for (const key of cooling) windReady[key] = windReady[key]! - 1;
            effect("水着アニラ・LBサポアビ：アビリティ再使用間隔を1ターン短縮", "weapon-buff", 1, actor.position);
          }
        }
        const fang = getQuirk(activeFront.find(c => c.slot === actor.position)) === "fang";
        if (windGauge && (actor.key !== "narmaya" || fang) && !shorted(saved, actor.position, turn)) {
          const gain = normalChargeGain(count, sequenceEffects.gainModifier + allyGaugeBoost(actor.position) - (actor.key === "grimnir" ? 35 : 0));
          windGauge.gauge = Math.min(100, windGauge.gauge + (actor.key === "narmaya" ? 0 : gain) + (fang ? 20 : 0));
          effect("通常攻撃：奥義ゲージ", "charge-ready", windGauge.gauge, actor.position);
        }
        if (actor.key === "ilsa" && options.ilsaCharge && !ilsaLocked) {
          // TA gains 37%; apply the passive -35% once per attack action, never per split hit.
          // Ilsa's own -35% still uses her existing aggregate TA model.
          const gain = ilsaGainModifier < 0 ? chargeGain(37, ilsaGainModifier) : normalChargeGain(3, ilsaGainModifier);
          ilsaGauge = Math.min(100, ilsaGauge + gain + (fang ? 20 : 0));
          effect(`確定TA：奥義ゲージ+${gain}%（上昇量補正${ilsaGainModifier}%）`, "charge-ready", ilsaGauge, actor.position);
        }
        if (actor.key === "protagonist") {
          if (fighterOrigin) {
            const triggers = fighterNormalTriggers(fighterOrigin, turn).filter(trigger => !dawnProc || trigger !== "endless");
            for (const trigger of triggers) {
              const patch = { ...calculationPatch, battleEffects: withEnemyDebuffs(beforeEnemyDebuffs, actor.position) };
              const calculation = options.resolveCalculation?.(patch, fighterOrigin, "beast-fang") ?? (conditions ? {
                schemaVersion: 1 as const, turn, deckConfig: request.deckConfig,
                enemy: conditions.enemy, modifiers: conditions.modifiers, supportSummon: conditions.supportSummon,
                protagonistCurrentHpPercent: conditions.protagonistCurrentHpPercent,
                beastFangDebuffHit: conditions.beastFangDebuffHit, ...patch,
                battleEffects: applyStats({ fighterOrigin, statBuffs: saved?.statBuffs }, 0, turn, patch.battleEffects),
              } : undefined);
              const cast = castFighterAbility(fighterOrigin, turn, protagonistGauge, "beast-fang", trigger, triggers.length < 2,
                calculation ? { calculation, elapsedSeconds } : undefined, elapsedSeconds);
              fighterOrigin = cast.state;
              events.push({ ...cast.event, sequence: ++sequence });
              ownHits++;
            }
            calculationPatch.battleEffects = withEnemyDebuffs(beforeEnemyDebuffs, actor.position);
          }
          if (options.protagonistCharge) {
            // Kengo Lv15 and Sage completion each add one per swing after the rate correction.
            const kengoBonus = deck.protagonist.job?.masterId === "220301" && (deck.protagonist.job.level ?? 0) >= 15 ? 1 : 0;
            const gain = gaugeLocked ? 0 : normalChargeGain(count, mcGain, resolved.protagonistNormalAttackChargeGain.amountPerAttack + kengoBonus) + (bowBoost ? 5 * count : 0);
            protagonistGauge = Math.min(mcLimit, protagonistGauge + gain);
            effect("通常攻撃：主人公奥義ゲージ", "charge-ready", protagonistGauge);
            if (dawnProc) {
              protagonistGauge = Math.min(mcLimit, protagonistGauge + chargeGain(20, mcGain));
              effect("ドーンブレイク・通常攻撃後：奥義ゲージ", "charge-ready", protagonistGauge);
            }
          }
          ownHits += bodyHitCount + pursuitHitCount + Number(!!dawnProc);
          triggerMana(false);
          // The reaction uses the level at the start of this action, including when it crosses 40 hits.
          if (lancer && level > 0) ability(0, "mythical-arms", level, calculationPatch);
          if (otherSelfReady) {
            otherSelfReady = false;
            ability(0, "other-self", 2, calculationPatch);
            takenAmplification = 20;
          }
        } else if (coupled) {
          ability(actor.position, "mission-chocolate", 2, calculationPatch);
          // The existing model stores both effects in one stack with a shared expiry.
          const caster = activeFront.find(c => c.slot === actor.position);
          const accuracy = characterDebuffAccuracy(caster, turn);
          if (options.landsCharacterAbility?.(100 + accuracy, caster?.elementCode) ?? true) {
            chocolateStacks = Math.min(10, chocolateStacks + 1);
            chocolateExpiresAt = elapsedSeconds + 180;
          }
        } else if (actor.key === "sariel" && turn === 1) {
          ability(actor.position, "scythe-of-execution", 1, calculationPatch);
          deathSentenceExpiresOnTurn = turn + 5;
        }
      }
    }
    // Observed Spirit message follows party actions/chain, after the CA damage.
    if (fighterOrigin && fighterGaugeConsumed) {
      const previousLevel = fighterOrigin.level;
      fighterOrigin = consumeFighterOriginGauge(fighterOrigin, fighterGaugeConsumed, deck.protagonist.job?.level ?? 0);
      if (fighterOrigin.level !== previousLevel) effect("闘心Lv", "fighter-spirit-level", fighterOrigin.level);
    }
    if (!options.instantAttack && versusia && tripleAttackActions + chargeAttackActions >= 5) {
      otherSelfReady = true;
      effect("他化自在（次の主人公通常攻撃で発動）", "other-self-ready", 1);
    }
    if (!options.instantAttack && turnEndCharge && turn <= (turnEndCharge.activeThroughTurn ?? 0)) {
      protagonistGauge = turnEndCharge.effectiveAmountPercent;
      effect("テル・イブラームII", "charge-ready", protagonistGauge);
    }
    const nextLevel = lancer ? Math.max(level, Math.min(5, initialLevel + Math.floor(ownHits / 40))) : 0;
    if (nextLevel !== level) {
      level = nextLevel;
      effect("神伝の槍手Lv", "mythical-lancer-level", level);
    }
    // Preserve CT after any drain. Rolled hit damage can change break status before the enemy acts.
    const enemyCtBeforeAction = enemyCt && { ...enemyCt };
    const nextElapsedSeconds = addSeconds(elapsedSeconds, request.secondsPerTurn);
    if (!options.instantAttack && enemyCt) advanceEnemyCt(enemyCt, options.calculationContext?.battleEffects,
      saved?.weaponDebuffs?.some(e => e.kind === "gravity" && (e.expiresAt ?? 0) > nextElapsedSeconds));
    turns.push({ turn, elapsedSeconds, tripleAttackActions, chargeAttackActions, events,
      ...(enemyCtBeforeAction ? { enemyCtBeforeAction } : {}),
      endState: { turn: turn + 1, elapsedSeconds: nextElapsedSeconds, mythicalLancerLevel: level, protagonistHitCount: ownHits, otherSelfReady,
        chocolateStacks, chocolateExpiresAt, deathSentenceExpiresOnTurn,
        ...(gale ? { gale: { ...gale } } : {}),
        ...(saved?.artifactTaken ? { artifactTaken: { ...saved.artifactTaken } } : {}),
        ...(saved?.healingEchoes && Object.keys(saved.healingEchoes).length ? { healingEchoes: { ...saved.healingEchoes } } : {}),
        ...(saved?.abilityProgress ? { abilityProgress: structuredClone(saved.abilityProgress) } : {}),
        ...(Object.keys(windReady).length ? { windReady: { ...windReady } } : {}),
        ...(buffs.windField ? { windField: buffs.windField } : {}),
        ...(narmayaDoubleTurn && narmayaDoubleTurn > turn ? { narmayaDoubleTurn } : {}),
        ...(fighterOrigin ? { fighterOrigin: { ...fighterOrigin } } : {}),
        ...(enemyCt ? { enemyCt: { ...enemyCt } } : {}),
        ...(buffs.allyBuffs ? { allyBuffs: structuredClone(buffs.allyBuffs) } : {}),
        ...(saved?.statBuffs ? { statBuffs: saved.statBuffs.filter(b => b.expiresOnTurn > turn) } : {}),
        ...(saved?.athenaReadyOnTurn ? { athenaReadyOnTurn: saved.athenaReadyOnTurn } : {}),
        ...(saved?.tripleZeroLost ? { tripleZeroLost: true as const } : {}),
        ...(options.protagonistCharge || saved?.weaponCharge ? { weaponCharge: { ...weaponCharge } } : {}), ...(ilsa ? { ilsa } : {}),
        ...(saved?.defeatedPositions ? { defeatedPositions: saved.defeatedPositions } : {}) } });
    elapsedSeconds = nextElapsedSeconds;
  }
  return {
    schemaVersion: 1 as const,
    kind: "generated-battle-actions" as const,
    verificationStatus: "下書き" as const,
    modelVersion: fighterOrigin?.abilities ? "composition-fighter-origin-abilities-v1" : fighter ? "composition-fighter-origin-v1" : "composition-weapon-charge-v1",
    automaticAbilityConditions: conditions,
    mode: request.multiattack.mode,
    seed: request.multiattack.seed,
    randomAlgorithm: "lcg32-1664525-1013904223",
    deckResolutionIssues: resolved.issues,
    ...(fighterOrigin?.abilities?.loadout.includes("beast-fang") ? { warnings: [BEAST_FANG_WARNING] } : {}),
    assumptions: [
      "単体敵・全員生存・ダメージ命中とファング以外の弱体成功を仮定。手動アビリティ/奥義/召喚なし。敵行動、交代、解除なし",
      ...(fighterOrigin?.abilities?.loadout.includes("beast-fang") ? [conditions?.beastFangDebuffHit === true
        ? "ファング弱体は明示trueの命中シナリオ。成功率の実測確定ではない"
        : conditions?.beastFangDebuffHit === false ? "ファング弱体は明示falseの失敗シナリオ。新規付与なし、既存期限は保持"
        : "ファング弱体は命中未指定（unknown）。新規数値付与なし、既存期限は保持"] : []),
      "180秒弱体は各ターン開始時に期限を判定し、ターン内の経過時間は0秒とする",
      "連撃率は全補正込みの明示入力。武器/神伝Lv/覚醒/大事なもの/オーバースキル等からは自動合成しない",
      "連撃率未指定のminimum/maximumは既知の確定連撃だけによるシナリオ。総ダメージの厳密な上下限ではない",
      "40hitは主人公の通常・武器追撃・反応アビリティを数え、Lv更新は行動後。劇毒等の継続ダメージは数えない（要検証）",
      ...(conditions ? ["自動アビリティは指定HPとアーティファクト状態を全ターン維持、クリティカル不発として計算。減衰・丸めは候補で実測一致は未達"] : []),
    ],
    unresolved: [
      "HP/奥義ゲージの推移、敵行動、劇毒ダメージ、通常攻撃を含む総ダメージ",
      "アーティファクト抽選/被ターゲット回数効果、未接続のサブメンバー/召喚石等の行動効果",
      "計算パッチはHPやアーティファクト状態を含まない。単発計算には別途条件入力が必要",
    ],
    sources: [
      "knowledge/jobs/origin1/origin1-lancer-origin.md", "knowledge/characters/dark/dark-ssr-cidala-valentine.md",
      "knowledge/characters/dark/dark-ssr-sariel-limited.md", "knowledge/characters/dark/dark-ssr-ilsa-yukata.md",
      "knowledge/weapons/dark/dark-ssr-illustrious-ereshkigal.md", "knowledge/summons/fire/fire-ssr-versusia-normal.md",
    ],
    turns,
  };
}
