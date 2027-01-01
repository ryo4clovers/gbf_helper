import { type MechanicAction, maneuvers, companionAction } from "@gbf/calculator/protagonist/mechanic.js";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { ANILA } from "@gbf/calculator/character/windSupport.js";
import { windAbilities, windAbilityIssue, type WindAbilityId } from "@gbf/calculator/character/windAbilities.js";
import { crestByElement, openingCrestElement } from "@gbf/battle/weaponBuffs.js";
import { shorted } from "@gbf/battle/statBuffs.js";
import { mysticCast } from "@gbf/calculator/protagonist/mystic.js";
import { grandeDaBonus, requiresAmmunition, emblemMainSkill, isWasserspeier, boutSkills, tempestCost, bladeResonance, ensembleCost, spiritSeals, equippedWeaponAction, jobAbilityName, splittingSpirit, wizardInitialTurn } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { abilityIssue } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import type { Payload } from "@gbf/ui/payload";
import { ilsaNames } from "../shared/fullAuto.js";

export type AbilityContext = {
  deck: Payload;
  protagonistAbilities: Payload[];
  fighterEnabled: boolean;
  formationFighterLoadout: string[];
  autoCharacters?: Record<string, { masterId: string; styleId?: number }>;
  hasCompanion?: boolean;
  mainWeaponKind?: string;
  initialLancerLevel?: number;
  harpMembers?: string[];
  omenRequirement?: number;
  mechanicAction?: MechanicAction;
  manatura?: string;
};

export function isIlsa(member: Payload) {
  return resolveCharacterModelId(member.id) === "3040456000";
}

// At least one participant must be in front. Any selected reserve must be ready to enter.
export function tacticsTargets(state: Payload, first?: number) {
  const reserves = state.reserves ?? [];
  const alive = [...state.party, ...reserves].filter(m => m.hp > 0 && m.hasStats !== false);
  if (first === undefined) return alive.length > 1 ? alive : [];
  const fromBack = reserves.some((m: Payload) => m.slot === first);
  return alive.filter(m => m.slot !== first && !(fromBack && reserves.includes(m)));
}

