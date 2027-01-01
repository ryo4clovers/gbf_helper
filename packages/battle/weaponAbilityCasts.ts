import { validChips, availableManeuvers, companionAction, maneuvers, units } from "@gbf/calculator/protagonist/mechanic.js";
import { commandOptions, gearLimit, gearSlotAvailable, secretGear, secretGearWeapon } from "@gbf/calculator/protagonist/abilityCommands.js";
import { characterWeaponTraits } from "@gbf/calculator/character/characterCombatProfiles.js";
import { draw } from "@gbf/calculator/character/artifactActions.js";
import { countActiveBuffs, extendPartyBuffs } from "./weaponBuffs.js";
import { characterStatProfile } from "@gbf/calculator/character/characterCatalogView.js";
import { partyChargeGains } from "./partyCharge.js";
import { fireRounds } from "./bulletMagazine.js";
import { chargeGain, resolveWeaponAttackSequence } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { protagonistChargeLimit } from "./turnSpending.js";
import { drainEnemyCt } from "./enemyCt.js";
import { createSelectableJobCatalog } from "@gbf/calculator/catalog/jobCatalogView.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { companionWeapon } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { shortenWizardStandby } from "./manatura.js";
import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { BEAST_FANG_ATTENUATION } from "@gbf/calculator/damage/ability/beastFangDamage.js";
import { resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { mysticCast } from "@gbf/calculator/protagonist/mystic.js";
import { requiresAmmunition, fixedMainSkill, emblemMainSkill, forgedWeapon, ipetam, moraleCharge, bladeResonance, tempestCost, classFiveCompanion, classFiveMainSkill, ensembleCost, equippedWeaponAction, jobAbilityName, jobCategories, splittingSpirit, wizardInitialTurn } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { consumeFighterOriginGauge, FIGHTER_ORIGIN_ID } from "@gbf/calculator/protagonist/fighterOriginState.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { countWeaponAbilityHits } from "@gbf/calculator/weapon/weaponEventRules.js";
import { healAllWeapon, jobHealing } from "./jobHealing.js";
import { crestByElement, grantCrest, grantEcho, grantOath, grantPartyProtection } from "./weaponBuffs.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { bountyWeapon, rollBounty } from "./bounty.js";
import { debuffRoll, putDebuff, repeatingDebuffs, lightningKinds, songKinds, breakKinds, draftKinds, leadAttackKinds, rhythmKinds, type BattleMode } from "./battleDebuffs.js";
import { weaponAbilities } from "./weaponAutomaticAbilities.js";
import { damageProfiles, lines, ninja, lead, valkyrie, robin } from "./jobDamageProfiles.js";
import { activeStats, augmentMagia, battleScar, consumeFocus, gainDance, grantStats, jobGaugeBoost, shorted, spearAxeSource, spearAxeCount, trainedJobSkill, type DefenseBuffSettings } from "./statBuffs.js";

// Published frequencies are observations, not the game's actual selection weights.
function openingShot(plus: boolean, mode: BattleMode, random: () => number) {
  const pool = [
    { keys: ["arrowDA","arrowTA"], weight: 77 }, { keys: ["arrowBlind"], weight: 70 },
    { keys: ["arrowCharm"], weight: 28 }, { keys: ["arrowFear"], weight: 18 },
    { keys: ["arrowParalysis"], weight: 7 }, { keys: ["arrowResist"], weight: 20 },
  ] as const;
  const remaining = pool.slice(0, plus ? 6 : 5);
  const picks: (typeof pool)[number]["keys"][number][] = [];
  for (let n = 0; n < (plus ? 2 : 1); n++) {
    // The two multiattack reductions are a single draw.
    let i = 0;
    if (mode === "normal") {
      let roll = random() * remaining.reduce((sum, x) => sum + x.weight, 0);
      while (i < remaining.length - 1 && (roll -= remaining[i].weight) >= 0) i++;
    } else if (mode === "upside") i = n ? 0 : 4;
    picks.push(...remaining.splice(i, 1)[0].keys);
  }
  return picks;
}

type Trigger = NonNullable<NormalAttackCalculationRequest["weaponSkillState"]>["ability"];
const triggers: Partial<Record<string, Trigger>> = {
  "class4-monk:fixed:1": "ascetic-stance", "class4-chrysaor:fixed:1": "blade-swap",
  "203631": "tailoring", "203621": "safe-haven",
};


export function firstAbilityProc(input: NormalAttackCalculationRequest, state: BattleActionState) {
  const events = weaponAbilities({ ...input, weaponSkillState: { ...input.weaponSkillState, ability: "first" } }, "ability");
  if (events.length) {
    (state.weaponCasts ??= { readyOnTurn: {} }).authorityUntil = state.turn + 3;
    state.protagonistHitCount += 4;
  }
  return events;
}

// Shared by a direct cast and a normal-attack follow-up. Neither effect applies to its own hit.
export function berserkerFang(input: NormalAttackCalculationRequest, deck: DeckSnapshot, state: BattleActionState,
  debuffs: ReturnType<typeof import("./weaponDebuffs.js").planDebuffs>, warnings: Set<string>) {
  const name = "ビーストファング";
  const source = "2026-12-30〜31 風オールド・木人実測。ベルセルク手動7発で曲線を推定。減衰前と高火力で各手動2発・自動12発を照合。第3・第4ラインの超過分は手動・自動共通で5%・1%通過と推定。";
  const damage = calculateProfileDamage(input, "202071", {
    name, multiplier: 4, focusPercent: consumeFocus(state), characterId: undefined, element: "character", source, multiplierStatus: "下書き",
    attenuationObservation: source, attenuation: BEAST_FANG_ATTENUATION,
  }, 0, "weapon-ability", 1);
  for (const issue of damage.issues) warnings.add(issue);
  warnings.add("ビーストファングの片面攻防25%DOWN（180秒）は基礎成功率を各100%と仮定。上限50%UPは再付与で2Tに更新します。");
  const notes = [debuffs.applyJobDebuff("rainAttack", 100), debuffs.applyJobDebuff("armorDefenseII", 100),
    ...grantStats(state, deck, [], "202071", {}, warnings)];
  return { actorPosition: 0, name, hitCount: 1, damage, notes };
}

// One button press owns the cooldown and trigger dispatch. Repeated damage does not dispatch another use.
// Each successful attempt made at level 9 or higher can raise Surplus Bounty.
// The success check happens before the normal level cap.
export function countSurplus(casts: NonNullable<BattleActionState["weaponCasts"]>, level: number, successes: number) {
  const extra = successes - Math.max(0, 9 - level);
  if (extra > 0) casts.surplus = Math.min(10, (casts.surplus ?? 0) + extra);
}

export function castWeaponAbility(id: string, calculation: (afterBounty?: number) => NormalAttackCalculationRequest, deck: DeckSnapshot,
  state: BattleActionState, gauge: number, hp: number | undefined,
  debuffs: ReturnType<typeof import("./weaponDebuffs.js").planDebuffs>, warnings: Set<string>, defeated: number[], lineup: number[],
  mode: BattleMode, random: () => number, target?: number,
  settings: DefenseBuffSettings = {},
  withJobCritical: (input: NormalAttackCalculationRequest, element?: string) => NormalAttackCalculationRequest = input => input, command?: string, enemyBuffCount = 0) {
  const input = calculation();
  const config = parseCalculatorDeckConfig(input.deckConfig);
  const protagonist = config.protagonist;
  const main = config.weapons.find(w => w.position === "main");
  const emblemSkill = emblemMainSkill(protagonist.jobId, main?.weaponId);
  const fixedSkill = fixedMainSkill(protagonist.jobId, main?.weaponId);
  const originalSin = emblemSkill === "originalSin";
  const classSkill = classFiveMainSkill(protagonist.jobId, main?.weaponId);
  const awakenedSkill = main?.uncapLevel === 5 && main.level === 200 && (main.awakening?.level ?? 0) >= 15 ? classSkill : undefined;
  let action = equippedWeaponAction(id, protagonist, main);
  const job = createSelectableJobCatalog().jobs.find(j => j.jobId === protagonist.jobId)?.abilities;
  const entry = job && [...job.fixed, ...job.candidates].find(a => a.id === id);
  if (!action || !entry || (entry.minimumJobLevel ?? 1) > (protagonist.jobLevel ?? 1))
    throw new Error("未装備または未対応の主人公アビリティです");
  const { turn } = state;
  const casts = state.weaponCasts ??= { readyOnTurn: {} };
  if ((casts.abilityLock ?? 0) > turn) throw new Error("イノーミティー・アビリティ使用不可");
  const resonate = (action.actionId ?? id) === "ex1-sword-saint:fixed:2";
  const blade = resonate ? bladeResonance(config.weapons.find(w => w.position === "main")?.weaponId) : undefined;
  if (resonate && !blade) throw new Error("この武器の剣神共鳴は未対応です");
  if (blade) {
    if ((casts.bladeEnergy ?? 0) < blade.cost) throw new Error("剣気が不足しています");
    action = { ...action, cooldown: blade.cooldown, chargeReady: blade.effect === "charge" };
  }
  if (id === "ex2-the-glory:fixed:1" && (protagonist.masterLevel ?? 0) >= 30)
    action = { ...action, cooldown: 6 };
  const endingInsight = id === "202231" && activeStats(state, 0, turn).some(b => b.frame === "insight");
  const endingJet = id === "200691" && activeStats(state, 0, turn).some(b => b.frame === "jet");
  if (id === "200691" && !endingJet) action = { ...action, cooldown: 1 };
  const souls = (state.statBuffs ?? []).reduce((n, b) => b.frame === "feedback" && !defeated.includes(b.slot) ? n + b.amount : n, 0);
  const furyTier = souls === 12 ? 3 : souls >= 8 ? 2 : souls >= 4 ? 1 : 0;
  if (id === "200701" && !souls) throw new Error("魂の解放が必要です");
  const endColmillos = id === "200041" && activeStats(state, 0, turn).some(b => b.frame === "colmillos");
  const options = Object.hasOwn(commandOptions, id) ? commandOptions[id] : undefined;
  const gear = options === secretGear;
  const spell = id === "ex2-magic-warrior:fixed:1";
  const enhancedSpell = spell && (protagonist.masterLevel ?? 0) >= 30;
  const choice = options?.find(c => c.key === command);
  if ((options || command !== undefined) && !choice) throw new Error("対応する技を選択してください");
  if (choice) {
    action = { ...action, cooldown: action.cooldown - Number(enhancedSpell), damage: !!(choice.multiplier || choice.element),
      chargeCost: choice.cost, chargeReady: choice.name === "フレアセイバー", dispel: choice.key === "knife" };
    if (choice.key === "coat") action.phalanxCut = 50;
    if (choice.name === "アクアヒール") action.heal = { percent: 30, flat: 0, cap: 2500 };
    if (choice.name === "活殺") action.heal = { percent: 20, flat: 0, cap: 5000, self: true };
  }
  const companion = casts.companion;
  const arts = id === "ex1-mechanic:fixed:2";
  if (arts && !companion?.energy) throw new Error("コンパニオンの起動が必要です");
  const maneuver = companionAction(companion);
  const partAction = maneuvers[maneuver];
  if (arts && companion) {
    if (companion.energy < partAction.energy) throw new Error("EN" + partAction.energy + "必要");
    action = { ...action, cooldown: maneuver === "energy" ? 15 : 4, damage: maneuver === "attack",
      ...(maneuver === "protect" ? { phalanxCut: 50 as const } : {}) };
  }
  if (id === "204621" && casts.ranger) action = { ...action, initialTurn: casts.ranger.standby };
  if (casts.wizardBurst && action.initialTurn) action = { ...action, initialTurn: wizardInitialTurn(id, action.initialTurn, casts.wizardBurst) };
  if (id === "203541" && casts.boutStandby) action = { ...action, initialTurn: casts.boutStandby };
  if (turn < (action.initialTurn ?? 1)) throw new Error(entry.name + "は" + action.initialTurn + "ターン目から使用可能です");
  if (action.once && casts.readyOnTurn[id]) throw new Error(entry.name + "は再使用不可です");
  if ((casts.readyOnTurn[id] ?? 1) > turn) throw new Error("アビリティは再使用待ちです");
  if (turn < (casts.woolUntil ?? state.fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0)) throw new Error("ウールヴ中は使用できません");
  const ability = triggers[id] ?? (action.healing ? "healing" : action.dispel ? "dispel" : action.damage ? "damage" : undefined);
  const { weaponEvents, resolution } = resolveDamageCalculationRequest({ ...input, weaponSkillState: {
    ...input.weaponSkillState, phase: "ability", ability, charge: Math.min(gauge, 100), reusable: true,
  } });
  const proc = (skillId: string) => weaponEvents.find(e => e.skillId === skillId)?.values;
  const actionId = action.actionId ?? id;
  const whiteWall = emblemSkill === "pilgrimage" && main?.emblem === "天聖" && actionId === "752";
  const dual = spearAxeSource(state, deck, actionId);
  const mainKind = deck.weapons.find(w => w.position === "main")?.weaponKindCode;
  if (id === "202211" && mainKind !== "8") throw new Error("破魔ノ弦はメインに弓が必要です");
  if (id === "203401" && mainKind !== "3") throw new Error("アトラクト・エンミティはメインに槍が必要です");
  if (id === "203411" && mainKind !== "6") throw new Error("フィールドコマンダーはメインに銃が必要です");
  const specialty = (slot: number, ...kinds: string[]) => {
    if (!slot) return kinds.some(kind => deck.protagonist.job?.weaponKindCodes.includes(kind));
    const member = config.characters.find(c => c.slot === slot);
    if (!member) return false;
    const profile = characterStatProfile(member.characterId) ?? characterWeaponTraits(member.characterId);
    return kinds.some(kind => profile.weaponKinds.includes(kind));
  };
  const staffCount = id === "200811" ? Math.min(6, Number(!!specialty(0, "5")) +
    deck.characters.filter(c => characterWeaponTraits(c.masterId).weaponKinds.includes("5")).length) : 0;
  const companionBlade = id === "201661" && protagonist.jobId === "100401" ?
    deck.weapons.find(w => w.position === "grid" && w.slot === 2 && w.elementCode === deck.protagonist.elementCode &&
      ["1","4"].includes(w.weaponKindCode ?? ""))?.weaponKindCode : undefined;
  const swordAxe = companionBlade ? [mainKind, companionBlade] : classSkill === "norden" ? [mainKind] : [];
  const bounty = input.battleEffects?.enemyBountyLevel ?? 0;
  let bountyAfterRolls = bounty;
  const secondWeapon = deck.weapons.find(w => w.position === "grid" && w.slot === 2);
  const paired = secondWeapon?.elementCode === deck.protagonist.elementCode &&
    classFiveCompanion(protagonist.jobId, mainKind, secondWeapon?.weaponKindCode);
  const fiveSeal = id === "203443" && casts.realm === 2;
  if (id === "203443" && (casts.talismans ?? 0) < 7) throw new Error("霊符7枚が必要です");
  const od = input.battleEffects?.enemyInOverdrive;
  if (action.chargeCost && gauge < action.chargeCost) throw new Error(entry.name + "には奥義ゲージ" + action.chargeCost + "%以上が必要です");
  const chaos = protagonist.jobId === "150301";
  const vengeance = chaos && (protagonist.masterLevel ?? 0) >= 20 && jobCategories[actionId] === "弱体";

  const haste = vengeance ? 2 : chaos || protagonist.jobId === "150201" ? 1 : 0;
  const warlock = protagonist.jobId === "130301";
  const targeting = (protagonist.jobId === "170201" || protagonist.jobId === "170301") && actionId === "2080";
  const quickCast = warlock && jobCategories[actionId] === "ダメージ" && (protagonist.masterLevel ?? 0) >= 20;
  const warlockPlus = id === "class4-warlock:fixed:1" && (protagonist.masterLevel ?? 0) >= 30;
  const rescue = actionId === "3030" && ["120201","120301"].includes(protagonist.jobId ?? "");
  const maxFame = id === "class5-boogeyman:fixed:1" && casts.infamy === 5;
  const reduction = rescue || trainedJobSkill(actionId, protagonist.jobId) ? 2 :
    targeting || quickCast || (warlock && actionId === "160") ? 1 : haste;
  const conclusionPlus = id === "class4-elysian:fixed:1" && (protagonist.masterLevel ?? 0) >= 30;
  const magic = mysticCast(protagonist, casts.mystic, actionId, gauge, main?.weaponId);
  if ((actionId === "7300" || actionId === "7233") && forgedWeapon(main?.weaponId)?.family === "kapilavastu")
    warnings.add("カピラヴァストゥの宿命陣はゲージ8%ごとにMP1（四捨五入）、SSRの他心陣は消費HPの1.5%切り捨てと仮定。");
  if (magic?.issue) throw new Error(magic.issue);
  if (id === "201101") {
    if (!casts.cells) throw new Error("マシンセルが不足しています");
    casts.cells--;
  }
  const cooldown = action.cooldown === 0 || endColmillos ? 0 : Math.max(1, Number(proc("2589")?.cooldown ?? action.cooldown) - reduction - Number(emblemSkill === "tetra" && main?.emblem === "魔獄") - Number(activeStats(state,0,turn).some(b => b.frame === "trueHeir")) - Number(conclusionPlus) - Number(casts.infamy === 5) - Number(id === "class4-yamato:fixed:1" && (protagonist.masterLevel ?? 0) >= 30));
  if (id === "203541") {
    casts.bout = { expires: turn + 4, level: 0, damage: 0 };
    for (const key of Object.keys(casts.readyOnTurn)) {
      if (!equippedWeaponAction(key, protagonist, config.weapons.find(w => w.position === "main"))?.once) delete casts.readyOnTurn[key];
    }
    warnings.add("捔力節会の奥義倍率・減衰、優勢Lvの集計順と自動発動の順序は暫定です。");
  }
  if (id === "204621") {
    for (const key of Object.keys(casts.readyOnTurn)) if (!equippedWeaponAction(key, protagonist, main)?.once)
      delete casts.readyOnTurn[key];
  }
  casts.readyOnTurn[id] = turn + cooldown;
  const events: { kind: string; actorPosition: number; name: string; effect?: string; value?: number; chargeCost?: number; gaugeBySlot?: Record<number, number>; healingPercent?: number; hitCount?: number;
    grantsArtifactTaken?: boolean; hpCost?: number; healingFlat?: number; expiresOnTurn?: number; damage?: ReturnType<typeof calculateProfileDamage> | null; weaponSkillId?: string }[] = [];
  const effect = (name: string, type = "weapon-buff", value = 0) => events.push({ kind: "effect", actorPosition: 0, name, effect: type, value });
  const spendCharge = (name: string, chargeCost: number) => events.push({
    kind: "effect", actorPosition: 0, name, effect: "charge-ready", value: gauge - chargeCost, chargeCost,
  });
  if (id === "204621") effect("他のアビリティが再使用可能・以降毎ターン終了時に弱体アビリティが再使用可能（再使用不可を除く）");
  const apsaras = id === "class4-apsaras:fixed:1";
  const spears = apsaras ? spearAxeCount(deck) : 0;
  const dance = (slot: number) => activeStats(state, slot, turn).find(b => b.frame === "dance")?.amount ?? 0;
  const dancers = lineup.filter(s => !defeated.includes(s));
  const auxiliary = companionWeapon(deck);
  if ((id === "200521" || id === "200541" || id === "202951") && !auxiliary) throw new Error("第2枠に同属性の剣または刀が必要です");
  const repeat = spears >= 3 || (id === "203191" && casts.yashiori === 8) || (id === "200901" && activeStats(state, 0, turn).some(b => b.frame === "mounted" && b.amount >= 3)) || (id === "202601" && (casts.execution ?? 0) >= 7) || (id === "200561" && auxiliary) || (actionId === "203241" && dance(0) >= 7) ? 2 : Number(proc("1009")?.casts ?? 1);
  const phalanx = id === "class4-spartan:fixed:1";
  const plus = (protagonist.masterLevel ?? 0) >= 30;
  const burst = id === "class4-berserker:fixed:1";
  const sage = id === "class4-sage:fixed:1";
  const discharge = id === "203450" && casts.weaponCharge === 5;
  const name = arts ? partAction.name + "マニューバ" : discharge ? "アームズ・ディスチャージ" : fiveSeal ? "五行封印" : choice?.name ?? jobAbilityName(id, entry.name, protagonist.masterLevel, protagonist.jobLevel);
  function heal(rate: Parameters<typeof jobHealing>[3], cap: number, slot?: number, healAll = false) {
    const { healingPercent, healingFlat, healingCap } = jobHealing(deck, resolution.healing, state, rate, cap, healAll);
    events.push({ kind: "effect", actorPosition: slot ?? 0, name, effect: slot !== undefined ? "self-heal" : "party-heal",
      healingPercent, healingFlat, value: healingCap });
  }
  const wizard = id === "origin1-wizard-origin:fixed:1";
  const crestId = crestByElement[deck.protagonist.elementCode ?? ""];
  const beforeCrests = state.allyBuffs?.[0]?.[crestId]?.count ?? 0;
  if (id === "204230" && beforeCrests !== 10) throw new Error("自属性刻印10が必要です");
  if (id === "202941" && beforeCrests < 5) throw new Error("自属性刻印が5以上必要です");
  if (id === "204081" && state.mythicalLancerLevel < 5) throw new Error("神伝の槍手Lv5が必要です");
  if (requiresAmmunition(id) && !casts.ammo?.left) throw new Error("バレットが不足しています");
  effect(name + (action.once ? "・再使用不可" : "・再使用まで" + cooldown + "T"));
  if (["class1-grappler:fixed:1", "class2-kung-fu:fixed:1", "class3-ogre:fixed:1"].includes(id)) {
    casts.counter = { count: 3, expires: turn + 2, rank: id === "class3-ogre:fixed:1" ? 2 : 1 };
    effect(name + "・通常攻撃を回避して反撃（3回・2T）");
    warnings.add("カウンターは敵の単体通常攻撃に対応。攻撃UPは片面と推定。反撃倍率はクンフー2倍・オーガ3.5倍の実測候補で、グラップラーはクンフーから推定。");
  }
  if (magic) {
    casts.mystic = magic.next;
    if (magic.cost) spendCharge("MP変換・ゲージ消費" + magic.cost + "%", magic.cost);
    effect(name + "・MP" + magic.next.mp + (magic.next.active ? "（陣展開中）" : ""));

    if (id === "200081") {
      casts.readyOnTurn[magic.stance] = Math.max(casts.readyOnTurn[magic.stance] ?? turn, turn) + 3;
      for (const kind of ["tenebraeAttack","tenebraeDA","tenebraeTA","tenebraeResistance"] as const) effect(debuffs.applyJobDebuff(kind));
    }
  }
  if (id === "class5-king:fixed:1" || id === "class5-mariachi:fixed:1") {
    const second = deck.weapons.find(w => w.position === "grid" && w.slot === 2);
    const king = id === "class5-king:fixed:1";
    if (!second || second.elementCode !== deck.protagonist.elementCode ||
        !classFiveCompanion(protagonist.jobId, mainKind, second.weaponKindCode))
      throw new Error(king ? "同属性の短剣と銃をメインと第2枠に装備してください" : "同属性の楽器をメインと第2枠に装備してください");
    if (king) casts.banquetEnd = turn + 2;
    else warnings.add("ソンブレロ中は毎ターンFCゲージ＋20%、攻撃開始時にゲージ30%以上なら消費して全体強化します。");
  }
  if (id === "202141" && casts.yashiori !== 8) throw new Error("八塩折Lv8が必要です");
  if (["class4-yamato:fixed:1","203181","202141"].includes(id) && (!settings.omenRequirement || casts.interruptedTurn === turn))
    throw new Error("解除可能な予兆の数値条件を入力してください");
  if (id === "202091") {
    if (casts.bloodRage) delete casts.bloodRage;
    else {
      if ((input.protagonistCurrentHpPercent ?? 100) <= 25) throw new Error("HP25%超が必要です");
      casts.bloodRage = true;
    }
    effect(casts.bloodRage ? "狂戦の血・開始" : "狂戦の血・解除");
    warnings.add("狂戦の血は奥義後に現在HP25%を切り捨てて消費。攻撃大幅UPは次の通常攻撃に対応します。");
  }
  if (id === "202191") casts.crownLevel = 0;
  if (id === "202951") casts.xiphos = true;
  if (id === "203661") {
    if (!activeStats(state, 0, turn).some(b => b.frame === "pledge" && b.amount === 5)) throw new Error("宣誓Lv5が必要です");
    casts.combatShield = true;
    for (const key of Object.keys(casts.readyOnTurn)) if (key !== id) delete casts.readyOnTurn[key];
    events.push({ kind: "effect", actorPosition: 0, name, effect: "self-heal", healingPercent: 100, value: 9999999 });
    effect("コンバット・シールド・弱体全解除", "self-clear");
  }
  if (id === "203941") {
    if (casts.conversion) delete casts.conversion;
    else casts.conversion = true;
    effect("チャージ・コンバージョン" + (casts.conversion ? "開始" : "解除"));
  }
  if (id === "200131" && casts.ammo) {
    const rounds = fireRounds(casts.ammo, casts.ammo.left, turn);
    if (casts.ammo.left) effect("アムニッションベルト・残弾6に再装填");
    casts.blitzTurn = turn + 1;
    const gain = chargeGain(rounds * 15, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect(name + "・" + rounds + "発消費／ゲージ＋" + gain + "%", "charge-ready", Math.min(100, gauge + gain));
    warnings.add("ブリッツバーストは次ターン最初の攻撃1回に通常300%・奥義250%UPを仮採用。奥義の減衰は共通の攻撃大幅UP表で試算します。");
  }
  if (id === "202941") warnings.add("魔紋解放の弱点属性追撃は自属性追撃と共存。追撃専用のクリティカル抽選は本体と共通と仮定します。");
  if (id === "7110") {
    casts.bombTurn = turn + 5;
    effect("焙烙玉・5ターン後に発動");
  }
  if (id === "977" && originalSin && main?.emblem === "魔獄" && target !== undefined) {
    const value = partyChargeGains(deck, state, 30)[target];
    events.push({ kind: "effect", actorPosition: target, name: "奸雄の極み・奥義ゲージ＋" + value + "%", effect: "target-charge", value });
  }
  if (id === "202311") {
    casts.abilityLock = turn + 2;
    casts.nullifyElementTurn = turn;
    effect("敵の属性ダメージ無効・主人公アビリティ封印2T");
  }
  if (id === "203471") {
    if (!settings.omenRequirement) throw new Error("予兆の設定が必要です");
    warnings.add("レジメント・ウォールは予兆の数値条件入力時のみ有効。ターン終了時にFCゲージ100%。効果中は強化消去・短縮を無効化。");
  }
  if (id === "203461") {
    const all = activeStats(state, 0, turn).some(b => b.frame === "pledge" && b.amount === 5);
    for (let i = 0; i < (all ? 2 : 1); i++) {
      heal(20, 1500, all ? undefined : 0);
      effect(name + "・弱体1つ解除", all ? "party-clear" : "cleanse-one");
    }
    warnings.add("アトラクト・シャウトは回復率20%と仮定。宣誓Lv5では弱体解除も2回とする暫定処理です。");
  }
  if (id === "202561") effect(name + "・味方全体の現在HP40%消費", "molon-cost");
  if (id === "202391" || id === "202561") {
    events.push({ kind: "effect", actorPosition: 0, name, effect: "party-shield",
      value: id === "202391" ? 10000 : 3000, expiresOnTurn: Number.MAX_SAFE_INTEGER });
    if (id === "202391") warnings.add("カテドラルは主人公の有利対象の属性に変換し20%軽減。HPが減ったターンを1回と仮定。効果中は強化消去・短縮を無効化。");
  }
  if (id === "203181" && casts.yashiori === 8) casts.recastCharge = true;
  if (id === "203191") warnings.add("天十握剣は累積10%・最大30%を180秒と仮定。");
  if (id === "1530") {
    effect(debuffs.applyJobDebuff("steadyAim"));
    effect(name + "・奥義ゲージ＋20%", "charge-ready", Math.min(100, gauge + chargeGain(20, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn))));
  }
  if (id === "202481") {
    if (!casts.circles?.every(n => n > 0)) throw new Error("全属性の魔法陣が各1つ必要です");
    casts.circles = casts.circles.map(n => n - 1);
  }
  if (id === "class5-sumahihito:fixed:1") {
    casts.counter = { count: 3, expires: turn + 2, rank: "sumo" };
    effect("不知火の構え・弱体無効1回", "veil");
    if (awakenedSkill === "sumo") grant("sumo-awakened");
    warnings.add("不知火の構えは実HPが減った時に残回数分をまとめて反撃。取組中は専用の技に切り替わります。");
  }
  if (id === "class5-onmyoji:fixed:1") {
    if ((casts.talismans ?? 0) < 5) throw new Error("霊符5枚が必要です");
    casts.talismans! -= 5;
    effect("霊符5枚消費・残り" + casts.talismans + "枚");
    warnings.add("霊符の陣は与ダメージ加算10万と追加攻撃の減衰が暫定。属性防御DOWNは同属性の累積枠。チェイン時は主人公の有利属性の攻撃だけを30%カットする仮定です。");
  }
  if (id === "ex1-dancer:fixed:1" && forgedWeapon(main?.weaponId)?.family !== "arabesque") {
    casts.salsa = Math.min(10, (casts.salsa ?? 0) + 1);
    effect("最大HP10%減少（累積）", "salsa", casts.salsa);
    warnings.add("サルサは初期最大HPの10%ずつ減算し、残HPを新たな最大値までに制限する暫定計算です。");
  }
  if (actionId === "201021") {
    if (dancers.some(slot => dance(slot) < 10)) throw new Error("生存中の前衛全員の舞踏Lv10が必要です");
    state.statBuffs = state.statBuffs?.filter(b => b.frame !== "dance" || !dancers.includes(b.slot));
  }
  if (actionId === "7243") {
    delete casts.readyOnTurn["ex1-assassin:fixed:1"];
    delete casts.readyOnTurn["ex2-tormentor:fixed:1"];
    effect("秘器アビリティが再使用可能");
  }
  if (actionId === "200201") {
    casts.counter = { count: 2, expires: turn + 2, rank: "kengo" };
    effect("大鷲返し・5倍反撃2回（2T）");
    warnings.add("大鷲返しは単体通常攻撃を回避し、特殊技は実HPが減った打数まで反撃します（暫定）。");
  }
  if (actionId === "201751" && classSkill === "ravdos") grant("ravdos-pneuma");
  if (actionId === "201741") {
    casts.therapy = classSkill === "ravdos" ? 3 : 2;
    if (classSkill === "ravdos") grant("ravdos-veil");
    effect("弱体無効1回・セラプティク・スタンス" + casts.therapy + "回", "party-veil");
  }
  if (actionId === "200161" && target !== undefined) {
    const value = partyChargeGains(deck, state, 40)[target];
    events.push({ kind: "effect", actorPosition: target, name: name + "・ゲージ＋" + value + "%", effect: "target-charge", value });
  }
  if (id === "203041" && (casts.martialLevel ?? 0) < 5) throw new Error("武芸Lv5以上が必要です");
  if (id === "203041") warnings.add("孜孜忽忽の敵対心＋20、回復割合10%は暫定値です。被ダメージカウンターは敵1行動につき1回。修験の構えとの併用時は構えの反撃を優先する仮定です。");
  if (id === "203031") warnings.add("回生の極意の通常攻撃後ダメージは2倍×4、瀕死の判定はターン終了時のHP25%未満と仮定します。");
  if (id === "390") {
    if (casts.counter && casts.counter.expires > turn) {
      casts.counter.count += 2;
      effect("一字構え・反撃回数＋2");
    }
    warnings.add("一字構えの敵対心は＋20と仮定します。");
  }
  if (id === "203531") {
    const cost = tempestCost(main?.weaponId);
    if ((input.protagonistCurrentHpPercent ?? 100) <= cost) throw new Error("風雲之志のHPが不足しています");
    effect("風雲之志・最大HPの" + cost + "%消費", "tempest-cost", cost);
    if (classSkill === "sumo") grant("sumo-tempest");
  }
  if (id === "6131") warnings.add("テンションは初回Lv1〜4の等確率を仮定。2回目以降は1ずつ上昇します。");
  if (id === "class4-wrestler:fixed:1") {
    casts.counter = { count: 3, expires: turn + 2, rank: "wrestler" };
    effect(name + "・被ダメージ時に3.5倍反撃（3回・2T）");
    warnings.add("ナイフハンド・ストライクは通常攻撃・特殊技による実HP減少に反撃。逆境は行動前HPで30〜90%を直線補間し、反撃にも同じ値を使う暫定計算です。");
  }
  if (id === "1143" || id === "1148") {
    const field = id === "1143" ? "chaosUntil" : "twilightUntil";
    const now = state.elapsedSeconds ?? 0;
    if ((casts[field] ?? 0) > now) throw new Error("同じフィールドは展開中に延長できません");
    casts[field] = now + 180;
    effect(name + "・180秒");
  }
  if (id === "201641") {
    extendPartyBuffs(state,turn);
    effect("ヨムスボルグ・既存の強化を1T延長", "extend-shields");
    if (classSkill === "norden") grant("joms-flurry");
    for (const key of draw(["joms-charge","joms-cap","joms-element","joms-ability","joms-multi","joms-accuracy","shield"], 2, mode, random)) {
      if (key === "shield") events.push({ kind: "effect", actorPosition: 0, effect: "party-shield", value: 2000,
        name: "味方全体にバリア2000", expiresOnTurn: turn + 3 });
      else grant(key);
    }
    warnings.add("ヨムスボルグの奥義上限は15%を仮定。延長はステータス強化と武器強化の一部、上限1回は通常攻撃または奥義1行動で消費します。");
  }
  if (id === "200461" && target) {
    const hasHype = activeStats(state,target,turn).some(b => b.frame === "hype");
    const level = hasHype || mode === "downside" ? 1 : mode === "upside" ? 4 : Math.floor(random()*4) + 1;
    grant("mad-" + level);
    effect("マッドバイタリティ・最大HP減少", "mad-hp", target);
    warnings.add("テンション初回は等確率、反撃は通常攻撃・特殊技で実際にHPが減った打数を対象とします。");
  }
  if (id === "202701") warnings.add("トランセンドは奥義対応キャラのみ再発動。ターン末は現在の最大HPの10%切り上げ、上限1,000を仮定します。");
  if (id === "202491") {
    if (casts.tagStart) {
      delete casts.tagStart;
      delete casts.readyOnTurn[id];
      state.statBuffs = state.statBuffs?.filter(b => b.frame !== "tag");
      effect("タッグ解散");
    } else {
      const partner = dancers[dancers.indexOf(0) + 1];
      if (!partner) throw new Error("タッグを組む前衛が必要です");
      casts.tagStart = turn;
      for (const slot of [0,partner]) grantStats(state,deck,defeated,"tag-start",settings,warnings,undefined,slot);
      effect("前衛" + partner + "とタッグ結成");
    }
  }
  if (id === "202341") {
    if (casts.harmonyTurn) {
      delete casts.harmonyTurn;
      state.statBuffs = state.statBuffs?.filter(b => b.frame !== "diatonic");
      effect("ダイアトニック解除");
    } else {
      casts.harmonyTurn = turn;
      grant("harmony-start");
      warnings.add("ダイアトニックの被ダメージ減少は4000、抽選は重複なしの等確率を仮定します。");
    }
  }
  if (id === "202361") warnings.add("アッチェレランドの6hitは各1倍、上限約15万を仮定します。");
  if (id === "200121") {
    casts.counter = { count: 2, expires: turn + 2, rank: "sword" };
    warnings.add("斬釘截鉄の反撃倍率は2倍、敵対心は＋200と仮定。通常攻撃・特殊技で実HPが減った打数まで反撃します。");
  }
  if (id === "202411" || id === "202441") {
    const cost = id === "202411" ? 8 : 15;
    if ((casts.bladeEnergy ?? 0) < cost) throw new Error("剣気が" + cost + "必要です");
    if (id === "202411" && (target === undefined || !specialty(target,"1","10")))
      throw new Error("剣または刀得意の味方を選択してください");
    casts.bladeEnergy = (casts.bladeEnergy ?? 0) - cost;
    effect("剣気" + cost + "消費・残り" + casts.bladeEnergy);
    if (id === "202441") for (const slot of dancers.filter(slot => specialty(slot,"1","10")))
      for (const note of grantStats(state, deck, defeated, "glory-strike", settings, warnings, undefined, slot)) effect(note);
  }
  if (id === "202891" && activeStats(state, 0, turn).some(b => b.frame === "arcane")) throw new Error("魔術結界を展開中です");
  if (id === "202381") warnings.add("ブランシュラパンは自動復活時に1度強化。ヘヴンリィコールではHP全回復。武器による自動復活での強化と追加ダメージは暫定です。");
  if (id === "200181") {
    if (!companion?.energy) throw new Error("コンパニオンの起動が必要です");
    const gain = Math.min(10 + companion.tankChips - companion.energy, Math.floor((hp ?? 0) / 1000));
    if (gain <= 0) throw new Error("空き容量とHP1000以上が必要です");
    companion.energy += gain;
    events.push({ kind: "effect", actorPosition: 0, effect: "charge-ready", value: gauge, hpCost: gain * 500,
      name: name + "・HP" + gain * 500 + "消費、エネルギー＋" + gain });
    warnings.add("アクチュエーションは500HP単位、不足分までの支払いと仮定します。");
  }
  if (id === "202991") effect("前衛の奥義ゲージを各30%消費", "spend-allies", 30);
  if (id === "203021") {
    const band = [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]
      .filter(slot => !defeated.includes(slot) && specialty(slot,"9"));
    if (band.length < 2) throw new Error("前衛に楽器得意の仲間が必要です");
    for (const slot of band)
      for (const note of grantStats(state, deck, defeated, "ties-" + band.length, settings, warnings, undefined, slot)) effect(note);
  }
  if (id === "ex1-drum-master:fixed:1" && forgedWeapon(main?.weaponId)?.family === "soulDrum")
    effect("極点・奥義ゲージ＋20%", "charge-ready", Math.min(protagonistChargeLimit(protagonist.jobId), gauge + chargeGain(20,
      resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn))));
  if (id === "201051") {
    casts.ballroomUntil = turn + 6;
    effect("ボールルーム・敵味方DA50%・TA30%UP・味方追撃10%（6T）");
  }
  if (actionId === "7233") {
    if (hp === undefined) throw new Error("他心陣の計算には主人公の最大HPが必要です");
    const result = splittingSpirit(hp, gauge, main?.weaponId, shorted(state,0,turn));
    if (result.issue) throw new Error(name + "・" + result.issue);
    events.push({ kind: "effect", actorPosition: 0, effect: "charge-ready", hpCost: result.hpCost, value: result.charge,
      name: `${name}・HPを${result.hpCost}消費、奥義ゲージ${gauge}%→${result.charge}%` });
  }
  if (action.chargeReady) effect(name + "・即座に奥義発動可能", "charge-ready", Math.max(100, gauge));
  function spendCircle(element?: number) {
    if (!element || !casts.circles?.[element-1]) return false;
    const i = element-1;
    const before = casts.circles[i]--;
    effect("火水土風"[i] + "の魔法陣 " + before + "→" + casts.circles[i]);
    return true;
  }
  function grant(key: string) {
    const buffsBeforeCast = key === "222" ? input.battleEffects?.buffCount ?? countActiveBuffs(state, {slot: 0}, turn) : 0;
    for (const note of grantStats(state, deck, defeated, key, settings, warnings, undefined, target, buffsBeforeCast)) effect(note);
  }
  if (id === "ex1-sword-saint:fixed:1" || id === "ex2-the-glory:fixed:1" || actionId === "ex1-sword-saint:fixed:3") {
    const bonusId = protagonist.jobId === "230201" ? "25" : "82";
    let cap = 15 + (protagonist.otherLimitBonusLevels?.[bonusId] ?? 0);
    for (const {weaponId, position} of config.weapons) {
      // アシュケロン（レプリカを除く）はサブでも半量、リディルはメイン限定。
      if (/^1040006[2-9]00$/.test(weaponId)) cap += position === "main" ? 2 : 1;
      if (position === "main" && /^1040014[4-9]00$/.test(weaponId)) cap += 2;
    }
    casts.bladeEnergyCap = casts.bladeEnergy = cap;
    effect("剣気" + cap + "・全回復");
    warnings.add("剣気の上限は" + cap + "、通常攻撃・奥義1行動につき1消費。固有の解放効果はウシュムガルの連撃強化のみ。防御効果はウシュムガルとタンザナイトブレイドのみ暫定対応です。");
  }
  if (blade) {
    casts.bladeEnergy = (casts.bladeEnergy ?? 0) - blade.cost;
    grant(blade.effect);
    effect("剣神共鳴・残り剣気" + casts.bladeEnergy);
  }
  if (endColmillos) {
    state.statBuffs = state.statBuffs?.filter(b => b.frame !== "colmillos");
    effect("コルミロス解除");
  }
  if (actionId === "ex1-gunslinger:fixed:3" && casts.ammo) {
    casts.ammo.left = 6;
    effect("リロード・残弾6");
  }
  if (id === "202591" && casts.ammo) {
    casts.ammo.beltUntil = turn + 3;
    // The reload triggers only on spending the last round while the belt is active.
    effect("効果中に撃ち切ると自動リロード・3T");
  }
  if (id === "202761") {
    if (casts.bowLevel !== 7) throw new Error("義弓Lv7が必要です");
    casts.bowLevel = 0;
  }
  if (id === "202451") {
    casts.swellTurn = turn;
    effect("スウェルマジック・魔法陣の属性に応じて強化");
    warnings.add("スウェルマジックの風属性魔法陣は独立した弱点属性追撃20%。クリティカル抽選は本体と共通と仮定します。");
  }
  if (id === "203091") {
    effect(debuffs.applyJobDebuff("homing"));
    casts.homingTurn = turn;
    warnings.add("ホーミングマークは3ターン目から3Tごと、敵現在HPの1%を1hit上限222,222と仮定。耐性DOWNは他の累積枠と共有します。");
  }
  if (id === "203891" && choice) {
    const cost = ensembleCost(config.weapons.find(w => w.position === "main")?.weaponId);
    if ((casts.arpa ?? 0) < cost) throw new Error("アルパが" + cost + "必要です");
    casts.arpa = (casts.arpa ?? 0) - cost;
    for (const slot of dancers.filter(Boolean)) {
      if (choice.key === "英傑") events.push({ kind:"effect", actorPosition:slot, effect:"charge-ready", name:"英傑・即座に奥義発動可能", value:100 });
      for (const note of grantStats(state,deck,defeated,choice.key,settings,warnings,undefined,slot)) effect(note);
    }
  } else if (id === "7500" && choice) {
    const cost = Number(choice.key);
    if ((casts.rupies ?? 0) + cost > 100000) throw new Error("戦闘内の累計上限は10万ルピです");
    casts.rupies = (casts.rupies ?? 0) + cost;
    state.protagonistHitCount++;
    const factor = mode === "downside" ? 0 : mode === "upside" ? 1 : random();
    effect("ルピフリップ・仮想" + cost + "ルピ消費", "rupies", cost + Math.floor(factor * bounty * cost));
    warnings.add("実際のルピは消費しません。トレハンLvによる無属性ダメージの増加は資料差があり、1～1＋Lv倍の一様分布を仮定します。");
  } else if (id === "202801" && choice && (choice.key === "拡散" || choice.key === "重撃" || choice.key === "病魔")) {
    casts.arrowType = choice.key;
    effect("秘伝の矢・" + choice.key);
    warnings.add("重撃はDA・TA各−50%と仮定。病魔の追加弱体は5種を等確率、基礎成功率100%と仮定。下振れは攻撃DOWN、上振れは喪失。");
  } else if (id === "202471" && choice?.circles) {
    const circles = casts.circles;
    if (!circles || choice.circles.some(i => circles[i] < 2)) throw new Error("選択した2属性の魔法陣が各2つ必要です");
    for (const i of choice.circles) circles[i] -= 2;
    if (choice.key === "火・水") {
      for (let i = 0; i < 2; i++) effect("サークル・コーレス・強化1つ無効化", "dispel");
      heal(20, 2000);
      effect("弱体2T短縮", "party-debuff-shorten", 2);
    } else if (choice.key === "土・風") {
      effect("弱体無効1回", "party-veil");
      grant("circleGuard");
    } else grant("circleLight");
    warnings.add("サークル・コーレスの回復率・ダメージ上限と通常増幅は暫定値です。");
  } else if (choice?.maximum) {
    const spent = casts.gearSpent ??= {};
    if (!gearSlotAvailable(spent, choice.key)) throw new Error("使用できる秘器は1戦につき8種類までです");
    const maximum = gearLimit(choice.maximum, main?.weaponId);
    const miser = forgedWeapon(main?.weaponId)?.family === "misericorde";
    if ((spent[choice.key] ?? 0) >= maximum) throw new Error(name + "の残数がありません");
    casts.gearUses = (casts.gearUses ?? Object.values(spent).reduce((n, used) => n + used, 0)) + 1;
    const mastery = id === "ex2-tormentor:fixed:1" && protagonist.jobId === "260301" && (protagonist.masterLevel ?? 0) >= 30 &&
      (mode === "upside" || (mode === "normal" && random() < 0.3));
    const conserve = mastery || (miser && debuffRoll(mode, 5, random));
    spent[choice.key] = (spent[choice.key] ?? 0) + Number(!conserve);
    if (conserve) effect("秘器の消費なし");
    if (miser) warnings.add("ミセリコルデの秘器消費なしは5%を仮採用。ML30の判定と独立と仮定します。");
    effect(name + "・残り" + (maximum - spent[choice.key]) + "回");
    if (protagonist.jobId === "260301") {
      casts.execution = Math.min(10, (casts.execution ?? 0) + 1);
      effect("執行Lv" + casts.execution);
    }
    if (choice.key === "slow") {
      const ct = state.enemyCt;
      if (!ct?.current) effect(ct ? "スロウ・敵CT0" : "スロウ・敵CT不明");
      else if (debuffs.slowLands() && drainEnemyCt(ct)) effect("スロウ成功・敵CT−1");
      else effect("スロウ失敗");
    } else if (choice.key === "paralysisNeedle" || choice.key === "sleepNeedle" || choice.key === "stoneNeedle") {
      effect(debuffs.applyJobDebuff(choice.key === "stoneNeedle" ? "stone" : choice.key === "sleepNeedle" ? "sleep" : "needleParalysis"));
      warnings.add("針の基礎成功率は100%と仮定。石化と睡眠のダメージ増加は高い側を適用します。");
    } else if (choice.key === "autophagon") {
      for (const kind of ["autoAttack","autoDefense","autoDA","autoTA","autophagon"] as const)
        effect(debuffs.applyJobDebuff(kind));
      warnings.add("自壊因子の攻防・連撃低下も基礎成功率200%と仮定。");
    } else if (choice.key === "stimulant" || choice.key === "sedative" || choice.key === "blowgun") {
      if (choice.key === "stimulant") effect("興奮剤・通常時にモードゲージ上昇（暫定）", "raise-mode", 20);
      else if (choice.key === "sedative") effect("鎮静剤・ブレイク延長（暫定）", "sedative", 60);
      else effect("ブローガン・OD残量20%減少（暫定）", "reduce-mode");
      warnings.add("モードゲージ変化量・ブレイク延長は暫定値。ダメージによるブレイク解除の延長は未計算です。");
    } else if (choice.key === "agastia") {
      effect("帝骸結晶・現在HPの10%を5回、強化効果を最大5つ無効化", "agastia");
      warnings.add("帝骸結晶は1hitごとに敵の残りHPを参照する仮定です。");
    } else if (choice.key === "extinction") {
      grant(choice.key);
      warnings.add("滅尽の覇気は防御100%・TA50%・弱体耐性100%を仮採用。防御50%とする資料もあります。");
    } else if (choice.key === "medicine" || choice.key === "medicineAll") {
      heal(30, 2000, choice.key === "medicine" ? target : undefined);
    } else if (choice.key === "nightcoat") {
      events.push({kind:"effect", actorPosition:0, name, effect:"party-shield", value:1500, expiresOnTurn:Number.MAX_SAFE_INTEGER});
    } else if (choice.key === "leiomano") effect("レイオマノ・現在HPの5%", "leiomano");
    else if (choice.key === "adrenal") effect("アドレナル・ゲージ＋100%", "target-charge", chargeGain(100,resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state,turn)));
    else if (choice.key === "refrain") {
      casts.recastCharge = true;
      effect("リフレイン・奥義再発動1回");
    } else grant(choice.key);
    warnings.add("秘器は戦闘内の回数制限のみ適用。8種類を初回使用順に登録。実際の在庫は変化しません。");
  } else if (choice) {
    grant(name);
    if (name === "蛍火" || name === "クリアソル") effect(name + "・弱体1つ回復", "party-clear");
    if (name === "活殺") effect(name + "・弱体全回復", "self-clear");
    if (name === "哀車") effect("ODゲージ減少（暫定）", "reduce-mode");
    if (name === "千鳥") {
      effect(debuffs.applyJobDebuff("chidoriDA"));
      effect(debuffs.applyJobDebuff("chidoriTA"));
    }
    if (name === "エレメンタルブレイク") effect(debuffs.applyJobDebuff(breakKinds[Number(deck.protagonist.elementCode) - 1]));
    if (name === "ハイドラフト")
      effect(debuffs.applyJobDebuff(draftKinds[[1,2,3,0,5,4][Number(deck.protagonist.elementCode)-1]]));
    if (spell && !choice.element && spendCircle(choice.consumeCircle))
      grant(choice.consumeCircle === 1 ? "flare-critical" : "gust-uplift");
    if (enhancedSpell && !action.chargeReady) effect("ゲージ＋30%", "charge-ready", Math.min(100, gauge + 30));
    warnings.add(spell ? "魔法の段階別減衰・回復率、ガードとクリティカルの発動率50%、命中率DOWN30%は仮定。アイスソードは主人公の有利対象の属性に変換し20%軽減と仮定。" :
      "忍術の減衰・命中率、始計の発動率50%・倍率50%、千鳥の連撃率各50%DOWNは仮定です。");
  }
  if (id === "200651") {
    const uses = casts.gearUses ?? Object.values(casts.gearSpent ?? {}).reduce((n, used) => n + used, 0);
    effect("秘器使用" + uses + "回・牢問" + (debuffs.wire(uses) ? "成功" : "失敗"));
    warnings.add("牢問の割合は最大HPの5%、行動阻害率は30%を仮定。上限は付与時の秘器使用回数で決定します。");
  }
  if (id === "202621") effect(debuffs.applyJobDebuff("sliceAccuracy"));
  if (id === "200641") {
    if (casts.execution !== 10) throw new Error(protagonist.jobId === "260201"
      ? "執行Lv10が必要です（トーメンターで獲得）" : "執行Lv10が必要です");
    casts.execution = 0;
    const spent = casts.gearSpent ??= {};
    for (const item of secretGear) if (spent[item.key]) spent[item.key]--;
    effect("執行Lvを10消費・各秘器を1回復");
  }
  if (id === "200431") {
    const key = "ex2-magic-warrior:fixed:1";
    const shorter = Math.min(2, Math.max(0, (casts.readyOnTurn[key] ?? turn) - turn));
    if (shorter) casts.readyOnTurn[key] -= shorter;
    const added = casts.circles?.flatMap((n,i) => n === 1 ? ["火水土風光闇"[i]] : []) ?? [];
    if (added.length) casts.circles = casts.circles?.map(n => n ? 2 : 0);
    const note = added.length ? added.join("・") + "の魔法陣を各1追加" :
      casts.circles?.some(Boolean) ? "付与済みの魔法陣は上限" : "魔法陣なし";
    effect(note + (shorter ? "・エレメンタルキャストを" + shorter + "T短縮" : "・短縮対象なし"));
  }
  if (magic?.penalty) grant("stance-end");
  if (id === "class4-shieldsworn:fixed:1") {
    casts.valor = { turn, undying: plus, counters: 6, ...(casts.combatShield ? { enhanced: true as const } : {}) };
    delete casts.combatShield;
    effect("攻撃行動なし・全体かばう・防御10倍UP・反撃6回" + (plus ? "・不死身1回" : ""));
    warnings.add("シールド・オブ・ヴァラーは防御＋1000%、反撃2倍、ターン末の減衰と被ダメージUP30%を暫定採用。盾別効果は未反映です。");
  }
  if (id === "202251") events.push({ kind: "effect", actorPosition: 0, name: "オクルス・フェーリス・バリア5000",
    effect: "party-shield", value: 5000, expiresOnTurn: Number.MAX_SAFE_INTEGER });
  if (id === "200681") {
    casts.moshUntil = turn + 5;
    effect("モッシュ・5T");
  }
  if (endingInsight) {
    state.statBuffs = state.statBuffs?.filter(b => b.frame !== "insight");
    effect("達眼解除");
  }
  if (endingJet) {
    state.statBuffs = state.statBuffs?.filter(b => b.frame !== "jet");
    effect("ジェット・トゥ・ジェット解除");
  }
  if (id === "200861") effect("落葉焚き・専用バリア4000", "leaf-shield", 4000);
  if (id === "200861" && fixedSkill === "ripVanWinkle") {
    for (const slot of dancers) if (slot) events.push({ kind: "effect", actorPosition: slot,
      name: "落葉焚き・バリア2500", effect: "self-shield", value: 2500 });
  }
  if (id === "202841") {
    casts.melody = Math.min(3, (casts.melody ?? 0) + 1);
    if (casts.melody === 3) {
      for (const slot of [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]) {
        if (defeated.includes(slot)) continue;
        const buffs = (state.allyBuffs ??= {})[slot] ??= {};
        buffs["6107"] = { count: 1, expiresOnTurn: Math.max(turn + 1, buffs["6107"]?.expiresOnTurn ?? 0) };
      }
      effect("緑の旋律・味方全体に再攻撃（1T）");
    }
  }
  if (id === "class4-lumberjack:fixed:1") {
    casts.song = { count: 0, expires: turn + (plus ? 4 : 3) };
    effect("木こりのうた・" + (plus ? 4 : 3) + "T");
    warnings.add("木こりのうたの強化版は発動率未確認。指定時は効果ごとに判定し、未指定時は上振れのみ強化版。歌自体と自動発動は回数に含めず、追加攻撃の減衰と回復補正は暫定です。");
  }
  if (id === "class4-relic-buster:fixed:1") {
    effect(augmentMagia(state, turn, mainKind === "1", plus, input.protagonistCurrentHpPercent ?? 100));
    warnings.add("オーグメント・マギアは回復前HPで判定し、基礎回復20%・上限2,000を仮定。ML20以降の自動発動は単発のHP減少25%以上で判定します。");
  }
  if (actionId === "201001") {
    for (const key of Object.keys(casts.readyOnTurn)) if (key !== id) delete casts.readyOnTurn[key];
    const gain = chargeGain(50, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect("他のアビリティが再使用可能・ゲージ＋" + gain + "%", "charge-ready", Math.min(100,gauge + gain));
  }
  if (actionId === "7010") effect(name + "・自分の解除可能な弱体を全回復", "self-clear");
  if (actionId === "201631") {
    const gain = chargeGain(100, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect(name + "・奥義ゲージ＋" + gain + "%", "charge-ready", Math.min(100, gauge + gain));
    if (classSkill === "norden") {
      casts.recastCharge = true;
      effect("豪傑の極み・ヴィンランド4T、奥義再発動1回");
    }
  }
  if (burst && plus) {
    casts.burstCharge = true;
    effect("奥義ダメージ20%・上限10%UP（1回・暫定）");
    warnings.add("ウェポンバーストIII＋の奥義性能は資料間で異なるため、奥義ダメージ20%・上限10%と仮定します。");
  }
  if (id === "200511") {
    grantPartyProtection(state, deck, defeated, auxiliary ? "crossBlock" : "cross");
    effect("全体40%カット" + (auxiliary ? "・自分にブロック60%" : "") + "（1T）");
  }
  if (action.phalanxCut) {
    grantPartyProtection(state, deck, defeated, action.phalanxCut === 50 ? "phalanx50" : "phalanx");
    effect("味方全体に全属性カット" + action.phalanxCut + "%（1T）");
    if (id === "class3-holy-saber:fixed:1") warnings.add("イージスブーンは単独参戦として主人公の別枠攻撃10%UP（1T）で試算します。");
  }
  if (actionId === "3030" && target) {
    const healingPercent = Math.min(100, (100 + resolution.healing.amountPercent + (rescue ? 100 : 0)) / 4);
    events.push({ kind: "effect", actorPosition: 0, name, effect: "revive", value: target, healingPercent });
    state.defeatedPositions = defeated.filter(slot => slot !== target);
    warnings.add("リヴァイヴは最大HPの25%に回復力とビショップ・セージの100%を加算補正し切り上げます。セージ2例で照合、他条件は暫定です。");
  }
  if (action.heal) {
    const healAll = sage || ["class1-priest:fixed:1","class2-cleric:fixed:1","class3-bishop:fixed:1"].includes(id);
    const weapon = healAll && healAllWeapon(deck);
    const medic = actionId === "3120" && emblemSkill === "syringe" && main?.emblem === "英勇";
    heal(action.heal, sage && plus ? 5000 : medic ? 2000 : action.heal.cap, action.heal.self ? 0 : undefined, healAll);
    if (weapon && weapon !== "pilgrimage")
      warnings.add("ニルヴァーナによるヒールオール系の基礎上限＋500は公開資料に基づく暫定値です。");
    if (weapon && weapon !== "replica") {
      warnings.add("武器の自動復活は消去可・HP25%に回復力と蘇生補正を加算しゲージ維持と仮定。開幕の自動復活を優先し、重複させません。");
      if (!casts.autoRevive)
        for (const note of grantStats(state, deck, defeated, "reincarnation", settings, warnings)) effect(note);
    }
    if (id === "class5-panacea:fixed:1") {
      effect(name + "・弱体1つ回復", "party-clear");
      effect(name + "・残りの弱体を1T短縮（最低1T）", "party-debuff-shorten", 1);
      warnings.add("ウィータ・ブレウィスは最大HPの30%＋150、基礎上限5,000で試算。風属性の回復性能LB20%で手動回復を照合しました。");
    }
    if (sage && plus) effect("味方全体の弱体効果を2T短縮（最低1T）", "party-debuff-shorten", 2);
    if (sage) warnings.add(name + "の基礎回復上限は" + (plus ? "実測から5,000と推定" : "暫定3,000") + "。希望の光は単独参戦として主人公の別枠攻撃10%UP（1T）で試算します。");
    if (!action.heal.self) warnings.add("回復は自編成の生存前衛のみ。専用武器の追加効果、アンデッドは未検証です。");
    if (id === "class3-bishop:fixed:1") warnings.add("救済の光は単独参戦として主人公の別枠攻撃10%UP（1T）で試算します。");
  }
  if (emblemSkill === "syringe" && main?.emblem === "魔獄" && action.healing) grant("syringe-heal");
  if (id === "ex1-alchemist:fixed:1" || id === "ex2-doctor:fixed:1") {
    effect("キュアポーションを1個生成", "create-potion", 1);
    if (id === "ex1-alchemist:fixed:1") warnings.add("錬金術の知見はオールポーションを42%回復として試算。キュアは主人公60%、他の味方50%で計算します。");
  }
  if (actionId === "130" || id === "716") effect("味方全体に弱体無効1回", "party-veil");
  if (actionId === "200871") {
    casts.sunlight = Math.min(3, (casts.sunlight ?? 0) + 1);
    const tier = casts.sunlight + Number(fixedSkill === "ripVanWinkle");
    if (tier >= 2) effect(name + "・弱体1つ回復", "party-clear");
    if (tier >= 3) effect(name + "・弱体無効1回", "party-veil");
  }
  if (actionId === "3021" || actionId === "3219") effect(entry.name + "・弱体1つ回復", "party-clear");
  if (actionId === "752" || actionId === "3219") {
    const value = whiteWall ? 2000 : actionId === "752" ? 1500 : 500;
    events.push({ kind: "effect", actorPosition: 0, name: "味方全体にバリア" + value + "（3T）",
      effect: "party-shield", value, expiresOnTurn: turn + 3 });
  }
  if (action.chargeCost && (casts.overtrance ?? 0) <= turn) {
    spendCharge("奥義ゲージ消費 " + action.chargeCost + "%", action.chargeCost);
    if (protagonist.jobId === FIGHTER_ORIGIN_ID && state.fighterOrigin)
      state.fighterOrigin = consumeFighterOriginGauge(state.fighterOrigin, action.chargeCost, protagonist.jobLevel ?? 1);
  }
  if (actionId === "200721") {
    casts.woolUntil = turn + 4;
    effect("ウールヴヘジン・攻防50%UP・確定TA・30%追撃・弱体耐性大幅UP（暫定で無効扱い）・アビリティ使用不可（4T）");
    warnings.add("ウールヴヘジンの攻撃50%UPは久遠枠に加算。ビーストファング装備時は再攻撃を含む通常攻撃1行動ごとに発動し、トランプルの与ダメージ加算は受けません。");
  }
  if ((mainKind === "4" || dual) && ["221","222","223"].includes(actionId)) {
    effect(debuffs.applyJobDebuff(actionId === "221" ? "impulseI" : actionId === "223" ? "impulseII" : "impulseIII"));
    if (actionId === "222") effect(debuffs.applyJobDebuff("impulseTriple"));
    warnings.add("斧の連撃率DOWNは木人の基礎連撃率とフィールド補正の合計から減算します。");
  }
  if (id === "202711") effect("ハイ・イミューニティ・キュアポーション1個消費", "spend-potion", 1);
  if (id === "202691" && target && activeStats(state, target, turn).some(b => b.frame === "primaryCare")) {
    heal(100, 10000, target);
    events.push({ kind: "effect", actorPosition: target, name, effect: "self-clear" });
    warnings.add("プライマリ・ケア再使用の回復割合は100%と仮定。上限1万、弱体解除順は暫定です。");
  }
  const afterDamage = id === "201851" || apsaras || id === "class5-boogeyman:fixed:1" || id.startsWith("origin1-") || ["203391","200891","202221","202861","200941","200951","203061","7070","7100","4512","200851","class4-hound-dog:fixed:1"].includes(actionId);
  if (id === "200151") warnings.add("ハイディングは回避20%、DA20%、TA10%を仮定します。");
  if (id === "420") warnings.add("チョークは全体化の状態を管理します。現在の敵は1体です。");
  if (id === "202301") {
    for (const kind of ["chaosResistance","chaosRot","chaosDA","chaosTA","singed","glaciate","toxicosis","chaosBlind","chaosAccuracy","chaosSpecial","chaosTaken"] as const)
      effect(debuffs.applyJobDebuff(kind, kind === "toxicosis" ? 10000 : undefined));
    const levels = state.weaponLevels ??= {};
    levels.thunderstruck = debuffs.shock(1);
    effect("感電Lv" + levels.thunderstruck);
    warnings.add("フレイム・オブ・カオスの連撃率DOWNは同枠の最大値を採用します。");
  }
  if (id === "200741") casts.gateLevel = bounty;
  const improvedDouble = actionId === "7243" && secretGearWeapon(main?.weaponId) === "misericorde";
  if (improvedDouble) warnings.add("ミセリコルデ装備時は防御DOWNなしを仮採用。20%に軽減する資料もあります。");
  if (!improvedDouble && !afterDamage && !endingInsight && !endingJet && !endColmillos && actionId !== "202071" && actionId !== "4500") grant(id === "201631" && classSkill === "norden" ? "norden-vinland" : actionId);
  if (id === "201701") effect("ノブレス・プロテジー・バリア10000", "self-shield", 10000);
  if (id === "613" && target !== undefined && emblemSkill === "xiphos" && main?.emblem === "魔獄")
    events.push({ kind: "effect", actorPosition: target, name: "センチュリオンII・バリア2000（3T）", effect: "self-shield", value: 2000, expiresOnTurn: turn + 3 });
  if (id === "612" || id === "90") warnings.add("ガーディアンは防御70%・敵対心＋50、リフレクションは25%と仮定。");
  if (id === "200741") effect(debuffs.applyJobDebuff("gate"));
  if (id === "5020" && input.battleEffects?.enemyInBreak)
    effect("ブレイクキープ（暫定）", "break-keep", Math.min(60,15 + 5 * bounty));
  if (id === "202741") {
    grant(paired && classSkill === "diadem" ? "parfait-diadem" : paired ? "parfait-long" : "parfait-short");
    warnings.add("パルフェタムールの連撃率と攻撃性能は攻撃時のトレハンLvを参照。成功率の上昇幅は戦闘条件で検証値を指定できます。");
  }
  if (id === "1910") {
    const harp = mainKind === "9";
    effect(debuffs.applyJobDebuff("sleep", harp ? 80 : 50));
    const ct = state.enemyCt;
    if (ct?.current && debuffs.slowLands(harp ? 100 : 70) && drainEnemyCt(ct)) effect("スロウ成功・敵CT−1");
    else effect("スロウ不成立");
  }
  if (id === "3327") {
    effect(debuffs.applyJobDebuff("songDefense"));
    effect(debuffs.applyJobDebuff(songKinds[Number(deck.protagonist.elementCode) - 1]));
  }
  if (id === "200791") for (const slot of dancers) {
    if (specialty(slot, "9") || (paired && protagonist.jobId === "180401"))
      for (const note of grantStats(state, deck, defeated, "oratorio", settings, warnings, undefined, slot)) effect(note);
  }
  if (id === "3335" && !(emblemSkill === "chanteuse" && main?.emblem === "天聖")) effect("奥義ゲージ上昇量35%DOWN（3T）", "abyss-down", 35);
  if (id === "3334") warnings.add("死の祝福はAF軽減後のターンダメージを回復に変換。オーバーヒートの対象可否、活性との順序は暫定です。");
  if (id === "203881")
    warnings.add("活性は各人の回復性能を反映します。回避率UPは6%ずつと仮定。");
  if (id === "201871") {
    casts.overtrance = turn + 6;
    if (classSkill === "cometa") grant("cometa-trance");
    effect("オーバートランス・奥義とアビリティのゲージ消費なし（6T）");
    warnings.add("オーバートランスはゲージ消費を免除。攻撃後のマナベリは必要ゲージの判定を維持します。");
  }
  if (id === "200091") warnings.add("アブソーブはバリア後の属性被ダメージの30%を各被弾直後に回復する仮定です。");
  if (id === "5061") effect(debuffs.applyJobDebuff("armorDefenseII", 90));
  if (id === "1520") {
    effect(debuffs.applyJobDebuff("quickDA"));
    effect(debuffs.applyJobDebuff("quickTA"));
  }
  if (id === "7290") {
    effect(debuffs.applyJobDebuff("mistAttack"));
    effect(debuffs.applyJobDebuff("mistDefense"));
    const roll = mode === "normal" ? Math.min(8, Math.floor(random() * 9)) : mode === "upside" ? 7 : 0;
    const kinds = ["randomDA","randomTA","randomDA","randomBurn","randomBlind","sleep","randomFear","randomParalysis","randomCharm"] as const;
    const kind = kinds[roll];
    if (kind) effect(debuffs.applyJobDebuff(kind));

    if (roll === 2) effect(debuffs.applyJobDebuff("randomTA"));
    warnings.add("アンプレディクトの追加弱体は9通りの等確率と仮定。強度と期限は暫定で、睡眠時の与ダメージは最終値を25%増やす仮定です。");
  }
  if (id === "852") effect(debuffs.applyJobDebuff("aetherBane"));
  if (id === "249") {
    casts.einherjar = true;
    effect("エインフェリアル・攻撃時に攻撃20%ずつ上昇、被ダメージで解除（暫定）");
  }
  if (id === "608") casts.robe = turn + 3;
  if (id === "9532") warnings.add("水鳥の歌詠は自編成に適用。槍のクリティカルは有利・無属性相手に各行動で抽選、斧の弱体成功率は他の同枠と最大値で試算します。");
  if (id === "200801") {
    for (const slot of dancers) for (const [kind, key] of [["3","spear-specialty"],["4","axe-specialty"]]) {
      if (specialty(slot, kind))
        for (const note of grantStats(state, deck, defeated, key, settings, warnings, undefined, slot)) effect(note);
    }
    warnings.add("霹靂閃電は得意武器が登録済みの前衛を判定します。");
  }
  if (id === "202061") {
    for (const slot of dancers) if (specialty(slot, "1") || specialty(slot, "4"))
      for (const note of grantStats(state, deck, defeated, "ferocity", settings, warnings, undefined, slot)) effect(note);
    warnings.add("フェロシティロアーのDA率は資料差あり。登録済みの得意武器で判定し30%を採用します。");
  }
  if (id === "204230") {
    for (const key of Object.keys(casts.readyOnTurn)) if (jobCategories[key] === "ダメージ") delete casts.readyOnTurn[key];
    if (state.windReady) {
      delete state.windReady.anila;
      delete state.windReady.grimnir;
    }
    effect("ダメージアビリティ即時使用可能・無尽の蒼杖（1T）");
    warnings.add("エーテル・ゼノグロシアは主人公とアニラ・グリームニルの対応ダメージアビを再使用可能にします。冴手はセンチネルと同じく本体合計の20%を1回加算と仮定します。");
  }
  if (id === "204220" && beforeCrests === 10) grant("high-double");
  if (id === "200411") {
    if (!casts.circles?.some(Boolean)) effect("魔法陣なし・追撃付与なし");
    casts.circles?.fill(0);
  }
  if (actionId === "1422" || actionId === "200991") {
    const accuracy = actionId === "1422" ? 90 : 100;
    effect(debuffs.applyJobDebuff("mistAttack", accuracy));
    effect(debuffs.applyJobDebuff("mistDefense", accuracy));
    if (actionId === "1422") {
      effect(debuffs.applyJobDebuff("hazePoison"));
      effect(debuffs.applyJobDebuff("blind"));
    } else effect(debuffs.applyJobDebuff("greenFog"));
  }
  if (actionId === "4594") {
    const ct = state.enemyCt;
    if (!ct?.current) effect(ct ? "スロウ・敵CT0" : "スロウ・敵CT不明");
    else if (debuffs.slowLands()) { drainEnemyCt(ct); effect("スロウ成功・敵CT−1"); }
    else effect("スロウ失敗");
  }
  if (id === "class5-paladin:fixed:1") {
    grantPartyProtection(state, deck, defeated, "elemental");
    effect("味方全体に被ダメージ属性変換・属性カット80%（1T）");
  }
  if (phalanx) {
    grantPartyProtection(state, deck, defeated, plus ? "phalanxPlus" : "phalanx");
    effect("味方全体に全属性カット70%" + (plus ? "・ブロック30%" : "") + "（1T）");
    warnings.add("ファランクスIIIは弱体耐性40%UPとして試算。ブロックとカットは乗算後に切り捨てる暫定処理です。");
  }
  if (actionId === "1600") {
    effect(debuffs.applyJobDebuff("mistAttack"));
    effect(debuffs.applyJobDebuff("mistDefense"));
  }
  if (actionId === "5010") effect("トリックステップ・OD中のみ残量20%減少（暫定）", "reduce-mode");
  if (id === "203131" || (id === "202741" && paired) || ["6000","6001","6002","6009","class5-king:fixed:1"].includes(actionId)) {
    const attempts = id === "203131" ? (mode === "upside" ? 5 : mode === "downside" ? 3 : 3 + Math.floor(random() * 3)) : id === "202741" ? 2 : id === "class5-king:fixed:1" || id === "6009" ? 3 : Number(actionId) - 5999;
    const weapon = bountyWeapon(main);
    const before = input.battleEffects?.enemyBountyLevel ?? 0;
    const room = Math.max(0, weapon.cap - before);
    const parfait = activeStats(state,0,turn).some(b => b.frame === "parfait");
    const result = rollBounty(actionId, deck.protagonist.job, before, attempts, weapon, settings, mode, random, parfait);
    const count = result.rolls.length;
    if (result.extra) effect("メイン武器でトレハン判定＋1回");
    const successes = result.successes;
    const gain = Math.min(successes, room);
    bountyAfterRolls = before + gain;
    const previousSurplus = casts.surplus ?? 0;
    countSurplus(casts, before, successes);
    const detail = result.rolls.map(r => (Math.round(r.chance * 100) / 100) + "%" + (r.success ? "成功" : "失敗")).join("、");
    effect("トレハン" + count + "回・Lv" + before + "→" + (before + gain) + "（" + (result.assumed ? "仮定・" : "") + detail + "）", "bounty", gain);
    if ((casts.surplus ?? 0) > previousSurplus) effect("トレハンプラスLv" + previousSurplus + "→" + casts.surplus);
    if (before + count > 9) warnings.add("トレハンプラスは通常トレハンの判定を暫定使用。プラスLv別の成功率と追加ドロップは未反映です。");
    if (result.assumed) warnings.add("基礎値未指定のトレハンは下振れで失敗、通常・上振れでは耐性のみ反映します。");
    else if (protagonist.jobId === "140401" || actionId === "203131")
      warnings.add("トレハンは指定した検証値とジョブ成長を加算し、直前Lvと専用耐性で判定。未指定の固有補正は加算しません。");
    else warnings.add("トレハンI〜IVは直前Lv、ジョブ成長、シーフ〜義賊の固有補正を反映。オリバー系・浄瑠璃は同基礎率でもう1回、ダマスカスナイフLv150以上は＋100と仮定。");
  }
  if (actionId === "1701" || actionId === "1702") {
    effect(debuffs.applyJobDebuff(actionId === "1701" ? (mainKind === "9" ? "harpVoice" : "voice")
      : (mainKind === "9" ? "harpVoiceII" : "voiceII")));
    warnings.add("魅了の付与率と行動阻害率は暫定。敵行動前に判定し、阻害時はCTを維持します。");
  }
  if (actionId === "1900") effect(debuffs.applyJobDebuff(mainKind === "9" ? "harpPilfer" : "pilfer"));
  if (actionId === "1410") {
    effect(debuffs.applyJobDebuff("blind"));
    warnings.add("ブラインドは基礎成功率100%、敵の通常攻撃のミス率25%と仮定。特殊技には無効です。");
  }
  const forged = forgedWeapon(main?.weaponId);
  const hasSpear = forged?.family === "romulus" && ["190001","190101","190201","190301"].includes(protagonist.jobId ?? "");
  function gravity() {
    const ct = state.enemyCt;
    if (!ct?.max || (ct.max === 99 && !ct.gravity)) effect("グラビティ・対象の最大CTが不明または対象外");
    else if (debuffs.gravityLands(choice?.key === "wellfall" ? 60 : 180)) {
      if (!ct.gravity) ct.max++;
      ct.gravity = true;
      effect("グラビティ成功・敵CT " + ct.current + "/" + ct.max + (choice?.key === "wellfall" ? "（60秒）" : "（180秒）"));
    } else effect("グラビティ・失敗または既に効果中");
    warnings.add("グラビティは基礎成功率100%と仮定。期限や解除後も次のCT技まで最大CT増加を維持します。");
  }
  if (actionId === "1500" || id === "202981" || choice?.key === "wellfall") gravity();
  if (haste) warnings.add((vengeance ? "ヘイスティアクションとヴェンジェンスで再使用を2T短縮。" : "ヘイスティアクションで再使用を1T短縮。")
    + (chaos ? "デモリッシュで弱体成功率＋5%、耐性＋7%（暫定）。" : "サボタージ固有の弱体成功率は検証条件で指定した場合に加算。"));
  if (actionId === "4122") warnings.add("アローレインIIIの減衰表は暫定。攻撃DOWNの基礎成功率は未指定時100%を仮定します。");
  if (action.mainWeapon === "1040115700") warnings.add(entry.name + "は雷神の威光の発動と基本使用間隔のみ計算。アビリティ本体・秘器等の使用条件・再使用短縮は未反映です。");
  if (id === "200551") {
    if (turn < 3 && !proc("1275")?.diptychReadyOnTurn) throw new Error("天聖なしのディプティクは3ターン目から使用可能です");
    if (!companionWeapon(deck)) throw new Error("第2枠に同属性の剣または刀が必要です");
    if (gauge < 20) throw new Error("ディプティクには奥義ゲージ20%以上が必要です");
    casts.diptychUntil = turn + 2;
    spendCharge("ディプティク・再攻撃と追撃20%（2T）", 20);
  }
  if (actionId === "202071") {
    for (let i = 0; i < repeat; i++) {
      const { notes, ...hit } = berserkerFang(withJobCritical(i ? calculation() : input), deck, state, debuffs, warnings);
      events.push({ ...hit, kind: "manual-ability" });
      for (const note of notes) effect(note);
      state.protagonistHitCount++;
    }
  } else if (action.damage && id !== "201101" && id !== "7228" && id !== "204071" && id !== "7110") {
    const profile = choice ? {
      ...damageProfiles["7070"], multiplier: choice.multiplier ?? (spell ? 3 : 2.5),
      hitElementCode: choice.element?.toString(), source: "https://gbf.wiki/" + (spell ? "Runeslayer" : gear ? "Secret_Gear" : "Ninja"),
      lines: spell ? lines(choice.consumeCircle ? [650000,800000,950000,1100000] : [550000,700000,850000,1000000],[.6,.3,.05,.01]) : choice.key === "throwingKnife" ? lines([500000,635000,770000,900000],[.6,.3,.05,.01]) : gear ? lines([400000,500000,600000,700000],[.6,.3,.05,.01]) : ninja.lines,
    } : id === "class4-hound-dog:fixed:1" && plus
      ? { ...damageProfiles[id], multiplier: 10, lines: lines([1000000,1200000,1400000,1600000],[.6,.15,.05,.01]) }
      : id === "200701" ? { ...damageProfiles[id], multiplier: [3,3.5,4,7][furyTier],
        lines: damageProfiles[id].lines.map(line => ({ ...line, threshold: Math.round(line.threshold * [28,40,63,116][furyTier] / 28) })) }
      : id === "203391" && mainKind === "6" ? damageProfiles.valorousGun
      : actionId === "7070" && deck.protagonist.job?.masterId !== "210201"
        ? { ...ninja, multiplier: 1, source: "2026-12-31 風ユーズド・木人実測（セージのEX、減衰は未確認）" }
      : damageProfiles[actionId];
    let hitCount = fiveSeal ? 6 : profile.hits;
    if (choice?.key === "spada") {
      hitCount = 10;
      profile.lines = lines([200000,250000,300000,350000],[.6,.3,.05,.01]);
      warnings.add("イルジオーネ・スパーダは1倍×10回、1hit上限約25万の暫定値です。");
    }
    if (classSkill === "sumo" && id === "203521") hitCount = 2;
    if (awakenedSkill === "cometa" && id === "class5-manadiver:fixed:1" && beforeCrests >= 5) hitCount = 3;
    if (id === "202421") {
      hitCount = Math.min(6, 1 + config.characters.filter(c => specialty(c.slot,"1","10")).length);
      warnings.add("ブレイド・オブ・グローリーは控え込みで1人1回。強化は重複なしの等確率、全段の後にまとめて付与します。");
    }
    if (id === "200761") hitCount = Math.min(6, Number(!!specialty(0, "6","8")) +
      config.characters.filter(c => specialty(c.slot,"6","8")).length);
    if (id === "203141") hitCount = Math.min(8, 1 + bounty);
    if (id === "202321") hitCount = 1 + (state.weaponDebuffs?.find(d => d.kind === "tuning")?.count ?? 0);
    if (discharge) hitCount = 3;
    if (id === "202171") hitCount = Math.min(15, 5 + spearAxeCount(deck));
    if (maxFame) hitCount = 16;
    if (actionId === "201031") hitCount += dance(0);
    if (wizard) hitCount = 1 + Math.min(beforeCrests, (protagonist.jobLevel ?? 1) >= 50 ? 10 : 5);
    if (wizard) warnings.add("エーテルブラストIVは発動前の刻印を参照。倍率2倍・減衰・性能UPは暫定です。");
    if (id === "origin1-ranger-origin:fixed:1") warnings.add("プライマルアローは2倍×3・回避率10%ずつ最大50%と仮定。蒼箭傷は本体の後から集計します。");
    let hitElementCode = profile.hitElementCode;
    if (id === "201661") {
      if (swordAxe.includes("1")) hitCount = 4;
      hitElementCode = ["2","3","4","1","6","5"][Number(input.enemy.elementCode)-1];
      warnings.add("バナホッグは全打後に弱体を付与。上限は1発約37万を仮定。");
    }
    if (actionId === "200501") {
      if (forged?.family === "proximo" && ["300201","300301"].includes(protagonist.jobId ?? "")) hitCount += 2;
      const viking = protagonist.jobId === "100401" && deck.weapons.some(w => w.position === "grid" && w.slot === 2 &&
        w.elementCode === deck.protagonist.elementCode && (w.weaponKindCode === "1" || w.weaponKindCode === "4"));
      if (viking || (["300201","300301"].includes(protagonist.jobId ?? "") && companionWeapon(deck))) hitCount *= 2;
      hitElementCode = ["2","3","4","1","6","5"][Number(input.enemy.elementCode)-1];
      warnings.add("ディストリームは1発上限約8.1万からの推定。無属性の敵は自属性として扱います。");
    }
    const pile = actionId === "4500" ? battleScar(gauge) : undefined;
    let multiplier = pile?.multiplier ?? (od ? profile.odMultiplier ?? profile.multiplier : profile.multiplier);
    if (id === "200401") {
      multiplier = Math.min(10, (casts.circles?.reduce((s,n) => s + n, 0) ?? 0) * 2);
      if (!multiplier) throw new Error(protagonist.jobId === "210201" ? "魔法陣が必要です（魔法戦士で獲得）" : "魔法陣が必要です");
    }
    if (id === "200021") {
      const swords = deck.weapons.filter(w => w.weaponKindCode === "1" || w.weaponKindCode === "10").length;
      multiplier = 1.5 * Math.max(1, Math.min(10, swords));
      warnings.add("エスパーダは剣・刀1本につき1.5倍、最大15倍として暫定計算。");
    }
    const count = input.battleEffects?.enemyDebuffCount ?? 0;
    if (id === "204601") multiplier = 2 + Math.min(8,count);
    if (id === "6009") {
      multiplier = profile.multiplier + .5 * bountyAfterRolls;
      warnings.add("トレジャーハントIVは判定後のLv3で2倍・Lv6で3.5倍の実測候補。基礎0.5倍、他Lvへの補間・外挿と減衰は暫定です。");
    }
    if (id === "2081") {
      multiplier += .7 * (count + enemyBuffCount);
      warnings.add("バウンスは敵強化数と対応済み弱体数を合算。倍率・上限・除外対象は未確認です。");
    }
    if (id === "200811") {
      if (!staffCount) throw new Error("杖得意キャラが必要です");
      multiplier *= staffCount;
      warnings.add("レプリケーションキャストは得意武器登録済みの控え・戦闘不能者も集計。減衰は暫定です。");
    }
    if (actionId === "4512") {
      if (protagonist.jobId === "190201" || protagonist.jobId === "190301") multiplier = 2.5;
      warnings.add("レゾナンスサージのクライシスブロウ込み2.5倍は実測候補。他職の1.5倍・累積上限と減衰は暫定です。");
    } else if (actionId === "2070") {
      multiplier = count > 0 ? 3 : 1;
      warnings.add("ハードラインは弱体時4倍の資料と実測が一致しないため3倍と仮定。倍率の揺れと減衰は未確認です。");
    } else if (actionId === "2080") {
      multiplier += count + (targeting ? 2 : 0);
      warnings.add("キルストリークは同じ弱体の累積を1件と数えます。弱体数の上限・倍率と減衰は暫定です。");
    } else if (warlockPlus) multiplier = 6;
    else if (profile.steps) {
      // Model the observed variation separately from the ordinary damage roll.
      const max = profile.steps;
      const steps = mode === "downside" ? 0 : mode === "upside" ? max : Math.min(max, Math.floor(random() * (max + 1)));
      // The simulator has one enemy. Ether Blast II scales the roll before adding job bonuses.
      multiplier = (profile.multiplier * 100 + steps) * (profile.singleTarget ?? 1) / 100;
      const detail = profile.slow ? "スロウの基礎成功率は暫定100%です。" : profile.singleTarget
        ? "単体時は固有倍率を1.5倍します。減衰は暫定です。" : actionId === "1300"
        ? "毒の基礎成功率100%と減衰は暫定です。" : "倍率・減衰は暫定です。";
      if (actionId === "4020") warnings.add("アイスの水属性固定時の補正は風主人公の実測と未照合です。");
      warnings.add(entry.name + "は通常時に" + profile.multiplier + "〜" + (profile.multiplier + max / 100) + "倍を0.01刻みで均等に抽選すると仮定。" + detail);
    }
    if (id === "class4-chaos-ruder:fixed:1") warnings.add("ディレイIIIの倍率・減衰とスロウ・累積弱体の基礎成功率100%は仮定値です。");
    const knife = ipetam(protagonist.jobId, main?.weaponId);
    if (knife && knife !== "replica" && /^class[1-4]-(enhancer|arcana-swordsman|dark-fencer|chaos-ruder):fixed:1$/.test(id)) {
      multiplier = Math.round(multiplier * 1100) / 1000;
      warnings.add("イペタムのディレイ系強化は固有倍率を1.1倍と仮定。補正枠と対象段階は未実測です。");
    }
    const blast = ["class1-wizard:fixed:1","class2-sorcerer:fixed:1","class3-hermit:fixed:1","class4-warlock:fixed:1","origin1-wizard-origin:fixed:1"].includes(id);
    if (blast && id !== "origin1-wizard-origin:fixed:1" && forgedWeapon(main?.weaponId)?.family === "keraunos") {
      multiplier += profile.singleTarget ?? 1;
      warnings.add("ケラウノスのエーテルブラストは単体補正前の倍率＋1と仮定。III＋での効果は未実測です。");
    }
    const bane = blast && state.weaponDebuffs?.find(e => e.kind === "aetherBane");
    if (bane) warnings.add("エーテルフラップは攻撃前のLv×10万を各減衰点に加算する仮定。固有倍率の変化は未計算です。");
    const measured = profile.odMultiplier !== undefined || (profile.slow && profile.steps !== undefined) ||
      ["1096", "4500", "1300", "203141", "class3-hermit:fixed:1"].includes(actionId);
    const resolveDamage = (request: NormalAttackCalculationRequest) => calculateProfileDamage(withJobCritical(request, hitElementCode), actionId, {
      name, multiplier, focusPercent: consumeFocus(state), characterId: undefined,
      element: "character", hitElementCode, source: profile.source, multiplierStatus: "下書き",
      ...(measured ? { attenuationObservation: profile.source } : {}),
      attenuation: { id: actionId, name: entry.name + "（候補）", lines: staffCount || bane ? profile.lines.map(p => ({ ...p, threshold: p.threshold * (staffCount || 1) + (bane ? bane.count * 100000 : 0) })) : profile.lines } }, 0, "weapon-ability", hitCount);
    let gainedGauge = gauge;
    const gainTwenty = (source: string, fixed = false) => {
      const gain = fixed ? 20 : chargeGain(20, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
      gainedGauge = Math.min(protagonistChargeLimit(protagonist.jobId), gainedGauge + gain);
      effect(source + "・ゲージ＋" + gain + "%", "charge-ready", gainedGauge);
    };
    for (let i = 1; i <= repeat; i++) {
      // A successful first Armor Break also affects the second cast from Hercules.
      const damage = resolveDamage(id === "6009" ? calculation(bountyAfterRolls) : i > 1 ? calculation() : input);
      for (const issue of damage.issues) warnings.add(issue);
      events.push({ kind: "manual-ability", actorPosition: 0, name: name + (repeat > 1 ? " " + i + "/2" : ""), hitCount, damage });
      if (choice?.key === "spada") {
        casts.fatalGauge = 100;
        effect("FCゲージ100%");
      }
      if (choice?.cocktail) {
        if (choice.cocktail === "shock") {
          const levels = state.weaponLevels ??= {};
          levels.thunderstruck = debuffs.shock(1);
          effect("感電Lv" + levels.thunderstruck);
        } else effect(debuffs.applyJobDebuff(choice.cocktail, 10000));
        warnings.add("カクテルの減衰はルーンナイフと同じ表を仮採用。氷結・感電は各Lvにつき連撃率2%DOWN。");
      }
      if (id === "4001") effect(debuffs.applyJobDebuff("holySpike"));
      if (id === "200761") {
        const choices = ["armorDefenseII","rainAttack","targetParalysis","targetShort","targetAccuracy",
          "arrowBlind","targetPoison","targetBurn","chaosRot","arrowDA","arrowTA"] as const;
        for (const kind of draw(choices,hitCount,mode,random)) effect(debuffs.applyJobDebuff(kind,100));
        warnings.add("タイム・オン・ターゲットは得意武器登録済みの控えを含めて集計。重複なしの等確率、弱体量・成功率と減衰は暫定です。");
      }
      if (id === "203141" || id === "202291") {
        for (const kind of repeatingDebuffs(id, deck.protagonist.elementCode)) effect(debuffs.applyJobDebuff(kind));
        if (id === "202291") warnings.add("連撃率DOWNの累積量は10%ずつ、最大40%と仮定。");
      }
      if (id === "203191") {
        effect(debuffs.applyJobDebuff("yashioriDA"));
        effect(debuffs.applyJobDebuff("yashioriTA"));
      }
      if (id === "202481" || id === "202141") {
        for (const part of id === "202141" ? [damageProfiles.seaTwo, damageProfiles.seaThree] : [damageProfiles.hexSecond, damageProfiles.hexThird]) {
          const damage = calculateProfileDamage(withJobCritical(input), id, {
            name, multiplier: part.multiplier, characterId: undefined, element: "character",
            source: part.source, multiplierStatus: "下書き", attenuation: { id, name, lines: part.lines } }, 0, "weapon-ability", part.hits);
          events.push({ kind: "manual-ability", actorPosition: 0, name, hitCount: part.hits, damage });
        }
        if (id === "202141") {
          casts.interruptedTurn = turn;
          effect("山隆海裂・予兆中断");
          warnings.add("山隆海裂は10・10・20倍の配分を仮定。中断は入力予兆に適用します。");
        } else {
          effect(name + "・全体HP回復（最大10000）と弱体全解除", "party-restore", 10000);
          warnings.add("クアドルプル・ヘクスの各段の減衰と回復上限は資料差があります。");
        }
      }
      if (id === "200561") gainTwenty("アーセガル");
      if (actionId === "1000" || actionId === "4122") effect(debuffs.applyJobDebuff(actionId === "1000" ? "armorDefense" : "rainAttack"));
      if (actionId === "1096") effect(debuffs.applyJobDebuff("armorDefenseII"));
      if (id === "2081" && emblemSkill === "demonic" && main?.emblem === "天聖") effect(debuffs.applyJobDebuff("armorDefenseII", 90));
      if (actionId === "1300") effect(debuffs.applyJobDebuff("poison"));
      if (id === "203521") effect(debuffs.applyJobDebuff("slapDefense"));
      if (id === "203521" && classSkill === "sumo") grant("sumo-slap");
      if (id === "202601") for (const note of debuffs.venom()) effect(note);
      if (id === "class4-robin-hood:fixed:1") {
        if (/^1040710[0-5]00$/.test(main?.weaponId ?? "")) grant("sherwood");
        for (const key of openingShot(plus, mode, random)) effect(debuffs.applyJobDebuff(key));
        warnings.add("ビギニングアローの抽選比率は公開観測に基づく仮定。下振れは連撃低下、上振れは麻痺を優先。");
      }
      if (actionId === "200981") {
        const ct = state.enemyCt;
        if (ct?.current && debuffs.slowLands() && drainEnemyCt(ct))
          gainTwenty("敵CT吸収", true);
        else effect("敵CT吸収なし");
      }
      if (hasSpear && (profile === lead || profile === valkyrie || apsaras)) heal(10, 750, 0);
      if (hasSpear && forged.stage !== "replica" && actionId === "4512") gravity();
      if (apsaras) {
        effect("ブレイク状態を維持（推定）", "extend-break", 60);
        if (spears >= 2) gainTwenty("雷光水明");
        grant(id);
      }
      if (actionId === "4121") effect(debuffs.applyJobDebuff("rainAttackII"));
      if (id === "class4-chaos-ruder:fixed:1" && plus) {
        effect(debuffs.applyJobDebuff("chaosAttack"));
        effect(debuffs.applyJobDebuff("chaosDefense"));
      }
      if (id === "200901" && mainKind === "3") effect(name + "・強化1つ無効化", "dispel");
      if (profile.slow || (id === "200901" && mainKind === "6")) {
        const ct = state.enemyCt;
        if (!ct?.current) effect(ct ? "スロウ・敵CT0" : "スロウ・敵CT不明");
        else if (debuffs.slowLands()) {
          drainEnemyCt(ct);
          effect("スロウ成功・敵CT " + ct.current + "/" + ct.max);
        } else effect("スロウ失敗");
      }
    }
    if (id === "204611") {
      const groups = ["corrosion","forfeit","arrowDA","singularBlind","singularAccuracy","singularTaken"] as const;
      for (const kind of draw(groups,2,mode,random)) {
        effect(debuffs.applyJobDebuff(kind));
        if (kind === "arrowDA") effect(debuffs.applyJobDebuff("arrowTA"));
      }
      warnings.add("シンギュラー・ショットは6候補から等確率で重複なく2種を抽選。");
    }
    if (bane) effect(debuffs.raiseBane());
    if (id === "202731" && bounty) {
      const extraHits = Math.min(5, Math.ceil(bounty / 2));
      const damage = calculateProfileDamage(withJobCritical(calculation()), "knife-extra", {
        name, multiplier: 1, characterId: undefined, element: "character", source: profile.source, multiplierStatus: "下書き",
        attenuation: { id: "knife-extra", name, lines: lines([16000,20000,24000,28000],[.6,.3,.05,.01]) } }, 0, "weapon-ability", extraHits);
      events.push({ kind: "automatic-ability", actorPosition: 0, name: name + "・追加", hitCount: extraHits, damage });
      state.protagonistHitCount += extraHits;
    }
    if (id === "203871") {
      if (classSkill === "guitarron") {
        for (const kind of repeatingDebuffs("202291",deck.protagonist.elementCode)) effect(debuffs.applyJobDebuff(kind));
        warnings.add("ギタロンの連撃率DOWNは各10%ずつ、最大40%と仮定します。");
      }
      effect(debuffs.applyJobDebuff("pizzicato"));
      effect(debuffs.applyJobDebuff("tuning"));
    }
    if (id === "203435") {
      effect(debuffs.applyJobDebuff("wyrmAttack"));
      effect(debuffs.applyJobDebuff("wyrmDefense"));
      const cost = classSkill === "reito" ? 2 : 3;
      if ((casts.talismans ?? 0) >= cost) {
        casts.talismans! -= cost;
        delete casts.readyOnTurn[id];
        effect("霊符" + cost + "枚を消費・式神・蛟を再使用可能");
      }
      const pool = ["wyrmDA", "wyrmTA", "wyrmResistance", "wyrmSpecial"] as const;
      const pick = mode === "downside" ? 0 : mode === "upside" ? 3 : Math.floor(random() * pool.length);
      effect(debuffs.applyJobDebuff(pool[pick]));
      warnings.add("式神・蛟の追加弱体は4種均等を仮定。DA・TA各10%、弱体耐性5%と累積上限は暫定です。");
    }
    if (id === "203443") {
      casts.talismans! -= 7;
      casts.realm = fiveSeal ? 0 : (casts.realm ?? 0) + 1;
      if (fiveSeal) {
        if (state.enemyCt) state.enemyCt.current = 0;
        putDebuff(state.weaponDebuffs ??= [], "seal", turn, state.elapsedSeconds ?? 0);
        effect("五行封印・強化消去", "dispel");
        effect("五行封印・強化消去", "dispel");
        effect("行動封印・敵CTリセット");
        if (classSkill === "reito") {
          for (let n = 0; n < 3; n++) effect("陰陽の才覚・強化消去", "dispel");
          for (const kind of ["sealDA","sealTA","sealAccuracy"] as const) effect(debuffs.applyJobDebuff(kind));
        }
      } else if (state.enemyCt?.current && debuffs.slowLands()) drainEnemyCt(state.enemyCt);
      effect("霊域Lv" + casts.realm);
      if (fiveSeal && classSkill === "reito") warnings.add("陰陽の才覚の弱体基礎命中率は100%を仮定。");
    }
    if (id === "ex1-ninja:fixed:1" && choice) {
      if (choice.name === "毒遁") effect(debuffs.applyJobDebuff("poison"));
      if (choice.element && debuffs.ninjaMark(choice.element)) {
        const extra = ["ninjaAttack","mistDefense",null,"ninjaDA","ninjaParalysis","blind"] as const;
        const kind = extra[choice.element - 1];
        if (kind) effect("印・弐を消費・" + debuffs.applyJobDebuff(kind, 100));
        else effect("土印・弐を消費・スロウ" + (state.enemyCt?.current && debuffs.slowLands() && drainEnemyCt(state.enemyCt) ? "成功" : "不発"));
      }
    }
    if (spell && choice?.consumeCircle && choice.element) {
      if (spendCircle(choice.consumeCircle)) effect(debuffs.applyJobDebuff(choice.element === 2 ? "coldcage" : "blackSand"));
    } else if (spell && choice?.element && casts.circles) {
      const i = choice.element - 1;
      const count = casts.circles[i];
      casts.circles[i] = count === 2 ? 0 : count + 1;
      if (count === 2) grant("sword-" + choice.element);
      effect("火水土風光闇"[i] + "の魔法陣 " + count + "→" + casts.circles[i]);
    }
    if (actionId === "200851") {
      casts.logger = Math.min(3, (casts.logger ?? 0) + 1);
      if (casts.logger >= 2 || fixedSkill === "tallTales") {
        const buffs = (state.allyBuffs ??= {})[0] ??= {};
        buffs["6622"] = { count: 1, expiresOnTurn: turn + 3 };
        effect("大伐断・会心（3T）");
      }
    }
    if (afterDamage && !apsaras) grant(actionId);
    if (id === "class4-warlock:fixed:1" && emblemSkill === "demonic") grant("demonic-echo");
    const wildCost = classSkill === "cometa" ? Math.max(0, 50 - beforeCrests * 10) : 50;
    if (id === "201851" && gauge >= wildCost) {
      if (wildCost && (casts.overtrance ?? 0) <= turn) spendCharge("ワイルドマギカ・ゲージ" + wildCost + "%消費", wildCost);
      grant("wild-double");
    }
    if (id === "201661") {
      effect(debuffs.applyJobDebuff("armorDefenseII"));
      if (swordAxe.includes("4")) effect(debuffs.applyJobDebuff(rhythmKinds[Number(deck.protagonist.elementCode) - 1]));
    }
    if (id === "class4-yamato:fixed:1" && settings.omenRequirement) {
      casts.yashiori = Math.min(8, (casts.yashiori ?? 0) + 1);
      const before = casts.omen?.required ?? settings.omenRequirement;
      const required = Math.max(0, before - Math.ceil(settings.omenRequirement * (plus ? 30 : 20) / 100));
      if (casts.omen) casts.omen.required = required;
      effect("予兆解除条件 " + before + "→" + required + "・八塩折Lv" + casts.yashiori);
      warnings.add("手入力した数値予兆を対象にします。複数ターンの予兆、特殊な解除条件、減衰の詳細は未検証です。");
    }
    if (id === "class5-boogeyman:fixed:1") {
      if (awakenedSkill === "lux") grant("lux-parabellum");
      effect(debuffs.applyJobDebuff("parabellum"));
      warnings.add("暗夜の銃口は2分割と通常攻撃後の3ヒットを計算。減衰は暫定、味方戦闘不能による再使用は最初の1回として計算します。");
    }
    if (actionId === "201031") {
      for (const slot of dancers) gainDance(state, slot, 1);
      effect("味方全体の舞踏Lv＋1");
    }
    if (actionId === "203241") for (let n = 0; n < repeat; n++) effect(debuffs.applyJobDebuff("spiralSpecial"));
    if (actionId === "203241" && repeat > 1) effect("スパイラルターン・強化1つ無効化", "dispel");
    if (id === "origin1-lancer-origin:fixed:1") {
      if (mainKind === "4" || dual) {
        const kind = leadAttackKinds[[3, 0, 1, 2, 5, 4][Number(deck.protagonist.elementCode) - 1]];
        if (kind) effect(debuffs.applyJobDebuff(kind));
        effect(debuffs.applyJobDebuff("leadDA")); effect(debuffs.applyJobDebuff("leadTA"));
      }
      warnings.add("リードドライブIIIは3ヒット・追撃3Tを観測。倍率2.5倍・減衰・弱体量は暫定です。");
    }
    if (id === "201761") {
      if (classSkill === "ravdos") effect("波動の才覚・敵の強化効果を全消去", "dispel-all");
      effect("メガリフォーティア・HPと弱体を全回復", "party-restore");
      warnings.add("メガリフォーティアの減衰は暫定。波動の才覚も初回は11T目からと仮定します。");
    }
    if (id === "202961") {
      effect(debuffs.applyJobDebuff("astrapsAttack"));
      effect(debuffs.applyJobDebuff("astrapsDefense"));
      gainTwenty(name);
    }
    if (id === "202981") effect(name + "・弱体無効1回", "party-veil");
    if (id === "203681") {
      casts.shieldHurl = Math.min(5, (casts.shieldHurl ?? 0) + 1);
      effect("シールドハール・アビ性能UP累積" + casts.shieldHurl);
    }
    if (id === "203951") {
      effect(debuffs.applyJobDebuff("dawn"));
      casts.dawnStacks = (casts.dawnStacks ?? 0) + 1;
      gainTwenty(name);
      warnings.add("ドーンブレイクは無窮の蒼剣後の通常攻撃ごとに抽選し、被ダメージ時にも1ターン1回発動。敵対心は累積回数のみ。");
    }
    if (id === "204061") {
      effect(debuffs.applyJobDebuff("spiral"));
      casts.spiralHits = 0;
      warnings.add("ラウンドインペイラーの初撃倍率は1倍と仮定。螺旋創は付与後のダメージを集計。反撃を含める扱いは暫定です。");
    }
    if (id === "204210") {
      effect(debuffs.applyJobDebuff("burstDefense"));
      effect(debuffs.applyJobDebuff("burstAccuracy"));
      for (let n = 0; n < 3; n++) effect(name + "・強化を1つ無効化", "dispel");
      casts.flashTurn = turn;
      effect(name + "・奥義煥発／奥義再発動（1T）");
    }
    if (id === "202531") {
      effect(name + "・バリア2000", "self-shield", 2000);
      effect(name + "・弱体1つ解除", "cleanse-one");
    }
    if (id === "203450") {
      for (let i = 0; i < (discharge ? 3 : 1); i++) effect(name + "・強化1つ無効化", "dispel");
      if (discharge) {
        casts.weaponCharge = 0;
        effect(debuffs.applyJobDebuff("dischargeStun"));
        grant("arms-discharge");
        warnings.add("アームズ・ディスチャージの気絶は1Tと仮定します。");
      }
    }
    if (id === "202761") for (const kind of ["thousandDA","thousandTA","thousandAccuracy"] as const)
      effect(debuffs.applyJobDebuff(kind));
    if (id === "202321") effect(debuffs.applyJobDebuff("tuning"));
    if (id === "202881") for (const key of ["flareAttack","flareDefense","flareDA","flareTA","flareResistance"] as const)
      effect(debuffs.applyJobDebuff(key));
    if (id === "200891" && mainKind === "3") events.push({ kind: "effect", actorPosition: 0,
      name, effect: "justice-heal", healingPercent: 20, value: 3000 });
    if (id === "202171") {
      effect(debuffs.applyJobDebuff("mistAttack"));
      effect(debuffs.applyJobDebuff("mistDefense"));
    }
    if (apsaras) warnings.add("雷光水明は各発動後に累積。上限とブレイク延長は暫定値です。");
    if (actionId === "7070") {
      const ninjutsu = "ex1-ninja:fixed:1";
      if (mainKind === "10" && casts.readyOnTurn[ninjutsu] > turn)
        casts.readyOnTurn[ninjutsu] = Math.max(turn, casts.readyOnTurn[ninjutsu] - 2);
      const notes = debuffs.advanceMarks(element => {
        const reduced = [4,1,2,3,6,5][element - 1];
        effect("主人公の" + "火水土風光闇"[reduced - 1] + "属性防御30%DOWN（3T）", "seal-penalty", reduced);
        if (element === 3) {
          const gain = chargeGain(10, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
          effect("土の印・奥義ゲージ＋" + gain + "%", "target-charge", gain);
        } else grant("seal-" + element);
      });
      for (const note of notes) effect("風魔手裏剣・" + note);
      if (notes.length) warnings.add("印・弐の主人公側は火の攻撃・水の防御・風のDAを各30%、闇のモード抑制を20%と仮定。属性防御DOWNは3T・30%として計算します。");
      warnings.add("印・壱を弐に進め、対応属性防御を30%低下。複数の印の同時変換と命中率は暫定です。");
    }
    if (id === "202421") {
      const pool = ["glory-strength","glory-drain","glory-heal","glory-guard","glory-dispel","veil"];
      for (const key of draw(pool, hitCount, mode, random)) {
        if (key === "veil") effect("味方全体に弱体無効1回", "party-veil", 1);
        else grant(key);
      }
    }
    if (id === "203281") {
      effect(debuffs.applyJobDebuff("lightningAttack"));
      effect(debuffs.applyJobDebuff(lightningKinds[Number(deck.protagonist.elementCode) - 1]));
    }
    if (id === "203301") {
      const cells = casts.cells ?? 0;
      casts.cells = 0;
      effect("マシンセル" + cells + "消費");
      for (let i = 1; i <= cells; i++) grant("velocity-" + i);
      warnings.add("ハイパーヴェロシティの属性攻撃20%、回避20%、活性上限1000は仮定です。");
    }
    if (profile === lead || profile === valkyrie) {
      if (mainKind === "3") effect("槍・ブレイク中のみ時間延長（推定）", "extend-break", profile === lead ? 30 : 60);
      if (mainKind === "4") effect("斧・OD中のみモードゲージ減少（推定）", "reduce-mode", profile === lead ? 150000 : 300000);
    }
    if (actionId === "4100") gainTwenty(name);
    if (pile) {
      for (const note of grantStats(state, deck, defeated, actionId, settings, warnings, pile)) effect(note);
      effect("オーバーヒート・ターン終了時に最大HPの" + pile.overheat + "%減少（1T）", "overheat", pile.overheat);
    }
    Object.assign(state, countWeaponAbilityHits(state.protagonistHitCount, state.mythicalLancerLevel,
      repeat * (id === "202481" ? 24 : id === "202141" ? 3 : hitCount), protagonist.jobId === "190501" && (protagonist.jobLevel ?? 1) >= 20));
    if (protagonist.jobId === "430301" && actionId !== "203621")
      casts.martialLevel = Math.min(10, (casts.martialLevel ?? 0) + (fixedSkill === "armguards" ? 2 : 1));
  }
  if (dual === "robe") {
    delete casts.robe;
    effect("湧水の羽衣を消費・槍と斧の両効果");
  } else if (dual === "mythical") {
    casts.mythicalArmsSpent = true;
    effect("ミソロジックアームズを消費・槍と斧の両効果");
  }
  if (action.dispel) effect(name + "・強化1つ無効化", "dispel");
  const color = arts ? partAction.category : jobCategories[actionId];
  if (protagonist.jobId === "440301" && (color === "ダメージ" || color === "弱体") && (casts.arrows ?? 3) > 0) {
    // One arrow per button, even when Hercules repeats the damaging action.
    casts.arrows = (casts.arrows ?? 3) - 1;
    const fox = "フォックストロット";
    const damage = calculateProfileDamage(withJobCritical(calculation()), "foxtrot", {
      name: fox, multiplier: 2, element: "character", characterId: undefined, source: robin, multiplierStatus: "下書き",
      attenuation: { id: "foxtrot", name: fox + "（候補）", lines: lead.lines } }, 0, "weapon-ability", 1);
    events.push({ kind: "automatic-ability", actorPosition: 0, name: fox, damage, hitCount: 1 });
    state.protagonistHitCount++;
    if (color === "ダメージ") grant("foxtrot");
    else {
      effect(debuffs.applyJobDebuff("chaosAttack", 90));
      effect(debuffs.applyJobDebuff("chaosDefense", 90));
    }
    warnings.add("走狐の嚆矢はボタン1回につき1消費と仮定。フォックストロットは実測で別発動。連撃の累積量・上限は暫定です。");
  }
  const partyCharge = (value: number) => {
    const gaugeBySlot = partyChargeGains(deck, state, value);
    events.push({ kind: "effect", actorPosition: 0, name: entry.name + "・味方全体のゲージ＋" + value + "%",
      effect: "party-charge", value: gaugeBySlot[0], gaugeBySlot });
  };
  if (id === "200891" && fixedSkill === "mezieres") partyCharge(20);
  if (id === "202131") {
    casts.fatalGauge = Math.min(100, (casts.fatalGauge ?? 0) + 30);
    effect("FCゲージ" + casts.fatalGauge + "%");
    partyCharge((casts.yashiori ?? 0) * 5);
    warnings.add("FCゲージは奥義回数と白雹乱流による上昇を計算。敵個別の予兆連動は未対応です。");
  }
  if (id === "202371") {
    heal(20, 1000);
    partyCharge(10);
    warnings.add("イルミネイトパスは基礎20%・上限1000に主人公の回復補正を適用。上限未満1件と上限到達4件で照合。倍率と減衰に資料差があります。");
  }
  if (id === "ex1-mechanic:fixed:1") {
    if (!casts.companion) {
      const unit = settings.mechanicUnit ?? "assault";
      const available = availableManeuvers(unit);
      const selected = settings.mechanicAction ?? (settings.energyManeuver ? "energy" : available[0]);
      if (!available.includes(selected)) throw new Error("AIユニットとマニューバのフレームが異なります");
      const chips = settings.mechanicChips;
      const tankChips = settings.tankChips ?? chips?.filter(key => key === "tank").length ?? 0;
      if (chips && !validChips(unit, chips, tankChips)) throw new Error("フレーム対応チップ4枠、同種2個までです");
      casts.companion = { energy: 0, tankChips, chips, unit, action: selected, maneuver: selected === "energy" };
    }
    const part = casts.companion;
    part.energy = 10 + part.tankChips;
    effect("コンパニオン起動・EN" + part.energy + "・" + units[part.unit ?? "assault"].name + "・" + maneuvers[companionAction(part)].name + "マニューバ");
    warnings.add("コンパニオンの攻撃倍率・減衰、ガード発動率、連撃率と敵対心、チップの発動率は暫定です。");
  } else if (arts && companion) {
    switch (maneuver) {
      case "burst": effect("奥義ゲージ＋100%", "charge-ready", Math.min(100, gauge + chargeGain(100, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn)))); break;
      case "weak": effect(debuffs.applyJobDebuff("mechanicResistance")); break;
      case "aura": grant("mechanic-aura"); break;
      case "anti": effect("味方全体に弱体無効1回", "party-veil"); break;
      case "energy": partyCharge(companion.energy * 10); break;
      case "bomb": effect("ボムマニューバ", "mechanic-bomb", Math.min(640000, Math.floor((deck.protagonist.attack ?? 0) * companion.energy * 2))); break;
    }
    companion.energy -= partAction.energy || companion.energy;
    effect("残りEN" + companion.energy + (companion.energy ? "" : "・停止"));
  } else if (id === "ex1-mechanic:fixed:3" && companion?.energy) {
    companion.energy = Math.min(10 + companion.tankChips, companion.energy + 5);
    effect("EN補給・残り" + companion.energy);
  }
  if (actionId === "201071" || actionId === "201081") {
    const cells = casts.cells ?? 0;
    if (actionId === "201071") {
      const value = fixedSkill === "reboot" ? 4500 : 2000 + 500 * cells;
      events.push({ kind: "effect", actorPosition: 0, name: entry.name + "・味方全体にバリア" + value,
        effect: "party-shield", value, expiresOnTurn: Number.MAX_SAFE_INTEGER });
      effect("味方全体に弱体無効1回", "party-veil");
    } else {
      partyCharge(25 + 15 * cells);
      if (fixedSkill !== "selene") casts.cells = 0;
      else effect("セレン・マシンセル消費なし");
    }
  }
  if (id === "ex2-kengo:fixed:1" && plus) {
    const gain = chargeGain(50, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect(name + "・ゲージ＋" + gain + "%", "charge-ready", Math.min(200, gauge + gain));
  }
  if (id === "203440") {
    partyCharge(30);
    if (classSkill === "reito" || (casts.talismans ?? 0) >= 7) {
      if (classSkill !== "reito") casts.talismans! -= 7;
      casts.recastCharge = true;
      effect("天地開闢・即奥義と奥義再発動1回", "charge-ready", 100);
    }
  }
  if (id === "202211") {
    effect(name + "・奥義ゲージ＋30%", "charge-ready", Math.min(200, gauge +
      chargeGain(30, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn))));
  }
  if (id === "200701") {
    state.statBuffs = state.statBuffs?.filter(b => b.frame !== "feedback");
    effect("魂の解放を" + souls + "個消費");
    partyCharge([15,30,50,100][furyTier]);
  }
  if (staffCount) partyCharge(20 * staffCount);
  if (actionId === "3348") {
    // The fixed 30 points are split before capping. Charge bar gain modifiers do not affect the transfer.
    const others = deck.characters.filter(c => c.position === "front" && !defeated.includes(c.slot));
    if (others.length) {
      const share = 30 / others.length;
      events.push({ kind:"effect", actorPosition:0, name:entry.name + "・他の味方のゲージ＋" + share + "%",
        effect:"party-charge", value:0, gaugeBySlot:Object.fromEntries(others.map(c=>[c.slot,share])) });
    }
  }
  if (actionId === "3341" || id === "200101") {
    const kind = rhythmKinds[Number(deck.protagonist.elementCode) - 1];
    if (!kind) throw new Error("闘志の残響には主人公の属性が必要です");
    effect(debuffs.applyJobDebuff(kind, actionId === "3341" ? 90 : undefined));
    if (actionId === "3341" && protagonist.jobId === "270201") warnings.add("祭囃子は単独参戦を仮定し、味方全体に攻防5%UP（3T）。");
  }
  if (actionId === "3130") {
    const value = moraleCharge(protagonist.jobId, main?.weaponId);
    if (value === 16) warnings.add("ファウスト装備時の士気向上は公開資料から自パーティ16%を暫定採用。");
    partyCharge(value);
  }
  if (wizard || warlockPlus || id === "class5-manadiver:fixed:1" || id === "201861") {
    const label = grantCrest(state, deck, deck.protagonist.elementCode ?? "", defeated);
    if (label) effect("味方全体に" + label + "＋1");
    if (protagonist.jobId === "130501" && (state.allyBuffs?.[0]?.[crestId]?.count ?? 0) > beforeCrests) {
      shortenWizardStandby(casts);
      effect("自属性刻印増加・ダメージアビリティの初回待機1T短縮");
    }
    if (id === "201861") {
      if (classSkill === "cometa") grant("cometa-triad");
      for (const slot of [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]) {
        if (defeated.includes(slot)) continue;
        const buffs = (state.allyBuffs ??= {})[slot] ??= {};
        grantEcho(buffs, id, turn, 3);
      }
      partyCharge(30);
      if (state.enemyCt) {
        const ct = state.enemyCt;
        ct.current = Math.min(ct.max, ct.current + 3);
        effect(`シークレットトライアド・敵CT ${ct.current}/${ct.max}`);
      } else warnings.add("敵CT不明のためシークレットトライアドのCT増加は未計算です。");
      effect("シークレットトライアド・味方全体に自属性追撃20%（3T）");
    }
  }
  if (id === "class5-manadiver:fixed:1") {
    if (state.enemyCt) {
      if (drainEnemyCt(state.enemyCt)) {
        if (awakenedSkill === "cometa") effect("エーテルサクション・全体ゲージ+30%", "party-charge", 30);
        else
        effect("エーテルサクション・敵CTを1吸収・ゲージ+30%", "charge-ready", Math.min(100, gauge + 30));
      } else effect("エーテルサクション・敵CT0で吸収なし");
    } else warnings.add("エーテルサクションのCT吸収と成功時のゲージ上昇は未計算です。");
  }
  if (id === "203651") {
    if (!target) throw new Error("血の誓印の対象が必要です");
    grantOath(state, deck, target, defeated);
    for (const actorPosition of [0, target])
      events.push({ kind: "effect", actorPosition, name: "血の誓印・最大HPの10%消費", effect: "blood-oath-cost", value: 10 });
    warnings.add("血の誓印のHP消費は切り捨て。2人以上との契約でターン末に全解除し、現在HPの50%を失うと仮定。奥義追加ダメージの減衰は暫定です。");
  }
  if (id === "203631") {
    casts.protection = 2;
    effect("コンチネンタル・テーラー・弱体無効1回", casts.infamy === 5 ? "party-veil" : "veil");
  }
  if (id === "203881" && classSkill === "guitarron") {
    grant("guitarron-cap");
    if (casts.fatalGauge !== undefined) casts.fatalGauge = Math.min(100, casts.fatalGauge + 15);
  }
  if (id === "203621") {
    casts.dodge = true;
    effect(debuffs.applyJobDebuff("mistAttack",100));
    effect(debuffs.applyJobDebuff("mistDefense",100));
  }
  const prayer = proc("611");
  if (prayer) {
    casts.prayer = { count: Number(prayer.nextStacks), expires: turn + Number(prayer.turns) };
    effect("震天の祈り・光属性攻撃+" + casts.prayer.count * 10 + "%（7T）");
  }
  const justice = proc("1827");
  if (justice) events.push({ kind: "effect", actorPosition: 0, name: "女帝と正義の善意", effect: "justice-heal",
    value: Number(justice.healingCap), healingPercent: Number(justice.healingPercent) });
  const stance = proc("1557");
  if (id === "class4-monk:fixed:1") {
    casts.counter = stance ? { count: Number(stance.counters), expires: turn + Number(stance.turns) }
      : { rank: "monk", count: 3, expires: turn + 2 };
    casts.martialLevel = Math.min(10, (casts.martialLevel ?? 0) + (plus ? 2 : 1));
    effect(name + (stance ? "・反撃5回（3T）" : "・反撃3回（2T）") + "・武芸Lv" + casts.martialLevel);
    warnings.add("修験の構えは単体通常攻撃を回避し、特殊技は実HPが減った打数まで反撃します（暫定）。");
  }
  const swap = protagonist.jobId === "300301" ? proc("1276") : undefined;
  if (id === "class3-gladiator:fixed:1" || id === "class4-chrysaor:fixed:1") {
    if (!companionWeapon(deck)) throw new Error("第2枠に同属性の剣または刀が必要です");
    casts.bladeSwap = true;
    const base = swap ? Number(swap.chargeGain) : plus && id === "class4-chrysaor:fixed:1" ? 30 : 0;
    const gain = chargeGain(base, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect(name + "・次の奥義をコンパニオンに変更" + (gain ? "・ゲージ＋" + gain + "%" : ""),
      "charge-ready", Math.min(100, gauge + gain));
  }
  if (protagonist.jobId === "150401") {
    const gain = chargeGain(10, resolveWeaponAttackSequence(deck).gainModifier + jobGaugeBoost(state, turn));
    effect("太極両義・奥義ゲージ+" + gain + "%", "target-charge", gain);
  }
  if (proc("2590") || (classSkill === "lux" && id === "203621")) effect("復讐者の才賢・" + debuffs.haven());
  if (action.fixedJob && id.endsWith(":fixed:1") && deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "3015")) {
    const hits = firstAbilityProc(withJobCritical(input), state);
    events.push(...hits);
    if (hits.length) {
      const levels = state.weaponLevels ??= {};
      levels.thunderstruck = debuffs.shock(2);
    }
    warnings.add("雷神の威光は4hit後に感電+2を判定し、3Tのアビ与ダメージ+3万と冴手を適用。付与順・敵HP依存・追撃端数は暫定です。");
  }

  if (gear && protagonist.jobId === "260301" && secretGearWeapon(main?.weaponId) === "garrote" && main?.emblem === "天聖") {
    effect(debuffs.applyJobDebuff("garroteAttack"));
    effect(debuffs.applyJobDebuff("garroteDefense"));
  }
  if (protagonist.jobId === "440301" && protagonist.abilityIds?.includes("202761") && id !== "202761")
    casts.bowLevel = Math.min(7, (casts.bowLevel ?? 0) + 1);
  return events.map((e, index) => ({ ...e, sequence: index + 1 }));
}
