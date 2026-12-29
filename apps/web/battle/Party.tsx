import { rescueNames } from "@gbf/battle/artifactTriggers.js";
import { actionBonuses } from "@gbf/calculator/character/artifactActions.js";
import { abilityArtifactBonuses, chargeSpentSupplemental } from "@gbf/calculator/character/characterArtifact.js";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";
import { windAbilities, windAbilityIssue, type WindAbilityId } from "@gbf/calculator/character/windAbilities.js";
import { HeartPulse, Crosshair, Crown, Sparkles, Swords, UserRound } from "lucide-react";
import { icons as abilityIcons } from "../../../data/catalog/character-ability-icons.v1.json";
import { useId, useRef, useState, type ButtonHTMLAttributes } from "react";
import type { Payload } from "@gbf/ui/payload";
import {
  setup,
  setupStatIssues,
  formationFighterLoadout,
  protagonistAbilities,
  fighterEnabled,
  isIlsa,
  attack,
} from "./session.js";
import { crestByElement, crestStatus, crestStatuses, hasOath, oathStatus, openingCrestElement, rhomphaiaStatuses } from "@gbf/battle/weaponBuffs.js";
import { initialAssassin } from "@gbf/battle/weaponAssassin.js";
import { equippedWeaponAction } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { statStatuses } from "@gbf/battle/statBuffs.js";
import { StatusEffects, type StatusEffectInfo } from "./StatusEffect";
import { abilityIssue } from "@gbf/calculator/protagonist/protagonistAbilities.js";
import { numberFormat } from "./simulation.js";
export const elementMeta: Record<string,{name:string;color:string}> = {
  1: { name: "火", color: "#d84b3e" },
  2: { name: "水", color: "#267dcc" },
  3: { name: "土", color: "#9b6a28" },
  4: { name: "風", color: "#278b5c" },
  5: { name: "光", color: "#b98b10" },
  6: { name: "闇", color: "#6b43a9" },
  7: { name: "無属性", color: "#777" },
};
export function percent(current: number, maximum: number) {
  return maximum <= 0 ? 0 : Math.max(0, Math.min(100, (current / maximum) * 100));
}

function OathAbility({ state, action, label }: { state: Payload; action?: Payload; label: string }) {
  const [slot, setSlot] = useState("");
  const mc = state.party[0];
  const candidates = state.party.filter((ally: Payload) => ally.slot > 0 && ally.hp > ally.maxHp / 10 &&
    (!mc.elementCode || !ally.elementCode || ally.elementCode === mc.elementCode));
  const eligible = candidates.some((c: Payload) => String(c.slot) === slot);
  const enabled = !!action && mc.hp > mc.maxHp / 10 && candidates.length > 0;
  return (
    <div className="oath-ability">
      <select aria-label="血の誓印を結ぶ前衛" value={eligible ? slot : ""} disabled={!enabled}
        onChange={e => setSlot(e.target.value)}>
        <option value="">{!candidates.length ? "同属性の対象なし" : mc.hp <= mc.maxHp / 10 ? "主人公HP不足" : "血の誓印の対象を選択"}</option>
        {candidates.map((c: Payload) => <option key={c.slot} value={c.slot}>
          前衛{c.slot} {c.name}{hasOath(state.actionState ?? {}, c.slot) ? "（契約中）" : ""}
        </option>)}
      </select>
      <button type="button" className="ability-button" disabled={!eligible || !enabled}
        title="主人公と対象が最大HPの10%を消費。2人以上と結ぶとターン末に全解除して反動ダメージ"
        onClick={() => attack(false, { ...action, characterSlot: Number(slot) })}>{label}</button>
    </div>
  );
}