// Manual buttons and full auto must check the same live state, including shared cooldowns.
export function battleAbility(state: Payload, member: Payload, index: number,
  { deck, protagonistAbilities, fighterEnabled, formationFighterLoadout, mechanicAction, hasCompanion, mainWeaponKind, initialLancerLevel, harpMembers, omenRequirement, manatura }: AbilityContext) {
  const number = index + 1;
  const fighter = state.actionState?.fighterOrigin,
    fa = fighter?.abilities;
  const abilitySeal = member.debuffs?.some((d: Payload) => d.training && d.status === "1111");
  const sealed = abilitySeal || member.af?.quirk === "fang" || member.quirk?.stoneTurn === state.turn;
  const blocked = sealed || member.hp <= 0 || state.enemy.hp <= 0;
  let label = "ABILITY " + number,
    condition: string | undefined,
    title = "手動アビリティは未対応です。対応済みの自動アビリティは攻撃後に実行します",
    action: Payload | undefined;
  if (state.actionState?.weaponCasts?.bout) {
    if (member.slot) return { label, condition: "取組中", title: "取組中は参加できません", action: undefined };
    const skill = boutSkills[index];
    const used = state.actionState.weaponCasts.readyOnTurn[skill.id];
    return { label: skill.name + (used ? "（使用済み）" : ""), title: skill.description,
      action: used || blocked ? undefined : { kind: "weapon-ability", abilityId: skill.id } as Payload };
  }
  const model = member.slot ? resolveCharacterModelId(member.id) : undefined;
  const windId = (Object.keys(windAbilities) as WindAbilityId[]).find(id =>
    windAbilities[id].owner === model && windAbilities[id].number === number);
  if (windId) {
    const profile = windAbilities[windId];
    const group = "group" in profile ? profile.group : model === ANILA ? "anila" : "grimnir";
    const ready = state.actionState?.windReady?.[group] ?? 1;
    const level = deck.characters.find((c: Payload) => c.slot === (member.backSlot ?? member.slot))?.level ?? 0;
    const issue = level < 80 ? "Lv80以上" : windAbilityIssue(windId, state.turn, ready, state.actionState?.gale?.level ?? 0);
    label = profile.name;
    condition = sealed ? "封印中" : issue;
    title = profile.name + "　" + profile.description;
    if (windId === "espoir") title += "。攻撃時は「攻撃先と被攻撃時の効果」で行動未対応の前衛を「被攻撃のみ検証」に設定してください";
    if (!blocked && !issue) action = { kind: "wind-ability", characterSlot: member.slot, abilityId: windId };
    if (windId === "222331" && state.actionState?.allyBuffs?.[member.slot]?.["6945"]) label += "（全体）";
  } else if (isIlsa(member)) {
    const remaining = Math.max(0, (state.actionState?.ilsa?.readyOnTurn[number - 1] ?? 1) - state.turn);
    title = ilsaNames[index];
    label = title;
    const level = deck.characters.find((c: Payload) => c.slot === (member.backSlot ?? member.slot))?.level ?? 0;
    condition = sealed ? "封印中" : level < 80 ? "Lv80以上" : remaining ? `あと${remaining}T` : undefined;
    if (!blocked && !condition)
      action = { kind: "ilsa-ability", characterSlot: member.slot, ability: number };
  } else if (member.slot === 0) {
    const a = protagonistAbilities[index],
      id = a.engineId;

    const weaponAction = a.id && equippedWeaponAction(a.id, deck.protagonist, deck.weapons.find((w: Payload) => w.position === "main"));
    if (weaponAction) {
      const diptych = a.id === "200551";
      const main = deck.weapons.find((w: Payload) => w.position === "main");
      let wizardBurst = state.actionState?.weaponCasts?.wizardBurst;
      if (state.turn === 1 && !wizardBurst && deck.protagonist.jobId === "130501" && weaponAction.initialTurn) {
        const stone = deck.summons?.find((s: Payload) => s.position === "main");
        const crest = stone && openingCrestElement(stone.summonId,stone.uncapLevel,stone.level);
        wizardBurst = 6 - Number(!!crest && crest === deck.protagonist.elementCode) - Number(manatura === "hexa");
      }
      const ready = diptych && !(isWasserspeier(main?.weaponId) && main?.emblem === "天聖" && deck.protagonist.jobId === "300301") ? 3 :
        a.id === "204621" ? state.actionState?.weaponCasts?.ranger?.standby ?? 31 :
        a.id === "203541" ? state.actionState?.weaponCasts?.boutStandby ?? weaponAction.initialTurn ?? 11 :
        wizardInitialTurn(a.id, weaponAction.initialTurn, wizardBurst);
      const remaining = Math.max(0, (state.actionState?.weaponCasts?.readyOnTurn[a.id] ?? ready) - state.turn);
      const cost = diptych ? 20 : weaponAction.chargeCost ?? 0;
      const parts = state.actionState?.weaponCasts?.companion;
      const maneuver = a.id === "ex1-mechanic:fixed:2" ? maneuvers[parts ? companionAction(parts) : mechanicAction ?? "attack"] : undefined;
      const requiresCompanion = diptych || a.id === "202951" || a.id === "200521" || a.id === "200541" || a.id === "class4-chrysaor:fixed:1" || a.id === "class3-gladiator:fixed:1";
      const conversion = (weaponAction.actionId ?? a.id) === "7233" ? splittingSpirit(member.hp, member.charge, main?.weaponId,
        deck.protagonist.jobId === "130501" || shorted(state.actionState,0,state.turn)) : undefined;
      const resonance = (weaponAction.actionId ?? a.id) === "ex1-sword-saint:fixed:2" && bladeResonance(deck.weapons.find((w: Payload) => w.position === "main")?.weaponId);
      const crests = state.actionState?.allyBuffs?.[0]?.[crestByElement[deck.protagonist.elementCode]]?.count ?? 0;
      const seals = spiritSeals(deck.protagonist.jobId, state.actionState?.weaponCasts?.talismans);
      const arpaCost = ensembleCost(deck.weapons.find((w: Payload) => w.position === "main")?.weaponId);
      const reserve = state.reserves?.find((m: Payload) => m.hp > 0);
      const switchSelf = ["202751","203111","6200"].includes(a.id);
      const reason = abilityIssue(a, deck.protagonist) ||
        (a.id === "202751" && deck.characters.some((c:Payload) => resolveCharacterModelId(c.characterId) === "3030182000") ? "ルリア編成中" : "") ||
        (switchSelf && !reserve ? "サブが必要" : "") ||
        (switchSelf && !reserve?.hasStats && reserve?.hasStats !== undefined ? "サブのHP・ATKを設定" : "") ||
        (a.id === "6205" && !tacticsTargets(state).length ? reserve ? "サブのHP・ATKを設定" : "交代相手が必要" : "") ||
        (deck.protagonist.abilityIds?.includes("202511") ? "ヒール・タイム発動中" : "") ||
        (a.id === "203891" && (state.actionState?.weaponCasts?.arpa ?? 0) < arpaCost ?
          `アルパ${state.actionState?.weaponCasts?.arpa ?? 0}/${arpaCost}・FCで増加` : "") ||
        (a.id === "7500" && state.actionState?.weaponCasts?.rupies >= 100000 ? "累計10万ルピ使用済み" : "") ||
        (a.id === "202491" && !state.actionState?.weaponCasts?.tagStart && !state.party.some((m:Payload) => m.slot && m.hp > 0) ? "相手が必要" : "") ||
        (a.id === "204081" && (state.actionState?.mythicalLancerLevel ?? initialLancerLevel ?? 0) < 5 ? "神伝の槍手Lv5必要" : "") ||
        (a.id === "203661" && !state.actionState?.statBuffs?.some((b:Payload) => b.frame === "pledge" && b.amount === 5) ? "宣誓Lv5必要" : "") ||
        (a.id === "202091" && !state.actionState?.weaponCasts?.bloodRage && member.hp * 4 <= member.maxHp ? "HP25%超が必要" : "") ||
        (a.id === "202761" && state.actionState?.weaponCasts?.bowLevel !== 7 ? "義弓Lv7必要" : "") ||
        (a.id === "202471" && ![0,2,4].some(i => state.actionState?.weaponCasts?.circles?.[i] === 2 && state.actionState?.weaponCasts?.circles?.[i+1] === 2) ? "対応する2属性の魔法陣が各2必要" : "") ||
        (a.id === "204230" && crests !== 10 ? "自属性刻印10必要" : "") ||
        (a.id === "202941" && crests < 5 ? "自属性刻印5必要" : "") ||
        (requiresAmmunition(a.id) && state.actionState?.weaponCasts?.ammo?.left === 0 ? "弾切れ" : "") ||
        ((state.actionState?.weaponCasts?.abilityLock ?? 0) > state.turn ? "アビリティ使用不可" : "") ||
        (a.id === "203471" && !omenRequirement ? "予兆を設定" : "") ||
        mysticCast(deck.protagonist, state.actionState?.weaponCasts?.mystic, weaponAction.actionId ?? a.id, member.charge, main?.weaponId)?.issue ||
        ((weaponAction.actionId ?? a.id) === "ex1-sword-saint:fixed:2" && !resonance ? "この武器の共鳴は未対応" : "") ||
        (a.id === "202411" && (state.actionState?.weaponCasts?.bladeEnergy ?? 0) < 8 ? "剣気8必要" : "") ||
        (a.id === "202441" && (state.actionState?.weaponCasts?.bladeEnergy ?? 0) < 15 ? "剣気15必要" : "") ||
        (a.id === "1148" && state.actionState?.weaponCasts?.twilightUntil > (state.actionState?.elapsedSeconds ?? 0) ? "フィールド展開中" : "") ||
        (a.id === "1143" && state.actionState?.weaponCasts?.chaosUntil > (state.actionState?.elapsedSeconds ?? 0) ? "フィールド展開中" : "") ||
        (a.id === "202891" && state.actionState?.statBuffs?.some((b: Payload) => b.frame === "arcane") ? "魔術結界展開中" : "") ||
        (resonance && (state.actionState?.weaponCasts?.bladeEnergy ?? 0) < resonance.cost ? "剣気" + resonance.cost + "必要" : "") ||
        (a.id === "200641" && state.actionState?.weaponCasts?.execution !== 10 ?
          deck.protagonist.jobId === "260201" ? "執行Lv10必要・トーメンターで獲得" : "執行Lv10必要" : "") ||
        (a.id === "202991" && state.party.some((p: Payload) => p.hp > 0 && p.charge < 30) ? "全員のゲージ30%以上必要" : "") ||
        (a.id === "203021" && !state.party.some((p: Payload) => p.slot && p.hp && harpMembers?.includes(p.id)) ? "楽器得意の仲間が必要" : "") ||
        (a.id === "200181" && member.hp < 1000 ? "HP1000必要" : "") ||
        (a.id === "200181" && state.actionState?.weaponCasts?.companion?.energy >= 10 + state.actionState?.weaponCasts?.companion?.tankChips ? "エネルギー満タン" : "") ||
        ((a.id === "ex1-mechanic:fixed:2" || a.id === "200181") && !state.actionState?.weaponCasts?.companion?.energy ? "起動が必要" : "") ||
        (maneuver && parts?.energy < maneuver.energy ? "EN" + maneuver.energy + "必要" : "") ||
        (a.id === "202481" && !state.actionState?.weaponCasts?.circles?.every((n: number) => n > 0) ? "全属性の魔法陣が必要" : "") ||
        (a.id === "200401" && deck.protagonist.jobId === "210201" ? "魔法陣が必要・魔法戦士で獲得" : "") ||
        (a.id === "200401" && !state.actionState?.weaponCasts?.circles?.some(Boolean) && (state.turn > 1 || (deck.protagonist.masterLevel ?? 0) < 20 || state.actionState?.weaponCasts?.circles) ? "魔法陣が必要" : "") ||
        (a.id === "202141" && state.actionState?.weaponCasts?.yashiori !== 8 ? "八塩折Lv8が必要" : "") ||
        (["202141","203181","class4-yamato:fixed:1"].includes(a.id) && state.actionState?.weaponCasts?.interruptedTurn === state.turn ? "予兆中断済み" : "") ||
        (["202141","203181","class4-yamato:fixed:1"].includes(a.id) && !(Number.isInteger(omenRequirement) && Number(omenRequirement) > 0) ? "予兆条件を入力" : "") ||
        (a.id === "202211" && mainWeaponKind !== "8" ? "メインに弓が必要" : "") ||
        (a.id === "203401" && mainWeaponKind !== "3" ? "メインに槍が必要" : "") ||
        (a.id === "203411" && mainWeaponKind !== "6" ? "メインに銃が必要" : "") ||
        (a.id === "200701" && (state.actionState || emblemMainSkill(deck.protagonist.jobId, main?.weaponId) !== "helmholtz") &&
          !state.actionState?.statBuffs?.some((b: Payload) => b.frame === "feedback" && b.amount > 0 &&
            state.party.some((ally: Payload) => ally.slot === b.slot && ally.hp > 0)) ? "魂の解放が必要" : "") ||
        (a.id === "203041" && (state.actionState?.weaponCasts?.martialLevel ?? 0) < 5 ? "武芸Lv5必要" : "") ||
        (a.id === "203531" && member.hp <= Math.floor(member.maxHp * tempestCost(deck.weapons.find((w: Payload) => w.position === "main")?.weaponId) / 100) ? "消費HPが不足" : "") ||
        (a.id === "ex1-dancer:fixed:1" && member.maxHp === 1 ? "最大HPが1のため使用不可" : "") ||
        (a.id === "201101" && !state.actionState?.weaponCasts?.cells ? "マシンセル不足" : "") ||
        (a.id === "202711" && !state.items.curePotion ? "キュアポーション不足" : "") ||
        (a.id === "class5-king:fixed:1" && !hasCompanion ? "同属性の短剣と銃が必要" : "") ||
        (a.id === "class5-mariachi:fixed:1" && !hasCompanion ? "同属性の楽器2本が必要" : "") ||
        (a.id === "203443" && seals < 7 ? (deck.protagonist.jobId === "150401" ? `霊符${seals}/7枚` : "霊符7枚必要・陰陽師で獲得") : "") ||
        (a.id === "class5-onmyoji:fixed:1" && seals < 5 ? `霊符${seals}/5枚` : "") ||
        (requiresCompanion && !hasCompanion ? hasCompanion === undefined && deck.weapons.some((w: Payload) => w.position === "grid" && w.slot === 2)
          ? "第2枠の確認には編成画面から開き直してください" : "第2枠に同属性の剣か刀が必要" : "") ||
        (a.id === "201021" && state.party.some((p: Payload) => p.hp > 0 &&
          !state.actionState?.statBuffs?.some((b: Payload) => b.slot === p.slot && b.frame === "dance" && b.amount === 10)) ? "全員舞踏Lv10必要" : "") ||
        (weaponAction.once && state.actionState?.weaponCasts?.readyOnTurn[a.id] ? "使用済み" : "") ||
        (member.charge < cost ? "ゲージ" + cost + "%必要" : "") ||
        (state.turn < (state.actionState?.weaponCasts?.woolUntil ?? fa?.woolExpiresOnTurn ?? 0) ? "ウールヴ中" : remaining ? "あと" + remaining + "T" : "") ||
        conversion?.issue;
      const name = maneuver ? maneuver.name + "マニューバ" : a.id === "203450" && state.actionState?.weaponCasts?.weaponCharge === 5 ? "アームズ・ディスチャージ"
        : a.id === "203443" && state.actionState?.weaponCasts?.realm === 2 ? "五行封印" : a.name;
      label = jobAbilityName(a.id, name, deck.protagonist.masterLevel, deck.protagonist.jobLevel) + (reason ? "（" + reason + "）" : "");
      title = reason || weaponAction.description || (weaponAction.mainWeapon === "1040115700" ? "雷神の威光と基本使用間隔のみ計算" : "武器連動・再使用間隔を計算。アビリティ本体の効果は一部対応");
      if (!reason && mainWeaponKind && (weaponAction.actionId ?? a.id) === "266")
        title = `味方全体のDA率＋${grandeDaBonus(deck.protagonist.jobId, mainWeaponKind)}ポイント（3T）`;
      if (!reason && conversion) title = `HPを${conversion.hpCost}消費、奥義ゲージ${member.charge}%→${conversion.charge}%` +
        (conversion.charge === member.charge ? "（上昇不可）" : "");
      if (!blocked && !reason) action = { kind: "weapon-ability", abilityId: a.id, ...(switchSelf ? {exchange: [0, reserve.slot]} : {}) };
    } else if (fighterEnabled && id) {
      const loadout = formationFighterLoadout;
      const readyIndex = id === "weapon-burst" ? 0 : id === "beast-fang" ? 1 : 2;
      const remaining = Math.max(0, (fa?.readyOnTurn[readyIndex] ?? 1) - state.turn);
      const reason = member.hp <= 0 ? "戦闘不能"
        : state.enemy.hp === 0 ? "敵撃破済み"
        : state.turn < (fa?.woolExpiresOnTurn ?? 0) ? "ウールヴ中は手動使用不可"
        : id !== "weapon-burst" && !loadout.includes(id) ? "未装備"
        : id !== "unlimited-boost" && remaining > 0 ? `再使用まで${remaining}T`
        : id === "ulfhedinn" && member.charge !== 100 ? "奥義ゲージ100%が必要"
        : id === "unlimited-boost" && fa?.unlimitedUsed ? "使用済み"
        : id === "unlimited-boost" && fighter?.level !== 5 ? "闘心Lv5が必要"
        : "";
      title = `${reason ? `${reason}。` : ""}${a.battleStatus ?? "闘心とアビリティ効果を暫定計算"}`;
      label = reason ? `${a.name}（${reason}）` : a.name;

      if (!blocked && !reason) action = { kind: "fighter-ability", ability: id };
    } else {
      const issue = abilityIssue(a, deck.protagonist);
      label = a.name + (issue ? `（${issue}）` : !a.engineId && a.name !== "未装備" ? "（未実装）" : "");
      title = issue || a.battleStatus;
    }
  }
  if (abilitySeal) return { label, condition: "封印中", title: "アビリティ封印中", action: undefined, windId };
  return { label, condition, title, action, windId };
}
