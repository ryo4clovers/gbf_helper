import { manatura, type ManaturaKey } from "@gbf/calculator/protagonist/manatura.js";
import { commandOptions, gearLimit, gearSlotAvailable, type AbilityCommand } from "@gbf/calculator/protagonist/abilityCommands.js";
import { rescueNames } from "@gbf/battle/artifactTriggers.js";
import { actionBonuses } from "@gbf/calculator/character/artifactActions.js";
import { abilityArtifactBonuses, chargeSpentSupplemental } from "@gbf/calculator/character/characterArtifact.js";
import { resolveCharacterModelId } from "@gbf/calculator/character/characterIdentity.js";
import { ANILA, GRIMNIR, NARMAYA } from "@gbf/calculator/character/windSupport.js";
import { windAbilities, type WindAbilityId } from "@gbf/calculator/character/windAbilities.js";
import { battleAbility, tacticsTargets } from "./abilities.js";
import { HeartPulse, Crosshair, Crown, Sparkles, Swords, UserRound } from "lucide-react";
import { icons as abilityIcons } from "../../../data/catalog/character-ability-icons.v1.json";
import { useId, useRef, useState, type ButtonHTMLAttributes } from "react";
import type { Payload } from "@gbf/ui/payload";
import {
  setup,
  setupStatIssues,
  abilityContext,
  protagonistAbilities,
  isIlsa,
  attack,
} from "./session.js";
import { crestByElement, crestStatus, crestStatuses, hasOath, oathStatus, openingCrestElement, rhomphaiaStatuses } from "@gbf/battle/weaponBuffs.js";
import { initialAssassin } from "@gbf/battle/weaponAssassin.js";
import { omenAmount } from "@gbf/battle/omen.js";
import { tripleZeroMain } from "@gbf/battle/summonCalls.js";
import { emblemMainSkill } from "@gbf/calculator/protagonist/weaponAbilityActions.js";
import { statStatuses, woodcutterEffects, wrestlerOpening } from "@gbf/battle/statBuffs.js";
import { StatusEffects, type StatusEffectInfo } from "./StatusEffect";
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
  revive?: boolean;
  onTarget: (slot: number) => void;
};