function MemberArt({ member }: {member: Payload}) {
  const model = member.slot === 0 ? setup.request.deckConfig.protagonist.jobId : resolveCharacterModelId(member.id);
  const portrait = /^\d+$/.test(model) ? `/images/${member.slot === 0 ? "job" : "character"}/${model}_01.jpg` : undefined;
  return (
    <span className="member-art" aria-hidden="true">
      {member.slot === 0 ? <Crown /> : <UserRound />}
      {portrait && <img src={portrait} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
    </span>
  );
}

function AbilityIcon({ id }: {id: WindAbilityId}) {
  if (id === "espoir") return <HeartPulse size={20} aria-hidden />;
  return <img src={"/images/" + abilityIcons[id]} alt="" onError={e => { e.currentTarget.hidden = true; }} />;
}

function AbilityLabel({ name, condition }: { name: string; condition?: string }) {
  return <span>{name}{condition && <small className="ability-condition">{condition}</small>}</span>;
}

type PartyTargetProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  party: Payload[];
  actionName: string;
  description: string;
  healing?: boolean;
  onTarget: (slot: number) => void;
};

export function PartyTargetButton({ party, actionName, description, healing, onTarget, children, disabled, ...button }: PartyTargetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const living = party.filter(ally => ally.hp > 0);
  return <>
    <button {...button} type="button" disabled={disabled || !living.length} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      {children}
    </button>
    <dialog className="ability-target" ref={dialog} aria-labelledby={heading}>
      <h2 id={heading}>{actionName}の対象を選択</h2>
      <p>{description}</p>
      <div>
        {living.map(ally => (
          <button key={ally.slot} type="button" data-target-slot={ally.slot}
            disabled={disabled || (healing && ally.hp >= ally.maxHp)}
            onClick={() => {
              dialog.current?.close();
              onTarget(ally.slot);
            }}>
            <MemberArt member={ally} />
            {ally.slot ? ally.name : "主人公"}
            {healing && <>
              <span className="hp-bar party-hp"><span style={{ width: percent(ally.hp, ally.maxHp) + "%" }} /></span>
              <small className="party-values">{ally.hp >= ally.maxHp ? "HP満タン" :
                numberFormat.format(ally.hp) + " / " + numberFormat.format(ally.maxHp)}</small>
            </>}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => dialog.current?.close()}>キャンセル</button>
    </dialog>
  </>;
}

function Ability({ member, state, actionPending, index }: {member:Payload;state:Payload;actionPending:boolean;index:number}) {
  const number = index + 1;
  const fighter = state.actionState?.fighterOrigin,
    fa = fighter?.abilities;
  const sealed = member.af?.quirk === "fang" || member.quirk?.stoneTurn === state.turn;
  const blocked = sealed || setupStatIssues.length > 0 || actionPending || member.hp <= 0 || state.enemy.hp <= 0;
  let label = "ABILITY " + number,
    condition: string | undefined,
    title = "手動アビリティは未対応です。対応済みの自動アビリティは攻撃後に実行します",
    action: Payload | undefined;
  const model = member.slot ? resolveCharacterModelId(member.id) : undefined;
  const IlsaIcon = isIlsa(member) ? [Sparkles, Crosshair, Swords][index] : undefined;
  const windId = (Object.keys(windAbilities) as WindAbilityId[]).find(id =>
    windAbilities[id].owner === model && windAbilities[id].number === number);
  if (windId) {
    const profile = windAbilities[windId];
    const group = "group" in profile ? profile.group : model === ANILA ? "anila" : "grimnir";
    const ready = state.actionState?.windReady?.[group] ?? 1;
    const level = setup.request.deckConfig.characters.find((c: Payload) => c.slot === (member.backSlot ?? member.slot))?.level ?? 0;
    const issue = level < 80 ? "Lv80以上" : windAbilityIssue(windId, state.turn, ready, state.actionState?.gale?.level ?? 0);
    label = profile.name;
    condition = sealed ? "封印中" : issue;
    title = profile.name + "　" + profile.description;
    if (windId === "espoir") title += "。攻撃時は「攻撃先と被攻撃時の効果」で行動未対応の前衛を「被攻撃のみ検証」に設定してください";
    if (!blocked && !issue) action = { kind: "wind-ability", characterSlot: member.slot, abilityId: windId };
    if (windId === "222341") return (
      <PartyTargetButton party={state.party} actionName={profile.name} description={profile.description}
        className="ability-button" title={title}
        data-wind-ability={windId} disabled={!action}
        onTarget={targetSlot => attack(false, { ...action, targetSlot })}>
        <AbilityIcon id={windId} /><AbilityLabel name={label} condition={condition} />
      </PartyTargetButton>
    );
    if (windId === "222331" && state.actionState?.allyBuffs?.[member.slot]?.["6945"]) label += "（全体）";
  } else if (isIlsa(member)) {
    const remaining = Math.max(0, (state.actionState?.ilsa?.readyOnTurn[number - 1] ?? 1) - state.turn);
    const names = ["ウォー・エターナル", "ウェイジズ・オブ・シン", "ディヴァ・サタニカ"];
    title = names[number - 1];
    label = title;
    if (remaining) condition = `あと${remaining}T`;

    if (!blocked && !remaining)
      action = { kind: "ilsa-ability", characterSlot: member.slot, ability: number };
  } else if (member.slot === 0) {
    const a = protagonistAbilities[index],
      id = a.engineId;
    const deck = setup.request.deckConfig;
    const weaponAction = a.id && equippedWeaponAction(a.id, deck.protagonist, deck.weapons.find((w: Payload) => w.position === "main"));
    if (weaponAction) {
      const diptych = a.id === "200551";
      const ready = diptych && deck.weapons.find((w: Payload) => w.position === "main")?.emblem !== "天聖" ? 3 : 1;
      const remaining = Math.max(0, (state.actionState?.weaponCasts?.readyOnTurn[a.id] ?? ready) - state.turn);
      const cost = diptych ? 20 : weaponAction.chargeCost ?? 0;
      const reason = abilityIssue(a, deck.protagonist) || (member.charge < cost ? "ゲージ" + cost + "%必要" : "") || (state.turn < (fa?.woolExpiresOnTurn ?? 0) ? "ウールヴ中" :
        remaining ? "あと" + remaining + "T" : "");
      const basicPhalanx = a.id === "class4-spartan:fixed:1" && (deck.protagonist.masterLevel ?? 0) < 30;
      label = (basicPhalanx ? "ファランクスIII" : a.name) + (reason ? "（" + reason + "）" : "");
      title = reason || weaponAction.description || (weaponAction.mainWeapon === "1040115700" ? "雷神の威光と基本使用間隔のみ計算" : "武器連動・再使用間隔を計算。アビリティ本体の効果は一部対応");
      if (!blocked && !reason) action = { kind: "weapon-ability", abilityId: a.id };
      if (a.id === "203651") return <OathAbility {...{ state, action, label }} />;
    } else if (fighterEnabled && id) {
      const loadout = formationFighterLoadout;
      const readyIndex = id === "weapon-burst" ? 0 : id === "beast-fang" ? 1 : 2;
      const remaining = Math.max(0, (fa?.readyOnTurn[readyIndex] ?? 1) - state.turn);
      const reason = setupStatIssues.length
        ? "編成設定を確認"
        : actionPending
          ? "処理中"
          : member.hp <= 0
            ? "戦闘不能"
            : state.enemy.hp === 0
              ? "敵撃破済み"
              : state.turn < (fa?.woolExpiresOnTurn ?? 0)
                ? "ウールヴ中は手動使用不可"
                : id !== "weapon-burst" && !loadout.includes(id)
                  ? "未装備"
                  : id !== "unlimited-boost" && remaining > 0
                    ? `再使用まで${remaining}T`
                    : id === "ulfhedinn" && member.charge !== 100
                      ? "奥義ゲージ100%が必要"
                      : id === "unlimited-boost" && fa?.unlimitedUsed
                        ? "使用済み"
                        : id === "unlimited-boost" && fighter?.level !== 5
                          ? "闘心Lv5が必要"
                          : "";
      title = `${reason ? `${reason}。` : ""}状態と発動のみ対応・数値効果未計算`;
      label = reason ? `${a.name}（${reason}）` : a.name;

      if (!reason) action = { kind: "fighter-ability", ability: id };
    } else {
      const issue = abilityIssue(a, setup.request.deckConfig.protagonist);
      label = a.name + (issue ? `（${issue}）` : !a.engineId && a.name !== "未装備" ? "（未実装）" : "");
      title = issue || a.battleStatus;
    }
  }
  return (
    <button
      type="button"
      className="ability-button"
      data-wind-ability={windId}
      disabled={!action}
      title={title}
      onClick={() => attack(false, action)}
    >
      {windId && <AbilityIcon id={windId} />}
      {IlsaIcon && <IlsaIcon size={20} aria-hidden />}
      {member.slot === 0 && protagonistAbilities[index]?.imageUrl &&
        <img src={protagonistAbilities[index].imageUrl} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
      <AbilityLabel name={label} condition={condition} />
    </button>
  );
}
// Preview opening effects only until the first action returns authoritative battle state.
// Do not send a partial actionState to the simulator or reapply these on later turns.
function openingEffects(party: Payload[]) {
  const { deckConfig, weaponSkillState } = setup.request;
  const main = deckConfig.weapons.find((w: Payload) => w.position === "main");
  const summon = deckConfig.summons.find((s: Payload) => s.position === "main");
  const crest = summon && openingCrestElement(summon.summonId, summon.uncapLevel, summon.level);
  const wind = party.filter(m => m.elementCode === "4").map(m => m.slot);
  return {
    crest,
    assassin: main?.weaponId === "1040217400"
      ? initialAssassin(main.level ?? 1, wind, weaponSkillState?.stacks?.["1930"]) : undefined,
  };
}

function memberBuffs(state: Payload, member: Payload) {
  const opening = state.turn === 1 && !state.actionState ? openingEffects(state.party) : undefined;
  const buffs: StatusEffectInfo[] = crestStatuses(state.actionState?.allyBuffs, member.slot);
  if (opening?.crest && member.elementCode === opening.crest)
    buffs.push(crestStatus(crestByElement[opening.crest], 1));
  const add = (label: string, status?: string) => buffs.push({ label, status });
  buffs.push(...statStatuses(state.actionState ?? {}, member.slot, state.turn));
  if (hasOath(state.actionState ?? {}, member.slot)) add("血の誓印", oathStatus);
  const sharp = state.actionState?.assassin ?? opening?.assassin;
  if (member.slot === 0 && sharp?.level > 0) add("稲妻Lv" + sharp.level, "7687_" + sharp.level);
  if (sharp?.once.includes(member.slot)) add("攻撃大幅UP 100%（1回）");
  if (sharp?.fullTurn.includes(member.slot)) add("攻撃大幅UP 30%（1T）", "1053");
  if (state.actionState?.narmayaDoubleTurn === state.turn && resolveCharacterModelId(member.id) === NARMAYA)
    add("胡蝶刃・屠龍・2回行動");
  const gale = state.actionState?.gale;
  // Observed 67961 … 67969, 679610. At zero the icon disappears.
  if (gale?.slot === member.slot && gale.level > 0) add("颶風Lv" + gale.level, "6796" + gale.level);
  if (state.actionState?.allyBuffs?.[member.slot]?.["6945"]) add("夏雲奇峰・次回全体化", "6945");
  if (state.actionState?.allyBuffs?.[member.slot]?.["1405_21"]) add("完全回避 1回", "1405_21");
  if (state.actionState?.windField) add("輝羅･神聖滅闇晄・与ダメージ上昇（敵最大HPの1%、最大3万・永続）", state.actionState.windField);
  const remaining = (end: number) => " あと" + (end - state.turn) + "T";
  if (sharp?.counterUntil[member.slot] > state.turn) add("稲妻の連撃・反撃1回" + remaining(sharp.counterUntil[member.slot]));
  if (member.slot === 0 && sharp?.rest) add("次の攻撃行動なし");
  if (member.slot === 0 && sharp?.doubleStrike) add("稲妻の連撃・2回行動");
  if (member.veil) add("弱体無効 残り1回", "1003");
  for (const effect of member.debuffs ?? [])
    add((effect.name ?? "弱体効果") + (effect.expiresOnTurn ? remaining(effect.expiresOnTurn) : ""), effect.status ?? effect.status_id);
  const weaponState = state.actionState?.weaponCharge;
  buffs.push(...rhomphaiaStatuses(state.actionState ?? {}, member.slot, state.turn));
  const casts = state.actionState?.weaponCasts;
  if (casts?.prayer && state.turn < casts.prayer.expires && (member.slot === 0 || member.elementCode === "5"))
    add("光属性攻撃+" + casts.prayer.count * 10 + "% あと" + (casts.prayer.expires - state.turn) + "T");
  if (member.slot === 0 && casts) {
    if (casts.counter && state.turn < casts.counter.expires) add("反撃 残り" + casts.counter.count + "回" + remaining(casts.counter.expires));
    if (casts.martialLevel) add("武芸Lv" + casts.martialLevel);
    if (casts.protection) add("被ダメージ無効 残り" + casts.protection + "回", "10282");
    if (casts.dodge) add("回避1回", "1405_21");
    if (state.turn < (casts.diptychUntil ?? 0)) add("ディプティク・再攻撃と追撃20%" + remaining(casts.diptychUntil));
    if (casts.bladeSwap) add("コンパニオン奥義1回（ダメージ+30%・上限+15%）");
    if (state.turn < casts.authorityUntil) add("雷神の威光 あと" + (casts.authorityUntil - state.turn) + "T");
  }
  if (member.slot === 0 && state.actionState?.fighterOrigin)
    add("闘心Lv " + state.actionState.fighterOrigin.level);
  const fighter = state.actionState?.fighterOrigin;
  const fa = fighter?.abilities;
  if (member.slot === 0 && fa) {
    if (state.turn < fa.woolExpiresOnTurn)
      add(`ウールヴ・攻撃50%UP（久遠枠）・防御50%UP・TA確定 あと${fa.woolExpiresOnTurn - state.turn}T`);
    if (fa.unlimitedPrepared) add("アンリミ準備：次の行動は無窮の蒼剣");
    if (fa.endless) add("無窮強化・2行動（数値未計算）");
  }
  if (member.slot === 0 && weaponState) {
    if (weaponState.darkAttackStacks) add("闇攻撃+" + weaponState.darkAttackStacks * 10 + "%");
    if (state.turn < weaponState.criticalExpiresOnTurn) add("クリティカル（確率30%・倍率50%）" + remaining(weaponState.criticalExpiresOnTurn));
    if (state.turn < weaponState.tripleAttackExpiresOnTurn) add("TA確定" + remaining(weaponState.tripleAttackExpiresOnTurn));
  }
  if (member.entryUntil > state.turn) add("AF・登場時与ダメージ+" + member.af.entry + "%" + remaining(member.entryUntil));
  for (const [key, label] of Object.entries(rescueNames)) {
    const until = member.rescue?.[key];
    if (until > state.turn) add("AF・" + label + remaining(until));
  }
  const healingEcho = state.actionState?.healingEchoes?.[member.slot];
  if (healingEcho) add("AF・回復アビ自属性追撃" + healingEcho + "%（次の通常攻撃）");
  const q = member.quirk;
  if (q?.lantern && state.turn <= 5) add("幻麗の明鉱・攻防−20%／被ダメージ+1,000（暫定・残り" + (6 - state.turn) + "T）");
  if (q?.cursed) add("小槌・攻防／連撃率−20%（暫定）");
  if (q?.opening) add("小槌・攻撃 " + q.opening.attack + "%／防御 " + q.opening.defense + "%／連撃 " + q.opening.multi + "%（暫定）");
  if (q?.stoneTurn === state.turn) add("小槌・石化（1T）");
  if (q?.sharpTurn === state.turn) add("小槌・攻撃大幅UP（1回）");
  if (q?.advanceTurn === state.turn) add("小槌・ターン終了時に+10T");
  if (q?.guts) add("幻麗の玉石・ガッツ（1回）");
  if (member.af?.quirk === "gem" && member.hp * 4 > member.maxHp) add("瀕死時以外バリア無効");
  if (member.af?.quirk === "fang") add("幻麗の犀牙・アビリティ封印／奥義温存不可");
  if (q?.fangTurn === state.turn) add("犀牙・TA率UP／追撃50%（1T）");
  if (q?.stacks) add("犀牙・奥義ダメージ+" + q.stacks * 10 + "%／上限+" + q.stacks * 5 + "%（暫定）");
  if (q?.noRevive) add("極彩の幻紋・復活不可");
  else if (q?.crestStart) add("極彩の幻紋（残り" + Math.max(0, q.crestStart + 5 - state.turn) + "T）");
  const actions = member.af?.actions;
  if (actions) {
    const p = (state.finalActionProgress ?? state.actionState?.actionProgress)?.[member.slot];
    const bonus = actionBonuses(actions, p);
    if (actions.hitThreshold) add("AF・3ヒット乱撃 " + (p?.spentFlurry ? "使用済み" : bonus.flurry ? "次の通常攻撃" :
      (p?.hits ?? 0) + "/" + actions.hitThreshold + "ヒット"));
    if (actions.targetThreshold) add("AF・自属性追撃20% " + (p?.spentEcho ? "使用済み" : bonus.targeted ? "次の通常攻撃" :
      "被ターゲット" + (p?.targetedTurns ?? 0) + "/" + actions.targetThreshold + "回"));
    if (p?.sixReady) add("AF・6ヒット乱撃（次の通常攻撃）");
    if (bonus.amp) add("AF・通常攻撃与ダメージ+10%（1T）");
    if (bonus.supplemental) add("AF・与ダメージ上昇 最大20,000（1T）");
    if (bonus.echo && !bonus.targeted) add("AF・自属性追撃20%（1T）");
    if (bonus.cap) add("AF・ダメージ上限+10%（1T）");
    if (bonus.split === 2) add("AF・2ヒット乱撃（1T）");
    if (actions.skipCount) add("AF・非攻撃 " + (p?.skippedTurns ?? 0) + "ターン");
    if (bonus.attack) add("AF・攻撃+" + bonus.attack + "%");
    if (bonus.defense) add("AF・防御+" + bonus.defense + "%");
    if (bonus.chargeDamage) add("AF・奥義ダメージ+" + bonus.chargeDamage + "% / 上限+" + bonus.chargeCap + "%");
    if (bonus.abilityDamage) add("AF・アビ倍率+" + (bonus.abilityDamage / 100) + " / 上限+" + bonus.abilityCap + "%");
    if (bonus.da) add("AF・DA+" + bonus.da + "% / TA+" + bonus.ta + "%");
  }
  const rules = member.af?.ability;
  if (rules) {
    const progress = (state.finalAbilityProgress ?? state.actionState?.abilityProgress)?.[member.slot];
    const bonus = abilityArtifactBonuses(rules, progress, state.turn);
    if (rules.usesPerCap) add("AF・ダメージ上限+" + bonus.capPercent + "%（アビ使用" + (progress?.uses ?? 0) + "回）");
    if (rules.damagePerStack) add("AF・アビ与ダメージ+" + numberFormat.format(bonus.supplemental)
      + "（累計" + numberFormat.format(progress?.damage ?? 0) + "）");
    if (rules.linkInterval) add("AF・リンク短縮まであと" + (rules.linkInterval - (progress?.linkUses ?? 0) % rules.linkInterval) + "回");
    if (bonus.amplificationPercent) add("AF・与ダメージ+" + bonus.amplificationPercent + "%（1T）");
  }
  const chargeBonus = chargeSpentSupplemental(member.af?.chargeSupplementalMax, member.chargeSpentLastTurn, state.enemy.maxHp);
  if (chargeBonus) add("AF・与ダメージ+" + numberFormat.format(chargeBonus) + "（奥義ゲージ" + member.chargeSpentLastTurn + "%消費・1T）");
  if (member.af?.hpLossMultiplier) {
    const lost = (member.turnSpending?.hpCost ?? 0) + (member.turnSpending?.damageTaken ?? 0);
    add("AF・ターン終了時に無属性ダメージ（HP減少 " + numberFormat.format(lost) + " × " + member.af.hpLossMultiplier + "）");
  }
  if (member.af?.regeneration) add("AF・再生 " + numberFormat.format(member.af.regeneration));
  if (member.af?.mitigation && state.turn === 1) add("AF・被ダメージ減少 " + numberFormat.format(member.af.mitigation) + "（1T）");
  if (member.af?.delayedCap && state.turn <= 4) {
    add("AF・ダメージ上限+" + member.af.delayedCap + "%" + (state.turn === 4 ? "（1T）" : "（あと" + (4 - state.turn) + "Tで発動）"));
  }
  if (member.shield?.amount > 0 && state.turn < member.shield.expiresOnTurn)
    add("バリア " + numberFormat.format(member.shield.amount) +
      (member.shield.expiresOnTurn === Number.MAX_SAFE_INTEGER ? "" : remaining(member.shield.expiresOnTurn)));

  const ilsa = state.actionState?.ilsa;
  if (isIlsa(member)) {
    add("不散花 " + (ilsa?.flowers ?? 1) + " / 確定TA・3分割");
    if (ilsa?.multistrikeTurn === state.turn) add("攻撃行動" + ilsa.multistrikeActions + "回（1T）");
  }
  if (member.elementCode === "6" && state.turn < (ilsa?.warEternalExpiresOnTurn ?? 0))
    add("ウォー・エターナル" + remaining(ilsa.warEternalExpiresOnTurn));
  return buffs;
}
export function PartyMember({ member, state, actionPending }: {member:Payload;state:Payload;actionPending:boolean}) {
  const element = elementMeta[member.elementCode] ?? { name: "不明", color: "#777" };
  const known =
    member.slot === 0 || setup.request.deckConfig.characters.find((c: Payload) => c.slot === (member.backSlot ?? member.slot))?.hpOverride;
  const hp = known ? percent(member.hp, member.maxHp) : 0;
  const buffs = memberBuffs(state, member);

  return (
    <article className="party-member">
      <div>
        <MemberArt member={member} />
        <span className="party-member-header">
          <span>
            <span className="element-chip" style={{ background: element.color, color: "white" }}>
              {element.name}
            </span>
            <span className="party-member-name">{member.name}</span>
          </span>
          <strong>{known ? hp.toFixed(1) + "%" : "—"}</strong>
        </span>
        <span className="hp-bar party-hp">
          <span style={{ width: hp + "%" }} />
        </span>
        <span className="party-values">
          <span>
            {known
              ? "HP " + numberFormat.format(member.hp) + " / " + numberFormat.format(member.maxHp)
              : "表示HP 未入力"}
          </span>
        </span>
        <span className="charge-row">
          <span>奥義</span>
          <span className="charge-bar">
            <span style={{ width: member.charge + "%" }} />
          </span>
          <strong>{member.charge}%</strong>
        </span>
      </div>
      <div className="ability-row">
        {Array.from(
          { length: member.slot === 0 ? protagonistAbilities.length :
            isIlsa(member) || [ANILA, GRIMNIR, NARMAYA].includes(resolveCharacterModelId(member.id)) ? 3 : 4 },
          (_, index) => (
            <Ability key={index} {...{ state, member, index, actionPending }} />
          ),
        )}
      </div>
      {buffs.length > 0 && (
        <div className="member-effects">
          <StatusEffects name={member.name + "のステータス効果"} effects={buffs} />
        </div>
      )}
    </article>
  );
}
