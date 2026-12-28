import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";
import { windAbilities, windAbilityIssue, type WindAbilityId } from "@gbf/calculator/character/windAbilities.js";
import { useState } from "react";
import type { Payload } from "@gbf/ui/payload";
import {
  setup,
  setupStatIssues,
  formationFighterLoadout,
  protagonistAbilities,
  fighterEnabled,
  isIlsa,
  select,
  attack,
} from "./session.js";
import { crestLabels, hasOath, rhomphaiaLabels } from "@gbf/battle/weaponBuffs.js";
import { equippedWeaponAction } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { statLabels } from "@gbf/battle/statBuffs.js";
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

function SheepTarget({ state, action, title, label }: {state: Payload; action?: Payload; title: string; label: string}) {
  const [slot, setSlot] = useState("");
  const living = state.party.filter((ally: Payload) => ally.hp > 0);
  const valid = living.some((ally: Payload) => String(ally.slot) === slot);
  return <div className="oath-ability">
    <select aria-label="羊姿玉質の対象" value={valid ? slot : ""} disabled={!action} onChange={e => setSlot(e.target.value)}>
      <option value="">羊姿玉質の対象を選択</option>
      {living.map((ally: Payload) => <option key={ally.slot} value={ally.slot}>{ally.slot ? ally.name : "主人公"}</option>)}
    </select>
    <button type="button" className="ability-button" title={title} aria-label={"羊姿玉質 " + label}
      data-wind-ability="222341" disabled={!valid || !action}
      onClick={() => attack(false, { ...action, targetSlot: Number(slot) })}>{label}</button>
  </div>;
}

