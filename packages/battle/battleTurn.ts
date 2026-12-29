import { getQuirk } from "@gbf/calculator/character/quirkArtifact.js";
import { quirkPartySchema, quirkStats, malletEffects } from "./quirkTriggers.js";
import { artifactConditionsSchema } from "./artifactTriggers.js";
import { crestPackets, quirkHit } from "./quirkDamage.js";
import { actionProgressFor, finishActions, type ActionRules } from "@gbf/calculator/character/artifactActions.js";
import { ilsaCategories, recordCharacterCast } from "./characterAbility.js";
import { debuffRoll } from "./battleDebuffs.js";
import { artifactBattleEffects, artifactCriticalRates, artifactValue } from "@gbf/calculator/character/characterArtifact.js";
import { masteryCriticalRates } from "@gbf/calculator/character/characterMastery.js";
import { characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { elapsedAtStart } from "./battleTime.js";
import { resolveRingOfDeathSettings, RING_OF_DEATH_WARNING } from "@gbf/calculator/environment/ringOfDeath.js";
import { normalSkills, endSkills, weaponAbilities } from "./weaponAutomaticAbilities.js";
import { castWeaponAbility } from "./weaponAbilityCasts.js";
import { planDebuffs, debuffSettingsSchema } from "./weaponDebuffs.js";
import { consumeSharp, prepareAssassin } from "./weaponAssassin.js";
import { prepareAllyBuffs, hasOath, rhomphaiaEffects, grantPartyProtection } from "./weaponBuffs.js";
import { ATHENA, athenaReady } from "./athena.js";
import { applyStats } from "./statBuffs.js";
import { planWeaponBattle } from "./weaponBattlePlan.js";
import { addWeaponStacks, countWeaponAbilityHits } from "@gbf/calculator/weapon/weaponEventRules.js";
import { z } from "zod";
import { calculateChainBurst } from "@gbf/calculator/damage/common/chainBurst.js";
import { elementalSuperiorityPercent } from "@gbf/calculator/damage/common/baseDamageCalculator.js";
import { calculateOtherWeaponSkills } from "@gbf/calculator/weapon/otherWeaponSkillCalculator.js";
import { calculateWeaponChargeDamage } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { planIncomingAttack, reactionSettingsSchema } from "./incomingAttack.js";
import { battleActionStateSchema, generateBattleActions, supportsFrontAction } from "./battleActionGenerator.js";
import { calculateNormalAttackFromRequest, resolveDamageCalculationRequest, normalAttackCalculationRequestSchema, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { applyIlsaBattleEffects, castIlsaAbility, initialIlsaState, ilsaOnAllyDefeat, ILSA_ID } from "@gbf/calculator/character/ilsaBattleState.js";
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
import { resolveProtagonistNormalAttackSupport } from "@gbf/calculator/protagonist/protagonistNormalAttackSupport.js";
import { calculateAutomaticAbilityDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { FIGHTER_ORIGIN_ID, FIGHTER_ORIGIN_UNRESOLVED, fighterOriginStateSchema, fighterLoadoutSchema } from "@gbf/calculator/protagonist/fighterOriginState.js";
import { configureFighterAbilities, castFighterAbility, FIGHTER_ABILITY_WARNING } from "@gbf/calculator/protagonist/fighterOriginAbilities.js";
import { resolveWeaponAttackSequence } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { resolveFighterOriginIncoming } from "@gbf/calculator/protagonist/fighterOriginReactions.js";
import { fighterLoadoutFromDeck } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { applyBeastFangEffects, beastFangEnemyAttackMultiplier, BEAST_FANG_WARNING } from "@gbf/calculator/damage/ability/beastFangDamage.js";

const rates = z.object({ doubleAttackRatePercent: z.number().min(0).max(100), tripleAttackRatePercent: z.number().min(0).max(100) }).strict();
export const battleTurnRequestSchema = z.object({
  calculation: normalAttackCalculationRequestSchema,
  state: battleActionStateSchema.optional(),
  quirks: quirkPartySchema.optional(),
  artifactConditions: artifactConditionsSchema.optional(),
  debuffSettings: debuffSettingsSchema.optional(),
  reactionSettings: reactionSettingsSchema.optional(),
  action: z.discriminatedUnion("kind", [z.object({ kind: z.literal("ilsa-ability"), characterSlot: z.number().int().min(1).max(3),
    ability: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).strict(),
    z.object({ kind: z.literal("wind-ability"), characterSlot: z.number().int().min(1).max(3),
      abilityId: z.enum(["espoir", "222311", "222331", "222341", "220161", "220181", "220191", "225941", "225961", "225971"]),
      targetSlot: z.number().int().min(0).max(3).optional() }).strict(),
    z.object({ kind: z.literal("summon"), slot: z.string().regex(/^(support|deck:(main|grid):\d+)$/) }).strict(),
    z.object({ kind: z.literal("weapon-ability"), abilityId: z.string().min(1).max(72),
      characterSlot: z.number().int().min(1).max(3).optional() }).strict(),
    z.object({ kind: z.literal("fighter-ability"), ability: z.enum(["weapon-burst", "beast-fang", "ulfhedinn", "unlimited-boost"]) }).strict()]).optional(),
  fighterLoadout: fighterLoadoutSchema.optional(),
  ilsaChargeEnabled: z.boolean().default(false),
  protagonistCharge: z.object({ sealed: z.boolean().optional(), enabled: z.boolean(), gauge: z.number().finite().min(0).max(100) }).strict().optional(),
  protagonistIncoming: z.object({
    hpBefore: z.number().finite().nonnegative(), hpAfter: z.number().finite().nonnegative(), maxHp: z.number().finite().positive(),
    incomingChargeGain: z.number().finite().min(0).max(100).optional(),
    barrier: z.object({ before: z.number().int().nonnegative(), absorbed: z.number().int().nonnegative(),
      after: z.number().int().nonnegative() }).strict().refine(v => v.absorbed <= v.before && v.after === v.before - v.absorbed,
      { message: "バリアの吸収前・吸収量・残量が一致しません" }).optional(),
  }).strict().optional().describe("主人公への1hitの実HP変化（バリア後）。オリファイ限定。被弾ゲージは明示量のみ、カウンターは行動/+5のみでダメージ未接続。有効バリアのある状態へAPI単独適用する場合はbarrierの明示観測が必要"),
  // Whether cleansing one removable effect also clears the actor's debuffed condition.
  cleanseTargets: z.array(z.object({ slot: z.number().int().min(1).max(3), last: z.boolean() }).strict()).max(3).optional(),
  debuffedSlots: z.array(z.number().int().min(0).max(3)).max(4).optional(),
  defeatedPositions: z.array(z.number().int().min(0).max(3)).max(4).optional(),
  mode: z.enum(["normal", "downside", "upside"]),
  secondsPerTurn: z.number().finite().positive().max(3600),
  characters: z.array(z.object({
    characterSlot: z.number().int().min(1).max(3),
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
  }).strict()).max(3),
}).strict();

// Insignias combine into one hit per ally, even across normal, positional and Omega variants.
const insigniaSkillIds = new Set(["494", "770", "1128", "1947", "2519"]);

// Use resolved elements. Current HP and remaining barriers are known only after retaliation.
export function resolveTurnEndHpDamage(deck: DeckSnapshot, defeated: number[]) {
  const effects = deck.effectiveWeaponSkillEffects?.filter(effect => effect.kind === "turn-end-hp-damage");
  if (!effects?.length) return [];
  const party = [
    { slot: 0, actor: deck.protagonist },
    ...deck.characters.filter(c => c.position === "front").map(c => ({ slot: c.slot, actor: characterWeaponActor(c) })),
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

/** The same composition rules drive batch diagnostics and the interactive battle.
 * The caller owns HP and applies packets sequentially; this function never reads battle captures.
 */
export function calculateBattleTurn(input: unknown, random: () => number = Math.random) {
  const request = battleTurnRequestSchema.parse(input);
  if (request.protagonistIncoming && (request.action || !request.protagonistCharge)) throw new Error("被弾反応は攻撃ターンと主人公ゲージ設定が必要です");
  if (new Set(request.characters.map((entry) => entry.characterSlot)).size !== request.characters.length) throw new Error("前衛の設定枠が重複しています");
  if ((request.state?.turn ?? 1) > 100) throw new Error("現在のシミュレーションは100ターンまでです");
  const normals: { result: ReturnType<typeof calculateNormalAttackFromRequest>["result"]; lbCriticalPercent: number }[] = [];
  const warnings = new Set<string>([
    "下書き：自動アビリティは実測未一致の候補値。武器技巧100%以上・イルザ1アビは適用。総ダメージも参考値です。",
    "手動アビリティは対応する主人公アビ、浴衣イルザ、水着アニラ、バレグリームニル、リミナルメア、風レナ3アビとLv50オリファイに対応。召喚はアテナのカットのみ。オリファイ置換奥義のダメージ、交代・劇毒は未対応です。",
  ]);
  const protagonistConfig = parseCalculatorDeckConfig(request.calculation.deckConfig).protagonist;
  const ring = resolveRingOfDeathSettings(protagonistConfig.memorialItems, request.calculation.modifiers);
  if (ring.hpEnabled || ring.damageEnabled) warnings.add(RING_OF_DEATH_WARNING);
  const resolution = request.calculation.supportSummon
    ? resolveDamageCalculationRequest({ ...request.calculation, weaponSkillState: undefined }).resolution
    : resolveCalculatorDeckConfig(request.calculation.deckConfig);
  const deck = resolution.deck;
  const ilsaCharacter = deck.characters.find((entry) => entry.position === "front" && entry.masterId === ILSA_ID);
  const initial = { turn: 1, protagonistHitCount: 0,
    mythicalLancerLevel: resolveProtagonistNormalAttackSupport(deck).initialMythicalLancerLevel,
    otherSelfReady: false, chocolateStacks: 0, chocolateExpiresAt: 0, deathSentenceExpiresOnTurn: 0 };
  const state = structuredClone(request.state ?? initial) as import("./battleActionGenerator.js").BattleActionState;
  const quirk = (slot: number) => request.quirks?.[slot];
  const lantern = deck.characters.some(c => getQuirk(c) === "lantern");
  const stats = (slot: number) => quirkStats({ ...quirk(slot), lantern }, state.turn);
  if (deck.characters.some(c => getQuirk(c))) warnings.add("クァーキーAFは未実測。小槌の抽選率、明鉱の弱体量、犀牙の強化量、紋章の倍率・上限は仮定値です。");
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
  if (request.fighterLoadout !== undefined && fighter && deck.protagonist.job?.level !== 50) throw new Error("オリファイのアビ対応はLv50のみです");
  if (state.fighterOrigin && !fighter) throw new Error("闘心状態はファイター・オリジン専用です");
  if (request.fighterLoadout && !fighter) throw new Error("オリファイの装備設定は専用ジョブのみ対応です");
  if (fighter) state.fighterOrigin = configureFighterAbilities(fighterOriginStateSchema.parse(state.fighterOrigin ?? {}),
    deck.protagonist.job?.level === 50 ? loadout : undefined);
  if (deckLoadout !== undefined && !fighter && state.fighterOrigin?.abilities) throw new Error("編成外の主人公アビリティ状態です");
  if (state.fighterOrigin?.abilities) {
    if (deck.protagonist.job?.level !== 50) throw new Error("オリファイのアビ対応はLv50のみです");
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
  prepareAllyBuffs(state, deck, defeated);
  const grimnir = deck.characters.find(c => c.masterId === GRIMNIR && c.position === "front" && !defeated.includes(c.slot));
  if (grimnir && state.gale?.slot !== grimnir.slot) state.gale = { slot: grimnir.slot, level: 0, hits: 0 };
  const assassin = prepareAssassin(deck, state, defeated, request.calculation.weaponSkillState);
  if (assassin) warnings.add("攻撃大幅UPの重複・消費順と減衰表は暫定。非攻撃指定は防御補正なし。稲妻は単体木人に実行したhitを集計し、指定値を優先します。");
  // Optional OD-only experiment. The capacity is in damage units at 0% mode-bar bonus.
  const capacity = request.calculation.weaponSkillState?.overdriveCapacity;
  const odSkills = deck.effectiveWeaponSkillEffects?.filter(e => e.kind === "weapon-event" && (e.sourceSkillId === "321" || e.sourceSkillId === "826")) ?? [];
  const suppression: Record<number, number> = {};
  const modeCut: Record<number, number> = {};
  for (const member of deck.characters) {
    if (member.position !== "front" || defeated.includes(member.slot)) continue;
    const lb = characterLb(member);
    if (lb.modeCut) modeCut[member.slot] = lb.modeCut;
    if (lb.suppression) suppression[member.slot] = lb.suppression;
    if (lb.cooldownChance === undefined)
      warnings.add("水着アニラのLBサポアビは★1・2の発動率が未確認のため、短縮を抽選しません。");
  }
  const weaponOd = (capacity || request.calculation.battleEffects?.enemyInOverdrive) && odSkills.length;
  const overdrive = request.calculation.enemy.hasModeGauge !== false && (weaponOd || Object.keys(suppression).length || Object.keys(modeCut).length) ? {
    ...(Object.keys(modeCut).length ? { modeCut } : {}),
    ...(Object.keys(suppression).length ? { suppression } : {}),
    ...(capacity ? { capacity } : {}), party: odSkills.filter(e => e.sourceSkillId === "321").reduce((sum,e) => sum + e.effectiveAmountPercent, 0),
    mc: odSkills.find(e => e.sourceSkillId === "826")?.effectiveAmountPercent ?? 0,
  } : undefined;
  if (overdrive && weaponOd) warnings.add("OD減少量は熱狂の弾音を全員、未完の錬金術を主人公に加算。未実測の倍率は除外。手動指定した残量の試算は自動ゲージと独立です。");
  const weaponPlan = planWeaponBattle(deck, state, request.calculation, defeated, request.characters, !request.action, resolution.healing);
  if (weaponPlan.main.has("538")) warnings.add("半獣の咆哮は狙われるたびに5T更新。DA増分と上限・敵対心は同SLvの設定値のみ適用します。");
  if (state.enemyCt && request.calculation.enemy.name === "ユーズド・木人")
    warnings.add("ユーズド・木人の攻撃力・特殊技倍率・被弾ゲージは実測推定です。下段攻撃は生存者から10回抽選します。");
  else if (state.enemyCt) warnings.add("この敵の特殊技のダメージとHPトリガーは未対応です。");
  else if (weaponPlan.main.has("2428")) warnings.add("敵の最大CTが不明です。攻撃開始時のCT指定がある場合のみ懺禍魔爵の神性を判定します。");
  const debuffs = planDebuffs(deck, state, request.calculation, request.debuffSettings,
    elapsedSeconds, request.mode, random, weaponPlan.main, warnings);
  if (request.defeatedPositions || defeated.length) state.defeatedPositions = defeated;
  let protagonistFullyHealed = false;
  let incomingFighterState = state.fighterOrigin;
  function calculationFor(patch: Pick<NormalAttackCalculationRequest, "attacker" | "battleEffects" | "mythicalLancerLevel" | "fighterSpiritLevel">,
    hitElement?: string): NormalAttackCalculationRequest {
    const position = patch.attacker?.characterSlot;
    const character = request.characters.find((entry) => entry.characterSlot === position);
    if (position !== undefined && !character) throw new Error(`前衛${position}のHP設定が必要です`);
    const effects = patch.battleEffects ?? request.calculation.battleEffects;
    // Attack-phase patches already include buffs at the time of each action.
    const base = debuffs.patch(request.action ? {
      ...effects, ...rhomphaiaEffects(state, position ?? 0, state.turn, request.calculation.enemy.maxHp, effects),
    } : effects, hitElement ?? (position === undefined ? deck.protagonist.elementCode : deck.characters.find(c => c.slot === position)?.elementCode));
    let battleEffects = applyStats(state, position ?? 0, state.turn,
      hasOath(state, position ?? 0) ? { ...base, bloodOath: true } : base);
    const q = quirk(position ?? 0);
    const { attack, defense } = stats(position ?? 0);
    if (attack || defense || q) battleEffects = {
      ...battleEffects,
      ...(attack > 0 ? { normalBuffPercent: (battleEffects?.normalBuffPercent ?? 0) + attack } : {}),
      ...(attack < 0 ? { quirkPenalty: Math.min(90, -attack) } : {}),
      ...(defense > 0 ? { defenseBuffPercent: (battleEffects?.defenseBuffPercent ?? 0) + defense } : {}),
      ...(defense < 0 ? { defensePenaltyPercent: Math.min(100, (battleEffects?.defensePenaltyPercent ?? 0) - defense) } : {}),
      ...(q?.stacks ? { fangStacks: q.stacks } : {}),
      ...(q?.sharpTurn === state.turn && (patch.battleEffects?.attackActionNumber ?? 1) === 1 ? { fallingMist: true } : {}),
      ...(q?.crestStart && state.turn >= q.crestStart ? { piercingSight: true } : {}),
    };
    const legacyMultiplier = beastFangEnemyAttackMultiplier(incomingFighterState,
      elapsedSeconds, state.turn < (state.ilsa?.sinExpiresOnTurn ?? 0));
    const attackDown = debuffs.attackDown(100 * (1 - legacyMultiplier));
    return { ...request.calculation, ...patch, turn: state.turn,
      weaponSkillState: weaponPlan.forActor(position, patch.battleEffects?.attackActionNumber),
      ...(battleEffects || defeated.length || request.debuffedSlots?.length || character?.buffCount !== undefined || character?.waterDamageCut ||
        character?.divinity || character?.activeWeaponSkillTypeCount !== undefined ? { battleEffects: {
        ...battleEffects,
        ...(defeated.length ? { defeatedPositions: defeated } : {}),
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
  function malletCast(actor: DeckSnapshot["characters"][number], number: number) {
    if (number !== 1 || getQuirk(actor) !== "mallet") return {};
    const outcome = request.artifactConditions?.malletOutcome ?? Math.floor(random() * malletEffects.length);
    return { mallet: { slot: actor.slot, outcome,
      ...(outcome === 1 ? { hit: quirkHit(actor, calculationFor, request.mode, random) } : {}) } };
  }
  if (request.action?.kind === "summon") {
    const { slot } = request.action;
    const id = slot === "support" ? request.calculation.supportSummon?.summonId
      : deck.summons.find(s => `deck:${s.position}:${s.slot}` === slot)?.masterId;
    if (id !== ATHENA || defeated.includes(0)) throw new Error("生存中の主人公と召喚可能なアテナが必要です");
    if (state.turn < athenaReady(slot, state.turn, state.athenaReadyOnTurn)) throw new Error("アテナは召喚待ちです");
    (state.athenaReadyOnTurn ??= {})[slot] = state.turn + 9;
    grantPartyProtection(state, deck, defeated, "athena");
    warnings.add("アテナの召喚ダメージ・再生・召喚間隔短縮は未計算です。");
    return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: "athena-cut-v1",
      turn: state.turn, elapsedSeconds, advancesTurn: false,
      tripleAttackActions: 0, damageCompleteness: "partial", endState: state, warnings: [...warnings],
      events: [{ kind: "effect", actorPosition: 0, effect: "summon", name: "アテナ・神盾アイギス 全属性カット30%（1T）" }] };
  }
  if (request.action?.kind === "weapon-ability") {
    if (!request.protagonistCharge || defeated.includes(0)) throw new Error("生存中の主人公とゲージ設定が必要です");
    const battleEffects = applyBeastFangEffects(applyIlsaBattleEffects(request.calculation.battleEffects ?? {}, state.ilsa,
      state.turn, deck.protagonist.elementCode === "6"), state.fighterOrigin, state.turn, elapsedSeconds, true);
    const target = request.action.characterSlot;
    if (request.action.abilityId === "203651") {
      const hp = request.characters.find(c => c.characterSlot === target)?.currentHpPercent;
      if (!target || hp === undefined) throw new Error("血の誓印を結ぶ前衛を選択してください");
      if (hp <= 10 || (request.calculation.protagonistCurrentHpPercent ?? 100) <= 10)
        throw new Error("血の誓印は主人公と対象のHPがともに10%を超える場合に対応しています");
    } else if (target !== undefined) throw new Error("このアビリティに前衛指定は不要です");
    const events = castWeaponAbility(request.action.abilityId, () => calculationFor({ battleEffects,
      fighterSpiritLevel: state.fighterOrigin?.level, mythicalLancerLevel: state.mythicalLancerLevel }),
      deck, state, request.protagonistCharge.gauge, debuffs, warnings, defeated, target, request.reactionSettings);
    if (events.some(e => e.kind === "manual-ability" || e.kind === "automatic-ability")) consumeSharp(state.assassin, 0);
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "weapon-ability-use-v1",
      turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0,
      damageCompleteness: "partial", endState: state, events, warnings: [...warnings] };
  }
  if (request.action?.kind === "fighter-ability") {
    if (!fighter || deck.protagonist.job?.level !== 50 || !request.protagonistCharge) throw new Error("Lv50オリファイと主人公ゲージ設定が必要です");
    if (defeated.includes(0)) throw new Error("戦闘不能の主人公はアビリティを使用できません");
    state.fighterOrigin = configureFighterAbilities(state.fighterOrigin!, loadout ?? state.fighterOrigin?.abilities?.loadout ?? []);
    const previous = state.fighterOrigin!;
    const deathActive = state.turn < state.deathSentenceExpiresOnTurn;
    const chocolate = elapsedSeconds < state.chocolateExpiresAt ? state.chocolateStacks : 0;
    const effects = applyBeastFangEffects(applyIlsaBattleEffects({ ...request.calculation.battleEffects,
      elementAttackPercent: (request.calculation.battleEffects?.elementAttackPercent ?? 0) + (state.weaponCharge?.darkAttackStacks ?? 0) * 10,
      enemyDefenseDownPercent: (request.calculation.battleEffects?.enemyDefenseDownPercent ?? 0) + Math.min(4, chocolate) * 10,
      enemyDefenseDownBeyondCapPercent: (request.calculation.battleEffects?.enemyDefenseDownBeyondCapPercent ?? 0) + (deathActive ? 10 : 0),
      enemySupplementalDamage: (request.calculation.battleEffects?.enemySupplementalDamage ?? 0) + chocolate * 3000,
      supportSkillSupplementalDamage: Math.max(request.calculation.battleEffects?.supportSkillSupplementalDamage ?? 0, deathActive ? 30000 : 0),
    }, state.ilsa, state.turn, deck.protagonist.elementCode === "6"), previous, state.turn, elapsedSeconds, true);
    const cast = castFighterAbility(previous, state.turn, request.protagonistCharge.gauge, request.action.ability,
      "manual", true, { calculation: calculationFor({ fighterSpiritLevel: previous.level, battleEffects: effects }), elapsedSeconds });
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
  if (request.action?.kind === "wind-ability") {
    const { abilityId, characterSlot } = request.action;
    const actor = deck.characters.find(c => c.slot === characterSlot && c.position === "front");
    if (!actor || actor.masterId !== windAbilities[abilityId].owner || (actor.level ?? 0) < 80 ||
        defeated.includes(characterSlot) || !request.characters.some(c => c.characterSlot === characterSlot && c.currentHpPercent > 0))
      throw new Error("アビリティに対応する生存中の前衛（Lv80以上）を選択してください");
    if (isWindBuff(abilityId)) {
      const living = [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]
        .filter(s => !defeated.includes(s));
      const events = castWindBuff(abilityId, actor, state, living, request.action.targetSlot, warnings);
      return { schemaVersion: 1, verificationStatus: "下書き", modelVersion: "wind-ability-v1", ...malletCast(actor, windAbilities[abilityId].number),
        turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state, warnings: [...warnings], events };
    }
    if (request.action.targetSlot !== undefined) throw new Error("ダメージアビリティの味方対象は指定できません");
    const effects = applyBeastFangEffects(applyIlsaBattleEffects(request.calculation.battleEffects ?? {}, state.ilsa,
      state.turn, false), state.fighterOrigin, state.turn, elapsedSeconds, false);
    const events = castWindDamage(abilityId, characterSlot, state,
      element => calculationFor({ attacker: { characterSlot }, battleEffects: effects }, element), debuffs, warnings,
      actor, request.mode, random, !!request.debuffSettings?.immune);
    consumeSharp(state.assassin, characterSlot);
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "wind-ability-v1", ...malletCast(actor, windAbilities[abilityId].number),
      turn: state.turn, elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state, warnings: [...warnings], events };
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
    const chocolate = elapsedSeconds < state.chocolateExpiresAt ? state.chocolateStacks : 0;
    const deathActive = state.turn < state.deathSentenceExpiresOnTurn;
    const battleEffects = applyBeastFangEffects(applyIlsaBattleEffects({ ...request.calculation.battleEffects,
      enemyDefenseDownPercent: (request.calculation.battleEffects?.enemyDefenseDownPercent ?? 0) + Math.min(4, chocolate) * 10,
      enemyDefenseDownBeyondCapPercent: (request.calculation.battleEffects?.enemyDefenseDownBeyondCapPercent ?? 0) + (deathActive ? 10 : 0),
      enemySupplementalDamage: (request.calculation.battleEffects?.enemySupplementalDamage ?? 0) + chocolate * 3000,
      supportSkillSupplementalDamage: Math.max(request.calculation.battleEffects?.supportSkillSupplementalDamage ?? 0, deathActive ? 30000 : 0) },
      previous, state.turn, true), state.fighterOrigin, state.turn, elapsedSeconds, false);
    // Resolve skill 2 damage against the state BEFORE its own DEF Down is applied.
    const calculation = ability === 2 ? calculationFor({ attacker: { characterSlot }, battleEffects }) : undefined;
    const lbCriticalPercent = calculation ? rollSkillCritical(ilsaCharacter, calculation) : 0;
    const damage = calculation ? calculateIlsaDamage(calculation, "ability", previous.flowers, lbCriticalPercent) : undefined;
    for (const issue of damage?.issues ?? []) warnings.add(issue);
    state.ilsa = next;
    recordCharacterCast(state, ilsaCharacter, ilsaCategories[ability - 1], next.readyOnTurn[ability - 1] - state.turn);
    if (ability === 1 && artifactValue(ilsaCharacter, "first_ability_hp_cost_cooldown_reduction")) next.readyOnTurn[0]--;
    if (damage) consumeSharp(state.assassin, characterSlot);
    const name = ["ウォー・エターナル", "ウェイジズ・オブ・シン＋", "ディヴァ・サタニカ"][ability - 1];
    return { schemaVersion: 1, ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: "composition-ilsa-v4", ...malletCast(ilsaCharacter, ability), turn: state.turn,
      elapsedSeconds, advancesTurn: false, tripleAttackActions: 0, endState: state, warnings: [...warnings],
      events: damage ? [{ sequence: 1, kind: "manual-ability" as const, actorPosition: characterSlot, name, hitCount: 1, damage, ...(lbCriticalPercent ? { lbCriticalPercent } : {}) }]
        : [{ sequence: 1, kind: "effect" as const, effect: "ability-used" as const, actorPosition: characterSlot, name, value: ability }],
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
    const enabled = (!!request.protagonistCharge?.enabled || getQuirk(actor) === "fang") && !config?.chargeSealed;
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
  const plan = generateBattleActions({ schemaVersion: 1, deckConfig: request.calculation.deckConfig,
    turns: request.state?.turn ?? 1, secondsPerTurn: request.secondsPerTurn, chargeAttack: false, manualAbilities: false,
    multiattack: { mode: "minimum", seed: 1 },
  }, { state, windCharge, passiveSlots, skipAttackSlots: [...skipped], weaponDoubleAction: !!state.assassin?.doubleStrike || state.turn < (state.weaponCasts?.diptychUntil ?? 0) ||
      (active("3017") && levels.thunderstruck === 10) || (active("1836") && observed?.multistrike === true),
    calculationContext: request.calculation, protagonistCharge: request.protagonistCharge && {
      ...request.protagonistCharge, enabled: request.protagonistCharge.enabled &&
        (!request.protagonistCharge.sealed || calculateOtherWeaponSkills(deck).chargeSealImmune),
    },
    landsCharacterAbility: debuffs.landsCharacterAbility,
    resolveCalculation: patch => calculationFor(patch),
    ilsaCharge: ilsaSettings?.chargeGauge === undefined ? undefined : { enabled: (request.ilsaChargeEnabled || getQuirk(ilsaCharacter) === "fang") && !ilsaSettings.chargeSealed, gauge: ilsaSettings.chargeGauge },
    guaranteedCritical: () => {
      const preview = normals.at(-1);
      return !!preview?.lbCriticalPercent || !!preview?.result.guaranteedCriticalBodyDamageDistribution
        || preview?.result.criticalBodyDamage?.effectiveWeaponSkillCriticalRatePercent === 100;
    },
    resolveProc: rate => request.mode === "downside" ? rate === 100 : request.mode === "upside" ? rate > 0 : random() < rate / 100,
    fangEcho: slot => quirk(slot)?.fangTurn === state.turn,
    normalArtifact: () => normals.at(-1)?.result.characterArtifact?.actions,
    resolveAttackCount: (position, patch, guaranteed) => {
    // Preserve this action's buffs for recalculation, then spend them before a double strike.
    const progress = state.actionProgress?.[position];
    if (progress && patch.attacker) patch.attacker.artifactActions = structuredClone(progress);
    const response = calculateNormalAttackFromRequest(calculationFor(patch));
    const result = response.result;
    if (progress) {
      if (result.characterArtifact?.actions.flurry) progress.spentFlurry = true;
      if (result.characterArtifact?.actions.targeted) progress.spentEcho = true;
      delete progress.sixReady;
    }
    normals.push({ result, lbCriticalPercent: rollCharacterCritical(result.characterCriticalLevels ?? [], request.mode, random, result.characterMasteryCriticalRates, result.characterArtifactCriticalRates) });
    for (const issue of response.deckResolutionIssues) warnings.add(JSON.stringify(issue));
    for (const issue of result.attacker?.unresolvedInputs ?? [])
      if (issue !== "character-critical-lb-non-proc") warnings.add(String(issue));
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
    if (position === 0) warnings.add("主人公の連撃率は既存計算を使用。神伝Lv・開幕オーバースキル等の時間変化は未接続です。");
    const buffs = configured ? undefined : result.characterArtifact?.actions;
    const multi = stats(position).multi;
    const da = Math.min(100, resolvedRates.doubleAttackRatePercent + (buffs?.da ?? 0) + multi);
    const ta = Math.min(100, resolvedRates.tripleAttackRatePercent + (buffs?.ta ?? 0) + multi + (quirk(position)?.fangTurn === state.turn ? 100 : 0));
    const count = request.mode === "downside" ? (ta === 100 ? 3 : da === 100 ? 2 : 1)
      : request.mode === "upside" ? (ta > 0 ? 3 : da > 0 ? 2 : 1)
      : random() < ta / 100 ? 3 : random() < da / 100 ? 2 : 1;
    return Math.max(guaranteed, count);
  } });
  let index = 0;
  const turn = plan.turns[0];
  let tripleChanged = false;
  let defenseChanged = false;
  const followUps = new Map<number, ReturnType<typeof weaponAbilities>>();
  if (state.assassin) state.assassin.rest = false;
  const actions = turn.events.map((event) => {
    if (event.kind === "effect" && event.effect === "fighter-full-heal") protagonistFullyHealed = true;
    if (event.kind === "normal") {
      const { result: preview, lbCriticalPercent } = normals[index++];
      // Resolve the current action before stacking. Recalculate later actions without rerolling attack counts.
      const claw = event.attackCount >= 2 && deck.effectiveWeaponSkillEffects?.some(e => e.pendulumCondition?.kind === "multiattack");
      let calculation = preview;
      if (claw || defenseChanged || (tripleChanged && event.actorPosition === 0)) {
        const input = calculationFor(event.calculationPatch);
        if (claw) input.battleEffects = { ...input.battleEffects, normalAttackCount: event.attackCount };
        calculation = calculateNormalAttackFromRequest(input).result;
      }
      consumeSharp(state.assassin, event.actorPosition);
      if (event.actorPosition === 0 && active("1114") && debuffs.arachne()) defenseChanged = true;
      if (afterNormal && (event.actorPosition === 0 || (active("2588") && hasOath(state, event.actorPosition)))) {
        const procs = weaponAbilities(calculationFor(event.calculationPatch), "normal", event.attackCount);
        for (const proc of procs) {
          for (const issue of proc.damage?.issues ?? []) warnings.add(issue);
          if (proc.weaponSkillId === "2353") levels.burn = Math.min(10, (levels.burn ?? 0) + 1);
          if (proc.weaponSkillId === "3017") {
            levels.thunderstruck = debuffs.shock(1);
            debuffs.resistance();
          }
          Object.assign(turn.endState, countWeaponAbilityHits(turn.endState.protagonistHitCount,
            turn.endState.mythicalLancerLevel, proc.hitCount, deck.protagonist.job?.masterId === "190501"));
        }
        if (procs.length) followUps.set(event.sequence, procs);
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
      return { ...event, calculation, ...(lbCriticalPercent ? { lbCriticalPercent } : {}) };
    }
    if (event.kind === "charge-attack") {
      if (event.windCharge === "grimnir") return { ...event, damage: null };
      if (event.fighterReplacement) {
        consumeSharp(state.assassin, event.actorPosition);
        return { ...event, damage: null };
      }
      const calculation = calculationFor(event.calculationPatch);
      const actor = deck.characters.find(c => c.slot === event.actorPosition);
      const lbCriticalPercent = rollSkillCritical(actor, calculation);
      const damage = event.actorPosition === 0 ? calculateWeaponChargeDamage(calculation, 0, event.bladeSwap)
        : event.windCharge ? calculateWindCharge(calculation, event.windCharge, lbCriticalPercent)
        : calculateIlsaDamage(calculation, "charge", state.ilsa?.flowers ?? 1, lbCriticalPercent);
      const criticalBuff = ["5", "7"].includes(request.calculation.enemy.elementCode) ? event.criticalBuff : undefined;
      const criticalDamage = criticalBuff && event.actorPosition === 0 ? calculateWeaponChargeDamage(calculation, criticalBuff.damagePercent, event.bladeSwap) : undefined;
      if (event.actorPosition === 0 && active("1275")) {
        const extra = weaponAbilities(calculation, "charge");
        if (extra.length) {
          followUps.set(event.sequence, extra);
          turn.endState.protagonistHitCount += extra.length;
          warnings.add("双剣の極み・魔獄はコンパニオン奥義を含む主人公奥義ごとに5倍・約63万型で試算します。");
        }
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
      const { random: _random, calculationModel: _model, ...calculation } = calculationFor(event.calculationPatch);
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
  type Action = typeof actions[number] | (ReturnType<typeof weaponAbilities>[number] & { sequence: number });
  const events = actions.flatMap((event): Action[] => [
    { ...event, sequence: ++sequence },
    ...(followUps.get(event.sequence) ?? []).map(proc => ({ ...proc, sequence: ++sequence })),
  ]);
  if (request.protagonistCharge) {
    warnings.add("主人公の通常ゲージはSA10/DA22/TA37%に武器の上昇量補正を適用。賢者コンプリート選択時は補正後に攻撃回数ごとに+1（暫定）。被ダメージ時の自動推定は未対応");
    if (!resolution.protagonistNormalAttackChargeGain.specified) warnings.add("コンプリート選択が未指定のため通常ゲージ追加量は未確認（0として計算）");
  }
  if (deck.protagonist.job?.masterId === FIGHTER_ORIGIN_ID) warnings.add(FIGHTER_ORIGIN_UNRESOLVED);
  // The Web simulation will re-evaluate the same formula with its actual (possibly critical) rolls.
  const charges = events.flatMap(e => e.kind === "charge-attack" && e.damage ? [e] : []);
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
    const modifiers = {
      elementCode, superiorityPercent: elementalSuperiorityPercent(elementCode, request.calculation.enemy.elementCode),
      ...(artifactAmplificationPercent ? { artifactAmplificationPercent } : {}),
      damagePercent: skills.chainBurstDamage.effectivePercent + bonus,
      supplementalDamage: skills.supplementalDamage.effectiveAmount,
      capPercent: skills.chainBurstCap.effectivePercent + bonus,
    };
    const minimum = calculateChainBurst(charges.map(e => e.damage!.perHit.minimum), modifiers)!;
    const maximum = calculateChainBurst(charges.map(e => (e.criticalDamage ?? e.damage!).perHit.maximum), modifiers)!;
    warnings.add("チェインバーストは奥義本体の合計、先頭属性の相性、CB専用補正、標準減衰表を使った暫定値です。");
    return { modifiers, first, count: minimum.count, minimum: minimum.damage, maximum: maximum.damage };
  })();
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
  incomingFighterState = turn.endState.fighterOrigin;
  const turnEndHpDamage = resolveTurnEndHpDamage(deck, defeated);
  if (turnEndHpDamage.length) warnings.add("武器の毎ターンHP消費は最大HP比で切り捨て、バリアを先に消費。戦闘不能判定と端数は暫定です。");
  const protagonistCalculation = !assassin && !state.fighterOrigin?.abilities?.loadout.includes("beast-fang") && normals.length && turn.events.some((event) => event.kind === "normal" && event.actorPosition === 0)
    ? undefined : defeated.includes(0) ? undefined : calculateNormalAttackFromRequest(calculationFor({ fighterSpiritLevel: state.fighterOrigin?.level })).result;
  // An explicit burn observation is the final value. Do not add this turn's procs to it.
  if (levels.burn !== undefined && observed?.burn !== undefined) levels.burn = observed.burn;
  if (turn.endState.allyBuffs) state.allyBuffs = turn.endState.allyBuffs;
  const tracking = weaponPlan.tracking(levels.burn ?? observed?.burn);
  const lastMain = [...turn.events].reverse().find(e => e.actorPosition === 0 && "calculationPatch" in e);
  const martial = state.weaponCasts?.martialLevel ?? 0;
  const mantra = active("1558") && deck.protagonist.job?.masterId === "430301" && martial > 0 &&
    (request.mode === "normal" ? random() < martial / 10 : request.mode === "upside" || martial === 10);
  const weaponTurnEnd = endSkills.some(active) || mantra ? {
    ...(lastMain && "calculationPatch" in lastMain ? lastMain.calculationPatch : {}), turn: turn.turn, fighterSpiritLevel: turn.endState.fighterOrigin?.level,
    battleEffects: applyStats(state, 0, state.turn, debuffs.patch(
      lastMain && "calculationPatch" in lastMain ? lastMain.calculationPatch.battleEffects : request.calculation.battleEffects)),
    weaponSkillState: { ...weaponPlan.forActor(), ...levels, ...(mantra ? { ability: "mantra" as const } : {}) },
  } : undefined;
  if (levels.burn !== undefined) warnings.add("火傷は通常攻撃後に成功・持続と仮定。ターン末の明示値を優先します。");
  if (state.turn < (state.weaponCasts?.authorityUntil ?? 0)) warnings.add("雷神の威光はアビ与ダメージ上限3万を満額仮定し、冴手は各hit最終値の10%を切り捨てる暫定値です。");
  if (active("3017")) warnings.add("感電の基礎成功率は10000%と仮定。感電10到達時から天譴を加算し、10消費後の被ダメージUPは翌1Tと仮定。");
  if (active("538") && incomingReaction) addWeaponStacks(weaponPlan.stacks, "538", 1, turn.turn);
  if (tracking?.mutiny && incomingReaction && incomingReaction.hpLost > 0 && incomingReaction.hpAfter > 0)
    addWeaponStacks(weaponPlan.stacks, tracking.mutiny, 1, turn.turn);
  const incomingAttack = request.protagonistIncoming ? undefined : planIncomingAttack(deck, state, defeated,
    request.characters, weaponPlan.main, request.mode, request.reactionSettings, random, calculationFor({}).enemy,
    request.debuffSettings?.incomingChance, warnings, request.debuffedSlots,
    { protagonist: protagonistConfig, modifiers: request.calculation.modifiers, completion: resolution.protagonistDefenseCompletion },
    !!turn.enemyCtBeforeAction?.max && turn.enemyCtBeforeAction.current === turn.enemyCtBeforeAction.max,
    slot => stats(slot).defense);
  // An ally using a charge attack may still need a normal-hit profile for the counter.
  const slot = incomingAttack?.slot;
  const counterCalculation = slot && (((incomingAttack.chance || incomingAttack.earringDodge || incomingAttack.earringCounter) && !passiveSlots.includes(slot)) || state.allyBuffs?.[slot]?.["1062_3"]) &&
    !events.some(e => e.kind === "normal" && e.actorPosition === slot)
    ? calculateNormalAttackFromRequest(calculationFor({ attacker: { characterSlot: slot, currentHpPercent: 100 },
      battleEffects: { ...request.calculation.battleEffects, ...rhomphaiaEffects(turn.endState, slot, state.turn,
        request.calculation.enemy.maxHp, request.calculation.battleEffects) } })).result : undefined;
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
  if (state.assassin) endState.assassin = state.assassin;
  if (state.weaponDebuffs) endState.weaponDebuffs = state.weaponDebuffs;
  if (state.weaponCasts) endState.weaponCasts = state.weaponCasts;
  if (Object.keys(levels).length) endState.weaponLevels = levels;
  if (Object.keys(weaponPlan.stacks).length) endState.weaponStacks = weaponPlan.stacks;
  const crestHits = deck.characters.flatMap(actor => {
    const start = quirk(actor.slot)?.crestStart;
    if (actor.position !== "front" || defeated.includes(actor.slot) || getQuirk(actor) !== "crest" || !start || start > state.turn) return [];
    return crestPackets(actor, calculationFor, request.mode, random, state.turn - start, request.artifactConditions?.crestPlain);
  });
  return { schemaVersion: 1, ...(crestHits.length ? { crestPackets: crestHits } : {}),
    ...(overdrive ? { overdrive } : {}), verificationStatus: "下書き", modelVersion: plan.modelVersion, ...turn, endState, advancesTurn: true, events, protagonistCalculation,
    secondsPerTurn: request.secondsPerTurn,
    ...(assassin ? { assassin } : {}),
    ...(drainSlots.length ? { drainSlots } : {}),
    ...(fighterChargeModifier ? { fighterChargeModifier } : {}),
    ...(incomingAttack ? { incomingAttack } : {}), ...(counterCalculation ? { counterCalculation } : {}),
    ...(debuffs.defense ? { weaponDefense: debuffs.defense } : {}),
    ...(state.weaponCasts || state.weaponDebuffs || debuffs.defense ||
      deck.characters.some(c => c.position === "back" ? artifactValue(c, "sub_member_periodic_random_debuff") :
        artifactValue(c, "turn_end_chance_dispel_all") || artifactValue(c, "chance_advance_five_turns") ||
        artifactValue(c, "chance_to_keep_buff") || artifactValue(c, "knockout_party_random_buffs_once"))
      ? { mode: request.mode, nextElapsedSeconds: turn.endState.elapsedSeconds } : {}),
    ...(weaponTurnEnd ? { weaponTurnEnd } : {}),
    ...(tracking ? { weaponBattle: { ...tracking, mode: request.mode } } : {}),
    ...(artifactCleanses.length ? { artifactCleanses } : {}),
    ...(chainBurst ? { chainBurst } : {}),
    ...(request.debuffSettings?.immune ? { debuffImmune: true } : {}),
    ...(turnEndHpDamage.length ? { turnEndHpDamage } : {}),
    ...(passiveSlots.length || state.fighterOrigin?.abilities ? { damageCompleteness: "partial" as const } : {}),
    ...(incomingReaction ? { incomingReaction } : {}), warnings: [...warnings] };
}