export function PartyTargetButton({ party, actionName, description, healing, revive, onTarget, children, disabled, ...button }: PartyTargetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const eligible = party.filter(ally => revive ? ally.hp === 0 && ally.slot && !ally.quirk?.noRevive : ally.hp > 0);
  return <>
    <button {...button} type="button" disabled={disabled || !eligible.length} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      {children}
    </button>
    <dialog className="ability-target" ref={dialog} aria-labelledby={heading}>
      <h2 id={heading}>{actionName}の対象を選択</h2>
      <p>{description}</p>
      <div>
        {eligible.map(ally => (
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

function CommandButton({ action, label, title, imageUrl, commands, member, casts, party }: {
  action?: Payload; label: string; title: string; imageUrl?: string; commands: AbilityCommand[]; member: Payload; casts?: Payload; party: Payload[];
}) {
  const mainId = setup.request.deckConfig.weapons.find((w: Payload) => w.position === "main")?.weaponId;
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  return <>
    <button type="button" className="ability-button" title={title} disabled={!action} aria-haspopup="dialog"
      onClick={() => dialog.current?.showModal()}>
      {imageUrl && <img src={imageUrl} alt="" onError={e => { e.currentTarget.hidden = true; }} />}<span>{label}</span>
    </button>
    <dialog className="ability-target" ref={dialog} aria-labelledby={heading}>
      <h2 id={heading}>{label}</h2>
      <p>{commands[0].maximum ? `秘器は初めて使うたびに登録します（${Object.keys(casts?.gearSpent ?? {}).length}/8種類）。残数はこの戦闘内で共有されます。` : "使用する技を選択します。"}</p>
      <div>{commands.map(c => {
        const left = c.maximum && gearLimit(c.maximum, mainId) - (casts?.gearSpent?.[c.key] ?? 0);
        const full = c.maximum && !gearSlotAvailable(casts?.gearSpent, c.key);
        const missing = (action?.abilityId === "7500" && Number(c.key) + (casts?.rupies ?? 0) > 100000) || c.circles?.some(i => (casts?.circles?.[i] ?? 0) < 2);
        if (c.key === "medicine") return <PartyTargetButton key={c.key} party={party} actionName={c.name}
          description="生存中の味方1人のHPを30%回復します（最大2,000）。" disabled={!action || !!full || !left}
          className="gear-medicine" title={c.name} onTarget={characterSlot => {
            dialog.current?.close();
            attack(false, { ...action, command:c.key, characterSlot });
          }}>{full ? "登録上限" : "残り" + left + "回"}<br />{c.name}</PartyTargetButton>;
        return <button key={c.key} type="button" disabled={!action || missing || !!full || left === 0 || member.charge < (c.cost ?? 0)}
          onClick={() => { dialog.current?.close(); attack(false, { ...action, command: c.key }); }}>
          {full ? "登録上限" : c.maximum ? "残り" + left + "回" : c.key}<br />{c.name}{c.circles ? "（各2消費）" : ""}{c.cost ? "（" + c.cost + "%消費）" : ""}
        </button>;
      })}</div>
      <button type="button" onClick={() => dialog.current?.close()}>キャンセル</button>
    </dialog>
  </>;
}

function SwapButton({ state, label, action, title }: { state: Payload; label: string; action?: Payload; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [first, select] = useState<number>();
  const members = [...state.party,...state.reserves].filter(m => m.hp > 0);
  const targets = tacticsTargets(state, first);
  return <>
    <button type="button" className="ability-button" disabled={!action} title={title} aria-haspopup="dialog"
      onClick={() => { select(undefined); dialog.current?.showModal(); }}>{label}</button>
    <dialog ref={dialog} className="ability-target" aria-labelledby={heading}>
      <h2 id={heading}>タクティクスコマンド</h2>
      <p>{first === undefined ? "1人目を選択" : members.find(m => m.slot === first)?.name + "と交代する相手を選択"}</p>
      <div>{members.map(m => <button key={m.slot} type="button" disabled={!action || !targets.includes(m)}
        onClick={() => {
          if (first === undefined) { select(m.slot); return; }
          dialog.current?.close();
          attack(false, { ...action, exchange: [first,m.slot] });
        }}>
        <MemberArt member={m} />{m.name}<small>{m.hasStats === false ? "HP・ATK未設定" : state.reserves.includes(m) ? "サブ" : "前衛"}</small>
      </button>)}</div>
      <button type="button" onClick={() => dialog.current?.close()}>キャンセル</button>
    </dialog>
  </>;
}

function Ability({ member, state, actionPending, index }: {member:Payload;state:Payload;actionPending:boolean;index:number}) {
  const resolved = battleAbility(state, member, index, abilityContext);
  const { label, title, condition, windId } = resolved;
  const action = actionPending || setupStatIssues.length ? undefined : resolved.action;
  if (state.actionState?.weaponCasts?.bout) return <button type="button" className="ability-button"
    disabled={!action} title={title} onClick={() => attack(false, action)}><AbilityLabel name={label} condition={condition} /></button>;
  const id = member.slot === 0 && protagonistAbilities[index].id;
  if (id === "6205") return <SwapButton {...{state,label,action,title}} />;
  const commands = id && commandOptions[id];
  if (commands) return <CommandButton party={state.party} imageUrl={protagonistAbilities[index].imageUrl} {...{ action, label, title, member, commands }} casts={state.actionState?.weaponCasts} />;
  const IlsaIcon = isIlsa(member) ? [Sparkles, Crosshair, Swords][index] : undefined;
  if (member.slot === 0 && protagonistAbilities[index].id === "203651")
    return <OathAbility {...{ state, action, label }} />;
  if (member.slot === 0 && ["202411", "977", "613", "201751", "200161", "200141"].includes(protagonistAbilities[index].id))
    return <PartyTargetButton party={id === "202411" && setup.swordOrKatanaMembers
      ? state.party.filter((m: Payload) => !m.slot || setup.swordOrKatanaMembers.includes(m.id)) : state.party}
      actionName={protagonistAbilities[index].name} description={title}
      className="ability-button" title={title} disabled={!action}
      onTarget={characterSlot => attack(false, { ...action, characterSlot })}>
      {protagonistAbilities[index].imageUrl && <img src={protagonistAbilities[index].imageUrl} alt="" onError={e => { e.currentTarget.hidden = true; }} />}<AbilityLabel name={label} condition={condition} />
    </PartyTargetButton>;
  const vanish = member.slot === 0 && ["200461","202701","202691","200621","7242","ex1-assassin:fixed:2"].includes(protagonistAbilities[index].id);
  if (vanish || (member.slot === 0 && ["3030","class3-bishop:fixed:3"].includes(protagonistAbilities[index].id))) {
    return <PartyTargetButton party={vanish ? state.party.filter((m:Payload) => m.slot !== 0 &&
      (id !== "200461" || m.hp * 5 >= m.maxHp)) : [...state.party, ...(state.rotation?.fallen ?? [])]} revive={!vanish}
      actionName={vanish ? protagonistAbilities[index].name : "リヴァイヴ"}
      description={vanish ? title : "戦闘不能の味方を1人復活します。交代済みの味方はサブに戻ります。"}
      className="ability-button" title={title} disabled={!action}
      onTarget={characterSlot => attack(false, { ...action, characterSlot })}>
      {protagonistAbilities[index].imageUrl && <img src={protagonistAbilities[index].imageUrl} alt="" onError={e => { e.currentTarget.hidden = true; }} />}
      <AbilityLabel name={label} condition={condition} />
    </PartyTargetButton>;
  }
  if (windId === "222341") return (
    <PartyTargetButton party={state.party} actionName={windAbilities[windId].name} description={windAbilities[windId].description}
      className="ability-button" title={title}
      data-wind-ability={windId} disabled={!action}
      onTarget={targetSlot => attack(false, { ...action, targetSlot })}>
      <AbilityIcon id={windId} /><AbilityLabel name={label} condition={condition} />
    </PartyTargetButton>
  );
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
    xiphos: emblemMainSkill(deckConfig.protagonist.jobId, main?.weaponId) === "xiphos",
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
  const ballroom = (state.actionState?.weaponCasts?.ballroomUntil ?? 0) - state.turn;
  if (ballroom > 0) add("ボールルーム・敵味方DA50%／TA30%UP・味方追撃10% あと" + ballroom + "T");
  const aura = state.actionState?.weaponCasts?.panacea ?? setup.panacea;
  if (aura === "aiding" && state.party[0].hp) add("扶翼の波動・DA20%／TA10%UP・ターン開始時に確率で弱体回復");
  if (!member.slot && aura === "purging") add("破邪の波動・確定TA・自属性追撃30%");
  if (!member.slot && aura === "healing") {
    add("治癒の波動・回復上限20%UP・弱体無効");
    if (state.actionState?.weaponCasts?.autoRevive !== false) add("治癒の波動・自動復活1回");
  }
  const mc = setup.request.deckConfig.protagonist;
  if (!member.slot && member.hp > 0 && !state.actionState?.tripleZeroLost &&
      state.summons.some((s: Payload) => tripleZeroMain(s.summonId, s.id, s.uncapLevel, s.level))) {
    const wings = state.actionState?.athenaReadyOnTurn?.["deck:main:1"] ? "終末の羽" : "約束の羽";
    add(wings + "12枚・攻撃＋36%・防御＋60%・全体与ダメージ＋10%（暫定）");
  }
  if (!member.slot && mc.jobId === "120301" && mc.masterLevel >= 20 && (opening || state.actionState?.weaponCasts?.autoRevive))
    add("ヘヴンリィコール・自動復活1回（HP全回復）", "1273");
  if (!member.slot && mc.jobId === "170401") {
    if (state.party.some((other: Payload) => other.slot && other.hp > 0))
      add("潜伏・味方がいる間は単体攻撃の対象外");
    if (!state.actionState?.weaponCasts?.requiemSpent) add("復讐の鎮魂歌・不死身1回");
  }
  if (!member.slot && opening?.xiphos) add("精兵の賦性・ガッツ1回", "1073");
  const openingStats = !state.actionState && !member.slot && mc.jobId === "160301"
    ? { statBuffs: wrestlerOpening(!!mc.abilityIds?.includes("202511")) } : {};
  buffs.push(...statStatuses(state.actionState ?? openingStats, member.slot, state.turn, member.elementCode));
  if (state.actionState?.allyBuffs?.[member.slot]?.["6107"]?.expiresOnTurn > state.turn) add("ザ・サン・2回行動（1T）", "6107");
  if (hasOath(state.actionState ?? {}, member.slot)) add("血の誓印", oathStatus);
  const sharp = state.actionState?.assassin ?? opening?.assassin;
  if (member.slot === 0 && sharp?.level > 0) add("稲妻Lv" + sharp.level, "7687_" + sharp.level);
  if (sharp?.once.includes(member.slot)) add("攻撃大幅UP 100%（1回）");
  if (sharp?.fullTurn.includes(member.slot)) add("攻撃大幅UP 30%（1T）", "1053");
  if (state.actionState?.narmayaDoubleTurn === state.turn && resolveCharacterModelId(member.id) === NARMAYA)
    add("胡蝶刃・屠龍・2回行動", "6107");
  const gale = state.actionState?.gale;
  // Observed 67961 … 67969, 679610. At zero the icon disappears.
  if (gale?.slot === member.slot && gale.level > 0) add("颶風Lv" + gale.level, "6796" + gale.level);
  if (state.actionState?.allyBuffs?.[member.slot]?.["6945"]) add("夏雲奇峰・次回全体化", "6945");
  if (state.actionState?.allyBuffs?.[member.slot]?.["1405_21"]) add("完全回避 1回", "1405_21");
  if (state.actionState?.windField) add("輝羅･神聖滅闇晄・与ダメージ上昇（敵最大HPの1%、最大3万・永続）", state.actionState.windField);
  const remaining = (end: number) => " あと" + (end - state.turn) + "T";
  if (sharp?.counterUntil[member.slot] > state.turn) add("稲妻の連撃・反撃1回" + remaining(sharp.counterUntil[member.slot]));
  if (member.slot === 0 && sharp?.rest) add("次の攻撃行動なし");
  if (member.slot === 0 && sharp?.doubleStrike) add("稲妻の連撃・2回行動", "6107");
  if (member.veil) add("弱体無効 残り1回", "1003");
  for (const effect of member.debuffs ?? [])
    add((effect.name ?? "弱体効果") + (effect.expiresOnTurn ? remaining(effect.expiresOnTurn) : ""), effect.status ?? effect.status_id);
  const weaponState = state.actionState?.weaponCharge;
  buffs.push(...rhomphaiaStatuses(state.actionState ?? {}, member.slot, state.turn,
    member.maxHp > 0 ? member.hp / member.maxHp * 100 : undefined));
  const casts = state.actionState?.weaponCasts;
  if (!member.slot && setup.request.deckConfig.protagonist?.jobId === "110401") {
    const count = Math.min(20, setup.request.deckConfig.protagonist.shieldCount ?? 0);
    add("盾の守護・属性被ダメージ最大10,000・攻撃／TA＋" + count * 5 + "%・DA＋" + Math.min(100, count * 10) + "%");
    if (casts?.paladin !== false) add("聖騎士の誇り・不死身1回");
  }
  if (!member.slot && setup.request.deckConfig.protagonist?.jobId === "190501" && setup.request.deckConfig.protagonist.jobLevel >= 20) {
    const level = state.actionState?.mythicalLancerLevel ?? setup.initialLancerLevel ?? 0;
    add("神伝の槍手Lv" + level + "・DA／TA＋" + level * 20 + "%・防御＋" + level * 10 + "%", "6523_" + level);
    if (level === 5 && !casts?.mythicalArmsSpent) add("ミソロジックアームズ・次の対象アビリティで槍と斧の両効果");
  }
  if (casts?.bout) add(member.slot ? "取組中・参加不可" : "優勢Lv" + casts.bout.level + "・次のLvまで" + (20000000 - casts.bout.damage).toLocaleString("ja-JP") + "ダメージ");
  if (casts?.prayer && state.turn < casts.prayer.expires && (member.slot === 0 || member.elementCode === "5"))
    add("光属性攻撃+" + casts.prayer.count * 10 + "% あと" + (casts.prayer.expires - state.turn) + "T");
  if (member.slot === 0 && setup.request.deckConfig.protagonist?.jobId === "440301" && (casts?.arrows ?? 3) > 0)
    add("走狐の嚆矢 残り" + (casts?.arrows ?? 3) + "本", "6963_" + (casts?.arrows ?? 3));
  if (member.slot === 0 && casts) {
    if (casts.song && state.turn < casts.song.expires) {
      for (const effect of woodcutterEffects) {
        const progress = effect === "アビリティ" ? casts.song.count + "/3回" : "";
        add("木こりのうた・" + effect + progress + "（消去不可）" + remaining(casts.song.expires));
      }
    }
    if (casts.valor?.turn === state.turn) add("シールド・オブ・ヴァラー・全体かばう（1T）");
    if (casts.defenderTurn === state.turn) add(casts.defianceTurn === state.turn ? "不動の勇武・3回行動（1T）" : "不動の勇武・2回行動（1T）", "6107");
    if (casts.shieldHurl) add("シールドハール・累積" + casts.shieldHurl);
    if (casts.combatShield) add("次のシールド・オブ・ヴァラー強化");
    if (casts.crownLevel !== undefined) add("流麗の宝冠・惑踊Lv" + casts.crownLevel);
    if (casts.bloodRage) add("狂戦の血");
    if (casts.bloodSharp) add("狂戦の血・攻撃大幅UP（1回）");
    if (casts.xiphos) add("ディス・クシフォス");
    if (casts.xiphosTurn === state.turn) add("確定TA・攻撃大幅UP・再攻撃", "6107");
    if (casts.bowLevel) add("義弓Lv" + casts.bowLevel);
    if (casts.arrowType) add("秘伝の矢・" + casts.arrowType);
    if (casts.swellTurn) add("スウェルマジック・発動" + (state.turn - casts.swellTurn) + "回");
    if (casts.flashTurn === state.turn) add("奥義煥発・奥義再発動（1T）");
    if (casts.blitzTurn === state.turn) add("ブリッツバースト・攻撃大幅UP（1回）");
    if (casts.conversion) add("チャージ・コンバージョン");
    if (casts.dawnStacks) add("ドーンブレイク・敵対心UP×" + casts.dawnStacks);
    if (casts.weaponCharge) add("ウェポンチャージ " + casts.weaponCharge + "/5");
    if (casts.bombTurn > state.turn) add("焙烙玉・あと" + (casts.bombTurn - state.turn) + "T");
    if (casts.abilityLock > state.turn) add("アビリティ使用不可・あと" + (casts.abilityLock - state.turn) + "T");
    if (casts.guidance) add("天導の標・攻撃大幅UP20%（1回）");
    if (casts.yashiori) add("八塩折Lv" + casts.yashiori + "・攻撃＋" + casts.yashiori * 10 + "%");
    if (casts.interruptedTurn === state.turn) add("予兆中断済み");
    else if (casts.omen) add("予兆解除まで " + omenAmount(casts.omen.goal,
      Math.max(0, casts.omen.required - casts.omen.progress).toLocaleString("ja-JP")));
    for (const [name, end] of [["カオス", casts.chaosUntil],["トワイライトゾーン",casts.twilightUntil]]) {
      const left = Math.ceil(end - (state.actionState?.elapsedSeconds ?? 0));
      if (left > 0) add(name + "・あと" + left + "秒");
    }
    if (casts.rupies) add("ルピフリップ " + casts.rupies.toLocaleString("ja-JP") + " / 100,000");

    if (casts.arpa) add("アルパ " + casts.arpa);
    if (casts.mana?.key && casts.mana.key !== "none") {
      const m = casts.mana;
      const detail = m.key === "octavia" ? "・蓄電" + m.storage + "・予備電源" + m.backup
        : m.key === "qilin" ? "・Δ" + m.delta : m.restored ? "・全回復使用済み" : "";
      add((manatura[m.key as ManaturaKey]?.name ?? "マナベリ") + (m.stacks ? "・累積" + m.stacks : "") + detail);
    }
    if (casts.notes) {
      const { passion, triples, hope, harmony } = casts.notes;
      add(`情熱の奏 ${passion}（TA ${triples}/3）・希望の奏 ${hope}・調和の奏 ${harmony}`);
    }
    if (casts.fatalGauge) add("FCゲージ " + casts.fatalGauge + "%");
    if (casts.brutalCells) add("ブルータルセル " + casts.brutalCells + "/9");
    if (casts.infamy !== undefined) add("闇の名声Lv" + casts.infamy);
    if (casts.talismans !== undefined) add("霊符 " + casts.talismans + "枚");
    if (casts.realm) add("霊域Lv" + casts.realm);
    if (casts.recastCharge) add("奥義再発動1回");
    if (casts.banquetEnd) add("バンクウェット" + remaining(casts.banquetEnd));
    if (casts.bladeEnergy !== undefined) add("剣気 " + casts.bladeEnergy + "/" + (casts.bladeEnergyCap ?? 15));
    if (casts.ammo) add("残弾 " + casts.ammo.left + "/6" + (casts.ammo.beltUntil > state.turn ? "・自動装填" : ""));
    if (casts.overtrance > state.turn) add("オーバートランス" + remaining(casts.overtrance));


    if (casts.robe > state.turn) add("湧水の羽衣" + remaining(casts.robe));
    if (casts.execution !== undefined) add("執行Lv" + casts.execution);
    casts.circles?.forEach((n: number, i: number) => { if (n) add("火水土風光闇"[i] + "の魔法陣×" + n); });
    if (casts.companion) add("EN " + casts.companion.energy + "/" + (10 + casts.companion.tankChips) + (casts.companion.energy ? "・稼働中" : "・停止"));
    if (casts.mystic) add("MP " + casts.mystic.mp + (casts.mystic.active ? "・陣展開中" : ""));
    if (casts.therapy) add("セラプティク・スタンス 残り" + casts.therapy + "回", "7430_" + casts.therapy);
    if (casts.cells) add("マシンセル 残り" + casts.cells + "個");
    if (casts.counter && state.turn < casts.counter.expires) {
      const tank = casts.counter.rank === "wrestler" || casts.counter.rank === "belt";
      add((tank ? "被ダメージ反撃" : "反撃") + " 残り" + casts.counter.count + "回" +
        remaining(casts.counter.expires), casts.counter.rank && !tank ? "1541" : undefined);
    }
    if (casts.martialLevel) add("武芸Lv" + casts.martialLevel);
    if (casts.protection) add("被ダメージ無効 残り" + casts.protection + "回", "10282");
    if (casts.dodge) add("回避1回", "1405_21");
    if (state.turn < (casts.diptychUntil ?? 0)) add("ディプティク・再攻撃と追撃20%" + remaining(casts.diptychUntil), "6107");
    if (casts.bladeSwap) add("次の奥義をコンパニオンウェポンに変更");
    if (state.turn < casts.woolUntil) add(`ウールヴヘジン・攻防50%UP・確定TA・30%追撃・弱体耐性大幅UP（暫定で無効扱い）・アビリティ使用不可 あと${casts.woolUntil - state.turn}T`);
    if (casts.burstCharge) {
      add("奥義ダメージ20%UP（1回・暫定）", "6082");
      add("奥義ダメージ上限10%UP（1回・暫定）", "1476");
    }
    if (state.turn < casts.authorityUntil) add("雷神の威光 あと" + (casts.authorityUntil - state.turn) + "T");
  }
  if (member.slot === 0 && state.actionState?.fighterOrigin)
    add("闘心Lv " + state.actionState.fighterOrigin.level);
  const fighter = state.actionState?.fighterOrigin;
  if (member.slot === 0 && fighter?.toughness) add(`アンリヴァルド・タフネス ${fighter.toughness}/5・攻防${fighter.toughness * 10}%UP・上限${fighter.toughness * 2}%UP`);
  if (member.slot === 0 && fighter?.conversionPursuit) add("チャージ・コンバージョン・次の通常攻撃に80%追撃");
  const fa = fighter?.abilities;
  if (member.slot === 0 && fa) {
    if (state.turn < fa.weaponBurstExpiresOnTurn) {
      const lv = fa.weaponBurstLevel ?? fighter.level;
      add(`${protagonistAbilities[0].name}・攻撃＋${50 + lv*10}%・上限＋${10+lv*10}%・貫撃${10+lv*5}% あと${fa.weaponBurstExpiresOnTurn-state.turn}T`);
    }
    if (state.turn < fa.woolExpiresOnTurn)
      add(`ウールヴ・攻防50%UP・TA確定・追撃30%・弱体無効 あと${fa.woolExpiresOnTurn - state.turn}T`);
    if (fa.unlimitedPrepared) add("アンリミ準備：次の行動は無窮の蒼剣");
    if (fa.endless) add("無窮の蒼剣・2回行動・TA確定・与ダメージ20%UP・弱体／強化消去無効");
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
    add((member.shield.leaf ? "落葉焚き・バリア " : "バリア ") + numberFormat.format(member.shield.amount) +
      (member.shield.expiresOnTurn === Number.MAX_SAFE_INTEGER ? "" : remaining(member.shield.expiresOnTurn)), "1314");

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
            <span style={{ width: member.charge * 100 / (member.chargeLimit ?? 100) + "%" }} />
          </span>
          <strong>{member.charge}%</strong>
        </span>
      </div>
      <div className="ability-row">
        {Array.from(
          { length: member.slot === 0 ? (state.actionState?.weaponCasts?.bout ? 4 : protagonistAbilities.length) :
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
