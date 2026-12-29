import { characterLb } from "@gbf/calculator/character/characterLimitBonuses.js";
import { chargeGain } from "@gbf/calculator/damage/normal/weaponAttackSequence.js";
import { drainEnemyCt } from "./enemyCt.js";
import { createSelectableJobCatalog } from "@gbf/calculator/catalog/jobCatalogView.js";
import { parseCalculatorDeckConfig } from "@gbf/calculator/deck/calculatorDeckConfig.js";
import { companionWeapon } from "@gbf/calculator/weapon/weaponChargeAttack.js";
import { calculateProfileDamage } from "@gbf/calculator/damage/ability/automaticAbilityDamage.js";
import { resolveDamageCalculationRequest, type NormalAttackCalculationRequest } from "@gbf/calculator/damage/normal/normalAttackCalculationRequest.js";
import { equippedWeaponAction } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { consumeFighterOriginGauge, FIGHTER_ORIGIN_ID } from "@gbf/calculator/protagonist/fighterOriginState.js";
import type { DeckSnapshot } from "@gbf/calculator/types/index.js";
import { countWeaponAbilityHits } from "@gbf/calculator/weapon/weaponEventRules.js";
import { grantCrest, grantEcho, grantOath, grantPartyProtection } from "./weaponBuffs.js";
import type { BattleActionState } from "./battleActionGenerator.js";
import { small, weaponAbilities } from "./weaponAutomaticAbilities.js";
import { grantStats, type DefenseBuffSettings } from "./statBuffs.js";

const lines = (thresholds: number[], rates: number[]) => thresholds.map((threshold, i) => ({ threshold, passRate: rates[i] }));
const damageProfiles: Record<string, { multiplier: number; hits: number; lines: typeof small; source: string }> = {
  "4122": { multiplier: 3, hits: 1, lines: small, source: "knowledge/abilities/ability-effects.json（減衰表は暫定）" },
  "1000": { multiplier: 1, hits: 1, lines: lines([300000,400000,500000], [.7,.4,.1]), source: "2026-09-20 アーマーブレイク実測候補" },
  "200491": { multiplier: 2, hits: 2, lines: lines([300000,400000,500000,1000000], [.5,.3,.05,.01]), source: "knowledge/abilities/ability-effects.json" },
  "203621": { multiplier: 1, hits: 6, lines: small, source: "https://gbf.wiki/Boogeyman" },
  "class4-robin-hood:fixed:1": { multiplier: 1, hits: 5, lines: lines([60000,100000,150000,200000], [.6,.3,.1,.05]),
    source: "https://xn--bck3aza1a2if6kra4ee0hf.gamewith.jp/article/show/221372" },
  "class5-manadiver:fixed:1": { multiplier: 7, hits: 1, lines: lines([600000,700000,800000,1000000], [.7,.5,.05,.01]),
    source: "https://gbf.wiki/Manadiver" },
};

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

