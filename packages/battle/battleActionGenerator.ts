import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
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
import { debuffEffects, debuffKinds } from "./battleDebuffs.js";
import { chargeGain, normalChargeGain, resolveWeaponAttackSequence, weaponSwings } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { characterWeaponActor } from "@gbf/calculator/character/characterNormalAttack.js";
import { calculateWeaponOverskills } from "@gbf/calculator/weapon/weaponOverskills.js";
import { advanceEnemyCt, drainEnemyCt, enemyCtSchema } from "./enemyCt.js";
import { assassinSchema } from "./weaponAssassin.js";
import { allyBuffsSchema, grantCrest, grantGrimnir, grantRhomphaia, rhomphaiaEffects } from "./weaponBuffs.js";
import { applyStats, statBuffsSchema } from "./statBuffs.js";
import { activeChargeWeapon, weaponChargeStateSchema } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { resolveCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckResolver.js";
import { resolveProtagonistNormalAttackSupport } from "@gbf/calculator/protagonist/protagonistNormalAttackSupport.js";
import { normalAttackCalculationRequestSchema, resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { calculateAutomaticAbilityDamage, AUTOMATIC_ABILITY_PROFILES, type AutomaticAbilityId } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";

import { applyIlsaBattleEffects, initialIlsaState, ilsaBattleStateSchema, resetIlsaOnCharge } from "@gbf/calculator/character/ilsaBattleState.js";
import { consumeFighterOriginGauge, fighterOriginStateSchema, FIGHTER_ORIGIN_ID } from "@gbf/calculator/protagonist/fighterOriginState.js";
import { configureFighterAbilities, castFighterAbility, fighterNormalTriggers, type FighterAbilityEvent } from "@gbf/calculator/protagonist/fighterOriginAbilities.js";
import { fighterLoadoutFromDeck } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { applyBeastFangEffects, BEAST_FANG_WARNING } from "@gbf/calculator/damage/ability/beastFangDamage.js";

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
  gale: z.object({ slot: z.number().int().min(1).max(3), level: z.number().int().min(0).max(10), hits: z.number().int().nonnegative() }).strict().optional(),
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
    readyOnTurn: z.record(z.number().int().min(1).max(110)),
    prayer: z.object({ count: z.number().int().min(1).max(5), expires: z.number().int().positive() }).strict().optional(),
    counter: z.object({ count: z.number().int().min(1).max(5), expires: z.number().int().positive() }).strict().optional(),
    martialLevel: z.number().int().min(0).max(10).optional(),
    protection: z.number().int().min(0).max(2).optional(),
    dodge: z.boolean().optional(),
    bladeSwap: z.boolean().optional(),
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
  defeatedPositions: z.array(z.number().int().min(0).max(3)).max(4).optional(),
  deathSentenceExpiresOnTurn: z.number().int().min(0).max(106),
}).strict();
export type BattleActionState = z.infer<typeof battleActionStateSchema>;
type GenerationOptions = {
  passiveSlots?: number[];
  weaponDoubleAction?: boolean;
  skipAttackSlots?: number[];
  state?: BattleActionState;
  windCharge?: Map<number, { enabled: boolean; gauge: number }>;
  ilsaCharge?: { enabled: boolean; gauge: number };
  protagonistCharge?: { enabled: boolean; gauge: number };
  fighterLoadout?: string[];
  calculationContext?: Pick<NormalAttackCalculationRequest, "enemy" | "supportSummon" | "battleEffects">;
  fangEcho?: (position: number) => boolean;
  normalArtifact?: () => { split: number; echo: number; targeted: boolean } | undefined;
  resolveAttackCount?: (position: number, patch: NormalAttackPatch, guaranteed: number) => number;
  guaranteedCritical?: () => boolean;
  landsCharacterAbility?: (accuracy: number) => boolean;
  resolveProc?: (ratePercent: number) => boolean;
  resolveCalculation?: (patch: NormalAttackPatch) => NormalAttackCalculationRequest;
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
  addedHit?: boolean;
  attackCount: number;
  splitCount: number;
  swings?: ReturnType<typeof weaponSwings>;
  bodyHitCount: number;
  pursuitHitCount: number;
  unresolvedPursuitHitCount?: number;
  calculationPatch: NormalAttackPatch;
} | {
  kind: "charge-attack";
  bladeSwap?: boolean;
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
  effect: "other-self-ready" | "charge-ready" | "mythical-lancer-level" | "fighter-spirit-level" | "party-shield" | "dispel" | "dispel-all" | "weapon-buff" | "fighter-buff" | "fighter-full-heal";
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
export function generateBattleActions(input: unknown, options: GenerationOptions = {}) {
  const request = battleActionGenerationRequestSchema.parse(input);
  const conditions = request.automaticAbilityConditions;
  const context = conditions ?? options.calculationContext;
  const resolved = context ? resolveDamageCalculationRequest({ schemaVersion: 1, deckConfig: request.deckConfig,
    enemy: context.enemy, supportSummon: context.supportSummon }).resolution : resolveCalculatorDeckConfig(request.deckConfig);
  const deck = resolved.deck;
  const lancer = deck.protagonist.job?.masterId === "190501";
  const fighter = deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID;
  if (lancer && (deck.protagonist.job?.level ?? 0) < 40) {
    throw new Error("ランサー・オリジンの行動効果はLv40以上に対応しています");
  }

  const startCharge = deck.effectiveWeaponSkillEffects?.find(e => e.kind === "battle-start-charge");
  const turnEndCharge = deck.effectiveWeaponSkillEffects?.find(e => e.kind === "turn-end-charge-ready");
  const front = deck.characters.filter((character) => character.position === "front").sort((a, b) => a.slot - b.slot);
  if (new Set(front.map((character) => character.masterId)).size !== front.length) {
    throw new Error("同じキャラクターは各1人まで編成してください");
  }
  const activeFront = front.filter(c => !options.passiveSlots?.includes(c.slot));
  for (const character of activeFront) {
    if (!supportsFrontAction(character.masterId, character.level)) {
      throw new Error(`前衛${character.slot}の行動効果は未対応です。現在はLv80以上の闇シンダラ・サリエル・浴衣イルザ・水着アニラ・バレグリームニル・リミナルメアに対応しています`);
    }
  }
  const versusia = deck.summons.find((summon) => summon.masterId === "2040448000" && summon.position === "main" && summon.uncapLevel === 4);
  const actors = [{ position: 0, key: "protagonist" as ActorKey }, ...activeFront.map((character) => ({
    position: character.slot, key: CHARACTER_KEYS[character.masterId],
  }))];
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
  const ilsaGainModifier = -35 + (attackSequences.get(actors.find(a => a.key === "ilsa")?.position ?? -1)?.gainModifier ?? 0);
  const ilsaAllyCharge = chargeGain(10, ilsaGainModifier);
  const mcAllyCharge = chargeGain(10, mcAttack.gainModifier);
  const initialLevel = resolveProtagonistNormalAttackSupport(deck).initialMythicalLancerLevel;
  const random = randomStream(request.multiattack.seed);
  const rollProc = (rate: number) => options.resolveProc?.(rate) ?? (request.multiattack.mode === "minimum"
    ? rate === 100 : request.multiattack.mode === "maximum" ? rate > 0 : random() < rate / 100);
  const saved = options.state && battleActionStateSchema.parse(options.state);
  if (saved?.fighterOrigin && !fighter) throw new Error("闘心状態はファイター・オリジン専用です");
  let fighterOrigin = fighter ? fighterOriginStateSchema.parse(saved?.fighterOrigin ?? {}) : undefined;
  if (options.fighterLoadout && !fighter) throw new Error("オリファイの装備設定は専用ジョブのみ対応です");
  const deckLoadout = fighterLoadoutFromDeck(parseCalculatorDeckConfig(request.deckConfig).protagonist);
  if (deckLoadout !== undefined && options.fighterLoadout !== undefined
    && JSON.stringify([...deckLoadout].sort()) !== JSON.stringify([...options.fighterLoadout].sort())) throw new Error("戦闘のアビリティ装備が編成と一致しません");
  if (fighterOrigin) fighterOrigin = configureFighterAbilities(fighterOrigin,
    deck.protagonist.job?.level === 50 ? deckLoadout ?? options.fighterLoadout : options.fighterLoadout);
  if (fighterOrigin?.abilities && (deck.protagonist.job?.level ?? 0) !== 50) throw new Error("オリファイのアビ対応はLv50のみです");
  resolveProtagonistNormalAttackSupport(deck, undefined, fighterOrigin?.level);
  let ilsa = actors.some((actor) => actor.key === "ilsa") ? saved?.ilsa ?? initialIlsaState() : undefined;
  const grimnir = actors.find(a => a.key === "grimnir");
  const gale = grimnir && { slot: grimnir.position, level: saved?.gale?.level ?? 0, hits: saved?.gale?.hits ?? 0 };
  let narmayaDoubleTurn = saved?.narmayaDoubleTurn;
  let ilsaGauge = options.ilsaCharge?.gauge ?? 0;
  let bladeSwap = !!saved?.weaponCasts?.bladeSwap;
  let protagonistGauge = options.protagonistCharge?.gauge ?? 0;
  const enemyCt = saved?.enemyCt;
  const buffs = { allyBuffs: saved?.allyBuffs, windField: saved?.windField };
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

  function attackCount(key: ActorKey, turn: number): number {
    if (key === "grimnir" || key === "narmaya" || key === "ilsa" || (key === "sariel" && turn === 1)) return 3;
    const guaranteed = key === "cidala" || (key === "protagonist" && fighter) ? 2 : 1;
    const configured = request.multiattack.rates?.[key];
    if (key === "anila" && request.multiattack.mode === "sample" && !configured) throw new Error("水着アニラの実効DA/TA率が必要です");
    const rates = turn <= 4 && configured?.openingFourTurns ? configured.openingFourTurns : configured;
    const da = rates?.doubleAttackRatePercent ?? 0;
    const ta = rates?.tripleAttackRatePercent ?? 0;
    if (request.multiattack.mode === "minimum") return ta === 100 ? 3 : Math.max(guaranteed, da === 100 ? 2 : 1);
    if (request.multiattack.mode === "maximum") return !rates || ta > 0 ? 3 : Math.max(guaranteed, da > 0 ? 2 : 1);
    if (random() < ta / 100) return 3;
    return Math.max(guaranteed, random() < da / 100 ? 2 : 1);
  }

  let elapsedSeconds = saved ? elapsedAtStart(saved, request.secondsPerTurn) : 0;
  for (let turn = saved?.turn ?? 1; turn <= request.turns; turn++) {
    if (elapsedSeconds >= chocolateExpiresAt) chocolateStacks = 0;
    const events: GeneratedBattleEvent[] = [];
    let tripleAttackActions = 0;
    let chargeAttackActions = 0;
    let ereshChargeActive = false;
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
    function spendCharge(name: string, actorPosition: number) {
      events.push({ sequence: ++sequence, kind: "effect", effect: "charge-ready", actorPosition, name, value: 0, chargeCost: 100 });
    }
    function chargeFollowing(position: number) {
      for (const other of actors) {
        if (other.position <= position || saved?.defeatedPositions?.includes(other.position)) continue;
        const charge = options.windCharge?.get(other.position);
        if (!charge) continue;
        const gain = chargeGain(10, attackSequences.get(other.position)!.gainModifier - (other.key === "grimnir" ? 35 : 0));
        charge.gauge = Math.min(100, charge.gauge + gain);
        effect("先行奥義：ゲージ上昇", "charge-ready", charge.gauge, other.position);
      }
    }
    if (turn === 1 && startCharge) {
      protagonistGauge = Math.min(100, protagonistGauge + startCharge.effectiveAmountPercent);
      effect("テル・イブラームII（開幕）", "charge-ready", protagonistGauge);
    }
    for (const actor of actors) {
      if (saved?.defeatedPositions?.includes(actor.position)) continue;
      if (options.skipAttackSlots?.includes(actor.position)) {
        effect("攻撃行動なし", "weapon-buff", 0, actor.position);
        continue;
      }
      const weaponActor = actor.position === 0 ? deck.protagonist : characterWeaponActor(front.find(c => c.slot === actor.position)!);
      const darkAlly = weaponActor.elementCode === "6";
      const ereshAlly = ereshChargeActive && actor.position > 0 && darkAlly;
      const baseActionCount = actor.key === "narmaya" && narmayaDoubleTurn === turn ? 2
        : actor.key === "sariel" && turn === 1 ? 3
        : actor.position === 0 && fighterOrigin?.abilities?.endless ? 2
        : actor.key === "ilsa" && ilsa?.multistrikeTurn === turn ? ilsa.multistrikeActions : 1;
      const actionCount = Math.max(baseActionCount, actor.position === 0 && options.weaponDoubleAction ? 2 : 1, ereshAlly ? 2 : 1);
      for (let action = 0; action < actionCount; action++) {
        const coupled = actor.key === "cidala" && turn <= 3;
        const sequenceEffects = attackSequences.get(actor.position)!;
        const defaultSplit = actor.key === "grimnir" || actor.key === "ilsa" ? 3 : coupled ? 2 : actor.key === "protagonist"
          ? resolveProtagonistNormalAttackSupport(deck, level, fighterOrigin?.level).randomTargetHitCount : 1;
        const deathActive = turn < deathSentenceExpiresOnTurn;
        const calculationPatch: NormalAttackPatch = {
          mythicalLancerLevel: level,
          ...(actor.position === 0 && fighterOrigin ? { fighterSpiritLevel: fighterOrigin.level } : {}),
          battleEffects: {
            ...options.calculationContext?.battleEffects,
            ...(actor.position === 0 && turn < (saved?.weaponCasts?.diptychUntil ?? 0)
              ? { abilityNormalPursuitPercent: Math.max(20, options.calculationContext?.battleEffects?.abilityNormalPursuitPercent ?? 0) } : {}),
            attackActionNumber: action + 1,
            enemyDefenseDownPercent: (options.calculationContext?.battleEffects?.enemyDefenseDownPercent ?? 0) + Math.min(4, chocolateStacks) * 10,
            enemyDefenseDownBeyondCapPercent: (options.calculationContext?.battleEffects?.enemyDefenseDownBeyondCapPercent ?? 0) + (deathActive ? 10 : 0),
            enemySupplementalDamage: (options.calculationContext?.battleEffects?.enemySupplementalDamage ?? 0) + chocolateStacks * 3000,
            supportSkillSupplementalDamage: Math.max(options.calculationContext?.battleEffects?.supportSkillSupplementalDamage ?? 0, deathActive ? 30000 : 0),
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
        calculationPatch.battleEffects = applyIlsaBattleEffects(calculationPatch.battleEffects ?? {}, ilsa, turn,
          darkAlly);
        const beforeFangEffects = calculationPatch.battleEffects;
        calculationPatch.battleEffects = applyBeastFangEffects(beforeFangEffects, fighterOrigin, turn, elapsedSeconds, actor.position === 0);
        if (actor.position === 0 && fighterOrigin?.abilities?.unlimitedPrepared) {
          // Preparation overrides ON/OFF and gauge. No weapon damage/buffs, no gauge consumption.
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: 0, name: "無窮の蒼剣",
            hitCount: 1, calculationPatch, fighterReplacement: true, calculationStatus: "未計算" });
          effect("無窮の蒼剣：敵の消去可能な強化を全解除", "dispel-all", 1);
          effect("無窮の蒼剣：自分のHP・弱体を全回復", "fighter-full-heal", 1);
          fighterOrigin.abilities.unlimitedPrepared = false;
          fighterOrigin.abilities.endless = true;
          effect("無窮の蒼剣：継続強化（数値未計算、次ターンから2行動）", "fighter-buff", 1);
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
        if (actor.position === 0 && options.protagonistCharge?.enabled && protagonistGauge >= 100) {
          const weaponChargeProfile = activeChargeWeapon(deck, bladeSwap);
          if (!weaponChargeProfile) throw new Error("メイン武器の奥義は未対応です");
          protagonistGauge = 0;
          if (fighter) fighterGaugeConsumed += 100;
          spendCharge("武器奥義：ゲージ消費", 0);
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: 0, name: weaponChargeProfile.name,
            ...(bladeSwap ? { bladeSwap } : {}),
            hitCount: 1, calculationPatch, criticalBuff: criticalBuff(0) });
          chargeAttackActions++; ownHits++;
          bladeSwap = false;
          if (weaponChargeProfile.rhomphaiaStage !== undefined) {
            const keen = weaponChargeProfile.rhomphaiaStage >= 4;
            grantRhomphaia(buffs, deck, weaponChargeProfile.rhomphaiaStage, turn, saved?.defeatedPositions ?? []);
            effect("風属性キャラに風追撃15%" + (keen ? "・クリティカルUP・会心" : "") + "（発動ターン含む4T）", "weapon-buff", 4);
          } else if (weaponChargeProfile.crestElement) {
            const label = grantCrest(buffs, deck, weaponChargeProfile.crestElement, saved?.defeatedPositions ?? []);
            effect("味方全体に" + label + "＋1", "weapon-buff", 1);
          } else if (weaponChargeProfile.id === "1040423200" && enemyCt && drainEnemyCt(enemyCt)) {
            protagonistGauge = 30;
            effect("ディアボリキ・ティモリア：敵CTを1吸収・ゲージ+30%", "charge-ready", protagonistGauge);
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
          chargeFollowing(0);
          if (options.ilsaCharge && ilsaAllyCharge > 0) {
            ilsaGauge = Math.min(100, ilsaGauge + ilsaAllyCharge);
            const ally = actors.find((entry) => entry.key === "ilsa");
            if (ally) effect("主人公奥義：味方のゲージ上昇", "charge-ready", ilsaGauge, ally.position);
          }
          continue;
        }
        if (actor.key === "ilsa" && ilsa && options.ilsaCharge?.enabled && ilsaGauge >= 100) {
          ilsaGauge = 0;
          spendCharge("バースト・イレイザー：奥義ゲージ消費", actor.position);
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: actor.position,
            name: "バースト・イレイザー", hitCount: 1, calculationPatch });
          chargeFollowing(actor.position);
          ilsa = resetIlsaOnCharge(ilsa, turn);
          chargeAttackActions++;
          if (options.protagonistCharge && mcAllyCharge > 0 && !events.some((entry) => entry.kind === "charge-attack" && entry.actorPosition === 0)) {
            protagonistGauge = Math.min(100, protagonistGauge + mcAllyCharge);
            effect(`味方奥義：主人公ゲージ+${mcAllyCharge}%`, "charge-ready", protagonistGauge);
          }
          continue;
        }
        const windGauge = options.windCharge?.get(actor.position);
        if (windGauge?.enabled && windGauge.gauge >= 100 &&
          (actor.key === "anila" || actor.key === "grimnir" || actor.key === "narmaya")) {
          windGauge.gauge = 0;
          spendCharge("奥義ゲージ消費", actor.position);
          events.push({ sequence: ++sequence, kind: "charge-attack", actorPosition: actor.position, windCharge: actor.key,
            name: windChargeNames[actor.key], hitCount: actor.key === "grimnir" ? 0 : 1, calculationPatch });
          chargeAttackActions++;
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
        const guaranteedTA = (buffs.allyBuffs?.[actor.position]?.["1044"]?.expiresOnTurn ?? 0) > turn
          || actor.key === "grimnir" || actor.key === "narmaya" || actor.key === "ilsa"
          || sequenceEffects.guaranteedTA || (actor.key === "sariel" && turn === 1)
          || (actor.position === 0 && (turn < weaponCharge.tripleAttackExpiresOnTurn
            || fighterOrigin?.abilities?.endless || turn < (fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0)));
        const guaranteed = guaranteedTA ? 3 : actor.key === "cidala" || (actor.position === 0 && fighter) ? 2 : 1;
        const count = options.resolveAttackCount?.(actor.position, calculationPatch, guaranteed) ?? Math.max(guaranteed, attackCount(actor.key, turn));
        const artifact = options.normalArtifact?.();
        const split = Math.max(defaultSplit, sequenceEffects.splits[0], artifact?.split ?? 1);
        if (!Number.isInteger(count) || count < guaranteed || count > 3) throw new Error("連続攻撃回数が保証値と一致しません");
        if (count === 3) tripleAttackActions++;
        const current = options.resolveCalculation?.(calculationPatch);
        const actorHp = actor.position === 0 ? current?.protagonistCurrentHpPercent ?? conditions?.protagonistCurrentHpPercent
          : current?.attacker?.currentHpPercent ?? conditions?.characters.find(c => c.characterSlot === actor.position)?.currentHpPercent;
        const addedHitRate = calculateWeaponOverskills(
          { ...deck, protagonist: weaponActor }, turn, actorHp, current?.battleEffects ?? calculationPatch.battleEffects,
        ).addedHitRatePercent;
        const addedHit = count > 1 && addedHitRate > 0 && rollProc(addedHitRate);
        const swings = weaponSwings(sequenceEffects, count, split);
        const bodyHitCount = swings.reduce((total, swing) => total + swing.split, 0) + (addedHit ? 1 : 0);
        const wind = windSupport(deck, weaponActor.elementCode, saved?.defeatedPositions);
        const criticalEcho = !!wind?.criticalEcho && !!options.guaranteedCritical?.();
        // Both one-use AF echoes are Skill Side D. A targeted echo already supplies 20%.
        const healingEcho = artifact?.targeted ? undefined : saved?.healingEchoes?.[actor.position];
        if (saved?.healingEchoes) delete saved.healingEchoes[actor.position];
        const fangEcho = options.fangEcho?.(actor.position);
        const extraFrames = Number(!!fangEcho) + Number(!!healingEcho) + Number(!!artifact?.echo) + Number(count === 3 && !!wind?.tripleEcho) + Number(criticalEcho)
          + Number(!!calculationPatch.battleEffects?.anilaEcho) + Number(!!calculationPatch.battleEffects?.narmayaEcho)
          + Number(sequenceEffects.destruction) + Number((calculationPatch.battleEffects?.abilityNormalPursuitPercent ?? 0) > 0);
        const pursuitHitCount = bodyHitCount * extraFrames + swings.reduce(
          (total, swing) => total + (swing.pursuitPercent > 0 ? swing.split : 0), 0,
        ) + (addedHit && sequenceEffects.normal.percent > 0 ? 1 : 0);
        events.push({ sequence: ++sequence, kind: "normal", actorPosition: actor.position,
          ...(fangEcho ? { fangEcho } : {}),
          ...(healingEcho ? { healingEcho } : {}),
          ...(sequenceEffects.variable ? { swings } : {}),
          ...(actor.position === 0 && turn < (fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0) ? { unresolvedPursuitHitCount: count * split } : {}),
          ...(addedHit ? { addedHit: true } : {}),
          name: NAMES[actor.key], attackCount: count, splitCount: split, bodyHitCount,
          pursuitHitCount, calculationPatch: structuredClone(calculationPatch), criticalBuff: criticalBuff(actor.position) });
        // Roll once per attack action, independent of the number of swings, splits or echoes.
        if (sequenceEffects.cooldownChance) {
          const cooling = (["anila", "summer", "sheep"] as const).filter(key => (windReady[key] ?? 0) > turn + 1);
          if (cooling.length && rollProc(sequenceEffects.cooldownChance)) {
            for (const key of cooling) windReady[key] = windReady[key]! - 1;
            effect("水着アニラ・LBサポアビ：アビリティ再使用間隔を1ターン短縮", "weapon-buff", 1, actor.position);
          }
        }
        const fang = getQuirk(activeFront.find(c => c.slot === actor.position)) === "fang";
        if (windGauge && (actor.key !== "narmaya" || fang)) {
          const gain = normalChargeGain(count, sequenceEffects.gainModifier - (actor.key === "grimnir" ? 35 : 0));
          windGauge.gauge = Math.min(100, windGauge.gauge + (actor.key === "narmaya" ? 0 : gain) + (fang ? 20 : 0));
          effect("通常攻撃：奥義ゲージ", "charge-ready", windGauge.gauge, actor.position);
        }
        if (actor.key === "ilsa" && options.ilsaCharge) {
          // TA gains 37%; apply the passive -35% once per attack action, never per split hit.
          // Ilsa's own -35% still uses her existing aggregate TA model.
          const gain = ilsaGainModifier < 0 ? chargeGain(37, ilsaGainModifier) : normalChargeGain(3, ilsaGainModifier);
          ilsaGauge = Math.min(100, ilsaGauge + gain + (fang ? 20 : 0));
          effect(`確定TA：奥義ゲージ+${gain}%（上昇量補正${ilsaGainModifier}%）`, "charge-ready", ilsaGauge, actor.position);
        }
        if (actor.key === "protagonist") {
          if (fighterOrigin) {
            const triggers = fighterNormalTriggers(fighterOrigin, turn);
            for (const trigger of triggers) {
              const patch = { ...calculationPatch, battleEffects: applyBeastFangEffects(beforeFangEffects, fighterOrigin, turn, elapsedSeconds, true) };
              const calculation = options.resolveCalculation?.(patch) ?? (conditions ? {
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
            calculationPatch.battleEffects = applyBeastFangEffects(beforeFangEffects, fighterOrigin, turn, elapsedSeconds, true);
          }
          if (options.protagonistCharge) {
            // Sage completion adds one per swing, never per random-target hit.
            const gain = normalChargeGain(count, mcAttack.gainModifier, resolved.protagonistNormalAttackChargeGain.amountPerAttack);
            protagonistGauge = Math.min(100, protagonistGauge + gain);
            effect("通常攻撃：主人公奥義ゲージ", "charge-ready", protagonistGauge);
          }
          ownHits += bodyHitCount + pursuitHitCount;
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
          const accuracy = characterDebuffAccuracy(activeFront.find(c => c.slot === actor.position), turn);
          if (options.landsCharacterAbility?.(100 + accuracy) ?? true) {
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
    if (versusia && tripleAttackActions + chargeAttackActions >= 5) {
      otherSelfReady = true;
      effect("他化自在（次の主人公通常攻撃で発動）", "other-self-ready", 1);
    }
    if (turnEndCharge && turn <= (turnEndCharge.activeThroughTurn ?? 0)) {
      protagonistGauge = turnEndCharge.effectiveAmountPercent;
      effect("テル・イブラームII", "charge-ready", protagonistGauge);
    }
    const nextLevel = lancer ? Math.min(5, initialLevel + Math.floor(ownHits / 40)) : 0;
    if (nextLevel !== level) {
      level = nextLevel;
      effect("神伝の槍手Lv", "mythical-lancer-level", level);
    }
    // Preserve CT after any drain. Rolled hit damage can change break status before the enemy acts.
    const enemyCtBeforeAction = enemyCt && { ...enemyCt };
    if (enemyCt) advanceEnemyCt(enemyCt, options.calculationContext?.battleEffects);
    const nextElapsedSeconds = addSeconds(elapsedSeconds, request.secondsPerTurn);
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