function Ability({ member, state, actionPending, index }: {member:Payload;state:Payload;actionPending:boolean;index:number}) {
  const number = index + 1;
  const fighter = state.actionState?.fighterOrigin,
    fa = fighter?.abilities;
  const blocked = setupStatIssues.length > 0 || actionPending || member.hp <= 0 || state.enemy.hp <= 0;
  let label = "ABILITY " + number,
    title = "手動アビリティは未対応です。対応済みの自動アビリティは攻撃後に実行します",
    action: Payload | undefined;
  const model = member.slot ? resolveCharacterModelId(member.id) : undefined;
  const windId = (Object.keys(windAbilities) as WindAbilityId[]).find(id =>
    windAbilities[id].owner === model && windAbilities[id].number === number);
  if (windId) {
    const profile = windAbilities[windId];
    const group = "group" in profile ? profile.group : model === ANILA ? "anila" : "grimnir";
    const ready = state.actionState?.windReady?.[group] ?? 1;
    const level = setup.request.deckConfig.characters.find((c: Payload) => c.slot === member.slot)?.level ?? 0;
    const issue = level < 80 ? "Lv80以上" : windAbilityIssue(windId, state.turn, ready, state.actionState?.gale?.level ?? 0);
    label = number + "アビ" + (issue ? "（" + issue + "）" : "");
    title = profile.name + "　" + profile.description;
    if (!blocked && !issue) action = { kind: "wind-ability", characterSlot: member.slot, abilityId: windId };
    if (windId === "222341") return <SheepTarget {...{ state, action, title, label }} />;
    if (windId === "222331" && state.actionState?.allyBuffs?.[member.slot]?.["6945"]) label += "（全体）";
  } else if (isIlsa(member)) {
    const remaining = Math.max(0, (state.actionState?.ilsa?.readyOnTurn[number - 1] ?? 1) - state.turn);
    const names = ["ウォー・エターナル", "ウェイジズ・オブ・シン", "ディヴァ・サタニカ"];
    label = `${number}アビ${remaining ? `（あと${remaining}T）` : ""}`;
    title = names[number - 1];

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
      aria-label={windId ? windAbilities[windId].name + " " + label : undefined}
      disabled={!action}
      title={title}
      onClick={() => attack(false, action)}
    >
      {label}
    </button>
  );
}
function memberBuffs(state: Payload, member: Payload) {
  const buffs = crestLabels(state.actionState?.allyBuffs, member.slot);
  buffs.push(...statLabels(state.actionState ?? {}, member.slot, state.turn));
  if (hasOath(state.actionState ?? {}, member.slot)) buffs.push("血の誓印");
  const sharp = state.actionState?.assassin;
  if (sharp?.once.includes(member.slot)) buffs.push("攻撃大幅UP 100%（1回）");
  if (sharp?.fullTurn.includes(member.slot)) buffs.push("攻撃大幅UP 30%（1T）");
  if (state.actionState?.narmayaDoubleTurn === state.turn && resolveCharacterModelId(member.id) === NARMAYA)
    buffs.push("胡蝶刃・屠龍・2回行動");
  if (state.actionState?.gale?.slot === member.slot) buffs.push("颶風Lv" + state.actionState.gale.level);
  if (state.actionState?.allyBuffs?.[member.slot]?.["6945"]) buffs.push("夏雲奇峰・次回全体化");
  if (state.actionState?.allyBuffs?.[member.slot]?.["1405_21"]) buffs.push("完全回避 1回");
  if (state.actionState?.windField) buffs.push("輝羅･神聖滅闇晄（永続）");
  if (sharp?.counterUntil[member.slot] > state.turn) buffs.push("稲妻の連撃・反撃1回");
  if (member.slot === 0 && sharp?.rest) buffs.push("次の攻撃行動なし");
  if (member.slot === 0 && sharp?.doubleStrike) buffs.push("稲妻の連撃・2回行動");
  if (member.veil) buffs.push("弱体無効 残り1回");
  for (const effect of member.debuffs ?? []) buffs.push(effect.name ?? "弱体効果");
  const weaponState = state.actionState?.weaponCharge;
  buffs.push(...rhomphaiaLabels(state.actionState ?? {}, member.slot, state.turn));
  const casts = state.actionState?.weaponCasts;
  if (casts?.prayer && state.turn < casts.prayer.expires && (member.slot === 0 || member.elementCode === "5"))
    buffs.push("光属性攻撃+" + casts.prayer.count * 10 + "% あと" + (casts.prayer.expires - state.turn) + "T");
  if (member.slot === 0 && casts) {
    if (casts.counter && state.turn < casts.counter.expires) buffs.push("反撃 残り" + casts.counter.count + "回");
    if (casts.martialLevel) buffs.push("武芸Lv" + casts.martialLevel);
    if (casts.protection) buffs.push("被ダメージ無効 残り" + casts.protection + "回");
    if (casts.dodge) buffs.push("回避1回");
    if (state.turn < (casts.diptychUntil ?? 0)) buffs.push("ディプティク・再攻撃と追撃20%");
    if (casts.bladeSwap) buffs.push("コンパニオン奥義1回（ダメージ+30%・上限+15%）");
    if (state.turn < casts.authorityUntil) buffs.push("雷神の威光 あと" + (casts.authorityUntil - state.turn) + "T");
  }
  if (member.slot === 0 && state.actionState?.fighterOrigin)
    buffs.push("闘心Lv " + state.actionState.fighterOrigin.level);
  const fighter = state.actionState?.fighterOrigin;
  const fa = fighter?.abilities;
  if (member.slot === 0 && fa) {
    if (state.turn < fa.woolExpiresOnTurn)
      buffs.push(`ウールヴ・攻撃50%UP（久遠枠）・防御50%UP・TA確定 あと${fa.woolExpiresOnTurn - state.turn}T`);
    if (fa.unlimitedPrepared) buffs.push("アンリミ準備：次の行動は無窮の蒼剣");
    if (fa.endless) buffs.push("無窮強化・2行動（数値未計算）");
  }
  if (member.slot === 0 && weaponState) {
    if (weaponState.darkAttackStacks) buffs.push("闇攻撃+" + weaponState.darkAttackStacks * 10 + "%");
    if (state.turn < weaponState.criticalExpiresOnTurn) buffs.push("クリティカル（確率30%・倍率50%）");
    if (state.turn < weaponState.tripleAttackExpiresOnTurn) buffs.push("TA確定");
  }
  if (member.shield?.amount > 0 && state.turn < member.shield.expiresOnTurn)
    buffs.push("バリア " + numberFormat.format(member.shield.amount));

  return buffs.join(" / ");
}
export function PartyMember({ member, state, actionPending }: {member:Payload;state:Payload;actionPending:boolean}) {
  const selected = state.selectedPartyId === member.id;
  const element = elementMeta[member.elementCode] ?? { name: "不明", color: "#777" };
  const known =
    member.slot === 0 || setup.request.deckConfig.characters.find((c: Payload) => c.slot === member.slot)?.hpOverride;
  const hp = known ? percent(member.hp, member.maxHp) : 0;
  const buffs = memberBuffs(state, member);
  const ilsa = state.actionState?.ilsa;
  const effects = [
    ...(isIlsa(member)
      ? [
          `不散花 ${ilsa?.flowers ?? 1} / 確定TA・3分割`,
          ...(ilsa?.multistrikeTurn === state.turn ? [`攻撃行動${ilsa.multistrikeActions}回`] : []),
        ]
      : []),
    ...(member.elementCode === "6" && state.turn < (ilsa?.warEternalExpiresOnTurn ?? 0)
      ? [`1アビ強化 あと${ilsa.warEternalExpiresOnTurn - state.turn}T`]
      : []),
  ].join(" ／ ");

  return (
    <article className={"party-member " + (selected ? "selected" : "")}>
      <button
        type="button"
        className="member-select"
        disabled={actionPending}
        aria-pressed={selected}
        aria-label={member.name + "を回復対象に選択"}
        onClick={() => select(member.id)}
      >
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
          <span>{selected ? "回復対象" : "選択"}</span>
        </span>
        <span className="charge-row">
          <span>奥義</span>
          <span className="charge-bar">
            <span style={{ width: member.charge + "%" }} />
          </span>
          <strong>{member.charge}%</strong>
        </span>
      </button>
      <div className={"ability-row " + (member.slot === 0 && fighterEnabled ? "fighter-ability-row" : "")}>
        {Array.from(
          { length: member.slot === 0 ? protagonistAbilities.length :
            isIlsa(member) || [ANILA, GRIMNIR, NARMAYA].includes(resolveCharacterModelId(member.id)) ? 3 : 4 },
          (_, index) => (
            <Ability key={index} {...{ state, member, index, actionPending }} />
          ),
        )}
      </div>
      {buffs && <p className="section-note">{buffs}</p>}
      <div className="supporting-text">{effects}</div>
    </article>
  );
}