// One button press owns the cooldown and trigger dispatch. Repeated damage does not dispatch another use.
export function castWeaponAbility(id: string, calculation: () => NormalAttackCalculationRequest, deck: DeckSnapshot,
  state: BattleActionState, gauge: number, debuffs: ReturnType<typeof import("./weaponDebuffs.js").planDebuffs>, warnings: Set<string>, defeated: number[], target?: number,
  settings: DefenseBuffSettings = {}) {
  const input = calculation();
  const config = parseCalculatorDeckConfig(input.deckConfig);
  const protagonist = config.protagonist;
  const action = equippedWeaponAction(id, protagonist, config.weapons.find(w => w.position === "main"));
  const job = createSelectableJobCatalog().jobs.find(j => j.jobId === protagonist.jobId)?.abilities;
  const entry = job && [...job.fixed, ...job.candidates].find(a => a.id === id);
  if (!action || !entry || (entry.minimumJobLevel ?? 1) > (protagonist.jobLevel ?? 1))
    throw new Error("未装備または未対応の主人公アビリティです");
  const { turn } = state;
  const casts = state.weaponCasts ??= { readyOnTurn: {} };
  if ((casts.readyOnTurn[id] ?? 1) > turn) throw new Error("アビリティは再使用待ちです");
  if (turn < (state.fighterOrigin?.abilities?.woolExpiresOnTurn ?? 0)) throw new Error("ウールヴ中は使用できません");
  const ability = triggers[id] ?? (action.healing ? "healing" : action.dispel ? "dispel" : action.damage ? "damage" : undefined);
  const { weaponEvents } = resolveDamageCalculationRequest({ ...input, weaponSkillState: {
    ...input.weaponSkillState, phase: "ability", ability, charge: gauge, reusable: true,
  } });
  const proc = (skillId: string) => weaponEvents.find(e => e.skillId === skillId)?.values;
  const actionId = action.actionId ?? id;
  if (action.chargeCost && gauge < action.chargeCost) throw new Error(entry.name + "には奥義ゲージ" + action.chargeCost + "%以上が必要です");
  const cooldown = Number(proc("2589")?.cooldown ?? action.cooldown);
  casts.readyOnTurn[id] = turn + cooldown;
  const events: { kind: string; actorPosition: number; name: string; effect?: string; value?: number; chargeCost?: number; gaugeBySlot?: Record<number, number>; healingPercent?: number; hitCount?: number;
    damage?: ReturnType<typeof calculateProfileDamage> | null; weaponSkillId?: string }[] = [];
  const effect = (name: string, type = "weapon-buff", value = 0) => events.push({ kind: "effect", actorPosition: 0, name, effect: type, value });
  const spendCharge = (name: string, chargeCost: number) => events.push({
    kind: "effect", actorPosition: 0, name, effect: "charge-ready", value: gauge - chargeCost, chargeCost,
  });
  const repeat = Number(proc("1009")?.casts ?? 1);
  const phalanx = id === "class4-spartan:fixed:1";
  const plus = (protagonist.masterLevel ?? 0) >= 30;
  effect((phalanx && !plus ? "ファランクスIII" : entry.name) + "・再使用まで" + cooldown + "T");
  if (action.chargeCost) {
    spendCharge("奥義ゲージ消費 " + action.chargeCost + "%", action.chargeCost);
    if (protagonist.jobId === FIGHTER_ORIGIN_ID && state.fighterOrigin)
      state.fighterOrigin = consumeFighterOriginGauge(state.fighterOrigin, action.chargeCost, protagonist.jobLevel ?? 1);
  }
  for (const note of grantStats(state, deck, defeated, actionId, settings, warnings)) effect(note);
  if (phalanx) {
    grantPartyProtection(state, deck, defeated, plus ? "phalanxPlus" : "phalanx");
    effect("味方全体に全属性カット70%" + (plus ? "・ブロック30%" : "") + "（1T）");
    warnings.add("ファランクスIIIの弱体耐性UPは未計算。ブロックとカットは乗算後に切り捨てる暫定処理です。");
  }
  if (actionId === "1600") {
    effect(debuffs.applyJobDebuff("mistAttack"));
    effect(debuffs.applyJobDebuff("mistDefense"));
  }
  if (actionId === "4122") warnings.add("アローレインIIIの減衰表は暫定。攻撃DOWNの基礎成功率は未指定時100%を仮定します。");
  if (action.mainWeapon === "1040115700") warnings.add(entry.name + "は雷神の威光の発動と基本使用間隔のみ計算。アビリティ本体・秘器等の使用条件・再使用短縮は未反映です。");
  if (id === "200551") {
    if (turn < 3 && !proc("1275")?.diptychReadyOnTurn) throw new Error("天聖なしのディプティクは3ターン目から使用可能です");
    if (!companionWeapon(deck)) throw new Error("第2枠に同属性の剣または刀が必要です");
    if (gauge < 20) throw new Error("ディプティクには奥義ゲージ20%以上が必要です");
    casts.diptychUntil = turn + 2;
    spendCharge("ディプティク・再攻撃と追撃20%（2T）", 20);
  }
  if (action.damage) {
    const profile = damageProfiles[actionId];
    const resolveDamage = (request: NormalAttackCalculationRequest) => calculateProfileDamage(request, actionId, { name: entry.name, multiplier: profile.multiplier, characterId: undefined,
      element: "character", source: profile.source, multiplierStatus: "下書き",
      attenuation: { id: actionId, name: entry.name + "（候補）", lines: profile.lines } }, 0, "weapon-ability", profile.hits);
    const initialDamage = resolveDamage(input);
    for (let i = 1; i <= repeat; i++) {
      // A successful first Armor Break also affects the second cast from Hercules.
      const damage = i > 1 && actionId === "1000" ? resolveDamage(calculation()) : initialDamage;
      for (const issue of damage.issues) warnings.add(issue);
      events.push({ kind: "manual-ability", actorPosition: 0, name: entry.name + (repeat > 1 ? " " + i + "/2" : ""), hitCount: profile.hits, damage });
      if (actionId === "1000" || actionId === "4122") effect(debuffs.applyJobDebuff(actionId === "1000" ? "armorDefense" : "rainAttack"));
    }
    Object.assign(state, countWeaponAbilityHits(state.protagonistHitCount, state.mythicalLancerLevel,
      repeat * profile.hits, protagonist.jobId === "190501"));
    if (protagonist.jobId === "430301" && deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "1558"))
      casts.martialLevel = Math.min(10, (casts.martialLevel ?? 0) + 1);
  }
  if (action.dispel) effect(entry.name + "・強化1つ無効化", "dispel");
  if (id === "class5-manadiver:fixed:1" || id === "201861") {
    const label = grantCrest(state, deck, deck.protagonist.elementCode ?? "", defeated);
    if (label) effect("味方全体に" + label + "＋1");
    if (id === "201861") {
      for (const slot of [0, ...deck.characters.filter(c => c.position === "front").map(c => c.slot)]) {
        if (defeated.includes(slot)) continue;
        const buffs = (state.allyBuffs ??= {})[slot] ??= {};
        grantEcho(buffs, id, turn, 3);
      }
      const gaugeBySlot = Object.fromEntries(deck.characters.filter(c => c.position === "front")
        .map(c => [c.slot, chargeGain(30, characterLb(c).gauge)]));
      events.push({ kind: "effect", actorPosition: 0, name: "シークレットトライアド・味方全体のゲージ＋30%",
        effect: "party-charge", value: 30, gaugeBySlot });
      if (state.enemyCt) {
        const ct = state.enemyCt;
        ct.current = Math.min(ct.max, ct.current + 3);
        effect(`シークレットトライアド・敵CT ${ct.current}/${ct.max}`);
      } else warnings.add("敵CT不明のためシークレットトライアドのCT増加は未計算です。");
      warnings.add("シークレットトライアドの追撃は強化数のみ。追撃ダメージと、キャラLB以外のゲージ上昇量補正は未計算です。");
    } else if (state.enemyCt) {
      if (drainEnemyCt(state.enemyCt))
        effect("エーテルサクション・敵CTを1吸収・ゲージ+30%", "charge-ready", Math.min(100, gauge + 30));
      else effect("エーテルサクション・敵CT0で吸収なし");
    } else warnings.add("エーテルサクションのCT吸収と成功時のゲージ上昇は未計算です。");
  }
  if (id === "3021") effect("クリアオール・弱体1つ回復", "party-clear");
  if (id === "203651") {
    if (!target) throw new Error("血の誓印の対象が必要です");
    grantOath(state, deck, target, defeated);
    for (const actorPosition of [0, target])
      events.push({ kind: "effect", actorPosition, name: "血の誓印・最大HPの10%消費", effect: "blood-oath-cost", value: 10 });
    warnings.add("血の誓印のHP消費は切り捨て。2人以上との契約でターン末に全解除し、現在HPの50%を失うと仮定。闇の名声による短縮・奥義追加ダメージは未計算です。");
  }
  if (id === "203631") {
    casts.protection = 2;
    effect("コンチネンタル・テーラー・弱体無効1回", "veil");
  }
  if (id === "203621") casts.dodge = true;
  const prayer = proc("611");
  if (prayer) {
    casts.prayer = { count: Number(prayer.nextStacks), expires: turn + Number(prayer.turns) };
    effect("震天の祈り・光属性攻撃+" + casts.prayer.count * 10 + "%（7T）");
  }
  const heal = proc("1827");
  if (heal) events.push({ kind: "effect", actorPosition: 0, name: "女帝と正義の善意", effect: "justice-heal",
    value: Number(heal.healingCap), healingPercent: Number(heal.healingPercent) });
  const stance = proc("1557");
  if (stance) {
    casts.counter = { count: Number(stance.counters), expires: turn + Number(stance.turns) };
    casts.martialLevel = Math.min(10, (casts.martialLevel ?? 0) + ((protagonist.masterLevel ?? 0) >= 30 ? 2 : 1));
    effect("修験の構え・反撃5回（3T）");
  }
  const swap = proc("1276");
  if (swap) {
    if (!companionWeapon(deck)) throw new Error("第2枠に同属性の剣または刀が必要です");
    casts.bladeSwap = true;
    effect("双剣の賦性・次の奥義ダメージ+30%／上限+15%（コンパニオン・1回）", "charge-ready", gauge + Number(swap.chargeGain));
  }
  if (proc("2590")) effect("復讐者の才賢・" + debuffs.haven());
  if (action.fixedJob && id.endsWith(":fixed:1") && deck.effectiveWeaponSkillEffects?.some(e => e.sourceSkillId === "3015")) {
    const hits = firstAbilityProc(input, state);
    events.push(...hits);
    if (hits.length) {
      const levels = state.weaponLevels ??= {};
      levels.thunderstruck = debuffs.shock(2);
    }
    warnings.add("雷神の威光は4hit後に感電+2を判定し、3Tのアビ与ダメージ+3万と冴手を適用。付与順・敵HP依存・追撃端数は暫定です。");
  }
  warnings.add("主人公アビの特殊技での即時再使用など、一部効果は未対応です。");
  return events.map((e, index) => ({ ...e, sequence: index + 1 }));
}
